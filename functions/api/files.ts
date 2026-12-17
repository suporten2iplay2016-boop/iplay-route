// Anexos e fotos do Sistema iPlay guardados no Cloudflare Workers KV (plano gratuito, sem cartão):
// até 1 GB no total, 25 MiB por arquivo e 1.000 envios por dia.
//   POST   /api/files        envia um arquivo (corpo = arquivo; cabeçalhos content-type e x-file-name)
//   DELETE /api/files/<id>   apaga um arquivo
//   GET    /_blob/<id>       baixa/mostra um arquivo (o id aleatório de 128 bits funciona como link secreto)
import { verifyUser, json, type Env } from "../_lib";

export interface KV {
  put(k: string, v: ArrayBuffer | ReadableStream, o?: { metadata?: unknown }): Promise<void>;
  getWithMetadata<M>(k: string, t: "stream"): Promise<{ value: ReadableStream | null; metadata: M | null }>;
  delete(k: string): Promise<void>;
}
export type FilesEnv = Env & { FILES?: KV };
type Meta = { type: string; name: string; size: number; by: string; at: number };

const MAX = 25 * 1024 * 1024;
// tipos que o navegador mostra direto; o resto é baixado como arquivo (evita página HTML/SVG rodando no site)
const INLINE = /^(image\/(png|jpe?g|gif|webp|avif|bmp)|application\/pdf|video\/(mp4|webm|ogg|quicktime)|audio\/[\w.+-]+|text\/(plain|csv))$/;

/** Confere no Firestore (com o próprio login da pessoa) se ela está liberada e ativa. */
export async function allowedUser(req: Request, env: Env): Promise<string | null> {
  const em = await verifyUser(req, env);
  if (!em || !em.includes("@")) return null;
  const tok = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/users/${encodeURIComponent(em.toLowerCase())}`, { headers: { Authorization: "Bearer " + tok } });
  if (!r.ok) return null;
  const d: any = await r.json();
  return d?.fields?.active?.booleanValue === false ? null : em;
}

const newId = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, "0")).join("");

export async function upload(req: Request, env: FilesEnv): Promise<Response> {
  if (!env.FILES) return json({ error: "Armazenamento de arquivos não configurado (FILES)" }, 503);
  const who = await allowedUser(req, env);
  if (!who) return json({ error: "Não autorizado" }, 401);
  const size = +(req.headers.get("content-length") || 0);
  if (size > MAX) return json({ error: "Arquivo acima de 25 MB" }, 413);
  const body = await req.arrayBuffer();
  if (!body.byteLength) return json({ error: "Arquivo vazio" }, 400);
  if (body.byteLength > MAX) return json({ error: "Arquivo acima de 25 MB" }, 413);
  const type = (req.headers.get("content-type") || "application/octet-stream").split(";")[0].trim().toLowerCase().slice(0, 100);
  let name = "arquivo"; try { name = decodeURIComponent(req.headers.get("x-file-name") || "arquivo").slice(0, 160); } catch { /* */ }
  const id = newId();
  const meta: Meta = { type, name, size: body.byteLength, by: who, at: Date.now() };
  await env.FILES.put("f:" + id, body, { metadata: meta });
  return json({ id, contentType: type, sizeBytes: body.byteLength });
}

export async function remove(req: Request, env: FilesEnv, id: string): Promise<Response> {
  if (!env.FILES) return json({ error: "Armazenamento de arquivos não configurado (FILES)" }, 503);
  if (!(await allowedUser(req, env))) return json({ error: "Não autorizado" }, 401);
  if (!/^[0-9a-f]{32}$/.test(id)) return json({ error: "id inválido" }, 400);
  await env.FILES.delete("f:" + id);
  return json({ ok: true });
}

export async function serve(env: FilesEnv, id: string): Promise<Response> {
  if (!env.FILES || !/^[0-9a-f]{32}$/.test(id)) return new Response("Arquivo não encontrado", { status: 404 });
  const { value, metadata } = await env.FILES.getWithMetadata<Meta>("f:" + id, "stream");
  if (!value) return new Response("Arquivo não encontrado", { status: 404 });
  const type = metadata?.type || "application/octet-stream";
  const inline = INLINE.test(type);
  const fname = encodeURIComponent(metadata?.name || "arquivo");
  return new Response(value, {
    headers: {
      "content-type": inline ? type : "application/octet-stream",
      "content-disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${fname}`,
      "cache-control": "private, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
