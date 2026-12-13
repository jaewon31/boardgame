// 7-5 PLAY-04: independent check of the all-in equity shown in the game (Table Mate).
// The reference below does NOT use the product's evaluator (packages/shared/src/handEvaluation.ts, best of 21 five-card
// subsets) nor its enumeration / pot code (apps/mobile/src/services/showdownEquity.ts). It ranks 7 cards directly from
// rank/suit counts, enumerates every remaining board exactly (preflop included), and splits each pot itself.
// Usage: node docs/verification/7-5/scripts/equity-independent.mjs [--json out.json]
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../../../..');
const product = await import(pathToFileURL(path.join(root, 'apps/mobile/src/services/showdownEquity.ts')).href);

import { rank7, exact } from './equity-reference.mjs';
// ---------- scenarios ----------
const h = s => s.split(' ').filter(Boolean);
const input = (board, players, pots, knownExtra = []) => ({ handId: 'v', board: h(board), knownExtra: h(knownExtra.join(' ')).filter(Boolean),
  players: players.map(([id, cards]) => ({ id, cards: h(cards) })), pots: pots ?? [{ amount: 1000, eligibleIds: players.map(p => p[0]) }] });
const scenarios = [
  ['HU preflop · AA vs KK', input('', [['a', '14s 14h'], ['b', '13s 13h']])],
  ['HU preflop · AKs vs QQ', input('', [['a', '14s 13s'], ['b', '12h 12d']])],
  ['HU flop · set vs flush draw', input('12h 7h 2c', [['a', '12s 12d'], ['b', '14h 13h']])],
  ['HU turn · set vs flush draw', input('12h 7h 2c 3d', [['a', '12s 12d'], ['b', '14h 13h']])],
  ['HU turn · split (board broadway)', input('14s 13s 12s 11s', [['a', '2c 3d'], ['b', '2h 3h']])],
  ['HU turn · drawing dead / certain win', input('14h 14d 14c 2s', [['a', '13h 13d'], ['b', '12s 11s']])],
  ['3-way preflop · AA / KK / 87s', input('', [['a', '14s 14h'], ['b', '13s 13h'], ['c', '8c 7c']])],
  ['3-way flop · AA / KK / 98h', input('10h 7c 2h', [['a', '14s 14d'], ['b', '13d 13c'], ['c', '9h 8h']])],
  ['3-way turn · folded cards known', input('10h 7c 2h 4s', [['a', '14s 14d'], ['b', '13d 13c'], ['c', '9h 8h']], undefined, ['6h 5h'])],
  ['3-way flop · side pot (short a)', input('10h 7c 2h', [['a', '14s 14d'], ['b', '13d 13c'], ['c', '9h 8h']],
    [{ amount: 300, eligibleIds: ['a', 'b', 'c'] }, { amount: 800, eligibleIds: ['b', 'c'] }])],
  ['4-way flop · multiway', input('9d 6c 3h', [['a', '14c 14d'], ['b', '9s 9h'], ['c', '8d 7d'], ['d', '6s 6h']])],
];
const seeded = seed => () => { seed = (seed + 0x6D2B79F5) >>> 0; let v = Math.imul(seed ^ seed >>> 15, seed | 1); v ^= v + Math.imul(v ^ v >>> 7, v | 61); return ((v ^ v >>> 14) >>> 0) / 4294967296; };
const rows = []; let failed = 0;
for (const [name, inp] of scenarios) {
  const started = Date.now(), ref = exact(inp), refMs = Date.now() - started;
  const shown = await product.calculateEquity(inp);              // exactly what the game shows (default seed)
  let pooled = null;                                             // sampled cases: 20 other seeds pooled (bias check)
  if (shown.mode === 'sampled') {
    const runs = []; for (let k = 1; k <= 20; k++) runs.push(await product.calculateEquity(inp, { random: seeded(k * 7919) }));
    pooled = Object.fromEntries(inp.players.map(p => [p.id, runs.reduce((s, r) => s + r.shares.find(x => x.id === p.id).share, 0) / runs.length]));
  }
  for (const p of ref.players) {
    const got = shown.shares.find(x => x.id === p.id).share;
    const potsGot = shown.pots.map(pot => pot.players.find(x => x.id === p.id) ?? null);
    const exactMode = shown.mode === 'exact';
    // Exact: identical counts expected (float tolerance only). Sampled: per-sample share is bounded in [0,1], so its
    // variance ≤ e(1-e); 2,000 samples → σ = sqrt(e(1-e)/2000). Pass within 3.5σ (≈ 99.95 % two-sided), floor 0.5 %p.
    const sigma = Math.sqrt(Math.max(p.equity * (1 - p.equity), 1e-12) / shown.samples);
    const tol = exactMode ? 1e-9 : Math.max(3.5 * sigma, 0.005);
    const ok = Math.abs(got - p.equity) <= tol && (!exactMode || potsGot.every((v, i) => !v || (Math.abs(v.win - p.pots[i].win) < 1e-9 && Math.abs(v.tie - p.pots[i].tie) < 1e-9 && Math.abs(v.share - p.pots[i].share) < 1e-9)));
    const pooledOk = pooled ? Math.abs(pooled[p.id] - p.equity) <= Math.max(3.5 * sigma / Math.sqrt(20), 0.002) : true;
    if (!ok || !pooledOk) failed++;
    rows.push({ scenario: name, player: p.id, cards: inp.players.find(x => x.id === p.id).cards.join(' '), board: inp.board.join(' ') || '—',
      mode: shown.mode, samples: shown.samples, refBoards: ref.boards, refMs,
      expected: +(p.equity * 100).toFixed(3), actual: +(got * 100).toFixed(3), diff: +((got - p.equity) * 100).toFixed(3), tolerance: +(tol * 100).toFixed(3),
      win: +(p.pots[0].win * 100).toFixed(3), tie: +(p.pots[0].tie * 100).toFixed(3), pooled20: pooled ? +(pooled[p.id] * 100).toFixed(3) : null,
      verdict: ok && pooledOk ? 'PASS' : 'FAIL' });
  }
}
// The evaluator itself against a few fixed orderings (sanity, independent of the product).
const order = ['14s 13s 12s 11s 10s 2d 3c', '9d 9h 9s 9c 2d 3c 4h', '8d 8h 8s 4c 4d 2h 3s', '2s 7s 9s 11s 13s 3d 4c', '14d 2s 3h 4c 5d 9s 9h', '10d 10h 10s 2c 3d 7h 8s', '5d 5h 4s 4c 9d 2h 13s', '6d 6h 2s 9c 11d 13h 3s', '14d 12h 9s 7c 4d 3h 2s'];
const ranked = order.map(c => rank7(h(c)));
const orderingOk = ranked.every((v, i) => i === 0 || ranked[i - 1] > v) && rank7(h('14s 2d 3c 4h 5s 9d 11c')) < rank7(h('6s 2d 3c 4h 5s 9d 11c'));
if (!orderingOk) failed++;
console.table(rows.map(r => ({ scenario: r.scenario, player: r.player, mode: r.mode, 'exact %': r.expected, 'shown %': r.actual, 'diff %p': r.diff, 'tol %p': r.tolerance, verdict: r.verdict })));
console.log(JSON.stringify({ evaluatorOrdering: orderingOk ? 'PASS' : 'FAIL', failed }));
const out = process.argv.indexOf('--json'); if (out > 0) fs.writeFileSync(process.argv[out + 1], JSON.stringify({ rows, evaluatorOrdering: orderingOk, failed }, null, 1));
process.exitCode = failed ? 1 : 0;
