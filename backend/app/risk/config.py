"""Parâmetros da metodologia de risco (editáveis por administradores, com auditoria)."""
from __future__ import annotations

import json

from pydantic import BaseModel, Field, model_validator
from sqlalchemy.orm import Session

from app.core.timeutil import utcnow
from app.models import AppSetting, AuditLog

SETTING_KEY = "risk_config"
CATEGORIES = ["baixo", "moderado", "alto", "muito_alto"]


class Weights(BaseModel):
    volume: float = Field(0.35, ge=0)
    concentracao_24h: float = Field(0.15, ge=0)
    tendencia: float = Field(0.15, ge=0)
    risco_fogo_inpe: float = Field(0.25, ge=0)
    dias_sem_chuva: float = Field(0.10, ge=0)


class Caps(BaseModel):
    """Valores a partir dos quais cada fator atinge o máximo (100%)."""

    volume_focos_7d: float = Field(30, gt=0)
    focos_24h: float = Field(10, gt=0)
    dias_sem_chuva: float = Field(15, gt=0)
    crescimento_pct: float = Field(100, gt=0)
    min_focos_periodo_anterior: int = Field(3, ge=1)


class Thresholds(BaseModel):
    moderado: float = Field(25, ge=0, le=100)
    alto: float = Field(50, ge=0, le=100)
    muito_alto: float = Field(75, ge=0, le=100)


class RiskConfig(BaseModel):
    weights: Weights = Weights()
    caps: Caps = Caps()
    thresholds: Thresholds = Thresholds()
    alert_levels: list[str] = ["alto", "muito_alto"]
    surge_threshold_24h: int = Field(10, ge=1)

    @model_validator(mode="after")
    def _check(self) -> "RiskConfig":
        w = self.weights
        if (w.volume + w.concentracao_24h + w.tendencia + w.risco_fogo_inpe + w.dias_sem_chuva) <= 0:
            raise ValueError("A soma dos pesos deve ser maior que zero.")
        t = self.thresholds
        if not (t.moderado < t.alto < t.muito_alto):
            raise ValueError("Os limites devem ser crescentes: moderado < alto < muito alto.")
        bad = [c for c in self.alert_levels if c not in CATEGORIES[1:]]
        if bad:
            raise ValueError(f"Níveis de alerta inválidos: {bad}")
        return self


def load_config(session: Session) -> RiskConfig:
    row = session.get(AppSetting, SETTING_KEY)
    if row is None:
        return RiskConfig()
    try:
        return RiskConfig.model_validate(json.loads(row.value_json))
    except ValueError:
        # Valor armazenado inválido: volta ao padrão em vez de derrubar a análise.
        return RiskConfig()


def save_config(session: Session, cfg: RiskConfig, actor: str) -> None:
    now = utcnow()
    before = load_config(session).model_dump()
    row = session.get(AppSetting, SETTING_KEY)
    payload = json.dumps(cfg.model_dump(), ensure_ascii=False)
    if row is None:
        session.add(AppSetting(key=SETTING_KEY, value_json=payload, updated_at=now, updated_by=actor))
    else:
        row.value_json, row.updated_at, row.updated_by = payload, now, actor
    changes = {
        k: {"de": before[k], "para": v} for k, v in cfg.model_dump().items() if before[k] != v
    }
    session.add(
        AuditLog(
            at=now,
            actor=actor,
            action="risk_config.update",
            detail=json.dumps(changes, ensure_ascii=False),
        )
    )
    session.commit()
