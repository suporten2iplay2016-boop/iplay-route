// Ponte entre o iPlay Tasks (escrito para o banco do claude.ai) e o Sistema iPlay (Firebase + Cloudflare).
// O código do Tasks continua chamando window.claude.use('db' | 'user' | 'assets' | 'room');
// aqui essas chamadas passam a usar o Firestore do projeto e o armazenamento de arquivos do Cloudflare.
import { registerSW } from "virtual:pwa-register";
import firebase from "firebase/compat/app";
import "firebase/compat/auth";
import "firebase/compat/firestore";
import { firebaseConfig, emulator } from "../config";
import { TASK_COLS, canUse } from "./common";
import { navItems, mountBottomBar } from "../shell/shell";
import { makePush } from "./push";

registerSW({ immediate: true });

const app = firebase.initializeApp(firebaseConfig);
const auth = app.auth();
const fs = app.firestore();
if (emulator) { auth.useEmulator("http://127.0.0.1:9099"); fs.useEmulator("127.0.0.1", 8080); }
// cópia do banco guardada neste computador: ao abrir Tarefas, o que já foi visto aparece na hora e o servidor atualiza em seguida
fs.enablePersistence({ synchronizeTabs: true }).catch(() => { /* navegador sem IndexedDB: segue só com a rede */ });

/** Coleções do Tasks ganham o prefixo t_ para não misturar com as do Route. O chat foi removido: qualquer outra coleção é negada pelas regras. */
const fix = (p: string) => { const [a, ...r] = p.split("/"); return [TASK_COLS[a] || "x_" + a, ...r].join("/"); };
const db = { collection: (p: string) => fs.collection(fix(p)), doc: (p: string) => fs.doc(fix(p)) };

async function token() { return auth.currentUser ? auth.currentUser.getIdToken() : ""; }

const assets = {
  async upload(f: File | Blob) {
    const name = (f as File).name || "arquivo";
    const r = await fetch("/api/files", { method: "POST", headers: { Authorization: "Bearer " + (await token()), "content-type": f.type || "application/octet-stream", "x-file-name": encodeURIComponent(name) }, body: f });
    if (!r.ok) throw new Error(await r.text());
    return r.json() as Promise<{ id: string; contentType: string; sizeBytes: number }>;
  },
  async delete(id: string) { await fetch("/api/files/" + encodeURIComponent(id), { method: "DELETE", headers: { Authorization: "Bearer " + (await token()) } }); },
};

let started = false;
auth.onAuthStateChanged(async u => {
  if (!u) { location.replace("/?next=/tarefas"); return; }
  if (started) return;
  const email = (u.email || "").toLowerCase();
  let me: any = null;
  const ref = fs.doc("users/" + email);
  const bad = (v: any) => !v || v.active === false || !canUse(v, "tarefas");
  // cadastro guardado abre na hora; o servidor confere em segundo plano e tira a pessoa daqui se o acesso mudou
  try { const c = await ref.get({ source: "cache" }); if (c.exists) { me = c.data(); ref.get({ source: "server" }).then(s => { const v = s.exists ? s.data() : null; if (bad(v)) location.replace("/"); else if (!!v?.admin !== !!me?.admin) location.reload(); }, () => {}); } } catch { me = null; }
  if (!me) { try { const d = await ref.get(); me = d.exists ? d.data() : null; } catch { me = null; } }
  if (bad(me)) { location.replace("/"); return; }
  started = true;
  const user = { id: async () => email, isOwner: async () => !!me.admin, email, name: u.displayName || email };
  (window as any).claude = { use: async (k: string) => (k === "db" ? db : k === "user" ? user : k === "assets" ? assets : null) };
  (window as any).__sysNav = (kids: string) => navItems(me, "tarefas", kids);
  mountBottomBar(me, "tarefas");
  // avisos com o sistema fechado; ao abrir, renova a assinatura deste navegador (sem pedir nada se ainda não foi ligada)
  const push = makePush(token);
  (window as any).__push = push;
  push.enable(false).catch(() => {});
  (window as any).__bootTasks?.();
});
