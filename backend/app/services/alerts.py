"""Geração de alertas por regras documentadas (docs/METODOLOGIA_RISCO.md).

R1  risco_categoria  município cuja categoria de risco está entre os níveis configurados
                      (padrão: alto e muito alto) -> prioridade alta / crítica.
R2  surto_24h        município com N ou mais focos nas últimas 24 h (padrão: 10)
                      -> prioridade alta (>= N) ou crítica (>= 2N).

Um alerta por regra, região e dia (UTC). Alertas existentes não são recriados.
"""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Alert, AlertEvent
from app.risk.config import RiskConfig
from app.risk.engine import compute_risk_areas
from app.risk.engine import METHOD_VERSION

ALERT_SOURCE = f"INPE – Programa Queimadas (focos de calor) + metodologia de risco Anhangá v{METHOD_VERSION}"
DEMO_ALERT_SOURCE = f"DEMONSTRAÇÃO — DADOS FICTÍCIOS (não são do INPE) + metodologia de risco Anhangá v{METHOD_VERSION}"
CATEGORY_LABEL = {"moderado": "moderado", "alto": "alto", "muito_alto": "muito alto"}


def generate_alerts(session: Session, cfg: RiskConfig, now: datetime, demo: bool = False) -> list[Alert]:
    areas = compute_risk_areas(session, cfg, now, demo)
    created: list[Alert] = []
    day = now.strftime("%Y%m%d")

    def add(rule: str, level: str, area: dict, reason: str) -> None:
        key = f"{rule}:{area['region']}:{area['state']}:{day}:{int(demo)}"
        if session.scalar(select(Alert.id).where(Alert.dedupe_key == key)):
            return
        alert = Alert(
            dedupe_key=key,
            rule=rule,
            level=level,
            region=area["region"],
            state=area["state"],
            reason=reason,
            source=DEMO_ALERT_SOURCE if demo else ALERT_SOURCE,
            status="aberto",
            created_at=now,
            updated_at=now,
            is_demo=demo,
        )
        session.add(alert)
        session.flush()
        session.add(AlertEvent(alert_id=alert.id, at=now, action="criado", actor="sistema", note=reason))
        created.append(alert)

    for area in areas:
        d = area["data_used"]
        if area["category"] in cfg.alert_levels:
            level = "critica" if area["category"] == "muito_alto" else "alta"
            add(
                "risco_categoria",
                level,
                area,
                f"Risco {CATEGORY_LABEL[area['category']]} (pontuação {area['score']}): "
                f"{d['focos_7d']} focos em 7 dias, {d['focos_24h']} nas últimas 24 h.",
            )
        n = cfg.surge_threshold_24h
        if d["focos_24h"] >= n:
            level = "critica" if d["focos_24h"] >= 2 * n else "alta"
            add(
                "surto_24h",
                level,
                area,
                f"{d['focos_24h']} focos de calor detectados nas últimas 24 h (limite configurado: {n}).",
            )
    session.commit()
    return created
