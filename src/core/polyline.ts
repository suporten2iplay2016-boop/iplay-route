// Polyline do Google (precisão 5): traçados compactos para guardar no banco.
export function encode(pts: [number, number][]): string {
  let out = "", pl = 0, pn = 0;
  const enc = (v: number) => { v = v < 0 ? ~(v << 1) : v << 1; let s = ""; while (v >= 0x20) { s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); };
  for (const [la, lo] of pts) { const a = Math.round(la * 1e5), b = Math.round(lo * 1e5); out += enc(a - pl) + enc(b - pn); pl = a; pn = b; }
  return out;
}
export function decode(s: string): [number, number][] {
  const pts: [number, number][] = []; let i = 0, la = 0, lo = 0;
  const dec = () => { let r = 0, sh = 0, b; do { b = s.charCodeAt(i++) - 63; r |= (b & 0x1f) << sh; sh += 5; } while (b >= 0x20); return r & 1 ? ~(r >> 1) : r >> 1; };
  while (i < s.length) { la += dec(); lo += dec(); pts.push([la / 1e5, lo / 1e5]); }
  return pts;
}
