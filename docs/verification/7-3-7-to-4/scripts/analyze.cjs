// 7-3-7 + 7-4: per-segment analysis of a soak/six run (reads logs/<plan>-<label>/harness.jsonl + samples.json).
//   node docs/verification/7-3-7-to-4/scripts/analyze.cjs soak-run1 [> results/soak-run1-analysis.json]
// Close classification for 1013 "Authentication unavailable":
//   during_outage   : inside an injected auth outage window (approved policy D5: validity ran out during the outage, or a
//                     reconnect was refused while the service was down) -> expected
//   after_recovery  : within 16 s AFTER an outage ended (validity 15 s + margin) -> the AUTH-R1 finding
//   other           : anything else
'use strict';
const fs = require('node:fs'), path = require('node:path');
const name = process.argv[2]; if (!name) throw new Error('usage: analyze.cjs <plan-label>');
const dir = path.resolve(__dirname, '..', 'logs', name);
const lines = fs.readFileSync(path.join(dir, 'harness.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
const samples = JSON.parse(fs.readFileSync(path.join(dir, 'samples.json'), 'utf8'));
const events = lines.filter(l => l.type === 'event');
const segments = events.filter(e => e.kind === 'segment').map(e => ({ name: e.name, start: e.t }));
segments.forEach((s, i) => { s.end = segments[i + 1]?.start ?? Infinity; });
const segOf = t => segments.find(s => t >= s.start && t < s.end)?.name ?? 'before';
const outages = []; let open = null;
for (const e of events) { if (e.kind === 'fault_auth_outage') open = { start: e.t, ms: e.ms }; if (e.kind === 'fault_auth_outage_end' && open) { open.end = e.t; outages.push(open); open = null; } }
const closes = lines.filter(l => l.type === 'close');
const cls = c => {
  if (c.expected) return 'expected_scripted';
  if (c.code === 1013 && c.reason === 'Authentication unavailable') {
    if (outages.some(o => c.t >= o.start && c.t <= o.end)) return 'auth_1013_during_outage';
    const o = outages.find(o => c.t > o.end && c.t <= o.end + 16000); if (o) return 'auth_1013_after_recovery';
    return 'auth_1013_other';
  }
  return `other_${c.code}_${c.reason}`;
};
const closeSummary = {}; const afterRecovery = [];
for (const c of closes) { const k = cls(c); closeSummary[k] = (closeSummary[k] ?? 0) + 1; if (k === 'auth_1013_after_recovery') afterRecovery.push(c); }
const perOutage = outages.map(o => {
  const inside = closes.filter(c => !c.expected && c.code === 1013 && c.t >= o.start && c.t <= o.end);
  const after = closes.filter(c => !c.expected && c.code === 1013 && c.t > o.end && c.t <= o.end + 16000);
  return { outageMs: o.ms, startMin: Math.round(o.start / 600) / 100, closesDuring: inside.length, botsClosedDuring: new Set(inside.map(c => c.bot)).size,
    closesAfterRecovery: after.length, botsClosedAfterRecovery: new Set(after.map(c => c.bot)).size, lastCloseAfterEndMs: after.length ? Math.max(...after.map(c => c.t - o.end)) : 0 };
});
// per-segment game metrics
const hands = lines.filter(l => l.type === 'hand');
const errors = lines.filter(l => l.type === 'error');
const seg = {};
for (const s of segments) seg[s.name] = { minutes: s.end === Infinity ? null : Math.round((s.end - s.start) / 600) / 100, handsCompleted: 0, errors: {}, unexpectedCloses: 0 };
for (const h of hands) { const k = segOf(h.at); if (seg[k]) seg[k].handsCompleted++; }
for (const e of errors) { const k = segOf(e.at); if (seg[k]) { const m = `${e.after}:${e.code}:${e.message ?? ''}`; seg[k].errors[m] = (seg[k].errors[m] ?? 0) + 1; } }
for (const c of closes) if (!c.expected) { const k = segOf(c.t); if (seg[k]) seg[k].unexpectedCloses++; }
// resources per segment (non-GC samples)
const r1 = v => Math.round(v * 10) / 10, mb = v => r1(v / 1048576);
for (const s of segments) {
  const ss = samples.filter(x => !x.gc && x.at >= s.start && x.at < s.end); if (!ss.length) continue;
  const f = (k, g = x => x[k]) => { const v = ss.map(g); return { min: Math.min(...v), max: Math.max(...v), avg: r1(v.reduce((a, b) => a + b, 0) / v.length) }; };
  seg[s.name].resources = { n: ss.length, heapMB: (o => ({ min: mb(o.min), max: mb(o.max), avg: mb(o.avg) }))(f('heapUsed')), rssMB: (o => ({ min: mb(o.min), max: mb(o.max), avg: mb(o.avg) }))(f('rss')),
    cpuPct: f('cpuPct'), loopP99ms: f('loopP99'), loopMaxMs: f('loopMax'), connections: f(null, x => x.lobby.connections), rooms: f(null, x => x.lobby.rooms),
    liveTimeouts: ss[0].timers ? f(null, x => x.timers.liveTimeouts) : null, stateKB: f(null, x => r1(x.files.state / 1024)), statsKB: f(null, x => r1(x.files.stats / 1024)) };
}
const gc = samples.filter(x => x.gc).map(x => ({ label: x.label, atMin: Math.round(x.at / 600) / 100, heapMB: mb(x.heapUsed), rssMB: mb(x.rss), externalMB: mb(x.external), liveTimeouts: x.timers?.liveTimeouts, liveIntervals: x.timers?.liveIntervals, connections: x.lobby.connections, rooms: x.lobby.rooms, stateKB: r1(x.files.state / 1024), statsKB: r1(x.files.stats / 1024) }));
// heap trend in steady segments: linear fit of heapUsed (MB) per hour over non-GC samples
function slope(ss) { if (ss.length < 3) return null; const xs = ss.map(s => s.at / 3600000), ys = ss.map(s => s.heapUsed / 1048576); const mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length;
  let num = 0, den = 0; for (let i = 0; i < xs.length; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; } return r1(num / den); }
const trend = {}; for (const s of segments) { const ss = samples.filter(x => !x.gc && x.at >= s.start && x.at < s.end); trend[s.name] = { samples: ss.length, heapMBPerHour: slope(ss) }; }
// stalls / chip / dup from events
const kinds = {}; for (const e of events) kinds[e.kind] = (kinds[e.kind] ?? 0) + 1;
const out = { run: name, segments: seg, closeSummary, perOutage, afterRecoveryCloses: afterRecovery.map(c => ({ atMin: Math.round(c.t / 600) / 100, bot: c.bot })),
  gcSamples: gc, heapTrend: trend, eventKinds: kinds };
console.log(JSON.stringify(out, null, 1));
