// Mapa: fundos, localidades, O.S., rotas, seleção por laço e cadastro pelo clique direito.
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { S, U, Q, PLAN, saveU, regionsOf, openOsByLoc, LOC } from "../state";
import { esc } from "./dom";
import { esriKey } from "../config";

export let map: L.Map;
const lg = L.layerGroup(), rg = L.layerGroup();
let fitted = false;

const CARTO = (s: string) => L.tileLayer(`https://{s}.basemaps.cartocdn.com/rastertiles/${s}/{z}/{x}/{y}{r}.png`, { subdomains: "abcd", maxZoom: 20 });
const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/";
const layers = {
  ruas: CARTO("voyager"),
  escuro: L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", { subdomains: "abcd", maxZoom: 20 }),
  sat: esriKey
    ? L.tileLayer("https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=" + encodeURIComponent(esriKey), { maxZoom: 19, maxNativeZoom: 18 })
    : L.tileLayer(ESRI + "World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, maxNativeZoom: 18 }),
  satLabels: L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}{r}.png", { subdomains: "abcd", maxZoom: 20, pane: "overlayPane" }),
};
let tileErr = 0;

export interface MapHooks {
  click(id: string, ev: L.LeafletMouseEvent): void;
  lasso(ids: string[]): void;
  newAt(lat: number, lon: number): void;
  moved(id: string, lat: number, lon: number): void;
  warn(msg: string | null): void;
}
let H: MapHooks;
export let focusId: string | null = null, dragId: string | null = null;
export const setFocus = (id: string | null) => { focusId = id; };
export const setDrag = (id: string | null) => { dragId = id; };

export function isDark() {
  const t = document.documentElement.dataset.theme;
  return t === "dark" || (!t && matchMedia("(prefers-color-scheme: dark)").matches);
}

export function initMap(el: HTMLElement, hooks: MapHooks) {
  H = hooks;
  map = L.map(el, { zoomControl: false, attributionControl: false, boxZoom: false }).setView([-3.75, -39.82], 11);
  lg.addTo(map); rg.addTo(map);
  Object.values(layers).forEach(t => t.on("tileerror", () => { if (++tileErr === 6) H.warn("Alguns blocos do mapa não carregaram. Verifique a internet ou troque o tipo de mapa."); }));
  applyBase();
  map.on("contextmenu", e => H.newAt(+e.latlng.lat.toFixed(6), +e.latlng.lng.toFixed(6)));
  // laço: Shift + arrastar
  let box: HTMLDivElement | null = null, p0: L.Point | null = null;
  map.on("mousedown", (e: L.LeafletMouseEvent) => {
    if (!e.originalEvent.shiftKey) return;
    map.dragging.disable(); p0 = e.containerPoint;
    box = document.createElement("div"); box.className = "lasso"; el.parentElement!.append(box);
  });
  map.on("mousemove", (e: L.LeafletMouseEvent) => {
    if (!box || !p0) return;
    const a = p0, b = e.containerPoint;
    Object.assign(box.style, { left: Math.min(a.x, b.x) + "px", top: Math.min(a.y, b.y) + "px", width: Math.abs(a.x - b.x) + "px", height: Math.abs(a.y - b.y) + "px" });
  });
  map.on("mouseup", (e: L.LeafletMouseEvent) => {
    if (!box || !p0) return;
    const bounds = L.latLngBounds(map.containerPointToLatLng(p0), map.containerPointToLatLng(e.containerPoint));
    box.remove(); box = null; p0 = null; map.dragging.enable();
    const reg = regionsOf();
    H.lasso(S.locs.filter(l => !l.base && bounds.contains([l.lat, l.lon]) && !U.hiddenRegions.includes(reg.get(l.id)?.id || "")).map(l => l.id));
  });
}

export function applyBase() {
  Object.values(layers).forEach(t => map.removeLayer(t));
  if (U.map === "sat") { layers.sat.addTo(map); layers.satLabels.addTo(map); }
  else (isDark() ? layers.escuro : layers.ruas).addTo(map);
  map.getContainer().classList.toggle("map-dark", U.map === "sat" || isDark());
  tileErr = 0; H?.warn(null);
}

const PRIO_COLOR: Record<string, string> = { Alta: "#FF6B00", "Média": "#F5B800", Baixa: "#0FA3B1" };

export function renderMarkers(mode: "rotas" | "locs" | "other", selected: Set<string>) {
  lg.clearLayers();
  if (!U.showLocs) return;
  const reg = regionsOf(), osBy = openOsByLoc();
  for (const l of S.locs) {
    const r = reg.get(l.id);
    if (!l.base && r && U.hiddenRegions.includes(r.id)) continue;
    const stops = Q.stops[l.id] || 0, os = osBy.get(l.id) || [];
    const top = os.some(o => o.prio === "Alta") ? "Alta" : os.some(o => o.prio === "Média") ? "Média" : "Baixa";
    const badge = mode === "rotas" ? (stops ? `<b class="n">${stops}</b>` : "") : U.showOS && os.length ? `<b class="n" style="background:${PRIO_COLOR[top]}">${os.length}</b>` : "";
    const cls = ["pin", l.base ? "base" : "", selected.has(l.id) ? "sel" : "", focusId === l.id ? "foc" : ""].join(" ");
    const m = L.marker([l.lat, l.lon], {
      draggable: dragId === l.id, keyboard: false, riseOnHover: true, zIndexOffset: l.base ? 400 : selected.has(l.id) ? 200 : 0,
      icon: L.divIcon({ className: "", iconSize: l.base ? [22, 22] : [14, 14], iconAnchor: l.base ? [11, 11] : [7, 7],
        html: `<i class="${cls}" style="background:${l.base ? "" : r?.color || "#888"}">${badge}</i><span class="lbl">${esc(l.name)}</span>` }),
      title: l.name,
    }).addTo(lg);
    m.on("click", e => H.click(l.id, e as L.LeafletMouseEvent));
    if (dragId === l.id) m.on("dragend", () => { const p = m.getLatLng(); H.moved(l.id, +p.lat.toFixed(6), +p.lng.toFixed(6)); });
  }
  if (!fitted && S.locs.length) { fitted = true; fitAll(); }
}

export function fitAll() { if (S.locs.length) map.fitBounds(L.latLngBounds(S.locs.map(l => [l.lat, l.lon] as [number, number])).pad(0.08)); }

export function renderRoutes(fit = false, only?: string) {
  rg.clearLayers();
  const all: [number, number][] = [];
  for (const r of PLAN.routes) {
    if (only && r.key !== only) continue;
    const ids = [r.start, ...r.units.map(u => u.loc), ...(r.ret ? [r.start] : [])];
    const legs = r.legs || ids.slice(1).map((id, i) => { const a = LOC(ids[i])!, b = LOC(id)!; return { est: true, geom: [[a.lat, a.lon], [b.lat, b.lon]] as [number, number][], pending: true }; });
    legs.forEach((lg2: any) => {
      if (!lg2.geom.length) return;
      L.polyline(lg2.geom, { color: "#fff", weight: 8, opacity: 0.85 }).addTo(rg);
      L.polyline(lg2.geom, { color: r.color, weight: 5, opacity: lg2.pending ? 0.45 : 0.95, dashArray: lg2.est ? "8 9" : undefined }).addTo(rg);
      all.push(...lg2.geom);
    });
    const s = LOC(r.start);
    if (s) L.marker([s.lat, s.lon], { zIndexOffset: 800, icon: L.divIcon({ className: "", iconSize: [26, 26], iconAnchor: [13, 13], html: `<b class="stop" style="background:#1F1A6E">S</b>` }) }).addTo(rg);
    r.units.forEach((u, i) => {
      const l = LOC(u.loc); if (!l) return;
      L.marker([l.lat, l.lon], { zIndexOffset: 900, icon: L.divIcon({ className: "", iconSize: [26, 26], iconAnchor: [13, 13], html: `<b class="stop" style="background:${r.color}" title="${esc(r.name)}: ${i + 1}ª parada">${i + 1}</b>` }) })
        .bindTooltip(`${esc(r.name)} · ${i + 1}ª parada · ${esc(l.name)} · ${u.os} O.S.`, { direction: "top", offset: [0, -12] }).addTo(rg);
    });
  }
  if (fit && all.length) map.fitBounds(L.latLngBounds(all).pad(0.12));
}

export function flyTo(id: string, z = 14) { const l = LOC(id); if (l) map.flyTo([l.lat, l.lon], Math.max(map.getZoom(), z), { duration: 0.6 }); }
export const invalidate = () => setTimeout(() => map.invalidateSize(), 220);
export { saveU };
