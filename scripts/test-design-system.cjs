// Real RN Web + SVG components. Loopback only; no auth, data, server or app route changes.
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..'), out = path.join(root, '.qa-web/design-system');
const { build } = require(process.env.ESBUILD_PATH ?? path.join(root, '.qa-web/node_modules/esbuild'));
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? path.join(root, '.qa-web/node_modules/playwright'));
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const result = await build({ entryPoints: [path.join(root, 'apps/mobile/test/browser/design-system-fixture.jsx')], bundle: true, write: false,
    platform: 'browser', format: 'iife', jsx: 'automatic', define: { __DEV__: 'false', 'process.env.NODE_ENV': '"production"', global: 'globalThis' },
    resolveExtensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json'],
    alias: { '@react-native/assets-registry/registry': path.join(root, 'node_modules/react-native-web/dist/modules/AssetRegistry/index.js'), 'react-native': path.join(root, 'apps/mobile/test/browser/native-web-shim.js'),
      'react-native-svg': path.join(root, 'node_modules/react-native-svg/src/ReactNativeSVG.web.ts') } });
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
    for (const [width, height] of [[320, 740], [390, 844], [768, 1024], [1440, 1000]]) {
      await page.setViewportSize({ width, height });
      await page.getByRole('button', { name: 'FOLD', exact: true }).waitFor();
      check(`${width}: no horizontal overflow`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      check(`${width}: exactly three main actions`, await page.getByTestId('three-actions').getByRole('button').count() === 3);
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
    check('focus highlight', await reserved.evaluate(n => getComputedStyle(n).borderTopWidth === '2px'));
    await page.screenshot({ path: path.join(out, 'selected-focus.png'), fullPage: true });
    const ids = await page.locator('linearGradient').evaluateAll(nodes => nodes.map(n => n.id));
    check('independent SVG gradient IDs', ids.length > 10 && new Set(ids).size === ids.length);
    check('gradient reference colors', await page.locator('stop[stop-color="#D74542"]').count() > 0 && await page.locator('stop[stop-color="#881D1D"]').count() > 0);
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
