import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useChartColors } from "../../hooks/useChartColors";
import type { DailyPoint, MunicipalityCount, RiskCategory } from "../../services/types";
import type { Preferences } from "../../context/PreferencesContext";
import { formatDate, formatNumber, RISK_GLYPH, RISK_LABEL, titleCase } from "../../utils/format";

export function DailyLineChart({ series, general }: { series: DailyPoint[]; general: Preferences["general"] }) {
  const c = useChartColors();
  const data = series.map((p) => ({ label: formatDate(p.date, general).slice(0, general.dateFormat === "iso" ? 10 : 5), full: formatDate(p.date, general), count: p.count }));
  const hasGaps = series.some((p) => p.count === null);
  return (
    <>
      <div className="chart-box" role="img" aria-label={`Gráfico de linha: focos por dia, ${series.length} dias`}>
        <ResponsiveContainer width="100%" height={260}>
          <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
            <CartesianGrid stroke={c.grid} strokeDasharray="3 3" />
            <XAxis dataKey="label" stroke={c.text} tick={{ fontSize: 12 }} minTickGap={24} />
            <YAxis stroke={c.text} tick={{ fontSize: 12 }} allowDecimals={false} />
            <Tooltip
              contentStyle={{ background: c.surface, border: `1px solid ${c.grid}`, color: c.text }}
              labelFormatter={(_, p) => p?.[0]?.payload?.full ?? ""}
              formatter={(v: number) => [formatNumber(v), "Focos"]}
            />
            <Line type="monotone" dataKey="count" stroke={c.primary} strokeWidth={2.5} dot={{ r: 2.5, fill: c.primary }} connectNulls={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      {hasGaps && <p className="muted small">Dias anteriores ao primeiro registro armazenado aparecem sem valor (não são “zero focos”).</p>}
      <details className="data-table-details">
        <summary>Ver dados em tabela</summary>
        <div className="table-scroll">
          <table className="table">
            <thead><tr><th scope="col">Dia</th><th scope="col" className="num">Focos</th></tr></thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.full}><td>{d.full}</td><td className="num">{d.count === null ? "sem dados" : formatNumber(d.count)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

export function TopMunicipalitiesChart({ rows }: { rows: MunicipalityCount[] }) {
  const c = useChartColors();
  const data = rows.map((r) => ({ name: titleCase(r.municipality), count: r.count }));
  return (
    <>
      <div className="chart-box" role="img" aria-label="Gráfico de barras: municípios com mais focos">
        <ResponsiveContainer width="100%" height={Math.max(160, data.length * 32 + 30)}>
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, bottom: 0, left: 8 }}>
            <CartesianGrid stroke={c.grid} strokeDasharray="3 3" horizontal={false} />
            <XAxis type="number" stroke={c.text} tick={{ fontSize: 12 }} allowDecimals={false} />
            <YAxis type="category" dataKey="name" width={130} stroke={c.text} tick={{ fontSize: 12 }} />
            <Tooltip contentStyle={{ background: c.surface, border: `1px solid ${c.grid}`, color: c.text }} formatter={(v: number) => [formatNumber(v), "Focos"]} />
            <Bar dataKey="count" fill={c.primary} radius={[0, 4, 4, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="data-table-details">
        <summary>Ver dados em tabela</summary>
        <table className="table">
          <thead><tr><th scope="col">Município</th><th scope="col" className="num">Focos</th></tr></thead>
          <tbody>{data.map((d) => <tr key={d.name}><td>{d.name}</td><td className="num">{formatNumber(d.count)}</td></tr>)}</tbody>
        </table>
      </details>
    </>
  );
}

export function RiskDistribution({ dist }: { dist: Record<RiskCategory, number> }) {
  const total = Object.values(dist).reduce((a, b) => a + b, 0);
  return (
    <ul className="risk-dist">
      {(Object.keys(RISK_LABEL) as RiskCategory[]).map((k) => (
        <li key={k}>
          <span className={`badge risk-${k}`}><span aria-hidden="true">{RISK_GLYPH[k]}</span> {RISK_LABEL[k]}</span>
          <span className="bar-track" aria-hidden="true"><span className={`bar-fill risk-fill-${k}`} style={{ width: total ? `${(dist[k] / total) * 100}%` : "0%" }} /></span>
          <strong>{dist[k]}</strong>
          <span className="muted small">{dist[k] === 1 ? "município" : "municípios"}</span>
        </li>
      ))}
    </ul>
  );
}
