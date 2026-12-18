// Ponto de entrada para Cloudflare Workers (arquivos estáticos em dist/ + funções em /api e anexos em /_blob).
// Reaproveita os mesmos tratadores usados no Cloudflare Pages (pasta functions/).
import { onRequestPost as table } from "../functions/api/table";
import { onRequestPost as route } from "../functions/api/route";
import { onRequestGet as health } from "../functions/api/health";
import { upload, remove, serve, type FilesEnv } from "../functions/api/files";
import { handlePush, tick, type PushEnv } from "../functions/api/push";
import { handleBackup, dailyBackup, type BackupEnv } from "../functions/api/backup";

type WEnv = FilesEnv & PushEnv & BackupEnv & { ASSETS: { fetch(r: Request): Promise<Response> } };

// proteções padrão do navegador em todas as páginas: o sistema não abre dentro de moldura de outro site (clickjacking),
// não manda o endereço completo para outros sites e não pede câmera nem microfone.
const SEC: Record<string, string> = {
  "x-frame-options": "DENY",
  "content-security-policy": "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), payment=(), usb=(), geolocation=(self)",
  "x-content-type-options": "nosniff",
  "strict-transport-security": "max-age=31536000",
  // o login do Google abre numa janela à parte e precisa conversar com o sistema
  "cross-origin-opener-policy": "same-origin-allow-popups",
};
function secure(r: Response): Response {
  const h = new Headers(r.headers);
  for (const [k, v] of Object.entries(SEC)) if (!h.has(k)) h.set(k, v);
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
}

export default {
  async fetch(request: Request, env: WEnv): Promise<Response> {
    return secure(await handle(request, env));
  },
  // a cada minuto: prazos de tarefas e lembretes viram notificação no computador/celular (Cron Trigger, gratuito).
  // Uma vez por dia (03:00 de Brasília) guarda a cópia de segurança do banco.
  async scheduled(ev: { scheduledTime: number }, env: WEnv, ctx: { waitUntil(p: Promise<unknown>): void }) {
    ctx.waitUntil(tick(env as any, ev.scheduledTime).catch(e => console.error("avisos", e)));
    const d = new Date(ev.scheduledTime);
    if (d.getUTCHours() === 6 && d.getUTCMinutes() === 0) ctx.waitUntil(dailyBackup(env as any, ev.scheduledTime).catch(e => console.error("copia", e)));
  },
};

async function handle(request: Request, env: WEnv): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/api/backup")) return handleBackup(request, env as any, pathname.slice(11));
    if (pathname === "/api/health") return (health as any)({ request, env });
    if (pathname.startsWith("/_blob/")) return request.method === "GET" ? serve(env, decodeURIComponent(pathname.slice(7))) : new Response("Método não permitido", { status: 405 });
    if (pathname.startsWith("/api/push/")) return handlePush(request, env as any, pathname.slice(10));
    if (pathname === "/api/files" && request.method === "POST") return upload(request, env);
    if (pathname.startsWith("/api/files/") && request.method === "DELETE") return remove(request, env, decodeURIComponent(pathname.slice(11)));
    const h = pathname === "/api/table" ? table : pathname === "/api/route" ? route : null;
    if (h) {
      if (request.method !== "POST") return new Response("Método não permitido", { status: 405 });
      return (h as any)({ request, env });
    }
    return env.ASSETS.fetch(request);
}
