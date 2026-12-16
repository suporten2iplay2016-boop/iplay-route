import { SEED } from "./seed";
import type { Loc, OS, Team } from "./types";

/** Conteúdo exportado do navegador: localStorage.iplay_db e localStorage.iplay_q (texto JSON). */
export interface LegacyExport { db?: string | null; q?: string | null }

export interface Migrated { locs: Loc[]; os: OS[]; teams: Team[]; selection: { stops: Record<string, number>; k: number; start: string; ret: boolean } }

/**
 * Converte os dados do arquivo legado para o novo banco, sem alterar ids, nomes ou coordenadas.
 * Localidades do SEED que não estiverem no export são acrescentadas como no legado.
 */
export function migrate(exp: LegacyExport = {}): Migrated {
  const db = exp.db ? JSON.parse(exp.db) : {};
  const q = exp.q ? JSON.parse(exp.q) : {};
  const rawLocs: Record<string, any> = db.locs && Object.keys(db.locs).length ? db.locs : SEED;
  const locs: Loc[] = Object.entries(rawLocs).map(([id, v]) => ({ id, ...v }));
  const os: OS[] = Object.entries(db.os || {}).map(([id, v]: [string, any]) => ({ id, ...v }));
  const teams: Team[] = Object.entries(db.teams || {}).map(([id, v]: [string, any]) => ({ id, ...v }));
  return { locs, os, teams, selection: { stops: q.stops || {}, k: q.k || 1, start: q.start || "base", ret: (q.ret ?? 1) ? true : false } };
}
