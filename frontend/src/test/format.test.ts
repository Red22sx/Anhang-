import { formatDateTime, formatDate, formatMonth, timeAgo, titleCase, validCoord } from "../utils/format";
import { initialFilters, toApiFilters, describePeriod } from "../utils/filters";

describe("formatação", () => {
  it("titleCase mantém preposições em minúsculas", () => {
    expect(titleCase("SÃO GABRIEL DA CACHOEIRA")).toBe("São Gabriel da Cachoeira");
    expect(titleCase(null)).toBe("—");
  });
  it("data/hora respeita fuso e formato", () => {
    const iso = "2026-10-20T15:30:00Z";
    expect(formatDateTime(iso, { dateFormat: "br", timezone: "America/Manaus" })).toBe("20/10/2026 11:30");
    expect(formatDateTime(iso, { dateFormat: "iso", timezone: "UTC" })).toBe("2026-10-20 15:30");
    expect(formatDateTime(null, { dateFormat: "br", timezone: "UTC" })).toBe("—");
    expect(formatDateTime("lixo", { dateFormat: "br", timezone: "UTC" })).toBe("—");
  });
  it("meia-noite não vira 24:00", () => {
    expect(formatDateTime("2026-10-20T04:00:00Z", { dateFormat: "br", timezone: "America/Manaus" })).toBe("20/10/2026 00:00");
  });
  it("formata dia, mês e tempo relativo", () => {
    expect(formatDate("2026-10-05", { dateFormat: "br" })).toBe("05/10/2026");
    expect(formatMonth("2026-03")).toBe("mar/2026");
    const now = Date.parse("2026-10-20T12:00:00Z");
    expect(timeAgo("2026-10-20T11:30:00Z", now)).toBe("há 30 min");
    expect(timeAgo("2026-10-20T06:00:00Z", now)).toBe("há 6 h");
    expect(timeAgo(null)).toBe("nunca");
  });
  it("valida coordenadas", () => {
    expect(validCoord(-3, -60)).toBe(true);
    expect(validCoord(95, 0)).toBe(false);
    expect(validCoord(NaN, 0)).toBe(false);
  });
  it("filtros: intervalo personalizado tem precedência sobre dias", () => {
    const f = { ...initialFilters(7), start: "2026-10-01", state: "AMAZONAS" };
    expect(toApiFilters(f, "UTC")).toMatchObject({ days: undefined, start: "2026-10-01", state: "AMAZONAS", tz: "UTC" });
    expect(toApiFilters(initialFilters(14), "UTC").days).toBe(14);
    expect(describePeriod(initialFilters(1))).toBe("últimas 24 horas");
  });
});
