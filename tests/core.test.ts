import { describe, it, expect } from "vitest";
import { SEED } from "../src/data/seed";
import { CostMatrix } from "../src/core/matrix";
import { optimize, evaluate } from "../src/core/optimize";
import { makeUnits, splitTeams } from "../src/core/split";
import { detectLocs } from "../src/core/detect";
import { parseLatLon, haversine } from "../src/core/geo";

const coord = (id: string) => (SEED[id] ? ([SEED[id].lat, SEED[id].lon] as [number, number]) : undefined);
const ids = Object.keys(SEED).filter(i => i !== "base");

function perms<T>(a: T[]): T[][] { return a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map(p => [x, ...p])); }

describe("otimização", () => {
  const M = new CostMatrix(coord); // sem matriz real: usa a estimativa, suficiente para testar a lógica
  it("acha a ordem ótima em instâncias pequenas (comparado com força bruta)", () => {
    for (let t = 0; t < 8; t++) {
      const pick = ids.filter((_, i) => (i * 7 + t * 3) % 5 === 0).slice(0, 7);
      for (const ret of [true, false]) {
        const best = Math.min(...perms(pick).map(p => evaluate(M, "base", p, ret).s));
        expect(optimize(M, "base", pick, ret).s).toBeLessThanOrEqual(best * 1.0001);
      }
    }
  });
  it("marca rota como estimada quando falta trecho real", () => {
    expect(optimize(M, "base", ids.slice(0, 3), true).est).toBe(true);
  });
  it("usa valores reais quando a matriz tem os trechos", () => {
    const R = new CostMatrix(coord);
    const pts = ["base", "s_missi", "s_brotas"];
    for (const a of pts) R.setRow(a, Object.fromEntries(pts.filter(b => b !== a).map(b => [b, [1000, 100]])));
    const r = optimize(R, "base", ["s_missi", "s_brotas"], true);
    expect(r.est).toBe(false); expect(r.m).toBe(3000); expect(r.s).toBe(300);
  });
});

describe("divisão entre equipes", () => {
  const M = new CostMatrix(coord);
  const stops = Object.fromEntries(ids.slice(0, 8).map((id, i) => [id, { os: 1 + (i % 4), serviceS: (1 + (i % 4)) * 40 * 60 }]));
  const totalOS = Object.values(stops).reduce((a, s) => a + s.os, 0);
  it("atribui cada O.S. exatamente uma vez", () => {
    const r = splitTeams(M, makeUnits(stops, 3), [{ start: "base", ret: true }, { start: "base", ret: true }, { start: "base", ret: true }]);
    expect(r.teams).toHaveLength(3);
    expect(r.teams.reduce((a, t) => a + t.os, 0)).toBe(totalOS);
    const perLoc: Record<string, number> = {};
    r.teams.forEach(t => t.units.forEach(u => (perLoc[u.loc] = (perLoc[u.loc] || 0) + u.os)));
    for (const [id, s] of Object.entries(stops)) expect(perLoc[id]).toBe(s.os);
  });
  it("equilibra a jornada melhor que deixar tudo com uma equipe", () => {
    const r = splitTeams(M, makeUnits(stops, 3), [0, 1, 2].map(() => ({ start: "base", ret: true })));
    const one = splitTeams(M, makeUnits(stops, 1), [{ start: "base", ret: true }]);
    expect(r.makespanS).toBeLessThan(one.makespanS * 0.6);
    const ts = r.teams.map(t => t.totalS);
    expect(Math.max(...ts) / Math.min(...ts)).toBeLessThan(2.2);
  });
  it("divide uma localidade com muitas O.S. entre equipes", () => {
    const u = makeUnits({ s_missi: { os: 9, serviceS: 9 * 3600 }, s_brotas: { os: 1, serviceS: 3600 } }, 3);
    expect(u.filter(x => x.loc === "s_missi").length).toBeGreaterThan(1);
    expect(u.reduce((a, x) => a + x.os, 0)).toBe(10);
  });
});

describe("utilitários legados", () => {
  it("reconhece localidades em texto colado, priorizando o nome mais longo", () => {
    const r = detectLocs("OS 123 - Bueno (Missi) - João\nOS 124 MISSI rua tal\nOS 125 Sao Jose", Object.entries(SEED).map(([id, v]) => ({ id, name: v.name })));
    expect(r).toEqual({ s_bueno_missi_: 1, s_missi: 1, s_sao_jose: 1 });
  });
  it("lê coordenadas coladas", () => {
    expect(parseLatLon("-3,7479, -39,7847")).toEqual([-3.7479, -39.7847]);
    expect(parseLatLon("-3.7479", "-39.7847")).toEqual([-3.7479, -39.7847]);
    expect(parseLatLon("abc")).toBeNull();
  });
  it("haversine igual ao legado", () => {
    expect(haversine([-3.7479, -39.7847], [-3.8779154806449023, -40.0154496427398]) / 1000).toBeCloseTo(29.4, 1);
  });
});

import { googleMapsLinks } from "../src/core/share";
import { encode, decode } from "../src/core/polyline";
describe("compartilhamento", () => {
  const pts = Array.from({ length: 13 }, (_, i) => ({ name: "p" + i, lat: -3.7 - i / 100, lon: -39.8 }));
  it("divide links do Google Maps respeitando o limite de paradas", () => {
    const d = googleMapsLinks(pts, false), m = googleMapsLinks(pts, true);
    expect(d).toHaveLength(2); expect(m).toHaveLength(3);
    for (const l of m) expect(decodeURIComponent(l.split("waypoints=")[1] || "").split("|").length).toBeLessThanOrEqual(3);
    expect(d[0]).toContain(encodeURIComponent("-3.700000,-39.800000"));
    expect(d[1]).toContain("destination=" + encodeURIComponent("-3.820000,-39.800000"));
  });
  it("polyline ida e volta", () => {
    const p: [number, number][] = [[-3.7479, -39.7847], [-3.87791, -40.01545], [-3.5, -39.9]];
    expect(decode(encode(p))).toEqual(p);
  });
});
