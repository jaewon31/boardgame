// 7-3-1 R71-02 reproduction (investigation only; no product code is changed or bypassed).
//
// Real server lobby (`attachLobby`), real authorizer (`accountAuthorizer`), real WebSockets, memory state store.
// Only the external Supabase HTTP boundary (`globalThis.fetch`) is replaced by a fault injector, the same
// boundary `apps/server/test/multiplayer.test.ts` mocks. Tokens are fake JWT-shaped strings for fake accounts.
//
// Each test asserts the CURRENT behaviour (characterisation) so the script is deterministic, and records
// whether that behaviour conflicts with the approved seat policy (3-minute seat hold, 2 s turn grace,
// same-account restore). Observations go to ../results/repro-results.json (no tokens, no account ids).
//
// Run from the repository root:
//   node --test docs/verification/7-3-1/scripts/auth-failure-repro.test.ts
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { after, test, type TestContext } from 'node:test';
// The server workspace's ws (v8), same as the lobby uses; the root node_modules/ws is an unrelated v7.
import { WebSocket } from '../../../../apps/server/node_modules/ws/wrapper.mjs';
import type { LobbyRoom, ServerMessage } from '@boardgame/shared';
import { accountAuthorizer } from '../../../../apps/server/src/accountSession.ts';
import { createAppServer } from '../../../../apps/server/src/http.ts';
import { attachLobby } from '../../../../apps/server/src/lobby.ts';
import { RoomClient, type RoomState } from '../../../../apps/mobile/src/services/RoomClient.ts';

// ---------------------------------------------------------------- fault-injected Supabase boundary
type Fault = 'ok' | 'null' | 'timeout' | 'network' | 'html200' | 'object200' | number; // number = HTTP status
const uuid = (n: number, prefix = '0') => `${prefix.repeat(8)}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const jwt = (account: string, session: string) =>
  'test.' + Buffer.from(JSON.stringify({ sub: account, session_id: session })).toString('base64url') + '.test-signature';
interface Identity { token: string; account: string; session: string }
let identitySeq = 0;
function identity(accountNo: number, sessionNo = ++identitySeq): Identity {
  const account = uuid(accountNo), session = uuid(sessionNo, '1');
  return { token: jwt(account, session), account, session };
}

class SupabaseFake {
  accounts = new Map<string, string>();       // token -> account id (valid sessions)
  queued = new Map<string, Fault[]>();        // token -> next faults (one per RPC call)
  sticky = new Map<string, Fault>();          // token -> fault for every call until cleared
  calls = 0; callsByToken = new Map<string, number>();
  register(id: Identity) { this.accounts.set(id.token, id.account); return id; }
  next(token: string, ...faults: Fault[]) { this.queued.set(token, [...(this.queued.get(token) ?? []), ...faults]); }
  async fetch(_url: unknown, init: RequestInit): Promise<Response> {
    this.calls++;
    const token = (init.headers as Record<string, string>).Authorization.slice(7);
    this.callsByToken.set(token, (this.callsByToken.get(token) ?? 0) + 1);
    const q = this.queued.get(token);
    const fault: Fault = q?.length ? q.shift()! : this.sticky.get(token) ?? (this.accounts.has(token) ? 'ok' : 'null');
    await new Promise(r => setTimeout(r, 1));
    switch (fault) {
      case 'ok': return new Response(JSON.stringify(this.accounts.get(token)));
      case 'null': return new Response('null');                                 // RPC: no current session
      // AbortSignal.timeout(4000) rejects fetch with a TimeoutError DOMException; raised at once here.
      case 'timeout': throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
      case 'network': throw new TypeError('fetch failed');                     // DNS / TLS / refused / reset (undici)
      case 'html200': return new Response('<html>proxy</html>', { status: 200 });
      case 'object200': return new Response(JSON.stringify({ id: this.accounts.get(token) }));
      default: return new Response(JSON.stringify({ code: 'PGRST303', message: 'JWT expired' }), { status: fault });
    }
  }
}

// ---------------------------------------------------------------- WebSocket peers
class Peer {
  socket: WebSocket; queue: ServerMessage[] = []; lastRoom: LobbyRoom | undefined; closeCode: number | undefined;
  private waiting: (() => void) | undefined;
  token: string;
  constructor(url: string, token: string) {
    this.token = token;
    this.socket = new WebSocket(url);
    this.socket.on('message', data => {
      const m = JSON.parse(data.toString()) as ServerMessage;
      if (m.type === 'room' || m.type === 'joined') this.lastRoom = m.room;
      this.queue.push(m); this.waiting?.();
    });
    this.socket.on('close', code => { this.closeCode = code; this.waiting?.(); });
  }
  send(value: Record<string, unknown>) { this.socket.send(JSON.stringify({ ...value, accessToken: this.token })); }
  next(type: ServerMessage['type'], pred: (m: ServerMessage) => boolean = () => true, ms = 2000): Promise<ServerMessage> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.waiting = undefined; reject(new Error('timeout waiting for ' + type)); }, ms);
      const check = () => {
        const i = this.queue.findIndex(m => m.type === type && pred(m));
        if (i !== -1) { clearTimeout(timer); this.waiting = undefined; resolve(this.queue.splice(i, 1)[0]); }
      };
      this.waiting = check; check();
    });
  }
  /** Wait for an error message or socket close, whichever comes first (or `ms`). */
  async outcome(ms = 600) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const err = this.queue.find(m => m.type === 'error') as Extract<ServerMessage, { type: 'error' }> | undefined;
      if (err && (this.closeCode !== undefined || Date.now() > end - ms / 2)) break;
      if (this.closeCode !== undefined) break;
      await sleep(10);
    }
    const err = this.queue.find(m => m.type === 'error') as Extract<ServerMessage, { type: 'error' }> | undefined;
    const pong = this.queue.some(m => m.type === 'pong');
    return { errorCode: err?.code ?? null, recoverable: err?.recoverable ?? null, closeCode: this.closeCode ?? null, pong };
  }
}
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function setup(t: TestContext, lobbyOptions: Parameters<typeof attachLobby>[1] = {}) {
  const fake = new SupabaseFake();
  t.mock.method(globalThis, 'fetch', (url: unknown, init: RequestInit) => fake.fetch(url, init));
  const server = createAppServer();
  const lobby = attachLobby(server, {
    authorize: accountAuthorizer('https://test.supabase.co', 'sb_publishable_test'),
    runoutMs: 5, riverSqueezeMs: 10, nextHandMs: 60_000, turnMs: 10_000, seatRetentionMs: 10_000,
    offlineGraceMs: 200, diagnostic: () => {}, seatEvents: () => {}, ...lobbyOptions,
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}/lobby`;
  const peers: Peer[] = [];
  t.after(async () => { for (const p of peers) p.socket.terminate(); lobby.close(); await new Promise<void>(r => server.close(() => r())); });
  const connect = async (id: Identity) => { const p = new Peer(url, id.token); peers.push(p); await once(p.socket, 'open'); return p; };
  return { fake, lobby, url, connect };
}
type App = Awaited<ReturnType<typeof setup>>;

/** Host A seat 0, B seat 1, C seat 2; hand started. Returns the peers and the non-actor guest. */
async function table(app: App) {
  const ids = { a: app.fake.register(identity(1)), b: app.fake.register(identity(2)), c: app.fake.register(identity(3)) };
  const host = await app.connect(ids.a);
  host.send({ type: 'create', nickname: 'A', game: 'holdem' });
  const created = await host.next('joined') as Extract<ServerMessage, { type: 'joined' }>;
  host.send({ type: 'requestSeat', seat: 0 });
  await waitRoom(host, r => seat(r, created.playerId) === 0);
  const guests: Record<'b' | 'c', { peer: Peer; id: string; ident: Identity }> = {} as never;
  for (const [key, nick, s] of [['b', 'B', 1], ['c', 'C', 2]] as const) {
    const peer = await app.connect(ids[key]);
    peer.send({ type: 'join', code: created.room.code, nickname: nick });
    const joined = await peer.next('joined') as Extract<ServerMessage, { type: 'joined' }>;
    peer.send({ type: 'requestSeat', seat: s });
    const pending = await waitRoom(host, r => r.seatRequests?.some(q => q.playerId === joined.playerId) ?? false);
    host.send({ type: 'resolveSeatRequest', requestId: pending.seatRequests!.find(q => q.playerId === joined.playerId)!.id, approve: true });
    await waitRoom(peer, r => seat(r, joined.playerId) === s);
    guests[key] = { peer, id: joined.playerId, ident: ids[key] };
  }
  host.send({ type: 'startHand', previousHandId: null });
  const room = await waitRoom(host, r => !!r.holdem && r.holdem.street !== 'complete');
  for (const p of [host, guests.b.peer, guests.c.peer]) p.queue.length = 0;
  const hand = room.holdem!;
  const actor = [{ peer: host, id: created.playerId, ident: ids.a }, guests.b, guests.c].find(g => g.id === hand.actorId)!;
  const bystander = [guests.b, guests.c].find(g => g.id !== hand.actorId)!;
  return { host, hostId: created.playerId, code: created.room.code, guests, hand, actor, bystander, ids };
}
const seat = (r: LobbyRoom, id: string) => r.players.find(p => p.id === id)?.seat;
async function waitRoom(peer: Peer, pred: (r: LobbyRoom) => boolean, ms = 2000) {
  return (await peer.next('room', m => (m.type === 'room' || m.type === 'joined') && pred(m.room), ms) as Extract<ServerMessage, { type: 'room' }>).room;
}
/** What the other players now see about `playerId` (host's latest snapshot after a fresh ping). */
async function view(host: Peer, playerId: string) {
  host.send({ type: 'ping', id: Math.floor(Math.random() * 1e6) });
  await host.next('pong');
  await sleep(30);
  const r = host.lastRoom!;
  const member = r.players.find(p => p.id === playerId);
  const inHand = r.holdem?.players.find(p => p.id === playerId);
  return {
    member: !!member, seat: member?.seat ?? null, connected: member?.connected ?? null,
    seatHeld: member?.seatHeldUntil != null, stack: member?.stack ?? null,
    folded: inHand?.folded ?? null, handStreet: r.holdem?.street ?? null, handId: r.holdem?.id ?? null,
    lastEvent: r.holdem?.lastEvent ?? null, players: r.players.length,
  };
}

// ---------------------------------------------------------------- results
const results: Array<Record<string, unknown>> = [];
after(() => {
  const dir = new URL('../results/', import.meta.url);
  mkdirSync(dir, { recursive: true });
  writeFileSync(new URL('repro-results.json', dir), JSON.stringify({ generatedBy: 'auth-failure-repro.test.ts', note: 'no tokens, account ids or payloads', results }, null, 2) + '\n');
});
function record(id: string, condition: string, observed: Record<string, unknown>, policy: { conflict: boolean; note: string }) {
  results.push({ id, condition, ...observed, policyConflict: policy.conflict, policyNote: policy.note });
}

/** One faulted request from `who`; returns the outcome plus before/after views. */
async function faulted(app: App, t: Awaited<ReturnType<typeof table>>, who: { peer: Peer; id: string; ident: Identity },
  fault: Fault, request: Record<string, unknown>) {
  // Observe from a peer that is not the faulted one (the faulted socket may be closed).
  const observer = [t.host, t.guests.b.peer, t.guests.c.peer].find(p => p !== who.peer)!;
  const before = await view(observer, who.id);
  app.fake.next(who.ident.token, fault);
  who.peer.send(request);
  const out = await who.peer.outcome();
  const afterView = await view(observer, who.id);
  return { request: request.type, fault: String(fault), ...out, before, after: afterView };
}

// ================================================================ transient faults (thrown -> AUTH_UNAVAILABLE)
for (const [id, fault, label] of [
  ['S01', 'timeout', 'A. RPC timeout once (heartbeat ping, not own turn)'],
  ['S02', 503, 'B. Supabase 503 once (heartbeat ping, not own turn)'],
  ['S03', 'network', 'DNS/TLS/refused/reset (fetch TypeError) once'],
  ['S04', 429, 'HTTP 429 once'],
  ['S05', 502, 'HTTP 502 once'],
  ['S06', 'html200', 'malformed body: 200 with non-JSON (proxy page)'],
  ['S07', 404, 'HTTP 404 (RPC missing) once'],
] as const) {
  test(`${id} ${label}: request rejected, membership/seat/hand untouched`, async tc => {
    const app = await setup(tc), t = await table(app);
    const r = await faulted(app, t, t.bystander, fault, { type: 'ping', id: 1 });
    assert.equal(r.errorCode, 'AUTH_UNAVAILABLE');
    assert.equal(r.recoverable, true);
    assert.equal(r.closeCode, null, 'socket kept');
    assert.equal(r.after.member, true); assert.equal(r.after.seat, r.before.seat); assert.equal(r.after.folded, false);
    assert.equal(r.after.stack, r.before.stack);
    record(id, label, r, { conflict: false, note: 'Transient: request refused, connection, seat, chips and hand kept. (Real timeout blocks this socket queue up to 4 s.)' });
  });
}

test('S08 C. three consecutive 503s then recovery: own-turn action rejected each time, then applied once', async tc => {
  const app = await setup(tc), t = await table(app);
  const { actor } = t;
  const before = await view(t.host, actor.id);
  app.fake.next(actor.ident.token, 503, 503, 503);
  const outcomes = [];
  for (let i = 0; i < 3; i++) {
    actor.peer.queue.length = 0;
    actor.peer.send({ type: 'act', handId: t.hand.id, revision: t.hand.revision, action: 'call' });
    outcomes.push(await actor.peer.outcome(300));
  }
  const mid = await view(t.host, actor.id);
  assert.ok(outcomes.every(o => o.errorCode === 'AUTH_UNAVAILABLE' && o.closeCode === null));
  assert.equal(mid.folded, false); assert.equal(mid.stack, before.stack);
  actor.peer.queue.length = 0;
  actor.peer.send({ type: 'act', handId: t.hand.id, revision: t.hand.revision, action: 'call' });
  const applied = await waitRoom(t.host, r => (r.holdem?.revision ?? 0) > t.hand.revision);
  // A replay of the same (now stale) revision is refused by the game, not applied twice.
  actor.peer.send({ type: 'act', handId: t.hand.id, revision: t.hand.revision, action: 'call' });
  await sleep(150);
  const final = await view(t.host, actor.id);
  record('S08', 'C. 3 consecutive 503 on own-turn act, then OK', { outcomes, before, mid, appliedRevision: applied.holdem!.revision, final,
    staleReplayRejected: final.handId === t.hand.id && (t.host.lastRoom?.holdem?.revision === applied.holdem!.revision) },
    { conflict: false, note: 'Not applied while unauthenticated; user retry applied once; stale revision replay not applied again.' });
});

// ================================================================ null results (-> AUTH_REQUIRED + remove() + 4003)
for (const [id, fault, label, conflict, note] of [
  ['S09', 401, 'G/D. access token expired (401) on heartbeat ping, NOT own turn', true,
    'Expired token = membership removed at once: folded out of turn, seat released, no 3-min hold, no 2 s grace.'],
  ['S10', 403, '403 on heartbeat ping', true, 'Same as 401: immediate remove. 403 may come from a gateway/WAF, not only revocation.'],
  ['S11', 408, '408 Request Timeout on ping (transient by meaning)', true, 'Transient status classified as invalid -> immediate remove.'],
  ['S12', 400, '400 on ping', true, 'Immediate remove.'],
  ['S13', 'null', 'H. RPC 200 null (session revoked / replaced / signed out)', false,
    'Real invalidation path: removed at once (fold, seat release, chips to ledger). Whether a revoked user should get the hold is a policy decision.'],
  ['S14', 'object200', 'parseable but wrong RPC shape (200 object)', true, 'Malformed response treated as invalid -> immediate remove.'],
] as const) {
  test(`${id} ${label}`, async tc => {
    const app = await setup(tc), t = await table(app);
    const r = await faulted(app, t, t.bystander, fault, { type: 'ping', id: 1 });
    assert.equal(r.errorCode, 'AUTH_REQUIRED');
    assert.equal(r.recoverable, false);
    assert.equal(r.closeCode, 4003);
    assert.equal(r.after.member, false, 'membership removed');
    assert.equal(r.after.players, 2);
    assert.equal(r.after.handId, t.hand.id, 'same hand continues for the others');
    record(id, label, r, { conflict, note });
  });
}

test('S15 E. own-turn act with 401: the action is NOT applied, but the player is folded by departure at once', async tc => {
  const app = await setup(tc), t = await table(app);
  const r = await faulted(app, t, t.actor, 401, { type: 'act', handId: t.hand.id, revision: t.hand.revision, action: 'call' });
  assert.equal(r.closeCode, 4003);
  assert.equal(r.after.member, false);
  record('S15', 'E. own-turn act, access token expired (401)', r,
    { conflict: true, note: 'The call was not applied (correct), but departure folds immediately: 2 s grace and 3-min hold bypassed; call amount not lost but hand equity lost.' });
});

test('S16 E2. own-turn act with 503: refused, turn stays with the player, timer keeps running', async tc => {
  const app = await setup(tc), t = await table(app);
  const r = await faulted(app, t, t.actor, 503, { type: 'act', handId: t.hand.id, revision: t.hand.revision, action: 'call' });
  assert.equal(r.errorCode, 'AUTH_UNAVAILABLE'); assert.equal(r.closeCode, null);
  assert.equal(r.after.folded, false); assert.equal(t.host.lastRoom!.holdem!.actorId, t.actor.id);
  record('S16', 'E2. own-turn act during 503', { ...r, actorStill: true },
    { conflict: false, note: 'Refused, not applied; turn timer unchanged (auto-act at turn timeout if outage continues).' });
});

test('S17 G. after a 401 removal, a refreshed valid token for the same session cannot get the seat back', async tc => {
  const app = await setup(tc), t = await table(app);
  const target = t.bystander;
  const before = await view(t.host, target.id);
  const r = await faulted(app, t, target, 401, { type: 'ping', id: 1 });
  // Client refreshes the access token (same Supabase session id, new JWT) and reconnects.
  const refreshed: Identity = { ...target.ident, token: jwt(target.ident.account, target.ident.session) + 'r' };
  app.fake.register(refreshed);
  const again = await app.connect(refreshed);
  again.send({ type: 'currentRoom', previousCode: t.code });
  const cur = await again.next('noRoom').catch(() => null);
  again.send({ type: 'join', code: t.code, nickname: 'B2' });
  const joined = await again.next('joined') as Extract<ServerMessage, { type: 'joined' }>;
  const me = joined.room.players.find(p => p.id === joined.playerId)!;
  record('S17', 'G. token expired -> removed; refreshed token returns', {
    first: { errorCode: r.errorCode, closeCode: r.closeCode }, before,
    currentRoom: cur ? (cur as { reason?: string }).reason ?? 'noRoom' : 'other',
    rejoin: { samePlayerId: joined.playerId === target.id, seat: me.seat, stack: me.stack, keptBalanceRestored: me.stack === r.after.stack || me.stack === before.stack },
  }, { conflict: true, note: 'Within 3 min the same account/session should get seat+chips back; it only gets the kept balance, unseated (needs approval).' });
  assert.equal(me.seat, null);
});

test('S18 J. same account, another device: old device pings before the new device connects -> seat lost', async tc => {
  const app = await setup(tc), t = await table(app);
  const target = t.bystander;
  const before = await view(t.host, target.id);
  // Signing in on the phone makes Supabase return null for the old session (single-session RPC).
  const phone = app.fake.register(identity(target.ident.account === t.ids.b.account ? 2 : 3));
  app.fake.accounts.delete(target.ident.token);
  target.peer.send({ type: 'ping', id: 7 });                    // ordinary heartbeat from the old device
  const oldOutcome = await target.peer.outcome();
  const p = await app.connect(phone);
  p.send({ type: 'currentRoom', previousCode: t.code });
  const first = await Promise.race([p.next('joined').then(m => ({ kind: 'joined', m })), p.next('noRoom').then(m => ({ kind: 'noRoom', m }))]);
  let seatAfter: number | null = null, stackAfter: number | null = null, samePlayer = false;
  if (first.kind === 'noRoom') {
    p.send({ type: 'join', code: t.code, nickname: 'phone' });
    const j = await p.next('joined') as Extract<ServerMessage, { type: 'joined' }>;
    const me = j.room.players.find(x => x.id === j.playerId)!; seatAfter = me.seat; stackAfter = me.stack; samePlayer = j.playerId === target.id;
  }
  record('S18', 'J. other device sign-in, old device heartbeat first', {
    oldDevice: oldOutcome, before, currentRoom: first.kind, rejoin: { samePlayerId: samePlayer, seat: seatAfter, stack: stackAfter },
  }, { conflict: true, note: 'Policy: same account on another device within 3 min restores seat+chips without approval. Race lost when the old device sends anything first.' });
  assert.equal(oldOutcome.closeCode, 4003);
  assert.equal(first.kind, 'noRoom');
});

test('S18b J control: new device connects first -> takeover keeps seat and chips (existing policy path)', async tc => {
  const app = await setup(tc), t = await table(app);
  const target = t.bystander;
  const before = await view(t.host, target.id);
  const phone = app.fake.register(identity(target.ident.account === t.ids.b.account ? 2 : 3));
  app.fake.accounts.delete(target.ident.token);
  const p = await app.connect(phone);
  p.send({ type: 'currentRoom', previousCode: t.code });
  const j = await p.next('joined') as Extract<ServerMessage, { type: 'joined' }>;
  const me = j.room.players.find(x => x.id === j.playerId)!;
  await sleep(50);
  record('S18b', 'J control: new device first', { before, oldClose: target.peer.closeCode ?? null, samePlayerId: j.playerId === target.id, seat: me.seat, stack: me.stack,
    folded: j.room.holdem?.players.find(x => x.id === j.playerId)?.folded ?? null }, { conflict: false, note: 'Takeover: same player id, seat and stack, old socket 4003.' });
  assert.equal(j.playerId, target.id); assert.equal(me.seat, before.seat);
});

test('S19 missing token on a member request (fail-closed): removed like an invalid token', async tc => {
  const app = await setup(tc), t = await table(app);
  const target = t.bystander, saved = target.peer.token;
  target.peer.token = '';
  const r = await faulted(app, t, target, 'ok', { type: 'ping', id: 1 });
  target.peer.token = saved;
  assert.equal(r.closeCode, 4003); assert.equal(r.after.member, false);
  record('S19', 'missing token on member request', r, { conflict: false, note: 'Rejected (correct). Also removes membership; only a broken/old client would send this.' });
});

test('S20 entry (no membership) during 503: closed 1013, nothing created', async tc => {
  const app = await setup(tc);
  const id = app.fake.register(identity(9));
  const p = await app.connect(id);
  app.fake.next(id.token, 503);
  p.send({ type: 'create', nickname: 'X', game: 'holdem' });
  const out = await p.outcome();
  assert.equal(out.errorCode, 'AUTH_UNAVAILABLE'); assert.equal(out.closeCode, 1013);
  record('S20', 'entry during 503', out, { conflict: false, note: 'Entry refused, connection closed 1013; client retries.' });
});

test('S21 host token expired (401) on ping: host removed, host role moves or room keeps going', async tc => {
  const app = await setup(tc), t = await table(app);
  const r = await faulted(app, t, { peer: t.host, id: t.hostId, ident: t.ids.a }, 401, { type: 'ping', id: 1 });
  await sleep(50);
  const seen = t.guests.b.peer.lastRoom ?? t.guests.c.peer.lastRoom!;
  record('S21', 'host 401 on ping', { errorCode: r.errorCode, closeCode: r.closeCode, hostStillMember: seen.players.some(p => p.id === t.hostId),
    newHostIsOther: seen.hostId !== t.hostId, players: seen.players.length },
    { conflict: true, note: 'Host is removed immediately (not held); host-approval impact belongs to 7-3-5.' });
  assert.equal(r.closeCode, 4003);
});

// ================================================================ RoomClient end-to-end (real client logic)
async function client(app: App, ident: Identity, timing = { heartbeatMs: 60, heartbeatTimeoutMs: 400, retryMs: 50 }) {
  let state: RoomState | undefined; const history: RoomState['status'][] = [];
  const c = new RoomClient(app.url, s => { state = s; if (history.at(-1) !== s.status) history.push(s.status); }, timing, undefined, () => {});
  c.accessToken = async () => ident.token;
  return { c, history, get state() { return state; } };
}
async function until(pred: () => boolean, ms = 4000) {
  const end = Date.now() + ms;
  while (!pred()) { if (Date.now() > end) throw new Error('condition timeout'); await sleep(10); }
}

test('S22 B (client). persistent 503 longer than the client pong timeout: client reconnects, server holds the seat, recovery restores it', async tc => {
  const app = await setup(tc, { autoSeat: true, seatHoldMs: 180_000, seatRetentionMs: 180_000, offlineGraceMs: 2000 });
  const a = app.fake.register(identity(21)), b = app.fake.register(identity(22));
  const ca = await client(app, a), cb = await client(app, b);
  tc.after(() => { ca.c.dispose(); cb.c.dispose(); });
  await Promise.all([ca.c.restore(), cb.c.restore()]);
  await until(() => ca.state?.status === 'idle' && cb.state?.status === 'idle');
  ca.c.enter({ type: 'create', game: 'holdem', nickname: 'A' });
  await until(() => ca.state?.status === 'connected');
  cb.c.enter({ type: 'join', code: ca.state!.room!.code, nickname: 'B' });
  await until(() => cb.state?.status === 'connected' && (ca.state?.room?.players.length ?? 0) === 2);
  const bId = cb.state!.playerId!, seatBefore = ca.state!.room!.players.find(p => p.id === bId)!.seat;
  app.fake.sticky.set(b.token, 503);
  await until(() => cb.history.includes('reconnecting') || cb.history.includes('disconnected'), 3000);
  await until(() => ca.state!.room!.players.find(p => p.id === bId)?.connected === false, 3000);
  const during = ca.state!.room!.players.find(p => p.id === bId)!;
  app.fake.sticky.delete(b.token);
  await until(() => cb.state?.status === 'connected' && ca.state!.room!.players.find(p => p.id === bId)?.connected === true, 4000);
  const afterB = ca.state!.room!.players.find(p => p.id === bId)!;
  record('S22', 'B (RoomClient). persistent 503, then recovery', { clientStatuses: cb.history, during: { seat: during.seat, connected: during.connected, seatHeld: during.seatHeldUntil != null },
    after: { seat: afterB.seat, connected: afterB.connected, samePlayer: cb.state!.playerId === bId }, seatBefore },
    { conflict: false, note: 'Client gives up on pongs and reconnects; server sees a disconnect and uses the 3-min hold; recovery reclaims seat.' });
  assert.equal(afterB.seat, seatBefore);
});

test('S23 G (client). server answers a member request with 401: client shows a terminal error and does not retry', async tc => {
  const app = await setup(tc, { autoSeat: true });
  const a = app.fake.register(identity(31)), b = app.fake.register(identity(32));
  const ca = await client(app, a), cb = await client(app, b);
  tc.after(() => { ca.c.dispose(); cb.c.dispose(); });
  await Promise.all([ca.c.restore(), cb.c.restore()]);
  await until(() => ca.state?.status === 'idle' && cb.state?.status === 'idle');
  ca.c.enter({ type: 'create', game: 'holdem', nickname: 'A' });
  await until(() => ca.state?.status === 'connected');
  cb.c.enter({ type: 'join', code: ca.state!.room!.code, nickname: 'B' });
  await until(() => cb.state?.status === 'connected' && (ca.state?.room?.players.length ?? 0) === 2);
  app.fake.next(b.token, 401); // next heartbeat ping carries an expired token
  await until(() => cb.state?.status === 'error', 3000);
  const callsAtError = app.fake.callsByToken.get(b.token) ?? 0;
  await sleep(400);
  record('S23', 'G (RoomClient). 401 on heartbeat', { clientStatuses: cb.history, finalStatus: cb.state!.status, roomCleared: cb.state!.room === null,
    furtherRpcCallsFromB: (app.fake.callsByToken.get(b.token) ?? 0) - callsAtError, othersSeeMember: ca.state!.room!.players.some(p => p.nickname === 'B') },
    { conflict: true, note: 'No token refresh + retry path: the player is out of the room and must re-enter manually.' });
  assert.equal(cb.state!.status, 'error');
});
