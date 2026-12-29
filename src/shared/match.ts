import { SMOKE_CY, SMOKE_SQUASH, smokeBlockRadius } from './smokeShape';
import { BotBrain, botBuy } from './bot';
import {
  BOMB_TIMER, BTN_CROUCH, BTN_DROP, BTN_FIRE, BTN_USE, BTN_WALK, BUY_TIME, DEFUSE_REWARD, DEFUSE_TIME, DEFUSE_TIME_KIT, DT, FREEZE_TIME,
  LOSS_BONUS, MAX_MONEY, MAX_ROUNDS, PLANT_BONUS_TEAM, PLANT_REWARD, PLANT_TIME, POST_ROUND_TIME, REWARD_WIN_BOMB,
  REWARD_WIN_DEFUSE, REWARD_WIN_ELIM, REWARD_WIN_TIME, ROUND_TIME, START_MONEY, TICK_RATE, type Team, otherTeam,
} from './constants';
import { type GrenadeProj, stepGrenade } from './grenades';
import { type MapData, inRect, rectCenter } from './map';
import { type MapId, buildMap, ensureNav } from './maps';
import { ARMS_RACE, ARMS_RACE_KILLS, DEMOLITION, DM_PRIMARIES, MODES, type ModeDef, type ModeId, type RetakeCard, dmPoints, retakeDeck, teamWeapon } from './modes';
import { graffitiById, musicById, sanitizeSpec } from './items';
import { COURSE, courseStage, waveDiff, waveOf, waveSize } from './coop';
import { LOOT_PER_PLAYER, ROYALE_GRACE, ROYALE_PLAYERS, ZONE_STAGES, type ZoneState, rollLoot, zoneNow } from './royale';
import { RADIO, calloutAt } from './callouts';
import { type V3, clamp, dirFromAngles, dist, r2, r3 } from './math';
import { Nav } from './nav';
import {
  type Cmd, type HitboxPose, type Intent, type PlayerState, HEAL_AMOUNT, HEAL_DURATION, HEAVY_DMG_MULT, HG_CHEST, HG_HEAD, HG_LEGS, HG_MULT, HG_STOMACH, bestWeapon,
  TAG_TIME, createPlayerState, emptyCmd, extractPlayerState, eyeHeight, eyePos, hitTestPlayer, meleeOf, slotState, stepPlayer, switchWeapon,
} from './player';
import type { DmgRow, GameEvent, MatchStat, Phase, PlayerNet, RoundHist, Snapshot, VoteKind } from './protocol';
import { type BuyItemId, type GrenadeId, type WeaponId, BUY_COUNT, CLASSIC_GRENADES, GEAR_ITEMS, MAX_GRENADES, MAX_GRENADES_TOTAL, WEAPONS, emptyNades, isClassicNade, isMelee, priceFor, shotSound } from './weapons';
import { World, rayBox, resistOf } from './world';

export interface ServerPlayer extends PlayerState {
  /** Especialista em Armas: armas já compradas nesta partida */
  bought: Set<string>;
  /** Disciplina de Gatilho: o disparo atual (todos os chumbos) acertou alguém */
  volleyHit: boolean;
  name: string;
  team: Team;
  isBot: boolean;
  money: number;
  hp: number;
  armor: number;
  helmet: boolean;
  kit: boolean;
  kills: number;
  deaths: number;
  assists: number;
  queue: Cmd[];
  lastSeq: number;
  lastCmd: Cmd;
  brain: BotBrain | null;
  plantT: number;
  defuseT: number;
  flashEnd: number;
  dmgFrom: Map<number, number>;
  burnAcc: number;
  spottedUntil: number;
  ping: number;
  events: GameEvent[];
  /** momento em que nasceu (compra livre no mata-mata) */
  spawnTime: number;
  /** renascimento agendado (modos sem rounds) */
  respawnAt: number;
  /** nível na Corrida Armamentista */
  level: number;
  /** proteção ao renascer */
  protectUntil: number;
  /** comandos que o jogador ainda pode executar (ganha 1 por tick; impede speedhack) */
  cmdBudget: number;
  /** humano desconectado: um bot controla o personagem até ele voltar */
  away: boolean;
  /** Mata-mata: armas escolhidas na loja, devolvidas a cada renascimento */
  dmPrimary: WeaponId | null;
  dmSecondary: WeaponId | null;
  /** Mata-mata: sorteia as armas a cada renascimento (desligado por padrão) */
  dmRandom: boolean;
  /** atirou desde que nasceu (fecha a compra do Mata-mata) */
  firedSinceSpawn: boolean;
  /** pontos do Mata-mata */
  pts: number;
  /** abates no nível atual da Corrida Armamentista */
  lvlKills: number;
  /** Retomada: cartas oferecidas neste round e a escolhida */
  cardOffer: RetakeCard[];
  card: number;
  /** cosmético equipado por arma (spec do item; 'knife' = faca), luvas, kit de música e grafite (só visual) */
  skins: Partial<Record<WeaponId, string>>;
  gloves: string; music: string; graffiti: string;
  /** abates com cada arma nesta partida (contadores) e quando pichou por último */
  killsBy: Partial<Record<WeaponId, number>>; sprayAt: number;
  /** estatísticas da partida */
  dmgTotal: number; hsKills: number; utilDmg: number; flashedEnemies: number; mvps: number; firstKills: number;
  /** abates neste round (MVP) */
  roundKills: number;
  /** quem cegou este jogador por último e até quando (assistência de flash) */
  flashedBy: number; flashedUntil: number;
  /** quando falou por último (chat/rádio/marcação), para limitar spam */
  commAt: number;
  /** segundos vivo, no round valendo, sem mexer em nada (AFK) */
  idleT: number;
  /** segurando E para pegar um refém (s) */
  hostT: number;
  afkWarned: boolean;
  /** injeção de cura: vida que ainda vai entrar */
  healLeft: number;
  /** granada de rastreio: aparece através das paredes para o time inimigo até este momento */
  revealUntil: number;
}

/** Mina de impulso, carga de demolição ou granada de rastreio grudada numa superfície. */
export interface Stuck { id: number; k: 'bump' | 'breach' | 'tag'; pos: V3; n: V3; owner: number; team: Team; armAt: number; until: number }
/** Mina de impulso: raio de disparo e velocidade do lançamento. */
const BUMP_R = 0.85, BUMP_PUSH = 9.5, BUMP_UP = 8.5;
/** Carga de demolição: dano no centro e raio. */
const BREACH_DMG = 110, BREACH_R = 5.5;
/** Granada de rastreio: raio, atraso e duração da revelação. */
const TAG_R = 16, TAG_DELAY = 1, TAG_LEN = 6;

/** Segundos após nascer em que a loja do Mata-mata ainda troca a arma na hora. */
const DM_BUY_WINDOW = 10;
/** Intervalo e duração da arma bônus do Mata-mata. */
const DM_BONUS_EVERY = 90;
const DM_BONUS_LEN = 30;
/** AFK: aviso e remoção (segundos parado, vivo, com o round valendo). */
const HOSTAGE_RANGE = 1.8, HOSTAGE_PICK = 2.5, HOSTAGE_PICK_KIT = 1, HOSTAGE_RESCUE_REWARD = 1000;
const AFK_WARN = 70;
const AFK_KICK = 100;
/** Duração da pausa tática. */
const TIMEOUT_LEN = 30;

interface Vote { kind: VoteKind; by: number; team: Team; target: number; yes: Set<number>; no: Set<number>; need: number; until: number }
const voteLabel = (k: VoteKind, name = '') => (k === 'kick' ? `expulsar ${name}` : k === 'timeout' ? 'pausa tática de 30 s' : 'render-se');

/** Segundos para a fumaça fechar de novo depois de uma HE abrir um buraco. */
const SMOKE_REFILL = 3;
/** Queda: acima de 580 u/s (~14,7 m/s) machuca; 1024 u/s (~26 m/s) mata, como no Source. */
const FALL_SAFE = 580 * 0.0254;
const FALL_FATAL = 1024 * 0.0254;
const DM_BONUS_POOL: WeaponId[] = ['ak47', 'm4a1', 'm4a1s', 'awp', 'deagle', 'mp9', 'ump45', 'p90', 'famas', 'galil', 'ssg08', 'usp', 'glock', 'p250', 'nova'];

/**
 * Quantos comandos de um humano podem se acumular para um único tick.
 * Absorve rajadas normais de rede (o cliente envia em lotes e pacotes chegam juntos),
 * mas na média ninguém executa mais de 1 comando por tick.
 */
const CMD_BURST = 6;
/** Folga da lag compensation além do RTT: atraso de interpolação do cliente (7 ticks) + lotes e oscilação. */
const REWIND_SLACK_TICKS = 13;
const REWIND_MAX_TICKS = 38;

export interface Smoke {
  id: number; pos: V3; age: number; life: number;
  /** 0..1: quanto uma HE abriu a fumaça (fecha sozinha em ~3 s) */
  clear: number;
}
export interface Fire { id: number; pos: V3; r: number; age: number; life: number; owner: number; team: Team }
export interface Item { id: number; w: WeaponId; mag: number; res: number; alt?: boolean; pos: V3; yaw: number; noPick: number; noPickUntil: number }
export interface Noise { pos: V3; time: number; id: number; team: Team }

export interface MatchOptions {
  botsPerTeam: number;
  difficulty: number; // 0..3
  maxRounds?: number;
  freezeTime?: number;
  mode?: ModeId;
  map?: MapId;
}

const BOT_NAMES = ['Raio', 'Vulto', 'Cacto', 'Duna', 'Faísca', 'Tigre', 'Coruja', 'Bala', 'Neblina', 'Granito', 'Sombra', 'Trovão', 'Lince', 'Brasa', 'Areia', 'Pedra'];

export class Match {
  map: MapData;
  mode: ModeDef;
  world: World;
  nav: Nav;
  players = new Map<number, ServerPlayer>();
  tickN = 0;
  time = 0;
  phase: Phase = 'freeze';
  phaseLeft = 0;
  roundElapsed = 0;
  round = 0;
  maxRounds: number;
  freezeTime: number;
  score: Record<Team, number> = { T: 0, CT: 0 };
  lossStreak: Record<Team, number> = { T: 0, CT: 0 };
  bomb = { st: 'none' as 'none' | 'carried' | 'dropped' | 'planted' | 'defused' | 'exploded', pos: { x: 0, y: 0, z: 0 } as V3, site: '' as 'A' | 'B' | '', left: 0, carrier: 0, defuser: 0, itemId: 0 };
  grenades: GrenadeProj[] = [];
  /** minas, cargas e rastreadores grudados */
  stuck: Stuck[] = [];
  /** decoys no chão imitando tiros da arma do dono */
  decoys: { id: number; pos: V3; w: WeaponId; owner: number; team: Team; end: number; next: number; burst: number }[] = [];
  smokes: Smoke[] = [];
  fires: Fire[] = [];
  items: Item[] = [];
  noises: Noise[] = [];
  plan: { site: 'A' | 'B' } = { site: 'A' };
  hostages: { pos: V3; carrier: number; rescued: boolean }[] = [];
  private nextId = 1;
  private nextEnt = 1;
  private history: { tick: number; poses: Map<number, HitboxPose> }[] = [];
  private botNameIdx = 0;
  private overT = 0;
  /** Curso de armas: tempo somado das etapas */
  courseT = 0;
  /** Último de Pé: zona e ordem de queda */
  zone: ZoneState | null = null;
  private fallen = 0;
  private zoneAcc = new Map<number, number>();
  /** arma bônus do Mata-mata e até quando vale */
  dmBonus: WeaponId | null = null;
  private dmBonusUntil = 0;
  private dmBonusNext = DM_BONUS_EVERY;
  /** rounds jogados antes do bloco de prorrogação atual (0 = tempo normal) */
  private otBase = 0;
  /** dano do round por par atacante:vítima (relatório de dano) */
  private roundDmg = new Map<string, { d: number; h: number }>();
  /** histórico dos rounds da partida */
  roundLog: RoundHist[] = [];
  private firstKillDone = false;
  /** quem plantou/desarmou neste round (vira MVP se o time vencer pelo objetivo) */
  private objectiveBy = 0;
  /** o tiro sendo processado atravessou fumaça (marca o abate no killfeed) */
  private shotSmoke = false;
  /** votação aberta (uma por vez, por time) */
  vote: Vote | null = null;
  /** pausas táticas restantes e pedidas para o próximo congelamento */
  timeouts: Record<Team, number> = { T: 3, CT: 3 };
  private timeoutNext: Team | null = null;
  /** quem perdeu a vaga (servidor fecha a conexão). Sem isto (offline), ninguém é expulso. */
  onKick: ((id: number, reason: string) => void) | null = null;
  /** Fim de partida (o servidor usa para gravar estatísticas e rating das contas). */
  onMatchEnd: ((ev: Extract<GameEvent, { e: 'matchEnd' }>) => void) | null = null;

  constructor(public opts: MatchOptions) {
    this.mode = MODES[opts.mode ?? 'competitive'] ?? MODES.competitive;
    this.map = buildMap(opts.map ?? 'sahel');
    this.world = new World(this.map);
    ensureNav(this.map, this.world);
    this.nav = new Nav(this.map.nav, this.world);
    this.maxRounds = this.mode.respawn ? 1 : opts.maxRounds ?? this.mode.maxRounds ?? MAX_ROUNDS;
    this.freezeTime = opts.freezeTime ?? this.mode.freeze ?? FREEZE_TIME;
  }

  // ------------------------------------------------------------ jogadores
  addPlayer(name: string, isBot: boolean, team?: Team): ServerPlayer {
    const id = this.nextId++;
    const base = createPlayerState(id);
    const tCount = this.teamPlayers('T').length, ctCount = this.teamPlayers('CT').length;
    const tm: Team = (this.mode.coop || this.mode.course) && !isBot ? 'CT' : team ?? (tCount <= ctCount ? 'T' : 'CT');
    const p: ServerPlayer = Object.assign(base, {
      name: name.slice(0, 16) || 'Jogador', team: tm, isBot, money: this.mode.startMoney, hp: 100, armor: 0, helmet: false, kit: false,
      kills: 0, deaths: 0, assists: 0, queue: [], lastSeq: 0, lastCmd: emptyCmd(), brain: null as BotBrain | null,
      plantT: 0, defuseT: 0, flashEnd: 0, dmgFrom: new Map<number, number>(), burnAcc: 0, spottedUntil: 0, ping: 0, events: [],
      spawnTime: 0, respawnAt: 0, level: 0, protectUntil: 0, cmdBudget: 0, away: false,
      dmPrimary: null, dmSecondary: null, dmRandom: false, firedSinceSpawn: false, pts: 0, lvlKills: 0, cardOffer: [], card: 0, skins: {}, gloves: '', music: '', graffiti: '', killsBy: {}, sprayAt: -99,
      dmgTotal: 0, hsKills: 0, utilDmg: 0, flashedEnemies: 0, mvps: 0, firstKills: 0, roundKills: 0, flashedBy: 0, flashedUntil: 0, commAt: -9, idleT: 0, afkWarned: false, hostT: 0, bought: new Set<string>(), volleyHit: false,
      healLeft: 0, revealUntil: 0,
    });
    if (isBot) p.brain = new BotBrain(this.opts.difficulty);
    this.players.set(id, p);
    this.giveDefaults(p, true);
    if (this.round === 0) { /* primeira rodada ainda vai começar */ }
    else if (this.phase === 'freeze') { this.spawn(p); if (this.mode.retake) this.dealCards(p); }
    else { p.alive = false; p.hp = 0; if (this.mode.respawn) p.respawnAt = this.time + 1; }
    this.broadcast({ e: 'join', id, name: p.name, team: tm });
    return p;
  }

  removePlayer(id: number) {
    const p = this.players.get(id);
    if (!p) return;
    if (p.alive) this.dropAll(p);
    this.players.delete(id);
    this.broadcast({ e: 'leave', id, name: p.name });
  }

  teamPlayers(t: Team) { return [...this.players.values()].filter((p) => p.team === t); }

  /** São inimigos? (no mata-mata todos são inimigos de todos) */
  isEnemy(a: ServerPlayer, b: ServerPlayer) { return a.id !== b.id && (this.mode.ffa || a.team !== b.team); }
  /** O jogador p é inimigo do dono de uma granada/fogo? */
  private hostileTo(p: ServerPlayer, ownerId: number, ownerTeam: Team) { return this.mode.ffa ? p.id !== ownerId : p.team !== ownerTeam; }
  private teamTarget(t: Team) {
    if (this.mode.royale) { const h = this.humans().length; const total = Math.max(ROYALE_PLAYERS, h); return t === 'T' ? Math.ceil(total / 2) : Math.floor(total / 2); }
    if (t === 'T' && this.mode.coop) return waveSize(Math.max(1, this.round), this.humans().length);
    if (t === 'T' && this.mode.course) return courseStage(Math.max(1, this.round)).targets;
    if (t === 'CT' && (this.mode.coop || this.mode.course)) return Math.max(this.mode.ctSize ?? 1, this.humans().length);
    return (t === 'T' ? this.mode.tSize : this.mode.ctSize) ?? this.opts.botsPerTeam;
  }
  private humans() { return [...this.players.values()].filter((p) => !p.isBot); }

  /** Mantém cada time com `botsPerTeam` jogadores no mínimo, usando bots. */
  balanceBots() {
    for (const t of ['T', 'CT'] as Team[]) {
      const target = this.teamTarget(t);
      let list = this.teamPlayers(t);
      while (list.length < target) { this.addPlayer(this.botName(), true, t); list = this.teamPlayers(t); }
      while (list.length > target) {
        const bot = list.find((p) => p.isBot && !p.alive) ?? list.find((p) => p.isBot);
        if (!bot) break;
        this.removePlayer(bot.id);
        list = this.teamPlayers(t);
      }
    }
  }

  private botName() { const n = BOT_NAMES[this.botNameIdx++ % BOT_NAMES.length]; return `BOT ${n}`; }

  setTeam(id: number, team: Team) {
    const p = this.players.get(id);
    if (!p || p.team === team) return;
    if ((this.mode.coop || this.mode.course) && !p.isBot && team === 'T') return; // o TR é das ondas/alvos
    if (p.alive) this.kill(p, null, 'world', false, false, true);
    p.team = team;
    this.giveDefaults(p, true);
    this.balanceBots();
  }

  /**
   * Marca um humano como desconectado (um bot assume o personagem) ou de volta.
   * O dinheiro, o placar e o lugar no time ficam guardados.
   */
  setAway(id: number, away: boolean) {
    const p = this.players.get(id);
    if (!p || p.isBot || p.away === away) return;
    p.away = away;
    p.queue.length = 0;
    p.cmdBudget = 0;
    if (away) {
      p.brain = new BotBrain(this.opts.difficulty);
      p.brain.onRoundStart(this, p, 0);
      p.brain.onSpawn(this, p);
      this.broadcast({ e: 'msg', text: `${p.name} caiu. Um bot joga no lugar até ele voltar.` });
    } else {
      p.brain = null;
      p.events.length = 0; // não despeja os eventos acumulados enquanto estava fora
      this.broadcast({ e: 'msg', text: `${p.name} voltou.` });
    }
  }

  queueCmd(id: number, cmd: Cmd) {
    const p = this.players.get(id);
    if (!p || p.isBot || p.away) return;
    if (p.queue.length < 24) p.queue.push(sanitizeCmd(cmd));
  }

  private giveDefaults(p: ServerPlayer, strip: boolean) {
    if (strip) {
      p.inv.primary = null; p.inv.secondary = null; p.inv.nades = emptyNades(); p.inv.c4 = false; p.inv.zeus = 0;
      p.armor = 0; p.helmet = false; p.kit = false;
      p.inv.melee = 'knife'; p.heavy = false; p.exo = false;
    }
    p.charges = 0;
    if (!p.inv.secondary && !this.mode.loadout && !this.mode.demolition && !this.mode.royale) {
      const id: WeaponId = p.team === 'T' ? 'glock' : 'usp';
      p.inv.secondary = { id, mag: WEAPONS[id].mag, res: WEAPONS[id].reserve };
    }
  }

  /** Ponto de nascimento: spawn do time, perto do bombsite (TR na Retomada) ou aleatório e longe dos inimigos. */
  private spawnPoint(p: ServerPlayer): { pos: V3; yaw: number } {
    const used = [...this.players.values()].filter((o) => o !== p && o.alive).map((o) => o.pos);
    const free = (s: V3) => !used.some((u) => Math.hypot(u.x - s.x, u.z - s.z) < 1.2);
    const nodes = this.map.nav.nodes;
    const toward = (from: V3, to: V3) => Math.atan2(-(to.x - from.x), -(to.z - from.z));
    // Treino: humanos nascem na base do time; bots espalhados pelo mapa como alvo
    if (this.mode.course && p.team === 'T' && nodes.length) {
      // alvos do curso: a uma distância do spawn CT que combina com a arma da etapa
      const st = courseStage(this.round), o = this.map.spawns.CT[0];
      const d = (n: V3) => Math.hypot(n.x - o.x, n.z - o.z);
      let cand = nodes.filter((n) => d(n) >= st.near && d(n) <= st.far && free(n) && Math.abs(n.y - o.y) < 4);
      if (cand.length < 3) cand = nodes.filter((n) => d(n) >= st.near * 0.5 && d(n) <= st.far * 1.6 && free(n));
      if (!cand.length) cand = nodes.filter(free);
      const pick = cand[Math.floor(Math.random() * cand.length)] ?? nodes[0];
      return { pos: { ...pick }, yaw: toward(pick, o) };
    }
    if ((this.mode.respawn || this.mode.royale || (this.mode.coop && p.team === 'T')) && nodes.length && (!this.mode.practice || p.isBot)) {
      const enemies = [...this.players.values()].filter((o) => o.alive && this.isEnemy(p, o));
      let best = nodes[0], bestScore = -Infinity;
      for (let i = 0; i < 14; i++) {
        const n = nodes[Math.floor(Math.random() * nodes.length)];
        if (!free(n)) continue;
        let score = Math.min(60, ...enemies.map((e) => Math.hypot(e.pos.x - n.x, e.pos.z - n.z)));
        if (enemies.some((e) => this.world.los({ x: e.pos.x, y: e.pos.y + 1.6, z: e.pos.z }, { x: n.x, y: n.y + 1.6, z: n.z }))) score -= 40;
        score += Math.random() * 6;
        if (score > bestScore) { bestScore = score; best = n; }
      }
      return { pos: { ...best }, yaw: toward(best, rectCenter(this.map.bounds)) };
    }
    if (this.mode.retake && p.team === 'T' && this.bomb.site && nodes.length) {
      const c = this.bomb.pos;
      const cand = nodes.filter((n) => Math.hypot(n.x - c.x, n.z - c.z) < 14 && free(n) && Math.hypot(n.x - c.x, n.z - c.z) > 2);
      const pick = cand.length ? cand[Math.floor(Math.random() * cand.length)] : nodes[this.map.plantNodes[this.bomb.site as 'A' | 'B'][0]];
      return { pos: { ...pick }, yaw: toward(pick, rectCenter(this.map.spawnZones.CT)) };
    }
    const spawns = this.map.spawns[p.team];
    let sp = spawns[0];
    for (const s of spawns) { if (free(s)) { sp = s; break; } }
    return { pos: { ...sp }, yaw: this.map.spawnYaw[p.team] };
  }

  private spawn(p: ServerPlayer) {
    const { pos, yaw } = this.spawnPoint(p);
    p.pos = { x: pos.x, y: pos.y + 0.01, z: pos.z };
    p.vel = { x: 0, y: 0, z: 0 };
    p.alive = true; p.hp = 100; p.duck = 0; p.onGround = true; p.busy = false; p.frozen = this.phase === 'freeze';
    p.yaw = yaw; p.pitch = 0;
    p.spawnTime = this.time; p.respawnAt = 0; p.protectUntil = this.time + this.mode.protect; p.firedSinceSpawn = false;
    this.applyLoadout(p);
    p.infAmmo = this.mode.practice;
    if (this.mode.course && p.team === 'T') p.revealUntil = this.time + 1e6; // alvos sempre no radar
    p.grav = this.mode.gravity; p.airAim = this.mode.airAim;
    p.brain?.onSpawn(this, p);
    p.plantT = 0; p.defuseT = 0; p.flashEnd = 0; p.dmgFrom.clear(); p.burnAcc = 0; p.healLeft = 0; p.revealUntil = 0;
    p.scope = 0; p.rescope = 0; p.reloadT = 0; p.throwT = 0; p.recoilIdx = 0; p.shotInacc = 0; p.nextFireT = 0; p.deployT = 0;
    // refil de munição de reserva ao spawnar (CS mantém o pente; damos reserva cheia)
    for (const s of [p.inv.primary, p.inv.secondary]) if (s) s.res = Math.max(s.res, WEAPONS[s.id].reserve);
    switchWeapon(p, bestWeapon(p)); p.deployT = 0;
  }

  /** Equipamento que o modo dá ao nascer. */
  private applyLoadout(p: ServerPlayer) {
    const m = this.mode;
    if (m.coop && p.team === 'T') {
      // onda: arma sorteada da lista da onda
      const w = waveOf(this.round);
      p.inv.primary = null; p.inv.secondary = null; p.inv.nades = emptyNades(); p.inv.zeus = 0; p.inv.c4 = false;
      const id = w.weapons[Math.floor(Math.random() * w.weapons.length)], def = WEAPONS[id];
      p.inv[def.slot === 0 ? 'primary' : 'secondary'] = { id, mag: def.mag, res: def.reserve };
      if (def.slot === 0) p.inv.secondary = { id: 'glock', mag: WEAPONS.glock.mag, res: WEAPONS.glock.reserve };
      if (w.armor) { p.armor = 100; p.helmet = !!w.helmet; }
      if (w.heavy) { p.armor = 200; p.helmet = true; p.heavy = true; }
      if (w.he) p.inv.nades.he = 1;
    } else if (m.course && p.team === 'CT') {
      const st = courseStage(this.round);
      p.inv.primary = null; p.inv.secondary = null; p.inv.nades = emptyNades(); p.inv.zeus = 0; p.inv.c4 = false;
      if (st.w !== 'knife') { const def = WEAPONS[st.w]; p.inv[def.slot === 0 ? 'primary' : 'secondary'] = { id: st.w, mag: def.mag, res: def.reserve }; }
    } else if (m.id === 'armsrace') {
      const w = ARMS_RACE[Math.min(p.level, ARMS_RACE.length - 1)];
      p.inv.primary = null; p.inv.secondary = null; p.inv.nades = emptyNades(); p.inv.zeus = 0; p.inv.c4 = false;
      if (w !== 'knife') {
        const def = WEAPONS[w];
        p.inv[def.slot === 0 ? 'primary' : 'secondary'] = { id: w, mag: def.mag, res: def.reserve };
      }
    } else if (m.loadout || m.demolition) {
      const L = m.loadout;
      p.inv.primary = null; p.inv.secondary = null; p.inv.nades = emptyNades(); p.inv.zeus = 0; p.inv.c4 = false;
      const give = (tw: Parameters<typeof teamWeapon>[0] | null) => {
        if (!tw) return;
        const w = teamWeapon(tw, p.team), def = WEAPONS[w];
        p.inv[def.slot === 0 ? 'primary' : 'secondary'] = { id: w, mag: def.mag, res: def.reserve };
      };
      if (m.demolition) give(DEMOLITION[Math.min(p.level, DEMOLITION.length - 1)]);
      else if (L) {
        give(L.primary); give(L.secondary);
        for (const [g, n] of Object.entries(L.nades ?? {})) p.inv.nades[g as GrenadeId] = n ?? 0;
        if (L.zeus) p.inv.zeus = 1;
        if (L.armor) { p.armor = 100; p.helmet = !!L.helmet; }
      }
    } else if (m.dm) {
      // a arma escolhida na loja volta a cada renascimento; sorteio só para quem ligou (e bots)
      const rnd = p.dmRandom || (p.isBot && !p.away);
      const pick = <T,>(l: T[]) => l[Math.floor(Math.random() * l.length)];
      const pri: WeaponId = rnd ? pick(DM_PRIMARIES) : p.dmPrimary ?? (p.team === 'T' ? 'ak47' : 'm4a1');
      const sec: WeaponId = rnd ? pick<WeaponId>(['deagle', 'p250', 'fiveseven', 'tec9', p.team === 'T' ? 'glock' : 'usp'])
        : p.dmSecondary ?? (p.team === 'T' ? 'glock' : 'usp');
      p.inv.primary = pri ? { id: pri, mag: WEAPONS[pri].mag, res: WEAPONS[pri].reserve } : null;
      p.inv.secondary = { id: sec, mag: WEAPONS[sec].mag, res: WEAPONS[sec].reserve };
      p.inv.nades = emptyNades(); p.inv.c4 = false; p.inv.zeus = 0;
    }
    if (m.freeArmor) { p.armor = 100; p.helmet = true; }
    if (m.royale) { p.armor = 100; p.helmet = false; }
    if (m.freeKit && p.team === 'CT') p.kit = true;
    for (const s of [p.inv.primary, p.inv.secondary]) if (s) { s.res = Math.max(s.res, WEAPONS[s.id].reserve); }
  }

  /** Retomada: oferece 3 cartas da fase atual (no máximo uma AWP por time). */
  private dealCards(p: ServerPlayer) {
    const awpTaken = [...this.players.values()].some((o) => o !== p && o.team === p.team && o.cardOffer[o.card]?.awp);
    const deck = retakeDeck(this.round).filter((c) => !(c.awp && awpTaken));
    const shuffled = deck.slice().sort(() => Math.random() - 0.5);
    p.cardOffer = shuffled.slice(0, Math.min(3, shuffled.length));
    p.card = p.isBot ? Math.floor(Math.random() * p.cardOffer.length) : 0;
    this.applyCard(p);
  }

  /** Equipa a carta escolhida (só durante o congelamento). */
  private applyCard(p: ServerPlayer) {
    const card = p.cardOffer[p.card];
    if (!card) return;
    p.inv.primary = null; p.inv.secondary = null; p.inv.nades = emptyNades(); p.inv.zeus = 0; p.inv.c4 = false;
    if (card.primary) { const w = teamWeapon(card.primary, p.team); p.inv.primary = { id: w, mag: WEAPONS[w].mag, res: WEAPONS[w].reserve }; }
    const sw = teamWeapon(card.secondary, p.team);
    p.inv.secondary = { id: sw, mag: WEAPONS[sw].mag, res: WEAPONS[sw].reserve };
    for (const g of card.nades) p.inv.nades[g] = 1;
    p.armor = card.armor ? 100 : 0; p.helmet = card.helmet;
    switchWeapon(p, bestWeapon(p)); p.deployT = 0;
  }

  /** Jogador escolheu uma carta da Retomada. */
  chooseCard(id: number, i: number) {
    const p = this.players.get(id);
    if (!p || !this.mode.retake || this.phase !== 'freeze' || !p.alive) return;
    if (!Number.isInteger(i) || i < 0 || i >= p.cardOffer.length || i === p.card) return;
    if (p.cardOffer[i].awp && [...this.players.values()].some((o) => o !== p && o.team === p.team && o.cardOffer[o.card]?.awp)) {
      this.toPlayer(p, { e: 'msg', text: 'Um aliado já pegou a AWP' });
      return;
    }
    p.card = i;
    this.applyCard(p);
    this.toPlayer(p, { e: 'buy', ok: true, item: 'vest' });
  }

  /** Preferências do jogador: armas aleatórias no Mata-mata e skins. */
  setPrefs(id: number, prefs: { dmRandom?: unknown; skins?: unknown; knife?: unknown; gloves?: unknown; music?: unknown; graffiti?: unknown }) {
    const p = this.players.get(id);
    if (!p || p.isBot) return;
    if (typeof prefs.dmRandom === 'boolean') p.dmRandom = prefs.dmRandom;
    if (prefs.skins && typeof prefs.skins === 'object') {
      const out: Partial<Record<WeaponId, string>> = {};
      for (const [w, sk] of Object.entries(prefs.skins as Record<string, unknown>).slice(0, 64)) {
        // pintura só em arma de fogo; a faca vem à parte
        if (w in WEAPONS && WEAPONS[w as WeaponId].slot <= 1) { const v = sanitizeSpec(sk); if (v && !v.startsWith('k-') && !v.startsWith('g-')) out[w as WeaponId] = v; }
      }
      const kn = sanitizeSpec(prefs.knife);
      if (kn) out.knife = kn;
      p.skins = out;
    }
    if (prefs.gloves !== undefined) { const g = sanitizeSpec(prefs.gloves); p.gloves = g.startsWith('g-') ? g : ''; }
    if (prefs.music !== undefined) p.music = typeof prefs.music === 'string' && musicById(prefs.music) ? prefs.music : '';
    if (prefs.graffiti !== undefined) p.graffiti = typeof prefs.graffiti === 'string' && graffitiById(prefs.graffiti) ? prefs.graffiti : '';
  }

  /** Grafite: pinta a parede para onde olha (até 3 m), no máximo um a cada 20 s. */
  spray(id: number) {
    const p = this.players.get(id);
    if (!p || !p.alive || !p.graffiti || this.time - p.sprayAt < 20) return;
    const e = eyePos(p), dir = dirFromAngles(p.yaw, clamp(p.pitch, -1.55, 1.55));
    const h = this.world.raycast(e, dir, 3);
    if (!h) return;
    p.sprayAt = this.time;
    const pt = { x: r3(e.x + dir.x * (h.t - 0.01)), y: r3(e.y + dir.y * (h.t - 0.01)), z: r3(e.z + dir.z * (h.t - 0.01)) };
    this.broadcast({ e: 'spray', id, g: p.graffiti, p: pt, n: h.normal, yaw: r2(p.yaw) });
  }

  // ------------------------------------------------------------ comunicação
  /** Limita chat/rádio/marcações a ~3 por segundo por jogador. */
  private canTalk(p: ServerPlayer) {
    if (this.time - p.commAt < 0.3) return false;
    p.commAt = this.time;
    return true;
  }

  /** Envia para o time do jogador (no mata-mata não há time: vai só para ele). */
  private toTeam(from: ServerPlayer, ev: GameEvent) {
    for (const p of this.players.values()) if (p.team === from.team && (!this.mode.ffa || p === from)) this.toPlayer(p, ev);
  }

  chat(id: number, raw: unknown, teamOnly: boolean) {
    const p = this.players.get(id);
    const text = String(raw ?? '').replace(/[<>]/g, '').trim().slice(0, 140);
    if (!p || !text || !this.canTalk(p)) return;
    const ev: GameEvent = { e: 'chat', id, n: p.name, tm: p.team, text, team: teamOnly && !this.mode.ffa, dead: !p.alive };
    if (teamOnly && !this.mode.ffa) this.toTeam(p, ev); else this.broadcast(ev);
  }

  /** Marcação no mapa: só aliados veem. */
  mark(id: number, pos: { x?: unknown; y?: unknown; z?: unknown }) {
    const p = this.players.get(id);
    const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);
    const x = n(pos.x), y = n(pos.y), z = n(pos.z);
    if (!p || !p.alive || Number.isNaN(x + y + z) || !this.canTalk(p)) return;
    const b = this.map.bounds;
    if (x < b.x0 - 1 || x > b.x1 + 1 || z < b.z0 - 1 || z > b.z1 + 1 || y < -2 || y > 30) return;
    const pt = { x: r2(x), y: r2(y), z: r2(z) };
    this.toTeam(p, { e: 'mark', id, p: pt, loc: calloutAt(this.map, pt) });
  }

  radio(id: number, i: unknown) {
    const p = this.players.get(id);
    if (!p || !p.alive || typeof i !== 'number' || !Number.isInteger(i) || i < 0 || i >= RADIO.length || !this.canTalk(p)) return;
    this.toTeam(p, { e: 'radio', id, i, loc: calloutAt(this.map, p.pos) });
  }

  // ------------------------------------------------------------ votações
  /** Humanos conectados do time que podem votar (bots não votam). */
  private voters(team: Team, except = 0) {
    return [...this.players.values()].filter((p) => p.team === team && !p.isBot && !p.away && p.id !== except);
  }

  callVote(id: number, kind: unknown, target?: unknown): string | null {
    const p = this.players.get(id);
    if (!p || p.isBot) return 'Jogador inválido';
    if (kind !== 'kick' && kind !== 'timeout' && kind !== 'surrender') return 'Votação inválida';
    if (this.vote) return 'Já existe uma votação em andamento';
    if (this.phase === 'over') return 'A partida já acabou';
    let tgt = 0;
    if (kind === 'kick') {
      const t = this.players.get(Number(target));
      if (!t || t.isBot || t === p || t.team !== p.team) return 'Só dá para expulsar um humano do seu time';
      tgt = t.id;
    } else if (this.mode.respawn) return 'Indisponível neste modo';
    if (kind === 'timeout' && this.timeouts[p.team] <= 0) return 'Seu time não tem mais pausas táticas';
    if (kind === 'surrender') {
      const behind = this.score[otherTeam(p.team)] - this.score[p.team];
      if (this.roundLog.length < 4 || behind < 3) return 'Render-se só a partir do 5º round e perdendo por 3 ou mais';
    }
    const elig = this.voters(p.team, tgt);
    if (kind === 'kick' && elig.length < 2) return 'Expulsar exige pelo menos 3 humanos no time (inativos saem sozinhos)';
    const need = kind === 'surrender' ? elig.length : Math.floor(elig.length / 2) + 1;
    this.vote = { kind, by: id, team: p.team, target: tgt, yes: new Set([id]), no: new Set(), need, until: this.time + 20 };
    this.broadcastToTeam(p.team, { e: 'msg', text: `${p.name} abriu uma votação: ${voteLabel(kind, this.players.get(tgt)?.name)}` });
    this.updateVote();
    return null;
  }

  // ------------------------------------------------------------ reféns (Resgate)
  /** Um refém em cada bombsite ativo, no primeiro ponto de plant (sempre no chão da nav). */
  private setupHostages() {
    this.hostages = [];
    for (const p of this.players.values()) { p.carry = false; p.hostT = 0; }
    if (!this.mode.hostage) return;
    for (const n of this.hostageSpots()) this.hostages.push({ pos: { ...n }, carrier: 0, rescued: false });
  }

  /**
   * Onde ficam os reféns: no território TR, a 40% do caminho entre a base TR e cada bombsite.
   * (Os bombsites ficam perto da base CT; refém lá seria resgatado em segundos.)
   */
  private hostageSpotsCache: V3[] | null = null;
  hostageSpots(): V3[] {
    if (this.hostageSpotsCache) return this.hostageSpotsCache;
    const nodes = this.map.nav.nodes;
    const t = rectCenter(this.map.spawnZones.T), c = rectCenter(this.map.spawnZones.CT);
    const frac = (n: V3) => { const dT = Math.hypot(n.x - t.x, n.z - t.z), dC = Math.hypot(n.x - c.x, n.z - c.z); return dT / (dT + dC); };
    const out: V3[] = [];
    for (const s of this.mode.sites) {
      const site = this.map.siteCenters[s];
      let best: V3 | null = null, bd = Infinity;
      for (const lo of [0.3, 0.22, 0.15]) {
        for (const n of nodes) {
          const f = frac(n);
          if (f < lo || f > 0.42 || n.y > 0.5) continue;
          if (out.some((o) => Math.hypot(o.x - n.x, o.z - n.z) < 14)) continue;
          const d = Math.hypot(n.x - site.x, n.z - site.z);
          if (d < bd) { bd = d; best = n; }
        }
        if (best) break;
      }
      const pick = best ?? nodes[this.map.plantNodes[s][0]] ?? site;
      out.push({ x: pick.x, y: pick.y, z: pick.z });
    }
    return (this.hostageSpotsCache = out);
  }

  /** Refém livre ao alcance do jogador (índice) ou -1. */
  hostageNear(p: ServerPlayer, range = HOSTAGE_RANGE) {
    return this.hostages.findIndex((h) => !h.rescued && !h.carrier && Math.hypot(h.pos.x - p.pos.x, h.pos.z - p.pos.z) < range && Math.abs(h.pos.y - p.pos.y) < 1.5);
  }

  /** CT segura E perto de um refém livre: fica parado e o pega depois de 2,5 s (1 s com kit). */
  private hostageInteraction(p: ServerPlayer, cmd: Cmd) {
    if (this.phase !== 'live' || p.team !== 'CT' || p.carry) { if (p.hostT) { p.hostT = 0; p.busy = false; } return; }
    const i = cmd.btn & BTN_USE ? this.hostageNear(p) : -1;
    if (i < 0) { if (p.hostT) { p.hostT = 0; p.busy = false; } return; }
    if (p.hostT === 0) this.broadcast({ e: 'hostage', a: 'start', id: p.id, h: i });
    p.hostT += DT; p.busy = true;
    if (p.hostT >= (p.kit ? HOSTAGE_PICK_KIT : HOSTAGE_PICK)) {
      this.hostages[i].carrier = p.id; p.carry = true; p.hostT = 0; p.busy = false;
      this.broadcast({ e: 'hostage', a: 'pick', id: p.id, h: i });
      this.broadcast({ e: 'msg', text: `${p.name} pegou um refém` });
    }
  }

  /** Move os reféns carregados; resgate na base CT termina o round. Retorna true se o round acabou. */
  private stepHostages(): boolean {
    for (let i = 0; i < this.hostages.length; i++) {
      const h = this.hostages[i];
      if (!h.carrier || h.rescued) continue;
      const c = this.players.get(h.carrier);
      if (!c || !c.alive || c.team !== 'CT') {
        if (c) c.carry = false;
        h.carrier = 0;
        h.pos.y = Math.max(0, this.world.groundHeight(h.pos.x, h.pos.z, h.pos.y + 1));
        this.broadcast({ e: 'hostage', a: 'drop', id: c?.id ?? 0, h: i });
        continue;
      }
      h.pos = { x: c.pos.x, y: c.pos.y, z: c.pos.z };
      if (inRect(this.map.spawnZones.CT, c.pos.x, c.pos.z) || inRect(this.map.buyZones.CT, c.pos.x, c.pos.z)) {
        h.rescued = true; h.carrier = 0; c.carry = false;
        this.objectiveBy = c.id;
        if (this.mode.buy === 'econ') this.addMoney(c, HOSTAGE_RESCUE_REWARD, 'Resgate de refém');
        this.broadcast({ e: 'hostage', a: 'rescue', id: c.id, h: i });
        this.endRound('CT', 'rescue');
        return true;
      }
    }
    return false;
  }

  // ------------------------------------------------------------ portas e vidros
  private setDoor(i: number, open: boolean) {
    const d = this.map.doors[i];
    if (!d || this.world.off.has(d.box) === open) return;
    if (open) this.world.off.add(d.box); else this.world.off.delete(d.box);
    this.broadcast({ e: 'door', i, open });
  }

  /** E olhando para uma porta a até 2.3 m: abre/fecha (não fecha em cima de ninguém). */
  private useDoor(p: ServerPlayer, cmd: Cmd) {
    if (!this.map.doors.length) return;
    const e = eyePos(p), dir = dirFromAngles(cmd.yaw, clamp(cmd.pitch, -1.55, 1.55));
    let best = -1, bt = 2.3;
    this.map.doors.forEach((d, i) => { const h = rayBox(e, dir, d.box); if (h && h.tIn >= 0 && h.tIn < bt) { bt = h.tIn; best = i; } });
    if (best < 0) return;
    const d = this.map.doors[best];
    const wall = this.world.raycast(e, dir, bt);
    if (wall && wall.box !== d.box && wall.t < bt - 0.05) return;
    const open = this.world.off.has(d.box);
    if (open && this.blockedByPlayer(d.box)) return;
    this.setDoor(best, !open);
  }

  private blockedByPlayer(b: { min: V3; max: V3 }) {
    const r = 0.4;
    for (const o of this.players.values()) {
      if (!o.alive) continue;
      if (o.pos.x + r > b.min.x && o.pos.x - r < b.max.x && o.pos.z + r > b.min.z && o.pos.z - r < b.max.z && o.pos.y < b.max.y && o.pos.y + 1.8 > b.min.y) return true;
    }
    return false;
  }

  /** Bots abrem a porta fechada quando chegam perto dela. */
  private botDoors() {
    this.map.doors.forEach((d, i) => {
      if (this.world.off.has(d.box)) return;
      for (const p of this.players.values()) {
        if (!p.alive || !p.brain) continue;
        if (Math.hypot(p.pos.x - d.center.x, p.pos.z - d.center.z) < 1.5 && Math.abs(p.pos.y - d.box.min.y) < 1.5) { this.setDoor(i, true); return; }
      }
    });
  }

  private breakGlass(i: number, at: V3) {
    const g = this.map.glass[i];
    if (!g || this.world.off.has(g)) return;
    this.world.off.add(g);
    this.broadcast({ e: 'glass', i, p: { x: r2(at.x), y: r2(at.y), z: r2(at.z) } });
  }

  /** Treino: liga/desliga o voo livre. */
  toggleNoclip(id: number) {
    const p = this.players.get(id);
    if (!p || p.isBot) return;
    if (!this.mode.practice) { this.toPlayer(p, { e: 'msg', text: 'Voo livre só no modo Treino' }); return; }
    if (!p.alive) return;
    p.noclip = !p.noclip;
    p.vel = { x: 0, y: 0, z: 0 };
    this.toPlayer(p, { e: 'msg', text: p.noclip ? 'Voo livre ligado (Espaço sobe, Ctrl desce)' : 'Voo livre desligado' });
  }

  castVote(id: number, yes: unknown) {
    const v = this.vote, p = this.players.get(id);
    if (!v || !p || p.team !== v.team || p.isBot || p.id === v.target || typeof yes !== 'boolean') return;
    if (v.yes.has(id) || v.no.has(id)) return;
    (yes ? v.yes : v.no).add(id);
    this.updateVote();
  }

  private broadcastToTeam(team: Team, ev: GameEvent) { for (const p of this.players.values()) if (p.team === team) this.toPlayer(p, ev); }

  /** Recalcula a votação: passa, cai ou segue mostrando o placar. */
  private updateVote() {
    const v = this.vote;
    if (!v) return;
    const elig = this.voters(v.team, v.target);
    v.need = Math.min(v.need, Math.max(v.kind === 'kick' ? 2 : 1, v.kind === 'surrender' ? elig.length : Math.floor(elig.length / 2) + 1));
    const yes = elig.filter((p) => v.yes.has(p.id)).length;
    const no = elig.filter((p) => v.no.has(p.id)).length;
    const pass = yes >= v.need;
    const fail = !pass && (this.time >= v.until || elig.length - no < v.need);
    if (!pass && !fail) {
      this.broadcastToTeam(v.team, { e: 'vote', kind: v.kind, by: v.by, target: v.target, yes, no, need: v.need, voters: elig.length, left: r2(v.until - this.time) });
      return;
    }
    this.vote = null;
    this.broadcastToTeam(v.team, { e: 'voteEnd', kind: v.kind, pass, target: v.target });
    if (!pass) return;
    if (v.kind === 'kick') {
      const t = this.players.get(v.target);
      if (t) {
        this.broadcast({ e: 'msg', text: `${t.name} foi expulso pelo time` });
        this.onKick?.(t.id, 'Você foi expulso por votação do time.');
      }
    } else if (v.kind === 'timeout') {
      this.timeouts[v.team]--;
      this.timeoutNext = v.team;
      this.broadcast({ e: 'msg', text: `Pausa tática do ${v.team === 'T' ? 'TR' : 'CT'} no próximo congelamento (restam ${this.timeouts[v.team]})` });
    } else if (v.kind === 'surrender') {
      const win = otherTeam(v.team);
      this.broadcast({ e: 'msg', text: `${v.team === 'T' ? 'Terroristas' : 'Contra-Terroristas'} se renderam` });
      this.roundLog.push({ w: win, r: 'surrender' });
      this.phase = 'over'; this.overT = 10;
      for (const p of this.players.values()) { p.busy = false; p.frozen = true; }
      this.broadcast({ e: 'matchEnd', win, stats: this.matchStats(), hist: this.roundLog.slice() });
    }
  }

  /** AFK: avisa com 70 s parado e tira da partida com 100 s (só quando há quem expulse: online). */
  private checkIdle(p: ServerPlayer, cmd: Cmd) {
    if (p.isBot || p.away || this.mode.practice) return;
    const moved = cmd.mx !== 0 || cmd.mz !== 0 || (cmd.btn & ~BTN_WALK) !== 0 || Math.abs(cmd.yaw - p.lastCmd.yaw) > 1e-3 || Math.abs(cmd.pitch - p.lastCmd.pitch) > 1e-3;
    if (moved) { p.idleT = 0; p.afkWarned = false; return; }
    if (this.phase !== 'live' || !p.alive) return;
    p.idleT += DT;
    if (p.idleT > AFK_WARN && !p.afkWarned) { p.afkWarned = true; this.toPlayer(p, { e: 'msg', text: 'Você está parado há muito tempo. Mexa-se ou será removido da partida.' }); }
    if (p.idleT > AFK_KICK && this.onKick) {
      p.idleT = 0;
      this.broadcast({ e: 'msg', text: `${p.name} foi removido por inatividade` });
      this.onKick(p.id, 'Removido da partida por inatividade.');
    }
  }

  // ------------------------------------------------------------ rounds
  start() { this.balanceBots(); this.startRound(); }

  private startRound() {
    this.round++;
    this.phase = 'freeze';
    this.phaseLeft = this.freezeTime;
    if (this.timeoutNext) {
      this.phaseLeft += TIMEOUT_LEN;
      this.broadcast({ e: 'msg', text: `PAUSA TÁTICA (${this.timeoutNext === 'T' ? 'TR' : 'CT'}): ${TIMEOUT_LEN} s` });
      this.timeoutNext = null;
    }
    this.roundElapsed = 0;
    this.grenades = []; this.decoys = []; this.smokes = []; this.fires = []; this.items = []; this.noises = []; this.stuck = [];
    this.bomb = { st: 'none', pos: { x: 0, y: 0, z: 0 }, site: '', left: 0, carrier: 0, defuser: 0, itemId: 0 };
    const sites = this.mode.sites;
    this.plan.site = sites[Math.floor(Math.random() * sites.length)];
    if (this.mode.retake) {
      // a C4 já começa plantada num ponto do bombsite sorteado
      const nodes = this.map.plantNodes[this.plan.site];
      const n = this.map.nav.nodes[nodes[Math.floor(Math.random() * nodes.length)]] ?? this.map.siteCenters[this.plan.site];
      this.bomb = { st: 'planted', pos: { x: n.x, y: n.y, z: n.z }, site: this.plan.site, left: BOMB_TIMER, carrier: 0, defuser: 0, itemId: 0 };
    }
    if (this.mode.coop || this.mode.course) {
      // ondas/etapas: o tamanho do TR muda a cada round
      for (const p of [...this.players.values()]) if (p.isBot && p.team === 'T' && p.alive) { p.alive = false; p.hp = 0; }
      this.balanceBots();
      if (this.mode.coop) {
        const d = waveDiff(this.round, this.opts.difficulty);
        for (const p of this.players.values()) if (p.isBot && p.team === 'T' && !p.away) p.brain = new BotBrain(d);
        const w = waveOf(this.round);
        this.broadcast({ e: 'msg', text: `ONDA ${this.round}/${this.maxRounds}: ${this.teamPlayers('T').length} inimigos (${w.name})` });
      } else {
        const st = courseStage(this.round);
        this.broadcast({ e: 'msg', text: `ETAPA ${this.round}/${COURSE.length}: ${WEAPONS[st.w].name}. ${st.tip}` });
      }
    }
    if (this.mode.royale) this.setupRoyale();
    this.roundDmg.clear(); this.firstKillDone = false; this.objectiveBy = 0;
    this.world.off.clear(); // portas fechadas e vidros novos a cada round
    let ctKits = 0;
    for (const p of this.players.values()) {
      if (this.mode.demolition) {
        if (this.round === 1 || (this.otBase === 0 && this.round === this.maxRounds / 2 + 1)) p.level = 0;
        else if (p.roundKills > 0 && p.level < DEMOLITION.length - 1) {
          p.level++;
          this.toPlayer(p, { e: 'msg', text: `Abate no round: próxima arma ${WEAPONS[teamWeapon(DEMOLITION[p.level], p.team)].name}` });
        }
      }
      p.roundKills = 0; p.flashedBy = 0; p.flashedUntil = 0;
      if (!p.alive || this.mode.retake || this.mode.respawn || this.mode.loadout || this.mode.demolition) this.giveDefaults(p, true);
      else this.giveDefaults(p, false);
      p.inv.c4 = false;
      if (this.mode.respawn && this.round === 1) { p.level = 0; p.lvlKills = 0; }
      this.spawn(p);
      if (this.mode.retake) { this.dealCards(p); p.kit = p.team === 'CT' && ctKits++ % 2 === 0; } // metade dos CT com kit
    }
    this.setupHostages();
    const ts = this.teamPlayers('T');
    if (this.mode.bomb && !this.mode.retake && ts.length) {
      const c = ts[Math.floor(Math.random() * ts.length)];
      c.inv.c4 = true; this.bomb.st = 'carried'; this.bomb.carrier = c.id;
    }
    let ctIdx = 0;
    for (const p of this.players.values()) {
      if (p.brain) {
        p.brain.onRoundStart(this, p, p.team === 'CT' ? ctIdx++ : 0);
        if (this.mode.buy === 'econ' && !(this.mode.coop && p.team === 'T')) botBuy(this, p);
      }
    }
    this.broadcast({ e: 'roundStart', round: this.round });
  }

  private endRound(win: Team, reason: 'elim' | 'bomb' | 'defuse' | 'time' | 'rescue') {
    if (this.phase !== 'live') return;
    this.phase = 'post';
    this.phaseLeft = POST_ROUND_TIME;
    this.score[win]++;
    const lose = otherTeam(win);
    this.lossStreak[win] = Math.max(0, this.lossStreak[win] - 1);
    this.lossStreak[lose] = Math.min(LOSS_BONUS.length, this.lossStreak[lose] + 1);
    const winReward = reason === 'elim' ? REWARD_WIN_ELIM : reason === 'bomb' ? REWARD_WIN_BOMB : reason === 'defuse' ? REWARD_WIN_DEFUSE : REWARD_WIN_TIME;
    const lossReward = LOSS_BONUS[this.lossStreak[lose] - 1];
    const planted = this.bomb.st === 'planted' || this.bomb.st === 'exploded' || this.bomb.st === 'defused';
    for (const p of this.players.values()) {
      if (this.mode.buy !== 'econ') break;
      if (p.team === win) this.addMoney(p, winReward, 'Vitória no round');
      else {
        let amt = lossReward;
        // quem perdeu no tempo sem cumprir o objetivo e sobreviveu não ganha bônus
        if (reason === 'time' && p.team === (this.mode.hostage ? 'CT' : 'T') && p.alive) amt = 0;
        if (p.team === 'T' && planted) amt += PLANT_BONUS_TEAM;
        this.addMoney(p, amt, 'Bônus de derrota');
      }
    }
    for (const p of this.players.values()) { p.busy = false; p.plantT = 0; p.defuseT = 0; }
    this.roundLog.push({ w: win, r: reason });
    if (this.mode.course) this.courseT += this.roundElapsed;
    this.broadcast({ e: 'roundEnd', win, reason });
    this.awardMvp(win, reason);
    for (const p of this.players.values()) if (!p.isBot) this.toPlayer(p, { e: 'dmgrep', rows: this.dmgRows(p) });
  }

  /** MVP do round: quem plantou/desarmou (se ganhou pelo objetivo) ou quem mais matou no time vencedor. */
  private awardMvp(win: Team, reason: string) {
    let mvp: ServerPlayer | undefined;
    let why = '';
    const obj = this.players.get(this.objectiveBy);
    if ((reason === 'bomb' || reason === 'defuse' || reason === 'rescue') && obj && obj.team === win) {
      mvp = obj; why = reason === 'bomb' ? 'plantou a bomba' : reason === 'defuse' ? 'desarmou a bomba' : 'resgatou um refém';
    } else {
      const dmgOf = (p: ServerPlayer) => { let s = 0; for (const [k, v] of this.roundDmg) if (k.startsWith(`${p.id}:`)) s += v.d; return s; };
      const cand = this.teamPlayers(win).filter((p) => p.roundKills > 0).sort((a, b) => b.roundKills - a.roundKills || dmgOf(b) - dmgOf(a));
      mvp = cand[0];
      if (mvp) why = `${mvp.roundKills} ${mvp.roundKills === 1 ? 'abate' : 'abates'}`;
    }
    if (!mvp) return;
    mvp.mvps++;
    this.broadcast({ e: 'mvp', id: mvp.id, why });
  }

  /** Relatório de dano do round para um jogador: quanto deu e levou de cada um. */
  dmgRows(me: ServerPlayer): DmgRow[] {
    const rows = new Map<number, DmgRow>();
    const row = (o: ServerPlayer) => {
      let r = rows.get(o.id);
      if (!r) { r = { id: o.id, n: o.name, tm: o.team, given: 0, gh: 0, taken: 0, th: 0 }; rows.set(o.id, r); }
      return r;
    };
    for (const [k, v] of this.roundDmg) {
      const [a, b] = k.split(':').map(Number);
      if (a === me.id && b !== me.id) { const o = this.players.get(b); if (o) { const r = row(o); r.given += v.d; r.gh += v.h; } }
      else if (b === me.id && a !== me.id) { const o = this.players.get(a); if (o) { const r = row(o); r.taken += v.d; r.th += v.h; } }
    }
    return [...rows.values()].sort((x, y) => (y.given + y.taken) - (x.given + x.taken));
  }

  /** Estatísticas de todos para a tela de fim de partida. */
  matchStats(): MatchStat[] {
    const rounds = Math.max(1, this.mode.respawn ? 1 : this.roundLog.length);
    return [...this.players.values()].map((p) => ({
      id: p.id, n: p.name, tm: p.team, bot: p.isBot, k: p.kills, d: p.deaths, a: p.assists,
      adr: Math.round(p.dmgTotal / rounds), hs: p.kills > 0 ? Math.round((p.hsKills / p.kills) * 100) : 0,
      mvp: p.mvps, ud: Math.round(p.utilDmg), ef: p.flashedEnemies, fk: p.firstKills, pts: p.pts,
      ...(p.isBot || !Object.keys(p.killsBy).length ? {} : { kw: { ...p.killsBy } }),
    }));
  }

  /** Último de Pé: zona inicial cobrindo o mapa e itens espalhados pelos nós de navegação. */
  private setupRoyale() {
    this.balanceBots();
    const b = this.map.bounds;
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, r = Math.hypot(b.x1 - b.x0, b.z1 - b.z0) / 2 + 2;
    this.zone = { x: cx, z: cz, r, fx: cx, fz: cz, fr: r, tx: cx, tz: cz, tr: r, stage: 0, t: 0 };
    this.nextZone();
    this.fallen = 0; this.zoneAcc.clear();
    const nodes = this.map.nav.nodes;
    const n = Math.round(this.players.size * LOOT_PER_PLAYER);
    const used: V3[] = [];
    for (let i = 0, tries = 0; i < n && tries < n * 20; tries++) {
      const nd = nodes[Math.floor(Math.random() * nodes.length)];
      if (used.some((u) => Math.hypot(u.x - nd.x, u.z - nd.z) < 3)) continue;
      used.push(nd); i++;
      const w = rollLoot(Math.random), def = WEAPONS[w];
      const y = this.world.groundHeight(nd.x, nd.z, nd.y + 1) + 0.04;
      this.items.push({ id: this.nextEnt++, w, mag: def.mag, res: def.reserve, pos: { x: nd.x, y, z: nd.z }, yaw: Math.random() * Math.PI * 2, noPick: 0, noPickUntil: 0 });
    }
  }

  /** Sorteia o próximo círculo dentro do atual, centrado num ponto andável. */
  private nextZone() {
    const z = this.zone!;
    const st = ZONE_STAGES[z.stage];
    if (!st) return;
    z.fx = z.tx; z.fz = z.tz; z.fr = z.tr;
    const nr = z.fr * st.frac;
    const nodes = this.map.nav.nodes.filter((n) => Math.hypot(n.x - z.fx, n.z - z.fz) <= Math.max(0.5, (z.fr - nr) * 0.85));
    const c = nodes.length ? nodes[Math.floor(Math.random() * nodes.length)] : { x: z.fx, z: z.fz };
    z.tx = c.x; z.tz = c.z; z.tr = nr; z.t = 0;
  }

  private stepZone() {
    const z = this.zone;
    if (!z) return;
    z.t += DT;
    const st = ZONE_STAGES[z.stage];
    if (st && z.t >= st.wait + st.shrink) {
      z.stage++;
      if (z.stage < ZONE_STAGES.length) { this.nextZone(); this.broadcast({ e: 'msg', text: `A zona vai fechar de novo em ${ZONE_STAGES[z.stage].wait} s` }); }
    }
    if (st && Math.abs(z.t - st.wait) < DT / 2) this.broadcast({ e: 'msg', text: 'A ZONA ESTÁ FECHANDO' });
    if (Math.abs(this.roundElapsed - ROYALE_GRACE) < DT / 2) this.broadcast({ e: 'msg', text: 'FIM DA TRÉGUA: agora vale tudo' });
    const now = zoneNow(z);
    z.x = now.x; z.z = now.z; z.r = now.r;
    for (const p of this.players.values()) {
      if (!p.alive) continue;
      if (Math.hypot(p.pos.x - now.x, p.pos.z - now.z) <= now.r) { this.zoneAcc.delete(p.id); continue; }
      const acc = (this.zoneAcc.get(p.id) ?? 0) + now.dps * DT;
      if (acc >= 1) {
        const dmg = Math.floor(acc);
        p.hp -= dmg;
        this.toPlayer(p, { e: 'hit', att: 0, vic: p.id, dmg, hg: 0, p: { ...p.pos }, armor: false });
        if (p.hp <= 0) { p.hp = 0; this.kill(p, null, 'world', false, false); }
        this.zoneAcc.set(p.id, acc - dmg);
      } else this.zoneAcc.set(p.id, acc);
    }
  }

  private afterPost() {
    if (this.mode.coop || this.mode.course) {
      const last = this.roundLog[this.roundLog.length - 1];
      const lost = last?.w === 'T';
      if (lost || this.round >= this.maxRounds) {
        const win: Team = lost ? 'T' : 'CT';
        if (this.mode.course) {
          this.broadcast({ e: 'course', t: Math.round(this.courseT * 10) / 10, done: !lost, stage: this.round });
          this.courseT = 0;
        } else this.broadcast({ e: 'msg', text: lost ? `O time caiu na onda ${this.round}` : `Todas as ${this.maxRounds} ondas contidas!` });
        this.phase = 'over'; this.overT = 10;
        this.broadcast({ e: 'matchEnd', win, stats: this.matchStats(), hist: this.roundLog.slice() });
        return;
      }
      this.startRound();
      return;
    }
    const ot = this.mode.overtime;
    // tempo normal ou bloco de prorrogação atual
    const block = this.otBase ? ot : this.maxRounds;
    const played = this.round - this.otBase;
    const base = this.otBase ? this.otBase / 2 : 0; // placar de cada time quando o bloco começou
    const toWin = base + Math.floor(block / 2) + 1;
    const end = this.score.T >= toWin || this.score.CT >= toWin || played >= block;
    if (end) {
      const tied = this.score.T === this.score.CT;
      if (tied && ot > 0) {
        // empate: começa (mais) um bloco de prorrogação, com dinheiro igual para todos
        this.otBase = this.round;
        for (const p of this.players.values()) { p.money = this.mode.otMoney; p.alive = false; }
        this.lossStreak = { T: 0, CT: 0 };
        this.broadcast({ e: 'msg', text: `PRORROGAÇÃO: ${ot} rounds, $${this.mode.otMoney} para cada um` });
        this.broadcast({ e: 'halftime' });
        this.swapSides(false);
        this.startRound();
        return;
      }
      const win = this.score.T > this.score.CT ? 'T' : this.score.CT > this.score.T ? 'CT' : 'draw';
      this.phase = 'over'; this.overT = 10;
      this.broadcast({ e: 'matchEnd', win, stats: this.matchStats(), hist: this.roundLog.slice() });
      return;
    }
    const half = Math.floor(block / 2);
    if (played === half && (this.mode.halftime || this.otBase)) {
      this.swapSides(!this.otBase);
      this.broadcast({ e: 'halftime' });
    }
    this.startRound();
  }

  /** Troca os lados (intervalo). No tempo normal o dinheiro volta ao inicial. */
  private swapSides(resetMoney: boolean) {
    for (const p of this.players.values()) {
      p.team = otherTeam(p.team); p.alive = false; // força reset de inventário
      if (resetMoney) p.money = this.mode.startMoney;
    }
    const s = this.score.T; this.score.T = this.score.CT; this.score.CT = s;
    this.lossStreak = { T: 0, CT: 0 };
  }

  /** Fim dos modos sem rounds: vence o time com mais abates (ou o jogador, no mata-mata). */
  private endTimedMatch(winner?: ServerPlayer) {
    if (this.phase === 'over') return;
    const list = [...this.players.values()];
    const top = winner ?? list.slice().sort((a, b) => (b.pts - a.pts) || (b.level - a.level) || (b.lvlKills - a.lvlKills) || (b.kills - a.kills) || (a.deaths - b.deaths))[0];
    let win: Team | 'draw' = 'draw';
    if (winner) win = winner.team;
    else if (!this.mode.ffa) win = this.score.T > this.score.CT ? 'T' : this.score.CT > this.score.T ? 'CT' : 'draw';
    this.phase = 'over'; this.overT = 10;
    for (const p of list) { p.busy = false; p.frozen = true; }
    this.broadcast({ e: 'matchEnd', win, best: top?.name, stats: this.matchStats(), hist: this.roundLog.slice() });
  }

  private resetMatch() {
    this.score = { T: 0, CT: 0 }; this.lossStreak = { T: 0, CT: 0 }; this.round = 0; this.otBase = 0;
    this.dmBonus = null; this.dmBonusUntil = 0; this.dmBonusNext = DM_BONUS_EVERY; this.roundLog = []; this.courseT = 0; this.zone = null;
    this.timeouts = { T: 3, CT: 3 }; this.timeoutNext = null; this.vote = null;
    for (const p of this.players.values()) {
      p.money = this.mode.startMoney; p.kills = 0; p.deaths = 0; p.assists = 0; p.alive = false; p.level = 0; p.lvlKills = 0; p.pts = 0; p.respawnAt = 0;
      p.dmgTotal = 0; p.hsKills = 0; p.utilDmg = 0; p.flashedEnemies = 0; p.mvps = 0; p.firstKills = 0; p.killsBy = {};
    }
    this.startRound();
  }

  addMoney(p: ServerPlayer, amt: number, why: string) {
    if (!amt) return;
    p.money = clamp(p.money + amt, 0, this.mode.maxMoney ?? MAX_MONEY);
    this.toPlayer(p, { e: 'money', id: p.id, amount: amt, why });
  }

  canBuy(p: ServerPlayer) {
    if (this.phase === 'over') return false;
    if (this.mode.practice) return p.alive;
    // Retomada: a "loja" é a escolha de carta no congelamento
    if (this.mode.retake) return p.alive && this.phase === 'freeze' && p.cardOffer.length > 1;
    if (this.mode.buy === 'none') return false;
    // Mata-mata: a loja fica sempre aberta; fora da janela, a escolha vale para o próximo renascimento
    if (this.mode.buy === 'free') return true;
    return p.alive && inRect(this.map.buyZones[p.team], p.pos.x, p.pos.z) &&
      (this.phase === 'freeze' || (this.phase === 'live' && this.roundElapsed < this.mode.buyTime));
  }

  buy(id: number, item: BuyItemId): boolean {
    const p = this.players.get(id);
    if (!p) return false;
    const fail = (reason: string) => { this.toPlayer(p, { e: 'buy', ok: false, item, reason }); return false; };
    if (!this.canBuy(p) || this.mode.retake) return fail('Fora da zona/tempo de compra');
    const free = this.mode.buy === 'free';
    if (GEAR_ITEMS.includes(item) && !this.mode.gear) return fail('Indisponível neste modo');
    if (free && (item === 'kit' || item === 'zeus' || (item in WEAPONS && WEAPONS[item as WeaponId].slot === 3))) return fail('Indisponível neste modo');
    if (free && item in WEAPONS) {
      const def = WEAPONS[item as WeaponId];
      if (def.slot !== 0 && def.slot !== 1) return fail('Item inválido');
      if (def.team && def.team !== p.team) return fail('Arma do outro time');
      if (def.slot === 0) p.dmPrimary = item as WeaponId; else p.dmSecondary = item as WeaponId;
      if (p.dmRandom) { p.dmRandom = false; this.toPlayer(p, { e: 'msg', text: 'Armas aleatórias desligadas' }); }
      const now = p.alive && !p.firedSinceSpawn && this.time - p.spawnTime < DM_BUY_WINDOW;
      if (!now) { this.toPlayer(p, { e: 'buy', ok: true, item }); this.toPlayer(p, { e: 'msg', text: `${def.name}: vem no próximo renascimento` }); return true; }
      const key = def.slot === 0 ? 'primary' : 'secondary';
      p.inv[key] = { id: item as WeaponId, mag: def.mag, res: def.reserve };
      switchWeapon(p, item as WeaponId);
      this.toPlayer(p, { e: 'buy', ok: true, item });
      return true;
    }
    const price = free || this.mode.practice ? 0 : priceFor(item, p.team, p.armor, p.helmet);
    if (p.money < price) return fail('Dinheiro insuficiente');
    const once = this.mode.onceWeapons && item in WEAPONS && WEAPONS[item as WeaponId].slot <= 1;
    if (once && p.bought.has(item)) return fail('Especialista: você já comprou essa arma nesta partida');
    if ((item === 'vest' || item === 'vesthelm') && p.heavy) return fail('Você está de armadura pesada');
    if (item === 'vest') { if (p.armor >= 100) return fail('Colete já está completo'); p.armor = 100; }
    else if (item === 'vesthelm') { if (p.armor >= 100 && p.helmet) return fail('Já equipado'); p.armor = 100; p.helmet = true; }
    else if (item === 'heavy') { if (p.heavy) return fail('Já equipado'); p.heavy = true; p.armor = 200; p.helmet = true; }
    else if (item === 'exo') { if (p.exo) return fail('Já equipado'); p.exo = true; }
    else if (item === 'kit') { if (p.team !== 'CT') return fail('Apenas CT'); if (p.kit) return fail('Já possui kit'); p.kit = true; }
    else {
      const def = WEAPONS[item];
      if (def.team && def.team !== p.team) return fail('Arma do outro time');
      if (def.slot === 3) {
        const g = item as GrenadeId;
        const total = CLASSIC_GRENADES.reduce((s, x) => s + p.inv.nades[x], 0);
        if (p.inv.nades[g] >= MAX_GRENADES[g] || (isClassicNade(g) && total >= MAX_GRENADES_TOTAL)) return fail('Limite atingido');
        p.inv.nades[g] = Math.min(MAX_GRENADES[g], p.inv.nades[g] + (BUY_COUNT[g] ?? 1));
      } else if (isMelee(item)) {
        if (meleeOf(p) === item) return fail('Já equipado');
        const was = p.weapon === meleeOf(p);
        p.inv.melee = item;
        if (was) switchWeapon(p, item);
      } else if (item === 'zeus') {
        if ((p.inv.zeus ?? 0) > 0) return fail('Já possui Zeus');
        p.inv.zeus = 1;
      } else if (def.slot === 0 || def.slot === 1) {
        const key = def.slot === 0 ? 'primary' : 'secondary';
        const cur = p.inv[key];
        if (cur && cur.id === item) return fail('Já possui essa arma');
        if (cur) this.dropWeapon(p, cur.id);
        p.inv[key] = { id: item, mag: def.mag, res: def.reserve };
        switchWeapon(p, item);
      } else return fail('Item inválido');
    }
    p.money -= price;
    if (once) p.bought.add(item);
    this.toPlayer(p, { e: 'buy', ok: true, item });
    return true;
  }

  // ------------------------------------------------------------ tick
  tick() {
    this.tickN++;
    this.time += DT;

    if (this.phase === 'freeze') {
      this.phaseLeft -= DT;
      if (this.phaseLeft <= 0) {
        this.phase = 'live'; this.phaseLeft = this.mode.respawn ? this.mode.timeLimit : this.mode.course ? courseStage(this.round).time : this.mode.roundTime; this.roundElapsed = 0;
        for (const p of this.players.values()) p.frozen = false;
        this.broadcast({ e: 'live' });
      }
    } else if (this.phase === 'live') {
      this.roundElapsed += DT;
      if (this.mode.respawn) {
        for (const p of this.players.values()) {
          if (!p.alive && p.respawnAt > 0 && this.time >= p.respawnAt) { this.giveDefaults(p, !this.mode.practice); this.spawn(p); }
        }
        if (this.mode.dm) this.stepDmBonus();
      }
    }

    if (this.map.doors.length && this.tickN % 8 === 0) this.botDoors();
    for (const p of this.players.values()) {
      if (p.brain && ((this.mode.practice && p.isBot) || (this.mode.course && p.team === 'T'))) {
        // Treino: bots ficam parados como alvo (olhando para onde nasceram)
        const c = emptyCmd(p.lastSeq + 1); c.yaw = p.yaw; c.btn = (this.tickN >> 8) % 4 === 1 ? BTN_CROUCH : 0;
        this.processCmd(p, c);
      } else if (p.brain) {
        const seq = p.lastSeq;
        this.processCmd(p, p.brain.think(this, p));
        // humano ausente: o bot não pode bagunçar o ack que o cliente usa ao reconectar
        if (p.away) p.lastSeq = seq;
      } else {
        // 1 comando por tick em média: mandar comandos a mais não acelera o jogador
        p.cmdBudget = Math.min(CMD_BURST, p.cmdBudget + 1);
        const q = p.queue;
        const n = Math.min(q.length, Math.floor(p.cmdBudget));
        for (let i = 0; i < n; i++) this.processCmd(p, q[i]);
        p.cmdBudget -= n;
        q.splice(0, n);
        if (q.length > 16) q.splice(0, q.length - 4);
      }
    }

    this.recordHistory();
    this.stepHeal();
    this.stepStuck();
    this.stepGrenades();
    this.stepDecoys();
    this.stepFires();
    for (const s of this.smokes) { s.age += DT; if (s.clear > 0) s.clear = Math.max(0, s.clear - DT / SMOKE_REFILL); }
    this.smokes = this.smokes.filter((s) => s.age < s.life);
    this.noises = this.noises.filter((n) => this.time - n.time < 3);
    if (this.tickN % 8 === 0) this.updateSpotted();
    if (this.vote && this.tickN % 32 === 0) this.updateVote();

    if (this.phase === 'live') this.checkRound();
    else if (this.phase === 'post') { this.phaseLeft -= DT; if (this.phaseLeft <= 0) this.afterPost(); }
    else if (this.phase === 'over') { this.overT -= DT; if (this.overT <= 0) this.resetMatch(); }
  }

  /** Mata-mata: de tempos em tempos, uma arma vale +50% de pontos por 30 s. */
  private stepDmBonus() {
    if (this.dmBonus && this.roundElapsed >= this.dmBonusUntil) {
      this.dmBonus = null;
      this.broadcast({ e: 'msg', text: 'Fim da arma bônus' });
    }
    if (!this.dmBonus && this.roundElapsed >= this.dmBonusNext && this.phaseLeft > DM_BONUS_LEN) {
      this.dmBonus = DM_BONUS_POOL[Math.floor(Math.random() * DM_BONUS_POOL.length)];
      this.dmBonusUntil = this.roundElapsed + DM_BONUS_LEN;
      this.dmBonusNext = this.roundElapsed + DM_BONUS_EVERY;
      this.broadcast({ e: 'msg', text: `ARMA BÔNUS: ${WEAPONS[this.dmBonus].name} vale +50% de pontos por ${DM_BONUS_LEN} s` });
    }
  }

  private checkRound() {
    if (this.mode.royale) {
      this.stepZone();
      const alive = [...this.players.values()].filter((p) => p.alive);
      this.phaseLeft -= DT;
      if (alive.length <= 1 || this.phaseLeft <= 0) {
        const win = alive.length === 1 ? alive[0] : undefined;
        if (win) win.pts = this.players.size;
        this.endTimedMatch(win);
      }
      return;
    }
    if (this.mode.respawn) {
      this.phaseLeft -= DT;
      if (this.phaseLeft <= 0) this.endTimedMatch();
      return;
    }
    const alive = (t: Team) => this.teamPlayers(t).filter((p) => p.alive).length;
    const nT = this.teamPlayers('T').length, nCT = this.teamPlayers('CT').length;
    const aT = alive('T'), aCT = alive('CT');
    if (this.bomb.st === 'planted') {
      this.bomb.left -= DT;
      if (this.bomb.left <= 0) { this.explodeBomb(); return; }
      if (aCT === 0 && nCT > 0) { this.endRound('T', 'elim'); return; }
    } else {
      if (aT === 0 && nT > 0) { this.endRound('CT', 'elim'); return; }
      if (aCT === 0 && nCT > 0) { this.endRound('T', 'elim'); return; }
      if (this.mode.hostage && this.stepHostages()) return;
      this.phaseLeft -= DT;
      if (this.phaseLeft <= 0) {
        let win: Team = this.mode.hostage || this.mode.course ? 'T' : 'CT';
        if (!this.mode.bomb && !this.mode.hostage && !this.mode.coop && !this.mode.course) {
          const alive = (t: Team) => this.teamPlayers(t).filter((x) => x.alive).length;
          win = alive('T') > alive('CT') ? 'T' : 'CT';
        }
        this.endRound(win, 'time');
      }
    }
  }

  private processCmd(p: ServerPlayer, cmd: Cmd) {
    if (!p.brain) this.checkIdle(p, cmd);
    p.lastSeq = cmd.seq;
    p.lastCmd = cmd;
    const pressed = cmd.btn & ~p.prevBtn;
    if (!p.alive) { p.yaw = cmd.yaw; p.pitch = cmd.pitch; p.prevBtn = cmd.btn; return; }
    if (pressed & BTN_USE) this.useDoor(p, cmd);
    this.bombInteraction(p, cmd);
    if (this.mode.hostage) this.hostageInteraction(p, cmd);
    stepPlayer(p, cmd, this.world, (i) => this.handleIntent(p, i, cmd));
    if ((pressed & BTN_DROP) && this.phase !== 'over') this.dropCurrent(p);
    this.pickups(p, !!(pressed & BTN_USE));
    if (p.pos.y < -20) this.kill(p, null, 'world', false, false);
  }

  private bombInteraction(p: ServerPlayer, cmd: Cmd) {
    const use = !!(cmd.btn & BTN_USE);
    const live = this.phase === 'live';
    // plantar
    if (p.inv.c4) {
      const site = this.siteAt(p.pos);
      if (use && site && p.weapon !== 'c4' && p.deployT <= 0) switchWeapon(p, 'c4');
      const holding = (cmd.btn & (BTN_FIRE | BTN_USE)) && p.weapon === 'c4' && p.deployT <= 0;
      if (live && holding && site && p.onGround) {
        if (p.plantT === 0) this.broadcast({ e: 'plantStart', id: p.id });
        p.plantT += DT; p.busy = true;
        if (p.plantT >= PLANT_TIME) this.plant(p, site);
        return;
      }
      if (p.plantT > 0) { p.plantT = 0; p.busy = false; }
    }
    // desarmar
    if (p.team === 'CT' && this.bomb.st === 'planted' && live) {
      const e = eyePos(p);
      const near = Math.hypot(e.x - this.bomb.pos.x, e.z - this.bomb.pos.z) < 1.8 && Math.abs(p.pos.y - this.bomb.pos.y) < 1.5;
      if (use && near && p.onGround && (this.bomb.defuser === 0 || this.bomb.defuser === p.id)) {
        if (this.bomb.defuser === 0) this.broadcast({ e: 'defuseStart', id: p.id, kit: p.kit });
        this.bomb.defuser = p.id;
        p.defuseT += DT; p.busy = true;
        if (p.defuseT >= (p.kit ? DEFUSE_TIME_KIT : DEFUSE_TIME)) this.defuse(p);
        return;
      }
      if (this.bomb.defuser === p.id) { this.bomb.defuser = 0; p.defuseT = 0; p.busy = false; }
    }
    if (p.busy && p.plantT === 0 && p.defuseT === 0) p.busy = false;
  }

  siteAt(pos: V3): 'A' | 'B' | null {
    for (const s of this.mode.sites) if (inRect(this.map.sites[s], pos.x, pos.z)) return s;
    return null;
  }

  private plant(p: ServerPlayer, site: 'A' | 'B') {
    p.inv.c4 = false; p.plantT = 0; p.busy = false;
    switchWeapon(p, bestWeapon(p));
    const y = this.world.groundHeight(p.pos.x, p.pos.z, p.pos.y + 0.5);
    this.bomb = { st: 'planted', pos: { x: p.pos.x, y, z: p.pos.z }, site, left: BOMB_TIMER, carrier: 0, defuser: 0, itemId: 0 };
    this.objectiveBy = p.id;
    this.addMoney(p, PLANT_REWARD, 'Bomba plantada');
    this.broadcast({ e: 'planted', site, p: { ...this.bomb.pos }, by: p.id });
  }

  private defuse(p: ServerPlayer) {
    p.defuseT = 0; p.busy = false;
    this.bomb.st = 'defused'; this.bomb.defuser = 0;
    this.objectiveBy = p.id;
    this.addMoney(p, DEFUSE_REWARD, 'Bomba desarmada');
    this.broadcast({ e: 'defused', by: p.id });
    this.endRound('CT', 'defuse');
  }

  private explodeBomb() {
    this.bomb.st = 'exploded';
    const bp = this.bomb.pos;
    this.broadcast({ e: 'det', g: 'bomb', p: { ...bp } });
    for (const p of this.players.values()) {
      if (!p.alive) continue;
      const d = dist(p.pos, bp);
      const dmg = d < 22 ? 500 * Math.pow(1 - d / 22, 1.6) : 0;
      if (dmg > 1) this.damage(p, null, dmg, 1, HG_CHEST, 'bomb' as any, false, p.pos);
    }
    this.endRound('T', 'bomb');
  }

  // ------------------------------------------------------------ combate
  private handleIntent(p: ServerPlayer, i: Intent, cmd: Cmd) {
    switch (i.type) {
      case 'shot': {
        p.protectUntil = 0; p.firedSinceSpawn = true;
        const pi = i.pellet ?? 0;
        const hit = this.processShot(p, i.origin, i.dir, i.weapon, cmd.rt, pi);
        p.volleyHit = pi === 0 ? hit : p.volleyHit || hit;
        const last = Math.max(0, (WEAPONS[i.weapon].pellets ?? 1) - 1);
        if (this.mode.missDmg > 0 && pi === last && !p.volleyHit && this.phase === 'live' && p.alive) {
          this.damage(p, null, this.mode.missDmg, 1, HG_LEGS, 'world', false, p.pos);
        }
        break;
      }
      case 'melee': this.processMelee(p, i.origin, i.dir, i.heavy, i.w); break;
      case 'heal': {
        if (p.hp >= 100) { this.toPlayer(p, { e: 'msg', text: 'Vida cheia: a injeção foi desperdiçada' }); }
        p.healLeft = HEAL_AMOUNT;
        this.broadcast({ e: 'heal', id: p.id });
        break;
      }
      case 'detonate': this.detonateCharges(p); break;
      case 'throw': {
        this.grenades.push({ id: this.nextEnt++, g: i.g, owner: p.id, team: p.team, pos: { ...i.origin }, vel: { ...i.vel }, age: 0, floorHit: false });
        this.broadcast({ e: 'throw', id: p.id, g: i.g });
        break;
      }
      case 'reload': this.broadcast({ e: 'reload', id: p.id, w: i.weapon }); break;
      case 'dry': this.toPlayer(p, { e: 'dry', id: p.id }); break;
      case 'land': {
        // botas de salto aguentam quedas bem maiores
        const safe = p.exo ? FALL_SAFE * 1.45 : FALL_SAFE;
        if (i.speed <= safe || p.noclip) break;
        const dmg = ((i.speed - safe) / (FALL_FATAL - FALL_SAFE)) * 100 * (p.exo ? 0.5 : 1);
        if (dmg >= 1) this.damage(p, null, dmg, 1, HG_LEGS, 'world', false, p.pos);
        break;
      }
      default: break;
    }
  }

  private recordHistory() {
    const poses = new Map<number, HitboxPose>();
    for (const p of this.players.values()) if (p.alive) poses.set(p.id, { x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.yaw, duck: p.duck });
    this.history.push({ tick: this.tickN, poses });
    if (this.history.length > REWIND_MAX_TICKS + 2) this.history.shift();
  }

  /** Lag compensation: poses dos outros jogadores no tick que o atirador estava vendo. */
  private posesFor(shooter: ServerPlayer, rt: number): Map<number, HitboxPose> {
    const cur = new Map<number, HitboxPose>();
    for (const p of this.players.values()) if (p.alive && p.id !== shooter.id) cur.set(p.id, { x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.yaw, duck: p.duck });
    if (shooter.isBot || shooter.away || !rt || this.history.length === 0) return cur;
    // só volta no tempo o quanto o RTT medido pelo servidor justifica (o rt vem do cliente)
    const maxBack = Math.min(REWIND_MAX_TICKS, Math.ceil((shooter.ping / 1000) * TICK_RATE) + REWIND_SLACK_TICKS);
    const want = clamp(Math.round(rt), this.tickN - maxBack, this.tickN);
    const rec = this.history.find((h) => h.tick === want);
    if (!rec) return cur;
    for (const [id, pose] of rec.poses) if (cur.has(id)) cur.set(id, pose);
    return cur;
  }

  /** Processa um tiro (ou chumbo). Devolve se acertou um jogador. */
  private processShot(p: ServerPlayer, origin: V3, dir: V3, wid: WeaponId, rt: number, pellet = 0): boolean {
    const def = WEAPONS[wid];
    if (!pellet) this.noises.push({ pos: { ...origin }, time: this.time, id: p.id, team: p.team });
    const poses = this.posesFor(p, rt);
    const hits: { t: number; group: number; id: number }[] = [];
    for (const [id, pose] of poses) {
      const v = this.players.get(id)!;
      if (!this.isEnemy(p, v)) continue;
      const h = hitTestPlayer(origin, dir, def.range, pose);
      if (h) hits.push({ ...h, id });
    }
    hits.sort((a, b) => a.t - b.t);
    const segs = this.world.raySegments(origin, dir, def.range);
    let power = def.penetration, dmg = def.damage, pen = 0;
    let endT = def.range;
    let si = 0;
    let stopped = false, hitPlayer = false;
    const at = (t: number): V3 => ({ x: origin.x + dir.x * t, y: origin.y + dir.y * t, z: origin.z + dir.z * t });
    const passSegsUntil = (limit: number) => {
      while (si < segs.length && segs[si].tIn < limit) {
        const s = segs[si++];
        const isBound = !s.box.vis && s.box.min.y >= 0;
        const ip = at(s.tIn);
        if (s.box.glass !== undefined) { this.breakGlass(s.box.glass, ip); dmg *= 0.95; continue; }
        if (!isBound) this.broadcast({ e: 'impact', p: ip, n: s.normal, m: s.box.vis ? s.box.mat : this.world.floorMaterial(ip), id: p.id });
        const cost = (s.tOut - s.tIn) * resistOf(s.box);
        if (isBound || !s.box.vis || cost >= power || pen >= 3) { endT = s.tIn; stopped = true; return; }
        power -= cost;
        dmg *= Math.max(0.15, 1 - 0.12 - (cost / def.penetration) * 0.55);
        pen++;
        const ep = at(s.tOut);
        this.broadcast({ e: 'impact', p: ep, n: { x: dir.x, y: dir.y, z: dir.z }, m: s.box.mat, id: p.id });
      }
    };
    for (const h of hits) {
      passSegsUntil(h.t);
      if (stopped) break;
      const v = this.players.get(h.id)!;
      if (!v.alive) continue;
      let d = dmg * Math.pow(def.rangeMod, h.t / 12.7) * HG_MULT[h.group];
      endT = h.t;
      if (this.shieldBlocks(v, origin, h.group)) {
        this.broadcast({ e: 'impact', p: at(h.t), n: { x: -dir.x, y: -dir.y, z: -dir.z }, m: 'metal', id: p.id });
        this.broadcast({ e: 'block', id: v.id });
        stopped = true;
        break;
      }
      this.shotSmoke = this.smokeBlocks(origin, at(h.t));
      if (!this.mode.hsOnly || h.group === HG_HEAD) this.damage(v, p, d, def.armorPen, h.group, wid, pen > 0, at(h.t));
      this.shotSmoke = false;
      hitPlayer = true;
      stopped = true;
      break;
    }
    if (!stopped) passSegsUntil(def.range);
    const alt = !!slotState(p, wid)?.alt;
    this.broadcast({ e: 'shot', id: p.id, w: wid, o: { ...origin }, end: at(Math.min(endT, def.range)), sup: !!shotSound(def, alt).suppressed, ...(pellet ? { pi: pellet } : {}) });
    return hitPlayer;
  }

  /**
   * Escudo balístico: na mão bloqueia o que vem de frente (±65°, menos nas pernas);
   * guardado nas costas, protege tronco e barriga do que vem de trás (±50°).
   */
  shieldBlocks(v: ServerPlayer, from: V3, hg: number): boolean {
    if (v.inv.primary?.id !== 'shield') return false;
    const f = dirFromAngles(v.yaw, 0);
    const dx = from.x - v.pos.x, dz = from.z - v.pos.z;
    const L = Math.hypot(dx, dz) || 1;
    const c = (dx * f.x + dz * f.z) / L;
    if (v.weapon === 'shield') return hg !== HG_LEGS && c > Math.cos((65 * Math.PI) / 180);
    return (hg === HG_CHEST || hg === HG_STOMACH) && c < -Math.cos((50 * Math.PI) / 180);
  }

  private processMelee(p: ServerPlayer, origin: V3, dir: V3, heavy: boolean, w: WeaponId = 'knife') {
    // o golpe só vale com a arma que está na mão (o cliente não escolhe o dano)
    const def = WEAPONS[p.weapon === w ? w : p.weapon];
    const m = def.melee ?? WEAPONS.knife.melee!;
    const range = heavy ? m.heavyRange : m.lightRange;
    let hit = false;
    const wallHit = this.world.raycast(origin, dir, range);
    const maxT = wallHit ? wallHit.t : range;
    let best: { t: number; group: number; v: ServerPlayer } | null = null;
    for (const v of this.players.values()) {
      if (!v.alive || !this.isEnemy(p, v)) continue;
      const h = hitTestPlayer(origin, dir, maxT, { x: v.pos.x, y: v.pos.y, z: v.pos.z, yaw: v.yaw, duck: v.duck });
      if (h && (!best || h.t < best.t)) best = { ...h, v };
    }
    if (best) {
      const vf = dirFromAngles(best.v.yaw, 0), af = dirFromAngles(p.yaw, 0);
      const back = vf.x * af.x + vf.z * af.z > 0.4;
      const dmg = heavy ? (back ? m.heavyBack : m.heavy) : (back ? m.lightBack : m.light);
      const hp = { x: origin.x + dir.x * best.t, y: origin.y + dir.y * best.t, z: origin.z + dir.z * best.t };
      if (this.shieldBlocks(best.v, origin, best.group)) {
        this.broadcast({ e: 'impact', p: hp, n: { x: -dir.x, y: -dir.y, z: -dir.z }, m: 'metal', id: p.id });
        this.broadcast({ e: 'block', id: best.v.id });
      } else this.damage(best.v, p, dmg, 0.85, best.group === HG_HEAD ? HG_HEAD : HG_CHEST, def.id, false, hp);
      // golpe de escudo empurra (mesmo bloqueado)
      if (m.push && best.v.alive) { best.v.vel.x += dir.x * m.push; best.v.vel.z += dir.z * m.push; best.v.vel.y = Math.max(best.v.vel.y, 1.5); best.v.onGround = false; }
      hit = true;
    } else if (wallHit) {
      const ip = { x: origin.x + dir.x * wallHit.t, y: origin.y + dir.y * wallHit.t, z: origin.z + dir.z * wallHit.t };
      this.broadcast({ e: 'impact', p: ip, n: wallHit.normal, m: wallHit.box.mat, id: p.id });
      hit = true;
    }
    this.broadcast({ e: 'melee', id: p.id, heavy, hit, w: def.id });
  }

  damage(v: ServerPlayer, att: ServerPlayer | null, amount: number, armorPen: number, hg: number, w: WeaponId | 'bomb' | 'world', wallbang: boolean, pos: V3, _scale = 1) {
    if (this.mode.royale && att && att !== v && this.roundElapsed < ROYALE_GRACE) return; // trégua do começo
    if (!v.alive || this.phase === 'over') return;
    if (this.time < v.protectUntil) return; // proteção ao renascer
    let hp = amount;
    let armored = false;
    if (v.armor > 0 && hg !== HG_LEGS && (hg !== HG_HEAD || v.helmet)) {
      hp = amount * armorPen;
      const armorDmg = (amount - hp) * 0.5;
      if (armorDmg > v.armor) { hp += (armorDmg - v.armor) * 2; v.armor = 0; } else v.armor -= armorDmg;
      armored = true;
    }
    // armadura pesada: segura mais (inclusive nas pernas) enquanto tiver placa; quebrou, volta à velocidade normal
    if (v.heavy) {
      if (v.armor > 0 && w !== 'world') hp *= HEAVY_DMG_MULT;
      if (v.armor <= 0) v.heavy = false;
    }
    const dealt = Math.max(1, Math.floor(hp));
    v.hp -= dealt;
    // tagging: tiro e faca desaceleram a vítima (fogo, queda e explosão não)
    if (w !== 'bomb' && w !== 'world' && (WEAPONS[w].slot <= 2)) {
      v.tag = TAG_TIME;
      if (v.onGround) { v.vel.x *= 0.6; v.vel.z *= 0.6; }
    }
    const real = Math.min(dealt, dealt + v.hp);
    if (att) v.dmgFrom.set(att.id, (v.dmgFrom.get(att.id) ?? 0) + real);
    if (att && att !== v) {
      const key = `${att.id}:${v.id}`;
      const r = this.roundDmg.get(key) ?? { d: 0, h: 0 };
      r.d += real; r.h++;
      this.roundDmg.set(key, r);
      if (this.isEnemy(att, v)) {
        att.dmgTotal += real;
        if (w === 'he' || w === 'molotov' || w === 'breach') att.utilDmg += real;
      }
    }
    this.broadcast({ e: 'hit', att: att?.id ?? 0, vic: v.id, dmg: dealt, hg, p: { x: r3(pos.x), y: r3(pos.y), z: r3(pos.z) }, armor: armored });
    if (v.brain && att) v.brain.onDamaged(att, this.time);
    if (v.hp <= 0) this.kill(v, att, w, hg === HG_HEAD, wallbang);
  }

  kill(v: ServerPlayer, k: ServerPlayer | null, w: WeaponId | 'bomb' | 'world', hs: boolean, wb: boolean, silent = false) {
    if (!v.alive) return;
    v.alive = false; v.hp = 0; v.deaths++; v.busy = false; v.plantT = 0; v.healLeft = 0; v.charges = 0;
    // cargas de demolição de quem morreu ficam sem controle remoto
    this.stuck = this.stuck.filter((s) => !(s.k === 'breach' && s.owner === v.id));
    if (this.bomb.defuser === v.id) { this.bomb.defuser = 0; v.defuseT = 0; }
    if (this.mode.respawn) {
      // sem drop de armas nos modos com renascimento
      if (v.inv.c4) this.dropWeapon(v, 'c4');
      if (!this.mode.practice) { v.inv.primary = null; v.inv.secondary = null; v.inv.nades = emptyNades(); v.inv.zeus = 0; }
      v.respawnAt = this.time + this.mode.respawnDelay;
    } else this.dropAll(v);
    if (this.mode.royale) v.pts = ++this.fallen; // colocação: quem cai depois fica na frente
    let arWin = false;
    const flags: { as?: number; fa?: number; ns?: boolean; sm?: boolean; bl?: boolean } = {};
    if (k && k !== v) {
      if (this.isEnemy(k, v)) {
        k.kills++; k.roundKills++;
        if (w !== 'bomb' && w !== 'world') k.killsBy[w] = (k.killsBy[w] ?? 0) + 1;
        if (hs) k.hsKills++;
        if (!this.mode.respawn && !this.firstKillDone) { k.firstKills++; this.firstKillDone = true; }
        if (w !== 'bomb' && w !== 'world' && WEAPONS[w].cls === 'sniper' && k.scope === 0 && k.rescope === 0) flags.ns = true;
        if (this.shotSmoke) flags.sm = true;
        if (k.flashEnd > this.time + 0.3) flags.bl = true;
        if (this.mode.respawn && !this.mode.ffa && this.mode.dmTeam !== 'points') this.score[k.team]++;
        if (this.mode.buy === 'econ') {
          const reward = w === 'bomb' || w === 'world' ? 0 : Math.round(WEAPONS[w].killReward * this.mode.killRewardMul);
          this.addMoney(k, reward, `Eliminação (${w === 'bomb' || w === 'world' ? '' : WEAPONS[w].name})`);
        }
        if (this.mode.dm && w !== 'bomb' && w !== 'world') {
          const pts = dmPoints(WEAPONS[w].cls, hs, w === this.dmBonus);
          k.pts += pts;
          if (this.mode.dmTeam === 'points') this.score[k.team] += pts;
          this.toPlayer(k, { e: 'money', id: k.id, amount: pts, why: w === this.dmBonus ? 'Pontos (arma bônus)' : 'Pontos' });
        }
        if (this.mode.id === 'armsrace') arWin = this.armsRaceKill(k, v, w);
      } else if (!this.mode.ffa) { k.kills--; if (this.mode.buy === 'econ') this.addMoney(k, -300, 'Fogo amigo'); }
    }
    for (const [aid, dmg] of v.dmgFrom) {
      if (dmg >= 41 && aid !== k?.id) {
        const a = this.players.get(aid);
        if (a && this.isEnemy(a, v)) { a.assists++; flags.as ??= a.id; }
      }
    }
    // assistência de flash: quem cegou a vítima (inimigo dela) e não foi o assassino
    if (v.flashedBy && this.time < v.flashedUntil && v.flashedBy !== k?.id) {
      const f = this.players.get(v.flashedBy);
      if (f && this.isEnemy(f, v)) { flags.fa = f.id; if (flags.as !== f.id) f.assists++; }
    }
    if (!silent) this.broadcast({ e: 'kill', k: k?.id ?? 0, v: v.id, w, hs, wb, ...flags });
    if (!this.mode.respawn && !v.isBot) this.toPlayer(v, { e: 'dmgrep', rows: this.dmgRows(v) });
    if (arWin && k) this.endTimedMatch(k);
  }

  /** Corrida Armamentista: 2 abates por nível; facada promove o assassino e rebaixa a vítima. */
  private armsRaceKill(k: ServerPlayer, v: ServerPlayer, w: WeaponId | 'bomb' | 'world'): boolean {
    const last = ARMS_RACE.length - 1;
    if (k.level >= last) return w !== 'bomb' && w !== 'world' && isMelee(w);
    const knifed = w !== 'bomb' && w !== 'world' && isMelee(w);
    if (knifed && v.level > 0) {
      v.level--; v.lvlKills = 0;
      this.toPlayer(v, { e: 'msg', text: `Esfaqueado! Você caiu para o nível ${v.level + 1}` });
    }
    k.lvlKills++;
    if (!knifed && k.lvlKills < ARMS_RACE_KILLS) {
      this.toPlayer(k, { e: 'msg', text: `Mais ${ARMS_RACE_KILLS - k.lvlKills} abate para a próxima arma` });
      return false;
    }
    k.level++; k.lvlKills = 0;
    if (k.alive) {
      this.applyLoadout(k);
      switchWeapon(k, bestWeapon(k)); k.deployT = 0.3;
    }
    const nx = ARMS_RACE[k.level];
    this.toPlayer(k, { e: 'msg', text: `Nível ${k.level + 1}/${ARMS_RACE.length}: ${nx === 'knife' ? 'Faca dourada' : WEAPONS[nx].name}` });
    if (k.level === last) this.broadcast({ e: 'msg', text: `${k.name} chegou na faca dourada!` });
    return false;
  }

  // ------------------------------------------------------------ itens
  private dropAll(p: ServerPlayer) {
    if (p.inv.c4) this.dropWeapon(p, 'c4');
    const best = p.inv.primary ?? p.inv.secondary;
    if (best) this.dropWeapon(p, best.id);
    p.inv.primary = null; p.inv.secondary = null; p.inv.nades = emptyNades(); p.inv.zeus = 0;
    p.armor = 0; p.helmet = false; p.kit = false; p.inv.melee = 'knife'; p.heavy = false; p.exo = false;
  }

  private dropCurrent(p: ServerPlayer) {
    const w = p.weapon;
    if (isMelee(w) || WEAPONS[w].slot === 3) return;
    this.dropWeapon(p, w);
    switchWeapon(p, bestWeapon(p));
  }

  private dropWeapon(p: ServerPlayer, w: WeaponId) {
    const fwd = dirFromAngles(p.yaw, 0);
    const e = eyePos(p);
    let pos = { x: p.pos.x + fwd.x * 1.4, y: 0, z: p.pos.z + fwd.z * 1.4 };
    if (!this.world.los({ x: e.x, y: e.y - 0.6, z: e.z }, { x: pos.x, y: e.y - 0.6, z: pos.z })) pos = { x: p.pos.x, y: 0, z: p.pos.z };
    pos.y = this.world.groundHeight(pos.x, pos.z, p.pos.y + 1) + 0.04;
    let mag = 0, res = 0, alt = false;
    if (w === 'c4') {
      p.inv.c4 = false;
      if (p.plantT > 0) { p.plantT = 0; p.busy = false; }
    } else {
      const s = slotState(p, w);
      if (!s) return;
      mag = s.mag; res = s.res; alt = !!s.alt;
      if (p.inv.primary?.id === w) p.inv.primary = null; else p.inv.secondary = null;
    }
    const it: Item = { id: this.nextEnt++, w, mag, res, alt, pos, yaw: Math.random() * Math.PI * 2, noPick: p.id, noPickUntil: this.time + 1 };
    this.items.push(it);
    if (w === 'c4') { this.bomb.st = 'dropped'; this.bomb.carrier = 0; this.bomb.pos = { ...pos }; this.bomb.itemId = it.id; }
    this.broadcast({ e: 'drop', id: p.id, w });
  }

  private pickups(p: ServerPlayer, usePressed: boolean) {
    if (this.items.length === 0) return;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      const d = Math.hypot(it.pos.x - p.pos.x, it.pos.z - p.pos.z);
      if (d > (usePressed ? 1.8 : 1.0) || Math.abs(it.pos.y - p.pos.y) > 1.6) continue;
      if (it.noPick === p.id && this.time < it.noPickUntil) continue;
      const def0 = WEAPONS[it.w];
      if (it.w !== 'c4' && def0.slot === 3) {
        // granada/equipamento no chão (Último de Pé)
        const g = it.w as GrenadeId;
        const classic = CLASSIC_GRENADES.reduce((s2, k) => s2 + p.inv.nades[k], 0);
        if (p.inv.nades[g] >= MAX_GRENADES[g] || (isClassicNade(g) && classic >= MAX_GRENADES_TOTAL)) continue;
        p.inv.nades[g]++;
      } else if (it.w === 'c4') {
        if (p.team !== 'T') continue;
        p.inv.c4 = true; this.bomb.st = 'carried'; this.bomb.carrier = p.id; this.bomb.itemId = 0;
      } else {
        const def = WEAPONS[it.w];
        const key = def.slot === 0 ? 'primary' : 'secondary';
        if (p.inv[key]) {
          if (!usePressed) continue;
          this.dropWeapon(p, p.inv[key]!.id);
        }
        p.inv[key] = { id: it.w, mag: it.mag, res: it.res, alt: it.alt };
        if (isMelee(p.weapon) || usePressed) switchWeapon(p, it.w);
      }
      this.items.splice(i, 1);
      this.toPlayer(p, { e: 'pickup', id: p.id, w: it.w });
      if (usePressed) return;
    }
  }

  // ------------------------------------------------------------ granadas
  private stepGrenades() {
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      if (g.g === 'snowball' && this.snowballHit(g)) { this.grenades.splice(i, 1); continue; }
      const det = stepGrenade(g, this.world, DT, (p, sp) => { if (sp > 2) this.broadcast({ e: 'bounce', p: { x: r2(p.x), y: r2(p.y), z: r2(p.z) } }); });
      if (det) { this.grenades.splice(i, 1); this.detonate(g); }
    }
  }

  private detonate(g: GrenadeProj) {
    const pos = { ...g.pos };
    const owner = this.players.get(g.owner) ?? null;
    switch (g.g) {
      case 'he': {
        this.broadcast({ e: 'det', g: 'he', p: pos });
        // a explosão abre um buraco na fumaça por alguns segundos
        for (const s of this.smokes) {
          const d = Math.hypot(s.pos.x - pos.x, s.pos.z - pos.z);
          if (d < 6 && Math.abs(s.pos.y - pos.y) < 4) s.clear = Math.max(s.clear, clamp(1.25 - d / 6, 0.5, 1));
        }
        this.noises.push({ pos, time: this.time, id: g.owner, team: g.team });
        for (const p of this.players.values()) {
          if (!p.alive || (!this.hostileTo(p, g.owner, g.team) && p.id !== g.owner)) continue;
          const c = { x: p.pos.x, y: p.pos.y + 1.0, z: p.pos.z };
          const d = dist(pos, c);
          if (d > 9.5 || !this.world.los({ x: pos.x, y: pos.y + 0.15, z: pos.z }, c)) continue;
          const dmg = 98 * (1 - d / 9.5);
          if (dmg >= 1) this.damage(p, owner, dmg, 0.575, HG_CHEST, 'he', false, c);
        }
        break;
      }
      case 'flash': {
        this.broadcast({ e: 'det', g: 'flash', p: pos });
        for (const p of this.players.values()) {
          if (!p.alive) continue;
          const e = eyePos(p);
          const d = dist(pos, e);
          if (d > 38 || !this.world.los(pos, e) || this.smokeBlocks(pos, e)) continue;
          const f = dirFromAngles(p.yaw, p.pitch);
          const to = { x: (pos.x - e.x) / d, y: (pos.y - e.y) / d, z: (pos.z - e.z) / d };
          const dt = f.x * to.x + f.y * to.y + f.z * to.z;
          const ang = dt > 0.55 ? 1 : dt > 0 ? 0.55 : dt > -0.5 ? 0.3 : 0.15;
          const df = clamp(1 - (d - 5) / 33, 0.15, 1);
          const dur = 4.9 * ang * df;
          if (dur < 0.25) continue;
          p.flashEnd = Math.max(p.flashEnd, this.time + dur);
          if (owner && this.hostileTo(p, g.owner, g.team)) {
            p.flashedBy = g.owner; p.flashedUntil = this.time + dur;
            if (dur >= 1) owner.flashedEnemies++;
          }
          this.broadcast({ e: 'flash', id: p.id, dur: r2(dur) });
        }
        break;
      }
      case 'smoke': {
        const y = this.world.groundHeight(pos.x, pos.z, pos.y + 0.3);
        const sp = { x: pos.x, y, z: pos.z };
        this.smokes.push({ id: this.nextEnt++, pos: sp, age: 0, life: 18, clear: 0 });
        this.fires = this.fires.filter((f) => Math.hypot(f.pos.x - sp.x, f.pos.z - sp.z) > 4.5);
        this.broadcast({ e: 'det', g: 'smoke', p: sp });
        break;
      }
      case 'decoy': {
        const w: WeaponId = owner?.inv.primary?.id ?? owner?.inv.secondary?.id ?? (g.team === 'T' ? 'glock' : 'usp');
        this.decoys.push({ id: this.nextEnt++, pos, w, owner: g.owner, team: g.team, end: this.time + 15, next: this.time + 0.4, burst: 0 });
        break;
      }
      case 'snowball': this.broadcast({ e: 'det', g: 'snowball', p: pos }); break;
      case 'tag': case 'bump': case 'breach': {
        const n = g.n ?? { x: 0, y: 1, z: 0 };
        const life = g.g === 'tag' ? TAG_DELAY + TAG_LEN : g.g === 'bump' ? 60 : 90;
        this.stuck.push({ id: this.nextEnt++, k: g.g, pos, n, owner: g.owner, team: g.team, armAt: this.time + (g.g === 'bump' ? 0.6 : g.g === 'tag' ? TAG_DELAY : 0), until: this.time + life });
        this.broadcast({ e: 'stick', g: g.g, p: pos });
        break;
      }
      case 'molotov': {
        const hit = this.world.raycast({ x: pos.x, y: pos.y + 0.1, z: pos.z }, { x: 0, y: -1, z: 0 }, 4);
        const fp = { x: pos.x, y: hit ? pos.y + 0.1 - hit.t : pos.y, z: pos.z };
        const inSmoke = this.smokes.some((s) => Math.hypot(s.pos.x - fp.x, s.pos.z - fp.z) < 4.5);
        this.broadcast({ e: 'det', g: 'molotov', p: fp });
        if (!hit || inSmoke) break;
        this.fires.push({ id: this.nextEnt++, pos: fp, r: 3.2, age: 0, life: 7, owner: g.owner, team: g.team });
        break;
      }
    }
  }

  /** Bola de neve: acerta o primeiro inimigo no caminho, empurra e desacelera (sem dano). */
  private snowballHit(g: GrenadeProj): boolean {
    const sp = Math.hypot(g.vel.x, g.vel.y, g.vel.z);
    if (sp < 0.5) return false;
    const d = { x: g.vel.x / sp, y: g.vel.y / sp, z: g.vel.z / sp };
    for (const v of this.players.values()) {
      if (!v.alive || v.id === g.owner || (!this.hostileTo(v, g.owner, g.team))) continue;
      const h = hitTestPlayer(g.pos, d, sp * DT * 1.5, { x: v.pos.x, y: v.pos.y, z: v.pos.z, yaw: v.yaw, duck: v.duck });
      if (!h) continue;
      const at = { x: g.pos.x + d.x * h.t, y: g.pos.y + d.y * h.t, z: g.pos.z + d.z * h.t };
      v.vel.x += d.x * 3.5; v.vel.z += d.z * 3.5;
      v.tag = TAG_TIME;
      this.broadcast({ e: 'det', g: 'snowball', p: at });
      this.broadcast({ e: 'hit', att: g.owner, vic: v.id, dmg: 0, hg: h.group, p: { x: r3(at.x), y: r3(at.y), z: r3(at.z) }, armor: false });
      return true;
    }
    return false;
  }

  /** Injeção de cura: a vida entra aos poucos. */
  private stepHeal() {
    for (const p of this.players.values()) {
      if (p.healLeft <= 0) continue;
      if (!p.alive) { p.healLeft = 0; continue; }
      const step = Math.min(p.healLeft, (HEAL_AMOUNT / HEAL_DURATION) * DT);
      p.healLeft -= step;
      p.hp = Math.min(100, p.hp + step);
      if (p.healLeft <= 1e-6) { p.healLeft = 0; p.hp = Math.round(p.hp); }
    }
  }

  /** Minas de impulso disparam com quem encosta; rastreadores revelam inimigos por perto; tudo expira. */
  private stepStuck() {
    if (!this.stuck.length) return;
    for (let i = this.stuck.length - 1; i >= 0; i--) {
      const s = this.stuck[i];
      if (this.time >= s.until) { this.stuck.splice(i, 1); continue; }
      if (this.time < s.armAt) continue;
      if (s.k === 'bump') {
        for (const p of this.players.values()) {
          if (!p.alive || p.noclip) continue;
          const c = { x: p.pos.x, y: p.pos.y + 0.5, z: p.pos.z };
          if (Math.hypot(c.x - s.pos.x, c.z - s.pos.z) > BUMP_R || c.y - s.pos.y > 1.3 || s.pos.y - c.y > 0.9) continue;
          // lança ao longo da normal da superfície; no chão, para frente e bem alto
          const fl = s.n.y > 0.5;
          const f = dirFromAngles(p.yaw, 0);
          p.vel.x = fl ? f.x * BUMP_PUSH * 0.7 + p.vel.x * 0.5 : s.n.x * BUMP_PUSH;
          p.vel.z = fl ? f.z * BUMP_PUSH * 0.7 + p.vel.z * 0.5 : s.n.z * BUMP_PUSH;
          p.vel.y = fl ? BUMP_UP : Math.max(4, s.n.y * BUMP_PUSH + 4);
          p.onGround = false;
          this.broadcast({ e: 'det', g: 'bump', p: { ...s.pos } });
          this.stuck.splice(i, 1);
          break;
        }
      } else if (s.k === 'tag' && this.tickN % 8 === 0) {
        for (const p of this.players.values()) {
          if (!p.alive || !this.hostileTo(p, s.owner, s.team)) continue;
          if (dist(p.pos, s.pos) <= TAG_R) p.revealUntil = Math.max(p.revealUntil, this.time + 1.2);
        }
      }
    }
  }

  /** Controle remoto: todas as cargas do jogador explodem; abre portas e quebra vidros por perto. */
  private detonateCharges(p: ServerPlayer) {
    const mine = this.stuck.filter((s) => s.k === 'breach' && s.owner === p.id);
    this.stuck = this.stuck.filter((s) => !(s.k === 'breach' && s.owner === p.id));
    for (const s of mine) {
      const pos = { x: s.pos.x + s.n.x * 0.1, y: s.pos.y + s.n.y * 0.1, z: s.pos.z + s.n.z * 0.1 };
      this.broadcast({ e: 'det', g: 'breach', p: pos });
      this.noises.push({ pos, time: this.time, id: p.id, team: p.team });
      for (const v of this.players.values()) {
        if (!v.alive || (!this.hostileTo(v, p.id, p.team) && v.id !== p.id)) continue;
        const c = { x: v.pos.x, y: v.pos.y + 1.0, z: v.pos.z };
        const d = dist(pos, c);
        if (d > BREACH_R || !this.world.los(pos, c)) continue;
        const dmg = BREACH_DMG * (1 - d / BREACH_R);
        if (dmg >= 1) this.damage(v, p, dmg, 0.6, HG_CHEST, 'breach', false, c);
      }
      this.map.doors.forEach((dr, i) => {
        const b = dr.box, cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;
        if (Math.hypot(cx - pos.x, cz - pos.z) < 2.6) this.setDoor(i, true);
      });
      this.map.glass.forEach((gl, i) => {
        const cx = (gl.min.x + gl.max.x) / 2, cy = (gl.min.y + gl.max.y) / 2, cz = (gl.min.z + gl.max.z) / 2;
        if (Math.hypot(cx - pos.x, cy - pos.y, cz - pos.z) < 3.5) this.breakGlass(i, { x: cx, y: cy, z: cz });
      });
    }
  }

  /** Decoy: rajadas aleatórias com o som da arma do dono; no fim, um estalo. */
  private stepDecoys() {
    for (let i = this.decoys.length - 1; i >= 0; i--) {
      const d = this.decoys[i];
      if (this.time >= d.end) {
        this.decoys.splice(i, 1);
        this.broadcast({ e: 'det', g: 'decoy', p: { ...d.pos } });
        continue;
      }
      if (this.time < d.next) continue;
      const def = WEAPONS[d.w];
      this.broadcast({ e: 'decoy', p: { x: r2(d.pos.x), y: r2(d.pos.y), z: r2(d.pos.z) }, w: d.w });
      this.noises.push({ pos: { ...d.pos }, time: this.time, id: d.owner, team: d.team });
      if (d.burst > 0) { d.burst--; d.next = this.time + Math.max(0.09, def.fireInterval); }
      else { d.burst = def.auto ? Math.floor(Math.random() * 4) : Math.floor(Math.random() * 2); d.next = this.time + 0.5 + Math.random() * 1.6; }
    }
  }

  private stepFires() {
    for (const f of this.fires) {
      f.age += DT;
      const r = f.r * Math.min(1, f.age / 0.5 + 0.3);
      const owner = this.players.get(f.owner) ?? null;
      for (const p of this.players.values()) {
        if (!p.alive || (!this.hostileTo(p, f.owner, f.team) && p.id !== f.owner)) continue;
        if (Math.hypot(p.pos.x - f.pos.x, p.pos.z - f.pos.z) > r || Math.abs(p.pos.y - f.pos.y) > 1.2) continue;
        p.burnAcc += 40 * DT;
        if (p.burnAcc >= 4) { const d = Math.floor(p.burnAcc); p.burnAcc -= d; this.damage(p, owner, d, 1, HG_LEGS, 'molotov', false, p.pos); }
      }
    }
    this.fires = this.fires.filter((f) => f.age < f.life);
  }

  /** Segmento a-b atravessa alguma fumaça? */
  smokeBlocks(a: V3, b: V3): boolean {
    for (const s of this.smokes) {
      const R = smokeBlockRadius(s.age, s.clear);
      if (R === 0) continue;
      const c = { x: s.pos.x, y: s.pos.y + SMOKE_CY, z: s.pos.z };
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      const L2 = dx * dx + dy * dy + dz * dz || 1;
      const t = clamp(((c.x - a.x) * dx + (c.y - a.y) * dy + (c.z - a.z) * dz) / L2, 0, 1);
      const px = a.x + dx * t - c.x, py = (a.y + dy * t - c.y) * SMOKE_SQUASH, pz = a.z + dz * t - c.z;
      if (px * px + py * py + pz * pz < R * R) return true;
    }
    return false;
  }

  canSee(a: ServerPlayer, b: ServerPlayer): boolean {
    const e = eyePos(a);
    const tHead = { x: b.pos.x, y: b.pos.y + eyeHeight(b.duck), z: b.pos.z };
    const tBody = { x: b.pos.x, y: b.pos.y + eyeHeight(b.duck) - 0.5, z: b.pos.z };
    if (this.smokeBlocks(e, tBody)) return false;
    return this.world.los(e, tHead) || this.world.los(e, tBody);
  }

  private updateSpotted() {
    const list = [...this.players.values()].filter((p) => p.alive);
    for (const p of list) {
      for (const o of list) {
        if (!this.isEnemy(o, p) || p.spottedUntil > this.time + 0.4) continue;
        const e = eyePos(o);
        const f = dirFromAngles(o.yaw, 0);
        const dx = p.pos.x - e.x, dz = p.pos.z - e.z;
        const L = Math.hypot(dx, dz) || 1;
        if ((dx * f.x + dz * f.z) / L < 0.2 && L > 4) continue;
        if (this.canSee(o, p)) { p.spottedUntil = this.time + 1.2; break; }
      }
    }
  }

  // ------------------------------------------------------------ eventos/snapshots
  /** Eventos públicos para espectadores (null = ninguém assistindo). */
  specEv: GameEvent[] | null = null;
  broadcast(ev: GameEvent) {
    if (ev.e === 'matchEnd') this.onMatchEnd?.(ev);
    for (const p of this.players.values()) if (!p.isBot) { p.events.push(ev); if (p.events.length > 400) p.events.splice(0, 100); }
    if (this.specEv) { this.specEv.push(ev); if (this.specEv.length > 400) this.specEv.splice(0, 100); }
  }
  toPlayer(p: ServerPlayer, ev: GameEvent) { if (!p.isBot) p.events.push(ev); }

  snapshotFor(id: number): Snapshot {
    const me = this.players.get(id) ?? null;
    const ev = me ? me.events.splice(0) : [];
    const players: PlayerNet[] = [];
    for (const p of this.players.values()) {
      const friend = !me || (!this.mode.ffa && p.team === me.team) || p === me;
      players.push({
        id: p.id, n: p.name, tm: p.team, a: p.alive, bot: p.isBot,
        x: r3(p.pos.x), y: r3(p.pos.y), z: r3(p.pos.z), vx: r2(p.vel.x), vz: r2(p.vel.z), og: p.onGround,
        yw: r3(p.yaw), pt: r3(p.pitch), dk: r2(p.duck), w: p.weapon,
        hp: p.hp, ar: Math.round(p.armor), hm: p.helmet, kit: p.kit, mo: friend ? p.money : 0,
        k: p.kills, d: p.deaths, as: p.assists, c4: friend ? p.inv.c4 : false, sp: p.spottedUntil > this.time, ping: p.ping,
        pts: p.pts, dm: Math.round(p.dmgTotal), mv: p.mvps,
        ...(me && p.revealUntil > this.time && this.isEnemy(me, p) ? { rv: true } : {}),
        ...(p.inv.primary?.id === 'shield' && p.weapon !== 'shield' ? { bk: true } : {}), ...(p.heavy ? { hv: true } : {}), ...(p.exo ? { ex: true } : {}), sk: (p.skins[p.weapon] ?? '') + (WEAPONS[p.weapon].altMode === 'silencer' && slotState(p)?.alt ? '~ns' : ''), ...(p.gloves ? { gl: p.gloves } : {}), ...(p.music ? { mu: p.music } : {}),
      });
    }
    const showBomb = !me || me.team === 'T' || this.bomb.st === 'planted' || this.bomb.st === 'defused' || this.bomb.st === 'exploded';
    const b = this.bomb;
    return {
      tick: this.tickN,
      ack: me ? me.lastSeq : 0,
      you: id,
      team: me ? me.team : null,
      me: me ? {
        st: extractPlayerState(me), money: me.money, hp: me.hp, armor: Math.round(me.armor), helmet: me.helmet, kit: me.kit,
        plantP: me.plantT / PLANT_TIME, hostP: me.hostT / (me.kit ? HOSTAGE_PICK_KIT : HOSTAGE_PICK), defuseP: me.defuseT / (me.kit ? DEFUSE_TIME_KIT : DEFUSE_TIME), canBuy: this.canBuy(me),
        flashEnd: Math.max(0, me.flashEnd - this.time),
        lvl: me.level, lk: me.lvlKills, respawnIn: !me.alive && me.respawnAt > 0 ? r2(Math.max(0, me.respawnAt - this.time)) : -1,
        cards: this.mode.retake && this.phase === 'freeze' ? me.cardOffer.map((c) => c.name) : [], card: me.card, dmRnd: me.dmRandom,
        bonus: this.dmBonus ?? '', buyNow: this.mode.buy === 'free' && me.alive && !me.firedSinceSpawn && this.time - me.spawnTime < DM_BUY_WINDOW,
      } : null,
      players,
      gr: [
        ...this.grenades.map((g) => ({ id: g.id, g: g.g, x: r2(g.pos.x), y: r2(g.pos.y), z: r2(g.pos.z) })),
        ...this.decoys.map((d) => ({ id: d.id, g: 'decoy' as GrenadeId, x: r2(d.pos.x), y: r2(d.pos.y), z: r2(d.pos.z) })),
      ],
      sm: this.smokes.map((s) => ({ id: s.id, x: r2(s.pos.x), y: r2(s.pos.y), z: r2(s.pos.z), age: r2(s.age), life: s.life, cl: r2(s.clear) })),
      fi: this.fires.map((f) => ({ id: f.id, x: r2(f.pos.x), y: r2(f.pos.y), z: r2(f.pos.z), r: f.r, age: r2(f.age), life: f.life })),
      st: this.stuck.map((s) => ({ id: s.id, k: s.k, x: r2(s.pos.x), y: r2(s.pos.y), z: r2(s.pos.z), nx: s.n.x, ny: s.n.y, nz: s.n.z, on: this.time >= s.armAt, mine: s.owner === id })),
      it: this.items.map((i) => ({ id: i.id, w: i.w, x: r2(i.pos.x), y: r2(i.pos.y), z: r2(i.pos.z), yw: r2(i.yaw) })),
      hos: this.hostages.map((h) => ({ x: r2(h.pos.x), y: r2(h.pos.y), z: r2(h.pos.z), c: h.carrier, r: h.rescued })),
      dyn: {
        d: this.map.doors.flatMap((d, i) => (this.world.off.has(d.box) ? [i] : [])),
        g: this.map.glass.flatMap((g, i) => (this.world.off.has(g) ? [i] : [])),
      },
      bomb: showBomb
        ? { st: b.st, x: r2(b.pos.x), y: r2(b.pos.y), z: r2(b.pos.z), site: b.site, left: r2(b.left), carrier: b.carrier, defuser: b.defuser }
        : { st: b.st === 'none' ? 'none' : 'carried', x: 0, y: 0, z: 0, site: '', left: 0, carrier: 0, defuser: 0 },
      round: {
        phase: this.phase, left: r2(this.bomb.st === 'planted' ? this.bomb.left : Math.max(0, this.phaseLeft)), round: this.round,
        sT: this.score.T, sCT: this.score.CT,
        buyLeft: r2(this.mode.buy === 'free' ? (me && !me.firedSinceSpawn ? Math.max(0, DM_BUY_WINDOW - (this.time - me.spawnTime)) : 0)
          : this.phase === 'freeze' ? this.mode.buyTime + this.phaseLeft : Math.max(0, this.mode.buyTime - this.roundElapsed)),
        maxRounds: this.maxRounds, mode: this.mode.id, map: this.map.id as MapId,
      },
      ev,
      ...(this.zone ? { zone: this.zoneNet() } : {}),
    };
  }

  private zoneNet() {
    const z = this.zone!, n = zoneNow(z);
    return { x: r2(n.x), z: r2(n.z), r: r2(n.r), tx: r2(z.tx), tz: r2(z.tz), tr: r2(z.tr), left: r2(n.left), dps: n.dps, sh: n.shrinking, st: z.stage };
  }
}

function sanitizeCmd(c: Cmd): Cmd {
  const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const w = typeof c.wpn === 'string' && (c.wpn === '' || c.wpn in WEAPONS) ? c.wpn : '';
  return {
    seq: num(c.seq) | 0, yaw: num(c.yaw), pitch: num(c.pitch), mx: clamp(num(c.mx), -1, 1), mz: clamp(num(c.mz), -1, 1),
    btn: num(c.btn) & 255, wpn: w as WeaponId | '', rt: num(c.rt), as: !!c.as,
  };
}

export { TICK_RATE };
