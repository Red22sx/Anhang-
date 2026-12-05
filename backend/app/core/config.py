"""Configuração central do Anhangá, lida de variáveis de ambiente / arquivo .env."""
from __future__ import annotations

import unicodedata
from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_DIR = Path(__file__).resolve().parents[3]
APP_VERSION = "0.2.0"

# O Programa Queimadas publica arquivos novos a cada 10 minutos; consultar a
# fonte com mais frequência do que isso não traz dados novos.
MIN_SYNC_INTERVAL_MINUTES = 10


def strip_accents(value: str) -> str:
    return "".join(
        c for c in unicodedata.normalize("NFKD", value) if not unicodedata.combining(c)
    )


def normalize_name(value: str) -> str:
    """Nome em caixa alta e sem acentos, para comparar estados/municípios."""
    return strip_accents(value).strip().upper()


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=ROOT_DIR / ".env", env_file_encoding="utf-8", extra="ignore"
    )

    app_env: str = "development"
    database_url: str = ""
    # Pasta do banco SQLite (em hospedagem, aponte para um disco persistente, ex.: /data).
    data_dir: str = ""
    # Pasta do frontend já compilado (npm run build). Se existir, a API o serve na raiz "/".
    frontend_dist: str = ""
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    log_level: str = "INFO"

    # Fonte de dados (INPE – Programa Queimadas)
    inpe_base_url: str = "https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv"
    monitored_states: str = "AMAZONAS"
    sync_enabled: bool = True
    sync_interval_minutes: int = 30
    sync_use_10min: bool = True
    backfill_days: int = 14
    http_timeout_seconds: float = 60.0
    stale_after_minutes: int = 120

    # Modo demonstração (dados FICTÍCIOS, isolados dos reais)
    demo_mode: bool = False
    demo_autoseed: bool = False   # em modo demonstração, recria os dados fictícios ao iniciar

    # Administração
    admin_username: str = "admin"
    admin_password_hash: str = ""
    secret_key: str = ""
    token_ttl_minutes: int = 480

    @property
    def is_production(self) -> bool:
        return self.app_env.lower() == "production"

    @property
    def effective_database_url(self) -> str:
        if self.database_url:
            url = self.database_url.strip()
            # Provedores (Render, Heroku, Railway) entregam "postgres://..." ou "postgresql://...".
            for prefix in ("postgres://", "postgresql://"):
                if url.startswith(prefix):
                    return "postgresql+psycopg://" + url[len(prefix):]
            return url
        data_dir = Path(self.data_dir) if self.data_dir else ROOT_DIR / "data"
        data_dir.mkdir(parents=True, exist_ok=True)
        return f"sqlite:///{(data_dir / 'anhanga.db').as_posix()}"

    @property
    def frontend_path(self) -> Path | None:
        """Pasta do frontend compilado, se existir com index.html."""
        path = Path(self.frontend_dist) if self.frontend_dist else ROOT_DIR / "frontend" / "dist"
        return path if (path / "index.html").is_file() else None

    def validate_for_production(self) -> None:
        """Em produção, recusa iniciar com configuração insegura (mensagem clara em vez de falha silenciosa)."""
        if not self.is_production:
            return
        if len(self.secret_key) < 32:
            raise RuntimeError(
                "SECRET_KEY ausente ou curta (mínimo 32 caracteres) com APP_ENV=production. "
                'Gere uma com: python -c "import secrets; print(secrets.token_urlsafe(48))"'
            )

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def states_set(self) -> set[str] | None:
        """Estados monitorados (normalizados). None = todos os estados."""
        items = {normalize_name(s) for s in self.monitored_states.split(",") if s.strip()}
        if not items or items & {"*", "TODOS"}:
            return None
        return items

    @property
    def effective_sync_interval(self) -> int:
        return max(MIN_SYNC_INTERVAL_MINUTES, self.sync_interval_minutes)


@lru_cache
def get_settings() -> Settings:
    return Settings()
