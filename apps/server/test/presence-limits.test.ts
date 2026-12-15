// 9-1 invite limits and memory, on createPresence with fake sockets (no network): per-sender / per-recipient / total
// open invites, new invites per minute, a full room at the invite join, every status send authorized by a fresh read
// (R1: the kept list is never the permission), and that nothing is left behind.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { WebSocket } from 'ws';
import type { ServerMessage } from '@boardgame/shared';
import { createPresence, INVITE_LIMITS, type MemberInfo } from '../src/presence.ts';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
function rig() {
  let clock = 1_000_000;
  const inbox = new Map<object, ServerMessage[]>();
  const rooms = new Map<string, MemberInfo>();
  const friendsOf = new Map<string, Set<string>>();
  let reads = 0;
  const presence = createPresence({
    now: () => clock,
    send: (socket, message) => { inbox.get(socket)!.push(message); },
    memberOf: account => rooms.get(account) ?? null,
    friends: async token => { reads++; return [...(friendsOf.get(token) ?? [])]; },
  });
  const befriend = (a: string, b: string) => {
    for (const [x, y] of [[a, b], [b, a]]) { const s = friendsOf.get(x) ?? new Set(); s.add(y); friendsOf.set(x, s); }
  };
  async function connect(account: string) {
    const socket = {} as WebSocket; inbox.set(socket, []);
    assert.equal(await presence.register(socket, account, 'login', () => account), true);
    return { socket, messages: inbox.get(socket)! };
  }
  return { presence, rooms, befriend, connect, advance: (ms: number) => { clock += ms; }, reads: () => reads };
}
const result = (messages: ServerMessage[], requestId: string) =>
  (messages.find(m => m.type === 'inviteResult' && m.requestId === requestId) as Extract<ServerMessage, { type: 'inviteResult' }>)?.outcome;

test('open invites per sender, per recipient and per minute are limited; expired ones free their slot', async () => {
  const r = rig();
  const sender = id(1);
  r.rooms.set(sender, { code: 'ROOMCODE', roomId: 'room-instance', connected: true, nickname: 'S', full: false });
  const s = await r.connect(sender);
  const targets = [];
  for (let n = 2; n <= 8; n++) { r.befriend(sender, id(n)); targets.push(await r.connect(id(n))); }
  for (let n = 0; n < INVITE_LIMITS.perSender; n++) await r.presence.invite(s.socket, id(n + 2), 'a' + n);
  assert.deepEqual([0, 1, 2, 3, 4].map(n => result(s.messages, 'a' + n)), Array(5).fill('sent'));
  await r.presence.invite(s.socket, id(7), 'a5');
  assert.equal(result(s.messages, 'a5'), 'limited', `at most ${INVITE_LIMITS.perSender} open invites per sender`);
  r.advance(60_000); // all expired (lazily): their slots are free again
  await r.presence.invite(s.socket, id(7), 'a6');
  assert.equal(result(s.messages, 'a6'), 'sent');
  assert.equal(r.presence.stats().invites, 1, 'expired invites were removed, not kept');
  // Per minute: 10 new invites, even when each is answered at once (so the open-invite limit never binds).
  r.advance(60_001);
  const many = await r.connect(id(20)); r.rooms.set(id(20), { code: 'OTHERROO', roomId: 'room-instance', connected: true, nickname: 'M', full: false });
  const friends = [];
  for (let n = 30; n < 42; n++) { r.befriend(id(20), id(n)); friends.push(await r.connect(id(n))); }
  for (let n = 0; n < 11; n++) {
    await r.presence.invite(many.socket, id(30 + n), 'm' + n);
    const card = friends[n].messages.find(m => m.type === 'gameInvite') as Extract<ServerMessage, { type: 'gameInvite' }> | undefined;
    if (card) await r.presence.respond(friends[n].socket, card.invite.id, false);
  }
  assert.deepEqual(Array.from({ length: 11 }, (_, n) => result(many.messages, 'm' + n)), [...Array(10).fill('sent'), 'limited']);
  r.advance(60_000);
  await r.presence.invite(many.socket, id(41), 'm11');
  assert.equal(result(many.messages, 'm11'), 'sent', 'a new minute');
});

test('a recipient holds at most 3 open invites; a duplicate never counts', async () => {
  const r = rig();
  const target = id(9); await r.connect(target);
  const senders = [];
  for (let n = 1; n <= 4; n++) {
    r.befriend(id(n), target); r.rooms.set(id(n), { code: 'ROOM000' + n, roomId: 'room-instance', connected: true, nickname: 'S' + n, full: false });
    senders.push(await r.connect(id(n)));
  }
  for (let n = 0; n < 4; n++) await r.presence.invite(senders[n].socket, target, 'x');
  assert.deepEqual(senders.map(s => result(s.messages, 'x')), ['sent', 'sent', 'sent', 'limited']);
  await r.presence.invite(senders[0].socket, target, 'dup');
  assert.equal(result(senders[0].messages, 'dup'), 'duplicate');
});

test('a room that is full at the invite join is refused with `full`; the sender is told it was cancelled, never accepted', async () => {
  const r = rig();
  const [a, b] = [id(1), id(2)];
  r.befriend(a, b); r.rooms.set(a, { code: 'ROOMCODE', roomId: 'room-instance', connected: true, nickname: 'A', full: false });
  const A = await r.connect(a), B = await r.connect(b);
  await r.presence.invite(A.socket, b, 'f');
  const card = B.messages.find(m => m.type === 'gameInvite') as Extract<ServerMessage, { type: 'gameInvite' }>;
  await r.presence.respond(B.socket, card.invite.id, true);
  assert.equal((B.messages.find(m => m.type === 'inviteAnswer') as Extract<ServerMessage, { type: 'inviteAnswer' }>).outcome, 'join');
  r.rooms.set(a, { code: 'ROOMCODE', roomId: 'room-instance', connected: true, nickname: 'A', full: true });
  const claim = await r.presence.prepareJoin(b, card.invite.id, b);
  assert.deepEqual(r.presence.commitJoin(b, card.invite.id, claim), { refused: 'full' });
  assert.ok(A.messages.some(m => m.type === 'inviteResult' && m.outcome === 'cancelled'));
  assert.ok(!A.messages.some(m => m.type === 'inviteResult' && m.outcome === 'accepted'));
});

test('R1: every status change sent is authorized by a read made for it, whatever the age of the kept list', async () => {
  const r = rig();
  const [a, b] = [id(1), id(2)];
  r.befriend(a, b);
  const A = await r.connect(a);
  const before = r.reads();
  const B = await r.connect(b); // B online: B's own read authorizes the change A sees (one read, not one per viewer)
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(r.reads(), before + 1);
  assert.ok(A.messages.some(m => m.type === 'friendPresence' && m.statuses[b] === 'online'));
  r.rooms.set(b, { code: 'ROOMCODE', roomId: 'room-instance', connected: true, nickname: 'B', full: false });
  r.presence.touch([b]);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(r.reads(), before + 2, 'the next change is read again (no reuse within any age)');
  r.presence.touch([b]); // nothing changed: nothing to send, nothing read
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(r.reads(), before + 2);
  void B;
});

test('nothing is left after everyone leaves', async () => {
  const r = rig();
  const [a, b] = [id(1), id(2)];
  r.befriend(a, b); r.rooms.set(a, { code: 'ROOMCODE', roomId: 'room-instance', connected: true, nickname: 'A', full: false });
  const A = await r.connect(a), B = await r.connect(b);
  await r.presence.invite(A.socket, b, 'q');
  r.presence.unregister(B.socket); // the recipient goes offline: its invite is withdrawn
  assert.equal(r.presence.stats().invites, 0);
  r.presence.unregister(A.socket);
  await new Promise(resolve => setImmediate(resolve)); // a viewer's read started by B leaving finishes (and is dropped)
  const left = r.presence.stats();
  assert.deepEqual([left.presence, left.logins, left.invites, left.tracked, left.windows, left.revocations, left.readsInFlight], [0, 0, 0, 0, 1, 0, 0]);
  r.advance(60_000);
  const C = await r.connect(id(3));
  r.rooms.set(id(3), { code: 'ROOMCOD2', roomId: 'room-instance', connected: true, nickname: 'C', full: false });
  await r.presence.invite(C.socket, id(4), 'w'); // not a friend: refused, and the old minute window is pruned
  assert.equal(r.presence.stats().windows, 1);
});

test('R1 C91-03: the server-wide cap of 500 holds when two invites finish their reads together', async () => {
  const rooms = new Map<string, MemberInfo>();
  const gates: Array<() => void> = [];
  let holdNext = 0;
  const everyone = Array.from({ length: 800 }, (_, n) => id(1000 + n));
  const messages = new Map<object, ServerMessage[]>();
  const presence = createPresence({
    send: (socket, message) => { messages.get(socket)?.push(message); }, memberOf: account => rooms.get(account) ?? null,
    friends: async () => { if (holdNext > 0) { holdNext--; await new Promise<void>(r => gates.push(r)); } return everyone; },
  });
  const sockets = new Map<string, WebSocket>();
  for (const account of everyone.slice(0, 720)) {
    const socket = {} as WebSocket; sockets.set(account, socket); messages.set(socket, []);
    await presence.register(socket, account, 'login', () => account);
  }
  // 99 senders × 5 + 1 × 4 = 499 open invites, each to a distinct online recipient.
  let target = 200;
  for (let s = 0; s < 100; s++) {
    const sender = id(1000 + s);
    rooms.set(sender, { code: 'ROOM' + String(s).padStart(4, '0'), roomId: 'r' + s, connected: true, nickname: 'S', full: false });
    for (let k = 0; k < (s === 99 ? 4 : 5); k++) await presence.invite(sockets.get(sender)!, id(1000 + target++), 'x' + k);
  }
  assert.equal(presence.stats().invites, 499);
  // Two more senders race for the last slot; both reads are held, then released in reverse order.
  const [r1, r2] = [id(1700), id(1701)];
  rooms.set(r1, { code: 'ROOMR001', roomId: 'q1', connected: true, nickname: 'R', full: false });
  rooms.set(r2, { code: 'ROOMR002', roomId: 'q2', connected: true, nickname: 'R', full: false });
  holdNext = 2;
  const a = presence.invite(sockets.get(r1)!, id(1710), 'race');
  const b = presence.invite(sockets.get(r2)!, id(1711), 'race');
  await new Promise(resolve => setImmediate(resolve));
  gates.splice(0).reverse().forEach(release => release());
  await Promise.all([a, b]);
  assert.equal(presence.stats().invites, INVITE_LIMITS.total);
  const outcomes = [r1, r2].map(r => result(messages.get(sockets.get(r)!)!, 'race')).sort();
  assert.deepEqual(outcomes, ['limited', 'sent']);
});

test('R1 C91-03: per minute (10) holds when 4 requests are in flight together after 8 sends', async () => {
  const r = rig();
  const sender = id(1);
  r.rooms.set(sender, { code: 'ROOMCODE', roomId: 'room-instance', connected: true, nickname: 'S', full: false });
  const s = await r.connect(sender);
  const friends = [];
  for (let n = 2; n < 14; n++) { r.befriend(sender, id(n)); friends.push(await r.connect(id(n))); }
  for (let n = 0; n < 8; n++) {
    await r.presence.invite(s.socket, id(n + 2), 'm' + n);
    const card = friends[n].messages.find(m => m.type === 'gameInvite') as Extract<ServerMessage, { type: 'gameInvite' }>;
    await r.presence.respond(friends[n].socket, card.invite.id, false); // answered: never an open-invite limit
  }
  await Promise.all([8, 9, 10, 11].map(n => r.presence.invite(s.socket, id(n + 2), 'c' + n)));
  assert.deepEqual([8, 9, 10, 11].map(n => result(s.messages, 'c' + n)).sort(), ['limited', 'limited', 'sent', 'sent']);
});

test('R1 C91-02: expiry boundary on the server clock — 1 ms before expiry the join is admitted, at expiry it is refused', async () => {
  for (const [offset, expected] of [[-1, 'invite'], [0, 'expired']] as const) {
    const r = rig();
    const [a, b] = [id(1), id(2)];
    r.befriend(a, b); r.rooms.set(a, { code: 'ROOMCODE', roomId: 'room-instance', connected: true, nickname: 'A', full: false });
    const A = await r.connect(a), B = await r.connect(b);
    await r.presence.invite(A.socket, b, 'e');
    const card = B.messages.find(m => m.type === 'gameInvite') as Extract<ServerMessage, { type: 'gameInvite' }>;
    await r.presence.respond(B.socket, card.invite.id, true);
    const claim = await r.presence.prepareJoin(b, card.invite.id, b);
    r.advance(card.invite.expiresAt - card.invite.serverNow + offset);
    const result = r.presence.commitJoin(b, card.invite.id, claim);
    assert.ok(expected === 'invite' ? 'invite' in result : 'refused' in result && result.refused === 'expired', `offset ${offset}`);
  }
});

test('friendDirectory: the user\'s own token, accepted rows only; any failure or malformed answer throws (fail closed)', async t => {
  const { friendDirectory } = await import('../src/friendDirectory.ts');
  assert.throws(() => friendDirectory('https://evil.example.com', 'sb_publishable_x'));
  const list = friendDirectory('https://test.supabase.co', 'sb_publishable_test');
  let answer: Response = new Response('[]');
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.match(url, /\/rest\/v1\/rpc\/list_friends$/);
    assert.equal((init.headers as Record<string, string>).Authorization, 'Bearer user-token');
    return answer;
  });
  answer = new Response(JSON.stringify([{ other_id: id(2).toUpperCase(), status: 'accepted' }, { other_id: id(3), status: 'pending' }, { other_id: 'x', status: 'accepted' }]));
  assert.deepEqual(await list('user-token'), [id(2)]);
  for (const bad of [new Response('{}'), new Response('[1]'), new Response('nope'), new Response('[]', { status: 401 }), new Response('[]', { status: 500 })]) {
    answer = bad;
    await assert.rejects(list('user-token'));
  }
});
