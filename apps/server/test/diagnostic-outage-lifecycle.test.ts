// FT-BUG-031 (7-2-3 R723-C01..C04, R723-R2-01/02): connection outage lifecycle in client diagnostics (every terminal
// path ends the outage once, counters reset, stale sockets cannot end a newer outage nor touch its counters or causes),
// new failure causes are logged at once while repeats stay suppressed (fixed cause taxonomy: no cause can be crowded
// out), card restore report boundaries and the protocol invariant they rely on, and fake secret markers never reaching
// the new log lines. Fake tokens, accounts and cards only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RoomClient, outageCause, OUTAGE_CAUSE_WORDS, type ClientConnectionDiagnostic, type ConnectionTiming } from '../../mobile/src/services/RoomClient.ts';
import { CardPresentation } from '../../mobile/src/services/cardPresentation.ts';
import { HoldemHand } from '../src/holdem/hand.ts';
import type { HoldemView } from '@boardgame/shared';

type Entry = ClientConnectionDiagnostic & { level?: string };
type FakeSocket = { readyState: number; sent: any[]; onopen?: () => void; onmessage?: (e: any) => void; onclose?: (e: any) => void; onerror?: (e: any) => void };
const FAKE_JWT = 'eyJhbGciOiJGQUtFIn0.FAKE_JWT_PAYLOAD.FAKE_SIGNATURE', FAKE_EMAIL = 'fake.user@example.invalid';
const REAL_WEBSOCKET = globalThis.WebSocket;
const MARKERS = [FAKE_JWT, 'FAKE_JWT_PAYLOAD', FAKE_EMAIL, 'FAKE_SECRET_TOKEN', 'FAKE_ROOM', 'FAKE_NAME', 'FAKE_ACCOUNT'];

function run(t: import('node:test').TestContext, options: { debug?: boolean; timing?: ConnectionTiming; logger?: (e: Entry) => void; endpoint?: string } = {}) {
  try { t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'] }); } catch { /* already enabled by an earlier run in the same test */ }
  const sockets: FakeSocket[] = [], entries: Entry[] = []; let status = '', failConstruct = false;
  globalThis.WebSocket = class { static OPEN = 1; readyState = 1; sent: any[] = [];
    constructor() { if (failConstruct) throw Error('construct failed'); sockets.push(this as unknown as FakeSocket); }
    send(raw: string) { this.sent.push(JSON.parse(raw)); } close() { this.readyState = 3; } } as any;
  const client = new RoomClient(options.endpoint ?? 'ws://localhost/lobby', s => { status = s.status; }, options.timing ?? {}, undefined,
    options.logger ?? (e => entries.push(e)), options.debug ?? false);
  t.after(() => { client.dispose(); globalThis.WebSocket = REAL_WEBSOCKET; });
  const last = () => sockets.at(-1)!;
  const msg = (m: unknown, socket = last()) => socket.onmessage!({ data: JSON.stringify(m) });
  const join = (socket = last()) => msg({ type: 'joined', room: { code: 'FAKE_ROOM' }, playerId: 'FAKE_ACCOUNT', token: 'FAKE_SECRET_TOKEN' }, socket);
  /** One failed attempt: the current socket closes, then the 1 s retry opens the next one. */
  const lose = (code = 1006, before?: (s: FakeSocket) => void) => { const s = last(); before?.(s); s.onclose!({ code, reason: '', wasClean: false }); t.mock.timers.tick(1000); };
  const count = (event: string, where: (e: Entry) => boolean = () => true) => entries.filter(e => e.event === event && where(e)).length;
  const summaries = () => entries.filter(e => e.event === 'client_retry_summary');
  const outage = () => (client as unknown as { outage: { attempts: number; suppressed: number; causes: number; seen: Uint32Array } | null }).outage;
  client.enter({ type: 'create', nickname: 'FAKE_NAME', game: 'holdem' }); last().onopen!(); join();
  return { client, sockets, entries, last, msg, join, lose, count, summaries, outage, status: () => status, failConstructs: (v: boolean) => { failConstruct = v; } };
}

// ---- R723-C01: outage lifecycle --------------------------------------------------------------------------------------
const TERMINALS: { name: string; outcome: string; level: string; end: (r: ReturnType<typeof run>) => void }[] = [
  { name: 'cancel', outcome: 'cancelled', level: 'info', end: r => r.client.cancel() },
  { name: 'leave without a room (cancel)', outcome: 'cancelled', level: 'info', end: r => { (r.client as any).state = { ...(r.client as any).state, room: null }; r.client.leave(); } },
  { name: 'AUTH_REQUIRED', outcome: 'auth_required', level: 'warn', end: r => r.msg({ type: 'error', code: 'AUTH_REQUIRED', message: 'fake denial', recoverable: false }) },
  { name: 'SESSION_EXPIRED', outcome: 'session_expired', level: 'warn', end: r => r.msg({ type: 'error', code: 'SESSION_EXPIRED', message: 'fake denial', recoverable: false }) },
  { name: 'final rejection', outcome: 'rejected', level: 'warn', end: r => r.msg({ type: 'error', code: 'ROOM_FULL', message: 'fake denial', recoverable: false }) },
  { name: 'noRoom', outcome: 'no_room', level: 'info', end: r => r.msg({ type: 'noRoom' }) },
  { name: 'close 4003', outcome: 'account_replaced', level: 'warn', end: r => r.last().onclose!({ code: 4003, reason: '', wasClean: true }) },
  { name: 'close 4001', outcome: 'session_replaced', level: 'warn', end: r => r.last().onclose!({ code: 4001, reason: '', wasClean: true }) },
  { name: 'dispose (account change / unmount)', outcome: 'disposed', level: 'info', end: r => r.client.dispose() },
];
for (const terminal of TERMINALS) test(`C01 terminal ${terminal.name}: one summary, right outcome and duration, no later retries`, t => {
  const r = run(t);
  for (let i = 0; i < 5; i++) r.lose();
  assert.equal(r.sockets.length, 6, 'five retries made');
  terminal.end(r);
  const s = r.summaries();
  assert.equal(s.length, 1, 'exactly one summary');
  assert.equal(s[0].outcome, terminal.outcome); assert.equal(s[0].level, terminal.level);
  assert.equal(s[0].attempts, 5); assert.equal(s[0].durationMs, 5000, 'first loss to the terminal event');
  assert.equal(r.outage(), null, 'outage state cleared at once');
  t.mock.timers.tick(60_000); r.client.cancel(); r.client.dispose(); r.client.dispose();
  assert.equal(r.summaries().length, 1, 'later endings and idle time add nothing');
  assert.equal(r.sockets.length, 6, 'no retry after a terminal path (unchanged policy)');
});

test('C01 retry window exhausted: gave_up once (warn); a later explicit retry is a new outage from attempt 1', t => {
  const r = run(t, { timing: { retryWindowMs: 2500 } });
  for (let i = 0; i < 4; i++) r.lose();
  let s = r.summaries();
  assert.equal(s.length, 1); assert.equal(s[0].outcome, 'gave_up'); assert.equal(s[0].level, 'warn'); assert.equal(s[0].attempts, 4); assert.equal(s[0].durationMs, 3000);
  assert.equal(r.status(), 'disconnected'); const sockets = r.sockets.length;
  t.mock.timers.tick(30_000); assert.equal(r.sockets.length, sockets, 'no retry after giving up');
  r.client.refresh(); assert.equal(r.sockets.length, sockets + 1);
  const lost = r.count('client_connection_lost'); r.lose();
  assert.equal(r.count('client_connection_lost'), lost + 1, 'first loss of the new outage is logged');
  assert.equal(r.outage()?.attempts, 1);
  r.join(); s = r.summaries(); assert.equal(s.length, 2); assert.equal(s[1].attempts, 1); assert.equal(s[1].durationMs, 1000); assert.equal(s[1].outcome, 'recovered');
});

test('C01 no saved session: the first failure gives up at once with one summary', t => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'] });
  const sockets: FakeSocket[] = [], entries: Entry[] = []; const original = globalThis.WebSocket;
  globalThis.WebSocket = class { static OPEN = 1; readyState = 1; sent: any[] = []; constructor() { sockets.push(this as unknown as FakeSocket); } send() {} close() { this.readyState = 3; } } as any;
  const client = new RoomClient('ws://localhost/lobby', () => {}, {}, undefined, e => entries.push(e), false);
  t.after(() => { client.dispose(); globalThis.WebSocket = original; });
  client.enter({ type: 'create', nickname: 'FAKE_NAME', game: 'holdem' }); sockets[0].onclose!({ code: 1006, reason: '', wasClean: false });
  const s = entries.filter(e => e.event === 'client_retry_summary');
  assert.equal(s.length, 1); assert.equal(s[0].outcome, 'gave_up'); assert.equal(s[0].attempts, 1); assert.equal(s[0].durationMs, 0);
  client.dispose(); assert.equal(entries.filter(e => e.event === 'client_retry_summary').length, 1);
});

test('C01 initial connection exception during an outage ends it (connect_failed)', t => {
  const r = run(t);
  for (let i = 0; i < 4; i++) r.lose();
  r.failConstructs(true); r.lose(); // the 5th retry cannot even create its socket
  const s = r.summaries(); assert.equal(s.length, 1); assert.equal(s[0].outcome, 'connect_failed'); assert.equal(s[0].attempts, 5); assert.equal(s[0].level, 'warn');
  assert.equal(r.status(), 'error'); assert.equal(r.outage(), null);
});

test('C01 cancel → refresh: the next outage starts at attempt 1 (first loss visible) with its own duration', t => {
  const r = run(t);
  for (let i = 0; i < 5; i++) r.lose();
  r.client.cancel(); t.mock.timers.tick(120_000); // idle after cancel is not outage time
  r.client.refresh();
  const lost = r.count('client_connection_lost'); r.lose();
  assert.equal(r.count('client_connection_lost'), lost + 1);
  assert.equal(r.outage()?.attempts, 1);
  r.lose(); r.join();
  const s = r.summaries(); assert.equal(s.length, 2);
  assert.equal(s[0].durationMs, 5000); assert.equal(s[1].attempts, 2); assert.equal(s[1].durationMs, 2000); assert.equal(s[1].outcome, 'recovered');
});

test('C01 recovered then a new outage: counters restart; dispose ends it once', t => {
  const r = run(t);
  for (let i = 0; i < 12; i++) r.lose();
  r.join(); r.lose(); r.lose(); r.client.dispose(); r.client.dispose();
  const s = r.summaries(); assert.equal(s.length, 2);
  assert.deepEqual(s.map(x => [x.attempts, x.outcome, x.durationMs]), [[12, 'recovered', 12000], [2, 'disposed', 2000]]);
});

test('C01 race: a stale socket (before cancel / before refresh) cannot start, count or end an outage', t => {
  const r = run(t);
  for (let i = 0; i < 5; i++) r.lose();
  const stale = r.last(); r.client.cancel();
  stale.onerror!({ message: 'late error' }); stale.onclose!({ code: 1006, reason: '', wasClean: false }); t.mock.timers.tick(5000);
  assert.equal(r.outage(), null, 'late events of the cancelled socket start nothing'); assert.equal(r.status(), 'error');
  r.client.refresh(); const fresh = r.last(); r.lose(); // new outage, attempt 1
  stale.onclose!({ code: 4001, reason: '', wasClean: true }); // late replacement close of the old socket
  assert.equal(r.summaries().length, 1, 'the new outage is not ended by the old socket'); assert.equal(r.outage()?.attempts, 1);
  assert.notEqual(r.last(), fresh, 'retry continued'); assert.equal(r.status(), 'reconnecting');
  r.join(); const s = r.summaries(); assert.equal(s.length, 2); assert.equal(s[1].attempts, 1); assert.equal(s[1].outcome, 'recovered');
});

test('C01 a throwing summary write still clears the outage', t => {
  const entries: Entry[] = [];
  const r = run(t, { logger: e => { if (e.event === 'client_retry_summary') throw Error('sink failed'); entries.push(e); } });
  for (let i = 0; i < 5; i++) r.lose();
  r.client.cancel(); assert.equal(r.outage(), null);
  r.client.refresh(); const lost = entries.filter(e => e.event === 'client_connection_lost').length; r.lose();
  assert.equal(entries.filter(e => e.event === 'client_connection_lost').length, lost + 1); assert.equal(r.outage()?.attempts, 1);
});

test('C01 retries and sockets are identical with and without debug (logging changes no network behaviour)', t => {
  const plays = [false, true].map(debug => {
    const r = run(t, { debug });
    for (let i = 0; i < 23; i++) r.lose(i % 3 ? 1006 : 1011);
    r.join(); r.lose(); r.client.cancel(); r.client.refresh(); r.lose();
    const n = r.sockets.length; r.client.dispose(); return n;
  });
  assert.equal(plays[0], plays[1]);
});

// ---- R723-C02: new causes and severities ---------------------------------------------------------------------------
test('C02 a new TLS failure after repeated closes is logged at once (warn); its repeats are suppressed until attempt 10', t => {
  const r = run(t);
  for (let i = 0; i < 5; i++) r.lose();
  const tls = (s: FakeSocket) => s.onerror!({ message: 'certificate expired' });
  r.lose(1006, tls); // error while attempts = 5
  const logged = r.entries.filter(e => e.event === 'client_socket_error' && e.failureCategory === 'tls');
  assert.equal(logged.length, 1); assert.equal(logged[0].level, 'warn');
  for (let i = 0; i < 3; i++) r.lose(1006, tls); // attempts 6, 7, 8
  assert.equal(r.count('client_socket_error', e => e.failureCategory === 'tls'), 1, 'same cause repeated: suppressed');
  r.lose(1006, tls); r.lose(1006, tls); // the 10th attempt is logged in full again
  assert.equal(r.count('client_socket_error', e => e.failureCategory === 'tls'), 2);
});

test('C02 a join timeout during suppression is logged once (timeout and its connection loss), repeats suppressed', t => {
  const r = run(t);
  for (let i = 0; i < 5; i++) r.lose();
  t.mock.timers.tick(8000); // the retry socket never answers
  assert.equal(r.count('client_timeout', e => e.reason === 'join_timeout'), 1);
  assert.equal(r.count('client_connection_lost', e => e.reason === 'join_timeout'), 1);
  t.mock.timers.tick(1000); t.mock.timers.tick(8000); // the next one times out the same way
  assert.equal(r.count('client_timeout'), 1); assert.equal(r.count('client_connection_lost', e => e.reason === 'join_timeout'), 1);
  assert.equal(r.outage()?.attempts, 7, 'both timeouts were real retries');
});

test('C02 a new close code (different cause) is logged at once; severity is part of the cause', t => {
  const r = run(t);
  for (let i = 0; i < 5; i++) r.lose();
  r.lose(1011);
  assert.equal(r.count('client_close', e => e.code === 1011), 1);
  // Same event, different level = new cause (fed through the private hook, as no public path changes a fixed level today).
  const before = r.entries.length;
  (r.client as any).diagnostic('client_close', { code: 1006, reason: 'empty', failureCategory: 'unknown' }, 'error');
  assert.equal(r.entries.length, before + 1); assert.equal(r.entries.at(-1)!.level, 'error');
  (r.client as any).diagnostic('client_close', { code: 1006, reason: 'empty', failureCategory: 'unknown' }, 'error');
  assert.equal(r.entries.length, before + 1, 'its repeat is suppressed');
});

test('C02 alternating causes do not count as new each time; output stays at the attempt rule', t => {
  const lines = (codes: (i: number) => number) => {
    const r = run(t); for (let i = 0; i < 40; i++) r.lose(codes(i));
    const n = r.count('client_close') + r.count('client_connection_lost'); r.client.dispose(); return n;
  };
  const uniform = lines(() => 1006), alternating = lines(i => (i % 2 ? 1011 : 1006));
  assert.ok(alternating <= uniform + 1, `alternating ${alternating} vs uniform ${uniform}`);
});

test('C02 many unnormalized close codes share one "other" slot: state stays fixed, output stays at the attempt rule', t => {
  const r = run(t);
  for (let i = 0; i < 60; i++) { r.lose(4100 + i); assert.equal(r.outage()!.seen.length, OUTAGE_CAUSE_WORDS); }
  const closes = r.count('client_close');
  assert.ok(closes <= 3 + 6 + 1, `closes ${closes}`); // attempts 1-3, every 10th (6) and the first "other" code once
  r.join(); const s = r.summaries()[0];
  assert.ok(s.causes! < 12, `causes ${s.causes}`); assert.ok(s.suppressed! > 0); assert.equal('untracked' in s, false);
  r.lose(); assert.ok(r.outage()!.causes > 0 && r.outage()!.causes < 8, 'a new outage starts with an empty cause set');
});

test('C02 cause state resets per outage: a cause seen before is new again in the next outage', t => {
  const r = run(t);
  for (let i = 0; i < 5; i++) r.lose();
  r.lose(1011); r.join();
  for (let i = 0; i < 5; i++) r.lose();
  r.lose(1011);
  assert.equal(r.count('client_close', e => e.code === 1011), 2);
});

test('C02 debug restores every line (nothing suppressed)', t => {
  const r = run(t, { debug: true });
  for (let i = 0; i < 30; i++) r.lose(i % 2 ? 1011 : 1006, s => s.onerror!({ message: 'certificate expired' }));
  assert.equal(r.count('client_connection_lost'), 30); assert.equal(r.count('client_socket_error'), 30);
  r.join(); assert.equal(r.summaries()[0].suppressed, 0);
});

// ---- R723-R2-01: the cause taxonomy cannot fill up ------------------------------------------------------------------
/** Every native failure category, the lobby's server close reasons and a retryable AUTH_UNAVAILABLE in one outage (mock native events). */
function saturate(t: import('node:test').TestContext, r: ReturnType<typeof run>) {
  const tick = () => t.mock.timers.tick(1000);
  for (let i = 0; i < 5; i++) r.lose(); // lifecycle lines of a plain retry
  for (const message of ['network timeout', 'getaddrinfo failed', 'ECONNREFUSED', 'ECONNRESET', 'socket closed', 'network unavailable']) {
    r.last().onerror!({ message }); r.last().onclose!({ code: 1006, reason: '', wasClean: false }); tick();
  }
  for (const [code, reason] of [[1013, 'Server busy'], [1013, 'Too many connections'], [1011, 'Request failed'], [1008, 'Too many pending requests'], [1008, 'Rate limit'], [1008, 'Join timeout'], [1013, 'Authentication unavailable']] as const) {
    r.last().onopen!(); r.last().onclose!({ code, reason, wasClean: true }); tick();
  }
  r.last().onopen!(); r.msg({ type: 'error', code: 'AUTH_UNAVAILABLE', message: 'fake unavailable', recoverable: false }); tick();
}

test('R2-01 after more distinct causes than the old 16-slot table, the first TLS warning is still logged at once', t => {
  const r = run(t); saturate(t, r);
  assert.ok(r.outage()!.causes > 16, `causes ${r.outage()!.causes}`); assert.ok(r.outage()!.attempts >= 14);
  r.last().onerror!({ message: `TLS certificate expired ${FAKE_JWT} ${FAKE_EMAIL}` });
  const tls = r.entries.filter(e => e.event === 'client_socket_error' && e.failureCategory === 'tls');
  assert.equal(tls.length, 1); assert.equal(tls[0].level, 'warn'); assert.equal(tls[0].stale, false);
  r.last().onerror!({ message: 'TLS certificate expired' }); assert.equal(r.count('client_socket_error', e => e.failureCategory === 'tls'), 1, 'its repeat is suppressed');
  r.client.cancel(); const s = r.summaries(); assert.equal(s.length, 1); assert.equal(s[0].outcome, 'cancelled');
  assert.ok(!JSON.stringify(r.entries).includes('FAKE_JWT_PAYLOAD') && !JSON.stringify(r.entries).includes(FAKE_EMAIL));
});

test('R2-01 after the same saturation, the first join timeout (warn) and its connection loss are logged', t => {
  const r = run(t); saturate(t, r);
  assert.equal(r.count('client_timeout'), 0);
  t.mock.timers.tick(8000); // the retry socket never answers
  assert.equal(r.count('client_timeout', e => e.reason === 'join_timeout' && e.level === 'warn'), 1);
  assert.equal(r.count('client_connection_lost', e => e.reason === 'join_timeout'), 1);
});

test('R2-01 every known cause has its own slot and every input maps inside the fixed bitset', () => {
  const levels = ['debug', 'info', 'warn', 'error'], bits = new Set<number>(), total = OUTAGE_CAUSE_WORDS * 32;
  const add = (event: string, detail: Partial<ClientConnectionDiagnostic>) => { for (const level of levels) {
    const bit = outageCause(event, detail, level); assert.ok(bit >= 0 && bit < total); assert.ok(!bits.has(bit), `${event} ${JSON.stringify(detail)} ${level}`); bits.add(bit); } };
  for (const event of ['client_connect', 'client_open', 'client_server_connection', 'client_cleanup', 'client_retry_scheduled']) add(event, {});
  const failures = ['timeout', 'dns', 'tls', 'refused', 'reset', 'closed', 'unknown'];
  for (const failureCategory of failures) add('client_socket_error', { failureCategory });
  const reasons = ['remote_close', 'join_timeout', 'server_retryable_error', 'auth_or_send_failed', 'send_failed', 'socket_not_open', 'leave_timeout', 'settings_timeout', 'ping_send_timeout', 'pong_timeout'];
  for (const reason of reasons) { add('client_timeout', { reason }); add('client_connection_lost', { reason }); }
  // FT-BUG-033: 4004 and 'Authentication required' are known causes with their own slots.
  for (const code of [1000, 1001, 1005, 1008, 1011, 1013, 4001, 4003, 4004]) for (const reason of ['empty', 'redacted', 'Server busy', 'Too many connections', 'Join timeout', 'Too many pending requests', 'Request failed', 'Rate limit', 'Authentication unavailable', 'Account session expired', 'Left room', 'Account replaced', 'Session replaced', 'Authentication required']) add('client_close', { code, reason });
  for (const failureCategory of failures) add('client_close', { code: 1006, reason: 'empty', failureCategory });
  // Unnormalized inputs fall into fixed "other" slots (never a new slot per value).
  const other = new Set<number>();
  for (let i = 0; i < 500; i++) { const code = 1 + Math.floor(Math.random() * 65535);
    if (![1000, 1001, 1005, 1006, 1008, 1011, 1013, 4001, 4003, 4004].includes(code)) other.add(outageCause('client_close', { code, reason: 'empty' }, 'info')); }
  other.add(outageCause('client_socket_error', { failureCategory: 'x'.repeat(200) }, 'warn')); other.add(outageCause('client_timeout', { reason: FAKE_JWT }, 'warn'));
  assert.equal(other.size, 3); for (const bit of other) assert.ok(bit >= 0 && bit < total);
  assert.ok(OUTAGE_CAUSE_WORDS <= 40, `fixed size ${OUTAGE_CAUSE_WORDS} words`);
  // FT-BUG-033: 296 causes x 4 levels = 1184 bits = 37 words (was 263 causes, 1052 bits, 33 words).
  assert.equal(OUTAGE_CAUSE_WORDS, 37);
});

test('R2-01 long outage with alternating and many causes: output follows the attempt rule plus one line per new cause', t => {
  const r = run(t, { timing: { retryWindowMs: 10 * 60_000 } });
  const failures = ['network timeout', 'getaddrinfo failed', 'certificate', 'ECONNREFUSED', 'ECONNRESET', 'socket closed', 'other'];
  for (let i = 0; i < 300; i++) r.lose([1006, 1011, 1013, 4100 + i][i % 4], s => s.onerror!({ message: failures[i % failures.length] }));
  const s0 = r.outage()!; assert.equal(s0.attempts, 300); assert.equal(s0.seen.length, OUTAGE_CAUSE_WORDS);
  const lines = r.entries.filter(e => e.event !== 'client_retry_summary').length;
  // per routine attempt about 6 lines (error, close, lost, cleanup, scheduled, connect); routine attempts: 3 + 30
  assert.ok(lines <= 33 * 7 + s0.causes, `lines ${lines}, causes ${s0.causes}`);
  r.client.cancel(); assert.equal(r.summaries().length, 1); assert.ok(r.summaries()[0].suppressed! > 1000);
});

// ---- R723-R2-02: stale sockets do not touch the current outage -----------------------------------------------------
test('R2-02 stale error and close after cancel → refresh do not consume the live socket\'s first error and close', t => {
  const r = run(t);
  r.lose(); const old = r.last(); r.client.cancel(); r.client.refresh(); r.last().onopen!();
  for (let i = 0; i < 5; i++) r.lose(); // new outage, attempts 5
  const snap = () => { const o = r.outage()!; return [o.attempts, o.suppressed, o.causes, Array.from(o.seen).join()]; };
  const before = snap();
  old.onerror!({}); old.onclose!({ code: 1011, reason: 'Request failed', wasClean: true });
  assert.deepEqual(snap(), before, 'stale events change no attempts, suppressed or causes');
  assert.equal(r.summaries().length, 1, 'and do not end the outage');
  r.last().onerror!({});
  assert.equal(r.count('client_socket_error', e => e.failureCategory === 'unknown' && e.stale === false), 1, 'live first error logged');
  r.last().onclose!({ code: 1011, reason: 'Request failed', wasClean: true });
  assert.equal(r.count('client_close', e => e.code === 1011 && e.stale === false), 1, 'live first close logged');
  assert.equal(r.count('client_socket_error', e => e.stale === true) + r.count('client_close', e => e.code === 1011 && e.stale === true), 0, 'stale lines past attempt 3 are not logged by default');
  t.mock.timers.tick(1000); r.join(); const s = r.summaries()[1];
  assert.equal(s.outcome, 'recovered'); assert.equal(s.attempts, 6); assert.equal(s.durationMs, 6000);
});

test('R2-02 debug still logs stale lines (separately marked) and suppresses nothing', t => {
  const r = run(t, { debug: true });
  r.lose(); const old = r.last(); r.client.cancel(); r.client.refresh(); r.last().onopen!();
  for (let i = 0; i < 5; i++) r.lose();
  old.onerror!({}); r.last().onerror!({});
  assert.equal(r.count('client_socket_error', e => e.stale === true), 1); assert.equal(r.count('client_socket_error', e => e.stale === false), 1);
  r.join(); assert.equal(r.summaries().at(-1)!.suppressed, 0);
});

// ---- R723-C03: card restore report boundaries -----------------------------------------------------------------------
const view = (id: string, revision: number, board: string[]) => ({ id, number: 1, revision, board, street: 'flop' }) as unknown as HoldemView;
test('C03 restore reports: repeat once; revision, new hand, room change (null) and reconnect (prepare) report again', () => {
  const reports: (number | undefined)[] = [];
  const v = new CardPresentation(() => {}, () => 0, (event, d) => { if (event === 'client_board_restore') reports.push(d.revision); assert.ok(!JSON.stringify(d).match(/Ah|Kd|2c|9s/)); });
  for (let i = 0; i < 50; i++) v.restore(view('h1', 3, ['Ah', 'Kd', '2c']));
  assert.equal(reports.length, 1);
  v.restore(view('h1', 4, ['Ah', 'Kd', '2c'])); assert.equal(reports.length, 2, 'revision');
  v.restore(view('h2', 4, ['Ah', 'Kd', '2c'])); assert.equal(reports.length, 3, 'new hand');
  v.restore(null); v.restore(view('h2', 4, ['Ah', 'Kd', '2c'])); assert.equal(reports.length, 5, 'room change through no hand');
  v.prepare(view('h2', 4, ['Ah', 'Kd', '2c']), []); v.restore(view('h2', 4, ['Ah', 'Kd', '2c'])); assert.equal(reports.length, 6, 'reconnect: a new restore episode');
  // An account change keeps the same useGameAudio hook and presentation; useRoom's roomStateForAccount masks the old
  // account's room as null, and that null boundary resets the restore state, so the next account's restore reports again.
  v.restore(null); v.restore(view('h2', 4, ['Ah', 'Kd', '2c'])); assert.equal(reports.length, 8, 'account change through the null mask (the null itself is reported, as above)');
});

test('C03 protocol invariant: within a hand the board only grows and every board change has a new revision (dedupe key is sound)', () => {
  let seed = 7; const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const ids = new Set<string>();
  for (let n = 0; n < 300; n++) {
    const stacks = Array.from({ length: 2 + (n % 5) }, (_, i) => ({ id: `p${i}`, nickname: `P${i}`, stack: 200 + Math.floor(rand() * 2000) }));
    let hand = new HoldemHand(stacks, { dealerIndex: n % stacks.length, smallBlind: 10, bigBlind: 20, runoutMs: 0, riverSqueezeMs: 0 });
    assert.ok(!ids.has(hand.id), 'hand ids are unique'); ids.add(hand.id);
    const seen = new Map<number, string>(); let lastBoard: string[] = [], lastRevision = -1;
    const observe = () => {
      const v = hand.viewFor(''), board = v.board.map(String), key = board.join(',');
      assert.ok(v.revision >= lastRevision, 'revision never goes back');
      assert.deepEqual(board.slice(0, lastBoard.length), lastBoard, 'board is append-only');
      if (board.length !== lastBoard.length) assert.ok(v.revision > lastRevision, 'board change comes with a new revision');
      const before = seen.get(v.revision); if (before !== undefined) assert.equal(key, before, 'one board per revision'); else seen.set(v.revision, key);
      lastBoard = board; lastRevision = v.revision;
    };
    observe();
    for (let step = 0; step < 200 && !hand.complete; step++) {
      const actor = hand.actorId;
      if (!actor) hand.timeout(); // run-out / squeeze advance
      else {
        const legal = hand.legalFor(actor)!, x = rand();
        if (x < 0.1) hand.act(actor, 'fold');
        else if (x < 0.25 && legal.canAllIn) hand.act(actor, 'allIn'); // all-in → run-out and squeeze paths
        else if (x < 0.35 && legal.canRaise && legal.minRaiseTo <= legal.maxRaiseTo) hand.act(actor, 'raise', legal.minRaiseTo);
        else hand.act(actor, legal.canCheck ? 'check' : 'call');
      }
      observe();
      if (step % 7 === 0) { hand = HoldemHand.restore(hand.checkpoint()); observe(); } // checkpoint restore keeps the same board per revision
    }
    assert.ok(hand.complete, 'hand finished');
  }
});

// ---- R723-C04: no secret markers in the new log lines ---------------------------------------------------------------
test('C04 fake JWT/email/token markers in close reasons, socket errors and rejections never reach outage logs', t => {
  const r = run(t);
  for (let i = 0; i < 5; i++) r.lose(1006, s => s.onerror!({ message: `certificate expired ${FAKE_JWT} ${FAKE_EMAIL}` }));
  r.last().onerror!({ message: `ECONNRESET Bearer ${FAKE_JWT}` });
  r.last().onclose!({ code: 1011, reason: `${FAKE_JWT} ${FAKE_EMAIL}`, wasClean: false }); t.mock.timers.tick(1000);
  r.msg({ type: 'error', code: 'SESSION_EXPIRED', message: `expired ${FAKE_JWT} ${FAKE_EMAIL}`, recoverable: false });
  const text = JSON.stringify(r.entries);
  for (const marker of MARKERS) assert.ok(!text.includes(marker), marker);
  assert.equal(r.summaries().length, 1); assert.equal(r.summaries()[0].outcome, 'session_expired');
  assert.ok(r.entries.some(e => e.event === 'client_close' && e.reason === 'redacted'));
  // The summary holds counters and a fixed outcome only (its `message` is the event name, as for every record).
  const summary = r.summaries()[0] as unknown as Record<string, unknown>;
  assert.deepEqual(Object.keys(summary).filter(k => !['event', 'clientId', 'generation', 'serverId', 'connectionId', 'attempts', 'suppressed', 'durationMs', 'outcome', 'causes', 'message', 'level', 'timestamp'].includes(k)), []);
  assert.equal(summary.message, 'client_retry_summary');
});
