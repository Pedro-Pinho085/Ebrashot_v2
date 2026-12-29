import { randomBytes, randomInt } from 'node:crypto';
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import { DT, SNAPSHOT_EVERY, type Team } from '../src/shared/constants';
import { Match } from '../src/shared/match';
import { type MapId, isMapId } from '../src/shared/maps';
import { MODES, isModeId } from '../src/shared/modes';
import type { ClientMsg, MatchStat, PublicRoomInfo, RoundHist, RoomStatus, ServerMsg, SquadConfig, SquadState, SquadTeam } from '../src/shared/protocol';
import { SHOP } from '../src/shared/weapons';
import { RANKED_MODES } from '../src/shared/ranks';
import { VETO_STEP_MS, type VetoState, newVeto, vetoAuto, vetoBan, vetoSide, vetoTurn } from '../src/shared/veto';
import { loadoutSpecs } from '../src/shared/items';
import { type Account, type Participant, accountByToken, accountNameTaken, cooldownLeft, penalizeAbandon, recordMatch } from './accounts';

const MAX_PER_ROOM = 10;
/** Espectadores por sala e atraso da transmissão (evita passar informação para quem está jogando). */
const MAX_SPECTATORS = 8;
const SPECTATE_DELAY_MS = 10_000;
const MAX_ROOMS = 50;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LEN = 6;
const VALID_ROUNDS = new Set([8, 16, 24, 30]);

/** Quanto tempo a vaga de quem caiu fica reservada (um bot joga por ele nesse meio tempo). */
const RECONNECT_GRACE_MS = 60_000;
const PING_EVERY_MS = 2000;

interface Client {
  ws: WebSocket;
  /** segredo para voltar à mesma vaga após uma queda de conexão */
  token: string;
  connected: boolean;
  /** quando caiu (0 = conectado) */
  awaySince: number;
  memberId: number;
  playerId: number;
  name: string;
  team: SquadTeam;
  ready: boolean;
  room: Room;
  msgs: number;
  /** conta logada (null = convidado) */
  account: Account | null;
}

function sanitizeName(raw: unknown, fallback = 'Jogador'): string {
  return String(raw ?? fallback).replace(/[<>]/g, '').trim().slice(0, 16) || fallback;
}

function sanitizeRoomName(raw: unknown, fallback = 'Squad'): string {
  return String(raw ?? fallback).replace(/[^\w\- áéíóúâêôãõçÁÉÍÓÚÂÊÔÃÕÇ]/g, '').trim().slice(0, 24) || fallback;
}

export function normalizeCode(raw: unknown): string {
  return String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
}

const DEFAULT_CFG: SquadConfig = { botsPerTeam: 5, difficulty: 1, maxRounds: 24, isPrivate: true, mode: 'competitive', map: 'sahel' };

function sanitizeConfig(input: Partial<SquadConfig> | undefined, base?: SquadConfig): SquadConfig {
  const prev: SquadConfig = base ?? DEFAULT_CFG;
  const botsRaw = input?.botsPerTeam !== undefined ? Number(input.botsPerTeam) : prev.botsPerTeam;
  const diffRaw = input?.difficulty !== undefined ? Number(input.difficulty) : prev.difficulty;
  const roundsRaw = input?.maxRounds !== undefined ? Number(input.maxRounds) : prev.maxRounds;
  const isPrivate = input?.isPrivate !== undefined ? Boolean(input.isPrivate) : prev.isPrivate;
  return {
    botsPerTeam: Number.isFinite(botsRaw) ? Math.max(0, Math.min(5, Math.round(botsRaw))) : prev.botsPerTeam,
    difficulty: Number.isFinite(diffRaw) ? Math.max(0, Math.min(3, Math.round(diffRaw))) : prev.difficulty,
    maxRounds: VALID_ROUNDS.has(roundsRaw) ? roundsRaw : prev.maxRounds,
    isPrivate,
    mode: isModeId(input?.mode) ? input.mode : prev.mode,
    map: isMapId(input?.map) ? input.map : prev.map,
  };
}

class Room {
  match: Match | null = null;
  status: RoomStatus = 'lobby';
  clients: Client[] = [];
  hostId = 0;
  cfg: SquadConfig;
  emptySince = 0;
  private nextMemberId = 1;
  private acc = 0;
  /** espectadores e a fila de snapshots atrasados (o mesmo JSON vai para todos) */
  spectators: WebSocket[] = [];
  private specQueue: { at: number; data: string }[] = [];
  private last = performance.now();
  private timer: NodeJS.Timeout | null = null;
  /** Premier: escolha e banimento antes da partida (a sala continua em 'lobby') */
  veto: VetoState | null = null;
  private vetoTimer: NodeJS.Timeout | null = null;
  private vetoPassed = false;

  constructor(public code: string, public name: string, cfg: SquadConfig, startImmediately = false) {
    this.cfg = cfg;
    if (startImmediately) this.bootMatch();
  }

  private newMatch() {
    const { botsPerTeam, difficulty, maxRounds, mode, map } = this.cfg;
    // o número de rounds só é configurável no Competitivo; os outros modos usam o próprio limite
    const m = new Match({ botsPerTeam, difficulty, mode, map, maxRounds: mode === 'competitive' ? maxRounds : undefined });
    // expulsão por votação ou inatividade: fecha a conexão e libera a vaga (sem volta pelo token)
    m.onKick = (playerId, reason) => {
      setImmediate(() => {
        const c = this.clients.find((x) => x.playerId === playerId);
        if (!c) return;
        send(c.ws, { t: 'kicked', reason });
        // expulso por votação não é abandono; por inatividade é
        this.removeClient(c, /inativ/i.test(reason));
        try { c.ws.close(); } catch { /* */ }
      });
    };
    m.onMatchEnd = (ev) => this.recordAccounts(ev);
    return m;
  }

  /** A partida atual vale rating? (modo ranqueado e humanos com conta nos dois times) */
  isRated(): boolean {
    if (!this.match || !RANKED_MODES.includes(this.cfg.mode)) return false;
    const teams = new Set<Team>();
    for (const c of this.clients) {
      const p = c.account && c.playerId ? this.match.players.get(c.playerId) : undefined;
      if (p) teams.add(p.team);
    }
    return teams.size === 2;
  }

  /** Grava estatísticas, pontos e rating de quem tem conta. */
  private recordAccounts(ev: { win: Team | 'draw'; stats?: MatchStat[]; hist?: RoundHist[] }) {
    const m = this.match;
    if (!m || this.cfg.mode === 'practice') return;
    const parts: (Participant & { c: Client })[] = [];
    for (const c of this.clients) {
      const p = c.account && c.playerId ? m.players.get(c.playerId) : undefined;
      if (p && c.account) parts.push({ c, account: c.account, team: p.team, stat: ev.stats?.find((x) => x.id === p.id) });
    }
    if (!parts.length) return;
    let podium: Map<string, number> | undefined;
    if ((m.mode.respawn || m.mode.royale) && ev.stats) {
      const order = ev.stats.slice().sort((a, b) => b.pts - a.pts || b.k - a.k || a.d - b.d);
      podium = new Map();
      for (const pt of parts) {
        const i = order.findIndex((x) => x.id === pt.stat?.id);
        podium.set(pt.account.key, i >= 0 && (order[i].k > 0 || m.mode.royale) ? i + 1 : 0); // sem abates não há pódio (no Último de Pé vale a colocação)
      }
    }
    const res = recordMatch(this.cfg.mode, this.cfg.map, ev.win, parts, ev.hist?.length ?? 1, podium);
    for (const pt of parts) {
      const r = res.get(pt.account.key);
      if (r) send(pt.c.ws, { t: 'account', pts: r.pts, delta: r.delta, rating: r.rating, tier: r.tier, ranked: r.ranked, points: pt.account.points, prog: r.prog, level: r.level });
    }
  }

  /** Limite de humanos por time: Wingman/Retomada têm times fixos, os outros até 5. */
  private teamCaps(): Record<Team, number> {
    const md = MODES[this.cfg.mode];
    return { T: Math.min(5, md.tSize ?? 5), CT: Math.min(5, md.ctSize ?? 5) };
  }

  /** Vagas para humanos na sala. */
  max() { const c = this.teamCaps(); return Math.min(MAX_PER_ROOM, c.T + c.CT); }

  private bootMatch() {
    this.match = this.newMatch();
    this.match.start();
    this.status = 'playing';
    this.last = performance.now();
    this.acc = 0;
    this.timer = setInterval(() => this.loop(), 4);
  }

  private loop() {
    if (!this.match) return;
    const now = performance.now();
    this.acc += (now - this.last) / 1000;
    this.last = now;
    if (this.acc > 0.25) this.acc = 0.25; // evita espiral após travamento
    while (this.acc >= DT) {
      this.acc -= DT;
      this.match.tick();
      if (this.match.tickN % SNAPSHOT_EVERY === 0) this.broadcastSnapshots();
    }
  }

  addSpectator(ws: WebSocket): string | null {
    if (!this.match || this.status !== 'playing') return 'A partida ainda não começou';
    if (this.spectators.length >= MAX_SPECTATORS) return 'Limite de espectadores atingido';
    this.spectators.push(ws);
    this.match.specEv ??= [];
    send(ws, { t: 'spectating', code: this.code, room: this.name, mode: this.match.mode.id, map: this.match.map.id as MapId, delay: SPECTATE_DELAY_MS / 1000 });
    return null;
  }

  removeSpectator(ws: WebSocket) {
    this.spectators = this.spectators.filter((w) => w !== ws);
    if (!this.spectators.length) { this.specQueue = []; if (this.match) this.match.specEv = null; }
  }

  private broadcastSpectators() {
    if (!this.match || !this.spectators.length) return;
    const s = this.match.snapshotFor(0);
    s.ev = this.match.specEv?.splice(0) ?? [];
    const now = Date.now();
    this.specQueue.push({ at: now, data: JSON.stringify({ t: 'snap', s } satisfies ServerMsg) });
    while (this.specQueue.length && now - this.specQueue[0].at >= SPECTATE_DELAY_MS) {
      const { data } = this.specQueue.shift()!;
      for (const w of this.spectators) if (w.readyState === WebSocket.OPEN && w.bufferedAmount < 512 * 1024) w.send(data);
    }
  }

  private broadcastSnapshots() {
    if (!this.match) return;
    this.broadcastSpectators();
    for (const c of this.clients) {
      if (!c.playerId || c.ws.readyState !== WebSocket.OPEN) continue;
      if (c.ws.bufferedAmount > 512 * 1024) continue; // cliente lento: pula um snapshot
      const msg: ServerMsg = { t: 'snap', s: this.match.snapshotFor(c.playerId) };
      c.ws.send(JSON.stringify(msg));
    }
  }

  /** Vagas de humanos ocupadas (inclui quem caiu e ainda pode voltar). */
  humans() { return this.clients.length; }

  /** Humanos com conexão ativa agora. */
  connectedHumans() { return this.clients.reduce((n, c) => n + (c.connected ? 1 : 0), 0); }

  totalPlayers() {
    if (this.match) return this.match.players.size;
    return this.clients.length;
  }

  toPublicInfo(): PublicRoomInfo {
    return {
      code: this.code,
      name: this.name,
      status: this.status,
      players: this.totalPlayers(),
      humans: this.connectedHumans(),
      max: this.max(),
      mode: this.cfg.mode,
      map: this.cfg.map,
    };
  }

  squadStateFor(c: Client): SquadState {
    return {
      code: this.code,
      name: this.name,
      status: this.status,
      hostId: this.hostId,
      you: c.memberId,
      max: this.max(),
      cfg: { ...this.cfg },
      ...(this.veto ? { veto: { ...this.veto, cap: { T: this.captain('T'), CT: this.captain('CT') } } } : {}),
      members: this.clients.map((m) => ({
        id: m.memberId,
        name: m.name,
        team: m.team,
        ready: m.ready,
        host: m.memberId === this.hostId,
      })),
    };
  }

  broadcastSquad() {
    for (const c of this.clients) send(c.ws, { t: 'squad', s: this.squadStateFor(c) });
  }

  broadcastChat(from: string, text: string, team?: SquadTeam) {
    for (const c of this.clients) send(c.ws, { t: 'chat', from, team, text });
  }

  hasAccount(a: Account | null) { return !!a && this.clients.some((c) => c.account === a); }

  joinLobby(ws: WebSocket, name: string, account: Account | null = null): Client {
    const memberId = this.nextMemberId++;
    const c: Client = { ws, token: newToken(), connected: true, awaySince: 0, memberId, playerId: 0, name, team: 'auto', ready: false, room: this, msgs: 0, account };
    if (this.hostId === 0) {
      this.hostId = memberId;
      c.ready = true;
    }
    this.clients.push(c);
    this.emptySince = 0;
    this.broadcastSquad();
    return c;
  }

  joinPlaying(ws: WebSocket, name: string, preferredTeam?: SquadTeam, account: Account | null = null): Client {
    if (!this.match) this.bootMatch();
    const m = this.match!;
    const memberId = this.nextMemberId++;
    const nT = m.teamPlayers('T').filter((p) => !p.isBot).length;
    const nCT = m.teamPlayers('CT').filter((p) => !p.isBot).length;
    let team: Team;
    const cap = this.teamCaps();
    if ((preferredTeam === 'T' && nT < cap.T) || (preferredTeam === 'CT' && nCT < cap.CT)) {
      team = preferredTeam;
    } else {
      team = nT / cap.T <= nCT / cap.CT ? 'T' : 'CT';
    }
    const p = m.addPlayer(name, false, team);
    m.balanceBots();
    const c: Client = { ws, token: newToken(), connected: true, awaySince: 0, memberId, playerId: p.id, name, team, ready: true, room: this, msgs: 0, account };
    if (this.hostId === 0) this.hostId = memberId;
    this.clients.push(c);
    this.emptySince = 0;
    return c;
  }

  startMatchFromLobby(): string | null {
    if (this.status !== 'lobby') return 'Partida já iniciada';
    if (this.clients.length === 0) return 'Sala vazia';
    if (RANKED_MODES.includes(this.cfg.mode)) {
      const banned = this.clients.find((c) => c.account && cooldownLeft(c.account) > 0);
      if (banned) return `${banned.name} está suspenso de ranqueadas por abandono (${Math.ceil(cooldownLeft(banned.account!) / 60000)} min)`;
    }

    if (MODES[this.cfg.mode].veto && !this.vetoPassed) { this.beginVeto(); return null; }
    this.vetoPassed = false;

    const m = this.newMatch();
    const cap = this.teamCaps();

    // Primeiro aloca quem escolheu TR ou CT explicitamente, depois balanceia quem deixou em "auto"
    const fixed = this.clients.filter((c) => c.team === 'T' || c.team === 'CT');
    const autos = this.clients.filter((c) => c.team === 'auto');
    let countT = 0;
    let countCT = 0;

    for (const c of fixed) {
      let tm: Team = c.team as Team;
      if (tm === 'T' && countT >= cap.T && countCT < cap.CT) tm = 'CT';
      else if (tm === 'CT' && countCT >= cap.CT && countT < cap.T) tm = 'T';
      const p = m.addPlayer(c.name, false, tm);
      c.playerId = p.id;
      c.team = tm;
      if (tm === 'T') countT++; else countCT++;
    }
    for (const c of autos) {
      // preenche proporcionalmente ao tamanho do time (ex.: Retomada 3 TR x 4 CT)
      const tm: Team = countT / cap.T <= countCT / cap.CT ? 'T' : 'CT';
      const p = m.addPlayer(c.name, false, tm);
      c.playerId = p.id;
      c.team = tm;
      if (tm === 'T') countT++; else countCT++;
    }

    this.match = m;
    this.match.start();
    this.status = 'playing';
    this.last = performance.now();
    this.acc = 0;
    this.timer = setInterval(() => this.loop(), 4);

    for (const c of this.clients) {
      send(c.ws, { t: 'started', id: c.playerId, code: this.code, room: this.name, mode: this.cfg.mode, map: this.cfg.map, token: c.token });
      send(c.ws, { t: 'snap', s: this.match.snapshotFor(c.playerId) });
    }
    return null;
  }

  /** Capitão do time no veto: o primeiro humano conectado do time (0 = bot decide). */
  captain(t: Team): number {
    return this.clients.find((c) => c.connected && c.team === t)?.memberId ?? 0;
  }

  /** Premier: fixa os times (quem está em "auto" é distribuído agora) e abre o veto. */
  private beginVeto() {
    const cap = this.teamCaps();
    let nT = this.clients.filter((c) => c.team === 'T').length, nCT = this.clients.filter((c) => c.team === 'CT').length;
    for (const c of this.clients) {
      if (c.team !== 'auto') continue;
      c.team = nT / cap.T <= nCT / cap.CT ? 'T' : 'CT';
      if (c.team === 'T') nT++; else nCT++;
    }
    this.veto = newVeto();
    this.broadcastChat('Sistema', 'Premier: escolha e banimento de mapas começou (2-2-1).');
    this.vetoTimer = setInterval(() => this.vetoStep(), 250);
    this.broadcastSquad();
  }

  /** Bots e tempo esgotado jogam sozinhos; terminou → começa a partida no mapa que sobrou. */
  vetoStep() {
    const v = this.veto;
    if (!v) return;
    const t = vetoTurn(v);
    if (t) {
      const now = Date.now();
      const bot = !this.captain(t);
      if ((bot && now - (v.deadline - VETO_STEP_MS) > 1200) || now > v.deadline) { vetoAuto(v, now); this.broadcastSquad(); }
      if (vetoTurn(v)) return;
    }
    if (this.vetoTimer) clearInterval(this.vetoTimer);
    this.vetoTimer = null;
    this.cfg.map = v.map!;
    // o time que escolheu o lado começa nele: se escolheu o outro lado, os times trocam
    if (v.side !== v.sidePicker) for (const c of this.clients) if (c.team !== 'auto') c.team = c.team === 'T' ? 'CT' : 'T';
    this.broadcastChat('Sistema', `Mapa: ${v.map}. ${v.sidePicker === 'T' ? 'TR' : 'CT'} escolheu começar de ${v.side === 'T' ? 'TR' : 'CT'}.`);
    this.veto = null;
    this.vetoPassed = true;
    const err = this.startMatchFromLobby();
    if (err) { this.vetoPassed = false; this.broadcastChat('Sistema', err); this.broadcastSquad(); }
  }

  /** Jogada do capitão humano. */
  vetoAct(c: Client, act: { map?: MapId; side?: Team }): string | null {
    const v = this.veto;
    if (!v) return 'Não há veto em andamento';
    if (c.team === 'auto' || this.captain(c.team) !== c.memberId) return 'Só o capitão do time escolhe';
    const err = act.map ? vetoBan(v, c.team, act.map) : act.side ? vetoSide(v, c.team, act.side) : 'Jogada inválida';
    if (err) return err;
    this.broadcastSquad();
    this.vetoStep();
    return null;
  }

  kick(targetMemberId: number): boolean {
    if (this.status !== 'lobby' || this.veto) return false;
    const idx = this.clients.findIndex((c) => c.memberId === targetMemberId);
    if (idx === -1 || targetMemberId === this.hostId) return false;
    const target = this.clients[idx];
    send(target.ws, { t: 'kicked', reason: 'Você foi removido do squad pelo líder.' });
    target.ws.close();
    return true;
  }

  /**
   * Volta para a vaga de quem caiu (ou assume a conexão, se a antiga ainda estiver aberta).
   * Retorna null se o token não pertence a esta sala.
   */
  reclaim(ws: WebSocket, token: string): Client | null {
    if (this.status !== 'playing' || !this.match || !token) return null;
    const c = this.clients.find((x) => x.token === token);
    if (!c || !this.match.players.has(c.playerId)) return null;
    const old = c.ws;
    c.ws = ws;
    c.connected = true;
    c.awaySince = 0;
    c.msgs = 0;
    this.emptySince = 0;
    if (old !== ws && old.readyState === WebSocket.OPEN) old.close(4000, 'Sessão aberta em outro lugar');
    this.match.setAway(c.playerId, false);
    return c;
  }

  leave(c: Client) {
    const idx = this.clients.indexOf(c);
    if (idx === -1) return;
    // durante a partida a vaga fica reservada: um bot joga até a pessoa voltar
    if (this.status === 'playing' && this.match && c.playerId && this.match.players.has(c.playerId)) {
      c.connected = false;
      c.awaySince = Date.now();
      this.match.setAway(c.playerId, true);
      if (this.connectedHumans() === 0) this.emptySince = Date.now();
      return;
    }
    this.removeClient(c);
  }

  /** Libera as vagas de quem não voltou dentro do prazo. */
  expireAway(now: number) {
    for (const c of [...this.clients]) {
      if (!c.connected && c.awaySince && now - c.awaySince > RECONNECT_GRACE_MS) this.removeClient(c);
    }
  }

  removeClient(c: Client, abandon = true) {
    const idx = this.clients.indexOf(c);
    if (idx === -1) return;
    // sair de uma ranqueada em andamento custa rating e um tempo sem ranqueadas
    if (abandon && c.account && this.status === 'playing' && this.match && this.match.phase !== 'over' && this.isRated()) {
      const mins = penalizeAbandon(c.account);
      send(c.ws, { t: 'account', pts: 0, delta: -25, rating: Math.round(c.account.rating), tier: '', ranked: true, points: c.account.points, penalty: mins });
    }
    this.clients.splice(idx, 1);
    if (this.match && c.playerId) {
      this.match.removePlayer(c.playerId);
      this.match.balanceBots();
    }
    if (this.hostId === c.memberId) {
      this.hostId = this.clients[0]?.memberId ?? 0;
      if (this.clients[0] && this.status === 'lobby') this.clients[0].ready = true;
    }
    if (this.connectedHumans() === 0) {
      this.emptySince ||= Date.now();
    } else if (this.status === 'lobby') {
      this.broadcastSquad();
    }
  }

  close() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.vetoTimer) clearInterval(this.vetoTimer);
    this.vetoTimer = null;
    for (const w of this.spectators) { try { w.close(); } catch { /* */ } }
    this.spectators = [];
  }
}

const roomsByCode = new Map<string, Room>();
/** Só para testes (scripts/test-accounts.ts): acesso às salas vivas. */
export const _roomsForTest = roomsByCode;
const roomsByName = new Map<string, Room>();

function generateCode(): string {
  for (let tries = 0; tries < 50; tries++) {
    let code = '';
    for (let i = 0; i < CODE_LEN; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    if (!roomsByCode.has(code)) return code;
  }
  return `S${Date.now().toString(36).toUpperCase().slice(-5)}`;
}

function registerRoom(room: Room, byNameKey?: string) {
  roomsByCode.set(room.code, room);
  if (byNameKey) roomsByName.set(byNameKey, room);
}

function deleteRoom(room: Room) {
  room.close();
  roomsByCode.delete(room.code);
  for (const [k, r] of roomsByName) if (r === room) roomsByName.delete(k);
}

setInterval(() => {
  const now = Date.now();
  for (const r of [...roomsByCode.values()]) {
    r.expireAway(now);
    // a sala vazia espera o prazo de reconexão antes de sumir
    if (r.connectedHumans() === 0 && r.emptySince && now - r.emptySince > RECONNECT_GRACE_MS) {
      deleteRoom(r);
    }
  }
}, 5000).unref?.();

function newToken() { return randomBytes(16).toString('base64url'); }

function send(ws: WebSocket, m: ServerMsg) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
}

const validItems = new Set<string>(SHOP.map((s) => s.id));

/** Nome na partida: o da conta; convidado não pode usar o nome de uma conta. */
function playerName(raw: unknown, acc: Account | null) {
  if (acc) return acc.name;
  const n = sanitizeName(raw);
  return accountNameTaken(n) ? `${n.slice(0, 14)}~` : n;
}

/** Motivo para não entrar na sala (conta suspensa de ranqueadas ou já presente). */
function joinBlocked(room: Room, acc: Account | null): string | null {
  if (!acc) return null;
  if (room.hasAccount(acc)) return 'Sua conta já está nesta sala';
  if (room.status === 'playing' && RANKED_MODES.includes(room.cfg.mode) && cooldownLeft(acc) > 0) {
    return `Você está suspenso de ranqueadas por abandono (${Math.ceil(cooldownLeft(acc) / 60000)} min)`;
  }
  return null;
}

/** Acopla o servidor de jogo (WebSocket em /ws) a um servidor HTTP existente. */
export function attachGameServer(http: Server) {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 64 * 1024,
    // snapshots em JSON se repetem muito de um para o outro; compressão com contexto corta a banda bastante
    perMessageDeflate: { threshold: 256, zlibDeflateOptions: { level: 3 }, concurrencyLimit: 16 },
  });
  http.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = req.url ?? '';
    if (!url.startsWith('/ws')) return;
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  wss.on('connection', (ws: WebSocket) => {
    let client: Client | null = null;
    let specRoom: Room | null = null;
    const rate = setInterval(() => { if (client) client.msgs = 0; }, 1000);

    // RTT medido pelo próprio servidor: o navegador responde frames de ping automaticamente
    let pingSentAt = 0;
    let rtt = 0;
    const sendPing = () => { if (ws.readyState === WebSocket.OPEN) { pingSentAt = performance.now(); ws.ping(); } };
    const pinger = setInterval(sendPing, PING_EVERY_MS);
    sendPing();
    ws.on('pong', () => {
      if (!pingSentAt) return;
      const sample = performance.now() - pingSentAt;
      pingSentAt = 0;
      // sobe rápido e desce devagar, para não cortar a lag compensation de quem oscila
      rtt = !rtt ? sample : sample > rtt ? rtt * 0.5 + sample * 0.5 : rtt * 0.8 + sample * 0.2;
      const p = client?.room.match && client.playerId ? client.room.match.players.get(client.playerId) : undefined;
      if (p) p.ping = Math.max(0, Math.min(999, Math.round(rtt)));
    });

    ws.on('message', (raw) => {
      let msg: ClientMsg;
      try { msg = JSON.parse(String(raw)); } catch { return; }
      if (client && ++client.msgs > 200) return; // limite de mensagens/s

      switch (msg.t) {
        case 'list': {
          const pub = [...roomsByCode.values()]
            .filter((r) => !r.cfg.isPrivate && r.humans() > 0)
            .map((r) => r.toPublicInfo());
          send(ws, { t: 'rooms', rooms: pub });
          break;
        }

        case 'create_squad': {
          if (client) return;
          if (roomsByCode.size >= MAX_ROOMS) { send(ws, { t: 'error', msg: 'Servidor cheio' }); return; }
          const acc = accountByToken(msg.auth);
          const pname = playerName(msg.name, acc);
          const cfg = sanitizeConfig(msg.cfg);
          const title = sanitizeRoomName(msg.title, `Squad de ${pname}`);
          const code = generateCode();
          const room = new Room(code, title, cfg, false);
          registerRoom(room);
          client = room.joinLobby(ws, pname, acc);
          break;
        }

        case 'spectate': {
          if (client || specRoom) return;
          const room = roomsByCode.get(String(msg.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, ''));
          if (!room) { send(ws, { t: 'error', msg: 'Sala não encontrada' }); return; }
          const err = room.addSpectator(ws);
          if (err) { send(ws, { t: 'error', msg: err }); return; }
          specRoom = room;
          break;
        }

        case 'join_squad': {
          if (client) return;
          const code = normalizeCode(msg.code);
          if (!code) { send(ws, { t: 'error', msg: 'Informe um código de squad válido.' }); return; }
          const room = roomsByCode.get(code);
          if (!room) { send(ws, { t: 'error', msg: `Squad "${code}" não encontrado.` }); return; }
          if (msg.token) {
            const back = room.reclaim(ws, String(msg.token));
            if (back) {
              client = back;
              send(ws, { t: 'started', id: back.playerId, code: room.code, room: room.name, mode: room.cfg.mode, map: room.cfg.map, token: back.token });
              send(ws, { t: 'snap', s: room.match!.snapshotFor(back.playerId) });
              break;
            }
          }
          if (msg.rejoin) { send(ws, { t: 'error', msg: 'A partida terminou ou sua vaga expirou.' }); return; }
          if (room.humans() >= room.max()) { send(ws, { t: 'error', msg: `Squad cheio (máximo ${room.max()} jogadores).` }); return; }
          const acc = accountByToken(msg.auth);
          const err = joinBlocked(room, acc);
          if (err) { send(ws, { t: 'error', msg: err }); return; }
          const pname = playerName(msg.name, acc);
          if (room.status === 'lobby') {
            client = room.joinLobby(ws, pname, acc);
          } else {
            client = room.joinPlaying(ws, pname, undefined, acc);
            send(ws, { t: 'started', id: client.playerId, code: room.code, room: room.name, mode: room.cfg.mode, map: room.cfg.map, token: client.token });
            if (room.match) send(ws, { t: 'snap', s: room.match.snapshotFor(client.playerId) });
          }
          break;
        }

        case 'veto_ban':
        case 'veto_side': {
          if (!client || client.room.status !== 'lobby') return;
          const err = msg.t === 'veto_ban'
            ? (isMapId(msg.map) ? client.room.vetoAct(client, { map: msg.map }) : 'Mapa inválido')
            : (msg.side === 'T' || msg.side === 'CT' ? client.room.vetoAct(client, { side: msg.side }) : 'Lado inválido');
          if (err) send(ws, { t: 'error', msg: err });
          break;
        }

        case 'squad_team': {
          if (!client || client.room.status !== 'lobby' || client.room.veto) return;
          if (msg.team !== 'T' && msg.team !== 'CT' && msg.team !== 'auto') return;
          client.team = msg.team;
          client.room.broadcastSquad();
          break;
        }

        case 'squad_ready': {
          if (!client || client.room.status !== 'lobby') return;
          client.ready = Boolean(msg.ready);
          client.room.broadcastSquad();
          break;
        }

        case 'squad_cfg': {
          if (!client || client.room.status !== 'lobby' || client.room.veto) return;
          if (client.memberId !== client.room.hostId) {
            send(ws, { t: 'error', msg: 'Apenas o líder pode alterar as configurações.' });
            return;
          }
          client.room.cfg = sanitizeConfig(msg.cfg, client.room.cfg);
          client.room.broadcastSquad();
          break;
        }

        case 'squad_start': {
          if (!client || client.room.status !== 'lobby' || client.room.veto) return;
          if (client.memberId !== client.room.hostId) {
            send(ws, { t: 'error', msg: 'Apenas o líder pode iniciar a partida.' });
            return;
          }
          const err = client.room.startMatchFromLobby();
          if (err) send(ws, { t: 'error', msg: err });
          break;
        }

        case 'squad_kick': {
          if (!client || client.room.status !== 'lobby') return;
          if (client.memberId !== client.room.hostId) return;
          client.room.kick(Number(msg.id));
          break;
        }

        case 'join': {
          // Fluxo direto (compatível com entrada rápida em sala pública ou testes legados)
          if (client) return;
          const rawName = String(msg.room ?? 'publica');
          const codeAttempt = normalizeCode(rawName);
          let room = roomsByCode.get(codeAttempt) ?? roomsByName.get(rawName);
          const cleanName = sanitizeRoomName(rawName, 'publica');
          if (!room) room = roomsByName.get(cleanName);
          if (!room) {
            if (roomsByCode.size >= MAX_ROOMS) { send(ws, { t: 'error', msg: 'Servidor cheio' }); return; }
            const cfg = sanitizeConfig({
              botsPerTeam: Math.max(1, Math.min(5, Number(msg.bots ?? 5))),
              difficulty: Number(msg.diff ?? 1),
              maxRounds: Number(msg.rounds ?? 24),
              isPrivate: false,
              mode: msg.mode,
              map: msg.map,
            });
            room = new Room(generateCode(), cleanName, cfg, true);
            registerRoom(room, cleanName);
          }
          if (room.humans() >= room.max()) { send(ws, { t: 'error', msg: 'Sala cheia' }); return; }
          const acc = accountByToken(msg.auth);
          const err = joinBlocked(room, acc);
          if (err) { send(ws, { t: 'error', msg: err }); return; }
          const pname = playerName(msg.name, acc);
          client = room.joinPlaying(ws, pname, msg.team, acc);
          send(ws, { t: 'welcome', id: client.playerId, room: room.name, code: room.code, mode: room.cfg.mode, map: room.cfg.map, token: client.token });
          break;
        }

        case 'cmd':
          if (!client || !client.room.match || !client.playerId || !Array.isArray(msg.c)) return;
          for (const c of msg.c.slice(0, 12)) client.room.match.queueCmd(client.playerId, c);
          break;

        case 'buy':
          if (client && client.room.match && client.playerId && validItems.has(msg.item)) {
            client.room.match.buy(client.playerId, msg.item);
          }
          break;

        case 'card':
          if (client && client.room.match && client.playerId && typeof msg.i === 'number') client.room.match.chooseCard(client.playerId, msg.i);
          break;

        case 'pref':
          // com conta, os cosméticos vêm do inventário no servidor; convidado manda os do navegador
          if (client && client.room.match && client.playerId) {
            const own = client.account ? loadoutSpecs(client.account.inv) : null;
            client.room.match.setPrefs(client.playerId, own ? { dmRandom: msg.dmRandom, ...own } : { dmRandom: msg.dmRandom, skins: msg.skins, knife: msg.knife, gloves: msg.gloves, music: msg.music, graffiti: msg.graffiti });
          }
          break;

        case 'spray':
          if (client && client.room.match && client.playerId) client.room.match.spray(client.playerId);
          break;

        case 'team':
          if (client && client.room.match && client.playerId && (msg.team === 'T' || msg.team === 'CT')) {
            client.room.match.setTeam(client.playerId, msg.team);
            client.team = msg.team;
          }
          break;

        case 'chat': {
          if (!client) return;
          const text = String(msg.text ?? '').replace(/[<>]/g, '').trim().slice(0, 140);
          if (!text) return;
          if (client.room.status === 'lobby') {
            client.room.broadcastChat(client.name, text, client.team);
          } else if (client.room.match && client.playerId) {
            client.room.match.chat(client.playerId, text, msg.team === true);
          }
          break;
        }

        case 'mark':
          if (client && client.room.match && client.playerId) client.room.match.mark(client.playerId, msg);
          break;

        case 'radio':
          if (client && client.room.match && client.playerId) client.room.match.radio(client.playerId, msg.i);
          break;

        case 'vote': {
          if (!client || !client.room.match || !client.playerId) return;
          const err = client.room.match.callVote(client.playerId, msg.kind, msg.target);
          if (err) client.room.match.toPlayer(client.room.match.players.get(client.playerId)!, { e: 'msg', text: err });
          break;
        }

        case 'voteCast':
          if (client && client.room.match && client.playerId) client.room.match.castVote(client.playerId, msg.yes);
          break;

        case 'noclip':
          if (client && client.room.match && client.playerId) client.room.match.toggleNoclip(client.playerId);
          break;

        case 'ping': {
          // o ping do placar e da lag compensation é medido pelo servidor (ws.ping abaixo), não informado pelo cliente
          send(ws, { t: 'pong', ts: msg.ts });
          break;
        }

        default: break;
      }
    });

    ws.on('close', () => {
      specRoom?.removeSpectator(ws);
      specRoom = null;
      clearInterval(rate);
      clearInterval(pinger);
      // só sai da vaga se esta conexão ainda for a dele (ao reconectar, a antiga fecha depois)
      if (client && client.ws === ws) client.room.leave(client);
      client = null;
    });
    ws.on('error', () => ws.close());
  });
  return wss;
}
