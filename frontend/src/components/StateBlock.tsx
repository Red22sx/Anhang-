import type { ReactNode } from "react";
import type { ApiError } from "../services/api";

interface Props {
  kind: "loading" | "error" | "empty" | "info";
  title?: string;
  children?: ReactNode;
  onRetry?: () => void;
  compact?: boolean;
}

const GLYPH = { loading: "…", error: "⚠", empty: "∅", info: "ℹ" } as const;

export function StateBlock({ kind, title, children, onRetry, compact }: Props) {
  const role = kind === "error" ? "alert" : "status";
  return (
    <div className={`state-block state-${kind}${compact ? " compact" : ""}`} role={role} aria-live={kind === "error" ? "assertive" : "polite"}>
      <span className="state-glyph" aria-hidden="true">
        {kind === "loading" ? <span className="spinner" /> : GLYPH[kind]}
      </span>
      <div>
        {title && <strong>{title}</strong>}
        {children && <div className="state-text">{children}</div>}
        {kind === "loading" && !title && <span>Carregando…</span>}
        {onRetry && (
          <button type="button" className="btn btn-small" onClick={onRetry}>
            Tentar novamente
          </button>
        )}
      </div>
    </div>
  );
}

export function ErrorBlock({ error, onRetry, title = "Não foi possível carregar os dados" }: { error: ApiError; onRetry?: () => void; title?: string }) {
  return (
    <StateBlock kind="error" title={title} onRetry={onRetry}>
      {error.message}
    </StateBlock>
  );
}
