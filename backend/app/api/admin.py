from __future__ import annotations

import time
from collections import defaultdict, deque

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_cfg, get_db, require_admin
from app.core.config import Settings
from app.core.security import create_token, verify_password
from app.core.timeutil import iso, utcnow
from app.models import AuditLog, SyncRun
from app.risk.config import RiskConfig, load_config, save_config
from app.schemas.api import LoginIn
from app.services.runner import sync_once
from app.services.sync import sync_in_progress

router = APIRouter(prefix="/admin", tags=["administração"])

LOGIN_MAX_ATTEMPTS = 5
LOGIN_WINDOW_SECONDS = 60
_attempts: dict[str, deque[float]] = defaultdict(deque)


def _audit(db: Session, actor: str, action: str, detail: str | None = None) -> None:
    db.add(AuditLog(at=utcnow(), actor=actor, action=action, detail=detail))
    db.commit()


@router.post("/login")
def login(body: LoginIn, request: Request, db: Session = Depends(get_db), settings: Settings = Depends(get_cfg)) -> dict:
    if not settings.admin_password_hash:
        raise HTTPException(503, "A área administrativa não está configurada neste servidor.")
    ip = request.client.host if request.client else "desconhecido"
    now = time.monotonic()
    window = _attempts[ip]
    while window and now - window[0] > LOGIN_WINDOW_SECONDS:
        window.popleft()
    if len(window) >= LOGIN_MAX_ATTEMPTS:
        raise HTTPException(429, "Muitas tentativas de login. Aguarde um minuto e tente novamente.")
    window.append(now)

    ok = body.username == settings.admin_username and verify_password(body.password, settings.admin_password_hash)
    if not ok:
        _audit(db, body.username[:60], "login.falha")
        raise HTTPException(401, "Usuário ou senha incorretos.")
    window.clear()
    token, expires = create_token(request.app.state.secret_key, body.username, settings.token_ttl_minutes, utcnow())
    _audit(db, body.username, "login.ok")
    return {"token": token, "token_type": "bearer", "expires_at": iso(expires), "username": body.username}


@router.get("/me")
def me(actor: str = Depends(require_admin)) -> dict:
    return {"username": actor}


@router.post("/sync", status_code=202)
def trigger_sync(
    request: Request,
    background: BackgroundTasks,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_cfg),
    actor: str = Depends(require_admin),
) -> dict:
    if settings.demo_mode:
        raise HTTPException(409, "A sincronização está desativada no modo demonstração.")
    if sync_in_progress():
        raise HTTPException(409, "Já existe uma sincronização em andamento.")
    _audit(db, actor, "sync.manual")
    background.add_task(sync_once, request.app, "manual")
    return {"accepted": True, "message": "Sincronização iniciada em segundo plano."}


@router.get("/sync-runs")
def sync_runs(limit: int = Query(20, ge=1, le=100), db: Session = Depends(get_db), _: str = Depends(require_admin)) -> list[dict]:
    rows = db.scalars(select(SyncRun).order_by(SyncRun.started_at.desc(), SyncRun.id.desc()).limit(limit)).all()
    return [
        {
            "id": r.id, "status": r.status, "trigger": r.trigger,
            "started_at": iso(r.started_at), "finished_at": iso(r.finished_at),
            "files_total": r.files_total, "files_ok": r.files_ok, "rows_read": r.rows_read,
            "rows_inserted": r.rows_inserted, "rows_duplicate": r.rows_duplicate,
            "rows_invalid": r.rows_invalid, "rows_out_of_scope": r.rows_out_of_scope,
            "error_message": r.error_message,
        }
        for r in rows
    ]


@router.get("/risk-config")
def get_risk_config(db: Session = Depends(get_db), _: str = Depends(require_admin)) -> dict:
    return load_config(db).model_dump()


@router.put("/risk-config")
def put_risk_config(cfg: RiskConfig, db: Session = Depends(get_db), actor: str = Depends(require_admin)) -> dict:
    save_config(db, cfg, actor)
    return cfg.model_dump()


@router.get("/audit")
def audit_log(limit: int = Query(50, ge=1, le=200), db: Session = Depends(get_db), _: str = Depends(require_admin)) -> list[dict]:
    rows = db.scalars(select(AuditLog).order_by(AuditLog.at.desc(), AuditLog.id.desc()).limit(limit)).all()
    return [{"id": r.id, "at": iso(r.at), "actor": r.actor, "action": r.action, "detail": r.detail} for r in rows]
