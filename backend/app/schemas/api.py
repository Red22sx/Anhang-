"""Esquemas (Pydantic) de entrada e saída da API."""
from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_serializer

from app.core.timeutil import iso


class _UtcModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    @field_serializer("*", when_used="json", check_fields=False)
    def _ser_dt(self, v):  # datetimes armazenados em UTC -> ISO com "Z"
        return iso(v) if isinstance(v, datetime) else v


class HotspotOut(_UtcModel):
    id: int
    lat: float
    lon: float
    observed_at: datetime
    collected_at: datetime
    satellite: str | None
    municipality: str | None
    state: str | None
    biome: str | None
    days_without_rain: int | None
    precipitation: float | None
    fire_risk: float | None
    frp: float | None
    source: str
    source_file: str | None


class HotspotList(BaseModel):
    total: int
    limit: int
    offset: int
    truncated: bool
    items: list[HotspotOut]


class AlertOut(_UtcModel):
    id: int
    rule: str
    level: str
    region: str
    state: str | None
    reason: str
    source: str
    status: str
    created_at: datetime
    updated_at: datetime


class AlertEventOut(_UtcModel):
    id: int
    at: datetime
    action: str
    actor: str
    note: str | None


class AlertPatch(BaseModel):
    status: Literal["aberto", "lido", "resolvido"]
    note: str | None = Field(default=None, max_length=500)


class LoginIn(BaseModel):
    username: str = Field(min_length=1, max_length=60)
    password: str = Field(min_length=1, max_length=200)
