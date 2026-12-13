// LOCAL MEASUREMENT ONLY (7-2-1 FT-BUG-029; reused by the 7-2-6 overall comparison). Client render/timer cost of
// the real App.tsx in headless Chrome against a local in-memory server. Nothing leaves 127.0.0.1.
//
//   node scripts/measure-client-render.cjs --label before [--reps 2] [--seconds 30] [--only home,game6-static]
//        [--throttle 4] [--no-throttle] [--dev] [--profiling]
//   node scripts/measure-client-render.cjs --label before --lifecycle   (timer cleanup over repeated navigation; background/foreground)
//   node scripts/measure-client-render.cjs --compare .qa-web/perf-7-2/before-*.json .qa-web/perf-7-2/after-*.json
//   node scripts/measure-client-render.cjs --audio --label before [--reps 2] [--seconds 20] [--only ...]   (7-2-2 audio cost)
//   node scripts/measure-client-render.cjs --audio --lifecycle --label before    (audio elements/timers over repeated use)
//   node scripts/measure-client-render.cjs --audio-compare <before.json> <after.json>
//   node scripts/measure-client-render.cjs --audio --audio-fail joined:17 --only game6-active --reps 1   (R722-01 fault injection)
//   node scripts/measure-client-render.cjs --audio --audio-delay-ms 800 --only game6-static --reps 1      (slow asset responses)
//
// Isolation (as scripts/test-seat-e2e.cjs): 127.0.0.1 server with the production lobby (autoSeat for the bots),
// per-run test tokens, `authClient` replaced by a local stand-in (no Supabase traffic) and `serverUrl` by the local
// server, both only inside this script's esbuild bundle. Other players are WebSocket bots (no extra browsers).
//
// Build: production React (NODE_ENV=production, __DEV__=false, not minified) unless --dev. It is an esbuild bundle
// of the same sources, not the Expo export artifact. --profiling aliases react-dom/client to the React profiling
// build so commit durations are reported; it adds overhead, so its CPU figures are not compared with normal runs.
//
// Measured page = player A (viewport 390x844). Per sample: component render counts (a counter injected at the start
// of the named function components), React commits (a minimal DevTools hook, also in production), Chrome
// Performance metrics (TaskDuration = main-thread busy time, ScriptDuration, JSHeapUsedSize after a forced GC),
// timers (active intervals with their delays, pending timeouts / animation frames, interval ticks by delay) and
// action latency (pointerup on a button → the expected DOM change, observed per animation frame).
// Instrumentation cost: one property increment per counted render and a wrapper per timer callback, identical
// before and after a change. Results go to .qa-web/perf-7-2/<label>-<time>.json (local, not committed).
//
// --audio (7-2-2 FT-BUG-030): the WAV assets are served as real files (/audio/<name>.wav, ETag + 304 revalidation
// like the static hosting) instead of data: URLs. The page also records every HTMLAudioElement the app creates
// (live = still has a src; expo-audio's release() removes it), its first 'loadeddata' (ready) time, every play()
// call with the element's 'playing' event after it, and the delay from the last WebSocket message to play()
// (event received -> play requested); the server counts audio requests and bytes. Chrome runs with
// --autoplay-policy=no-user-gesture-required so play() is observable without a click. 'playing' is the element's
// event, not the moment sound reaches the speaker (output latency is not observable here). Extra scenarios:
// *-muted (saved setting: master muted) and midjoin6 (joins a hand already in progress). Without --audio nothing
// changes. Results go to .qa-web/perf-7-2-2/<label>-<time>.json (local, not committed).
//
// R722 (local fault injection, --audio only; nothing changes without these options):
//   --audio-fail joined:N        the next N HTMLAudioElement creations after the 'joined' message throw
//   --audio-fail joined-ms:MS    every creation throws for MS ms after 'joined' (transient failure), then succeeds
//   --audio-fail file:NAME       every creation of NAME (e.g. deal-user.wav) throws, permanently
//   --audio-fail all             every creation after 'joined' throws, permanently
//   --audio-fail all-until:MS    every creation after 'joined' throws until MS ms after it, then succeeds
//   --audio-delay-ms MS          each WAV response is sent MS ms late (slow network / cold cache)
// With --audio-fail or --audio-delay-ms the page root is unmounted after the sample and the leftover timers and live
// audio elements are recorded (result.unmount). Creation attempts and injected failures are in result.audio.
//
// --logs (7-2-3 FT-BUG-031 diagnostic log volume; nothing changes without it):
//   node scripts/measure-client-render.cjs --logs --label before --src .qa-web/logs-723/head [--reps 2] [--seconds 30] [--only ...]
//   node scripts/measure-client-render.cjs --logs --label after [--log-storage friends-table.diagnostics.game-timing=1] ...
//   node scripts/measure-client-render.cjs --logs-compare <before.json> <after.json>
// Every console.log/info/warn/error/debug call of the page is counted (method, characters, event name); the wrapper
// only pushes the call's string arguments to an array (event names are extracted after the sample, outside the timed
// window). Playwright keeps the CDP Runtime domain enabled, so each console call is also serialized to the harness:
// console cost here is higher than in a browser without DevTools attached. Extra scenes: reconnect6 (A's socket is
// closed every 10 s, the client resumes), disconnected6 (game shown, server unreachable: new sockets fail, the
// client keeps retrying; the 250 ms clock restores the table). --log-storage KEY=VALUE sets localStorage before load
// (opt-in diagnostics of the version under test). Accepted actions / completed hands are counted by the host bot
// (distinct audioAction revisions, hands reaching 'complete'). --src DIR bundles the app (and runs the server) from a
// source copy (e.g. `git archive HEAD apps packages` inside this repository) for a before/after comparison.
// Results go to .qa-web/logs-723/client-<label>-<time>.json (local, not committed).
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { parseArgs } = require('node:util');
if (process.env.NODE_ENV === 'production' || process.env.RAILWAY_ENVIRONMENT || process.env.CF_PAGES) throw new Error('Local measurement refuses to run in a deployed environment');
const HOST = '127.0.0.1';
const root = path.resolve(__dirname, '..');
const load = (env, fallback) => require(process.env[env] ?? path.join(root, '.qa-web/node_modules', fallback));
const WebSocket = require(path.join(root, 'apps/server/node_modules/ws'));
const sleep = ms => new Promise(r => setTimeout(r, ms));

const { values: args } = parseArgs({ options: {
  label: { type: 'string', default: 'run' }, reps: { type: 'string', default: '2' }, seconds: { type: 'string', default: '30' },
  only: { type: 'string' }, throttle: { type: 'string', default: '4' }, 'no-throttle': { type: 'boolean', default: false },
  dev: { type: 'boolean', default: false }, profiling: { type: 'boolean', default: false }, compare: { type: 'boolean', default: false }, lifecycle: { type: 'boolean', default: false },
  audio: { type: 'boolean', default: false }, 'audio-compare': { type: 'boolean', default: false },
  'audio-fail': { type: 'string' }, 'audio-delay-ms': { type: 'string' },
  'outage-lifecycle': { type: 'boolean', default: false },
  logs: { type: 'boolean', default: false }, 'logs-compare': { type: 'boolean', default: false }, src: { type: 'string' }, 'log-storage': { type: 'string', multiple: true, default: [] },
}, allowPositionals: true });
const SRC = args.src ? path.resolve(root, args.src) : root;
const out = path.join(root, args.logs || args['logs-compare'] ? '.qa-web/logs-723' : args.audio || args['audio-compare'] ? '.qa-web/perf-7-2-2' : '.qa-web/perf-7-2');
const AUDIO_DIR = path.join(root, 'apps/mobile/assets/audio');

/** Function components whose renders are counted (missing names are reported, not fatal). */
const COUNTED = ['App', 'Screens', 'AccountScreen', 'HomeScreen', 'FriendsScreen', 'FriendStatsScreen', 'LobbyScreen', 'RoomSettingsEditor',
  'GameScreen', 'PokerTable', 'PhysicalTable', 'Seat', 'Hero', 'Community', 'TurnActions', 'ActionBar'];

async function bundle() {
  const { build } = load('ESBUILD_PATH', 'esbuild');
  const fixtures = {
    // Local stand-in for the Supabase client: one account per page identity, a fixed profile and friend list.
    authClient: `const id = window.__friendsTableE2E;
export const authConfigured = true;
const session = id ? { user: { id: id.accountId }, access_token: id.token } : null;
const profile = id ? { id: id.accountId, display_name: id.name, friend_code: 'PERFAB234567', nickname_setup_complete: !id.setup } : null;
const ok = data => Promise.resolve({ data, error: null });
const query = () => { const q = { select: () => q, eq: () => q, update: v => { if (profile) Object.assign(profile, v); return q; }, single: () => ok(profile) }; return q; };
export const authClient = {
  auth: { getSession: () => ok({ session }), signInAnonymously: () => ok({ session }), startAutoRefresh() {}, stopAutoRefresh() {},
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
  rpc: name => ok(name === 'current_account_session' ? id?.accountId ?? null : name === 'list_friends' ? id?.friends ?? [] : null),
  from: () => query(),
};
export const accountStorage = { getItem: async k => localStorage.getItem(k), setItem: async (k, v) => localStorage.setItem(k, v), removeItem: async k => localStorage.removeItem(k), prepare: async () => {} };
export const prepareAccountStorage = async () => {};`,
    serverUrl: `export const getServerUrl = () => 'ws://' + location.host + '/lobby';`,
  };
  const mode = args.dev ? 'development' : 'production';
  const result = await build({ entryPoints: [path.join(SRC, 'apps/mobile/test/browser/perf-app-fixture.jsx')], bundle: true, write: false,
    plugins: [{ name: 'local-perf-fixtures', setup(b) {
      b.onResolve({ filter: /\/(authClient|serverUrl)$/ }, a => ({ path: a.path.split('/').pop(), namespace: 'perf-fixture' }));
      b.onLoad({ filter: /.*/, namespace: 'perf-fixture' }, ({ path: p }) => ({ contents: fixtures[p], loader: 'js' }));
      b.onLoad({ filter: /\.wav$/ }, a => ({ contents: `module.exports=${JSON.stringify(args.audio ? '/audio/' + path.basename(a.path) : 'data:audio/wav;base64,' + fs.readFileSync(a.path).toString('base64'))};`, loader: 'js' }));
      b.onLoad({ filter: /expo-modules-core[\\/]build[\\/]ts-declarations[\\/]global\.js$/ }, () => ({ contents: '', loader: 'js' }));
    } }],
    platform: 'browser', format: 'iife', jsx: 'automatic', banner: { js: `var process={env:{NODE_ENV:"${mode}"}};` },
    define: { __DEV__: String(args.dev), 'process.env.NODE_ENV': `"${mode}"`, global: 'globalThis' },
    resolveExtensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json'],
    alias: { '@react-native/assets-registry/registry': path.join(root, 'node_modules/react-native-web/dist/modules/AssetRegistry/index.js'),
      'react-native': path.join(SRC, 'apps/mobile/test/browser/native-web-shim.js'), 'react-native-svg': path.join(root, 'node_modules/react-native-svg/src/ReactNativeSVG.web.ts'),
      ...(args.profiling ? { 'react-dom/client': path.join(root, 'node_modules/react-dom/profiling.js') } : {}) },
    loader: { '.png': 'dataurl', '.jpg': 'dataurl', '.otf': 'dataurl', '.ttf': 'dataurl', '.woff': 'dataurl', '.woff2': 'dataurl' }, logLevel: 'error' });
  let js = result.outputFiles[0].text;
  const missing = [];
  for (const name of COUNTED) {
    const pattern = new RegExp(`(function ${name}\\([^)]*\\)\\s*\\{)`);
    if (!pattern.test(js)) { missing.push(name); continue; }
    js = js.replace(pattern, `$1 window.__perfCount?.(${JSON.stringify(name)});`);
  }
  return { js, missing };
}

// ---- server and bots -------------------------------------------------------------------------------------------
const NAMES = 'A B C D E F G H I J K L'.split(' ');
let LAST_SERVED = null; // --audio: audio requests served by the most recent local server (lifecycle steps report it)
async function startServer(js, timing) {
  const { createAppServer } = await import(pathToFileURL(path.join(SRC, 'apps/server/src/http.ts')).href);
  const { attachLobby } = await import(pathToFileURL(path.join(SRC, 'apps/server/src/lobby.ts')).href);
  const identities = new Map(NAMES.map((u, i) => [u, { token: 'perf-' + crypto.randomBytes(24).toString('hex'), accountId: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, sessionId: `00000000-0000-4000-9000-${String(i + 1).padStart(12, '0')}` }]));
  const byToken = new Map([...identities.values()].map(v => [v.token, v]));
  const page = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Table Mate render measurement</title><style>html,body,#root{height:100%;margin:0;display:flex;flex-direction:column;background:#101C18}</style><div id="root"></div><script src="/e2e.js"></script>`;
  const audioServed = LAST_SERVED = { requests: 0, notModified: 0, bytes: 0, files: {} };
  const server = createAppServer(() => true, async (request, response) => {
    const url = new URL(request.url, 'http://local');
    if (args.audio && /^\/audio\/[\w-]+\.wav$/.test(url.pathname)) {
      const file = path.join(AUDIO_DIR, path.basename(url.pathname));
      if (!fs.existsSync(file)) { response.statusCode = 404; response.end(); return true; }
      const body = fs.readFileSync(file), etag = '"' + crypto.createHash('sha1').update(body).digest('hex').slice(0, 16) + '"', name = path.basename(file);
      audioServed.requests++; audioServed.files[name] = (audioServed.files[name] || 0) + 1;
      response.setHeader('ETag', etag); response.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
      if (request.headers['if-none-match'] === etag) { audioServed.notModified++; response.statusCode = 304; response.end(); return true; }
      response.setHeader('Content-Type', 'audio/wav'); response.setHeader('Content-Length', body.length);
      audioServed.bytes += body.length;
      const delay = Number(args['audio-delay-ms'] ?? 0);
      if (delay > 0) setTimeout(() => response.end(body), delay); else response.end(body);
      return true;
    }
    if (url.pathname === '/e2e.js') { response.setHeader('Content-Type', 'text/javascript'); response.end(js); return true; }
    if (/^\/friends\/[^/]+\/stats$/.test(url.pathname)) {
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify({ hands: 42, mine: { wins: 20, netChips: 1500 }, friend: { wins: 22, netChips: -1500 } })); return true;
    }
    if (url.pathname === '/' || url.pathname.startsWith('/join/')) { response.setHeader('Content-Type', 'text/html; charset=utf-8'); response.end(page); return true; }
    return false;
  }, []);
  await new Promise(r => server.listen(0, HOST, r));
  const origin = `http://${HOST}:${server.address().port}`;
  const lobby = attachLobby(server, { allowedOrigins: [origin], diagnostic: () => {}, autoSeat: true, ...timing,
    authorize: async token => { const id = byToken.get(token); return id ? { accountId: id.accountId, sessionId: id.sessionId } : null; } });
  return { origin, identities, audioServed, close: () => { lobby.close(); server.close(); } };
}

// --logs: accepted actions (distinct audioAction revisions) and completed hands, seen by the host bot.
function progressOf(progress, room) {
  const h = room?.holdem; if (!h || !progress.counting) return;
  if (h.audioAction) progress.actions.add(h.id + ':' + h.audioAction.revision);
  if (h.street === 'complete') progress.hands.add(h.id);
}
class Bot {
  constructor(srv, name) {
    this.name = name; this.token = srv.identities.get(name).token; this.room = null; this.id = null; this.acting = true; this.acted = new Set();
    this.socket = new WebSocket(srv.origin.replace('http', 'ws') + '/lobby', { origin: srv.origin });
    this.opened = new Promise((resolve, reject) => { this.socket.once('open', resolve); this.socket.once('error', reject); });
    this.socket.on('message', data => {
      const m = JSON.parse(String(data));
      if (m.type === 'joined') this.id = m.playerId;
      if (m.type === 'joined' || m.type === 'room') { this.room = m.room; this.maybeAct(); if (this.progress) progressOf(this.progress, m.room); }
    });
  }
  send(value) { this.socket.send(JSON.stringify({ ...value, accessToken: this.token })); }
  maybeAct() {
    const h = this.room?.holdem;
    if (!this.acting || !h || h.actorId !== this.id || !h.legal) return;
    const key = h.id + ':' + h.revision;
    if (this.acted.has(key)) return;
    this.acted.add(key);
    setTimeout(() => { if (this.acting && this.room?.holdem?.revision === h.revision) this.send({ type: 'act', handId: h.id, revision: h.revision, action: h.legal.canCheck ? 'check' : 'call' }); }, 300);
  }
  async until(predicate, what, ms = 10000) {
    for (const end = Date.now() + ms; !predicate(this.room); await sleep(30)) if (Date.now() > end) throw new Error('bot timeout: ' + what);
    return this.room;
  }
  close() { this.socket.terminate(); }
}

// ---- page instrumentation --------------------------------------------------------------------------------------
function instrument() {
  const counts = {}, perf = window.__perf = { renders: counts, commits: 0, commitMs: 0, rafCalls: 0, intervalTicks: {}, timeoutsSet: 0 };
  window.__perfCount = n => { counts[n] = (counts[n] || 0) + 1; };
  const si = window.setInterval, ci = window.clearInterval, st = window.setTimeout, ct = window.clearTimeout, raf = window.requestAnimationFrame, caf = window.cancelAnimationFrame;
  const intervals = new Map(), timeouts = new Set(), frames = new Set();
  window.setInterval = (fn, ms, ...a) => { const id = si(() => { perf.intervalTicks[ms | 0] = (perf.intervalTicks[ms | 0] || 0) + 1; if (typeof fn === 'function') fn(...a); }, ms); intervals.set(id, ms | 0); return id; };
  window.clearInterval = id => { intervals.delete(id); return ci(id); };
  window.setTimeout = (fn, ms, ...a) => { const id = st(() => { timeouts.delete(id); if (typeof fn === 'function') fn(...a); }, ms); timeouts.add(id); perf.timeoutsSet++; return id; };
  window.clearTimeout = id => { timeouts.delete(id); return ct(id); };
  window.requestAnimationFrame = cb => { const id = raf(t => { frames.delete(id); perf.rafCalls++; cb(t); }); frames.add(id); return id; };
  window.cancelAnimationFrame = id => { frames.delete(id); return caf(id); };
  window.__perfTimers = () => ({ intervals: [...intervals.values()].sort((x, y) => x - y), timeouts: timeouts.size, framesPending: frames.size });
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = { renderers: new Map(), supportsFiber: true, isDisabled: false, inject(r) { this.renderers.set(1, r); return 1; },
    onScheduleFiberRoot() {}, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, checkDCE() {}, setStrictMode() {},
    onCommitFiberRoot(_id, rootFiber) { perf.commits++; const d = rootFiber?.current?.actualDuration; if (typeof d === 'number' && d >= 0) perf.commitMs += d; } };
  window.addEventListener('pointerup', () => { window.__lastPointer = performance.now(); }, true);
  // Resolves with ms from the last pointerup until `check()` holds (checked every animation frame).
  window.__latency = check => new Promise(resolve => { const end = performance.now() + 8000; const tick = () => { const now = performance.now(); if (check()) resolve(now - (window.__lastPointer ?? now)); else if (now > end) resolve(-1); else requestAnimationFrame(tick); }; tick(); });
}
// 7-2-2 (--audio only): HTMLAudioElement lifecycle as the app (expo-audio web: one `new Audio(uri)` per player) uses it.
function instrumentAudio(fail) {
  const a = window.__audio = { created: 0, elements: [], plays: [], loads: 0, readies: [], errors: 0, lastWs: null, t0: performance.now(),
    attempts: 0, injected: 0, joinedAt: null, failLeft: 0 };
  const Native = window.Audio;
  // R722 fault injection (local measurement only): decides whether this creation throws.
  const failing = name => {
    if (!fail) return false;
    const [kind, value] = fail.split(':');
    if (kind === 'file') return name === value;
    if (a.joinedAt === null) return false;
    const since = performance.now() - a.joinedAt;
    if (kind === 'joined') return a.failLeft > 0 && a.failLeft-- > 0;
    if (kind === 'joined-ms' || kind === 'all-until') return since < Number(value);
    return kind === 'all';
  };
  window.Audio = function Audio(src) {
    a.attempts++;
    if (failing(String(src ?? '').split('/').pop())) { a.injected++; throw Error('LOCAL_INJECTED_CREATE_FAILURE'); }
    const el = new Native(src), born = performance.now(), entry = { el, src: String(src ?? '').split('/').pop(), born, ready: null };
    a.created++; a.elements.push(entry);
    el.addEventListener('loadeddata', () => { a.loads++; if (entry.ready === null) { entry.ready = performance.now() - born; a.readies.push(entry.ready); } });
    el.addEventListener('error', () => { if (el.getAttribute('src')) a.errors++; });
    return el;
  };
  window.Audio.prototype = Native.prototype;
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    const at = performance.now(), entry = a.elements.find(e => e.el === this);
    const rec = { src: entry?.src ?? '?', at, sinceWsMs: a.lastWs === null ? null : at - a.lastWs, loaded: !!entry && entry.ready !== null, playingMs: null };
    a.plays.push(rec);
    this.addEventListener('playing', () => { if (rec.playingMs === null) rec.playingMs = performance.now() - at; }, { once: true });
    return play.call(this);
  };
  const WS = window.WebSocket;
  window.WebSocket = class extends WS { constructor(...x) { super(...x); this.addEventListener('message', e => {
    a.lastWs = performance.now();
    let joined = false; try { joined = fail && a.joinedAt === null && JSON.parse(e.data).type === 'joined'; } catch { /* Not JSON. */ }
    if (joined) {
      a.joinedAt = a.lastWs; if (fail.startsWith('joined:')) a.failLeft = Number(fail.split(':')[1]);
    }
  }); } };
  const r1 = x => +x.toFixed(1);
  window.__audioSummary = () => ({ created: a.created, ...(fail ? { fail, attempts: a.attempts, injectedFailures: a.injected } : {}), live: a.elements.filter(e => e.el.getAttribute('src')).length, loads: a.loads, errors: a.errors,
    firstCreatedAtMs: a.elements[0] ? r1(a.elements[0].born - a.t0) : null,
    readyMs: { n: a.readies.length, max: a.readies.length ? r1(Math.max(...a.readies)) : null },
    plays: a.plays.length, playing: a.plays.filter(p => p.playingMs !== null).length, playedUnloaded: a.plays.filter(p => !p.loaded).length,
    playToPlayingMs: a.plays.filter(p => p.playingMs !== null).map(p => r1(p.playingMs)),
    wsToPlayMs: a.plays.filter(p => p.sinceWsMs !== null).map(p => r1(p.sinceWsMs)),
    sounds: a.plays.map(p => p.src),
    firstPlay: a.plays[0] ? { src: a.plays[0].src, sinceWsMs: a.plays[0].sinceWsMs === null ? null : r1(a.plays[0].sinceWsMs), playingMs: a.plays[0].playingMs === null ? null : r1(a.plays[0].playingMs), loaded: a.plays[0].loaded } : null });
}
// 7-2-3 (--logs only): console calls (method, text) and the page's WebSockets (reconnect/disconnect scenes).
function instrumentLogs() {
  const L = window.__logs = { entries: [], dropped: 0, sockets: [], block: false, hang: false };
  for (const method of ['log', 'info', 'warn', 'error', 'debug']) {
    const original = console[method];
    console[method] = function (...a) {
      if (L.entries.length < 100000) L.entries.push([method, a]); else L.dropped++;
      return original.apply(this, a);
    };
  }
  const WS = window.WebSocket;
  window.WebSocket = class extends WS {
    constructor(...x) { super(...x); L.sockets.push(this); if (L.block) setTimeout(() => this.close(), 0); else if (L.hang) this.send = () => {}; }
  };
  window.__logsMark = () => L.entries.length;
  // Summarized after the sample (not timed): characters as the console receives them, event name per JSON line.
  window.__logsSummary = from => {
    const text = v => typeof v === 'string' ? v : (() => { try { return JSON.stringify(v); } catch { return String(v); } })();
    const out = { calls: 0, chars: 0, byMethod: {}, byEvent: {}, dropped: L.dropped };
    for (const [method, a] of L.entries.slice(from)) {
      const line = a.map(text).join(' ');
      let event = typeof a[0] === 'string' && !a[0].startsWith('{') ? a[0].split(' ')[0] : '(object)';
      if (typeof a[0] === 'string' && a[0].startsWith('{')) { try { const e = JSON.parse(a[0]); event = e.event + (e.phase ? ':' + e.phase : ''); } catch { event = '(json?)'; } }
      out.calls++; out.chars += line.length; out.byMethod[method] = (out.byMethod[method] || 0) + 1;
      const slot = out.byEvent[event] ??= { n: 0, chars: 0, method }; slot.n++; slot.chars += line.length;
    }
    return out;
  };
  window.__logsDrop = () => { const open = L.sockets.filter(s => s.readyState === 1); open.forEach(s => s.close()); return open.length; };
  // R723-C: a 'hanging' server: new sockets open but nothing the client sends arrives (join timeout after 8 s).
  window.__logsHang = on => { L.hang = on; };
  window.__logsSockets = () => L.sockets.length;
  window.__logsEvents = from => L.entries.slice(from).flatMap(([method, a]) => {
    if (typeof a[0] !== 'string' || !a[0].startsWith('{')) return [];
    try { const e = JSON.parse(a[0]); return [{ method, event: e.event, level: e.level, reason: e.reason, failureCategory: e.failureCategory, code: e.code,
      attempts: e.attempts, suppressed: e.suppressed, durationMs: e.durationMs, outcome: e.outcome, causes: e.causes }]; } catch { return []; }
  });
  window.__logsBlock = on => { L.block = on; if (on) L.sockets.filter(s => s.readyState <= 1).forEach(s => s.close()); };
}
const hasText = text => `() => document.body.innerText.includes(${JSON.stringify(text)})`;

async function openPage(browser, srv, name, extra = {}, urlPath = '/') {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route('**/*', r => new URL(r.request().url()).origin === srv.origin ? r.continue() : r.abort());
  const id = srv.identities.get(name);
  const friends = ['B', 'C', 'D'].map((n, i) => ({ id: 'f' + i, other_id: srv.identities.get(n).accountId, display_name: '친구' + n, status: 'accepted', incoming: false, created_at: '2026-12-01T00:00:00Z' }));
  await ctx.addInitScript(identity => { window.__friendsTableE2E = identity; }, { accountId: id.accountId, token: id.token, name: '플레이어' + name, friends, ...extra });
  await ctx.addInitScript(instrument);
  if (args.audio) await ctx.addInitScript(instrumentAudio, args['audio-fail'] ?? null);
  if (args.logs) {
    await ctx.addInitScript(instrumentLogs);
    const storage = args['log-storage'].map(kv => kv.split(/=(.*)/s).slice(0, 2));
    if (storage.length) await ctx.addInitScript(pairs => { for (const [k, v] of pairs) localStorage.setItem(k, v); }, storage);
  }
  if (extra.muted) await ctx.addInitScript(() => localStorage.setItem('friends-table.settings.v1.table-audio', JSON.stringify({ level: 0.75, muted: true, gameEnabled: true, gains: {} })));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(srv.origin + urlPath);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  return { ctx, page, cdp, errors };
}
async function snap(p) {
  await p.cdp.send('HeapProfiler.collectGarbage');
  const m = Object.fromEntries((await p.cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value]));
  const page = await p.page.evaluate(() => ({ renders: { ...window.__perf.renders }, commits: window.__perf.commits, commitMs: window.__perf.commitMs, rafCalls: window.__perf.rafCalls,
    intervalTicks: { ...window.__perf.intervalTicks }, timeoutsSet: window.__perf.timeoutsSet, timers: window.__perfTimers() }));
  return { ...page, t: m.Timestamp, task: m.TaskDuration, script: m.ScriptDuration, heap: m.JSHeapUsedSize, nodes: m.Nodes, listeners: m.JSEventListeners };
}
const delta = (b, a) => Object.fromEntries(Object.keys({ ...a, ...b }).map(k => [k, (b[k] || 0) - (a[k] || 0)]).filter(([, v]) => v));
async function sample(p, seconds, during) {
  const a = await snap(p);
  const stop = Date.now() + seconds * 1000;
  const extra = during ? await during(stop) : await sleep(seconds * 1000);
  const b = await snap(p), s = b.t - a.t;
  return { seconds: +s.toFixed(2), renders: delta(b.renders, a.renders), commits: b.commits - a.commits, commitMs: +(b.commitMs - a.commitMs).toFixed(1),
    cpuPercent: +(100 * (b.task - a.task) / s).toFixed(2), scriptMs: +(1000 * (b.script - a.script)).toFixed(0), heapBeforeMB: +(a.heap / 1e6).toFixed(2), heapAfterMB: +(b.heap / 1e6).toFixed(2),
    listeners: [a.listeners, b.listeners], nodes: [a.nodes, b.nodes], intervalTicks: delta(b.intervalTicks, a.intervalTicks), rafCalls: b.rafCalls - a.rafCalls, timeoutsSet: b.timeoutsSet - a.timeoutsSet,
    timersAtEnd: b.timers, ...(extra && typeof extra === 'object' ? extra : {}) };
}

// ---- scenarios -------------------------------------------------------------------------------------------------
async function homePage(c) { const p = await openPage(c.browser, c.srv, 'A', c.extra); await p.page.getByText('방 만들기', { exact: true }).waitFor(); return p; }
async function friendsPage(c) { const p = await homePage(c); await p.page.getByRole('button', { name: '친구', exact: true }).click(); p.latencyMs = await p.page.evaluate(`window.__latency(${hasText('친구C')})`); return p; }
const SCENARIOS = {
  login: { screen: 'account entry (nickname setup)', async run(c) { const p = await openPage(c.browser, c.srv, 'A', { ...c.extra, setup: true }); await p.page.getByLabel('닉네임').first().waitFor(); return p; } },
  home: { screen: 'home', run: homePage },
  friends: { screen: 'friends list', run: friendsPage },
  stats: { screen: 'friend records', async run(c) { const p = await friendsPage(c); await p.page.getByRole('button', { name: '전적', exact: true }).first().click(); p.latencyMs = await p.page.evaluate(`window.__latency(${hasText('함께한 기록')})`); await p.page.getByText('42').first().waitFor().catch(() => {}); return p; } },
  profile: { screen: 'profile', async run(c) { const p = await homePage(c); await p.page.getByRole('button', { name: '내 프로필', exact: true }).click(); p.latencyMs = await p.page.evaluate(`window.__latency(${hasText('PERFAB234567')})`); return p; } },
  'room-settings': { screen: 'room creation + settings editor', async run(c) { const p = await homePage(c); await p.page.getByText(/^방 설정 ›/).click(); p.latencyMs = await p.page.evaluate(`window.__latency(() => document.querySelectorAll('input').length > 2)`); return p; } },
  lobby: { screen: 'waiting room (host, seated)', async run(c) { const p = await homePage(c); await p.page.getByText('방 만들기', { exact: true }).click(); p.latencyMs = await p.page.evaluate(`window.__latency(${hasText('홀덤 시작')})`); return p; } },
};
// Game scenarios: a bot host creates the room, bots fill the seats, A joins through the invite link.
for (const [n, spectator, midJoin] of [[2, false], [6, false], [10, false], [6, true], [6, false, true]]) for (const mode of midJoin ? ['active'] : ['static', 'active']) {
  const name = midJoin ? `midjoin${n}` : `${spectator ? 'spectator' : 'game'}${n}-${mode}`;
  SCENARIOS[name] = { screen: midJoin ? `${n}-player game joined while a hand is in progress (bots act after 300 ms)` : `${spectator ? `spectator, ${n} seated bots` : `${n}-player game`} (${mode === 'static' ? 'waiting: A\'s turn, nobody acts' : 'bots act after 300 ms, A checks/calls; reveals and settlements included'})`, game: { n, spectator, mode, midJoin },
    async run(c) {
      const seatedBots = spectator ? n : n - 1;
      const host = new Bot(c.srv, 'B'); c.bots.push(host); await host.opened;
      host.send({ type: 'create', nickname: '봇B', game: 'holdem', maxPlayers: n });
      const code = (await host.until(r => r?.code, 'create')).code;
      for (let i = 1; i < seatedBots; i++) { const bot = new Bot(c.srv, NAMES[i + 1]); c.bots.push(bot); await bot.opened; bot.send({ type: 'join', code, nickname: '봇' + NAMES[i + 1] }); }
      await host.until(r => r.players.length === seatedBots, 'bots joined');
      if (midJoin) { host.send({ type: 'startHand', previousHandId: null }); await host.until(r => r.holdem?.revision > 0, 'hand in progress'); }
      const p = await openPage(c.browser, c.srv, 'A', c.extra, '/join/' + code);
      await host.until(r => r.players.length === seatedBots + 1, 'A joined');
      if (!midJoin) host.send({ type: 'startHand', previousHandId: null });
      await host.until(r => !!r.holdem, 'hand');
      const aId = host.room.players.find(x => x.nickname === '플레이어A')?.id;
      if (mode === 'static') {
        if (spectator) for (const b of c.bots) b.acting = false;
        else { await host.until(r => r.holdem?.actorId === aId, 'A to act', 20000); for (const b of c.bots) b.acting = false; }
      }
      await p.page.getByTestId('web-game').waitFor({ timeout: 20000 });
      p.aId = aId;
      return p;
    } };
}
// 7-2-3 (--logs): normal reconnects and a lasting outage with the table on screen.
SCENARIOS.reconnect6 = { ...SCENARIOS['game6-active'], screen: '6-player game, A\'s socket closed every 10 s (resume)', logScene: 'reconnect' };
SCENARIOS.disconnected6 = { ...SCENARIOS['game6-static'], screen: '6-player game on screen, server unreachable (client retries; 250 ms restore)', logScene: 'disconnected' };
// 7-2-2: the same screens with the saved master sound setting muted.
for (const base of ['home', 'lobby', 'game6-active']) SCENARIOS[base + '-muted'] = { ...SCENARIOS[base], screen: SCENARIOS[base].screen + ' — master sound muted (saved setting)', muted: true };
// During an active game sample: A checks/calls on every turn; latency = pointerup → the action buttons disappear or the street changes.
async function playA(p, stop) {
  const latencies = []; let hands = new Set();
  while (Date.now() < stop) {
    const buttons = p.page.getByTestId('web-game-actions');
    if (await buttons.count()) {
      // Done when the buttons are gone (another player's turn) or the street changed (A acts first again).
      const header = await p.page.getByTestId('web-game-header').innerText().catch(() => '');
      await buttons.getByRole('button').nth(1).click({ timeout: 2000 }).catch(() => {});
      latencies.push(await p.page.evaluate(h => window.__latency(() => !document.querySelector('[data-testid="web-game-actions"]') || document.querySelector('[data-testid="web-game-header"]')?.innerText !== h), header));
    }
    const title = await p.page.getByTestId('web-game-header').innerText().catch(() => '');
    const m = /#(\d+)/.exec(title); if (m) hands.add(m[1]);
    await sleep(150);
  }
  return { actionLatencyMs: latencies.filter(x => x >= 0).map(x => +x.toFixed(1)), handsSeen: hands.size };
}

async function runScenario(browser, name, seconds, throttle) {
  const def = SCENARIOS[name], game = def.game;
  const timing = !game ? { turnMs: 120000, nextHandMs: 600000 } : game.mode === 'static' ? { turnMs: 120000, nextHandMs: 600000 } : { turnMs: 20000, nextHandMs: 1500, runoutMs: 1500 };
  const c = { browser, srv: null, bots: [], extra: def.muted ? { muted: true } : {} };
  const progress = { counting: false, actions: new Set(), hands: new Set() };
  const { js } = BUNDLE;
  c.srv = await startServer(js, timing);
  let p;
  try {
    p = await def.run(c);
    if (c.bots[0]) c.bots[0].progress = progress;
    if (throttle > 1) await p.cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
    if (def.logScene === 'disconnected') await p.page.evaluate(() => window.__logsBlock(true));
    await sleep(3000);
    const mark = args.logs ? await p.page.evaluate(() => window.__logsMark()) : 0;
    progress.counting = true;
    let drops = 0;
    const dropper = def.logScene === 'reconnect' ? setInterval(() => { drops++; p.page.evaluate(() => window.__logsDrop()).catch(() => {}); }, 10000) : null;
    const result = await sample(p, seconds, game?.mode === 'active' && !game.spectator ? stop => playA(p, stop) : undefined);
    clearInterval(dropper); progress.counting = false;
    if (args.logs) Object.assign(result, { logs: await p.page.evaluate(from => window.__logsSummary(from), mark), acceptedActions: progress.actions.size, completedHands: progress.hands.size,
      ...(def.logScene === 'reconnect' ? { socketDrops: drops } : {}) });
    const audio = args.audio ? { audio: await p.page.evaluate(() => window.__audioSummary()), audioServed: structuredClone(c.srv.audioServed) } : {};
    let unmount;
    if (args.audio && (args['audio-fail'] || args['audio-delay-ms'])) {
      // R722: the game was still on screen and playable at the end of the sample; then the root unmount.
      audio.gameShown = await p.page.getByTestId('web-game').isVisible().catch(() => false);
      await p.page.evaluate(() => window.__perfUnmount?.());
      await sleep(500);
      unmount = await p.page.evaluate(() => ({ ...window.__perfTimers(), audioLive: window.__audioSummary().live }));
    }
    return { scenario: name, screen: def.screen, throttle, ...(p.latencyMs !== undefined ? { navigationLatencyMs: +p.latencyMs.toFixed(1) } : {}), ...result, ...audio,
      ...(unmount ? { unmount } : {}), pageErrors: p.errors };
  } finally {
    await p?.ctx.close().catch(() => {});
    for (const b of c.bots) b.close();
    c.srv.close();
  }
}

// ---- lifecycle (--lifecycle): timer cleanup over repeated navigation, and background/foreground ------------------
// Background is simulated in the page (document.visibilityState + visibilitychange, which React Native Web's AppState
// reads). This checks the app's own suspension only; a real browser additionally throttles hidden-tab timers.
async function lifecycle(browser) {
  const result = { navigation: {}, background: {} };
  const timers = p => p.page.evaluate(audio => ({ ...window.__perfTimers(), ...(audio ? { audioLive: window.__audioSummary().live, audioCreated: window.__audioSummary().created } : {}) }), !!args.audio);
  const home = p => p.page.getByText('방 만들기', { exact: true }).waitFor({ timeout: 10000 });
  const button = (p, name) => p.page.getByRole('button', { name, exact: true });
  const confirmLeave = async (p, open) => {
    const before = await p.page.getByText('방 나가기', { exact: true }).count();
    await open();
    for (const end = Date.now() + 5000; await p.page.getByText('방 나가기', { exact: true }).count() <= before && Date.now() < end;) await sleep(50);
    await p.page.getByText('방 나가기', { exact: true }).last().click();
    await home(p);
  };
  const step = async (name, fn) => { try { result.navigation[name] = await fn(); } catch (e) { result.navigation[name] = { error: String(e.message ?? e).slice(0, 300) }; }
    if (args.audio && LAST_SERVED) result.navigation[name].audioServedSoFar = structuredClone(LAST_SERVED); };
  // 1. Navigation cycles on one page (no reload between them).
  {
    const c = { browser, srv: await startServer(BUNDLE.js, { turnMs: 120000, nextHandMs: 600000 }), bots: [] };
    let p;
    try {
      p = await homePage(c);
      await sleep(1500);
      result.navigation.homeAtStart = await timers(p);
      await p.cdp.send('HeapProfiler.collectGarbage');
      const heapStart = (await p.cdp.send('Runtime.getHeapUsage')).usedSize;
      await step('friends x10', async () => {
        for (let i = 0; i < 10; i++) { await button(p, '친구').click(); await p.page.getByText('친구C').first().waitFor(); await button(p, '뒤로').first().click(); await home(p); }
        await sleep(500); return await timers(p);
      });
      await step('room create/leave x5', async () => {
        const inRoom = [];
        for (let i = 0; i < 5; i++) {
          await p.page.getByText('방 만들기', { exact: true }).click(); await p.page.getByText('홀덤 시작').waitFor();
          await sleep(500); inRoom.push(args.audio ? await timers(p) : (await timers(p)).intervals);
          await confirmLeave(p, () => p.page.getByText('방 나가기', { exact: true }).first().click());
        }
        await sleep(500); return { inRoom, after: await timers(p) };
      });
      await step('game join/leave x5 (6 players)', async () => {
        const host = new Bot(c.srv, 'B'); c.bots.push(host); await host.opened;
        host.send({ type: 'create', nickname: '봇B', game: 'holdem', maxPlayers: 6 });
        const code = (await host.until(r => r?.code, 'create')).code;
        for (let i = 1; i < 5; i++) { const bot = new Bot(c.srv, NAMES[i + 1]); c.bots.push(bot); await bot.opened; bot.send({ type: 'join', code, nickname: '봇' + NAMES[i + 1] }); }
        await host.until(r => r.players.length === 5, 'bots joined');
        host.send({ type: 'startHand', previousHandId: null });
        await host.until(r => !!r.holdem, 'hand');
        const inGame = [];
        for (let i = 0; i < 5; i++) {
          await p.page.getByLabel('초대 코드').fill(code); await p.page.getByText('방 입장', { exact: true }).click();
          await p.page.getByTestId('web-game').waitFor({ timeout: 15000 });
          await sleep(1500); inGame.push(args.audio ? await timers(p) : (await timers(p)).intervals);
          await confirmLeave(p, () => p.page.getByTestId('game-leave').click());
        }
        await sleep(500); return { inGame, after: await timers(p) };
      });
      if (args.audio) await step('game mute on/off x5', async () => {
        const host = c.bots[0], code = host.room.code;
        await p.page.getByLabel('초대 코드').fill(code); await p.page.getByText('방 입장', { exact: true }).click();
        await p.page.getByTestId('web-game').waitFor({ timeout: 15000 });
        await sleep(1000);
        const states = [];
        await p.page.getByTestId('sound-toggle').click();
        const master = p.page.getByRole('switch', { name: /전체 사운드/ });
        await master.waitFor();
        for (let i = 0; i < 10; i++) { await master.click(); await sleep(200); states.push({ checked: await master.getAttribute('aria-checked'), ...(await timers(p)) }); }
        await p.page.getByText('닫기', { exact: true }).click();
        await sleep(300);
        const inGameAfter = await timers(p);
        await confirmLeave(p, () => p.page.getByTestId('game-leave').click());
        await sleep(500); return { states, inGameAfter, after: await timers(p) };
      });
      await p.cdp.send('HeapProfiler.collectGarbage');
      result.navigation.heapMB = [+(heapStart / 1e6).toFixed(2), +((await p.cdp.send('Runtime.getHeapUsage')).usedSize / 1e6).toFixed(2)];
      result.navigation.pageErrors = p.errors;
    } finally { await p?.ctx.close().catch(() => {}); for (const b of c.bots) b.close(); c.srv.close(); }
  }
  // 2. Background for 10 s during A's turn (6 players, turn 120 s), then foreground.
  {
    const c = { browser, srv: await startServer(BUNDLE.js, { turnMs: 120000, nextHandMs: 600000 }), bots: [] };
    let p;
    try {
      p = await SCENARIOS['game6-static'].run(c);
      await p.page.getByTestId('turn-timer').first().waitFor();
      await sleep(2000);
      const label = () => p.page.evaluate(() => document.querySelector('[data-testid="turn-timer"]')?.getAttribute('aria-label') ?? '');
      const seconds = s => Number(/(\d+)초/.exec(s)?.[1] ?? NaN);
      await p.page.evaluate(() => { window.__setHidden = hidden => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => hidden ? 'hidden' : 'visible' });
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
        document.dispatchEvent(new Event('visibilitychange'));
      }; });
      const shownBefore = seconds(await label()), t0 = Date.now();
      const a = await snap(p);
      await p.page.evaluate(() => window.__setHidden(true));
      await sleep(10000);
      const b = await snap(p);
      const back = await p.page.evaluate(() => new Promise(resolve => {
        window.__setHidden(false);
        const start = performance.now(), read = () => document.querySelector('[data-testid="turn-timer"]')?.getAttribute('aria-label') ?? '';
        const first = read();
        const tick = () => { const now = read(); if (now !== first || performance.now() - start > 1500) resolve({ immediately: first, settled: now, settledAfterMs: +(performance.now() - start).toFixed(1) }); else requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
      }));
      const elapsed = (Date.now() - t0) / 1000;
      result.background = { hiddenSeconds: +(b.t - a.t).toFixed(2), rendersWhileHidden: delta(b.renders, a.renders), commitsWhileHidden: b.commits - a.commits,
        intervalTicksWhileHidden: delta(b.intervalTicks, a.intervalTicks), scriptMsWhileHidden: +(1000 * (b.script - a.script)).toFixed(0),
        shownBefore, expectedAfter: Math.max(0, Math.round(shownBefore - elapsed)), shownOnReturn: { immediately: seconds(back.immediately), settled: seconds(back.settled), settledAfterMs: back.settledAfterMs },
        timersAfterReturn: await timers(p), pageErrors: p.errors };
      if (args.audio) {
        // 7-2-2: background/foreground x5 (1 s each), then the root unmount.
        const cycles = [];
        for (let i = 0; i < 5; i++) {
          await p.page.evaluate(() => window.__setHidden(true)); await sleep(1000); const hidden = await timers(p);
          await p.page.evaluate(() => window.__setHidden(false)); await sleep(1000); cycles.push({ hidden, visible: await timers(p) });
        }
        result.background.cycles = cycles;
        result.background.playsAfterCycles = await p.page.evaluate(() => window.__audioSummary().plays);
        await p.page.evaluate(() => window.__perfUnmount?.());
        await sleep(500);
        result.unmount = { available: await p.page.evaluate(() => typeof window.__perfUnmount === 'function'), ...(await timers(p)) };
      }
    } finally { await p?.ctx.close().catch(() => {}); for (const b of c.bots) b.close(); c.srv.close(); }
  }
  return result;
}

// R723-C (--outage-lifecycle): the real App through (B) an outage while creating a room ended by "연결 취소", idle,
// the explicit re-check; (C) a new outage while creating (the retry finds no room: ends no_room, existing behaviour), then
// the room is created normally; (A) a long outage in the
// waiting room whose cause changes (closed sockets, then a server that accepts but never answers = join timeouts),
// recovered; (D) 20 s connected. Records retry sockets, logged lines and summaries per phase.
async function outageLifecycle(browser, debug) {
  const c = { browser, srv: await startServer(BUNDLE.js, { turnMs: 120000, nextHandMs: 600000 }), bots: [], extra: {} };
  const result = { debug, phases: {} };
  let p;
  try {
    args['log-storage'] = debug ? ['friends-table.diagnostics.debug=1'] : [];
    p = await homePage(c);
    const ev = from => p.page.evaluate(f => window.__logsEvents(f), from), mark = () => p.page.evaluate(() => window.__logsMark());
    const sockets = () => p.page.evaluate(() => window.__logsSockets()), timers = () => p.page.evaluate(() => window.__perfTimers());
    const set = (block, hang) => p.page.evaluate(([b, h]) => { window.__logsHang(h); window.__logsBlock(b); }, [block, hang]);
    const joined = async from => { for (const end = Date.now() + 25000; Date.now() < end; await sleep(200)) if ((await ev(from)).some(e => e.event === 'client_joined')) return true; return false; };
    const phase = async (name, fn) => {
      const from = await mark(), s0 = await sockets(), started = Date.now();
      const extra = await fn(from);
      const events = await ev(from), count = e => events.filter(x => x.event === e).length;
      result.phases[name] = { seconds: +((Date.now() - started) / 1000).toFixed(1), socketsCreated: (await sockets()) - s0, lines: events.length,
        byEvent: events.reduce((o, x) => ({ ...o, [x.event]: (o[x.event] ?? 0) + 1 }), {}),
        connectionLost: events.filter(x => x.event === 'client_connection_lost').map(x => x.reason),
        newCauses: events.filter(x => x.event === 'client_timeout' || (x.event === 'client_connection_lost' && x.reason !== 'remote_close')).map(x => x.event + ':' + x.reason),
        debugLines: count('client_heartbeat_tick') + count('client_ping_queued') + count('client_ping_sent') + count('client_pong'),
        summaries: events.filter(x => x.event === 'client_retry_summary'), ...extra };
    };
    result.timersBefore = await timers();
    await phase('B-create-outage-cancel-recheck', async () => {
      await set(true, false);
      await p.page.getByText('방 만들기', { exact: true }).click();
      await sleep(5000);
      const cancel = p.page.getByRole('button', { name: '연결 취소', exact: true });
      const shown = await cancel.count(); if (shown) await cancel.first().click();
      await sleep(4000);                                  // idle after cancel: not outage time
      await set(false, false);
      const recheck = p.page.getByRole('button', { name: '참여 상태 다시 확인', exact: true });
      const recheckShown = await recheck.count(); if (recheckShown) await recheck.first().click();
      await sleep(2000);
      return { cancelButton: shown > 0, recheckButton: recheckShown > 0 };
    });
    await phase('C-new-outage-create-then-room', async () => {
      await set(true, false);
      await p.page.getByText('방 만들기', { exact: true }).click();
      await sleep(3500); await set(false, false);
      await sleep(2000);
      const created = await mark();
      await p.page.getByText('방 만들기', { exact: true }).click();
      return { roomCreated: await joined(created) };
    });
    await phase('A-lobby-long-outage-cause-change-recovered', async from => {
      await sleep(1000);
      await set(true, false); await sleep(14000);       // closed sockets
      await set(false, true); await sleep(19000);       // accepted, never answered: join timeouts
      const resumedFrom = await mark();
      await set(false, false);
      return { recovered: await joined(resumedFrom) };
    });
    await phase('D-connected-20s', async () => { await sleep(20000); return {}; });
    result.timersAfter = await timers();
    result.pageErrors = p.errors;
  } finally { await p?.ctx.close().catch(() => {}); c.srv.close(); }
  return result;
}

let BUNDLE;
async function measure() {
  const { chromium } = load('PLAYWRIGHT_PATH', 'playwright');
  BUNDLE = await bundle();
  if (BUNDLE.missing.length) console.warn('render counters not injected (name not found):', BUNDLE.missing.join(', '));
  const AUDIO_SET = ['login', 'home', 'friends', 'stats', 'lobby', 'game6-static', 'game6-active', 'game10-active', 'spectator6-active', 'midjoin6', 'home-muted', 'lobby-muted', 'game6-active-muted'];
  const LOG_SET = ['home', 'lobby', 'game6-static', 'game6-active', 'game10-active', 'spectator6-active', 'reconnect6', 'disconnected6'];
  const names = args.only ? args.only.split(',') : args.logs ? LOG_SET : args.audio ? AUDIO_SET : Object.keys(SCENARIOS).filter(n => !n.endsWith('-muted') && !n.startsWith('midjoin'));
  const throttled = args['no-throttle'] || args.logs ? [] : (args.audio ? ['home', 'game6-active'] : ['home', 'lobby', 'game6-static', 'game6-active']).filter(n => names.includes(n));
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome',
    args: args.audio ? ['--autoplay-policy=no-user-gesture-required'] : [] });
  const report = { label: args.label, started: new Date().toISOString(), browser: browser.version(), node: process.version, platform: `${process.platform} ${process.arch}`,
    build: args.dev ? 'development (esbuild)' : args.profiling ? 'production + React profiling build (esbuild)' : 'production React (esbuild, not minified)',
    viewport: '390x844', seconds: Number(args.seconds), reps: Number(args.reps), missingCounters: BUNDLE.missing, runs: [],
    ...(args.logs ? { src: path.relative(root, SRC) || '.', logStorage: args['log-storage'] } : {}) };
  try {
    if (args['outage-lifecycle']) { for (const debug of [false, true]) { const r = await outageLifecycle(browser, debug); (report.outageLifecycle ??= []).push(r); console.log(JSON.stringify(r, null, 1)); } report.reps = 0; }
    if (args.lifecycle) { report.lifecycle = await lifecycle(browser); console.log(JSON.stringify(report.lifecycle, null, 1)); report.reps = 0; }
    for (let rep = 1; rep <= report.reps; rep++) {
      for (const name of names) { const r = await runScenario(browser, name, report.seconds, 1); r.rep = rep; report.runs.push(r); console.log(line(r)); }
      if (rep === 1) for (const name of throttled) { const r = await runScenario(browser, name, report.seconds, Number(args.throttle)); r.rep = rep; report.runs.push(r); console.log(line(r)); }
    }
  } finally { await browser.close(); }
  fs.mkdirSync(out, { recursive: true });
  const file = path.join(out, `${args.logs ? 'client-' : ''}${args.label}-${report.started.replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(file, JSON.stringify(report, null, 2));
  console.log('saved', path.relative(root, file));
}
function line(r) {
  const R = r.renders;
  return `${r.scenario.padEnd(18)} x${r.throttle} ${String(r.seconds).padStart(5)}s Screens=${R.Screens ?? 0} Game=${R.GameScreen ?? 0} Table=${R.PokerTable ?? 0} Seat=${R.Seat ?? 0} commits=${r.commits} cpu=${r.cpuPercent}% script=${r.scriptMs}ms heap=${r.heapAfterMB}MB timers=${JSON.stringify(r.timersAtEnd.intervals)}/${r.timersAtEnd.timeouts}/${r.timersAtEnd.framesPending}${r.navigationLatencyMs !== undefined ? ' nav=' + r.navigationLatencyMs + 'ms' : ''}${r.actionLatencyMs ? ' act=' + JSON.stringify(r.actionLatencyMs.slice(0, 6)) : ''}${r.audio ? ` audio=${r.audio.created}/${r.audio.live} req=${r.audioServed.requests}(${(r.audioServed.bytes/1024).toFixed(0)}KB) tick16=${r.intervalTicks[16] ?? 0} plays=${r.audio.plays} unloaded=${r.audio.playedUnloaded} first=${JSON.stringify(r.audio.firstPlay)}` : ''}${r.audio?.fail ? ` fail=${r.audio.fail} attempts=${r.audio.attempts} injected=${r.audio.injectedFailures} gameShown=${r.gameShown} acts=${r.actionLatencyMs?.length ?? '-'} hands=${r.handsSeen ?? '-'}` : ''}${r.unmount ? ` unmount=${JSON.stringify(r.unmount.intervals)}/${r.unmount.timeouts}/${r.unmount.framesPending} live=${r.unmount.audioLive}` : ''}${r.logs ? ` logs=${r.logs.calls}(${(r.logs.chars / 1024).toFixed(1)}K) actions=${r.acceptedActions} hands=${r.completedHands}` : ''}${r.pageErrors.length ? ' ERR=' + r.pageErrors.length + ' ' + JSON.stringify(r.pageErrors.slice(0, 2)) : ''}`;
}

// ---- comparison ------------------------------------------------------------------------------------------------
function summarise(report) {
  const by = {};
  for (const r of report.runs) {
    const k = r.scenario + (r.throttle > 1 ? ` (CPU x${r.throttle})` : '');
    (by[k] ??= []).push(r);
  }
  const mean = xs => xs.reduce((s, x) => s + x, 0) / xs.length, median = xs => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
  return Object.fromEntries(Object.entries(by).map(([k, rs]) => [k, {
    n: rs.length, perMinute: f => mean(rs.map(r => 60 * (f(r) ?? 0) / r.seconds)),
    screens: mean(rs.map(r => 60 * (r.renders.Screens ?? 0) / r.seconds)), game: mean(rs.map(r => 60 * (r.renders.GameScreen ?? 0) / r.seconds)),
    table: mean(rs.map(r => 60 * (r.renders.PokerTable ?? 0) / r.seconds)), seat: mean(rs.map(r => 60 * (r.renders.Seat ?? 0) / r.seconds)),
    commits: mean(rs.map(r => 60 * r.commits / r.seconds)), cpu: mean(rs.map(r => r.cpuPercent)), script: mean(rs.map(r => 60 * r.scriptMs / r.seconds)),
    heap: mean(rs.map(r => r.heapAfterMB)), intervals: rs.at(-1).timersAtEnd.intervals.join('/') || '-', timeouts: rs.at(-1).timersAtEnd.timeouts,
    action: median(rs.flatMap(r => r.actionLatencyMs ?? [])), nav: median(rs.map(r => r.navigationLatencyMs).filter(x => x !== undefined)),
  }]));
}
function compare([before, after]) {
  const [a, b] = [before, after].map(f => summarise(JSON.parse(fs.readFileSync(f, 'utf8'))));
  const pct = (x, y) => x === 0 ? (y === 0 ? '0%' : 'new') : `${(100 * (y - x) / x).toFixed(0)}%`;
  const rows = ['| scenario | Screens/min | GameScreen/min | PokerTable/min | Seat/min | commits/min | CPU % | script ms/min | heap MB | intervals (ms) | action ms (median) | nav ms |', '|---|---|---|---|---|---|---|---|---|---|---|---|'];
  for (const k of Object.keys(a)) {
    const x = a[k], y = b[k]; if (!y) continue;
    const cell = (u, v, d = 0) => `${u.toFixed(d)} → ${v.toFixed(d)} (${pct(u, v)})`;
    rows.push(`| ${k} | ${cell(x.screens, y.screens)} | ${cell(x.game, y.game)} | ${cell(x.table, y.table)} | ${cell(x.seat, y.seat)} | ${cell(x.commits, y.commits)} | ${cell(x.cpu, y.cpu, 2)} | ${cell(x.script, y.script)} | ${x.heap.toFixed(1)} → ${y.heap.toFixed(1)} | ${x.intervals} → ${y.intervals} | ${Number.isNaN(x.action) ? '-' : x.action.toFixed(0)} → ${Number.isNaN(y.action) ? '-' : y.action.toFixed(0)} | ${Number.isNaN(x.nav) ? '-' : x.nav.toFixed(0)} → ${Number.isNaN(y.nav) ? '-' : y.nav.toFixed(0)} |`);
  }
  console.log(rows.join('\n'));
}

// 7-2-2 audio comparison: per scenario (mean over runs) audio elements created/live, audio requests/bytes, interval ticks.
function audioCompare([before, after]) {
  const load = f => { const by = {}; for (const r of JSON.parse(fs.readFileSync(f, 'utf8')).runs) (by[r.scenario + (r.throttle > 1 ? ` (CPU x${r.throttle})` : '')] ??= []).push(r); return by; };
  const [a, b] = [before, after].map(load);
  const mean = xs => xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN, median = xs => { const s = [...xs].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
  const f = (x, d = 0) => Number.isNaN(x) ? '-' : x.toFixed(d);
  const row = rs => ({ created: mean(rs.map(r => r.audio.created)), live: mean(rs.map(r => r.audio.live)), req: mean(rs.map(r => r.audioServed.requests)), kb: mean(rs.map(r => r.audioServed.bytes / 1024)),
    tick16: mean(rs.map(r => 60 * (r.intervalTicks[16] ?? 0) / r.seconds)), cpu: mean(rs.map(r => r.cpuPercent)), script: mean(rs.map(r => 60 * r.scriptMs / r.seconds)), heap: mean(rs.map(r => r.heapAfterMB)),
    plays: mean(rs.map(r => r.audio.plays)), unloaded: mean(rs.map(r => r.audio.playedUnloaded)), p2p: median(rs.flatMap(r => r.audio.playToPlayingMs)), ws2p: median(rs.flatMap(r => r.audio.wsToPlayMs)),
    first: rs.map(r => r.audio.firstPlay ? `${r.audio.firstPlay.src}:${r.audio.firstPlay.sinceWsMs}/${r.audio.firstPlay.playingMs}${r.audio.firstPlay.loaded ? '' : '!'}` : '-').join(' '), ready: mean(rs.map(r => r.audio.readyMs.max ?? NaN)) });
  const lines = ['| scenario | elements created | live | audio req | audio KB | 16ms ticks/min | CPU % | script ms/min | heap MB | plays | played before load | play→playing ms (median) | ws→play ms (median) | first sound (ws→play/play→playing) | slowest ready ms |', '|' + '---|'.repeat(15)];
  for (const k of Object.keys(a)) { const x = row(a[k]), y = b[k] && row(b[k]); if (!y) continue;
    const c = (u, v, d = 0) => `${f(u, d)} → ${f(v, d)}`;
    lines.push(`| ${k} | ${c(x.created, y.created)} | ${c(x.live, y.live)} | ${c(x.req, y.req, 1)} | ${c(x.kb, y.kb)} | ${c(x.tick16, y.tick16)} | ${c(x.cpu, y.cpu, 2)} | ${c(x.script, y.script)} | ${c(x.heap, y.heap, 2)} | ${c(x.plays, y.plays, 1)} | ${c(x.unloaded, y.unloaded, 1)} | ${c(x.p2p, y.p2p, 1)} | ${c(x.ws2p, y.ws2p, 1)} | ${x.first} → ${y.first} | ${c(x.ready, y.ready, 1)} |`); }
  console.log(lines.join('\n'));
}

// 7-2-3 log comparison: per scenario (mean over runs) console calls/characters per minute, per accepted action and hand.
function logsCompare(files) {
  const mean = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN;
  const lines = ['| scenario | file | n | console calls/min | KB/min | calls/action | calls/hand | CPU % | script ms/min | actions/min | hands/min | top events (calls/min) |', '|' + '---|'.repeat(12)];
  for (const f of files) {
    const by = {}; for (const r of JSON.parse(fs.readFileSync(f, 'utf8')).runs) (by[r.scenario] ??= []).push(r);
    for (const [k, rs] of Object.entries(by)) {
      const pm = r => 60 / r.seconds, ev = {};
      for (const r of rs) for (const [e, v] of Object.entries(r.logs.byEvent)) ev[e] = (ev[e] ?? 0) + v.n * pm(r) / rs.length;
      const top = Object.entries(ev).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([e, n]) => `${e} ${n.toFixed(0)}`).join(', ');
      const per = (r, d) => d ? r.logs.calls / d : NaN;
      lines.push(`| ${k} | ${path.basename(f).slice(0, 24)} | ${rs.length} | ${mean(rs.map(r => r.logs.calls * pm(r))).toFixed(1)} | ${mean(rs.map(r => r.logs.chars * pm(r) / 1024)).toFixed(2)} | ${mean(rs.map(r => per(r, r.acceptedActions))).toFixed(2)} | ${mean(rs.map(r => per(r, r.completedHands))).toFixed(1)} | ${mean(rs.map(r => r.cpuPercent)).toFixed(2)} | ${mean(rs.map(r => r.scriptMs * pm(r))).toFixed(0)} | ${mean(rs.map(r => r.acceptedActions * pm(r))).toFixed(0)} | ${mean(rs.map(r => r.completedHands * pm(r))).toFixed(1)} | ${top} |`);
    }
  }
  console.log(lines.join('\n'));
}
if (args['logs-compare']) logsCompare(process.argv.slice(2).filter(a => a.endsWith('.json')));
else if (args.compare) compare(process.argv.slice(2).filter(a => a.endsWith('.json')));
else if (args['audio-compare']) audioCompare(process.argv.slice(2).filter(a => a.endsWith('.json')));
else measure().catch(e => { console.error(e); process.exitCode = 1; });
