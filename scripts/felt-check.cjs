// Shared check for the in-game harnesses (FT-UI-022): every bet pill (chip pile + amount) must lie fully inside
// the table felt. The felt polygon is read from the table skin source (apps/mobile/src/design/tableSkins.ts) so the
// check and the app use the same data; it is mapped onto the drawn artwork ([data-testid="table-art"]).
const fs = require('node:fs'), path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '../apps/mobile/src/design/tableSkins.ts'), 'utf8');
const match = src.match(/felt:\s*(\[\[[\s\S]*?\]\]),/);
if (!match) throw new Error('felt polygon not found in tableSkins.ts');
const FELT = JSON.parse(match[1]);

/** Runs in the page: labels of bet pills with any corner outside the felt (and the art box used). */
function feltViolations(felt) {
  const art = document.querySelector('[data-testid="table-art"]');
  if (!art) return { art: null, outside: [] };
  const a = art.getBoundingClientRect();
  const poly = felt.map(([nx, ny]) => [a.left + nx * a.width, a.top + ny * a.height]);
  const inside = (x, y) => { let sign = 0; for (let i = 0; i < poly.length; i++) { const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length];
    const c = (bx - ax) * (y - ay) - (by - ay) * (x - ax); if (Math.abs(c) < 1e-6) continue; const s = c > 0 ? 1 : -1; if (!sign) sign = s; else if (s !== sign) return false; } return true; };
  const outside = [...document.querySelectorAll('[data-testid="seat-bet"],[data-testid="hero-bet"]')].filter(e => {
    const r = e.getBoundingClientRect(); if (!r.width || !r.height) return false;
    // 0.5 px tolerance for sub-pixel rounding at the corners.
    return ![[r.left + 0.5, r.top + 0.5], [r.right - 0.5, r.top + 0.5], [r.left + 0.5, r.bottom - 0.5], [r.right - 0.5, r.bottom - 0.5]].every(([x, y]) => inside(x, y));
  }).map(e => e.textContent);
  return { art: { w: Math.round(a.width), h: Math.round(a.height) }, outside };
}
module.exports = { FELT, feltViolations };
