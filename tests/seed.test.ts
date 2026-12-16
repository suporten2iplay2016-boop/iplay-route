import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { SEED } from "../src/data/seed";
import { migrate } from "../src/data/migrate";

const legacy = readFileSync(new URL("../legacy/iPlay_Route.html", import.meta.url), "utf8");
const ORIGINAL = JSON.parse(legacy.match(/const SEED=(\{.*?\});\n/)![1]);

describe("preservação das localidades", () => {
  it("tem as 30 localidades do arquivo original", () => {
    expect(Object.keys(SEED)).toEqual(Object.keys(ORIGINAL));
    expect(Object.keys(SEED)).toHaveLength(30);
  });
  it("mantém nome, latitude, longitude e sede idênticos", () => {
    for (const [id, o] of Object.entries<any>(ORIGINAL)) expect(SEED[id]).toStrictEqual(o);
  });
  it("migração sem export usa o SEED sem alterar nada", () => {
    const m = migrate();
    for (const l of m.locs) {
      const o = ORIGINAL[l.id];
      expect([l.name, l.lat, l.lon, !!l.base]).toEqual([o.name, o.lat, o.lon, !!o.base]);
    }
  });
  it("migração de um export do navegador preserva ids e campos", () => {
    const db = { locs: { ...ORIGINAL, s_nova: { name: "Nova", lat: -3.7, lon: -39.8 } }, os: { x1: { num: "10", cliente: "A", loc: "s_missi", tipo: "Reparo", prio: "Alta", status: "Pendente" } }, teams: { t1: { nome: "Equipe Azul", start: "base", color: "#3b82f6" } } };
    const m = migrate({ db: JSON.stringify(db), q: JSON.stringify({ stops: { s_missi: 2 }, k: 2, start: "base", ret: 0 }) });
    expect(m.locs).toHaveLength(31);
    expect(m.os[0]).toMatchObject({ id: "x1", num: "10", loc: "s_missi" });
    expect(m.teams[0]).toMatchObject({ id: "t1", nome: "Equipe Azul" });
    expect(m.selection).toEqual({ stops: { s_missi: 2 }, k: 2, start: "base", ret: false });
  });
});
