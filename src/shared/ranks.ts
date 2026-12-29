import type { ModeId } from './modes';

/** Rating inicial (Elo) de uma conta nova. */
export const START_RATING = 1000;

/** Modos que valem rating: partidas de time com rounds e objetivo. */
export const RANKED_MODES: readonly ModeId[] = ['competitive', 'premier', 'short', 'wingman', 'hostage'];

export const TIERS = [
  { name: 'Bronze', min: 0, color: '#b0773f' },
  { name: 'Prata', min: 900, color: '#b9c3cc' },
  { name: 'Ouro', min: 1050, color: '#e8b931' },
  { name: 'Platina', min: 1200, color: '#5fd0c9' },
  { name: 'Diamante', min: 1350, color: '#6fa8ff' },
  { name: 'Mestre', min: 1500, color: '#c77dff' },
  { name: 'Lenda', min: 1700, color: '#ff5d5d' },
] as const;

export function tierOf(rating: number): string {
  let t: string = TIERS[0].name;
  for (const x of TIERS) if (rating >= x.min) t = x.name;
  return t;
}

export const tierColor = (name: string) => TIERS.find((t) => t.name === name)?.color ?? '#ccc';
