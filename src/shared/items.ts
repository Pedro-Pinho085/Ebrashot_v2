/**
 * Inventário de cosméticos: pinturas de arma, facas, luvas, adesivos, grafites e kits de música.
 * Tudo só visual/sonoro. As regras ficam aqui para o servidor (contas) e o navegador (convidado) usarem as mesmas.
 *
 * Cada item comprado é único: desgaste (0 a 1) e semente (0–999) são sorteados na compra;
 * pinturas e facas podem vir com Contador (conta os abates feitos com o item).
 */
import { type SkinDef, SKINS, TIER_PRICE, RARITY_NAMES, isSkinId, skinById, skinsOfTier, wearName } from './skins';
import { WEAPONS, type WeaponId } from './weapons';

export type Rng = () => number;

// ------------------------------------------------------------------ facas (formas reais de lâmina, nomes genéricos)
export interface KnifeDef { id: string; name: string; price: number }
const K = (id: string, name: string, price = 2600): KnifeDef => ({ id: 'k-' + id, name, price });
export const KNIVES: KnifeDef[] = [
  K('baioneta', 'Baioneta'), K('combate', 'Baioneta de Combate', 3000), K('canivete', 'Canivete', 2200), K('gancho', 'Faca Gancho', 2000),
  K('karambit', 'Karambit', 3400), K('borboleta', 'Borboleta', 3400), K('caca', 'Faca de Caça', 2200), K('falcata', 'Falcata', 2000),
  K('bowie', 'Bowie', 2000), K('adaga', 'Adaga de Punho', 1800), K('navalha', 'Navalha', 1800), K('estilete', 'Estilete', 2600),
  K('garra', 'Garra', 3000), K('classica', 'Clássica', 2400), K('sobrevivencia', 'Sobrevivência', 2000), K('paracord', 'Paracord', 2000),
  K('esqueleto', 'Esqueleto', 3000), K('nomade', 'Nômade', 2200), K('tanto', 'Tanto', 2400),
];

// ------------------------------------------------------------------ luvas
export interface GloveDef {
  id: string; name: string; price: number;
  /** forma: dedos de fora, faixas enroladas, protetores grandes nos nós, punho longo */
  fingerless?: boolean; wraps?: boolean; armor?: boolean; longCuff?: boolean;
  /** cores-base (a pintura sorteada recobre a principal) */
  base: number; pad: number;
}
const G = (id: string, name: string, base: number, pad: number, o: Partial<GloveDef> = {}): GloveDef => ({ id: 'g-' + id, name, price: 2400, base, pad, ...o });
export const GLOVES: GloveDef[] = [
  G('esportiva', 'Esportiva', 0x2f6fd6, 0xf0f0f0, { price: 2800 }),
  G('motorista', 'De Motorista', 0x6b3e22, 0x3a2214, { fingerless: true }),
  G('faixas', 'Faixas', 0xd8d0bf, 0x9a8f7c, { wraps: true, fingerless: true, price: 1900 }),
  G('moto', 'Motociclista', 0x1e1f22, 0x8a8f96, { armor: true }),
  G('especialista', 'Especialista', 0x3e4a32, 0x22261d, { armor: true, longCuff: true, price: 2700 }),
  G('semdedos', 'Sem Dedos', 0x2a2c30, 0x45484d, { fingerless: true, price: 1900 }),
  G('couro', 'Couro Pesado', 0x8a5a2b, 0x5a3a1a, { longCuff: true }),
  G('anfibia', 'Anfíbia', 0x1b5e4a, 0x0e2f26, { armor: true, price: 2600 }),
];

// ------------------------------------------------------------------ adesivos e grafites (desenhados por código no cliente)
export type Emblem = 'skull' | 'star' | 'bolt' | 'crown' | 'heart' | 'target' | 'flame' | 'snow' | 'paw' | 'bird' | 'leaf' | 'dice' | 'pepper' | 'cup' | 'eye' | 'wave' | 'none';
export type StickerShape = 'circle' | 'shield' | 'star' | 'diamond' | 'banner' | 'hex';
export interface StickerDef {
  id: string; name: string; price: number;
  /** 0 papel · 1 holográfico · 2 brilhante · 3 dourado */
  fin: 0 | 1 | 2 | 3;
  shape: StickerShape; bg: string; fg: string; text: string; icon: Emblem;
}
const ST = (id: string, name: string, fin: StickerDef['fin'], shape: StickerShape, bg: string, fg: string, text: string, icon: Emblem): StickerDef =>
  ({ id: 's-' + id, name, fin, shape, bg, fg, text, icon, price: [60, 180, 260, 450][fin] });
export const STICKERS: StickerDef[] = [
  ST('ebrashot', 'Ebrashot', 0, 'banner', '#16181c', '#ffb020', 'EBRASHOT', 'none'),
  ST('gg', 'GG', 0, 'circle', '#1f8a3a', '#ffffff', 'GG', 'none'),
  ST('ace', 'Ace', 1, 'star', '#ffcc00', '#1b1b1b', 'ACE', 'star'),
  ST('clutch', 'Clutch', 2, 'shield', '#7b2ff7', '#ffffff', 'CLUTCH', 'bolt'),
  ST('namira', 'Na Mira', 0, 'circle', '#c62828', '#ffffff', '', 'target'),
  ST('eco', 'Round Eco', 0, 'hex', '#3d5a3d', '#d4f5c4', 'ECO', 'leaf'),
  ST('onca', 'Onça', 1, 'circle', '#e0a321', '#2a1a0c', '', 'paw'),
  ST('arara', 'Arara', 2, 'diamond', '#1565c0', '#ffeb3b', '', 'bird'),
  ST('tucano', 'Tucano', 0, 'circle', '#111111', '#ff9800', '', 'bird'),
  ST('raio', 'Raio', 0, 'diamond', '#263238', '#ffe082', '', 'bolt'),
  ST('coroa', 'Coroa', 3, 'shield', '#3b2a00', '#ffd54f', '', 'crown'),
  ST('fogo', 'Fogo', 1, 'circle', '#2b0a05', '#ff6d00', '', 'flame'),
  ST('gelo', 'Gelo', 1, 'hex', '#0d2b45', '#b3e5fc', '', 'snow'),
  ST('caveira', 'Caveira', 0, 'shield', '#1a1a1a', '#eeeeee', '', 'skull'),
  ST('coracao', 'Coração', 0, 'circle', '#ffffff', '#e53935', '', 'heart'),
  ST('estrela', 'Estrela Dourada', 3, 'star', '#5c4300', '#ffd700', '', 'star'),
  ST('dado', 'Sorte', 0, 'diamond', '#fafafa', '#212121', '', 'dice'),
  ST('pimenta', 'Pimenta', 2, 'circle', '#1b5e20', '#ff1744', '', 'pepper'),
  ST('cafe', 'Café', 0, 'hex', '#4e342e', '#ffe0b2', 'CAFÉ', 'cup'),
  ST('olho', 'Olho', 1, 'diamond', '#000000', '#00e5ff', '', 'eye'),
  ST('mar', 'Maré', 0, 'circle', '#0277bd', '#e1f5fe', '', 'wave'),
  ST('hs', 'Headshot', 2, 'banner', '#b71c1c', '#ffffff', 'HEADSHOT', 'skull'),
  ST('brasil', 'Brasil', 1, 'banner', '#1f8a3a', '#f2cf1a', 'BRASIL', 'star'),
  ST('ouro', 'Ebrashot Dourado', 3, 'banner', '#2b2000', '#ffd54f', 'EBRASHOT', 'crown'),
  // evento (só por fichas)
  ST('ev-ipe', 'Ipê', 2, 'circle', '#3e2a10', '#f5c518', '', 'leaf'),
  ST('ev-arara', 'Arara-azul', 1, 'shield', '#0d2a5c', '#4fc3f7', '', 'bird'),
];
export interface GraffitiDef { id: string; name: string; price: number; icon: Emblem; color: string; text: string }
const GR = (id: string, name: string, icon: Emblem, color: string, text = ''): GraffitiDef => ({ id: 'gr-' + id, name, icon, color, text, price: 150 });
export const GRAFFITI: GraffitiDef[] = [
  GR('gg', 'GG', 'none', '#4caf50', 'GG'), GR('caveira', 'Caveira', 'skull', '#eeeeee'), GR('coroa', 'Coroa', 'crown', '#ffd54f'),
  GR('raio', 'Raio', 'bolt', '#ffeb3b'), GR('coracao', 'Coração', 'heart', '#ff1744'), GR('alvo', 'Alvo', 'target', '#ff5252'),
  GR('fogo', 'Fogo', 'flame', '#ff6d00'), GR('onca', 'Pegada', 'paw', '#ffb300'), GR('ez', 'Fácil', 'none', '#00e5ff', 'EZ'),
  GR('tchau', 'Tchau', 'none', '#e040fb', 'TCHAU'), GR('olho', 'De Olho', 'eye', '#40c4ff'), GR('cafe', 'Pausa pro Café', 'cup', '#bcaaa4'),
  GR('ev-tucano', 'Tucano', 'bird', '#ff9800'),
];

// ------------------------------------------------------------------ kits de música (sintetizados no navegador)
export interface MusicDef { id: string; name: string; price: number; root: number; scale: number[]; wave: OscillatorType; tempo: number; bass: boolean }
const MU = (id: string, name: string, root: number, scale: number[], wave: OscillatorType, tempo: number, bass = true, price = 700): MusicDef => ({ id: 'm-' + id, name, root, scale, wave, tempo, bass, price });
export const MUSIC: MusicDef[] = [
  MU('padrao', 'Ebrashot', 220, [0, 3, 7, 10, 12], 'triangle', 1, true, 0),
  MU('samba', 'Batucada', 262, [0, 2, 4, 7, 9, 12], 'square', 1.35),
  MU('synth', 'Onda Retrô', 196, [0, 3, 5, 7, 10, 12], 'sawtooth', 1.1),
  MU('orquestra', 'Marcha', 175, [0, 4, 7, 11, 12], 'triangle', 0.85),
  MU('noturno', 'Noturno', 147, [0, 2, 3, 7, 8, 12], 'sine', 0.8, false),
  MU('forro', 'Sanfona', 233, [0, 2, 4, 5, 7, 9, 10, 12], 'square', 1.2, true, 900),
  MU('metal', 'Distorção', 165, [0, 1, 5, 7, 8, 12], 'sawtooth', 1.5, true, 900),
  MU('cristal', 'Cristal', 330, [0, 4, 7, 9, 12, 16], 'sine', 1.05, false, 900),
  MU('ev-viola', 'Viola Caipira', 196, [0, 2, 4, 5, 7, 9, 12], 'triangle', 0.95, true, 900),
];

// ------------------------------------------------------------------ catálogo
export type ItemKind = 'paint' | 'knife' | 'glove' | 'sticker' | 'graffiti' | 'music';
const KN = new Map(KNIVES.map((k) => [k.id, k]));
const GL = new Map(GLOVES.map((g) => [g.id, g]));
const STK = new Map(STICKERS.map((s) => [s.id, s]));
const GRF = new Map(GRAFFITI.map((g) => [g.id, g]));
const MUS = new Map(MUSIC.map((m) => [m.id, m]));
export const knifeById = (id: string | undefined) => (id ? KN.get(id) : undefined);
export const gloveById = (id: string | undefined) => (id ? GL.get(id) : undefined);
export const stickerById = (id: string | undefined) => (id ? STK.get(id) : undefined);
export const graffitiById = (id: string | undefined) => (id ? GRF.get(id) : undefined);
export const musicById = (id: string | undefined) => (id ? MUS.get(id) : undefined);

export function kindOf(d: string): ItemKind | null {
  if (isSkinId(d)) return 'paint';
  if (KN.has(d)) return 'knife';
  if (GL.has(d)) return 'glove';
  if (STK.has(d)) return 'sticker';
  if (GRF.has(d)) return 'graffiti';
  if (MUS.has(d)) return 'music';
  return null;
}

/** Pinturas que podem sair numa faca ou numa luva ('' = sem pintura, aço/couro original). */
export const KNIFE_FINISHES = ['', 'tigre', 'crepusculo', 'tempera', 'cromo', 'marmore', 'dragao', 'nebulosa', 'esmeralda', 'rubi', 'ouro', 'lagoa', 'mata', 'urbano', 'onca', 'aurora', 'magma', 'cobalto', 'topografia', 'pixel'];
export const GLOVE_FINISHES = ['mata', 'artico', 'carmesim', 'cerrado', 'tigre', 'ametista', 'oceano', 'tempestade', 'canarinho', 'onca', 'pixel', 'neon', 'topografia', 'mangue'];

// ------------------------------------------------------------------ itens
export interface Item {
  /** id único */
  u: string;
  /** definição: id da pintura, faca (k-), luva (g-), adesivo (s-), grafite (gr-) ou kit (m-) */
  d: string;
  /** pintura da faca/luva */
  f?: string;
  /** desgaste 0..1 e semente 0..999 */
  w?: number; s?: number;
  /** contador de abates (ausente = sem contador) */
  c?: number;
  /** adesivos aplicados (até 4 posições; '' = vazio) */
  st?: string[];
}
export interface Loadout { w: Partial<Record<WeaponId, string>>; knife?: string; gloves?: string; music?: string; graffiti?: string }
export interface Inventory { items: Item[]; loadout: Loadout }
export const MAX_ITEMS = 300;
export const COUNTER_MULT = 1.6;

export const emptyInventory = (): Inventory => ({ items: [], loadout: { w: {} } });

export function newUid(rng: Rng) {
  let s = '';
  for (let i = 0; i < 10; i++) s += 'abcdefghijkmnopqrstuvwxyz23456789'[Math.floor(rng() * 33)];
  return s;
}

/** Preço de compra de uma definição (com ou sem contador). */
export function priceOf(d: string, counter = false): number {
  const k = kindOf(d);
  let p = 0;
  if (k === 'paint') p = skinById(d)!.price;
  else if (k === 'knife') p = KN.get(d)!.price;
  else if (k === 'glove') p = GL.get(d)!.price;
  else if (k === 'sticker') p = STK.get(d)!.price;
  else if (k === 'graffiti') p = GRF.get(d)!.price;
  else if (k === 'music') p = MUS.get(d)!.price;
  if (counter && (k === 'paint' || k === 'knife')) p = Math.round(p * COUNTER_MULT);
  return p;
}

/** Quanto o item vale para revender (40% do preço; desgaste baixo e semente rara valem mais). */
export function itemValue(it: Item): number {
  let v = priceOf(it.d, it.c !== undefined) * 0.4;
  if (it.w !== undefined) v *= 1.25 - it.w * 0.5;
  if (it.f) v *= 1.2;
  return Math.max(1, Math.round(v));
}

export function rarityOf(it: Item): number {
  const k = kindOf(it.d);
  if (k === 'knife' || k === 'glove') return 6;
  if (k === 'paint') return skinById(it.d)!.tier;
  if (k === 'sticker') return 1 + STK.get(it.d)!.fin;
  return 1;
}

/** Nome completo: "Karambit | Tempera (Pouco usada)". */
export function itemName(it: Item, weapon?: WeaponId): string {
  const k = kindOf(it.d);
  const tag = it.c !== undefined ? 'Contador ' : '';
  const wear = it.w !== undefined && (k === 'paint' || it.f || k === 'glove') ? ` (${wearName(it.w)})` : '';
  if (k === 'paint') return `${tag}${weapon ? WEAPONS[weapon].name + ' | ' : ''}${skinById(it.d)!.name}${wear}`;
  if (k === 'knife') return `★ ${tag}${KN.get(it.d)!.name}${it.f ? ' | ' + skinById(it.f)!.name : ''}${wear}`;
  if (k === 'glove') return `★ Luvas ${GL.get(it.d)!.name}${it.f ? ' | ' + skinById(it.f)!.name : ''}${wear}`;
  if (k === 'sticker') { const s = STK.get(it.d)!; return `Adesivo | ${s.name}${s.fin ? ' (' + ['', 'Holo', 'Brilhante', 'Dourado'][s.fin] + ')' : ''}`; }
  if (k === 'graffiti') return `Grafite | ${GRF.get(it.d)!.name}`;
  if (k === 'music') return `Kit de Música | ${MUS.get(it.d)!.name}`;
  return it.d;
}

const roll = (rng: Rng, range: [number, number] = [0, 1]) => +(range[0] + Math.pow(rng(), 1.35) * (range[1] - range[0])).toFixed(4);

/** Cria um item novo da definição (sorteia desgaste, semente e, em facas/luvas, a pintura). */
export function makeItem(d: string, rng: Rng, counter = false): Item | null {
  const k = kindOf(d);
  if (!k) return null;
  const it: Item = { u: newUid(rng), d };
  if (k === 'paint') { it.w = roll(rng, skinById(d)!.wear); it.s = Math.floor(rng() * 1000); }
  if (k === 'knife') {
    const f = KNIFE_FINISHES[Math.floor(rng() * KNIFE_FINISHES.length)];
    if (f) { it.f = f; it.w = roll(rng, skinById(f)!.wear); }
    it.s = Math.floor(rng() * 1000);
  }
  if (k === 'glove') { it.f = GLOVE_FINISHES[Math.floor(rng() * GLOVE_FINISHES.length)]; it.w = roll(rng, [0.06, 0.8]); it.s = Math.floor(rng() * 1000); }
  if (counter && (k === 'paint' || k === 'knife')) it.c = 0;
  if (k === 'paint') it.st = ['', '', '', ''];
  return it;
}

// ------------------------------------------------------------------ operações (retornam mensagem de erro ou null)
/** Itens do evento: só por fichas (ids com "ev-" ou pintura marcada). */
export const isEventDef = (d: string) => d.includes('ev-') || !!skinById(d)?.ev;

/** Entrega um item sem cobrar pontos (recompensa do evento). */
export function invGrant(inv: Inventory, d: string, rng: Rng): Item | string {
  if (inv.items.length >= MAX_ITEMS) return 'Inventário cheio (venda alguns itens)';
  const it = makeItem(d, rng);
  if (!it) return 'Item inválido';
  inv.items.push(it);
  return it;
}

export function invBuy(inv: Inventory, points: number, d: string, rng: Rng, counter = false): { item: Item; cost: number } | string {
  const k = kindOf(d);
  if (!k) return 'Item inválido';
  if (isEventDef(d)) return 'Esse item só sai no evento';
  if (k === 'music' && inv.items.some((x) => x.d === d)) return 'Você já tem esse kit';
  if (k === 'graffiti' && inv.items.some((x) => x.d === d)) return 'Você já tem esse grafite';
  if (inv.items.length >= MAX_ITEMS) return 'Inventário cheio (venda alguns itens)';
  const cost = priceOf(d, counter);
  if (points < cost) return 'Pontos insuficientes';
  const item = makeItem(d, rng, counter)!;
  inv.items.push(item);
  return { item, cost };
}

/** Desequipa o item de onde estiver. */
function unequipAll(inv: Inventory, u: string) {
  for (const [w, x] of Object.entries(inv.loadout.w)) if (x === u) delete inv.loadout.w[w as WeaponId];
  for (const s of ['knife', 'gloves', 'music', 'graffiti'] as const) if (inv.loadout[s] === u) delete inv.loadout[s];
}

export function invSell(inv: Inventory, u: string): number | string {
  const i = inv.items.findIndex((x) => x.u === u);
  if (i < 0) return 'Item não encontrado';
  const v = itemValue(inv.items[i]);
  unequipAll(inv, u);
  inv.items.splice(i, 1);
  return v;
}

export type EquipSlot = WeaponId | 'knife' | 'gloves' | 'music' | 'graffiti';
export function isEquipSlot(s: unknown): s is EquipSlot {
  return typeof s === 'string' && (s === 'knife' || s === 'gloves' || s === 'music' || s === 'graffiti' || (s in WEAPONS && WEAPONS[s as WeaponId].slot <= 1 && WEAPONS[s as WeaponId].cls !== 'shield'));
}

/** Equipa (uid vazio tira). Pinturas valem em qualquer arma de fogo, uma arma por item. */
export function invEquip(inv: Inventory, slot: EquipSlot, u: string): string | null {
  if (!isEquipSlot(slot)) return 'Lugar inválido';
  if (!u) { if (slot === 'knife' || slot === 'gloves' || slot === 'music' || slot === 'graffiti') delete inv.loadout[slot]; else delete inv.loadout.w[slot]; return null; }
  const it = inv.items.find((x) => x.u === u);
  if (!it) return 'Item não encontrado';
  const k = kindOf(it.d);
  const want = slot === 'knife' ? 'knife' : slot === 'gloves' ? 'glove' : slot === 'music' ? 'music' : slot === 'graffiti' ? 'graffiti' : 'paint';
  if (k !== want) return 'Esse item não vai aí';
  if (want === 'paint') { for (const [w, x] of Object.entries(inv.loadout.w)) if (x === u) delete inv.loadout.w[w as WeaponId]; inv.loadout.w[slot as WeaponId] = u; }
  else inv.loadout[slot as 'knife' | 'gloves' | 'music' | 'graffiti'] = u;
  return null;
}

/** Cola um adesivo (o adesivo é consumido). */
export function invApplySticker(inv: Inventory, u: string, stickerUid: string, pos: number): string | null {
  const it = inv.items.find((x) => x.u === u);
  const sk = inv.items.findIndex((x) => x.u === stickerUid);
  if (!it || kindOf(it.d) !== 'paint') return 'Escolha uma pintura de arma';
  if (sk < 0 || kindOf(inv.items[sk].d) !== 'sticker') return 'Adesivo não encontrado';
  if (!Number.isInteger(pos) || pos < 0 || pos > 3) return 'Posição inválida';
  it.st = (it.st ?? ['', '', '', '']).slice(0, 4);
  while (it.st.length < 4) it.st.push('');
  if (it.st[pos]) return 'Já tem um adesivo nessa posição (raspe antes)';
  it.st[pos] = inv.items[sk].d;
  inv.items.splice(sk, 1);
  return null;
}

/** Raspa (remove e destrói) o adesivo de uma posição. */
export function invScrape(inv: Inventory, u: string, pos: number): string | null {
  const it = inv.items.find((x) => x.u === u);
  if (!it?.st?.[pos]) return 'Não há adesivo aí';
  it.st[pos] = '';
  return null;
}

/**
 * Contrato de troca: 10 pinturas da mesma raridade (até Secreta) viram 1 pintura da raridade seguinte.
 * O desgaste do resultado é a média dos 10; se todos tinham Contador, o resultado também tem.
 */
export const TRADE_UP_N = 10;
export function invTradeUp(inv: Inventory, uids: string[], rng: Rng): Item | string {
  if (!Array.isArray(uids) || uids.length !== TRADE_UP_N || new Set(uids).size !== TRADE_UP_N) return `Escolha ${TRADE_UP_N} pinturas diferentes`;
  const list = uids.map((u) => inv.items.find((x) => x.u === u));
  if (list.some((x) => !x || kindOf(x.d) !== 'paint')) return 'Só pinturas de arma entram no contrato';
  const tiers = new Set(list.map((x) => skinById(x!.d)!.tier));
  if (tiers.size !== 1) return 'Todas precisam ser da mesma raridade';
  const tier = [...tiers][0];
  if (tier >= 5) return `${RARITY_NAMES[tier]} é a raridade máxima do contrato`;
  const pool = skinsOfTier(tier + 1);
  const def: SkinDef = pool[Math.floor(rng() * pool.length)];
  const avg = list.reduce((s, x) => s + (x!.w ?? 0.2), 0) / TRADE_UP_N;
  const [a, b] = def.wear ?? [0, 1];
  const out: Item = { u: newUid(rng), d: def.id, w: +(a + avg * (b - a)).toFixed(4), s: Math.floor(rng() * 1000), st: ['', '', '', ''] };
  if (list.every((x) => x!.c !== undefined)) out.c = 0;
  for (const u of uids) unequipAll(inv, u);
  inv.items = inv.items.filter((x) => !uids.includes(x.u));
  inv.items.push(out);
  return out;
}

/** Soma abates aos contadores dos itens equipados (armas: abates por arma; faca: abates de faca). */
export function invAddKills(inv: Inventory, byWeapon: Partial<Record<string, number>>) {
  for (const [w, n] of Object.entries(byWeapon)) {
    if (!n || n < 0) continue;
    const u = w === 'knife' ? inv.loadout.knife : inv.loadout.w[w as WeaponId];
    const it = u ? inv.items.find((x) => x.u === u) : undefined;
    if (it && it.c !== undefined) it.c = Math.min(999999, it.c + Math.min(n, 200));
  }
}

// ------------------------------------------------------------------ texto compacto que vai na rede ("spec")
/**
 * Pintura: "tigre@0.123@456#12+s-ace,,s-gg,"   (desgaste, semente, contador opcional, adesivos opcionais)
 * Faca:    "k-karambit/tigre@0.1@45#3"         (ou só "k-karambit")
 * Luva:    "g-moto/carmesim@0.2@7"
 */
export function paintSpec(p: string, w = 0, s = 0, c?: number, st?: string[]) {
  let out = `${p}@${(+w).toFixed(3)}@${Math.floor(s)}`;
  if (c !== undefined) out += `#${Math.floor(c)}`;
  if (st && st.some(Boolean)) out += '+' + st.slice(0, 4).join(',');
  return out;
}
export function specOfItem(it: Item): string {
  const k = kindOf(it.d);
  if (k === 'paint') return paintSpec(it.d, it.w, it.s, it.c, it.st);
  if (k === 'knife') return it.f ? `${it.d}/${paintSpec(it.f, it.w, it.s, it.c)}` : it.d + (it.c !== undefined ? `/@0@${it.s ?? 0}#${it.c}` : '');
  if (k === 'glove') return `${it.d}/${paintSpec(it.f ?? GLOVE_FINISHES[0], it.w, it.s)}`;
  return it.d;
}

export interface ParsedSpec {
  base?: string; // k-... ou g-...
  paint?: SkinDef; wear: number; seed: number; count?: number; stickers: string[];
}
/** Lê um spec; ids desconhecidos são descartados. Retorna null se nada valer. */
export function parseSpec(spec: string | undefined | null): ParsedSpec | null {
  if (!spec || typeof spec !== 'string' || spec.length > 200) return null;
  let rest = spec;
  const out: ParsedSpec = { wear: 0, seed: 0, stickers: [] };
  const slash = rest.indexOf('/');
  const head = slash >= 0 ? rest.slice(0, slash) : rest;
  if (KN.has(head) || GL.has(head)) { out.base = head; rest = slash >= 0 ? rest.slice(slash + 1) : ''; }
  if (rest) {
    const plus = rest.indexOf('+');
    if (plus >= 0) { out.stickers = rest.slice(plus + 1).split(',').slice(0, 4).map((x) => (STK.has(x) ? x : '')); rest = rest.slice(0, plus); }
    const hash = rest.indexOf('#');
    if (hash >= 0) { const n = Number(rest.slice(hash + 1)); if (Number.isFinite(n) && n >= 0) out.count = Math.min(999999, Math.floor(n)); rest = rest.slice(0, hash); }
    const [p, w, s] = rest.split('@');
    if (isSkinId(p)) out.paint = skinById(p);
    const wn = Number(w), sn = Number(s);
    if (Number.isFinite(wn)) out.wear = Math.min(1, Math.max(0, wn));
    if (Number.isFinite(sn)) out.seed = Math.min(999, Math.max(0, Math.floor(sn)));
  }
  if (!out.base && !out.paint) return null;
  return out;
}
/** Normaliza um spec vindo de fora (convidados mandam o próprio). */
export function sanitizeSpec(spec: unknown): string {
  const p = parseSpec(typeof spec === 'string' ? spec : '');
  if (!p) return '';
  const body = p.paint ? paintSpec(p.paint.id, p.wear, p.seed, p.count, p.stickers) : p.count !== undefined ? `@0@${p.seed}#${p.count}` : '';
  return p.base ? (body ? `${p.base}/${body}` : p.base) : body;
}

/** O que o jogador leva para a partida. */
export interface LoadoutSpecs { skins: Record<string, string>; knife: string; gloves: string; music: string; graffiti: string }
export function loadoutSpecs(inv: Inventory): LoadoutSpecs {
  const find = (u?: string) => (u ? inv.items.find((x) => x.u === u) : undefined);
  const skins: Record<string, string> = {};
  for (const [w, u] of Object.entries(inv.loadout.w)) { const it = find(u); if (it) skins[w] = specOfItem(it); }
  const kn = find(inv.loadout.knife), gl = find(inv.loadout.gloves), mu = find(inv.loadout.music), gr = find(inv.loadout.graffiti);
  return { skins, knife: kn ? specOfItem(kn) : '', gloves: gl ? specOfItem(gl) : '', music: mu?.d ?? '', graffiti: gr?.d ?? '' };
}

// ------------------------------------------------------------------ validação (armazenamento local e servidor)
export function sanitizeItem(x: unknown): Item | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  if (typeof o.u !== 'string' || !/^[a-z0-9]{4,16}$/.test(o.u) || typeof o.d !== 'string') return null;
  const k = kindOf(o.d);
  if (!k) return null;
  const it: Item = { u: o.u, d: o.d };
  const num = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined);
  if (k === 'paint' || k === 'knife' || k === 'glove') { it.w = num(o.w, 0, 1); it.s = num(o.s, 0, 999); if (it.s !== undefined) it.s = Math.floor(it.s); }
  if ((k === 'knife' || k === 'glove') && typeof o.f === 'string' && isSkinId(o.f)) it.f = o.f;
  if (k === 'glove' && !it.f) it.f = GLOVE_FINISHES[0];
  if ((k === 'paint' || k === 'knife') && typeof o.c === 'number') it.c = Math.max(0, Math.floor(num(o.c, 0, 999999)!));
  if (k === 'paint') it.st = Array.isArray(o.st) ? [0, 1, 2, 3].map((i) => (typeof o.st![i as never] === 'string' && STK.has(o.st![i as never]) ? (o.st as string[])[i] : '')) : ['', '', '', ''];
  for (const key of Object.keys(it) as (keyof Item)[]) if (it[key] === undefined) delete it[key];
  return it;
}
export function sanitizeInventory(raw: unknown): Inventory {
  const inv = emptyInventory();
  if (!raw || typeof raw !== 'object') return inv;
  const o = raw as { items?: unknown; loadout?: Record<string, unknown> };
  const seen = new Set<string>();
  for (const x of Array.isArray(o.items) ? o.items.slice(0, MAX_ITEMS) : []) { const it = sanitizeItem(x); if (it && !seen.has(it.u)) { seen.add(it.u); inv.items.push(it); } }
  const l = o.loadout ?? {};
  for (const [w, u] of Object.entries((l.w as Record<string, unknown>) ?? {})) if (typeof u === 'string' && isEquipSlot(w)) invEquip(inv, w, u);
  for (const s of ['knife', 'gloves', 'music', 'graffiti'] as const) if (typeof l[s] === 'string') invEquip(inv, s, l[s] as string);
  return inv;
}

/** Migra a carteira antiga (lista de skins compradas + uma skin por arma) para itens. */
export function migrateOldSkins(owned: string[], equip: Partial<Record<string, string>>, rng: Rng): Inventory {
  const inv = emptyInventory();
  const byId = new Map<string, string>();
  for (const id of owned) if (isSkinId(id) && !byId.has(id)) { const it = makeItem(id, rng)!; it.w = Math.min(it.w ?? 0, 0.06); inv.items.push(it); byId.set(id, it.u); }
  for (const [w, id] of Object.entries(equip)) { const u = id ? byId.get(id) : undefined; if (u && isEquipSlot(w)) { inv.loadout.w[w as WeaponId] = u; } }
  return inv;
}

export { SKINS, RARITY_NAMES, TIER_PRICE };
