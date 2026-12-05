"""Utilitários de tempo. Todos os horários são armazenados em UTC (sem tzinfo)."""
from __future__ import annotations

from datetime import datetime, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def iso(dt: datetime | None) -> str | None:
    """ISO 8601 com sufixo Z (os valores armazenados são sempre UTC)."""
    if dt is None:
        return None
    return dt.replace(microsecond=0).isoformat() + "Z"


def get_zone(name: str) -> ZoneInfo:
    try:
        return ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError) as exc:
        raise ValueError(f"Fuso horário inválido: {name}") from exc
