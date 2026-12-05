"""Comandos de manutenção.  Uso (a partir de backend/):

    python -m app.cli init-db
    python -m app.cli sync                 # sincroniza com o INPE agora
    python -m app.cli hash-password        # gera o hash para ADMIN_PASSWORD_HASH
    python -m app.cli seed-demo            # dados FICTÍCIOS (use com DEMO_MODE=true)
    python -m app.cli clear-demo
"""
from __future__ import annotations

import argparse
import getpass
import sys

from app.core.config import get_settings
from app.core.database import make_engine, make_session_factory
from app.core.migrations import migrate
from app.core.security import hash_password
from app.core.timeutil import utcnow


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    parser.add_argument("command", choices=["init-db", "sync", "hash-password", "seed-demo", "clear-demo"])
    args = parser.parse_args(argv)

    if args.command == "hash-password":
        pw = getpass.getpass("Nova senha de administrador: ")
        if len(pw) < 10:
            print("Use uma senha com pelo menos 10 caracteres.", file=sys.stderr)
            return 1
        if pw != getpass.getpass("Repita a senha: "):
            print("As senhas não coincidem.", file=sys.stderr)
            return 1
        print("\nCopie a linha abaixo para o seu arquivo .env:\n")
        print(f"ADMIN_PASSWORD_HASH={hash_password(pw)}")
        return 0

    settings = get_settings()
    engine = make_engine(settings.effective_database_url)
    applied = migrate(engine)
    factory = make_session_factory(engine)

    if args.command == "init-db":
        print(f"Banco pronto ({settings.effective_database_url}). Migrações aplicadas agora: {applied or 'nenhuma'}.")
    elif args.command == "sync":
        from app.ingestion.inpe import InpeClient
        from app.services.sync import run_sync

        client = InpeClient(settings.inpe_base_url, timeout=settings.http_timeout_seconds)
        try:
            run_id = run_sync(factory, settings, client, trigger="cli")
        finally:
            client.close()
        from app.models import SyncRun

        with factory() as s:
            run = s.get(SyncRun, run_id)
            print(f"Sincronização {run.status}: {run.rows_inserted} novos, {run.rows_duplicate} duplicados, "
                  f"{run.rows_invalid} inválidos, {run.files_ok}/{run.files_total} arquivos.")
            if run.error_message:
                print("Avisos/erros:\n" + run.error_message)
            return 0 if run.status != "failed" else 2
    elif args.command == "seed-demo":
        from app.services.demo import seed_demo

        with factory() as s:
            n = seed_demo(s, utcnow())
        print(f"{n} focos FICTÍCIOS criados. Defina DEMO_MODE=true no .env para visualizá-los.")
    elif args.command == "clear-demo":
        from app.services.demo import clear_demo

        with factory() as s:
            clear_demo(s)
        print("Dados de demonstração removidos.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
