import type { Team } from './constants';
import type { V3 } from './math';
import type { Mat } from './map';
import type { Cmd, PlayerState } from './player';
import type { BuyItemId, GrenadeId, WeaponId } from './weapons';
import type { MapId } from './maps';
import type { ModeId } from './modes';
import type { VetoState } from './veto';

export type Phase = 'freeze' | 'live' | 'post' | 'over';

export interface PlayerNet {
  id: number; n: string; tm: Team; a: boolean; bot: boolean;
  x: number; y: number; z: number; vx: number; vz: number; og: boolean;
  yw: number; pt: number; dk: number; w: WeaponId;
  hp: number; ar: number; hm: boolean; kit: boolean; mo: number;
  k: number; d: number; as: number; c4: boolean; sp: boolean; ping: number;
  /** pontos do Mata-mata */
  pts: number;
  /** cosmético da arma na mão (spec do item, ver items.ts; '' = padrão) */
  sk: string;
  /** luvas (spec) e kit de música equipados */
  gl?: string; mu?: string;
  /** dano total causado na partida (ADR = dm / rounds) e MVPs */
  dm: number; mv: number;
  /** revelado pela granada de rastreio inimiga (o time de quem vê enxerga através das paredes) */
  rv?: boolean;
  /** escudo guardado nas costas, armadura pesada e botas de salto (visual) */
  bk?: boolean; hv?: boolean; ex?: boolean;
}

/** Linha do relatório de dano do round (CS imprime no console; aqui vai para um painel). */
export interface DmgRow { id: number; n: string; tm: Team; given: number; gh: number; taken: number; th: number }

/** Estatísticas de um jogador no fim da partida. */
export interface MatchStat {
  id: number; n: string; tm: Team; bot: boolean; k: number; d: number; a: number;
  /** dano médio por round, % de abates com headshot, MVPs, dano de utilitários, inimigos cegados, primeiros abates */
  adr: number; hs: number; mvp: number; ud: number; ef: number; fk: number; pts: number;
  /** abates por arma (contadores dos itens) */
  kw?: Partial<Record<WeaponId, number>>;
}

export type VoteKind = 'kick' | 'timeout' | 'surrender';

/** Um round já jogado: lado vencedor e motivo. */
export interface RoundHist { w: Team; r: 'elim' | 'bomb' | 'defuse' | 'time' | 'rescue' | 'surrender' }

export interface MePriv { st: PlayerState; money: number; hp: number; armor: number; helmet: boolean; kit: boolean; plantP: number; defuseP: number; /** progresso pegando refém */ hostP: number; canBuy: boolean; flashEnd: number; lvl: number; respawnIn: number;
  /** abates no nível atual (Corrida Armamentista) */
  lk: number;
  /** Retomada: cartas oferecidas (só no congelamento) e a escolhida */
  cards: string[]; card: number;
  /** Mata-mata: armas aleatórias ligadas, arma bônus atual e se a compra ainda troca a arma na hora */
  dmRnd: boolean; bonus: WeaponId | ''; buyNow: boolean;
}

export interface HostageNet { x: number; y: number; z: number; c: number; r: boolean }
export interface GrenadeNet { id: number; g: GrenadeId; x: number; y: number; z: number }
export interface SmokeNet { id: number; x: number; y: number; z: number; age: number; life: number; /** buraco aberto por HE (0..1) */ cl: number }
export interface FireNet { id: number; x: number; y: number; z: number; r: number; age: number; life: number }
/** mina de impulso, carga de demolição ou granada de rastreio grudada (n = normal da superfície; mine = é sua) */
export interface StuckNet { id: number; k: 'bump' | 'breach' | 'tag'; x: number; y: number; z: number; nx: number; ny: number; nz: number; on: boolean; mine: boolean }
export interface ItemNet { id: number; w: WeaponId; x: number; y: number; z: number; yw: number }

export interface BombNet {
  st: 'carried' | 'dropped' | 'planted' | 'defused' | 'exploded' | 'none';
  x: number; y: number; z: number; site: 'A' | 'B' | ''; left: number; carrier: number; defuser: number;
}

export interface RoundNet {
  phase: Phase; left: number; round: number; sT: number; sCT: number; buyLeft: number; maxRounds: number; mode: ModeId; map: MapId;
}

export type GameEvent =
  | { e: 'shot'; id: number; w: WeaponId; o: V3; end: V3; sup?: boolean; pi?: number }
  /** decoy imitando um tiro da arma do dono */
  | { e: 'decoy'; p: V3; w: WeaponId }
  | { e: 'impact'; p: V3; n: V3; m: Mat; id: number }
  | { e: 'hit'; att: number; vic: number; dmg: number; hg: number; p: V3; armor: boolean }
  /** as: quem deu assistência; fa: assistência de flash; ns: sem luneta; sm: através da fumaça; bl: o assassino estava cego */
  | { e: 'kill'; k: number; v: number; w: WeaponId | 'bomb' | 'world'; hs: boolean; wb: boolean; as?: number; fa?: number; ns?: boolean; sm?: boolean; bl?: boolean }
  /** relatório de dano (ao morrer e no fim do round) */
  | { e: 'dmgrep'; rows: DmgRow[] }
  /** MVP do round */
  | { e: 'mvp'; id: number; why: string }
  | { e: 'melee'; id: number; heavy: boolean; hit: boolean; w?: WeaponId }
  /** escudo segurou um tiro ou golpe */
  | { e: 'block'; id: number }
  /** aplicou a injeção de cura */
  | { e: 'heal'; id: number }
  /** rastreio, mina ou carga grudou */
  | { e: 'stick'; g: GrenadeId; p: V3 }
  | { e: 'throw'; id: number; g: GrenadeId }
  | { e: 'det'; g: GrenadeId | 'bomb'; p: V3 }
  | { e: 'flash'; id: number; dur: number }
  | { e: 'bounce'; p: V3 }
  | { e: 'reload'; id: number; w: WeaponId }
  | { e: 'dry'; id: number }
  | { e: 'jump'; id: number }
  | { e: 'land'; id: number }
  | { e: 'planted'; site: 'A' | 'B'; p: V3; by: number }
  | { e: 'defused'; by: number }
  | { e: 'plantStart'; id: number }
  | { e: 'defuseStart'; id: number; kit: boolean }
  | { e: 'roundStart'; round: number }
  | { e: 'live' }
  | { e: 'roundEnd'; win: Team; reason: string }
  | { e: 'matchEnd'; win: Team | 'draw'; best?: string; stats?: MatchStat[]; hist?: RoundHist[] }
  | { e: 'halftime' }
  | { e: 'course'; t: number; done: boolean; stage: number }
  | { e: 'msg'; text: string }
  | { e: 'buy'; ok: boolean; item: BuyItemId; reason?: string }
  | { e: 'pickup'; id: number; w: WeaponId }
  | { e: 'drop'; id: number; w: WeaponId }
  | { e: 'money'; id: number; amount: number; why: string }
  | { e: 'join'; id: number; name: string; team: Team }
  /** chat da partida (team: só o time recebe) */
  | { e: 'chat'; id: number; n: string; tm: Team; text: string; team: boolean; dead: boolean }
  /** marcação no mapa (ping) de um aliado */
  | { e: 'mark'; id: number; p: V3; loc: string }
  /** grafite: ponto na parede, normal da superfície e direção de quem pichou */
  | { e: 'spray'; id: number; g: string; p: V3; n: V3; yaw: number }
  /** comando de rádio (índice em RADIO) */
  | { e: 'radio'; id: number; i: number; loc: string }
  /** votação do time em andamento (vai para o time a cada voto) */
  | { e: 'vote'; kind: VoteKind; by: number; target: number; yes: number; no: number; need: number; voters: number; left: number }
  | { e: 'voteEnd'; kind: VoteKind; pass: boolean; target: number }
  | { e: 'leave'; id: number; name: string }
  /** porta aberta/fechada (som) e vidro quebrado (som + cacos) */
  | { e: 'door'; i: number; open: boolean }
  /** refém: CT começou a pegar, pegou, largou (carregador morreu) ou resgatou */
  | { e: 'hostage'; a: 'start' | 'pick' | 'drop' | 'rescue'; id: number; h: number }
  | { e: 'glass'; i: number; p: V3 };

export interface ZoneNet { x: number; z: number; r: number; tx: number; tz: number; tr: number; left: number; dps: number; sh: boolean; st: number }

export interface Snapshot {
  /** Último de Pé: zona atual e próxima */
  zone?: ZoneNet;
  tick: number;
  ack: number;
  you: number;
  me: MePriv | null;
  team: Team | null;
  players: PlayerNet[];
  gr: GrenadeNet[];
  sm: SmokeNet[];
  fi: FireNet[];
  it: ItemNet[];
  /** minas, cargas e rastreadores grudados */
  st?: StuckNet[];
  bomb: BombNet;
  round: RoundNet;
  /** portas abertas e vidros quebrados (índices em MapData.doors / MapData.glass) */
  dyn: { d: number[]; g: number[] };
  /** reféns (Resgate): posição, quem carrega (0 = ninguém) e se já foi resgatado */
  hos: HostageNet[];
  ev: GameEvent[];
}

// --- squad / lobby
export type SquadTeam = Team | 'auto';
export type RoomStatus = 'lobby' | 'playing';

export interface SquadConfig {
  botsPerTeam: number; // 0..5 (0 = sem bots, ideal para 1v1 / 5v5 fechado)
  difficulty: number; // 0..3
  maxRounds: number; // 8 | 16 | 24 | 30 (só vale no Competitivo; os outros modos usam o próprio limite)
  isPrivate: boolean;
  mode: ModeId;
  map: MapId;
}

export interface SquadMember {
  id: number;
  name: string;
  team: SquadTeam;
  ready: boolean;
  host: boolean;
}

export interface SquadState {
  code: string;
  name: string;
  status: RoomStatus;
  hostId: number;
  you: number;
  max: number;
  cfg: SquadConfig;
  members: SquadMember[];
  /** Premier: escolha e banimento em andamento e o capitão de cada time (id de membro; 0 = bot) */
  veto?: VetoState & { cap: Record<Team, number> };
}

export interface PublicRoomInfo {
  code: string;
  name: string;
  status: RoomStatus;
  players: number;
  humans: number;
  max: number;
  mode: ModeId;
  map: MapId;
}

// --- mensagens de rede
export type ClientMsg =
  | { t: 'list' }
  /** auth: token da conta (opcional; sem ele joga como convidado) */
  | { t: 'join'; room: string; name: string; team?: SquadTeam; bots?: number; diff?: number; mode?: ModeId; map?: MapId; rounds?: number; auth?: string }
  | { t: 'create_squad'; name: string; title?: string; cfg?: Partial<SquadConfig>; auth?: string }
  /** token: volta para a vaga após cair; rejoin: só reconecta, nunca entra como jogador novo */
  | { t: 'join_squad'; code: string; name: string; token?: string; rejoin?: boolean; auth?: string }
  | { t: 'squad_team'; team: SquadTeam }
  | { t: 'squad_ready'; ready: boolean }
  | { t: 'squad_cfg'; cfg: Partial<SquadConfig> }
  | { t: 'squad_start' }
  | { t: 'squad_kick'; id: number }
  /** Premier: o capitão bane um mapa ou escolhe o lado */
  | { t: 'veto_ban'; map: MapId }
  | { t: 'veto_side'; side: Team }
  | { t: 'cmd'; c: Cmd[] }
  | { t: 'buy'; item: BuyItemId }
  /** Retomada: escolhe a carta i */
  | { t: 'card'; i: number }
  /** preferências: armas aleatórias no Mata-mata e skins equipadas */
  | { t: 'pref'; dmRandom?: boolean; skins?: Record<string, string>; knife?: string; gloves?: string; music?: string; graffiti?: string }
  /** grafite na parede em frente */
  | { t: 'spray' }
  | { t: 'team'; team: Team }
  | { t: 'ping'; ts: number; rtt?: number }
  /** team: só para o próprio time (na partida) */
  | { t: 'chat'; text: string; team?: boolean }
  /** marcação no mapa */
  | { t: 'mark'; x: number; y: number; z: number }
  /** comando de rádio */
  | { t: 'radio'; i: number }
  /** abre uma votação do time */
  | { t: 'vote'; kind: VoteKind; target?: number }
  /** vota sim/não na votação aberta */
  | { t: 'voteCast'; yes: boolean }
  | { t: 'noclip' }
  /** assistir uma partida em andamento (sem jogar), com atraso */
  | { t: 'spectate'; code: string };

export type ServerMsg =
  | { t: 'rooms'; rooms: PublicRoomInfo[] }
  | { t: 'welcome'; id: number; room: string; code?: string; mode: ModeId; map: MapId; token: string }
  | { t: 'squad'; s: SquadState }
  | { t: 'started'; id: number; code: string; room: string; mode: ModeId; map: MapId; token: string }
  | { t: 'kicked'; reason: string }
  /** resultado da partida para a conta: pontos, variação de rating e o perfil atualizado */
  | { t: 'account'; pts: number; delta: number; rating: number; tier: string; ranked: boolean; points: number; penalty?: number; prog?: string[]; level?: number }
  | { t: 'spectating'; code: string; room: string; mode: ModeId; map: MapId; delay: number }
  | { t: 'snap'; s: Snapshot }
  | { t: 'pong'; ts: number }
  | { t: 'error'; msg: string }
  | { t: 'chat'; from: string; team?: SquadTeam; text: string };
