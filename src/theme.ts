// Paleta única do Sistema iPlay: a escolhida em Tarefas › Configurações (localStorage "iplay.pal") vale também
// no Início, no Rotas e na Central de ajuda. Os valores repetem o bloco PALETTES do tarefas.html: mantenha os dois iguais.
type Pal = { dark: boolean; side: string; bg: string; card: string; soft: string; ink: string; mute: string; line: string; acc: string };
export const PALETTES: Record<string, Pal> = {
  gigafin: { dark: false, side: "#0E2A3D", bg: "#F2F5F4", card: "#FFFFFF", soft: "#EEF3F1", ink: "#0E2233", mute: "#5D6E7A", line: "#DDE5E2", acc: "#168643" },
  oceano: { dark: false, side: "#0B2545", bg: "#F3F6FA", card: "#FFFFFF", soft: "#EEF3F9", ink: "#0B1B2E", mute: "#5A6B80", line: "#DCE4EE", acc: "#1F6FEB" },
  ardosia: { dark: false, side: "#1E2433", bg: "#F4F5F7", card: "#FFFFFF", soft: "#EFF1F4", ink: "#151A24", mute: "#5E6675", line: "#E1E4EA", acc: "#4F46E5" },
  areia: { dark: false, side: "#2B2420", bg: "#F7F4EF", card: "#FFFFFF", soft: "#F3EEE7", ink: "#231C17", mute: "#6E6258", line: "#E7DFD4", acc: "#C2571A" },
  grafite: { dark: true, side: "#0F1012", bg: "#15171B", card: "#1D2025", soft: "#23262B", ink: "#F2F3F5", mute: "#A3A8B2", line: "#30353D", acc: "#FF6B00" },
  floresta: { dark: true, side: "#0B1411", bg: "#0F1A16", card: "#15231E", soft: "#1B2C26", ink: "#E9F2EE", mute: "#9DB3AA", line: "#27392F", acc: "#2FBF71" },
  noturno: { dark: true, side: "#0A1020", bg: "#0D1526", card: "#141E33", soft: "#1A2640", ink: "#E8EEF8", mute: "#9AA8C0", line: "#26324A", acc: "#4C8DFF" },
};
const get = (k: string) => { try { return localStorage.getItem("iplay." + k); } catch { return null; } };
const set = (k: string, v: string) => { try { localStorage.setItem("iplay." + k, v); } catch { /* sem armazenamento */ } };

/** Chave da paleta em uso (a salva, ou clara/escura conforme o computador, como nas Tarefas). */
export function paletteKey() {
  const k = get("pal");
  if (k && PALETTES[k]) return k;
  const t = get("theme");
  return (t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches) ? "grafite" : "gigafin";
}

export function applyTheme() {
  const p = PALETTES[paletteKey()], r = document.documentElement, s = r.style;
  r.dataset.theme = p.dark ? "dark" : "light";
  const v: Record<string, string> = { "--navy": p.side, "--org": p.acc, "--org1": p.acc, "--org2": `color-mix(in srgb,${p.acc} 70%,#FFC266)`,
    "--bg": p.bg, "--sf": p.card, "--sf2": p.soft, "--ink": p.ink, "--mu": p.mute, "--ln": p.line };
  for (const [k, x] of Object.entries(v)) s.setProperty(k, x);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", p.side);
}

/** Botão claro/escuro do Rotas: troca para a paleta Verde ou Grafite e vale no sistema todo. */
export function toggleDark() {
  const dark = !PALETTES[paletteKey()].dark;
  set("pal", dark ? "grafite" : "gigafin"); set("theme", dark ? "dark" : "light");
  applyTheme();
}

applyTheme();
// outra aba trocou a paleta: aplica aqui também
addEventListener("storage", (e: StorageEvent) => { if (e.key === "iplay.pal" || e.key === "iplay.theme") applyTheme(); });
