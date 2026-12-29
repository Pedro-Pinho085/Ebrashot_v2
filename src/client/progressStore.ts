import { type MatchInfo, type Progress, applyMatch, eventBuy, progressSummary, rollProgress, sanitizeProgress } from '../shared/progress';
import { invGrant } from '../shared/items';
import * as Acc from './account';
import { type SkinWallet, loadWallet, saveWallet } from './skinStore';

// Progresso (nível, medalhas, evento). Sem conta fica no navegador; com conta vem do perfil do servidor.
const KEY = 'ebrashot.prog.v1';

export function loadProgress(): Progress {
  const a = Acc.account();
  if (a?.prog) { const p = sanitizeProgress(a.prog); rollProgress(p); return p; }
  try { return sanitizeProgress(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return sanitizeProgress(null); }
}
function saveLocal(p: Progress) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* */ } }

/** Convidado: aplica a partida aqui mesmo e credita os pontos de nível na carteira local. */
export function applyLocalMatch(info: MatchInfo, wallet: SkinWallet): string[] {
  const p = loadProgress();
  const r = applyMatch(p, info);
  saveLocal(p);
  if (r.reward) { wallet.points += r.reward; saveWallet(wallet); }
  return progressSummary(r, p);
}

/** Troca fichas por um item do evento. */
export async function buyEventItem(d: string): Promise<string> {
  if (Acc.account()) { await Acc.eventBuyOnline(d); return 'ok'; }
  const p = loadProgress();
  const w = loadWallet();
  const r = eventBuy(p, d);
  if (typeof r === 'string') throw new Error(r);
  const it = invGrant(w.inv, d, Math.random);
  if (typeof it === 'string') throw new Error(it);
  saveLocal(p); saveWallet(w);
  return 'ok';
}
