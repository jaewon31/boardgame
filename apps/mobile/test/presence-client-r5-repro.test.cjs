// 9-1 R5 (Codex R4-01) behaviour-only repro, independent of the R5 state field: valid card, accept/decline, an auth
// error that keeps the connection, then the server's list still holding the card → a second answer can be sent.
const { test } = require('node:test');
const assert = require('node:assert/strict');
class FakeSocket {
  static OPEN = 1; static all = [];
  constructor() { this.readyState = 0; this.sent = []; FakeSocket.all.push(this); }
  send(text) { this.sent.push(JSON.parse(text)); }
  close() { this.readyState = 3; }
  receive(message) { this.onmessage?.({ data: JSON.stringify(message) }); }
}
globalThis.WebSocket = FakeSocket;
const { PresenceClient } = require('../src/services/presenceClient.ts');
const flush = () => new Promise(resolve => setImmediate(resolve));
const card = { id: 'x', fromId: 'f', fromNickname: 'N', expiresAt: 61_000, serverNow: 1_000 };
for (const accept of [true, false]) test(`R5 repro: ${accept ? 'accept' : 'decline'} refused by AUTH_UNAVAILABLE, the list still holds the card → answerable again`, async t => {
  FakeSocket.all = [];
  const c = new PresenceClient('ws://server.test/lobby', async () => 't', () => {}, undefined, { heartbeatMs: 1e9 });
  t.after(() => c.dispose());
  c.start(); const s = FakeSocket.all.at(-1); s.readyState = 1; s.onopen(); await flush();
  s.receive({ type: 'friendPresence', statuses: {}, full: true });
  s.receive({ type: 'gameInvite', invite: card });
  assert.equal(c.respond('x', accept), true); await flush();
  s.receive({ type: 'error', code: 'AUTH_UNAVAILABLE', message: 'x', recoverable: true }); await flush();
  s.receive({ type: 'inviteList', invites: [card] });
  assert.deepEqual(c.state.invites.map(i => i.id), ['x']);
  assert.equal(c.respond('x', accept), true, 'the still-open invite can be answered again');
  await flush();
  assert.equal(s.sent.filter(m => m.type === 'inviteResponse').length, 2);
});
