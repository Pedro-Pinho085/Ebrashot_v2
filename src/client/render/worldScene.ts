import * as THREE from 'three';
import type { MapData } from '../../shared/map';
import type { GfxCore } from '../settings';
import { aimSun, applyLook, setSurfaceDetail } from './look';
import { bakeMapAO } from './mapAO';
import { buildMapMesh } from './mapMesh';
import { textures } from './textures';

/**
 * Montagem da cena do mapa (céu, luzes, sombras, malha, AO) e aplicação das opções gráficas.
 * Usado pela partida e pelo teste de desempenho, para os dois medirem exatamente a mesma coisa.
 */

export interface WorldScene {
  sun: THREE.DirectionalLight;
  env: THREE.Texture | null;
  mapMesh: THREE.Group;
  /** AO do mapa (worker): resolve com o tempo de cálculo em ms */
  ao: { done: Promise<number>; cancel: () => void };
}

export function buildWorldScene(renderer: THREE.WebGLRenderer, scene: THREE.Scene, map: MapData, lite: boolean): WorldScene {
  const th = map.theme;
  scene.fog = new THREE.Fog(th.fog, 80, 260);
  let sun: THREE.DirectionalLight;
  let env: THREE.Texture | null = null;
  if (th.look) {
    // visual estilizado (por mapa): tone mapping, sol quente baixo, preenchimento frio, reflexo do céu
    const rig = applyLook(renderer, scene, th, lite);
    sun = rig.sun;
    env = rig.env;
    aimSun(sun, th.look, new THREE.Vector3(0, 0, 0));
  } else {
    scene.add(new THREE.HemisphereLight(th.hemiSky, th.hemiGround, th.hemiIntensity));
    sun = new THREE.DirectionalLight(th.sun, th.sunIntensity);
    sun.position.set(60, 120, 37.5);
  }
  // sombra cobre o mapa inteiro (bounds ±48 x ±58) com folga
  const sc = sun.shadow.camera;
  sc.left = -82; sc.right = 82; sc.top = 82; sc.bottom = -82; sc.near = 20; sc.far = 320;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  if (!th.look) sun.shadow.intensity = 0.72;
  scene.add(sun, sun.target);
  const mapMesh = buildMapMesh(map, { lite });
  mapMesh.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if ((o as THREE.Mesh).isMesh && !o.userData.noShadow && (m instanceof THREE.MeshLambertMaterial || m instanceof THREE.MeshStandardMaterial)) { o.castShadow = !o.userData.noCast; o.receiveShadow = true; }
  });
  scene.add(mapMesh);
  const ao = bakeMapAO(mapMesh, map);
  return { sun, env, mapMesh, ao };
}

/** Recria o reflexo do céu (PMREM) depois de uma perda de contexto da GPU. */
export function rebuildEnv(renderer: THREE.WebGLRenderer, scene: THREE.Scene, map: MapData, lite: boolean, w: WorldScene) {
  if (!map.theme.look) return;
  const old = w.env;
  const rig = applyLook(renderer, scene, map.theme, lite, { sun: w.sun, fill: scene.children.find((c) => c instanceof THREE.HemisphereLight) as THREE.HemisphereLight | undefined });
  w.env = rig.env;
  old?.dispose();
}

/** Opções que mudam durante a partida: sombras, névoa, filtragem e superfícies. */
export function applyWorldGraphics(renderer: THREE.WebGLRenderer, scene: THREE.Scene, sun: THREE.DirectionalLight, g: GfxCore) {
  // sombras
  const on = g.gShadows !== 'off';
  const type = g.gShadows === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  const sm = renderer.shadowMap;
  const recompile = sm.enabled !== on || (on && sm.type !== type);
  sm.enabled = on; sm.type = type;
  sun.castShadow = on;
  const q = g.gShadows;
  if (q !== 'off') {
    const size = { low: 1024, medium: 2048, high: 4096 }[q];
    if (sun.shadow.mapSize.x !== size) {
      sun.shadow.mapSize.set(size, size);
      sun.shadow.map?.dispose();
      (sun.shadow as { map: THREE.WebGLRenderTarget | null }).map = null;
    }
  }
  if (recompile) {
    scene.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (m) (Array.isArray(m) ? m : [m]).forEach((x) => { x.needsUpdate = true; });
    });
  }
  // distância de visão (neblina)
  const fog = scene.fog as THREE.Fog;
  const [near, far] = { low: [55, 190], medium: [80, 260], high: [140, 420] }[g.gViewDist];
  fog.near = near; fog.far = far;
  // filtragem de textura
  const maxA = renderer.capabilities.getMaxAnisotropy();
  for (const t of Object.values(textures())) {
    const a = Math.max(1, Math.min(maxA, g.gAniso));
    if (t.anisotropy !== a) { t.anisotropy = a; t.needsUpdate = true; }
  }
  // superfícies do mapa (uniforms: sem recompilar)
  setSurfaceDetail(g.gDetail, g.gAO);
}

/** Libera geometrias, materiais e texturas de uma árvore de objetos. `keep` = materiais compartilhados que continuam em uso. */
export function disposeTree(root: THREE.Object3D, keep?: Set<THREE.Material>) {
  const mats = new Set<THREE.Material>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    const mm = m.material as THREE.Material | THREE.Material[] | undefined;
    if (mm) (Array.isArray(mm) ? mm : [mm]).forEach((x) => mats.add(x));
  });
  for (const m of mats) {
    if (keep?.has(m)) continue;
    for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
    m.dispose();
  }
}
