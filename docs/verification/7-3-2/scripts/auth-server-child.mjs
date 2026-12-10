// 7-3-2 LOCAL MEASUREMENT ONLY — server under test (child process). Product code is NOT modified.
//
// Wiring follows apps/server/src/index.ts: createAppServer + attachLobby with the REAL accountSessionVerifier
// (apps/server/src/accountSession.ts). Only the external Supabase HTTP boundary (globalThis.fetch) is replaced by a
// controllable virtual auth service. Nothing here measures real Supabase performance.
//
// Differences from production (measurement only, all declared in the result file):
//   - fetch → virtual auth service (latency model chosen by the parent: normal / fast / slow / 503 / hang / revoke)
//   - lobby option maxConnectionsPerIp raised (every bot shares 127.0.0.1); maxConnections stays at the default 240
//   - debugLog: true and an in-memory diagnostic sink (per-request command attribution: ws_request_started,
//     ws_auth_completed); gameTiming sink in memory (game_request_done: queueWaitMs / authMs / totalMs)
//   - memory state store only (no SQLite), seat events off
// IPC: {type:'mode', mode} | {type:'revoke', session} | {type:'reset'} | {type:'counters', id} | {type:'dropAll'} | {type:'exit'}
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';

if (process.env.NODE_ENV === 'production' || process.env.RAILWAY_ENVIRONMENT) throw new Error('local measurement only');
// 7-3-2 implementation phase: AUTH_MEASURE_SERVER_ROOT points at an isolated copy of the BEFORE code (HEAD 540a8a6) for
// before/after runs on the same harness; unset = this working tree.
const root = process.env.AUTH_MEASURE_SERVER_ROOT ? path.resolve(process.env.AUTH_MEASURE_SERVER_ROOT) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const imp = rel => import(pathToFileURL(path.join(root, rel)).href);
const { createAppServer } = await imp('apps/server/src/http.ts');
const { attachLobby } = await imp('apps/server/src/lobby.ts');
const { accountSessionVerifier } = await imp('apps/server/src/accountSession.ts');

// ------------------------------------------------------------------ virtual auth service
// Latency: log-normal around p50 with spread sigma (p95 = p50 * e^(1.645 sigma)). "normal" mimics the 7-1 Preview
// observation (authMs p50 53.7 / p95 163.4 ms) only as a shape; it is NOT a Supabase measurement.
const MODES = {
  fast: { p50: 2, sigma: 0.2 },
  normal: { p50: 54, sigma: 0.672 },
  slow: { p50: 400, sigma: 0.8 },
  outage503: { fail: 503, p50: 30, sigma: 0.2 },
  hang: { hang: true },
};
let mode = 'normal';
const revoked = new Set(); // session ids whose RPC answers null (session ended / replaced)
const now = () => performance.now();
function gauss() { let u = 0, v = 0; while (u === 0) u = Math.random(); while (v === 0) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
const sample = m => Math.min(10_000, m.p50 * Math.exp(m.sigma * gauss()));

let C; let inflight = 0;
const reset = () => {
  C = { t0: now(), rpc: 0, rpcMs: [], rpcOutcome: {}, inflightMax: inflight, inflightTimeline: [], startsPerSec: {},
    byCommand: {}, byConnection: {}, byAccount: {}, authMsByCommand: {}, unavailableByCommand: {}, rejected: 0,
    game: [], opened: 0, closed: 0, closeCodes: {}, statsSamples: [] };
};
reset();
const bump = (o, k, n = 1) => { o[k] = (o[k] ?? 0) + n; };

globalThis.fetch = async (_url, init) => {
  const started = now();
  const token = String(init.headers.Authorization ?? '').slice(7);
  let claims = {};
  try { claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()); } catch { /* malformed */ }
  const m = MODES[mode];
  C.rpc++; inflight++; C.inflightMax = Math.max(C.inflightMax, inflight);
  bump(C.startsPerSec, Math.floor((started - C.t0) / 1000));
  let outcome = 'ok';
  try {
    await new Promise((resolve, reject) => {
      const signal = init.signal;
      const onAbort = () => { clearTimeout(timer); reject(signal.reason ?? new DOMException('aborted', 'AbortError')); };
      const timer = m.hang ? undefined : setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, sample(m));
      if (signal?.aborted) return onAbort();
      signal?.addEventListener('abort', onAbort, { once: true });
    });
    if (m.fail) { outcome = 'http_' + m.fail; return new Response('{"code":"x"}', { status: m.fail }); }
    if (!claims.sub || !claims.session_id || revoked.has(claims.session_id)) { outcome = 'null'; return new Response('null'); }
    return new Response(JSON.stringify(claims.sub));
  } catch (error) { outcome = 'abort'; throw error; }
  finally { inflight--; C.rpcMs.push(now() - started); bump(C.rpcOutcome, outcome); }
};

// ------------------------------------------------------------------ server
const server = createAppServer();
const upgraded = new Set();
server.on('upgrade', (_req, socket) => { upgraded.add(socket); socket.once('close', () => upgraded.delete(socket)); });
const GAME = new Set(['act', 'startHand', 'revealRiver', 'revealCards', 'resetChips']);
const lobby = attachLobby(server, {
  authorize: accountSessionVerifier('https://local-fake.supabase.co', 'sb_publishable_local_fake'),
  maxConnectionsPerIp: 1000, debugLog: true, seatEvents: undefined,
  diagnostic: e => {
    // Every request that reaches ws_request_started runs exactly one authorize() call (lobby.ts handle()).
    // accountRef is the lobby's own 16-hex fingerprint (set after the socket's first verified request).
    if (e.event === 'ws_request_started') { bump(C.byCommand, e.command); bump(C.byConnection, e.connectionId ?? '?'); bump(C.byAccount, e.accountRef ?? 'unverified'); }
    else if (e.event === 'ws_auth_completed') (C.authMsByCommand[GAME.has(e.command) ? 'game' : e.command === 'ping' ? 'ping' : 'other'] ??= []).push(e.authMs);
    else if (e.event === 'ws_auth_unavailable') bump(C.unavailableByCommand, e.command);
    else if (e.event === 'ws_auth_rejected') C.rejected++;
    else if (e.event === 'ws_admitted') C.opened++;
    else if (e.event === 'ws_close') { C.closed++; bump(C.closeCodes, e.code); }
  },
  gameTiming: e => { if (e.event === 'game_request_done') C.game.push({ command: e.command, outcome: e.outcome, queueWaitMs: e.queueWaitMs, authMs: e.authMs, handleMs: e.handleMs, totalMs: e.totalMs }); },
});
const sampler = setInterval(() => {
  const s = lobby.stats();
  C.inflightTimeline.push([Math.round(now() - C.t0), inflight, s.authPending, s.connections]);
  C.statsSamples.push(s);
}, 250);
sampler.unref();
server.listen(0, '127.0.0.1', () => process.send({ type: 'ready', port: server.address().port }));

process.on('message', msg => {
  if (msg.type === 'mode') mode = msg.mode;
  else if (msg.type === 'revoke') revoked.add(msg.session);
  else if (msg.type === 'reset') { reset(); process.send({ type: 'reset', id: msg.id }); }
  else if (msg.type === 'dropAll') { for (const s of upgraded) s.destroy(); process.send({ type: 'dropped', id: msg.id }); }
  else if (msg.type === 'counters') process.send({ type: 'counters', id: msg.id, c: { ...C, elapsedMs: now() - C.t0, inflightNow: inflight, stats: lobby.stats(), rss: process.memoryUsage().rss } });
  else if (msg.type === 'exit') { lobby.close(); server.close(); setTimeout(() => process.exit(0), 200); }
});
