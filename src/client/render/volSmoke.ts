import * as THREE from 'three';
import type { MapData } from '../../shared/map';
import { SMOKE_CY, SMOKE_SQUASH, smokeVisual } from '../../shared/smokeShape';
import { injectAtmosFog } from './atmosphere';
import { noiseTexture3D } from './noise';

/**
 * Fumaça volumétrica por ray marching, com a mesma forma que o servidor usa para bloquear a visão
 * (elipsoide de raio R, centro 1,6 m acima, achatado 1,3x: `shared/smokeShape.ts`).
 * - Densidade alta em todo o núcleo (|q| < 1): qualquer raio que o servidor bloqueia atravessa metros de
 *   fumaça densa, então o visual nunca é mais ralo que o bloqueio. O ruído 3D só mexe na borda externa.
 * - Paredes: o raio é cortado nas caixas do mapa que tocam a nuvem (teste de slab analítico, sem textura
 *   de profundidade). Quem está na frente da nuvem é resolvido pelo teste de profundidade da face da frente.
 * - Câmera dentro da caixa da nuvem: troca para a face de trás sem teste de profundidade (as duas variantes
 *   são pré-compiladas).
 * - Luz: sol com auto-sombra analítica (distância até a borda do elipsoide na direção do sol) + céu.
 */

const MAX_BOXES = 16;
/** casca externa de ruído, em múltiplos do raio de bloqueio */
const SHELL = 1.45;

const VERT = /* glsl */ `
varying vec3 vW;
#include <common>
#include <fog_pars_vertex>
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  vec3 transformed = position;
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
uniform vec3 uC; uniform float uR; uniform float uA; uniform float uT; uniform float uSteps;
uniform vec3 uBMin[${MAX_BOXES}]; uniform vec3 uBMax[${MAX_BOXES}]; uniform int uNB;
uniform sampler3D uNoise;
varying vec3 vW;
#include <common>
#include <fog_pars_fragment>

const float SQ = ${SMOKE_SQUASH.toFixed(3)};
const float SHELL = ${SHELL.toFixed(3)};

float dens(vec3 p, out vec3 q) {
  q = (p - uC) * vec3(1.0, SQ, 1.0) / uR;
  float r = length(q);
  // couve-flor: ruído grave desloca a casca, o médio quebra a borda, o fino dá textura
  float n0 = texture(uNoise, p * 0.075 + vec3(uT * 0.008, -uT * 0.02, 0.0)).r;
  float n1 = texture(uNoise, p * 0.19 + vec3(0.0, -uT * 0.035, uT * 0.02)).r;
  float n2 = texture(uNoise, p * 0.55 + vec3(uT * 0.03, 0.0, 0.0)).r;
  float rd = r - (n0 - 0.5) * 0.55 - (n1 - 0.5) * 0.35;
  float f = (SHELL - rd) / (SHELL - 1.0) + (n2 - 0.5) * 0.5;
  // núcleo de bloqueio: nunca fica ralo (o servidor bloqueia todo raio que passa aqui)
  float core = 1.0 - smoothstep(0.9, 1.0, r);
  return max(smoothstep(0.0, 0.8, f) * (0.55 + 0.6 * n2), core) * 3.4;
}

void main() {
  vec3 ro = cameraPosition;
  vec3 rd = normalize(vW - ro);
  float shellR = uR * SHELL;
  // elipsoide externo no espaço escalado
  vec3 S = vec3(1.0, SQ, 1.0) / shellR;
  vec3 o = (ro - uC) * S, d = rd * S;
  float a = dot(d, d), b = dot(o, d), c = dot(o, o) - 1.0;
  float h = b * b - a * c;
  if (h <= 0.0) discard;
  h = sqrt(h);
  float t0 = max((-b - h) / a, 0.0), t1 = (-b + h) / a;
  if (t1 <= t0) discard;
  // paredes: corta o raio na primeira caixa do mapa
  vec3 inv = 1.0 / (rd + vec3(1e-6));
  for (int i = 0; i < ${MAX_BOXES}; i++) {
    if (i >= uNB) break;
    vec3 ta = (uBMin[i] - ro) * inv, tb = (uBMax[i] - ro) * inv;
    vec3 mn = min(ta, tb), mx = max(ta, tb);
    float tn = max(max(mn.x, mn.y), mn.z), tf = min(min(mx.x, mx.y), mx.z);
    if (tn < tf && tn > 0.0) t1 = min(t1, tn);
  }
  if (t1 <= t0) discard;
  float steps = uSteps;
  float dt = (t1 - t0) / steps;
  // jitter por pixel: troca bandas por grão fino
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float t = t0 + dt * jit;
  float T = 1.0;
  vec3 col = vec3(0.0);
  vec3 sunD = normalize(aSunDir);
  vec3 sunQ = normalize(sunD * vec3(1.0, SQ, 1.0));
  // fumaça de granada é cinza: a cor do sol e do céu entra dessaturada
  vec3 sunC = mix(vec3(dot(aSunCol, vec3(0.3333))), aSunCol, 0.4);
  vec3 sky = mix(aHorizon, aTop, 0.6);
  vec3 amb = mix(vec3(dot(sky, vec3(0.3333))), sky, 0.5) * 0.6;
  vec3 alb = vec3(0.8, 0.8, 0.79);
  for (int i = 0; i < 48; i++) {
    if (float(i) >= steps || T < 0.015) break;
    vec3 p = ro + rd * t;
    vec3 q;
    float s = dens(p, q);
    if (s > 0.001) {
      // auto-sombra: quanto de fumaça há entre o ponto e o sol (até a borda do núcleo)
      float bq = dot(q, sunQ), cq = dot(q, q) - SHELL * SHELL;
      float ex = max(-bq + sqrt(max(bq * bq - cq, 0.0)), 0.0) * uR;
      float sh = exp(-ex * 0.7);
      float up = clamp(q.y * 0.3 + 0.7, 0.35, 1.0);
      vec3 L = alb * (amb * up + sunC * (0.12 + 1.5 * sh));
      float e = exp(-s * dt);
      col += T * (1.0 - e) * L;
      T *= e;
    }
    t += dt;
  }
  float alpha = (1.0 - T) * uA;
  if (alpha < 0.003) discard;
  gl_FragColor = vec4(col / max(1.0 - T, 1e-3), alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

interface Vol { id: number; mesh: THREE.Mesh; front: THREE.ShaderMaterial; back: THREE.ShaderMaterial; u: Record<string, THREE.IUniform>; seen: boolean }

const BOX_GEO = new THREE.BoxGeometry(2, 2, 2);

export class VolumetricSmoke {
  readonly group = new THREE.Group();
  private pool: Vol[] = [];
  private live = new Map<number, Vol>();
  private time = { value: 0 };
  private tmp = new THREE.Vector3();

  /** @param steps passos do ray marching (qualidade) */
  constructor(scene: THREE.Scene, private map: MapData, steps: number) {
    const noise = noiseTexture3D();
    for (let i = 0; i < 6; i++) {
      const u: Record<string, THREE.IUniform> = {
        uC: { value: new THREE.Vector3() }, uR: { value: 3.9 }, uA: { value: 0 }, uT: this.time, uSteps: { value: steps },
        uBMin: { value: Array.from({ length: MAX_BOXES }, () => new THREE.Vector3()) },
        uBMax: { value: Array.from({ length: MAX_BOXES }, () => new THREE.Vector3()) },
        uNB: { value: 0 }, uNoise: { value: noise },
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      };
      const mk = (side: THREE.Side, depthTest: boolean) => {
        const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: u, transparent: true, depthWrite: false, depthTest, side, fog: true });
        m.onBeforeCompile = (sh) => injectAtmosFog(sh);
        m.customProgramCacheKey = () => 'volsmoke';
        return m;
      };
      const front = mk(THREE.FrontSide, true), back = mk(THREE.BackSide, false);
      const mesh = new THREE.Mesh(BOX_GEO, front);
      mesh.visible = false;
      mesh.renderOrder = 3;
      mesh.frustumCulled = true;
      this.group.add(mesh);
      this.pool.push({ id: -1, mesh, front, back, u, seen: false });
    }
    scene.add(this.group);
  }

  /** Torna todas as variantes visíveis por um instante (para o pré-compilador do three); devolve o desfazer. */
  warm(): () => void {
    const prev = this.pool.map((v) => [v.mesh.visible, v.mesh.material] as const);
    this.pool.forEach((v, i) => { v.mesh.visible = true; v.mesh.material = i % 2 ? v.back : v.front; });
    return () => this.pool.forEach((v, i) => { v.mesh.visible = prev[i][0]; v.mesh.material = prev[i][1]; });
  }

  sync(list: { id: number; x: number; y: number; z: number; age: number; life: number; cl?: number }[]) {
    for (const v of this.live.values()) v.seen = false;
    for (const s of list) {
      let v = this.live.get(s.id);
      if (!v) {
        v = this.pool.find((x) => x.id === -1);
        if (!v) continue;
        v.id = s.id; this.live.set(s.id, v);
        this.gatherBoxes(v, s);
      }
      v.seen = true;
      const { r, a } = smokeVisual(s.age, s.life, s.cl ?? 0);
      v.u.uC.value.set(s.x, s.y + SMOKE_CY, s.z);
      v.u.uR.value = Math.max(r, 0.2);
      v.u.uA.value = a;
      const e = Math.max(r, 0.2) * SHELL;
      v.mesh.position.set(s.x, s.y + SMOKE_CY, s.z);
      v.mesh.scale.set(e, e / SMOKE_SQUASH, e);
      v.mesh.visible = a > 0.003;
    }
    for (const [id, v] of this.live) if (!v.seen) { v.mesh.visible = false; v.id = -1; this.live.delete(id); }
  }

  /** Caixas do mapa que tocam a nuvem (no raio máximo), as maiores primeiro. */
  private gatherBoxes(v: Vol, s: { x: number; y: number; z: number }) {
    const R = 3.9 * SHELL + 0.5, cy = s.y + SMOKE_CY, ry = R / SMOKE_SQUASH + 0.5;
    const hits = this.map.boxes.filter((b) => b.glass === undefined && b.door === undefined
      && b.max.x > s.x - R && b.min.x < s.x + R && b.max.z > s.z - R && b.min.z < s.z + R && b.max.y > cy - ry && b.min.y < cy + ry);
    hits.sort((a, b) => (b.max.x - b.min.x) * (b.max.y - b.min.y) * (b.max.z - b.min.z) - (a.max.x - a.min.x) * (a.max.y - a.min.y) * (a.max.z - a.min.z));
    const n = Math.min(MAX_BOXES, hits.length);
    for (let i = 0; i < n; i++) {
      // recua 2 cm: a fumaça encosta na parede sem vazar pelo outro lado
      v.u.uBMin.value[i].set(hits[i].min.x - 0.02, hits[i].min.y - 0.02, hits[i].min.z - 0.02);
      v.u.uBMax.value[i].set(hits[i].max.x + 0.02, hits[i].max.y + 0.02, hits[i].max.z + 0.02);
    }
    v.u.uNB.value = n;
  }

  /** Por quadro: relógio do ruído e face usada (câmera dentro da caixa da nuvem usa a face de trás). */
  update(dt: number, cam: THREE.Vector3) {
    this.time.value += dt;
    for (const v of this.live.values()) {
      const m = v.mesh;
      this.tmp.copy(cam).sub(m.position);
      const inside = Math.abs(this.tmp.x) < m.scale.x + 0.3 && Math.abs(this.tmp.y) < m.scale.y + 0.3 && Math.abs(this.tmp.z) < m.scale.z + 0.3;
      m.material = inside ? v.back : v.front;
    }
  }

  setSteps(n: number) { for (const v of this.pool) v.u.uSteps.value = n; }

  setVisible(on: boolean) { this.group.visible = on; }

  dispose() {
    for (const v of this.pool) { v.front.dispose(); v.back.dispose(); }
    this.group.removeFromParent();
  }
}
