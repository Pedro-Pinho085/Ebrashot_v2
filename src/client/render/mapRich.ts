import * as THREE from 'three';
import type { Box, MapData } from '../../shared/map';
import type { Finish } from './look';

/**
 * Geometria do visual estilizado: caixas chanfradas, paredes em camadas e objetos secundários.
 * Tudo só visual. Regra de legibilidade: nada volumoso entre 0,4 m e 2,3 m de altura longe das paredes,
 * para não camuflar jogadores na altura dos olhos.
 */

export type Sink = (g: THREE.BufferGeometry, f?: Finish) => void;
const col = new THREE.Color();
export const shade = (c: number, f: number) => { col.setHex(c).multiplyScalar(f); return col.getHex(); };
const _hsl = { h: 0, s: 0, l: 0 };
/** Reduz a saturação (o ACES realça demais tijolo e laranjas). */
export const desat = (c: number, k: number) => { col.setHex(c).getHSL(_hsl); col.setHSL(_hsl.h, _hsl.s * k, _hsl.l); return col.getHex(); };

/**
 * Caixa com as 12 arestas chanfradas (faces planas, visual facetado).
 * Faces grandes são subdivididas em blocos de até `seg` m (precisão em GPUs móveis).
 */
export function chamferBox(w: number, h: number, d: number, c: number, bottom = true, seg = 6): THREE.BufferGeometry {
  // peça pequena sem chanfro: caixa simples (12 triângulos em vez de 44)
  if (c <= 0) { const b = new THREE.BoxGeometry(w, h, d).toNonIndexed(); b.deleteAttribute('uv'); return b; }
  const hx = w / 2, hy = h / 2, hz = d / 2;
  c = Math.max(0.005, Math.min(c, hx * 0.45, hy * 0.45, hz * 0.45));
  const ix = hx - c, iy = hy - c, iz = hz - c;
  const P: number[] = [];
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3(), M = new THREE.Vector3();
  const tri = (a: number[], b: number[], cc: number[]) => {
    A.fromArray(a); B.fromArray(b); C.fromArray(cc);
    N.subVectors(B, A).cross(M.subVectors(C, A));
    M.copy(A).add(B).add(C);
    if (N.dot(M) < 0) P.push(...a, ...cc, ...b); else P.push(...a, ...b, ...cc);
  };
  const quad = (a: number[], b: number[], cc: number[], dd: number[]) => { tri(a, b, cc); tri(a, cc, dd); };
  /** quadrilátero subdividido: origem o, vetores u e v (cobre o→o+u→o+u+v→o+v) */
  const grid = (o: number[], u: number[], v: number[]) => {
    const nu = Math.max(1, Math.ceil(Math.hypot(...u) / seg)), nv = Math.max(1, Math.ceil(Math.hypot(...v) / seg));
    const at = (i: number, j: number) => [0, 1, 2].map((k) => o[k] + (u[k] * i) / nu + (v[k] * j) / nv);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) quad(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1));
  };
  // faces principais
  for (const s of [-1, 1]) {
    grid([s * hx, -iy, -iz], [0, 2 * iy, 0], [0, 0, 2 * iz]);
    if (s > 0 || bottom) grid([-ix, s * hy, -iz], [2 * ix, 0, 0], [0, 0, 2 * iz]);
    grid([-ix, -iy, s * hz], [2 * ix, 0, 0], [0, 2 * iy, 0]);
  }
  // chanfros das arestas
  for (const sa of [-1, 1]) for (const sb of [-1, 1]) {
    // X-Y (corre em z)
    if (sb > 0 || bottom) grid([sa * hx, sb * iy, -iz], [sa * -c, sb * c, 0], [0, 0, 2 * iz]);
    // X-Z (corre em y)
    grid([sa * hx, -iy, sb * iz], [sa * -c, 0, sb * c], [0, 2 * iy, 0]);
    // Y-Z (corre em x)
    if (sa > 0 || bottom) grid([-ix, sa * hy, sb * iz], [2 * ix, 0, 0], [0, sa * -c, sb * c]);
  }
  // cantos
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    if (sy < 0 && !bottom) continue;
    tri([sx * hx, sy * iy, sz * iz], [sx * ix, sy * hy, sz * iz], [sx * ix, sy * iy, sz * hz]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.computeVertexNormals(); // não indexada: normal por face (facetado)
  return g;
}

/**
 * Pinta por triângulo: variação leve de tom em cada faceta, base mais escura (AO falso) e topo mais claro.
 * `ao`: altura até onde a base escurece (0 = sem AO).
 */
export function paintFacets(g: THREE.BufferGeometry, color: number, rnd: () => number, jitter = 0.05, ao = 0) {
  g.computeBoundingBox();
  const minY = g.boundingBox!.min.y;
  const pos = g.getAttribute('position'), nrm = g.getAttribute('normal');
  const c = new Float32Array(pos.count * 3);
  const base = new THREE.Color(color);
  for (let i = 0; i < pos.count; i += 3) {
    const fj = 1 + (rnd() - 0.5) * 2 * jitter;
    for (let k = i; k < i + 3 && k < pos.count; k++) {
      let f = fj;
      const ny = nrm.getY(k);
      if (ny > 0.9) f *= 1.06;
      else if (ny > 0.3) f *= 1.1; // chanfro de cima pega mais luz: realça a borda
      if (ao > 0 && ny < 0.9) f *= 0.72 + 0.28 * Math.min(1, (pos.getY(k) - minY) / ao);
      c[k * 3] = base.r * f; c[k * 3 + 1] = base.g * f; c[k * 3 + 2] = base.b * f;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

export class Rich {
  constructor(private sink: Sink, public rnd: () => number) {}
  pick = <T,>(l: readonly T[]) => l[Math.floor(this.rnd() * l.length)];

  /** Caixa chanfrada pelo canto mínimo/máximo. */
  cbox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: number, o: { c?: number; f?: Finish; jitter?: number; ao?: number; bottom?: boolean } = {}) {
    const g = chamferBox(x1 - x0, y1 - y0, z1 - z0, o.c ?? 0.04, o.bottom ?? y0 > 0.01);
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    this.sink(paintFacets(g, color, this.rnd, o.jitter ?? 0.04, o.ao ?? 0), o.f);
  }

  /** Caixa centrada (cx, y0, cz), girada em Y. */
  piece(w: number, h: number, d: number, color: number, cx: number, y0: number, cz: number, rotY = 0, o: { c?: number; f?: Finish; rotX?: number; rotZ?: number } = {}) {
    const g = chamferBox(w, h, d, o.c ?? 0, true, 99);
    if (o.rotX) g.rotateX(o.rotX);
    if (o.rotZ) g.rotateZ(o.rotZ);
    g.translate(0, h / 2, 0);
    if (rotY) g.rotateY(rotY);
    g.translate(cx, y0, cz);
    this.sink(paintFacets(g, color, this.rnd, 0.04), o.f);
  }

  /** Malha qualquer (já posicionada) pintada por faceta. */
  mesh(g: THREE.BufferGeometry, color: number, f?: Finish, jitter = 0.06) {
    const n = g.index ? g.toNonIndexed() : g;
    if (n !== g) g.dispose();
    n.deleteAttribute('uv');
    n.computeVertexNormals();
    this.sink(paintFacets(n, color, this.rnd, jitter), f);
  }

  /** Vaso de barro (torno com poucos lados). */
  pot(x: number, z: number, s: number, color: number) {
    const pts = [[0, 0], [0.16, 0], [0.26, 0.12], [0.3, 0.3], [0.24, 0.48], [0.13, 0.56], [0.15, 0.64], [0, 0.64]].map(([r, y]) => new THREE.Vector2(r * s, y * s));
    const g = new THREE.LatheGeometry(pts, 7, this.rnd() * 6);
    g.translate(x, 0, z);
    this.mesh(g, color);
  }

  rock(x: number, y: number, z: number, r: number, color: number) {
    const g = new THREE.IcosahedronGeometry(r, 0);
    g.scale(1, 0.6 + this.rnd() * 0.3, 0.8 + this.rnd() * 0.4);
    g.rotateY(this.rnd() * 6);
    g.translate(x, y + r * 0.35, z);
    this.mesh(g, color, 'matte', 0.1);
  }
}

// ------------------------------------------------------------------ peças comuns
export type At = (t: number, out: number) => { x: number; z: number };

/** Ameias ao longo das bordas do topo; com gap/hVar vira ruína irregular. */
export function crenels(r: Rich, b: Box, o: { color: number; spacing?: number; hw?: number; depth?: number; h?: number; hVar?: number; gap?: number; f?: Finish }) {
  const w = b.max.x - b.min.x, d = b.max.z - b.min.z, top = b.max.y;
  const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;
  const alongX = w >= d, T = alongX ? d : w;
  const sp = o.spacing ?? 1.6, hw = o.hw ?? 0.34, dp = o.depth ?? 0.42, h0 = o.h ?? 0.32, hv = o.hVar ?? 0.12;
  const edge = (x0: number, z0: number, x1: number, z1: number, inward: [number, number]) => {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.floor(len / sp);
    for (let i = 0; i < n; i++) {
      if (o.gap && r.rnd() < o.gap) continue;
      const t = (i + 0.5) / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
      const mh = h0 + r.rnd() * hv;
      const ix = x + inward[0] * (dp / 2 - 0.05), iz = z + inward[1] * (dp / 2 - 0.05);
      const thin = !inward[0] && !inward[1];
      const ex = thin ? (alongX ? hw : T / 2 + 0.05) : inward[0] ? dp / 2 : hw, ez = thin ? (alongX ? T / 2 + 0.05 : hw) : inward[1] ? dp / 2 : hw;
      r.cbox(ix - ex, top, iz - ez, ix + ex, top + mh, iz + ez, o.color, { c: 0.08, f: o.f });
    }
  };
  if (T > 1.2) {
    edge(b.min.x, b.min.z, b.max.x, b.min.z, [0, 1]); edge(b.min.x, b.max.z, b.max.x, b.max.z, [0, -1]);
    edge(b.min.x, b.min.z, b.min.x, b.max.z, [1, 0]); edge(b.max.x, b.min.z, b.max.x, b.max.z, [-1, 0]);
  } else if (alongX) edge(b.min.x, cz, b.max.x, cz, [0, 0]);
  else edge(cx, b.min.z, cx, b.max.z, [0, 0]);
}

// ------------------------------------------------------------------ Sahel
const WOOD = 0x6b4a2c, WOOD_L = 0x8a6238, CLAY = 0xb5623a, LAMP = 0xffb35c;
const SHUTTERS = [0x2f7f8a, 0x3a6fb0, 0x9c3b2f, 0x4f8a4a];
const AWNINGS: [number, number][] = [[0xe9dcc0, 0xb8452f], [0xe9dcc0, 0x2f7f8a], [0xe9dcc0, 0xc98a1f]];

/** Parede alta do Sahel em camadas: rodapé, vigas de madeira (toron), cornija em degraus, ameias, janelas, toldos e lanternas. */
export function sahelWall(r: Rich, b: Box, theme: { cornice: number; sill: number }, walkable: (x: number, z: number) => boolean) {
  const w = b.max.x - b.min.x, h = b.max.y - b.min.y, d = b.max.z - b.min.z;
  const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;
  const top = b.max.y;
  // rodapé mais escuro, saliente
  r.cbox(b.min.x - 0.07, 0, b.min.z - 0.07, b.max.x + 0.07, 0.5, b.max.z + 0.07, shade(b.color, 0.78), { c: 0.05, bottom: false });
  // cornija em dois degraus
  r.cbox(b.min.x - 0.09, top - 0.32, b.min.z - 0.09, b.max.x + 0.09, top - 0.16, b.max.z + 0.09, theme.cornice, { c: 0.04 });
  r.cbox(b.min.x - 0.17, top - 0.16, b.min.z - 0.17, b.max.x + 0.17, top, b.max.z + 0.17, shade(theme.cornice, 1.04), { c: 0.05 });
  const alongX = w >= d;
  const L = alongX ? w : d, T = alongX ? d : w;
  crenels(r, b, { color: shade(b.color, 1.03) });
  if (L < 3) return;
  for (const side of [-1, 1]) {
    const fx = alongX ? 0 : side, fz = alongX ? side : 0;
    const px = alongX ? cx : side > 0 ? b.max.x : b.min.x;
    const pz = alongX ? (side > 0 ? b.max.z : b.min.z) : cz;
    const ry = alongX ? 0 : Math.PI / 2;
    // só decora a face que dá para área jogável ou visível (evita gastar polígonos dentro de blocos)
    if (!walkable(px + fx * 1.5, pz + fz * 1.5) && T > 4) continue;
    const at = (t: number, out: number) => ({ x: px + (alongX ? t : fx * out), z: pz + (alongX ? fz * out : t) });
    // vigas de madeira saindo da parede, em duas fileiras (cara de arquitetura sudano-saheliana)
    for (const y of [top - 0.75, top - 2.0]) {
      if (y < 2.4) continue;
      for (let t = -L / 2 + 0.6; t < L / 2 - 0.4; t += 1.5) {
        const p = at(t + (r.rnd() - 0.5) * 0.15, 0.16);
        r.piece(0.13, 0.13, 0.36 + r.rnd() * 0.1, WOOD, p.x, y, p.z, ry + Math.PI / 2);
      }
    }
    // janelas, toldos e lanternas em trechos de 4 m
    for (let s = -L / 2 + 2; s < L / 2 - 1.5; s += 4) {
      const roll = r.rnd();
      if (roll < 0.42) shutterWindow(r, at, s, ry, fx, fz, theme.sill);
      else if (roll < 0.58) sahelAwning(r, at, s, ry, fx + fz);
      else if (roll < 0.7) sahelLamp(r, at, s, ry);
    }
    // pedrinhas e vasos rentes à base
    for (let t = -L / 2 + 0.5; t < L / 2 - 0.5; t += 1.3) {
      const q = r.rnd();
      if (q < 0.18) { const p = at(t, 0.2); r.rock(p.x, 0, p.z, 0.1 + r.rnd() * 0.1, shade(b.color, 0.75)); }
      else if (q < 0.23) { const p = at(t, 0.3); r.pot(p.x, p.z, 0.8 + r.rnd() * 0.5, r.pick([CLAY, 0xc77a45, 0x9c4f2e])); }
    }
  }
}

/** Janela com moldura, verga, peitoril e venezianas abertas. */
export function shutterWindow(r: Rich, at: At, s: number, ry: number, fx: number, fz: number, sill: number,
  o: { y0?: number; wh?: number; shutters?: number[]; frame?: number; lintel?: number; pane?: number; paneF?: Finish; noShutters?: boolean } = {}) {
  const y0 = o.y0 ?? 2.45, wh = o.wh ?? 1.3, ww = 0.95;
  const WOOD_L = o.frame ?? 0x8a6238, WOOD = o.lintel ?? 0x6b4a2c;
  const p = at(s, 0.02), f = at(s, 0.06);
  r.piece(ww, wh, 0.04, o.pane ?? 0x1b2430, p.x, y0, p.z, ry, { f: o.paneF ?? 'satin' }); // vidro
  // moldura
  r.piece(ww + 0.16, 0.08, 0.08, WOOD_L, f.x, y0 + wh, f.z, ry);
  r.piece(ww + 0.16, 0.08, 0.08, WOOD_L, f.x, y0 - 0.08, f.z, ry);
  for (const e of [-1, 1]) { const q = at(s + e * (ww / 2 + 0.04), 0.06); r.piece(0.08, wh, 0.08, WOOD_L, q.x, y0, q.z, ry); }
  const m = at(s, 0.05); r.piece(0.05, wh, 0.05, WOOD_L, m.x, y0, m.z, ry);
  // verga e peitoril
  const v = at(s, 0.1); r.piece(ww + 0.6, 0.16, 0.2, WOOD, v.x, y0 + wh + 0.08, v.z, ry);
  const pe = at(s, 0.12); r.piece(ww + 0.3, 0.08, 0.24, sill, pe.x, y0 - 0.16, pe.z, ry);
  // venezianas abertas para fora (folha de 0,5 m girada ~65° a partir da parede)
  if (o.noShutters) return;
  const c = r.pick(o.shutters ?? SHUTTERS);
  const ax = fz !== 0 ? 1 : 0, az = fx !== 0 ? 1 : 0; // direção ao longo da parede
  const ang = 1.15;
  for (const e of [-1, 1]) {
    const hinge = at(s + e * (ww / 2 + 0.08), 0.04);
    const dx = e * ax * Math.cos(ang) + fx * Math.sin(ang), dz = e * az * Math.cos(ang) + fz * Math.sin(ang);
    const rot = Math.atan2(-dz, dx);
    const cx = hinge.x + dx * 0.25, cz = hinge.z + dz * 0.25;
    r.piece(0.5, wh, 0.035, c, cx, y0, cz, rot);
    for (let k = 1; k < 3; k++) r.piece(0.46, 0.03, 0.06, shade(c, 0.78), cx, y0 + (k * wh) / 3, cz, rot);
  }
}

function sahelAwning(r: Rich, at: At, s: number, ry: number, out: number) {
  const [c0, c1] = r.pick(AWNINGS);
  const width = 1.9, depth = 1.0, y = 3.0, tilt = 0.42 * out, n = 6;
  const run = depth * Math.cos(0.42), drop = depth * Math.sin(0.42);
  // listras: cada faixa é uma placa inclinada saindo da parede
  for (let i = 0; i < n; i++) {
    const t = s - width / 2 + (i + 0.5) * (width / n);
    const p = at(t, run / 2 + 0.02);
    r.piece(width / n + 0.005, 0.03, depth, i % 2 ? c1 : c0, p.x, y - drop / 2, p.z, ry, { rotX: tilt });
  }
  // franja na ponta
  const fr = at(s, run + 0.02);
  r.piece(width, 0.16, 0.03, c1, fr.x, y - drop - 0.16, fr.z, ry);
  // mãos-francesas
  for (const e of [-1, 1]) { const q = at(s + e * (width / 2 - 0.06), run * 0.45); r.piece(0.04, 0.04, run * 0.95, WOOD, q.x, y - drop - 0.35, q.z, ry, { rotX: -0.6 * out }); }
}

export function sahelLamp(r: Rich, at: At, s: number, ry: number, y = 2.85, glow = LAMP) {
  const arm = at(s, 0.18);
  r.piece(0.05, 0.05, 0.36, 0x2b2b2b, arm.x, y + 0.42, arm.z, ry + Math.PI / 2, { f: 'metal' });
  const l = at(s, 0.34);
  r.piece(0.24, 0.05, 0.24, 0x2b2b2b, l.x, y + 0.36, l.z, ry, { f: 'metal' });
  r.piece(0.2, 0.32, 0.2, glow, l.x, y + 0.04, l.z, ry, { f: 'emit', c: 0.03 });
  r.piece(0.24, 0.04, 0.24, 0x2b2b2b, l.x, y, l.z, ry, { f: 'metal' });
}

/** Caixote de madeira: corpo chanfrado com quadro saliente nas arestas e tábua diagonal. */
export function richCrate(r: Rich, b: Box) {
  const s = Math.min(b.max.x - b.min.x, b.max.z - b.min.z), t = Math.max(0.05, s * 0.075);
  const body = shade(b.color, 1.05), frame = shade(b.color, 0.72);
  r.cbox(b.min.x + 0.02, b.min.y, b.min.z + 0.02, b.max.x - 0.02, b.max.y - 0.02, b.max.z - 0.02, body, { c: 0.02 });
  const { min, max } = b;
  // 4 colunas e 8 travessas
  for (const x of [min.x, max.x - t]) for (const z of [min.z, max.z - t]) r.cbox(x, min.y, z, x + t, max.y, z + t, frame, { c: 0 });
  for (const y of [min.y, max.y - t]) {
    for (const z of [min.z, max.z - t]) r.cbox(min.x, y, z, max.x, y + t, z + t, frame, { c: 0 });
    for (const x of [min.x, max.x - t]) r.cbox(x, y, min.z, x + t, y + t, max.z, frame, { c: 0 });
  }
  // tábua diagonal em duas faces
  const h = max.y - min.y, diag = Math.hypot(s - 2 * t, h - 2 * t), ang = Math.atan2(h - 2 * t, s - 2 * t);
  const cy = (min.y + max.y) / 2;
  for (const z of [min.z - 0.005, max.z + 0.005 - 0.03]) {
    const g = chamferBox(diag, t * 0.9, 0.03, 0.01);
    g.rotateZ(ang);
    g.translate((min.x + max.x) / 2, cy, z + 0.015);
    r.mesh(g, frame, 'matte', 0.03);
  }
}

/** Dunas facetadas fora da área jogável (lá dentro o chão continua plano). */
export function duneGround(map: MapData, color: number, r: Rich) {
  const g = new THREE.PlaneGeometry(500, 500, 60, 60);
  g.rotateX(-Math.PI / 2);
  const pos = g.getAttribute('position');
  const b = map.bounds;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const dx = Math.max(b.x0 - x, x - b.x1, 0), dz = Math.max(b.z0 - z, z - b.z1, 0);
    const out = Math.hypot(dx, dz);
    const k = THREE.MathUtils.smoothstep(out, 3, 30);
    const n = Math.sin(x * 0.045 + Math.cos(z * 0.03) * 2) * 0.5 + Math.sin(z * 0.06 + x * 0.02) * 0.35 + Math.sin((x + z) * 0.11) * 0.15;
    pos.setY(i, -0.05 + k * (2.2 + n * 2.6) + k * k * 4);
  }
  r.mesh(g, color, 'matte', 0.07);
}
