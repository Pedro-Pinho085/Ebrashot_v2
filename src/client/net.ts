import type { Team } from '../shared/constants';
import type { V3 } from '../shared/math';
import type { MapId } from '../shared/maps';
import type { ModeId } from '../shared/modes';
import type { Cmd } from '../shared/player';
import type { ClientMsg, PublicRoomInfo, ServerMsg, Snapshot, SquadConfig, SquadState, SquadTeam, VoteKind } from '../shared/protocol';
import type { BuyItemId } from '../shared/weapons';
import { authToken } from './account';

export interface Prefs { dmRandom: boolean; skins: Record<string, string>; knife?: string; gloves?: string; music?: string; graffiti?: string }

export interface Connection {
  offline: boolean;
  /** só assiste (espectador online ou demo): sem jogador próprio, câmera livre */
  spectator?: boolean;
  /** controles de reprodução (só demos) */
  demo?: DemoControl;
  rtt: number;
  roomCode?: string;
  roomName?: string;
  mode: ModeId;
  map: MapId;
  onSnapshot: (s: Snapshot) => void;
  onClose: (reason: string) => void;
  /** Só online com conta: resultado da partida (pontos, rating, punição por abandono). */
  onAccount?: (m: Extract<ServerMsg, { t: 'account' }>) => void;
  /** Só online: avisa quando a conexão cai e quando volta. */
  onStatus?: (s: NetStatus) => void;
  sendCmd(c: Cmd): void;
  buy(item: BuyItemId): void;
  setTeam(t: Team): void;
  /** Retomada: escolhe a carta de equipamento. */
  chooseCard(i: number): void;
  /** Envia preferências (armas aleatórias no Mata-mata, skins). */
  setPrefs(p: Prefs): void;
  /** Chat da partida (team: só o time). */
  chat(text: string, team: boolean): void;
  /** Marca um ponto no mapa para os aliados. */
  mark(p: V3): void;
  /** grafite na parede em frente */
  spray(): void;
  /** Comando de rádio. */
  radio(i: number): void;
  /** Abre uma votação do time. */
  callVote(kind: VoteKind, target?: number): void;
  castVote(yes: boolean): void;
  noclip(): void;
  /** Chamado a cada tick de simulação do cliente (64 Hz). */
  tick(): void;
  close(): void;
}

export type RoomInfo = PublicRoomInfo;

export interface DemoControl {
  paused: boolean;
  speed: number;
  /** segundos já reproduzidos / duração total */
  time(): number;
  duration(): number;
  restart(): void;
}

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

interface WsMeta { code?: string; room?: string; mode: ModeId; map: MapId; token?: string }

/** Estado da conexão online, para o jogo avisar quando cair e quando voltar. */
export type NetStatus = 'reconnecting' | 'online';

/** Quanto tempo o cliente tenta voltar (o servidor guarda a vaga por 60 s). */
const RECONNECT_FOR_MS = 55_000;
const RECONNECT_DELAYS = [500, 1000, 2000, 3000, 5000];
const REJOIN_KEY = 'ebrashot.rejoin';

/** Dados para voltar à partida depois de recarregar a aba (sessionStorage é por aba). */
export interface RejoinInfo { url: string; code: string; token: string }

export function saveRejoin(info: RejoinInfo | null) {
  try {
    if (info) sessionStorage.setItem(REJOIN_KEY, JSON.stringify(info));
    else sessionStorage.removeItem(REJOIN_KEY);
  } catch { /* armazenamento indisponível: só perde a volta após recarregar */ }
}

export function loadRejoin(): RejoinInfo | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(REJOIN_KEY) ?? 'null');
    return v && typeof v.url === 'string' && typeof v.code === 'string' && typeof v.token === 'string' ? v : null;
  } catch { return null; }
}

/** Abre um WebSocket e pede para voltar à vaga do token. Rejeita se a vaga não existe mais. */
function openRejoin(url: string, code: string, token: string, timeoutMs = 6000): Promise<{ ws: WebSocket; started: Extract<ServerMsg, { t: 'started' }> }> {
  return new Promise((resolve, reject) => {
    let ws: WebSocket;
    try { ws = new WebSocket(url); } catch { reject(new Error('Endereço do servidor inválido.')); return; }
    let done = false;
    const fail = (err: Error, gone = false) => {
      if (done) return;
      done = true; clearTimeout(to);
      try { ws.close(); } catch { /* */ }
      reject(Object.assign(err, { gone }));
    };
    const to = setTimeout(() => fail(new Error('Tempo esgotado ao reconectar')), timeoutMs);
    ws.onopen = () => ws.send(JSON.stringify({ t: 'join_squad', code, name: '', token, rejoin: true } satisfies ClientMsg));
    ws.onerror = () => fail(new Error('Sem conexão com o servidor'));
    ws.onclose = () => fail(new Error('Sem conexão com o servidor'));
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data) as ServerMsg;
      if (m.t === 'started') { done = true; clearTimeout(to); resolve({ ws, started: m }); }
      else if (m.t === 'error') fail(new Error(m.msg), true);
    };
  });
}

/** Conexão online: envia comandos em lote, recebe snapshots autoritativos. Reconecta sozinha se a rede cair. */
export class WsConnection implements Connection {
  offline = false;
  onAccount?: Connection['onAccount'];
  mode: ModeId = 'competitive';
  map: MapId = 'sahel';
  rtt = 0;
  roomCode?: string;
  roomName?: string;
  onClose: (reason: string) => void = () => {};
  onStatus: (s: NetStatus) => void = () => {};
  private _onSnapshot: ((s: Snapshot) => void) | null = null;
  private pendingSnap: Snapshot | null = null;
  private ws: WebSocket;
  private readonly url: string;
  private token?: string;
  private out: Cmd[] = [];
  private tickN = 0;
  private pingTimer: number;
  private closed = false;
  private reconnecting = false;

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
    this.url = ws.url;
    this.roomCode = meta.code;
    this.roomName = meta.room;
    this.mode = meta.mode;
    this.map = meta.map;
    this.token = meta.token;
    this.attach(ws);
    this.pingTimer = window.setInterval(() => this.send({ t: 'ping', ts: performance.now() }), 2000);
    this.remember();
  }

  /** Dados para voltar a esta partida (null se a sala não aceita reconexão). */
  rejoinInfo(): RejoinInfo | null {
    return this.roomCode && this.token ? { url: this.url, code: this.roomCode, token: this.token } : null;
  }

  private remember() { saveRejoin(this.closed ? null : this.rejoinInfo()); }

  private attach(ws: WebSocket) {
    this.ws = ws;
    ws.onmessage = (ev) => this.handle(JSON.parse(ev.data) as ServerMsg);
    ws.onclose = (ev) => this.lost(ev.code === 4000 ? 'Sua partida foi aberta em outra aba ou aparelho.' : 'Conexão encerrada pelo servidor');
    ws.onerror = () => this.lost('Erro de conexão com o servidor');
  }

  /** A conexão caiu: tenta voltar para a mesma vaga antes de desistir. */
  private lost(reason: string) {
    if (this.closed || this.reconnecting) return;
    const info = this.rejoinInfo();
    if (!info || reason.includes('outra aba')) { this.finish(reason); return; }
    this.reconnecting = true;
    this.out = [];
    this.onStatus('reconnecting');
    const deadline = performance.now() + RECONNECT_FOR_MS;
    const attempt = async (n: number) => {
      if (this.closed) return;
      try {
        const { ws, started } = await openRejoin(info.url, info.code, info.token);
        if (this.closed) { ws.close(); return; }
        this.token = started.token;
        this.reconnecting = false;
        this.out = [];
        this.attach(ws);
        this.remember();
        if (this.prefs) this.setPrefs(this.prefs); // o servidor esquece as preferências de quem caiu? reenviamos por garantia
        this.onStatus('online');
      } catch (err) {
        const gone = (err as { gone?: boolean }).gone;
        if (gone || performance.now() > deadline) { this.finish(gone ? (err as Error).message : 'Não foi possível reconectar ao servidor.'); return; }
        setTimeout(() => void attempt(n + 1), RECONNECT_DELAYS[Math.min(n, RECONNECT_DELAYS.length - 1)]);
      }
    };
    void attempt(0);
  }

  private finish(reason: string) {
    if (this.closed) return;
    this.closed = true;
    this.reconnecting = false;
    clearInterval(this.pingTimer);
    saveRejoin(null);
    this.onClose(reason);
  }

  /** Reaproveita um WebSocket já aberto vindo do lobby de squad. */
  static fromSocket(ws: WebSocket, meta: WsMeta): WsConnection {
    return new WsConnection(ws, meta);
  }

  /** Volta para uma partida em andamento (ex.: depois de recarregar a aba). */
  static async rejoin(info: RejoinInfo): Promise<WsConnection> {
    const { ws, started: m } = await openRejoin(info.url, info.code, info.token);
    return new WsConnection(ws, { code: m.code, room: m.room, mode: m.mode, map: m.map, token: m.token });
  }

  /** Assiste uma partida em andamento (o servidor manda com atraso). */
  static spectate(url: string, code: string): Promise<WsConnection> {
    return new Promise((resolve, reject) => {
      let ws: WebSocket;
      try { ws = new WebSocket(url); } catch { reject(new Error('Endereço do servidor inválido.')); return; }
      const to = setTimeout(() => { ws.close(); reject(new Error('Tempo esgotado ao conectar')); }, 6000);
      ws.onopen = () => ws.send(JSON.stringify({ t: 'spectate', code } satisfies ClientMsg));
      ws.onerror = () => { clearTimeout(to); reject(new Error('Não foi possível conectar em ' + url)); };
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data) as ServerMsg;
        if (m.t === 'spectating') {
          clearTimeout(to);
          const c = new WsConnection(ws, { code: m.code, room: m.room, mode: m.mode, map: m.map });
          c.spectator = true;
          c.spectateDelay = m.delay;
          resolve(c);
        } else if (m.t === 'error') { clearTimeout(to); reject(new Error(m.msg)); ws.close(); }
      };
    });
  }

  spectator = false;
  spectateDelay = 0;

  static connect(url: string, room: string, name: string, bots: number, diff: number, mode: ModeId, map: MapId, rounds?: number): Promise<WsConnection> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      const to = setTimeout(() => { ws.close(); reject(new Error('Tempo esgotado ao conectar')); }, 6000);
      ws.onopen = () => ws.send(JSON.stringify({ t: 'join', room, name, bots, diff, mode, map, rounds, auth: authToken() } satisfies ClientMsg));
      ws.onerror = () => { clearTimeout(to); reject(new Error('Não foi possível conectar em ' + url)); };
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data) as ServerMsg;
        if (m.t === 'welcome') { clearTimeout(to); resolve(new WsConnection(ws, { code: m.code, room: m.room, mode: m.mode, map: m.map, token: m.token })); }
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
    } else if (m.t === 'account') {
      this.onAccount?.(m);
    } else if (m.t === 'error' || m.t === 'kicked') {
      this.finish(m.t === 'error' ? m.msg : m.reason);
      try { this.ws.close(); } catch { /* */ }
    }
  }

  private send(m: ClientMsg) { if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }
  sendCmd(c: Cmd) { if (!this.reconnecting && !this.spectator) this.out.push(c); }
  buy(item: BuyItemId) { this.send({ t: 'buy', item }); }
  setTeam(t: Team) { this.send({ t: 'team', team: t }); }
  chooseCard(i: number) { this.send({ t: 'card', i }); }
  private prefs: Prefs | null = null;
  setPrefs(p: Prefs) { this.prefs = p; this.send({ t: 'pref', dmRandom: p.dmRandom, skins: p.skins, knife: p.knife, gloves: p.gloves, music: p.music, graffiti: p.graffiti }); }
  chat(text: string, team: boolean) { this.send({ t: 'chat', text, team }); }
  mark(p: V3) { this.send({ t: 'mark', x: p.x, y: p.y, z: p.z }); }
  spray() { this.send({ t: 'spray' }); }
  radio(i: number) { this.send({ t: 'radio', i }); }
  callVote(kind: VoteKind, target?: number) { this.send({ t: 'vote', kind, target }); }
  castVote(yes: boolean) { this.send({ t: 'voteCast', yes }); }
  noclip() { this.send({ t: 'noclip' }); }
  tick() {
    this.tickN++;
    if (this.out.length && (this.tickN % 2 === 0 || this.out.length > 3)) {
      this.send({ t: 'cmd', c: this.out });
      this.out = [];
    }
  }
  close() {
    this.closed = true;
    this.reconnecting = false;
    clearInterval(this.pingTimer);
    saveRejoin(null);
    try { this.ws.close(); } catch { /* */ }
  }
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
      ws.onopen = () => ws.send(JSON.stringify({ t: 'create_squad', name, cfg, auth: authToken() } satisfies ClientMsg));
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
      ws.onopen = () => ws.send(JSON.stringify({ t: 'join_squad', code: clean, name, auth: authToken() } satisfies ClientMsg));
      ws.onerror = () => { clearTimeout(to); reject(new Error('Não foi possível conectar em ' + url)); };
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data) as ServerMsg;
        if (m.t === 'squad') {
          clearTimeout(to);
          resolve({ mode: 'lobby', session: new SquadSession(ws, m.s) });
        } else if (m.t === 'started') {
          clearTimeout(to);
          resolve({ mode: 'playing', conn: WsConnection.fromSocket(ws, { code: m.code, room: m.room, mode: m.mode, map: m.map, token: m.token }) });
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
      const conn = WsConnection.fromSocket(this.ws, { code: m.code, room: m.room, mode: m.mode, map: m.map, token: m.token });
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
  vetoBan(map: MapId) { this.send({ t: 'veto_ban', map }); }
  vetoSide(side: Team) { this.send({ t: 'veto_side', side }); }
  sendChat(text: string) { if (text.trim()) this.send({ t: 'chat', text: text.trim() }); }
  leave() {
    this.closed = true;
    try { this.ws.close(); } catch { /* */ }
  }
}
