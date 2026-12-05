import { lazy, Suspense, useState } from "react";
import { Link } from "react-router-dom";
import { FreshnessBadge, RiskBadge } from "../components/Badges";
import { FilterBar } from "../components/FilterBar";
import { Card, PageHeader, StatCard } from "../components/Misc";
import { ErrorBlock, StateBlock } from "../components/StateBlock";
import { usePreferences } from "../context/PreferencesContext";
import { useSystemStatus } from "../context/StatusContext";
import { useTheme } from "../context/ThemeContext";
import { DailyLineChart, RiskDistribution, TopMunicipalitiesChart } from "../features/overview/Charts";
import { useAsync } from "../hooks/useAsync";
import { api } from "../services/api";
import { describePeriod, initialFilters, MAP_REGIONS, toApiFilters } from "../utils/filters";
import { formatDateTime, formatNumber, timeAgo, titleCase } from "../utils/format";

const HotspotMap = lazy(() => import("../features/monitoring/HotspotMap"));

export function OverviewPage() {
  const { prefs } = usePreferences();
  const { resolved } = useTheme();
  const status = useSystemStatus();
  const [filters, setFilters] = useState(() => initialFilters(prefs.defaultPeriodDays));
  const af = toApiFilters(filters, prefs.general.timezone);
  const key = JSON.stringify(af);

  const regions = useAsync((s) => api.regions(s), []);
  const overview = useAsync((s) => api.overview(af, s), [key]);
  const points = useAsync((s) => api.hotspots(af, 1500, s), [key]);

  const o = overview.data;
  const st = status.data;
  const noDataAtAll = st && !st.has_data;
  const region = MAP_REGIONS[prefs.map.region];

  return (
    <>
      <PageHeader title="Visão geral" subtitle={`Focos de calor detectados por satélite — ${describePeriod(filters)}.`} />
      <FilterBar value={filters} onChange={setFilters} regions={regions.data} />

      {overview.loading && !o && <StateBlock kind="loading" title="Carregando indicadores" />}
      {overview.error && <ErrorBlock error={overview.error} onRetry={overview.reload} />}

      {noDataAtAll && (
        <StateBlock kind="info" title="Ainda não há dados carregados">
          O banco do Anhangá está vazio. {st?.demo_mode ? "" : "Um administrador pode iniciar a sincronização em Configurações → Dados do INPE, ou execute "}
          {!st?.demo_mode && <code>python -m app.cli sync</code>}
          {!st?.demo_mode && " no terminal do backend. "}
          Enquanto isso, nenhum valor é exibido para não passar números inventados como dados reais.
        </StateBlock>
      )}

      {o && !noDataAtAll && (
        <>
          <div className="stat-grid">
            <StatCard label="Focos no período" value={formatNumber(o.total_hotspots)} hint={describePeriod(filters)} />
            <StatCard label="Últimas 24 horas" value={formatNumber(o.last_24h)} hint="com os mesmos filtros de estado/município" />
            <StatCard label="Municípios com focos" value={formatNumber(o.municipalities_affected)} />
            <StatCard
              label="Variação vs. período anterior"
              value={o.comparison.comparable && o.comparison.change_pct !== null ? `${o.comparison.change_pct > 0 ? "+" : ""}${o.comparison.change_pct.toLocaleString("pt-BR")}%` : "—"}
              hint={
                o.comparison.comparable
                  ? `${formatNumber(o.comparison.previous.total)} focos no período anterior`
                  : (o.comparison.note ?? "Comparação indisponível")
              }
              tone={o.comparison.comparable && (o.comparison.change_pct ?? 0) > 25 ? "warn" : undefined}
            />
          </div>

          {o.total_hotspots === 0 && (
            <StateBlock kind="empty" title="Nenhum foco encontrado" compact>
              Não há focos registrados para estes filtros. Isso não prova que não houve fogo no período.
            </StateBlock>
          )}

          <div className="grid-2">
            <Card title="Evolução diária" id="evolucao">
              <DailyLineChart series={o.daily_series} general={prefs.general} />
            </Card>
            <Card title="Municípios com mais focos" id="top">
              {o.top_municipalities.length ? <TopMunicipalitiesChart rows={o.top_municipalities} /> : <StateBlock kind="empty" compact>Sem dados para exibir.</StateBlock>}
            </Card>
          </div>

          <div className="grid-2">
            <Card title="Mapa resumido" id="mapa" actions={<Link to="/monitoramento" className="btn btn-small">Abrir mapa completo</Link>}>
              {points.error ? (
                <ErrorBlock error={points.error} onRetry={points.reload} title="Erro ao carregar o mapa" />
              ) : (
                <Suspense fallback={<StateBlock kind="loading" title="Carregando mapa" />}>
                  <HotspotMap
                    points={points.data?.items ?? []}
                    areas={o.priority_areas}
                    showHotspots
                    showRisk={false}
                    cluster
                    center={region.center}
                    zoom={Math.max(4, region.zoom - 1)}
                    darkenBasemap={prefs.map.darkenBasemap}
                    theme={resolved}
                    height={320}
                    interactive={false}
                  />
                </Suspense>
              )}
              {points.data?.truncated && <p className="muted small">Exibindo {formatNumber(points.data.items.length)} de {formatNumber(points.data.total)} focos no mapa resumido.</p>}
            </Card>

            <Card title="Áreas prioritárias para acompanhamento" id="prioridade" actions={<Link to="/risco" className="btn btn-small">Ver análise de risco</Link>}>
              {o.priority_areas.length === 0 ? (
                <StateBlock kind="empty" compact>Nenhum município com focos nos últimos 7 dias para classificar.</StateBlock>
              ) : (
                <ol className="priority-list">
                  {o.priority_areas.map((a) => (
                    <li key={`${a.state}-${a.region}`}>
                      <div>
                        <strong>{titleCase(a.region)}</strong>
                        <span className="muted small"> · {a.data_used.focos_7d} focos em 7 dias · pontuação {a.score}</span>
                      </div>
                      <RiskBadge category={a.category} />
                    </li>
                  ))}
                </ol>
              )}
              <p className="muted small">{o.risk_window_note}</p>
            </Card>
          </div>

          <div className="grid-2">
            <Card title="Distribuição dos níveis de risco" id="dist">
              <RiskDistribution dist={o.risk_distribution} />
              <p className="muted small">Considera apenas municípios com ao menos um foco nos últimos 7 dias.</p>
            </Card>
            <Card title="Estado das fontes de dados" id="fontes">
              {st && (
                <>
                  <p><FreshnessBadge freshness={st.freshness} /></p>
                  <dl className="details-list">
                    <div><dt>Última sincronização concluída</dt><dd>{st.last_success_at ? `${formatDateTime(st.last_success_at, prefs.general)} (${timeAgo(st.last_success_at)})` : "nenhuma"}</dd></div>
                    <div><dt>Registro mais recente na fonte</dt><dd>{formatDateTime(st.last_record_observed_at, prefs.general)}</dd></div>
                    <div><dt>Registros armazenados</dt><dd>{formatNumber(st.total_records)}</dd></div>
                    <div><dt>Fonte</dt><dd>{st.sources.map((s) => <a key={s.url} href={s.url} target="_blank" rel="noreferrer">{s.name}</a>)}</dd></div>
                  </dl>
                  {st.freshness === "indisponivel" && <p className="muted small">A última tentativa de atualização falhou. Os dados abaixo são os últimos válidos armazenados.</p>}
                </>
              )}
              <nav className="quick-links" aria-label="Acesso rápido">
                <Link to="/monitoramento">Mapa</Link>
                <Link to="/historico">Histórico</Link>
                <Link to="/alertas">Alertas</Link>
                <Link to="/configuracoes">Configurações</Link>
              </nav>
            </Card>
          </div>
        </>
      )}
    </>
  );
}
