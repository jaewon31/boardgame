// 9-1 friend presence and direct game invites over the real lobby (real WebSockets, real accountSessionVerifier;
// only the Supabase HTTP boundary is a fake). The friend source mirrors list_friends: accepted pairs only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ServerMessage } from '@boardgame/shared';
import { setup, identity, sleep, until, type App, type Identity, type Peer } from './support/auth-harness.ts';
import { acceptedFriends } from '../src/friendDirectory.ts';

type Msg<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>;
/** Accepted friendships by account; pending ones are kept apart (never returned, as list_friends' accepted filter). */
function graph(app: App) {
  const accepted = new Set<string>(), pending = new Set<string>();
  const key = (a: string, b: string) => [a, b].sort().join('|');
  const calls: string[] = [];
  const friends = async (token: string) => {
    const me = app.fake.accounts.get(token);
    if (!me) throw new Error('unknown token');
    calls.push(me);
    const rows = [...accepted, ...pending].flatMap(k => {
      const [a, b] = k.split('|'); if (a !== me && b !== me) return [];
      return [{ other_id: a === me ? b : a, status: accepted.has(k) ? 'accepted' : 'pending' }];
    });
    return acceptedFriends(rows);
  };
  return { friends, calls, befriend: (a: Identity, b: Identity) => { accepted.add(key(a.account, b.account)); },
    request: (a: Identity, b: Identity) => { pending.add(key(a.account, b.account)); },
    unfriend: (a: Identity, b: Identity) => { accepted.delete(key(a.account, b.account)); } };
}
async function world(t: import('node:test').TestContext, options: Parameters<typeof setup>[1] = {}) {
  let g!: ReturnType<typeof graph>;
  const app = await setup(t, { friends: token => g.friends(token), ...options });
  g = graph(app);
  const [a, b, c, d, e] = [1, 2, 3, 4, 5].map(n => app.fake.register(identity(n)));
  g.befriend(a, b); g.befriend(a, c); g.request(d, a);
  /** A presence connection for this identity; resolves with its first full status list. */
  async function online(id: Identity) {
    const peer = await app.connect(id);
    peer.send({ type: 'presence' });
    const full = await peer.next('friendPresence', m => (m as Msg<'friendPresence'>).full) as Msg<'friendPresence'>;
    return { peer, full: full.statuses };
  }
  async function room(id: Identity, nickname: string) {
    const peer = await app.connect(id);
    peer.send({ type: 'create', nickname, game: 'holdem' });
    const joined = await peer.next('joined') as Msg<'joined'>;
    return { peer, code: joined.room.code, playerId: joined.playerId };
  }
  const status = (peer: Peer, id: Identity, value: string) => peer.next('friendPresence', m => (m as Msg<'friendPresence'>).statuses[id.account] === value);
  return { app, g, a, b, c, d, e, online, room, status };
}
const silent = async (peer: Peer, type: ServerMessage['type'], pred: (m: ServerMessage) => boolean = () => true, ms = 250) => {
  await sleep(ms); return peer.queue.some(m => m.type === type && pred(m));
};

test('statuses go only to accepted friends: online, playing and offline from the server\'s own state', async t => {
  const w = await world(t);
  const A = await w.online(w.a);
  assert.deepEqual(A.full, { [w.b.account]: 'offline', [w.c.account]: 'offline' }, 'pending (D) and strangers (E) are never listed');
  const B = await w.online(w.b);
  assert.deepEqual(B.full, { [w.a.account]: 'online' }, 'B sees only its accepted friend A, never C (not B\'s friend)');
  await w.status(A.peer, w.b, 'online');
  // D (pending with A) and E (stranger) come online: A hears nothing about them, and they hear nothing about A.
  const D = await w.online(w.d), E = await w.online(w.e);
  assert.deepEqual(D.full, {}); assert.deepEqual(E.full, {});
  assert.equal(await silent(A.peer, 'friendPresence', m => [w.d.account, w.e.account].some(id => id in (m as Msg<'friendPresence'>).statuses)), false);
  // C is A's friend but not B's: C's changes reach A only.
  const C = await w.online(w.c);
  await w.status(A.peer, w.c, 'online');
  assert.equal(await silent(B.peer, 'friendPresence', m => w.c.account in (m as Msg<'friendPresence'>).statuses), false);
  assert.equal(await silent(D.peer, 'friendPresence'), false); assert.equal(await silent(E.peer, 'friendPresence'), false);
  C.peer.socket.close();
  await w.status(A.peer, w.c, 'offline');
  assert.equal(await silent(B.peer, 'friendPresence', m => w.c.account in (m as Msg<'friendPresence'>).statuses), false);
  // B enters a room (its own room connection): playing, with no room code or detail in the frame.
  const R = await w.room(w.b, 'B');
  const playing = await w.status(A.peer, w.b, 'playing') as Msg<'friendPresence'>;
  assert.equal(JSON.stringify(playing).includes(R.code), false);
  assert.deepEqual(Object.keys(playing.statuses), [w.b.account]);
  R.peer.send({ type: 'leave' });
  await w.status(A.peer, w.b, 'online');
  B.peer.socket.close();
  await w.status(A.peer, w.b, 'offline');
});

test('a member whose connections are all gone is offline; a member connected only by its room socket is playing', async t => {
  const w = await world(t);
  const A = await w.online(w.a);
  const R = await w.room(w.c, 'C'); // C never opened a presence connection (an older client)
  await w.status(A.peer, w.c, 'playing');
  R.peer.socket.terminate(); // dropped: the seat and membership are held, but no live connection
  await w.status(A.peer, w.c, 'offline');
});

test('unverified connections never count as online, and are not registered', async t => {
  const w = await world(t);
  const A = await w.online(w.a);
  const forged = await w.app.connect('not-a-token');
  forged.send({ type: 'presence' });
  assert.equal(await forged.closed(), 4004);
  const ended = await w.app.connect(w.b);
  w.app.fake.revoke(w.b); // session ended before the check: RPC null
  ended.send({ type: 'presence' });
  assert.equal(await ended.closed(), 4004);
  assert.equal(await silent(A.peer, 'friendPresence', m => w.b.account in (m as Msg<'friendPresence'>).statuses), false);
  assert.equal(w.app.lobby.stats().friends?.presence, 1);
});

test('several tabs of one account: online until the last one closes', async t => {
  const w = await world(t);
  const A = await w.online(w.a);
  const B1 = await w.online(w.b); await w.status(A.peer, w.b, 'online');
  const B2 = await w.online(w.b);
  B1.peer.socket.close();
  assert.equal(await silent(A.peer, 'friendPresence', m => (m as Msg<'friendPresence'>).statuses[w.b.account] === 'offline'), false);
  B2.peer.socket.close();
  await w.status(A.peer, w.b, 'offline');
});

test('a login that ends (logout, another device, expiry) drops presence at the server re-check', async t => {
  const w = await world(t, { authValidityMs: 600, authRecheckMs: 200, authRecheckJitterMs: [0, 0] });
  const A = await w.online(w.a);
  const B = await w.online(w.b); await w.status(A.peer, w.b, 'online');
  w.app.fake.revoke(w.b);
  assert.equal(await B.peer.closed(3000), 4004);
  await w.status(A.peer, w.b, 'offline', );
});

test('removing a friend stops statuses both ways once each side re-checks; the server reads the list itself', async t => {
  const w = await world(t);
  const A = await w.online(w.a), B = await w.online(w.b);
  await w.status(A.peer, w.b, 'online');
  w.g.unfriend(w.a, w.b);
  await sleep(3100); // FRIENDS_MIN_REFETCH_MS
  // R2: a re-check sends only what changed. A's read no longer names B: both sides drop the pair at once.
  A.peer.send({ type: 'presence' });
  await A.peer.next('friendPresence', m => !!(m as Msg<'friendPresence'>).removed?.includes(w.b.account));
  await B.peer.next('friendPresence', m => !!(m as Msg<'friendPresence'>).removed?.includes(w.a.account));
  B.peer.send({ type: 'presence' });
  assert.equal(await silent(B.peer, 'friendPresence'), false, 'nothing changed for B: nothing sent');
  A.peer.queue.length = 0;
  const R = await w.room(w.b, 'B');
  assert.equal(await silent(A.peer, 'friendPresence'), false, 'no status of a removed friend');
  R.peer.socket.close();
});

test('invite → card without the room code → accept reveals no code (R2); the join with only the invite id enters once; only then "accepted"', async t => {
  const w = await world(t);
  const A = await w.online(w.a), B = await w.online(w.b);
  const R = await w.room(w.a, '에이');
  A.peer.send({ type: 'gameInvite', friendId: w.b.account, requestId: 'r1' });
  const sent = await A.peer.next('inviteResult', m => (m as Msg<'inviteResult'>).requestId === 'r1') as Msg<'inviteResult'>;
  assert.equal(sent.outcome, 'sent');
  const card = await B.peer.next('gameInvite') as Msg<'gameInvite'>;
  assert.equal(card.invite.fromNickname, '에이'); assert.equal(card.invite.fromId, w.a.account);
  assert.ok(card.invite.expiresAt - card.invite.serverNow <= 60_000 && card.invite.expiresAt - card.invite.serverNow > 55_000);
  assert.equal(JSON.stringify(card).includes(R.code), false, 'no room code before acceptance');
  // A double click (and another tab of A) cannot create a second invite.
  A.peer.send({ type: 'gameInvite', friendId: w.b.account, requestId: 'r2' });
  assert.equal((await A.peer.next('inviteResult', m => (m as Msg<'inviteResult'>).requestId === 'r2') as Msg<'inviteResult'>).outcome, 'duplicate');
  assert.equal(await silent(B.peer, 'gameInvite'), false);
  // C (also A's friend) tries B's invite id, and a forged id: same refusal, and B's invite is untouched.
  const C = await w.online(w.c);
  C.peer.send({ type: 'inviteResponse', inviteId: card.invite.id, accept: true });
  assert.equal((await C.peer.next('inviteAnswer') as Msg<'inviteAnswer'>).outcome, 'unavailable');
  C.peer.send({ type: 'inviteResponse', inviteId: '00000000-0000-4000-8000-0000000000ff', accept: true });
  assert.equal((await C.peer.next('inviteAnswer') as Msg<'inviteAnswer'>).outcome, 'unavailable');
  B.peer.send({ type: 'inviteResponse', inviteId: card.invite.id, accept: true });
  const answer = await B.peer.next('inviteAnswer') as Msg<'inviteAnswer'>;
  assert.deepEqual([answer.outcome, answer.code], ['join', undefined]);
  assert.equal(JSON.stringify(B.peer.queue).includes(R.code), false, 'R2: no room code before the join is committed');
  // R1 (C91-02): accepting alone tells the sender nothing; the answer is given once.
  assert.equal(await silent(A.peer, 'inviteResult', m => (m as Msg<'inviteResult'>).outcome === 'accepted'), false);
  B.peer.send({ type: 'inviteResponse', inviteId: card.invite.id, accept: true });
  assert.equal((await B.peer.next('inviteAnswer') as Msg<'inviteAnswer'>).outcome, 'unavailable', 'answered once');
  // The join carries the invite id; the existing join path runs (unseated member, the host still approves seats).
  const Bt = await w.app.connect(w.b);
  Bt.send({ type: 'joinInvite', nickname: '비', inviteId: card.invite.id });
  const joined = await Bt.next('joined') as Msg<'joined'>;
  assert.equal(joined.room.code, R.code, 'the room the invite names, first known from joined');
  assert.equal(joined.room.players.find(p => p.id === joined.playerId)?.seat, null);
  assert.equal((await A.peer.next('inviteResult', m => (m as Msg<'inviteResult'>).outcome === 'accepted') as Msg<'inviteResult'>).inviteId, card.invite.id);
  await w.status(A.peer, w.b, 'playing');
  // The same invite cannot be used again (consumed by the join).
  const again = await w.app.connect(w.b);
  again.send({ type: 'joinInvite', nickname: '비2', inviteId: card.invite.id });
  assert.equal((await again.next('error') as Msg<'error'>).message, '초대가 더 이상 유효하지 않아요.');
});

test('two tabs of the recipient: one answer closes the card in the other; a decline reaches the sender', async t => {
  const w = await world(t);
  const A = await w.online(w.a), B1 = await w.online(w.b), B2 = await w.online(w.b);
  await w.room(w.a, 'A');
  A.peer.send({ type: 'gameInvite', friendId: w.b.account, requestId: 'x' });
  const card = await B1.peer.next('gameInvite') as Msg<'gameInvite'>;
  await B2.peer.next('gameInvite');
  B1.peer.send({ type: 'inviteResponse', inviteId: card.invite.id, accept: false });
  assert.equal((await B1.peer.next('inviteAnswer') as Msg<'inviteAnswer'>).outcome, 'declined');
  assert.equal((await B2.peer.next('inviteClosed') as Msg<'inviteClosed'>).reason, 'answered');
  await A.peer.next('inviteResult', m => (m as Msg<'inviteResult'>).outcome === 'declined');
  B2.peer.send({ type: 'inviteResponse', inviteId: card.invite.id, accept: true });
  assert.equal((await B2.peer.next('inviteAnswer') as Msg<'inviteAnswer'>).outcome, 'unavailable');
});

test('who cannot be invited: offline, playing, pending, stranger, self; and a sender outside any room', async t => {
  const w = await world(t);
  const A = await w.online(w.a);
  const ask = async (friend: Identity, id: string) => {
    A.peer.send({ type: 'gameInvite', friendId: friend.account, requestId: id });
    return (await A.peer.next('inviteResult', m => (m as Msg<'inviteResult'>).requestId === id) as Msg<'inviteResult'>).outcome;
  };
  assert.equal(await ask(w.b, 'n0'), 'not_in_room');
  await w.room(w.a, 'A');
  assert.equal(await ask(w.c, 'n1'), 'offline');
  await w.room(w.c, 'C'); await w.online(w.c);
  assert.equal(await ask(w.c, 'n2'), 'busy');
  await w.online(w.d); await w.online(w.e);
  assert.equal(await ask(w.d, 'n3'), 'not_friend', 'a pending request is not a friendship');
  assert.equal(await ask(w.e, 'n4'), 'not_friend');
  assert.equal(await ask(w.a, 'n5'), 'not_friend');
});

test('an invite ends when it expires, when the sender leaves, when the recipient enters a room, or when the friendship ends', async t => {
  const w = await world(t, { inviteTtlMs: 300 });
  const A = await w.online(w.a), B = await w.online(w.b);
  const R = await w.room(w.a, 'A');
  const invite = async (id: string) => {
    A.peer.send({ type: 'gameInvite', friendId: w.b.account, requestId: id });
    await A.peer.next('inviteResult', m => (m as Msg<'inviteResult'>).requestId === id && (m as Msg<'inviteResult'>).outcome === 'sent');
    return (await B.peer.next('gameInvite') as Msg<'gameInvite'>).invite.id;
  };
  // 1. Expiry (server clock): no timer; the late answer is refused.
  let id = await invite('e1');
  await sleep(350);
  B.peer.send({ type: 'inviteResponse', inviteId: id, accept: true });
  assert.equal((await B.peer.next('inviteAnswer') as Msg<'inviteAnswer'>).outcome, 'expired');
  await A.peer.next('inviteResult', m => (m as Msg<'inviteResult'>).outcome === 'expired');
  // 2. Friendship removed after the acceptance: the join re-check (fresh read) refuses it; the sender never sees "accepted".
  id = await invite('f1');
  B.peer.send({ type: 'inviteResponse', inviteId: id, accept: true });
  assert.equal((await B.peer.next('inviteAnswer') as Msg<'inviteAnswer'>).outcome, 'join');
  w.g.unfriend(w.a, w.b);
  const late = await w.app.connect(w.b);
  late.send({ type: 'joinInvite', nickname: 'B', inviteId: id });
  assert.equal((await late.next('error') as Msg<'error'>).message, '친구인 사용자만 초대로 입장할 수 있어요.');
  await A.peer.next('inviteResult', m => (m as Msg<'inviteResult'>).inviteId === id && (m as Msg<'inviteResult'>).outcome === 'cancelled');
  assert.equal(await silent(A.peer, 'inviteResult', m => (m as Msg<'inviteResult'>).outcome === 'accepted'), false);
  late.socket.close();
  w.g.befriend(w.a, w.b);
  await sleep(3100);
  B.peer.send({ type: 'presence' }); await B.peer.next('friendPresence', m => w.a.account in (m as Msg<'friendPresence'>).statuses);
  A.peer.send({ type: 'presence' }); await A.peer.next('friendPresence', m => w.b.account in (m as Msg<'friendPresence'>).statuses);
  B.peer.queue.length = 0; // the cancelled card's inviteClosed from step 2
  // 3. The sender leaves the room: the card is withdrawn, acceptance is refused.
  id = await invite('l1');
  R.peer.send({ type: 'leave' });
  assert.equal((await B.peer.next('inviteClosed') as Msg<'inviteClosed'>).reason, 'cancelled');
  B.peer.send({ type: 'inviteResponse', inviteId: id, accept: true });
  assert.equal((await B.peer.next('inviteAnswer') as Msg<'inviteAnswer'>).outcome, 'unavailable');
  // 4. The recipient enters another room before answering: withdrawn, and it is never moved.
  const R2 = await w.room(w.a, 'A');
  id = await invite('b1');
  const own = await w.room(w.b, 'B');
  assert.equal((await B.peer.next('inviteClosed') as Msg<'inviteClosed'>).reason, 'cancelled');
  B.peer.send({ type: 'inviteResponse', inviteId: id, accept: true });
  assert.equal((await B.peer.next('inviteAnswer') as Msg<'inviteAnswer'>).outcome, 'unavailable');
  assert.equal(own.peer.closeCode, undefined, 'B stays in its own room');
  // 5. The room closes (last member leaves): withdrawn.
  own.peer.send({ type: 'leave' }); await w.status(A.peer, w.b, 'online');
  id = await invite('c1');
  R2.peer.send({ type: 'leave' });
  assert.equal((await B.peer.next('inviteClosed') as Msg<'inviteClosed'>).reason, 'cancelled');
  assert.equal(w.app.lobby.stats().friends?.invites, 0, 'nothing kept');
});

test('requests on the wrong connection and servers without a friend source are refused as unknown', async t => {
  const w = await world(t);
  const R = await w.room(w.a, 'A');
  R.peer.send({ type: 'presence' });
  assert.equal((await R.peer.next('error') as Msg<'error'>).code, 'INVALID_REQUEST');
  const A = await w.online(w.a);
  A.peer.send({ type: 'join', code: R.code, nickname: 'x' });
  assert.equal((await A.peer.next('error') as Msg<'error'>).code, 'INVALID_REQUEST');
  A.peer.send({ type: 'ping', id: 7 });
  assert.equal((await A.peer.next('pong') as Msg<'pong'>).id, 7, 'the presence connection keeps its own heartbeat');
  const C = await w.app.connect(w.c);
  C.send({ type: 'gameInvite', friendId: w.a.account, requestId: 'z' });
  assert.equal((await C.next('error') as Msg<'error'>).code, 'SESSION_EXPIRED');
});

test('a server without the friend source (or an older server) answers presence with INVALID_REQUEST; rooms work as before', async t => {
  const app = await setup(t);
  const a = app.fake.register(identity(1));
  const peer = await app.connect(a);
  peer.send({ type: 'presence' });
  assert.equal((await peer.next('error') as Msg<'error'>).code, 'INVALID_REQUEST');
  const room = await app.connect(a);
  room.send({ type: 'create', nickname: 'A', game: 'holdem' });
  await room.next('joined');
});

test('restart: invites and presence are memory only and come back empty', async t => {
  const first = await world(t);
  const A = await first.online(first.a), B = await first.online(first.b);
  await first.room(first.a, 'A');
  A.peer.send({ type: 'gameInvite', friendId: first.b.account, requestId: 'q' });
  await B.peer.next('gameInvite');
  first.app.lobby.close();
  await until(() => B.peer.closeCode !== undefined);
  const second = await world(t);
  const B2 = await second.online(second.b);
  assert.equal(await silent(B2.peer, 'gameInvite'), false);
  assert.equal(second.app.lobby.stats().friends?.invites, 0);
});

test('friend list outage: presence is refused (1013) and nothing is shown', async t => {
  const app = await setup(t, { friends: async () => { throw new Error('down'); } });
  const a = app.fake.register(identity(1));
  const peer = await app.connect(a);
  peer.send({ type: 'presence' });
  assert.equal((await peer.next('error') as Msg<'error'>).code, 'AUTH_UNAVAILABLE');
  assert.equal(await peer.closed(), 1013);
  assert.equal(app.lobby.stats().friends?.presence, 0);
});
