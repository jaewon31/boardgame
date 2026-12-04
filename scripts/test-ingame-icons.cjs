// 6-4-2 (FT-UI-012) in-game function icons on the real GameScreen (ingame-card-chip-fixture.jsx, ?chat=1) at
// 320/360/390/430/768/1440 px, 6 and 10 seats: header (icon-only below 360 px, room line not cut), ribbon, chat,
// hand history, left menu, touch targets, accessible names, no icon animation, the turn neon as the only glow,
// and whether any player panel cuts its chip count (reported, FT-UI-022 scope). Loopback only.
// Usage: node scripts/test-ingame-icons.cjs [label]   → .qa-web/ingame-icons/<label>/
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const root = path.resolve(__dirname, '..');
const label = process.argv.slice(2).find(a => !a.startsWith('--')) ?? 'run', out = path.join(root, '.qa-web/ingame-icons', label);
const { build } = require(process.env.ESBUILD_PATH ?? path.join(root, '.qa-web/node_modules/esbuild'));
const VIEWPORTS = [[320, 568], [360, 800], [390, 844], [430, 932], [768, 1024], [1440, 900]];

const MEASURE = () => {
  const box = e => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const hit = (a, b) => a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;
  const visual = el => el.querySelector('[data-testid="metal-icon"],[data-testid="metal-pill"]') ?? el;
  const q = s => document.querySelector(s), problems = [];
  const header = q('[data-testid="web-game-header"]');
  const title = header.children[1];
  const parts = [['menu', q('[data-testid="side-menu-toggle"]')], ['title', title], ['records', q('[data-testid="records-toggle"]')], ['leave', q('[data-testid="game-leave"]')]];
  for (const [n, e] of parts) if (!e) problems.push(`missing ${n}`);
  const boxes = parts.filter(([, e]) => e).map(([n, e]) => [n, box(n === 'title' ? e : visual(e))]);
  boxes.forEach(([a, ra], i) => boxes.slice(i + 1).forEach(([b, rb]) => { if (hit(ra, rb)) problems.push(`${a}×${b}`); }));
  for (const [n, r] of boxes) if (r.l < -1 || r.r > innerWidth + 1) problems.push(`${n} off-screen`);
  const cutText = [...title.querySelectorAll('div[dir]')].filter(t => t.scrollWidth > t.clientWidth + 1).map(t => t.textContent);
  const headerText = ['records', 'leave'].map(id => !!q(`[data-testid="${id === 'records' ? 'records-toggle' : 'game-leave'}"] [data-testid="icon-label"]`));
  const ribbon = q('[data-testid="web-game-ribbon"]');
  const rib = [['status', ribbon.firstElementChild], ['sound', q('[data-testid="sound-toggle"]')], ['unit', q('[data-testid="unit-toggle"]')],
    ['chat', q('[data-testid="chat-toggle"]')], ['history', q('[data-testid="history-toggle"]')]].filter(([, e]) => e).map(([n, e]) => [n, box(n === 'status' ? e : visual(e))]);
  rib.forEach(([a, ra], i) => rib.slice(i + 1).forEach(([b, rb]) => { if (hit(ra, rb)) problems.push(`${a}×${b}`); }));
  const hdr = box(header);
  for (const [n, r] of rib) if (r.t < hdr.b - 1) problems.push(`${n} over header`);
  // Corner buttons vs player panels and the hero block (cards + panel).
  const panels = [...document.querySelectorAll('[data-testid="web-seat"] [data-testid="panel-box"], [data-testid="web-seat"] [data-testid="panel-avatar"], [data-testid="web-hero"] [data-testid="panel-box"]')].map(box);
  const cornerHits = rib.filter(([n]) => n !== 'status').filter(([, r]) => panels.some(p => hit(r, p))).map(([n]) => n);
  const buttons = [...document.querySelectorAll('[role="button"]')].filter(b => b.querySelector('[data-testid="metal-frame"]'));
  const small = buttons.map(b => box(b)).filter(r => r.w < 43.5 || r.h < 43.5).map(r => `${Math.round(r.w)}×${Math.round(r.h)}`);
  const unnamed = buttons.filter(b => !(b.getAttribute('aria-label') || '').trim()).length;
  const iconAnims = document.getAnimations().filter(a => a.effect?.target?.closest?.('[data-testid="metal-frame"],[data-testid^="icon-glyph-"]')).length;
  const iconHalos = document.querySelectorAll('[data-testid="metal-halo"]').length, turnHalos = document.querySelectorAll('[data-testid="panel-halo"]').length;
  const stackCut = [...document.querySelectorAll('[data-testid="panel-stack"]')].filter(t => t.scrollWidth > t.clientWidth + 1 || /…|\.\.\.$/.test(t.textContent)).map(t => t.textContent);
  const legacyGlyphs = /[☰💬↗⇄]/.test(header.textContent + ribbon.textContent);
  return { problems, cutText, headerText, cornerHits, small, unnamed, iconAnims, iconHalos, turnHalos, stackCut, legacyGlyphs, docW: document.documentElement.scrollWidth };
};
const PANEL = id => {
  const el = document.querySelector(`[data-testid="${id}"]`); if (!el) return { missing: true };
  const r = el.getBoundingClientRect();
  const labels = [...el.querySelectorAll('[data-testid="icon-label"]')].filter(t => t.scrollWidth > t.clientWidth + 1).map(t => t.textContent);
  const small = [...el.querySelectorAll('[role="button"]')].filter(b => b.querySelector('[data-testid="metal-frame"]')).map(b => b.getBoundingClientRect()).filter(b => b.width < 43.5 || b.height < 43.5).length;
  const centred = [...el.querySelectorAll('[data-testid="metal-pill"]')].every(p => { const pr = p.getBoundingClientRect(), g = p.querySelector('svg[data-testid^="icon-glyph-"]').getBoundingClientRect(), t = p.querySelector('[data-testid="icon-label"]').getBoundingClientRect();
    return Math.abs((g.left - pr.left) - (pr.right - t.right)) < 3; });
  return { off: r.right > innerWidth + 1 || r.left < -1, labels, small, centred, pills: el.querySelectorAll('[data-testid="metal-pill"]').length };
};

(async () => {
  const result = await build({ entryPoints: [path.join(root, 'apps/mobile/test/browser/ingame-card-chip-fixture.jsx')], bundle: true, write: false, logLevel: 'error',
    plugins: [{ name: 'offline-friends', setup(b) {
      b.onResolve({ filter: /\/useFriends$/ }, () => ({ path: 'friends', namespace: 'fixture' }));
      b.onResolve({ filter: /\/FriendStatsScreen$/ }, () => ({ path: 'stats', namespace: 'fixture' }));
      b.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path: p }) => ({ contents: p === 'friends' ? 'export const useFriends=()=>({rows:[],busy:false,loading:false,request:()=>{}});' : 'export const FriendStatsScreen=()=>null;', loader: 'js' }));
    } }],
    platform: 'browser', format: 'iife', jsx: 'automatic', define: { __DEV__: 'false', 'process.env.NODE_ENV': '"production"', global: 'globalThis' },
    resolveExtensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json'],
    loader: { '.otf': 'dataurl', '.ttf': 'dataurl', '.woff': 'dataurl', '.jpg': 'dataurl', '.png': 'dataurl', '.mp3': 'dataurl', '.wav': 'dataurl' },
    alias: { '@react-native/assets-registry/registry': path.join(root, 'node_modules/react-native-web/dist/modules/AssetRegistry/index.js'),
      'react-native': path.join(root, 'apps/mobile/test/browser/native-web-shim.js'),
      'react-native-svg': path.join(root, 'node_modules/react-native-svg/src/ReactNativeSVG.web.ts'),
      'expo-asset': path.join(root, 'apps/mobile/test/browser/expo-asset-stub.js') } });
  const html = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body,#root{height:100%;margin:0;display:flex;flex-direction:column}body{background:#0B0908}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>';
  const server = http.createServer((req, res) => { res.setHeader('Cache-Control', 'no-store');
    if (req.url === '/bundle.js') { res.setHeader('Content-Type', 'text/javascript; charset=utf-8'); res.end(result.outputFiles[0].text); }
    else { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(html); } });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? path.join(root, '.qa-web/node_modules/playwright'));
  fs.mkdirSync(out, { recursive: true });
  let browser; const errors = [], checks = [], info = [];
  const check = (l, ok) => checks.push({ label: l, ok: !!ok });
  try {
    browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome' });
    for (const [w, h] of VIEWPORTS) for (const seats of [6, 10]) {
      const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
      page.on('pageerror', e => errors.push(`${w}/${seats}: ${e.message}`));
      await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
      // Opponent on the clock (the neon belongs to a seat); the chat gets one new message from another player.
      await page.goto(`${origin}/?seats=${seats}&scenario=bets&chat=1&actor=p2&approvals=1`);
      await page.getByTestId('web-game-table').waitFor();
      await page.waitForFunction(() => document.querySelectorAll('[data-testid="board-cards"]').length > 0, null, { timeout: 8000 });
      await page.evaluate(async () => { await document.fonts.ready; window.addChat('안녕'); });
      await page.waitForTimeout(400);
      const tag = `${w}-${seats}p`, m = await page.evaluate(MEASURE);
      check(`${tag}: header/ribbon/corner icons do not overlap or leave the screen ${m.problems.join(' ')}`, m.problems.length === 0 && m.docW <= w + 1);
      check(`${tag}: room line not cut (${m.cutText.join(' | ') || 'ok'})`, m.cutText.length === 0);
      check(`${tag}: header text ${w < 400 ? 'hidden (icons only)' : 'shown'} for records/leave (${m.headerText})`, m.headerText.every(t => t === (w >= 400)));
      check(`${tag}: icon buttons ≥ 44 px ${m.small.join(' ')}`, m.small.length === 0);
      check(`${tag}: icon buttons named`, m.unnamed === 0);
      check(`${tag}: no legacy ☰ 💬 ↗ ⇄ in header/ribbon`, !m.legacyGlyphs);
      check(`${tag}: icons static, turn neon is the only glow (icon halos ${m.iconHalos}, icon animations ${m.iconAnims}, turn halos ${m.turnHalos})`, m.iconHalos === 0 && m.iconAnims === 0 && m.turnHalos > 0);
      check(`${tag}: chat unread badge`, await page.getByTestId('chat-unread').count() === 1);
      if (m.cornerHits.length) info.push(`${tag}: corner buttons touch a panel: ${m.cornerHits.join(',')}`);
      if (m.stackCut.length) info.push(`${tag}: chip count cut in a player panel: ${m.stackCut.join(', ')}`);
      await page.screenshot({ path: path.join(out, `table-${tag}.png`) });
      if (seats === 6) {
        await page.getByTestId('side-menu-toggle').click(); await page.getByTestId('side-menu').waitFor();
        const d = await page.evaluate(PANEL, 'side-menu');
        check(`${tag}: left menu fits, ${d.pills} pills centred, labels whole, 44 px (${JSON.stringify(d)})`, !d.off && d.labels.length === 0 && d.small === 0 && d.centred && d.pills >= 3);
        await page.screenshot({ path: path.join(out, `menu-${tag}.png`) });
        await page.getByRole('button', { name: '메뉴 닫기', exact: true }).click();
        await page.getByTestId('history-toggle').click(); await page.getByTestId('web-review').waitFor();
        const r = await page.evaluate(PANEL, 'web-review');
        check(`${tag}: hand history header icons fit and are 44 px (${JSON.stringify(r)})`, !r.off && r.small === 0 && await page.getByTestId('history-toggle').count() === 0);
        await page.screenshot({ path: path.join(out, `history-${tag}.png`) });
        await page.getByRole('button', { name: '히스토리 닫기' }).click();
        await page.getByTestId('chat-toggle').click(); await page.getByTestId('chat-input').waitFor();
        await page.screenshot({ path: path.join(out, `chat-${tag}.png`) });
        check(`${tag}: chat close and send keep their names`, await page.getByRole('button', { name: '채팅 닫기' }).count() >= 1 && await page.getByTestId('chat-send').getAttribute('aria-label') === '보내기');
      }
      await page.close();
    }
    check('page errors: 0', errors.length === 0);
  } finally { await browser?.close(); server.close(); }
  for (const c of checks) console.log(`${c.ok ? 'PASS' : 'FAIL'} ${c.label}`);
  for (const l of info) console.log(`INFO ${l}`);
  if (errors.length) console.log(errors.join('\n'));
  const failed = checks.filter(c => !c.ok).length;
  console.log(`IN-GAME ICONS [${label}] ${checks.length - failed}/${checks.length} passed → ${path.relative(root, out)}`);
  process.exitCode = failed ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 1; });
