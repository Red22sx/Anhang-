"""Cliente e leitor dos CSVs de focos do Programa Queimadas (INPE).

Estrutura observada no servidor de dados abertos do INPE (verificada em 20/10/2026
por meio das listagens de diretório e de um arquivo diário; ver docs/FONTES_DE_DADOS.md):

    {base}/10min/focos_10min_AAAAMMDD_HHMM.csv   (um arquivo a cada 10 minutos)
    {base}/diario/Brasil/focos_diario_br_AAAAMMDD.csv

Colunas observadas:
    id, lat, lon, data_hora_gmt, satelite, municipio, estado, pais, municipio_id,
    estado_id, pais_id, numero_dias_sem_chuva, precipitacao, risco_fogo, bioma, frp

Apenas lat, lon e data_hora_gmt são obrigatórias; o restante é aproveitado quando existir.
"""
from __future__ import annotations

import io
import logging
import re
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime

import httpx
import pandas as pd

from app.core.config import normalize_name

log = logging.getLogger("anhanga.ingestion")

REQUIRED_COLUMNS = {"lat", "lon", "data_hora_gmt"}
DAILY_RE = re.compile(r'href="(focos_diario_br_(\d{8})\.csv)"')
TEN_MIN_RE = re.compile(r'href="(focos_10min_(\d{8})_(\d{4})\.csv)"')
SOURCE_LABEL = "INPE – Programa Queimadas (BDQueimadas)"


class SourceUnavailable(Exception):
    """A fonte não respondeu corretamente (rede, timeout, HTTP 5xx...)."""


class InvalidSourceResponse(Exception):
    """A fonte respondeu, mas o conteúdo não é um CSV de focos válido."""


@dataclass(frozen=True)
class RemoteFile:
    kind: str  # "diario" | "10min"
    name: str
    url: str
    stamp: str  # ordenável: AAAAMMDD (diário) ou AAAAMMDDHHMM (10 min)


class InpeClient:
    def __init__(
        self,
        base_url: str,
        timeout: float = 60.0,
        retries: int = 3,
        backoff: float = 2.0,
        transport: httpx.BaseTransport | None = None,
        sleep: Callable[[float], None] = time.sleep,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.retries = retries
        self.backoff = backoff
        self._sleep = sleep
        self._client = httpx.Client(
            timeout=timeout,
            transport=transport,
            follow_redirects=True,
            headers={"User-Agent": "Anhanga/0.1 (monitoramento ambiental; projeto academico)"},
        )

    def close(self) -> None:
        self._client.close()

    def _get(self, url: str) -> httpx.Response:
        last: Exception | None = None
        for attempt in range(1, self.retries + 1):
            try:
                resp = self._client.get(url)
            except httpx.TransportError as exc:
                last, retriable = exc, True
            else:
                if resp.status_code < 400:
                    return resp
                last = SourceUnavailable(f"HTTP {resp.status_code}")
                # 4xx (exceto 429) não melhora com nova tentativa.
                retriable = resp.status_code == 429 or resp.status_code >= 500
            if not retriable:
                break
            log.warning("Tentativa %s/%s falhou para %s: %s", attempt, self.retries, url, last)
            if attempt < self.retries:
                self._sleep(self.backoff * attempt)
        raise SourceUnavailable(f"Fonte indisponível ({url}): {last}") from last

    def list_files(self, kind: str) -> list[RemoteFile]:
        if kind == "diario":
            index_url, pattern = f"{self.base_url}/diario/Brasil/", DAILY_RE
        elif kind == "10min":
            index_url, pattern = f"{self.base_url}/10min/", TEN_MIN_RE
        else:
            raise ValueError(f"Tipo de arquivo desconhecido: {kind}")
        html = self._get(index_url).text
        files: dict[str, RemoteFile] = {}
        for m in pattern.finditer(html):
            name = m.group(1)
            stamp = "".join(m.groups()[1:])
            files[name] = RemoteFile(kind, name, index_url + name, stamp)
        if not files:
            raise InvalidSourceResponse(
                f"A listagem de {index_url} não contém arquivos no formato esperado."
            )
        return sorted(files.values(), key=lambda f: f.stamp)

    def download(self, file: RemoteFile) -> bytes:
        return self._get(file.url).content


@dataclass
class ParseResult:
    records: list[dict] = field(default_factory=list)
    rows_read: int = 0
    rows_invalid: int = 0
    rows_out_of_scope: int = 0


def _clean(value: object) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def _to_float(value: object) -> float | None:
    text = _clean(value)
    if text is None:
        return None
    try:
        num = float(text)
    except ValueError:
        return None
    return num if num == num and abs(num) != float("inf") else None


def _to_int(value: object) -> int | None:
    num = _to_float(value)
    return None if num is None else int(num)


def parse_hotspots_csv(
    content: bytes | str, *, source_file: str, states: set[str] | None
) -> ParseResult:
    """Lê um CSV de focos, valida e padroniza os registros.

    states: estados (normalizados) a manter; None mantém todos.
    Levanta InvalidSourceResponse se o arquivo não tiver as colunas obrigatórias.
    """
    text = content.decode("utf-8-sig", errors="replace") if isinstance(content, bytes) else content
    result = ParseResult()
    try:
        df = pd.read_csv(io.StringIO(text), dtype=str, skipinitialspace=True, keep_default_na=False)
    except pd.errors.EmptyDataError:
        return result
    except (pd.errors.ParserError, ValueError) as exc:
        raise InvalidSourceResponse(f"CSV ilegível em {source_file}: {exc}") from exc

    df.columns = [str(c).strip().lower() for c in df.columns]
    missing = REQUIRED_COLUMNS - set(df.columns)
    if missing:
        raise InvalidSourceResponse(
            f"Colunas obrigatórias ausentes em {source_file}: {', '.join(sorted(missing))}"
        )

    seen: set[str] = set()
    for row in df.to_dict("records"):
        result.rows_read += 1

        state_raw = _clean(row.get("estado"))
        state_norm = normalize_name(state_raw) if state_raw else None
        if states is not None and state_norm not in states:
            result.rows_out_of_scope += 1
            continue

        lat, lon = _to_float(row.get("lat")), _to_float(row.get("lon"))
        if lat is None or lon is None or not (-90 <= lat <= 90) or not (-180 <= lon <= 180):
            result.rows_invalid += 1
            continue
        try:
            observed = datetime.strptime(str(row.get("data_hora_gmt")).strip(), "%Y-%m-%d %H:%M:%S")
        except ValueError:
            result.rows_invalid += 1
            continue

        satellite = _clean(row.get("satelite"))
        key = f"{satellite or ''}|{lat:.4f}|{lon:.4f}|{observed:%Y%m%d%H%M%S}"
        if key in seen:
            continue
        seen.add(key)

        days = _to_int(row.get("numero_dias_sem_chuva"))
        precip = _to_float(row.get("precipitacao"))
        risk = _to_float(row.get("risco_fogo"))
        muni = _clean(row.get("municipio"))
        result.records.append(
            {
                "inpe_id": _clean(row.get("id")),
                "natural_key": key,
                "lat": lat,
                "lon": lon,
                "observed_at": observed,
                "satellite": satellite,
                "municipality": muni.upper() if muni else None,
                "municipality_id": _to_int(row.get("municipio_id")),
                "state": state_raw.upper() if state_raw else None,
                "state_id": _to_int(row.get("estado_id")),
                "country": _clean(row.get("pais")),
                "biome": _clean(row.get("bioma")),
                # -999 (e valores negativos) indicam "sem informação" na fonte.
                "days_without_rain": days if days is not None and days >= 0 else None,
                "precipitation": precip if precip is not None and precip >= 0 else None,
                "fire_risk": risk if risk is not None and 0 <= risk <= 1 else None,
                "frp": _to_float(row.get("frp")),
                "source_file": source_file,
            }
        )
    return result
