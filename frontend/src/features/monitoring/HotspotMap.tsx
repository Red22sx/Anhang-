import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster";
import "leaflet.markercluster/dist/MarkerCluster.css";
import "leaflet.markercluster/dist/MarkerCluster.Default.css";
import { useEffect } from "react";
import { MapContainer, TileLayer, useMap } from "react-leaflet";
import type { Hotspot, RiskArea } from "../../services/types";
import { formatDateTime, RISK_LABEL, titleCase, validCoord } from "../../utils/format";
import type { Preferences } from "../../context/PreferencesContext";

export const RECENCY = [
  { key: "6h", label: "Últimas 6 horas", color: "#b3141a", radius: 7, maxHours: 6 },
  { key: "24h", label: "6 a 24 horas", color: "#e8590c", radius: 6, maxHours: 24 },
  { key: "72h", label: "1 a 3 dias", color: "#f2b705", radius: 5, maxHours: 72 },
  { key: "old", label: "Mais de 3 dias", color: "#7a7a7a", radius: 4, maxHours: Infinity },
];

function recencyOf(iso: string, now: number) {
  const hours = (now - new Date(iso).getTime()) / 3_600_000;
  return RECENCY.find((r) => hours <= r.maxHours) ?? RECENCY[RECENCY.length - 1];
}

const RISK_STROKE: Record<string, { color: string; dash?: string }> = {
  baixo: { color: "#2e7d4f", dash: "2 6" },
  moderado: { color: "#9a7400", dash: "6 4" },
  alto: { color: "#d9480f", dash: "10 3" },
  muito_alto: { color: "#c1121f" },
};

function textTooltip(text: string): HTMLElement {
  const el = document.createElement("span");
  el.textContent = text; // textContent: nomes vindos da fonte nunca são interpretados como HTML
  return el;
}

function HotspotLayer({ points, cluster, onSelect }: { points: Hotspot[]; cluster: boolean; onSelect?: (h: Hotspot) => void }) {
  const map = useMap();
  useEffect(() => {
    const now = Date.now();
    const group: L.LayerGroup = cluster ? L.markerClusterGroup({ chunkedLoading: true, maxClusterRadius: 45 }) : L.layerGroup();
    for (const p of points) {
      if (!validCoord(p.lat, p.lon)) continue; // registros sem localização válida não vão ao mapa
      const r = recencyOf(p.observed_at, now);
      const marker = L.circleMarker([p.lat, p.lon], {
        radius: r.radius,
        color: "#1b1b1b",
        weight: 1,
        fillColor: r.color,
        fillOpacity: 0.85,
      });
      marker.bindTooltip(textTooltip(`${titleCase(p.municipality)} · ${r.label.toLowerCase()}`));
      marker.on("click", () => onSelect?.(p));
      group.addLayer(marker);
    }
    group.addTo(map);
    return () => {
      map.removeLayer(group);
    };
  }, [map, points, cluster, onSelect]);
  return null;
}

function RiskLayer({ areas, onSelect }: { areas: RiskArea[]; onSelect?: (a: RiskArea) => void }) {
  const map = useMap();
  useEffect(() => {
    const group = L.layerGroup();
    for (const a of areas) {
      if (!validCoord(a.centroid.lat, a.centroid.lon)) continue;
      const s = RISK_STROKE[a.category];
      const radius = Math.min(34, Math.max(12, Math.sqrt(a.data_used.focos_7d) * 4));
      const c = L.circleMarker([a.centroid.lat, a.centroid.lon], {
        radius,
        color: s.color,
        weight: 3,
        dashArray: s.dash,
        fillColor: s.color,
        fillOpacity: 0.12,
      });
      c.bindTooltip(textTooltip(`${titleCase(a.region)} — risco ${RISK_LABEL[a.category].toLowerCase()}`));
      c.on("click", () => onSelect?.(a));
      group.addLayer(c);
    }
    group.addTo(map);
    return () => {
      map.removeLayer(group);
    };
  }, [map, areas, onSelect]);
  return null;
}

function Recenter({ center, zoom }: { center: [number, number]; zoom: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView(center, zoom);
  }, [map, center, zoom]);
  return null;
}

export interface HotspotMapProps {
  points: Hotspot[];
  areas?: RiskArea[];
  showHotspots: boolean;
  showRisk: boolean;
  cluster: boolean;
  center: [number, number];
  zoom: number;
  darkenBasemap: boolean;
  theme: "light" | "dark";
  height?: number;
  interactive?: boolean;
  onSelectHotspot?: (h: Hotspot) => void;
  onSelectArea?: (a: RiskArea) => void;
}

export default function HotspotMap(props: HotspotMapProps) {
  const { points, areas = [], showHotspots, showRisk, cluster, center, zoom, darkenBasemap, theme, height = 480, interactive = true } = props;
  const dark = darkenBasemap && theme === "dark";
  return (
    <div className={`map-wrap${dark ? " map-dark" : ""}`} style={{ height }}>
      <MapContainer
        center={center}
        zoom={zoom}
        preferCanvas
        scrollWheelZoom={interactive}
        dragging={interactive}
        zoomControl={interactive}
        style={{ height: "100%", width: "100%" }}
        aria-label="Mapa de focos de calor"
      >
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={18}
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">Colaboradores do OpenStreetMap</a>'
        />
        <Recenter center={center} zoom={zoom} />
        {showRisk && <RiskLayer areas={areas} onSelect={props.onSelectArea} />}
        {showHotspots && <HotspotLayer points={points} cluster={cluster} onSelect={props.onSelectHotspot} />}
      </MapContainer>
    </div>
  );
}

export function MapLegend({ risk }: { risk: boolean }) {
  return (
    <div className="map-legend" aria-label="Legenda do mapa">
      <strong>Focos por recência</strong>
      <ul>
        {RECENCY.map((r) => (
          <li key={r.key}>
            <span className="legend-dot" style={{ background: r.color, width: r.radius * 2 + 4, height: r.radius * 2 + 4 }} aria-hidden="true" />
            {r.label}
          </li>
        ))}
      </ul>
      {risk && (
        <>
          <strong>Áreas de risco (centro dos focos do município)</strong>
          <ul>
            {Object.entries(RISK_STROKE).map(([k, s]) => (
              <li key={k}>
                <svg width="34" height="10" aria-hidden="true">
                  <line x1="2" y1="5" x2="32" y2="5" stroke={s.color} strokeWidth="3" strokeDasharray={s.dash} />
                </svg>
                {RISK_LABEL[k as keyof typeof RISK_LABEL]}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export function HotspotDetails({ h, general }: { h: Hotspot; general: Preferences["general"] }) {
  const rows: [string, string][] = [
    ["Município", titleCase(h.municipality)],
    ["Estado", titleCase(h.state)],
    ["Coordenadas", `${h.lat.toFixed(4)}, ${h.lon.toFixed(4)}`],
    ["Registrado na fonte", formatDateTime(h.observed_at, general)],
    ["Coletado pelo Anhangá", formatDateTime(h.collected_at, general)],
    ["Satélite", h.satellite ?? "não informado"],
    ["Bioma", h.biome ?? "não informado"],
    ["FRP (potência radiativa)", h.frp != null ? `${h.frp} MW` : "não informado"],
    ["Risco de fogo (INPE)", h.fire_risk != null ? String(h.fire_risk) : "não informado"],
    ["Dias sem chuva", h.days_without_rain != null ? String(h.days_without_rain) : "não informado"],
    ["Precipitação", h.precipitation != null ? `${h.precipitation} mm` : "não informado"],
    ["Fonte", h.source],
    ["Arquivo de origem", h.source_file ?? "—"],
  ];
  return (
    <dl className="details-list">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
