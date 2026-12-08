// Storage format pin (formalised from the Codex 7-1-1 r3 schema check, docs/verification/7-1-1/codex/r3/schema-check.mjs).
// The checkpoint and statistics files outlive every server version: a schema or checkpoint version change must be a
// deliberate, reviewed migration (AGENTS.md: compatibility with existing data), never a side effect. If this test
// fails because of an intended change, update the baseline together with the migration and its compatibility test.
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SqliteStateStore } from '../src/stateStore.ts';
import { FriendStatsStore } from '../src/FriendStatsStore.ts';
import { memoryStore, setup, table } from './support/seat-harness.ts';

const SCHEMA_QUERY = "SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name";
function schemaOf(t: TestContext, create: (path: string) => { close(): void }) {
  const dir = mkdtempSync(join(tmpdir(), 'tablemate-format-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'db.sqlite');
  create(path).close();
  const db = new DatabaseSync(path);
  try { return db.prepare(SCHEMA_QUERY).all().map(row => ({ ...row })); } finally { db.close(); }
}

test('statistics database schema is unchanged (stats.sqlite)', t => {
  assert.deepEqual(schemaOf(t, path => new FriendStatsStore(path)), [
    { type: 'table', name: 'account_results', sql: 'CREATE TABLE account_results(hand_id TEXT NOT NULL REFERENCES recorded_hands(id),account_id TEXT NOT NULL,net_chips INTEGER NOT NULL,won INTEGER NOT NULL CHECK(won IN(0,1)),PRIMARY KEY(hand_id,account_id))' },
    { type: 'table', name: 'recorded_hands', sql: 'CREATE TABLE recorded_hands(id TEXT PRIMARY KEY)' },
    { type: 'index', name: 'result_account', sql: 'CREATE INDEX result_account ON account_results(account_id,hand_id)' },
  ]);
});

test('checkpoint database schema is unchanged (boardgame.sqlite)', t => {
  assert.deepEqual(schemaOf(t, path => new SqliteStateStore(path)), [
    { type: 'table', name: 'checkpoint', sql: 'CREATE TABLE checkpoint (id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL)' },
  ]);
});

test('a saved checkpoint keeps format version 1 and its hand checkpoint version 1', async t => {
  const store = memoryStore();
  const app = await setup(t, { store });
  const s = await table(app);
  s.host.send({ type: 'startHand', previousHandId: null });
  await s.host.room(r => !!r.holdem);
  const saved = store.load()!;
  assert.equal(saved.version, 1);
  assert.equal(saved.rooms[0].hand?.version, 1);
});
