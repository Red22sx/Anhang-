import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../App";
import { jsonError, mockApi, OVERVIEW, REGIONS, renderApp, STATUS } from "./helpers";

// O jsdom não desenha mapas: o componente do Leaflet é trocado por um stub simples.
vi.mock("../features/monitoring/HotspotMap", () => ({
  default: (p: { points: unknown[]; showHotspots: boolean }) => <div data-testid="mapa">mapa com {p.points.length} focos {p.showHotspots ? "visíveis" : "ocultos"}</div>,
  MapLegend: () => <div>legenda</div>,
  HotspotDetails: () => <div>detalhes</div>,
}));

const HOTSPOTS = { total: 2, limit: 1500, offset: 0, truncated: false, items: [
  { id: 1, lat: -3, lon: -60, observed_at: "2026-10-20T10:00:00Z", collected_at: "2026-10-20T10:10:00Z", satellite: "GOES-19", municipality: "APUÍ", state: "AMAZONAS", biome: "Amazônia", days_without_rain: 4, precipitation: 0, fire_risk: 0.8, frp: 12, source: "INPE", source_file: "a.csv" },
  { id: 2, lat: -3.1, lon: -60.1, observed_at: "2026-10-20T11:00:00Z", collected_at: "2026-10-20T11:10:00Z", satellite: "GOES-19", municipality: "APUÍ", state: "AMAZONAS", biome: null, days_without_rain: null, precipitation: null, fire_risk: null, frp: null, source: "INPE", source_file: "a.csv" },
] };
const RISK = { analysed_at: "2026-10-20T15:00:00Z", total: 1, items: OVERVIEW.priority_areas, window: "Últimos 7 dias", demo: false };
const METH = { version: "1.0", summary: "Indicador transparente.", formula: "f", factors: [{ key: "volume", label: "Focos nos últimos 7 dias", weight: 0.35 }], caps: {}, thresholds: { moderado: 25, alto: 50, muito_alto: 75 }, categories: { baixo: "<25", moderado: "", alto: "", muito_alto: "" }, alert_levels: ["alto"], surge_threshold_24h: 10, limitations: [] };
const base = { "/system/status": STATUS, "/meta/regions": REGIONS, "/overview": OVERVIEW, "/hotspots": HOTSPOTS, "/risk/areas": RISK, "/risk/methodology": METH };

describe("navegação e páginas", () => {
  it("exibe a logo oficial e os links principais", async () => {
    mockApi(base);
    renderApp(<App />);
    const nav = screen.getByRole("navigation", { name: "Navegação principal" });
    for (const l of ["Visão geral", "Monitoramento", "Análise de risco", "Histórico", "Alertas", "Configurações"]) {
      expect(within(nav).getByRole("link", { name: new RegExp(l) })).toBeInTheDocument();
    }
    expect(screen.getAllByAltText("Logo do Anhangá").length).toBeGreaterThan(0);
    expect(screen.getAllByAltText("Logo do Anhangá")[0]).toHaveAttribute("src", "/images/anhanga-logo.svg");
  });

  it("navega entre páginas", async () => {
    mockApi({ ...base, "/alerts": { total: 0, items: [], demo: false } });
    renderApp(<App />);
    await userEvent.click(screen.getByRole("link", { name: /Alertas/ }));
    expect(await screen.findByRole("heading", { name: "Central de alertas" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("link", { name: /Configurações/ }));
    expect(await screen.findByRole("heading", { name: "Configurações" })).toBeInTheDocument();
  });

  it("rota inexistente mostra página 404 amigável", () => {
    mockApi(base);
    renderApp(<App />, "/xyz");
    expect(screen.getByRole("heading", { name: "Página não encontrada" })).toBeInTheDocument();
  });

  it("painel mostra indicadores, dados de fonte e aviso sobre limitações", async () => {
    mockApi(base);
    renderApp(<App />);
    expect(await screen.findByText("42")).toBeInTheDocument();
    expect(screen.getByText("+40%")).toBeInTheDocument();
    expect(screen.getAllByText("Dados atualizados").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/não equivalem automaticamente a incêndios confirmados/).length).toBeGreaterThan(0);
    expect(await screen.findByTestId("mapa")).toHaveTextContent("2 focos");
  });

  it("painel com banco vazio explica como carregar e não inventa números", async () => {
    mockApi({ ...base, "/system/status": { ...STATUS, has_data: false, freshness: "sem_sincronizacao", total_records: 0, last_success_at: null },
      "/overview": { ...OVERVIEW, total_hotspots: 0, top_municipalities: [], priority_areas: [] } });
    renderApp(<App />);
    expect(await screen.findByText("Ainda não há dados carregados")).toBeInTheDocument();
    expect(screen.queryByText("42")).not.toBeInTheDocument();
  });

  it("painel com erro de API mostra mensagem e permite tentar novamente", async () => {
    let fail = true;
    mockApi({ ...base, "/overview": () => (fail ? jsonError(500, "Erro interno") : OVERVIEW) });
    renderApp(<App />);
    expect(await screen.findByText("Não foi possível carregar os dados")).toBeInTheDocument();
    fail = false;
    await userEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByText("42")).toBeInTheDocument();
  });

  it("servidor fora do ar não deixa a página em branco", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("down")));
    renderApp(<App />);
    expect((await screen.findAllByText(/Servidor indisponível|conectar ao servidor/)).length).toBeGreaterThan(0);
    expect(screen.getByRole("heading", { name: "Visão geral" })).toBeInTheDocument();
  });

  it("comparação indisponível é explicada, sem percentual enganoso", async () => {
    mockApi({ ...base, "/overview": { ...OVERVIEW, comparison: { ...OVERVIEW.comparison, comparable: false, change_pct: null, note: "Dados insuficientes para comparar." } } });
    renderApp(<App />);
    expect(await screen.findByText("Dados insuficientes para comparar.")).toBeInTheDocument();
  });

  it("filtros enviam parâmetros coerentes à API", async () => {
    const m = mockApi(base);
    renderApp(<App />);
    await screen.findByText("42");
    await userEvent.selectOptions(screen.getByLabelText("Período"), "30");
    await userEvent.selectOptions(screen.getByLabelText("Município"), "APUÍ");
    await waitFor(() => expect(m.calls.some((c) => c.startsWith("/api/v1/overview") && c.includes("days=30") && c.includes("municipality=AP"))).toBe(true));
    await userEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    await waitFor(() => expect(m.calls[m.calls.length - 1]).not.toContain("municipality="));
  });

  it("monitoramento: camadas controlam o mapa e lista alternativa abre detalhes", async () => {
    mockApi(base);
    renderApp(<App />, "/monitoramento");
    expect(await screen.findByTestId("mapa")).toHaveTextContent("visíveis");
    await userEvent.click(screen.getByLabelText("Focos de calor"));
    expect(screen.getByTestId("mapa")).toHaveTextContent("ocultos");
    expect(await screen.findByText(/2 de 2 focos no mapa/)).toBeInTheDocument();
  });

  it("monitoramento sem resultados mostra estado vazio com ressalva", async () => {
    mockApi({ ...base, "/hotspots": { ...HOTSPOTS, total: 0, items: [] } });
    renderApp(<App />, "/monitoramento");
    expect(await screen.findByText("Nenhum foco encontrado para estes filtros")).toBeInTheDocument();
    expect(screen.getByText(/não prova ausência de fogo/)).toBeInTheDocument();
  });

  it("risco: expande fatores, dados utilizados e limitações; nível não depende só de cor", async () => {
    const area = { ...OVERVIEW.priority_areas[0], limitations: ["Tendência não calculada."], factors: [
      { key: "volume", label: "Focos nos últimos 7 dias", available: true, raw_value: 30, normalized: 1, weight: 0.5, contribution: 50 },
      { key: "tendencia", label: "Crescimento", available: false, raw_value: null, normalized: null, weight: 0, contribution: 0 }] };
    mockApi({ ...base, "/risk/areas": { ...RISK, items: [area] } });
    renderApp(<App />, "/risco");
    const row = await screen.findByRole("button", { name: /Apuí/ });
    expect(within(row).getByText(/Alto/)).toBeInTheDocument();
    await userEvent.click(row);
    expect(screen.getByText("Tendência não calculada.")).toBeInTheDocument();
    expect(screen.getByText("indisponível")).toBeInTheDocument();
    expect(screen.getByText(/Limitações deste resultado/)).toBeInTheDocument();
    expect(screen.getByText(/não é uma previsão/)).toBeInTheDocument();
  });

  it("histórico: exportação baixa CSV e erro de exportação é exibido", async () => {
    const history = { granularity: "day", series: [{ date: "2026-10-19", count: 3 }], by_municipality: OVERVIEW.top_municipalities,
      comparison: { ...OVERVIEW.comparison, comparable: false, change_pct: null, note: "Dados insuficientes para comparar." },
      coverage: { first_record_at: "2026-10-18T00:00:00Z", last_record_at: "2026-10-20T00:00:00Z", total_records: 3 },
      report: { generated_at: "2026-10-20T15:00:00Z", period_start: "2026-10-01T00:00:00Z", period_end: "2026-10-20T00:00:00Z", timezone: "America/Manaus", sources: ["INPE"], filters: { state: null, municipality: null, satellite: null }, total_records: 3, demo: false, notice: "Foco de calor não é incêndio confirmado." } };
    let exportOk = true;
    const m = mockApi({ ...base, "/history": history, "/hotspots/export.csv": () => (exportOk ? new Response("id\n1", { status: 200 }) : jsonError(500, "Falha ao gerar o arquivo")) });
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    renderApp(<App />, "/historico");
    expect(await screen.findByText("Dados insuficientes para comparar.")).toBeInTheDocument();
    const btn = screen.getByRole("button", { name: "Exportar CSV" });
    await waitFor(() => expect(btn).toBeEnabled());
    await userEvent.click(btn);
    await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalled());
    expect(m.calls.some((c) => c.includes("/hotspots/export.csv") && c.includes("include_metadata=true"))).toBe(true);
    exportOk = false;
    await userEvent.click(screen.getByRole("button", { name: "Exportar CSV" }));
    expect(await screen.findByText("Falha na exportação")).toBeInTheDocument();
  });

  const ALERT = { id: 7, rule: "surto_24h", level: "alta", region: "APUÍ", state: "AMAZONAS", reason: "12 focos nas últimas 24 h", source: "INPE – Programa Queimadas", status: "aberto", created_at: "2026-10-20T10:00:00Z", updated_at: "2026-10-20T10:00:00Z" };
  const EVENTS = [{ id: 1, at: "2026-10-20T10:00:00Z", action: "criado", actor: "sistema", note: null }];

  it("alertas: visitante apenas consulta e vê o histórico", async () => {
    mockApi({ ...base, "/alerts": { total: 1, items: [ALERT], demo: false }, "/alerts/7/events": EVENTS });
    renderApp(<App />, "/alertas");
    expect(await screen.findByText("12 focos nas últimas 24 h")).toBeInTheDocument();
    expect(screen.getByText(/Prioridade alta/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Marcar como lido" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Histórico de alterações" }));
    expect(await screen.findByText(/Alerta criado/)).toBeInTheDocument();
  });

  it("alertas: administrador marca como lido (PATCH autenticado) e a lista é recarregada", async () => {
    sessionStorage.setItem("anhanga.adminToken", "tok");
    sessionStorage.setItem("anhanga.adminUser", "admin");
    let status = "aberto";
    let patchBody: unknown = null;
    let patchAuth: unknown = null;
    mockApi({ ...base,
      "/alerts": () => ({ total: 1, items: [{ ...ALERT, status }], demo: false }),
      "/alerts/7": (_u: URL, i?: RequestInit) => { patchBody = JSON.parse(String(i?.body)); patchAuth = (i?.headers as Record<string, string>).Authorization; status = "lido"; return { ...ALERT, status }; } });
    renderApp(<App />, "/alertas");
    await userEvent.click(await screen.findByRole("button", { name: "Marcar como lido" }));
    await waitFor(() => expect(screen.getByText("Lido", { selector: ".badge" })).toBeInTheDocument());
    expect(patchBody).toMatchObject({ status: "lido" });
    expect(patchAuth).toBe("Bearer tok");
    expect(screen.queryByRole("button", { name: "Marcar como lido" })).not.toBeInTheDocument();
  });

  it("alertas: falha de permissão ao atualizar mostra mensagem", async () => {
    sessionStorage.setItem("anhanga.adminToken", "velho");
    sessionStorage.setItem("anhanga.adminUser", "admin");
    mockApi({ ...base, "/alerts": { total: 1, items: [ALERT], demo: false }, "/alerts/7": () => jsonError(401, "Sessão inválida ou expirada.") });
    renderApp(<App />, "/alertas");
    await userEvent.click(await screen.findByRole("button", { name: "Marcar como resolvido" }));
    expect(await screen.findByText("Sessão inválida ou expirada.")).toBeInTheDocument();
  });

  it("alertas: preferência de níveis oculta alertas e informa quantos", async () => {
    localStorage.setItem("anhanga.prefs", JSON.stringify({ alerts: { levels: ["critica"], regions: [] } }));
    const alert = { id: 1, rule: "x", level: "media", region: "APUÍ", state: null, reason: "motivo", source: "s", status: "aberto", created_at: "2026-10-20T10:00:00Z", updated_at: "2026-10-20T10:00:00Z" };
    mockApi({ ...base, "/alerts": { total: 1, items: [alert], demo: false } });
    renderApp(<App />, "/alertas");
    expect(await screen.findByText("Nenhum alerta encontrado")).toBeInTheDocument();
    expect(screen.getByText(/1 alerta\(s\) estão ocultos/)).toBeInTheDocument();
  });
});
