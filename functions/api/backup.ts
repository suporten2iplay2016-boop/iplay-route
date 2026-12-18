// Cópia de segurança diária do banco (o plano gratuito do Firebase não faz backup).
// O agendador do Worker grava uma cópia por dia às 03:00 de Brasília no KV FILES (gratuito) e guarda as últimas 14.
//   GET  /api/backup          lista as cópias (só administradores)
//   GET  /api/backup/<data>   baixa a cópia daquele dia (AAAA-MM-DD)
//   POST /api/backup/agora    faz uma cópia na hora
// Lembretes privados (t_priv) ficam de fora: são só de quem criou, nem o administrador vê.
import { verifyUser, json } from "../_lib";
import { query, getDoc, type FsEnv } from "../push/firestore";

export interface BKV {
  get(k: string, t: "json"): Promise<any>;
  get(k: string, t: "text"): Promise<string | null>;
  put(k: string, v: string): Promise<void>;
  delete(k: string): Promise<void>;
}
export type BackupEnv = FsEnv & { FILES?: BKV };
type Item = { d: string; at: number; n: number; size: number };

const KEEP = 14;
const COLS = ["users", "requests", "locs", "os", "teams", "matrix", "regions", "settings", "routes", "log",
  "t_team", "t_who", "t_tasks", "t_log", "t_reminders", "i_enel", "i_guides", "i_meta", "i_questions"];

/** Data no fuso de Brasília (UTC-3). */
const dayBR = (ms: number) => new Date(ms - 3 * 3600e3).toISOString().slice(0, 10);

export async function makeBackup(env: BackupEnv, now = Date.now()): Promise<Item> {
  if (!env.FILES) throw new Error("KV FILES ausente");
  const docs: Record<string, unknown> = {};
  for (const c of COLS) for (const d of await query(env, c, [])) docs[d.path] = d.data;
  // comentários das tarefas (subcoleção t_tasks/<id>/comments)
  for (const d of await query(env, "comments", [], "", true)) if (d.path.startsWith("t_tasks/")) docs[d.path] = d.data;
  const body = JSON.stringify({ app: "sistema-iplay", tipo: "copia-de-seguranca", at: new Date(now).toISOString(), docs });
  const item: Item = { d: dayBR(now), at: now, n: Object.keys(docs).length, size: body.length };
  await env.FILES.put("backup:" + item.d, body);
  const list: Item[] = ((await env.FILES.get("backup:index", "json")) || []).filter((x: Item) => x.d !== item.d);
  list.unshift(item); list.sort((a, b) => b.d.localeCompare(a.d));
  for (const old of list.splice(KEEP)) await env.FILES.delete("backup:" + old.d);
  await env.FILES.put("backup:index", JSON.stringify(list));
  return item;
}

export async function dailyBackup(env: BackupEnv, at: number) {
  if (!env.FIREBASE_SA && !env.FIRESTORE_EMULATOR_HOST) return;
  await makeBackup(env, at);
}

/** Só administradores (users/<e-mail>.admin, lido pela conta de serviço). */
async function isAdmin(req: Request, env: BackupEnv): Promise<boolean> {
  const em = (await verifyUser(req, env as any))?.toLowerCase();
  if (!em || !em.includes("@")) return false;
  const u = await getDoc(env, "users/" + em);
  return !!u && u.data.admin === true && u.data.active !== false;
}

export async function handleBackup(req: Request, env: BackupEnv, path: string): Promise<Response> {
  if (!env.FILES) return json({ error: "Cópias indisponíveis aqui (KV FILES ausente)" }, 503);
  if (!env.FIREBASE_SA && !env.FIRESTORE_EMULATOR_HOST) return json({ error: "Falta o segredo FIREBASE_SA na Cloudflare" }, 503);
  if (!(await isAdmin(req, env))) return json({ error: "Só o administrador" }, 403);
  const p = path.replace(/^\//, "");
  if (req.method === "GET" && !p) return json({ list: (await env.FILES.get("backup:index", "json")) || [] });
  if (req.method === "POST" && p === "agora") return json({ ok: true, item: await makeBackup(env) });
  if (req.method === "GET" && /^\d{4}-\d{2}-\d{2}$/.test(p)) {
    const t = await env.FILES.get("backup:" + p, "text");
    if (!t) return json({ error: "Cópia não encontrada" }, 404);
    return new Response(t, { headers: { "content-type": "application/json", "content-disposition": `attachment; filename="sistema-iplay-copia-${p}.json"`, "cache-control": "no-store" } });
  }
  return json({ error: "Caminho inválido" }, 404);
}
