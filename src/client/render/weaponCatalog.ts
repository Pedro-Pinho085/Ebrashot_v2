import * as THREE from 'three';
import type { WeaponId } from '../../shared/weapons';
import { buildHD } from './guns';

/**
 * Catálogo de armas de fogo procedurais (low poly), modeladas a partir da silhueta das armas reais.
 * Convenção igual a buildWeapon: frente = -Z, origem = empunhadura (mão direita), Y para cima.
 *
 * A peça base é o "perfil lateral": um polígono (z, y) extrudado na largura da peça. Com ele
 * coronhas, receptores, carregadores curvos e guarda-matos ficam fiéis com pouquíssimos polígonos.
 */

/** Subconjunto do GeoBuilder usado aqui (evita import circular com models.ts). */
export interface Geo {
  /** peças já adicionadas (geometrias em espaço da arma) */
  readonly parts: THREE.BufferGeometry[];
  add(geo: THREE.BufferGeometry, color: number, pos: [number, number, number], rot?: [number, number, number], scl?: [number, number, number]): Geo;
  box(w: number, h: number, d: number, color: number, pos: [number, number, number], rot?: [number, number, number]): Geo;
  cylZ(r: number, len: number, color: number, pos: [number, number, number], seg?: number, r2?: number): Geo;
  cylY(r: number, len: number, color: number, pos: [number, number, number], seg?: number, r2?: number): Geo;
}

export interface BuildCtx {
  g: Geo; // corpo
  mg: Geo; // carregador (anima na recarga)
  sg: Geo; // ferrolho/slide/alavanca (anima no tiro)
  muzzle: THREE.Object3D;
  support: THREE.Vector3; // mão esquerda
  grip: THREE.Vector3; // centro da mão direita na empunhadura
  setMag(p: [number, number, number]): void;
  setSlide(p: [number, number, number]): void;
}

const K = {
  black: 0x1b1c1e, metalDark: 0x26282b, metal: 0x474c52, metalLight: 0x6a7077, polymer: 0x2a2c30, polyGray: 0x3d4045,
  upper: 0x303337, wood: 0x8a4a1e, woodLight: 0xa9612a, woodDark: 0x5e3416, bakelite: 0x6a2a18,
  olive: 0x4f5a33, oliveDark: 0x3c4527, awp: 0x56663a, awpDark: 0x3f4c2a, tan: 0xa8916a, tanDark: 0x7d6b4b,
  silver: 0xb9bdc3, chrome: 0xd8dade, lens: 0x2d6fb3, amber: 0x8a6d2c, smoke: 0x55595e, yellow: 0xd9b200,
  green: 0x4a5a3a, brass: 0xb08d3c, red: 0xc03030,
};

// ------------------------------------------------------------------ primitivas
type V2 = [number, number];

/** Peça extrudada a partir do perfil lateral: pontos (z, y), espessura w em X, furos opcionais. */
export function side(g: Geo, pts: V2[], w: number, col: number, x = 0, holes: V2[][] = []) {
  const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  for (const h of holes) s.holes.push(new THREE.Path(h.map(([z, y]) => new THREE.Vector2(z, y))));
  // chanfro nas bordas (pega luz e tira a cara de "papelão"); pequeno o bastante para não deformar peças finas
  let z0 = Infinity, z1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [z, y] of pts) { z0 = Math.min(z0, z); z1 = Math.max(z1, z); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const b = holes.length ? 0 : Math.min(0.0011, w * 0.15, Math.min(z1 - z0, y1 - y0) * 0.05);
  const bevel = b > 0.0003;
  const depth = bevel ? w - 2 * b : w;
  const ex = new THREE.ExtrudeGeometry(s, bevel
    ? { depth, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 1, curveSegments: 1 }
    : { depth, bevelEnabled: false, curveSegments: 1 });
  ex.translate(0, 0, -depth / 2);
  // girar -90° em Y leva o X do perfil para o Z da arma
  g.add(ex, col, [x, 0, 0], [0, -Math.PI / 2, 0]);
}

/** Caixa entre y0..y1 e z0..z1. */
function bz(g: Geo, w: number, y0: number, y1: number, z0: number, z1: number, col: number, x = 0) {
  g.box(w, y1 - y0, z1 - z0, col, [x, (y0 + y1) / 2, (z0 + z1) / 2]);
}

/** Cilindro ao longo de Z entre z0 (frente, raio r) e z1 (trás, raio rb). */
function cz(g: Geo, r: number, z0: number, z1: number, y: number, col: number, seg = 8, rb = r, x = 0) {
  g.cylZ(r, z1 - z0, col, [x, y, (z0 + z1) / 2], seg, rb);
}

/** Trilho picatinny com dentes. */
function rail(g: Geo, z0: number, z1: number, y: number, w = 0.022, col = K.black) {
  bz(g, w, y, y + 0.006, z0, z1, col);
  const n = Math.max(1, Math.floor((z1 - z0) / 0.017));
  const step = (z1 - z0) / n;
  for (let i = 0; i < n; i++) bz(g, w * 1.08, y + 0.006, y + 0.0105, z0 + i * step + step * 0.2, z0 + i * step + step * 0.75, col);
}

/** Empunhadura de pistola (pistol grip) com leve dedeira. Topo em (z..z+d, y), base deslocada para trás em s. */
function pgrip(g: Geo, col: number, o: { z?: number; y?: number; d?: number; h?: number; s?: number; w?: number } = {}) {
  const z = o.z ?? 0.008, y = o.y ?? -0.006, d = o.d ?? 0.046, h = o.h ?? 0.105, s = o.s ?? 0.04, w = o.w ?? 0.033;
  side(g, [[z, y], [z + d, y], [z + d + s, y - h + 0.01], [z + d + s - 0.01, y - h], [z + s, y - h], [z + s * 0.5 - 0.005, y - h * 0.52], [z + s * 0.3, y - h * 0.4], [z + 0.002, y - h * 0.15]], w, col);
}

/** Guarda-mato (em L, aberto) + gatilho. zf = frente, zb = trás, y = base do receptor. */
function tguard(g: Geo, col: number, zf: number, zb: number, y: number, depth = 0.034, w = 0.011) {
  side(g, [[zf - 0.004, y], [zf + 0.004, y], [zf + 0.009, y - depth + 0.006], [zb, y - depth + 0.006], [zb, y - depth], [zf + 0.002, y - depth], [zf - 0.005, y - depth + 0.009]], w, col);
  const tz = zf + (zb - zf) * 0.55;
  side(g, [[tz - 0.003, y], [tz + 0.004, y], [tz + 0.009, y - depth * 0.62], [tz + 0.005, y - depth * 0.66], [tz + 0.001, y - depth * 0.35]], 0.006, K.metalDark);
}

/**
 * Carregador (perfil). d = profundidade no topo, len = comprimento, curve = avanço da base
 * (banana do AK > 0; negativo inclina para trás). Origem = topo (entra no receptor).
 */
function magCurve(mg: Geo, o: { d: number; len: number; curve?: number; w?: number; col: number; plate?: number }) {
  const { d, len } = o, c = o.curve ?? 0, w = o.w ?? 0.03, h = d / 2;
  const fb: V2 = [-h - c, -len + c * 0.45], bb: V2 = [h - c * 1.05, -len - c * 0.15];
  side(mg, [[h, 0.012], [-h, 0.012], [-h - c * 0.3, -len * 0.5 + c * 0.1], fb, bb, [h - c * 0.33, -len * 0.5]], w, o.col);
  // base do carregador (perpendicular à curva)
  const dz = bb[0] - fb[0], dy = bb[1] - fb[1];
  mg.box(w + 0.004, 0.01, Math.hypot(dz, dy) + 0.008, o.plate ?? o.col, [0, (fb[1] + bb[1]) / 2 - 0.004, (fb[0] + bb[0]) / 2], [Math.atan2(-dy, dz), 0, 0]);
}

/** Luneta: tubo, sino da objetiva, ocular, torres e anéis apoiados em baseY. */
function scope(g: Geo, zc: number, y: number, len: number, r: number, baseY: number, col = K.black) {
  const ro = r * 1.5, re = r * 1.3;
  cz(g, r, zc - len * 0.3, zc + len * 0.3, y, col, 10);
  cz(g, ro, zc - len * 0.38, zc - len * 0.3, y, col, 10, r);
  cz(g, ro, zc - len * 0.5, zc - len * 0.38, y, col, 10);
  cz(g, r, zc + len * 0.3, zc + len * 0.4, y, col, 10, re);
  cz(g, re, zc + len * 0.4, zc + len * 0.5, y, col, 10);
  cz(g, ro * 0.86, zc - len * 0.5 - 0.003, zc - len * 0.5, y, K.lens, 10);
  cz(g, re * 0.8, zc + len * 0.5, zc + len * 0.5 + 0.003, y, K.lens, 10);
  // torres de elevação e deriva
  g.cylY(r * 0.5, r * 0.9, col, [0, y + r * 1.25, zc], 8);
  g.add(new THREE.CylinderGeometry(r * 0.5, r * 0.5, r * 0.9, 8), col, [r * 1.25, y, zc], [0, 0, Math.PI / 2]);
  for (const dz of [-len * 0.2, len * 0.2]) {
    cz(g, r * 1.15, zc + dz - 0.008, zc + dz + 0.008, y, col, 10);
    if (y - r > baseY) bz(g, 0.018, baseY, y - r * 0.6, zc + dz - 0.011, zc + dz + 0.011, col);
  }
}

/** Ferrolho de fuzil de precisão: capa traseira + alavanca inclinada com bola (no sg, anima no tiro). */
function boltHandle(sg: Geo) {
  sg.cylZ(0.013, 0.03, K.metal, [0, 0, 0.01], 8);
  sg.add(new THREE.CylinderGeometry(0.0055, 0.0055, 0.045, 6), K.metal, [0.034, -0.012, 0], [0, 0, 0.96]);
  sg.add(new THREE.SphereGeometry(0.012, 7, 5), K.metalDark, [0.056, -0.027, 0]);
}

// ------------------------------------------------------------------ pistolas
interface PistolSpec {
  L: number; h?: number; w?: number;
  slide: number; frame: number; grip?: number; panel?: number; magBase?: number;
  hammer?: boolean; rail?: boolean; nose?: 'square' | 'round' | 'taper'; openTop?: boolean;
  slant?: number; gripH?: number;
}

/** Pistola semiautomática: ferrolho (anima), armação, empunhadura, guarda-mato, cão e carregador. Retorna o z da boca. */
function pistol(c: BuildCtx, o: PistolSpec): number {
  const { L } = o, h = o.h ?? 0.034, w = o.w ?? 0.029, t = h / 2, hz = L / 2;
  const sy = 0.022 + t, zr = 0.036, zc = zr - hz;
  const s = o.slant ?? 0.026, gh = o.gripH ?? 0.1;
  const nose = o.nose ?? 'square';
  const ch = nose === 'round' ? 0.01 : nose === 'taper' ? 0.007 : 0.004;
  const fl = nose === 'taper' ? 0.008 : 0;
  const sg = c.sg;
  // ferrolho (perfil); Beretta tem o topo aberto mostrando o cano
  const top: V2[] = o.openTop
    ? [[-L * 0.08, t], [-L * 0.14, t - 0.012], [-hz + 0.006, t - 0.012], [-hz, t - 0.012 - ch * 0.5]]
    : [[-hz + ch, t], [-hz, t - ch]];
  side(sg, [[-hz + fl, -t], [hz, -t], [hz, t - 0.004], [hz - 0.005, t], ...top], w, o.slide);
  const by = o.openTop ? t - 0.013 : -0.002;
  if (o.openTop) cz(sg, 0.0085, -hz - 0.002, -L * 0.1, by, K.metalDark, 8);
  // serrilhas traseiras, janela de ejeção (lado direito) e miras
  for (let i = 0; i < 5; i++) sg.box(w + 0.002, h * 0.62, 0.0022, K.black, [0, -t * 0.25, hz - 0.01 - i * 0.0055]);
  sg.box(0.003, h * 0.42, L * 0.2, K.black, [w / 2, t * 0.38, hz - L * 0.42]);
  sg.box(0.0055, 0.007, 0.007, K.black, [w * 0.27, t + 0.0035, hz - 0.012]);
  sg.box(0.0055, 0.007, 0.007, K.black, [-w * 0.27, t + 0.0035, hz - 0.012]);
  sg.box(0.004, 0.007, 0.006, K.black, [0, (o.openTop ? t - 0.012 : t) + 0.0035, -hz + 0.01]);
  sg.cylZ(0.0062, 0.003, K.black, [0, by, -hz - 0.0012], 8);
  c.setSlide([0, sy, zc]);
  // armação com cauda de castor
  const fz = zc - hz + (o.openTop ? 0.02 : 0.012);
  side(c.g, [[fz, 0.023], [zr + 0.002, 0.023], [zr + 0.007, 0.016], [zr + 0.002, 0.008], [zr - 0.006, 0.002], [fz + 0.012, 0.002], [fz, 0.01]], w * 0.94, o.frame);
  if (o.rail) for (let i = 0; i < 3; i++) c.g.box(w * 0.7, 0.004, 0.006, K.black, [0, 0.0, fz + 0.014 + i * 0.012]);
  // empunhadura (+ placas laterais)
  const gc = o.grip ?? o.frame;
  side(c.g, [[-0.014, 0.006], [zr - 0.002, 0.006], [zr - 0.002 + s, -gh + 0.006], [zr - 0.006 + s, -gh], [-0.01 + s, -gh], [-0.012 + s * 0.5, -gh * 0.5], [-0.016, -0.014]], w, gc);
  if (o.panel !== undefined) side(c.g, [[-0.008, -0.008], [zr - 0.008, -0.008], [zr - 0.008 + s * 0.88, -gh + 0.016], [-0.004 + s * 0.88, -gh + 0.016]], w + 0.004, o.panel);
  tguard(c.g, o.frame, -0.064, -0.014, 0.004, 0.03, 0.011);
  if (o.hammer) side(c.g, [[zr - 0.004, 0.022], [zr + 0.004, 0.022], [zr + 0.014, 0.036], [zr + 0.008, 0.04]], 0.008, K.metalDark);
  // carregador (corpo escondido na empunhadura + base)
  side(c.mg, [[-0.008, 0.0], [zr - 0.01, 0.0], [zr - 0.01 + s, -gh + 0.004], [-0.008 + s, -gh + 0.004]], w * 0.72, K.black);
  side(c.mg, [[-0.012 + s, -gh + 0.003], [zr - 0.002 + s, -gh + 0.003], [zr + s, -gh - 0.008], [-0.01 + s, -gh - 0.008]], w + 0.002, o.magBase ?? gc);
  c.setMag([0, 0, 0]);
  const mz = zc - hz - 0.002;
  c.muzzle.position.set(0, sy + by, mz);
  c.support.set(0, -0.06, 0.01);
  c.grip.set(0, -0.034, 0.016 + s * 0.3);
  return mz;
}

function deagle(c: BuildCtx) {
  const g = c.g;
  // armação
  side(g, [[-0.15, 0.027], [0.046, 0.027], [0.058, 0.015], [0.048, 0.004], [-0.13, 0.002], [-0.15, 0.012]], 0.034, K.silver);
  // cano fixo de seção triangular (marca registrada da Desert Eagle) + trilho no topo
  g.add(new THREE.CylinderGeometry(0.03, 0.03, 0.175, 3), K.silver, [0, 0.056, -0.1575], [Math.PI / 2, 0, 0], [0.62, 1, 1]);
  rail(g, -0.245, -0.075, 0.069, 0.012, K.silver);
  g.cylZ(0.0075, 0.003, K.black, [0, 0.052, -0.2465], 8);
  bz(g, 0.004, 0.0795, 0.087, -0.24, -0.232, K.black); // massa de mira
  // ferrolho (parte traseira)
  const sg = c.sg;
  side(sg, [[-0.062, -0.024], [0.062, -0.024], [0.062, 0.02], [0.056, 0.026], [-0.058, 0.026], [-0.062, 0.02]], 0.037, K.silver);
  for (let i = 0; i < 6; i++) sg.box(0.039, 0.03, 0.0026, K.metal, [0, -0.002, 0.052 - i * 0.006]);
  sg.box(0.003, 0.016, 0.035, K.black, [0.0185, 0.008, -0.02]);
  sg.box(0.006, 0.008, 0.008, K.black, [0.011, 0.03, 0.052]);
  sg.box(0.006, 0.008, 0.008, K.black, [-0.011, 0.03, 0.052]);
  c.setSlide([0, 0.05, -0.014]);
  // empunhadura grande
  side(g, [[-0.016, 0.006], [0.042, 0.006], [0.072, -0.106], [0.066, -0.114], [0.016, -0.114], [-0.002, -0.06], [-0.018, -0.014]], 0.037, K.polymer);
  tguard(g, K.silver, -0.07, -0.016, 0.004, 0.032, 0.012);
  side(g, [[0.04, 0.025], [0.048, 0.025], [0.06, 0.04], [0.053, 0.045]], 0.009, K.metalDark);
  side(c.mg, [[-0.01, 0.0], [0.034, 0.0], [0.062, -0.104], [0.018, -0.104]], 0.026, K.black);
  side(c.mg, [[0.014, -0.106], [0.068, -0.106], [0.07, -0.118], [0.016, -0.118]], 0.038, K.polymer);
  c.setMag([0, 0, 0]);
  c.muzzle.position.set(0, 0.052, -0.248);
  c.support.set(0, -0.065, 0.015);
  c.grip.set(0, -0.036, 0.02);
}

function r8(c: BuildCtx) {
  const g = c.g, col = K.metalDark;
  // armação: tira superior, base, escudo traseiro e frente
  bz(g, 0.03, 0.066, 0.075, -0.075, 0.03, col);
  bz(g, 0.03, 0.006, 0.022, -0.075, 0.03, col);
  side(g, [[0.004, 0.006], [0.03, 0.006], [0.04, 0.03], [0.034, 0.075], [0.004, 0.075]], 0.032, col);
  bz(g, 0.03, 0.006, 0.075, -0.075, -0.058, col);
  // tambor de 6 câmaras
  cz(g, 0.03, -0.056, 0.002, 0.044, K.metal, 6);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    g.cylZ(0.0055, 0.002, K.black, [Math.cos(a) * 0.019, 0.044 + Math.sin(a) * 0.019, -0.0572], 6);
  }
  // cano com sobrecano ventilado e trilho
  cz(g, 0.012, -0.245, -0.075, 0.054, col, 8);
  side(g, [[-0.245, 0.03], [-0.075, 0.03], [-0.075, 0.054], [-0.245, 0.054], [-0.25, 0.042]], 0.021, col);
  bz(g, 0.012, 0.066, 0.071, -0.24, -0.075, K.metal);
  g.cylZ(0.006, 0.003, K.black, [0, 0.054, -0.2465], 8);
  // empunhadura arredondada de madeira
  side(g, [[-0.002, 0.008], [0.036, 0.008], [0.068, -0.06], [0.07, -0.088], [0.054, -0.102], [0.024, -0.098], [0.012, -0.06], [-0.006, -0.012]], 0.035, K.woodDark);
  tguard(g, col, -0.04, -0.002, 0.006, 0.03, 0.011);
  // cão (anima no tiro)
  side(c.sg, [[-0.004, -0.012], [0.006, -0.012], [0.017, 0.01], [0.012, 0.017], [0.003, 0.008]], 0.008, K.metal);
  c.setSlide([0, 0.06, 0.034]);
  c.muzzle.position.set(0, 0.054, -0.248);
  c.support.set(0, -0.06, 0.01);
  c.grip.set(0, -0.034, 0.03);
}

function tec9(c: BuildCtx) {
  const g = c.g;
  // receptor quadrado com janela de ejeção
  side(g, [[-0.17, 0.062], [0.07, 0.062], [0.08, 0.048], [0.075, 0.0], [-0.04, 0.0], [-0.06, 0.006], [-0.17, 0.008]], 0.036, K.polyGray);
  bz(g, 0.003, 0.03, 0.05, -0.08, -0.02, K.black, 0.018);
  // capa do cano perfurada
  cz(g, 0.018, -0.3, -0.17, 0.034, K.metalDark, 8);
  for (let i = 0; i < 4; i++) bz(g, 0.038, 0.03, 0.04, -0.285 + i * 0.03, -0.272 + i * 0.03, K.black);
  cz(g, 0.009, -0.325, -0.3, 0.034, K.metal, 6);
  bz(g, 0.004, 0.052, 0.064, -0.29, -0.282, K.black);
  bz(g, 0.024, 0.062, 0.07, 0.045, 0.062, K.black);
  // alavanca de manejo (lado esquerdo, anima)
  c.sg.box(0.014, 0.012, 0.016, K.metal, [0, 0, 0]);
  c.setSlide([-0.025, 0.045, 0.02]);
  pgrip(g, K.polymer, { z: -0.002, y: 0.002, d: 0.046, h: 0.1, s: 0.022, w: 0.034 });
  tguard(g, K.polyGray, -0.062, -0.002, 0.0, 0.034);
  // poço do carregador à frente do gatilho
  bz(g, 0.032, -0.03, 0.002, -0.13, -0.074, K.polyGray);
  magCurve(c.mg, { d: 0.046, len: 0.17, curve: 0.006, w: 0.026, col: K.metalDark });
  c.setMag([0, -0.03, -0.102]);
  c.muzzle.position.set(0, 0.034, -0.327);
  c.grip.set(0, -0.034, 0.028);
  c.support.set(0, -0.09, -0.1);
}

// ------------------------------------------------------------------ fuzis
/** Monta USP-S/M4A1-S sem o silenciador (o jogador tirou com o botão direito). */
let noSuppressor = false;
/** O silenciador está montado na arma que está sendo construída agora? */
export const suppressorOn = () => !noSuppressor;
export function setNoSuppressor(v: boolean) { noSuppressor = v; }

/** Família AR-15: M4A4 (guarda-mão com trilhos) e M4A1-S (guarda-mão fino + supressor). */
function ar15(c: BuildCtx, suppressed: boolean) {
  const g = c.g, by = 0.06;
  // receptor inferior com poço do carregador
  side(g, [[0.075, 0.033], [-0.136, 0.033], [-0.142, -0.042], [-0.058, -0.046], [-0.052, -0.012], [0.06, -0.006], [0.075, 0.006]], 0.046, K.metalDark);
  bz(g, 0.004, -0.004, 0.006, -0.03, -0.015, K.metal, 0.024); // seletor
  bz(g, 0.004, 0.0, 0.012, -0.062, -0.052, K.metal, 0.024); // retém do carregador
  // receptor superior flat-top
  side(g, [[0.075, 0.033], [0.075, 0.084], [0.068, 0.088], [-0.152, 0.088], [-0.152, 0.033]], 0.044, K.upper);
  rail(g, -0.152, 0.072, 0.088);
  bz(g, 0.003, 0.048, 0.07, -0.058, 0.002, K.black, 0.0225); // janela de ejeção
  g.cylZ(0.009, 0.03, K.upper, [0.026, 0.07, 0.04], 6); // assistente de fechamento
  bz(g, 0.02, 0.098, 0.118, 0.04, 0.058, K.black); // alça de mira rebatível
  // alavanca de manejo em T (puxada no fim da recarga)
  c.sg.box(0.038, 0.008, 0.014, K.black, [0, 0, 0]);
  c.sg.box(0.012, 0.007, 0.03, K.black, [0, -0.001, -0.02]);
  c.setSlide([0, 0.083, 0.082]);
  // empunhadura A2 e guarda-mato
  pgrip(g, K.polymer, { z: 0.004, y: -0.006, d: 0.044, h: 0.105, s: 0.04, w: 0.032 });
  tguard(g, K.metalDark, -0.048, 0.006, -0.006, 0.034, 0.012);
  // tubo do amortecedor e coronha retrátil
  cz(g, 0.017, 0.075, 0.265, by, K.black, 8);
  side(g, [[0.15, 0.084], [0.29, 0.084], [0.302, 0.074], [0.302, -0.038], [0.288, -0.044], [0.215, 0.012], [0.162, 0.034], [0.15, 0.04]], 0.044, K.polymer);
  bz(g, 0.047, -0.042, 0.078, 0.3, 0.312, K.black);
  // carregador STANAG levemente curvo
  magCurve(c.mg, { d: 0.058, len: 0.165, curve: 0.022, w: 0.028, col: K.metal });
  c.setMag([0, -0.036, -0.1]);
  // guarda-mão
  const ge = suppressed ? -0.36 : -0.38;
  if (!suppressed) {
    bz(g, 0.054, 0.034, 0.088, ge, -0.152, K.polymer);
    rail(g, ge, -0.158, 0.088);
    bz(g, 0.006, 0.048, 0.072, ge + 0.01, -0.165, K.black, 0.029);
    bz(g, 0.006, 0.048, 0.072, ge + 0.01, -0.165, K.black, -0.029);
    bz(g, 0.022, 0.024, 0.034, ge + 0.01, -0.165, K.black);
  } else {
    cz(g, 0.029, ge, -0.152, by, K.polymer, 8);
    for (let i = 0; i < 4; i++) bz(g, 0.06, by - 0.006, by + 0.006, ge + 0.03 + i * 0.04, ge + 0.048 + i * 0.04, K.black);
  }
  cz(g, 0.033, -0.164, -0.152, by, K.black, 8); // anel delta
  // cano, bloco de gases com massa de mira em "A"
  cz(g, 0.0105, suppressed ? -0.5 : -0.6, ge, by, K.metalDark, 8);
  side(g, [[-0.398, by - 0.012], [-0.432, by - 0.012], [-0.426, by + 0.02], [-0.42, by + 0.06], [-0.41, by + 0.06], [-0.402, by + 0.02]], 0.015, K.black);
  if (suppressed && noSuppressor) {
    cz(g, 0.013, -0.52, -0.5, by, K.metalDark, 8); // rosca do supressor
    c.muzzle.position.set(0, by, -0.522);
  } else if (suppressed) {
    cz(g, 0.021, -0.73, -0.5, by, K.black, 10);
    cz(g, 0.015, -0.735, -0.73, by, K.metalDark, 10);
    c.muzzle.position.set(0, by, -0.736);
  } else {
    cz(g, 0.014, -0.648, -0.6, by, K.black, 6);
    c.muzzle.position.set(0, by, -0.65);
  }
  c.support.set(0, by - 0.045, -0.29);
}

function ak47(c: BuildCtx) {
  const g = c.g, by = 0.045;
  // receptor estampado + tampa
  side(g, [[0.1, 0.058], [0.1, 0.0], [0.06, -0.008], [-0.235, -0.008], [-0.242, 0.0], [-0.242, 0.058]], 0.05, K.metalDark);
  side(g, [[0.106, 0.058], [0.1, 0.071], [-0.18, 0.074], [-0.2, 0.058]], 0.046, K.metal);
  bz(g, 0.04, 0.055, 0.078, -0.255, -0.2, K.metalDark); // bloco da alça de mira
  bz(g, 0.022, 0.078, 0.084, -0.24, -0.18, K.metal);
  side(g, [[0.066, 0.042], [-0.1, 0.048], [-0.1, 0.038], [0.06, 0.032]], 0.004, K.metal, 0.027); // seletor longo
  // alavanca de manejo (direita, anima no tiro)
  c.sg.box(0.02, 0.01, 0.014, K.metal, [0, 0, 0]);
  c.sg.box(0.012, 0.016, 0.016, K.metal, [0.01, 0, -0.002]);
  c.setSlide([0.034, 0.05, -0.05]);
  // empunhadura de baquelite e guarda-mato
  side(g, [[0.012, -0.006], [0.058, -0.006], [0.1, -0.112], [0.092, -0.12], [0.055, -0.12], [0.03, -0.06], [0.012, -0.02]], 0.034, K.bakelite);
  tguard(g, K.metal, -0.045, 0.012, -0.008, 0.036, 0.012);
  // carregador banana
  magCurve(c.mg, { d: 0.07, len: 0.225, curve: 0.1, w: 0.032, col: K.metalDark });
  c.setMag([0, -0.008, -0.088]);
  // guarda-mão inferior e superior de madeira
  side(g, [[-0.242, 0.052], [-0.445, 0.052], [-0.445, 0.01], [-0.43, -0.012], [-0.258, -0.012], [-0.242, 0.002]], 0.062, K.wood);
  for (let i = 0; i < 3; i++) bz(g, 0.064, 0.004, 0.008, -0.42 + i * 0.05, -0.39 + i * 0.05, K.woodDark);
  bz(g, 0.066, -0.004, 0.058, -0.458, -0.445, K.metal);
  side(g, [[-0.25, 0.062], [-0.425, 0.062], [-0.425, 0.086], [-0.41, 0.097], [-0.265, 0.097], [-0.25, 0.086]], 0.042, K.woodLight);
  // tubo de gases, bloco, cano, massa de mira e vareta
  cz(g, 0.011, -0.5, -0.425, 0.083, K.metal, 8);
  side(g, [[-0.5, 0.03], [-0.48, 0.03], [-0.48, 0.096], [-0.515, 0.09], [-0.515, 0.058]], 0.03, K.metalDark);
  cz(g, 0.011, -0.78, -0.242, by, K.metalDark, 8);
  bz(g, 0.03, 0.03, 0.06, -0.735, -0.7, K.metalDark);
  bz(g, 0.004, 0.058, 0.098, -0.73, -0.708, K.metalDark, 0.012);
  bz(g, 0.004, 0.058, 0.098, -0.73, -0.708, K.metalDark, -0.012);
  bz(g, 0.003, 0.058, 0.09, -0.722, -0.716, K.black);
  cz(g, 0.003, -0.73, -0.46, 0.024, K.metal, 4);
  // freio de boca inclinado (AKM)
  side(g, [[-0.78, by - 0.016], [-0.822, by - 0.016], [-0.814, by + 0.016], [-0.78, by + 0.016]], 0.03, K.metal);
  // coronha de madeira e soleira
  side(g, [[0.1, 0.056], [0.38, 0.024], [0.385, -0.105], [0.29, -0.078], [0.13, -0.018], [0.1, -0.01]], 0.046, K.wood);
  side(g, [[0.38, 0.027], [0.392, 0.025], [0.397, -0.108], [0.385, -0.108]], 0.05, K.metalDark);
  c.muzzle.position.set(0, by, -0.825);
  c.support.set(0, 0.0, -0.34);
}

function galil(c: BuildCtx) {
  const g = c.g, by = 0.045;
  side(g, [[0.085, 0.062], [0.085, 0.0], [0.05, -0.008], [-0.24, -0.008], [-0.245, 0.0], [-0.245, 0.064]], 0.054, K.metalDark);
  side(g, [[0.088, 0.062], [0.082, 0.074], [-0.19, 0.076], [-0.21, 0.062]], 0.048, K.metal);
  bz(g, 0.032, 0.074, 0.098, 0.05, 0.075, K.metalDark); // alça de mira em L
  side(g, [[0.06, 0.04], [-0.08, 0.046], [-0.08, 0.036], [0.055, 0.03]], 0.004, K.metal, 0.029);
  // alavanca de manejo dobrada para cima (marca do Galil)
  c.sg.box(0.014, 0.01, 0.014, K.metal, [0, 0, 0]);
  c.sg.box(0.008, 0.034, 0.012, K.metal, [0.008, 0.016, 0]);
  c.setSlide([0.034, 0.048, -0.08]);
  pgrip(g, K.polymer, { z: 0.008, y: -0.008, d: 0.046, h: 0.105, s: 0.04, w: 0.034 });
  tguard(g, K.metalDark, -0.045, 0.01, -0.008, 0.036, 0.012);
  magCurve(c.mg, { d: 0.07, len: 0.19, curve: 0.07, w: 0.032, col: K.metalDark });
  c.setMag([0, -0.008, -0.09]);
  // guarda-mão de polímero ventilado
  side(g, [[-0.245, 0.078], [-0.46, 0.078], [-0.46, 0.005], [-0.44, -0.015], [-0.262, -0.015], [-0.245, 0.0]], 0.058, K.polymer);
  for (let i = 0; i < 4; i++) bz(g, 0.06, 0.03, 0.044, -0.43 + i * 0.045, -0.405 + i * 0.045, K.black);
  // bloco de gases com massa de mira alta
  bz(g, 0.03, 0.028, 0.09, -0.495, -0.46, K.metalDark);
  bz(g, 0.004, 0.09, 0.118, -0.485, -0.475, K.metalDark, 0.011);
  bz(g, 0.004, 0.09, 0.118, -0.485, -0.475, K.metalDark, -0.011);
  bz(g, 0.003, 0.09, 0.112, -0.483, -0.477, K.black);
  cz(g, 0.011, -0.72, -0.245, by, K.metalDark, 8);
  cz(g, 0.016, -0.765, -0.72, by, K.black, 6);
  // coronha tubular rebatível
  cz(g, 0.009, 0.085, 0.32, 0.048, K.metal, 6);
  side(g, [[0.085, 0.002], [0.315, -0.064], [0.315, -0.08], [0.085, -0.014]], 0.014, K.metal);
  side(g, [[0.31, 0.06], [0.332, 0.06], [0.336, -0.096], [0.31, -0.096]], 0.042, K.polymer);
  c.muzzle.position.set(0, by, -0.768);
  c.support.set(0, -0.01, -0.34);
}

function sg553(c: BuildCtx) {
  const g = c.g, by = 0.045;
  side(g, [[0.08, 0.075], [0.08, 0.0], [0.05, -0.008], [-0.23, -0.008], [-0.23, 0.075]], 0.052, K.metalDark);
  rail(g, -0.2, 0.07, 0.075);
  bz(g, 0.003, 0.03, 0.055, -0.07, -0.02, K.black, 0.0265);
  c.sg.box(0.02, 0.012, 0.016, K.metal, [0, 0, 0]);
  c.setSlide([0.034, 0.05, -0.04]);
  pgrip(g, K.polymer, { z: 0.008, y: -0.008, d: 0.046, h: 0.105, s: 0.04, w: 0.034 });
  tguard(g, K.polymer, -0.045, 0.01, -0.008, 0.036, 0.012);
  // carregador translúcido âmbar
  magCurve(c.mg, { d: 0.066, len: 0.19, curve: 0.06, w: 0.032, col: K.amber });
  c.setMag([0, -0.006, -0.088]);
  // guarda-mão com fendas
  side(g, [[-0.23, 0.068], [-0.41, 0.068], [-0.41, 0.004], [-0.395, -0.014], [-0.245, -0.014], [-0.23, 0.0]], 0.056, K.polymer);
  for (let i = 0; i < 3; i++) bz(g, 0.058, 0.02, 0.05, -0.39 + i * 0.05, -0.375 + i * 0.05, K.black);
  cz(g, 0.008, -0.5, -0.41, 0.076, K.metal, 6);
  side(g, [[-0.495, 0.03], [-0.47, 0.03], [-0.47, 0.085], [-0.495, 0.115], [-0.505, 0.115], [-0.505, 0.06]], 0.016, K.metalDark);
  cz(g, 0.011, -0.6, -0.23, by, K.metalDark, 8);
  cz(g, 0.015, -0.645, -0.6, by, K.black, 6);
  // luneta compacta sobre o trilho
  scope(g, -0.07, 0.112, 0.17, 0.02, 0.085);
  // coronha esqueletada rebatível
  side(g, [[0.08, 0.07], [0.33, 0.064], [0.342, 0.054], [0.342, -0.09], [0.318, -0.096], [0.1, -0.012], [0.08, 0.0]], 0.044, K.polymer, 0, [[[0.112, 0.05], [0.31, 0.045], [0.31, -0.066], [0.124, -0.002]]]);
  c.muzzle.position.set(0, by, -0.648);
  c.support.set(0, -0.016, -0.31);
}

function famas(c: BuildCtx) {
  const g = c.g;
  // corpo bullpup
  side(g, [[-0.23, 0.06], [0.33, 0.06], [0.368, 0.045], [0.375, -0.075], [0.36, -0.095], [0.3, -0.095], [0.2, -0.03], [0.07, -0.012], [-0.06, -0.012], [-0.23, 0.0]], 0.058, K.polyGray);
  bz(g, 0.06, -0.093, 0.045, 0.37, 0.382, K.black);
  for (let i = 0; i < 3; i++) bz(g, 0.06, 0.024, 0.036, -0.2 + i * 0.045, -0.175 + i * 0.045, K.black);
  // alça de transporte longa com as miras
  bz(g, 0.022, 0.124, 0.14, -0.2, 0.22, K.polymer);
  side(g, [[-0.215, 0.06], [-0.19, 0.06], [-0.185, 0.125], [-0.205, 0.14]], 0.02, K.polymer);
  side(g, [[0.2, 0.06], [0.24, 0.06], [0.225, 0.14], [0.2, 0.125]], 0.022, K.polymer);
  bz(g, 0.014, 0.14, 0.152, 0.2, 0.216, K.black);
  bz(g, 0.004, 0.14, 0.156, -0.198, -0.19, K.black);
  // alavanca de manejo sob a alça
  c.sg.box(0.016, 0.03, 0.014, K.black, [0, 0, 0]);
  c.setSlide([0, 0.086, 0.03]);
  // bipé recolhido nas laterais
  cz(g, 0.0045, -0.22, 0.02, 0.036, K.metal, 4, 0.0045, 0.033);
  cz(g, 0.0045, -0.22, 0.02, 0.036, K.metal, 4, 0.0045, -0.033);
  cz(g, 0.011, -0.42, -0.23, 0.03, K.metalDark, 8);
  cz(g, 0.015, -0.462, -0.42, 0.03, K.metal, 6);
  // empunhadura com guarda de mão inteira
  pgrip(g, K.polymer, { z: 0.0, y: -0.012, d: 0.044, h: 0.1, s: 0.025, w: 0.034 });
  side(g, [[-0.072, -0.012], [-0.058, -0.012], [-0.052, -0.1], [0.04, -0.112], [0.042, -0.124], [-0.066, -0.114]], 0.012, K.polymer);
  bz(g, 0.006, -0.05, -0.012, -0.03, -0.024, K.metalDark);
  magCurve(c.mg, { d: 0.06, len: 0.13, curve: 0.006, w: 0.03, col: K.metal });
  c.setMag([0, -0.026, 0.15]);
  c.muzzle.position.set(0, 0.03, -0.465);
  c.support.set(0, -0.026, -0.15);
}

function aug(c: BuildCtx) {
  const g = c.g;
  // corpo bullpup arredondado
  side(g, [[-0.19, 0.05], [0.34, 0.055], [0.395, 0.035], [0.4, -0.06], [0.385, -0.09], [0.33, -0.1], [0.2, -0.1], [0.17, -0.03], [0.11, -0.02], [-0.12, -0.02], [-0.19, 0.0]], 0.064, K.olive);
  bz(g, 0.066, -0.09, 0.035, 0.395, 0.405, K.oliveDark);
  // guarda-mato que envolve a mão inteira
  side(g, [[-0.13, -0.02], [0.12, -0.02], [0.11, -0.135], [-0.115, -0.13], [-0.135, -0.1]], 0.05, K.olive, 0, [[[-0.115, -0.032], [0.09, -0.032], [0.085, -0.117], [-0.1, -0.114], [-0.118, -0.092]]]);
  pgrip(g, K.olive, { z: -0.006, y: -0.02, d: 0.044, h: 0.096, s: 0.02, w: 0.038 });
  bz(g, 0.006, -0.06, -0.02, -0.05, -0.044, K.metalDark);
  // luneta integrada em arco
  side(g, [[-0.1, 0.05], [-0.07, 0.05], [-0.065, 0.095], [0.12, 0.095], [0.13, 0.05], [0.16, 0.05], [0.14, 0.11], [-0.09, 0.11]], 0.03, K.olive);
  cz(g, 0.023, -0.11, 0.15, 0.13, K.olive, 10);
  cz(g, 0.031, -0.145, -0.11, 0.13, K.olive, 10, 0.023);
  cz(g, 0.027, -0.148, -0.145, 0.13, K.lens, 10);
  cz(g, 0.02, 0.15, 0.153, 0.13, K.lens, 10);
  // cano com anel de travamento e quebra-chamas
  cz(g, 0.021, -0.26, -0.19, 0.03, K.metalDark, 8);
  cz(g, 0.013, -0.5, -0.26, 0.03, K.metalDark, 8);
  cz(g, 0.016, -0.535, -0.5, 0.03, K.metal, 6);
  // empunhadura frontal rebatível
  side(g, [[-0.236, 0.02], [-0.202, 0.02], [-0.196, -0.076], [-0.22, -0.082], [-0.24, -0.052]], 0.03, K.olive);
  // alavanca de manejo (esquerda)
  c.sg.box(0.014, 0.012, 0.02, K.black, [0, 0, 0]);
  c.setSlide([-0.036, 0.035, -0.05]);
  // carregador translúcido atrás da empunhadura
  magCurve(c.mg, { d: 0.058, len: 0.14, curve: 0.012, w: 0.03, col: K.smoke });
  c.setMag([0, -0.03, 0.14]);
  c.muzzle.position.set(0, 0.03, -0.537);
  c.support.set(0, -0.04, -0.215);
}

// ------------------------------------------------------------------ submetralhadoras
function mac10(c: BuildCtx) {
  const g = c.g;
  bz(g, 0.05, 0.034, 0.075, -0.17, 0.066, K.metalDark);
  bz(g, 0.048, 0.0, 0.034, -0.17, 0.066, K.metal);
  bz(g, 0.006, 0.075, 0.077, -0.15, 0.04, K.black); // fenda da alavanca
  bz(g, 0.004, 0.075, 0.09, -0.16, -0.152, K.metalDark, 0.008);
  bz(g, 0.004, 0.075, 0.09, -0.16, -0.152, K.metalDark, -0.008);
  bz(g, 0.022, 0.075, 0.086, 0.048, 0.062, K.metalDark);
  // alavanca de manejo no topo (anima no tiro)
  c.sg.cylY(0.007, 0.016, K.metal, [0, 0, 0], 8);
  c.setSlide([0, 0.084, -0.03]);
  cz(g, 0.011, -0.205, -0.17, 0.05, K.metalDark, 8);
  cz(g, 0.014, -0.225, -0.205, 0.05, K.metal, 8);
  // alça de bandoleira na frente
  bz(g, 0.03, -0.03, -0.024, -0.17, -0.13, K.metal);
  bz(g, 0.03, -0.03, 0.0, -0.17, -0.164, K.metal);
  // empunhadura = poço do carregador
  side(g, [[-0.008, 0.0], [0.044, 0.0], [0.058, -0.1], [0.008, -0.1]], 0.04, K.metalDark);
  tguard(g, K.metalDark, -0.06, -0.008, 0.0, 0.033);
  magCurve(c.mg, { d: 0.04, len: 0.17, curve: -0.01, w: 0.03, col: K.black });
  c.setMag([0, -0.01, 0.026]);
  // coronha de arame recolhida
  cz(g, 0.004, -0.12, 0.17, 0.05, K.metal, 4, 0.004, 0.028);
  cz(g, 0.004, -0.12, 0.17, 0.05, K.metal, 4, 0.004, -0.028);
  bz(g, 0.064, 0.0, 0.07, 0.17, 0.18, K.metal);
  c.muzzle.position.set(0, 0.05, -0.226);
  c.support.set(0, -0.015, -0.15);
}

function mp9(c: BuildCtx) {
  const g = c.g;
  side(g, [[-0.19, 0.072], [0.07, 0.072], [0.076, 0.05], [0.07, 0.0], [-0.17, 0.0], [-0.19, 0.02]], 0.044, K.polymer);
  rail(g, -0.18, 0.06, 0.072, 0.02);
  bz(g, 0.003, 0.03, 0.05, -0.07, -0.02, K.black, 0.0225);
  cz(g, 0.01, -0.23, -0.19, 0.045, K.metalDark, 8);
  cz(g, 0.013, -0.24, -0.23, 0.045, K.metal, 8);
  // empunhadura frontal integrada ao guarda-mato
  side(g, [[-0.152, 0.0], [-0.112, 0.0], [-0.12, -0.075], [-0.148, -0.08], [-0.162, -0.074]], 0.034, K.polymer);
  side(g, [[-0.118, -0.024], [-0.06, -0.024], [-0.008, -0.03], [-0.008, -0.036], [-0.118, -0.032]], 0.012, K.polymer);
  bz(g, 0.006, -0.024, 0.0, -0.05, -0.044, K.metalDark);
  side(g, [[-0.006, 0.0], [0.045, 0.0], [0.062, -0.1], [0.012, -0.1]], 0.036, K.polymer);
  magCurve(c.mg, { d: 0.036, len: 0.17, curve: -0.014, w: 0.028, col: K.black });
  c.setMag([0, -0.01, 0.025]);
  // coronha rebatida no lado direito
  bz(g, 0.008, 0.02, 0.05, -0.14, 0.07, K.polymer, 0.028);
  bz(g, 0.012, -0.004, 0.07, -0.152, -0.138, K.polymer, 0.03);
  // alavanca de manejo traseira
  c.sg.box(0.03, 0.012, 0.01, K.metal, [0, 0, 0]);
  c.setSlide([0, 0.062, 0.076]);
  bz(g, 0.016, 0.083, 0.095, -0.17, -0.162, K.black);
  bz(g, 0.016, 0.083, 0.095, 0.045, 0.055, K.black);
  c.muzzle.position.set(0, 0.045, -0.242);
  c.support.set(0, -0.055, -0.135);
}

function mp7(c: BuildCtx) {
  const g = c.g;
  side(g, [[-0.205, 0.07], [0.075, 0.07], [0.086, 0.05], [0.08, 0.0], [0.0, -0.005], [-0.19, -0.005], [-0.207, 0.03]], 0.048, K.polyGray);
  rail(g, -0.195, 0.07, 0.07);
  bz(g, 0.054, 0.018, 0.03, -0.195, -0.1, K.black);
  side(g, [[-0.19, 0.08], [-0.172, 0.08], [-0.176, 0.104], [-0.186, 0.104]], 0.02, K.black);
  side(g, [[0.045, 0.08], [0.066, 0.08], [0.062, 0.102], [0.05, 0.102]], 0.022, K.black);
  cz(g, 0.01, -0.25, -0.207, 0.032, K.metalDark, 8);
  cz(g, 0.014, -0.272, -0.25, 0.032, K.black, 6);
  // empunhadura frontal rebatível
  side(g, [[-0.152, -0.005], [-0.126, -0.005], [-0.13, -0.086], [-0.154, -0.086]], 0.026, K.polymer);
  side(g, [[-0.01, -0.005], [0.042, -0.005], [0.06, -0.105], [0.012, -0.105]], 0.038, K.polymer);
  tguard(g, K.polyGray, -0.062, -0.01, -0.005, 0.03);
  magCurve(c.mg, { d: 0.034, len: 0.16, curve: -0.012, w: 0.028, col: K.polymer });
  c.setMag([0, -0.012, 0.022]);
  // coronha telescópica recolhida
  cz(g, 0.005, 0.07, 0.165, 0.012, K.metal, 4, 0.005, 0.02);
  cz(g, 0.005, 0.07, 0.165, 0.012, K.metal, 4, 0.005, -0.02);
  side(g, [[0.162, 0.066], [0.182, 0.066], [0.182, -0.042], [0.162, -0.032]], 0.05, K.polymer);
  c.sg.box(0.04, 0.008, 0.012, K.black, [0, 0, 0]);
  c.setSlide([0, 0.062, 0.084]);
  c.muzzle.position.set(0, 0.032, -0.274);
  c.support.set(0, -0.06, -0.14);
}

function mp5sd(c: BuildCtx) {
  const g = c.g, by = 0.04;
  side(g, [[-0.16, 0.07], [0.1, 0.07], [0.106, 0.05], [0.1, 0.0], [-0.04, 0.0], [-0.12, -0.005], [-0.16, 0.0]], 0.044, K.metalDark);
  bz(g, 0.047, 0.03, 0.036, -0.15, 0.09, K.metal);
  // tubo de manejo sobre o cano e alavanca (esquerda)
  cz(g, 0.011, -0.25, -0.16, 0.078, K.metalDark, 8);
  c.sg.box(0.026, 0.008, 0.012, K.metal, [-0.012, 0, 0]);
  c.setSlide([-0.012, 0.078, -0.23]);
  // mira de tambor e massa com capuz
  g.add(new THREE.CylinderGeometry(0.014, 0.014, 0.03, 8), K.metalDark, [0, 0.086, 0.08], [0, 0, Math.PI / 2]);
  bz(g, 0.012, 0.07, 0.084, -0.17, -0.155, K.metalDark);
  cz(g, 0.012, -0.17, -0.155, 0.094, K.metalDark, 8);
  // guarda-mão grosso + supressor integrado
  cz(g, 0.03, -0.32, -0.16, by, K.polymer, 8);
  cz(g, 0.027, -0.53, -0.32, by, K.black, 10);
  cz(g, 0.02, -0.534, -0.53, by, K.metalDark, 10);
  // grupo do gatilho, empunhadura e carregador curvo
  side(g, [[-0.04, 0.0], [0.065, 0.0], [0.07, -0.02], [0.03, -0.022]], 0.04, K.polymer);
  pgrip(g, K.polymer, { z: 0.012, y: -0.015, d: 0.044, h: 0.095, s: 0.03, w: 0.036 });
  tguard(g, K.polymer, -0.035, 0.012, -0.01, 0.03, 0.012);
  bz(g, 0.034, -0.03, 0.0, -0.13, -0.08, K.metalDark);
  magCurve(c.mg, { d: 0.038, len: 0.19, curve: 0.05, w: 0.026, col: K.metalDark });
  c.setMag([0, -0.012, -0.105]);
  // coronha retrátil (trilhos + soleira)
  bz(g, 0.046, 0.0, 0.07, 0.1, 0.12, K.polymer);
  cz(g, 0.005, 0.12, 0.33, 0.05, K.metal, 4, 0.005, 0.022);
  cz(g, 0.005, 0.12, 0.33, 0.05, K.metal, 4, 0.005, -0.022);
  side(g, [[0.32, 0.07], [0.34, 0.07], [0.345, -0.08], [0.32, -0.075]], 0.05, K.polymer);
  c.muzzle.position.set(0, by, -0.536);
  c.support.set(0, -0.015, -0.25);
}

function ump45(c: BuildCtx) {
  const g = c.g, by = 0.045;
  side(g, [[-0.2, 0.075], [0.09, 0.075], [0.096, 0.05], [0.09, 0.0], [-0.07, 0.0], [-0.2, 0.005]], 0.05, K.polymer);
  rail(g, -0.16, 0.08, 0.075);
  bz(g, 0.024, -0.004, 0.005, -0.19, -0.12, K.black);
  for (let i = 0; i < 3; i++) bz(g, 0.052, 0.024, 0.032, -0.19 + i * 0.03, -0.17 + i * 0.03, K.black);
  bz(g, 0.003, 0.03, 0.055, -0.06, -0.01, K.black, 0.0255);
  cz(g, 0.012, -0.25, -0.2, by, K.metalDark, 8);
  cz(g, 0.015, -0.262, -0.25, by, K.metal, 8);
  bz(g, 0.006, 0.086, 0.105, -0.152, -0.146, K.black);
  bz(g, 0.022, 0.086, 0.1, 0.06, 0.075, K.black);
  c.sg.box(0.014, 0.012, 0.02, K.metal, [0, 0, 0]);
  c.setSlide([-0.03, 0.06, -0.15]);
  pgrip(g, K.polymer, { z: 0.012, y: 0.0, d: 0.046, h: 0.105, s: 0.04, w: 0.036 });
  tguard(g, K.polymer, -0.05, 0.012, 0.0, 0.034);
  magCurve(c.mg, { d: 0.056, len: 0.17, curve: 0.008, w: 0.03, col: K.polymer });
  c.setMag([0, -0.002, -0.082]);
  // coronha esqueletada rebatível
  side(g, [[0.09, 0.065], [0.33, 0.06], [0.34, 0.05], [0.34, -0.08], [0.33, -0.085], [0.3, -0.085], [0.1, 0.0], [0.09, 0.005]], 0.04, K.polymer, 0, [[[0.12, 0.045], [0.31, 0.042], [0.31, -0.06], [0.13, -0.002]]]);
  c.muzzle.position.set(0, by, -0.264);
  c.support.set(0, -0.012, -0.15);
}

function p90(c: BuildCtx) {
  const g = c.g;
  // corpo ergonômico com o buraco do polegar atrás e o da mão de apoio na frente
  side(g, [[-0.215, 0.06], [0.3, 0.06], [0.325, 0.035], [0.325, -0.085], [0.3, -0.115], [0.22, -0.12], [0.1, -0.115], [0.07, -0.11], [-0.01, -0.11], [-0.06, -0.1], [-0.16, -0.1], [-0.2, -0.08], [-0.22, -0.04], [-0.225, 0.02]], 0.056, K.polyGray, 0,
    [[[-0.15, -0.03], [-0.012, -0.03], [0.0, -0.088], [-0.14, -0.088]], [[0.07, -0.005], [0.19, -0.005], [0.21, -0.09], [0.085, -0.09]]]);
  side(g, [[-0.226, 0.0], [-0.152, 0.0], [-0.152, -0.1], [-0.198, -0.082], [-0.222, -0.042]], 0.058, K.polymer);
  bz(g, 0.058, -0.085, 0.035, 0.32, 0.33, K.polymer);
  bz(g, 0.004, 0.02, 0.03, -0.2, -0.17, K.black, 0.03);
  bz(g, 0.004, 0.02, 0.03, -0.2, -0.17, K.black, -0.03);
  // carregador horizontal translúcido no topo
  c.mg.box(0.05, 0.026, 0.38, K.smoke, [0, 0, 0]);
  c.mg.box(0.03, 0.004, 0.34, K.brass, [0, 0.013, 0]);
  c.setMag([0, 0.073, -0.01]);
  // mira de anel
  bz(g, 0.03, 0.086, 0.1, -0.06, -0.01, K.black);
  cz(g, 0.018, -0.05, -0.02, 0.116, K.black, 8);
  cz(g, 0.012, -0.29, -0.215, 0.025, K.metalDark, 8);
  cz(g, 0.015, -0.305, -0.285, 0.025, K.black, 6);
  c.muzzle.position.set(0, 0.025, -0.307);
  c.support.set(0, -0.05, -0.18);
}

function bizon(c: BuildCtx) {
  const g = c.g, by = 0.045;
  side(g, [[0.1, 0.058], [0.1, 0.0], [0.06, -0.008], [-0.235, -0.008], [-0.242, 0.0], [-0.242, 0.058]], 0.05, K.metalDark);
  side(g, [[0.106, 0.058], [0.1, 0.071], [-0.18, 0.074], [-0.2, 0.058]], 0.046, K.metal);
  bz(g, 0.04, 0.055, 0.078, -0.255, -0.2, K.metalDark);
  c.sg.box(0.02, 0.01, 0.014, K.metal, [0, 0, 0]);
  c.setSlide([0.034, 0.05, -0.05]);
  side(g, [[0.012, -0.006], [0.058, -0.006], [0.1, -0.112], [0.092, -0.12], [0.055, -0.12], [0.03, -0.06], [0.012, -0.02]], 0.034, K.polymer);
  tguard(g, K.metal, -0.045, 0.012, -0.008, 0.036, 0.012);
  // cano curto com massa de mira AK
  cz(g, 0.011, -0.48, -0.242, by, K.metalDark, 8);
  bz(g, 0.03, 0.03, 0.06, -0.46, -0.43, K.metalDark);
  bz(g, 0.004, 0.058, 0.094, -0.455, -0.437, K.metalDark, 0.012);
  bz(g, 0.004, 0.058, 0.094, -0.455, -0.437, K.metalDark, -0.012);
  cz(g, 0.015, -0.52, -0.48, by, K.metal, 6);
  // carregador helicoidal sob o cano (serve de guarda-mão)
  cz(c.mg, 0.034, -0.14, 0.14, 0, K.metal, 10);
  for (let i = 0; i < 5; i++) cz(c.mg, 0.036, -0.12 + i * 0.055, -0.11 + i * 0.055, 0, K.metalDark, 10);
  cz(c.mg, 0.03, -0.155, -0.14, 0, K.metalDark, 10);
  c.setMag([0, 0.002, -0.385]);
  // coronha rebatível esqueletada
  cz(g, 0.008, 0.1, 0.33, 0.05, K.metal, 6);
  side(g, [[0.1, -0.006], [0.325, -0.07], [0.325, -0.084], [0.1, -0.02]], 0.012, K.metal);
  side(g, [[0.318, 0.06], [0.338, 0.06], [0.342, -0.094], [0.318, -0.094]], 0.04, K.metalDark);
  c.muzzle.position.set(0, by, -0.522);
  c.support.set(0, -0.035, -0.38);
}

// ------------------------------------------------------------------ escopetas
function nova(c: BuildCtx) {
  const g = c.g, by = 0.05;
  side(g, [[-0.16, 0.07], [0.06, 0.07], [0.07, 0.0], [-0.16, 0.0]], 0.05, K.polymer);
  // coronha integrada com semi-pistol grip
  side(g, [[0.06, 0.07], [0.365, 0.035], [0.375, 0.025], [0.375, -0.11], [0.355, -0.115], [0.17, -0.06], [0.1, -0.11], [0.06, -0.11], [0.02, -0.02], [0.0, 0.0], [0.06, 0.0]], 0.046, K.polymer);
  bz(g, 0.05, -0.115, 0.03, 0.372, 0.388, K.black);
  tguard(g, K.polymer, -0.05, 0.012, 0.0, 0.03);
  // cano com faixa ventilada, tubo do depósito
  cz(g, 0.012, -0.62, -0.16, by, K.metalDark, 8);
  bz(g, 0.01, by + 0.011, by + 0.017, -0.61, -0.16, K.metalDark);
  g.add(new THREE.SphereGeometry(0.004, 5, 4), K.silver, [0, by + 0.021, -0.605]);
  cz(g, 0.014, -0.5, -0.16, 0.02, K.metal, 8);
  cz(g, 0.016, -0.515, -0.5, 0.02, K.metalDark, 8);
  bz(g, 0.03, 0.012, 0.06, -0.505, -0.49, K.metalDark);
  // telha (bomba) — anima com o coice
  side(c.sg, [[-0.1, 0.045], [0.1, 0.045], [0.1, 0.0], [0.08, -0.014], [-0.08, -0.014], [-0.1, 0.0]], 0.054, K.polymer);
  for (let i = 0; i < 5; i++) c.sg.box(0.056, 0.006, 0.012, K.black, [0, 0.0, -0.07 + i * 0.035]);
  c.setSlide([0, 0.0, -0.3]);
  c.muzzle.position.set(0, by, -0.622);
  c.support.set(0, -0.026, -0.3);
}

function xm1014(c: BuildCtx) {
  const g = c.g, by = 0.05;
  side(g, [[-0.17, 0.075], [0.08, 0.075], [0.086, 0.05], [0.08, 0.0], [-0.17, 0.0]], 0.05, K.metalDark);
  rail(g, -0.16, 0.06, 0.075);
  side(g, [[0.045, 0.085], [0.07, 0.085], [0.068, 0.11], [0.05, 0.11]], 0.026, K.black);
  bz(g, 0.003, 0.03, 0.055, -0.1, -0.04, K.black, 0.0255);
  c.sg.box(0.02, 0.012, 0.016, K.metal, [0, 0, 0]);
  c.setSlide([0.032, 0.04, -0.06]);
  side(g, [[-0.17, 0.062], [-0.37, 0.062], [-0.37, 0.0], [-0.35, -0.012], [-0.19, -0.012], [-0.17, 0.0]], 0.054, K.polymer);
  cz(g, 0.012, -0.62, -0.17, by, K.metalDark, 8);
  cz(g, 0.014, -0.52, -0.37, 0.022, K.metal, 8);
  bz(g, 0.03, 0.012, 0.062, -0.53, -0.51, K.metalDark);
  side(g, [[-0.61, by + 0.01], [-0.59, by + 0.01], [-0.595, by + 0.034], [-0.605, by + 0.034]], 0.008, K.black);
  pgrip(g, K.polymer, { z: 0.01, y: 0.0, d: 0.046, h: 0.105, s: 0.04, w: 0.034 });
  tguard(g, K.metalDark, -0.05, 0.01, 0.0, 0.034);
  cz(g, 0.017, 0.08, 0.26, 0.055, K.black, 8);
  side(g, [[0.13, 0.092], [0.3, 0.092], [0.312, 0.08], [0.312, -0.07], [0.292, -0.08], [0.212, -0.02], [0.13, 0.03]], 0.046, K.polymer);
  bz(g, 0.048, -0.074, 0.088, 0.31, 0.322, K.black);
  c.muzzle.position.set(0, by, -0.622);
  c.support.set(0, -0.026, -0.27);
}

function sawedoff(c: BuildCtx) {
  const g = c.g, by = 0.05;
  side(g, [[-0.14, 0.07], [0.05, 0.07], [0.06, 0.055], [0.06, 0.0], [-0.14, 0.0]], 0.05, K.metal);
  bz(g, 0.003, 0.03, 0.055, -0.1, -0.04, K.black, 0.0255);
  cz(g, 0.015, -0.33, -0.14, by, K.metalDark, 8);
  cz(g, 0.0095, -0.333, -0.33, by, K.black, 8);
  cz(g, 0.015, -0.3, -0.14, 0.018, K.metalDark, 8);
  // telha de madeira (anima)
  side(c.sg, [[-0.07, 0.045], [0.07, 0.045], [0.07, 0.0], [0.055, -0.012], [-0.055, -0.012], [-0.07, 0.0]], 0.052, K.wood);
  for (let i = 0; i < 4; i++) c.sg.box(0.054, 0.005, 0.01, K.woodDark, [0, 0.002, -0.045 + i * 0.03]);
  c.setSlide([0, 0.0, -0.23]);
  // coronha serrada (vira empunhadura de madeira)
  side(g, [[0.05, 0.062], [0.078, 0.05], [0.1, -0.03], [0.096, -0.092], [0.066, -0.098], [0.044, -0.058], [0.018, -0.006], [0.05, 0.0]], 0.04, K.wood);
  side(g, [[0.1, -0.03], [0.106, -0.03], [0.102, -0.092], [0.096, -0.092]], 0.038, K.woodLight);
  tguard(g, K.metal, -0.05, 0.012, 0.0, 0.03);
  c.muzzle.position.set(0, by, -0.335);
  c.support.set(0, -0.022, -0.23);
}

function mag7(c: BuildCtx) {
  const g = c.g, by = 0.05;
  side(g, [[-0.15, 0.08], [0.08, 0.08], [0.09, 0.06], [0.09, 0.0], [-0.15, 0.0]], 0.056, K.polyGray);
  rail(g, -0.12, 0.06, 0.08);
  bz(g, 0.003, 0.03, 0.06, -0.06, 0.0, K.black, 0.0285);
  cz(g, 0.016, -0.3, -0.15, by, K.metalDark, 8);
  cz(g, 0.011, -0.303, -0.3, by, K.black, 8);
  // bomba grande com batente frontal (anima)
  side(c.sg, [[-0.08, 0.026], [0.07, 0.026], [0.07, -0.026], [-0.05, -0.026], [-0.06, -0.064], [-0.08, -0.064]], 0.06, K.polymer);
  for (let i = 0; i < 4; i++) c.sg.box(0.062, 0.004, 0.012, K.black, [0, -0.026, -0.03 + i * 0.026]);
  c.setSlide([0, 0.036, -0.225]);
  // carregador na empunhadura
  side(g, [[-0.006, 0.0], [0.046, 0.0], [0.064, -0.1], [0.012, -0.1]], 0.04, K.polymer);
  tguard(g, K.polyGray, -0.06, -0.006, 0.0, 0.034);
  magCurve(c.mg, { d: 0.042, len: 0.14, curve: -0.018, w: 0.034, col: K.black });
  c.setMag([0, -0.005, 0.026]);
  // coronha de arame rebatida sobre o corpo
  cz(g, 0.004, -0.13, 0.08, 0.094, K.metal, 4, 0.004, 0.02);
  cz(g, 0.004, -0.13, 0.08, 0.094, K.metal, 4, 0.004, -0.02);
  bz(g, 0.05, 0.086, 0.112, -0.15, -0.134, K.polymer);
  c.muzzle.position.set(0, by, -0.305);
  c.support.set(0, -0.012, -0.21);
}

// ------------------------------------------------------------------ metralhadoras
function m249(c: BuildCtx) {
  const g = c.g, by = 0.05;
  side(g, [[-0.22, 0.09], [0.1, 0.09], [0.106, 0.07], [0.1, 0.0], [-0.22, 0.0]], 0.07, K.metalDark);
  // tampa da bandeja de alimentação com alça de mira
  side(g, [[-0.18, 0.09], [0.06, 0.09], [0.08, 0.1], [0.06, 0.112], [-0.17, 0.116], [-0.18, 0.1]], 0.066, K.metal);
  bz(g, 0.02, 0.112, 0.13, 0.04, 0.06, K.black);
  // guarda-mão e escudo térmico perfurado
  side(g, [[-0.22, 0.042], [-0.4, 0.042], [-0.4, -0.004], [-0.38, -0.02], [-0.24, -0.02], [-0.22, -0.004]], 0.06, K.polymer);
  bz(g, 0.034, 0.062, 0.076, -0.42, -0.22, K.black);
  for (let i = 0; i < 5; i++) bz(g, 0.036, 0.068, 0.072, -0.405 + i * 0.038, -0.39 + i * 0.038, K.metal);
  // cano, cilindro de gases, massa de mira e alça de transporte
  cz(g, 0.014, -0.82, -0.22, by, K.metalDark, 8);
  cz(g, 0.012, -0.6, -0.4, 0.024, K.metalDark, 8);
  side(g, [[-0.605, 0.012], [-0.585, 0.012], [-0.585, by + 0.04], [-0.592, by + 0.064], [-0.6, by + 0.064]], 0.012, K.metalDark);
  side(g, [[-0.47, 0.06], [-0.3, 0.06], [-0.31, 0.126], [-0.45, 0.126]], 0.012, K.black, 0, [[[-0.455, 0.074], [-0.315, 0.074], [-0.322, 0.112], [-0.44, 0.112]]]);
  cz(g, 0.018, -0.865, -0.82, by, K.black, 6);
  // bipé recolhido
  cz(g, 0.005, -0.8, -0.6, 0.032, K.metal, 4, 0.005, 0.013);
  cz(g, 0.005, -0.8, -0.6, 0.032, K.metal, 4, 0.005, -0.013);
  c.sg.box(0.02, 0.014, 0.018, K.metal, [0, 0, 0]);
  c.setSlide([0.04, 0.05, -0.12]);
  pgrip(g, K.polymer, { z: 0.01, y: 0.0, d: 0.046, h: 0.105, s: 0.04, w: 0.036 });
  tguard(g, K.metalDark, -0.05, 0.01, 0.0, 0.036, 0.014);
  // coronha esqueletada fixa
  side(g, [[0.1, 0.085], [0.36, 0.07], [0.372, 0.06], [0.372, -0.09], [0.345, -0.096], [0.12, -0.01], [0.1, 0.0]], 0.05, K.polymer, 0, [[[0.15, 0.06], [0.33, 0.052], [0.33, -0.062], [0.17, -0.006]]]);
  bz(g, 0.052, -0.092, 0.066, 0.368, 0.38, K.black);
  // caixa/bolsa de munição com fita
  c.mg.box(0.075, 0.11, 0.13, K.green, [0, -0.055, 0]);
  c.mg.box(0.078, 0.01, 0.132, K.oliveDark, [0, -0.02, 0]);
  c.mg.box(0.016, 0.04, 0.04, K.brass, [-0.03, 0.01, 0]);
  c.setMag([0, 0.0, -0.1]);
  c.muzzle.position.set(0, by, -0.868);
  c.support.set(0, -0.036, -0.32);
}

function negev(c: BuildCtx) {
  const g = c.g, by = 0.045;
  side(g, [[-0.22, 0.085], [0.1, 0.085], [0.105, 0.07], [0.1, 0.0], [-0.22, 0.0]], 0.064, K.metalDark);
  rail(g, -0.21, 0.085, 0.085);
  side(g, [[-0.22, 0.07], [-0.46, 0.07], [-0.46, 0.005], [-0.44, -0.015], [-0.24, -0.015], [-0.22, 0.0]], 0.06, K.polymer);
  for (let i = 0; i < 4; i++) bz(g, 0.062, 0.03, 0.042, -0.43 + i * 0.05, -0.405 + i * 0.05, K.black);
  cz(g, 0.014, -0.86, -0.22, by, K.metalDark, 8);
  bz(g, 0.006, 0.055, 0.09, -0.84, -0.83, K.black);
  cz(g, 0.018, -0.9, -0.86, by, K.black, 6);
  side(g, [[-0.42, 0.065], [-0.28, 0.065], [-0.29, 0.125], [-0.41, 0.125]], 0.012, K.black, 0, [[[-0.405, 0.08], [-0.295, 0.08], [-0.3, 0.112], [-0.4, 0.112]]]);
  cz(g, 0.005, -0.8, -0.47, 0.024, K.metal, 4, 0.005, 0.014);
  cz(g, 0.005, -0.8, -0.47, 0.024, K.metal, 4, 0.005, -0.014);
  c.sg.box(0.02, 0.014, 0.018, K.metal, [0, 0, 0]);
  c.setSlide([0.037, 0.05, -0.08]);
  pgrip(g, K.polymer, { z: 0.01, y: 0.0, d: 0.046, h: 0.105, s: 0.04, w: 0.036 });
  tguard(g, K.metalDark, -0.05, 0.01, 0.0, 0.036, 0.014);
  side(g, [[0.1, 0.08], [0.38, 0.07], [0.39, 0.06], [0.39, -0.085], [0.37, -0.09], [0.12, 0.0], [0.1, 0.005]], 0.048, K.tanDark, 0, [[[0.13, 0.06], [0.36, 0.052], [0.36, -0.06], [0.15, 0.012]]]);
  bz(g, 0.05, -0.088, 0.064, 0.385, 0.398, K.black);
  c.mg.box(0.08, 0.1, 0.12, K.oliveDark, [0, -0.05, 0]);
  c.mg.box(0.083, 0.012, 0.122, K.black, [0, -0.02, 0]);
  c.mg.box(0.016, 0.03, 0.05, K.brass, [-0.03, 0.01, 0]);
  c.setMag([0, 0.0, -0.08]);
  c.muzzle.position.set(0, by, -0.905);
  c.support.set(0, -0.035, -0.36);
}

// ------------------------------------------------------------------ precisão
function awp(c: BuildCtx) {
  const g = c.g, by = 0.05;
  // coronha com buraco do polegar e esqueleto na soleira
  side(g, [[-0.56, 0.03], [0.08, 0.03], [0.15, 0.07], [0.48, 0.07], [0.5, 0.058], [0.51, -0.115], [0.49, -0.13], [0.07, -0.13], [0.048, -0.118], [0.0, -0.02], [-0.55, -0.035], [-0.565, -0.005]], 0.058, K.awp, 0,
    [[[0.07, 0.0], [0.17, 0.03], [0.19, -0.1], [0.1, -0.1]], [[0.27, 0.045], [0.42, 0.045], [0.43, -0.085], [0.29, -0.085]]]);
  side(g, [[0.2, 0.07], [0.46, 0.07], [0.46, 0.078], [0.21, 0.078]], 0.03, K.awpDark);
  bz(g, 0.06, -0.12, 0.06, 0.505, 0.52, K.black);
  // ação, ferrolho, cano pesado e freio de boca
  cz(g, 0.022, -0.08, 0.1, by, K.metalDark, 10);
  boltHandle(c.sg);
  c.setSlide([0, by, 0.09]);
  cz(g, 0.0135, -0.98, -0.08, by, K.metalDark, 8, 0.018);
  cz(g, 0.021, -1.04, -0.98, by, K.metalDark, 8);
  bz(g, 0.046, by - 0.004, by + 0.004, -1.006, -0.996, K.black);
  bz(g, 0.046, by - 0.004, by + 0.004, -1.026, -1.016, K.black);
  scope(g, 0.0, 0.13, 0.4, 0.024, 0.072);
  tguard(g, K.black, -0.035, 0.005, -0.02, 0.034, 0.012);
  c.mg.box(0.036, 0.06, 0.085, K.metalDark, [0, -0.03, 0]);
  c.mg.box(0.04, 0.008, 0.09, K.black, [0, -0.062, 0]);
  c.setMag([0, -0.02, -0.1]);
  c.muzzle.position.set(0, by, -1.045);
  c.support.set(0, -0.055, -0.34);
}

function ssg08(c: BuildCtx) {
  const g = c.g, by = 0.045;
  side(g, [[-0.44, 0.03], [0.06, 0.03], [0.12, 0.055], [0.42, 0.05], [0.43, 0.04], [0.43, -0.1], [0.41, -0.105], [0.12, -0.04], [0.1, -0.11], [0.06, -0.11], [0.02, -0.03], [0.0, -0.02], [-0.43, -0.025], [-0.445, 0.0]], 0.05, K.polyGray);
  bz(g, 0.052, -0.102, 0.048, 0.425, 0.44, K.black);
  // bipé integrado recolhido no guarda-mão
  bz(g, 0.052, -0.026, -0.018, -0.4, -0.15, K.black);
  cz(g, 0.02, -0.08, 0.08, by, K.metalDark, 10);
  boltHandle(c.sg);
  c.setSlide([0, by, 0.07]);
  cz(g, 0.012, -0.95, -0.08, by, K.metalDark, 8, 0.015);
  cz(g, 0.018, -0.995, -0.95, by, K.metalDark, 8);
  scope(g, 0.0, 0.12, 0.34, 0.022, 0.065);
  tguard(g, K.black, -0.035, 0.005, -0.02, 0.032, 0.012);
  c.mg.box(0.032, 0.045, 0.07, K.black, [0, -0.022, 0]);
  c.setMag([0, -0.02, -0.08]);
  c.muzzle.position.set(0, by, -0.998);
  c.support.set(0, -0.042, -0.28);
}

function g3sg1(c: BuildCtx) {
  const g = c.g, by = 0.045;
  side(g, [[-0.2, 0.075], [0.1, 0.075], [0.106, 0.06], [0.1, 0.0], [-0.2, 0.0]], 0.05, K.metalDark);
  bz(g, 0.052, 0.04, 0.046, -0.19, 0.09, K.metal);
  cz(g, 0.012, -0.5, -0.2, 0.085, K.metalDark, 8);
  c.sg.box(0.026, 0.008, 0.012, K.metal, [-0.012, 0, 0]);
  c.setSlide([-0.012, 0.085, -0.34]);
  side(g, [[-0.2, 0.07], [-0.46, 0.07], [-0.46, 0.0], [-0.44, -0.02], [-0.22, -0.02], [-0.2, 0.0]], 0.064, K.polymer);
  for (let i = 0; i < 4; i++) bz(g, 0.066, 0.028, 0.04, -0.43 + i * 0.055, -0.41 + i * 0.055, K.black);
  cz(g, 0.012, -0.86, -0.2, by, K.metalDark, 8);
  cz(g, 0.016, -0.9, -0.86, by, K.black, 6);
  bz(g, 0.012, 0.07, 0.09, -0.5, -0.49, K.metalDark);
  // montagem em garra + luneta
  bz(g, 0.03, 0.075, 0.115, -0.08, 0.04, K.metalDark);
  scope(g, -0.02, 0.145, 0.34, 0.024, 0.115);
  side(g, [[-0.04, 0.0], [0.07, 0.0], [0.075, -0.02], [0.03, -0.022]], 0.042, K.polymer);
  pgrip(g, K.polymer, { z: 0.012, y: -0.015, d: 0.046, h: 0.1, s: 0.035, w: 0.036 });
  tguard(g, K.polymer, -0.035, 0.012, -0.01, 0.032, 0.012);
  magCurve(c.mg, { d: 0.06, len: 0.17, curve: 0.03, w: 0.03, col: K.metalDark });
  c.setMag([0, -0.002, -0.085]);
  // coronha com apoio de rosto ajustável
  side(g, [[0.1, 0.07], [0.4, 0.065], [0.42, 0.05], [0.42, -0.1], [0.39, -0.105], [0.12, -0.02], [0.1, -0.005]], 0.05, K.polymer);
  bz(g, 0.044, 0.07, 0.09, 0.17, 0.33, K.polymer);
  bz(g, 0.056, -0.11, 0.07, 0.415, 0.432, K.black);
  c.muzzle.position.set(0, by, -0.905);
  c.support.set(0, -0.036, -0.33);
}

function scar20(c: BuildCtx) {
  const g = c.g, by = 0.06;
  // receptor superior monolítico e inferior
  side(g, [[-0.25, 0.09], [0.09, 0.09], [0.09, 0.03], [-0.25, 0.03]], 0.054, K.tan);
  rail(g, -0.24, 0.08, 0.09);
  bz(g, 0.058, 0.045, 0.06, -0.24, -0.13, K.black);
  side(g, [[-0.13, 0.03], [0.09, 0.03], [0.09, 0.0], [0.03, -0.01], [-0.06, -0.01], [-0.13, 0.0]], 0.05, K.tanDark);
  bz(g, 0.003, 0.05, 0.072, -0.07, -0.01, K.black, 0.0275);
  c.sg.box(0.016, 0.012, 0.02, K.black, [0, 0, 0]);
  c.setSlide([-0.034, 0.065, -0.1]);
  cz(g, 0.013, -0.7, -0.25, by, K.metalDark, 8);
  bz(g, 0.03, 0.04, 0.08, -0.31, -0.29, K.black);
  cz(g, 0.017, -0.745, -0.7, by, K.black, 6);
  scope(g, -0.04, 0.14, 0.32, 0.024, 0.1);
  pgrip(g, K.polymer, { z: 0.01, y: -0.006, d: 0.046, h: 0.105, s: 0.04, w: 0.034 });
  tguard(g, K.tanDark, -0.05, 0.01, -0.006, 0.034);
  magCurve(c.mg, { d: 0.066, len: 0.14, curve: 0.015, w: 0.032, col: K.polymer });
  c.setMag([0, -0.006, -0.09]);
  // coronha rebatível com apoio de rosto
  side(g, [[0.09, 0.09], [0.37, 0.085], [0.38, 0.075], [0.38, -0.075], [0.36, -0.08], [0.28, -0.04], [0.12, 0.01], [0.09, 0.02]], 0.046, K.tan, 0, [[[0.15, 0.045], [0.27, 0.04], [0.29, -0.01], [0.17, 0.022]]]);
  bz(g, 0.048, -0.078, 0.078, 0.378, 0.39, K.black);
  c.muzzle.position.set(0, by, -0.748);
  c.support.set(0, 0.008, -0.32);
}

// ------------------------------------------------------------------ equipamento
function zeus(c: BuildCtx) {
  const g = c.g;
  side(g, [[-0.15, 0.062], [0.0, 0.062], [0.042, 0.05], [0.042, 0.0], [-0.15, 0.0]], 0.042, K.yellow);
  bz(g, 0.044, -0.002, 0.064, -0.172, -0.135, K.black);
  bz(g, 0.03, 0.01, 0.02, -0.174, -0.172, K.metal, 0.008);
  bz(g, 0.03, 0.04, 0.05, -0.174, -0.172, K.metal, 0.008);
  bz(g, 0.012, 0.0, 0.012, -0.14, -0.12, K.red);
  pgrip(g, K.black, { z: -0.004, y: 0.002, d: 0.046, h: 0.1, s: 0.026, w: 0.038 });
  tguard(g, K.black, -0.06, -0.004, 0.0, 0.03, 0.012);
  c.muzzle.position.set(0, 0.03, -0.175);
  c.support.set(0, -0.06, 0.01);
  c.grip.set(0, -0.034, 0.03);
}

/** Monta uma das armas do catálogo. Retorna false se o id não for do catálogo. */
export function buildCatalogWeapon(id: WeaponId, c: BuildCtx): boolean {
  if (buildHD(id, c)) return true;
  switch (id) {
    // -------------------------------------------------- pistolas
    case 'glock': pistol(c, { L: 0.186, h: 0.033, w: 0.028, slide: 0x1f2124, frame: K.polyGray, slant: 0.032, rail: true }); return true;
    case 'usp': {
      const mz = pistol(c, { L: 0.19, slide: K.metalDark, frame: K.polymer, hammer: true, nose: 'round', rail: true });
      cz(c.g, 0.008, mz - 0.012, mz, 0.038, K.metal, 8);
      if (noSuppressor) { c.muzzle.position.set(0, 0.038, mz - 0.013); return true; }
      cz(c.g, 0.017, mz - 0.17, mz - 0.012, 0.038, K.black, 10);
      cz(c.g, 0.012, mz - 0.173, mz - 0.17, 0.038, K.metalDark, 10);
      c.muzzle.position.set(0, 0.038, mz - 0.174);
      return true;
    }
    case 'p2000': pistol(c, { L: 0.18, slide: K.metalDark, frame: K.polymer, hammer: true, nose: 'round', rail: true }); return true;
    case 'p250': pistol(c, { L: 0.178, h: 0.033, slide: K.polyGray, frame: K.polymer, hammer: true, nose: 'taper', rail: true }); return true;
    case 'elite': pistol(c, { L: 0.215, slide: K.silver, frame: K.metal, grip: K.metal, panel: K.woodDark, hammer: true, nose: 'round', openTop: true, slant: 0.022 }); return true;
    case 'fiveseven': pistol(c, { L: 0.205, h: 0.031, slide: K.black, frame: K.tanDark, nose: 'taper', rail: true, slant: 0.022, gripH: 0.108 }); return true;
    case 'cz75': {
      pistol(c, { L: 0.19, slide: K.metalDark, frame: K.metalDark, panel: K.polymer, hammer: true, nose: 'round' });
      // carregador reserva preso à frente (empunhadura frontal da versão Auto)
      side(c.g, [[-0.158, 0.003], [-0.12, 0.003], [-0.12, -0.072], [-0.16, -0.072]], 0.024, K.black);
      bz(c.g, 0.03, -0.082, -0.072, -0.164, -0.116, K.metalDark);
      bz(c.g, 0.03, -0.002, 0.008, -0.162, -0.116, K.metalDark);
      return true;
    }
    case 'deagle': deagle(c); return true;
    case 'tec9': tec9(c); return true;
    case 'r8': r8(c); return true;

    // -------------------------------------------------- submetralhadoras
    case 'mac10': mac10(c); return true;
    case 'mp9': mp9(c); return true;
    case 'mp7': mp7(c); return true;
    case 'mp5sd': mp5sd(c); return true;
    case 'ump45': ump45(c); return true;
    case 'p90': p90(c); return true;
    case 'bizon': bizon(c); return true;

    // -------------------------------------------------- escopetas e metralhadoras
    case 'nova': nova(c); return true;
    case 'xm1014': xm1014(c); return true;
    case 'sawedoff': sawedoff(c); return true;
    case 'mag7': mag7(c); return true;
    case 'm249': m249(c); return true;
    case 'negev': negev(c); return true;

    // -------------------------------------------------- fuzis
    case 'ak47': ak47(c); return true;
    case 'm4a1': ar15(c, false); return true;
    case 'm4a1s': ar15(c, true); return true;
    case 'galil': galil(c); return true;
    case 'famas': famas(c); return true;
    case 'sg553': sg553(c); return true;
    case 'aug': aug(c); return true;

    // -------------------------------------------------- snipers
    case 'awp': awp(c); return true;
    case 'ssg08': ssg08(c); return true;
    case 'g3sg1': g3sg1(c); return true;
    case 'scar20': scar20(c); return true;

    // -------------------------------------------------- equipamento
    case 'zeus': zeus(c); return true;
    case 'decoy': {
      c.g.cylY(0.028, 0.1, 0x6b6b3b, [0, 0, 0], 8);
      c.g.cylY(0.03, 0.012, K.polyGray, [0, 0.03, 0], 8);
      c.g.box(0.01, 0.07, 0.02, K.metal, [0.032, 0.02, 0]);
      c.muzzle.position.set(0, 0, -0.05);
      return true;
    }
    default: return false;
  }
}
