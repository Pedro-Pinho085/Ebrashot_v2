import type { ModeId } from './modes';

/** Rating inicial (Elo) de uma conta nova. */
export const START_RATING = 1000;

/** Modos que valem rating: partidas de time com rounds e objetivo. */
export const RANKED_MODES: readonly ModeId[] = ['competitive', 'premier', 'short', 'wingman', 'hostage'];

/** 18 patentes (fauna brasileira), da mais baixa para a mais alta, pelo rating. */
export const TIERS = [
  { name: 'Tatu I', min: 0, color: '#8a6a4a' },
  { name: 'Tatu II', min: 760, color: '#9a7652' },
  { name: 'Tatu III', min: 820, color: '#ab825a' },
  { name: 'Quati I', min: 870, color: '#b0773f' },
  { name: 'Quati II', min: 910, color: '#bf8749' },
  { name: 'Quati III', min: 950, color: '#cf9853' },
  { name: 'Tamanduá I', min: 990, color: '#a9b4bd' },
  { name: 'Tamanduá II', min: 1030, color: '#bac4cc' },
  { name: 'Tamanduá III', min: 1070, color: '#cbd3da' },
  { name: 'Lobo-guará I', min: 1110, color: '#e0a83a' },
  { name: 'Lobo-guará II', min: 1160, color: '#ecbc3c' },
  { name: 'Jaguatirica I', min: 1210, color: '#4fc9b8' },
  { name: 'Jaguatirica II', min: 1260, color: '#5fd8e0' },
  { name: 'Sucuri', min: 1320, color: '#5fa8ff' },
  { name: 'Gavião-real', min: 1390, color: '#8f8cff' },
  { name: 'Harpia', min: 1470, color: '#c77dff' },
  { name: 'Onça-pintada', min: 1560, color: '#ff7a59' },
  { name: 'Onça Lendária', min: 1680, color: '#ff4d6d' },
] as const;

/** Partidas ranqueadas antes de ganhar patente. */
export const PLACEMENT = 5;
export const UNRANKED = 'Sem patente';

export function tierOf(rating: number, played = PLACEMENT): string {
  if (played < PLACEMENT) return UNRANKED;
  let t: string = TIERS[0].name;
  for (const x of TIERS) if (rating >= x.min) t = x.name;
  return t;
}

export const tierColor = (name: string) => TIERS.find((t) => t.name === name)?.color ?? '#7d8790';
/** Índice 1..18 (0 = sem patente), para o desenho da insígnia. */
export const tierIndex = (name: string) => TIERS.findIndex((t) => t.name === name) + 1;
