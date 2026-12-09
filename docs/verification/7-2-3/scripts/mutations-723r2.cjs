// R723-R2-01/02 fault injection (run from the repository root with: MUTATIONS_FILE=docs/verification/7-2-3/scripts/mutations-723r2.cjs
// MUTATIONS_OUT=.qa-web/logs-723/mutation-723r2.json node docs/verification/7-2-3/scripts/mutate-723.cjs).
const T = 'test/diagnostic-outage-lifecycle.test.ts', R = 'apps/mobile/src/services/RoomClient.ts';
module.exports = [
  { id: 'R2-M1-first-cause-output-removed', why: 'a new important cause is suppressed like a repeat (attempt rule only)',
    file: R, from: `if (!routine && !fresh) { outage.suppressed++; return; }`, to: `if (!routine) { outage.suppressed++; return; }`, tests: [T] },
  { id: 'R2-M2-storage-full-suppresses-warn', why: 'a 16-cause cap is put back: once 16 causes are seen, a new WARN is treated as a repeat',
    file: R, from: `const fresh = (outage.seen[word] & mask) === 0;`, to: `const fresh = (outage.seen[word] & mask) === 0 && outage.causes < 16;`, tests: [T] },
  { id: 'R2-M3-stale-event-enters-cause-set', why: 'stale-socket lines are tracked as current causes (no stale exclusion)',
    file: R, from: `if (detail.stale) { if (!routine) return; } // an earlier socket: read the attempt rule, change nothing\n        else {`, to: `{`, tests: [T] },
  { id: 'R2-M4-cause-state-kept-after-outage', why: 'the cause bitset survives the end of an outage (next outage reuses it)',
    file: R, from: `causes: 0, seen: new Uint32Array(OUTAGE_CAUSE_WORDS) };`, to: `causes: 0, seen: ((this as any).keptSeen ??= new Uint32Array(OUTAGE_CAUSE_WORDS)) };`, tests: [T] },
];
