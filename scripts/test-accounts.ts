// Teste das contas: JSON store, PgStore (pg-mem), API HTTP, Elo e abandono.
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newDb } from 'pg-mem';
import * as A from '../server/accounts';

let fail = 0;
const ok = (c: unknown, m: string) => { console.log(c ? 'OK  ' : 'FAIL', m); if (!c) fail++; };

// ---- JSON
const dir = mkdtempSync(join(tmpdir(), 'acc-'));
await A.initAccounts({ dir });
const r1 = await A.register('Pedro', 'segredo1');
ok(typeof r1 !== 'string', 'registro');
ok(await A.register('pedro', 'xxxxxxx') === 'Esse nome já tem conta', 'nome duplicado (case-insensitive)');
ok(typeof await A.register('ab', '123456') === 'string', 'nome curto rejeitado');
ok(typeof await A.register('Zé <b>', '123456') === 'string', 'nome com < rejeitado');
ok(typeof await A.register('Ana', '123') === 'string', 'senha curta rejeitada');
ok(await A.login('Pedro', 'errada') === 'Nome ou senha incorretos', 'senha errada');
ok(await A.login('Ninguem', 'x') === 'Nome ou senha incorretos', 'conta inexistente');
const l = await A.login('PEDRO', 'segredo1');
ok(typeof l !== 'string', 'login');
if (typeof r1 === 'string' || typeof l === 'string') process.exit(1);
ok(A.accountByToken(l.token) === r1.a, 'token resolve a conta');
ok(A.accountByToken('lixo-qualquer-123') === null, 'token inválido');
A.logout(r1.a, l.token);
ok(A.accountByToken(l.token) === null, 'logout invalida token');
ok(!JSON.stringify(r1.a.tokens).includes(r1.token), 'token guardado só como hash');
const b = await A.register('Bia', 'segredo2'); if (typeof b === 'string') process.exit(1);
const c = await A.register('Caio', 'segredo3'); if (typeof c === 'string') process.exit(1);
const st = (id: number, k: number) => ({ id, n: '', tm: 'T' as const, bot: false, k, d: 5, a: 2, adr: 80, hs: 50, mvp: 1, ud: 0, ef: 0, fk: 0, pts: 0 });
// Pedro (T) vence Bia+Caio (CT)
const res = A.recordMatch('competitive', 'sahel', 'T', [
  { account: r1.a, team: 'T', stat: st(1, 20) },
  { account: b.a, team: 'CT', stat: st(2, 10) },
  { account: c.a, team: 'CT', stat: st(3, 8) },
], 16);
ok(res.get('pedro')!.delta === 24 && res.get('bia')!.delta === -24, `Elo calibração K=48: ${res.get('pedro')!.delta}/${res.get('bia')!.delta}`);
ok(r1.a.wins === 1 && b.a.losses === 1 && r1.a.kills === 20 && r1.a.hs === 10 && r1.a.rounds === 16 && r1.a.dmg === 1280, 'estatísticas somadas');
ok(r1.a.points === 150 + Math.min(300, 20 + 60 + 2 + 50), `pontos da partida (${r1.a.points})`);
ok(r1.a.history[0].result === 'V' && r1.a.history[0].delta === 24, 'histórico');
// casual não mexe no rating
const before = r1.a.rating;
const rc = A.recordMatch('casual', 'sahel', 'CT', [{ account: r1.a, team: 'T', stat: st(1, 3) }, { account: b.a, team: 'CT', stat: st(2, 3) }], 10);
ok(r1.a.rating === before && !rc.get('pedro')!.ranked, 'casual não vale rating');
// competitivo só com conta de um lado também não
A.recordMatch('competitive', 'sahel', 'T', [{ account: r1.a, team: 'T', stat: st(1, 30) }], 13);
ok(r1.a.rating === before, 'contra bots/convidados não vale rating');
// mata-mata: vence o 1º do pódio
A.recordMatch('deathmatch', 'sahel', 'draw', [{ account: b.a, team: 'T', stat: st(2, 30) }], 1, new Map([['bia', 1]]));
ok(b.a.history[0].result === 'V', 'mata-mata: 1º lugar conta como vitória');
// abandono
const m1 = A.penalizeAbandon(c.a), m2 = A.penalizeAbandon(c.a);
ok(m1 === 5 && m2 === 10 && A.cooldownLeft(c.a) > 9 * 60_000, `abandono escalonado ${m1}/${m2} min`);
ok(A.leaderboard()[0].name === 'Pedro', 'ranking ordena por rating');
ok(A.publicProfile(r1.a).hs === 51 && !('hash' in A.publicProfile(r1.a)), `perfil público (hs% ${A.publicProfile(r1.a).hs}) sem segredos`);
await A.flushAccounts();
const saved = JSON.parse(readFileSync(join(dir, 'accounts.json'), 'utf8'));
ok(saved.length === 3, 'arquivo JSON gravado');
await A.initAccounts({ dir });
ok(A.accountByToken(r1.token)?.name === 'Pedro' && Math.round(A.accountByToken(r1.token)!.rating) === 1024, 'recarrega do disco com token válido');

// ---- Postgres (pg-mem)
const db = newDb({ noAstCoverageCheck: true });
const { Pool } = db.adapters.createPg();
const pool = new Pool();
await A.initAccounts({ pool });
const pr = await A.register('Gui', 'segredo9'); if (typeof pr === 'string') process.exit(1);
A.recordMatch('wingman', 'vila', 'CT', [{ account: pr.a, team: 'CT', stat: st(1, 9) }], 9);
await A.flushAccounts();
await A.initAccounts({ pool });
const back = A.accountByToken(pr.token);
ok(back?.name === 'Gui' && back.kills === 9 && back.matches === 1, 'Postgres: grava e recarrega');
A.recordMatch('wingman', 'vila', 'T', [{ account: back!, team: 'CT', stat: st(1, 4) }], 9);
await A.flushAccounts();
await A.initAccounts({ pool });
ok(A.accountByToken(pr.token)?.kills === 13, 'Postgres: upsert atualiza');

// ---- HTTP
const srv = createServer((req, res) => { void A.handleApi(req, res, (req.url ?? '').split('?')[0]); });
await new Promise<void>((r) => srv.listen(0, r));
const base = `http://127.0.0.1:${(srv.address() as any).port}`;
const call = async (method: string, path: string, body?: unknown, token?: string) => {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { code: r.status, j: await r.json() as any };
};
const reg = await call('POST', '/api/register', { name: 'Duda', password: 'senha123' });
ok(reg.code === 200 && reg.j.token && reg.j.profile.points === 150, 'API register');
const tk = reg.j.token;
ok((await call('GET', '/api/me')).code === 401, 'API me sem token = 401');
ok((await call('GET', '/api/me', undefined, tk)).j.name === 'Duda', 'API me');
const buy = await call('POST', '/api/skins/buy', { skin: 'bogus' }, tk);
ok(buy.code === 400, 'skin inválida');
const { SKINS } = await import('../src/shared/skins');
const cheap = SKINS.filter((s) => s.price <= 150).sort((a, b) => a.price - b.price)[0];
const bought = await call('POST', '/api/skins/buy', { skin: cheap.id }, tk);
ok(bought.code === 200 && bought.j.owned.includes(cheap.id) && bought.j.points === 150 - cheap.price, `compra skin ${cheap.id}`);
ok((await call('POST', '/api/skins/buy', { skin: cheap.id }, tk)).code === 400, 'não compra 2x');
const exp = SKINS.find((s) => s.price > 1000)!;
ok((await call('POST', '/api/skins/buy', { skin: exp.id }, tk)).j.error === 'Pontos insuficientes', 'sem pontos');
ok((await call('POST', '/api/skins/equip', { weapon: 'ak', skin: exp.id }, tk)).code === 400, 'não equipa skin que não tem');
const wpn = Object.keys((await import('../src/shared/weapons')).WEAPONS)[0];
const eq = await call('POST', '/api/skins/equip', { weapon: wpn, skin: cheap.id }, tk);
ok(eq.code === 200 && eq.j.equip[wpn] === cheap.id, 'equipa');
const cl1 = await call('POST', '/api/claim-offline', { points: 250 }, tk);
const cl2 = await call('POST', '/api/claim-offline', { points: 250 }, tk);
ok(cl1.j.got === 250 && cl2.j.got === 50 && cl2.j.left === 0, `teto diário offline ${cl1.j.got}+${cl2.j.got}`);
ok((await call('GET', '/api/leaderboard')).j.top.length >= 1, 'API leaderboard');
const prof = await call('GET', '/api/profile/gui');
ok(prof.code === 200 && prof.j.name === 'Gui' && prof.j.points === undefined && prof.j.owned === undefined, 'perfil público sem carteira');
ok((await call('GET', '/api/profile/naoexiste')).code === 404, 'perfil 404');
let limitedHit = false;
for (let i = 0; i < 15; i++) if ((await call('POST', '/api/login', { name: 'x', password: 'y' })).code === 429) limitedHit = true;
ok(limitedHit, 'limite de tentativas de login');
ok((await call('POST', '/api/logout', {}, tk)).code === 200 && (await call('GET', '/api/me', undefined, tk)).code === 401, 'API logout');
srv.close();

// ---- WebSocket: partida ranqueada de verdade no servidor
const { attachGameServer, _roomsForTest } = await import('../server/rooms');
const { default: WebSocket } = await import('ws');
await A.initAccounts({ dir: mkdtempSync(join(tmpdir(), 'acc-ws-')) });
const gs = createServer((req, res) => { void A.handleApi(req, res, (req.url ?? '').split('?')[0]); });
attachGameServer(gs);
await new Promise<void>((r) => gs.listen(0, r));
const port = (gs.address() as any).port;
const tA = (await A.register('Ana', 'senha123') as any).token, tB = (await A.register('Beto', 'senha123') as any).token;
type M = any;
function wsClient() {
  return new Promise<{ ws: InstanceType<typeof WebSocket>; msgs: M[]; wait: (f: (m: M) => boolean, ms?: number) => Promise<M> }>((res) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const msgs: M[] = [];
    const waiters: [(m: M) => boolean, (m: M) => void][] = [];
    ws.on('message', (raw) => { const m = JSON.parse(String(raw)); msgs.push(m); for (const w of waiters.slice()) if (w[0](m)) { waiters.splice(waiters.indexOf(w), 1); w[1](m); } });
    const wait = (f: (m: M) => boolean, ms = 4000) => new Promise<M>((ok, no) => {
      const hit = msgs.find(f); if (hit) return ok(hit);
      const t = setTimeout(() => no(new Error('timeout')), ms);
      waiters.push([f, (m) => { clearTimeout(t); ok(m); }]);
    });
    ws.once('open', () => res({ ws, msgs, wait }));
  });
}
const join1 = async (room: string, name: string, team: string, mode: string, auth?: string) => {
  const c = await wsClient();
  c.ws.send(JSON.stringify({ t: 'join', room, name, team, bots: 1, mode, map: 'sahel', auth }));
  const m = await c.wait((x) => x.t === 'welcome' || x.t === 'error');
  return { c, m };
};
const a1 = await join1('rk', 'Falso', 'T', 'wingman', tA);
const b1 = await join1('rk', 'Qualquer', 'CT', 'wingman', tB);
ok(a1.m.t === 'welcome' && b1.m.t === 'welcome', 'contas entram na sala ranqueada');
const room = _roomsForTest.get(a1.m.code) as any;
const pA = room.match.players.get(a1.m.id), pB = room.match.players.get(b1.m.id);
ok(pA.name === 'Ana' && pB.name === 'Beto', `nome vem da conta (${pA.name}/${pB.name})`);
const dup = await join1('rk', 'x', 'T', 'wingman', tA);
ok(dup.m.t === 'error' && /já está/.test(dup.m.msg), 'mesma conta duas vezes na sala recusada');
const guest = await join1('rk', 'ana', 'T', 'wingman');
ok(guest.m.t === 'welcome' && room.match.players.get(guest.m.id).name === 'ana~', 'convidado não usa nome de conta');
guest.c.ws.close();
a1.c.ws.send(JSON.stringify({ t: 'pref', skins: { ak47: SKINS[SKINS.length - 1].id } }));
await new Promise((r) => setTimeout(r, 150));
ok(!pA.skins?.ak47, 'skin não comprada é ignorada para conta');
ok(room.isRated(), 'sala com contas nos dois times é ranqueada');
room.match.phase = 'over';
room.match.broadcast({ e: 'matchEnd', win: 'T', stats: room.match.matchStats(), hist: [] });
const accA = await a1.c.wait((x) => x.t === 'account'), accB = await b1.c.wait((x) => x.t === 'account');
ok(accA.ranked && accA.delta === 24 && accB.delta === -24 && accA.rating === 1024, `fim de partida: Elo ${accA.delta}/${accB.delta}`);
ok(accA.pts >= 70 && accA.points === 150 + accA.pts, `pontos creditados (${accA.pts})`);
a1.c.ws.close(); b1.c.ws.close();

// abandono: sai no meio, a vaga expira (60 s) e leva punição
const a2 = await join1('rk2', 'x', 'T', 'competitive', tA);
const b2 = await join1('rk2', 'x', 'CT', 'competitive', tB);
const room2 = _roomsForTest.get(a2.m.code) as any;
const anaAcc = A.accountByToken(tA)!;
const r0 = anaAcc.rating;
a2.c.ws.close();
await new Promise((r) => setTimeout(r, 200));
ok(A.cooldownLeft(anaAcc) === 0, 'queda de conexão ainda não pune (prazo de reconexão)');
room2.expireAway(Date.now() + 61_000);
ok(A.cooldownLeft(anaAcc) > 4 * 60_000 && anaAcc.rating === r0 - 25, `abandono: -25 e suspensão (${Math.round(A.cooldownLeft(anaAcc) / 60000)} min)`);
const back2 = await join1('rk2', 'x', 'T', 'competitive', tA);
ok(back2.m.t === 'error' && /suspenso/.test(back2.m.msg), 'suspenso não entra em ranqueada');
const casual = await join1('cas', 'x', 'T', 'casual', tA);
ok(casual.m.t === 'welcome', 'suspenso ainda joga casual');
// expulso por votação não é abandono
const before2 = A.accountByToken(tB)!.rating;
room2.removeClient(room2.clients.find((c: any) => c.account?.name === 'Beto'), false);
ok(A.accountByToken(tB)!.rating === before2, 'expulsão por votação não pune');
for (const c of [b2, back2, casual]) c.c.ws.close();
gs.close();
console.log(fail ? `${fail} FALHAS` : 'TUDO OK');
process.exit(fail ? 1 : 0);
