// LOCAL VERIFICATION ONLY (7-3-7 + 7-4 integrated stability check). Product code is NOT modified.
//
// The server under test is the repository's apps/server/src wired like apps/server/src/index.ts (serverConfig with production
// defaults, SqliteStateStore + FriendStatsStore on temporary SQLite files, seat events on, recordHand -> stats), started in a child
// process so it can be killed and restarted. Differences from production (verification-only):
//   - authorize: a local fake-token table (no Supabase). It can be switched to "outage" (throws = auth service unavailable).
//   - temporary SQLite files under os.tmpdir() (removed at the end unless KEEP_DATA=1). Never the repository's data/ folder.
//   - --expose-gc on the child, used only for the post-GC memory samples.
//   - all bots connect from 127.0.0.1 (same IP: MAX_CONNECTIONS_PER_IP production default applies).
// Bots behave like the app's RoomClient: 5 s heartbeat ping, 15 s pong timeout, reconnect after 1 s with currentRoom.
// Actions use human-like think times (1-4 s, sometimes longer).
//
//   node docs/verification/7-3-7-to-4/scripts/soak.cjs <plan> [--minutes N] [--label x]
//   plans: six (6-player single room, feature sweep) | soak (10-player long run + 2nd room + spectators + fault segment)
//          | restart (real process kill/restart scenes) | backup (FT-OPS-014 two-file backup/restore)
// Output: docs/verification/7-3-7-to-4/results/<plan>-<label>.json and logs/<plan>-<label>/*.jsonl
// No tokens, cards, room codes or account ids are written (bots are named b0..b19; refs only).
'use strict';
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
const { fork } = require('node:child_process');
const { parseArgs } = require('node:util');
const { pathToFileURL } = require('node:url');
if (process.env.NODE_ENV === 'production' || process.env.RAILWAY_ENVIRONMENT || process.env.CF_PAGES) throw new Error('Local verification refuses to run in a deployed environment');
const root = path.resolve(__dirname, '../../../..');
const outDir = path.resolve(__dirname, '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = arr => arr[Math.floor(Math.random() * arr.length)];

// =====================================================================================================================
// child: the server under test
// =====================================================================================================================
async function child() {
  const opts = JSON.parse(process.argv[3]);
  // Count live timers created anywhere in the process (lobby timers are unref'd and not listed by getActiveResourcesInfo).
  const liveTimeouts = new Set(), liveIntervals = new Set(); let timeoutsCreated = 0;
  { const st = global.setTimeout, ct = global.clearTimeout, si = global.setInterval, ci = global.clearInterval;
    global.setTimeout = function (fn, ms, ...a) { const h = st(function (...x) { liveTimeouts.delete(h); return fn.apply(this, x); }, ms, ...a); liveTimeouts.add(h); timeoutsCreated++; return h; };
    global.clearTimeout = function (h) { if (h) liveTimeouts.delete(h); return ct(h); };
    global.setInterval = function (...a) { const h = si(...a); liveIntervals.add(h); return h; };
    global.clearInterval = function (h) { if (h) liveIntervals.delete(h); return ci(h); }; }
  const imp = rel => import(pathToFileURL(path.join(root, rel)).href);
  const { createAppServer } = await imp('apps/server/src/http.ts');
  const { attachLobby } = await imp('apps/server/src/lobby.ts');
  const { serverConfig } = await imp('apps/server/src/config.ts');
  const { SqliteStateStore } = await imp('apps/server/src/stateStore.ts');
  const { FriendStatsStore } = await imp('apps/server/src/FriendStatsStore.ts');
  const { monitorEventLoopDelay } = require('node:perf_hooks');
  const tokens = new Map(Object.entries(opts.tokens ?? {}));
  let authMode = 'ok', authCalls = 0, authThrown = 0;
  // Production defaults (RECONNECT_MS 300000, MAX_CONNECTIONS 240, MAX_CONNECTIONS_PER_IP 60, seat events on) unless opts.env sets one.
  const config = serverConfig({ PORT: '3000', HOST: '127.0.0.1', STATE_DB_PATH: path.join(opts.dir, 'state.sqlite'), ...(opts.env ?? {}) });
  const store = new SqliteStateStore(config.statePath);
  const stats = new FriendStatsStore(path.join(opts.dir, 'stats.sqlite'));
  const seatLog = fs.createWriteStream(path.join(opts.logDir, 'seat-events.jsonl'), { flags: 'a' });
  const counts = { seatEvents: {}, chipAuditOk: 0, chipAuditBad: 0, chipAuditBaseline: 0, roomErrors: 0, fatal: 0 };
  const authorize = async token => {
    authCalls++;
    if (authMode === 'outage') { authThrown++; throw new Error('injected auth outage'); }
    return tokens.get(token) ?? null;
  };
  let ready = false;
  const server = createAppServer(() => ready, undefined, config.allowedOrigins);
  const lobby = attachLobby(server, { ...config, authorize, recordHand: (id, players) => stats.record(id, players), store,
    onFatal: () => { counts.fatal++; process.send?.({ type: 'fatal' }); },
    seatEvents: entry => {
      counts.seatEvents[entry.event] = (counts.seatEvents[entry.event] ?? 0) + 1;
      if (entry.event === 'chip_audit') { if (entry.phase === 'hand') { if (entry.ok) counts.chipAuditOk++; else counts.chipAuditBad++; } else counts.chipAuditBaseline++; }
      seatLog.write(JSON.stringify({ t: Date.now(), ...entry }) + '\n');
    },
    roomError: entry => { counts.roomErrors++; seatLog.write(JSON.stringify({ t: Date.now(), roomError: true, ...entry }) + '\n'); },
  });
  const loop = monitorEventLoopDelay({ resolution: 10 }); loop.enable();
  let cpuPrev = process.cpuUsage(), cpuAt = performance.now();
  const fileSize = f => { try { return fs.statSync(path.join(opts.dir, f)).size; } catch { return 0; } };
  function sample(gc) {
    if (gc && global.gc) { global.gc(); global.gc(); }
    const mem = process.memoryUsage(), cpu = process.cpuUsage(cpuPrev), now = performance.now();
    const cpuPct = (cpu.user + cpu.system) / 1000 / (now - cpuAt) * 100; cpuPrev = process.cpuUsage(); cpuAt = now;
    const resources = {}; for (const r of process.getActiveResourcesInfo()) resources[r] = (resources[r] ?? 0) + 1;
    const s = { t: Date.now(), gc: !!gc, rss: mem.rss, heapUsed: mem.heapUsed, heapTotal: mem.heapTotal, external: mem.external, arrayBuffers: mem.arrayBuffers,
      cpuPct: Math.round(cpuPct * 100) / 100, loopP50: Math.round(loop.percentile(50) / 1e4) / 100, loopP99: Math.round(loop.percentile(99) / 1e4) / 100, loopMax: Math.round(loop.max / 1e4) / 100,
      resources, timers: { liveTimeouts: liveTimeouts.size, liveIntervals: liveIntervals.size, timeoutsCreated }, lobby: lobby.stats(), files: { state: fileSize('state.sqlite'), stateJournal: fileSize('state.sqlite-journal'), stats: fileSize('stats.sqlite') },
      authCalls, authThrown, counts: JSON.parse(JSON.stringify(counts)) };
    loop.reset();
    return s;
  }
  process.on('message', m => {
    if (m.type === 'tokens') { for (const [k, v] of m.tokens) tokens.set(k, v); process.send({ type: 'ack', id: m.id }); }
    if (m.type === 'auth') { authMode = m.mode; process.send({ type: 'ack', id: m.id }); }
    if (m.type === 'sample') process.send({ type: 'sample', id: m.id, sample: sample(m.gc) });
    // Graceful stop = index.ts shutdown(): lobby.close() (final persist) -> store.close() -> stats.close() -> server.close().
    if (m.type === 'exit') { ready = false; try { lobby.close(); } finally { store.close(); stats.close(); server.close(); } seatLog.end(() => { process.send({ type: 'exited', counts }); setTimeout(() => process.exit(0), 100); }); }
  });
  server.listen(0, '127.0.0.1', () => { ready = true; process.send({ type: 'ready', port: server.address().port }); });
}

// =====================================================================================================================
// parent: server control
// =====================================================================================================================
class ServerProc {
  constructor(dir, logDir, env) { this.dir = dir; this.logDir = logDir; this.env = env; this.tokens = {}; this.seq = 0; this.waiters = new Map(); this.stderr = []; this.exits = []; this.fatal = 0; }
  async start() {
    this.proc = fork(__filename, ['child', JSON.stringify({ dir: this.dir, logDir: this.logDir, env: this.env, tokens: this.tokens })],
      { execArgv: ['--expose-gc'], stdio: ['ignore', 'pipe', 'pipe', 'ipc'], env: { ...process.env, NODE_ENV: 'test' } });
    const errLog = fs.createWriteStream(path.join(this.logDir, 'server-stderr.log'), { flags: 'a' });
    const outLog = fs.createWriteStream(path.join(this.logDir, 'server-stdout.log'), { flags: 'a' });
    this.proc.stderr.on('data', d => { const s = String(d); errLog.write(s); for (const line of s.split('\n').filter(Boolean)) this.stderr.push(line.slice(0, 400)); });
    this.proc.stdout.on('data', d => outLog.write(d));
    this.proc.on('message', m => {
      if (m.type === 'fatal') this.fatal++;
      const w = this.waiters.get(m.id ?? m.type); if (w) { this.waiters.delete(m.id ?? m.type); w(m); }
    });
    const proc = this.proc;
    proc.on('exit', (code, sig) => { this.exits.push({ t: Date.now(), code, sig, expected: !!proc.expectedExit }); });
    const ready = await this.wait('ready', 20000);
    this.port = ready.port; this.url = `ws://127.0.0.1:${this.port}/lobby`;
    return this;
  }
  wait(key, ms = 10000) { return new Promise((res, rej) => { const t = setTimeout(() => { this.waiters.delete(key); rej(new Error('server wait timeout ' + key)); }, ms); this.waiters.set(key, m => { clearTimeout(t); res(m); }); }); }
  async call(msg, ms) { const id = ++this.seq; const p = this.wait(id, ms); this.proc.send({ ...msg, id }); return p; }
  async addTokens(list) { for (const [k, v] of list) this.tokens[k] = v; if (this.proc?.connected) await this.call({ type: 'tokens', tokens: list }); }
  async auth(mode) { await this.call({ type: 'auth', mode }); }
  async sample(gc = false) { return (await this.call({ type: 'sample', gc }, 30000)).sample; }
  async stop() { if (!this.proc || this.proc.exitCode !== null) return null; this.proc.expectedExit = true; const p = this.wait('exited', 15000).catch(() => null); this.proc.send({ type: 'exit' }); const m = await p; await new Promise(r => { if (this.proc.exitCode !== null) r(); else this.proc.once('exit', r); }); return m?.counts ?? null; }
  /** Hard kill (Windows: TerminateProcess) = crash: no final persist, no cleanup. */
  async kill() { this.proc.expectedExit = true; const p = new Promise(r => this.proc.once('exit', r)); this.proc.kill('SIGKILL'); await p; }
}

// =====================================================================================================================
// metrics shared by all bots
// =====================================================================================================================
const M = {
  t0: Date.now(), events: [], closes: [], unexpectedCloses: 0, expectedCloses: 0, reconnectOk: 0, reconnectFail: 0, reconnectMs: [],
  sent: {}, errors: {}, errorByType: {}, errorMessages: {}, rejected: {}, acts: { sent: 0, advanced: 0, errored: 0, unanswered: 0 }, actKinds: {},
  hands: new Map(), // handKey -> summary
  dupViolations: [], chipViolations: [], stalls: [], features: {}, pongMs: [], pongTimeouts: 0, chatsReceived: 0, reactionsReceived: 0,
  reviews: 0, reviewNotModified: 0, segments: [],
};
const feat = (k, n = 1) => { M.features[k] = (M.features[k] ?? 0) + n; };
const ev = (kind, detail = {}) => { const e = { t: Date.now() - M.t0, kind, ...detail }; M.events.push(e); log('event', e); };
let LOG;
const log = (type, obj) => { LOG?.write(JSON.stringify({ at: Date.now() - M.t0, type, ...obj }) + '\n'); };
const STREET_ORDER = ['preflop', 'flop', 'turn', 'river', 'complete'];

// =====================================================================================================================
// bot (behaves like the app's RoomClient for connection handling)
// =====================================================================================================================
const WebSocket = require(path.join(root, 'apps/server/node_modules/ws'));
class Bot {
  constructor(H, name, roomTag) {
    this.H = H; this.name = name; this.roomTag = roomTag; this.accountId = crypto.randomUUID(); this.sessionId = crypto.randomUUID();
    this.tokenGen = 1; this.token = 'tok-' + crypto.randomBytes(12).toString('hex');
    this.room = null; this.id = null; this.code = null; this.online = false; this.offline = false; this.wantRoom = false; this.spectator = false;
    this.acted = new Set(); this.pendingAct = null; this.lastPong = 0; this.reviewed = new Set(); this.shown = new Set(); this.hidden = new Set();
    this.socialTimers = []; this.seatWanted = null; this.autoRebuy = true; this.dropOnTurn = null; this.allInThenDrop = null; this.lastError = null; this.handBusy = false;
  }
  async register() { await this.H.server.addTokens([[this.token, { accountId: this.accountId, sessionId: this.sessionId }]]); }
  async refreshToken() { // a refreshed access token of the same login (same account + session)
    const t = 'tok-' + crypto.randomBytes(12).toString('hex'); await this.H.server.addTokens([[t, { accountId: this.accountId, sessionId: this.sessionId }]]); this.token = t; this.tokenGen++; feat('tokenRefresh');
  }
  connect(entry, { takeover = false } = {}) {
    const old = this.socket;
    if (old && !takeover) { old.__intentional = true; try { old.terminate(); } catch {} }
    const ws = new WebSocket(this.H.server.url); this.socket = ws; ws.__entry = entry.type; ws.__t = Date.now();
    this.online = false;
    ws.on('open', () => { this.send(entry, ws); this.lastPong = Date.now(); clearInterval(this.ping); this.ping = setInterval(() => this.heartbeat(ws), 5000); });
    ws.on('message', data => { if (ws !== this.socket) return; let m; try { m = JSON.parse(String(data)); } catch { return; } this.onMessage(m, ws); });
    ws.on('error', () => {});
    ws.on('close', (code, reason) => this.onClose(ws, code, String(reason)));
  }
  heartbeat(ws) {
    if (ws !== this.socket || ws.readyState !== 1) return;
    if (Date.now() - this.lastPong > 15000) { M.pongTimeouts++; ev('pong_timeout', { bot: this.name }); ws.__pongTimeout = true; try { ws.terminate(); } catch {} return; }
    this.pingAt = Date.now(); this.send({ type: 'ping', id: Date.now() }, ws);
  }
  send(value, ws = this.socket) {
    if (!ws || ws.readyState !== 1) return false;
    if (value.type !== 'ping') M.sent[value.type] = (M.sent[value.type] ?? 0) + 1;
    ws.send(JSON.stringify({ ...value, accessToken: this.token })); return true;
  }
  onClose(ws, code, reason) {
    if (ws === this.socket) { clearInterval(this.ping); this.online = false; }
    const intentional = !!ws.__intentional, takeover = (code === 4001 || code === 4003) && !!ws.__takeoverExpected, left = code === 1000 && reason === 'Left room';
    const rec = { t: Date.now() - M.t0, bot: this.name, code, reason, intentional, expected: intentional || takeover || left || !!ws.__serverKill, current: ws === this.socket };
    M.closes.push(rec); log('close', rec);
    if (rec.expected) M.expectedCloses++; else { M.unexpectedCloses++; ev('unexpected_close', { bot: this.name, code, reason, pongTimeout: !!ws.__pongTimeout }); }
    // App behaviour: reconnect after 1 s while it still belongs to a room (fixed 1 s retry, 5 min window).
    if (ws === this.socket && this.wantRoom && !this.offline && !intentional) setTimeout(() => this.reconnect('auto'), 1000);
  }
  reconnect(why) {
    if (this.offline || !this.wantRoom) return;
    this.reconnectStarted = Date.now(); this.reconnectWhy = why;
    this.connect({ type: 'currentRoom', previousCode: this.code ?? undefined, reviewIndex: true });
  }
  goOffline() { this.offline = true; if (this.socket) { this.socket.__intentional = true; try { this.socket.terminate(); } catch {} } clearInterval(this.ping); this.online = false; }
  goOnline(why = 'scripted') { this.offline = false; this.reconnect(why); }
  onMessage(m, ws) {
    switch (m.type) {
      case 'pong': this.lastPong = Date.now(); if (this.pingAt) M.pongMs.push(Date.now() - this.pingAt); break;
      case 'joined': {
        this.lastPong = Date.now();
        if (this.reconnectStarted) { M.reconnectOk++; M.reconnectMs.push(Date.now() - this.reconnectStarted); this.reconnectStarted = 0; }
        this.online = true; this.id = m.playerId; this.code = m.room.code; this.resume = { code: m.room.code, token: m.token }; this.wantRoom = true;
        this.onRoom(m.room); break;
      }
      case 'room': this.lastPong = Date.now(); this.onRoom(m.room); break;
      case 'noRoom': {
        if (this.reconnectStarted) { this.reconnectStarted = 0; }
        ev('no_room', { bot: this.name, reason: m.reason ?? null, why: this.reconnectWhy ?? null });
        if (this.wantRoom && this.rejoinOnNoRoom && this.code) { this.rejoinOnNoRoom = false; feat('rejoinAfterExpiry'); this.send({ type: 'join', code: this.code, nickname: this.name, reviewIndex: true }); }
        else this.room = null;
        break;
      }
      case 'left': this.wantRoom = false; this.room = null; break;
      case 'error': {
        M.errors[m.code] = (M.errors[m.code] ?? 0) + 1; this.lastError = m;
        const k = (this.lastSentType ?? '?') + ':' + m.code; M.errorByType[k] = (M.errorByType[k] ?? 0) + 1;
        log('error', { bot: this.name, code: m.code, message: String(m.message ?? '').slice(0, 80), after: this.lastSentType, recoverable: m.recoverable ?? null });
        const mk = (this.lastSentType ?? '?') + ':' + String(m.message ?? '').slice(0, 40); M.errorMessages[mk] = (M.errorMessages[mk] ?? 0) + 1;
        if (this.pendingAct && this.lastSentType === 'act') { M.acts.errored++; this.pendingAct = null; }
        if (m.code === 'AUTH_UNAVAILABLE') feat('authUnavailableError');
        break;
      }
      case 'chat': M.chatsReceived++; break;
      case 'reaction': M.reactionsReceived++; break;
      case 'handReview': M.reviews++; feat('handReviewFetched'); break;
      case 'handReviewNotModified': M.reviewNotModified++; break;
      case 'requestRejected': { const k = m.request + ':' + m.reason; M.rejected[k] = (M.rejected[k] ?? 0) + 1; break; }
      case 'chatPage': feat('chatHistoryPage'); break;
      default: break;
    }
  }
  me(room = this.room) { return room?.players.find(p => p.id === this.id); }
  onRoom(room) {
    const prev = this.room; this.room = room;
    this.H.observe(this, room, prev);
    const h = room.holdem;
    // pending act answered?
    if (this.pendingAct && h && (h.id !== this.pendingAct.handId || h.revision > this.pendingAct.revision)) { M.acts.advanced++; this.pendingAct = null; }
    if (room.hostId === this.id) this.hostDuties(room);
    const me = this.me(room);
    if (!me) return;
    // squeeze river
    if (h?.runout?.phase === 'squeezing' && h.runout.playerId === this.id && !this.squeezed?.has(h.id)) {
      (this.squeezed ??= new Set()).add(h.id); setTimeout(() => this.send({ type: 'revealRiver', handId: h.id }), rnd(400, 2000)); feat('riverSqueezeReveal');
    }
    // my turn
    if (h && h.actorId === this.id && h.legal && h.street !== 'complete') {
      const key = h.id + ':' + h.revision;
      if (!this.acted.has(key)) {
        this.acted.add(key); if (this.acted.size > 500) this.acted = new Set([...this.acted].slice(-100));
        if (this.dropOnTurn) { const d = this.dropOnTurn; this.dropOnTurn = null; d(h); return; }
        const think = Math.random() < 0.04 ? rnd(6000, 11000) : rnd(1000, 4000);
        setTimeout(() => this.act(key), think);
      }
    }
    // after settlement: voluntary show / hide, review fetch
    if (h && h.street === 'complete' && !this.shown.has(h.id)) {
      this.shown.add(h.id);
      const p = h.players.find(x => x.id === this.id);
      if (p && !p.revealed && room.cardVisibility && Math.random() < 0.12) {
        setTimeout(() => { this.send({ type: 'setShownCards', handId: h.id, indexes: [0, 1], shown: true }); feat('cardsShown');
          if (Math.random() < 0.5) setTimeout(() => { this.send({ type: 'setShownCards', handId: h.id, indexes: [0], shown: false }); feat('cardsHidden'); }, rnd(600, 1500)); }, rnd(300, 1500));
      }
      if (Math.random() < 0.08 && room.handReviewIndex?.length) { const r = room.handReviewIndex[0]; setTimeout(() => { this.send({ type: 'handReview', handId: r.handId }); }, rnd(500, 3000)); }
    }
    // rebuy when busted (seated, no chips, nothing pending)
    const inHand = h && h.street !== 'complete' && h.players.some(p => p.id === this.id);
    if (this.autoRebuy && !inHand && me.seat !== null && me.seat !== undefined && (me.stack ?? 0) === 0 && !(me.pendingChips) && !(room.rebuyRequests ?? []).some(q => q.playerId === this.id) && !this.rebuyAsked) {
      this.rebuyAsked = true; setTimeout(() => { this.send({ type: 'requestRebuy', amount: 1000, clientRequestId: crypto.randomUUID() }); feat('rebuyRequested'); setTimeout(() => { this.rebuyAsked = false; }, 15000); }, rnd(1500, 5000));
    }
    if (this.seatWanted !== null && (me.seat === null || me.seat === undefined) && !(room.seatRequests ?? []).some(q => q.playerId === this.id) && !this.seatAsked) {
      const free = this.freeSeat(room, this.seatWanted);
      if (free !== null) { this.seatAsked = true; this.send({ type: 'requestSeat', seat: free }); feat('seatRequested'); setTimeout(() => { this.seatAsked = false; }, 8000); }
    }
    if (this.seatWanted !== null && me.seat !== null && me.seat !== undefined) this.seatWanted = null;
  }
  freeSeat(room, want) {
    const taken = new Set(room.players.map(p => p.seat).filter(s => s !== null && s !== undefined));
    const count = room.seatCount ?? 10; const seated = taken.size;
    if (seated >= room.maxPlayers) return null;
    if (!taken.has(want)) return want; for (let s = 0; s < count; s++) if (!taken.has(s)) return s; return null;
  }
  act(key) {
    const h = this.room?.holdem;
    if (!h || h.id + ':' + h.revision !== key || h.actorId !== this.id || !h.legal || !this.online) return;
    const l = h.legal; let action, amount;
    const r = Math.random();
    const forceAllIn = this.allInThenDrop && l.canAllIn;
    if (forceAllIn) action = 'allIn';
    else if (r < 0.025 && l.canAllIn) action = 'allIn';
    else if (r < 0.22 && l.canRaise) { action = 'raise'; const hi = Math.min(l.maxRaiseTo, l.minRaiseTo * (Math.random() < 0.7 ? 1 : 3)); amount = Math.floor(rnd(l.minRaiseTo, hi + 1)); amount = Math.max(l.minRaiseTo, Math.min(l.maxRaiseTo, amount)); }
    else if (l.canCheck) action = 'check';
    else if (r < 0.42 && l.callAmount > 0) action = 'fold';
    else action = 'call';
    const kind = action === 'raise' && h.players.every(p => p.roundBet === 0) ? 'bet' : action;
    M.actKinds[kind] = (M.actKinds[kind] ?? 0) + 1; M.acts.sent++;
    this.pendingAct = { handId: h.id, revision: h.revision, at: Date.now() }; this.lastSentType = 'act';
    this.send({ type: 'act', handId: h.id, revision: h.revision, action, ...(amount !== undefined ? { amount } : {}) });
    if (forceAllIn) { const d = this.allInThenDrop; this.allInThenDrop = null; setTimeout(() => d(), 150); }
    const pa = this.pendingAct; setTimeout(() => { if (this.pendingAct === pa) { M.acts.unanswered++; this.pendingAct = null; ev('act_unanswered', { bot: this.name }); } }, 10000);
  }
  hostDuties(room) {
    for (const q of room.seatRequests ?? []) if (!(this.approved ??= new Set()).has(q.id)) { this.approved.add(q.id); setTimeout(() => { this.lastSentType = 'resolveSeatRequest'; this.send({ type: 'resolveSeatRequest', requestId: q.id, approve: true }); feat('seatApproved'); }, rnd(800, 2500)); }
    for (const q of room.rebuyRequests ?? []) if (!(this.approvedR ??= new Set()).has(q.id)) { this.approvedR.add(q.id); setTimeout(() => { this.lastSentType = 'resolveRebuyRequest'; this.send({ type: 'resolveRebuyRequest', requestId: q.id, approve: true }); feat('rebuyApproved'); }, rnd(1000, 3000)); }
    const h = room.holdem; const seatedFunded = room.players.filter(p => p.seat !== null && p.seat !== undefined && ((p.stack ?? 0) > 0 || (p.pendingChips ?? 0) > 0) && !p.standingUp).length;
    const idle = !h || (h.street === 'complete' && !room.nextHandAt);
    if (idle && seatedFunded >= 2 && !this.H.paused && !this.H.pausedRooms.has(this.roomTag) && Date.now() > (this.startAfter ?? 0)) {
      this.startAfter = Date.now() + 4000;
      setTimeout(() => { const r = this.room; const hh = r?.holdem; if (r?.hostId !== this.id) return; if (hh && !(hh.street === 'complete' && !r.nextHandAt)) return; if (!hh || hh.street === 'complete') { this.lastSentType = 'startHand'; this.send({ type: 'startHand', previousHandId: hh?.id ?? null }); feat('hostStartHand'); } }, rnd(1500, 3000));
    }
  }
  socialLoop(stopAt) {
    const tick = () => {
      if (Date.now() > stopAt() || !this.wantRoom) return;
      if (this.online && this.room) {
        const r = Math.random();
        if (r < 0.55) { this.lastSentType = 'chat'; this.send({ type: 'chat', text: pick(['nh', 'gg', 'ㅋㅋ', '좋은 판', '와', '콜?', 'ㄷㄷ', '다음 판 가자']) }); feat('chatSent'); }
        else if (r < 0.9) { const others = this.room.players.filter(p => p.id !== this.id && p.seat !== null && p.seat !== undefined); const t = Math.random() < 0.5 && others.length ? pick(others) : null;
          const me = this.me(); if (me?.seat !== null && me?.seat !== undefined) { this.lastSentType = 'reaction'; this.send({ type: 'reaction', kind: t ? pick(['water-gun', 'heart-throw', 'tomato', 'rose']) : pick(['heart', 'laugh', 'thumbs', 'surprised']), ...(t ? { targetId: t.id } : {}) }); feat(t ? 'throwSent' : 'emoteSent'); } }
        else { this.lastSentType = 'chatHistory'; this.send({ type: 'chatHistory' }); }
      }
      this.socialTimers.push(setTimeout(tick, rnd(40000, 120000)));
    };
    this.socialTimers.push(setTimeout(tick, rnd(5000, 60000)));
  }
  stopAll() { clearInterval(this.ping); for (const t of this.socialTimers) clearTimeout(t); }
}

// =====================================================================================================================
// harness: observation (invariants), room setup, sampling
// =====================================================================================================================
class Harness {
  constructor(server) { this.server = server; this.bots = []; this.roomState = new Map(); this.paused = false; this.pausedRooms = new Set(); this.samples = []; }
  bot(name, tag) { const b = new Bot(this, name, tag); this.bots.push(b); return b; }
  observe(bot, room, prev) {
    // duplicate players / seats (every snapshot)
    const ids = room.players.map(p => p.id), seats = room.players.map(p => p.seat).filter(s => s !== null && s !== undefined), names = room.players.map(p => p.nickname);
    if (new Set(ids).size !== ids.length || new Set(seats).size !== seats.length || new Set(names).size !== names.length) {
      if (M.dupViolations.length < 50) M.dupViolations.push({ t: Date.now() - M.t0, bot: bot.name, ids: ids.length, uniqIds: new Set(ids).size, seats: seats.length, uniqSeats: new Set(seats).size, names: names.length, uniqNames: new Set(names).size });
    }
    if (room.players.some(p => (p.stack ?? 0) < 0)) M.chipViolations.push({ t: Date.now() - M.t0, kind: 'negative_stack' });
    const tag = bot.roomTag, st = this.roomState.get(tag) ?? { lastProgress: Date.now(), handId: null, revision: -1, hostId: room.hostId };
    this.roomState.set(tag, st);
    if (st.hostId !== room.hostId) { ev('host_changed', { room: tag, from: this.nameOf(st.hostId), to: this.nameOf(room.hostId) }); st.hostId = room.hostId; }
    // a member left (or expired): from then on the external members-only chip check is not applicable to this room
    st.ids ??= new Set(); for (const id of st.ids) if (!ids.includes(id)) st.departed = true; st.ids = new Set(ids);
    const h = room.holdem;
    if (h && (h.id !== st.handId || h.revision !== st.revision)) { st.handId = h.id; st.revision = h.revision; st.lastProgress = Date.now(); }
    if (!h) return;
    const key = tag + ':' + h.id;
    let hs = M.hands.get(key);
    if (!hs) { hs = { room: tag, number: h.number, players: h.players.length, maxStreet: 'preflop', started: Date.now() - M.t0, completed: null, allIn: false, sidePots: 0, showdown: false, timeoutActs: 0, payoutSum: 0, potAtEnd: 0, sumStacksStart: h.players.reduce((s, p) => s + p.stack + p.totalBet, 0) }; M.hands.set(key, hs); }
    if (STREET_ORDER.indexOf(h.street) > STREET_ORDER.indexOf(hs.maxStreet)) hs.maxStreet = h.street;
    if (h.board.length >= 3 && hs.maxStreet === 'preflop') hs.maxStreet = 'flop';
    if (h.players.some(p => p.allIn)) hs.allIn = true;
    if (h.street === 'complete' && hs.completed === null) {
      hs.completed = Date.now() - M.t0; hs.boardCards = h.board.length;
      const pots = h.potDisplay?.pots ?? h.pots ?? []; hs.sidePots = pots.length; hs.showdown = h.players.filter(p => p.revealed).length >= 2;
      hs.payoutSum = h.payouts.reduce((s, x) => s + x.amount, 0) + h.refunds.reduce((s, x) => s + x.amount, 0);
      hs.sumStacksEnd = h.players.reduce((s, p) => s + p.stack, 0);
      // chips inside the hand are conserved: start stacks (incl. blinds/bets) == end stacks
      if (hs.sumStacksEnd !== hs.sumStacksStart) M.chipViolations.push({ t: Date.now() - M.t0, kind: 'hand_not_conserved', room: tag, number: h.number, start: hs.sumStacksStart, end: hs.sumStacksEnd });
      // room level: members' stacks + approved pending chips vs paidIn (when every member's paidIn is known)
      if (!st.departed && room.players.every(p => typeof p.paidIn === 'number')) {
        // paidIn grows when an approved rebuy is APPLIED (pendingChips are not in it yet): members' stacks sum to their paidIn.
        const stacks = room.players.reduce((s, p) => s + (p.stack ?? 0), 0), paid = room.players.reduce((s, p) => s + p.paidIn, 0);
        hs.roomStacks = stacks; hs.roomPaidIn = paid; hs.roomPending = room.players.reduce((s, p) => s + (p.pendingChips ?? 0), 0);
        if (stacks !== paid) M.chipViolations.push({ t: Date.now() - M.t0, kind: 'room_stacks_vs_paidIn', room: tag, number: h.number, stacks, paid, pending: hs.roomPending });
      }
      // daily results zero-sum
      const daily = room.todayResults?.players ?? []; hs.dailySum = daily.reduce((s, r) => s + (typeof r.netChips === 'number' ? r.netChips : Number(r.netChipsText ?? 0)), 0); hs.dailyDate = room.todayResults?.date;
      if (hs.dailySum !== 0) M.chipViolations.push({ t: Date.now() - M.t0, kind: 'daily_not_zero_sum', room: tag, number: h.number, sum: hs.dailySum });
      feat('handsCompleted'); if (hs.sidePots > 1) feat('sidePotHands'); if (hs.showdown) feat('showdownHands'); if (hs.allIn) feat('allInHands');
      if (hs.boardCards === 5) feat('riverReachedHands');
      log('hand', { key: tag + '#' + h.number, ...hs });
    }
  }
  nameOf(id) { return this.bots.find(b => b.id === id)?.name ?? (id ? 'unknown' : null); }
  checkStalls() {
    for (const [tag, st] of this.roomState) {
      const anyBot = this.bots.find(b => b.roomTag === tag && b.online && b.room); if (!anyBot) continue;
      const r = anyBot.room, h = r.holdem; const now = Date.now();
      const turnMs = (r.settings?.turnSeconds ?? 30) * 1000;
      let stalled = false, why = '';
      if (h && h.street !== 'complete' && now - st.lastProgress > turnMs + 15000) { stalled = true; why = 'hand_no_progress'; }
      if (r.nextHandAt && now - r.nextHandAt > 15000 && h?.street === 'complete') { stalled = true; why = 'next_hand_overdue'; }
      if (stalled && !st.stalledSince) { st.stalledSince = now; M.stalls.push({ t: now - M.t0, room: tag, why }); ev('stall', { room: tag, why }); }
      if (!stalled) st.stalledSince = 0;
    }
  }
  async sampleLoop(intervalMs, stopAt) {
    while (Date.now() < stopAt()) { await sleep(intervalMs); try { if (!this.server.proc || this.server.proc.exitCode !== null) continue; const s = await this.server.sample(false); s.at = Date.now() - M.t0; s.label = this.segment; this.samples.push(s); log('sample', s); } catch (e) { ev('sample_failed', { msg: String(e.message) }); } this.checkStalls(); }
  }
  async gcSample(label) { const s = await this.server.sample(true); s.at = Date.now() - M.t0; s.label = label; this.samples.push(s); log('sample', s); ev('gc_sample', { label, heapUsed: s.heapUsed, rss: s.rss, timers: s.timers?.liveTimeouts, connections: s.lobby.connections, rooms: s.lobby.rooms }); return s; }
  segmentStart(name) { this.segment = name; M.segments.push({ name, t: Date.now() - M.t0 }); ev('segment', { name }); }
}

/** Host creates, players join and are approved into seats, spectators join. */
async function makeRoom(H, tag, { players, spectators = 0, maxPlayers = 10, prefix }) {
  H.pausedRooms.add(tag);
  const host = H.bot(prefix + '0', tag); await host.register();
  host.connect({ type: 'create', nickname: host.name, game: 'holdem', maxPlayers, reviewIndex: true });
  await until(() => host.room?.code, 'create ' + tag);
  host.send({ type: 'requestSeat', seat: 0 }); await until(() => host.me()?.seat === 0, 'host seat');
  const code = host.room.code, list = [host];
  for (let i = 1; i < players; i++) {
    const b = H.bot(prefix + i, tag); await b.register();
    b.connect({ type: 'join', code, nickname: b.name, reviewIndex: true }); await until(() => b.room?.code === code, 'join');
    b.seatWanted = i; b.onRoom(b.room); await until(() => b.me()?.seat === i, 'seat ' + b.name, 15000);
    list.push(b);
  }
  const specs = [];
  for (let i = 0; i < spectators; i++) specs.push(await addSpectator(H, tag, code, prefix + 's' + i));
  feat('roomsCreated'); H.pausedRooms.delete(tag);
  return { tag, code, host, players: list, spectators: specs };
}
async function addSpectator(H, tag, code, name) {
  const b = H.bot(name, tag); b.autoRebuy = false; b.spectator = true; await b.register();
  b.connect({ type: 'join', code, nickname: b.name, reviewIndex: true }); await until(() => b.room?.code === code, 'spectator join');
  feat('spectatorsJoined'); return b;
}
async function safe(name, fn) { try { await fn(); } catch (e) { ev('step_failed', { step: name, msg: String(e?.message ?? e).slice(0, 160) }); } }
async function until(fn, what, ms = 10000) { const end = Date.now() + ms; while (Date.now() < end) { try { const v = fn(); if (v) return v; } catch {} await sleep(50); } throw new Error('timeout: ' + what); }
async function waitTurn(bots, pred, ms = 120000) { const end = Date.now() + ms; while (Date.now() < end) { for (const b of bots) { const h = b.room?.holdem; if (b.online && h && h.actorId === b.id && h.street !== 'complete' && pred(b, h)) return b; } await sleep(100); } return null; }
async function leaveAll(bots) { for (const b of bots) { b.wantRoom = false; b.lastSentType = 'leave'; b.send({ type: 'leave' }); feat('leaveSent'); await sleep(rnd(200, 600)); } await sleep(1500); for (const b of bots) { b.stopAll(); if (b.socket) { b.socket.__intentional = true; try { b.socket.close(); } catch {} } } }

// =====================================================================================================================
// scripted fault / feature events (used by both 'six' and 'soak')
// =====================================================================================================================
const F = {
  async normalDrop(b, ms) { ev('fault_normal_drop', { bot: b.name, ms }); b.goOffline(); await sleep(ms); b.goOnline('normal_drop'); await until(() => b.online, 'return ' + b.name, 20000); ev('fault_normal_drop_back', { bot: b.name }); },
  async dropOnTurn(room, ms) {
    const done = new Promise(res => {
      const candidates = room.players.filter(b => b !== room.host && b.online);
      for (const b of candidates) b.dropOnTurn = h => { for (const c of candidates) c.dropOnTurn = null; const t = Date.now(); ev('fault_turn_drop', { bot: b.name, street: h.street });
        b.goOffline(); const hid = h.id, rev = h.revision;
        until(() => { const v = room.host.room?.holdem; return v && (v.id !== hid || v.revision > rev); }, 'auto action', 40000).then(() => { const dt = Date.now() - t; M.autoActionMs = [...(M.autoActionMs ?? []), dt]; ev('auto_action_observed', { bot: b.name, ms: dt }); feat('autoActionAfterDrop'); })
          .catch(() => ev('auto_action_missing', { bot: b.name })).finally(async () => { await sleep(ms); b.goOnline('turn_drop'); res(b); }); };
    });
    const b = await Promise.race([done, sleep(180000).then(() => null)]);
    if (b) await until(() => b.online, 'return', 20000).catch(() => ev('return_failed', { bot: b.name }));
  },
  async allInDrop(room, ms) {
    const candidates = room.players.filter(b => b !== room.host && b.online);
    const done = new Promise(res => { for (const b of candidates) b.allInThenDrop = () => { for (const c of candidates) c.allInThenDrop = null; ev('fault_allin_drop', { bot: b.name }); b.goOffline(); setTimeout(() => { b.goOnline('allin_drop'); res(b); }, ms); }; });
    const b = await Promise.race([done, sleep(240000).then(() => null)]);
    for (const c of candidates) c.allInThenDrop = null;
    if (b) { await until(() => b.online, 'return', 20000).catch(() => ev('return_failed', { bot: b.name })); feat('allInDropReturned'); }
  },
  async simultaneous(bots, downMs) { ev('fault_simultaneous', { n: bots.length, downMs }); for (const b of bots) b.goOffline(); await sleep(downMs); for (const b of bots) b.goOnline('simultaneous');
    const ok = await until(() => bots.every(b => b.online), 'all back', 30000).then(() => true, () => false); ev('fault_simultaneous_back', { ok, back: bots.filter(b => b.online).length, n: bots.length }); },
  async takeover(b) { // same account, second connection (other device / same Wi-Fi), old socket is replaced (4003)
    ev('fault_takeover', { bot: b.name }); const old = b.socket; if (old) old.__takeoverExpected = true;
    b.reconnectStarted = Date.now(); b.connect({ type: 'currentRoom', previousCode: b.code, reviewIndex: true }, { takeover: true });
    await until(() => b.online, 'takeover', 15000).then(() => feat('takeoverOk'), () => ev('takeover_failed', { bot: b.name })); },
  async authOutage(H, ms) { ev('fault_auth_outage', { ms }); await H.server.auth('outage'); await sleep(ms); await H.server.auth('ok'); ev('fault_auth_outage_end', { ms }); },
  async transferHost(room, to) { const from = room.players.find(b => b.room?.hostId === b.id) ?? room.host; from.lastSentType = 'transferHost'; from.send({ type: 'transferHost', playerId: to.id }); await until(() => to.room?.hostId === to.id, 'transfer', 10000); ev('host_transfer', { from: from.name, to: to.name }); feat('manualHostTransfer'); return from; },
  async standAndReseat(b, waitMs) { b.lastSentType = 'standUp'; b.send({ type: 'standUp' }); feat('standUpSent'); await until(() => { const me = b.me(); return me && (me.seat === null || me.seat === undefined); }, 'stood', 120000); feat('stoodUp'); ev('stood_up', { bot: b.name });
    await sleep(waitMs); b.seatWanted = 0; b.onRoom(b.room); await until(() => { const me = b.me(); return me && me.seat !== null && me.seat !== undefined; }, 'reseated', 60000); feat('reseated'); ev('reseated', { bot: b.name }); },
};

// =====================================================================================================================
// plans
// =====================================================================================================================
function setupRun(plan, label) {
  const logDir = path.join(outDir, 'logs', `${plan}-${label}`); fs.mkdirSync(logDir, { recursive: true });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-737-'));
  LOG = fs.createWriteStream(path.join(logDir, 'harness.jsonl'), { flags: 'a' });
  return { logDir, dir };
}
function summarize(H, extra = {}) {
  const hands = [...M.hands.values()]; const done = hands.filter(h => h.completed !== null);
  const dist = a => { if (!a?.length) return { n: 0 }; const s = [...a].sort((x, y) => x - y), q = p => s[Math.min(s.length - 1, Math.floor(p * s.length))]; return { n: s.length, p50: q(0.5), p95: q(0.95), max: s[s.length - 1] }; };
  const byRoom = {}; for (const h of done) { const r = byRoom[h.room] ??= { completed: 0, sidePot: 0, showdown: 0, allIn: 0, river: 0, roomChipDiffs: 0 }; r.completed++; if (h.sidePots > 1) r.sidePot++; if (h.showdown) r.showdown++; if (h.allIn) r.allIn++; if (h.boardCards === 5) r.river++; if (h.roomStacks !== undefined && h.roomStacks !== h.roomPaidIn) r.roomChipDiffs++; }
  const actsAnswered = M.acts.advanced + M.acts.errored + M.acts.unanswered;
  return { generatedAt: new Date().toISOString(), wallMinutes: Math.round((Date.now() - M.t0) / 600) / 100, hands: { started: hands.length, completed: done.length, byRoom },
    acts: { ...M.acts, successRate: M.acts.sent ? Math.round(M.acts.advanced / M.acts.sent * 10000) / 100 : null, accounted: actsAnswered }, actKinds: M.actKinds,
    sent: M.sent, errors: M.errors, errorByType: M.errorByType, errorMessages: M.errorMessages, rejected: M.rejected,
    connections: { unexpectedCloses: M.unexpectedCloses, expectedCloses: M.expectedCloses, closeCodes: M.closes.reduce((o, c) => { const k = `${c.code}:${c.reason}:${c.expected ? 'expected' : 'UNEXPECTED'}`; o[k] = (o[k] ?? 0) + 1; return o; }, {}), reconnectOk: M.reconnectOk, reconnectMs: dist(M.reconnectMs), pongTimeouts: M.pongTimeouts, pongMs: dist(M.pongMs) },
    autoActionMs: dist(M.autoActionMs), dupViolations: M.dupViolations, chipViolations: M.chipViolations, stalls: M.stalls, features: M.features,
    social: { chatsReceived: M.chatsReceived, reactionsReceived: M.reactionsReceived, reviews: M.reviews, reviewNotModified: M.reviewNotModified },
    serverExits: H.server.exits, serverStderrLines: H.server.stderr.length, serverStderrHead: H.server.stderr.slice(0, 20), fatal: H.server.fatal,
    segments: M.segments, events: M.events.filter(e => e.kind !== 'gc_sample'), gcSamples: H.samples.filter(s => s.gc).map(s => ({ label: s.label, at: s.at, rss: s.rss, heapUsed: s.heapUsed, external: s.external, timers: s.timers,  tcp: (s.resources.TCPSocketWrap ?? 0) + (s.resources.TCPServerWrap ?? 0), lobby: s.lobby, files: s.files })),
    ...extra };
}
function readDbs(dir) {
  // after the server stopped: integrity + counts (no ids printed)
  const { DatabaseSync } = require('node:sqlite');
  const out = {};
  for (const f of ['state.sqlite', 'stats.sqlite']) {
    const p = path.join(dir, f); if (!fs.existsSync(p)) { out[f] = null; continue; }
    const db = new DatabaseSync(p, { readOnly: true });
    try {
      const o = { bytes: fs.statSync(p).size, sha256: crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'), integrity: db.prepare('PRAGMA integrity_check').get().integrity_check };
      if (f === 'stats.sqlite') {
        o.recordedHands = db.prepare('SELECT COUNT(*) n FROM recorded_hands').get().n;
        o.accountResults = db.prepare('SELECT COUNT(*) n FROM account_results').get().n;
        o.accounts = db.prepare('SELECT COUNT(DISTINCT account_id) n FROM account_results').get().n;
        o.handsNotZeroSum = db.prepare('SELECT COUNT(*) n FROM (SELECT hand_id FROM account_results GROUP BY hand_id HAVING SUM(net_chips) != 0)').get().n;
        o.netTotal = db.prepare('SELECT COALESCE(SUM(net_chips),0) s FROM account_results').get().s;
        o.wins = db.prepare('SELECT COALESCE(SUM(won),0) s FROM account_results').get().s;
      } else {
        const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r => r.name); o.tables = tables;
      }
      out[f] = o;
    } finally { db.close(); }
  }
  return out;
}
function loadCheckpoint(dir) {
  const imp = require('node:sqlite'); const db = new imp.DatabaseSync(path.join(dir, 'state.sqlite'), { readOnly: true });
  try { const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r => r.name); const t = tables[0]; const row = db.prepare(`SELECT * FROM ${t} LIMIT 1`).get(); const json = Object.values(row).find(v => typeof v === 'string' && v.startsWith('{')); return json ? JSON.parse(json) : null; }
  finally { db.close(); }
}
function finish(plan, label, H, extra, dir) {
  const result = summarize(H, extra);
  const file = path.join(outDir, 'results', `${plan}-${label}.json`); fs.writeFileSync(file, JSON.stringify(result, null, 1));
  fs.writeFileSync(path.join(outDir, 'logs', `${plan}-${label}`, 'samples.json'), JSON.stringify(H.samples));
  LOG?.end();
  if (process.env.KEEP_DATA === '1') console.log('kept', dir); else { try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }); } catch (e) { console.log('temp cleanup deferred (Windows file lock):', path.basename(dir), e.code); } }
  console.log('RESULT', file);
  const s = result; console.log(JSON.stringify({ hands: s.hands, acts: s.acts, unexpectedCloses: s.connections.unexpectedCloses, chipViolations: s.chipViolations.length, dup: s.dupViolations.length, stalls: s.stalls.length, fatal: s.fatal, stderr: s.serverStderrLines }, null, 1));
}

// ---------------- plan: six (scenario A: 6-player single room, every feature at least once) ----------------
async function planSix(o) {
  const { logDir, dir } = setupRun('six', o.label);
  const server = await new ServerProc(dir, logDir).start(); const H = new Harness(server);
  const stopAt = Date.now() + o.minutes * 60000; const stop = () => stopAt;
  const sampling = H.sampleLoop(15000, stop);
  H.segmentStart('setup');
  const A = await makeRoom(H, 'A', { players: 6, spectators: 1, maxPlayers: 6, prefix: 'a' });
  for (const b of [...A.players, ...A.spectators]) b.socialLoop(stop);
  await H.gcSample('start');
  A.host.send({ type: 'startHand', previousHandId: null }); feat('firstHandStarted');
  H.segmentStart('normal');
  await sleep(o.minutes * 60000 * 0.25);
  H.segmentStart('features');
  await F.normalDrop(A.players[2], 4000);
  await F.dropOnTurn(A, 6000);
  await F.allInDrop(A, 8000);
  await F.takeover(A.players[4]);
  const prevHost = await F.transferHost(A, A.players[1]);
  await F.normalDrop(prevHost, 5000); // manual transfer, then the previous host reconnects: role stays with the new host
  if (A.players[1].room.hostId !== A.players[1].id) ev('host_after_reconnect_wrong', {}); else feat('hostKeptAfterReconnect');
  await F.standAndReseat(A.players[3], 15000);
  await F.authOutage(H, 5000);
  await A.players[5].refreshToken();
  H.segmentStart('normal2');
  while (Date.now() < stopAt - 30000) await sleep(1000);
  H.segmentStart('close');
  await H.gcSample('before_close');
  await leaveAll([...A.spectators, ...A.players.slice(1), A.players[0]]);
  await sleep(2000);
  const after = await H.gcSample('after_close');
  await sampling;
  const counts = await server.stop();
  finish('six', o.label, H, { serverCounts: counts, db: readDbs(dir), roomsAfterClose: after.lobby.rooms }, dir);
}

// ---------------- plan: soak (10-player room, 2nd room + spectators, fault segment, 2-3 h) ----------------
async function planSoak(o) {
  const { logDir, dir } = setupRun('soak', o.label);
  const server = await new ServerProc(dir, logDir).start(); const H = new Harness(server);
  const total = o.minutes * 60000, start = Date.now(), at = f => start + total * f;
  let stopAt = start + total; const stop = () => stopAt;
  const sampling = H.sampleLoop(30000, stop);
  H.segmentStart('setup');
  await H.gcSample('empty_server');
  const A = await makeRoom(H, 'A', { players: 10, maxPlayers: 10, prefix: 'a' });
  for (const b of A.players) b.socialLoop(stop);
  A.host.send({ type: 'startHand', previousHandId: null }); feat('firstHandStarted');
  await sleep(60000); await H.gcSample('start_room_A');
  H.segmentStart('normal_A_only');
  while (Date.now() < at(0.27)) await sleep(1000);
  H.segmentStart('normal_two_rooms');
  const B = await makeRoom(H, 'B', { players: 6, spectators: 2, maxPlayers: 6, prefix: 'b' });
  const specA = [await addSpectator(H, 'A', A.code, 'as0'), await addSpectator(H, 'A', A.code, 'as1')];
  for (const b of [...B.players, ...B.spectators, ...specA]) b.socialLoop(stop);
  B.host.send({ type: 'startHand', previousHandId: null });
  ev('peak_connections', { connections: H.bots.filter(b => b.online).length, rooms: 2 });
  while (Date.now() < at(0.5)) await sleep(1000);
  await H.gcSample('before_faults');
  H.segmentStart('faults');
  await safe("F.normalDrop(A.players[3], 5000)", () => F.normalDrop(A.players[3], 5000)); await sleep(30000);
  await safe("F.dropOnTurn(A, 15000)", () => F.dropOnTurn(A, 15000)); await sleep(30000);
  await safe("F.allInDrop(B, 20000)", () => F.allInDrop(B, 20000)); await sleep(30000);
  await safe("F.simultaneous([B.players[2], B.players[", () => F.simultaneous([B.players[2], B.players[3], B.players[4]], 4000)); await sleep(30000);
  // long outage beyond the 3-minute seat hold: seat released after the hand, chips kept, re-seat with host approval
  const longB = A.players[7]; const longDone = (async () => { await safe("F.normalDrop(longB, 200000)", () => F.normalDrop(longB, 200000)); longB.seatWanted = 7; longB.onRoom(longB.room); await until(() => longB.me()?.seat !== null && longB.me()?.seat !== undefined, 'reseat after long', 120000).then(() => feat('reseatAfterLongOutage'), () => ev('reseat_after_long_failed', {})); })();
  await sleep(20000);
  await safe("F.simultaneous(A.players.filter((b, i) =", () => F.simultaneous(A.players.filter((b, i) => [1, 2, 4, 5, 6, 8, 9].includes(i)).concat(specA), 2000)); await sleep(30000);
  await safe("F.takeover(A.players[2])", () => F.takeover(A.players[2])); await safe("F.takeover(B.players[1])", () => F.takeover(B.players[1])); await sleep(20000);
  for (const b of H.bots) { await b.refreshToken(); await sleep(rnd(200, 800)); }
  ev('tokens_refreshed', { n: H.bots.length }); await sleep(30000);
  await safe("F.authOutage(H, 6000)", () => F.authOutage(H, 6000)); await sleep(30000);
  await safe("F.authOutage(H, 45000)", () => F.authOutage(H, 45000)); await sleep(60000);
  await longDone;
  // manual host transfer, then the previous host drops and returns
  const prevA = await F.transferHost(A, A.players[1]).catch(e => { ev("step_failed", { step: "transferHost", msg: String(e.message) }); return A.host; }); await safe("F.normalDrop(prevA, 8000)", () => F.normalDrop(prevA, 8000));
  if (A.players[1].room?.hostId === A.players[1].id) feat('hostKeptAfterReconnect'); else ev('host_after_reconnect_wrong', {});
  await sleep(30000);
  // host of B goes away beyond RECONNECT_MS (5 min): automatic succession, then comes back and rejoins
  const hostB = B.host; ev('fault_host_long_drop', { bot: hostB.name }); hostB.goOffline(); hostB.rejoinOnNoRoom = true;
  const succession = until(() => B.players[1].room?.hostId && B.players[1].room.hostId !== hostB.id, 'auto succession', 400000).then(() => { feat('autoHostSuccession'); ev('auto_host_succession', { to: H.nameOf(B.players[1].room.hostId) }); }, () => ev('auto_host_succession_missing', {}));
  await safe("F.standAndReseat(A.players[5], 20000)", () => F.standAndReseat(A.players[5], 20000));
  await succession; await sleep(5000);
  hostB.seatWanted = 0; hostB.goOnline('after_expiry');
  await until(() => hostB.me()?.seat !== null && hostB.me()?.seat !== undefined, 'old host reseated', 120000).then(() => feat('oldHostReseated'), () => ev('old_host_reseat_failed', {}));
  H.segmentStart('normal_after_faults');
  while (Date.now() < at(0.9)) await sleep(1000);
  await H.gcSample('before_room_B_close');
  H.segmentStart('close_room_B');
  await leaveAll([...B.spectators, ...specA, ...B.players]);
  await sleep(5000); await H.gcSample('after_room_B_close');
  H.segmentStart('normal_A_final');
  while (Date.now() < stopAt - 60000) await sleep(1000);
  H.segmentStart('close_all');
  await H.gcSample('before_final_close');
  await leaveAll(A.players);
  await sleep(5000); const after = await H.gcSample('after_all_rooms_closed');
  await sleep(60000); const idle = await H.gcSample('idle_60s_after_close');
  stopAt = 0; await sampling;
  const counts = await server.stop();
  finish('soak', o.label, H, { serverCounts: counts, db: readDbs(dir), roomsAfterClose: after.lobby.rooms, idleAfterClose: { rss: idle.rss, heapUsed: idle.heapUsed, timers: idle.timers } }, dir);
}

// ---------------- plan: restart (real process kill + restart scenes) ----------------
async function planRestart(o) {
  const { logDir, dir } = setupRun('restart', o.label);
  const server = await new ServerProc(dir, logDir).start(); const H = new Harness(server);
  const scenes = [];
  const snap = room => { const r = room.room; return { hostName: H.nameOf(r.hostId), players: r.players.map(p => ({ n: p.nickname, seat: p.seat ?? null, stack: p.stack, paidIn: p.paidIn ?? null, pending: p.pendingChips ?? 0 })).sort((a, b) => a.n.localeCompare(b.n)),
    hand: r.holdem ? { number: r.holdem.number, street: r.holdem.street, pot: r.holdem.pot, revision: r.holdem.revision, stacks: r.holdem.players.map(p => p.stack + p.totalBet).reduce((s, v) => s + v, 0) } : null,
    seatRequests: (r.seatRequests ?? []).length, rebuyRequests: (r.rebuyRequests ?? []).length, reviews: (r.handReviewIndex ?? []).length, today: (r.todayResults?.players ?? []).map(p => ({ n: p.nickname, hands: p.hands, net: p.netChips })).sort((a, b) => a.n.localeCompare(b.n)), settingsRevision: r.settingsRevision }; };
  async function restart(how, bots) {
    for (const b of bots) { b.offline = true; if (b.socket) b.socket.__serverKill = true; }
    if (how === 'kill') await server.kill(); else await server.stop();
    await server.start(); ev('server_restarted', { how });
    for (const b of bots) { b.offline = false; b.wantRoom = true; b.reconnect('server_restart'); }
    await until(() => bots.every(b => b.online), 'reconnect after restart', 30000);
    await sleep(1500);
  }
  const A = await makeRoom(H, 'A', { players: 4, maxPlayers: 6, prefix: 'r' });
  for (const b of A.players) b.autoRebuy = false;
  const all = A.players;
  // R1 waiting room: settings changed, seats taken, no hand yet
  H.paused = true;
  A.host.send({ type: 'updateSettings', settings: { startingChips: 1000, smallBlind: 10, bigBlind: 20, turnSeconds: 45 }, expectedRevision: A.host.room.settingsRevision, requestId: 'r1' });
  await until(() => A.host.room.settings.turnSeconds === 45, 'settings');
  let before = snap(A.host); await restart('kill', all); let after = snap(A.host);
  scenes.push({ scene: 'R1 waiting room (kill)', before, after, same: JSON.stringify(before) === JSON.stringify(after) });
  // R2 mid-hand: a hand in progress with bets on flop
  H.paused = false; for (const b of all) b.paused = false;
  for (const b of all) b.holdActs = true;
  const origAct = Bot.prototype.act;
  A.host.send({ type: 'startHand', previousHandId: null });
  await until(() => A.host.room.holdem && A.host.room.holdem.street === 'flop', 'flop', 120000);
  // freeze bots' actions while snapshotting
  Bot.prototype.act = function () {};
  await sleep(500);
  before = snap(A.host); const handBefore = A.host.room.holdem.id;
  await restart('kill', all); after = snap(A.host);
  const sameHand = A.host.room.holdem?.id === handBefore;
  scenes.push({ scene: 'R2 mid-hand on flop (kill)', before, after, sameHand, same: JSON.stringify(before.players) === JSON.stringify(after.players) && before.hand?.pot === after.hand?.pot && before.hand?.stacks === after.hand?.stacks });
  Bot.prototype.act = origAct; for (const b of all) b.acted.clear(); for (const b of all) if (b.room) b.onRoom(b.room);
  await until(() => A.host.room.holdem?.id === handBefore && A.host.room.holdem.street === 'complete', 'restored hand completes', 120000).then(() => feat('restoredHandCompleted'), () => ev('restored_hand_not_completed', {}));
  // R3 right after settlement (before the next hand): review, today results, stats once
  H.paused = true;
  await until(() => A.host.room.holdem?.street === 'complete', 'complete');
  await sleep(300);
  before = snap(A.host); await restart('kill', all); after = snap(A.host);
  scenes.push({ scene: 'R3 settled hand, before next hand (kill)', before, after, same: JSON.stringify(before.players) === JSON.stringify(after.players) && JSON.stringify(before.today) === JSON.stringify(after.today) && before.reviews === after.reviews });
  // R4 after manual host transfer
  await F.transferHost(A, A.players[2]);
  before = snap(A.host); await restart('kill', all); after = snap(A.host);
  scenes.push({ scene: 'R4 after manual host transfer (kill)', before, after, hostKept: after.hostName === A.players[2].name });
  // R5 pending seat request + pending rebuy request + approved-not-applied rebuy (no hand running)
  H.paused = true;
  const spec = await addSpectator(H, 'A', A.code, 'rs0'); spec.autoRebuy = false;
  const hostNow = all.find(b => b.room.hostId === b.id);
  hostNow.hostDuties = () => {}; // host does not decide while we look
  spec.send({ type: 'requestSeat', seat: 5 }); await until(() => (hostNow.room.seatRequests ?? []).length === 1, 'seat req');
  A.players[1].send({ type: 'requestRebuy', amount: 500, clientRequestId: crypto.randomUUID() }); await until(() => (hostNow.room.rebuyRequests ?? []).length === 1, 'rebuy req');
  before = snap(hostNow); await restart('kill', [...all, spec]); after = snap(hostNow);
  scenes.push({ scene: 'R5 pending seat + rebuy requests (kill)', before, after, seatRequestKept: after.seatRequests === before.seatRequests, rebuyRequestKept: after.rebuyRequests === before.rebuyRequests,
    clientsResend: null });
  // the app re-sends? (bots re-request as the app would after seeing no pending request)
  // R6 graceful stop (index.ts shutdown path) mid-hand
  delete hostNow.hostDuties; H.paused = false;
  hostNow.send({ type: 'startHand', previousHandId: hostNow.room.holdem?.id ?? null });
  await until(() => hostNow.room.holdem && hostNow.room.holdem.street !== 'complete', 'hand', 30000);
  Bot.prototype.act = function () {}; await sleep(500);
  before = snap(hostNow); const h6 = hostNow.room.holdem.id; await restart('graceful', [...all, spec]); after = snap(hostNow);
  scenes.push({ scene: 'R6 mid-hand (graceful stop)', before, after, sameHand: hostNow.room.holdem?.id === h6, same: JSON.stringify(before.players) === JSON.stringify(after.players) && before.hand?.pot === after.hand?.pot });
  Bot.prototype.act = origAct; for (const b of all) b.acted.clear(); for (const b of all) if (b.room) b.onRoom(b.room);
  await until(() => hostNow.room.holdem?.id !== h6 || hostNow.room.holdem?.street === 'complete', 'continues', 120000).then(() => feat('afterGracefulCompleted'), () => ev('after_graceful_not_completed', {}));
  // play a few more hands then close
  await sleep(60000);
  H.paused = true; await sleep(15000);
  const final = snap(hostNow);
  await leaveAll([spec, ...all]);
  await sleep(1500);
  const counts = await server.stop();
  finish('restart', o.label, H, { scenes, final, serverCounts: counts, db: readDbs(dir) }, dir);
}

// ---------------- plan: backup (FT-OPS-014: both SQLite files, consistent backup / restore) ----------------
async function planBackup(o) {
  const { logDir, dir } = setupRun('backup', o.label);
  const copyPair = (from, to) => { fs.mkdirSync(to, { recursive: true }); for (const f of ['state.sqlite', 'stats.sqlite']) fs.copyFileSync(path.join(from, f), path.join(to, f)); };
  const hash = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
  const result = { steps: [] };
  let server = await new ServerProc(dir, logDir).start(); let H = new Harness(server);
  const A = await makeRoom(H, 'A', { players: 3, maxPlayers: 6, prefix: 'k' });
  A.host.send({ type: 'startHand', previousHandId: null });
  await until(() => [...M.hands.values()].filter(h => h.completed !== null).length >= 4, '4 hands', 300000);
  // stats-only online backup while the server runs (VACUUM INTO on stats.sqlite; checkpoint is locked)
  const online = path.join(dir, 'online'); fs.mkdirSync(online);
  { const { DatabaseSync } = require('node:sqlite'); const db = new DatabaseSync(path.join(dir, 'stats.sqlite')); db.exec(`VACUUM INTO '${path.join(online, 'stats.sqlite').replace(/\\/g, '/')}'`); db.close(); }
  let checkpointCopyWhileRunning = 'ok'; { const { DatabaseSync } = require('node:sqlite'); try { const db = new DatabaseSync(path.join(dir, 'state.sqlite'), { readOnly: true }); db.prepare('SELECT 1').get(); db.prepare("SELECT name FROM sqlite_master").all(); db.close(); } catch (e) { checkpointCopyWhileRunning = 'locked: ' + String(e.message).slice(0, 60); } }
  result.steps.push({ step: 'online backup while running', statsVacuumInto: 'ok', checkpointReadWhileRunning: checkpointCopyWhileRunning });
  await until(() => [...M.hands.values()].filter(h => h.completed !== null).length >= 7, '7 hands', 300000);
  H.paused = true; await until(() => A.host.room.holdem?.street === 'complete', 'complete'); await sleep(300);
  const live = { players: A.host.room.players.map(p => ({ n: p.nickname, stack: p.stack })), today: A.host.room.todayResults };
  // consistent pair: graceful stop (final persist) then copy both files together
  for (const b of A.players) { b.socket.__serverKill = true; b.offline = true; }
  await server.stop();
  const pair = path.join(dir, 'pair'); copyPair(dir, pair);
  result.steps.push({ step: 'graceful stop + copy both files', hashesEqual: ['state.sqlite', 'stats.sqlite'].every(f => hash(path.join(dir, f)) === hash(path.join(pair, f))), dbs: readDbs(pair) });
  // restore into a new path, start, members reconnect
  server = new ServerProc(pair, logDir); server.tokens = H.server.tokens; await server.start(); H.server = server;
  for (const b of A.players) { b.offline = false; b.wantRoom = true; b.reconnect('restore'); }
  await until(() => A.players.every(b => b.online), 'reconnect restored', 30000); await sleep(1000);
  const restored = { players: A.host.room.players.map(p => ({ n: p.nickname, stack: p.stack })), today: A.host.room.todayResults };
  result.steps.push({ step: 'start on restored pair', roomRestored: !!A.host.room, chipsSame: JSON.stringify(live.players) === JSON.stringify(restored.players), todaySame: JSON.stringify(live.today) === JSON.stringify(restored.today) });
  H.paused = false; for (const b of A.players) if (b.room) b.onRoom(b.room);
  const n0 = [...M.hands.values()].filter(h => h.completed !== null).length;
  await until(() => [...M.hands.values()].filter(h => h.completed !== null).length >= n0 + 2, 'two more hands after restore', 300000).then(() => result.steps.push({ step: 'play after restore', handsAfter: 2, ok: true }), () => result.steps.push({ step: 'play after restore', ok: false }));
  H.paused = true; await until(() => A.host.room.holdem?.street === 'complete', 'complete', 60000).catch(() => {});
  await leaveAll(A.players); await sleep(1000);
  await server.stop();
  result.steps.push({ step: 'after restored run', dbs: readDbs(pair) });
  // mismatched pair (checkpoint newer than stats): what the restore would look like if the files came from different times
  const mixed = path.join(dir, 'mixed'); fs.mkdirSync(mixed); fs.copyFileSync(path.join(dir, 'state.sqlite'), path.join(mixed, 'state.sqlite')); fs.copyFileSync(path.join(online, 'stats.sqlite'), path.join(mixed, 'stats.sqlite'));
  const s2 = new ServerProc(mixed, logDir); s2.tokens = server.tokens; let mixedStart = 'started'; try { await s2.start(); await s2.stop(); } catch (e) { mixedStart = 'failed: ' + String(e.message).slice(0, 80); }
  result.steps.push({ step: 'mixed pair (checkpoint at stop, stats from earlier online backup)', start: mixedStart, statsBefore: readDbs(online)['stats.sqlite'], statsAfterStart: readDbs(mixed)['stats.sqlite'], note: 'hands settled between the two backup times are missing from friend stats; nothing re-processes them' });
  finish('backup', o.label, H, { backup: result, db: readDbs(dir) }, dir);
}

async function main() {
  if (process.argv[2] === 'child') return child();
  const plan = process.argv[2];
  const { values: a } = parseArgs({ args: process.argv.slice(3), options: { minutes: { type: 'string' }, label: { type: 'string', default: 'run' } } });
  const minutes = Number(a.minutes ?? ({ six: 12, soak: 150 }[plan] ?? 0));
  const o = { minutes, label: a.label };
  process.on('unhandledRejection', e => { ev('harness_unhandled', { msg: String(e?.message ?? e).slice(0, 200) }); console.error('harness unhandled', e); });
  const fn = { six: planSix, soak: planSoak, restart: planRestart, backup: planBackup }[plan];
  if (!fn) throw new Error('plan: six | soak | restart | backup');
  console.log('start', plan, JSON.stringify(o), new Date().toISOString());
  await fn(o);
  process.exit(0);
}
main().catch(e => { console.error('FAILED', e); try { LOG?.write(JSON.stringify({ type: 'fatal_harness', msg: String(e.stack ?? e) }) + '\n'); } catch {} process.exit(1); });
