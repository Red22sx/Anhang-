"""Ponto de entrada da API do Anhangá.

Executar (a partir da pasta backend/):
    uvicorn app.main:app --reload --port 8000
"""
from __future__ import annotations

import asyncio
import logging
import secrets
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session, sessionmaker

from app.api import admin, alerts, history, hotspots, overview, risk, system
from app.core.config import APP_VERSION, Settings, get_settings
from app.core.database import make_engine, make_session_factory
from app.core.migrations import migrate
from app.services.runner import scheduler_loop
from app.web import add_security_headers, mount_frontend

log = logging.getLogger("anhanga")


def create_app(
    settings: Settings | None = None,
    session_factory: sessionmaker[Session] | None = None,
    start_scheduler: bool = True,
) -> FastAPI:
    settings = settings or get_settings()
    settings.validate_for_production()
    logging.basicConfig(level=settings.log_level.upper(), format="%(asctime)s %(levelname)s %(name)s: %(message)s")

    if session_factory is None:
        engine = make_engine(settings.effective_database_url)
        migrate(engine)
        session_factory = make_session_factory(engine)

    if settings.demo_mode and settings.demo_autoseed:
        from app.core.timeutil import utcnow
        from app.services.demo import seed_demo

        with session_factory() as s:
            n = seed_demo(s, utcnow())
        log.warning("MODO DEMONSTRAÇÃO: %s focos FICTÍCIOS gerados ao iniciar.", n)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        task = None
        if start_scheduler and settings.sync_enabled and not settings.demo_mode:
            task = asyncio.create_task(scheduler_loop(app))
            log.info("Sincronização automática a cada %s min.", settings.effective_sync_interval)
        yield
        if task:
            task.cancel()

    app = FastAPI(
        title="Anhangá — API",
        version=APP_VERSION,
        description="Monitoramento de focos de calor e apoio à prevenção de queimadas na Amazônia.",
        docs_url=None if settings.is_production else "/docs",
        redoc_url=None if settings.is_production else "/redoc",
        openapi_url=None if settings.is_production else "/openapi.json",
        lifespan=lifespan,
    )
    app.state.settings = settings
    app.state.session_factory = session_factory
    app.state.secret_key = settings.secret_key or secrets.token_urlsafe(32)
    if not settings.secret_key:
        log.warning("SECRET_KEY não definida: sessões administrativas serão invalidadas a cada reinício.")

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_list,
        allow_methods=["GET", "POST", "PUT", "PATCH"],
        allow_headers=["Authorization", "Content-Type"],
    )

    add_security_headers(app, settings.is_production)

    prefix = "/api/v1"
    for module in (system, overview, hotspots, risk, history, alerts, admin):
        app.include_router(module.router, prefix=prefix)

    @app.exception_handler(Exception)
    async def unhandled(_: Request, exc: Exception) -> JSONResponse:
        log.exception("Erro não tratado", exc_info=exc)
        return JSONResponse({"detail": "Erro interno do servidor. Tente novamente mais tarde."}, status_code=500)

    # Por último: a rota "pega-tudo" do frontend não pode esconder as rotas da API.
    dist = settings.frontend_path
    if dist is not None:
        mount_frontend(app, dist)
        log.info("Servindo o frontend de %s", dist)
    else:
        log.info("Frontend compilado não encontrado: apenas a API está ativa (modo desenvolvimento).")

    return app


app = create_app()
