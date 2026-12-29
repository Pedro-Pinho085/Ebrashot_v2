/**
 * Tela de escolha e banimento do Premier (usada no jogo offline, contra o capitão bot, e no squad online).
 */
import type { Team } from '../shared/constants';
import { MAP_LIST, type MapId } from '../shared/maps';
import { VETO_STEP_MS, type VetoState, newVeto, vetoAuto, vetoBan, vetoDone, vetoSide, vetoTurn } from '../shared/veto';

const TN = (t: Team) => (t === 'T' ? 'TR' : 'CT');
let ov: HTMLDivElement | null = null;
let clock: number | null = null;

export interface VetoView { myTeam: Team | null; canAct: boolean; onBan: (m: MapId) => void; onSide: (t: Team) => void; skew?: number }

/** Desenha (ou redesenha) a tela do veto. */
export function showVeto(v: VetoState, o: VetoView) {
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'veto-ov';
    document.body.appendChild(ov);
  }
  const turn = vetoTurn(v);
  const mine = !!o.myTeam && turn === o.myTeam && o.canAct;
  const banning = !v.map;
  const status = !turn ? `Mapa decidido: <b>${MAP_LIST.find((m) => m.id === v.map)?.name}</b>`
    : banning ? `${TN(turn)} bane ${mine ? '<b>(sua vez: clique num mapa)</b>' : o.myTeam === turn ? '(seu capitão está escolhendo)' : ''}`
    : `${TN(turn)} escolhe o lado ${mine ? '<b>(sua vez)</b>' : ''}`;
  ov.innerHTML = `
    <div class="veto-box">
      <div class="veto-h">PREMIER · ESCOLHA E BANIMENTO</div>
      <div class="veto-st">${status} <span class="veto-clock" id="veto-clock"></span></div>
      <div class="veto-maps">${MAP_LIST.map((m) => {
        const ban = v.bans.find((b) => b.map === m.id);
        const pick = v.map === m.id;
        return `<button type="button" class="veto-map ${ban ? 'ban' : ''} ${pick ? 'pick' : ''}" data-vmap="${m.id}" ${!mine || !banning || ban ? 'disabled' : ''}>
          <div class="veto-art" style="background:linear-gradient(135deg, ${m.colors[0]} 0%, ${m.colors[0]} 45%, ${m.colors[1]} 100%)"></div>
          <b>${m.name}</b><small>${ban ? `BANIDO · ${TN(ban.by)}` : pick ? 'JOGADO' : m.tag}</small></button>`;
      }).join('')}</div>
      <div class="veto-order">${v.order.map((t, i) => `<span class="${i < v.bans.length ? 'done' : i === v.bans.length ? 'cur' : ''}">${TN(t)}</span>`).join('')}<span class="${v.side ? 'done' : v.map ? 'cur' : ''}">${TN(v.sidePicker)} lado</span></div>
      ${v.map && !v.side && mine ? `<div class="veto-side">Começar como: <button type="button" class="primary" data-vside="T">Terroristas</button><button type="button" class="primary" data-vside="CT">Contra-Terroristas</button></div>` : ''}
      ${o.myTeam ? `<div class="veto-you">Você está no time ${TN(o.myTeam)}${o.canAct ? ' e é o capitão' : ''}.</div>` : ''}
    </div>`;
  ov.querySelectorAll<HTMLButtonElement>('[data-vmap]').forEach((b) => { b.onclick = () => o.onBan(b.dataset.vmap as MapId); });
  ov.querySelectorAll<HTMLButtonElement>('[data-vside]').forEach((b) => { b.onclick = () => o.onSide(b.dataset.vside as Team); });
  if (clock) clearInterval(clock);
  const tick = () => {
    const el = document.getElementById('veto-clock');
    if (!el) return;
    const left = Math.max(0, Math.ceil((v.deadline - (Date.now() + (o.skew ?? 0))) / 1000));
    el.textContent = turn ? `${left}s` : '';
  };
  tick();
  clock = window.setInterval(tick, 250);
}

export function hideVeto() {
  if (clock) clearInterval(clock);
  clock = null;
  ov?.remove();
  ov = null;
}

/** Veto offline: o jogador é o capitão do próprio time e um bot capitaneia o outro. Devolve o mapa e o time final do jogador. */
export function localVeto(myTeam: Team): Promise<{ map: MapId; team: Team } | null> {
  return new Promise((resolve) => {
    const v = newVeto();
    let timer = 0;
    const finish = () => {
      window.clearTimeout(timer);
      // quem escolheu o lado começa nele: se escolheu o outro lado, os times trocam
      const team: Team = v.side !== v.sidePicker ? (myTeam === 'T' ? 'CT' : 'T') : myTeam;
      window.setTimeout(() => { hideVeto(); resolve({ map: v.map!, team }); }, 1400);
      draw();
    };
    const step = () => {
      window.clearTimeout(timer);
      if (vetoDone(v)) return finish();
      const t = vetoTurn(v)!;
      // bot joga em ~1 s; o jogador tem o prazo do passo
      timer = window.setTimeout(() => { vetoAuto(v); step(); }, t === myTeam ? Math.max(0, v.deadline - Date.now()) : 1000);
      draw();
    };
    const draw = () => showVeto(v, {
      myTeam, canAct: true,
      onBan: (m) => { if (!vetoBan(v, myTeam, m)) step(); },
      onSide: (s) => { if (!vetoSide(v, myTeam, s)) step(); },
    });
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { window.removeEventListener('keydown', esc); window.clearTimeout(timer); hideVeto(); resolve(null); } };
    window.addEventListener('keydown', esc);
    v.deadline = Date.now() + VETO_STEP_MS;
    step();
  });
}
