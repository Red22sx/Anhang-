import type { ApiFilters } from "../services/types";

export interface FilterState {
  days: number;
  state: string;
  municipality: string;
  satellite: string;
  start: string;
  end: string;
}

export const PERIOD_OPTIONS = [1, 3, 7, 14, 30, 90];

export function initialFilters(days: number): FilterState {
  return { days, state: "", municipality: "", satellite: "", start: "", end: "" };
}

export function toApiFilters(f: FilterState, tz: string): ApiFilters {
  const useRange = Boolean(f.start || f.end);
  return {
    days: useRange ? undefined : f.days,
    start: f.start || undefined,
    end: f.end || undefined,
    state: f.state || undefined,
    municipality: f.municipality || undefined,
    satellite: f.satellite || undefined,
    tz,
  };
}

export function describePeriod(f: FilterState): string {
  if (f.start || f.end) return `${f.start || "início"} a ${f.end || "hoje"}`;
  return f.days === 1 ? "últimas 24 horas" : `últimos ${f.days} dias`;
}

/** Regiões iniciais do mapa (centros aproximados). */
export const MAP_REGIONS = {
  amazonas: { label: "Amazonas (estado inteiro)", center: [-4.5, -64.5] as [number, number], zoom: 6 },
  manaus: { label: "Região de Manaus", center: [-3.1, -60.0] as [number, number], zoom: 9 },
  sul: { label: "Sul do Amazonas", center: [-8.0, -63.0] as [number, number], zoom: 7 },
  legal: { label: "Amazônia Legal", center: [-6.0, -58.0] as [number, number], zoom: 5 },
};

export const TIMEZONES = [
  { value: "America/Manaus", label: "Manaus (UTC−4)" },
  { value: "America/Sao_Paulo", label: "Brasília (UTC−3)" },
  { value: "America/Rio_Branco", label: "Rio Branco (UTC−5)" },
  { value: "UTC", label: "UTC" },
];
