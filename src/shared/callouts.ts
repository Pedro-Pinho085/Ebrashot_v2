import type { MapData, Rect } from './map';
import { inRect, rectCenter } from './map';
import type { V3 } from './math';

const grow = (r: Rect, m: number): Rect => ({ x0: r.x0 - m, z0: r.z0 - m, x1: r.x1 + m, z1: r.z1 + m });

/**
 * Nome da região onde fica o ponto ("Bombsite A", "Meio", "Rota B (lado CT)"...).
 * Os mapas não têm callouts escritos à mão: o nome sai da geometria — bombsites, bases,
 * a faixa (lado A, meio ou lado B) entre as duas bases e a profundidade (perto de qual base).
 */
export function calloutAt(map: MapData, p: V3): string {
  for (const s of ['A', 'B'] as const) if (inRect(grow(map.sites[s], 2), p.x, p.z)) return `Bombsite ${s}`;
  if (inRect(map.spawnZones.T, p.x, p.z)) return 'Base TR';
  if (inRect(map.spawnZones.CT, p.x, p.z)) return 'Base CT';
  const t0 = rectCenter(map.spawnZones.T), c0 = rectCenter(map.spawnZones.CT);
  const ax = c0.x - t0.x, az = c0.z - t0.z;
  const L = Math.hypot(ax, az) || 1;
  const ux = ax / L, uz = az / L;
  // eixo lateral: positivo para o lado do bombsite A
  let vx = -uz, vz = ux;
  const a = rectCenter(map.sites.A), b = rectCenter(map.sites.B);
  const latOf = (q: V3) => (q.x - t0.x) * vx + (q.z - t0.z) * vz;
  if (latOf(a) < latOf(b)) { vx = -vx; vz = -vz; }
  const depth = ((p.x - t0.x) * ux + (p.z - t0.z) * uz) / L;
  const lat = latOf(p);
  const la = latOf(a), lb = latOf(b);
  // fronteiras da faixa do meio: um terço do caminho entre o centro e cada bombsite
  const mid = (la + lb) / 2;
  const lane = lat > mid + (la - mid) * 0.38 ? 'A' : lat < mid - (mid - lb) * 0.38 ? 'B' : 'M';
  const covered = map.ceilings.some((r) => inRect(r, p.x, p.z));
  let name = lane === 'M' ? 'Meio' : `Rota ${lane}`;
  if (depth < 0.3) name += ' (lado TR)';
  else if (depth > 0.7) name += ' (lado CT)';
  return covered ? `${name} · coberto` : name;
}

/** Mensagens do rádio (tecla Z): a ordem é a tecla numérica. */
export const RADIO = [
  'Afirmativo', 'Negativo', 'Inimigo avistado', 'Preciso de reforço!', 'Vamos para o A', 'Vamos para o B',
  'Segurem esta posição', 'Me sigam', 'Recuem!',
] as const;
