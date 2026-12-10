// 7-3-2 fault injection: each named mutation is applied to an ISOLATED COPY of the working tree (never to the
// product files), the auth test files run against that copy, and the tests that catch the mutation are recorded.
//   node docs/verification/7-3-2/scripts/fault-injection.mjs <copyRoot>
// <copyRoot> must contain apps/server (src, test), apps/mobile/src and packages/shared, with node_modules junctions.
// Result: docs/verification/7-3-2/results/impl/fault-injection.json (test names and counts only).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const copy = path.resolve(process.argv[2] ?? '');
if (!fs.existsSync(path.join(copy, 'apps/server/src/lobby.ts')) || path.resolve(copy) === repo) throw new Error('isolated copy required');
const LOBBY = 'apps/server/src/lobby.ts', CLIENT = 'apps/mobile/src/services/RoomClient.ts';
const TESTS = ['auth-validity', 'auth-recovery', 'auth-takeover-race', 'auth-client-episode', 'auth-client-recovery', 'auth-client-retry', 'auth-handover-lifetime']
  .map(n => `test/${n}.test.ts`)
  // 7-3-1 Codex R1 independent scenes (adapted for 7-3-2): they hold the replaced socket's transport OPEN, the only way to
  // observe a missing ownership check (otherwise the old socket's readyState already stops it). Copied into the copy.
  .concat(['../../docs/verification/7-3-2/scripts/codex-r1-independent-adapted.test.ts']);
const ADAPTED = 'docs/verification/7-3-2/scripts/codex-r1-independent-adapted.test.ts';

const MUTATIONS = [
  { id: 'M1', name: 'send-time validity check removed', file: LOBBY,
    from: "if (!AUTH_FREE_MESSAGES.has(message.type) && !roomDataAllowed(socket)) {", to: 'if (false) {' },
  { id: 'M2', name: 'a cache hit extends the validity', file: LOBBY,
    from: "          authCounters.cacheHit++;\n", to: "          authCounters.cacheHit++; auth.validUntil = monotonicNow() + authValidityMs;\n" },
  { id: 'M3', name: 'previous-connection ownership check removed (late answers of a replaced socket)', file: LOBBY, all: true,
    edits: [
      ["if(stopping || authRefused || socket.readyState!==WebSocket.OPEN || (membership && membership.member.socket!==socket)) { requestDone('stale_socket'); return; }",
        "if(stopping || authRefused || socket.readyState!==WebSocket.OPEN) { requestDone('stale_socket'); return; }"],
      ["if (auth.ended || authRefused || stopping || socket.readyState !== WebSocket.OPEN || !membership || membership.member.socket !== socket) return;",
        "if (auth.ended || authRefused || stopping || socket.readyState !== WebSocket.OPEN || !membership) return;"],
      ["      if (stopping || socket.readyState!==WebSocket.OPEN || authRefused) return;\n      if (membership && membership.member.socket !== socket) return;",
        "      if (stopping || socket.readyState!==WebSocket.OPEN || authRefused) return;"],
      ["    authStates.get(old)?.end('replaced');\n", "\n"],
    ] },
  { id: 'M4', name: 'no cancel when the last waiter of a shared RPC leaves', file: LOBBY,
    from: "    check.cancelled = true; authCounters.cancelled++;\n    if (check.home.get(check.token) === check) check.home.delete(check.token);\n    check.controller.abort();",
    to: "    return;" },
  { id: 'M5', name: "a stale shared check's cleanup deletes the newer check", file: LOBBY,
    from: "if (home.get(token) === check) home.delete(token); // never a newer check of the same token",
    to: "home.delete(token);" },
  { id: 'M6', name: 'recovery episode reset before the server confirms the return', file: CLIENT,
    from: "this.reauth = 'rejoining'; // the refresh is spent; the episode goes on until the server answers",
    to: "this.reauth = 'idle'; this.reauthEpisode++;" },
];

function run(label) {
  const started = Date.now();
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=spec', ...TESTS], { cwd: path.join(copy, 'apps/server'), encoding: 'utf8', timeout: 900_000, maxBuffer: 64 << 20 });
  const out = (r.stdout ?? '') + (r.stderr ?? '');
  const num = k => Number(out.match(new RegExp(`^ℹ ${k} (\\d+)`, 'm'))?.[1] ?? NaN);
  const failed = [...new Set(out.split('\n').filter(l => /^✖ /.test(l) && !/failing tests/.test(l)).map(l => l.replace(/^✖ /, '').replace(/ \(\d+(\.\d+)?ms\)$/, '')))];
  console.log(`${label}: tests ${num('tests')} pass ${num('pass')} fail ${num('fail')} (${Math.round((Date.now() - started) / 1000)} s)`);
  return { tests: num('tests'), pass: num('pass'), fail: num('fail'), failed, seconds: Math.round((Date.now() - started) / 1000) };
}

const original = new Map();
for (const f of [LOBBY, CLIENT]) {
  const source = fs.readFileSync(path.join(repo, f), 'utf8');
  fs.writeFileSync(path.join(copy, f), source); // the copy starts from the current working tree
  original.set(f, source);
}
fs.mkdirSync(path.dirname(path.join(copy, ADAPTED)), { recursive: true });
fs.copyFileSync(path.join(repo, ADAPTED), path.join(copy, ADAPTED));
const results = { startedAt: new Date().toISOString(), tests: TESTS, control: run('control'), mutations: [] };
// Detection = tests that fail under a mutation but passed in the control run (the control's known failures excluded).
const known = new Set(results.control.failed);
for (const m of MUTATIONS) {
  let source = original.get(m.file);
  for (const [from, to] of m.edits ?? [[m.from, m.to]]) {
    const n = source.split(from).length - 1;
    if (n !== 1) throw new Error(`${m.id}: anchor found ${n} times`);
    source = source.replace(from, to);
  }
  fs.writeFileSync(path.join(copy, m.file), source);
  try { const r = run(m.id), caught = r.failed.filter(f => !known.has(f)); results.mutations.push({ id: m.id, name: m.name, file: m.file, ...r, caught, detected: caught.length > 0 }); }
  finally { fs.writeFileSync(path.join(copy, m.file), original.get(m.file)); }
}
results.restored = [LOBBY, CLIENT].every(f => fs.readFileSync(path.join(copy, f), 'utf8') === original.get(f));
results.productUntouched = [LOBBY, CLIENT].every(f => fs.readFileSync(path.join(repo, f), 'utf8') === original.get(f));
fs.writeFileSync(path.join(repo, 'docs/verification/7-3-2/results/impl/fault-injection.json'), JSON.stringify(results, null, 1));
console.log('control known failures:', JSON.stringify(results.control.failed));
console.log(JSON.stringify(results.mutations.map(m => ({ id: m.id, newFailures: m.caught.length, detected: m.detected }))));
