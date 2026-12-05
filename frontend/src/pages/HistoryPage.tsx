import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { FilterBar } from "../components/FilterBar";
import { Card, PageHeader, StatCard } from "../components/Misc";
import { ErrorBlock, StateBlock } from "../components/StateBlock";
import { usePreferences } from "../context/PreferencesContext";
import { TopMunicipalitiesChart } from "../features/overview/Charts";
import { useAsync } from "../hooks/useAsync";
import { useChartColors } from "../hooks/useChartColors";
import { api, ApiError, downloadHotspotsCsv } from "../services/api";
import { describePeriod, initialFilters, toApiFilters } from "../utils/filters";
import { formatDate, formatDateTime, formatMonth, formatNumber } from "../utils/format";

export function HistoryPage() {
  const { prefs, update } = usePreferences();
  const c = useChartColors();
  const [filters, setFilters] = useState(() => initialFilters(prefs.reports.defaultPeriodDays));
  const [gran, setGran] = useState<"day" | "month">("day");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const af = toApiFilters(filters, prefs.general.timezone);
  const key = JSON.stringify([af, gran]);

  const regions = useAsync((s) => api.regions(s), []);
  const history = useAsync((s) => api.history(af, gran, s), [key]);
  const h = history.data;

  const data = (h?.series ?? []).map((p) => ({
    label: p.date ? formatDate(p.date, prefs.general) : formatMonth(p.month ?? ""),
    count: p.count,
    partial: Boolean(p.partial),
  }));

  async function onExport() {
    setExporting(true);
    setExportError(null);
    try {
      await downloadHotspotsCsv(af, prefs.reports.includeMetadata);
    } catch (e) {
      setExportError(e instanceof ApiError ? e.message : "Falha ao exportar os dados.");
    } finally {
      setExporting(false);
    }
  }

  const cmp = h?.comparison;
  return (
    <>
      <PageHeader
        title="Histórico e relatórios"
        subtitle={`Evolução dos focos — ${describePeriod(filters)}.`}
        actions={<button type="button" className="btn" onClick={onExport} disabled={exporting || !h || h.report.total_records === 0}>{exporting ? "Exportando…" : "Exportar CSV"}</button>}
      />
      {exportError && <StateBlock kind="error" title="Falha na exportação" onRetry={onExport}>{exportError}</StateBlock>}
      <FilterBar value={filters} onChange={setFilters} regions={regions.data} showSatellite allowCustomRange />

      <div className="filter-bar">
        <div className="field">
          <label htmlFor="gran">Agrupar por</label>
          <select id="gran" value={gran} onChange={(e) => setGran(e.target.value as "day" | "month")}>
            <option value="day">Dia</option>
            <option value="month">Mês</option>
          </select>
        </div>
        <label className="check-inline"><input type="checkbox" checked={prefs.reports.includeMetadata} onChange={(e) => update({ reports: { includeMetadata: e.target.checked } })} /> Incluir fonte e período no CSV</label>
      </div>

      {history.loading && !h && <StateBlock kind="loading" title="Carregando histórico" />}
      {history.error && <ErrorBlock error={history.error} onRetry={history.reload} />}

      {h && (
        <>
          <div className="stat-grid">
            <StatCard label="Registros no período" value={formatNumber(h.report.total_records)} />
            <StatCard
              label="Período anterior (mesma duração)"
              value={cmp?.comparable ? formatNumber(cmp.previous.total) : "—"}
              hint={cmp?.comparable ? (cmp.change_pct !== null ? `variação de ${cmp.change_pct > 0 ? "+" : ""}${cmp.change_pct.toLocaleString("pt-BR")}%` : cmp.note) : "comparação indisponível"}
            />
            <StatCard label="Dados armazenados desde" value={h.coverage.first_record_at ? formatDateTime(h.coverage.first_record_at, prefs.general).slice(0, 10) : "—"} hint={`${formatNumber(h.coverage.total_records)} registros no total`} />
          </div>

          {cmp && !cmp.comparable && <StateBlock kind="info" title="Comparação entre períodos indisponível" compact>{cmp.note}</StateBlock>}
          {cmp && cmp.comparable && cmp.note && <p className="muted small">{cmp.note}</p>}

          {h.report.total_records === 0 ? (
            <StateBlock kind="empty" title="Nenhum registro para estes filtros">Ajuste o período ou os filtros. Isso não prova ausência de fogo.</StateBlock>
          ) : (
            <div className="grid-2">
              <Card title={gran === "day" ? "Focos por dia" : "Focos por mês"} id="serie">
                <div className="chart-box" role="img" aria-label={`Gráfico de barras: focos por ${gran === "day" ? "dia" : "mês"}`}>
                  <ResponsiveContainer width="100%" height={280}>
                    <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
                      <CartesianGrid stroke={c.grid} strokeDasharray="3 3" />
                      <XAxis dataKey="label" stroke={c.text} tick={{ fontSize: 11 }} minTickGap={16} />
                      <YAxis stroke={c.text} tick={{ fontSize: 12 }} allowDecimals={false} />
                      <Tooltip contentStyle={{ background: c.surface, border: `1px solid ${c.grid}`, color: c.text }} formatter={(v: number) => [formatNumber(v), "Focos"]} />
                      <Bar dataKey="count" isAnimationActive={false} radius={[3, 3, 0, 0]}>
                        {data.map((d, i) => <Cell key={i} fill={d.partial ? c.secondary : c.primary} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                {gran === "month" && <p className="muted small">Meses em âmbar/ocre são <strong>parciais</strong> (período filtrado ou dados armazenados não cobrem o mês inteiro) e não devem ser comparados com meses completos.</p>}
                {data.some((d) => d.count === null) && <p className="muted small">Dias sem valor são anteriores ao primeiro registro armazenado.</p>}
                <details className="data-table-details">
                  <summary>Ver dados em tabela</summary>
                  <div className="table-scroll"><table className="table"><thead><tr><th scope="col">{gran === "day" ? "Dia" : "Mês"}</th><th scope="col" className="num">Focos</th><th scope="col">Observação</th></tr></thead>
                    <tbody>{data.map((d, i) => <tr key={i}><td>{d.label}</td><td className="num">{d.count === null ? "sem dados" : formatNumber(d.count)}</td><td>{d.partial ? "mês parcial" : ""}</td></tr>)}</tbody></table></div>
                </details>
              </Card>
              <Card title="Distribuição por município" id="muni">
                {h.by_municipality.length ? <TopMunicipalitiesChart rows={h.by_municipality.slice(0, 10)} /> : <StateBlock kind="empty" compact>Sem dados.</StateBlock>}
              </Card>
            </div>
          )}

          {h.by_municipality.length > 0 && (
            <Card title="Registros por região" id="regioes">
              <div className="table-scroll"><table className="table"><thead><tr><th scope="col">Município</th><th scope="col">Estado</th><th scope="col" className="num">Focos</th><th scope="col" className="num">% do total</th></tr></thead>
                <tbody>{h.by_municipality.map((m) => <tr key={`${m.state}-${m.municipality}`}><td>{m.municipality}</td><td>{m.state ?? "—"}</td><td className="num">{formatNumber(m.count)}</td><td className="num">{m.share_pct.toLocaleString("pt-BR")}%</td></tr>)}</tbody></table></div>
            </Card>
          )}

          <Card title="Relatório da consulta" id="relatorio">
            <dl className="details-list">
              <div><dt>Fonte(s)</dt><dd>{h.report.sources.length ? h.report.sources.join("; ") : "—"}</dd></div>
              <div><dt>Período consultado</dt><dd>{formatDateTime(h.report.period_start, prefs.general)} a {formatDateTime(h.report.period_end, prefs.general)} ({h.report.timezone})</dd></div>
              <div><dt>Filtros</dt><dd>Estado: {h.report.filters.state ?? "todos"} · Município: {h.report.filters.municipality ?? "todos"} · Satélite: {h.report.filters.satellite ?? "todos"}</dd></div>
              <div><dt>Gerado em</dt><dd>{formatDateTime(h.report.generated_at, prefs.general)}</dd></div>
              <div><dt>Total de registros</dt><dd>{formatNumber(h.report.total_records)}</dd></div>
            </dl>
            <p className="muted small">{h.report.notice}</p>
          </Card>
        </>
      )}
    </>
  );
}
