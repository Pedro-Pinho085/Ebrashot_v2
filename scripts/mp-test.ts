// Teste completo de multiplayer e Squad por código:
// 1) Criar squad privado (não aparece em `list`), entrar por código, trocar time, marcar pronto, chat e validar permissões do líder
// 2) Iniciar partida do lobby, verificar ~21 Hz snapshots, ack de movimento e replicação
// 3) Terceiro jogador entrando no meio da partida usando o mesmo código do squad
// 4) Migração automática de líder quando o dono sai do lobby
// Uso: com o servidor rodando (npm start ou npm run dev), execute: npm run test:mp
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import type { ClientMsg, ServerMsg, Snapshot, SquadState } from '../src/shared/protocol';

const URL = process.env.WS_URL ?? 'ws://localhost:3000/ws';

class TestClient {
  ws: WebSocket;
  squads: SquadState[] = [];
  snaps: Snapshot[] = [];
  chats: { from: string; text: string }[] = [];
  errors: string[] = [];
  started: { id: number; code: string; room: string; mode: string; map: string } | null = null;
  rooms: any[] | null = null;
  kicked: string | null = null;
  private waiters: ((m: ServerMsg) => boolean)[] = [];

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.on('message', (raw) => {
      const m = JSON.parse(String(raw)) as ServerMsg;
      if (m.t === 'squad') this.squads.push(m.s);
      else if (m.t === 'snap') this.snaps.push(m.s);
      else if (m.t === 'chat') this.chats.push({ from: m.from, text: m.text });
      else if (m.t === 'error') this.errors.push(m.msg);
      else if (m.t === 'started') this.started = { id: m.id, code: m.code, room: m.room, mode: m.mode, map: m.map };
      else if (m.t === 'rooms') this.rooms = m.rooms;
      else if (m.t === 'kicked') this.kicked = m.reason;
      this.waiters = this.waiters.filter((fn) => !fn(m));
    });
  }

  static connect(): Promise<TestClient> {
    return new Promise((res, rej) => {
      const ws = new WebSocket(URL);
      ws.once('open', () => res(new TestClient(ws)));
      ws.once('error', rej);
    });
  }

  send(m: ClientMsg) { this.ws.send(JSON.stringify(m)); }

  waitFor<T extends ServerMsg['t']>(type: T, pred?: (m: Extract<ServerMsg, { t: T }>) => boolean, timeoutMs = 4000): Promise<Extract<ServerMsg, { t: T }>> {
    return new Promise((res, rej) => {
      const to = setTimeout(() => rej(new Error(`Timeout aguardando "${type}"`)), timeoutMs);
      this.waiters.push((m) => {
        if (m.t !== type) return false;
        const typed = m as Extract<ServerMsg, { t: T }>;
        if (pred && !pred(typed)) return false;
        clearTimeout(to);
        res(typed);
        return true;
      });
    });
  }

  close() { try { this.ws.close(); } catch { /* */ } }
}

(async () => {
  // ------------------------------------------------------------------ 1. Criar squad privado + entrar por código
  const alice = await TestClient.connect();
  const createdP = alice.waitFor('squad');
  alice.send({ t: 'create_squad', name: 'Alice', cfg: { botsPerTeam: 2, difficulty: 1, maxRounds: 8, isPrivate: true } });
  const sqA = (await createdP).s;
  assert.match(sqA.code, /^[A-Z0-9]{6}$/, 'Código do squad deve ter 6 caracteres');
  assert.equal(sqA.you, sqA.hostId, 'Criador deve ser líder');
  assert.equal(sqA.cfg.isPrivate, true, 'Squad deve iniciar privado');
  console.log('1) Squad criado:', sqA.code, 'líder:', sqA.members[0].name);

  // Privado não aparece em `list`
  const probe = await TestClient.connect();
  const listP = probe.waitFor('rooms');
  probe.send({ t: 'list' });
  const pubRooms = (await listP).rooms;
  assert.equal(pubRooms.some((r) => r.code === sqA.code), false, 'Squad privado não deve aparecer na lista pública');
  probe.close();

  // Bruno entra com código em minúsculas e com hífen para testar normalização
  const bruno = await TestClient.connect();
  const aJoinP = alice.waitFor('squad', (m) => m.s.members.length === 2);
  const bJoinP = bruno.waitFor('squad', (m) => m.s.members.length === 2);
  bruno.send({ t: 'join_squad', code: `${sqA.code.slice(0, 3).toLowerCase()}-${sqA.code.slice(3).toLowerCase()}`, name: 'Bruno' });
  await Promise.all([aJoinP, bJoinP]);
  console.log('2) Bruno entrou pelo código normalizado. Membros:', bruno.squads.at(-1)!.members.map((m) => m.name).join(', '));

  // Troca de time, pronto e chat no lobby
  const teamP = alice.waitFor('squad', (m) => m.s.members.some((x) => x.name === 'Bruno' && x.team === 'CT'));
  bruno.send({ t: 'squad_team', team: 'CT' });
  await teamP;
  const aliceTeamP = bruno.waitFor('squad', (m) => m.s.members.some((x) => x.name === 'Alice' && x.team === 'T'));
  alice.send({ t: 'squad_team', team: 'T' });
  await aliceTeamP;
  const readyP = alice.waitFor('squad', (m) => m.s.members.some((x) => x.name === 'Bruno' && x.ready));
  bruno.send({ t: 'squad_ready', ready: true });
  await readyP;

  const chatP = bruno.waitFor('chat', (m) => m.from === 'Alice' && m.text === 'bora rush B');
  alice.send({ t: 'chat', text: 'bora rush B' });
  await chatP;
  console.log('3) Times escolhidos (Alice:T, Bruno:CT), pronto OK, chat do lobby OK');

  // Convidado não pode alterar config nem iniciar
  const errCfgP = bruno.waitFor('error');
  bruno.send({ t: 'squad_cfg', cfg: { botsPerTeam: 0 } });
  await errCfgP;
  const errStartP = bruno.waitFor('error');
  bruno.send({ t: 'squad_start' });
  await errStartP;

  // Líder muda botsPerTeam para 5 e inicia partida
  const cfgP = bruno.waitFor('squad', (m) => m.s.cfg.botsPerTeam === 5);
  alice.send({ t: 'squad_cfg', cfg: { botsPerTeam: 5 } });
  await cfgP;

  const startA = alice.waitFor('started');
  const startB = bruno.waitFor('started');
  alice.send({ t: 'squad_start' });
  const [stA, stB] = await Promise.all([startA, startB]);
  console.log('4) Partida iniciada pelo líder! IDs:', stA.id, stB.id, 'código:', stA.code);

  // ------------------------------------------------------------------ 2. Snapshots + movimento + replicação
  await new Promise((r) => setTimeout(r, 1500));
  const last = alice.snaps[alice.snaps.length - 1];
  assert.ok(alice.snaps.length >= 20, `Esperado >=20 snapshots em 1.5s, recebeu ${alice.snaps.length}`);
  const humans = last.players.filter((p) => !p.bot).map((p) => `${p.n}:${p.tm}`);
  assert.ok(humans.includes('Alice:T') && humans.includes('Bruno:CT'), `Times esperados Alice:T e Bruno:CT, obteve ${humans.join(',')}`);
  console.log('5) Snapshots recebidos A:', alice.snaps.length, 'B:', bruno.snaps.length, 'humanos:', humans.join(','));

  // Terceiro jogador (Carla) entra no meio da partida usando o MESMO código do squad
  const carla = await TestClient.connect();
  const startC = carla.waitFor('started');
  carla.send({ t: 'join_squad', code: sqA.code, name: 'Carla' });
  const stC = await startC;
  await carla.waitFor('snap');
  console.log('6) Entrada no meio da partida por código OK (Carla id:', stC.id, ')');

  // Espera fim do freeze e movimenta Alice
  await new Promise((r) => setTimeout(r, 7000));
  const before = alice.snaps[alice.snaps.length - 1].me!.st.pos;
  let seq = 1;
  const yaw = alice.snaps[alice.snaps.length - 1].me!.st.yaw;
  const timer = setInterval(() => {
    const c = [0, 1].map(() => ({ seq: seq++, yaw, pitch: 0, mx: 0, mz: 1, btn: 0, wpn: '' as const, rt: 0, as: false }));
    alice.send({ t: 'cmd', c });
  }, 1000 / 32);
  await new Promise((r) => setTimeout(r, 1200));
  clearInterval(timer);
  await new Promise((r) => setTimeout(r, 300));
  const sA = alice.snaps[alice.snaps.length - 1];
  const seenByB = bruno.snaps[bruno.snaps.length - 1].players.find((p) => p.id === stA.id)!;
  assert.equal(sA.ack, seq - 1, 'Todos os comandos de Alice devem ser confirmados');
  assert.ok(Math.hypot(sA.me!.st.pos.x - before.x, sA.me!.st.pos.z - before.z) > 1, 'Alice deve ter se movido');
  assert.ok(Math.abs(seenByB.z - sA.me!.st.pos.z) < 0.2, 'Bruno deve ver posição replicada de Alice');
  console.log('7) Movimento e replicação OK: ack', sA.ack, 'de', seq - 1, '| z:', before.z.toFixed(2), '->', seenByB.z.toFixed(2));

  alice.close(); bruno.close(); carla.close();

  // ------------------------------------------------------------------ 3. Migração automática de líder no lobby
  const d1 = await TestClient.connect();
  const d1SqP = d1.waitFor('squad');
  d1.send({ t: 'create_squad', name: 'Dono', cfg: { botsPerTeam: 0, isPrivate: false } });
  const d1Sq = (await d1SqP).s;
  const d2 = await TestClient.connect();
  const d2JoinP = d2.waitFor('squad', (m) => m.s.members.length === 2);
  d2.send({ t: 'join_squad', code: d1Sq.code, name: 'Vice' });
  await d2JoinP;
  const migratedP = d2.waitFor('squad', (m) => m.s.hostId === m.s.you && m.s.members.length === 1);
  d1.close();
  const migrated = (await migratedP).s;
  assert.equal(migrated.hostId, migrated.you, 'Vice deve virar líder após o dono sair');
  console.log('8) Migração automática de líder OK (Vice assumiu o squad', migrated.code, ')');
  d2.close();

  // ------------------------------------------------------------------ 4. Squad com modo e mapa escolhidos
  const w1 = await TestClient.connect();
  const w1SqP = w1.waitFor('squad');
  w1.send({ t: 'create_squad', name: 'Wing', cfg: { mode: 'wingman', map: 'vila', isPrivate: true } });
  const w1Sq = (await w1SqP).s;
  assert.equal(w1Sq.cfg.mode, 'wingman', 'Modo do squad deve ser wingman');
  assert.equal(w1Sq.cfg.map, 'vila', 'Mapa do squad deve ser vila');
  assert.equal(w1Sq.max, 4, 'Wingman deve limitar o squad a 4 humanos');
  // valores inválidos são ignorados e o líder pode trocar o mapa
  const badP = w1.waitFor('squad', (m) => m.s.cfg.map === 'gelo');
  w1.send({ t: 'squad_cfg', cfg: { mode: 'xpto' as never, map: 'gelo' } });
  assert.equal((await badP).s.cfg.mode, 'wingman', 'Modo inválido não deve sobrescrever o atual');
  const wStartP = w1.waitFor('started');
  w1.send({ t: 'squad_start' });
  const wSt = await wStartP;
  assert.equal(wSt.mode, 'wingman', 'started deve informar o modo');
  assert.equal(wSt.map, 'gelo', 'started deve informar o mapa');
  const wSnap = (await w1.waitFor('snap')).s;
  assert.equal(wSnap.round.mode, 'wingman', 'A partida deve rodar em wingman');
  assert.equal(wSnap.round.map, 'gelo', 'A partida deve rodar no mapa gelo');
  assert.equal(wSnap.players.length, 4, `Wingman deve ter 2v2, obteve ${wSnap.players.length} jogadores`);
  console.log('9) Squad em Wingman/Gelo OK:', wSnap.players.length, 'jogadores, máx', w1Sq.max, 'humanos');
  w1.close();

  console.log('TODOS OS TESTES DE SQUAD E MULTIPLAYER PASSARAM!');
  setTimeout(() => process.exit(0), 200);
})().catch((e) => { console.error('ERRO:', e); process.exit(1); });
