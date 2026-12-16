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
  const M = buildBase(locs, rows);
  // trajetos preferidos substituem o valor calculado automaticamente
  const byId = new Map(locs.map(l => [l.id, l]));
  for (const v of vias.values()) { const a = byId.get(v.a), b = byId.get(v.b); if (a && b && v.aPos === pos(a) && v.bPos === pos(b)) M.setPair(v.a, v.b, [v.m, v.s]); }
  return M;
}
function buildBase(locs: Loc[], rows: MatrixRow[]): CostMatrix {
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

export interface LegGeo { pts: [number, number][]; m: number; s: number; via: [number, number][]; provider: string }

/** Trajeto preferido gravado pela equipe (guardado na coleção "settings", id "via:a__b", que as regras já liberam). */
export interface ViaDoc { id: string; a: string; b: string; via: [number, number][]; g: string; m: number; s: number; aPos: string; bPos: string }
export const vias = new Map<string, ViaDoc>();
export const viaKey = (a: string, b: string) => `${a}__${b}`;
const pos = (l: Loc) => `${l.lat},${l.lon}`;

/** Pede ao serviço o trajeto a → (pontos de passagem) → b. */
export async function fetchLeg(store: Store, a: Loc, b: Loc, via: [number, number][] = []): Promise<LegGeo> {
  const j = await call(store, "/api/route", { coords: [[a.lon, a.lat], ...via.map(v => [v[1], v[0]]), [b.lon, b.lat]] });
  status.last = { ok: true, provider: j.provider, at: Date.now() };
  return { pts: j.geometry.map((c: number[]) => [c[1], c[0]] as [number, number]), m: j.distance, s: j.duration, via, provider: j.provider };
}

/**
 * Traçado de um trecho a→b pelas vias: o trajeto preferido da equipe, se houver;
 * senão o guardado no banco; senão pede ao serviço e guarda. null = indisponível.
 */
export async function legGeometry(store: Store, a: Loc, b: Loc): Promise<LegGeo | null> {
  const v = vias.get(viaKey(a.id, b.id));
  if (v && v.aPos === pos(a) && v.bPos === pos(b)) return { pts: decode(v.g), m: v.m, s: v.s, via: v.via, provider: "preferido" };
  const key = viaKey(a.id, b.id);
  try {
    const cached = await store.get("legs", key);
    if (cached && cached.a === pos(a) && cached.b === pos(b)) return { pts: decode(cached.g), m: cached.m, s: cached.s, via: [], provider: cached.provider };
  } catch { /* segue para o serviço */ }
  try {
    const g = await fetchLeg(store, a, b);
    store.set("legs", key, { a: pos(a), b: pos(b), g: encode(g.pts), m: g.m, s: g.s, provider: g.provider, at: Date.now() }).catch(() => {});
    return g;
  } catch (e) {
    status.last = { ok: false, msg: String((e as Error).message || e), at: Date.now() };
    return null;
  }
}

/** Grava (ou remove, com via vazia) o trajeto preferido de a→b e também o de b→a com os pontos invertidos. */
export async function saveVia(store: Store, a: Loc, b: Loc, via: [number, number][], by: string): Promise<LegGeo | null> {
  if (!via.length) {
    await store.batch([{ col: "settings", id: "via:" + viaKey(a.id, b.id), del: true }, { col: "settings", id: "via:" + viaKey(b.id, a.id), del: true }]);
    return null;
  }
  const [ab, ba] = await Promise.all([fetchLeg(store, a, b, via), fetchLeg(store, b, a, [...via].reverse())]);
  const doc = (x: Loc, y: Loc, g: LegGeo) => ({ a: x.id, b: y.id, via: g.via.map(p => ({ lat: p[0], lon: p[1] })), g: encode(g.pts), m: Math.round(g.m), s: Math.round(g.s), aPos: pos(x), bPos: pos(y), by, at: Date.now() });
  await store.batch([{ col: "settings", id: "via:" + viaKey(a.id, b.id), data: doc(a, b, ab) }, { col: "settings", id: "via:" + viaKey(b.id, a.id), data: doc(b, a, ba) }]);
  return ab;
}

/** Converte documentos do banco (via como lista de {lat,lon}, pois o Firestore não aceita lista de listas). */
export function loadVias(docs: any[]) {
  vias.clear();
  for (const d of docs) if (String(d.id).startsWith("via:")) { const id = d.id.slice(4); vias.set(id, { ...d, id, via: (d.via || []).map((p: any) => [p.lat, p.lon]) }); }
}
