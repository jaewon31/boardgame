// 9-1 R4 (Codex R3-01·02) deterministic regressions over the real lobby (real WebSockets, real accountSessionVerifier;
// only the Supabase HTTP boundary is a fake). Frozen auth clocks make the auth gate exact: the recipient's first tab
// uses a token whose validity ends 3 s after its check, and `expire()` moves past it only. What the app would show is
// checked by replaying every frame the tab really received into the mobile PresenceClient (its real list state).
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import type { ServerMessage } from '@boardgame/shared';
import { setup, identity, jwt, sleep, until, deferred, type App, type Identity, type Peer } from './support/auth-harness.ts';
import { PresenceClient, type PresenceState } from '../../mobile/src/services/presenceClient.ts';

type Msg<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>;

function graph(app: App) {
  const accepted = new Set<string>();
  const key = (a: string, b: string) => [a, b].sort().join('|');
  const holds = new Map<string, Array<Promise<void>>>();
  const failing = new Map<string, number>();
  const reads: string[] = [];
  return {
    readsOf: (id: Identity) => reads.filter(r => r === id.account).length,
    befriend: (a: Identity, b: Identity) => { accepted.add(key(a.account, b.account)); },
    hold(id: Identity) { const d = deferred(); holds.set(id.account, [...(holds.get(id.account) ?? []), d.promise]); return () => d.resolve(); },
    fail(id: Identity, times = 1) { failing.set(id.account, times); },
    async friends(token: string) {
      const me = app.fake.accounts.get(token);
      if (!me) throw new Error('unknown token');
      reads.push(me);
      const hold = holds.get(me)?.shift();
      if (hold) await hold;
      const fail = failing.get(me) ?? 0;
      if (fail > 0) { failing.set(me, fail - 1); throw new Error('rpc down or timed out'); }
      return [...accepted].flatMap(k => { const [a, b] = k.split('|'); return a === me ? [b] : b === me ? [a] : []; });
    },
  };
}

async function gated(t: TestContext, options: Parameters<typeof setup>[1] = {}) {
  const M0 = 1_000_000, W0 = Math.floor(Date.now() / 1000) * 1000;
  const clock = { mono: M0 };
  let g!: ReturnType<typeof graph>;
  const app = await setup(t, { friends: token => g.friends(token), authClock: { monotonic: () => clock.mono, wall: () => W0 }, ...options });
  g = graph(app);
  const [a, b, c, d] = [1, 2, 3, 4].map(n => app.fake.register(identity(n)));
  let n = 0;
  /** Another access token of the same login (as after a refresh). `exp` in seconds. */
  const token = (id: Identity, exp?: number) => { const value = jwt(id.account, id.session, 'r4-' + ++n, exp); app.fake.register({ ...id, token: value }); return value; };
  const short = token(a, W0 / 1000 + 8); // validity ends at M0 + 3000
  async function online(id: Identity | string) {
    const peer = await app.connect(id);
    peer.send({ type: 'presence' });
    await peer.next('friendPresence', m => (m as Msg<'friendPresence'>).full, 4000);
    return peer;
  }
  async function room(id: Identity, nickname: string) {
    const peer = await app.connect(id);
    peer.send({ type: 'create', nickname, game: 'holdem' });
    await peer.next('joined', () => true, 4000);
    return peer;
  }
  /** A fresh token on the app's next request: auth is back (a new check, 15 s from the current clock). */
  const recover = (peer: Peer) => peer.send({ type: 'ping', id: ++n }, token(a));
  return { app, g, a, b, c, d, short, token, online, room, recover, expire: (to = M0 + 3500) => { clock.mono = to; }, clock, M0 };
}

/** What the mobile app shows after exactly the frames this tab received, in order (the real PresenceClient). */
function shown(peer: Peer): PresenceState {
  const original = globalThis.WebSocket;
  let socket: { onmessage?: (event: { data: string }) => void } | undefined;
  (globalThis as { WebSocket: unknown }).WebSocket = class { static OPEN = 1; readyState = 1; constructor() { socket = this as never; } send() {} close() {} };
  const client = new PresenceClient('ws://server.test/lobby', async () => 'token', () => {}, undefined, { heartbeatMs: 1e9 });
  try {
    client.start();
    for (const frame of peer.frames) socket!.onmessage?.({ data: JSON.stringify(frame.message) });
    return client.state;
  } finally { client.dispose(); (globalThis as { WebSocket: unknown }).WebSocket = original; }
}
const fulls = (peer: Peer) => peer.frames.filter(f => f.message.type === 'friendPresence' && f.message.full).map(f => (f.message as Msg<'friendPresence'>).statuses);

// ───────────────────────── R3-01 · a first state that never arrived, then a failed read ─────────────────────────

/** A's first tab registers with the short token; its first full state is held back by the gate (read held, then expiry). */
async function blockedFirst(t: TestContext) {
  const w = await gated(t);
  w.g.befriend(w.a, w.b);
  await w.online(w.b);
  const release = w.g.hold(w.a);
  const A = await w.app.connect(w.short);
  A.send({ type: 'presence' });
  await until(() => w.g.readsOf(w.a) === 1);
  w.expire();
  release();
  await sleep(150);
  assert.equal(A.frames.filter(f => f.message.type === 'friendPresence').length, 0, 'nothing delivered while expired');
  assert.equal(shown(A).connected, false, 'the app has not started');
  return { ...w, A };
}

test('R4 R3-01: first state held back, then the recovery read fails → an empty full state starts the app (no status of anyone); a later read fills it', async t => {
  const w = await blockedFirst(t);
  w.g.fail(w.a);
  w.recover(w.A);
  await until(() => fulls(w.A).length === 1);
  assert.deepEqual(fulls(w.A), [{}], 'empty: no friend could be confirmed');
  const app = shown(w.A);
  assert.deepEqual([app.connected, app.supported, app.statuses], [true, true, {}], 'registered: heartbeat and sync start');
  // The app's own sync (as PresenceClient.sync sends) with a working directory: statuses come back.
  w.A.send({ type: 'presence' }, w.token(w.a));
  await w.A.next('friendPresence', m => w.b.account in (m as Msg<'friendPresence'>).statuses, 6000);
  assert.deepEqual(shown(w.A).statuses, { [w.b.account]: 'online' });
});

test('R4 R3-01: the empty state is held back too (auth ended again) → the tab stays not started; the next recovery starts it with the truth', async t => {
  const w = await blockedFirst(t);
  const release = w.g.hold(w.a);
  w.g.fail(w.a);
  const reads = w.g.readsOf(w.a);
  w.recover(w.A);
  await until(() => w.g.readsOf(w.a) === reads + 1);
  w.expire(w.M0 + 20_000); // the recovered validity (15 s from M0 + 3500) has ended again
  release();
  await sleep(150);
  assert.equal(fulls(w.A).length, 0, 'held back: not counted as received');
  assert.equal(shown(w.A).connected, false);
  w.recover(w.A);
  await until(() => fulls(w.A).length === 1);
  // The truth at that moment: B is a friend; its own auth (15 s from M0) has lapsed on the frozen clock, so offline.
  assert.deepEqual(fulls(w.A), [{ [w.b.account]: 'offline' }]);
  assert.equal(shown(w.A).connected, true);
});

test('R4 R3-01: the tab closes while its failing recovery read is pending → nothing is sent, nothing is kept', async t => {
  const w = await blockedFirst(t);
  const release = w.g.hold(w.a);
  w.g.fail(w.a);
  const reads = w.g.readsOf(w.a), frames = w.A.frames.length;
  w.recover(w.A);
  await until(() => w.g.readsOf(w.a) === reads + 1);
  w.A.socket.close(); await w.A.closed();
  release();
  await sleep(200);
  assert.equal(w.A.frames.slice(frames).some(f => f.message.type === 'friendPresence' || f.message.type === 'inviteList'), false);
  const stats = w.app.lobby.stats().friends!;
  assert.deepEqual([stats.logins, stats.presence, stats.readsInFlight], [1, 1, 0], 'only B remains');
});

// ───────────────────────── R3-02 · invite cards closed during an auth gap ─────────────────────────

/** A (recipient, short token) is online; each sender is A's friend, in its own room, and invites A. */
async function invited(t: TestContext, senders: number, options: Parameters<typeof setup>[1] = {}) {
  const w = await gated(t, options);
  const from = [w.b, w.c, w.d].slice(0, senders);
  for (const s of from) w.g.befriend(w.a, s);
  const A = await w.online(w.short);
  const rooms: Peer[] = [], ids: string[] = [];
  for (const [i, s] of from.entries()) {
    const host = await w.room(s, 'S' + i);
    rooms.push(host);
    const social = await w.online(s);
    social.send({ type: 'gameInvite', friendId: w.a.account, requestId: 'q' + i });
    const result = await social.next('inviteResult', () => true, 4000) as Msg<'inviteResult'>;
    assert.equal(result.outcome, 'sent');
    ids.push(result.inviteId!);
  }
  await until(() => shown(A).invites.length === senders);
  return { ...w, A, rooms, ids, from };
}
const cardIds = (peer: Peer) => shown(peer).invites.map(i => i.id).sort();
const lists = (peer: Peer) => peer.frames.filter(f => f.message.type === 'inviteList').map(f => (f.message as Msg<'inviteList'>).invites.map(i => i.id).sort());
/** The sender leaves its room: the server cancels the invite (the recipient's inviteClosed is held back while expired). */
async function cancel(w: Awaited<ReturnType<typeof invited>>, i: number) {
  w.rooms[i].send({ type: 'leave' });
  await w.rooms[i].next('left', () => true, 4000);
  cancelled.get(w)!.add(w.ids[i]);
  await until(() => w.app.lobby.stats().friends!.invites === w.ids.length - cancelled.get(w)!.size);
}
const cancelled = new WeakMap<object, Set<string>>();

for (const [senders, cancels, label] of [[1, [0], 'the only invite (0 left)'], [2, [0], 'one of two (1 left)'], [3, [1], 'one of three (2 left)'], [2, [0, 1], 'all of two (0 left)']] as const) {
  test(`R4 R3-02: ${label} cancelled while the recipient's auth lapsed → after recovery the app shows exactly the server's open invites`, async t => {
    const w = await invited(t, senders);
    cancelled.set(w, new Set());
    w.expire();
    for (const i of cancels) await cancel(w, i);
    assert.equal(w.A.frames.some(f => f.message.type === 'inviteClosed'), false, 'held back by the gate');
    assert.deepEqual(cardIds(w.A), [...w.ids].sort(), 'before R4 recovery the app still shows the cancelled card');
    w.recover(w.A);
    const open = w.ids.filter((_, i) => !(cancels as readonly number[]).includes(i)).sort();
    await until(() => lists(w.A).length === 1);
    assert.deepEqual(lists(w.A), [open], 'the server\'s full list');
    assert.deepEqual(cardIds(w.A), open, 'cancelled cards gone, valid ones kept');
    await sleep(150);
    assert.deepEqual(cardIds(w.A), open, 'no late frame brings a cancelled card back');
    // The kept invites still work (declined here; joining is covered by the R2/R3 suites).
    if (open.length) {
      w.A.send({ type: 'inviteResponse', inviteId: open[0], accept: false }, w.token(w.a));
      await w.A.next('inviteAnswer', m => (m as Msg<'inviteAnswer'>).inviteId === open[0], 4000);
      assert.deepEqual(cardIds(w.A), open.slice(1));
    }
  });
}

test('R4 R3-02: an invite that expired during the gap is not restored (server sweep, and the client drops anything already past)', async t => {
  const w = await invited(t, 2, { inviteTtlMs: 600 });
  cancelled.set(w, new Set());
  w.expire();
  await sleep(700); // both invites expire on the server
  w.rooms[0].send({ type: 'leave' }); // B's status changes: A's frame is held back (a gap to recover from)
  await w.rooms[0].next('left', () => true, 4000);
  await sleep(100);
  w.recover(w.A);
  await until(() => lists(w.A).length === 1);
  assert.deepEqual(lists(w.A), [[]]);
  assert.deepEqual(cardIds(w.A), []);
});

test('R4 R3-02: the resync itself is held back (auth ended again before it could be sent) → not counted; the next recovery sends the state and the list', async t => {
  const w = await invited(t, 2);
  cancelled.set(w, new Set());
  w.expire();
  await cancel(w, 1); // C leaves: its invite ends and its status changes; A's tab misses both (needs a full state)
  const release = w.g.hold(w.a);
  const reads = w.g.readsOf(w.a);
  w.recover(w.A);
  await until(() => w.g.readsOf(w.a) === reads + 1);
  w.expire(w.M0 + 20_000);
  release();
  await sleep(150);
  assert.equal(lists(w.A).length, 0, 'held back: nothing recorded as sent');
  assert.deepEqual(cardIds(w.A), [...w.ids].sort(), 'still stale');
  w.recover(w.A);
  await until(() => lists(w.A).length === 1);
  assert.deepEqual(cardIds(w.A), [w.ids[0]]);
  assert.equal(shown(w.A).statuses[w.c.account], 'offline', 'C\'s status as of the new read (its auth lapsed on the frozen clock)');
});

test('R4 R3-02: a healthy tab (no gap) gets no list; the existing accept / decline / cancel paths are unchanged', async t => {
  const w = await invited(t, 2);
  cancelled.set(w, new Set());
  const A2 = await w.online(w.app.fake.register({ ...w.a, token: jwt(w.a.account, w.a.session, 'healthy') }).token);
  await cancel(w, 0);
  await w.A.next('inviteClosed', m => (m as Msg<'inviteClosed'>).inviteId === w.ids[0], 4000);
  assert.deepEqual(cardIds(w.A), [w.ids[1]], 'inviteClosed as before');
  w.A.send({ type: 'inviteResponse', inviteId: w.ids[1], accept: false });
  await w.A.next('inviteAnswer', m => (m as Msg<'inviteAnswer'>).inviteId === w.ids[1], 4000);
  assert.deepEqual(cardIds(w.A), []);
  await sleep(100);
  assert.equal(lists(w.A).length + lists(A2).length, 0, 'no list without a gap');
});
