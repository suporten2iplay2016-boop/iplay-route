// Central de ajuda do Sistema iPlay: assistente de dúvidas, contatos Enel e guias passo a passo.
import "./ajuda.css";
import { sideNav, mountBottomBar } from "../shell/shell";
import "../base.css";
import "../theme";
import { registerSW } from "virtual:pwa-register";
import { initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator, onAuthStateChanged, type User } from "firebase/auth";
import { connectFirestoreEmulator, doc, getDoc, getDocFromCache, setDoc, deleteDoc, addDoc, collection, onSnapshot, writeBatch } from "firebase/firestore";
import { firebaseConfig, emulator } from "../config";
import { openDb, getFast } from "../fbdb";
import { CANAIS_ENEL, GUIAS, PONTOS, type Guia, type Ponto } from "./seed";
import { answer, sugestoes, textoChamado, textoGuia } from "./search";

registerSW({ immediate: true });

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = openDb(app);
if (emulator) { connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true }); connectFirestoreEmulator(db, "127.0.0.1", 8080); }

const COL = { enel: "i_enel", guias: "i_guides", perguntas: "i_questions", meta: "i_meta" };
type Pergunta = { id: string; q: string; by: string; name: string; at: number };
type Msg = { from: "me" | "bot"; html: string };

const $ = <T extends HTMLElement = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T>(s)!;
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const P: Record<string, string> = {
  bot: "M12 8V4H8M4 12a8 8 0 0 1 8-8m-6 8h12a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2Zm3 4h.01M15 16h.01",
  bolt: "M13 2 4 14h7l-1 8 9-12h-7l1-8Z",
  book: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5v14Zm0 0A2.5 2.5 0 0 0 6.5 22H20v-5",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  phone: "M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2Z",
  edit: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z",
  plus: "M12 5v14M5 12h14", send: "M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z", home: "M3 11 12 4l9 7M5 10v10h5v-6h4v6h5V10",
  search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm10 2-4.3-4.3", x: "M18 6 6 18M6 6l12 12", trash: "M3 6h18M8 6V4h8v2m-9 0 1 14h8l1-14",
  pin: "M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12Zm0-9a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z", user: "M20 21a8 8 0 0 0-16 0m8-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z",
  msg: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z", img: "M3 5h18v14H3zM3 16l5-5 5 5 3-3 5 5M15 9h.01",
};
const ic = (k: string, s = 18) => `<svg class="ic" viewBox="0 0 24 24" width="${s}" height="${s}" aria-hidden="true"><path d="${P[k]}"/></svg>`;

let user: User | null = null, me: { admin?: boolean; nome?: string; tools?: string[] } = {};
let pontos: Ponto[] = [], guias: Guia[] = [], perguntas: Pergunta[] = [];
let view = "", filtroEnel = "", filtroGuia = "";
const msgs: Msg[] = [];
const email = () => (user?.email || "").toLowerCase();
const admin = () => !!me.admin;

function toast(t: string, err = false) { const d = document.createElement("div"); d.className = "toast" + (err ? " err" : ""); d.textContent = t; document.body.append(d); setTimeout(() => d.remove(), 3000); }
const fail = (e: unknown) => toast("Não foi possível salvar: " + ((e as any)?.code || e), true);
async function copy(t: string, ok = "Copiado") {
  try { await navigator.clipboard.writeText(t); }
  catch { const a = document.createElement("textarea"); a.value = t; document.body.append(a); a.select(); document.execCommand("copy"); a.remove(); }
  toast(ok);
}

// ---------- estrutura ----------
const TABS: [string, string, string][] = [["assistente", "Assistente", "bot"], ["enel", "Contatos Enel", "bolt"], ["guias", "Guias", "book"]];

function shell() {
  $("#boot").hidden = true;
  const r = $("#app"); r.hidden = false;
  const nm = me.nome || user?.displayName || email();
  const foot = `<div class="sme">${user?.photoURL ? `<img src="${esc(user.photoURL)}" alt="" referrerpolicy="no-referrer">` : `<span class="sav">${esc(nm.slice(0, 1).toUpperCase())}</span>`}<div><b>${esc(nm)}</b><small>${admin() ? "Administrador" : "Conectado"}</small></div></div>`;
  r.innerHTML = `<div class="lay">${sideNav(me, "ajuda", { foot })}<div class="col">
    <header class="top mtop"><a class="logo" href="/" title="Início do Sistema iPlay"><img src="/img/logo_white.png" alt="iPlay"></a><span class="t">Central de ajuda</span></header>
    <nav class="tabs" id="tabs"></nav><main id="view"></main></div></div><dialog id="dlg"></dialog>`;
  mountBottomBar(me, "ajuda");
  $("#tabs").onclick = e => { const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-tab]"); if (b) location.hash = b.dataset.tab!; };
  window.onhashchange = route; route();
}
function route() {
  const h = location.hash.slice(1), old = view;
  view = TABS.some(t => t[0] === h) ? h : "assistente";
  $("#tabs").innerHTML = TABS.map(([k, l, i]) => `<button data-tab="${k}" class="${view === k ? "on" : ""}">${ic(i)}<span>${l}</span>${k === "guias" && admin() && perguntas.length ? `<b class="cnt" title="Perguntas sem resposta">${perguntas.length}</b>` : ""}</button>`).join("");
  paint(old !== view || !$("#view").innerHTML);
}
function paint(enter = false) {
  const v = $("#view"); if (!v) return;
  if (view === "assistente") { if (enter || !$("#chat")) assistente(); return; }
  const y = scrollY;
  v.innerHTML = view === "enel" ? enelView() : guiasView();
  v.classList.toggle("enter", enter);
  if (!enter) scrollTo(0, y);
  const f = $<HTMLInputElement>("#flt", v); if (f) { f.oninput = () => { if (view === "enel") filtroEnel = f.value; else filtroGuia = f.value; paintList(); }; }
}
function paintList() { const l = $("#list"); if (l) l.innerHTML = view === "enel" ? pontosHtml() : guiasHtml(); }

// ---------- assistente ----------
const EXEMPLOS = ["Como o cliente desativa o pagamento recorrente?", "POP sem energia, como abro chamado na Enel?", "Qual a UC do POP Brotas?"];

function assistente() {
  if (!msgs.length) msgs.push({ from: "bot", html: `<p>Olá, ${esc((me.nome || user?.displayName || "").split(" ")[0] || "tudo bem")}! Sou o assistente da Central de ajuda da iPlay. Pergunte como fazer um processo e eu mostro o passo a passo que a equipe cadastrou.</p><div class="chips">${EXEMPLOS.map(q => `<button class="chip" data-ask="${esc(q)}">${esc(q)}</button>`).join("")}</div>` });
  $("#view").innerHTML = `<section class="chat enter" id="chat"><div class="msgs" id="msgs"></div>
    <form class="ask" id="ask"><input id="q" autocomplete="off" placeholder="Escreva a sua dúvida…" aria-label="Sua dúvida"><button class="btn pri" aria-label="Enviar">${ic("send")}<span>Enviar</span></button></form>
    <p class="hint">O assistente responde com os guias e contatos cadastrados aqui na Central. Se ele não souber, avise o administrador e o guia é criado.</p></section>`;
  paintMsgs();
  $<HTMLFormElement>("#ask").onsubmit = e => { e.preventDefault(); const i = $<HTMLInputElement>("#q"); ask(i.value); i.value = ""; };
  if (matchMedia("(pointer:fine)").matches) $<HTMLInputElement>("#q").focus();
}
function paintMsgs(typing = false) {
  const m = $("#msgs"); if (!m) return;
  m.innerHTML = msgs.map((x, i) => `<div class="msg ${x.from}${i === msgs.length - 1 ? " new" : ""}">${x.from === "bot" ? `<span class="bav">${ic("bot", 18)}</span>` : ""}<div class="bub">${x.html}</div></div>`).join("")
    + (typing ? `<div class="msg bot new"><span class="bav">${ic("bot", 18)}</span><div class="bub typing"><i></i><i></i><i></i></div></div>` : "");
  m.scrollTop = m.scrollHeight;
}
function ask(q: string) {
  q = q.trim().slice(0, 300); if (!q) return;
  msgs.push({ from: "me", html: esc(q) }); paintMsgs(true);
  setTimeout(() => { msgs.push({ from: "bot", html: reply(q) }); paintMsgs(); }, 450);
}
function reply(q: string): string {
  const r = answer(q, guias, pontos);
  if (r.vazio) {
    const sug = sugestoes(q, guias);
    return `<p>Ainda não tenho um guia sobre isso.</p>${sug.length ? `<p class="mu">Talvez ajude:</p><div class="chips">${sug.map(gd => `<button class="chip" data-guia="${esc(gd.id)}">${esc(gd.title)}</button>`).join("")}</div>` : ""}
      <button class="btn sm" data-avisar="${esc(q)}">${ic("msg", 16)}Pedir este guia ao administrador</button>`;
  }
  let h = "";
  if (r.pontos.length) h += `<p>${r.pontos.length > 1 ? "Encontrei estes pontos:" : "Encontrei este ponto:"}</p>${r.pontos.map(p => pontoCard(p, true)).join("")}`;
  const [top, ...rest] = r.guias;
  if (top && !(r.pontos.length && top.item.id === "chamado_enel" && !/chamad|falta|sem\s|caiu|queda|abr/i.test(q))) h += guiaInline(top.item);
  if (r.enel && !r.pontos.length && !top) h += `<p>Estes são os pontos cadastrados. Toque em um para ver os dados:</p><div class="chips">${pontos.map(p => `<button class="chip" data-ask="${esc("Dados do " + p.local)}">${esc(p.local)}</button>`).join("")}</div>`;
  if (r.enel) h += canaisMini();
  if (rest.length) h += `<p class="mu">Também pode ajudar:</p><div class="chips">${rest.map(x => `<button class="chip" data-guia="${esc(x.item.id)}">${esc(x.item.title)}</button>`).join("")}</div>`;
  return h;
}
function guiaInline(gd: Guia) {
  return `<div class="gin"><span class="cat">${esc(gd.cat)}</span><h4>${esc(gd.title)}</h4><ol class="steps">${gd.steps.map(s => `<li>${esc(s)}</li>`).join("")}</ol>${gd.note ? `<p class="note">${esc(gd.note)}</p>` : ""}
    ${gd.images.length ? `<div class="thumbs">${gd.images.map(u => `<button data-img="${esc(u)}"><img src="${esc(u)}" alt="Imagem do passo a passo" loading="lazy"></button>`).join("")}</div>` : ""}
    <div class="row">${gd.forClient ? `<button class="btn sm pri" data-copiaguia="${esc(gd.id)}">${ic("copy", 16)}Copiar para enviar ao cliente</button>` : ""}<button class="btn sm" data-guia="${esc(gd.id)}">Abrir guia</button></div></div>`;
}
function canaisMini() {
  const c = CANAIS_ENEL.slice(0, 3);
  return `<div class="canais mini">${c.map(x => `<a href="${x.href}" target="_blank" rel="noopener">${ic(x.href.startsWith("tel") ? "phone" : "msg", 16)}<span><b>${esc(x.valor)}</b><small>${esc(x.nome)}</small></span></a>`).join("")}</div>`;
}

// ---------- contatos Enel ----------
const match = (f: string, ...xs: string[]) => { const n = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); const t = n(f.trim()); return !t || xs.some(x => n(x).includes(t)); };

function enelView() {
  return `<section class="hero enel"><div><h1>${ic("bolt", 26)} Contatos Enel</h1><p>Dados de cada ponto para abrir chamado de falta de energia. Toque em um dado para copiar.</p></div></section>
  <div class="canais">${CANAIS_ENEL.map(x => `<a href="${x.href}" target="_blank" rel="noopener">${ic(x.href.startsWith("tel") ? "phone" : x.href.includes("wa.me") ? "msg" : "pin", 18)}<span><small>${esc(x.nome)}</small><b>${esc(x.valor)}</b><em>${esc(x.dica)}</em></span></a>`).join("")}</div>
  <div class="bar"><label class="srch">${ic("search", 16)}<input id="flt" value="${esc(filtroEnel)}" placeholder="Buscar ponto, UC, endereço…"></label>${admin() ? `<button class="btn pri" data-novoponto>${ic("plus", 16)}Novo ponto</button>` : ""}</div>
  <div class="grid" id="list">${pontosHtml()}</div>
  <p class="foot">Fonte dos telefones: <a href="https://www.enel.com.br/content/dam/enel-br/megamenu/diretrizes-para-gerenciamento-de-emergência-e-crise-no-sistema-elétrico/2026/20260827-plano-de-comunicacao-contingencias-enel-ce.pdf" target="_blank" rel="noopener">plano de comunicação da Enel Ceará</a> (agosto de 2026).</p>`;
}
function pontosHtml() {
  const l = pontos.filter(p => match(filtroEnel, p.local, p.uc, p.numCliente, p.cliente, p.doc, p.endereco));
  return l.map(p => pontoCard(p)).join("") || `<p class="empty">Nenhum ponto encontrado.</p>`;
}
function campo(rot: string, v: string, num = true) {
  return v ? `<button class="fld${num ? " num" : ""}" data-copy="${esc(v)}" title="Copiar ${esc(rot)}"><small>${esc(rot)}</small><b>${esc(v)}</b>${ic("copy", 14)}</button>`
    : `<div class="fld vazio"><small>${esc(rot)}</small><span>não consta</span></div>`;
}
function pontoCard(p: Ponto, mini = false) {
  const doc = p.doc.replace(/\D/g, "").length > 11 ? "CNPJ" : "CPF";
  return `<article class="ponto${mini ? " mini" : ""}">
    <header><span class="pi">${ic("bolt", 18)}</span><h3>${esc(p.local)}</h3>${!p.uc ? `<span class="tag warn">sem UC</span>` : ""}${admin() && !mini ? `<button class="ib" data-editponto="${esc(p.id)}" title="Editar">${ic("edit", 16)}</button>` : ""}</header>
    <div class="flds">${campo("Unidade consumidora", p.uc)}${campo("Nº do cliente", p.numCliente)}${campo("Titular", p.cliente, false)}${campo(doc, p.doc)}</div>
    ${p.endereco ? `<button class="addr" data-copy="${esc(p.endereco)}" title="Copiar endereço">${ic("pin", 15)}<span>${esc(p.endereco)}</span></button>` : ""}
    ${p.obs ? `<p class="obs">${esc(p.obs)}</p>` : ""}
    <button class="btn sm pri wide" data-chamado="${esc(p.id)}">${ic("copy", 16)}Copiar dados para o chamado</button></article>`;
}

// ---------- guias ----------
function guiasView() {
  return `<section class="hero guias"><div><h1>${ic("book", 26)} Guias passo a passo</h1><p>Como fazer cada processo. O assistente usa estes guias para responder.</p></div></section>
  ${admin() && perguntas.length ? `<section class="panel pend"><h2>${ic("msg")} Perguntas sem resposta <b class="cnt">${perguntas.length}</b></h2>
    ${perguntas.map(x => `<div class="prow"><div><b>${esc(x.q)}</b><small>${esc(x.name || x.by)} · ${new Date(x.at).toLocaleDateString("pt-BR")}</small></div><button class="btn sm pri" data-criardepergunta="${esc(x.id)}">Criar guia</button><button class="ib" data-apagapergunta="${esc(x.id)}" title="Apagar">${ic("trash", 16)}</button></div>`).join("")}</section>` : ""}
  <div class="bar"><label class="srch">${ic("search", 16)}<input id="flt" value="${esc(filtroGuia)}" placeholder="Buscar guia…"></label>${admin() ? `<button class="btn pri" data-novoguia>${ic("plus", 16)}Novo guia</button>` : ""}</div>
  <div class="glist" id="list">${guiasHtml()}</div>`;
}
function guiasHtml() {
  const l = guias.filter(gd => match(filtroGuia, gd.title, gd.cat, gd.tags, gd.steps.join(" ")));
  return l.map((gd, i) => `<button class="gcard" data-guia="${esc(gd.id)}" style="--d:${i * 40}ms"><span class="gi">${ic(gd.images.length ? "img" : "book", 20)}</span><span class="gt"><small>${esc(gd.cat)}${gd.forClient ? ` · <em>para o cliente</em>` : ""}</small><b>${esc(gd.title)}</b><small>${gd.steps.length} passos</small></span><span class="go">›</span></button>`).join("")
    || `<p class="empty">Nenhum guia encontrado.</p>`;
}

// ---------- janelas ----------
function dlg(html: string, wide = false) { const d = $<HTMLDialogElement>("#dlg"); d.className = wide ? "wide" : ""; d.innerHTML = `<button class="ib close" data-fechar title="Fechar">${ic("x")}</button>${html}`; if (!d.open) d.showModal(); return d; }
function abrirGuia(id: string) {
  const gd = guias.find(x => x.id === id); if (!gd) return;
  dlg(`<div class="gfull">${guiaInline(gd).replace(`<button class="btn sm" data-guia="${esc(gd.id)}">Abrir guia</button>`, admin() ? `<button class="btn sm" data-editguia="${esc(gd.id)}">${ic("edit", 16)}Editar</button>` : "")}</div>`, true);
}
function editarPonto(id?: string) {
  const p = pontos.find(x => x.id === id) || { id: "", local: "", uc: "", cliente: "", doc: "", numCliente: "", endereco: "", obs: "", order: (pontos.at(-1)?.order || 0) + 1 };
  const f = (k: keyof Ponto, l: string, ph = "") => `<label>${l}<input name="${k}" value="${esc(p[k])}" placeholder="${esc(ph)}"></label>`;
  const d = dlg(`<form class="frm" id="fp"><h2>${id ? "Editar ponto" : "Novo ponto"}</h2>${f("local", "Local", "Ex.: POP Brotas")}<div class="two">${f("uc", "Unidade consumidora")}${f("numCliente", "Nº do cliente")}</div>
    <div class="two">${f("cliente", "Titular (cliente na Enel)")}${f("doc", "CNPJ/CPF")}</div>${f("endereco", "Endereço")}<label>Observação<textarea name="obs" rows="2">${esc(p.obs)}</textarea></label>
    <div class="row end">${id ? `<button type="button" class="btn bad" data-apagaponto="${esc(id)}">${ic("trash", 16)}Excluir</button><span class="grow"></span>` : ""}<button type="button" class="btn" data-fechar>Cancelar</button><button class="btn pri">Salvar</button></div></form>`);
  $<HTMLFormElement>("#fp", d).onsubmit = async e => {
    e.preventDefault(); const v = Object.fromEntries(new FormData(e.target as HTMLFormElement)) as Record<string, string>;
    if (!v.local.trim()) return toast("Informe o local", true);
    const { id: _x, ...rest } = p; void _x;
    const nid = id || v.local.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") + "_" + Date.now().toString(36);
    try { await setDoc(doc(db, COL.enel, nid), { ...rest, ...Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x.trim()])), updatedAt: Date.now(), updatedBy: email() }); d.close(); toast("Ponto salvo"); } catch (er) { fail(er); }
  };
}
function editarGuia(id?: string, titulo = "") {
  const gd = guias.find(x => x.id === id) || { id: "", title: titulo, cat: "", tags: "", steps: [], note: "", images: [], forClient: false, order: (guias.at(-1)?.order || 0) + 1 };
  let imgs = [...gd.images];
  const d = dlg(`<form class="frm" id="fg"><h2>${id ? "Editar guia" : "Novo guia"}</h2>
    <label>Título<input name="title" value="${esc(gd.title)}" placeholder="Ex.: Trocar a senha do Wi-Fi do cliente" required></label>
    <div class="two"><label>Categoria<input name="cat" value="${esc(gd.cat)}" placeholder="Ex.: Central do Assinante" list="cats"></label><label class="chk"><input type="checkbox" name="forClient" ${gd.forClient ? "checked" : ""}> Guia para enviar ao cliente</label></div>
    <datalist id="cats">${[...new Set(guias.map(x => x.cat).filter(Boolean))].map(c => `<option value="${esc(c)}">`).join("")}</datalist>
    <label>Passos <small>(um por linha)</small><textarea name="steps" rows="7" required>${esc(gd.steps.join("\n"))}</textarea></label>
    <label>Observação final<textarea name="note" rows="2">${esc(gd.note)}</textarea></label>
    <label>Palavras que as pessoas usam para perguntar <small>(ajuda o assistente a achar este guia)</small><input name="tags" value="${esc(gd.tags)}" placeholder="Ex.: senha wifi, trocar senha, roteador"></label>
    <div class="imgs" id="imgs"></div><label class="btn sm"><input type="file" id="up" accept="image/*" multiple hidden>${ic("img", 16)}Adicionar imagem</label>
    <div class="row end">${id ? `<button type="button" class="btn bad" data-apagaguia="${esc(id)}">${ic("trash", 16)}Excluir</button><span class="grow"></span>` : ""}<button type="button" class="btn" data-fechar>Cancelar</button><button class="btn pri">Salvar</button></div></form>`, true);
  const pImgs = () => { $("#imgs", d).innerHTML = imgs.map((u, i) => `<span><img src="${esc(u)}" alt=""><button type="button" class="ib" data-rmimg="${i}" title="Tirar">${ic("x", 14)}</button></span>`).join(""); };
  pImgs();
  $("#imgs", d).onclick = e => { const b = (e.target as HTMLElement).closest<HTMLElement>("[data-rmimg]"); if (b) { imgs.splice(+b.dataset.rmimg!, 1); pImgs(); } };
  $<HTMLInputElement>("#up", d).onchange = async e => {
    const files = [...((e.target as HTMLInputElement).files || [])];
    for (const f of files) {
      try {
        const r = await fetch("/api/files", { method: "POST", headers: { Authorization: "Bearer " + (await user!.getIdToken()), "content-type": f.type || "application/octet-stream", "x-file-name": encodeURIComponent(f.name) }, body: f });
        if (!r.ok) throw new Error(await r.text());
        imgs.push("/_blob/" + (await r.json()).id); pImgs();
      } catch (er) { toast("Não foi possível enviar a imagem: " + ((er as Error).message || er), true); }
    }
  };
  $<HTMLFormElement>("#fg", d).onsubmit = async e => {
    e.preventDefault(); const fd = new FormData(e.target as HTMLFormElement); const s = (k: string) => String(fd.get(k) || "").trim();
    const steps = s("steps").split("\n").map(x => x.replace(/^\s*\d+[.)-]\s*/, "").trim()).filter(Boolean);
    if (!s("title") || !steps.length) return toast("Preencha o título e pelo menos um passo", true);
    const nid = id || "g_" + Date.now().toString(36);
    try {
      await setDoc(doc(db, COL.guias, nid), { title: s("title"), cat: s("cat") || "Geral", tags: s("tags"), steps, note: s("note"), images: imgs, forClient: fd.get("forClient") === "on", order: gd.order, updatedAt: Date.now(), updatedBy: email() });
      if (pendente) { await deleteDoc(doc(db, COL.perguntas, pendente)).catch(() => {}); pendente = ""; }
      d.close(); toast("Guia salvo");
    } catch (er) { fail(er); }
  };
}
let pendente = "";

// ---------- cliques ----------
document.addEventListener("click", async e => {
  const t = (e.target as HTMLElement).closest<HTMLElement>("button,[data-copy]"); if (!t) return;
  const d = t.dataset;
  if ("fechar" in d) { $<HTMLDialogElement>("#dlg").close(); return; }
  if (d.ask) { if (view !== "assistente") location.hash = "assistente"; ask(d.ask); }
  else if (d.copy) copy(d.copy, "Copiado: " + d.copy.slice(0, 40));
  else if (d.chamado) { const p = pontos.find(x => x.id === d.chamado); if (p) copy(textoChamado(p), "Dados copiados. Cole no chamado da Enel."); }
  else if (d.copiaguia) { const gd = guias.find(x => x.id === d.copiaguia); if (gd) copy(textoGuia(gd), "Passo a passo copiado. Cole no WhatsApp do cliente."); }
  else if (d.guia) abrirGuia(d.guia);
  else if (d.img) dlg(`<img class="zoom" src="${esc(d.img)}" alt="">`, true);
  else if ("novoponto" in d) editarPonto();
  else if (d.editponto) editarPonto(d.editponto);
  else if ("novoguia" in d) { pendente = ""; editarGuia(); }
  else if (d.editguia) { pendente = ""; editarGuia(d.editguia); }
  else if (d.apagaponto) { if (confirm("Excluir este ponto?")) { await deleteDoc(doc(db, COL.enel, d.apagaponto)).catch(fail); $<HTMLDialogElement>("#dlg").close(); } }
  else if (d.apagaguia) { if (confirm("Excluir este guia?")) { await deleteDoc(doc(db, COL.guias, d.apagaguia)).catch(fail); $<HTMLDialogElement>("#dlg").close(); } }
  else if (d.avisar) {
    (t as HTMLButtonElement).disabled = true;
    try { await addDoc(collection(db, COL.perguntas), { q: d.avisar, by: email(), name: me.nome || user?.displayName || "", at: Date.now() }); t.remove(); msgs.push({ from: "bot", html: `<p class="ok">Pedido enviado! O administrador vê a sua pergunta na aba Guias e cria o passo a passo.</p>` }); paintMsgs(); }
    catch (er) { (t as HTMLButtonElement).disabled = false; fail(er); }
  }
  else if (d.criardepergunta) { const x = perguntas.find(y => y.id === d.criardepergunta); pendente = x?.id || ""; editarGuia(undefined, x?.q || ""); }
  else if (d.apagapergunta) await deleteDoc(doc(db, COL.perguntas, d.apagapergunta)).catch(fail);
});
// clique fora da janela fecha
document.addEventListener("click", e => { const d = document.querySelector<HTMLDialogElement>("#dlg"); if (d?.open && e.target === d) d.close(); });

// ---------- dados ----------
/** Primeiro acesso de um administrador: grava os pontos do print e os guias iniciais. */
async function seed() {
  const m = doc(db, COL.meta, "seed");
  // já gravado antes (cópia guardada): não espera o servidor
  if ((await getDocFromCache(m).catch(() => null))?.exists()) return;
  if ((await getDoc(m)).exists()) return;
  const b = writeBatch(db), now = Date.now();
  for (const { id, ...p } of PONTOS) b.set(doc(db, COL.enel, id), { ...p, updatedAt: now, updatedBy: "sistema" });
  for (const { id, ...gd } of GUIAS) b.set(doc(db, COL.guias, id), { ...gd, updatedAt: now, updatedBy: "sistema" });
  b.set(m, { at: now, by: email() });
  await b.commit();
}
function listen() {
  let first = true;
  const again = () => { if (!first && view !== "assistente") paint(); };
  onSnapshot(collection(db, COL.enel), q => { pontos = q.docs.map(x => ({ ...(x.data() as any), id: x.id })).sort((a, b) => (a.order || 0) - (b.order || 0)); again(); }, er => toast("Sem acesso aos contatos: " + er.code, true));
  onSnapshot(collection(db, COL.guias), q => { guias = q.docs.map(x => ({ ...(x.data() as any), id: x.id })).sort((a, b) => (a.order || 0) - (b.order || 0)); again(); }, er => toast("Sem acesso aos guias: " + er.code, true));
  if (admin()) onSnapshot(collection(db, COL.perguntas), q => { perguntas = q.docs.map(x => ({ ...(x.data() as any), id: x.id })).sort((a, b) => b.at - a.at); if (!first) route(); });
  setTimeout(() => { first = false; route(); }, 0);
}

onAuthStateChanged(auth, async u => {
  if (!u) { location.replace("/?next=/ajuda"); return; }
  if (user) return;
  user = u;
  let d: any = null;
  try { const s = await getFast(doc(db, "users", email()), x => { const v = x.data() as any; if (!x.exists() || v?.active === false) location.replace("/"); else if (!!v?.admin !== !!me?.admin) location.reload(); }); d = s.exists() ? s.data() : null; } catch { d = null; }
  if (!d || d.active === false) { location.replace("/"); return; }
  me = d;
  if (admin()) await seed().catch(er => console.warn("seed", er));
  shell(); listen();
});
if (emulator) (window as any).__ajuda = { ask, get pontos() { return pontos; }, get guias() { return guias; } };
