// LOCAL BROWSER E2E ONLY (9-1 friend presence and direct game invites). Real App.tsx in Chrome against a local
// 127.0.0.1 game server (the production lobby with `authorize` + `friends`). No Supabase / Railway / Cloudflare:
// `authClient` is a local stand-in whose friend RPCs read a per-run in-memory friend table on this server, and
// `serverUrl` points at the local server; both are replaced only inside this script's esbuild bundle.
//
//   node scripts/test-friends-9-1-e2e.cjs                 automated multi-account run + captures (docs/verification/9-1/)
//   node scripts/test-friends-9-1-e2e.cjs --serve [--port 8191] [--ttl 60000]
//        user test: A, B, C are mutual friends, D has a pending request to A, E is a stranger. Open
//        http://127.0.0.1:8191/?user=A (B, C, D, E) in tabs of one browser (each tab keeps its own storage).
//        http://127.0.0.1:8191/admin/unfriend?a=A&b=B  removes a friendship; /admin/befriend?a=A&b=B restores it.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), http = require('node:http');
const { pathToFileURL } = require('node:url');
const { parseArgs } = require('node:util');
if (process.env.NODE_ENV === 'production' || process.env.RAILWAY_ENVIRONMENT || process.env.CF_PAGES) throw new Error('Local E2E harness refuses to run in a deployed environment');
const HOST = '127.0.0.1';
const root = path.resolve(__dirname, '..');
const load = (env, fallback) => require(process.env[env] ?? path.join(root, '.qa-web/node_modules', fallback));
const { values: args } = parseArgs({ options: { serve: { type: 'boolean', default: false }, port: { type: 'string' }, ttl: { type: 'string' }, out: { type: 'string' } } });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const USERS = ['A', 'B', 'C', 'D', 'E'];
const NAMES = { A: '에이스', B: '비숍', C: '체크', D: '딜러', E: '이븐' };

async function bundle() {
  const { build } = load('ESBUILD_PATH', 'esbuild');
  const fixtures = {
    // One account per page; profile fixed; friend RPCs answered by this harness's in-memory table (with the token).
    authClient: `const id = window.__friendsTableE2E;
export const authConfigured = true;
const session = id ? { user: { id: id.accountId }, access_token: id.token } : null;
const profile = id ? { id: id.accountId, display_name: id.name, friend_code: id.code, nickname_setup_complete: true } : null;
const ok = data => Promise.resolve({ data, error: null });
const query = () => { const q = { select: () => q, eq: () => q, update: v => { if (profile) Object.assign(profile, v); return q; }, single: () => ok(profile) }; return q; };
const call = (name, body) => fetch('/e2e/rpc/' + name, { method: 'POST', headers: { authorization: 'Bearer ' + id.token, 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) })
  .then(r => r.json()).then(data => ({ data, error: null }), () => ({ data: null, error: { message: 'NETWORK' } }));
export const authClient = {
  auth: { getSession: () => ok({ session }), refreshSession: () => ok({ session }), signInAnonymously: () => ok({ session }), startAutoRefresh() {}, stopAutoRefresh() {},
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
  rpc: (name, body) => name === 'current_account_session' ? ok(id?.accountId ?? null) : call(name, body),
  from: () => query(),
};
export const accountStorage = { getItem: async k => localStorage.getItem(k), setItem: async (k, v) => localStorage.setItem(k, v), removeItem: async k => localStorage.removeItem(k), prepare: async () => {} };
export const prepareAccountStorage = async () => {};`,
    serverUrl: `export const getServerUrl = () => 'ws://' + location.host + '/lobby';`,
  };
  const result = await build({ entryPoints: [path.join(root, 'apps/mobile/test/browser/perf-app-fixture.jsx')], bundle: true, write: false,
    plugins: [{ name: 'local-9-1-fixtures', setup(b) {
      b.onResolve({ filter: /\/(authClient|serverUrl)$/ }, a => ({ path: a.path.split('/').pop(), namespace: 'e2e-9-1' }));
      b.onLoad({ filter: /.*/, namespace: 'e2e-9-1' }, ({ path: p }) => ({ contents: fixtures[p], loader: 'js' }));
      b.onLoad({ filter: /\.wav$/ }, a => ({ contents: `module.exports=${JSON.stringify('data:audio/wav;base64,' + fs.readFileSync(a.path).toString('base64'))};`, loader: 'js' }));
      b.onLoad({ filter: /expo-modules-core[\\/]build[\\/]ts-declarations[\\/]global\.js$/ }, () => ({ contents: '', loader: 'js' }));
    } }],
    platform: 'browser', format: 'iife', jsx: 'automatic', banner: { js: 'var process={env:{NODE_ENV:"production"}};' },
    define: { __DEV__: 'false', 'process.env.NODE_ENV': '"production"', global: 'globalThis' },
    resolveExtensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json'],
    alias: { '@react-native/assets-registry/registry': path.join(root, 'node_modules/react-native-web/dist/modules/AssetRegistry/index.js'),
      'react-native': path.join(root, 'apps/mobile/test/browser/native-web-shim.js'), 'react-native-svg': path.join(root, 'node_modules/react-native-svg/src/ReactNativeSVG.web.ts') },
    loader: { '.png': 'dataurl', '.jpg': 'dataurl', '.otf': 'dataurl', '.ttf': 'dataurl', '.woff': 'dataurl', '.woff2': 'dataurl' }, logLevel: 'error' });
  return result.outputFiles[0].text;
}
function fontFaces() {
  const dir = path.join(root, 'apps/mobile/assets/fonts'), HANGUL = 'U+1100-11FF, U+3000-303F, U+3130-318F, U+AC00-D7A3, U+FF01-FF5E';
  const face = (family, weight, file, type, range) => `@font-face{font-family:"${family}";src:url(data:font/${type};base64,${fs.readFileSync(path.join(dir, file)).toString('base64')});font-weight:${weight};font-style:normal;${range ? `unicode-range:${range};` : ''}}`;
  return [face('TM Inter', 400, 'TMInter-Regular.otf', 'otf'), face('TM Inter', 700, 'TMInter-Bold.otf', 'otf'),
    face('TM Sans KR', 400, 'TMSansKR-Regular.woff', 'woff', HANGUL), face('TM Sans KR', 700, 'TMSansKR-Bold.woff', 'woff', HANGUL)].join('');
}
/** In the page before the app: localStorage → a per-user view, so tabs of one browser keep separate accounts' storage. */
function perUserStorage(user) {
  const real = window.localStorage, prefix = 'tm-9-1.' + user + '.';
  const keys = () => { const r = []; for (let i = 0; i < real.length; i++) { const k = real.key(i); if (k && k.startsWith(prefix)) r.push(k.slice(prefix.length)); } return r; };
  const view = { getItem: k => real.getItem(prefix + k), setItem: (k, v) => real.setItem(prefix + k, String(v)), removeItem: k => real.removeItem(prefix + k),
    clear: () => keys().forEach(k => real.removeItem(prefix + k)), key: i => keys()[i] ?? null, get length() { return keys().length; } };
  Object.defineProperty(window, 'localStorage', { configurable: true, get: () => view });
}

async function startServer(js, port = 0, inviteTtlMs) {
  const { attachLobby } = await import(pathToFileURL(path.join(root, 'apps/server/src/lobby.ts')).href);
  const pad = n => String(n).padStart(12, '0');
  const ids = new Map(USERS.map((u, i) => [u, { user: u, token: 'e2e91-' + crypto.randomBytes(24).toString('hex'), accountId: `00000000-0000-4000-8000-${pad(i + 1)}`, sessionId: `00000000-0000-4000-9000-${pad(i + 1)}`,
    name: NAMES[u], code: 'E2E9' + u.repeat(8) }]));
  const byToken = new Map([...ids.values()].map(v => [v.token, v]));
  const byAccount = new Map([...ids.values()].map(v => [v.accountId, v]));
  // Friend table (as public.friendships): id, requester, addressee, status.
  const rows = [];
  const pair = (a, b, status = 'accepted') => { const x = ids.get(a).accountId, y = ids.get(b).accountId; if (!rows.some(r => (r.r === x && r.a === y) || (r.r === y && r.a === x))) rows.push({ id: crypto.randomUUID(), r: x, a: y, status, at: new Date().toISOString() }); };
  const unpair = (a, b) => { const x = ids.get(a).accountId, y = ids.get(b).accountId; const i = rows.findIndex(r => (r.r === x && r.a === y) || (r.r === y && r.a === x)); if (i >= 0) rows.splice(i, 1); };
  pair('A', 'B'); pair('A', 'C'); pair('B', 'C'); pair('D', 'A', 'pending');
  const listFriends = me => rows.filter(r => r.r === me || r.a === me).map(r => { const other = r.r === me ? r.a : r.r;
    return { id: r.id, other_id: other, display_name: byAccount.get(other).name, status: r.status, incoming: r.a === me, created_at: r.at }; });
  let friendsDown = false;
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, 'http://local');
    const user = url.searchParams.get('user');
    if (url.pathname === '/' && ids.has(user)) {
      const id = ids.get(user);
      response.setHeader('Content-Type', 'text/html; charset=utf-8'); response.setHeader('Cache-Control', 'no-store');
      response.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>9-1 ${user} · ${id.name}</title><style>${fontFaces()}html,body,#root{height:100%;margin:0;display:flex;flex-direction:column;background:#151719}</style>
<div id="root"></div><script>window.__friendsTableE2E=${JSON.stringify({ accountId: id.accountId, token: id.token, name: id.name, code: id.code })};(${perUserStorage})(${JSON.stringify(user)});</script><script src="/app.js"></script>`);
      return;
    }
    if (url.pathname === '/app.js') { response.setHeader('Content-Type', 'text/javascript'); response.setHeader('Cache-Control', 'no-store'); response.end(js); return; }
    if (url.pathname.startsWith('/e2e/rpc/') && request.method === 'POST') {
      const id = byToken.get(String(request.headers.authorization ?? '').replace(/^Bearer /, ''));
      let body = ''; request.on('data', c => { body += c; }); request.on('end', () => {
        response.setHeader('Content-Type', 'application/json');
        if (!id) { response.statusCode = 401; response.end('null'); return; }
        const name = url.pathname.slice('/e2e/rpc/'.length), input = body ? JSON.parse(body) : {};
        if (name === 'list_friends') { response.end(JSON.stringify(listFriends(id.accountId))); return; }
        if (name === 'remove_friend' || name === 'respond_friend') {
          const i = rows.findIndex(r => r.id === input.request_id && (r.r === id.accountId || r.a === id.accountId));
          if (i >= 0) { if (name === 'respond_friend' && input.accept_request) rows[i].status = 'accepted'; else rows.splice(i, 1); }
          response.end('"ok"'); return;
        }
        response.end('null');
      });
      return;
    }
    if (url.pathname.startsWith('/admin/') && args.serve) {
      const a = url.searchParams.get('a'), b = url.searchParams.get('b');
      if (ids.has(a) && ids.has(b)) { if (url.pathname === '/admin/unfriend') unpair(a, b); else if (url.pathname === '/admin/befriend') pair(a, b); }
      response.end('ok'); return;
    }
    response.statusCode = 404; response.end();
  });
  await new Promise(r => server.listen(port, HOST, r));
  const origin = `http://${HOST}:${server.address().port}`;
  const lobby = attachLobby(server, { allowedOrigins: [origin], diagnostic: () => {}, inviteTtlMs,
    authorize: async token => { const id = byToken.get(token); return id ? { accountId: id.accountId, sessionId: id.sessionId } : null; },
    // Same contract as the production friendDirectory: accepted friends of the token's own account; throws when down.
    friends: async token => { if (friendsDown) throw new Error('down'); const id = byToken.get(token); if (!id) throw new Error('unknown');
      return listFriends(id.accountId).filter(r => r.status === 'accepted').map(r => r.other_id); } });
  return { origin, ids, lobby, unpair, pair, setFriendsDown: v => { friendsDown = v; }, close: () => { lobby.close(); server.close(); } };
}

async function run() {
  const { chromium } = load('PLAYWRIGHT_PATH', 'playwright');
  const out = args.out ?? path.join(root, 'docs/verification/9-1');
  fs.mkdirSync(path.join(out, 'captures'), { recursive: true });
  const js = await bundle();
  const srv = await startServer(js, 0, Number(args.ttl ?? 6000));
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome' });
  const results = [], errors = [];
  const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
  const open = async (user, viewport = { width: 390, height: 844 }) => {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(`${user}: ${e.message}`));
    await page.goto(`${srv.origin}/?user=${user}`);
    await page.getByText('친구', { exact: true }).first().waitFor({ timeout: 20000 });
    return page;
  };
  const statusOf = async (page, name) => {
    const row = page.locator('div').filter({ has: page.getByText(name, { exact: true }) }).filter({ has: page.getByTestId('friend-status') }).last();
    return (await row.getByTestId('friend-status').getAttribute('aria-label').catch(() => null));
  };
  const waitStatus = async (page, name, label, ms = 8000) => {
    const end = Date.now() + ms; let last;
    while (Date.now() < end) { last = await statusOf(page, name); if (last === label) return true; await sleep(100); }
    return last;
  };
  const shot = (page, name) => page.screenshot({ path: path.join(out, 'captures', name + '.png') });
  const createRoom = async page => {
    await page.getByRole('button', { name: /방 만들기/ }).first().click();
    const create = page.getByRole('button', { name: /^(방 만들기|만들기)$/ });
    if (await create.count()) await create.last().click().catch(() => {});
    await page.getByTestId('side-menu-toggle').waitFor({ timeout: 15000 });
  };
  try {
    // 1. Presence: A watches the friends screen; B and C come online; D (pending) and E (stranger) are never shown.
    const A = await open('A');
    await A.getByRole('button', { name: '친구', exact: true }).click();
    await A.getByTestId('friends-list').waitFor();
    check('A: B offline before B signs in', await waitStatus(A, NAMES.B, '오프라인') === true);
    const B = await open('B'), C = await open('C'), D = await open('D'), E = await open('E');
    check('A: B online after sign-in', await waitStatus(A, NAMES.B, '온라인') === true);
    check('A: C online after sign-in', await waitStatus(A, NAMES.C, '온라인') === true);
    check('A: pending D and stranger E not in the friends list', !(await A.getByText(NAMES.E, { exact: true }).count()) && !(await A.getByTestId('friend-status').filter({ hasText: NAMES.D }).count()));
    await shot(A, 'friends-390');
    // 2. B creates a room → playing for A; leaving → online.
    await createRoom(B);
    check('A: B playing after B enters a room', await waitStatus(A, NAMES.B, '게임 중') === true);
    // 3. Invites from B's room menu: C online → invite enabled; A (on the friends screen, online) too.
    await B.getByTestId('lobby-friend-invite').click();
    await B.getByTestId('friend-invite-list').waitFor();
    await shot(B, 'invite-menu-390');
    const inviteC = B.getByRole('button', { name: `${NAMES.C} 게임 초대` });
    check('B: C invite button enabled (online)', await inviteC.isEnabled());
    await inviteC.click(); await inviteC.click({ timeout: 1000 }).catch(() => {}); // double click
    await C.getByTestId('game-invite-dialog').waitFor({ timeout: 8000 });
    check('C: invite card shows the sender', await C.getByTestId('game-invite-dialog').getByText(NAMES.B).count() === 1);
    check('B: button shows sent (no duplicate)', await B.getByRole('button', { name: `${NAMES.C} 게임 초대 보냄` }).isDisabled());
    await shot(C, 'invite-card-390');
    // Decline.
    await C.getByRole('button', { name: '거절' }).click();
    await C.getByTestId('game-invite-dialog').waitFor({ state: 'detached' });
    check('B: decline shown', await B.getByText('거절했어요').waitFor({ timeout: 5000 }).then(() => true, () => false));
    // Expiry (TTL shortened for this run).
    await B.getByRole('button', { name: `${NAMES.C} 게임 초대` }).click();
    await C.getByTestId('game-invite-dialog').waitFor();
    await sleep(Number(args.ttl ?? 6000) + 300);
    check('C: card gone after expiry', await C.getByTestId('game-invite-dialog').count() === 0);
    check('B: expiry shown, can invite again', await B.getByText('응답이 없었어요').waitFor({ timeout: 6000 }).then(() => true, () => false)
      && await B.getByRole('button', { name: `${NAMES.C} 게임 초대` }).isEnabled());
    // Accept → C joins B's room through the ordinary join (unseated member).
    await B.getByRole('button', { name: `${NAMES.C} 게임 초대` }).click();
    await C.getByTestId('game-invite-dialog').waitFor();
    await C.getByRole('button', { name: '수락' }).click();
    await C.getByTestId('side-menu-toggle').waitFor({ timeout: 15000 });
    const code = await B.evaluate(() => document.body.innerText.match(/[A-Z0-9]{8}/)?.[0] ?? null);
    check('C: entered B\'s room after accepting', !!code && (await C.evaluate(() => document.body.innerText)).includes(code));
    check('B: acceptance shown', await B.getByText('수락했어요').waitFor({ timeout: 5000 }).then(() => true, () => false));
    check('A: C playing', await waitStatus(A, NAMES.C, '게임 중') === true);
    check('B: C now playing → invite disabled', await B.getByRole('button', { name: `${NAMES.C} 게임 초대` }).isDisabled());
    // Friend removed after an invite: the acceptance re-check refuses it (R1: before the room code is revealed).
    await B.getByRole('button', { name: `${NAMES.A} 게임 초대` }).click();
    await A.getByTestId('game-invite-dialog').waitFor();
    srv.unpair('A', 'B');
    await A.getByRole('button', { name: '수락' }).click();
    check('A: acceptance after unfriend refused', await A.getByText('친구인 사용자만 초대로 입장할 수 있어요.').waitFor({ timeout: 5000 }).then(() => true, () => false));
    await A.getByRole('button', { name: /확인|닫기/ }).first().click().catch(() => {});
    srv.pair('A', 'B');
    // Link / code join regression: D (not a friend of B) enters with the room code as before.
    await D.getByLabel('초대 코드').fill(code);
    await D.getByRole('button', { name: '방 입장' }).click();
    check('D: code join still works (no friendship needed)', await D.getByTestId('side-menu-toggle').waitFor({ timeout: 15000 }).then(() => true, () => false));
    // Captures: PC and 320 px (menu with statuses, invite card).
    for (const [label, viewport] of [['pc', { width: 1280, height: 800 }], ['320', { width: 320, height: 640 }]]) {
      await B.setViewportSize(viewport); await sleep(300);
      await shot(B, `invite-menu-${label}`);
    }
    await B.getByRole('button', { name: '메뉴 닫기', exact: true }).click();
    await E.setViewportSize({ width: 320, height: 640 });
    // E has no friends: nothing to show and nothing to invite.
    for (const [label, viewport] of [['pc', { width: 1280, height: 800 }], ['320', { width: 320, height: 640 }]]) {
      await A.setViewportSize(viewport); await sleep(300); await shot(A, `friends-${label}`);
    }
    // A card at 320 and PC.
    await A.getByRole('button', { name: /닫기|뒤로/ }).first().click().catch(() => {});
    await B.getByTestId('side-menu-toggle').click();
    await B.getByRole('button', { name: `${NAMES.A} 게임 초대` }).click();
    await A.getByTestId('game-invite-dialog').waitFor();
    await shot(A, 'invite-card-pc');
    await A.setViewportSize({ width: 320, height: 640 }); await sleep(300); await shot(A, 'invite-card-320');
    await A.getByRole('button', { name: '거절' }).click();
    await A.setViewportSize({ width: 390, height: 844 }); await B.setViewportSize({ width: 390, height: 844 }); await sleep(300);
    // R1 (C91-02): a game in progress. B sits, C sits (B approves), B starts; A is invited, accepts, joins (the join
    // carries the invite id), watches the hand unseated, and requests a seat: B's menu shows the approval request.
    const sit = async (page, n) => {
      await page.getByRole('button', { name: new RegExp(`^${n}번 자리 빈자리`) }).click();
      await page.getByTestId('buy-in-sheet').waitFor();
      await page.getByRole('button', { name: /^(바로 앉기|착석 요청 보내기)$/ }).click();
    };
    await B.getByRole('button', { name: '메뉴 닫기', exact: true }).click().catch(() => {});
    await sit(B, 1);
    await sit(C, 2);
    await B.getByTestId('side-menu-badge').waitFor({ timeout: 8000 });
    await B.getByTestId('side-menu-toggle').click();
    await B.getByRole('button', { name: '승인', exact: true }).click();
    await B.getByRole('button', { name: '메뉴 닫기', exact: true }).click();
    await B.getByRole('button', { name: '홀덤 시작' }).click();
    await sleep(1500);
    await B.getByTestId('side-menu-toggle').click();
    await B.getByRole('button', { name: `${NAMES.A} 게임 초대` }).click();
    await A.getByTestId('game-invite-dialog').waitFor({ timeout: 8000 });
    await A.getByRole('button', { name: '수락' }).click();
    await A.getByTestId('side-menu-toggle').waitFor({ timeout: 15000 });
    check('A: joined the game in progress by invite (B sees A accepted after the join)', await B.waitForFunction(n => document.body.innerText.split('수락했어요').length - 1 >= n, 2, { timeout: 8000 }).then(() => true, () => false)
      && await A.getByText(/관전 중/).first().waitFor({ timeout: 5000 }).then(() => true, () => false));
    await B.getByRole('button', { name: '메뉴 닫기', exact: true }).click();
    await sit(A, 3);
    check('B: A\'s seat request reaches the host (approval badge)', await B.getByTestId('side-menu-badge').waitFor({ timeout: 8000 }).then(() => true, () => false));
    await shot(A, 'invite-game-spectator-390');
    await B.getByTestId('side-menu-toggle').click();
    // Sender leaves → nothing pending stays in memory.
    // Presence off when B's page closes; server memory clean at the end.
    await C.close(); await D.close(); await E.close();
    // A is in B's room now (R1 scenario): B's open menu shows C's status.
    // (C's name also appears in the room standings, so read C's friend row: the name directly followed by its status.)
    check('B: C offline after closing', await B.waitForFunction(name => new RegExp(name + '\\s*\\n\\s*오프라인').test(document.body.innerText), NAMES.C, { timeout: 8000 }).then(() => true, () => false));
    check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (error) { check('run', false, error.message.split('\n')[0]); }
  finally {
    const stats = srv.lobby.stats().friends;
    await browser.close(); srv.close();
    fs.writeFileSync(path.join(out, 'e2e-result.json'), JSON.stringify({ at: new Date().toISOString(), results, stats }, null, 2) + '\n');
    const failed = results.filter(r => !r.ok).length;
    console.log(`E2E 9-1: ${results.length - failed}/${results.length} passed`);
    process.exitCode = failed ? 1 : 0;
  }
}

if (args.serve) {
  (async () => {
    const js = await bundle();
    const srv = await startServer(js, Number(args.port ?? 8191), args.ttl ? Number(args.ttl) : undefined);
    console.log('A, B, C mutual friends · D → A pending · E stranger');
    for (const u of USERS) console.log(`READY ${u} (${NAMES[u]}): ${srv.origin}/?user=${u}`);
    process.on('SIGINT', () => { srv.close(); process.exit(0); });
  })().catch(e => { console.error('FAILED', e); process.exit(1); });
} else run().catch(e => { console.error(e); process.exit(1); });
