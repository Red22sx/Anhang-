from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from app.core.timeutil import utcnow
from app.main import create_app
from app.models import Alert, SyncRun
from app.services.alerts import generate_alerts
from app.risk.config import RiskConfig
from tests.conftest import ADMIN_PASSWORD, add_hotspot, admin_headers, make_settings

API = "/api/v1"


@pytest.fixture
def seeded(session_factory):
    """Dados reais (de teste) distribuídos nos últimos 20 dias + um foco de demonstração."""
    with session_factory() as s:
        for i in range(30):
            add_hotspot(s, muni="MANAUS", hours_ago=2 + i * 12, n=i, lat=-3 - i / 100)
        for i in range(10):
            add_hotspot(s, muni="APUÍ", hours_ago=5 + i * 30, n=i, lat=-8 - i / 100, sat="NOAA-20")
        add_hotspot(s, muni="PORTEL", state="PARÁ", hours_ago=3, n=1, lat=-2)
        add_hotspot(s, muni="DEMO – ÁREA 01", hours_ago=1, n=9, demo=True)
        s.commit()


def test_health_and_docs(client):
    assert client.get(f"{API}/health").json() == {"status": "ok"}
    assert client.get("/docs").status_code == 200


def test_status_before_any_sync(client):
    st = client.get(f"{API}/system/status").json()
    assert st["freshness"] == "sem_sincronizacao" and st["has_data"] is False
    assert st["sources"][0]["url"].startswith("https://data.inpe.br") and "observed_at" in st["time_semantics"]


@pytest.mark.parametrize(
    "status,age_min,expected",
    [("success", 10, "atualizado"), ("success", 600, "desatualizado"), ("partial", 10, "parcial"), ("failed", 10, "indisponivel")],
)
def test_status_freshness(client, session_factory, status, age_min, expected):
    fin = utcnow() - timedelta(minutes=age_min)
    with session_factory() as s:
        s.add(SyncRun(started_at=fin - timedelta(minutes=1), finished_at=fin, status=status, trigger="scheduler"))
        s.commit()
    assert client.get(f"{API}/system/status").json()["freshness"] == expected


def test_hotspots_filters_and_pagination(client, seeded):
    r = client.get(f"{API}/hotspots", params={"days": 30}).json()
    assert r["total"] == 41 and len(r["items"]) == 41 and r["truncated"] is False  # sem o foco DEMO
    assert all(not it["municipality"].startswith("DEMO") for it in r["items"])
    assert client.get(f"{API}/hotspots", params={"days": 30, "state": "pará"}).json()["total"] == 1
    assert client.get(f"{API}/hotspots", params={"days": 30, "municipality": "apuí"}).json()["total"] == 10
    assert client.get(f"{API}/hotspots", params={"days": 30, "satellite": "NOAA-20"}).json()["total"] == 10
    page = client.get(f"{API}/hotspots", params={"days": 30, "limit": 5}).json()
    assert len(page["items"]) == 5 and page["truncated"] is True
    assert client.get(f"{API}/hotspots", params={"days": 3}).json()["total"] < 41


def test_hotspot_detail_and_not_found(client, seeded):
    item = client.get(f"{API}/hotspots", params={"limit": 1}).json()["items"][0]
    d = client.get(f"{API}/hotspots/{item['id']}").json()
    assert d["observed_at"].endswith("Z") and d["source"] == "TESTE"
    assert client.get(f"{API}/hotspots/999999").status_code == 404


def test_invalid_parameters_return_422(client):
    assert client.get(f"{API}/hotspots", params={"tz": "Marte/Olimpo"}).status_code == 422
    assert client.get(f"{API}/hotspots", params={"start": "2026-10-10", "end": "2026-10-01"}).status_code == 422
    assert client.get(f"{API}/hotspots", params={"days": 0}).status_code == 422
    assert client.get(f"{API}/hotspots", params={"limit": 999999}).status_code == 422


def test_export_csv_and_metadata(client, seeded):
    r = client.get(f"{API}/hotspots/export.csv", params={"days": 30, "municipality": "APUÍ"})
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
    lines = r.content.decode("utf-8-sig").strip().splitlines()
    assert lines[0].startswith("id,observado_em_utc,latitude") and len(lines) == 11
    meta = client.get(f"{API}/hotspots/export.csv", params={"days": 30, "include_metadata": True}).content.decode("utf-8-sig")
    assert "# Fonte: TESTE" in meta and "# Aviso: foco de calor" in meta and "# Total de registros: 41" in meta


def test_overview(client, seeded):
    o = client.get(f"{API}/overview", params={"days": 7}).json()
    assert o["total_hotspots"] > 0 and o["last_24h"] >= 2
    assert o["top_municipalities"][0]["municipality"] == "MANAUS"
    assert len(o["daily_series"]) >= 7 and set(o["risk_distribution"]) == {"baixo", "moderado", "alto", "muito_alto"}
    assert o["comparison"]["comparable"] is True  # há dados de 20 dias atrás
    assert client.get(f"{API}/overview", params={"days": 7, "municipality": "APUÍ"}).json()["total_hotspots"] < o["total_hotspots"]


def test_overview_empty_database(client):
    o = client.get(f"{API}/overview").json()
    assert o["total_hotspots"] == 0 and o["top_municipalities"] == [] and o["priority_areas"] == []
    assert o["comparison"]["comparable"] is False and "Ainda não há dados" in o["comparison"]["note"]


def test_comparison_is_refused_when_history_is_too_short(client, seeded):
    o = client.get(f"{API}/overview", params={"days": 60}).json()
    assert o["comparison"]["comparable"] is False and o["comparison"]["change_pct"] is None
    assert "insuficientes" in o["comparison"]["note"]


def test_history_day_and_month(client, seeded):
    h = client.get(f"{API}/history", params={"days": 10, "granularity": "day"}).json()
    assert len(h["series"]) >= 10 and h["report"]["sources"] == ["TESTE"] and h["report"]["total_records"] > 0
    m = client.get(f"{API}/history", params={"days": 40, "granularity": "month"}).json()
    assert m["series"] and all("partial" in x for x in m["series"]) and m["series"][0]["partial"] is True
    assert h["by_municipality"][0]["share_pct"] > 0
    assert client.get(f"{API}/history", params={"granularity": "week"}).status_code == 422


def test_risk_endpoints(client, seeded):
    r = client.get(f"{API}/risk/areas").json()
    assert r["total"] >= 2 and r["items"][0]["factors"] and r["items"][0]["limitations"]
    assert client.get(f"{API}/risk/areas", params={"category": "xx"}).status_code == 422
    meth = client.get(f"{API}/risk/methodology").json()
    assert meth["thresholds"]["alto"] == 50 and "previsão" in meth["summary"]


def test_meta_regions(client, seeded):
    m = client.get(f"{API}/meta/regions").json()
    assert "AMAZONAS" in m["states"] and {x["name"] for x in m["municipalities"]} >= {"MANAUS", "APUÍ"}
    assert "DEMO – ÁREA 01" not in {x["name"] for x in m["municipalities"]}


def test_alerts_listing_and_protected_update(client, session_factory, seeded):
    with session_factory() as s:
        generate_alerts(s, RiskConfig(surge_threshold_24h=1), utcnow())
    items = client.get(f"{API}/alerts").json()["items"]
    assert items and items[0]["status"] == "aberto"
    aid = items[0]["id"]
    assert client.patch(f"{API}/alerts/{aid}", json={"status": "lido"}).status_code == 401
    assert client.patch(f"{API}/alerts/{aid}", json={"status": "lido"}, headers={"Authorization": "Bearer lixo"}).status_code == 401
    h = admin_headers(client)
    assert client.patch(f"{API}/alerts/{aid}", json={"status": "lido", "note": "visto"}, headers=h).json()["status"] == "lido"
    assert client.patch(f"{API}/alerts/{aid}", json={"status": "inventado"}, headers=h).status_code == 422
    ev = client.get(f"{API}/alerts/{aid}/events").json()
    assert [e["action"] for e in ev] == ["criado", "marcado_como_lido"] and ev[1]["actor"] == "admin"
    assert len(client.get(f"{API}/alerts", params={"status": "aberto"}).json()["items"]) == len(items) - 1
    assert client.patch(f"{API}/alerts/987654", json={"status": "lido"}, headers=h).status_code == 404


def test_admin_endpoints_require_authentication(client):
    for method, path in [("post", "/admin/sync"), ("get", "/admin/sync-runs"), ("get", "/admin/risk-config"),
                         ("put", "/admin/risk-config"), ("get", "/admin/audit"), ("get", "/admin/me")]:
        r = getattr(client, method)(API + path)
        assert r.status_code == 401, path


def test_login_failures_and_rate_limit(client):
    bad = {"username": "admin", "password": "errada"}
    for _ in range(5):
        assert client.post(f"{API}/admin/login", json=bad).status_code == 401
    assert client.post(f"{API}/admin/login", json=bad).status_code == 429
    assert client.post(f"{API}/admin/login", json={"username": "admin", "password": ADMIN_PASSWORD}).status_code == 429


def test_login_disabled_without_configured_hash(tmp_path, session_factory):
    s = make_settings(tmp_path, admin_password_hash="")
    with TestClient(create_app(s, session_factory, start_scheduler=False)) as c:
        assert c.post(f"{API}/admin/login", json={"username": "admin", "password": "qualquer-coisa"}).status_code == 503
        assert c.post(f"{API}/admin/sync").status_code == 503


def test_manual_sync_is_accepted_for_admin(client, monkeypatch):
    called = []
    monkeypatch.setattr("app.api.admin.sync_once", lambda app, trigger: called.append(trigger))
    r = client.post(f"{API}/admin/sync", headers=admin_headers(client))
    assert r.status_code == 202 and called == ["manual"]
    audit = client.get(f"{API}/admin/audit", headers=admin_headers(client)).json()
    assert any(a["action"] == "sync.manual" for a in audit)


def test_manual_sync_conflict_when_running(client, monkeypatch):
    monkeypatch.setattr("app.api.admin.sync_in_progress", lambda: True)
    assert client.post(f"{API}/admin/sync", headers=admin_headers(client)).status_code == 409


def test_risk_config_update_validation_and_audit(client):
    h = admin_headers(client)
    cfg = client.get(f"{API}/admin/risk-config", headers=h).json()
    cfg["thresholds"] = {"moderado": 30, "alto": 60, "muito_alto": 80}
    assert client.put(f"{API}/admin/risk-config", json=cfg, headers=h).status_code == 200
    assert client.get(f"{API}/risk/methodology").json()["thresholds"]["alto"] == 60
    cfg["thresholds"] = {"moderado": 70, "alto": 60, "muito_alto": 80}
    assert client.put(f"{API}/admin/risk-config", json=cfg, headers=h).status_code == 422
    assert any(a["action"] == "risk_config.update" for a in client.get(f"{API}/admin/audit", headers=h).json())


def test_demo_mode_serves_only_demo_rows(tmp_path, session_factory, seeded):
    s = make_settings(tmp_path, demo_mode=True)
    with TestClient(create_app(s, session_factory, start_scheduler=False)) as c:
        r = c.get(f"{API}/hotspots", params={"days": 30}).json()
        assert r["total"] == 1 and r["items"][0]["municipality"].startswith("DEMO")
        st = c.get(f"{API}/system/status").json()
        assert st["demo_mode"] is True and st["freshness"] == "demonstracao"
        assert c.post(f"{API}/admin/sync", headers=admin_headers(c)).status_code == 409


def test_unhandled_errors_do_not_leak_details(settings, session_factory, monkeypatch):
    app = create_app(settings, session_factory, start_scheduler=False)

    def boom(*a, **k):
        raise RuntimeError("segredo interno")

    monkeypatch.setattr("app.api.system.sync_status", boom)
    with TestClient(app, raise_server_exceptions=False) as c:
        r = c.get(f"{API}/system/status")
    assert r.status_code == 500 and "segredo" not in r.text
