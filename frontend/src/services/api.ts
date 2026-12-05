import type {
  AlertEvent,
  AlertItem,
  AlertStatus,
  ApiFilters,
  AuditEntry,
  History,
  HotspotList,
  Methodology,
  Overview,
  Regions,
  RiskAreas,
  RiskConfig,
  SyncRunDetail,
  SystemStatus,
  Hotspot,
} from "./types";

const BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? "/api/v1";
export const TOKEN_KEY = "anhanga.adminToken";

export type ApiErrorKind = "network" | "http" | "auth" | "validation" | "server" | "parse";

export class ApiError extends Error {
  constructor(
    message: string,
    public kind: ApiErrorKind,
    public status = 0,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type Params = Record<string, string | number | boolean | undefined | null | string[]>;

function buildQuery(params?: Params): string {
  if (!params) return "";
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    if (Array.isArray(v)) v.forEach((x) => q.append(k, x));
    else q.set(k, String(v));
  }
  const s = q.toString();
  return s ? `?${s}` : "";
}

function describeDetail(detail: unknown): string | null {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((d) => (typeof d === "object" && d && "msg" in d ? String((d as { msg: unknown }).msg) : String(d)))
      .join("; ");
  }
  return null;
}

async function toError(res: Response): Promise<ApiError> {
  let detail: string | null = null;
  try {
    detail = describeDetail((await res.json())?.detail);
  } catch {
    /* corpo não é JSON */
  }
  if (res.status === 401 || res.status === 403) {
    return new ApiError(detail ?? "Acesso não autorizado. Entre como administrador.", "auth", res.status);
  }
  if (res.status === 422) return new ApiError(detail ?? "Parâmetros inválidos.", "validation", res.status);
  if (res.status >= 500) {
    return new ApiError(detail ?? "O servidor do Anhangá encontrou um erro. Tente novamente em instantes.", "server", res.status);
  }
  return new ApiError(detail ?? `Falha na requisição (HTTP ${res.status}).`, "http", res.status);
}

interface Options {
  method?: "GET" | "POST" | "PUT" | "PATCH";
  params?: Params;
  body?: unknown;
  auth?: boolean;
  signal?: AbortSignal;
}

export async function request<T>(path: string, opts: Options = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.auth) {
    const token = sessionStorage.getItem(TOKEN_KEY);
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}${buildQuery(opts.params)}`, {
      method: opts.method ?? "GET",
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: opts.signal,
    });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new ApiError(
      "Não foi possível conectar ao servidor do Anhangá. Verifique se o backend está em execução.",
      "network",
    );
  }
  if (!res.ok) throw await toError(res);
  try {
    return (await res.json()) as T;
  } catch {
    throw new ApiError("Resposta inválida do servidor.", "parse", res.status);
  }
}

const f = (x: ApiFilters): Params => ({ ...x });

export const api = {
  status: (signal?: AbortSignal) => request<SystemStatus>("/system/status", { signal }),
  regions: (signal?: AbortSignal) => request<Regions>("/meta/regions", { signal }),
  overview: (x: ApiFilters, signal?: AbortSignal) => request<Overview>("/overview", { params: f(x), signal }),
  hotspots: (x: ApiFilters, limit = 2000, signal?: AbortSignal) =>
    request<HotspotList>("/hotspots", { params: { ...f(x), limit }, signal }),
  hotspot: (id: number) => request<Hotspot>(`/hotspots/${id}`),
  riskAreas: (x: ApiFilters, signal?: AbortSignal) => request<RiskAreas>("/risk/areas", { params: f(x), signal }),
  methodology: (signal?: AbortSignal) => request<Methodology>("/risk/methodology", { signal }),
  history: (x: ApiFilters, granularity: "day" | "month", signal?: AbortSignal) =>
    request<History>("/history", { params: { ...f(x), granularity }, signal }),
  alerts: (p: { status?: string; level?: string; region?: string }, signal?: AbortSignal) =>
    request<{ total: number; items: AlertItem[]; demo: boolean }>("/alerts", { params: p, signal }),
  alertEvents: (id: number, signal?: AbortSignal) => request<AlertEvent[]>(`/alerts/${id}/events`, { signal }),
  updateAlert: (id: number, status: AlertStatus, note?: string) =>
    request<AlertItem>(`/alerts/${id}`, { method: "PATCH", body: { status, note }, auth: true }),
  login: (username: string, password: string) =>
    request<{ token: string; expires_at: string; username: string }>("/admin/login", {
      method: "POST",
      body: { username, password },
    }),
  adminSync: () => request<{ accepted: boolean; message: string }>("/admin/sync", { method: "POST", auth: true }),
  adminSyncRuns: () => request<SyncRunDetail[]>("/admin/sync-runs", { auth: true }),
  adminRiskConfig: () => request<RiskConfig>("/admin/risk-config", { auth: true }),
  adminSaveRiskConfig: (cfg: RiskConfig) =>
    request<RiskConfig>("/admin/risk-config", { method: "PUT", body: cfg, auth: true }),
  adminAudit: () => request<AuditEntry[]>("/admin/audit", { auth: true }),
};

/** Baixa o CSV de focos com os filtros atuais. Lança ApiError em caso de falha. */
export async function downloadHotspotsCsv(filters: ApiFilters, includeMetadata: boolean): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${BASE}/hotspots/export.csv${buildQuery({ ...f(filters), include_metadata: includeMetadata })}`);
  } catch {
    throw new ApiError("Não foi possível conectar ao servidor para exportar os dados.", "network");
  }
  if (!res.ok) throw await toError(res);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `anhanga-focos-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
