import * as THREE from 'three';
import type { MapLook } from '../../shared/map';

/**
 * Céu com dispersão atmosférica aproximada e névoa com perspectiva aérea.
 * Modelo artístico-físico: a paleta do mapa (zênite, horizonte, névoa) é a base "Rayleigh";
 * em cima dela entram a fase de Rayleigh, o lobo de Mie (Henyey-Greenstein) em volta do sol,
 * a massa de ar maior perto do horizonte e o avermelhamento quando o sol está baixo.
 * A névoa usa a mesma cor do horizonte na direção do olhar (mais quente contra o sol), então
 * a geometria distante se funde com o céu sem emenda.
 *
 * Desligado (aOn = 0): céu em gradiente e névoa linear padrão do three, como antes da fase 2.
 * Jogabilidade: a névoa aérea extra é limitada (no máximo ~9% a 60 m), então ligar ou desligar
 * não muda quem enxerga quem.
 */

export const ATMOS = {
  aOn: { value: 0 },
  aSunDir: { value: new THREE.Vector3(0, 1, 0) },
  aSunCol: { value: new THREE.Color(1, 1, 1) },
  aTop: { value: new THREE.Color() },
  aHorizon: { value: new THREE.Color() },
  aHaze: { value: new THREE.Color() },
  /** força do lobo de Mie (brilho em volta do sol) */
  aMie: { value: 0.5 },
  /** névoa aérea máxima (assíntota); a 60 m vale ~49% disto */
  aAer: { value: 0.18 },
};

export function setAtmosLook(l: MapLook, dir: THREE.Vector3) {
  ATMOS.aSunDir.value.copy(dir).normalize();
  ATMOS.aSunCol.value.setHex(l.sun);
  ATMOS.aTop.value.setHex(l.skyTop);
  ATMOS.aHorizon.value.setHex(l.skyHorizon);
  ATMOS.aHaze.value.setHex(l.haze);
  // sol baixo: mais Mie (o halo do pôr do sol); sol alto: halo discreto
  ATMOS.aMie.value = THREE.MathUtils.lerp(0.75, 0.35, THREE.MathUtils.clamp((l.sunElev - 15) / 35, 0, 1));
}

export const setAtmosOn = (on: boolean) => { ATMOS.aOn.value = on ? 1 : 0; };

/** GLSL comum ao céu e à névoa. */
export const ATMOS_GLSL = /* glsl */ `
uniform float aOn; uniform vec3 aSunDir; uniform vec3 aSunCol; uniform vec3 aTop; uniform vec3 aHorizon; uniform vec3 aHaze;
uniform float aMie; uniform float aAer;
float atmHG(float mu, float g) { float g2 = g * g; return (1.0 - g2) / (12.566 * pow(max(1.0 + g2 - 2.0 * g * mu, 1e-4), 1.5)); }
// cor da névoa/horizonte na direção d (mundo, unitária)
vec3 atmHorizon(vec3 d) {
  float mu = dot(d, aSunDir);
  float sunLow = 1.0 - smoothstep(0.05, 0.75, aSunDir.y);
  float az = max(dot(normalize(d.xz + 1e-5), normalize(aSunDir.xz + 1e-5)), 0.0);
  vec3 warm = mix(aHaze, aSunCol * dot(aHaze, vec3(0.333)) * 1.25, 0.55 * sunLow);
  vec3 c = mix(aHaze, warm, az * az * (0.35 + 0.4 * sunLow));
  return c * (0.94 + 0.12 * mu * mu) + aSunCol * atmHG(mu, 0.6) * aMie * 0.35;
}
vec3 atmSky(vec3 d) {
  float h = d.y, mu = dot(d, aSunDir);
  vec3 c = mix(aHorizon, aTop, pow(smoothstep(0.0, 0.62, h), 0.75));
  // massa de ar: o horizonte atravessa mais atmosfera (mais claro e mais da cor da névoa)
  float am = 1.0 / (max(h, 0.0) * 5.0 + 0.4);
  c = mix(c, atmHorizon(d), clamp((am - 0.4) * 0.22, 0.0, 0.5));
  c *= 0.9 + 0.15 * (1.0 + mu * mu) * 0.5;
  c += aSunCol * atmHG(mu, 0.78) * aMie * (0.25 + 0.12 * am);
  c = mix(c, atmHorizon(d), 1.0 - smoothstep(-0.02, 0.09, h));
  return c;
}`;

/** Céu: gradiente original (aOn = 0) ou dispersão (aOn = 1), sempre com o disco do sol. */
export function skyMaterial(l: MapLook, dir: THREE.Vector3) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      ...ATMOS,
      top: { value: new THREE.Color(l.skyTop) }, horizon: { value: new THREE.Color(l.skyHorizon) },
      haze: { value: new THREE.Color(l.haze) }, sunC: { value: new THREE.Color(l.sun) }, sunD: { value: dir.clone().normalize() },
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `
      uniform vec3 top; uniform vec3 horizon; uniform vec3 haze; uniform vec3 sunC; uniform vec3 sunD; varying vec3 vDir;
      ${ATMOS_GLSL}
      void main(){
        vec3 d = normalize(vDir);
        float s = max(dot(d, normalize(sunD)), 0.0);
        vec3 c;
        if (aOn > 0.5) {
          c = atmSky(d) + sunC * (pow(s, 90.0) * 0.6) + sunC * step(0.9993, s) * 2.5;
        } else {
          float h = d.y;
          c = mix(horizon, top, pow(smoothstep(0.0, 0.62, h), 0.75));
          c = mix(c, haze, 1.0 - smoothstep(-0.02, 0.09, h));
          c += sunC * (pow(s, 7.0) * 0.32 + pow(s, 90.0) * 0.9) + sunC * step(0.9993, s) * 2.5;
        }
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// ------------------------------------------------------------ névoa nos materiais
const FOG_VERT_HEAD = `#include <common>
varying vec3 vAtmW;`;
const FOG_VERT_BODY = `#include <fog_vertex>
vAtmW = (modelMatrix * vec4(transformed, 1.0)).xyz;`;
const FOG_FRAG_HEAD = `#include <common>
varying vec3 vAtmW;
${ATMOS_GLSL}`;
/** Mesma névoa linear do three (mesmo fator), com a cor da direção do olhar e a névoa aérea limitada.
 *  A cor passa pelo mesmo tone mapping da cena, então fica igual com e sem pós-processamento. */
const FOG_FRAG = `#ifdef USE_FOG
  float atF = smoothstep(fogNear, fogFar, vFogDepth);
  vec3 atC = fogColor;
  if (aOn > 0.5) {
    vec3 atV = vAtmW - cameraPosition;
    float atD = length(atV);
    atC = atmHorizon(atV / max(atD, 1e-3));
    #ifdef TONE_MAPPING
    atC = toneMapping(atC);
    #endif
    atC = linearToOutputTexel(vec4(atC, 1.0)).rgb;
    atF = 1.0 - (1.0 - atF) * (1.0 - aAer * (1.0 - exp(-atD / 90.0)));
  }
  gl_FragColor.rgb = mix(gl_FragColor.rgb, atC, atF);
#endif`;

/** Aplica a névoa atmosférica num shader (chamar dentro de onBeforeCompile). */
export function injectAtmosFog(sh: THREE.WebGLProgramParametersWithUniforms) {
  Object.assign(sh.uniforms, ATMOS);
  sh.vertexShader = sh.vertexShader.replace('#include <common>', FOG_VERT_HEAD).replace('#include <fog_vertex>', FOG_VERT_BODY);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', FOG_FRAG_HEAD).replace('#include <fog_fragment>', FOG_FRAG);
}
