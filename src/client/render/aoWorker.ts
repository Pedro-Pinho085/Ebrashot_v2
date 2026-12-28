/// <reference lib="webworker" />
/**
 * Oclusão ambiente pré-calculada, fora da thread principal.
 * Para cada vértice do mapa (malha não indexada, normal da face), lança 12 raios num hemisfério
 * em volta da normal e mede quanto os blocos do mapa (caixas visíveis) e o chão (y = 0) tapam
 * o céu num raio curto. Vértices repetidos (mesma posição e normal) são calculados uma vez.
 * Resultado: um fator por vértice (1 = aberto, ~0,32 = canto fechado), aplicado só na luz indireta.
 */

export interface AORequest { id: number; pos: Float32Array; boxes: Float32Array; maxDist: number }
export interface AOResponse { id: number; ao: Float32Array; ms: number }

// 12 direções fixas, distribuídas com peso de cosseno em torno de +Z (determinístico: mesma AO sempre)
const DIRS: number[][] = [];
{
  const n = 12, golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const r = Math.sqrt((i + 0.5) / n), a = i * golden;
    DIRS.push([r * Math.cos(a), r * Math.sin(a), Math.sqrt(Math.max(0, 1 - r * r))]);
  }
}

/** Posição (afastada da aresta) + normal da face de cada vértice único, e o índice do único de cada vértice. */
function samplePoints(pos: Float32Array) {
  const nv = pos.length / 3;
  const map = new Map<string, number>();
  const idx = new Int32Array(nv);
  const pts: number[] = [];
  for (let t = 0; t < nv; t += 3) {
    const o = t * 3;
    const ax = pos[o], ay = pos[o + 1], az = pos[o + 2], bx = pos[o + 3], by = pos[o + 4], bz = pos[o + 5], cx = pos[o + 6], cy = pos[o + 7], cz = pos[o + 8];
    let nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay), ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az), nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) { idx[t] = idx[t + 1] = idx[t + 2] = -1; continue; }
    nx /= l; ny /= l; nz /= l;
    const mx = (ax + bx + cx) / 3, my = (ay + by + cy) / 3, mz = (az + bz + cz) / 3;
    for (let k = 0; k < 3; k++) {
      const px = pos[o + k * 3], py = pos[o + k * 3 + 1], pz = pos[o + k * 3 + 2];
      const key = `${Math.round(px * 40)},${Math.round(py * 40)},${Math.round(pz * 40)},${Math.round(nx * 8)},${Math.round(ny * 8)},${Math.round(nz * 8)}`;
      let u = map.get(key);
      if (u === undefined) {
        u = pts.length / 6;
        map.set(key, u);
        // 4% para dentro do triângulo: o vértice exato fica sobre a aresta de outra face
        pts.push(px + (mx - px) * 0.04, py + (my - py) * 0.04, pz + (mz - pz) * 0.04, nx, ny, nz);
      }
      idx[t + k] = u;
    }
  }
  return { tris: new Float32Array(pts), idx };
}

function compute(req: AORequest): Float32Array {
  const { pos, boxes, maxDist } = req;
  const { tris, idx } = samplePoints(pos);
  const nb = boxes.length / 6, nt = tris.length / 6;
  // grade espacial XZ de 4 m: cada célula guarda os blocos que a tocam
  const C = 4;
  let gx0 = Infinity, gz0 = Infinity, gx1 = -Infinity, gz1 = -Infinity;
  for (let b = 0; b < nb; b++) { gx0 = Math.min(gx0, boxes[b * 6]); gz0 = Math.min(gz0, boxes[b * 6 + 2]); gx1 = Math.max(gx1, boxes[b * 6 + 3]); gz1 = Math.max(gz1, boxes[b * 6 + 5]); }
  const W = Math.max(1, Math.ceil((gx1 - gx0) / C) + 1), H = Math.max(1, Math.ceil((gz1 - gz0) / C) + 1);
  const grid: number[][] = Array.from({ length: W * H }, () => []);
  for (let b = 0; b < nb; b++) {
    const i0 = Math.floor((boxes[b * 6] - gx0) / C), i1 = Math.floor((boxes[b * 6 + 3] - gx0) / C);
    const j0 = Math.floor((boxes[b * 6 + 2] - gz0) / C), j1 = Math.floor((boxes[b * 6 + 5] - gz0) / C);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) grid[j * W + i].push(b);
  }
  const out = new Float32Array(nt);
  const cand: number[] = [];
  const mark = new Int32Array(nb).fill(-1);
  for (let t = 0; t < nt; t++) {
    const nx = tris[t * 6 + 3], ny = tris[t * 6 + 4], nz = tris[t * 6 + 5];
    const ox = tris[t * 6] + nx * 0.03, oy = tris[t * 6 + 1] + ny * 0.03, oz = tris[t * 6 + 2] + nz * 0.03;
    // blocos perto o bastante para tapar algum raio
    cand.length = 0;
    const i0 = Math.max(0, Math.floor((ox - maxDist - gx0) / C)), i1 = Math.min(W - 1, Math.floor((ox + maxDist - gx0) / C));
    const j0 = Math.max(0, Math.floor((oz - maxDist - gz0) / C)), j1 = Math.min(H - 1, Math.floor((oz + maxDist - gz0) / C));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (const b of grid[j * W + i]) {
      if (mark[b] === t) continue;
      mark[b] = t;
      const o = b * 6;
      const dx = Math.max(boxes[o] - ox, 0, ox - boxes[o + 3]), dy = Math.max(boxes[o + 1] - oy, 0, oy - boxes[o + 4]), dz = Math.max(boxes[o + 2] - oz, 0, oz - boxes[o + 5]);
      // origem dentro do bloco (chanfro da própria caixa recua para dentro do AABB): esse bloco não conta
      if (dx === 0 && dy === 0 && dz === 0) continue;
      if (dx * dx + dy * dy + dz * dz < maxDist * maxDist) cand.push(b);
    }
    // base ortonormal em volta da normal
    let tx = 0, ty = 0, tz = 0;
    if (Math.abs(ny) < 0.9) { tx = nz; tz = -nx; } else { tx = 1; ty = 0; tz = 0; }
    let l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
    const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
    let occ = 0;
    for (const d of DIRS) {
      const rx = tx * d[0] + bx * d[1] + nx * d[2], ry = ty * d[0] + by * d[1] + ny * d[2], rz = tz * d[0] + bz * d[1] + nz * d[2];
      let tMin = maxDist;
      if (ry < -1e-4 && oy > 0) tMin = Math.min(tMin, oy / -ry); // chão
      for (const b of cand) {
        const o = b * 6;
        let t0 = 0, t1 = tMin;
        // teste de laje (slab) nos três eixos
        const ix = 1 / (rx || 1e-9), iy = 1 / (ry || 1e-9), iz = 1 / (rz || 1e-9);
        let a = (boxes[o] - ox) * ix, c = (boxes[o + 3] - ox) * ix; if (a > c) { const s = a; a = c; c = s; }
        t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) continue;
        a = (boxes[o + 1] - oy) * iy; c = (boxes[o + 4] - oy) * iy; if (a > c) { const s = a; a = c; c = s; }
        t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) continue;
        a = (boxes[o + 2] - oz) * iz; c = (boxes[o + 5] - oz) * iz; if (a > c) { const s = a; a = c; c = s; }
        t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) continue;
        tMin = t0;
      }
      if (tMin < maxDist) occ += 1 - tMin / maxDist;
    }
    l = occ / DIRS.length;
    out[t] = 1 - 0.68 * Math.min(1, l * 1.35);
  }
  const res = new Float32Array(idx.length);
  for (let v = 0; v < idx.length; v++) res[v] = idx[v] < 0 ? 1 : out[idx[v]];
  return res;
}

self.onmessage = (e: MessageEvent<AORequest>) => {
  const t0 = performance.now();
  const ao = compute(e.data);
  const res: AOResponse = { id: e.data.id, ao, ms: performance.now() - t0 };
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(res, [ao.buffer]);
};
