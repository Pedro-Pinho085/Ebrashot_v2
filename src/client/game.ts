import * as THREE from 'three';
import { Festive, festiveActive } from './render/festive';
import { ROYALE_GRACE } from '../shared/royale';
import { COURSE, WAVES, courseStage, fmtTime, waveOf } from '../shared/coop';
import { DT, type Team, TICK_RATE } from '../shared/constants';
import { type MapData, inRect } from '../shared/map';
import { buildMap } from '../shared/maps';
import { MODES, type ModeDef, ARMS_RACE, DEMOLITION } from '../shared/modes';
import { type V3, DEG, angleDiff, clamp, dirFromAngles, lerp } from '../shared/math';
import {
  type Cmd, type Intent, type PlayerState, clonePlayerState, computeInaccuracy, eyeHeight, hitTestPlayer, slotState, stepPlayer, throwParams,
} from '../shared/player';
import { type GrenadeProj, stepGrenade } from '../shared/grenades';
import type { GameEvent, GrenadeNet, MatchStat, MePriv, PlayerNet, Snapshot } from '../shared/protocol';
import { type BuyItemId, type GrenadeId, type WeaponId, CLASSIC_GRENADES, MAX_GRENADES, MAX_GRENADES_TOTAL, WEAPONS, isClassicNade, patternAt, priceFor, shotSound } from '../shared/weapons';
import { World } from '../shared/world';
import type { GameAudio } from './audio';
import { Hud } from './hud/hud';
import { Comms } from './hud/comms';
import { calloutAt } from '../shared/callouts';
import { Input, isTouch, lockPointer } from './input/input';
import { type Connection, squadInviteUrl } from './net';
import { Effects } from './render/effects';
import { buildDynamicMeshes } from './render/mapMesh';
import { DynRes, PerfMonitor } from './render/perf';
import { WorldView, disposeTree } from './render/worldScene';
import { DemoRecorder } from './demo';
import { rayBox } from '../shared/world';
import { type CharacterModel, buildCharacter, buildWeaponCached, makeTextSprite, poseCharacter, setCharacterGear, setCharacterWeapon } from './render/models';
import { ViewModel } from './render/viewmodel';
import { type GfxCore, type Settings, applyGfxPreset, saveSettings, smokeSteps } from './settings';
import { type SkinWallet, loadWallet, payMatch, walletSpecs } from './skinStore';
import { applyLocalMatch } from './progressStore';
import { makeSpray } from './render/decals';
import { musicById } from '../shared/items';
import { account, applyMatchResult, claimOffline, refresh as refreshAccount } from './account';
import { enterGameFullscreen } from './keyGuard';
import { matchPoints } from '../shared/skins';

interface BufEntry { tick: number; players: Map<number, PlayerNet>; gr: Map<number, GrenadeNet> }

export interface GameOptions {
  settings: Settings;
  conn: Connection;
  audio: GameAudio;
  onExit: (reason?: string) => void;
  onOpenSettings: (done: () => void) => void;
}

export class Game {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private map: MapData;
  private world: World;
  private mode: ModeDef;
  private effects: Effects;
  private vm = new ViewModel();
  private hud: Hud;
  input: Input;
  private settings: Settings;
  private conn: Connection;
  private audio: GameAudio;
  private predicted: PlayerState | null = null;
  private prevPred: PlayerState | null = null;
  private pending: Cmd[] = [];
  private seq = 0;
  private snap: Snapshot | null = null;
  private me: MePriv | null = null;
  private buf: BufEntry[] = [];
  private serverTick = 0;
  private recvAt = 0;
  private renderTick = 0;
  private models = new Map<number, CharacterModel>();
  private items = new Map<number, THREE.Object3D>();
  private nades = new Map<number, THREE.Object3D>();
  /** minas, cargas e rastreadores grudados (com o led que pisca) */
  private stuckObjs = new Map<number, { o: THREE.Object3D; led: THREE.Mesh | null; k: string }>();
  /** marcadores de inimigos revelados pela granada de rastreio */
  private revealTags = new Map<number, THREE.Sprite>();
  private bombObj: THREE.Object3D;
  private bombLed: THREE.Object3D | null;
  private acc = 0;
  private last = 0;
  private visOffset = new THREE.Vector3();
  private running = true;
  private raf = 0;
  private spectateId = 0;
  private deathPos: V3 | null = null;
  private steps = new Map<number, number>();
  private myStep = 0;
  private beepT = 0;
  private shakeT = 0;
  private shakeAmp = 0;
  private punchP = 0;
  private punchY = 0;
  private flinch = 0;
  private fps = 0;
  private frames = 0;
  private fpsT = 0;
  private dpr = 1;
  private dprMax = 1;
  private perf!: PerfMonitor;
  private dyn2!: DynRes;
  private world3d!: WorldView;
  private lite = false;
  private ctxLost = false;
  /** já houve perda de contexto: os ouvintes de dispose do three apontam para o contexto antigo */
  private ctxWasLost = false;
  /** recalibração da predefinição automática: quadros lentos / total, depois do aquecimento */
  private calib = { t: 0, slow: 0, n: 0, done: false };
  private pauseEl: HTMLElement | null = null;
  private pauseAt = 0;
  private clickEl: HTMLElement;
  private mobile: boolean;
  private team: Team | null = null;
  private interpDelay: number;
  private reloadTimers: number[] = [];
  private lastWeapon: WeaponId | '' = '';
  private heartT = 0;
  /** Desenhar as mãos/arma em primeira pessoa neste frame (vivo ou assistindo alguém). */
  private vmVisible = false;
  /** Estado reconstruído do jogador assistido, para animar as mãos dele. */
  private specVm: { id: number; w: WeaponId; deployT: number; reloadT: number; yaw: number; pitch: number } | null = null;

  /** Id do jogador sendo assistido agora (0 se nenhum). */
  private specId() {
    if (this.predicted?.alive || !this.snap || !this.spectateId) return 0;
    return this.snap.players.some((p) => p.id === this.spectateId && p.a) ? this.spectateId : 0;
  }

  /** Atualiza as mãos em primeira pessoa do jogador assistido. Retorna false se não há ninguém. */
  private updateSpectatorVm(dt: number) {
    const id = this.specId();
    const pn = id ? this.snap!.players.find((p) => p.id === id) : undefined;
    const r = id ? this.interp(id) : null;
    if (!pn || !r) { this.specVm = null; return false; }
    let sv = this.specVm;
    if (!sv || sv.id !== id) {
      sv = this.specVm = { id, w: pn.w, deployT: WEAPONS[pn.w].deployTime, reloadT: 0, yaw: r.yaw, pitch: r.pitch };
    }
    if (pn.w !== sv.w) { sv.w = pn.w; sv.deployT = WEAPONS[pn.w].deployTime; sv.reloadT = 0; }
    sv.deployT = Math.max(0, sv.deployT - dt);
    sv.reloadT = Math.max(0, sv.reloadT - dt);
    // balanço da arma a partir de quanto a mira dele girou (convertido para "contagens de mouse")
    const dx = -angleDiff(sv.yaw, r.yaw) * 1300, dy = -(r.pitch - sv.pitch) * 1300;
    sv.yaw = r.yaw; sv.pitch = r.pitch;
    const fake = {
      weapon: pn.w, scope: 0, vel: { x: pn.vx, y: 0, z: pn.vz }, onGround: pn.og,
      deployT: sv.deployT, reloadT: sv.reloadT, throwT: 0,
    } as unknown as PlayerState;
    this.vm.team = pn.tm;
    this.vm.update(dt, fake, { dx, dy }, { plantP: 0, crouch: r.duck, aspect: this.camera.aspect, visible: true });
    return true;
  }

  /** Som de bala passando perto quando um tiro inimigo cruza perto do ouvinte. */
  private bulletWhiz(o: V3, end: V3) {
    if (!this.predicted?.alive) return;
    const c = this.camera.position;
    const dx = end.x - o.x, dy = end.y - o.y, dz = end.z - o.z;
    const L2 = dx * dx + dy * dy + dz * dz;
    if (L2 < 1) return;
    const t = clamp(((c.x - o.x) * dx + (c.y - o.y) * dy + (c.z - o.z) * dz) / L2, 0, 1);
    if (t <= 0.02 || t >= 0.98) return; // não passou pelo jogador (parou antes ou é o próprio alvo)
    const px = o.x + dx * t, py = o.y + dy * t, pz = o.z + dz * t;
    if (Math.hypot(px - c.x, py - c.y, pz - c.z) < 2.2) this.audio.whiz({ x: px, y: py, z: pz });
  }
  private onResize = () => this.resize();
  private sun!: THREE.DirectionalLight;
  private lastDraw = 0;

  private computeDpr() {
    const cap = this.mobile ? 2 : 2.5;
    this.dprMax = Math.max(0.5, Math.min(cap, (window.devicePixelRatio || 1) * this.settings.gScale));
  }

  /** Aplica as opções gráficas que podem mudar durante a partida. */
  applyGraphics() {
    // opções do jogador com os cortes da qualidade dinâmica por cima (os cortes não são salvos)
    const g = { ...this.settings, ...this.qDown } as Settings;
    // escala de renderização
    this.computeDpr();
    const nd = g.gDynRes ? Math.min(this.dpr, this.dprMax) : this.dprMax;
    if (Math.abs(nd - this.dpr) > 0.01 || this.renderer.getPixelRatio() !== nd) { this.dpr = nd; this.renderer.setPixelRatio(nd); this.resize(); }
    // sombras, névoa, filtragem, detalhe e AO das superfícies
    const shadersChanged = this.world3d.apply(g);
    this.perf.setVisible(g.perfHud, document.body);
    // efeitos
    this.effects.lightsOn = g.gDynLights;
    if (!g.gDynLights && this.effects.light) this.effects.light.intensity = 0;
    this.effects.blood = g.gBlood;
    if (this.festive) this.festive.visible = festiveActive(g.festive);
    const newFx = this.effects.setGpuParticles(g.gGpuParticles);
    // shaders novos compilados já, não no primeiro uso (evita travada ao ver a primeira fumaça)
    const newSmoke = this.effects.setVolumetricSmoke(g.gVolSmoke, smokeSteps(g.gEffects, this.mobile));
    if (newSmoke || newFx || shadersChanged) this.compileAll();
    // brilho / contraste / saturação (filtro CSS: custo quase zero quando neutro)
    const f = g.gBright === 1 && g.gContrast === 1 && g.gSat === 1 ? '' : `brightness(${g.gBright}) contrast(${g.gContrast}) saturate(${g.gSat})`;
    if (this.renderer.domElement.style.filter !== f) this.renderer.domElement.style.filter = f;
    // viewmodel
    this.vm.fov = g.vmFov; this.vm.offX = g.vmX; this.vm.offY = g.vmY; this.vm.offZ = g.vmZ; this.vm.bob = g.vmBob;
    this.hud.setCrosshair();
  }

  constructor(private container: HTMLElement, private opts: GameOptions) {
    this.settings = opts.settings;
    this.conn = opts.conn;
    this.audio = opts.audio;
    this.map = buildMap(opts.conn.map);
    this.world = new World(this.map);
    this.mode = MODES[opts.conn.mode] ?? MODES.competitive;
    this.interpDelay = this.conn.offline ? 1.5 : 7;
    if (!this.conn.demo) this.rec = new DemoRecorder(opts.conn.mode, opts.conn.map);
    this.freeCam = !!this.conn.spectator;
    if (this.conn.spectator) window.addEventListener('keydown', this.onSpecKey);
    const canvas = document.createElement('canvas');
    canvas.className = 'game-canvas';
    container.appendChild(canvas);
    // HUD antes do Input: o HUD limpa #hud e o Input acrescenta os controles touch
    this.hud = new Hud(this.map, this.settings.forceMobile || isTouch(), () => this.settings.xh);
    this.hud.shopMode = { gear: this.mode.gear, hostage: this.mode.hostage };
    this.input = new Input(canvas, this.settings, {
      onBuyMenu: () => this.toggleBuy(),
      onScoreboard: (s) => this.hud.showScore(s),
      onMenu: () => this.openPause(),
      onInspect: () => { if (this.predicted?.alive) this.vm.inspect(); },
      onSpectateNext: () => this.nextSpectate(),
      onSpectateFree: () => { if (this.conn.spectator) { this.freeCam = true; this.spectateId = 0; } },
      onEscape: () => this.onEscape(),
      isUiOpen: () => this.hud.buyOpen || !!this.pauseEl,
      isTyping: () => this.comms.typing,
      onChat: (team) => { this.input.clearKeys(); this.comms.openChat(team && !this.mode.ffa); },
      onRadio: () => { if (this.predicted?.alive && !this.mode.ffa) this.comms.toggleRadio(); },
      onPing: () => this.sendMark(),
      onAutobuy: () => this.autoBuy(),
      onSpray: () => { if (!this.specs?.graffiti) this.hud.toast('Equipe um grafite no Inventário'); else this.conn.spray(); },
      onNoclip: () => { if (this.mode.practice) this.conn.noclip(); else this.hud.toast('Voo livre só no modo Treino'); },
      onVote: (yes) => { if (this.voteOpen) { this.conn.castVote(yes); this.voteOpen = false; this.hud.toast(yes ? 'Você votou SIM' : 'Você votou NÃO'); } },
      onRebuy: () => this.reBuy(),
      captureKey: (c) => this.comms.captureKey(c),
    }, () => this.predicted);
    this.comms = new Comms(document.getElementById('hud')!);
    this.comms.onSend = (t, team) => this.conn.chat(t, team);
    this.comms.onRadio = (i) => this.conn.radio(i);
    this.mobile = this.input.mobile;
    const g = this.settings;
    this.computeDpr();
    this.dpr = this.mobile && g.gDynRes ? Math.min(1, this.dprMax) : this.dprMax;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: g.gMsaa, powerPreference: 'high-performance', stencil: false });
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.autoClear = false;
    this.camera = new THREE.PerspectiveCamera(this.settings.fov, 1, 0.1, 520);
    this.camera.rotation.order = 'YXZ';
    const lite = g.gEffects === 'low';
    this.lite = lite;
    this.world3d = new WorldView(this.renderer, this.scene, this.camera, this.map, lite, g.gMsaa, g);
    this.world3d.w.ao.done.catch((e) => console.warn(e));
    this.world3d.onEnv = (env) => this.vm.setLook(this.map.theme.look, env);
    this.vm.setLook(this.map.theme.look, this.world3d.env);
    this.sun = this.world3d.w.sun;
    // decoração de fim de ano (grupo à parte: liga/desliga sem refazer o mapa)
    this.festive = new Festive(this.map, lite);
    this.festive.visible = festiveActive(g.festive);
    this.scene.add(this.festive.group);
    this.perf = new PerfMonitor(this.renderer);
    this.dyn2 = new DynRes(this.mobile ? 1000 / 30 : 1000 / 60);
    canvas.addEventListener('webglcontextlost', this.onCtxLost);
    canvas.addEventListener('webglcontextrestored', this.onCtxRestored);
    this.dyn = buildDynamicMeshes(this.map);
    this.scene.add(this.dyn.group);
    const lvl = ({ low: 0, medium: 1, high: 2 } as const)[g.gEffects];
    this.effects = new Effects(this.scene, lvl, this.mobile, g.gDynLights, this.map);
    this.applyGraphics();
    // áudio: sons atrás de paredes ficam abafados; vento ambiente durante a partida
    this.audio.los = (a, b) => this.world.los(a, b);
    this.audio.startAmbience();
    const bomb = buildWeaponCached('c4');
    this.bombObj = bomb.root;
    this.bombObj.scale.setScalar(1.4);
    this.bombObj.visible = false;
    this.bombObj.traverse((o) => { o.castShadow = true; });
    this.bombLed = this.bombObj.getObjectByName('led') ?? null;
    this.scene.add(this.bombObj);
    this.hud.onBuy = (item) => {
      this.conn.buy(item);
      // comprar arma no Mata-mata desliga o sorteio (igual ao servidor)
      if (this.mode.buy === 'free' && this.settings.dmRandom) { this.settings.dmRandom = false; saveSettings(this.settings); }
    };
    this.hud.onBuyClose = () => this.relock();
    this.hud.onCard = (i) => this.conn.chooseCard(i);
    this.hud.onRandom = () => {
      this.settings.dmRandom = !(this.me?.dmRnd ?? this.settings.dmRandom);
      saveSettings(this.settings);
      this.sendPrefs();
      this.hud.toast(this.settings.dmRandom ? 'Armas aleatórias LIGADAS (valem no próximo renascimento)' : 'Armas aleatórias DESLIGADAS');
    };
    this.wallet = loadWallet();
    this.applyCosmetics();
    this.clickEl = document.createElement('div');
    this.clickEl.className = 'click-to-play';
    this.clickEl.innerHTML = '<div>Clique para jogar</div><small>WASD mover · Mouse mirar · B comprar · Tab placar · Esc menu</small>';
    this.clickEl.onclick = () => this.relock();
    document.getElementById('hud')!.appendChild(this.clickEl);
    this.conn.onSnapshot = (s) => this.onSnapshot(s);
    this.sendPrefs();
    this.conn.onClose = (r) => this.exit(r);
    this.conn.onAccount = (m) => {
      applyMatchResult(m.points, m.rating, m.tier);
      if (m.penalty) return; // abandono: a conexão já está fechando
      const rk = m.ranked ? ` · rating ${m.rating} (${m.delta >= 0 ? '+' : ''}${m.delta})${m.tier ? ` ${m.tier}` : ''}` : '';
      this.hud.feedMsg(`+${m.pts} pontos de skin${rk}`);
      for (const l of m.prog ?? []) this.hud.feedMsg(l);
      void refreshAccount(); // inventário/progresso novos (contador, nível, missões)
    };
    this.conn.onStatus = (st) => {
      if (st === 'reconnecting') {
        this.hud.banner('RECONECTANDO...<small>Um bot joga no seu lugar enquanto isso</small>', '', 60);
      } else {
        // comandos feitos enquanto estava fora nunca chegaram ao servidor: não reaplica
        this.pending = [];
        this.hud.banner('RECONECTADO', 'go', 1.5);
      }
    };
    window.addEventListener('resize', this.onResize);
    this.resize();
    this.vm.skinFor = (id) => {
      const specs = this.specs;
      const sk = (id === 'knife' ? specs?.knife : specs?.skins[id]) ?? '';
      const st = this.predicted;
      const slot = st?.inv.primary?.id === id ? st.inv.primary : st?.inv.secondary?.id === id ? st.inv.secondary : null;
      return WEAPONS[id].altMode === 'silencer' && slot?.alt ? `${sk}~ns` : sk;
    };
    this.vm.warm();
    this.compileAll();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
    document.addEventListener('pointerlockchange', this.onLockChange);
  }

  private onLockChange = () => {
    if (!document.pointerLockElement && !this.mobile && !this.hud.buyOpen && this.running) this.openPause();
  };

  private relock() {
    if (this.mobile) return;
    // voltar do menu (Esc tira da tela cheia): o clique para jogar devolve a tela cheia e a trava do Ctrl+W
    if (this.opts.settings.pcFullscreen && !document.fullscreenElement) void enterGameFullscreen();
    if (!document.pointerLockElement) lockPointer(this.renderer.domElement);
  }

  private resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = w + 'px';
    this.renderer.domElement.style.height = h + 'px';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.world3d?.setSize(w, h, this.renderer.getPixelRatio());
  }

  // ---------------------------------------------------------------- rede
  private onSnapshot(s: Snapshot) {
    this.rec?.push(s);
    const first = !this.snap || this.demoReset;
    this.demoReset = false;
    // portas/vidros antes de refazer a predição (a colisão depende deles)
    if (s.dyn) {
      this.world.off.clear();
      for (const i of s.dyn.d) { const d = this.map.doors[i]; if (d) this.world.off.add(d.box); }
      for (const i of s.dyn.g) { const g = this.map.glass[i]; if (g) this.world.off.add(g); }
    }
    this.snap = s;
    this.team = s.team;
    this.buf.push({ tick: s.tick, players: new Map(s.players.map((p) => [p.id, p])), gr: new Map(s.gr.map((g) => [g.id, g])) });
    while (this.buf.length > 80) this.buf.shift();
    this.serverTick = s.tick;
    this.recvAt = performance.now();
    if (first) this.renderTick = s.tick - this.interpDelay;
    if (s.me) {
      this.me = s.me;
      const st = s.me.st;
      this.pending = this.pending.filter((c) => c.seq > s.ack);
      const old = this.predicted;
      const next = clonePlayerState(st);
      for (const c of this.pending) stepPlayer(next, c, this.world);
      if (old && old.alive && next.alive) {
        const dx = old.pos.x - next.pos.x, dy = old.pos.y - next.pos.y, dz = old.pos.z - next.pos.z;
        const d = Math.hypot(dx, dy, dz);
        if (d > 0.0005 && d < 2) {
          this.visOffset.x += dx; this.visOffset.y += dy; this.visOffset.z += dz;
          if (this.prevPred) { this.prevPred.pos.x -= dx; this.prevPred.pos.y -= dy; this.prevPred.pos.z -= dz; }
        } else if (d >= 2) { this.visOffset.set(0, 0, 0); this.prevPred = clonePlayerState(next); }
      }
      if (!old || (!old.alive && next.alive)) {
        this.prevPred = clonePlayerState(next);
        this.visOffset.set(0, 0, 0);
        this.input.yaw = st.yaw; this.input.pitch = 0;
        this.deathPos = null;
      }
      this.predicted = next;
    }
    for (const e of s.ev) this.handleEvent(e);
  }

  private tick() {
    const cmd = this.input.buildCmd(++this.seq, this.renderTick);
    if (this.predicted && this.predicted.alive) {
      this.prevPred = clonePlayerState(this.predicted);
      stepPlayer(this.predicted, cmd, this.world, (i) => this.onLocalIntent(i));
    }
    this.pending.push(cmd);
    if (this.pending.length > 160) this.pending.shift();
    this.conn.sendCmd(cmd);
    this.conn.tick();
  }

  // ---------------------------------------------------------------- loop
  private frame = (now: number) => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.frame);
    // limite de FPS: pula frames do requestAnimationFrame (o tempo acumulado segue para o próximo)
    const cap = this.settings.gFpsCap;
    if (cap > 0) {
      const iv = 1000 / cap;
      const el = now - this.lastDraw;
      if (el < iv - 1) return;
      this.lastDraw = el > iv * 2 ? now : this.lastDraw + iv;
    }
    const dtRaw = (now - this.last) / 1000;
    this.last = now;
    this.perf.begin(dtRaw * 1000);
    const dt = Math.min(0.1, Math.max(0, dtRaw));
    this.frameDt = dt;
    this.acc += dt;
    let n = 0;
    while (this.acc >= DT && n < 6) { this.tick(); this.acc -= DT; n++; }
    if (n === 6) this.acc = 0;
    const alpha = this.acc / DT;
    // tempo de renderização dos outros (interpolação)
    // demo: o relógio do servidor anda na velocidade escolhida (0 = pausado)
    const spd = this.conn.demo ? (this.conn.demo.paused ? 0 : this.conn.demo.speed) : 1;
    const est = this.serverTick + ((now - this.recvAt) / 1000) * TICK_RATE * spd;
    const target = est - this.interpDelay;
    this.renderTick += dt * TICK_RATE * spd;
    const diff = target - this.renderTick;
    if (Math.abs(diff) > 24) this.renderTick = target; else this.renderTick += diff * 0.08;

    this.updateCamera(dt, alpha);
    this.updateWorldObjects(dt, now / 1000);
    this.effects.update(dt, this.camera.position);
    this.updateHud(dt);
    this.render();
    this.adaptQuality(dtRaw);
  };

  private interp(id: number): { p: PlayerNet; pos: V3; yaw: number; pitch: number; duck: number } | null {
    const b = this.buf;
    if (!b.length) return null;
    const rt = this.renderTick;
    let s0: BufEntry | null = null, s1: BufEntry | null = null;
    for (let i = b.length - 1; i >= 0; i--) {
      if (b[i].tick <= rt) { s0 = b[i]; s1 = b[i + 1] ?? null; break; }
    }
    if (!s0) { s0 = b[0]; s1 = null; }
    const a = s0.players.get(id);
    const latest = b[b.length - 1].players.get(id);
    if (!latest) return null;
    if (!a) return { p: latest, pos: { x: latest.x, y: latest.y, z: latest.z }, yaw: latest.yw, pitch: latest.pt, duck: latest.dk };
    const c = s1?.players.get(id);
    if (!c || !s1 || !c.a || !a.a) return { p: latest, pos: { x: a.x, y: a.y, z: a.z }, yaw: a.yw, pitch: a.pt, duck: a.dk };
    const t = clamp((rt - s0.tick) / Math.max(1, s1.tick - s0.tick), 0, 1);
    return {
      p: latest,
      pos: { x: lerp(a.x, c.x, t), y: lerp(a.y, c.y, t), z: lerp(a.z, c.z, t) },
      yaw: a.yw + angleDiff(a.yw, c.yw) * t, pitch: lerp(a.pt, c.pt, t), duck: lerp(a.dk, c.dk, t),
    };
  }

  private updateCamera(dt: number, alpha: number) {
    const st = this.predicted;
    const cam = this.camera;
    this.visOffset.multiplyScalar(Math.exp(-dt * 14));
    let fov = this.settings.fov;
    if (st && st.alive && this.prevPred) {
      const a = this.prevPred, b = st;
      const duck = lerp(a.duck, b.duck, alpha);
      cam.position.set(
        lerp(a.pos.x, b.pos.x, alpha) + this.visOffset.x,
        lerp(a.pos.y, b.pos.y, alpha) + this.visOffset.y + eyeHeight(duck),
        lerp(a.pos.z, b.pos.z, alpha) + this.visOffset.z,
      );
      const def = WEAPONS[st.weapon];
      const [pp, py] = patternAt(def, st.recoilIdx);
      const k = Math.min(1, dt * 25);
      this.punchP += (pp * DEG * 0.45 - this.punchP) * k;
      this.punchY += (py * DEG * 0.45 - this.punchY) * k;
      this.flinch *= Math.exp(-dt * 10);
      cam.rotation.set(this.input.pitch + this.punchP + this.flinch, this.input.yaw - this.punchY, 0);
      if (st.scope > 0 && def.scopeFov) fov = def.scopeFov[st.scope - 1];
      this.input.zoomScale = fov / this.settings.fov;
    } else if (this.conn.spectator && (this.freeCam || !this.spectateTarget())) {
      // câmera livre (espectador/demo): voa com WASD, Espaço sobe, Ctrl desce, Shift devagar
      this.input.zoomScale = 1;
      if (!this.freeCamInit && this.snap) {
        const c = this.map.spawnZones.T;
        this.freeCamPos.set((c.x0 + c.x1) / 2, 8, (c.z0 + c.z1) / 2);
        this.input.yaw = this.map.spawnYaw.T; this.input.pitch = -0.35;
        this.freeCamInit = true;
      }
      const inp = this.input;
      const f = dirFromAngles(inp.yaw, inp.pitch);
      const r = { x: Math.cos(inp.yaw), z: -Math.sin(inp.yaw) };
      const fw = (inp.down('fwd') ? 1 : 0) - (inp.down('back') ? 1 : 0);
      const sd = (inp.down('right') ? 1 : 0) - (inp.down('left') ? 1 : 0);
      const up = (inp.down('jump') ? 1 : 0) - (inp.down('crouch') ? 1 : 0);
      const sp = (inp.down('walk') ? 3 : 11) * dt;
      this.freeCamPos.x += (f.x * fw + r.x * sd) * sp;
      this.freeCamPos.y = clamp(this.freeCamPos.y + (f.y * fw + up) * sp, 0.3, 60);
      this.freeCamPos.z += (f.z * fw + r.z * sd) * sp;
      cam.position.copy(this.freeCamPos);
      cam.rotation.set(inp.pitch, inp.yaw, 0);
    } else {
      this.input.zoomScale = 1;
      const sp = this.spectateTarget();
      if (sp) {
        cam.position.set(sp.pos.x, sp.pos.y + eyeHeight(sp.duck), sp.pos.z);
        cam.rotation.set(sp.pitch, sp.yaw, 0);
      } else if (this.deathPos) {
        const t = performance.now() / 4000;
        cam.position.set(this.deathPos.x + Math.sin(t) * 4, this.deathPos.y + 3.5, this.deathPos.z + Math.cos(t) * 4);
        cam.lookAt(this.deathPos.x, this.deathPos.y + 0.5, this.deathPos.z);
      } else {
        cam.position.set(0, 30, 10);
        cam.rotation.set(-1.2, 0, 0);
      }
    }
    if (this.shakeT > 0) {
      this.shakeT -= dt;
      const s = this.shakeAmp * Math.max(0, this.shakeT);
      cam.rotation.x += (Math.random() - 0.5) * s; cam.rotation.y += (Math.random() - 0.5) * s;
    }
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    const f = dirFromAngles(cam.rotation.y, cam.rotation.x);
    void f;
    this.audio.setListener({ x: cam.position.x, y: cam.position.y, z: cam.position.z }, cam.rotation.y, cam.rotation.x);
  }

  private spectateTarget() {
    if (!this.snap) return null;
    if (this.spectateId) {
      const r = this.interp(this.spectateId);
      if (r && r.p.a) return r;
    }
    const mates = this.snap.players.filter((p) => p.a && this.isFriend(p) && p.id !== this.snap!.you);
    if (!mates.length) return null;
    this.spectateId = mates[0].id;
    return this.interp(this.spectateId);
  }

  private nextSpectate() {
    if (!this.snap || this.predicted?.alive) return;
    const mates = this.snap.players.filter((p) => p.a && this.isFriend(p) && p.id !== this.snap!.you);
    if (!mates.length) return;
    if (this.conn.spectator && this.freeCam) { this.freeCam = false; this.spectateId = mates[0].id; return; }
    const i = mates.findIndex((m) => m.id === this.spectateId);
    this.spectateId = mates[(i + 1) % mates.length].id;
  }

  // ---------------------------------------------------------------- objetos
  private updateWorldObjects(dt: number, t: number) {
    const s = this.snap;
    if (!s) return;
    const seen = new Set<number>();
    const meAlive = !!this.predicted?.alive;
    const specId = meAlive ? 0 : this.spectateId;
    for (const pn of s.players) {
      if (pn.id === s.you) continue;
      const r = this.interp(pn.id);
      if (!r) continue;
      seen.add(pn.id);
      let m = this.models.get(pn.id);
      if (!m || m.team !== pn.tm) {
        if (m) this.scene.remove(m.root);
        m = buildCharacter(pn.tm);
        m.root.traverse((o) => { if ((o as THREE.Mesh).isMesh && !(o as THREE.Sprite).isSprite) o.castShadow = true; });
        m.root.rotation.order = 'YXZ';
        this.scene.add(m.root);
        this.models.set(pn.id, m);
      }
      m.root.visible = pn.id !== specId;
      m.root.position.set(r.pos.x, r.pos.y, r.pos.z);
      setCharacterWeapon(m, pn.w, pn.w === 'molotov' && pn.tm === 'CT' ? 'ct' : pn.sk);
      setCharacterGear(m, pn);
      // revelado pela granada de rastreio: losango vermelho que aparece através das paredes
      let rt = this.revealTags.get(pn.id);
      if (pn.rv && pn.a) {
        if (!rt) {
          rt = makeTextSprite('◆', '#ff3b30');
          const mat = rt.material as THREE.SpriteMaterial;
          mat.depthTest = false; mat.depthWrite = false; rt.renderOrder = 999;
          rt.scale.multiplyScalar(0.55); rt.position.y = 1.25;
          m.root.add(rt); this.revealTags.set(pn.id, rt);
        }
        rt.visible = true;
      } else if (rt) rt.visible = false;
      poseCharacter(m, 'aim');
      const speed = Math.hypot(pn.vx, pn.vz);
      if (pn.a) {
        m.deadT = 0;
        m.root.rotation.set(0, r.yaw, 0);
        m.upper.rotation.x = r.pitch * 0.75;
        const hipsY = 0.92 - r.duck * 0.42;
        (m.upper.parent as THREE.Object3D).position.y = hipsY;
        const sw = Math.min(1, speed / 5);
        m.phase += dt * speed * 1.9;
        const sn = Math.sin(m.phase);
        const air = pn.og ? 0 : 0.5;
        m.legL.rotation.x = r.duck * 0.9 + sn * 0.55 * sw + air;
        m.legR.rotation.x = r.duck * 0.9 - sn * 0.55 * sw + air * 0.4;
        m.shinL.rotation.x = -r.duck * 1.6 - Math.max(0, -sn) * 0.7 * sw - air;
        m.shinR.rotation.x = -r.duck * 1.6 - Math.max(0, sn) * 0.7 * sw - air * 0.6;
        // passos
        if (pn.og && speed > 3.4) {
          const acc = (this.steps.get(pn.id) ?? 0) + speed * dt;
          if (acc > 2.1) { this.audio.footstep(this.world.floorMaterial(r.pos), r.pos, 1); this.steps.set(pn.id, 0); }
          else this.steps.set(pn.id, acc);
        }
      } else {
        m.deadT += dt;
        const k = Math.min(1, m.deadT / 0.45);
        m.root.rotation.set(-k * k * Math.PI / 2, r.yaw, 0);
        m.root.position.y = r.pos.y + 0.12 * k;
      }
      // nametag só para aliados
      const friend = this.isFriend(pn);
      if (friend && pn.a) {
        if (!m.tag) { m.tag = makeTextSprite(pn.n, pn.tm === 'T' ? '#f2c060' : '#7ab4ff'); m.tag.position.y = 2.15; m.root.add(m.tag); }
        m.tag.visible = !specId || pn.id !== specId;
      } else if (m.tag) m.tag.visible = false;
    }
    for (const [id, m] of this.models) if (!seen.has(id)) { this.scene.remove(m.root); this.models.delete(id); }

    // itens no chão
    const iseen = new Set<number>();
    for (const it of s.it) {
      iseen.add(it.id);
      let o = this.items.get(it.id);
      if (!o) {
        o = buildWeaponCached(it.w).root;
        if (it.w === 'c4') o.scale.setScalar(1.3);
        o.rotation.set(0, it.yw, Math.PI / 2);
        if (this.mode.royale) {
          // Último de Pé: feixe de luz em cima do item (cor pela classe) para achar no chão
          const g = new THREE.Group(); g.add(o);
          const slot = WEAPONS[it.w].slot;
          const col = slot === 3 ? 0x7bd88f : slot === 1 ? 0xb0b8c0 : ['awp', 'negev', 'ak47', 'm4a1', 'm4a1s', 'aug', 'sg553'].includes(it.w) ? 0xffb340 : 0x5aa0ff;
          const beam = new THREE.Mesh(this.beamGeo ??= new THREE.CylinderGeometry(0.025, 0.06, 1.6, 6, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.45, depthWrite: false }));
          beam.position.y = 0.8; g.add(beam);
          o = g;
        }
        this.scene.add(o); this.items.set(it.id, o);
      }
      o.position.set(it.x, it.y + 0.04, it.z);
    }
    for (const [id, o] of this.items) if (!iseen.has(id)) { this.scene.remove(o); this.items.delete(id); }

    // granadas em voo (interpoladas)
    const gseen = new Set<number>();
    const latest = this.buf[this.buf.length - 1];
    for (const g of s.gr) {
      gseen.add(g.id);
      let o = this.nades.get(g.id);
      if (!o) { o = buildWeaponCached(g.g).root; o.scale.setScalar(1.3); this.scene.add(o); this.nades.set(g.id, o); }
      const p = this.interpNade(g.id) ?? latest.gr.get(g.id)!;
      // só gira enquanto voa (a decoy no chão fica parada)
      const moving = Math.hypot(p.x - o.position.x, p.y - o.position.y, p.z - o.position.z) > 0.002;
      o.position.set(p.x, p.y, p.z);
      if (moving) { o.rotation.x += dt * 9; o.rotation.z += dt * 5; }
    }
    for (const [id, o] of this.nades) if (!gseen.has(id)) { this.scene.remove(o); this.nades.delete(id); }

    // minas, cargas e rastreadores grudados: deitados na superfície; o led pisca (carga: mais rápido quando é sua)
    const sseen = new Set<number>();
    for (const g of s.st ?? []) {
      sseen.add(g.id);
      let e = this.stuckObjs.get(g.id);
      if (!e) {
        const o = buildWeaponCached(g.k).root;
        o.scale.setScalar(1.15);
        // o "topo" do modelo (+Y) aponta para fora da superfície
        o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(g.nx, g.ny, g.nz));
        let led: THREE.Mesh | null = null;
        if (g.k !== 'bump') {
          led = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), new THREE.MeshBasicMaterial({ color: g.k === 'tag' ? 0x5cff7a : 0xff3030 }));
          led.position.y = g.k === 'tag' ? 0.06 : 0.045;
          o.add(led);
        }
        this.scene.add(o);
        e = { o, led, k: g.k };
        this.stuckObjs.set(g.id, e);
        if (g.k !== 'breach') this.audio.sensorBeep(g);
      }
      e.o.position.set(g.x, g.y, g.z);
      if (e.led) e.led.visible = g.on && Math.sin(t * (g.k === 'breach' ? (g.mine ? 14 : 6) : 9)) > 0;
    }
    for (const [id, e] of this.stuckObjs) if (!sseen.has(id)) { this.scene.remove(e.o); this.stuckObjs.delete(id); }

    this.effects.syncSmokes(s.sm);
    this.effects.syncFires(s.fi, t);
    for (const f of s.fi) if (Math.random() < dt * 5) this.audio.fireCrackle(f);

    // bomba plantada
    const b = s.bomb;
    this.bombObj.visible = b.st === 'planted' || b.st === 'defused';
    if (this.bombObj.visible) {
      this.bombObj.position.set(b.x, b.y + 0.05, b.z);
      if (b.st === 'planted') {
        this.beepT -= dt;
        if (this.beepT <= 0) {
          const k = Math.max(0, b.left) / 40;
          this.beepT = b.left < 1.2 ? 0.08 : 0.13 + 0.87 * Math.pow(k, 1.3);
          this.audio.c4Beep(b, b.left < 10);
          if (this.bombLed) this.bombLed.visible = true;
          setTimeout(() => { if (this.bombLed) this.bombLed.visible = false; }, 80);
        }
      }
    }

    // passos do jogador local
    const st = this.predicted;
    if (st && st.alive && st.onGround) {
      const sp = Math.hypot(st.vel.x, st.vel.z);
      if (sp > 3.4) {
        this.myStep += sp * dt;
        if (this.myStep > 2.1) { this.myStep = 0; this.audio.footstep(this.world.floorMaterial(st.pos), undefined, 0.55); }
      }
    }
  }

  private interpNade(id: number): V3 | null {
    const b = this.buf;
    for (let i = b.length - 1; i > 0; i--) {
      if (b[i - 1].tick <= this.renderTick) {
        const a = b[i - 1].gr.get(id), c = b[i].gr.get(id);
        if (!a || !c) return a ?? c ?? null;
        const t = clamp((this.renderTick - b[i - 1].tick) / Math.max(1, b[i].tick - b[i - 1].tick), 0, 1);
        return { x: lerp(a.x, c.x, t), y: lerp(a.y, c.y, t), z: lerp(a.z, c.z, t) };
      }
    }
    return null;
  }

  // ---------------------------------------------------------------- tiro
  private muzzleWorld(): V3 {
    const c = this.camera;
    const f = dirFromAngles(c.rotation.y, c.rotation.x);
    const r = { x: Math.cos(c.rotation.y), z: -Math.sin(c.rotation.y) };
    return { x: c.position.x + f.x * 0.7 + r.x * 0.12, y: c.position.y + f.y * 0.7 - 0.1, z: c.position.z + f.z * 0.7 + r.z * 0.12 };
  }

  private onLocalIntent(i: Intent) {
    const st = this.predicted!;
    switch (i.type) {
      case 'shot': {
        const def = WEAPONS[i.weapon];
        const pellet = i.pellet ?? 0;
        // escopetas: som, coice e clarão só no primeiro chumbo
        const alt = !!(st.inv.primary?.id === i.weapon ? st.inv.primary.alt : st.inv.secondary?.id === i.weapon ? st.inv.secondary.alt : false);
        const sup = !!shotSound(def, alt).suppressed;
        if (!pellet) { this.audio.gunshot(def, undefined, alt); this.vm.onFire(i.weapon, sup); }
        const wall = this.world.raycast(i.origin, i.dir, def.range);
        let end = wall ? wall.t : def.range;
        let hitPlayer = false;
        if (this.snap) {
          for (const pn of this.snap.players) {
            if (!pn.a || pn.id === this.snap.you || this.isFriend(pn)) continue;
            const r = this.interp(pn.id);
            if (!r) continue;
            const h = hitTestPlayer(i.origin, i.dir, end, { x: r.pos.x, y: r.pos.y, z: r.pos.z, yaw: r.yaw, duck: r.duck });
            if (h && h.t < end) { end = h.t; hitPlayer = true; }
          }
        }
        const p = { x: i.origin.x + i.dir.x * end, y: i.origin.y + i.dir.y * end, z: i.origin.z + i.dir.z * end };
        if (wall && !hitPlayer && (wall.box.vis || wall.box.min.y < 0)) {
          const mat = wall.box.vis ? wall.box.mat : this.world.floorMaterial(p);
          this.effects.impact(p, wall.normal, mat);
          this.audio.impact(mat, p);
        }
        if (def.slot <= 1 && pellet < 3 && Math.random() < (def.cls === 'sniper' ? 1 : 0.55)) this.effects.tracer(this.muzzleWorld(), p);
        if (!pellet && this.effects.light && this.effects.lightsOn && !sup) this.effects.muzzle(this.muzzleWorld(), 0.01);
        break;
      }
      case 'melee': this.vm.onMelee(i.heavy); if (i.w === 'knife' || i.w === 'fists') this.audio.knife(false); else this.audio.heavySwing(false); break;
      case 'heal': this.audio.heal(); this.hud.toast('Injeção aplicada: +50 de vida em 2 s'); break;
      case 'detonate': this.audio.plantBeep(); break;
      case 'reload': {
        const def = WEAPONS[i.weapon];
        this.reloadTimers.forEach(clearTimeout);
        this.reloadTimers = [0.2, 0.55, 0.85].map((f, k) => window.setTimeout(() => { if (this.predicted?.reloadT) this.audio.reload(k); }, def.reloadTime * f * 1000));
        break;
      }
      case 'dry': this.audio.dry(); break;
      case 'pin': this.audio.pin(); break;
      case 'throw': this.audio.throwSnd(); break;
      case 'land': if (i.speed > 4) this.audio.land(this.world.floorMaterial(st.pos)); break;
      case 'alt': {
        const def = WEAPONS[i.weapon];
        this.audio.ui('pickup');
        this.hud.toast(def.altMode === 'silencer' ? (i.on ? 'Silenciador removido' : 'Silenciador colocado') : (i.on ? 'Modo rajada' : 'Modo semiautomático'));
        break;
      }
      default: break;
    }
  }

  // ---------------------------------------------------------------- eventos
  private playerName(id: number) { return this.snap?.players.find((p) => p.id === id); }
  private posOf(id: number): V3 | undefined { const r = this.interp(id); return r ? { x: r.pos.x, y: r.pos.y + 1.2, z: r.pos.z } : undefined; }

  private handleEvent(e: GameEvent) {
    const you = this.snap?.you ?? -1;
    switch (e.e) {
      case 'shot': {
        if (e.id === you) break;
        const def = WEAPONS[e.w];
        const m = this.models.get(e.id);
        let mz = e.o;
        if (m?.weapon) { const v = new THREE.Vector3(); m.weapon.muzzle.getWorldPosition(v); mz = { x: v.x, y: v.y, z: v.z }; }
        const pi = e.pi ?? 0;
        const sup = e.sup ?? !!def.sound.suppressed;
        const alt = def.altMode === 'silencer' && !sup;
        if (!pi && !sup) this.effects.muzzle(mz, def.cls === 'sniper' || def.cls === 'shotgun' ? 0.9 : 0.6);
        if (pi < 3 && (Math.random() < 0.6 || def.cls === 'sniper')) this.effects.tracer(mz, e.end);
        if (!pi) this.audio.gunshot(def, e.o, alt);
        this.bulletWhiz(e.o, e.end);
        if (e.id === this.specId()) { this.vm.onFire(e.w, sup); if (this.specVm) this.specVm.reloadT = 0; }
        break;
      }
      case 'impact': if (e.id !== you) { this.effects.impact(e.p, e.n, e.m); this.audio.impact(e.m, e.p); } break;
      case 'hit': {
        const ap = this.posOf(e.att);
        const dir = ap ? { x: e.p.x - ap.x, y: 0.3, z: e.p.z - ap.z } : { x: 0, y: 1, z: 0 };
        const L = Math.hypot(dir.x, dir.y, dir.z) || 1;
        if (e.vic !== you) this.effects.bloodFx(e.p, { x: dir.x / L, y: dir.y / L, z: dir.z / L }, e.hg === 1);
        if (e.att === you && e.vic !== you) { this.hud.hit(e.hg === 1, false); if (e.hg === 1) this.audio.headshot(); else this.audio.hitBody(); }
        if (e.vic === you) { this.hud.damage(); this.audio.hurt(); this.flinch += 0.025 * Math.min(2, e.dmg / 30); if (e.hg === 1) this.audio.headshot(); }
        break;
      }
      case 'kill': {
        const k = this.playerName(e.k), v = this.playerName(e.v);
        this.hud.kill(e, (id) => this.playerName(id), you);
        if (e.k === you && e.v !== you) { this.hud.hit(e.hs, true); this.audio.killConfirm(); }
        if (e.v === you) {
          const p = this.predicted?.pos;
          this.deathPos = p ? { ...p } : null;
          this.spectateId = k && this.isFriend(k) ? k.id : 0;
          this.hud.closeBuy();
          this.hud.toast(k && e.k !== you ? `Eliminado por ${k.n}${e.hs ? ' (headshot)' : ''}` : 'Você morreu');
        }
        break;
      }
      case 'melee': {
        const light = !e.w || e.w === 'knife' || e.w === 'fists';
        if (e.id !== you) { if (light) this.audio.knife(e.hit, this.posOf(e.id)); else this.audio.heavySwing(e.hit, this.posOf(e.id)); }
        else if (e.hit) { if (light) this.audio.knife(true); else this.audio.heavySwing(true); }
        if (e.id === this.specId()) this.vm.onMelee(e.heavy);
        break;
      }
      case 'block': this.audio.shieldHit(this.posOf(e.id)); break;
      case 'heal': if (e.id !== you) this.audio.heal(this.posOf(e.id)); break;
      case 'stick': this.audio.bounce(e.p); break;
      case 'throw': if (e.id !== you) this.audio.throwSnd(this.posOf(e.id)); break;
      case 'det': {
        const d = this.camera.position.distanceTo(new THREE.Vector3(e.p.x, e.p.y, e.p.z));
        if (e.g === 'he' || e.g === 'bomb') {
          const big = e.g === 'bomb';
          this.effects.explosion(e.p, big);
          this.audio.explosion(e.p, big);
          const amp = Math.max(0, 1 - d / (big ? 50 : 22)) * (big ? 0.12 : 0.06);
          if (amp > 0) { this.shakeT = big ? 1.2 : 0.6; this.shakeAmp = amp; }
        } else if (e.g === 'flash') { this.effects.flashPop(e.p); this.audio.flashPop(e.p); }
        else if (e.g === 'smoke') this.audio.smokeHiss(e.p);
        else if (e.g === 'decoy') { this.audio.bounce(e.p); this.effects.burst(e.p, { x: 0, y: 1, z: 0 }, 0xffd080, 10, 2.5, 0.04, 0.35, 6, 1); }
        else if (e.g === 'snowball') { this.audio.snowPuff(e.p); this.effects.burst(e.p, { x: 0, y: 1, z: 0 }, 0xf2f6fa, 18, 2.5, 0.05, 0.6, 7, 2); }
        else if (e.g === 'bump') { this.audio.bumpLaunch(e.p); this.effects.burst(e.p, { x: 0, y: 1, z: 0 }, 0xffd23a, 14, 5, 0.035, 0.35, 4, 0.6); }
        else if (e.g === 'breach') {
          this.effects.explosion(e.p, false);
          this.audio.explosion(e.p, false);
          const amp = Math.max(0, 1 - d / 16) * 0.05;
          if (amp > 0) { this.shakeT = 0.5; this.shakeAmp = amp; }
        }
        else if (e.g === 'molotov') { this.audio.molotov(e.p); this.effects.burst(e.p, { x: 0, y: 1, z: 0 }, 0xff8a20, 20, 4, 0.06, 0.5, 4, 2); }
        break;
      }
      case 'flash': if (e.id === you) { this.hud.flash(e.dur); this.audio.flashRing(e.dur); } break;
      case 'bounce': this.audio.bounce(e.p); break;
      case 'decoy': this.audio.gunshot(WEAPONS[e.w], e.p); break;
      case 'reload': if (e.id === this.specId() && this.specVm) this.specVm.reloadT = WEAPONS[e.w].reloadTime;
        if (e.id !== you) { const p = this.posOf(e.id); this.audio.reload(0, p); setTimeout(() => this.audio.reload(1, p), 900); } break;
      case 'planted': this.hud.banner('A BOMBA FOI PLANTADA', 'bomb', 3); this.audio.jingle('planted'); this.beepT = 0; break;
      case 'defused': this.hud.banner('BOMBA DESARMADA', 'CT', 3); break;
      case 'plantStart': case 'defuseStart': this.audio.plantBeep(this.posOf(e.id)); break;
      case 'roundStart': {
        if (this.mode.coop) { const w = waveOf(e.round); this.hud.banner(`ONDA ${e.round}/${WAVES.length}<small>${w.name}</small>`, 'T', 3); }
        else if (this.mode.royale) this.hud.banner(`ÚLTIMO DE PÉ<small>Trégua de ${ROYALE_GRACE} s: pegue uma arma</small>`, '', 4);
        else if (this.mode.course) { const st = courseStage(e.round); this.hud.banner(`ETAPA ${e.round}/${COURSE.length}: ${WEAPONS[st.w].name.toUpperCase()}<small>${st.tip}</small>`, '', 5); }
        else this.hud.banner(this.mode.respawn ? this.mode.name.toUpperCase() : `ROUND ${e.round}`, '', 2.5);
        this.audio.jingle('start');
        const myTeam = this.snap?.team ?? 'T';
        this.input.yaw = this.conn.offline && this.me ? this.me.st.yaw : this.map.spawnYaw[myTeam]; this.input.pitch = 0;
        this.spectateId = 0; this.deathPos = null;
        if (e.round === 1) { this.hud.closeEnd(); this.lastBuys = []; }
        if (this.roundBuys.length) { this.lastBuys = this.roundBuys; this.roundBuys = []; }
        for (const m of this.models.values()) m.deadT = 0;
        this.visOffset.set(0, 0, 0);
        if (this.predicted) this.prevPred = clonePlayerState(this.predicted);
        break;
      }
      case 'live': this.hud.banner('VAI! VAI! VAI!', 'go', 1.4); break;
      case 'roundEnd': {
        const why: Record<string, string> = { elim: 'Time eliminado', bomb: 'A bomba explodiu', defuse: 'Bomba desarmada', time: 'Tempo esgotado', rescue: 'Refém resgatado' };
        if (this.mode.coop) this.hud.banner(e.win === 'CT' ? `ONDA CONTIDA<small>${e.reason === 'time' ? 'O time resistiu até o fim' : 'Todos os inimigos abatidos'}</small>` : 'O TIME CAIU', e.win, 4.5);
        else if (this.mode.course) this.hud.banner(e.win === 'CT' ? 'ETAPA CONCLUÍDA' : 'TEMPO ESGOTADO<small>Curso interrompido</small>', e.win, 3);
        else this.hud.banner(`${e.win === 'T' ? 'TERRORISTAS' : 'CONTRA-TERRORISTAS'} VENCEM<small>${why[e.reason]}</small>`, e.win, 4.5);
        this.audio.jingle(e.win === this.team ? 'win' : 'lose');
        break;
      }
      case 'matchEnd': {
        const me = this.snap?.players.find((p) => p.id === this.snap?.you);
        this.payout(e.win, e.stats?.find((x) => x.id === you), e.hist?.length ?? 1);
        if (this.mode.ffa) this.hud.banner(`FIM DE JOGO<small>${e.best === me?.n ? 'Você venceu!' : `Vencedor: ${e.best ?? '—'}`}</small>`, '', 8);
        else this.hud.banner(e.win === 'draw' ? `EMPATE${e.best ? `<small>Destaque: ${e.best}</small>` : ''}` : `FIM DE JOGO<small>${e.win === this.team ? 'Vitória!' : 'Derrota'}${this.mode.id === 'armsrace' && e.best ? ` · ${e.best} venceu com a faca` : ''}</small>`, e.win === 'draw' ? '' : e.win, 8);
        if (e.stats) {
          const stats = e.stats, hist = e.hist ?? [];
          const title = this.mode.ffa ? (e.best === me?.n ? 'Você venceu!' : `Vencedor: ${e.best ?? '—'}`)
            : this.mode.coop ? (e.win === 'CT' ? `Todas as ${WAVES.length} ondas contidas` : `O time caiu na onda ${hist.length}`)
            : this.mode.course ? (e.win === 'CT' ? 'Curso de armas completo' : `Curso parou na etapa ${hist.length}`)
            : e.win === 'draw' ? 'Empate' : `${e.win === 'T' ? 'Terroristas' : 'Contra-Terroristas'} vencem · ${this.snap?.round.sT ?? 0}–${this.snap?.round.sCT ?? 0}`;
          // espera o banner sumir antes de abrir a tabela
          window.setTimeout(() => { if (this.running) this.hud.endScreen(stats, hist, { you, ffa: this.mode.ffa, respawn: this.mode.respawn, title, cls: e.win === 'draw' || this.mode.ffa ? '' : e.win }); }, 2500);
        }
        break;
      }
      case 'dmgrep': this.hud.dmgReport(e.rows, this.team); break;
      case 'mvp': {
        const p = this.playerName(e.id);
        if (p) this.hud.bannerAppend(`<small class="mvp-line">★ MVP: ${p.n.replace(/[<>&]/g, '')} (${e.why})</small>`);
        // kit de música do MVP (depois da vinheta do round)
        const kit = musicById(this.snap?.players.find((q) => q.id === e.id)?.mu);
        if (kit) window.setTimeout(() => { if (this.running) this.audio.kitPhrase(kit, 'mvp'); }, 1300);
        break;
      }
      case 'course': {
        const best = Number(localStorage.getItem('ebrashot.course.best') ?? 0);
        const rec = e.done && (!best || e.t < best);
        if (rec) localStorage.setItem('ebrashot.course.best', String(e.t));
        this.hud.feedMsg(e.done ? `Curso completo em ${fmtTime(e.t)}${rec ? ' · NOVO RECORDE!' : ` · recorde ${fmtTime(best)}`}` : `Curso parou na etapa ${e.stage}/${COURSE.length}`);
        break;
      }
      case 'halftime': this.hud.banner('INTERVALO<small>Troca de lados</small>', '', 4); break;
      case 'buy': if (e.ok && this.mode.buy === 'econ') this.roundBuys.push(e.item);
        if (e.ok) this.audio.ui('buy'); else { this.audio.ui('deny'); this.hud.toast(e.reason ?? 'Compra negada'); } break;
      case 'pickup': if (e.id === you) this.audio.ui('pickup'); break;
      case 'money': if (e.id === you) this.hud.moneyDelta(e.amount, e.why); break;
      case 'join': if (!e.name.startsWith('BOT ')) this.hud.feedMsg(`${e.name} entrou (${e.team === 'T' ? 'TR' : 'CT'})`); break;
      case 'leave': if (!e.name.startsWith('BOT ')) this.hud.feedMsg(`${e.name} saiu`); break;
      case 'msg': this.hud.feedMsg(e.text); break;
      case 'chat': this.comms.chat(e.n, e.tm, e.text, e.team, e.dead, this.mode.ffa); this.audio.ui('chat'); break;
      case 'radio': {
        const p = this.playerName(e.id);
        this.comms.radio(p?.n ?? '?', p?.tm ?? 'T', e.i, e.loc);
        this.audio.ui('radio');
        break;
      }
      case 'mark': this.addMark(e.id, e.p, e.loc); break;
      case 'spray': this.addSpray(e.id, e.g, e.p, e.n, e.yaw); break;
      case 'hostage':
        if (e.a === 'drop') this.hud.toast('O refém caiu: quem carregava morreu');
        if (e.a === 'pick' && e.id === you) { this.hud.toast('Leve o refém até a base CT'); this.audio.ui('pickup'); }
        break;
      case 'door': { const d = this.map.doors[e.i]; if (d) this.audio.door(e.open, d.center); break; }
      case 'glass': {
        const g = this.map.glass[e.i];
        if (g) { this.audio.glassBreak(e.p); this.effects.shatter(g, e.p); this.world.off.add(g); }
        break;
      }
      case 'vote': {
        const by = this.playerName(e.by)?.n ?? '?', tgt = this.playerName(e.target)?.n ?? '';
        const what = e.kind === 'kick' ? `Expulsar <b>${tgt.replace(/[<>&]/g, '')}</b>` : e.kind === 'timeout' ? 'Pausa tática (30 s)' : 'Render-se';
        const mine = e.by === you || e.target === you;
        if (!mine && this.voteSeen !== `${e.kind}:${e.by}:${e.target}`) { this.voteSeen = `${e.kind}:${e.by}:${e.target}`; this.voteOpen = true; this.audio.ui('radio'); }
        const keys = this.voteOpen ? `<div class="vb-keys"><kbd>F1</kbd> Sim · <kbd>F2</kbd> Não</div>` : '';
        this.hud.voteBox(`<div class="vb-title">Votação: ${what}</div><small>aberta por ${by.replace(/[<>&]/g, '')}</small><div class="vb-count">Sim ${e.yes} · Não ${e.no} · precisa de ${e.need} de ${e.voters} · ${Math.ceil(e.left)} s</div>${keys}`, e.left);
        break;
      }
      case 'voteEnd': {
        this.voteOpen = false; this.voteSeen = '';
        this.hud.voteBox(null);
        this.hud.toast(e.pass ? 'Votação aprovada' : 'Votação recusada');
        break;
      }
      default: break;
    }
  }

  // ---------------------------------------------------------------- reféns
  private hostModels: CharacterModel[] = [];
  private updateHostages() {
    const hos = this.snap?.hos ?? [];
    while (this.hostModels.length < hos.length) {
      const m = buildCharacter('H');
      m.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
      m.root.rotation.order = 'YXZ';
      poseCharacter(m, 'aim');
      // mãos para cima (rendido)
      m.upper.rotation.x = 0.05;
      this.scene.add(m.root);
      this.hostModels.push(m);
    }
    this.hostModels.forEach((m, i) => {
      const h = hos[i];
      if (!h || h.r) { m.root.visible = false; return; }
      m.root.visible = true;
      if (h.c) {
        if (h.c === this.snap?.you) { m.root.visible = false; return; }
        // nas costas de quem carrega (posição renderizada do carregador)
        const cm = this.models.get(h.c);
        if (cm && cm.root.visible) {
          const yaw = cm.root.rotation.y;
          m.root.position.set(cm.root.position.x + Math.sin(yaw) * 0.35, cm.root.position.y + 0.35, cm.root.position.z + Math.cos(yaw) * 0.35);
          m.root.rotation.set(-1.25, yaw, 0);
          return;
        }
      }
      m.root.position.set(h.x, h.y, h.z);
      m.root.rotation.set(0, i * 2.1, 0);
    });
  }

  // ---------------------------------------------------------------- portas e vidros
  private dyn: ReturnType<typeof buildDynamicMeshes> | null = null;
  private updateDynamic(dt: number) {
    if (!this.dyn) return;
    this.map.doors.forEach((d, i) => {
      const pv = this.dyn!.doors[i];
      const target = this.world.off.has(d.box) ? 1 : 0;
      const cur = pv.userData.open as number;
      const nv = target > cur ? Math.min(target, cur + dt * 5) : Math.max(target, cur - dt * 5);
      if (nv !== cur) { pv.userData.open = nv; pv.rotation.y = -nv * Math.PI / 2; }
    });
    this.map.glass.forEach((g, i) => { this.dyn!.glass[i].visible = !this.world.off.has(g); });
  }

  // ---------------------------------------------------------------- Treino: prévia da granada
  private nadeLine: THREE.Line | null = null;
  private nadeEnd: THREE.Mesh | null = null;
  private static readonly NADE_PTS = 200;
  private updateNadePreview() {
    const st = this.predicted;
    const show = !!st && st.alive && this.mode.practice && WEAPONS[st.weapon]?.slot === 3;
    if (!show) { if (this.nadeLine) { this.nadeLine.visible = false; this.nadeEnd!.visible = false; } return; }
    if (!this.nadeLine) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(Game.NADE_PTS * 3), 3));
      this.nadeLine = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x7fe3ff, transparent: true, opacity: 0.85, depthTest: false }));
      this.nadeLine.frustumCulled = false; this.nadeLine.renderOrder = 10;
      this.nadeEnd = new THREE.Mesh(new THREE.RingGeometry(0.25, 0.36, 20), new THREE.MeshBasicMaterial({ color: 0x7fe3ff, side: THREE.DoubleSide, depthTest: false, transparent: true, opacity: 0.9 }));
      this.nadeEnd.rotation.x = -Math.PI / 2; this.nadeEnd.renderOrder = 10;
      this.scene.add(this.nadeLine, this.nadeEnd);
    }
    // mira atual (input) sobre o estado previsto; botão direito sozinho = lançamento curto
    const p = clonePlayerState(st!);
    p.yaw = this.input.yaw; p.pitch = this.input.pitch;
    const weak = this.input.down('alt') && !this.input.down('fire');
    const t = throwParams(p, weak ? 0.5 : 1);
    const g: GrenadeProj = { id: 0, g: st!.weapon as GrenadeId, owner: 0, team: 'T', pos: t.origin, vel: t.vel, age: 0, floorHit: false };
    const arr = (this.nadeLine.geometry.getAttribute('position') as THREE.BufferAttribute);
    let n = 0;
    const put = () => { arr.setXYZ(n++, g.pos.x, g.pos.y, g.pos.z); };
    put();
    for (let i = 0; i < Game.NADE_PTS * 2 && n < Game.NADE_PTS; i++) {
      const det = stepGrenade(g, this.world, DT, () => {});
      if (i % 2 === 1 || det) put();
      if (det) break;
    }
    arr.needsUpdate = true;
    this.nadeLine.geometry.setDrawRange(0, n);
    this.nadeLine.geometry.computeBoundingSphere();
    this.nadeLine.visible = true;
    this.nadeEnd!.position.set(g.pos.x, g.pos.y + 0.03, g.pos.z);
    this.nadeEnd!.visible = true;
  }

  // ---------------------------------------------------------------- demos e espectador
  private rec: DemoRecorder | null = null;
  private freeCam = false;
  private freeCamInit = false;
  private freeCamPos = new THREE.Vector3();
  private demoReset = false;
  private onSpecKey = (e: KeyboardEvent) => {
    const d = this.conn.demo;
    if (!d) return;
    if (e.code === 'KeyP') d.paused = !d.paused;
    else if (e.code === 'BracketRight') d.speed = Math.min(8, d.speed * 2);
    else if (e.code === 'BracketLeft') d.speed = Math.max(0.25, d.speed / 2);
    else if (e.code === 'KeyR') { d.restart(); this.buf = []; this.demoReset = true; }
  };

  /** votação aberta que ainda espera o seu voto */
  private voteOpen = false;
  private voteSeen = '';

  // ---------------------------------------------------------------- compra rápida
  /** compras deste round e do round anterior (recompra) */
  private roundBuys: BuyItemId[] = [];
  private lastBuys: BuyItemId[] = [];

  /** Manda as compras que cabem no dinheiro, na ordem (sem enxurrada de "dinheiro insuficiente"). */
  private buyList(items: BuyItemId[]) {
    const me = this.me, st = this.predicted, team = this.team;
    if (!me || !st || !team || !me.canBuy || this.mode.buy !== 'econ') {
      if (me && !me.canBuy) { this.hud.toast('Fora da zona ou do tempo de compra'); this.audio.ui('deny'); }
      return;
    }
    let money = me.money, armor = me.armor, helmet = me.helmet, kit = me.kit;
    const prim = st.inv.primary?.id, sec = st.inv.secondary?.id;
    const nades = { ...st.inv.nades };
    let sent = 0;
    for (const it of items) {
      if (it === 'vest' && armor >= 100) continue;
      if (it === 'vesthelm' && armor >= 100 && helmet) continue;
      if (it === 'kit' && (kit || team !== 'CT')) continue;
      if (it in WEAPONS) {
        const d = WEAPONS[it as WeaponId];
        if (d.team && d.team !== team) continue;
        if (it === prim || it === sec) continue;
        if (d.slot === 3) { const g = it as GrenadeId; if (nades[g] >= MAX_GRENADES[g] || (isClassicNade(g) && CLASSIC_GRENADES.reduce((s, x) => s + nades[x], 0) >= MAX_GRENADES_TOTAL)) continue; nades[g]++; }
      }
      const price = priceFor(it, team, armor, helmet);
      if (price > money) continue;
      money -= price;
      if (it === 'vest') armor = 100;
      if (it === 'vesthelm') { armor = 100; helmet = true; }
      if (it === 'kit') kit = true;
      this.conn.buy(it);
      sent++;
    }
    if (!sent) { this.hud.toast('Nada para comprar com esse dinheiro'); this.audio.ui('deny'); }
  }

  /** F4: repete as compras do round anterior. */
  private reBuy() {
    if (!this.lastBuys.length) { this.hud.toast('Nenhuma compra no round anterior'); return; }
    this.buyList(this.lastBuys);
  }

  /** F3: compra automática — fuzil, colete, kit e granadas, conforme o dinheiro. */
  private autoBuy() {
    const t = this.team;
    if (!t) return;
    const money = this.me?.money ?? 0;
    const rifle: BuyItemId[] = t === 'T' ? ['ak47', 'galil'] : ['m4a1s', 'm4a1', 'famas'];
    const smg: BuyItemId[] = t === 'T' ? ['mac10'] : ['mp9'];
    const list: BuyItemId[] = [];
    if (!this.predicted?.inv.primary) {
      // escolhe a melhor arma que ainda deixa dinheiro para o colete
      const pick = [...rifle, ...smg].find((w) => priceFor(w, t, 0, false) + 650 <= money) ?? [...rifle, ...smg].find((w) => priceFor(w, t, 0, false) <= money);
      if (pick) list.push(pick);
    }
    list.push('vesthelm', 'vest');
    if (t === 'CT') list.push('kit');
    list.push('flash', 'smoke', 'he', 'molotov', 'flash');
    this.buyList(list);
  }

  // ---------------------------------------------------------------- comunicação
  private comms!: Comms;
  private marks: { id: number; obj: THREE.Sprite; until: number; pos: V3; color: string }[] = [];
  private calloutT = 0;
  private lastMarkAt = 0;

  /** Marca o ponto para onde a mira aponta (botão do meio). */
  private sendMark() {
    const st = this.predicted;
    if (!st?.alive || performance.now() - this.lastMarkAt < 400) return;
    this.lastMarkAt = performance.now();
    const o = { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z };
    const d = dirFromAngles(this.camera.rotation.y, this.camera.rotation.x);
    const hit = this.world.raycast(o, d, 120);
    const t = hit ? Math.max(0, hit.t - 0.15) : 40;
    this.conn.mark({ x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t });
  }

  private addMark(id: number, p: V3, loc: string) {
    const pn = this.playerName(id);
    const color = pn?.tm === 'CT' ? '#6fb0ff' : '#ffc94a';
    // uma marcação por jogador: a nova substitui a antiga
    for (const m of this.marks.filter((x) => x.id === id)) this.scene.remove(m.obj);
    this.marks = this.marks.filter((x) => x.id !== id);
    const obj = makeTextSprite('◆', color);
    (obj.material as THREE.SpriteMaterial).depthTest = false;
    obj.renderOrder = 10;
    obj.position.set(p.x, p.y + 0.4, p.z);
    this.scene.add(obj);
    this.marks.push({ id, obj, until: performance.now() + 6000, pos: p, color });
    this.audio.ui('ping');
    if (id !== this.snap?.you) this.comms.system(`${(pn?.n ?? '?').replace(/[<>&]/g, '')} marcou ${loc.replace(/[<>&]/g, '')}`);
  }

  private updateMarks() {
    const now = performance.now();
    const cam = this.camera.position;
    for (const m of this.marks) {
      // tamanho constante na tela, independente da distância
      const d = cam.distanceTo(m.obj.position);
      m.obj.scale.set(0.048 * d, 0.012 * d, 1);
      const left = m.until - now;
      (m.obj.material as THREE.SpriteMaterial).opacity = left < 800 ? left / 800 : 1;
    }
    for (const m of this.marks.filter((x) => x.until <= now)) this.scene.remove(m.obj);
    this.marks = this.marks.filter((x) => x.until > now);
    this.hud.radarMarks = this.marks.map((m) => ({ ...m.pos, color: m.color }));
    // reféns no radar (branco; somem quando resgatados)
    for (const h of this.snap?.hos ?? []) if (!h.r) this.hud.radarMarks.push({ x: h.x, y: h.y, z: h.z, color: '#f4f1e8' });
  }

  /** Aliado? (no mata-mata ninguém é aliado) */
  private isFriend(p: PlayerNet) { return !!this.conn.spectator || (!this.mode.ffa && p.tm === this.team); }

  // ---------------------------------------------------------------- HUD
  private updateHud(dt: number) {
    const st = this.predicted;
    const me = this.me;
    const snap = this.snap;
    const look = this.input.consumeLook();
    const alive = !!st?.alive;
    if (st) {
      if (st.weapon !== this.lastWeapon) {
        if (this.lastWeapon && alive) this.audio.deploy(st.weapon);
        this.lastWeapon = st.weapon;
      }
      // batimento cardíaco com vida baixa
      const hp = me?.hp ?? 100;
      if (alive && hp > 0 && hp <= 25) {
        this.heartT -= dt;
        if (this.heartT <= 0) { this.audio.heartbeat(); this.heartT = hp <= 10 ? 0.62 : 0.85; }
      } else this.heartT = 0;
      this.input.updateWeaponBar(st);
    }
    if (st && alive) {
      this.specVm = null;
      this.vm.team = this.team ?? 'T';
      this.vm.update(dt, st, look, { plantP: me?.plantP ?? 0, crouch: st.duck, aspect: this.camera.aspect, visible: true });
      this.vmVisible = st.scope === 0;
    } else {
      this.vmVisible = this.updateSpectatorVm(dt);
    }
    const def = st ? WEAPONS[st.weapon] : null;
    const slot = st ? slotState(st) : null;
    let hint = '';
    if (alive && st && snap && me) {
      const site = this.mode.sites.some((k) => inRect(this.map.sites[k], st.pos.x, st.pos.z));
      if (st.inv.c4 && site && snap.round.phase === 'live') hint = this.mobile ? 'Segure USAR para plantar a C4' : 'Segure E (ou clique com a C4) para plantar';
      else if (st.inv.c4 && snap.round.phase === 'live') hint = this.mode.sites.length === 1 ? 'Leve a C4 até o Bombsite A' : 'Leve a C4 até o Bombsite A ou B';
      if (this.mode.id === 'armsrace') {
        const lvl = me.lvl ?? 0;
        const next = ARMS_RACE[lvl + 1];
        hint = `Arma ${lvl + 1}/${ARMS_RACE.length} · ${me.lk ?? 0}/2 abates${next ? ` · próxima: ${next === 'knife' ? 'Faca dourada' : WEAPONS[next].name}` : ' · mate com a faca para vencer!'}`;
      }
      if (this.mode.demolition && snap.round.phase !== 'live') {
        const lvl = me.lvl ?? 0;
        hint = `Demolição: arma ${lvl + 1}/${DEMOLITION.length}. Um abate no round desce um degrau no próximo`;
      }
      if (this.mode.dm) {
        hint = me.bonus ? `Arma bônus: ${WEAPONS[me.bonus].name} (+50% pontos)` : '';
        if (me.buyNow && !this.hud.buyOpen) hint = this.mobile ? 'Toque em $ para escolher suas armas' : 'B: escolher armas (trocam na hora até o 1º tiro)';
      }
      if (snap.bomb.st === 'planted' && this.team === 'CT' && Math.hypot(snap.bomb.x - st.pos.x, snap.bomb.z - st.pos.z) < 2.2) hint = this.mobile ? 'Segure USAR para desarmar' : 'Segure E para desarmar';
      if (this.mode.hostage && snap.round.phase === 'live') {
        if (st.carry) hint = 'Leve o refém até a base CT (você está mais lento)';
        else if (this.team === 'CT' && snap.hos.some((h) => !h.r && !h.c && Math.hypot(h.x - st.pos.x, h.z - st.pos.z) < 1.8)) hint = this.mobile ? 'Segure USAR para pegar o refém' : 'Segure E para pegar o refém';
        else if (this.team === 'T' && snap.hos.some((h) => h.c)) hint = 'Um CT está levando um refém! Intercepte';
      }
      if (!hint && !this.mobile && this.map.doors.length) {
        const e = { x: st.pos.x, y: st.pos.y + eyeHeight(st.duck), z: st.pos.z }, dir = dirFromAngles(this.input.yaw, this.input.pitch);
        for (const d of this.map.doors) {
          const h = rayBox(e, dir, d.box);
          if (h && h.tIn >= 0 && h.tIn < 2.3) { hint = this.world.off.has(d.box) ? 'E: fechar a porta' : 'E: abrir a porta'; break; }
        }
      }
      if (!hint && st.weapon === 'breach') {
        const n = st.inv.nades.breach, c = st.charges ?? 0;
        hint = (n > 0 ? `Clique: grudar carga (${n} na mão)` : '') + (c > 0 ? `${n > 0 ? ' · ' : ''}Botão direito: detonar ${c} carga${c > 1 ? 's' : ''}` : '');
      } else if (!hint && st.weapon === 'health') hint = me.hp >= 100 ? 'Vida cheia' : 'Clique: aplicar a injeção (+50 de vida)';
      else if (!hint && st.weapon === 'shield') hint = 'Escudo: bloqueia tiros de frente (as pernas ficam expostas). Clique: golpe que empurra';
      else if (!hint && st.weapon === 'bump') hint = 'Mina de impulso: gruda onde cair e lança quem encostar (você também)';
      else if (!hint && st.weapon === 'tag') hint = 'Granada de rastreio: revela inimigos por perto através das paredes';
      if (me.canBuy && !this.hud.buyOpen && snap.round.phase === 'freeze') {
        hint = this.mode.retake ? (this.mobile ? 'Toque em $ para escolher sua carta' : 'Pressione B para escolher sua carta')
          : this.mobile ? 'Toque em $ para comprar' : 'Pressione B para comprar';
      }
    }
    let spectating = '';
    if (!alive && snap) {
      const sp = this.spectateId ? snap.players.find((p) => p.id === this.spectateId) : null;
      spectating = me && me.respawnIn >= 0 ? `Renascendo em ${Math.ceil(me.respawnIn)}s`
        : sp && sp.a ? `Assistindo: ${sp.n} · ${this.mobile ? 'toque em atirar' : 'clique'} para trocar` : 'Aguardando o próximo round';
      if (this.conn.spectator) {
        spectating = this.freeCam || !(sp && sp.a)
          ? 'CÂMERA LIVRE · WASD voa · Espaço/Ctrl sobe/desce · clique: seguir um jogador'
          : `Seguindo: ${sp.n} · clique: próximo · botão direito: câmera livre`;
        const d = this.conn.demo;
        const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
        if (d) spectating = `DEMO ${d.paused ? '❚❚' : '▶'} ${d.speed}x · ${mmss(d.time())} / ${mmss(d.duration())} · P pausa · [ ] velocidade · R reinicia — ${spectating}`;
        else if ((this.conn as { spectateDelay?: number }).spectateDelay) spectating = `AO VIVO (atraso de ${(this.conn as { spectateDelay?: number }).spectateDelay} s) — ${spectating}`;
      }
    }
    // mira: converte ângulos em pixels de tela usando o FOV atual
    const focal = (window.innerHeight / 2) / Math.tan((this.camera.fov * DEG) / 2);
    let spreadPx = 0, recoilX = 0, recoilY = 0, weaponGapPx = 0;
    if (st && def) {
      spreadPx = Math.tan(computeInaccuracy(st)) * focal;
      weaponGapPx = Math.tan(def.spread.stand) * focal;
      const [pp, py] = patternAt(def, st.recoilIdx);
      recoilX = Math.tan(py * DEG - this.punchY) * focal;
      recoilY = -Math.tan(pp * DEG - this.punchP) * focal;
    }
    const specActive = !alive && !!snap && !!this.spectateId && snap.players.some((p) => p.id === this.spectateId && p.a);
    this.frames++; this.fpsT += dt;
    if (this.fpsT >= 0.5) { this.fps = Math.round(this.frames / this.fpsT); this.frames = 0; this.fpsT = 0; }
    const specP = specActive ? snap!.players.find((p) => p.id === this.spectateId) : undefined;
    this.hud.update(dt, {
      hp: specP ? specP.hp : me?.hp ?? 0, armor: specP ? specP.ar : me?.armor ?? 0, helmet: specP ? specP.hm : !!me?.helmet,
      money: me?.money ?? 0, kit: specP ? specP.kit : !!me?.kit, c4: specP ? specP.c4 : !!st?.inv.c4,
      weaponName: specP ? WEAPONS[specP.w].name : def ? def.name + (slot?.alt ? (def.altMode === 'burst' ? ' · rajada' : ' · sem silenciador') : '') : '', mag: slot?.mag ?? 0, res: slot?.res ?? 0, showAmmo: !specP && !!slot && !!def && def.mag > 0,
      panels: alive || !!specP,
      inacc: st ? computeInaccuracy(st) : 0, scoped: alive && !!st && st.scope > 0, alive,
      plantP: me?.plantP ?? 0, defuseP: me?.defuseP ?? 0, hostP: me?.hostP ?? 0, canBuy: !!me?.canBuy, hint, spectating,
      fps: this.settings.showFps ? this.fps : 0, ping: Math.round(this.conn.rtt),
      spreadPx, recoilX, recoilY, weaponGapPx, specActive,
    }, snap);
    if (this.hud.buyOpen) this.hud.buySpecial = this.buySpecial();
    if (this.hud.buyOpen && me && snap && this.team) this.hud.renderBuy(this.team, me.money, me.armor, me.helmet, snap.round.buyLeft, this.mode.buy === 'free');
    if (this.hud.buyOpen && me && !me.canBuy) { this.hud.closeBuy(); this.relock(); }
    this.updateMarks();
    this.updateNadePreview();
    this.updateDynamic(dt);
    this.updateHostages();
    this.calloutT -= dt;
    if (this.calloutT <= 0) {
      this.calloutT = 0.25;
      const sp = alive && st ? st.pos : this.spectateTarget()?.pos;
      this.hud.setCallout(sp ? calloutAt(this.map, sp) : '');
    }
    if (snap && st) {
      const plist = snap.players.map((p) => { const r = this.interp(p.id); return { p, pos: r?.pos ?? { x: p.x, y: p.y, z: p.z }, yaw: r?.yaw ?? p.yw }; });
      const cpos = alive ? st.pos : { x: this.camera.position.x, y: 0, z: this.camera.position.z };
      this.hud.drawRadar(cpos, alive ? this.input.yaw : this.camera.rotation.y, this.mode.ffa ? null : this.team, plist, snap.bomb, snap.you, snap.zone);
      if (this.mode.royale) this.updateZone(snap, cpos, alive);
    }
    const showClick = !this.mobile && !document.pointerLockElement && !this.hud.buyOpen && !this.pauseEl;
    this.clickEl.classList.toggle('on', showClick);
  }

  private onEscape() {
    if (this.comms.radioOpen) { this.comms.closeRadio(); return; }
    if (this.hud.buyOpen) { this.hud.closeBuy(); this.relock(); }
    else if (this.pauseEl) { if (this.pauseEl.style.display !== 'none' && performance.now() - this.pauseAt > 300) this.closePause(); }
    else this.openPause();
  }

  /** Carteira de skins (pontos ganhos por partida). */
  private wallet!: SkinWallet;
  private matchesEnded = 0;
  private readonly sessionKey = Math.random().toString(36).slice(2, 8);

  private specs: ReturnType<typeof walletSpecs> | null = null;
  /** Luvas e kit de música do inventário no viewmodel e no som. */
  private applyCosmetics() {
    this.specs = walletSpecs(this.wallet);
    this.vm.gloves = this.specs.gloves;
    this.audio.kit = musicById(this.specs.music) ?? null;
  }
  private sendPrefs() {
    const s = this.specs ?? walletSpecs(this.wallet);
    this.conn.setPrefs({ dmRandom: this.settings.dmRandom, skins: { ...s.skins }, knife: s.knife, gloves: s.gloves, music: s.music, graffiti: s.graffiti });
  }

  /** Grafites na parede: um por jogador (o novo substitui o antigo). */
  private sprays = new Map<number, THREE.Mesh>();
  private addSpray(id: number, g: string, p: { x: number; y: number; z: number }, n: { x: number; y: number; z: number }, yaw: number) {
    const m = makeSpray(g);
    if (!m) return;
    const old = this.sprays.get(id);
    if (old) { old.removeFromParent(); (old.material as THREE.Material).dispose(); }
    m.position.set(p.x + n.x * 0.012, p.y + n.y * 0.012, p.z + n.z * 0.012);
    const nv = new THREE.Vector3(n.x, n.y, n.z);
    m.lookAt(m.position.clone().add(nv));
    // no chão/teto, a parte de cima do desenho aponta para longe de quem pichou
    if (Math.abs(n.y) > 0.7) m.rotateZ(-yaw + Math.PI);
    m.name = 'spray';
    this.scene.add(m);
    this.sprays.set(id, m);
    this.audio.snowPuff(p);
  }

  private festive: Festive | null = null;
  private frameDt = 0;
  private zoneWall: THREE.Mesh | null = null;
  private beamGeo: THREE.CylinderGeometry | null = null;
  private zoneNext: THREE.Mesh | null = null;
  /** Último de Pé: parede translúcida da zona, anel do próximo círculo e faixa de informação. */
  private updateZone(snap: Snapshot, me: { x: number; z: number }, alive: boolean) {
    const z = snap.zone;
    if (!z) { this.hud.zoneInfo('', false); if (this.zoneWall) this.zoneWall.visible = false; return; }
    if (!this.zoneWall) {
      const g = new THREE.CylinderGeometry(1, 1, 40, 96, 1, true);
      const mat = new THREE.MeshBasicMaterial({ color: 0x3d7dff, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false });
      this.zoneWall = new THREE.Mesh(g, mat); this.zoneWall.renderOrder = 5; this.scene.add(this.zoneWall);
      const rg = new THREE.RingGeometry(0.985, 1, 128); rg.rotateX(-Math.PI / 2);
      this.zoneNext = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
      this.scene.add(this.zoneNext);
    }
    this.zoneWall.visible = true;
    this.zoneWall.position.set(z.x, 12, z.z); this.zoneWall.scale.set(Math.max(0.3, z.r), 1, Math.max(0.3, z.r));
    const nx = this.zoneNext!;
    nx.visible = z.tr < z.r - 0.5; nx.position.set(z.tx, (this.predicted?.pos.y ?? 0) + 0.06, z.tz); nx.scale.setScalar(Math.max(0.3, z.tr));
    const vivos = snap.players.filter((p) => p.a).length;
    const out = alive && Math.hypot(me.x - z.x, me.z - z.z) > z.r;
    const sec = Math.ceil(z.left);
    const state = z.st >= 5 ? 'Zona final' : z.sh ? `Zona fechando · ${sec} s` : `Zona fecha em ${sec} s`;
    const grace = snap.round.phase === 'live' && (this.mode.roundTime - snap.round.left) < ROYALE_GRACE ? ` · trégua ${Math.ceil(ROYALE_GRACE - (this.mode.roundTime - snap.round.left))} s` : '';
    this.hud.zoneInfo(`<b>${vivos}</b> vivos · ${state}${grace}${out ? `<br><span>FORA DA ZONA · −${z.dps}/s</span>` : ''}`, out);
  }

  /** Paga os pontos de skin ao fim da partida. */
  private payout(win: string, stat?: MatchStat, rounds = 1) {
    const kills = stat?.kw;
    // online com conta o servidor paga (e avisa por onAccount); treino não paga
    if (this.mode.practice || this.mode.course || (!this.conn.offline && account())) return;
    const snap = this.snap;
    const me = snap?.players.find((p) => p.id === snap.you);
    if (!snap || !me) return;
    let podium = 0;
    if (this.mode.ffa || this.mode.id === 'armsrace') {
      const rank = snap.players.slice().sort((a, b) => b.pts - a.pts || b.k - a.k || a.d - b.d).findIndex((p) => p.id === me.id);
      podium = me.k > 0 || this.mode.royale ? rank + 1 : 0; // sem abates não há pódio (evita ganhar parado); no Último de Pé vale a colocação
    }
    const won = (this.mode.respawn || this.mode.royale) && (this.mode.ffa || this.mode.id === 'armsrace') ? podium === 1 : win === this.team;
    const pts = matchPoints({ won, draw: win === 'draw', kills: me.k, assists: me.as, offline: this.conn.offline, podium: this.mode.ffa ? podium : 0 });
    if (account()) {
      // contra bots com conta: credita na conta (o servidor limita por dia, já que não tem como conferir)
      const info = stat ? { mode: this.mode.id, won, draw: win === 'draw', stat, rounds } : undefined;
      claimOffline(pts, kills, info).then((r) => { this.hud.feedMsg(r.got ? `+${r.got} pontos na conta` : 'Limite diário de pontos contra bots atingido'); for (const l of r.prog ?? []) this.hud.feedMsg(l); })
        .catch((err: Error) => this.hud.feedMsg(`Pontos não creditados: ${err.message}`));
      return;
    }
    if (payMatch(this.wallet, `${this.sessionKey}:${this.matchesEnded++}`, pts, kills)) {
      this.hud.feedMsg(`+${pts} pontos de skin (total ${this.wallet.points})`);
      if (stat) for (const l of applyLocalMatch({ mode: this.mode.id, won, draw: win === 'draw', stat, rounds, offline: this.conn.offline }, this.wallet)) this.hud.feedMsg(l);
    }
  }

  /** Roda de compra: cartas na Retomada, botão de armas aleatórias no Mata-mata. */
  private buySpecial(): Hud['buySpecial'] {
    const me = this.me;
    if (!me) return null;
    if (this.mode.retake) return { kind: 'cards', cards: me.cards ?? [], card: me.card ?? 0 };
    if (this.mode.buy === 'free') return { kind: 'dm', rnd: !!me.dmRnd, now: !!me.buyNow };
    return null;
  }

  private toggleBuy() {
    if (this.pauseEl) return;
    if (this.hud.buyOpen) { this.hud.closeBuy(); this.relock(); return; }
    const me = this.me;
    if (!me || !this.team || !this.snap) return;
    if (!me.canBuy) { this.hud.toast(this.mode.retake ? 'A carta só pode ser trocada no congelamento' : 'Fora da zona ou do tempo de compra'); this.audio.ui('deny'); return; }
    this.hud.buySpecial = this.buySpecial();
    this.hud.openBuy(this.team, me.money, me.armor, me.helmet, this.snap.round.buyLeft, this.mode.buy === 'free');
    if (document.pointerLockElement) document.exitPointerLock();
  }

  // ---------------------------------------------------------------- pausa
  private openPause() {
    if (this.pauseEl || !this.running) return;
    this.pauseAt = performance.now();
    this.hud.closeBuy();
    const el = document.createElement('div');
    el.className = 'menu-overlay pause';
    const sc = this.snap?.round;
    const squadBlock = !this.conn.offline && this.conn.roomCode
      ? `<div class="pp-squad">
          <div class="pp-sq-info"><small>Código do Squad</small><b>${this.conn.roomCode}</b></div>
          <div class="pp-sq-btns">
            <button type="button" class="ghost" data-a="copy-code">Copiar código</button>
            <button type="button" class="ghost" data-a="copy-link">Copiar link</button>
          </div>
        </div>`
      : '';
    el.innerHTML = `<div class="pause-rail">
        <div class="pr-logo">E<span>S</span></div>
        <button class="pr-ico on" data-a="resume" title="Continuar">▶</button>
        <button class="pr-ico" data-a="settings" title="Configurações">⚙</button>
        <button class="pr-ico pr-exit" data-a="exit" title="Desconectar">⏻</button>
      </div>
      <div class="pause-panel">
        <div class="pp-head">${this.conn.offline ? 'Partida offline · vs Bots' : `Online · ping ${Math.round(this.conn.rtt)} ms`}</div>
        <div class="pp-score"><span class="T">TR ${sc?.sT ?? 0}</span><i>${sc ? `Round ${sc.round}/${sc.maxRounds}` : ''}</i><span class="CT">${sc?.sCT ?? 0} CT</span></div>
        ${squadBlock}
        <button class="pp-btn primary" data-a="resume">Continuar partida</button>
        <div class="pp-sep">Escolher time</div>
        <div class="pp-teams">
          <button class="pp-team T ${this.team === 'T' ? 'cur' : ''}" data-a="T"><b>Terroristas</b><small>${this.team === 'T' ? 'Seu time' : 'Entrar'}</small></button>
          <button class="pp-team CT ${this.team === 'CT' ? 'cur' : ''}" data-a="CT"><b>Contra-Terroristas</b><small>${this.team === 'CT' ? 'Seu time' : 'Entrar'}</small></button>
        </div>
        ${this.mode.ffa ? '' : `<div class="pp-sep">Votações do time</div>
        <div class="pp-votes">
          ${this.mode.respawn ? '' : '<button class="pp-btn ghost" data-a="v-timeout">Pausa tática (30 s)</button><button class="pp-btn ghost" data-a="v-surrender">Render-se</button>'}
          ${(this.snap?.players ?? []).filter((p) => !p.bot && p.id !== this.snap?.you && p.tm === this.team).map((p) => `<button class="pp-btn ghost" data-a="v-kick" data-id="${p.id}">Expulsar ${p.n.replace(/[<>&"]/g, '')}</button>`).join('')}
        </div>`}
        ${this.rec && this.rec.frames.length > 20 ? `<button class="pp-btn ghost" data-a="demo">Baixar demo desta partida (${Math.max(1, Math.round(this.rec.duration / 60))} min)</button>` : ''}
        <button class="pp-btn" data-a="settings">Configurações</button>
        <button class="pp-btn danger" data-a="exit">Desconectar</button>
      </div>`;
    document.getElementById('hud')!.appendChild(el);
    this.pauseEl = el;
    el.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
      b.onclick = () => {
        const a = b.dataset.a;
        if (a === 'resume') this.closePause();
        if (a === 'demo') { void this.rec?.download().then((ok) => this.hud.toast(ok ? 'Demo baixada (.ebdemo): abra em Jogar → Assistir demo' : 'Nada gravado ainda')); }
        if (a === 'v-timeout') { this.conn.callVote('timeout'); this.closePause(); }
        if (a === 'v-surrender') { this.conn.callVote('surrender'); this.closePause(); }
        if (a === 'v-kick') { this.conn.callVote('kick', Number(b.dataset.id)); this.closePause(); }
        if ((a === 'T' || a === 'CT') && a !== this.team) { this.conn.setTeam(a); this.closePause(); }
        if (a === 'copy-code' && this.conn.roomCode) {
          void navigator.clipboard?.writeText(this.conn.roomCode).then(() => { const prev = b.textContent; b.textContent = 'Copiado!'; setTimeout(() => { b.textContent = prev; }, 1400); });
        }
        if (a === 'copy-link' && this.conn.roomCode) {
          void navigator.clipboard?.writeText(squadInviteUrl(this.conn.roomCode)).then(() => { const prev = b.textContent; b.textContent = 'Link copiado!'; setTimeout(() => { b.textContent = prev; }, 1400); });
        }
        if (a === 'settings') { el.style.display = 'none'; this.opts.onOpenSettings(() => { el.style.display = ''; this.audio.setVolume(this.settings.volume); this.hud.setCrosshair(); }); }
        if (a === 'exit') this.exit();
      };
    });
  }

  private closePause() {
    this.pauseEl?.remove();
    this.pauseEl = null;
    this.relock();
  }

  // ---------------------------------------------------------------- render
  private render() {
    if (this.ctxLost) return;
    this.festive?.update(this.frameDt);
    this.world3d.update();
    this.perf.gpuBegin();
    this.world3d.draw(this.vmVisible ? this.vm : null);
    this.perf.gpuEnd();
  }

  // perda de contexto da GPU (driver reiniciou, aba em segundo plano no celular, muitas abas com WebGL):
  // a partida segue rodando; o desenho pausa e volta quando o navegador devolve o contexto
  private onCtxLost = (e: Event) => {
    e.preventDefault(); // sem isto o navegador não tenta restaurar
    this.ctxLost = true;
    this.ctxWasLost = true;
    this.hud.toast('Gráficos reiniciando (a GPU perdeu o contexto)...');
  };

  private onCtxRestored = () => {
    // o three recria buffers, texturas e shaders sozinho; o que foi desenhado na GPU (reflexo do céu) precisa ser refeito
    this.world3d.restore();
    this.perf.abandon();
    this.perf = new PerfMonitor(this.renderer);
    this.applyGraphics();
    this.compileAll();
    this.ctxLost = false;
    this.hud.toast('Gráficos restaurados');
  };

  /** Cortes da qualidade dinâmica nesta partida (por cima das opções do jogador). */
  private qDown: Partial<GfxCore> = {};
  /** Próximo efeito a desligar quando o quadro passa do alvo: do mais caro e menos visível ao mais visível. */
  private nextDegrade(): [Partial<GfxCore>, string] | null {
    const g = { ...this.settings, ...this.qDown } as Settings;
    const ladder: [Partial<GfxCore>, string][] = [
      [{ gSSAO: false }, 'a oclusão em tela'],
      [{ gReflect: false }, 'o reflexo da água'],
      [{ gShadows: 'off' }, 'a sombra em tempo real'],
      [{ gAtmos: false }, 'o céu atmosférico'],
      [{ gDetail: 'off' }, 'o detalhe das superfícies'],
      [{ gPostAA: 'off', gVolSmoke: false }, 'o antialiasing em tela e a fumaça volumétrica'],
      [{ gViewDist: 'low', gDynLights: false }, 'a distância de visão longa e as luzes dinâmicas'],
    ];
    return ladder.find(([patch]) => Object.entries(patch).some(([k, v]) => (g as unknown as Record<string, unknown>)[k] !== v)) ?? null;
  }

  private adaptQuality(dtRaw: number) {
    const ms = dtRaw * 1000;
    this.perf.end();
    this.recalibrate(ms);
    if (!this.settings.gDynRes) return;
    // com limite de FPS o alvo é o próprio limite (senão 30 FPS travados derrubariam a resolução)
    const cap = this.settings.gFpsCap;
    this.dyn2.targetMs = Math.max(this.mobile ? 1000 / 30 : 1000 / 60, cap > 0 ? 1000 / cap : 0);
    const floor = Math.min(this.mobile ? 0.6 : 0.7, this.dprMax);
    const next = this.nextDegrade();
    const nd = this.dyn2.update(ms, this.perf.gpuMs, this.dpr, this.dprMax, floor, !!next);
    if (nd === 'degrade' && next) {
      // efeito caro primeiro, resolução por último: a imagem fica nítida e o quadro volta para o alvo
      Object.assign(this.qDown, next[0]);
      this.applyGraphics();
      this.hud.toast(`FPS baixo: desliguei ${next[1]} (Configurações → Vídeo)`);
    } else if (typeof nd === 'number' && Math.abs(nd - this.dpr) > 0.01) { this.dpr = nd; this.renderer.setPixelRatio(nd); this.resize(); }
  }

  /**
   * Predefinição detectada automaticamente: depois de ~40 s de partida, se mais de 25% dos quadros
   * passaram 1,5x do alvo, desce um degrau para a próxima partida (sem recompilar nada agora).
   */
  private recalibrate(ms: number) {
    const c = this.calib, g = this.settings;
    if (c.done || !g.gAuto || g.gPreset === 'custom' || !(ms > 0 && ms < 250)) return;
    c.t += ms / 1000;
    if (c.t < 8) return; // aquecimento: compilação de shaders, sombra inicial
    c.n++;
    if (ms > this.dyn2.targetMs * 1.5) c.slow++;
    if (c.t < 48) return;
    c.done = true;
    const order = ['low', 'medium', 'high', 'ultra'] as const;
    const i = order.indexOf(g.gPreset as typeof order[number]);
    if (c.slow / Math.max(1, c.n) > 0.25 && i > 0) {
      applyGfxPreset(g, order[i - 1]);
      this.hud.toast(`Desempenho baixo detectado: gráficos em "${({ low: 'Baixa', medium: 'Média', high: 'Alta', ultra: 'Muito alta' })[order[i - 1]]}" a partir da próxima partida`);
    }
    if (Object.keys(this.qDown).length && g.gAuto) {
      // detecção automática: guarda os cortes que a qualidade dinâmica precisou fazer (a próxima partida já começa leve)
      Object.assign(g, this.qDown);
      g.gPreset = 'custom';
    }
    g.gAuto = false; // calibrado: não mexe mais
    saveSettings(g);
  }

  /** Pré-compila os shaders da cena, inclusive variantes que só aparecem em jogo (fumaça com a câmera dentro). */
  private compileAll() {
    const undo = this.effects.warm();
    this.world3d.compile();
    undo();
    this.world3d.compileOverlay(this.vm.scene, this.vm.camera);
  }

  exit(reason?: string) {
    if (!this.running) return;
    this.running = false;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onSpecKey);
    document.removeEventListener('pointerlockchange', this.onLockChange);
    this.reloadTimers.forEach(clearTimeout);
    this.input.dispose();
    this.audio.stopAmbience();
    this.audio.los = null;
    this.conn.close();
    const cv = this.renderer.domElement;
    cv.removeEventListener('webglcontextlost', this.onCtxLost);
    cv.removeEventListener('webglcontextrestored', this.onCtxRestored);
    this.perf.dispose();
    // libera a GPU já (sem esperar o coletor de lixo): várias partidas seguidas estouravam o limite de contextos WebGL
    // depois de uma perda de contexto o forceContextLoss já libera tudo (dispose apagaria objetos do contexto antigo)
    if (!this.ctxWasLost) this.effects.dispose();
    this.world3d.dispose(!this.ctxWasLost);
    if (!this.ctxWasLost) disposeTree(this.vm.scene);
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    cv.remove();
    document.getElementById('hud')!.innerHTML = '';
    this.opts.onExit(reason);
  }
}
