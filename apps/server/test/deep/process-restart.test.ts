// Deep check (manual, not part of `npm test`): real server processes killed at every settlement boundary and
// restarted from the same SQLite files. Formalised from the Codex 7-1-1 r3/r4 independent checks
// (docs/verification/7-1-1/codex/r3/process-independent.test.mjs, crash-independent.mjs, audit-process-results.mjs).
// The product suite (settlement-commit.test.ts) simulates the same boundaries in-process and kills one real
// process; this check kills a real process (process.exit, no cleanup) at each of the seven boundaries, crashes
// repeatedly during startup reconciliation, and restarts several times to show the result is recorded once.
//
//   node --test apps/server/test/deep/process-restart.test.ts        (KEEP_DATA=1 keeps the temporary files)
//
// Scenario (as Codex): A and B with 1,000 chips, A holds an approved 100-chip rebuy, A (small blind) folds.
// Before the settlement is saved the restart plays a different line (A calls, B folds: A +20); after it is
// saved a different action is refused (A -10). Every copy must agree: balances (2,100 with the rebuy),
// payouts and refunds, review, today's results and friend statistics, with the hand counted exactly once.
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SqliteStateStore } from '../../src/stateStore.ts';
import { FriendStatsStore } from '../../src/FriendStatsStore.ts';
import { Peer, reconnect, table, type App } from '../support/seat-harness.ts';

const serverScript = fileURLToPath(new URL('../support/crash-server.ts', import.meta.url));
/** Codex boundary name → product fault point and its occurrence after arming. */
const BOUNDARIES = {
  before_confirm: ['checkpoint_saving', 1], after_confirm: ['checkpoint_saved', 1],
  before_stats: ['before_stats', 1], after_stats: ['stats_recorded', 1], daily_mid: ['daily_row', 2],
  before_final: ['checkpoint_saving', 2], after_final: ['checkpoint_saved', 2],
} as const;

/** Servers started by each test. Cleanup stops them all before removing the folder: on Windows a running server
 *  holds the SQLite files open, and t.after hooks run in registration order (the folder's hook comes first). */
const servers = new WeakMap<TestContext, Array<() => Promise<void>>>();
function tempDir(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'tablemate-process-'));
  servers.set(t, []);
  t.after(async () => {
    for (const stop of servers.get(t)!) await stop();
    if (process.env.KEEP_DATA === '1') console.log('kept', dir); else rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  });
  return dir;
}
async function start(t: TestContext, dir: string, crash?: { at: string; nth: number; armed?: boolean }) {
  const child = spawn(process.execPath, [serverScript], { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env,
    STATE_PATH: join(dir, 'state.sqlite'), STATS_PATH: join(dir, 'stats.sqlite'),
    CRASH_AT: crash?.at ?? 'none', CRASH_NTH: String(crash?.nth ?? 1), CRASH_ARMED: crash?.armed ? '1' : '0' } });
  const exited = once(child, 'exit') as Promise<[number | null]>;
  let output = '';
  child.stdout!.on('data', d => { output += d; }); child.stderr!.on('data', d => { output += d; });
  const peers: Peer[] = [];
  const stop = async () => { for (const p of peers) p.socket.terminate(); if (child.exitCode === null) { child.kill(); await exited; } };
  servers.get(t)!.push(stop);
  if (crash?.armed) return { exited, output: () => output, stop, app: undefined as unknown as App };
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
/** The exit code, or 'not killed' when the crash point was not reached within 10 s (fails fast instead of hanging).
 *  The limit timer is cleared on both outcomes; on 'not killed' the test's t.after still stops the child. */
function exitCode(p: { exited: Promise<[number | null]> }) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<string>(resolve => { timer = setTimeout(() => resolve('not killed'), 10_000); });
  return Promise.race([p.exited.then(([code]) => code), limit]).finally(() => clearTimeout(timer));
}
function read(dir: string) {
  const state = new SqliteStateStore(join(dir, 'state.sqlite')), stats = new FriendStatsStore(join(dir, 'stats.sqlite'));
  try { return { saved: state.load()!, stats: stats.compare('a', 'b') }; } finally { state.close(); stats.close(); }
}
/** Every saved copy shows one result for `handId`: `delta` = chips won by A (B lost the same). */
function agree(dir: string, handId: string, ids: { a: string; b: string }, delta: number) {
  const { saved, stats } = read(dir), room = saved.rooms[0], hand = room.hand!;
  assert.equal(hand.id, handId); assert.equal(hand.street, 'complete'); assert.equal(room.scoredHandId, handId, 'result copied');
  assert.equal(room.players.reduce((s, p) => s + p.stack + (p.pendingRebuy ?? 0), 0), 2100, 'chips incl. the rebuy');
  assert.equal(stats.hands, 1, 'statistics hold the hand once');
  // Payouts and refunds (as Codex audit-process-results): one winner, exact pot and uncalled refund.
  const winner = delta > 0 ? 'a' : 'b';
  assert.equal(hand.payouts.length, 1); assert.equal(room.handAccounts![hand.payouts[0].playerId], winner);
  assert.equal(hand.payouts[0].amount, delta > 0 ? 40 : 20); assert.equal(hand.pots.reduce((s, p) => s + p.amount, 0), hand.payouts[0].amount);
  assert.equal(hand.refunds.reduce((s, p) => s + p.amount, 0), delta > 0 ? 0 : 10);
  for (const [account, id, net, line] of [['a', ids.a, delta, stats.mine], ['b', ids.b, -delta, stats.friend]] as const) {
    assert.equal(room.players.find(p => p.id === id)!.stack, (account === 'a' ? 1100 : 1000) + net, account + ' balance');
    assert.equal(line.netChips, net, account + ' statistics');
    const daily = room.daily!.players.find(r => r.playerId === id)!;
    assert.deepEqual([daily.hands, daily.netChips, daily.wins], [1, net, net > 0 ? 1 : 0], account + ' today\'s results');
    const review = room.reviews!.find(r => r.public.hand.id === handId)!;
    assert.equal(review.public.netChips![id], net, account + ' review');
  }
}
/** A (host, small blind) holds a 100-chip rebuy; the process is armed, then A folds. Returns the hand. */
async function foldArmed(first: Awaited<ReturnType<typeof start>>) {
  const s = await table(first.app);
  const ids = { a: s.hostId, b: s.guests[0].id };
  s.host.send({ type: 'startHand', previousHandId: null });
  await s.host.room(r => !!r.holdem);
  s.host.send({ type: 'requestRebuy', amount: 100 });
  const live = await s.host.room(r => r.players.find(p => p.id === ids.a)?.pendingChips === 100);
  const hand = live.holdem!;
  assert.equal(hand.actorId, ids.a, 'A acts first');
  s.host.clear(); s.guests[0].peer.clear();
  first.arm!();
  await new Promise(resolve => setTimeout(resolve, 50));
  s.host.send({ type: 'act', handId: hand.id, revision: hand.revision, action: 'fold' });
  return { s, ids, hand };
}

for (const [name, [at, nth]] of Object.entries(BOUNDARIES)) {
  test(`real process killed at ${name} (${at} #${nth}); restarts agree on one result`, { timeout: 30_000 }, async t => {
    const dir = tempDir(t);
    const first = await start(t, dir, { at, nth });
    const { s, ids, hand } = await foldArmed(first);
    assert.equal(await exitCode(first), 70, 'killed at the boundary: ' + first.output().slice(-300));
    assert.ok(![...s.host.queue, ...s.guests[0].peer.queue].some(m => m.type === 'room' && m.room.holdem?.street === 'complete'), 'no result sent before it was final');
    const confirmed = name !== 'before_confirm';
    assert.equal(read(dir).saved.rooms[0].hand!.street === 'complete', confirmed, 'saved settlement exactly from after_confirm on');
    // Restart: a different line before the settlement was saved; a refused action after.
    const next = await start(t, dir);
    const a = await reconnect(next.app, 'a:s1'), b = await reconnect(next.app, 'b:s1');
    let delta = -10;
    if (!confirmed) {
      a.peer.send({ type: 'act', handId: hand.id, revision: a.joined.room.holdem!.revision, action: 'call' });
      const r = await a.peer.room(r => r.holdem?.actorId === ids.b);
      b.peer.send({ type: 'act', handId: hand.id, revision: r.holdem!.revision, action: 'fold' });
      await a.peer.room(r => r.holdem?.street === 'complete');
      delta = 20;
    } else {
      assert.equal(a.joined.room.holdem!.street, 'complete');
      a.peer.send({ type: 'act', handId: hand.id, revision: a.joined.room.holdem!.revision, action: 'call' });
      await a.peer.next('error');
    }
    await next.stop();
    agree(dir, hand.id, ids, delta);
    // Further restarts never count it again.
    for (let i = 0; i < 2; i++) {
      const again = await start(t, dir);
      await reconnect(again.app, 'a:s1'); await reconnect(again.app, 'b:s1');
      await again.stop();
      agree(dir, hand.id, ids, delta);
    }
  });
}

test('real process killed repeatedly during startup reconciliation, then a clean start records the result once', { timeout: 30_000 }, async t => {
  const dir = tempDir(t);
  const first = await start(t, dir, { at: 'checkpoint_saved', nth: 1 });
  const { ids, hand } = await foldArmed(first);
  assert.equal(await exitCode(first), 70);
  // At startup the result is copied first and the room saved once: the final save is the first save there.
  for (const [name, at, nth] of [['before_stats', 'before_stats', 1], ['after_stats', 'stats_recorded', 1], ['daily_mid', 'daily_row', 2], ['before_final', 'checkpoint_saving', 1]] as const) {
    const boot = await start(t, dir, { at, nth, armed: true });
    assert.equal(await exitCode(boot), 70, 'killed during startup at ' + name + ': ' + boot.output().slice(-300));
  }
  const good = await start(t, dir);
  await reconnect(good.app, 'a:s1'); await reconnect(good.app, 'b:s1');
  await good.stop();
  agree(dir, hand.id, ids, -10);
});
