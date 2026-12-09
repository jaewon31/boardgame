// LOCAL MEASUREMENT ONLY (7-2-5: state cloning and settlement persistence cost; FT-TEST-016). Reusable by 7-2-6.
// Product code is NOT modified. The server under test is the repository's apps/server/src wired like index.ts
// (serverConfig, SqliteStateStore, FriendStatsStore, seat-event sink to stdout, no game timing, no DEBUG_LOG) in a child
// process, exactly as docs/verification/7-2-4/scripts/measure-persist-broadcast.cjs. Measurement-only differences:
//   - authorize: local fake-token table (production: Supabase RPC per message, not measured); temp SQLite in os.tmpdir()
//   - timings: turn 20 s; next hand 1.5 s (all-in scenes 2.5 s so paced rebuy approvals land, runout 0.4 s) — presentation waits, never counted as cost
//   - all-in scenes: the lobby's existing `deck` option deals every 3rd hand a royal-flush board for 10 dealt players
//     (every live player splits every pot); other hands are shuffled with crypto. Rules, checks and payouts are unchanged.
//   - instrumentation in the child only: wrappers around HoldemHand prototype methods (act/timeout/revealRiver/depart,
//     atomic, finish, chipTotal, checkpoint, reviewFor, viewFor), globalThis.structuredClone, JSON.stringify/parse,
//     ws send/emit, the StateStore object and recordHand, plus the lobby's existing test-only faultHook points.
// Every room operation (roomOperation: it always starts with the gameState snapshot) is traced from that snapshot to the end
// of its broadcast, split into exclusive segments (no double counting). Clone sizes are sampled (1 in 8, v8.serialize).
//
//   node docs/verification/7-2-5/scripts/measure-settlement.cjs scenes --only st6,st10,st10allin,st10allinbig,s5settle [--samples 2] [--label x]
//   node docs/verification/7-2-5/scripts/measure-settlement.cjs bigint [--label x]      (microbenchmark, not the game path)
// Results: docs/verification/7-2-5/results/<kind>-<label>-<time>.json (aggregates only: no tokens, cards, payloads or paths).
'use strict';
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto'), v8 = require('node:v8');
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
  const { newDeck, shuffledDeck } = await imp('apps/server/src/holdem/cards.ts');
  const WebSocket = WS();
  const tokens = new Map();
  const config = serverConfig({ ...process.env, PORT: '3000', HOST: '127.0.0.1', STATE_DB_PATH: path.join(opts.dir, 'state.sqlite') });
  const realStore = new SqliteStateStore(config.statePath);
  const stats = new FriendStatsStore(path.join(opts.dir, 'stats.sqlite'));
  const now = () => performance.now();

  // ---- counters ------------------------------------------------------------------------------------------------
  let C, measuring = false;
  const gsByReviews = {}; // gameState bytes/ms by kept review count: collected from the first hand on (warm-up included)
  const reset = () => { C = {
    ops: [], clones: {}, cloneBytes: {}, chipTotal: { n: 0, ms: 0 }, viewFor: {}, parse: 0, parseMs: 0, strCalls: {}, strMs: {},
    saves: [], stats: [], settles: [], dailyRows: 0, acts: { n: 0, rejected: 0 }, gc: { n: 0, ms: 0 }, req: [],
  }; };
  reset();
  // ---- operation trace ------------------------------------------------------------------------------------------
  let T = null, ctx = [], sampleTick = 0, gsPending = null; // gsPending: a hand.checkpoint outside a save = the gameState of the next operation
  const top = () => ctx[ctx.length - 1] ?? 'none';
  const seg = (name, ms) => { if (T) T.seg[name] = (T.seg[name] ?? 0) + ms; };
  function openTrace(room, t0) { closeTrace(); T = { room, t0, kind: null, seg: {}, marks: {}, saves: 0, settled: false, sends: 0, bytes: {}, cl: {} }; }
  function closeTrace() {
    if (!T) return; const t = T; T = null;
    if (!measuring) return;
    t.total = (t.end ?? t.marks.save1End ?? t.marks.handEnd ?? t.marks.gsEnd ?? now()) - t.t0;
    C.ops.push(t);
  }
  const origStringify = JSON.stringify, origParse = JSON.parse, origClone = globalThis.structuredClone;
  JSON.stringify = function (v, r, s) {
    const isGs = Array.isArray(v) && v.length === 2 && v[0] && typeof v[0] === 'object' && 'code' in v[0] && 'players' in v[0] && !ctx.includes('save');
    if (isGs && (!T || !T.rejected)) openTrace(v[0].code, gsPending?.t0 ?? now());
    if (isGs) gsPending = null;
    if (isGs) ctx.push('gameState');
    const t0 = now(), out = origStringify(v, r, s), d = now() - t0;
    if (isGs) {
      ctx.pop(); const tot = now() - T.t0;
      if (T.rejected) seg('gameStateCompare', d); else { seg('gameState', tot); T.marks.gsEnd = now(); T.bytes.gameState = out.length; }
      const n = v[0].reviews?.length ?? 0, b = gsByReviews[n] ??= { n: 0, bytes: 0, ms: 0, players: 0 }; b.n++; b.bytes += out.length; b.ms += tot; b.players += v[0].players.length;
      if (T.rejected) closeTrace();
    }
    let cat = isGs ? 'gameState' : ctx.includes('save') ? 'checkpoint' : (v && typeof v === 'object' && typeof v.type === 'string') ? 'msg:' + v.type : 'other';
    C.strCalls[cat] = (C.strCalls[cat] ?? 0) + 1; C.strMs[cat] = (C.strMs[cat] ?? 0) + d;
    return out;
  };
  JSON.parse = function (...a) { const t = now(); try { return origParse.apply(this, a); } finally { C.parse++; C.parseMs += now() - t; } };
  globalThis.structuredClone = function (value, o) {
    const where = top(), parent = ctx[ctx.length - 2] ?? 'none';
    const key = where === 'atomic' ? 'atomic_snapshot' : where === 'checkpoint' ? (ctx.includes('gameState') ? 'checkpoint_for_gameState' : ctx.includes('save') ? 'checkpoint_for_save' : 'checkpoint_other')
      : where === 'reviewFor' ? 'review_events' : where + '<' + parent;
    const t = now(), out = origClone(value, o), d = now() - t;
    const c = C.clones[key] ??= { n: 0, ms: 0 }; c.n++; c.ms += d;
    if (T) T.cl[key] = (T.cl[key] ?? 0) + 1;
    if (++sampleTick % 8 === 0) { const b = C.cloneBytes[key] ??= []; if (b.length < 4000) b.push(v8.serialize(value).length); }
    return out;
  };
  const P = HoldemHand.prototype;
  const wrapCtx = (name, label, after) => { const orig = P[name]; P[name] = function (...a) { ctx.push(label); const t = now(); try { return orig.apply(this, a); } finally { ctx.pop(); after?.call(this, now() - t, a); } }; };
  { const orig = P.checkpoint; P.checkpoint = function () { const t = now(), forGs = !ctx.includes('save'); if (forGs) ctx.push('gameState'); ctx.push('checkpoint'); try { return orig.call(this); } finally { ctx.pop(); if (forGs) { ctx.pop(); gsPending = { t0: t }; } } }; }
  wrapCtx('reviewFor', 'reviewFor');
  wrapCtx('chipTotal', 'chipTotal', ms => { C.chipTotal.n++; C.chipTotal.ms += ms; if (T) { T.chipTotalN = (T.chipTotalN ?? 0) + 1; T.chipTotalMs = (T.chipTotalMs ?? 0) + ms; } });
  wrapCtx('viewFor', 'viewFor', function (ms) { const k = ctx.includes('reviewFor') ? 'review' : ctx.includes('save') ? 'save' : !T ? 'outside_operation' : T.marks.sendStart ? 'broadcast' : T.marks.save1End && !T.marks.statsStart ? 'result_build' : 'operation_other'; const v = C.viewFor[k] ??= { n: 0, ms: 0 }; v.n++; v.ms += ms; });
  { // finish = settlement computation (pots, side pots, split payouts, evaluation, result checks); recorded with the hand shape
    const orig = P.finish;
    P.finish = function (showdown) {
      const allIn = this.players.filter(p => !p.folded && p.stack === 0).length;
      ctx.push('finish'); const t = now();
      try { return orig.call(this, showdown); }
      finally {
        ctx.pop(); const d = now() - t;
        if (T) { T.finishMs = (T.finishMs ?? 0) + d; T.settle = { showdown: !!showdown, players: this.players.length, pots: this.pots.length, splitPots: this.pots.filter(p => p.winnerIds.length > 1).length,
          refunds: this.refunds.length, allIn,
          maxStack: Math.max(...this.players.map(p => p.stack)), potTotal: this.pots.reduce((s, p) => s + p.amount, 0) }; }
      }
    };
  }
  { // atomic: snapshot clone + chip checks + the operation body (run is timed separately so the overhead is exact)
    const orig = P.atomic;
    P.atomic = function (run) {
      if (ctx.includes('atomic')) return orig.call(this, run);
      ctx.push('atomic'); const t = now(); let runMs = 0;
      try { return orig.call(this, () => { ctx.push('run'); const r0 = now(); try { return run(); } finally { runMs += now() - r0; ctx.pop(); } }); }
      finally { ctx.pop(); const d = now() - t; if (T) { T.atomicMs = (T.atomicMs ?? 0) + d; T.atomicRunMs = (T.atomicRunMs ?? 0) + runMs; } }
    };
  }
  let depth = 0;
  for (const name of ['act', 'timeout', 'revealRiver', 'depart']) {
    const orig = P[name];
    P[name] = function (...a) {
      if (depth) return orig.apply(this, a);
      const kind = name === 'timeout' ? (this.runout ? (this.runout.phase === 'squeezing' ? 'runout_squeeze' : 'runout_step') : 'turn_timeout') : name;
      depth++; const t = now(), was = this.complete; let ok = false;
      try { const r = orig.apply(this, a); ok = true; return r; }
      finally {
        depth--; const d = now() - t;
        if (name === 'act') { C.acts.n++; if (!ok) C.acts.rejected++; }
        if (T) { T.kind ??= kind; seg('handOp', d); T.marks.handEnd = now(); if (!ok) T.rejected = true; if (!was && this.complete) T.settled = true; }
      }
    };
  }
  const send = WebSocket.prototype.send;
  WebSocket.prototype.send = function (data, ...rest) {
    const out = send.call(this, data, ...rest), t1 = now();
    if (typeof data === 'string' && data.startsWith('{"type":"room"')) {
      if (T && T.marks.sendStart) { T.sends++; T.end = t1; }
      if (this.__actRecv !== undefined) { C.req.push({ recv: this.__actRecv, sent: t1, trace: T, room: T?.room }); if (T) T.reqRecv = this.__actRecv; this.__actRecv = undefined; }
    }
    return out;
  };
  const emit = WebSocket.prototype.emit;
  WebSocket.prototype.emit = function (ev, ...a) {
    if (ev === 'message' && Buffer.isBuffer(a[0]) && a[0].indexOf('"type":"act"') === 1) this.__actRecv = now();
    return emit.call(this, ev, ...a);
  };
  new PerformanceObserver(list => { for (const e of list.getEntries()) { C.gc.n++; C.gc.ms += e.duration; } }).observe({ entryTypes: ['gc'] });

  // ---- faultHook marks (no faults are injected in this tool) -----------------------------------------------------
  let saveStart = 0;
  const faultHook = point => {
    const t = now();
    if (point === 'checkpoint_saving') { saveStart = t; ctx.push('save'); }
    if (!T) return;
    const m = T.marks;
    if (point === 'hand_settled') m.settled = t;
    else if (point === 'review_saved') m.review = t;
    else if (point === 'daily_row') { m.dailyStart ??= t; T.dailyRows = (T.dailyRows ?? 0) + 1; }
    else if (point === 'daily_computed') m.dailyEnd = t;
    else if (point === 'before_stats') m.statsStart = t;
    else if (point === 'stats_recorded') m.statsEnd = t;
    else if (point === 'next_hand_built') T.kind ??= 'next_hand';
    else if (point === 'before_send') { m.sendStart = t; T.end = t; queueMicrotask(closeTrace); }
  };
  const store = {
    load() { return realStore.load(); },
    save(state) {
      const t1 = now(); let str = 0;
      const t0s = C.strMs.checkpoint ?? 0;
      try { realStore.save(state); }
      finally {
        ctx.pop(); const t2 = now(); str = (C.strMs.checkpoint ?? 0) - t0s;
        const s = { build: t1 - saveStart, str, sql: t2 - t1 - str, total: t2 - saveStart };
        if (measuring) C.saves.push(s);
        if (T) { T.saves++; const k = T.saves === 1 ? 'save1' : 'save2'; seg(k + ':build', s.build); seg(k + ':stringify', s.str); seg(k + ':sqlite', s.sql); T.marks[k + 'Start'] = saveStart; T.marks[k + 'End'] = t2; }
      }
    },
  };
  const recordHand = (id, players) => {
    const t = now();
    try { stats.record(id, players); }
    finally { const d = now() - t; if (measuring) C.stats.push(d); if (T) { seg('statsTx', d); T.statsPlayers = players.length; } }
  };
  let handNo = 0;
  const deck = opts.deckMode === 'split10' ? () => {
    // every 3rd hand: royal flush board for 10 dealt players (holes 0..19, burn 20, flop 21-23, burn 24, turn 25, burn 26, river 27)
    if (++handNo % 3) return shuffledDeck();
    const royal = ['10s', '11s', '12s', '13s', '14s'], rest = shuffledDeck().filter(c => !royal.includes(c)), d = [];
    const at = { 21: 0, 22: 1, 23: 2, 25: 3, 27: 4 };
    for (let i = 0; i < 52; i++) d.push(i in at ? royal[at[i]] : rest.shift());
    return d;
  } : undefined;
  void newDeck;
  const server = createAppServer(() => true, undefined, []);
  let fatal = 0;
  const lobby = attachLobby(server, { ...config, authorize: async token => tokens.get(token) ?? null, store, recordHand, faultHook, deck,
    onFatal: () => { fatal++; },
    seatEvents: config.seatEventLog ? entry => (entry.level === 'error' ? console.error : console.info)(origStringify(entry)) : undefined,
    gameTiming: undefined, ...opts.timing });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const loop = monitorEventLoopDelay({ resolution: 10 });
  let cpu0, t0, rssMax = 0, heapMax = 0, memTimer;
  process.on('message', m => {
    if (m.type === 'tokens') for (const [t, id] of m.tokens) tokens.set(t, id);
    if (m.type === 'start') {
      reset(); measuring = true; loop.enable(); loop.reset(); cpu0 = process.cpuUsage(); t0 = now(); rssMax = 0; heapMax = 0;
      memTimer = setInterval(() => { const u = process.memoryUsage(); rssMax = Math.max(rssMax, u.rss); heapMax = Math.max(heapMax, u.heapUsed); }, 250);
      process.send({ type: 'started' });
    }
    if (m.type === 'stop') {
      measuring = false; closeTrace(); clearInterval(memTimer);
      const cpu = process.cpuUsage(cpu0), wall = now() - t0; loop.disable();
      process.send({ type: 'report', report: { wallMs: r3(wall), cpuPercent: r3(100 * (cpu.user + cpu.system) / 1000 / wall), loopDelayMs: { p50: r3(loop.percentile(50) / 1e6), p95: r3(loop.percentile(95) / 1e6), p99: r3(loop.percentile(99) / 1e6), max: r3(loop.max / 1e6) },
        rssMaxMB: r3(rssMax / 1e6), heapUsedMaxMB: r3(heapMax / 1e6), fatal, ...summary(wall) } });
    }
    if (m.type === 'exit') { lobby.close(); realStore.close?.(); stats.close(); server.close(); setTimeout(() => process.exit(0), 200); }
  });
  function summary(wall) {
    const ops = C.ops;
    // exclusive segments of one operation (ms). gameState and handOp are measured directly; the rest from hook marks.
    const split = o => {
      const m = o.marks, s = o.seg, out = {};
      out.gameState = s.gameState ?? 0;
      out.atomicSnapshotAndChecks = Math.max(0, (o.atomicMs ?? 0) - (o.atomicRunMs ?? 0));
      out.settlementCompute = o.finishMs ?? 0;
      out.gameTransition = Math.max(0, (s.handOp ?? 0) - out.atomicSnapshotAndChecks - out.settlementCompute);
      const firstSave = m.save1Start ?? m.sendStart ?? o.end;
      out.reviewSave = m.settled !== undefined && m.review !== undefined ? m.review - m.settled : 0;
      const syncStart = m.handEnd ?? m.gsEnd ?? o.t0;
      out.syncBeforeSave = Math.max(0, (firstSave ?? syncStart) - syncStart - out.reviewSave);
      for (const k of ['save1', 'save2']) for (const p of ['build', 'stringify', 'sqlite']) out[k + ':' + p] = s[k + ':' + p] ?? 0;
      out.resultBuild = m.statsStart !== undefined && m.save1End !== undefined ? m.statsStart - m.save1End : 0; // viewFor x players + today's results (BigInt)
      out.dailyResults = m.dailyStart !== undefined && m.dailyEnd !== undefined ? m.dailyEnd - m.dailyStart : 0;   // part of resultBuild
      out.statsTx = s.statsTx ?? 0;
      out.commitAssign = m.statsEnd !== undefined && m.save2Start !== undefined ? Math.max(0, m.save2Start - m.statsEnd) : 0;
      out.broadcast = m.sendStart !== undefined && o.end !== undefined ? o.end - m.sendStart : 0;
      out.total = o.total;
      return out;
    };
    const groups = {};
    for (const o of ops) {
      const k = (o.kind ?? 'other') + (o.settled ? ':settle' : '') + (o.settled && o.settle ? (o.settle.showdown ? '_showdown' : '_fold') : '');
      const g = groups[k] ??= { n: 0, cl: {}, segs: {}, saves: [], settle: { pots: [], splitPots: 0, sidePotHands: 0, refunds: 0, allInPlayers: [], maxStack: 0, potTotalMax: 0 }, dailyRows: 0, chipTotalN: 0, bytes: [] };
      g.n++; const sp = split(o);
      for (const [s, v] of Object.entries(sp)) (g.segs[s] ??= []).push(v);
      for (const [c, v] of Object.entries(o.cl)) g.cl[c] = (g.cl[c] ?? 0) + v;
      g.saves.push(o.saves); g.chipTotalN += o.chipTotalN ?? 0; g.dailyRows += o.dailyRows ?? 0; if (o.bytes.gameState) g.bytes.push(o.bytes.gameState);
      if (o.settle) { const z = g.settle; z.pots.push(o.settle.pots); if (o.settle.splitPots) z.splitPots++; if (o.settle.pots > 1) z.sidePotHands++; z.refunds += o.settle.refunds; z.allInPlayers.push(o.settle.allIn); z.maxStack = Math.max(z.maxStack, o.settle.maxStack); z.potTotalMax = Math.max(z.potTotalMax, o.settle.potTotal); }
    }
    const opsOut = Object.fromEntries(Object.entries(groups).map(([k, g]) => [k, { n: g.n, clonesPerOp: Object.fromEntries(Object.entries(g.cl).map(([c, v]) => [c, r3(v / g.n)])), savesPerOp: r3(g.saves.reduce((a, b) => a + b, 0) / g.n), chipTotalPerOp: r3(g.chipTotalN / g.n), dailyRowsPerOp: r3(g.dailyRows / g.n),
      gameStateBytes: dist(g.bytes), segments: Object.fromEntries(Object.entries(g.segs).map(([s, v]) => [s, dist(v)])),
      settle: g.settle.pots.length ? { n: g.settle.pots.length, potsPerHand: dist(g.settle.pots), handsWithSidePots: g.settle.sidePotHands, handsWithSplitPot: g.settle.splitPots, refunds: g.settle.refunds, allInPlayers: dist(g.settle.allInPlayers), maxStack: g.settle.maxStack, potTotalMax: g.settle.potTotalMax } : undefined }]));
    // wait before an act's operation starts: other rooms' operations that ran between the frame being read and this one
    const tl = ops.slice().sort((a, b) => a.t0 - b.t0);
    const wait = { normal: { serverWindow: [], beforeStart: [], otherOps: [], otherSettleOps: [] }, settle: { serverWindow: [], beforeStart: [], otherOps: [], otherSettleOps: [] } };
    for (const q of C.req) {
      const o = q.trace; if (!o) continue; const w = wait[o.settled ? 'settle' : 'normal'];
      w.serverWindow.push(q.sent - q.recv); w.beforeStart.push(Math.max(0, o.t0 - q.recv));
      let other = 0, otherS = 0;
      for (const x of tl) { if (x === o || x.room === o.room) continue; if (x.t0 >= o.t0) break; const end = x.t0 + x.total; const ov = Math.min(end, o.t0) - Math.max(x.t0, q.recv); if (ov > 0) { other += ov; if (x.settled) otherS += ov; } }
      w.otherOps.push(other); w.otherSettleOps.push(otherS);
    }
    // concentration: other rooms' settlements within 500 ms before each settlement
    const settles = tl.filter(o => o.settled), conc = [];
    for (const o of settles) conc.push(settles.filter(x => x !== o && x.room !== o.room && x.t0 <= o.t0 && x.t0 > o.t0 - 500).length);
    const cloneBytes = Object.fromEntries(Object.entries(C.cloneBytes).map(([k, v]) => [k, dist(v)]));
    return {
      ops: opsOut, wait: Object.fromEntries(Object.entries(wait).map(([k, w]) => [k, Object.fromEntries(Object.entries(w).map(([s, v]) => [s, dist(v)]))])),
      concentration: { settlements: settles.length, otherRoomSettlesWithin500msBefore: dist(conc), histogram: conc.reduce((h, v) => (h[v] = (h[v] ?? 0) + 1, h), {}) },
      clones: Object.fromEntries(Object.entries(C.clones).map(([k, v]) => [k, { n: v.n, perSec: r3(v.n / (wall / 1000)), msTotal: r3(v.ms), msMean: r3(v.ms / v.n), bytesSampled: cloneBytes[k] }])),
      chipTotal: { n: C.chipTotal.n, msTotal: r3(C.chipTotal.ms), msMean: C.chipTotal.n ? r3(C.chipTotal.ms / C.chipTotal.n) : null },
      viewFor: Object.fromEntries(Object.entries(C.viewFor).map(([k, v]) => [k, { n: v.n, msTotal: r3(v.ms), msMean: r3(v.ms / v.n) }])),
      jsonParse: { n: C.parse, msTotal: r3(C.parseMs), note: 'all JSON.parse in the server process (mostly incoming client frames); the gameState comparison parse runs only after a failed operation' },
      stringify: { calls: C.strCalls, msTotal: Object.fromEntries(Object.entries(C.strMs).map(([k, v]) => [k, r3(v)])) },
      saves: { n: C.saves.length, totalMs: dist(C.saves.map(s => s.total)), buildMs: dist(C.saves.map(s => s.build)), stringifyMs: dist(C.saves.map(s => s.str)), sqliteMs: dist(C.saves.map(s => s.sql)) },
      statsTxMs: dist(C.stats), acts: C.acts, gc: { n: C.gc.n, ms: r3(C.gc.ms) },
      gameStateByReviews: Object.fromEntries(Object.entries(gsByReviews).map(([k, b]) => [k, { n: b.n, bytesMean: Math.round(b.bytes / b.n), msMean: r3(b.ms / b.n), playersMean: r3(b.players / b.n) }])),
    };
  }
  process.send({ type: 'ready', port: server.address().port });
}

// =====================================================================================================================
// parent: bots and scenes
// =====================================================================================================================
let actTick = null;
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
class Bot {
  constructor(url, token, o) {
    Object.assign(this, { url, token, role: o.role, strategy: o.strategy, room: null, id: null, acted: new Set(), pingId: 0, roomIndex: o.roomIndex, rebuy: o.rebuy,
      local: o.localAddress, ctl: o.ctl, samples: o.samples, random: rng(o.seed), errors: {}, rebuyFor: null });
    this.connect();
  }
  connect() {
    this.socket = new (WS())(this.url, { localAddress: this.local });
    this.opened = new Promise((resolve, reject) => { this.socket.once('open', resolve); this.socket.once('error', reject); });
    this.socket.on('error', () => {});
    this.socket.on('message', data => {
      const m = JSON.parse(String(data));
      if (m.type === 'error' || m.type === 'requestRejected') { const k = m.code ?? m.reason; this.errors[k] = (this.errors[k] ?? 0) + 1; if (this.pending && m.code === 'GAME_ERROR') { this.ctl.rejected++; this.pending = null; } }
      if (m.type === 'joined') { this.id = m.playerId; clearInterval(this.ping); this.ping = setInterval(() => this.send({ type: 'ping', id: ++this.pingId }), 5000); }
      if (m.type === 'joined' || m.type === 'room') {
        this.room = m.room; const h = m.room.holdem;
        if (this.pending && h && (h.id !== this.pending.handId || h.revision > this.pending.revision)) {
          if (this.ctl.measuring) this.samples.push({ room: this.roomIndex, ms: performance.now() - this.pending.at, settle: h.id === this.pending.handId && h.street === 'complete' });
          this.pending = null;
        }
        this.onRoom?.(this); this.maybeRebuy(); this.maybeAct();
      }
    });
  }
  send(value) { if (this.socket.readyState === 1) { (this.sentTypes ??= {})[value.type] = (this.sentTypes[value.type] ?? 0) + 1; this.socket.send(JSON.stringify({ ...value, accessToken: this.token })); } }
  maybeRebuy() {
    const r = this.room, h = r?.holdem; if (!this.rebuy || !h || h.street !== 'complete' || this.rebuyFor === h.id) return;
    const me = r.players.find(p => p.id === this.id); if (!me || me.seat === null || me.stack > 0 || (r.rebuyRequests ?? []).some(q => q.playerId === this.id)) return;
    this.rebuyFor = h.id;
    const amount = Math.max(1, Math.floor(this.rebuy.min + this.random() * (this.rebuy.max - this.rebuy.min)));
    setTimeout(() => this.send({ type: 'requestRebuy', amount, clientRequestId: crypto.randomUUID() }), 30);
  }
  maybeAct() {
    const h = this.room?.holdem;
    if (this.role === 'spectator' || !this.ctl.acting || !h) return;
    if (h.runout?.phase === 'squeezing' && h.runout.playerId === this.id) {
      const key = 'sq:' + h.id; if (this.acted.has(key)) return; this.acted.add(key);
      setTimeout(() => this.send({ type: 'revealRiver', handId: h.id }), this.ctl.delay); return;
    }
    if (this.ctl.align && !this.ctl.align.free && h.id !== this.ctl.align.cur[this.roomIndex]) return; // lock-step start (s5settle)
    if (h.actorId !== this.id || !h.legal) return;
    const key = h.id + ':' + h.revision; if (this.acted.has(key)) return;
    this.acted.add(key); if (this.acted.size > 500) this.acted.clear();
    const go = () => {
      const cur = this.room?.holdem; if (!this.ctl.acting || cur?.revision !== h.revision || cur.id !== h.id) return;
      const l = cur.legal;
      let action = l.canCheck ? 'check' : 'call';
      if (this.strategy === 'allin' && l.canAllIn) action = 'allIn';
      else if (this.strategy === 'mixed' && !l.canCheck && this.random() < 0.3) action = 'fold';
      this.pending = { handId: h.id, revision: h.revision, at: performance.now() };
      if (this.ctl.measuring) this.ctl.sent++;
      this.send({ type: 'act', handId: h.id, revision: h.revision, action });
    };
    if (this.ctl.tick) (actTick ??= new Set()).add(go); else setTimeout(go, this.ctl.delay);
  }
  async until(pred, what, ms = 20000) { for (const end = Date.now() + ms; !pred(this.room); await sleep(20)) if (Date.now() > end) throw new Error('bot timeout: ' + what); return this.room; }
  close() { clearInterval(this.ping); clearInterval(this.duty); this.socket.terminate(); }
}
function hostDuties(bot) {
  // Approvals are paced (one per 500 ms): the production limit of 30 messages per 10 s per socket stays in force.
  const seen = new Set(), queue = [];
  bot.duty = setInterval(() => { const m = queue.shift(); if (m) bot.send(m); }, 500);
  bot.onRoom = b => {
    for (const q of b.room.seatRequests ?? []) if (!seen.has(q.id)) { seen.add(q.id); queue.push({ type: 'resolveSeatRequest', requestId: q.id, approve: true }); }
    for (const q of b.room.rebuyRequests ?? []) if (!seen.has(q.id)) { seen.add(q.id); queue.push({ type: 'resolveRebuyRequest', requestId: q.id, approve: true }); }
  };
}

const NORMAL = { turnMs: 20000, nextHandMs: 1500, runoutMs: 1500 }, FAST = { turnMs: 20000, nextHandMs: 2500, runoutMs: 400 };
const SCENES = {
  st6: { desc: '1 room x 6, mixed bots (30% fold when facing a bet, else check/call): normal acts, fold and showdown settlements', rooms: 1, seated: 6, strategy: 'mixed', timing: NORMAL, delay: 120, target: 30 },
  st10: { desc: '1 room x 10, mixed bots', rooms: 1, seated: 10, strategy: 'mixed', timing: NORMAL, delay: 120, target: 30 },
  st10allin: { desc: '1 room x 10, everyone all-in preflop, busted players rebuy 100..1000 (uneven stacks -> side pots), every 3rd hand royal board (all split)', rooms: 1, seated: 10, strategy: 'allin', timing: FAST, delay: 120, target: 40, deckMode: 'split10', rebuy: { min: 100, max: 1000 } },
  st10allinbig: { desc: 'as st10allin with startingChips 1,000,000, maxRebuy 1,000,000,000, rebuys 1e8..1e9 (large chip counts, totals ~5e9)', rooms: 1, seated: 10, strategy: 'allin', timing: FAST, delay: 120, target: 40, deckMode: 'split10', rebuy: { min: 1e8, max: 1e9 }, settings: { startingChips: 1000000, smallBlind: 10, bigBlind: 20, turnSeconds: 30, maxRebuy: 1000000000 } },
  s5settle: { desc: '5 rooms x 6 check/call on one shared 350 ms tick: rooms run in lock-step, so hand ends (settlements) coincide', rooms: 5, seated: 6, strategy: 'checkcall', timing: NORMAL, tick: 350, target: 50 },
};

function startChild(o) {
  const proc = fork(__filename, ['--child', JSON.stringify(o)], { cwd: root, stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    env: Object.fromEntries(Object.entries({ ...process.env, NODE_ENV: 'test' }).filter(([k]) => !['GAME_TIMING_LOG', 'DEBUG_LOG', 'STATE_DB_PATH', 'STATS_DB_PATH', 'SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY'].includes(k))) });
  const log = { stdoutLines: 0, stderr: [], chipAuditErrors: 0 };
  let rest = ''; proc.stdout.on('data', c => { const parts = (rest + c).split('\n'); rest = parts.pop(); log.stdoutLines += parts.length; });
  proc.stderr.on('data', c => { const s = String(c); if (s.includes('chip_audit')) log.chipAuditErrors++; if (log.stderr.length < 20) log.stderr.push(s.slice(0, 300)); });
  const msg = type => new Promise(resolve => { const h = m => { if (m.type === type) { proc.off('message', h); resolve(m); } }; proc.on('message', h); });
  return { proc, log, msg, exit: async () => { if (proc.exitCode !== null || !proc.connected) return; proc.send({ type: 'exit' }); await new Promise(r => { proc.once('exit', r); setTimeout(() => { proc.kill(); r(); }, 4000); }); } };
}

async function runScene(name, o, sampleNo) {
  const def = SCENES[name];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-725-'));
  const ch = startChild({ dir, timing: def.timing, deckMode: def.deckMode });
  const samples = [], ctls = [], bots = [], groups = [];
  const parentLoop = monitorEventLoopDelay({ resolution: 10 });
  try {
    const { port } = await ch.msg('ready');
    const url = `ws://127.0.0.1:${port}/lobby`;
    for (let ri = 0; ri < def.rooms; ri++) {
      const ctl = { acting: true, delay: 100, tick: false, measuring: false, sent: 0, rejected: 0 }; ctls.push(ctl);
      const toks = Array.from({ length: def.seated }, () => ['fake-' + crypto.randomBytes(16).toString('hex'), { accountId: crypto.randomUUID(), sessionId: crypto.randomUUID() }]);
      ch.proc.send({ type: 'tokens', tokens: toks }); await sleep(20);
      const rb = toks.map(([t], i) => new Bot(url, t, { role: i === 0 ? 'host' : 'player', strategy: def.strategy, localAddress: '127.0.0.' + (2 + ri), ctl, samples, roomIndex: ri, seed: 7250 + 100 * sampleNo + 10 * ri + i, rebuy: def.rebuy }));
      const host = rb[0]; hostDuties(host);
      await host.opened; host.send({ type: 'create', nickname: 'host' + ri, game: 'holdem', maxPlayers: def.seated, reviewIndex: true });
      const code = (await host.until(x => x?.code, 'create')).code;
      if (def.settings) { host.send({ type: 'updateSettings', settings: def.settings, expectedRevision: host.room.settingsRevision }); await host.until(x => x.settings?.startingChips === def.settings.startingChips, 'settings'); }
      host.send({ type: 'requestSeat', seat: 0 });
      for (let i = 1; i < def.seated; i++) { await rb[i].opened; rb[i].send({ type: 'join', code, nickname: `b${ri}-${i}`, reviewIndex: true }); await rb[i].until(x => x?.code === code, 'join'); rb[i].send({ type: 'requestSeat', seat: i }); }
      await host.until(x => x.players.filter(p => p.seat !== null).length === def.seated, 'seated');
      groups.push({ host, done: new Set(), ri }); bots.push(...rb);
    }
    for (const g of groups) { const prev = g.host.onRoom; g.host.onRoom = b => { prev(b); const h = b.room.holdem; if (h?.street === 'complete') g.done.add(h.id); }; }
    for (const g of groups) g.host.send({ type: 'startHand', previousHandId: null });
    // warm-up: 10 hands per room (saturates the 10 kept reviews), capped at 150 s
    const warmEnd = Date.now() + 150000;
    while (Date.now() < warmEnd && groups.some(g => g.done.size < 10)) await sleep(250);
    const warmed = groups.map(g => g.done.size);
    for (const c of ctls) c.delay = def.delay ?? 150;
    let tickTimer, aligned = null;
    if (def.tick) {
      // Lock-step: the hands in progress finish, new hands wait until every room has one, then all rooms act on one shared tick.
      const align = { free: false, cur: groups.map(g => g.host.room.holdem?.id) };
      for (const c of ctls) { c.align = align; c.tick = true; }
      tickTimer = setInterval(() => { const f = actTick; actTick = null; if (f) for (const x of f) x(); }, def.tick);
      const end = Date.now() + 60000;
      while (Date.now() < end && !groups.every((g, i) => { const h = g.host.room.holdem; return h && h.id !== align.cur[i] && h.street !== 'complete'; })) await sleep(50);
      align.free = true; aligned = Date.now() < end; for (const b of bots) b.maybeAct();
    }
    await sleep(3000);
    const handsAt = groups.map(g => g.done.size);
    ch.proc.send({ type: 'start' }); await ch.msg('started');
    parentLoop.enable(); for (const c of ctls) c.measuring = true;
    const t0 = Date.now(), handsNow = () => groups.reduce((s, g, i) => s + g.done.size - handsAt[i], 0);
    while (Date.now() - t0 < 20000 || (handsNow() < def.target && Date.now() - t0 < 150000)) await sleep(250);
    for (const c of ctls) c.measuring = false;
    const seconds = (Date.now() - t0) / 1000;
    ch.proc.send({ type: 'stop' }); const { report } = await ch.msg('report');
    parentLoop.disable(); clearInterval(tickTimer); actTick = null;
    const errors = {}; for (const b of bots) for (const [k, v] of Object.entries(b.errors)) errors[k] = (errors[k] ?? 0) + v;
    const out = { scene: name, sample: sampleNo, desc: def.desc, timing: def.timing, tick: def.tick ?? null, botDelayMs: def.tick ? null : def.delay, rooms: def.rooms, seatedPerRoom: def.seated, warmedHands: warmed, lockStepAligned: aligned, seconds: r3(seconds),
      progress: { completedHands: handsNow(), actsSentByBots: ctls.reduce((s, c) => s + c.sent, 0), rejectedByServer: ctls.reduce((s, c) => s + c.rejected, 0) },
      clientLatencyMs: { normal: dist(samples.filter(s => !s.settle).map(s => s.ms)), settle: dist(samples.filter(s => s.settle).map(s => s.ms)) },
      clientErrors: errors, rateLimitedBots: bots.filter(b => b.errors.RATE_LIMITED).map(b => ({ role: b.role, sent: b.sentTypes })), parentLoopP99Ms: r3(parentLoop.percentile(99) / 1e6), childStdoutLines: ch.log.stdoutLines, chipAuditErrorLines: ch.log.chipAuditErrors, childStderr: ch.log.stderr, server: report };
    // assertions: the scene really played and settled
    const settleOps = Object.entries(report.ops).filter(([k]) => k.includes(':settle')).reduce((s, [, v]) => s + v.n, 0);
    out.assertions = { settlementsMeasured: settleOps, actsAccepted: report.acts.n - report.acts.rejected, fatal: report.fatal,
      ok: settleOps >= Math.min(20, def.target) && report.acts.n - report.acts.rejected > 0 && report.fatal === 0 && out.progress.rejectedByServer === 0 && ch.log.chipAuditErrors === 0 };
    return out;
  } finally { for (const b of bots) b.close(); await ch.exit(); fs.rmSync(dir, { recursive: true, force: true }); }
}

// =====================================================================================================================
// bigint: microbenchmark of the exact today's-results arithmetic (dailyWith) — NOT the game path, for scale only
// =====================================================================================================================
async function bigint(o) {
  const { exactNetChips, netChipsWire } = await import(pathToFileURL(path.join(root, 'packages/shared/src/chipTotals.ts')).href);
  const N = 200000, rows = [];
  const cases = [
    ['typical (±1,000 per hand, total ~1e4)', { netChips: 12345 }, 1000],
    ['large (rebuy 1e9 scale, total ~1e11)', { netChips: 98_765_432_101 }, 999_999_999],
    ['near the safe-integer edge (total 9.0e15, crossing to netChipsText)', { netChips: 9_007_199_254_740_000 }, 999_999_999_999],
    ['beyond the safe range (netChipsText 1e20)', { netChipsText: '100000000000000000000' }, 999_999_999],
  ];
  for (const [name, line, delta] of cases) {
    for (let w = 0; w < 20000; w++) { const r = { ...line }; const t = exactNetChips(r) + BigInt(delta); delete r.netChips; delete r.netChipsText; Object.assign(r, netChipsWire(t)); }
    const t0 = performance.now();
    let sink = 0;
    for (let i = 0; i < N; i++) { const r = { ...line }; const t = exactNetChips(r) + BigInt(delta); delete r.netChips; delete r.netChipsText; Object.assign(r, netChipsWire(t)); sink += r.netChips === undefined ? 1 : 0; }
    const d = performance.now() - t0;
    rows.push({ case: name, iterations: N, usPerRow: r3(d * 1000 / N), wire: sink ? 'netChipsText' : 'netChips' });
  }
  return { kind: 'bigint', label: o.label, note: 'per daily row: exactNetChips + BigInt(delta) + netChipsWire, as dailyWith (lobby.ts) does once per player per settled hand; microbenchmark, includes the row object copy', node: process.version, rows };
}

async function parent() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { only: { type: 'string' }, samples: { type: 'string', default: '2' }, label: { type: 'string', default: 'run' } } });
  const cmd = positionals[0];
  const outDir = path.join(__dirname, '..', 'results'); fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const meta = { node: process.version, platform: `${process.platform} ${process.arch}`, cpu: os.cpus()[0]?.model, cpus: os.cpus().length, ramGB: Math.round(os.totalmem() / 1e9), startedAt: new Date().toISOString() };
  let result;
  if (cmd === 'bigint') result = { ...meta, ...(await bigint(values)) };
  else if (cmd === 'scenes') {
    const names = (values.only ?? Object.keys(SCENES).join(',')).split(',');
    const runs = [];
    for (let s = 1; s <= Number(values.samples); s++) for (const n of names) {
      process.stderr.write(`[${new Date().toISOString()}] ${n} sample ${s} ...\n`);
      const r = await runScene(n, values, s); runs.push(r);
      process.stderr.write(`  settlements ${r.assertions.settlementsMeasured} acts ${r.assertions.actsAccepted} ok ${r.assertions.ok} (${r.seconds}s)\n`);
    }
    result = { kind: 'scenes', label: values.label, ...meta, runs };
  } else throw new Error('usage: scenes --only a,b [--samples 2] [--label x] | bigint [--label x]');
  const file = path.join(outDir, `${cmd}-${values.label}-${stamp}.json`);
  fs.writeFileSync(file, JSON.stringify(result, null, 1));
  process.stderr.write('wrote ' + path.relative(root, file).replace(/\\/g, '/') + '\n');
}

if (process.argv[2] === '--child') child().catch(e => { console.error(e); process.exit(1); });
else parent().catch(e => { console.error(e); process.exit(1); });
