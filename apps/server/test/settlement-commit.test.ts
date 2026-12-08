// FT-BUG-027 R711-R2-01 (Codex second independent check): a hand's settlement and its copies (balances,
// payouts, review, today's results, friend statistics) are one result, across failures and restarts.
// Real SQLite checkpoint and statistics files in a temporary folder. Every case replays a DIFFERENT legal
// action after the restart, not only the same one. All assertions state the correct behaviour.
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { LobbyRoom } from '@boardgame/shared';
import { SqliteStateStore } from '../src/stateStore.ts';
import { FriendStatsStore } from '../src/FriendStatsStore.ts';
import type { LobbyCheckpoint } from '../src/lobby.ts';
import { HandIntegrityError } from '../src/holdem/hand.ts';
import { Peer, player, reconnect, setup, sleep, table, type App, type ErrorMessage, type Joined } from './support/seat-harness.ts';

type Point = 'hand_settled' | 'review_saved' | 'rebuys_applied' | 'checkpoint_saving' | 'checkpoint_saved' | 'before_stats' | 'stats_recorded' | 'before_send';
/** Points before the settled state is saved: the restart resumes the unsettled hand. After: the settlement is final. */
const BEFORE_CONFIRMATION: Point[] = ['hand_settled', 'review_saved', 'rebuys_applied', 'checkpoint_saving'];
const AFTER_CONFIRMATION: Point[] = ['checkpoint_saved', 'before_stats', 'stats_recorded', 'before_send'];

function tempDir(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'tablemate-commit-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
/**
 * The two database files of one server process. `crash()` makes every later durable write vanish, as when
 * the process dies at that instant (the in-memory lobby may go on, but nothing of it reaches the files).
 */
function durable(dir: string) {
  const state = new SqliteStateStore(join(dir, 'state.sqlite')), stats = new FriendStatsStore(join(dir, 'stats.sqlite'));
  let crashed = false;
  return {
    stats,
    crash() { crashed = true; },
    store: { load: () => state.load(), save: (c: LobbyCheckpoint) => { if (!crashed) state.save(c); } },
    recordHand: (id: string, results: Parameters<FriendStatsStore['record']>[1]) => { if (!crashed) stats.record(id, results); },
    close() { state.close(); stats.close(); },
  };
}
const settledMessages = (peer: Peer, handId: string) => peer.queue.filter(m => m.type === 'room' && m.room.holdem?.id === handId && m.room.holdem.street === 'complete');

/**
 * The single result of `handId` as every copy shows it: balances, payouts, review, today's results and the
 * friend statistics must agree exactly. `paid`: chips each player received from outside the hand (rebuys).
 */
function assertOneResult(room: LobbyRoom, handId: string, stats: FriendStatsStore, ids: { a: string; b: string }, paid: { a: number; b: number }) {
  const h = room.holdem!;
  assert.equal(h.id, handId); assert.equal(h.street, 'complete');
  const net = { a: player(room, ids.a).stack! - paid.a, b: player(room, ids.b).stack! - paid.b };
  assert.equal(net.a + net.b, 0, 'no chip created or lost');
  assert.equal(h.payouts.reduce((s, p) => s + p.amount, 0), h.pots.reduce((s, p) => s + p.amount, 0), 'the pot is paid once');
  const saved = stats.compare('a', 'b');
  assert.equal(saved.hands, 1, 'one recorded result for the hand');
  assert.deepEqual([saved.mine.netChips, saved.friend.netChips], [net.a, net.b], 'statistics = balances');
  const winner = h.payouts.find(p => p.amount > 0)!.playerId;
  assert.deepEqual([saved.mine.wins, saved.friend.wins], [winner === ids.a ? 1 : 0, winner === ids.b ? 1 : 0]);
  const daily = room.todayResults!.players;
  assert.deepEqual([ids.a, ids.b].map(id => { const r = daily.find(row => row.playerId === id)!; return [r.hands, r.netChips, r.wins]; }),
    [[1, net.a, saved.mine.wins], [1, net.b, saved.friend.wins]], 'today\'s results = statistics');
  const reviews = (room.handReviews ?? []).filter(r => r.hand.id === handId);
  assert.equal(reviews.length, 1, 'one review');
  if (reviews[0].netChips) assert.deepEqual([reviews[0].netChips[ids.a], reviews[0].netChips[ids.b]], [net.a, net.b], 'review = statistics');
  return net;
}

/** A and B (1,000 each); B holds an approved 100-chip rebuy during the hand. The first actor (SB) then folds. */
async function foldWithHeldRebuy(app: App) {
  const s = await table(app);
  const ids = { a: s.hostId, b: s.guests[0].id }, peers = { [s.hostId]: s.host, [s.guests[0].id]: s.guests[0].peer };
  s.host.send({ type: 'startHand', previousHandId: null });
  const live = await s.host.room(r => !!r.holdem);
  s.guests[0].peer.send({ type: 'requestRebuy', amount: 100 });
  const asked = await s.host.room(r => r.rebuyRequests?.some(q => q.playerId === ids.b) ?? false);
  s.host.send({ type: 'resolveRebuyRequest', requestId: asked.rebuyRequests!.find(q => q.playerId === ids.b)!.id, approve: true });
  const held = await s.host.room(r => player(r, ids.b).pendingChips === 100);
  await sleep(20);
  s.host.clear(); s.guests[0].peer.clear();
  return { s, ids, peers, handId: live.holdem!.id, folder: held.holdem!.actorId!, revision: held.holdem!.revision,
    fold: () => peers[held.holdem!.actorId!].send({ type: 'act', handId: live.holdem!.id, revision: held.holdem!.revision, action: 'fold' }) };
}

/**
 * After a restart: if the hand is still running, play a different line (the first actor calls, the other
 * folds); if it is settled, a different action must be refused and change nothing. Returns the final room.
 */
async function replayDifferently(app: App, handId: string, folder: string) {
  const a = await reconnect(app, 'a:s1'), b = await reconnect(app, 'b:s1');
  const peerOf = (id: string) => (id === a.joined.playerId ? a.peer : b.peer);
  const room = a.joined.room;
  assert.equal(room.holdem?.id, handId, 'the same hand comes back');
  if (room.holdem!.street !== 'complete') {
    assert.equal(room.holdem!.actorId, folder, 'the hand resumes before the failed action');
    peerOf(folder).send({ type: 'act', handId, revision: room.holdem!.revision, action: 'call' });
    const next = await a.peer.room(r => r.holdem?.id === handId && r.holdem.actorId !== folder && r.holdem.street !== 'complete');
    peerOf(next.holdem!.actorId!).send({ type: 'act', handId, revision: next.holdem!.revision, action: 'fold' });
    return { settledBefore: false, room: await a.peer.room(r => r.holdem?.id === handId && r.holdem.street === 'complete' && !r.players.some(p => p.pendingChips)) };
  }
  peerOf(folder).send({ type: 'act', handId, revision: room.holdem!.revision, action: 'call' });
  assert.match((await peerOf(folder).next('error') as ErrorMessage).message, /./);
  return { settledBefore: true, room };
}

for (const mode of ['crash', 'exception'] as const) for (const point of [...BEFORE_CONFIRMATION, ...AFTER_CONFIRMATION]) {
  test(`R711-R2-01 ${mode} at ${point}: balances, payouts, review, today's results and statistics stay one result after a restart and a different action`, async t => {
    const dir = tempDir(t);
    let files = durable(dir), armed: Point | undefined;
    const app = await setup(t, { store: files.store, recordHand: files.recordHand, roomError: () => {}, onFatal: () => {},
      faultHook: p => { if (armed !== p) return; armed = undefined; if (mode === 'crash') files.crash(); throw new Error('injected ' + p); } });
    const g = await foldWithHeldRebuy(app);
    armed = point;
    g.fold();
    await sleep(150);
    assert.equal(armed, undefined, 'the fault point was reached');
    assert.deepEqual([...settledMessages(g.s.host, g.handId), ...settledMessages(g.s.guests[0].peer, g.handId)], [], 'no client saw the settlement before it was final');
    if (mode === 'exception') assert.ok(app.lobby.healthy(), 'one room stops, the server runs on');
    await app.close(); files.close();
    // Restart from the files.
    files = durable(dir);
    const second = await setup(t, { store: files.store, recordHand: files.recordHand, roomError: () => {} });
    const { settledBefore, room } = await replayDifferently(second, g.handId, g.folder);
    assert.equal(settledBefore, AFTER_CONFIRMATION.includes(point), 'final exactly when the settled state was saved');
    const net = assertOneResult(room, g.handId, files.stats, g.ids, { a: 1000, b: 1100 });
    // The folder lost the small blind (first result) or won the big blind (the different line after the restart).
    const folderNet = g.folder === g.ids.a ? net.a : net.b;
    assert.equal(folderNet, settledBefore ? -10 : 20);
    await second.close(); files.close();
  });
}

test('R711-R2-01 restart recovery itself fails (crash, then exception): the owed result is recorded once, identically', async t => {
  const dir = tempDir(t);
  let files = durable(dir), armed: string | undefined;
  const hook = (p: string) => { if (armed !== p) return; armed = undefined; throw new Error('injected ' + p); };
  // 1. Crash right after the settled state is saved: the result is owed.
  const app = await setup(t, { store: files.store, recordHand: files.recordHand, roomError: () => {}, faultHook: p => { if (p === 'checkpoint_saved' && armed === p) files.crash(); hook(p); } });
  const g = await foldWithHeldRebuy(app);
  armed = 'checkpoint_saved'; g.fold(); await sleep(150);
  await app.close(); files.close();
  const peek = new FriendStatsStore(join(dir, 'stats.sqlite'));
  try { assert.equal(peek.compare('a', 'b').hands, 0, 'nothing recorded before the crash'); } finally { peek.close(); }
  // 2. Restart; the recovery crashes after writing the statistics (before the checkpoint has the result).
  files = durable(dir);
  armed = 'stats_recorded';
  const crashing = await setup(t, { store: files.store, recordHand: files.recordHand, roomError: () => {}, faultHook: p => { if (p === 'stats_recorded' && armed === p) files.crash(); hook(p); } });
  assert.equal(armed, undefined, 'the restart reached the statistics write');
  assert.equal(files.stats.compare('a', 'b').hands, 1);
  await crashing.close(); files.close();
  // 3. Restart; the recovery fails once before writing (exception, class A), then is retried on the next save.
  files = durable(dir);
  armed = 'restore_reconcile';
  const errors: Array<Record<string, unknown>> = [];
  const third = await setup(t, { store: files.store, recordHand: files.recordHand, roomError: e => errors.push(e), faultHook: hook });
  assert.equal(armed, undefined);
  assert.deepEqual(errors.map(e => [e.where, e.reason]), [['restart_reconcile', 'exception']]);
  const { settledBefore, room } = await replayDifferently(third, g.handId, g.folder);
  assert.ok(settledBefore);
  assertOneResult(room, g.handId, files.stats, g.ids, { a: 1000, b: 1100 });
  await third.close(); files.close();
});

test('R711-R2-01 a different result already recorded for the hand stops that room instead of being ignored', async t => {
  const dir = tempDir(t);
  let files = durable(dir), armed = false;
  const app = await setup(t, { store: files.store, recordHand: files.recordHand, roomError: () => {}, faultHook: p => { if (armed && p === 'checkpoint_saved') { armed = false; files.crash(); throw new Error('crash'); } } });
  const g = await foldWithHeldRebuy(app);
  armed = true; g.fold(); await sleep(150);
  await app.close(); files.close();
  // Someone else's (wrong) result for this hand reached the statistics file.
  const foreign = new FriendStatsStore(join(dir, 'stats.sqlite'));
  foreign.record(g.handId, [{ accountId: 'a', netChips: 777, won: true }, { accountId: 'b', netChips: -777, won: false }]); foreign.close();
  files = durable(dir);
  const errors: Array<Record<string, unknown>> = [];
  const second = await setup(t, { store: files.store, recordHand: files.recordHand, roomError: e => errors.push(e) });
  assert.deepEqual(errors.map(e => [e.where, e.reason]), [['stats_conflict', 'integrity']]);
  assert.deepEqual([files.stats.compare('a', 'b').mine.netChips], [777], 'the recorded result is never overwritten');
  const peer = await second.connect('a:s1');
  peer.send({ type: 'currentRoom' });
  assert.match((await peer.next('error') as ErrorMessage).message, /서버 오류로 이 방의 진행을 멈췄어요/);
  assert.ok(second.lobby.healthy(), 'other rooms keep running');
  await second.close(); files.close();
});

test('R711-R2-01 a statistics storage failure still stops the server once (onFatal); the saved settlement is final and recorded once after the restart', async t => {
  const dir = tempDir(t);
  let files = durable(dir), broken = false, fatal = 0;
  const app = await setup(t, { store: files.store, roomError: () => {}, onFatal: () => fatal++,
    recordHand: (id, results) => { if (broken) throw new Error('stats disk failure'); files.recordHand(id, results); } });
  const g = await foldWithHeldRebuy(app);
  broken = true; g.fold(); await sleep(150);
  assert.equal(fatal, 1); assert.equal(app.lobby.healthy(), false);
  assert.deepEqual([...settledMessages(g.s.host, g.handId), ...settledMessages(g.s.guests[0].peer, g.handId)], [], 'nothing sent');
  const saved = files.store.load()!.rooms[0];
  assert.equal(saved.hand!.street, 'complete', 'the settlement was saved before the statistics write: it is final');
  assert.notEqual(saved.scoredHandId, g.handId, 'its result is owed');
  await app.close(); files.close();
  files = durable(dir);
  const second = await setup(t, { store: files.store, recordHand: files.recordHand, roomError: () => {} });
  const { settledBefore, room } = await replayDifferently(second, g.handId, g.folder);
  assert.ok(settledBefore);
  const net = assertOneResult(room, g.handId, files.stats, g.ids, { a: 1000, b: 1100 });
  assert.equal(g.folder === g.ids.a ? net.a : net.b, -10);
  await second.close(); files.close();
});

// ---- Real process: killed at the statistics write, restarted as a new process -------------------------------

const serverScript = fileURLToPath(new URL('./support/crash-server.ts', import.meta.url));
async function startProcess(t: TestContext, dir: string, crashAt = 'none') {
  const child = spawn(process.execPath, [serverScript], { env: { ...process.env, STATE_PATH: join(dir, 'state.sqlite'), STATS_PATH: join(dir, 'stats.sqlite'), CRASH_AT: crashAt }, stdio: ['pipe', 'pipe', 'inherit'] });
  t.after(() => { if (child.exitCode === null) child.kill(); });
  let buffer = '';
  const port = await new Promise<number>((resolve, reject) => {
    child.stdout!.on('data', d => { buffer += d; const m = /\{"port":(\d+)\}/.exec(buffer); if (m) resolve(Number(m[1])); });
    child.once('exit', code => reject(new Error('server exited ' + code)));
  });
  const url = `ws://127.0.0.1:${port}/lobby`, peers: Peer[] = [];
  const app = { lobby: undefined as never, close: async () => { for (const p of peers) p.socket.terminate(); },
    async connect(token: string) { const peer = new Peer(url); peer.token = token; peers.push(peer); await once(peer.socket, 'open'); return peer; } } as unknown as App;
  return { child, app };
}
async function stopProcess(child: ChildProcess) { if (child.exitCode === null) { child.kill(); await once(child, 'exit'); } }

test('R711-R2-01 Codex reproduction with a real process: killed right after the statistics write, restarted, a different action is refused and every copy agrees', async t => {
  const dir = tempDir(t);
  const first = await startProcess(t, dir, 'stats_recorded');
  const g = await foldWithHeldRebuy(first.app);
  first.child.stdin!.write('arm\n'); await sleep(50);
  g.fold();
  const [code] = await once(first.child, 'exit');
  assert.equal(code, 70, 'the process died at the statistics write');
  assert.deepEqual([...settledMessages(g.s.host, g.handId), ...settledMessages(g.s.guests[0].peer, g.handId)], []);
  await first.app.close();
  const second = await startProcess(t, dir);
  const { settledBefore, room } = await replayDifferently(second.app, g.handId, g.folder);
  assert.ok(settledBefore, 'the saved settlement is final');
  await second.app.close(); await stopProcess(second.child);
  const stats = new FriendStatsStore(join(dir, 'stats.sqlite'));
  try {
    const net = assertOneResult(room, g.handId, stats, g.ids, { a: 1000, b: 1100 });
    assert.equal(g.folder === g.ids.a ? net.a : net.b, -10, 'the folder lost the small blind, as recorded before the crash');
  } finally { stats.close(); }
});

// ---- R711-R3-01: today's results are one commit with the "copied" mark, also when error handling fails ---------

type CopyPoint = 'daily_row' | 'daily_computed' | 'before_stats' | 'stats_recorded' | 'before_commit';
/** A and B (1,000 each), the first actor folds; killed right after the settled checkpoint is saved: the result is owed. */
async function owedSettlement(t: TestContext, dir: string) {
  let files = durable(dir), armed = false;
  const app = await setup(t, { store: files.store, recordHand: files.recordHand, roomError: () => {}, onFatal: () => {},
    faultHook: p => { if (armed && p === 'checkpoint_saved') { armed = false; files.crash(); throw new Error('killed after the confirmed save'); } } });
  const s = await table(app);
  const ids = { a: s.hostId, b: s.guests[0].id };
  s.host.send({ type: 'startHand', previousHandId: null });
  const live = await s.host.room(r => !!r.holdem);
  const folder = live.holdem!.actorId!;
  armed = true;
  (folder === ids.a ? s.host : s.guests[0].peer).send({ type: 'act', handId: live.holdem!.id, revision: live.holdem!.revision, action: 'fold' });
  await sleep(150);
  await app.close(); files.close();
  files = durable(dir);
  const saved = files.store.load()!.rooms[0];
  assert.equal(saved.hand!.street, 'complete'); assert.notEqual(saved.scoredHandId, live.holdem!.id, 'confirmed, result owed');
  assert.equal(files.stats.compare('a', 'b').hands, 0);
  files.close();
  return { ids, handId: live.holdem!.id, folder };
}
/** The saved room never holds part of a hand's daily rows: either none of them and the result owed, or all and copied. */
function assertNoPartialDaily(files: { store: { load(): LobbyCheckpoint | null | undefined } }, handId: string, rows: number) {
  const room = files.store.load()!.rooms.find(r => r.hand?.id === handId)!;
  const counted = room.daily?.players.reduce((n, r) => n + r.hands, 0) ?? 0;
  if (room.scoredHandId === handId) assert.equal(counted, rows, 'copied: every row of the hand');
  else assert.equal(counted, 0, 'owed: no row of the hand');
  return room.scoredHandId === handId;
}
/** Every checkpoint written for `handId` is checked: never part of its daily rows (with or without the mark). */
function watchSaves(files: ReturnType<typeof durable>, handId: string, rows: number) {
  const seen: Array<'owed' | 'copied'> = [], bad: string[] = [];
  const save = files.store.save;
  files.store.save = c => {
    const room = c.rooms.find(r => r.hand?.id === handId);
    if (room) {
      const counted = room.daily?.players.reduce((n, r) => n + r.hands, 0) ?? 0, copied = room.scoredHandId === handId;
      if (counted !== (copied ? rows : 0)) bad.push(`${copied ? 'copied' : 'owed'} with ${counted} rows`);
      seen.push(copied ? 'copied' : 'owed');
    }
    save(c);
  };
  return { seen, bad };
}
/** Hook that throws at `point` (the n-th call of it) every time it is armed. */
function failing(point: CopyPoint, nth = 1) {
  let calls = 0, armed = false, thrown = 0;
  return {
    arm() { armed = true; calls = 0; }, disarm() { armed = false; }, get thrown() { return thrown; },
    hook: (p: string) => { if (!armed || p !== point || ++calls !== nth) return; thrown++; throw new Error('injected ' + p + '#' + nth); },
  };
}

test('R711-R3-01 Codex reproduction: the restart copy fails at before_stats, its retry fails right after the first daily row; nothing partial is saved and the next start records A=-10 / B=+10 once', async t => {
  const dir = tempDir(t);
  const g = await owedSettlement(t, dir);
  // Restart: the first copy fails at before_stats (class A). Error handling no longer retries the copy itself.
  let files = durable(dir);
  const first = failing('before_stats'), second = failing('daily_row', 2);
  const errors: Array<Record<string, unknown>> = [];
  const saves = watchSaves(files, g.handId, 2);
  first.arm();
  const app = await setup(t, { store: files.store, recordHand: files.recordHand, roomError: e => errors.push(e), faultHook: p => { first.hook(p); second.hook(p); } });
  assert.equal(first.thrown, 1);
  assert.deepEqual(errors.map(e => [e.where, e.reason]), [['restart_reconcile', 'exception']]);
  assert.equal(assertNoPartialDaily(files, g.handId, 2), false, 'the start saved the room with the result still owed');
  // The retry (A reconnects) fails right after the first participant's row was computed.
  second.arm();
  const a = await reconnect(app, 'a:s1');
  assert.equal(second.thrown, 1);
  assert.deepEqual(errors.map(e => e.where), ['restart_reconcile', 'settlement'], 'the retry is a protected room operation');
  assert.deepEqual(a.joined.room.todayResults?.players ?? [], [], 'the member is shown no partly counted hand');
  assert.ok(app.lobby.healthy());
  await sleep(30);
  // The room's next save (the reconnect's broadcast) retried once more without a fault and copied the result whole.
  assert.deepEqual(saves.bad, [], 'no checkpoint ever held part of the daily rows of the hand');
  assert.ok(saves.seen.includes('owed'));
  assertNoPartialDaily(files, g.handId, 2);
  await app.close(); files.close();
  // Reopen the files and start again: the owed result is copied once, exactly.
  files = durable(dir);
  const again = await setup(t, { store: files.store, recordHand: files.recordHand, roomError: () => {} });
  const { settledBefore, room } = await replayDifferently(again, g.handId, g.folder);
  assert.ok(settledBefore);
  const net = assertOneResult(room, g.handId, files.stats, g.ids, { a: 1000, b: 1000 });
  assert.equal(g.folder === g.ids.a ? net.a : net.b, -10, 'folder -10, the other +10');
  assert.ok(assertNoPartialDaily(files, g.handId, 2));
  await again.close(); files.close();
});

for (const [point, nth] of [['daily_row', 1], ['daily_row', 2], ['daily_computed', 1], ['before_stats', 1], ['stats_recorded', 1], ['before_commit', 1]] as const) {
  test(`R711-R3-01 copy failing at ${point}${point === 'daily_row' ? ' #' + nth : ''}: a later retry in the same process records once; repeated failures then a clean restart also record once`, async t => {
    // (1) one failure, then a successful retry in the same process
    let dir = tempDir(t);
    let g = await owedSettlement(t, dir);
    let files = durable(dir);
    let fault = failing(point, nth);
    fault.arm();
    let app = await setup(t, { store: files.store, recordHand: files.recordHand, roomError: () => {}, faultHook: p => fault.hook(p) });
    assert.equal(fault.thrown, 1); fault.disarm();
    assert.equal(assertNoPartialDaily(files, g.handId, 2), false);
    const a = await reconnect(app, 'a:s1');
    await sleep(30);
    assert.ok(assertNoPartialDaily(files, g.handId, 2), 'the retry copied every row and the mark together');
    assert.deepEqual(a.joined.room.todayResults!.players.map(r => r.hands), [1, 1]);
    await app.close(); files.close();
    files = durable(dir);
    let restarted = await setup(t, { store: files.store, recordHand: files.recordHand, roomError: () => {} });
    let result = await replayDifferently(restarted, g.handId, g.folder);
    assertOneResult(result.room, g.handId, files.stats, g.ids, { a: 1000, b: 1000 });
    await restarted.close(); files.close();

    // (2) the failure repeats at the start and at every retry; then a clean restart
    dir = tempDir(t);
    g = await owedSettlement(t, dir);
    files = durable(dir);
    let always = 0;
    const hook = (p: string) => { if (p === point && (point !== 'daily_row' || ++always % 2 === nth % 2)) throw new Error('repeated ' + p); };
    app = await setup(t, { store: files.store, recordHand: files.recordHand, roomError: () => {}, faultHook: hook });
    for (const token of ['a:s1', 'b:s1', 'a:s1']) { await reconnect(app, token); await sleep(20); }
    assert.ok(app.lobby.healthy(), 'repeated failures stay in the room');
    assert.equal(assertNoPartialDaily(files, g.handId, 2), false, 'still owed, never partial');
    await app.close(); files.close();
    files = durable(dir);
    restarted = await setup(t, { store: files.store, recordHand: files.recordHand, roomError: () => {} });
    result = await replayDifferently(restarted, g.handId, g.folder);
    const net = assertOneResult(result.room, g.handId, files.stats, g.ids, { a: 1000, b: 1000 });
    assert.equal(g.folder === g.ids.a ? net.a : net.b, -10);
    await restarted.close(); files.close();
  });
}

test('R711-R3-01 three players, the copy failing at the first, middle and last row: the stopped room keeps its saved state through other rooms\' saves, and the restart counts every row once', async t => {
  for (const nth of [1, 2, 3]) {
    const dir = tempDir(t);
    let files = durable(dir);
    const fault = failing('daily_row', nth);
    const app = await setup(t, { store: files.store, recordHand: files.recordHand, roomError: () => {}, faultHook: p => fault.hook(p) });
    const s = await table(app, [['b:s1', 'B', 1], ['c:s1', 'C', 2]]);
    const peers = new Map([[s.hostId, s.host], ...s.guests.map(g => [g.id, g.peer] as const)]);
    s.host.send({ type: 'startHand', previousHandId: null });
    let live = await s.host.room(r => !!r.holdem);
    const handId = live.holdem!.id;
    // The first two actors fold: the hand settles at the second fold, whose copy fails.
    peers.get(live.holdem!.actorId!)!.send({ type: 'act', handId, revision: live.holdem!.revision, action: 'fold' });
    live = await s.host.room(r => r.holdem?.id === handId && r.holdem.revision > live.holdem!.revision);
    fault.arm();
    peers.get(live.holdem!.actorId!)!.send({ type: 'act', handId, revision: live.holdem!.revision, action: 'fold' });
    await sleep(150);
    assert.equal(fault.thrown, 1, 'failed at row ' + nth);
    assert.equal(assertNoPartialDaily(files, handId, 3), false, 'confirmed settlement kept, no partial rows');
    const stopped = JSON.stringify(files.store.load()!.rooms.find(r => r.hand?.id === handId));
    // Another room plays and saves the whole checkpoint many times.
    const x = await app.connect('x:s1');
    x.send({ type: 'create', nickname: 'X', game: 'holdem' });
    const other = await x.next('joined') as Joined;
    const y = await app.connect('y:s1');
    y.send({ type: 'join', code: other.room.code, nickname: 'Y' });
    await y.next('joined');
    for (let i = 0; i < 5; i++) { x.send({ type: 'sendChat', text: 'hi ' + i } as never); await sleep(10); }
    x.send({ type: 'requestSeat', seat: 0 }); await sleep(50);
    assert.equal(JSON.stringify(files.store.load()!.rooms.find(r => r.hand?.id === handId)), stopped, 'the stopped room is untouched by other saves');
    assert.ok(app.lobby.healthy());
    await app.close(); files.close();
    files = durable(dir);
    const again = await setup(t, { store: files.store, recordHand: files.recordHand, roomError: () => {} });
    const back = await reconnect(again, 'a:s1');
    const rows = back.joined.room.todayResults!.players;
    assert.deepEqual(rows.map(r => r.hands), [1, 1, 1], 'every participant counted once');
    assert.equal(rows.reduce((n, r) => n + r.netChips!, 0), 0);
    for (const r of rows) assert.equal(r.netChips, player(back.joined.room, r.playerId).stack! - 1000, 'daily = balance');
    assert.deepEqual([files.stats.compare('a', 'b').mine.netChips, files.stats.compare('a', 'c').friend.netChips, files.stats.compare('b', 'c').mine.netChips],
      ['a', 'c', 'b'].map(acc => rows.find(r => player(back.joined.room, r.playerId).nickname === acc.toUpperCase())!.netChips), 'statistics = daily');
    assert.ok(assertNoPartialDaily(files, handId, 3));
    await again.close(); files.close();
  }
});

// ---- Codex 7-1-1 r4 focused checks not covered above (formalised from docs/verification/7-1-1/codex/r4) -------

/** Resolves once `done()` holds (checked every 10 ms, at most 4 s): waits for an event, not a fixed time. */
async function until(done: () => boolean, what: string) {
  for (const end = Date.now() + 4000; !done(); await sleep(10)) if (Date.now() > end) throw new Error('timed out waiting for ' + what);
}
const exactNet = (row: { netChips?: number; netChipsText?: string }) => BigInt(row.netChipsText ?? row.netChips ?? 0);

for (const [point, nth] of [['daily_row', 2], ['daily_computed', 1], ['before_commit', 1]] as const) {
  test(`R4 existing today's results stay untouched when the copy fails at ${point}${nth > 1 ? ' #' + nth : ''}; the retry adds the hand once beyond the safe-integer range`, async t => {
    const dir = tempDir(t);
    const g = await owedSettlement(t, dir);
    const files = durable(dir);
    // Today's results already hold four hands per player, near the safe-integer edge.
    const MAX = BigInt(Number.MAX_SAFE_INTEGER), base = { [g.ids.a]: -MAX + 5n, [g.ids.b]: MAX - 5n };
    const delta = { [g.folder]: -10n, [g.folder === g.ids.a ? g.ids.b : g.ids.a]: 10n };
    const cp = files.store.load()!;
    cp.rooms[0].daily = { date: cp.rooms[0].daily!.date, players: [g.ids.a, g.ids.b].map((playerId, i) => ({ playerId, nickname: i ? 'B' : 'A', hands: 4, wins: 2, netChips: Number(base[playerId]) })) };
    files.store.save(cp);
    const baseline = structuredClone(cp.rooms[0].daily);
    const bad: string[] = [], save = files.store.save;
    files.store.save = c => {
      const r = c.rooms.find(x => x.hand?.id === g.handId);
      if (r && r.scoredHandId !== g.handId && JSON.stringify(r.daily) !== JSON.stringify(baseline)) bad.push('owed with changed rows');
      if (r && r.scoredHandId === g.handId && !r.daily!.players.every(p => p.hands === 5 && exactNet(p) === base[p.playerId] + delta[p.playerId])) bad.push('copied with wrong rows');
      save(c);
    };
    const fault = failing(point, nth);
    fault.arm();
    const app = await setup(t, { store: files.store, recordHand: files.recordHand, roomError: () => {}, faultHook: p => fault.hook(p) });
    assert.equal(fault.thrown, 1); fault.disarm();
    assert.deepEqual(files.store.load()!.rooms[0].daily, baseline, 'existing rows untouched');
    assert.notEqual(files.store.load()!.rooms[0].scoredHandId, g.handId);
    // Another room saves the whole checkpoint: this room keeps its last trustworthy rows.
    const x = await app.connect('x:s1'); x.send({ type: 'create', nickname: 'X', game: 'holdem' }); await x.next('joined');
    assert.deepEqual(files.store.load()!.rooms.find(r => r.hand?.id === g.handId)!.daily, baseline);
    const a = await reconnect(app, 'a:s1');
    assert.deepEqual(a.joined.room.todayResults!.players.map(r => [r.playerId, r.hands, exactNet(r)]),
      [g.ids.a, g.ids.b].map(id => [id, 5, base[id] + delta[id]]), 'one hand added, exact beyond 2^53');
    assert.equal(files.stats.compare('a', 'b').hands, 1);
    const again = await reconnect(app, 'a:s2');
    assert.deepEqual(again.joined.room.todayResults, a.joined.room.todayResults, 'never counted twice');
    assert.deepEqual(bad, [], 'every save: the old rows (owed) or all new rows (copied)');
    await app.close(); files.close();
  });
}

test('R4 the final checkpoint save failing after the statistics write stops the server once (onFatal), sends nothing and keeps the result owed; the restart completes it once', async t => {
  const dir = tempDir(t);
  const g = await owedSettlement(t, dir);
  let files = durable(dir), hold = true, broken = false, fatal = 0;
  const save = files.store.save;
  files.store.save = c => { if (broken && c.rooms.some(r => r.scoredHandId === g.handId)) throw new Error('final checkpoint disk error'); save(c); };
  const app = await setup(t, { store: files.store, recordHand: files.recordHand, onFatal: () => fatal++, roomError: () => {},
    faultHook: p => { if (hold && p === 'before_stats') throw new Error('hold the owed result at startup'); } });
  hold = false; broken = true;
  const peer = await app.connect('a:s1');
  peer.send({ type: 'currentRoom' });
  await until(() => fatal > 0, 'onFatal');
  assert.equal(fatal, 1); assert.equal(app.lobby.healthy(), false);
  assert.ok(!peer.queue.some(m => m.type === 'joined' || m.type === 'room'), 'nothing sent');
  const saved = files.store.load()!.rooms[0];
  assert.equal(saved.hand!.street, 'complete'); assert.notEqual(saved.scoredHandId, g.handId); assert.deepEqual(saved.daily!.players, []);
  assert.equal(files.stats.compare('a', 'b').hands, 1, 'the statistics write itself succeeded');
  await app.close(); files.close();
  files = durable(dir);
  const again = await setup(t, { store: files.store, recordHand: files.recordHand, roomError: () => {} });
  const { settledBefore, room } = await replayDifferently(again, g.handId, g.folder);
  assert.ok(settledBefore);
  assertOneResult(room, g.handId, files.stats, g.ids, { a: 1000, b: 1000 });
  await again.close(); files.close();
});

for (const mode of ['conflict', 'integrity'] as const) {
  test(`R4 a ${mode === 'conflict' ? 'different recorded result' : 'hand integrity failure'} met on the reconnect path stops the room before any room snapshot is sent; other rooms play`, async t => {
    const dir = tempDir(t);
    const g = await owedSettlement(t, dir);
    if (mode === 'conflict') {
      const foreign = new FriendStatsStore(join(dir, 'stats.sqlite'));
      foreign.record(g.handId, [{ accountId: 'a', netChips: 777, won: true }, { accountId: 'b', netChips: -777, won: false }]); foreign.close();
    }
    const files = durable(dir), before = structuredClone(files.store.load()!.rooms[0]);
    const errors: Array<Record<string, unknown>> = [];
    let startup = true;
    const app = await setup(t, { store: files.store, recordHand: files.recordHand, roomError: e => errors.push(e), faultHook: p => {
      if (startup && p === 'restore_reconcile') throw new Error('postpone the startup copy');
      if (!startup && mode === 'integrity' && p === 'daily_computed') throw new HandIntegrityError('integrity failure on reconnect');
    } });
    startup = false;
    const peer = await app.connect('a:s2');
    peer.send({ type: 'currentRoom' });
    assert.match((await peer.next('error') as ErrorMessage).message, /진행을 멈췄어요/);
    assert.equal(errors.at(-1)!.reason, 'integrity');
    const x = await app.connect('x:s1'); x.send({ type: 'create', nickname: 'X', game: 'holdem' }); await x.next('joined');
    assert.ok(app.lobby.healthy(), 'other rooms play');
    assert.ok(!peer.queue.some(m => m.type === 'joined' || m.type === 'room'), 'no snapshot of the stopped room');
    const saved = files.store.load()!.rooms.find(r => r.hand?.id === g.handId)!;
    assert.deepEqual(saved.daily, before.daily); assert.notEqual(saved.scoredHandId, g.handId);
    assert.equal(files.stats.compare('a', 'b').mine.netChips, mode === 'conflict' ? 777 : 0, 'the recorded result is never overwritten');
    await app.close(); files.close();
  });
}
