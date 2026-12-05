"""Sincronização com o INPE: planejamento, download, validação, deduplicação e registro.

Garantias:
- Só uma sincronização por vez (trava em processo + verificação no banco).
- Cada arquivo é gravado em sua própria transação: uma falha não corrompe o que já foi salvo.
- Se a fonte estiver fora do ar, os dados anteriores continuam disponíveis.
"""
from __future__ import annotations

import logging
import threading
from datetime import datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings
from app.core.timeutil import utcnow
from app.ingestion.inpe import (
    SOURCE_LABEL,
    InpeClient,
    InvalidSourceResponse,
    RemoteFile,
    SourceUnavailable,
    parse_hotspots_csv,
)
from app.models import Hotspot, SyncRun, SyncState
from app.risk.config import load_config
from app.services.alerts import generate_alerts

log = logging.getLogger("anhanga.sync")

_lock = threading.Lock()
STALE_RUN_MINUTES = 30
MAX_10MIN_FILES = 300
INSERT_CHUNK = 500


class SyncAlreadyRunning(Exception):
    pass


def sync_in_progress() -> bool:
    """True se há uma sincronização em execução neste processo."""
    return _lock.locked()


def _get_state(s: Session, key: str) -> str | None:
    row = s.get(SyncState, key)
    return row.value if row else None


def _set_state(s: Session, key: str, value: str) -> None:
    row = s.get(SyncState, key)
    if row:
        row.value = value
    else:
        s.add(SyncState(key=key, value=value))


def insert_new(s: Session, records: list[dict], collected_at: datetime) -> tuple[int, int]:
    """Insere apenas os registros cuja chave natural ainda não existe. Retorna (novos, duplicados)."""
    inserted = duplicates = 0
    for i in range(0, len(records), INSERT_CHUNK):
        chunk = records[i : i + INSERT_CHUNK]
        keys = [r["natural_key"] for r in chunk]
        existing = set(s.scalars(select(Hotspot.natural_key).where(Hotspot.natural_key.in_(keys))))
        for r in chunk:
            if r["natural_key"] in existing:
                duplicates += 1
                continue
            s.add(Hotspot(**r, source=SOURCE_LABEL, collected_at=collected_at, is_demo=False))
            inserted += 1
    return inserted, duplicates


def _plan(
    s: Session, client: InpeClient, settings: Settings, now: datetime, errors: list[str]
) -> list[RemoteFile]:
    plan: list[RemoteFile] = []

    try:
        daily = client.list_files("diario")
        last_daily = _get_state(s, "last_daily_stamp")
        floor = (now - timedelta(days=settings.backfill_days)).strftime("%Y%m%d")
        if last_daily:
            # Reprocessa o dia anterior ao último: arquivos recentes podem ter sido parciais.
            prev = (datetime.strptime(last_daily, "%Y%m%d") - timedelta(days=1)).strftime("%Y%m%d")
            floor = max(floor, prev)
        plan += [f for f in daily if f.stamp >= floor]
    except (SourceUnavailable, InvalidSourceResponse) as exc:
        errors.append(f"Listagem diária: {exc}")

    if settings.sync_use_10min:
        try:
            ten = client.list_files("10min")
            last_ten = _get_state(s, "last_10min_stamp")
            if last_ten:
                ten = [f for f in ten if f.stamp > last_ten]
            plan += ten[-MAX_10MIN_FILES:]
        except (SourceUnavailable, InvalidSourceResponse) as exc:
            errors.append(f"Listagem de 10 minutos: {exc}")
    return plan


def run_sync(
    session_factory: sessionmaker[Session],
    settings: Settings,
    client: InpeClient,
    trigger: str = "manual",
    now: datetime | None = None,
) -> int:
    """Executa uma sincronização completa e devolve o id do SyncRun."""
    if not _lock.acquire(blocking=False):
        raise SyncAlreadyRunning("Já existe uma sincronização em andamento.")
    try:
        now = now or utcnow()
        with session_factory() as s:
            for stale in s.scalars(
                select(SyncRun).where(
                    SyncRun.status == "running",
                    SyncRun.started_at < now - timedelta(minutes=STALE_RUN_MINUTES),
                )
            ):
                stale.status, stale.finished_at = "failed", now
                stale.error_message = "Interrompida (processo encerrado antes de concluir)."
            s.commit()
            if s.scalar(select(func.count()).select_from(SyncRun).where(SyncRun.status == "running")):
                raise SyncAlreadyRunning("Já existe uma sincronização em andamento.")
            run = SyncRun(started_at=now, status="running", trigger=trigger)
            s.add(run)
            s.commit()
            run_id = run.id
        _execute(session_factory, settings, client, run_id, now)
        return run_id
    finally:
        _lock.release()


def _execute(
    session_factory: sessionmaker[Session],
    settings: Settings,
    client: InpeClient,
    run_id: int,
    now: datetime,
) -> None:
    errors: list[str] = []
    totals = dict(files_total=0, files_ok=0, rows_read=0, rows_inserted=0, rows_duplicate=0, rows_invalid=0, rows_out_of_scope=0)
    states = settings.states_set

    with session_factory() as s:
        plan = _plan(s, client, settings, now, errors)
    totals["files_total"] = len(plan)

    # Avança o marcador de cada produto apenas enquanto os arquivos forem bem-sucedidos em sequência.
    contiguous = {"diario": True, "10min": True}
    new_state: dict[str, str] = {}

    for f in plan:
        try:
            content = client.download(f)
            parsed = parse_hotspots_csv(content, source_file=f.name, states=states)
            with session_factory() as s:
                inserted, dup = insert_new(s, parsed.records, utcnow())
                s.commit()
        except (SourceUnavailable, InvalidSourceResponse) as exc:
            errors.append(f"{f.name}: {exc}")
            contiguous[f.kind] = False
            log.warning("Arquivo %s falhou: %s", f.name, exc)
            continue
        except Exception as exc:  # erro inesperado em um arquivo não derruba os demais
            errors.append(f"{f.name}: erro inesperado ({type(exc).__name__})")
            contiguous[f.kind] = False
            log.exception("Erro inesperado ao processar %s", f.name)
            continue

        totals["files_ok"] += 1
        totals["rows_read"] += parsed.rows_read
        totals["rows_inserted"] += inserted
        totals["rows_duplicate"] += dup
        totals["rows_invalid"] += parsed.rows_invalid
        totals["rows_out_of_scope"] += parsed.rows_out_of_scope
        if contiguous[f.kind]:
            new_state["last_daily_stamp" if f.kind == "diario" else "last_10min_stamp"] = f.stamp

    nothing_to_do = totals["files_total"] == 0 and not errors
    if nothing_to_do or (totals["files_ok"] == totals["files_total"] and not errors):
        status = "success"
    elif totals["files_ok"] > 0:
        status = "partial"
    else:
        status = "failed"

    with session_factory() as s:
        for k, v in new_state.items():
            _set_state(s, k, v)
        run = s.get(SyncRun, run_id)
        assert run is not None
        for k, v in totals.items():
            setattr(run, k, v)
        run.status = status
        run.finished_at = utcnow()
        run.error_message = "\n".join(errors[:20])[:4000] or None
        s.commit()

        if status in ("success", "partial") and totals["rows_inserted"] > 0 and not settings.demo_mode:
            try:
                generate_alerts(s, load_config(s), utcnow(), demo=False)
            except Exception:  # alertas não podem invalidar uma sincronização concluída
                log.exception("Falha ao gerar alertas após a sincronização")
    log.info("Sincronização %s concluída: %s %s", run_id, status, totals)
