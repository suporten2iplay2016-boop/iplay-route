// Envio de notificações Web Push (padrão aberto dos navegadores, gratuito): criptografia RFC 8291 (aes128gcm) e assinatura VAPID (RFC 8292).
import { b64u, unb64u } from "./firestore";

export type Sub = { endpoint: string; p256dh: string; auth: string };
export type Vapid = { pub: string; jwk: JsonWebKey };

const enc = new TextEncoder();
const cat = (...a: Uint8Array[]): Uint8Array<ArrayBuffer> => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };

async function hkdf(salt: BufferSource, ikm: BufferSource, info: BufferSource, bytes: number) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, bytes * 8));
}

/** Chaves VAPID novas (P-256). pub = chave pública sem compressão em base64url, usada pelo navegador ao assinar. */
export async function newVapid(): Promise<Vapid> {
  const kp = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const pub = b64u(new Uint8Array((await crypto.subtle.exportKey("raw", kp.publicKey)) as ArrayBuffer));
  return { pub, jwk: (await crypto.subtle.exportKey("jwk", kp.privateKey)) as JsonWebKey };
}

/** Criptografa a mensagem para a assinatura do navegador (um único registro aes128gcm). */
export async function encrypt(sub: Sub, payload: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer> = crypto.getRandomValues(new Uint8Array(16))) {
  const uaPub = unb64u(sub.p256dh), authSec = unb64u(sub.auth);
  const as = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
  const asPub = new Uint8Array((await crypto.subtle.exportKey("raw", as.publicKey)) as ArrayBuffer);
  const uaKey = await crypto.subtle.importKey("raw", uaPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey } as any, as.privateKey, 256));
  const ikm = await hkdf(authSec, shared, cat(enc.encode("WebPush: info\0"), uaPub, asPub), 32);
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, cat(payload, new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]); // 4096
  return cat(salt, rs, new Uint8Array([asPub.length]), asPub, ct);
}

const signKeys = new Map<string, CryptoKey>();
/** Cabeçalho Authorization do VAPID para o serviço de push do navegador (Google, Microsoft, Mozilla, Apple). */
export async function vapidAuth(endpoint: string, v: Vapid, subject: string) {
  let key = signKeys.get(v.pub);
  if (!key) { key = await crypto.subtle.importKey("jwk", v.jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]); signKeys.set(v.pub, key); }
  const h = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const p = b64u(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })));
  const sig = b64u(new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(h + "." + p))));
  return `vapid t=${h}.${p}.${sig}, k=${v.pub}`;
}

/** Envia. Devolve o status HTTP; 404/410 = assinatura expirada (o navegador cancelou), pode apagar. */
export async function sendPush(sub: Sub, data: unknown, v: Vapid, subject: string, ttl = 86400): Promise<number> {
  const body = await encrypt(sub, enc.encode(JSON.stringify(data)));
  const r = await fetch(sub.endpoint, {
    method: "POST",
    headers: { Authorization: await vapidAuth(sub.endpoint, v, subject), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: String(ttl), Urgency: "high" },
    body,
  });
  return r.status;
}
