"""Dados de DEMONSTRAÇÃO — inteiramente fictícios.

Ficam marcados com is_demo=True e só aparecem na API quando DEMO_MODE=true;
nesse modo os dados reais ficam ocultos, para nunca se misturarem.
Os "municípios" são rótulos genéricos ("DEMO – Área 01"), não municípios reais.
"""
from __future__ import annotations

import random
from datetime import datetime, timedelta

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models import Alert, AlertEvent, Hotspot
from app.risk.config import RiskConfig
from app.services.alerts import generate_alerts

DEMO_SOURCE = "DEMONSTRAÇÃO — DADOS FICTÍCIOS (não são do INPE)"
# Focos fictícios em 14 dias por área; escolhidos para cobrir as quatro categorias de risco.
INTENSITIES = [6, 22, 45, 90, 150, 260]
CENTERS = [(-3.1, -60.0), (-4.2, -62.5), (-6.5, -63.0), (-7.8, -63.5), (-2.6, -57.0), (-5.0, -66.5)]


def seed_demo(session: Session, now: datetime, seed: int = 42) -> int:
    clear_demo(session)
    rng = random.Random(seed)
    count = 0
    for i, ((clat, clon), intensity) in enumerate(zip(CENTERS, INTENSITIES), start=1):
        for _ in range(intensity):
            age_h = rng.random() ** 1.6 * 14 * 24  # mais focos recentes
            observed = now - timedelta(hours=age_h)
            lat, lon = clat + rng.gauss(0, 0.25), clon + rng.gauss(0, 0.25)
            sat = rng.choice(["DEMO-SAT-A", "DEMO-SAT-B"])
            session.add(
                Hotspot(
                    natural_key=f"DEMO|{i}|{lat:.4f}|{lon:.4f}|{observed:%Y%m%d%H%M%S}",
                    lat=lat,
                    lon=lon,
                    observed_at=observed.replace(microsecond=0),
                    satellite=sat,
                    municipality=f"DEMO – ÁREA {i:02d}",
                    state="AMAZONAS",
                    country="Brasil",
                    biome="Amazônia",
                    days_without_rain=int(rng.uniform(0, 4 + intensity / 12)),
                    precipitation=0.0,
                    fire_risk=round(min(1.0, max(0.0, rng.gauss(0.15 + intensity / 400, 0.12))), 2),
                    frp=round(rng.uniform(5, 120), 1),
                    source=DEMO_SOURCE,
                    source_file="demo",
                    collected_at=now,
                    is_demo=True,
                )
            )
            count += 1
    session.commit()
    generate_alerts(session, RiskConfig(), now, demo=True)
    return count


def clear_demo(session: Session) -> None:
    ids = list(session.scalars(select(Alert.id).where(Alert.is_demo)))
    if ids:
        session.execute(delete(AlertEvent).where(AlertEvent.alert_id.in_(ids)))
    session.execute(delete(Alert).where(Alert.is_demo))
    session.execute(delete(Hotspot).where(Hotspot.is_demo))
    session.commit()
