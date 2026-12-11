// 7-3 host crown: screenshots + overlap measurement on the real GameScreen (existing ingame-card-chip fixture, host and
// viewer chosen per URL by a bundle-time rewrite; the fixture file itself is not changed) and the real LobbyScreen.
// Loopback only, headless Chrome. Usage (repo root): node docs/verification/7-3-3-to-6/scripts/capture-host-crown.cjs
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const root = path.resolve(__dirname, '../../../..'), out = path.join(__dirname, '../results/host-crown');
const { build } = require(process.env.ESBUILD_PATH ?? path.join(root, '.qa-web/node_modules/esbuild'));
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? path.join(root, '.qa-web/node_modules/playwright'));
const GAME_FIXTURE = path.join(root, 'apps/mobile/test/browser/ingame-card-chip-fixture.jsx');

const common = {
  bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic', logLevel: 'error',
  define: { __DEV__: 'false', 'process.env.NODE_ENV': '"production"', global: 'globalThis' },
  resolveExtensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json'],
  alias: { '@react-native/assets-registry/registry': path.join(root, 'node_modules/react-native-web/dist/modules/AssetRegistry/index.js'),
    'react-native': path.join(root, 'apps/mobile/test/browser/native-web-shim.js'), 'react-native-svg': path.join(root, 'node_modules/react-native-svg/src/ReactNativeSVG.web.ts'),
    'expo-asset': path.join(root, 'apps/mobile/test/browser/expo-asset-stub.js') },
  loader: { '.png': 'dataurl', '.jpg': 'dataurl', '.wav': 'dataurl', '.otf': 'dataurl', '.ttf': 'dataurl', '.woff': 'dataurl' },
  plugins: [{ name: 'fixture', setup(b) {
    b.onResolve({ filter: /\/useFriends$/ }, () => ({ path: 'friends', namespace: 'stub' }));
    b.onResolve({ filter: /\/FriendStatsScreen$/ }, () => ({ path: 'stats', namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, ({ path: p }) => ({ contents: p === 'friends' ? 'export const useFriends=()=>({rows:[],busy:false,loading:false,request:()=>{}});' : 'export const FriendStatsScreen=()=>null;', loader: 'js' }));
    // Host and viewer from the URL (the fixture hard-codes 'me' for both).
    b.onLoad({ filter: /ingame-card-chip-fixture\.jsx$/ }, ({ path: p }) => {
      let src = fs.readFileSync(p, 'utf8');
      const swap = (a, c) => { if (src.split(a).length !== 2) throw Error('fixture changed: ' + a); src = src.replace(a, c); };
      swap("hostId: 'me',", "hostId: q.get('host') ?? 'me',");
      swap('<GameScreen room={room} playerId="me"', "<GameScreen room={room} playerId={q.get('viewer') ?? 'me'}");
      return { contents: src, loader: 'jsx', resolveDir: path.dirname(p) };
    });
  } }],
};
const MEASURE = () => {
  const box = e => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
  const hit = (a, b) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
  const crowns = [...document.querySelectorAll('[data-testid="panel-host"]')];
  return crowns.map(c => {
    const panel = c.closest('[data-testid="player-panel"],[data-testid="panel-hero"]');
    const cb = box(c), name = panel.querySelector('[data-testid="panel-name"]')?.textContent;
    // The visible glyphs of the name: a Range over its text (the Text box itself already excludes the crown margin).
    // Visible glyphs only: the text range clipped to its own box (an ellipsised name's hidden overflow is not drawn).
    const clip = (a, c) => { const x = Math.max(a.x, c.x), y = Math.max(a.y, c.y); return { x, y, w: Math.max(0, Math.min(a.x + a.w, c.x + c.w) - x), h: Math.max(0, Math.min(a.y + a.h, c.y + c.h) - y) }; };
    const textBox = el => { if (!el) return null; const r = document.createRange(); r.selectNodeContents(el); return clip(box(r), box(el)); };
    const parts = { name: textBox(panel.querySelector('[data-testid="panel-name"]')), nameBox: panel.querySelector('[data-testid="panel-name"]'),
      stack: textBox(panel.querySelector('[data-testid="panel-stack"]')), cards: panel.querySelector('[data-testid="panel-cards"]'),
      badges: panel.querySelector('[data-testid="panel-badges"]'), status: panel.querySelector('[data-testid="status-timer"],[data-testid^="status-"]') };
    const overlaps = Object.entries(parts).filter(([, v]) => v).map(([k, v]) => [k, v instanceof Element ? box(v) : v]).filter(([, b]) => b.w > 0 && hit(cb, b)).map(([k]) => k);
    const inView = cb.x >= 0 && cb.y >= 0 && cb.x + cb.w <= innerWidth && cb.y + cb.h <= innerHeight;
    return { panel: panel.getAttribute('data-testid'), name, size: [Math.round(cb.w), Math.round(cb.h)], overlaps, inView };
  });
};
const SCENES = [
  ['lobby-host-other-390', '/lobby?host=p1', [390, 844], 'waiting room, host is another seated player (long name)'],
  ['lobby-self-host-320', '/lobby?host=me', [320, 568], 'waiting room 320 px, I am the host'],
  ['lobby-host-spectating-390', '/lobby?host=w1', [390, 844], 'waiting room, host is not seated (no panel, existing text only)'],
  ['game-6p-host-other-390', '/game?seats=6&host=p1', [390, 844], '6 players, host is another player (long name)'],
  ['game-6p-self-host-430', '/game?seats=6&host=me', [430, 932], '6 players, I am the host (hero panel)'],
  ['game-10p-host-other-320', '/game?seats=10&host=p3', [320, 568], '10 players at 320 px, host is another player'],
  ['game-10p-host-right-390', '/game?seats=10&host=p7', [390, 844], '10 players, host on a right-hand seat (cards on the panel end)'],
  ['game-spectator-sees-host-390', '/game?seats=6&host=p2&viewer=w1&approvals=1', [390, 844], 'a spectator sees the seated host'],
  ['game-host-spectating-390', '/game?seats=6&host=w1&approvals=1', [390, 844], 'host is a spectator: no seat panel, no crown on the table'],
];
(async () => {
  const [game, lobby] = await Promise.all([build({ ...common, entryPoints: [GAME_FIXTURE] }), build({ ...common, entryPoints: [path.join(__dirname, 'lobby-host-fixture.jsx')] })]);
  const html = src => '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    `<style>html,body,#root{height:100%;margin:0;display:flex;flex-direction:column}body{background:#0B0908}</style></head><body><div id="root"></div><script src="${src}"></script></body></html>`;
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    res.setHeader('Cache-Control', 'no-store');
    if (url.pathname.endsWith('.js')) { res.setHeader('Content-Type', 'text/javascript; charset=utf-8'); res.end((url.pathname === '/game.js' ? game : lobby).outputFiles[0].text); }
    else { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(html(url.pathname === '/lobby' ? '/lobby.js' : '/game.js')); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome' });
  const results = [], errors = [];
  for (const [name, route, [w, h], note] of SCENES) {
    const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, locale: 'ko-KR', reducedMotion: 'reduce' });
    await context.route('**/*', r => new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort());
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(`${name}: ${e.message}`));
    await page.goto(origin + route);
    await page.waitForTimeout(1500);
    // Lobby at 320 px: the seat map is below the fold inside the ScrollView; bring the crown (or the map) into view.
    await page.evaluate(() => (document.querySelector('[data-testid="panel-host"]') ?? document.querySelector('[data-testid="table-seat"]'))?.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(300);
    const crowns = await page.evaluate(MEASURE);
    const labels = await page.evaluate(() => [...document.querySelectorAll('[aria-label]')].map(e => e.getAttribute('aria-label')).filter(l => /방장/.test(l)));
    await page.screenshot({ path: path.join(out, `${name}.png`) });
    results.push({ name, route, viewport: [w, h], note, crowns, hostLabels: labels });
    await context.close();
  }
  await browser.close(); server.close();
  const problems = results.flatMap(r => r.crowns.filter(c => c.overlaps.length || !c.inView).map(c => `${r.name}: ${JSON.stringify(c)}`));
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ results, problems, errors }, null, 1));
  for (const r of results) console.log(r.name, JSON.stringify(r.crowns.map(c => [c.panel, c.name, c.size, c.overlaps])), '| labels:', JSON.stringify(r.hostLabels));
  console.log('problems', problems.length, 'page errors', errors.length);
  process.exit(problems.length || errors.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
