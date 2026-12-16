// Ponto de entrada para Cloudflare Workers (arquivos estáticos em dist/ + funções em /api e anexos em /_blob).
// Reaproveita os mesmos tratadores usados no Cloudflare Pages (pasta functions/).
import { onRequestPost as table } from "../functions/api/table";
import { onRequestPost as route } from "../functions/api/route";
import { onRequestGet as health } from "../functions/api/health";
import { upload, remove, serve, type FilesEnv } from "../functions/api/files";

type WEnv = FilesEnv & { ASSETS: { fetch(r: Request): Promise<Response> } };

export default {
  async fetch(request: Request, env: WEnv): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === "/api/health") return (health as any)({ request, env });
    if (pathname.startsWith("/_blob/")) return request.method === "GET" ? serve(env, decodeURIComponent(pathname.slice(7))) : new Response("Método não permitido", { status: 405 });
    if (pathname === "/api/files" && request.method === "POST") return upload(request, env);
    if (pathname.startsWith("/api/files/") && request.method === "DELETE") return remove(request, env, decodeURIComponent(pathname.slice(11)));
    const h = pathname === "/api/table" ? table : pathname === "/api/route" ? route : null;
    if (h) {
      if (request.method !== "POST") return new Response("Método não permitido", { status: 405 });
      return (h as any)({ request, env });
    }
    return env.ASSETS.fetch(request);
  },
};
