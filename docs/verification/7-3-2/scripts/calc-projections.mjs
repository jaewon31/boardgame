// 7-3-2 THEORETICAL projections (arithmetic only, nothing is measured here). Reads the measured baseline only to show
// the current per-connection rates next to the formulas; projected rows are never presented as measurements.
//
//   node docs/verification/7-3-2/scripts/calc-projections.mjs [baseline.json]
// Output: docs/verification/7-3-2/results/baseline/projections.json and a Markdown table on stdout.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, '../results/baseline');
const file = process.argv[2] ?? path.join(dir, 'baseline-run1.json');
const base = JSON.parse(fs.readFileSync(file, 'utf8'));
const scene = n => base.scenes.find(s => s.scene === n);
const r1 = v => Math.round(v * 10) / 10;

const N = [2, 6, 10, 20, 50, 100, 240];
const T = [5, 10, 15, 30, 60];
// Assumptions (stated, not measured):
//  - server-driven recheck starts at 2/3 of T (+ jitter, mean ignored): one RPC per connection every 2T/3 seconds
//  - cached requests need no RPC; a token change forces one RPC (Supabase access token default lifetime 3600 s →
//    about one new token per connection per hour while the app refreshes it; real refresh timing NOT verified)
//  - current (A): heartbeat 12/min per joined connection + every other request (measured rates per scene)
const recheckPerMin = t => 60 / (t * 2 / 3);
const tokenPerMin = 1 / 60;

const heartbeatPerConn = 12;
const measured = ['idle1', 'wait2', 'static6', 'active6', 'active10', 'active10spec10', 'multi5x6'].map(n => {
  const s = scene(n); if (!s || s.error) return { scene: n, missing: true };
  const conns = s.bots;
  return { scene: n, connections: conns, rpcPerMin: s.rpc.perMin, perConnPerMin: r1(s.rpc.perMin / conns),
    heartbeatPerMin: s.perMinByCategory.heartbeat ?? 0, gamePerMin: s.perMinByCategory.game ?? 0, otherPerMin: r1(s.rpc.perMin - (s.perMinByCategory.heartbeat ?? 0) - (s.perMinByCategory.game ?? 0)) };
});
const active6 = scene('active6'), activePerConn = active6 ? active6.rpc.perMin / active6.bots : null;

const projection = N.map(n => ({
  connections: n,
  currentHeartbeatOnly: n * heartbeatPerConn,
  currentActiveLike: activePerConn ? r1(n * activePerConn) : null, // scaled from measured active6 per-connection rate
  ...Object.fromEntries(T.map(t => ['T' + t, r1(n * (recheckPerMin(t) + tokenPerMin))])),
}));
// One-off events (RPC count per event, from code paths; not rates)
const events = {
  firstEntry: '2 per entry (currentRoom, then create/join: RoomClient.enter)',
  newToken: '1 per new token per connection (cache cannot be reused across tokens)',
  reconnect: '1 per reconnect (currentRoom); a failed reconnect during an outage repeats every retryMs = 1 s per client',
  sessionSwap: '1-2 (new device currentRoom/join; old device: next recheck → null)',
  outageRetry: 'current: per client about 1/s while reconnecting (each attempt one currentRoom RPC); with D: recheck retries per connection (interval to be set with 7-3-3)',
};
const out = { source: path.basename(file), assumptions: { recheckAt: '2/3 of T', tokenLifetimeS: 3600, heartbeatPerConnPerMin: heartbeatPerConn }, measured, projection, events };
fs.writeFileSync(path.join(dir, 'projections.json'), JSON.stringify(out, null, 1));
console.log('| 연결 | 현행 heartbeat만 | 현행 활성(active6 연결당 비율 환산) | ' + T.map(t => `T=${t}s`).join(' | ') + ' |');
console.log('|' + ' ---: |'.repeat(3 + T.length));
for (const p of projection) console.log(`| ${p.connections} | ${p.currentHeartbeatOnly} | ${p.currentActiveLike ?? '-'} | ` + T.map(t => p['T' + t]).join(' | ') + ' |');
