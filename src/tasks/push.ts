// Avisos com o sistema fechado (Web Push): liga/desliga neste navegador, escolhe a antecedência e manda um teste.
// O envio é feito pelo agendador do Worker (functions/api/push.ts); este arquivo só cuida da assinatura do navegador.

export type PushState = "on" | "off" | "denied" | "unsupported";
const LS = "iplay.pushLeads";
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), c => c.charCodeAt(0));

/** Antecedências escolhidas (minutos): 1440 = 1 dia, 60 = 1 hora, 15 = 15 min. Padrão: 1 hora e 15 min. */
export function leads(): number[] {
  try { const v = JSON.parse(localStorage.getItem(LS) || "null"); if (Array.isArray(v)) return v.filter(x => [15, 60, 1440].includes(x)); } catch { /* */ }
  return [60, 15];
}

const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
async function reg() { return Promise.race([navigator.serviceWorker.ready, new Promise<never>((_, r) => setTimeout(() => r(new Error("sw")), 8000))]); }

export function makePush(token: () => Promise<string>) {
  let server = true;
  const post = async (path: string, body: unknown) => {
    const r = await fetch("/api/push/" + path, { method: "POST", headers: { Authorization: "Bearer " + (await token()), "content-type": "application/json" }, body: JSON.stringify(body) });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "HTTP " + r.status);
    if ("server" in j) server = !!j.server;
    return j;
  };
  async function state(): Promise<PushState> {
    if (!supported()) return "unsupported";
    if (Notification.permission === "denied") return "denied";
    if (Notification.permission !== "granted") return "off";
    try { return (await (await reg()).pushManager.getSubscription()) ? "on" : "off"; } catch { return "off"; }
  }
  /** Assina (ou confirma a assinatura) e envia ao servidor com a antecedência escolhida. */
  async function enable(ask = true): Promise<PushState> {
    if (!supported()) return "unsupported";
    if (Notification.permission !== "granted") {
      if (!ask) return state();
      if ((await Notification.requestPermission()) !== "granted") return state();
    }
    const r = await reg();
    const kj: any = await (await fetch("/api/push/key")).json();
    server = !!kj.server;
    const key = unb64u(kj.key);
    let sub = await r.pushManager.getSubscription();
    // chave do servidor mudou: assina de novo
    const old = sub?.options?.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey) : null;
    if (sub && old && old.join() !== key.join()) { await sub.unsubscribe().catch(() => {}); sub = null; }
    if (!sub) sub = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    await post("sub", { ...sub.toJSON(), leads: leads() });
    return "on";
  }
  async function disable() {
    try { const sub = await (await reg()).pushManager.getSubscription(); if (sub) { await post("sub", { endpoint: sub.endpoint, off: true }).catch(() => {}); await sub.unsubscribe(); } } catch { /* */ }
    return state();
  }
  async function setLeads(l: number[]) { localStorage.setItem(LS, JSON.stringify(l)); if ((await state()) === "on") await enable(false); }
  const test = () => post("test", {});
  return { state, enable, disable, setLeads, leads, test, server: () => server };
}
