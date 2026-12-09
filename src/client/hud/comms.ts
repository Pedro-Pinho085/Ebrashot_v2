import type { Team } from '../../shared/constants';
import { RADIO } from '../../shared/callouts';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Chat da partida (todos/time), mensagens de rádio e o menu do rádio. */
export class Comms {
  private log: HTMLElement;
  private form: HTMLElement;
  private input: HTMLInputElement;
  private radioEl: HTMLElement;
  /** digitando no chat */
  typing = false;
  private teamChat = false;
  radioOpen = false;
  onSend: (text: string, team: boolean) => void = () => {};
  onRadio: (i: number) => void = () => {};
  /** chamado ao terminar de digitar (para voltar a travar o mouse) */
  onDone: () => void = () => {};

  constructor(root: HTMLElement) {
    this.log = document.createElement('div');
    this.log.className = 'chat-log';
    this.form = document.createElement('div');
    this.form.className = 'chat-form';
    this.form.innerHTML = '<span class="chat-to"></span><input maxlength="140" autocomplete="off" spellcheck="false">';
    this.input = this.form.querySelector('input')!;
    this.radioEl = document.createElement('div');
    this.radioEl.className = 'radio-menu';
    this.radioEl.innerHTML = `<b>Rádio</b>${RADIO.map((t, i) => `<div data-i="${i}"><kbd>${i + 1}</kbd> ${t}</div>`).join('')}<small>Esc fecha</small>`;
    this.radioEl.addEventListener('click', (e) => {
      const d = (e.target as HTMLElement).closest('[data-i]') as HTMLElement | null;
      if (d) { this.onRadio(Number(d.dataset.i)); this.closeRadio(); }
    });
    root.append(this.log, this.form, this.radioEl);
    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        const t = this.input.value.trim();
        if (t) this.onSend(t, this.teamChat);
        this.closeChat();
      } else if (e.key === 'Escape') { e.preventDefault(); this.closeChat(); }
    });
    this.input.addEventListener('blur', () => { if (this.typing) this.closeChat(); });
  }

  openChat(team: boolean) {
    this.closeRadio();
    this.typing = true;
    this.teamChat = team;
    (this.form.querySelector('.chat-to') as HTMLElement).textContent = team ? '(Time)' : '(Todos)';
    this.form.classList.toggle('team', team);
    this.form.classList.add('on');
    this.log.classList.add('open');
    this.input.value = '';
    // espera o keydown que abriu o chat acabar (senão a letra "y"/"u" entra no campo)
    setTimeout(() => this.input.focus(), 0);
  }

  closeChat() {
    if (!this.typing) return;
    this.typing = false;
    this.form.classList.remove('on');
    this.log.classList.remove('open');
    this.input.blur();
    this.onDone();
  }

  toggleRadio() { if (this.radioOpen) this.closeRadio(); else { this.radioOpen = true; this.radioEl.classList.add('on'); } }
  closeRadio() { this.radioOpen = false; this.radioEl.classList.remove('on'); }

  /** Teclas 1..9 escolhem a mensagem com o rádio aberto. */
  captureKey(code: string): boolean {
    if (!this.radioOpen) return false;
    const m = /^(?:Digit|Numpad)([1-9])$/.exec(code);
    if (!m) return false;
    const i = Number(m[1]) - 1;
    if (i < RADIO.length) this.onRadio(i);
    this.closeRadio();
    return true;
  }

  private push(html: string) {
    const row = document.createElement('div');
    row.className = 'chat-row';
    row.innerHTML = html;
    this.log.appendChild(row);
    while (this.log.children.length > 40) this.log.firstChild!.remove();
    setTimeout(() => row.classList.add('old'), 9000);
  }

  chat(name: string, tm: Team, text: string, team: boolean, dead: boolean, ffa: boolean) {
    const who = `<span class="${ffa ? '' : tm}">${esc(name)}</span>`;
    this.push(`${dead ? '<i>☠</i> ' : ''}${team ? '<em>(Time)</em> ' : ''}${who}: ${esc(text)}`);
  }

  radio(name: string, tm: Team, i: number, loc: string) {
    this.push(`<em class="rd">[Rádio]</em> <span class="${tm}">${esc(name)}</span> <small>@ ${esc(loc)}</small>: ${esc(RADIO[i] ?? '')}`);
  }

  system(html: string) { this.push(`<em class="sys">${html}</em>`); }
}
