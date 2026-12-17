// Dados iniciais da Central de ajuda. Gravados no Firestore só no primeiro acesso de um administrador;
// depois disso tudo é editado pela própria tela (não por aqui).

export type Ponto = {
  id: string; local: string; uc: string; cliente: string; doc: string; numCliente: string;
  endereco: string; obs: string; order: number; updatedAt?: number; updatedBy?: string;
};
export type Guia = {
  id: string; title: string; cat: string; tags: string; steps: string[]; note: string;
  images: string[]; forClient: boolean; order: number; updatedAt?: number; updatedBy?: string;
};
export type Canal = { nome: string; valor: string; href: string; dica: string };

/** Canais oficiais da Enel Ceará (fonte: Plano de Comunicação de Contingências Enel CE, ago/2026). */
export const CANAIS_ENEL: Canal[] = [
  { nome: "Central de Relacionamento (24h)", valor: "0800 285 0196", href: "tel:08002850196", dica: "Falta de energia e emergências" },
  { nome: "Clientes Corporativos", valor: "0800 285 7887", href: "tel:08002857887", dica: "Unidades em nome da empresa (CNPJ)" },
  { nome: "WhatsApp Elena", valor: "(21) 99601-9608", href: "https://wa.me/5521996019608", dica: "Assistente virtual oficial da Enel" },
  { nome: "WhatsApp Empresas (B2B)", valor: "(85) 99997-7730", href: "https://wa.me/5585999977730", dica: "Atendimento a empresas" },
  { nome: "Site e app Enel Ceará", valor: "enel.com.br", href: "https://www.enel.com.br/pt-ceara.html", dica: "Falta de energia, 2ª via, protocolo" },
  { nome: "Ouvidoria", valor: "0800 280 4100", href: "tel:08002804100", dica: "Se o protocolo não for resolvido" },
];

const EBN = "EBN CERQUEIRA", CNPJ = "24.057.532/0001-23";
const p = (order: number, id: string, local: string, uc: string, cliente: string, doc: string, numCliente: string, endereco: string, obs = ""): Ponto =>
  ({ id, local, uc, cliente, doc, numCliente, endereco, obs, order });

export const PONTOS: Ponto[] = [
  p(1, "pop_brotas", "POP Brotas", "9121604", EBN, CNPJ, "56664650", "Av. Principal de Brotas, 0011, CEP 62.530-000, Miraíma - CE"),
  p(2, "pop_cruzeiro", "POP Cruzeiro", "8710117", EBN, CNPJ, "55727445", "Travessa José Deixeira Matos, 0074, CEP 62.620-000, Irauçuba - CE"),
  p(3, "pop_missi", "POP Missi", "", EBN, CNPJ, "56392766", "Av. Anário Braga, 0088, CEP 62.620-000, Irauçuba / Missi - CE", "Unidade consumidora não consta na planilha."),
  p(4, "anexo_escritorio", "Anexo Escritório / Construtora", "60948066", EBN, CNPJ, "60948066", "Rua 21 de Junho, 0000, CEP 62.620-000, Irauçuba - CE"),
  p(5, "pop_mandacaru", "POP Mandacaru", "63645215", "", "071.811.653-48", "", "", "Está em nome de uma mulher (não é da EBN Cerqueira). Completar nome, nº do cliente e endereço."),
  p(6, "pop_lolaia", "POP Lolaia", "10071797", EBN, CNPJ, "55727478", "Lagoa das Pedras, 0000, CEP 62.620-000, Irauçuba / Lolaia - CE"),
  p(7, "escritorio_iraucuba", "Escritório Irauçuba", "10173459", EBN, CNPJ, "55736518", "Av. Jorge Domingues, 0962, CEP 62.620-000, Irauçuba - CE"),
  p(8, "pop_arraia", "POP Arraia", "55727552", EBN, CNPJ, "55727552", "Povoado Arraia, 0000, CEP 62.620-000, Irauçuba / Coité - CE"),
  p(9, "garagem_iplay", "Garagem iPlay", "", "ERIEL BORGES NERY CERQUEIRA", "040.697.354-70", "63278512", "Rua Xisto Gomes, 000, CEP 62.620-000, Irauçuba - CE", "Unidade consumidora não informada; use o nº do cliente."),
];

const g = (order: number, id: string, title: string, cat: string, tags: string, steps: string[], note = "", images: string[] = [], forClient = false): Guia =>
  ({ id, title, cat, tags, steps, note, images, forClient, order });

export const GUIAS: Guia[] = [
  g(1, "cancelar_recorrencia", "Cliente: desativar o pagamento recorrente na Central do Assinante", "Central do Assinante",
    "cancelar recorrência, tirar débito automático, cartão de crédito, cobrança automática, pagamento recorrente, desativar recorrente, central do assinante",
    [
      "Entre na Central do Assinante com o seu login.",
      "No canto superior direito, clique no seu nome (a setinha ao lado da letra).",
      "No menu que abrir, clique em CONFIGURAÇÕES.",
      "Em \"Configurações de pagamento recorrente\", marque o contrato que deseja cancelar a cobrança recorrente.",
      "Clique no botão CANCELAR RECORRÊNCIA.",
    ],
    "Pronto: as próximas faturas desse contrato deixam de ser cobradas automaticamente.",
    ["/img/guias/recorrencia-1.jpg", "/img/guias/recorrencia-2.jpg"], true),
  g(2, "chamado_enel", "Abrir chamado na Enel por falta de energia em um POP", "Enel",
    "falta de energia, sem luz, queda de energia, apagão, POP desligado, chamado enel, protocolo, unidade consumidora, UC",
    [
      "Abra a aba Contatos Enel e localize o ponto sem energia (POP, escritório ou garagem).",
      "Clique em \"Copiar dados para o chamado\": UC, nº do cliente, titular, CNPJ/CPF e endereço vão juntos.",
      "Ligue para a Central 0800 285 0196 (24h) ou use o WhatsApp Elena (21) 99601-9608. Pontos em nome da empresa também podem ir pela Central de Clientes Corporativos 0800 285 7887.",
      "Informe a unidade consumidora (ou o nº do cliente quando não houver UC) e diga que é falta de energia.",
      "Anote o número do protocolo e a previsão de retorno, e registre nas Tarefas para a equipe acompanhar.",
    ],
    "Se a energia não voltar no prazo informado, ligue de novo com o protocolo. Persistindo, use a Ouvidoria 0800 280 4100."),
];

/** Itens fixos de busca: termos com o mesmo sentido para o assistente (sem acento, minúsculos). */
export const SINONIMOS: string[][] = [
  ["desativar", "cancelar", "tirar", "remover", "desligar", "parar", "excluir", "suspender"],
  ["recorrente", "recorrencia", "automatico", "automatica", "debito"],
  ["pagamento", "pagar", "cobranca", "fatura", "boleto", "mensalidade"],
  ["energia", "luz", "enel", "apagao", "eletrica", "eletricidade"],
  ["uc", "unidade", "consumidora", "instalacao"],
  ["cnpj", "cpf", "documento"],
  ["central", "aplicativo", "app", "portal", "assinante"],
  ["chamado", "protocolo", "reclamacao", "ocorrencia"],
  ["pop", "torre", "ponto"],
];
