import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { AlertLevel } from "../services/types";

export const PREFS_KEY = "anhanga.prefs";

export type MapRegion = "amazonas" | "manaus" | "sul" | "legal";

export interface Preferences {
  defaultPeriodDays: number;
  map: {
    showHotspots: boolean;
    showRisk: boolean;
    region: MapRegion;
    cluster: boolean;
    darkenBasemap: boolean;
  };
  alerts: { levels: AlertLevel[]; regions: string[] };
  reports: { defaultPeriodDays: number; includeMetadata: boolean };
  general: {
    dateFormat: "br" | "iso";
    timezone: string;
    reduceMotion: boolean;
    largeText: boolean;
  };
}

export const DEFAULT_PREFERENCES: Preferences = {
  defaultPeriodDays: 7,
  map: { showHotspots: true, showRisk: true, region: "amazonas", cluster: true, darkenBasemap: true },
  alerts: { levels: ["critica", "alta", "media"], regions: [] },
  reports: { defaultPeriodDays: 30, includeMetadata: true },
  general: { dateFormat: "br", timezone: "America/Manaus", reduceMotion: false, largeText: false },
};

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? (T[K] extends unknown[] ? T[K] : DeepPartial<T[K]>) : T[K] };

function merge(base: Preferences, patch: DeepPartial<Preferences>): Preferences {
  return {
    defaultPeriodDays: patch.defaultPeriodDays ?? base.defaultPeriodDays,
    map: { ...base.map, ...patch.map },
    alerts: { ...base.alerts, ...patch.alerts } as Preferences["alerts"],
    reports: { ...base.reports, ...patch.reports },
    general: { ...base.general, ...patch.general },
  };
}

function load(): Preferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) return merge(DEFAULT_PREFERENCES, JSON.parse(raw));
  } catch {
    /* valor corrompido: usa o padrão */
  }
  return DEFAULT_PREFERENCES;
}

interface PrefsValue {
  prefs: Preferences;
  update: (patch: DeepPartial<Preferences>) => void;
  reset: () => void;
}

const PreferencesContext = createContext<PrefsValue | null>(null);

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<Preferences>(load);

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      /* ignora */
    }
    const root = document.documentElement;
    if (prefs.general.reduceMotion) root.setAttribute("data-motion", "reduce");
    else root.removeAttribute("data-motion");
    if (prefs.general.largeText) root.setAttribute("data-text", "large");
    else root.removeAttribute("data-text");
  }, [prefs]);

  const update = useCallback((patch: DeepPartial<Preferences>) => setPrefs((p) => merge(p, patch)), []);
  const reset = useCallback(() => setPrefs(DEFAULT_PREFERENCES), []);
  const value = useMemo(() => ({ prefs, update, reset }), [prefs, update, reset]);
  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PrefsValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) throw new Error("usePreferences deve ser usado dentro de PreferencesProvider");
  return ctx;
}
