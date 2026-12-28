import * as THREE from 'three';
import type { MapData } from '../../shared/map';
import type { GfxCore } from '../settings';
import { setAtmosOn } from './atmosphere';
import { aimSun, applyLook, setSurfaceDetail } from './look';
import { bakeMapAO } from './mapAO';
import { buildMapMesh } from './mapMesh';
import { PlanarWater } from './water';
import { applyGradeMode, setGrade } from './grade';
import { PostFX, type PostOpts } from './postfx';
import { SunShadows } from './shadows';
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
export function applyWorldGraphics(renderer: THREE.WebGLRenderer, scene: THREE.Scene, sun: THREE.DirectionalLight, g: GfxCore, shadows?: SunShadows) {
  // sombras (dinâmica perto + estática longe)
  const on = g.gShadows !== 'off';
  const type = g.gShadows === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  const sm = renderer.shadowMap;
  const recompile = sm.enabled !== on || (on && sm.type !== type);
  sm.enabled = on; sm.type = type;
  sun.castShadow = on;
  shadows?.configure(g.gShadows, g.gStaticShadow);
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

/**
 * Cena do mapa pronta para desenhar: montagem, opções gráficas, sombra em dois níveis, céu atmosférico
 * e pós-processamento opcional. Usada pela partida e pelo teste de desempenho.
 */
export class WorldView {
  readonly w: WorldScene;
  readonly shadows: SunShadows;
  private post: PostFX | null = null;
  private water: PlanarWater | null = null;
  private last = performance.now();
  private atmos: boolean;
  private grade: boolean;
  /** chamado quando o reflexo do céu é refeito (a arma em primeira pessoa usa o mesmo) */
  onEnv: (env: THREE.Texture | null) => void = () => {};

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, private camera: THREE.PerspectiveCamera,
    private map: MapData, private lite: boolean, private msaa: boolean, g: GfxCore) {
    this.atmos = g.gAtmos && !!map.theme.look;
    setAtmosOn(this.atmos); // antes do PMREM: o reflexo do céu já sai com o céu certo
    setGrade(map.id); // antes de qualquer shader compilar
    this.w = buildWorldScene(renderer, scene, map, lite);
    this.grade = g.gGrade;
    applyGradeMode(renderer, this.grade);
    this.shadows = new SunShadows(renderer, scene, this.w.sun, map, this.w.mapMesh);
  }

  get env() { return this.w.env; }
  get postActive() { return !!this.post; }

  /** Aplica as opções; devolve true se mudou algo que troca variantes de shader (o chamador pré-compila). */
  apply(g: GfxCore): boolean {
    applyWorldGraphics(this.renderer, this.scene, this.w.sun, g, this.shadows);
    let recompile = false;
    const atm = g.gAtmos && !!this.map.theme.look;
    if (atm !== this.atmos) {
      this.atmos = atm;
      setAtmosOn(atm);
      rebuildEnv(this.renderer, this.scene, this.map, this.lite, this.w);
      this.onEnv(this.w.env);
    }
    // applyLook (montagem/reflexo do céu) volta para ACES puro: a gradação é reaplicada sempre
    this.grade = g.gGrade;
    if (applyGradeMode(this.renderer, this.grade)) recompile = true;
    const wantWater = g.gReflect && PlanarWater.wanted(this.map);
    if (wantWater && !this.water) {
      const sz = this.renderer.getDrawingBufferSize(new THREE.Vector2());
      this.water = new PlanarWater(this.scene, this.map, sz.x, sz.y);
      recompile = true;
    } else if (!wantWater && this.water) {
      this.water.dispose();
      this.water = null;
    }
    const po: PostOpts = { ao: g.gSSAO, aa: g.gPostAA };
    const wantPost = po.ao || po.aa !== 'off';
    if (this.post && (!wantPost || !this.post.same(po))) { this.post.dispose(); this.post = null; }
    if (wantPost && !this.post) {
      this.post = new PostFX(this.renderer, this.scene, this.camera, this.msaa, po);
      recompile = true;
    }
    if (recompile) this.compile();
    return recompile;
  }

  /** Antes de desenhar: caixa da sombra de perto acompanha a câmera. */
  update() { this.shadows.update(this.camera); }

  /** Variantes de shader para desenho fora da tela (sem tone mapping, espaço linear): o reflexo usa estas. */
  private compileOffscreen(rt: THREE.WebGLRenderTarget) {
    const r = this.renderer, prev = r.getRenderTarget();
    r.setRenderTarget(rt);
    r.compile(this.scene, this.camera);
    r.setRenderTarget(prev);
  }

  /** Desenha a cena e, por cima, a arma em primeira pessoa (sem pós). */
  draw(vm?: { scene: THREE.Scene; camera: THREE.Camera } | null) {
    const r = this.renderer;
    const now = performance.now(), dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (this.water) { this.camera.updateMatrixWorld(); this.water.render(r, this.scene, this.camera, dt); }
    if (this.post) this.post.render(vm);
    else {
      r.clear(); r.render(this.scene, this.camera);
      if (vm) { r.clearDepth(); r.render(vm.scene, vm.camera); }
    }
  }

  setSize(w: number, h: number, dpr: number) { this.post?.setSize(w, h, dpr); this.water?.setSize(w * dpr, h * dpr); }

  /** Pré-compila nos dois caminhos (tela e alvo do pós). */
  compile() {
    this.renderer.compile(this.scene, this.camera);
    this.post?.compile(this.scene, this.camera);
    if (this.water) this.compileOffscreen(this.water.mesh.getRenderTarget());
  }

  /** Pré-compila outra cena (arma em primeira pessoa) no caminho em uso: tela ou alvo do pós. */
  compileOverlay(scene: THREE.Scene, camera: THREE.Camera) {
    if (this.post) this.post.compile(scene, camera);
    else this.renderer.compile(scene, camera);
  }

  /** Depois de perda de contexto: o que estava desenhado na GPU precisa ser refeito. */
  restore() {
    rebuildEnv(this.renderer, this.scene, this.map, this.lite, this.w);
    applyGradeMode(this.renderer, this.grade);
    this.onEnv(this.w.env);
    this.shadows.bake();
  }

  /** `full` = também libera geometrias e materiais da cena (não depois de perda de contexto). */
  dispose(full: boolean) {
    this.w.ao.cancel();
    if (full) {
      this.post?.dispose();
      this.water?.dispose();
      this.shadows.dispose();
      disposeTree(this.scene);
      this.w.env?.dispose();
    } else this.shadows.forget();
    this.post = null;
    this.water = null;
  }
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
