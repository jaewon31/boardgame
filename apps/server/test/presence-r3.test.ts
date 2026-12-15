// 9-1 R3 (Codex R2-01~03) deterministic regressions over the real lobby (real WebSockets, real accountSessionVerifier;
// only the Supabase HTTP boundary is a fake), plus presence-level checks where the wire cannot reach a path in a
// deterministic way. The friend source mirrors list_friends and lets a test hold any account's next read and choose
// its answer: the table when the read began (a snapshot older than a later change) or when it is released.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { WebSocket } from 'ws';
import type { ServerMessage } from '@boardgame/shared';
import { setup, identity, jwt, sleep, until, deferred, type App, type Identity, type Peer } from './support/auth-harness.ts';
import { createPresence, type MemberInfo } from '../src/presence.ts';

type Msg<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>;
type Snapshot = 'start' | 'end';

function graph(app: App) {
  const accepted = new Set<string>();
  const key = (a: string, b: string) => [a, b].sort().join('|');
  const holds = new Map<string, Array<{ gate: Promise<void>; snapshot: Snapshot }>>();
  const failing = new Map<string, number>();
  const reads: string[] = [];
  const list = (me: string) => [...accepted].flatMap(k => { const [a, b] = k.split('|'); return a === me ? [b] : b === me ? [a] : []; });
  return {
    reads,
    readsOf: (id: Identity) => reads.filter(r => r === id.account).length,
    befriend: (a: Identity, b: Identity) => { accepted.add(key(a.account, b.account)); },
    unfriend: (a: Identity, b: Identity) => { accepted.delete(key(a.account, b.account)); },
    hold(id: Identity, snapshot: Snapshot = 'end') { const d = deferred(); holds.set(id.account, [...(holds.get(id.account) ?? []), { gate: d.promise, snapshot }]); return () => d.resolve(); },
    fail(id: Identity, times = 1) { failing.set(id.account, times); },
    async friends(token: string) {
      const me = app.fake.accounts.get(token);
      if (!me) throw new Error('unknown token');
      reads.push(me);
      const hold = holds.get(me)?.shift();
      const early = list(me);
      if (hold) await hold.gate;
      const fail = failing.get(me) ?? 0;
      if (fail > 0) { failing.set(me, fail - 1); throw new Error('rpc down or timed out'); }
      return hold?.snapshot === 'start' ? early : list(me);
    },
  };
}
async function world(t: import('node:test').TestContext, options: Parameters<typeof setup>[1] = {}) {
  let g!: ReturnType<typeof graph>;
  const app = await setup(t, { friends: token => g.friends(token), ...options });
  g = graph(app);
  const [a, b, c] = [1, 2, 3].map(n => app.fake.register(identity(n)));
  async function online(id: Identity | string) {
    const peer = await app.connect(id);
    peer.send({ type: 'presence' });
    await peer.next('friendPresence', m => (m as Msg<'friendPresence'>).full, 4000);
    return peer;
  }
  async function room(id: Identity | string, nickname: string) {
    const peer = await app.connect(id);
    peer.send({ type: 'create', nickname, game: 'holdem' });
    const joined = await peer.next('joined', () => true, 4000) as Msg<'joined'>;
    return { peer, code: joined.room.code };
  }
  /** Another access token of the same login (as after a refresh), registered with the fake; `exp` in seconds. */
  let n = 0;
  const token = (id: Identity, exp?: number) => { const value = jwt(id.account, id.session, 't' + ++n, exp); app.fake.register({ ...id, token: value }); return value; };
  return { app, g, a, b, c, online, room, token };
}
const cards = (peer: Peer) => peer.frames.filter(f => f.message.type === 'gameInvite').length;
const fulls = (peer: Peer) => peer.frames.filter(f => f.message.type === 'friendPresence' && f.message.full).map(f => (f.message as Msg<'friendPresence'>).statuses);
const presenceFrames = (peer: Peer) => peer.frames.filter(f => f.message.type === 'friendPresence').length;
async function inviteOutcome(peer: Peer, requestId: string) {
  return ((await peer.next('inviteResult', m => (m as Msg<'inviteResult'>).requestId === requestId, 4000)) as Msg<'inviteResult'>).outcome;
}

// ───────────────────────── R2-01 · a pair being invited, withdrawn meanwhile ─────────────────────────

/** A and B just became friends (neither side's status state knows the pair); A is in a room. */
async function newPair(t: import('node:test').TestContext) {
  const w = await world(t);
  const A = await w.online(w.a), B = await w.online(w.b);
  await w.room(w.a, 'A');
  await sleep(100);
  w.g.befriend(w.a, w.b);
  return { w, A, B };
}

for (const observer of ['sender', 'recipient'] as const) {
  test(`R3 R2-01: a pair no status state knows; while the invite's own read is pending, a read of the ${observer} shows the removal → the late answer creates and sends nothing`, async t => {
    const { w, A, B } = await newPair(t);
    const release = w.g.hold(w.a, 'start'); // the invite's read: snapshot while still friends, answered late
    const reads = w.g.readsOf(w.a);
    A.send({ type: 'gameInvite', friendId: w.b.account, requestId: 'p' });
    await until(() => w.g.readsOf(w.a) === reads + 1);
    w.g.unfriend(w.a, w.b);
    await w.online(observer === 'sender' ? w.a : w.b); // another tab: a successful read of that side, after the removal
    release();
    assert.equal(await inviteOutcome(A, 'p'), 'not_friend');
    await sleep(150);
    assert.equal(cards(B), 0, 'no card, no sender nickname');
    assert.equal(w.app.lobby.stats().friends!.invites, 0);
    assert.equal(w.app.lobby.stats().friends!.pendingInvites, 0, 'tracking released');
  });
}

test('R3 R2-01: several pending requests for one pair; one ends first (failure) without releasing the others\' tracking; the removal voids those still pending', async t => {
  const { w, A, B } = await newPair(t);
  const A2 = await w.online(w.a);
  await sleep(100);
  const release1 = w.g.hold(w.a, 'start');
  const reads = w.g.readsOf(w.a);
  A.send({ type: 'gameInvite', friendId: w.b.account, requestId: 'one' });
  await until(() => w.g.readsOf(w.a) === reads + 1);
  w.g.fail(w.a); // the next read to finish (the second request's) fails
  A2.send({ type: 'gameInvite', friendId: w.b.account, requestId: 'two' });
  assert.equal(await inviteOutcome(A2, 'two'), 'unavailable');
  w.g.unfriend(w.a, w.b);
  await w.online(w.b); // the recipient's read shows the removal
  release1();
  assert.equal(await inviteOutcome(A, 'one'), 'not_friend');
  assert.equal(cards(B), 0);
  assert.equal(w.app.lobby.stats().friends!.pendingInvites, 0);
});

test('R3 R2-01: tracking ends with every request: success, failure/timeout, and a connection closed while its read is pending', async t => {
  const { w, A, B } = await newPair(t);
  // Success.
  A.send({ type: 'gameInvite', friendId: w.b.account, requestId: 's' });
  assert.equal(await inviteOutcome(A, 's'), 'sent');
  assert.equal(w.app.lobby.stats().friends!.pendingInvites, 0);
  // Failure / timeout (the directory throws on both).
  const C = await w.online(w.c); w.g.befriend(w.a, w.c);
  w.g.fail(w.a);
  A.send({ type: 'gameInvite', friendId: w.c.account, requestId: 'f' });
  assert.equal(await inviteOutcome(A, 'f'), 'unavailable');
  assert.equal(w.app.lobby.stats().friends!.pendingInvites, 0);
  // Closed while pending: nothing is sent, nothing kept.
  const tab = await w.online(w.a);
  const release = w.g.hold(w.a, 'end');
  const reads = w.g.readsOf(w.a);
  tab.send({ type: 'gameInvite', friendId: w.c.account, requestId: 'c' });
  await until(() => w.g.readsOf(w.a) === reads + 1);
  assert.equal(w.app.lobby.stats().friends!.pendingInvites, 2, 'both sides indexed while pending');
  tab.socket.close(); await tab.closed();
  release();
  await sleep(200);
  assert.equal(cards(C), 0);
  assert.equal(w.app.lobby.stats().friends!.pendingInvites, 0);
  void B;
});

// ───────────────────────── R2-02 · frames the auth gate held back ─────────────────────────

/**
 * Frozen clocks: validity is exact. A's first tab uses a token that expires 8 s after the frozen wall clock, so its
 * validity ends 3 s after its check (exp - 5 s); every other connection keeps 15 s. `expireA()` moves past it only.
 */
async function gated(t: import('node:test').TestContext) {
  const M0 = 1_000_000, W0 = Math.floor(Date.now() / 1000) * 1000;
  const clock = { mono: M0 };
  const w = await world(t, { authClock: { monotonic: () => clock.mono, wall: () => W0 } });
  w.g.befriend(w.a, w.b); w.g.befriend(w.a, w.c);
  const short = w.token(w.a, W0 / 1000 + 8);
  return { ...w, short, expireA: () => { clock.mono = M0 + 3500; } };
}

test('R3 R2-02: the first full state is held back by the auth gate → the tab stays uninitialized; after auth recovery a new read gives it the full state once', async t => {
  const w = await gated(t);
  await w.online(w.b);
  const release = w.g.hold(w.a, 'end');
  const A = await w.app.connect(w.short);
  A.send({ type: 'presence' });
  await until(() => w.g.readsOf(w.a) === 1);
  w.expireA();
  release();
  await sleep(200);
  assert.equal(presenceFrames(A), 0, 'nothing delivered while expired');
  A.send({ type: 'ping', id: 1 }, w.token(w.a)); // the app's next request carries a refreshed token: auth is back
  await A.next('friendPresence', m => (m as Msg<'friendPresence'>).full, 4000);
  assert.equal(w.g.readsOf(w.a), 2, 'a new read decided it');
  assert.deepEqual(fulls(A), [{ [w.b.account]: 'online', [w.c.account]: 'offline' }]);
});

test('R3 R2-02: an open tab misses a change and a removal while expired → after recovery, one full state with the current truth; the healthy tab gets nothing extra', async t => {
  const w = await gated(t);
  const A1 = await w.online(w.short), A2 = await w.online(w.token(w.a));
  await w.online(w.b); await w.online(w.c);
  await until(() => A1.queue.some(m => m.type === 'friendPresence' && m.statuses[w.c.account] === 'online'));
  const before2 = presenceFrames(A2);
  w.expireA();
  await w.room(w.b, 'B'); // B playing: A1's frame held back
  await until(() => A2.queue.some(m => m.type === 'friendPresence' && m.statuses[w.b.account] === 'playing'));
  w.g.unfriend(w.a, w.c);
  await w.online(w.c); // C's read shows the removal: A1's frame held back
  await until(() => A2.queue.some(m => m.type === 'friendPresence' && !!m.removed?.includes(w.c.account)));
  const healthy = presenceFrames(A2);
  assert.equal(healthy - before2, 2, 'the healthy tab got the two changes');
  const reads = w.g.readsOf(w.a);
  A1.send({ type: 'ping', id: 1 }, w.token(w.a));
  await until(() => fulls(A1).length === 2);
  assert.equal(w.g.readsOf(w.a), reads + 1, 'recovered from a new read');
  assert.deepEqual(fulls(A1).at(-1), { [w.b.account]: 'playing' });
  await sleep(150);
  assert.equal(presenceFrames(A2), healthy, 'nothing changed for the healthy tab: nothing sent');
});

test('R3 R2-02: the recovery read fails → fail closed (the recovering tab is told to show nothing)', async t => {
  const w = await gated(t);
  const A1 = await w.online(w.short);
  await w.online(w.b);
  await until(() => A1.queue.some(m => m.type === 'friendPresence' && w.b.account in m.statuses));
  w.expireA();
  await w.room(w.b, 'B');
  await sleep(150);
  w.g.fail(w.a);
  A1.send({ type: 'ping', id: 1 }, w.token(w.a));
  await until(() => fulls(A1).length === 2);
  assert.deepEqual(fulls(A1).at(-1), {});
});

test('R3 R2-02: the tab closes while its recovery read is pending → nothing is sent, nothing is kept', async t => {
  const w = await gated(t);
  const A1 = await w.online(w.short);
  await w.online(w.b);
  w.expireA();
  await w.room(w.b, 'B');
  await sleep(150);
  const frames = A1.frames.length;
  const release = w.g.hold(w.a, 'end');
  const reads = w.g.readsOf(w.a);
  A1.send({ type: 'ping', id: 1 }, w.token(w.a));
  await until(() => w.g.readsOf(w.a) === reads + 1);
  A1.socket.close(); await A1.closed();
  release();
  await sleep(200);
  assert.equal(A1.frames.slice(frames).some(f => f.message.type === 'friendPresence'), false);
  const stats = w.app.lobby.stats().friends!;
  assert.deepEqual([stats.logins, stats.readsInFlight], [1, 0], 'only B\'s login remains');
});

// ───────────────────────── R2-03 · who may end an invite ─────────────────────────

test('R3 R2-03: someone else\'s invite id, a forged id, or an ended session changes nothing; the real recipient still joins', async t => {
  const w = await world(t);
  w.g.befriend(w.a, w.b); w.g.befriend(w.a, w.c);
  const A = await w.online(w.a), B = await w.online(w.b);
  const R = await w.room(w.a, 'A');
  A.send({ type: 'gameInvite', friendId: w.b.account, requestId: 'i' });
  assert.equal(await inviteOutcome(A, 'i'), 'sent');
  const id = ((await B.next('gameInvite')) as Msg<'gameInvite'>).invite.id;
  B.send({ type: 'inviteResponse', inviteId: id, accept: true });
  await B.next('inviteAnswer');
  // C (A's friend) uses B's id; a forged id; a token of an ended session of B.
  const third = await w.app.connect(w.c);
  third.send({ type: 'joinInvite', nickname: 'C', inviteId: id });
  assert.equal(((await third.next('error')) as Msg<'error'>).message, '초대가 더 이상 유효하지 않아요.');
  const forged = await w.app.connect(w.c);
  forged.send({ type: 'joinInvite', nickname: 'C', inviteId: '00000000-0000-4000-8000-0000000000ff' });
  assert.equal(((await forged.next('error')) as Msg<'error'>).message, '초대가 더 이상 유효하지 않아요.');
  const ended = await w.app.connect(jwt(w.b.account, w.b.session, 'ended')); // not registered: the session is over
  ended.send({ type: 'joinInvite', nickname: 'B', inviteId: id });
  assert.equal(((await ended.next('error')) as Msg<'error'>).code, 'AUTH_REQUIRED');
  await sleep(150);
  assert.equal(A.queue.some(m => m.type === 'inviteResult' && m.inviteId === id), false, 'the sender heard nothing');
  // The recipient's join still works with the untouched invite.
  const join = await w.app.connect(w.b);
  join.send({ type: 'joinInvite', nickname: 'B', inviteId: id });
  assert.equal(((await join.next('joined', () => true, 4000)) as Msg<'joined'>).room.code, R.code);
  await A.next('inviteResult', m => (m as Msg<'inviteResult'>).inviteId === id && (m as Msg<'inviteResult'>).outcome === 'accepted', 4000);
});

test('R3 R2-03: ending an invite after a refused join is the recipient\'s alone (the lobby\'s auth-failure paths after prepareJoin)', async () => {
  // The lobby reaches these paths only for a request whose prepareJoin answered: for anyone but the recipient that
  // answer is immediate (no read), so the wire cannot open a window for its auth to end in between. The rule is checked
  // here, on the same calls the lobby makes. (On R2 the call took only the invite id: R2 compatibility below.)
  const sent: Array<[object, ServerMessage]> = [];
  const rooms = new Map<string, MemberInfo>();
  const presence = createPresence({ send: (socket, message) => { sent.push([socket, message]); }, memberOf: id => rooms.get(id) ?? null, friends: async token => token === 'A' ? ['B'] : ['A'] });
  const sockets = { A: {} as WebSocket, B: {} as WebSocket };
  await presence.register(sockets.A, 'A', 'la', () => 'A');
  await presence.register(sockets.B, 'B', 'lb', () => 'B');
  rooms.set('A', { code: 'ROOMCODE', roomId: 'r', connected: true, nickname: 'A', full: false });
  await presence.invite(sockets.A, 'B', 'i');
  const id = (sent.find(([s, m]) => s === sockets.B && m.type === 'gameInvite')![1] as Msg<'gameInvite'>).invite.id;
  presence.respond(sockets.B, id, true);
  const abandon = (account: string) => (presence.abandonJoin as (...args: string[]) => void).length >= 2
    ? presence.abandonJoin(account, id) : (presence.abandonJoin as unknown as (inviteId: string) => void)(id); // R2: id only
  const claim = await presence.prepareJoin('C', id, 'C');
  assert.equal(claim, 'unavailable', 'C is not the recipient');
  abandon('C'); // what the lobby does when C's auth then fails
  assert.equal(presence.stats().invites, 1, 'a refused request cannot end someone else\'s invite');
  assert.equal(sent.some(([s, m]) => s === sockets.A && m.type === 'inviteResult' && m.outcome === 'cancelled'), false);
  abandon('B'); // the recipient's own refused join: the existing cancellation stays
  assert.equal(presence.stats().invites, 0);
  assert.ok(sent.some(([s, m]) => s === sockets.A && m.type === 'inviteResult' && m.outcome === 'cancelled'));
});
