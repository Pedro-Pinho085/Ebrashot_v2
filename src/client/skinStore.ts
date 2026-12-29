import {
  type EquipSlot, type Inventory, type Item, type LoadoutSpecs,
  invAddKills, invApplySticker, invBuy, invEquip, invScrape, invSell, invTradeUp, loadoutSpecs, migrateOldSkins, sanitizeInventory,
} from '../shared/items';
import * as Acc from './account';

/**
 * Carteira de pontos e inventário de cosméticos.
 * Sem conta, fica no localStorage do navegador (quem mexer no armazenamento local consegue se dar pontos).
 * Com conta, pontos e itens ficam no servidor e toda operação passa pela API (o sorteio é feito lá).
 */
export interface SkinWallet {
  points: number;
  inv: Inventory;
  /** partidas já pagas (evita pagar duas vezes a mesma partida) */
  paid: string[];
}

const KEY = 'ebrashot.inv.v2';
const OLD_KEY = 'ebrashot.skins.v1';

/** Carteira atual: a da conta (servidor) se estiver logado, senão a deste navegador. */
export function loadWallet(): SkinWallet {
  const acc = Acc.account();
  if (acc) return { points: acc.points, inv: sanitizeInventory(acc.inv), paid: [] };
  return loadLocalWallet();
}

export function loadLocalWallet(): SkinWallet {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (o && typeof o === 'object') {
      return {
        points: Number.isFinite(o.points) ? Math.max(0, Math.floor(o.points)) : 150,
        inv: sanitizeInventory(o.inv),
        paid: Array.isArray(o.paid) ? o.paid.filter((x: unknown) => typeof x === 'string').slice(-20) : [],
      };
    }
    // carteira antiga (só skins compradas): vira itens novos com desgaste mínimo
    const old = JSON.parse(localStorage.getItem(OLD_KEY) ?? 'null');
    if (old && typeof old === 'object') {
      const w: SkinWallet = {
        points: Number.isFinite(old.points) ? Math.max(0, Math.floor(old.points)) : 150,
        inv: migrateOldSkins(Array.isArray(old.owned) ? old.owned : [], old.equip ?? {}, Math.random),
        paid: [],
      };
      saveWallet(w);
      return w;
    }
  } catch { /* storage indisponível */ }
  return { points: 150, inv: { items: [], loadout: { w: {} } }, paid: [] };
}

export function saveWallet(w: SkinWallet) {
  if (Acc.account()) return; // com conta, quem guarda é o servidor
  try { localStorage.setItem(KEY, JSON.stringify(w)); } catch { /* ignora */ }
}

function syncFromAccount(w: SkinWallet) {
  const a = Acc.account();
  if (a) { w.points = a.points; w.inv = sanitizeInventory(a.inv); }
}

/** Compra (o desgaste e a semente são sorteados). Devolve o item novo ou lança erro com a mensagem. */
export async function walletBuy(w: SkinWallet, def: string, counter = false): Promise<Item> {
  if (Acc.account()) { const r = await Acc.invApi<{ item: Item }>('buy', { def, counter }); syncFromAccount(w); return r.item; }
  const r = invBuy(w.inv, w.points, def, Math.random, counter);
  if (typeof r === 'string') throw new Error(r);
  w.points -= r.cost;
  saveWallet(w);
  return r.item;
}

export async function walletSell(w: SkinWallet, uid: string): Promise<number> {
  if (Acc.account()) { const r = await Acc.invApi<{ gain: number }>('sell', { uid }); syncFromAccount(w); return r.gain; }
  const r = invSell(w.inv, uid);
  if (typeof r === 'string') throw new Error(r);
  w.points += r;
  saveWallet(w);
  return r;
}

export async function walletEquip(w: SkinWallet, slot: EquipSlot, uid: string): Promise<void> {
  if (Acc.account()) { await Acc.invApi('equip', { slot, uid }); syncFromAccount(w); return; }
  const e = invEquip(w.inv, slot, uid);
  if (e) throw new Error(e);
  saveWallet(w);
}

export async function walletSticker(w: SkinWallet, uid: string, sticker: string, pos: number): Promise<void> {
  if (Acc.account()) { await Acc.invApi('sticker', { uid, sticker, pos }); syncFromAccount(w); return; }
  const e = invApplySticker(w.inv, uid, sticker, pos);
  if (e) throw new Error(e);
  saveWallet(w);
}

export async function walletScrape(w: SkinWallet, uid: string, pos: number): Promise<void> {
  if (Acc.account()) { await Acc.invApi('scrape', { uid, pos }); syncFromAccount(w); return; }
  const e = invScrape(w.inv, uid, pos);
  if (e) throw new Error(e);
  saveWallet(w);
}

export async function walletTradeUp(w: SkinWallet, uids: string[]): Promise<Item> {
  if (Acc.account()) { const r = await Acc.invApi<{ item: Item }>('tradeup', { uids }); syncFromAccount(w); return r.item; }
  const r = invTradeUp(w.inv, uids, Math.random);
  if (typeof r === 'string') throw new Error(r);
  saveWallet(w);
  return r;
}

/** Credita os pontos (e os abates dos contadores) de uma partida uma única vez. Só para convidado. */
export function payMatch(w: SkinWallet, matchKey: string, points: number, kills?: Partial<Record<string, number>>): boolean {
  if (w.paid.includes(matchKey)) return false;
  w.paid.push(matchKey);
  w.paid = w.paid.slice(-20);
  w.points += points;
  if (kills) invAddKills(w.inv, kills);
  saveWallet(w);
  return true;
}

export const walletSpecs = (w: SkinWallet): LoadoutSpecs => loadoutSpecs(w.inv);
