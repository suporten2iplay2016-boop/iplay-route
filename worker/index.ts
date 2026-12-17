// Ponto de entrada para Cloudflare Workers (arquivos estáticos em dist/ + funções em /api e anexos em /_blob).
// Reaproveita os mesmos tratadores usados no Cloudflare Pages (pasta functions/).
import { onRequestPost as table } from "../functions/api/table";
import { onRequestPost as route } from "../functions/api/route";
import { onRequestGet as health } from "../functions/api/health";
import { upload, remove, serve, type FilesEnv } from "../functions/api/files";
import { handlePush, tick, type PushEnv } from "../functions/api/push";

type WEnv = FilesEnv & PushEnv & { ASSETS: { fetch(r: Request): Promise<Response> } };

export default {
  async fetch(request: Request, env: WEnv): Promise<Response> {
    const { pathname } = new URL(request.url);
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
  },
  // a cada minuto: prazos de tarefas e lembretes viram notificação no computador/celular (Cron Trigger, gratuito)
  async scheduled(ev: { scheduledTime: number }, env: WEnv, ctx: { waitUntil(p: Promise<unknown>): void }) {
    ctx.waitUntil(tick(env as any, ev.scheduledTime).catch(e => console.error("avisos", e)));
  },
};
