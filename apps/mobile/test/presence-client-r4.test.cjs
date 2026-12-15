// 9-1 R4 (Codex R3-02) presence client: the server's full invite list after an auth gap replaces the cards (a card not
// in it is gone, valid ones stay, an already expired one is not restored); a list from an old socket, from before
// registration, or after an account change is never applied.
const { test } = require('node:test');
const assert = require('node:assert/strict');

class FakeSocket {
  static OPEN = 1; static all = [];
  constructor(url) { this.url = url; this.readyState = 0; this.sent = []; FakeSocket.all.push(this); }
  send(text) { this.sent.push(JSON.parse(text)); }
  close() { this.readyState = 3; }
  open() { this.readyState = 1; this.onopen?.(); }
  receive(message) { this.onmessage?.({ data: JSON.stringify(message) }); }
}
globalThis.WebSocket = FakeSocket;
const { PresenceClient } = require('../src/services/presenceClient.ts');
const flush = () => new Promise(resolve => setImmediate(resolve));
const card = (id, life = 60_000) => ({ id, fromId: 'f-' + id, fromNickname: 'N' + id, expiresAt: 1_000 + life, serverNow: 1_000 });
async function registered(t) {
  FakeSocket.all = [];
  const c = new PresenceClient('ws://server.test/lobby', async () => 'token-1', () => {}, undefined, { retryMs: [5], heartbeatMs: 1e9 });
  c.start(); const socket = FakeSocket.all.at(-1); socket.open(); await flush();
  socket.receive({ type: 'friendPresence', statuses: {}, full: true });
  t.after(() => c.dispose());
  return { c, socket, ids: () => c.state.invites.map(i => i.id).sort() };
}

test('R4: the list replaces the cards: 0, 1 and several valid; partly cancelled keeps the rest; until from the server lifetime', async t => {
  const r = await registered(t);
  for (const id of ['a', 'b', 'c']) r.socket.receive({ type: 'gameInvite', invite: card(id) });
  r.socket.receive({ type: 'inviteList', invites: [card('a'), card('c')] });
  assert.deepEqual(r.ids(), ['a', 'c'], 'b was cancelled during the gap');
  const until = r.c.state.invites[0].until;
  assert.ok(until > Date.now() + 59_000 && until <= Date.now() + 60_000);
  r.socket.receive({ type: 'inviteList', invites: [card('c')] });
  assert.deepEqual(r.ids(), ['c']);
  r.socket.receive({ type: 'inviteList', invites: [] });
  assert.deepEqual(r.ids(), [], 'no open invite: an empty list');
  r.socket.receive({ type: 'gameInvite', invite: card('d') });
  assert.deepEqual(r.ids(), ['d'], 'a new invite after the list still arrives as before');
  r.c.dispose();
});

test('R4: an already expired invite is not restored; a card answered meanwhile can be answered again only if still listed', async t => {
  const r = await registered(t);
  r.socket.receive({ type: 'gameInvite', invite: card('x') });
  r.socket.receive({ type: 'gameInvite', invite: card('y') });
  assert.equal(r.c.respond('x', false), true); await flush();
  r.socket.receive({ type: 'inviteList', invites: [card('y'), card('z', 0)] });
  assert.deepEqual(r.ids(), ['y'], 'x gone, z already past its lifetime');
  r.socket.receive({ type: 'gameInvite', invite: card('x') }); // (the server sends this only for a new invite)
  assert.equal(r.c.respond('x', false), true, 'its pending answer was cleared with the card');
  r.c.dispose();
});

test('R4: a list before registration, from a replaced socket, or after an account change (stop/start) is not applied', async t => {
  FakeSocket.all = [];
  const c = new PresenceClient('ws://server.test/lobby', async () => 'token-1', () => {}, undefined, { retryMs: [5], heartbeatMs: 1e9 });
  t.after(() => c.dispose());
  c.start(); const first = FakeSocket.all.at(-1); first.open(); await flush();
  first.receive({ type: 'inviteList', invites: [card('early')] });
  first.receive({ type: 'friendPresence', statuses: {}, full: true });
  assert.deepEqual(c.state.invites, [], 'registration starts with no cards');
  c.stop(); c.start(); // account change
  const second = FakeSocket.all.at(-1); second.open(); await flush();
  second.receive({ type: 'friendPresence', statuses: {}, full: true });
  second.receive({ type: 'gameInvite', invite: card('now') });
  first.receive({ type: 'inviteList', invites: [card('old')] });
  first.receive({ type: 'gameInvite', invite: card('old2') });
  assert.deepEqual(c.state.invites.map(i => i.id), ['now'], 'the previous socket\'s late frames change nothing');
  c.dispose();
});
