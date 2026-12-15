// 9-1 presence client: token on every request, one invite at a time per friend, older servers turn it off,
// a dropped connection shows nobody online, replaced logins are not taken back, timers stop on dispose.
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
function client(timing = { retryMs: [5], heartbeatMs: 10, heartbeatTimeoutMs: 15 }) {
  FakeSocket.all = [];
  const states = [];
  let refreshed = 0;
  const c = new PresenceClient('ws://server.test/lobby', async () => 'token-1', s => states.push(s), async () => { refreshed++; }, timing);
  return { c, states, last: () => states.at(-1) ?? c.state, socket: () => FakeSocket.all.at(-1), refreshed: () => refreshed };
}
const F = '00000000-0000-4000-8000-000000000002';

test('registers with the token, merges partial statuses, and clears everything when the connection drops', async t => {
  const r = client();
  r.c.start(); r.socket().open(); await flush();
  assert.deepEqual(r.socket().sent[0], { type: 'presence', accessToken: 'token-1' });
  r.socket().receive({ type: 'friendPresence', statuses: { [F]: 'online' }, full: true });
  assert.equal(r.last().supported, true); assert.equal(r.last().connected, true);
  r.socket().receive({ type: 'friendPresence', statuses: { other: 'playing' }, full: false });
  assert.deepEqual(r.last().statuses, { [F]: 'online', other: 'playing' });
  r.socket().receive({ type: 'friendPresence', statuses: {}, full: true });
  assert.deepEqual(r.last().statuses, {}, 'a full list replaces (a removed friend disappears)');
  r.socket().receive({ type: 'gameInvite', invite: { id: 'i1', fromId: F, fromNickname: 'A', expiresAt: 61_000, serverNow: 1_000 } });
  const until = r.last().invites[0].until;
  assert.ok(until > Date.now() + 59_000 && until <= Date.now() + 60_000, 'server lifetime, local clock');
  r.socket().drop();
  assert.equal(r.last().connected, false); assert.deepEqual(r.last().statuses, {}); assert.deepEqual(r.last().invites, []);
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(FakeSocket.all.length, 2, 'reconnects');
  r.c.dispose();
});

test('one invite per friend until the server answers; duplicate keeps it open; refusals free the button', async () => {
  const r = client();
  r.c.start(); r.socket().open(); await flush();
  assert.equal(r.c.invite(F), false, 'not before registration');
  r.socket().receive({ type: 'friendPresence', statuses: { [F]: 'online' }, full: true });
  assert.equal(r.c.invite(F), true); await flush();
  assert.equal(r.c.invite(F), false, 'a double click sends nothing');
  const sent = r.socket().sent.filter(m => m.type === 'gameInvite');
  assert.equal(sent.length, 1); assert.equal(sent[0].friendId, F); assert.equal(sent[0].accessToken, 'token-1');
  assert.match(sent[0].requestId, /^[A-Za-z0-9-]{1,64}$/);
  r.socket().receive({ type: 'inviteResult', friendId: F, outcome: 'duplicate', requestId: sent[0].requestId, expiresAt: 60_000, serverNow: 0 });
  assert.equal(r.last().sent[F].status, 'sent');
  assert.equal(r.c.invite(F), false, 'still open');
  r.socket().receive({ type: 'inviteResult', friendId: F, outcome: 'declined' });
  assert.equal(r.last().sent[F].status, 'declined');
  assert.equal(r.c.invite(F), true, 'can invite again after an answer');
  r.c.dispose();
});

test('answers once per invite; the answer is handed to the app and the card is removed', async () => {
  const r = client();
  const answers = [];
  r.c.onAnswer = a => answers.push(a);
  r.c.start(); r.socket().open(); await flush();
  r.socket().receive({ type: 'friendPresence', statuses: {}, full: true });
  r.socket().receive({ type: 'gameInvite', invite: { id: 'i1', fromId: F, fromNickname: 'A', expiresAt: 60_000, serverNow: 0 } });
  assert.equal(r.c.respond('i1', true), true);
  assert.equal(r.c.respond('i1', true), false);
  await flush();
  assert.equal(r.socket().sent.filter(m => m.type === 'inviteResponse').length, 1);
  r.socket().receive({ type: 'inviteAnswer', inviteId: 'i1', outcome: 'join', code: 'ABCD2345' });
  assert.deepEqual(answers, [{ inviteId: 'i1', outcome: 'join', code: 'ABCD2345' }]);
  assert.deepEqual(r.last().invites, []);
  r.socket().receive({ type: 'gameInvite', invite: { id: 'i2', fromId: F, fromNickname: 'A', expiresAt: 60_000, serverNow: 0 } });
  r.socket().receive({ type: 'inviteClosed', inviteId: 'i2', reason: 'answered' });
  assert.deepEqual(r.last().invites, [], 'answered on another tab');
  r.c.dispose();
});

test('an older server (INVALID_REQUEST first) turns the feature off for the session; no reconnect loop', async () => {
  const r = client();
  r.c.start(); r.socket().open(); await flush();
  r.socket().receive({ type: 'error', code: 'INVALID_REQUEST', message: 'x' });
  assert.equal(r.last().supported, false);
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(FakeSocket.all.length, 1);
  r.c.start();
  assert.equal(FakeSocket.all.length, 1, 'stays off');
});

test('4003 (login replaced) stops; 4004 refreshes once then reconnects; heartbeat loss reconnects; dispose stops timers', async () => {
  let r = client();
  r.c.start(); r.socket().open(); await flush();
  r.socket().receive({ type: 'friendPresence', statuses: {}, full: true });
  r.socket().drop(4003);
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(FakeSocket.all.length, 1);
  r = client();
  r.c.start(); r.socket().open(); await flush();
  r.socket().drop(4004); await flush(); await flush();
  assert.equal(r.refreshed(), 1); assert.equal(FakeSocket.all.length, 2);
  r.socket().open(); await flush();
  r.socket().receive({ type: 'friendPresence', statuses: {}, full: true });
  await new Promise(resolve => setTimeout(resolve, 60)); // pings unanswered → closed and retried
  assert.ok(FakeSocket.all.length >= 3);
  assert.ok(FakeSocket.all[1].sent.some(m => m.type === 'ping' && m.accessToken === 'token-1'));
  r.c.dispose();
  const count = FakeSocket.all.length;
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.equal(FakeSocket.all.length, count, 'nothing after dispose');
});

test('UI: status shown with a text label (not colour alone); only online friends can be invited; no room code in the card', () => {
  const src = f => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8');
  const presence = src('components/FriendPresence.tsx');
  assert.match(presence, /online: '온라인', playing: '게임 중', offline: '오프라인'/);
  assert.match(presence, /disabled=\{!connected \|\| open \|\| row\.status !== 'online'\}/);
  const dialog = src('components/GameInviteDialog.tsx');
  assert.doesNotMatch(dialog, /code/i);
  // R1 (C91-02): acceptance joins with the invite id (the server consumes it with the join) and never leaves another room.
  const app = src('../App.tsx');
  // R2 (R1-01): the join carries only the invite id; no room code is used (or known) before the join is committed.
  assert.match(app, /if \(answer\.outcome === 'join'\) setInvited\(\{ inviteId: answer\.inviteId \}\)/);
  assert.match(app, /room\.enter\(\{type:'joinInvite',nickname:account\.profile\.display_name,inviteId:target\.inviteId\}\)/);
  assert.match(app, /if\(room\.room\) \{ Alert\.alert\('게임 초대','이미 다른 방에 있어요\.'\); return; \}/);
  assert.doesNotMatch(app, /answer\.code/);
  assert.match(src('../src/services/roomClient.ts'), /ENTRY_TYPES = new Set\(\['create', 'join', 'joinInvite', 'currentRoom', 'resume'\]\)/);
  assert.match(src('components/SideMenu.tsx'), /초대 링크 공유/, 'link sharing kept');
  assert.match(src('screens/LobbyScreen.tsx'), /방 코드 복사/, 'code copy kept');
});

test('R1 (C91-01): a status the server withdraws (removed) disappears; a full list replaces everything', async () => {
  const r = client();
  r.c.start(); r.socket().open(); await flush();
  r.socket().receive({ type: 'friendPresence', statuses: { [F]: 'online', other: 'playing' }, full: true });
  r.socket().receive({ type: 'friendPresence', statuses: {}, full: false, removed: [F] });
  assert.deepEqual(r.last().statuses, { other: 'playing' });
  r.socket().receive({ type: 'friendPresence', statuses: { other: 'online' }, full: false, removed: ['other'] });
  assert.deepEqual(r.last().statuses, {}, 'removed wins over a status in the same frame');
  r.socket().receive({ type: 'friendPresence', statuses: {}, full: true });
  assert.deepEqual(r.last().statuses, {});
  r.c.dispose();
});
