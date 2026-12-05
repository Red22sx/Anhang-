from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_cfg, get_db, hotspot_filters
from app.api.overview import filtered_areas
from app.core.config import Settings
from app.core.timeutil import iso, utcnow
from app.risk.config import load_config
from app.risk.engine import methodology
from app.services.queries import HotspotFilters

router = APIRouter(prefix="/risk", tags=["risco"])


@router.get("/areas")
def risk_areas(
    f: HotspotFilters = Depends(hotspot_filters),
    category: str | None = Query(None, pattern="^(baixo|moderado|alto|muito_alto)$"),
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_cfg),
) -> dict:
    areas = filtered_areas(db, settings, f)
    if category:
        areas = [a for a in areas if a["category"] == category]
    return {
        "analysed_at": iso(utcnow()),
        "total": len(areas),
        "items": areas[:limit],
        "window": "Últimos 7 dias (comparados aos 7 dias anteriores); o período do filtro não altera esta análise.",
        "demo": settings.demo_mode,
    }


@router.get("/methodology")
def risk_methodology(db: Session = Depends(get_db)) -> dict:
    return methodology(load_config(db))
