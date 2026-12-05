from __future__ import annotations

import csv
import io
from collections.abc import Iterator

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_cfg, get_db, hotspot_filters
from app.core.config import Settings
from app.core.timeutil import iso, utcnow
from app.models import Hotspot
from app.schemas.api import HotspotList, HotspotOut
from app.services.queries import HotspotFilters

router = APIRouter(prefix="/hotspots", tags=["focos de calor"])

MAX_PAGE = 5000
EXPORT_LIMIT = 500_000
EXPORT_COLUMNS = [
    ("id", "id"), ("observado_em_utc", "observed_at"), ("latitude", "lat"), ("longitude", "lon"),
    ("satelite", "satellite"), ("municipio", "municipality"), ("estado", "state"), ("bioma", "biome"),
    ("dias_sem_chuva", "days_without_rain"), ("precipitacao_mm", "precipitation"),
    ("risco_fogo", "fire_risk"), ("frp_mw", "frp"), ("fonte", "source"),
    ("arquivo_fonte", "source_file"), ("coletado_em_utc", "collected_at"),
]


@router.get("", response_model=HotspotList)
def list_hotspots(
    f: HotspotFilters = Depends(hotspot_filters),
    limit: int = Query(2000, ge=1, le=MAX_PAGE),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
) -> HotspotList:
    total = db.scalar(select(func.count()).select_from(Hotspot).where(*f.conditions())) or 0
    rows = db.scalars(
        select(Hotspot).where(*f.conditions()).order_by(Hotspot.observed_at.desc(), Hotspot.id.desc()).limit(limit).offset(offset)
    ).all()
    return HotspotList(
        total=total,
        limit=limit,
        offset=offset,
        truncated=offset + len(rows) < total,
        items=[HotspotOut.model_validate(r) for r in rows],
    )


@router.get("/export.csv")
def export_csv(
    request: Request,
    f: HotspotFilters = Depends(hotspot_filters),
    include_metadata: bool = Query(False, description="Acrescenta linhas '#' com fonte e período"),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_cfg),
) -> StreamingResponse:
    total = db.scalar(select(func.count()).select_from(Hotspot).where(*f.conditions())) or 0
    if total > EXPORT_LIMIT:
        raise HTTPException(413, f"Muitos registros ({total}). Reduza o período ou use filtros (limite: {EXPORT_LIMIT}).")

    factory = request.app.state.session_factory
    demo = settings.demo_mode

    def rows() -> Iterator[str]:
        # Sessão própria: a da dependência pode ser fechada antes do fim do streaming.
        with factory() as gs:
            buf = io.StringIO()
            w = csv.writer(buf)
            yield "\ufeff"
            if include_metadata:
                sources = [x for (x,) in gs.execute(select(Hotspot.source).where(*f.conditions()).distinct())]
                for line in (
                    "Anhangá — exportação de focos de calor",
                    f"Fonte: {'; '.join(sources) or 'sem registros'}",
                    f"Período consultado (UTC): {iso(f.start)} a {iso(f.end)}",
                    f"Filtros: estado={f.state or 'todos'}; município={f.municipality or 'todos'}; satélite={f.satellite or 'todos'}",
                    f"Gerado em (UTC): {iso(utcnow())}",
                    f"Total de registros: {total}",
                    "Aviso: foco de calor detectado por satélite não equivale a incêndio confirmado.",
                    *(["ATENÇÃO: dados de DEMONSTRAÇÃO (fictícios)"] if demo else []),
                ):
                    yield f"# {line}\r\n"
            w.writerow([h for h, _ in EXPORT_COLUMNS])
            yield buf.getvalue()
            buf.seek(0), buf.truncate(0)
            stmt = select(Hotspot).where(*f.conditions()).order_by(Hotspot.observed_at.desc(), Hotspot.id.desc())
            for h in gs.scalars(stmt.execution_options(yield_per=1000)):
                w.writerow([
                    iso(v) if hasattr(v, "isoformat") else ("" if v is None else v)
                    for v in (getattr(h, attr) for _, attr in EXPORT_COLUMNS)
                ])
                if buf.tell() > 64_000:
                    yield buf.getvalue()
                    buf.seek(0), buf.truncate(0)
            yield buf.getvalue()

    return StreamingResponse(
        rows(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="anhanga-focos.csv"'},
    )


@router.get("/{hotspot_id}", response_model=HotspotOut)
def get_hotspot(hotspot_id: int, db: Session = Depends(get_db), settings: Settings = Depends(get_cfg)) -> HotspotOut:
    row = db.get(Hotspot, hotspot_id)
    if row is None or row.is_demo != settings.demo_mode:
        raise HTTPException(404, "Foco de calor não encontrado.")
    return HotspotOut.model_validate(row)
