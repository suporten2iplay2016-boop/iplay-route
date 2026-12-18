// Avisos do Sistema iPlay com o sistema fechado (carregado pelo service worker principal).
// A notificação fica na tela até a pessoa clicar (requireInteraction) e traz os botões Concluir e Adiar 30 min.
// Faixa com os dados do aviso (tipo, título, horário/detalhe) desenhada na hora; se falhar, usa a faixa fixa.
const LABEL = { lembrete: "Lembrete", prazo: "Prazo chegando", atrasada: "Atrasado", resumo: "Resumo do dia", tarefa: "Nova tarefa", teste: "Teste de aviso" };
async function banner(kind, title, body) {
  const fixed = "/img/aviso/" + kind + ".jpg";
  try {
    if (typeof OffscreenCanvas === "undefined") return fixed;
    const bg = await createImageBitmap(await (await fetch("/img/aviso/bg-" + kind + ".jpg")).blob());
    const W = 720, H = 360, c = new OffscreenCanvas(W, H), g = c.getContext("2d");
    g.drawImage(bg, 0, 0, W, H);
    // separa "⏰ Prazo em 15 min: Trocar ONU" em quando ("Prazo em 15 min") e o quê ("Trocar ONU")
    let t = String(title || "").replace(/^[^\p{L}\p{N}]+/u, "").trim(), when = "";
    const i = t.indexOf(": ");
    if (i > 0 && i < 40) { when = t.slice(0, i); t = t.slice(i + 2); }
    const F = '"Segoe UI", system-ui, sans-serif';
    g.fillStyle = "rgba(255,255,255,.88)"; g.font = "700 22px " + F;
    const lab = LABEL[kind] || "Aviso", w0 = lab.split(" ")[0].toLowerCase();
    g.fillText((!when ? lab : when.toLowerCase().startsWith(w0) ? when : lab + " · " + when).toUpperCase().slice(0, 48), 140, 88);
    // título em até 2 linhas
    g.fillStyle = "#fff"; let size = 46; g.font = "800 " + size + "px " + F;
    const wrap = (txt, max) => { const out = []; let line = ""; for (const w of txt.split(/\s+/)) { const tr = line ? line + " " + w : w; if (g.measureText(tr).width > max && line) { out.push(line); line = w; } else line = tr; } if (line) out.push(line); return out; };
    let lines = wrap(t, 640);
    if (lines.length > 2) { size = 38; g.font = "800 " + size + "px " + F; lines = wrap(t, 640); }
    if (lines.length > 2) { lines = lines.slice(0, 2); lines[1] = lines[1].replace(/\s*\S*$/, "") + "…"; }
    let y = 175; for (const l of lines) { g.fillText(l, 40, y); y += size * 1.2; }
    // detalhe: primeira linha do texto
    const sub = String(body || "").split("\n")[0].trim();
    if (sub) { g.fillStyle = "rgba(255,255,255,.85)"; g.font = "600 24px " + F; let s2 = sub; while (g.measureText(s2).width > 520 && s2.length > 4) s2 = s2.slice(0, -2); if (s2 !== sub) s2 = s2.trimEnd() + "…"; g.fillText(s2, 40, Math.min(y + 14, 300)); }
    const buf = new Uint8Array(await (await c.convertToBlob({ type: "image/jpeg", quality: 0.88 })).arrayBuffer());
    let bin = ""; for (let k = 0; k < buf.length; k += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(k, k + 0x8000));
    return "data:image/jpeg;base64," + btoa(bin);
  } catch { return fixed; }
}

self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: "Sistema iPlay", body: e.data ? e.data.text() : "" }; }
  e.waitUntil((async () => {
    // Tarefas aberta e em primeiro plano: a janela de aviso do próprio sistema já aparece, sem notificação dupla
    if (!d.test) {
      const cs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (cs.some(c => c.focused && c.visibilityState === "visible" && new URL(c.url).pathname.startsWith("/tarefas"))) return;
    }
    // faixa colorida por tipo de aviso (imagem grande no Windows/Android)
    const tag = String(d.tag || ""), t0 = String(d.title || "");
    const kind = d.kind || (d.test ? "teste" : tag === "resumo" ? "resumo" : tag === "atrasadas" || t0.startsWith("🔴") ? "atrasada" : tag.startsWith("r:") ? "lembrete" : tag.startsWith("t:") ? "prazo" : "");
    const acts = Array.isArray(d.actions) && d.tok ? d.actions.slice(0, 2) : [{ action: "open", title: "Abrir o sistema" }];
    await self.registration.showNotification(d.title || "Sistema iPlay", {
      body: d.body || "",
      tag: d.tag || undefined,
      renotify: !!d.tag,
      requireInteraction: true,
      silent: false,
      icon: "/img/icon-192.png",
      badge: "/img/favicon.png",
      vibrate: [300, 120, 300, 120, 300],
      image: kind ? await banner(kind, d.title, d.body) : undefined,
      actions: acts,
      data: d,
    });
  })());
});

self.addEventListener("notificationclick", e => {
  const n = e.notification, d = n.data || {};
  n.close();
  if (e.action && e.action !== "open" && d.tok) {
    e.waitUntil((async () => {
      let ok = false, msg = "";
      try {
        const r = await fetch("/api/push/act", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ t: d.tok, a: e.action, d }) });
        const j = await r.json(); ok = r.ok; msg = j.msg || j.error || "";
      } catch { /* sem internet */ }
      if (!ok) await self.registration.showNotification("Não deu certo: " + (d.title || ""), { body: (msg ? msg + ". " : "") + "Abra o sistema para resolver.", tag: d.tag, requireInteraction: true, icon: "/img/icon-192.png", data: { url: d.url } });
    })());
    return;
  }
  const url = new URL(d.url || "/tarefas", self.location.origin).href;
  e.waitUntil((async () => {
    const cs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const c = cs.find(x => new URL(x.url).pathname.startsWith("/tarefas")) || cs[0];
    if (c) { try { await c.focus(); } catch { /* */ } if (c.url !== url && "navigate" in c) try { await c.navigate(url); } catch { /* */ } return; }
    await self.clients.openWindow(url);
  })());
});
