import type { WeaponId } from './weapons';

export type ModeId = 'competitive' | 'casual' | 'wingman' | 'deathmatch' | 'armsrace' | 'retakes' | 'hostage' | 'practice';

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
  /** segundos de proteção ao renascer (acaba antes se o jogador atirar) */
  protect: number;
  /** multiplicador da recompensa por abate (Casual paga metade) */
  killRewardMul: number;
  /** rounds de cada bloco de prorrogação (0 = termina empatado) */
  overtime: number;
  /** dinheiro de cada jogador no começo de um bloco de prorrogação */
  otMoney: number;
  /** Treino: dinheiro e munição infinitos, compra em qualquer lugar, noclip e bots parados */
  practice: boolean;
  /** Resgate: reféns nos bombsites, CT precisa levar um até a base */
  hostage: boolean;
}

const base: Omit<ModeDef, 'id' | 'name' | 'desc'> = {
  tSize: null, ctSize: null, maxRounds: 24, freeze: 8, roundTime: 115, buyTime: 20, startMoney: 800, maxMoney: 16000,
  bomb: true, retake: false, respawn: false, respawnDelay: 0, ffa: false, timeLimit: 0, halftime: true,
  freeArmor: false, freeKit: false, sites: ['A', 'B'], buy: 'econ', protect: 0, killRewardMul: 1, overtime: 0, otMoney: 0, practice: false, hostage: false,
};

export const MODES: Record<ModeId, ModeDef> = {
  competitive: {
    ...base, id: 'competitive', name: 'Competitivo', overtime: 6, otMoney: 12500,
    desc: '5v5 com economia, MR12 (vence quem fizer 13). Empate em 12–12 vai para prorrogação MR3 com $12.500.',
  },
  casual: {
    ...base, id: 'casual', name: 'Casual', maxRounds: 15, freeze: 6, roundTime: 135, buyTime: 45, startMoney: 1000, maxMoney: 10000,
    freeArmor: true, freeKit: true, killRewardMul: 0.5,
    desc: 'Mais relaxado: colete, capacete e kit grátis, 45 s de compra, abates pagam metade. Vence quem fizer 8.',
  },
  wingman: {
    ...base, id: 'wingman', name: 'Wingman', tSize: 2, ctSize: 2, maxRounds: 16, freeze: 6, roundTime: 90, maxMoney: 8000,
    sites: ['A'], overtime: 2, otMoney: 8000,
    desc: '2v2 com um único bombsite (A). Vence quem fizer 9; em 8–8, prorrogação até alguém abrir 2 de vantagem.',
  },
  deathmatch: {
    ...base, id: 'deathmatch', name: 'Mata-mata', bomb: false, respawn: true, respawnDelay: 2, ffa: true, timeLimit: 600,
    halftime: false, buy: 'free', freeArmor: true, freeze: 3, protect: 3, maxRounds: 1,
    desc: 'Todos contra todos por 10 min. Escolha suas armas na loja (B): elas voltam a cada renascimento. Vence quem fizer mais pontos; a arma bônus vale +50%.',
  },
  armsrace: {
    ...base, id: 'armsrace', name: 'Corrida Armamentista', bomb: false, respawn: true, respawnDelay: 1.5, timeLimit: 900,
    halftime: false, buy: 'none', freeArmor: true, freeze: 3, protect: 1.5, maxRounds: 1,
    desc: 'A cada 2 abates sua arma sobe de nível. Facada rouba um nível da vítima. Vence quem matar com a faca no último nível.',
  },
  retakes: {
    ...base, id: 'retakes', name: 'Retomada', tSize: 3, ctSize: 4, maxRounds: 15, freeze: 4, halftime: false, buy: 'none',
    retake: true,
    desc: 'A C4 já está plantada. 4 CT retomam o bombsite contra 3 TR. No congelamento, escolha sua carta de equipamento (B): pistolas no início, rifles a partir do 4º round.',
  },
  hostage: {
    ...base, id: 'hostage', name: 'Resgate', bomb: false, hostage: true, maxRounds: 16, overtime: 6, otMoney: 12500,
    desc: '2 reféns, um em cada bombsite, guardados pelos TR. O CT vence levando um refém até a base CT (segure E perto dele; quem carrega fica mais lento). O TR vence se o tempo acabar. Vence quem fizer 9.',
  },
  practice: {
    ...base, id: 'practice', name: 'Treino', bomb: false, respawn: true, respawnDelay: 1, timeLimit: 3 * 3600, halftime: false,
    freeze: 1, maxRounds: 1, startMoney: 16000, freeArmor: true, practice: true,
    desc: 'Sem pressão: dinheiro e munição infinitos, loja em qualquer lugar, granadas que voltam para a mão com prévia da trajetória, voo livre (V) e bots parados como alvo.',
  },
};

export const MODE_LIST: ModeId[] = ['competitive', 'casual', 'wingman', 'deathmatch', 'armsrace', 'retakes', 'hostage', 'practice'];

export const isModeId = (v: unknown): v is ModeId => typeof v === 'string' && v in MODES;

/** Escada de armas da Corrida Armamentista (a última é a faca). */
export const ARMS_RACE: WeaponId[] = [
  'ak47', 'm4a1s', 'aug', 'famas', 'galil', 'p90', 'mp7', 'mac10', 'xm1014', 'nova', 'ssg08', 'awp', 'deagle', 'fiveseven', 'glock', 'knife',
];

/** Armas sorteadas no Mata-mata (bots e quem liga "armas aleatórias"). */
export const DM_PRIMARIES: WeaponId[] = ['ak47', 'm4a1', 'm4a1s', 'aug', 'sg553', 'famas', 'galil', 'awp', 'ssg08', 'mp9', 'mp7', 'ump45', 'p90', 'xm1014'];
/** Arma por time: [TR, CT]. */
type TW = WeaponId | [WeaponId, WeaponId];
export interface RetakeCard { name: string; primary: TW | null; secondary: TW; nades: ('he' | 'flash' | 'smoke' | 'molotov')[]; armor: boolean; helmet: boolean; awp?: boolean }

const PISTOL: TW = ['glock', 'usp'];
/** Cartas da Retomada por fase da partida (como no CS2: pistola → leve → completa). */
export const RETAKE_DECKS: { from: number; cards: RetakeCard[] }[] = [
  { from: 1, cards: [
    { name: 'Pistola + colete', primary: null, secondary: PISTOL, nades: ['flash'], armor: true, helmet: false },
    { name: 'Desert Eagle', primary: null, secondary: 'deagle', nades: [], armor: false, helmet: false },
    { name: 'Pistola + utilitários', primary: null, secondary: PISTOL, nades: ['smoke', 'he'], armor: false, helmet: false },
    { name: 'P250 + molotov', primary: null, secondary: 'p250', nades: ['molotov'], armor: false, helmet: false },
  ] },
  { from: 2, cards: [
    { name: 'SMG', primary: ['mac10', 'mp9'], secondary: PISTOL, nades: ['flash'], armor: true, helmet: true },
    { name: 'Escopeta', primary: 'nova', secondary: PISTOL, nades: ['smoke'], armor: true, helmet: true },
    { name: 'Rifle leve', primary: ['galil', 'famas'], secondary: PISTOL, nades: [], armor: true, helmet: false },
    { name: 'Scout', primary: 'ssg08', secondary: PISTOL, nades: ['flash'], armor: true, helmet: false },
    { name: 'Deagle + colete', primary: null, secondary: 'deagle', nades: ['he', 'flash'], armor: true, helmet: true },
  ] },
  { from: 4, cards: [
    { name: 'Rifle', primary: ['ak47', 'm4a1'], secondary: PISTOL, nades: ['smoke', 'flash'], armor: true, helmet: true },
    { name: 'Rifle + molotov', primary: ['ak47', 'm4a1s'], secondary: PISTOL, nades: ['molotov'], armor: true, helmet: true },
    { name: 'Rifle com luneta', primary: ['sg553', 'aug'], secondary: PISTOL, nades: ['flash'], armor: true, helmet: true },
    { name: 'AWP', primary: 'awp', secondary: 'p250', nades: ['flash'], armor: true, helmet: true, awp: true },
    { name: 'Rifle + HE', primary: ['ak47', 'm4a1'], secondary: PISTOL, nades: ['he'], armor: true, helmet: true },
  ] },
];

export const retakeDeck = (round: number) => RETAKE_DECKS.filter((d) => round >= d.from).pop()!.cards;
export const teamWeapon = (w: TW, team: 'T' | 'CT'): WeaponId => (Array.isArray(w) ? w[team === 'T' ? 0 : 1] : w);

/** Pontos de um abate no Mata-mata: armas mais fracas valem um pouco mais. */
export function dmPoints(cls: string, hs: boolean, bonus: boolean): number {
  let p = 10 + (cls === 'pistol' ? 2 : cls === 'smg' || cls === 'shotgun' ? 1 : cls === 'knife' ? 5 : 0) + (hs ? 3 : 0);
  if (bonus) p = Math.round(p * 1.5);
  return p;
}

/** Quantos abates cada nível da Corrida Armamentista exige. */
export const ARMS_RACE_KILLS = 2;
