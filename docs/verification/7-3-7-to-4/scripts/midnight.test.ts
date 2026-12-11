// FT-TEST-015 (7-3-7 + 7-4): settlement and today's results across the KST day boundary. Verification only (product untouched).
// Run from the repo root: node --test docs/verification/7-3-7-to-4/scripts/midnight.test.ts
// Clock control as in the existing tests: t.mock.method(Date, 'now') in-process (friend-stats.test.ts), and for the real
// restart a Date.now offset preload (fake-clock.mjs) on the existing crash server (apps/server/test/support/crash-server.ts,
// as test/deep/process-restart.test.ts uses it). No midnight is waited for. Fake tokens only; temporary SQLite files.
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SqliteStateStore } from '../../../../apps/server/src/stateStore.ts';
import { FriendStatsStore } from '../../../../apps/server/src/FriendStatsStore.ts';
import { Peer, reconnect, setup, table, memoryStore, type App, type RoomMessage } from '../../../../apps/server/test/support/seat-harness.ts';

/** 2026-12-12 00:00:00 KST */
const MIDNIGHT = Date.UTC(2026, 11, 11, 15, 0, 0);
const DAY_BEFORE = '2026-12-11', DAY_AFTER = '2026-12-12';
const serverScript = fileURLToPath(new URL('../../../../apps/server/test/support/crash-server.ts', import.meta.url));
const fakeClock = pathToFileURL(fileURLToPath(new URL('./fake-clock.mjs', import.meta.url))).href;

/** The small blind (first to act heads-up) folds the running hand. Returns the settled room. */
async function foldHand(s: Awaited<ReturnType<typeof table>>, previousHandId: string | null) {
  s.host.send({ type: 'startHand', previousHandId });
  const live = await s.host.room(r => !!r.holdem && r.holdem.id !== previousHandId && r.holdem.street !== 'complete');
  return live.holdem!;
}
async function act(s: Awaited<ReturnType<typeof table>>, hand: { id: string; revision: number; actorId: string | null }, action: string) {
  const actor = hand.actorId === s.hostId ? s.host : s.guests[0].peer;
  actor.send({ type: 'act', handId: hand.id, revision: hand.revision, action });
  return await s.host.room(r => r.holdem?.id === hand.id && r.holdem.street === 'complete');
}
const rows = (room: RoomMessage['room']) => (room.todayResults?.players ?? []).map(p => ({ hands: p.hands, net: p.netChips })).sort((a, b) => (a.net ?? 0) - (b.net ?? 0));

test('M1 hand started 23:59:50 KST and settled 00:00:10: today\'s results belong to the new day; the previous day\'s hand stays out; each hand recorded once', async t => {
  let now = MIDNIGHT - 120_000; t.mock.method(Date, 'now', () => now);
  const recorded: string[] = [];
  const app = await setup(t, { store: memoryStore(), recordHand: id => { recorded.push(id); }, nextHandMs: 200 });
  const s = await table(app);
  // hand 1 entirely before midnight
  now = MIDNIGHT - 60_000;
  const h1 = await foldHand(s, null);
  const r1 = await act(s, h1, 'fold');
  assert.equal(r1.todayResults?.date, DAY_BEFORE);
  assert.deepEqual(rows(r1), [{ hands: 1, net: -10 }, { hands: 1, net: 10 }]);
  // hand 2 starts before midnight, settles after
  now = MIDNIGHT - 10_000; // the next hand starts automatically (nextHandMs 200 ms real time) at 23:59:50 KST
  const h2 = (await s.host.room(r => !!r.holdem && r.holdem.id !== h1.id && r.holdem.street !== 'complete', 3000)).holdem!;
  now = MIDNIGHT + 10_000;
  const r2 = await act(s, h2, 'fold');
  assert.equal(r2.todayResults?.date, DAY_AFTER, 'attributed to the day the result was copied (settlement time), not the start');
  assert.deepEqual(rows(r2), [{ hands: 1, net: -10 }, { hands: 1, net: 10 }], 'only hand 2 in the new day');
  assert.deepEqual(recorded, [h1.id, h2.id], 'each hand recorded once, none missing');
  assert.equal(r2.handReviewIndex?.length ?? r2.handReviews?.length, 2, 'both reviews kept across the boundary');
  // a reconnect after midnight sees the same new-day rows
  const again = await reconnect(app, 'b:s1');
  assert.equal(again.joined.room.todayResults?.date, DAY_AFTER);
  assert.deepEqual(rows(again.joined.room), rows(r2));
  t.diagnostic(`day before: ${JSON.stringify(rows(r1))} · day after: ${JSON.stringify(rows(r2))}`);
});

// ---------------------------------------------------------------------------- real process, restarts across the boundary
const servers = new WeakMap<TestContext, Array<() => Promise<void>>>();
function tempDir(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'tablemate-midnight-'));
  servers.set(t, []);
  t.after(async () => { for (const stop of servers.get(t)!) await stop(); if (process.env.KEEP_DATA === '1') console.log('kept', dir); else rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); });
  return dir;
}
async function start(t: TestContext, dir: string, fakeNow: number, crash?: { at: string; nth: number }) {
  const child = spawn(process.execPath, ['--import', fakeClock, serverScript], { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, FAKE_NOW: String(fakeNow),
    STATE_PATH: join(dir, 'state.sqlite'), STATS_PATH: join(dir, 'stats.sqlite'), CRASH_AT: crash?.at ?? 'none', CRASH_NTH: String(crash?.nth ?? 1), CRASH_ARMED: '0' } });
  const exited = once(child, 'exit') as Promise<[number | null]>;
  let output = '';
  child.stdout!.on('data', d => { output += d; }); child.stderr!.on('data', d => { output += d; });
  const peers: Peer[] = [];
  const stop = async () => { for (const p of peers) p.socket.terminate(); if (child.exitCode === null) { child.kill(); await exited; } };
  servers.get(t)!.push(stop);
  const port = await new Promise<number>((resolve, reject) => {
    const check = () => { const m = /\{"port":(\d+)\}/.exec(output); if (m) resolve(Number(m[1])); };
    child.stdout!.on('data', check);
    child.once('exit', code => reject(new Error(`server exited ${code}: ${output}`)));
  });
  const url = `ws://127.0.0.1:${port}/lobby`;
  const app = { lobby: undefined as never, close: stop,
    async connect(token: string) { const peer = new Peer(url); peer.token = token; peers.push(peer); await once(peer.socket, 'open'); return peer; } } as unknown as App;
  return { exited, output: () => output, stop, app, arm: () => { child.stdin!.write('arm\n'); } };
}
function read(dir: string) {
  const state = new SqliteStateStore(join(dir, 'state.sqlite')), stats = new FriendStatsStore(join(dir, 'stats.sqlite'));
  try { return { saved: state.load()!, stats: stats.compare('a', 'b') }; } finally { state.close(); stats.close(); }
}

test('M2 settlement confirmed 23:59:30, crash before the result copy, restart at ~00:00:10: result copied once at restart, today\'s results on the restart day', { timeout: 30_000 }, async t => {
  const dir = tempDir(t);
  const first = await start(t, dir, MIDNIGHT - 30_000, { at: 'checkpoint_saved', nth: 1 });
  const s = await table(first.app);
  const h = await foldHand(s, null);
  first.arm(); await new Promise(r => setTimeout(r, 50));
  (h.actorId === s.hostId ? s.host : s.guests[0].peer).send({ type: 'act', handId: h.id, revision: h.revision, action: 'fold' });
  assert.equal((await first.exited)[0], 70, 'killed right after the settlement was confirmed');
  const mid = read(dir);
  assert.equal(mid.saved.rooms[0].hand!.street, 'complete'); assert.notEqual(mid.saved.rooms[0].scoredHandId, h.id, 'result owed');
  assert.equal(mid.stats.hands, 0, 'not yet in statistics');
  const next = await start(t, dir, MIDNIGHT + 10_000);
  const a = await reconnect(next.app, 'a:s1');
  const today = a.joined.room.todayResults;
  await next.stop();
  const after = read(dir);
  assert.equal(after.saved.rooms[0].scoredHandId, h.id, 'copied once at restart');
  assert.equal(after.stats.hands, 1, 'statistics hold the hand once');
  assert.equal(after.saved.rooms[0].daily!.date, DAY_AFTER, 'the owed result goes to the day it is copied (restart day)');
  assert.equal(today?.date, DAY_AFTER);
  assert.deepEqual((today?.players ?? []).map(p => p.hands), [1, 1]);
  // further restarts never count it again
  const again = await start(t, dir, MIDNIGHT + 20_000); await reconnect(again.app, 'a:s1'); await again.stop();
  const final = read(dir); assert.equal(final.stats.hands, 1); assert.deepEqual(final.saved.rooms[0].daily!.players.map(p => p.hands), [1, 1]);
  t.diagnostic(`settled (confirmed) on ${DAY_BEFORE} ~23:59:30 KST, copied at restart ${DAY_AFTER} ~00:00:10 → daily.date ${after.saved.rooms[0].daily!.date}`);
});

test('M3 settled and recorded 23:59:30, restart at ~00:00:10: no duplicate, the previous day is not shown as today, next hand starts a new day', { timeout: 120_000 }, async t => {
  const dir = tempDir(t);
  const first = await start(t, dir, MIDNIGHT - 30_000);
  const s = await table(first.app);
  const h = await foldHand(s, null);
  const settled = await act(s, h, 'fold');
  assert.equal(settled.todayResults?.date, DAY_BEFORE);
  await first.stop();
  const next = await start(t, dir, MIDNIGHT + 10_000);
  const a = await reconnect(next.app, 'a:s1'), b = await reconnect(next.app, 'b:s1');
  assert.equal(a.joined.room.todayResults?.date, DAY_AFTER); assert.deepEqual(a.joined.room.todayResults?.players, [], 'yesterday is not today');
  // the next hand starts automatically after midnight (crash server nextHandMs 60 s of the shifted wall clock)
  const live = (await a.peer.room(r => !!r.holdem && r.holdem.id !== h.id && r.holdem.street !== 'complete', 90_000)).holdem!;
  (live.actorId === a.joined.playerId ? a.peer : b.peer).send({ type: 'act', handId: live.id, revision: live.revision, action: 'fold' });
  const done = await a.peer.room(r => r.holdem?.id === live.id && r.holdem.street === 'complete');
  assert.equal(done.todayResults?.date, DAY_AFTER); assert.deepEqual(done.todayResults!.players.map(p => p.hands).sort(), [1, 1]);
  await next.stop();
  const final = read(dir);
  assert.equal(final.stats.hands, 2, 'two hands, each once');
  assert.equal(final.stats.mine.netChips + final.stats.friend.netChips, 0, 'zero-sum');
});
