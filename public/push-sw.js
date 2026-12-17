// Avisos do Sistema iPlay com o sistema fechado (carregado pelo service worker principal).
// A notificação fica na tela até a pessoa clicar (requireInteraction) e traz os botões Concluir e Adiar 30 min.
self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: "Sistema iPlay", body: e.data ? e.data.text() : "" }; }
  e.waitUntil((async () => {
    // Tarefas aberta e em primeiro plano: a janela de aviso do próprio sistema já aparece, sem notificação dupla
    if (!d.test) {
      const cs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (cs.some(c => c.focused && c.visibilityState === "visible" && new URL(c.url).pathname.startsWith("/tarefas"))) return;
    }
    await self.registration.showNotification(d.title || "Sistema iPlay", {
      body: d.body || "",
      tag: d.tag || undefined,
      renotify: !!d.tag,
      requireInteraction: true,
      silent: false,
      icon: "/img/icon-192.png",
      badge: "/img/favicon.png",
      vibrate: [300, 120, 300, 120, 300],
      actions: Array.isArray(d.actions) && d.tok ? d.actions.slice(0, 2) : [],
      data: d,
    });
  })());
});

self.addEventListener("notificationclick", e => {
  const n = e.notification, d = n.data || {};
  n.close();
  if (e.action && d.tok) {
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
