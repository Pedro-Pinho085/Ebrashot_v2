/**
 * Estúdio de armas: renderiza uma arma sozinha, com luz e câmera fixas, para comparar antes/depois.
 * Uso (vite dev): /lookdev/guns.html?w=deagle&view=side|34|top
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildWeapon } from '../src/client/render/models';
import { WEAPONS, type WeaponId } from '../src/shared/weapons';

const q = new URLSearchParams(location.search);
const id = (q.get('w') ?? 'deagle') as WeaponId;
const view = q.get('view') ?? 'side';
const W = innerWidth, H = innerHeight;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Number(q.get('dpr') ?? devicePixelRatio));
renderer.setSize(W, H);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
document.body.appendChild(renderer.domElement);
document.getElementById('lbl')!.textContent = WEAPONS[id]?.name ?? id;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1d2024);
const pm = new THREE.PMREMGenerator(renderer);
scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;
const key = new THREE.DirectionalLight(0xfff1e0, 2.6); key.position.set(1.2, 2.0, 1.6); scene.add(key);
const rim = new THREE.DirectionalLight(0xcfe0ff, 1.6); rim.position.set(-1.5, 0.8, -1.2); scene.add(rim);
scene.add(new THREE.HemisphereLight(0xdfe8f0, 0x2a2622, 0.7));

const wm = buildWeapon(id, q.get('skin') ?? '');
const root = wm.root;
scene.add(root);
// enquadra pela caixa da arma
const box = new THREE.Box3().setFromObject(root);
const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
const L = Math.max(s.x, s.y, s.z);
const cam = new THREE.PerspectiveCamera(22, W / H, 0.01, 50);
const d = L * 2.75;
if (view === 'side') cam.position.set(c.x + d, c.y + L * 0.02, c.z);          // lado direito (perfil)
else if (view === 'left') cam.position.set(c.x - d, c.y + L * 0.02, c.z);
else if (view === 'top') cam.position.set(c.x + d * 0.25, c.y + d, c.z + 0.001);
else cam.position.set(c.x + d * 0.72, c.y + d * 0.32, c.z + d * 0.62);    // 3/4 de trás (como o jogador vê)
cam.lookAt(c);
renderer.render(scene, cam);
(window as unknown as { __done: boolean }).__done = true;
