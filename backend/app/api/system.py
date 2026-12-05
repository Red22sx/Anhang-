from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_cfg, get_db
from app.core.config import APP_VERSION, Settings
from app.core.timeutil import iso, utcnow
from app.models import Hotspot
from app.services.queries import sync_status

router = APIRouter(tags=["sistema"])

SOURCES = [
    {
        "name": "INPE – Programa Queimadas (focos de calor)",
        "url": "https://data.inpe.br/queimadas/",
        "description": "Focos de calor detectados por satélites, em CSV de 10 minutos e diário.",
    }
]


@router.get("/health")
def health() -> dict:
    return {"status": "ok"}


@router.get("/system/status")
def system_status(db: Session = Depends(get_db), settings: Settings = Depends(get_cfg)) -> dict:
    now = utcnow()
    status = sync_status(db, settings, now)
    return {
        **status,
        "server_time": iso(now),
        "demo_mode": settings.demo_mode,
        "version": APP_VERSION,
        "monitored_states": sorted(settings.states_set) if settings.states_set else ["TODOS"],
        "sync_enabled": settings.sync_enabled,
        "sync_interval_minutes": settings.effective_sync_interval,
        "stale_after_minutes": settings.stale_after_minutes,
        "sources": SOURCES,
        "time_semantics": {
            "observed_at": "Horário do registro na fonte (UTC), informado pelo INPE.",
            "collected_at": "Momento em que o Anhangá coletou o registro.",
            "last_success_at": "Fim da última sincronização concluída sem erros.",
        },
    }


@router.get("/meta/regions")
def meta_regions(db: Session = Depends(get_db), settings: Settings = Depends(get_cfg)) -> dict:
    demo = settings.demo_mode
    base = Hotspot.is_demo == demo
    states = [s for (s,) in db.execute(select(Hotspot.state).where(base, Hotspot.state.is_not(None)).distinct().order_by(Hotspot.state))]
    munis = db.execute(
        select(Hotspot.state, Hotspot.municipality, func.count())
        .where(base, Hotspot.municipality.is_not(None))
        .group_by(Hotspot.state, Hotspot.municipality)
        .order_by(Hotspot.municipality)
    ).all()
    sats = [s for (s,) in db.execute(select(Hotspot.satellite).where(base, Hotspot.satellite.is_not(None)).distinct().order_by(Hotspot.satellite))]
    return {
        "states": states,
        "municipalities": [{"state": s, "name": m, "records": c} for s, m, c in munis],
        "satellites": sats,
    }
