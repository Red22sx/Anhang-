import { useMemo } from "react";
import { useTheme } from "../context/ThemeContext";

/** Lê as cores dos gráficos das variáveis CSS do tema atual (recalcula ao trocar de tema). */
export function useChartColors() {
  const { resolved } = useTheme();
  return useMemo(() => {
    const css = getComputedStyle(document.documentElement);
    const get = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
    return {
      primary: get("--chart-primary", "#1f5d3a"),
      secondary: get("--chart-secondary", "#8a6d1d"),
      grid: get("--chart-grid", "#d9d5c8"),
      text: get("--text-muted", "#55625b"),
      surface: get("--surface", "#ffffff"),
      risk: {
        baixo: get("--risk-baixo-fg", "#1d5a37"),
        moderado: get("--risk-moderado-fg", "#6b5500"),
        alto: get("--risk-alto-fg", "#8a3f00"),
        muito_alto: get("--risk-muito-alto-fg", "#8f1111"),
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolved]);
}
