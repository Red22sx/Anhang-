"""Filtros, períodos e agregações compartilhados pelos endpoints."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone

import pandas as pd
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.timeutil import get_zone, iso
from app.models import Hotspot, SyncRun


@dataclass(frozen=True)
class HotspotFilters:
    start: datetime  # UTC, inclusivo
    end: datetime  # UTC, inclusivo
    state: str | None
    municipality: str | None
    satellite: str | None
    tz: str
    demo: bool

    def conditions(self) -> list:
        conds = [
            Hotspot.is_demo == self.demo,
            Hotspot.observed_at >= self.start,
            Hotspot.observed_at <= self.end,
        ]
        if self.state:
            conds.append(Hotspot.state == self.state.strip().upper())
        if self.municipality:
            conds.append(Hotspot.municipality == self.municipality.strip().upper())
        if self.satellite:
            conds.append(Hotspot.satellite == self.satellite.strip())
        return conds


def resolve_period(
    days: int | None, start: date | None, end: date | None, tz: str, now: datetime
) -> tuple[datetime, datetime]:
    """Período em UTC. Com start/end (datas no fuso informado) valem as datas; senão, as últimas N*24 h."""
    if start is None and end is None:
        return now - timedelta(days=days or 7), now
    zone = get_zone(tz)
    today_local = now.replace(tzinfo=timezone.utc).astimezone(zone).date()
    s = start or (end - timedelta(days=(days or 7) - 1))  # type: ignore[operator]
    e = end or today_local
    if s > e:
        raise ValueError("A data inicial não pode ser posterior à data final.")
    s_utc = datetime.combine(s, time.min, tzinfo=zone).astimezone(timezone.utc).replace(tzinfo=None)
    e_utc = datetime.combine(e, time.max, tzinfo=zone).astimezone(timezone.utc).replace(tzinfo=None)
    return s_utc, min(e_utc, now) if e >= today_local else e_utc


def observed_frame(session: Session, f: HotspotFilters) -> pd.DataFrame:
    """Instantes (UTC) e municípios dos registros filtrados, com coluna 'local' no fuso pedido."""
    rows = session.execute(
        select(Hotspot.observed_at, Hotspot.municipality, Hotspot.state).where(*f.conditions())
    ).all()
    df = pd.DataFrame(rows, columns=["observed_at", "municipality", "state"])
    if df.empty:
        df["local"] = pd.Series(dtype="datetime64[ns]")
        return df
    df["local"] = (
        pd.to_datetime(df["observed_at"]).dt.tz_localize("UTC").dt.tz_convert(get_zone(f.tz)).dt.tz_localize(None)
    )
    return df


def coverage(session: Session, demo: bool) -> dict:
    first, last, total = session.execute(
        select(func.min(Hotspot.observed_at), func.max(Hotspot.observed_at), func.count()).where(
            Hotspot.is_demo == demo
        )
    ).one()
    return {"first_record_at": iso(first), "last_record_at": iso(last), "total_records": total}


def sync_status(session: Session, settings: Settings, now: datetime) -> dict:
    demo = settings.demo_mode
    cov = coverage(session, demo)
    last_finished = session.scalar(
        select(SyncRun).where(SyncRun.status != "running").order_by(SyncRun.started_at.desc()).limit(1)
    )
    last_success = session.scalar(
        select(SyncRun).where(SyncRun.status == "success").order_by(SyncRun.finished_at.desc()).limit(1)
    )
    running = bool(session.scalar(select(func.count()).select_from(SyncRun).where(SyncRun.status == "running")))

    if demo:
        freshness = "demonstracao"
    elif last_finished is None:
        freshness = "sem_sincronizacao"
    elif last_finished.status == "failed":
        freshness = "indisponivel"
    elif last_finished.status == "partial":
        freshness = "parcial"
    else:
        age = now - (last_finished.finished_at or now)
        freshness = "atualizado" if age <= timedelta(minutes=settings.stale_after_minutes) else "desatualizado"

    def run_info(r: SyncRun | None) -> dict | None:
        if r is None:
            return None
        return {
            "id": r.id,
            "status": r.status,
            "trigger": r.trigger,
            "started_at": iso(r.started_at),
            "finished_at": iso(r.finished_at),
            "files_ok": r.files_ok,
            "files_total": r.files_total,
            "rows_inserted": r.rows_inserted,
        }

    return {
        "freshness": freshness,
        "running": running,
        "has_data": cov["total_records"] > 0,
        "last_success_at": iso(last_success.finished_at) if last_success else None,
        "last_attempt": run_info(last_finished),
        "last_record_observed_at": cov["last_record_at"],
        "first_record_observed_at": cov["first_record_at"],
        "total_records": cov["total_records"],
    }
