import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { FreshnessBadge } from "../components/Badges";
import { Logo } from "../components/Logo";
import { Disclaimer } from "../components/Misc";
import { usePreferences } from "../context/PreferencesContext";
import { useSystemStatus } from "../context/StatusContext";
import { useTheme, type ThemeMode } from "../context/ThemeContext";
import { formatDateTime } from "../utils/format";

const NAV = [
  { to: "/", label: "Visão geral", icon: "▦", end: true },
  { to: "/monitoramento", label: "Monitoramento", icon: "◎" },
  { to: "/risco", label: "Análise de risco", icon: "△" },
  { to: "/historico", label: "Histórico", icon: "≋" },
  { to: "/alertas", label: "Alertas", icon: "⚑" },
  { to: "/configuracoes", label: "Configurações", icon: "⚙" },
];

const NEXT_MODE: Record<ThemeMode, ThemeMode> = { light: "dark", dark: "auto", auto: "light" };
const MODE_LABEL: Record<ThemeMode, string> = { light: "Tema claro", dark: "Tema escuro", auto: "Tema automático" };
const MODE_ICON: Record<ThemeMode, string> = { light: "☀", dark: "☾", auto: "◐" };

export function AppLayout() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const { mode, setMode } = useTheme();
  const status = useSystemStatus();
  const { prefs } = usePreferences();

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const s = status.data;
  return (
    <div className="app-shell">
      <a href="#conteudo" className="skip-link">
        Ir para o conteúdo
      </a>

      <aside id="menu-principal" className={`sidebar${open ? " open" : ""}`}>
        <div className="brand">
          <Logo size={44} />
          <div>
            <span className="brand-name">Anhangá</span>
            <span className="brand-tag">Inteligência ambiental</span>
          </div>
        </div>
        <nav aria-label="Navegação principal">
          <ul>
            {NAV.map((n) => (
              <li key={n.to}>
                <NavLink to={n.to} end={n.end} className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
                  <span className="nav-icon" aria-hidden="true">
                    {n.icon}
                  </span>
                  {n.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <p className="sidebar-foot">Região piloto: Amazonas · Fonte: INPE</p>
      </aside>
      {open && <button type="button" className="scrim" aria-label="Fechar menu" onClick={() => setOpen(false)} />}

      <div className="main-col">
        <header className="topbar">
          <button
            type="button"
            className="btn btn-ghost menu-btn"
            aria-expanded={open}
            aria-controls="menu-principal"
            onClick={() => setOpen((o) => !o)}
          >
            <span aria-hidden="true">☰</span> Menu
          </button>
          <div className="topbar-status" aria-live="polite">
            {status.error ? (
              <span className="badge fresh-bad">
                <span aria-hidden="true">⚠</span> Servidor indisponível
              </span>
            ) : s ? (
              <>
                <FreshnessBadge freshness={s.freshness} />
                <span className="topbar-time">
                  {s.demo_mode
                    ? "dados fictícios"
                    : s.last_success_at
                      ? `Última sincronização: ${formatDateTime(s.last_success_at, prefs.general)}`
                      : "Nenhuma sincronização concluída"}
                </span>
              </>
            ) : (
              <span className="topbar-time">Verificando fontes…</span>
            )}
          </div>
          <button
            type="button"
            className="btn btn-ghost theme-btn"
            onClick={() => setMode(NEXT_MODE[mode])}
            aria-label={`${MODE_LABEL[mode]}. Clique para alternar o tema.`}
            title="Alternar tema (claro, escuro, automático)"
          >
            <span aria-hidden="true">{MODE_ICON[mode]}</span> <span className="theme-label">{MODE_LABEL[mode]}</span>
          </button>
        </header>

        {s?.demo_mode && (
          <div className="banner banner-demo" role="status">
            <strong>Modo demonstração:</strong> todos os dados exibidos são FICTÍCIOS e não vêm do INPE.
          </div>
        )}
        {status.error && (
          <div className="banner banner-bad" role="alert">
            Não foi possível falar com o servidor do Anhangá. {status.error.message}
          </div>
        )}

        <main id="conteudo" className="content" tabIndex={-1}>
          <Outlet />
        </main>

        <footer className="footer">
          <div className="footer-brand">
            <Logo size={28} />
            <div>
              <strong>Anhangá</strong> — plataforma de inteligência ambiental · Desafio Saul Benchimol 2026
              <br />
              Dados: <a href="https://data.inpe.br/queimadas/" target="_blank" rel="noreferrer">INPE – Programa Queimadas</a> · Mapa: © colaboradores do{" "}
              <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>
            </div>
          </div>
          <Disclaimer />
        </footer>
      </div>
    </div>
  );
}
