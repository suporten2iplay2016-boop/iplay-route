// Links de navegação do Google Maps (sem chave, sem custo) e textos para compartilhar.
export type Pt = { name: string; lat: number; lon: number };

const ll = (p: Pt) => `${p.lat.toFixed(6)},${p.lon.toFixed(6)}`;

/**
 * Divide a rota (saída, paradas, retorno) em links do Google Maps.
 * O Google aceita até 9 paradas intermediárias no computador e 3 no celular;
 * cada parte começa onde a anterior terminou.
 */
export function googleMapsLinks(points: Pt[], mobile: boolean): string[] {
  const max = mobile ? 3 : 9, links: string[] = [];
  if (points.length < 2) return links;
  let i = 0;
  while (i < points.length - 1) {
    const end = Math.min(points.length - 1, i + max + 1);
    const seg = points.slice(i, end + 1);
    const wp = seg.slice(1, -1).map(ll).join("|");
    links.push("https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=" + encodeURIComponent(ll(seg[0])) +
      "&destination=" + encodeURIComponent(ll(seg[seg.length - 1])) + (wp ? "&waypoints=" + encodeURIComponent(wp) : ""));
    i = end;
  }
  return links;
}

export const fmtMin = (m: number) => { m = Math.round(m); return m >= 60 ? Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0") + " min" : m + " min"; };
export const fmtKm = (m: number) => (m / 1000).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " km";
