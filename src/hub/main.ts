// Sistema iPlay: tela inicial, login, pedidos de acesso, usuários e importação dos dados do iPlay Tasks antigo.
import "./hub.css";
import "../base.css";
import "../theme";
import { registerSW } from "virtual:pwa-register";
import { initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator, signInWithCredential, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";
import { connectFirestoreEmulator, doc, getDoc, setDoc, deleteDoc, collection, onSnapshot, writeBatch, type Firestore } from "firebase/firestore";
import { firebaseConfig, emulator } from "../config";
import { openDb, getFast } from "../fbdb";
import { TOOLS, TOGGLE_TOOLS, canUse, TASK_COLS } from "../tasks/common";
import { sideNav, mountBottomBar } from "../shell/shell";

registerSW({ immediate: true });

type UserDoc = { id: string; nome?: string; admin?: boolean; tools?: string[]; active?: boolean; photo?: string };
type Req = { id: string; name?: string; photo?: string; at?: number };

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db: Firestore = openDb(app);
if (emulator) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true }); connectFirestoreEmulator(db, "127.0.0.1", 8080);
  (window as any).__testSignIn = (e: string, n = "Teste") => signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: e, email: e, email_verified: true, name: n })));
}
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const svg = (d: string, s = 24) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
const initials = (n: string) => n.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map(x => x[0].toUpperCase()).join("");
function toast(msg: string, err = false) { const t = document.createElement("div"); t.className = "toast" + (err ? " err" : ""); t.textContent = msg; document.body.append(t); setTimeout(() => t.remove(), 3500); }

let user: User | null = null, me: UserDoc | null = null, users: UserDoc[] = [], reqs: Req[] = [];
const unsubs: (() => void)[] = [];
const email = () => (user?.email || "").toLowerCase();
const next = () => { const n = new URLSearchParams(location.search).get("next"); return n && /^\/[a-z]/.test(n) ? n : ""; };

function show(html: string) { document.querySelector("body > .sxb")?.remove(); $("#boot").hidden = true; const h = $("#hub"); h.hidden = false; h.innerHTML = html; }

function loginScreen(err = "") {
  show(`<div class="login"><div class="box"><img src="/img/logo.png" alt="iPlay Telecom"><h2>Sistema iPlay</h2><p>As ferramentas da iPlay Telecom num só lugar.</p>${err ? `<p style="color:var(--bad)">${esc(err)}</p>` : ""}<button class="btn pri" id="gin" style="width:100%">Entrar com Google</button></div></div>`);
  $("#gin").onclick = async () => { try { await signInWithPopup(auth, new GoogleAuthProvider()); } catch (e) { loginScreen("Não foi possível entrar: " + ((e as Error).message || e)); } };
}

async function waitingScreen() {
  let sent = false;
  try { sent = (await getDoc(doc(db, "requests", email()))).exists(); } catch { /* sem permissão de leitura ainda */ }
  show(`<div class="login"><div class="box"><img src="/img/logo.png" alt="iPlay Telecom"><h2>Acesso ainda não liberado</h2>
    <p>Você entrou como <b>${esc(email())}</b>. ${sent ? "Seu pedido já foi enviado. Assim que o administrador aprovar, é só abrir esta página de novo." : "Peça acesso e o administrador recebe o pedido na tela inicial."}</p>
    ${sent ? "" : `<button class="btn pri" id="req" style="width:100%">Pedir acesso</button>`}
    <button class="btn" id="out" style="width:100%;margin-top:10px">Entrar com outra conta</button></div></div>`);
  $("#out").onclick = () => signOut(auth);
  const b = document.querySelector<HTMLButtonElement>("#req");
  if (b) b.onclick = async () => {
    b.disabled = true;
    try { await setDoc(doc(db, "requests", email()), { name: user?.displayName || "", photo: user?.photoURL || "", at: Date.now() }); waitingScreen(); }
    catch (e) { b.disabled = false; toast("Não foi possível enviar o pedido: " + ((e as any)?.code || e), true); }
  };
}

function toolToggles(u: UserDoc, attr: string) {
  return TOGGLE_TOOLS.map(t => { const on = canUse(u, t.id); return `<label class="tgl ${on ? "on" : ""}" style="--c:${t.color}"><input type="checkbox" ${attr}="${esc(u.id)}" data-tool="${t.id}" ${on ? "checked" : ""}>${t.name}</label>`; }).join("");
}

// ---------- tela inicial: painel do dia ----------
type Task = { id: string; title?: string; status?: string; due?: string; assignees?: string[]; priority?: string };
type Rem = { id: string; title?: string; date?: string; time?: string; who?: string; done?: boolean };
type Member = { id: string; name?: string; photo?: string; uid?: string; active?: boolean; order?: number; role?: string };
const live = { tasks: [] as Task[], team: [] as Member[], rem: [] as Rem[], priv: [] as Rem[], os: [] as { status?: string }[], locs: 0, guides: 0, enel: 0, got: new Set<string>() };
const pad = (n: number) => String(n).padStart(2, "0");
const parseL = (v?: string) => { const m = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d))?/.exec(v || ""); return m ? new Date(+m[1], +m[2] - 1, +m[3], m[4] != null ? +m[4] : 23, m[5] != null ? +m[5] : 59) : null; };
const dkey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const isLate = (t: Task) => t.status !== "done" && !!t.due && parseL(t.due)! < new Date();
const myMember = () => live.team.find(m => m.uid === email());
const photoOf = (m?: Member) => !m?.photo ? "" : /^img\/[a-z]+\.jpg$/.test(m.photo) ? "/" + m.photo : /^[A-Za-z0-9_\-.:]+$/.test(m.photo) ? "/_blob/" + encodeURIComponent(m.photo) : "";
const avatar = (m: Member | undefined, s = 30) => { const ph = photoOf(m); return ph ? `<img class="hav" src="${esc(ph)}" alt="" style="width:${s}px;height:${s}px">` : `<span class="hav" style="width:${s}px;height:${s}px">${esc(initials(m?.name || "?"))}</span>`; };
const remFor = (r: Rem) => !r.who || r.who === "team" || r.who === myMember()?.id;

/** Liga as leituras do painel do dia, só das ferramentas que a pessoa usa. */
function startLive() {
  const on = (col: string, key: string, f: (docs: any[]) => void) => unsubs.push(onSnapshot(collection(db, ...(col.split("/") as [string])), q => { f(q.docs.map(d => ({ ...d.data(), id: d.id }))); live.got.add(key); paint(); }, () => { live.got.add(key); }));
  if (canUse(me, "tarefas")) {
    on(TASK_COLS.tasks, "tasks", d => (live.tasks = d));
    on(TASK_COLS.team, "team", d => (live.team = d.filter((m: Member) => m.active !== false).sort((a: Member, b: Member) => (a.order || 0) - (b.order || 0))));
    on(TASK_COLS.reminders, "rem", d => (live.rem = d));
    on(`${TASK_COLS.priv}/${email()}/rem`, "priv", d => (live.priv = d));
  }
  if (canUse(me, "rotas")) { on("os", "os", d => (live.os = d)); on("locs", "locs", d => (live.locs = d.filter((l: any) => !l.base).length)); }
  if (canUse(me, "ajuda")) { on("i_guides", "guides", d => (live.guides = d.length)); on("i_enel", "enel", d => (live.enel = d.length)); }
}

const view = () => (location.hash.slice(1) === "usuarios" && me?.admin ? "usuarios" : "inicio");

function home() {
  const who = `<div class="sme">${user?.photoURL ? `<img src="${esc(user.photoURL)}" alt="" referrerpolicy="no-referrer">` : `<span class="sav">${esc(initials(me?.nome || user?.displayName || email()))}</span>`}<div><b>${esc(me?.nome || user?.displayName || email())}</b><small>${me?.admin ? "Administrador" : "Conectado"}</small></div><button id="out" title="Sair">${svg("M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9", 18)}</button></div>`;
  show(`<div class="lay">${sideNav(me, view(), { foot: who })}<div class="col">
    <header class="top mtop"><img src="/img/logo_white.png" alt="iPlay"><span class="t">${view() === "usuarios" ? "Usuários" : "Início"}</span><span class="grow"></span><button class="btn ghost sm" id="out2">Sair</button></header>
    <main id="hmain"></main></div></div>`);
  mountBottomBar(me, "inicio");
  for (const id of ["#out", "#out2"]) $(id).onclick = () => signOut(auth);
  paint();
  if (me?.admin) bindAdmin();
}

function paint() {
  const M = document.querySelector("#hmain"); if (!M) return;
  if (view() === "usuarios" && me?.admin) { M.innerHTML = `<div class="hello"><h1>Usuários e acessos</h1><p>Quem entra no Sistema iPlay e quais ferramentas cada pessoa usa.</p></div>${adminPanels()}`; if (!bk.list && !bk.err) bkLoad(); return; }
  const now = new Date(), name = (me?.nome || user?.displayName || email()).split(" ")[0];
  const h = now.getHours(), hi = h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
  const T = canUse(me, "tarefas"), R = canUse(me, "rotas");
  const open = live.tasks.filter(t => t.status !== "done"), late = open.filter(isLate), doing = open.filter(t => t.status === "doing" && !isLate(t));
  const today = dkey(now), rems = [...live.rem, ...live.priv].filter(r => !r.done && remFor(r));
  const remToday = rems.filter(r => r.date === today), remLate = rems.filter(r => (r.date || "") < today);
  const osPend = live.os.filter(o => o.status === "Pendente").length, osOpen = live.os.filter(o => ["Pendente", "Planejada", "Em execução"].includes(o.status || "")).length;
  const kpi = (href: string, c: string, icon: string, n: number | string, l: string) => `<a class="hk" href="${href}" style="--c:${c}"><span class="ico">${svg(icon, 20)}</span><span><b>${n}</b><small>${l}</small></span></a>`;
  const I = { late: "M12 3 2 20h20zM12 10v4M12 17h.01", task: TOOLS[1].icon, alarm: "M12 9v4l2 2M5 3 2 6M22 6l-3-3M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16z", os: "M9 4h6v3H9zM5 4h14v17H5zM9 12h6M9 16h4" };
  const kpis = [
    T && kpi("/tarefas", "#DC2E48", I.late, late.length, late.length === 1 ? "Tarefa atrasada" : "Tarefas atrasadas"),
    T && kpi("/tarefas", "#2F6BFF", I.task, open.length, open.length === 1 ? "Tarefa aberta" : "Tarefas abertas"),
    T && kpi("/tarefas#lembretes", "#FF6B00", I.alarm, remToday.length, remToday.length === 1 ? "Lembrete hoje" : "Lembretes hoje"),
    R && kpi("/rotas", "#12A4A0", I.os, osPend, "O.S. pendentes"),
  ].filter(Boolean).join("");
  const pill = (txt: string, kind = "") => `<span class="hp ${kind}">${txt}</span>`;
  const status: Record<string, string> = {
    rotas: [pill(`${live.locs} localidades`), osOpen ? pill(`${osOpen} O.S. abertas`, "info") : pill("Nenhuma O.S. aberta", "mute")].join(""),
    tarefas: [late.length ? pill(`${late.length} atrasada${late.length > 1 ? "s" : ""}`, "bad") : pill("Nada atrasado", "ok"), doing.length ? pill(`${doing.length} em andamento`, "info") : "", remLate.length ? pill(`${remLate.length} lembrete${remLate.length > 1 ? "s" : ""} vencido${remLate.length > 1 ? "s" : ""}`, "bad") : ""].join(""),
    ajuda: [pill(`${live.guides} guia${live.guides === 1 ? "" : "s"}`, "teal"), pill(`${live.enel} pontos Enel`, "teal")].join(""),
  };
  const mine = TOOLS.filter(t => canUse(me, t.id));
  const tools = mine.map(t => `<a class="tool" href="${t.href}" style="--c:${t.color}"><span class="ico">${svg(t.icon, 24)}</span><h3>${t.name}</h3><p>${t.desc}</p><div class="hps">${status[t.id] || ""}</div></a>`).join("") || `<p class="mu">Nenhuma ferramenta liberada para você ainda. Fale com o administrador.</p>`;
  // próximos prazos e lembretes
  const byId = new Map(live.team.map(m => [m.id, m]));
  const items = [
    ...open.filter(t => t.due).map(t => ({ at: parseL(t.due)!, title: t.title || "", sub: `Tarefa · ${t.due!.slice(11) || "sem hora"}${isLate(t) ? " · atrasada" : ""}`, late: isLate(t), who: byId.get(asgOf(t)[0]), href: "/tarefas" })),
    ...rems.map(r => ({ at: parseL(`${r.date}T${r.time || "08:00"}`)!, title: r.title || "", sub: `Lembrete${r.who && r.who !== "team" ? "" : " da equipe"} · ${r.time || "dia todo"}`, late: (r.date || "") < today, who: r.who && r.who !== "team" ? byId.get(r.who) : undefined, href: "/tarefas#lembretes" })),
  ].filter(x => x.at).sort((a, b) => +a.at - +b.at).slice(0, 6);
  const next = items.length ? items.map(x => `<a class="hrow" href="${x.href}"><span class="hday ${x.late ? "bad" : ""}">${x.at.getDate()}<small>${MES[x.at.getMonth()]}</small></span><span class="g"><b>${esc(x.title)}</b><small>${esc(x.sub)}</small></span>${x.who ? avatar(x.who, 28) : ""}</a>`).join("")
    : `<p class="mu empty">${live.got.has("tasks") ? "Nenhum prazo ou lembrete pela frente." : "Carregando…"}</p>`;
  const team = live.team.map(m => { const ts = open.filter(t => asgOf(t).includes(m.id)), l = ts.filter(isLate).length;
    return `<div class="hrow">${avatar(m, 34)}<span class="g"><b>${esc(m.name || "")}</b><small>${ts.length} pendente${ts.length === 1 ? "" : "s"}</small></span>${l ? pill(`${l} atrasada${l > 1 ? "s" : ""}`, "bad") : pill("em dia", "ok")}</div>`; }).join("");
  M.innerHTML = `<div class="hello"><h1>${hi}, ${esc(name)}</h1><p>${DIAS[now.getDay()]}, ${now.getDate()} de ${MES[now.getMonth()]} · o que pede atenção hoje</p></div>
    ${me?.admin && reqs.length ? `<a class="hnote" href="#usuarios"><b>${reqs.length} pedido${reqs.length > 1 ? "s" : ""} de acesso</b> aguardando a sua aprovação. Abrir Usuários e acessos →</a>` : ""}
    ${kpis ? `<div class="hks">${kpis}</div>` : ""}
    <div class="tools">${tools}</div>
    ${T ? `<div class="hcols"><section class="panel"><h2>Próximos prazos e lembretes</h2>${next}</section><section class="panel"><h2>Equipe</h2>${team || `<p class="mu empty">Carregando…</p>`}</section></div>` : ""}`;
}
const asgOf = (t: Task) => (Array.isArray(t.assignees) ? t.assignees : []);
addEventListener("hashchange", () => { if (me && user) home(); });

function adminPanels() {
  const sorted = [...users].sort((a, b) => (a.nome || a.id).localeCompare(b.nome || b.id, "pt"));
  return `
  ${reqs.length ? `<section class="panel"><h2>Pedidos de acesso <span class="cnt">${reqs.length}</span></h2>
    ${reqs.map(r => `<div class="urow">${r.photo ? `<img class="av" src="${esc(r.photo)}" alt="" referrerpolicy="no-referrer">` : `<span class="av">${esc(initials(r.name || r.id))}</span>`}
      <div><b>${esc(r.name || r.id)}</b><small>${esc(r.id)}</small><div class="tg">${toolToggles({ id: r.id }, "data-rq")}</div></div>
      <div class="acts"><button class="btn pri sm" data-ok="${esc(r.id)}">Aprovar</button><button class="btn sm bad" data-no="${esc(r.id)}">Recusar</button></div></div>`).join("")}
  </section>` : ""}
  <section class="panel"><h2>Usuários</h2>
    ${sorted.map(u => `<div class="urow" style="${u.active === false ? "opacity:.55" : ""}"><span class="av">${esc(initials(u.nome || u.id))}</span>
      <div><b>${esc(u.nome || u.id)}${u.admin ? ` <small>· administrador</small>` : ""}${u.active === false ? ` <small>· desativado</small>` : ""}</b><small>${esc(u.id)}</small><div class="tg">${toolToggles(u, "data-ut")}</div></div>
      <div class="acts">${u.id !== email() ? `<button class="btn sm" data-adm="${esc(u.id)}">${u.admin ? "Tirar administrador" : "Tornar administrador"}</button><button class="btn sm" data-act="${esc(u.id)}">${u.active === false ? "Reativar" : "Desativar"}</button><button class="btn sm bad" data-del="${esc(u.id)}">Remover</button>` : `<small>você</small>`}</div></div>`).join("")}
    <div class="row" style="margin-top:14px"><input type="email" id="nem" placeholder="Liberar um e-mail Google direto"><input type="text" id="nnm" placeholder="Nome" style="min-width:160px;flex:.6"><button class="btn sm pri" id="nadd">Liberar</button></div>
    <p class="note">Quem não está nesta lista não entra. Também dá para esperar a pessoa entrar e pedir acesso: o pedido aparece aqui em cima.</p>
  </section>
  <section class="panel"><h2>Cópias de segurança</h2>
    <p class="note" style="margin:0 0 12px">Todo dia às 03:00 o sistema guarda uma cópia do banco (as últimas 14 ficam disponíveis). Lembretes privados não entram. Para restaurar, baixe a cópia do dia e peça ao Claude.</p>
    <div id="bk">${bkHtml()}</div>
    <div class="row" style="margin-top:12px"><button class="btn sm" id="bknow">Fazer uma cópia agora</button></div>
  </section>
  <section class="panel"><h2>Importar dados do iPlay Tasks antigo</h2>
    <p class="note" style="margin:0 0 12px">Escolha o arquivo de backup (.json) que o Claude gerou. Pode importar mais de uma vez: os registros são substituídos, nada fica duplicado.</p>
    <label class="btn"><input type="file" id="imp" accept=".json,application/json" hidden>Escolher arquivo e importar</label>
  </section>`;
}

// ---- cópias de segurança (Worker /api/backup, só administradores) ----
type BkItem = { d: string; at: number; n: number; size: number };
let bk: { list?: BkItem[]; err?: string } = {};
const kb = (n: number) => (n > 1e6 ? (n / 1e6).toFixed(1).replace(".", ",") + " MB" : Math.max(1, Math.round(n / 1e3)) + " KB");
function bkHtml() {
  if (bk.err) return `<p class="note" style="margin:0">${esc(bk.err)}</p>`;
  if (!bk.list) return `<p class="note" style="margin:0">Carregando…</p>`;
  if (!bk.list.length) return `<p class="note" style="margin:0">Nenhuma cópia ainda. A primeira sai esta madrugada, ou clique em Fazer uma cópia agora.</p>`;
  return bk.list.map(x => `<div class="urow"><div><b>${x.d.split("-").reverse().join("/")}</b><small>${x.n} registros · ${kb(x.size)}</small></div><div class="acts"><button class="btn sm" data-bk="${esc(x.d)}">Baixar</button></div></div>`).join("");
}
async function bkFetch(path = "", init: RequestInit = {}) {
  const t = user ? await user.getIdToken() : "";
  const r = await fetch("/api/backup" + path, { ...init, headers: { Authorization: "Bearer " + t } });
  if (!r.ok || !(r.headers.get("content-type") || "").match(/json|octet/)) { let m = "servidor indisponível (HTTP " + r.status + ")"; try { m = (await r.json()).error || m; } catch { /* */ } throw new Error(m); }
  return r;
}
async function bkLoad() {
  try { bk = { list: (await (await bkFetch()).json()).list }; } catch (e) { bk = { err: "Cópias indisponíveis: " + (e as Error).message }; }
  const el = document.getElementById("bk"); if (el) el.innerHTML = bkHtml();
}

const toolsOf = (attr: string, id: string) => [...document.querySelectorAll<HTMLInputElement>(`input[${attr}="${CSS.escape(id)}"]`)].filter(i => i.checked).map(i => i.dataset.tool!);
const fail = (e: unknown) => toast("Não foi possível salvar: " + ((e as any)?.code || e), true);

function bindAdmin() {
  const H = $("#hub");
  H.onchange = async e => {
    const i = e.target as HTMLInputElement;
    if (i.dataset.ut) { i.closest(".tgl")?.classList.toggle("on", i.checked); await setDoc(doc(db, "users", i.dataset.ut), { tools: toolsOf("data-ut", i.dataset.ut) }, { merge: true }).catch(fail); }
    else if (i.dataset.rq) i.closest(".tgl")?.classList.toggle("on", i.checked);
    else if (i.id === "imp" && i.files?.[0]) importTasks(i.files[0]).finally(() => (i.value = ""));
  };
  H.onclick = async e => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button"); if (!b) return;
    const d = b.dataset;
    try {
      if (d.ok) { const r = reqs.find(x => x.id === d.ok)!; await setDoc(doc(db, "users", d.ok), { nome: r.name || "", tools: toolsOf("data-rq", d.ok), admin: false, active: true, at: Date.now() }); await deleteDoc(doc(db, "requests", d.ok)); toast("Acesso liberado para " + (r.name || d.ok)); }
      else if (d.no) { if (confirm("Recusar o pedido de " + d.no + "?")) await deleteDoc(doc(db, "requests", d.no)); }
      else if (d.adm) { const u = users.find(x => x.id === d.adm)!; await setDoc(doc(db, "users", d.adm), { admin: !u.admin }, { merge: true }); }
      else if (d.act) { const u = users.find(x => x.id === d.act)!; await setDoc(doc(db, "users", d.act), { active: u.active === false }, { merge: true }); }
      else if (d.del) { if (confirm("Remover o acesso de " + d.del + " a todas as ferramentas?")) await deleteDoc(doc(db, "users", d.del)); }
      else if (d.bk) {
        const blob = await (await bkFetch("/" + d.bk)).blob();
        const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `sistema-iplay-copia-${d.bk}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }
      else if (b.id === "bknow") { b.disabled = true; try { await bkFetch("/agora", { method: "POST" }); toast("Cópia feita."); await bkLoad(); } finally { b.disabled = false; } }
      else if (b.id === "nadd") {
        const e2 = $<HTMLInputElement>("#nem").value.trim().toLowerCase(), n = $<HTMLInputElement>("#nnm").value.trim();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e2)) return toast("E-mail inválido", true);
        await setDoc(doc(db, "users", e2), { nome: n, tools: TOOLS.map(t => t.id), admin: false, active: true, at: Date.now() }, { merge: true }); toast("Acesso liberado para " + e2);
      }
    } catch (err) { fail(err); }
  };
}

/** Importa o backup do iPlay Tasks antigo (gerado pelo Claude a partir do banco do claude.ai). */
async function importTasks(f: File) {
  let data: any;
  try { data = JSON.parse(await f.text()); } catch { return toast("Arquivo inválido: não é um backup .json", true); }
  if (data?.app !== "iplay-tasks" || typeof data.team !== "object") return toast("Este arquivo não é um backup do iPlay Tasks", true);
  const ops: { path: string[]; v: any }[] = [];
  for (const [id, v] of Object.entries<any>(data.team || {})) ops.push({ path: [TASK_COLS.team, id], v: { ...v, uid: null, linkedAt: null } });
  for (const [id, v] of Object.entries<any>(data.tasks || {})) {
    const { comments, ...t } = v; ops.push({ path: [TASK_COLS.tasks, id], v: t });
    for (const [cid, c] of Object.entries<any>(comments || {})) ops.push({ path: [TASK_COLS.tasks, id, "comments", cid], v: c });
  }
  for (const [id, v] of Object.entries<any>(data.log || {})) ops.push({ path: [TASK_COLS.log, id], v });
  for (const [id, v] of Object.entries<any>(data.reminders || {})) ops.push({ path: [TASK_COLS.reminders, id], v });
  if (!confirm(`Importar ${Object.keys(data.team).length} pessoas da equipe, ${Object.keys(data.tasks || {}).length} tarefas, ${Object.keys(data.reminders || {}).length} lembretes e ${Object.keys(data.log || {}).length} registros de histórico?`)) return;
  try {
    for (let i = 0; i < ops.length; i += 400) {
      const b = writeBatch(db);
      for (const o of ops.slice(i, i + 400)) b.set(doc(db, o.path[0], ...o.path.slice(1)), o.v);
      await b.commit();
    }
    toast(`Importação concluída: ${ops.length} registros. Abra Tarefas e escolha o seu perfil.`);
  } catch (e) { toast("A importação falhou: " + ((e as any)?.code || e), true); }
}

function startAdminData() {
  let fixed = false;
  unsubs.push(onSnapshot(collection(db, "users"), q => {
    users = q.docs.map(d => ({ ...(d.data() as any), id: d.id })); me = users.find(u => u.id === email()) || me; paint();
    // cadastros antigos sem a lista de ferramentas valiam para todas; agora valem só para a Central de ajuda.
    // Na primeira abertura do administrador, grava a lista explícita para ninguém perder o acesso que já tinha.
    if (!fixed && !q.metadata.fromCache) {
      fixed = true;
      const old = users.filter(u => !Array.isArray(u.tools) && !u.admin);
      if (old.length) { const b = writeBatch(db); old.forEach(u => b.set(doc(db, "users", u.id), { tools: TOOLS.map(t => t.id) }, { merge: true })); b.commit().catch(() => { /* só administradores */ }); }
    }
  }, () => { /* */ }));
  unsubs.push(onSnapshot(collection(db, "requests"), q => { reqs = q.docs.map(d => ({ ...(d.data() as any), id: d.id })).sort((a, b) => (a.at || 0) - (b.at || 0)); paint(); }, () => { /* */ }));
}

onAuthStateChanged(auth, async u => {
  unsubs.splice(0).forEach(f => f());
  user = u;
  if (!u) return loginScreen();
  try {
    // cópia guardada abre na hora; se o servidor disser que o acesso mudou, a tela recarrega
    const d = await getFast(doc(db, "users", email()), s => { const v = s.data() as any; if (!s.exists() || v?.active === false || JSON.stringify(v?.tools) !== JSON.stringify(me?.tools) || !!v?.admin !== !!me?.admin) location.reload(); });
    me = d.exists() ? ({ ...(d.data() as any), id: d.id }) : null;
  } catch { me = null; }
  if (!me) {
    // administrador principal (definido nas regras) ganha o próprio cadastro no primeiro acesso
    const v = { nome: u.displayName || "", admin: true, active: true, tools: TOOLS.map(t => t.id), at: Date.now() };
    try { await setDoc(doc(db, "users", email()), v); me = { ...v, id: email() }; } catch { /* não é o administrador principal */ }
  }
  if (!me || me.active === false) return waitingScreen();
  const n = next(); if (n) { location.replace(n); return; }
  home();
  startLive();
  if (me.admin) startAdminData();
});
