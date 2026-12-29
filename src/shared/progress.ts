// Progressão: nível 1-40 com medalha anual, bônus semanal de XP e o evento da temporada (missões semanais, estrelas e fichas).
// Usado igual pelo servidor (contas) e pelo navegador (convidado e partidas contra bots).
import type { ModeId } from './modes';
import type { MatchStat } from './protocol';
import { WEAPONS, type WeaponClass, type WeaponId } from './weapons';

export const MAX_LEVEL = 40;
export const XP_PER_LEVEL = 1000;
/** XP em dobro até este tanto por semana */
export const WEEKLY_BONUS = 2500;
/** pontos de inventário a cada nível */
export const LEVEL_REWARD = 100;
/** teto de XP diário vindo de partidas contra bots (o servidor não confere) */
export const OFFLINE_XP_DAY = 3000;

export const MEDAL_NAMES = ['Bronze', 'Prata', 'Ouro', 'Esmeralda', 'Rubi', 'Diamante'] as const;
export const MEDAL_COLORS = ['#b0773f', '#c9d1d9', '#e8b931', '#3ecf8e', '#e0445a', '#7fd4ff'] as const;

export interface Medal { year: number; tier: number }
export interface MissionProg { id: string; n: number }
export interface EventProg {
  /** temporada (ano-trimestre) e semana (ISO) a que o progresso se refere */
  season: string; week: string;
  missions: MissionProg[];
  /** missões concluídas na temporada (id@semana) */
  done: string[];
  stars: number;
  coins: number;
  /** itens do evento já trocados */
  bought: string[];
}
export interface Progress {
  level: number; xp: number;
  medals: Medal[];
  week: string; weekXp: number;
  offDay: string; offXp: number;
  ev: EventProg;
}

// ------------------------------------------------------------------ tempo
/** Semana ISO "2026-W52" (as missões trocam na segunda, 00:00 UTC). */
export function isoWeek(t = Date.now()): string {
  const d = new Date(t);
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const y = d.getUTCFullYear();
  const jan4 = new Date(Date.UTC(y, 0, 4));
  const w = 1 + Math.round(((d.getTime() - jan4.getTime()) / 86400000 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
  return `${y}-W${String(w).padStart(2, '0')}`;
}
export const seasonOf = (t = Date.now()) => { const d = new Date(t); return `${d.getUTCFullYear()}-T${Math.floor(d.getUTCMonth() / 3) + 1}`; };
export const dayOf = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);

/** Nome e tema da temporada (troca a cada trimestre). */
const THEMES = ['Cerrado', 'Mata Atlântica', 'Pantanal', 'Caatinga'];
export function seasonName(season: string): string {
  const q = Number(season.slice(-1)) || 1;
  return `Evento ${THEMES[(q - 1) % 4]} ${season.slice(0, 4)}`;
}

// ------------------------------------------------------------------ missões
export interface MatchInfo { mode: ModeId; won: boolean; draw: boolean; stat: MatchStat; rounds: number; offline: boolean }
type Counter = (m: MatchInfo) => number;
const killsCls = (cls: WeaponClass[]): Counter => (m) => Object.entries(m.stat.kw ?? {}).reduce((s, [w, n]) => s + (cls.includes(WEAPONS[w as WeaponId]?.cls) ? n ?? 0 : 0), 0);
const TEAM_MODES: ModeId[] = ['competitive', 'premier', 'short', 'casual', 'wingman', 'hostage', 'demolition', 'retakes', 'lowgrav'];

export interface MissionDef { id: string; text: string; goal: number; coins: number; xp: number; count: Counter }
export const MISSIONS: MissionDef[] = [
  { id: 'kills', text: 'Faça 25 abates em qualquer modo', goal: 25, coins: 1, xp: 400, count: (m) => m.stat.k },
  { id: 'rifle', text: 'Faça 15 abates com fuzis', goal: 15, coins: 2, xp: 500, count: killsCls(['rifle']) },
  { id: 'pistol', text: 'Faça 10 abates com pistolas', goal: 10, coins: 2, xp: 500, count: killsCls(['pistol']) },
  { id: 'smg', text: 'Faça 12 abates com submetralhadoras', goal: 12, coins: 2, xp: 500, count: killsCls(['smg']) },
  { id: 'sniper', text: 'Faça 6 abates com rifles de precisão', goal: 6, coins: 2, xp: 500, count: killsCls(['sniper']) },
  { id: 'shotgun', text: 'Faça 8 abates com escopetas ou metralhadoras', goal: 8, coins: 2, xp: 500, count: killsCls(['shotgun', 'lmg']) },
  { id: 'melee', text: 'Abata 2 inimigos com faca, Zeus ou arma branca', goal: 2, coins: 3, xp: 700, count: killsCls(['knife', 'zeus']) },
  { id: 'hs', text: 'Faça 12 abates com tiro na cabeça', goal: 12, coins: 2, xp: 500, count: (m) => Math.round((m.stat.k * m.stat.hs) / 100) },
  { id: 'wins', text: 'Vença 3 partidas de time', goal: 3, coins: 2, xp: 600, count: (m) => (m.won && TEAM_MODES.includes(m.mode) ? 1 : 0) },
  { id: 'comp', text: 'Jogue 2 partidas de Competitivo, Premier ou Wingman', goal: 2, coins: 1, xp: 400, count: (m) => (['competitive', 'premier', 'short', 'wingman'].includes(m.mode) ? 1 : 0) },
  { id: 'mvp', text: 'Seja MVP de 4 rounds', goal: 4, coins: 2, xp: 500, count: (m) => m.stat.mvp },
  { id: 'dmg', text: 'Cause 3000 de dano', goal: 3000, coins: 1, xp: 400, count: (m) => Math.round(m.stat.adr * Math.max(1, m.rounds)) },
  { id: 'util', text: 'Cause 300 de dano com granadas', goal: 300, coins: 2, xp: 500, count: (m) => m.stat.ud },
  { id: 'flash', text: 'Cegue 10 inimigos com flashbang', goal: 10, coins: 2, xp: 500, count: (m) => m.stat.ef },
  { id: 'entry', text: 'Faça 5 primeiros abates do round', goal: 5, coins: 2, xp: 500, count: (m) => m.stat.fk },
  { id: 'assist', text: 'Dê 8 assistências', goal: 8, coins: 1, xp: 400, count: (m) => m.stat.a },
  { id: 'dm', text: 'Termine 2 partidas de Mata-mata ou Corrida Armamentista', goal: 2, coins: 1, xp: 400, count: (m) => (['deathmatch', 'tdm', 'dmteam', 'armsrace'].includes(m.mode) ? 1 : 0) },
];
const MISSION_BY = new Map(MISSIONS.map((m) => [m.id, m]));
export const missionById = (id: string) => MISSION_BY.get(id);
export const MISSIONS_PER_WEEK = 3;

function hashStr(s: string) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }
/** As 3 missões da semana (as mesmas para todo mundo). */
export function weekMissions(week: string): MissionDef[] {
  const pool = MISSIONS.slice();
  let h = hashStr(week);
  const out: MissionDef[] = [];
  while (out.length < MISSIONS_PER_WEEK) { h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; out.push(pool.splice(h % pool.length, 1)[0]); }
  return out;
}

/** Moeda do evento: sobe com as estrelas (1 por missão concluída). */
export const COIN_TIERS = [{ name: 'Bronze', stars: 0, color: '#b0773f' }, { name: 'Prata', stars: 6, color: '#c9d1d9' }, { name: 'Ouro', stars: 12, color: '#e8b931' }, { name: 'Diamante', stars: 21, color: '#7fd4ff' }] as const;
export const coinTier = (stars: number) => { let t = 0; COIN_TIERS.forEach((c, i) => { if (stars >= c.stars) t = i; }); return t; };

/** Itens que só saem no evento, trocados por fichas (ids existentes em items.ts). */
export const EVENT_SHOP: { d: string; coins: number }[] = [
  { d: 's-ev-ipe', coins: 2 }, { d: 's-ev-arara', coins: 3 }, { d: 'gr-ev-tucano', coins: 3 }, { d: 'm-ev-viola', coins: 5 }, { d: 'ipe', coins: 8 },
];
export const isEventItem = (d: string) => EVENT_SHOP.some((x) => x.d === d);

// ------------------------------------------------------------------ estado
export function emptyProgress(t = Date.now()): Progress {
  const week = isoWeek(t);
  return {
    level: 1, xp: 0, medals: [], week, weekXp: 0, offDay: '', offXp: 0,
    ev: { season: seasonOf(t), week, missions: weekMissions(week).map((m) => ({ id: m.id, n: 0 })), done: [], stars: 0, coins: 0, bought: [] },
  };
}

/** Troca de semana/temporada: zera o bônus semanal e sorteia as missões novas. */
export function rollProgress(p: Progress, t = Date.now()) {
  const week = isoWeek(t), season = seasonOf(t);
  if (p.week !== week) { p.week = week; p.weekXp = 0; }
  if (p.ev.season !== season) p.ev = { ...emptyProgress(t).ev, coins: p.ev.coins };
  if (p.ev.week !== week) { p.ev.week = week; p.ev.missions = weekMissions(week).map((m) => ({ id: m.id, n: 0 })); }
}

export function sanitizeProgress(raw: unknown, t = Date.now()): Progress {
  const p = emptyProgress(t);
  if (!raw || typeof raw !== 'object') return p;
  const o = raw as Partial<Progress>;
  const int = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.floor(v))) : d);
  p.level = int(o.level, 1, MAX_LEVEL, 1);
  p.xp = int(o.xp, 0, XP_PER_LEVEL - 1, 0);
  p.medals = Array.isArray(o.medals) ? o.medals.slice(0, 50).filter((m) => m && typeof m.year === 'number').map((m) => ({ year: int(m.year, 2000, 3000, 2026), tier: int(m.tier, 0, MEDAL_NAMES.length - 1, 0) })) : [];
  if (typeof o.week === 'string') p.week = o.week.slice(0, 10);
  p.weekXp = int(o.weekXp, 0, 1e7, 0);
  if (typeof o.offDay === 'string') p.offDay = o.offDay.slice(0, 10);
  p.offXp = int(o.offXp, 0, 1e7, 0);
  const e = o.ev;
  if (e && typeof e === 'object') {
    if (typeof e.season === 'string') p.ev.season = e.season.slice(0, 10);
    if (typeof e.week === 'string') p.ev.week = e.week.slice(0, 10);
    if (Array.isArray(e.missions)) p.ev.missions = e.missions.slice(0, 5).filter((m) => m && MISSION_BY.has(m.id)).map((m) => ({ id: m.id, n: int(m.n, 0, 1e6, 0) }));
    p.ev.done = Array.isArray(e.done) ? e.done.filter((x) => typeof x === 'string').slice(0, 200) : [];
    p.ev.stars = int(e.stars, 0, 999, 0);
    p.ev.coins = int(e.coins, 0, 9999, 0);
    p.ev.bought = Array.isArray(e.bought) ? e.bought.filter((x) => typeof x === 'string' && isEventItem(x)).slice(0, 20) : [];
  }
  rollProgress(p, t);
  return p;
}

export interface ProgressResult { xp: number; levels: number; reward: number; medal?: Medal; missions: { text: string; coins: number }[] }

/** XP da partida (antes do bônus semanal). */
export function matchXp(m: MatchInfo): number {
  const s = m.stat;
  let xp = 40 + s.k * 12 + s.a * 4 + s.mvp * 15 + (m.won ? 60 : m.draw ? 25 : 0) + Math.min(60, Math.round(s.ud / 10));
  if (m.offline) xp = Math.round(xp * 0.7);
  return Math.min(1500, xp);
}

/** Aplica uma partida: XP (com bônus semanal), níveis, medalha ao passar do 40 e missões do evento. */
export function applyMatch(p: Progress, m: MatchInfo, t = Date.now()): ProgressResult {
  rollProgress(p, t);
  const res: ProgressResult = { xp: 0, levels: 0, reward: 0, missions: [] };
  // missões
  for (const mp of p.ev.missions) {
    const def = MISSION_BY.get(mp.id);
    const key = `${mp.id}@${p.ev.week}`;
    if (!def || p.ev.done.includes(key)) continue;
    mp.n = Math.min(def.goal, mp.n + Math.max(0, def.count(m)));
    if (mp.n >= def.goal) {
      p.ev.done.push(key); p.ev.stars++; p.ev.coins += def.coins;
      res.missions.push({ text: def.text, coins: def.coins });
      res.xp += def.xp;
    }
  }
  let xp = matchXp(m);
  if (m.offline) {
    const day = dayOf(t);
    if (p.offDay !== day) { p.offDay = day; p.offXp = 0; }
    xp = Math.max(0, Math.min(xp, OFFLINE_XP_DAY - p.offXp));
    p.offXp += xp;
  }
  // bônus semanal: o começo de cada semana rende em dobro
  const bonus = Math.max(0, Math.min(xp, WEEKLY_BONUS - p.weekXp));
  p.weekXp += xp;
  res.xp += xp + bonus;
  addXp(p, res.xp, res, t);
  return res;
}

export function addXp(p: Progress, xp: number, res: ProgressResult, t = Date.now()) {
  p.xp += xp;
  while (p.xp >= XP_PER_LEVEL) {
    p.xp -= XP_PER_LEVEL;
    if (p.level < MAX_LEVEL) { p.level++; res.levels++; res.reward += LEVEL_REWARD; }
    else {
      // passou do 40: ganha a medalha do ano (a segunda do mesmo ano melhora a cor) e volta ao 1
      const year = new Date(t).getUTCFullYear();
      const cur = p.medals.find((x) => x.year === year);
      if (cur) cur.tier = Math.min(MEDAL_NAMES.length - 1, cur.tier + 1); else p.medals.push({ year, tier: 0 });
      res.medal = { ...(cur ?? p.medals[p.medals.length - 1]) };
      p.level = 1; res.levels++; res.reward += LEVEL_REWARD * 5;
    }
  }
}

/** Troca fichas por um item do evento. Devolve o id do item ou mensagem de erro. */
export function eventBuy(p: Progress, d: string): string | { d: string; coins: number } {
  const e = EVENT_SHOP.find((x) => x.d === d);
  if (!e) return 'Item do evento inválido';
  if (p.ev.coins < e.coins) return 'Fichas insuficientes';
  p.ev.coins -= e.coins;
  if (!p.ev.bought.includes(d)) p.ev.bought.push(d);
  return e;
}

/** Texto curto do resultado para o feed/HUD. */
export function progressSummary(r: ProgressResult, p: Progress): string[] {
  const out = [`+${r.xp} XP · nível ${p.level} (${p.xp}/${XP_PER_LEVEL})`];
  if (r.levels) out.push(r.medal ? `Medalha ${MEDAL_NAMES[r.medal.tier]} ${r.medal.year}! +${r.reward} pontos` : `Subiu ${r.levels} nível(is): +${r.reward} pontos`);
  for (const m of r.missions) out.push(`Missão concluída: ${m.text} (+${m.coins} ficha${m.coins > 1 ? 's' : ''})`);
  return out;
}
