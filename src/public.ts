// Página pública de uma rota salva (link enviado para a equipe): mapa, sequência e navegação.
// Mostra só nomes de localidades e coordenadas; não mostra clientes.
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Store } from "./data/store";
import { esc, ic } from "./ui/dom";
import { googleMapsLinks, fmtKm, fmtMin } from "./core/share";
import { decode } from "./core/polyline";

export async function renderPublicRoute(app: HTMLElement, store: Store, id: string) {
  let r: any = null;
  try { r = await store.get("routes", id); } catch { /* sem acesso */ }
  if (!r || !r.points) { app.innerHTML = `<div class="view"><img src="/img/logo.png" alt="iPlay" style="height:40px"><h2 style="margin-top:20px">Rota não encontrada</h2><p class="mu">O link pode ter sido removido.</p></div>`; return; }
  const pts = r.points as { name: string; lat: number; lon: number }[];
  const stops = pts.slice(1, r.ret ? -1 : undefined);
  app.style.display = "block"; document.body.style.overflow = "auto";
  app.innerHTML = `<div class="view">
    <div class="row"><img src="/img/logo.png" alt="iPlay" style="height:34px"><span class="g1"></span><small>${esc(String(r.date).split("-").reverse().join("/"))}</small></div>
    <h2 style="margin-top:16px"><span class="dot" style="background:${esc(r.color)};width:14px;height:14px"></span> ${esc(r.name)}</h2>
    <p class="mu">${fmtKm(r.km * 1000)} · ${fmtMin(r.travelMin)} de estrada + ${fmtMin(r.serviceMin)} de atendimento${r.estimated ? " · <b style='color:#C25700'>valores estimados</b>" : ""}</p>
    <div id="pm" style="height:52vh;border-radius:14px;overflow:hidden;margin:12px 0;border:1px solid var(--ln)"></div>
    <div class="row">${googleMapsLinks(pts, true).map((l, i, a) => `<a class="btn" href="${esc(l)}" target="_blank" rel="noopener">${ic("nav", 16)} Navegar${a.length > 1 ? ` (parte ${i + 1}/${a.length})` : ""}</a>`).join("")}</div>
    <ol class="stops" style="margin-top:14px"><li><span class="num" style="background:#1F1A6E">S</span><b>${esc(pts[0].name)}</b></li>
    ${stops.map((p, i) => `<li><span class="num" style="background:${esc(r.color)}">${i + 1}</span><span class="g1"><b>${esc(p.name)}</b> <small>· ${esc(r.stops?.[r.order?.[i]] ?? "")} O.S.</small></span><a class="ib" href="https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lon}" target="_blank" rel="noopener" title="Navegar até aqui">${ic("nav", 14)}</a></li>`).join("")}
    ${r.ret ? `<li><span class="num" style="background:#1F1A6E">S</span>Retorno</li>` : ""}</ol></div>`;
  const m = L.map("pm", { attributionControl: true });
  L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", { subdomains: "abcd", maxZoom: 20, attribution: "© OpenStreetMap © CARTO" }).addTo(m);
  let line: [number, number][] = pts.map(p => [p.lat, p.lon]);
  L.polyline(line, { color: r.color, weight: 5, dashArray: "8 8", opacity: 0.8 }).addTo(m);
  pts.forEach((p, i) => L.marker([p.lat, p.lon], { icon: L.divIcon({ className: "", iconSize: [26, 26], iconAnchor: [13, 13], html: `<b class="stop" style="background:${i === 0 || (r.ret && i === pts.length - 1) ? "#1F1A6E" : esc(r.color)}">${i === 0 || (r.ret && i === pts.length - 1) ? "S" : i}</b>` }) }).addTo(m));
  m.fitBounds(L.latLngBounds(line).pad(0.15));
  // traçado real, se já calculado no banco (os trechos ficam guardados em "legs")
  try {
    const segs: [number, number][][] = [];
    for (let i = 1; i < pts.length; i++) { const k = (r.order ? [r.start, ...r.order, ...(r.ret ? [r.start] : [])] : [])[i - 1] + "__" + (r.order ? [r.start, ...r.order, ...(r.ret ? [r.start] : [])] : [])[i]; const g = await store.get("legs", k); if (!g) { segs.length = 0; break; } segs.push(decode(g.g)); }
    if (segs.length) { m.eachLayer(l => { if (l instanceof L.Polyline) m.removeLayer(l); }); segs.forEach(s => L.polyline(s, { color: r.color, weight: 5 }).addTo(m)); }
  } catch { /* leitura pública dos trechos pode não estar liberada */ }
}
