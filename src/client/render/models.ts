import { injectAtmosFog } from './atmosphere';
import * as THREE from 'three';
import { buildCatalogWeapon, setNoSuppressor, side } from './weaponCatalog';
import { buildHD, buildKnifeHD } from './guns';
import { B as kB, P as kP, T as kT, TX as kTX } from './guns/kit';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { chamferBox } from './mapRich';
import type { Team } from '../../shared/constants';
import { type WeaponId, WEAPONS } from '../../shared/weapons';
import { type PaintCtx, paintFace, paintIsMetal } from '../../shared/skins';
import { parseSpec } from '../../shared/items';
import { addWeaponDecals } from './decals';

/** Material único com cores por vértice: um draw call por peça mesclada. PBR fosco para casar com a luz estilizada. */
export const VC_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, flatShading: true });
/** Materiais do visual antigo (só para a comparação antes/depois do lookdev). */
export const CLASSIC_VC_MAT = new THREE.MeshLambertMaterial({ vertexColors: true });
export const GLOW_MAT = new THREE.MeshBasicMaterial({ color: 0xff2a2a });

// ---------------------------------------------------------------- superfícies das armas
/** Tipo de superfície por vértice: decide o padrão procedural, o relevo e o brilho no WEAPON_MAT. */
export const enum Surf {
  Plain = 0, Wood = 1, Metal = 2, Polymer = 3, Glass = 4, Paint = 5, Leather = 6,
  /** aço inox (Desert Eagle, Berettas): claro, polido */
  Stainless = 7,
  /** alumínio anodizado preto (receptores AR, SCAR, AUG): fosco acetinado */
  Anodized = 8,
  /** aço fosfatizado (AK, G3, escopetas): cinza granulado */
  Parkerized = 9,
  /** empunhadura texturizada (pontilhado/borracha) */
  Grip = 10,
  /** aço oxidado (azulado): preto profundo com brilho */
  Blued = 11,
  /** latão/bronze */
  Brass = 12,
}

/** Paleta das armas: cada cor tem um acabamento (o shader usa o acabamento, a skin troca só a cor). */
export const FIN = {
  blued: 0x30353c, bluedLight: 0x454b53, park: 0x45484b, parkDark: 0x36393c, parkGreen: 0x4a4d46,
  anod: 0x33363a, anodGray: 0x50545a, stain: 0xb2b6ba, stainDark: 0x8d9196, polish: 0xcfd2d6,
  poly: 0x2e3033, polyGray: 0x4a4d51, polyTan: 0x9a8560, polyOd: 0x5a6140, polyFde: 0x8c7a56,
  grip: 0x27282b, gripTan: 0x8e7b58, gripGray: 0x3e4044, rubber: 0x212225,
  walnut: 0x4e2a17, walnutLight: 0x6b3a1f, birch: 0x8a4520, birchLight: 0xa25528, bakelite: 0x5c1f12, plum: 0x5a2216,
  brass: 0xb08d3c, copper: 0xa0603a,
  od: 0x4d5636, odDark: 0x3a4229, tan: 0xa38e68, tanDark: 0x7a6a4c, sand: 0xb7a27a,
  lens: 0x1f4f86, glassAmber: 0x8a6d2c, sight: 0xe8e8e8, dotGreen: 0x7bd35a, dotOrange: 0xff8a2a, dotRed: 0xff3b30,
};

/** Superfície das cores conhecidas da paleta das armas; o resto é deduzido pela cor. */
const SURF_BY_COLOR = new Map<number, Surf>([
  [0x26282b, Surf.Metal], [0x474c52, Surf.Metal], [0x6a7077, Surf.Metal], [0x303337, Surf.Metal], [0xb9bdc3, Surf.Stainless],
  [0xd8dade, Surf.Stainless], [0xb08d3c, Surf.Brass], [0x1f2124, Surf.Polymer], [0x1b1c1e, Surf.Polymer], [0x2a2c30, Surf.Polymer],
  [0x3d4045, Surf.Polymer], [0x55595e, Surf.Glass], [0x8a6d2c, Surf.Glass], [0x2d6fb3, Surf.Glass], [0x5b7a3a, Surf.Glass],
  [0x4f5a33, Surf.Paint], [0x3c4527, Surf.Paint], [0x56663a, Surf.Paint], [0x3f4c2a, Surf.Paint], [0xa8916a, Surf.Paint],
  [0x7d6b4b, Surf.Paint], [0x4a5a3a, Surf.Paint], [0xd9b200, Surf.Paint], [0x6b6b3b, Surf.Paint], [0x2a2420, Surf.Leather],
  [0x3a3029, Surf.Leather], [0x23262a, Surf.Leather], [0x3a4048, Surf.Polymer], [0xb98a68, Surf.Leather], [0x151311, Surf.Leather],
  [FIN.blued, Surf.Blued], [FIN.bluedLight, Surf.Blued], [FIN.park, Surf.Parkerized], [FIN.parkDark, Surf.Parkerized], [FIN.parkGreen, Surf.Parkerized],
  [FIN.anod, Surf.Anodized], [FIN.anodGray, Surf.Anodized], [FIN.stain, Surf.Stainless], [FIN.stainDark, Surf.Stainless], [FIN.polish, Surf.Stainless],
  [FIN.poly, Surf.Polymer], [FIN.polyGray, Surf.Polymer], [FIN.polyTan, Surf.Polymer], [FIN.polyOd, Surf.Polymer], [FIN.polyFde, Surf.Polymer],
  [FIN.grip, Surf.Grip], [FIN.gripTan, Surf.Grip], [FIN.gripGray, Surf.Grip], [FIN.rubber, Surf.Grip],
  [FIN.walnut, Surf.Wood], [FIN.walnutLight, Surf.Wood], [FIN.birch, Surf.Wood], [FIN.birchLight, Surf.Wood], [FIN.bakelite, Surf.Polymer], [FIN.plum, Surf.Polymer],
  [FIN.brass, Surf.Brass], [FIN.copper, Surf.Brass],
  [FIN.od, Surf.Paint], [FIN.odDark, Surf.Paint], [FIN.tan, Surf.Paint], [FIN.tanDark, Surf.Paint], [FIN.sand, Surf.Paint],
  [FIN.lens, Surf.Glass], [FIN.glassAmber, Surf.Glass], [FIN.sight, Surf.Paint], [FIN.dotGreen, Surf.Glass], [FIN.dotOrange, Surf.Paint], [FIN.dotRed, Surf.Glass],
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
 * Material das armas e das mãos: cor por vértice + acabamento procedural em espaço do objeto
 * (veio de madeira, metal escovado, fosfatizado granulado, polímero e empunhadura pontilhados, couro),
 * com relevo de verdade (a normal é perturbada pela derivada do padrão) e desgaste nas arestas
 * (atributo `edge`, marcado na montagem nas faces finas de chanfro). Nenhuma textura externa.
 */
export const CLASSIC_WEAPON_MAT = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 48, specular: 0x3a3a3a });
/**
 * Versão PBR: o acabamento também decide rugosidade e metalicidade, então o metal reflete o céu do
 * mapa (scene.environment) e o polímero fica fosco.
 */
export const WEAPON_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0 });
CLASSIC_WEAPON_MAT.onBeforeCompile = (sh) => weaponShader(sh, false);
WEAPON_MAT.onBeforeCompile = (sh) => { weaponShader(sh, true); injectAtmosFog(sh); };
// personagens: névoa atmosférica igual à do mapa (senão a silhueta distante teria outro tom)
VC_MAT.onBeforeCompile = (sh) => injectAtmosFog(sh);
VC_MAT.customProgramCacheKey = () => 'vc-atm';
WEAPON_MAT.customProgramCacheKey = () => 'weapon-pbr2';
CLASSIC_WEAPON_MAT.customProgramCacheKey = () => 'weapon-classic2';
function weaponShader(sh: THREE.WebGLProgramParametersWithUniforms, pbr: boolean) {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float surf;\nattribute float edge;\nvarying float vSurf;\nvarying float vEdge;\nvarying vec3 vObj;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = surf;\nvEdge = edge;\nvObj = position;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', `#include <common>
varying float vSurf;
varying float vEdge;
varying vec3 vObj;
float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
// relevo pela derivada em tela da altura procedural (mesma ideia do bump map do three, sem textura)
vec3 wpBump(vec3 pos, vec3 n, float h, float k) {
  vec2 dh = vec2(dFdx(h), dFdy(h)) * k;
  vec3 sx = normalize(dFdx(pos)), sy = normalize(dFdy(pos));
  vec3 r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1);
  return normalize(abs(det) * n - sign(det) * (dh.x * r1 + dh.y * r2));
}
float surfK = 1.0;
float surfRough = 0.6;
float surfMetal = 0.0;
float surfSpec = 0.6;
float surfEnv = 0.0;
float surfRim = 0.1;
float surfH = 0.0;
float surfBump = 0.0;`)
    .replace('#include <color_fragment>', `#include <color_fragment>
{
  int s = int(vSurf + 0.5);
  vec3 p = vObj;
  // pegada do pixel em metros: padrões menores que ~2 px somem (sem cintilar de longe)
  float fw = length(fwidth(p));
  float fine = 1.0 - smoothstep(0.0004, 0.0016, fw);
  float mid = 1.0 - smoothstep(0.0015, 0.006, fw);
  float wearN = n3(p * 260.0) * 0.6 + n3(p * 900.0) * 0.4;
  float wear = vEdge * smoothstep(0.35, 0.7, wearN);
  if (s == 1) { // madeira: veio ao longo do comprimento (Z), figura e poros
    float w = n3(p * vec3(26.0, 90.0, 5.0)) * 6.0 + n3(p * vec3(8.0, 30.0, 1.5)) * 3.0;
    float ring = sin(p.y * 260.0 + p.x * 90.0 + w);
    float grain = smoothstep(-0.3, 1.0, ring);
    float pores = n3(p * vec3(900.0, 900.0, 60.0));
    surfK = 0.72 + 0.26 * grain + 0.1 * pores * mid - 0.06 * n3(p * 14.0);
    surfH = (grain * 0.5 + pores * 0.3) * mid; surfBump = 0.6;
    surfSpec = 0.5; surfRough = 0.42 + 0.12 * pores; surfEnv = 0.12;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.25, 1.12, 0.95), wear * 0.6);
  } else if (s == 2 || s == 11) { // aço (2 escovado, 11 oxidado azulado)
    float br = n3(p * vec3(2400.0, 2400.0, 18.0));
    surfK = 0.86 + 0.16 * br * fine + 0.07 * n3(p * 40.0);
    surfH = br * fine * 0.4; surfBump = 0.25;
    surfSpec = 1.6; surfRough = (s == 11 ? 0.32 : 0.36) + 0.12 * n3(p * 40.0); surfMetal = s == 11 ? 0.55 : 0.55;
    surfEnv = 0.45; surfRim = 0.22;
    if (s == 11) diffuseColor.rgb *= vec3(0.92, 0.97, 1.08);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.4, 0.41, 0.42), wear * (s == 11 ? 0.4 : 0.6));
    surfRough = mix(surfRough, 0.2, wear); surfMetal = mix(surfMetal, 1.0, wear);
  } else if (s == 7) { // inox: claro, polido com escovado longitudinal
    float br = n3(p * vec3(3000.0, 3000.0, 14.0));
    surfK = 0.9 + 0.1 * br * fine + 0.05 * n3(p * 30.0);
    surfH = br * fine * 0.3; surfBump = 0.2;
    surfSpec = 2.0; surfRough = 0.2 + 0.1 * n3(p * 50.0); surfMetal = 0.95;
    surfEnv = 0.6; surfRim = 0.25;
    surfRough = mix(surfRough, 0.12, wear);
  } else if (s == 8) { // alumínio anodizado: acetinado, grão muito fino, arestas mostram o alumínio
    float gr = n3(p * 1800.0);
    surfK = 0.9 + 0.12 * gr * fine;
    surfH = gr * fine * 0.25; surfBump = 0.3;
    surfSpec = 0.9; surfRough = 0.44; surfMetal = 0.35; surfEnv = 0.2; surfRim = 0.16;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.5, 0.5), wear * 0.6);
    surfMetal = mix(surfMetal, 1.0, wear); surfRough = mix(surfRough, 0.3, wear);
  } else if (s == 9) { // fosfatizado: granulado, fosco, arestas polidas pelo uso
    float gr = n3(p * 2600.0) * 0.6 + n3(p * 800.0) * 0.4;
    surfK = 0.9 + 0.12 * gr * mid + 0.05 * n3(p * 25.0);
    surfH = gr * mid * 0.4; surfBump = 0.3;
    surfSpec = 0.8; surfRough = 0.62; surfMetal = 0.4; surfEnv = 0.18; surfRim = 0.14;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.42, 0.42), wear * 0.55);
    surfMetal = mix(surfMetal, 1.0, wear); surfRough = mix(surfRough, 0.28, wear);
  } else if (s == 3) { // polímero: textura fina e fosca
    float gr = n3(p * 1500.0);
    surfK = 0.88 + 0.16 * gr * fine + 0.05 * n3(p * 30.0);
    surfH = gr * fine * 0.35; surfBump = 0.35;
    surfSpec = 0.45; surfRough = 0.66; surfEnv = 0.08;
    diffuseColor.rgb *= 1.0 + wear * 0.35;
  } else if (s == 10) { // empunhadura: pontilhado agressivo
    float st = smoothstep(0.3, 0.8, n3(p * 1100.0));
    float st2 = n3(p * 3000.0);
    surfK = 0.8 + 0.3 * st * mid + 0.08 * st2 * fine;
    surfH = (st * 0.8 + st2 * 0.2 * fine) * mid; surfBump = 1.1;
    surfSpec = 0.35; surfRough = 0.8; surfEnv = 0.05;
  } else if (s == 4) { // vidro / lente
    surfK = 1.05;
    surfSpec = 2.4; surfRough = 0.06; surfMetal = 0.2;
    surfEnv = 0.45; surfRim = 0.35;
  } else if (s == 5) { // pintura (cerakote): grão fino, lascas nas arestas mostram o metal
    float gr = n3(p * 1200.0);
    surfK = 0.88 + 0.12 * gr * fine + 0.08 * n3(p * 22.0);
    surfH = gr * fine * 0.3; surfBump = 0.3;
    surfSpec = 0.7; surfRough = 0.52; surfMetal = 0.04; surfEnv = 0.1;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.28, 0.28, 0.29), wear * 0.85);
    surfMetal = mix(surfMetal, 0.9, wear); surfRough = mix(surfRough, 0.3, wear);
  } else if (s == 6) { // couro / luva: poros e dobras
    float po = n3(p * 420.0);
    surfK = 0.8 + 0.22 * po + 0.08 * n3(p * 60.0);
    surfH = po * mid * 0.5; surfBump = 0.5;
    surfSpec = 0.3; surfRough = 0.82;
    surfRim = 0.05;
  } else if (s == 12) { // latão
    float br = n3(p * vec3(2000.0, 2000.0, 20.0));
    surfK = 0.9 + 0.12 * br * fine;
    surfSpec = 1.8; surfRough = 0.3; surfMetal = 0.95; surfEnv = 0.5; surfRim = 0.2;
  }
  diffuseColor.rgb *= surfK;
}`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if (surfBump > 0.0) normal = wpBump(-vViewPosition, normal, surfH, surfBump);`)
    .replace('#include <specularmap_fragment>', pbr ? '#include <specularmap_fragment>' : '#include <specularmap_fragment>\nspecularStrength *= surfSpec;')
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = surfRough;')
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = surfMetal;')
    // reflexo de um "céu" falso (metal/vidro) + fresnel nas bordas: dá volume mesmo sem envMap
    .replace('#include <opaque_fragment>', `{
  vec3 vd = normalize(vViewPosition);
  float fr = pow(1.0 - clamp(abs(dot(normal, vd)), 0.0, 1.0), 3.0);
  vec3 sky = mix(vec3(0.3, 0.26, 0.2), vec3(0.95, 0.97, 1.0), clamp(normal.y * 0.5 + 0.5, 0.0, 1.0));
  outgoingLight += (sky * diffuseColor.rgb * surfEnv + sky * fr * surfRim) * ${pbr ? '0.55' : '1.0'};
}
#include <opaque_fragment>`);
}

/**
 * Desgaste nas arestas: faces finas (chanfros, quinas de ~1–2 mm) recebem 1. São justamente as faces que
 * pegam no coldre, na mão e no chão; o shader clareia/poli o acabamento nelas.
 */
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _cc = new THREE.Vector3(), _ab = new THREE.Vector3(), _ac = new THREE.Vector3();
function edgeMask(g: THREE.BufferGeometry): Float32Array {
  const pos = g.getAttribute('position');
  const out = new Float32Array(pos.count);
  for (let i = 0; i + 2 < pos.count; i += 3) {
    _a.fromBufferAttribute(pos, i); _b.fromBufferAttribute(pos, i + 1); _cc.fromBufferAttribute(pos, i + 2);
    const l1 = _a.distanceTo(_b), l2 = _b.distanceTo(_cc), l3 = _cc.distanceTo(_a);
    const area2 = _ab.subVectors(_b, _a).cross(_ac.subVectors(_cc, _a)).length();
    const alt = area2 / Math.max(l1, l2, l3, 1e-6);
    // tampas laterais (normal ±X) são trianguladas em fatias finas: não são aresta
    if (area2 > 0 && Math.abs(_ab.crossVectors(_ab.subVectors(_b, _a), _ac.subVectors(_cc, _a)).x) / area2 > 0.9) { out[i] = out[i + 1] = out[i + 2] = 0; continue; }
    const e = alt < 0.0022 && Math.max(l1, l2, l3) > 0.006 ? 1 : 0;
    out[i] = out[i + 1] = out[i + 2] = e;
  }
  return out;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _c = new THREE.Color();

/** Construtor de geometria low poly com cores por vértice e mescla final. Com surf=true grava a superfície por vértice (WEAPON_MAT). */
/** Pintura aplicada ao que está sendo montado agora (arma, faca ou luva). */
let activePaint: PaintCtx | null = null;
/** Na luva só as cores escolhidas recebem pintura. */
let paintOnly: Set<number> | null = null;
let incendiary = false;
/** Tipo de faca escolhido (k-...) durante buildWeapon('knife'). */
let activeKnife = '';

/** Monta algo (mãos do viewmodel, por exemplo) com uma pintura aplicada às cores pedidas. */
export function withPaint<T>(ctx: PaintCtx | null, only: number[] | null, fn: () => T): T {
  const a = activePaint, o = paintOnly;
  activePaint = ctx; paintOnly = only ? new Set(only) : null;
  try { return fn(); } finally { activePaint = a; paintOnly = o; }
}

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
    const paint = activePaint && this.surf && (!paintOnly || paintOnly.has(orig)) ? activePaint : null;
    const edge = this.surf ? edgeMask(g) : null;
    const surf = this.surf ? new Float32Array(n).fill(surfOf(orig)) : null;
    if (paint) {
      // pintura por face: padrão pela posição da face e semente, desgaste começando nas quinas
      const pos = g.getAttribute('position') as THREE.BufferAttribute;
      const metal = paintIsMetal(paint.def.kind);
      const ps = paint.mode === 'glove' ? surfOf(orig) : metal ? Surf.Metal : Surf.Paint;
      // cor por vértice (a malha não é indexada: vértices na mesma posição dão a mesma cor, o padrão fica contínuo)
      for (let k = 0; k < n; k++) {
        const r = paintFace(paint, orig, pos.getX(k), pos.getY(k), pos.getZ(k), edge![k]);
        _c.setHex(r.c);
        const f = 0.975 + (((k / 3) | 0) % 3) * 0.0125;
        cols[k * 3] = _c.r * f; cols[k * 3 + 1] = _c.g * f; cols[k * 3 + 2] = _c.b * f;
        surf![k] = r.worn || r.c === orig ? surfOf(orig) : ps;
      }
    } else {
      _c.setHex(color);
      // variação mínima por face (o relevo e o acabamento já dão vida à superfície)
      for (let i = 0; i < n; i++) {
        const f = 0.975 + (((i / 3) | 0) % 3) * 0.0125;
        cols[i * 3] = _c.r * f; cols[i * 3 + 1] = _c.g * f; cols[i * 3 + 2] = _c.b * f;
      }
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    if (this.surf) {
      g.setAttribute('surf', new THREE.BufferAttribute(surf!, 1));
      g.setAttribute('edge', new THREE.BufferAttribute(edge!, 1));
    }
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    this.parts.push(g);
    return this;
  }

  box(w: number, h: number, d: number, color: number, pos: [number, number, number], rot?: [number, number, number]) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, pos, rot);
  }

  /** Caixa chanfrada (arestas e cantos facetados que pegam luz). */
  cbox(w: number, h: number, d: number, color: number, pos: [number, number, number], c = 0.02, rot?: [number, number, number]) {
    return this.add(chamferBox(w, h, d, Math.min(c, w * 0.3, h * 0.3, d * 0.3), true, 99), color, pos, rot);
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

/**
 * Arma low poly modular. Frente = -Z, origem = empunhadura.
 * `skin` é o texto do item (ver items.ts: pintura, desgaste, semente, contador, adesivos; na faca, o tipo).
 */
export function buildWeapon(id: WeaponId, skin = ''): WeaponModel {
  // sufixo "~ns": USP-S/M4A1-S sem o silenciador
  const ns = skin.endsWith('~ns');
  if (ns) skin = skin.slice(0, -3);
  const spec = parseSpec(skin);
  const firearm = WEAPONS[id] && WEAPONS[id].slot <= 1 && WEAPONS[id].cls !== 'shield';
  const knife = id === 'knife';
  activePaint = spec?.paint && (firearm || knife) ? { def: spec.paint, wear: spec.wear, seed: spec.seed, mode: knife ? 'knife' : 'gun' } : null;
  paintOnly = null;
  activeKnife = knife && spec?.base?.startsWith('k-') ? spec.base : '';
  setNoSuppressor(ns);
  // 'ct' na molotov: granada incendiária do CT
  incendiary = id === 'molotov' && skin === 'ct';
  try {
    const m = buildWeaponRaw(id);
    if (spec && (firearm || knife) && (spec.stickers.some(Boolean) || spec.count !== undefined)) addWeaponDecals(m, spec, knife);
    return m;
  } finally { activePaint = null; activeKnife = ''; setNoSuppressor(false); incendiary = false; }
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

  const ctx = {
    g, mg, sg, muzzle, support, grip,
    setMag: (p: [number, number, number]) => { magPos = p; },
    setSlide: (p: [number, number, number]) => { slidePos = p; },
  };
  // modelos novos (guns/) têm prioridade; os casos abaixo ficam como reserva
  if (!(activeKnife && buildKnifeHD(activeKnife, ctx)) && !buildHD(incendiary ? 'incendiary' : id, ctx)) switch (id) {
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
      // quatro blocos de explosivo plástico (tipo M112) presos com fita, teclado com visor e fios do detonador
      for (let i = 0; i < 4; i++) {
        const x = -75 + i * 50;
        kP(g, [[-56, -28, 4], [56, -28, 4], [56, 24, 4], [-56, 24, 4]], 46, 0xb59a68, { x, bevel: 2.2 });
        for (const z of [-34, 30]) kB(g, 47, -29, 25, z - 6, z + 6, 0x4a4a3c, x, 0.6);
      }
      kB(g, 210, -6, 4, -60, 60, 0x4a4a3c, 0, 0.6); // fita em volta de tudo
      // teclado/visor
      kP(g, [[-34, 24], [34, 24], [34, 38, 3], [-34, 38, 3]], 90, 0x1f2124, { x: 20, bevel: 1.6 });
      kB(g, 52, 38, 40, -28, -10, 0x7bd35a, 6, 0.4); // visor
      for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) kB(g, 9, 38, 41, -4 + r * 11, 4 + r * 11, 0x55585c, -14 + k * 12, 0.6);
      // fios e detonadores espetados nos blocos
      kT(g, 2.2, -50, 30, 30, C.red, 6, 2.2, -50);
      kT(g, 2.2, -50, 30, 34, C.blue, 6, 2.2, -42);
      kT(g, 2.2, -40, 20, 30, 0xd9b200, 6, 2.2, -60);
      for (const x of [-75, -25]) kTX(g, 4, 18, -50, 30, 0xb08d3c, x, 8);
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 4), GLOW_MAT.clone());
      led.position.set(0.075, 0.04, -0.022);
      led.name = 'led';
      root.add(led);
      muzzle.position.set(0, 0, -0.1);
      break;
    }
    default:
      buildCatalogWeapon(id, ctx);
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
function armSegment(w: number, color: number, classic = false) {
  const gb = new GeoBuilder();
  if (classic) gb.box(w, w, 1, color, [0, 0, -0.5]);
  else gb.add(chamferBox(w, w, 1, 0.022, true, 99).scale(1, 1, 1), color, [0, 0, -0.5]);
  const g = gb.build();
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
    if (cls === 'knife') return { pos: [0.2, 0.3, -0.42], rot: [-0.25, 0.1, 0], twoHands: false };
    if (cls === 'shield') return { pos: [-0.02, 0.36, -0.4], rot: [0, 0, 0], twoHands: false };
    if (id === 'c4') return { pos: [0.08, 0.28, -0.42], rot: [0.2, 0, 0], twoHands: true, support: [-0.15, 0, 0] };
    return { pos: [0.2, 0.42, -0.36], rot: [0, 0, 0], twoHands: false }; // granadas
  }
  // descanso (menu): arma baixa, atravessada no corpo, cano apontando para o chão à esquerda
  if (rifle) return { pos: [0.14, 0.27, -0.33], rot: [-0.5, 0.5, 0.3], twoHands: true };
  if (id === 'elite') return { pos: [0.15, 0.12, -0.36], rot: [-0.9, 0.0, 0], twoHands: true };
  if (pistol) return { pos: [0.03, 0.17, -0.42], rot: [-0.72, 0.05, 0], twoHands: true };
  if (cls === 'knife') return { pos: [0.3, -0.13, -0.13], rot: [-0.32, -0.08, 0.06], twoHands: false };
  if (cls === 'shield') return { pos: [0.0, 0.3, -0.36], rot: [0, 0, 0], twoHands: false };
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

const LEATHER = 0x2a221c, STRAP = 0x23201c, BRASS = 0xb08d3c, LENS = 0x3a5a6a;

/**
 * Personagem low poly. O visual estilizado (padrão) tem peças chanfradas e camadas de equipamento:
 * colete com bolsos, cinto, joelheiras, botas com sola, capacete com óculos (CT), balaclava e cachecol (TR).
 * classic=true monta o boneco antigo de caixas (só para a comparação do lookdev).
 */
export function buildCharacter(team: Team | 'H', classic = false): CharacterModel {
  const col = TEAM_COL[team];
  const rich = !classic;
  const B = (g: GeoBuilder, w: number, h: number, d: number, color: number, pos: [number, number, number], c = 0.025, rot?: [number, number, number]) =>
    rich ? g.cbox(w, h, d, color, pos, c, rot) : g.box(w, h, d, color, pos, rot);
  const root = new THREE.Group();
  const hips = new THREE.Group(); hips.position.y = 0.92; root.add(hips);
  const mkLeg = (x: number) => {
    const leg = new THREE.Group(); leg.position.set(x, 0, 0); hips.add(leg);
    const tg = new GeoBuilder();
    B(tg, 0.17, 0.46, 0.19, col.pants, [0, -0.23, 0]);
    if (rich) {
      // bolso lateral da calça cargo
      tg.cbox(0.04, 0.15, 0.13, shadeHex(col.pants, 0.85), [Math.sign(x) * 0.1, -0.26, 0.0], 0.012);
      if (x > 0 && team !== 'H') { tg.cbox(0.05, 0.16, 0.1, LEATHER, [0.11, -0.14, -0.02], 0.012); tg.cbox(0.065, 0.03, 0.12, STRAP, [0.11, -0.25, -0.02], 0.008); } // coldre
    }
    leg.add(tg.mesh());
    const shin = new THREE.Group(); shin.position.y = -0.46; leg.add(shin);
    const sg = new GeoBuilder();
    B(sg, 0.15, 0.4, 0.17, col.pants, [0, -0.2, 0]);
    if (rich) {
      sg.cbox(0.17, 0.05, 0.28, 0x151311, [0, -0.435, -0.04], 0.015); // sola
      sg.cbox(0.16, 0.12, 0.25, col.boot, [0, -0.36, -0.035], 0.03); // bota
      sg.cbox(0.165, 0.06, 0.18, col.boot, [0, -0.28, 0.0], 0.02); // cano da bota
      sg.cbox(0.06, 0.07, 0.02, shadeHex(col.boot, 1.4), [0, -0.33, -0.16], 0.008); // cadarço
      if (team !== 'H') sg.cbox(0.15, 0.13, 0.05, shadeHex(col.vest, 0.9), [0, -0.04, -0.1], 0.02); // joelheira
    } else sg.box(0.16, 0.08, 0.26, col.boot, [0, -0.42, -0.04]);
    shin.add(sg.mesh());
    return { leg, shin };
  };
  const L = mkLeg(-0.11), Rr = mkLeg(0.11);
  const upper = new THREE.Group(); hips.add(upper);
  const ub = new GeoBuilder();
  B(ub, 0.44, 0.56, 0.25, col.shirt, [0, 0.3, 0], 0.04);
  if (team === 'H') {
    B(ub, 0.46, 0.38, 0.27, col.vest, [0, 0.34, 0], 0.04);
    if (rich) { ub.cbox(0.2, 0.06, 0.04, shadeHex(col.shirt, 0.9), [0, 0.56, -0.12], 0.01); ub.cbox(0.46, 0.06, 0.27, 0x3a2a22, [0, 0.03, 0], 0.01); } // gola e cinto
  } else {
    B(ub, 0.46, 0.38, 0.29, col.vest, [0, 0.34, 0], 0.045);
    B(ub, 0.12, 0.08, 0.03, col.accent, [0.12, 0.42, -0.15], 0.008);
    if (rich) {
      // alças do colete, cinto com fivela
      for (const sx of [-0.13, 0.13]) ub.cbox(0.08, 0.06, 0.29, shadeHex(col.vest, 0.85), [sx, 0.55, 0], 0.012);
      ub.cbox(0.47, 0.07, 0.28, STRAP, [0, 0.04, 0], 0.015);
      ub.cbox(0.06, 0.05, 0.02, BRASS, [0, 0.04, -0.145], 0.008);
      // bolsos de carregador e rádio
      for (const sx of [-0.13, -0.02, 0.09]) ub.cbox(0.09, 0.13, 0.05, shadeHex(col.vest, 0.82), [sx, 0.24, -0.165], 0.012);
      ub.cbox(0.07, 0.11, 0.05, shadeHex(col.vest, 0.75), [-0.14, 0.43, -0.165], 0.012);
      ub.cbox(0.02, 0.1, 0.02, 0x1b1c1e, [-0.16, 0.53, -0.165], 0.004); // antena
      // remendo do time no ombro
      ub.cbox(0.02, 0.07, 0.07, col.accent, [0.31, 0.47, -0.02], 0.006);
      if (team === 'CT') {
        ub.cbox(0.3, 0.36, 0.1, shadeHex(col.vest, 0.9), [0, 0.32, 0.19], 0.03); // mochila de hidratação
        ub.cbox(0.22, 0.06, 0.04, shadeHex(col.vest, 0.75), [0, 0.42, 0.25], 0.01);
      } else {
        ub.cbox(0.22, 0.09, 0.22, col.accent, [0, 0.6, -0.01], 0.03); // cachecol
        ub.cbox(0.06, 0.62, 0.05, LEATHER, [0.02, 0.3, -0.16], 0.012, [0, 0, 0.72]); // bandoleira
        ub.cbox(0.2, 0.24, 0.09, 0x4a3a26, [0.12, 0.2, 0.17], 0.025); // bornal nas costas
      }
    }
  }
  B(ub, 0.14, 0.12, 0.14, SKIN, [0, 0.62, 0], 0.02);
  // ombros (os braços em si são articulados, veja poseCharacter)
  B(ub, 0.13, 0.12, 0.2, col.shirt, [0.25, 0.5, -0.02], 0.03);
  B(ub, 0.13, 0.12, 0.2, col.shirt, [-0.25, 0.5, -0.02], 0.03);
  upper.add(ub.mesh());
  const mkArm = (side: 1 | -1): Arm => {
    const hg = new GeoBuilder();
    B(hg, 0.095, 0.1, 0.1, team === 'H' ? SKIN : 0x2a2622, [0, 0, 0], 0.02);
    if (rich && team !== 'H') hg.cbox(0.1, 0.03, 0.06, 0x3a3630, [0, 0.045, -0.01], 0.008); // protetor dos nós dos dedos
    const arm: Arm = {
      shoulder: new THREE.Vector3(0.25 * side, 0.5, side < 0 ? -0.08 : -0.02),
      upper: armSegment(0.12, col.shirt, classic), fore: armSegment(0.105, team === 'H' ? col.shirt : shadeHex(col.shirt, 0.92), classic),
      hand: new THREE.Mesh(hg.build(), VC_MAT),
      side,
    };
    upper.add(arm.upper, arm.fore, arm.hand);
    return arm;
  };
  const arms = { R: mkArm(1), L: mkArm(-1) };
  const head = new THREE.Group(); head.position.y = 0.78; upper.add(head);
  const hb = new GeoBuilder();
  B(hb, 0.24, 0.27, 0.26, SKIN, [0, 0, 0], 0.035);
  if (rich) {
    hb.cbox(0.04, 0.06, 0.04, shadeHex(SKIN, 0.92), [0, -0.01, -0.14], 0.01); // nariz
    for (const e of [-1, 1]) hb.cbox(0.03, 0.07, 0.05, shadeHex(SKIN, 0.9), [e * 0.125, 0, 0.01], 0.008); // orelhas
  }
  if (team === 'H') {
    B(hb, 0.25, 0.08, 0.27, col.head, [0, 0.13, 0.01], 0.02); // cabelo
    if (rich) hb.cbox(0.25, 0.14, 0.06, col.head, [0, 0.05, 0.11], 0.02);
  } else if (team === 'CT') {
    B(hb, 0.28, 0.13, 0.3, col.head, [0, 0.11, 0.01], 0.05);
    B(hb, 0.2, 0.05, 0.04, 0x111418, [0, 0.03, -0.13], 0.01);
    if (rich) {
      hb.cbox(0.3, 0.04, 0.32, shadeHex(col.head, 0.85), [0, 0.06, 0.01], 0.012); // aba do capacete
      for (const e of [-1, 1]) hb.cbox(0.02, 0.04, 0.16, 0x1b1c1e, [e * 0.15, 0.09, 0.01], 0.006); // trilhos
      hb.cbox(0.07, 0.05, 0.04, 0x1b1c1e, [0, 0.15, -0.15], 0.01); // suporte do NVG
      for (const e of [-1, 1]) hb.cbox(0.075, 0.045, 0.02, LENS, [e * 0.05, 0.14, -0.155], 0.008); // óculos sobre o capacete
      hb.cbox(0.2, 0.08, 0.04, 0x2e3a2c, [0, -0.08, -0.12], 0.015); // balaclava na boca
    }
  } else {
    B(hb, 0.255, 0.18, 0.27, col.head, [0, 0.06, 0.0], 0.03);
    B(hb, 0.2, 0.05, 0.02, SKIN, [0, 0.02, -0.135], 0.006);
    B(hb, 0.26, 0.06, 0.275, col.accent, [0, 0.14, 0], 0.015);
    if (rich) {
      hb.cbox(0.25, 0.12, 0.05, col.head, [0, -0.08, -0.115], 0.02); // pano cobrindo a boca
      hb.cbox(0.08, 0.16, 0.03, col.accent, [0.06, 0.06, 0.15], 0.01); // ponta da faixa
    }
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

const _sc = new THREE.Color();
function shadeHex(c: number, f: number) { return _sc.setHex(c).multiplyScalar(f).getHex(); }

/**
 * Equipamento visível no corpo: escudo guardado nas costas, placas da armadura pesada e botas de salto.
 * As peças são criadas na primeira vez e depois só ligam/desligam.
 */
export function setCharacterGear(c: CharacterModel, g: { bk?: boolean; hv?: boolean; ex?: boolean }) {
  const ud = c.root.userData as { gear?: { bk: THREE.Object3D; hv: THREE.Object3D; ex: THREE.Object3D[] } };
  if (!ud.gear) {
    if (!g.bk && !g.hv && !g.ex) return;
    const bk = buildWeaponCached('shield').root;
    bk.position.set(0, 0.32, 0.2); bk.rotation.set(0.12, Math.PI, 0); bk.scale.setScalar(0.85);
    const hb = new GeoBuilder();
    const plate = 0x3a4229;
    hb.cbox(0.5, 0.42, 0.34, plate, [0, 0.3, 0], 0.04); // colete pesado sobre o tronco
    for (const s of [-1, 1]) hb.cbox(0.16, 0.08, 0.26, shadeHex(plate, 0.85), [s * 0.27, 0.52, 0], 0.03); // ombreiras
    hb.cbox(0.3, 0.12, 0.06, shadeHex(plate, 0.8), [0, 0.12, -0.18], 0.02); // proteção da barriga
    hb.cbox(0.22, 0.16, 0.04, 0x1b1c1e, [0, 0.36, -0.18], 0.01); // placa frontal
    const hv = hb.mesh();
    const ex = [c.shinL, c.shinR].map((sh) => {
      const eb = new GeoBuilder();
      eb.cbox(0.13, 0.3, 0.15, 0x3e4044, [0, -0.2, 0], 0.03); // estrutura da bota
      eb.cbox(0.05, 0.22, 0.05, 0xc9a227, [0, -0.2, 0.08], 0.01); // pistão
      const m = eb.mesh();
      sh.add(m);
      return m;
    });
    c.upper.add(bk, hv);
    ud.gear = { bk, hv, ex };
  }
  ud.gear.bk.visible = !!g.bk; ud.gear.hv.visible = !!g.hv;
  for (const m of ud.gear.ex) m.visible = !!g.ex;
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
