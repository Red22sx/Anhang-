import { api, ApiError, request } from "../services/api";
import { jsonError, mockApi } from "./helpers";

describe("cliente da API", () => {
  it("monta a query ignorando valores vazios", async () => {
    const m = mockApi({ "/hotspots": { total: 0, items: [], limit: 10, offset: 0, truncated: false } });
    await api.hotspots({ days: 7, state: "", municipality: "APUÍ", tz: "America/Manaus" }, 10);
    expect(m.calls[0]).toContain("days=7");
    expect(m.calls[0]).toContain("municipality=AP");
    expect(m.calls[0]).not.toContain("state=");
  });

  it("classifica falha de rede com mensagem útil", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("falhou")));
    await expect(request("/x")).rejects.toMatchObject({ kind: "network" });
    await expect(request("/x")).rejects.toThrow(/backend/);
  });

  it.each([[401, "auth"], [403, "auth"], [422, "validation"], [500, "server"], [404, "http"]])("HTTP %i vira erro do tipo %s", async (status, kind) => {
    mockApi({ "/x": () => jsonError(status as number, "motivo") });
    const err = (await request("/x").catch((e) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.kind).toBe(kind);
    expect(err.message).toContain("motivo");
  });

  it("não expõe corpo técnico em erro 500 sem detalhe", async () => {
    mockApi({ "/x": () => new Response("Traceback (most recent call last)...", { status: 500 }) });
    const err = (await request("/x").catch((e) => e)) as ApiError;
    expect(err.message).not.toContain("Traceback");
  });

  it("resposta que não é JSON vira erro de parse", async () => {
    mockApi({ "/x": () => new Response("<html>", { status: 200 }) });
    await expect(request("/x")).rejects.toMatchObject({ kind: "parse" });
  });

  it("envia o token apenas quando auth=true", async () => {
    sessionStorage.setItem("anhanga.adminToken", "abc");
    const m = mockApi({ "/a": {}, "/b": {} });
    await request("/a");
    await request("/b", { auth: true });
    expect((m.fn.mock.calls[0][1] as RequestInit).headers).not.toHaveProperty("Authorization");
    expect((m.fn.mock.calls[1][1] as RequestInit).headers).toHaveProperty("Authorization", "Bearer abc");
  });
});
