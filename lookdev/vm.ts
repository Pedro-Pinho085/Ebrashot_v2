/**
 * Viewmodel isolado (como o jogador vê a arma na mão), para conferir encaixe das mãos e enquadramento.
 * Uso (vite dev): /lookdev/vm.html?w=ak47&map=sahel[&old=1 para o modelo antigo]
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const q = new URLSearchParams(location.search);
if (q.get('old')) (globalThis as { __noHD?: boolean }).__noHD = true;
const { ViewModel } = await import('../src/client/render/viewmodel');
const { WEAPONS } = await import('../src/shared/weapons');
const maps = await import('../src/shared/maps');
const id = (q.get('w') ?? 'ak47') as keyof typeof WEAPONS;
const W = innerWidth, H = innerHeight;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Number(q.get('dpr') ?? 1));
renderer.setSize(W, H);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.autoClear = false;
document.body.appendChild(renderer.domElement);
document.getElementById('lbl')!.textContent = (WEAPONS[id]?.name ?? id) + (q.get('old') ? ' — antes' : ' — depois');
const pm = new THREE.PMREMGenerator(renderer);
const env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
const look = maps.buildMap((q.get('map') ?? 'sahel') as never).theme.look;
const vm = new ViewModel();
vm.setLook(look, env);
const st = { weapon: id, scope: 0, reloadT: 0, deployT: 0, onGround: true, vel: { x: 0, y: 0, z: 0 } } as never;
for (let i = 0; i < 90; i++) vm.update(1 / 60, st, { dx: 0, dy: 0 }, { plantP: 0, crouch: 0, aspect: W / H, visible: true });
renderer.setClearColor(0x6d7a86);
renderer.clear();
renderer.render(vm.scene, vm.camera);
(window as unknown as { __done: boolean }).__done = true;
