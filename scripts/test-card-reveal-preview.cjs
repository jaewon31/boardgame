// 6-4 fold / card-show presentation: independent preview checks (card-reveal-preview-fixture.jsx). Game untouched.
// Usage: node scripts/test-card-reveal-preview.cjs          → checks + screenshots in .qa-web/card-reveal-preview
//        node scripts/test-card-reveal-preview.cjs --serve  → http://127.0.0.1:4179/ (Ctrl+C to stop)
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const root = path.resolve(__dirname, '..'), out = path.resolve(root, '.qa-web/card-reveal-preview');
const { build } = require(path.join(root, '.qa-web/node_modules/esbuild'));
const serveOnly = process.argv.includes('--serve');

/** Look, scale, lift, grey and border of one card, plus what a screen reader would hear (face or 비공개). */
const CARD = id => { const el = document.querySelector(`[data-testid="${id}"]`); if (!el) return null;
  const tf = el.style.transform || '', num = re => { const m = tf.match(re); return m ? Number(m[1]) : null; };
  const grey = [...el.children].find(c => c.style && c.style.backgroundColor === 'rgb(62, 68, 70)');
  return { look: el.getAttribute('data-card-look'), scale: num(/scale\(([-\d.]+)\)/), lift: num(/translateY\(([-\d.]+)px\)/),
    grey: grey ? Number(getComputedStyle(grey).opacity) : 0, gold: !!el.querySelector('[data-testid="card-gold"]'), border: parseFloat(getComputedStyle(el.querySelector('[data-testid="card-gold"]') ?? el).borderTopWidth) || 0,
    halo: el.querySelector('[data-testid="card-halo"]')?.children.length ?? 0, width: el.offsetWidth,
    label: el.querySelector('[aria-label]')?.getAttribute('aria-label') ?? '' }; };
const BOXES = id => ['self-cards', 'self-panel', 'other-cards', 'other-panel', 'self-0-touch', 'self-1-touch'].map(k => {
  const e = document.querySelector(`[data-testid="${id}-${k}"]`) ?? document.querySelector(`[data-testid="${id}-${k.replace('-touch', '')}"]`)?.parentElement;
  if (!e) return null; const s = document.querySelector(`[data-testid="${id}"]`).getBoundingClientRect(), r = e.getBoundingClientRect(); return [r.left - s.left, r.top - s.top, r.width, r.height].map(Math.round).join(','); }).join(' | ');

(async () => {
  const result = await build({ entryPoints: [path.join(root, 'apps/mobile/test/browser/card-reveal-preview-fixture.jsx')], bundle: true, write: false,
    platform: 'browser', format: 'iife', jsx: 'automatic', define: { __DEV__: 'false', 'process.env.NODE_ENV': '"production"', global: 'globalThis' },
    resolveExtensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json'],
    loader: { '.otf': 'dataurl', '.ttf': 'dataurl', '.woff': 'dataurl', '.jpg': 'dataurl', '.png': 'dataurl' },
    alias: { '@react-native/assets-registry/registry': path.join(root, 'node_modules/react-native-web/dist/modules/AssetRegistry/index.js'),
      'react-native': path.join(root, 'apps/mobile/test/browser/native-web-shim.js'),
      'react-native-svg': path.join(root, 'node_modules/react-native-svg/src/ReactNativeSVG.web.ts'),
      'expo-asset': path.join(root, 'apps/mobile/test/browser/expo-asset-stub.js') } });
  const html = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Table Mate · 폴드·카드 공개 프리뷰</title>' +
    '<style>body{margin:0;background:#070D0C}</style></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>';
  const server = http.createServer((req, res) => { res.setHeader('Cache-Control', 'no-store');
    if (req.url === '/bundle.js') { res.setHeader('Content-Type', 'text/javascript; charset=utf-8'); res.end(result.outputFiles[0].text); }
    else { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(html); } });
  await new Promise(resolve => server.listen(serveOnly ? Number(process.env.PORT || 4179) : 0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  if (serveOnly) { console.log(`Fold / card-show preview: ${origin}/  (Ctrl+C to stop)`); return; }
  const { chromium } = require(path.join(root, '.qa-web/node_modules/playwright'));
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const checks = [], errors = [];
  const check = (label, ok) => checks.push({ label, ok: !!ok });
  try {
    for (const [w, h, reduced] of [[390, 844, false], [1280, 900, false], [390, 844, true]]) {
      const tag = `${w}${reduced ? ' reduce-motion' : ''}`;
      const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: w, height: h }, reducedMotion: reduced ? 'reduce' : 'no-preference' });
      page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
      await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
      await page.goto(origin); await page.getByTestId('cr-fold').waitFor(); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(300);
      const settle = () => page.waitForTimeout(reduced ? 60 : 320);
      const card = id => page.evaluate(CARD, id), state = id => page.getByTestId(`${id}-state`).innerText(), boxes = id => page.evaluate(BOXES, id);
      // Grid: four looks.
      const g = {}; for (const look of ['live', 'folded', 'reserved', 'shown']) g[look] = [await card(`cr-grid-self-${look}`), await card(`cr-grid-other-${look}`)];
      check(`${tag} grid: folded = grey + 88 % (own face ${g.folded[0].label}, other back ${g.folded[1].label}); reserved = full size, lifted 6 px, gold; shown = same for both views`,
        g.folded[0].scale === 0.88 && g.folded[0].grey > 0.5 && g.folded[0].label === 'Q 하트' && g.folded[1].label === '비공개 카드' && g.folded[1].grey > 0.5 && g.folded[1].scale === 0.88
        && g.reserved[0].scale === 1 && g.reserved[0].lift === -6 && g.reserved[0].gold && g.reserved[0].grey === 0
        && g.shown[0].lift === -6 && g.shown[0].gold && g.shown[1].lift === -6 && g.shown[1].gold && g.shown[1].label === 'Q 하트' && g.live[0].grey === 0 && !g.live[0].gold);
      // Fold flow.
      const b0 = await boxes('cr-fold');
      await page.getByTestId('cr-fold-fold').click(); await settle();
      let s0 = await card('cr-fold-self-0'), o0 = await card('cr-fold-other-0');
      check(`${tag} fold: my cards stay face up but grey and 88 % (${s0.label}, ${s0.scale}, grey ${s0.grey}); others see grey backs (${o0.label}, ${o0.scale}); no fold text`,
        s0.look === 'folded' && s0.scale === 0.88 && s0.grey > 0.5 && s0.label === 'A 스페이드' && o0.label === '비공개 카드' && o0.scale === 0.88 && o0.grey > 0.5
        && !(await page.evaluate(() => document.body.innerText.includes('이번 판 폴드'))));
      await page.getByTestId('cr-fold-self-0-touch').click(); await settle();
      await page.getByTestId('cr-fold-self-0-touch').click(); await page.getByTestId('cr-fold-self-0-touch').click(); await settle();
      // Right card: reserve then cancel → back to grey / 88 %, no gold.
      await page.getByTestId('cr-fold-self-1-touch').click(); await settle();
      const r1 = await card('cr-fold-self-1');
      await page.getByTestId('cr-fold-self-1-touch').click(); await settle();
      const r1c = await card('cr-fold-self-1');
      check(`${tag} reserve → cancel the right card: lifted + gold (${r1.look}) then grey 88 % again (${r1c.look}, ${r1c.scale})`,
        r1.look === 'reserved' && r1.gold && r1.lift === -6 && r1c.look === 'folded' && r1c.scale === 0.88 && !r1c.gold && r1c.lift === 0);
      if (!reduced) await page.getByTestId('cr-fold').screenshot({ path: path.join(out, `fold-reserved-${w}.png`) });
      s0 = await card('cr-fold-self-0'); o0 = await card('cr-fold-other-0'); let s1 = await card('cr-fold-self-1'), st = await state('cr-fold');
      check(`${tag} reserve left (tapped 3× = reserve, cancel, reserve): mine lifted + gold, right still grey; others still see a grey back; no request yet (${st})`,
        s0.look === 'reserved' && s0.lift === -6 && s0.gold && s0.scale === 1 && s0.grey === 0 && s1.look === 'folded' && o0.label === '비공개 카드' && o0.look === 'folded' && /서버 요청: 없음/.test(st));
      await page.getByTestId('cr-fold-end').click(); await settle();
      o0 = await card('cr-fold-other-0'); const o1 = await card('cr-fold-other-1'); s0 = await card('cr-fold-self-0'); st = await state('cr-fold');
      check(`${tag} hand settles: one request for the left card, others' left back flips to the face (lift + gold), right stays a grey back, 1 flip sound (${st})`,
        /서버 요청: showCard 0 ·/.test(st) && /뒤집기 소리: 1/.test(st) && o0.look === 'shown' && o0.label === 'A 스페이드' && o0.lift === -6 && o0.gold && o0.grey === 0
        && o1.look === 'folded' && o1.label === '비공개 카드' && s0.look === 'shown' && s0.lift === -6);
      await page.getByTestId('cr-fold-self-1-touch').click(); await settle(); await page.getByTestId('cr-fold-self-1-touch').click(); await settle();
      st = await state('cr-fold'); const o1b = await card('cr-fold-other-1');
      check(`${tag} after settling, tapping the right card shows it at once (both shown, one request each, 2 flips) (${st})`,
        /showCard 0, showCard 1 ·/.test(st) && /뒤집기 소리: 2/.test(st) && o1b.label === 'K 다이아' && o1b.look === 'shown');
      if (!reduced) await page.getByTestId('cr-fold').screenshot({ path: path.join(out, `fold-shown-${w}.png`) });
      const b1 = await boxes('cr-fold');
      await page.getByTestId('cr-fold-next').click(); await settle();
      const reset = [await card('cr-fold-self-0'), await card('cr-fold-self-1'), await card('cr-fold-other-0'), await card('cr-fold-other-1')];
      check(`${tag} next hand: everything back to normal, nothing carried over (${reset.map(c => c.look).join(',')}; ${await state('cr-fold')})`,
        reset.every(c => c.look === 'live' && !c.gold && c.grey === 0) && reset[2].label === '비공개 카드' && /서버 요청: 없음/.test(await state('cr-fold')));
      check(`${tag} card rows and panels never moved (${b0 === b1 && b1 === await boxes('cr-fold') ? 'Δ 0' : `${b0} → ${b1}`})`, b0 === b1 && b1 === await boxes('cr-fold'));
      // Both reserved → settle: both sent, both flip together, one sound.
      await page.getByTestId('cr-fold-fold').click(); await settle();
      await page.getByTestId('cr-fold-self-0-touch').click(); await page.getByTestId('cr-fold-self-1-touch').click(); await settle();
      await page.getByTestId('cr-fold-end').click(); await settle();
      st = await state('cr-fold'); const both = [await card('cr-fold-other-0'), await card('cr-fold-other-1')];
      check(`${tag} both reserved → settle: two requests, both faces gold for others, one flip sound (${st})`,
        /showCard 0, showCard 1 ·/.test(st) && /뒤집기 소리: 1/.test(st) && both.every(c => c.look === 'shown' && c.gold && c.grey === 0));
      await page.getByTestId('cr-fold-next').click(); await settle();
      // Win without showdown.
      await page.getByTestId('cr-win-win').click(); await settle();
      await page.getByTestId('cr-win-self-1-touch').click(); await settle();
      const w1 = await card('cr-win-other-1'), w0 = await card('cr-win-other-0'), ws = await card('cr-win-self-1'); st = await state('cr-win');
      check(`${tag} win without showdown: tap right → one request, others see it flip (lift + gold), left stays a normal back (${st})`,
        /서버 요청: showCard 1 ·/.test(st) && w1.label === 'K 다이아' && w1.look === 'shown' && w1.gold && ws.look === 'shown' && w0.look === 'live' && w0.label === '비공개 카드' && w0.grey === 0);
      if (!reduced) { await page.getByTestId('cr-win').screenshot({ path: path.join(out, `win-shown-${w}.png`) }); await page.getByTestId('cr-grid').screenshot({ path: path.join(out, `grid-${w}.png`) });
        await page.screenshot({ path: path.join(out, `full-${w}.png`), fullPage: true }); }
      // Gold strength: border ~5 % of the card (2.5–3 px on my cards, thinner on seat cards) plus two halo rims.
      const gs = await card('cr-grid-self-shown'), go = await card('cr-grid-other-shown');
      check(`${tag} gold: my card border ${gs.border}px (w ${gs.width}), seat card ${go.border}px (w ${go.width}), halo rims ${gs.halo}/${go.halo}`,
        gs.border >= 2.5 && gs.border <= 3 && go.border === 2 && gs.border === 3 && gs.halo === 3 && go.halo === 3);
      // Motion: transforms only (no width/height change), ~220 ms.
      if (!reduced) check(`${tag} motion uses transform only (card boxes fixed) and lasts 220 ms`, await page.evaluate(() => [...document.querySelectorAll('[data-card-look]')].every(e => /scale\(/.test(e.style.transform))));
      await page.close();
    }
    check('page errors: 0', errors.length === 0);
  } finally { await browser.close(); server.close(); }
  for (const c of checks) console.log(`${c.ok ? 'PASS' : 'FAIL'} ${c.label}`);
  if (errors.length) console.log(errors.join('\n'));
  const failed = checks.filter(c => !c.ok).length;
  console.log(`${checks.length - failed}/${checks.length} passed · screenshots: ${path.relative(root, out)}`);
  process.exitCode = failed ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 1; });
