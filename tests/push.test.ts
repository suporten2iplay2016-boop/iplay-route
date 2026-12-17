import { describe, it, expect, vi, beforeEach } from "vitest";
import { encrypt, newVapid, vapidAuth } from "../functions/push/webpush";
import { b64u, unb64u } from "../functions/push/firestore";

// ---------- criptografia: o "navegador" de teste decifra a mensagem (RFC 8291) ----------
const enc = new TextEncoder();
const cat = (...a: Uint8Array[]): Uint8Array<ArrayBuffer> => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
async function hkdf(salt: BufferSource, ikm: BufferSource, info: BufferSource, n: number) { const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]); return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, n * 8)); }
async function browser() {
  const kp = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  return { kp, sub: { endpoint: "https://fcm.googleapis.com/fcm/send/abc", p256dh: b64u(pub), auth: b64u(auth) }, pub, auth };
}
async function decrypt(b: Awaited<ReturnType<typeof browser>>, body: Uint8Array) {
  const salt = body.slice(0, 16), idlen = body[20], asPub = body.slice(21, 21 + idlen), ct = body.slice(21 + idlen);
  const k = await crypto.subtle.importKey("raw", asPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: k }, b.kp.privateKey, 256));
  const ikm = await hkdf(b.auth, shared, cat(enc.encode("WebPush: info\0"), b.pub, asPub), 32);
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16), nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const pt = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]), ct));
  expect(pt[pt.length - 1]).toBe(2);
  return new TextDecoder().decode(pt.slice(0, -1));
}

describe("Web Push", () => {
  it("mensagem cifrada abre no navegador", async () => {
    const b = await browser();
    const body = await encrypt(b.sub, enc.encode(JSON.stringify({ title: "Prazo agora: ação" })));
    expect(JSON.parse(await decrypt(b, body)).title).toBe("Prazo agora: ação");
  });
  it("assinatura VAPID válida para o serviço de push", async () => {
    const v = await newVapid();
    const h = await vapidAuth("https://fcm.googleapis.com/fcm/send/x", v, "https://exemplo.dev");
    const [, t, k] = h.match(/^vapid t=([^,]+), k=(.+)$/)!;
    expect(k).toBe(v.pub);
    const [a, p, s] = t.split(".");
    const pub = await crypto.subtle.importKey("raw", unb64u(k), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pub, unb64u(s), enc.encode(a + "." + p))).toBe(true);
    expect(JSON.parse(new TextDecoder().decode(unb64u(p))).aud).toBe("https://fcm.googleapis.com");
  });
});

// ---------- agendador ----------
const store: Record<string, any[]> = {};
vi.mock("../functions/push/firestore", async orig => {
  const o = await orig<any>();
  return {
    ...o,
    query: vi.fn(async (_e: any, col: string, f: any[], parent = "") => {
      const docs = store[(parent ? parent + "/" : "") + col] || [];
      return docs.filter(d => f.every(([k, op, v]: any) => op === "IN" ? v.includes(d.data[k]) : op === "EQUAL" ? d.data[k] === v : op === "GREATER_THAN" ? d.data[k] > v : d.data[k] <= v));
    }),
  };
});
const { tick, lmin, handlePush } = await import("../functions/api/push");

function kv() { const m = new Map<string, string>(); return { m, async get(k: string) { const v = m.get(k); return v ? JSON.parse(v) : null; }, async put(k: string, v: string) { m.set(k, v); } }; }

describe("agendador de avisos", () => {
  let sent: { url: string; body: Uint8Array }[];
  let env: any, b: Awaited<ReturnType<typeof browser>>;
  // 17/12/2026 14:00 em Fortaleza = 17:00 UTC
  const T = Date.UTC(2026, 11, 17, 17, 0);
  beforeEach(async () => {
    sent = [];
    (globalThis as any).fetch = vi.fn(async (u: string, i: any) => { sent.push({ url: u, body: i.body }); return new Response("", { status: 201 }); });
    env = { FIREBASE_PROJECT_ID: "p", FIREBASE_SA: "x", FILES: kv() };
    b = await browser();
    env.FILES.m.set("push:subs", JSON.stringify({ a: { email: "kaue@x.com", endpoint: b.sub.endpoint, p256dh: b.sub.p256dh, auth: b.sub.auth, leads: [15], ua: "", at: Date.now() } }));
    for (const k of Object.keys(store)) delete store[k];
    store["t_team"] = [{ id: "kaue", path: "t_team/kaue", data: { uid: "kaue@x.com" } }, { id: "roni", path: "t_team/roni", data: { uid: "roni@x.com" } }];
  });
  const got = async () => Promise.all(sent.map(async s => JSON.parse(await decrypt(b, s.body))));

  it("horário local de Fortaleza", () => expect(lmin(T)).toBe("2026-12-17T14:00"));

  it("prazo agora e 15 min antes; 1 hora antes só para quem escolheu", async () => {
    store["t_tasks"] = [
      { id: "a", path: "t_tasks/a", data: { title: "Agora", due: "2026-12-17T14:00", status: "todo", assignees: ["kaue"] } },
      { id: "b", path: "t_tasks/b", data: { title: "Daqui 15", due: "2026-12-17T14:15", status: "doing", assignees: ["kaue"] } },
      { id: "c", path: "t_tasks/c", data: { title: "Daqui 1h", due: "2026-12-17T15:00", status: "todo", assignees: ["kaue"] } },
      { id: "d", path: "t_tasks/d", data: { title: "Feita", due: "2026-12-17T14:00", status: "done", assignees: ["kaue"] } },
      { id: "e", path: "t_tasks/e", data: { title: "Do Roni", due: "2026-12-17T14:00", status: "todo", assignees: ["roni"] } },
    ];
    await tick(env, T);
    const m = await got();
    expect(m.map(x => x.title).sort()).toEqual(["⏰ Prazo em 15 min: Daqui 15", "🔴 Prazo agora: Agora"]);
    expect(m[0].actions.map((a: any) => a.action)).toEqual(["done", "snooze"]);
  });

  it("lembretes da equipe, para uma pessoa e privados", async () => {
    store["t_reminders"] = [
      { id: "r1", path: "t_reminders/r1", data: { title: "Equipe", date: "2026-12-17", time: "14:00", when: "2026-12-17T14:00", who: "team", done: false } },
      { id: "r2", path: "t_reminders/r2", data: { title: "Do Roni", date: "2026-12-17", time: "14:00", when: "2026-12-17T14:00", who: "roni", done: false } },
      { id: "r3", path: "t_reminders/r3", data: { title: "Repete", date: "2026-12-17", time: "14:00", when: "2026-12-17T14:00", who: "kaue", recur: "daily", done: false } },
    ];
    store["t_priv/kaue@x.com/rem"] = [{ id: "p1", path: "t_priv/kaue@x.com/rem/p1", data: { title: "Meu", date: "2026-12-17", time: "14:00", when: "2026-12-17T14:00", done: false } }];
    await tick(env, T);
    const m = await got();
    expect(m.map(x => x.title).sort()).toEqual(["⏰ Lembrete: Equipe", "⏰ Lembrete: Meu", "⏰ Lembrete: Repete"]);
    expect(m.find(x => x.title.includes("Repete")).actions.map((a: any) => a.action)).toEqual(["snooze"]);
  });

  it("de hora em hora lembra o que está atrasado, e o botão Concluir funciona", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(T);
    store["t_tasks"] = [{ id: "a", path: "t_tasks/a", data: { title: "Velha", due: "2026-12-16T10:00", status: "todo", assignees: ["kaue"] } }];
    await tick(env, T);
    const [m] = await got();
    expect(m.title).toContain("Atrasado desde 16/12 10:00: Velha");
    // o botão manda o link assinado para /api/push/act
    const r = await handlePush(new Request("https://x/api/push/act", { method: "POST", body: JSON.stringify({ t: m.tok, a: "snooze", d: m }) }), env, "act");
    expect((await r.json() as any).ok).toBe(true);
    sent = [];
    await tick(env, T + 31 * 60e3);
    expect((await got()).some(x => x.title.startsWith("🔁"))).toBe(true);
    const bad = await handlePush(new Request("https://x/api/push/act", { method: "POST", body: JSON.stringify({ t: m.tok.slice(0, -2) + "xx", a: "done" }) }), env, "act");
    expect(bad.status).toBe(401);
    vi.useRealTimers();
  });

  it("8h: resumo do dia", async () => {
    store["t_tasks"] = [{ id: "a", path: "t_tasks/a", data: { title: "Reunião", due: "2026-12-17T15:00", status: "todo", assignees: ["kaue"] } }];
    await tick(env, Date.UTC(2026, 11, 17, 11, 0));
    const [m] = await got();
    expect(m.title).toBe("☀️ Bom dia! Hoje: 1 compromisso");
    expect(m.body).toContain("15:00 Reunião");
  });

  it("sem ninguém com avisos ligados, não consulta o banco", async () => {
    env.FILES.m.delete("push:subs");
    const fs = await import("../functions/push/firestore");
    (fs.query as any).mockClear();
    await tick(env, T);
    expect(fs.query).not.toHaveBeenCalled();
  });
});
