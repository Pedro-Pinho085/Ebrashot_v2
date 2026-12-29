// Simula partidas completas só com bots (sem render) para validar regras, modos, mapas e IA.
// Uso: npm run sim -- [rounds] [dificuldade] [modo] [mapa]      ex.: npm run sim -- 8 2 wingman vila
//      npm run sim -- all          (todos os modos em todos os mapas, partidas curtas)
// Determinístico: Math.random vira um gerador com semente fixa por modo e mapa, então o mesmo código
// dá sempre o mesmo resultado (local e no CI) e uma falha é reproduzível. SIM_SEED=n troca a semente base
// (para varrer outras partidas sem mexer no teste); SIM_SEED=random volta ao aleatório de verdade.
import { MAP_LIST, type MapId } from '../src/shared/maps';
import { Match } from '../src/shared/match';
import { MODES, MODE_LIST, type ModeId } from '../src/shared/modes';
import type { GameEvent } from '../src/shared/protocol';

const nativeRandom = Math.random;
const BASE_SEED = process.env.SIM_SEED ?? '1';
/** mulberry32: rápido e com período suficiente para uma partida */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash(str: string) { let h = 2166136261; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619); return h >>> 0; }

function run(mode: ModeId, map: MapId, rounds: number, diff: number, verbose: boolean) {
  Math.random = BASE_SEED === 'random' ? nativeRandom : seeded(hash(`${BASE_SEED}:${mode}:${map}:${rounds}:${diff}`));
  const m = new Match({ botsPerTeam: 5, difficulty: diff, maxRounds: rounds, freezeTime: 2, mode, map });
  if (m.mode.respawn) m.mode = { ...m.mode, timeLimit: 120 };
  const reasons: Record<string, number> = {};
  let plants = 0, defuses = 0, kills = 0, hs = 0, nades = 0, done = false, best = '', win = '';
  const orig = m.broadcast.bind(m);
  m.broadcast = (e: GameEvent) => {
    orig(e);
    if (e.e === 'roundEnd') { reasons[e.reason] = (reasons[e.reason] ?? 0) + 1; if (verbose) console.log(`  round ${m.round}: ${e.win} (${e.reason}) T ${m.score.T} x ${m.score.CT} CT`); }
    if (e.e === 'planted') plants++;
    if (e.e === 'defused') defuses++;
    if (e.e === 'kill') { kills++; if (e.hs) hs++; }
    if (e.e === 'throw') nades++;
    if (e.e === 'matchEnd') { done = true; best = e.best ?? ''; win = e.win; }
  };
  m.start();
  const t0 = Date.now();
  let ticks = 0;
  while (!done && ticks < 64 * 60 * 40) { m.tick(); ticks++; }
  const stuck = [...m.players.values()].filter((p) => p.alive && Math.hypot(p.vel.x, p.vel.z) < 0.1).length;
  const lvl = Math.max(...[...m.players.values()].map((p) => p.level));
  return { mode, map, done, win, best, reasons, plants, defuses, kills, hs, nades, gameS: Math.round(ticks / 64), ms: Date.now() - t0, players: m.players.size, stuck, lvl };
}

const a = process.argv.slice(2);
if (a[0] === 'all') {
  let bad = 0;
  for (const mode of MODE_LIST.filter((m) => !MODES[m].practice)) for (const { id } of MAP_LIST) {
    const r = run(mode, id, mode === 'competitive' ? 6 : 6, 2, false);
    const ok = r.done && r.kills > 0 && (!['competitive', 'premier', 'short', 'casual', 'expert'].includes(mode) || r.plants > 0) && (mode !== 'retakes' || Object.keys(r.reasons).length > 0) && (mode !== 'hostage' || (!r.reasons.bomb && !r.reasons.defuse && r.plants === 0));
    if (!ok) bad++;
    console.log(`${ok ? 'ok ' : 'ERR'} ${mode.padEnd(11)} ${id.padEnd(7)} jogadores=${r.players} fim=${r.done} venc=${r.win}${r.best ? '/' + r.best : ''} kills=${r.kills} hs=${r.hs} plant=${r.plants} defuse=${r.defuses} nades=${r.nades} motivos=${JSON.stringify(r.reasons)}${mode === 'armsrace' ? ' nivelMax=' + (r.lvl + 1) : ''} ${r.gameS}s/${r.ms}ms`);
  }
  process.exit(bad ? 1 : 0);
} else {
  const r = run((a[2] as ModeId) ?? 'competitive', (a[3] as MapId) ?? 'sahel', Number(a[0] ?? 8), Number(a[1] ?? 2), true);
  console.log(r);
}
