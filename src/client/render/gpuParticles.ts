import * as THREE from 'three';
import { injectAtmosFog } from './atmosphere';

/**
 * Partículas na GPU sem compute: cada partícula é uma instância com posição, velocidade, instante de
 * nascimento e vida; a trajetória (gravidade + arrasto) sai de uma fórmula fechada no vertex shader.
 * A CPU só escreve as partículas novas num buffer circular (nada é atualizado por quadro).
 * - Chunks: cubinhos opacos (lascas, faíscas, sangue, estilhaços), o mesmo visual low poly de antes.
 * - Dust: billboards translúcidos que sobem e abrem (poeira de impacto, fumaça escura de explosão).
 */

const VERT_CHUNK = /* glsl */ `
attribute vec3 iP; attribute vec3 iV; attribute vec4 iT; attribute vec3 iC;
uniform float uTime;
varying vec3 vPCol;
#include <common>
#include <fog_pars_vertex>
vec3 rotA(vec3 p, vec3 ax, float a) { float c = cos(a), s = sin(a); return p * c + cross(ax, p) * s + ax * dot(ax, p) * (1.0 - c); }
void main() {
  // iT = (nascimento, vida, tamanho, gravidade); arrasto fixo k = 2 (igual às partículas de CPU)
  float age = uTime - iT.x;
  float life = iT.y;
  vPCol = iC;
  if (age < 0.0 || age > life) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  const float k = 2.0;
  float e = exp(-k * age);
  vec3 g = vec3(0.0, -iT.w, 0.0);
  vec3 pos = iP + (iV - g / k) * (1.0 - e) / k + (g / k) * age;
  float s = iT.z * (0.4 + 0.6 * (1.0 - age / life));
  vec3 ax = normalize(iV + vec3(0.001, 0.37, 0.002));
  vec3 transformed = rotA(position, ax, age * 9.0 + iT.x * 31.0) * s + pos;
  vec4 mvPosition = viewMatrix * vec4(transformed, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAG_CHUNK = /* glsl */ `
varying vec3 vPCol;
#include <common>
#include <fog_pars_fragment>
void main() {
  gl_FragColor = vec4(vPCol, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

const VERT_DUST = /* glsl */ `
attribute vec3 iP; attribute vec3 iV; attribute vec4 iT; attribute vec3 iC;
uniform float uTime;
varying vec3 vPCol; varying vec2 vUv; varying float vA;
#include <common>
#include <fog_pars_vertex>
void main() {
  float age = uTime - iT.x;
  float life = iT.y;
  vPCol = iC; vUv = uv;
  if (age < 0.0 || age > life) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; return; }
  const float k = 2.6;
  float e = exp(-k * age);
  vec3 g = vec3(0.0, -iT.w, 0.0);
  vec3 c = iP + (iV - g / k) * (1.0 - e) / k + (g / k) * age;
  float u = age / life;
  float s = iT.z * (0.45 + 1.4 * sqrt(u));
  vA = smoothstep(0.0, 0.08, u) * (1.0 - u) * (1.0 - u);
  // billboard: abre no plano da câmera
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float a = iT.x * 7.0 + age * 0.4;
  vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * position.xy;
  vec3 transformed = c + (right * q.x + up * q.y) * s;
  vec4 mvPosition = viewMatrix * vec4(transformed, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAG_DUST = /* glsl */ `
uniform sampler2D uMap;
varying vec3 vPCol; varying vec2 vUv; varying float vA;
#include <common>
#include <fog_pars_fragment>
void main() {
  vec4 t = texture2D(uMap, vUv);
  gl_FragColor = vec4(vPCol, t.a * vA * smoothstep(0.5, 0.3, length(vUv - 0.5)));
  if (gl_FragColor.a < 0.004) discard;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

/** Relógio compartilhado (segundos), avançado por Effects.update. */
export const PARTICLE_TIME = { value: 0 };

class Pool {
  readonly mesh: THREE.Mesh;
  private geo: THREE.InstancedBufferGeometry;
  private P: THREE.InstancedBufferAttribute;
  private V: THREE.InstancedBufferAttribute;
  private T: THREE.InstancedBufferAttribute;
  private C: THREE.InstancedBufferAttribute;
  private head = 0;
  private lo = Infinity;
  private hi = -1;

  constructor(base: THREE.BufferGeometry, private n: number, material: THREE.ShaderMaterial) {
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index;
    geo.setAttribute('position', base.getAttribute('position'));
    if (base.getAttribute('uv')) geo.setAttribute('uv', base.getAttribute('uv'));
    const mk = (k: number) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * k), k); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.P = mk(3); this.V = mk(3); this.T = mk(4); this.C = mk(3);
    // nascidas "no futuro distante": invisíveis até serem escritas
    for (let i = 0; i < n; i++) this.T.setXYZW(i, 1e9, 0, 0, 0);
    geo.setAttribute('iP', this.P); geo.setAttribute('iV', this.V); geo.setAttribute('iT', this.T); geo.setAttribute('iC', this.C);
    geo.instanceCount = n;
    this.geo = geo;
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
  }

  emit(px: number, py: number, pz: number, vx: number, vy: number, vz: number, life: number, size: number, grav: number, col: THREE.Color) {
    const i = this.head;
    this.head = (this.head + 1) % this.n;
    this.P.setXYZ(i, px, py, pz);
    this.V.setXYZ(i, vx, vy, vz);
    this.T.setXYZW(i, PARTICLE_TIME.value, life, size, grav);
    this.C.setXYZ(i, col.r, col.g, col.b);
    this.lo = Math.min(this.lo, i); this.hi = Math.max(this.hi, i);
  }

  /** Envia só o trecho escrito neste quadro. */
  flush() {
    if (this.hi < 0) return;
    for (const a of [this.P, this.V, this.T, this.C]) {
      a.clearUpdateRanges();
      a.addUpdateRange(this.lo * a.itemSize, (this.hi - this.lo + 1) * a.itemSize);
      a.needsUpdate = true;
    }
    this.lo = Infinity; this.hi = -1;
  }

  dispose() {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

function particleMaterial(vs: string, fs: string, extra: Partial<THREE.ShaderMaterialParameters>, uniforms: Record<string, THREE.IUniform> = {}) {
  const m = new THREE.ShaderMaterial({
    vertexShader: vs, fragmentShader: fs, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, uniforms]),
    ...extra,
  });
  m.uniforms.uTime = PARTICLE_TIME;
  // névoa atmosférica igual à do mapa (mesh na origem: modelMatrix = identidade)
  m.onBeforeCompile = (sh) => injectAtmosFog(sh);
  m.customProgramCacheKey = () => 'gpu-part-atm';
  return m;
}

export class GpuParticles {
  readonly chunks: Pool;
  readonly dust: Pool;
  private col = new THREE.Color();

  constructor(scene: THREE.Scene, level: 0 | 1 | 2, puff: THREE.Texture) {
    const nChunk = [1024, 2048, 4096][level], nDust = [128, 256, 512][level];
    this.chunks = new Pool(new THREE.BoxGeometry(1, 1, 1), nChunk, particleMaterial(VERT_CHUNK, FRAG_CHUNK, {}));
    const dustMat = particleMaterial(VERT_DUST, FRAG_DUST, { transparent: true, depthWrite: false }, { uMap: { value: puff } });
    dustMat.uniforms.uMap.value = puff;
    this.dust = new Pool(new THREE.PlaneGeometry(1, 1), nDust, dustMat);
    this.dust.mesh.renderOrder = 2;
    scene.add(this.chunks.mesh, this.dust.mesh);
  }

  /** Mesma assinatura do burst de CPU: direção n com espalhamento, velocidade, tamanho, vida, gravidade. */
  burst(p: { x: number; y: number; z: number }, n: { x: number; y: number; z: number }, color: number, count: number, speed: number, size: number, life: number, grav = 9, spread = 1) {
    for (let i = 0; i < count; i++) {
      let vx = n.x + (Math.random() - 0.5) * spread, vy = n.y + (Math.random() - 0.5) * spread, vz = n.z + (Math.random() - 0.5) * spread;
      const l = Math.hypot(vx, vy, vz) || 1, sp = speed * (0.4 + Math.random() * 0.8) / l;
      vx *= sp; vy *= sp; vz *= sp;
      this.col.setHex(color).multiplyScalar(0.8 + Math.random() * 0.4);
      this.chunks.emit(p.x, p.y, p.z, vx, vy, vz, life * (0.6 + Math.random() * 0.6), size * (0.6 + Math.random() * 0.8), grav, this.col);
    }
  }

  /** Poeira/fumaça translúcida: sobe devagar (gravidade negativa) e abre. */
  puff(p: { x: number; y: number; z: number }, n: { x: number; y: number; z: number }, color: number, count: number, speed: number, size: number, life: number, rise = -0.6) {
    for (let i = 0; i < count; i++) {
      const vx = (n.x + (Math.random() - 0.5) * 1.6) * speed, vy = (n.y + (Math.random() - 0.5) * 1.6) * speed, vz = (n.z + (Math.random() - 0.5) * 1.6) * speed;
      this.col.setHex(color).multiplyScalar(0.85 + Math.random() * 0.25);
      this.dust.emit(p.x, p.y, p.z, vx, vy, vz, life * (0.7 + Math.random() * 0.6), size * (0.7 + Math.random() * 0.6), rise, this.col);
    }
  }

  flush() { this.chunks.flush(); this.dust.flush(); }

  setVisible(v: boolean) { this.chunks.mesh.visible = v; this.dust.mesh.visible = v; }

  dispose() { this.chunks.dispose(); this.dust.dispose(); }
}
