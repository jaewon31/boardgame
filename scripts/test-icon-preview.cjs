// 6-4-2 (FT-UI-012) function icon preview: real RN Web + SVG components in Chrome at 320/360/390/430/768/1440 px.
// Loopback only, no app route, game screen untouched.
// Usage: node scripts/test-icon-preview.cjs           → checks + screenshots in .qa-web/icon-preview
//        node scripts/test-icon-preview.cjs --serve   → http://127.0.0.1:4177/ for manual review (Ctrl+C to stop)
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const root = path.resolve(__dirname, '..'), out = path.resolve(root, process.env.ICON_QA_OUT ?? '.qa-web/icon-preview');
const { build } = require(process.env.ESBUILD_PATH ?? path.join(root, '.qa-web/node_modules/esbuild'));
const serveOnly = process.argv.includes('--serve');
const VIEWPORTS = [[320, 568], [360, 800], [390, 844], [430, 932], [768, 1024], [1440, 900]];
const GLYPH_COUNT = 24; // 6-5-6: + rabbit (R656-11)

/** Overlap / clipping geometry of the in-game chrome and both slide panels (new design). */
const GEOMETRY = () => {
  const box = e => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const hit = (a, b) => a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;
  const q = (sel, rootEl = document) => [...rootEl.querySelectorAll(sel)];
  const visual = el => el.querySelector('[data-testid="metal-icon"],[data-testid="metal-pill"]') ?? el;
  const problems = [];
  const game = document.querySelector('[data-testid="ic-game-new"]'), frame = box(game);
  const header = ['ic-h-menu', 'ic-h-title', 'ic-h-records', 'ic-h-leave'].map(id => [id, box(visual(game.querySelector(`[data-testid="${id}"]`)))]);
  header.forEach(([a, ra], i) => { header.slice(i + 1).forEach(([b, rb]) => { if (hit(ra, rb)) problems.push(`${a}×${b}`); });
    if (ra.l < frame.l - 1 || ra.r > frame.r + 1) problems.push(`${a} off-screen`); });
  const title = box(game.querySelector('[data-testid="ic-h-title"]'));
  const chrome = [['status', box(game.querySelector('[data-testid="ic-status"]'))], ['sound', box(visual(game.querySelector('[data-testid="ic-r-sound"]')))],
    ['unit', box(visual(game.querySelector('[data-testid="ic-r-unit"]')))], ['chat', box(visual(game.querySelector('[data-testid="ic-chat"]')))],
    ['history', box(visual(game.querySelector('[data-testid="ic-history"]')))]];
  chrome.forEach(([a, ra], i) => { chrome.slice(i + 1).forEach(([b, rb]) => { if (hit(ra, rb)) problems.push(`${a}×${b}`); });
    if (ra.l < frame.l - 1 || ra.r > frame.r + 1) problems.push(`${a} off-screen`); });
  // Seats and hero panels are compared with the corner buttons (informational per design: same spots as today).
  const seats = q('[data-testid="ic-seat"] [data-testid="panel-box"], [data-testid="ic-seat"] [data-testid="panel-avatar"]', game).map(box);
  const seatHits = chrome.filter(([, r]) => seats.some(s => hit(r, s))).map(([n]) => n);
  const legacy = document.querySelector('[data-testid="ic-game-legacy"]');
  const legacySeats = q('[data-testid="ic-seat"] [data-testid="panel-box"], [data-testid="ic-seat"] [data-testid="panel-avatar"]', legacy).map(box);
  const legacyCorners = ['ic-chat', 'ic-history'].map(id => box(legacy.querySelector(`[data-testid="${id}"]`).firstElementChild));
  const legacySeatHits = legacyCorners.filter(r => legacySeats.some(s => hit(r, s))).length;
  // Slide panels: the drawer fits the screen and every label fits its pill.
  const drawers = ['ic-drawer-new', 'ic-history-new'].map(id => box(document.querySelector(`[data-testid="${id}"]`)));
  drawers.forEach((d, i) => { if (d.r > innerWidth + 1) problems.push(`panel${i} off-screen`); });
  return { problems, titleWidth: Math.round(title.w), seatHits, legacySeatHits };
};

(async () => {
  const result = await build({ entryPoints: [path.join(root, 'apps/mobile/test/browser/icon-preview-fixture.jsx')], bundle: true, write: false,
    platform: 'browser', format: 'iife', jsx: 'automatic', define: { __DEV__: 'false', 'process.env.NODE_ENV': '"production"', global: 'globalThis' },
    resolveExtensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json'],
    loader: { '.otf': 'dataurl', '.ttf': 'dataurl', '.woff': 'dataurl', '.jpg': 'dataurl', '.png': 'dataurl' },
    alias: { '@react-native/assets-registry/registry': path.join(root, 'node_modules/react-native-web/dist/modules/AssetRegistry/index.js'),
      'react-native': path.join(root, 'apps/mobile/test/browser/native-web-shim.js'),
      'react-native-svg': path.join(root, 'node_modules/react-native-svg/src/ReactNativeSVG.web.ts'),
      'expo-asset': path.join(root, 'apps/mobile/test/browser/expo-asset-stub.js') } });
  const html = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Table Mate · 기능성 아이콘 프리뷰</title>' +
    '<style>body{margin:0;background:#070D0C}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>';
  const server = http.createServer((req, res) => { res.setHeader('Cache-Control', 'no-store');
    if (req.url === '/bundle.js') { res.setHeader('Content-Type', 'text/javascript; charset=utf-8'); res.end(result.outputFiles[0].text); }
    else { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(html); } });
  await new Promise(resolve => server.listen(serveOnly ? Number(process.env.PORT || 4177) : 0, '127.0.0.1', resolve));
  if (serveOnly) { console.log(`Icon preview: http://127.0.0.1:${server.address().port}/  (Ctrl+C to stop)`); return; }
  const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? path.join(root, '.qa-web/node_modules/playwright'));
  fs.mkdirSync(out, { recursive: true });
  let browser; const errors = [], checks = [], info = [];
  const check = (label, ok) => { checks.push({ label, ok: !!ok }); };
  try {
    browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome' });
    const page = await browser.newPage({ deviceScaleFactor: 2 });
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.getByTestId('ic-game-legacy').waitFor();
    await page.evaluate(async () => { await document.fonts.load('600 14px "TM Inter"', '채팅 Chat'); await document.fonts.ready; });

    const set = await page.getByTestId('ic-set').evaluate(e => [...e.querySelectorAll('[data-testid^="icon-glyph-"]')].map(g => g.getAttribute('data-testid')));
    check(`set: ${GLYPH_COUNT} distinct symbols (${set.length})`, set.length === GLYPH_COUNT && new Set(set).size === GLYPH_COUNT);
    const empty = await page.getByTestId('ic-set').evaluate(e => [...e.querySelectorAll('svg[data-testid^="icon-glyph-"]')].filter(svg => {
      const b = svg.getBBox(); return !(Math.max(b.width, b.height) > 12 && Math.min(b.width, b.height) > 5); }).map(svg => svg.getAttribute('data-testid')));
    check(`set: every symbol draws a non-empty shape ${empty.join(' ')}`, empty.length === 0);
    // The symbol must paint above its frame (a positioned frame once hid every symbol on web).
    // Positioned layers paint over static ones, so the symbol's wrapper must be positioned and come after the frame.
    const hidden = await page.evaluate(() => [...document.querySelectorAll('[data-testid="metal-icon"],[data-testid="metal-pill"]')].filter(t => {
      const g = t.querySelector('svg[data-testid^="icon-glyph-"]'), f = t.querySelector('[data-testid="metal-frame"]');
      if (!g) return true; const w = g.parentElement;
      return w === t || getComputedStyle(w).position === 'static' || (f && (f.compareDocumentPosition(w) & Node.DOCUMENT_POSITION_FOLLOWING) === 0); }).length);
    check(`symbols paint above their frames (hidden ${hidden})`, hidden === 0);
    check('compare: 19 current → new rows', await page.getByTestId('ic-compare-row').count() === 19);
    const st = await page.getByTestId('ic-states').evaluate(e => ({ cells: e.querySelectorAll('[data-testid="ic-state"]').length,
      halos: e.querySelectorAll('[data-testid="metal-halo"]').length, badges: e.querySelectorAll('[data-testid="icon-badge"]').length,
      disabled: e.querySelectorAll('[aria-disabled="true"]').length }));
    check(`states: 12 cells, halo only on the 2 active ones, 3 badges, 2 disabled (${JSON.stringify(st)})`, st.cells === 12 && st.halos === 2 && st.badges === 3 && st.disabled === 2);
    // Danger glyph is coral, disabled glyph is grey, default glyph is champagne (first gradient stop).
    const stops = await page.getByTestId('ic-states').evaluate(e => [...e.querySelectorAll('[data-testid^="icon-glyph-"] stop:first-child')].map(s => (s.getAttribute('stop-color') || s.style.stopColor || '').toUpperCase()));
    // 6-5-1: the danger symbol sits on a ruby face, so it is ivory-champagne (was coral on green).
    check(`states: champagne / bright / grey / ivory-on-ruby symbols (${[...new Set(stops)].join(' ')})`, ['#FBEFC9', '#FFF8E2', '#C4C8C5', '#FFF3E4'].every(c => stops.includes(c)));
    check('no animation on icons (static frames and symbols)', await page.evaluate(() => document.getAnimations().filter(a => a.effect?.target?.closest?.('[data-testid="metal-frame"],[data-testid^="icon-glyph-"]')).length === 0));
    const ids = await page.evaluate(() => [...document.querySelectorAll('linearGradient[id^="tm-"], radialGradient[id^="tm-"]')].map(g => g.id));
    check(`gradient ids unique (${ids.length})`, ids.length > 0 && new Set(ids).size === ids.length);
    check('no SVG filters used', await page.evaluate(() => document.querySelectorAll('[data-testid="metal-frame"] filter, [data-testid^="icon-glyph-"] filter').length === 0));
    const ink = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid="ic-labels"] [data-testid="icon-label"]')).color);
    check(`label ink is flat ivory (${ink})`, ink === 'rgb(242, 235, 217)');
    const shadow = await page.evaluate(() => [...document.querySelectorAll('[data-testid="icon-label"],[data-testid="icon-caption"]')].every(t => getComputedStyle(t).textShadow === 'none'));
    check('labels have no text shadow', shadow);
    const weights = await page.evaluate(() => [...new Set([...document.querySelectorAll('[data-testid="icon-label"],[data-testid="icon-caption"]')].map(t => getComputedStyle(t).fontWeight))]);
    check(`labels are Medium/SemiBold (${weights.join('/')})`, weights.every(w => w === '500' || w === '600'));
    // Every icon button of the new design is at least 44×44 px to touch (web has no hitSlop).
    const small = await page.evaluate(() => [...document.querySelectorAll('[data-testid="ic-set"], [data-testid="ic-states"], [data-testid="ic-sizes"], [data-testid="ic-labels"], [data-testid="ic-new"], [data-testid="ic-game-new"], [data-testid="ic-drawer-new"], [data-testid="ic-history-new"]')]
      .flatMap(s => [...s.querySelectorAll('[role="button"]')]).filter(b => b.querySelector('[data-testid="metal-frame"]'))
      .map(b => b.getBoundingClientRect()).filter(r => r.width < 43.5 || r.height < 43.5).map(r => `${Math.round(r.width)}×${Math.round(r.height)}`));
    check(`touch targets ≥ 44 px ${small.join(' ')}`, small.length === 0);
    const named = await page.evaluate(() => [...document.querySelectorAll('[role="button"]')].filter(b => b.querySelector('[data-testid="metal-frame"]') && !(b.getAttribute('aria-label') || '').trim()).length);
    check('every icon button has an accessible name', named === 0);
    {
      // Pressed: holding a tile darkens the body only (6-4-5: no 1 px sink; 6-5-1 flat face); releasing restores it.
      const btn = page.getByTestId('ic-size-56'); await btn.scrollIntoViewIfNeeded(); const b = await btn.boundingBox();
      const before = await btn.evaluate(e => e.querySelector('[data-testid="metal-icon"]').getBoundingClientRect().top);
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(250);
      const held = await btn.evaluate(e => ({ top: e.querySelector('[data-testid="metal-icon"]').getBoundingClientRect().top, rects: e.querySelectorAll('[data-testid="metal-frame"] rect').length }));
      await page.mouse.up(); await page.waitForTimeout(80);
      const after = await btn.evaluate(e => e.querySelector('[data-testid="metal-frame"]').querySelectorAll('rect').length);
      check(`pressed: does not move and adds the shade layer (${held.top - before}px, ${held.rects}→${after} rects)`, Math.abs(held.top - before) < 0.2 && held.rects === after + 1);
    }

    for (const [w, h] of VIEWPORTS) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(250);
      check(`${w}: no horizontal overflow`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const cut = await page.evaluate(() => [...document.querySelectorAll('[data-testid="icon-label"],[data-testid="icon-caption"]')].filter(t => t.scrollWidth > t.clientWidth + 1).map(t => t.textContent));
      check(`${w}: no icon text cut ${cut.join(',')}`, cut.length === 0);
      // Caption sits under its tile with a clear gap; a pill's text never runs under its symbol or past the pill edge.
      const tight = await page.evaluate(() => {
        const bad = [];
        for (const c of document.querySelectorAll('[data-testid="icon-caption"]')) {
          const tile = c.parentElement.querySelector('[data-testid="metal-icon"]').getBoundingClientRect(), r = c.getBoundingClientRect();
          if (r.top - tile.bottom < 4) bad.push(`caption gap ${c.textContent} ${Math.round(r.top - tile.bottom)}`);
        }
        for (const t of document.querySelectorAll('[data-testid="icon-label"]')) {
          const pill = t.closest('[data-testid="metal-pill"]').getBoundingClientRect(), g = t.closest('[data-testid="metal-pill"]').querySelector('svg[data-testid^="icon-glyph-"]').getBoundingClientRect(), r = t.getBoundingClientRect();
          if (r.left < g.right + 3) bad.push(`label×glyph ${t.textContent}`);
          if (r.right > pill.right - 6 || r.top < pill.top || r.bottom > pill.bottom) bad.push(`label×edge ${t.textContent}`);
        }
        return bad; });
      check(`${w}: icon/text spacing ${tight.join(' | ')}`, tight.length === 0);
      const g = await page.evaluate(GEOMETRY);
      check(`${w}: in-game header and ribbon controls do not overlap ${g.problems.join(' ')}`, g.problems.length === 0);
      check(`${w}: header title keeps ≥ 60 px (${g.titleWidth})`, g.titleWidth >= 60);
      info.push(`${w}: title ${g.titleWidth}px · corner buttons touching seat panels new [${g.seatHits.join(',')}] / current ${g.legacySeatHits}`);
      for (const id of ['ic-set', 'ic-compare', 'ic-states', 'ic-sizes', 'ic-labels', 'ic-panels', 'ic-game-new', 'ic-game-legacy'])
        await page.getByTestId(id).screenshot({ path: path.join(out, `${id.replace('ic-', '')}-${w}.png`) });
    }
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(out, 'full-390.png'), fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(out, 'full-1440.png'), fullPage: true });
    check('page errors: 0', errors.length === 0);
  } finally { await browser?.close(); server.close(); }
  for (const c of checks) console.log(`${c.ok ? 'PASS' : 'FAIL'} ${c.label}`);
  for (const line of info) console.log(`INFO ${line}`);
  if (errors.length) console.log(errors.join('\n'));
  const failed = checks.filter(c => !c.ok).length;
  console.log(`${checks.length - failed}/${checks.length} passed · screenshots: ${path.relative(root, out)}`);
  process.exitCode = failed ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 1; });
