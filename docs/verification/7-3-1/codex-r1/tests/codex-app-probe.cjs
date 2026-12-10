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


(async()=>{
 const js=await bundle(),results=[];
 for(const scenario of ['retry_button','leave_button']){
 const srv=await startServer(js),browser=await chromium.launch({headless:true,channel:'chrome'});
 try{
 const ctx=await browser.newContext({viewport:{width:390,height:844}}),A=await ctx.newPage();
 const other=await browser.newContext({viewport:{width:390,height:844}}),B=await other.newPage();
 await A.goto(srv.origin+'/?user=A');await B.goto(srv.origin+'/?user=B');
 await until(A,s=>s.status==='idle','idle A');await until(B,s=>s.status==='idle','idle B');
 await A.evaluate(()=>window.e2e.enter({type:'create',game:'holdem',nickname:'방장'}));await until(A,s=>s.status==='connected','created');
 const code=await A.evaluate(()=>window.e2e.room.room.code);await B.evaluate(code=>window.e2e.enter({type:'join',code,nickname:'민수'}),code);
 await until(B,s=>s.status==='connected','joined');
 if(scenario==='leave_button'){await A.evaluate(()=>window.e2e.room.startHand());await A.waitForSelector('[data-testid="game-leave"]');await B.waitForSelector('[data-testid="game-leave"]');}
 const token=srv.issue('B');await B.evaluate(token=>{window.__friendsTableE2E.nextToken=token;window.__friendsTableE2E.refreshDelayMs=4000;},token);
 srv.refuse(await pageToken(B));await until(B,s=>s.status==='reconnecting'&&s.refreshCalls===1,'refresh pending');
 if(scenario==='retry_button')await B.getByText('연결 재시도',{exact:true}).click();else await B.getByTestId('game-leave').click();
 await sleep(17000);const observed=await state(B);
 const destination=path.join(root,'..','evidence',scenario+'.png');await B.screenshot({path:destination});
 results.push({scenario,after17000ms:observed,stuck:observed.status==='reconnecting'});
 console.log(JSON.stringify(results.at(-1)));
 }finally{await browser.close();srv.close();}}
 fs.writeFileSync(path.join(root,'..','evidence','app-independent.json'),JSON.stringify(results,null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
