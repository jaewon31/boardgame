// FT-BUG-027 (7-1-1 re-fix, Codex independent check R711-03): exact lifetime and daily net chip totals.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exactNetChips, netChipsWire, MAX_TABLE_CHIPS } from '@boardgame/shared';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FriendStatsStore, SUM_GROUP } from '../src/FriendStatsStore.ts';
import { memoryStore, player, reconnect, setup, table, type Joined } from './support/seat-harness.ts';

const MAX = Number.MAX_SAFE_INTEGER;
const BIG_MAX = BigInt(MAX);
/** Records `values` as hands between accounts a and b (b gets the opposite result). */
function storeWith(values: number[]) {
  const db = new FriendStatsStore(':memory:');
  values.forEach((v, i) => db.record('h' + i, [{ accountId: 'a', netChips: v, won: v > 0 }, { accountId: 'b', netChips: -v, won: v < 0 }]));
  return db;
}
const wire = <T>(v: T) => JSON.parse(JSON.stringify(v)) as T; // what a client receives

test('R711-03 repro: 91,000 hands of +/-99,999,999,999 add up exactly (Codex reproduction failed with ERR_OUT_OF_RANGE)', () => {
  const db = storeWith(Array(91_000).fill(99_999_999_999));
  try {
    const stats = wire(db.compare('a', 'b'));
    assert.equal(stats.hands, 91_000);
    assert.deepEqual(stats.mine, { wins: 91_000, netChipsText: '9099999999909000' });
    assert.deepEqual(stats.friend, { wins: 0, netChipsText: '-9099999999909000' });
    assert.equal(exactNetChips(stats.mine), 9_099_999_999_909_000n);
    assert.equal(exactNetChips(stats.friend), -9_099_999_999_909_000n);
    assert.ok(99_999_999_999 < MAX_TABLE_CHIPS, 'every single hand result is within the table limit');
  } finally { db.close(); }
});

test('lifetime totals: the safe integer boundary stays a number, one past it becomes exact text, both signs', () => {
  const cases: Array<[number[], bigint]> = [
    [[MAX], BIG_MAX], [[MAX, 1], BIG_MAX + 1n], [[-MAX], -BIG_MAX], [[-MAX, -1], -BIG_MAX - 1n],
    [[MAX, -MAX], 0n], [[MAX, MAX, -1], 2n * BIG_MAX - 1n], [[], 0n],
  ];
  for (const [values, expected] of cases) {
    const db = storeWith(values);
    try {
      const stats = wire(db.compare('a', 'b'));
      assert.equal(exactNetChips(stats.mine), expected, `mine ${values}`);
      assert.equal(exactNetChips(stats.friend), -expected, `friend ${values}`);
      const safe = expected >= -BIG_MAX && expected <= BIG_MAX;
      assert.equal('netChips' in stats.mine, safe, 'a number only when it is exact');
      assert.equal('netChipsText' in stats.mine, !safe, 'text only when a number cannot hold it');
      if (safe) assert.deepEqual(Object.keys(stats.mine).sort(), ['netChips', 'wins'], 'unchanged response within the safe range');
    } finally { db.close(); }
  }
});

test('lifetime totals beyond SQLite\'s 64-bit SUM are still exact (partial sums of at most 1,000 rows)', () => {
  // 1,100 × MAX_SAFE_INTEGER ≈ 9.9 × 10^18 > 2^63 − 1: one SQL SUM over all rows would raise "integer overflow".
  const db = storeWith(Array(1_100).fill(MAX));
  try {
    const stats = wire(db.compare('a', 'b'));
    assert.equal(stats.mine.netChipsText, (1_100n * BIG_MAX).toString());
    assert.equal(stats.friend.netChipsText, (-1_100n * BIG_MAX).toString());
    assert.ok(1_100n * BIG_MAX > 2n ** 63n - 1n);
  } finally { db.close(); }
});

/**
 * R711-R2-04: a statistics file whose rows carry the given rowids for account a (b's rows follow with positive
 * rowids). Written through record(); only the rowids are then moved, as a copied or hand-edited file may have.
 */
function storeWithRowids(dir: string, rowids: number[], value: (i: number) => number) {
  const path = join(dir, 'stats.sqlite');
  const db = new FriendStatsStore(path);
  rowids.forEach((_, i) => db.record('h' + i, [{ accountId: 'a', netChips: value(i), won: value(i) > 0 }, { accountId: 'b', netChips: -value(i), won: value(i) < 0 }]));
  db.close();
  const raw = new DatabaseSync(path);
  raw.exec('BEGIN');
  const base = 10n ** 15n; // out of the way of every target rowid
  rowids.forEach((_, i) => raw.prepare('UPDATE account_results SET rowid=? WHERE hand_id=? AND account_id=?').run(base + BigInt(i), 'h' + i, 'a'));
  rowids.forEach((_, i) => raw.prepare('UPDATE account_results SET rowid=? WHERE hand_id=? AND account_id=?').run(2n * base + BigInt(i), 'h' + i, 'b'));
  rowids.forEach((r, i) => raw.prepare('UPDATE account_results SET rowid=? WHERE hand_id=? AND account_id=?').run(r, 'h' + i, 'a'));
  raw.exec('COMMIT');
  // Every partial-sum group holds at most 1,000 of a's rows, whatever the sign of the rowids.
  const largest = raw.prepare(`SELECT max(n) n FROM (SELECT count(*) n FROM account_results a WHERE a.account_id='a' GROUP BY ${SUM_GROUP})`).get()!.n;
  raw.close();
  assert.ok(Number(largest) <= 1000, `largest group ${largest}`);
  return new FriendStatsStore(path);
}
test('R711-R2-04 negative, zero and positive rowids: each partial sum covers at most 1,000 rows, totals stay exact', t => {
  const dir = mkdtempSync(join(tmpdir(), 'tablemate-rowid-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cases: Array<[string, number[], (i: number) => number]> = [
    // Codex reproduction: rowids -550..549 put 1,100 rows into group 0 with truncating division → integer overflow.
    ['codex -550..549, all MAX_SAFE_INTEGER', Array.from({ length: 1_100 }, (_, i) => i - 550), () => MAX],
    // The full range around zero, both signs mixed, plus extreme rowids.
    ['-2,000..2,000 mixed signs', Array.from({ length: 4_001 }, (_, i) => i - 2_000), i => (i % 3 === 0 ? -MAX : MAX)],
    ['group edges -1000/-1001/-1/0/999/1000 and the 64-bit ends', [-1000, -1001, -1, 0, 999, 1000, -(2 ** 53), 2 ** 53], i => (i % 2 ? MAX : -MAX + i)],
  ];
  for (const [name, rowids, value] of cases) {
    const sub = mkdtempSync(join(dir, 'c'));
    const db = storeWithRowids(sub, rowids, value);
    try {
      const expected = rowids.reduce((s, _, i) => s + BigInt(value(i)), 0n);
      const stats = wire(db.compare('a', 'b'));
      assert.equal(stats.hands, rowids.length, name);
      assert.equal(exactNetChips(stats.mine), expected, name);
      assert.equal(exactNetChips(stats.friend), -expected, name);
      assert.equal(stats.mine.wins, rowids.filter((_, i) => value(i) > 0).length, name);
    } finally { db.close(); }
  }
});

test('wire form helpers: exact both ways, malformed text is ignored', () => {
  for (const v of [0n, 1n, -1n, BIG_MAX, BIG_MAX + 1n, -BIG_MAX - 1n, 10n ** 30n]) assert.equal(exactNetChips(wire(netChipsWire(v))), v);
  assert.equal(exactNetChips({ netChips: 5, netChipsText: 'x1' }), 5n);
  assert.equal(exactNetChips({ netChips: 2 ** 60 }), 0n, 'an unsafe number is never trusted');
});

test('today\'s results add exactly past the safe integer range (positive and negative), survive a restart and show the exact text', async t => {
  const store = memoryStore();
  const first = await setup(t, { store, nextHandMs: 40 });
  const s = await table(first);
  s.host.send({ type: 'startHand', previousHandId: null });
  const h1 = (await s.host.room(r => !!r.holdem)).holdem!;
  const peers = [s.host, s.guests[0].peer], ids = [s.hostId, s.guests[0].id];
  peers[ids.indexOf(h1.actorId!)].send({ type: 'act', handId: h1.id, revision: h1.revision, action: 'fold' });
  const live = await s.host.room(r => !!r.holdem && r.holdem.id !== h1.id && r.holdem.street !== 'complete', 3_000);
  const h2 = live.holdem!, folder = h2.actorId!, winner = ids.find(id => id !== folder)!;
  await first.close();
  // Older totals near the limit (a long day); the coming fold pushes both across it.
  const saved = structuredClone(store.saved!);
  const rows = saved.rooms[0].daily!.players;
  for (const row of rows) { row.netChips = row.playerId === winner ? MAX - 5 : -(MAX - 5); }
  const secondStore = memoryStore(saved);
  const second = await setup(t, { store: secondStore, nextHandMs: 60_000 });
  const a = await reconnect(second, 'a:s1'), b = await reconnect(second, 'b:s1');
  const before = Object.fromEntries(a.joined.room.holdem!.players.map(p => [p.id, p.stack + p.totalBet]));
  const [pa, pb] = [a.peer, b.peer], byId = { [s.hostId]: pa, [s.guests[0].id]: pb };
  byId[folder].send({ type: 'act', handId: h2.id, revision: a.joined.room.holdem!.revision, action: 'fold' });
  const done = await pa.room(r => r.holdem?.id === h2.id && r.holdem.street === 'complete');
  const delta = (id: string) => BigInt(player(done, id).stack! - before[id]);
  const today = Object.fromEntries(done.todayResults!.players.map(r => [r.playerId, r]));
  assert.ok(delta(winner) > 0n && delta(folder) < 0n);
  assert.equal(today[winner].netChipsText, (BIG_MAX - 5n + delta(winner)).toString());
  assert.equal(today[folder].netChipsText, (-(BIG_MAX - 5n) + delta(folder)).toString());
  assert.equal('netChips' in today[winner], false, 'never sent as a rounded number');
  // Kept exactly through a restart.
  await second.close();
  const third = await setup(t, { store: memoryStore(structuredClone(secondStore.saved!)) });
  const again = await reconnect(third, 'a:s1');
  const kept = again.joined.room.todayResults!.players.find(r => r.playerId === winner)!;
  assert.equal(exactNetChips(kept), BIG_MAX - 5n + delta(winner));
  void (a.joined as Joined);
});
