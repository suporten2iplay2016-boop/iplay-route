import "./styles.css";
import "./base.css";
import { toggleDark } from "./theme";
import { navItems, mountBottomBar } from "./shell/shell";
import { registerSW } from "virtual:pwa-register";
import { openStore, type Col } from "./data/store";
import { S, U, Q, PLAN, saveU, saveQ, savePlan, setStore, store, LOC, TEAM, base, invalidateMatrix, matrix, regionsOf, openOsByLoc, TEAM_COLORS, serviceS, type View, type PlanRoute } from "./state";
import { initMap, renderMarkers, renderRoutes, applyBase, fitAll, flyTo, setFocus, setDrag, invalidate, map, editRoute, setEditRoute } from "./ui/map";
import { $, esc, ic, toast, formDialog, confirmDialog, copyText, download, today, sound, beep, type Field } from "./ui/dom";
import { generate, recompute, reoptimize, loadGeometry, savePlanToDb, assignOs, teamSlots, stopLoads, ensureMatrixFor } from "./plan";
import { detectLocs } from "./core/detect";
import { parseLatLon, locIdFromName, norm } from "./core/geo";
import { googleMapsLinks, fmtMin, fmtKm } from "./core/share";
import { fillMatrix, status as rtStatus, saveVia, loadVias } from "./services/routing";
import { migrate } from "./data/migrate";
import { TIPOS, PRIO, STAT, isOpen, DEFAULT_SERVICE_MIN, type OS } from "./data/types";
import { renderPublicRoute } from "./public";

registerSW({ immediate: true });

const app = $("#app");
let busy = false, multi = new Set<string>(), selLoc: string | null = null, F = { st: "", tm: "", loc: "", pr: "", q: "" }, locQ = "";
let syncState: "ok" | "off" | "loc" = "ok", matrixMsg = "", viaBusy = false;
let lastView = "", enterT: any = 0;

/* ---------------- layout ---------------- */
const NAV: [View, string, string][] = [["rotas", "Rotas", "route"], ["locs", "Locais", "pin"], ["os", "O.S.", "clip"], ["teams", "Equipes", "users"], ["hist", "Histórico", "gauge"], ["config", "Ajustes", "cog"]];
function shell() {
  app.innerHTML = `
  <aside class="sx mini" id="rside"><a class="sbrand" href="/" title="Início do Sistema iPlay"><img src="/img/icon.png" alt="iPlay"></a>
    <nav class="snav" id="rnav"></nav><div class="sgrow"></div>
    <div class="sfoot rfoot"><div class="sync" id="sync" title=""><i></i><span></span></div>
      <button class="tb" data-a="sound" title="Sons" id="sndb"></button>
      <button class="tb" data-a="theme" title="Modo claro ou escuro (vale no sistema todo)" id="thb"></button>
      <div class="who" id="who"></div></div></aside>
  <div class="body">
    <div class="pcol"><div class="phead"><nav class="rail" id="rail">${NAV.map(([k, n, i]) => `<button data-a="view" data-v="${k}" title="${n}">${n}</button>`).join("")}</nav></div>
    <section id="panel" aria-live="polite"></section></div>
    <div id="mapw"><div id="map"></div>
      <div class="mapbar">
        <div class="search">${ic("search")}<input id="q" placeholder="Pesquisar localidade… (Ctrl+K)" autocomplete="off"><div class="sres" id="qr" hidden></div></div>
        <div class="mapbtns">
          <div class="seg"><button data-a="base" data-v="ruas">Mapa</button><button data-a="base" data-v="sat">Satélite</button></div>
          <button class="mb" data-a="zin" title="Aproximar">${ic("plus")}</button>
          <button class="mb" data-a="zout" title="Afastar">${ic("minus")}</button>
          <button class="mb" data-a="fit" title="Ver todas as localidades">${ic("fit")}</button>
          <button class="mb" data-a="tlocs" title="Mostrar ou ocultar localidades">${ic("eye")}</button>
          <button class="mb" data-a="side" title="Resultado por equipe" id="sideb">${ic("panel")}</button>
        </div>
      </div>
      <div class="mapnote" id="mnote" hidden></div>
      <div class="mstrip" id="mstrip"></div>
      <div class="attr">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · © <a href="https://carto.com/attributions" target="_blank" rel="noopener">CARTO</a> · Esri · Leaflet</div>
    </div>
    <aside id="side"></aside>
  </div>`;
  initMap($("#map"), {
    click: (id, e) => clickLoc(id, e.originalEvent.ctrlKey || e.originalEvent.metaKey),
    lasso: ids => { if (U.view === "rotas") { ids.forEach(id => (Q.stops[id] ||= defaultCount(id))); clearPlan(); saveQ(); toast(ids.length + " localidade(s) adicionada(s)"); } else { ids.forEach(id => multi.add(id)); } draw(); },
    newAt: (lat, lon) => editLoc(null, { lat, lon }),
    moved: async (id, lat, lon) => {
      const l = LOC(id)!;
      if (await confirmDialog("Mover " + l.name + "?", `Nova posição: ${lat}, ${lon}. A distância pela estrada até as outras localidades será recalculada.`, "Salvar posição")) {
        await store.set("locs", id, { lat, lon, updatedAt: Date.now(), updatedBy: store.user?.email || "" }, true); toast("Posição salva");
      }
      setDrag(null); draw();
    },
    warn: m => { const n = $("#mnote"); n.hidden = !m; n.className = "mapnote"; n.textContent = m || ""; },
    via: async (key, li, via) => {
      const r = PLAN.routes.find(x => x.key === key), leg = r?.legs?.[li]; if (!r || !leg) return;
      const a = LOC(leg.a), b = LOC(leg.b); if (!a || !b) return;
      if (store.mode === "local") return toast("Trajeto preferido precisa do serviço de rotas (sistema online)", "warn");
      viaBusy = true; draw();
      try {
        await saveVia(store, a, b, via, store.user?.email || "");
        toast(via.length ? `Trajeto de ${a.name} até ${b.name} salvo para as próximas rotas` : `Trajeto padrão restaurado`);
        invalidateMatrix();
        for (const x of PLAN.routes) if (x.legs?.some(l => (l.a === a.id && l.b === b.id) || (l.a === b.id && l.b === a.id))) await loadGeometry(x);
        savePlan();
      } catch (e) { toast("Não foi possível calcular esse trajeto: " + (e as Error).message, "err"); }
      viaBusy = false; draw();
    },
  });
  bindSearch();
}

/* ---------------- render ---------------- */
let raf = 0, navHtml = "";
function draw() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; drawNow(); }); }
/** Administrador do Sistema iPlay (no modo local, sem login, a pessoa é dona de tudo). Equipes, Ajustes, exclusões e importações ficam só com ele. */
const isAdm = () => store.mode !== "firebase" || !!(S.users.find(u => u.id === store.user?.email.toLowerCase()) as any)?.admin;
const adm = (html: string) => (isAdm() ? html : "");
function drawNow() {
  if (U.view === "config" && !isAdm() && S.loaded.has("users")) U.view = "rotas";
  document.querySelectorAll<HTMLButtonElement>("#rail button").forEach(b => { b.classList.toggle("on", b.dataset.v === U.view); b.hidden = b.dataset.v === "config" && !isAdm(); });
  document.querySelectorAll<HTMLButtonElement>(".seg button").forEach(b => b.classList.toggle("on", b.dataset.v === U.map));
  $("#sndb").innerHTML = ic(sound.on ? "vol" : "mute"); $("#thb").innerHTML = ic(document.documentElement.dataset.theme === "dark" ? "sun" : "moon");
  const sy = $("#sync"); sy.className = "sync " + (syncState === "ok" ? "" : syncState);
  sy.querySelector("span")!.textContent = syncState === "loc" ? "Modo local (só neste computador)" : syncState === "off" ? "Sem conexão: alterações serão enviadas depois" : "Sincronizado";
  const u = store.user; $("#who").innerHTML = u && store.mode === "firebase" ? `${u.photo ? `<img src="${esc(u.photo)}" alt="">` : `<span class="av">${esc(u.name[0] || "?")}</span>`}<button class="tb" data-a="logout" title="Sair">${ic("out")}</button>` : "";
  const P = $("#panel"); const changed = lastView !== U.view; const st = changed ? 0 : P.scrollTop; lastView = U.view;
  P.innerHTML = ({ rotas: vRotas, locs: vLocs, os: vOS, teams: vTeams, hist: vHist, config: vConfig } as Record<View, () => string>)[U.view]();
  P.scrollTop = st;
  if (changed && !matchMedia("(prefers-reduced-motion: reduce)").matches) { P.classList.remove("enter"); void P.offsetWidth; P.classList.add("enter"); clearTimeout(enterT); enterT = setTimeout(() => P.classList.remove("enter"), 500); }
  // resultado por equipe: painel à direita só depois de gerar as rotas; os números ficam na faixa sobre o mapa
  const hasPlan = PLAN.routes.length > 0, sideOn = U.sideOpen && hasPlan;
  const side = $("#side"); side.classList.toggle("closed", !sideOn); if (sideOn) side.innerHTML = vSide();
  $("#sideb").hidden = !hasPlan; $("#sideb").classList.toggle("on", sideOn);
  $("#mstrip").innerHTML = vStrip();
  const meU = S.users.find(u => u.id === store.user?.email.toLowerCase()) as any;
  const nav = navItems(store.mode === "firebase" ? meU || { tools: ["rotas"] } : { tools: ["rotas"] }, "rotas", "", true);
  if (navHtml !== nav) { navHtml = nav; $("#rnav").innerHTML = nav; mountBottomBar(meU || { tools: ["rotas"] }, "rotas"); }
  renderMarkers(U.view === "rotas" ? "rotas" : U.view === "locs" ? "locs" : "other", U.view === "rotas" ? new Set(Object.keys(Q.stops)) : new Set([...multi, ...(selLoc ? [selLoc] : [])]));
  renderRoutes();
  const est = PLAN.routes.some(r => r.est || r.legs?.some(l => l.est));
  const n = $("#mnote");
  if (editRoute && PLAN.routes.some(r => r.key === editRoute)) { n.hidden = false; n.className = "mapnote edit"; n.innerHTML = viaBusy ? "<span>Calculando o trajeto pela estrada…</span>" : `<span><b>Ajustando trajeto:</b> clique sobre a linha e arraste o ponto até a estrada que a equipe usa. Clique no ponto para removê-lo.</span><button class="btn sm" data-a="editDone">Concluir</button>`; }
  else if (PLAN.routes.length && est) { n.hidden = false; n.className = "mapnote est"; n.textContent = "Atenção: trechos tracejados são estimativa em linha reta (serviço de rotas indisponível para eles). Não são trajetos reais."; }
  else if (n.classList.contains("est") || n.classList.contains("edit")) n.hidden = true;
  bindDrag();
}

const stepT = (n: string, t: string, d: string) => `<div class="sec-t"><span class="n">${n}</span><div><h3>${t}</h3><small>${d}</small></div></div>`;
const defaultCount = (id: string) => (openOsByLoc().get(id) || []).length || 1;
const estTag = (est: boolean) => est ? `<span class="tag est" title="Linha reta × 1,3 a 45 km/h">Estimado</span>` : `<span class="tag real" title="Distância e tempo pelas vias (OpenStreetMap)">Vias reais</span>`;

/* ---------- Rotas ---------- */
function vRotas() {
  const ids = Object.keys(Q.stops).filter(LOC), tot = ids.reduce((s, i) => s + Q.stops[i], 0), slots = teamSlots();
  const act = S.teams.filter(t => t.ativa !== false);
  return `<h2>Rotas do dia</h2><p class="mu" style="margin:4px 0 0">Monte as rotas das equipes a partir das localidades ou das O.S. pendentes.</p>
  ${stepT("1", "Onde vamos atender?", "Clique no mapa, use Shift + arrastar para várias, cole texto ou use as O.S.")}
  <div class="row"><button class="btn sec sm" data-a="useOs">${ic("clip", 15)} Usar O.S. pendentes</button><button class="btn sec sm" data-a="pasteBox">Colar lista</button><button class="btn sec sm" data-a="file">${ic("up", 15)} Arquivo</button></div>
  <div id="pbox" hidden style="margin-top:8px"><textarea class="i" id="pt" rows="4" placeholder="Cole aqui as O.S. do IXC (uma por linha) ou nomes de localidades…"></textarea><button class="btn sm" style="margin-top:6px" data-a="paste">Reconhecer localidades</button></div>
  <select class="i" style="margin-top:8px" data-ch="addStop"><option value="">＋ Adicionar localidade…</option>${S.locs.filter(l => !Q.stops[l.id]).sort((a, b) => a.name.localeCompare(b.name, "pt")).map(l => `<option value="${esc(l.id)}">${esc(l.name)}</option>`).join("")}</select>
  ${ids.length ? `<div class="row" style="margin-top:10px">${ids.map(i => `<span class="chip">${esc(LOC(i)!.name)} <span class="stepper" style="border:0"><button data-a="stopN" data-id="${esc(i)}" data-d="-1" style="width:20px;height:20px;background:none">−</button><b style="min-width:16px">${Q.stops[i]}</b><button data-a="stopN" data-id="${esc(i)}" data-d="1" style="width:20px;height:20px;background:none">+</button></span><button data-a="rmStop" data-id="${esc(i)}" title="Remover">×</button></span>`).join("")}</div>
    <div class="row" style="margin-top:6px"><small class="g1">${ids.length} localidade(s) · ${tot} O.S. · atendimento estimado ${fmtMin(Object.values(stopLoads()).reduce((a, s) => a + s.serviceS, 0) / 60)}</small><button class="btn ghost sm" data-a="clrAll">Limpar</button></div>`
    : `<div class="empty" style="margin-top:10px">Nenhuma parada ainda. Clique em uma localidade no mapa para começar.</div>`}
  ${stepT("2", "Equipes e saída", act.length ? "Escolha as equipes cadastradas ou informe só a quantidade" : "Quantidade de equipes e ponto de partida")}
  ${act.length ? `<div class="stack">${act.map(t => `<label class="chk"><input type="checkbox" data-ch="pickTeam" value="${esc(t.id)}" ${Q.teams.includes(t.id) ? "checked" : ""}><span class="dot" style="background:${esc(t.color || "#888")}"></span>${esc(t.nome)} <small>sai de ${esc(LOC(t.start || "")?.name || base()?.name || "")}</small></label>`).join("")}</div>` : ""}
  ${Q.teams.length ? "" : `<div class="row" style="margin-top:10px"><span class="g1">Equipes em campo</span><span class="stepper"><button data-a="k" data-d="-1">−</button><b>${Q.k}</b><button data-a="k" data-d="1">+</button></span></div>
  <label class="f">Ponto de partida<select data-ch="start">${S.locs.map(l => `<option value="${esc(l.id)}" ${Q.start === l.id ? "selected" : ""}>${esc(l.name)}${l.base ? " (sede)" : ""}</option>`).join("")}</select></label>`}
  <label class="chk" style="margin-top:10px"><input type="checkbox" data-ch="ret" ${Q.ret ? "checked" : ""}> Retornar ao ponto de partida</label>
  ${stepT("3", "Gerar", "Sequência e divisão calculadas por tempo de estrada")}
  <button class="btn w" data-a="gen" ${busy || !ids.length ? "disabled" : ""}>${busy ? '<span class="spin" style="width:18px;height:18px;border-width:2px"></span> Calculando…' : slots.length > 1 ? `Gerar rotas para ${Math.min(slots.length, ids.length)} equipes` : "Gerar rota otimizada"}</button>
  ${!busy && !ids.length ? `<p class="mu" style="text-align:center;font-size:12.5px;margin:6px 0 0">Escolha ao menos uma parada para gerar a rota.</p>` : ""}
  ${PLAN.routes.length ? `<div class="row" style="margin-top:14px"><h3 class="g1">Resultado</h3><button class="btn ghost sm" data-a="clrPlan">Limpar do mapa</button></div>${PLAN.routes.map(routeCard).join("")}
    <div class="card noprint" style="margin-top:10px"><div class="row"><button class="btn navy sm" data-a="savePlan">${ic("save", 15)} ${PLAN.routes.every(r => r.savedId) ? "Salvo" : "Salvar e compartilhar"}</button>${PLAN.routes.some(r => r.team) ? `<button class="btn sec sm" data-a="assign">Atribuir O.S. às equipes</button>` : ""}<button class="btn sec sm" data-a="print">${ic("print", 15)} Imprimir</button><button class="btn sec sm" data-a="csvPlan">${ic("dl", 15)} CSV</button></div></div>` : ""}`;
}

function routeCard(r: PlanRoute, ri: number) {
  const est = r.est || !!r.legs?.some(l => l.est), os = r.units.reduce((a, u) => a + u.os, 0), d = (r.mOrig ?? 0) - r.m;
  const legM = (i: number) => { const ids = [r.start, ...r.units.map(u => u.loc), r.start]; const L2 = r.legs?.[i] || matrix().leg(ids[i], ids[i + 1]); return `${fmtKm(L2.m)} · ${fmtMin(L2.s / 60)}${L2.est ? " (est.)" : ""}${(L2 as any).via?.length ? " · trajeto marcado" : ""}`; };
  return `<div class="card rc" style="--c:${esc(r.color)}" data-route="${ri}">
    <div class="row"><span class="dot" style="background:${esc(r.color)}"></span><b class="g1">${esc(r.name)}</b>${estTag(est)}<button class="ib" data-a="focusRoute" data-i="${ri}" title="Ver só esta rota">${ic("eye", 14)}</button></div>
    <div class="big">${fmtKm(r.m)} · ${fmtMin((r.s + r.serviceS) / 60)}</div>
    <small>${fmtMin(r.s / 60)} de deslocamento + ${fmtMin(r.serviceS / 60)} de atendimento · ${os} O.S. · ${r.units.length} parada(s) · ${r.ret ? "ida e volta" : "só ida"}${r.mOrig != null ? (d > 50 ? ` · <b>economia de ${fmtKm(d)}</b> sobre a ordem digitada` : " · já era a melhor ordem") : ""}</small>
    <ol class="stops" data-ri="${ri}">
      <li style="background:none"><span class="num" style="background:#1F1A6E">S</span><span class="g1">${esc(LOC(r.start)?.name || "")}</span></li>
      ${r.units.map((u, i) => `<li draggable="true" data-ri="${ri}" data-i="${i}"><span class="num" style="background:${esc(r.color)}">${i + 1}</span><span class="g1"><b>${esc(LOC(u.loc)?.name || "?")}</b> <small>· ${u.os} O.S. · ${legM(i)}</small></span>
        <button class="ib" data-a="mv" data-ri="${ri}" data-i="${i}" data-d="-1" title="Subir">↑</button><button class="ib" data-a="mv" data-ri="${ri}" data-i="${i}" data-d="1" title="Descer">↓</button>
        ${PLAN.routes.length > 1 ? `<select class="ib" style="width:auto;padding:0 2px" data-ch="moveTo" data-ri="${ri}" data-i="${i}" title="Passar para outra equipe"><option value="">⇄</option>${PLAN.routes.map((o, oi) => oi === ri ? "" : `<option value="${oi}">${esc(o.name)}</option>`).join("")}</select>` : ""}</li>`).join("")}
      ${r.ret ? `<li style="background:none"><span class="num" style="background:#1F1A6E">S</span><span class="g1">Retorno · <small>${legM(r.units.length)}</small></span></li>` : ""}
    </ol>
    <div class="row noprint" style="margin-top:8px">
      <button class="btn sec sm" data-a="gmaps" data-i="${ri}">${ic("nav", 15)} Google Maps</button>
      <button class="btn sec sm" data-a="share" data-i="${ri}">${ic("share", 15)} Compartilhar</button>
      <button class="btn ${editRoute === r.key ? "navy" : "sec"} sm" data-a="editVia" data-i="${ri}" title="Marcar a estrada que a equipe usa">${ic("edit", 15)} ${editRoute === r.key ? "Ajustando…" : "Ajustar trajeto"}</button>
      <button class="btn ghost sm" data-a="reopt" data-i="${ri}" title="Recalcular a melhor ordem desta rota">${ic("refresh", 15)} Reotimizar</button>
    </div></div>`;
}

/* ---------- Localidades ---------- */
function vLocs() {
  const reg = regionsOf(), regs = [...new Map([...reg.values()].map(r => [r.id, r])).values()].sort((a, b) => a.name.localeCompare(b.name, "pt"));
  const q = norm(locQ), list = [...S.locs].filter(l => !q || norm(l.name).includes(q)).sort((a, b) => (a.base ? -1 : b.base ? 1 : a.name.localeCompare(b.name, "pt")));
  const osBy = openOsByLoc(), sel = selLoc ? LOC(selLoc) : null;
  return `<h2>Localidades</h2><p class="mu" style="margin:4px 0 10px">${S.locs.length - 1} localidades e a sede. Clique com o botão direito no mapa para cadastrar no ponto exato.</p>
  <div class="row"><button class="btn sm" data-a="newLoc">${ic("plus", 15)} Nova localidade</button>${adm(`<button class="btn sec sm" data-a="impLocs">${ic("up", 15)} Importar CSV</button>`)}<button class="btn ghost sm" data-a="expLocs">${ic("dl", 15)} Exportar</button></div>
  ${sel ? `<div class="card" style="margin-top:12px;border-color:#0050ff66"><div class="row"><b class="g1">${esc(sel.name)}</b><button class="ib" data-a="unsel">${ic("x", 14)}</button></div>
    <small>${sel.lat.toFixed(6)}, ${sel.lon.toFixed(6)} · ${sel.base ? "Sede (ponto de partida padrão)" : esc(reg.get(sel.id)?.name || "")} · ${(osBy.get(sel.id) || []).length} O.S. aberta(s)</small>
    <div class="row" style="margin-top:8px"><button class="btn sec sm" data-a="editLoc" data-id="${esc(sel.id)}">${ic("edit", 14)} Editar</button><button class="btn sec sm" data-a="dragLoc" data-id="${esc(sel.id)}">${ic("pin", 14)} Arrastar no mapa</button><button class="btn sec sm" data-a="newOs" data-loc="${esc(sel.id)}">＋ O.S. aqui</button>${sel.base ? "" : adm(`<button class="btn danger sm" data-a="delLoc" data-id="${esc(sel.id)}">${ic("trash", 14)}</button>`)}</div></div>` : ""}
  ${multi.size ? `<div class="card" style="margin-top:8px"><div class="row"><b class="g1">${multi.size} selecionada(s)</b><button class="btn sm" data-a="multiToRoute">Montar rota</button><button class="btn sec sm" data-a="multiRegion">Definir região</button><button class="ib" data-a="multiClr">${ic("x", 14)}</button></div></div>` : ""}
  <div class="sec-t"><h3 class="g1">Regiões</h3>${adm(`<button class="btn ghost sm" data-a="newRegion">＋ Região</button>`)}</div>
  <div class="row">${regs.map(r => `<button class="chip" style="border:0;cursor:pointer;${U.hiddenRegions.includes(r.id) ? "opacity:.45" : ""}" data-a="togReg" data-id="${esc(r.id)}" title="Mostrar ou ocultar"><span class="dot" style="background:${esc(r.color)}"></span>${esc(r.name)}</button>`).join("")}</div>
  <small>Regiões automáticas juntam localidades a até 5 km. Crie regiões com nome e selecione localidades (Ctrl + clique ou Shift + arrastar) para fixá-las.</small>
  <input class="i" style="margin-top:14px" placeholder="Filtrar a lista…" data-in="locQ" value="${esc(locQ)}">
  <div style="margin-top:8px">${list.map(l => `<div class="card clk row" data-a="selLoc" data-id="${esc(l.id)}" style="padding:9px 12px"><span class="dot" style="background:${l.base ? "#1F1A6E" : esc(reg.get(l.id)?.color || "#888")}"></span><span class="g1"><b>${esc(l.name)}</b><br><small>${l.lat.toFixed(5)}, ${l.lon.toFixed(5)}${(osBy.get(l.id) || []).length ? ` · ${(osBy.get(l.id) || []).length} O.S.` : ""}</small></span><button class="ib" data-a="editLoc" data-id="${esc(l.id)}" title="Editar">${ic("edit", 14)}</button></div>`).join("")}</div>`;
}

/* ---------- O.S. ---------- */
function vOS() {
  const a = S.os.filter(o => (!F.st || (F.st === "abertas" ? isOpen(o) : o.status === F.st)) && (!F.tm || (F.tm === "-" ? !o.equipe : o.equipe === F.tm)) && (!F.loc || o.loc === F.loc) && (!F.pr || o.prio === F.pr) &&
    (!F.q || norm(`${o.num} ${o.cliente} ${o.ref} ${o.obs} ${LOC(o.loc)?.name}`).includes(norm(F.q))))
    .sort((x, y) => String(x.num).localeCompare(String(y.num), "pt", { numeric: true }));
  const sel = (k: keyof typeof F, opts: [string, string][], all: string) => `<select class="i" data-ch="F" data-k="${k}"><option value="">${all}</option>${opts.map(([v, n]) => `<option value="${esc(v)}" ${F[k] === v ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>`;
  return `<h2>Ordens de serviço</h2><p class="mu" style="margin:4px 0 10px">${S.os.filter(isOpen).length} abertas de ${S.os.length}. As O.S. pendentes podem montar a rota do dia.</p>
  <div class="row"><button class="btn sm" data-a="newOs">${ic("plus", 15)} Nova O.S.</button><button class="btn sec sm" data-a="useOs">Montar rota com pendentes</button><button class="btn ghost sm" data-a="impOs">${ic("up", 15)} Importar CSV</button><button class="btn ghost sm" data-a="expOs">${ic("dl", 15)} Exportar</button></div>
  <input class="i" style="margin-top:10px" placeholder="Buscar por número, cliente, endereço…" data-in="Fq" value="${esc(F.q)}">
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:6px">${sel("st", [["abertas", "Abertas"], ...STAT.map(s => [s, s] as [string, string])], "Todos os status")}${sel("tm", [["-", "Sem equipe"], ...S.teams.map(t => [t.id, t.nome] as [string, string])], "Todas as equipes")}${sel("loc", S.locs.map(l => [l.id, l.name] as [string, string]), "Todas as localidades")}${sel("pr", PRIO.map(p => [p, p] as [string, string]), "Todas as prioridades")}</div>
  <div style="margin-top:10px">${a.map(o => `<div class="card clk" data-a="editOs" data-id="${esc(o.id)}"><div class="row"><b class="g1">#${esc(o.num)} · ${esc(o.cliente)}</b><span class="tag p-${esc(o.prio)}">${esc(o.prio)}</span></div>
    <small>${esc(LOC(o.loc)?.name || "Localidade removida")}${o.ref ? " · " + esc(o.ref) : ""}</small>
    <div class="row" style="margin-top:6px"><span class="tag">${esc(o.tipo)}</span><span class="tag s-${esc(String(o.status).split(" ")[0])}">${esc(o.status)}</span><span class="tag">${esc(TEAM(o.equipe)?.nome || "Sem equipe")}</span><span class="g1"></span><button class="ib" data-a="locOs" data-id="${esc(o.loc)}" title="Ver no mapa">${ic("pin", 14)}</button>${adm(`<button class="ib" data-a="delOs" data-id="${esc(o.id)}" title="Excluir">${ic("trash", 14)}</button>`)}</div></div>`).join("") || `<div class="empty">Nenhuma O.S. ${S.os.length ? "com estes filtros" : "cadastrada"}.</div>`}</div>
  <small style="display:block;margin-top:10px">CSV com cabeçalho: número; cliente; localidade; endereço; tipo; prioridade; equipe; status; obs (mesmo formato do sistema anterior).</small>`;
}

/* ---------- Equipes ---------- */
function vTeams() {
  const by = new Map<string, OS[]>(); S.os.filter(isOpen).forEach(o => o.equipe && by.set(o.equipe, [...(by.get(o.equipe) || []), o]));
  return `<h2>Equipes</h2><p class="mu" style="margin:4px 0 10px">Equipes cadastradas aparecem na geração de rotas com nome, cor e ponto de partida próprios.</p>
  ${adm(`<button class="btn sm" data-a="newTeam">${ic("plus", 15)} Nova equipe</button>`)}
  <div style="margin-top:10px">${S.teams.map(t => `<div class="card rc" style="--c:${esc(t.color || "#888")}"><div class="row"><span class="dot" style="background:${esc(t.color || "#888")}"></span><b class="g1">${esc(t.nome)}</b>${t.ativa === false ? '<span class="tag">Inativa</span>' : ""}${adm(`<button class="ib" data-a="editTeam" data-id="${esc(t.id)}">${ic("edit", 14)}</button><button class="ib" data-a="delTeam" data-id="${esc(t.id)}">${ic("trash", 14)}</button>`)}</div>
    <small>${esc(t.membros || "Integrantes não informados")} · sai de ${esc(LOC(t.start || "")?.name || base()?.name || "")} · ${(by.get(t.id) || []).length} O.S. aberta(s)</small></div>`).join("") || `<div class="empty">Nenhuma equipe cadastrada. Sem cadastro, informe só a quantidade de equipes na tela de rotas.</div>`}</div>`;
}

/* ---------- Histórico ---------- */
function vHist() {
  const days = [...new Set(S.routes.map(r => r.date))].sort().reverse().slice(0, 30);
  return `<h2>Rotas salvas</h2><p class="mu" style="margin:4px 0 10px">Rotas gravadas por qualquer pessoa da equipe, por dia.</p>
  ${days.map(d => { const rs = S.routes.filter(r => r.date === d); return `<div class="card"><div class="row"><b class="g1">${d.split("-").reverse().join("/")}</b><small>${rs.length} rota(s) · ${fmtKm(rs.reduce((a, r) => a + r.km * 1000, 0))}</small><button class="btn sec sm" data-a="loadDay" data-d="${esc(d)}">Abrir</button></div>
    ${rs.map(r => `<div class="row" style="margin-top:6px"><span class="dot" style="background:${esc(r.color)}"></span><span class="g1">${esc(r.name)} · ${r.order.length} paradas · ${fmtKm(r.km * 1000)} · ${fmtMin(r.travelMin + r.serviceMin)}${r.estimated ? " · <b>estimado</b>" : ""}</span><button class="ib" data-a="copyLink" data-id="${esc(r.id)}" title="Copiar link">${ic("share", 14)}</button>${adm(`<button class="ib" data-a="delRoute" data-id="${esc(r.id)}" title="Excluir">${ic("trash", 14)}</button>`)}</div>`).join("")}</div>`; }).join("") || `<div class="empty">Nenhuma rota salva ainda.</div>`}`;
}

/* ---------- Ajustes ---------- */
function vConfig() {
  const M = matrix(), ids = S.locs.map(l => l.id), miss = M.missing(ids).length, pairs = ids.length * (ids.length - 1);
  let real = 0; for (const a of ids) for (const b of ids) if (a !== b && M.hasReal(a, b)) real++;
  const me = S.users.find(u => u.id === store.user?.email.toLowerCase());
  return `<h2>Ajustes</h2>
  <div class="sec-t"><h3>Tempo de atendimento por tipo</h3></div><small>Entra no tempo total da equipe e no equilíbrio da divisão.</small>
  <table class="t" style="margin-top:6px">${[...TIPOS].map(t => `<tr><td>${esc(t)}</td><td style="width:110px"><input class="i" type="number" min="0" step="5" data-ch="svc" data-k="${esc(t)}" value="${S.settings.serviceMin[t] ?? DEFAULT_SERVICE_MIN[t]}"></td><td style="width:36px">min</td></tr>`).join("")}
  <tr><td>Parada sem O.S. cadastrada</td><td><input class="i" type="number" min="0" step="5" data-ch="svc" data-k="__default" value="${S.settings.serviceDefaultMin}"></td><td>min</td></tr></table>
  <div class="sec-t"><h3>Distâncias pela estrada</h3></div>
  <div class="card"><div class="row"><b class="g1">${real} de ${pairs} pares calculados</b>${estTag(miss > 0)}</div>
    <div class="bar" style="margin:8px 0"><i style="width:${pairs ? (100 * real) / pairs : 100}%;background:var(--ok)"></i></div>
    <small>${matrixMsg || (rtStatus.last ? (rtStatus.last.ok ? "Último cálculo: " + rtStatus.last.provider : "Serviço de rotas indisponível: " + rtStatus.last.msg) : "Calculado automaticamente ao cadastrar ou mover localidades.")}</small>
    <div class="row" style="margin-top:8px"><button class="btn sec sm" data-a="fillMatrix" ${store.mode === "local" ? "disabled" : ""}>${ic("refresh", 15)} Calcular pares que faltam</button></div></div>
  ${store.mode === "firebase" ? `<div class="sec-t"><h3>Acesso</h3></div><small>Só os e-mails desta lista entram no sistema.</small>
  ${S.users.map(u => `<div class="row" style="margin-top:6px"><span class="g1">${esc(u.nome || u.id)} <small>${esc(u.id)}${u.admin ? " · administrador" : ""}</small></span>${me?.admin && u.id !== me.id ? `<button class="ib" data-a="delUser" data-id="${esc(u.id)}">${ic("trash", 14)}</button>` : ""}</div>`).join("")}
  ${me?.admin ? `<button class="btn sec sm" style="margin-top:8px" data-a="newUser">＋ Autorizar e-mail</button>` : ""}` : ""}
  <div class="sec-t"><h3>Cópia de segurança</h3></div>
  <div class="row"><button class="btn sec sm" data-a="backup">${ic("dl", 15)} Baixar cópia (JSON)</button><button class="btn sec sm" data-a="impLegacy">${ic("up", 15)} Importar do sistema anterior</button></div>
  <small>A importação aceita o texto copiado do console do navegador (iplay_db e iplay_q) ou uma cópia JSON deste sistema. Nada é apagado: registros com o mesmo id são atualizados.</small>
  <div class="sec-t"><h3>Sobre</h3></div><small>iPlay Route ${esc(__VERSION__)} · Dados: ${store.mode === "firebase" ? "Firebase (compartilhado)" : "modo local"} · Mapas © OpenStreetMap, CARTO, Esri · Rotas: OSRM e OpenRouteService.</small>`;
}

/* ---------- Painel lateral ---------- */
function vStrip() {
  const R = PLAN.routes, km = R.reduce((a, r) => a + r.m, 0), tr = R.reduce((a, r) => a + r.s, 0), sv = R.reduce((a, r) => a + r.serviceS, 0);
  const est = R.some(r => r.est || r.legs?.some(l => l.est)), selOs = Object.values(Q.stops).reduce((a, n) => a + n, 0);
  const K = (l: string, v: string, e = false) => `<div class="kpi ${e ? "est" : ""}"><b>${v}</b><small>${l}</small></div>`;
  return K("Localidades", String(S.locs.filter(l => !l.base).length)) + K("O.S. selecionadas", String(selOs)) +
    K("Equipes disponíveis", String(S.teams.filter(t => t.ativa !== false).length || Q.k)) + K("O.S. abertas", String(S.os.filter(o => ["Pendente", "Planejada", "Em execução"].includes(o.status)).length)) +
    K(R.length ? `Distância e tempo${est ? " (est.)" : ""}` : "Distância e tempo", R.length ? `${fmtKm(km)} · ${fmtMin((tr + sv) / 60)}` : "–", est);
}
function vSide() {
  const R = PLAN.routes;
  const maxT = Math.max(1, ...R.map(r => r.s + r.serviceS));
  return `<div class="row" style="margin-bottom:10px"><h3 class="g1">Resultado por equipe</h3><button class="ib" data-a="side" title="Fechar">${ic("x")}</button></div>
  ${R.map((r, i) => `<div style="margin-bottom:10px"><div class="row"><span class="dot" style="background:${esc(r.color)}"></span><b class="g1">${esc(r.name)}</b><small>${r.units.reduce((a, u) => a + u.os, 0)} O.S. · ${fmtKm(r.m)}</small></div>
    <div class="bar" style="margin-top:4px"><i style="width:${(100 * (r.s + r.serviceS)) / maxT}%;background:${esc(r.color)}"></i></div><small>${fmtMin((r.s + r.serviceS) / 60)} (${fmtMin(r.s / 60)} estrada + ${fmtMin(r.serviceS / 60)} atendimento)</small>
    <button class="btn ghost sm" style="float:right;margin-top:-4px" data-a="focusRoute" data-i="${i}">ver</button></div>`).join("")}
    ${R.length > 1 ? `<small>Diferença entre a jornada maior e a menor: ${fmtMin((Math.max(...R.map(r => r.s + r.serviceS)) - Math.min(...R.map(r => r.s + r.serviceS))) / 60)}.</small>` : ""}
  <h3 style="margin:18px 0 8px">O.S. abertas</h3>
  ${["Pendente", "Planejada", "Em execução"].map(s => `<div class="row"><span class="g1">${s}</span><b>${S.os.filter(o => o.status === s).length}</b></div>`).join("")}`;
}

/* ---------------- ações ---------------- */
function clearPlan() { PLAN.routes = []; savePlan(); }
async function clickLoc(id: string, ctrl: boolean) {
  if (editRoute) return;
  if (U.view === "rotas") { Q.stops[id] ? delete Q.stops[id] : (Q.stops[id] = defaultCount(id)); clearPlan(); saveQ(); beep("click"); }
  else if (ctrl) { multi.has(id) ? multi.delete(id) : multi.add(id); }
  else { if (U.view !== "locs") U.view = "locs"; selLoc = id; setFocus(id); }
  draw();
}

function editLoc(id: string | null, pre: Partial<{ lat: number; lon: number }> = {}) {
  const l = id ? LOC(id)! : null;
  const regs = S.regions.map(r => [r.id, r.name] as [string, string]);
  formDialog(l ? "Editar localidade" : "Nova localidade", [
    { k: "name", l: "Nome", req: true },
    { k: "lat", l: "Latitude (pode colar “lat, lon” do Google Maps)", req: true },
    { k: "lon", l: "Longitude" },
    ...(regs.length && !l?.base ? [{ k: "region", l: "Região", t: "select", o: [["", "Automática (até 5 km)"], ...regs] } as Field] : []),
  ], { name: l?.name ?? "", lat: l?.lat ?? pre.lat ?? "", lon: l?.lon ?? pre.lon ?? "", region: l?.region ?? "" }, async v => {
    const c = parseLatLon(v.lat, v.lon); if (!c) return "Coordenadas inválidas";
    const name = v.name.trim(); if (!name) return "Informe o nome";
    if (S.locs.some(x => x.id !== id && norm(x.name) === norm(name))) return "Já existe uma localidade com este nome";
    let k = id || locIdFromName(name); if (!id) while (LOC(k)) k += "_";
    const moved = !l || l.lat !== c[0] || l.lon !== c[1];
    await store.set("locs", k, { name, lat: c[0], lon: c[1], ...(l?.base ? { base: true } : {}), ...(v.region !== undefined ? { region: v.region || "" } : {}), updatedAt: Date.now(), updatedBy: store.user?.email || "" }, true);
    toast(l ? "Localidade atualizada" : "Localidade cadastrada"); selLoc = k;
    if (moved) setTimeout(bgMatrix, 800);
  });
}

async function delLoc(id: string) {
  const l = LOC(id)!, os = S.os.filter(o => o.loc === id), tm = S.teams.filter(t => t.start === id);
  if (l.base) return toast("A sede não pode ser excluída", "err");
  if (os.length) return toast(`Há ${os.length} O.S. nesta localidade. Mude ou exclua as O.S. antes.`, "err");
  if (tm.length) return toast(`A equipe ${tm[0].nome} sai desta localidade. Altere a equipe antes.`, "err");
  if (PLAN.routes.some(r => r.start === id || r.units.some(u => u.loc === id)) || Q.stops[id] || Q.start === id) return toast("A localidade está na rota atual. Remova-a da rota antes.", "err");
  if (!(await confirmDialog("Excluir " + l.name + "?", "As coordenadas serão removidas do cadastro. Esta ação não pode ser desfeita.", "Excluir", true))) return;
  await store.batch([{ col: "locs", id, del: true }, { col: "matrix", id, del: true }]);
  selLoc = null; toast("Localidade excluída");
}

function editOs(id?: string, pre: Partial<OS> = {}) {
  const o = id ? S.os.find(x => x.id === id)! : null;
  formDialog(o ? "Editar O.S. #" + o.num : "Nova O.S.", [
    { k: "num", l: "Número da O.S.", req: true }, { k: "cliente", l: "Cliente", req: true },
    { k: "loc", l: "Localidade", t: "select", o: [...S.locs].sort((a, b) => a.name.localeCompare(b.name, "pt")).map(l => [l.id, l.name]) },
    { k: "ref", l: "Endereço ou referência" }, { k: "tipo", l: "Tipo de serviço", t: "select", o: TIPOS.map(t => [t, t]) },
    { k: "prio", l: "Prioridade", t: "select", o: PRIO.map(t => [t, t]) }, { k: "equipe", l: "Equipe responsável", t: "select", o: [["", "— sem equipe —"], ...S.teams.map(t => [t.id, t.nome] as [string, string])] },
    { k: "status", l: "Status", t: "select", o: STAT.map(t => [t, t]) }, { k: "ixc", l: "Número no IXC (opcional)" }, { k: "obs", l: "Observações", t: "area" },
  ], { prio: "Média", status: "Pendente", tipo: "Instalação", ...(o || pre) }, async v => {
    if (S.os.some(x => x.id !== id && String(x.num) === v.num)) return "Já existe uma O.S. com este número";
    const data = { ...v, updatedAt: Date.now(), updatedBy: store.user?.email || "", ...(o ? {} : { createdAt: Date.now() }) };
    await store.set("os", id || store.newId(), data, true); toast(o ? "O.S. atualizada" : "O.S. cadastrada");
  });
}

function editTeam(id?: string) {
  const t = id ? TEAM(id)! : null;
  formDialog(t ? "Editar equipe" : "Nova equipe", [
    { k: "nome", l: "Nome da equipe", req: true }, { k: "membros", l: "Integrantes (separados por vírgula)" },
    { k: "start", l: "Ponto de partida", t: "select", o: S.locs.map(l => [l.id, l.name + (l.base ? " (sede)" : "")]) },
    { k: "color", l: "Cor no mapa", t: "color" }, { k: "ativa", l: "Equipe ativa", t: "check" },
  ], { start: base()?.id, color: TEAM_COLORS[S.teams.length % 8], ativa: true, ...(t || {}) }, async v => {
    const k = id || locIdFromName(v.nome).replace(/^s_/, "t_");
    if (!id && TEAM(k)) return "Já existe uma equipe com este nome";
    await store.set("teams", k, { ...v, ativa: !!v.ativa }, true); toast(t ? "Equipe atualizada" : "Equipe cadastrada");
  });
}

async function afterGenerate(fit = true) {
  draw(); renderRoutes(fit);
  for (const r of PLAN.routes) { await loadGeometry(r); draw(); }
  renderRoutes(fit);
}

function routeText(r: PlanRoute) {
  const lines = [`*${r.name}* · ${PLAN.date.split("-").reverse().join("/")}`, `${fmtKm(r.m)} · ${fmtMin((r.s + r.serviceS) / 60)} (${fmtMin(r.s / 60)} estrada)${r.est ? " · ESTIMADO" : ""}`, `Saída: ${LOC(r.start)?.name}`];
  r.units.forEach((u, i) => { const os = S.os.filter(o => o.loc === u.loc && isOpen(o) && (!r.team || !o.equipe || o.equipe === r.team)).slice(0, u.os); lines.push(`${i + 1}. ${LOC(u.loc)?.name} (${u.os} O.S.)${os.length ? ": " + os.map(o => "#" + o.num + " " + o.cliente).join(", ") : ""}`); });
  if (r.ret) lines.push("Retorno: " + LOC(r.start)?.name);
  const pts = [r.start, ...r.units.map(u => u.loc), ...(r.ret ? [r.start] : [])].map(id => LOC(id)!);
  googleMapsLinks(pts, true).forEach((l, i, a) => lines.push(`Navegação${a.length > 1 ? ` (parte ${i + 1}/${a.length})` : ""}: ${l}`));
  return lines.join("\n");
}

function csvEsc(v: unknown) { const s = String(v ?? ""); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }

const A: Record<string, (el: HTMLElement) => unknown> = {
  view: el => { U.view = el.dataset.v as View; saveU(); selLoc = null; setFocus(null); setDrag(null); draw(); },
  side: () => { U.sideOpen = !U.sideOpen; saveU(); draw(); invalidate(); },
  theme: () => { toggleDark(); applyBase(); draw(); },
  sound: () => { sound.on = !sound.on; try { localStorage.setItem("iplay.sound", sound.on ? "1" : "0"); } catch { /* */ } beep("ok"); draw(); },
  logout: async () => { if (await confirmDialog("Sair?", "Você precisará entrar com a conta Google de novo.", "Sair")) await store.signOut(); },
  base: el => { U.map = el.dataset.v as "ruas" | "sat"; saveU(); applyBase(); draw(); },
  zin: () => map.zoomIn(), zout: () => map.zoomOut(), fit: () => fitAll(),
  tlocs: () => { U.showLocs = !U.showLocs; saveU(); draw(); },
  // rotas
  useOs: () => { const c: Record<string, number> = {}; S.os.filter(o => o.status === "Pendente" && LOC(o.loc)).forEach(o => (c[o.loc] = (c[o.loc] || 0) + 1)); if (!Object.keys(c).length) return toast("Não há O.S. pendentes", "warn"); Q.stops = c; clearPlan(); saveQ(); U.view = "rotas"; saveU(); toast(Object.values(c).reduce((a, n) => a + n, 0) + " O.S. pendentes em " + Object.keys(c).length + " localidades"); draw(); },
  pasteBox: () => { const b = $("#pbox"); b.hidden = !b.hidden; if (!b.hidden) $("#pt").focus(); },
  paste: () => { const r = detectLocs(($("#pt") as HTMLTextAreaElement).value, S.locs); const n = Object.values(r).reduce((a, x) => a + x, 0); if (!n) return toast("Nenhuma localidade cadastrada foi encontrada no texto", "err"); for (const [k, v] of Object.entries(r)) Q.stops[k] = (Q.stops[k] || 0) + v; clearPlan(); saveQ(); toast(n + " O.S. reconhecida(s)"); draw(); },
  file: () => pickFile(".csv,.txt,text/plain,text/csv", async f => { const r = detectLocs(await f.text(), S.locs), n = Object.values(r).reduce((a, x) => a + x, 0); if (!n) return toast("Nenhuma localidade cadastrada foi encontrada no arquivo", "err"); for (const [k, v] of Object.entries(r)) Q.stops[k] = (Q.stops[k] || 0) + v; clearPlan(); saveQ(); toast(n + " O.S. reconhecida(s) no arquivo"); draw(); }),
  stopN: el => { const id = el.dataset.id!; Q.stops[id] = Math.max(1, (Q.stops[id] || 1) + +el.dataset.d!); clearPlan(); saveQ(); draw(); },
  rmStop: el => { delete Q.stops[el.dataset.id!]; clearPlan(); saveQ(); draw(); },
  clrAll: () => { Q.stops = {}; clearPlan(); saveQ(); draw(); },
  clrPlan: () => { clearPlan(); draw(); },
  k: el => { Q.k = Math.max(1, Math.min(8, Q.k + +el.dataset.d!)); saveQ(); draw(); },
  gen: async () => {
    busy = true; draw();
    try { const r = await generate(); if (r.est) toast("Parte dos trechos sem dado real: valores marcados como estimados" + (r.err ? ` (${r.err})` : ""), "warn", 6000); else toast("Rotas geradas"); await afterGenerate(); }
    catch (e) { toast((e as Error).message, "err"); }
    busy = false; draw();
  },
  mv: el => { const r = PLAN.routes[+el.dataset.ri!], i = +el.dataset.i!, j = i + +el.dataset.d!; if (!r || j < 0 || j >= r.units.length) return; [r.units[i], r.units[j]] = [r.units[j], r.units[i]]; r.mOrig = undefined; recompute(r); savePlan(); afterGenerate(false); },
  reopt: el => { const r = PLAN.routes[+el.dataset.i!]; reoptimize(r); savePlan(); toast("Ordem recalculada"); afterGenerate(false); },
  editVia: el => { const r = PLAN.routes[+el.dataset.i!]; if (!r) return; setEditRoute(editRoute === r.key ? null : r.key); if (editRoute) renderRoutes(true, r.key); draw(); },
  editDone: () => { setEditRoute(null); draw(); },
  focusRoute: el => { renderRoutes(true, PLAN.routes[+el.dataset.i!]?.key); setTimeout(() => renderRoutes(false), 6000); },
  gmaps: el => { const r = PLAN.routes[+el.dataset.i!]; const pts = [r.start, ...r.units.map(u => u.loc), ...(r.ret ? [r.start] : [])].map(id => LOC(id)!); const ls = googleMapsLinks(pts, false); ls.forEach(l => window.open(l, "_blank", "noopener")); if (ls.length > 1) toast(`Rota aberta em ${ls.length} partes (limite de paradas do Google Maps)`, "warn"); },
  share: async el => { const r = PLAN.routes[+el.dataset.i!]; let txt = routeText(r); if (store.mode === "firebase") { if (!r.savedId) await savePlanToDb(); txt += `\nAcompanhar: ${location.origin}/?r=${r.savedId}`; } copyText(txt); draw(); },
  savePlan: async () => { await savePlanToDb(); toast("Rotas salvas. Todos da equipe podem ver no Histórico."); draw(); },
  assign: async () => { if (!PLAN.routes.every(r => r.savedId)) await savePlanToDb(); if (!(await confirmDialog("Atribuir O.S.?", "As O.S. pendentes das paradas passam para a equipe de cada rota, com status Planejada.", "Atribuir"))) return; const n = await assignOs(); toast(n + " O.S. atribuída(s)"); },
  print: () => { U.sideOpen = false; draw(); setTimeout(() => { renderRoutes(true); setTimeout(() => window.print(), 600); }, 300); },
  csvPlan: () => { const rows = [["equipe", "ordem", "localidade", "os", "latitude", "longitude"]]; PLAN.routes.forEach(r => r.units.forEach((u, i) => { const l = LOC(u.loc)!; rows.push([r.name, String(i + 1), l.name, String(u.os), String(l.lat), String(l.lon)]); })); download(`rotas-${PLAN.date}.csv`, rows.map(r => r.map(csvEsc).join(";")).join("\n")); },
  // localidades
  newLoc: () => editLoc(null), editLoc: el => editLoc(el.dataset.id!), delLoc: el => delLoc(el.dataset.id!),
  selLoc: el => { selLoc = el.dataset.id!; setFocus(selLoc); flyTo(selLoc); draw(); },
  unsel: () => { selLoc = null; setFocus(null); setDrag(null); draw(); },
  dragLoc: el => { setDrag(el.dataset.id!); flyTo(el.dataset.id!, 15); toast("Arraste o ponto no mapa até a posição correta", "warn"); draw(); },
  multiClr: () => { multi.clear(); draw(); },
  multiToRoute: () => { multi.forEach(id => (Q.stops[id] ||= defaultCount(id))); multi.clear(); clearPlan(); saveQ(); U.view = "rotas"; saveU(); draw(); },
  multiRegion: () => { if (!S.regions.length) return toast("Crie uma região primeiro", "warn"); formDialog("Definir região", [{ k: "r", l: "Região", t: "select", o: [["", "Automática"], ...S.regions.map(r => [r.id, r.name] as [string, string])] }], {}, async v => { await store.batch([...multi].map(id => ({ col: "locs" as Col, id, data: { region: v.r }, merge: true }))); multi.clear(); toast("Região definida"); }); },
  newRegion: () => formDialog("Nova região", [{ k: "name", l: "Nome", req: true }, { k: "color", l: "Cor", t: "color" }], { color: "#7A3FF2" }, async v => { await store.set("regions", locIdFromName(v.name).replace(/^s_/, "r_"), v); toast("Região criada. Selecione localidades e use “Definir região”."); }),
  togReg: el => { const id = el.dataset.id!; U.hiddenRegions = U.hiddenRegions.includes(id) ? U.hiddenRegions.filter(x => x !== id) : [...U.hiddenRegions, id]; saveU(); draw(); },
  impLocs: () => pickFile(".csv,text/csv", async f => {
    const rows = parseCsv(await f.text()); if (rows.length < 2) return toast("Arquivo vazio", "err");
    const h = rows[0].map(norm), ix = (...k: string[]) => h.findIndex(x => k.some(y => x.startsWith(y)));
    const ni = ix("nome", "localidade", "name"), la = ix("lat"), lo = ix("lon", "lng");
    if (ni < 0 || la < 0) return toast("O CSV precisa das colunas nome, latitude e longitude", "err");
    let ok = 0, bad = 0, dup = 0; const ops: any[] = [];
    for (const r of rows.slice(1)) { const c = parseLatLon(r[la], lo >= 0 ? r[lo] : undefined), name = (r[ni] || "").trim(); if (!c || !name) { bad++; continue; } if (S.locs.some(l => norm(l.name) === norm(name))) { dup++; continue; } let k = locIdFromName(name); while (LOC(k) || ops.some(o => o.id === k)) k += "_"; ops.push({ col: "locs", id: k, data: { name, lat: c[0], lon: c[1], updatedAt: Date.now() } }); ok++; }
    if (ops.length) await store.batch(ops);
    toast(`${ok} importada(s)${dup ? ` · ${dup} já existiam` : ""}${bad ? ` · ${bad} inválida(s)` : ""}`); setTimeout(bgMatrix, 800);
  }),
  expLocs: () => download("localidades.csv", [["id", "nome", "latitude", "longitude", "regiao"], ...S.locs.map(l => [l.id, l.name, String(l.lat), String(l.lon), regionsOf().get(l.id)?.name || (l.base ? "Sede" : "")])].map(r => r.map(csvEsc).join(";")).join("\n")),
  // O.S.
  newOs: el => editOs(undefined, el.dataset.loc ? { loc: el.dataset.loc } : {}), editOs: el => editOs(el.dataset.id!),
  delOs: async el => { const o = S.os.find(x => x.id === el.dataset.id)!; if (await confirmDialog(`Excluir O.S. #${o.num}?`, o.cliente, "Excluir", true)) { await store.del("os", o.id); toast("O.S. excluída"); } },
  locOs: el => { flyTo(el.dataset.id!); setFocus(el.dataset.id!); draw(); },
  impOs: () => pickFile(".csv,text/csv", async f => {
    const rows = parseCsv(await f.text()); if (rows.length < 2) return toast("Arquivo vazio", "err");
    const h = rows[0].map(norm), ix = (...k: string[]) => h.findIndex(x => k.some(y => x.startsWith(y)));
    const X = { num: ix("numero", "num", "os"), cl: ix("cliente", "nome"), lo: ix("local"), rf: ix("end", "ref"), ti: ix("tipo", "serv"), pr: ix("prio"), eq: ix("equipe"), st: ix("status", "situ"), ob: ix("obs") };
    const pick = (a: readonly string[], v: string, d: string) => a.find(x => norm(x) === norm(v)) || d; let ok = 0, bad = 0; const ops: any[] = [];
    for (const c of rows.slice(1)) { const g = (k: keyof typeof X) => (X[k] >= 0 ? c[X[k]] || "" : ""); const l = S.locs.find(x => norm(x.name) === norm(g("lo"))), t = S.teams.find(x => norm(x.nome) === norm(g("eq"))); if (!l || !g("num")) { bad++; continue; }
      ops.push({ col: "os", id: store.newId() + ok, data: { num: g("num"), cliente: g("cl"), loc: l.id, ref: g("rf"), tipo: pick(TIPOS, g("ti"), "Outros serviços"), prio: pick(PRIO, g("pr"), "Média"), equipe: t ? t.id : "", status: pick(STAT, g("st"), "Pendente"), obs: g("ob"), createdAt: Date.now() } }); ok++; }
    if (ops.length) await store.batch(ops); toast(ok + " importada(s)" + (bad ? ` · ${bad} ignorada(s) (localidade não encontrada ou sem número)` : ""));
  }),
  expOs: () => download("ordens-de-servico.csv", [["numero", "cliente", "localidade", "endereco", "tipo", "prioridade", "equipe", "status", "obs", "ixc"], ...S.os.map(o => [o.num, o.cliente, LOC(o.loc)?.name || "", o.ref || "", o.tipo, o.prio, TEAM(o.equipe)?.nome || "", o.status, o.obs || "", o.ixc || ""])].map(r => r.map(csvEsc).join(";")).join("\n")),
  // equipes
  newTeam: () => editTeam(), editTeam: el => editTeam(el.dataset.id!),
  delTeam: async el => { const t = TEAM(el.dataset.id!)!; const n = S.os.filter(o => o.equipe === t.id && isOpen(o)).length; if (n) return toast(`A equipe tem ${n} O.S. aberta(s). Reatribua antes de excluir.`, "err"); if (await confirmDialog("Excluir " + t.nome + "?", "As rotas já salvas continuam no histórico.", "Excluir", true)) { await store.del("teams", t.id); Q.teams = Q.teams.filter(x => x !== t.id); saveQ(); toast("Equipe excluída"); } },
  // histórico
  loadDay: el => { const d = el.dataset.d!, rs = S.routes.filter(r => r.date === d); PLAN.date = d; PLAN.routes = rs.map((r: any) => ({ key: r.id, name: r.name, team: r.team || undefined, color: r.color, start: r.start, ret: r.ret, units: r.units || r.order.map((loc: string) => ({ loc, os: r.stops?.[loc] || 1 })), m: r.km * 1000, s: r.travelMin * 60, serviceS: r.serviceMin * 60, est: r.estimated, savedId: r.id })); PLAN.routes.forEach(recompute); PLAN.routes.forEach((r, i) => (r.savedId = rs[i].id)); savePlan(); U.view = "rotas"; saveU(); afterGenerate(); },
  copyLink: el => copyText(`${location.origin}/?r=${el.dataset.id}`),
  delRoute: async el => { if (await confirmDialog("Excluir rota salva?", "O link compartilhado deixa de funcionar.", "Excluir", true)) await store.del("routes", el.dataset.id!); },
  // ajustes
  fillMatrix: () => bgMatrix(true),
  newUser: () => formDialog("Autorizar e-mail", [{ k: "email", l: "E-mail Google", req: true }, { k: "nome", l: "Nome" }, { k: "admin", l: "Administrador (pode autorizar outras pessoas)", t: "check" }], {}, async v => { const e = v.email.toLowerCase().trim(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return "E-mail inválido"; await store.set("users", e, { nome: v.nome, admin: !!v.admin, active: true, tools: ["rotas", "tarefas", "ajuda"] }, true); toast("Acesso liberado para " + e); }),
  delUser: async el => { if (await confirmDialog("Remover acesso?", el.dataset.id!, "Remover", true)) await store.del("users", el.dataset.id!); },
  backup: () => download(`iplay-route-copia-${today()}.json`, JSON.stringify({ app: "iplay-route", at: new Date().toISOString(), locs: S.locs, os: S.os, teams: S.teams, regions: S.regions, routes: S.routes, settings: S.settings }, null, 1), "application/json"),
  impLegacy: () => formDialog("Importar dados", [{ k: "t", l: "Cole o texto copiado do console ou o conteúdo da cópia JSON", t: "area" }], {}, async v => importData(v.t)),
};

async function importData(text: string): Promise<string | void> {
  let j: any; try { j = JSON.parse(text.trim()); } catch { return "Texto inválido: cole exatamente o que foi copiado"; }
  let locs: any[], os: any[], teams: any[], extra: { col: Col; id: string; data: any }[] = [];
  if (j.app === "iplay-route") { locs = j.locs; os = j.os; teams = j.teams; extra = [...(j.regions || []).map((r: any) => ({ col: "regions", id: r.id, data: r })), ...(j.routes || []).map((r: any) => ({ col: "routes", id: r.id, data: r }))]; }
  else { const m = migrate({ db: typeof j.db === "string" ? j.db : JSON.stringify(j.db ?? j), q: typeof j.q === "string" ? j.q : j.q ? JSON.stringify(j.q) : null }); locs = m.locs; os = m.os; teams = m.teams; if (Object.keys(m.selection.stops).length) { Object.assign(Q, { stops: m.selection.stops, k: m.selection.k, start: m.selection.start, ret: m.selection.ret }); saveQ(); } }
  const strip = ({ id, ...rest }: any) => rest;
  await store.batch([...locs.map(l => ({ col: "locs" as Col, id: l.id, data: strip(l), merge: true })), ...os.map(o => ({ col: "os" as Col, id: o.id, data: strip(o), merge: true })), ...teams.map(t => ({ col: "teams" as Col, id: t.id, data: strip(t), merge: true })), ...extra.map(e => ({ ...e, data: strip(e.data), merge: true }))]);
  toast(`Importado: ${locs.length} localidades, ${os.length} O.S., ${teams.length} equipes`); setTimeout(bgMatrix, 800);
}

function parseCsv(text: string): string[][] {
  const rows = text.replace(/^﻿/, "").split(/\r?\n/).filter(x => x.trim()); if (!rows.length) return [];
  const sep = rows[0].split(";").length > rows[0].split(",").length ? ";" : ",";
  return rows.map(r => { const o: string[] = []; let c = "", q = false; for (let i = 0; i < r.length; i++) { const ch = r[i]; if (ch === '"') { if (q && r[i + 1] === '"') { c += '"'; i++; } else q = !q; } else if (ch === sep && !q) { o.push(c); c = ""; } else c += ch; } o.push(c); return o.map(x => x.trim()); });
}

function pickFile(accept: string, cb: (f: File) => void) { const i = document.createElement("input"); i.type = "file"; i.accept = accept; i.onchange = () => i.files?.[0] && cb(i.files[0]); i.click(); }

let filling = false;
async function bgMatrix(manual = false) {
  if (filling || store.mode === "local" || !S.locs.length) return;
  const miss = matrix().missing(S.locs.map(l => l.id)).length; if (!miss) { if (manual) toast("Todos os pares já estão calculados"); return; }
  filling = true; matrixMsg = "Calculando distâncias pela estrada…"; draw();
  try { const n = await fillMatrix(store, S.locs, matrix(), (d, t) => { matrixMsg = `Calculando distâncias pela estrada… ${d}/${t}`; draw(); }); matrixMsg = ""; if (manual || n) toast(`${n} pares calculados pelas vias reais`); }
  catch (e) { matrixMsg = "Serviço de rotas indisponível agora (" + (e as Error).message + "). Os pares que faltam aparecem como estimados."; if (manual) toast(matrixMsg, "err", 6000); }
  filling = false; invalidateMatrix(); draw();
}

/* ---------------- eventos ---------------- */

document.addEventListener("pointerdown", e => {
  const b = (e.target as HTMLElement).closest(".btn,.mb,.ib") as HTMLElement | null;
  if (!b || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const r = b.getBoundingClientRect(), d = Math.max(r.width, r.height), x = document.createElement("span");
  x.className = "rip"; x.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
  b.appendChild(x); setTimeout(() => x.remove(), 600);
});
document.addEventListener("click", e => {
  const el = (e.target as HTMLElement).closest<HTMLElement>("[data-a]"); if (!el || el.tagName === "SELECT") return;
  const f = A[el.dataset.a!]; if (f) { e.preventDefault(); Promise.resolve(f(el)).catch(x => toast(String((x as Error).message || x), "err")); }
});
document.addEventListener("change", e => {
  const el = e.target as HTMLInputElement & HTMLSelectElement; const k = el.dataset.ch; if (!k) return;
  if (k === "addStop" && el.value) { Q.stops[el.value] = defaultCount(el.value); clearPlan(); saveQ(); flyTo(el.value, 12); }
  else if (k === "start") { Q.start = el.value; clearPlan(); saveQ(); }
  else if (k === "ret") { Q.ret = el.checked ? 1 : 0; clearPlan(); saveQ(); }
  else if (k === "pickTeam") { Q.teams = el.checked ? [...Q.teams, el.value] : Q.teams.filter(x => x !== el.value); clearPlan(); saveQ(); }
  else if (k === "F") { (F as any)[el.dataset.k!] = el.value; }
  else if (k === "svc") { const n = Math.max(0, +el.value || 0); if (el.dataset.k === "__default") S.settings.serviceDefaultMin = n; else S.settings.serviceMin[el.dataset.k!] = n; store.set("settings", "geral", S.settings); toast("Tempo atualizado"); }
  else if (k === "moveTo" && el.value !== "") { const from = PLAN.routes[+el.dataset.ri!], to = PLAN.routes[+el.value], [u] = from.units.splice(+el.dataset.i!, 1); to.units.push(u); reoptimize(to); recompute(from); savePlan(); toast(`${LOC(u.loc)?.name} passou para ${to.name}`); afterGenerate(false); return; }
  draw();
});
document.addEventListener("input", e => {
  const el = e.target as HTMLInputElement; const k = el.dataset.in; if (!k) return;
  if (k === "locQ") locQ = el.value; if (k === "Fq") F.q = el.value;
  const pos = el.selectionStart; drawNow(); const n = document.querySelector<HTMLInputElement>(`[data-in="${k}"]`); if (n) { n.focus(); n.setSelectionRange(pos, pos); }
});
window.addEventListener("keydown", (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); $("#q")?.focus(); } if (e.key === "Escape") { selLoc = null; setFocus(null); setDrag(null); multi.clear(); draw(); } });

/* arrastar paradas para reordenar */
function bindDrag() {
  let src: HTMLElement | null = null;
  document.querySelectorAll<HTMLElement>("ol.stops li[draggable]").forEach(li => {
    li.ondragstart = e => { src = li; li.classList.add("drag"); e.dataTransfer!.effectAllowed = "move"; };
    li.ondragend = () => { li.classList.remove("drag"); document.querySelectorAll(".over").forEach(x => x.classList.remove("over")); };
    li.ondragover = e => { e.preventDefault(); li.classList.add("over"); };
    li.ondragleave = () => li.classList.remove("over");
    li.ondrop = e => {
      e.preventDefault(); if (!src || src === li) return;
      const fr = PLAN.routes[+src.dataset.ri!], to = PLAN.routes[+li.dataset.ri!], [u] = fr.units.splice(+src.dataset.i!, 1);
      to.units.splice(+li.dataset.i!, 0, u); fr.mOrig = to.mOrig = undefined; recompute(fr); if (to !== fr) recompute(to); savePlan(); afterGenerate(false);
    };
  });
}

/* pesquisa */
function bindSearch() {
  const q = $("#q") as HTMLInputElement, r = $("#qr"); let act = 0, res: string[] = [];
  const show = () => { const v = norm(q.value); res = v ? S.locs.filter(l => norm(l.name).includes(v)).sort((a, b) => +!norm(a.name).startsWith(v) - +!norm(b.name).startsWith(v)).slice(0, 7).map(l => l.id) : []; act = 0;
    r.hidden = !res.length; r.innerHTML = res.map((id, i) => `<button class="${i === act ? "act" : ""}" data-id="${esc(id)}">${ic("pin", 15)}${esc(LOC(id)!.name)}<small style="margin-left:auto">${Q.stops[id] ? "na rota" : ""}</small></button>`).join(""); };
  const go = (id: string) => { q.value = ""; r.hidden = true; flyTo(id); setFocus(id); if (U.view === "rotas") { if (!Q.stops[id]) { Q.stops[id] = defaultCount(id); clearPlan(); saveQ(); } } else { selLoc = id; if (U.view !== "locs") { U.view = "locs"; saveU(); } } draw(); setTimeout(() => { setFocus(null); draw(); }, 2500); };
  q.oninput = show;
  q.onkeydown = e => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { act = (act + (e.key === "ArrowDown" ? 1 : res.length - 1)) % Math.max(1, res.length); r.querySelectorAll("button").forEach((b, i) => b.classList.toggle("act", i === act)); e.preventDefault(); } if (e.key === "Enter" && res[act]) go(res[act]); if (e.key === "Escape") { q.value = ""; r.hidden = true; } };
  r.onclick = e => { const b = (e.target as HTMLElement).closest<HTMLElement>("button"); if (b) go(b.dataset.id!); };
  q.onblur = () => setTimeout(() => (r.hidden = true), 150);
}

/* ---------------- início ---------------- */
function loginScreen(err = "") {
  $("#boot").hidden = true; app.hidden = true;
  let d = document.querySelector<HTMLElement>(".login"); if (!d) { d = document.createElement("div"); d.className = "login"; document.body.append(d); }
  d.innerHTML = `<div class="box"><img src="/img/logo.png" alt="iPlay Telecom"><h2 style="margin-top:14px">Sistema iPlay · Rotas</h2><p>Roteirização das equipes técnicas</p>${err ? `<p style="color:var(--bad)">${esc(err)}</p>` : ""}<button class="btn w" id="gin">Entrar com Google</button></div>`;
  $("#gin").onclick = async () => { try { await store.signIn(); } catch (e) { loginScreen("Não foi possível entrar: " + ((e as Error).message || e)); } };
}

let started = false;
const unsubs: (() => void)[] = [];
function startData() {
  if (started) return; started = true;
  document.querySelector(".login")?.remove(); $("#boot").hidden = true; app.hidden = false;
  shell(); draw();
  const cols: Col[] = ["locs", "os", "teams", "matrix", "routes", "regions", "settings", "users"];
  for (const c of cols) unsubs.push(store.watch(c, docs => {
    if (c === "settings") { loadVias(docs); invalidateMatrix(); const g = docs.find(d => d.id === "geral"); if (g) S.settings = { serviceMin: { ...DEFAULT_SERVICE_MIN, ...g.serviceMin }, serviceDefaultMin: g.serviceDefaultMin ?? 30 }; }
    else (S as any)[c] = docs;
    if (c === "locs" || c === "matrix") invalidateMatrix();
    if (c === "locs") { S.locs.sort((a, b) => a.name.localeCompare(b.name, "pt")); }
    const first = !S.loaded.has(c); S.loaded.add(c);
    if (c === "locs" && first && !S.locs.length && store.mode === "firebase") seedFirst();
    if ((c === "locs" || c === "matrix") && S.loaded.has("locs") && S.loaded.has("matrix")) { clearTimeout((bgMatrix as any).t); (bgMatrix as any).t = setTimeout(bgMatrix, 1500); }
    if (c === "users" && first && store.mode === "firebase" && store.user && !S.users.some(u => u.id === store.user!.email.toLowerCase()))
      store.set("users", store.user.email.toLowerCase(), { nome: store.user.name, admin: true }).catch(() => { /* só o administrador principal consegue */ });
    syncState = store.mode === "local" ? "loc" : navigator.onLine ? "ok" : "off";
    draw();
    if (c === "locs" && first && PLAN.routes.length) afterGenerate(false);
  }, e => { const msg = String((e as any)?.code || e); if (msg.includes("permission")) loginScreen("Seu e-mail ainda não está autorizado. Peça ao administrador para liberar o acesso."); else toast("Erro no banco: " + msg, "err"); }));
  addEventListener("online", () => { syncState = "ok"; draw(); }); addEventListener("offline", () => { syncState = "off"; draw(); });
}

/** Primeiro acesso a um banco vazio: grava as 30 localidades originais sem nenhuma alteração. */
async function seedFirst() {
  const m = migrate();
  await store.batch(m.locs.map(({ id, ...rest }) => ({ col: "locs" as Col, id, data: rest })));
  toast("As 30 localidades originais foram gravadas no banco");
}

(async () => {
  const pub = new URLSearchParams(location.search).get("r");
  try {
    const s = await openStore(signedIn => {
      if (pub) return;
      if (signedIn) startData(); else { started = false; unsubs.splice(0).forEach(f => f()); loginScreen(); }
    });
    setStore(s);
    if (pub) { $("#boot").hidden = true; app.hidden = false; await renderPublicRoute(app, s, pub); }
  } catch (e) { $("#boot").innerHTML = `<p>Não foi possível iniciar: ${esc((e as Error).message)}</p>`; }
})();

// usados por depuração no console
Object.assign(window as any, { iplay: { S, Q, PLAN, ensureMatrixFor, stopLoads, serviceS } });
