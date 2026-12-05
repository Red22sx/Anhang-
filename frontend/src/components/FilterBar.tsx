import { useId, useMemo } from "react";
import type { Regions } from "../services/types";
import { PERIOD_OPTIONS, type FilterState } from "../utils/filters";
import { titleCase } from "../utils/format";

interface Props {
  value: FilterState;
  onChange: (next: FilterState) => void;
  regions: Regions | null;
  showSatellite?: boolean;
  allowCustomRange?: boolean;
}

export function FilterBar({ value, onChange, regions, showSatellite, allowCustomRange }: Props) {
  const uid = useId();
  const munis = useMemo(
    () => (regions?.municipalities ?? []).filter((m) => !value.state || m.state === value.state),
    [regions, value.state],
  );
  const set = (patch: Partial<FilterState>) => onChange({ ...value, ...patch });
  const customActive = Boolean(value.start || value.end);

  return (
    <form className="filter-bar" onSubmit={(e) => e.preventDefault()} aria-label="Filtros">
      <div className="field">
        <label htmlFor={`${uid}-period`}>Período</label>
        <select
          id={`${uid}-period`}
          value={customActive ? "custom" : String(value.days)}
          onChange={(e) =>
            e.target.value === "custom" ? set({ start: value.start || new Date().toISOString().slice(0, 10) }) : set({ days: Number(e.target.value), start: "", end: "" })
          }
        >
          {PERIOD_OPTIONS.map((d) => (
            <option key={d} value={d}>
              {d === 1 ? "Últimas 24 horas" : `Últimos ${d} dias`}
            </option>
          ))}
          {allowCustomRange && <option value="custom">Intervalo personalizado…</option>}
        </select>
      </div>

      {allowCustomRange && customActive && (
        <>
          <div className="field">
            <label htmlFor={`${uid}-start`}>De</label>
            <input id={`${uid}-start`} type="date" value={value.start} max={value.end || undefined} onChange={(e) => set({ start: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor={`${uid}-end`}>Até</label>
            <input id={`${uid}-end`} type="date" value={value.end} min={value.start || undefined} onChange={(e) => set({ end: e.target.value })} />
          </div>
        </>
      )}

      <div className="field">
        <label htmlFor={`${uid}-state`}>Estado</label>
        <select id={`${uid}-state`} value={value.state} onChange={(e) => set({ state: e.target.value, municipality: "" })}>
          <option value="">Todos</option>
          {(regions?.states ?? []).map((s) => (
            <option key={s} value={s}>
              {titleCase(s)}
            </option>
          ))}
        </select>
      </div>

      <div className="field">
        <label htmlFor={`${uid}-muni`}>Município</label>
        <select id={`${uid}-muni`} value={value.municipality} onChange={(e) => set({ municipality: e.target.value })}>
          <option value="">Todos</option>
          {munis.map((m) => (
            <option key={`${m.state}-${m.name}`} value={m.name}>
              {titleCase(m.name)}
            </option>
          ))}
        </select>
      </div>

      {showSatellite && (
        <div className="field">
          <label htmlFor={`${uid}-sat`}>Satélite</label>
          <select id={`${uid}-sat`} value={value.satellite} onChange={(e) => set({ satellite: e.target.value })}>
            <option value="">Todos</option>
            {(regions?.satellites ?? []).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      )}

      {(value.state || value.municipality || value.satellite || customActive) && (
        <button type="button" className="btn btn-ghost" onClick={() => onChange({ ...value, state: "", municipality: "", satellite: "", start: "", end: "" })}>
          Limpar filtros
        </button>
      )}
    </form>
  );
}
