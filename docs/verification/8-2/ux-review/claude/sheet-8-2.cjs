// Contact sheet from a screencast film: node sheet-8-2.cjs <scenario> <film> <user> <t0> <t1> <cols> <out.png> [crop x,y,w,h] [stepMs]
// Picks every frame in [t0, t1] (or one per stepMs), labels each with its time relative to t0.
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '../../../../..');
const { chromium } = require(path.join(root, '.qa-web/node_modules/playwright'));
const [scen, film, user, t0s, t1s, colsS, outFile, crop, stepS] = process.argv.slice(2);
const dir = path.join(root, '.qa-web/ux-review-8-2', scen, 'film', film, user);
const frames = JSON.parse(fs.readFileSync(path.join(dir, 'frames.json'), 'utf8'));
const t0 = +t0s, t1 = +t1s, cols = +colsS, step = +(stepS || 0);
let pick = frames.filter(f => f.t >= t0 && f.t <= t1);
if (step) { const out = []; let next = t0; for (const f of pick) if (f.t >= next) { out.push(f); next = f.t + step; } pick = out; }
const [cx, cy, cw, ch] = (crop && crop !== '-' ? crop : '0,0,0,0').split(',').map(Number);
(async () => {
  const b = await chromium.launch({ channel: 'chrome' });
  const p = await b.newPage();
  const img = f => 'data:image/jpeg;base64,' + fs.readFileSync(path.join(dir, f.file)).toString('base64');
  const size = await p.evaluate(src => new Promise(r => { const i = new Image(); i.onload = () => r([i.width, i.height]); i.src = src; }), img(pick[0]));
  const [w, h] = cw ? [cw, ch] : size;
  const scale = Math.min(1, 1600 / (cols * w));
  const cell = f => `<figure style="margin:0;width:${w * scale}px;height:${h * scale + 18}px;overflow:hidden"><div style="width:${w * scale}px;height:${h * scale}px;overflow:hidden;position:relative">
    <img src="${img(f)}" style="position:absolute;left:${-cx * scale}px;top:${-cy * scale}px;width:${size[0] * scale}px"></div>
    <figcaption style="font:600 13px sans-serif;color:#eee;text-align:center">+${Math.round(f.t - t0)} ms</figcaption></figure>`;
  await p.setContent(`<body style="margin:0;background:#111;display:grid;grid-template-columns:repeat(${cols},auto);gap:4px;padding:4px;width:max-content">${pick.map(cell).join('')}</body>`);
  await p.waitForTimeout(200);
  const bodySize = await p.evaluate(() => [document.body.scrollWidth, document.body.scrollHeight]);
  await p.setViewportSize({ width: bodySize[0], height: bodySize[1] });
  await p.screenshot({ path: outFile, fullPage: true });
  console.log(outFile, pick.length, 'frames', JSON.stringify(pick.map(f => Math.round(f.t - t0))));
  await b.close();
})();
