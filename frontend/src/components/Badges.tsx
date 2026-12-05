import { LEVEL_GLYPH, LEVEL_LABEL, RISK_GLYPH, RISK_LABEL, STATUS_LABEL } from "../utils/format";
import type { AlertLevel, AlertStatus, Freshness, RiskCategory } from "../services/types";

export function RiskBadge({ category }: { category: RiskCategory }) {
  return (
    <span className={`badge risk-${category}`}>
      <span aria-hidden="true">{RISK_GLYPH[category]}</span> {RISK_LABEL[category]}
    </span>
  );
}

export function LevelBadge({ level }: { level: AlertLevel }) {
  return (
    <span className={`badge level-${level}`}>
      <span aria-hidden="true">{LEVEL_GLYPH[level]}</span> Prioridade {LEVEL_LABEL[level].toLowerCase()}
    </span>
  );
}

export function AlertStatusBadge({ status }: { status: AlertStatus }) {
  return <span className={`badge status-${status}`}>{STATUS_LABEL[status]}</span>;
}

const FRESH: Record<Freshness, { label: string; glyph: string; cls: string }> = {
  atualizado: { label: "Dados atualizados", glyph: "✓", cls: "ok" },
  parcial: { label: "Atualização parcial", glyph: "◐", cls: "warn" },
  desatualizado: { label: "Dados desatualizados", glyph: "⏱", cls: "warn" },
  indisponivel: { label: "Fonte indisponível", glyph: "⚠", cls: "bad" },
  sem_sincronizacao: { label: "Sem sincronização", glyph: "○", cls: "neutral" },
  demonstracao: { label: "Dados de demonstração", glyph: "★", cls: "demo" },
};

export function FreshnessBadge({ freshness }: { freshness: Freshness }) {
  const f = FRESH[freshness];
  return (
    <span className={`badge fresh-${f.cls}`}>
      <span aria-hidden="true">{f.glyph}</span> {f.label}
    </span>
  );
}
