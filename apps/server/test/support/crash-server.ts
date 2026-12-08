// R711-R2-01 test server process: real SQLite checkpoint and statistics files, killed at a chosen point.
// Started by settlement-commit.test.ts and the deep check test/deep/process-restart.test.ts. STATE_PATH /
// STATS_PATH: database files; CRASH_AT: a faultHook point; CRASH_NTH (default 1): exit at that point's n-th
// occurrence once armed; CRASH_ARMED=1: armed from the start (a crash during startup reconciliation).
// After "arm" arrives on stdin, the process exits at that point at once (no cleanup, no further writes), as a
// crash would. Prints {"port":…} when listening.
import type { AddressInfo } from 'node:net';
import { createAppServer } from '../../src/http.ts';
import { attachLobby } from '../../src/lobby.ts';
import { SqliteStateStore } from '../../src/stateStore.ts';
import { FriendStatsStore } from '../../src/FriendStatsStore.ts';
import { stubAuth } from './seat-harness.ts';

const state = new SqliteStateStore(process.env.STATE_PATH!), stats = new FriendStatsStore(process.env.STATS_PATH!);
let armed = process.env.CRASH_ARMED === '1', seen = 0;
const nth = Number(process.env.CRASH_NTH ?? 1);
process.stdin.on('data', data => { if (String(data).includes('arm')) armed = true; });
const server = createAppServer();
attachLobby(server, {
  authorize: stubAuth(), store: state, recordHand: (id, results) => stats.record(id, results),
  runoutMs: 5, riverSqueezeMs: 10, nextHandMs: 60_000, turnMs: 60_000, seatRetentionMs: 60_000, offlineGraceMs: 20, diagnostic: () => {},
  roomError: () => {}, onFatal: () => process.exit(1),
  faultHook: point => { if (armed && point === process.env.CRASH_AT && ++seen === nth) process.exit(70); },
});
server.listen(0, '127.0.0.1', () => console.log(JSON.stringify({ port: (server.address() as AddressInfo).port })));
