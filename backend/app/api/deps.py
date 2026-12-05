"""Dependências compartilhadas dos endpoints."""
from __future__ import annotations

from collections.abc import Iterator
from datetime import date

from fastapi import Depends, Header, HTTPException, Query, Request
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.security import verify_token
from app.core.timeutil import get_zone, utcnow
from app.services.queries import HotspotFilters, resolve_period

DEFAULT_TZ = "America/Manaus"


def get_db(request: Request) -> Iterator[Session]:
    with request.app.state.session_factory() as session:
        yield session


def get_cfg(request: Request) -> Settings:
    return request.app.state.settings


def require_admin(
    request: Request, authorization: str | None = Header(default=None)
) -> str:
    settings: Settings = request.app.state.settings
    if not settings.admin_password_hash:
        raise HTTPException(503, "A área administrativa não está configurada neste servidor.")
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Autenticação necessária.", headers={"WWW-Authenticate": "Bearer"})
    subject = verify_token(request.app.state.secret_key, authorization[7:].strip(), utcnow())
    if subject is None:
        raise HTTPException(401, "Sessão inválida ou expirada.", headers={"WWW-Authenticate": "Bearer"})
    return subject


def hotspot_filters(
    days: int = Query(7, ge=1, le=365, description="Últimos N dias (ignorado se start/end forem informados)"),
    start: date | None = Query(None, description="Data inicial (AAAA-MM-DD) no fuso informado"),
    end: date | None = Query(None, description="Data final (AAAA-MM-DD) no fuso informado"),
    state: str | None = Query(None, max_length=60),
    municipality: str | None = Query(None, max_length=120),
    satellite: str | None = Query(None, max_length=40),
    tz: str = Query(DEFAULT_TZ, max_length=60),
    settings: Settings = Depends(get_cfg),
) -> HotspotFilters:
    try:
        get_zone(tz)
        s, e = resolve_period(days, start, end, tz, utcnow())
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    return HotspotFilters(s, e, state, municipality, satellite, tz, settings.demo_mode)
