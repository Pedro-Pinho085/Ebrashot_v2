import * as THREE from 'three';
import type { MapData } from '../../shared/map';

/**
 * Identidade visual de cada mapa: marcos ao redor, horizonte próprio e acabamento nas paredes.
 * Tudo aqui é só visual (não entra na colisão): não muda navegação dos bots, linhas de tiro nem spawns.
 */

type Parts = THREE.BufferGeometry[];
const col = new THREE.Color();

/** Vértices coloridos com leve sombreado vertical (topo mais claro, base mais escura). */
function paint(g: THREE.BufferGeometry, color: number, shade = 0.22) {
  g.computeBoundingBox();
  const bb = g.boundingBox!;
  const h = Math.max(0.001, bb.max.y - bb.min.y);
  const pos = g.getAttribute('position');
  const c = new Float32Array(pos.count * 3);
  col.setHex(color);
  for (let i = 0; i < pos.count; i++) {
    const f = 1 - shade + shade * ((pos.getY(i) - bb.min.y) / h);
    c[i * 3] = col.r * f; c[i * 3 + 1] = col.g * f; c[i * 3 + 2] = col.b * f;
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
}

class Decor {
  constructor(public parts: Parts, private seed: number) {}
  rnd = () => { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; };
  pick = <T,>(l: T[]) => l[Math.floor(this.rnd() * l.length)];

  put(geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, rotY = 0, shade = 0.22, rotX = 0, rotZ = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    g.deleteAttribute('uv');
    if (rotX) g.rotateX(rotX);
    if (rotZ) g.rotateZ(rotZ);
    if (rotY) g.rotateY(rotY);
    g.translate(x, y, z);
    paint(g, color, shade);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    this.parts.push(g);
  }
  box(w: number, h: number, d: number, color: number, x: number, y0: number, z: number, rotY = 0) {
    this.put(new THREE.BoxGeometry(w, h, d), color, x, y0 + h / 2, z, rotY, 0.12);
  }
  cyl(rTop: number, rBot: number, h: number, color: number, x: number, y0: number, z: number, seg = 8, open = false) {
    this.put(new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, open), color, x, y0 + h / 2, z);
  }
  cone(r: number, h: number, color: number, x: number, y0: number, z: number, seg = 6, rotY = 0) {
    this.put(new THREE.ConeGeometry(r, h, seg), color, x, y0 + h / 2, z, rotY);
  }
  blob(r: number, color: number, x: number, y: number, z: number, sy = 1) {
    const g = new THREE.IcosahedronGeometry(r, 0);
    g.scale(1, sy, 1);
    this.put(g, color, x, y, z, this.rnd() * 6, 0.3);
  }
  /** Prisma triangular (telhado de duas águas) ao longo de X. */
  roof(w: number, d: number, h: number, color: number, x: number, y0: number, z: number, rotY = 0) {
    const g = new THREE.CylinderGeometry(1, 1, w, 3, 1);
    g.rotateZ(Math.PI / 2);
    g.rotateX(Math.PI / 6 + Math.PI);
    g.scale(1, h / 1.5, d / 1.732);
    this.put(g, color, x, y0 + h * 0.33, z, rotY, 0.3);
  }
}

/** Ponto fora da área jogável, a uma distância d da borda. */
function outside(m: MapData, dc: Decor, dMin: number, dMax: number) {
  const b = m.bounds;
  const d = dMin + dc.rnd() * (dMax - dMin);
  const side = Math.floor(dc.rnd() * 4);
  const t = dc.rnd();
  const x = side < 2 ? b.x0 - d + t * (b.x1 - b.x0 + 2 * d) : side === 2 ? b.x0 - d : b.x1 + d;
  const z = side < 2 ? (side === 0 ? b.z0 - d : b.z1 + d) : b.z0 - d + t * (b.z1 - b.z0 + 2 * d);
  return { x, z, yaw: Math.atan2(x, z) };
}

// ------------------------------------------------------------------ peças temáticas
function palm(dc: Decor, x: number, z: number) {
  const h = 6 + dc.rnd() * 4;
  const lean = (dc.rnd() - 0.5) * 0.25;
  dc.put(new THREE.CylinderGeometry(0.18, 0.3, h, 6), 0x8a6a42, x, h / 2, z, 0, 0.25, 0, lean);
  const tx = x - Math.sin(lean) * h, ty = h;
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + dc.rnd() * 0.4;
    const leaf = new THREE.BoxGeometry(3.2, 0.08, 0.7);
    leaf.translate(1.5, 0, 0);
    leaf.rotateZ(-0.35);
    dc.put(leaf, dc.pick([0x4f7a2a, 0x5f8a32, 0x3f6a22]), tx, ty, z, a, 0.1);
  }
}

function pine(dc: Decor, x: number, z: number, snow: boolean, s = 1) {
  dc.cyl(0.25 * s, 0.35 * s, 2 * s, 0x5a4030, x, 0, z, 5);
  const green = dc.pick([0x2f5a3a, 0x29503a, 0x355f40]);
  for (let i = 0; i < 3; i++) {
    const r = (2.6 - i * 0.7) * s, h = (3 - i * 0.5) * s, y = (1.5 + i * 1.6) * s;
    dc.cone(r, h, green, x, y, z, 7, dc.rnd());
    if (snow) dc.cone(r * 0.55, h * 0.42, 0xf2f6fa, x, y + h * 0.58, z, 7, dc.rnd());
  }
}

function roundTree(dc: Decor, x: number, z: number, s = 1, leaf = 0x4f7a34) {
  dc.cyl(0.25 * s, 0.4 * s, 3 * s, 0x6a4a30, x, 0, z, 6);
  dc.blob(2.4 * s, leaf, x, 4.2 * s, z, 0.85);
  dc.blob(1.6 * s, leaf, x + 1.2 * s, 3.6 * s, z + 0.6 * s, 0.85);
}

function house(dc: Decor, x: number, z: number, yaw: number, wall: number, roofC: number) {
  const w = 6 + dc.rnd() * 4, d = 5 + dc.rnd() * 3, h = 4 + dc.rnd() * 3;
  dc.box(w, h, d, wall, x, 0, z, yaw);
  dc.roof(w + 0.6, d + 0.8, 2.4, roofC, x, h, z, yaw);
}

function container(dc: Decor, x: number, y: number, z: number, yaw: number) {
  dc.box(2.5, 2.6, 6.1, dc.pick([0xb5472f, 0x2f6fa5, 0x3f8a4a, 0xd9a531, 0x8a8f96, 0xc76a2a]), x, y, z, yaw);
}

function crane(dc: Decor, x: number, z: number, yaw: number) {
  const c = 0xd9a531, h = 24;
  for (const [dx, dz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) {
    const cx = x + dx * Math.cos(yaw) + dz * Math.sin(yaw), cz = z - dx * Math.sin(yaw) + dz * Math.cos(yaw);
    dc.box(0.7, h, 0.7, c, cx, 0, cz);
  }
  dc.box(8, 1.2, 8, c, x, h, z, yaw);
  // lança comprida para o "mar"
  dc.box(1.2, 1, 30, 0xc23a2a, x + Math.sin(yaw) * 10, h + 1.2, z + Math.cos(yaw) * 10, yaw);
  dc.box(3, 2.2, 3, 0x3a3d42, x, h + 1.2, z, yaw);
}

function coolingTower(dc: Decor, x: number, z: number) {
  dc.put(new THREE.CylinderGeometry(7, 10, 14, 18, 1, true), 0xa9a7a1, x, 7, z);
  dc.put(new THREE.CylinderGeometry(7.6, 7, 14, 18, 1, true), 0xb3b1ab, x, 21, z);
  dc.put(new THREE.CylinderGeometry(7.4, 7.6, 1, 18, 1, true), 0x8d8b86, x, 28.5, z);
}

function chimney(dc: Decor, x: number, z: number) {
  const h = 30 + dc.rnd() * 10;
  const n = 8;
  for (let i = 0; i < n; i++) dc.cyl(1.4 - i * 0.05, 1.45 - i * 0.05, h / n, i % 2 ? 0xc23a2a : 0xe8e8e8, x, (i * h) / n, z, 10);
}

function tank(dc: Decor, x: number, z: number) {
  const r = 3 + dc.rnd() * 2, h = 5 + dc.rnd() * 4;
  dc.cyl(r, r, h, dc.pick([0x9aa3a8, 0xc4c7c2, 0x7a8a6a]), x, 0, z, 14);
  dc.put(new THREE.SphereGeometry(r, 14, 4, 0, Math.PI * 2, 0, Math.PI / 2), 0x8d969b, x, h, z);
}

function domeBuilding(dc: Decor, x: number, z: number) {
  dc.box(12, 7, 12, 0xe2cfa6, x, 0, z);
  dc.put(new THREE.SphereGeometry(5, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0x3f8a8a, x, 7, z);
  dc.cyl(0.9, 1.1, 18, 0xe8d6b0, x + 8, 0, z + 5, 8);
  dc.cone(1.3, 3, 0x3f8a8a, x + 8, 18, z + 5, 8);
}

function steppedPyramid(dc: Decor, x: number, z: number) {
  for (let i = 0; i < 6; i++) {
    const w = 26 - i * 4;
    dc.box(w, 3, w, i % 2 ? 0x7d7f68 : 0x8e9478, x, i * 3, z);
  }
  dc.box(5, 4, 5, 0x6a6c58, x, 18, z);
}

function statue(dc: Decor, x: number, z: number, yaw: number) {
  dc.box(2.4, 1.6, 2.4, 0x7d7f68, x, 0, z, yaw);
  dc.box(1.3, 3, 0.9, 0x8e9478, x, 1.6, z, yaw);
  dc.box(1.1, 1.1, 1.1, 0x8e9478, x, 4.6, z, yaw);
}

// ------------------------------------------------------------------ horizonte
function horizon(dc: Decor, kind: string, base: number) {
  const n = kind === 'dunes' ? 18 : 28;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + dc.rnd() * 0.2;
    const r = 120 + dc.rnd() * 45;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (kind === 'dunes') {
      // dunas: largas e baixas
      const g = new THREE.SphereGeometry(30 + dc.rnd() * 20, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2);
      g.scale(1, 0.22 + dc.rnd() * 0.15, 0.6 + dc.rnd() * 0.5);
      dc.put(g, base, x, -1, z, a, 0.35);
    } else if (kind === 'peaks') {
      // montanhas nevadas: picos altos com topo branco
      const h = 40 + dc.rnd() * 45, rr = 20 + dc.rnd() * 14;
      dc.put(new THREE.ConeGeometry(rr, h, 6), base, x, h / 2 - 2, z, dc.rnd() * 2, 0.35);
      dc.put(new THREE.ConeGeometry(rr * 0.42, h * 0.42, 6), 0xf4f8fb, x, h - 2 - h * 0.21, z, dc.rnd() * 2, 0.1);
    } else if (kind === 'city') {
      // silhueta de cidade/porto
      const w = 8 + dc.rnd() * 14, h = 10 + dc.rnd() * 40;
      dc.box(w, h, w * 0.8, dc.pick([0x6b7480, 0x7d8690, 0x5c6470]), x, -1, z, a);
    } else if (kind === 'industry') {
      const h = 14 + dc.rnd() * 22;
      dc.box(10 + dc.rnd() * 14, h, 10, dc.pick([0x6f6b62, 0x7d786d, 0x5f5b54]), x, -1, z, a);
      if (dc.rnd() < 0.35) dc.cyl(1.2, 1.5, h + 16, 0x8a8680, x + 3, -1, z, 8);
    } else if (kind === 'jungle') {
      const s = 2.2 + dc.rnd() * 1.8;
      dc.blob(6 * s, dc.pick([0x2f4f25, 0x3a5e2a, 0x28451f]), x, 4 * s, z, 0.7);
    } else {
      // colinas verdes suaves
      const g = new THREE.SphereGeometry(26 + dc.rnd() * 18, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2);
      g.scale(1, 0.4 + dc.rnd() * 0.3, 1);
      dc.put(g, base, x, -2, z, a, 0.3);
    }
  }
}

// ------------------------------------------------------------------ acabamento das paredes
function wallTrim(m: MapData, dc: Decor, rich: boolean) {
  const id = m.id;
  for (const b of m.boxes) {
    if (!b.vis) continue;
    const w = b.max.x - b.min.x, h = b.max.y - b.min.y, d = b.max.z - b.min.z;
    const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;
    const tall = h > 4 && b.min.y === 0;
    if (id === 'gelo' && b.max.y >= 0.5 && w * d < 400) {
      // neve acumulada no topo de tudo
      dc.box(w + 0.08, 0.07, d + 0.08, 0xf4f8fb, cx, b.max.y, cz);
    }
    if (!tall) continue;
    const alongX = w >= d;
    const L = alongX ? w : d;
    if (id === 'vila' && L > 4 && Math.min(w, d) < 8) {
      // telhado de telha sobre as casas
      dc.roof(L + 0.4, Math.min(w, d) + 1, 1.8, dc.pick([0xa8452f, 0xb5563a, 0x96402b]), cx, b.max.y + 0.15, cz, alongX ? 0 : Math.PI / 2);
    }
    for (const side of [-1, 1]) {
      // faces longas: x fixo se a parede corre em Z, z fixo se corre em X
      const fx = alongX ? 0 : side, fz = alongX ? side : 0;
      const px = alongX ? cx : side > 0 ? b.max.x : b.min.x;
      const pz = alongX ? (side > 0 ? b.max.z : b.min.z) : cz;
      const ry = alongX ? 0 : Math.PI / 2;
      if (rich && id !== 'sahel') continue; // o visual estilizado tem acabamento próprio (mapThemes)
      if (id === 'usina') {
        // faixa zebrada no rodapé e tubulação no alto
        const n = Math.floor(L / 0.8);
        for (let i = 0; i < n; i++) {
          const t = -L / 2 + (i + 0.5) * (L / n);
          dc.box(L / n * 0.98, 0.4, 0.04, i % 2 ? 0x1c1c1c : 0xe0b020, px + (alongX ? t : fx * 0.02), 0.05, pz + (alongX ? fz * 0.02 : t), ry);
        }
        if (dc.rnd() < 0.5) dc.put(new THREE.CylinderGeometry(0.18, 0.18, L, 8), 0x7a8288, px + fx * 0.3, h - 0.7, pz + fz * 0.3, alongX ? 0 : Math.PI / 2, 0.2, 0, Math.PI / 2);
      } else if (id === 'templo') {
        // trepadeiras escorrendo do alto
        const n = Math.floor(L / 2.5);
        for (let i = 0; i < n; i++) {
          if (dc.rnd() < 0.45) continue;
          const t = -L / 2 + (i + 0.5) * (L / n);
          const vh = 1.2 + dc.rnd() * (h - 1.6);
          dc.box(0.5 + dc.rnd() * 0.6, vh, 0.05, dc.pick([0x3f6a2a, 0x4f7a32, 0x2f5a22]), px + (alongX ? t : fx * 0.03), h - vh, pz + (alongX ? fz * 0.03 : t), ry);
        }
      } else if (id === 'sahel') {
        // faixas de pano coloridas penduradas rente à parede (bandeirolas de mercado)
        const n = Math.floor(L / 5);
        for (let i = 0; i < n; i++) {
          if (dc.rnd() < 0.6) continue;
          const t = -L / 2 + (i + 0.5) * (L / n);
          const c = dc.pick([0xc0392b, 0x2e86c1, 0xd4ac0d, 0x8e44ad, 0x27ae60]);
          dc.box(alongX ? 1.1 : 0.04, 2.2, alongX ? 0.04 : 1.1, c, px + (alongX ? t : fx * 0.03), h - 2.6, pz + (alongX ? fz * 0.03 : t));
          dc.box(alongX ? 1.3 : 0.06, 0.12, alongX ? 0.06 : 1.3, 0x6a4a2a, px + (alongX ? t : fx * 0.04), h - 0.45, pz + (alongX ? fz * 0.04 : t));
        }
      } else if (id === 'porto') {
        // faixa de ferrugem e número pintado (listra) a meia altura
        dc.box(alongX ? L : 0.04, 0.35, alongX ? 0.04 : L, 0x8a4a2a, px + fx * 0.02, 0.9, pz + fz * 0.02);
        dc.box(alongX ? L : 0.04, 0.12, alongX ? 0.04 : L, 0xd9a531, px + fx * 0.025, 1.35, pz + fz * 0.025);
      }
    }
  }
}

/** Retângulos do mar do Porto (x0, z0, x1, z1), em y = SEA_Y; vazio nos outros mapas. */
export const SEA_Y = -0.02;
export function seaRects(m: MapData): [number, number, number, number][] {
  if (m.id !== 'porto') return [];
  const b = m.bounds, W = 160;
  return [[b.x0 - W, b.z0 - W, b.x1 + W, b.z0 - 14], [b.x0 - W, b.z1 + 14, b.x1 + W, b.z1 + W], [b.x0 - W, b.z0 - 14, b.x0 - 20, b.z1 + 14], [b.x1 + 20, b.z0 - 14, b.x1 + W, b.z1 + 14]];
}

/** Adiciona a decoração temática do mapa às partes da malha estática. */
export function addMapDecor(m: MapData, parts: Parts, rich = false) {
  const dc = new Decor(parts, 7 + m.id.length * 131);
  const th = m.theme;
  switch (m.id) {
    case 'sahel':
      horizon(dc, 'dunes', th.hills);
      for (let i = 0; i < 26; i++) { const p = outside(m, dc, 4, 30); palm(dc, p.x, p.z); }
      for (let i = 0; i < 2; i++) { const p = outside(m, dc, 26, 40); domeBuilding(dc, p.x, p.z); }
      for (let i = 0; i < 8; i++) { const p = outside(m, dc, 8, 34); house(dc, p.x, p.z, p.yaw, 0xe2cfa6, 0xc9a56c); }
      break;
    case 'porto': {
      horizon(dc, 'city', th.hills);
      // mar ao redor
      const b = m.bounds;
      for (const [x0, z0, x1, z1] of seaRects(m)) {
        const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, 8, 8);
        g.rotateX(-Math.PI / 2);
        dc.put(g, 0x2d6a8a, (x0 + x1) / 2, SEA_Y, (z0 + z1) / 2, 0, 0);
      }
      for (let i = 0; i < 40; i++) {
        const p = outside(m, dc, 3, 13);
        const stack = 1 + Math.floor(dc.rnd() * 3);
        const yaw = Math.round(dc.rnd()) * Math.PI / 2;
        for (let k = 0; k < stack; k++) container(dc, p.x, k * 2.6, p.z, yaw);
      }
      for (let i = 0; i < 4; i++) { const p = outside(m, dc, 10, 14); crane(dc, p.x, p.z, p.yaw); }
      // navio cargueiro e farol
      const sx = b.x1 + 46, sz = (b.z0 + b.z1) / 2;
      dc.box(18, 7, 70, 0x3a3f45, sx, -1, sz);
      dc.box(18.2, 1.2, 70.2, 0xa83a2a, sx, -1, sz);
      dc.box(12, 9, 10, 0xe8e8e8, sx, 6, sz + 26);
      for (let k = 0; k < 8; k++) container(dc, sx + (k % 2 ? 3 : -3), 6, sz - 24 + Math.floor(k / 2) * 7, 0);
      dc.cyl(2.2, 3, 22, 0xe8e8e8, b.x0 - 40, 0, b.z1 + 30, 10);
      dc.cyl(2.25, 2.25, 3, 0xc23a2a, b.x0 - 40, 8, b.z1 + 30, 10);
      dc.cyl(1.8, 2.2, 3, 0xf2d06b, b.x0 - 40, 22, b.z1 + 30, 10);
      break;
    }
    case 'vila':
      horizon(dc, 'hills', 0x6f9a4a);
      for (let i = 0; i < 18; i++) { const p = outside(m, dc, 6, 34); house(dc, p.x, p.z, p.yaw, dc.pick([0xeee6d6, 0xf2e2c4, 0xe8d8c8, 0xdfe8ef]), dc.pick([0xa8452f, 0xb5563a])); }
      for (let i = 0; i < 22; i++) { const p = outside(m, dc, 3, 40); roundTree(dc, p.x, p.z, 0.8 + dc.rnd() * 0.6); }
      {
        // torre da igreja
        const b = m.bounds, x = (b.x0 + b.x1) / 2 + 6, z = b.z1 + 18;
        dc.box(6, 20, 6, 0xf2ead8, x, 0, z);
        dc.box(6.6, 0.5, 6.6, 0xd9c49c, x, 14, z);
        dc.cone(4.6, 8, 0xa8452f, x, 20, z, 4, Math.PI / 4);
        dc.box(0.3, 2.4, 0.3, 0x333333, x, 28, z);
        dc.box(1.4, 0.3, 0.3, 0x333333, x, 29.3, z);
      }
      break;
    case 'usina':
      horizon(dc, 'industry', th.hills);
      for (let i = 0; i < 2; i++) { const p = outside(m, dc, 30, 40); coolingTower(dc, p.x, p.z); }
      for (let i = 0; i < 4; i++) { const p = outside(m, dc, 14, 30); chimney(dc, p.x, p.z); }
      for (let i = 0; i < 12; i++) { const p = outside(m, dc, 4, 22); tank(dc, p.x, p.z); }
      for (let i = 0; i < 10; i++) {
        // tubulação aérea entre os prédios
        const p = outside(m, dc, 2, 12);
        const y = 7 + dc.rnd() * 4;
        dc.put(new THREE.CylinderGeometry(0.5, 0.5, 18, 8), 0x8a8f96, p.x, y, p.z, p.yaw, 0.2, Math.PI / 2);
        // pilares de sustentação nas pontas
        for (const e of [-8, 8]) dc.box(0.5, y, 0.5, 0x5f646a, p.x + Math.sin(p.yaw) * e, 0, p.z + Math.cos(p.yaw) * e, p.yaw);
      }
      break;
    case 'gelo':
      horizon(dc, 'peaks', 0x7d8a96);
      for (let i = 0; i < 46; i++) { const p = outside(m, dc, 2, 38); pine(dc, p.x, p.z, true, 0.8 + dc.rnd() * 0.9); }
      for (let i = 0; i < 6; i++) { const p = outside(m, dc, 10, 30); house(dc, p.x, p.z, p.yaw, 0x7a5a3e, 0xf4f8fb); }
      {
        // lago congelado
        const b = m.bounds;
        const g = new THREE.CircleGeometry(22, 20);
        g.rotateX(-Math.PI / 2);
        dc.put(g, 0xa9d3e6, b.x1 + 34, 0.01, b.z0 - 20, 0, 0);
      }
      break;
    case 'templo':
      horizon(dc, 'jungle', th.hills);
      {
        const b = m.bounds;
        steppedPyramid(dc, (b.x0 + b.x1) / 2, b.z1 + 34);
      }
      for (let i = 0; i < 34; i++) { const p = outside(m, dc, 3, 36); roundTree(dc, p.x, p.z, 1 + dc.rnd() * 0.9, dc.pick([0x2f4f25, 0x3a5e2a, 0x456a2f])); }
      for (let i = 0; i < 8; i++) { const p = outside(m, dc, 3, 10); statue(dc, p.x, p.z, p.yaw + Math.PI); }
      break;
    default:
      horizon(dc, 'hills', th.hills);
  }
  wallTrim(m, dc, rich);
}
