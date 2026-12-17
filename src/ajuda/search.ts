// Assistente da Central de ajuda: busca nos guias e nos pontos Enel cadastrados.
// Funciona sem inteligência artificial paga: entende a pergunta por palavras-chave, sinônimos e radicais.
import { SINONIMOS, type Guia, type Ponto } from "./seed";

const STOP = new Set(("a o e de da do das dos em no na nos nas um uma uns umas para pra pro por com como que qual quais " +
  "eu ele ela voce se meu minha seu sua isso esse essa este esta onde quando faz fazer faco ser estar tem ter " +
  "ao aos as os mais menos ja nao sim muito pelo pela quero queria preciso gostaria saber sobre algum alguma ou la aqui").split(" "));

/** minúsculo, sem acento, só letras e números */
export const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
/** radical simples: as 5 primeiras letras bastam para "recorrente" = "recorrência", "cancelar" = "cancelamento" */
export const key = (w: string) => (w.length > 5 ? w.slice(0, 5) : w);
export const words = (s: string) => norm(s).split(" ").filter(w => w && !STOP.has(w));
const keys = (s: string) => new Set(words(s).map(key));

const SYN = new Map<string, Set<string>>();
for (const grp of SINONIMOS) { const ks = grp.map(key); for (const k of ks) { const s = SYN.get(k) || new Set(); ks.forEach(x => x !== k && s.add(x)); SYN.set(k, s); } }

const ENEL_INTENT = new Set(["energia", "luz", "enel", "apagao", "eletrica", "uc", "unidade", "consumidora", "cnpj", "cpf", "titular"].map(key));
// palavras que aparecem em quase todo ponto e não ajudam a escolher um
const GENERIC = new Set(["pop", "escritorio", "anexo", "construtora", "iplay", "iraucuba"].map(key));

export type Hit<T> = { item: T; score: number };
export type Resposta = { guias: Hit<Guia>[]; pontos: Ponto[]; enel: boolean; vazio: boolean };

/** Pontua um guia: título e palavras-chave pesam mais que o texto dos passos. */
export function scoreGuide(q: string, gd: Guia): number {
  const qk = keys(q); if (!qk.size) return 0;
  const f: [Set<string>, number][] = [[keys(gd.title), 3], [keys(gd.tags), 3], [keys(gd.cat), 1.5], [keys(gd.steps.join(" ") + " " + gd.note), 1]];
  let s = 0;
  for (const k of qk) {
    let best = 0;
    for (const [set, w] of f) {
      if (set.has(k)) best = Math.max(best, w);
      else for (const y of SYN.get(k) || []) if (set.has(y)) best = Math.max(best, w * 0.7);
    }
    s += best;
  }
  return s / Math.sqrt(qk.size); // perguntas longas não ganham só por serem longas
}

/** Pontos Enel citados pelo nome ("Brotas", "Lolaia") ou por um número (UC, nº do cliente, documento). */
export function findPoints(q: string, pontos: Ponto[]): Ponto[] {
  const qk = keys(q), digits = (q.match(/\d{5,}/g) || []);
  return pontos.filter(p => {
    const nk = [...keys(p.local)].filter(k => !GENERIC.has(k));
    if (nk.some(k => qk.has(k))) return true;
    const nums = [p.uc, p.numCliente, p.doc].map(x => x.replace(/\D/g, "")).filter(Boolean);
    return digits.some(d => nums.some(n => n.includes(d)));
  });
}

export function answer(q: string, guias: Guia[], pontos: Ponto[]): Resposta {
  const qk = keys(q);
  const ranked = guias.map(item => ({ item, score: scoreGuide(q, item) })).filter(h => h.score >= 1.6).sort((a, b) => b.score - a.score);
  // só mostra guias perto do melhor, para não poluir a resposta
  const top = ranked.filter(h => h.score >= ranked[0]?.score * 0.6).slice(0, 3);
  const pontos2 = findPoints(q, pontos);
  const enel = pontos2.length > 0 || [...qk].some(k => ENEL_INTENT.has(k));
  return { guias: top, pontos: pontos2, enel, vazio: !top.length && !pontos2.length && !enel };
}

/** Sugestões quando nada bate: os guias com qualquer ponto de contato com a pergunta. */
export function sugestoes(q: string, guias: Guia[]): Guia[] {
  return guias.map(item => ({ item, score: scoreGuide(q, item) })).filter(h => h.score >= 0.9).sort((a, b) => b.score - a.score).slice(0, 3).map(h => h.item);
}

/** Texto do ponto para colar no chamado da Enel. */
export function textoChamado(p: Ponto): string {
  return [
    `Local: ${p.local}`,
    `Unidade consumidora (UC): ${p.uc || "não consta"}`,
    p.numCliente && `Nº do cliente: ${p.numCliente}`,
    p.cliente && `Titular: ${p.cliente}`,
    p.doc && `${p.doc.replace(/\D/g, "").length > 11 ? "CNPJ" : "CPF"}: ${p.doc}`,
    p.endereco && `Endereço: ${p.endereco}`,
  ].filter(Boolean).join("\n");
}

/** Passo a passo pronto para mandar ao cliente pelo WhatsApp. */
export function textoGuia(gd: Guia): string {
  const t = gd.title.replace(/^Cliente:\s*/i, "");
  return `*${t.charAt(0).toUpperCase() + t.slice(1)}*\n\n${gd.steps.map((s, i) => `${i + 1}. ${s}`).join("\n")}${gd.note ? `\n\n${gd.note}` : ""}`;
}
