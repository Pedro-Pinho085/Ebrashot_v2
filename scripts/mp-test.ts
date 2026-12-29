// Teste completo de multiplayer e Squad por código:
// 1) Criar squad privado (não aparece em `list`), entrar por código, trocar time, marcar pronto, chat e validar permissões do líder
// 2) Iniciar partida do lobby, verificar ~21 Hz snapshots, ack de movimento e replicação
// 3) Terceiro jogador entrando no meio da partida usando o mesmo código do squad
// 4) Migração automática de líder quando o dono sai do lobby
// 5) Squad com modo e mapa escolhidos
// 6) Segurança e rede: speedhack bloqueado, ping medido pelo servidor, compressão, reconexão na mesma vaga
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
  started: { id: number; code: string; room: string; mode: string; map: string; token: string } | null = null;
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
      else if (m.t === 'started') this.started = { id: m.id, code: m.code, room: m.room, mode: m.mode, map: m.map, token: m.token };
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

  /** Bytes que chegaram pela rede (já comprimidos, se houver compressão). */
  bytesRead() { return (this.ws as unknown as { _socket: { bytesRead: number } })._socket.bytesRead; }

  /** Cria um squad sozinho (sem bots), inicia a partida e espera o round ficar ao vivo. */
  static async soloLive(name: string): Promise<TestClient> {
    const c = await TestClient.connect();
    const sq = c.waitFor('squad');
    c.send({ t: 'create_squad', name, cfg: { botsPerTeam: 0, mode: 'competitive', map: 'sahel' } });
    await sq;
    const st = c.waitFor('started');
    c.send({ t: 'squad_start' });
    await st;
    await c.waitFor('snap', (m) => m.s.round.phase === 'live', 15000);
    return c;
  }

  /**
   * Anda para frente por `ms` enviando `perTick` comandos por tick de 64 Hz.
   * Retorna a velocidade em regime (m/s), medida depois de 400 ms, com o envio ainda rolando.
   */
  async walk(ms: number, perTick: number): Promise<number> {
    const s0 = this.snaps.at(-1)!.me!.st;
    let seq = (this.snaps.at(-1)!.ack ?? 0) + 1;
    const t = setInterval(() => {
      const c = Array.from({ length: 2 * perTick }, () => ({ seq: seq++, yaw: s0.yaw, pitch: 0, mx: 0, mz: 1, btn: 0, wpn: '' as const, rt: 0, as: false }));
      this.send({ t: 'cmd', c });
    }, 1000 / 32);
    await new Promise((r) => setTimeout(r, 400));
    const a = { ...this.snaps.at(-1)!.me!.st.pos };
    const ta = performance.now();
    await new Promise((r) => setTimeout(r, ms - 400));
    const b = this.snaps.at(-1)!.me!.st.pos;
    const tb = performance.now();
    clearInterval(t);
    await new Promise((r) => setTimeout(r, 400));
    return Math.hypot(b.x - a.x, b.z - a.z) / ((tb - ta) / 1000);
  }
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

  // ------------------------------------------------------------------ 6. Segurança e rede
  // 6a) Mandar comandos a mais não acelera o jogador (antes: 8x comandos = 6,7x mais rápido)
  const s1 = await TestClient.soloLive('Normal');
  const normal = await s1.walk(1500, 1);
  s1.close();
  const s8 = await TestClient.soloLive('Hack');
  const flooded = await s8.walk(1500, 8);
  assert.ok(normal > 3, `Andar normal deveria mover o jogador (${normal.toFixed(2)} m/s)`);
  assert.ok(flooded < normal * 1.15, `8x comandos não pode acelerar: normal ${normal.toFixed(2)} m/s, com flood ${flooded.toFixed(2)} m/s`);
  console.log(`10) Speedhack bloqueado: normal ${normal.toFixed(2)} m/s, mandando 8x comandos ${flooded.toFixed(2)} m/s`);

  // 6b) O ping vem da medição do servidor, não do que o cliente informa
  s8.send({ t: 'ping', ts: 0, rtt: 999 });
  await new Promise((r) => setTimeout(r, 2500));
  const myPing = s8.snaps.at(-1)!.players.find((p) => p.id === s8.started!.id)!.ping;
  assert.ok(myPing < 200, `Ping deveria ser o medido pelo servidor (local), obteve ${myPing} ms`);
  console.log(`11) Ping medido pelo servidor: ${myPing} ms (o cliente mentiu 999 ms)`);

  // 6c) Compressão do WebSocket ativa e efetiva
  assert.match(s8.ws.extensions, /permessage-deflate/, 'Servidor deveria negociar permessage-deflate');
  const b0 = s8.bytesRead();
  const n0 = s8.snaps.length;
  let raw = 0;
  const countRaw = (d: WebSocket.RawData) => { raw += Buffer.byteLength(String(d)); };
  s8.ws.on('message', countRaw);
  await new Promise((r) => setTimeout(r, 2000));
  s8.ws.off('message', countRaw);
  const wire = s8.bytesRead() - b0;
  const perSnap = (s8.snaps.length - n0) || 1;
  assert.ok(wire < raw * 0.6, `Compressão deveria reduzir bem a banda: ${wire} B na rede para ${raw} B de JSON`);
  console.log(`12) Compressão: ${(raw / perSnap / 1024).toFixed(2)} KB de JSON por snapshot viram ${(wire / perSnap / 1024).toFixed(2)} KB na rede (${Math.round((1 - wire / raw) * 100)}% menos)`);

  // 6d) Queda de conexão: a vaga fica reservada e o jogador volta com o token
  const myId = s8.started!.id;
  const { code, token } = s8.started!;
  const kills0 = s8.snaps.at(-1)!.players.find((p) => p.id === myId)!.k;
  s8.ws.terminate(); // simula a rede caindo (sem fechamento limpo)
  await new Promise((r) => setTimeout(r, 1500));
  const back = await TestClient.connect();
  const backP = back.waitFor('started');
  back.send({ t: 'join_squad', code, name: '', token, rejoin: true });
  const reSt = await backP;
  assert.equal(reSt.id, myId, 'Deveria voltar para o mesmo jogador');
  const reSnap = (await back.waitFor('snap')).s;
  assert.ok(reSnap.me, 'Deveria receber o próprio estado ao voltar');
  assert.equal(reSnap.players.find((p) => p.id === myId)!.k, kills0, 'Placar deveria ser preservado');
  assert.ok(reSnap.players.filter((p) => !p.bot).length === 1, 'Não pode existir jogador duplicado após reconectar');
  // ainda controla o personagem (o bot que assumiu na queda saiu)
  const moved = await back.walk(1000, 1);
  assert.ok(moved > 3, `Após reconectar o jogador deveria responder aos comandos (${moved.toFixed(2)} m/s)`);
  console.log(`13) Reconexão OK: mesmo id ${reSt.id}, placar preservado, controle devolvido (${moved.toFixed(2)} m/s)`);

  // token inválido com rejoin não entra como jogador novo
  const bad = await TestClient.connect();
  const badErr = bad.waitFor('error');
  bad.send({ t: 'join_squad', code, name: 'X', token: 'token-falso', rejoin: true });
  await badErr;
  bad.close();
  console.log('14) Token inválido recusado sem criar jogador novo');
  back.close();

  // 7) Preferências pela rede: skin aparece para os outros, skin inválida é recusada, cartas da Retomada
  const roomName = `retomada-${Date.now()}`;
  const r1 = await TestClient.connect();
  const r2 = await TestClient.connect();
  const pp1 = r1.waitFor('welcome');
  r1.send({ t: 'join', room: roomName, name: 'Skin1', team: 'T', bots: 0, mode: 'retakes', map: 'vila' });
  const wl1 = await pp1;
  const pp2 = r2.waitFor('welcome');
  r2.send({ t: 'join', room: roomName, name: 'Skin2', team: 'CT', bots: 0, mode: 'retakes', map: 'vila' });
  const wl2 = await pp2;
  const all = ['glock', 'usp', 'p250', 'deagle', 'mac10', 'mp9', 'nova', 'galil', 'famas', 'ssg08', 'ak47', 'm4a1', 'm4a1s', 'sg553', 'aug', 'awp'];
  const spec = 'ouro@0.123@45#3+s-gg,,,';
  r1.send({ t: 'pref', skins: Object.fromEntries(all.map((w) => [w, spec])), gloves: 'g-moto/carmesim@0.2@7', music: 'm-samba', graffiti: 'gr-gg', knife: 'k-karambit/tigre@0.1@9' });
  r2.send({ t: 'pref', skins: Object.fromEntries(all.map((w) => [w, '<script>'])), gloves: 'k-karambit', music: 'm-naoexiste' });
  const seen = await r2.waitFor('snap', (m) => m.s.players.find((p) => p.id === wl1.id)?.sk === spec, 5000);
  const o1 = seen.s.players.find((p) => p.id === wl1.id)!, o2 = seen.s.players.find((p) => p.id === wl2.id)!;
  assert.equal(o2.sk, '', 'Skin inválida deveria ser ignorada');
  assert.equal(o1.gl, 'g-moto/carmesim@0.200@7', 'Luvas deveriam aparecer para os outros');
  assert.equal(o1.mu, 'm-samba', 'Kit de música deveria aparecer para os outros');
  assert.ok(!o2.gl && !o2.mu, 'Faca no lugar de luva e kit inexistente deveriam ser recusados');
  const frz = await r1.waitFor('snap', (m) => m.s.round.phase === 'freeze' && (m.s.me?.cards.length ?? 0) > 1, 8000);
  const want = frz.s.me!.card === 0 ? 1 : 0;
  r1.send({ t: 'card', i: want });
  await r1.waitFor('snap', (m) => m.s.me?.card === want, 3000);
  console.log(`15) Pintura (desgaste, padrão, contador, adesivo), luvas e kit visíveis para o outro jogador, inválidos recusados, carta ${want + 1} de ${frz.s.me!.cards.length} escolhida na Retomada`);
  r1.close(); r2.close();

  // 8) Chat de time e votação (pausa tática) entre dois humanos do mesmo time
  const vRoom = `voto-${Date.now()}`;
  const v1 = await TestClient.connect();
  const v2 = await TestClient.connect();
  const vw1 = v1.waitFor('welcome');
  v1.send({ t: 'join', room: vRoom, name: 'Voto1', team: 'T', bots: 0, mode: 'competitive', map: 'sahel' });
  const vwel = await vw1;
  const vw2 = v2.waitFor('welcome');
  v2.send({ t: 'join', room: vRoom, name: 'Voto2', team: 'T', bots: 0, mode: 'competitive', map: 'sahel' });
  await vw2;
  const gotChat = v2.waitFor('snap', (m) => m.s.ev.some((e) => e.e === 'chat' && e.text === 'vamos B' && e.team), 5000);
  v1.send({ t: 'chat', text: 'vamos B', team: true });
  await gotChat;
  const gotVote = v2.waitFor('snap', (m) => m.s.ev.some((e) => e.e === 'vote' && e.kind === 'timeout'), 5000);
  v1.send({ t: 'vote', kind: 'timeout' });
  await gotVote;
  const passed = v1.waitFor('snap', (m) => m.s.ev.some((e) => e.e === 'voteEnd' && e.pass), 5000);
  v2.send({ t: 'voteCast', yes: true });
  await passed;
  console.log('16) Chat de time entregue ao aliado e votação de pausa tática aprovada pela rede');

  // 9) Espectador: entra pelo código, recebe a partida com atraso e sem jogador próprio
  const sp = await TestClient.connect();
  const spOk = sp.waitFor('spectating', undefined, 4000);
  sp.send({ t: 'spectate', code: vwel.code! });
  const spm = await spOk;
  const t0 = Date.now();
  const first = await sp.waitFor('snap', () => true, 15000);
  const waited = (Date.now() - t0) / 1000;
  assert.equal(first.s.me, null, 'Espectador não deveria ter jogador próprio');
  assert.ok(first.s.players.length >= 2, 'Espectador deveria ver os jogadores');
  assert.ok(waited >= spm.delay - 1, `Transmissão deveria ter atraso (${waited.toFixed(1)} s)`);
  const noSp = await TestClient.connect();
  const noSpErr = noSp.waitFor('error', undefined, 3000);
  noSp.send({ t: 'spectate', code: 'NAOEXISTE' });
  await noSpErr;
  console.log(`17) Espectador recebeu a partida com ${waited.toFixed(1)} s de atraso, sem jogador próprio; código inexistente recusado`);
  sp.close(); noSp.close(); v1.close(); v2.close();

  // 10) Premier: escolha e banimento pela rede (capitão humano no CT, capitão bot no TR) e início no mapa que sobrou
  const pr = await TestClient.connect();
  const prSq = pr.waitFor('squad');
  pr.send({ t: 'create_squad', name: 'Capitao', cfg: { botsPerTeam: 1, mode: 'premier', map: 'sahel', isPrivate: true } });
  await prSq;
  pr.send({ t: 'squad_team', team: 'CT' });
  await pr.waitFor('squad', (m) => m.s.members[0]?.team === 'CT');
  const vetoOpen = pr.waitFor('squad', (m) => !!m.s.veto);
  pr.send({ t: 'squad_start' });
  const vs = (await vetoOpen).s.veto!;
  assert.equal(vs.cap.CT, (await vetoOpen).s.you, 'Quem está sozinho no CT deveria ser o capitão');
  assert.equal(vs.cap.T, 0, 'TR sem humanos: capitão bot');
  const notTurn = pr.waitFor('error', undefined, 3000);
  pr.send({ t: 'squad_team', team: 'T' }); // ignorado durante o veto
  // banir fora da vez gera erro; na vez, bane o primeiro mapa livre
  let banned = 0;
  const prStarted = pr.waitFor('started', undefined, 30000);
  let lastMap = '';
  const onSquad = (st: SquadState) => {
    const v = st.veto;
    if (!v) return;
    if (v.map) lastMap = v.map;
    const turn = v.bans.length < v.order.length ? v.order[v.bans.length] : v.side ? null : v.sidePicker;
    if (turn !== 'CT') return;
    if (!v.map) { const left = v.pool.filter((m) => !v.bans.some((b) => b.map === m)); pr.send({ t: 'veto_ban', map: left[0] }); banned++; }
    else pr.send({ t: 'veto_side', side: 'T' });
  };
  const seenSquads = pr.squads.length;
  const poll = setInterval(() => { for (const st of pr.squads.splice(seenSquads)) onSquad(st); }, 50);
  pr.send({ t: 'veto_ban', map: vs.order[0] === 'CT' ? 'nao_existe' as any : vs.pool[0] });
  await notTurn;
  const prs = await prStarted;
  clearInterval(poll);
  assert.ok(banned >= 2, `O capitão CT deveria ter banido 2 ou 3 mapas (baniu ${banned})`);
  assert.ok(lastMap && prs.map === lastMap, `A partida deveria começar no mapa que sobrou (${lastMap} x ${prs.map})`);
  const prSnap = (await pr.waitFor('snap')).s;
  console.log(`18) Premier: veto 2-2-1 pela rede (capitão bot no TR), ${banned} banimentos do CT, partida em ${prs.map} jogando de ${prSnap.team}`);
  pr.close();

  // 11) Equipamento extra pela rede: no Casual compra machado e injeção; no Competitivo o machado é recusado
  const gx = await TestClient.connect();
  const gxWel = gx.waitFor('welcome');
  gx.send({ t: 'join', room: 'gear-' + Date.now(), name: 'Extra', team: 'CT', bots: 0, mode: 'casual', map: 'sahel' });
  await gxWel;
  await gx.waitFor('snap', (m) => !!m.s.me && m.s.me.canBuy, 15000);
  gx.send({ t: 'buy', item: 'axe' });
  gx.send({ t: 'buy', item: 'health' });
  const gs = (await gx.waitFor('snap', (m) => m.s.me?.st.inv.melee === 'axe' && m.s.me.st.inv.nades.health === 1, 5000)).s;
  const cx = await TestClient.connect();
  const cxWel = cx.waitFor('welcome');
  cx.send({ t: 'join', room: 'gearc-' + Date.now(), name: 'Comp', team: 'CT', bots: 0, mode: 'competitive', map: 'sahel' });
  await cxWel;
  await cx.waitFor('snap', (m) => !!m.s.me && m.s.me.canBuy, 15000);
  const deny = cx.waitFor('snap', (m) => m.s.ev.some((e) => e.e === 'buy' && !e.ok && e.item === 'axe'), 5000);
  cx.send({ t: 'buy', item: 'axe' });
  await deny;
  console.log(`19) Extras pela rede: Casual vendeu machado e injeção (dinheiro restante $${gs.me!.money}); Competitivo recusou o machado`);
  gx.close(); cx.close();

  console.log('TODOS OS TESTES DE SQUAD E MULTIPLAYER PASSARAM!');
  setTimeout(() => process.exit(0), 200);
})().catch((e) => { console.error('ERRO:', e); process.exit(1); });
