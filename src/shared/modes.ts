import type { WeaponId } from './weapons';

/** Arma por time: [TR, CT]. */
export type TW = WeaponId | [WeaponId, WeaponId];

export type ModeId = 'competitive' | 'premier' | 'short' | 'casual' | 'wingman' | 'deathmatch' | 'tdm' | 'dmteam' | 'armsrace' | 'demolition'
  | 'lowgrav' | 'retakes' | 'hostage' | 'expert' | 'hsonly' | 'stabzap' | 'trigger' | 'practice' | 'coop' | 'course' | 'royale';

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
  /** grupo no menu */
  group: 'main' | 'war' | 'mini';
  /** estilo mata-mata: loja livre que volta a cada renascimento, pontos por abate e arma bônus */
  dm: boolean;
  /** mata-mata com times: o placar do time soma abates ('kills') ou pontos ('points') */
  dmTeam: 'kills' | 'points' | null;
  /** equipamento fixo a cada renascimento/round (substitui a compra) */
  loadout: Loadout | null;
  /** Demolição: arma do round sai da escada conforme os abates do round anterior */
  demolition: boolean;
  /** multiplicador da gravidade e snipers precisos no ar */
  gravity: number;
  airAim: boolean;
  /** Especialista em Armas: cada arma só pode ser comprada uma vez por partida */
  onceWeapons: boolean;
  /** só tiros na cabeça causam dano (faca, granadas e Zeus continuam valendo) */
  hsOnly: boolean;
  /** Disciplina de Gatilho: cada disparo que não acerta ninguém tira esta vida do atirador */
  missDmg: number;
  /** Premier: escolha e banimento de mapas antes da partida */
  veto: boolean;
  /** loja com equipamento extra (armas brancas, escudo, minas, cargas, rastreio, cura, armadura pesada, botas) */
  gear: boolean;
  /** Cooperativo: humanos no CT contra ondas de bots TR que caçam o time */
  coop: boolean;
  /** Curso de armas: uma etapa por arma contra alvos parados, cronometrado */
  course: boolean;
  /** Último de Pé: battle royale reduzido (zona que fecha, itens no chão, sem renascer) */
  royale: boolean;
}

/** Equipamento fixo de um modo (arma por time: [TR, CT]). */
export interface Loadout { primary: TW | null; secondary: TW | null; nades?: Partial<Record<'he' | 'flash' | 'smoke' | 'molotov', number>>; zeus?: boolean; armor?: boolean; helmet?: boolean }

const base: Omit<ModeDef, 'id' | 'name' | 'desc'> = {
  tSize: null, ctSize: null, maxRounds: 24, freeze: 8, roundTime: 115, buyTime: 20, startMoney: 800, maxMoney: 16000,
  bomb: true, retake: false, respawn: false, respawnDelay: 0, ffa: false, timeLimit: 0, halftime: true,
  freeArmor: false, freeKit: false, sites: ['A', 'B'], buy: 'econ', protect: 0, killRewardMul: 1, overtime: 0, otMoney: 0, practice: false, hostage: false,
  group: 'main', dm: false, dmTeam: null, loadout: null, demolition: false, gravity: 1, airAim: false, onceWeapons: false, hsOnly: false, missDmg: 0, veto: false, gear: false, coop: false, course: false, royale: false,
};
const dmBase: Omit<ModeDef, 'id' | 'name' | 'desc'> = {
  ...base, bomb: false, respawn: true, respawnDelay: 2, timeLimit: 600, halftime: false, buy: 'free', freeArmor: true, freeze: 3, protect: 3, maxRounds: 1, dm: true,
};

export const MODES: Record<ModeId, ModeDef> = {
  competitive: {
    ...base, id: 'competitive', name: 'Competitivo', overtime: 6, otMoney: 12500,
    desc: '5v5 com economia e fogo amigo, MR12 (vence quem fizer 13; dá para escolher 30 rounds). Empate vai para prorrogação MR3 com $12.500.',
  },
  premier: {
    ...base, id: 'premier', name: 'Premier', overtime: 6, otMoney: 12500, veto: true,
    desc: 'Competitivo com escolha e banimento: antes do jogo os times banem mapas em turnos (2-2-1) e o mapa que sobra é jogado; o time que não banir por último escolhe o lado.',
  },
  short: {
    ...base, id: 'short', name: 'Competitivo Curto', maxRounds: 16,
    desc: '5v5 com economia e fogo amigo, melhor de 16 (vence quem fizer 9). Empate em 8–8 termina empatado.',
  },
  casual: {
    ...base, id: 'casual', name: 'Casual', gear: true, maxRounds: 15, freeze: 6, roundTime: 135, buyTime: 45, startMoney: 1000, maxMoney: 10000,
    freeArmor: true, freeKit: true, killRewardMul: 0.5,
    desc: 'Mais relaxado: colete, capacete e kit grátis, 45 s de compra, abates pagam metade. Vence quem fizer 8.',
  },
  wingman: {
    ...base, id: 'wingman', name: 'Wingman', tSize: 2, ctSize: 2, maxRounds: 16, freeze: 6, roundTime: 90, maxMoney: 8000,
    sites: ['A'], overtime: 2, otMoney: 8000,
    desc: '2v2 com um único bombsite (A). Vence quem fizer 9; em 8–8, prorrogação até alguém abrir 2 de vantagem.',
  },
  deathmatch: {
    ...dmBase, id: 'deathmatch', name: 'Mata-mata', ffa: true,
    desc: 'Todos contra todos por 10 min. Escolha suas armas na loja (B): elas voltam a cada renascimento. Vence quem fizer mais pontos; a arma bônus vale +50%.',
  },
  tdm: {
    ...dmBase, id: 'tdm', name: 'Mata-mata: Time x Time', dmTeam: 'kills',
    desc: 'TR contra CT por 10 min com renascimento. Cada abate soma 1 para o seu time; vence o time com mais abates.',
  },
  dmteam: {
    ...dmBase, id: 'dmteam', name: 'Mata-mata Clássico em Equipe', dmTeam: 'points',
    desc: 'Times com renascimento e pontos por abate (arma bônus +50%, armas fracas valem mais). O time soma os pontos dos jogadores; vence quem tiver mais em 10 min.',
  },
  armsrace: {
    ...base, id: 'armsrace', name: 'Corrida Armamentista', group: 'war', bomb: false, respawn: true, respawnDelay: 1.5, timeLimit: 900,
    halftime: false, buy: 'none', freeArmor: true, freeze: 3, protect: 1.5, maxRounds: 1,
    desc: 'A cada 2 abates sua arma sobe de nível. Facada rouba um nível da vítima. Vence quem matar com a faca no último nível.',
  },
  demolition: {
    ...base, id: 'demolition', name: 'Demolição', group: 'war', maxRounds: 20, freeze: 4, roundTime: 90, buy: 'none', sites: ['A'],
    demolition: true, freeArmor: true, killRewardMul: 0,
    desc: 'Bomba num único bombsite, sem loja. Todo mundo começa com rifle; quem mata no round desce para uma arma mais difícil no próximo. 20 rounds, vence quem fizer 11.',
  },
  lowgrav: {
    ...base, id: 'lowgrav', name: 'Atiradores Voadores', group: 'war', maxRounds: 16, freeze: 4, roundTime: 105, buy: 'none',
    gravity: 0.4, airAim: true, loadout: { primary: 'ssg08', secondary: null, armor: true, helmet: true },
    desc: 'Gravidade baixa, só SSG 08 e faca, e a SSG 08 é precisa no ar. Com bomba; vence quem fizer 9.',
  },
  retakes: {
    ...base, id: 'retakes', name: 'Retomada', group: 'war', tSize: 3, ctSize: 4, maxRounds: 15, freeze: 4, halftime: false, buy: 'none',
    retake: true,
    desc: 'A C4 já está plantada. 4 CT retomam o bombsite contra 3 TR. No congelamento, escolha sua carta de equipamento (B): pistolas no início, rifles a partir do 4º round.',
  },
  coop: {
    ...base, id: 'coop', name: 'Cooperativo', group: 'war', ctSize: 2, maxRounds: 8, freeze: 12, buyTime: 25, roundTime: 150, startMoney: 1600,
    halftime: false, bomb: false, coop: true, gear: true,
    desc: 'Você (e um amigo, ou um bot aliado) no CT contra 8 ondas de bots que caçam o time: pistolas, SMGs, escopetas, fuzis, atiradores e a onda final com armadura pesada. Dinheiro entre ondas; se o time cair, acabou.',
  },
  royale: {
    ...base, id: 'royale', name: 'Último de Pé', group: 'war', tSize: 9, ctSize: 9, maxRounds: 1, freeze: 6, roundTime: 420, halftime: false,
    bomb: false, buy: 'none', ffa: true, royale: true, killRewardMul: 0,
    desc: '18 jogadores, todos contra todos, sem loja e sem renascer. Começa com faca e colete; armas, granadas e injeções estão espalhadas pelo chão (E troca de arma). A zona fecha em 5 estágios e fora dela você perde vida. Vence o último vivo.',
  },
  course: {
    ...base, id: 'course', name: 'Curso de Armas', group: 'mini', ctSize: 1, maxRounds: 6, freeze: 3, roundTime: 80, halftime: false, bomb: false, buy: 'none',
    course: true, killRewardMul: 0,
    desc: 'Tutorial cronometrado: USP, Desert Eagle, MP9, M4A1-S, AWP e faca contra alvos parados, com uma dica por arma. Bata seu recorde.',
  },
  hostage: {
    ...base, id: 'hostage', name: 'Resgate', gear: true, bomb: false, hostage: true, maxRounds: 16, overtime: 6, otMoney: 12500,
    desc: '2 reféns, um em cada bombsite, guardados pelos TR. O CT vence levando um refém até a base CT (segure E perto dele; quem carrega fica mais lento). O TR vence se o tempo acabar. Vence quem fizer 9.',
  },
  expert: {
    ...base, id: 'expert', name: 'Especialista em Armas', group: 'mini', maxRounds: 16, overtime: 6, otMoney: 12500, onceWeapons: true,
    desc: 'Competitivo 5v5 em que cada arma só pode ser comprada uma vez por partida por jogador: planeje quando gastar a AWP e o rifle. Vence quem fizer 9.',
  },
  hsonly: {
    ...dmBase, id: 'hsonly', name: 'Só Headshot', group: 'mini', ffa: true, timeLimit: 480, hsOnly: true,
    desc: 'Mata-mata todos contra todos em que só tiro na cabeça causa dano (faca, granadas e Zeus continuam valendo). 8 min.',
  },
  stabzap: {
    ...base, id: 'stabzap', name: 'Faca e Choque', group: 'mini', maxRounds: 16, freeze: 4, roundTime: 90, buy: 'none', bomb: false, freeArmor: true,
    loadout: { primary: null, secondary: null, nades: { he: 1 }, zeus: true },
    desc: 'Só faca, Zeus e uma HE por round. Rounds de eliminação sem bomba; vence quem fizer 9.',
  },
  trigger: {
    ...base, id: 'trigger', name: 'Disciplina de Gatilho', group: 'mini', maxRounds: 16, buyTime: 30, startMoney: 1000, missDmg: 5,
    desc: 'Competitivo em que cada disparo que não acerta ninguém tira 5 de vida de quem atirou (escopeta conta o disparo inteiro). Vence quem fizer 9.',
  },
  practice: {
    ...base, id: 'practice', name: 'Treino', gear: true, bomb: false, respawn: true, respawnDelay: 1, timeLimit: 3 * 3600, halftime: false,
    freeze: 1, maxRounds: 1, startMoney: 16000, freeArmor: true, practice: true,
    desc: 'Sem pressão: dinheiro e munição infinitos, loja em qualquer lugar, granadas que voltam para a mão com prévia da trajetória, voo livre (V) e bots parados como alvo.',
  },
};

export const MODE_LIST: ModeId[] = [
  'competitive', 'premier', 'short', 'casual', 'wingman', 'hostage', 'deathmatch', 'tdm', 'dmteam', 'retakes', 'coop', 'royale', 'practice', 'course',
  'armsrace', 'demolition', 'lowgrav', 'expert', 'hsonly', 'stabzap', 'trigger',
];
export const MODE_GROUPS: { id: ModeDef['group']; name: string }[] = [
  { id: 'main', name: 'Principais' }, { id: 'war', name: 'Jogos de guerra' }, { id: 'mini', name: 'Minimodos' },
];

/** Escada da Demolição (da arma mais fácil para a mais difícil; um abate no round desce um degrau). */
export const DEMOLITION: TW[] = [
  ['ak47', 'm4a1'], ['galil', 'famas'], 'ssg08', 'p90', ['mac10', 'mp9'], 'nova', 'deagle', 'p250', ['glock', 'usp'], 'fiveseven',
];

export const isModeId = (v: unknown): v is ModeId => typeof v === 'string' && v in MODES;

/** Escada de armas da Corrida Armamentista (a última é a faca). */
export const ARMS_RACE: WeaponId[] = [
  'ak47', 'm4a1s', 'aug', 'famas', 'galil', 'p90', 'mp7', 'mac10', 'xm1014', 'nova', 'ssg08', 'awp', 'deagle', 'fiveseven', 'glock', 'knife',
];

/** Armas sorteadas no Mata-mata (bots e quem liga "armas aleatórias"). */
export const DM_PRIMARIES: WeaponId[] = ['ak47', 'm4a1', 'm4a1s', 'aug', 'sg553', 'famas', 'galil', 'awp', 'ssg08', 'mp9', 'mp7', 'ump45', 'p90', 'xm1014'];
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
