"""Execução da sincronização em segundo plano (agendador e disparo manual)."""
from __future__ import annotations

import asyncio
import logging

from fastapi import FastAPI

from app.ingestion.inpe import InpeClient
from app.services.sync import SyncAlreadyRunning, run_sync, sync_in_progress

log = logging.getLogger("anhanga.runner")


def sync_once(app: FastAPI, trigger: str) -> None:
    settings = app.state.settings
    client = InpeClient(
        settings.inpe_base_url,
        timeout=settings.http_timeout_seconds,
        transport=getattr(app.state, "http_transport", None),
    )
    try:
        run_sync(app.state.session_factory, settings, client, trigger=trigger)
    except SyncAlreadyRunning:
        log.info("Sincronização ignorada: já existe uma em andamento.")
    except Exception:
        log.exception("Falha inesperada na sincronização (%s)", trigger)
    finally:
        client.close()


async def scheduler_loop(app: FastAPI) -> None:
    settings = app.state.settings
    await asyncio.sleep(3)  # deixa o servidor terminar de subir
    while True:
        if not sync_in_progress():
            await asyncio.to_thread(sync_once, app, "scheduler")
        await asyncio.sleep(settings.effective_sync_interval * 60)
