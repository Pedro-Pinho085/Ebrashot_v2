import type { Team } from '../shared/constants';
import { Match } from '../shared/match';
import type { MapId } from '../shared/maps';
import type { ModeId } from '../shared/modes';
import type { Cmd } from '../shared/player';
import type { ClientMsg, PublicRoomInfo, ServerMsg, Snapshot, SquadConfig, SquadState, SquadTeam } from '../shared/protocol';
import type { BuyItemId } from '../shared/weapons';

export interface Connection {
  offline: boolean;
  rtt: number;
  roomCode?: string;
  roomName?: string;
  mode: ModeId;
  map: MapId;
  onSnapshot: (s: Snapshot) => void;
  onClose: (reason: string) => void;
  sendCmd(c: Cmd): void;
  buy(item: BuyItemId): void;
  setTeam(t: Team): void;
  /** Chamado a cada tick de simulação do cliente (64 Hz). */
  tick(): void;
  close(): void;
}

/** Modo offline: roda a partida autoritativa localmente, mesmo código do servidor. */
export class LocalConnection implements Connection {
  offline = true;
  rtt = 0;
  match: Match;
  meId: number;
  onSnapshot: (s: Snapshot) => void = () => {};
  onClose: (reason: string) => void = () => {};

  mode: ModeId;
  map: MapId;

  constructor(name: string, opts: { bots: number; difficulty: number; maxRounds?: number; team?: Team; mode: ModeId; map: MapId }) {
    this.mode = opts.mode; this.map = opts.map;
    this.match = new Match({ botsPerTeam: opts.bots, difficulty: opts.difficulty, maxRounds: opts.maxRounds, mode: opts.mode, map: opts.map });
    const me = this.match.addPlayer(name, false, opts.team);
    this.meId = me.id;
    this.match.start();
  }
  sendCmd(c: Cmd) { this.match.queueCmd(this.meId, c); }
  buy(item: BuyItemId) { this.match.buy(this.meId, item); }
  setTeam(t: Team) { this.match.setTeam(this.meId, t); }
  tick() {
    this.match.tick();
    this.onSnapshot(this.match.snapshotFor(this.meId));
  }
  close() {}
}

export type RoomInfo = PublicRoomInfo;

export function defaultServerUrl() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${location.host}/ws`;
}

export function normalizeSquadCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
}

export function squadInviteUrl(code: string): string {
  const u = new URL(location.href);
  u.search = '';
  u.hash = '';
  u.searchParams.set('squad', normalizeSquadCode(code));
  return u.toString();
}

export function listRooms(url: string): Promise<RoomInfo[]> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const to = setTimeout(() => { ws.close(); reject(new Error('Tempo esgotado')); }, 4000);
    ws.onopen = () => ws.send(JSON.stringify({ t: 'list' } satisfies ClientMsg));
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data) as ServerMsg;
      if (m.t === 'rooms') { clearTimeout(to); resolve(m.rooms); ws.close(); }
    };
    ws.onerror = () => { clearTimeout(to); reject(new Error('Falha ao conectar no servidor')); };
  });
}

interface WsMeta { code?: string; room?: string; mode: ModeId; map: MapId }

/** Conexão online: envia comandos em lote, recebe snapshots autoritativos. */
export class WsConnection implements Connection {
  offline = false;
  mode: ModeId = 'competitive';
  map: MapId = 'sahel';
  rtt = 0;
  roomCode?: string;
  roomName?: string;
  onClose: (reason: string) => void = () => {};
  private _onSnapshot: ((s: Snapshot) => void) | null = null;
  private pendingSnap: Snapshot | null = null;
  private ws: WebSocket;
  private out: Cmd[] = [];
  private tickN = 0;
  private pingTimer: number;
  private closed = false;

  get onSnapshot(): (s: Snapshot) => void {
    return this._onSnapshot ?? (() => {});
  }

  set onSnapshot(fn: (s: Snapshot) => void) {
    this._onSnapshot = fn;
    if (this.pendingSnap) {
      const s = this.pendingSnap;
      this.pendingSnap = null;
      fn(s);
    }
  }

  private constructor(ws: WebSocket, meta: WsMeta) {
    this.ws = ws;
    this.roomCode = meta.code;
    this.roomName = meta.room;
    this.mode = meta.mode;
    this.map = meta.map;
    ws.onmessage = (ev) => this.handle(JSON.parse(ev.data) as ServerMsg);
    ws.onclose = () => { if (!this.closed) this.onClose('Conexão encerrada pelo servidor'); this.closed = true; };
    ws.onerror = () => { if (!this.closed) this.onClose('Erro de conexão com o servidor'); this.closed = true; };
    this.pingTimer = window.setInterval(() => this.send({ t: 'ping', ts: performance.now(), rtt: Math.round(this.rtt) }), 2000);
  }

  /** Reaproveita um WebSocket já aberto vindo do lobby de squad. */
  static fromSocket(ws: WebSocket, meta: WsMeta): WsConnection {
    return new WsConnection(ws, meta);
  }

  static connect(url: string, room: string, name: string, bots: number, diff: number, mode: ModeId, map: MapId, rounds?: number): Promise<WsConnection> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      const to = setTimeout(() => { ws.close(); reject(new Error('Tempo esgotado ao conectar')); }, 6000);
      ws.onopen = () => ws.send(JSON.stringify({ t: 'join', room, name, bots, diff, mode, map, rounds } satisfies ClientMsg));
      ws.onerror = () => { clearTimeout(to); reject(new Error('Não foi possível conectar em ' + url)); };
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data) as ServerMsg;
        if (m.t === 'welcome') { clearTimeout(to); resolve(new WsConnection(ws, { code: m.code, room: m.room, mode: m.mode, map: m.map })); }
        else if (m.t === 'error') { clearTimeout(to); reject(new Error(m.msg)); ws.close(); }
      };
    });
  }

  private handle(m: ServerMsg) {
    if (m.t === 'snap') {
      if (this._onSnapshot) this._onSnapshot(m.s);
      else this.pendingSnap = m.s;
    } else if (m.t === 'pong') {
      this.rtt = this.rtt ? this.rtt * 0.7 + (performance.now() - m.ts) * 0.3 : performance.now() - m.ts;
    } else if (m.t === 'error' || m.t === 'kicked') {
      this.onClose(m.t === 'error' ? m.msg : m.reason);
    }
  }

  private send(m: ClientMsg) { if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }
  sendCmd(c: Cmd) { this.out.push(c); }
  buy(item: BuyItemId) { this.send({ t: 'buy', item }); }
  setTeam(t: Team) { this.send({ t: 'team', team: t }); }
  tick() {
    this.tickN++;
    if (this.out.length && (this.tickN % 2 === 0 || this.out.length > 3)) {
      this.send({ t: 'cmd', c: this.out });
      this.out = [];
    }
  }
  close() { this.closed = true; clearInterval(this.pingTimer); try { this.ws.close(); } catch { /* */ } }
}

export type SquadJoinResult =
  | { mode: 'lobby'; session: SquadSession }
  | { mode: 'playing'; conn: WsConnection };

/** Sessão de lobby de squad (mantém o mesmo WebSocket ao iniciar a partida). */
export class SquadSession {
  state: SquadState;
  onUpdate: (s: SquadState) => void = () => {};
  onChat: (m: { from: string; team?: SquadTeam; text: string }) => void = () => {};
  onError: (msg: string) => void = () => {};
  onStart: (conn: WsConnection) => void = () => {};
  onClose: (reason: string) => void = () => {};
  private ws: WebSocket;
  private handedOff = false;
  private closed = false;

  private constructor(ws: WebSocket, initial: SquadState) {
    this.ws = ws;
    this.state = initial;
    ws.onmessage = (ev) => this.handle(JSON.parse(ev.data) as ServerMsg);
    ws.onclose = () => {
      if (!this.handedOff && !this.closed) this.onClose('Conexão com o squad encerrada.');
      this.closed = true;
    };
    ws.onerror = () => {
      if (!this.handedOff && !this.closed) this.onClose('Erro de conexão com o servidor.');
      this.closed = true;
    };
  }

  static create(url: string, name: string, cfg?: Partial<SquadConfig>): Promise<SquadSession> {
    return new Promise((resolve, reject) => {
      let ws: WebSocket;
      try { ws = new WebSocket(url); } catch { reject(new Error('Endereço do servidor inválido.')); return; }
      const to = setTimeout(() => { ws.close(); reject(new Error('Tempo esgotado ao conectar no servidor.')); }, 6000);
      ws.onopen = () => ws.send(JSON.stringify({ t: 'create_squad', name, cfg } satisfies ClientMsg));
      ws.onerror = () => { clearTimeout(to); reject(new Error('Não foi possível conectar em ' + url)); };
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data) as ServerMsg;
        if (m.t === 'squad') { clearTimeout(to); resolve(new SquadSession(ws, m.s)); }
        else if (m.t === 'error') { clearTimeout(to); reject(new Error(m.msg)); ws.close(); }
      };
    });
  }

  static join(url: string, code: string, name: string): Promise<SquadJoinResult> {
    const clean = normalizeSquadCode(code);
    if (!clean) return Promise.reject(new Error('Digite o código do squad.'));
    return new Promise((resolve, reject) => {
      let ws: WebSocket;
      try { ws = new WebSocket(url); } catch { reject(new Error('Endereço do servidor inválido.')); return; }
      const to = setTimeout(() => { ws.close(); reject(new Error('Tempo esgotado ao conectar no servidor.')); }, 6000);
      ws.onopen = () => ws.send(JSON.stringify({ t: 'join_squad', code: clean, name } satisfies ClientMsg));
      ws.onerror = () => { clearTimeout(to); reject(new Error('Não foi possível conectar em ' + url)); };
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data) as ServerMsg;
        if (m.t === 'squad') {
          clearTimeout(to);
          resolve({ mode: 'lobby', session: new SquadSession(ws, m.s) });
        } else if (m.t === 'started') {
          clearTimeout(to);
          resolve({ mode: 'playing', conn: WsConnection.fromSocket(ws, { code: m.code, room: m.room, mode: m.mode, map: m.map }) });
        } else if (m.t === 'error') {
          clearTimeout(to);
          reject(new Error(m.msg));
          ws.close();
        }
      };
    });
  }

  private handle(m: ServerMsg) {
    if (m.t === 'squad') {
      this.state = m.s;
      this.onUpdate(m.s);
    } else if (m.t === 'chat') {
      this.onChat({ from: m.from, team: m.team, text: m.text });
    } else if (m.t === 'started') {
      this.handedOff = true;
      const conn = WsConnection.fromSocket(this.ws, { code: m.code, room: m.room, mode: m.mode, map: m.map });
      this.onStart(conn);
    } else if (m.t === 'kicked') {
      this.closed = true;
      this.onClose(m.reason);
      try { this.ws.close(); } catch { /* */ }
    } else if (m.t === 'error') {
      this.onError(m.msg);
    }
  }

  private send(m: ClientMsg) {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  setTeam(team: SquadTeam) { this.send({ t: 'squad_team', team }); }
  setReady(ready: boolean) { this.send({ t: 'squad_ready', ready }); }
  updateConfig(cfg: Partial<SquadConfig>) { this.send({ t: 'squad_cfg', cfg }); }
  startMatch() { this.send({ t: 'squad_start' }); }
  kick(id: number) { this.send({ t: 'squad_kick', id }); }
  sendChat(text: string) { if (text.trim()) this.send({ t: 'chat', text: text.trim() }); }
  leave() {
    this.closed = true;
    try { this.ws.close(); } catch { /* */ }
  }
}
