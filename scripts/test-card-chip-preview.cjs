// Card & chip preview: real RN Web + SVG components in Chrome at 360/390/430/1440 px. Loopback only, no app route.
// Usage: node scripts/test-card-chip-preview.cjs            → checks + screenshots in .qa-web/card-chip-preview
//        node scripts/test-card-chip-preview.cjs --serve    → http://127.0.0.1:4174/ for manual review (Ctrl+C to stop)
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..'), out = path.resolve(root, process.env.CARD_QA_OUT ?? '.qa-web/card-chip-preview');
const { build } = require(process.env.ESBUILD_PATH ?? path.join(root, '.qa-web/node_modules/esbuild'));
const serveOnly = process.argv.includes('--serve');
(async () => {
  const result = await build({ entryPoints: [path.join(root, 'apps/mobile/test/browser/card-chip-preview-fixture.jsx')], bundle: true, write: false,
    platform: 'browser', format: 'iife', jsx: 'automatic', define: { __DEV__: 'false', 'process.env.NODE_ENV': '"production"', global: 'globalThis' },
    resolveExtensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json'],
    loader: { '.otf': 'dataurl', '.ttf': 'dataurl', '.woff': 'dataurl', '.jpg': 'dataurl', '.png': 'dataurl' },
    alias: { '@react-native/assets-registry/registry': path.join(root, 'node_modules/react-native-web/dist/modules/AssetRegistry/index.js'),
      'react-native': path.join(root, 'apps/mobile/test/browser/native-web-shim.js'),
      'react-native-svg': path.join(root, 'node_modules/react-native-svg/src/ReactNativeSVG.web.ts'),
      'expo-asset': path.join(root, 'apps/mobile/test/browser/expo-asset-stub.js') } });
  const html = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Table Mate · 카드 칩 프리뷰</title>' +
    '<style>body{margin:0;background:#070D0C}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>';
  const server = http.createServer((req, res) => { res.setHeader('Cache-Control', 'no-store');
    if (req.url === '/bundle.js') { res.setHeader('Content-Type', 'text/javascript; charset=utf-8'); res.end(result.outputFiles[0].text); }
    else { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(html); } });
  await new Promise(resolve => server.listen(serveOnly ? Number(process.env.PORT || 4174) : 0, '127.0.0.1', resolve));
  if (serveOnly) { console.log(`Card & chip preview: http://127.0.0.1:${server.address().port}/  (Ctrl+C to stop)`); return; }
  const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? path.join(root, '.qa-web/node_modules/playwright'));
  fs.mkdirSync(out, { recursive: true });
  let browser; const errors = [], checks = [];
  const check = (label, ok) => { checks.push({ label, ok: !!ok }); assert.ok(ok, label); };
  try {
    browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome' });
    const page = await browser.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.getByTestId('chips-perf').waitFor();
    await page.evaluate(async () => { await document.fonts.load('400 40px "TM Display"', 'AKQJ10'); await document.fonts.load('700 24px "TM Inter"', '50K'); await document.fonts.ready; });
    check('card index font loaded locally (TM Display)', await page.evaluate(() => [...document.fonts].some(f => f.family.replace(/"/g, '') === 'TM Display' && f.status === 'loaded')));
    check('52 classic cards', await page.getByTestId('classic-card').count() === 52);
    check('9 chip denominations at 36px', await page.getByTestId('chip-single').count() === 9);
    check('mixed piles render', await page.getByTestId('mixed-stack').count() === 5);
    // 6-4-6: the legacy CardArtwork row is gone with the component; the adopted face is still checked below.
    check('adopted classic row present, legacy CardArtwork gone', await page.getByTestId('compare-classic').count() === 1 && await page.getByTestId('compare-legacy').count() === 0);
    // Classic faces: ivory body, red/black suits, PNG back, no pure white face.
    const fills = await page.getByTestId('compare-classic').locator('rect, path, circle').evaluateAll(n => n.map(e => (e.getAttribute('fill') || '').toUpperCase()));
    check('ivory face (no #FFFFFF face)', fills.includes('#F4EEDD') && !fills.includes('#FFFFFF'));
    check('red and black suits', fills.includes('#A61C2B') && fills.includes('#15181D'));
    const backs = await page.getByTestId('compare-classic').locator('svg image').evaluateAll(images => images.map(image => image.getAttribute('href')));
    check('shared PNG card back', backs.length > 0 && new Set(backs).size === 1 && backs[0]?.startsWith('data:image/png'));
    // Performance: drawn SVG nodes for ten capped piles (one svg per pile).
    const perf = await page.getByTestId('perf-stack').evaluateAll(n => ({ svgs: n.reduce((a, e) => a + e.querySelectorAll('svg').length, 0), nodes: n.reduce((a, e) => a + e.querySelectorAll('svg *').length, 0) }));
    check(`10 piles = 10 svg (got ${perf.svgs})`, perf.svgs === 10);
    check(`bounded node count (${perf.nodes} <= 1500)`, perf.nodes <= 1500);
    await page.getByRole('button', { name: '다시 뒤집기' }).click();
    await page.waitForTimeout(450);
    check('round 1 / adopted rows side by side', (await Promise.all(['round1', 'adopted'].map(k => page.getByTestId(`tune-${k}`).count()))).every(n => n === 1));
    // Adopted face: heavier index than round 1; the back uses one raster node.
    const strokes = await Promise.all(['round1', 'adopted'].map(k => page.getByTestId(`tune-${k}`).locator('text').first().getAttribute('stroke-width')));
    check(`index weight round1 ${strokes[0]} < adopted ${strokes[1]}`, Number(strokes[1]) > Number(strokes[0]));
    const backNodes = await page.getByTestId('compare-classic').locator('svg image').evaluateAll(images => images.map(image => image.parentElement.childElementCount));
    check('back uses a single artwork node', backNodes.length > 0 && backNodes.every(count => count === 1));
    /** Static table checks at the current viewport (real artwork + stageLayout geometry). */
    async function tableChecks(w) {
      for (const [n, bets] of [[6, 3], [10, 5]]) {
        const t = page.getByTestId(`table-${n}`);
        check(`${w}: ${n}-seat table has ${n - 1} opponents`, await t.getByTestId('table-seat').count() === n - 1);
        check(`${w}: ${n}-seat board 5 cards + hero 2 cards + seat bets ${bets}`, await t.getByTestId('table-board').locator('svg').count() === 5
          && await t.getByTestId('table-hero-cards').locator('svg').count() === 2 && await t.getByTestId('table-bet').count() === bets);
        const geo = await t.evaluate(root => {
          const r = e => e.getBoundingClientRect(), frame = r(root), q = id => [...root.querySelectorAll(`[data-testid="${id}"]`)].map(r);
          const hit = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
          const board = q('table-board')[0], seats = q('table-seat'), bets = q('table-bet'), hero = q('table-hero')[0];
          const all = { ...Object.fromEntries(seats.map((b, i) => [`seat${i}`, b])), ...Object.fromEntries(bets.map((b, i) => [`bet${i}`, b])), board, hero };
          return { inside: Object.values(all).every(b => b.left >= frame.left - 0.5 && b.right <= frame.right + 0.5),
            outside: Object.entries(all).filter(([, b]) => b.left < frame.left - 0.5 || b.right > frame.right + 0.5).map(([k, b]) => `${k} ${Math.round(b.left - frame.left)}..${Math.round(b.right - frame.left)}/${Math.round(frame.width)}`),
            betOnBoard: bets.some(b => hit(b, board)), seatOverlap: seats.some((a, i) => seats.some((b, j) => j > i && hit(a, b))),
            heroCard: r(root.querySelector('[data-testid="table-hero-cards"] svg')).width, boardCard: r(root.querySelector('[data-testid="table-board"] svg')).width,
            backCard: r(root.querySelector('[data-testid="table-back"] svg')).width };
        });
        check(`${w}: ${n}-seat seats, bets, board and hero stay inside the screen ${geo.outside.join(', ')}`, geo.inside);
        check(`${w}: ${n}-seat no bet over the community cards`, !geo.betOnBoard);
        check(`${w}: ${n}-seat seat pods do not overlap`, !geo.seatOverlap);
        sizes[`${w}-${n}`] = { board: Math.round(geo.boardCard), hero: Math.round(geo.heroCard), back: Math.round(geo.backCard) };
      }
    }
    const sizes = {};
    for (const [w, h] of [[360, 800], [390, 844], [430, 932], [1440, 1000]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(150);
      check(`${w}: no horizontal overflow`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      check(`${w}: every card keeps 1:1.4`, await page.getByTestId('classic-card').evaluateAll(n => n.every(e => { const r = e.querySelector('svg').getBoundingClientRect(); return Math.abs(r.height / r.width - 1.4) < 0.02; })));
      await tableChecks(w);
      await page.screenshot({ path: path.join(out, `preview-${w}.png`), fullPage: true });
      for (const n of [6, 10]) await page.getByTestId(`table-${n}`).screenshot({ path: path.join(out, `table-${n}-${w}.png`) });
      if (w === 390 || w === 1440) for (const id of ['tune-compare', 'compare-cards', 'card-sizes', 'card-context', 'card-features', 'chips-single', 'chips-stacks', 'bet-compare'])
        await page.getByTestId(id).screenshot({ path: path.join(out, `${id}-${w}.png`) });
      if (w === 390) for (const key of ['round1']) {
        await page.getByTestId(`table-variant-${key}`).click(); await page.waitForTimeout(120);
        for (const n of [6, 10]) await page.getByTestId(`table-${n}`).screenshot({ path: path.join(out, `table-${n}-${w}-${key}.png`) });
        await page.getByTestId('table-variant-adopted').click(); await page.waitForTimeout(120);
      }
    }
    check('no page errors', errors.length === 0);
    fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify({ checks, errors, perf, tableCardSizes: sizes }, null, 2));
    console.log('table card widths (board / hero / opponent back):', JSON.stringify(sizes));
    console.log(`PASS ${checks.length}/${checks.length} · perf ${perf.svgs} svg / ${perf.nodes} nodes · screenshots ${out}`);
  } catch (error) {
    fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify({ checks, errors, failure: String(error) }, null, 2));
    console.error(String(error), '\n', errors.join('\n')); process.exitCode = 1;
  } finally { await browser?.close(); server.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
