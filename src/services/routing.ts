// Cliente da função de rotas (/api/table e /api/route) com a matriz e o traçado guardados no banco.
import type { Store } from "../data/store";
import type { Loc, MatrixRow } from "../data/types";
import { CostMatrix } from "../core/matrix";
import { encode, decode } from "../core/polyline";

export type RoutingStatus = { ok: boolean; provider?: string; msg?: string; at: number };
export const status: { last: RoutingStatus | null } = { last: null };

async function call(store: Store, path: string, body: unknown): Promise<any> {
  const tok = await store.token();
  const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json", ...(tok ? { Authorization: "Bearer " + tok } : {}) }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error || "HTTP " + r.status) + (j.detail ? " — " + j.detail.join(" | ") : ""));
  return j;
}

const GROUP = 29; // 58 pontos por chamada = 3.364 pares, dentro do limite do OpenRouteService (3.500)

/** Uma linha da matriz é válida se a origem não mudou de lugar desde o cálculo. */
export function rowValid(row: MatrixRow | undefined, l: Loc) { return !!row && row.lat === l.lat && row.lon === l.lon; }

/** Monta a matriz em memória a partir das linhas gravadas, ignorando trechos para destinos que mudaram de lugar. */
export function buildMatrix(locs: Loc[], rows: MatrixRow[]): CostMatrix {
  const byId = new Map(locs.map(l => [l.id, l]));
  const M = new CostMatrix(id => { const l = byId.get(id); return l ? [l.lat, l.lon] : undefined; });
  for (const r of rows) {
    const l = byId.get(r.id);
    if (!l || !rowValid(r, l)) continue;
    const to: Record<string, [number, number]> = {};
    for (const [d, v] of Object.entries(r.to || {})) {
      const dl = byId.get(d);
      // v = [metros, segundos, lat destino, lon destino]
      if (dl && v && (v as any)[2] === dl.lat && (v as any)[3] === dl.lon) to[d] = [v[0], v[1]];
    }
    M.setRow(r.id, to);
  }
  return M;
}

/**
 * Calcula pelo serviço de rotas os pares que faltam entre as localidades e grava no banco.
 * Retorna quantos pares foram calculados. Erros do serviço sobem para a interface.
 */
export async function fillMatrix(store: Store, locs: Loc[], M: CostMatrix, onProgress?: (done: number, total: number) => void): Promise<number> {
  const ids = locs.map(l => l.id), byId = new Map(locs.map(l => [l.id, l]));
  const missing = new Set(M.missing(ids));
  if (!missing.size) return 0;
  const groups: string[][] = [];
  for (let i = 0; i < ids.length; i += GROUP) groups.push(ids.slice(i, i + GROUP));
  const jobs: string[][] = [];
  for (let i = 0; i < groups.length; i++) for (let j = i; j < groups.length; j++) {
    const u = i === j ? groups[i] : [...groups[i], ...groups[j]];
    if (u.some(a => missing.has(a) && u.some(b => !M.hasReal(a, b)))) jobs.push(u);
  }
  let n = 0, done = 0;
  for (const u of jobs) {
    const j = await call(store, "/api/table", { coords: u.map(id => [byId.get(id)!.lon, byId.get(id)!.lat]) });
    status.last = { ok: true, provider: j.provider, at: Date.now() };
    const ops = u.map((a, ia) => {
      const la = byId.get(a)!;
      const data: Record<string, any> = { lat: la.lat, lon: la.lon, provider: j.provider, at: Date.now() };
      u.forEach((b, ib) => {
        if (a === b) return;
        const m = j.distances?.[ia]?.[ib], s = j.durations?.[ia]?.[ib];
        if (m == null || s == null) return;
        const lb = byId.get(b)!;
        data["to." + b] = [Math.round(m), Math.round(s), lb.lat, lb.lon]; n++;
      });
      return { col: "matrix" as const, id: a, data, merge: true };
    });
    // linha inválida (localidade movida) é recriada do zero
    for (const o of ops) { const l = byId.get(o.id)!; const cur = await store.get("matrix", o.id); if (cur && !rowValid(cur as MatrixRow, l)) await store.del("matrix", o.id); }
    await store.batch(ops);
    onProgress?.(++done, jobs.length);
  }
  return n;
}

/** Traçado de um trecho a→b: do banco, ou do serviço; null se indisponível. */
export async function legGeometry(store: Store, a: Loc, b: Loc): Promise<[number, number][] | null> {
  const key = `${a.id}__${b.id}`;
  const cached = await store.get("legs", key);
  if (cached && cached.a === `${a.lat},${a.lon}` && cached.b === `${b.lat},${b.lon}`) return decode(cached.g);
  try {
    const j = await call(store, "/api/route", { coords: [[a.lon, a.lat], [b.lon, b.lat]] });
    status.last = { ok: true, provider: j.provider, at: Date.now() };
    const pts: [number, number][] = j.geometry.map((c: number[]) => [c[1], c[0]]);
    await store.set("legs", key, { a: `${a.lat},${a.lon}`, b: `${b.lat},${b.lon}`, g: encode(pts), m: j.distance, s: j.duration, provider: j.provider, at: Date.now() });
    return pts;
  } catch (e) {
    status.last = { ok: false, msg: String((e as Error).message || e), at: Date.now() };
    return null;
  }
}
