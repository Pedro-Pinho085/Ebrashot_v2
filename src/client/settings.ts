import type { Team } from '../shared/constants';
import type { WeaponId } from '../shared/weapons';
import { type MapId, isMapId } from '../shared/maps';
import { type ModeId, isModeId } from '../shared/modes';
import { type CrosshairCfg, DEFAULT_CROSSHAIR, sanitizeCrosshair } from './crosshair';
import { gpuTier, presetForTier } from './gpuTier';

export type GfxPreset = 'low' | 'medium' | 'high' | 'ultra' | 'custom';
export type Level3 = 'low' | 'medium' | 'high';
export type ShadowQ = 'off' | 'low' | 'medium' | 'high';
/** detalhe de superfície: off = cor lisa; basic = variação de cor e rugosidade; full = + relevo */
export type DetailQ = 'off' | 'basic' | 'full';

/** Opções gráficas que a predefinição global controla. */
export interface GfxCore {
  gScale: number; // escala de renderização (multiplica o devicePixelRatio)
  gMsaa: boolean; // antialiasing MSAA (próxima partida)
  gShadows: ShadowQ; // sombras em tempo real
  gEffects: Level3; // partículas, decals e fogo (próxima partida)
  gDynLights: boolean; // luz do disparo e das explosões
  gViewDist: Level3; // neblina / distância de visão
  gAniso: number; // filtragem anisotrópica
  gDetail: DetailQ; // detalhe procedural nas superfícies do mapa
  gAO: boolean; // oclusão ambiente pré-calculada (cantos e frestas mais escuros)
  gAtmos: boolean; // céu com dispersão atmosférica e névoa com perspectiva aérea
  gStaticShadow: boolean; // sombra estática do mapa (longe; e em tudo com as sombras em tempo real desligadas)
  gSSAO: boolean; // oclusão ambiente em tela (GTAO, meia resolução)
  gGpuParticles: boolean; // partículas calculadas na GPU (mais partículas, poeira translúcida)
  gVolSmoke: boolean; // fumaça volumétrica por ray marching (desligado: sprites)
  gReflect: boolean; // reflexo planar da água (só no Porto)
  gGrade: boolean; // gradação de cor por mapa no tone mapping
  gPostAA: 'off' | 'fxaa' | 'smaa'; // antialiasing em tela (pós-processamento)
}

export interface Settings extends GfxCore {
  name: string;
  sens: number; // CS-like: graus = contagens * 0.022 * sens
  touchSens: number;
  fov: number; // FOV vertical
  volume: number;
  gyro: boolean;
  gyroSens: number;
  gyroInvert: boolean;
  forceMobile: boolean;
  /** PC: tela cheia ao entrar na partida (com Keyboard Lock, impede Ctrl+W de fechar a aba) */
  pcFullscreen: boolean;
  difficulty: number;
  botsPerTeam: number;
  maxRounds: number;
  /** modo e mapa escolhidos na tela Jogar */
  mode: ModeId;
  mapId: MapId;
  showFps: boolean;
  /** painel de desempenho: tempo de quadro, GPU, draw calls, memória */
  perfHud: boolean;
  /** a predefinição veio da detecção automática (pode ser recalibrada após a 1ª partida) */
  gAuto: boolean;
  xh: CrosshairCfg;
  invertY: boolean;
  // áudio (volume = master)
  volSfx: number;
  volUi: number;
  volMusic: number;
  volAmb: number;
  hrtf: boolean; // áudio 3D binaural (fones)
  // personagem mostrado no menu principal
  menuTeam: Team;
  menuWeapon: WeaponId;
  // vídeo
  gPreset: GfxPreset;
  gDynRes: boolean; // resolução dinâmica (baixa a escala quando o FPS cai)
  gFpsCap: number; // 0 = sem limite
  gBright: number;
  gContrast: number;
  gSat: number;
  gBlood: boolean;
  /** decoração de fim de ano (luzes, árvores, fogos): 'auto' liga de 1/12 a 6/1 */
  festive: 'auto' | 'on' | 'off';
  // viewmodel (arma em primeira pessoa)
  vmFov: number; // viewmodel_fov
  vmX: number; // viewmodel_offset_x
  vmY: number; // viewmodel_offset_y
  vmZ: number; // viewmodel_offset_z
  vmBob: number; // cl_bob (0..1)
  /** Mata-mata: sortear armas a cada renascimento (o padrão do CS2 é desligado) */
  dmRandom: boolean;
  /** teclas trocadas pelo jogador (ação → códigos); o resto usa o padrão */
  binds: Record<string, string[]>;
}

export const GFX_PRESETS: Record<Exclude<GfxPreset, 'custom'>, GfxCore> = {
  low: { gScale: 0.75, gMsaa: false, gShadows: 'off', gEffects: 'low', gDynLights: false, gViewDist: 'low', gAniso: 1, gDetail: 'off', gAO: true, gAtmos: false, gStaticShadow: true, gSSAO: false, gGpuParticles: true, gVolSmoke: false, gReflect: false, gGrade: true, gPostAA: 'off' },
  medium: { gScale: 1, gMsaa: false, gShadows: 'low', gEffects: 'medium', gDynLights: true, gViewDist: 'medium', gAniso: 4, gDetail: 'basic', gAO: true, gAtmos: true, gStaticShadow: true, gSSAO: false, gGpuParticles: true, gVolSmoke: true, gReflect: false, gGrade: true, gPostAA: 'fxaa' },
  high: { gScale: 1, gMsaa: true, gShadows: 'medium', gEffects: 'high', gDynLights: true, gViewDist: 'high', gAniso: 8, gDetail: 'full', gAO: true, gAtmos: true, gStaticShadow: true, gSSAO: false, gGpuParticles: true, gVolSmoke: true, gReflect: true, gGrade: true, gPostAA: 'off' },
  ultra: { gScale: 1.25, gMsaa: true, gShadows: 'high', gEffects: 'high', gDynLights: true, gViewDist: 'high', gAniso: 16, gDetail: 'full', gAO: true, gAtmos: true, gStaticShadow: true, gSSAO: true, gGpuParticles: true, gVolSmoke: true, gReflect: true, gGrade: true, gPostAA: 'off' },
};
export const GFX_CORE_KEYS = Object.keys(GFX_PRESETS.low) as (keyof GfxCore)[];

const KEY = 'ebrashot.settings.v1';

export const isTouchDevice = () =>
  typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0) && matchMedia('(pointer: coarse)').matches;

/** Predefinição inicial: pela GPU (ver gpuTier), com o tipo de aparelho como desempate. */
const defaultPreset = (): Exclude<GfxPreset, 'custom'> => presetForTier(gpuTier(), isTouchDevice());

export const DEFAULT_SETTINGS: Settings = {
  name: 'Jogador',
  sens: 2.0,
  touchSens: 1.0,
  fov: 74,
  volume: 0.7,
  gyro: false,
  gyroSens: 1.0,
  gyroInvert: false,
  forceMobile: false,
  pcFullscreen: true,
  difficulty: 1,
  botsPerTeam: 5,
  maxRounds: 24,
  mode: 'competitive',
  mapId: 'sahel',
  showFps: true,
  perfHud: false,
  gAuto: true,
  xh: { ...DEFAULT_CROSSHAIR },
  invertY: false,
  volSfx: 1,
  volUi: 0.8,
  volMusic: 0.7,
  volAmb: 0.5,
  hrtf: true,
  menuTeam: 'T',
  menuWeapon: 'ak47',
  gPreset: defaultPreset(),
  ...GFX_PRESETS[defaultPreset()],
  gDynRes: true,
  gFpsCap: 0,
  gBright: 1,
  gContrast: 1,
  gSat: 1,
  gBlood: true,
  festive: 'auto',
  vmFov: 60,
  vmX: 1,
  vmY: 1,
  vmZ: -1,
  vmBob: 1,
  dmRandom: false,
  binds: {},
};

/** Aplica uma predefinição global (não mexe em brilho, FPS e viewmodel). */
export function applyGfxPreset(s: Settings, p: Exclude<GfxPreset, 'custom'>) {
  Object.assign(s, GFX_PRESETS[p]);
  s.gPreset = p;
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const o = JSON.parse(raw);
      const s: Settings = { ...DEFAULT_SETTINGS, ...o };
      // migração: versões antigas só tinham a cor da mira (crosshairColor)
      if (!o.xh && typeof o.crosshairColor === 'string' && /^#[0-9a-f]{6}$/i.test(o.crosshairColor)) {
        const n = parseInt(o.crosshairColor.slice(1), 16);
        s.xh = { ...DEFAULT_CROSSHAIR, color: 5, r: n >> 16, g: (n >> 8) & 255, b: n & 255 };
      }
      // migração: a antiga "qualidade gráfica" (auto/low/high) vira uma predefinição
      if (!o.gPreset && typeof o.quality === 'string') {
        applyGfxPreset(s, o.quality === 'low' ? 'low' : o.quality === 'high' ? 'ultra' : defaultPreset());
        s.gDynRes = o.quality === 'auto';
      }
      // migração: opções gráficas novas seguem a predefinição salva (não a padrão desta máquina)
      if (s.gPreset !== 'custom') for (const k of GFX_CORE_KEYS) if (o[k] === undefined) (s as any)[k] = GFX_PRESETS[s.gPreset][k];
      if (o.gAuto === undefined) s.gAuto = false; // quem já escolheu antes não é recalibrado
      s.xh = sanitizeCrosshair(s.xh);
      if (!isModeId(s.mode)) s.mode = 'competitive';
      if (!isMapId(s.mapId)) s.mapId = 'sahel';
      delete (s as any).crosshairColor;
      delete (s as any).quality;
      return s;
    }
  } catch { /* storage indisponível */ }
  return { ...DEFAULT_SETTINGS, xh: { ...DEFAULT_CROSSHAIR } };
}

export function saveSettings(s: Settings) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignora */ }
}

/** Passos do ray marching da fumaça volumétrica por nível de efeitos. */
export function smokeSteps(effects: 'low' | 'medium' | 'high', mobile: boolean): number {
  const n = ({ low: 14, medium: 20, high: 28 } as const)[effects];
  return mobile ? Math.min(n, 16) : n;
}
