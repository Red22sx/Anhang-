import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertStatusBadge, LevelBadge } from "../components/Badges";
import { Card, Disclaimer, PageHeader } from "../components/Misc";
import { ErrorBlock, StateBlock } from "../components/StateBlock";
import { useAuth } from "../context/AuthContext";
import { usePreferences } from "../context/PreferencesContext";
import { useAsync } from "../hooks/useAsync";
import { api, ApiError } from "../services/api";
import type { AlertItem, AlertStatus } from "../services/types";
import { ACTION_LABEL, formatDateTime, titleCase } from "../utils/format";

function History({ id }: { id: number }) {
  const { prefs } = usePreferences();
  const ev = useAsync((s) => api.alertEvents(id, s), [id]);
  if (ev.loading) return <StateBlock kind="loading" compact />;
  if (ev.error) return <ErrorBlock error={ev.error} onRetry={ev.reload} />;
  return (
    <ol className="timeline">
      {ev.data?.map((e) => (
        <li key={e.id}>
          <strong>{ACTION_LABEL[e.action] ?? e.action}</strong> · {formatDateTime(e.at, prefs.general)} · {e.actor}
          {e.note && <span className="muted"> — {e.note}</span>}
        </li>
      ))}
    </ol>
  );
}

export function AlertsPage() {
  const { prefs } = usePreferences();
  const { isAdmin } = useAuth();
  const [status, setStatus] = useState("");
  const [level, setLevel] = useState("");
  const [region, setRegion] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const list = useAsync((s) => api.alerts({ status, level, region }, s), [status, level, region]);
  const monitored = prefs.alerts.regions;
  const items = (list.data?.items ?? []).filter(
    (a) => prefs.alerts.levels.includes(a.level) && (monitored.length === 0 || monitored.includes(a.region)),
  );
  const hidden = (list.data?.items.length ?? 0) - items.length;

  async function change(a: AlertItem, next: AlertStatus) {
    setBusy(a.id);
    setActionError(null);
    try {
      await api.updateAlert(a.id, next);
      list.reload();
    } catch (e) {
      setActionError(e instanceof ApiError ? e.message : "Não foi possível atualizar o alerta.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <PageHeader title="Central de alertas" subtitle="Situações que merecem atenção, geradas por regras documentadas a partir dos focos do INPE." />
      <Disclaimer>
        Alertas indicam <strong>concentração ou risco elevado de focos detectados por satélite</strong>; não são confirmação de incêndio. Regras: município com risco nos níveis configurados (padrão: alto e muito alto) e município com muitos focos nas últimas 24 h — veja <code>docs/METODOLOGIA_RISCO.md</code>.
      </Disclaimer>

      <form className="filter-bar" onSubmit={(e) => e.preventDefault()} aria-label="Filtros de alertas">
        <div className="field"><label htmlFor="al-status">Estado</label>
          <select id="al-status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Todos</option><option value="aberto">Aberto</option><option value="lido">Lido</option><option value="resolvido">Resolvido</option></select></div>
        <div className="field"><label htmlFor="al-level">Prioridade</label>
          <select id="al-level" value={level} onChange={(e) => setLevel(e.target.value)}><option value="">Todas</option><option value="critica">Crítica</option><option value="alta">Alta</option><option value="media">Média</option></select></div>
        <div className="field"><label htmlFor="al-region">Região (município)</label>
          <input id="al-region" type="search" placeholder="ex.: MANAUS" value={region} onChange={(e) => setRegion(e.target.value)} /></div>
      </form>

      {!isAdmin && <p className="muted small">Você pode consultar os alertas. Para marcá-los como lidos ou resolvidos, <Link to="/configuracoes#conta">entre como administrador</Link>.</p>}
      {actionError && <StateBlock kind="error" title="Ação não concluída" compact>{actionError}</StateBlock>}
      {list.loading && !list.data && <StateBlock kind="loading" title="Carregando alertas" />}
      {list.error && <ErrorBlock error={list.error} onRetry={list.reload} />}
      {list.data && items.length === 0 && (
        <StateBlock kind="empty" title="Nenhum alerta encontrado">
          Alertas são gerados após as sincronizações, quando alguma regra é atendida.{hidden > 0 && ` ${hidden} alerta(s) estão ocultos pelas suas preferências em Configurações → Alertas.`}
        </StateBlock>
      )}
      {hidden > 0 && items.length > 0 && <p className="muted small">{hidden} alerta(s) ocultos pelas suas preferências (níveis/regiões) em Configurações → Alertas.</p>}

      <ul className="alert-list">
        {items.map((a) => (
          <li key={a.id}>
            <Card className={`alert-card level-border-${a.level}`}>
              <div className="alert-head">
                <LevelBadge level={a.level} />
                <AlertStatusBadge status={a.status} />
                <strong>{titleCase(a.region)}</strong>
                <span className="muted small">{titleCase(a.state)}</span>
                <span className="muted small alert-time">{formatDateTime(a.created_at, prefs.general)}</span>
              </div>
              <p>{a.reason}</p>
              <p className="muted small">Fonte: {a.source}</p>
              <div className="alert-actions">
                {isAdmin && a.status === "aberto" && <button className="btn btn-small" disabled={busy === a.id} onClick={() => change(a, "lido")}>Marcar como lido</button>}
                {isAdmin && a.status !== "resolvido" && <button className="btn btn-small" disabled={busy === a.id} onClick={() => change(a, "resolvido")}>Marcar como resolvido</button>}
                {isAdmin && a.status !== "aberto" && <button className="btn btn-small btn-ghost" disabled={busy === a.id} onClick={() => change(a, "aberto")}>Reabrir</button>}
                <button className="btn btn-small btn-ghost" aria-expanded={open === a.id} onClick={() => setOpen(open === a.id ? null : a.id)}>{open === a.id ? "Ocultar histórico" : "Histórico de alterações"}</button>
              </div>
              {open === a.id && <History id={a.id} />}
            </Card>
          </li>
        ))}
      </ul>
    </>
  );
}
