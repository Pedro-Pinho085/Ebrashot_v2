import * as THREE from 'three';
import type { MapLook, MapTheme } from '../../shared/map';
import { noiseTexture2D } from './noise';

/**
 * Visual estilizado: luz e atmosfera.
 * Sol quente e baixo (sombras longas), preenchimento frio vindo do céu, rebatida quente do chão,
 * céu com halo do sol e névoa na cor do horizonte. "lite" = celular/preset baixo (sem PBR nem reflexos).
 */

export type Finish = 'matte' | 'satin' | 'metal' | 'emit' | 'foliage';

/** Direção (unitária) de onde vem o sol. */
export function sunDir(l: MapLook) {
  const e = THREE.MathUtils.degToRad(l.sunElev), a = THREE.MathUtils.degToRad(l.sunAz);
  return new THREE.Vector3(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a));
}

/** Céu: gradiente zênite→horizonte, faixa de névoa no horizonte e halo em volta do sol. */
export function skyMaterial(l: MapLook) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new THREE.Color(l.skyTop) }, horizon: { value: new THREE.Color(l.skyHorizon) },
      haze: { value: new THREE.Color(l.haze) }, sunC: { value: new THREE.Color(l.sun) }, sunD: { value: sunDir(l) },
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `
      uniform vec3 top; uniform vec3 horizon; uniform vec3 haze; uniform vec3 sunC; uniform vec3 sunD; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 c = mix(horizon, top, pow(smoothstep(0.0, 0.62, h), 0.75));
        c = mix(c, haze, 1.0 - smoothstep(-0.02, 0.09, h));
        float s = max(dot(d, normalize(sunD)), 0.0);
        c += sunC * (pow(s, 7.0) * 0.32 + pow(s, 90.0) * 0.9) + sunC * step(0.9993, s) * 2.5;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export function buildSky(l: MapLook) {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), skyMaterial(l));
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  return sky;
}

/**
 * Controles globais das superfícies do mapa (uniforms compartilhados por todos os acabamentos):
 * liga/desliga em tempo real, sem recompilar shader.
 * - detail: variação de cor e rugosidade por ruído triplanar (textura de ruído pré-calculada)
 * - bump: relevo fino (perturba a normal pelo gradiente do ruído), some com a distância
 * - ao: oclusão ambiente pré-calculada por vértice (aoWorker), só na luz indireta
 */
const BLANK = new THREE.DataTexture(new Uint8Array([128, 128, 128, 128]), 1, 1);
BLANK.needsUpdate = true;
export const SURF = {
  uDetail: { value: 0 }, uBump: { value: 0 }, uAo: { value: 0 },
  uNoise: { value: BLANK as THREE.Texture },
};

export function setSurfaceDetail(q: 'off' | 'basic' | 'full', ao: boolean) {
  if (q !== 'off' && SURF.uNoise.value === BLANK) SURF.uNoise.value = noiseTexture2D();
  SURF.uDetail.value = q === 'off' ? 0 : 1;
  SURF.uBump.value = q === 'full' ? 1 : 0;
  SURF.uAo.value = ao ? 1 : 0;
}

/** força do detalhe por acabamento: [cor, rugosidade, relevo] */
const DSTR: Record<Exclude<Finish, 'emit'>, [number, number, number]> = {
  matte: [0.27, 0.22, 1.0], satin: [0.16, 0.18, 0.35], metal: [0.2, 0.3, 0.45], foliage: [0.3, 0.1, 0.5],
};

const SURF_VERT_HEAD = `#include <common>
attribute float bao;
varying float vBao;
varying vec3 vWPos;`;
const SURF_VERT_BODY = `#include <project_vertex>
vBao = bao;
vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`;
const SURF_FRAG_HEAD = `#include <common>
uniform sampler2D uNoise; uniform float uDetail; uniform float uBump; uniform float uAo; uniform vec3 uDStr;
varying float vBao; varying vec3 vWPos;
vec3 surfBump(vec3 p, vec3 n, vec2 dH, float fd) {
  vec3 sx = normalize(dFdx(p)), sy = normalize(dFdy(p));
  vec3 r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1) * fd;
  vec3 g = sign(det) * (dH.x * r1 + dH.y * r2);
  return normalize(abs(det) * n - g);
}`;
// cor: depois da cor por vértice; o ruído fica em nz para rugosidade e relevo
const SURF_COLOR = `#include <color_fragment>
vec4 nz = vec4(0.5);
float dfade = 1.0 - smoothstep(22.0, 60.0, distance(vWPos, cameraPosition));
if (uDetail > 0.5) {
  vec3 wn = abs(normalize(cross(dFdx(vWPos), dFdy(vWPos))));
  vec3 tw = wn * wn * wn * wn; tw /= (tw.x + tw.y + tw.z + 1e-5);
  vec3 p = vWPos * 0.11;
  nz = texture2D(uNoise, p.zy) * tw.x + texture2D(uNoise, p.xz) * tw.y + texture2D(uNoise, p.xy) * tw.z;
  float v = (nz.r - 0.5) * 0.75 + (nz.g - 0.5) * 0.55 * dfade;
  diffuseColor.rgb *= 1.0 + v * uDStr.x;
}`;
const SURF_ROUGH = `#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor + (nz.a - 0.5) * uDStr.y * uDetail, 0.06, 1.0);`;
const SURF_NORMAL = `#include <normal_fragment_maps>
if (uBump > 0.5 && uDetail > 0.5 && dfade > 0.0) {
  float h = nz.g * 0.65 + (1.0 - nz.b) * 0.35;
  normal = surfBump(-vViewPosition, normal, vec2(dFdx(h), dFdy(h)) * uDStr.z * dfade, faceDirection);
}`;
const SURF_AO = `#include <aomap_fragment>
float bAo = mix(1.0, vBao, uAo);
reflectedLight.indirectDiffuse *= bAo;
reflectedLight.indirectSpecular *= bAo;`;

function surfaceShader(m: THREE.Material, f: Exclude<Finish, 'emit'>, pbr: boolean) {
  const str = new THREE.Vector3(...DSTR[f]);
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, SURF, { uDStr: { value: str } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', SURF_VERT_HEAD).replace('#include <project_vertex>', SURF_VERT_BODY);
    let fs = sh.fragmentShader.replace('#include <common>', SURF_FRAG_HEAD).replace('#include <color_fragment>', SURF_COLOR).replace('#include <aomap_fragment>', SURF_AO);
    if (pbr) fs = fs.replace('#include <roughnessmap_fragment>', SURF_ROUGH).replace('#include <normal_fragment_maps>', SURF_NORMAL);
    sh.fragmentShader = fs;
  };
  m.customProgramCacheKey = () => 'surf-' + (pbr ? 'pbr' : 'lam');
  return m;
}

/** Materiais por acabamento: fosco (reboco, pedra, madeira), acetinado (azulejo, pintura), metal, emissivo e folhagem.
 *  Toda malha que usa esses materiais (exceto emit) precisa do atributo `bao` (AO por vértice; 1 = aberto). */
export function finishMaterial(f: Finish, lite: boolean): THREE.Material {
  if (f === 'emit') {
    const m = new THREE.MeshBasicMaterial({ vertexColors: true });
    m.color.setRGB(1.6, 1.45, 1.2); // acima de 1: as lanternas "estouram" com o tone mapping
    return m;
  }
  if (lite) return surfaceShader(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), f, false);
  const p = { matte: [0.93, 0], satin: [0.55, 0.05], metal: [0.38, 0.65], foliage: [0.8, 0] }[f];
  return surfaceShader(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: p[0], metalness: p[1] }), f, true);
}

export interface LookRig { sun: THREE.DirectionalLight; fill: THREE.HemisphereLight; env: THREE.Texture | null }

/**
 * Aplica tone mapping, névoa, luzes e reflexo do céu numa cena.
 * Retorna o sol (sombras configuradas pelo chamador) e a luz de preenchimento.
 */
export function applyLook(renderer: THREE.WebGLRenderer, scene: THREE.Scene, theme: MapTheme, lite: boolean, rig?: Partial<LookRig>): LookRig {
  const l = theme.look!;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = l.exposure;
  if (scene.fog instanceof THREE.Fog) scene.fog.color.setHex(l.haze);
  else scene.fog = new THREE.Fog(l.haze, 80, 260);
  const fill = rig?.fill ?? new THREE.HemisphereLight();
  fill.color.setHex(l.fillSky); fill.groundColor.setHex(l.fillGround);
  // sem reflexo do céu (lite) o preenchimento precisa ser mais forte
  fill.intensity = l.fillIntensity * (lite ? 2.1 : 1);
  if (!fill.parent) scene.add(fill);
  const sun = rig?.sun ?? new THREE.DirectionalLight();
  sun.color.setHex(l.sun); sun.intensity = l.sunIntensity;
  sun.shadow.intensity = l.shadow;
  if (!sun.parent) scene.add(sun, sun.target);
  let env: THREE.Texture | null = null;
  if (!lite) {
    // reflexo suave: o próprio céu vira mapa de ambiente (gerado uma vez)
    const pm = new THREE.PMREMGenerator(renderer);
    const s = new THREE.Scene();
    s.add(buildSky(l));
    env = pm.fromScene(s, 0.04).texture;
    pm.dispose();
    scene.environment = env;
    scene.environmentIntensity = l.envIntensity;
  } else {
    scene.environment = null;
  }
  return { sun, fill, env };
}

/** Posiciona o sol na direção do tema, mirando `center`. */
export function aimSun(sun: THREE.DirectionalLight, l: MapLook, center: THREE.Vector3, dist = 150) {
  sun.position.copy(center).addScaledVector(sunDir(l), dist);
  sun.target.position.copy(center);
  sun.target.updateMatrixWorld();
}
