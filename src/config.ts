// Configuração pública do Firebase (não é segredo: identifica o projeto; a proteção está nas regras do Firestore).
// Preencha com o bloco "firebaseConfig" do console do Firebase. Vazio = modo local (dados só neste navegador).
export const firebaseConfig: Record<string, string> = {
  // apiKey: "...", authDomain: "...", projectId: "...", storageBucket: "...", messagingSenderId: "...", appId: "...",
};
export const hasFirebase = () => !!firebaseConfig.projectId;
