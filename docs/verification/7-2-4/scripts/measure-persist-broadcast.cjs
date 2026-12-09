// LOCAL MEASUREMENT ONLY (7-2-4: checkpoint / broadcast bottleneck investigation; reusable by 7-2-6 under the same conditions).
// Product code is NOT modified: the server under test is the repository's apps/server/src, wired like apps/server/src/index.ts
// (serverConfig, SqliteStateStore for STATE_DB_PATH, FriendStatsStore for stats, seat-event sink to stdout, no game timing,
// no DEBUG_LOG), in a child process with a piped stdout (as on Railway). Differences from production, all measurement-only:
//   - authorize: a local fake-token table answered immediately (production calls a Supabase RPC per message: async, not measured)
//   - temp SQLite files in os.tmpdir() (deleted after each run); turn/next-hand/runout timings as scripts/measure-server-logs.cjs
//   - instrumentation inside the child only (mode timing|analysis): wrappers around JSON.stringify, ws send/emit,
//     HoldemHand prototype methods, the StateStore object and recordHand, plus the lobby's existing test-only faultHook
//     (called at checkpoint_saving / before_send / hand_settled / stats_recorded ...). mode=off installs none of them.
// Connection limits stay at production defaults (MAX_CONNECTIONS 240, MAX_CONNECTIONS_PER_IP 24, 30 messages / 10 s):
// each room's bots connect from their own loopback address 127.0.0.(2+room) so the per-IP limit is never the bottleneck.
//
//   node docs/verification/7-2-4/scripts/measure-persist-broadcast.cjs scenes --only s1x6,s5x6 [--samples 2] [--seconds 40] [--label x]
//   node docs/verification/7-2-4/scripts/measure-persist-broadcast.cjs census [--label x]
//   node docs/verification/7-2-4/scripts/measure-persist-broadcast.cjs summarize <result.json> ...
// Results: docs/verification/7-2-4/results/<kind>-<label>-<time>.json (aggregates only: no tokens, cards, payloads or paths).
'use strict';
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
const { fork } = require('node:child_process');
const { parseArgs } = require('node:util');
const { pathToFileURL } = require('node:url');
const { performance, monitorEventLoopDelay, PerformanceObserver } = require('node:perf_hooks');
if (process.env.NODE_ENV === 'production' || process.env.RAILWAY_ENVIRONMENT || process.env.CF_PAGES) throw new Error('Local measurement refuses to run in a deployed environment');
const root = path.resolve(__dirname, '../../../..');
const WS = () => require(path.join(root, 'apps/server/node_modules/ws'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const r3 = v => Math.round(v * 1000) / 1000;
function dist(values) {
  if (!values.length) return { n: 0 };
  const s = Float64Array.from(values).sort(), q = p => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  let sum = 0; for (const v of s) sum += v;
  return { n: s.length, mean: r3(sum / s.length), p50: r3(q(0.5)), p95: r3(q(0.95)), p99: r3(q(0.99)), max: r3(s[s.length - 1]), sum: r3(sum) };
}

// =====================================================================================================================
// child: the server under test
// =====================================================================================================================
async function child() {
  const opts = JSON.parse(process.argv[3]);
  const imp = rel => import(pathToFileURL(path.join(root, rel)).href);
  const { createAppServer } = await imp('apps/server/src/http.ts');
  const { attachLobby } = await imp('apps/server/src/lobby.ts');
  const { serverConfig } = await imp('apps/server/src/config.ts');
  const { SqliteStateStore } = await imp('apps/server/src/stateStore.ts');
  const { FriendStatsStore } = await imp('apps/server/src/FriendStatsStore.ts');
  const { HoldemHand } = await imp('apps/server/src/holdem/hand.ts');
  const WebSocket = WS();
  const tokens = new Map();
  const config = serverConfig({ ...process.env, PORT: '3000', HOST: '127.0.0.1', ...(opts.durable ? { STATE_DB_PATH: path.join(opts.dir, 'state.sqlite') } : {}) });
  const realStore = opts.durable ? new SqliteStateStore(config.statePath) : undefined;
  const stats = opts.durable ? new FriendStatsStore(path.join(opts.dir, 'stats.sqlite')) : undefined;
  const I = opts.mode !== 'off', A = opts.mode === 'analysis';
  const now = () => performance.now();

  // ---- counters ------------------------------------------------------------------------------------------------
  let C;
  const reset = () => { C = {
    saves: 0, saveFail: 0, saveBytes: 0, saveBuild: [], saveStr: [], saveSql: [], saveTotal: [], saveSize: [], saveTags: {},
    loads: 0, loadMs: [], statsTx: 0, statsMs: [], gameState: 0, gameStateMs: [], gameStateBytes: [],
    ckSave: 0, ckSaveMs: 0, ckGameState: 0, ckGameStateMs: 0,
    broadcasts: 0, broadcastRecipients: 0, bSnap: [], bStr: [], bSend: [], bTotal: [], bMsgBytes: [], bPerRecipient: [], roomOutside: 0,
    joinedMsgs: 0, wsSends: 0, wsSendMs: [], wsBytes: 0, wsByType: {}, maxBuffered: 0,
    strCalls: {}, strMs: {},
    hand: {}, settles: 0, nextHandsBuilt: 0, actRejected: 0,
    req: [], timeline: [], gc: { n: 0, ms: 0, max: 0 },
    an: { saves: 0, identical: 0, onlySavedAt: 0, changed: 0, roomSlots: 0, roomsChanged: 0, changedHist: {}, msgCompared: 0, msgRepeat: 0,
      commonBytes: 0, privateBytes: 0, splitMsgs: 0, splitMismatch: 0, bytesByReviews: {} },
  }; };
  reset();
  const handCount = (name, ms) => { const h = C.hand[name] ??= { n: 0, ms: [] }; h.n++; h.ms.push(ms); };

  // ---- instrumentation (mode timing|analysis) ------------------------------------------------------------------
  let tSaving = 0, inSaveBuild = false, inSave = false, curSave = null, bctx = null, gsCloneAcc = 0, nextSaveTag;
  let pendingWork = [], joinedPending = null;
  const prevSocketMsg = new WeakMap();
  let prevSave = null, prevRooms = new Map();
  function finalizeB() {
    if (!bctx) return;
    const b = bctx; bctx = null;
    const total = b.mark - b.t0;
    C.broadcasts++; C.broadcastRecipients += b.recipients;
    C.bSnap.push(b.snap); C.bStr.push(b.str); C.bSend.push(b.send); C.bTotal.push(total);
    if (b.recipients) C.bPerRecipient.push(total / b.recipients);
    const room = b.sockets[0]?.__room ?? '?';
    const persistMs = b.work.reduce((s, w) => s + w.ms, 0);
    C.timeline.push({ start: b.work.length ? Math.min(b.t0, ...b.work.map(w => w.start)) : b.t0, end: b.mark, room, persistMs, broadcastMs: total });
    b.room = room;
    if (A && b.msgs.length) splitCommon(b.msgs);
  }
  function flushWork() { if (!bctx && pendingWork.length) { const w = pendingWork.splice(0); C.timeline.push({ start: w[0].start, end: Math.max(...w.map(x => x.end)), room: '-', persistMs: w.reduce((s, x) => s + x.ms, 0), broadcastMs: 0 }); } }
  function splitCommon(msgs) {
    // Viewer-specific fields are removed; what remains must be identical for every recipient of one broadcast.
    let first;
    for (const text of msgs) {
      const m = JSON.parse(text), r = m.room, h = r.holdem;
      for (const k of ['seatNotice', 'rebuyNotice', 'preAction', 'seatRestore', 'handReviews']) delete r[k];
      if (h) { delete h.legal; delete h.canReveal; delete h.serverNow; if (h.runout) h.runout.card = null; for (const p of h.players) p.cards = p.revealed ? p.cards : null; }
      const common = origStringify(m);
      C.an.splitMsgs++; C.an.commonBytes += common.length; C.an.privateBytes += text.length - common.length;
      if (first === undefined) first = common; else if (first !== common) C.an.splitMismatch++;
    }
  }
  function analyzeSave(state, out) {
    const a = C.an; a.saves++;
    const strip = out.replace(/"savedAt":\d+/, '"savedAt":0');
    if (prevSave && out === prevSave.out) a.identical++;
    else if (prevSave && strip === prevSave.strip) a.onlySavedAt++;
    else a.changed++;
    const rooms = new Map(state.rooms.map(r => [r.code, origStringify(r)]));
    let changed = 0; for (const [code, s] of rooms) if (prevRooms.get(code) !== s) changed++;
    for (const code of prevRooms.keys()) if (!rooms.has(code)) changed++;
    a.roomSlots += rooms.size; a.roomsChanged += changed; a.changedHist[changed] = (a.changedHist[changed] ?? 0) + 1;
    prevSave = { out, strip }; prevRooms = rooms;
  }
  const origStringify = JSON.stringify;
  if (I) {
    JSON.stringify = function (v, r, s) {
      const t0 = now(), out = origStringify(v, r, s), t1 = now(), d = t1 - t0;
      let cat = 'other';
      if (inSave) { cat = 'checkpoint'; if (curSave) { curSave.str += d; curSave.bytes = out ? out.length : 0; if (A) curSave.out = out; } }
      else if (v && typeof v === 'object') {
        if (v.type === 'room') {
          cat = 'room';
          if (bctx) { bctx.snap += t0 - bctx.mark; bctx.str += d; bctx.mark = t1; if (A) bctx.msgs.push(out); } else C.roomOutside++;
          if (A) { const n = v.room.handReviewIndex?.length ?? v.room.handReviews?.length ?? 0; const slot = C.an.bytesByReviews[n] ??= { n: 0, bytes: 0 }; slot.n++; slot.bytes += out.length; }
        } else if (v.type === 'joined') { cat = 'joined'; joinedPending = v.room.code; }
        else if (Array.isArray(v) && v.length === 2 && v[0] && typeof v[0] === 'object' && 'code' in v[0] && 'players' in v[0]) {
          cat = 'gameState'; C.gameState++; C.gameStateMs.push(d + gsCloneAcc); gsCloneAcc = 0; C.gameStateBytes.push(out.length);
        } else if (typeof v.type === 'string') cat = 'msg:' + v.type;
      }
      C.strCalls[cat] = (C.strCalls[cat] ?? 0) + 1; C.strMs[cat] = (C.strMs[cat] ?? 0) + d;
      return out;
    };
    const ck = HoldemHand.prototype.checkpoint;
    HoldemHand.prototype.checkpoint = function () {
      const t = now(), out = ck.call(this), d = now() - t;
      if (inSaveBuild) { C.ckSave++; C.ckSaveMs += d; } else { C.ckGameState++; C.ckGameStateMs += d; gsCloneAcc += d; }
      return out;
    };
    let depth = 0;
    for (const name of ['act', 'timeout', 'revealRiver', 'depart']) {
      const orig = HoldemHand.prototype[name];
      HoldemHand.prototype[name] = function (...args) {
        if (depth) return orig.apply(this, args);
        const kind = name === 'timeout' ? (this.runout ? (this.runout.phase === 'squeezing' ? 'runout_squeeze' : 'runout_step') : 'turn_timeout') : name;
        const wasComplete = this.complete; depth++;
        const t = now();
        try { return orig.apply(this, args); }
        catch (e) { if (name === 'act') C.actRejected++; throw e; }
        finally { depth--; const d = now() - t; handCount(kind, d); if (!wasComplete && this.complete) { C.settles++; handCount('settling_' + kind, d); } }
      };
    }
    const send = WebSocket.prototype.send;
    WebSocket.prototype.send = function (data, ...rest) {
      const t0 = now(), out = send.call(this, data, ...rest), t1 = now(), d = t1 - t0;
      C.wsSends++; C.wsSendMs.push(d); const len = data.length; C.wsBytes += len;
      if (this.bufferedAmount > C.maxBuffered) C.maxBuffered = this.bufferedAmount;
      const type = typeof data === 'string' ? data.slice(9, data.indexOf('"', 9)) : 'binary';
      const slot = C.wsByType[type] ??= { n: 0, bytes: 0 }; slot.n++; slot.bytes += len;
      if (type === 'room') {
        if (bctx) {
          bctx.send += d; bctx.mark = t1; bctx.recipients++; bctx.sockets.push(this); C.bMsgBytes.push(len);
          if (A) { C.an.msgCompared++; if (prevSocketMsg.get(this) === data) C.an.msgRepeat++; prevSocketMsg.set(this, data); }
        }
        if (this.__actRecv !== undefined) { C.req.push({ recv: this.__actRecv, sent: t1, ctx: bctx, room: this.__room }); this.__actRecv = undefined; }
      } else if (type === 'joined') { C.joinedMsgs++; if (joinedPending) this.__room = joinedPending; joinedPending = null; }
      return out;
    };
    const emit = WebSocket.prototype.emit;
    WebSocket.prototype.emit = function (ev, ...a) {
      if (ev === 'message' && Buffer.isBuffer(a[0]) && a[0].indexOf('"type":"act"') === 1) this.__actRecv = now();
      return emit.call(this, ev, ...a);
    };
    new PerformanceObserver(list => { for (const e of list.getEntries()) { C.gc.n++; C.gc.ms += e.duration; if (e.duration > C.gc.max) C.gc.max = e.duration; } }).observe({ entryTypes: ['gc'] });
  }
  let armed = null;
  const faultHook = point => {
    if (I) {
      if (point === 'checkpoint_saving') { tSaving = now(); inSaveBuild = true; }
      else if (point === 'before_send') { finalizeB(); const t = now(); bctx = { t0: t, mark: t, snap: 0, str: 0, send: 0, recipients: 0, sockets: [], work: pendingWork.splice(0), msgs: [] }; queueMicrotask(finalizeB); }
      else if (point === 'hand_settled') nextSaveTag = 'settled_hand';
      else if (point === 'stats_recorded') nextSaveTag = 'settlement_commit';
      else if (point === 'next_hand_built') C.nextHandsBuilt++;
    }
    if (armed === point) { armed = null; throw new Error('7-2-4 injected fault at ' + point); }
  };
  const store = realStore && (I ? {
    load() { const t = now(); try { return realStore.load(); } finally { C.loads++; C.loadMs.push(now() - t); } },
    save(state) {
      const t1 = now(); inSaveBuild = false;
      curSave = { start: tSaving || t1, build: tSaving ? t1 - tSaving : 0, str: 0, bytes: 0 };
      inSave = true; let ok = false;
      try { realStore.save(state); ok = true; }
      finally {
        inSave = false; const t2 = now(), s = curSave; curSave = null; tSaving = 0;
        C.saves++; if (!ok) C.saveFail++;
        C.saveBuild.push(s.build); C.saveStr.push(s.str); C.saveSql.push(t2 - t1 - s.str); C.saveTotal.push(t2 - s.start); C.saveSize.push(s.bytes); C.saveBytes += s.bytes;
        const tag = nextSaveTag ?? 'plain'; nextSaveTag = undefined; C.saveTags[tag] = (C.saveTags[tag] ?? 0) + 1;
        pendingWork.push({ start: s.start, end: t2, ms: t2 - s.start, kind: 'save' }); queueMicrotask(flushWork);
        if (A && ok && s.out) analyzeSave(state, s.out);
      }
    },
  } : realStore);
  const recordHand = stats && ((id, players) => {
    const t = now();
    try { stats.record(id, players); }
    finally { if (I) { const t2 = now(); C.statsTx++; C.statsMs.push(t2 - t); pendingWork.push({ start: t, end: t2, ms: t2 - t, kind: 'stats' }); queueMicrotask(flushWork); } }
  });
  const server = createAppServer(() => true, undefined, []);
  let fatal = 0;
  const lobby = attachLobby(server, { ...config, authorize: async token => tokens.get(token) ?? null, store, recordHand, faultHook,
    onFatal: () => { fatal++; },
    seatEvents: config.seatEventLog ? entry => (entry.level === 'error' ? console.error : console.info)(origStringify(entry)) : undefined,
    gameTiming: undefined, ...opts.timing });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const loop = monitorEventLoopDelay({ resolution: 10 });
  let cpu0, elu0, t0, rssMax = 0, heapMax = 0, memTimer;
  process.on('message', m => {
    if (m.type === 'tokens') for (const [t, id] of m.tokens) tokens.set(t, id);
    if (m.type === 'arm') armed = m.point;
    if (m.type === 'counters') process.send({ type: 'counters', id: m.id, c: numericCounters() });
    if (m.type === 'start') {
      reset(); loop.enable(); loop.reset(); cpu0 = process.cpuUsage(); elu0 = performance.eventLoopUtilization(); t0 = now(); rssMax = 0; heapMax = 0;
      memTimer = setInterval(() => { const u = process.memoryUsage(); rssMax = Math.max(rssMax, u.rss); heapMax = Math.max(heapMax, u.heapUsed); }, 500);
      process.send({ type: 'started', t0 });
    }
    if (m.type === 'stop') {
      clearInterval(memTimer);
      const cpu = process.cpuUsage(cpu0), wall = now() - t0, elu = performance.eventLoopUtilization(elu0); loop.disable();
      const u = process.memoryUsage();
      process.send({ type: 'report', report: {
        wallMs: r3(wall), cpuPercent: r3(100 * (cpu.user + cpu.system) / 1000 / wall), cpuUserMs: r3(cpu.user / 1000), cpuSystemMs: r3(cpu.system / 1000),
        eventLoopUtilization: r3(elu.utilization), loopDelayMs: { mean: r3(loop.mean / 1e6), p50: r3(loop.percentile(50) / 1e6), p95: r3(loop.percentile(95) / 1e6), p99: r3(loop.percentile(99) / 1e6), max: r3(loop.max / 1e6) },
        rssMB: r3(u.rss / 1e6), heapUsedMB: r3(u.heapUsed / 1e6), rssMaxMB: r3(rssMax / 1e6), heapMaxMB: r3(heapMax / 1e6), fatal,
        ...(I ? summary(wall) : { instrumentation: 'off' }) } });
    }
    if (m.type === 'exit') { lobby.close(); process.send({ type: 'counters', id: 'final', c: numericCounters() }); realStore?.close?.(); stats?.close(); server.close(); setTimeout(() => process.exit(0), 200); }
  });
  function numericCounters() {
    return { saves: C.saves, saveBytes: C.saveBytes, loads: C.loads, statsTx: C.statsTx, gameState: C.gameState, broadcasts: C.broadcasts, broadcastRecipients: C.broadcastRecipients,
      joinedMsgs: C.joinedMsgs, roomOutside: C.roomOutside, wsSends: C.wsSends, wsBytes: C.wsBytes, stringify: Object.values(C.strCalls).reduce((a, b) => a + b, 0),
      stringifyByCat: { ...C.strCalls }, wsByType: Object.fromEntries(Object.entries(C.wsByType).map(([k, v]) => [k, v.n])), saveTags: { ...C.saveTags },
      ckSave: C.ckSave, ckGameState: C.ckGameState, hand: Object.fromEntries(Object.entries(C.hand).map(([k, v]) => [k, v.n])), settles: C.settles, actRejected: C.actRejected,
      an: { identical: C.an.identical, onlySavedAt: C.an.onlySavedAt, changed: C.an.changed, roomSlots: C.an.roomSlots, roomsChanged: C.an.roomsChanged, msgCompared: C.an.msgCompared, msgRepeat: C.an.msgRepeat },
      sumSaveMs: r3(C.saveTotal.reduce((a, b) => a + b, 0)), sumBroadcastMs: r3(C.bTotal.reduce((a, b) => a + b, 0)), fatal };
  }
  function summary(wall) {
    finalizeB(); flushWork();
    const min = wall / 60000;
    // Request window decomposition: time between the act frame being read and the state reaching the requester.
    const tl = C.timeline.sort((a, b) => a.start - b.start);
    const dec = { window: [], otherRooms: [], ownPersist: [], ownBroadcastToSender: [], residual: [], otherSaves: [] };
    for (const q of C.req) {
      const own = q.ctx, ownStart = own ? Math.min(own.t0, ...own.work.map(w => w.start)) : q.sent;
      let other = 0, otherSaves = 0;
      for (const w of tl) { if (w.end <= q.recv) continue; if (w.start >= ownStart) break; if (w.room === q.room) continue; const o = Math.min(w.end, ownStart) - Math.max(w.start, q.recv); if (o > 0) { other += o; otherSaves++; } }
      const ownPersist = own ? own.work.reduce((s, w) => s + w.ms, 0) : 0, ownB = own ? q.sent - own.t0 : 0, win = q.sent - q.recv;
      dec.window.push(win); dec.otherRooms.push(other); dec.otherSaves.push(otherSaves); dec.ownPersist.push(ownPersist); dec.ownBroadcastToSender.push(ownB); dec.residual.push(Math.max(0, win - other - ownPersist - ownB));
    }
    const sumOf = a => a.reduce((s, v) => s + v, 0);
    return {
      checkpoint: { saves: C.saves, savesPerMin: r3(C.saves / min), saveFail: C.saveFail, tags: C.saveTags, buildMs: dist(C.saveBuild), stringifyMs: dist(C.saveStr), sqliteMs: dist(C.saveSql), totalMs: dist(C.saveTotal),
        bytes: dist(C.saveSize), bytesPerMin: r3(C.saveBytes / min), busyMsPerSec: r3(sumOf(C.saveTotal) / (wall / 1000)),
        handCheckpointClones: { inSave: C.ckSave, inSaveMs: r3(C.ckSaveMs), inGameState: C.ckGameState, inGameStateMs: r3(C.ckGameStateMs) }, loads: C.loads, loadMs: dist(C.loadMs) },
      stats: { tx: C.statsTx, ms: dist(C.statsMs) },
      gameState: { n: C.gameState, ms: dist(C.gameStateMs), bytes: dist(C.gameStateBytes), busyMsPerSec: r3(sumOf(C.gameStateMs) / (wall / 1000)) },
      broadcast: { n: C.broadcasts, perMin: r3(C.broadcasts / min), recipients: C.broadcastRecipients, snapshotMs: dist(C.bSnap), stringifyMs: dist(C.bStr), wsSendMs: dist(C.bSend), totalMs: dist(C.bTotal), perRecipientMs: dist(C.bPerRecipient),
        msgBytes: dist(C.bMsgBytes), busyMsPerSec: r3(sumOf(C.bTotal) / (wall / 1000)), roomSnapshotsOutsideBroadcast: C.roomOutside, joined: C.joinedMsgs },
      ws: { sends: C.wsSends, sendCallMs: dist(C.wsSendMs), bytesPerMin: r3(C.wsBytes / min), byType: C.wsByType, maxBufferedBytes: C.maxBuffered },
      stringify: { calls: C.strCalls, ms: Object.fromEntries(Object.entries(C.strMs).map(([k, v]) => [k, r3(v)])) },
      hand: Object.fromEntries(Object.entries(C.hand).map(([k, v]) => [k, dist(v.ms)])), settles: C.settles, nextHandsBuilt: C.nextHandsBuilt, actRejected: C.actRejected,
      request: Object.fromEntries(Object.entries(dec).map(([k, v]) => [k, dist(v)])),
      gc: { n: C.gc.n, ms: r3(C.gc.ms), max: r3(C.gc.max) },
      ...(A ? { analysis: C.an } : {}),
    };
  }
  process.send({ type: 'ready', port: server.address().port });
}

// =====================================================================================================================
// parent: bots, scenes
// =====================================================================================================================
let actTick = null; // global tick (tick mode): bots act together
class Bot {
  constructor(url, token, o) {
    Object.assign(this, { url, token, role: o.role, strategy: o.strategy ?? 'checkcall', room: null, id: null, acted: new Set(), pingId: 0, roomIndex: o.roomIndex,
      local: o.localAddress, ctl: o.ctl, samples: o.samples, recv: { n: 0, bytes: 0, byType: {} }, errors: {} });
    this.connect(null);
  }
  connect(entry) {
    const WebSocket = WS();
    this.socket = new WebSocket(this.url, { localAddress: this.local });
    this.opened = new Promise((resolve, reject) => { this.socket.once('open', resolve); this.socket.once('error', reject); });
    this.socket.on('error', () => {});
    this.socket.on('message', data => {
      const text = String(data), m = JSON.parse(text);
      this.recv.n++; this.recv.bytes += text.length; const t = this.recv.byType[m.type] ??= { n: 0, bytes: 0, max: 0 }; t.n++; t.bytes += text.length; t.max = Math.max(t.max, text.length);
      if (m.type === 'error' || m.type === 'requestRejected') { const k = m.code ?? m.reason; this.errors[k] = (this.errors[k] ?? 0) + 1; if (this.pending && m.code === 'GAME_ERROR') { this.ctl.rejected++; this.pending = null; } }
      if (m.type === 'joined') { this.id = m.playerId; this.resume = { code: m.room.code, token: m.token }; this.startPing(); }
      if (m.type === 'joined' || m.type === 'room') {
        this.room = m.room; const h = m.room.holdem;
        if (this.pending && h && (h.id !== this.pending.handId || h.revision > this.pending.revision)) { if (this.ctl.measuring) this.samples.push({ room: this.roomIndex, ms: performance.now() - this.pending.at }); this.pending = null; }
        this.onRoom?.(this); this.maybeAct();
      }
    });
    if (entry) this.opened.then(() => this.send(entry)).catch(() => {});
  }
  startPing() { clearInterval(this.ping); this.ping = setInterval(() => this.send({ type: 'ping', id: ++this.pingId }), 5000); }
  send(value) { if (this.socket.readyState === 1) this.socket.send(JSON.stringify({ ...value, accessToken: this.token })); }
  maybeAct() {
    const h = this.room?.holdem;
    if (this.role === 'spectator' || !this.ctl.acting || !h) return;
    if (h.runout?.phase === 'squeezing' && h.runout.playerId === this.id) {
      const key = 'sq:' + h.id; if (this.acted.has(key)) return; this.acted.add(key);
      setTimeout(() => this.send({ type: 'revealRiver', handId: h.id }), this.ctl.delay); return;
    }
    if (h.actorId !== this.id || !h.legal) return;
    const key = h.id + ':' + h.revision;
    if (this.acted.has(key)) return;
    this.acted.add(key); if (this.acted.size > 500) this.acted.clear();
    const go = () => {
      const cur = this.room?.holdem;
      if (!this.ctl.acting || cur?.revision !== h.revision || cur.id !== h.id) return;
      const l = cur.legal, action = this.strategy === 'allin' && l.canAllIn ? 'allIn' : l.canCheck ? 'check' : 'call';
      this.pending = { handId: h.id, revision: h.revision, at: performance.now() };
      if (this.ctl.measuring) this.ctl.sent++;
      this.send({ type: 'act', handId: h.id, revision: h.revision, action });
    };
    if (this.ctl.tick) (actTick ??= new Set()).add(go); else setTimeout(go, this.ctl.delay);
  }
  reconnect() { clearInterval(this.ping); this.socket.terminate(); this.connect({ type: 'resume', ...this.resume, reviewIndex: true }); }
  async until(predicate, what, ms = 20000) {
    for (const end = Date.now() + ms; !predicate(this.room); await sleep(20)) if (Date.now() > end) throw new Error('bot timeout: ' + what);
    return this.room;
  }
  close() { clearInterval(this.ping); this.socket.terminate(); }
}
/** Host duties in a running scene: approve seat requests; in all-in rooms reset chips and start hands. */
function hostDuties(bot, opts) {
  const approved = new Set(); let resetFor = null, startAt = 0;
  bot.onRoom = b => {
    const r = b.room;
    for (const q of r.seatRequests ?? []) if (!approved.has(q.id)) { approved.add(q.id); b.send({ type: 'resolveSeatRequest', requestId: q.id, approve: true }); }
    if (!opts.autoStart) return;
    const h = r.holdem;
    if (h && h.street === 'complete' && r.fundedPlayers < 2 && resetFor !== h.id) { resetFor = h.id; setTimeout(() => b.send({ type: 'resetChips', handId: h.id }), 300); }
    if (!h && r.players.filter(p => p.seat !== null).length >= 2 && Date.now() > startAt) { startAt = Date.now() + 1000; b.send({ type: 'startHand', previousHandId: null }); }
  };
}

const SCENES = {
  s1x6: { desc: '1 room x 6 players', rooms: [{ n: 1, seated: 6 }] },
  s1x10: { desc: '1 room x 10 players', rooms: [{ n: 1, seated: 10 }] },
  s3x6: { desc: '3 rooms x 6 players', rooms: [{ n: 3, seated: 6 }] },
  s5x6: { desc: '5 rooms x 6 players', rooms: [{ n: 5, seated: 6 }] },
  s10x6: { desc: '10 rooms x 6 players', rooms: [{ n: 10, seated: 6 }] },
  s1x10spec10: { desc: '1 room x 10 players + 10 spectators', rooms: [{ n: 1, seated: 10, spectators: 10 }] },
  s5x10: { desc: '5 rooms x 10 players', rooms: [{ n: 5, seated: 10 }] },
  s1active9idle: { desc: '1 active room x 6 + 9 idle rooms x 6 (history kept, nobody acts: 20 s turn timeouts only)', rooms: [{ n: 1, seated: 6 }, { n: 9, seated: 6, idleAfterWarm: true }] },
  s5x6tick: { desc: '5 rooms x 6, all rooms act on one shared 350 ms tick (hand ends coincide)', rooms: [{ n: 5, seated: 6 }], tick: 350 },
  s10x6tick: { desc: '10 rooms x 6, shared 350 ms tick (burst of simultaneous requests)', rooms: [{ n: 10, seated: 6 }], tick: 350 },
  s3x6reconnect: { desc: '3 rooms x 6, room 0: one player resumes (terminate + resume) every 5 s', rooms: [{ n: 3, seated: 6 }], reconnectEveryMs: 5000 },
  s1x6allin: { desc: '1 room x 6, everyone all-in preflop: runout timers, squeeze reveal, chip reset by host', rooms: [{ n: 1, seated: 6, strategy: 'allin' }], warmHands: 3 },
  s1x6legacy: { desc: '1 room x 6, legacy clients (no reviewIndex: full reviews in every snapshot)', rooms: [{ n: 1, seated: 6 }], legacy: true },
  // controls
  s1x6mem: { desc: 'CONTROL 1 room x 6, memory only (no state store, no stats DB)', rooms: [{ n: 1, seated: 6 }], durable: false },
  s5x6mem: { desc: 'CONTROL 5 rooms x 6, memory only (no state store, no stats DB)', rooms: [{ n: 5, seated: 6 }], durable: false },
  s5x6off: { desc: 'CONTROL 5 rooms x 6, durable, instrumentation off (overhead check)', rooms: [{ n: 5, seated: 6 }], mode: 'off' },
  s10x6off: { desc: 'CONTROL 10 rooms x 6, durable, instrumentation off (overhead check)', rooms: [{ n: 10, seated: 6 }], mode: 'off' },
};

function startChild(o) {
  const proc = fork(__filename, ['--child', JSON.stringify(o)], { cwd: root, stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    env: Object.fromEntries(Object.entries({ ...process.env, NODE_ENV: 'test' }).filter(([k]) => !['GAME_TIMING_LOG', 'DEBUG_LOG', 'STATE_DB_PATH', 'STATS_DB_PATH', 'SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY'].includes(k))) });
  const log = { stdoutLines: 0, stderr: [] };
  let rest = ''; proc.stdout.on('data', c => { const parts = (rest + c).split('\n'); rest = parts.pop(); log.stdoutLines += parts.length; });
  proc.stderr.on('data', c => { if (log.stderr.length < 20) log.stderr.push(String(c).slice(0, 300)); });
  const msg = (type, id) => new Promise(resolve => { const h = m => { if (m.type === type && (id === undefined || m.id === id)) { proc.off('message', h); resolve(m); } }; proc.on('message', h); });
  let seq = 0;
  return { proc, log, msg, counters: async () => { const id = ++seq; proc.send({ type: 'counters', id }); return (await msg('counters', id)).c; },
    exit: async () => { if (proc.exitCode !== null || !proc.connected) return; proc.send({ type: 'exit' }); await new Promise(r => { proc.once('exit', r); setTimeout(() => { proc.kill(); r(); }, 4000); }); } };
}
function tempDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'tm-724-')); }
function fileSizes(dir) {
  const out = {};
  for (const f of ['state.sqlite', 'state.sqlite-journal', 'stats.sqlite', 'stats.sqlite-journal', 'state.sqlite-wal', 'stats.sqlite-wal']) { try { out[f] = fs.statSync(path.join(dir, f)).size; } catch { /* absent */ } }
  return out;
}

async function setupRooms(url, def, sendTokens, ctlFor, samples, legacy) {
  const groups = [], bots = [];
  let roomIndex = 0;
  for (const g of def.rooms) for (let k = 0; k < g.n; k++, roomIndex++) {
    const ctl = ctlFor(g), members = g.seated + (g.spectators ?? 0), local = '127.0.0.' + (2 + roomIndex);
    const toks = Array.from({ length: members }, () => ['fake-' + crypto.randomBytes(16).toString('hex'), { accountId: crypto.randomUUID(), sessionId: crypto.randomUUID() }]);
    await sendTokens(toks);
    const rb = toks.map(([t], i) => new Bot(url, t, { role: i === 0 ? 'host' : i < g.seated ? 'player' : 'spectator', strategy: g.strategy, localAddress: local, ctl, samples, roomIndex }));
    const host = rb[0], duty = { autoStart: false }; hostDuties(host, duty);
    const entry = legacy ? {} : { reviewIndex: true };
    await host.opened; host.send({ type: 'create', nickname: 'host' + roomIndex, game: 'holdem', maxPlayers: g.seated, ...entry });
    const code = (await host.until(x => x?.code, 'create')).code;
    host.send({ type: 'requestSeat', seat: 0 });
    for (let i = 1; i < members; i++) {
      await rb[i].opened; rb[i].send({ type: 'join', code, nickname: `b${roomIndex}-${i}`, ...entry });
      await rb[i].until(x => x?.code === code, 'join');
      if (i < g.seated) rb[i].send({ type: 'requestSeat', seat: i });
    }
    await host.until(x => x.players.filter(p => p.seat !== null).length === g.seated, 'seated');
    host.send({ type: 'startHand', previousHandId: null });
    await host.until(x => !!x.holdem, 'first hand');
    duty.autoStart = g.strategy === 'allin';
    groups.push({ g, ctl, bots: rb, host, roomIndex }); bots.push(...rb);
  }
  return { groups, bots };
}

async function runScene(name, o) {
  const def = SCENES[name];
  const durable = def.durable ?? true, mode = def.mode ?? o.mode ?? 'timing';
  const timing = { turnMs: 20000, nextHandMs: 1500, runoutMs: 1500 };
  const dir = tempDir();
  const ch = startChild({ dir, durable, mode, timing });
  const samples = [], ctls = []; let allBots = [];
  const parentLoop = monitorEventLoopDelay({ resolution: 10 });
  try {
    const { port } = await ch.msg('ready');
    const url = `ws://127.0.0.1:${port}/lobby`;
    const ctlFor = g => { const c = { acting: true, delay: o.warmDelay, tick: false, measuring: false, sent: 0, rejected: 0, idleAfterWarm: !!g.idleAfterWarm }; ctls.push(c); return c; };
    const { groups, bots } = await setupRooms(url, def, async toks => { ch.proc.send({ type: 'tokens', tokens: toks }); await sleep(20); }, ctlFor, samples, !!def.legacy); allBots = bots;
    // warm-up: play until every room has finished warmHands hands (saturates the 10 kept reviews), capped.
    const warmHands = def.warmHands ?? o.warmHands, done = groups.map(() => new Set());
    for (const gr of groups) { const prev = gr.host.onRoom; gr.host.onRoom = b => { prev?.(b); const h = b.room.holdem; if (h?.street === 'complete') done[gr.roomIndex].add(h.id); }; }
    const warmEnd = Date.now() + o.warmCapSec * 1000;
    while (Date.now() < warmEnd && done.some(s => s.size < warmHands)) await sleep(250);
    const warmed = done.map(s => s.size);
    for (const c of ctls) { c.delay = o.delay; if (c.idleAfterWarm) c.acting = false; if (def.tick) c.tick = true; }
    let tickTimer; if (def.tick) tickTimer = setInterval(() => { const fns = actTick; actTick = null; if (fns) for (const f of fns) f(); }, def.tick);
    await sleep(3000);
    const sizesBefore = durable ? fileSizes(dir) : {};
    const sizeMax = {}; const sizeTimer = durable ? setInterval(() => { for (const [k, v] of Object.entries(fileSizes(dir))) sizeMax[k] = Math.max(sizeMax[k] ?? 0, v); }, 250) : null;
    const handsAtStart = done.map(s => s.size);
    ch.proc.send({ type: 'start' }); await ch.msg('started');
    parentLoop.enable();
    for (const c of ctls) c.measuring = true;
    let reconnects = 0, rTimer;
    if (def.reconnectEveryMs) { let next = 1; const g0 = groups[0]; rTimer = setInterval(() => { g0.bots[1 + (next++ % (g0.g.seated - 1))].reconnect(); reconnects++; }, def.reconnectEveryMs); }
    await sleep(o.seconds * 1000);
    clearInterval(rTimer);
    for (const c of ctls) c.measuring = false;
    ch.proc.send({ type: 'stop' }); const { report } = await ch.msg('report');
    parentLoop.disable(); clearInterval(sizeTimer); clearInterval(tickTimer); actTick = null;
    const sizesAfter = durable ? fileSizes(dir) : {};
    const hands = done.map((s, i) => s.size - handsAtStart[i]);
    const byRoom = groups.map(gr => dist(samples.filter(s => s.room === gr.roomIndex).map(s => s.ms)));
    const recv = { player: { n: 0, bytes: 0, roomMax: 0 }, spectator: { n: 0, bytes: 0, roomMax: 0 } };
    for (const b of bots) { const k = b.role === 'spectator' ? 'spectator' : 'player'; const t = b.recv.byType.room; if (t) { recv[k].n += t.n; recv[k].bytes += t.bytes; recv[k].roomMax = Math.max(recv[k].roomMax, t.max); } }
    const errors = {}; for (const b of bots) for (const [k, v] of Object.entries(b.errors)) errors[k] = (errors[k] ?? 0) + v;
    return { scene: name, desc: def.desc, durable, mode, seconds: o.seconds, timing, tick: def.tick ?? null, legacy: !!def.legacy,
      rooms: groups.length, members: bots.length, connections: bots.length, warmedHands: warmed,
      progress: { actsSentByBots: ctls.reduce((s, c) => s + c.sent, 0), rejectedByServer: ctls.reduce((s, c) => s + c.rejected, 0), completedHandsSeen: hands.reduce((a, b) => a + b, 0), handsPerRoom: hands,
        acceptedActsServer: report.hand?.act ? report.hand.act.n - report.actRejected : null, actsPerSec: report.hand?.act ? r3((report.hand.act.n - report.actRejected) / o.seconds) : null, reconnects },
      clientLatencyMs: dist(samples.map(s => s.ms)), clientLatencyProbeRoom0: byRoom[0], clientLatencyByRoom: byRoom,
      clientRecv: { player: { avgRoomMsgBytes: recv.player.n ? r3(recv.player.bytes / recv.player.n) : null, maxRoomMsgBytes: recv.player.roomMax, roomMsgs: recv.player.n },
        spectator: { avgRoomMsgBytes: recv.spectator.n ? r3(recv.spectator.bytes / recv.spectator.n) : null, maxRoomMsgBytes: recv.spectator.roomMax, roomMsgs: recv.spectator.n } },
      clientErrors: errors, parentLoopDelayMs: { p99: r3(parentLoop.percentile(99) / 1e6), max: r3(parentLoop.max / 1e6) },
      files: durable ? { before: sizesBefore, after: sizesAfter, max: sizeMax } : null, childStdoutLines: ch.log.stdoutLines, childStderr: ch.log.stderr,
      server: report };
  } finally {
    for (const b of allBots) b.close();
    await ch.exit();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// =====================================================================================================================
// census: one scripted run per event kind, counting saves / broadcasts / snapshots / stringify per event (analysis mode)
// =====================================================================================================================
async function census(o) {
  const out = { kind: 'census', label: o.label, startedAt: new Date().toISOString(), node: process.version, platform: `${process.platform} ${process.arch}`, steps: [] };
  const allBots = [];
  async function session(timing, fn) {
    const dir = tempDir();
    let ch = startChild({ dir, durable: true, mode: 'analysis', timing });
    let { port } = await ch.msg('ready');
    const api = {
      dir, url: () => `ws://127.0.0.1:${port}/lobby`,
      ctl: { acting: false, delay: 0, measuring: false, sent: 0, rejected: 0 },
      async tokens(n) { const t = Array.from({ length: n }, () => ['fake-' + crypto.randomBytes(16).toString('hex'), { accountId: crypto.randomUUID(), sessionId: crypto.randomUUID() }]); ch.proc.send({ type: 'tokens', tokens: t }); await sleep(30); return t; },
      bot(token, role) { const b = new Bot(api.url(), token, { role, localAddress: '127.0.0.2', ctl: api.ctl, samples: [] }); allBots.push(b); return b; },
      async step(name, action, settleMs = 400, note) {
        const before = await ch.counters(); const t = Date.now();
        await action(); await sleep(settleMs);
        const after = await ch.counters();
        out.steps.push({ step: name, note, ms: Date.now() - t, ...diff(before, after) });
      },
      async restart(newTiming) { await ch.exit(); ch = startChild({ dir, durable: true, mode: 'analysis', timing: newTiming ?? timing }); ({ port } = await ch.msg('ready')); return ch; },
      arm(point) { ch.proc.send({ type: 'arm', point }); },
      get ch() { return ch; },
    };
    try { await fn(api); } finally { for (const b of allBots.splice(0)) b.close(); await ch.exit(); fs.rmSync(dir, { recursive: true, force: true }); }
  }
  const diff = (a, b) => {
    const d = {}; for (const k of ['saves', 'saveBytes', 'loads', 'statsTx', 'gameState', 'broadcasts', 'broadcastRecipients', 'joinedMsgs', 'roomOutside', 'wsSends', 'wsBytes', 'stringify', 'ckSave', 'ckGameState', 'settles', 'actRejected', 'sumSaveMs', 'sumBroadcastMs', 'fatal']) d[k] = r3(b[k] - a[k]);
    const sub = (x, y) => Object.fromEntries(Object.keys({ ...x, ...y }).map(k => [k, (y[k] ?? 0) - (x[k] ?? 0)]).filter(([, v]) => v));
    d.saveTags = sub(a.saveTags, b.saveTags); d.wsByType = sub(a.wsByType, b.wsByType); d.stringifyByCat = sub(a.stringifyByCat, b.stringifyByCat); d.hand = sub(a.hand, b.hand); d.an = sub(a.an, b.an);
    d.snapshots = d.broadcastRecipients + d.joinedMsgs + d.roomOutside;
    return d;
  };
  const actorBot = bots => bots.find(b => b.id === bots[0].room.holdem.actorId);
  const smartAct = async (bots, force) => { const a = actorBot(bots), h = a.room.holdem; a.send({ type: 'act', handId: h.id, revision: h.revision, action: force ?? (h.legal.canCheck ? 'check' : 'call') }); await a.until(r => r.holdem.revision !== h.revision || r.holdem.id !== h.id, 'act'); };

  // ---- session A: full lifecycle ----
  await session({ turnMs: 60000, nextHandMs: 1500, runoutMs: 600, heartbeatMs: 3000 }, async s => {
    const tk = await s.tokens(8);
    const H = s.bot(tk[0][0], 'host'), P = [1, 2, 3, 4, 5].map(i => s.bot(tk[i][0], 'player')), S = s.bot(tk[6][0], 'spectator');
    const all = [H, ...P];
    await Promise.all([H, ...P, S].map(b => b.opened));
    await s.step('room_create', async () => { H.send({ type: 'create', nickname: 'host', game: 'holdem', maxPlayers: 6, reviewIndex: true }); await H.until(r => r?.code, 'create'); });
    const code = H.room.code;
    await s.step('join (1st member)', async () => { P[0].send({ type: 'join', code, nickname: 'p1', reviewIndex: true }); await P[0].until(r => r?.code, 'join'); });
    await s.step('join x4 (members 3..6, totals)', async () => { for (const [i, b] of P.slice(1).entries()) { b.send({ type: 'join', code, nickname: 'p' + (i + 2), reviewIndex: true }); await b.until(r => r?.code, 'join'); } });
    await s.step('seat_host (immediate)', async () => { H.send({ type: 'requestSeat', seat: 0 }); await H.until(r => r.players.find(p => p.id === H.id).seat === 0, 'seat'); });
    await s.step('seat_request', async () => { P[0].send({ type: 'requestSeat', seat: 1 }); await H.until(r => r.seatRequests.length === 1, 'req'); });
    await s.step('seat_approve', async () => { H.send({ type: 'resolveSeatRequest', requestId: H.room.seatRequests[0].id, approve: true }); await H.until(r => !r.seatRequests.length, 'appr'); });
    for (const [i, b] of P.slice(1).entries()) { b.send({ type: 'requestSeat', seat: i + 2 }); await H.until(r => r.seatRequests.length === 1, 'req'); H.send({ type: 'resolveSeatRequest', requestId: H.room.seatRequests[0].id, approve: true }); await H.until(r => !r.seatRequests.length, 'appr'); }
    await sleep(300);
    await s.step('spectator_join', async () => { S.send({ type: 'join', code, nickname: 'spec', reviewIndex: true }); await S.until(r => r?.code, 'join'); });
    await s.step('chat', async () => { H.send({ type: 'chat', text: 'hello' }); });
    await s.step('reaction (emote)', async () => { H.send({ type: 'reaction', kind: 'heart' }); });
    await s.step('app_ping', async () => { H.send({ type: 'ping', id: 1 }); });
    await s.step('idle 7 s (transport heartbeat x2, app pings)', async () => { await sleep(7000); }, 0, 'heartbeatMs=3000 in this session; bots app-ping every 5 s');
    await s.step('start_hand (host)', async () => { H.send({ type: 'startHand', previousHandId: null }); await H.until(r => !!r.holdem, 'hand'); });
    await s.step('act (one action)', async () => { await smartAct(all); });
    await s.step('preaction_set (call)', async () => { const h = H.room.holdem; const b = all.find(x => x.id !== h.actorId && h.players.some(p => p.id === x.id && !p.folded)); s._pre = { b, id: crypto.randomUUID() }; b.send({ type: 'preAction', handId: h.id, street: h.street, action: 'call', requestId: s._pre.id }); await b.until(r => !!r.preAction || r.holdem.revision !== h.revision, 'pre', 2000).catch(() => {}); });
    await s.step('preaction_duplicate (same requestId)', async () => { const h = H.room.holdem; s._pre.b.send({ type: 'preAction', handId: h.id, street: h.street, action: 'call', requestId: s._pre.id }); });
    await s.step('preaction_cancel', async () => { const h = H.room.holdem; s._pre.b.send({ type: 'preAction', handId: h.id, street: h.street, action: null, requestId: crypto.randomUUID() }); });
    await s.step('stand_up (mid-hand, P5)', async () => { P[4].send({ type: 'standUp' }); });
    await s.step('rebuy_request (P4, 500)', async () => { P[3].send({ type: 'requestRebuy', amount: 500 }); await H.until(r => r.rebuyRequests.length > 0, 'rebuy'); });
    await s.step('rebuy_approve (host)', async () => { H.send({ type: 'resolveRebuyRequest', requestId: H.room.rebuyRequests[0].id, approve: true }); await H.until(r => !r.rebuyRequests.length, 'appr'); });
    await s.step('disconnect (P3 transport closed)', async () => { P[2].close(); });
    await s.step('resume (P3 reconnect + snapshot restore)', async () => { P[2].connect({ type: 'resume', ...P[2].resume, reviewIndex: true }); P[2].startPing(); await P[2].until(r => r && P[2].socket.readyState === 1, 'resume'); await sleep(100); });
    await s.step('current_room (P2 transport closed + new socket currentRoom, totals)', async () => { P[1].close(); await sleep(150); P[1].connect({ type: 'currentRoom', previousCode: code, reviewIndex: true }); P[1].startPing(); await sleep(250); });
    // play the rest of the hand: street-ending acts and the settling act are separate steps
    const street = () => H.room.holdem.street;
    let acts = 0; const startStreet = street();
    await s.step('acts until the street changes (totals)', async () => { while (street() === startStreet && !H.room.holdem.runout) { await smartAct(all); acts++; } }, 200);
    out.steps.at(-1).note = acts + ' acts';
    const live = () => H.room.holdem.players.filter(p => !p.folded).length;
    acts = 0;
    await s.step('folds down to two live players (totals)', async () => { while (live() > 2) { await smartAct(all, 'fold'); acts++; } }, 200);
    out.steps.at(-1).note = acts + ' folds';
    await s.step('hand_end (last fold: uncontested settlement, stats, settlement commit)', async () => { await smartAct(all, 'fold'); await H.until(r => r.holdem.street === 'complete', 'complete'); }, 300);
    await s.step('next_hand (timer)', async () => { const id = H.room.holdem.id; await H.until(r => r.holdem.id !== id, 'next', 5000); }, 200);
    // finish this hand quickly, then chip reset and settings
    while (H.room.holdem.street !== 'complete') await smartAct(all, live() > 2 ? 'fold' : undefined);
    await sleep(200);
    await s.step('reset_chips (host, settled hand)', async () => { H.send({ type: 'resetChips', handId: H.room.holdem.id }); await H.until(r => !r.holdem, 'reset'); });
    await s.step('update_settings (host, lobby)', async () => { H.send({ type: 'updateSettings', settings: { startingChips: 2000, smallBlind: 10, bigBlind: 20, turnSeconds: 30 }, expectedRevision: H.room.settingsRevision, requestId: 'r1' }); await H.until(r => r.settings.startingChips === 2000, 'settings'); });
    await s.step('leave (spectator)', async () => { S.send({ type: 'leave' }); await sleep(100); });
    // all-in runout
    await s.step('start_hand (for all-in)', async () => { H.send({ type: 'startHand', previousHandId: null }); await H.until(r => !!r.holdem, 'hand'); });
    const seatedNow = all.filter(b => H.room.holdem.players.some(p => p.id === b.id));
    await s.step('all-in acts until betting closes (totals)', async () => { while (!H.room.holdem.runout && H.room.holdem.street !== 'complete') { const a = actorBot(seatedNow), h = a.room.holdem; a.send({ type: 'act', handId: h.id, revision: h.revision, action: h.legal.canAllIn ? 'allIn' : h.legal.canCheck ? 'check' : 'call' }); await a.until(r => r.holdem.revision !== h.revision, 'allin'); } });
    await s.step('runout (timer steps, squeeze reveal by player, showdown, settlement)', async () => {
      for (const end = Date.now() + 20000; H.room.holdem.street !== 'complete' && Date.now() < end; await sleep(50)) {
        const ro = H.room.holdem.runout; if (ro?.phase === 'squeezing') { const b = seatedNow.find(x => x.id === ro.playerId); b.send({ type: 'revealRiver', handId: H.room.holdem.id }); await sleep(150); }
      }
    }, 300);
    await s.step('room_delete (all members leave, totals)', async () => { for (const b of [...P, H]) { b.send({ type: 'leave' }); await sleep(120); } }, 300);
  });
  // ---- session B: turn timeout, restart recovery, room faults ----
  await session({ turnMs: 1000, nextHandMs: 600000, runoutMs: 600 }, async s => {
    const tk = await s.tokens(3);
    const H = s.bot(tk[0][0], 'host'), P = s.bot(tk[1][0], 'player');
    await Promise.all([H.opened, P.opened]);
    H.send({ type: 'create', nickname: 'host', game: 'holdem', maxPlayers: 6, reviewIndex: true }); await H.until(r => r?.code, 'create');
    hostDuties(H, { autoStart: false });
    H.send({ type: 'requestSeat', seat: 0 }); P.send({ type: 'join', code: H.room.code, nickname: 'p1', reviewIndex: true }); await P.until(r => r?.code, 'join');
    P.send({ type: 'requestSeat', seat: 1 }); await H.until(r => r.players.filter(p => p.seat !== null).length === 2, 'seat');
    H.send({ type: 'startHand', previousHandId: null }); await H.until(r => !!r.holdem, 'hand');
    { const a = [H, P].find(x => x.id === H.room.holdem.actorId), h = a.room.holdem; a.send({ type: 'act', handId: h.id, revision: h.revision, action: 'call' }); await a.until(r => r.holdem.revision !== h.revision, 'sb call'); }
    await s.step('turn_timeout (one expiry with check available, turnMs=1000)', async () => { const rev = H.room.holdem.revision; await H.until(r => r.holdem.revision !== rev, 'timeout', 3000); }, 100);
    { const before = await s.ch.counters(); const fin = s.ch.msg('counters', 'final'); s.ch.proc.send({ type: 'exit' }); const after = (await fin).c;
      out.steps.push({ step: 'server_close (graceful shutdown: lobby.close persist)', ...diff(before, after) }); }
    await sleep(500);
    const ch2 = await s.restart({ turnMs: 60000, nextHandMs: 1500, runoutMs: 600 });
    ch2.proc.send({ type: 'tokens', tokens: tk }); await sleep(100);
    { const c = await ch2.counters(); out.steps.push({ step: 'restart_recovery (startup: load + reconcile + persist)', loads: c.loads, saves: c.saves, saveBytes: c.saveBytes, statsTx: c.statsTx, broadcasts: c.broadcasts, saveTags: c.saveTags, hand: c.hand,
      note: 'the restored hand kept turnMs=1000 in its checkpoint, so turn timeouts may already run during startup' }); }
    const H2 = s.bot(tk[0][0], 'host'), P2 = s.bot(tk[1][0], 'player'); await Promise.all([H2.opened, P2.opened]);
    hostDuties(H2, { autoStart: false });
    await s.step('reconnect after restart (currentRoom, host)', async () => { H2.send({ type: 'currentRoom', reviewIndex: true }); await H2.until(r => r?.code, 'cur'); });
    P2.send({ type: 'currentRoom', reviewIndex: true }); await P2.until(r => r?.code, 'cur');
    await H2.until(r => !r.holdem || r.holdem.street === 'complete', 'restored hand ends by timeouts', 20000).catch(() => {});
    s.arm('next_hand_built');
    await s.step('fault class A (next-hand timer: build throws before any change -> roomFailed)', async () => { await sleep(2500); }, 200);
    H2.send({ type: 'resetChips', handId: H2.room.holdem?.id ?? '' }); await H2.until(r => !r.holdem, 'reset', 3000).catch(() => {});
    H2.send({ type: 'startHand', previousHandId: null }); await H2.until(r => !!r.holdem && r.holdem.street !== 'complete', 'hand', 3000).catch(() => {});
    s.arm('hand_settled');
    await s.step('fault class B (fold settles, throw after stacks copied -> quarantine)', async () => {
      const h = H2.room.holdem; const a = [H2, P2].find(b => b.id === h?.actorId); if (a) a.send({ type: 'act', handId: h.id, revision: h.revision, action: 'fold' }); await sleep(300);
    }, 300);
  });
  return out;
}
// =====================================================================================================================
async function parent() {
  const cmd = process.argv[2];
  const { values: a, positionals } = parseArgs({ args: process.argv.slice(3), allowPositionals: true, options: {
    only: { type: 'string' }, samples: { type: 'string', default: '2' }, seconds: { type: 'string', default: '40' }, label: { type: 'string', default: 'run' },
    'warm-hands': { type: 'string', default: '10' }, 'warm-cap': { type: 'string', default: '90' }, delay: { type: 'string', default: '300' }, 'warm-delay': { type: 'string', default: '120' }, mode: { type: 'string', default: 'timing' } } });
  const resDir = path.join(__dirname, '..', 'results'); fs.mkdirSync(resDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const env = { node: process.version, platform: `${process.platform} ${process.arch}`, cpu: os.cpus()[0].model, cpus: os.cpus().length, memGB: Math.round(os.totalmem() / 1e9) };
  if (cmd === 'census') {
    const r = await census({ label: a.label });
    Object.assign(r, { env });
    const f = path.join(resDir, `census-${a.label}-${stamp}.json`); fs.writeFileSync(f, JSON.stringify(r, null, 1)); console.log('saved', path.relative(root, f));
    for (const s of r.steps) console.log(`${s.step.padEnd(70)} saves=${s.saves} bytes=${s.saveBytes} stats=${s.statsTx ?? 0} bcast=${s.broadcasts ?? '-'} snaps=${s.snapshots ?? '-'} gs=${s.gameState ?? '-'} str=${s.stringify ?? '-'} identical=${s.an?.identical ?? 0} savedAtOnly=${s.an?.onlySavedAt ?? 0}`);
    return;
  }
  if (cmd === 'scenes') {
    const scenes = a.only ? a.only.split(',') : Object.keys(SCENES);
    const o = { seconds: Number(a.seconds), warmHands: Number(a['warm-hands']), warmCapSec: Number(a['warm-cap']), delay: Number(a.delay), warmDelay: Number(a['warm-delay']), mode: a.mode };
    const report = { kind: 'scenes', label: a.label, startedAt: new Date().toISOString(), env, options: o, runs: [] };
    const f = path.join(resDir, `scenes-${a.label}-${stamp}.json`);
    for (const s of scenes) for (let i = 0; i < Number(a.samples); i++) {
      const t = Date.now();
      const r = await runScene(s, o); r.sample = i + 1; report.runs.push(r);
      fs.writeFileSync(f, JSON.stringify(report, null, 1));
      const sv = r.server, ck = sv.checkpoint, b = sv.broadcast;
      console.log(`${s.padEnd(14)} #${i + 1} acts/s=${r.progress.actsPerSec} hands=${r.progress.completedHandsSeen} rej=${r.progress.rejectedByServer} e2e p50/p95/p99/max=${r.clientLatencyMs.p50}/${r.clientLatencyMs.p95}/${r.clientLatencyMs.p99}/${r.clientLatencyMs.max} ` +
        `cpu=${sv.cpuPercent}% elu=${sv.eventLoopUtilization} loop p99/max=${sv.loopDelayMs.p99}/${sv.loopDelayMs.max} ` +
        (ck ? `saves/min=${ck.savesPerMin} save p50/p95=${ck.totalMs.p50}/${ck.totalMs.p95} (build ${ck.buildMs.p50} str ${ck.stringifyMs.p50} sql ${ck.sqliteMs.p50}) KB p50=${(ck.bytes.p50 / 1024).toFixed(1)} bcast p50=${b.totalMs.p50}` : 'instrumentation off/mem') + ` (${((Date.now() - t) / 1000).toFixed(0)}s)`);
    }
    console.log('saved', path.relative(root, f));
    return;
  }
  if (cmd === 'summarize') return summarize(positionals);
  console.log('usage: scenes [--only a,b] [--samples 2] [--seconds 40] | census | summarize <files>');
}

function summarize(files) {
  const runs = files.flatMap(f => JSON.parse(fs.readFileSync(f, 'utf8')).runs ?? []);
  const by = {}; for (const r of runs) (by[r.scene] ??= []).push(r);
  const m = xs => xs.length ? r3(xs.reduce((a, b) => a + b, 0) / xs.length) : '-';
  const rows = ['| scene | n | rooms | conns | acts/s | hands/min | e2e p50 | e2e p95 | e2e p99 | e2e max | CPU % | ELU | loop p99 | loop max | saves/min | save p50 | save p95 | save max | build p50 | stringify p50 | sqlite p50 | ckpt KB p50 | ckpt KB/min | bcast p50 | bcast p95 | msg KB p50 | save busy ms/s | bcast busy ms/s |', '|' + '---|'.repeat(29)];
  for (const [scene, rs] of Object.entries(by)) {
    const g = f => m(rs.map(f).filter(v => typeof v === 'number'));
    const ck = r => r.server.checkpoint, bc = r.server.broadcast;
    rows.push(`| ${scene} | ${rs.length} | ${rs[0].rooms} | ${rs[0].connections} | ${g(r => r.progress.actsPerSec)} | ${g(r => r.progress.completedHandsSeen * 60 / r.seconds)} | ${g(r => r.clientLatencyMs.p50)} | ${g(r => r.clientLatencyMs.p95)} | ${g(r => r.clientLatencyMs.p99)} | ${g(r => r.clientLatencyMs.max)} | ${g(r => r.server.cpuPercent)} | ${g(r => r.server.eventLoopUtilization)} | ${g(r => r.server.loopDelayMs.p99)} | ${g(r => r.server.loopDelayMs.max)} | ` +
      `${g(r => ck(r)?.savesPerMin)} | ${g(r => ck(r)?.totalMs.p50)} | ${g(r => ck(r)?.totalMs.p95)} | ${g(r => ck(r)?.totalMs.max)} | ${g(r => ck(r)?.buildMs.p50)} | ${g(r => ck(r)?.stringifyMs.p50)} | ${g(r => ck(r)?.sqliteMs.p50)} | ${g(r => ck(r) ? ck(r).bytes.p50 / 1024 : undefined)} | ${g(r => ck(r) ? ck(r).bytesPerMin / 1024 : undefined)} | ` +
      `${g(r => bc(r)?.totalMs.p50)} | ${g(r => bc(r)?.totalMs.p95)} | ${g(r => bc(r) ? bc(r).msgBytes.p50 / 1024 : undefined)} | ${g(r => ck(r)?.busyMsPerSec)} | ${g(r => bc(r)?.busyMsPerSec)} |`);
  }
  console.log(rows.join('\n'));
}

if (process.argv[2] === '--child') child().catch(e => { process.stderr.write(String(e?.stack ?? e) + '\n'); process.exit(1); });
else parent().catch(e => { console.error(e); process.exitCode = 1; });
