// 7-3-1 FT-BUG-033 representative App check (LOCAL ONLY). Real web app code path bundled from
// apps/mobile/test/browser/game-e2e-fixture.jsx (useRoom -> RoomClient -> WebSocket -> Lobby/Game screens), served next to a
// local in-memory lobby on 127.0.0.1, in headless Chrome. Only `authClient` (getSession/refreshSession) and `serverUrl`
// are replaced inside this bundle, the same way scripts/test-seat-e2e.cjs does it; the lobby's authorize is a local
// table of per-run test tokens that answers like accountSessionVerifier ({rejected} / identity).
// Usage (repo root): node docs/verification/7-3-1/scripts/app-auth-recovery.cjs
// Output: docs/verification/7-3-1/results/after-fix/app-auth-recovery.json (no tokens, ids or cards).
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');
if (process.env.NODE_ENV === 'production' || process.env.RAILWAY_ENVIRONMENT || process.env.CF_PAGES) throw new Error('Local harness refuses to run in a deployed environment');
const root = path.resolve(__dirname, '../../../..'), HOST = '127.0.0.1';
const load = (env, fallback) => require(process.env[env] ?? path.join(root, '.qa-web/node_modules', fallback));
const { build } = load('ESBUILD_PATH', 'esbuild');
const { chromium } = load('PLAYWRIGHT_PATH', 'playwright');
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function bundle() {
  // getSession returns the page's current token; refreshSession asks the page's test hook for the next one
  // (or fails, when the scenario says so). Supabase itself is never contacted.
  const fixtures = {
    authClient: `const id = window.__friendsTableE2E;
export const authConfigured = true;
const session = () => id ? { user: { id: id.accountId }, access_token: id.token } : null;
export const authClient = { auth: {
  getSession: async () => ({ data: { session: session() }, error: null }),
  refreshSession: async () => { id.refreshCalls = (id.refreshCalls ?? 0) + 1; await new Promise(r => setTimeout(r, id.refreshDelayMs ?? 0));
    if (id.refreshFails) return { data: { session: null, user: null }, error: { name: 'AuthApiError' } };
    if (id.nextToken) { id.token = id.nextToken; id.nextToken = null; }
    return { data: { session: session(), user: session()?.user ?? null }, error: null }; },
} };`,
    serverUrl: `export const getServerUrl = () => 'ws://' + location.host + '/lobby';`,
  };
  const result = await build({ entryPoints: [path.join(root, 'apps/mobile/test/browser/game-e2e-fixture.jsx')], bundle: true, write: false,
    plugins: [{ name: 'local-e2e-fixtures', setup(b) {
      b.onResolve({ filter: /\/(authClient|serverUrl)$/ }, args => ({ path: args.path.split('/').pop(), namespace: 'e2e-fixture' }));
      b.onLoad({ filter: /.*/, namespace: 'e2e-fixture' }, ({ path: p }) => ({ contents: fixtures[p], loader: 'js' }));
      b.onLoad({ filter: /\.wav$/ }, args => ({ contents: `module.exports=${JSON.stringify('data:audio/wav;base64,' + fs.readFileSync(args.path).toString('base64'))};`, loader: 'js' }));
      b.onLoad({ filter: /expo-modules-core[\\/]build[\\/]ts-declarations[\\/]global\.js$/ }, () => ({ contents: '', loader: 'js' }));
    } }],
    platform: 'browser', format: 'iife', jsx: 'automatic', banner: { js: 'var process={env:{NODE_ENV:"production"}};' },
    define: { __DEV__: 'false', 'process.env.NODE_ENV': '"production"', global: 'globalThis' },
    resolveExtensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json'],
    alias: { '@react-native/assets-registry/registry': path.join(root, 'node_modules/react-native-web/dist/modules/AssetRegistry/index.js'),
      'react-native': path.join(root, 'apps/mobile/test/browser/native-web-shim.js'), 'react-native-svg': path.join(root, 'node_modules/react-native-svg/src/ReactNativeSVG.web.ts') },
    loader: { '.png': 'dataurl', '.jpg': 'dataurl' }, logLevel: 'error' });
  return result.outputFiles[0].text;
}

async function startServer(js) {
  const { createAppServer } = await import(pathToFileURL(path.join(root, 'apps/server/src/http.ts')).href);
  const { attachLobby } = await import(pathToFileURL(path.join(root, 'apps/server/src/lobby.ts')).href);
  const token = () => 'e2e-' + crypto.randomBytes(24).toString('hex');
  const users = { A: { accountId: '00000000-0000-4000-8000-000000000001', sessionId: '00000000-0000-4000-9000-000000000001' },
    B: { accountId: '00000000-0000-4000-8000-000000000002', sessionId: '00000000-0000-4000-9000-000000000002' } };
  const valid = new Map(), refused = new Set();
  const issue = user => { const t = token(); valid.set(t, users[user]); return t; };
  const pages = { A: issue('A'), B: issue('B') };
  const server = createAppServer(() => true, async (request, response) => {
    const url = new URL(request.url, 'http://local');
    if (url.pathname === '/e2e.js') { response.setHeader('Content-Type', 'text/javascript'); response.end(js); return true; }
    const user = url.searchParams.get('user');
    if (url.pathname === '/' && users[user]) {
      response.setHeader('Content-Type', 'text/html; charset=utf-8');
      response.end(`<!doctype html><meta charset="utf-8"><title>Auth ${user}</title><style>html,body,#root{height:100%;margin:0;display:flex;flex-direction:column;background:#101C18}</style>
<script>window.__friendsTableE2E=${JSON.stringify({ accountId: users[user].accountId, token: pages[user] })};</script><div id="root"></div><script src="/e2e.js"></script>`);
      return true;
    }
    return false;
  }, []);
  await new Promise(r => server.listen(0, HOST, r));
  const origin = `http://${HOST}:${server.address().port}`;
  const lobby = attachLobby(server, { allowedOrigins: [origin], diagnostic: () => {}, nextHandMs: 60_000, autoSeat: true,
    authorize: async t => refused.has(t) ? { rejected: 'invalid' } : valid.get(t) ?? { rejected: 'session_ended' } });
  return { origin, issue, refuse: t => refused.add(t), close: () => { lobby.close(); server.close(); } };
}

const state = page => page.evaluate(() => {
  const r = window.e2e?.room, room = r?.room, id = window.__friendsTableE2E;
  return { status: r?.status, playerId: r?.playerId, error: r?.error ?? null, refreshCalls: id?.refreshCalls ?? 0,
    players: (room?.players ?? []).map(p => ({ nickname: p.nickname, seat: p.seat, stack: p.stack, connected: p.connected, held: p.seatHeldUntil != null })) };
});
const until = async (page, pred, what, ms = 20_000) => {
  const end = Date.now() + ms;
  for (;;) { const s = await state(page); if (pred(s)) return s; if (Date.now() > end) throw new Error('timeout: ' + what + ' ' + JSON.stringify({ ...s, playerId: undefined })); await sleep(50); }
};
const pageToken = page => page.evaluate(() => window.__friendsTableE2E.token);

module.exports = { bundle, startServer, state, until, pageToken, sleep };

if (require.main === module) (async () => {
  const outDir = path.join(root, 'docs/verification/7-3-1/results/after-fix');
  fs.mkdirSync(outDir, { recursive: true });
  const js = await bundle();
  const results = [], errors = [];
  for (const scenario of ['refresh_ok', 'refresh_fails']) {
    const srv = await startServer(js);
    const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome' });
    try {
      const open = async user => { const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
        page.on('pageerror', e => errors.push(`${scenario}/${user}: ${e.message.slice(0, 120)}`)); await page.goto(`${srv.origin}/?user=${user}`); return page; };
      const A = await open('A'), B = await open('B');
      await until(A, s => s.status === 'idle', 'A idle'); await until(B, s => s.status === 'idle', 'B idle');
      await A.evaluate(() => window.e2e.enter({ type: 'create', game: 'holdem', nickname: '방장' }));
      const a = await until(A, s => s.status === 'connected', 'A connected');
      const code = await A.evaluate(() => window.e2e.room.room.code);
      await B.evaluate(c => window.e2e.enter({ type: 'join', code: c, nickname: '민수' }), code);
      const before = (await until(A, s => s.players.length === 2 && s.players.every(p => p.connected), 'both in')).players.find(p => p.nickname === '민수');
      const bId = (await state(B)).playerId;
      // The server refuses B's current token from now on (as a 401 would); the next heartbeat (5 s) meets it.
      srv.refuse(await pageToken(B));
      if (scenario === 'refresh_ok') { const next = srv.issue('B'); await B.evaluate(t => { window.__friendsTableE2E.nextToken = t; window.__friendsTableE2E.refreshDelayMs = 1500; }, next); }
      else await B.evaluate(() => { window.__friendsTableE2E.refreshFails = true; window.__friendsTableE2E.refreshDelayMs = 1500; });
      const away = (await until(A, s => s.players.find(p => p.nickname === '민수')?.connected === false, 'A sees B offline')).players.find(p => p.nickname === '민수');
      let b, ui;
      if (scenario === 'refresh_ok') {
        b = await until(B, s => s.status === 'connected' && s.refreshCalls === 1, 'B back');
        await until(A, s => s.players.find(p => p.nickname === '민수')?.connected === true, 'A sees B back');
      } else {
        b = await until(B, s => s.status === 'error', 'B stops');
        await sleep(1500);
        b = await state(B);
        ui = await B.getByText('로그인이 만료됐어요. 다시 로그인해 주세요.').count();
      }
      const seenAfter = (await state(A)).players.find(p => p.nickname === '민수');
      const r = { scenario, before: { seat: before.seat, stack: before.stack }, whileRefused: { seat: away.seat, held: away.held, connected: away.connected },
        client: { status: b.status, samePlayer: b.playerId === bId, refreshCalls: b.refreshCalls, error: b.error, errorShownOnScreen: ui ?? null },
        othersSee: { seat: seenAfter.seat, stack: seenAfter.stack, connected: seenAfter.connected, held: seenAfter.held }, hostStillConnected: a.status === 'connected' };
      const ok = scenario === 'refresh_ok'
        ? r.client.samePlayer && r.client.refreshCalls === 1 && r.othersSee.seat === before.seat && r.othersSee.stack === before.stack && r.othersSee.connected && r.whileRefused.held
        : r.client.status === 'error' && r.client.refreshCalls === 1 && ui > 0 && !/다른 기기/.test(r.client.error ?? '') && r.othersSee.seat === before.seat && r.othersSee.held;
      results.push({ ...r, ok });
      console.log(scenario, ok ? 'PASS' : 'FAIL', JSON.stringify(r));
    } finally { await browser.close(); srv.close(); }
  }
  const file = path.join(outDir, 'app-auth-recovery.json');
  fs.writeFileSync(file, JSON.stringify({ generatedBy: 'app-auth-recovery.cjs', note: 'local headless Chrome, test tokens only', pageErrors: errors, results }, null, 2) + '\n');
  if (errors.length) console.log('page errors:', errors);
  process.exitCode = results.every(r => r.ok) && !errors.length ? 0 : 1;
})().catch(e => { console.error(e); process.exitCode = 1; });
