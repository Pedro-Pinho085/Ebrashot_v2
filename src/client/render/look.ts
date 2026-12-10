import * as THREE from 'three';
import type { MapLook, MapTheme } from '../../shared/map';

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

/** Materiais por acabamento: fosco (reboco, pedra, madeira), acetinado (azulejo, pintura), metal, emissivo e folhagem. */
export function finishMaterial(f: Finish, lite: boolean): THREE.Material {
  if (f === 'emit') {
    const m = new THREE.MeshBasicMaterial({ vertexColors: true });
    m.color.setRGB(1.6, 1.45, 1.2); // acima de 1: as lanternas "estouram" com o tone mapping
    return m;
  }
  if (lite) return new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const p = { matte: [0.93, 0], satin: [0.55, 0.05], metal: [0.38, 0.65], foliage: [0.8, 0] }[f];
  return new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: p[0], metalness: p[1] });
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
