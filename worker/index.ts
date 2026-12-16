// Ponto de entrada para Cloudflare Workers (arquivos estáticos em dist/ + funções de rotas em /api).
// Reaproveita os mesmos tratadores usados no Cloudflare Pages (pasta functions/).
import { onRequestPost as table } from "../functions/api/table";
import { onRequestPost as route } from "../functions/api/route";
import { onRequestGet as health } from "../functions/api/health";
import type { Env } from "../functions/_lib";

type WEnv = Env & { ASSETS: { fetch(r: Request): Promise<Response> } };

export default {
  async fetch(request: Request, env: WEnv): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === "/api/health") return (health as any)({ request, env });
    const h = pathname === "/api/table" ? table : pathname === "/api/route" ? route : null;
    if (h) {
      if (request.method !== "POST") return new Response("Método não permitido", { status: 405 });
      return (h as any)({ request, env });
    }
    return env.ASSETS.fetch(request);
  },
};
