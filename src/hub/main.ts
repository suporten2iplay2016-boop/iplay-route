// Sistema iPlay: tela inicial, login, pedidos de acesso, usuários e importação dos dados do iPlay Tasks antigo.
import "./hub.css";
import { registerSW } from "virtual:pwa-register";
import { initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator, signInWithCredential, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";
import { connectFirestoreEmulator, doc, getDoc, setDoc, deleteDoc, collection, onSnapshot, writeBatch, type Firestore } from "firebase/firestore";
import { firebaseConfig, emulator } from "../config";
import { openDb, getFast } from "../fbdb";
import { TOOLS, TOGGLE_TOOLS, canUse, TASK_COLS } from "../tasks/common";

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

function show(html: string) { $("#boot").hidden = true; const h = $("#hub"); h.hidden = false; h.innerHTML = html; }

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

function home() {
  const name = (me?.nome || user?.displayName || email()).split(" ")[0];
  const h = new Date().getHours(), hi = h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
  const mine = TOOLS.filter(t => canUse(me, t.id));
  const admin = !!me?.admin;
  show(`<header class="top"><img src="/img/logo_white.png" alt="iPlay"><span class="t">Sistema iPlay</span><span class="grow"></span>
    <div class="who">${user?.photoURL ? `<img src="${esc(user.photoURL)}" alt="" referrerpolicy="no-referrer">` : ""}<span>${esc(user?.displayName || email())}</span></div>
    <button class="btn ghost sm" id="out">Sair</button></header>
  <main>
    <div class="hello"><h1>${hi}, ${esc(name)}!</h1><p>Escolha a ferramenta que você quer usar.</p></div>
    <div class="tools">${mine.map(t => `<a class="tool" href="${t.href}" style="--c:${t.color}"><span class="ico">${svg(t.icon, 26)}</span><h3>${t.name}</h3><p>${t.desc}</p><span class="go">Abrir →</span></a>`).join("") || `<p class="mu">Nenhuma ferramenta liberada para você ainda. Fale com o administrador.</p>`}</div>
    ${admin ? adminPanels() : ""}
  </main>`);
  $("#out").onclick = () => signOut(auth);
  if (admin) bindAdmin();
}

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
  <section class="panel"><h2>Importar dados do iPlay Tasks antigo</h2>
    <p class="note" style="margin:0 0 12px">Escolha o arquivo de backup (.json) que o Claude gerou. Pode importar mais de uma vez: os registros são substituídos, nada fica duplicado.</p>
    <label class="btn"><input type="file" id="imp" accept=".json,application/json" hidden>Escolher arquivo e importar</label>
  </section>`;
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
  unsubs.push(onSnapshot(collection(db, "users"), q => { users = q.docs.map(d => ({ ...(d.data() as any), id: d.id })); me = users.find(u => u.id === email()) || me; home(); }, () => { /* */ }));
  unsubs.push(onSnapshot(collection(db, "requests"), q => { reqs = q.docs.map(d => ({ ...(d.data() as any), id: d.id })).sort((a, b) => (a.at || 0) - (b.at || 0)); home(); }, () => { /* */ }));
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
  if (me.admin) startAdminData();
});
