"""Classificação de risco por município (metodologia v1, explicável).

Resumo (detalhes em docs/METODOLOGIA_RISCO.md):
  score = 100 * soma(peso_i * fator_i) / soma(pesos dos fatores disponíveis)
  fatores (cada um normalizado em 0..1):
    volume            focos nos últimos 7 dias / teto
    concentracao_24h  focos nas últimas 24 h / teto
    tendencia         crescimento dos últimos 7 dias sobre os 7 anteriores / teto
    risco_fogo_inpe   média do "risco_fogo" que o INPE informa em cada foco
    dias_sem_chuva    média de "numero_dias_sem_chuva" informada pelo INPE / teto
Fatores sem dados suficientes são omitidos e os pesos restantes renormalizados.
É um indicador de ATENÇÃO, não uma previsão de que haverá incêndio.
"""
from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

import pandas as pd
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.timeutil import iso
from app.models import Hotspot
from app.risk.config import RiskConfig

METHOD_VERSION = "1.0"

FACTOR_LABELS = {
    "volume": "Focos nos últimos 7 dias",
    "concentracao_24h": "Focos nas últimas 24 horas",
    "tendencia": "Crescimento frente aos 7 dias anteriores",
    "risco_fogo_inpe": "Risco de fogo médio informado pelo INPE",
    "dias_sem_chuva": "Dias sem chuva (média informada pelo INPE)",
}

BASE_LIMITATIONS = [
    "Foco de calor detectado por satélite não é um incêndio confirmado; a ausência de foco não prova ausência de fogo.",
    "Só são classificados municípios com ao menos um foco nos últimos 7 dias.",
    "Risco de fogo e dias sem chuva são valores do INPE associados a cada foco; não há dados meteorológicos independentes integrados.",
    "O resultado indica prioridade de atenção, não uma previsão de que um incêndio ocorrerá.",
]


def categorize(score: float, cfg: RiskConfig) -> str:
    t = cfg.thresholds
    if score >= t.muito_alto:
        return "muito_alto"
    if score >= t.alto:
        return "alto"
    if score >= t.moderado:
        return "moderado"
    return "baixo"


def _clip01(x: float) -> float:
    return max(0.0, min(1.0, x))


def _load_frame(session: Session, since: datetime, until: datetime, demo: bool) -> pd.DataFrame:
    rows = session.execute(
        select(
            Hotspot.municipality,
            Hotspot.state,
            Hotspot.observed_at,
            Hotspot.lat,
            Hotspot.lon,
            Hotspot.fire_risk,
            Hotspot.days_without_rain,
        ).where(
            Hotspot.is_demo == demo,
            Hotspot.observed_at >= since,
            Hotspot.observed_at <= until,
            Hotspot.municipality.is_not(None),
        )
    ).all()
    return pd.DataFrame(
        rows,
        columns=["municipality", "state", "observed_at", "lat", "lon", "fire_risk", "days_without_rain"],
    )


def compute_risk_areas(
    session: Session, cfg: RiskConfig, now: datetime, demo: bool = False
) -> list[dict[str, Any]]:
    df = _load_frame(session, now - timedelta(days=14), now, demo)
    if df.empty:
        return []

    t7 = now - timedelta(days=7)
    t24 = now - timedelta(hours=24)
    w = cfg.weights.model_dump()
    caps = cfg.caps
    areas: list[dict[str, Any]] = []

    for (muni, state), g in df.groupby(["municipality", "state"], dropna=False):
        recent = g[g["observed_at"] >= t7]
        if recent.empty:
            continue
        prev = g[g["observed_at"] < t7]
        c7, c_prev = len(recent), len(prev)
        c24 = int((g["observed_at"] >= t24).sum())

        raw: dict[str, float | None] = {
            "volume": float(c7),
            "concentracao_24h": float(c24),
            "tendencia": None,
            "risco_fogo_inpe": None,
            "dias_sem_chuva": None,
        }
        norm: dict[str, float | None] = dict.fromkeys(raw)
        norm["volume"] = _clip01(c7 / caps.volume_focos_7d)
        norm["concentracao_24h"] = _clip01(c24 / caps.focos_24h)

        limitations = list(BASE_LIMITATIONS)

        if c_prev >= caps.min_focos_periodo_anterior:
            growth_pct = (c7 - c_prev) / c_prev * 100
            raw["tendencia"] = round(growth_pct, 1)
            norm["tendencia"] = _clip01(growth_pct / caps.crescimento_pct)
        else:
            limitations.append(
                f"Tendência não calculada: menos de {caps.min_focos_periodo_anterior} focos nos 7 dias anteriores."
            )

        fr = recent["fire_risk"].dropna()
        fr = fr[(fr >= 0) & (fr <= 1)]
        if not fr.empty:
            raw["risco_fogo_inpe"] = round(float(fr.mean()), 3)
            norm["risco_fogo_inpe"] = _clip01(float(fr.mean()))
        else:
            limitations.append("Risco de fogo do INPE ausente nos focos recentes deste município.")

        dr = recent["days_without_rain"].dropna()
        dr = dr[dr >= 0]
        if not dr.empty:
            raw["dias_sem_chuva"] = round(float(dr.mean()), 1)
            norm["dias_sem_chuva"] = _clip01(float(dr.mean()) / caps.dias_sem_chuva)
        else:
            limitations.append("Dias sem chuva ausentes nos focos recentes deste município.")

        used = [k for k, v in norm.items() if v is not None and w[k] > 0]
        total_w = sum(w[k] for k in used)
        if total_w <= 0:
            continue
        score = 100 * sum(w[k] * norm[k] for k in used) / total_w  # type: ignore[operator]

        if c7 < 3:
            limitations.append("Poucos focos no período (menos de 3): classificação com baixa confiança.")
        confidence = "alta" if len(used) == 5 and c7 >= 3 else "media" if len(used) >= 4 and c7 >= 3 else "baixa"

        factors = []
        for k in FACTOR_LABELS:
            n = norm[k]
            eff_w = (w[k] / total_w) if (k in used and total_w) else 0.0
            factors.append(
                {
                    "key": k,
                    "label": FACTOR_LABELS[k],
                    "available": n is not None,
                    "raw_value": raw[k],
                    "normalized": None if n is None else round(n, 3),
                    "weight": round(eff_w, 3),
                    "contribution": round(100 * eff_w * n, 1) if n is not None else 0.0,
                }
            )

        areas.append(
            {
                "region": str(muni),
                "state": None if pd.isna(state) else str(state),
                "category": categorize(score, cfg),
                "score": round(score, 1),
                "confidence": confidence,
                "analysed_at": iso(now),
                "centroid": {"lat": round(float(recent["lat"].mean()), 4), "lon": round(float(recent["lon"].mean()), 4)},
                "data_used": {
                    "focos_7d": c7,
                    "focos_7d_anteriores": c_prev,
                    "focos_24h": c24,
                    "ultimo_foco": iso(recent["observed_at"].max().to_pydatetime()),
                    "janela": "últimos 7 dias (comparado aos 7 dias anteriores)",
                },
                "factors": factors,
                "limitations": limitations,
            }
        )

    areas.sort(key=lambda a: (-a["score"], -a["data_used"]["focos_7d"], a["region"]))
    return areas


def methodology(cfg: RiskConfig) -> dict[str, Any]:
    return {
        "version": METHOD_VERSION,
        "summary": (
            "Indicador transparente de prioridade de atenção por município, calculado a partir dos focos "
            "de calor do INPE. Combina volume, concentração recente, tendência e dois atributos meteorológicos "
            "fornecidos pelo próprio INPE em cada foco. Não é um modelo de aprendizado de máquina nem uma "
            "previsão de incêndios, e seus pesos e limites ainda não foram validados cientificamente."
        ),
        "formula": "pontuação = 100 × Σ(peso × fator) ÷ Σ(pesos dos fatores disponíveis)",
        "factors": [
            {"key": k, "label": FACTOR_LABELS[k], "weight": getattr(cfg.weights, k)} for k in FACTOR_LABELS
        ],
        "caps": cfg.caps.model_dump(),
        "thresholds": cfg.thresholds.model_dump(),
        "categories": {
            "baixo": f"pontuação < {cfg.thresholds.moderado}",
            "moderado": f"{cfg.thresholds.moderado} ≤ pontuação < {cfg.thresholds.alto}",
            "alto": f"{cfg.thresholds.alto} ≤ pontuação < {cfg.thresholds.muito_alto}",
            "muito_alto": f"pontuação ≥ {cfg.thresholds.muito_alto}",
        },
        "alert_levels": cfg.alert_levels,
        "surge_threshold_24h": cfg.surge_threshold_24h,
        "limitations": BASE_LIMITATIONS,
    }
