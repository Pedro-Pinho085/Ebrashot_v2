import type { WeaponId } from './weapons';

export type ModeId = 'competitive' | 'casual' | 'wingman' | 'deathmatch' | 'armsrace' | 'retakes';

export interface ModeDef {
  id: ModeId;
  name: string;
  desc: string;
  /** tamanho de cada time (null = usa a configuração "jogadores por time") */
  tSize: number | null;
  ctSize: number | null;
  maxRounds: number;
  freeze: number;
  roundTime: number;
  buyTime: number;
  startMoney: number;
  maxMoney: number;
  /** objetivo de bomba (plantar/desarmar) */
  bomb: boolean;
  /** retomada: a bomba já começa plantada */
  retake: boolean;
  /** renascimento contínuo (sem rounds) */
  respawn: boolean;
  respawnDelay: number;
  /** todos contra todos */
  ffa: boolean;
  /** duração da partida nos modos com renascimento (s) */
  timeLimit: number;
  halftime: boolean;
  freeArmor: boolean;
  freeKit: boolean;
  /** bombsites ativos */
  sites: ('A' | 'B')[];
  buy: 'econ' | 'free' | 'none';
  /** segundos de proteção ao renascer */
  protect: number;
}

const base: Omit<ModeDef, 'id' | 'name' | 'desc'> = {
  tSize: null, ctSize: null, maxRounds: 24, freeze: 8, roundTime: 115, buyTime: 20, startMoney: 800, maxMoney: 16000,
  bomb: true, retake: false, respawn: false, respawnDelay: 0, ffa: false, timeLimit: 0, halftime: true,
  freeArmor: false, freeKit: false, sites: ['A', 'B'], buy: 'econ', protect: 0,
};

export const MODES: Record<ModeId, ModeDef> = {
  competitive: {
    ...base, id: 'competitive', name: 'Competitivo',
    desc: '5v5 com economia, MR12 (vence quem fizer 13). Plante ou desarme a C4.',
  },
  casual: {
    ...base, id: 'casual', name: 'Casual', maxRounds: 15, freeze: 6, roundTime: 135, buyTime: 45, startMoney: 1000, maxMoney: 10000,
    freeArmor: true, freeKit: true,
    desc: 'Mais relaxado: colete, capacete e kit grátis, mais tempo de compra, 15 rounds.',
  },
  wingman: {
    ...base, id: 'wingman', name: 'Wingman', tSize: 2, ctSize: 2, maxRounds: 16, freeze: 6, roundTime: 90, maxMoney: 8000,
    sites: ['A'],
    desc: '2v2 com um único bombsite (A). 16 rounds, vence quem fizer 9.',
  },
  deathmatch: {
    ...base, id: 'deathmatch', name: 'Mata-mata', bomb: false, respawn: true, respawnDelay: 2, ffa: true, timeLimit: 600,
    halftime: false, buy: 'free', freeArmor: true, freeze: 3, protect: 1.5, maxRounds: 1,
    desc: 'Todos contra todos por 10 minutos. Renascimento instantâneo e armas grátis.',
  },
  armsrace: {
    ...base, id: 'armsrace', name: 'Corrida Armamentista', bomb: false, respawn: true, respawnDelay: 1.5, timeLimit: 900,
    halftime: false, buy: 'none', freeArmor: true, freeze: 3, protect: 1.5, maxRounds: 1,
    desc: 'Cada abate troca sua arma pela próxima da lista. Vence quem matar com a faca dourada.',
  },
  retakes: {
    ...base, id: 'retakes', name: 'Retomada', tSize: 3, ctSize: 4, maxRounds: 15, freeze: 4, halftime: false, buy: 'none',
    retake: true,
    desc: 'A C4 já está plantada. 4 CT tentam retomar o bombsite contra 3 TR. Equipamento sorteado.',
  },
};

export const MODE_LIST: ModeId[] = ['competitive', 'casual', 'wingman', 'deathmatch', 'armsrace', 'retakes'];

export const isModeId = (v: unknown): v is ModeId => typeof v === 'string' && v in MODES;

/** Escada de armas da Corrida Armamentista (a última é a faca). */
export const ARMS_RACE: WeaponId[] = [
  'ak47', 'm4a1s', 'aug', 'famas', 'galil', 'p90', 'mp7', 'mac10', 'xm1014', 'nova', 'ssg08', 'awp', 'deagle', 'fiveseven', 'glock', 'knife',
];

/** Armas sorteadas no Mata-mata (bots) e cartas da Retomada. */
export const DM_PRIMARIES: WeaponId[] = ['ak47', 'm4a1', 'm4a1s', 'aug', 'sg553', 'famas', 'galil', 'awp', 'ssg08', 'mp9', 'mp7', 'ump45', 'p90', 'xm1014'];
export const RETAKE_CARDS: { primary: WeaponId | null; secondary: WeaponId; nades: ('he' | 'flash' | 'smoke' | 'molotov')[] }[] = [
  { primary: null, secondary: 'deagle', nades: ['flash'] },
  { primary: 'mp9', secondary: 'p250', nades: ['smoke'] },
  { primary: 'ump45', secondary: 'p250', nades: ['he'] },
  { primary: 'galil', secondary: 'glock', nades: ['flash', 'smoke'] },
  { primary: 'famas', secondary: 'usp', nades: ['molotov'] },
  { primary: 'ak47', secondary: 'glock', nades: ['flash'] },
  { primary: 'm4a1', secondary: 'usp', nades: ['smoke'] },
  { primary: 'awp', secondary: 'p250', nades: [] },
];
