import { haversine, EST_FACTOR, EST_SPEED_MS, type LatLon } from "./geo";

/** Um par origem-destino: metros, segundos e se o valor é estimado (linha reta). */
export interface Leg { m: number; s: number; est: boolean }

/**
 * Matriz de custos entre localidades. Usa o valor real quando existe
 * e, se não existir, a estimativa legada marcada como est=true.
 */
export class CostMatrix {
  private real = new Map<string, Map<string, [number, number]>>();
  constructor(private coords: (id: string) => LatLon | undefined) {}

  setRow(from: string, to: Record<string, [number, number]>) {
    this.real.set(from, new Map(Object.entries(to)));
  }
  setPair(a: string, b: string, v: [number, number]) {
    if (!this.real.has(a)) this.real.set(a, new Map());
    this.real.get(a)!.set(b, v);
  }
  hasReal(a: string, b: string) { return a === b || !!this.real.get(a)?.has(b); }

  leg(a: string, b: string): Leg {
    if (a === b) return { m: 0, s: 0, est: false };
    const r = this.real.get(a)?.get(b);
    if (r && r[0] != null && r[1] != null) return { m: r[0], s: r[1], est: false };
    const pa = this.coords(a), pb = this.coords(b);
    if (!pa || !pb) return { m: Infinity, s: Infinity, est: true };
    const m = haversine(pa, pb) * EST_FACTOR;
    return { m, s: m / EST_SPEED_MS, est: true };
  }
  /** Ids sem linha completa entre si (para pedir ao serviço de rotas). */
  missing(ids: string[]): string[] {
    return ids.filter(a => ids.some(b => !this.hasReal(a, b)));
  }
}
