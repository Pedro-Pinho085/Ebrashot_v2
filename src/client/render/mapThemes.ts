import * as THREE from 'three';
import type { Box, MapData, MapTheme } from '../../shared/map';
import type { Finish } from './look';
import { type At, Rich, crenels, desat, richCrate, sahelLamp, sahelWall, shade, shutterWindow } from './mapRich';

/**
 * Acabamento temático das paredes de cada mapa no visual estilizado.
 * Regra de legibilidade: nada volumoso entre 0,4 m e 2,3 m longe das paredes; tudo aqui fica rente à parede.
 */

type Walkable = (x: number, z: number) => boolean;

interface Face { at: At; ry: number; fx: number; fz: number; L: number; T: number; top: number }

/** Percorre as duas faces longas de um bloco que dão para área jogável. */
function eachFace(b: Box, walkable: Walkable, fn: (f: Face) => void, minL = 3) {
  const w = b.max.x - b.min.x, d = b.max.z - b.min.z;
  const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;
  const alongX = w >= d, L = alongX ? w : d, T = alongX ? d : w;
  if (L < minL) return;
  for (const side of [-1, 1]) {
    const fx = alongX ? 0 : side, fz = alongX ? side : 0;
    const px = alongX ? cx : side > 0 ? b.max.x : b.min.x;
    const pz = alongX ? (side > 0 ? b.max.z : b.min.z) : cz;
    if (!walkable(px + fx * 1.5, pz + fz * 1.5) && T > 4) continue;
    const at: At = (t, out) => ({ x: px + (alongX ? t : fx * out), z: pz + (alongX ? fz * out : t) });
    fn({ at, ry: alongX ? 0 : Math.PI / 2, fx, fz, L, T, top: b.max.y });
  }
}

/** Peça rente à face: w ao longo da parede, d para fora (encostada na parede). */
function onFace(r: Rich, f: Face, t: number, y0: number, w: number, h: number, d: number, color: number, o: { f?: Finish; out?: number; rotX?: number; c?: number } = {}) {
  const p = f.at(t, (o.out ?? 0) + d / 2);
  r.piece(w, h, d, color, p.x, y0, p.z, f.ry, { f: o.f, rotX: o.rotX, c: o.c });
}

/** Faixa horizontal ao longo da face inteira. */
function band(r: Rich, f: Face, y0: number, h: number, d: number, color: number, fin?: Finish) {
  onFace(r, f, 0, y0, f.L + 0.02, h, d, color, { f: fin });
}

/** Cilindro vertical rente à parede. */
function vCyl(r: Rich, f: Face, t: number, out: number, y0: number, h: number, rad: number, color: number, fin?: Finish, seg = 6) {
  const g = new THREE.CylinderGeometry(rad, rad, h, seg);
  const p = f.at(t, out);
  g.translate(p.x, y0 + h / 2, p.z);
  r.mesh(g, color, fin, 0.03);
}

/** Cilindro horizontal ao longo da parede (tubo). */
function hCyl(r: Rich, f: Face, t: number, out: number, y: number, len: number, rad: number, color: number, fin?: Finish, seg = 8) {
  const g = new THREE.CylinderGeometry(rad, rad, len, seg);
  g.rotateZ(Math.PI / 2);
  g.rotateY(f.ry);
  const p = f.at(t, out);
  g.translate(p.x, y, p.z);
  r.mesh(g, color, fin, 0.03);
}

/** Objeto qualquer encostado na base da parede (barril, pneu…), já com y. */
function atBase(r: Rich, f: Face, t: number, out: number, g: THREE.BufferGeometry, color: number, fin?: Finish) {
  const p = f.at(t, out);
  g.rotateY(f.ry);
  g.translate(p.x, 0, p.z);
  r.mesh(g, color, fin, 0.05);
}

function barrel(r: Rich, f: Face, t: number, color: number) {
  const g = new THREE.CylinderGeometry(0.29, 0.29, 0.88, 8); g.translate(0, 0.44, 0);
  atBase(r, f, t, 0.38, g, color, 'satin');
  for (const y of [0.22, 0.66]) { const h = new THREE.CylinderGeometry(0.3, 0.3, 0.04, 8); h.translate(0, y, 0); atBase(r, f, t, 0.38, h, shade(color, 0.7), 'metal'); }
  const lid = new THREE.CylinderGeometry(0.26, 0.29, 0.03, 8); lid.translate(0, 0.895, 0); atBase(r, f, t, 0.38, lid, shade(color, 0.85), 'satin');
}

function ropeCoil(r: Rich, f: Face, t: number) {
  const g = new THREE.TorusGeometry(0.24, 0.07, 4, 9); g.rotateX(Math.PI / 2); g.translate(0, 0.07, 0);
  atBase(r, f, t, 0.35, g, 0xb89a62);
}

/** Lâmpada industrial com grade. */
function cagedLamp(r: Rich, f: Face, t: number, y: number, glow: number) {
  onFace(r, f, t, y - 0.05, 0.2, 0.34, 0.04, 0x2c2f33, { f: 'metal' });
  onFace(r, f, t, y + 0.02, 0.16, 0.2, 0.14, glow, { f: 'emit', out: 0.04 });
  onFace(r, f, t, y + 0.22, 0.24, 0.04, 0.2, 0x2c2f33, { f: 'metal', out: 0.02 });
  for (const e of [-0.09, 0.09]) onFace(r, f, t + e, y, 0.02, 0.22, 0.02, 0x3a3d40, { f: 'metal', out: 0.17 });
}

/** Calha de chuva: cano vertical, funil no topo e braçadeiras. */
function drainpipe(r: Rich, f: Face, t: number, color: number) {
  vCyl(r, f, t, 0.1, 0.15, f.top - 0.55, 0.06, color, 'satin');
  onFace(r, f, t, f.top - 0.5, 0.24, 0.22, 0.2, shade(color, 0.9), { f: 'satin' });
  for (let y = 0.8; y < f.top - 0.8; y += 1.8) onFace(r, f, t, y, 0.16, 0.05, 0.16, shade(color, 0.7), { f: 'metal' });
  onFace(r, f, t, 0.05, 0.16, 0.12, 0.26, shade(color, 0.9), { f: 'satin' });
}

/** Placa pintada com faixa clara. */
function signPlate(r: Rich, f: Face, t: number, y: number, color: number) {
  onFace(r, f, t, y, 1.3, 0.55, 0.04, color, { f: 'satin' });
  onFace(r, f, t, y + 0.1, 1.1, 0.08, 0.05, 0xe8e2d0, { f: 'satin' });
  onFace(r, f, t, y + 0.3, 0.5, 0.12, 0.05, 0xe8e2d0, { f: 'satin' });
}

/** Janela industrial de grade com vidro escuro. */
function gridWindow(r: Rich, f: Face, t: number, y0: number, frame: number) {
  const W = 1.8, H = 1.2;
  onFace(r, f, t, y0, W, H, 0.03, 0x1d2731, { f: 'satin' });
  onFace(r, f, t, y0 + H, W + 0.12, 0.07, 0.07, frame, { f: 'metal' });
  onFace(r, f, t, y0 - 0.07, W + 0.12, 0.07, 0.07, frame, { f: 'metal' });
  for (const e of [-W / 2, -W / 6, W / 6, W / 2]) onFace(r, f, t + e, y0, 0.05, H, 0.06, frame, { f: 'metal' });
  onFace(r, f, t, y0 + H * 0.55, W, 0.04, 0.06, frame, { f: 'metal' });
  onFace(r, f, t, y0 - 0.18, W + 0.3, 0.1, 0.18, 0x8a8c88);
}

/** Saída de ar com aletas inclinadas. */
function vent(r: Rich, f: Face, t: number, y: number) {
  onFace(r, f, t, y, 1.0, 0.72, 0.08, 0x52575c, { f: 'metal' });
  for (let k = 0; k < 4; k++) onFace(r, f, t, y + 0.1 + k * 0.15, 0.88, 0.035, 0.12, 0x6c7277, { f: 'metal', out: 0.04, rotX: 0.5 });
}

/** Porta de madeira com batentes, verga e degrau baixo. */
function door(r: Rich, f: Face, t: number, wood: number, frame: number) {
  onFace(r, f, t, 0.12, 1.1, 2.15, 0.06, wood);
  for (const e of [-0.27, 0, 0.27]) onFace(r, f, t + e, 0.2, 0.03, 2.0, 0.02, shade(wood, 0.75), { out: 0.06 });
  for (const e of [-0.62, 0.62]) onFace(r, f, t + e, 0.12, 0.14, 2.3, 0.1, frame);
  onFace(r, f, t, 2.42, 1.5, 0.18, 0.14, frame);
  onFace(r, f, t, 0, 1.5, 0.12, 0.36, shade(frame, 0.9));
  onFace(r, f, t + 0.38, 1.1, 0.04, 0.12, 0.05, 0x2a2a2a, { f: 'metal', out: 0.06 });
}

function leafBlob(r: Rich, x: number, y: number, z: number, s: number, color: number) {
  const g = new THREE.IcosahedronGeometry(s, 0);
  g.scale(1, 0.75, 0.8);
  g.rotateY(r.rnd() * 6);
  g.translate(x, y, z);
  r.mesh(g, color, 'foliage', 0.12);
}

// ------------------------------------------------------------------ Porto (docas)
function portoWall(r: Rich, b: Box, walkable: Walkable) {
  const top = b.max.y;
  r.cbox(b.min.x - 0.06, 0, b.min.z - 0.06, b.max.x + 0.06, 0.42, b.max.z + 0.06, 0x6a6e70, { c: 0.04, bottom: false });
  r.cbox(b.min.x - 0.1, top - 0.22, b.min.z - 0.1, b.max.x + 0.1, top, b.max.z + 0.1, shade(b.color, 0.78), { c: 0.03, f: b.mat === 'metal' ? 'satin' : 'matte' });
  eachFace(b, walkable, (f) => {
    if (b.mat === 'metal') {
      // chapa ondulada: nervuras verticais
      for (let t = -f.L / 2 + 0.3; t < f.L / 2 - 0.2; t += 0.6) onFace(r, f, t, 0.42, 0.09, top - 0.64, 0.05, shade(b.color, 0.86), { f: 'satin' });
      band(r, f, 0.42, 0.5, 0.06, desat(0x7a4228, 0.8)); // ferrugem no pé
    } else if (b.mat === 'brick') {
      for (let y = 1.2; y < top - 0.6; y += 1.4) band(r, f, y, 0.06, 0.03, shade(b.color, 0.8));
    } else {
      for (let t = -f.L / 2 + 3; t < f.L / 2 - 1; t += 3) onFace(r, f, t, 0.42, 0.05, top - 0.64, 0.02, shade(b.color, 0.82));
      band(r, f, 3.4, 0.05, 0.02, shade(b.color, 0.82));
    }
    for (let s = -f.L / 2 + 2.5; s < f.L / 2 - 1.5; s += 5) {
      const q = r.rnd();
      if (q < 0.22 && top > 4.5 && b.mat !== 'metal') gridWindow(r, f, s, 2.6, 0x3d4247);
      else if (q < 0.42) cagedLamp(r, f, s, 3.1, 0xd8ecff);
      else if (q < 0.56) drainpipe(r, f, s, 0x7c8388);
      else if (q < 0.72) signPlate(r, f, s, 2.6, r.pick([0x2f5a8a, 0x9a3b2e, 0xb08a2e, 0x3f6a4a]));
      else if (q < 0.8) {
        // boia salva-vidas
        const g = new THREE.TorusGeometry(0.32, 0.09, 4, 12);
        const p = f.at(s, 0.1); g.rotateY(f.ry); g.translate(p.x, 2.0, p.z);
        r.mesh(g, 0xd8452f, 'satin', 0.02);
      }
    }
    for (let t = -f.L / 2 + 0.8; t < f.L / 2 - 0.8; t += 2.2) {
      const q = r.rnd();
      if (q < 0.12) barrel(r, f, t, r.pick([0x2f5a8a, 0x9a3b2e, 0x3f6a4a]));
      else if (q < 0.2) ropeCoil(r, f, t);
      else if (q < 0.3) {
        // defensa de pneu pendurada
        const g = new THREE.TorusGeometry(0.3, 0.12, 4, 10);
        const p = f.at(t, 0.13); g.rotateY(f.ry); g.translate(p.x, 0.75, p.z);
        r.mesh(g, 0x1e1f21, 'matte', 0.03);
      }
    }
  });
}

/** Contêiner: nervuras, trilhos, cantoneiras e barras de travamento na porta. */
export function richContainer(r: Rich, b: Box) {
  const { min, max } = b;
  const w = max.x - min.x, d = max.z - min.z, h = max.y - min.y;
  const alongX = w >= d, L = alongX ? w : d, T = alongX ? d : w;
  const cx = (min.x + max.x) / 2, cz = (min.z + max.z) / 2;
  const body = desat(b.color, 0.85), dark = shade(body, 0.72);
  r.cbox(min.x + 0.04, min.y, min.z + 0.04, max.x - 0.04, max.y - 0.04, max.z - 0.04, body, { c: 0.03, f: 'satin' });
  const ry = alongX ? 0 : Math.PI / 2;
  const at = (t: number, side: number, out: number) => alongX ? { x: cx + t, z: cz + side * (T / 2 + out) } : { x: cx + side * (T / 2 + out), z: cz + t };
  for (const side of [-1, 1]) {
    for (let t = -L / 2 + 0.3; t < L / 2 - 0.2; t += 0.34) { const p = at(t, side, -0.02); r.piece(0.12, h - 0.34, 0.05, shade(body, 0.9), p.x, min.y + 0.17, p.z, ry, { f: 'satin' }); }
    for (const y of [min.y, max.y - 0.16]) { const p = at(0, side, -0.02); r.piece(L, 0.16, 0.08, dark, p.x, y, p.z, ry, { f: 'satin' }); }
  }
  // portas na ponta: 4 barras verticais e cantoneiras
  const endAt = (s: number, e: number, out: number) => alongX ? { x: cx + e * (L / 2 + out), z: cz + s } : { x: cx + s, z: cz + e * (L / 2 + out) };
  for (const s of [-T * 0.36, -T * 0.12, T * 0.12, T * 0.36]) { const p = endAt(s, 1, 0.01); r.piece(0.05, h - 0.3, 0.05, 0x5a5e62, p.x, min.y + 0.15, p.z, ry, { f: 'metal' }); }
  { const p = endAt(0, 1, 0.0); r.piece(0.03, h - 0.3, 0.04, dark, p.x, min.y + 0.15, p.z, ry + Math.PI / 2); }
  for (const x of [min.x, max.x - 0.18]) for (const z of [min.z, max.z - 0.18]) for (const y of [min.y, max.y - 0.16]) r.cbox(x, y, z, x + 0.18, y + 0.16, z + 0.18, 0x3a3c3f, { c: 0, f: 'metal' });
}

// ------------------------------------------------------------------ Vila
const VILA_SHUTTERS = [0x2f6fa8, 0x3a7a5a, 0x4f97e0, 0x2f8a8a];
const FLOWERS = [0xd8453a, 0xe86a9a, 0xf2e6d6, 0xe8b830, 0xb84a8a];

function vilaWall(r: Rich, b: Box, th: MapTheme, walkable: Walkable) {
  const top = b.max.y, w = b.max.x - b.min.x, d = b.max.z - b.min.z;
  const L = Math.max(w, d), T = Math.min(w, d);
  const roofed = L > 4 && T < 8; // a casa ganha telhado no mapDecor
  r.cbox(b.min.x - 0.08, 0, b.min.z - 0.08, b.max.x + 0.08, 0.6, b.max.z + 0.08, 0xb8ad98, { c: 0.05, bottom: false, jitter: 0.08 });
  if (!roofed) {
    r.cbox(b.min.x - 0.1, top - 0.12, b.min.z - 0.1, b.max.x + 0.1, top, b.max.z + 0.1, th.cornice, { c: 0.03 });
    if (T < 1.5) crenels(r, b, { color: desat(th.cornice, 0.85), spacing: 0.34, hw: 0.08, depth: T + 0.16, h: 0.08, hVar: 0.02 });
  } else {
    r.cbox(b.min.x - 0.12, top - 0.3, b.min.z - 0.12, b.max.x + 0.12, top - 0.1, b.max.z + 0.12, shade(th.sill, 0.95), { c: 0.04 });
  }
  eachFace(b, walkable, (f) => {
    if (b.mat === 'stone' || b.mat === 'brick') for (let y = 1.1; y < top - 0.6; y += 0.9) band(r, f, y, 0.05, 0.02, shade(b.color, 0.8));
    // cunhais de pedra nas pontas
    for (const e of [-1, 1]) for (let y = 0.6, k = 0; y < top - 0.4; y += 0.5, k++) onFace(r, f, e * (f.L / 2 - 0.3 - (k % 2) * 0.1), y, 0.6 - (k % 2) * 0.2, 0.42, 0.04, 0xcfc4ae, { c: 0.02 });
    for (let s = -f.L / 2 + 2; s < f.L / 2 - 1.5; s += 3.5) {
      const q = r.rnd();
      const y0 = top > 4.5 ? 2.5 : 1.1, wh = top > 4.5 ? 1.25 : 1.0;
      if (q < 0.5) {
        shutterWindow(r, f.at, s, f.ry, f.fx, f.fz, th.sill, { y0, wh, shutters: VILA_SHUTTERS, frame: 0xe8e0d0, lintel: 0xd9cdb4 });
        if (r.rnd() < 0.6 && y0 > 2) {
          onFace(r, f, s, y0 - 0.42, 1.1, 0.22, 0.24, 0x8a5a3a, { out: 0.02 });
          for (let k = 0; k < 5; k++) { const p = f.at(s - 0.42 + k * 0.21, 0.15); leafBlob(r, p.x, y0 - 0.16, p.z, 0.1, k % 2 ? 0x4f8a3a : r.pick(FLOWERS)); }
        }
      } else if (q < 0.65 && top > 3) door(r, f, s, r.pick([0x5a3a22, 0x2f5a7a, 0x3a5a3a]), 0xd9cdb4);
      else if (q < 0.78 && top > 4) sahelLamp(r, f.at, s, f.ry, 2.9, 0xffc878);
    }
    for (let t = -f.L / 2 + 0.6; t < f.L / 2 - 0.6; t += 1.8) {
      if (r.rnd() > 0.16) continue;
      const p = f.at(t, 0.3);
      r.pot(p.x, p.z, 0.7 + r.rnd() * 0.4, r.pick([0xb5623a, 0xc77a45]));
      leafBlob(r, p.x, 0.55, p.z, 0.22, r.pick([0x4f8a3a, 0x5f9a42]));
    }
  });
}

// ------------------------------------------------------------------ Usina
function usinaWall(r: Rich, b: Box, walkable: Walkable) {
  const top = b.max.y;
  r.cbox(b.min.x - 0.12, top - 0.35, b.min.z - 0.12, b.max.x + 0.12, top, b.max.z + 0.12, shade(b.color, 0.85), { c: 0.04 });
  eachFace(b, walkable, (f) => {
    // faixa zebrada no rodapé
    const n = Math.floor(f.L / 0.7);
    for (let i = 0; i < n; i++) onFace(r, f, -f.L / 2 + (i + 0.5) * (f.L / n), 0, f.L / n * 0.98, 0.4, 0.04, i % 2 ? 0x1c1c1c : 0xd9a820, { f: 'satin' });
    if (b.mat === 'metal') for (let t = -f.L / 2 + 0.35; t < f.L / 2 - 0.2; t += 0.7) onFace(r, f, t, 0.4, 0.1, top - 0.75, 0.05, shade(b.color, 0.86), { f: 'satin' });
    else if (b.mat === 'brick') for (let y = 1.2; y < top - 0.6; y += 1.4) band(r, f, y, 0.06, 0.03, shade(b.color, 0.8));
    else {
      for (let t = -f.L / 2 + 2.5; t < f.L / 2 - 1; t += 2.5) onFace(r, f, t, 0.4, 0.05, top - 0.75, 0.02, shade(b.color, 0.8));
      for (let y = 2.6; y < top - 0.6; y += 2.6) band(r, f, y, 0.05, 0.02, shade(b.color, 0.8));
    }
    // tubulação ao longo da parede, com flanges e suportes
    if (top > 4.5 && r.rnd() < 0.65) {
      const y = top - 1.1, col = r.pick([0x7a8288, 0x8a6a3a, 0x4a6a8a]);
      hCyl(r, f, 0, 0.32, y, f.L - 0.4, 0.15, col, 'satin');
      for (let t = -f.L / 2 + 1.5; t < f.L / 2 - 1; t += 3) {
        hCyl(r, f, t, 0.32, y, 0.1, 0.2, shade(col, 0.8), 'metal');
        onFace(r, f, t, y - 0.3, 0.08, 0.14, 0.36, 0x3a3d40, { f: 'metal' });
      }
    }
    for (let s = -f.L / 2 + 2.2; s < f.L / 2 - 1.5; s += 4.5) {
      const q = r.rnd();
      if (q < 0.25 && top > 4.5) vent(r, f, s, 2.6);
      else if (q < 0.45) cagedLamp(r, f, s, 2.9, 0xffc070);
      else if (q < 0.6) {
        // quadro elétrico com eletroduto
        onFace(r, f, s, 1.0, 0.55, 0.75, 0.2, 0x5a6a5a, { f: 'satin', c: 0.02 });
        onFace(r, f, s - 0.1, 1.55, 0.1, 0.08, 0.04, 0xd9a820, { out: 0.2 });
        vCyl(r, f, s + 0.15, 0.08, 1.75, top - 2.1, 0.035, 0x6a7075, 'metal', 5);
      } else if (q < 0.72) {
        // placa de perigo: losango amarelo
        const p = f.at(s, 0.03);
        r.piece(0.5, 0.5, 0.03, 0xe0b020, p.x, 2.0, p.z, f.ry, { rotZ: Math.PI / 4, f: 'satin' });
        r.piece(0.1, 0.24, 0.035, 0x1c1c1c, p.x, 2.2, p.z, f.ry);
      } else if (q < 0.82 && top > 4.5) drainpipe(r, f, s, 0x6a7075);
    }
    for (let t = -f.L / 2 + 0.8; t < f.L / 2 - 0.8; t += 2.4) if (r.rnd() < 0.12) barrel(r, f, t, r.pick([0xd9a820, 0x3a5a8a, 0x5a6a3a]));
  });
}

// ------------------------------------------------------------------ Gelo
const ICE = 0xdcefff, SNOW = 0xf3f7fb;

function geloWall(r: Rich, b: Box, walkable: Walkable) {
  const top = b.max.y;
  const wood = b.mat === 'wood';
  r.cbox(b.min.x - 0.07, 0, b.min.z - 0.07, b.max.x + 0.07, 0.45, b.max.z + 0.07, wood ? 0x6a6e72 : shade(b.color, 0.8), { c: 0.05, bottom: false, jitter: 0.08 });
  // capa de neve que transborda um pouco
  r.cbox(b.min.x - 0.14, top, b.min.z - 0.14, b.max.x + 0.14, top + 0.2, b.max.z + 0.14, SNOW, { c: 0.08, jitter: 0.02 });
  eachFace(b, walkable, (f) => {
    if (wood) {
      // toras horizontais com as pontas saindo nos cantos
      for (let y = 0.45, k = 0; y < top - 0.2; y += 0.3, k++) {
        band(r, f, y, 0.27, 0.06, shade(b.color, k % 2 ? 0.92 : 1.04));
        if (k % 2 === 0) for (const e of [-1, 1]) { const g = new THREE.CylinderGeometry(0.13, 0.13, 0.36, 6); g.rotateX(Math.PI / 2); g.rotateY(f.ry); const p = f.at(e * (f.L / 2 - 0.12), 0.12); g.translate(p.x, y + 0.13, p.z); r.mesh(g, shade(b.color, 1.15), 'matte', 0.04); }
      }
    } else for (let y = 1.0; y < top - 0.5; y += 0.8) band(r, f, y, 0.05, 0.02, shade(b.color, 0.8));
    // pingentes de gelo sob a capa de neve
    for (let t = -f.L / 2 + 0.3; t < f.L / 2 - 0.3; t += 0.45) {
      if (r.rnd() < 0.45) continue;
      const len = 0.15 + r.rnd() * 0.45;
      const g = new THREE.ConeGeometry(0.05, len, 4); g.rotateX(Math.PI);
      const p = f.at(t, 0.1); g.translate(p.x, top - len / 2, p.z);
      r.mesh(g, ICE, 'satin', 0.02);
    }
    for (let s = -f.L / 2 + 1.8; s < f.L / 2 - 1.2; s += 3.6) {
      const q = r.rnd();
      const y0 = top > 4.5 ? 2.4 : 1.1, wh = top > 4.5 ? 1.2 : 0.95;
      if (q < 0.5) {
        // janela acesa: contraste quente contra a neve fria
        shutterWindow(r, f.at, s, f.ry, f.fx, f.fz, SNOW, { y0, wh, pane: 0xffbf72, paneF: 'emit', frame: 0x5a4030, lintel: 0x4a3426, noShutters: true });
        onFace(r, f, s, y0 - 0.08, 1.2, 0.06, 0.3, SNOW, { out: 0.02 });
      } else if (q < 0.7) sahelLamp(r, f.at, s, f.ry, top > 4.5 ? 2.8 : 1.95, 0xffbf72);
      else if (q < 0.82 && top > 2.8) door(r, f, s, 0x4a3426, 0x6a4a34);
    }
    for (let t = -f.L / 2 + 0.6; t < f.L / 2 - 0.6; t += 1.6) {
      const q = r.rnd();
      if (q < 0.3) { const p = f.at(t, 0.35); const g = new THREE.IcosahedronGeometry(0.45 + r.rnd() * 0.3, 0); g.scale(1.3, 0.35, 0.8); g.rotateY(r.rnd() * 6); g.translate(p.x, 0.02, p.z); r.mesh(g, SNOW, 'matte', 0.03); }
      else if (q < 0.4) {
        // pilha de lenha
        for (let k = 0; k < 9; k++) {
          const row = Math.floor(k / 3), col = k % 3;
          if (row === 2 && col !== 1) continue;
          const g = new THREE.CylinderGeometry(0.08, 0.08, 0.55, 6); g.rotateZ(Math.PI / 2); g.rotateY(f.ry + Math.PI / 2);
          const p = f.at(t + (col - 1) * 0.17 + (row % 2) * 0.08, 0.35); g.translate(p.x, 0.08 + row * 0.15, p.z);
          r.mesh(g, r.pick([0x8a6440, 0x7a5636, 0x9a744a]), 'matte', 0.04);
        }
      }
    }
  });
}

// ------------------------------------------------------------------ Templo
const MOSS = [0x4f6a2f, 0x5c7a35, 0x3f5a26];

function temploWall(r: Rich, b: Box, walkable: Walkable) {
  const top = b.max.y;
  const stone = b.color;
  r.cbox(b.min.x - 0.12, 0, b.min.z - 0.12, b.max.x + 0.12, 0.7, b.max.z + 0.12, shade(stone, 0.82), { c: 0.08, bottom: false, jitter: 0.1 });
  r.cbox(b.min.x - 0.1, top - 0.3, b.min.z - 0.1, b.max.x + 0.1, top, b.max.z + 0.1, shade(stone, 1.06), { c: 0.06, jitter: 0.1 });
  // topo em ruína: ameias irregulares com falhas e musgo por cima
  crenels(r, b, { color: shade(stone, 0.98), spacing: 1.5, hw: 0.4, h: 0.25, hVar: 0.6, gap: 0.3 });
  const w = b.max.x - b.min.x, d = b.max.z - b.min.z;
  for (let k = 0; k < Math.min(8, Math.ceil((w * d) / 12)); k++) {
    const x = b.min.x + 0.2 + r.rnd() * (w - 0.4), z = b.min.z + 0.2 + r.rnd() * (d - 0.4);
    const sx = 0.4 + r.rnd() * 1.2, sz = 0.3 + r.rnd() * 0.8;
    r.cbox(Math.max(b.min.x - 0.05, x - sx / 2), top, Math.max(b.min.z - 0.05, z - sz / 2), Math.min(b.max.x + 0.05, x + sx / 2), top + 0.06 + r.rnd() * 0.06, Math.min(b.max.z + 0.05, z + sz / 2), r.pick(MOSS), { c: 0.03, f: 'foliage', jitter: 0.1 });
  }
  eachFace(b, walkable, (f) => {
    // fiadas de pedra e alguns blocos salientes
    for (let y = 1.3; y < top - 0.5; y += 0.65) band(r, f, y, 0.04, 0.02, shade(stone, 0.72));
    for (let k = 0; k < Math.floor(f.L / 5); k++) {
      const t = -f.L / 2 + 1 + r.rnd() * (f.L - 2), y = 0.7 + Math.floor(r.rnd() * ((top - 1.6) / 0.65)) * 0.65;
      onFace(r, f, t, y + 0.03, 1.0 + r.rnd() * 0.8, 0.59, 0.06, shade(stone, 0.9 + r.rnd() * 0.18), { c: 0.03 });
    }
    // trepadeiras com folhas
    for (let t = -f.L / 2 + 1; t < f.L / 2 - 1; t += 2.4) {
      if (r.rnd() < 0.5) continue;
      const vh = 1.2 + r.rnd() * (top - 1.8), c = r.pick(MOSS);
      onFace(r, f, t, top - vh, 0.12 + r.rnd() * 0.2, vh, 0.04, c, { f: 'foliage' });
      for (let y = top - 0.3; y > top - vh; y -= 0.6 + r.rnd() * 0.4) { const p = f.at(t + (r.rnd() - 0.5) * 0.3, 0.1); leafBlob(r, p.x, y, p.z, 0.16 + r.rnd() * 0.14, shade(c, 0.9 + r.rnd() * 0.3)); }
    }
    for (let s = -f.L / 2 + 2.5; s < f.L / 2 - 1.5; s += 5) {
      const q = r.rnd();
      if (q < 0.3 && top > 3.5) {
        // painel de glifos em relevo
        const y = 1.9, c = shade(stone, 1.1);
        onFace(r, f, s, y, 1.1, 0.08, 0.06, c); onFace(r, f, s, y + 1.02, 1.1, 0.08, 0.06, c);
        for (const e of [-0.51, 0.51]) onFace(r, f, s + e, y, 0.08, 1.1, 0.06, c);
        onFace(r, f, s, y + 0.25, 0.5, 0.1, 0.05, c); onFace(r, f, s, y + 0.25, 0.1, 0.6, 0.05, c);
        onFace(r, f, s, y + 0.75, 0.3, 0.1, 0.05, c);
      } else if (q < 0.55) {
        // tocha: suporte, cuia e chama
        const y = 2.5;
        onFace(r, f, s, y - 0.4, 0.08, 0.5, 0.18, 0x3a3028, { f: 'metal' });
        const p = f.at(s, 0.22);
        const cup = new THREE.CylinderGeometry(0.14, 0.08, 0.16, 6); cup.translate(p.x, y + 0.08, p.z); r.mesh(cup, 0x4a3a2a, 'metal', 0.03);
        const fl = new THREE.ConeGeometry(0.1, 0.32, 5); fl.translate(p.x, y + 0.32, p.z); r.mesh(fl, 0xff8a3a, 'emit', 0.05);
      }
    }
    for (let t = -f.L / 2 + 0.7; t < f.L / 2 - 0.7; t += 1.5) {
      const q = r.rnd(), p = f.at(t, 0.4);
      if (q < 0.18) { for (let k = 0; k < 4; k++) { const g = new THREE.ConeGeometry(0.28, 0.5, 4); g.rotateZ(0.6); g.rotateY(k * 1.57 + r.rnd()); g.translate(p.x, 0.22, p.z); r.mesh(g, r.pick(MOSS), 'foliage', 0.1); } }
      else if (q < 0.3) r.rock(p.x, 0, p.z, 0.14 + r.rnd() * 0.16, shade(stone, 0.8));
    }
  });
}

// ------------------------------------------------------------------ despacho
/** Monta um bloco do mapa no visual estilizado. Devolve true se já desenhou o corpo. */
export function richBox(r: Rich, b: Box, map: MapData, walkable: Walkable, lift: number): void {
  const w = b.max.x - b.min.x, h = b.max.y - b.min.y, d = b.max.z - b.min.z;
  if (b.mat === 'wood' && w <= 1.6 && d <= 1.6 && h <= 1.6) { richCrate(r, b); return; }
  if (b.mat === 'metal' && h > 2 && h < 3.2 && b.min.y < 0.01 && Math.min(w, d) <= 3.2 && Math.max(w, d) >= 4) { richContainer(r, b); return; }
  const id = map.id, th = map.theme;
  const tall = h > 4 && b.min.y === 0;
  const dressed = b.min.y < 0.01 && (tall || (h >= 2.8 && id === 'gelo' && b.mat === 'wood'));
  const color = b.mat === 'brick' ? desat(b.color, 0.72) : id === 'templo' && b.mat === 'stone' ? shade(desat(b.color, 0.3), 1.08) : b.color;
  const fin: Finish = b.mat === 'metal' ? 'satin' : b.mat === 'tile' || b.mat === 'glass' ? 'satin' : b.mat === 'grass' ? 'foliage' : 'matte';
  r.cbox(b.min.x, b.min.y, b.min.z, b.max.x, b.max.y + lift, b.max.z, color, {
    c: tall ? 0.12 : Math.min(0.07, h * 0.2), f: fin, jitter: id === 'templo' ? 0.07 : 0.035, ao: h > 1.2 ? 2.2 : 0,
  });
  if (!dressed) return;
  const bb: Box = { ...b, color };
  switch (id) {
    case 'sahel': sahelWall(r, bb, th, walkable); break;
    case 'porto': portoWall(r, bb, walkable); break;
    case 'vila': vilaWall(r, bb, th, walkable); break;
    case 'usina': usinaWall(r, bb, walkable); break;
    case 'gelo': geloWall(r, bb, walkable); break;
    case 'templo': temploWall(r, bb, walkable); break;
  }
}

/** Relevo facetado fora da área jogável, por tema. */
export function richTerrain(map: MapData, r: Rich) {
  const cfg: Record<string, { amp: number; color: number; f?: Finish; flat?: [number, number, number][] }> = {
    sahel: { amp: 1, color: map.theme.ground },
    porto: { amp: 0, color: 0x5e6366 },
    vila: { amp: 0.7, color: 0x7f9a5a },
    usina: { amp: 0.35, color: 0x6a6a5e },
    gelo: { amp: 0.8, color: 0xeef3f7, flat: [[map.bounds.x1 + 34, map.bounds.z0 - 20, 30]] },
    templo: { amp: 0.9, color: 0x4a6a32 },
  };
  const c = cfg[map.id] ?? { amp: 0.6, color: map.theme.ground };
  const g = new THREE.PlaneGeometry(500, 500, c.amp ? 60 : 1, c.amp ? 60 : 1);
  g.rotateX(-Math.PI / 2);
  const pos = g.getAttribute('position');
  const b = map.bounds;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const dx = Math.max(b.x0 - x, x - b.x1, 0), dz = Math.max(b.z0 - z, z - b.z1, 0);
    let k = THREE.MathUtils.smoothstep(Math.hypot(dx, dz), 3, 30) * c.amp;
    for (const [fx, fz, fr] of c.flat ?? []) k *= THREE.MathUtils.smoothstep(Math.hypot(x - fx, z - fz), fr * 0.8, fr * 1.4);
    const n = Math.sin(x * 0.045 + Math.cos(z * 0.03) * 2) * 0.5 + Math.sin(z * 0.06 + x * 0.02) * 0.35 + Math.sin((x + z) * 0.11) * 0.15;
    pos.setY(i, -0.05 + k * (2.2 + n * 2.6) + k * k * 4 * Math.sign(c.amp));
  }
  r.mesh(g, c.color, c.f ?? 'matte', 0.07);
}
