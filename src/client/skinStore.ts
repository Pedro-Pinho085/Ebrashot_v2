import { type SkinDef, isSkinId, skinById } from '../shared/skins';
import { WEAPONS, type WeaponId } from '../shared/weapons';
import { account } from './account';

/**
 * Carteira de pontos e skins do jogador.
 * Sem conta, fica no localStorage do navegador (quem mexer no armazenamento local consegue se dar pontos).
 * Com conta, pontos e skins ficam no servidor e as compras passam pela API (ver account.ts).
 */
export interface SkinWallet {
  points: number;
  owned: string[];
  /** skin equipada por arma */
  equip: Partial<Record<WeaponId, string>>;
  /** partidas já pagas (evita pagar duas vezes a mesma partida) */
  paid: string[];
}

const KEY = 'ebrashot.skins.v1';
const EMPTY: SkinWallet = { points: 150, owned: [], equip: {}, paid: [] };

/** Carteira atual: a da conta (servidor) se estiver logado, senão a deste navegador. */
export function loadWallet(): SkinWallet {
  const acc = account();
  if (acc) return { points: acc.points, owned: acc.owned.slice(), equip: { ...acc.equip }, paid: [] };
  return loadLocalWallet();
}

export function loadLocalWallet(): SkinWallet {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (o && typeof o === 'object') {
      const owned = Array.isArray(o.owned) ? o.owned.filter(isSkinId) : [];
      const equip: SkinWallet['equip'] = {};
      for (const [w, s] of Object.entries(o.equip ?? {})) if (w in WEAPONS && isSkinId(s) && owned.includes(s)) equip[w as WeaponId] = s;
      return {
        points: Number.isFinite(o.points) ? Math.max(0, Math.floor(o.points)) : EMPTY.points,
        owned, equip,
        paid: Array.isArray(o.paid) ? o.paid.filter((x: unknown) => typeof x === 'string').slice(-20) : [],
      };
    }
  } catch { /* storage indisponível */ }
  return { ...EMPTY, owned: [], equip: {}, paid: [] };
}

export function saveWallet(w: SkinWallet) {
  try { localStorage.setItem(KEY, JSON.stringify(w)); } catch { /* ignora */ }
}

export function buySkin(w: SkinWallet, skin: SkinDef): string | null {
  if (w.owned.includes(skin.id)) return 'Você já tem essa skin';
  if (w.points < skin.price) return 'Pontos insuficientes';
  w.points -= skin.price;
  w.owned.push(skin.id);
  saveWallet(w);
  return null;
}

/** Equipa (ou tira, com skin vazia) numa arma. */
export function equipSkin(w: SkinWallet, weapon: WeaponId, skin: string) {
  if (!skin) delete w.equip[weapon];
  else if (w.owned.includes(skin)) w.equip[weapon] = skin;
  saveWallet(w);
}

/** Credita os pontos de uma partida uma única vez. */
export function payMatch(w: SkinWallet, matchKey: string, points: number): boolean {
  if (w.paid.includes(matchKey)) return false;
  w.paid.push(matchKey);
  w.paid = w.paid.slice(-20);
  w.points += points;
  saveWallet(w);
  return true;
}

export const equippedSkin = (w: SkinWallet, weapon: WeaponId) => skinById(w.equip[weapon]);
