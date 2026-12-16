// Camada de dados: Firestore (compartilhado entre computadores) ou modo local (localStorage).
// A interface é a mesma nos dois modos, como no arquivo legado.
import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, onSnapshot,
  setDoc, deleteDoc, writeBatch, getDoc, deleteField, type Firestore,
} from "firebase/firestore";
import { firebaseConfig, hasFirebase } from "../config";
import { SEED } from "./seed";

export type Docs = { id: string; [k: string]: any }[];
export type Col = "locs" | "os" | "teams" | "matrix" | "legs" | "routes" | "regions" | "settings" | "users" | "log";

export interface Store {
  mode: "firebase" | "local";
  user: { email: string; name: string; photo?: string } | null;
  watch(col: Col, cb: (docs: Docs) => void, onErr?: (e: unknown) => void): () => void;
  get(col: Col, id: string): Promise<any | null>;
  set(col: Col, id: string, data: Record<string, any>, merge?: boolean): Promise<void>;
  del(col: Col, id: string): Promise<void>;
  /** grava várias alterações de uma vez (todas ou nenhuma) */
  batch(ops: { col: Col; id: string; data?: Record<string, any>; merge?: boolean; del?: boolean }[]): Promise<void>;
  /** valor que remove um campo em gravação com merge */
  removeField(): any;
  newId(): string;
  token(): Promise<string | null>;
  signIn(): Promise<void>;
  signOut(): Promise<void>;
}

const rid = () => "x" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const DEL = { __del: true };

/** Modo local: mesmo formato do legado (chave iplay_db), para continuar lendo os dados antigos. */
function localStore(): Store {
  const K = "iplay_db";
  const load = () => { try { return JSON.parse(localStorage.getItem(K) || "{}") || {}; } catch { return {}; } };
  let d: Record<string, Record<string, any>> = load();
  if (!d.locs || !Object.keys(d.locs).length) d.locs = structuredClone(SEED);
  const save = () => { try { localStorage.setItem(K, JSON.stringify(d)); } catch { /* cheio */ } };
  save();
  const subs: Record<string, Set<(x: Docs) => void>> = {};
  const snap = (c: string): Docs => Object.entries(d[c] || {}).map(([id, v]) => ({ ...v, id }));
  const ping = (c: string) => subs[c]?.forEach(f => f(snap(c)));
  window.addEventListener("storage", e => { if (e.key === K) { d = load(); Object.keys(subs).forEach(ping); } });
  const apply = (c: string, id: string, v: any, merge?: boolean) => {
    const cur = (d[c] ||= {})[id];
    const nv = merge && cur ? { ...cur, ...v } : { ...v };
    for (const [k, x] of Object.entries(nv)) if (x && (x as any).__del) delete nv[k];
    // merge em subcampos "a.b" (usado na matriz)
    for (const k of Object.keys(nv)) if (k.includes(".")) { const [a, b] = k.split("."); const val = nv[k]; delete nv[k]; nv[a] = { ...(nv[a] || {}) }; if (val && val.__del) delete nv[a][b]; else nv[a][b] = val; }
    d[c][id] = nv;
  };
  return {
    mode: "local", user: { email: "local", name: "Este computador" },
    watch(c, cb) { (subs[c] ||= new Set()).add(cb); setTimeout(() => cb(snap(c)), 0); return () => subs[c].delete(cb); },
    async get(c, id) { return d[c]?.[id] ?? null; },
    async set(c, id, v, merge) { apply(c, id, v, merge); save(); ping(c); },
    async del(c, id) { if (d[c]) { delete d[c][id]; save(); ping(c); } },
    async batch(ops) { const cs = new Set<string>(); for (const o of ops) { if (o.del) delete d[o.col]?.[o.id]; else apply(o.col, o.id, o.data, o.merge); cs.add(o.col); } save(); cs.forEach(ping); },
    removeField: () => DEL, newId: rid,
    async token() { return null; }, async signIn() {}, async signOut() {},
  };
}

async function firebaseStore(onUser: (u: User | null) => void): Promise<Store> {
  const app = initializeApp(firebaseConfig);
  const auth = getAuth(app);
  const fs: Firestore = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  const s: Store = {
    mode: "firebase", user: null,
    watch(c, cb, onErr) { return onSnapshot(collection(fs, c), q => cb(q.docs.map(x => ({ ...x.data(), id: x.id }))), e => onErr?.(e)); },
    async get(c, id) { const x = await getDoc(doc(fs, c, id)); return x.exists() ? x.data() : null; },
    async set(c, id, v, merge) {
      if (merge && Object.keys(v).some(k => k.includes("."))) {
        // campos "a.b" viram objeto aninhado com merge
        const nested: any = {};
        for (const [k, x] of Object.entries(v)) { if (k.includes(".")) { const [a, b] = k.split("."); (nested[a] ||= {})[b] = x; } else nested[k] = x; }
        v = nested;
      }
      await setDoc(doc(fs, c, id), v, { merge: !!merge });
    },
    async del(c, id) { await deleteDoc(doc(fs, c, id)); },
    async batch(ops) {
      for (let i = 0; i < ops.length; i += 400) {
        const b = writeBatch(fs);
        for (const o of ops.slice(i, i + 400)) {
          if (o.del) b.delete(doc(fs, o.col, o.id));
          else {
            let v = o.data!;
            if (o.merge && Object.keys(v).some(k => k.includes("."))) { const n: any = {}; for (const [k, x] of Object.entries(v)) { if (k.includes(".")) { const [a, bb] = k.split("."); (n[a] ||= {})[bb] = x; } else n[k] = x; } v = n; }
            b.set(doc(fs, o.col, o.id), v, { merge: !!o.merge });
          }
        }
        await b.commit();
      }
    },
    removeField: () => deleteField(), newId: rid,
    async token() { return auth.currentUser ? auth.currentUser.getIdToken() : null; },
    async signIn() { await signInWithPopup(auth, new GoogleAuthProvider()); },
    async signOut() { await signOut(auth); },
  };
  onAuthStateChanged(auth, u => {
    s.user = u ? { email: u.email || "", name: u.displayName || u.email || "", photo: u.photoURL || undefined } : null;
    onUser(u);
  });
  return s;
}

export async function openStore(onUser: (signedIn: boolean) => void): Promise<Store> {
  if (hasFirebase()) return firebaseStore(u => onUser(!!u));
  const s = localStore(); setTimeout(() => onUser(true), 0); return s;
}
