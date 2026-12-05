import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../App";
import { jsonError, mockApi, renderApp, STATUS } from "./helpers";

vi.mock("../features/monitoring/HotspotMap", () => ({ default: () => null, MapLegend: () => null, HotspotDetails: () => null }));

const METH = { version: "1.0", summary: "Resumo.", formula: "f", factors: [], caps: {}, thresholds: { moderado: 25, alto: 50, muito_alto: 75 }, categories: { baixo: "", moderado: "", alto: "", muito_alto: "" }, alert_levels: ["alto"], surge_threshold_24h: 10, limitations: [] };
const CFG = { weights: { volume: 0.35 }, caps: { focos_24h: 10 }, thresholds: { moderado: 25, alto: 50, muito_alto: 75 }, alert_levels: ["alto"], surge_threshold_24h: 10 };
const base = { "/system/status": STATUS, "/risk/methodology": METH };

describe("configurações", () => {
  it("tema: escolha troca imediatamente, persiste e tem efeito real", async () => {
    mockApi(base);
    renderApp(<App />, "/configuracoes");
    await userEvent.click(screen.getByRole("radio", { name: /Escuro/ }));
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(localStorage.getItem("anhanga.theme")).toBe("dark");
    await userEvent.click(screen.getByRole("radio", { name: /Claro/ }));
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  });

  it("botão do cabeçalho alterna claro → escuro → automático", async () => {
    mockApi(base);
    renderApp(<App />, "/configuracoes");
    const btn = () => screen.getByRole("button", { name: /Clique para alternar o tema/ });
    await userEvent.click(btn()); // auto -> light
    expect(localStorage.getItem("anhanga.theme")).toBe("light");
    await userEvent.click(btn());
    expect(localStorage.getItem("anhanga.theme")).toBe("dark");
    await userEvent.click(btn());
    expect(localStorage.getItem("anhanga.theme")).toBe("auto");
  });

  it("preferências gerais têm efeito real e podem ser restauradas", async () => {
    mockApi(base);
    renderApp(<App />, "/configuracoes");
    await userEvent.click(screen.getByLabelText("Reduzir animações"));
    expect(document.documentElement.getAttribute("data-motion")).toBe("reduce");
    await userEvent.click(screen.getByLabelText("Texto maior"));
    expect(document.documentElement.getAttribute("data-text")).toBe("large");
    await userEvent.click(screen.getByRole("button", { name: "Restaurar preferências padrão" }));
    expect(document.documentElement.hasAttribute("data-motion")).toBe(false);
    expect(document.documentElement.hasAttribute("data-text")).toBe(false);
  });

  it("recursos indisponíveis são identificados como tal (sem controles falsos)", async () => {
    mockApi(base);
    renderApp(<App />, "/configuracoes");
    expect(screen.getByText(/Notificações por e-mail ou navegador: indisponíveis/)).toBeInTheDocument();
    expect(screen.getByLabelText("Formato de exportação")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Sincronizar agora" })).not.toBeInTheDocument();
  });

  it("login de administrador: erro de credencial é mostrado; sucesso libera ações", async () => {
    let ok = false;
    mockApi({ ...base, "/admin/login": () => (ok ? { token: "t", expires_at: "x", username: "admin" } : jsonError(401, "Usuário ou senha incorretos.")),
      "/admin/sync-runs": [], "/admin/risk-config": CFG, "/admin/audit": [], "/admin/sync": { accepted: true, message: "Sincronização iniciada em segundo plano." } });
    renderApp(<App />, "/configuracoes");
    await userEvent.type(screen.getByLabelText("Usuário"), "admin");
    await userEvent.type(screen.getByLabelText("Senha"), "errada");
    await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByText("Usuário ou senha incorretos.")).toBeInTheDocument();

    ok = true;
    await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
    const sync = await screen.findByRole("button", { name: "Sincronizar agora" });
    expect(sessionStorage.getItem("anhanga.adminToken")).toBe("t");
    await userEvent.click(sync);
    expect(await screen.findByText("Sincronização iniciada em segundo plano.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salvar parâmetros" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Sair" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Sincronizar agora" })).not.toBeInTheDocument());
    expect(sessionStorage.getItem("anhanga.adminToken")).toBeNull();
  });

  it("erro de permissão na sincronização manual aparece ao usuário", async () => {
    sessionStorage.setItem("anhanga.adminToken", "velho");
    sessionStorage.setItem("anhanga.adminUser", "admin");
    mockApi({ ...base, "/admin/sync-runs": [], "/admin/risk-config": CFG, "/admin/audit": [], "/admin/sync": () => jsonError(401, "Sessão inválida ou expirada.") });
    renderApp(<App />, "/configuracoes");
    await userEvent.click(await screen.findByRole("button", { name: "Sincronizar agora" }));
    expect(await screen.findByText("Sessão inválida ou expirada.")).toBeInTheDocument();
  });

  it("seção Sobre mostra versão, fonte e limitações", async () => {
    mockApi(base);
    renderApp(<App />, "/configuracoes");
    expect(await screen.findByText("0.1.0")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Limitações conhecidas" })).toBeInTheDocument();
  });
});
