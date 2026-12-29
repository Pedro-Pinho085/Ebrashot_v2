import type { MapId } from '../shared/maps';
import { isMapId } from '../shared/maps';
import type { ModeId } from '../shared/modes';
import { isModeId } from '../shared/modes';
import type { Snapshot } from '../shared/protocol';
import { DT } from '../shared/constants';
import type { Connection, DemoControl } from './net';

/**
 * Demos: o cliente guarda os snapshots que recebeu (o que ele viu da partida) e pode baixar
 * um arquivo .ebdemo (JSON comprimido com gzip). Na reprodução, a DemoConnection devolve os
 * snapshots no ritmo original e o jogo mostra com câmera livre.
 */
export interface DemoFile { v: 1; mode: ModeId; map: MapId; you: number; at: string; frames: [number, Snapshot][] }

const MAX_FRAMES = 40_000; // ~30 min a 21 Hz
const MIN_GAP = 0.04; // grava no máximo ~25 snapshots/s (offline chegam 64/s)

export class DemoRecorder {
  frames: [number, Snapshot][] = [];
  private t0 = -1;
  private last = -1;
  constructor(private mode: ModeId, private map: MapId) {}

  push(s: Snapshot) {
    const now = performance.now() / 1000;
    if (this.t0 < 0) this.t0 = now;
    const t = now - this.t0;
    // eventos de snapshots pulados não podem se perder: junta no próximo gravado
    if (this.last >= 0 && t - this.last < MIN_GAP) { this.carry.push(...s.ev); return; }
    const ev = this.carry.length ? [...this.carry, ...s.ev] : s.ev;
    this.carry = [];
    this.last = t;
    this.frames.push([Math.round(t * 1000) / 1000, { ...s, ev }]);
    if (this.frames.length > MAX_FRAMES) this.frames.splice(0, 1000);
  }
  private carry: Snapshot['ev'] = [];

  get duration() { return this.frames.length ? this.frames[this.frames.length - 1][0] - this.frames[0][0] : 0; }

  async download() {
    if (!this.frames.length) return false;
    const you = this.frames[this.frames.length - 1][1].you;
    const file: DemoFile = { v: 1, mode: this.mode, map: this.map, you, at: new Date().toISOString(), frames: this.frames };
    const json = JSON.stringify(file);
    let blob = new Blob([json], { type: 'application/json' });
    if ('CompressionStream' in window) blob = await new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob();
    const a = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    a.href = URL.createObjectURL(blob);
    a.download = `ebrashot-${this.map}-${stamp}.ebdemo`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return true;
  }
}

/** Lê um .ebdemo (gzip ou JSON puro) e valida o básico. */
export async function readDemo(file: File): Promise<DemoFile> {
  const buf = new Uint8Array(await file.arrayBuffer());
  let text: string;
  if (buf[0] === 0x1f && buf[1] === 0x8b) {
    if (!('DecompressionStream' in window)) throw new Error('Este navegador não abre demos comprimidas.');
    text = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  } else text = new TextDecoder().decode(buf);
  const d = JSON.parse(text) as DemoFile;
  if (d?.v !== 1 || !isModeId(d.mode) || !isMapId(d.map) || !Array.isArray(d.frames) || !d.frames.length) throw new Error('Arquivo de demo inválido.');
  return d;
}

/** Reproduz uma demo como se fosse uma conexão: entrega os snapshots no tempo certo. */
export class DemoConnection implements Connection, DemoControl {
  offline = true;
  spectator = true;
  rtt = 0;
  mode: ModeId;
  map: MapId;
  roomName: string;
  demo: DemoControl = this;
  onSnapshot: (s: Snapshot) => void = () => {};
  onClose: (reason: string) => void = () => {};
  paused = false;
  speed = 1;
  private clock = 0;
  private idx = 0;
  private readonly t0: number;

  constructor(private file: DemoFile) {
    this.mode = file.mode; this.map = file.map;
    this.t0 = file.frames[0][0];
    this.roomName = `Demo · ${new Date(file.at).toLocaleString('pt-BR')}`;
  }

  time() { return this.clock; }
  duration() { return this.file.frames[this.file.frames.length - 1][0] - this.t0; }
  restart() { this.clock = 0; this.idx = 0; this.paused = false; }

  tick() {
    if (this.paused) return;
    this.clock += DT * this.speed;
    const f = this.file.frames;
    while (this.idx < f.length && f[this.idx][0] - this.t0 <= this.clock) {
      // a demo é vista de fora: sem jogador próprio (câmera livre / seguir qualquer um)
      const s = f[this.idx][1];
      this.onSnapshot({ ...s, you: -1, me: null, team: null, ack: 0 });
      this.idx++;
    }
    if (this.idx >= f.length) this.paused = true;
  }

  sendCmd() {}
  buy() {}
  setTeam() {}
  chooseCard() {}
  setPrefs() {}
  chat() {}
  mark() {}
  spray() {}
  radio() {}
  callVote() {}
  castVote() {}
  noclip() {}
  close() {}
}
