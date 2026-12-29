import {
  BTN_ALT, BTN_CROUCH, BTN_DROP, BTN_FIRE, BTN_JUMP, BTN_RELOAD, BTN_USE, BTN_WALK,
} from '../../shared/constants';
import { DEG, clamp } from '../../shared/math';
import type { Cmd, PlayerState } from '../../shared/player';
import { hasWeapon, meleeOf } from '../../shared/player';
import { type GrenadeId, type WeaponId, GRENADES, WEAPONS } from '../../shared/weapons';
import { type ControlId, type Layout, createControlEl, loadLayout } from '../hud/layout';
import type { Settings } from '../settings';
import { type Action, type Binds, bindIndex, resolveBinds } from './binds';

export interface InputHooks {
  onBuyMenu(): void;
  onScoreboard(show: boolean): void;
  onMenu(): void;
  onInspect(): void;
  onSpectateNext(): void;
  /** espectador: volta para a câmera livre */
  onSpectateFree?(): void;
  onEscape(): void;
  isUiOpen(): boolean;
  onChat?(team: boolean): void;
  onRadio?(): void;
  onPing?(): void;
  onAutobuy?(): void;
  onRebuy?(): void;
  onNoclip?(): void;
  onSpray?(): void;
  onVote?(yes: boolean): void;
  /** digitando no chat: o mouse só mira */
  isTyping?(): boolean;
  /** um menu aberto quer esta tecla (ex.: números do rádio)? */
  captureKey?(code: string): boolean;
}

/** Entrada unificada: teclado/mouse (Pointer Lock) + toque estilo Standoff + giroscópio. */
export class Input {
  yaw = 0;
  pitch = 0;
  lookDX = 0;
  lookDY = 0;
  mobile: boolean;
  private keys = new Set<string>();
  private binds: Binds;
  private idx: Map<string, Action[]>;
  private wantWeapon: WeaponId | '' = '';
  private edgeBtn = 0; // botões pressionados desde o último comando (garante cliques curtos)
  private lastWeapon: WeaponId = 'knife';
  locked = false;
  // toque
  private touchRoot: HTMLDivElement | null = null;
  private joy = { id: -1, cx: 0, cy: 0, x: 0, y: 0, r: 60 };
  private lookTouches = new Map<number, { x: number; y: number }>();
  private fireTouches = new Set<number>();
  private held = new Set<ControlId>();
  private tapped = new Set<ControlId>();
  private layout: Layout;
  private els = new Map<ControlId, HTMLDivElement>();
  private gyroOn = false;
  private disposers: (() => void)[] = [];

  constructor(private canvas: HTMLCanvasElement, private settings: Settings, private hooks: InputHooks, private getState: () => PlayerState | null) {
    this.mobile = settings.forceMobile || isTouch();
    this.layout = loadLayout();
    this.binds = resolveBinds(settings.binds);
    this.idx = bindIndex(this.binds);
    this.bindKeyboard();
    if (this.mobile) this.buildTouch();
    if (settings.gyro) this.enableGyro();
  }

  dispose() { for (const d of this.disposers) d(); this.touchRoot?.remove(); if (document.pointerLockElement) document.exitPointerLock(); }

  private on<K extends keyof WindowEventMap>(t: Window, ev: K, fn: (e: WindowEventMap[K]) => void, opts?: AddEventListenerOptions) {
    t.addEventListener(ev, fn as EventListener, opts);
    this.disposers.push(() => t.removeEventListener(ev, fn as EventListener));
  }

  // ---------------------------------------------------------------- PC
  private bindKeyboard() {
    const c = this.canvas;
    const lockClick = () => { if (!this.mobile && !this.hooks.isUiOpen() && !document.pointerLockElement) lockPointer(c); };
    c.addEventListener('click', lockClick);
    this.disposers.push(() => c.removeEventListener('click', lockClick));
    const plc = () => { this.locked = document.pointerLockElement === c; if (!this.locked) this.keys.clear(); };
    document.addEventListener('pointerlockchange', plc);
    this.disposers.push(() => document.removeEventListener('pointerlockchange', plc));

    this.on(window, 'mousemove', (e) => {
      if (!this.locked) return;
      const k = 0.022 * this.settings.sens * DEG * this.zoomScale;
      this.yaw -= e.movementX * k;
      this.pitch -= e.movementY * k * (this.settings.invertY ? -1 : 1);
      this.pitch = clamp(this.pitch, -89 * DEG, 89 * DEG);
      this.lookDX += e.movementX; this.lookDY += e.movementY;
    });
    this.on(window, 'mousedown', (e) => {
      if (!this.locked || this.hooks.isTyping?.()) return;
      const code = `Mouse${e.button}`;
      if (e.button === 1) e.preventDefault(); // botão do meio não ativa a rolagem automática
      this.keys.add(code);
      this.trigger(this.idx.get(code) ?? []);
    });
    this.on(window, 'mouseup', (e) => { this.keys.delete(`Mouse${e.button}`); });
    this.on(window, 'contextmenu', (e) => { if (this.locked) e.preventDefault(); });
    this.on(window, 'wheel', (e) => { if (this.locked) this.cycleWeapon(e.deltaY > 0 ? 1 : -1); }, { passive: true });
    this.on(window, 'keydown', (e) => {
      const k = e.code;
      // não captura atalhos enquanto o jogador digita ou usa o menu principal (ex.: Configurações durante a partida)
      const tg = e.target as HTMLElement | null;
      if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'SELECT' || tg.tagName === 'TEXTAREA')) return;
      if (document.getElementById('menu')?.classList.contains('on')) return;
      if (k === 'Escape') { this.hooks.onEscape(); return; }
      // menus que usam as teclas numéricas (rádio)
      if (!e.repeat && this.hooks.captureKey?.(k)) { e.preventDefault(); return; }
      const acts = this.idx.get(k) ?? [];
      if (acts.includes('score')) { e.preventDefault(); this.hooks.onScoreboard(true); return; }
      if (acts.includes('buy') && !e.repeat) { this.hooks.onBuyMenu(); return; }
      if (this.hooks.isUiOpen() && !this.locked) return;
      if (this.locked && (acts.length || k === 'Space')) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(k);
      this.trigger(acts);
    });
    this.on(window, 'keyup', (e) => {
      this.keys.delete(e.code);
      if ((this.idx.get(e.code) ?? []).includes('score')) this.hooks.onScoreboard(false);
    });
    this.on(window, 'blur', () => { this.keys.clear(); this.hooks.onScoreboard(false); });
  }

  /** Ações disparadas ao apertar uma tecla/botão. */
  private trigger(acts: Action[]) {
    for (const a of acts) {
      switch (a) {
        case 'fire': this.edgeBtn |= BTN_FIRE; this.hooks.onSpectateNext(); break;
        case 'alt': this.edgeBtn |= BTN_ALT; this.hooks.onSpectateFree?.(); break;
        case 'jump': this.edgeBtn |= BTN_JUMP; break;
        case 'reload': this.edgeBtn |= BTN_RELOAD; break;
        case 'use': this.edgeBtn |= BTN_USE; break;
        case 'drop': this.edgeBtn |= BTN_DROP; break;
        case 'inspect': this.hooks.onInspect(); break;
        case 'slot1': this.selectSlot(0); break;
        case 'slot2': this.selectSlot(1); break;
        case 'slot3': this.selectSlot(2); break;
        case 'slot4': this.selectSlot(3); break;
        case 'slot5': this.selectSlot(4); break;
        case 'quick': this.quickSwitch(); break;
        case 'autobuy': this.hooks.onAutobuy?.(); break;
        case 'rebuy': this.hooks.onRebuy?.(); break;
        case 'chatAll': this.hooks.onChat?.(false); break;
        case 'chatTeam': this.hooks.onChat?.(true); break;
        case 'radio': this.hooks.onRadio?.(); break;
        case 'ping': this.hooks.onPing?.(); break;
        case 'noclip': this.hooks.onNoclip?.(); break;
        case 'spray': this.hooks.onSpray?.(); break;
        case 'voteYes': this.hooks.onVote?.(true); break;
        case 'voteNo': this.hooks.onVote?.(false); break;
        default: break;
      }
    }
  }

  /** Alguma tecla da ação está apertada? */
  down(a: Action) { for (const k of this.binds[a]) if (this.keys.has(k)) return true; return false; }

  /** Solta tudo (ex.: ao abrir o chat). */
  clearKeys() { this.keys.clear(); }

  /** Troca as teclas (tela de configurações durante a partida). */
  setBinds(b: Binds) { this.binds = b; this.idx = bindIndex(b); }

  zoomScale = 1;

  selectSlot(slot: number) {
    const st = this.getState();
    if (!st) return;
    let id: WeaponId | undefined;
    if (slot === 0) id = st.inv.primary?.id;
    else if (slot === 1) id = st.inv.secondary?.id;
    else if (slot === 2) id = st.weapon === meleeOf(st) && (st.inv.zeus ?? 0) > 0 ? 'zeus' : meleeOf(st); // 3 alterna arma branca ↔ Zeus
    else if (slot === 3) {
      const owned = GRENADES.filter((g) => hasWeapon(st, g));
      if (!owned.length) return;
      const i = owned.indexOf(st.weapon as GrenadeId);
      id = owned[(i + 1) % owned.length];
    } else if (slot === 4) id = st.inv.c4 ? 'c4' : undefined;
    if (id) this.setWeapon(id);
  }

  private setWeapon(id: WeaponId) {
    const st = this.getState();
    if (st && st.weapon !== id) this.lastWeapon = st.weapon;
    this.wantWeapon = id;
  }

  quickSwitch() {
    const st = this.getState();
    if (st && hasWeapon(st, this.lastWeapon)) this.setWeapon(this.lastWeapon);
  }

  private ownedList(st: PlayerState): WeaponId[] {
    const l: WeaponId[] = [];
    if (st.inv.primary) l.push(st.inv.primary.id);
    if (st.inv.secondary) l.push(st.inv.secondary.id);
    l.push(meleeOf(st));
    if ((st.inv.zeus ?? 0) > 0) l.push('zeus');
    for (const g of GRENADES) if (hasWeapon(st, g)) l.push(g);
    if (st.inv.c4) l.push('c4');
    return l;
  }

  cycleWeapon(dir: number) {
    const st = this.getState();
    if (!st) return;
    const l = this.ownedList(st);
    const i = l.indexOf(st.weapon);
    this.setWeapon(l[(i + dir + l.length) % l.length]);
  }

  // ---------------------------------------------------------------- comando
  buildCmd(seq: number, rt: number): Cmd {
    let mx = 0, mz = 0, btn = 0;
    if (this.locked || this.mobile) {
      if (this.down('fwd')) mz += 1;
      if (this.down('back')) mz -= 1;
      if (this.down('right')) mx += 1;
      if (this.down('left')) mx -= 1;
      if (this.down('jump')) btn |= BTN_JUMP;
      if (this.down('crouch')) btn |= BTN_CROUCH;
      if (this.down('walk')) btn |= BTN_WALK;
      if (this.down('reload')) btn |= BTN_RELOAD;
      if (this.down('use')) btn |= BTN_USE;
      if (this.down('fire')) btn |= BTN_FIRE;
      if (this.down('alt')) btn |= BTN_ALT;
    }
    if (this.mobile) {
      if (this.joy.id >= 0) {
        const jx = this.joy.x / this.joy.r, jy = this.joy.y / this.joy.r;
        const m = Math.min(1, Math.hypot(jx, jy));
        if (m > 0.12) {
          mx += jx / Math.max(m, 1e-3) * Math.min(1, m * 1.4);
          mz += -jy / Math.max(m, 1e-3) * Math.min(1, m * 1.4);
          if (m < 0.62) btn |= BTN_WALK; // zona interna: andar silencioso
        }
      }
      if (this.fireTouches.size > 0) btn |= BTN_FIRE;
      if (this.held.has('crouch')) btn |= BTN_CROUCH;
      if (this.held.has('use')) btn |= BTN_USE;
      if (this.held.has('walk')) btn |= BTN_WALK;
      if (this.tapped.has('jump')) btn |= BTN_JUMP;
      if (this.tapped.has('reload')) btn |= BTN_RELOAD;
      if (this.tapped.has('scope')) btn |= BTN_ALT;
      if (this.tapped.has('drop')) btn |= BTN_DROP;
      if (this.tapped.has('use')) btn |= BTN_USE;
      this.tapped.clear();
    }
    btn |= this.edgeBtn;
    this.edgeBtn = 0;
    const wpn = this.wantWeapon;
    this.wantWeapon = '';
    const st = this.getState();
    const def = st ? WEAPONS[st.weapon] : null;
    return {
      seq, yaw: this.yaw, pitch: this.pitch, mx: clamp(mx, -1, 1), mz: clamp(mz, -1, 1), btn, wpn, rt,
      as: this.mobile && !!def && !def.auto && def.slot <= 1,
    };
  }

  consumeLook() { const r = { dx: this.lookDX, dy: this.lookDY }; this.lookDX = 0; this.lookDY = 0; return r; }

  // ---------------------------------------------------------------- toque
  private buildTouch() {
    const root = document.createElement('div');
    root.className = 'touch-root';
    document.getElementById('hud')!.appendChild(root);
    this.touchRoot = root;
    for (const id of Object.keys(this.layout) as ControlId[]) {
      const el = createControlEl(id, this.layout[id]);
      root.appendChild(el);
      this.els.set(id, el);
    }
    const look = (id: number, x: number, y: number) => {
      const prev = this.lookTouches.get(id);
      if (!prev) return;
      const dx = x - prev.x, dy = y - prev.y;
      prev.x = x; prev.y = y;
      const k = 0.0042 * this.settings.touchSens * this.zoomScale;
      this.yaw -= dx * k;
      this.pitch = clamp(this.pitch - dy * k * (this.settings.invertY ? -1 : 1), -89 * DEG, 89 * DEG);
      this.lookDX += dx * 2; this.lookDY += dy * 2;
    };
    const controlAt = (t: Touch): ControlId | null => {
      const el = (document.elementFromPoint(t.clientX, t.clientY) as HTMLElement | null)?.closest('.tc') as HTMLElement | null;
      return (el?.dataset.id as ControlId) ?? null;
    };
    const start = (e: TouchEvent) => {
      if (this.hooks.isUiOpen()) return;
      for (const t of Array.from(e.changedTouches)) {
        const target = e.target as HTMLElement;
        if (target.closest('.panel, .buy-menu, .menu-overlay, .scoreboard button')) continue;
        const cid = controlAt(t);
        e.preventDefault();
        const W = window.innerWidth;
        if (cid === 'fire' || cid === 'fireL') {
          this.fireTouches.add(t.identifier);
          this.lookTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
          this.els.get(cid)?.classList.add('on');
          this.hooks.onSpectateNext();
        } else if (cid === 'weapons') {
          const sp = (document.elementFromPoint(t.clientX, t.clientY) as HTMLElement).closest('span') as HTMLElement | null;
          if (sp) this.selectSlot(Number(sp.dataset.w));
        } else if (cid === 'joystick' || (!cid && t.clientX < W * 0.42 && this.joy.id < 0)) {
          const el = this.els.get('joystick')!;
          const r = el.getBoundingClientRect();
          this.joy.id = t.identifier;
          if (cid === 'joystick') { this.joy.cx = r.left + r.width / 2; this.joy.cy = r.top + r.height / 2; }
          else { this.joy.cx = t.clientX; this.joy.cy = t.clientY; el.style.left = `${t.clientX - r.width / 2}px`; el.style.top = `${t.clientY - r.height / 2}px`; }
          this.joy.r = r.width * 0.42;
          this.joy.x = t.clientX - this.joy.cx; this.joy.y = t.clientY - this.joy.cy;
          el.classList.add('on');
          this.updateKnob();
        } else if (cid) {
          this.held.add(cid); this.tapped.add(cid);
          this.els.get(cid)?.classList.add('on');
          if (cid === 'buy') this.hooks.onBuyMenu();
          if (cid === 'score') this.hooks.onScoreboard(true);
          if (cid === 'menu') this.hooks.onMenu();
          if (cid === 'inspect') this.hooks.onInspect();
          if (cid === 'nade') this.selectSlot(3);
          (t as any)._cid = cid;
          this.touchCid.set(t.identifier, cid);
        } else {
          this.lookTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
        }
      }
    };
    const move = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.joy.id) {
          this.joy.x = t.clientX - this.joy.cx; this.joy.y = t.clientY - this.joy.cy;
          const m = Math.hypot(this.joy.x, this.joy.y);
          if (m > this.joy.r) { this.joy.x *= this.joy.r / m; this.joy.y *= this.joy.r / m; }
          this.updateKnob();
          e.preventDefault();
        } else if (this.lookTouches.has(t.identifier)) { look(t.identifier, t.clientX, t.clientY); e.preventDefault(); }
      }
    };
    const end = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.joy.id) {
          this.joy.id = -1; this.joy.x = 0; this.joy.y = 0;
          const el = this.els.get('joystick')!;
          el.classList.remove('on');
          const l = this.layout.joystick;
          el.style.left = `calc(${l.x}% - ${l.size / 2}px)`; el.style.top = `calc(${l.y}% - ${l.size / 2}px)`;
          this.updateKnob();
        }
        this.lookTouches.delete(t.identifier);
        if (this.fireTouches.delete(t.identifier)) { this.els.get('fire')?.classList.remove('on'); this.els.get('fireL')?.classList.remove('on'); }
        const cid = this.touchCid.get(t.identifier);
        if (cid) {
          this.held.delete(cid); this.touchCid.delete(t.identifier);
          this.els.get(cid)?.classList.remove('on');
          if (cid === 'score') this.hooks.onScoreboard(false);
        }
      }
    };
    const opts = { passive: false } as AddEventListenerOptions;
    root.addEventListener('touchstart', start, opts);
    this.canvas.addEventListener('touchstart', start, opts);
    window.addEventListener('touchmove', move, opts);
    window.addEventListener('touchend', end, opts);
    window.addEventListener('touchcancel', end, opts);
    this.disposers.push(() => {
      this.canvas.removeEventListener('touchstart', start);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', end);
      window.removeEventListener('touchcancel', end);
    });
    // Simulação com mouse no PC (modo "Simular Controles Mobile")
    if (!isTouch()) this.mouseAsTouch(root, start, move, end);
  }

  private touchCid = new Map<number, ControlId>();

  /** Converte eventos de mouse em toques sintéticos para testar o HUD mobile no PC. */
  private mouseAsTouch(root: HTMLElement, start: (e: TouchEvent) => void, move: (e: TouchEvent) => void, end: (e: TouchEvent) => void) {
    let down = false;
    const fake = (e: MouseEvent) => ({
      changedTouches: [{ identifier: 999, clientX: e.clientX, clientY: e.clientY }],
      target: e.target, preventDefault: () => {},
    }) as unknown as TouchEvent;
    const md = (e: MouseEvent) => { if (e.button !== 0) return; down = true; start(fake(e)); };
    const mm = (e: MouseEvent) => { if (down) move(fake(e)); };
    const mu = (e: MouseEvent) => { if (down) { down = false; end(fake(e)); } };
    root.addEventListener('mousedown', md);
    this.canvas.addEventListener('mousedown', md);
    window.addEventListener('mousemove', mm);
    window.addEventListener('mouseup', mu);
    this.disposers.push(() => { this.canvas.removeEventListener('mousedown', md); window.removeEventListener('mousemove', mm); window.removeEventListener('mouseup', mu); });
  }

  private updateKnob() {
    const el = this.els.get('joystick');
    const knob = el?.querySelector('.tc-knob') as HTMLElement | null;
    if (knob) knob.style.transform = `translate(calc(-50% + ${this.joy.x}px), calc(-50% + ${this.joy.y}px))`;
    const m = Math.hypot(this.joy.x, this.joy.y) / (this.joy.r || 1);
    el?.classList.toggle('run', m >= 0.62);
  }

  /** Atualiza rótulos da barra de armas mobile. */
  updateWeaponBar(st: PlayerState | null) {
    const el = this.els.get('weapons');
    if (!el || !st) return;
    const spans = el.querySelectorAll('span');
    const nade = WEAPONS[st.weapon].slot === 3 ? st.weapon : GRENADES.find((g) => hasWeapon(st, g));
    const names = [st.inv.primary?.id, st.inv.secondary?.id, st.weapon === 'zeus' ? 'zeus' : meleeOf(st), nade, st.inv.c4 ? 'c4' : undefined];
    spans.forEach((s, i) => {
      const id = names[i] as WeaponId | undefined;
      const txt = id ? WEAPONS[id].name.replace('Granada ', '') : '—';
      if (s.textContent !== txt) s.textContent = txt;
      s.classList.toggle('active', id === st.weapon || (i === 3 && WEAPONS[st.weapon].slot === 3));
      s.classList.toggle('empty', !id);
    });
  }

  // ---------------------------------------------------------------- giroscópio
  enableGyro() {
    if (this.gyroOn) return;
    this.gyroOn = true;
    let last = 0;
    this.on(window, 'devicemotion', (e) => {
      if (!this.settings.gyro) return;
      const r = e.rotationRate;
      if (!r || r.alpha === null || r.beta === null || r.gamma === null) return;
      const now = performance.now();
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      const ang = (screen.orientation?.angle ?? (window as any).orientation ?? 0) as number;
      let yawRate: number, pitchRate: number;
      if (ang === 90) { yawRate = r.beta; pitchRate = -r.gamma; }
      else if (ang === 270 || ang === -90) { yawRate = -r.beta; pitchRate = r.gamma; }
      else { yawRate = r.gamma; pitchRate = r.beta; }
      const s = this.settings.gyroSens * DEG * dt * this.zoomScale * (this.settings.gyroInvert ? -1 : 1);
      this.yaw += yawRate * s;
      this.pitch = clamp(this.pitch + pitchRate * s, -89 * DEG, 89 * DEG);
    });
  }
}

/**
 * Trava o mouse pedindo entrada "crua" (sem a aceleração do sistema operacional), como o raw input do CS.
 * Com aceleração, o mesmo gesto gira a câmera diferente conforme a velocidade da mão: a mira parece
 * pesada e inconsistente. Navegadores sem suporte caem no modo normal.
 */
export function lockPointer(el: HTMLElement) {
  if (document.pointerLockElement === el) return;
  try {
    const r = (el.requestPointerLock as (o?: { unadjustedMovement?: boolean }) => Promise<void> | void)?.call(el, { unadjustedMovement: true });
    if (r && typeof (r as Promise<void>).catch === 'function') {
      (r as Promise<void>).catch((err: DOMException) => {
        // NotSupportedError: sistema sem entrada crua; tenta de novo do jeito normal
        if (err?.name === 'NotSupportedError') { try { void el.requestPointerLock?.(); } catch { /* */ } }
      });
    }
  } catch { try { void el.requestPointerLock?.(); } catch { /* */ } }
}

export function isTouch() {
  return ('ontouchstart' in window || navigator.maxTouchPoints > 0) && matchMedia('(pointer: coarse)').matches;
}

/** iOS exige permissão explícita a partir de um gesto do usuário. */
export async function requestGyroPermission(): Promise<boolean> {
  const DM = (window as any).DeviceMotionEvent;
  if (DM && typeof DM.requestPermission === 'function') {
    try { return (await DM.requestPermission()) === 'granted'; } catch { return false; }
  }
  return typeof DM !== 'undefined';
}
