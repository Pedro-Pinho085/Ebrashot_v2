import './style.css';
import { GameAudio } from './audio';
import { createCrosshairEditor } from './crosshairEditor';
import type { Game } from './game';
import { openHudEditor } from './hud/hudEditor';
import { isTouch, requestGyroPermission } from './input/input';
import { type Action, BIND_GROUPS, keyLabel, resolveBinds } from './input/binds';
import { MenuScene } from './menuScene';
import { loadWallet, walletBuy, walletEquip, walletScrape, walletSell, walletSpecs, walletSticker, walletTradeUp } from './skinStore';
import { emblemDataURL } from './render/decals';
import * as Acc from './account';
import { canLockKeys, enterGameFullscreen, exitGameFullscreen, guardUnload } from './keyGuard';
import { PLACEMENT, TIERS, UNRANKED, tierColor, tierIndex } from '../shared/ranks';
import {
  COIN_TIERS, EVENT_SHOP, MAX_LEVEL, MEDAL_COLORS, MEDAL_NAMES, WEEKLY_BONUS, XP_PER_LEVEL, coinTier, isoWeek, missionById, seasonName,
} from '../shared/progress';
import { buyEventItem, loadProgress } from './progressStore';
import { fmtTime } from '../shared/coop';
import { RARITY_COLORS, RARITY_NAMES, SKINS, skinById } from '../shared/skins';
import {
  COUNTER_MULT, type EquipSlot, GLOVES, GRAFFITI, type Item, type ItemKind, KNIVES, MUSIC, STICKERS, TRADE_UP_N,
  isEventDef, itemName, itemValue, kindOf, paintSpec, priceOf, rarityOf, specOfItem, stickerById,
} from '../shared/items';
import {
  type Connection, SquadSession, WsConnection, defaultServerUrl, listRooms, loadRejoin, normalizeSquadCode, saveRejoin, squadInviteUrl,
} from './net';
import type { Team } from '../shared/constants';
import type { SquadState, SquadTeam } from '../shared/protocol';
import { SHOP, type WeaponId, WEAPONS } from '../shared/weapons';
import { MAP_LIST, type MapId } from '../shared/maps';
import { MODES, MODE_GROUPS, MODE_LIST, type ModeId } from '../shared/modes';
import { hideVeto, localVeto, showVeto } from './vetoUi';

const modeName = (id: ModeId) => MODES[id]?.name ?? id;
const mapName = (id: MapId) => MAP_LIST.find((m) => m.id === id)?.name ?? id;
import { type GfxPreset, GFX_CORE_KEYS, type Settings, applyGfxPreset, loadSettings, saveSettings } from './settings';

const settings: Settings = loadSettings();
const audio = new GameAudio();
const syncAudio = () => audio.setMix({ master: settings.volume, sfx: settings.volSfx, ui: settings.volUi, music: settings.volMusic, ambience: settings.volAmb, hrtf: settings.hrtf });
syncAudio();
let game: Game | null = null;
let squad: SquadSession | null = null;

const app = document.getElementById('app')!;
const menu = document.getElementById('menu')!;

const TITLES: Record<string, string> = {
  'scr-main': 'Início', 'scr-skins': 'Inventário', 'scr-account': 'Conta & Ranking', 'scr-career': 'Carreira', 'scr-play': 'Jogar', 'scr-squad': 'Squad', 'scr-crosshair': 'Mira', 'scr-settings': 'Configurações', 'scr-loading': '',
};
let current = 'scr-main';
let xhBack = 'scr-main';

function show(id: string) {
  if (id === 'scr-crosshair' && current !== 'scr-crosshair') xhBack = current === 'scr-settings' ? 'scr-settings' : 'scr-main';
  current = id;
  if (id === 'scr-crosshair') xhEditor.show(); else xhEditor.hide();
  menu.querySelectorAll<HTMLElement>('.screen').forEach((s) => s.classList.toggle('on', s.id === id));
  const navActive = id === 'scr-squad' ? 'scr-play' : id;
  menu.querySelectorAll<HTMLElement>('.topnav [data-go]').forEach((b) => b.classList.toggle('on', b.dataset.go === navActive));
  menu.dataset.screen = id;
  if (id === 'scr-account') openAccount();
  if (id === 'scr-career') renderCareer();
  const t = menu.querySelector('.tb-title');
  if (t) t.textContent = TITLES[id] ?? '';
  const nm = menu.querySelector('.tb-name');
  if (nm) nm.textContent = Acc.account()?.name ?? (settings.name || 'Jogador');
  fillSettings();
  menu.classList.add('on');
  syncScene();
}

// ----------------------------------------------------------- personagem 3D do menu
/** Todas as armas de fogo que o time pode comprar (rifles primeiro), mais a faca. */
const agentList = (t: Team): WeaponId[] => {
  const order = ['rifle', 'sniper', 'smg', 'shotgun', 'lmg', 'pistol'];
  const guns = SHOP.filter((s) => s.id in WEAPONS && (!s.team || s.team === t)).map((s) => s.id as WeaponId)
    .filter((id) => order.includes(WEAPONS[id].cls))
    .sort((a, b) => order.indexOf(WEAPONS[a].cls) - order.indexOf(WEAPONS[b].cls));
  const lead: WeaponId = t === 'T' ? 'ak47' : 'm4a1';
  return [lead, ...guns.filter((g) => g !== lead), 'knife'];
};
const AGENT_WEAPONS: Record<Team, WeaponId[]> = { T: agentList('T'), CT: agentList('CT') };
const SWAP: Partial<Record<WeaponId, WeaponId>> = { ak47: 'm4a1', m4a1: 'ak47', glock: 'usp', usp: 'glock' };
let menuScene: MenuScene | null = null;
let sceneFailed = false;

/** Liga a cena 3D só quando o menu principal está à mostra (nunca durante a partida). */
function syncScene() {
  const want = menu.classList.contains('on') && !menu.classList.contains('ingame') && !game;
  if (want && !menuScene && !sceneFailed) {
    try { menuScene = new MenuScene(document.getElementById('menu-3d') as HTMLCanvasElement, settings); }
    catch { sceneFailed = true; menu.classList.add('no3d'); }
  }
  if (!menuScene) return;
  if (want) { applyAgent(); menuScene.start(); } else menuScene.stop();
}

function applyAgent() {
  const team = settings.menuTeam;
  if (!AGENT_WEAPONS[team].includes(settings.menuWeapon)) settings.menuWeapon = SWAP[settings.menuWeapon] ?? AGENT_WEAPONS[team][0];
  menuScene?.setLook(team, settings.menuWeapon, skinPreview ?? equippedSpec(settings.menuWeapon));
  renderSkins();
  menu.querySelectorAll<HTMLElement>('[data-agent]').forEach((b) => b.classList.toggle('on', b.dataset.agent === team));
  const wn = menu.querySelector('.ag-wname');
  if (wn) wn.textContent = WEAPONS[settings.menuWeapon].name;
  const tn = menu.querySelector('.ag-team');
  if (tn) tn.textContent = team === 'T' ? 'Terrorista' : 'Contra-Terrorista';
  menu.querySelector('.agent')?.setAttribute('data-team', team);
}

// ----------------------------------------------------------- inventário (loja, itens, contrato de troca)
let wallet = loadWallet();
/** spec que o jogador está só olhando no personagem (ainda não comprou/equipou) */
let skinPreview: string | null = null;
let invTab: 'shop' | 'inv' | 'trade' = 'shop';
let invCat: ItemKind = 'paint';
let invSel = '';
let withCounter = false;
const tradePick = new Set<string>();
const hex6 = (n: number) => '#' + n.toString(16).padStart(6, '0');
const CATS: [ItemKind, string][] = [['paint', 'Pinturas'], ['knife', 'Facas'], ['glove', 'Luvas'], ['sticker', 'Adesivos'], ['graffiti', 'Grafites'], ['music', 'Música']];

/** spec equipado na arma do personagem do menu */
function equippedSpec(w: WeaponId): string {
  const s = walletSpecs(wallet);
  return w === 'knife' ? s.knife : s.skins[w] ?? '';
}

function swatch(it: { d: string; f?: string }): string {
  const k = kindOf(it.d);
  const paint = k === 'paint' ? skinById(it.d) : it.f ? skinById(it.f) : undefined;
  if (k === 'sticker' || k === 'graffiti') return `<i class="sk-sw img" style="background-image:url(${emblemDataURL(it.d, 64)})"></i>`;
  if (k === 'music') return '<i class="sk-sw ic">♪</i>';
  if (!paint) return `<i class="sk-sw ic">${k === 'knife' ? '★' : '✋'}</i>`;
  const bg = paint.c.length > 1 ? `linear-gradient(135deg, ${paint.c.map((c, i) => `${hex6(c)} ${Math.round((i / paint.c.length) * 100)}% ${Math.round(((i + 1) / paint.c.length) * 100)}%`).join(', ')})` : hex6(paint.c[0]);
  return `<i class="sk-sw${k === 'knife' || k === 'glove' ? ' ic' : ''}" style="background:${bg}">${k === 'knife' ? '★' : k === 'glove' ? '✋' : ''}</i>`;
}

function shopDefs(cat: ItemKind): { d: string; name: string; rar: number }[] {
  if (cat === 'paint') return SKINS.filter((s) => !s.ev).map((s) => ({ d: s.id, name: s.name, rar: s.tier }));
  if (cat === 'knife') return KNIVES.map((k) => ({ d: k.id, name: '★ ' + k.name, rar: 6 }));
  if (cat === 'glove') return GLOVES.map((g) => ({ d: g.id, name: '★ Luvas ' + g.name, rar: 6 }));
  if (cat === 'sticker') return STICKERS.filter((s) => !isEventDef(s.id)).map((s) => ({ d: s.id, name: s.name + (s.fin ? ` (${['', 'Holo', 'Brilhante', 'Dourado'][s.fin]})` : ''), rar: 1 + s.fin }));
  if (cat === 'graffiti') return GRAFFITI.filter((s) => !isEventDef(s.id)).map((g) => ({ d: g.id, name: g.name, rar: 1 }));
  return MUSIC.filter((s) => !isEventDef(s.id)).map((m) => ({ d: m.id, name: m.name, rar: 2 }));
}

const isPaintable = (w: WeaponId) => WEAPONS[w].slot <= 1 && WEAPONS[w].cls !== 'shield';
function slotOf(it: Item): EquipSlot | null {
  const k = kindOf(it.d);
  if (k === 'paint') return isPaintable(settings.menuWeapon) ? settings.menuWeapon : null;
  if (k === 'knife') return 'knife';
  if (k === 'glove') return 'gloves';
  if (k === 'music') return 'music';
  if (k === 'graffiti') return 'graffiti';
  return null;
}
function isEquipped(it: Item): string {
  const l = wallet.inv.loadout;
  const w = Object.entries(l.w).find(([, u]) => u === it.u)?.[0] as WeaponId | undefined;
  if (w) return WEAPONS[w].name;
  if (l.knife === it.u) return 'Faca';
  if (l.gloves === it.u) return 'Luvas';
  if (l.music === it.u || l.graffiti === it.u) return 'Em uso';
  return '';
}

function renderSkins() {
  const grid = menu.querySelector('.sk-grid');
  if (!grid) return;
  wallet = loadWallet(); // pode ter mudado no fim de uma partida
  const w = settings.menuWeapon;
  (menu.querySelector('.sk-pts') as HTMLElement).textContent = `${wallet.points} pts`;
  const note = menu.querySelector('.sk-where');
  if (note) note.textContent = Acc.account() ? `Pontos e itens salvos na conta ${Acc.account()!.name}.` : 'Sem conta, pontos e itens ficam só neste navegador: entre em "Conta" para guardar no servidor.';
  (menu.querySelector('.sk-wname') as HTMLElement).textContent = WEAPONS[w].name;
  menu.querySelectorAll<HTMLElement>('[data-itab]').forEach((b) => b.classList.toggle('on', b.dataset.itab === invTab));
  const cats = menu.querySelector('.sk-cats') as HTMLElement;
  cats.style.display = invTab === 'trade' ? 'none' : '';
  cats.innerHTML = CATS.map(([c, n]) => `<button type="button" class="chip ${invCat === c ? 'on' : ''}" data-icat="${c}">${n}</button>`).join('')
    + (invTab === 'shop' && (invCat === 'paint' || invCat === 'knife') ? `<label class="sk-ctr"><input type="checkbox" ${withCounter ? 'checked' : ''} data-ctr> Contador (×${COUNTER_MULT})</label>` : '');
  if (invTab === 'shop') grid.innerHTML = shopHtml();
  else if (invTab === 'inv') grid.innerHTML = invHtml();
  else grid.innerHTML = tradeHtml();
}

function shopHtml(): string {
  const hint = invCat === 'paint' ? `<p class="sk-note">Compra sorteia desgaste (0 a 1) e semente do padrão. Equipa na arma escolhida acima.</p>`
    : invCat === 'knife' ? '<p class="sk-note">Toda faca vem com acabamento sorteado (ou lisa). Clique para ver no personagem.</p>'
    : invCat === 'glove' ? '<p class="sk-note">Luvas aparecem nas mãos em primeira pessoa. Acabamento e desgaste sorteados.</p>'
    : invCat === 'sticker' ? '<p class="sk-note">Cole até 4 adesivos por pintura na aba Inventário. Raspar destrói o adesivo.</p>'
    : invCat === 'graffiti' ? '<p class="sk-note">Equipe e aperte T na partida para pichar a parede (1 a cada 20 s).</p>'
    : '<p class="sk-note">O kit troca a vinheta de início de round e toca quando você é MVP.</p>';
  return hint + shopDefs(invCat).map((x) => {
    const price = priceOf(x.d, withCounter && (invCat === 'paint' || invCat === 'knife'));
    const pv = invCat === 'paint' ? paintSpec(x.d, 0.05, 0) : invCat === 'knife' ? x.d : '';
    const ownedUnique = (invCat === 'music' || invCat === 'graffiti') && wallet.inv.items.some((i) => i.d === x.d);
    const btn = ownedUnique ? '<span class="sk-tag">Seu</span>' : price === 0 ? '<button type="button" class="ghost" data-act="buy">Grátis</button>'
      : `<button type="button" class="${wallet.points >= price ? 'primary' : 'ghost poor'}" data-act="buy">${price} pts</button>`;
    return `<div class="sk-card" style="--rc:${RARITY_COLORS[x.rar]}" data-def="${x.d}" ${pv ? `data-pv="${esc(pv)}"` : ''}>${swatch({ d: x.d })}
      <div class="sk-info"><b>${esc(x.name)}</b><small>${RARITY_NAMES[x.rar]}</small></div>${btn}</div>`;
  }).join('');
}

function itemSub(it: Item): string {
  const parts: string[] = [];
  if (it.w !== undefined && (kindOf(it.d) === 'paint' || it.f || kindOf(it.d) === 'glove')) parts.push(`${it.w.toFixed(4)}`);
  if (it.s !== undefined) parts.push(`padrão ${it.s}`);
  if (it.c !== undefined) parts.push(`<span class="ctr">${it.c} abates</span>`);
  return parts.join(' · ');
}

function invHtml(): string {
  const list = wallet.inv.items.filter((it) => kindOf(it.d) === invCat).reverse();
  if (!list.length) return '<p class="sk-note">Nada aqui ainda. Compre na Loja.</p>';
  const stickers = wallet.inv.items.filter((it) => kindOf(it.d) === 'sticker');
  return list.map((it) => {
    const eq = isEquipped(it), slot = slotOf(it);
    const sel = invSel === it.u;
    const spec = specOfItem(it);
    const pv = kindOf(it.d) === 'paint' || kindOf(it.d) === 'knife' ? `data-pv="${esc(spec)}"` : '';
    const btns = [
      slot ? (eq && (kindOf(it.d) !== 'paint' || wallet.inv.loadout.w[settings.menuWeapon] === it.u)
        ? '<button type="button" class="ghost" data-act="unequip">Tirar</button>'
        : `<button type="button" class="primary" data-act="equip">${kindOf(it.d) === 'paint' ? 'Usar na ' + esc(WEAPONS[settings.menuWeapon].name) : 'Equipar'}</button>`) : '',
      `<button type="button" class="ghost" data-act="sell" title="Vende por ${itemValue(it)} pts">Vender ${itemValue(it)}</button>`,
    ].join('');
    let extra = '';
    if (sel && kindOf(it.d) === 'paint') {
      const st = it.st ?? ['', '', '', ''];
      extra = `<div class="sk-stk">${[0, 1, 2, 3].map((i) => st[i]
        ? `<span class="slot full" title="${esc(stickerById(st[i])?.name ?? '')}"><img src="${emblemDataURL(st[i], 48)}" alt=""><button type="button" class="ghost" data-act="scrape" data-pos="${i}">Raspar</button></span>`
        : `<span class="slot"><select data-stk="${i}"><option value="">+ adesivo</option>${stickers.map((s) => `<option value="${s.u}">${esc(itemName(s).replace('Adesivo | ', ''))}</option>`).join('')}</select></span>`).join('')}</div>`;
    }
    return `<div class="sk-card it ${eq ? 'eq' : ''} ${sel ? 'pv' : ''}" style="--rc:${RARITY_COLORS[rarityOf(it)]}" data-uid="${it.u}" ${pv}>${swatch(it)}
      <div class="sk-info"><b>${esc(itemName(it))}</b><small>${itemSub(it)}${eq ? ` · <span class="eqn">${esc(eq)}</span>` : ''}</small></div><div class="sk-btns">${btns}</div>${extra}</div>`;
  }).join('');
}

function tradeHtml(): string {
  const paints = wallet.inv.items.filter((it) => kindOf(it.d) === 'paint');
  for (const u of [...tradePick]) if (!paints.some((p) => p.u === u)) tradePick.delete(u);
  const picked = paints.filter((p) => tradePick.has(p.u));
  const tier = picked.length ? skinById(picked[0].d)!.tier : -1;
  const ready = picked.length === TRADE_UP_N;
  const head = `<p class="sk-note">Contrato de troca: junte ${TRADE_UP_N} pinturas da mesma raridade (até ${RARITY_NAMES[4]}) e receba 1 da raridade seguinte. O desgaste do resultado segue a média das 10; com Contador em todas, o resultado também tem. Itens equipados saem da arma.</p>
    <div class="sk-trade"><b>${picked.length}/${TRADE_UP_N}</b>${tier >= 0 ? ` <span style="color:${RARITY_COLORS[Math.max(0, tier)]}">${RARITY_NAMES[Math.max(0, tier)]} → ${RARITY_NAMES[tier + 1] ?? '—'}</span>` : ''}
    <button type="button" class="${ready ? 'primary' : 'ghost poor'}" data-act="trade" ${ready ? '' : 'disabled'}>Assinar contrato</button></div>`;
  const list = paints.filter((p) => skinById(p.d)!.tier < 5).sort((a, b) => skinById(a.d)!.tier - skinById(b.d)!.tier);
  if (!list.length) return head + '<p class="sk-note">Você não tem pinturas que entrem no contrato.</p>';
  return head + list.map((it) => {
    const t = skinById(it.d)!.tier, on = tradePick.has(it.u);
    const blocked = !on && (tier >= 0 && t !== tier || picked.length >= TRADE_UP_N);
    return `<div class="sk-card it ${on ? 'pv' : ''} ${blocked ? 'off' : ''}" style="--rc:${RARITY_COLORS[t]}" data-tuid="${it.u}">${swatch(it)}
      <div class="sk-info"><b>${esc(itemName(it))}</b><small>${RARITY_NAMES[t]} · ${itemSub(it)}</small></div><span class="sk-tag">${on ? '✓' : ''}</span></div>`;
  }).join('');
}

function invMsg(text: string, bad = false) {
  const el = menu.querySelector('.sk-msg') as HTMLElement | null;
  if (!el) return;
  el.textContent = text; el.classList.toggle('bad', bad); el.classList.add('on');
  window.clearTimeout(Number(el.dataset.t)); el.dataset.t = String(window.setTimeout(() => el.classList.remove('on'), 3500));
}
async function invRun(fn: () => Promise<unknown>, okSound: 'buy' | 'click' = 'click') {
  try { await fn(); audio.ui(okSound); } catch (e) { audio.ui('deny'); invMsg((e as Error).message, true); }
  skinPreview = null;
  applyAgent();
}

// ----------------------------------------------------------- carreira (patente, nível, medalhas, evento)
function itemLabel(d: string) {
  const it = { u: 'x', d } as Item;
  return itemName(it);
}
function renderCareer() {
  const career = menu.querySelector('.career') as HTMLElement;
  const p = loadProgress();
  const acc = Acc.account();
  const week = isoWeek();
  // patente
  const tier = acc ? acc.tier : '';
  const ti = tier ? tierIndex(tier) : 0;
  const rank = acc
    ? `<div class="cr-rank" style="--tc:${tierColor(tier)}"><div class="cr-ins">${ti ? '▲'.repeat(1 + Math.floor((ti - 1) / 6)) : '?'}</div><div><small>Patente ${ti ? `${ti}/18` : ''}</small><b>${esc(tier)}</b><span>${tier === UNRANKED ? `Jogue ${PLACEMENT} partidas ranqueadas online para receber patente.` : `Rating ${acc.rating}`}</span></div></div>`
    : `<div class="cr-rank"><div class="cr-ins">?</div><div><small>Patente</small><b>${UNRANKED}</b><span>Entre numa conta e jogue ranqueadas online (Competitivo, Premier, Wingman, Resgate).</span></div></div>`;
  const ladder = `<div class="cr-ladder">${TIERS.map((t, i) => `<i title="${esc(t.name)} · ${t.min}+" style="background:${t.color}" class="${i + 1 === ti ? 'on' : ''}"></i>`).join('')}</div>`;
  // nível
  const bonusLeft = Math.max(0, WEEKLY_BONUS - p.weekXp);
  const lvl = `<div class="cr-card"><div class="cr-h"><b>Nível ${p.level}</b><small>de ${MAX_LEVEL}</small></div>
    <div class="cr-bar"><i style="width:${(p.xp / XP_PER_LEVEL) * 100}%"></i><span>${p.xp} / ${XP_PER_LEVEL} XP</span></div>
    <p class="sk-note">Bônus semanal: ${bonusLeft ? `mais ${bonusLeft} XP rendem em dobro esta semana` : 'usado (volta na segunda)'}. Cada nível dá ${100} pontos de inventário. Passando do ${MAX_LEVEL} você ganha a medalha do ano e volta ao nível 1 (a segunda medalha do mesmo ano melhora a cor).</p>
    <div class="cr-medals">${p.medals.length ? p.medals.map((m) => `<span class="cr-medal" style="--mc:${MEDAL_COLORS[m.tier]}" title="Medalha ${MEDAL_NAMES[m.tier]} ${m.year}">✪<small>${m.year}</small></span>`).join('') : '<small class="sk-note">Nenhuma medalha ainda.</small>'}</div></div>`;
  // evento
  const ct = coinTier(p.ev.stars);
  const next = COIN_TIERS[ct + 1];
  const miss = p.ev.missions.map((mp) => {
    const def = missionById(mp.id)!;
    const done = p.ev.done.includes(`${mp.id}@${week}`);
    return `<div class="cr-miss ${done ? 'done' : ''}"><div><b>${esc(def.text)}</b><small>+${def.coins} ficha${def.coins > 1 ? 's' : ''} · +${def.xp} XP · ★1</small></div>
      <div class="cr-bar sm"><i style="width:${(mp.n / def.goal) * 100}%"></i><span>${done ? 'Concluída' : `${mp.n} / ${def.goal}`}</span></div></div>`;
  }).join('');
  const shop = EVENT_SHOP.map((e) => `<div class="sk-card" data-evd="${e.d}">${swatchFor(e.d)}<div class="sk-info"><b>${esc(itemLabel(e.d))}</b><small>${p.ev.bought.includes(e.d) ? 'já trocado (pode trocar de novo)' : 'exclusivo do evento'}</small></div>
    <button type="button" class="${p.ev.coins >= e.coins ? 'primary' : 'ghost poor'}" data-act="evbuy">${e.coins} ficha${e.coins > 1 ? 's' : ''}</button></div>`).join('');
  const ev = `<div class="cr-card"><div class="cr-h"><b>${esc(seasonName(p.ev.season))}</b><small>missões trocam toda segunda</small></div>
    <div class="cr-coin" style="--cc:${COIN_TIERS[ct].color}"><span class="coin">●</span><div><b>Moeda ${COIN_TIERS[ct].name}</b><small>★ ${p.ev.stars} estrela${p.ev.stars === 1 ? '' : 's'}${next ? ` · ${next.stars - p.ev.stars} para ${next.name}` : ' · nível máximo'}</small></div><span class="cr-fichas">${p.ev.coins} ficha${p.ev.coins === 1 ? '' : 's'}</span></div>
    <div class="cr-missions">${miss}</div>
    <div class="cr-h"><b>Troca de fichas</b></div><div class="cr-shop">${shop}</div><div class="sk-msg cr-msg"></div></div>`;
  const cbest = Number(localStorage.getItem('ebrashot.course.best') ?? 0);
  const course = `<div class="cr-card"><div class="cr-h"><b>Curso de Armas</b><small>${cbest ? `recorde ${fmtTime(cbest)}` : 'sem recorde ainda'}</small></div><p class="sk-note">Tutorial cronometrado com 6 armas contra alvos parados. Está em Jogar → Minimodos.</p></div>`;
  career.innerHTML = `<div class="cr-col"><div class="cr-card">${rank}${ladder}</div>${lvl}${course}</div><div class="cr-col">${ev}</div>`;
}
function swatchFor(d: string) { return swatch({ d }); }

function esc(s: string) { return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!); }

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* fallback abaixo */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}

function flashBtn(btn: HTMLButtonElement, doneText: string) {
  const prev = btn.dataset.orig ?? btn.textContent ?? '';
  btn.dataset.orig = prev;
  btn.textContent = doneText;
  setTimeout(() => { btn.textContent = prev; }, 1500);
}

const row = (label: string, control: string) => `<label class="srow"><span>${label}</span><div class="sctl">${control}</div></label>`;
const range = (k: string, min: number, max: number, step: number, fmt = '') => `<input data-k="${k}" type="range" min="${min}" max="${max}" step="${step}"${fmt ? ` data-fmt="${fmt}"` : ''}><output></output>`;
const sel = (k: string, opts: [string | number, string][]) => `<select data-k="${k}">${opts.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>`;
const L3: [string, string][] = [['low', 'Baixa'], ['medium', 'Média'], ['high', 'Alta']];
/** Opções que só valem a partir da próxima partida. */
const NEXT = '<i class="next" title="Aplicado na próxima partida">*</i>';
function fmtVal(inp: Element, v: unknown) {
  const f = (inp as HTMLElement).dataset.fmt;
  if (f === 'pct') return `${Math.round(Number(v) * 100)}%`;
  if (f === 'fps') return Number(v) === 0 ? 'Sem limite' : `${v}`;
  return String(v);
}
const check = (k: string) => `<input data-k="${k}" type="checkbox" class="tgl">`;
const DIFF = '<option value="0">Fácil</option><option value="1">Normal</option><option value="2">Difícil</option><option value="3">Expert</option>';
const ROUNDS = '<option value="8">8 (rápida)</option><option value="16">16</option><option value="24">24 (MR12)</option><option value="30">30 (MR15, clássico)</option>';
const SQ_BOTS = '<option value="0">0 (Sem bots · só humanos)</option><option value="1">1 por time</option><option value="2">2 por time</option><option value="3">3 por time</option><option value="4">4 por time</option><option value="5">5 por time (5v5)</option>';

menu.innerHTML = `
<canvas id="menu-3d" class="menu-3d"></canvas>
<div class="menu-shade"></div>
<header class="topnav">
  <div class="tn-logo">EBRA<span>SHOT</span></div>
  <button class="tn-play" data-go="scr-play"><b>▶</b> JOGAR</button>
  <nav class="tn-tabs">
    <button data-go="scr-main"><b>⌂</b><span>Início</span></button>
    <button data-go="scr-skins"><b>◆</b><span>Inventário</span></button>
    <button data-go="scr-career"><b>▲</b><span>Carreira</span></button>
    <button data-go="scr-account"><b>★</b><span>Conta</span></button>
    <button data-go="scr-crosshair"><b>⌖</b><span>Mira</span></button>
    <button data-go="hud"><b>✥</b><span>HUD</span></button>
    <button data-go="scr-settings"><b>⚙</b><span>Configurações</span></button>
  </nav>
  <div class="tn-right"><span class="tb-title"></span><span class="tb-squad" id="tb-squad"></span><span class="tb-name"></span><span class="tb-avatar">☺</span></div>
</header>
<div class="screens">
<section class="screen on" id="scr-main">
  <div class="home">
    <div class="news">
      <div class="news-head">Novidades</div>
      <div class="card feature">
        <div class="map-art"><i></i><i></i><i></i><i></i></div>
        <div class="card-body"><small class="card-tag-in">Mapa em destaque</small><b>Sahel</b><span>Bombsites A e B, meio, túnel e passarela. Defuse 5v5 com economia por rounds.</span></div>
      </div>
      <div class="card">
        <div class="card-body"><small class="card-tag-in">Squad Online</small><span>Crie um squad com código de 6 caracteres ou envie o link de convite para jogar com amigos em máquinas diferentes.</span>
        <button class="ghost" id="home-squad-btn">Abrir Multiplayer · Squad</button></div>
      </div>
      <div class="card">
        <div class="card-body"><small class="card-tag-in">Controles · PC</small></div>
        <ul class="keys">
          <li><kbd>WASD</kbd> mover</li><li><kbd>B</kbd> loja</li><li><kbd>Tab</kbd> placar</li>
          <li><kbd>E</kbd> plantar / desarmar</li><li><kbd>G</kbd> dropar</li><li><kbd>Esc</kbd> menu</li>
        </ul>
      </div>
      <div class="card">
        <div class="card-body"><small class="card-tag-in">Mobile</small><span>Joystick dinâmico, botão de tiro que também mira e HUD totalmente editável.</span>
        <button class="ghost" data-go="hud">Abrir editor de HUD</button></div>
      </div>
    </div>
    <div class="agent" data-team="T">
      <div class="ag-head"><small>Seu personagem</small><b class="ag-team">Terrorista</b></div>
      <div class="ag-teams"><button data-agent="T">TR</button><button data-agent="CT">CT</button></div>
      <div class="ag-weapon">
        <button class="ag-prev" title="Arma anterior">◀</button>
        <span class="ag-wname">AK-47</span>
        <button class="ag-next" title="Próxima arma">▶</button>
      </div>
      <div class="ag-hint">Arraste o personagem para girar</div>
    </div>
  </div>
  <button class="go-btn" data-go="scr-play">JOGAR</button>
</section>

<section class="screen" id="scr-skins">
  <div class="skins">
    <div class="sk-head"><div><small>Cosméticos</small><b>Inventário</b></div><span class="sk-pts"></span></div>
    <div class="sk-tabs"><button type="button" class="chip" data-itab="shop">Loja</button><button type="button" class="chip" data-itab="inv">Meus itens</button><button type="button" class="chip" data-itab="trade">Contrato de troca</button></div>
    <div class="sk-weapon"><button type="button" class="ghost sk-prev" title="Arma anterior">◀</button><span class="sk-wname"></span><button type="button" class="ghost sk-next" title="Próxima arma">▶</button></div>
    <div class="sk-cats"></div>
    <div class="sk-grid"></div>
    <div class="sk-msg"></div>
    <p class="sk-note">Ganhe pontos jogando: 20 por partida, +3 por abate, +1 por assistência, +50 na vitória (+20 no empate) e bônus de pódio no Mata-mata. Contra bots rende 70%. Tudo é só visual e aparece para os outros jogadores online. <span class="sk-where"></span></p>
  </div>
</section>
<section class="screen" id="scr-career"><div class="career"></div></section>
<section class="screen" id="scr-account">
  <div class="acct">
    <div class="acct-me"></div>
    <div class="acct-lb">
      <div class="acct-h">Ranking <small>top 50 por rating</small><button type="button" class="ghost acct-lb-ref" title="Atualizar">↻</button></div>
      <div class="acct-lb-list"><p class="sk-note">Carregando...</p></div>
      <p class="sk-note">Valem rating: Competitivo, Wingman e Resgate online, com jogadores com conta nos dois times. Contra bots ou convidados não muda o rating, mas soma estatísticas e pontos. Sair de uma ranqueada no meio custa 25 de rating e bloqueia ranqueadas por 5 min (dobra a cada abandono em 24 h, até 2 h).</p>
    </div>
  </div>
</section>
<section class="screen" id="scr-play">
  <div class="play">
    <div class="pick">
      <div class="pick-h">Modo de jogo</div>
      ${MODE_GROUPS.map((g) => `<div class="mode-group">${g.name}</div><div class="modes">${MODE_LIST.filter((id) => MODES[id].group === g.id).map((id) => `<button type="button" class="mode-chip" data-mode="${id}"><b>${MODES[id].name}</b><small>${MODES[id].desc}</small></button>`).join('')}</div>`).join('')}
      <div class="pick-h">Mapa</div>
      <div class="maps">${MAP_LIST.map((m) => `<button type="button" class="map-tile" data-map="${m.id}"><div class="map-art" style="background:linear-gradient(135deg, ${m.colors[0]} 0%, ${m.colors[0]} 45%, ${m.colors[1]} 100%)"><i></i><i></i><i></i><i></i></div><div class="mt-name"><b>${m.name}</b><small>${m.tag}</small></div><span class="mt-desc">${m.desc}</span><span class="mt-check">✔</span></button>`).join('')}</div>
    </div>
    <div class="tabs">
      <button class="tab on" data-tab="off">Offline · Bots</button>
      <button class="tab" data-tab="on">Multiplayer · Squad</button>
    </div>
    <div class="tabpane on" data-pane="off">
      <div class="opts">
        ${row('Dificuldade dos bots', `<select data-k="difficulty">${DIFF}</select>`)}
        <div data-only="flex">${row('Jogadores por time', range('botsPerTeam', 1, 5, 1))}</div>
        <div data-only="comp">${row('Rounds da partida', `<select data-k="maxRounds">${ROUNDS}</select>`)}</div>
      </div>
    </div>
    <div class="tabpane" data-pane="on">
      <div class="opts sq-profile">
        ${row('Seu nome', '<input id="mp-name" maxlength="16" placeholder="Seu apelido">')}
      </div>
      <div class="sq-hub">
        <div class="sq-card">
          <small class="card-tag-in">Novo grupo</small>
          <h3>Criar Squad</h3>
          <p class="muted">Abre um lobby privado com código de 6 dígitos e link de convite. Você escolhe times, bots e rounds antes de iniciar.</p>
          <button type="button" class="primary sq-cta" id="sq-create-btn">＋ CRIAR SQUAD</button>
        </div>
        <div class="sq-card">
          <small class="card-tag-in">Convite de amigo</small>
          <h3>Entrar com Código</h3>
          <p class="muted">Digite o código compartilhado pelo líder para entrar no lobby ou direto na partida em andamento.</p>
          <div class="sq-code-form">
            <input id="mp-code" maxlength="12" placeholder="EX: K7M9P2" autocomplete="off" spellcheck="false">
            <button type="button" class="primary" id="sq-join-btn">ENTRAR</button>
            <button type="button" class="ghost" id="sq-watch-btn" title="Assistir a partida sem jogar (com atraso de 10 s)">ASSISTIR</button>
          </div>
        </div>
      </div>
      <p id="mp-status" class="sq-status muted">Conectado ao servidor padrão. Crie um squad ou informe o código de um amigo.</p>
      <div class="room-head"><span>Salas públicas ativas</span><button type="button" id="mp-refresh" class="ghost">⟳ Atualizar</button></div>
      <div id="mp-rooms" class="rooms"></div>
      <details class="sq-adv">
        <summary>Servidor avançado (WebSocket)</summary>
        <div class="opts">
          ${row('Endereço WebSocket', '<input id="mp-url" spellcheck="false"><button type="button" class="ghost" id="mp-url-reset">Padrão</button>')}
        </div>
      </details>
    </div>
  </div>
  <button class="go-btn" id="play-go">JOGAR</button>
  <div class="demo-row"><button type="button" class="ghost" id="demo-open">▶ Assistir uma demo (.ebdemo)</button><input type="file" id="demo-file" accept=".ebdemo,.json,.gz" hidden></div>
</section>

<section class="screen" id="scr-squad">
  <div class="squad-wrap">
    <div class="sq-header">
      <div class="sq-h-left">
        <div class="sq-badges">
          <span class="sq-pill" id="sq-vis-badge">PRIVADO</span>
          <span class="sq-pill count" id="sq-count">1 / 10</span>
        </div>
        <h2 id="sq-title">Squad</h2>
      </div>
      <div class="sq-code-box">
        <small>Código do Squad</small>
        <div class="sq-code-row">
          <strong id="sq-code-val">------</strong>
          <button type="button" class="ghost" id="sq-copy-code">Copiar código</button>
          <button type="button" class="primary" id="sq-copy-link">Copiar link</button>
        </div>
      </div>
      <button type="button" class="danger sq-leave-btn" id="sq-leave">Sair do Squad</button>
    </div>

    <div class="sq-grid">
      <div class="sq-col">
        <div class="sq-box">
          <div class="sq-box-head">
            <span>Escolha seu time</span>
            <div class="sq-team-pick">
              <button type="button" data-sqteam="T">TR</button>
              <button type="button" data-sqteam="auto">Auto</button>
              <button type="button" data-sqteam="CT">CT</button>
            </div>
          </div>
          <div class="sq-teams">
            <div class="sq-team-col T">
              <div class="sq-tc-head"><b>Terroristas</b><span id="sq-nt">0</span></div>
              <div class="sq-roster" id="sq-list-T"></div>
            </div>
            <div class="sq-team-col CT">
              <div class="sq-tc-head"><b>Contra-Terroristas</b><span id="sq-nct">0</span></div>
              <div class="sq-roster" id="sq-list-CT"></div>
            </div>
          </div>
          <div class="sq-auto-wrap" id="sq-auto-wrap">
            <div class="sq-tc-head auto"><b>Automático (balanceado ao iniciar)</b><span id="sq-na">0</span></div>
            <div class="sq-roster auto" id="sq-list-auto"></div>
          </div>
        </div>
      </div>

      <div class="sq-col">
        <div class="sq-box">
          <div class="sq-box-head">
            <span>Configurações da partida</span>
            <small class="muted" id="sq-cfg-role"></small>
          </div>
          <div class="sq-cfg">
            ${row('Modo de jogo', `<select id="sq-mode">${MODE_GROUPS.map((g) => `<optgroup label="${g.name}">${MODE_LIST.filter((id) => MODES[id].group === g.id).map((id) => `<option value="${id}">${MODES[id].name}</option>`).join('')}</optgroup>`).join('')}</select>`)}
            ${row('Mapa', `<select id="sq-map">${MAP_LIST.map((m) => `<option value="${m.id}">${m.name}</option>`).join('')}</select>`)}
            <div id="sq-bots-row">${row('Bots por time', `<select id="sq-bots">${SQ_BOTS}</select>`)}</div>
            ${row('Dificuldade dos bots', `<select id="sq-diff">${DIFF}</select>`)}
            <div id="sq-rounds-row">${row('Rounds da partida', `<select id="sq-rounds">${ROUNDS}</select>`)}</div>
            ${row('Sala privada (só por código/link)', '<input id="sq-priv" type="checkbox" class="tgl">')}
          </div>
        </div>

        <div class="sq-box sq-chat-box">
          <div class="sq-box-head"><span>Chat do Squad</span></div>
          <div class="sq-chat-log" id="sq-chat-log"></div>
          <div class="sq-chat-form">
            <input id="sq-chat-in" maxlength="140" placeholder="Escreva para o squad..." autocomplete="off">
            <button type="button" class="ghost" id="sq-chat-send">Enviar</button>
          </div>
        </div>
      </div>
    </div>

    <p id="sq-msg" class="sq-status muted"></p>
  </div>
  <button class="go-btn" id="sq-action">INICIAR PARTIDA</button>
</section>

<section class="screen" id="scr-settings">
  <div class="settings">
    <div class="sgroup"><h3>Jogo</h3>
      ${row('Nome', '<input data-k="name" type="text" maxlength="16">')}
      ${row('Dificuldade dos bots', `<select data-k="difficulty">${DIFF}</select>`)}
      ${row('Jogadores por time (com bots)', range('botsPerTeam', 1, 5, 1))}
      ${row('Rounds da partida', `<select data-k="maxRounds">${ROUNDS}</select>`)}
      ${row('Tela cheia na partida (PC)', check('pcFullscreen'))}
      <p class="muted sg-note">${canLockKeys()
        ? 'Em tela cheia, Ctrl+W, Ctrl+R e Ctrl+número não fecham nem trocam a aba enquanto você agacha andando. Segure Esc para sair da tela cheia.'
        : 'Seu navegador não deixa o jogo travar Ctrl+W, nem em tela cheia (só Chrome, Edge e Opera deixam). Se apertar sem querer, ele pergunta antes de fechar a aba. Agachar com C em vez de Ctrl evita o problema.'}</p>
    </div>
    <div class="sgroup"><h3>Mouse e mira</h3>
      ${row('Sensibilidade do mouse', range('sens', 0.2, 8, 0.05))}
      ${row('Inverter eixo Y', check('invertY'))}
      ${row('Mira (estilo, tamanho, cor, contorno...)', '<button type="button" class="ghost xh-open" data-go="scr-crosshair">⌖ Personalizar mira</button>')}
      ${row('Campo de visão (FOV)', range('fov', 60, 95, 1))}
    </div>
    <div class="sgroup sg-binds"><h3>Teclas</h3>
      <div class="binds"></div>
      <div class="srow"><span class="muted">Clique numa tecla e aperte a nova (Esc cancela, Backspace limpa).</span><div class="sctl"><button type="button" class="ghost" id="binds-reset">Restaurar padrão</button></div></div>
    </div>
    <div class="sgroup"><h3>Vídeo</h3>
      ${row('Brilho', range('gBright', 0.6, 1.6, 0.05, 'pct'))}
      ${row('Contraste', range('gContrast', 0.7, 1.4, 0.05, 'pct'))}
      ${row('Saturação (vibração de cores)', range('gSat', 0, 2, 0.05, 'pct'))}
      ${row('Limite de FPS', range('gFpsCap', 0, 240, 30, 'fps'))}
      ${row('Mostrar FPS', check('showFps'))}
      ${row('Painel de desempenho (tempo de quadro, GPU, draw calls, memória)', check('perfHud'))}
    </div>
    <div class="sgroup"><h3>Vídeo avançado</h3>
      ${row('Predefinição global', sel('gPreset', [['low', 'Baixa'], ['medium', 'Média'], ['high', 'Alta'], ['ultra', 'Muito alta'], ['custom', 'Personalizada']]))}
      ${row('Escala de renderização', range('gScale', 0.5, 2, 0.05, 'pct'))}
      ${row('Qualidade dinâmica (se o FPS cair, desliga primeiro os efeitos caros e só depois reduz a resolução, no mínimo 70%)', check('gDynRes'))}
      ${row(`Antialiasing (MSAA) ${NEXT}`, check('gMsaa'))}
      ${row('Qualidade das sombras', sel('gShadows', [['off', 'Desligadas'], ['low', 'Baixa'], ['medium', 'Média'], ['high', 'Alta (suaves)']]))}
      ${row(`Qualidade dos efeitos (partículas, marcas de tiro, fogo) ${NEXT}`, sel('gEffects', L3))}
      ${row(`Iluminação dinâmica (disparos e explosões) ${NEXT}`, check('gDynLights'))}
      ${row('Distância de visão', sel('gViewDist', L3))}
      ${row('Filtragem de textura', sel('gAniso', [[1, 'Bilinear'], [2, 'Anisotrópica 2x'], [4, 'Anisotrópica 4x'], [8, 'Anisotrópica 8x'], [16, 'Anisotrópica 16x']]))}
      ${row('Detalhe das superfícies', sel('gDetail', [['off', 'Desligado'], ['basic', 'Cor e rugosidade'], ['full', 'Cor, rugosidade e relevo']]))}
      ${row('Oclusão ambiente (cantos e frestas mais escuros)', check('gAO'))}
      ${row('Oclusão ambiente em tela (GTAO: contato de personagens e objetos)', check('gSSAO'))}
      ${row('Partículas na GPU (lascas, faíscas e poeira)', check('gGpuParticles'))}
      ${row('Fumaça volumétrica (desligado: sprites)', check('gVolSmoke'))}
      ${row('Reflexo da água (Porto)', check('gReflect'))}
      ${row('Gradação de cor por mapa', check('gGrade'))}
      ${row('Antialiasing em tela', sel('gPostAA', [['off', 'Desligado'], ['fxaa', 'FXAA (leve)'], ['smaa', 'SMAA (mais nítido)']]))}
      ${row('Céu e névoa atmosféricos', check('gAtmos'))}
      ${row('Sombra estática do mapa (ao longe; e no lugar da sombra em tempo real se ela estiver desligada)', check('gStaticShadow'))}
      ${row('Sangue', check('gBlood'))}
      ${row('Decoração de fim de ano (luzes, árvores de Natal, fogos)', sel('festive', [['auto', 'Automática (dez. até Dia de Reis)'], ['on', 'Sempre ligada'], ['off', 'Desligada']]))}
      <p class="muted sg-note">${NEXT} aplicado na próxima partida. O resto muda na hora.</p>
      <div class="srow"><span>Teste de desempenho (percurso fixo, todas as predefinições)</span><div class="sctl">
        <select id="bench-maps"><option value="cur">Mapa escolhido</option><option value="all">Todos os mapas</option></select>
        <select id="bench-sec"><option value="10">10 s</option><option value="20" selected>20 s</option><option value="30">30 s</option></select>
        <button type="button" class="ghost" id="bench-run">Rodar</button></div></div>
    </div>
    <div class="sgroup"><h3>Arma em primeira pessoa (viewmodel)</h3>
      ${row('Campo de visão da arma', range('vmFov', 54, 68, 1))}
      ${row('Deslocamento X (lado)', range('vmX', -2, 2.5, 0.5))}
      ${row('Deslocamento Y (frente/trás)', range('vmY', -2, 2, 0.5))}
      ${row('Deslocamento Z (altura)', range('vmZ', -2, 2, 0.5))}
      ${row('Balanço ao andar', range('vmBob', 0, 1, 0.1, 'pct'))}
      <div class="srow"><span>Predefinições do CS</span><div class="sctl"><button type="button" class="ghost" data-vm="desktop">Desktop</button><button type="button" class="ghost" data-vm="couch">Sofá</button><button type="button" class="ghost" data-vm="classic">Clássico</button></div></div>
    </div>
    <div class="sgroup"><h3>Áudio</h3>
      ${row('Volume geral', range('volume', 0, 1, 0.05, 'pct'))}
      ${row('Efeitos (tiros, passos, granadas)', range('volSfx', 0, 1, 0.05, 'pct'))}
      ${row('Interface (menus, loja, acertos)', range('volUi', 0, 1, 0.05, 'pct'))}
      ${row('Música e vinhetas de round', range('volMusic', 0, 1, 0.05, 'pct'))}
      ${row('Ambiente (vento)', range('volAmb', 0, 1, 0.05, 'pct'))}
      ${row('Áudio 3D para fones (HRTF)', check('hrtf'))}
      <p class="muted sg-note">Com fones, o HRTF ajuda a saber se o som vem da frente, de trás, de cima ou de baixo. Sons atrás de paredes chegam abafados.</p>
    </div>
    <div class="sgroup"><h3>Mobile</h3>
      ${row('Simular controles mobile no PC', check('forceMobile'))}
      ${row('Sensibilidade do toque', range('touchSens', 0.2, 3, 0.05))}
      ${row('Giroscópio (mira fina)', check('gyro'))}
      ${row('Sensibilidade do giroscópio', range('gyroSens', 0.2, 3, 0.05))}
      ${row('Inverter giroscópio', check('gyroInvert'))}
    </div>
  </div>
  <button class="go-btn alt" id="set-back">SALVAR E VOLTAR</button>
</section>
<section class="screen" id="scr-crosshair"><div class="xh-root"></div><button class="go-btn alt" id="xh-back">VOLTAR</button></section>
<section class="screen" id="scr-loading"><div class="settings"><h2 id="load-msg">Carregando...</h2></div></section>
</div>
`;

// ----------------------------------------------------------- personagem (time e arma)
menu.querySelectorAll<HTMLButtonElement>('[data-agent]').forEach((b) => {
  b.onclick = () => { settings.menuTeam = b.dataset.agent as Team; saveSettings(settings); audio.ui('click'); applyAgent(); };
});
const cycleAgentWeapon = (dir: number) => {
  const l = AGENT_WEAPONS[settings.menuTeam];
  const i = l.indexOf(settings.menuWeapon);
  settings.menuWeapon = l[(i + dir + l.length) % l.length];
  saveSettings(settings); audio.ui('click'); applyAgent();
};
(menu.querySelector('.ag-prev') as HTMLButtonElement).onclick = () => cycleAgentWeapon(-1);
(menu.querySelector('.sk-prev') as HTMLButtonElement).onclick = () => { skinPreview = null; cycleAgentWeapon(-1); };
(menu.querySelector('.sk-next') as HTMLButtonElement).onclick = () => { skinPreview = null; cycleAgentWeapon(1); };
menu.querySelector('.skins')!.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  const tab = t.closest('[data-itab]') as HTMLElement | null;
  if (tab) { invTab = tab.dataset.itab as typeof invTab; invSel = ''; skinPreview = null; audio.ui('click'); applyAgent(); return; }
  const cat = t.closest('[data-icat]') as HTMLElement | null;
  if (cat) {
    invCat = cat.dataset.icat as ItemKind; invSel = ''; skinPreview = null;
    // pintura precisa de uma arma de fogo na mão do personagem; faca mostra a faca
    if (invCat === 'paint' && !isPaintable(settings.menuWeapon)) settings.menuWeapon = AGENT_WEAPONS[settings.menuTeam][0];
    if (invCat === 'knife') settings.menuWeapon = 'knife';
    audio.ui('click'); applyAgent(); return;
  }
  if (t.closest('select, label')) return;
  const card = t.closest('.sk-card') as HTMLElement | null;
  const act = (t.closest('[data-act]') as HTMLElement | null)?.dataset.act;
  if (act === 'trade') { const ids = [...tradePick]; void invRun(async () => { const it = await walletTradeUp(wallet, ids); tradePick.clear(); invMsg(`Contrato assinado: ${itemName(it)}`); }, 'buy'); return; }
  if (!card) return;
  const def = card.dataset.def, uid = card.dataset.uid, tuid = card.dataset.tuid;
  const w = settings.menuWeapon;
  if (tuid) { if (tradePick.has(tuid)) tradePick.delete(tuid); else if (!card.classList.contains('off')) tradePick.add(tuid); audio.ui('click'); renderSkins(); return; }
  if (def && act === 'buy') {
    if (kindOf(def) === 'paint' && !isPaintable(w)) settings.menuWeapon = AGENT_WEAPONS[settings.menuTeam][0];
    const gun = settings.menuWeapon;
    void invRun(async () => {
      const it = await walletBuy(wallet, def, withCounter && (invCat === 'paint' || invCat === 'knife'));
      const slot = slotOf(it);
      if (slot) await walletEquip(wallet, slot, it.u);
      if (kindOf(it.d) === 'knife') settings.menuWeapon = 'knife';
      invMsg(`Novo item: ${itemName(it, kindOf(it.d) === 'paint' ? gun : undefined)}${it.s !== undefined ? ` · padrão ${it.s}` : ''}`);
    }, 'buy');
    return;
  }
  if (uid) {
    const it = wallet.inv.items.find((x) => x.u === uid);
    if (!it) return;
    if (act === 'equip' || act === 'unequip') {
      const slot = slotOf(it);
      if (!slot) { invMsg('Escolha uma arma de fogo acima para usar a pintura', true); return; }
      if (kindOf(it.d) === 'knife') settings.menuWeapon = 'knife';
      void invRun(() => walletEquip(wallet, slot, act === 'equip' ? uid : ''));
      return;
    }
    if (act === 'sell') {
      if (!confirm(`Vender ${itemName(it)} por ${itemValue(it)} pts?`)) return;
      void invRun(async () => { const g = await walletSell(wallet, uid); invMsg(`+${g} pts`); }, 'buy');
      return;
    }
    if (act === 'scrape') {
      const pos = Number((t.closest('[data-act]') as HTMLElement).dataset.pos);
      if (!confirm('Raspar o adesivo? Ele é destruído.')) return;
      void invRun(() => walletScrape(wallet, uid, pos));
      return;
    }
    invSel = invSel === uid ? '' : uid;
  }
  // clique no card: mostra no personagem
  const pv = card.dataset.pv;
  if (pv) {
    if (pv.startsWith('k-')) settings.menuWeapon = 'knife';
    else if (WEAPONS[w].slot > 1) settings.menuWeapon = AGENT_WEAPONS[settings.menuTeam][0];
    skinPreview = skinPreview === pv && !uid ? null : pv;
  }
  audio.ui('click');
  applyAgent();
});
menu.querySelector('.career')!.addEventListener('click', (e) => {
  const career = e.currentTarget as HTMLElement;
  const t = e.target as HTMLElement;
  if (t.closest('[data-act="evbuy"]')) {
    const d = (t.closest('[data-evd]') as HTMLElement).dataset.evd!;
    buyEventItem(d).then(() => { audio.ui('buy'); renderCareer(); const m = career.querySelector('.cr-msg') as HTMLElement; m.textContent = `Novo item no inventário: ${itemLabel(d)}`; m.classList.add('on'); })
      .catch((err: Error) => { audio.ui('deny'); renderCareer(); const m = career.querySelector('.cr-msg') as HTMLElement; m.textContent = err.message; m.classList.add('on', 'bad'); });
  }
});
menu.querySelector('.skins')!.addEventListener('change', (e) => {
  const t = e.target as HTMLInputElement | HTMLSelectElement;
  if ((t as HTMLInputElement).dataset.ctr !== undefined && t instanceof HTMLInputElement) { withCounter = t.checked; renderSkins(); return; }
  if (t instanceof HTMLSelectElement && t.dataset.stk !== undefined && t.value) {
    const uid = (t.closest('[data-uid]') as HTMLElement).dataset.uid!;
    void invRun(() => walletSticker(wallet, uid, t.value, Number(t.dataset.stk)));
  }
});
(menu.querySelector('.ag-next') as HTMLButtonElement).onclick = () => cycleAgentWeapon(1);

// ----------------------------------------------------------- conta e ranking
const acctMe = menu.querySelector('.acct-me') as HTMLElement;
const acctLb = menu.querySelector('.acct-lb-list') as HTMLElement;
/** perfil de outro jogador aberto pelo ranking (null = o próprio) */
let viewing: Acc.PublicProfile | null = null;
const tierBadge = (t: string) => `<span class="tier" style="--tc:${tierColor(t)}" title="${tierIndex(t) ? `Patente ${tierIndex(t)} de 18` : 'Sem patente: jogue as partidas de colocação'}">${esc(t)}</span>`;

function profileHtml(p: Acc.PublicProfile, mine: boolean) {
  const kd = p.deaths ? (p.kills / p.deaths).toFixed(2) : String(p.kills);
  const wr = p.matches ? Math.round((p.wins / p.matches) * 100) : 0;
  const hist = p.history.length ? p.history.map((h) => `<li class="r-${h.result}"><b>${h.result}</b><span>${esc(MODES[h.mode as ModeId]?.name ?? h.mode)} · ${esc(h.map)}</span><span>${h.k}/${h.d}</span><span>${h.delta ? (h.delta > 0 ? '+' : '') + h.delta : '—'}</span><small>${new Date(h.at).toLocaleDateString()}</small></li>`).join('')
    : '<li class="empty">Nenhuma partida online ainda</li>';
  return `<div class="acct-card">
    <div class="acct-id"><div><small>${mine ? 'Sua conta' : 'Perfil'}</small><b>${esc(p.name)}</b>${p.level ? `<small>Nível ${p.level}${(p.medals ?? []).map((m) => ` <span style="color:${MEDAL_COLORS[m.tier]}" title="Medalha ${MEDAL_NAMES[m.tier]} ${m.year}">✪</span>`).join('')}</small>` : ''}</div>${tierBadge(p.tier)}</div>
    <div class="acct-rating"><b>${p.rating}</b><small>rating · pico ${p.peak}</small></div>
    <div class="acct-stats">
      <div><b>${p.matches}</b><small>Partidas</small></div><div><b>${wr}%</b><small>Vitórias</small></div><div><b>${kd}</b><small>K/D</small></div>
      <div><b>${p.hs}%</b><small>Headshot</small></div><div><b>${p.adr}</b><small>ADR</small></div><div><b>${p.mvps}</b><small>MVPs</small></div>
      <div><b>${p.kills}</b><small>Abates</small></div><div><b>${p.assists}</b><small>Assist.</small></div><div><b>${p.wins}-${p.losses}-${p.draws}</b><small>V-D-E</small></div>
    </div>
    <div class="acct-h">Últimas partidas</div><ul class="acct-hist">${hist}</ul>
  </div>`;
}

function renderAccount() {
  const me = Acc.account();
  if (viewing) {
    acctMe.innerHTML = profileHtml(viewing, false) + '<button type="button" class="ghost" data-acct="back">◀ Voltar</button>';
    return;
  }
  if (!me) {
    acctMe.innerHTML = `<form class="acct-card acct-login" autocomplete="on">
      <div class="acct-id"><div><small>Conta</small><b>Entrar ou criar conta</b></div></div>
      <p class="sk-note">Com conta você tem rating, estatísticas e histórico salvos no servidor, e seus pontos/skins valem em qualquer navegador. A conta é deste servidor (${esc(Acc.apiBase())}).</p>
      <label>Nome<input name="name" maxlength="16" autocomplete="username" value="${esc(settings.name)}"></label>
      <label>Senha<input name="password" type="password" maxlength="100" autocomplete="current-password"></label>
      <div class="acct-btns"><button type="submit" class="primary" data-acct="login">ENTRAR</button><button type="button" class="ghost" data-acct="register">Criar conta</button></div>
      <p class="acct-err"></p>
    </form>`;
    return;
  }
  const cd = me.cooldown > 0 ? `<p class="acct-ban">Suspenso de ranqueadas por abandono: ${Math.ceil(me.cooldown / 60)} min</p>` : '';
  acctMe.innerHTML = profileHtml(me, true) + cd + `<div class="acct-btns"><span class="sk-pts">${me.points} pts</span><button type="button" class="ghost" data-go="scr-skins">Inventário</button><button type="button" class="ghost" data-acct="logout">Sair</button></div>`;
}

async function renderLeaderboard() {
  try {
    const top = await Acc.leaderboard();
    const me = Acc.account()?.name;
    acctLb.innerHTML = top.length ? `<table><thead><tr><th>#</th><th>Jogador</th><th>Rating</th><th>Partidas</th><th>K/D</th></tr></thead><tbody>${
      top.map((r) => `<tr data-name="${esc(r.name)}" class="${r.name === me ? 'me' : ''}"><td>${r.pos}</td><td>${esc(r.name)} ${tierBadge(r.tier)}${r.level ? ` <small class="lvl">Nv ${r.level}</small>` : ''}</td><td>${r.rating}</td><td>${r.matches}</td><td>${r.kd}</td></tr>`).join('')
    }</tbody></table>` : '<p class="sk-note">Ninguém jogou partidas online com conta ainda.</p>';
  } catch (err) { acctLb.innerHTML = `<p class="sk-note">Ranking indisponível: ${esc((err as Error).message)}</p>`; }
}

function openAccount() {
  Acc.setAccountServer(getServerUrl());
  viewing = null;
  renderAccount();
  void Acc.refresh().then(() => { if (current === 'scr-account') renderAccount(); });
  void renderLeaderboard();
}

Acc.onAccountChange(() => {
  if (current === 'scr-account') renderAccount();
  if (current === 'scr-career') renderCareer();
  renderSkins();
  const nm = menu.querySelector('.tb-name');
  if (nm) nm.textContent = Acc.account()?.name ?? (settings.name || 'Jogador');
});

acctMe.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('[data-acct]') as HTMLButtonElement | null;
  if (!b) return;
  const act = b.dataset.acct;
  if (act === 'back') { viewing = null; renderAccount(); audio.ui('click'); return; }
  if (act === 'logout') { void Acc.logout(); audio.ui('click'); return; }
  if (act === 'login' || act === 'register') {
    e.preventDefault();
    const f = acctMe.querySelector('form') as HTMLFormElement;
    const name = (f.elements.namedItem('name') as HTMLInputElement).value.trim();
    const pw = (f.elements.namedItem('password') as HTMLInputElement).value;
    const err = acctMe.querySelector('.acct-err') as HTMLElement;
    err.textContent = act === 'login' ? 'Entrando...' : 'Criando conta...';
    b.disabled = true;
    (act === 'login' ? Acc.login(name, pw) : Acc.register(name, pw))
      .then((p) => { settings.name = p.name; saveSettings(settings); audio.ui('buy'); void renderLeaderboard(); })
      .catch((x: Error) => { err.textContent = x.message; audio.ui('deny'); })
      .finally(() => { b.disabled = false; });
  }
});
acctLb.addEventListener('click', (e) => {
  const row = (e.target as HTMLElement).closest('tr[data-name]') as HTMLElement | null;
  if (!row) return;
  audio.ui('click');
  Acc.publicProfile(row.dataset.name!).then((p) => { viewing = p; renderAccount(); }).catch(() => { /* */ });
});
(menu.querySelector('.acct-lb-ref') as HTMLButtonElement).onclick = () => { audio.ui('click'); void renderLeaderboard(); };

// ----------------------------------------------------------- mira
const xhEditor = createCrosshairEditor(menu.querySelector('.xh-root') as HTMLElement, () => settings.xh, (c) => { settings.xh = c; saveSettings(settings); });
document.getElementById('xh-back')!.onclick = () => { audio.ui('click'); show(xhBack); };

// som ao passar o mouse nos botões do menu (com limite para não metralhar)
let hoverT = 0;
menu.addEventListener('mouseover', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  if (!b || b.contains(e.relatedTarget as Node) || !audio.ctx) return;
  const now = performance.now();
  if (now - hoverT < 60) return;
  hoverT = now;
  audio.ui('hover');
});

// ----------------------------------------------------------- navegação
let settingsDone: (() => void) | null = null;
let playTab: 'off' | 'on' = 'off';
menu.addEventListener('click', (e) => {
  const t = (e.target as HTMLElement).closest('[data-tab]') as HTMLElement | null;
  if (t) { setTab(t.dataset.tab as 'off' | 'on'); audio.ui('click'); return; }
  const b = (e.target as HTMLElement).closest('[data-go]') as HTMLElement | null;
  if (!b) return;
  // configurações abertas durante a partida: só dá para ir à mira e voltar
  if (settingsDone && b.dataset.go !== 'scr-crosshair') return;
  audio.init(isTouch() || settings.forceMobile);
  audio.ui('click');
  const go = b.dataset.go!;
  if (go === 'hud') { menu.classList.remove('on'); syncScene(); openHudEditor(() => show(squad ? 'scr-squad' : 'scr-main')); }
  else if (go === 'scr-play') {
    if (squad) { show('scr-squad'); return; }
    if (playTab === 'on') fillOnline();
    show(go);
  } else show(go);
});

document.getElementById('home-squad-btn')!.onclick = () => {
  audio.init(isTouch() || settings.forceMobile);
  audio.ui('click');
  if (squad) { show('scr-squad'); return; }
  setTab('on');
  show('scr-play');
};

document.getElementById('tb-squad')!.onclick = () => {
  if (squad && !settingsDone) { audio.ui('click'); show('scr-squad'); }
};

function syncPlayGoLabel() {
  const btn = document.getElementById('play-go') as HTMLButtonElement;
  if (playTab === 'off') { btn.textContent = 'JOGAR'; return; }
  const code = normalizeSquadCode((document.getElementById('mp-code') as HTMLInputElement).value);
  btn.textContent = code ? 'ENTRAR NO SQUAD' : 'CRIAR SQUAD';
}

/** Marca o modo e o mapa escolhidos e mostra só as opções que valem para o modo. */
function syncPick() {
  menu.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) => b.classList.toggle('sel', b.dataset.mode === settings.mode));
  menu.querySelectorAll<HTMLElement>('[data-map]').forEach((b) => b.classList.toggle('sel', b.dataset.map === settings.mapId));
  const m = MODES[settings.mode];
  menu.querySelectorAll<HTMLElement>('[data-only="comp"]').forEach((e) => { e.style.display = settings.mode === 'competitive' ? '' : 'none'; });
  menu.querySelectorAll<HTMLElement>('[data-only="flex"]').forEach((e) => { e.style.display = m.tSize ? 'none' : ''; });
}
menu.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  const md = t.closest('[data-mode]') as HTMLElement | null;
  const mp = t.closest('[data-map]') as HTMLElement | null;
  if (!md && !mp) return;
  if (md) settings.mode = md.dataset.mode as typeof settings.mode;
  if (mp) settings.mapId = mp.dataset.map as typeof settings.mapId;
  audio.ui('click');
  saveSettings(settings);
  syncPick();
});
syncPick();

function setTab(tab: 'off' | 'on') {
  playTab = tab;
  menu.querySelectorAll<HTMLElement>('[data-tab]').forEach((x) => x.classList.toggle('on', x.dataset.tab === tab));
  menu.querySelectorAll<HTMLElement>('[data-pane]').forEach((x) => x.classList.toggle('on', x.dataset.pane === tab));
  if (tab === 'on') fillOnline();
  syncPlayGoLabel();
}

document.getElementById('play-go')!.onclick = () => {
  audio.init(isTouch() || settings.forceMobile);
  audio.ui('click');
  if (playTab === 'off') { void startOffline(); return; }
  const code = normalizeSquadCode((document.getElementById('mp-code') as HTMLInputElement).value);
  if (code) void joinSquadByCode(code); else void createSquad();
};

// ----------------------------------------------------------- configurações
function fillSettings() {
  menu.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-k]').forEach((inp) => {
    const k = inp.dataset.k as keyof Settings;
    const v = settings[k];
    if (inp instanceof HTMLInputElement && inp.type === 'checkbox') inp.checked = !!v;
    else inp.value = String(v);
    const out = inp.parentElement?.querySelector('output');
    if (out) out.textContent = fmtVal(inp, v);
    inp.oninput = inp.onchange = async () => {
      let val: unknown;
      if (inp instanceof HTMLInputElement && inp.type === 'checkbox') val = inp.checked;
      else if (inp instanceof HTMLInputElement && inp.type === 'range') val = Number(inp.value);
      else if (typeof settings[k] === 'number') val = Number(inp.value);
      else val = inp.value;
      (settings as any)[k] = val;
      if (out) out.textContent = fmtVal(inp, val);
      // predefinição global preenche as opções; mexer numa opção vira "Personalizada"
      if (k === 'gPreset' || (GFX_CORE_KEYS as string[]).includes(k)) settings.gAuto = false; // escolha manual: sem recalibração
      if (k === 'gPreset' && val !== 'custom') { applyGfxPreset(settings, val as Exclude<GfxPreset, 'custom'>); fillSettings(); }
      else if ((GFX_CORE_KEYS as string[]).includes(k) && settings.gPreset !== 'custom') {
        settings.gPreset = 'custom';
        const ps = menu.querySelectorAll<HTMLSelectElement>('[data-k="gPreset"]');
        ps.forEach((p) => { p.value = 'custom'; });
      }
      game?.applyGraphics();
      if (k === 'festive') menuScene?.applyFestive();
      if (k === 'gyro' && val === true) {
        const ok = await requestGyroPermission();
        if (!ok) { settings.gyro = false; (inp as HTMLInputElement).checked = false; alert('Giroscópio não disponível ou permissão negada.'); }
        else game?.input.enableGyro();
      }
      if (k === 'volume' || k.startsWith('vol') || k === 'hrtf') syncAudio();
      saveSettings(settings);
    };
  });
}
// ----------------------------------------------------------- teste de desempenho
document.getElementById('bench-run')!.onclick = async () => {
  if (game) { alert('Saia da partida para rodar o teste de desempenho.'); return; }
  const all = (document.getElementById('bench-maps') as HTMLSelectElement).value === 'all';
  const seconds = Number((document.getElementById('bench-sec') as HTMLSelectElement).value);
  const { runBench, benchCsv, benchReport } = await import('./bench');
  const { MAP_LIST } = await import('../shared/maps');
  const maps = all ? MAP_LIST.map((m) => m.id) : [settings.mapId];
  const presets = ['low', 'medium', 'high', 'ultra'] as const;
  const total = maps.length * presets.length * 2 * (seconds + 3);
  if (!confirm(`O teste leva cerca de ${Math.ceil(total / 60)} min (${maps.length} mapa(s) × 4 predefinições × antes/depois). Não mexa no mouse nem troque de aba. Esc cancela.`)) return;
  const host = document.createElement('div');
  host.className = 'bench-host';
  const label = document.createElement('div');
  label.className = 'bench-label';
  host.appendChild(label);
  document.body.appendChild(host);
  menuScene?.stop();
  let rows: Awaited<ReturnType<typeof runBench>> = [];
  try {
    rows = await runBench(host, { maps, presets: [...presets], seconds, compare: true }, (m) => { label.textContent = m; });
  } catch (e) {
    console.error(e);
    alert('O teste falhou: ' + (e as Error).message);
  }
  host.remove();
  menuScene?.start();
  if (rows.length) showBenchResults(rows, benchCsv(rows), JSON.stringify(benchReport(rows), null, 1));
};

function showBenchResults(rows: import('./bench').BenchRow[], csv: string, json: string) {
  const el = document.createElement('div');
  el.className = 'bench-res';
  const f = (v: number | null) => (v === null ? 'n/d' : v.toFixed(1));
  const byKey = new Map(rows.map((r) => [`${r.map}|${r.preset}|${r.variant}`, r]));
  el.innerHTML = `<div class="bench-box"><h3>Teste de desempenho</h3>
    <p class="muted">Tempo de quadro limitado pelo vsync (FPS não passa da taxa do monitor). Para ver a folga, olhe a coluna GPU (n/d = o navegador não expõe o timer).</p>
    <table><tr><th>Mapa</th><th>Predef.</th><th>Versão</th><th>FPS</th><th>Quadro ms</th><th>p95</th><th>Pior</th><th>CPU ms</th><th>GPU ms</th><th>GPU p95</th><th>Draw calls</th><th>Triâng.</th><th>Resolução</th></tr>
    ${rows.map((r) => {
      const base = r.variant === 'atual' ? byKey.get(`${r.map}|${r.preset}|antes`) : undefined;
      const d = base && base.gpuMs !== null && r.gpuMs !== null ? ` (${r.gpuMs - base.gpuMs >= 0 ? '+' : ''}${(r.gpuMs - base.gpuMs).toFixed(1)})` : '';
      return `<tr><td>${r.map}</td><td>${r.preset}</td><td>${r.variant}</td><td>${r.fps.toFixed(0)}</td><td>${f(r.avgMs)}</td><td>${f(r.p95)}</td><td>${f(r.worst)}</td><td>${f(r.cpuMs)}</td><td>${f(r.gpuMs)}${d}</td><td>${f(r.gpuP95)}</td><td>${r.calls}</td><td>${(r.tris / 1000).toFixed(0)}k</td><td>${r.w}×${r.h}</td></tr>`;
    }).join('')}</table>
    <div class="bench-btns"><button type="button" data-a="json">Baixar JSON</button><button type="button" data-a="csv">Baixar CSV</button><button type="button" class="ghost" data-a="close">Fechar</button></div></div>`;
  const dl = (name: string, text: string, type: string) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  el.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
    b.onclick = () => {
      if (b.dataset.a === 'json') dl('ebrashot-desempenho.json', json, 'application/json');
      if (b.dataset.a === 'csv') dl('ebrashot-desempenho.csv', csv, 'text/csv');
      if (b.dataset.a === 'close') el.remove();
    };
  });
  document.body.appendChild(el);
}

// ----------------------------------------------------------- teclas
let bindWait: { a: Action; slot: number; btn: HTMLButtonElement } | null = null;
function renderBinds() {
  const b = resolveBinds(settings.binds);
  const box = menu.querySelector('.binds') as HTMLElement;
  box.innerHTML = BIND_GROUPS.map(([g, list]) => `<div class="bind-group"><h4>${g}</h4>${list.map(([a, label]) =>
    `<div class="srow bind-row"><span>${label}</span><div class="sctl">${[0, 1].map((i) =>
      `<button type="button" class="bind-key ${b[a][i] ? '' : 'empty'}" data-bind="${a}" data-slot="${i}">${b[a][i] ? keyLabel(b[a][i]) : '—'}</button>`).join('')}</div></div>`).join('')}</div>`).join('');
}
function setBind(a: Action, slot: number, code: string | null) {
  const b = resolveBinds(settings.binds);
  const keys = b[a].slice();
  if (code) {
    // a tecla sai de qualquer outra ação (evita duas ações na mesma tecla sem querer)
    for (const k of Object.keys(b) as Action[]) if (k !== a) b[k] = b[k].filter((x) => x !== code);
    keys[slot] = code;
  } else keys.splice(slot, 1);
  b[a] = keys.filter(Boolean).filter((x, i, l) => l.indexOf(x) === i).slice(0, 2);
  settings.binds = b;
  saveSettings(settings);
  game?.input.setBinds(b);
  renderBinds();
}
menu.querySelector('.binds')!.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest('[data-bind]') as HTMLButtonElement | null;
  if (!btn) return;
  e.preventDefault();
  if (bindWait) bindWait.btn.classList.remove('wait');
  bindWait = { a: btn.dataset.bind as Action, slot: Number(btn.dataset.slot), btn };
  btn.classList.add('wait'); btn.textContent = 'Aperte...';
});
const captureBind = (code: string, ev: Event) => {
  if (!bindWait) return;
  ev.preventDefault(); ev.stopPropagation();
  const w = bindWait; bindWait = null;
  if (code === 'Escape') { renderBinds(); return; }
  setBind(w.a, w.slot, code === 'Backspace' || code === 'Delete' ? null : code);
};
window.addEventListener('keydown', (e) => captureBind(e.code, e), true);
// o clique que abre a espera acontece antes dela existir; o próximo botão do mouse vira a tecla
window.addEventListener('mousedown', (e) => captureBind(`Mouse${e.button}`, e), true);
window.addEventListener('contextmenu', (e) => { if (bindWait) e.preventDefault(); }, true);
document.getElementById('binds-reset')!.onclick = () => { settings.binds = {}; saveSettings(settings); game?.input.setBinds(resolveBinds({})); renderBinds(); };
renderBinds();

// predefinições de viewmodel do CS:GO (viewmodel_presetpos 1/2/3)
const VM_PRESETS: Record<string, Partial<Settings>> = {
  desktop: { vmFov: 60, vmX: 1, vmY: 1, vmZ: -1 },
  couch: { vmFov: 54, vmX: 0, vmY: 0, vmZ: -2 },
  classic: { vmFov: 54, vmX: 2.5, vmY: 0, vmZ: -1.5 },
};
menu.querySelectorAll<HTMLButtonElement>('[data-vm]').forEach((b) => {
  b.onclick = () => { Object.assign(settings, VM_PRESETS[b.dataset.vm!]); saveSettings(settings); fillSettings(); game?.applyGraphics(); };
});

document.getElementById('set-back')!.onclick = () => {
  saveSettings(settings);
  if (settingsDone) { const d = settingsDone; settingsDone = null; menu.classList.remove('on', 'ingame'); d(); }
  else show(squad ? 'scr-squad' : 'scr-main');
};

function openSettingsInGame(done: () => void) {
  settingsDone = done;
  menu.classList.add('ingame');
  menuScene?.stop();
  show('scr-settings');
}

// ----------------------------------------------------------- partida
async function enterFullscreen() {
  if (!(isTouch() || settings.forceMobile)) {
    // PC: tela cheia trava Ctrl+W/Ctrl+R/Ctrl+número (Chrome/Edge); sem ela, fica só o aviso ao fechar
    if (settings.pcFullscreen) await enterGameFullscreen();
    return;
  }
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' } as FullscreenOptions);
    await (screen.orientation as any)?.lock?.('landscape');
  } catch { /* opcional */ }
}

// O código da partida (render, HUD, simulação offline, bots) fica em chunks separados,
// carregados em segundo plano depois que o menu aparece. Assim o menu fica pronto antes.
let gameChunks: Promise<[typeof import('./game'), typeof import('./localConnection')]> | null = null;
function loadGameChunks() {
  if (!gameChunks) {
    gameChunks = Promise.all([import('./game'), import('./localConnection')]);
    gameChunks.catch(() => { gameChunks = null; }); // permite tentar de novo se a rede falhar
  }
  return gameChunks;
}
const prefetch = () => { void loadGameChunks().catch(() => {}); };
if ('requestIdleCallback' in window) requestIdleCallback(prefetch, { timeout: 3000 });
else setTimeout(prefetch, 1500);

let launching = false;

async function startOffline() {
  if (launching || game) return;
  void enterFullscreen();
  launching = true;
  try {
    const [, { LocalConnection }] = await loadGameChunks();
    // Premier: escolha e banimento contra o capitão bot antes de entrar
    let map = settings.mapId, team: Team | undefined;
    if (MODES[settings.mode].veto) {
      const r = await localVeto(Math.random() < 0.5 ? 'T' : 'CT');
      if (!r) return;
      map = r.map; team = r.team;
    }
    const conn = new LocalConnection(settings.name || 'Jogador', {
      bots: settings.botsPerTeam, difficulty: settings.difficulty, mode: settings.mode, map, team,
      maxRounds: settings.mode === 'competitive' ? settings.maxRounds : undefined,
    });
    await launch(conn);
  } finally { launching = false; }
}

async function launch(conn: Connection) {
  let GameCls: typeof Game;
  try {
    GameCls = (await loadGameChunks())[0].Game;
  } catch {
    conn.close();
    alert('Não foi possível carregar o jogo. Verifique a conexão e tente de novo.');
    return;
  }
  (window as any).__ebrashot = () => game;
  menu.classList.remove('on');
  menuScene?.stop();
  game = new GameCls(app, {
    settings, conn, audio,
    onExit: (reason) => {
      game = null; settingsDone = null; menu.classList.remove('ingame');
      if (!(isTouch() || settings.forceMobile)) void exitGameFullscreen();
      show('scr-main');
      if (reason) alert(reason);
    },
    onOpenSettings: openSettingsInGame,
  });
}

// fechar ou recarregar a aba no meio da partida pede confirmação (fora da tela cheia é a única proteção contra Ctrl+W)
guardUnload(() => game !== null);

// ----------------------------------------------------------- multiplayer & squad
const mpName = document.getElementById('mp-name') as HTMLInputElement;
const mpCode = document.getElementById('mp-code') as HTMLInputElement;
const mpUrl = document.getElementById('mp-url') as HTMLInputElement;
const mpStatus = document.getElementById('mp-status')!;

function setMpStatus(msg: string, isError = false) {
  mpStatus.textContent = msg;
  mpStatus.classList.toggle('err', isError);
}

function getServerUrl(): string {
  const v = mpUrl.value.trim();
  return v || defaultServerUrl();
}

function getPlayerName(): string {
  const n = mpName.value.trim() || settings.name.trim() || 'Jogador';
  settings.name = n;
  saveSettings(settings);
  const nm = menu.querySelector('.tb-name');
  if (nm) nm.textContent = n;
  return n;
}

function updateTopSquadPill() {
  const el = document.getElementById('tb-squad')!;
  if (squad) {
    el.textContent = `SQUAD ${squad.state.code}`;
    el.classList.add('on');
  } else {
    el.textContent = '';
    el.classList.remove('on');
  }
}

function clearSquadQueryParam() {
  const u = new URL(location.href);
  if (u.searchParams.has('squad')) {
    u.searchParams.delete('squad');
    history.replaceState(null, '', u.pathname + (u.search || '') + u.hash);
  }
}

function fillOnline() {
  mpName.value = settings.name;
  if (!mpUrl.value) mpUrl.value = defaultServerUrl();
  syncPlayGoLabel();
  void refreshRooms();
}

async function refreshRooms() {
  const url = getServerUrl();
  const box = document.getElementById('mp-rooms')!;
  box.innerHTML = '<p class="muted">Buscando salas...</p>';
  try {
    const rooms = await listRooms(url);
    box.innerHTML = rooms.length
      ? rooms.map((r) => `
          <button type="button" class="room" data-code="${esc(r.code)}">
            <div><b>${esc(r.name)}</b> <small class="room-code">${esc(r.code)}</small></div>
            <span><i class="room-st ${r.status}">${r.status === 'lobby' ? 'Lobby' : 'Em jogo'}</i> · ${esc(modeName(r.mode))} · ${esc(mapName(r.map))} · ${r.humans} humanos · ${r.players}/${r.max}</span>
            ${r.status === 'playing' ? `<span class="room-watch" data-watch="${esc(r.code)}" title="Assistir sem jogar">👁 Assistir</span>` : ''}
          </button>`).join('')
      : '<p class="muted">Nenhuma sala pública ativa. Crie um squad ou entre com um código!</p>';
    box.querySelectorAll<HTMLButtonElement>('.room').forEach((b) => {
      b.onclick = () => { void joinSquadByCode(b.dataset.code!); };
    });
    box.querySelectorAll<HTMLElement>('.room-watch').forEach((w) => {
      w.onclick = (e) => { e.stopPropagation(); void spectateByCode(w.dataset.watch!); };
    });
    if (!mpStatus.classList.contains('err')) setMpStatus('Servidor online. Crie um squad ou entre com o código de um amigo.');
  } catch (err) {
    box.innerHTML = '';
    setMpStatus(`Servidor indisponível (${(err as Error).message}). Rode "npm run dev" ou "npm start" para hospedar.`, true);
  }
}

function attachSquadSession(session: SquadSession) {
  squad?.leave();
  squad = session;
  updateTopSquadPill();
  const chatLog = document.getElementById('sq-chat-log')!;
  chatLog.innerHTML = `<div class="sq-chat-sys">Squad <b>${esc(session.state.code)}</b> pronto! Envie o código ou o link para seus amigos.</div>`;
  const sqMsg = document.getElementById('sq-msg')!;
  sqMsg.textContent = '';
  sqMsg.classList.remove('err');

  session.onUpdate = (s) => renderSquad(s);
  session.onChat = (m) => {
    const rowEl = document.createElement('div');
    rowEl.className = 'sq-chat-row';
    const tmCls = m.team === 'T' ? 'T' : m.team === 'CT' ? 'CT' : '';
    rowEl.innerHTML = `<b class="${tmCls}">${esc(m.from)}:</b> <span>${esc(m.text)}</span>`;
    chatLog.appendChild(rowEl);
    chatLog.scrollTop = chatLog.scrollHeight;
  };
  session.onError = (msg) => {
    sqMsg.textContent = msg;
    sqMsg.classList.add('err');
    audio.ui('deny');
  };
  session.onStart = (conn) => {
    squad = null;
    updateTopSquadPill();
    clearSquadQueryParam();
    void enterFullscreen();
    void launch(conn);
  };
  session.onClose = (reason) => {
    squad = null;
    updateTopSquadPill();
    clearSquadQueryParam();
    if (!game) {
      setTab('on');
      show('scr-play');
      setMpStatus(reason, true);
    }
  };

  renderSquad(session.state);
  show('scr-squad');
}

function renderSquad(s: SquadState) {
  const isHost = s.you === s.hostId;
  const me = s.members.find((m) => m.id === s.you);
  if (s.veto) {
    const myTeam = me && me.team !== 'auto' ? me.team : null;
    showVeto(s.veto, {
      myTeam, canAct: !!myTeam && s.veto.cap[myTeam] === s.you,
      onBan: (map) => { audio.ui('click'); squad?.vetoBan(map); },
      onSide: (side) => { audio.ui('click'); squad?.vetoSide(side); },
    });
  } else hideVeto();

  document.getElementById('sq-title')!.textContent = s.name;
  document.getElementById('sq-code-val')!.textContent = s.code;
  const visBadge = document.getElementById('sq-vis-badge')!;
  visBadge.textContent = s.cfg.isPrivate ? 'PRIVADO' : 'PÚBLICO';
  visBadge.classList.toggle('pub', !s.cfg.isPrivate);
  document.getElementById('sq-count')!.textContent = `${s.members.length} / ${s.max}`;

  // botões de escolha de time do jogador local
  menu.querySelectorAll<HTMLButtonElement>('[data-sqteam]').forEach((b) => {
    b.classList.toggle('on', b.dataset.sqteam === (me?.team ?? 'auto'));
  });

  // listas por time
  const renderList = (elId: string, list: SquadState['members']) => {
    const box = document.getElementById(elId)!;
    box.innerHTML = list.length
      ? list.map((m) => `
          <div class="sq-member ${m.id === s.you ? 'me' : ''}">
            <div class="sq-m-name">
              ${m.host ? '<span class="sq-crown" title="Líder do squad">★</span>' : ''}
              <b>${esc(m.name)}</b>
              ${m.id === s.you ? '<small>(você)</small>' : ''}
            </div>
            <div class="sq-m-right">
              ${m.ready ? '<span class="sq-ready">PRONTO</span>' : '<span class="sq-wait">...</span>'}
              ${isHost && m.id !== s.you ? `<button type="button" class="sq-kick" data-kick="${m.id}" title="Remover do squad">✕</button>` : ''}
            </div>
          </div>`).join('')
      : '<div class="sq-empty">Nenhum jogador</div>';
    box.querySelectorAll<HTMLButtonElement>('[data-kick]').forEach((b) => {
      b.onclick = () => { audio.ui('click'); squad?.kick(Number(b.dataset.kick)); };
    });
  };

  const listT = s.members.filter((m) => m.team === 'T');
  const listCT = s.members.filter((m) => m.team === 'CT');
  const listAuto = s.members.filter((m) => m.team === 'auto');
  document.getElementById('sq-nt')!.textContent = String(listT.length);
  document.getElementById('sq-nct')!.textContent = String(listCT.length);
  document.getElementById('sq-na')!.textContent = String(listAuto.length);
  renderList('sq-list-T', listT);
  renderList('sq-list-CT', listCT);
  renderList('sq-list-auto', listAuto);
  document.getElementById('sq-auto-wrap')!.classList.toggle('empty', listAuto.length === 0);

  // configurações (editáveis só pelo líder)
  const botsSel = document.getElementById('sq-bots') as HTMLSelectElement;
  const diffSel = document.getElementById('sq-diff') as HTMLSelectElement;
  const roundsSel = document.getElementById('sq-rounds') as HTMLSelectElement;
  const privChk = document.getElementById('sq-priv') as HTMLInputElement;
  const modeSel = document.getElementById('sq-mode') as HTMLSelectElement;
  const mapSel = document.getElementById('sq-map') as HTMLSelectElement;
  modeSel.value = s.cfg.mode;
  mapSel.value = s.cfg.map;
  // Wingman/Retomada têm times fixos e só o Competitivo deixa escolher os rounds
  document.getElementById('sq-bots-row')!.style.display = MODES[s.cfg.mode].tSize ? 'none' : '';
  document.getElementById('sq-rounds-row')!.style.display = s.cfg.mode === 'competitive' ? '' : 'none';
  botsSel.value = String(s.cfg.botsPerTeam);
  diffSel.value = String(s.cfg.difficulty);
  roundsSel.value = String(s.cfg.maxRounds);
  privChk.checked = s.cfg.isPrivate;
  botsSel.disabled = diffSel.disabled = roundsSel.disabled = privChk.disabled = modeSel.disabled = mapSel.disabled = !isHost;
  document.getElementById('sq-cfg-role')!.textContent = isHost ? 'Você é o líder' : 'Somente o líder altera';

  // botão principal de ação
  const actBtn = document.getElementById('sq-action') as HTMLButtonElement;
  if (isHost) {
    actBtn.textContent = 'INICIAR PARTIDA';
    actBtn.classList.remove('alt');
  } else if (me?.ready) {
    actBtn.textContent = 'PRONTO · AGUARDANDO LÍDER';
    actBtn.classList.add('alt');
  } else {
    actBtn.textContent = 'MARCAR PRONTO';
    actBtn.classList.remove('alt');
  }
  updateTopSquadPill();
}

async function createSquad() {
  const name = getPlayerName();
  const url = getServerUrl();
  setMpStatus('Criando squad...');
  try {
    const session = await SquadSession.create(url, name, {
      botsPerTeam: settings.botsPerTeam,
      difficulty: settings.difficulty,
      maxRounds: settings.maxRounds,
      isPrivate: true,
      mode: settings.mode,
      map: settings.mapId,
    });
    attachSquadSession(session);
  } catch (err) {
    setMpStatus((err as Error).message, true);
    audio.ui('deny');
  }
}

/** Assiste uma partida em andamento (espectador com câmera livre, atraso de 10 s). */
async function spectateByCode(rawCode: string) {
  const code = normalizeSquadCode(rawCode);
  if (!code) { setMpStatus('Digite o código da sala que você quer assistir.', true); mpCode.focus(); return; }
  setMpStatus(`Conectando como espectador em ${code}...`);
  try {
    const conn = await WsConnection.spectate(getServerUrl(), code);
    void enterFullscreen();
    void launch(conn);
  } catch (err) {
    setMpStatus((err as Error).message, true);
    audio.ui('deny');
  }
}

async function joinSquadByCode(rawCode: string) {
  const code = normalizeSquadCode(rawCode);
  if (!code) { setMpStatus('Digite um código de squad válido.', true); mpCode.focus(); return; }
  const name = getPlayerName();
  const url = getServerUrl();
  setMpStatus(`Entrando no squad ${code}...`);
  try {
    const res = await SquadSession.join(url, code, name);
    if (res.mode === 'lobby') {
      attachSquadSession(res.session);
    } else {
      clearSquadQueryParam();
      void enterFullscreen();
      void launch(res.conn);
    }
  } catch (err) {
    setMpStatus((err as Error).message, true);
    audio.ui('deny');
  }
}

// eventos da tela online e do lobby de squad
mpCode.oninput = () => {
  mpCode.value = normalizeSquadCode(mpCode.value);
  syncPlayGoLabel();
};
mpCode.onkeydown = (e) => { if (e.key === 'Enter') void joinSquadByCode(mpCode.value); };
mpName.onkeydown = (e) => { if (e.key === 'Enter' && normalizeSquadCode(mpCode.value)) void joinSquadByCode(mpCode.value); };
document.getElementById('sq-create-btn')!.onclick = () => { audio.init(isTouch() || settings.forceMobile); audio.ui('click'); void createSquad(); };
document.getElementById('sq-watch-btn')!.onclick = () => { audio.init(isTouch() || settings.forceMobile); audio.ui('click'); void spectateByCode(mpCode.value); };
const demoFile = document.getElementById('demo-file') as HTMLInputElement;
document.getElementById('demo-open')!.onclick = () => { audio.init(isTouch() || settings.forceMobile); audio.ui('click'); demoFile.value = ''; demoFile.click(); };
demoFile.onchange = async () => {
  const f = demoFile.files?.[0];
  if (!f || game || launching) return;
  try {
    const { readDemo, DemoConnection } = await import('./demo');
    const d = await readDemo(f);
    await launch(new DemoConnection(d));
  } catch (err) {
    alert(`Não foi possível abrir a demo: ${(err as Error).message}`);
  }
};
document.getElementById('sq-join-btn')!.onclick = () => { audio.init(isTouch() || settings.forceMobile); audio.ui('click'); void joinSquadByCode(mpCode.value); };
document.getElementById('mp-refresh')!.onclick = () => { audio.ui('click'); void refreshRooms(); };
document.getElementById('mp-url-reset')!.onclick = () => { mpUrl.value = defaultServerUrl(); void refreshRooms(); };

document.getElementById('sq-copy-code')!.onclick = async (e) => {
  if (!squad) return;
  audio.ui('click');
  if (await copyText(squad.state.code)) flashBtn(e.currentTarget as HTMLButtonElement, 'Copiado!');
};
document.getElementById('sq-copy-link')!.onclick = async (e) => {
  if (!squad) return;
  audio.ui('click');
  if (await copyText(squadInviteUrl(squad.state.code))) flashBtn(e.currentTarget as HTMLButtonElement, 'Link copiado!');
};
document.getElementById('sq-leave')!.onclick = () => {
  audio.ui('click');
  squad?.leave();
  squad = null;
  updateTopSquadPill();
  clearSquadQueryParam();
  setTab('on');
  show('scr-play');
};

menu.querySelectorAll<HTMLButtonElement>('[data-sqteam]').forEach((b) => {
  b.onclick = () => { audio.ui('click'); squad?.setTeam(b.dataset.sqteam as SquadTeam); };
});

const sendSquadCfg = () => {
  if (!squad || squad.state.you !== squad.state.hostId) return;
  squad.updateConfig({
    botsPerTeam: Number((document.getElementById('sq-bots') as HTMLSelectElement).value),
    difficulty: Number((document.getElementById('sq-diff') as HTMLSelectElement).value),
    maxRounds: Number((document.getElementById('sq-rounds') as HTMLSelectElement).value),
    isPrivate: (document.getElementById('sq-priv') as HTMLInputElement).checked,
    mode: (document.getElementById('sq-mode') as HTMLSelectElement).value as ModeId,
    map: (document.getElementById('sq-map') as HTMLSelectElement).value as MapId,
  });
};
document.getElementById('sq-bots')!.onchange = sendSquadCfg;
document.getElementById('sq-diff')!.onchange = sendSquadCfg;
document.getElementById('sq-rounds')!.onchange = sendSquadCfg;
document.getElementById('sq-priv')!.onchange = sendSquadCfg;
document.getElementById('sq-mode')!.onchange = sendSquadCfg;
document.getElementById('sq-map')!.onchange = sendSquadCfg;

document.getElementById('sq-action')!.onclick = () => {
  if (!squad) return;
  audio.init(isTouch() || settings.forceMobile);
  audio.ui('click');
  const s = squad.state;
  if (s.you === s.hostId) {
    squad.startMatch();
  } else {
    const me = s.members.find((m) => m.id === s.you);
    squad.setReady(!me?.ready);
  }
};

const sqChatIn = document.getElementById('sq-chat-in') as HTMLInputElement;
const sendLobbyChat = () => {
  const txt = sqChatIn.value.trim();
  if (!txt || !squad) return;
  squad.sendChat(txt);
  sqChatIn.value = '';
};
document.getElementById('sq-chat-send')!.onclick = sendLobbyChat;
sqChatIn.onkeydown = (e) => { if (e.key === 'Enter') sendLobbyChat(); };

// atalhos de URL: ?play=offline ou ?squad=CODIGO
const params = new URLSearchParams(location.search);
const inviteCode = normalizeSquadCode(params.get('squad') ?? '');
show('scr-main');
const rejoin = loadRejoin();
if (rejoin) {
  // a aba foi recarregada no meio de uma partida online: tenta voltar para a mesma vaga
  WsConnection.rejoin(rejoin)
    .then((conn) => { if (!game) void launch(conn); else conn.close(); })
    .catch(() => saveRejoin(null));
}
if (params.get('play') === 'offline') {
  void startOffline();
} else if (inviteCode) {
  setTab('on');
  show('scr-play');
  mpCode.value = inviteCode;
  syncPlayGoLabel();
  if (settings.name && settings.name !== 'Jogador') {
    void joinSquadByCode(inviteCode);
  } else {
    setMpStatus(`Convite recebido para o squad ${inviteCode}! Digite seu nome e clique em ENTRAR.`);
    mpName.focus();
    mpName.select();
  }
}
