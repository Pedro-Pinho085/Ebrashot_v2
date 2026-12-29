/**
 * Teclas configuráveis. Cada ação aceita até duas teclas (KeyboardEvent.code ou "Mouse0..4").
 * O Esc é fixo (sempre abre o menu/fecha janelas).
 */
export type Action =
  | 'fwd' | 'back' | 'left' | 'right' | 'jump' | 'crouch' | 'walk'
  | 'fire' | 'alt' | 'reload' | 'use' | 'drop' | 'inspect' | 'quick'
  | 'slot1' | 'slot2' | 'slot3' | 'slot4' | 'slot5'
  | 'buy' | 'autobuy' | 'rebuy' | 'score'
  | 'chatAll' | 'chatTeam' | 'radio' | 'ping' | 'voteYes' | 'voteNo' | 'noclip' | 'spray';

export type Binds = Record<Action, string[]>;

export const DEFAULT_BINDS: Binds = {
  fwd: ['KeyW'], back: ['KeyS'], left: ['KeyA'], right: ['KeyD'],
  jump: ['Space'], crouch: ['ControlLeft', 'KeyC'], walk: ['ShiftLeft', 'ShiftRight'],
  fire: ['Mouse0'], alt: ['Mouse2'], reload: ['KeyR'], use: ['KeyE'], drop: ['KeyG'], inspect: ['KeyF'], quick: ['KeyQ'],
  slot1: ['Digit1'], slot2: ['Digit2'], slot3: ['Digit3'], slot4: ['Digit4'], slot5: ['Digit5'],
  buy: ['KeyB'], autobuy: ['F3'], rebuy: ['F4'], score: ['Tab'],
  chatAll: ['KeyY'], chatTeam: ['KeyU'], radio: ['KeyZ'], ping: ['Mouse1'], voteYes: ['F1'], voteNo: ['F2'], noclip: ['KeyV'], spray: ['KeyT'],
};

/** Grupos e nomes mostrados na tela de teclas. */
export const BIND_GROUPS: [string, [Action, string][]][] = [
  ['Movimento', [['fwd', 'Frente'], ['back', 'Trás'], ['left', 'Esquerda'], ['right', 'Direita'], ['jump', 'Pular'], ['crouch', 'Agachar'], ['walk', 'Andar (silencioso)']]],
  ['Armas', [['fire', 'Atirar'], ['alt', 'Botão secundário (luneta, silenciador, rajada)'], ['reload', 'Recarregar'], ['use', 'Usar / plantar / desarmar'], ['drop', 'Largar arma'], ['inspect', 'Inspecionar'], ['quick', 'Última arma']]],
  ['Inventário', [['slot1', 'Primária'], ['slot2', 'Secundária'], ['slot3', 'Faca / Zeus'], ['slot4', 'Granadas'], ['slot5', 'C4']]],
  ['Compra e placar', [['buy', 'Loja'], ['autobuy', 'Compra automática'], ['rebuy', 'Recomprar o último round'], ['score', 'Placar']]],
  ['Comunicação', [['chatAll', 'Chat (todos)'], ['chatTeam', 'Chat (time)'], ['radio', 'Rádio'], ['ping', 'Marcar no mapa'], ['voteYes', 'Votar SIM'], ['voteNo', 'Votar NÃO'], ['spray', 'Grafite']]],
  ['Treino', [['noclip', 'Voar (noclip)']]],
];

const ACTIONS = Object.keys(DEFAULT_BINDS) as Action[];

/** Junta as teclas salvas com o padrão (ações novas ganham a tecla padrão). */
export function resolveBinds(saved: unknown): Binds {
  const out = { ...DEFAULT_BINDS };
  if (saved && typeof saved === 'object') {
    for (const a of ACTIONS) {
      const v = (saved as Record<string, unknown>)[a];
      if (Array.isArray(v)) out[a] = v.filter((x): x is string => typeof x === 'string' && x.length < 32).slice(0, 2);
    }
  }
  return out;
}

/** Índice tecla → ações. */
export function bindIndex(b: Binds): Map<string, Action[]> {
  const m = new Map<string, Action[]>();
  for (const a of ACTIONS) for (const k of b[a]) { const l = m.get(k) ?? []; l.push(a); m.set(k, l); }
  return m;
}

const MOUSE_NAMES = ['Mouse esq.', 'Mouse meio', 'Mouse dir.', 'Mouse 4', 'Mouse 5'];

/** Nome curto de uma tecla para a interface. */
export function keyLabel(code: string): string {
  if (code.startsWith('Mouse')) return MOUSE_NAMES[Number(code.slice(5))] ?? code;
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  const map: Record<string, string> = {
    Space: 'Espaço', ShiftLeft: 'Shift', ShiftRight: 'Shift dir.', ControlLeft: 'Ctrl', ControlRight: 'Ctrl dir.', AltLeft: 'Alt',
    Tab: 'Tab', CapsLock: 'Caps', Backquote: '`', Enter: 'Enter', Backspace: 'Backspace', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  };
  return map[code] ?? code;
}
