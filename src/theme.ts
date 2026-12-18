// Paleta única do Sistema iPlay: a escolhida em Tarefas › Configurações (localStorage "iplay.pal") vale também
// no Início, no Rotas e na Central de ajuda. Os valores repetem o bloco PALETTES do tarefas.html: mantenha os dois iguais.
type Pal = { dark: boolean; side: string; bg: string; card: string; soft: string; ink: string; mute: string; line: string; acc: string };
export const PALETTES: Record<string, Pal> = {
  iplay: { dark: false, side: "#1B1464", bg: "#F3F4F8", card: "#FFFFFF", soft: "#F4F5FA", ink: "#14123A", mute: "#646884", line: "#E3E5EE", acc: "#FF6B00" },
  indigo: { dark: true, side: "#0C0A26", bg: "#110E33", card: "#1A1645", soft: "#231F55", ink: "#EEEDFB", mute: "#A6A4C7", line: "#2E2A63", acc: "#FF6B00" },
  noite: { dark: true, side: "#0A0E16", bg: "#0E1420", card: "#151D2B", soft: "#1C2637", ink: "#E8EDF5", mute: "#94A0B5", line: "#263247", acc: "#3B82F6" },
  laranja: { dark: false, side: "#3A1E09", bg: "#FFF7EF", card: "#FFFFFF", soft: "#FFF0E2", ink: "#2A170A", mute: "#7A5B45", line: "#F1DFCF", acc: "#FF6B00" },
  gigafin: { dark: false, side: "#0E2A3D", bg: "#F2F5F4", card: "#FFFFFF", soft: "#EEF3F1", ink: "#0E2233", mute: "#5D6E7A", line: "#DDE5E2", acc: "#168643" },
  magenta: { dark: false, side: "#3A0B2A", bg: "#FBF4F8", card: "#FFFFFF", soft: "#F8EEF4", ink: "#2A0E20", mute: "#715A68", line: "#EEDDE7", acc: "#DB1C82" },
  grafite: { dark: true, side: "#0F1012", bg: "#15171B", card: "#1D2025", soft: "#23262B", ink: "#F2F3F5", mute: "#A3A8B2", line: "#30353D", acc: "#FF6B00" },
  lilas: { dark: false, side: "#2A1B55", bg: "#F5F3FB", card: "#FFFFFF", soft: "#F1EEFA", ink: "#1D1538", mute: "#625C7A", line: "#E4DFF2", acc: "#7B3FE4" },
};
const get = (k: string) => { try { return localStorage.getItem("iplay." + k); } catch { return null; } };
const set = (k: string, v: string) => { try { localStorage.setItem("iplay." + k, v); } catch { /* sem armazenamento */ } };

/** Chave da paleta em uso (a salva, ou clara/escura conforme o computador, como nas Tarefas). */
export function paletteKey() {
  const k = get("pal");
  if (k && PALETTES[k]) return k;
  const t = get("theme");
  return (t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches) ? "indigo" : "iplay";
}

export function applyTheme() {
  const p = PALETTES[paletteKey()], r = document.documentElement, s = r.style;
  r.dataset.theme = p.dark ? "dark" : "light";
  const v: Record<string, string> = { "--navy": p.side, "--org": p.acc, "--org1": p.acc, "--org2": `color-mix(in srgb,${p.acc} 70%,#FFC266)`,
    "--bg": p.bg, "--sf": p.card, "--sf2": p.soft, "--ink": p.ink, "--mu": p.mute, "--ln": p.line };
  for (const [k, x] of Object.entries(v)) s.setProperty(k, x);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", p.side);
}

/** Botão claro/escuro do Rotas: troca para a paleta IPLAY ou Índigo e vale no sistema todo. */
export function toggleDark() {
  const dark = !PALETTES[paletteKey()].dark;
  set("pal", dark ? "indigo" : "iplay"); set("theme", dark ? "dark" : "light");
  applyTheme();
}

applyTheme();
// outra aba trocou a paleta: aplica aqui também
addEventListener("storage", (e: StorageEvent) => { if (e.key === "iplay.pal" || e.key === "iplay.theme") applyTheme(); });
