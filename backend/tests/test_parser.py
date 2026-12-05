import pytest

from app.ingestion.inpe import InvalidSourceResponse, parse_hotspots_csv

HEADER = "id,lat,lon,data_hora_gmt,satelite,municipio,estado,pais,municipio_id,estado_id,pais_id,numero_dias_sem_chuva,precipitacao,risco_fogo,bioma,frp"


def csv(*rows: str) -> str:
    return "\n".join([HEADER, *rows]) + "\n"


ROW_OK = "a1,  -3.100000, -60.020000,2026-10-19 12:00:00,GOES-19,MANAUS,AMAZONAS,Brasil,1302603,13,33,5,0.0,0.8,Amazônia,40.5"


def test_parses_and_normalizes_valid_row():
    res = parse_hotspots_csv(csv(ROW_OK), source_file="f.csv", states={"AMAZONAS"})
    assert (res.rows_read, len(res.records), res.rows_invalid, res.rows_out_of_scope) == (1, 1, 0, 0)
    r = res.records[0]
    assert r["lat"] == -3.1 and r["lon"] == -60.02  # espaços à esquerda removidos
    assert r["municipality"] == "MANAUS" and r["state"] == "AMAZONAS"
    assert r["days_without_rain"] == 5 and r["fire_risk"] == 0.8 and r["frp"] == 40.5
    assert r["observed_at"].isoformat() == "2026-10-19T12:00:00"


def test_missing_markers_become_none_not_fake_values():
    row = "a2,-3.2,-60.1,2026-10-19 12:10:00,METOP-C,MANAUS,AMAZONAS,Brasil,1302603,13,33,-999,-1,-999,Amazônia,"
    r = parse_hotspots_csv(csv(row), source_file="f.csv", states=None).records[0]
    assert r["days_without_rain"] is None and r["precipitation"] is None
    assert r["fire_risk"] is None and r["frp"] is None


def test_invalid_rows_are_counted_and_skipped():
    rows = [
        ROW_OK,
        "b,abc,-60,2026-10-19 12:00:00,X,MANAUS,AMAZONAS,Brasil,1,13,33,1,0,0.1,Amazônia,1",  # lat inválida
        "c,-95,-60,2026-10-19 12:00:00,X,MANAUS,AMAZONAS,Brasil,1,13,33,1,0,0.1,Amazônia,1",  # fora da faixa
        "d,-3,-60,19/10/2026,X,MANAUS,AMAZONAS,Brasil,1,13,33,1,0,0.1,Amazônia,1",  # data inválida
    ]
    res = parse_hotspots_csv(csv(*rows), source_file="f.csv", states=None)
    assert len(res.records) == 1 and res.rows_invalid == 3 and res.rows_read == 4


def test_state_filter_ignores_accents_and_case():
    pa = "e,-3,-52,2026-10-19 12:00:00,GOES-19,PORTEL,PARÁ,Brasil,1505809,15,33,3,0.0,0.9,Amazônia,8"
    res = parse_hotspots_csv(csv(ROW_OK, pa), source_file="f.csv", states={"PARA"})
    assert [r["state"] for r in res.records] == ["PARÁ"] and res.rows_out_of_scope == 1


def test_duplicates_inside_a_file_are_collapsed():
    res = parse_hotspots_csv(csv(ROW_OK, ROW_OK), source_file="f.csv", states=None)
    assert len(res.records) == 1


def test_missing_required_columns_raise():
    with pytest.raises(InvalidSourceResponse):
        parse_hotspots_csv("a,b\n1,2\n", source_file="f.csv", states=None)


def test_html_error_page_is_rejected():
    with pytest.raises(InvalidSourceResponse):
        parse_hotspots_csv("<html><body>Erro 500</body></html>", source_file="f.csv", states=None)


def test_empty_content_returns_empty_result():
    res = parse_hotspots_csv(b"", source_file="f.csv", states=None)
    assert res.records == [] and res.rows_read == 0
