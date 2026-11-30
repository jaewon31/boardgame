// 6-4-1 (FT-UI-022) player panel preview: real RN Web + SVG components in Chrome at 320/360/390/430/768/1440 px.
// Loopback only, no app route, game screen untouched.
// Usage: node scripts/test-player-panel-preview.cjs           → checks + screenshots in .qa-web/player-panel-preview
//        node scripts/test-player-panel-preview.cjs --serve   → http://127.0.0.1:4176/ for manual review (Ctrl+C to stop)
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..'), out = path.resolve(root, process.env.PANEL_QA_OUT ?? '.qa-web/player-panel-preview');
const { build } = require(process.env.ESBUILD_PATH ?? path.join(root, '.qa-web/node_modules/esbuild'));
const serveOnly = process.argv.includes('--serve');
const VIEWPORTS = [[320, 568], [360, 800], [390, 844], [430, 932], [768, 1024], [1440, 900]];

/**
 * Visible parts of every seat (panel box, avatar, card backs, badges, status pill / empty ring), bets, board and
 * hero inside one table. Parts are compared one by one (a single bounding box would let the card backs above a
 * panel stretch the seat over the board). Old seats have no parts and are measured as one box.
 */
const TABLE_GEOMETRY = seats => {
  const stage = document.querySelector(`[data-testid="pp-stage-${seats}"]`), frame = stage.getBoundingClientRect();
  const box = e => { const r = e.getBoundingClientRect(); return r.width && r.height ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null; };
  const PARTS = '[data-testid="panel-box"],[data-testid="panel-avatar"],[data-testid="panel-cards"],[data-testid="panel-badges"],[data-testid^="status-"],[data-testid="empty-ring"]';
  const union = el => { let u = null; for (const e of [el, ...el.querySelectorAll('*')]) { const r = box(e); if (!r) continue; u = u ? { l: Math.min(u.l, r.l), t: Math.min(u.t, r.t), r: Math.max(u.r, r.r), b: Math.max(u.b, r.b) } : r; } return u; };
  const partsOf = el => { const list = [...el.querySelectorAll(PARTS)].map(box).filter(Boolean); return list.length ? list : [union(el)]; };
  const seatEls = [...stage.querySelectorAll('[data-testid="pp-seat"]')];
  const seatParts = seatEls.map(s => { const body = s.querySelector('[data-testid="player-panel"],[data-testid^="empty-seat-"],[data-testid="legacy-seat"]') ?? s.firstElementChild; return partsOf(body); });
  const bets = [...stage.querySelectorAll('[data-testid="pp-seat"] [data-testid="pp-bet"]')].map(box);
  const heroEl = stage.querySelector('[data-testid="pp-hero"]');
  const hero = [...[...heroEl.children].slice(0, 2).map(box), ...partsOf(heroEl.querySelector('[data-testid="panel-hero"]') ?? heroEl.lastElementChild)].filter(Boolean);
  const board = [box(stage.querySelector('[data-testid="pp-board"]')), box(stage.querySelector('[data-testid="pp-pot"]'))];
  const hit = (a, b) => a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;
  const any = (as, bs) => as.some(a => bs.some(b => hit(a, b)));
  const off = as => as.some(a => a.l < frame.left - 1 || a.r > frame.right + 1);
  const problems = [];
  seatParts.forEach((a, i) => { seatParts.forEach((b, j) => { if (j > i && any(a, b)) problems.push(`seat${i}×seat${j}`); });
    if (any(a, board)) problems.push(`seat${i}×board`); if (any(a, hero)) problems.push(`seat${i}×hero`); if (off(a)) problems.push(`seat${i} off-screen`); });
  bets.forEach((a, i) => { seatParts.forEach((b, j) => { if (any([a], b)) problems.push(`bet${i}×seat${j}`); }); bets.forEach((b, j) => { if (j > i && hit(a, b)) problems.push(`bet${i}×bet${j}`); });
    if (any([a], board)) problems.push(`bet${i}×board`); if (any([a], hero)) problems.push(`bet${i}×hero`); if (off([a])) problems.push(`bet${i} off-screen`); });
  const heights = [...stage.querySelectorAll('[data-testid="player-panel"]')].map(e => Math.round(e.getBoundingClientRect().height));
  const timers = [...stage.querySelectorAll('[data-testid="status-timer"]')].map(e => e.closest('[data-testid="pp-hero"]') ? 'hero' : 'seat');
  return { problems, heights: [...new Set(heights)], timers, seats: seatEls.length };
};

(async () => {
  const result = await build({ entryPoints: [path.join(root, 'apps/mobile/test/browser/player-panel-preview-fixture.jsx')], bundle: true, write: false,
    platform: 'browser', format: 'iife', jsx: 'automatic', define: { __DEV__: 'false', 'process.env.NODE_ENV': '"production"', global: 'globalThis' },
    resolveExtensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json'],
    loader: { '.otf': 'dataurl', '.ttf': 'dataurl', '.woff': 'dataurl', '.jpg': 'dataurl', '.png': 'dataurl' },
    alias: { '@react-native/assets-registry/registry': path.join(root, 'node_modules/react-native-web/dist/modules/AssetRegistry/index.js'),
      'react-native': path.join(root, 'apps/mobile/test/browser/native-web-shim.js'),
      'react-native-svg': path.join(root, 'node_modules/react-native-svg/src/ReactNativeSVG.web.ts'),
      'expo-asset': path.join(root, 'apps/mobile/test/browser/expo-asset-stub.js') } });
  const html = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Table Mate · 플레이어 패널 프리뷰</title>' +
    '<style>body{margin:0;background:#070D0C}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>';
  const server = http.createServer((req, res) => { res.setHeader('Cache-Control', 'no-store');
    if (req.url === '/bundle.js') { res.setHeader('Content-Type', 'text/javascript; charset=utf-8'); res.end(result.outputFiles[0].text); }
    else { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(html); } });
  await new Promise(resolve => server.listen(serveOnly ? Number(process.env.PORT || 4176) : 0, '127.0.0.1', resolve));
  if (serveOnly) { console.log(`Player panel preview: http://127.0.0.1:${server.address().port}/  (Ctrl+C to stop)`); return; }
  const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? path.join(root, '.qa-web/node_modules/playwright'));
  fs.mkdirSync(out, { recursive: true });
  let browser; const errors = [], checks = [], tables = {}, knownSeen = new Set();
  const KNOWN = { '320-10': ['bet1×seat0'] };
  // Failed checks are collected (the run still captures every screenshot) and fail the run at the end.
  const check = (label, ok) => { checks.push({ label, ok: !!ok }); };
  try {
    browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome' });
    const page = await browser.newPage({ deviceScaleFactor: 2 });
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.getByTestId('pp-table-10').waitFor();
    await page.evaluate(async () => { await document.fonts.load('600 12px "TM Inter"', '1,000,000'); await document.fonts.ready; });
    check('12 animal avatars', (await Promise.all(['cat', 'dog', 'fox', 'bear', 'panda', 'rabbit', 'tiger', 'owl', 'raccoon', 'chick', 'koala', 'penguin'].map(k => page.getByTestId(`avatar-${k}`).count()))).every(n => n === 1));
    check('photo slot uses the same frame', await page.getByTestId('avatar-photo-slot').count() === 1);
    check('20 state columns (17 player states + 3 empty seats)', await page.getByTestId('pp-state').count() === 20);
    check('every state shows legacy and new side by side', await page.getByTestId('pp-states').getByTestId('legacy-seat').count() === 17 && await page.getByTestId('pp-states').getByTestId('player-panel').count() === 17);
    check('states: winner/allin/fold/timer/contribution/action pills present', (await Promise.all(['status-winner', 'status-allin', 'status-fold', 'status-timer', 'status-contribution', 'status-action'].map(id => page.getByTestId('pp-states').getByTestId(id).count()))).every(n => n > 0));
    check('connection marks on the avatar (offline/reconnect/left)', (await Promise.all(['avatar-mark-offline', 'avatar-mark-reconnect', 'avatar-mark-left'].map(id => page.getByTestId('pp-states').getByTestId(id).count()))).every(n => n > 0));
    // ── Turn glow comparison (round 2) ──
    const halos = await Promise.all(['basic', 'strong', 'animated', 'fallback'].map(k => page.getByTestId(`glow-row-${k}`).getByTestId('panel-halo').count()));
    check(`glow: halo only on the 4 turn panels per strong/animated/fallback row, none on basic (${halos.join('/')})`, halos[0] === 0 && halos.slice(1).every(n => n === 4));
    check('glow: the normal player beside them has no halo', await page.getByTestId('pp-glow-compare').locator('[data-testid="player-panel"]:not(:has([data-testid="status-timer"])) [data-testid="panel-halo"]').count() === 0);
    const phase = await page.getByTestId('glow-row-strong').locator('[data-testid="glow-cell"] [data-testid="panel-box"]').evaluateAll(n => n.map(e => getComputedStyle(e).borderTopColor));
    check(`glow: rim colour changes at 50 % and 20 % (${phase.join(' | ')})`, new Set(phase).size === 3);
    // Seconds stay readable on the timer pill in every phase (WCAG 4.5:1 against the pill fill).
    const contrast = await page.getByTestId('glow-row-strong').locator('[data-testid="status-timer"]').evaluateAll(n => n.map(e => {
      const rgb = c => c.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
      const lum = c => { const [r, g, b] = rgb(c); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const fg = lum(getComputedStyle(e.querySelector('div[dir]')).color), bg = lum('rgb(10,12,11)');
      return +((Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05)).toFixed(2); }));
    check(`glow: timer seconds contrast ≥ 4.5 (${contrast.join(', ')})`, contrast.every(c => c >= 4.5));
    const haloOpacity = k => page.getByTestId(`glow-row-${k}`).getByTestId('panel-halo').first().evaluate(e => +getComputedStyle(e).opacity);
    // Sample over more than one breath (the loop starts shortly after mount): range ≥ 0.15, never below the 0.55 floor.
    await page.waitForTimeout(1500);
    const samples = [];
    for (let i = 0; i < 8; i++) { samples.push(await haloOpacity('animated')); await page.waitForTimeout(250); }
    const s1 = await haloOpacity('strong'); await page.waitForTimeout(400); const s2 = await haloOpacity('strong');
    const lo = Math.min(...samples), hi = Math.max(...samples);
    check(`glow: animated halo breathes ${lo.toFixed(2)}–${hi.toFixed(2)}, strong stays steady (${s1}/${s2})`, hi - lo >= 0.15 && lo >= 0.54 && s1 === 1 && s2 === 1);
    check('glow: sweep only in the animated row', await page.getByTestId('glow-row-animated').getByTestId('avatar-sweep').count() === 4 && await page.getByTestId('glow-row-strong').getByTestId('avatar-sweep').count() === 0);
    const f1 = await haloOpacity('fallback'); await page.waitForTimeout(700); const f2 = await haloOpacity('fallback');
    check(`glow: low-power fallback = static strong look (${f1}/${f2}, no sweep)`, f1 === 1 && f2 === 1 && await page.getByTestId('glow-row-fallback').getByTestId('avatar-sweep').count() === 0);
    check('glow: tables use the adopted animated look by default', await page.getByTestId('pp-table-10').getByTestId('avatar-sweep').count() === 1);
    await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(200);
    await page.getByTestId('pp-glow-compare').screenshot({ path: path.join(out, 'pp-glow-compare-1440.png') });
    await page.waitForTimeout(1300);
    await page.getByTestId('glow-row-animated').screenshot({ path: path.join(out, 'pp-glow-animated-frame2-1440.png') });
    {
      // OS "reduce motion": the animated look shows the strong glow without pulse or sweep.
      const rm = await browser.newPage({ deviceScaleFactor: 1, reducedMotion: 'reduce' });
      rm.on('pageerror', e => errors.push('reduced-motion: ' + e.message));
      await rm.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
      await rm.goto(`http://127.0.0.1:${server.address().port}`); await rm.getByTestId('glow-row-animated').waitFor(); await rm.waitForTimeout(300);
      const o1 = await rm.getByTestId('glow-row-animated').getByTestId('panel-halo').first().evaluate(e => +getComputedStyle(e).opacity);
      await rm.waitForTimeout(900);
      const o2 = await rm.getByTestId('glow-row-animated').getByTestId('panel-halo').first().evaluate(e => +getComputedStyle(e).opacity);
      check(`glow: reduce motion stops pulse and sweep (${o1}/${o2})`, o1 === 1 && o2 === 1 && await rm.getByTestId('avatar-sweep').count() === 0);
      await rm.close();
    }
    const runTables = async (w, label) => {
      for (const n of [6, 10]) {
        const g = await page.evaluate(TABLE_GEOMETRY, n);
        tables[`${w}-${n}-${label}`] = g;
        if (label.startsWith('legacy')) continue;
        // Known exception, temporarily accepted 2026-11-30 (revisit in 6-4-6 or stage 7 mobile work): 320 px · 10 seats — the left column has no free side for the
        // second bet (right = POT pill, above = folded seat, below = next seat's card backs by ~6 px, left = screen edge).
        const known = KNOWN[`${w}-${n}`] ?? [], open = g.problems.filter(p => !known.includes(p));
        for (const p of g.problems.filter(p => known.includes(p))) knownSeen.add(`${w}-${n} ${label}: ${p}`);
        check(`${w} ${label}: ${n}-seat no overlap/clipping ${open.join(' ')}`, open.length === 0);
        check(`${w} ${label}: ${n}-seat panels share one height (${g.heights.join('/')})`, g.heights.length === 1);
        check(`${w} ${label}: ${n}-seat exactly one turn timer on the ${label.includes('mine') ? 'hero' : 'actor'} (${g.timers.join('/')})`, g.timers.length === 1 && g.timers[0] === (label.includes('mine') ? 'hero' : 'seat'));
      }
    };
    for (const [w, h] of VIEWPORTS) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(200);
      check(`${w}: no horizontal overflow`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const cut = await page.evaluate(() => [...document.querySelectorAll('[data-testid="panel-stack"], [data-testid="panel-status"] div[dir]')].filter(t => t.scrollWidth > t.clientWidth + 1).map(t => t.textContent));
      check(`${w}: no stack/status text cut ${cut.join(',')}`, cut.length === 0);
      // Inside each panel: name/stack never under the status pill, card backs never over the name, mark never under the cards.
      const inner = await page.evaluate(() => {
        const R = e => e && e.getBoundingClientRect();
        const hit = (a, b) => a && b && a.width && b.width && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
        const bad = [];
        document.querySelectorAll('[data-testid="player-panel"],[data-testid="panel-hero"]').forEach((el, i) => {
          const name = R(el.querySelector('[data-testid="panel-name"]')), stack = R(el.querySelector('[data-testid="panel-stack"]'));
          const pill = R(el.querySelector('[data-testid="panel-status"] [data-testid^="status-"]'));
          const cards = R(el.querySelector('[data-testid="panel-cards"]')), mark = R(el.querySelector('[data-testid^="avatar-mark-"]'));
          if (hit(pill, name) || hit(pill, stack)) bad.push(`${i}:pill×text`);
          if (hit(cards, name)) bad.push(`${i}:cards×name`);
          if (hit(cards, mark)) bad.push(`${i}:cards×mark`);
        });
        return bad;
      });
      check(`${w}: no overlap inside panels ${inner.join(' ')}`, inner.length === 0);
      await runTables(w, 'new-other');
      await page.screenshot({ path: path.join(out, `preview-${w}.png`), fullPage: true });
      for (const n of [6, 10]) await page.getByTestId(`pp-table-${n}`).screenshot({ path: path.join(out, `table-${n}-${w}-new-other.png`) });
      if (w === 390 || w === 1440) for (const id of ['pp-avatars', 'pp-states', 'pp-hero-compare', 'pp-glow-compare']) await page.getByTestId(id).screenshot({ path: path.join(out, `${id}-${w}.png`) });
      if ([320, 390, 1440].includes(w)) {
        await page.getByTestId('pp-turn-mine').click(); await page.waitForTimeout(120);
        await runTables(w, 'new-mine');
        for (const n of [6, 10]) await page.getByTestId(`pp-table-${n}`).screenshot({ path: path.join(out, `table-${n}-${w}-new-mine.png`) });
        await page.getByTestId('pp-design-legacy').click(); await page.waitForTimeout(120);
        await runTables(w, 'legacy-mine');
        await page.getByTestId('pp-turn-other').click(); await page.waitForTimeout(120);
        await runTables(w, 'legacy-other');
        for (const n of [6, 10]) await page.getByTestId(`pp-table-${n}`).screenshot({ path: path.join(out, `table-${n}-${w}-legacy-other.png`) });
        await page.getByTestId('pp-design-new').click(); await page.waitForTimeout(120);
      }
    }
    check('no page errors', errors.length === 0);
    fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify({ checks, errors, tables }, null, 2));
    const failed = checks.filter(c => !c.ok);
    console.log(`${failed.length ? 'FAIL' : 'PASS'} ${checks.length - failed.length}/${checks.length} · screenshots ${out}`);
    for (const f of failed) console.log('  ✖', f.label);
    for (const k of knownSeen) console.log('  KNOWN (temporarily accepted 2026-11-30, revisit 6-4-6 / stage 7):', k);
    if (failed.length) process.exitCode = 1;
    const legacy = Object.entries(tables).filter(([k, g]) => k.includes('legacy') && g.problems.length).map(([k, g]) => `${k}: ${g.problems.length}`);
    if (legacy.length) console.log('legacy panel overlaps (reference only):', legacy.join(' · '));
  } catch (error) {
    fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify({ checks, errors, tables, failure: String(error) }, null, 2));
    console.error(String(error), '\n', errors.join('\n')); process.exitCode = 1;
  } finally { await browser?.close(); server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
