import type { Team } from './constants';
import { MAP_LIST, type MapId } from './maps';

/**
 * Escolha e banimento de mapas do Premier (2-2-1 com 6 mapas):
 * o time A bane 2, o time B bane 2, o time A bane o último; o mapa que sobra é jogado
 * e o time B (que não baniu por último) escolhe o lado em que começa.
 */
export interface VetoState {
  pool: MapId[];
  bans: { map: MapId; by: Team }[];
  /** quem bane em cada passo */
  order: Team[];
  /** mapa decidido (depois do último banimento) */
  map: MapId | null;
  /** time que escolhe o lado */
  sidePicker: Team;
  /** lado escolhido pelo sidePicker para começar (null = ainda escolhendo) */
  side: Team | null;
  /** prazo do passo atual (ms desde epoch; o servidor decide sozinho quando estoura) */
  deadline: number;
}

export const VETO_STEP_MS = 20000;

export function newVeto(first: Team = Math.random() < 0.5 ? 'T' : 'CT', now = Date.now()): VetoState {
  const pool = MAP_LIST.map((m) => m.id);
  const other: Team = first === 'T' ? 'CT' : 'T';
  // com N mapas, N-1 banimentos: os dois primeiros de cada time alternados em pares e o último do primeiro time
  const order: Team[] = [];
  for (let i = 0; i < pool.length - 1; i++) order.push(i === pool.length - 2 ? first : Math.floor(i / 2) % 2 === 0 ? first : other);
  return { pool, bans: [], order, map: null, sidePicker: other, side: null, deadline: now + VETO_STEP_MS };
}

/** Time da vez: quem bane, quem escolhe o lado, ou null se terminou. */
export function vetoTurn(v: VetoState): Team | null {
  if (v.bans.length < v.order.length) return v.order[v.bans.length];
  return v.side ? null : v.sidePicker;
}

export const vetoLeft = (v: VetoState) => v.pool.filter((m) => !v.bans.some((b) => b.map === m));
export const vetoDone = (v: VetoState) => !!v.map && !!v.side;

/** Bane um mapa (devolve erro em texto ou null). */
export function vetoBan(v: VetoState, team: Team, map: MapId, now = Date.now()): string | null {
  if (vetoTurn(v) !== team || v.bans.length >= v.order.length) return 'Não é a vez do seu time';
  if (!vetoLeft(v).includes(map)) return 'Mapa indisponível';
  v.bans.push({ map, by: team });
  if (v.bans.length === v.order.length) v.map = vetoLeft(v)[0];
  v.deadline = now + VETO_STEP_MS;
  return null;
}

export function vetoSide(v: VetoState, team: Team, side: Team): string | null {
  if (!v.map || v.side || team !== v.sidePicker) return 'Não é a vez do seu time';
  v.side = side;
  return null;
}

/** Jogada automática (bot ou tempo esgotado): bane um mapa ao acaso, ou escolhe um lado ao acaso. */
export function vetoAuto(v: VetoState, now = Date.now()) {
  const t = vetoTurn(v);
  if (!t) return;
  if (!v.map) { const l = vetoLeft(v); vetoBan(v, t, l[Math.floor(Math.random() * l.length)], now); }
  else vetoSide(v, t, Math.random() < 0.5 ? 'T' : 'CT');
}
