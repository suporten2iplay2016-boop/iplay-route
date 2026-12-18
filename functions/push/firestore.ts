// Acesso ao Firestore pelo próprio Worker (agendador de avisos), com a conta de serviço do Firebase.
// A chave fica no segredo FIREBASE_SA da Cloudflare (o arquivo JSON baixado no Firebase, colado inteiro).
// Para testes locais: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 usa o emulador, sem chave.

export interface FsEnv { FIREBASE_PROJECT_ID: string; FIREBASE_SA?: string; FIRESTORE_EMULATOR_HOST?: string }

const enc = new TextEncoder();
export const b64u = (b: ArrayBuffer | Uint8Array) => {
  const u = b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = ""; for (const x of u) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
export const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), c => c.charCodeAt(0));

let tokCache: { sa: string; tok: string; exp: number } | null = null;

/** Token de acesso (1 hora) da conta de serviço; fica guardado enquanto o Worker estiver vivo. */
async function accessToken(env: FsEnv): Promise<string> {
  if (env.FIRESTORE_EMULATOR_HOST) return "owner";
  if (!env.FIREBASE_SA) throw new Error("Segredo FIREBASE_SA não configurado na Cloudflare");
  if (tokCache && tokCache.sa === env.FIREBASE_SA && tokCache.exp > Date.now() + 120e3) return tokCache.tok;
  const sa = JSON.parse(env.FIREBASE_SA);
  const pem = String(sa.private_key).replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const key = await crypto.subtle.importKey("pkcs8", unb64u(pem), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const now = Math.floor(Date.now() / 1000);
  const h = b64u(enc.encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const p = b64u(enc.encode(JSON.stringify({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/datastore", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })));
  const sig = b64u(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, enc.encode(h + "." + p)));
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=" + h + "." + p + "." + sig });
  const j: any = await r.json();
  if (!r.ok || !j.access_token) throw new Error("Login da conta de serviço falhou: " + JSON.stringify(j).slice(0, 200));
  tokCache = { sa: env.FIREBASE_SA, tok: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return j.access_token;
}

const root = (env: FsEnv) => (env.FIRESTORE_EMULATOR_HOST ? `http://${env.FIRESTORE_EMULATOR_HOST}` : "https://firestore.googleapis.com") + `/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
const seg = (p: string) => p.split("/").map(encodeURIComponent).join("/");

async function call(env: FsEnv, url: string, init: RequestInit = {}): Promise<any> {
  const r = await fetch(url, { ...init, headers: { Authorization: "Bearer " + (await accessToken(env)), "content-type": "application/json", ...(init.headers || {}) } });
  const t = await r.text();
  if (!r.ok) throw new Error(`Firestore ${r.status}: ${t.slice(0, 300)}`);
  return t ? JSON.parse(t) : null;
}

// ---- conversão de valores ----
export function fromValue(v: any): any {
  if (!v || "nullValue" in v) return null;
  if ("stringValue" in v) return v.stringValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("timestampValue" in v) return v.timestampValue;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(fromValue);
  if ("mapValue" in v) return fromFields(v.mapValue.fields || {});
  return null;
}
export const fromFields = (f: Record<string, any>) => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, fromValue(v)]));
export function toValue(x: any): any {
  if (x === null || x === undefined) return { nullValue: null };
  if (typeof x === "string") return { stringValue: x };
  if (typeof x === "boolean") return { booleanValue: x };
  if (typeof x === "number") return Number.isInteger(x) ? { integerValue: String(x) } : { doubleValue: x };
  if (Array.isArray(x)) return { arrayValue: { values: x.map(toValue) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(x).map(([k, v]) => [k, toValue(v)])) } };
}

export type Doc = { id: string; path: string; data: Record<string, any> };
const toDoc = (d: any): Doc => { const path = String(d.name).split("/documents/")[1]; return { id: path.split("/").pop()!, path, data: fromFields(d.fields) }; };

export type Filter = [field: string, op: "EQUAL" | "IN" | "GREATER_THAN" | "LESS_THAN_OR_EQUAL", value: any];

/** Consulta uma coleção. parent = caminho do documento pai (ex.: "t_priv/fulano@x.com") ou "" para a raiz. */
export async function query(env: FsEnv, collection: string, filters: Filter[], parent = "", allDescendants = false): Promise<Doc[]> {
  const ff = filters.map(([f, op, v]) => ({ fieldFilter: { field: { fieldPath: f }, op, value: toValue(v) } }));
  const where = ff.length === 1 ? ff[0] : ff.length ? { compositeFilter: { op: "AND", filters: ff } } : undefined;
  const res = await call(env, root(env) + (parent ? "/" + seg(parent) : "") + ":runQuery", { method: "POST", body: JSON.stringify({ structuredQuery: { from: [{ collectionId: collection, ...(allDescendants ? { allDescendants: true } : {}) }], ...(where ? { where } : {}) } }) });
  return (res || []).filter((x: any) => x.document).map((x: any) => toDoc(x.document));
}

export async function getDoc(env: FsEnv, path: string): Promise<Doc | null> {
  try { return toDoc(await call(env, root(env) + "/" + seg(path))); } catch (e: any) { if (/ 404:/.test(e.message)) return null; throw e; }
}

/** Atualiza só os campos informados (o documento precisa existir). */
export async function patch(env: FsEnv, path: string, data: Record<string, any>) {
  const mask = Object.keys(data).map(k => "updateMask.fieldPaths=" + encodeURIComponent(k)).join("&");
  await call(env, root(env) + "/" + seg(path) + "?currentDocument.exists=true&" + mask, { method: "PATCH", body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, toValue(v)])) }) });
}

export async function add(env: FsEnv, collection: string, data: Record<string, any>) {
  await call(env, root(env) + "/" + seg(collection), { method: "POST", body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, toValue(v)])) }) });
}
