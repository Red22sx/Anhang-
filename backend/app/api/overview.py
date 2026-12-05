from __future__ import annotations

from dataclasses import replace
from datetime import timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_cfg, get_db, hotspot_filters
from app.core.config import Settings
from app.core.timeutil import iso, utcnow
from app.models import Hotspot
from app.risk.config import load_config
from app.risk.engine import compute_risk_areas
from app.services import analytics
from app.services.queries import HotspotFilters

router = APIRouter(tags=["visão geral"])


def filtered_areas(db: Session, settings: Settings, f: HotspotFilters) -> list[dict]:
    areas = compute_risk_areas(db, load_config(db), utcnow(), settings.demo_mode)
    if f.state:
        areas = [a for a in areas if (a["state"] or "") == f.state.upper()]
    if f.municipality:
        areas = [a for a in areas if a["region"] == f.municipality.upper()]
    return areas


@router.get("/overview")
def overview(
    f: HotspotFilters = Depends(hotspot_filters),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_cfg),
) -> dict:
    now = utcnow()
    areas = filtered_areas(db, settings, f)
    dist = {c: 0 for c in ("baixo", "moderado", "alto", "muito_alto")}
    for a in areas:
        dist[a["category"]] += 1

    last24 = analytics.count(db, replace(f, start=now - timedelta(hours=24), end=now))
    by_sat = db.execute(
        select(Hotspot.satellite, func.count()).where(*f.conditions()).group_by(Hotspot.satellite).order_by(func.count().desc())
    ).all()
    return {
        "period": {"start": iso(f.start), "end": iso(f.end), "tz": f.tz},
        "total_hotspots": analytics.count(db, f),
        "municipalities_affected": analytics.distinct_municipalities(db, f),
        "last_24h": last24,
        "comparison": analytics.period_comparison(db, f),
        "daily_series": analytics.daily_series(db, f),
        "top_municipalities": analytics.top_municipalities(db, f, 10),
        "by_satellite": [{"satellite": s or "não informado", "count": n} for s, n in by_sat],
        "risk_distribution": dist,
        "risk_window_note": "A classificação de risco usa sempre os últimos 7 dias, independentemente do período selecionado.",
        "priority_areas": areas[:5],
        "demo": settings.demo_mode,
    }
