// LOCAL MEASUREMENT ONLY (7-2-6). Runs the existing harnesses, unmodified, against the isolated copies made by
// prepare-versions.cjs, in ABBA order (before, after, after, before), one process per step, sequentially:
//   client  scripts/measure-client-render.cjs --audio --logs --src <copy>   login, home, lobby, game6-static, game6-active, game10-active
//   client  scripts/measure-client-render.cjs --audio --src <copy> --only game6-active   (x1 and CPU x4)
//   server  <copy>/docs/verification/7-2-4/scripts/measure-persist-broadcast.cjs scenes --only s1x6,s5x6 (real SQLite, the copy's server)
// then the 7-2-3 server log harness (its own ABBA over both copies) and the regression/lifecycle steps.
// Each step's console output goes to .qa-web/v726/logs/<step>.txt; the list of steps (exit code, seconds, result files) to .qa-web/v726/runs.json.
//   node docs/verification/7-2-6/scripts/run-726.cjs [--phase abba|logs|regression|all] [--seconds 25]
'use strict';
const fs = require('node:fs'), path = require('node:path'), { spawnSync } = require('node:child_process');
const repo = path.resolve(__dirname, '../../../..'), base = path.join(repo, '.qa-web/v726'), logs = path.join(base, 'logs');
fs.mkdirSync(logs, { recursive: true });
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const phase = arg('phase', 'all'), sec = arg('seconds', '25');
const runsFile = path.join(base, 'runs.json'), runs = fs.existsSync(runsFile) ? JSON.parse(fs.readFileSync(runsFile, 'utf8')) : [];
const copy = v => `.qa-web/v726/${v}`;
function step(name, args, meta) {
  const t = Date.now(); console.log(new Date().toISOString(), 'start', name);
  const r = spawnSync(process.execPath, args, { cwd: repo, encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, DEBUG_LOG: '', GAME_TIMING_LOG: '' } });
  const out = (r.stdout ?? '') + (r.stderr ? '\n--- stderr ---\n' + r.stderr : '');
  fs.writeFileSync(path.join(logs, name + '.txt'), out);
  const saved = [...out.matchAll(/^saved (.+)$/gm)].map(m => m[1].trim());
  runs.push({ name, ...meta, exit: r.status, seconds: Math.round((Date.now() - t) / 1000), saved: saved.map(s => path.isAbsolute(s) ? path.relative(repo, s) : s).map(s => s.split(path.sep).join('/'))
    // the 7-2-4 harness prints paths relative to its own root (the copy)
    .map(s => !fs.existsSync(path.join(repo, s)) && meta.version ? `${copy(meta.version)}/${s}` : s) });
  fs.writeFileSync(runsFile, JSON.stringify(runs, null, 1));
  console.log(new Date().toISOString(), 'done', name, 'exit', r.status, saved.join(' '));
}
const ABBA = [['before', 'A1'], ['after', 'B1'], ['after', 'B2'], ['before', 'A2']];
if (phase === 'abba' || phase === 'all') for (const [v, slot] of ABBA) {
  step(`client-${v}-${slot}`, ['scripts/measure-client-render.cjs', '--audio', '--logs', '--src', copy(v), '--label', `726-${v}-${slot}`, '--reps', '1', '--seconds', sec,
    '--only', 'login,home,lobby,game6-static,game6-active,game10-active'], { kind: 'client', version: v, slot });
  step(`throttle-${v}-${slot}`, ['scripts/measure-client-render.cjs', '--audio', '--src', copy(v), '--label', `726t-${v}-${slot}`, '--reps', '1', '--seconds', sec, '--only', 'game6-active', '--throttle', '4'],
    { kind: 'throttle', version: v, slot });
  step(`server-${v}-${slot}`, [`${copy(v)}/docs/verification/7-2-4/scripts/measure-persist-broadcast.cjs`, 'scenes', '--only', 's1x6,s5x6', '--samples', '1', '--seconds', '40', '--label', `726-${v}-${slot}`],
    { kind: 'server', version: v, slot });
}
// Follow-up (run after the first pass): the same server scenes with the 7-2-4 harness instrumentation off (--mode off), ABBA,
// to check whether a CPU difference seen with instrumentation on is the product or the wrappers.
if (phase === 'serveroff') for (const [v, slot] of ABBA)
  step(`serveroff-${v}-${slot}`, [`${copy(v)}/docs/verification/7-2-4/scripts/measure-persist-broadcast.cjs`, 'scenes', '--only', 's1x6,s5x6', '--samples', '1', '--seconds', '40', '--mode', 'off', '--label', `726off-${v}-${slot}`],
    { kind: 'serveroff', version: v, slot });
if (phase === 'logs' || phase === 'all')
  step('serverlogs-abba', ['scripts/measure-server-logs.cjs', '--label', '726', '--versions', `before=${copy('before')},after=${copy('after')}`, '--order', 'ABBA', '--seconds', '40', '--only', 'game6-active,multiroom'], { kind: 'serverlogs' });
if (phase === 'regression' || phase === 'all') {
  step('reg-scenes-after', ['scripts/measure-client-render.cjs', '--audio', '--logs', '--src', copy('after'), '--label', '726reg-after', '--reps', '1', '--seconds', '20',
    '--only', 'midjoin6,reconnect6,disconnected6,game6-active-muted,spectator6-active'], { kind: 'regression', version: 'after' });
  for (const v of ['before', 'after']) step(`life-${v}`, ['scripts/measure-client-render.cjs', '--audio', '--lifecycle', '--src', copy(v), '--label', `726life-${v}`], { kind: 'lifecycle', version: v });
  step('outage-after', ['scripts/measure-client-render.cjs', '--logs', '--outage-lifecycle', '--src', copy('after'), '--label', '726outage-after'], { kind: 'outage', version: 'after' });
}
console.log('all steps done');
