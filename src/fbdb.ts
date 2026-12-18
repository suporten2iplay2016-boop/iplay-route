// Banco do Sistema iPlay com cópia guardada neste computador (IndexedDB).
// Ao trocar de tela, os dados já vistos aparecem na hora e o servidor confere em segundo plano,
// em vez de cada tela esperar uma nova conexão com o banco antes de mostrar qualquer coisa.
import type { FirebaseApp } from "firebase/app";
import {
  initializeFirestore, getFirestore, persistentLocalCache, persistentMultipleTabManager,
  getDoc, getDocFromCache, getDocFromServer, type DocumentReference, type DocumentSnapshot, type Firestore,
} from "firebase/firestore";

export function openDb(app: FirebaseApp): Firestore {
  try { return initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }); }
  catch { return getFirestore(app); }
}

/** Lê o documento guardado (sem esperar a rede) e confere no servidor depois; sem cópia guardada, busca no servidor. */
export async function getFast<T>(ref: DocumentReference<T>, recheck: (s: DocumentSnapshot<T>) => void): Promise<DocumentSnapshot<T>> {
  try {
    const c = await getDocFromCache(ref);
    if (c.exists()) { getDocFromServer(ref).then(recheck, () => { /* sem rede: fica a cópia */ }); return c; }
  } catch { /* não está guardado */ }
  return getDoc(ref);
}
