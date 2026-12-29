import type { Team } from '../../shared/constants';
import type { MapData } from '../../shared/map';
import type { V3 } from '../../shared/math';
import type { DmgRow, GameEvent, MatchStat, PlayerNet, RoundHist, Snapshot } from '../../shared/protocol';
import { type CrosshairCfg, drawCrosshair } from '../crosshair';
import { type BuyItemId, GEAR_ITEMS, SHOP, type ShopEntry, WEAPONS, priceFor } from '../../shared/weapons';
import { MAP_LIST } from '../../shared/maps';
import { MODES } from '../../shared/modes';

const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;

function el(tag: string, cls: string, html = '') {
  const e = document.createElement(tag);
  e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

/** Categorias da loja radial, na ordem das teclas 1..n. */
const BUY_CATS = [...new Set(SHOP.map((s) => s.category))];

/** Caminho SVG de um setor de anel (ângulos em radianos, 0 = topo, sentido horário). */
function wedgePath(r0: number, r1: number, a0: number, a1: number) {
  const pt = (r: number, a: number) => `${(Math.sin(a) * r).toFixed(1)},${(-Math.cos(a) * r).toFixed(1)}`;
  const big = a1 - a0 > Math.PI ? 1 : 0;
  return `M${pt(r0, a0)} L${pt(r1, a0)} A${r1},${r1} 0 ${big} 1 ${pt(r1, a1)} L${pt(r0, a1)} A${r0},${r0} 0 ${big} 0 ${pt(r0, a0)} Z`;
}

const fmtTime = (s: number) => { const t = Math.max(0, Math.ceil(s)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };

export interface HudState {
  hp: number; armor: number; helmet: boolean; money: number; weaponName: string; mag: number; res: number; showAmmo: boolean;
  inacc: number; scoped: boolean; alive: boolean; plantP: number; defuseP: number; hostP: number; canBuy: boolean; hint: string; spectating: string;
  fps: number; ping: number; kit: boolean; c4: boolean;
  /** abertura dinâmica da mira (px CSS), deslocamento do recoil (px CSS), gap da arma (px CSS) e se está assistindo alguém */
  /** mostra vida/colete/arma (vivo ou assistindo alguém) */
  panels: boolean;
  spreadPx: number; recoilX: number; recoilY: number; weaponGapPx: number; specActive: boolean;
}

/** HUD em DOM, atualizado apenas quando os valores mudam. */
export class Hud {
  root: HTMLElement;
  private cache: Record<string, string> = {};
  private killfeed: HTMLElement;
  private radar: HTMLCanvasElement;
  private radarCtx: CanvasRenderingContext2D;
  private radarMap: HTMLCanvasElement;
  private radarScale = 2.2;
  private buyEl: HTMLElement;
  private scoreEl: HTMLElement;
  private flashEl: HTMLElement;
  private dmgEl: HTMLElement;
  private bannerEl: HTMLElement;
  private toastEl: HTMLElement;
  private hitEl: HTMLElement;
  private crossEl: HTMLCanvasElement;
  private crossCtx: CanvasRenderingContext2D;
  private crossVer = 1;
  private scopeEl: HTMLElement;
  private progEl: HTMLElement;
  private flashLeft = 0;
  private flashDur = 0;
  private dmgT = 0;
  private hitT = 0;
  private bannerT = 0;
  private toastT = 0;
  buyOpen = false;
  scoreOpen = false;
  onBuy: (item: BuyItemId) => void = () => {};
  onBuyClose: () => void = () => {};
  onCard: (i: number) => void = () => {};
  onRandom: () => void = () => {};
  /** Retomada: a roda mostra as cartas; Mata-mata: ganha o botão de armas aleatórias */
  buySpecial: { kind: 'cards'; cards: string[]; card: number } | { kind: 'dm'; rnd: boolean; now: boolean } | null = null;

  constructor(private map: MapData, mobile: boolean, private xh: () => CrosshairCfg) {
    this.root = document.getElementById('hud')!;
    this.root.innerHTML = '';
    this.root.classList.toggle('mobile', mobile);
    const top = el('div', 'hud-top', `
      <div class="score-box">
        <div class="ts T"><span class="alive alive-t">0</span><b class="sc-t">0</b></div>
        <div class="timer"><span class="tm">0:00</span><span class="bomb-ico">💣</span></div>
        <div class="ts CT"><b class="sc-ct">0</b><span class="alive alive-ct">0</span></div>
      </div>`);
    this.root.appendChild(top);
    this.radar = el('canvas', 'radar') as HTMLCanvasElement;
    const rs = mobile ? 140 : 190;
    this.radar.width = this.radar.height = rs * 2;
    this.radar.style.width = this.radar.style.height = rs + 'px';
    this.radarCtx = this.radar.getContext('2d')!;
    this.root.appendChild(this.radar);
    this.radarMap = this.buildRadarMap();
    this.root.appendChild(el('div', 'money', '<span class="mo">$800</span><span class="mo-delta"></span>'));
    this.root.appendChild(el('div', 'bottom-left', `
      <div class="hp"><span class="ico">✚</span><span class="hpv">100</span><i class="bar"><i class="hpb"></i></i></div>
      <div class="ar"><span class="ico">⛨</span><span class="arv">0</span><i class="bar"><i class="arb"></i></i></div>
      <div class="kit-ico">🔧</div><div class="c4-ico">C4</div>`));
    this.root.appendChild(el('div', 'bottom-right', '<div class="wname"></div><div class="ammo"><span class="mag">0</span><span class="res">/ 0</span></div>'));
    this.killfeed = el('div', 'killfeed');
    this.root.appendChild(this.killfeed);
    this.crossEl = el('canvas', 'crosshair') as HTMLCanvasElement;
    this.crossCtx = this.crossEl.getContext('2d')!;
    this.root.appendChild(this.crossEl);
    this.setCrosshair();
    this.hitEl = el('div', 'hitmarker', '<i></i><i></i><i></i><i></i>');
    this.root.appendChild(this.hitEl);
    this.scopeEl = el('div', 'scope-overlay', '<div class="scope-hole"></div><i class="sh"></i><i class="sv"></i>');
    this.root.appendChild(this.scopeEl);
    this.progEl = el('div', 'progress', '<div class="plabel"></div><div class="pbar"><div class="pfill"></div></div>');
    this.root.appendChild(this.progEl);
    this.root.appendChild(el('div', 'hint'));
    this.root.appendChild(el('div', 'spectate'));
    this.root.appendChild(el('div', 'fps'));
    this.bannerEl = el('div', 'banner');
    this.root.appendChild(this.bannerEl);
    this.toastEl = el('div', 'toast');
    this.root.appendChild(this.toastEl);
    this.dmgEl = el('div', 'damage-vignette');
    this.root.appendChild(this.dmgEl);
    this.flashEl = el('div', 'flash-overlay');
    this.root.appendChild(this.flashEl);
    this.buyEl = el('div', 'buy-menu');
    this.root.appendChild(this.buyEl);
    this.scoreEl = el('div', 'scoreboard');
    this.root.appendChild(this.scoreEl);
  }

  /** Avisa que a configuração da mira mudou (redesenha no próximo frame). */
  setCrosshair() {
    this.crossVer++;
    this.root.style.setProperty('--sniper', this.xh().sniperWidth + 'px');
  }

  private drawCross(s: HudState) {
    const cfg = this.xh();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const css = 260;
    const px = Math.round(css * dpr);
    if (this.crossEl.width !== px) { this.crossEl.width = this.crossEl.height = px; this.crossEl.style.width = this.crossEl.style.height = css + 'px'; this.crossVer++; }
    const spread = Math.min(110, s.spreadPx);
    const scale = (window.innerHeight / 1080) * dpr;
    const key = `${this.crossVer}|${Math.round(spread * dpr)}|${Math.round(s.weaponGapPx)}|${scale.toFixed(3)}`;
    if (this.cache['xh'] !== key) { this.cache['xh'] = key; drawCrosshair(this.crossCtx, cfg, spread * dpr, scale, s.weaponGapPx * dpr); }
    const rx = cfg.recoil && s.alive ? Math.round(s.recoilX) : 0, ry = cfg.recoil && s.alive ? Math.round(s.recoilY) : 0;
    const tr = `translate(calc(-50% + ${rx}px), calc(-50% + ${ry}px))`;
    if (this.cache['xhT'] !== tr) { this.cache['xhT'] = tr; this.crossEl.style.transform = tr; }
  }

  private bar(sel: string, pct: number) {
    const v = `${Math.max(0, Math.min(100, pct))}%`;
    if (this.cache[sel + '|w'] === v) return;
    this.cache[sel + '|w'] = v;
    const e = $(sel, this.root);
    if (e) e.style.width = v;
  }

  private set(sel: string, text: string, prop: 'text' | 'html' = 'text') {
    if (this.cache[sel] === text) return;
    this.cache[sel] = text;
    const e = $(sel, this.root);
    if (!e) return;
    if (prop === 'text') e.textContent = text; else e.innerHTML = text;
  }
  private toggle(sel: string, cls: string, on: boolean) {
    const k = sel + '|' + cls;
    const v = on ? '1' : '0';
    if (this.cache[k] === v) return;
    this.cache[k] = v;
    $(sel, this.root)?.classList.toggle(cls, on);
  }

  private buildRadarMap() {
    const m = this.map;
    const s = this.radarScale;
    const w = (m.bounds.x1 - m.bounds.x0) * s, h = (m.bounds.z1 - m.bounds.z0) * s;
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const c = cv.getContext('2d')!;
    c.fillStyle = 'rgba(30,26,20,0.0)'; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(190,196,200,0.8)';
    for (const r of m.walkable) c.fillRect((r.x0 - m.bounds.x0) * s, (r.z0 - m.bounds.z0) * s, (r.x1 - r.x0) * s, (r.z1 - r.z0) * s);
    c.fillStyle = 'rgba(55,62,70,0.9)';
    for (const b of m.boxes) {
      if (!b.vis || b.max.y > 3 || b.max.y < 0.5) continue;
      c.fillRect((b.min.x - m.bounds.x0) * s, (b.min.z - m.bounds.z0) * s, (b.max.x - b.min.x) * s, (b.max.z - b.min.z) * s);
    }
    c.fillStyle = 'rgba(200,40,30,0.35)';
    for (const k of ['A', 'B'] as const) {
      const r = m.sites[k];
      c.fillRect((r.x0 - m.bounds.x0) * s, (r.z0 - m.bounds.z0) * s, (r.x1 - r.x0) * s, (r.z1 - r.z0) * s);
    }
    return cv;
  }

  /** marcações (pings) visíveis no radar */
  radarMarks: (V3 & { color: string })[] = [];
  /** nome da região onde você está (embaixo do radar) */
  setCallout(text: string) {
    if (!this.calloutEl) { this.calloutEl = el('div', 'callout'); this.root.appendChild(this.calloutEl); }
    if (this.calloutEl.textContent !== text) this.calloutEl.textContent = text;
  }
  private calloutEl: HTMLElement | null = null;

  drawRadar(me: V3, yaw: number, myTeam: Team | null, players: { p: PlayerNet; pos: V3; yaw: number }[], bomb: Snapshot['bomb'], youId: number, zone?: Snapshot['zone']) {
    const c = this.radarCtx;
    const W = this.radar.width;
    const zoom = W / 190 / 1.0;
    const s = this.radarScale;
    c.save();
    c.clearRect(0, 0, W, W);
    // radar quadrado com cantos levemente arredondados
    const R = 14;
    c.beginPath();
    c.moveTo(R, 0); c.arcTo(W, 0, W, W, R); c.arcTo(W, W, 0, W, R); c.arcTo(0, W, 0, 0, R); c.arcTo(0, 0, W, 0, R);
    c.closePath();
    c.fillStyle = 'rgba(12,14,16,0.62)'; c.fill();
    c.clip();
    c.translate(W / 2, W / 2);
    c.scale(zoom, zoom);
    c.rotate(yaw);
    c.drawImage(this.radarMap, -(me.x - this.map.bounds.x0) * s, -(me.z - this.map.bounds.z0) * s);
    const tx = (p: V3) => [(p.x - me.x) * s, (p.z - me.z) * s] as const;
    c.font = 'bold 22px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle';
    if (zone) {
      // Último de Pé: escurece fora da zona, círculo atual (azul) e próximo (branco tracejado)
      const [zx, zy] = tx({ x: zone.x, y: 0, z: zone.z });
      c.save();
      c.beginPath(); c.rect(-4000, -4000, 8000, 8000); c.arc(zx, zy, zone.r * s, 0, Math.PI * 2, true);
      c.fillStyle = 'rgba(60,120,255,0.28)'; c.fill('evenodd');
      c.lineWidth = 3 / zoom; c.strokeStyle = '#5aa0ff';
      c.beginPath(); c.arc(zx, zy, zone.r * s, 0, Math.PI * 2); c.stroke();
      if (zone.tr < zone.r - 0.5) {
        const [nx, ny] = tx({ x: zone.tx, y: 0, z: zone.tz });
        c.setLineDash([8, 6]); c.strokeStyle = '#ffffff';
        c.beginPath(); c.arc(nx, ny, Math.max(1, zone.tr * s), 0, Math.PI * 2); c.stroke();
      }
      c.restore();
    }
    for (const k of (zone ? [] : ['A', 'B']) as ('A' | 'B')[]) {
      const [x, y] = tx(this.map.siteCenters[k]);
      c.save(); c.translate(x, y); c.rotate(-yaw); c.fillStyle = 'rgba(255,90,70,0.95)'; c.fillText(k, 0, 0); c.restore();
    }
    for (const { p, pos, yaw: py } of players) {
      if (!p.a || p.id === youId) continue;
      const friend = p.tm === myTeam;
      if (!friend && !p.sp) continue;
      const [x, y] = tx(pos);
      c.save(); c.translate(x, y); c.rotate(-py);
      c.fillStyle = friend ? (p.tm === 'T' ? '#e8b94a' : '#6fa8e8') : '#ff3b30';
      c.beginPath(); c.arc(0, 0, 6, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.moveTo(-4, -4); c.lineTo(0, -11); c.lineTo(4, -4); c.fill();
      if (p.c4) { c.fillStyle = '#ff4040'; c.fillRect(-3, -3, 6, 6); }
      c.restore();
    }
    // marcações dos aliados (losango pulsando)
    const pulse = 1 + Math.sin(performance.now() / 160) * 0.2;
    for (const mk of this.radarMarks) {
      const [x, y] = tx(mk);
      c.save(); c.translate(x, y); c.rotate(-yaw); c.scale(pulse, pulse);
      c.fillStyle = mk.color; c.strokeStyle = '#000'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(0, -9); c.lineTo(7, 0); c.lineTo(0, 9); c.lineTo(-7, 0); c.closePath(); c.fill(); c.stroke();
      c.restore();
    }
    if (bomb.st === 'planted' || bomb.st === 'dropped') {
      const [x, y] = tx(bomb);
      c.fillStyle = bomb.st === 'planted' ? (Math.sin(performance.now() / 120) > 0 ? '#ff2020' : '#802020') : '#ff8c1a';
      c.fillRect(x - 6, y - 4, 12, 8);
    }
    c.restore();
    // jogador no centro
    c.fillStyle = '#ffffff';
    c.beginPath(); c.moveTo(W / 2, W / 2 - 12); c.lineTo(W / 2 + 7, W / 2 + 8); c.lineTo(W / 2, W / 2 + 4); c.lineTo(W / 2 - 7, W / 2 + 8); c.fill();
  }

  update(dt: number, s: HudState, snap: Snapshot | null) {
    this.set('.hpv', String(Math.max(0, s.hp)));
    this.toggle('.hp', 'low', s.hp <= 25);
    this.set('.arv', String(s.armor) + (s.helmet ? '+' : ''));
    this.bar('.hpb', s.hp);
    this.bar('.arb', s.armor);
    this.set('.mo', `$${s.money}`);
    this.toggle('.money', 'canbuy', s.canBuy);
    this.toggle('.kit-ico', 'on', s.kit);
    this.toggle('.c4-ico', 'on', s.c4);
    this.set('.wname', s.weaponName);
    this.set('.mag', s.showAmmo ? String(s.mag) : '');
    this.set('.res', s.showAmmo ? `/ ${s.res}` : '');
    this.toggle('.ammo', 'low', s.showAmmo && s.mag <= 5);
    this.toggle('.bottom-left', 'hidden', !s.panels);
    this.toggle('.bottom-right', 'hidden', !s.panels);
    this.set('.hint', s.hint);
    this.set('.spectate', s.spectating);
    this.set('.fps', s.fps ? `${s.fps} FPS${s.ping ? ` · ${s.ping} ms` : ''}` : '');
    // mira personalizável
    const showCross = !s.scoped && (s.alive || (s.specActive && this.xh().showSpectating));
    this.toggle('.crosshair', 'hidden', !showCross);
    if (showCross) this.drawCross(s);
    this.toggle('.scope-overlay', 'on', s.scoped);
    // progresso plant/defuse
    const p = Math.max(s.plantP, s.defuseP, s.hostP);
    this.toggle('.progress', 'on', p > 0);
    if (p > 0) {
      this.set('.plabel', s.plantP > 0 ? 'Plantando a C4...' : s.hostP > 0 ? 'Pegando o refém...' : 'Desarmando...');
      ($('.pfill', this.root) as HTMLElement).style.width = `${Math.min(100, p * 100)}%`;
    }
    if (snap) {
      const r = snap.round;
      // dinheiro só existe nos modos com economia
      this.toggle('.money', 'hidden', MODES[r.mode]?.buy !== 'econ');
      if (MODES[r.mode]?.ffa) {
        // todos contra todos: seus abates x os do líder
        const mine = snap.players.find((x) => x.id === snap.you)?.k ?? 0;
        const top = Math.max(0, ...snap.players.map((x) => x.k));
        this.set('.sc-t', String(mine));
        this.set('.sc-ct', String(top));
      } else {
        this.set('.sc-t', String(r.sT));
        this.set('.sc-ct', String(r.sCT));
      }
      const planted = snap.bomb.st === 'planted';
      this.set('.tm', r.phase === 'freeze' ? fmtTime(r.left) : planted ? '' : fmtTime(r.left));
      this.toggle('.timer', 'freeze', r.phase === 'freeze');
      this.toggle('.timer', 'planted', planted);
      const aliveT = snap.players.filter((x) => x.tm === 'T' && x.a).length;
      const aliveCT = snap.players.filter((x) => x.tm === 'CT' && x.a).length;
      this.set('.alive-t', String(aliveT));
      this.set('.alive-ct', String(aliveCT));
      if (this.scoreOpen) this.renderScoreboard(snap);
    }
    // efeitos temporizados
    if (this.flashLeft > 0) {
      this.flashLeft -= dt;
      const k = Math.max(0, this.flashLeft / this.flashDur);
      const o = this.flashLeft > this.flashDur - 0.25 || this.flashLeft > 1.2 ? 1 : Math.min(1, this.flashLeft / 1.2);
      this.flashEl.style.opacity = String(Math.min(1, o) * (k > 0 ? 1 : 0));
    } else if (this.flashEl.style.opacity !== '0') this.flashEl.style.opacity = '0';
    if (this.dmgT > 0) { this.dmgT -= dt; this.dmgEl.style.opacity = String(Math.max(0, this.dmgT * 2)); }
    if (this.hitT > 0) { this.hitT -= dt; if (this.hitT <= 0) this.hitEl.classList.remove('on', 'hs', 'kill'); }
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) this.bannerEl.classList.remove('on'); }
    if (this.toastT > 0) { this.toastT -= dt; if (this.toastT <= 0) this.toastEl.classList.remove('on'); }
  }

  flash(dur: number) { this.flashDur = Math.max(dur, this.flashLeft); this.flashLeft = Math.max(this.flashLeft, dur); }
  damage() { this.dmgT = 0.6; }
  hit(head: boolean, kill: boolean) { this.hitT = 0.25; this.hitEl.classList.add('on'); if (head) this.hitEl.classList.add('hs'); if (kill) this.hitEl.classList.add('kill'); }
  banner(text: string, cls = '', t = 3) { this.bannerEl.innerHTML = text; this.bannerEl.className = 'banner on ' + cls; this.bannerT = t; }
  /** Último de Pé: faixa com vivos, estado da zona e aviso de fora da zona. */
  zoneInfo(text: string, danger: boolean) {
    if (!this.zoneEl) { this.zoneEl = el('div', 'zone-info'); this.root.appendChild(this.zoneEl); }
    if (this.zoneEl.innerHTML !== text) this.zoneEl.innerHTML = text;
    this.zoneEl.classList.toggle('danger', danger);
    this.zoneEl.style.display = text ? '' : 'none';
  }
  private zoneEl: HTMLElement | null = null;

  toast(text: string) { this.toastEl.textContent = text; this.toastEl.classList.add('on'); this.toastT = 2.2; }
  moneyDelta(amount: number, why: string) {
    const d = $('.mo-delta', this.root);
    d.textContent = `${amount > 0 ? '+' : ''}$${amount} ${why}`;
    d.classList.remove('show'); void d.offsetWidth; d.classList.add('show');
    d.classList.toggle('neg', amount < 0);
  }

  kill(e: Extract<GameEvent, { e: 'kill' }>, find: (id: number) => PlayerNet | undefined, youId: number) {
    const killer = find(e.k), victim = find(e.v);
    const name = (p: PlayerNet | undefined) => (p ? `<span class="${p.tm}">${esc(p.n)}</span>` : '');
    const assist = e.as ?? e.fa;
    const helper = assist ? find(assist) : undefined;
    // assistência: "+ nome" (com ícone de flash quando foi a flash que ajudou)
    const k = name(killer) + (helper ? ` <small class="kf-as">+ ${e.fa === assist ? '<i title="assistência de flash">✸</i> ' : ''}${name(helper)}</small>` : '');
    const v = name(victim);
    const weapon = e.w;
    const wn = weapon === 'bomb' ? 'C4' : weapon === 'world' ? '☠' : WEAPONS[weapon as keyof typeof WEAPONS]?.name ?? weapon;
    const tags = (e.bl ? ' <i title="estava cego">◐</i>' : '') + (e.ns ? ' <i title="sem luneta">⊘</i>' : '') + (e.sm ? ' <i title="através da fumaça">☁</i>' : '')
      + (e.wb ? ' <i title="atravessou parede">⟂</i>' : '') + (e.hs ? ' <i title="headshot">◉</i>' : '');
    const mine = e.k === youId || e.v === youId || assist === youId;
    const row = el('div', 'kf-row' + (mine ? ' me' : ''), `${k}<span class="kf-w">${wn}${tags}</span>${v}`);
    this.killfeed.prepend(row);
    while (this.killfeed.children.length > 6) this.killfeed.lastChild!.remove();
    setTimeout(() => row.remove(), 7000);
  }

  feedMsg(text: string) {
    const row = el('div', 'kf-row msg', esc(text));
    this.killfeed.prepend(row);
    while (this.killfeed.children.length > 7) this.killfeed.lastChild!.remove();
    setTimeout(() => row.remove(), 5000);
  }

  // ---------------------------------------------------------------- loja (roda de compra)
  private buyCat = -1;
  private buyArgs: [Team, number, number, boolean, number, boolean] = ['T', 0, 0, false, 0, false];
  private cats: string[] = [...BUY_CATS];
  private buyItems: ShopEntry[] = [];
  private onBuyKey = (e: KeyboardEvent) => {
    if (!this.buyOpen) return;
    const n = /^Digit([1-9])$/.exec(e.code);
    if (n) {
      e.preventDefault();
      const i = Number(n[1]) - 1;
      const sp = this.buySpecial;
      if (sp?.kind === 'cards') { if (i < sp.cards.length) this.onCard(i); }
      else if (this.buyCat < 0) { if (i < this.cats.length) this.enterCat(i); else if (sp?.kind === 'dm' && i === this.cats.length) this.onRandom(); }
      else if (i < this.buyItems.length) this.onBuy(this.buyItems[i].id);
    } else if ((e.code === 'Backspace' || e.code === 'Digit0') && this.buyCat >= 0) { e.preventDefault(); this.enterCat(-1); }
  };

  openBuy(team: Team, money: number, armor: number, helmet: boolean, buyLeft: number, free = false) {
    this.buyOpen = true;
    this.buyCat = -1;
    this.cache['buy'] = '';
    this.renderBuy(team, money, armor, helmet, buyLeft, free);
    this.buyEl.classList.add('on');
    window.addEventListener('keydown', this.onBuyKey);
  }
  closeBuy() {
    this.buyOpen = false;
    this.buyEl.classList.remove('on');
    window.removeEventListener('keydown', this.onBuyKey);
  }

  private enterCat(i: number) {
    this.buyCat = i;
    this.cache['buy'] = '';
    this.renderBuy(...this.buyArgs);
  }

  /** modo atual: loja com equipamento extra e Resgate (o kit vira Kit de Resgate) */
  shopMode = { gear: false, hostage: false };

  renderBuy(team: Team, money: number, armor: number, helmet: boolean, buyLeft: number, free = false) {
    this.buyArgs = [team, money, armor, helmet, buyLeft, free];
    // no mata-mata tudo é grátis, mas sem granadas, kit ou Zeus; os extras só nos modos com equipamento extra
    const allowed = (s: ShopEntry) => (!s.team || s.team === team) && (this.shopMode.gear || !GEAR_ITEMS.includes(s.id)) &&
      (!free || !(s.id === 'kit' || s.id === 'zeus' || (s.id in WEAPONS && WEAPONS[s.id as keyof typeof WEAPONS].slot === 3)));
    const cost = (id: BuyItemId) => (free ? 0 : priceFor(id, team, armor, helmet));
    this.cats = BUY_CATS.filter((c) => SHOP.some((s) => s.category === c && allowed(s)));
    const sp = this.buySpecial;
    const key = `${team}|${money}|${armor}|${helmet}|${this.buyCat}|${free}|${JSON.stringify(sp)}`;
    const left = sp?.kind === 'cards' ? `Congelamento: ${Math.ceil(buyLeft)}s`
      : sp?.kind === 'dm' ? (sp.now ? `Troca na hora: ${Math.ceil(buyLeft)}s (até o 1º tiro)` : 'Escolha vale no próximo renascimento')
      : buyLeft > 0 ? `Tempo de compra: ${Math.ceil(buyLeft)}s` : 'Tempo de compra esgotado';
    if (this.cache['buy'] === key) { this.set('.bw-left', left); return; }
    this.cache['buy'] = key;
    delete this.cache['.bw-left'];
    const name = (s: ShopEntry) => (s.id === 'molotov' ? (team === 'CT' ? 'Incendiária' : 'Molotov')
      : s.id === 'kit' && this.shopMode.hostage ? 'Kit de Resgate' : s.name);
    type Slice = { label: string; sub: string; poor: boolean; act: string };
    let slices: Slice[];
    if (sp?.kind === 'cards') {
      this.buyItems = [];
      slices = sp.cards.map((c, i) => ({ label: c, sub: i === sp.card ? '✔ equipada' : 'escolher', poor: false, act: `card:${i}` }));
    } else if (this.buyCat < 0) {
      this.buyItems = [];
      slices = this.cats.map((c, i) => {
        const its = SHOP.filter((s) => s.category === c && allowed(s));
        const min = Math.min(...its.map((s) => cost(s.id)));
        return { label: c, sub: `${its.length} itens`, poor: min > money, act: `cat:${i}` };
      });
      if (sp?.kind === 'dm') slices.push({ label: 'Aleatórias', sub: sp.rnd ? 'LIGADO' : 'DESLIGADO', poor: !sp.rnd, act: 'rnd:0' });
    } else {
      this.buyItems = SHOP.filter((s) => s.category === this.cats[this.buyCat] && allowed(s));
      slices = this.buyItems.map((s) => {
        const price = cost(s.id);
        return { label: name(s), sub: free ? 'grátis' : `$${price}`, poor: price > money, act: `item:${s.id}` };
      });
    }
    const n = slices.length;
    const R0 = 92, R1 = 250, gap = 0.012;
    const step = (Math.PI * 2) / n;
    const off = -step / 2;
    const wedges = slices.map((sl, i) => {
      const a0 = off + i * step + gap, a1 = off + (i + 1) * step - gap;
      const am = (a0 + a1) / 2, rm = (R0 + R1) / 2 + 6;
      const x = Math.sin(am) * rm, y = -Math.cos(am) * rm;
      const kx = Math.sin(am) * (R1 - 20), ky = -Math.cos(am) * (R1 - 20);
      return `<g class="bw-slice ${sl.poor ? 'poor' : ''}" data-act="${sl.act}" data-label="${esc(sl.label)}" data-sub="${esc(sl.sub)}">
        <path d="${wedgePath(R0, R1, a0, a1)}"/>
        <text class="bw-key" x="${kx.toFixed(1)}" y="${(ky + 5).toFixed(1)}">${i + 1}</text>
        <text class="bw-label" x="${x.toFixed(1)}" y="${(y - 2).toFixed(1)}">${esc(sl.label)}</text>
        <text class="bw-sub" x="${x.toFixed(1)}" y="${(y + 18).toFixed(1)}">${esc(sl.sub)}</text>
      </g>`;
    }).join('');
    const title = sp?.kind === 'cards' ? 'Carta' : this.buyCat < 0 ? 'Loja' : this.cats[this.buyCat];
    const idle = sp?.kind === 'cards' ? 'Escolha seu equipamento' : this.buyCat < 0 ? 'Escolha uma categoria' : 'Clique no centro para voltar';
    this.buyEl.style.setProperty('--bw-font', n > 7 ? '15px' : n > 5 ? '17px' : '20px');
    this.buyEl.innerHTML = `<div class="bw-wrap">
      <svg class="bw" viewBox="-260 -260 520 520">${wedges}<circle class="bw-center ${this.buyCat >= 0 ? 'back' : ''}" r="${R0 - 6}"/></svg>
      <div class="bw-mid">
        <div class="bw-title">${esc(title)}</div>
        <div class="bw-money">${sp ? '' : `$${money}`}</div>
        <div class="bw-info">${idle}</div>
      </div>
      <div class="bw-foot"><span class="bw-left">${left}</span><span>Teclas 1–${n}${this.buyCat >= 0 ? ' · 0 volta' : ''} · B ou Esc fecha</span></div>
      <button class="bw-x" title="Fechar">✕</button>
    </div>`;
    const info = $('.bw-info', this.buyEl);
    this.buyEl.querySelectorAll<SVGGElement>('.bw-slice').forEach((g) => {
      g.addEventListener('mouseenter', () => { info.textContent = `${g.dataset.label} · ${g.dataset.sub}`; });
      g.addEventListener('mouseleave', () => { info.textContent = idle; });
      g.addEventListener('click', (e) => {
        e.stopPropagation();
        const [kind, v] = g.dataset.act!.split(':');
        if (kind === 'cat') this.enterCat(Number(v));
        else if (kind === 'card') this.onCard(Number(v));
        else if (kind === 'rnd') this.onRandom();
        else this.onBuy(v as BuyItemId);
      });
    });
    ($('.bw-x', this.buyEl) as HTMLButtonElement).onclick = () => { this.closeBuy(); this.onBuyClose(); };
    if (this.buyCat >= 0) this.buyEl.querySelector('.bw-center')?.addEventListener('click', () => this.enterCat(-1));
  }

  // ---------------------------------------------------------------- placar
  /** Relatório de dano: quanto você deu e levou de cada jogador neste round. */
  private dmgRepEl: HTMLElement | null = null;
  private dmgRepTimer = 0;
  dmgReport(rows: DmgRow[], you: Team | null) {
    if (!this.dmgRepEl) { this.dmgRepEl = el('div', 'dmg-report'); this.root.appendChild(this.dmgRepEl); }
    if (!rows.length) { this.dmgRepEl.classList.remove('on'); return; }
    const line = (r: DmgRow) => `<tr><td class="nm ${r.tm}">${esc(r.n)}${r.tm === you ? ' <small>(aliado)</small>' : ''}</td>`
      + `<td class="g">${r.given ? `${Math.round(r.given)} <small>em ${r.gh}</small>` : '—'}</td>`
      + `<td class="t">${r.taken ? `${Math.round(r.taken)} <small>em ${r.th}</small>` : '—'}</td></tr>`;
    this.dmgRepEl.innerHTML = `<div class="dr-head">Relatório de dano</div><table><tr><th></th><th>Causado</th><th>Recebido</th></tr>${rows.slice(0, 10).map(line).join('')}</table>`;
    this.dmgRepEl.classList.add('on');
    clearTimeout(this.dmgRepTimer);
    this.dmgRepTimer = window.setTimeout(() => this.dmgRepEl?.classList.remove('on'), 7000);
  }

  /** Caixa da votação em andamento (null esconde). */
  private voteEl: HTMLElement | null = null;
  private voteHide = 0;
  voteBox(html: string | null, secs = 0) {
    if (!this.voteEl) { this.voteEl = el('div', 'vote-box'); this.root.appendChild(this.voteEl); }
    clearTimeout(this.voteHide);
    if (!html) { this.voteEl.classList.remove('on'); return; }
    this.voteEl.innerHTML = html;
    this.voteEl.classList.add('on');
    this.voteHide = window.setTimeout(() => this.voteEl?.classList.remove('on'), Math.max(1, secs) * 1000 + 500);
  }

  /** Acrescenta uma linha ao banner que está na tela (ex.: MVP no fim do round). */
  bannerAppend(html: string) { if (this.bannerT > 0) this.bannerEl.insertAdjacentHTML('beforeend', html); }

  /** Tela de fim de partida: estatísticas de todos, MVP e histórico dos rounds. */
  private endEl: HTMLElement | null = null;
  endScreen(stats: MatchStat[], hist: RoundHist[], o: { you: number; ffa: boolean; respawn: boolean; title: string; cls: string }) {
    this.closeEnd();
    const sorted = stats.slice().sort((a, b) => (o.ffa ? b.pts - a.pts : 0) || b.k - a.k || b.adr - a.adr || a.d - b.d);
    const best = sorted[0];
    const head = `<tr><th class="nm">Jogador</th>${o.ffa ? '<th>Pts</th>' : ''}<th>K</th><th>A</th><th>D</th><th>${o.respawn ? 'Dano' : 'ADR'}</th><th>HS%</th>${o.respawn ? '' : '<th>MVP</th><th>1º abate</th>'}<th>Util.</th><th>Cegou</th></tr>`;
    const row = (p: MatchStat) => `<tr class="${p.id === o.you ? 'me' : ''}"><td class="nm ${o.ffa ? '' : p.tm}">${p === best ? '<b class="es-star">★</b> ' : ''}${esc(p.n)}${p.bot ? ' <small>BOT</small>' : ''}</td>`
      + `${o.ffa ? `<td><b>${p.pts}</b></td>` : ''}<td>${p.k}</td><td>${p.a}</td><td>${p.d}</td><td>${p.adr}</td><td>${p.hs}%</td>`
      + `${o.respawn ? '' : `<td>${p.mvp ? `★${p.mvp}` : ''}</td><td>${p.fk}</td>`}<td>${p.ud}</td><td>${p.ef}</td></tr>`;
    const tables = o.ffa ? `<table>${head}${sorted.map(row).join('')}</table>`
      : (['CT', 'T'] as Team[]).map((t) => `<div class="es-team ${t}"><b>${t === 'T' ? 'Terroristas' : 'Contra-Terroristas'}</b><table>${head}${sorted.filter((p) => p.tm === t).map(row).join('')}</table></div>`).join('');
    const why: Record<string, string> = { elim: '✕', bomb: '✹', defuse: '✂', time: '⏱', rescue: '⚑', surrender: '⚐' };
    const strip = hist.length ? `<div class="es-hist">${hist.map((h, i) => `<i class="${h.w}" title="Round ${i + 1}: ${h.w === 'T' ? 'TR' : 'CT'}">${why[h.r] ?? ''}</i>`).join('')}</div>` : '';
    const e = el('div', 'end-screen', `<div class="es-box"><div class="es-title ${o.cls}">${o.title}</div>${strip}${tables}
      <div class="es-foot"><small>A próxima partida começa sozinha</small><button type="button" class="ghost" data-a="close">Fechar</button></div></div>`);
    (e.querySelector('[data-a=close]') as HTMLButtonElement).onclick = () => this.closeEnd();
    this.root.appendChild(e);
    this.endEl = e;
  }
  closeEnd() { this.endEl?.remove(); this.endEl = null; }

  showScore(on: boolean) { this.scoreOpen = on; this.scoreEl.classList.toggle('on', on); this.cache['sb'] = ''; }

  private renderScoreboard(s: Snapshot) {
    const econ = MODES[s.round.mode]?.buy === 'econ';
    const played = Math.max(1, s.round.phase === 'post' || s.round.phase === 'over' ? s.round.round : s.round.round - 1);
    const rows = (t: Team) => s.players.filter((p) => p.tm === t).sort((a, b) => b.k - a.k || a.d - b.d).map((p) =>
      `<tr class="${p.a ? '' : 'dead'} ${p.id === s.you ? 'me' : ''}"><td class="pg">${p.bot ? 'BOT' : p.ping}</td><td class="nm">${p.a ? '' : '<i class="skull">☠</i>'}${esc(p.n)}${p.c4 ? ' <b class="c4t">C4</b>' : ''}${p.mv ? ` <small class="mvp">★${p.mv}</small>` : ''}</td><td class="mo">${p.tm === s.team && econ ? '$' + p.mo : ''}</td><td>${p.k}</td><td>${p.as}</td><td>${p.d}</td><td>${Math.round(p.dm / played)}</td></tr>`).join('');
    const head = `<tr><th class="pg">Ping</th><th class="nm">Jogador</th><th class="mo">${econ ? 'Dinheiro' : ''}</th><th>K</th><th>A</th><th>D</th><th>ADR</th></tr>`;
    const team = (t: Team, label: string, score: number) => {
      const alive = s.players.filter((p) => p.tm === t && p.a).length;
      return `<div class="sb-team ${t}"><div class="sb-score"><b>${score}</b><small>${label}</small><small>${alive} vivos</small></div><table>${head}${rows(t)}</table></div>`;
    };
    const mode = MODES[s.round.mode];
    const mapName = MAP_LIST.find((m) => m.id === s.round.map)?.name ?? 'Mapa';
    const sub = mode?.respawn ? `${mode.name}` : `${mode?.name ?? 'Competitivo'} · Round ${s.round.round} de ${s.round.maxRounds}`;
    let body: string;
    if (mode?.ffa) {
      // todos contra todos: uma tabela só, ordenada por abates
      // ordenado por pontos (cada arma vale um pouco diferente; a arma bônus vale +50%)
      const all = s.players.slice().sort((a, b) => b.pts - a.pts || b.k - a.k || a.d - b.d).map((p, i) =>
        `<tr class="${p.a ? '' : 'dead'} ${p.id === s.you ? 'me' : ''}"><td class="pg">${i + 1}º</td><td class="nm">${esc(p.n)}</td><td class="mo">${p.bot ? 'BOT' : p.ping}</td><td><b>${p.pts}</b></td><td>${p.k}</td><td>${p.as}</td><td>${p.d}</td></tr>`).join('');
      body = `<div class="sb-ffa"><table><tr><th class="pg">#</th><th class="nm">Jogador</th><th class="mo">Ping</th><th>Pts</th><th>K</th><th>A</th><th>D</th></tr>${all}</table></div>`;
    } else body = `${team('CT', 'Contra-Terroristas', s.round.sCT)}${team('T', 'Terroristas', s.round.sT)}`;
    const html = `<div class="sb-head"><b>${esc(mapName)}</b><span>${esc(sub)}</span></div>${body}`;
    if (this.cache['sb'] !== html) { this.cache['sb'] = html; this.scoreEl.innerHTML = html; }
  }
}

function esc(s: string) { return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!); }
