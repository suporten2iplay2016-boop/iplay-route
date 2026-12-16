// POST /api/route  { coords: [[lon,lat],...] }  -> { provider, distance, duration, geometry: [[lon,lat],...] }
import { verifyUser, json, fetchJson, readCoords, type Env } from "../_lib";

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!(await verifyUser(request, env))) return json({ error: "login necessário" }, 401);
  let coords;
  try { coords = readCoords(await request.json(), 50); } catch (e) { return json({ error: String(e) }, 400); }
  const errors: string[] = [];
  try {
    const base = env.OSRM_URL || "https://router.project-osrm.org";
    const j = await fetchJson(`${base}/route/v1/driving/${coords.map(c => c.join(",")).join(";")}?overview=full&geometries=geojson`);
    if (j.code !== "Ok") throw new Error(j.code);
    const r = j.routes[0];
    return json({ provider: env.OSRM_URL ? "osrm-proprio" : "osrm", distance: r.distance, duration: r.duration, geometry: r.geometry.coordinates });
  } catch (e) { errors.push("osrm: " + e); }
  if (env.ORS_KEY) try {
    const j = await fetchJson("https://api.openrouteservice.org/v2/directions/driving-car/geojson", {
      method: "POST", headers: { Authorization: env.ORS_KEY, "content-type": "application/json" },
      body: JSON.stringify({ coordinates: coords }),
    });
    const f = j.features[0];
    return json({ provider: "ors", distance: f.properties.summary.distance, duration: f.properties.summary.duration, geometry: f.geometry.coordinates });
  } catch (e) { errors.push("ors: " + e); }
  return json({ error: "serviços de rotas indisponíveis", detail: errors }, 503);
};
