// POST /api/table  { coords: [[lon,lat],...], sources?: number[] }
// -> { provider, distances: (m|null)[][], durations: (s|null)[][] }  linhas = sources (ou todos), colunas = todos
import { verifyUser, json, fetchJson, readCoords, type Env } from "../_lib";

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!(await verifyUser(request, env))) return json({ error: "login necessário" }, 401);
  let coords, sources: number[] | undefined;
  try { const b: any = await request.json(); coords = readCoords(b, 100); sources = Array.isArray(b.sources) ? b.sources.map(Number) : undefined; }
  catch (e) { return json({ error: String(e) }, 400); }
  const errors: string[] = [];
  // 1) OSRM
  try {
    const base = env.OSRM_URL || "https://router.project-osrm.org";
    const q = "annotations=duration,distance" + (sources ? "&sources=" + sources.join(";") : "");
    const j = await fetchJson(`${base}/table/v1/driving/${coords.map(c => c.join(",")).join(";")}?${q}`);
    if (j.code !== "Ok") throw new Error(j.code);
    return json({ provider: env.OSRM_URL ? "osrm-proprio" : "osrm", distances: j.distances, durations: j.durations });
  } catch (e) { errors.push("osrm: " + e); }
  // 2) OpenRouteService
  if (env.ORS_KEY) try {
    const j = await fetchJson("https://api.openrouteservice.org/v2/matrix/driving-car", {
      method: "POST", headers: { Authorization: env.ORS_KEY, "content-type": "application/json" },
      body: JSON.stringify({ locations: coords, metrics: ["distance", "duration"], units: "m", ...(sources ? { sources } : {}) }),
    });
    return json({ provider: "ors", distances: j.distances, durations: j.durations });
  } catch (e) { errors.push("ors: " + e); }
  return json({ error: "serviços de rotas indisponíveis", detail: errors }, 503);
};
