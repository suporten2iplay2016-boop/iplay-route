export type LatLon = [number, number];

/** Distância em metros pela fórmula de haversine (mesma do arquivo legado). */
export function haversine(a: LatLon, b: LatLon): number {
  const r = Math.PI / 180;
  const x = Math.sin(((b[0] - a[0]) * r) / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(((b[1] - a[1]) * r) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(x));
}

/** Fator e velocidade da estimativa legada (linha reta × 1,3 a 45 km/h). Usada só quando não há trecho real. */
export const EST_FACTOR = 1.3;
export const EST_SPEED_MS = 12.5;

/** Converte texto de coordenada aceitando "lat, lon", vírgula decimal e ponto e vírgula (regra legada). */
export function parseLatLon(a: string, o?: string): LatLon | null {
  const m = String(a).replace(/,(\d)/g, ".$1").match(/^\s*(-?\d+\.?\d*)\s*[,;\s]\s*(-?\d+\.?\d*)\s*$/);
  let la: number, lo: number;
  if (m) { la = +m[1]; lo = +m[2]; }
  else { la = +String(a).replace(",", "."); lo = +String(o ?? "").replace(",", "."); }
  return la && lo && Math.abs(la) <= 90 && Math.abs(lo) <= 180 ? [la, lo] : null;
}

/** Normaliza texto para busca: sem acento, minúsculo (regra legada). */
export const norm = (s: string) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Id de localidade a partir do nome (regra legada "s_" + nome normalizado). */
export const locIdFromName = (n: string) => "s_" + norm(n).replace(/\W+/g, "_");
