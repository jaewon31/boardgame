// 9-1 R2 (Codex R1-01~04) deterministic race regressions over the real lobby (real WebSockets, real
// accountSessionVerifier; only the Supabase HTTP boundary is a fake). The friend source mirrors list_friends (accepted
// pairs only) and lets a test hold any account's next read and choose its answer: the table when the read began (a
// snapshot taken before a later database change) or when it is released. Wire protocol only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ServerMessage } from '@boardgame/shared';
import { setup, identity, jwt, sleep, until, deferred, type App, type Identity, type Peer } from './support/auth-harness.ts';

type Msg<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>;
type Snapshot = 'start' | 'end';
const READ_GAP = 3100; // FRIENDS_MIN_REFETCH_MS + margin
/**
 * Comparison only (docs/verification/9-1/r2): PRESENCE_PROTOCOL=r1 sends the R1 form of an invite join (the code the
 * acceptance revealed, plus the invite id), so the same races can be replayed against the R1 implementation.
 */
const R1_PROTOCOL = process.env.PRESENCE_PROTOCOL === 'r1';
let lastCode = '';
const joinMessage = (inviteId: string, nickname: string) => R1_PROTOCOL ? { type: 'join', code: lastCode, nickname, inviteId } : { type: 'joinInvite', nickname, inviteId };

function graph(app: App) {
  const accepted = new Set<string>();
  const key = (a: string, b: string) => [a, b].sort().join('|');
  const holds = new Map<string, Array<{ gate: Promise<void>; snapshot: Snapshot }>>();
  const failing = new Map<string, number>();
  const reads: string[] = [];
  const tokens: string[] = [];
  const list = (me: string) => [...accepted].flatMap(k => { const [a, b] = k.split('|'); return a === me ? [b] : b === me ? [a] : []; });
  return {
    reads,
    readsOf: (id: Identity) => reads.filter(r => r === id.account).length,
    /** Reads made with this exact token (one connection's requests, when it has a token of its own). */
    readsWith: (token: string) => tokens.filter(t => t === token).length,
    befriend: (a: Identity, b: Identity) => { accepted.add(key(a.account, b.account)); },
    unfriend: (a: Identity, b: Identity) => { accepted.delete(key(a.account, b.account)); },
    hold(id: Identity, snapshot: Snapshot = 'end') { const d = deferred(); holds.set(id.account, [...(holds.get(id.account) ?? []), { gate: d.promise, snapshot }]); return () => d.resolve(); },
    fail(id: Identity, times = 1) { failing.set(id.account, times); },
    async friends(token: string) {
      const me = app.fake.accounts.get(token);
      if (!me) throw new Error('unknown token');
      reads.push(me); tokens.push(token);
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
  g.befriend(a, b); g.befriend(a, c);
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
    return { peer, code: joined.room.code, playerId: joined.playerId };
  }
  async function invite(from: Peer, to: Identity, toPeer: Peer, requestId: string) {
    from.send({ type: 'gameInvite', friendId: to.account, requestId });
    const sent = await from.next('inviteResult', m => (m as Msg<'inviteResult'>).requestId === requestId, 4000) as Msg<'inviteResult'>;
    assert.equal(sent.outcome, 'sent');
    return (await toPeer.next('gameInvite', m => (m as Msg<'gameInvite'>).invite.id === sent.inviteId, 4000) as Msg<'gameInvite'>).invite.id;
  }
  async function accept(peer: Peer, inviteId: string) {
    peer.send({ type: 'inviteResponse', inviteId, accept: true });
    const answer = await peer.next('inviteAnswer', m => (m as Msg<'inviteAnswer'>).inviteId === inviteId, 4000) as Msg<'inviteAnswer'>;
    assert.equal(answer.outcome, 'join');
    if (answer.code) lastCode = answer.code;
    return answer;
  }
  /** A online and in a room, B online and holding A's accepted invite (B has not joined yet). */
  async function invited() {
    const A = await online(a), B = await online(b);
    const R = await room(a, 'A');
    const id = await invite(A, b, B, 'i1');
    await accept(B, id);
    return { A, B, R, id };
  }
  return { app, g, a, b, c, online, room, invite, accept, invited };
}
const shows = (peer: Peer, who: Identity) => peer.queue.some(m => m.type === 'friendPresence' && who.account in m.statuses);
const removedFor = (peer: Peer, who: Identity) => peer.queue.some(m => m.type === 'friendPresence' && (m.removed?.includes(who.account) || (m.full && !(who.account in m.statuses))));
const accepted = (peer: Peer) => peer.queue.some(m => m.type === 'inviteResult' && m.outcome === 'accepted');
const cancelled = (peer: Peer, id: string) => peer.queue.some(m => m.type === 'inviteResult' && m.inviteId === id && m.outcome === 'cancelled');
/** Sends the invite join and resolves once ITS friend read has started (the read count grew after the send). */
async function startJoin(w: { g: { reads: string[] } }, join: Peer, b: Identity, id: string, nickname = 'B') {
  const n = w.g.reads.length;
  join.send(joinMessage(id, nickname));
  await until(() => w.g.reads.length > n && w.g.reads.at(-1) === b.account);
}
const fulls = (peer: Peer) => peer.frames.filter(f => f.message.type === 'friendPresence' && f.message.full).length;
async function members(host: Peer) { host.send({ type: 'ping', id: Date.now() }); await host.next('pong'); return host.lastRoom!.players.map(p => p.nickname); }

// ───────────────────────── R1-01 · invite permission and the room code ─────────────────────────

test('R2 R1-01: no room code reaches the recipient before the join is committed; creation and join each read for themselves, acceptance reads nothing', async t => {
  const w = await world(t);
  const A = await w.online(w.a), B = await w.online(w.b);
  const R = await w.room(w.a, 'A');
  await sleep(150); // A's status change (the room) is settled
  const readsA = w.g.readsOf(w.a), readsB = w.g.readsOf(w.b);
  const id = await w.invite(A, w.b, B, 'c1');
  assert.equal(w.g.readsOf(w.a) - readsA, 1, 'creating the invite: one read of its own');
  const answer = await w.accept(B, id);
  assert.equal(answer.code, undefined);
  assert.equal(w.g.readsOf(w.b) - readsB, 0, 'acceptance reveals nothing and needs no read');
  // The joining connection has a token of its own (same login), so its reads are counted apart from status reads.
  const joinToken = jwt(w.b.account, w.b.session, 'join');
  w.app.fake.register({ ...w.b, token: joinToken });
  const join = await w.app.connect(joinToken);
  join.send(joinMessage(id, 'B'));
  const joined = await join.next('joined', () => true, 4000) as Msg<'joined'>;
  assert.equal(w.g.readsWith(joinToken), 1, 'the join: one read of its own, with its own token');
  assert.equal(joined.room.code, R.code);
  const before = [...B.frames.map(f => f.message), ...join.frames.map(f => f.message).slice(0, join.frames.findIndex(f => f.message.type === 'joined'))];
  assert.equal(JSON.stringify(before).includes(R.code), false, 'the code is first seen in joined');
  await A.next('inviteResult', m => (m as Msg<'inviteResult'>).inviteId === id && (m as Msg<'inviteResult'>).outcome === 'accepted', 4000);
  // A code join that names an invite is not an invite join (and not valid).
  const odd = await w.app.connect(w.c);
  odd.send({ type: 'join', code: R.code, nickname: 'C', inviteId: id });
  assert.equal(((await odd.next('error')) as Msg<'error'>).code, 'INVALID_REQUEST');
});

test('R2 R1-01: a status read in flight is never the permission of an invite; the invite reads, sees the removal, and the late status answer cannot restore the pair', async t => {
  const w = await world(t);
  const A = await w.online(w.a), A2 = await w.online(w.a); // A2: another tab of the same login sends the invite
  await w.online(w.b);
  await w.room(w.a, 'A');
  await until(() => shows(A, w.b));
  await sleep(READ_GAP);
  const releaseStatus = w.g.hold(w.a, 'start'); // A's status re-check: snapshot still names B, answers late
  const before = w.g.readsOf(w.a);
  A.send({ type: 'presence' });
  await until(() => w.g.readsOf(w.a) === before + 1);
  w.g.unfriend(w.a, w.b);
  A2.send({ type: 'gameInvite', friendId: w.b.account, requestId: 'x' });
  const result = await A2.next('inviteResult', m => (m as Msg<'inviteResult'>).requestId === 'x', 4000) as Msg<'inviteResult'>;
  assert.equal(result.outcome, 'not_friend');
  assert.equal(w.g.readsOf(w.a), before + 2, 'the invite ran its own read while the status read was in flight');
  A.queue.length = 0;
  releaseStatus();
  await sleep(300);
  assert.equal(A.queue.some(m => m.type === 'friendPresence' && w.b.account in m.statuses), false, 'the late status answer restores nothing');
});

test('R2 R1-01: the server already observed the removal; the join\'s own older snapshot cannot undo it → refused, never "accepted"', async t => {
  const w = await world(t);
  const { A, R, id } = await w.invited();
  await sleep(READ_GAP);
  const release = w.g.hold(w.b, 'start');
  const join = await w.app.connect(w.b);
  await startJoin(w, join, w.b, id);
  w.g.unfriend(w.a, w.b);
  A.send({ type: 'presence' }); // A's read observes the removal (revocation)
  await until(() => removedFor(A, w.b));
  release();
  assert.equal(((await join.next('error', () => true, 4000)) as Msg<'error'>).message, '친구인 사용자만 초대로 입장할 수 있어요.');
  await sleep(150);
  assert.equal(accepted(A), false);
  assert.ok(cancelled(A, id));
  assert.deepEqual(await members(R.peer), ['A']);
});

test('R2 R1-01: the friend read fails or times out → creation and join both fail closed', async t => {
  const w = await world(t);
  const A = await w.online(w.a), B = await w.online(w.b);
  const R = await w.room(w.a, 'A');
  w.g.fail(w.a);
  A.send({ type: 'gameInvite', friendId: w.b.account, requestId: 'f' });
  assert.equal(((await A.next('inviteResult', m => (m as Msg<'inviteResult'>).requestId === 'f', 4000)) as Msg<'inviteResult'>).outcome, 'unavailable');
  const id = await w.invite(A, w.b, B, 'ok');
  await w.accept(B, id);
  w.g.fail(w.b);
  const join = await w.app.connect(w.b);
  join.send(joinMessage(id, 'B'));
  assert.equal(((await join.next('error', () => true, 4000)) as Msg<'error'>).message, '초대가 더 이상 유효하지 않아요.');
  await sleep(150);
  assert.equal(accepted(A), false);
  assert.ok(cancelled(A, id));
  assert.deepEqual(await members(R.peer), ['A']);
});

test('R2 approved limit (recorded, not a defect): a removal committed in the database after the join\'s read took its snapshot, and seen by no other read, does not stop that join', async t => {
  const w = await world(t);
  const { A, id } = await w.invited();
  const release = w.g.hold(w.b, 'start');
  const join = await w.app.connect(w.b);
  await startJoin(w, join, w.b, id);
  w.g.unfriend(w.a, w.b); // no server read observes it before the join's snapshot answers
  release();
  await join.next('joined', () => true, 4000);
  await A.next('inviteResult', m => (m as Msg<'inviteResult'>).outcome === 'accepted', 4000);
});

// ───────────────────────── R1-02 · auth while the join's read is pending ─────────────────────────

test('R2 R1-02: auth validity ends during the join\'s friend read: 1 ms before → joined; exactly at the end → refused, nothing stored, sender never "accepted"', async t => {
  for (const [offset, admitted] of [[-1, true], [0, false]] as const) {
    // Frozen clocks: every result's validity is exact. The joining token expires 8 s after the frozen wall clock, so its
    // validity ends 3 s after its check started (exp - 5 s margin); the other connections keep 15 s.
    const M0 = 1_000_000, W0 = Math.floor(Date.now() / 1000) * 1000;
    let mono = M0;
    const w = await world(t, { authClock: { monotonic: () => mono, wall: () => W0 } });
    const { A, R, id } = await w.invited();
    const short = jwt(w.b.account, w.b.session, 'short', W0 / 1000 + 8);
    w.app.fake.register({ ...w.b, token: short });
    const release = w.g.hold(w.b, 'end');
    const join = await w.app.connect(short);
    await startJoin(w, join, w.b, id);
    mono = M0 + 3000 + offset;
    release();
    if (admitted) {
      await join.next('joined', () => true, 4000);
      await A.next('inviteResult', m => (m as Msg<'inviteResult'>).outcome === 'accepted', 4000);
      assert.deepEqual((await members(R.peer)).sort(), ['A', 'B']);
    } else {
      assert.equal(((await join.next('error', () => true, 4000)) as Msg<'error'>).code, 'AUTH_REQUIRED');
      assert.equal(await join.closed(), 4004);
      await until(() => cancelled(A, id));
      assert.equal(accepted(A), false);
      assert.deepEqual(await members(R.peer), ['A'], 'no membership was created');
      assert.equal(join.queue.some(m => m.type === 'joined'), false);
    }
  }
});

test('R2 R1-02: another login of the account takes a membership and leaves while the join\'s read is pending → refused (4003), invite ends, never "accepted"', async t => {
  const w = await world(t);
  const { A, R, id } = await w.invited();
  const other = w.app.fake.register(identity(2)); // B, another session
  const release = w.g.hold(w.b, 'end');
  const join = await w.app.connect(w.b);
  await startJoin(w, join, w.b, id);
  const elsewhere = await w.room(other, 'B2'); // takes a membership ...
  elsewhere.peer.send({ type: 'leave' }); await elsewhere.peer.next('left'); // ... and is gone again
  release();
  assert.equal(await join.closed(), 4003);
  await until(() => cancelled(A, id));
  assert.equal(accepted(A), false);
  assert.deepEqual(await members(R.peer), ['A']);
});

test('R2 R1-02: the joining connection closes (logout) during the read → nothing is stored, never "accepted"', async t => {
  const w = await world(t);
  const { A, R, id } = await w.invited();
  const release = w.g.hold(w.b, 'end');
  const join = await w.app.connect(w.b);
  await startJoin(w, join, w.b, id);
  join.socket.close();
  await join.closed();
  release();
  await sleep(300);
  assert.equal(accepted(A), false);
  assert.deepEqual(await members(R.peer), ['A']);
});

test('R2 R1-02: the same login enters another room during the read → refused, that room and seat untouched; entered and left again → still refused (entering withdrew the invite), in no room', async t => {
  for (const leaves of [false, true]) {
    const w = await world(t);
    const { A, R, id } = await w.invited();
    const release = w.g.hold(w.b, 'end');
    const join = await w.app.connect(w.b);
    await startJoin(w, join, w.b, id);
    const own = await w.room(w.b, 'B'); // same login, another tab
    if (leaves) { own.peer.send({ type: 'leave' }); await own.peer.next('left'); }
    release();
    if (leaves) {
      assert.equal(((await join.next('error', () => true, 4000)) as Msg<'error'>).message, '초대가 더 이상 유효하지 않아요.');
      assert.deepEqual(await members(R.peer), ['A']);
      assert.ok(cancelled(A, id));
      assert.equal(accepted(A), false);
    } else {
      assert.equal(((await join.next('error', () => true, 4000)) as Msg<'error'>).message, '이미 다른 방에 있어요.');
      assert.deepEqual(await members(own.peer), ['B'], 'the other room keeps its member');
      assert.deepEqual(await members(R.peer), ['A']);
      assert.equal(accepted(A), false);
    }
  }
});

// ───────────────────────── R1-03 · no stale state for a new tab or a quick re-check ─────────────────────────

test('R2 R1-03: friend removed, then a new tab: its first state comes from a new read (no ex-friend), and the open tab drops the ex-friend too', async t => {
  const w = await world(t);
  const A1 = await w.online(w.a);
  await w.online(w.b);
  await until(() => shows(A1, w.b));
  w.g.unfriend(w.a, w.b);
  const before = w.g.readsOf(w.a);
  const A2 = await w.app.connect(w.a);
  A2.send({ type: 'presence' });
  const first = await A2.next('friendPresence', m => (m as Msg<'friendPresence'>).full, 4000) as Msg<'friendPresence'>;
  assert.equal(w.b.account in first.statuses, false, 'the new tab never shows the ex-friend');
  assert.equal(w.g.readsOf(w.a) - before, 1);
  await until(() => removedFor(A1, w.b));
});

test('R2 R1-03: removed, then a re-check within 3 s: nothing stale is sent; one read when the 3 s end removes the ex-friend', async t => {
  const w = await world(t);
  const A = await w.online(w.a);
  await w.online(w.b);
  await until(() => shows(A, w.b));
  w.g.unfriend(w.a, w.b);
  A.queue.length = 0;
  const before = w.g.readsOf(w.a);
  A.send({ type: 'presence' });
  A.send({ type: 'presence' }); // a second one in the same window adds nothing
  await sleep(300);
  assert.equal(shows(A, w.b), false, 'what was shown is not sent again');
  await until(() => removedFor(A, w.b), READ_GAP + 1000);
  assert.equal(w.g.readsOf(w.a) - before, 1, 'one read for the window');
});

// ───────────────────────── R1-04 · one read, one publication ─────────────────────────

test('R2 R1-04: 1, 2 and 5 tabs registering together and re-checking together: one read each time (plus one follow-up per login), one full state per tab, then only changes', async t => {
  const w = await world(t);
  await w.online(w.a);
  for (const n of [1, 2, 5]) {
    const release = w.g.hold(w.b, 'end');
    const before = w.g.readsOf(w.b);
    const opening = Promise.all(Array.from({ length: n }, () => w.online(w.b)));
    await until(() => w.app.lobby.stats().friends!.presence === 1 + n);
    release();
    const tabs = await opening;
    assert.equal(w.g.readsOf(w.b) - before, 1, `${n}: one read for ${n} registrations`);
    for (const tab of tabs) assert.equal(fulls(tab), 1, `${n}: one full state per tab`);
    await sleep(READ_GAP);
    const again = w.g.hold(w.b, 'end');
    tabs.forEach(tab => tab.send({ type: 'presence' }));
    await until(() => w.g.readsOf(w.b) === before + 2);
    await sleep(100); // every re-check has arrived and joined the read in flight
    again();
    await sleep(300);
    assert.equal(w.g.readsOf(w.b) - before, 2, `${n}: one read for ${n} re-checks`);
    // Re-checks that joined a read already in flight (it may predate what those clients just did) are followed by exactly
    // one more read when the 3 s end, however many there were; a lone re-check started its own read and needs none.
    const followUp = n > 1 ? 1 : 0;
    await sleep(READ_GAP + 300);
    assert.equal(w.g.readsOf(w.b) - before, 2 + followUp, `${n}: ${followUp} follow-up read in all`);
    for (const tab of tabs) assert.equal(fulls(tab), 1, `${n}: no second full state`);
    for (const tab of tabs) tab.socket.close();
    await until(() => w.app.lobby.stats().friends!.presence === 1);
  }
});

test('R2 R1-04: a refreshed token of the same login shares its state; another session of the account is separate and reads for itself', async t => {
  const w = await world(t);
  await w.online(w.a);
  await w.online(w.b);
  assert.equal(w.app.lobby.stats().friends!.logins, 2);
  const refreshedToken = jwt(w.b.account, w.b.session, 'r2');
  w.app.fake.register({ ...w.b, token: refreshedToken });
  let before = w.g.readsOf(w.b);
  await w.online(refreshedToken);
  assert.equal(w.app.lobby.stats().friends!.logins, 2, 'same login: same state');
  assert.equal(w.g.readsOf(w.b) - before, 1, 'its first state still needs a read completed after it registered');
  before = w.g.readsOf(w.b);
  await w.online(w.app.fake.register(identity(2)));
  assert.equal(w.app.lobby.stats().friends!.logins, 3, 'another session: its own state');
  assert.equal(w.g.readsOf(w.b) - before, 1);
});

test('R2 R1-04: the last tab closes while its read is pending: the late answer recreates nothing and sends nothing', async t => {
  const w = await world(t);
  const release = w.g.hold(w.a, 'end');
  const A = await w.app.connect(w.a);
  A.send({ type: 'presence' });
  await until(() => w.g.readsOf(w.a) === 1);
  A.socket.close();
  await A.closed();
  release();
  await sleep(200);
  assert.equal(A.frames.some(f => f.message.type === 'friendPresence'), false);
  const stats = w.app.lobby.stats().friends!;
  assert.deepEqual([stats.presence, stats.logins, stats.tracked, stats.readsInFlight], [0, 0, 0, 0]);
});
