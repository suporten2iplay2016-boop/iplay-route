import { norm } from "./geo";

/**
 * Reconhece nomes de localidades em texto colado (ex.: lista de O.S. copiada do IXC).
 * Mesma regra do legado: cada linha conta 1 O.S. para cada localidade encontrada;
 * nomes mais longos são testados primeiro para "Bueno (Missi)" não virar "Missi".
 */
export function detectLocs(text: string, locs: { id: string; name: string }[]): Record<string, number> {
  const nm = locs.map(l => [norm(l.name).replace(/[^a-z0-9]+/g, " ").trim(), l.id] as const).sort((a, b) => b[0].length - a[0].length);
  const out: Record<string, number> = {};
  for (const line of text.split(/\r?\n/)) {
    let t = " " + norm(line).replace(/[^a-z0-9]+/g, " ") + " ";
    const seen = new Set<string>();
    for (const [n, id] of nm) {
      if (!n) continue;
      const k = " " + n + " ";
      if (t.includes(k)) { seen.add(id); t = t.split(k).join(" "); }
    }
    seen.forEach(id => (out[id] = (out[id] || 0) + 1));
  }
  return out;
}
