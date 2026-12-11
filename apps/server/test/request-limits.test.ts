// 7-3-3 A1/A2: connection admission per address (60) and the per-socket request limit (60 per 10 s, heartbeat pings
// free up to 6 per window, 1008 beyond). The 1013/1008 behaviour, the server-wide cap and the per-type limits are kept.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WebSocket } from 'ws';
import { setup, table, until, waitRoom } from './support/auth-harness.ts';

const open = async (url: string) => { const s = new WebSocket(url); await new Promise((r, j) => { s.once('open', r); s.once('error', j); }); return s; };
const closeOf = (s: WebSocket) => new Promise<[number, string]>(r => s.once('close', (code, reason) => r([code, reason.toString()])));

test('A1 one address: 60 connections are admitted, the 61st is refused 1013 "Too many connections"', async t => {
  const app = await setup(t);
  const sockets: WebSocket[] = [];
  t.after(() => sockets.forEach(s => s.terminate()));
  for (let i = 0; i < 60; i++) sockets.push(await open(app.url));
  await until(() => app.lobby.stats().connections === 60);
  const extra = await open(app.url); sockets.push(extra);
  assert.deepEqual(await closeOf(extra), [1013, 'Too many connections']);
  assert.ok(sockets.slice(0, 60).every(s => s.readyState === WebSocket.OPEN), 'the 60 admitted stay open');
});

test('A1 reconnect of a member while its old socket is still open: admitted with 25+ sockets on the address (was refused at 24)', async t => {
  const app = await setup(t), tb = await table(app, 1, false), guest = tb.all[1];
  const idle: WebSocket[] = [];
  t.after(() => idle.forEach(s => s.terminate()));
  for (let i = 0; i < 30; i++) idle.push(await open(app.url));
  const again = await app.connect(guest.ident);
  again.send({ type: 'currentRoom' });
  assert.equal(((await again.next('joined')) as { playerId: string }).playerId, guest.id);
});

/** Sends one request at a time and waits for its answer (so the pending-queue limit never decides). */
async function one(peer: Awaited<ReturnType<Awaited<ReturnType<typeof setup>>['connect']>>, message: Record<string, unknown>, answer: 'pong' | 'error' | 'requestRejected') {
  peer.send(message);
  await peer.next(answer, () => true, 3000);
}

test('A2 a member: 60 counted requests per 10 s are served, the 61st gets RATE_LIMITED and 1008 "Rate limit"', async t => {
  const app = await setup(t), tb = await table(app, 1, false), who = tb.all[1].peer; // join + requestSeat = 2 counted
  for (let i = 0; i < 58; i++) await one(who, { type: 'nope' }, 'error');
  assert.equal(who.socket.readyState, WebSocket.OPEN, 'open at 60');
  who.send({ type: 'nope' });
  const limited = await who.next('error', m => m.type === 'error' && m.code === 'RATE_LIMITED', 3000);
  assert.equal(limited.type, 'error');
  assert.equal(await who.closed(3000), 1008); assert.equal(who.closeReason, 'Rate limit');
});

test('A2 heartbeat pings (up to 6 per window) are not counted: 6 pings + 58 requests stay open, the next request closes', async t => {
  const app = await setup(t), tb = await table(app, 1, false), who = tb.all[1].peer; // 2 counted
  for (let i = 0; i < 6; i++) await one(who, { type: 'ping', id: 100 + i }, 'pong');
  for (let i = 0; i < 58; i++) await one(who, { type: 'nope' }, 'error');
  assert.equal(who.socket.readyState, WebSocket.OPEN, '6 pings + 60 counted requests');
  who.send({ type: 'nope' });
  assert.equal(await who.closed(3000), 1008);
});

test('A2 heartbeat abuse: pings past the free 6 count like any request, so a ping flood still ends in 1008', async t => {
  const app = await setup(t), tb = await table(app, 1, false), who = tb.all[1].peer; // 2 counted
  let pings = 0;
  while (who.socket.readyState === WebSocket.OPEN && pings < 200) {
    who.send({ type: 'ping', id: ++pings });
    await Promise.race([who.next('pong', () => true, 3000), who.closed(3000)]).catch(() => {});
  }
  assert.equal(who.closeCode, 1008);
  assert.equal(pings, 6 + 58 + 1, 'free 6, then 58 more fill the 60, the next one is over');
});

test('A2 a malformed message is never a heartbeat: pings with a bad id count', async t => {
  const app = await setup(t), tb = await table(app, 1, false), who = tb.all[1].peer; // 2 counted
  for (let i = 0; i < 58; i++) await one(who, { type: 'ping', id: -1 }, 'error');
  assert.equal(who.socket.readyState, WebSocket.OPEN);
  who.send({ type: 'ping', id: -1 });
  assert.equal(await who.closed(3000), 1008);
});

test('A2 normal card taps: 55 show/hide taps at 10/s (under the 12/s cap) keep the connection (closed at the 29th before)', async t => {
  const app = await setup(t), tb = await table(app, 2, true), who = tb.bystander.peer;
  for (let i = 0; i < 55; i++) { who.send({ type: 'setShownCards', handId: tb.hand!.id, indexes: [0], shown: i % 2 === 0 }); await new Promise(r => setTimeout(r, 100)); }
  await who.next('pong', () => true, 50).catch(() => {});
  who.send({ type: 'ping', id: 1 }); await who.next('pong', () => true, 3000);
  assert.equal(who.closeCode, undefined, 'still connected');
});

test('A2 a host approving quickly: 5 seat approvals + 34 more host requests in a few seconds (41 > the old 30) keep the host connected', async t => {
  const app = await setup(t), tb = await table(app, 5, false); // 6 seated (default room size); host: create + requestSeat + 5 approvals = 7
  for (let i = 0; i < 34; i++) await one(tb.host, { type: 'resolveSeatRequest', requestId: 'already-handled-' + i, approve: true }, 'error');
  assert.equal(tb.host.closeCode, undefined);
  tb.host.send({ type: 'startHand', previousHandId: null });
  await waitRoom(tb.host, r => !!r.holdem && r.holdem.street !== 'complete', 3000);
});
