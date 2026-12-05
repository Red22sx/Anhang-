"""Publicação do frontend compilado pela própria API (um único serviço em hospedagem)
e cabeçalhos de segurança HTTP."""
from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

# CSP: só recursos do próprio site + tiles do OpenStreetMap. 'unsafe-inline' em estilos é
# necessário para Leaflet e Recharts (posicionam elementos por style inline).
CSP = "; ".join(
    [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob: https://tile.openstreetmap.org https://*.tile.openstreetmap.org",
        "font-src 'self' data:",
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
    ]
)


def add_security_headers(app: FastAPI, production: bool) -> None:
    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        response = await call_next(request)
        h = response.headers
        h.setdefault("X-Content-Type-Options", "nosniff")
        h.setdefault("X-Frame-Options", "DENY")
        h.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        h.setdefault("Permissions-Policy", "geolocation=(), microphone=(), camera=()")
        if production:
            h.setdefault("Strict-Transport-Security", "max-age=31536000")
        if request.url.path.startswith("/api/"):
            h.setdefault("Cache-Control", "no-store")
        elif request.url.path.startswith("/assets/"):
            h.setdefault("Cache-Control", "public, max-age=31536000, immutable")
        return response


def mount_frontend(app: FastAPI, dist: Path) -> None:
    """Serve o build do Vite. Rotas do React (ex.: /risco) devolvem index.html;
    arquivos inexistentes com extensão e rotas /api/ desconhecidas devolvem 404 de verdade."""
    root = dist.resolve()
    index = root / "index.html"
    if (root / "assets").is_dir():
        app.mount("/assets", StaticFiles(directory=root / "assets"), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def frontend(full_path: str):
        if full_path == "api" or full_path.startswith("api/"):
            raise HTTPException(404, "Rota da API não encontrada.")
        if full_path:
            candidate = (root / full_path).resolve()
            if candidate.is_file() and root in candidate.parents:
                return FileResponse(candidate)
            if "." in Path(full_path).name:
                raise HTTPException(404, "Arquivo não encontrado.")
        return FileResponse(index, headers={"Cache-Control": "no-cache", "Content-Security-Policy": CSP})
