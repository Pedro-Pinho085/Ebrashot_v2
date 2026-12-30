import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MapData } from '../../shared/map';
import { type Finish, buildSky, finishMaterial } from './look';
import { addBlankAO } from './mapAO';
import { addMapDecor } from './mapDecor';
import { Rich } from './mapRich';
import { richBox, richTerrain } from './mapThemes';
import { textures } from './textures';

const col = new THREE.Color();

function colorize(g: THREE.BufferGeometry, base: number, minY: number, maxY: number, ao: boolean, jitter: number) {
  const pos = g.getAttribute('position');
  const nrm = g.getAttribute('normal');
  const n = pos.count;
  const c = new Float32Array(n * 3);
  col.setHex(base);
  const h = maxY - minY;
  for (let i = 0; i < n; i++) {
    const y = pos.getY(i);
    let f = 1 + jitter;
    const up = nrm ? nrm.getY(i) > 0.9 : false;
    if (ao && h > 1.2 && !up) f *= 0.68 + 0.32 * Math.min(1, (y - minY) / Math.min(2.2, h));
    if (up) f *= 1.08; // topo
    c[i * 3] = col.r * f; c[i * 3 + 1] = col.g * f; c[i * 3 + 2] = col.b * f;
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
}

/** Portas (pivô na dobradiça) e vidraças: malhas separadas porque mudam durante a partida. */
export function buildDynamicMeshes(map: MapData) {
  const group = new THREE.Group();
  const doors: THREE.Object3D[] = [];
  const glass: THREE.Mesh[] = [];
  const doorMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  for (const d of map.doors) {
    const b = d.box;
    const w = b.max.x - b.min.x, h = b.max.y - b.min.y, dd = b.max.z - b.min.z;
    const g = new THREE.BoxGeometry(w, h, dd);
    colorize(g, b.color, b.min.y, b.max.y, false, 0);
    const mesh = new THREE.Mesh(g, doorMat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    // pivô na ponta mínima do eixo largo
    const pivot = new THREE.Group();
    if (d.axis === 'x') { pivot.position.set(b.min.x, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2); mesh.position.set(w / 2, 0, 0); }
    else { pivot.position.set((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, b.min.z); mesh.position.set(0, 0, dd / 2); }
    // maçaneta
    const knob = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.08), new THREE.MeshLambertMaterial({ color: 0xc9a54a }));
    if (d.axis === 'x') knob.position.set(w - 0.15, -0.1 + (1.0 - h / 2), 0); else knob.position.set(0, -0.1 + (1.0 - h / 2), dd - 0.15);
    knob.scale.set(d.axis === 'x' ? 1 : 3.2, 1, d.axis === 'x' ? 3.2 : 1);
    mesh.add(knob);
    pivot.add(mesh);
    pivot.userData.open = 0;
    group.add(pivot);
    doors.push(pivot);
  }
  const glassMat = new THREE.MeshLambertMaterial({ color: 0xbfe3ee, transparent: true, opacity: 0.32, depthWrite: false });
  for (const b of map.glass) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z), glassMat);
    m.position.set((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2);
    m.renderOrder = 2;
    group.add(m);
    glass.push(m);
  }
  return { group, doors, glass };
}

/** Gera a malha estática do mapa: tudo mesclado em poucos draw calls. lite = sem PBR (celular/preset baixo). */
export function buildMapMesh(map: MapData, opts: { lite?: boolean } = {}): THREE.Group {
  if (map.theme.look) return buildRichMapMesh(map, !!opts.lite);
  const group = new THREE.Group();
  const parts: THREE.BufferGeometry[] = [];
  const th = map.theme;
  let seed = 1;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  for (const b of map.boxes) {
    if (!b.vis || b.door !== undefined || b.glass !== undefined) continue;
    const w = b.max.x - b.min.x, h = b.max.y - b.min.y, d = b.max.z - b.min.z;
    // faces longas subdivididas (evita artefatos de precisão perto do near plane em GPUs móveis)
    const g = new THREE.BoxGeometry(w, h, d, Math.max(1, Math.ceil(w / 6)), Math.max(1, Math.ceil(h / 6)), Math.max(1, Math.ceil(d / 6))).toNonIndexed();
    g.deleteAttribute('uv');
    g.translate((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2);
    colorize(g, b.color, b.min.y, b.max.y, true, (rnd() - 0.5) * 0.06);
    parts.push(g);
    // detalhes nas paredes altas: cornija e janelas
    if (h > 4 && b.min.y === 0) {
      const cap = new THREE.BoxGeometry(w + 0.24, 0.22, d + 0.24).toNonIndexed();
      cap.deleteAttribute('uv');
      cap.translate((b.min.x + b.max.x) / 2, b.max.y + 0.05, (b.min.z + b.max.z) / 2);
      colorize(cap, th.cornice, 0, 1, false, 0);
      parts.push(cap);
      const addWin = (x: number, z: number, nx: number, nz: number) => {
        const ww = 1.1, wh = 1.4;
        const wg = new THREE.BoxGeometry(nx ? 0.06 : ww, wh, nz ? 0.06 : ww).toNonIndexed();
        wg.deleteAttribute('uv');
        wg.translate(x + nx * 0.03, 3.1, z + nz * 0.03);
        colorize(wg, rnd() < 0.5 ? th.windows[0] : th.windows[1], 0, 1, false, 0);
        parts.push(wg);
        const sill = new THREE.BoxGeometry(nx ? 0.14 : ww + 0.2, 0.1, nz ? 0.14 : ww + 0.2).toNonIndexed();
        sill.deleteAttribute('uv');
        sill.translate(x + nx * 0.06, 2.35, z + nz * 0.06);
        colorize(sill, th.sill, 0, 1, false, 0);
        parts.push(sill);
      };
      for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const L = nx ? d : w;
        if (L < 4) continue;
        for (let s = 2; s < L - 1.5; s += 4) {
          if (rnd() >= th.windowRate) continue;
          if (nx) addWin(nx > 0 ? b.max.x : b.min.x, b.min.z + s, nx, 0);
          else addWin(b.min.x + s, nz > 0 ? b.max.z : b.min.z, 0, nz);
        }
      }
    }
  }
  // chão por zona
  map.floors.forEach((f, i) => {
    const w = f.rect.x1 - f.rect.x0, d = f.rect.z1 - f.rect.z0;
    const seg = Math.max(1, Math.round(Math.max(w, d) / 8));
    const g = new THREE.PlaneGeometry(w, d, Math.max(1, Math.round(w / 3)), Math.max(1, Math.round(d / 3))).toNonIndexed();
    g.deleteAttribute('uv');
    g.rotateX(-Math.PI / 2);
    g.translate((f.rect.x0 + f.rect.x1) / 2, 0.002 * i, (f.rect.z0 + f.rect.z1) / 2);
    const n = g.getAttribute('position').count;
    const c = new Float32Array(n * 3);
    col.setHex(f.color);
    for (let k = 0; k < n; k += 3) {
      const v = (f.dark ? 0.62 : 1) * (0.95 + rnd() * 0.08);
      for (let j = 0; j < 3; j++) { c[(k + j) * 3] = col.r * v; c[(k + j) * 3 + 1] = col.g * v; c[(k + j) * 3 + 2] = col.b * v; }
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    void seg;
    parts.push(g);
  });
  // horizonte, marcos ao redor e acabamento temático de cada mapa (só visual)
  addMapDecor(map, parts);
  // escadas: dois trilhos e degraus a cada 0.35 m
  for (const l of map.ladders) {
    const along = l.n.x !== 0 ? 'z' : 'x';
    const c0 = along === 'x' ? l.min.x : l.min.z, c1 = along === 'x' ? l.max.x : l.max.z;
    // encostada na parede: lado oposto à normal
    const wall = l.n.x > 0 ? l.min.x : l.n.x < 0 ? l.max.x : l.n.z > 0 ? l.min.z : l.max.z;
    const off = wall + (l.n.x || l.n.z) * 0.08;
    const top = l.max.y - 0.7 + 0.9;
    const piece = (a0: number, a1: number, y0: number, y1: number, t: number, color: number) => {
      const w = a1 - a0;
      const g = new THREE.BoxGeometry(along === 'x' ? w : t, y1 - y0, along === 'x' ? t : w).toNonIndexed();
      g.deleteAttribute('uv');
      const mid = (a0 + a1) / 2;
      g.translate(along === 'x' ? mid : off, (y0 + y1) / 2, along === 'x' ? off : mid);
      colorize(g, color, y0, y1, false, 0);
      parts.push(g);
    };
    piece(c0 + 0.05, c0 + 0.13, 0, top, 0.08, 0x6a6f73);
    piece(c1 - 0.13, c1 - 0.05, 0, top, 0.08, 0x6a6f73);
    for (let y = 0.3; y < top - 0.2; y += 0.35) piece(c0 + 0.1, c1 - 0.1, y, y + 0.05, 0.06, 0x80868a);
  }
  // chão externo
  // subdividido: triângulos gigantes geram artefatos de clipping/precisão em GPUs móveis
  const ground = new THREE.PlaneGeometry(500, 500, 25, 25).toNonIndexed();
  ground.deleteAttribute('uv'); ground.rotateX(-Math.PI / 2); ground.translate(0, -0.05, 0);
  colorize(ground, th.ground, 0, 1, false, 0);
  parts.push(ground);

  const merged = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  const mesh = new THREE.Mesh(merged, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.matrixAutoUpdate = false;
  group.add(mesh);

  addSiteDecals(map, group);

  // céu em gradiente
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(400, 16, 8),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { top: { value: new THREE.Color(th.skyTop) }, bottom: { value: new THREE.Color(th.skyBottom) } },
      vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} ',
      fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying float h; void main(){ gl_FragColor = vec4(mix(bottom, top, smoothstep(-0.05, 0.45, h)), 1.0);} ',
    }),
  );
  sky.renderOrder = -1;
  group.add(sky);
  return group;
}

const CHUNK = 20;
const CHUNK_MIN_VERTS = 30000;
/** Agrupa as peças pela célula (CHUNK × CHUNK m) do centro de cada uma. */
function chunkGeometries(list: THREE.BufferGeometry[]): THREE.BufferGeometry[][] {
  const cells = new Map<string, THREE.BufferGeometry[]>();
  const box = new THREE.Box3(), c = new THREE.Vector3();
  for (const g of list) {
    box.setFromBufferAttribute(g.getAttribute('position') as THREE.BufferAttribute).getCenter(c);
    const k = `${Math.floor(c.x / CHUNK)},${Math.floor(c.z / CHUNK)}`;
    let l = cells.get(k); if (!l) cells.set(k, l = []); l.push(g);
  }
  return [...cells.values()];
}

/** Letras dos bombsites pintadas no chão e placas de direção nas paredes. */
function addSiteDecals(map: MapData, group: THREE.Group) {
  // letras dos bombsites
  const T = textures();
  const decal = (tex: THREE.Texture, x: number, y: number, z: number, size: number, rotY: number, floor: boolean) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.position.set(x, y, z);
    if (floor) m.rotation.x = -Math.PI / 2;
    m.rotation.y = rotY;
    if (floor) m.rotation.z = rotY;
    group.add(m);
  };
  // letra pintada no chão de cada bombsite (em cima de plataformas, se houver)
  const floorY = (x: number, z: number) => {
    let y = 0;
    for (const b of map.boxes) if (b.vis && b.max.y <= 2 && x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z) y = Math.max(y, b.max.y);
    return y;
  };
  for (const k of ['A', 'B'] as const) {
    const c = map.siteCenters[k];
    decal(k === 'A' ? T.letterA : T.letterB, c.x, floorY(c.x, c.z) + 0.03, c.z, 5, 0, true);
  }
  // placas nas paredes indicando direção
  for (const sg of map.signs) decal(sg.letter === 'A' ? T.letterA : T.letterB, sg.x, sg.y, sg.z, sg.size, sg.rotY, false);

}

/** Visual estilizado: geometria chanfrada e em camadas, materiais por acabamento, dunas e céu com halo. */
function buildRichMapMesh(map: MapData, lite: boolean): THREE.Group {
  const group = new THREE.Group();
  const th = map.theme;
  const buckets = new Map<Finish, THREE.BufferGeometry[]>();
  const sink = (g: THREE.BufferGeometry, f: Finish = 'matte') => { let l = buckets.get(f); if (!l) buckets.set(f, l = []); l.push(g); };
  // cenário distante (relevo, montanhas, prédios do horizonte): recebe sombra mas não projeta,
  // senão o sol baixo cobre o mapa inteiro com a sombra das montanhas
  const far = new Map<Finish, THREE.BufferGeometry[]>();
  const farSink = (g: THREE.BufferGeometry, f: Finish = 'matte') => { let l = far.get(f); if (!l) far.set(f, l = []); l.push(g); };
  const bb = map.bounds, _box = new THREE.Box3();
  const isFar = (g: THREE.BufferGeometry) => {
    _box.setFromBufferAttribute(g.getAttribute('position') as THREE.BufferAttribute);
    const out = Math.max(bb.x0 - _box.max.x, _box.min.x - bb.x1, bb.z0 - _box.max.z, _box.min.z - bb.z1);
    return out > 18 || _box.max.y - _box.min.y > 14;
  };
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const r = new Rich(sink, rnd);
  const walkable = (x: number, z: number) => map.walkable.some((w) => x > w.x0 && x < w.x1 && z > w.z0 && z < w.z1);

  let zi = 0;
  for (const b of map.boxes) {
    if (!b.vis || b.door !== undefined || b.glass !== undefined) continue;
    // blocos sobrepostos com o mesmo topo brigavam no z-buffer (telhado manchado): desloca o topo em mm
    const lift = (zi++ % 7) * 0.006;
    richBox(r, b, map, walkable, lift);
  }
  // chão por zona: ladrilho em xadrez, laje de pedra, tábuas ou areia
  map.floors.forEach((f, i) => {
    const w = f.rect.x1 - f.rect.x0, d = f.rect.z1 - f.rect.z0;
    const cell = f.mat === 'tile' ? 1 : f.mat === 'stone' ? 1.5 : f.mat === 'wood' ? 0.45 : 3;
    const nx = Math.max(1, Math.round(w / cell)), nz = Math.max(1, Math.round(d / cell));
    const planksX = f.mat === 'wood' && w >= d;
    const g = new THREE.PlaneGeometry(w, d, f.mat === 'wood' ? (planksX ? Math.ceil(w / 3) : nx) : nx, f.mat === 'wood' ? (planksX ? nz : Math.ceil(d / 3)) : nz).toNonIndexed();
    g.deleteAttribute('uv');
    g.rotateX(-Math.PI / 2);
    g.translate((f.rect.x0 + f.rect.x1) / 2, 0.002 * i, (f.rect.z0 + f.rect.z1) / 2);
    const pos = g.getAttribute('position');
    const c = new Float32Array(pos.count * 3);
    col.setHex(f.color);
    const k0 = f.dark ? 0.62 : 1;
    for (let k = 0; k < pos.count; k += 6) {
      const qx = Math.floor((pos.getX(k) - f.rect.x0) / cell + 0.001), qz = Math.floor((pos.getZ(k) - f.rect.z0) / cell + 0.001);
      let v = k0;
      if (f.mat === 'tile') v *= (qx + qz) % 2 ? 0.93 : 1.03;
      else if (f.mat === 'stone') v *= 0.9 + rnd() * 0.14;
      else if (f.mat === 'wood') v *= 0.86 + rnd() * 0.2;
      else v *= 0.96 + rnd() * 0.06;
      for (let j = k; j < k + 6 && j < pos.count; j++) {
        const t = v * (j < k + 3 ? 1 : 0.985);
        c[j * 3] = col.r * t; c[j * 3 + 1] = col.g * t; c[j * 3 + 2] = col.b * t;
      }
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    g.computeVertexNormals();
    sink(g, f.mat === 'tile' ? 'satin' : 'matte');
  });
  // decoração temática (palmeiras, horizonte, bandeirolas)
  const decor: THREE.BufferGeometry[] = [];
  addMapDecor(map, decor, true);
  for (const g of decor) (isFar(g) ? farSink : sink)(g, 'foliage');
  // escadas de mão
  for (const l of map.ladders) {
    const along = l.n.x !== 0 ? 'z' : 'x';
    const c0 = along === 'x' ? l.min.x : l.min.z, c1 = along === 'x' ? l.max.x : l.max.z;
    const wall = l.n.x > 0 ? l.min.x : l.n.x < 0 ? l.max.x : l.n.z > 0 ? l.min.z : l.max.z;
    const off = wall + (l.n.x || l.n.z) * 0.08;
    const top = l.max.y - 0.7 + 0.9;
    const piece = (a0: number, a1: number, y0: number, y1: number, t: number, color: number) => {
      if (along === 'x') r.cbox(a0, y0, off - t / 2, a1, y1, off + t / 2, color, { c: 0.012, f: 'metal' });
      else r.cbox(off - t / 2, y0, a0, off + t / 2, y1, a1, color, { c: 0.012, f: 'metal' });
    };
    piece(c0 + 0.05, c0 + 0.13, 0, top, 0.08, 0x6a6f73);
    piece(c1 - 0.13, c1 - 0.05, 0, top, 0.08, 0x6a6f73);
    for (let y = 0.3; y < top - 0.2; y += 0.35) piece(c0 + 0.1, c1 - 0.1, y, y + 0.05, 0.06, 0x80868a);
  }
  richTerrain(map, new Rich(farSink, rnd));

  for (const [f, list] of far) {
    const merged = mergeGeometries(list.map((g) => { if (!g.getAttribute('normal')) g.computeVertexNormals(); return g; }), false)!;
    for (const g of list) g.dispose();
    if (f !== 'emit') addBlankAO(merged);
    const mesh = new THREE.Mesh(merged, finishMaterial(f, lite));
    mesh.name = 'map-far-' + f;
    mesh.matrixAutoUpdate = false;
    mesh.userData.noCast = true;
    group.add(mesh);
  }
  // Acabamentos grandes vão em pedaços de CHUNK m: a câmera e a caixa da sombra de perto descartam o que
  // está fora de vista (com um bloco único a GPU desenhava o mapa inteiro duas vezes por quadro).
  for (const [f, list] of buckets) {
    const verts = list.reduce((n, g) => n + g.getAttribute('position').count, 0);
    for (const part of verts > CHUNK_MIN_VERTS ? chunkGeometries(list) : [list]) {
      const merged = mergeGeometries(part.map((g) => { if (!g.getAttribute('normal')) g.computeVertexNormals(); return g; }), false)!;
      for (const g of part) g.dispose();
      if (f !== 'emit') addBlankAO(merged);
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, finishMaterial(f, lite));
      mesh.name = 'map-' + f;
      mesh.matrixAutoUpdate = false;
      if (f === 'emit') mesh.userData.noShadow = true;
      group.add(mesh);
    }
  }
  addSiteDecals(map, group);
  group.add(buildSky(th.look!));
  return group;
}
