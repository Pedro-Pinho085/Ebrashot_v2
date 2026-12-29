import type { WeaponId } from './weapons';

/**
 * Último de Pé (battle royale reduzido): 18 jogadores, todos contra todos, sem loja e sem renascer.
 * Começa só com faca e colete; armas e granadas ficam espalhadas pelo chão. Uma zona circular
 * fecha em estágios e quem fica fora perde vida. Vence o último vivo.
 */
export interface ZoneStage {
  /** segundos parado mostrando o próximo círculo */
  wait: number;
  /** segundos fechando até o próximo círculo */
  shrink: number;
  /** raio do próximo círculo como fração do atual */
  frac: number;
  /** dano por segundo fora da zona durante este estágio */
  dps: number;
}

export const ZONE_STAGES: ZoneStage[] = [
  { wait: 35, shrink: 25, frac: 0.6, dps: 1 },
  { wait: 22, shrink: 20, frac: 0.55, dps: 3 },
  { wait: 18, shrink: 16, frac: 0.5, dps: 5 },
  { wait: 15, shrink: 15, frac: 0.42, dps: 8 },
  { wait: 12, shrink: 15, frac: 0, dps: 12 },
];

export const ROYALE_PLAYERS = 18;
/** trégua do começo: ninguém fere ninguém, dá tempo de pegar arma */
export const ROYALE_GRACE = 25;
/** itens no chão por jogador */
export const LOOT_PER_PLAYER = 1.8;

/** Tabela de itens: peso relativo. Pistolas e granadas são comuns; snipers e metralhadoras, raras. */
export const LOOT_TABLE: [WeaponId, number][] = [
  ['glock', 5], ['usp', 4], ['p250', 4], ['tec9', 3], ['fiveseven', 3], ['deagle', 3], ['cz75', 2],
  ['mac10', 3], ['mp9', 3], ['ump45', 3], ['mp7', 2], ['p90', 2], ['bizon', 2],
  ['nova', 3], ['mag7', 2], ['xm1014', 1],
  ['galil', 2], ['famas', 2], ['ak47', 2], ['m4a1', 2], ['m4a1s', 1], ['sg553', 1], ['aug', 1],
  ['ssg08', 2], ['awp', 1], ['negev', 1],
  ['he', 4], ['flash', 4], ['smoke', 3], ['molotov', 3], ['health', 5],
];

export function rollLoot(rng: () => number): WeaponId {
  const total = LOOT_TABLE.reduce((s, [, w]) => s + w, 0);
  let r = rng() * total;
  for (const [id, w] of LOOT_TABLE) { r -= w; if (r <= 0) return id; }
  return LOOT_TABLE[0][0];
}

export interface ZoneState {
  x: number; z: number; r: number;
  /** próximo círculo */
  tx: number; tz: number; tr: number;
  /** círculo de onde está fechando */
  fx: number; fz: number; fr: number;
  stage: number;
  /** tempo do estágio */
  t: number;
}

/** Círculo atual dado o estágio e o tempo nele. */
export function zoneNow(z: ZoneState): { x: number; z: number; r: number; shrinking: boolean; left: number; dps: number } {
  const st = ZONE_STAGES[Math.min(z.stage, ZONE_STAGES.length - 1)];
  if (z.stage >= ZONE_STAGES.length) return { x: z.tx, z: z.tz, r: z.tr, shrinking: false, left: 0, dps: ZONE_STAGES[ZONE_STAGES.length - 1].dps };
  if (z.t < st.wait) return { x: z.fx, z: z.fz, r: z.fr, shrinking: false, left: st.wait - z.t, dps: st.dps };
  const k = Math.min(1, (z.t - st.wait) / st.shrink);
  return { x: z.fx + (z.tx - z.fx) * k, z: z.fz + (z.tz - z.fz) * k, r: z.fr + (z.tr - z.fr) * k, shrinking: true, left: st.wait + st.shrink - z.t, dps: st.dps };
}
