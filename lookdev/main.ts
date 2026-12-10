// Prévia de visual (lookdev): compara o visual atual com o estilizado, lado a lado, usando o código real do jogo.
// Gerada com `npm run lookdev` num único HTML (dist-lookdev/) para ser aberta em qualquer navegador.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { MapData, MapLook } from '../src/shared/map';
import { buildMap } from '../src/shared/maps';
import { aimSun, applyLook, sunDir } from '../src/client/render/look';
import { buildDynamicMeshes, buildMapMesh } from '../src/client/render/mapMesh';
import { buildCharacter, poseCharacter, setCharacterWeapon } from '../src/client/render/models';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const view = $('view');
const canvas = $<HTMLCanvasElement>('cv');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setScissorTest(true);

const map: MapData = buildMap('sahel');
const DEF: MapLook = { ...map.theme.look! };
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
    if ((o as THREE.Mesh).isMesh && !o.userData.noShadow && (m instanceof THREE.MeshLambertMaterial || m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshPhongMaterial)) { o.castShadow = true; o.receiveShadow = true; }
  });
}

/** Dois jogadores no bombsite A e um no meio, para julgar a leitura do inimigo contra o cenário. */
function addPlayers(scene: THREE.Scene) {
  const put = (team: 'T' | 'CT', w: 'ak47' | 'm4a1' | 'awp', x: number, z: number, yaw: number) => {
    const c = buildCharacter(team);
    setCharacterWeapon(c, w);
    poseCharacter(c, 'aim');
    c.root.position.set(x, 0, z);
    c.root.rotation.y = yaw;
    shadows(c.root);
    scene.add(c.root);
  };
  put('CT', 'm4a1', 31, -29, 0.4);
  put('T', 'ak47', 27.5, -24.5, 2.7);
  put('CT', 'awp', 1.5, -6, 3.0);
  put('T', 'ak47', -1, 30, 0.2);
}

// ---------------------------------------------------------------- cena "antes" (visual atual do jogo)
const before = new THREE.Scene();
{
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
  before.add(old, buildDynamicMeshes(map).group);
  addPlayers(before);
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
  shadows(g);
  tris = 0; calls = 0;
  g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { calls++; tris += (m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3; } });
  after.add(g, buildDynamicMeshes(map).group);
  addPlayers(after);
  applyFog();
  $('stats').textContent = `Mapa: ${Math.round(tris / 1000)} mil triângulos em ${calls} chamadas de desenho (antes: ${oldTris} mil em 1)`;
}
let oldTris = 0;
before.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.geometry.getAttribute('position')) oldTris += m.geometry.getAttribute('position').count / 3; });
oldTris = Math.round(oldTris / 1000);

// ---------------------------------------------------------------- câmeras
const SHOTS: Record<string, [number[], number[]]> = {
  a: [[19.5, 1.7, -17], [31, 1.2, -29]],
  meio: [[0, 1.7, 22], [0, 2, -8]],
  long: [[40, 1.7, 40], [40, 2.2, 4]],
  b: [[-21, 1.7, -17], [-33, 1.4, -30]],
  tr: [[-6, 1.7, 52], [12, 2.5, 44]],
  alto: [[64, 58, 52], [0, 0, -4]],
};
function shot(k: string) {
  const [p, t] = SHOTS[k];
  camera.position.fromArray(p);
  controls.target.fromArray(t);
  controls.update();
  document.querySelectorAll<HTMLButtonElement>('[data-shot]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.shot === k)));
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
$('reset').onclick = () => {
  const def = DEF;
  Object.assign(look, def);
  ($('elev') as HTMLInputElement).value = String(def.sunElev);
  ($('az') as HTMLInputElement).value = String(def.sunAz);
  ($('exp') as HTMLInputElement).value = String(def.exposure);
  ($('fog') as HTMLInputElement).value = '260';
  applyFog(); syncSun();
};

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

buildAfter();
syncSun();
resize();
shot('a');
setMode('split');
$('loading').hidden = true;
frame();
