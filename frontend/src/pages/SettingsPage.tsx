import { useEffect, useState, type FormEvent } from "react";
import { FreshnessBadge } from "../components/Badges";
import { Card, PageHeader } from "../components/Misc";
import { ErrorBlock, StateBlock } from "../components/StateBlock";
import { useAuth } from "../context/AuthContext";
import { DEFAULT_PREFERENCES, usePreferences, type MapRegion } from "../context/PreferencesContext";
import { useSystemStatus } from "../context/StatusContext";
import { useTheme, type ThemeMode } from "../context/ThemeContext";
import { useAsync } from "../hooks/useAsync";
import { api, ApiError } from "../services/api";
import type { AlertLevel, RiskConfig } from "../services/types";
import { MAP_REGIONS, PERIOD_OPTIONS, TIMEZONES } from "../utils/filters";
import { formatDateTime, formatNumber, LEVEL_LABEL } from "../utils/format";

const SECTIONS = [
  ["aparencia", "Aparência"],
  ["mapa", "Mapa"],
  ["dados", "Dados do INPE"],
  ["alertas", "Alertas"],
  ["risco", "Análise de risco"],
  ["relatorios", "Relatórios"],
  ["geral", "Preferências gerais"],
  ["conta", "Conta e segurança"],
  ["sobre", "Sobre o Anhangá"],
] as const;

function AppearanceSection() {
  const { mode, setMode, resolved } = useTheme();
  const opts: [ThemeMode, string, string][] = [
    ["light", "Claro", "☀"],
    ["dark", "Escuro", "☾"],
    ["auto", "Automático", "◐"],
  ];
  return (
    <Card title="Aparência" id="aparencia">
      <fieldset className="radio-group">
        <legend>Tema</legend>
        {opts.map(([v, label, icon]) => (
          <label key={v}>
            <input type="radio" name="theme" value={v} checked={mode === v} onChange={() => setMode(v)} />
            <span aria-hidden="true">{icon}</span> {label}
          </label>
        ))}
      </fieldset>
      <p className="muted small">
        {mode === "auto" ? "Segue a preferência do seu dispositivo" : "Escolha fixa"} — tema aplicado agora: <strong>{resolved === "dark" ? "escuro" : "claro"}</strong>. A escolha é salva neste navegador e vale imediatamente.
      </p>
    </Card>
  );
}

function MapSection() {
  const { prefs, update } = usePreferences();
  return (
    <Card title="Mapa" id="mapa">
      <div className="form-grid">
        <label className="check-inline"><input type="checkbox" checked={prefs.map.showHotspots} onChange={(e) => update({ map: { showHotspots: e.target.checked } })} /> Mostrar focos de calor</label>
        <label className="check-inline"><input type="checkbox" checked={prefs.map.showRisk} onChange={(e) => update({ map: { showRisk: e.target.checked } })} /> Mostrar áreas de risco</label>
        <label className="check-inline"><input type="checkbox" checked={prefs.map.cluster} onChange={(e) => update({ map: { cluster: e.target.checked } })} /> Agrupar focos próximos</label>
        <label className="check-inline"><input type="checkbox" checked={prefs.map.darkenBasemap} onChange={(e) => update({ map: { darkenBasemap: e.target.checked } })} /> Escurecer o mapa-base no tema escuro</label>
        <div className="field">
          <label htmlFor="map-region">Região inicial</label>
          <select id="map-region" value={prefs.map.region} onChange={(e) => update({ map: { region: e.target.value as MapRegion } })}>
            {Object.entries(MAP_REGIONS).map(([k, r]) => <option key={k} value={k}>{r.label}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="map-period">Período padrão (painel, mapa e risco)</label>
          <select id="map-period" value={prefs.defaultPeriodDays} onChange={(e) => update({ defaultPeriodDays: Number(e.target.value) })}>
            {PERIOD_OPTIONS.map((d) => <option key={d} value={d}>{d === 1 ? "Últimas 24 horas" : `Últimos ${d} dias`}</option>)}
          </select>
        </div>
      </div>
      <p className="muted small">As camadas de áreas protegidas e limites municipais ainda <strong>não estão integradas</strong> e por isso não são oferecidas.</p>
    </Card>
  );
}

function DataSection() {
  const { isAdmin } = useAuth();
  const { prefs } = usePreferences();
  const status = useSystemStatus();
  const runs = useAsync(() => (isAdmin ? api.adminSyncRuns() : Promise.resolve(null)), [isAdmin]);
  const [msg, setMsg] = useState<{ kind: "info" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const s = status.data;

  // Enquanto uma sincronização roda, atualiza o histórico periodicamente.
  useEffect(() => {
    if (!s?.running) return;
    const id = window.setInterval(() => { status.reload(); runs.reload(); }, 5000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s?.running]);

  async function sync() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api.adminSync();
      setMsg({ kind: "info", text: r.message });
      window.setTimeout(() => { status.reload(); runs.reload(); }, 1500);
    } catch (e) {
      setMsg({ kind: "error", text: e instanceof ApiError ? e.message : "Falha ao iniciar a sincronização." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Dados do INPE" id="dados">
      {status.error && <ErrorBlock error={status.error} onRetry={status.reload} />}
      {s && (
        <>
          <p><FreshnessBadge freshness={s.freshness} />{s.running && <span className="badge fresh-warn"> Sincronização em andamento…</span>}</p>
          <dl className="details-list">
            <div><dt>Última sincronização concluída sem erros</dt><dd>{formatDateTime(s.last_success_at, prefs.general)}</dd></div>
            <div><dt>Resultado da última tentativa</dt><dd>{s.last_attempt ? `${{ success: "sucesso", partial: "parcial", failed: "falhou", running: "em andamento" }[s.last_attempt.status]} (${s.last_attempt.trigger}) em ${formatDateTime(s.last_attempt.finished_at ?? s.last_attempt.started_at, prefs.general)} — ${s.last_attempt.files_ok}/${s.last_attempt.files_total} arquivos, ${formatNumber(s.last_attempt.rows_inserted)} novos registros` : "nenhuma tentativa"}</dd></div>
            <div><dt>Registro mais recente (horário na fonte)</dt><dd>{formatDateTime(s.last_record_observed_at, prefs.general)}</dd></div>
            <div><dt>Atualização automática</dt><dd>{s.sync_enabled ? `a cada ${s.sync_interval_minutes} min (mínimo permitido: 10 min, a periodicidade dos arquivos do INPE)` : "desativada neste servidor"}</dd></div>
            <div><dt>Estados monitorados</dt><dd>{s.monitored_states.join(", ")}</dd></div>
            <div><dt>Considerado desatualizado após</dt><dd>{s.stale_after_minutes} min sem sincronização</dd></div>
          </dl>
          <ul className="plain-list muted small">{Object.values(s.time_semantics).map((t) => <li key={t}>{t}</li>)}</ul>
        </>
      )}
      {isAdmin ? (
        <>
          <div className="alert-actions">
            <button className="btn" onClick={sync} disabled={busy || s?.running || s?.demo_mode}>Sincronizar agora</button>
            <button className="btn btn-ghost" onClick={() => { status.reload(); runs.reload(); }}>Atualizar lista</button>
          </div>
          {s?.demo_mode && <p className="muted small">Sincronização desativada no modo demonstração.</p>}
          {msg && <StateBlock kind={msg.kind} compact>{msg.text}</StateBlock>}
          <h3>Registro de sincronizações</h3>
          {runs.error && <ErrorBlock error={runs.error} onRetry={runs.reload} />}
          {runs.data && runs.data.length === 0 && <p className="muted">Nenhuma sincronização registrada.</p>}
          {runs.data && runs.data.length > 0 && (
            <div className="table-scroll">
              <table className="table">
                <thead><tr><th scope="col">Início</th><th scope="col">Origem</th><th scope="col">Resultado</th><th scope="col" className="num">Arquivos</th><th scope="col" className="num">Novos</th><th scope="col" className="num">Duplic.</th><th scope="col" className="num">Inválidos</th><th scope="col">Erros</th></tr></thead>
                <tbody>
                  {runs.data.map((r) => (
                    <tr key={r.id}>
                      <td>{formatDateTime(r.started_at, prefs.general)}</td><td>{r.trigger}</td><td>{r.status}</td>
                      <td className="num">{r.files_ok}/{r.files_total}</td><td className="num">{formatNumber(r.rows_inserted)}</td>
                      <td className="num">{formatNumber(r.rows_duplicate)}</td><td className="num">{formatNumber(r.rows_invalid)}</td>
                      <td className="err-cell">{r.error_message ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : (
        <p className="muted">A sincronização manual e o registro de erros são restritos a administradores — veja “Conta e segurança”.</p>
      )}
    </Card>
  );
}

function AlertsSection() {
  const { prefs, update } = usePreferences();
  const [text, setText] = useState(prefs.alerts.regions.join(", "));
  const toggle = (lv: AlertLevel) => {
    const has = prefs.alerts.levels.includes(lv);
    update({ alerts: { levels: has ? prefs.alerts.levels.filter((x) => x !== lv) : [...prefs.alerts.levels, lv] } });
  };
  return (
    <Card title="Alertas" id="alertas">
      <fieldset className="radio-group">
        <legend>Níveis de prioridade exibidos na central de alertas</legend>
        {(["critica", "alta", "media"] as AlertLevel[]).map((lv) => (
          <label key={lv}><input type="checkbox" checked={prefs.alerts.levels.includes(lv)} onChange={() => toggle(lv)} /> {LEVEL_LABEL[lv]}</label>
        ))}
      </fieldset>
      <div className="field">
        <label htmlFor="al-regions">Regiões (municípios) monitoradas — separe por vírgula; vazio = todas</label>
        <input id="al-regions" value={text} placeholder="MANAUS, APUÍ" onChange={(e) => setText(e.target.value)}
          onBlur={() => update({ alerts: { regions: text.split(",").map((x) => x.trim().toUpperCase()).filter(Boolean) } })} />
      </div>
      <StateBlock kind="info" compact title="Notificações por e-mail ou navegador: indisponíveis">
        Ainda não foram implementadas. As preferências acima filtram apenas o que aparece na central de alertas, neste navegador. Resumos periódicos também não existem ainda.
      </StateBlock>
    </Card>
  );
}

const RISK_LEVELS = ["moderado", "alto", "muito_alto"];

function RiskSection() {
  const { isAdmin } = useAuth();
  const meth = useAsync((s) => api.methodology(s), []);
  const cfg = useAsync(() => (isAdmin ? api.adminRiskConfig() : Promise.resolve(null)), [isAdmin]);
  const audit = useAsync(() => (isAdmin ? api.adminAudit() : Promise.resolve(null)), [isAdmin]);
  const { prefs } = usePreferences();
  const [draft, setDraft] = useState<RiskConfig | null>(null);
  const [msg, setMsg] = useState<{ kind: "info" | "error"; text: string } | null>(null);
  useEffect(() => { if (cfg.data) setDraft(structuredClone(cfg.data)); }, [cfg.data]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setMsg(null);
    try {
      await api.adminSaveRiskConfig(draft);
      setMsg({ kind: "info", text: "Parâmetros salvos e registrados na auditoria. Valem para as próximas análises." });
      cfg.reload(); audit.reload(); meth.reload();
    } catch (err) {
      setMsg({ kind: "error", text: err instanceof ApiError ? err.message : "Não foi possível salvar." });
    }
  }
  const num = (v: string) => (v === "" ? 0 : Number(v));

  return (
    <Card title="Análise de risco" id="risco">
      {meth.data && (
        <>
          <p>Metodologia <strong>v{meth.data.version}</strong>: {meth.data.summary}</p>
          <p><code>{meth.data.formula}</code></p>
          <ul className="plain-list">
            {meth.data.factors.map((f) => <li key={f.key}>{f.label} — peso {f.weight}</li>)}
            {Object.entries(meth.data.categories).map(([k, v]) => <li key={k}><strong>{k.replace("_", " ")}</strong>: {v}</li>)}
            <li>Alertas gerados para os níveis: {meth.data.alert_levels.join(", ")}; surto com {meth.data.surge_threshold_24h}+ focos em 24 h.</li>
          </ul>
        </>
      )}
      {meth.error && <ErrorBlock error={meth.error} onRetry={meth.reload} />}
      {!isAdmin && <p className="muted">Somente administradores autorizados podem alterar pesos e limites.</p>}
      {isAdmin && draft && (
        <form onSubmit={save} className="form-grid">
          <fieldset className="grid-fieldset"><legend>Pesos dos fatores</legend>
            {Object.entries(draft.weights).map(([k, v]) => (
              <div className="field" key={k}><label htmlFor={`w-${k}`}>{k}</label>
                <input id={`w-${k}`} type="number" step="0.05" min="0" value={v} onChange={(e) => setDraft({ ...draft, weights: { ...draft.weights, [k]: num(e.target.value) } })} /></div>
            ))}
          </fieldset>
          <fieldset className="grid-fieldset"><legend>Limites das categorias (pontuação 0–100)</legend>
            {(["moderado", "alto", "muito_alto"] as const).map((k) => (
              <div className="field" key={k}><label htmlFor={`t-${k}`}>{k.replace("_", " ")} a partir de</label>
                <input id={`t-${k}`} type="number" min="0" max="100" value={draft.thresholds[k]} onChange={(e) => setDraft({ ...draft, thresholds: { ...draft.thresholds, [k]: num(e.target.value) } })} /></div>
            ))}
          </fieldset>
          <fieldset className="grid-fieldset"><legend>Tetos de normalização</legend>
            {Object.entries(draft.caps).map(([k, v]) => (
              <div className="field" key={k}><label htmlFor={`c-${k}`}>{k}</label>
                <input id={`c-${k}`} type="number" min="0" value={v} onChange={(e) => setDraft({ ...draft, caps: { ...draft.caps, [k]: num(e.target.value) } })} /></div>
            ))}
          </fieldset>
          <fieldset className="grid-fieldset"><legend>Alertas</legend>
            {RISK_LEVELS.map((lv) => (
              <label key={lv} className="check-inline"><input type="checkbox" checked={draft.alert_levels.includes(lv)}
                onChange={(e) => setDraft({ ...draft, alert_levels: e.target.checked ? [...draft.alert_levels, lv] : draft.alert_levels.filter((x) => x !== lv) })} /> Gerar alerta para risco {lv.replace("_", " ")}</label>
            ))}
            <div className="field"><label htmlFor="surge">Surto: focos em 24 h</label>
              <input id="surge" type="number" min="1" value={draft.surge_threshold_24h} onChange={(e) => setDraft({ ...draft, surge_threshold_24h: num(e.target.value) })} /></div>
          </fieldset>
          <div><button className="btn" type="submit">Salvar parâmetros</button></div>
        </form>
      )}
      {msg && <StateBlock kind={msg.kind} compact>{msg.text}</StateBlock>}
      {isAdmin && audit.data && (
        <>
          <h3>Registro de alterações e operações administrativas</h3>
          <div className="table-scroll"><table className="table"><thead><tr><th scope="col">Quando</th><th scope="col">Quem</th><th scope="col">Ação</th><th scope="col">Detalhe</th></tr></thead>
            <tbody>{audit.data.map((a) => <tr key={a.id}><td>{formatDateTime(a.at, prefs.general)}</td><td>{a.actor}</td><td>{a.action}</td><td className="err-cell">{a.detail ?? ""}</td></tr>)}</tbody></table></div>
        </>
      )}
    </Card>
  );
}

function ReportsSection() {
  const { prefs, update } = usePreferences();
  return (
    <Card title="Relatórios" id="relatorios">
      <div className="form-grid">
        <div className="field"><label htmlFor="rep-period">Período padrão da página Histórico</label>
          <select id="rep-period" value={prefs.reports.defaultPeriodDays} onChange={(e) => update({ reports: { defaultPeriodDays: Number(e.target.value) } })}>
            {PERIOD_OPTIONS.map((d) => <option key={d} value={d}>{d === 1 ? "Últimas 24 horas" : `Últimos ${d} dias`}</option>)}
          </select></div>
        <div className="field"><label htmlFor="rep-format">Formato de exportação</label>
          <select id="rep-format" value="csv" disabled><option value="csv">CSV (UTF-8)</option></select>
          <span className="muted small">Outros formatos ainda não estão disponíveis.</span></div>
        <label className="check-inline"><input type="checkbox" checked={prefs.reports.includeMetadata} onChange={(e) => update({ reports: { includeMetadata: e.target.checked } })} /> Incluir fonte, período e aviso no início do CSV</label>
      </div>
    </Card>
  );
}

function GeneralSection() {
  const { prefs, update, reset } = usePreferences();
  const { setMode } = useTheme();
  return (
    <Card title="Preferências gerais" id="geral">
      <div className="form-grid">
        <div className="field"><label htmlFor="g-date">Formato de data</label>
          <select id="g-date" value={prefs.general.dateFormat} onChange={(e) => update({ general: { dateFormat: e.target.value as "br" | "iso" } })}>
            <option value="br">DD/MM/AAAA hh:mm</option><option value="iso">AAAA-MM-DD hh:mm</option></select></div>
        <div className="field"><label htmlFor="g-tz">Fuso horário</label>
          <select id="g-tz" value={prefs.general.timezone} onChange={(e) => update({ general: { timezone: e.target.value } })}>
            {TIMEZONES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select></div>
        <label className="check-inline"><input type="checkbox" checked={prefs.general.reduceMotion} onChange={(e) => update({ general: { reduceMotion: e.target.checked } })} /> Reduzir animações</label>
        <label className="check-inline"><input type="checkbox" checked={prefs.general.largeText} onChange={(e) => update({ general: { largeText: e.target.checked } })} /> Texto maior</label>
      </div>
      <button className="btn btn-ghost" onClick={() => { reset(); setMode("auto"); }}>Restaurar preferências padrão</button>
      <p className="muted small">Restaura tema, mapa, alertas, relatórios e preferências gerais deste navegador (padrão: {DEFAULT_PREFERENCES.general.timezone}).</p>
    </Card>
  );
}

function AccountSection() {
  const { isAdmin, username, login, logout } = useAuth();
  const [user, setUser] = useState("");
  const [pass, setPass] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setErr(null);
    try { await login(user, pass); setPass(""); }
    catch (x) { setErr(x instanceof ApiError ? x.message : "Falha ao entrar."); }
    finally { setBusy(false); }
  }
  return (
    <Card title="Conta e segurança" id="conta">
      {isAdmin ? (
        <>
          <p>Sessão de administrador ativa: <strong>{username}</strong>. A sessão fica apenas nesta aba e expira sozinha.</p>
          <button className="btn" onClick={logout}>Sair</button>
        </>
      ) : (
        <form onSubmit={submit} className="form-grid" aria-label="Entrar como administrador">
          <p className="muted">A consulta pública não exige login. Administradores entram para sincronizar dados, alterar parâmetros de risco e atualizar alertas.</p>
          <div className="field"><label htmlFor="adm-user">Usuário</label><input id="adm-user" autoComplete="username" value={user} onChange={(e) => setUser(e.target.value)} required /></div>
          <div className="field"><label htmlFor="adm-pass">Senha</label><input id="adm-pass" type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} required /></div>
          <div><button className="btn" type="submit" disabled={busy}>{busy ? "Entrando…" : "Entrar"}</button></div>
          {err && <StateBlock kind="error" compact>{err}</StateBlock>}
        </form>
      )}
      <p className="muted small">Cadastro de usuários, troca de senha e autenticação em dois fatores ainda não existem: há um único administrador, configurado no servidor (veja <code>docs/SEGURANCA.md</code>).</p>
    </Card>
  );
}

function AboutSection() {
  const status = useSystemStatus();
  const { prefs } = usePreferences();
  const s = status.data;
  return (
    <Card title="Sobre o Anhangá" id="sobre">
      <p>Plataforma web de inteligência ambiental para monitorar focos de calor, acompanhar mudanças ao longo do tempo e apontar regiões que merecem atenção na Amazônia. Projeto desenvolvido para o Desafio Saul Benchimol 2026; região piloto: Amazonas.</p>
      <dl className="details-list">
        <div><dt>Versão</dt><dd>{s?.version ?? "—"}</dd></div>
        <div><dt>Hora do servidor</dt><dd>{formatDateTime(s?.server_time, prefs.general)}</dd></div>
        <div><dt>Fontes de dados</dt><dd>{s?.sources.map((x) => <a key={x.url} href={x.url} target="_blank" rel="noreferrer">{x.name}</a>) ?? "—"}</dd></div>
        <div><dt>Mapa-base</dt><dd>© colaboradores do OpenStreetMap</dd></div>
      </dl>
      <h3>Limitações conhecidas</h3>
      <ul className="plain-list">
        <li>Foco de calor não é incêndio confirmado; ausência de foco não prova ausência de fogo; um foco pode representar uma área de até cerca de 5 km e vários focos podem ser o mesmo evento.</li>
        <li>A análise de risco é heurística, sem validação científica, e não prevê incêndios.</li>
        <li>Não há integração própria com dados meteorológicos: usa apenas risco de fogo e dias sem chuva informados pelo INPE em cada foco.</li>
        <li>Sem camadas de áreas protegidas ou limites municipais; sem notificações por e-mail/navegador; apenas um administrador.</li>
        <li>O histórico começa quando o Anhangá passou a armazenar dados; não é uma série histórica completa do INPE.</li>
      </ul>
    </Card>
  );
}

export function SettingsPage() {
  return (
    <>
      <PageHeader title="Configurações" subtitle="Preferências deste navegador e, para administradores, operação do sistema." />
      <nav className="settings-nav" aria-label="Seções de configurações">
        {SECTIONS.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
      </nav>
      <AppearanceSection />
      <MapSection />
      <DataSection />
      <AlertsSection />
      <RiskSection />
      <ReportsSection />
      <GeneralSection />
      <AccountSection />
      <AboutSection />
    </>
  );
}
