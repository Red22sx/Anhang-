import { lazy, Suspense, useState } from "react";
import { FilterBar } from "../components/FilterBar";
import { Card, PageHeader } from "../components/Misc";
import { RiskBadge } from "../components/Badges";
import { ErrorBlock, StateBlock } from "../components/StateBlock";
import { usePreferences } from "../context/PreferencesContext";
import { useSystemStatus } from "../context/StatusContext";
import { useTheme } from "../context/ThemeContext";
import { HotspotDetails, MapLegend } from "../features/monitoring/HotspotMap";
import { useAsync } from "../hooks/useAsync";
import { api } from "../services/api";
import type { Hotspot, RiskArea } from "../services/types";
import { FreshnessBadge } from "../components/Badges";
import { describePeriod, initialFilters, MAP_REGIONS, toApiFilters } from "../utils/filters";
import { formatDateTime, formatNumber, timeAgo, titleCase } from "../utils/format";

const HotspotMap = lazy(() => import("../features/monitoring/HotspotMap"));
const MAP_LIMIT = 5000;

export function MonitoringPage() {
  const { prefs, update } = usePreferences();
  const { resolved } = useTheme();
  const status = useSystemStatus();
  const [filters, setFilters] = useState(() => initialFilters(prefs.defaultPeriodDays));
  const [selected, setSelected] = useState<Hotspot | null>(null);
  const [selectedArea, setSelectedArea] = useState<RiskArea | null>(null);
  const af = toApiFilters(filters, prefs.general.timezone);
  const key = JSON.stringify(af);

  const regions = useAsync((s) => api.regions(s), []);
  const hotspots = useAsync((s) => api.hotspots(af, MAP_LIMIT, s), [key]);
  const areas = useAsync((s) => api.riskAreas(af, s), [key]);
  const region = MAP_REGIONS[prefs.map.region];
  const st = status.data;
  const list = hotspots.data;

  return (
    <>
      <PageHeader
        title="Monitoramento"
        subtitle={`Mapa de focos de calor — ${describePeriod(filters)}.`}
        actions={st && <FreshnessBadge freshness={st.freshness} />}
      />
      <FilterBar value={filters} onChange={setFilters} regions={regions.data} showSatellite />

      <fieldset className="layer-controls">
        <legend>Camadas do mapa</legend>
        <label><input type="checkbox" checked={prefs.map.showHotspots} onChange={(e) => update({ map: { showHotspots: e.target.checked } })} /> Focos de calor</label>
        <label><input type="checkbox" checked={prefs.map.showRisk} onChange={(e) => update({ map: { showRisk: e.target.checked } })} /> Áreas de risco</label>
        <label><input type="checkbox" checked={prefs.map.cluster} onChange={(e) => update({ map: { cluster: e.target.checked } })} /> Agrupar focos próximos</label>
      </fieldset>

      {st && (
        <p className="muted small">
          Registro mais recente na fonte: {formatDateTime(st.last_record_observed_at, prefs.general)} · última sincronização:{" "}
          {st.last_success_at ? timeAgo(st.last_success_at) : "nenhuma"}
        </p>
      )}

      {hotspots.error && <ErrorBlock error={hotspots.error} onRetry={hotspots.reload} title="Erro ao carregar os focos" />}
      {hotspots.loading && !list && <StateBlock kind="loading" title="Carregando focos" />}
      {list && list.total === 0 && (
        <StateBlock kind="empty" title="Nenhum foco encontrado para estes filtros">
          {st && !st.has_data ? "Ainda não há dados carregados; sincronize com o INPE em Configurações." : "Isso não prova ausência de fogo: indica apenas que nenhum foco foi registrado."}
        </StateBlock>
      )}

      <div className="map-layout">
        <Card className="map-card">
          <Suspense fallback={<StateBlock kind="loading" title="Carregando mapa" />}>
            <HotspotMap
              points={list?.items ?? []}
              areas={areas.data?.items ?? []}
              showHotspots={prefs.map.showHotspots}
              showRisk={prefs.map.showRisk}
              cluster={prefs.map.cluster}
              center={region.center}
              zoom={region.zoom}
              darkenBasemap={prefs.map.darkenBasemap}
              theme={resolved}
              height={540}
              onSelectHotspot={(h) => { setSelected(h); setSelectedArea(null); }}
              onSelectArea={(a) => { setSelectedArea(a); setSelected(null); }}
            />
          </Suspense>
          {list && (
            <p className="muted small" aria-live="polite">
              {formatNumber(list.items.length)} de {formatNumber(list.total)} focos no mapa.
              {list.truncated && ` Há mais registros que o limite de ${formatNumber(MAP_LIMIT)}: reduza o período ou use filtros.`}
            </p>
          )}
          {areas.error && <ErrorBlock error={areas.error} onRetry={areas.reload} title="Erro ao carregar áreas de risco" />}
        </Card>

        <div className="side-col">
          <Card title="Legenda"><MapLegend risk={prefs.map.showRisk} /></Card>
          <Card title="Detalhes do registro" id="detalhes">
            {selected ? (
              <HotspotDetails h={selected} general={prefs.general} />
            ) : selectedArea ? (
              <div>
                <p><strong>{titleCase(selectedArea.region)}</strong> <RiskBadge category={selectedArea.category} /></p>
                <p className="muted small">Pontuação {selectedArea.score} · {selectedArea.data_used.focos_7d} focos em 7 dias · {selectedArea.data_used.focos_24h} nas últimas 24 h. Veja os fatores completos em “Análise de risco”.</p>
              </div>
            ) : (
              <p className="muted">Selecione um ponto ou uma área no mapa — ou use a lista abaixo — para ver os detalhes.</p>
            )}
          </Card>
        </div>
      </div>

      {list && list.items.length > 0 && (
        <details className="data-table-details">
          <summary>Lista dos 50 focos mais recentes (alternativa ao mapa, acessível por teclado)</summary>
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr><th scope="col">Registrado na fonte</th><th scope="col">Município</th><th scope="col">Satélite</th><th scope="col" className="num">Lat, Lon</th><th scope="col"><span className="sr-only">Ação</span></th></tr>
              </thead>
              <tbody>
                {list.items.slice(0, 50).map((h) => (
                  <tr key={h.id}>
                    <td>{formatDateTime(h.observed_at, prefs.general)}</td>
                    <td>{titleCase(h.municipality)}</td>
                    <td>{h.satellite ?? "—"}</td>
                    <td className="num">{h.lat.toFixed(3)}, {h.lon.toFixed(3)}</td>
                    <td><button type="button" className="btn btn-small" onClick={() => { setSelected(h); setSelectedArea(null); }}>Ver detalhes</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </>
  );
}
