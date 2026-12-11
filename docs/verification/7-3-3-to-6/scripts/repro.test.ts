// 7-3-3~7-3-6 minimal reproductions on the current source (investigation only; product and test code untouched).
// Run from the repo root: node --test docs/verification/7-3-3-to-6/scripts/repro.test.ts
// Fake identities and fake markers only. No real service is contacted (auth goes to the in-process SupabaseFake).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from '../../../../apps/server/node_modules/ws/wrapper.mjs';
import { setup, table, identity, sleep, until, waitRoom } from '../../../../apps/server/test/support/auth-harness.ts';
import { setup as seatSetup, table as seatTable } from '../../../../apps/server/test/support/seat-harness.ts';
import { HoldemHand } from '../../../../apps/server/src/holdem/hand.ts';

// ---- 7-3-3 rate limit: the per-socket cap (30 messages / 10 s) closes the connection, whatever the message type ----
test('RL-1 card show/hide taps at 4/s (under the 12/s show cap): the 31st message in 10 s closes the socket 1008', async t => {
  const app = await setup(t), tb = await table(app, 2, true), who = tb.bystander;
  const started = Date.now();
  let sent = 0;
  while (who.peer.closeCode === undefined && sent < 40) {
    who.peer.send({ type: 'setShownCards', handId: tb.hand!.id, indexes: [0], shown: sent % 2 === 0 }); sent++;
    await sleep(250);
  }
  const code = await who.peer.closed(3000);
  t.diagnostic(`closed ${code} "${who.peer.closeReason}" after ${sent} taps in ${Date.now() - started} ms`);
  assert.equal(code, 1008); assert.equal(who.peer.closeReason, 'Rate limit');
  assert.ok(sent <= 31 + 2, 'closed at the 31st counted message');
  // The seat is kept (ordinary offline path), so the app's reconnect gets it back.
  const seen = tb.host.lastRoom!.players.find(p => p.id === who.id)!;
  await until(() => tb.host.lastRoom!.players.find(p => p.id === who.id)?.connected === false);
  assert.notEqual(seen.seat, null);
});

test('RL-2 rejected and heartbeat messages count too: 29 pings + 2 rejected chats close the socket', async t => {
  const app = await setup(t), tb = await table(app, 1, false), who = tb.all[1];
  for (let i = 0; i < 29; i++) who.peer.send({ type: 'ping', id: i });
  who.peer.send({ type: 'chat', text: 'x' }); who.peer.send({ type: 'chat', text: 'y' }); who.peer.send({ type: 'chat', text: 'z' });
  const code = await who.peer.closed(3000); t.diagnostic(`closed ${code} "${who.peer.closeReason}"`); assert.equal(code, 1008);
});

// ---- 7-3-3 connection admission: default 24 per IP, counted before a reconnect can replace its own old socket ----
test('CONN-1 a member reconnecting while its old socket is still open is refused when the IP holds 24 sockets', async t => {
  const app = await setup(t), tb = await table(app, 1, false), guest = tb.all[1];
  // 2 members joined + 22 more sockets from the same address = 24 (e.g. the same Wi-Fi, or old sockets after a network
  // blip that the server only drops on its 15 s ping cycle, 15-30 s).
  const idle: WebSocket[] = [];
  for (let i = 0; i < 22; i++) { const s = new WebSocket(app.url); idle.push(s); await new Promise(r => s.once('open', r)); }
  t.after(() => idle.forEach(s => s.terminate()));
  const again = await app.connect(guest.ident);
  again.send({ type: 'currentRoom' });
  const code = await again.closed(3000);
  t.diagnostic(`reconnect closed ${code} "${again.closeReason}"; old socket still open: ${guest.peer.socket.readyState === WebSocket.OPEN}`);
  assert.equal(code, 1013); assert.equal(again.closeReason, 'Too many connections');
  // Once one old socket goes away, the same reconnect is admitted and takes its seat back.
  idle.pop()!.close(); await sleep(50);
  const third = await app.connect(guest.ident); third.send({ type: 'currentRoom' });
  await third.next('joined');
});

// ---- 7-3-5 host absence: host-only functions wait until the host's membership expires ----
test('HOST-1 an offline host keeps the role until its membership expires; then the first connected member is host', async t => {
  const retention = 1500;
  const app = await setup(t, { seatRetentionMs: retention, seatHoldMs: retention }), tb = await table(app, 1, false);
  const extra = app.fake.register(identity(9));
  const late = await app.connect(extra);
  late.send({ type: 'join', code: tb.code, nickname: 'L' }); const joined = await late.next('joined') as any;
  late.send({ type: 'requestSeat', seat: 5 });
  await waitRoom(tb.all[1].peer, r => r.seatRequests?.some(q => q.playerId === joined.playerId) ?? false);
  const offlineAt = Date.now();
  tb.host.socket.terminate();
  const guest = tb.all[1].peer;
  await waitRoom(guest, r => r.players.find(p => p.id === tb.hostId)?.connected === false);
  assert.equal(guest.lastRoom!.hostId, tb.hostId, 'still the offline host');
  // Nobody else can approve the pending seat request meanwhile (host-only).
  const pending = guest.lastRoom!.seatRequests!.find(q => q.playerId === joined.playerId)!;
  guest.send({ type: 'resolveSeatRequest', requestId: pending.id, approve: true });
  await sleep(150);
  assert.equal(guest.lastRoom!.players.find(p => p.id === joined.playerId)!.seat, null, 'not seated without the host');
  const moved = await waitRoom(guest, r => r.hostId !== tb.hostId, retention + 2000);
  const blockedMs = Date.now() - offlineAt;
  t.diagnostic(`host moved to ${moved.hostId === tb.all[1].id ? 'the first connected member' : moved.hostId} after ${blockedMs} ms (retention ${retention} ms)`);
  assert.equal(moved.hostId, tb.all[1].id);
  assert.ok(moved.seatRequests?.some(q => q.id === pending.id), 'the pending request survives the handover');
  guest.send({ type: 'resolveSeatRequest', requestId: pending.id, approve: true });
  await waitRoom(guest, r => r.players.find(p => p.id === joined.playerId)?.seat === 5);
});

// ---- 7-3-6 FT-BUG-032: room_error forwards raw exception text (Codex R723-C04 method, fake markers) ----
const markers = ['eyJhbGciOiJIUzI1NiJ9.FAKE_PAYLOAD.FAKE_SIG', 'Bearer FAKE_ACCESS_TOKEN', 'refresh_token=FAKE_REFRESH', 'fake.user@example.invalid'];
test('LOG-1 room_error.errorMessage still carries injected token/email text (unchanged since 1eff37c)', async t => {
  const lines: string[] = []; t.mock.method(console, 'error', (s: unknown) => lines.push(String(s)));
  const app = await seatSetup(t, { turnMs: 30 }); const game = await seatTable(app);
  t.mock.method(HoldemHand.prototype, 'timeout', function () { throw Error('upstream failed: ' + markers.join(' ')); });
  game.host.send({ type: 'startHand', previousHandId: null });
  await game.host.next('error', m => m.type === 'error' && (m as any).code === 'GAME_ERROR', 3000);
  const line = lines.find(s => s.includes('room_error'))!;
  assert.ok(line);
  const leaked = markers.filter(m => line.includes(m));
  const entry = JSON.parse(line);
  t.diagnostic(`room_error fields: ${Object.keys(entry).join(',')}; leaked markers: ${leaked.length}/${markers.length}`);
  assert.ok(leaked.length > 0, 'raw exception text reaches the log');
  // The diagnostic fields FT-BUG-027 needs are there and do not depend on the message text.
  for (const k of ['where', 'reason', 'roomRef', 'errorName']) assert.ok(k in entry, k);
});
