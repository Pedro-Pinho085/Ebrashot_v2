import * as THREE from 'three';
import type { Team } from '../shared/constants';
import { type MapId, MAP_LIST, buildMap, ensureNav } from '../shared/maps';
import { Nav } from '../shared/nav';
import { World } from '../shared/world';
import { gpuInfo } from './gpuTier';
import { buildCharacter, poseCharacter, setCharacterWeapon } from './render/models';
import { PerfMonitor } from './render/perf';
import { ViewModel } from './render/viewmodel';
import { WorldView, disposeTree } from './render/worldScene';
import { Effects } from './render/effects';
import { GFX_PRESETS, type GfxCore, isTouchDevice, smokeSteps } from './settings';

/**
 * Teste de desempenho reproduzível: percurso fixo de câmera (spawn T → bomb A → bomb B → spawn CT,
 * pelo grafo de navegação) com 10 personagens e a arma em primeira pessoa, por mapa e predefinição.
 * Resolução fixa (sem resolução dinâmica) para os números serem comparáveis.
 * "antes" = a mesma predefinição sem os efeitos da fase atual (BEFORE_KEYS), para medir o custo da fase.
 */

type PresetId = keyof typeof GFX_PRESETS;
export interface BenchOptions { maps: MapId[]; presets: PresetId[]; seconds: number; compare: boolean }
export interface BenchRow {
  map: MapId; preset: PresetId; variant: 'atual' | 'antes'; w: number; h: number; dpr: number;
  fps: number; avgMs: number; p50: number; p95: number; p99: number; worst: number; cpuMs: number;
  gpuMs: number | null; gpuP95: number | null; calls: number; tris: number; programs: number; heapMB: number | null; frames: number;
}

const WARMUP = 2.5;

/** Efeitos desligados na variante "antes": os da fase 3 (partículas na GPU, fumaça volumétrica, reflexo). */
export const BEFORE_KEYS: Partial<GfxCore> = { gGpuParticles: false, gVolSmoke: false, gReflect: false };

function cameraPath(mapId: MapId): THREE.CatmullRomCurve3 {
  const map = buildMap(mapId);
  ensureNav(map);
  const nav = new Nav(map.nav, new World(map));
  const stops = [map.spawns.T[0], map.siteCenters.A, map.siteCenters.B, map.spawns.CT[0]];
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < stops.length - 1; i++) {
    const a = nav.nearest(stops[i], false), b = nav.nearest(stops[i + 1], false);
    const p = a >= 0 && b >= 0 ? nav.path(a, b) : [];
    const list = p.length ? p.map((k) => map.nav.nodes[k]) : [stops[i], stops[i + 1]];
    for (const n of list) {
      const v = new THREE.Vector3(n.x, n.y + 1.62, n.z);
      if (!pts.length || pts[pts.length - 1].distanceToSquared(v) > 0.25) pts.push(v);
    }
  }
  if (pts.length < 2) pts.push(new THREE.Vector3(0, 1.62, 0), new THREE.Vector3(1, 1.62, 1));
  return new THREE.CatmullRomCurve3(pts, false, 'centripetal');
}

const pct = (a: number[], q: number) => (a.length ? a[Math.min(a.length - 1, Math.floor(a.length * q))] : 0);

/** Roda o teste dentro de `host` (tela cheia). Esc cancela. */
export async function runBench(host: HTMLElement, opt: BenchOptions, onProgress: (msg: string) => void): Promise<BenchRow[]> {
  const rows: BenchRow[] = [];
  let cancelled = false;
  const onKey = (e: KeyboardEvent) => { if (e.code === 'Escape') cancelled = true; };
  window.addEventListener('keydown', onKey);
  const touch = isTouchDevice();
  try {
    for (const mapId of opt.maps) {
      const curve = cameraPath(mapId);
      for (const preset of opt.presets) {
        for (const variant of (opt.compare ? ['antes', 'atual'] : ['atual']) as ('antes' | 'atual')[]) {
          if (cancelled) return rows;
          const g: GfxCore = { ...GFX_PRESETS[preset] };
          if (variant === 'antes') Object.assign(g, BEFORE_KEYS);
          onProgress(`${MAP_LIST.find((m) => m.id === mapId)?.name ?? mapId} · ${preset} · ${variant} (Esc cancela)`);
          rows.push(await segment(host, mapId, curve, g, preset, variant, opt.seconds, touch, () => cancelled));
        }
      }
    }
  } finally {
    window.removeEventListener('keydown', onKey);
  }
  return rows;
}

async function segment(host: HTMLElement, mapId: MapId, curve: THREE.CatmullRomCurve3, g: GfxCore, preset: PresetId,
  variant: 'atual' | 'antes', seconds: number, touch: boolean, cancelled: () => boolean): Promise<BenchRow> {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:80;background:#000';
  host.appendChild(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: g.gMsaa, powerPreference: 'high-performance', stencil: false });
  const dpr = Math.max(0.5, Math.min(touch ? 2 : 2.5, (window.devicePixelRatio || 1) * g.gScale));
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.autoClear = false;
  const scene = new THREE.Scene();
  const map = buildMap(mapId);
  const lite = g.gEffects === 'low';
  const camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.1, 520);
  camera.rotation.order = 'YXZ';
  const view = new WorldView(renderer, scene, camera, map, lite, g.gMsaa, g);
  const w = view.w;
  await w.ao.done.catch(() => 0); // mede com a AO já aplicada
  view.apply(g);
  // 10 personagens nos spawns, com arma e pose de mira
  const chars: THREE.Object3D[] = [];
  (['T', 'CT'] as Team[]).forEach((t) => map.spawns[t].slice(0, 5).forEach((p, i) => {
    const c = buildCharacter(t);
    setCharacterWeapon(c, t === 'T' ? 'ak47' : 'm4a1');
    poseCharacter(c, 'aim');
    c.root.position.set(p.x, p.y, p.z);
    c.root.rotation.y = map.spawnYaw[t] + i * 0.3;
    c.root.traverse((o) => { o.castShadow = g.gShadows !== 'off'; });
    scene.add(c.root);
    chars.push(c.root);
  }));
  const vm = new ViewModel();
  vm.setLook(map.theme.look, w.env);
  vm.setWeapon('ak47');
  vm.camera.aspect = camera.aspect; vm.camera.fov = 60; vm.camera.updateProjectionMatrix();
  // efeitos da fase 3 em cena: 3 fumaças no percurso, impactos à frente da câmera e uma explosão a cada 2 s
  const fx = new Effects(scene, ({ low: 0, medium: 1, high: 2 } as const)[g.gEffects], touch, g.gDynLights, map);
  fx.setGpuParticles(g.gGpuParticles);
  fx.setVolumetricSmoke(g.gVolSmoke, smokeSteps(g.gEffects, touch));
  const smokePts = [0.3, 0.55, 0.8].map((k) => curve.getPointAt(k));
  const undo = fx.warm();
  view.compile();
  undo();
  const perf = new PerfMonitor(renderer);
  const frames: number[] = [];
  const cpu: number[] = [];
  let calls = 0, tris = 0;
  const p = new THREE.Vector3(), ahead = new THREE.Vector3();
  await new Promise<void>((resolve) => {
    let t = 0, last = performance.now();
    const step = (now: number) => {
      const dt = now - last; last = now;
      t += dt / 1000;
      if (cancelled() || t > WARMUP + seconds) return resolve();
      requestAnimationFrame(step);
      perf.begin(dt);
      const c0 = performance.now();
      // posição ao longo do percurso (vai e volta) + varredura lateral de ±35° para cobrir mais ângulos
      const u = ((t / seconds) % 2 + 2) % 2;
      const k = u > 1 ? 2 - u : u;
      const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
      curve.getPointAt(clamp01(k), p);
      curve.getPointAt(clamp01(k + (u > 1 ? -0.01 : 0.01)), ahead);
      if (ahead.distanceToSquared(p) < 1e-6) curve.getPointAt(clamp01(k + (u > 1 ? 0.01 : -0.01)), ahead).sub(p).negate().add(p);
      camera.position.copy(p);
      const yaw = Math.atan2(-(ahead.x - p.x), -(ahead.z - p.z)) + Math.sin(t * 1.4) * 0.6;
      camera.rotation.set(-0.04 + Math.sin(t * 0.9) * 0.05, yaw, 0);
      camera.updateMatrixWorld();
      fx.syncSmokes(smokePts.map((q, i) => ({ id: i + 1, x: q.x, y: q.y - 1.6, z: q.z, age: 1 + (t % 15), life: 18 })));
      if (Math.floor(t * 4) !== Math.floor((t - dt / 1000) * 4)) {
        camera.getWorldDirection(ahead);
        const hit = p.clone().addScaledVector(ahead, 6);
        fx.impact({ x: hit.x, y: hit.y, z: hit.z }, { x: -ahead.x, y: 0.3, z: -ahead.z }, 'concrete');
      }
      if (Math.floor(t / 2) !== Math.floor((t - dt / 1000) / 2)) {
        camera.getWorldDirection(ahead);
        fx.explosion({ x: p.x + ahead.x * 12, y: p.y - 1.6, z: p.z + ahead.z * 12 }, false);
      }
      fx.update(dt / 1000, camera.position);
      view.update();
      perf.gpuBegin();
      view.draw(vm);
      perf.gpuEnd();
      perf.end();
      if (t > WARMUP) {
        frames.push(dt); cpu.push(performance.now() - c0);
        calls = renderer.info.render.calls; tris = renderer.info.render.triangles;
        if (frames.length === 1) perf.gpuSamples = [];
      }
    };
    requestAnimationFrame(step);
  });
  const sorted = frames.slice().sort((a, b) => a - b);
  const sum = frames.reduce((s, v) => s + v, 0);
  const gs = perf.gpuSamples.slice().sort((a, b) => a - b);
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const heap = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
  const row: BenchRow = {
    map: mapId, preset, variant, w: size.x, h: size.y, dpr: +dpr.toFixed(2),
    fps: frames.length ? +(1000 / (sum / frames.length)).toFixed(1) : 0,
    avgMs: frames.length ? +(sum / frames.length).toFixed(2) : 0,
    p50: +pct(sorted, 0.5).toFixed(2), p95: +pct(sorted, 0.95).toFixed(2), p99: +pct(sorted, 0.99).toFixed(2),
    worst: +(sorted[sorted.length - 1] ?? 0).toFixed(2),
    cpuMs: cpu.length ? +(cpu.reduce((s, v) => s + v, 0) / cpu.length).toFixed(2) : 0,
    gpuMs: gs.length ? +(gs.reduce((s, v) => s + v, 0) / gs.length).toFixed(2) : null,
    gpuP95: gs.length ? +pct(gs, 0.95).toFixed(2) : null,
    calls, tris, programs: renderer.info.programs?.length ?? 0,
    heapMB: heap ? +(heap.usedJSHeapSize / 1048576).toFixed(0) : null, frames: frames.length,
  };
  // limpeza completa: cada etapa cria e destrói o próprio contexto
  perf.dispose();
  fx.dispose();
  view.dispose(true);
  disposeTree(vm.scene);
  renderer.dispose();
  renderer.forceContextLoss();
  canvas.remove();
  return row;
}

export function benchCsv(rows: BenchRow[]): string {
  const cols = Object.keys(rows[0] ?? { map: 0 }) as (keyof BenchRow)[];
  return [cols.join(','), ...rows.map((r) => cols.map((c) => r[c] ?? '').join(','))].join('\n');
}

export function benchReport(rows: BenchRow[]) {
  return { date: new Date().toISOString(), gpu: gpuInfo().renderer, ua: navigator.userAgent, screen: `${screen.width}x${screen.height}@${devicePixelRatio}`, rows };
}
