// Tipos espelhando as respostas da API (backend/app/api e backend/app/schemas).

export type Freshness =
  | "atualizado"
  | "parcial"
  | "desatualizado"
  | "indisponivel"
  | "sem_sincronizacao"
  | "demonstracao";

export type RiskCategory = "baixo" | "moderado" | "alto" | "muito_alto";
export type AlertLevel = "critica" | "alta" | "media";
export type AlertStatus = "aberto" | "lido" | "resolvido";

export interface RunInfo {
  id: number;
  status: "running" | "success" | "partial" | "failed";
  trigger: string;
  started_at: string;
  finished_at: string | null;
  files_ok: number;
  files_total: number;
  rows_inserted: number;
}

export interface SystemStatus {
  freshness: Freshness;
  running: boolean;
  has_data: boolean;
  last_success_at: string | null;
  last_attempt: RunInfo | null;
  last_record_observed_at: string | null;
  first_record_observed_at: string | null;
  total_records: number;
  server_time: string;
  demo_mode: boolean;
  version: string;
  monitored_states: string[];
  sync_enabled: boolean;
  sync_interval_minutes: number;
  stale_after_minutes: number;
  sources: { name: string; url: string; description: string }[];
  time_semantics: Record<string, string>;
}

export interface Regions {
  states: string[];
  municipalities: { state: string | null; name: string; records: number }[];
  satellites: string[];
}

export interface Hotspot {
  id: number;
  lat: number;
  lon: number;
  observed_at: string;
  collected_at: string;
  satellite: string | null;
  municipality: string | null;
  state: string | null;
  biome: string | null;
  days_without_rain: number | null;
  precipitation: number | null;
  fire_risk: number | null;
  frp: number | null;
  source: string;
  source_file: string | null;
}

export interface HotspotList {
  total: number;
  limit: number;
  offset: number;
  truncated: boolean;
  items: Hotspot[];
}

export interface RiskFactor {
  key: string;
  label: string;
  available: boolean;
  raw_value: number | null;
  normalized: number | null;
  weight: number;
  contribution: number;
}

export interface RiskArea {
  region: string;
  state: string | null;
  category: RiskCategory;
  score: number;
  confidence: "alta" | "media" | "baixa";
  analysed_at: string;
  centroid: { lat: number; lon: number };
  data_used: {
    focos_7d: number;
    focos_7d_anteriores: number;
    focos_24h: number;
    ultimo_foco: string;
    janela: string;
  };
  factors: RiskFactor[];
  limitations: string[];
}

export interface RiskAreas {
  analysed_at: string;
  total: number;
  items: RiskArea[];
  window: string;
  demo: boolean;
}

export interface Comparison {
  current: { start: string; end: string; total: number };
  previous: { start: string; end: string; total: number };
  comparable: boolean;
  change_pct: number | null;
  note: string | null;
}

export interface DailyPoint {
  date: string;
  count: number | null;
}

export interface MunicipalityCount {
  municipality: string;
  state: string | null;
  count: number;
  share_pct: number;
}

export interface Overview {
  period: { start: string; end: string; tz: string };
  total_hotspots: number;
  municipalities_affected: number;
  last_24h: number;
  comparison: Comparison;
  daily_series: DailyPoint[];
  top_municipalities: MunicipalityCount[];
  by_satellite: { satellite: string; count: number }[];
  risk_distribution: Record<RiskCategory, number>;
  risk_window_note: string;
  priority_areas: RiskArea[];
  demo: boolean;
}

export interface History {
  granularity: "day" | "month";
  series: { date?: string; month?: string; count: number | null; partial?: boolean }[];
  by_municipality: MunicipalityCount[];
  comparison: Comparison;
  coverage: { first_record_at: string | null; last_record_at: string | null; total_records: number };
  report: {
    generated_at: string;
    period_start: string;
    period_end: string;
    timezone: string;
    sources: string[];
    filters: { state: string | null; municipality: string | null; satellite: string | null };
    total_records: number;
    demo: boolean;
    notice: string;
  };
}

export interface AlertItem {
  id: number;
  rule: string;
  level: AlertLevel;
  region: string;
  state: string | null;
  reason: string;
  source: string;
  status: AlertStatus;
  created_at: string;
  updated_at: string;
}

export interface AlertEvent {
  id: number;
  at: string;
  action: string;
  actor: string;
  note: string | null;
}

export interface Methodology {
  version: string;
  summary: string;
  formula: string;
  factors: { key: string; label: string; weight: number }[];
  caps: Record<string, number>;
  thresholds: { moderado: number; alto: number; muito_alto: number };
  categories: Record<RiskCategory, string>;
  alert_levels: string[];
  surge_threshold_24h: number;
  limitations: string[];
}

export interface RiskConfig {
  weights: Record<string, number>;
  caps: Record<string, number>;
  thresholds: { moderado: number; alto: number; muito_alto: number };
  alert_levels: string[];
  surge_threshold_24h: number;
}

export interface SyncRunDetail {
  id: number;
  status: string;
  trigger: string;
  started_at: string;
  finished_at: string | null;
  files_total: number;
  files_ok: number;
  rows_read: number;
  rows_inserted: number;
  rows_duplicate: number;
  rows_invalid: number;
  rows_out_of_scope: number;
  error_message: string | null;
}

export interface AuditEntry {
  id: number;
  at: string;
  actor: string;
  action: string;
  detail: string | null;
}

/** Filtros enviados à API. */
export interface ApiFilters {
  days?: number;
  start?: string;
  end?: string;
  state?: string;
  municipality?: string;
  satellite?: string;
  tz: string;
}
