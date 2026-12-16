import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../functions/_lib", async orig => ({ ...(await orig<any>()), verifyUser: vi.fn(async (r: Request) => (r.headers.get("Authorization") === "Bearer ok" ? "a@b.com" : null)) }));
import { upload, serve, remove } from "../functions/api/files";

function kv() {
  const m = new Map<string, { v: ArrayBuffer; meta: any }>();
  return {
    m,
    async put(k: string, v: ArrayBuffer, o?: any) { m.set(k, { v, meta: o?.metadata }); },
    async getWithMetadata(k: string) { const x = m.get(k); return x ? { value: new Response(x.v).body, metadata: x.meta } : { value: null, metadata: null }; },
    async delete(k: string) { m.delete(k); },
  };
}
const env = () => ({ FIREBASE_PROJECT_ID: "p", FILES: kv() as any });
const req = (body: string, type: string, auth = "ok") => new Request("https://x/api/files", { method: "POST", body, headers: { Authorization: "Bearer " + auth, "content-type": type, "x-file-name": encodeURIComponent("relatório.pdf") } });

describe("anexos no Workers KV", () => {
  beforeEach(() => { (globalThis as any).fetch = vi.fn(async () => new Response(JSON.stringify({ fields: { active: { booleanValue: true } } }))); });

  it("envia e devolve o arquivo com o tipo certo", async () => {
    const e = env();
    const r = await upload(req("conteudo", "application/pdf"), e);
    const j: any = await r.json();
    expect(j.id).toMatch(/^[0-9a-f]{32}$/);
    expect(j.sizeBytes).toBe(8);
    const s = await serve(e, j.id);
    expect(s.headers.get("content-type")).toBe("application/pdf");
    expect(s.headers.get("content-disposition")).toContain("inline");
    expect(await s.text()).toBe("conteudo");
  });

  it("HTML é baixado como arquivo, nunca aberto no site", async () => {
    const e = env();
    const j: any = await (await upload(req("<script>x</script>", "text/html"), e)).json();
    const s = await serve(e, j.id);
    expect(s.headers.get("content-type")).toBe("application/octet-stream");
    expect(s.headers.get("content-disposition")).toContain("attachment");
  });

  it("recusa quem não está logado ou foi desativado", async () => {
    expect((await upload(req("x", "text/plain", "ruim"), env())).status).toBe(401);
    (globalThis as any).fetch = vi.fn(async () => new Response(JSON.stringify({ fields: { active: { booleanValue: false } } })));
    expect((await upload(req("x", "text/plain"), env())).status).toBe(401);
    (globalThis as any).fetch = vi.fn(async () => new Response("{}", { status: 403 }));
    expect((await upload(req("x", "text/plain"), env())).status).toBe(401);
  });

  it("apaga e responde 404 depois", async () => {
    const e = env();
    const j: any = await (await upload(req("abc", "image/png"), e)).json();
    const d = await remove(new Request("https://x", { method: "DELETE", headers: { Authorization: "Bearer ok" } }), e, j.id);
    expect(d.status).toBe(200);
    expect((await serve(e, j.id)).status).toBe(404);
    expect((await serve(e, "../etc")).status).toBe(404);
  });
});
