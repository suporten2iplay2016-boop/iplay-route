// Estado da aplicação. Dados do banco em S; preferências da tela em U; seleção da rota em Q (mesma chave do legado).
import type { Loc, OS, Team, MatrixRow, SavedRoute } from "./data/types";
import { DEFAULT_SERVICE_MIN } from "./data/types";
import type { Store } from "./data/store";
import { haversine } from "./core/geo";
import { CostMatrix } from "./core/matrix";
import { buildMatrix } from "./services/routing";

export interface Region { id: string; name: string; color: string }
export interface Settings { serviceMin: Record<string, number>; serviceDefaultMin: number }

export const S = {
  locs: [] as Loc[], os: [] as OS[], teams: [] as Team[], matrix: [] as MatrixRow[], routes: [] as SavedRoute[],
  regions: [] as Region[], settings: { serviceMin: { ...DEFAULT_SERVICE_MIN }, serviceDefaultMin: 30 } as Settings,
  users: [] as { id: string; nome?: string; admin?: boolean }[],
  loaded: new Set<string>(),
};
export let store: Store;
export const setStore = (s: Store) => (store = s);

const ls = <T>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? { ...d, ...JSON.parse(v) } : d; } catch { return d; } };
const lsSave = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* */ } };

export type View = "rotas" | "locs" | "os" | "teams" | "hist" | "config";
export const U = ls("iplay.ui", {
  view: "rotas" as View, map: "ruas" as "ruas" | "sat", showLocs: true, showOS: true, sideOpen: true,
  hiddenRegions: [] as string[],
});
export const saveU = () => lsSave("iplay.ui", U);

/** Seleção da rota. Chave "iplay_q" e campos stops/k/start/ret iguais ao legado. */
export const Q = ls("iplay_q", { stops: {} as Record<string, number>, k: 1, start: "base", ret: 1 as number | boolean, teams: [] as string[] });
export const saveQ = () => lsSave("iplay_q", Q);

/* Plano atual (rotas geradas), guardado neste navegador até ser salvo no banco. */
export interface PlanUnit { loc: string; os: number }
export interface PlanRoute {
  key: string; name: string; team?: string; color: string; start: string; ret: boolean;
  units: PlanUnit[];                 // na ordem de visita
  m: number; s: number; serviceS: number; est: boolean;
  mOrig?: number; sOrig?: number;    // ordem digitada, para mostrar a economia
  legs?: { a: string; b: string; est: boolean; geom: [number, number][]; m: number; s: number; via: [number, number][] }[];
  savedId?: string;
}
export const PLAN = ls("iplay.plan", { date: "", routes: [] as PlanRoute[] });
export const savePlan = () => lsSave("iplay.plan", { date: PLAN.date, routes: PLAN.routes.map(r => ({ ...r, legs: undefined })) });

export const LOC = (id: string) => S.locs.find(l => l.id === id);
export const TEAM = (id?: string) => S.teams.find(t => t.id === id);
export const base = () => S.locs.find(l => l.base) || S.locs[0];
export const startOf = (id?: string) => (id && LOC(id)) ? id : base()?.id;

let mtx: CostMatrix | null = null;
export const matrix = () => (mtx ||= buildMatrix(S.locs, S.matrix));
export const invalidateMatrix = () => (mtx = null);

export const serviceS = (tipo?: string) => 60 * (S.settings.serviceMin[tipo || ""] ?? S.settings.serviceDefaultMin);

/* ---------- regiões ---------- */
export const TEAM_COLORS = ["#2F6BFF", "#FF7A1A", "#12A4A0", "#E8458B", "#7B61FF", "#2DA44E", "#D9A400", "#E5484D"];
const REG_COLORS = ["#5B8DEF", "#3BB39B", "#E8A33D", "#C46BD6", "#E07A5F", "#4FB0D9", "#8D9440", "#D9668F", "#6C7AE0", "#5FA866", "#B9845B", "#7F8C9F"];
const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

/**
 * Região de cada localidade: a definida no cadastro ou, se vazia, o agrupamento automático do legado
 * (localidades a até 5 km umas das outras). O grupo automático recebe o nome da localidade mais central,
 * e a cor vem desse nome, então não muda quando outra localidade é cadastrada em outro lugar.
 */
export function regionsOf(): Map<string, Region> {
  const out = new Map<string, Region>();
  const a = S.locs.filter(l => !l.base);
  const auto = a.filter(l => !l.region || !S.regions.some(r => r.id === l.region));
  const p = auto.map((_, i) => i), f = (i: number): number => (p[i] === i ? i : (p[i] = f(p[i])));
  for (let i = 0; i < auto.length; i++) for (let j = i + 1; j < auto.length; j++)
    if (haversine([auto[i].lat, auto[i].lon], [auto[j].lat, auto[j].lon]) <= 5000) p[f(i)] = f(j);
  const groups = new Map<number, Loc[]>();
  auto.forEach((l, i) => { const r = f(i); groups.set(r, [...(groups.get(r) || []), l]); });
  for (const g of groups.values()) {
    const cy = g.reduce((s, l) => s + l.lat, 0) / g.length, cx = g.reduce((s, l) => s + l.lon, 0) / g.length;
    const c = g.reduce((b, l) => (haversine([l.lat, l.lon], [cy, cx]) < haversine([b.lat, b.lon], [cy, cx]) ? l : b));
    const reg: Region = { id: "auto-" + c.id, name: g.length > 1 ? "Região " + c.name : c.name, color: REG_COLORS[hash(c.id) % REG_COLORS.length] };
    g.forEach(l => out.set(l.id, reg));
  }
  for (const l of a) { const r = S.regions.find(x => x.id === l.region); if (r) out.set(l.id, r); }
  return out;
}

/* ---------- O.S. por localidade ---------- */
export function openOsByLoc(): Map<string, OS[]> {
  const m = new Map<string, OS[]>();
  for (const o of S.os) if (["Pendente", "Planejada", "Em execução"].includes(o.status)) m.set(o.loc, [...(m.get(o.loc) || []), o]);
  return m;
}
