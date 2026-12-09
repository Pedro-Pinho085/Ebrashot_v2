/**
 * Skins de armas: acabamentos que recolorem as peças do modelo low poly.
 * Só visual: não mudam dano, recuo nem hitbox. Valem para qualquer arma de fogo.
 */

export type SkinKind = 'solid' | 'two' | 'camo' | 'stripes' | 'metal' | 'neon';

export interface SkinDef {
  id: string;
  name: string;
  /** preço em pontos */
  price: number;
  /** 0 comum · 1 rara · 2 épica · 3 lendária */
  tier: 0 | 1 | 2 | 3;
  kind: SkinKind;
  c: number[];
}

export const SKIN_TIERS = ['Comum', 'Rara', 'Épica', 'Lendária'] as const;

export const SKINS: SkinDef[] = [
  { id: 'areia', name: 'Areia do Sahel', price: 150, tier: 0, kind: 'solid', c: [0xc2a46e] },
  { id: 'mata', name: 'Mata Fechada', price: 200, tier: 0, kind: 'camo', c: [0x4b5a32, 0x2c3620, 0x7a744a] },
  { id: 'urbano', name: 'Concreto', price: 200, tier: 0, kind: 'camo', c: [0x6d7177, 0x3a3d42, 0xa2a6ab] },
  { id: 'grafite', name: 'Grafite', price: 250, tier: 0, kind: 'solid', c: [0x3b4048] },
  { id: 'artico', name: 'Ártico', price: 350, tier: 1, kind: 'camo', c: [0xe9eef1, 0xa9b5bd, 0x66737d] },
  { id: 'oceano', name: 'Maré Alta', price: 400, tier: 1, kind: 'two', c: [0x1d4e7a, 0x7fc3e0] },
  { id: 'carmesim', name: 'Carmesim', price: 450, tier: 1, kind: 'solid', c: [0x9b1b24] },
  { id: 'cerrado', name: 'Cerrado', price: 450, tier: 1, kind: 'stripes', c: [0xb5651d, 0x4e3b1f] },
  { id: 'tigre', name: 'Tigre', price: 700, tier: 2, kind: 'stripes', c: [0xe07a1c, 0x161616] },
  { id: 'ametista', name: 'Ametista', price: 750, tier: 2, kind: 'two', c: [0x4b1f73, 0xc59be8] },
  { id: 'neon', name: 'Neon Noturno', price: 800, tier: 2, kind: 'neon', c: [0x23f0c7] },
  { id: 'brasa', name: 'Brasa', price: 850, tier: 2, kind: 'neon', c: [0xff5a1f] },
  { id: 'canarinho', name: 'Canarinho', price: 1000, tier: 3, kind: 'two', c: [0x1f8a3a, 0xf2cf1a] },
  { id: 'cromo', name: 'Cromo Espelhado', price: 1300, tier: 3, kind: 'metal', c: [0xdfe4ea] },
  { id: 'ouro', name: 'Ouro Maciço', price: 1600, tier: 3, kind: 'metal', c: [0xd9a72b] },
];

const BY_ID = new Map(SKINS.map((s) => [s.id, s]));
export const skinById = (id: string | undefined | null) => (id ? BY_ID.get(id) : undefined);
export const isSkinId = (id: unknown): id is string => typeof id === 'string' && BY_ID.has(id);

const rgb = (c: number) => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
const hex = (r: number, g: number, b: number) =>
  (Math.round(Math.min(1, Math.max(0, r)) * 255) << 16) | (Math.round(Math.min(1, Math.max(0, g)) * 255) << 8) | Math.round(Math.min(1, Math.max(0, b)) * 255);
/** Escurece/clareia `c` mantendo o tom. */
const shade = (c: number, f: number) => { const [r, g, b] = rgb(c); return hex(r * f, g * f, b * f); };

type Part = 'dark' | 'light' | 'wood' | 'accent';
/** Classifica a cor original da peça: corpo escuro, metal claro, madeira/tecido ou detalhe (lente, mira...). */
function partOf(color: number): { part: Part; lum: number } {
  const [r, g, b] = rgb(color);
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const sat = Math.max(r, g, b) - Math.min(r, g, b);
  if (r > g && g >= b && sat > 0.12 && lum < 0.6) return { part: 'wood', lum };
  if (sat > 0.3) return { part: 'accent', lum };
  if (lum > 0.33) return { part: 'light', lum };
  return { part: 'dark', lum };
}

/**
 * Cor final de uma peça com a skin aplicada.
 * @param i índice da peça no modelo (gera camuflagem e listras estáveis sem textura)
 */
export function skinColor(skin: SkinDef, color: number, i: number): number {
  const { part, lum } = partOf(color);
  if (part === 'accent') return color;
  // variação de brilho herdada da peça original, para o modelo não virar um bloco chapado
  const f = 0.7 + Math.min(0.6, lum * 1.6);
  const [c0, c1 = c0, c2 = c1] = skin.c;
  switch (skin.kind) {
    case 'solid': return part === 'light' ? color : shade(c0, f);
    case 'two': return part === 'dark' ? shade(c0, f) : shade(c1, f);
    case 'camo': {
      if (part === 'light') return color;
      const h = ((i * 2654435761) >>> 0) % 7;
      return shade(h < 3 ? c0 : h < 5 ? c1 : c2, f);
    }
    case 'stripes': return part === 'light' ? color : shade(i % 3 === 0 ? c1 : c0, f);
    case 'metal': return shade(c0, 0.55 + lum * 0.9);
    case 'neon': return part === 'dark' ? (i % 4 === 0 ? c0 : shade(0x141518, f)) : c0;
  }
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
