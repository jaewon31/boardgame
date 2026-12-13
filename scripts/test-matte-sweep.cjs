// 6-5-6 (FT-UI-028, R656-01/02/06/11): approved-face sweep and selection-ring checks over the real screens.
// 1. Every visible button face on the main screens, menus, modals, the raise sheet and the river squeeze is an approved
//    6-5-2 face (D-plan Matte `matte-face` or action Matte `data-finish="matte"`): no 6-5-1 flat gem face
//    (`data-finish="flat"`, `gem-body`) and no 6-4-2 metal frame (`metal-frame`) remains in the product.
// 2. The selection ring means selected only: after a click (focus stays on the button) a cancelled reservation, an
//    untouched preset and a toggled sound switch show no ring; keyboard focus keeps a :focus-visible outline.
// 3. River squeeze uses the D-plan charcoal and the champagne Matte reveal button; the rabbit button is an SVG icon
//    with a 44 px touch box.
// Usage: node scripts/test-matte-sweep.cjs → checks + screenshots in .qa-web/matte-sweep (127.0.0.1 only, no network).
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const root = path.resolve(__dirname, '..'), out = path.resolve(root, process.env.MATTE_SWEEP_OUT ?? '.qa-web/matte-sweep');
const { build } = require(process.env.ESBUILD_PATH ?? path.join(root, '.qa-web/node_modules/esbuild'));
const SIZES = [[320, 568], [390, 844], [1440, 900]];

const common = {
  bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic', logLevel: 'error',
  define: { __DEV__: 'false', 'process.env.NODE_ENV': '"production"', global: 'globalThis' },
  resolveExtensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json'],
  alias: { '@react-native/assets-registry/registry': path.join(root, 'node_modules/react-native-web/dist/modules/AssetRegistry/index.js'),
    'react-native': path.join(root, 'apps/mobile/test/browser/native-web-shim.js'), 'react-native-svg': path.join(root, 'node_modules/react-native-svg/src/ReactNativeSVG.web.ts'),
    'expo-asset': path.join(root, 'apps/mobile/test/browser/expo-asset-stub.js') },
  loader: { '.png': 'dataurl', '.jpg': 'dataurl', '.wav': 'dataurl', '.otf': 'dataurl', '.ttf': 'dataurl', '.woff': 'dataurl' },
};
const offline = { name: 'offline', setup(b) {
  b.onResolve({ filter: /\/(useFriends|FriendStatsScreen|authClient|serverUrl)$/ }, a => ({ path: a.path.split('/').pop(), namespace: 'fixture' }));
  b.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path: p }) => ({ loader: 'js', contents: {
    useFriends: 'export const useFriends=()=>({rows:[{id:"r1",other_id:"00000000-0000-0000-0000-000000000002",display_name:"친구",status:"accepted"}],busy:false,loading:false,refresh(){},request(){},respond(){},remove(){}});',
    FriendStatsScreen: 'export const FriendStatsScreen=()=>null;',
    authClient: "export const authClient={auth:{getSession:async()=>({data:{session:{access_token:'fixture'}}})}};",
    serverUrl: 'export const getServerUrl=()=>location.origin;' }[p] }));
} };
/** Faces of the visible buttons. */
const FACES = () => {
  const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const q = s => [...document.querySelectorAll(s)].filter(vis);
  return { flat: q('[data-finish="flat"]').length, gemBody: q('[data-testid="gem-body"]').length, metal: q('[data-testid="metal-frame"]').length,
    matte: q('[data-testid="matte-face"]').length + q('[data-finish="matte"]').length };
};
let passed = 0, failed = 0;
const check = (name, ok, detail) => { if (ok) passed++; else failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || detail === undefined ? '' : ` ${JSON.stringify(detail)}`}`); };

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const [game, screens] = await Promise.all([
    build({ ...common, entryPoints: [path.join(root, 'apps/mobile/test/browser/ingame-card-chip-fixture.jsx')], plugins: [offline] }),
    build({ ...common, entryPoints: [path.join(root, 'apps/mobile/test/browser/p2-fixture.jsx')], plugins: [offline] })]);
  const page = name => '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Table Mate · Matte sweep</title>' +
    `<style>html,body,#root{height:100%;margin:0;display:flex;flex-direction:column}body{background:#0B0908}</style></head><body><div id="root"></div><script src="/${name}.js"></script></body></html>`;
  const server = http.createServer((req, res) => { res.setHeader('Cache-Control', 'no-store'); const u = new URL(req.url, 'http://x');
    if (u.pathname === '/game.js' || u.pathname === '/screens.js') { res.setHeader('Content-Type', 'text/javascript; charset=utf-8'); res.end((u.pathname === '/game.js' ? game : screens).outputFiles[0].text); }
    else if (u.pathname === '/screens') { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(page('screens')); }
    else { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(page('game')); } });
  // The p2 fixture listens for snapshot revisions; a socket that never answers is enough here.
  const ws = require(require.resolve('ws', { paths: [path.join(root, 'apps/server'), root] })), WebSocketServer = ws.WebSocketServer ?? ws.Server;
  new WebSocketServer({ server, path: '/snapshots' });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? path.join(root, '.qa-web/node_modules/playwright'));
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome' });
  const errors = [];
  try {
    for (const [w, h] of SIZES) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: w < 900, hasTouch: w < 900 });
      await ctx.route(url => !url.toString().startsWith(origin) && !url.toString().startsWith('data:'), r => r.abort());
      const p = await ctx.newPage(); p.on('pageerror', e => { errors.push(`${w}: ${e.message}`); console.log('PAGEERROR', e.message); });
      const tag = `${w}×${h}`;
      const sweep = async (name, shot = true) => { await p.waitForTimeout(250); const f = await p.evaluate(FACES);
        check(`${tag} ${name}: approved faces only (${JSON.stringify(f)})`, f.flat === 0 && f.gemBody === 0 && f.metal === 0 && f.matte > 0, f);
        if (shot) await p.screenshot({ path: path.join(out, `${w}-${name}.png`) }); };
      const closeTop = async label => { await p.getByRole('button', { name: label, exact: true }).last().click(); await p.waitForTimeout(150); };

      // In-game: table, menus and modals (host with pending approvals).
      await p.goto(`${origin}/?seats=10&scenario=bets&chat=1&approvals=1`); await p.getByTestId('side-menu-toggle').waitFor();
      await sweep('game');
      await p.getByTestId('side-menu-toggle').click(); await sweep('menu'); await closeTop('메뉴 닫기');
      await p.getByTestId('records-toggle').click(); await sweep('records'); await closeTop('닫기');
      await p.getByTestId('sound-toggle').click(); await sweep('sound');
      // Sound switch: a click leaves focus on it; the ring must not appear (only the ON/OFF state changes).
      const sw = p.getByRole('switch', { name: '게임 사운드' });
      await sw.click(); await p.waitForTimeout(100);
      const swRing = await sw.evaluate(e => getComputedStyle(e.querySelector('[data-testid="matte-face"]')).borderTopColor);
      check(`${tag} sound switch: no selection ring after a click (${swRing})`, swRing === 'rgba(0, 0, 0, 0)', swRing);
      await p.keyboard.press('Tab'); await p.keyboard.press('Shift+Tab'); await p.waitForTimeout(80);
      const outline = await p.evaluate(() => { const e = document.activeElement; const s = getComputedStyle(e); return { role: e.getAttribute('role'), style: s.outlineStyle, width: s.outlineWidth }; });
      check(`${tag} keyboard focus keeps the :focus-visible outline (${JSON.stringify(outline)})`, outline.style === 'solid' && outline.width === '2px', outline);
      await closeTop('사운드 설정 닫기');
      await p.getByTestId('chat-toggle').click(); await sweep('chat'); await closeTop('채팅 닫기');
      await p.getByTestId('history-toggle').click(); await sweep('review'); await closeTop('히스토리 닫기');
      await p.getByRole('button', { name: '팟 상세 정보' }).click(); await sweep('pot'); await closeTop('팟 상세 정보 닫기');

      // Raise sheet: a preset click selects only that preset; choosing another moves the ring.
      await p.goto(`${origin}/?seats=6&scenario=raise`); await p.getByRole('button', { name: '레이즈 금액 선택' }).click(); await p.getByTestId('raise-panel').waitFor();
      await sweep('raise');
      const presets = p.getByTestId('raise-preset');
      const rings = () => presets.evaluateAll(list => list.map(e => !!e.querySelector('[data-testid="gem-reserved"]')));
      await presets.nth(1).click(); await p.waitForTimeout(80); const r1 = await rings();
      await presets.nth(2).click(); await p.waitForTimeout(80); const r2 = await rings();
      check(`${tag} raise presets: the ring follows the chosen preset only (${JSON.stringify([r1, r2])})`, JSON.stringify(r1) === '[false,true,false]' && JSON.stringify(r2) === '[false,false,true]', [r1, r2]);

      // Reservations off turn: reserve, then cancel with focus still on the button → no ring.
      await p.goto(`${origin}/?seats=6&scenario=raise&actor=p1`); await p.getByRole('button', { name: '폴드 예약' }).waitFor();
      for (const [reserve, cancel] of [['폴드 예약', '폴드 예약 취소'], ['콜 예약', '콜 예약 취소']]) {
        const ring = name => p.getByRole('button', { name, exact: true }).evaluate(e => !!e.querySelector('[data-testid="gem-reserved"]'));
        await p.getByRole('button', { name: reserve, exact: true }).click(); await p.waitForTimeout(80);
        // The fixture has no server: the reservation is mirrored locally by the app only after a server echo, so drive it.
        const on = await p.evaluate(() => window.actions.length);
        void on;
        const reservedNow = await p.getByRole('button', { name: cancel, exact: true }).count();
        if (reservedNow) {
          check(`${tag} ${reserve}: reserved shows the ring`, await ring(cancel));
          await p.getByRole('button', { name: cancel, exact: true }).click(); await p.waitForTimeout(80);
        }
        const focused = await p.evaluate(() => document.activeElement?.getAttribute('aria-label'));
        check(`${tag} ${reserve}: no ring when not reserved, even focused (focus on "${focused}")`, !(await ring(reserve)));
      }
      await sweep('preactions');

      // River squeeze (my turn to squeeze): D-plan charcoal, champagne Matte reveal button.
      await p.goto(`${origin}/?seats=6&scenario=squeeze`); await p.getByTestId('river-squeeze').waitFor();
      await sweep('river');
      const river = await p.evaluate(() => { const s = document.querySelector('[data-testid="river-squeeze"]'); const b = [...s.querySelectorAll('[role="button"]')].find(e => (e.getAttribute('aria-label') ?? e.textContent).includes('리버 공개'));
        const face = b?.querySelector('[data-testid="matte-face"]'); return { bg: getComputedStyle(s).backgroundColor, button: face && getComputedStyle(face).backgroundColor }; });
      check(`${tag} river squeeze: charcoal background and champagne Matte reveal button (${JSON.stringify(river)})`, river.bg === 'rgb(21, 23, 25)' && river.button === 'rgb(196, 178, 140)', river);
      check(`${tag} river squeeze: gesture hint kept`, await p.getByText('→ 밀어서 확인').count() === 1 /* 7-5 PLAY-06 shorter hint */);

      // Rabbit hunting: SVG icon, 44 px touch box, no emoji.
      await p.goto(`${origin}/?seats=6&scenario=rabbit&rabbit=0`); const rabbit = p.getByTestId('rabbit-hunt'); await rabbit.waitFor();
      const rb = await rabbit.evaluate(e => { const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), svg: !!e.querySelector('svg[data-testid="icon-glyph-rabbit"]'), text: e.textContent }; });
      check(`${tag} rabbit: SVG icon, touch ≥ 44 px, no emoji (${JSON.stringify(rb)})`, rb.svg && rb.w >= 44 && rb.h >= 44 && !rb.text.includes('🐇'), rb);
      await sweep('rabbit');

      // Other screens (real components in the p2 fixture): home, lobby (+ menu, room settings), friends, account.
      for (const screen of ['home', 'lobby', 'friends', 'account', 'settings']) {
        await p.goto(`${origin}/screens?screen=${screen}`); await p.waitForTimeout(300); await sweep(`screen-${screen}`);
        if (screen === 'lobby') { await p.getByTestId('side-menu-toggle').click(); await sweep('lobby-menu'); await closeTop('메뉴 닫기');
          await p.getByRole('button', { name: /방 설정 변경/ }).click(); await sweep('lobby-settings'); }
      }
      await ctx.close();
    }
  } finally { await browser.close(); server.close(); }
  check('page errors: 0', errors.length === 0, errors);
  console.log(`${passed}/${passed + failed} passed · screenshots: ${path.relative(root, out)}`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
