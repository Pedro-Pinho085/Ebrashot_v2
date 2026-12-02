import { PLAYER_RADIUS, STAND_HEIGHT } from './constants';
import { type MapData, type Rect, inRect, rectCenter } from './map';
import { type V3, v3 } from './math';
import type { World } from './world';

const GRID = 3; // distância entre nós (m)
const MAX_STEP = 0.46; // degrau máximo entre amostras vizinhas
const tmp: unknown[] = [];

/** Altura do chão em (x,z) olhando de cima para baixo a partir de y=3.2 (abaixo dos tetos baixos). */
function ground(world: World, x: number, z: number): number | null {
  const h = world.raycast({ x, y: 3.2, z }, { x: 0, y: -1, z: 0 }, 6);
  return h ? 3.2 - h.t : null;
}

/** O jogador em pé cabe nesta posição? */
function clear(world: World, x: number, y: number, z: number): boolean {
  const r = PLAYER_RADIUS - 0.02;
  return world.query(x - r, y + 0.05, z - r, x + r, y + STAND_HEIGHT, z + r, tmp as never[]).length === 0;
}

/** Dá para andar em linha reta de a até b? (amostras a cada 0.4 m, sem degrau maior que um step). */
function walkable(world: World, a: V3, b: V3): boolean {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  const n = Math.max(2, Math.ceil(d / 0.4));
  let prev = a.y;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
    const g = ground(world, x, z);
    if (g === null || Math.abs(g - prev) > MAX_STEP) return false;
    if (!clear(world, x, g, z)) return false;
    prev = g;
  }
  return true;
}

/**
 * Gera automaticamente a malha de navegação dos bots a partir da geometria:
 * nós numa grade de 3 m sobre as áreas andáveis, arestas onde dá para andar em linha reta.
 * Mantém só o maior componente conectado e define os pontos de plant/hold de cada bombsite.
 */
export function generateNav(map: MapData, world: World) {
  const nodes: V3[] = [];
  const b = map.bounds;
  const insideWalk = (x: number, z: number) => map.walkable.some((r) => x > r.x0 + 0.3 && x < r.x1 - 0.3 && z > r.z0 + 0.3 && z < r.z1 - 0.3);
  const offsets = [[0, 0], [0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8], [0.8, 0.8], [-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8]];
  for (let x = b.x0 + GRID / 2; x < b.x1; x += GRID) {
    for (let z = b.z0 + GRID / 2; z < b.z1; z += GRID) {
      if (!insideWalk(x, z)) continue;
      for (const [ox, oz] of offsets) {
        const px = x + ox, pz = z + oz;
        const g = ground(world, px, pz);
        if (g === null || g > 1.6) continue;
        if (!clear(world, px, g, pz)) continue;
        nodes.push(v3(px, g, pz));
        break;
      }
    }
  }
  // arestas com vizinhos próximos (8-vizinhança e um pouco mais)
  const edges: [number, number][] = [];
  const adj: number[][] = nodes.map(() => []);
  const cell = new Map<string, number[]>();
  const key = (x: number, z: number) => `${Math.floor(x / GRID)},${Math.floor(z / GRID)}`;
  nodes.forEach((n, i) => { const k = key(n.x, n.z); (cell.get(k) ?? cell.set(k, []).get(k)!).push(i); });
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i];
    const cx = Math.floor(a.x / GRID), cz = Math.floor(a.z / GRID);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      for (const j of cell.get(`${cx + dx},${cz + dz}`) ?? []) {
        if (j <= i) continue;
        const c = nodes[j];
        if (Math.hypot(a.x - c.x, a.z - c.z) > GRID * 1.6) continue;
        if (!walkable(world, a, c)) continue;
        edges.push([i, j]); adj[i].push(j); adj[j].push(i);
      }
    }
  }
  // maior componente conectado
  const comp = new Array(nodes.length).fill(-1);
  let best = -1, bestSize = 0, cid = 0;
  for (let i = 0; i < nodes.length; i++) {
    if (comp[i] >= 0) continue;
    let size = 0;
    const stack = [i]; comp[i] = cid;
    while (stack.length) { const k = stack.pop()!; size++; for (const n of adj[k]) if (comp[n] < 0) { comp[n] = cid; stack.push(n); } }
    if (size > bestSize) { bestSize = size; best = cid; }
    cid++;
  }
  const remap = new Map<number, number>();
  const finalNodes: V3[] = [];
  nodes.forEach((n, i) => { if (comp[i] === best) { remap.set(i, finalNodes.length); finalNodes.push(n); } });
  const finalEdges = edges.filter(([a, c]) => remap.has(a) && remap.has(c)).map(([a, c]) => [remap.get(a)!, remap.get(c)!] as [number, number]);

  map.nav = { nodes: finalNodes, names: finalNodes.map((_, i) => `n${i}`), edges: finalEdges };
  for (const s of ['A', 'B'] as const) {
    const r = map.sites[s];
    map.plantNodes[s] = plantNodes(finalNodes, r);
    map.holdNodes[s] = holdNodes(finalNodes, r, map.plantNodes[s]);
  }
  // spawns sempre em lugar livre
  for (const t of ['T', 'CT'] as const) {
    const ok = map.spawns[t].filter((p) => clear(world, p.x, ground(world, p.x, p.z) ?? 0, p.z));
    if (ok.length) map.spawns[t] = ok;
  }
}

function nodesIn(nodes: V3[], r: Rect, margin: number) {
  const out: number[] = [];
  nodes.forEach((n, i) => { if (inRect({ x0: r.x0 + margin, z0: r.z0 + margin, x1: r.x1 - margin, z1: r.z1 - margin }, n.x, n.z)) out.push(i); });
  return out;
}

function plantNodes(nodes: V3[], r: Rect): number[] {
  const c = rectCenter(r);
  let list = nodesIn(nodes, r, 1.5);
  if (!list.length) list = nodesIn(nodes, r, 0);
  if (!list.length) list = nodes.map((_, i) => i);
  list.sort((a, b) => Math.hypot(nodes[a].x - c.x, nodes[a].z - c.z) - Math.hypot(nodes[b].x - c.x, nodes[b].z - c.z));
  return list.slice(0, 3);
}

/** Pontos espalhados dentro do bombsite (amostragem do ponto mais distante). */
function holdNodes(nodes: V3[], r: Rect, fallback: number[]): number[] {
  const list = nodesIn(nodes, r, 0.5);
  if (list.length < 2) return fallback;
  const out = [list[Math.floor(list.length / 2)]];
  while (out.length < Math.min(5, list.length)) {
    let bi = -1, bd = -1;
    for (const i of list) {
      const d = Math.min(...out.map((o) => Math.hypot(nodes[o].x - nodes[i].x, nodes[o].z - nodes[i].z)));
      if (d > bd) { bd = d; bi = i; }
    }
    out.push(bi);
  }
  return out;
}
