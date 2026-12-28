import * as THREE from 'three';
import type { MapData } from '../../shared/map';

/**
 * Sombra do sol em dois níveis (o mapa é pequeno, ~100 × 120 m: cascatas dinâmicas não compensam):
 * - perto: a sombra normal do three, numa caixa que acompanha a câmera (com encaixe no texel para não
 *   tremer). Mesma textura de antes, área muito menor: 2,6 a 3,5x mais nítida. Pega personagens e portas.
 * - longe: a sombra só do mapa estático, desenhada uma vez por mapa numa textura de profundidade que
 *   cobre o mapa inteiro, e usada onde a caixa de perto não alcança (e em tudo quando as sombras
 *   em tempo real estão desligadas). Custo por quadro: 4 leituras de textura nas superfícies do mapa.
 * Desligado (gStaticShadow = false): volta à sombra única cobrindo o mapa todo, como antes da fase 2.
 */

export const SUNSH = {
  uFarDepth: { value: null as THREE.Texture | null },
  uFarMat: { value: new THREE.Matrix4() },
  uFarOn: { value: 0 },
  uFarTexel: { value: 1 / 2048 },
  uFarBias: { value: 0.002 },
  uFarOff: { value: new THREE.Vector3() },
  uShadowInt: { value: 0.8 },
};

/** GLSL: declarações e a leitura da sombra estática (precisa de vWPos). */
export const FAR_SHADOW_GLSL = /* glsl */ `
uniform sampler2D uFarDepth; uniform mat4 uFarMat; uniform float uFarOn; uniform float uFarTexel; uniform float uFarBias;
uniform vec3 uFarOff; uniform float uShadowInt;
float sunFarShadow() {
  if (uFarOn < 0.5) return 1.0;
  vec3 p = (uFarMat * vec4(vWPos + uFarOff, 1.0)).xyz;
  if (p.x <= 0.0 || p.x >= 1.0 || p.y <= 0.0 || p.y >= 1.0 || p.z >= 1.0) return 1.0;
  float z = p.z - uFarBias;
  vec2 t = vec2(uFarTexel) * 0.75;
  float s = step(z, texture2D(uFarDepth, p.xy + vec2(-t.x, -t.y)).r) + step(z, texture2D(uFarDepth, p.xy + vec2(t.x, -t.y)).r)
          + step(z, texture2D(uFarDepth, p.xy + vec2(-t.x, t.y)).r) + step(z, texture2D(uFarDepth, p.xy + vec2(t.x, t.y)).r);
  return mix(1.0, s * 0.25, uShadowInt);
}`;

/** Troca o bloco das luzes direcionais: a sombra estática entra onde a caixa de perto não cobre. */
function farLightsChunk() {
  const src = THREE.ShaderChunk.lights_fragment_begin;
  const a = src.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )');
  const b = src.indexOf('#endif', src.indexOf('#pragma unroll_loop_end', a));
  if (a < 0 || b < 0) throw new Error('lights_fragment_begin mudou nesta versão do three');
  let dir = src.slice(a, b);
  const shadowIf = '#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )';
  const shadowLine = 'vDirectionalShadowCoord[ i ] ) : 1.0;';
  const reDirect = 'RE_Direct( directLight, geometryPosition';
  if (!dir.includes(shadowIf) || !dir.includes(shadowLine) || !dir.includes(reDirect)) throw new Error('lights_fragment_begin mudou nesta versão do three');
  dir = dir.replace(shadowIf, '{ float farW = 1.0;\n\t\t' + shadowIf)
    .replace(shadowLine, shadowLine + `
		vec3 nsc = vDirectionalShadowCoord[ i ].xyz / vDirectionalShadowCoord[ i ].w;
		vec2 nse = abs(nsc.xy - 0.5);
		farW = (directLight.visible && receiveShadow) ? smoothstep(0.38, 0.48, max(nse.x, nse.y)) : 1.0;`)
    .replace(reDirect, 'directLight.color *= mix(1.0, sunFarShadow(), farW); }\n\t\t' + reDirect);
  return src.slice(0, a) + dir + src.slice(b);
}
let chunk: string | null = null;

/** Aplica a sombra estática num shader do mapa (dentro de onBeforeCompile; precisa de vWPos declarado antes). */
export function injectFarShadow(sh: THREE.WebGLProgramParametersWithUniforms, afterDecl: string) {
  chunk ??= farLightsChunk();
  Object.assign(sh.uniforms, SUNSH);
  sh.fragmentShader = sh.fragmentShader.replace(afterDecl, afterDecl + '\n' + FAR_SHADOW_GLSL).replace('#include <lights_fragment_begin>', chunk);
}

export type ShadowQ = 'off' | 'low' | 'medium' | 'high';
const NEAR: Record<Exclude<ShadowQ, 'off'>, { size: number; r: number }> = {
  low: { size: 1024, r: 24 }, medium: { size: 2048, r: 32 }, high: { size: 4096, r: 42 },
};
const FAR_SIZE = 2048;

export class SunShadows {
  private farRT: THREE.WebGLRenderTarget | null = null;
  private farCam = new THREE.OrthographicCamera();
  private dir: THREE.Vector3;
  private right = new THREE.Vector3();
  private up = new THREE.Vector3();
  private fit = false;
  private r = 82;
  private texel = 0.1;
  private _c = new THREE.Vector3();
  private _f = new THREE.Vector3();

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, private sun: THREE.DirectionalLight, private map: MapData, private mapMesh: THREE.Object3D) {
    this.dir = sun.position.clone().sub(sun.target.position).normalize();
    // base do espaço da luz (a mesma que o lookAt da câmera de sombra usa: up = +Y)
    this.right.crossVectors(new THREE.Vector3(0, 1, 0), this.dir).normalize();
    this.up.crossVectors(this.dir, this.right).normalize();
    SUNSH.uShadowInt.value = sun.shadow.intensity;
    // casters estáticos: o mapa jogável (o cenário distante não projeta sombra, como no mapa dinâmico)
    mapMesh.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.castShadow) o.layers.enable(2); });
  }

  /** Qualidade da sombra dinâmica + liga/desliga a estática. Retorna true se o tamanho do mapa de sombra mudou. */
  configure(q: ShadowQ, staticOn: boolean) {
    const sh = this.sun.shadow, sc = sh.camera;
    this.fit = staticOn && q !== 'off';
    if (staticOn && !this.farRT) this.bake();
    SUNSH.uFarOn.value = staticOn && this.farRT ? 1 : 0;
    const want = q === 'off' ? sh.mapSize.x : NEAR[q].size;
    const r = this.fit ? NEAR[q as Exclude<ShadowQ, 'off'>].r : 82;
    if (r !== this.r) {
      this.r = r;
      sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r;
      sc.updateProjectionMatrix();
    }
    this.texel = (2 * r) / want;
    if (!this.fit) {
      // caixa fixa no centro do mapa (comportamento antigo)
      this.sun.target.position.set(0, 0, 0);
      this.sun.position.copy(this.dir).multiplyScalar(150);
      this.sun.target.updateMatrixWorld();
    }
    return sh.mapSize.x !== want;
  }

  /** Por quadro: centraliza a caixa de perto um pouco à frente da câmera, presa à grade de texels. */
  update(camera: THREE.Camera) {
    if (!this.fit) return;
    const c = this._c.copy(camera.position);
    camera.getWorldDirection(this._f);
    this._f.y = 0;
    if (this._f.lengthSq() > 1e-6) c.addScaledVector(this._f.normalize(), this.r * 0.4);
    c.y = Math.max(0, c.y - 1.6);
    const t = this.texel;
    const x = Math.round(c.dot(this.right) / t) * t, y = Math.round(c.dot(this.up) / t) * t, z = c.dot(this.dir);
    c.copy(this.right).multiplyScalar(x).addScaledVector(this.up, y).addScaledVector(this.dir, z);
    this.sun.target.position.copy(c);
    this.sun.position.copy(c).addScaledVector(this.dir, 150);
    this.sun.target.updateMatrixWorld();
  }

  /** Desenha a profundidade do mapa estático vista do sol (uma vez; de novo depois de perda de contexto). */
  bake() {
    const b = this.map.bounds;
    let maxY = 6;
    for (const bx of this.map.boxes) if (bx.vis) maxY = Math.max(maxY, bx.max.y);
    // caixa justa do mapa no espaço da luz
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    const p = new THREE.Vector3();
    for (const X of [b.x0 - 4, b.x1 + 4]) for (const Y of [0, maxY + 1]) for (const Z of [b.z0 - 4, b.z1 + 4]) {
      p.set(X, Y, Z);
      const u = p.dot(this.right), v = p.dot(this.up), w = p.dot(this.dir);
      x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); z0 = Math.min(z0, w); z1 = Math.max(z1, w);
    }
    const cam = this.farCam;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const D = z1 + 20; // câmera acima do ponto mais alto, na direção do sol
    cam.position.copy(this.right).multiplyScalar(cx).addScaledVector(this.up, cy).addScaledVector(this.dir, D);
    cam.up.set(0, 1, 0);
    cam.lookAt(cam.position.clone().sub(this.dir));
    const hw = (x1 - x0) / 2, hh = (y1 - y0) / 2;
    cam.left = -hw; cam.right = hw; cam.top = hh; cam.bottom = -hh;
    cam.near = 1; cam.far = D - z0 + 2;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    cam.layers.set(2);
    if (!this.farRT) {
      const dt = new THREE.DepthTexture(FAR_SIZE, FAR_SIZE);
      dt.type = THREE.UnsignedIntType;
      this.farRT = new THREE.WebGLRenderTarget(FAR_SIZE, FAR_SIZE, { depthTexture: dt, depthBuffer: true, format: THREE.RedFormat, type: THREE.UnsignedByteType });
    }
    const r = this.renderer;
    const prevRT = r.getRenderTarget(), prevMat = this.scene.overrideMaterial, prevBg = this.scene.background;
    const prevAuto = r.shadowMap.autoUpdate;
    const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
    r.shadowMap.autoUpdate = false;
    this.scene.overrideMaterial = depthOnly;
    r.setRenderTarget(this.farRT);
    r.clear(true, true, false);
    r.render(this.scene, cam);
    r.setRenderTarget(prevRT);
    this.scene.overrideMaterial = prevMat;
    this.scene.background = prevBg;
    r.shadowMap.autoUpdate = prevAuto;
    depthOnly.dispose();
    // matriz mundo → [0,1]³ da textura
    SUNSH.uFarMat.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).premultiply(
      new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1));
    SUNSH.uFarDepth.value = this.farRT.depthTexture;
    SUNSH.uFarTexel.value = 1 / FAR_SIZE;
    // ~0,2 m de folga em profundidade + empurra o ponto 0,12 m na direção do sol (evita acne)
    SUNSH.uFarBias.value = 0.2 / (cam.far - cam.near);
    SUNSH.uFarOff.value.copy(this.dir).multiplyScalar(0.12);
  }

  /** Solta as referências sem chamar dispose (contexto já perdido: o forceContextLoss libera). */
  forget() {
    this.farRT = null;
    SUNSH.uFarDepth.value = null;
    SUNSH.uFarOn.value = 0;
  }

  dispose() {
    this.farRT?.depthTexture?.dispose();
    this.farRT?.dispose();
    this.farRT = null;
    SUNSH.uFarDepth.value = null;
    SUNSH.uFarOn.value = 0;
  }
}
