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
  via(routeKey: string, legIndex: number, via: [number, number][]): void;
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
  map.on("zoomend", () => requestAnimationFrame(declutter));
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
    if (PLAN.routes.some(r => r.start === l.id || r.units.some(u => u.loc === l.id))) continue; // a parada numerada ocupa o lugar
    const top = os.some(o => o.prio === "Alta") ? "Alta" : os.some(o => o.prio === "Média") ? "Média" : "Baixa";
    const badge = mode === "rotas" ? (stops ? `<b class="n">${stops}</b>` : "") : U.showOS && os.length ? `<b class="n" style="background:${PRIO_COLOR[top]}">${os.length}</b>` : "";
    const cls = ["pin", l.base ? "base" : "", selected.has(l.id) ? "sel" : "", focusId === l.id ? "foc" : ""].join(" ");
    const m = L.marker([l.lat, l.lon], {
      draggable: dragId === l.id, keyboard: false, riseOnHover: true, zIndexOffset: l.base ? 400 : selected.has(l.id) ? 200 : 0,
      icon: L.divIcon({ className: "", iconSize: l.base ? [22, 22] : [14, 14], iconAnchor: l.base ? [11, 11] : [7, 7],
        html: `<i class="${cls}" style="background:${l.base ? "" : r?.color || "#888"}">${badge}</i><span class="lbl" data-p="${l.base ? 3 : selected.has(l.id) || stops ? 2 : os.length ? 1 : 0}">${esc(l.name)}</span>` }),
      title: l.name,
    }).addTo(lg);
    m.on("click", e => H.click(l.id, e as L.LeafletMouseEvent));
    if (dragId === l.id) m.on("dragend", () => { const p = m.getLatLng(); H.moved(l.id, +p.lat.toFixed(6), +p.lng.toFixed(6)); });
  }
  if (!fitted && S.locs.length) { fitted = true; fitAll(); }
  declutter();
}

/** Esconde nomes de localidades que ficariam em cima de outros (aparecem ao aproximar o mapa ou passar o mouse). */
export function declutter() {
  const box = map?.getContainer(); if (!box) return;
  const els = [...box.querySelectorAll<HTMLElement>(".lbl")];
  els.forEach(e => e.classList.remove("hid"));
  const items = els.map(e => ({ e, p: +(e.dataset.p || (e.classList.contains("stoplbl") ? 4 : 0)), r: e.getBoundingClientRect() }))
    .filter(x => x.r.width).sort((a, b) => b.p - a.p);
  const placed: DOMRect[] = [];
  for (const x of items) {
    const r = x.r, hit = placed.some(q => r.left < q.right + 2 && r.right > q.left - 2 && r.top < q.bottom && r.bottom > q.top);
    if (hit) x.e.classList.add("hid"); else placed.push(r);
  }
}

export function fitAll() { if (S.locs.length) map.fitBounds(L.latLngBounds(S.locs.map(l => [l.lat, l.lon] as [number, number])).pad(0.08)); }

/** Rota em edição de trajeto (pontos de passagem). */
export let editRoute: string | null = null;
export const setEditRoute = (k: string | null) => { editRoute = k; };
const drawn = new Set<string>(); // trechos já animados

const shade = (hex: string, f: number) => { const n = parseInt(hex.slice(1), 16); const c = (x: number) => Math.max(0, Math.min(255, Math.round(x * f))); return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`; };
const nearestIdx = (g: [number, number][], p: [number, number]) => { let bi = 0, bd = Infinity; g.forEach((q, i) => { const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2; if (d < bd) { bd = d; bi = i; } }); return bi; };

export function renderRoutes(fit = false, only?: string) {
  rg.clearLayers();
  const all: [number, number][] = [];
  for (const r of PLAN.routes) {
    if (only && r.key !== only) continue;
    const editing = editRoute === r.key;
    const ids = [r.start, ...r.units.map(u => u.loc), ...(r.ret ? [r.start] : [])];
    const loading = !r.legs;
    const legs = r.legs || ids.slice(1).map((id, i) => { const a = LOC(ids[i])!, b = LOC(id)!; return { a: a.id, b: b.id, est: false, geom: [[a.lat, a.lon], [b.lat, b.lon]] as [number, number][], m: 0, s: 0, via: [] as [number, number][] }; });
    legs.forEach((lg2, li) => {
      if (!lg2.geom.length) return;
      all.push(...lg2.geom);
      if (loading) { L.polyline(lg2.geom, { color: r.color, weight: 3, opacity: 0.25, dashArray: "2 8", interactive: false }).addTo(rg); return; }
      if (lg2.est) {
        L.polyline(lg2.geom, { color: "#8a8aa3", weight: 3, opacity: 0.9, dashArray: "6 8", interactive: false }).addTo(rg)
          .bindTooltip("Trecho estimado em linha reta (sem dado da estrada)", { sticky: true });
        return;
      }
      const key = r.key + ":" + lg2.a + ">" + lg2.b + ":" + lg2.geom.length;
      const anim = !drawn.has(key); drawn.add(key);
      L.polyline(lg2.geom, { color: shade(r.color, 0.62), weight: editing ? 10 : 8, opacity: 0.95, lineCap: "round", lineJoin: "round", interactive: false, className: anim ? "rt-anim" : "" }).addTo(rg);
      const line = L.polyline(lg2.geom, { color: r.color, weight: editing ? 6 : 5, opacity: 1, lineCap: "round", lineJoin: "round", className: anim ? "rt-anim" : "", interactive: editing }).addTo(rg);
      if (anim) rg.eachLayer(x => { const el = (x as any)._path as SVGPathElement | undefined; if (el?.classList.contains("rt-anim")) el.setAttribute("pathLength", "1"); });
      if (editing) {
        line.bindTooltip("Clique na estrada por onde a equipe passa para marcar o trajeto", { sticky: true });
        line.on("click", e => { L.DomEvent.stop(e); const p: [number, number] = [+e.latlng.lat.toFixed(6), +e.latlng.lng.toFixed(6)]; const v = [...lg2.via, p].sort((x, y) => nearestIdx(lg2.geom, x) - nearestIdx(lg2.geom, y)); H.via(r.key, li, v); });
        lg2.via.forEach((p, vi) => {
          const mk = L.marker(p, { draggable: true, zIndexOffset: 1000, icon: L.divIcon({ className: "", iconSize: [18, 18], iconAnchor: [9, 9], html: `<i class="via" style="border-color:${r.color}"></i>` }) }).addTo(rg)
            .bindTooltip("Arraste para ajustar · clique para remover", { direction: "top", offset: [0, -8] });
          mk.on("dragend", () => { const q = mk.getLatLng(); const v = lg2.via.map((x, k) => (k === vi ? [+q.lat.toFixed(6), +q.lng.toFixed(6)] as [number, number] : x)); H.via(r.key, li, v); });
          mk.on("click", e => { L.DomEvent.stop(e); H.via(r.key, li, lg2.via.filter((_, k) => k !== vi)); });
        });
      } else if (lg2.via.length) {
        lg2.via.forEach(p => L.circleMarker(p, { radius: 3, color: "#fff", weight: 1.5, fillColor: r.color, fillOpacity: 1, interactive: false }).addTo(rg));
      }
    });
    const s = LOC(r.start);
    if (s) L.marker([s.lat, s.lon], { zIndexOffset: 800, icon: L.divIcon({ className: "", iconSize: [30, 30], iconAnchor: [15, 15], html: `<b class="stop home">${HOME}</b>` }) }).bindTooltip("Saída: " + esc(s.name), { direction: "top", offset: [0, -14] }).addTo(rg);
    r.units.forEach((u, i) => {
      const l = LOC(u.loc); if (!l) return;
      L.marker([l.lat, l.lon], { zIndexOffset: 900, icon: L.divIcon({ className: "", iconSize: [28, 28], iconAnchor: [14, 14], html: `<b class="stop" style="background:${r.color}">${i + 1}</b><span class="lbl stoplbl">${esc(l.name)}</span>` }) })
        .bindTooltip(`${esc(r.name)} · ${i + 1}ª parada · ${u.os} O.S.`, { direction: "top", offset: [0, -14] }).addTo(rg)
        .on("click", e => H.click(l.id, e as L.LeafletMouseEvent));
    });
  }
  map.getContainer().classList.toggle("has-plan", PLAN.routes.length > 0);
  declutter();
  if (fit && all.length) map.fitBounds(L.latLngBounds(all).pad(0.12), { animate: true, duration: 0.6 } as any);
}
const HOME = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>';

export function flyTo(id: string, z = 14) { const l = LOC(id); if (l) map.flyTo([l.lat, l.lon], Math.max(map.getZoom(), z), { duration: 0.6 }); }
export const invalidate = () => setTimeout(() => map.invalidateSize(), 220);
export { saveU };
