// Itens compartilhados entre o Sistema iPlay e as ferramentas.

/** Nome das coleções do Tasks no Firestore (prefixo t_ para não misturar com o Route). */
export const TASK_COLS: Record<string, string> = { tasks: "t_tasks", team: "t_team", log: "t_log", reminders: "t_reminders", priv: "t_priv" };

/** Ferramentas do Sistema iPlay. Uma nova ferramenta entra aqui e nas regras do Firestore. */
export const TOOLS = [
  { id: "rotas", name: "Rotas", desc: "Roteirização das equipes técnicas no mapa", href: "/rotas", color: "#2F6BFF", icon: "M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Zm0 0v14m6-12v14" },
  { id: "tarefas", name: "Tarefas", desc: "Quadro de tarefas e lembretes do suporte interno", href: "/tarefas", color: "#FF6B00", icon: "M9 11l2 2 4-4M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z" },
] as const;
export type ToolId = (typeof TOOLS)[number]["id"];

/** Pode usar a ferramenta? Sem a lista "tools" no cadastro = todas (cadastros antigos do Route). */
export const canUse = (u: { tools?: string[] } | null | undefined, t: string) => !!u && (!Array.isArray(u.tools) || u.tools.includes(t));

const svg = (d: string) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
const HOME = "M3 11 12 4l9 7M5 10v10h5v-6h4v6h5V10";

/** Atalhos do Sistema iPlay no menu lateral das ferramentas. */
export function hubNav(u: { tools?: string[] }, here: string) {
  const b = (href: string, name: string, d: string) => `<button type="button" onclick="location.href='${href}'">${svg(d)}${name}</button>`;
  return `<div class="hubsep">Sistema iPlay</div>${b("/", "Início", HOME)}${TOOLS.filter(t => t.id !== here && canUse(u, t.id)).map(t => b(t.href, t.name, t.icon)).join("")}`;
}
