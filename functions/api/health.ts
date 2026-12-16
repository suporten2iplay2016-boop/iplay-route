// GET /api/health: testa os serviços de rotas com um trecho fixo (Sede Irauçuba -> Missi). Não usa dados do banco.
import { json, fetchJson, osrmServers, type Env } from "../_lib";

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  const pts = "-39.7847,-3.7479;-39.82324511890287,-3.6242267037851468";
  const out: Record<string, string> = {};
  for (const sv of osrmServers(env)) {
    const t = Date.now();
    try { const j = await fetchJson(`${sv.base}/route/v1/driving/${pts}?overview=false`, {}, 8000); out[sv.name] = j.code === "Ok" ? `ok ${(j.routes[0].distance / 1000).toFixed(1)} km em ${Date.now() - t} ms` : "erro " + j.code; }
    catch (e) { out[sv.name] = "falhou: " + (e as Error).message; }
  }
  out.ors = env.ORS_KEY ? "chave configurada" : "sem chave (opcional)";
  out.firebase = env.FIREBASE_PROJECT_ID ? "ok" : "FIREBASE_PROJECT_ID ausente";
  return json(out);
};
