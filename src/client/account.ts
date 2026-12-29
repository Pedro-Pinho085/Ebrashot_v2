// Conta do jogador no servidor: login, perfil, ranking e carteira de skins.
// O token fica no localStorage junto com o endereço do servidor que o emitiu.
import type { Inventory } from '../shared/items';
import type { MatchInfo, Medal, Progress } from '../shared/progress';

// mesmo padrão de net.ts (sem importar de lá para não criar ciclo de módulos)
const defaultServerUrl = () => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;

export interface MatchRow { at: number; mode: string; map: string; result: 'V' | 'D' | 'E'; k: number; d: number; delta: number; pts: number }
export interface PublicProfile {
  name: string; rating: number; peak: number; tier: string;
  matches: number; wins: number; losses: number; draws: number;
  kills: number; deaths: number; assists: number; hs: number; mvps: number; adr: number;
  created: number; history: MatchRow[]; level?: number; medals?: Medal[];
}
export interface Profile extends PublicProfile { points: number; inv: Inventory; prog?: Progress; cooldown: number }
export interface LbRow { pos: number; name: string; rating: number; tier: string; level?: number; matches: number; wins: number; kd: number }

const KEY = 'ebrashot.account.v1';
interface Saved { base: string; token: string; profile: Profile }

let server = defaultServerUrl();
let saved: Saved | null = null;
try { saved = JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { saved = null; }
const listeners = new Set<() => void>();

/** http(s)://host a partir do endereço WebSocket do servidor de jogo. */
export function apiBase(wsUrl = server) {
  try {
    const u = new URL(wsUrl);
    u.protocol = u.protocol === 'wss:' ? 'https:' : 'http:';
    return `${u.protocol}//${u.host}`;
  } catch { return location.origin; }
}

/** Troca o servidor (o login vale por servidor). */
export function setAccountServer(wsUrl: string) { server = wsUrl || defaultServerUrl(); }

function store(s: Saved | null) {
  saved = s;
  try { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch { /* */ }
  listeners.forEach((f) => f());
}

/** Conta logada neste servidor (perfil em cache). */
export function account(): Profile | null { return saved && saved.base === apiBase() ? saved.profile : null; }
/** Token para mandar ao entrar numa partida online. */
export function authToken(): string | undefined { return saved && saved.base === apiBase() ? saved.token : undefined; }
export function onAccountChange(f: () => void) { listeners.add(f); return () => listeners.delete(f); }

async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  const t = authToken();
  if (t) headers.authorization = `Bearer ${t}`;
  let r: Response;
  try { r = await fetch(apiBase() + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch { throw new Error('Servidor fora do ar ou sem conexão'); }
  const j = await r.json().catch(() => ({ error: `Erro ${r.status}` }));
  if (r.status === 401 && t) store(null); // sessão expirou ou foi encerrada em outro lugar
  if (!r.ok) throw new Error(j.error ?? `Erro ${r.status}`);
  return j as T;
}

const setProfile = (p: Profile) => { if (saved) store({ ...saved, profile: p }); return p; };

export async function register(name: string, password: string) {
  const r = await api<{ token: string; profile: Profile }>('POST', '/api/register', { name, password });
  store({ base: apiBase(), token: r.token, profile: r.profile });
  return r.profile;
}
export async function login(name: string, password: string) {
  const r = await api<{ token: string; profile: Profile }>('POST', '/api/login', { name, password });
  store({ base: apiBase(), token: r.token, profile: r.profile });
  return r.profile;
}
export async function logout() {
  try { await api('POST', '/api/logout', {}); } catch { /* sai localmente mesmo assim */ }
  store(null);
}
/** Atualiza o perfil do servidor (pontos, rating). */
export async function refresh(): Promise<Profile | null> {
  if (!authToken()) return null;
  try { return setProfile(await api<Profile>('GET', '/api/me')); } catch { return account(); }
}
export const leaderboard = () => api<{ top: LbRow[] }>('GET', '/api/leaderboard').then((r) => r.top);
export const publicProfile = (name: string) => api<PublicProfile>('GET', `/api/profile/${encodeURIComponent(name)}`);
/** Operação de inventário no servidor (buy, sell, equip, sticker, scrape, tradeup). Atualiza o perfil em cache. */
export async function invApi<T = object>(op: string, body: object): Promise<T> {
  const r = await api<T & { profile: Profile }>('POST', `/api/inv/${op}`, body);
  setProfile(r.profile);
  return r;
}
/** Credita pontos de uma partida contra bots (o servidor tem teto diário). */
export async function claimOffline(points: number, kills?: Partial<Record<string, number>>, info?: Omit<MatchInfo, 'offline'>) {
  const r = await api<{ got: number; left: number; prog?: string[]; profile: Profile }>('POST', '/api/claim-offline', { points, kw: kills, ...(info ?? {}) });
  setProfile(r.profile);
  return r;
}
export const eventBuyOnline = (def: string) => api<{ profile: Profile }>('POST', '/api/event/buy', { def }).then((r) => setProfile(r.profile));
/** Atualização que chega pelo WebSocket no fim da partida. */
export function applyMatchResult(points: number, rating: number, tier: string) {
  const p = account();
  if (p) setProfile({ ...p, points, rating, tier: tier || p.tier });
}
