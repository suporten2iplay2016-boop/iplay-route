// Itens compartilhados entre o Sistema iPlay e as ferramentas.

/** Nome das coleções do Tasks no Firestore (prefixo t_ para não misturar com o Route). */
export const TASK_COLS: Record<string, string> = { tasks: "t_tasks", team: "t_team", log: "t_log", reminders: "t_reminders", priv: "t_priv" };

/** Ferramentas do Sistema iPlay. Uma nova ferramenta entra aqui e nas regras do Firestore. */
export const TOOLS = [
  { id: "rotas", name: "Rotas", desc: "Roteirização das equipes técnicas no mapa", href: "/rotas", color: "#2F6BFF", icon: "M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Zm0 0v14m6-12v14" },
  { id: "tarefas", name: "Tarefas", desc: "Quadro de tarefas e lembretes do suporte interno", href: "/tarefas", color: "#FF6B00", icon: "M9 11l2 2 4-4M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z" },
  // liberada para todos os usuários ativos (consulta da equipe inteira), por isso não aparece nas opções de acesso
  { id: "ajuda", name: "Central de ajuda", desc: "Assistente de dúvidas, contatos Enel e guias passo a passo", href: "/ajuda", color: "#12A4A0", icon: "M12 17h.01M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z", all: true },
] as { id: string; name: string; desc: string; href: string; color: string; icon: string; all?: boolean }[];
export type ToolId = string;
/** Ferramentas que o administrador libera pessoa a pessoa. */
export const TOGGLE_TOOLS = TOOLS.filter(t => !t.all);

/** Pode usar a ferramenta? Sem a lista "tools" no cadastro = todas (cadastros antigos do Route). */
export const canUse = (u: { tools?: string[] } | null | undefined, t: string) => !!u && (!Array.isArray(u.tools) || u.tools.includes(t) || !!TOOLS.find(x => x.id === t)?.all);

const svg = (d: string) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
const HOME = "M3 11 12 4l9 7M5 10v10h5v-6h4v6h5V10";

/** Atalhos do Sistema iPlay no menu lateral das ferramentas. */
export function hubNav(u: { tools?: string[] }, here: string) {
  const b = (href: string, name: string, d: string) => `<button type="button" onclick="location.href='${href}'">${svg(d)}${name}</button>`;
  return `<div class="hubsep">Sistema iPlay</div>${b("/", "Início", HOME)}${TOOLS.filter(t => t.id !== here && canUse(u, t.id)).map(t => b(t.href, t.name, t.icon)).join("")}`;
}
