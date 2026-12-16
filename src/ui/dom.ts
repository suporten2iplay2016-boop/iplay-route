// Utilitários de interface: escape, ícones, avisos, diálogos e sons.
export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");

const P: Record<string, string> = {
  route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  clip: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  gauge: '<path d="M12 14l4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
  cog: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>', edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  trash: '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  vol: '<path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>',
  mute: '<path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="m22 9-6 6M16 9l6 6"/>',
  panel: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M15 3v18"/>',
  layers: '<path d="m12 2 10 5-10 5L2 7Z"/><path d="m2 17 10 5 10-5M2 12l10 5 10-5"/>',
  eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  fit: '<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>',
  nav: '<path d="m3 11 19-9-9 19-2-8-8-2z"/>', share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  print: '<path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
  dl: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>', up: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>', save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/>',
  out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>', grip: '<circle cx="9" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="18" r="1"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>', home: '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>',
  lasso: '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/>',
};
export const ic = (n: keyof typeof P | string, size = 18) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || ""}</svg>`;

/* sons discretos (Web Audio, sem arquivos), desligáveis */
let ac: AudioContext | null = null;
export const sound = { on: (() => { try { return localStorage.getItem("iplay.sound") === "1"; } catch { return false; } })() };
export function beep(kind: "ok" | "err" | "click" = "ok") {
  if (!sound.on) return;
  try {
    ac ||= new AudioContext();
    const seq = kind === "ok" ? [660, 880] : kind === "err" ? [300, 220] : [520];
    seq.forEach((f, i) => {
      const o = ac!.createOscillator(), g = ac!.createGain(), t = ac!.currentTime + i * 0.09;
      o.type = "sine"; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.06, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      o.connect(g).connect(ac!.destination); o.start(t); o.stop(t + 0.13);
    });
  } catch { /* sem áudio */ }
}

export function toast(msg: string, kind: "ok" | "err" | "warn" = "ok", ms = 3600) {
  let box = document.getElementById("toasts");
  if (!box) { box = document.createElement("div"); box.id = "toasts"; document.body.append(box); }
  const t = document.createElement("div"); t.className = "toast " + kind; t.setAttribute("role", "status");
  t.innerHTML = `<i></i><span>${esc(msg)}</span>`; box.append(t);
  if (kind !== "warn") beep(kind === "err" ? "err" : "ok");
  setTimeout(() => { t.style.transition = "opacity .3s"; t.style.opacity = "0"; setTimeout(() => t.remove(), 300); }, ms);
}

export type Field = { k: string; l: string; t?: "text" | "select" | "area" | "number" | "color" | "check"; o?: [string, string][]; req?: boolean; ph?: string; help?: string };

/** Formulário em diálogo. Resolve com os valores ou null se cancelado. save pode devolver texto de erro. */
export function formDialog(title: string, fields: Field[], values: Record<string, any>, save: (v: Record<string, string>) => Promise<string | void> | string | void, okLabel = "Salvar"): void {
  const d = document.createElement("dialog");
  d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2>${fields.map(f => {
    const v = values[f.k] ?? "";
    const inp = f.t === "select" ? `<select name="${f.k}">${(f.o || []).map(([a, b]) => `<option value="${esc(a)}" ${String(v) === a ? "selected" : ""}>${esc(b)}</option>`).join("")}</select>`
      : f.t === "area" ? `<textarea name="${f.k}" rows="3" placeholder="${esc(f.ph || "")}">${esc(v)}</textarea>`
      : f.t === "check" ? `<input type="checkbox" name="${f.k}" ${v ? "checked" : ""} style="width:auto;height:auto">`
      : `<input name="${f.k}" type="${f.t || "text"}" value="${esc(v)}" ${f.req ? "required" : ""} placeholder="${esc(f.ph || "")}">`;
    return f.t === "check" ? `<label class="chk" style="margin-top:12px">${inp} ${esc(f.l)}</label>` : `<label class="f">${esc(f.l)}${inp}${f.help ? `<small>${esc(f.help)}</small>` : ""}</label>`;
  }).join("")}<p class="err" style="color:var(--bad);margin:10px 0 0" hidden></p><div class="acts"><button class="btn sec" value="cancel" formnovalidate>Cancelar</button><button class="btn" value="ok">${esc(okLabel)}</button></div></form>`;
  document.body.append(d); d.showModal();
  const form = d.querySelector("form")!;
  form.addEventListener("submit", async e => {
    const sub = (e as SubmitEvent).submitter as HTMLButtonElement | null;
    if (sub?.value !== "ok") return;
    e.preventDefault();
    const fd = new FormData(form), v: Record<string, string> = {};
    fields.forEach(f => (v[f.k] = f.t === "check" ? (fd.get(f.k) ? "1" : "") : String(fd.get(f.k) ?? "").trim()));
    sub.classList.add("busy"); sub.disabled = true;
    try {
      const err = await save(v);
      if (err) { const p = form.querySelector<HTMLElement>(".err")!; p.textContent = err; p.hidden = false; beep("err"); }
      else d.close();
    } catch (x) { const p = form.querySelector<HTMLElement>(".err")!; p.textContent = "Não foi possível salvar: " + ((x as Error).message || x); p.hidden = false; }
    sub.classList.remove("busy"); sub.disabled = false;
  });
  d.addEventListener("close", () => d.remove());
}

/** Confirmação dentro da página (o navegador pode bloquear confirm()). */
export function confirmDialog(title: string, text: string, okLabel = "Confirmar", danger = false): Promise<boolean> {
  return new Promise(res => {
    const d = document.createElement("dialog");
    d.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2><p class="mu">${esc(text)}</p><div class="acts"><button class="btn sec" value="no">Cancelar</button><button class="btn ${danger ? "danger" : ""}" value="yes">${esc(okLabel)}</button></div></form>`;
    document.body.append(d); d.showModal();
    d.addEventListener("close", () => { res(d.returnValue === "yes"); d.remove(); });
  });
}

export async function copyText(t: string) {
  try { await navigator.clipboard.writeText(t); toast("Copiado"); }
  catch { const a = document.createElement("textarea"); a.value = t; document.body.append(a); a.select(); document.execCommand("copy"); a.remove(); toast("Copiado"); }
}

export function download(name: string, text: string, type = "text/csv;charset=utf-8") {
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["﻿" + text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
