import type { V3 } from './math';
import { v3 } from './math';

export type Mat = 'sand' | 'stone' | 'wood' | 'metal' | 'tile' | 'plaster' | 'brick' | 'snow' | 'concrete' | 'grass' | 'glass';

export interface Box {
  min: V3;
  max: V3;
  mat: Mat;
  color: number;
  /** false: colisor invisível (ex.: borda) */
  vis: boolean;
  /** índice em MapData.doors (porta que abre com E) */
  door?: number;
  /** índice em MapData.glass (vidro que quebra com tiro) */
  glass?: number;
}

/** Porta: a caixa some da colisão quando aberta; o cliente gira a folha em torno da dobradiça. */
export interface DoorDef { box: Box; center: V3; /** eixo da folha (x: larga em x) */ axis: 'x' | 'z' }
/** Escada: volume vertical encostado numa parede; n aponta para fora da parede. */
export interface Ladder { min: V3; max: V3; n: { x: number; z: number } }

export interface Rect { x0: number; z0: number; x1: number; z1: number }

export interface FloorPatch { rect: Rect; mat: Mat; color: number; dark?: boolean }

export interface NavGraph { nodes: V3[]; names: string[]; edges: [number, number][] }

/** Cores e luz de cada mapa (usado só pelo cliente). */
export interface MapTheme {
  skyTop: number;
  skyBottom: number;
  fog: number;
  ground: number;
  hills: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  sun: number;
  sunIntensity: number;
  cornice: number;
  windows: [number, number];
  sill: number;
  /** probabilidade de janela por trecho de parede (0 = sem janelas) */
  windowRate: number;
  /** Visual estilizado (low poly detalhado, PBR, tone mapping). Sem isto o mapa usa o visual antigo. */
  look?: MapLook;
}

/** Luz e atmosfera do visual estilizado: sol quente, preenchimento frio, névoa na cor do horizonte. */
export interface MapLook {
  exposure: number;
  sun: number; sunIntensity: number;
  /** elevação e azimute do sol em graus */
  sunElev: number; sunAz: number;
  /** luz ambiente: céu (sombra fria) e chão (rebatida quente) */
  fillSky: number; fillGround: number; fillIntensity: number;
  /** reflexo do céu nos materiais */
  envIntensity: number;
  skyTop: number; skyHorizon: number;
  /** cor da névoa (= horizonte visto de perto) */
  haze: number;
  shadow: number;
}

export interface SignDecal { letter: 'A' | 'B'; x: number; y: number; z: number; size: number; rotY: number }

export interface MapData {
  id: string;
  name: string;
  bounds: Rect;
  boxes: Box[];
  floors: FloorPatch[];
  walkable: Rect[];
  sites: { A: Rect; B: Rect };
  siteCenters: { A: V3; B: V3 };
  spawns: { T: V3[]; CT: V3[] };
  spawnZones: { T: Rect; CT: Rect };
  /** direção para onde cada time olha ao nascer */
  spawnYaw: { T: number; CT: number };
  buyZones: { T: Rect; CT: Rect };
  nav: NavGraph;
  plantNodes: { A: number[]; B: number[] };
  holdNodes: { A: number[]; B: number[] };
  ceilings: Rect[];
  theme: MapTheme;
  signs: SignDecal[];
  doors: DoorDef[];
  glass: Box[];
  ladders: Ladder[];
}

/** Resistência por metro para penetração de bala. */
export const MAT_RESIST: Record<Mat, number> = {
  sand: 2.2, stone: 2.6, wood: 0.9, metal: 3.2, tile: 2.6, plaster: 1.1, brick: 2.4, snow: 2.0, concrete: 2.8, grass: 2.2, glass: 0.2,
};

export const MAT_COLOR: Record<Mat, number> = {
  sand: 0xd9b97c, stone: 0xb9a47e, wood: 0x9a6a3a, metal: 0x6f7c84, tile: 0xc8b28a, plaster: 0xe2cfa6, brick: 0xb2734c,
  snow: 0xeef3f7, concrete: 0x9a9a96, grass: 0x6f8a4a, glass: 0xbfe3ee,
};

export const R = (x0: number, z0: number, x1: number, z1: number): Rect => ({ x0, z0, x1, z1 });

export const inRect = (r: Rect, x: number, z: number) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;

export const rectCenter = (r: Rect): V3 => v3((r.x0 + r.x1) / 2, 0, (r.z0 + r.z1) / 2);

export function shade(c: number, f: number) {
  const r = Math.min(255, ((c >> 16) & 255) * f), g = Math.min(255, ((c >> 8) & 255) * f), b = Math.min(255, (c & 255) * f);
  return (r << 16) | (g << 8) | b;
}

/** Funções para acrescentar geometria extra num mapa. */
export interface MapBuilder {
  /** caixa sólida (x0,y0,z0)-(x1,y1,z1) */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, mat: Mat, color?: number): void;
  /** caixote de lado s centrado em (x,z), apoiado em y */
  crate(x: number, z: number, s?: number, y?: number, mat?: Mat, color?: number): void;
  /** contêiner/caixa retangular no chão */
  block(x0: number, z0: number, x1: number, z1: number, h: number, mat: Mat, color?: number): void;
  /** teto sobre uma área (escurece o chão por baixo) */
  ceiling(r: Rect, y: number, mat: Mat, color?: number): void;
  /** plataforma elevada com degraus de 0.3 m no lado indicado */
  platform(r: Rect, h: number, stairs: 'n' | 's' | 'e' | 'w' | 'none', mat: Mat, color?: number): void;
  /** coluna quadrada */
  pillar(x: number, z: number, s: number, h: number, mat: Mat, color?: number): void;
  /** porta fina que abre/fecha com E (x0..x1 ou z0..z1 deve ter ~0.2 m de espessura) */
  door(x0: number, z0: number, x1: number, z1: number, h: number, mat?: Mat, color?: number): void;
  /** vidraça que quebra com tiro */
  glass(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void;
  /** escada na face de uma parede: (x0,z0)-(x1,z1) é a faixa no chão em frente à parede, n a normal da parede */
  ladder(x0: number, z0: number, x1: number, z1: number, h: number, n: { x: number; z: number }): void;
}

export interface MapSpec {
  id: string;
  name: string;
  bounds: Rect;
  walkable: Rect[];
  /** materiais/cores das paredes geradas */
  wallPalette: [Mat, number][];
  /** altura das paredes: base + passo * (0..variações-1) */
  wallHeight: [number, number, number];
  floors: FloorPatch[];
  sites: { A: Rect; B: Rect };
  spawnZones: { T: Rect; CT: Rect };
  buyZones?: { T: Rect; CT: Rect };
  theme: MapTheme;
  signs?: SignDecal[];
  extra?: (b: MapBuilder) => void;
}

/**
 * Constrói um mapa a partir da especificação: rasteriza as áreas andáveis em células de 2 m,
 * transforma o resto em paredes (greedy merge) e acrescenta caixas, tetos e plataformas.
 * A navegação dos bots é gerada depois (navgen.ts).
 */
export function buildFromSpec(spec: MapSpec): MapData {
  const { bounds, walkable } = spec;
  const boxes: Box[] = [];
  const ceilings: Rect[] = [];
  const floors: FloorPatch[] = [...spec.floors];
  const doors: DoorDef[] = [];
  const glass: Box[] = [];
  const ladders: Ladder[] = [];
  const add = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, mat: Mat, color?: number, vis = true) => {
    boxes.push({ min: v3(x0, y0, z0), max: v3(x1, y1, z1), mat, color: color ?? MAT_COLOR[mat], vis });
  };

  // chão base (colisão); o visual do chão vem dos FloorPatch
  add(bounds.x0 - 2, -2, bounds.z0 - 2, bounds.x1 + 2, 0, bounds.z1 + 2, floors[0]?.mat ?? 'sand', MAT_COLOR.sand, false);

  // células sólidas de 2 m + greedy merge = paredes
  const CS = 2;
  const nx = Math.round((bounds.x1 - bounds.x0) / CS);
  const nz = Math.round((bounds.z1 - bounds.z0) / CS);
  const solid: boolean[] = new Array(nx * nz).fill(true);
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const cx = bounds.x0 + ix * CS + CS / 2;
      const cz = bounds.z0 + iz * CS + CS / 2;
      for (const r of walkable) if (cx > r.x0 && cx < r.x1 && cz > r.z0 && cz < r.z1) { solid[iz * nx + ix] = false; break; }
    }
  }
  const used: boolean[] = new Array(nx * nz).fill(false);
  let wallIdx = 0;
  const [hBase, hVar, hStep] = spec.wallHeight;
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const i = iz * nx + ix;
      if (!solid[i] || used[i]) continue;
      let w = 1;
      while (ix + w < nx && solid[i + w] && !used[i + w]) w++;
      let h = 1;
      outer: while (iz + h < nz) {
        for (let k = 0; k < w; k++) { const j = (iz + h) * nx + ix + k; if (!solid[j] || used[j]) break outer; }
        h++;
      }
      for (let a = 0; a < h; a++) for (let k = 0; k < w; k++) used[(iz + a) * nx + ix + k] = true;
      const x0 = bounds.x0 + ix * CS, z0 = bounds.z0 + iz * CS;
      const height = hBase + ((wallIdx * 7919) % hVar) * hStep;
      const [mat, base] = spec.wallPalette[wallIdx % spec.wallPalette.length];
      const tint = shade(base, 0.9 + ((wallIdx * 31) % 7) * 0.03);
      add(x0, 0, z0, x0 + w * CS, height, z0 + h * CS, mat, tint);
      wallIdx++;
    }
  }
  // bordas altas invisíveis (impede sair do mapa pulando)
  add(bounds.x0 - 2, 0, bounds.z0 - 2, bounds.x0, 40, bounds.z1 + 2, 'stone', 0, false);
  add(bounds.x1, 0, bounds.z0 - 2, bounds.x1 + 2, 40, bounds.z1 + 2, 'stone', 0, false);
  add(bounds.x0, 0, bounds.z0 - 2, bounds.x1, 40, bounds.z0, 'stone', 0, false);
  add(bounds.x0, 0, bounds.z1, bounds.x1, 40, bounds.z1 + 2, 'stone', 0, false);

  const builder: MapBuilder = {
    box: (x0, y0, z0, x1, y1, z1, mat, color) => add(x0, y0, z0, x1, y1, z1, mat, color),
    crate: (x, z, s = 1, y = 0, mat = 'wood', color) => {
      const c = color ?? (mat === 'wood' ? shade(MAT_COLOR.wood, 0.9 + (Math.abs(Math.round(x * 13 + z)) % 3) * 0.08) : undefined);
      add(x - s / 2, y, z - s / 2, x + s / 2, y + s, z + s / 2, mat, c);
    },
    block: (x0, z0, x1, z1, h, mat, color) => add(x0, 0, z0, x1, h, z1, mat, color),
    ceiling: (r, y, mat, color) => {
      add(r.x0, y, r.z0, r.x1, y + 0.6, r.z1, mat, color);
      ceilings.push(r);
      floors.push({ rect: r, mat: floors[0]?.mat ?? 'stone', color: shade(floors[0]?.color ?? 0x999999, 0.75), dark: true });
    },
    platform: (r, h, stairs, mat, color) => {
      add(r.x0, 0, r.z0, r.x1, h, r.z1, mat, color);
      if (stairs === 'none') return;
      const n = Math.ceil(h / 0.3);
      for (let k = 1; k < n; k++) {
        const sh = h - k * 0.3;
        const c = color !== undefined ? shade(color, 1 - k * 0.04) : undefined;
        if (stairs === 's') add(r.x0, 0, r.z1 + (k - 1), r.x1, sh, r.z1 + k, mat, c);
        if (stairs === 'n') add(r.x0, 0, r.z0 - k, r.x1, sh, r.z0 - (k - 1), mat, c);
        if (stairs === 'e') add(r.x1 + (k - 1), 0, r.z0, r.x1 + k, sh, r.z1, mat, c);
        if (stairs === 'w') add(r.x0 - k, 0, r.z0, r.x0 - (k - 1), sh, r.z1, mat, c);
      }
    },
    pillar: (x, z, s, h, mat, color) => add(x - s / 2, 0, z - s / 2, x + s / 2, h, z + s / 2, mat, color),
    door: (x0, z0, x1, z1, h, mat = 'wood', color = 0x7a5230) => {
      add(x0, 0, z0, x1, h, z1, mat, color);
      const box = boxes[boxes.length - 1];
      box.door = doors.length;
      doors.push({ box, center: v3((x0 + x1) / 2, h / 2, (z0 + z1) / 2), axis: x1 - x0 >= z1 - z0 ? 'x' : 'z' });
    },
    glass: (x0, y0, z0, x1, y1, z1) => {
      add(x0, y0, z0, x1, y1, z1, 'glass');
      const box = boxes[boxes.length - 1];
      box.glass = glass.length;
      glass.push(box);
    },
    ladder: (x0, z0, x1, z1, h, n) => {
      ladders.push({ min: v3(x0, 0, z0), max: v3(x1, h + 0.7, z1), n });
    },
  };
  spec.extra?.(builder);

  const spawnPoints = (r: Rect): V3[] => {
    const pts: V3[] = [];
    for (let x = r.x0 + 2; x <= r.x1 - 1.9; x += 4) for (let z = r.z0 + 2; z <= r.z1 - 1.9; z += 4) pts.push(v3(x, 0, z));
    const c = rectCenter(r);
    pts.sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z));
    return pts.slice(0, 12);
  };
  const center = rectCenter(bounds);
  const faceToward = (r: Rect) => { const c = rectCenter(r); return Math.atan2(-(center.x - c.x), -(center.z - c.z)); };

  return {
    id: spec.id,
    name: spec.name,
    bounds, boxes, floors, walkable,
    sites: spec.sites,
    siteCenters: { A: rectCenter(spec.sites.A), B: rectCenter(spec.sites.B) },
    spawns: { T: spawnPoints(spec.spawnZones.T), CT: spawnPoints(spec.spawnZones.CT) },
    spawnZones: spec.spawnZones,
    spawnYaw: { T: faceToward(spec.spawnZones.T), CT: faceToward(spec.spawnZones.CT) },
    buyZones: spec.buyZones ?? spec.spawnZones,
    nav: { nodes: [], names: [], edges: [] },
    plantNodes: { A: [], B: [] },
    holdNodes: { A: [], B: [] },
    ceilings,
    theme: spec.theme,
    signs: spec.signs ?? [],
    doors, glass, ladders,
  };
}
