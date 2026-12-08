// LOCAL MEASUREMENT ONLY (7-2-1 FT-BUG-029; reused by the 7-2-6 overall comparison). Client render/timer cost of
// the real App.tsx in headless Chrome against a local in-memory server. Nothing leaves 127.0.0.1.
//
//   node scripts/measure-client-render.cjs --label before [--reps 2] [--seconds 30] [--only home,game6-static]
//        [--throttle 4] [--no-throttle] [--dev] [--profiling]
//   node scripts/measure-client-render.cjs --label before --lifecycle   (timer cleanup over repeated navigation; background/foreground)
//   node scripts/measure-client-render.cjs --compare .qa-web/perf-7-2/before-*.json .qa-web/perf-7-2/after-*.json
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
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { parseArgs } = require('node:util');
if (process.env.NODE_ENV === 'production' || process.env.RAILWAY_ENVIRONMENT || process.env.CF_PAGES) throw new Error('Local measurement refuses to run in a deployed environment');
const HOST = '127.0.0.1';
const root = path.resolve(__dirname, '..'), out = path.join(root, '.qa-web/perf-7-2');
const load = (env, fallback) => require(process.env[env] ?? path.join(root, '.qa-web/node_modules', fallback));
const WebSocket = require(path.join(root, 'apps/server/node_modules/ws'));
const sleep = ms => new Promise(r => setTimeout(r, ms));

const { values: args } = parseArgs({ options: {
  label: { type: 'string', default: 'run' }, reps: { type: 'string', default: '2' }, seconds: { type: 'string', default: '30' },
  only: { type: 'string' }, throttle: { type: 'string', default: '4' }, 'no-throttle': { type: 'boolean', default: false },
  dev: { type: 'boolean', default: false }, profiling: { type: 'boolean', default: false }, compare: { type: 'boolean', default: false }, lifecycle: { type: 'boolean', default: false },
}, allowPositionals: true });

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
  const result = await build({ entryPoints: [path.join(root, 'apps/mobile/test/browser/perf-app-fixture.jsx')], bundle: true, write: false,
    plugins: [{ name: 'local-perf-fixtures', setup(b) {
      b.onResolve({ filter: /\/(authClient|serverUrl)$/ }, a => ({ path: a.path.split('/').pop(), namespace: 'perf-fixture' }));
      b.onLoad({ filter: /.*/, namespace: 'perf-fixture' }, ({ path: p }) => ({ contents: fixtures[p], loader: 'js' }));
      b.onLoad({ filter: /\.wav$/ }, a => ({ contents: `module.exports=${JSON.stringify('data:audio/wav;base64,' + fs.readFileSync(a.path).toString('base64'))};`, loader: 'js' }));
      b.onLoad({ filter: /expo-modules-core[\\/]build[\\/]ts-declarations[\\/]global\.js$/ }, () => ({ contents: '', loader: 'js' }));
    } }],
    platform: 'browser', format: 'iife', jsx: 'automatic', banner: { js: `var process={env:{NODE_ENV:"${mode}"}};` },
    define: { __DEV__: String(args.dev), 'process.env.NODE_ENV': `"${mode}"`, global: 'globalThis' },
    resolveExtensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json'],
    alias: { '@react-native/assets-registry/registry': path.join(root, 'node_modules/react-native-web/dist/modules/AssetRegistry/index.js'),
      'react-native': path.join(root, 'apps/mobile/test/browser/native-web-shim.js'), 'react-native-svg': path.join(root, 'node_modules/react-native-svg/src/ReactNativeSVG.web.ts'),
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
async function startServer(js, timing) {
  const { createAppServer } = await import(pathToFileURL(path.join(root, 'apps/server/src/http.ts')).href);
  const { attachLobby } = await import(pathToFileURL(path.join(root, 'apps/server/src/lobby.ts')).href);
  const identities = new Map(NAMES.map((u, i) => [u, { token: 'perf-' + crypto.randomBytes(24).toString('hex'), accountId: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, sessionId: `00000000-0000-4000-9000-${String(i + 1).padStart(12, '0')}` }]));
  const byToken = new Map([...identities.values()].map(v => [v.token, v]));
  const page = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Table Mate render measurement</title><style>html,body,#root{height:100%;margin:0;display:flex;flex-direction:column;background:#101C18}</style><div id="root"></div><script src="/e2e.js"></script>`;
  const server = createAppServer(() => true, async (request, response) => {
    const url = new URL(request.url, 'http://local');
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
  const throughput={actions:0,hands:0};
  const lobby = attachLobby(server, { allowedOrigins: [origin], diagnostic: () => {}, autoSeat: true, ...timing, gameTiming:e=>{if(e.event==='game_action_applied' && e.command==='act')throughput.actions++}, faultHook:p=>{if(p==='hand_settled')throughput.hands++},
    authorize: async token => { const id = byToken.get(token); return id ? { accountId: id.accountId, sessionId: id.sessionId } : null; } });
  return { origin, identities, throughput, close: () => { lobby.close(); server.close(); } };
}

class Bot {
  constructor(srv, name) {
    this.name = name; this.token = srv.identities.get(name).token; this.room = null; this.id = null; this.acting = true; this.acted = new Set();
    this.socket = new WebSocket(srv.origin.replace('http', 'ws') + '/lobby', { origin: srv.origin });
    this.opened = new Promise((resolve, reject) => { this.socket.once('open', resolve); this.socket.once('error', reject); });
    this.socket.on('message', data => {
      const m = JSON.parse(String(data));
      if (m.type === 'joined') this.id = m.playerId;
      if (m.type === 'joined' || m.type === 'room') { this.room = m.room; this.maybeAct(); }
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
const hasText = text => `() => document.body.innerText.includes(${JSON.stringify(text)})`;

async function openPage(browser, srv, name, extra = {}, urlPath = '/') {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route('**/*', r => new URL(r.request().url()).origin === srv.origin ? r.continue() : r.abort());
  const id = srv.identities.get(name);
  const friends = ['B', 'C', 'D'].map((n, i) => ({ id: 'f' + i, other_id: srv.identities.get(n).accountId, display_name: '친구' + n, status: 'accepted', incoming: false, created_at: '2026-12-01T00:00:00Z' }));
  await ctx.addInitScript(identity => { window.__friendsTableE2E = identity; }, { accountId: id.accountId, token: id.token, name: '플레이어' + name, friends, ...extra });
  await ctx.addInitScript(instrument);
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
async function homePage(c) { const p = await openPage(c.browser, c.srv, 'A'); await p.page.getByText('우리 방 만들기').waitFor(); return p; }
async function friendsPage(c) { const p = await homePage(c); await p.page.getByRole('button', { name: '친구', exact: true }).click(); p.latencyMs = await p.page.evaluate(`window.__latency(${hasText('친구C')})`); return p; }
const SCENARIOS = {
  login: { screen: 'account entry (nickname setup)', async run(c) { const p = await openPage(c.browser, c.srv, 'A', { setup: true }); await p.page.getByLabel('닉네임').first().waitFor(); return p; } },
  home: { screen: 'home', run: homePage },
  friends: { screen: 'friends list', run: friendsPage },
  stats: { screen: 'friend records', async run(c) { const p = await friendsPage(c); await p.page.getByRole('button', { name: '전적', exact: true }).first().click(); p.latencyMs = await p.page.evaluate(`window.__latency(${hasText('함께한 기록')})`); await p.page.getByText('42').first().waitFor().catch(() => {}); return p; } },
  profile: { screen: 'profile', async run(c) { const p = await homePage(c); await p.page.getByRole('button', { name: '내 프로필', exact: true }).click(); p.latencyMs = await p.page.evaluate(`window.__latency(${hasText('PERFAB234567')})`); return p; } },
  'room-settings': { screen: 'room creation + settings editor', async run(c) { const p = await homePage(c); await p.page.getByText(/^방 설정 ›/).click(); p.latencyMs = await p.page.evaluate(`window.__latency(() => document.querySelectorAll('input').length > 2)`); return p; } },
  lobby: { screen: 'waiting room (host, seated)', async run(c) { const p = await homePage(c); await p.page.getByText('우리 방 만들기').click(); p.latencyMs = await p.page.evaluate(`window.__latency(${hasText('홀덤 시작')})`); return p; } },
};
// Game scenarios: a bot host creates the room, bots fill the seats, A joins through the invite link.
for (const [n, spectator] of [[2, false], [6, false], [10, false], [6, true]]) for (const mode of ['static', 'active']) {
  const name = `${spectator ? 'spectator' : 'game'}${n}-${mode}`;
  SCENARIOS[name] = { screen: `${spectator ? `spectator, ${n} seated bots` : `${n}-player game`} (${mode === 'static' ? 'waiting: A\'s turn, nobody acts' : 'bots act after 300 ms, A checks/calls; reveals and settlements included'})`, game: { n, spectator, mode },
    async run(c) {
      const seatedBots = spectator ? n : n - 1;
      const host = new Bot(c.srv, 'B'); c.bots.push(host); await host.opened;
      host.send({ type: 'create', nickname: '봇B', game: 'holdem', maxPlayers: n });
      const code = (await host.until(r => r?.code, 'create')).code;
      for (let i = 1; i < seatedBots; i++) { const bot = new Bot(c.srv, NAMES[i + 1]); c.bots.push(bot); await bot.opened; bot.send({ type: 'join', code, nickname: '봇' + NAMES[i + 1] }); }
      await host.until(r => r.players.length === seatedBots, 'bots joined');
      const p = await openPage(c.browser, c.srv, 'A', {}, '/join/' + code);
      await host.until(r => r.players.length === seatedBots + 1, 'A joined');
      host.send({ type: 'startHand', previousHandId: null });
      await host.until(r => !!r.holdem, 'hand');
      const aId = host.room.players.find(x => x.nickname === '플레이어A').id;
      if (mode === 'static') {
        if (spectator) for (const b of c.bots) b.acting = false;
        else { await host.until(r => r.holdem?.actorId === aId, 'A to act', 20000); for (const b of c.bots) b.acting = false; }
      }
      await p.page.getByTestId('web-game').waitFor();
      p.aId = aId;
      return p;
    } };
}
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
  const c = { browser, srv: null, bots: [] };
  const { js } = BUNDLE;
  c.srv = await startServer(js, timing);
  let p;
  try {
    p = await def.run(c);
    if (throttle > 1) await p.cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
    await sleep(3000);
    const throughputBefore={...c.srv.throughput};
    const result = await sample(p, seconds, game?.mode === 'active' && !game.spectator ? stop => playA(p, stop) : undefined);
    result.processedActions=c.srv.throughput.actions-throughputBefore.actions;result.completedHands=c.srv.throughput.hands-throughputBefore.hands;
    return { scenario: name, screen: def.screen, throttle, ...(p.latencyMs !== undefined ? { navigationLatencyMs: +p.latencyMs.toFixed(1) } : {}), ...result, pageErrors: p.errors };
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
  const timers = p => p.page.evaluate(() => window.__perfTimers());
  const home = p => p.page.getByText('우리 방 만들기').waitFor({ timeout: 10000 });
  const button = (p, name) => p.page.getByRole('button', { name, exact: true });
  const confirmLeave = async (p, open) => {
    const before = await p.page.getByText('방 나가기', { exact: true }).count();
    await open();
    for (const end = Date.now() + 5000; await p.page.getByText('방 나가기', { exact: true }).count() <= before && Date.now() < end;) await sleep(50);
    await p.page.getByText('방 나가기', { exact: true }).last().click();
    await home(p);
  };
  const step = async (name, fn) => { try { result.navigation[name] = await fn(); } catch (e) { result.navigation[name] = { error: String(e.message ?? e).slice(0, 300) }; } };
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
          await p.page.getByText('우리 방 만들기').click(); await p.page.getByText('홀덤 시작').waitFor();
          await sleep(500); inRoom.push((await timers(p)).intervals);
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
          await p.page.getByLabel('초대 코드').fill(code); await p.page.getByText('친구 방 입장하기').click();
          await p.page.getByTestId('web-game').waitFor({ timeout: 15000 });
          await sleep(1500); inGame.push((await timers(p)).intervals);
          await confirmLeave(p, () => p.page.getByTestId('game-leave').click());
        }
        await sleep(500); return { inGame, after: await timers(p) };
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
    } finally { await p?.ctx.close().catch(() => {}); for (const b of c.bots) b.close(); c.srv.close(); }
  }
  return result;
}

let BUNDLE;
async function measure() {
  const { chromium } = load('PLAYWRIGHT_PATH', 'playwright');
  BUNDLE = await bundle();
  if (BUNDLE.missing.length) console.warn('render counters not injected (name not found):', BUNDLE.missing.join(', '));
  const names = args.only ? args.only.split(',') : Object.keys(SCENARIOS);
  const throttled = args['no-throttle'] ? [] : ['game6-active'].filter(n => names.includes(n));
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome' });
  const report = { label: args.label, started: new Date().toISOString(), browser: browser.version(), node: process.version, platform: `${process.platform} ${process.arch}`,
    build: args.dev ? 'development (esbuild)' : args.profiling ? 'production + React profiling build (esbuild)' : 'production React (esbuild, not minified)',
    viewport: '390x844', seconds: Number(args.seconds), reps: Number(args.reps), missingCounters: BUNDLE.missing, runs: [] };
  try {
    if (args.lifecycle) { report.lifecycle = await lifecycle(browser); console.log(JSON.stringify(report.lifecycle, null, 1)); report.reps = 0; }
    for (let rep = 1; rep <= report.reps; rep++) {
      for (const name of names.filter(n=>n!=='game6-active')) { const r = await runScenario(browser, name, report.seconds, 1); r.rep = rep; report.runs.push(r); console.log(line(r)); }
      if (rep === 1) for (const name of throttled) { const r = await runScenario(browser, name, report.seconds, Number(args.throttle)); r.rep = rep; report.runs.push(r); console.log(line(r)); }
    }
  } finally { await browser.close(); }
  fs.mkdirSync(out, { recursive: true });
  const file = path.join(out, `${args.label}-${report.started.replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(file, JSON.stringify(report, null, 2));
  console.log('saved', path.relative(root, file));
}
function line(r) {
  const R = r.renders;
  return `${r.scenario.padEnd(18)} x${r.throttle} ${String(r.seconds).padStart(5)}s Screens=${R.Screens ?? 0} Game=${R.GameScreen ?? 0} Table=${R.PokerTable ?? 0} Seat=${R.Seat ?? 0} commits=${r.commits} cpu=${r.cpuPercent}% script=${r.scriptMs}ms heap=${r.heapAfterMB}MB timers=${JSON.stringify(r.timersAtEnd.intervals)}/${r.timersAtEnd.timeouts}/${r.timersAtEnd.framesPending}${r.navigationLatencyMs !== undefined ? ' nav=' + r.navigationLatencyMs + 'ms' : ''}${r.actionLatencyMs ? ' act=' + JSON.stringify(r.actionLatencyMs.slice(0, 6)) : ''}${r.pageErrors.length ? ' ERR=' + r.pageErrors.length : ''}`;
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

if (args.compare) compare(process.argv.slice(2).filter(a => a.endsWith('.json')));
else measure().catch(e => { console.error(e); process.exitCode = 1; });
