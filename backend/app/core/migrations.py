"""Mecanismo simples e controlado de evolução do banco.

Cada migração tem um número de versão crescente e é aplicada uma única vez.
Para alterar o esquema no futuro, acrescente uma nova entrada em MIGRATIONS
(nunca edite uma já publicada). Se o projeto crescer, este módulo pode ser
substituído pelo Alembic sem mudar o restante da aplicação.
"""
from __future__ import annotations

from collections.abc import Callable

from sqlalchemy import Engine, text

from app.core.database import Base


def _v1_schema_inicial(engine: Engine) -> None:
    import app.models  # noqa: F401  (registra as tabelas)

    Base.metadata.create_all(engine)


MIGRATIONS: list[tuple[int, str, Callable[[Engine], None]]] = [
    (1, "schema inicial", _v1_schema_inicial),
]


def migrate(engine: Engine) -> list[int]:
    """Aplica as migrações pendentes. Retorna as versões aplicadas agora."""
    applied_now: list[int] = []
    with engine.begin() as conn:
        conn.execute(
            text(
                "CREATE TABLE IF NOT EXISTS schema_migrations ("
                "version INTEGER PRIMARY KEY, description VARCHAR(200) NOT NULL)"
            )
        )
        done = {row[0] for row in conn.execute(text("SELECT version FROM schema_migrations"))}
    for version, description, fn in MIGRATIONS:
        if version in done:
            continue
        fn(engine)
        with engine.begin() as conn:
            conn.execute(
                text("INSERT INTO schema_migrations (version, description) VALUES (:v, :d)"),
                {"v": version, "d": description},
            )
        applied_now.append(version)
    return applied_now
