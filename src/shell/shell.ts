// Menu do Sistema iPlay, igual em todas as ferramentas: lateral no computador, barra embaixo no celular.
// As Tarefas desenham o próprio menu lateral com a mesma estrutura (tarefas.html) e usam daqui só a barra do celular.
import "./shell.css";
import { TOOLS, canUse } from "../tasks/common";

type Me = { tools?: string[]; admin?: boolean } | null | undefined;
const svg = (d: string, s = 20) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
export const HOME_ICON = "M3 11 12 4l9 7M5 10v10h5v-6h4v6h5V10";
const USERS = "M16 20v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM21 20v-1a4 4 0 0 0-3-3.9M15.5 4.1a3.5 3.5 0 0 1 0 6.8";
const PAINT = "M12 22a10 10 0 1 1 10-10c0 2.8-2.2 4-4 4h-2a2 2 0 0 0-1.4 3.4A1.7 1.7 0 0 1 12 22zM7.5 11h.01M10.5 7h.01M15 7.5h.01";
/** Nome curto para a barra do celular. */
const short = (n: string) => (n === "Central de ajuda" ? "Ajuda" : n);

/** Itens do menu. `here` = ferramenta aberta ("inicio" no Início); `kids` = subitens dela (HTML de <a>/<button>). */
export function navItems(me: Me, here: string, kids = "", toolsOnly = false) {
  const item = (id: string, href: string, name: string, d: string) =>
    `<a class="si ${id === here ? "on" : ""}" href="${href}" title="${name}">${svg(d)}<span>${name}</span></a>${id === here && kids ? `<div class="kids">${kids}</div>` : ""}`;
  const tools = TOOLS.filter(t => canUse(me, t.id)).map(t => item(t.id, t.href, t.name, t.icon)).join("");
  const adm = me?.admin ? `<div class="ssec">Administração</div>${item("usuarios", "/#usuarios", "Usuários e acessos", USERS)}` : "";
  const look = canUse(me, "tarefas") && here !== "tarefas" ? item("aparencia", "/tarefas#config", "Aparência e avisos", PAINT) : "";
  return item("inicio", "/", "Início", HOME_ICON) + tools + (toolsOnly ? "" : (adm || look ? (adm || `<div class="ssec">Ajustes</div>`) + look : ""));
}

/** Menu lateral completo (computador). `foot` = conteúdo do rodapé (pessoa, sair, etc.). */
export function sideNav(me: Me, here: string, o: { kids?: string; foot?: string; sub?: string; mini?: boolean } = {}) {
  return `<aside class="sx${o.mini ? " mini" : ""}"><a class="sbrand" href="/" title="Início do Sistema iPlay"><img src="/img/${o.mini ? "icon.png" : "logo_white.png"}" alt="iPlay">${o.mini ? "" : `<span>${o.sub || "Sistema iPlay · Suporte interno"}</span>`}</a>
  <nav class="snav">${navItems(me, here, o.mini ? "" : o.kids, o.mini)}</nav><div class="sgrow"></div><div class="sfoot">${o.foot || ""}</div></aside>`;
}

/** Barra de ferramentas do celular (fica escondida no computador). */
export function bottomBar(me: Me, here: string) {
  const b = (id: string, href: string, name: string, d: string) => `<a class="${id === here ? "on" : ""}" href="${href}">${svg(d, 22)}<span>${short(name)}</span></a>`;
  return `<nav class="sxb" aria-label="Ferramentas">${b("inicio", "/", "Início", HOME_ICON)}${TOOLS.filter(t => canUse(me, t.id)).map(t => b(t.id, t.href, t.name, t.icon)).join("")}</nav>`;
}

/** Coloca a barra do celular direto no <body> (fora de elementos com animação, que prenderiam o position:fixed). */
export function mountBottomBar(me: Me, here: string) {
  document.querySelector("body > .sxb")?.remove();
  document.body.insertAdjacentHTML("beforeend", bottomBar(me, here));
}
