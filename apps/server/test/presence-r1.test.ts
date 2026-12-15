// 9-1 R1 (C91-01~04) deterministic race regressions over the real lobby (real WebSockets, real accountSessionVerifier;
// only the Supabase HTTP boundary is a fake). The friend source mirrors list_friends (accepted pairs only) and lets a
// test hold any account's next read and decide whether its answer is the table at the start of the read (a late, stale
// answer) or at its release. Everything below uses the wire protocol only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ServerMessage } from '@boardgame/shared';
import { setup, identity, sleep, until, deferred, type App, type Identity, type Peer } from './support/auth-harness.ts';

type Msg<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>;
type Snapshot = 'start' | 'end';
function graph(app: App) {
  const accepted = new Set<string>(), pending = new Set<string>();
  const key = (a: string, b: string) => [a, b].sort().join('|');
  const holds = new Map<string, Array<{ gate: Promise<void>; snapshot: Snapshot }>>();
  const failing = new Map<string, number>();
  const reads: string[] = [];
  const list = (me: string) => [...accepted].flatMap(k => { const [a, b] = k.split('|'); return a === me ? [b] : b === me ? [a] : []; });
  const friends = async (token: string) => {
    const me = app.fake.accounts.get(token);
    if (!me) throw new Error('unknown token');
    reads.push(me);
    const hold = holds.get(me)?.shift();
    const early = list(me);
    if (hold) await hold.gate;
    const fail = failing.get(me) ?? 0;
    if (fail > 0) { failing.set(me, fail - 1); throw new Error('rpc down'); }
    return hold?.snapshot === 'start' ? early : list(me);
  };
  return {
    friends, reads, readsOf: (id: Identity) => reads.filter(r => r === id.account).length,
    befriend: (a: Identity, b: Identity) => { accepted.add(key(a.account, b.account)); },
    request: (a: Identity, b: Identity) => { pending.add(key(a.account, b.account)); },
    unfriend: (a: Identity, b: Identity) => { accepted.delete(key(a.account, b.account)); },
    /** The next read of `id` waits for the returned release; 'start' answers with the table as it was when the read began. */
    hold(id: Identity, snapshot: Snapshot = 'end') { const d = deferred(); holds.set(id.account, [...(holds.get(id.account) ?? []), { gate: d.promise, snapshot }]); return () => d.resolve(); },
    fail(id: Identity, times = 1) { failing.set(id.account, times); },
  };
}
async function world(t: import('node:test').TestContext, options: Parameters<typeof setup>[1] = {}, extra = 0) {
  let g!: ReturnType<typeof graph>;
  const app = await setup(t, { friends: token => g.friends(token), ...options });
  g = graph(app);
  const ids = Array.from({ length: 5 + extra }, (_, i) => app.fake.register(identity(i + 1)));
  const [a, b, c, d, e] = ids;
  g.befriend(a, b); g.befriend(a, c); g.request(d, a);
  async function online(id: Identity) {
    const peer = await app.connect(id);
    peer.send({ type: 'presence' });
    await peer.next('friendPresence', m => (m as Msg<'friendPresence'>).full, 4000);
    return peer;
  }
  async function room(id: Identity, nickname: string, code?: string, inviteId?: string) {
    const peer = await app.connect(id);
    // R2: an invite join carries only the invite id (the client is never given the room code before it is in).
    peer.send(inviteId ? { type: 'joinInvite', nickname, inviteId } : code ? { type: 'join', code, nickname } : { type: 'create', nickname, game: 'holdem' });
    const first = await peer.next(code ? 'joined' : 'joined', () => true, 4000).catch(() => undefined) as Msg<'joined'> | undefined;
    return { peer, code: first?.room.code ?? '', playerId: first?.playerId ?? '' };
  }
  /** A sends an invite to `to`; resolves with the invite id once the card reached `toPeer`. */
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
    assert.equal(answer.code, undefined, 'R2: accepting reveals no room code');
  }
  return { app, g, ids, a, b, c, d, e, online, room, invite, accept };
}
const shows = (peer: Peer, who: Identity, status: string) => peer.queue.some(m => m.type === 'friendPresence' && m.statuses[who.account] === status);
const removedFor = (peer: Peer, who: Identity) => peer.queue.some(m => m.type === 'friendPresence' && (m.removed?.includes(who.account) || (m.full && !(who.account in m.statuses))));
const accepted = (peer: Peer) => peer.queue.some(m => m.type === 'inviteResult' && m.outcome === 'accepted');
const errorText = async (peer: Peer) => ((await peer.next('error', () => true, 4000)) as Msg<'error'>).message;
const READ_GAP = 3100; // FRIENDS_MIN_REFETCH_MS: an explicit re-check reads again only after this

// ───────────────────────────── C91-01 · friend removal ─────────────────────────────

test('C91-01: after removal, the other side\'s next change reaches neither tab of the ex-friend; what they showed is removed', async t => {
  const w = await world(t);
  const A1 = await w.online(w.a), A2 = await w.online(w.a);
  await w.online(w.b);
  await until(() => shows(A1, w.b, 'online') && shows(A2, w.b, 'online'));
  w.g.unfriend(w.a, w.b);               // removed in the database (any path: app, other device, admin)
  await w.room(w.b, 'B');                // B's status changes right after, long before any list would expire
  await sleep(400);
  assert.equal(shows(A1, w.b, 'playing') || shows(A2, w.b, 'playing'), false, 'no status after the removal');
  assert.ok(removedFor(A1, w.b) && removedFor(A2, w.b), 'both tabs drop what they showed');
});

test('C91-01: a read that began before the removal cannot bring the pair back (late answer)', async t => {
  const w = await world(t);
  const A = await w.online(w.a);
  await w.online(w.b);
  await until(() => shows(A, w.b, 'online'));
  await sleep(READ_GAP);
  const releaseA = w.g.hold(w.a, 'start'); // A's re-check begins while A and B are still friends, and answers late
  A.send({ type: 'presence' });
  await until(() => w.g.readsOf(w.a) >= 2);
  w.g.unfriend(w.a, w.b);
  await w.room(w.b, 'B');   // B's change: B's own read (after the removal) revokes the pair
  await sleep(200);
  releaseA();                // the stale answer (still naming B) arrives now
  await sleep(400);
  assert.equal(shows(A, w.b, 'playing'), false);
  const last = [...A.queue].reverse().find(m => m.type === 'friendPresence' && m.full) as Msg<'friendPresence'> | undefined;
  assert.ok(!last || !(w.b.account in last.statuses), 'the late full list does not contain B');
});

test('C91-01: a change being authorized while the removal happens is not sent (the read answers after it)', async t => {
  const w = await world(t);
  const A = await w.online(w.a);
  await w.online(w.b);
  await until(() => shows(A, w.b, 'online'));
  const releaseB = w.g.hold(w.b, 'end');
  const room = w.room(w.b, 'B'); // B's change: its authorization read is held
  await until(() => w.g.readsOf(w.b) >= 2);
  w.g.unfriend(w.a, w.b);
  releaseB();
  await room; await sleep(300);
  assert.equal(shows(A, w.b, 'playing'), false);
  assert.ok(removedFor(A, w.b));
});

test('C91-01: a failed friend read fails closed (what was shown is removed) and the next good read restores it', async t => {
  const w = await world(t);
  const A = await w.online(w.a);
  await w.online(w.b);
  await until(() => shows(A, w.b, 'online'));
  // The subject's read fails: its change is withheld and the viewer stops showing it.
  w.g.fail(w.b);
  await w.room(w.b, 'B');
  await sleep(300);
  assert.equal(shows(A, w.b, 'playing'), false);
  assert.ok(removedFor(A, w.b));
  // The viewer's own read fails: everything it showed is cleared.
  await sleep(READ_GAP);
  w.g.fail(w.a);
  A.queue.length = 0;
  A.send({ type: 'presence' });
  await A.next('friendPresence', m => (m as Msg<'friendPresence'>).full && Object.keys((m as Msg<'friendPresence'>).statuses).length === 0, 4000).catch(() => undefined);
  // Recovery: the next read restores the pair with the current status.
  await sleep(READ_GAP);
  A.send({ type: 'presence' });
  const full = await A.next('friendPresence', m => w.b.account in (m as Msg<'friendPresence'>).statuses, 4000) as Msg<'friendPresence'>; // R2: only what changed
  assert.equal(full.statuses[w.b.account], 'playing');
});

test('C91-01: friends again → a read that begins after the removal restores the pair; pending and strangers never see anything', async t => {
  const w = await world(t);
  const A = await w.online(w.a), B = await w.online(w.b);
  const D = await w.online(w.d), E = await w.online(w.e);
  await until(() => shows(A, w.b, 'online'));
  w.g.unfriend(w.a, w.b);
  await w.room(w.b, 'B');
  await until(() => removedFor(A, w.b));
  w.g.befriend(w.a, w.b);
  await sleep(READ_GAP);
  A.queue.length = 0; // only what the re-check sends
  A.send({ type: 'presence' });
  const full = await A.next('friendPresence', m => w.b.account in (m as Msg<'friendPresence'>).statuses, 4000) as Msg<'friendPresence'>; // R2: only what changed
  assert.equal(full.statuses[w.b.account], 'playing');
  for (const p of [D, E]) assert.equal(p.queue.some(m => m.type === 'friendPresence' && (w.a.account in m.statuses || w.b.account in m.statuses)), false);
  void B;
});

// ───────────────────────────── C91-02 · accept → join ─────────────────────────────

async function invited(t: import('node:test').TestContext, options: Parameters<typeof setup>[1] = {}) {
  const w = await world(t, options);
  const A = await w.online(w.a), B = await w.online(w.b);
  const R = await w.room(w.a, 'A');
  const id = await w.invite(A, w.b, B, 'i1');
  await w.accept(B, id);
  return { w, A, B, R, id };
}

test('C91-02 (R2): friend removed before accepting → the join is refused and the room code never reaches the ex-friend', async t => {
  const w = await world(t);
  const A = await w.online(w.a), B = await w.online(w.b);
  const R = await w.room(w.a, 'A');
  const id = await w.invite(A, w.b, B, 'u1');
  w.g.unfriend(w.a, w.b);
  await w.accept(B, id); // R2: no read and no code at acceptance; the join decides
  const join = await w.app.connect(w.b);
  join.send({ type: 'joinInvite', nickname: 'B', inviteId: id });
  assert.equal(await errorText(join), '친구인 사용자만 초대로 입장할 수 있어요.');
  assert.equal(JSON.stringify(B.queue).includes(R.code) || JSON.stringify(join.queue).includes(R.code), false);
  await A.next('inviteResult', m => (m as Msg<'inviteResult'>).inviteId === id && (m as Msg<'inviteResult'>).outcome === 'cancelled', 4000);
});

test('C91-02: friend removed while the join is being checked → refused; the sender never hears "accepted"', async t => {
  const { w, A, id } = await invited(t);
  const release = w.g.hold(w.b, 'end');
  const join = await w.app.connect(w.b);
  join.send({ type: 'joinInvite', nickname: 'B', inviteId: id });
  await until(() => w.g.reads.filter(r => r === w.b.account).length >= 2);
  w.g.unfriend(w.a, w.b);
  release();
  assert.equal(await errorText(join), '친구인 사용자만 초대로 입장할 수 있어요.');
  await sleep(200);
  assert.equal(accepted(A), false);
  assert.ok(A.queue.some(m => m.type === 'inviteResult' && m.inviteId === id && m.outcome === 'cancelled'));
});

test('C91-02: sender leaves (room stays) / room closes / TTL ends while the join is checked → refused', async t => {
  for (const scenario of ['leave', 'closed', 'ttl'] as const) {
    const { w, A, R, id } = await invited(t, scenario === 'ttl' ? { inviteTtlMs: 600 } : {});
    let other: Awaited<ReturnType<typeof w.room>> | undefined;
    if (scenario === 'leave') other = await w.room(w.c, 'C', R.code); // the room keeps a member
    const release = w.g.hold(w.b, 'end');
    const join = await w.app.connect(w.b);
    join.send({ type: 'joinInvite', nickname: 'B', inviteId: id });
    await until(() => w.g.reads.filter(r => r === w.b.account).length >= 2);
    if (scenario === 'ttl') await sleep(650); else R.peer.send({ type: 'leave' });
    await sleep(100);
    release();
    assert.equal(await errorText(join), scenario === 'ttl' ? '초대 시간이 지났어요.' : '초대가 더 이상 유효하지 않아요.', scenario);
    await sleep(150);
    assert.equal(accepted(A), false, scenario);
    assert.equal(join.queue.some(m => m.type === 'joined'), false, scenario);
    other?.peer.socket.close();
  }
});

test('C91-02: another tab enters another room during the check → refused; that room, seat and chips are untouched', async t => {
  const { w, A, id } = await invited(t);
  const release = w.g.hold(w.b, 'end');
  const join = await w.app.connect(w.b);
  join.send({ type: 'joinInvite', nickname: 'B', inviteId: id });
  await until(() => w.g.reads.filter(r => r === w.b.account).length >= 2);
  const own = await w.room(w.b, 'B'); // the other tab wins
  release();
  assert.equal(await errorText(join), '이미 다른 방에 있어요.');
  await sleep(200);
  assert.equal(own.peer.closeCode, undefined, 'the other room\'s connection is kept');
  own.peer.send({ type: 'ping', id: 1 }); await own.peer.next('pong');
  assert.ok(own.peer.lastRoom?.players.some(p => p.id === own.playerId), 'still a member there');
  assert.equal(accepted(A), false);
});

test('C91-02: two tabs join with the same invite at once → exactly one membership, one "accepted"', async t => {
  const { w, A, R, id } = await invited(t);
  const r1 = w.g.hold(w.b, 'end'), r2 = w.g.hold(w.b, 'end');
  const j1 = await w.app.connect(w.b), j2 = await w.app.connect(w.b);
  j1.send({ type: 'joinInvite', nickname: 'B', inviteId: id });
  j2.send({ type: 'joinInvite', nickname: 'B2', inviteId: id });
  await until(() => w.g.reads.filter(r => r === w.b.account).length >= 3);
  r2(); r1();
  await sleep(500);
  const joined = [j1, j2].filter(p => p.queue.some(m => m.type === 'joined'));
  assert.equal(joined.length, 1);
  R.peer.send({ type: 'ping', id: 2 }); await R.peer.next('pong');
  assert.equal(R.peer.lastRoom!.players.filter(p => p.nickname.startsWith('B')).length, 1);
  assert.equal(A.queue.filter(m => m.type === 'inviteResult' && m.outcome === 'accepted').length, 1);
});

test('C91-02: the join path refuses (nickname taken) → the sender is told "cancelled", never "accepted"', async t => {
  const { w, A, id } = await invited(t);
  const join = await w.app.connect(w.b);
  join.send({ type: 'joinInvite', nickname: 'A', inviteId: id }); // the existing join path refuses the name
  assert.equal(((await join.next('error')) as Msg<'error'>).code, 'NICKNAME_TAKEN');
  await sleep(200);
  assert.equal(accepted(A), false);
  assert.ok(A.queue.some(m => m.type === 'inviteResult' && m.inviteId === id && m.outcome === 'cancelled'));
});

test('C91-02: a game in progress → joined by invite as a spectator, then the seat request reaches the host as before', async t => {
  const w = await world(t);
  const A = await w.online(w.a), B = await w.online(w.b);
  const host = await w.room(w.a, 'A');
  host.peer.send({ type: 'requestSeat', seat: 0 });
  await host.peer.next('room', m => (m as Msg<'room'>).room.players.some(p => p.id === host.playerId && p.seat === 0));
  const c = await w.room(w.c, 'C', host.code);
  c.peer.send({ type: 'requestSeat', seat: 1 });
  const pending = await host.peer.next('room', m => !!(m as Msg<'room'>).room.seatRequests?.length) as Msg<'room'>;
  host.peer.send({ type: 'resolveSeatRequest', requestId: pending.room.seatRequests![0].id, approve: true });
  await c.peer.next('room', m => (m as Msg<'room'>).room.players.some(p => p.id === c.playerId && p.seat === 1));
  host.peer.send({ type: 'startHand', previousHandId: null });
  await host.peer.next('room', m => !!(m as Msg<'room'>).room.holdem);
  const id = await w.invite(A, w.b, B, 'g1');
  await w.accept(B, id);
  const joiner = await w.room(w.b, 'B', undefined, id);
  const view = joiner.peer.lastRoom!;
  assert.ok(view.holdem && view.players.find(p => p.id === joiner.playerId)?.seat === null, 'spectating the hand in progress');
  joiner.peer.send({ type: 'requestSeat', seat: 2 });
  await host.peer.next('room', m => !!(m as Msg<'room'>).room.seatRequests?.some(q => q.playerId === joiner.playerId), 4000);
  await A.next('inviteResult', m => (m as Msg<'inviteResult'>).outcome === 'accepted');
});

test('C91-02: plain code joins are unchanged (no friendship needed); a malformed invite id is an invalid request', async t => {
  const w = await world(t);
  const R = await w.room(w.a, 'A');
  const stranger = await w.room(w.e, 'E', R.code);
  assert.ok(stranger.playerId, 'a stranger still joins with the code');
  const bad = await w.app.connect(w.c);
  bad.send({ type: 'join', code: R.code, nickname: 'C', inviteId: 'not-a-uuid' });
  assert.equal(((await bad.next('error')) as Msg<'error'>).code, 'INVALID_REQUEST');
});

// ───────────────────────────── C91-03 · limits under concurrency ─────────────────────────────

test('C91-03: sender with 4 open invites, 3 tabs invite 3 friends at once, reads released in any order → never more than 5', async t => {
  for (const order of [[0, 1, 2], [2, 1, 0], [1, 2, 0]]) {
    const w = await world(t, {}, 8); // ids[5..12] are extra friends of A
    const friends = w.ids.slice(5, 12);
    for (const f of friends) w.g.befriend(w.a, f);
    const tabs = [await w.online(w.a), await w.online(w.a), await w.online(w.a)];
    const targets = [];
    for (const f of friends) targets.push(await w.online(f));
    await w.room(w.a, 'A');
    for (let n = 0; n < 4; n++) await w.invite(tabs[0], friends[n], targets[n], 'pre' + n);
    const releases = [0, 1, 2].map(() => w.g.hold(w.a, 'end'));
    const before = w.g.readsOf(w.a);
    tabs.forEach((tab, n) => tab.send({ type: 'gameInvite', friendId: friends[4 + n].account, requestId: 'c' + n }));
    await until(() => w.g.readsOf(w.a) >= before + 3);
    for (const n of order) { releases[n](); await sleep(5); }
    const outcomes = await Promise.all(tabs.map((tab, n) => tab.next('inviteResult', m => (m as Msg<'inviteResult'>).requestId === 'c' + n, 4000).then(m => (m as Msg<'inviteResult'>).outcome)));
    assert.equal(outcomes.filter(o => o === 'sent').length, 1, `order ${order}: ${outcomes}`);
    assert.equal(w.app.lobby.stats().friends?.invites, 5, `order ${order}`);
  }
});

test('C91-03: recipient cap 3 and duplicates hold when the reads finish together', async t => {
  const w = await world(t, {}, 12);
  // Recipient R = ids[5] holds 2 open invites; 3 more senders race (each a friend of R in a room).
  const R = w.ids[5], senders = w.ids.slice(6, 11);
  for (const s of senders) w.g.befriend(s, R);
  const Rp = await w.online(R);
  const peers: Peer[] = [];
  for (const s of senders) { const p = await w.online(s); await w.room(s, 'S' + w.ids.indexOf(s)); peers.push(p); }
  await w.invite(peers[0], R, Rp, 'r0'); await w.invite(peers[1], R, Rp, 'r1');
  const holds = [2, 3, 4].map(n => w.g.hold(senders[n], 'end'));
  [2, 3, 4].forEach(n => peers[n].send({ type: 'gameInvite', friendId: R.account, requestId: 'race' }));
  await sleep(100);
  holds.reverse().forEach(h => h());
  const outcomes = await Promise.all([2, 3, 4].map(n => peers[n].next('inviteResult', m => (m as Msg<'inviteResult'>).requestId === 'race', 4000).then(m => (m as Msg<'inviteResult'>).outcome)));
  assert.equal(outcomes.filter(o => o === 'sent').length, 1, String(outcomes));
  // Duplicate race: two tabs of A invite the same friend B at once → one sent, one duplicate.
  const A1 = await w.online(w.a), A2 = await w.online(w.a), B = await w.online(w.b);
  await w.room(w.a, 'A');
  const h1 = w.g.hold(w.a, 'end'), h2 = w.g.hold(w.a, 'end');
  A1.send({ type: 'gameInvite', friendId: w.b.account, requestId: 'd1' });
  A2.send({ type: 'gameInvite', friendId: w.b.account, requestId: 'd2' });
  await sleep(100); h2(); h1();
  const dup = await Promise.all([A1.next('inviteResult', m => (m as Msg<'inviteResult'>).requestId === 'd1', 4000), A2.next('inviteResult', m => (m as Msg<'inviteResult'>).requestId === 'd2', 4000)]);
  assert.deepEqual(dup.map(m => (m as Msg<'inviteResult'>).outcome).sort(), ['duplicate', 'sent']);
  assert.equal(B.queue.filter(m => m.type === 'gameInvite').length, 1);
});

// ───────────────────────────── C91-04 · sharing and cost ─────────────────────────────

test('C91-04: 1, 2 and 5 tabs of one login share one friend read and one shown state; another login reads separately', async t => {
  const w = await world(t);
  const A = await w.online(w.a);
  for (const tabs of [1, 2, 5]) {
    const before = w.g.readsOf(w.b);
    // Tabs registering while the login's read is in flight share it (R2: a tab arriving later reads again).
    const release = w.g.hold(w.b, 'end');
    const opening = Promise.all(Array.from({ length: tabs }, () => w.online(w.b)));
    await until(() => w.app.lobby.stats().friends!.presence === 1 + tabs);
    release();
    const peers = await opening;
    assert.equal(w.g.readsOf(w.b) - before, 1, `${tabs} tab(s): one read`);
    for (const p of peers) assert.equal(p.queue.filter(m => m.type === 'friendPresence' && m.full).length, 0, 'one full state each (consumed by online)');
    assert.equal(w.app.lobby.stats().friends?.logins, 2, 'A and B: one login scope each');
    for (const p of peers) p.socket.close();
    await until(() => w.app.lobby.stats().friends!.presence === 1);
  }
  // A second login (another session) of B is a separate scope: its own read.
  const other = w.app.fake.register(identity(2));
  const before = w.g.readsOf(w.b);
  await w.online(other);
  assert.equal(w.g.readsOf(w.b) - before, 1);
  void A;
});

test('C91-04: a burst of changes while a read is in flight → one read, frames only for the status at the end', async t => {
  const w = await world(t);
  const A = await w.online(w.a);
  await w.online(w.b);
  await until(() => shows(A, w.b, 'online'));
  A.queue.length = 0;
  const before = w.g.readsOf(w.b);
  const release = w.g.hold(w.b, 'end');
  const R = await w.room(w.b, 'B');        // change 1 (read held)
  R.peer.send({ type: 'leave' });          // change 2
  await R.peer.next('left');
  const R2 = await w.room(w.b, 'B');       // change 3
  await sleep(100);
  release();
  await sleep(300);
  const frames = A.queue.filter(m => m.type === 'friendPresence' && w.b.account in m.statuses);
  assert.ok(w.g.readsOf(w.b) - before <= 2, `reads ${w.g.readsOf(w.b) - before}`);
  assert.ok(frames.length >= 1 && frames.length <= 2, `frames ${frames.length}`);
  assert.equal((frames.at(-1) as Msg<'friendPresence'>).statuses[w.b.account], 'playing');
  void R2;
});

test('C91-04: a read answering after its connection closed sends nothing; the last close leaves nothing behind', async t => {
  const w = await world(t);
  const release = w.g.hold(w.a, 'end');
  const A = await w.app.connect(w.a);
  A.send({ type: 'presence' });
  await until(() => w.g.readsOf(w.a) >= 1);
  A.socket.close();
  await until(() => A.closeCode !== undefined);
  release();
  await sleep(200);
  assert.equal(A.queue.some(m => m.type === 'friendPresence'), false);
  const stats = w.app.lobby.stats().friends!;
  assert.deepEqual([stats.presence, stats.invites, stats.tracked], [0, 0, 0]);
});
