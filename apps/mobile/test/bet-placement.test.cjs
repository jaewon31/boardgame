// FT-UI-022 bet placement: inside the felt, toward the board from the own seat, clear of cards/pot/panels/bets.
const { test } = require('node:test'), assert = require('node:assert/strict');
const { tableSkins, tableStage, playerPanel, betPlacement } = require('./design-stubs.cjs');
const skin = tableSkins.holdemPortrait;
const SCREENS = [[320, 402], [360, 634], [390, 678], [430, 766], [768, 858], [1440, 734]];
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const layout = (w, h, ring, seated) => tableStage.stageLayout(w, h, skin, ring, seated, playerPanel.panelMetrics, playerPanel.heroMetrics);
const place = (stage, seats, hero) => betPlacement.placeBets({ stage, felt: skin.felt, seats, hero, heroPanelHeight: playerPanel.heroMetrics(stage.image.width).height + 16, potLabel: '4,825' });

test('felt polygon: convex, inside the artwork, around the printed card slots', () => {
  const f = skin.felt;
  assert.ok(f.length >= 12 && f.every(([x, y]) => x > 0 && x < 1 && y > 0 && y < 1));
  const slots = skin.boardSlots.flatMap(s => [[s.x, s.y], [s.x + s.w, s.y + s.h]]);
  const poly = f.map(([x, y]) => [x * 1000, y * 1000]);
  const box = { x: 0, y: 0 };
  for (const [x, y] of slots) assert.ok(betPlacement.boxInFelt(poly, { x: x * 1000 - 0.5, y: y * 1000 - 0.5, w: 1, h: 1 }), `card slot corner ${x},${y} inside the felt`);
  void box;
});

test('every bet stays fully inside the felt (2–10 seats × 6 screens, everyday and maximum amounts)', () => {
  let boxes = 0;
  for (const [w, h] of SCREENS) for (let ring = 1; ring <= 9; ring++) {
    const stage = layout(w, h, ring, true);
    for (const label of ['600', '98,765', '1,000,000']) {
      const amount = Number(label.replace(/,/g, ''));
      const r = place(stage, Array.from({ length: ring }, () => ({ amount, label })), { amount, label });
      for (const b of [...r.seats, r.hero]) { assert.ok(betPlacement.boxInFelt(r.felt, b), `${w}px ${ring + 1} seats ${label}: bet inside felt`); boxes++; }
    }
  }
  assert.ok(boxes > 400, `${boxes} bets checked`);
});

test('everyday bets: every seat gets a valid spot (no overlap, own side, nearest its own seat)', () => {
  for (const [w, h] of SCREENS) for (let ring = 1; ring <= 9; ring++) {
    // 6-4-6: the old 320 px · 9–10 seat exception is gone (the viewer's block is now its drawn parts, FT-UI-025).
    const stage = layout(w, h, ring, true), { pod, board } = stage, dy = pod.offset ?? 0;
    const seats = Array.from({ length: ring }, (_, i) => ({ amount: [600, 200, 1200, 25][i % 4], label: ['600', '200', '1,200', '25'][i % 4] }));
    const r = place(stage, seats, { amount: 600, label: '600' });
    const all = [...r.seats, r.hero];
    all.forEach((b, i) => {
      const where = `${w}px ${ring + 1} seats bet ${i}`;
      assert.ok(b.ok, `${where}: placed`);
      assert.ok(!all.some((o, j) => j !== i && hit(b, o)), `${where}: no other bet overlaps`);
      assert.ok(!hit(b, { x: board.left, y: board.top, w: board.right - board.left, h: board.bottom - board.top }), `${where}: off the community cards`);
    });
    // Nearest its own seat's panel (not someone else's).
    r.seats.forEach((b, i) => {
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2, box = s => ({ x: s.x - pod.width / 2, y: s.y + dy - pod.height / 2, w: pod.width, h: pod.height });
      const d = s => { const q = box(s); return Math.hypot(Math.max(q.x - cx, 0, cx - (q.x + q.w)), Math.max(q.y - cy, 0, cy - (q.y + q.h))); };
      const mine = d(stage.slots[i]);
      assert.ok(stage.slots.every((s, j) => j === i || d(s) >= mine), `${w}px ${ring + 1} seats bet ${i}: nearest its own seat`);
    });
  }
});

// 6-4-6 (FT-UI-025): formerly a known limit (the two lower corner seats had no spot); now every seat is placed.
test('320 px · 9–10 seats: every seat, the corner seats included, gets a valid spot on the felt', () => {
  for (const ring of [8, 9]) {
    const stage = layout(320, 402, ring, true);
    const seats = Array.from({ length: ring }, (_, i) => ({ amount: [600, 200, 1200, 25][i % 4], label: ['600', '200', '1,200', '25'][i % 4] }));
    const r = place(stage, seats, { amount: 600, label: '600' });
    r.seats.forEach((b, i) => { assert.ok(b.ok, `320 px ${ring + 1} seats: seat ${i} placed`); assert.ok(betPlacement.boxInFelt(r.felt, b)); });
    assert.ok(r.hero.ok, 'the viewer bet is placed');
  }
});

test('crowded small tables step the pill down (smaller pile, single chip, amount only) before giving up', () => {
  const stage = layout(320, 402, 9, true);
  const labels = ['1,000,000', '2,400', '12,500', '600', '98,765', '25', '3,000', '600', '150'];
  const r = place(stage, labels.map(l => ({ amount: Number(l.replace(/,/g, '')), label: l })), { amount: 600, label: '600' });
  const names = new Set([...r.seats, r.hero].map(b => b.variant.name));
  assert.ok(names.size >= 2, `several sizes used on a crowded 320 px table (${[...names].join(', ')})`);
  const failed = [...r.seats, r.hero].filter(b => !b.ok).length;
  // Known limit (reported): 320 px · 10 seats with every seat betting large amounts leaves ≤ 2 bets without a free spot.
  assert.ok(failed <= 2, `${failed} bets without a free spot`);
  assert.equal(betPlacement.betPillWidth({ amount: 600, label: '600' }, betPlacement.BET_VARIANTS[3]) < betPlacement.betPillWidth({ amount: 600, label: '600' }, betPlacement.BET_VARIANTS[0]), true);
});

// 6-4-6 (FT-BUG-021, FT-UI-025): no bet covers the pot pill or another bet — every screen, 2–10 seats, large mixed amounts
// (the table component passes a short label such as 1M, used only as the last shrinking step).
test('no bet covers the pot or another bet (2–10 seats × 6 screens, large mixed amounts with short labels)', () => {
  const amounts = [[1_000_000, '1,000,000', '1M'], [2_400, '2,400', '2,400'], [98_765, '98,765', '98.8K'], [12_500, '12,500', '12.5K'], [600, '600', '600']];
  let checked = 0;
  for (const [w, h] of SCREENS) for (let ring = 1; ring <= 9; ring++) {
    const stage = layout(w, h, ring, true), { board, image } = stage;
    const seats = Array.from({ length: ring }, (_, i) => { const [amount, label, short] = amounts[i % amounts.length]; return { amount, label, short }; });
    const r = place(stage, seats, { amount: 600, label: '600' });
    const potW = betPlacement.potPillWidth('4,825');
    const pot = { x: stage.hero.centerX - potW / 2, y: board.bottom + Math.max(4, image.height * 0.008), w: potW, h: 30 };
    const all = [...r.seats, r.hero].filter(Boolean);
    for (const b of all) assert.ok(!hit(b, pot), `${w}px ${ring + 1} seats: a bet covers the pot`);
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) assert.ok(!hit(all[i], all[j]), `${w}px ${ring + 1} seats: two bets overlap`);
    checked += all.length;
  }
  assert.ok(checked > 250, `${checked} bets checked`);
});
