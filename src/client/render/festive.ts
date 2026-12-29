import * as THREE from 'three';
import { type MapData, inRect } from '../../shared/map';

/**
 * Decoração de fim de ano: fios de luzes piscando nas paredes, guirlandas, árvores de Natal enfeitadas
 * fora da área de jogo, faixa de "Boas Festas" e fogos de artifício no céu.
 *
 * Tudo é só visual e fica num grupo separado da malha do mapa (liga/desliga na hora pelas configurações).
 * Nada fica no meio da área jogável: luzes e guirlandas ficam coladas nas paredes; árvores, presentes e
 * faixas ficam do lado de fora, para não parecer cobertura que não para bala.
 * Os fogos não fazem som, para não confundir com tiro.
 */

export type FestiveMode = 'auto' | 'on' | 'off';

/** 'auto' liga de 1º de dezembro a 6 de janeiro (Dia de Reis). */
export function festiveActive(mode: FestiveMode | undefined, d = new Date()) {
  if (mode === 'on') return true;
  if (mode === 'off') return false;
  const m = d.getMonth(), day = d.getDate();
  return m === 11 || (m === 0 && day <= 6);
}

/** Ano novo que a faixa deseja (em dezembro, o próximo). */
export function festiveYear(d = new Date()) { return d.getMonth() === 11 ? d.getFullYear() + 1 : d.getFullYear(); }

const BULB_COLORS = [0xff3030, 0x30e060, 0xffc830, 0x3a8cff, 0xfff4e0, 0xff60c0];
const ORNAMENT_COLORS = [0xc4161c, 0xd4a017, 0x1f5fbf, 0xc0c6cc, 0x8a1fa8];
const FW_COLORS = [0xff4040, 0xffd040, 0x40ff80, 0x50a0ff, 0xff70e0, 0xffffff, 0xff9030];

type Spot = { nx: number; nz: number; fx: number; fz: number; a0: number; a1: number; top: number };

const col = new THREE.Color();

/** Geometria acumulada com cor por vértice (vira um único mesh no fim). */
class Acc {
  pos: number[] = [];
  colr: number[] = [];
  add(g: THREE.BufferGeometry, color: number, jitter = 0, rnd?: () => number) {
    const ng = g.index ? g.toNonIndexed() : g;
    const p = ng.getAttribute('position');
    col.setHex(color);
    for (let i = 0; i < p.count; i += 3) {
      const f = jitter && rnd ? 1 - jitter + rnd() * jitter * 2 : 1;
      for (let k = 0; k < 3; k++) {
        this.pos.push(p.getX(i + k), p.getY(i + k), p.getZ(i + k));
        this.colr.push(col.r * f, col.g * f, col.b * f);
      }
    }
    if (ng !== g) ng.dispose();
    g.dispose();
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colr, 3));
    g.computeVertexNormals();
    return g;
  }
  get empty() { return this.pos.length === 0; }
}

export class Festive {
  readonly group = new THREE.Group();
  private bulbMats: THREE.MeshBasicMaterial[] = [];
  private stars: THREE.Object3D[] = [];
  private fw: Fireworks;
  private t = 0;
  private rnd: () => number;
  private bulbs: [Acc, Acc] = [new Acc(), new Acc()];
  private bulbCount = 0;
  private wires: number[] = [];
  /** halo de cada lâmpada (pontos aditivos), nas mesmas duas metades que piscam */
  private glow: [number[], number[]] = [[], []];
  private glowCol: [number[], number[]] = [[], []];
  private glowMats: THREE.PointsMaterial[] = [];

  constructor(private map: MapData, private lite: boolean) {
    let seed = 1337 + map.id.length * 97 + map.id.charCodeAt(0);
    this.rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    this.group.name = 'festive';
    const solid = new Acc(), shiny = new Acc();
    const spots = this.faceSpots();
    // embaralha (determinístico por mapa) e divide: luzes na maioria, guirlandas em algumas
    for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
    const maxBulbs = lite ? 900 : 2600;
    const wreaths = spots.filter((s) => s.top > 2.7 && s.a1 - s.a0 > 3).slice(0, lite ? 6 : 14);
    for (const s of spots) {
      if (this.bulbCount > maxBulbs) break;
      if (this.rnd() < 0.72) this.stringLights(s);
    }
    this.acrossStreets(spots, lite ? 10 : 26);
    for (const s of wreaths) this.wreath(solid, s);
    // árvores grandes perto de cada base (do lado de fora) e algumas menores ao redor
    const b = map.bounds, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    for (const t of ['T', 'CT'] as const) {
      const z = map.spawnZones[t];
      const sx = (z.x0 + z.x1) / 2, sz = (z.z0 + z.z1) / 2;
      const p = this.outsideToward(sx - cx, sz - cz, 6);
      this.tree(solid, shiny, p.x, p.z, 17);
      const side = { x: -(sz - cz), z: sx - cx };
      const L = Math.hypot(side.x, side.z) || 1;
      const q = this.outsideToward(sx - cx + side.x / L * 14, sz - cz + side.z / L * 14, 5);
      this.banner(q.x, q.z, cx, cz);
    }
    for (let i = 0; i < (lite ? 3 : 6); i++) {
      const a = this.rnd() * Math.PI * 2;
      const p = this.outsideToward(Math.cos(a), Math.sin(a), 6 + this.rnd() * 14);
      this.tree(solid, shiny, p.x, p.z, 4.5 + this.rnd() * 2.5);
    }
    // monta os meshes
    if (!solid.empty) {
      const m = new THREE.Mesh(solid.geometry(), new THREE.MeshLambertMaterial({ vertexColors: true }));
      m.name = 'festive-solid'; m.castShadow = false; m.receiveShadow = true; this.group.add(m);
    }
    if (!shiny.empty) {
      const mat = lite ? new THREE.MeshLambertMaterial({ vertexColors: true }) : new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.28 });
      const m = new THREE.Mesh(shiny.geometry(), mat); m.name = 'festive-ornaments'; this.group.add(m);
    }
    for (const acc of this.bulbs) {
      if (acc.empty) continue;
      const mat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
      this.bulbMats.push(mat);
      const m = new THREE.Mesh(acc.geometry(), mat); m.name = 'festive-bulbs'; this.group.add(m);
    }
    const glowTex = softDot();
    for (let h = 0; h < 2; h++) {
      if (!this.glow[h].length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.glow[h], 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(this.glowCol[h], 3));
      const mat = new THREE.PointsMaterial({ size: lite ? 0.34 : 0.44, map: glowTex, vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false });
      this.glowMats.push(mat);
      const pts = new THREE.Points(g, mat); pts.name = 'festive-glow'; pts.renderOrder = 3; this.group.add(pts);
    }
    if (this.wires.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.wires, 3));
      const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x1c1c1c }));
      l.name = 'festive-wires'; this.group.add(l);
    }
    this.fw = new Fireworks(map, lite);
    this.group.add(this.fw.points);
    this.group.traverse((o) => { o.matrixAutoUpdate = false; o.updateMatrix(); });
    for (const s of this.stars) s.matrixAutoUpdate = true;
  }

  set visible(v: boolean) { this.group.visible = v; }
  get visible() { return this.group.visible; }

  update(dt: number) {
    if (!this.group.visible) return;
    this.t += dt;
    // as duas metades das lâmpadas piscam alternadas, com uma onda lenta por cima
    const k = 0.5 + 0.5 * Math.sin(this.t * 3.2);
    const wave = 0.85 + 0.15 * Math.sin(this.t * 0.7);
    this.bulbMats[0]?.color.setScalar((0.35 + 0.65 * k) * wave);
    this.bulbMats[1]?.color.setScalar((0.35 + 0.65 * (1 - k)) * wave);
    if (this.glowMats[0]) this.glowMats[0].opacity = (0.15 + 0.75 * k) * wave;
    if (this.glowMats[1]) this.glowMats[1].opacity = (0.15 + 0.75 * (1 - k)) * wave;
    for (const s of this.stars) s.rotation.y += dt * 0.6;
    this.fw.update(dt);
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (mat) for (const x of Array.isArray(mat) ? mat : [mat]) { (x as THREE.MeshBasicMaterial).map?.dispose(); x.dispose(); }
    });
    this.group.removeFromParent();
  }

  // ---------------------------------------------------------------- posição
  private walkable(x: number, z: number) {
    if (!this.map.walkable.some((r) => inRect(r, x, z))) return false;
    return !this.map.boxes.some((o) => o.vis && x > o.min.x && x < o.max.x && z > o.min.z && z < o.max.z && o.min.y < 1.5 && o.max.y > 0.3);
  }

  /** Faces de paredes altas (do chão para cima) com área andável na frente. */
  private faceSpots(): Spot[] {
    const out: Spot[] = [];
    for (const b of this.map.boxes) {
      if (!b.vis || b.door !== undefined || b.glass !== undefined) continue;
      if (b.max.y - b.min.y < 2.4 || b.min.y > 0.5) continue;
      for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const a0 = nx ? b.min.z : b.min.x, a1 = nx ? b.max.z : b.max.x;
        if (a1 - a0 < 2.5) continue;
        const fx = nx > 0 ? b.max.x : b.min.x, fz = nz > 0 ? b.max.z : b.min.z;
        let ok = 0;
        const N = 5;
        for (let i = 0; i < N; i++) {
          const a = a0 + (a1 - a0) * (i + 0.5) / N;
          const x = nx ? fx + nx * 0.7 : a, z = nx ? a : fz + nz * 0.7;
          if (this.walkable(x, z)) ok++;
        }
        if (ok / N < 0.6) continue;
        out.push({ nx, nz, fx, fz, a0, a1, top: b.max.y });
      }
    }
    return out;
  }

  /** Ponto fora do mapa na direção (dx, dz) a partir do centro, `d` metros além da borda. */
  private outsideToward(dx: number, dz: number, d: number) {
    const b = this.map.bounds, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    const L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L;
    const hx = (b.x1 - b.x0) / 2, hz = (b.z1 - b.z0) / 2;
    const tEdge = Math.min(ux ? hx / Math.abs(ux) : Infinity, uz ? hz / Math.abs(uz) : Infinity);
    return { x: cx + ux * (tEdge + d), z: cz + uz * (tEdge + d) };
  }

  // ---------------------------------------------------------------- peças
  private bulb(x: number, y: number, z: number, color: number, r: number) {
    const g = new THREE.OctahedronGeometry(r, 0);
    g.scale(1, 1.35, 1);
    g.translate(x, y, z);
    const h = this.bulbCount++ % 2;
    this.bulbs[h].add(g, color);
    col.setHex(color);
    this.glow[h].push(x, y, z); this.glowCol[h].push(col.r, col.g, col.b);
  }

  /** Fio de luzes ao longo do topo de uma parede, caindo em curvas entre os pontos de apoio. */
  private stringLights(s: Spot) {
    const y0 = Math.min(s.top - 0.12, 4.4);
    const len = s.a1 - s.a0 - 0.3;
    const segs = Math.max(1, Math.round(len / 2.6));
    const sag = 0.28;
    const step = 0.36;
    const pt = (a: number) => {
      const u = (a - (s.a0 + 0.15)) / len * segs;
      const t = u - Math.floor(u);
      const y = y0 - sag * 4 * t * (1 - t);
      const off = 0.07;
      return s.nx ? { x: s.fx + s.nx * off, y, z: a } : { x: a, y, z: s.fz + s.nz * off };
    };
    let prev = pt(s.a0 + 0.15);
    let i = Math.floor(this.rnd() * BULB_COLORS.length);
    for (let a = s.a0 + 0.15 + step / 2; a < s.a1 - 0.15; a += step) {
      const p = pt(a);
      this.wires.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
      this.bulb(p.x, p.y - 0.06, p.z, BULB_COLORS[i++ % BULB_COLORS.length], 0.065);
      prev = p;
    }
  }

  /** Fios de luzes atravessando ruas e becos por cima (entre paredes de frente uma para a outra). */
  private acrossStreets(spots: Spot[], max: number) {
    const Y = 4.3;
    let n = 0;
    const tall = spots.filter((s) => s.top >= Y + 0.2);
    for (let i = 0; i < tall.length && n < max; i++) {
      const s1 = tall[i];
      for (let j = 0; j < tall.length && n < max; j++) {
        const s2 = tall[j];
        // mesma direção, normais opostas, s1 olhando para s2
        if (s1.nx !== -s2.nx || s1.nz !== -s2.nz || (s1.nx + s1.nz) <= 0) continue;
        const d = s1.nx ? s2.fx - s1.fx : s2.fz - s1.fz;
        if (d < 3.5 || d > 16) continue;
        const a0 = Math.max(s1.a0, s2.a0) + 1, a1 = Math.min(s1.a1, s2.a1) - 1;
        if (a1 - a0 < 0.5) continue;
        for (let a = a0 + ((a1 - a0) % 7) / 2; a <= a1 && n < max; a += 7) {
          // não passa por dentro de teto
          const mx = s1.nx ? s1.fx + d / 2 : a, mz = s1.nx ? a : s1.fz + d / 2;
          if (this.map.ceilings.some((r) => inRect(r, mx, mz))) continue;
          const steps = Math.max(6, Math.round(d / 0.42));
          let prev: [number, number, number] | null = null;
          for (let k = 0; k <= steps; k++) {
            const t = k / steps;
            const y = Y - 0.7 * 4 * t * (1 - t);
            const x = s1.nx ? s1.fx + d * t : a, z = s1.nx ? a : s1.fz + d * t;
            if (prev) this.wires.push(prev[0], prev[1], prev[2], x, y, z);
            if (k > 0 && k < steps) this.bulb(x, y - 0.06, z, BULB_COLORS[(k + n) % BULB_COLORS.length], 0.07);
            prev = [x, y, z];
          }
          n++;
        }
      }
    }
  }

  /** Guirlanda presa na parede (anel verde, laço vermelho e frutinhas). */
  private wreath(acc: Acc, s: Spot) {
    const a = (s.a0 + s.a1) / 2 + (this.rnd() - 0.5) * (s.a1 - s.a0 - 1.5);
    const yaw = Math.atan2(s.nx, s.nz);
    const at = (lx: number, ly: number, lz: number) => {
      const off = 0.09 + lz;
      const c = Math.cos(yaw), sn = Math.sin(yaw);
      const x = (s.nx ? s.fx + s.nx * off : a) + lx * c, z = (s.nx ? a : s.fz + s.nz * off) - lx * sn;
      return [x, 2.05 + ly, z] as const;
    };
    const ring = new THREE.TorusGeometry(0.46, 0.15, 6, 16);
    ring.rotateY(yaw);
    const [x, y, z] = at(0, 0, 0);
    ring.translate(x, y, z);
    acc.add(ring, 0x1f5a2a, 0.18, this.rnd);
    for (const sx of [-1, 1]) {
      const bow = new THREE.BoxGeometry(0.22, 0.15, 0.06);
      bow.rotateZ(sx * 0.5); bow.rotateY(yaw);
      const p = at(sx * 0.12, -0.45, 0.07);
      bow.translate(p[0], p[1], p[2]);
      acc.add(bow, 0xc0182a);
    }
    for (let k = 0; k < 7; k++) {
      const ang = this.rnd() * Math.PI * 2;
      const berry = new THREE.IcosahedronGeometry(0.05, 0);
      const p = at(Math.cos(ang) * 0.46, Math.sin(ang) * 0.46, 0.12);
      berry.translate(p[0], p[1], p[2]);
      acc.add(berry, 0xd01818);
    }
  }

  /** Árvore de Natal: camadas de cone, enfeites, espiral de luzes, estrela e presentes. */
  private tree(acc: Acc, shiny: Acc, x: number, z: number, h: number) {
    const trunk = new THREE.CylinderGeometry(h * 0.04, h * 0.05, h * 0.14, 7);
    trunk.translate(x, h * 0.07, z);
    acc.add(trunk, 0x5a3a22, 0.1, this.rnd);
    const tiers = 4;
    const cone = (yb: number, r: number, ch: number) => {
      const g = new THREE.ConeGeometry(r, ch, 10, 1);
      g.translate(x, yb + ch / 2, z);
      acc.add(g, 0x1d5a2e, 0.22, this.rnd);
    };
    const base = h * 0.12;
    const layers: { yb: number; r: number; ch: number }[] = [];
    for (let i = 0; i < tiers; i++) {
      const f = i / tiers;
      const r = h * 0.34 * (1 - f * 0.72), ch = h * 0.34;
      const yb = base + h * 0.2 * i;
      cone(yb, r, ch); layers.push({ yb, r, ch });
    }
    const topY = layers[tiers - 1].yb + layers[tiers - 1].ch;
    // raio da árvore numa altura (envelope das camadas)
    const radiusAt = (y: number) => {
      let r = 0;
      for (const L of layers) if (y >= L.yb && y <= L.yb + L.ch) r = Math.max(r, L.r * (1 - (y - L.yb) / L.ch));
      return r;
    };
    // enfeites
    const n = Math.round(h * (this.lite ? 2.5 : 5));
    for (let i = 0; i < n; i++) {
      const y = base + 0.3 + this.rnd() * (topY - base - 1.2);
      const r = radiusAt(y) * 0.92;
      if (r < 0.2) continue;
      const a = this.rnd() * Math.PI * 2;
      const g = new THREE.IcosahedronGeometry(h * 0.018 + 0.05, 1);
      g.translate(x + Math.cos(a) * r, y, z + Math.sin(a) * r);
      shiny.add(g, ORNAMENT_COLORS[Math.floor(this.rnd() * ORNAMENT_COLORS.length)]);
    }
    // espiral de luzes
    const turns = 5, per = Math.round(h * (this.lite ? 6 : 11));
    for (let i = 0; i < per; i++) {
      const t = i / per;
      const y = base + 0.2 + t * (topY - base - 0.8);
      const r = radiusAt(y) * 0.98 + 0.04;
      const a = t * turns * Math.PI * 2;
      this.bulb(x + Math.cos(a) * r, y, z + Math.sin(a) * r, BULB_COLORS[i % BULB_COLORS.length], 0.035 + h * 0.004);
    }
    // estrela no topo (gira devagar)
    const sh = new THREE.Shape();
    const R = h * 0.07, r0 = R * 0.45;
    for (let i = 0; i < 10; i++) {
      const ang = Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r0 : R;
      if (i === 0) sh.moveTo(Math.cos(ang) * rr, Math.sin(ang) * rr); else sh.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
    }
    const sg = new THREE.ExtrudeGeometry(sh, { depth: R * 0.3, bevelEnabled: false });
    sg.translate(0, 0, -R * 0.15);
    const star = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0xffd34a, toneMapped: false }));
    star.position.set(x, topY + R * 0.7, z);
    this.group.add(star); this.stars.push(star);
    // presentes na base
    const np = Math.max(3, Math.round(h * 0.6));
    for (let i = 0; i < np; i++) {
      const a = this.rnd() * Math.PI * 2, d = h * 0.22 + this.rnd() * h * 0.18;
      const w = 0.35 + this.rnd() * 0.45, ph = 0.3 + this.rnd() * 0.4, dd = 0.35 + this.rnd() * 0.45;
      const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, ry = this.rnd() * Math.PI;
      const c = [0xc4161c, 0x1f5fbf, 0xd4a017, 0x2f8a3a, 0xe8e8e8, 0x8a1fa8][i % 6];
      const ribbon = c === 0xd4a017 || c === 0xe8e8e8 ? 0xc4161c : 0xf2d06b;
      const box = new THREE.BoxGeometry(w, ph, dd); box.rotateY(ry); box.translate(px, ph / 2, pz); acc.add(box, c);
      const r1 = new THREE.BoxGeometry(w + 0.02, ph + 0.02, 0.07); r1.rotateY(ry); r1.translate(px, ph / 2, pz); acc.add(r1, ribbon);
      const r2 = new THREE.BoxGeometry(0.07, ph + 0.02, dd + 0.02); r2.rotateY(ry); r2.translate(px, ph / 2, pz); acc.add(r2, ribbon);
    }
  }

  /** Faixa "Boas Festas · Feliz <ano>" em dois postes, virada para o centro do mapa. */
  private banner(x: number, z: number, cx: number, cz: number) {
    const cv = document.createElement('canvas');
    cv.width = 1024; cv.height = 240;
    const c = cv.getContext('2d')!;
    const grd = c.createLinearGradient(0, 0, 0, 240);
    grd.addColorStop(0, '#9e1020'); grd.addColorStop(1, '#6a0a16');
    c.fillStyle = grd; c.fillRect(0, 0, 1024, 240);
    c.strokeStyle = '#f2c14e'; c.lineWidth = 10; c.strokeRect(12, 12, 1000, 216);
    c.fillStyle = '#f2c14e';
    for (let i = 0; i < 26; i++) { c.beginPath(); c.arc(40 + i * 37.6, 30, 4, 0, Math.PI * 2); c.fill(); c.beginPath(); c.arc(40 + i * 37.6, 210, 4, 0, Math.PI * 2); c.fill(); }
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '900 92px "Barlow Condensed", Impact, system-ui, sans-serif';
    c.fillStyle = '#fff6e0'; c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 8;
    c.fillText(`BOAS FESTAS · FELIZ ${festiveYear()}`, 512, 124);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const W = 12, H = W * 240 / 1024, y = 8.6;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, side: THREE.DoubleSide, fog: true }));
    plane.position.set(x, y, z);
    plane.rotation.y = Math.atan2(cx - x, cz - z);
    this.group.add(plane);
    const yaw = plane.rotation.y;
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, y + H / 2, 6), new THREE.MeshLambertMaterial({ color: 0x3a3330 }));
      post.position.set(x + Math.cos(yaw) * (W / 2 - 0.2) * s, (y + H / 2) / 2, z - Math.sin(yaw) * (W / 2 - 0.2) * s);
      this.group.add(post);
    }
    // fio de luzes em cima da faixa
    const ax = Math.cos(yaw), az = -Math.sin(yaw);
    for (let i = 0; i <= 28; i++) {
      const t = i / 28, lx = (t - 0.5) * W;
      this.bulb(x + ax * lx, y + H / 2 + 0.12, z + az * lx, BULB_COLORS[i % BULB_COLORS.length], 0.07);
    }
  }
}

/** Ponto suave (gradiente radial) para halos e faíscas. */
function softDot() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const c = cv.getContext('2d')!;
  const grd = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.25, 'rgba(255,255,255,.7)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = grd; c.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
}

/** Fogos de artifício: foguete sobe, estoura em esfera colorida que cai e apaga. Sem som. */
class Fireworks {
  readonly points: THREE.Points;
  private n: number;
  private pos: Float32Array;
  private colr: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private max: Float32Array;
  private base: Float32Array;
  /** 0 livre, 1 faísca, 2 foguete */
  private kind: Uint8Array;
  private next = 1;
  private cursor = 0;
  private cx: number; private cz: number; private R: number;

  constructor(map: MapData, private lite: boolean) {
    this.n = lite ? 420 : 1200;
    this.pos = new Float32Array(this.n * 3);
    this.colr = new Float32Array(this.n * 3);
    this.vel = new Float32Array(this.n * 3);
    this.life = new Float32Array(this.n);
    this.max = new Float32Array(this.n);
    this.base = new Float32Array(this.n * 3);
    this.kind = new Uint8Array(this.n);
    for (let i = 0; i < this.n; i++) this.pos[i * 3 + 1] = -999;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.colr, 3).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 40, 0), 1e4);
    const tex = softDot();
    const mat = new THREE.PointsMaterial({ size: 2.2, map: tex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false, sizeAttenuation: true });
    this.points = new THREE.Points(g, mat);
    this.points.name = 'festive-fireworks';
    this.points.frustumCulled = false;
    this.points.renderOrder = 2;
    const b = map.bounds;
    this.cx = (b.x0 + b.x1) / 2; this.cz = (b.z0 + b.z1) / 2;
    this.R = Math.hypot(b.x1 - b.x0, b.z1 - b.z0) / 2;
  }

  private alloc() {
    for (let k = 0; k < this.n; k++) {
      const i = (this.cursor + k) % this.n;
      if (this.kind[i] === 0) { this.cursor = (i + 1) % this.n; return i; }
    }
    return -1;
  }

  private spawn(i: number, kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, color: number) {
    this.kind[i] = kind;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = life; this.max[i] = life;
    col.setHex(color);
    this.base[i * 3] = col.r; this.base[i * 3 + 1] = col.g; this.base[i * 3 + 2] = col.b;
  }

  private launch() {
    const i = this.alloc();
    if (i < 0) return;
    const a = Math.random() * Math.PI * 2, d = this.R + 18 + Math.random() * 32;
    const x = this.cx + Math.cos(a) * d, z = this.cz + Math.sin(a) * d;
    const color = FW_COLORS[Math.floor(Math.random() * FW_COLORS.length)];
    this.spawn(i, 2, x, 2, z, (Math.random() - 0.5) * 2, 30 + Math.random() * 8, (Math.random() - 0.5) * 2, 1.1 + Math.random() * 0.4, color);
  }

  private burst(x: number, y: number, z: number, color: number) {
    const count = this.lite ? 50 : 110;
    const two = Math.random() < 0.4 ? FW_COLORS[Math.floor(Math.random() * FW_COLORS.length)] : color;
    const sp = 11 + Math.random() * 6;
    for (let k = 0; k < count; k++) {
      const i = this.alloc();
      if (i < 0) return;
      // direção uniforme na esfera
      const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
      const v = sp * (0.85 + Math.random() * 0.15);
      this.spawn(i, 1, x, y, z, s * Math.cos(th) * v, u * v, s * Math.sin(th) * v, 1.5 + Math.random() * 0.8, k % 2 ? two : color);
    }
  }

  update(dt: number) {
    this.next -= dt;
    if (this.next <= 0) { this.launch(); if (Math.random() < 0.3) this.launch(); this.next = 0.7 + Math.random() * 1.8; }
    const drag = Math.exp(-dt * 1.6);
    for (let i = 0; i < this.n; i++) {
      const k = this.kind[i];
      if (!k) continue;
      this.life[i] -= dt;
      const j = i * 3;
      if (this.life[i] <= 0) {
        if (k === 2) {
          col.setRGB(this.base[j], this.base[j + 1], this.base[j + 2]);
          const x = this.pos[j], y = this.pos[j + 1], z = this.pos[j + 2];
          this.kind[i] = 0; this.pos[j + 1] = -999;
          this.burst(x, y, z, col.getHex());
        } else { this.kind[i] = 0; this.pos[j + 1] = -999; this.colr[j] = this.colr[j + 1] = this.colr[j + 2] = 0; }
        continue;
      }
      if (k === 1) { this.vel[j] *= drag; this.vel[j + 1] = this.vel[j + 1] * drag - 5.5 * dt; this.vel[j + 2] *= drag; }
      else this.vel[j + 1] -= 9 * dt;
      this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
      const f = this.life[i] / this.max[i];
      // faísca: brilha forte e apaga no fim com cintilação; foguete: rastro fraco
      const b = k === 1 ? Math.min(1, f * 1.6) * (f < 0.35 ? 0.6 + 0.4 * Math.random() : 1) : 0.55;
      this.colr[j] = this.base[j] * b; this.colr[j + 1] = this.base[j + 1] * b; this.colr[j + 2] = this.base[j + 2] * b;
    }
    const g = this.points.geometry;
    (g.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (g.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }
}
