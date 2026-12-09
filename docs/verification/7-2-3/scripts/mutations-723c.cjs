// R723-C01/C02 fault injection (run with: MUTATIONS_FILE=docs/verification/7-2-3/scripts/mutations-723c.cjs
// MUTATIONS_OUT=.qa-web/logs-723/mutation-723c.json node docs/verification/7-2-3/scripts/mutate-723.cjs).
const T = 'test/diagnostic-outage-lifecycle.test.ts', R = 'apps/mobile/src/services/RoomClient.ts';
module.exports = [
  { id: 'C1-terminal-reset-removed', why: 'terminal disconnects (cancel, noRoom, 4001/4003, dispose) no longer end the outage',
    file: R, from: `    if (terminal) this.endOutage(terminal);\n`, to: ``, tests: [T] },
  { id: 'C1b-rejection-reset-removed', why: 'final rejection / AUTH_REQUIRED / SESSION_EXPIRED no longer end the outage',
    file: R, from: `        this.endOutage(message.code === 'AUTH_REQUIRED' ? 'auth_required' : message.code === 'SESSION_EXPIRED' ? 'session_expired' : 'rejected');\n`, to: ``, tests: [T] },
  { id: 'C2-new-cause-exception-removed', why: 'a new cause is suppressed like a repeat (count rule only)',
    file: R, from: `if (!routine && !fresh) { outage.suppressed++; return; }`, to: `if (!routine) { outage.suppressed++; return; }`, tests: [T] },
  { id: 'C3-previous-counters-reused', why: 'the ended outage stays current, so the next outage continues its counters',
    file: R, from: `    if (!outage) return;\n    this.outage = null;\n`, to: `    if (!outage) return;\n`, tests: [T] },
  { id: 'C4-stale-socket-ends-new-outage', why: 'an old socket\'s close is handled as current (no generation guard)',
    file: R, from: `      if (generation !== this.generation) return;\n      clearTimeout(this.timeout);\n      if(event.code===4003)`, to: `      clearTimeout(this.timeout);\n      if(event.code===4003)`, tests: [T] },
  // C5 (cause table unbounded) was removed with R723-R2-01: the string table no longer exists; the fixed bitset is
  // covered by R2-M2 (cap put back) and R2-M4 (state kept) in mutations-723r2.cjs.
];
