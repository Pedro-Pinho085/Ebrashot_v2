/**
 * Pinturas (acabamentos) de armas, facas e luvas.
 * Só visual: não mudam dano, recuo nem hitbox.
 *
 * A pintura é aplicada por face do modelo low poly: o padrão vem de ruído 3D na posição da face,
 * deslocado pela semente (0–999) de cada item, então dois itens da mesma pintura não ficam iguais.
 * O desgaste (0 a 1) descasca a tinta primeiro nas quinas e escurece o conjunto.
 */

export type PaintKind =
  | 'solid' | 'two' | 'camo' | 'stripes' | 'metal' | 'neon'
  | 'fade' | 'hydro' | 'patina' | 'marble' | 'digital' | 'splatter';

/** 0 comum · 1 incomum · 2 militar · 3 restrita · 4 secreta · 5 oculta · 6 excepcional (facas e luvas) */
export type Rarity = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export const RARITY_NAMES = ['Comum', 'Incomum', 'Militar', 'Restrita', 'Secreta', 'Oculta', 'Excepcional'] as const;
export const RARITY_COLORS = ['#b0c3d9', '#5e98d9', '#4b69ff', '#8847ff', '#d32ce6', '#eb4b4b', '#e4ae39'] as const;

export interface SkinDef {
  id: string;
  name: string;
  /** preço em pontos (com desgaste e semente sorteados na compra) */
  price: number;
  tier: Rarity;
  kind: PaintKind;
  c: number[];
  /** faixa de desgaste possível (algumas pinturas não existem muito gastas) */
  wear?: [number, number];
  /** só sai no evento (fichas); fica fora da loja e do contrato de troca */
  ev?: boolean;
}

/** Preço base por raridade. */
export const TIER_PRICE = [120, 220, 380, 650, 1050, 1700, 2600] as const;

const S = (id: string, name: string, tier: Rarity, kind: PaintKind, c: number[], wear?: [number, number]): SkinDef =>
  ({ id, name, tier, kind, c, price: TIER_PRICE[tier], wear });

export const SKINS: SkinDef[] = [
  // comum
  S('areia', 'Areia do Sahel', 0, 'solid', [0xc2a46e]),
  S('mata', 'Mata Fechada', 0, 'camo', [0x4b5a32, 0x2c3620, 0x7a744a]),
  S('urbano', 'Concreto', 0, 'camo', [0x6d7177, 0x3a3d42, 0xa2a6ab]),
  S('grafite', 'Grafite', 0, 'solid', [0x3b4048]),
  S('pixel', 'Pixel de Campo', 0, 'digital', [0x5d6b3c, 0x3f4a2a, 0x8c8a5c]),
  S('poeira', 'Poeira', 0, 'splatter', [0x8d7a5b, 0x5b4c36]),
  // incomum
  S('artico', 'Ártico', 1, 'camo', [0xe9eef1, 0xa9b5bd, 0x66737d]),
  S('oceano', 'Maré Alta', 1, 'two', [0x1d4e7a, 0x7fc3e0]),
  S('carmesim', 'Carmesim', 1, 'solid', [0x9b1b24]),
  S('cerrado', 'Cerrado', 1, 'stripes', [0xb5651d, 0x4e3b1f]),
  S('tempestade', 'Tempestade', 1, 'digital', [0x2f3a4a, 0x56677c, 0x9aa8b8]),
  S('mangue', 'Mangue', 1, 'hydro', [0x37503a, 0x9bb28a, 0x1d2b20]),
  // militar
  S('tigre', 'Tigre', 2, 'stripes', [0xe07a1c, 0x161616]),
  S('ametista', 'Ametista', 2, 'two', [0x4b1f73, 0xc59be8]),
  S('topografia', 'Curva de Nível', 2, 'hydro', [0x2a3b52, 0xe8d9b0, 0x5a7797]),
  S('marmore', 'Mármore Branco', 2, 'marble', [0xe6e2da, 0x3a3a40]),
  S('tinta', 'Respingo', 2, 'splatter', [0x1c1d22, 0xf2c014]),
  S('lagoa', 'Lagoa', 2, 'fade', [0x0e6b6b, 0x37b3a2, 0xc6f0d8]),
  // restrita
  S('neon', 'Neon Noturno', 3, 'neon', [0x23f0c7]),
  S('brasa', 'Brasa', 3, 'neon', [0xff5a1f]),
  S('crepusculo', 'Crepúsculo', 3, 'fade', [0x2b1055, 0xd53a9d, 0xffb347]),
  S('magma', 'Magma', 3, 'marble', [0x1b0d0a, 0xff6a13]),
  S('cobalto', 'Cobalto', 3, 'metal', [0x3a64c8]),
  S('selva', 'Selva Noturna', 3, 'hydro', [0x0b1f14, 0x2fd17a, 0x103c26]),
  // secreta
  S('canarinho', 'Canarinho', 4, 'two', [0x1f8a3a, 0xf2cf1a]),
  S('cromo', 'Cromo Espelhado', 4, 'metal', [0xdfe4ea]),
  S('tempera', 'Têmpera', 4, 'patina', [0x2d58c9, 0xd9a72b, 0x8f949b]),
  S('aurora', 'Aurora', 4, 'fade', [0x0b3d91, 0x00d4a0, 0xf4f1bb]),
  S('onca', 'Pele de Onça', 4, 'splatter', [0xd99a2b, 0x2a1a0c]),
  S('vitral', 'Vitral', 4, 'digital', [0xc2185b, 0x1976d2, 0xffc107]),
  // oculta
  S('ouro', 'Ouro Maciço', 5, 'metal', [0xd9a72b]),
  S('dragao', 'Escama de Dragão', 5, 'patina', [0x7a1010, 0xe0a321, 0x2b2b2b]),
  S('nebulosa', 'Nebulosa', 5, 'fade', [0x120428, 0x7b2ff7, 0x00e5ff], [0, 0.4]),
  S('esmeralda', 'Esmeralda', 5, 'marble', [0x0d4d2b, 0x7dffb0], [0, 0.5]),
  S('rubi', 'Rubi', 5, 'neon', [0xff1744], [0, 0.3]),
  S('prisma', 'Prisma', 5, 'hydro', [0x1a1a2e, 0xff6ec7, 0x7afcff], [0, 0.35]),
  // evento
  { ...S('ipe', 'Ipê Amarelo', 4, 'fade', [0x5a3b16, 0xf5c518, 0xfff3b0], [0, 0.45]), ev: true },
];

const BY_ID = new Map(SKINS.map((s) => [s.id, s]));
export const skinById = (id: string | undefined | null) => (id ? BY_ID.get(id) : undefined);
export const isSkinId = (id: unknown): id is string => typeof id === 'string' && BY_ID.has(id);
export const skinsOfTier = (t: number) => SKINS.filter((s) => s.tier === t && !s.ev);

/** Faixas de desgaste com nomes próprios. */
export const WEAR_RANGES: [number, string][] = [[0.07, 'Impecável'], [0.15, 'Pouco usada'], [0.38, 'Usada'], [0.45, 'Desgastada'], [1.01, 'Castigada']];
export function wearName(w: number): string {
  for (const [max, n] of WEAR_RANGES) if (w < max) return n;
  return 'Castigada';
}
export const wearShort = (w: number) => wearName(w).split(' ').map((s) => s[0]).join('').toUpperCase();

// ------------------------------------------------------------------ cores
const rgb = (c: number) => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
const hex = (r: number, g: number, b: number) =>
  (Math.round(Math.min(1, Math.max(0, r)) * 255) << 16) | (Math.round(Math.min(1, Math.max(0, g)) * 255) << 8) | Math.round(Math.min(1, Math.max(0, b)) * 255);
/** Escurece/clareia `c` mantendo o tom. */
export const shade = (c: number, f: number) => { const [r, g, b] = rgb(c); return hex(r * f, g * f, b * f); };
const mix = (a: number, b: number, t: number) => { const x = rgb(a), y = rgb(b); return hex(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t); };
const sat = (v: number) => Math.min(1, Math.max(0, v));

type Part = 'dark' | 'light' | 'wood' | 'accent';
/** Classifica a cor original da peça: corpo escuro, metal claro, madeira/tecido ou detalhe (lente, mira...). */
export function partOf(color: number): { part: Part; lum: number } {
  const [r, g, b] = rgb(color);
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const s = Math.max(r, g, b) - Math.min(r, g, b);
  if (r > g && g >= b && s > 0.12 && lum < 0.6) return { part: 'wood', lum };
  if (s > 0.3) return { part: 'accent', lum };
  if (lum > 0.33) return { part: 'light', lum };
  return { part: 'dark', lum };
}

// ------------------------------------------------------------------ ruído 3D (determinístico, sem textura)
function h3(x: number, y: number, z: number, s: number) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647 + s * 1274126177) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function vnoise(x: number, y: number, z: number, s: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => h3(xi + dx, yi + dy, zi + dz, s);
  return l(l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v), l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v), w);
}
function fbm(x: number, y: number, z: number, s: number, oct = 3) {
  let a = 0.5, f = 1, t = 0, n = 0;
  for (let i = 0; i < oct; i++) { t += a * vnoise(x * f, y * f, z * f, s + i * 31); n += a; a *= 0.5; f *= 2.03; }
  return t / n;
}

/** Contexto de pintura de um item: pintura, desgaste, semente e o tipo de peça. */
export interface PaintCtx { def: SkinDef; wear: number; seed: number; mode: 'gun' | 'knife' | 'glove' }

/** A pintura deixa a superfície metálica (o shader troca o acabamento). */
export const paintIsMetal = (k: PaintKind) => k === 'metal' || k === 'patina';

/**
 * Cor de uma face com a pintura aplicada.
 * @param p centro da face (metros, espaço do modelo); edge: 1 nas quinas
 * @returns cor e se a tinta descascou (mostra o material de baixo)
 */
export function paintFace(ctx: PaintCtx, color: number, px: number, py: number, pz: number, edge: number): { c: number; worn: boolean } {
  const { def, seed, mode } = ctx;
  const { part, lum } = partOf(color);
  if (part === 'accent') return { c: color, worn: false };
  // quais peças recebem tinta: na arma, corpo e madeira; na faca, a lâmina; na luva, tudo que foi pedido
  if (mode === 'gun' && part === 'light' && def.kind !== 'metal' && def.kind !== 'patina' && def.kind !== 'two') return { c: color, worn: false };
  if (mode === 'knife' && part !== 'light' && def.kind !== 'two') return { c: color, worn: false };
  const f = mode === 'knife' ? 0.85 + lum * 0.3 : 0.72 + Math.min(0.55, lum * 1.5);
  const [c0, c1 = c0, c2 = c1] = def.c;
  const o = (seed % 1000) * 3.71;
  // escala do padrão: lâmina e luva são menores que um fuzil
  const k = mode === 'gun' ? 1 : 1.8;
  const x = px * k, y = py * k, z = pz * k;
  let c: number;
  switch (def.kind) {
    case 'solid': c = shade(c0, f); break;
    case 'two': c = mode === 'knife' ? (part === 'light' ? shade(c0, f) : shade(c1, f)) : part === 'dark' || part === 'wood' ? shade(c0, f) : shade(c1, f); break;
    case 'camo': {
      const n = fbm(x * 16 + o, y * 16, z * 16, seed);
      c = shade(n < 0.42 ? c0 : n < 0.56 ? c1 : c2, f);
      break;
    }
    case 'stripes': {
      const n = fbm(x * 7 + o, y * 7, z * 7, seed);
      const v = Math.sin(z * 55 + y * 18 + n * 9);
      c = shade(v > 0.45 ? c1 : c0, f);
      break;
    }
    case 'metal': c = shade(c0, 0.55 + lum * 0.9); break;
    case 'neon': {
      const n = fbm(x * 9 + o, y * 9, z * 9, seed);
      const line = Math.abs(Math.sin(z * 70 + n * 7)) < 0.16 || Math.abs(Math.sin(y * 90 + n * 5)) < 0.08;
      c = line ? c0 : shade(0x141518, f);
      break;
    }
    case 'fade': {
      // gradiente ao longo do comprimento; a semente desloca onde as cores se encontram
      const span = mode === 'gun' ? 0.9 : 0.25;
      const t = sat((0.15 - pz) / span + ((seed % 200) - 100) / 600);
      c = shade(t < 0.5 ? mix(c0, c1, t * 2) : mix(c1, c2, (t - 0.5) * 2), 0.8 + lum * 0.5);
      break;
    }
    case 'hydro': {
      const n = fbm(x * 9 + o, y * 9, z * 9, seed, 4);
      const band = (n * 7) % 1;
      c = shade(band < 0.14 ? c1 : band < 0.2 ? c2 : c0, f);
      break;
    }
    case 'patina': {
      // têmpera: azul, dourado e aço; a semente decide quanto azul aparece
      const bias = ((seed * 7919) % 1000) / 1000 * 0.36 - 0.18;
      const n = fbm(x * 13 + o, y * 13, z * 13, seed, 4) + bias;
      c = shade(n > 0.56 ? c0 : n > 0.44 ? c2 : c1, 0.6 + lum * 0.8);
      break;
    }
    case 'marble': {
      const n = fbm(x * 6 + o, y * 6, z * 6, seed, 4);
      const v = Math.abs(Math.sin((x + y) * 40 + n * 14));
      c = shade(v < 0.12 ? c1 : mix(c0, c1, v < 0.3 ? 0.25 : 0), f);
      break;
    }
    case 'digital': {
      const q = mode === 'gun' ? 0.014 : 0.008;
      const n = h3(Math.floor(px / q), Math.floor(py / q), Math.floor(pz / q), seed) * 0.5 + fbm(x * 10 + o, y * 10, z * 10, seed) * 0.5;
      c = shade(n < 0.4 ? c0 : n < 0.58 ? c1 : c2, f);
      break;
    }
    case 'splatter': {
      const n = fbm(x * 26 + o, y * 26, z * 26, seed, 3);
      c = shade(n > 0.6 ? c1 : c0, f);
      break;
    }
  }
  // desgaste: arranha primeiro as quinas; quanto mais gasto, mais suja fica a tinta
  const w = ctx.wear;
  if (w > 0.02) {
    const s = fbm(px * 60 + 17 + o, py * 60, pz * 60, seed + 99) * 0.75 + edge * 0.55;
    if (s > 1.28 - w * 1.05) return { c: mode === 'glove' ? shade(color, 0.85) : color, worn: true };
    c = shade(c, 1 - w * 0.22);
  }
  return { c, worn: false };
}

/** Pontos ganhos ao fim de uma partida. */
export function matchPoints(o: { won: boolean; draw: boolean; kills: number; assists: number; offline: boolean; podium?: number }) {
  let p = 20 + o.kills * 3 + o.assists;
  if (o.won) p += 50;
  else if (o.draw) p += 20;
  if (o.podium === 1) p += 50; else if (o.podium === 2) p += 30; else if (o.podium === 3) p += 15;
  // contra bots rende um pouco menos que online
  if (o.offline) p = Math.round(p * 0.7);
  return Math.min(p, 300);
}
