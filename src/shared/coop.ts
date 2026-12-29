import type { WeaponId } from './weapons';

/**
 * Cooperativo: até 2 jogadores (CT) contra ondas de bots (TR) que caçam o time.
 * Cada onda é um round; perder todo o time encerra a partida. Vence quem passar da última onda.
 */
export interface Wave {
  /** bots na onda com 1 jogador; cada jogador a mais soma `perExtra` */
  size: number;
  perExtra: number;
  /** dificuldade base dos bots (0 fácil … 3 expert), somada à escolhida no menu - 1 */
  diff: number;
  weapons: WeaponId[];
  armor?: boolean;
  helmet?: boolean;
  heavy?: boolean;
  he?: boolean;
  name: string;
}

export const WAVES: Wave[] = [
  { size: 3, perExtra: 1, diff: 0, weapons: ['glock', 'p250'], name: 'pistolas' },
  { size: 4, perExtra: 1, diff: 0, weapons: ['deagle', 'tec9', 'cz75'], name: 'pistolas pesadas' },
  { size: 5, perExtra: 2, diff: 1, weapons: ['mac10', 'mp9', 'bizon'], armor: true, name: 'submetralhadoras' },
  { size: 5, perExtra: 2, diff: 1, weapons: ['nova', 'mag7', 'ump45'], armor: true, name: 'escopetas' },
  { size: 6, perExtra: 2, diff: 1, weapons: ['galil', 'famas', 'ak47'], armor: true, helmet: true, name: 'fuzis' },
  { size: 7, perExtra: 2, diff: 2, weapons: ['ak47', 'sg553', 'm4a1'], armor: true, helmet: true, he: true, name: 'fuzis e granadas' },
  { size: 7, perExtra: 3, diff: 2, weapons: ['ak47', 'awp', 'ssg08', 'ak47'], armor: true, helmet: true, name: 'atiradores' },
  { size: 9, perExtra: 3, diff: 3, weapons: ['negev', 'ak47', 'm249', 'ak47'], armor: true, helmet: true, heavy: true, name: 'onda final' },
];

export function waveOf(round: number): Wave { return WAVES[Math.max(0, Math.min(WAVES.length - 1, round - 1))]; }
export function waveSize(round: number, humans: number) {
  const w = waveOf(round);
  return Math.min(16, w.size + Math.max(0, humans - 1) * w.perExtra);
}
export function waveDiff(round: number, menuDiff: number) { return Math.max(0, Math.min(3, waveOf(round).diff + menuDiff - 1)); }

/**
 * Curso de armas (tutorial): uma etapa por arma, com alvos parados espalhados a uma distância
 * que combina com a arma. Bata todos para passar; o tempo total vira seu recorde.
 */
export interface CourseStage {
  w: WeaponId;
  targets: number;
  /** distância dos alvos até o spawn (m) */
  near: number;
  far: number;
  time: number;
  tip: string;
}

export const COURSE: CourseStage[] = [
  { w: 'usp', targets: 3, near: 5, far: 16, time: 60, tip: 'Atire parado: andando, a bala espalha. Os alvos aparecem no radar.' },
  { w: 'deagle', targets: 3, near: 8, far: 20, time: 60, tip: 'Um tiro na cabeça derruba. Espere a mira fechar entre os disparos.' },
  { w: 'mp9', targets: 4, near: 6, far: 18, time: 70, tip: 'Segure o gatilho de perto. R recarrega; recarregue atrás de cobertura.' },
  { w: 'm4a1s', targets: 5, near: 12, far: 32, time: 80, tip: 'Rajadas curtas: o recuo sobe e puxa para o lado. Agachado (Ctrl) é mais preciso.' },
  { w: 'awp', targets: 3, near: 22, far: 60, time: 80, tip: 'Botão direito liga a luneta. Pare antes de atirar: em movimento a AWP erra.' },
  { w: 'knife', targets: 2, near: 4, far: 14, time: 60, tip: 'Faca: botão direito é o golpe forte. Pelas costas, um golpe basta.' },
];

export function courseStage(round: number): CourseStage { return COURSE[Math.max(0, Math.min(COURSE.length - 1, round - 1))]; }

export function fmtTime(s: number) {
  const m = Math.floor(s / 60), r = s - m * 60;
  return `${m}:${r < 10 ? '0' : ''}${r.toFixed(1)}`;
}
