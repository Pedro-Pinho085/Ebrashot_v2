import * as THREE from 'three';
import type { MapData } from '../../shared/map';
import type { AORequest, AOResponse } from './aoWorker';
import AOWorker from './aoWorker?worker&inline';

/**
 * Oclusão ambiente do mapa calculada num Web Worker (sem travar o carregamento).
 * Até o resultado chegar, o atributo `bao` vale 1 (sem AO). O worker é encerrado ao terminar.
 */

/** Atributo `bao` (AO por vértice) com 1 em todos os vértices. */
export function addBlankAO(g: THREE.BufferGeometry) {
  const n = g.getAttribute('position').count;
  g.setAttribute('bao', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
}

let jobId = 0;

/** Calcula a AO das malhas do mapa jogável (map-*, sem o cenário distante nem as emissivas). */
export function bakeMapAO(group: THREE.Object3D, map: MapData): { done: Promise<number>; cancel: () => void } {
  if (typeof Worker === 'undefined') return { done: Promise.resolve(0), cancel: () => {} };
  const meshes: THREE.Mesh[] = [];
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && /^map-(?!far|emit)/.test(m.name) && m.geometry.getAttribute('bao') && !m.geometry.index) meshes.push(m);
  });
  let total = 0;
  for (const m of meshes) total += m.geometry.getAttribute('position').count;
  const pos = new Float32Array(total * 3);
  let off = 0;
  for (const m of meshes) {
    const a = m.geometry.getAttribute('position') as THREE.BufferAttribute;
    pos.set(a.array as Float32Array, off * 3);
    off += a.count;
  }
  const bl = map.boxes.filter((b) => b.vis && b.door === undefined && b.glass === undefined);
  const boxes = new Float32Array(bl.length * 6);
  bl.forEach((b, i) => boxes.set([b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z], i * 6));
  const worker = new AOWorker();
  const id = ++jobId;
  let cancelled = false;
  const done = new Promise<number>((resolve, reject) => {
    worker.onmessage = (e: MessageEvent<AOResponse>) => {
      worker.terminate();
      if (cancelled || e.data.id !== id) return resolve(0);
      const ao = e.data.ao;
      let o = 0;
      for (const m of meshes) {
        const attr = m.geometry.getAttribute('bao') as THREE.BufferAttribute;
        (attr.array as Float32Array).set(ao.subarray(o, o + attr.count));
        attr.needsUpdate = true;
        o += attr.count;
      }
      resolve(e.data.ms);
    };
    worker.onerror = (e) => { worker.terminate(); reject(new Error('aoWorker: ' + e.message)); };
  });
  const req: AORequest = { id, pos, boxes, maxDist: 2.6 };
  worker.postMessage(req, [pos.buffer]);
  return { done, cancel: () => { cancelled = true; worker.terminate(); } };
}
