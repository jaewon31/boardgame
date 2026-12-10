// 7-3-2 ADAPTED COPY of docs/verification/7-3-1/scripts/auth-failure-after.test.ts (the original is unchanged and
// fails on 7-3-2 code only because its faults are queued for "the next RPC of the member's current token", which no
// longer runs within the 15 s validity). Adaptations (expectations unchanged): a faulted request carries a refreshed
// token of the same login (its check really reaches the RPC); a revoked-session request carries an unregistered token
// of the ended session; RoomClient/legacy-client scenes meet the refusal through the server re-check, brought forward
// to 150 ms (FAST_RECHECK); S22 (persistent 503) uses a 1.5 s validity because the outage now ends the connection at
// the end of the validity (D5, 1013) instead of through the client's pong timeout. Output: results/impl/7-3-1-policy-adapted/.
//
// 7-3-1 FT-BUG-033 re-verification of the 24 original scenarios (S01-S23 of auth-failure-repro.test.ts) against the
// fixed code, with the APPROVED policy as the expectation (D1, D7, D11), plus old-client (74540cf) compatibility.
// The original script and its results (results/before-fix, results/repro-results.json) are kept unchanged; running the
// original script on the fixed code fails exactly its 12 defect scenarios (results/after-fix/original-script-on-fix.txt).
//
// Real lobby + real accountSessionVerifier + real WebSockets + real RoomClient; only Supabase fetch is faked
// (apps/server/test/support/auth-harness.ts). Observations: ../results/after-fix/repro-results.json (no tokens/ids).
//   node --test docs/verification/7-3-1/scripts/auth-failure-after.test.ts
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { after, test } from 'node:test';
import type { ServerMessage } from '@boardgame/shared';
import { type App, type Fault, type Seated, identity, jwt, observerFor, refreshed, setup, sleep, table, until, view } from '../../../../apps/server/test/support/auth-harness.ts';
import { RoomClient as LegacyRoomClient, type RoomState } from '../../7-3-1/scripts/legacy/RoomClient.74540cf.ts';

const FAST_RECHECK = { authRecheckMs: 150, authRecheckJitterMs: [0, 0] as const };
const results: Array<Record<string, unknown>> = [];
after(() => {
  const dir = new URL('../results/impl/7-3-1-policy-adapted/', import.meta.url);
  mkdirSync(dir, { recursive: true });
  writeFileSync(new URL('repro-results.json', dir), JSON.stringify({ generatedBy: 'auth-failure-after.test.ts', note: 'no tokens, account ids or payloads', results }, null, 2) + '\n');
});
const strip = (v: Awaited<ReturnType<typeof view>>) => { const { handId: _h, hostId: _o, heldUntil: _u, ...rest } = v; return rest; };
function record(id: string, condition: string, observed: Record<string, unknown>, expectation: string) { results.push({ id, condition, ...observed, expectation }); }

async function faulted(app: App, t: Awaited<ReturnType<typeof table>>, who: Seated, fault: Fault, request: Record<string, unknown>, token?: string) {
  const obs = observerFor(t, who);
  const before = await view(obs, who.id);
  if (token === undefined) { token = refreshed(app, who.ident); app.fake.next(token, fault); } // 7-3-2 adapted
  who.peer.send(request, token);
  const end = Date.now() + 400;
  while (Date.now() < end && who.peer.closeCode === undefined) await sleep(10);
  const err = who.peer.error();
  const afterView = await view(obs, who.id);
  return { request: request.type, fault: String(fault), errorCode: err?.code ?? null, recoverable: err?.recoverable ?? null,
    closeCode: who.peer.closeCode ?? null, pong: who.peer.queue.some(m => m.type === 'pong'), before: strip(before), after: strip(afterView), hostKept: afterView.hostId === t.hostId };
}
const kept = (r: Awaited<ReturnType<typeof faulted>>) => r.after.member && r.after.seat === r.before.seat && r.after.stack === r.before.stack && r.after.folded === false;

// ---------------------------------------------------------------- S01-S07: unchanged (transient)
for (const [id, fault, label] of [
  ['S01', 'timeout', 'A. RPC timeout once'], ['S02', 503, 'B. Supabase 503 once'], ['S03', 'network', 'DNS/TLS/refused/reset once'],
  ['S04', 429, 'HTTP 429 once'], ['S05', 502, 'HTTP 502 once'], ['S06', 'html200', '200 non-JSON'], ['S07', 404, 'HTTP 404 once'],
] as const) {
  test(`${id} ${label}: AUTH_UNAVAILABLE, connection, seat, chips and hand kept (unchanged)`, async tc => {
    const app = await setup(tc), t = await table(app);
    const r = await faulted(app, t, t.bystander, fault, { type: 'ping', id: 1 });
    assert.equal(r.errorCode, 'AUTH_UNAVAILABLE'); assert.equal(r.recoverable, true); assert.equal(r.closeCode, null);
    assert.ok(kept(r)); assert.equal(r.after.connected, true); assert.equal(r.after.held, false);
    record(id, label, r, 'unchanged: request refused, everything kept');
  });
}

test('S08 C. three 503s on an own-turn call, then recovery: applied once, stale replay ignored (unchanged)', async tc => {
  const app = await setup(tc), t = await table(app), who = t.actor, obs = observerFor(t, who), h = t.hand!;
  const tok = refreshed(app, who.ident); // 7-3-2 adapted
  app.fake.next(tok, 503, 503, 503);
  for (let i = 0; i < 3; i++) { who.peer.send({ type: 'act', handId: h.id, revision: h.revision, action: 'call' }, tok); await who.peer.next('error'); }
  const mid = await view(obs, who.id);
  assert.equal(mid.revision, h.revision); assert.equal(mid.folded, false);
  who.peer.send({ type: 'act', handId: h.id, revision: h.revision, action: 'call' }, tok);
  await until(() => (obs.lastRoom?.holdem?.revision ?? 0) > h.revision);
  const applied = obs.lastRoom!.holdem!.revision;
  who.peer.send({ type: 'act', handId: h.id, revision: h.revision, action: 'call' }, tok);
  await sleep(150);
  const final = await view(obs, who.id);
  assert.equal(final.revision, applied, 'stale replay not applied');
  record('S08', 'C. 3x503 then OK on own-turn call', { mid: strip(mid), appliedRevision: applied, final: strip(final) }, 'unchanged');
});

// ---------------------------------------------------------------- S09-S15, S19: defect scenarios, now policy D1/D7/D11
for (const [id, fault, label, expect, token] of [
  ['S09', 401, 'G/D. 401 on heartbeat, not own turn', 'refused', undefined],
  ['S10', 403, '403 on heartbeat', 'unavailable', undefined],
  ['S11', 408, '408 on heartbeat', 'unavailable', undefined],
  ['S12', 400, '400 on heartbeat', 'unavailable', undefined],
  ['S13', 'null', 'H. RPC 200 null (session ended)', 'refused', undefined],
  ['S14', 'object200', '200 wrong RPC shape', 'unavailable', undefined],
  ['S19', 'ok', 'missing token on a member request', 'refused', ''],
] as const) {
  test(`${id} ${label}: ${expect === 'refused' ? '4004 + seat hold (no remove, no fold)' : 'AUTH_UNAVAILABLE, nothing removed'}`, async tc => {
    const app = await setup(tc, { seatRetentionMs: 300_000 }), t = await table(app);
    const r = await faulted(app, t, t.bystander, fault, { type: 'ping', id: 1 }, token);
    assert.ok(kept(r), JSON.stringify(r.after));
    if (expect === 'refused') {
      assert.equal(r.errorCode, 'AUTH_REQUIRED'); assert.equal(r.recoverable, true); assert.equal(r.closeCode, 4004);
      assert.equal(r.after.connected, false); assert.equal(r.after.held, true); assert.equal(r.pong, false);
    } else {
      assert.equal(r.errorCode, 'AUTH_UNAVAILABLE'); assert.equal(r.closeCode, null); assert.equal(r.after.connected, true);
    }
    record(id, label, r, expect === 'refused' ? 'D1/D7: access ended (4004), member held 3 min, no fold' : 'undecidable answer: request refused, connection kept');
  });
}

test('S15 E. own-turn call with 401: not applied, no immediate fold; offline rule acts after the grace', async tc => {
  const app = await setup(tc, { offlineGraceMs: 300 }), t = await table(app);
  const r = await faulted(app, t, t.actor, 401, { type: 'act', handId: t.hand!.id, revision: t.hand!.revision, action: 'call' });
  assert.equal(r.closeCode, 4004); assert.ok(kept(r)); assert.equal(r.after.revision, r.before.revision);
  const obs = observerFor(t, t.actor);
  await until(() => obs.lastRoom?.holdem?.players.find(p => p.id === t.actor.id)?.folded === true, 3000);
  const later = await view(obs, t.actor.id);
  assert.equal(later.member, true); assert.equal(later.held, true);
  record('S15', 'E. own-turn call with 401', { ...r, afterGrace: strip(later) }, 'D1: grace then check-else-fold (call needed -> fold), seat held');
});

test('S16 E2. own-turn call with 503 (unchanged)', async tc => {
  const app = await setup(tc), t = await table(app);
  const r = await faulted(app, t, t.actor, 503, { type: 'act', handId: t.hand!.id, revision: t.hand!.revision, action: 'call' });
  assert.equal(r.errorCode, 'AUTH_UNAVAILABLE'); assert.ok(kept(r)); assert.equal(r.after.actorId, t.actor.id);
  record('S16', 'E2. own-turn call with 503', r, 'unchanged');
});

test('S17 G. 401, then the refreshed token of the same session: seat, chips and hand back (no approval)', async tc => {
  const app = await setup(tc), t = await table(app), who = t.bystander;
  const r = await faulted(app, t, who, 401, { type: 'ping', id: 1 });
  const refreshed = app.fake.register({ ...who.ident, token: jwt(who.ident.account, who.ident.session, 'r') });
  const back = await app.connect(refreshed);
  back.send({ type: 'currentRoom', previousCode: t.code });
  const joined = await back.next('joined') as Extract<ServerMessage, { type: 'joined' }>;
  const me = joined.room.players.find(p => p.id === joined.playerId)!;
  assert.equal(joined.playerId, who.id); assert.equal(me.seat, r.before.seat); assert.equal(me.stack, r.before.stack);
  record('S17', 'G. 401 then refreshed token', { first: { errorCode: r.errorCode, closeCode: r.closeCode }, rejoin: { samePlayerId: true, seat: me.seat, stack: me.stack, folded: joined.room.holdem?.players.find(p => p.id === who.id)?.folded } },
    'FT-FEAT-003: same account within 3 min gets seat and chips back');
});

test('S18 J. other device signs in, old device heartbeat first: the new device still takes over seat and chips', async tc => {
  const app = await setup(tc), t = await table(app), who = t.bystander;
  const before = await view(observerFor(t, who), who.id);
  app.fake.revoke(who.ident);
  const phone = app.fake.register(identity(Number(who.ident.account.slice(-12))));
  who.peer.send({ type: 'ping', id: 7 }, refreshed(app, who.ident, false)); // 7-3-2 adapted: the ended session's next check
  assert.equal(await who.peer.closed(), 4004);
  const p = await app.connect(phone);
  p.send({ type: 'currentRoom', previousCode: t.code });
  const j = await p.next('joined') as Extract<ServerMessage, { type: 'joined' }>;
  const me = j.room.players.find(x => x.id === j.playerId)!;
  assert.equal(j.playerId, who.id); assert.equal(me.seat, before.seat); assert.equal(me.stack, before.stack);
  record('S18', 'J. old device first', { oldClose: 4004, rejoin: { samePlayerId: true, seat: me.seat, stack: me.stack } }, 'race resolved: takeover keeps seat and chips');
});

test('S18b J control: new device first (unchanged)', async tc => {
  const app = await setup(tc), t = await table(app), who = t.bystander;
  const before = await view(observerFor(t, who), who.id);
  app.fake.revoke(who.ident);
  const phone = app.fake.register(identity(Number(who.ident.account.slice(-12))));
  const p = await app.connect(phone);
  p.send({ type: 'currentRoom', previousCode: t.code });
  const j = await p.next('joined') as Extract<ServerMessage, { type: 'joined' }>;
  assert.equal(j.playerId, who.id); assert.equal(j.room.players.find(x => x.id === j.playerId)!.seat, before.seat);
  assert.equal(await who.peer.closed(), 4003);
  record('S18b', 'J control', { oldClose: 4003, samePlayerId: true }, 'unchanged (4003 = account taken over by another device)');
});

test('S20 entry during 503 (unchanged)', async tc => {
  const app = await setup(tc);
  const id = app.fake.register(identity(9));
  const p = await app.connect(id);
  app.fake.next(id.token, 503);
  p.send({ type: 'create', nickname: 'X', game: 'holdem' });
  assert.equal(await p.closed(), 1013); assert.equal(p.error()!.code, 'AUTH_UNAVAILABLE');
  record('S20', 'entry during 503', { closeCode: 1013, errorCode: 'AUTH_UNAVAILABLE' }, 'unchanged');
});

test('S21 host 401: host stays host and is held (no immediate transfer)', async tc => {
  const app = await setup(tc), t = await table(app);
  const r = await faulted(app, t, t.all[0], 401, { type: 'ping', id: 1 });
  assert.equal(r.closeCode, 4004); assert.ok(kept(r)); assert.equal(r.hostKept, true); assert.equal(r.after.held, true);
  record('S21', 'host 401', r, 'host role not moved; host succession stays in 7-3-5');
});

test('S22 B (client). persistent 503: client reconnects, hold, recovery (unchanged)', async tc => {
  const app = await setup(tc, { autoSeat: true, offlineGraceMs: 2000, authValidityMs: 1500, authRecheckMs: 500, authRecheckJitterMs: [0, 0] }); // 7-3-2 adapted (D5)
  const a = app.fake.register(identity(21)), b = app.fake.register(identity(22));
  const ca = app.client(a), cb = app.client(b);
  await Promise.all([ca.c.restore(), cb.c.restore()]);
  await until(() => ca.state?.status === 'idle' && cb.state?.status === 'idle');
  ca.c.enter({ type: 'create', game: 'holdem', nickname: 'A' }); await until(() => ca.state?.status === 'connected');
  cb.c.enter({ type: 'join', code: ca.state!.room!.code, nickname: 'B' }); await until(() => cb.state?.status === 'connected' && ca.state!.room!.players.length === 2);
  const id = cb.state!.playerId!, seat = ca.state!.room!.players.find(p => p.id === id)!.seat;
  const refresh = { n: 0 }; cb.c.refreshAccessToken = async () => { refresh.n++; };
  for (let i = 0; i < 30; i++) app.fake.next(b.token, 503);
  await until(() => ca.state!.room!.players.find(p => p.id === id)?.connected === false, 3000);
  app.fake.queued.delete(b.token);
  await until(() => cb.state?.status === 'connected' && ca.state!.room!.players.find(p => p.id === id)?.connected === true, 4000);
  assert.equal(ca.state!.room!.players.find(p => p.id === id)!.seat, seat); assert.equal(refresh.n, 0);
  record('S22', 'B (RoomClient). persistent 503', { clientStatuses: cb.statuses, refreshCalls: refresh.n }, 'unchanged; no login refresh on transient failures');
});

test('S23 G (client). 401 on heartbeat: one refresh, back in the same seat (no terminal error)', async tc => {
  const app = await setup(tc, { autoSeat: true, offlineGraceMs: 5000, ...FAST_RECHECK }); // 7-3-2 adapted
  const a = app.fake.register(identity(31)), b = app.fake.register(identity(32));
  const ca = app.client(a), cb = app.client(b);
  await Promise.all([ca.c.restore(), cb.c.restore()]);
  await until(() => ca.state?.status === 'idle' && cb.state?.status === 'idle');
  ca.c.enter({ type: 'create', game: 'holdem', nickname: 'A' }); await until(() => ca.state?.status === 'connected');
  cb.c.enter({ type: 'join', code: ca.state!.room!.code, nickname: 'B' }); await until(() => cb.state?.status === 'connected' && ca.state!.room!.players.length === 2);
  const id = cb.state!.playerId!, seat = ca.state!.room!.players.find(p => p.id === id)!.seat;
  const refresh = { n: 0 };
  cb.c.refreshAccessToken = async () => { refresh.n++; cb.setToken(app.fake.register({ ...b, token: jwt(b.account, b.session, 'r') }).token); };
  app.fake.next(b.token, 401);
  await until(() => refresh.n === 1);
  await until(() => cb.state?.status === 'connected' && ca.state!.room!.players.find(p => p.id === id)?.connected === true);
  assert.equal(cb.state!.playerId, id); assert.equal(ca.state!.room!.players.find(p => p.id === id)!.seat, seat);
  record('S23', 'G (RoomClient). 401 on heartbeat', { clientStatuses: cb.statuses, refreshCalls: refresh.n, seatKept: true }, 'D7: 4004 -> one refresh -> currentRoom');
});

// ---------------------------------------------------------------- old client (74540cf RoomClient) and 4004
async function legacyRoom(tc: import('node:test').TestContext) {
  const app = await setup(tc, { autoSeat: true, offlineGraceMs: 5000, ...FAST_RECHECK }); // 7-3-2 adapted
  const a = app.fake.register(identity(41)), b = app.fake.register(identity(42));
  const host = app.client(a);
  let state: RoomState | undefined; const statuses: string[] = []; const errors: string[] = [];
  const old = new LegacyRoomClient(app.url, s => { state = s; if (statuses.at(-1) !== s.status) statuses.push(s.status); if (s.error && errors.at(-1) !== s.error) errors.push(s.error); },
    { heartbeatMs: 60, heartbeatTimeoutMs: 400, retryMs: 50 }, undefined, () => {});
  let token: () => string = () => b.token;
  old.accessToken = async () => token(); // the old app's getSession(): returns whatever the Supabase client holds
  tc.after(() => old.dispose());
  await Promise.all([host.c.restore(), old.restore()]);
  await until(() => host.state?.status === 'idle' && state?.status === 'idle');
  host.c.enter({ type: 'create', game: 'holdem', nickname: 'A' }); await until(() => host.state?.status === 'connected');
  old.enter({ type: 'join', code: host.state!.room!.code, nickname: 'B' });
  await until(() => state?.status === 'connected' && host.state!.room!.players.length === 2);
  const id = state!.playerId!;
  return { app, b, host, old, id, statuses, errors, get state() { return state; }, setToken(v: () => string) { token = v; },
    seen: () => host.state!.room!.players.find(p => p.id === id) };
}

test('L1 old client + 4004, Supabase already holds a refreshed token: unknown close -> ordinary retry -> back in its seat', async tc => {
  const r = await legacyRoom(tc);
  const seat = r.seen()!.seat;
  const refreshed = r.app.fake.register({ ...r.b, token: jwt(r.b.account, r.b.session, 'auto') }).token;
  const calls = r.app.fake.count(r.b.token);
  r.app.fake.next(r.b.token, 401);
  // Supabase's auto-refresh lands right after the refused call: from then on getSession() returns the new token.
  r.setToken(() => r.app.fake.count(r.b.token) > calls ? refreshed : r.b.token);
  await until(() => r.seen()?.connected === false);
  await until(() => r.state?.status === 'connected' && r.seen()?.connected === true, 3000);
  assert.equal(r.seen()!.seat, seat); assert.equal(r.state!.playerId, r.id);
  assert.ok(!r.errors.some(e => /다른 기기에서 로그인하여/.test(e)), 'not shown as another device');
  record('L1', 'old client, 4004, valid token available', { statuses: r.statuses, errors: r.errors, seatKept: true }, 'recovers through the old retry path');
});

test('L2 old client + 4004, login really ended: one retry, then the old terminal error; no reconnect loop', async tc => {
  const r = await legacyRoom(tc);
  r.app.fake.revoke(r.b);
  await until(() => r.state?.status === 'error', 3000);
  const calls = r.app.fake.count(r.b.token);
  await sleep(600);
  assert.equal(r.app.fake.count(r.b.token), calls, 'stopped');
  assert.equal(r.seen()!.connected, false); assert.notEqual(r.seen()!.seatHeldUntil, null);
  record('L2', 'old client, 4004, session ended', { statuses: r.statuses, errors: r.errors, rpcCallsAfterStop: 0 }, 'bounded: stops on AUTH_REQUIRED (non-recoverable) after one retry; seat held server-side');
});

test('L3 old client and 4003 (another device took over) unchanged', async tc => {
  const r = await legacyRoom(tc);
  r.app.fake.revoke(r.b);
  const phone = r.app.fake.register(identity(42));
  const p = await r.app.connect(phone);
  p.send({ type: 'currentRoom' });
  await p.next('joined');
  await until(() => r.state?.status === 'error');
  assert.equal(r.state!.error, '다른 기기에서 로그인하여 접속이 종료됐어요.');
  record('L3', 'old client, 4003', { statuses: r.statuses, errors: r.errors }, 'unchanged');
});
