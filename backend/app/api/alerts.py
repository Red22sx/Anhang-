from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_cfg, get_db, require_admin
from app.core.config import Settings
from app.core.timeutil import utcnow
from app.models import Alert, AlertEvent
from app.schemas.api import AlertEventOut, AlertOut, AlertPatch

router = APIRouter(prefix="/alerts", tags=["alertas"])

ACTIONS = {"lido": "marcado_como_lido", "resolvido": "marcado_como_resolvido", "aberto": "reaberto"}


@router.get("")
def list_alerts(
    status: str | None = Query(None, pattern="^(aberto|lido|resolvido)$"),
    level: str | None = Query(None, pattern="^(critica|alta|media)$"),
    region: str | None = Query(None, max_length=120),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_cfg),
) -> dict:
    conds = [Alert.is_demo == settings.demo_mode]
    if status:
        conds.append(Alert.status == status)
    if level:
        conds.append(Alert.level == level)
    if region:
        conds.append(Alert.region == region.strip().upper())
    total = db.scalar(select(func.count()).select_from(Alert).where(*conds)) or 0
    rows = db.scalars(select(Alert).where(*conds).order_by(Alert.created_at.desc(), Alert.id.desc()).limit(limit).offset(offset)).all()
    return {
        "total": total,
        "items": [AlertOut.model_validate(r).model_dump(mode="json") for r in rows],
        "demo": settings.demo_mode,
    }


def _get_alert(db: Session, alert_id: int, settings: Settings) -> Alert:
    alert = db.get(Alert, alert_id)
    if alert is None or alert.is_demo != settings.demo_mode:
        raise HTTPException(404, "Alerta não encontrado.")
    return alert


@router.get("/{alert_id}/events")
def alert_events(alert_id: int, db: Session = Depends(get_db), settings: Settings = Depends(get_cfg)) -> list[dict]:
    _get_alert(db, alert_id, settings)
    rows = db.scalars(select(AlertEvent).where(AlertEvent.alert_id == alert_id).order_by(AlertEvent.at, AlertEvent.id)).all()
    return [AlertEventOut.model_validate(r).model_dump(mode="json") for r in rows]


@router.patch("/{alert_id}", response_model=AlertOut)
def update_alert(
    alert_id: int,
    body: AlertPatch,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_cfg),
    actor: str = Depends(require_admin),
) -> AlertOut:
    alert = _get_alert(db, alert_id, settings)
    if alert.status != body.status:
        now = utcnow()
        db.add(AlertEvent(alert_id=alert.id, at=now, action=ACTIONS[body.status], actor=actor, note=body.note))
        alert.status, alert.updated_at = body.status, now
        db.commit()
    return AlertOut.model_validate(alert)
