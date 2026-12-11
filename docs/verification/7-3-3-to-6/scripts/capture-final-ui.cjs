// 7-3 final UI pass: host crown (seated), header host mark (host without a seat), waiting-room state line removed
// (FT-BUG-035), "방장 · " text removed (FT-UI-035), and the manual host transfer flow (menu → player → confirm → crown
// moves) plus an automatic-succession stand-in. Real GameScreen (existing ingame-card-chip fixture; host, viewer,
// hostTransfer, dialogs and onTransferHost added by a bundle-time rewrite, the fixture file is not changed) and the
// real LobbyScreen (lobby-host-fixture.jsx). Loopback only, headless Chrome.
// Usage (repo root): node docs/verification/7-3-3-to-6/scripts/capture-final-ui.cjs
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const root = path.resolve(__dirname, '../../../..'), out = path.join(__dirname, '../results/final-ui');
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
    b.onLoad({ filter: /ingame-card-chip-fixture\.jsx$/ }, ({ path: p }) => {
      let src = fs.readFileSync(p, 'utf8').split(String.fromCharCode(13)).join('');
      const swap = (a, c) => { if (src.split(a).length !== 2) throw Error('fixture changed: ' + a); src = src.replace(a, c); };
      swap("import { GameScreen } from '../../src/screens/GameScreen';", "import { GameScreen } from '../../src/screens/GameScreen';\nimport { WebDialogs } from '../../src/services/platformUI';");
      swap("hostId: 'me',", "hostId: window.__host ?? q.get('host') ?? 'me', hostTransfer: true,");
      swap('<GameScreen room={room} playerId="me"',
        "<GameScreen room={room} playerId={q.get('viewer') ?? 'me'} onTransferHost={id => { window.actions.push(['transferHost', id]); window.__host = id; window.setScenario(scenario); }}");
      swap('  </SafeAreaProvider>;\n}', '    <WebDialogs />\n  </SafeAreaProvider>;\n}');
      src = src.split("'관전친구'").join("(q.get('w1name') ?? '관전친구')");
      return { contents: src, loader: 'jsx', resolveDir: path.dirname(p) };
    });
  } }],
};
const MEASURE = () => {
  const box = e => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
  const hit = (a, b) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
  const clip = (a, c) => { const x = Math.max(a.x, c.x), y = Math.max(a.y, c.y); return { x, y, w: Math.max(0, Math.min(a.x + a.w, c.x + c.w) - x), h: Math.max(0, Math.min(a.y + a.h, c.y + c.h) - y) }; };
  const textBox = el => { if (!el) return null; const r = document.createRange(); r.selectNodeContents(el); return clip(box(r), box(el)); };
  const visible = e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
  // Panel crowns: no overlap with the visible name, stack, cards, D/SB/BB, status.
  const crowns = [...document.querySelectorAll('[data-testid="panel-host"]')].map(c => {
    const panel = c.closest('[data-testid="player-panel"],[data-testid="panel-hero"]'), cb = box(c);
    const parts = { name: textBox(panel.querySelector('[data-testid="panel-name"]')), stack: textBox(panel.querySelector('[data-testid="panel-stack"]')),
      cards: panel.querySelector('[data-testid="panel-cards"]'), badges: panel.querySelector('[data-testid="panel-badges"]'), status: panel.querySelector('[data-testid="panel-status"] > div') };
    const overlaps = Object.entries(parts).filter(([, v]) => v).map(([k, v]) => [k, v instanceof Element ? box(v) : v]).filter(([, b]) => b.w > 0 && hit(cb, b)).map(([k]) => k);
    return { panel: panel.getAttribute('data-testid'), name: panel.querySelector('[data-testid="panel-name"]')?.textContent, size: [Math.round(cb.w), Math.round(cb.h)], overlaps,
      inView: cb.x >= 0 && cb.y >= 0 && cb.x + cb.w <= innerWidth && cb.y + cb.h <= innerHeight };
  });
  // Header mark: inside the screen, clear of every button, the name ellipsised when long.
  const markEl = document.querySelector('[data-testid="host-mark"]');
  let mark = null;
  if (markEl) {
    const mb = box(markEl), nameEl = markEl.querySelector('div[dir], div:last-child');
    const buttons = [...document.querySelectorAll('[role="button"]')].filter(visible).filter(b => !markEl.contains(b) && hit(mb, box(b))).map(b => b.getAttribute('aria-label'));
    const texts = [...document.querySelectorAll('div,span')].filter(e => visible(e) && !markEl.contains(e) && !e.contains(markEl) && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()))
      .filter(e => hit(mb, textBox(e))).map(e => e.textContent.slice(0, 30));
    mark = { label: markEl.getAttribute('aria-label'), box: [Math.round(mb.x), Math.round(mb.y), Math.round(mb.w), Math.round(mb.h)], buttons, texts,
      truncated: nameEl ? nameEl.scrollWidth > nameEl.clientWidth + 1 : null, inView: mb.x >= 0 && mb.x + mb.w <= innerWidth + 0.5 };
  }
  // Waiting room: no text outside a panel drawn over a panel (the old fixed state line), no "방장 · ".
  const panels = [...document.querySelectorAll('[data-testid="panel-box"]')].filter(visible).map(box);
  const strayText = [...document.querySelectorAll('div,span')].filter(e => visible(e) && !e.closest('[data-testid="player-panel"],[data-testid="panel-hero"]') && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()))
    .filter(e => panels.some(p => hit(textBox(e), p))).map(e => e.textContent.slice(0, 30));
  const hostPrefix = [...document.querySelectorAll('div,span')].some(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.includes('방장 · ')));
  const statusTexts = [...document.querySelectorAll('[data-testid="panel-status"]')].map(e => e.textContent).filter(Boolean);
  // Game header: the hand title keeps its full text (the host mark gives way first).
  const titleEl = [...document.querySelectorAll('[data-testid="web-game-header"] div')].find(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.startsWith('홀덤 #')));
  const titleFull = titleEl ? titleEl.scrollWidth <= titleEl.clientWidth + 1 : null;
  return { crowns, mark, strayText, hostPrefix, statusTexts, titleFull };
};
const SCENES = [
  ['lobby-host-other-390', '/lobby?host=p1', [390, 844], 'waiting room, another player is host (long name); state in the panel status row'],
  ['lobby-self-host-320', '/lobby?host=me', [320, 568], 'waiting room 320 px, I am the host'],
  ['lobby-10p-320', '/lobby?host=p3&seats=10&full=1', [320, 568], 'waiting room 320 px, 10 seats taken (one held), host on a long-name seat'],
  ['lobby-spectating-host-320', '/lobby?host=w1&w1name=아주아주긴관전방장닉네임입니다', [320, 568], 'waiting room 320 px, host without a seat (long name)'],
  ['game-6p-host-other-390', '/game?seats=6&host=p1', [390, 844], '6 players, another player is host'],
  ['game-10p-self-host-320', '/game?seats=10&host=me', [320, 568], '10 players at 320 px, I am the host'],
  ['game-spectating-host-320', '/game?seats=6&host=w1&approvals=1&w1name=아주아주긴관전방장닉네임입니다', [320, 568], 'game 320 px, host without a seat (long name) in the header'],
  ['game-spectator-sees-host-390', '/game?seats=6&host=p2&viewer=w1&approvals=1', [390, 844], 'a spectator sees the seated host'],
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
  const results = [], errors = [], checks = [];
  const check = (label, ok, detail) => checks.push({ label, ok: !!ok, detail });
  const open = async (route, [w, h], name) => {
    const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, locale: 'ko-KR', reducedMotion: 'reduce' });
    await context.route('**/*', r => new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort());
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(`${name}: ${e.message}`));
    await page.goto(origin + route);
    await page.waitForTimeout(1500);
    return { page, context };
  };
  const bringIntoView = page => page.evaluate(() => (document.querySelector('[data-testid="panel-host"]') ?? document.querySelector('[data-testid="table-seat"]'))?.scrollIntoView({ block: 'center' }));
  for (const [name, route, size, note] of SCENES) {
    const { page, context } = await open(route, size, name);
    if (name.startsWith('lobby') && !name.includes('spectating')) { await bringIntoView(page); await page.waitForTimeout(300); }
    const m = await page.evaluate(MEASURE);
    await page.screenshot({ path: path.join(out, `${name}.png`) });
    results.push({ name, route, viewport: size, note, ...m });
    check(`${name}: crowns clear and in view`, m.crowns.every(c => !c.overlaps.length && c.inView), m.crowns);
    if (name.includes('spectating-host')) {
      check(`${name}: no panel crown, header mark shown`, m.crowns.length === 0 && m.mark && m.mark.label.startsWith('방장 '), m.mark);
      check(`${name}: header mark clear of buttons and text, in view, long name ellipsised`, m.mark && !m.mark.buttons.length && !m.mark.texts.length && m.mark.inView && m.mark.truncated, m.mark);
    }
    if (name.startsWith('game')) check(`${name}: hand title not shortened`, m.titleFull === true, m.titleFull);
    if (!name.includes('spectating-host')) check(`${name}: seated host → no header mark, one crown`, !m.mark && m.crowns.length === 1, { mark: m.mark, crowns: m.crowns.length });
    if (name.startsWith('lobby')) {
      check(`${name}: no "방장 · " text`, !m.hostPrefix);
      check(`${name}: no text drawn over panels (FT-BUG-035)`, !m.strayText.length, m.strayText);
    }
    await context.close();
  }
  // Manual transfer on the game table: menu → "방장 넘기기" → player → confirm dialog → crown moves, menu closed.
  {
    const { page, context } = await open('/game?seats=6&host=me', [390, 844], 'transfer');
    await page.click('[data-testid="side-menu-toggle"]');
    await page.getByRole('button', { name: '방장 넘기기', exact: true }).click();
    await page.waitForTimeout(300);
    const options = await page.evaluate(() => [...document.querySelectorAll('[role="button"]')].map(b => b.getAttribute('aria-label')).filter(l => /에게 방장 넘기기$/.test(l ?? '')));
    check('transfer: the list offers the five other seated players', options.length === 5, options);
    await page.screenshot({ path: path.join(out, 'transfer-1-list-390.png') });
    await page.getByRole('button', { name: '아주긴닉네임플레이어에게 방장 넘기기', exact: true }).click();
    await page.waitForTimeout(300);
    const dialog = await page.evaluate(() => document.body.innerText.includes('방장을 넘길까요?'));
    const before = await page.evaluate(() => window.actions.filter(a => a[0] === 'transferHost').length);
    check('transfer: confirmation dialog shown, nothing sent yet', dialog && before === 0);
    await page.screenshot({ path: path.join(out, 'transfer-2-confirm-390.png') });
    await page.getByRole('button', { name: '넘기기', exact: true }).click();
    await page.waitForTimeout(600);
    const sent = await page.evaluate(() => window.actions.filter(a => a[0] === 'transferHost'));
    const menuOpen = await page.evaluate(() => !!document.querySelector('[data-testid="host-transfer-list"]'));
    if (menuOpen) await page.click('[aria-label="메뉴 닫기"]');
    await page.waitForTimeout(300);
    const m = await page.evaluate(MEASURE);
    check('transfer: one command for p1; crown now on its panel only, not on mine', sent.length === 1 && sent[0][1] === 'p1' && m.crowns.length === 1 && m.crowns[0].panel === 'player-panel' && m.crowns[0].name === '아주긴닉네임플레이어', { sent, crowns: m.crowns });
    check('transfer: list closed after confirming', !menuOpen);
    await page.screenshot({ path: path.join(out, 'transfer-3-after-390.png') });
    results.push({ name: 'transfer-flow', crowns: m.crowns, options, sent });
    await context.close();
  }
  // Automatic succession stand-in in the waiting room: hostId moves (seated → crown moves; unseated → header mark).
  {
    const { page, context } = await open('/lobby?host=me', [390, 844], 'auto');
    await bringIntoView(page);
    const crownName = () => page.evaluate(() => [...document.querySelectorAll('[data-testid="panel-host"]')].map(c => c.closest('[data-testid="player-panel"]').querySelector('[data-testid="panel-name"]').textContent));
    const a = await crownName();
    await page.evaluate(() => window.setHost('p2')); await page.waitForTimeout(300);
    const b = await crownName();
    await page.evaluate(() => window.setHost('w1')); await page.waitForTimeout(300);
    const c = await crownName(), mark = await page.evaluate(() => document.querySelector('[data-testid="host-mark"]')?.getAttribute('aria-label'));
    check('succession: crown follows hostId (나 → 민수), then a seatless host moves to the header', a.join() === '나' && b.join() === '민수' && c.length === 0 && mark === '방장 관전친구', { a, b, c, mark });
    await context.close();
  }
  await browser.close(); server.close();
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ checks, results, errors }, null, 1));
  for (const c of checks) console.log(c.ok ? 'PASS' : 'FAIL', c.label, c.ok ? '' : JSON.stringify(c.detail));
  const failed = checks.filter(c => !c.ok).length;
  console.log(`checks ${checks.length - failed}/${checks.length} · page errors ${errors.length}`);
  if (errors.length) console.log(errors.join('\n'));
  process.exit(failed || errors.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
