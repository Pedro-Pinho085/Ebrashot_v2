// Protege a partida dos atalhos do navegador (Ctrl+W fecha a aba, Ctrl+R recarrega, Ctrl+1..9 troca de aba...).
// Quem agacha com Ctrl e anda com W aperta Ctrl+W sem querer.
//
// O navegador não deixa a página cancelar esses atalhos numa janela comum. Dá para:
// 1) Tela cheia + Keyboard Lock (Chrome, Edge, Opera): as teclas travadas chegam ao jogo em vez de virar atalho.
// 2) Em qualquer navegador: pedir confirmação antes de fechar ou recarregar a página no meio da partida.

/** Teclas que, com Ctrl, viram atalho do navegador. O Esc fica livre para sair da tela cheia e abrir o menu. */
const LOCK_KEYS = [
  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((c) => `Key${c}`),
  ...'0123456789'.split('').map((d) => `Digit${d}`),
  'Tab', 'Space', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10',
];

type KeyboardLock = { lock(keys?: string[]): Promise<void>; unlock(): void };
const kb = (): KeyboardLock | undefined => (navigator as unknown as { keyboard?: KeyboardLock }).keyboard;

/** O navegador suporta travar o teclado (só funciona em tela cheia). */
export const canLockKeys = () => typeof kb()?.lock === 'function';

let locked = false;
async function syncLock() {
  const k = kb();
  if (!k?.lock) return;
  if (document.fullscreenElement && !locked) {
    try { await k.lock(LOCK_KEYS); locked = true; } catch { /* sem permissão: segue sem trava */ }
  } else if (!document.fullscreenElement && locked) {
    k.unlock(); locked = false;
  }
}
document.addEventListener('fullscreenchange', () => { void syncLock(); });

/** Entra em tela cheia (precisa vir de um clique/tecla do jogador) e trava os atalhos. */
export async function enterGameFullscreen() {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' } as FullscreenOptions);
  } catch { /* o navegador recusou (ex.: sem gesto do usuário) */ }
  await syncLock();
}

export async function exitGameFullscreen() {
  try { if (document.fullscreenElement) await document.exitFullscreen(); } catch { /* */ }
}

/** Pede confirmação ao fechar/recarregar a aba enquanto `active()` for verdadeiro. */
export function guardUnload(active: () => boolean) {
  window.addEventListener('beforeunload', (e) => {
    if (!active()) return;
    e.preventDefault();
    e.returnValue = ''; // navegadores antigos exigem isso para mostrar o aviso
  });
}
