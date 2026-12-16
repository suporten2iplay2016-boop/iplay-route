// Configuração pública do Firebase (não é segredo: identifica o projeto; a proteção está nas regras do Firestore).
// Vazio = modo local (dados só neste navegador).
export const firebaseConfig: Record<string, string> = {
  apiKey: "AIzaSyAaQvLR1c-vmDQEHGlB4MtXLOHb0wtIDas",
  authDomain: "iplay-route.firebaseapp.com",
  projectId: "iplay-route",
  storageBucket: "iplay-route.firebasestorage.app",
  messagingSenderId: "506863414432",
  appId: "1:506863414432:web:96c4bdf5cd9e5129abadc5",
};
export const hasFirebase = () => !!firebaseConfig.projectId;

// Chave gratuita do ArcGIS Location Platform para o mapa de satélite (2 milhões de blocos por mês grátis).
// Sem chave, o satélite da Esri aparece com a marca "API KEY REQUIRED".
export const esriKey = "";

// Só para testes locais com o Firebase Emulator (VITE_EMULATOR=1 no build de teste). Nunca ligado no site publicado.
export const emulator = !!import.meta.env.VITE_EMULATOR;
