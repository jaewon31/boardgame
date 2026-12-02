// 6-4-3 (FT-UI-017) raise sheet + 6-4-4 (FT-UI-023) gem action buttons: independent preview in Chrome (real RN Web + SVG).
// Loopback only, no app route, game screen untouched. Two pages:
//   /            component preview (raise-panel-preview-fixture.jsx): sheet states, live sync, button finish v1 → v2
//   /table       interactive table preview: phone frames of /frame?seats=6|10 (raise-table-preview-fixture.jsx), the real
//                PokerTable at a fixed size with every extra UI layered over it
// Usage: node scripts/test-raise-panel-preview.cjs          → checks + screenshots in .qa-web/raise-panel-preview
//        node scripts/test-raise-panel-preview.cjs --serve  → http://127.0.0.1:4178/ and /table for manual review (Ctrl+C to stop)
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const root = path.resolve(__dirname, '..'), out = path.resolve(root, process.env.RAISE_QA_OUT ?? '.qa-web/raise-panel-preview');
const { build } = require(process.env.ESBUILD_PATH ?? path.join(root, '.qa-web/node_modules/esbuild'));
const serveOnly = process.argv.includes('--serve');
const VIEWPORTS = [[320, 568], [360, 780], [375, 667], [384, 832], [390, 844], [430, 932], [768, 1024], [1440, 900]];
const TABLE_VIEWPORTS = [[390, 844], [360, 780], [375, 667], [320, 568], [1440, 900]];
const SPEC = { fold: ['#E64A50', '#BF293C', '#93182D', '#490C1C'], call: ['#1F5C40', '#0F3726', '#081A12', '#040806'], raise: ['#E6CFA0', '#C5A66B', '#A88A50', '#806032'] };
const NEW_SCOPES = '[data-testid="raise-panel"]:not([data-testid="rp-legacy-panel"] *), [data-testid="rp-gem-bar"], [data-testid="rp-live-bar"], [data-testid="raise-gauge-dock"]';

const bundle = entry => build({ entryPoints: [path.join(root, 'apps/mobile/test/browser', entry)], bundle: true, write: false,
  platform: 'browser', format: 'iife', jsx: 'automatic', define: { __DEV__: 'false', 'process.env.NODE_ENV': '"production"', global: 'globalThis' },
  resolveExtensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json'],
  loader: { '.otf': 'dataurl', '.ttf': 'dataurl', '.woff': 'dataurl', '.jpg': 'dataurl', '.png': 'dataurl' },
  plugins: [{ name: 'fixture-stubs', setup(b) {
    // Same stubs as the in-game fixtures: no Supabase / friends network code in a loopback preview.
    b.onResolve({ filter: /\/useFriends$/ }, () => ({ path: 'friends', namespace: 'fixture' }));
    b.onResolve({ filter: /\/FriendStatsScreen$/ }, () => ({ path: 'stats', namespace: 'fixture' }));
    b.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path: p }) => ({ contents: p === 'friends' ? 'export const useFriends=()=>({rows:[],busy:false,loading:false,request:()=>{}});' : 'export const FriendStatsScreen=()=>null;', loader: 'js' }));
  } }],
  alias: { '@react-native/assets-registry/registry': path.join(root, 'node_modules/react-native-web/dist/modules/AssetRegistry/index.js'),
    'react-native': path.join(root, 'apps/mobile/test/browser/native-web-shim.js'),
    'react-native-svg': path.join(root, 'node_modules/react-native-svg/src/ReactNativeSVG.web.ts'),
    'expo-asset': path.join(root, 'apps/mobile/test/browser/expo-asset-stub.js') } }).then(r => r.outputFiles[0].text);

const page = (title, script) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${title}</title>` +
  `<style>body{margin:0;background:#070D0C}</style></head><body><div id="root"></div><script src="${script}"></script></body></html>`;
const PHONES = [[390, 844], [360, 780], [375, 667], [320, 568]];
const tableIndex = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>Table Mate · 테이블 고정 레이즈 프리뷰</title><style>
body{margin:0;background:#070D0C;color:#E6D3A3;font:13px/1.5 system-ui,sans-serif}header{padding:12px 16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap}
button{background:#14271F;color:#F0D89C;border:1px solid #8E6A2D;border-radius:10px;padding:8px 14px;font:inherit;cursor:pointer}button[aria-pressed=true]{background:#C9A75A;color:#1A140A}
.grid{display:flex;flex-wrap:wrap;gap:20px;padding:0 16px 24px;align-items:flex-start}figure{margin:0}figcaption{margin-bottom:6px;color:#B9C7BE}
iframe{border:1px solid #3B2A0E;border-radius:14px;background:#0B0908;display:block}.pc{transform:scale(.5);transform-origin:0 0}.pcwrap{width:720px;height:450px;overflow:hidden}
</style></head><body><header><strong>테이블 고정 · 오버레이 프리뷰</strong><span>좌석</span><button data-seats="6" aria-pressed="true">6인</button><button data-seats="10" aria-pressed="false">10인</button>
<button id="reset">처음 상태로</button><span style="color:#9CA7A3">각 화면을 직접 눌러 보세요: 레이즈 → 프리셋·게이지·입력, 입력란 → 키보드(가정)·[완료], 채팅·복기(‹)·메뉴(≡), 폴드·콜.</span></header>
<div class="grid">${PHONES.map(([w, h]) => `<figure><figcaption>${w}×${h}</figcaption><iframe width="${w}" height="${h}" data-src="/frame"></iframe></figure>`).join('')}
<figure><figcaption>PC 1440×900 (50% 축소 표시)</figcaption><div class="pcwrap"><iframe class="pc" width="1440" height="900" data-src="/frame"></iframe></div></figure></div>
<script>let seats=6;const load=()=>document.querySelectorAll('iframe').forEach(f=>f.src=f.dataset.src+'?seats='+seats+'&t='+Date.now());
document.querySelectorAll('[data-seats]').forEach(b=>b.onclick=()=>{seats=+b.dataset.seats;document.querySelectorAll('[data-seats]').forEach(x=>x.setAttribute('aria-pressed',x===b));load();});
document.getElementById('reset').onclick=load;load();</script></body></html>`;

/** Lightest/darkest background under each label of a gem button, measured on a screenshot with the text hidden. */
async function measureGem(pg, loc) {
  const meta = await loc.evaluate(b => { const r = b.getBoundingClientRect();
    return { w: r.width, h: r.height, texts: [...b.querySelectorAll('[data-testid="gem-label"],[data-testid="gem-sub"]')].map(t => {
      const range = document.createRange(); range.selectNodeContents(t); const g = range.getBoundingClientRect();
      return { x: g.left - r.left, y: g.top - r.top, w: g.width, h: g.height, color: getComputedStyle(t).color, text: t.textContent }; }) }; });
  await loc.evaluate(b => b.querySelectorAll('[data-testid="gem-label"],[data-testid="gem-sub"]').forEach(t => { t.dataset.keep = t.getAttribute('style') ?? ''; t.style.color = 'transparent'; t.style.textShadow = 'none'; }));
  const png = (await loc.screenshot()).toString('base64');
  await loc.evaluate(b => b.querySelectorAll('[data-testid="gem-label"],[data-testid="gem-sub"]').forEach(t => t.setAttribute('style', t.dataset.keep)));
  return pg.evaluate(async ({ png, meta }) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + png; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const s = img.width / meta.w, lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const L = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const texts = meta.texts.map(t => { const [r, g, b, a = 1] = t.color.match(/[\d.]+/g).map(Number);
      const d = x.getImageData(Math.round(t.x * s), Math.round(t.y * s), Math.max(1, Math.round(t.w * s)), Math.max(1, Math.round(t.h * s))).data;
      let worst = Infinity;
      for (let i = 0; i < d.length; i += 4) { const bg = L(d[i], d[i + 1], d[i + 2]); const ink = L(r * a + d[i] * (1 - a), g * a + d[i + 1] * (1 - a), b * a + d[i + 2] * (1 - a)); worst = Math.min(worst, ratio(ink, bg)); }
      return { text: t.text, contrast: Math.round(worst * 100) / 100 }; });
    // Light along the button: luminance at 30 % (crown) and 50 % height, from the left end to the right end.
    const row = fy => [0.04, 0.1, 0.2, 0.5, 0.8, 0.9, 0.96].map(fx => { const p = x.getImageData(Math.round(fx * img.width), Math.round(fy * img.height), 1, 1).data; return Math.round(L(p[0], p[1], p[2]) * 1000) / 1000; });
    return { texts, crown: row(0.3), middle: row(0.5) };
  }, { png, meta });
}

(async () => {
  const [preview, table] = await Promise.all([bundle('raise-panel-preview-fixture.jsx'), bundle('raise-table-preview-fixture.jsx')]);
  const server = http.createServer((req, res) => { res.setHeader('Cache-Control', 'no-store'); const u = new URL(req.url, 'http://x');
    const send = (type, body) => { res.setHeader('Content-Type', type); res.end(body); };
    if (u.pathname === '/bundle.js') send('text/javascript; charset=utf-8', preview);
    else if (u.pathname === '/table.js') send('text/javascript; charset=utf-8', table);
    else if (u.pathname === '/frame') send('text/html; charset=utf-8', page('Table Mate · 테이블 프리뷰', '/table.js'));
    else if (u.pathname === '/table') send('text/html; charset=utf-8', tableIndex);
    else send('text/html; charset=utf-8', page('Table Mate · 레이즈 패널 프리뷰', '/bundle.js')); });
  await new Promise(resolve => server.listen(serveOnly ? Number(process.env.PORT || 4178) : 0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  if (serveOnly) { console.log(`Raise panel preview: ${origin}/   ·   table preview (fixed table, overlays): ${origin}/table   (Ctrl+C to stop)`); return; }
  const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? path.join(root, '.qa-web/node_modules/playwright'));
  fs.mkdirSync(out, { recursive: true });
  let browser; const errors = [], checks = [], info = [];
  const check = (label, ok) => { checks.push({ label, ok: !!ok }); };
  try {
    browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome' });
    const pg = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 390, height: 844 } });
    pg.on('pageerror', e => errors.push(e.message));
    pg.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await pg.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    await pg.goto(origin);
    await pg.getByTestId('rp-finish').waitFor();
    await pg.evaluate(async () => { await document.fonts.load('600 14px "TM Inter"', '레이즈 Raise'); await document.fonts.ready; });
    await pg.waitForTimeout(300);

    // ── Finish v2 ───────────────────────────────────────────────────────────────────────────────────────
    const v2bodies = await pg.evaluate(() => [...document.querySelectorAll('[data-finish="v2"] [data-testid="gem-body"], [data-finish="v2"] rect')]
      .filter(r => r.getAttribute('data-testid') === 'gem-body').map(r => { const id = (r.getAttribute('fill') || '').match(/url\(#(.+)\)/)?.[1];
        const g = id && document.getElementById(id); return g ? `${g.tagName}:` + [...g.querySelectorAll('stop')].map(s => (s.getAttribute('stop-color') || '').toUpperCase()).join(' ') : ''; }));
    for (const [tone, stops] of Object.entries(SPEC)) check(`v2 ${tone}: same colours, laid top → bottom (${stops.join(' → ')})`, v2bodies.includes(`linearGradient:${stops.join(' ')}`));
    const rims = await pg.evaluate(() => [...new Set([...document.querySelectorAll('[data-testid="gem-face"] linearGradient[id$="-rim"]')].map(g => [...g.querySelectorAll('stop')].map(s => (s.getAttribute('stop-color') || '').toUpperCase()).join(' ')))]);
    check(`gem rims share the 6-4-2 champagne rim (${rims.length} variant)`, rims.length === 1 && rims[0] === '#F4E4B8 #D9BC7C #A9853F #E2C98E #7C5C26');
    const ids = await pg.evaluate(() => [...document.querySelectorAll('linearGradient[id^="tm-"], radialGradient[id^="tm-"]')].map(g => g.id));
    check(`gradient ids unique (${ids.length})`, ids.length > 0 && new Set(ids).size === ids.length);
    check('no SVG filters in gems / sheets / gauges', await pg.evaluate(() => document.querySelectorAll('[data-testid="gem-face"] filter, [data-testid="sheet-frame"] filter, [data-testid="raise-gauge"] filter').length === 0));
    check('v2: ends shaded and lit over a fixed pixel width (userSpaceOnUse) + two end glints per button', await pg.evaluate(() => [...document.querySelectorAll('[data-finish="v2"]')].every(f =>
      f.querySelectorAll('linearGradient[gradientUnits="userSpaceOnUse"]').length >= 2 && f.querySelectorAll('[data-testid="gem-glint"]').length === 2)));
    check('no animation on new panel and buttons', await pg.evaluate(() => document.getAnimations().filter(a => a.effect?.target?.closest?.('[data-testid="raise-panel"],[data-testid="gem-face"],[data-testid="rp-gem-bar"]')).length === 0));
    const raiseInk = await pg.evaluate(() => getComputedStyle([...document.querySelectorAll('[data-testid="rp-gem-bar"] [data-testid="rp-bar-raise"] [data-testid="gem-label"]')][0]).color);
    check(`RAISE label is dark flat ink (${raiseInk})`, raiseInk === 'rgb(26, 20, 10)');
    // Contrast on the real (rendered) background and light spread, v1 vs v2, phone and PC widths.
    for (const finish of ['v1', 'v2']) for (const vw of [390, 1440]) {
      await pg.setViewportSize({ width: vw, height: 900 }); await pg.waitForTimeout(250);
      for (const [scope, bars] of vw < 600 ? [['phone', [`rp-finish-bar-${finish}`, `rp-finish-off-${finish}`]]] : [['pc', [`rp-finish-pc-${finish}`]]]) {
        for (const bar of bars) for (const id of ['rp-bar-fold', 'rp-bar-call', 'rp-bar-raise']) {
          const loc = pg.getByTestId(bar).getByTestId(id); await loc.scrollIntoViewIfNeeded();
          const disabled = await loc.getAttribute('aria-disabled') === 'true', m = await measureGem(pg, loc), worst = Math.min(...m.texts.map(t => t.contrast));
          const spread = (m.crown[2] / m.crown[3]).toFixed(2), ends = (m.crown[0] / m.crown[3]).toFixed(2);
          info.push(`finish ${finish} ${scope.padEnd(5)} ${bar.replace(/rp-finish-|-v\d/g, '').padEnd(3)} ${id.slice(7).padEnd(5)} contrast ${m.texts.map(t => `"${t.text}" ${t.contrast}`).join(' / ')} · crown light 4/10/20/50/80/90/96% ${m.crown.join(' ')} (20%÷50% ${spread}, 4%÷50% ${ends})`);
          if (finish === 'v2' && disabled) info.push(`v2 ${scope} ${id.slice(7)} is disabled (opacity 0.45, WCAG-exempt): contrast ${worst}`);
          if (finish === 'v2') {
            if (!disabled) check(`v2 ${scope} ${bar.includes('off') ? 'reserve' : 'turn'} ${id.slice(7)}: text contrast on the rendered background ≥ 4.5 (${m.texts.map(t => `${t.text} ${t.contrast}`).join(', ')})`, worst >= 4.5);
            if (scope === 'pc') check(`v2 pc ${id.slice(7)}: crown light spans the width (20 %/80 % vs centre ${(m.crown[2] / m.crown[3]).toFixed(2)}/${(m.crown[4] / m.crown[3]).toFixed(2)} ≥ 0.8) and the ends turn darker outside the rim light (4 %/96 % ≈ 12 px in: ${(m.crown[0] / m.crown[3]).toFixed(2)}/${(m.crown[6] / m.crown[3]).toFixed(2)}, darker end < 1)`,
              m.crown[2] / m.crown[3] >= 0.8 && m.crown[4] / m.crown[3] >= 0.8 && Math.min(m.crown[0], m.crown[6]) < m.crown[3]);
          }
        }
      }
    }
    await pg.setViewportSize({ width: 390, height: 844 }); await pg.waitForTimeout(250);
    // Held button: same box (no sink, no shrink), the shade layer appears; released: gone.
    {
      const b = pg.getByTestId('rp-live-bar').getByTestId('rp-bar-fold'); await b.scrollIntoViewIfNeeded();
      const r0 = await b.boundingBox();
      await pg.mouse.move(r0.x + r0.width / 2, r0.y + r0.height / 2); await pg.mouse.down(); await pg.waitForTimeout(200);
      const held = await b.evaluate(e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, shade: !!e.querySelector('[data-testid="gem-shade"]'), tf: getComputedStyle(e).transform }; });
      await pg.mouse.move(r0.x + r0.width / 2, r0.y - 120); await pg.mouse.up(); await pg.waitForTimeout(80);
      const after = await b.evaluate(e => !!e.querySelector('[data-testid="gem-shade"]'));
      check(`pressed gem: no move/resize (Δy ${(held.y - r0.y).toFixed(2)}, ${Math.round(held.w)}×${Math.round(held.h)}, transform ${held.tf}) + shade ${held.shade}→${after}`,
        Math.abs(held.y - r0.y) < 0.1 && Math.abs(held.w - r0.width) < 0.1 && Math.abs(held.h - r0.height) < 0.1 && held.tf === 'none' && held.shade && !after);
    }
    {
      const sizes = await pg.evaluate(() => { const legacy = [...document.querySelectorAll('[data-testid="rp-legacy-bar"]')][0].querySelector('[role="button"]').getBoundingClientRect();
        const next = document.querySelector('[data-testid="rp-gem-bar"] [role="button"]').getBoundingClientRect(); return [legacy.width, legacy.height, next.width, next.height].map(Math.round); });
      check(`gem bar keeps the button size (legacy ${sizes[0]}×${sizes[1]} / new ${sizes[2]}×${sizes[3]})`, sizes[1] === sizes[3] && sizes[1] === 52 && Math.abs(sizes[0] - sizes[2]) <= 1);
    }
    const st = await pg.evaluate(() => { const rows = [...document.querySelectorAll('[data-testid="rp-button-row"]')];
      const gem = i => rows[i].querySelector('[data-testid="rp-gem-bar"]');
      return { reservedFold: gem(5).querySelectorAll('[data-testid="gem-reserved"]').length, reservedCall: gem(6).querySelectorAll('[data-testid="gem-reserved"]').length,
        offline: gem(3).querySelectorAll('[aria-disabled="true"]').length, out: gem(7).querySelectorAll('[aria-disabled="true"]').length, idle: gem(4).querySelectorAll('[aria-disabled="true"]').length,
        allInTone: [...gem(2).querySelectorAll('[data-testid="rp-bar-raise"] [data-testid="gem-body"]')].map(r => document.getElementById(r.getAttribute('fill').match(/url\(#(.+)\)/)[1]).querySelector('stop').getAttribute('stop-color'))[0] }; });
    check(`states: reserved ring 1/1, offline 3 disabled, folded 3 disabled, idle 1 disabled (${JSON.stringify(st)})`, st.reservedFold === 1 && st.reservedCall === 1 && st.offline === 3 && st.out === 3 && st.idle === 1);
    check(`raise closed: third button turns ALL-IN amethyst (${st.allInTone})`, (st.allInTone || '').toUpperCase() === '#A45CC6');

    // ── Sync: preset ⇄ gauge ⇄ input ⇄ confirm label; Enter / 완료 only close the keyboard ────────────────
    const live = pg.getByTestId('rp-live');
    const state = () => live.evaluate(e => ({ input: e.querySelector('[data-testid="raise-input"]')?.value, now: e.querySelector('[data-testid="raise-gauge"]')?.getAttribute('aria-valuenow'),
      bar: e.querySelector('[data-testid="rp-bar-raise"]').textContent, barDisabled: e.querySelector('[data-testid="rp-bar-raise"]').getAttribute('aria-disabled'),
      log: e.querySelector('[data-testid="rp-log"]').textContent, warn: e.querySelector('[data-testid="raise-warn"]')?.getAttribute('aria-label') ?? e.querySelector('[data-testid="raise-warn"]')?.textContent ?? null, open: !!e.querySelector('[data-testid="raise-panel"]'),
      focused: document.activeElement?.getAttribute('data-testid') === 'raise-input', done: !!e.querySelector('[data-testid="raise-done"]'),
      selected: [...e.querySelectorAll('[data-testid="raise-preset"][aria-pressed="true"]')].map(p => p.getAttribute('aria-label')),
      thumb: (() => { const t = e.querySelector('[data-testid="raise-gauge-thumb"]'), g = e.querySelector('[data-testid="raise-gauge"]'); if (!t) return null; const a = t.getBoundingClientRect(), b = g.getBoundingClientRect(); return (b.bottom - 7 - (a.top + a.height / 2)) / (b.height - 14); })() }));
    await live.scrollIntoViewIfNeeded();
    let s = await state();
    check(`gauge stands outside the sheet (not inside raise-panel)`, await live.evaluate(e => !!e.querySelector('[data-testid="raise-gauge-dock"]') && !e.querySelector('[data-testid="raise-panel"] [data-testid="raise-gauge"]')));
    check(`opens at the minimum (input ${s.input}, gauge ${s.now}, bar "${s.bar}", 2× selected)`, s.input === '800' && s.now === '800' && s.bar.includes('800') && s.selected[0]?.startsWith('2×'));
    await live.getByRole('button', { name: /^3× / }).click(); s = await state();
    check(`3× → input 1200 · gauge 1200 · bar 1,200 · only 3× selected (${s.input}/${s.now}/${s.bar}/${s.selected})`, s.input === '1200' && s.now === '1200' && s.bar.includes('1,200') && s.selected.length === 1 && s.selected[0].startsWith('3×'));
    await live.getByTestId('raise-input').fill('5000'); s = await state();
    check(`typed 5000 → gauge 5000 · bar 5,000 · thumb at ${s.thumb?.toFixed(3)} (expected ${((5000 - 800) / 25600).toFixed(3)}) · no preset selected · 완료 shown while typing (${s.done})`, s.now === '5000' && s.bar.includes('5,000') && Math.abs(s.thumb - (5000 - 800) / 25600) < 0.02 && s.selected.length === 0 && s.done);
    {
      const g = live.getByTestId('raise-gauge'), b = await g.boundingBox(), y0 = await pg.evaluate(() => scrollY);
      await pg.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await pg.mouse.down(); await pg.mouse.move(b.x + b.width / 2, b.y - 40, { steps: 6 }); await pg.mouse.up();
      const top = await state();
      await pg.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await pg.mouse.down(); await pg.mouse.move(b.x + b.width / 2, b.y + b.height + 40, { steps: 6 }); await pg.mouse.up();
      const bottom = await state(), y1 = await pg.evaluate(() => scrollY);
      check(`gauge drag: top → 26400 (${top.input}, bar ${top.bar}), bottom → 800 (${bottom.input}) · page did not scroll (${y0}→${y1})`, top.input === '26400' && top.bar.includes('26,400') && bottom.input === '800' && bottom.now === '800' && y0 === y1);
    }
    await live.getByTestId('raise-input').fill('500'); s = await state();
    check(`below minimum: warning "${s.warn}" · bar confirm disabled (${s.barDisabled})`, !!s.warn && s.warn.includes('최소') && s.barDisabled === 'true');
    await live.getByTestId('raise-input').fill('1350'); await live.getByTestId('raise-input').press('Enter'); s = await state();
    check(`Enter on 1350 closes the keyboard only: nothing sent (${s.log}), sheet open, input kept ${s.input}, not focused`, s.log.endsWith('—') && s.open && s.input === '1350' && !s.focused);
    await live.getByTestId('raise-field').click(); s = await state();
    check(`tapping the amount field focuses the input and shows 완료 (${s.focused}/${s.done})`, s.focused && s.done);
    await live.getByTestId('raise-done').click(); s = await state();
    check(`완료 closes the keyboard only: nothing sent (${s.log}), sheet open, value ${s.input}, 완료 hidden`, s.log.endsWith('—') && s.open && !s.focused && !s.done && s.input === '1350');
    await live.getByTestId('rp-bar-raise').click(); s = await state();
    check(`bar confirm sends the amount and closes (${s.log}, open ${s.open})`, s.log.endsWith('raise 1350') && !s.open && s.bar.trim() === '레이즈');
    await live.getByTestId('rp-bar-raise').click(); s = await state();
    check(`third button reopens the sheet at the minimum (${s.open}, ${s.input})`, s.open && s.input === '800');
    await live.getByRole('button', { name: /^4× / }).click(); await live.getByTestId('rp-live-unit').click(); s = await state();
    const chipsLine = await live.evaluate(e => e.querySelector('[data-testid="raise-chips"]')?.textContent);
    check(`BB unit: same 1,600 chips shown as 8 BB (input ${s.input}, ${chipsLine}, bar ${s.bar})`, s.input === '8' && chipsLine === '1,600칩' && s.bar.includes('8 BB') && s.now === '1600');
    await live.getByTestId('rp-live-unit').click();
    await live.getByTestId('rp-bar-raise').click(); s = await state();
    check(`bar confirm sends the selected total (${s.log})`, s.log.endsWith('raise 1600') && !s.open);
    await live.getByTestId('rp-bar-raise').click(); await pg.keyboard.press('Escape'); s = await state();
    check(`Escape closes the sheet (open ${s.open})`, !s.open);
    await live.getByTestId('rp-bar-raise').click();
    await live.getByTestId('raise-close').click(); s = await state();
    check(`round metal X closes (named "닫기") (open ${s.open})`, !s.open);
    await live.getByTestId('rp-bar-raise').click();

    for (const [w, h] of VIEWPORTS) {
      await pg.setViewportSize({ width: w, height: h });
      await pg.waitForTimeout(350);
      check(`${w}×${h}: no horizontal overflow`, await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const cutAll = await pg.evaluate(scopes => [...document.querySelectorAll(scopes)].flatMap(s => [...s.querySelectorAll('div[dir="auto"]')])
        .filter(t => t.scrollWidth > t.clientWidth + 1 || t.scrollHeight > t.clientHeight + 1).map(t => t.textContent.slice(0, 24)), NEW_SCOPES);
      // FT-BUG-019 (known, label text unchanged): the 11 px reservation caption is wider than a 320 px bar button.
      const cut = cutAll.filter(t => !(w <= 320 && t === '무조건 콜 예약됨 ✓')), known = cutAll.length - cut.length;
      check(`${w}: no text cut in new panel / buttons ${[...new Set(cut)].join(' | ')}`, cut.length === 0);
      if (known) info.push(`${w}: FT-BUG-019 caption "무조건 콜 예약됨 ✓" cut in ${known} bar(s) — same as today's bar`);
      const small = await pg.evaluate(scopes => [...document.querySelectorAll(scopes)]
        .flatMap(s => [...s.querySelectorAll('[role="button"], [role="adjustable"], [role="slider"], [data-testid="raise-field"]')])
        .map(b => b.getBoundingClientRect()).filter(r => r.width > 0 && (r.width < 43.5 || r.height < 43.5)).map(r => `${Math.round(r.width)}×${Math.round(r.height)}`), NEW_SCOPES);
      check(`${w}: touch targets ≥ 44 px ${[...new Set(small)].join(' ')}`, small.length === 0);
      const overlap = await pg.evaluate(scopes => {
        const bad = [];
        for (const s of document.querySelectorAll(scopes)) {
          const items = [...s.querySelectorAll('[role="button"], [data-testid="raise-gauge"], [data-testid="raise-field"], [data-testid="raise-limits"], [data-testid="raise-warn"], [data-testid="raise-gauge-max"], [data-testid="raise-gauge-min"]')]
            .filter(e => !e.parentElement.closest('[role="button"], [data-testid="raise-field"]')).map(e => [e.getAttribute('aria-label') || e.getAttribute('data-testid'), e.getBoundingClientRect()]);
          items.forEach(([a, ra], i) => items.slice(i + 1).forEach(([b, rb]) => { if (ra.left < rb.right - 1 && rb.left < ra.right - 1 && ra.top < rb.bottom - 1 && rb.top < ra.bottom - 1) bad.push(`${a}×${b}`); }));
          const sr = s.getBoundingClientRect(); items.forEach(([a, r]) => { if (r.left < sr.left - 0.5 || r.right > sr.right + 0.5 || r.bottom > sr.bottom + 0.5) bad.push(`${a} outside`); });
        }
        return [...new Set(bad)]; }, NEW_SCOPES);
      check(`${w}: no overlapping controls inside panel / bar / gauge ${overlap.join(' ')}`, overlap.length === 0);
      const sync = await pg.evaluate(() => [...document.querySelectorAll('[data-testid="rp-amount"]')].map(c => { const g = c.querySelector('[data-testid="raise-gauge"]'), i = c.querySelector('[data-testid="raise-input"]'), bb = c.querySelector('[data-testid="raise-chips"]');
        if (g && bb) return bb.textContent.replace(/[^0-9]/g, '') + ':' + g.getAttribute('aria-valuenow');
        return g ? `${i.value}:${g.getAttribute('aria-valuenow')}` : null; }).filter(Boolean));
      check(`${w}: amount states — gauge follows input (${sync.join(' ')})`, sync.every(p => { const [a, b] = p.split(':').map(Number); return a === b || (a < 800 && b === 800); }));
      for (const id of ['rp-compare', 'rp-amounts', 'rp-live-section', 'rp-buttons', 'rp-finish'])
        await pg.getByTestId(id).screenshot({ path: path.join(out, `${id.replace('rp-', '')}-${w}.png`) });
    }
    await pg.setViewportSize({ width: 390, height: 844 }); await pg.waitForTimeout(200);
    await pg.screenshot({ path: path.join(out, 'full-390.png'), fullPage: true });

    // ── Table preview: the table never moves, whatever opens ─────────────────────────────────────────────
    const tp = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 390, height: 844 } });
    tp.on('pageerror', e => errors.push('table: ' + e.message));
    tp.on('console', m => { if (m.type() === 'error') errors.push('table: ' + m.text()); });
    await tp.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const diff = (a, b) => Object.keys(a).filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k])).join(',');
    for (const seats of [6, 10]) for (const [w, h] of TABLE_VIEWPORTS) {
      const tag = `table ${seats}p ${w}×${h}`, shot = name => tp.screenshot({ path: path.join(out, `table-${seats}-${w}x${h}-${name}.png`) });
      await tp.setViewportSize({ width: w, height: h });
      await tp.goto(`${origin}/frame?seats=${seats}`); await tp.getByTestId('pv-bar').waitFor();
      await tp.evaluate(async () => { await document.fonts.ready; }); await tp.waitForTimeout(400);
      const g0 = await tp.evaluate(() => window.__geom());
      const scrolled = g0.scrollTop !== 0 || await tp.evaluate(() => !!document.querySelector('[data-testid="table-seat-scroll"]'));
      await shot('closed');
      const steps = [];
      const step = async (name, run, after) => { await run(); await tp.waitForTimeout(250); const g = await tp.evaluate(() => window.__geom()); steps.push([name, same(g, g0) ? '' : diff(g, g0)]); if (after) await after(); };
      // Raise: sheet + stand-alone gauge over the table.
      await step('raise open', () => tp.getByTestId('rp-bar-raise').click());
      await shot('raise');
      const geo = await tp.evaluate(() => { const r = e => { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; };
        const sheet = document.querySelector('[data-testid="raise-panel"]'), dock = document.querySelector('[data-testid="raise-gauge-dock"]'), track = document.querySelector('[data-testid="raise-gauge"]');
        const inter = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
        const deep = el => [el, ...el.querySelectorAll('*')].map(r).filter(b => b.w > 0 && b.h > 0).reduce((u, b) => !u ? b : { x: Math.min(u.x, b.x), y: Math.min(u.y, b.y), w: Math.max(u.x + u.w, b.x + b.w) - Math.min(u.x, b.x), h: Math.max(u.y + u.h, b.y + b.h) - Math.min(u.y, b.y) }, null);
        const t = document.querySelector('[data-testid="pv-table"]'), tb = r(t);
        const vis = b => ({ ...b, h: Math.max(0, Math.min(b.y + b.h, tb.y + tb.h) - Math.max(b.y, tb.y)), y: Math.max(b.y, tb.y) });
        const parts = { board: t.querySelector('[data-testid="board-cards"]'), pot: t.querySelector('[data-testid="web-community"] > div'), myCards: t.querySelector('[data-testid="web-hero"] > div'), myPanel: t.querySelector('[data-testid="hero-emote"]') };
        const pct = (el, cover) => { const b = vis(deep(el)); const a = b.w * b.h; return a > 0 ? Math.round(inter(b, cover) / a * 100) : 0; };
        const S = r(sheet), G = dock ? r(dock) : null;
        const seats = [...t.querySelectorAll('[data-testid="web-seat"]')].map(deep).map(vis), bets = [...t.querySelectorAll('[data-testid="seat-bet"], [data-testid="hero-bet"]')].map(deep);
        return { sheetH: Math.round(S.h), sheetW: Math.round(S.w), track: track ? Math.round(r(track).h) : 0, gauge: G && { x: Math.round(G.x), y: Math.round(G.y), w: Math.round(G.w), h: Math.round(G.h) },
          bySheet: Object.fromEntries(Object.entries(parts).map(([k, el]) => [k, el ? pct(el, S) : null])),
          seatsBySheet: seats.filter(b => b.h > 0 && inter(b, S) > 0).length, betsBySheet: bets.filter(b => inter(b, S) > 0).length,
          gaugeHits: G ? [...Object.entries(parts).filter(([k, el]) => el && inter(vis(deep(el)), G) > 0).map(([k]) => k), ...seats.filter(b => inter(b, G) > 0).map(() => 'seat'), ...bets.filter(b => inter(b, G) > 0).map(() => 'bet')] : [],
          gaugeInView: G ? G.y >= tb.y - 0.5 && G.x + G.w <= innerWidth + 0.5 : false, seats: seats.length,
          sheetBeside: G ? Math.abs(G.y + G.h - (S.y + S.h)) < 1 && G.x >= S.x + S.w : false };
      });
      const mode = await tp.evaluate(() => window.__dockMode);
      if (h >= 700) check(`${tag}: gauge outside the sheet (${mode}), track ${geo.track}px (160–220 where the space allows, else longest clear ≥ 110), clear of board/pot/my cards/seats/bets (${geo.gaugeHits.join(',') || 'none'})`,
        geo.gauge && geo.track >= 110 && geo.track <= 220 && geo.gaugeHits.length === 0 && geo.gaugeInView);
      else { check(`${tag} (compact): gauge shown outside the sheet (${mode}), track ${geo.track}px ≥ 110`, geo.gauge && geo.track >= 110 && geo.gaugeInView);
        info.push(`${tag} compact gauge ${mode} · track ${geo.track}px · covers ${geo.gaugeHits.join(',') || 'nothing'}`); }
      info.push(`${tag} sheet ${geo.sheetW}×${geo.sheetH} covers board ${geo.bySheet.board}% · pot ${geo.bySheet.pot}% · my cards ${geo.bySheet.myCards}% · my panel ${geo.bySheet.myPanel}% · seats ${geo.seatsBySheet}/${geo.seats} · bets ${geo.betsBySheet} · gauge ${geo.gauge ? `${geo.gauge.w}×${geo.gauge.h} at ${geo.gauge.x},${geo.gauge.y}` : '—'} track ${geo.track}px ${geo.sheetBeside ? 'beside sheet' : 'above sheet'}`);
      // Gauge ⇄ input ⇄ bar while the table stays put; dragging never scrolls the table.
      {
        const g = tp.getByTestId('raise-gauge'), b = await g.boundingBox(), val = () => tp.evaluate(() => ({ input: document.querySelector('[data-testid="raise-input"]').value, now: document.querySelector('[data-testid="raise-gauge"]').getAttribute('aria-valuenow'), bar: document.querySelector('[data-testid="rp-bar-raise"]').textContent }));
        await step('gauge drag', async () => { await tp.mouse.move(b.x + b.width / 2, b.y + b.height - 4); await tp.mouse.down(); await tp.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 5 }); await tp.mouse.up(); });
        const mid = await val();
        await step('gauge to top', async () => { await tp.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await tp.mouse.down(); await tp.mouse.move(b.x + b.width / 2, b.y - 60, { steps: 5 }); await tp.mouse.up(); });
        const top = await val();
        await step('preset 3×', () => tp.getByRole('button', { name: /^3× / }).click());
        const p3 = await val();
        check(`${tag}: gauge ⇄ input ⇄ bar (mid ${mid.input}/${mid.now}, top ${top.input}, 3× ${p3.input}/${p3.now}/${p3.bar})`, mid.input === mid.now && +mid.input > 800 && +mid.input < 26_400 && top.input === '26400' && top.bar.includes('26,400') && p3.now === '1200' && p3.bar.includes('1,200'));
      }
      // Typing: keyboard layer over everything; 완료 / Enter close it without betting.
      await step('type (keyboard)', async () => { await tp.getByTestId('raise-field').click(); await tp.getByTestId('raise-input').fill('2500'); });
      await shot('keyboard');
      const kb = await tp.evaluate(() => { const s = document.querySelector('[data-testid="raise-panel"]').getBoundingClientRect(), k = document.querySelector('[data-testid="pv-keyboard"]')?.getBoundingClientRect();
        return { kb: !!k, above: k ? s.bottom <= k.top + 0.5 : false, done: !!document.querySelector('[data-testid="raise-done"]') }; });
      await step('완료', () => tp.getByTestId('raise-done').click());
      const afterDone = await tp.evaluate(() => ({ kb: !!document.querySelector('[data-testid="pv-keyboard"]'), log: document.querySelector('[data-testid="pv-log"]').textContent, input: document.querySelector('[data-testid="raise-input"]')?.value, bar: document.querySelector('[data-testid="rp-bar-raise"]').textContent }));
      await step('Enter', async () => { await tp.getByTestId('raise-field').click(); await tp.getByTestId('raise-input').press('Enter'); });
      const afterEnter = await tp.evaluate(() => ({ kb: !!document.querySelector('[data-testid="pv-keyboard"]'), log: document.querySelector('[data-testid="pv-log"]').textContent }));
      check(`${tag}: keyboard layer opens with the sheet above it and 완료 (${kb.kb}/${kb.above}/${kb.done}); 완료 and Enter close it without betting (log "${afterDone.log}"/"${afterEnter.log}", amount kept ${afterDone.input}, bar ${afterDone.bar})`,
        kb.kb && kb.above && kb.done && !afterDone.kb && !afterEnter.kb && afterDone.log === '—' && afterEnter.log === '—' && afterDone.input === '2500' && afterDone.bar.includes('2,500'));
      await step('X close', () => tp.getByTestId('raise-close').click());
      // Chat, review, menu, result: layers only.
      await step('chat open', () => tp.getByTestId('chat-toggle').click()); await shot('chat');
      await step('chat close', () => tp.getByRole('button', { name: '채팅 닫기' }).last().click());
      await step('review open', () => tp.getByTestId('history-toggle').click()); await shot('review');
      await step('review close', () => tp.getByTestId('history-toggle').click());
      await step('menu open', () => tp.getByTestId('side-menu-toggle').click()); await shot('menu');
      await step('menu close', () => tp.getByRole('button', { name: '메뉴 닫기', exact: true }).click());
      await step('result open', () => tp.evaluate(() => window.__preview.result(true))); await shot('result');
      await step('result close', () => tp.getByTestId('result-close').click());
      // Bet actions: the hand changes, the geometry does not.
      await step('call', () => tp.getByTestId('rp-bar-call').click()); await shot('after-call');
      await step('reset', () => tp.evaluate(() => window.__preview.reset()));
      const hb = await tp.evaluate(() => window.__geom());
      await step('fold', () => tp.getByTestId('rp-bar-fold').click());
      const ha = await tp.evaluate(() => window.__geom()), foldDy = `my cards Δy ${(ha.heroCards[1] - hb.heroCards[1]).toFixed(1)}px, my panel Δy ${(ha.heroPanel[1] - hb.heroPanel[1]).toFixed(1)}px, hero block h ${hb.hero[3]}→${ha.hero[3]}`;
      await step('reset', () => tp.evaluate(() => window.__preview.reset()));
      await step('raise confirm', async () => { await tp.getByTestId('rp-bar-raise').click(); await tp.getByRole('button', { name: /^3× / }).click(); await tp.getByTestId('rp-bar-raise').click(); });
      const log = await tp.evaluate(() => document.querySelector('[data-testid="pv-log"]').textContent);
      check(`${tag}: actions sent call → fold → raise 1200 through the bar (${log})`, log === 'call,fold,raise 1200');
      const fold = steps.find(([n]) => n === 'fold'), moved = steps.filter(([n, d]) => d && n !== 'fold');
      if (fold[1]) info.push(`${tag}: KNOWN (PokerTable, game code) fold moves the hero block: ${foldDy}`);
      check(`${tag}: table size/position/scroll, seats, board, pot, my cards, my panel unchanged after ${steps.length - 1} overlay/bet steps (fold reported separately) (${moved.map(([n, d]) => `${n}: ${d}`).join('; ') || 'Δ 0'})`, moved.length === 0);
      if (scrolled) info.push(`${tag}: table scrolls inside its own area (compact screen) — scrollTop kept at ${g0.scrollTop} through every step`);
      await tp.evaluate(() => window.__preview.reset()); await tp.waitForTimeout(150);
    }
    check('page errors: 0', errors.length === 0);
  } finally { await browser?.close(); server.close(); }
  for (const c of checks) console.log(`${c.ok ? 'PASS' : 'FAIL'} ${c.label}`);
  for (const line of info) console.log(`INFO ${line}`);
  if (errors.length) console.log(errors.join('\n'));
  const failed = checks.filter(c => !c.ok).length;
  console.log(`${checks.length - failed}/${checks.length} passed · screenshots: ${path.relative(root, out)}`);
  process.exitCode = failed ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 1; });
