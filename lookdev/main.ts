// Prévia de visual (lookdev): compara o visual atual com o estilizado, lado a lado, usando o código real do jogo.
// Gerada com `npm run lookdev` num único HTML (dist-lookdev/) para ser aberta em qualquer navegador.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { MapData, MapLook } from '../src/shared/map';
import { buildMap } from '../src/shared/maps';
import { aimSun, applyLook, setSurfaceDetail, sunDir } from '../src/client/render/look';
import { bakeMapAO } from '../src/client/render/mapAO';
import { buildDynamicMeshes, buildMapMesh } from '../src/client/render/mapMesh';
import { CLASSIC_VC_MAT, CLASSIC_WEAPON_MAT, VC_MAT, WEAPON_MAT, buildCharacter, buildWeaponCached, poseCharacter, setCharacterWeapon } from '../src/client/render/models';
import type { WeaponId } from '../src/shared/weapons';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const view = $('view');
const canvas = $<HTMLCanvasElement>('cv');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setScissorTest(true);

const MAPS = ['sahel', 'porto', 'vila', 'usina', 'gelo', 'templo'] as const;
type MapId = (typeof MAPS)[number];
let map: MapData = buildMap('sahel');
let DEF: MapLook = { ...map.theme.look! };
const look: MapLook = { ...DEF };
const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 520);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.495;

function shadowCam(sun: THREE.DirectionalLight) {
  const sc = sun.shadow.camera;
  sc.left = -82; sc.right = 82; sc.top = 82; sc.bottom = -82; sc.near = 20; sc.far = 320;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  sun.castShadow = true;
}

function shadows(g: THREE.Object3D) {
  g.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if ((o as THREE.Mesh).isMesh && !o.userData.noShadow && (m instanceof THREE.MeshLambertMaterial || m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshPhongMaterial)) { o.castShadow = !o.userData.noCast; o.receiveShadow = true; }
  });
}

/** Ponto livre (fora de blocos) mais perto de (x, z), procurando em espiral. */
function free(x: number, z: number, pad = 0.6) {
  const b = map.bounds;
  const ok = (px: number, pz: number) => px > b.x0 + 1 && px < b.x1 - 1 && pz > b.z0 + 1 && pz < b.z1 - 1 &&
    !map.boxes.some((k) => k.min.y < 2 && px > k.min.x - pad && px < k.max.x + pad && pz > k.min.z - pad && pz < k.max.z + pad);
  for (let r = 0; r < 14; r += 0.5) for (let a = 0; a < 16; a++) {
    const px = x + Math.cos((a / 16) * Math.PI * 2) * r, pz = z + Math.sin((a / 16) * Math.PI * 2) * r;
    if (ok(px, pz)) return { x: px, z: pz };
  }
  return { x, z };
}

interface Spots { a: { x: number; z: number }; a2: { x: number; z: number }; mid: { x: number; z: number }; b: { x: number; z: number }; rack: { x: number; z: number } }
let spots: Spots;
function computeSpots() {
  const A = map.siteCenters.A, Bc = map.siteCenters.B;
  const a = free(A.x, A.z), a2 = free(A.x - 2.5, A.z + 2.5), b = free(Bc.x, Bc.z), mid = free(0, 0);
  spots = { a, a2, mid, b, rack: free(A.x + 5, A.z - 4, 2.5) };
}

/** Jogadores nos bombsites e no meio, para julgar a leitura do inimigo contra o cenário. */
function addPlayers(scene: THREE.Scene, classic: boolean) {
  const put = (team: 'T' | 'CT' | 'H', w: WeaponId, p: { x: number; z: number }, yaw: number) => {
    const c = buildCharacter(team, classic);
    setCharacterWeapon(c, w);
    poseCharacter(c, 'aim');
    c.root.position.set(p.x, 0, p.z);
    c.root.rotation.y = yaw;
    shadows(c.root);
    scene.add(c.root);
  };
  const face = (from: { x: number; z: number }, to: { x: number; z: number }) => Math.atan2(from.x - to.x, from.z - to.z);
  put('CT', 'm4a1', spots.a, face(spots.a, spots.a2));
  put('T', 'ak47', spots.a2, face(spots.a2, spots.a));
  put('CT', 'awp', spots.b, face(spots.b, spots.mid));
  put('T', 'ak47', spots.mid, face(spots.mid, spots.b));
}

/** Vitrine de armas perto do bombsite A (só aparece na câmera "Armas"). */
const RACK: WeaponId[] = ['ak47', 'm4a1', 'awp', 'deagle', 'mp9', 'nova', 'knife'];
function buildRack(): THREE.Group {
  const g = new THREE.Group();
  RACK.forEach((id, i) => {
    const w = buildWeaponCached(id);
    w.root.position.set(0, 0.75 + i * 0.3, 0);
    w.root.rotation.y = Math.PI / 2;
    w.root.scale.setScalar(1.15);
    g.add(w.root);
  });
  g.position.set(spots.rack.x, 0, spots.rack.z);
  // a vitrine encara o sol: o lado das armas fica iluminado
  const s = sunDir(look);
  g.rotation.y = Math.atan2(s.x, s.z);
  shadows(g);
  return g;
}

/** Troca os materiais novos pelos antigos (lado "antes"). */
function toClassic(o: THREE.Object3D) {
  o.traverse((n) => {
    const m = n as THREE.Mesh;
    if (!m.isMesh) return;
    if (m.material === VC_MAT) m.material = CLASSIC_VC_MAT;
    else if (m.material === WEAPON_MAT) m.material = CLASSIC_WEAPON_MAT;
  });
}

let rackBefore: THREE.Group, rackAfter: THREE.Group;
let oldTris = 0;

// ---------------------------------------------------------------- cena "antes" (visual atual do jogo)
let before = new THREE.Scene();
function buildBefore() {
  before = new THREE.Scene();
  const th = map.theme;
  before.fog = new THREE.Fog(th.fog, 80, 260);
  before.add(new THREE.HemisphereLight(th.hemiSky, th.hemiGround, th.hemiIntensity));
  const sun = new THREE.DirectionalLight(th.sun, th.sunIntensity);
  sun.position.set(60, 120, 37.5);
  shadowCam(sun);
  sun.shadow.intensity = 0.72;
  before.add(sun, sun.target);
  const old = buildMapMesh({ ...map, theme: { ...th, look: undefined } });
  shadows(old);
  oldTris = 0;
  old.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.geometry.getAttribute('position')) oldTris += m.geometry.getAttribute('position').count / 3; });
  oldTris = Math.round(oldTris / 1000);
  before.add(old, buildDynamicMeshes(map).group);
  addPlayers(before, true);
  rackBefore = buildRack();
  before.add(rackBefore);
  toClassic(before);
}

// ---------------------------------------------------------------- cena "depois" (estilizado)
let after = new THREE.Scene();
let sunAfter: THREE.DirectionalLight;
let tris = 0, calls = 0;
let lite = false;
function buildAfter() {
  after = new THREE.Scene();
  map.theme.look = look;
  after.fog = new THREE.Fog(look.haze, 80, 260);
  const rig = applyLook(renderer, after, map.theme, lite);
  sunAfter = rig.sun;
  shadowCam(sunAfter);
  aimSun(sunAfter, look, new THREE.Vector3());
  const g = buildMapMesh(map, { lite });
  setSurfaceDetail(lite ? 'off' : 'full', true);
  void bakeMapAO(g, map).done.catch((e) => console.warn(e));
  shadows(g);
  tris = 0; calls = 0;
  g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { calls++; tris += (m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3; } });
  after.add(g, buildDynamicMeshes(map).group);
  addPlayers(after, false);
  rackAfter = buildRack();
  after.add(rackAfter);
  applyFog();
  rackBefore.visible = rackAfter.visible = curShot === 'armas';
  $('stats').textContent = `Mapa: ${Math.round(tris / 1000)} mil triângulos em ${calls} chamadas de desenho (antes: ${oldTris} mil em 1)`;
}

// ---------------------------------------------------------------- câmeras (calculadas por mapa)
let curShot = 'a';
function shotFor(k: string): [THREE.Vector3, THREE.Vector3] {
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const toward = (p: { x: number; z: number }, d: number, pad = 0.6) => {
    const len = Math.hypot(p.x, p.z) || 1;
    return free(p.x - (p.x / len) * d, p.z - (p.z / len) * d, pad);
  };
  const b = map.bounds;
  switch (k) {
    case 'a': { const c = toward(spots.a, 13, 2); return [V(c.x, 1.7, c.z), V(spots.a.x, 1.2, spots.a.z)]; }
    case 'b': { const c = toward(spots.b, 13, 2); return [V(c.x, 1.7, c.z), V(spots.b.x, 1.2, spots.b.z)]; }
    case 'meio': { const c = free(0, b.z1 * 0.4, 1.2); return [V(c.x, 1.7, c.z), V(spots.mid.x, 1.5, spots.mid.z)]; }
    case 'perto': {
      // de lado para a dupla, do lado do sol (rosto e equipamento iluminados)
      const m = { x: (spots.a.x + spots.a2.x) / 2, z: (spots.a.z + spots.a2.z) / 2 };
      let px = -(spots.a2.z - spots.a.z), pz = spots.a2.x - spots.a.x;
      const pl = Math.hypot(px, pz) || 1; px /= pl; pz /= pl;
      const s = sunDir(look);
      if (px * s.x + pz * s.z < 0) { px = -px; pz = -pz; }
      return [V(m.x + px * 3.4, 1.5, m.z + pz * 3.4), V(m.x, 1.1, m.z)];
    }
    case 'armas': {
      const s = sunDir(look), l = Math.hypot(s.x, s.z) || 1;
      return [V(spots.rack.x + (s.x / l) * 3.6 - (s.z / l) * 0.9, 1.6, spots.rack.z + (s.z / l) * 3.6 + (s.x / l) * 0.9), V(spots.rack.x, 1.5, spots.rack.z)];
    }
    default: return [V(b.x1 * 1.35, 58, b.z1 * 0.95), V(0, 0, -4)];
  }
}
function shot(k: string) {
  curShot = k;
  const [p, t] = shotFor(k);
  camera.position.copy(p);
  controls.target.copy(t);
  controls.update();
  if (rackBefore) rackBefore.visible = rackAfter.visible = k === 'armas';
  document.querySelectorAll<HTMLButtonElement>('[data-shot]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.shot === k)));
}

function disposeScene(sc: THREE.Scene) {
  sc.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.name.startsWith('map-')) m.geometry.dispose(); });
}

function loadMap(id: MapId) {
  disposeScene(before); disposeScene(after);
  map = buildMap(id);
  DEF = { ...(map.theme.look ?? DEF) };
  Object.assign(look, DEF);
  computeSpots();
  buildBefore();
  buildAfter();
  syncInputs();
  syncSun();
  shot(curShot);
  document.querySelectorAll<HTMLButtonElement>('[data-map]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.map === id)));
  $('mapname').textContent = (document.querySelector(`[data-map="${id}"]`) as HTMLElement).textContent!;
}

// ---------------------------------------------------------------- comparação
let mode: 'split' | 'before' | 'after' = 'split';
let split = 0.5;
const handle = $('handle');
function setMode(m: typeof mode) {
  mode = m;
  document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
  view.dataset.mode = m;
  placeHandle();
}
function placeHandle() { handle.style.left = `${split * 100}%`; }
let dragging = false;
handle.addEventListener('pointerdown', (e) => { dragging = true; handle.setPointerCapture(e.pointerId); e.stopPropagation(); });
handle.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const r = view.getBoundingClientRect();
  split = Math.min(0.95, Math.max(0.05, (e.clientX - r.left) / r.width));
  placeHandle();
});
handle.addEventListener('pointerup', () => { dragging = false; });

// ---------------------------------------------------------------- ajustes
function applyFog() {
  const far = Number(($('fog') as HTMLInputElement).value);
  for (const s of [after]) { const f = s.fog as THREE.Fog; f.near = far * 0.3; f.far = far; }
}
function syncSun() {
  look.sunElev = Number(($('elev') as HTMLInputElement).value);
  look.sunAz = Number(($('az') as HTMLInputElement).value);
  aimSun(sunAfter, look, new THREE.Vector3());
  after.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
    if (m?.uniforms?.sunD) m.uniforms.sunD.value.copy(sunDir(look));
  });
}
const bind = (id: string, fn: () => void) => $(id).addEventListener('input', fn);
bind('elev', syncSun);
bind('az', syncSun);
bind('exp', () => { look.exposure = Number(($('exp') as HTMLInputElement).value); });
bind('fog', applyFog);
$('lite').addEventListener('change', () => { lite = ($('lite') as HTMLInputElement).checked; buildAfter(); syncSun(); });
document.querySelectorAll<HTMLButtonElement>('[data-shot]').forEach((b) => { b.onclick = () => shot(b.dataset.shot!); });
document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) => { b.onclick = () => setMode(b.dataset.mode as typeof mode); });
function syncInputs() {
  ($('elev') as HTMLInputElement).value = String(look.sunElev);
  ($('az') as HTMLInputElement).value = String(look.sunAz);
  ($('exp') as HTMLInputElement).value = String(look.exposure);
  ($('fog') as HTMLInputElement).value = '260';
  for (const i of ['elev', 'az', 'exp', 'fog']) $(i).dispatchEvent(new Event('input'));
}
$('reset').onclick = () => { Object.assign(look, DEF); syncInputs(); applyFog(); syncSun(); };
document.querySelectorAll<HTMLButtonElement>('[data-map]').forEach((b) => {
  b.onclick = () => {
    $('loading').hidden = false;
    setTimeout(() => { loadMap(b.dataset.map as MapId); $('loading').hidden = true; }, 30);
  };
});

// ---------------------------------------------------------------- loop
function resize() {
  const w = view.clientWidth, h = view.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w / h < 1 ? 82 : 70;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(view);

let frames = 0, t0 = performance.now();
function frame() {
  requestAnimationFrame(frame);
  controls.update();
  const w = view.clientWidth, h = view.clientHeight;
  const sx = mode === 'split' ? Math.round(w * split) : mode === 'before' ? w : 0;
  if (sx > 0) {
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setViewport(0, 0, w, h);
    renderer.setScissor(0, 0, sx, h);
    renderer.render(before, camera);
  }
  if (sx < w) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = look.exposure;
    renderer.setViewport(0, 0, w, h);
    renderer.setScissor(sx, 0, w - sx, h);
    renderer.render(after, camera);
  }
  frames++;
  const now = performance.now();
  if (now - t0 > 1000) { $('fps').textContent = `${Math.round((frames * 1000) / (now - t0))} fps`; frames = 0; t0 = now; }
}

resize();
setMode('split');
loadMap('sahel');
$('loading').hidden = true;
frame();
