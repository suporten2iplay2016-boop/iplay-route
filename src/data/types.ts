// Modelo de dados do iPlay Route.
// Os nomes de campos das coleções locs, os e teams são os mesmos do arquivo legado,
// para que os dados exportados do navegador possam ser importados sem conversão.

export type LocSeed = { name: string; lat: number; lon: number; base?: boolean };

/** Localidade (coleção "locs"). O id segue o padrão legado: "base" ou "s_<nome_sem_acento>". */
export interface Loc extends LocSeed {
  id: string;
  /** Região nomeada (coleção "regions"); vazio = calculada automaticamente. */
  region?: string;
  updatedAt?: number;
  updatedBy?: string;
}

export const TIPOS = ["Instalação", "Reparo", "Manutenção", "Reativação", "Retirada de equipamento", "Outros serviços"] as const;
export const PRIO = ["Baixa", "Média", "Alta"] as const;
export const STAT = ["Pendente", "Planejada", "Em execução", "Concluída", "Cancelada"] as const;
export type Tipo = (typeof TIPOS)[number];
export type Prio = (typeof PRIO)[number];
export type Stat = (typeof STAT)[number];

/** Ordem de serviço (coleção "os"). Campos legados mantidos; novos são opcionais. */
export interface OS {
  id: string;
  num: string;
  cliente: string;
  loc: string;
  ref?: string;
  tipo: Tipo | string;
  prio: Prio | string;
  equipe?: string;
  status: Stat | string;
  obs?: string;
  /** Número da O.S. no IXC, só informativo (sem integração). */
  ixc?: string;
  /** Rota em que a O.S. foi planejada. */
  rota?: string;
  createdAt?: number;
  updatedAt?: number;
  updatedBy?: string;
}

/** Equipe (coleção "teams"). */
export interface Team {
  id: string;
  nome: string;
  membros?: string;
  start?: string;
  color?: string;
  ativa?: boolean;
}

/** Matriz por vias reais: um documento por origem (coleção "matrix", id = id da localidade). */
export interface MatrixRow {
  id: string;
  /** destino -> [metros, segundos] */
  /** destino -> [metros, segundos, lat do destino, lon do destino] */
  to: Record<string, [number, number, number, number]>;
  /** coordenada da origem quando a linha foi calculada; se a localidade mudar, a linha é refeita */
  lat: number;
  lon: number;
  provider: string;
  at: number;
}

/** Uma rota salva (coleção "routes"). */
export interface SavedRoute {
  id: string;
  date: string; // YYYY-MM-DD local
  name: string;
  team?: string;
  color: string;
  start: string;
  ret: boolean;
  order: string[];
  stops: Record<string, number>;
  km: number;
  travelMin: number;
  serviceMin: number;
  estimated: boolean;
  createdAt: number;
  createdBy?: string;
}

export const OPEN_STATUS: string[] = ["Pendente", "Planejada", "Em execução"];
export const isOpen = (o: Pick<OS, "status">) => OPEN_STATUS.includes(o.status);

/** Tempo padrão de atendimento por tipo (minutos), editável em Configurações. */
export const DEFAULT_SERVICE_MIN: Record<string, number> = {
  "Instalação": 60,
  "Reparo": 40,
  "Manutenção": 40,
  "Reativação": 20,
  "Retirada de equipamento": 20,
  "Outros serviços": 30,
};
