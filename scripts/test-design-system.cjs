// Real RN Web + SVG components. Loopback only; no auth, data, server or app route changes.
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..'), out = path.resolve(root, process.env.DESIGN_QA_OUT ?? '.qa-web/design-system');
const { build } = require(process.env.ESBUILD_PATH ?? path.join(root, '.qa-web/node_modules/esbuild'));
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? path.join(root, '.qa-web/node_modules/playwright'));
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const result = await build({ entryPoints: [path.join(root, 'apps/mobile/test/browser/design-system-fixture.jsx')], bundle: true, write: false,
    platform: 'browser', format: 'iife', jsx: 'automatic', define: { __DEV__: 'false', 'process.env.NODE_ENV': '"production"', global: 'globalThis' },
    resolveExtensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json'],
    // Fonts ship inline so the page stays loopback-only; the real app serves them as hashed local assets.
    loader: { '.png': 'dataurl', '.otf': 'dataurl', '.ttf': 'dataurl', '.woff': 'dataurl', '.jpg': 'dataurl' },
    alias: { '@react-native/assets-registry/registry': path.join(root, 'node_modules/react-native-web/dist/modules/AssetRegistry/index.js'), 'react-native': path.join(root, 'apps/mobile/test/browser/native-web-shim.js'),
      'react-native-svg': path.join(root, 'node_modules/react-native-svg/src/ReactNativeSVG.web.ts'),
      'expo-asset': path.join(root, 'apps/mobile/test/browser/expo-asset-stub.js') } });
  const server = http.createServer((req, res) => { res.setHeader('Content-Type', req.url === '/bundle.js' ? 'text/javascript' : 'text/html');
    res.end(req.url === '/bundle.js' ? result.outputFiles[0].text : '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#070D0C}</style><div id="root"></div><script src="/bundle.js"></script>'); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser; const errors = [], checks = [];
  const check = (label, ok) => { checks.push({ label, ok }); assert.ok(ok, label); };
  try {
    browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome' });
    const page = await browser.newPage(); page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.getByRole('button', { name: 'FOLD', exact: true }).waitFor();
    // 6-2-1 typography: bundled faces actually load (no CDN) and each role keeps its own weight.
    const fontState = await page.evaluate(async () => {
      await Promise.all([['400', 'TM Inter', 'A'], ['500', 'TM Inter', 'A'], ['600', 'TM Inter', 'A'], ['700', 'TM Inter', 'A'], ['400', 'TM Display', 'T'],
        ['400', 'TM Sans KR', '가'], ['500', 'TM Sans KR', '가'], ['700', 'TM Sans KR', '가']].map(([w, f, t]) => document.fonts.load(`${w} 16px "${f}"`, t)));
      await document.fonts.ready;
      const loaded = [...document.fonts].filter(f => f.status === 'loaded').map(f => `${f.family.replace(/"/g, '')}:${f.weight}`);
      const style = id => { const n = document.querySelector(`[data-testid="${id}"]`); const c = getComputedStyle(n); return { family: c.fontFamily, weight: c.fontWeight, numeric: c.fontVariantNumeric }; };
      const foldText = [...document.querySelectorAll('div')].find(n => n.textContent === 'FOLD' && n.children.length === 0);
      return { loaded, brand: style('brand'), nickname: style('type-nickname'), amount: style('type-amount'), caption: style('type-caption'), title: style('type-title'),
        fold: foldText ? { family: getComputedStyle(foldText).fontFamily, weight: getComputedStyle(foldText).fontWeight, tracking: getComputedStyle(foldText).letterSpacing } : null };
    });
    for (const face of ['TM Inter:400', 'TM Inter:500', 'TM Inter:600', 'TM Inter:700', 'TM Display:400', 'TM Sans KR:400', 'TM Sans KR:500', 'TM Sans KR:700'])
      check(`font loaded locally ${face}`, fontState.loaded.includes(face));
    check('brand uses display serif', fontState.brand.family.startsWith('"TM Display"'));
    check('UI stack: Inter → Pretendard → bundled Hangul', /^"TM Inter", Pretendard, "Pretendard Variable", "TM Sans KR"/.test(fontState.caption.family));
    check('role weights differ (title 600 / nickname 500 / caption 400)', fontState.title.weight === '600' && fontState.nickname.weight === '500' && fontState.caption.weight === '400');
    check('amount tabular numerals', fontState.amount.weight === '600' && fontState.amount.numeric.includes('tabular-nums'));
    check('action label tracked semibold', fontState.fold?.weight === '600' && parseFloat(fontState.fold.tracking) > 0);
    const goldStops = await page.locator('stop').evaluateAll(nodes => nodes.map(n => n.getAttribute('stop-color')));
    check('champagne gold gradient', goldStops.includes('#D2B26C') && goldStops.includes('#86652C'));
    check('legacy yellow gold removed', !goldStops.some(c => ['#E9B766', '#F0BF6E', '#955E16'].includes(c)));
    for (const [width, height] of [[320, 740], [390, 844], [768, 1024], [1440, 1000]]) {
      await page.setViewportSize({ width, height });
      await page.getByRole('button', { name: 'FOLD', exact: true }).waitFor();
      check(`${width}: no horizontal overflow`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      check(`${width}: exactly three main actions`, await page.getByTestId('three-actions').getByRole('button').count() === 3);
      check(`${width}: action labels stay on one line`, await page.getByTestId('three-actions').evaluate(n => [...n.querySelectorAll('button')].every(b => { const t = [...b.querySelectorAll('div')].find(d => d.children.length === 0 && d.textContent); return t && t.getBoundingClientRect().height <= 24; })));
      const rects = await page.getByRole('button').evaluateAll(nodes => nodes.map(n => { const r = n.getBoundingClientRect(); return { w: r.width, h: r.height }; }));
      check(`${width}: touch targets >=44`, rects.every(r => r.w >= 44 && r.h >= 44));
      await page.screenshot({ path: path.join(out, `gallery-${width}.png`), fullPage: true });
    }
    await page.getByRole('button', { name: 'FOLD', exact: true }).click();
    check('action fires once', await page.getByTestId('count').textContent() === '입력 1');
    const reserved = page.getByRole('button', { name: '폴드 예약', exact: true });
    await reserved.click(); check('selected announced', await reserved.getAttribute('aria-pressed') === 'true');
    await reserved.click(); check('selection toggles off', await reserved.getAttribute('aria-pressed') === 'false');
    for (const name of ['비활성', '처리 중']) {
      const button = page.getByRole('button', { name, exact: true });
      check(`${name}: disabled`, await button.isDisabled());
      await button.evaluate(n => n.click());
    }
    check('disabled/busy cannot invoke action', await page.getByTestId('count').textContent() === '입력 1');
    check('busy announced', await page.getByRole('button', { name: '처리 중' }).getAttribute('aria-busy') === 'true');
    await reserved.focus(); await page.keyboard.press('Enter');
    check('keyboard Enter toggles', await reserved.getAttribute('aria-pressed') === 'true');
    // 6-5-1 / 6-5-6: a selected button draws the champagne ring inside its face (keyboard focus is the :focus-visible outline).
    check('focus highlight', await reserved.evaluate(n => !!n.querySelector('[data-testid="gem-reserved"]')));
    await page.screenshot({ path: path.join(out, 'selected-focus.png'), fullPage: true });
    const ids = await page.locator('linearGradient').evaluateAll(nodes => nodes.map(n => n.id));
    // 6-5-6 (R656-14): buttons now draw the approved Matte faces (plain fills, no SVG); the remaining SVG gradients are the
    // panel / badge / dialog backgrounds, one per drawn surface — every one must still get its own id.
    check(`independent SVG gradient IDs (${ids.length})`, ids.length >= 6 && new Set(ids).size === ids.length);
    // 6-5-6 (R656-14, supersedes the 6-5-1 GEM_LOOKS stops): the FOLD / CHECK / RAISE buttons fall back to the approved
    // action Matte colours (decisions 6-5-2: #8C303E / #39444F / #C4B28C).
    const fills = await page.locator('[data-testid="gem-face"][data-finish="matte"]').evaluateAll(n => n.map(e => getComputedStyle(e).backgroundColor));
    check('action Matte reference colors', ['rgb(140, 48, 62)', 'rgb(57, 68, 79)', 'rgb(196, 178, 140)'].every(c => fills.includes(c)));
    // 6-5-6 (R656-14, supersedes the 6-5-1 flat-face layers): every button is an approved Matte face — no 6-5-1 flat
    // face (body / light / shade gradients) and no 6-3-1 gloss glow is left.
    check('button finish layers', await page.locator('[data-testid="gem-face"][data-finish="matte"]').count() + await page.locator('[data-testid="matte-face"]').count() > 3
      && await page.locator('[data-testid="gem-face"][data-finish="flat"]').count() === 0 && await page.locator('linearGradient[id$="-light"]').count() === 0
      && await page.locator('linearGradient[id$="-glow"]').count() === 0);
    await page.setViewportSize({ width: 320, height: 568 });
    await page.getByRole('button', { name: '공통 모달 열기' }).click();
    await page.getByRole('dialog', { name: '공통 모달' }).waitFor();
    await page.screenshot({ path: path.join(out, 'dialog-320.png') });
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: '공통 모달 닫기' }).waitFor({ state: 'detached' });
    check('Escape dismisses modal', await page.getByRole('button', { name: '공통 모달 닫기' }).count() === 0);
    await page.getByRole('button', { name: '공통 모달 열기' }).click();
    await page.getByRole('dialog', { name: '공통 모달' }).waitFor();
    await page.getByRole('button', { name: '확인', exact: true }).click();
    await page.getByRole('button', { name: '공통 모달 닫기' }).waitFor({ state: 'detached' });
    check('modal action dismisses', await page.getByRole('button', { name: '공통 모달 닫기' }).count() === 0);
    await page.evaluate(() => { document.documentElement.style.zoom = '2'; });
    check('200% zoom no horizontal overflow', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    check('200% zoom actions remain inside their row', await page.getByTestId('three-actions').evaluate(n => { const row = n.getBoundingClientRect(); return [...n.querySelectorAll('button')].every(b => { const r = b.getBoundingClientRect(); return r.left >= row.left - 1 && r.right <= row.right + 1; }); }));
    await page.screenshot({ path: path.join(out, 'zoom-200.png'), fullPage: true });
    check('no browser errors', errors.length === 0);
  } finally {
    fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ checks, errors }, null, 2));
    await browser?.close(); server.close();
  }
  console.log(`Design system: ${checks.length}/${checks.length} PASS`);
})().catch(e => { console.error(e); process.exitCode = 1; });
