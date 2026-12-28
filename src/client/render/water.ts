import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import type { MapData } from '../../shared/map';
import { SEA_Y, seaRects } from './mapDecor';
import { injectAtmosFog } from './atmosphere';
import { noiseTexture2D } from './noise';

/**
 * Reflexo planar numa superfície só: o mar do Porto (os outros mapas não têm água).
 * A cena é desenhada uma vez a partir da câmera espelhada, em meia resolução, e só nos quadros em que
 * algum trecho do mar está no campo de visão. A água fica exatamente no plano do mar antigo (que
 * continua na malha estática como reserva) e ganha a disputa de profundidade com polygonOffset.
 * Ondulação: o ruído 2D da fase 1 desloca a leitura do reflexo; Fresnel de Schlick mistura com a cor da água.
 */

const WATER_SHADER = {
  name: 'EbrashotWater',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    uTime: { value: 0 },
    uNoise: { value: null },
    uDeep: { value: new THREE.Color(0x10384c) },
    uShallow: { value: new THREE.Color(0x2d6a8a) },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUvR;
    varying vec3 vWater;
    #include <common>
    #include <fog_pars_vertex>
    void main() {
      vUvR = textureMatrix * vec4(position, 1.0);
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWater = wp.xyz;
      vec4 mvPosition = viewMatrix * wp;
      gl_Position = projectionMatrix * mvPosition;
      vec3 transformed = position;
      #include <fog_vertex>
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D uNoise;
    uniform float uTime;
    uniform vec3 uDeep, uShallow;
    varying vec4 vUvR;
    varying vec3 vWater;
    #include <common>
    #include <fog_pars_fragment>
    void main() {
      vec2 p = vWater.xz;
      vec2 n1 = texture2D(uNoise, p * 0.021 + vec2(uTime * 0.011, uTime * 0.007)).rg;
      vec2 n2 = texture2D(uNoise, p * 0.063 - vec2(uTime * 0.017, -uTime * 0.013)).ga;
      vec2 wav = (n1 - 0.5) * 0.7 + (n2 - 0.5) * 0.5;
      vec3 V = cameraPosition - vWater;
      float dist = length(V);
      V /= dist;
      // normal perturbada (só para Fresnel e brilho); a ondulação diminui ao longe (evita cintilar)
      float fade = 1.0 / (1.0 + dist * 0.012);
      vec3 N = normalize(vec3(wav.x * 0.35 * fade, 1.0, wav.y * 0.35 * fade));
      float cosT = clamp(dot(V, N), 0.0, 1.0);
      float fres = 0.02 + 0.98 * pow(1.0 - cosT, 5.0);
      vec4 uv = vUvR;
      uv.xy += wav * 0.045 * fade * uv.w;
      vec3 refl = texture2DProj(tDiffuse, uv).rgb;
      vec3 water = mix(uShallow, uDeep, smoothstep(0.2, 0.9, cosT)) * 0.55;
      vec3 col = mix(water, refl, clamp(fres * 0.85 + 0.12, 0.0, 1.0));
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`,
};

export class PlanarWater {
  readonly mesh: Reflector;
  private update: (r: THREE.WebGLRenderer, s: THREE.Scene, c: THREE.Camera) => void;
  private boxes: THREE.Box3[];
  private frustum = new THREE.Frustum();
  private m4 = new THREE.Matrix4();
  private t = 0;

  static wanted(map: MapData) { return seaRects(map).length > 0; }

  constructor(scene: THREE.Scene, map: MapData, w: number, h: number) {
    const rects = seaRects(map);
    // geometria no plano XY (normal +Z), girada para o plano do mar: é o que o Reflector espera
    const parts = rects.map(([x0, z0, x1, z1]) => {
      const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, 1, 1);
      g.translate((x0 + x1) / 2, -(z0 + z1) / 2, 0);
      return g;
    });
    const geo = mergeAll(parts);
    parts.forEach((g) => g.dispose());
    this.mesh = new Reflector(geo, {
      textureWidth: Math.max(64, Math.round(w / 2)), textureHeight: Math.max(64, Math.round(h / 2)),
      clipBias: 0.01, multisample: 0, shader: WATER_SHADER,
    });
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.y = SEA_Y;
    this.mesh.renderOrder = -1;
    const mat = this.mesh.material as THREE.ShaderMaterial;
    mat.fog = true;
    Object.assign(mat.uniforms, THREE.UniformsUtils.clone(THREE.UniformsLib.fog));
    mat.uniforms.uNoise.value = noiseTexture2D();
    mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -4;
    mat.onBeforeCompile = (sh) => injectAtmosFog(sh);
    mat.customProgramCacheKey = () => 'water-atm';
    // atualização manual, uma vez por quadro (o onBeforeRender também dispararia no passe de normais do GTAO)
    this.update = this.mesh.onBeforeRender as unknown as typeof this.update;
    this.mesh.onBeforeRender = () => {};
    this.boxes = rects.map(([x0, z0, x1, z1]) => new THREE.Box3(new THREE.Vector3(x0, SEA_Y - 0.1, z0), new THREE.Vector3(x1, SEA_Y + 0.1, z1)));
    scene.add(this.mesh);
  }

  /** Antes de desenhar a cena: refaz o reflexo se algum trecho do mar estiver à vista. */
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, dt: number) {
    this.t += dt;
    (this.mesh.material as THREE.ShaderMaterial).uniforms.uTime.value = this.t;
    this.m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.m4);
    const seen = this.boxes.some((b) => this.frustum.intersectsBox(b));
    this.mesh.visible = seen;
    if (seen) this.update(renderer, scene, camera);
  }

  setSize(w: number, h: number) { this.mesh.getRenderTarget().setSize(Math.max(64, Math.round(w / 2)), Math.max(64, Math.round(h / 2))); }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.dispose();
    this.mesh.geometry.dispose();
  }
}

function mergeAll(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  for (const g of gs) {
    const base = pos.length / 3;
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) pos.push(p.getX(i), p.getY(i), p.getZ(i));
    const ix = g.index!;
    for (let i = 0; i < ix.count; i++) idx.push(base + ix.getX(i));
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setIndex(idx);
  return out;
}
