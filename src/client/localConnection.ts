import type { Team } from '../shared/constants';
import type { V3 } from '../shared/math';
import { Match } from '../shared/match';
import type { MapId } from '../shared/maps';
import type { ModeId } from '../shared/modes';
import type { Cmd } from '../shared/player';
import type { Snapshot, VoteKind } from '../shared/protocol';
import type { BuyItemId } from '../shared/weapons';
import type { Connection, Prefs } from './net';

/** Modo offline: roda a partida autoritativa localmente, mesmo código do servidor. */
export class LocalConnection implements Connection {
  offline = true;
  rtt = 0;
  match: Match;
  meId: number;
  onSnapshot: (s: Snapshot) => void = () => {};
  onClose: (reason: string) => void = () => {};

  mode: ModeId;
  map: MapId;

  constructor(name: string, opts: { bots: number; difficulty: number; maxRounds?: number; team?: Team; mode: ModeId; map: MapId }) {
    this.mode = opts.mode; this.map = opts.map;
    this.match = new Match({ botsPerTeam: opts.bots, difficulty: opts.difficulty, maxRounds: opts.maxRounds, mode: opts.mode, map: opts.map });
    const me = this.match.addPlayer(name, false, opts.team);
    this.meId = me.id;
    this.match.start();
  }
  sendCmd(c: Cmd) { this.match.queueCmd(this.meId, c); }
  buy(item: BuyItemId) { this.match.buy(this.meId, item); }
  setTeam(t: Team) { this.match.setTeam(this.meId, t); }
  chooseCard(i: number) { this.match.chooseCard(this.meId, i); }
  setPrefs(p: Prefs) { this.match.setPrefs(this.meId, p); }
  chat(text: string, team: boolean) { this.match.chat(this.meId, text, team); }
  mark(p: V3) { this.match.mark(this.meId, p); }
  spray() { this.match.spray(this.meId); }
  radio(i: number) { this.match.radio(this.meId, i); }
  callVote(kind: VoteKind, target?: number) {
    const err = this.match.callVote(this.meId, kind, target);
    const me = this.match.players.get(this.meId);
    if (err && me) this.match.toPlayer(me, { e: 'msg', text: err });
  }
  castVote(yes: boolean) { this.match.castVote(this.meId, yes); }
  noclip() { this.match.toggleNoclip(this.meId); }
  tick() {
    this.match.tick();
    this.onSnapshot(this.match.snapshotFor(this.meId));
  }
  close() {}
}
