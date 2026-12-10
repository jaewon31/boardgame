// 7-3-2 LOCAL MEASUREMENT ONLY — baseline auth RPC volume and latency of the CURRENT source (no cache exists).
// Product code is NOT modified. Server: auth-server-child.mjs (real lobby + real accountSessionVerifier, virtual auth
// service behind globalThis.fetch). Clients: the real app RoomClient (apps/mobile/src/services/RoomClient.ts) with its
// production timing (heartbeat 5 s, timeout 15 s, retry 1 s), so heartbeat/reconnect/AUTH_UNAVAILABLE behaviour is the
// app's own. Bots act check/call after a fixed think time (not human play). Tokens are fake JWT-shaped strings.
//
//   node docs/verification/7-3-2/scripts/measure-auth-rpc.mjs [--only a,b] [--window 60] [--label x]
// Result: docs/verification/7-3-2/results/baseline/<label>.json (aggregates only: no tokens, ids, cards or payloads).
import { fork } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

if (process.env.NODE_ENV === 'production' || process.env.RAILWAY_ENVIRONMENT) throw new Error('local measurement only');
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const { RoomClient } = await import(pathToFileURL(path.join(root, 'apps/mobile/src/services/RoomClient.ts')).href);
const { values: args } = parseArgs({ options: { only: { type: 'string' }, window: { type: 'string', default: '60' }, label: { type: 'string', default: 'baseline' }, dir: { type: 'string', default: 'baseline' } } });
const WINDOW = Number(args.window) * 1000;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const r1 = v => Math.round(v * 10) / 10;
function dist(values) {
  const s = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return { n: 0 };
  const q = p => s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)];
  return { n: s.length, p50: r1(q(0.5)), p95: r1(q(0.95)), p99: r1(q(0.99)), max: r1(s[s.length - 1]), mean: r1(s.reduce((a, b) => a + b, 0) / s.length) };
}
// exp like a real access token (issued now + 3600 s); the BEFORE code ignores it, the AFTER code bounds validity by it.
const token = (account, session) => 'fake.' + Buffer.from(JSON.stringify({ sub: account, session_id: session, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url') + '.sig';

// ------------------------------------------------------------------ server child
function startServer() {
  const proc = fork(path.join(here, 'auth-server-child.mjs'), [], { cwd: root, stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
    env: Object.fromEntries(Object.entries({ ...process.env, NODE_ENV: 'test' }).filter(([k]) => !['DEBUG_LOG', 'GAME_TIMING_LOG', 'STATE_DB_PATH', 'SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY'].includes(k))) });
  const errs = []; proc.stderr.on('data', c => { if (errs.length < 10) errs.push(String(c).slice(0, 300)); });
  let seq = 0;
  const call = (type, extra = {}) => new Promise(resolve => {
    const id = ++seq; const h = m => { if (m.id === id) { proc.off('message', h); resolve(m); } };
    proc.on('message', h); proc.send({ type, id, ...extra });
  });
  const ready = new Promise((resolve, reject) => { proc.once('message', m => m.type === 'ready' ? resolve(m.port) : reject(new Error('child'))); proc.once('exit', () => reject(new Error('child exited: ' + errs.join('')))); });
  return { proc, ready, errs, mode: m => proc.send({ type: 'mode', mode: m }), revoke: s => proc.send({ type: 'revoke', session: s }),
    reset: () => call('reset'), counters: async () => (await call('counters')).c, dropAll: () => call('dropAll'),
    exit: () => new Promise(r => { proc.once('exit', r); proc.send({ type: 'exit' }); setTimeout(() => { proc.kill(); r(); }, 3000); }) };
}

// ------------------------------------------------------------------ bots (real RoomClient)
class Bot {
  constructor(url, role, ctl) {
    this.account = randomUUID(); this.session = randomUUID(); this.token = token(this.account, this.session);
    this.role = role; this.ctl = ctl; this.acted = new Set(); this.approved = new Set(); this.closes = {}; this.errors = {};
    this.state = null;
    this.c = new RoomClient(url, s => this.onState(s), {}, undefined, e => {
      if (e.event === 'client_close') this.closes[e.code] = (this.closes[e.code] ?? 0) + 1;
      if (e.event === 'client_server_error' || e.event === 'client_session_rejected') this.errors[e.reason ?? e.code ?? e.event] = (this.errors[e.reason ?? e.code ?? e.event] ?? 0) + 1;
    });
    this.c.accessToken = async () => this.token;
    this.c.refreshAccessToken = async () => {}; // the virtual service has no refresh: the same token comes back
  }
  get room() { return this.state?.room ?? null; }
  onState(s) {
    this.state = s;
    const room = s.room; if (!room || s.status !== 'connected') return;
    if (this.role === 'host') for (const q of room.seatRequests ?? []) if (!this.approved.has(q.id)) { this.approved.add(q.id); this.c.resolveSeatRequest(q.id, true); }
    const h = room.holdem; if (!h || !this.ctl.acting || this.role === 'spectator') return;
    if (h.runout?.phase === 'squeezing' && h.runout.playerId === s.playerId) {
      const key = 'sq:' + h.id; if (!this.acted.has(key)) { this.acted.add(key); setTimeout(() => this.c.revealRiver(h.id), this.ctl.thinkMs); }
      return;
    }
    if (h.actorId !== s.playerId || !h.legal) return;
    const key = h.id + ':' + h.revision; if (this.acted.has(key)) return; this.acted.add(key);
    setTimeout(() => {
      const cur = this.state?.room?.holdem;
      if (!this.ctl.acting || !cur || cur.id !== h.id || cur.revision !== h.revision) return;
      this.c.act(cur.legal.canCheck ? 'check' : 'call');
    }, this.ctl.thinkMs);
  }
  async until(pred, what, ms = 20000) { for (const end = Date.now() + ms; !pred(this); await sleep(20)) if (Date.now() > end) throw new Error('bot timeout: ' + what); }
  dispose() { this.c.dispose(); }
}

async function buildRoom(url, ctl, { seated, spectators = 0, start }) {
  const host = new Bot(url, 'host', ctl); const bots = [host];
  host.c.enter({ type: 'create', nickname: 'h' + Math.floor(Math.random() * 1e6), game: 'holdem', maxPlayers: Math.max(2, Math.min(10, seated || 2)), reviewIndex: true });
  await host.until(b => b.room?.code, 'create');
  const code = host.room.code;
  if (seated >= 1) host.c.requestSeat(0);
  for (let i = 1; i < seated + spectators; i++) {
    const b = new Bot(url, i < seated ? 'player' : 'spectator', ctl); bots.push(b);
    b.c.enter({ type: 'join', code, nickname: 'p' + i + '-' + Math.floor(Math.random() * 1e5), reviewIndex: true });
    await b.until(x => x.room?.code === code && x.state.status === 'connected', 'join');
    if (i < seated) b.c.requestSeat(i);
  }
  if (seated >= 1) await host.until(b => b.room.players.filter(p => p.seat !== null).length === seated, 'seated');
  if (start) { host.c.startHand(); await host.until(b => !!b.room.holdem, 'first hand'); }
  return bots;
}

// ------------------------------------------------------------------ scenes
const SCENES = {
  idle1: { desc: '1명 정상 대기(방 생성 후 혼자 대기, 착석)', rooms: [{ seated: 1 }] },
  wait2: { desc: '2명 대기실(착석, 핸드 미시작)', rooms: [{ seated: 2 }] },
  static6: { desc: '6명 정적 테이블(착석, 핸드 미시작)', rooms: [{ seated: 6 }] },
  active6: { desc: '6명 활성 게임', rooms: [{ seated: 6, start: true }] },
  active10: { desc: '10명 활성 게임', rooms: [{ seated: 10, start: true }] },
  active10spec10: { desc: '10명 플레이어 + 10명 관전자', rooms: [{ seated: 10, spectators: 10, start: true }] },
  multi5x6: { desc: '다중 방: 5방 × 6명 활성', rooms: Array.from({ length: 5 }, () => ({ seated: 6, start: true })) },
  reconnect3x6: { desc: '3방 × 6명 활성, 측정 20초 시점에 서버 측 전체 연결 동시 절단 → 앱 자동 재접속', rooms: Array.from({ length: 3 }, () => ({ seated: 6, start: true })),
    events: [[20_000, s => s.dropAll()]] },
  slow6: { desc: '6명 활성 + 인증 서비스 지연(가상 p50 400 ms)', rooms: [{ seated: 6, start: true }], mode: 'slow' },
  outage6: { desc: '6명 활성 + 일시 인증 장애(20~35초 HTTP 503, 35~50초 무응답→4초 timeout, 이후 정상)', rooms: [{ seated: 6, start: true }], window: 80_000,
    events: [[20_000, s => s.mode('outage503')], [35_000, s => s.mode('hang')], [50_000, s => s.mode('normal')]] },
};

async function runScene(name) {
  const def = SCENES[name];
  const server = startServer(); const port = await server.ready; const url = `ws://127.0.0.1:${port}/lobby`;
  const ctl = { acting: true, thinkMs: 800 };
  server.mode('normal');
  const bots = [];
  const setupStart = Date.now();
  for (const room of def.rooms) bots.push(...await buildRoom(url, ctl, room));
  const setupMs = Date.now() - setupStart;
  if (def.mode) server.mode(def.mode);
  await sleep(8000); // warm-up: heartbeats settle, hands in progress
  await server.reset();
  const window = def.window ?? WINDOW;
  const t0 = Date.now();
  for (const [at, fn] of def.events ?? []) setTimeout(() => fn(server), at);
  await sleep(window);
  const c = await server.counters();
  const statuses = {}; for (const b of bots) statuses[b.state?.status] = (statuses[b.state?.status] ?? 0) + 1;
  const closes = {}; for (const b of bots) for (const [k, v] of Object.entries(b.closes)) closes[k] = (closes[k] ?? 0) + v;
  ctl.acting = false; bots.forEach(b => b.dispose()); await sleep(300); await server.exit();
  return summarize(name, def, c, { bots: bots.length, setupMs, windowMs: Date.now() - t0, clientStatuses: statuses, clientCloses: closes, childErrors: server.errs });
}

const CATEGORY = cmd => cmd === 'ping' ? 'heartbeat'
  : ['act', 'startHand', 'revealRiver', 'revealCards', 'resetChips', 'preAction'].includes(cmd) ? 'game'
  : ['create', 'join', 'currentRoom', 'resume', 'leave'].includes(cmd) ? 'entry'
  : ['requestSeat', 'cancelSeatRequest', 'resolveSeatRequest', 'standUp', 'requestRebuy', 'cancelRebuyRequest', 'resolveRebuyRequest', 'updateSettings'].includes(cmd) ? 'seat_host'
  : ['chat', 'chatHistory', 'reaction', 'rabbitHunt', 'showCard', 'setShownCards', 'handReview'].includes(cmd) ? 'social_review' : 'other';

function summarize(name, def, c, meta) {
  const perMin = n => r1(n / (c.elapsedMs / 60000));
  const byCategory = {}; for (const [cmd, n] of Object.entries(c.byCommand)) byCategory[CATEGORY(cmd)] = (byCategory[CATEGORY(cmd)] ?? 0) + n;
  const requests = Object.values(c.byCommand).reduce((a, b) => a + b, 0);
  const game = c.game.filter(g => g.command !== 'ping');
  return {
    scene: name, desc: def.desc, ...meta, elapsedMs: Math.round(c.elapsedMs),
    rpc: { total: c.rpc, perMin: perMin(c.rpc), requestsSeen: requests, outcomes: c.rpcOutcome, inflightMax: c.inflightMax,
      authPendingMax: Math.max(0, ...c.statsSamples.map(s => s.authPending)), loginChangesMax: Math.max(0, ...c.statsSamples.map(s => s.loginChanges)),
      latencyMs: dist(c.rpcMs) },
    perMinByCategory: Object.fromEntries(Object.entries(byCategory).map(([k, v]) => [k, perMin(v)])),
    perMinByCommand: Object.fromEntries(Object.entries(c.byCommand).map(([k, v]) => [k, perMin(v)])),
    perConnectionPerMin: dist(Object.values(c.byConnection).map(perMin)), connectionsSeen: Object.keys(c.byConnection).length,
    perAccountPerMin: dist(Object.entries(c.byAccount).filter(([k]) => k !== 'unverified').map(([, v]) => perMin(v))),
    serverAuthMs: Object.fromEntries(Object.entries(c.authMsByCommand).map(([k, v]) => [k, dist(v)])),
    gameRequests: { n: game.length, perMin: perMin(game.length), totalMs: dist(game.map(g => g.totalMs)), queueWaitMs: dist(game.map(g => g.queueWaitMs)),
      authMs: dist(game.map(g => g.authMs)), handleMs: dist(game.map(g => g.handleMs)),
      waitedBehindOtherRequest: game.filter(g => g.queueWaitMs >= 1).length,
      authShareOfTotal: r1(100 * game.reduce((a, g) => a + (g.authMs ?? 0), 0) / Math.max(1, game.reduce((a, g) => a + (g.totalMs ?? 0), 0))),
      outcomes: game.reduce((o, g) => (o[g.outcome] = (o[g.outcome] ?? 0) + 1, o), {}) },
    unavailableByCommand: c.unavailableByCommand, authRejected: c.rejected,
    connections: { opened: c.opened, closed: c.closed, closeCodes: c.closeCodes, endStats: c.stats },
    inflightTimeline: c.inflightTimeline.filter((_, i) => i % 4 === 0),
    startsPerSec: c.startsPerSec,
    serverRssBytes: c.rss,
  };
}

const names = args.only ? args.only.split(',') : Object.keys(SCENES);
const out = { label: args.label, startedAt: new Date().toISOString(), node: process.version, windowMs: WINDOW,
  conditions: 'local loopback; real lobby + real accountSessionVerifier; virtual auth service (log-normal latency); real RoomClient bots (heartbeat 5 s); think time 800 ms; memory store; maxConnectionsPerIp raised; debugLog on (in-memory sink)',
  scenes: [] };
const file = path.join(root, 'docs/verification/7-3-2/results', args.dir, args.label + '.json');
for (const name of names) {
  const t = Date.now();
  try { out.scenes.push(await runScene(name)); console.log(name, 'done', Math.round((Date.now() - t) / 1000) + 's', 'rpc/min', out.scenes.at(-1).rpc.perMin); }
  catch (e) { out.scenes.push({ scene: name, error: String(e?.message ?? e) }); console.log(name, 'FAILED', e?.message); }
  fs.writeFileSync(file, JSON.stringify(out, null, 1));
}
console.log('wrote', path.relative(root, file));
process.exit(0);
