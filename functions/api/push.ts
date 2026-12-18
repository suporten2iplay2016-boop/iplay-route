// Avisos do Sistema iPlay que chegam mesmo com o sistema fechado (Web Push, gratuito).
//   GET  /api/push/key    chave pública VAPID (criada sozinha na primeira vez e guardada no KV)
//   POST /api/push/sub    liga/desliga os avisos deste navegador (pessoa logada)
//   POST /api/push/test   manda uma notificação de teste para a própria pessoa
//   POST /api/push/act    botões da notificação: "Concluir" e "Adiar 30 min"
// O agendador (Cron Trigger da Cloudflare, a cada minuto) chama tick(): confere prazos de tarefas e lembretes e envia os avisos.
// Lembretes ganham o campo when = 'AAAA-MM-DDTHH:MM' (dia + hora; sem hora = 08:00), gravado pela tela de Tarefas.
// Ler o Firestore no agendador exige o segredo FIREBASE_SA (conta de serviço do Firebase).
import { allowedUser } from "./files";
import { json } from "../_lib";
import { query, getDoc, patch, add, b64u, unb64u, type FsEnv, type Doc } from "../push/firestore";
import { newVapid, sendPush, type Vapid } from "../push/webpush";

export interface PKV { get(k: string, t: "json"): Promise<any>; put(k: string, v: string): Promise<void> }
export type PushEnv = FsEnv & { FILES?: PKV; PUSH_SUBJECT?: string };

type SubRec = { email: string; endpoint: string; p256dh: string; auth: string; leads: number[]; ua: string; at: number; origin?: string };
type Subs = Record<string, SubRec>;
type Snooze = { at: string; e: string; d: Msg };
export type Msg = { title: string; body: string; tag: string; url: string; actions?: { action: string; title: string }[]; tok?: string; test?: boolean };

const K_VAPID = "push:vapid", K_SUBS = "push:subs", K_SNOOZE = "push:snooze";
/** Antecedências possíveis (minutos). 0 = na hora do prazo, sempre enviado. */
export const LEADS = [0, 15, 60, 1440];
const SUBJECT = (env: PushEnv) => env.PUSH_SUBJECT || "https://sistema.iplaytelecom.workers.dev";

// Horário de Fortaleza (UTC-3, sem horário de verão), no mesmo formato dos prazos: 'AAAA-MM-DDTHH:MM'
export const lmin = (ts: number) => new Date(ts - 3 * 3600e3).toISOString().slice(0, 16);
const hm = (s: string) => s.slice(11, 16);
const enc = new TextEncoder();

async function vapid(env: PushEnv): Promise<Vapid> {
  if (!env.FILES) throw new Error("KV FILES ausente");
  let v: Vapid | null = await env.FILES.get(K_VAPID, "json");
  if (!v) { v = await newVapid(); await env.FILES.put(K_VAPID, JSON.stringify(v)); }
  return v;
}
const getSubs = async (env: PushEnv): Promise<Subs> => (env.FILES ? (await env.FILES.get(K_SUBS, "json")) || {} : {});
const sha = async (s: string) => b64u(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)))).slice(0, 32);

// ---- link assinado dos botões da notificação (vale 7 dias, só para aquele item e aquela pessoa) ----
type Tok = { k: "t" | "r" | "p"; id: string; m: string; e: string; x: number };
async function hmacKey(v: Vapid) { return crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", enc.encode("acao:" + v.jwk.d)), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]); }
export async function signTok(v: Vapid, t: Tok) { const p = b64u(enc.encode(JSON.stringify(t))); return p + "." + b64u(new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(v), enc.encode(p)))); }
export async function readTok(v: Vapid, s: string): Promise<Tok | null> {
  const [p, sig] = String(s || "").split(".");
  if (!p || !sig) return null;
  try {
    if (!(await crypto.subtle.verify("HMAC", await hmacKey(v), unb64u(sig), enc.encode(p)))) return null;
    const t = JSON.parse(new TextDecoder().decode(unb64u(p)));
    return t.x > Date.now() ? t : null;
  } catch { return null; }
}

// ---------------- rotas HTTP ----------------
export async function handlePush(req: Request, env: PushEnv, path: string): Promise<Response> {
  if (!env.FILES) return json({ error: "Avisos indisponíveis aqui (KV FILES ausente)" }, 503);
  if (path === "key" && req.method === "GET") return json({ key: (await vapid(env)).pub, server: !!env.FIREBASE_SA });
  if (req.method !== "POST") return new Response("Método não permitido", { status: 405 });
  if (path === "act") return act(req, env);
  const email = (await allowedUser(req, env))?.toLowerCase();
  if (!email) return json({ error: "Não autorizado" }, 401);
  const body: any = await req.json().catch(() => ({}));
  if (path === "sub") {
    const ep = String(body.endpoint || "");
    if (!/^https:\/\/[^\s]{10,900}$/.test(ep)) return json({ error: "assinatura inválida" }, 400);
    const id = await sha(ep), subs = await getSubs(env);
    if (body.off) { if (subs[id]) { delete subs[id]; await env.FILES.put(K_SUBS, JSON.stringify(subs)); } return json({ ok: true }); }
    const p256dh = String(body.keys?.p256dh || ""), auth = String(body.keys?.auth || "");
    if (!/^[\w-]{80,100}$/.test(p256dh) || !/^[\w-]{16,30}$/.test(auth)) return json({ error: "chaves inválidas" }, 400);
    const leads = LEADS.filter(l => l && Array.isArray(body.leads) && body.leads.includes(l));
    const rec: SubRec = { email, endpoint: ep, p256dh, auth, leads, ua: (req.headers.get("user-agent") || "").slice(0, 140), at: Date.now() };
    const origin = (req.headers.get("origin") || new URL(req.url).origin).slice(0, 120);
    rec.origin = origin;
    // a mesma pessoa com assinatura do endereço antigo: apaga, para não chegar aviso duplicado
    let gone = false;
    for (const [k, s] of Object.entries(subs)) if (k !== id && s.email === email && s.origin !== origin) { delete subs[k]; gone = true; }
    const old = subs[id];
    // só grava quando algo mudou (o plano gratuito do KV permite 1.000 gravações por dia)
    if (gone || !old || old.origin !== origin || old.email !== email || old.p256dh !== p256dh || old.auth !== auth || old.leads.join() !== leads.join() || Date.now() - old.at > 20 * 86400e3) {
      subs[id] = rec; await env.FILES.put(K_SUBS, JSON.stringify(subs));
    }
    return json({ ok: true, server: !!env.FIREBASE_SA });
  }
  if (path === "test") {
    const v = await vapid(env), subs = await getSubs(env);
    const mine = Object.entries(subs).filter(([, s]) => s.email === email);
    let sent = 0;
    for (const [, s] of mine) { const st = await sendPush(s, { title: "🔔 Teste do Sistema iPlay", body: "Funcionou! Os avisos de tarefas e lembretes chegam assim, mesmo com o sistema fechado.", tag: "teste", url: "/tarefas", test: true } satisfies Msg, v, SUBJECT(env)).catch(() => 0); if (st >= 200 && st < 300) sent++; }
    return json({ sent, total: mine.length, server: !!env.FIREBASE_SA });
  }
  return new Response("Não encontrado", { status: 404 });
}

async function act(req: Request, env: PushEnv): Promise<Response> {
  const body: any = await req.json().catch(() => ({}));
  const v = await vapid(env);
  const t = await readTok(v, body.t);
  if (!t) return json({ error: "Link expirado" }, 401);
  if (body.a === "snooze") {
    const d: Msg = body.d && typeof body.d === "object" ? body.d : null as any;
    if (!d || typeof d.title !== "string" || JSON.stringify(d).length > 4000) return json({ error: "aviso inválido" }, 400);
    const list: Snooze[] = (await env.FILES!.get(K_SNOOZE, "json")) || [];
    list.push({ at: lmin(Date.now() + 30 * 60e3), e: t.e, d: { ...d, title: d.title.startsWith("🔁") ? d.title : "🔁 " + d.title } });
    await env.FILES!.put(K_SNOOZE, JSON.stringify(list.slice(-200)));
    return json({ ok: true, msg: "Vou avisar de novo em 30 minutos." });
  }
  if (body.a !== "done") return json({ error: "ação inválida" }, 400);
  const now = Date.now();
  if (t.k === "t") {
    const d = await getDoc(env, "t_tasks/" + t.id);
    if (!d) return json({ error: "Tarefa não existe mais" }, 404);
    if (d.data.status !== "done") {
      await patch(env, d.path, { status: "done", doneBy: t.m || null, doneAt: now, updatedAt: now, updatedBy: t.m || null });
      await add(env, "t_log", { at: now, by: t.m || null, type: "done", taskId: t.id, title: String(d.data.title || "").slice(0, 160), text: "concluída pela notificação" }).catch(() => {});
    }
    return json({ ok: true, msg: "Tarefa concluída." });
  }
  const path = t.k === "p" ? `t_priv/${t.e}/rem/${t.id}` : "t_reminders/" + t.id;
  const d = await getDoc(env, path);
  if (!d) return json({ error: "Lembrete não existe mais" }, 404);
  if (!d.data.done) {
    await patch(env, path, { done: true, doneBy: t.m || null, doneAt: now });
    if (t.k === "r") await add(env, "t_log", { at: now, by: t.m || null, type: "remdone", taskId: null, title: String(d.data.title || "").slice(0, 160), text: "pela notificação" }).catch(() => {});
  }
  return json({ ok: true, msg: "Lembrete concluído." });
}

// ---------------- agendador (a cada minuto) ----------------
const recur = (x: any) => x.recur && x.recur !== "none";
const remAt = (r: any) => (r.date ? r.date + "T" + (r.time || "08:00") : "");
const leadTxt = (l: number, at: string) => (l === 1440 ? `amanhã às ${hm(at)}` : l === 60 ? "em 1 hora" : `em ${l} min`);
const list = (a: string[]) => a.slice(0, 5).map(s => "• " + s).join("\n") + (a.length > 5 ? `\n… e mais ${a.length - 5}` : "");

type Out = { e: string; lead: number; d: Msg };

export async function tick(env: PushEnv, ts: number): Promise<{ sent: number; msgs: number }> {
  if (!env.FILES) return { sent: 0, msgs: 0 };
  const subs = await getSubs(env);
  const emails = [...new Set(Object.values(subs).map(s => s.email))];
  if (!emails.length) return { sent: 0, msgs: 0 };
  const v = await vapid(env);
  const M = lmin(ts), tg = LEADS.map(l => lmin(ts + l * 60e3));
  const out: Out[] = [];

  // adiados ("Adiar 30 min") que venceram
  const sn: Snooze[] = (await env.FILES.get(K_SNOOZE, "json")) || [];
  const due = sn.filter(s => s.at <= M);
  if (due.length) { await env.FILES.put(K_SNOOZE, JSON.stringify(sn.filter(s => s.at > M))); for (const s of due) out.push({ e: s.e, lead: 0, d: s.d }); }

  if (env.FIREBASE_SA || env.FIRESTORE_EMULATOR_HOST) {
    const local = new Date(ts - 3 * 3600e3), H = local.getUTCHours(), dow = local.getUTCDay();
    // de hora em hora (8h às 18h, segunda a sábado): resumo das pendências atrasadas; às 8h, o resumo do dia
    const hourly = local.getUTCMinutes() === 0 && H >= 8 && H <= 18 && dow !== 0;
    const morning = hourly && H === 8;
    const from = lmin(ts - 14 * 86400e3), upto = morning ? M.slice(0, 10) + "T23:59" : M;
    const [tasks, rems, lateT, lateR, ...priv] = await Promise.all([
      query(env, "t_tasks", [["due", "IN", tg]]),
      query(env, "t_reminders", [["when", "IN", tg]]),
      hourly ? query(env, "t_tasks", [["due", "GREATER_THAN", from], ["due", "LESS_THAN_OR_EQUAL", upto]]) : [],
      hourly ? query(env, "t_reminders", [["when", "GREATER_THAN", from], ["when", "LESS_THAN_OR_EQUAL", upto]]) : [],
      ...emails.map(e => query(env, "rem", [["when", "IN", tg]], "t_priv/" + e).catch(() => [] as Doc[])),
      ...(hourly ? emails.map(e => query(env, "rem", [["when", "GREATER_THAN", from], ["when", "LESS_THAN_OR_EQUAL", upto]], "t_priv/" + e).catch(() => [] as Doc[])) : []),
    ]);
    const privNow = priv.slice(0, emails.length), privLate = priv.slice(emails.length);
    const needTeam = tasks.length || rems.length || lateT.length || lateR.length || privNow.some(x => x.length) || privLate.some(x => x.length);
    if (needTeam) {
      const team = (await query(env, "t_team", [])).filter(m => m.data.active !== false && m.data.uid);
      const mail = (id: string) => String(team.find(m => m.id === id)?.data.uid || "").toLowerCase();
      const memberOf = (e: string) => team.find(m => String(m.data.uid).toLowerCase() === e)?.id || "";
      const remTo = (r: any) => (!r.who || r.who === "team" ? team.map(m => String(m.data.uid).toLowerCase()) : [mail(r.who)]).filter(Boolean);
      const tok = (k: Tok["k"], id: string, e: string) => signTok(v, { k, id, m: memberOf(e), e, x: ts + 7 * 86400e3 });
      const acts = (x: any) => [...(recur(x) ? [] : [{ action: "done", title: "✔ Concluir" }]), { action: "snooze", title: "⏰ Adiar 30 min" }];

      for (const t of tasks) {
        const x = t.data; if (x.status === "done") continue;
        const lead = LEADS[tg.indexOf(x.due)];
        for (const e of new Set((Array.isArray(x.assignees) ? x.assignees : []).map(mail).filter(Boolean)))
          out.push({ e, lead, d: { title: lead ? `⏰ Prazo ${leadTxt(lead, x.due)}: ${x.title}` : `🔴 Prazo agora: ${x.title}`, body: lead ? `Tarefa com prazo às ${hm(x.due)}. Ainda dá tempo!` : `O prazo desta tarefa é agora (${hm(x.due)}). Conclua ou avise o líder.`, tag: "t:" + t.id, url: "/tarefas", actions: acts(x), tok: await tok("t", t.id, e) } });
      }
      const remMsg = async (r: Doc, e: string, k: Tok["k"]): Promise<Out> => {
        const x = r.data, at = remAt(x), lead = LEADS[tg.indexOf(at)], sub = [x.client, x.phone].filter(Boolean).join(" · ");
        return { e, lead, d: { title: lead ? `⏰ Lembrete ${leadTxt(lead, at)}: ${x.title}` : `⏰ Lembrete: ${x.title}`, body: [sub, x.note, lead ? `Marcado para ${hm(at)}.` : "É agora!"].filter(Boolean).join("\n"), tag: "r:" + r.id, url: "/tarefas#lembretes", actions: acts(x), tok: await tok(k, r.id, e) } };
      };
      for (const r of rems) if (!r.data.done && remAt(r.data) === r.data.when) for (const e of remTo(r.data)) out.push(await remMsg(r, e, "r"));
      for (let i = 0; i < emails.length; i++) for (const r of privNow[i]) if (!r.data.done && remAt(r.data) === r.data.when) out.push(await remMsg(r, emails[i], "p"));

      if (hourly) {
        for (let i = 0; i < emails.length; i++) {
          const e = emails[i], mid = memberOf(e);
          const myT = lateT.filter(t => t.data.status !== "done" && Array.isArray(t.data.assignees) && t.data.assignees.includes(mid));
          const myR = [...lateR.filter(r => !r.data.done && remTo(r.data).includes(e)), ...(privLate[i] || []).filter(r => !r.data.done)];
          // atrasado = passou do prazo há mais de 30 min (o que venceu agora já recebeu o aviso "Prazo agora")
          const cut = lmin(ts - 30 * 60e3);
          const late = [...myT.filter(t => t.data.due <= cut).map(t => ({ k: "t" as const, d: t, at: t.data.due })), ...myR.filter(r => r.data.when <= cut).map(r => ({ k: (r.path.startsWith("t_priv/") ? "p" : "r") as Tok["k"], d: r, at: r.data.when }))].sort((a, b) => a.at.localeCompare(b.at));
          const today = morning ? [...myT, ...myR].filter(x => (x.data.due || x.data.when) > M).map(x => `${hm(x.data.due || x.data.when)} ${x.data.title}`).sort() : [];
          if (morning && (late.length || today.length)) {
            out.push({ e, lead: 0, d: { title: `☀️ Bom dia! Hoje: ${today.length} compromisso${today.length === 1 ? "" : "s"}${late.length ? ` e ${late.length} atrasado${late.length === 1 ? "" : "s"}` : ""}`, body: list([...late.map(l => "ATRASADO: " + l.d.data.title), ...today]), tag: "resumo", url: "/tarefas" } });
          } else if (late.length === 1) {
            const l = late[0];
            out.push({ e, lead: 0, d: { title: `🔴 Atrasado desde ${l.at.slice(8, 10)}/${l.at.slice(5, 7)} ${hm(l.at)}: ${l.d.data.title}`, body: "Ainda está pendente. Conclua ou adie.", tag: (l.k === "t" ? "t:" : "r:") + l.d.id, url: l.k === "t" ? "/tarefas" : "/tarefas#lembretes", actions: acts(l.d.data), tok: await tok(l.k, l.d.id, e) } });
          } else if (late.length > 1) {
            out.push({ e, lead: 0, d: { title: `🔴 Você tem ${late.length} pendências atrasadas`, body: list(late.map(l => l.d.data.title)), tag: "atrasadas", url: "/tarefas" } });
          }
        }
      }
    }
  }

  // envio: cada pessoa recebe em todos os aparelhos ligados; antecedência só para quem escolheu aquela
  let sent = 0, dead = false;
  for (const o of out) {
    for (const [id, s] of Object.entries(subs)) {
      if (s.email !== o.e || (o.lead && !s.leads.includes(o.lead))) continue;
      const st = await sendPush(s, o.d, v, SUBJECT(env)).catch(err => { console.error("push", err); return 0; });
      if (st === 404 || st === 410) { delete subs[id]; dead = true; } else if (st >= 200 && st < 300) sent++; else console.error("push status", st, s.endpoint.slice(0, 60));
    }
  }
  if (dead) await env.FILES.put(K_SUBS, JSON.stringify(subs));
  return { sent, msgs: out.length };
}
