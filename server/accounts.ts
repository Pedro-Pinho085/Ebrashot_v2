// Contas, ranking e estatísticas persistentes.
// Armazenamento: Postgres quando DATABASE_URL existe; senão um arquivo JSON em DATA_DIR (padrão ./data).
// Atenção: no Render gratuito o disco é apagado a cada deploy/reinício; use um Postgres externo para guardar de verdade.
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname, join } from 'node:path';
import type { Team } from '../src/shared/constants';
import type { ModeId } from '../src/shared/modes';
import type { MatchStat } from '../src/shared/protocol';
import { matchPoints } from '../src/shared/skins';
import {
  type Inventory, emptyInventory, invAddKills, invApplySticker, invBuy, invEquip, invScrape, invSell, invTradeUp, isEquipSlot,
  invGrant, loadoutSpecs, migrateOldSkins, sanitizeInventory,
} from '../src/shared/items';
import { PLACEMENT, RANKED_MODES, START_RATING, tierOf } from '../src/shared/ranks';
import { type MatchInfo, type Progress, applyMatch, eventBuy, progressSummary, rollProgress, sanitizeProgress } from '../src/shared/progress';

export interface MatchRecord { at: number; mode: ModeId; map: string; result: 'V' | 'D' | 'E'; k: number; d: number; delta: number; pts: number }

export interface Account {
  name: string;
  key: string;
  salt: string;
  hash: string;
  /** sha256 dos tokens de sessão ativos (no máximo 5) */
  tokens: string[];
  created: number;
  rating: number;
  peak: number;
  matches: number; wins: number; losses: number; draws: number;
  kills: number; deaths: number; assists: number; hs: number; mvps: number; dmg: number; rounds: number;
  points: number;
  /** inventário de cosméticos (itens com desgaste/semente/contador) e o que está equipado */
  inv: Inventory;
  /** nível/XP, medalhas e evento da temporada */
  prog: Progress;
  /** partidas ranqueadas jogadas (patente só depois da colocação) */
  rankedPlayed: number;
  /** formato antigo (antes do inventário): migrado ao carregar */
  owned?: string[];
  equip?: Partial<Record<string, string>>;
  /** quando abandonou partidas ranqueadas (últimas 24 h) */
  abandons: number[];
  cooldownUntil: number;
  /** pontos de partidas offline creditados hoje (limite diário) */
  offlineDay: string; offlineToday: number;
  history: MatchRecord[];
}

// ------------------------------------------------------------------ armazenamento
interface Store {
  load(): Promise<Account[]>;
  save(a: Account): void;
  flush(): Promise<void>;
}

class JsonStore implements Store {
  private file: string;
  private all = new Map<string, Account>();
  private timer: NodeJS.Timeout | null = null;
  constructor(dir: string) {
    this.file = join(dir, 'accounts.json');
    // sem permissão de escrita o servidor sobe mesmo assim (contas só em memória) e avisa no log
    try { if (!existsSync(dir)) mkdirSync(dir, { recursive: true }); }
    catch (e) { console.error(`[contas] não deu para criar ${dir}: ${(e as Error).message} (contas não serão salvas)`); }
  }
  async load() {
    if (!existsSync(this.file)) return [];
    let list: Account[];
    try { list = JSON.parse(readFileSync(this.file, 'utf8')) as Account[]; }
    catch (e) {
      // arquivo corrompido: não sobrescreve (guarda uma cópia) e começa vazio
      console.error('[contas] accounts.json ilegível, salvo como .bad:', (e as Error).message);
      renameSync(this.file, this.file + '.bad.' + Date.now());
      return [];
    }
    for (const a of list) this.all.set(a.key, a);
    return list;
  }
  save(a: Account) {
    this.all.set(a.key, a);
    if (!this.timer) this.timer = setTimeout(() => { this.timer = null; this.writeNow(); }, 1500);
  }
  private writeNow() {
    // erro de disco não pode derrubar o servidor (isto roda num timer): registra e tenta de novo depois
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      const tmp = this.file + '.tmp';
      writeFileSync(tmp, JSON.stringify([...this.all.values()]));
      renameSync(tmp, this.file); // troca atômica: um crash no meio não corrompe o arquivo
    } catch (e) {
      console.error('[contas] falha ao gravar', (e as Error).message);
      if (!this.timer) this.timer = setTimeout(() => { this.timer = null; this.writeNow(); }, 10_000);
    }
  }
  async flush() { if (this.timer) { clearTimeout(this.timer); this.timer = null; } this.writeNow(); }
}

interface PgLike { query(sql: string, params?: unknown[]): Promise<{ rows: { data: Account }[] }> }

export class PgStore implements Store {
  private pending = new Map<string, Account>();
  private timer: NodeJS.Timeout | null = null;
  constructor(private pool: PgLike) {}
  async load() {
    await this.pool.query('CREATE TABLE IF NOT EXISTS ebrashot_accounts (key TEXT PRIMARY KEY, data JSONB NOT NULL)');
    const r = await this.pool.query('SELECT data FROM ebrashot_accounts');
    return r.rows.map((x) => (typeof x.data === 'string' ? JSON.parse(x.data) : x.data) as Account);
  }
  save(a: Account) {
    this.pending.set(a.key, a);
    if (!this.timer) this.timer = setTimeout(() => { this.timer = null; void this.flush(); }, 1000);
  }
  async flush() {
    const list = [...this.pending.values()];
    this.pending.clear();
    for (const a of list) {
      try {
        await this.pool.query(
          'INSERT INTO ebrashot_accounts (key, data) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data',
          [a.key, JSON.stringify(a)],
        );
      } catch (e) { console.error('[contas] falha ao salvar', a.name, (e as Error).message); this.pending.set(a.key, a); }
    }
  }
}

// ------------------------------------------------------------------ contas
const accounts = new Map<string, Account>();
const byToken = new Map<string, Account>();
let store: Store | null = null;
let backend = 'memória';

export async function initAccounts(opts: { pool?: PgLike; dir?: string } = {}) {
  accounts.clear(); byToken.clear();
  if (opts.pool) { store = new PgStore(opts.pool); backend = 'postgres'; }
  else if (process.env.DATABASE_URL) {
    const pg = await import('pg');
    const pool = new pg.default.Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.PGSSL === 'off' ? false : { rejectUnauthorized: false }, max: 3 });
    store = new PgStore(pool as unknown as PgLike); backend = 'postgres';
  } else {
    store = new JsonStore(opts.dir ?? process.env.DATA_DIR ?? join(process.cwd(), 'data')); backend = 'arquivo JSON';
  }
  for (const a of await store.load()) {
    // contas de antes do inventário: cada skin comprada vira um item (desgaste mínimo), equipadas continuam equipadas
    if (!a.inv) { a.inv = migrateOldSkins(a.owned ?? [], a.equip ?? {}, Math.random); delete a.owned; delete a.equip; store.save(a); }
    else a.inv = sanitizeInventory(a.inv);
    a.prog = sanitizeProgress(a.prog);
    // contas de antes da colocação: quem já saiu do rating inicial é considerado colocado
    if (typeof a.rankedPlayed !== 'number') a.rankedPlayed = a.rating !== START_RATING ? PLACEMENT : 0;
    accounts.set(a.key, a);
    for (const t of a.tokens) byToken.set(t, a);
  }
  console.log(`[contas] ${accounts.size} contas carregadas (${backend})`);
}

export const flushAccounts = () => store?.flush();
const persist = (a: Account) => store?.save(a);

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const nameKey = (n: string) => n.trim().toLowerCase();
const NAME_RE = /^[\p{L}\p{N}_ .-]{3,16}$/u;

/** scrypt assíncrono: roda no pool de threads e não trava o loop das partidas (~50 ms por hash). */
function hashPassword(pw: string, salt: string): Promise<string> {
  return new Promise((res, rej) => scrypt(pw, salt, 32, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? rej(e) : res(k.toString('hex')))));
}

function newToken(a: Account) {
  const t = randomBytes(24).toString('base64url');
  const h = sha(t);
  a.tokens.push(h);
  while (a.tokens.length > 5) byToken.delete(a.tokens.shift()!);
  byToken.set(h, a);
  return t;
}

export const accountNameTaken = (n: string) => accounts.has(nameKey(n));

export function accountByToken(token: unknown): Account | null {
  if (typeof token !== 'string' || token.length < 10 || token.length > 100) return null;
  return byToken.get(sha(token)) ?? null;
}

export async function register(name: unknown, password: unknown): Promise<{ token: string; a: Account } | string> {
  if (typeof name !== 'string' || !NAME_RE.test(name.trim())) return 'Nome: 3 a 16 letras, números, espaço, ponto, _ ou -';
  if (typeof password !== 'string' || password.length < 6 || password.length > 100) return 'Senha: pelo menos 6 caracteres';
  const key = nameKey(name);
  if (accounts.has(key)) return 'Esse nome já tem conta';
  if (accounts.size >= 50_000) return 'Cadastro fechado';
  const salt = randomBytes(16).toString('hex');
  const hash = await hashPassword(password, salt);
  if (accounts.has(key)) return 'Esse nome já tem conta'; // outro cadastro terminou enquanto calculava o hash
  const a: Account = {
    name: name.trim(), key, salt, hash, tokens: [], created: Date.now(),
    rating: START_RATING, peak: START_RATING, matches: 0, wins: 0, losses: 0, draws: 0,
    kills: 0, deaths: 0, assists: 0, hs: 0, mvps: 0, dmg: 0, rounds: 0,
    points: 150, inv: emptyInventory(), prog: sanitizeProgress(null), rankedPlayed: 0, abandons: [], cooldownUntil: 0, offlineDay: '', offlineToday: 0, history: [],
  };
  accounts.set(key, a);
  const token = newToken(a);
  persist(a);
  return { token, a };
}

export async function login(name: unknown, password: unknown): Promise<{ token: string; a: Account } | string> {
  const a = typeof name === 'string' ? accounts.get(nameKey(name)) : undefined;
  // compara mesmo sem conta, para não revelar pelo tempo de resposta quais nomes existem
  const h = await hashPassword(typeof password === 'string' ? password.slice(0, 100) : '', a?.salt ?? 'x');
  if (!a || !timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(a.hash, 'hex'))) return 'Nome ou senha incorretos';
  const token = newToken(a);
  persist(a);
  return { token, a };
}

export function logout(a: Account, token: string) {
  const h = sha(token);
  a.tokens = a.tokens.filter((t) => t !== h);
  byToken.delete(h);
  persist(a);
}

/** Dados que só o dono vê. */
export function privateProfile(a: Account) {
  rollProgress(a.prog); // semana nova: missões novas mesmo sem jogar
  return { ...publicProfile(a), points: a.points, inv: a.inv, prog: a.prog, cooldown: Math.max(0, Math.ceil((a.cooldownUntil - Date.now()) / 1000)) };
}

export function publicProfile(a: Account) {
  return {
    name: a.name, rating: Math.round(a.rating), peak: Math.round(a.peak), tier: tierOf(a.rating, a.rankedPlayed), level: a.prog.level, medals: a.prog.medals,
    matches: a.matches, wins: a.wins, losses: a.losses, draws: a.draws,
    kills: a.kills, deaths: a.deaths, assists: a.assists, hs: a.kills ? Math.round((a.hs / a.kills) * 100) : 0, mvps: a.mvps,
    adr: a.rounds ? Math.round(a.dmg / a.rounds) : 0, created: a.created, history: a.history,
  };
}

export function leaderboard(n = 50) {
  return [...accounts.values()]
    .filter((a) => a.matches > 0)
    .sort((x, y) => y.rating - x.rating || y.wins - x.wins)
    .slice(0, n)
    .map((a, i) => ({ pos: i + 1, name: a.name, rating: Math.round(a.rating), tier: tierOf(a.rating, a.rankedPlayed), level: a.prog.level, matches: a.matches, wins: a.wins, kd: a.deaths ? +(a.kills / a.deaths).toFixed(2) : a.kills }));
}

/** Partida contra bots declarada pelo navegador: só os números, com limites. */
function offlineInfo(b: Record<string, unknown>): MatchInfo | null {
  const st = b.stat as Record<string, unknown> | undefined;
  if (!st || typeof st !== 'object' || typeof b.mode !== 'string') return null;
  const n = (v: unknown, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(hi, Math.floor(v))) : 0);
  const kw: Record<string, number> = {};
  if (st.kw && typeof st.kw === 'object') for (const [w, x] of Object.entries(st.kw as Record<string, unknown>).slice(0, 40)) kw[w] = n(x, 80);
  return {
    mode: b.mode as MatchInfo['mode'], won: b.won === true, draw: b.draw === true, rounds: n(b.rounds, 40) || 1, offline: true,
    stat: { id: 0, n: '', tm: 'T', bot: false, k: n(st.k, 80), d: n(st.d, 80), a: n(st.a, 80), adr: n(st.adr, 300), hs: n(st.hs, 100), mvp: n(st.mvp, 30), ud: n(st.ud, 2000), ef: n(st.ef, 60), fk: n(st.fk, 30), pts: 0, kw },
  };
}

// ------------------------------------------------------------------ partidas
export interface Participant { account: Account; team: Team; stat: MatchStat | undefined }

/**
 * Fecha uma partida online: estatísticas e pontos para todos com conta;
 * rating só nos modos ranqueados e quando há humanos com conta nos dois times (contra bots não vale).
 */
export function recordMatch(mode: ModeId, map: string, win: Team | 'draw', parts: Participant[], rounds: number, ffaPodium?: Map<string, number>) {
  // Curso de armas é tutorial: alvos parados não contam estatística, pontos nem XP
  if (mode === 'course') return new Map<string, { delta: number; pts: number; rating: number; tier: string; ranked: boolean; prog: string[]; level: number }>();
  const ranked = RANKED_MODES.includes(mode) && parts.some((p) => p.team === 'T') && parts.some((p) => p.team === 'CT');
  const avg = (t: Team) => { const l = parts.filter((p) => p.team === t); return l.reduce((s, p) => s + p.account.rating, 0) / Math.max(1, l.length); };
  const rT = avg('T'), rCT = avg('CT');
  const out = new Map<string, { delta: number; pts: number; rating: number; tier: string; ranked: boolean; prog: string[]; level: number }>();
  for (const p of parts) {
    const a = p.account, st = p.stat;
    const podium = ffaPodium?.get(a.key) ?? 0;
    // modos sem time (mata-mata, corrida): vence quem fica em 1º
    const won = ffaPodium ? podium === 1 : win === p.team, draw = !ffaPodium && win === 'draw';
    let delta = 0;
    if (ranked) {
      const mine = p.team === 'T' ? rT : rCT, other = p.team === 'T' ? rCT : rT;
      const exp = 1 / (1 + Math.pow(10, (other - mine) / 400));
      const k = a.matches < 10 ? 48 : 32; // as primeiras partidas mexem mais (calibração)
      delta = Math.round(k * ((won ? 1 : draw ? 0.5 : 0) - exp));
      a.rating = Math.max(100, a.rating + delta);
      a.peak = Math.max(a.peak, a.rating);
      a.rankedPlayed++;
    }
    const pts = matchPoints({ won, draw, kills: st?.k ?? 0, assists: st?.a ?? 0, offline: false, podium });
    a.points += pts;
    a.matches++;
    if (won) a.wins++; else if (draw) a.draws++; else a.losses++;
    if (st?.kw) invAddKills(a.inv, st.kw);
    let prog: string[] = [];
    if (st) {
      const r = applyMatch(a.prog, { mode, won, draw, stat: st, rounds, offline: false });
      a.points += r.reward;
      prog = progressSummary(r, a.prog);
    }
    if (st) {
      a.kills += st.k; a.deaths += st.d; a.assists += st.a; a.mvps += st.mvp;
      a.hs += Math.round((st.k * st.hs) / 100); // MatchStat traz % de headshot
      a.dmg += st.adr * Math.max(1, rounds); a.rounds += Math.max(1, rounds);
    }
    a.history.unshift({ at: Date.now(), mode, map, result: won ? 'V' : draw ? 'E' : 'D', k: st?.k ?? 0, d: st?.d ?? 0, delta, pts });
    a.history = a.history.slice(0, 10);
    persist(a);
    out.set(a.key, { delta, pts, rating: Math.round(a.rating), tier: tierOf(a.rating, a.rankedPlayed), ranked, prog, level: a.prog.level });
  }
  return out;
}

/** Saiu de uma partida ranqueada em andamento: perde rating e fica um tempo sem poder entrar em ranqueadas. */
export function penalizeAbandon(a: Account) {
  const now = Date.now();
  a.abandons = a.abandons.filter((t) => now - t < 24 * 3600_000);
  a.abandons.push(now);
  const n = a.abandons.length;
  const mins = Math.min(120, 5 * Math.pow(2, n - 1)); // 5, 10, 20, 40, 80, 120 min
  a.cooldownUntil = now + mins * 60_000;
  a.rating = Math.max(100, a.rating - 25);
  a.losses++; a.matches++;
  a.history.unshift({ at: now, mode: 'competitive', map: '-', result: 'D', k: 0, d: 0, delta: -25, pts: 0 });
  a.history = a.history.slice(0, 10);
  persist(a);
  return mins;
}

export function cooldownLeft(a: Account) { return Math.max(0, a.cooldownUntil - Date.now()); }

// ------------------------------------------------------------------ HTTP /api
const OFFLINE_DAILY_CAP = 300;
const hits = new Map<string, { n: number; t: number }>();
function limited(req: IncomingMessage, max: number) {
  if (hits.size > 5000) hits.clear(); // não deixa o mapa crescer sem limite
  const ip = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '?').split(',')[0].trim();
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || now - h.t > 60_000) { hits.set(ip, { n: 1, t: now }); return false; }
  return ++h.n > max;
}

function readBody(req: IncomingMessage): Promise<any> {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 8192) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch { resolve({}); } });
    req.on('error', () => resolve({}));
  });
}

function json(res: ServerResponse, code: number, body: unknown) {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

/** Atende /api/*. Retorna false se a rota não é da API. */
export async function handleApi(req: IncomingMessage, res: ServerResponse, path: string): Promise<boolean> {
  if (!path.startsWith('/api/')) return false;
  const bearer = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
  const me = accountByToken(bearer);
  const route = `${req.method} ${path}`;
  try {
    if (route === 'POST /api/register' || route === 'POST /api/login') {
      if (limited(req, 12)) return json(res, 429, { error: 'Muitas tentativas; espere um minuto' }), true;
      const b = await readBody(req);
      const r = await (route.endsWith('register') ? register(b.name, b.password) : login(b.name, b.password));
      if (typeof r === 'string') return json(res, 400, { error: r }), true;
      return json(res, 200, { token: r.token, profile: privateProfile(r.a) }), true;
    }
    if (route === 'GET /api/leaderboard') return json(res, 200, { top: leaderboard(50) }), true;
    if (req.method === 'GET' && path.startsWith('/api/profile/')) {
      const a = accounts.get(nameKey(decodeURIComponent(path.slice('/api/profile/'.length))));
      return a ? json(res, 200, publicProfile(a)) : json(res, 404, { error: 'Conta não encontrada' }), true;
    }
    if (!me) return json(res, 401, { error: 'Entre na sua conta' }), true;
    if (route === 'GET /api/me') return json(res, 200, privateProfile(me)), true;
    if (route === 'POST /api/logout') { logout(me, bearer); return json(res, 200, { ok: true }), true; }
    if (route === 'POST /api/event/buy') {
      const b = await readBody(req);
      const d = String(b.def ?? '');
      if (me.inv.items.length >= 300) return json(res, 400, { error: 'Inventário cheio (venda alguns itens)' }), true;
      const r = eventBuy(me.prog, d);
      if (typeof r === 'string') return json(res, 400, { error: r }), true;
      const it = invGrant(me.inv, d, Math.random);
      persist(me);
      return json(res, 200, { item: it, profile: privateProfile(me) }), true;
    }
    if (req.method === 'POST' && path.startsWith('/api/inv/')) {
      const b = await readBody(req);
      const op = path.slice('/api/inv/'.length);
      const ok = (extra: object = {}) => { persist(me); return json(res, 200, { ...extra, profile: privateProfile(me) }), true; };
      const fail = (e: string) => (json(res, 400, { error: e }), true);
      if (op === 'buy') {
        const r = invBuy(me.inv, me.points, String(b.def ?? ''), Math.random, b.counter === true);
        if (typeof r === 'string') return fail(r);
        me.points -= r.cost;
        return ok({ item: r.item });
      }
      if (op === 'sell') {
        const r = invSell(me.inv, String(b.uid ?? ''));
        if (typeof r === 'string') return fail(r);
        me.points += r;
        return ok({ gain: r });
      }
      if (op === 'equip') {
        if (!isEquipSlot(b.slot)) return fail('Lugar inválido');
        const e = invEquip(me.inv, b.slot, String(b.uid ?? ''));
        return e ? fail(e) : ok();
      }
      if (op === 'sticker') {
        const e = invApplySticker(me.inv, String(b.uid ?? ''), String(b.sticker ?? ''), Number(b.pos));
        return e ? fail(e) : ok();
      }
      if (op === 'scrape') {
        const e = invScrape(me.inv, String(b.uid ?? ''), Number(b.pos));
        return e ? fail(e) : ok();
      }
      if (op === 'tradeup') {
        const uids = Array.isArray(b.uids) ? b.uids.filter((x: unknown): x is string => typeof x === 'string').slice(0, 20) : [];
        const r = invTradeUp(me.inv, uids, Math.random);
        if (typeof r === 'string') return fail(r);
        return ok({ item: r });
      }
      return fail('Operação desconhecida');
    }
    if (route === 'POST /api/claim-offline') {
      // partidas contra bots rodam no navegador: o servidor não tem como conferir, então há um teto diário
      const b = await readBody(req);
      const day = new Date().toISOString().slice(0, 10);
      if (me.offlineDay !== day) { me.offlineDay = day; me.offlineToday = 0; }
      const want = Math.max(0, Math.min(300, Math.floor(Number(b.points) || 0)));
      const got = Math.min(want, OFFLINE_DAILY_CAP - me.offlineToday);
      me.offlineToday += got; me.points += got;
      // contadores contra bots: também não dá para conferir, então só enquanto ainda há pontos a ganhar no dia e com teto por arma
      if (got > 0 && b.kw && typeof b.kw === 'object') {
        const kw: Record<string, number> = {};
        for (const [w, n] of Object.entries(b.kw as Record<string, unknown>).slice(0, 40)) if (typeof n === 'number' && Number.isFinite(n)) kw[w] = Math.max(0, Math.min(60, Math.floor(n)));
        invAddKills(me.inv, kw);
      }
      // XP e missões contra bots (rende 70% e tem teto diário próprio, ver progress.ts)
      let prog: string[] = [];
      const info = offlineInfo(b);
      if (info) { const r = applyMatch(me.prog, info); me.points += r.reward; prog = progressSummary(r, me.prog); }
      persist(me);
      return json(res, 200, { got, left: OFFLINE_DAILY_CAP - me.offlineToday, prog, profile: privateProfile(me) }), true;
    }
    return json(res, 404, { error: 'Rota desconhecida' }), true;
  } catch (e) {
    console.error('[api]', e);
    return json(res, 500, { error: 'Erro interno' }), true;
  }
}
