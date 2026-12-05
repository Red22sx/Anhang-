import { useState } from "react";
import { RiskBadge } from "../components/Badges";
import { FilterBar } from "../components/FilterBar";
import { Card, Disclaimer, PageHeader } from "../components/Misc";
import { ErrorBlock, StateBlock } from "../components/StateBlock";
import { usePreferences } from "../context/PreferencesContext";
import { useAsync } from "../hooks/useAsync";
import { api } from "../services/api";
import type { RiskArea } from "../services/types";
import { initialFilters, toApiFilters } from "../utils/filters";
import { FACTOR_UNIT, formatDateTime, formatNumber, titleCase } from "../utils/format";

function AreaDetail({ a, general }: { a: RiskArea; general: ReturnType<typeof usePreferences>["prefs"]["general"] }) {
  return (
    <div className="risk-detail">
      <p className="muted small">
        Análise em {formatDateTime(a.analysed_at, general)} · confiança <strong>{a.confidence}</strong> · último foco em {formatDateTime(a.data_used.ultimo_foco, general)}
      </p>
      <div className="table-scroll">
        <table className="table">
          <caption className="sr-only">Fatores que contribuíram para a pontuação de {titleCase(a.region)}</caption>
          <thead><tr><th scope="col">Fator</th><th scope="col" className="num">Valor</th><th scope="col" className="num">Peso aplicado</th><th scope="col" className="num">Contribuição</th></tr></thead>
          <tbody>
            {a.factors.map((f) => (
              <tr key={f.key} className={f.available ? "" : "row-muted"}>
                <th scope="row">{f.label}</th>
                <td className="num">{f.available && f.raw_value !== null ? `${formatNumber(f.raw_value)} ${FACTOR_UNIT[f.key] ?? ""}` : "indisponível"}</td>
                <td className="num">{f.available ? `${Math.round(f.weight * 100)}%` : "—"}</td>
                <td className="num">{f.available ? `${f.contribution} pts` : "—"}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><th scope="row" colSpan={3}>Pontuação total (0–100)</th><td className="num"><strong>{a.score}</strong></td></tr></tfoot>
        </table>
      </div>
      <p><strong>Dados utilizados:</strong> {a.data_used.focos_7d} focos nos últimos 7 dias, {a.data_used.focos_7d_anteriores} nos 7 dias anteriores, {a.data_used.focos_24h} nas últimas 24 h.</p>
      <p><strong>Limitações deste resultado:</strong></p>
      <ul className="plain-list">{a.limitations.map((l) => <li key={l}>{l}</li>)}</ul>
    </div>
  );
}

export function RiskPage() {
  const { prefs } = usePreferences();
  const [filters, setFilters] = useState(() => initialFilters(prefs.defaultPeriodDays));
  const [category, setCategory] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const af = toApiFilters(filters, prefs.general.timezone);
  const key = JSON.stringify([af, category]);
  const regions = useAsync((s) => api.regions(s), []);
  const risk = useAsync((s) => api.riskAreas({ ...af }, s), [key]);
  const meth = useAsync((s) => api.methodology(s), []);
  const items = (risk.data?.items ?? []).filter((a) => !category || a.category === category);

  return (
    <>
      <PageHeader title="Análise de risco" subtitle="Quais municípios merecem maior atenção, e por quê." />
      <Disclaimer>
        Esta análise é um <strong>indicador de prioridade de atenção</strong> com critérios transparentes — <strong>não é uma previsão</strong> de que um incêndio vai ocorrer, não usa aprendizado de máquina e seus pesos e limites ainda não foram validados cientificamente.
      </Disclaimer>

      <FilterBar value={filters} onChange={setFilters} regions={regions.data} />
      <div className="filter-bar">
        <div className="field">
          <label htmlFor="cat">Categoria de risco</label>
          <select id="cat" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">Todas</option>
            <option value="muito_alto">Muito alto</option>
            <option value="alto">Alto</option>
            <option value="moderado">Moderado</option>
            <option value="baixo">Baixo</option>
          </select>
        </div>
      </div>

      {risk.loading && !risk.data && <StateBlock kind="loading" title="Calculando análise" />}
      {risk.error && <ErrorBlock error={risk.error} onRetry={risk.reload} />}
      {risk.data && <p className="muted small">{risk.data.window}</p>}
      {risk.data && items.length === 0 && <StateBlock kind="empty" title="Nenhuma área para classificar">Só são classificados municípios com ao menos um foco nos últimos 7 dias.</StateBlock>}

      {items.length > 0 && (
        <Card title={`Municípios classificados (${items.length})`} id="areas">
          <ul className="risk-list">
            {items.map((a) => {
              const id = `${a.state}-${a.region}`;
              const isOpen = open === id;
              return (
                <li key={id} className="risk-item">
                  <button type="button" className="risk-row" aria-expanded={isOpen} aria-controls={`det-${id}`} onClick={() => setOpen(isOpen ? null : id)}>
                    <span className="risk-name"><strong>{titleCase(a.region)}</strong><span className="muted small">{titleCase(a.state)}</span></span>
                    <RiskBadge category={a.category} />
                    <span className="risk-score">{a.score}<span className="muted small"> / 100</span></span>
                    <span className="muted small risk-count">{a.data_used.focos_7d} focos em 7 dias</span>
                    <span aria-hidden="true">{isOpen ? "▲" : "▼"}</span>
                    <span className="sr-only">{isOpen ? "Ocultar" : "Mostrar"} fatores</span>
                  </button>
                  {isOpen && <div id={`det-${id}`}><AreaDetail a={a} general={prefs.general} /></div>}
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <Card title="Metodologia atual" id="metodologia">
        {meth.error && <ErrorBlock error={meth.error} onRetry={meth.reload} />}
        {meth.data && (
          <>
            <p>{meth.data.summary}</p>
            <p><code>{meth.data.formula}</code></p>
            <div className="table-scroll">
              <table className="table">
                <thead><tr><th scope="col">Fator</th><th scope="col" className="num">Peso</th></tr></thead>
                <tbody>{meth.data.factors.map((f) => <tr key={f.key}><td>{f.label}</td><td className="num">{f.weight}</td></tr>)}</tbody>
              </table>
            </div>
            <ul className="plain-list">
              {Object.entries(meth.data.categories).map(([k, v]) => <li key={k}><RiskBadge category={k as RiskArea["category"]} /> {v}</li>)}
            </ul>
            <p className="muted small">Versão {meth.data.version}. Documentação completa em <code>docs/METODOLOGIA_RISCO.md</code>.</p>
          </>
        )}
      </Card>
    </>
  );
}
