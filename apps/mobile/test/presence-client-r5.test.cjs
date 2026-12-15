// 9-1 R5 (Codex R4-01) presence client: an answer the server may have refused unprocessed (an error frame came after it)
// is released only by the server's list still holding that invite; an answer on its way stays (no double answer);
// cancelled or expired cards are not restored; one list request per error (no loop, no timer, no automatic answer).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

class FakeSocket {
  static OPEN = 1; static all = [];
  constructor(url) { this.url = url; this.readyState = 0; this.sent = []; FakeSocket.all.push(this); }
  send(text) { this.sent.push(JSON.parse(text)); }
  close() { this.readyState = 3; }
  open() { this.readyState = 1; this.onopen?.(); }
  receive(message) { this.onmessage?.({ data: JSON.stringify(message) }); }
  drop(code = 1006) { this.readyState = 3; this.onclose?.({ code }); }
}
globalThis.WebSocket = FakeSocket;
const { PresenceClient } = require('../src/services/presenceClient.ts');
const flush = () => new Promise(resolve => setImmediate(resolve));
const card = (id, life = 60_000) => ({ id, fromId: 'f-' + id, fromNickname: 'N' + id, expiresAt: 1_000 + life, serverNow: 1_000 });
const authError = { type: 'error', code: 'AUTH_UNAVAILABLE', message: 'x', recoverable: true };
async function registered(t, ...ids) {
  FakeSocket.all = [];
  const answers = [];
  const c = new PresenceClient('ws://server.test/lobby', async () => 'token-1', () => {}, undefined, { retryMs: [5], heartbeatMs: 1e9 });
  c.onAnswer = a => answers.push(a);
  t.after(() => c.dispose());
  c.start(); const socket = FakeSocket.all.at(-1); socket.open(); await flush();
  socket.receive({ type: 'friendPresence', statuses: {}, full: true });
  for (const id of ids) socket.receive({ type: 'gameInvite', invite: card(id) });
  const sent = type => socket.sent.filter(m => m.type === type);
  return { c, socket, answers, sent };
}

for (const accept of [true, false]) {
  test(`R5: ${accept ? 'accept' : 'decline'} refused by an auth error → one list request → the still-open invite can be answered again (no automatic answer)`, async t => {
    const r = await registered(t, 'x');
    assert.equal(r.c.respond('x', accept), true); await flush();
    assert.deepEqual(r.c.state.answering, ['x']);
    assert.equal(r.c.respond('x', accept), false, 'double tap: nothing');
    r.socket.receive(authError); await flush();
    assert.equal(r.sent('presence').length, 2, 'registration + one list request');
    assert.deepEqual(r.c.state.answering, ['x'], 'still waiting until the server says');
    r.socket.receive({ type: 'inviteList', invites: [card('x')] });
    assert.deepEqual(r.c.state.answering, []);
    assert.deepEqual(r.c.state.invites.map(i => i.id), ['x']);
    assert.equal(r.sent('inviteResponse').length, 1, 'not resent by itself');
    assert.equal(r.c.respond('x', accept), true); await flush();
    assert.deepEqual(r.sent('inviteResponse').map(m => m.accept), [accept, accept]);
    r.socket.receive({ type: 'inviteAnswer', inviteId: 'x', outcome: accept ? 'join' : 'declined' });
    assert.deepEqual(r.answers.map(a => a.outcome), [accept ? 'join' : 'declined']);
    assert.deepEqual(r.c.state.answering, []);
  });
}

test('R5: an answer on its way (no error since it was sent) stays waiting through a list that still holds it', async t => {
  const r = await registered(t, 'x', 'y');
  r.c.respond('x', true); await flush();
  r.socket.receive({ type: 'inviteList', invites: [card('x'), card('y')] }); // e.g. a recovery list generated before it was handled
  assert.deepEqual(r.c.state.answering, ['x']);
  assert.equal(r.c.respond('x', true), false, 'no double answer');
  r.socket.receive(authError); await flush(); // an error that came after: the next list decides
  r.c.respond('y', false); await flush(); // sent after the error: not covered by it
  r.socket.receive({ type: 'inviteList', invites: [card('x'), card('y')] });
  assert.deepEqual(r.c.state.answering, ['y'], 'x released (refused), y still on its way');
});

test('R5: refused, then cancelled or expired → not restored; only the still-open one is answerable', async t => {
  const r = await registered(t, 'gone', 'old', 'kept');
  for (const id of ['gone', 'old', 'kept']) r.c.respond(id, true);
  await flush();
  r.socket.receive(authError); await flush();
  r.socket.receive({ type: 'inviteList', invites: [card('kept'), card('old', 0)] });
  assert.deepEqual(r.c.state.invites.map(i => i.id), ['kept'], 'cancelled one gone, expired one not restored');
  assert.deepEqual(r.c.state.answering, []);
  assert.equal(r.c.respond('kept', true), true);
});

test('R5: one list request per error, at most one outstanding (no loop); late frames of a replaced socket change nothing', async t => {
  const r = await registered(t, 'x');
  r.c.respond('x', true); await flush();
  r.socket.receive(authError); await flush();
  r.socket.receive(authError); await flush(); // the list request's own error: no new request
  assert.equal(r.sent('presence').length, 2);
  r.socket.receive(authError); await flush(); // a later error may ask once more
  assert.equal(r.sent('presence').length, 3);
  // Reconnect: everything waiting is cleared with the socket; the old socket's frames are ignored.
  const old = r.socket;
  old.drop();
  assert.deepEqual(r.c.state.answering, []);
  await new Promise(resolve => setTimeout(resolve, 20));
  const next = FakeSocket.all.at(-1); next.open(); await flush();
  next.receive({ type: 'friendPresence', statuses: {}, full: true });
  next.receive({ type: 'gameInvite', invite: card('x') });
  r.c.respond('x', true); await flush();
  old.receive(authError); old.receive({ type: 'inviteList', invites: [card('x')] });
  assert.deepEqual(r.c.state.answering, ['x'], 'not released by the previous socket');
});

test('R5: the invite card waits exactly while the connection waits (no separate local flag); design unchanged', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/components/GameInviteDialog.tsx'), 'utf8');
  assert.match(src, /const busy = presence\.answering\.includes\(invite\.id\)/);
  assert.doesNotMatch(src, /useState/);
  assert.match(src, /title="거절" disabled=\{busy\}/); assert.match(src, /title="수락" disabled=\{busy\}/);
});
