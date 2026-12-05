import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";
import { Providers } from "../Providers";

export const STATUS = {
  freshness: "atualizado", running: false, has_data: true, last_success_at: "2026-10-20T15:00:00Z",
  last_attempt: { id: 1, status: "success", trigger: "scheduler", started_at: "2026-10-20T14:59:00Z", finished_at: "2026-10-20T15:00:00Z", files_ok: 3, files_total: 3, rows_inserted: 10 },
  last_record_observed_at: "2026-10-20T14:50:00Z", first_record_observed_at: "2026-10-01T00:00:00Z", total_records: 120,
  server_time: "2026-10-20T15:05:00Z", demo_mode: false, version: "0.1.0", monitored_states: ["AMAZONAS"], sync_enabled: true,
  sync_interval_minutes: 30, stale_after_minutes: 120,
  sources: [{ name: "INPE – Programa Queimadas (focos de calor)", url: "https://data.inpe.br/queimadas/", description: "" }],
  time_semantics: { observed_at: "Horário do registro na fonte (UTC), informado pelo INPE." },
};

export const OVERVIEW = {
  period: { start: "2026-10-13T00:00:00Z", end: "2026-10-20T15:00:00Z", tz: "America/Manaus" },
  total_hotspots: 42, municipalities_affected: 3, last_24h: 5,
  comparison: { current: { start: "", end: "", total: 42 }, previous: { start: "", end: "", total: 30 }, comparable: true, change_pct: 40, note: null },
  daily_series: [{ date: "2026-10-19", count: 20 }, { date: "2026-10-20", count: 22 }],
  top_municipalities: [{ municipality: "APUÍ", state: "AMAZONAS", count: 30, share_pct: 71.4 }],
  by_satellite: [{ satellite: "GOES-19", count: 42 }],
  risk_distribution: { baixo: 1, moderado: 0, alto: 1, muito_alto: 0 },
  risk_window_note: "A classificação de risco usa sempre os últimos 7 dias.",
  priority_areas: [{ region: "APUÍ", state: "AMAZONAS", category: "alto", score: 55.2, confidence: "alta", analysed_at: "2026-10-20T15:00:00Z", centroid: { lat: -8, lon: -60 },
    data_used: { focos_7d: 30, focos_7d_anteriores: 10, focos_24h: 5, ultimo_foco: "2026-10-20T14:00:00Z", janela: "" }, factors: [], limitations: [] }],
  demo: false,
};

export const REGIONS = { states: ["AMAZONAS"], municipalities: [{ state: "AMAZONAS", name: "APUÍ", records: 30 }], satellites: ["GOES-19"] };

type Routes = Record<string, unknown | ((url: URL, init?: RequestInit) => Response | unknown)>;

/** Simula a API: casa pelo caminho (sem /api/v1). Valores Response são devolvidos como estão. */
export function mockApi(routes: Routes) {
  const calls: string[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    calls.push(url.pathname + url.search);
    const key = url.pathname.replace("/api/v1", "");
    const hit = routes[key];
    if (hit === undefined) return new Response(JSON.stringify({ detail: "não mockado: " + key }), { status: 404 });
    const val = typeof hit === "function" ? (hit as (u: URL, i?: RequestInit) => unknown)(url, init) : hit;
    if (val instanceof Response) return val;
    return new Response(JSON.stringify(val), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  vi.stubGlobal("fetch", fn);
  return { calls, fn };
}

export const jsonError = (status: number, detail: string) => new Response(JSON.stringify({ detail }), { status });

export function renderApp(ui: ReactElement, route = "/") {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <Providers>{ui}</Providers>
    </MemoryRouter>,
  );
}
