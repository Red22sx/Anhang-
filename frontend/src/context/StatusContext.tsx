import { createContext, useContext, useEffect, type ReactNode } from "react";
import { useAsync, type AsyncState } from "../hooks/useAsync";
import { api } from "../services/api";
import type { SystemStatus } from "../services/types";

const StatusContext = createContext<AsyncState<SystemStatus> | null>(null);
const POLL_MS = 60_000;

export function StatusProvider({ children }: { children: ReactNode }) {
  const state = useAsync((signal) => api.status(signal), []);
  const { reload } = state;

  useEffect(() => {
    const id = window.setInterval(reload, POLL_MS);
    return () => window.clearInterval(id);
  }, [reload]);

  return <StatusContext.Provider value={state}>{children}</StatusContext.Provider>;
}

export function useSystemStatus(): AsyncState<SystemStatus> {
  const ctx = useContext(StatusContext);
  if (!ctx) throw new Error("useSystemStatus deve ser usado dentro de StatusProvider");
  return ctx;
}
