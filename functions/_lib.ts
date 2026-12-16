// Funções do Cloudflare Pages que ficam entre o aplicativo e os serviços de rotas.
// Variáveis de ambiente (Cloudflare > Pages > Settings > Variables):
//   FIREBASE_PROJECT_ID  id do projeto Firebase (obrigatório: só usuários logados chamam a função)
//   ORS_KEY              chave gratuita do OpenRouteService (opcional, serviço reserva)
//   OSRM_URL             endereço do OSRM (opcional; padrão: servidor público)

export interface Env { FIREBASE_PROJECT_ID: string; ORS_KEY?: string; OSRM_URL?: string }

const JWK_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
let jwkCache: { at: number; keys: Record<string, JsonWebKey> } | null = null;

const b64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), c => c.charCodeAt(0));

/** Confere o token de login do Firebase (RS256) enviado em Authorization: Bearer. */
export async function verifyUser(req: Request, env: Env): Promise<string | null> {
  const tok = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const [h, p, sig] = tok.split(".");
  if (!h || !p || !sig || !env.FIREBASE_PROJECT_ID) return null;
  try {
    const head = JSON.parse(new TextDecoder().decode(b64u(h)));
    const pay = JSON.parse(new TextDecoder().decode(b64u(p)));
    const now = Date.now() / 1000;
    if (head.alg !== "RS256" || pay.aud !== env.FIREBASE_PROJECT_ID || pay.iss !== "https://securetoken.google.com/" + env.FIREBASE_PROJECT_ID || pay.exp < now || pay.iat > now + 300) return null;
    if (!jwkCache || Date.now() - jwkCache.at > 3600e3) {
      const j: any = await (await fetch(JWK_URL)).json();
      jwkCache = { at: Date.now(), keys: Object.fromEntries(j.keys.map((k: any) => [k.kid, k])) };
    }
    const jwk = jwkCache.keys[head.kid];
    if (!jwk) return null;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64u(sig), new TextEncoder().encode(h + "." + p));
    return ok ? (pay.email || pay.sub) : null;
  } catch { return null; }
}

export const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export async function fetchJson(url: string, init: RequestInit = {}, ms = 12000): Promise<any> {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), ms);
  try { const r = await fetch(url, { ...init, signal: c.signal }); if (!r.ok) throw new Error("HTTP " + r.status); return await r.json(); }
  finally { clearTimeout(t); }
}

export type LonLat = [number, number];
export function readCoords(body: any, max: number): LonLat[] {
  const c = body?.coords;
  if (!Array.isArray(c) || c.length < 2 || c.length > max) throw new Error("coords inválidas");
  return c.map((x: any) => { const lo = +x[0], la = +x[1]; if (!(Math.abs(la) <= 90 && Math.abs(lo) <= 180)) throw new Error("coord inválida"); return [lo, la] as LonLat; });
}
