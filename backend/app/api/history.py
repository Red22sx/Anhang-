from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_cfg, get_db, hotspot_filters
from app.core.config import Settings
from app.core.timeutil import iso, utcnow
from app.models import Hotspot
from app.services import analytics
from app.services.queries import HotspotFilters, coverage

router = APIRouter(tags=["histórico"])


@router.get("/history")
def history(
    f: HotspotFilters = Depends(hotspot_filters),
    granularity: Literal["day", "month"] = Query("day"),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_cfg),
) -> dict:
    series = analytics.daily_series(db, f) if granularity == "day" else analytics.monthly_series(db, f)
    sources = [s for (s,) in db.execute(select(Hotspot.source).where(*f.conditions()).distinct())]
    return {
        "granularity": granularity,
        "series": series,
        "by_municipality": analytics.top_municipalities(db, f, 20),
        "comparison": analytics.period_comparison(db, f),
        "coverage": coverage(db, settings.demo_mode),
        "report": {
            "generated_at": iso(utcnow()),
            "period_start": iso(f.start),
            "period_end": iso(f.end),
            "timezone": f.tz,
            "sources": sources,
            "filters": {"state": f.state, "municipality": f.municipality, "satellite": f.satellite},
            "total_records": analytics.count(db, f),
            "demo": settings.demo_mode,
            "notice": "Foco de calor detectado por satélite não equivale a incêndio confirmado.",
        },
    }
