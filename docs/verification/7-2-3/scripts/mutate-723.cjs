// 7-2-3 (FT-BUG-031) deliberate fault injection. Each mutation is applied to a fresh copy of the current sources under
// .qa-web/logs-723/mut (never to the working tree); the listed tests then run in that copy. A mutation is DETECTED when
// at least one test fails with the expected failure (ERR_ASSERTION unless `expect` says otherwise, e.g. M12's propagated
// logger error); a syntax error, timeout or cancellation never counts.
// MUTATIONS_FILE=<module exporting a list> runs another list (R723-C: mutations-723c.cjs); MUTATIONS_OUT sets the result file. Run from the repository root: node docs/verification/7-2-3/scripts/mutate-723.cjs
const fs = require('node:fs'), path = require('node:path'), { spawnSync } = require('node:child_process');
const root = process.cwd(), work = path.join(root, '.qa-web/logs-723/mut');
const COPY = ['apps/server/src', 'apps/server/test', 'apps/server/package.json', 'apps/mobile/src', 'apps/mobile/package.json', 'apps/mobile/test', 'packages/shared'];
const T = 'test/diagnostic-log-level.test.ts';
const MUTATIONS = process.env.MUTATIONS_FILE ? require(path.resolve(process.env.MUTATIONS_FILE)) : [
  { id: 'M1-level-check-removed', why: 'server debug event emitted without the level check',
    file: 'apps/server/src/lobby.ts', from: `if (debugLog) diagnostic(socket, 'ws_message_enqueued'`, to: `diagnostic(socket, 'ws_message_enqueued'`, tests: [T] },
  { id: 'M2-client-level-check-removed', why: 'client heartbeat chain logged without the level check',
    file: 'apps/mobile/src/services/RoomClient.ts', from: `if (this.debug) this.diagnostic('client_ping_queued'`, to: `this.diagnostic('client_ping_queued'`, tests: [T] },
  { id: 'M3-disabled-serialization-server', why: 'disabled debug entry serialized before the check',
    file: 'apps/server/src/lobby.ts', from: `if (debugLog) diagnostic(socket, 'ws_transport_ping', {}, 'debug');`,
    to: `void JSON.stringify({event: 'ws_transport_ping', serverId}); if (debugLog) diagnostic(socket, 'ws_transport_ping', {}, 'debug');`, tests: [T] },
  { id: 'M4-disabled-serialization-audio', why: 'audio trace line serialized even when debug is off',
    file: 'apps/mobile/src/services/diagnosticsLog.ts', from: `return (phase, sound) => { if (phase === 'error') console.warn(JSON.stringify({ event: 'game_audio', phase, sound })); };`,
    to: `return (phase, sound) => { const line = JSON.stringify({ event: 'game_audio', phase, sound }); if (phase === 'error') console.warn(line); };`, tests: [T] },
  { id: 'M5-outage-suppression-removed', why: 'every retry of an outage logged in full',
    file: 'apps/mobile/src/services/RoomClient.ts', from: `if (!routine && !fresh) { outage.suppressed++; return; }`, to: ``, tests: [T] },
  { id: 'M6-restore-dedupe-removed', why: 'client_board_restore reported on every identical restore (R71-12)',
    file: 'apps/mobile/src/services/cardPresentation.ts', from: `if (key !== this.restored) {`, to: `if (true) {`, tests: [T] },
  { id: 'M7-transport-timeout-log-removed', why: 'required heartbeat timeout warning removed',
    file: 'apps/server/src/lobby.ts', from: `diagnostic(socket, 'ws_transport_timeout', {pongAgeMs: Date.now() - transportTiming.get(socket)!.pongAt}, 'warn'); `, to: ``, tests: [T, 'test/connection-diagnostics.test.ts'] },
  { id: 'M8-room-error-log-removed', why: 'required room_error (FT-BUG-027 fault isolation) log removed',
    file: 'apps/server/src/lobby.ts', from: `(options.roomError ?? (e => console.error(JSON.stringify(e))))(entry);`, to: ``, tests: ['test/chip-limits.test.ts'] },
  { id: 'M9-rate-limit-not-warn', why: 'rate limit violation downgraded to info',
    file: 'apps/server/src/lobby.ts', from: `code === 'RATE_LIMITED' ? 'warn' : 'info'`, to: `'info'`, tests: [T] },
  { id: 'M10-fake-secret-server', why: 'access token (fake) written to a server log',
    file: 'apps/server/src/lobby.ts', from: `diagnostic(socket, 'ws_authenticated', {command: input.type});`, to: `diagnostic(socket, 'ws_authenticated', {command: input.type, reason: String(token)});`, tests: [T] },
  { id: 'M11-fake-secret-client', why: 'room token and code (fake) written to a client log',
    file: 'apps/mobile/src/services/RoomClient.ts', from: `this.diagnostic('client_joined');`, to: `this.diagnostic('client_joined', {reason: message.token + message.room.code});`, tests: [T] },
  { id: 'M12-logger-failure-propagates', why: 'a throwing client logger escapes into reconnect',
    file: 'apps/mobile/src/services/RoomClient.ts', from: `    catch { /* Logging must not affect reconnect or cleanup. */ }\n  }\n  /** Current outage`, to: `    catch (e) { throw e; }\n  }\n  /** Current outage`, tests: [T], expect: /Error: logger failed/ },
];
function fresh() {
  fs.rmSync(work, { recursive: true, force: true });
  for (const rel of COPY) fs.cpSync(path.join(root, rel), path.join(work, rel), { recursive: true });
  // ws for the copied server (same package as the real one).
  fs.symlinkSync(path.join(root, 'apps/server/node_modules'), path.join(work, 'apps/server/node_modules'), 'junction');
}
const results = [];
for (const m of MUTATIONS) {
  fresh();
  const file = path.join(work, m.file), raw = fs.readFileSync(file, 'utf8'), crlf = raw.includes('\r\n'), text = raw.replace(/\r\n/g, '\n');
  const count = text.split(m.from).length - 1;
  if (count !== 1) { results.push({ id: m.id, error: `pattern found ${count} times` }); continue; }
  const mutated = text.replace(m.from, () => m.to);
  fs.writeFileSync(file, crlf ? mutated.replace(/\n/g, '\r\n') : mutated);
  const run = spawnSync(process.execPath, ['--test', ...m.tests], { cwd: path.join(work, 'apps/server'), encoding: 'utf8', timeout: 300000 });
  const out = run.stdout + run.stderr, num = k => Number((out.match(new RegExp(`ℹ ${k} (\\d+)`)) ?? [])[1] ?? NaN);
  const failed = (out.match(/^✖ (?!failing tests).*$/gm) ?? []).filter((v, i, a) => a.indexOf(v) === i).slice(0, 4);
  results.push({ id: m.id, why: m.why, tests: m.tests, pass: num('pass'), fail: num('fail'), detected: num('fail') > 0 && (m.expect ?? /ERR_ASSERTION/).test(out) && !/SyntaxError|ERR_TEST_FAILURE.*timed out|cancelledByParent/.test(out), failed });
  console.log(`${m.id.padEnd(34)} ${results.at(-1).detected ? 'DETECTED' : 'MISSED  '} pass=${num('pass')} fail=${num('fail')} ${failed[0] ?? ''}`);
}
fs.rmSync(work, { recursive: true, force: true });
fs.writeFileSync(path.join(root, process.env.MUTATIONS_OUT ?? '.qa-web/logs-723/mutation-results.json'), JSON.stringify(results, null, 1));
console.log(`detected ${results.filter(r => r.detected).length}/${results.length}`);
