"""Séries temporais, comparação entre períodos e rankings."""
from __future__ import annotations

import calendar
from dataclasses import replace
from datetime import date, datetime, timedelta, timezone

import pandas as pd
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.timeutil import get_zone, iso
from app.models import Hotspot
from app.services.queries import HotspotFilters, observed_frame


def _first_record(db: Session, demo: bool) -> datetime | None:
    return db.scalar(select(func.min(Hotspot.observed_at)).where(Hotspot.is_demo == demo))


def count(db: Session, f: HotspotFilters) -> int:
    return db.scalar(select(func.count()).select_from(Hotspot).where(*f.conditions())) or 0


def period_comparison(db: Session, f: HotspotFilters) -> dict:
    """Compara o período filtrado com o período imediatamente anterior, de igual duração."""
    length = f.end - f.start
    prev = replace(f, start=f.start - length - timedelta(seconds=1), end=f.start - timedelta(seconds=1))
    current_total, prev_total = count(db, f), count(db, prev)
    first = _first_record(db, f.demo)

    comparable, note = True, None
    if first is None:
        comparable, note = False, "Ainda não há dados armazenados para comparar."
    elif first > prev.start:
        comparable = False
        note = (
            "Dados insuficientes para comparar: os registros armazenados não cobrem "
            "todo o período anterior. A comparação aparecerá quando houver histórico suficiente."
        )
    change = None
    if comparable and prev_total > 0:
        change = round((current_total - prev_total) / prev_total * 100, 1)
    elif comparable and prev_total == 0:
        note = "O período anterior não teve focos registrados; variação percentual indefinida."

    return {
        "current": {"start": iso(f.start), "end": iso(f.end), "total": current_total},
        "previous": {"start": iso(prev.start), "end": iso(prev.end), "total": prev_total},
        "comparable": comparable,
        "change_pct": change,
        "note": note,
    }


def daily_series(db: Session, f: HotspotFilters) -> list[dict]:
    df = observed_frame(db, f)
    zone = get_zone(f.tz)
    to_local = lambda d: d.replace(tzinfo=timezone.utc).astimezone(zone).date()  # noqa: E731
    first = _first_record(db, f.demo)
    first_day = to_local(first) if first else None
    start_day, end_day = to_local(f.start), to_local(f.end)
    counts = df["local"].dt.date.value_counts().to_dict() if not df.empty else {}
    out, d = [], start_day
    while d <= end_day:
        covered = first_day is not None and d >= first_day
        out.append({"date": d.isoformat(), "count": int(counts.get(d, 0)) if covered else None})
        d += timedelta(days=1)
    return out


def monthly_series(db: Session, f: HotspotFilters) -> list[dict]:
    df = observed_frame(db, f)
    zone = get_zone(f.tz)
    to_local = lambda d: d.replace(tzinfo=timezone.utc).astimezone(zone).date()  # noqa: E731
    first = _first_record(db, f.demo)
    first_day = to_local(first) if first else None
    p_start, p_end = to_local(f.start), to_local(f.end)
    counts = (
        df["local"].dt.strftime("%Y-%m").value_counts().to_dict() if not df.empty else {}
    )
    out: list[dict] = []
    y, m = p_start.year, p_start.month
    while (y, m) <= (p_end.year, p_end.month):
        first_d, last_d = date(y, m, 1), date(y, m, calendar.monthrange(y, m)[1])
        partial = first_d < p_start or last_d > p_end or (first_day is not None and first_d < first_day)
        key = f"{y:04d}-{m:02d}"
        out.append({"month": key, "count": int(counts.get(key, 0)), "partial": partial})
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return out


def top_municipalities(db: Session, f: HotspotFilters, limit: int = 10) -> list[dict]:
    total = count(db, f) or 1
    rows = db.execute(
        select(Hotspot.municipality, Hotspot.state, func.count().label("n"))
        .where(*f.conditions(), Hotspot.municipality.is_not(None))
        .group_by(Hotspot.municipality, Hotspot.state)
        .order_by(func.count().desc(), Hotspot.municipality)
        .limit(limit)
    ).all()
    return [
        {"municipality": m, "state": s, "count": n, "share_pct": round(n / total * 100, 1)} for m, s, n in rows
    ]


def distinct_municipalities(db: Session, f: HotspotFilters) -> int:
    return db.scalar(
        select(func.count(func.distinct(Hotspot.municipality))).where(*f.conditions(), Hotspot.municipality.is_not(None))
    ) or 0
