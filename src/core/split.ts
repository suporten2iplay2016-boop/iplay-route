import type { CostMatrix } from "./matrix";
import { optimize, type RouteEval } from "./optimize";

/** Uma unidade de visita: a localidade inteira ou uma parte das O.S. dela. */
export interface Unit { key: string; loc: string; os: number; serviceS: number }

export interface TeamIn { start: string; ret: boolean }
export interface TeamPlan extends RouteEval { units: Unit[]; serviceS: number; totalS: number; os: number }
export interface SplitResult { teams: TeamPlan[]; makespanS: number; totalS: number }

/** Separa a carga de uma localidade em partes quando ela sozinha passa da jornada média. */
export function makeUnits(stops: Record<string, { os: number; serviceS: number }>, k: number): Unit[] {
  const totalService = Object.values(stops).reduce((a, s) => a + s.serviceS, 0);
  const cap = k > 1 ? totalService / k : Infinity;
  const units: Unit[] = [];
  for (const [loc, s] of Object.entries(stops)) {
    const parts = Math.max(1, Math.min(s.os, Math.ceil(s.serviceS / cap - 1e-9)));
    if (parts === 1) { units.push({ key: loc, loc, os: s.os, serviceS: s.serviceS }); continue; }
    const per = s.serviceS / s.os;
    let left = s.os;
    for (let p = 0; p < parts; p++) {
      const n = Math.round(left / (parts - p)); left -= n;
      units.push({ key: `${loc}#${p + 1}`, loc, os: n, serviceS: n * per });
    }
  }
  return units;
}

function plan(M: CostMatrix, t: TeamIn, us: Unit[]): TeamPlan {
  const r = optimize(M, t.start, us.map(u => u.loc), t.ret);
  // reordena as unidades seguindo a ordem otimizada das localidades
  const pool = [...us]; const ordered: Unit[] = [];
  for (const loc of r.order) { const i = pool.findIndex(u => u.loc === loc); ordered.push(pool.splice(i, 1)[0]); }
  const serviceS = us.reduce((a, u) => a + u.serviceS, 0);
  return { ...r, units: ordered, serviceS, totalS: r.s + serviceS, os: us.reduce((a, u) => a + u.os, 0) };
}

/** Peso do tempo total no objetivo; o principal é reduzir a jornada da equipe mais carregada. */
const LAMBDA = 0.15;
const score = (ps: TeamPlan[]) => Math.max(...ps.map(p => p.totalS)) + LAMBDA * ps.reduce((a, p) => a + p.totalS, 0);

/**
 * Distribui as unidades entre as equipes por tempo de estrada,
 * buscando equilibrar a jornada (deslocamento + atendimento) e reduzir o total.
 * 1) sementes: as unidades mais distantes entre si, a partir dos pontos de saída;
 * 2) atribuição gulosa por custo de proximidade + carga;
 * 3) melhoria local: mover e trocar unidades entre equipes enquanto o objetivo cair.
 */
export function splitTeams(M: CostMatrix, units: Unit[], teams: TeamIn[]): SplitResult {
  const k = Math.max(1, Math.min(teams.length, units.length));
  const T = teams.slice(0, k);
  if (k === 1) { const p = plan(M, T[0], units); return { teams: [p], makespanS: p.totalS, totalS: p.totalS }; }
  const tt = (a: string, b: string) => (M.leg(a, b).s + M.leg(b, a).s) / 2;

  // 1) sementes
  const seeds: Unit[] = [];
  const far = (u: Unit, refs: string[]) => Math.min(...refs.map(r => tt(r, u.loc)));
  while (seeds.length < k) {
    const refs = [...T.map(t => t.start), ...seeds.map(s => s.loc)];
    const cand = units.filter(u => !seeds.includes(u));
    const fromStarts = seeds.length === 0;
    seeds.push(cand.reduce((a, b) => ((fromStarts ? far(a, T.map(t => t.start)) : far(a, refs)) >= (fromStarts ? far(b, T.map(t => t.start)) : far(b, refs)) ? a : b)));
  }
  // casa cada semente com a equipe de saída mais próxima (atribuição gulosa)
  const groups: Unit[][] = T.map(() => []);
  const freeT = new Set(T.map((_, i) => i));
  for (const s of seeds) {
    let bi = -1, bc = Infinity;
    for (const i of freeT) { const c = tt(T[i].start, s.loc); if (c < bc) { bc = c; bi = i; } }
    freeT.delete(bi); groups[bi].push(s);
  }
  // 2) atribuição gulosa
  const load = groups.map(g => g.reduce((a, u) => a + u.serviceS, 0) + tt(T[groups.indexOf(g)].start, g[0].loc));
  const rest = units.filter(u => !seeds.includes(u))
    .sort((a, b) => Math.min(...groups.map(g => tt(g[0].loc, a.loc))) - Math.min(...groups.map(g => tt(g[0].loc, b.loc))));
  for (const u of rest) {
    let bi = 0, bc = Infinity, bn = 0;
    groups.forEach((g, i) => {
      const near = Math.min(...g.map(x => tt(x.loc, u.loc)), tt(T[i].start, u.loc));
      const c = near + load[i] * 0.5;
      if (c < bc) { bc = c; bi = i; bn = near; }
    });
    groups[bi].push(u); load[bi] += u.serviceS + bn;
  }
  // 3) melhoria local
  let plans = groups.map((g, i) => plan(M, T[i], g));
  let best = score(plans), improved = true, guard = 0;
  while (improved && guard++ < 60) {
    improved = false;
    for (let a = 0; a < k; a++) for (const u of [...groups[a]]) {
      if (groups[a].length <= 1) continue;
      for (let b = 0; b < k; b++) {
        if (b === a) continue;
        // mover u de a para b
        const ga = groups[a].filter(x => x !== u), gb = [...groups[b], u];
        const pa = plan(M, T[a], ga), pb = plan(M, T[b], gb);
        const np = plans.map((p, i) => (i === a ? pa : i === b ? pb : p)), sc = score(np);
        if (sc < best - 1) { groups[a] = ga; groups[b] = gb; plans = np; best = sc; improved = true; break; }
        // trocar u com cada unidade de b
        let swapped = false;
        for (const v of groups[b]) {
          const ga2 = groups[a].map(x => (x === u ? v : x)), gb2 = groups[b].map(x => (x === v ? u : x));
          const pa2 = plan(M, T[a], ga2), pb2 = plan(M, T[b], gb2);
          const np2 = plans.map((p, i) => (i === a ? pa2 : i === b ? pb2 : p)), sc2 = score(np2);
          if (sc2 < best - 1) { groups[a] = ga2; groups[b] = gb2; plans = np2; best = sc2; improved = swapped = true; break; }
        }
        if (swapped) break;
      }
    }
  }
  return { teams: plans, makespanS: Math.max(...plans.map(p => p.totalS)), totalS: plans.reduce((a, p) => a + p.totalS, 0) };
}
