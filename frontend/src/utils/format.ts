import type { Preferences } from "../context/PreferencesContext";
import type { AlertLevel, AlertStatus, RiskCategory } from "../services/types";

const SMALL_WORDS = new Set(["de", "da", "do", "das", "dos", "e"]);

/** "SÃO GABRIEL DA CACHOEIRA" -> "São Gabriel da Cachoeira" (a fonte envia tudo em maiúsculas). */
export function titleCase(name: string | null | undefined): string {
  if (!name) return "—";
  return name
    .toLocaleLowerCase("pt-BR")
    .split(" ")
    .map((w, i) => (i > 0 && SMALL_WORDS.has(w) ? w : w.charAt(0).toLocaleUpperCase("pt-BR") + w.slice(1)))
    .join(" ");
}

export const nf = new Intl.NumberFormat("pt-BR");
export const formatNumber = (n: number | null | undefined) => (n == null ? "—" : nf.format(n));

export function formatDateTime(
  iso: string | null | undefined,
  general: Pick<Preferences["general"], "dateFormat" | "timezone">,
): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: general.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const hh = g("hour") === "24" ? "00" : g("hour");
  return general.dateFormat === "iso"
    ? `${g("year")}-${g("month")}-${g("day")} ${hh}:${g("minute")}`
    : `${g("day")}/${g("month")}/${g("year")} ${hh}:${g("minute")}`;
}

export function formatDate(isoDate: string, general: Pick<Preferences["general"], "dateFormat">): string {
  const [y, m, d] = isoDate.split("-");
  return general.dateFormat === "iso" ? isoDate : `${d}/${m}/${y}`;
}

export function formatMonth(key: string): string {
  const [y, m] = key.split("-");
  const names = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  return `${names[Number(m) - 1]}/${y}`;
}

export function timeAgo(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "nunca";
  const diff = Math.max(0, now - new Date(iso).getTime());
  const min = Math.floor(diff / 60_000);
  if (min < 1) return "agora há pouco";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `há ${h} h`;
  return `há ${Math.floor(h / 24)} dias`;
}

export const RISK_LABEL: Record<RiskCategory, string> = {
  baixo: "Baixo",
  moderado: "Moderado",
  alto: "Alto",
  muito_alto: "Muito alto",
};
/** Símbolos distintos: o nível nunca depende só da cor. */
export const RISK_GLYPH: Record<RiskCategory, string> = { baixo: "▽", moderado: "◇", alto: "△", muito_alto: "▲" };

export const LEVEL_LABEL: Record<AlertLevel, string> = { critica: "Crítica", alta: "Alta", media: "Média" };
export const LEVEL_GLYPH: Record<AlertLevel, string> = { critica: "▲", alta: "△", media: "◇" };
export const STATUS_LABEL: Record<AlertStatus, string> = { aberto: "Aberto", lido: "Lido", resolvido: "Resolvido" };
export const ACTION_LABEL: Record<string, string> = {
  criado: "Alerta criado",
  marcado_como_lido: "Marcado como lido",
  marcado_como_resolvido: "Marcado como resolvido",
  reaberto: "Reaberto",
};
export const FACTOR_UNIT: Record<string, string> = {
  volume: "focos",
  concentracao_24h: "focos",
  tendencia: "%",
  risco_fogo_inpe: "(0–1)",
  dias_sem_chuva: "dias",
};

export function validCoord(lat: number, lon: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
}
