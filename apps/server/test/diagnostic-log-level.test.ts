// FT-BUG-031 (7-2-3): diagnostic log levels, debug default off, no work for disabled lines, repeated-event
// suppression, required failure logs kept, no secrets. Fake tokens, accounts and cards only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import { attachLobby, type ConnectionDiagnostic } from '../src/lobby.ts';
import { createAppServer } from '../src/http.ts';
import { serverConfig } from '../src/config.ts';
import { RoomClient, type ClientConnectionDiagnostic } from '../../mobile/src/services/RoomClient.ts';
import { CardPresentation } from '../../mobile/src/services/cardPresentation.ts';
import { audioTraceLogger, consoleFor } from '../../mobile/src/services/diagnosticsLog.ts';
import type { HoldemView } from '@boardgame/shared';

async function until(fn: () => boolean, ms = 4000) { const end = Date.now() + ms; while (!fn()) { if (Date.now() > end) throw Error('Wait failed'); await new Promise(r => setTimeout(r, 5)); } }
const SERVER_DEBUG = ['ws_message_enqueued', 'ws_request_started', 'ws_app_ping_received', 'ws_auth_completed', 'ws_app_pong_sent', 'ws_transport_ping', 'ws_transport_pong'];
const CLIENT_DEBUG = ['client_ping_queued', 'client_ping_sent', 'client_pong', 'client_request_sent', 'client_token_wait_started', 'client_heartbeat_tick'];
const SECRETS = ['FAKE_SECRET_TOKEN', 'FAKE_ACCOUNT', 'FAKE_SESSION', 'FAKE_NAME', 'Ah', 'Kd'];

/** Server on 127.0.0.1 with the default stdout sink (console.info), counting JSON.stringify of debug-event objects. */
async function serverRun(t: import('node:test').TestContext, options: Partial<Parameters<typeof attachLobby>[1]> = {}) {
  const lines: Record<string, unknown>[] = [];
  const out = (line: string) => { lines.push(JSON.parse(line)); };
  t.mock.method(console, 'info', out); t.mock.method(console, 'warn', out); t.mock.method(console, 'error', out);
  const stringify = JSON.stringify, serialized: string[] = [];
  t.mock.method(JSON, 'stringify', (value: unknown, ...rest: unknown[]) => {
    const event = (value as { event?: unknown } | null)?.event;
    if (typeof event === 'string' && SERVER_DEBUG.includes(event)) serialized.push(event);
    return (stringify as (...a: unknown[]) => string)(value, ...rest);
  });
  const server = createAppServer();
  const lobby = attachLobby(server, { heartbeatMs: 40, authorize: async token => token === 'FAKE_SECRET_TOKEN' ? { accountId: 'FAKE_ACCOUNT', sessionId: 'FAKE_SESSION' } : null, ...options });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}/lobby`;
  const sockets: WebSocket[] = [];
  t.after(async () => { sockets.forEach(s => s.terminate()); lobby.close(); await new Promise<void>(r => server.close(() => r())); });
  const open = async () => {
    const socket = new WebSocket(url); sockets.push(socket);
    const messages: Record<string, any>[] = []; socket.on('message', raw => messages.push(JSON.parse(raw.toString())));
    await once(socket, 'open');
    return { socket, messages };
  };
  return { lines, serialized, open, url, sockets };
}

test('server: DEBUG_LOG off by default; on with DEBUG_LOG=1', () => {
  assert.equal(serverConfig({}).debugLog, false);
  assert.equal(serverConfig({ DEBUG_LOG: '0' }).debugLog, false);
  assert.equal(serverConfig({ DEBUG_LOG: '1' }).debugLog, true);
});

test('server default: no per-request/heartbeat lines and no serialization for them; lifecycle and failures kept', async t => {
  const run = await serverRun(t);
  const { socket, messages } = await run.open();
  socket.send(JSON.stringify({ type: 'create', nickname: 'FAKE_NAME', game: 'holdem', accessToken: 'FAKE_SECRET_TOKEN' }));
  await until(() => messages.some(m => m.type === 'joined'));
  for (let id = 1; id <= 5; id++) socket.send(JSON.stringify({ type: 'ping', id, accessToken: 'FAKE_SECRET_TOKEN' }));
  await until(() => messages.some(m => m.type === 'pong' && m.id === 5));
  await new Promise(r => setTimeout(r, 200)); // several transport ping/pong rounds (heartbeatMs 40)
  const silent = new WebSocket(run.url, { autoPong: false }); run.sockets.push(silent);
  const ended = once(silent, 'close'); await once(silent, 'open'); await ended;
  await until(() => run.lines.filter(e => e.event === 'ws_close').length >= 1);
  const events = run.lines.map(e => String(e.event));
  for (const e of SERVER_DEBUG) assert.ok(!events.includes(e), `${e} is debug`);
  assert.deepEqual(run.serialized, [], 'debug entries are never built or serialized');
  for (const e of ['ws_open', 'ws_admitted', 'ws_authenticated', 'ws_close']) assert.ok(events.includes(e), e);
  const timeout = run.lines.find(e => e.event === 'ws_transport_timeout'); assert.equal(timeout?.level, 'warn');
  assert.equal(run.lines.find(e => e.event === 'ws_terminate' && e.reason === 'heartbeat_timeout')?.level, 'warn');
  const output = JSON.stringify(run.lines);
  for (const secret of [...SECRETS, messages.find(m => m.type === 'joined')!.token]) assert.ok(!output.includes(secret), 'no secret: ' + secret);
});

test('server default: a slow auth and rate-limit violations are still logged (warn)', async t => {
  let slow = false;
  const run = await serverRun(t, { authorize: async () => { if (slow) await new Promise(r => setTimeout(r, 1050)); return { accountId: 'FAKE_ACCOUNT', sessionId: 'FAKE_SESSION' }; } });
  const { socket, messages } = await run.open();
  socket.send(JSON.stringify({ type: 'create', nickname: 'FAKE_NAME', game: 'holdem', accessToken: 'FAKE_SECRET_TOKEN' }));
  await until(() => messages.some(m => m.type === 'joined'));
  // 7-3-2: another token, so the ping's check really runs (the connection's verified result is per exact token).
  slow = true; socket.send(JSON.stringify({ type: 'ping', id: 9, accessToken: 'FAKE_SECRET_TOKEN_2' }));
  await until(() => messages.some(m => m.type === 'pong' && m.id === 9));
  const auth = run.lines.find(e => e.event === 'ws_auth_completed');
  assert.equal(auth?.level, 'warn'); assert.ok(Number(auth?.authMs) >= 1000);
  assert.ok(!run.lines.some(e => e.event === 'ws_app_pong_sent'), 'the pong itself stays debug');
  slow = false;
  const flood = await run.open();
  const closed = once(flood.socket, 'close');
  // One at a time (each answered), so the 10 s message limit trips before the pending-queue limit.
  // 7-3-3 A2: the limit is 60 requests per 10 s (was 30), so the 61st trips it.
  for (let i = 0; i < 61 && flood.socket.readyState === WebSocket.OPEN; i++) {
    const answered = flood.messages.length; flood.socket.send('not json');
    await until(() => flood.messages.length > answered || flood.socket.readyState !== WebSocket.OPEN);
  }
  await closed;
  await until(() => run.lines.some(e => e.event === 'ws_close_requested' && e.reason === 'Rate limit'));
  const rejected = run.lines.filter(e => e.event === 'ws_request_rejected');
  assert.ok(rejected.some(e => e.reason === 'RATE_LIMITED' && e.level === 'warn'), 'rate limit violation is warn');
  assert.ok(rejected.some(e => e.reason === 'INVALID_REQUEST' && e.level === 'info'));
  assert.ok(run.lines.some(e => e.event === 'ws_close_requested' && e.reason === 'Rate limit'));
});

test('server debugLog: the full ping/pong and request chain is restored at level debug', async t => {
  const run = await serverRun(t, { debugLog: true });
  const { socket, messages } = await run.open();
  socket.send(JSON.stringify({ type: 'create', nickname: 'FAKE_NAME', game: 'holdem', accessToken: 'FAKE_SECRET_TOKEN' }));
  await until(() => messages.some(m => m.type === 'joined'));
  socket.send(JSON.stringify({ type: 'ping', id: 3, accessToken: 'FAKE_SECRET_TOKEN' }));
  await until(() => messages.some(m => m.type === 'pong' && m.id === 3));
  await until(() => run.lines.some(e => e.event === 'ws_transport_pong'));
  for (const e of SERVER_DEBUG) assert.equal(run.lines.find(x => x.event === e)?.level, 'debug', e);
});

test('server: a throwing diagnostic sink never stops requests, pongs or the game', async t => {
  const server = createAppServer();
  const lobby = attachLobby(server, { debugLog: true, diagnostic: () => { throw Error('sink failed'); },
    authorize: async () => ({ accountId: 'FAKE_ACCOUNT', sessionId: 'FAKE_SESSION' }) });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const socket = new WebSocket(`ws://127.0.0.1:${(server.address() as AddressInfo).port}/lobby`);
  t.after(async () => { socket.terminate(); lobby.close(); await new Promise<void>(r => server.close(() => r())); });
  const messages: Record<string, any>[] = []; socket.on('message', raw => messages.push(JSON.parse(raw.toString())));
  await once(socket, 'open');
  socket.send(JSON.stringify({ type: 'create', nickname: 'FAKE_NAME', game: 'holdem', accessToken: 'x' }));
  await until(() => messages.some(m => m.type === 'joined'));
  socket.send(JSON.stringify({ type: 'ping', id: 1, accessToken: 'x' }));
  await until(() => messages.some(m => m.type === 'pong' && m.id === 1));
  assert.equal(socket.readyState, WebSocket.OPEN);
});

// ---- client (RoomClient) ----------------------------------------------------------------------------------------
type FakeSocket = { readyState: number; sent: any[]; onopen?: () => void; onmessage?: (e: any) => void; onclose?: (e: any) => void; onerror?: (e: any) => void };
function fakeSockets(t: import('node:test').TestContext) {
  const sockets: FakeSocket[] = []; const original = globalThis.WebSocket;
  globalThis.WebSocket = class { static OPEN = 1; readyState = 1; sent: any[] = []; onopen?: () => void; onmessage?: (e: any) => void; onclose?: (e: any) => void;
    constructor() { sockets.push(this as unknown as FakeSocket); } send(raw: string) { this.sent.push(JSON.parse(raw)); } close() { this.readyState = 3; } } as any;
  t.after(() => { globalThis.WebSocket = original; });
  return sockets;
}
const joined = (socket: FakeSocket) => socket.onmessage!({ data: JSON.stringify({ type: 'joined', room: { code: 'FAKEROOM' }, playerId: 'FAKE_ACCOUNT', token: 'FAKE_SECRET_TOKEN' }) });

test('client default: on-time heartbeat, ping, pong and sends are not logged (nothing built); late ones are (warn)', t => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'] }); let mono = 0; t.mock.method(performance, 'now', () => mono);
  const sockets = fakeSockets(t); const entries: ClientConnectionDiagnostic[] = [];
  const client = new RoomClient('ws://localhost/lobby', () => {}, {}, undefined, e => entries.push(e), false);
  t.after(() => client.dispose());
  client.enter({ type: 'create', nickname: 'FAKE_NAME', game: 'holdem' }); sockets[0].onopen!(); joined(sockets[0]);
  for (let i = 0; i < 6; i++) { // 30 s of on-time heartbeats, each answered at once
    mono += 5000; t.mock.timers.tick(5000);
    const ping = sockets[0].sent.filter(m => m.type === 'ping').at(-1);
    if (ping) sockets[0].onmessage!({ data: JSON.stringify({ type: 'pong', id: ping.id }) });
  }
  assert.ok(sockets[0].sent.filter(m => m.type === 'ping').length >= 5, 'heartbeat itself unchanged');
  for (const e of CLIENT_DEBUG) assert.ok(!entries.some(x => x.event === e), e);
  mono += 65000; t.mock.timers.tick(5000); // a delayed JS timer (background / busy device)
  const tick = entries.find(e => e.event === 'client_heartbeat_tick') as ClientConnectionDiagnostic & { level?: string };
  assert.equal(tick?.level, 'warn'); assert.ok(tick.timerLagMs! >= 1000);
  assert.ok(!JSON.stringify(entries).includes('FAKE_SECRET_TOKEN') && !JSON.stringify(entries).includes('FAKEROOM'));
});

test('client debug: the full heartbeat chain is logged at level debug', t => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'] }); let mono = 0; t.mock.method(performance, 'now', () => mono);
  const sockets = fakeSockets(t); const entries: (ClientConnectionDiagnostic & { level?: string })[] = [];
  const client = new RoomClient('ws://localhost/lobby', () => {}, {}, undefined, e => entries.push(e), true);
  t.after(() => client.dispose());
  client.enter({ type: 'create', nickname: 'FAKE_NAME', game: 'holdem' }); sockets[0].onopen!(); joined(sockets[0]);
  mono += 5000; t.mock.timers.tick(5000);
  const ping = sockets[0].sent.find(m => m.type === 'ping'); sockets[0].onmessage!({ data: JSON.stringify({ type: 'pong', id: ping.id }) });
  for (const e of ['client_heartbeat_tick', 'client_ping_queued', 'client_ping_sent', 'client_pong', 'client_request_sent']) assert.equal(entries.find(x => x.event === e)?.level, 'debug', e);
});

function outageRun(t: import('node:test').TestContext, debug: boolean, logger?: (e: ClientConnectionDiagnostic) => void) {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'] });
  const sockets = fakeSockets(t); const entries: (ClientConnectionDiagnostic & { level?: string })[] = []; let status = '';
  const client = new RoomClient('ws://localhost/lobby', s => { status = s.status; }, {}, undefined, logger ?? (e => entries.push(e)), debug);
  t.after(() => client.dispose());
  client.enter({ type: 'create', nickname: 'FAKE_NAME', game: 'holdem' }); sockets[0].onopen!(); joined(sockets[0]);
  // 25 failed attempts: the first loss, then every retry's socket closes at once (server unreachable).
  for (let i = 0; i < 25; i++) { sockets.at(-1)!.onclose!({ code: 1006, reason: '', wasClean: false }); t.mock.timers.tick(1000); }
  return { sockets, entries, client, status: () => status };
}

test('client outage: attempts 1-3 and every 10th logged in full, the rest counted; one summary when it ends', t => {
  const run = outageRun(t, false);
  assert.equal(run.sockets.length, 26, 'every retry still happens (logging changes nothing)');
  assert.equal(run.status(), 'reconnecting');
  const lost = run.entries.filter(e => e.event === 'client_connection_lost');
  assert.equal(lost.length, 5, 'attempts 1, 2, 3, 10, 20'); assert.ok(lost.every(e => e.level === 'warn'));
  // A cycle runs from connection_lost to that retry's close: the first loss's close + the closes of cycles 1, 2, 3, 10, 20.
  assert.equal(run.entries.filter(e => e.event === 'client_close').length, 6);
  assert.ok(!run.entries.some(e => e.event === 'client_retry_summary'), 'no summary while the outage lasts');
  joined(run.sockets.at(-1)!);
  const summary = run.entries.filter(e => e.event === 'client_retry_summary');
  assert.equal(summary.length, 1); assert.equal(summary[0].attempts, 25); assert.equal(summary[0].outcome, 'recovered');
  assert.ok(summary[0].suppressed! > 0); assert.equal(summary[0].level, 'info');
  // A new outage starts counting again.
  run.sockets.at(-1)!.onclose!({ code: 1006, reason: '', wasClean: false });
  assert.equal(run.entries.filter(e => e.event === 'client_connection_lost').length, 6);
});

test('client outage with debug: every attempt is logged', t => {
  const run = outageRun(t, true);
  assert.equal(run.entries.filter(e => e.event === 'client_connection_lost').length, 25);
  joined(run.sockets.at(-1)!);
  assert.equal(run.entries.find(e => e.event === 'client_retry_summary')?.suppressed, 0);
});

test('client: a throwing logger never stops reconnecting', t => {
  const run = outageRun(t, false, () => { throw Error('logger failed'); });
  assert.equal(run.sockets.length, 26); assert.equal(run.status(), 'reconnecting');
  joined(run.sockets.at(-1)!); assert.equal(run.status(), 'connected');
});

// ---- card restore (R71-12 client_board_restore) -----------------------------------------------------------------
const hand = (revision: number, board: string[]) => ({ id: 'hand-0001-fake', number: 1, revision, board, street: board.length ? 'flop' : 'preflop' }) as unknown as HoldemView;

test('client_board_restore: an identical repeated restore is reported once; the restore itself always runs', () => {
  const reports: { event: string; revision?: number }[] = []; let changes = 0;
  const v = new CardPresentation(() => { changes++; }, () => 0, (event, d) => { reports.push({ event, revision: d.revision }); assert.ok(!JSON.stringify(d).match(/Ah|Kd/)); });
  const flop = hand(3, ['Ah', 'Kd', '2c']);
  for (let i = 0; i < 100; i++) v.restore(flop);
  assert.equal(reports.filter(r => r.event === 'client_board_restore').length, 1);
  assert.equal(v.state.boardCount, 3);
  // An animated update in between, then the same restore: the motion is cleared (state work still done) and reported.
  v.prepare(hand(4, ['Ah', 'Kd', '2c', '9s']), [{ sound: 'turnReveal', presentation: { kind: 'board' } } as any]);
  assert.ok(Object.keys(v.state.board).length > 0);
  const before = changes; v.restore(hand(4, ['Ah', 'Kd', '2c', '9s']));
  assert.equal(Object.keys(v.state.board).length, 0, 'restore still clears the motion'); assert.ok(changes > before);
  assert.equal(reports.filter(r => r.event === 'client_board_restore').length, 2);
  v.restore(hand(5, ['Ah', 'Kd', '2c', '9s'])); // new revision
  assert.equal(reports.filter(r => r.event === 'client_board_restore').length, 3);
});

test('client_board_restore: without an observer nothing is reported (disabled path)', () => {
  let calls = 0; const v = new CardPresentation(() => {}, () => 0);
  (v as unknown as { report: () => void }).report = () => { calls++; };
  for (let i = 0; i < 10; i++) v.restore(hand(1, ['Ah', 'Kd', '2c']));
  assert.equal(calls, 0);
});

// ---- audio trace and console levels --------------------------------------------------------------------------------
test('audio trace: per-cue lines only with debug; a playback error is always one warn', t => {
  const info = t.mock.method(console, 'info', () => {}), warn = t.mock.method(console, 'warn', () => {});
  const stringify = t.mock.method(JSON, 'stringify');
  const quiet = audioTraceLogger(false);
  for (const phase of ['play_requested', 'finished', 'cancelled']) quiet(phase, 'check');
  assert.equal(info.mock.callCount(), 0); assert.equal(stringify.mock.callCount(), 0, 'nothing serialized when off');
  quiet('error', 'check');
  assert.equal(warn.mock.callCount(), 1); assert.match(String(warn.mock.calls[0].arguments[0]), /"phase":"error"/);
  const loud = audioTraceLogger(true);
  loud('play_requested', 'check'); loud('error', 'check');
  assert.equal(info.mock.callCount(), 1); assert.equal(warn.mock.callCount(), 2);
});

test('client console method follows the entry level', () => {
  assert.equal(consoleFor('warn'), console.warn); assert.equal(consoleFor('error'), console.error);
  assert.equal(consoleFor('info'), console.info); assert.equal(consoleFor('debug'), console.info); assert.equal(consoleFor(undefined), console.info);
});
