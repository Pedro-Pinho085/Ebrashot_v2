import * as THREE from 'three';
import { buildCatalogWeapon, setNoSuppressor, side } from './weaponCatalog';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Team } from '../../shared/constants';
import { type WeaponId, WEAPONS } from '../../shared/weapons';
import { type SkinDef, skinById, skinColor } from '../../shared/skins';

/** Material único com cores por vértice: um draw call por peça mesclada. */
export const VC_MAT = new THREE.MeshLambertMaterial({ vertexColors: true });
export const GLOW_MAT = new THREE.MeshBasicMaterial({ color: 0xff2a2a });

// ---------------------------------------------------------------- superfícies das armas
/** Tipo de superfície por vértice: decide o padrão procedural e o brilho no WEAPON_MAT. */
export const enum Surf { Plain = 0, Wood = 1, Metal = 2, Polymer = 3, Glass = 4, Paint = 5, Leather = 6 }

/** Superfície das cores conhecidas da paleta das armas; o resto é deduzido pela cor. */
const SURF_BY_COLOR = new Map<number, Surf>([
  [0x26282b, Surf.Metal], [0x474c52, Surf.Metal], [0x6a7077, Surf.Metal], [0x303337, Surf.Metal], [0xb9bdc3, Surf.Metal],
  [0xd8dade, Surf.Metal], [0xb08d3c, Surf.Metal], [0x1f2124, Surf.Polymer], [0x1b1c1e, Surf.Polymer], [0x2a2c30, Surf.Polymer],
  [0x3d4045, Surf.Polymer], [0x55595e, Surf.Glass], [0x8a6d2c, Surf.Glass], [0x2d6fb3, Surf.Glass], [0x5b7a3a, Surf.Glass],
  [0x4f5a33, Surf.Paint], [0x3c4527, Surf.Paint], [0x56663a, Surf.Paint], [0x3f4c2a, Surf.Paint], [0xa8916a, Surf.Paint],
  [0x7d6b4b, Surf.Paint], [0x4a5a3a, Surf.Paint], [0xd9b200, Surf.Paint], [0x6b6b3b, Surf.Paint], [0x2a2420, Surf.Leather],
  [0x3a3029, Surf.Leather], [0x23262a, Surf.Leather], [0x3a4048, Surf.Polymer], [0xb98a68, Surf.Leather], [0x151311, Surf.Leather],
]);
const _hsl = { h: 0, s: 0, l: 0 };
function surfOf(color: number): Surf {
  const k = SURF_BY_COLOR.get(color);
  if (k !== undefined) return k;
  new THREE.Color(color).getHSL(_hsl);
  if (_hsl.s > 0.4 && _hsl.h > 0.015 && _hsl.h < 0.1) return Surf.Wood;
  if (_hsl.s < 0.12) return _hsl.l > 0.2 ? Surf.Metal : Surf.Polymer;
  return Surf.Paint;
}

/**
 * Material das armas e das mãos: Phong com cor por vértice + padrão procedural em espaço do objeto
 * (veio de madeira, metal escovado, polímero pontilhado, luva de couro) e brilho por superfície.
 * Nenhuma textura externa: tudo sai de ruído no shader.
 */
export const WEAPON_MAT = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 48, specular: 0x3a3a3a });
WEAPON_MAT.onBeforeCompile = (sh) => {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float surf;\nvarying float vSurf;\nvarying vec3 vObj;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = surf;\nvObj = position;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', `#include <common>
varying float vSurf;
varying vec3 vObj;
float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float surfK = 1.0;
float surfSpec = 0.6;
float surfEnv = 0.0;
float surfRim = 0.1;`)
    .replace('#include <color_fragment>', `#include <color_fragment>
{
  int s = int(vSurf + 0.5);
  vec3 p = vObj;
  if (s == 1) { // madeira: veios ao longo do comprimento (Z)
    float w = n3(p * vec3(18.0, 60.0, 4.0)) * 5.0;
    float ring = sin(p.y * 190.0 + p.x * 70.0 + w);
    surfK = 0.7 + 0.3 * smoothstep(-0.2, 1.0, ring) + 0.1 * n3(p * vec3(300.0, 300.0, 25.0));
    surfSpec = 0.35;
  } else if (s == 2) { // metal: escovado no sentido do cano + manchas de desgaste
    surfK = 0.84 + 0.2 * n3(p * vec3(500.0, 500.0, 10.0)) + 0.08 * n3(p * 40.0);
    surfSpec = 1.7;
    surfEnv = 0.45; surfRim = 0.22;
  } else if (s == 3) { // polímero: pontilhado fino
    surfK = 0.84 + 0.22 * n3(p * 480.0);
    surfSpec = 0.45;
    surfEnv = 0.08;
  } else if (s == 4) { // vidro / plástico translúcido / lente
    surfK = 1.05;
    surfSpec = 2.4;
    surfEnv = 0.35; surfRim = 0.3;
  } else if (s == 5) { // pintura: grão fino + leve variação de tom
    surfK = 0.86 + 0.12 * n3(p * 380.0) + 0.1 * n3(p * 22.0);
    surfSpec = 0.7;
    surfEnv = 0.1;
  } else if (s == 6) { // couro / luva: poros e dobras
    surfK = 0.8 + 0.22 * n3(p * 420.0) + 0.08 * n3(p * 60.0);
    surfSpec = 0.3;
    surfRim = 0.05;
  }
  diffuseColor.rgb *= surfK;
}`)
    .replace('#include <specularmap_fragment>', '#include <specularmap_fragment>\nspecularStrength *= surfSpec;')
    // reflexo de um "céu" falso (metal/vidro) + fresnel nas bordas: dá volume sem texturas nem envMap
    .replace('#include <opaque_fragment>', `{
  vec3 vd = normalize(vViewPosition);
  float fr = pow(1.0 - clamp(abs(dot(normal, vd)), 0.0, 1.0), 3.0);
  vec3 sky = mix(vec3(0.3, 0.26, 0.2), vec3(0.95, 0.97, 1.0), clamp(normal.y * 0.5 + 0.5, 0.0, 1.0));
  outgoingLight += sky * diffuseColor.rgb * surfEnv + sky * fr * surfRim;
}
#include <opaque_fragment>`);
};

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _c = new THREE.Color();

/** Construtor de geometria low poly com cores por vértice e mescla final. Com surf=true grava a superfície por vértice (WEAPON_MAT). */
/** Skin aplicada às armas montadas agora (só durante buildWeapon). */
let activeSkin: SkinDef | null = null;
let skinPart = 0;

export class GeoBuilder {
  parts: THREE.BufferGeometry[] = [];
  constructor(public surf = false) {}

  add(geo: THREE.BufferGeometry, color: number, pos: [number, number, number], rot: [number, number, number] = [0, 0, 0], scl: [number, number, number] = [1, 1, 1]) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.deleteAttribute('uv');
    _e.set(rot[0], rot[1], rot[2]);
    _q.setFromEuler(_e);
    _m.compose(new THREE.Vector3(...pos), _q, new THREE.Vector3(...scl));
    g.applyMatrix4(_m);
    const n = g.getAttribute('position').count;
    const cols = new Float32Array(n * 3);
    const orig = color;
    if (activeSkin && this.surf) color = skinColor(activeSkin, color, skinPart++);
    _c.setHex(color);
    // leve variação por face para o visual low poly
    for (let i = 0; i < n; i++) {
      const f = 0.94 + (((i / 3) | 0) % 3) * 0.03;
      cols[i * 3] = _c.r * f; cols[i * 3 + 1] = _c.g * f; cols[i * 3 + 2] = _c.b * f;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    if (this.surf) g.setAttribute('surf', new THREE.BufferAttribute(new Float32Array(n).fill(activeSkin?.kind === 'metal' ? Surf.Metal : surfOf(orig)), 1));
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    this.parts.push(g);
    return this;
  }

  box(w: number, h: number, d: number, color: number, pos: [number, number, number], rot?: [number, number, number]) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, pos, rot);
  }

  /** Cilindro ao longo do eixo Z. */
  cylZ(r: number, len: number, color: number, pos: [number, number, number], seg = 8, r2 = r) {
    return this.add(new THREE.CylinderGeometry(r2, r, len, seg), color, pos, [Math.PI / 2, 0, 0]);
  }

  cylY(r: number, len: number, color: number, pos: [number, number, number], seg = 8, r2 = r) {
    return this.add(new THREE.CylinderGeometry(r2, r, len, seg), color, pos);
  }

  build(): THREE.BufferGeometry {
    const g = this.parts.length ? mergeGeometries(this.parts, false)! : new THREE.BufferGeometry();
    for (const p of this.parts) p.dispose();
    this.parts = [];
    g.computeBoundingSphere();
    return g;
  }

  mesh(mat: THREE.Material = this.surf ? WEAPON_MAT : VC_MAT) { return new THREE.Mesh(this.build(), mat); }
}

// ---------------------------------------------------------------- cores
const C = {
  metalDark: 0x26282b, metal: 0x474c52, metalLight: 0x6a7077, wood: 0x8a4a1e, woodLight: 0xa9612a, woodDark: 0x5e3416,
  polymer: 0x2a2c30, polymerGray: 0x3d4045, olive: 0x4f5a33, oliveDark: 0x3c4527, silver: 0xb9bdc3, chrome: 0xd8dade,
  lens: 0x2d6fb3, tan: 0xb59a68, red: 0xc03030, blue: 0x2a52b0, cloth: 0xe2d6bb, glass: 0x5b7a3a, he: 0x4d5a2c, black: 0x1b1c1e,
};

/** Arma secundária da Dual Berettas (mão esquerda). */
export interface DualGun { root: THREE.Object3D; muzzle: THREE.Object3D; mag: THREE.Object3D | null; slide: THREE.Object3D | null }

export interface WeaponModel {
  root: THREE.Group;
  mag: THREE.Object3D | null;
  slide: THREE.Object3D | null;
  muzzle: THREE.Object3D;
  /** posição da mão esquerda (apoio) no espaço da arma */
  support: THREE.Vector3;
  /** centro da mão direita na empunhadura */
  grip: THREE.Vector3;
  /** Dual Berettas: grupo da arma direita e a arma da mão esquerda */
  right?: THREE.Object3D;
  left?: DualGun;
  id: WeaponId;
}

/** Distância lateral entre as duas Berettas (espaço da arma). */
export const DUAL_GAP = 0.24;

/** Arma low poly modular. Frente = -Z, origem = empunhadura. `skin` recolore as peças (só armas de fogo). */
export function buildWeapon(id: WeaponId, skin = ''): WeaponModel {
  // sufixo "~ns": USP-S/M4A1-S sem o silenciador
  const ns = skin.endsWith('~ns');
  if (ns) skin = skin.slice(0, -3);
  const def = skinById(skin);
  const firearm = WEAPONS[id] && WEAPONS[id].slot <= 1;
  activeSkin = def && firearm ? def : null;
  skinPart = 0;
  setNoSuppressor(ns);
  try { return buildWeaponRaw(id); } finally { activeSkin = null; setNoSuppressor(false); }
}

function buildWeaponRaw(id: WeaponId): WeaponModel {
  const root = new THREE.Group();
  const g = new GeoBuilder(true);
  const mg = new GeoBuilder(true);
  const sg = new GeoBuilder(true);
  let mag: THREE.Object3D | null = null;
  let slide: THREE.Object3D | null = null;
  const muzzle = new THREE.Object3D();
  muzzle.name = 'muzzle';
  const support = new THREE.Vector3(0, 0.0, -0.3);
  const grip = new THREE.Vector3(0, -0.045, 0.042);
  let magPos: [number, number, number] = [0, 0, 0];
  let slidePos: [number, number, number] = [0, 0, 0];

  switch (id) {
    case 'knife': {
      // faca tática: cabo com dedeiras e anéis, guarda com espora, lâmina clip point com fio chanfrado
      side(g, [[-0.024, 0.015], [0.08, 0.013], [0.088, 0.008], [0.088, -0.012], [0.08, -0.016], [0.055, -0.016], [0.048, -0.012], [0.04, -0.018], [0.03, -0.018], [0.023, -0.012],
        [0.015, -0.018], [0.005, -0.018], [-0.002, -0.012], [-0.012, -0.019], [-0.024, -0.018]], 0.024, C.polymer);
      for (let i = 0; i < 5; i++) g.box(0.0255, 0.022, 0.0035, C.black, [0, 0.0, 0.004 + i * 0.016]);
      g.box(0.026, 0.03, 0.008, C.metalDark, [0, -0.002, 0.091]);
      side(g, [[-0.031, 0.024], [-0.024, 0.024], [-0.024, -0.026], [-0.028, -0.036], [-0.036, -0.034], [-0.031, -0.022]], 0.03, C.metalDark);
      side(g, [[-0.03, 0.013], [-0.15, 0.013], [-0.168, 0.009], [-0.17, 0.0065], [-0.19, -0.006], [-0.03, -0.006]], 0.0056, C.silver);
      side(g, [[-0.168, 0.009], [-0.208, 0.0], [-0.19, -0.006], [-0.17, 0.0065]], 0.0034, C.chrome);
      side(g, [[-0.03, -0.006], [-0.19, -0.006], [-0.208, 0.0], [-0.186, -0.012], [-0.15, -0.016], [-0.04, -0.016], [-0.03, -0.014]], 0.0034, C.chrome);
      g.box(0.0064, 0.0035, 0.09, C.metal, [0, 0.005, -0.09]);
      grip.set(0, 0, 0.032);
      muzzle.position.set(0, 0, -0.21);
      break;
    }
    case 'he': {
      g.add(new THREE.SphereGeometry(0.036, 8, 6), C.he, [0, 0, 0]);
      g.box(0.012, 0.06, 0.02, C.metal, [0.03, 0.03, 0], [0, 0, -0.3]);
      g.cylY(0.012, 0.02, C.metal, [0, 0.04, 0], 6);
      g.add(new THREE.TorusGeometry(0.012, 0.003, 4, 8), C.metalLight, [-0.018, 0.05, 0]);
      muzzle.position.set(0, 0, -0.05);
      break;
    }
    case 'flash': {
      g.cylY(0.028, 0.1, C.metalLight, [0, 0, 0], 8);
      g.cylY(0.03, 0.012, C.polymerGray, [0, 0.03, 0], 8);
      g.box(0.01, 0.07, 0.02, C.metal, [0.032, 0.02, 0]);
      muzzle.position.set(0, 0, -0.05);
      break;
    }
    case 'smoke': {
      g.cylY(0.028, 0.1, C.polymerGray, [0, 0, 0], 8);
      g.cylY(0.0285, 0.015, 0x7c8f6a, [0, 0.0, 0], 8);
      g.box(0.01, 0.07, 0.02, C.metal, [0.032, 0.02, 0]);
      muzzle.position.set(0, 0, -0.05);
      break;
    }
    case 'molotov': {
      g.cylY(0.034, 0.11, C.glass, [0, 0, 0], 8);
      g.cylY(0.013, 0.06, C.glass, [0, 0.08, 0], 6, 0.016);
      g.box(0.02, 0.06, 0.02, C.cloth, [0, 0.13, 0], [0.2, 0, 0.3]);
      muzzle.position.set(0, 0, -0.05);
      break;
    }
    case 'c4': {
      g.box(0.2, 0.06, 0.12, C.tan, [0, 0, 0]);
      g.box(0.08, 0.012, 0.06, C.polymer, [0.03, 0.035, 0]);
      g.box(0.04, 0.012, 0.02, 0x2e5a2e, [-0.06, 0.035, -0.02]);
      g.cylZ(0.004, 0.12, C.red, [-0.03, 0.035, 0.0], 4);
      g.cylZ(0.004, 0.12, C.blue, [-0.04, 0.035, 0.0], 4);
      for (let i = 0; i < 3; i++) g.box(0.06, 0.05, 0.035, 0xb7a170, [-0.06 + i * 0.065, -0.005, 0.045]);
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 4), GLOW_MAT.clone());
      led.position.set(0.08, 0.04, -0.04);
      led.name = 'led';
      root.add(led);
      muzzle.position.set(0, 0, -0.1);
      break;
    }
    default:
      buildCatalogWeapon(id, {
        g, mg, sg, muzzle, support, grip,
        setMag: (p) => { magPos = p; },
        setSlide: (p) => { slidePos = p; },
      });
  }
  root.add(g.mesh());
  if (mg.parts.length) { const m = mg.mesh(); m.position.set(...magPos); root.add(m); mag = m; }
  if (sg.parts.length) { const s = sg.mesh(); s.position.set(...slidePos); root.add(s); slide = s; }
  root.add(muzzle);
  const model: WeaponModel = { root, mag, slide, muzzle, support, grip, id };
  if (id === 'elite') makeDual(model);
  return model;
}

/**
 * Dual Berettas: a pistola vira o grupo da mão direita e um clone (mesma geometria) vai para a esquerda,
 * levemente voltado para dentro. O apoio (mão esquerda) passa a ser a empunhadura da segunda arma.
 */
function makeDual(m: WeaponModel) {
  const R = new THREE.Group();
  R.name = 'dualR';
  const parts = [...m.root.children];
  for (const ch of parts) R.add(ch);
  m.root.add(R);
  const L = R.clone(true);
  L.name = 'dualL';
  L.position.set(-DUAL_GAP, 0, 0);
  L.rotation.y = -0.06;
  R.rotation.y = 0.03;
  m.root.add(L);
  const pick = (o: THREE.Object3D | null) => (o ? L.children[parts.indexOf(o)] : null);
  m.right = R;
  m.left = { root: L, muzzle: pick(m.muzzle)!, mag: pick(m.mag), slide: pick(m.slide) };
  m.support.set(-DUAL_GAP, 0, 0).add(m.grip);
}

// ---------------------------------------------------------------- personagem
export interface CharacterModel {
  root: THREE.Group;
  upper: THREE.Group;
  legL: THREE.Group; legR: THREE.Group;
  shinL: THREE.Group; shinR: THREE.Group;
  head: THREE.Object3D;
  weaponHolder: THREE.Group;
  weaponId: string; // arma e skin ("ak47|ouro")
  weapon: WeaponModel | null;
  team: Team;
  phase: number;
  deadT: number;
  tag: THREE.Sprite | null;
  /** braços articulados (ombro → cotovelo → mão), posicionados por IK em poseCharacter() */
  arms: { R: Arm; L: Arm };
  poseKey: string;
}

interface Arm { shoulder: THREE.Vector3; upper: THREE.Mesh; fore: THREE.Mesh; hand: THREE.Mesh; side: 1 | -1 }

/** Como o personagem segura a arma: 'aim' na partida, 'idle' (descanso) no menu. */
export type HoldStyle = 'aim' | 'idle';

const UPPER_LEN = 0.34, FORE_LEN = 0.37;
const SEG_DIR = new THREE.Vector3(0, 0, -1);
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();

/** Segmento de braço: caixa de comprimento 1 ao longo de -Z (escalada no comprimento real). */
function armSegment(w: number, color: number) {
  const g = new GeoBuilder().box(w, w, 1, color, [0, 0, -0.5]).build();
  return new THREE.Mesh(g, VC_MAT);
}

/** Estica um segmento de a até b (espaço local do tronco). */
function placeSegment(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) {
  _v1.subVectors(b, a);
  const len = Math.max(0.01, _v1.length());
  m.position.copy(a);
  m.quaternion.setFromUnitVectors(SEG_DIR, _v1.divideScalar(len));
  m.scale.set(1, 1, len);
}

/**
 * IK analítico de 2 ossos: dado ombro S e alvo T, acha o cotovelo E com o cotovelo
 * apontando para "pole" (para baixo e para fora). Se o alvo está longe demais, o braço estica até onde alcança.
 */
function solveArm(arm: Arm, target: THREE.Vector3, pole: THREE.Vector3) {
  const S = arm.shoulder;
  const dir = _v2.subVectors(target, S);
  let d = dir.length();
  dir.divideScalar(d || 1);
  d = Math.min(UPPER_LEN + FORE_LEN - 0.002, Math.max(Math.abs(UPPER_LEN - FORE_LEN) + 0.01, d));
  const T = new THREE.Vector3().copy(S).addScaledVector(dir, d);
  const a = (UPPER_LEN * UPPER_LEN - FORE_LEN * FORE_LEN + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, UPPER_LEN * UPPER_LEN - a * a));
  // direção perpendicular ao braço, no plano do "pole"
  const perp = _v3.copy(pole).addScaledVector(dir, -pole.dot(dir));
  if (perp.lengthSq() < 1e-6) perp.set(0, -1, 0);
  perp.normalize();
  const E = new THREE.Vector3().copy(S).addScaledVector(dir, a).addScaledVector(perp, h);
  placeSegment(arm.upper, S, E);
  placeSegment(arm.fore, E, T);
  arm.hand.position.copy(T);
  arm.hand.quaternion.copy(arm.fore.quaternion);
}

type Hold = { pos: [number, number, number]; rot: [number, number, number]; twoHands: boolean; support?: [number, number, number] };


/** Onde fica o cabo da arma (mão direita) e sua rotação, por estilo e tipo de arma. Espaço do tronco; frente = -Z. */
function holdFor(id: WeaponId | '', style: HoldStyle): Hold {
  const cls = id ? WEAPONS[id].cls : 'knife';
  const rifle = cls === 'rifle' || cls === 'sniper' || cls === 'smg' || cls === 'shotgun' || cls === 'lmg';
  const pistol = cls === 'pistol' || cls === 'zeus';
  if (style === 'aim') {
    if (rifle) return { pos: [0.06, 0.44, -0.4], rot: [0, 0, 0], twoHands: true };
    if (id === 'elite') return { pos: [0.14, 0.42, -0.5], rot: [0, 0, 0], twoHands: true };
    if (pistol) return { pos: [0.02, 0.44, -0.56], rot: [0, 0, 0], twoHands: true };
    if (id === 'knife') return { pos: [0.2, 0.3, -0.42], rot: [-0.25, 0.1, 0], twoHands: false };
    if (id === 'c4') return { pos: [0.08, 0.28, -0.42], rot: [0.2, 0, 0], twoHands: true, support: [-0.15, 0, 0] };
    return { pos: [0.2, 0.42, -0.36], rot: [0, 0, 0], twoHands: false }; // granadas
  }
  // descanso (menu): arma baixa, atravessada no corpo, cano apontando para o chão à esquerda
  if (rifle) return { pos: [0.14, 0.27, -0.33], rot: [-0.5, 0.5, 0.3], twoHands: true };
  if (id === 'elite') return { pos: [0.15, 0.12, -0.36], rot: [-0.9, 0.0, 0], twoHands: true };
  if (pistol) return { pos: [0.03, 0.17, -0.42], rot: [-0.72, 0.05, 0], twoHands: true };
  if (id === 'knife') return { pos: [0.3, -0.13, -0.13], rot: [-0.32, -0.08, 0.06], twoHands: false };
  if (id === 'c4') return { pos: [0.08, 0.22, -0.36], rot: [0.3, 0, 0], twoHands: true, support: [-0.15, 0, 0] };
  return { pos: [0.29, -0.08, -0.16], rot: [-0.4, 0, 0], twoHands: false };
}

/** Braço solto: pende ao lado do corpo, cotovelo levemente para trás. */
const RELAXED_POLE = (side: number) => new THREE.Vector3(side * 0.3, -0.15, 1);

/**
 * Posiciona a arma e os braços. Só recalcula quando a arma ou o estilo mudam
 * (os braços são filhos do tronco, então acompanham a inclinação dele de graça).
 */
export function poseCharacter(c: CharacterModel, style: HoldStyle) {
  const key = c.weaponId + '|' + style;
  if (c.poseKey === key) return;
  c.poseKey = key;
  const h = holdFor(c.weaponId.split('|')[0] as WeaponId | '', style);
  const holder = c.weaponHolder;
  holder.position.set(...h.pos);
  holder.rotation.set(h.rot[0], h.rot[1], h.rot[2], 'YXZ');
  holder.updateMatrix();
  // mão direita no cabo (origem da arma); com uma mão só e arma baixa, o braço pende natural
  const oneHandLow = !h.twoHands && h.pos[1] < 0.2;
  solveArm(c.arms.R, holder.position.clone(), oneHandLow ? RELAXED_POLE(1) : new THREE.Vector3(0.6, -1, 0.25));
  // mão esquerda no apoio da arma, ou solta ao lado do corpo
  let lt: THREE.Vector3;
  if (h.twoHands && c.weapon) {
    lt = (h.support ? new THREE.Vector3(...h.support) : c.weapon.support.clone()).applyMatrix4(holder.matrix);
  } else {
    lt = new THREE.Vector3(-0.3, style === 'aim' ? -0.1 : -0.17, style === 'aim' ? -0.12 : -0.04);
  }
  solveArm(c.arms.L, lt, h.twoHands ? new THREE.Vector3(-0.6, -1, 0.25) : RELAXED_POLE(-1));
}

const TEAM_COL = {
  T: { shirt: 0x7b5a36, vest: 0x5d4a30, pants: 0x5a4c38, head: 0x2b2826, accent: 0xa0382a, boot: 0x2a2018 },
  CT: { shirt: 0x2f3e57, vest: 0x3c4a3a, pants: 0x3a4352, head: 0x2e3a2c, accent: 0x3060c0, boot: 0x1c1f24 },
  /** refém: civil de camisa clara e calça jeans */
  H: { shirt: 0xd8d2c4, vest: 0xc9c2b2, pants: 0x3d5878, head: 0x3a2a1e, accent: 0xe8e2d4, boot: 0x3a2a22 },
};
const SKIN = 0xc79a72;

export function buildCharacter(team: Team | 'H'): CharacterModel {
  const col = TEAM_COL[team];
  const root = new THREE.Group();
  const hips = new THREE.Group(); hips.position.y = 0.92; root.add(hips);
  const mkLeg = (x: number) => {
    const leg = new THREE.Group(); leg.position.set(x, 0, 0); hips.add(leg);
    const th = new GeoBuilder().box(0.17, 0.46, 0.19, col.pants, [0, -0.23, 0]).mesh(); leg.add(th);
    const shin = new THREE.Group(); shin.position.y = -0.46; leg.add(shin);
    const sm = new GeoBuilder().box(0.15, 0.4, 0.17, col.pants, [0, -0.2, 0]).box(0.16, 0.08, 0.26, col.boot, [0, -0.42, -0.04]).mesh();
    shin.add(sm);
    return { leg, shin };
  };
  const L = mkLeg(-0.11), Rr = mkLeg(0.11);
  const upper = new THREE.Group(); hips.add(upper);
  const ub = new GeoBuilder();
  ub.box(0.44, 0.56, 0.25, col.shirt, [0, 0.3, 0]);
  ub.box(0.46, 0.38, 0.29, col.vest, [0, 0.34, 0]);
  ub.box(0.12, 0.08, 0.03, col.accent, [0.12, 0.42, -0.15]);
  ub.box(0.14, 0.12, 0.14, SKIN, [0, 0.62, 0]);
  // ombros (os braços em si são articulados, veja poseCharacter)
  ub.box(0.13, 0.12, 0.2, col.shirt, [0.25, 0.5, -0.02]);
  ub.box(0.13, 0.12, 0.2, col.shirt, [-0.25, 0.5, -0.02]);
  upper.add(ub.mesh());
  const mkArm = (side: 1 | -1): Arm => {
    const arm: Arm = {
      shoulder: new THREE.Vector3(0.25 * side, 0.5, side < 0 ? -0.08 : -0.02),
      upper: armSegment(0.12, col.shirt), fore: armSegment(0.105, col.shirt),
      hand: new THREE.Mesh(new GeoBuilder().box(0.095, 0.1, 0.1, 0x2a2622, [0, 0, 0]).build(), VC_MAT),
      side,
    };
    upper.add(arm.upper, arm.fore, arm.hand);
    return arm;
  };
  const arms = { R: mkArm(1), L: mkArm(-1) };
  const head = new THREE.Group(); head.position.y = 0.78; upper.add(head);
  const hb = new GeoBuilder();
  hb.box(0.24, 0.27, 0.26, SKIN, [0, 0, 0]);
  if (team === 'H') {
    hb.box(0.25, 0.08, 0.27, col.head, [0, 0.13, 0.01]); // cabelo
  } else if (team === 'CT') {
    hb.box(0.28, 0.13, 0.3, col.head, [0, 0.11, 0.01]);
    hb.box(0.2, 0.05, 0.04, 0x111418, [0, 0.03, -0.13]);
  } else {
    hb.box(0.255, 0.18, 0.27, col.head, [0, 0.06, 0.0]);
    hb.box(0.2, 0.05, 0.02, SKIN, [0, 0.02, -0.135]);
    hb.box(0.26, 0.06, 0.275, col.accent, [0, 0.14, 0]);
  }
  head.add(hb.mesh());
  const weaponHolder = new THREE.Group();
  weaponHolder.position.set(0.02, 0.42, -0.5);
  upper.add(weaponHolder);
  return {
    root, upper, legL: L.leg, legR: Rr.leg, shinL: L.shin, shinR: Rr.shin, head, weaponHolder,
    weaponId: '', weapon: null, team: team === 'H' ? 'T' : team, phase: Math.random() * 6, deadT: 0, tag: null, arms, poseKey: '',
  };
}

export function setCharacterWeapon(c: CharacterModel, id: WeaponId, skin = '') {
  const key = skin ? `${id}|${skin}` : id;
  if (c.weaponId === key) return;
  if (c.weapon) c.weaponHolder.remove(c.weapon.root);
  c.weapon = buildWeaponCached(id, skin);
  c.weaponHolder.add(c.weapon.root);
  c.weaponId = key;
}

const cache = new Map<string, WeaponModel>();
/** Clona modelos (geometria compartilhada) para terceira pessoa/itens no chão. */
export function buildWeaponCached(id: WeaponId, skin = ''): WeaponModel {
  const key = skin ? `${id}|${skin}` : id;
  let base = cache.get(key);
  if (!base) { base = buildWeapon(id, skin); cache.set(key, base); }
  const root = base.root.clone(true);
  const muzzle = root.getObjectByName('muzzle') ?? new THREE.Object3D();
  return { root, mag: null, slide: null, muzzle, support: base.support.clone(), grip: base.grip.clone(), id };
}

export function makeTextSprite(text: string, color: string): THREE.Sprite {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 64;
  const ctx = cv.getContext('2d')!;
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(0,0,0,0.75)';
  ctx.strokeText(text, 128, 32);
  ctx.fillStyle = color; ctx.fillText(text, 128, 32);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: true, transparent: true }));
  sp.scale.set(1.2, 0.3, 1);
  return sp;
}
