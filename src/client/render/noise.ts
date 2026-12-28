import * as THREE from 'three';

/**
 * Ruído procedural reutilizável, com seed fixa e pré-calculado em textura (gerado uma vez por sessão).
 * - 2D 256² RGBA, repete sem emenda: R = fbm grosso, G = fbm fino, B = células (Worley), A = fbm médio.
 *   Usado no detalhe dos materiais (albedo, rugosidade, relevo).
 * - 3D 64³ (um canal), repete sem emenda: reservado à fumaça volumétrica (fase 3).
 */

/** Hash inteiro determinístico em [0, 1). */
function hash(x: number, y: number, z: number, seed: number) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647 + seed * 144665) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const fade = (t: number) => t * t * (3 - 2 * t);
const wrap = (v: number, p: number) => ((v % p) + p) % p;

/** Ruído de valor 2D periódico (período p em células). */
function value2(x: number, y: number, p: number, seed: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = fade(x - xi), fy = fade(y - yi);
  const x0 = wrap(xi, p), x1 = wrap(xi + 1, p), y0 = wrap(yi, p), y1 = wrap(yi + 1, p);
  const a = hash(x0, y0, 0, seed), b = hash(x1, y0, 0, seed), c = hash(x0, y1, 0, seed), d = hash(x1, y1, 0, seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

function value3(x: number, y: number, z: number, p: number, seed: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const fx = fade(x - xi), fy = fade(y - yi), fz = fade(z - zi);
  const X0 = wrap(xi, p), X1 = wrap(xi + 1, p), Y0 = wrap(yi, p), Y1 = wrap(yi + 1, p), Z0 = wrap(zi, p), Z1 = wrap(zi + 1, p);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const z0 = l(l(hash(X0, Y0, Z0, seed), hash(X1, Y0, Z0, seed), fx), l(hash(X0, Y1, Z0, seed), hash(X1, Y1, Z0, seed), fx), fy);
  const z1 = l(l(hash(X0, Y0, Z1, seed), hash(X1, Y0, Z1, seed), fx), l(hash(X0, Y1, Z1, seed), hash(X1, Y1, Z1, seed), fx), fy);
  return l(z0, z1, fz);
}

/** fbm 2D periódico: soma de oitavas, cada uma com o dobro da frequência (o período dobra junto). */
export function fbm2(x: number, y: number, period: number, octaves: number, seed: number) {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let o = 0; o < octaves; o++) { s += value2(x * f, y * f, period * f, seed + o * 17) * a; n += a; a *= 0.5; f *= 2; }
  return s / n;
}

export function fbm3(x: number, y: number, z: number, period: number, octaves: number, seed: number) {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let o = 0; o < octaves; o++) { s += value3(x * f, y * f, z * f, period * f, seed + o * 31) * a; n += a; a *= 0.5; f *= 2; }
  return s / n;
}

/** Distância à célula mais próxima (Worley), periódico. */
function worley2(x: number, y: number, p: number, seed: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let best = 9;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = xi + i, cy = yi + j, wx = wrap(cx, p), wy = wrap(cy, p);
    const px = cx + hash(wx, wy, 1, seed), py = cy + hash(wx, wy, 2, seed);
    best = Math.min(best, Math.hypot(px - x, py - y));
  }
  return Math.min(1, best);
}

/** Espalha o histograma para [0, 1] (o fbm se concentra perto de 0,5). */
function normalize(a: Float32Array) {
  let lo = Infinity, hi = -Infinity;
  for (const v of a) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const k = 1 / Math.max(1e-6, hi - lo);
  for (let i = 0; i < a.length; i++) a[i] = (a[i] - lo) * k;
}

let tex2: THREE.DataTexture | null = null;
let tex3: THREE.Data3DTexture | null = null;

export function noiseTexture2D(): THREE.DataTexture {
  if (tex2) return tex2;
  const N = 256, seed = 1337;
  const ch = [new Float32Array(N * N), new Float32Array(N * N), new Float32Array(N * N), new Float32Array(N * N)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, i = y * N + x;
    ch[0][i] = fbm2(u * 4, v * 4, 4, 5, seed);
    ch[1][i] = fbm2(u * 32, v * 32, 32, 3, seed + 101);
    ch[2][i] = worley2(u * 12, v * 12, 12, seed + 202);
    ch[3][i] = fbm2(u * 12, v * 12, 12, 4, seed + 303);
  }
  ch.forEach(normalize);
  const data = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) for (let c = 0; c < 4; c++) data[i * 4 + c] = Math.round(ch[c][i] * 255);
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  tex2 = t;
  return t;
}

export function noiseTexture3D(): THREE.Data3DTexture {
  if (tex3) return tex3;
  const N = 64, seed = 4242;
  const f = new Float32Array(N * N * N);
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    f[(z * N + y) * N + x] = fbm3((x / N) * 4, (y / N) * 4, (z / N) * 4, 4, 4, seed);
  }
  normalize(f);
  const data = new Uint8Array(f.length);
  for (let i = 0; i < f.length; i++) data[i] = Math.round(f[i] * 255);
  const t = new THREE.Data3DTexture(data, N, N, N);
  t.format = THREE.RedFormat;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  tex3 = t;
  return t;
}

/** Libera as texturas de ruído (ao fechar o jogo). */
export function disposeNoise() {
  tex2?.dispose(); tex2 = null;
  tex3?.dispose(); tex3 = null;
}
