// Geração, ajuste e gravação das rotas (usa o motor em src/core).
import { S, Q, PLAN, savePlan, LOC, TEAM, startOf, matrix, invalidateMatrix, serviceS, TEAM_COLORS, store, openOsByLoc, type PlanRoute } from "./state";
import { makeUnits, splitTeams } from "./core/split";
import { evaluate, optimize, path } from "./core/optimize";
import { fillMatrix, legGeometry } from "./services/routing";
import { today } from "./ui/dom";
import type { Loc, SavedRoute } from "./data/types";

/** Tempo de atendimento das paradas: soma pelos tipos das O.S. abertas; se não houver O.S., tempo padrão. */
export function stopLoads(): Record<string, { os: number; serviceS: number }> {
  const byLoc = openOsByLoc(), out: Record<string, { os: number; serviceS: number }> = {};
  for (const [id, n] of Object.entries(Q.stops)) {
    if (!LOC(id) || !n) continue;
    const os = (byLoc.get(id) || []).slice(0, n);
    const sv = os.reduce((a, o) => a + serviceS(o.tipo), 0) + (n - os.length) * serviceS();
    out[id] = { os: n, serviceS: sv };
  }
  return out;
}

export interface TeamSlot { name: string; team?: string; start: string; color: string }
export function teamSlots(): TeamSlot[] {
  const chosen = Q.teams.map(id => TEAM(id)).filter(t => t && t.ativa !== false);
  if (chosen.length) return chosen.map((t, i) => ({ name: t!.nome, team: t!.id, start: startOf(t!.start)!, color: t!.color || TEAM_COLORS[i % 8] }));
  return Array.from({ length: Q.k }, (_, i) => ({ name: "Equipe " + (i + 1), start: startOf(Q.start)!, color: TEAM_COLORS[i % 8] }));
}

/** Garante a matriz real para os pontos usados; se o serviço falhar, segue com estimativa marcada. */
export async function ensureMatrixFor(ids: string[]): Promise<{ ok: boolean; err?: string }> {
  const locs = [...new Set(ids)].map(LOC).filter(Boolean) as Loc[];
  if (!matrix().missing(locs.map(l => l.id)).length) return { ok: true };
  if (store.mode === "local") return { ok: false, err: "modo local: sem serviço de rotas" };
  try { await fillMatrix(store, locs, matrix()); invalidateMatrix(); return { ok: true }; }
  catch (e) { return { ok: false, err: (e as Error).message }; }
}

export async function generate(): Promise<{ est: boolean; err?: string }> {
  const loads = stopLoads(), slots = teamSlots();
  const ids = Object.keys(loads);
  if (!ids.length) throw new Error("Selecione ao menos uma localidade");
  const r = await ensureMatrixFor([...ids, ...slots.map(s => s.start)]);
  const M = matrix(), ret = !!Q.ret;
  const k = Math.min(slots.length, ids.length);
  const res = splitTeams(M, makeUnits(loads, k), slots.slice(0, k).map(s => ({ start: s.start, ret })));
  PLAN.date = today();
  PLAN.routes = res.teams.map((t, i): PlanRoute => {
    const sl = slots[i];
    const pr: PlanRoute = { key: "r" + i + Date.now().toString(36), name: sl.name, team: sl.team, color: sl.color, start: sl.start, ret,
      units: t.units.map(u => ({ loc: u.loc, os: u.os })), m: t.m, s: t.s, serviceS: t.serviceS, est: t.est };
    if (k === 1) { const o = evaluate(M, sl.start, ids, ret); pr.mOrig = o.m; pr.sOrig = o.s; }
    return pr;
  });
  savePlan();
  return { est: PLAN.routes.some(x => x.est), err: r.err };
}

/** Recalcula distância e tempo de uma rota mantendo a ordem atual (após ajuste manual). */
export function recompute(r: PlanRoute) {
  const M = matrix(), e = evaluate(M, r.start, r.units.map(u => u.loc), r.ret);
  r.m = e.m; r.s = e.s; r.est = e.est; r.legs = undefined; r.savedId = undefined;
  const loads = stopLoads();
  r.serviceS = r.units.reduce((a, u) => a + (loads[u.loc] ? loads[u.loc].serviceS * u.os / loads[u.loc].os : u.os * serviceS()), 0);
}
/** Reotimiza só a ordem de uma rota (sem trocar paradas de equipe). */
export function reoptimize(r: PlanRoute) {
  const M = matrix(), o = optimize(M, r.start, r.units.map(u => u.loc), r.ret);
  const pool = [...r.units]; r.units = o.order.map(loc => pool.splice(pool.findIndex(u => u.loc === loc), 1)[0]);
  recompute(r);
}

/** Traçado por vias reais de cada trecho (em paralelo); trecho sem traçado fica marcado como estimado. */
export async function loadGeometry(r: PlanRoute): Promise<void> {
  const ids = path(r.start, r.units.map(u => u.loc), r.ret), M = matrix();
  const pairs = ids.slice(1).map((b, i) => [ids[i], b] as const);
  const res = await Promise.all(pairs.map(async ([ai, bi]) => {
    const a = LOC(ai), b = LOC(bi);
    if (!a || !b || a.id === b.id) return { a: ai, b: bi, est: false, geom: [] as [number, number][], m: 0, s: 0, via: [] as [number, number][] };
    const g = store.mode === "local" ? null : await legGeometry(store, a, b);
    if (g) return { a: ai, b: bi, est: false, geom: g.pts, m: g.m, s: g.s, via: g.via };
    const e = M.leg(ai, bi);
    return { a: ai, b: bi, est: e.est, geom: [[a.lat, a.lon], [b.lat, b.lon]] as [number, number][], m: e.m, s: e.s, via: [] as [number, number][] };
  }));
  r.legs = res;
  // totais com os valores do traçado (mesma base OSM; trajeto preferido incluído)
  r.m = res.reduce((x, l) => x + l.m, 0); r.s = res.reduce((x, l) => x + l.s, 0); r.est = res.some(l => l.est);
}

/** Grava as rotas do plano no banco (aparecem para todos e ganham link de compartilhamento). */
export async function savePlanToDb(): Promise<void> {
  const ops = PLAN.routes.map(r => {
    // código longo e aleatório (128 bits): o link público da rota não pode ser adivinhado
    const id = r.savedId || "r" + [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, "0")).join("");
    r.savedId = id;
    const doc: Omit<SavedRoute, "id"> & { units: { loc: string; os: number }[]; points: { id: string; name: string; lat: number; lon: number }[] } = {
      date: PLAN.date || today(), name: r.name, team: r.team || "", color: r.color, start: r.start, ret: r.ret,
      order: r.units.map(u => u.loc), stops: Object.fromEntries(r.units.map(u => [u.loc, u.os])), units: r.units,
      km: Math.round(r.m) / 1000, travelMin: Math.round(r.s / 60), serviceMin: Math.round(r.serviceS / 60), estimated: r.est,
      createdAt: Date.now(), createdBy: store.user?.email || "",
      // cópia dos nomes e coordenadas para a página pública da rota (que não lê as localidades)
      points: path(r.start, r.units.map(u => u.loc), r.ret).map(id => { const l = LOC(id)!; return { id, name: l.name, lat: l.lat, lon: l.lon }; }),
    };
    return { col: "routes" as const, id, data: doc };
  });
  await store.batch(ops);
  savePlan();
}

/** Liga as O.S. pendentes das paradas à equipe e à rota (status Planejada). Só para equipes cadastradas. */
export async function assignOs(): Promise<number> {
  const prio = { Alta: 0, "Média": 1, Baixa: 2 } as Record<string, number>;
  const ops: { col: "os"; id: string; data: Record<string, any>; merge: boolean }[] = [];
  const used = new Set<string>();
  for (const r of PLAN.routes) {
    if (!r.team) continue;
    for (const u of r.units) {
      const cand = S.os.filter(o => o.loc === u.loc && o.status === "Pendente" && !used.has(o.id)).sort((a, b) => (prio[a.prio] ?? 3) - (prio[b.prio] ?? 3)).slice(0, u.os);
      cand.forEach(o => { used.add(o.id); ops.push({ col: "os", id: o.id, data: { equipe: r.team, status: "Planejada", rota: r.savedId || "", updatedAt: Date.now(), updatedBy: store.user?.email || "" }, merge: true }); });
    }
  }
  if (ops.length) await store.batch(ops);
  return ops.length;
}
