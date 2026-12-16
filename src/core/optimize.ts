import type { CostMatrix } from "./matrix";

export interface RouteEval {
  order: string[];
  m: number;        // metros de deslocamento
  s: number;        // segundos de deslocamento
  est: boolean;     // algum trecho estimado
}

/** Sequência completa de pontos visitados: saída, paradas e (opcional) retorno. */
export const path = (start: string, order: string[], ret: boolean) => [start, ...order, ...(ret ? [start] : [])];

export function evaluate(M: CostMatrix, start: string, order: string[], ret: boolean): RouteEval {
  const p = path(start, order, ret);
  let m = 0, s = 0, est = false;
  for (let i = 1; i < p.length; i++) { const l = M.leg(p[i - 1], p[i]); m += l.m; s += l.s; est ||= l.est; }
  return { order, m, s, est };
}

const cost = (M: CostMatrix, start: string, o: string[], ret: boolean) => evaluate(M, start, o, ret).s;

/**
 * Melhor ordem de visita, minimizando o tempo de deslocamento.
 * Vizinho mais próximo + 2-opt (como no legado) + Or-opt (mover blocos de 1 a 3 paradas).
 * Unidades repetidas (mesma localidade dividida) são aceitas.
 */
export function optimize(M: CostMatrix, start: string, ids: string[], ret: boolean): RouteEval {
  if (ids.length <= 1) return evaluate(M, start, [...ids], ret);
  // vizinho mais próximo
  const left = [...ids]; const o: string[] = []; let cur = start;
  while (left.length) {
    let bi = 0, bc = Infinity;
    left.forEach((x, i) => { const c = M.leg(cur, x).s; if (c < bc) { bc = c; bi = i; } });
    cur = left.splice(bi, 1)[0]; o.push(cur);
  }
  let best = o, bestC = cost(M, start, o, ret), improved = true, guard = 0;
  while (improved && guard++ < 200) {
    improved = false;
    // 2-opt
    for (let i = 0; i < best.length - 1; i++) for (let j = i + 1; j < best.length; j++) {
      const c = [...best.slice(0, i), ...best.slice(i, j + 1).reverse(), ...best.slice(j + 1)];
      const cc = cost(M, start, c, ret);
      if (cc < bestC - 1e-6) { best = c; bestC = cc; improved = true; }
    }
    // Or-opt
    for (let len = 1; len <= 3; len++) for (let i = 0; i + len <= best.length; i++) {
      const seg = best.slice(i, i + len), rest = [...best.slice(0, i), ...best.slice(i + len)];
      for (let j = 0; j <= rest.length; j++) {
        if (j === i) continue;
        for (const sg of len > 1 ? [seg, [...seg].reverse()] : [seg]) {
          const c = [...rest.slice(0, j), ...sg, ...rest.slice(j)];
          const cc = cost(M, start, c, ret);
          if (cc < bestC - 1e-6) { best = c; bestC = cc; improved = true; }
        }
      }
    }
  }
  return evaluate(M, start, best, ret);
}
