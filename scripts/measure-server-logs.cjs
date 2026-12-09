// LOCAL MEASUREMENT ONLY (7-2-3 FT-BUG-031; reusable by the 7-2-6 overall comparison). Server diagnostic log volume
// and cost of the real lobby with the production log sinks, in a child process whose stdout is a pipe (as on Railway).
// Nothing leaves 127.0.0.1; no database (in-memory lobby), per-run fake tokens, no Supabase.
//
//   node scripts/measure-server-logs.cjs --label 723 --versions before=.qa-web/logs-723/head,after=. [--order ABBA]
//        [--seconds 45] [--only game6-active,multiroom] [--env after:DEBUG_LOG=1]
//
// --versions name=sourceRoot,...  each root must contain apps/server/src (a `git archive HEAD apps packages` copy inside
//   this repository resolves node_modules and @boardgame/shared from the repository root).
// --order ABBA  per scene: A B B A (2 samples per version, crossed). AB = one sample each.
// --env name:KEY=VALUE[;KEY=VALUE]  extra environment for that version's child (e.g. debug logs on).
//
// Child = a copy of apps/server/src/index.ts wiring (serverConfig + seatEvents/gameTiming sinks + 60 s server_stats line),
// minus Supabase/SQLite: a local token table authorizes, rooms stay in memory. Lobby options added for load only:
// autoSeat, turn/next-hand/runout timing as scripts/measure-client-render.cjs, maxConnectionsPerIp (all bots share
// 127.0.0.1). Log sinks are the ones the version under test uses by default (no `diagnostic` override).
// Bots behave like RoomClient: app ping every 5 s with the token, check/call 300 ms after their turn (active scenes).
// Measured per sample: stdout lines/bytes per event and level, child CPU (process.cpuUsage), event loop delay
// (monitorEventLoopDelay, 10 ms resolution: mean/p99/max; on Windows timers tick at ~15.6 ms, so the mean is dominated by that
// granularity and only differences matter), event loop utilization (performance.eventLoopUtilization), RSS; accepted actions (distinct audioAction revisions) and
// completed hands seen by an observer bot, so logs can be normalized per action and per hand.
// Results: .qa-web/logs-723/server-<label>-<time>.json (local, not committed).
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { fork } = require('node:child_process');
const { parseArgs } = require('node:util');
const { pathToFileURL } = require('node:url');
if (process.env.NODE_ENV === 'production' || process.env.RAILWAY_ENVIRONMENT || process.env.CF_PAGES) throw new Error('Local measurement refuses to run in a deployed environment');
const root = path.resolve(__dirname, '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---- child: the server under test ------------------------------------------------------------------------------
async function child() {
  const src = path.resolve(process.argv[3]), timing = JSON.parse(process.argv[4]);
  const imp = rel => import(pathToFileURL(path.join(src, rel)).href);
  const { createAppServer } = await imp('apps/server/src/http.ts');
  const { attachLobby } = await imp('apps/server/src/lobby.ts');
  const { serverConfig } = await imp('apps/server/src/config.ts');
  const { logRecord } = await import('@boardgame/shared');
  const { monitorEventLoopDelay } = require('node:perf_hooks');
  const tokens = new Map();
  process.on('message', m => { if (m.type === 'tokens') for (const [t, id] of m.tokens) tokens.set(t, id); });
  const config = serverConfig({ ...process.env, PORT: '3000', HOST: '127.0.0.1' });
  const server = createAppServer(() => true, undefined, []);
  // Same sinks as apps/server/src/index.ts.
  const lobby = attachLobby(server, { ...config, authorize: async token => tokens.get(token) ?? null,
    gameTiming: config.gameTimingLog ? entry => console.info(JSON.stringify(entry)) : undefined,
    seatEvents: config.seatEventLog ? entry => (entry.level === 'error' ? console.error : console.info)(JSON.stringify(entry)) : undefined,
    autoSeat: true, maxConnectionsPerIp: 200, maxConnections: 400, ...timing });
  const metrics = setInterval(() => console.log(JSON.stringify(logRecord({ event: 'server_stats', ...lobby.stats(), memoryBytes: process.memoryUsage().rss }))), 60000);
  metrics.unref();
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const loop = monitorEventLoopDelay({ resolution: 10 });
  let cpu0, elu0, t0;
  process.on('message', m => {
    if (m.type === 'start') { loop.enable(); loop.reset(); cpu0 = process.cpuUsage(); elu0 = performance.eventLoopUtilization(); t0 = performance.now(); process.send({ type: 'started' }); }
    if (m.type === 'stop') {
      const now = process.cpuUsage(), cpu = { user: now.user - cpu0.user, system: now.system - cpu0.system }, wall = performance.now() - t0, elu = performance.eventLoopUtilization(elu0); loop.disable();
      process.send({ type: 'report', wallMs: wall, eventLoopUtilization: elu.utilization, cpuUserMs: cpu.user / 1000, cpuSystemMs: cpu.system / 1000, cpuPercent: 100 * (cpu.user + cpu.system) / 1000 / wall,
        loopMeanMs: loop.mean / 1e6, loopP99Ms: loop.percentile(99) / 1e6, loopMaxMs: loop.max / 1e6, rssMB: process.memoryUsage().rss / 1e6 });
    }
    if (m.type === 'exit') { clearInterval(metrics); lobby.close(); server.close(); setTimeout(() => process.exit(0), 200); }
  });
  process.send({ type: 'ready', port: server.address().port });
}

// ---- parent: bots, scenes, counting ----------------------------------------------------------------------------
class Bot {
  constructor(url, token, opts = {}) {
    this.url = url; this.token = token; this.acting = opts.acting ?? true; this.room = null; this.id = null; this.acted = new Set(); this.pingId = 0;
    this.observer = opts.observer; this.connect(null);
  }
  connect(entry) {
    const WebSocket = require(path.join(root, 'apps/server/node_modules/ws'));
    this.socket = new WebSocket(this.url);
    this.opened = new Promise((resolve, reject) => { this.socket.once('open', resolve); this.socket.once('error', reject); });
    this.socket.on('error', () => {});
    this.socket.on('message', data => {
      const m = JSON.parse(String(data));
      if (m.type === 'joined') { this.id = m.playerId; this.resume = { code: m.room.code, token: m.token }; this.startPing(); }
      if (m.type === 'joined' || m.type === 'room') { this.room = m.room; this.observer?.(m.room); this.maybeAct(); }
    });
    if (entry) this.opened.then(() => this.send(entry)).catch(() => {});
  }
  startPing() { clearInterval(this.ping); this.ping = setInterval(() => this.send({ type: 'ping', id: ++this.pingId }), 5000); }
  send(value) { if (this.socket.readyState === 1) this.socket.send(JSON.stringify({ ...value, accessToken: this.token })); }
  maybeAct() {
    const h = this.room?.holdem;
    if (!this.acting || !h || h.actorId !== this.id || !h.legal) return;
    const key = h.id + ':' + h.revision;
    if (this.acted.has(key)) return;
    this.acted.add(key); if (this.acted.size > 500) this.acted.clear();
    setTimeout(() => { if (this.acting && this.room?.holdem?.revision === h.revision) this.send({ type: 'act', handId: h.id, revision: h.revision, action: h.legal.canCheck ? 'check' : 'call' }); }, 300);
  }
  reconnect() { clearInterval(this.ping); this.socket.terminate(); this.connect({ type: 'resume', ...this.resume }); }
  async until(predicate, what, ms = 15000) {
    for (const end = Date.now() + ms; !predicate(this.room); await sleep(30)) if (Date.now() > end) throw new Error('bot timeout: ' + what);
    return this.room;
  }
  close() { clearInterval(this.ping); this.socket.terminate(); }
}

const SCENES = {
  lobby6: { desc: '6 members in a waiting room, no hand (heartbeat only)', rooms: 1, seated: 6, extra: 0, hand: false, acting: false },
  'game6-static': { desc: '6-player hand waiting on a turn, nobody acts', rooms: 1, seated: 6, extra: 0, hand: true, acting: false },
  'game6-active': { desc: '6 players check/call after 300 ms', rooms: 1, seated: 6, extra: 0, hand: true, acting: true },
  'game10-active': { desc: '10 players check/call after 300 ms', rooms: 1, seated: 10, extra: 0, hand: true, acting: true },
  spectator6: { desc: '6 active players + 4 spectators', rooms: 1, seated: 6, extra: 4, hand: true, acting: true },
  reconnect6: { desc: '6 active players, one resumes (terminate + resume) every 10 s', rooms: 1, seated: 6, extra: 0, hand: true, acting: true, reconnectEveryMs: 10000 },
  multiroom: { desc: '5 rooms x 6 active players', rooms: 5, seated: 6, extra: 0, hand: true, acting: true },
};

async function runScene(version, src, envExtra, scene, seconds) {
  const def = SCENES[scene];
  const timing = def.acting ? { turnMs: 20000, nextHandMs: 1500, runoutMs: 1500 } : { turnMs: 120000, nextHandMs: 600000 };
  const proc = fork(__filename, ['--child', src, JSON.stringify(timing)], { cwd: root, stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    env: { ...process.env, NODE_ENV: 'test', ...envExtra } });
  const counts = { lines: 0, bytes: 0, byEvent: {}, byLevel: {}, byStream: { stdout: 0, stderr: 0 } };
  let counting = false; const errText = [];
  const consume = stream => { let rest = ''; return chunk => {
    const text = rest + chunk.toString('utf8'); const parts = text.split('\n'); rest = parts.pop();
    if (!counting) return;
    for (const line of parts) {
      counts.lines++; counts.bytes += Buffer.byteLength(line) + 1; counts.byStream[stream]++;
      let e; try { e = JSON.parse(line); } catch { e = { event: '(non-json)' }; if (stream === 'stderr') errText.push(line.slice(0, 200)); }
      const k = e.event ?? '(no event)'; const slot = counts.byEvent[k] ??= { n: 0, bytes: 0 }; slot.n++; slot.bytes += Buffer.byteLength(line) + 1;
      counts.byLevel[e.level ?? '(none)'] = (counts.byLevel[e.level ?? '(none)'] ?? 0) + 1;
    }
  }; };
  proc.stdout.on('data', consume('stdout')); proc.stderr.on('data', consume('stderr'));
  const msg = type => new Promise(resolve => { const h = m => { if (m.type === type) { proc.off('message', h); resolve(m); } }; proc.on('message', h); });
  const { port } = await msg('ready');
  const url = `ws://127.0.0.1:${port}/lobby`;
  const bots = [], tokens = [];
  const progress = { actions: new Set(), hands: new Set() };
  const observe = room => { const h = room?.holdem; if (!h) return; if (h.audioAction) progress.actions.add(h.id + ':' + h.audioAction.revision); if (h.street === 'complete') progress.hands.add(h.id); };
  try {
    const members = def.seated + def.extra;
    for (let r = 0; r < def.rooms; r++) for (let i = 0; i < members; i++) {
      const token = 'fake-' + crypto.randomBytes(16).toString('hex');
      tokens.push([token, { accountId: crypto.randomUUID(), sessionId: crypto.randomUUID() }]);
    }
    proc.send({ type: 'tokens', tokens });
    await sleep(50);
    for (let r = 0; r < def.rooms; r++) {
      const roomBots = [];
      for (let i = 0; i < members; i++) roomBots.push(new Bot(url, tokens[r * members + i][0], { acting: def.acting && i < def.seated, observer: i === 0 ? observe : undefined }));
      bots.push(...roomBots);
      const host = roomBots[0]; await host.opened;
      host.send({ type: 'create', nickname: 'host' + r, game: 'holdem', maxPlayers: def.seated });
      const code = (await host.until(x => x?.code, 'create')).code;
      for (let i = 1; i < members; i++) { await roomBots[i].opened; roomBots[i].send({ type: 'join', code, nickname: `bot${r}-${i}` }); await sleep(20); }
      await host.until(x => x.players.length === members, 'joined');
      if (def.hand) { host.send({ type: 'startHand', previousHandId: null }); await host.until(x => !!x.holdem, 'hand'); }
    }
    await sleep(5000); // warm-up: first hand dealt, pings running
    counting = true; progress.actions.clear(); progress.hands.clear();
    proc.send({ type: 'start' }); await msg('started');
    let reconnects = 0, rr = setInterval(() => {}, 1e9);
    if (def.reconnectEveryMs) { clearInterval(rr); let next = 1; rr = setInterval(() => { bots[next % def.seated || 1].reconnect(); next++; reconnects++; }, def.reconnectEveryMs); }
    await sleep(seconds * 1000);
    clearInterval(rr);
    proc.send({ type: 'stop' }); const report = await msg('report');
    counting = false;
    return { version, scene, desc: def.desc, seconds, env: envExtra, ...report, log: counts, stderrSample: errText.slice(0, 5),
      acceptedActions: progress.actions.size, completedHands: progress.hands.size, reconnects,
      perMinute: { lines: counts.lines * 60 / seconds, bytes: counts.bytes * 60 / seconds },
      perAction: progress.actions.size ? { lines: counts.lines / progress.actions.size, bytes: counts.bytes / progress.actions.size } : null,
      perHand: progress.hands.size ? { lines: counts.lines / progress.hands.size, bytes: counts.bytes / progress.hands.size } : null };
  } finally {
    for (const b of bots) b.close();
    proc.send({ type: 'exit' }); await new Promise(r => { proc.once('exit', r); setTimeout(() => { proc.kill(); r(); }, 3000); });
  }
}

async function parent() {
  const { values: args } = parseArgs({ options: { label: { type: 'string', default: 'run' }, versions: { type: 'string' }, order: { type: 'string', default: 'ABBA' },
    seconds: { type: 'string', default: '45' }, only: { type: 'string' }, env: { type: 'string', multiple: true, default: [] }, summarize: { type: 'boolean', default: false } }, allowPositionals: true });
  if (args.summarize) return summarize(process.argv.slice(2).filter(a => a.endsWith('.json')));
  const versions = args.versions.split(',').map(v => { const [name, dir] = v.split('='); return { name, src: path.resolve(root, dir) }; });
  const envs = Object.fromEntries(args.env.map(e => { const [name, rest] = e.split(/:(.*)/s); return [name, Object.fromEntries(rest.split(';').map(kv => kv.split('=')))]; }));
  const scenes = args.only ? args.only.split(',') : Object.keys(SCENES);
  const order = args.order.split('').map(ch => versions[ch.charCodeAt(0) - 65]);
  const report = { label: args.label, startedAt: new Date().toISOString(), node: process.version, platform: `${process.platform} ${process.arch}`, versions: versions.map(v => ({ name: v.name, src: path.relative(root, v.src) || '.' })), order: args.order, runs: [] };
  for (const scene of scenes) for (const v of order) {
    const r = await runScene(v.name, v.src, envs[v.name] ?? {}, scene, Number(args.seconds));
    report.runs.push(r);
    console.log(`${scene.padEnd(14)} ${v.name.padEnd(7)} lines/min=${r.perMinute.lines.toFixed(0)} KB/min=${(r.perMinute.bytes / 1024).toFixed(1)} cpu=${r.cpuPercent.toFixed(2)}% elu=${(100*r.eventLoopUtilization).toFixed(2)}% loop mean/p99/max=${r.loopMeanMs.toFixed(1)}/${r.loopP99Ms.toFixed(1)}/${r.loopMaxMs.toFixed(1)}ms actions=${r.acceptedActions} hands=${r.completedHands} lines/action=${r.perAction?.lines.toFixed(2) ?? '-'}`);
  }
  fs.mkdirSync(path.join(root, '.qa-web/logs-723'), { recursive: true });
  const file = path.join(root, '.qa-web/logs-723', `server-${args.label}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(file, JSON.stringify(report, null, 1));
  console.log('saved', path.relative(root, file));
}

function summarize(files) {
  const runs = files.flatMap(f => JSON.parse(fs.readFileSync(f, 'utf8')).runs);
  const groups = {};
  for (const r of runs) (groups[r.scene] ??= {})[r.version] = [...((groups[r.scene] ?? {})[r.version] ?? []), r];
  const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
  const rows = ['| scene | version | n | lines/min | KB/min | CPU % | ELU % | loop mean/p99/max ms | actions/min | hands/min | lines/action | lines/hand | top events (lines/min) |', '|' + '---|'.repeat(13)];
  for (const [scene, byVersion] of Object.entries(groups)) for (const [version, rs] of Object.entries(byVersion)) {
    const per = k => mean(rs.map(k));
    const events = {}; for (const r of rs) for (const [e, v] of Object.entries(r.log.byEvent)) events[e] = (events[e] ?? 0) + v.n * 60 / r.seconds / rs.length;
    const top = Object.entries(events).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([e, n]) => `${e} ${n.toFixed(0)}`).join(', ');
    rows.push(`| ${scene} | ${version} | ${rs.length} | ${per(r => r.perMinute.lines).toFixed(0)} | ${(per(r => r.perMinute.bytes) / 1024).toFixed(1)} | ${per(r => r.cpuPercent).toFixed(2)} | ${per(r => 100 * r.eventLoopUtilization).toFixed(2)} | ${per(r => r.loopMeanMs).toFixed(1)}/${per(r => r.loopP99Ms).toFixed(1)}/${per(r => r.loopMaxMs).toFixed(1)} | ${per(r => r.acceptedActions * 60 / r.seconds).toFixed(0)} | ${per(r => r.completedHands * 60 / r.seconds).toFixed(1)} | ${rs.every(r => r.perAction) ? per(r => r.perAction.lines).toFixed(2) : '-'} | ${rs.every(r => r.perHand) ? per(r => r.perHand.lines).toFixed(1) : '-'} | ${top} |`);
  }
  console.log(rows.join('\n'));
}

if (process.argv[2] === '--child') child().catch(e => { process.stderr.write(String(e?.stack ?? e) + '\n'); process.exit(1); });
else parent().catch(e => { console.error(e); process.exitCode = 1; });
