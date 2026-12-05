import os
import tempfile

# Isola os testes: o app criado na importação de app.main usa um banco temporário.
_TMP = tempfile.mkdtemp(prefix="anhanga-tests-")
os.environ["DATABASE_URL"] = f"sqlite:///{_TMP}/import.db"
os.environ["SYNC_ENABLED"] = "false"
os.environ["APP_ENV"] = "test"

from datetime import datetime, timedelta  # noqa: E402

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.api import admin as admin_module  # noqa: E402
from app.core.config import Settings  # noqa: E402
from app.core.database import make_engine, make_session_factory  # noqa: E402
from app.core.migrations import migrate  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.core.timeutil import utcnow  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models import Hotspot  # noqa: E402

ADMIN_PASSWORD = "senha-de-teste-123"
_HASH = hash_password(ADMIN_PASSWORD, iterations=1000)  # poucas iterações: só para testes


def make_settings(tmp_path, **overrides) -> Settings:
    base = dict(
        _env_file=None,
        database_url=f"sqlite:///{tmp_path}/test.db",
        sync_enabled=False,
        admin_password_hash=_HASH,
        secret_key="k" * 40,
        monitored_states="AMAZONAS",
    )
    base.update(overrides)
    return Settings(**base)


PG_URL = os.environ.get("TEST_DATABASE_URL", "")  # ex.: postgresql://user@localhost/anhanga_test


@pytest.fixture
def settings(tmp_path):
    if PG_URL:
        return make_settings(tmp_path, database_url=PG_URL)
    return make_settings(tmp_path)


@pytest.fixture
def session_factory(settings):
    engine = make_engine(settings.effective_database_url)
    if PG_URL:  # banco limpo a cada teste
        from sqlalchemy import text

        with engine.begin() as conn:
            conn.execute(text("DROP SCHEMA public CASCADE"))
            conn.execute(text("CREATE SCHEMA public"))
    migrate(engine)
    yield make_session_factory(engine)
    engine.dispose()


@pytest.fixture
def client(settings, session_factory):
    admin_module._attempts.clear()
    app = create_app(settings, session_factory, start_scheduler=False)
    with TestClient(app) as c:
        yield c


def add_hotspot(session, *, muni="MANAUS", state="AMAZONAS", when: datetime | None = None, hours_ago=1.0,
                lat=-3.1, lon=-60.0, fire_risk=0.5, dry=5, sat="AQUA_M-T", demo=False, n=0, frp=10.0):
    when = when or (utcnow() - timedelta(hours=hours_ago))
    when = when.replace(microsecond=0)
    session.add(
        Hotspot(
            natural_key=f"{sat}|{lat:.4f}|{lon:.4f}|{when:%Y%m%d%H%M%S}|{muni}|{n}|{int(demo)}",
            lat=lat, lon=lon, observed_at=when, satellite=sat, municipality=muni, state=state,
            country="Brasil", biome="Amazônia", days_without_rain=dry, precipitation=0.0,
            fire_risk=fire_risk, frp=frp, source="TESTE", source_file="teste.csv",
            collected_at=utcnow(), is_demo=demo,
        )
    )


def admin_headers(client) -> dict:
    r = client.post("/api/v1/admin/login", json={"username": "admin", "password": ADMIN_PASSWORD})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}
