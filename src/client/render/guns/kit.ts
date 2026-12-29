import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Geo } from '../weaponCatalog';

/**
 * Kit de modelagem das armas, em MILÍMETROS (como as plantas das armas reais).
 * Convenção da arma: frente = -Z, Y para cima, origem = topo da empunhadura (onde fica a mão direita).
 *
 * A peça principal é o perfil lateral (z, y) extrudado na largura. Cada ponto pode ter um raio de
 * arredondamento ([z, y, r]); a seção pode afinar no topo (`crown`) ou na base (`keel`), como os
 * ferrolhos e canos de verdade. Normais com vinco: curvas suaves, quinas vivas.
 */

export const MM = 0.001;
export type Pt = [number, number] | [number, number, number];

/** Arredonda os cantos do polígono (raio por ponto, em mm). */
export function fillet(pts0: Pt[], segs = 3): [number, number][] {
  // pontos repetidos (inclusive o último igual ao primeiro) dariam aresta de comprimento zero
  const pts = pts0.filter((p, i) => { const q = pts0[(i + 1) % pts0.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6; });
  const out: [number, number][] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i], r = p[2] ?? 0;
    if (r <= 0) { out.push([p[0], p[1]]); continue; }
    const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
    const d1x = a[0] - p[0], d1y = a[1] - p[1], d2x = b[0] - p[0], d2y = b[1] - p[1];
    const l1 = Math.hypot(d1x, d1y), l2 = Math.hypot(d2x, d2y);
    const k = Math.min(r, l1 * 0.48, l2 * 0.48);
    const ax = p[0] + (d1x / l1) * k, ay = p[1] + (d1y / l1) * k;
    const bx = p[0] + (d2x / l2) * k, by = p[1] + (d2y / l2) * k;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs, u = 1 - t;
      out.push([u * u * ax + 2 * u * t * p[0] + t * t * bx, u * u * ay + 2 * u * t * p[1] + t * t * by]);
    }
  }
  return out;
}

export interface POpts {
  /** deslocamento lateral do centro da peça (mm, +X = lado direito) */
  x?: number;
  /** chanfro das bordas (mm); 0 = sem */
  bevel?: number;
  /** afina a seção acima de y: largura no topo = w * s */
  crown?: { y: number; s: number };
  /** afina a seção abaixo de y: largura na base = w * s */
  keel?: { y: number; s: number };
  holes?: Pt[][];
  /** ângulo do vinco das normais (graus) */
  crease?: number;
  segs?: number;
}

/** Perfil lateral extrudado (mm). */
export function P(g: Geo, pts: Pt[], w: number, col: number, o: POpts = {}) {
  const fp = fillet(pts, o.segs ?? 3);
  const shape = new THREE.Shape(fp.map(([z, y]) => new THREE.Vector2(z * MM, y * MM)));
  for (const h of o.holes ?? []) shape.holes.push(new THREE.Path(fillet(h, o.segs ?? 3).map(([z, y]) => new THREE.Vector2(z * MM, y * MM))));
  let z0 = Infinity, z1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [z, y] of fp) { z0 = Math.min(z0, z); z1 = Math.max(z1, z); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const hasHoles = (o.holes?.length ?? 0) > 0;
  const b = hasHoles ? 0 : Math.min(o.bevel ?? 0.9, w * 0.22, (z1 - z0) * 0.2, (y1 - y0) * 0.2) * MM;
  const depth = w * MM - 2 * b;
  const geo = new THREE.ExtrudeGeometry(shape, b > 0.00005
    ? { depth, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 1, curveSegments: 2 }
    : { depth: w * MM, bevelEnabled: false, curveSegments: 2 });
  geo.translate(0, 0, -(b > 0.00005 ? depth : w * MM) / 2);
  // afinamento da seção (no espaço do perfil: x = z da arma, y = y, z = largura)
  if (o.crown || o.keel) {
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / MM;
      let f = 1;
      if (o.crown && y > o.crown.y) f *= 1 + (o.crown.s - 1) * Math.min(1, (y - o.crown.y) / Math.max(0.01, y1 - o.crown.y));
      if (o.keel && y < o.keel.y) f *= 1 + (o.keel.s - 1) * Math.min(1, (o.keel.y - y) / Math.max(0.01, o.keel.y - y0));
      pos.setZ(i, pos.getZ(i) * f);
    }
    geo.deleteAttribute('normal');
  }
  geo.deleteAttribute('uv');
  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  if (!nonIdx.getAttribute('normal')) nonIdx.computeVertexNormals();
  const out = toCreasedNormals(nonIdx, ((o.crease ?? 32) * Math.PI) / 180);
  geo.dispose();
  g.add(out, col, [(o.x ?? 0) * MM, 0, 0], [0, -Math.PI / 2, 0]);
}

/** Caixa chanfrada entre y0..y1 e z0..z1, largura w (mm). */
export function B(g: Geo, w: number, y0: number, y1: number, z0: number, z1: number, col: number, x = 0, bevel = 0.6) {
  P(g, [[z0, y0], [z1, y0], [z1, y1], [z0, y1]], w, col, { x, bevel });
}

/** Cilindro ao longo de Z entre z0 e z1 (mm); r na frente (z0), rb atrás. */
export function T(g: Geo, r: number, z0: number, z1: number, y: number, col: number, seg = 16, rb = r, x = 0) {
  const a = Math.min(z0, z1), b = Math.max(z0, z1);
  g.cylZ(r * MM, (b - a) * MM, col, [x * MM, y * MM, ((a + b) / 2) * MM], seg, rb * MM);
}

/** Cilindro ao longo de Y (mm). */
export function TY(g: Geo, r: number, y0: number, y1: number, z: number, col: number, seg = 14, x = 0, rTop = r) {
  g.cylY(r * MM, (y1 - y0) * MM, col, [x * MM, ((y0 + y1) / 2) * MM, z * MM], seg, rTop * MM);
}

/** Cilindro ao longo de X (pinos, parafusos, botões), centrado em x (mm). */
export function TX(g: Geo, r: number, len: number, z: number, y: number, col: number, x = 0, seg = 10) {
  g.add(new THREE.CylinderGeometry(r * MM, r * MM, len * MM, seg), col, [x * MM, y * MM, z * MM], [0, 0, Math.PI / 2]);
}

/** Pinos aparentes dos dois lados de uma peça de largura w. */
export function pins(g: Geo, w: number, pts: [number, number, number?][], col: number) {
  for (const [z, y, r = 1.6] of pts) TX(g, r, w + 0.6, z, y, col, 0, 8);
}

/** Boca do cano: anel + furo escuro. */
export function muzzleBore(g: Geo, r: number, z: number, y: number, col: number, x = 0) {
  T(g, r, z - 0.4, z + 0.6, y, 0x0c0c0d, 14, r, x);
  T(g, r * 1.35, z + 0.2, z + 2.2, y, col, 16, r * 1.35, x);
}

/** Trilho Picatinny (MIL-STD-1913): base + dentes com passo de 10 mm. */
export function rail(g: Geo, z0: number, z1: number, y: number, col: number, w = 21.2, x = 0) {
  const a = Math.min(z0, z1), b = Math.max(z0, z1);
  P(g, [[a, y], [b, y], [b, y + 3.2], [a, y + 3.2]], w * 0.78, col, { x, bevel: 0.5 });
  const n = Math.max(1, Math.floor((b - a) / 10));
  const off = (b - a - n * 10) / 2;
  for (let i = 0; i < n; i++) {
    const z = a + off + i * 10;
    P(g, [[z + 0.6, y + 3.2], [z + 5.0, y + 3.2], [z + 5.0, y + 5.8], [z + 0.6, y + 5.8]], w, col, { x, bevel: 0.5, crown: { y: y + 4.5, s: 0.86 } });
  }
}

/** Serrilhado: n sulcos escuros de largura gw entre z0 e z1, nos dois lados (peça de largura w). */
export function serrations(g: Geo, z0: number, z1: number, y0: number, y1: number, n: number, w: number, col: number, gw = 1.2, slant = 0) {
  const step = (z1 - z0) / n;
  for (let i = 0; i < n; i++) {
    const z = z0 + step * (i + 0.5);
    P(g, [[z - gw / 2, y0], [z + gw / 2, y0], [z + gw / 2 + slant, y1], [z - gw / 2 + slant, y1]], w + 0.5, col, { bevel: 0 });
  }
}

/** Furos de alívio redondos (capas de cano perfuradas): discos escuros dos dois lados. */
export function portHoles(g: Geo, zs: number[], y: number, r: number, w: number, col = 0x0d0d0e) {
  for (const z of zs) TX(g, r, w + 0.5, z, y, col, 0, 10);
}

/** Lâmina de mira com ponto. */
export function sightDot(g: Geo, z: number, y: number, col: number, x = 0, r = 0.9) {
  T(g, r, z - 0.3, z + 0.3, y, col, 8, r, x);
}

/** Inclina para trás tudo que está abaixo de y0 (ângulo da empunhadura): z += (y0 - y) * k. */
export function shear<T extends Pt>(pts: T[], k: number, y0 = -8): T[] {
  return pts.map((p) => (p[1] < y0 ? ([p[0] + (y0 - p[1]) * k, p[1], ...p.slice(2)] as unknown as T) : p));
}
export function shear2(p: [number, number], k: number, y0 = -8): [number, number] {
  return p[1] < y0 ? [p[0] + (y0 - p[1]) * k, p[1]] : p;
}

// ------------------------------------------------------------------ peças de armas longas
// Convenção das armas longas (igual ao catálogo antigo, para as poses do viewmodel servirem):
// y = 0 é a base do receptor sobre a empunhadura; a mão direita fica perto de (z 42, y -45).

/** Empunhadura de pistola inclinada: topo dianteiro em (z, y), altura h, profundidade d, inclinação k (dz por dy). */
export function pistolGrip(g: Geo, col: number, o: { z?: number; y?: number; h?: number; d?: number; k?: number; w?: number; nub?: boolean; grooves?: number } = {}) {
  const z = o.z ?? 8, y = o.y ?? 0, h = o.h ?? 105, d = o.d ?? 44, k = o.k ?? 0.42, w = o.w ?? 30;
  const pts: Pt[] = [[z, y], [z + d, y], [z + d + 4, y - 12, 8]];
  pts.push([z + d + h * k, y - h + 8, 6], [z + d + h * k - 4, y - h, 3], [z + h * k + 2, y - h, 4]);
  // face frontal: dedeira do A2 (nub) ou dedeiras suaves
  if (o.nub) pts.push([z + h * k * 0.55, y - h * 0.55, 6], [z + h * k * 0.5 - 6, y - h * 0.5, 4], [z + h * k * 0.42, y - h * 0.44, 6]);
  else for (let i = (o.grooves ?? 0) * 2 - 1; i > 0; i--) { const t = 0.2 + (i / ((o.grooves ?? 0) * 2)) * 0.7; pts.push([z + h * k * t - (i % 2 ? 3 : 0), y - h * t, 7]); }
  pts.push([z + 1, y - 10, 4]);
  P(g, pts, w, col, { bevel: 2.4, keel: { y: y - 40, s: 0.93 } });
}

/** Guarda-mato + gatilho (rifle). zf = frente, zb = trás, y = base do receptor, prof. depth. */
export function guard(g: Geo, col: number, zf: number, zb: number, y: number, depth = 30, w = 11, trig = 0x2b3037) {
  P(g, [[zf - 4, y], [zf + 4, y], [zf + 6, y - depth + 6, 3], [zb, y - depth + 5], [zb + 3, y - depth + 4], [zb + 3, y - depth, 1], [zf, y - depth, 4], [zf - 6, y - depth + 9, 3]], w, col, { bevel: 0.8 });
  const tz = zf + (zb - zf) * 0.5;
  P(g, [[tz - 3, y], [tz + 4, y], [tz + 7, y - depth * 0.35, 4], [tz + 9, y - depth * 0.6, 2], [tz + 5, y - depth * 0.64], [tz + 1, y - depth * 0.38, 4]], 6, trig, { bevel: 0.6 });
}

/** Carregador curvo (ou reto com curve = 0): topo em (0,0), largura w, profundidade d, altura len. */
export function curvedMag(mg: Geo, col: number, o: { d: number; len: number; curve?: number; w?: number; ribs?: number; plate?: number; lip?: number }) {
  const { d, len } = o, c = o.curve ?? 0, w = o.w ?? 26, h = d / 2;
  const N = 6, front: Pt[] = [], back: Pt[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, y = -len * t, dz = -c * t * t;
    front.push([-h + dz, y]);
    back.push([h + dz - c * 0.12 * t, y - c * 0.35 * t]);
  }
  P(mg, [[-h, 6], [h, 6], ...back.slice(1), ...front.slice(1).reverse()], w, col, { bevel: 1.4 });
  // nervuras laterais (AK) e base
  const fb = front[N], bb = back[N];
  for (let r = 0; r < (o.ribs ?? 0); r++) {
    const t = 0.25 + r * 0.22, i = Math.round(t * N);
    const fz = front[i][0], fy = front[i][1], bz = back[i][0];
    P(mg, [[fz + 6, fy + 4], [bz - 6, fy + 4], [bz - 6, fy - 12], [fz + 6, fy - 12]], w + 1.4, col, { bevel: 0.8 });
  }
  const ang = Math.atan2(bb[1] - fb[1], bb[0] - fb[0]);
  const L = Math.hypot(bb[0] - fb[0], bb[1] - fb[1]) + 6;
  const cz = (fb[0] + bb[0]) / 2, cy = (fb[1] + bb[1]) / 2 - 4;
  mg.box((w + 3) * MM, 8 * MM, L * MM, o.plate ?? col, [0, cy * MM, cz * MM], [-ang, 0, 0]);
}

/** Luneta: tubo de 30 mm, sino da objetiva, ocular, torres e anéis com base. */
export function scopeMM(g: Geo, zc: number, y: number, len: number, baseY: number, col: number, o: { r?: number; obj?: number; rings?: number } = {}) {
  const r = o.r ?? 15, ro = o.obj ?? r * 1.75, re = r * 1.35;
  T(g, r, zc - len * 0.24, zc + len * 0.22, y, col, 20);
  T(g, ro, zc - len * 0.5, zc - len * 0.36, y, col, 22);
  T(g, ro, zc - len * 0.36, zc - len * 0.24, y, col, 22, r);
  T(g, re, zc + len * 0.3, zc + len * 0.5, y, col, 20);
  T(g, r, zc + len * 0.22, zc + len * 0.3, y, col, 20, re);
  T(g, re * 1.04, zc + len * 0.44, zc + len * 0.47, y, 0x1d1d20, 20);
  T(g, ro * 0.86, zc - len * 0.5 - 1.5, zc - len * 0.5, y, 0x1f4f86, 20);
  T(g, re * 0.78, zc + len * 0.5, zc + len * 0.5 + 1.5, y, 0x1f4f86, 18);
  // torres (elevação em cima, deriva à direita) e ajuste de paralaxe à esquerda
  TY(g, r * 0.62, y + r - 2, y + r + 13, zc, col, 16);
  TY(g, r * 0.66, y + r + 9, y + r + 15, zc, 0x3a3d40, 16);
  TX(g, r * 0.62, 15, zc, y, col, r + 6, 16);
  TX(g, r * 0.5, 12, zc + 4, y, col, -r - 5, 14);
  for (const dz of [-len * 0.17, len * 0.15]) {
    T(g, r + 2.2, zc + dz - 7, zc + dz + 7, y, col, 20);
    P(g, [[zc + dz - 9, baseY], [zc + dz + 9, baseY], [zc + dz + 7, y - r + 2], [zc + dz - 7, y - r + 2]], 22, col, { bevel: 1 });
    TX(g, 2, 26, zc + dz, baseY + 4, 0x55585c, 0, 8);
  }
}

/** Furos de ventilação lineares (fendas) num guarda-mão de largura w. */
export function slots(g: Geo, z0: number, z1: number, y0: number, y1: number, n: number, w: number, len = 0.55, col = 0x0d0d0e) {
  const step = (z1 - z0) / n;
  for (let i = 0; i < n; i++) {
    const z = z0 + step * (i + 0.5), s = step * len;
    P(g, [[z - s / 2, y0], [z + s / 2, y0], [z + s / 2, y1], [z - s / 2, y1]], w + 0.6, col, { bevel: 0 });
  }
}
