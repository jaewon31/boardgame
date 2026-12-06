// FT-UI-021 in-game card & chip check: the real GameScreen (ingame-card-chip-fixture.jsx) with synthetic edge
// states at 2–10 seats and 320/360/390/430/768/1440 px. Measures overlap/clipping between seats, bets, board,
// hero, actions and header, truncated bet labels, and (with --expect-new) that every card/bet uses the new design.
// Loopback only, no server state. Usage:
//   node scripts/test-ingame-card-chip.cjs [label] [--expect-new] [--src=<copy of an older repo root>]   → .qa-web/ingame-card-chip/<label>/
//   node scripts/test-ingame-card-chip.cjs --serve                  → http://127.0.0.1:4175/?seats=10&scenario=bets
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2), serveOnly = args.includes('--serve'), expectNew = args.includes('--expect-new');
const label = args.find(a => !a.startsWith('--')) ?? 'run', out = path.join(root, '.qa-web/ingame-card-chip', label);
const src = path.resolve(root, (args.find(a => a.startsWith('--src=')) ?? '--src=.').slice(6));
const { build } = require(process.env.ESBUILD_PATH ?? path.join(root, '.qa-web/node_modules/esbuild'));
const VIEWPORTS = [[320, 568], [360, 800], [390, 844], [430, 932], [768, 1024], [1440, 900]];
const MATRIX = [['bets', [2, 3, 4, 5, 6, 7, 8, 9, 10]], ['sidepot', [4, 6, 10]], ['runout', [3, 6, 10]], ['showdown', [3, 6, 10]], ['rabbit', [2, 6, 10]]];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const { FELT, feltViolations } = require('./felt-check.cjs');

const MEASURE = () => {
  const rect = e => { const b = e.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
  const all = s => [...document.querySelectorAll(s)].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; });
  const scroller = document.querySelector('[data-testid="table-seat-scroll"]'), view = scroller?.getBoundingClientRect();
  const clip = (e, r) => { if (!view || !scroller.contains(e)) return r; const x = Math.max(r.x, view.x), y = Math.max(r.y, view.y), x2 = Math.min(r.x + r.w, view.x + view.width), y2 = Math.min(r.y + r.h, view.y + view.height);
    return x2 > x && y2 > y ? { x: Math.round(x), y: Math.round(y), w: Math.round(x2 - x), h: Math.round(y2 - y) } : null; };
  const items = [];
  for (const [kind, sel] of [['seat', '[data-testid="web-seat"]'], ['empty', '[data-testid="table-empty-seat"],[data-testid="table-seat"]'], ['hero', '[data-testid="web-hero"]'],
    ['board', '[data-testid="board-cards"]'], ['bet', '[data-testid="seat-bet"]'], ['herobet', '[data-testid="hero-bet"]'],
    ['actions', '[data-testid="web-game-actions"],[data-testid="web-game-preactions"]'], ['header', '[data-testid="web-game-header"]'],
    ['control', '[data-testid="side-menu-toggle"],[data-testid="history-toggle"],[data-testid="chat-toggle"],[data-testid="web-game-ribbon"] > *']])
    all(sel).forEach((e, i) => { const lab = e.getAttribute('aria-label') ?? `${kind}${i}`;
      // FT-UI-022 panels: measure the visible parts (a whole-seat box would include the empty space beside the card strip).
      const parts = (kind === 'seat' || kind === 'empty' || kind === 'hero') ? [...e.querySelectorAll('[data-testid="panel-box"],[data-testid="panel-avatar"],[data-testid="panel-cards"],[data-testid="panel-badges"],[data-testid="panel-status"] > *,[data-testid="empty-ring"]')].filter(p => { const b = p.getBoundingClientRect(); return b.width > 0 && b.height > 0; }) : [];
      for (const part of parts.length ? parts : [e]) { const r = clip(part, rect(part)); if (r) items.push({ kind, label: lab, ...r }); } });
  // Bet labels must show the whole amount (numberOfLines=1 would otherwise cut it with an ellipsis).
  const truncated = all('[data-testid="seat-bet"] div[dir], [data-testid="hero-bet"] div[dir]').filter(t => t.scrollWidth > t.clientWidth + 1).map(t => t.textContent);
  const tableSvgs = all('[data-testid="web-game-table"] svg');
  const cardSvgs = tableSvgs.filter(s => s.getAttribute('viewBox') === '0 0 100 140');
  const backs = cardSvgs.filter(s => s.querySelector('image[href]')).length;
  const ivory = cardSvgs.filter(s => [...s.querySelectorAll('rect')].some(r => (r.getAttribute('fill') || '').toUpperCase() === '#F4EEDD')).length;
  // Text-only pills carry no chip art by design: 'text' (the amount alone) and, since 6-4-6 (FT-UI-025), 'short' (the amount
  // written short, 1M / 45K). 6-5-6 (R656-05): those are checked for what they must be instead of being counted as missing
  // art — no chip picture, a visible label, and for 'short' a label shorter than the full amount (the accessible name).
  const allPills = all('[data-testid="seat-bet"], [data-testid="hero-bet"]');
  const textOnly = e => ['text', 'short'].includes(e.getAttribute('data-bet-variant'));
  const pills = allPills.filter(e => !textOnly(e));
  const betSvgs = pills.filter(e => e.querySelector('svg')).length;
  const bets = pills.length;
  const textPills = allPills.filter(textOnly).map(e => ({ variant: e.getAttribute('data-bet-variant'), label: e.textContent, full: e.getAttribute('aria-label') ?? '', art: !!e.querySelector('svg') }));
  return { vw: innerWidth, vh: innerHeight, docW: document.documentElement.scrollWidth, scroll: !!scroller, items, truncated, cards: cardSvgs.length, ivory, backs, bets, betSvgs, textPills,
    betTexts: all('[data-testid="seat-bet"], [data-testid="hero-bet"]').map(e => e.textContent) };
};
function analyse(m) {
  const problems = [];
  const hit = (a, b) => a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;
  const inside = (a, b) => a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.w <= b.x + b.w + 1 && a.y + a.h <= b.y + b.h + 1;
  const items = m.items;
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const a = items[i], b = items[j];
    if ([a.kind, b.kind].includes('header') && [a.kind, b.kind].includes('control')) continue;
    // The hero's own bet sits inside the hero block by design.
    if ((a.kind === 'herobet' && b.kind === 'hero') || (b.kind === 'herobet' && a.kind === 'hero') || inside(a, b) || inside(b, a)) continue;
    if (a.kind === b.kind && a.label === b.label) continue; // parts of one seat
    if (hit(a, b)) problems.push(`overlap ${a.kind}:${a.label} × ${b.kind}:${b.label}`);
  }
  if (!m.scroll) for (const i of items) if (i.x < -1 || i.y < -1 || i.x + i.w > m.vw + 1 || i.y + i.h > m.vh + 1) problems.push(`clipped ${i.kind}:${i.label}`);
  if (m.docW > m.vw + 1) problems.push(`horizontal overflow ${m.docW}>${m.vw}`);
  for (const t of m.truncated) problems.push(`bet label cut: ${t}`);
  return problems;
}

(async () => {
  const result = await build({ entryPoints: [path.join(src, 'apps/mobile/test/browser/ingame-card-chip-fixture.jsx')], bundle: true, write: false, nodePaths: [path.join(root, 'node_modules')],
    plugins: [{ name: 'offline-friends', setup(b) {
      b.onResolve({ filter: /\/useFriends$/ }, () => ({ path: 'friends', namespace: 'fixture' }));
      b.onResolve({ filter: /\/FriendStatsScreen$/ }, () => ({ path: 'stats', namespace: 'fixture' }));
      b.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path: p }) => ({ contents: p === 'friends' ? 'export const useFriends=()=>({rows:[],busy:false,loading:false,request:()=>{}});' : 'export const FriendStatsScreen=()=>null;', loader: 'js' }));
    } }],
    platform: 'browser', format: 'iife', jsx: 'automatic', define: { __DEV__: 'false', 'process.env.NODE_ENV': '"production"', global: 'globalThis' },
    resolveExtensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json'],
    alias: { '@react-native/assets-registry/registry': path.join(root, 'node_modules/react-native-web/dist/modules/AssetRegistry/index.js'),
      '@boardgame/shared': path.join(src, 'packages/shared/src/index.ts'), 'react-native': path.join(src, 'apps/mobile/test/browser/native-web-shim.js'), 'react-native-svg': path.join(root, 'node_modules/react-native-svg/src/ReactNativeSVG.web.ts'),
      'expo-asset': path.join(src, 'apps/mobile/test/browser/expo-asset-stub.js') },
    loader: { '.png': 'dataurl', '.jpg': 'dataurl', '.wav': 'dataurl', '.otf': 'dataurl', '.ttf': 'dataurl', '.woff': 'dataurl' }, logLevel: 'error' });
  const html = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Table Mate · 인게임 카드 칩</title>' +
    '<style>html,body,#root{height:100%;margin:0;display:flex;flex-direction:column}body{background:#0B0908}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>';
  const server = http.createServer((req, res) => { res.setHeader('Cache-Control', 'no-store');
    if (req.url === '/bundle.js') { res.setHeader('Content-Type', 'text/javascript; charset=utf-8'); res.end(result.outputFiles[0].text); }
    else { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(html); } });
  await new Promise(resolve => server.listen(serveOnly ? Number(process.env.PORT || 4175) : 0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  if (serveOnly) { console.log(`In-game card/chip fixture: ${origin}/?seats=10&scenario=bets  (scenario: bets|sidepot|runout|showdown|rabbit, Ctrl+C to stop)`); return; }
  const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? path.join(root, '.qa-web/node_modules/playwright'));
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome' });
  const shots = [], errors = [], features = [];
  try {
    const context = await browser.newContext({ deviceScaleFactor: 2, locale: 'ko-KR' });
    await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
    const open = async (scenario, seats, w, h) => {
      await page.setViewportSize({ width: w, height: h });
      await page.goto(`${origin}/?seats=${seats}&scenario=${scenario}`);
      await page.getByTestId('web-game-table').waitFor();
      await page.waitForFunction(() => document.querySelectorAll('[data-testid="board-cards"]').length > 0, null, { timeout: 8000 });
      await page.evaluate(() => document.fonts.ready);
      let m = await page.evaluate(MEASURE);
      for (let i = 0; i < 20; i++) { await sleep(120); const next = await page.evaluate(MEASURE); if (JSON.stringify(next) === JSON.stringify(m)) break; m = next; }
      return m;
    };
    for (const [scenario, seatList] of MATRIX) for (const seats of seatList) for (const [w, h] of VIEWPORTS) {
      const m = await open(scenario, seats, w, h), problems = analyse(m), file = `${scenario}-${seats}p-${w}.png`;
      // Bets (chip pile + amount) fully inside the felt.
      const felt = await page.evaluate(feltViolations, FELT);
      for (const t of felt.outside) problems.push(`bet outside felt: ${t}`);
      if (expectNew) {
        // Each classic card uses the ivory SVG face or the shared PNG back.
        if (m.cards === 0 || m.ivory + m.backs !== m.cards) problems.push(`cards not in the classic design ${m.ivory + m.backs}/${m.cards}`);
        if (m.bets && m.betSvgs < m.bets) problems.push(`bets without chip art ${m.betSvgs}/${m.bets}`);
        for (const t of m.textPills) {
          if (t.art) problems.push(`text-only bet (${t.variant}) draws chip art: ${t.label}`);
          if (!t.label.trim()) problems.push(`text-only bet (${t.variant}) without an amount`);
          if (t.variant === 'short' && !(t.label.length < t.full.length)) problems.push(`short bet label not shorter than the full amount: ${t.label} / ${t.full}`);
        }
      }
      await page.screenshot({ path: path.join(out, file) });
      shots.push({ file, scenario, seats, viewport: `${w}x${h}`, problems, scroll: m.scroll, cards: m.cards, ivory: m.ivory, backs: m.backs, bets: m.bets, betSvgs: m.betSvgs, textPills: m.textPills, betTexts: m.betTexts });
    }
    // Feature spot checks at 390 × 844 (10 seats).
    const feature = async (name, scenario, act, verify) => {
      await open(scenario, 10, 390, 844); await act(); await sleep(450);
      const ok = await verify(); await page.screenshot({ path: path.join(out, `feature-${name}-390.png`) }); features.push({ name, ok });
    };
    await feature('bb-unit', 'bets', () => page.getByRole('button', { name: '칩과 BB 표시 전환' }).click(),
      async () => (await page.getByTestId('hero-bet').textContent()).includes('BB') && (await page.getByTestId('seat-bet').first().textContent()).includes('BB'));
    await page.getByRole('button', { name: '칩과 BB 표시 전환' }).click(); // restore chips for the following pages (stored setting)
    await feature('review', 'showdown', () => page.getByTestId('history-toggle').click(),
      async () => (await page.getByTestId('web-review').count()) === 1 && (await page.getByTestId('web-review').locator('svg[viewBox="0 0 100 140"]').count()) >= 6);
    await feature('showdown-winning-five', 'showdown', async () => {}, async () => (await page.locator('[data-testid="web-game-table"] svg[viewBox="0 0 100 140"]').count()) >= 10);
    await feature('rabbit', 'rabbit', async () => {}, async () => (await page.getByTestId('board-cards').locator('svg').count()) === 5);
    await feature('runout-revealed', 'runout', async () => {}, async () => (await page.locator('[data-testid="web-seat"] svg[viewBox="0 0 100 140"]').count()) >= 4);
  } catch (e) { errors.push('HARNESS: ' + (e.stack ?? e)); }
  finally {
    await browser.close(); server.close();
    const failing = shots.filter(s => s.problems.length);
    fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ label, expectNew, shots, features, errors }, null, 2));
    console.log(`IN-GAME CARD/CHIP [${label}] ${shots.length} shots · ${failing.length} with problems · features ${features.filter(f => f.ok).length}/${features.length} · ${errors.length} errors → ${path.relative(root, out)}`);
    const byProblem = {};
    for (const s of failing) for (const p of s.problems) (byProblem[p.replace(/\d+$/, '#')] ??= []).push(`${s.scenario}-${s.seats}p-${s.viewport}`);
    for (const [p, where] of Object.entries(byProblem)) console.log(`  ${p}  (${where.length}) ${where.slice(0, 6).join(' ')}${where.length > 6 ? ' …' : ''}`);
    for (const f of features.filter(f => !f.ok)) console.log('  FEATURE FAIL', f.name);
    for (const e of errors.slice(0, 10)) console.log('  ERROR', e.slice(0, 300));
    if (failing.length || errors.length || features.some(f => !f.ok)) process.exitCode = 1;
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
