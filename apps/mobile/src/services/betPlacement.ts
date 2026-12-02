import type { StageLayout } from './tableStage';
import { stackColumns } from './chipStack';
import { textWidth } from './playerPanel';

// FT-UI-022 bet placement (presentation only — amounts come from the server state as they are).
// Every bet pill (chip pile + amount) is placed:
//  • fully inside the table felt (convex polygon measured from the artwork, TableSkin.felt),
//  • on the line from its own seat toward the board centre, as close to the seat as possible,
//  • clear of the community cards, the pot pill, every seat panel, the viewer's block and other bets,
//  • nearer to its own seat than to any other seat (so it is never read as someone else's bet).
// Sizes are the real rendered sizes: the amount text width and the chip columns that amount needs. When no
// position fits, the pill steps down (smaller pile, then a single chip, then the amount alone); the text size never
// shrinks. 6-4-6: last of all the amount is written short (1M, 12.5K) when the caller gives a short label.

export interface BetEntry { amount: number; label: string; /** Short form (e.g. 1M) for the last step on a crowded small table; the full label stays the accessibility name. */ short?: string }
export interface BetVariant { name: 'full' | 'compact' | 'mini' | 'text' | 'short'; chip: number; columns: number; perColumn: number; h: number; padLeft: number; padRight: number; gap: number }
export const BET_VARIANTS: readonly BetVariant[] = [
  { name: 'full', chip: 14, columns: 2, perColumn: 4, h: 20, padLeft: 3, padRight: 6, gap: 3 },
  { name: 'compact', chip: 12, columns: 1, perColumn: 3, h: 18, padLeft: 3, padRight: 6, gap: 3 },
  { name: 'mini', chip: 11, columns: 1, perColumn: 1, h: 16, padLeft: 3, padRight: 5, gap: 2 },
  // Last resort on a crowded small table: no chip picture, the amount alone (same 10 px text) on the dark pill.
  { name: 'text', chip: 0, columns: 0, perColumn: 0, h: 16, padLeft: 5, padRight: 5, gap: 0 },
  // 6-4-6 (FT-UI-025): the amount alone, written short; used only when the entry has a shorter label.
  { name: 'short', chip: 0, columns: 0, perColumn: 0, h: 16, padLeft: 5, padRight: 5, gap: 0 },
];
/** The label drawn for an entry in a variant. */
export const betLabel = (entry: BetEntry, v: BetVariant) => v.name === 'short' && entry.short ? entry.short : entry.label;
/** Variants worth trying for an entry ('short' only when it is actually shorter). */
const variantsFor = (entry: BetEntry) => BET_VARIANTS.filter(v => v.name !== 'short' || (!!entry.short && entry.short.length < entry.label.length));
/** Amount label: 10 px semibold tabular (PokerTable styles.betText); 11 px on roomy tables (6-4-6, FT-UI-016, betTextSize). */
const LABEL_SIZE = 10;
/** Bet amount text size for a table: 11 px once the artwork is at least 380 px wide (≈ 390 px phones and up), else 10 px. */
export const betTextSize = (imageWidth: number) => imageWidth >= 380 ? 11 : LABEL_SIZE;
export interface BetBox { x: number; y: number; w: number; h: number; variant: BetVariant; /** false = no position satisfied every rule (best effort). */ ok: boolean }
type Box = { x: number; y: number; w: number; h: number };

/** Rendered pill width for an amount/label in a variant (ChipStack width + amount text + paddings). */
export function betPillWidth(entry: BetEntry, v: BetVariant, size = LABEL_SIZE) {
  const text = textWidth(betLabel(entry, v), size) + 2;
  if (!v.chip) return Math.ceil(v.padLeft + text + v.padRight);
  const cols = Math.max(1, Math.min(v.columns, stackColumns(entry.amount, { maxColumns: v.columns, maxPerColumn: v.perColumn }).length));
  const chips = cols * v.chip + (cols - 1) * v.chip * 0.14; // ChipStack: 100-unit chips + 14-unit gaps
  return Math.ceil(v.padLeft + chips + v.gap + text + v.padRight);
}
/** Pot pill size (GameInformation PotDetails: 14 px text, 12 px side padding, ≥ 28 px tall + border). */
export function potPillWidth(label: string) { return Math.ceil(textWidth(`POT  ${label}`, 14) + 0.3 * (label.length + 5) + 26); }

/** Distance from a point to a box (0 inside). */
const boxDistance = (x: number, y: number, b: Box) => Math.hypot(Math.max(b.x - x, 0, x - (b.x + b.w)), Math.max(b.y - y, 0, y - (b.y + b.h)));
const overlaps = (a: Box, b: Box, pad = 0) => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;
/** Point inside a convex polygon (any winding). */
function insideConvex(poly: [number, number][], x: number, y: number) {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length];
    const c = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    if (c === 0) continue;
    const s = c > 0 ? 1 : -1;
    if (sign === 0) sign = s; else if (s !== sign) return false;
  }
  return true;
}
export const boxInFelt = (poly: [number, number][], b: Box) =>
  insideConvex(poly, b.x, b.y) && insideConvex(poly, b.x + b.w, b.y) && insideConvex(poly, b.x, b.y + b.h) && insideConvex(poly, b.x + b.w, b.y + b.h);

export interface PlaceInput {
  stage: StageLayout;
  /** TableSkin.felt (normalised to the artwork). */
  felt: [number, number][];
  /** One entry per stage slot (null = no bet at that seat). */
  seats: (BetEntry | null)[];
  /** The viewer's own bet (null/undefined = none or not seated). */
  hero?: BetEntry | null;
  /** Viewer's panel height (heroMetrics) when seated: with the hole cards it forms the viewer's block. */
  heroPanelHeight?: number;
  /** Pot label, for the pot pill's real width. */
  potLabel?: string;
  /** Amount text size (betTextSize); 10 px when omitted. */
  labelSize?: number;
}
export interface PlaceResult { seats: (BetBox | null)[]; hero: BetBox | null; /** Felt polygon in stage coordinates (for checks/tests). */ felt: [number, number][] }

/** Last results by input (the table re-renders every second for the timer; bets and layout rarely change). */
const cache = new Map<string, PlaceResult>();
export function placeBets(input: PlaceInput): PlaceResult {
  const { stage, seats, hero, heroPanelHeight, potLabel } = input;
  const key = JSON.stringify([stage.height, stage.image, stage.pod, stage.slots, stage.board, stage.hero, seats, hero ?? null, heroPanelHeight ?? null, potLabel ?? null, input.felt.length, input.labelSize ?? LABEL_SIZE]);
  const hit = cache.get(key);
  if (hit) return hit;
  const result = computePlacement(input);
  cache.set(key, result);
  if (cache.size > 8) cache.delete(cache.keys().next().value!);
  return result;
}
function computePlacement({ stage, felt, seats, hero, heroPanelHeight, potLabel, labelSize = LABEL_SIZE }: PlaceInput): PlaceResult {
  const { image, pod, board } = stage;
  const poly = felt.map(([nx, ny]) => [image.left + nx * image.width, image.top + ny * image.height] as [number, number]);
  const dy = pod.offset ?? 0;
  const pods: Box[] = stage.slots.map(s => ({ x: s.x - pod.width / 2, y: s.y + dy - pod.height / 2, w: pod.width, h: pod.height }));
  // What a bet must not cover at a seat: the panel row (avatar, panel, status pill) and the card backs above it on the
  // seat's card side (PokerTable cardSideOf). The rest of the strip above the panel is free felt.
  const blocks: Box[] = stage.slots.flatMap((s, i) => {
    const box = pods[i], o = pod.overhang, cw = pod.card;
    if (!o || !cw) return [box];
    const cardsW = cw * 1.55 + 2, end = s.betAlign === 'end';
    return [{ x: box.x, y: box.y + o, w: box.w, h: box.h - o },
      { x: end ? box.x + box.w - 9 - cardsW : box.x + 3 + pod.avatar * 0.78, y: box.y, w: cardsW, h: o + 2 }];
  });
  const cardsTop = Math.min(board.top, board.cards[0].top), cardsBottom = Math.max(board.bottom, board.cards[0].top + board.cardWidth * 1.4);
  const boardBox: Box = { x: board.left, y: cardsTop, w: board.right - board.left, h: cardsBottom - cardsTop };
  const potW = potLabel ? potPillWidth(potLabel) : 128;
  // The pot row is centred on the stage (hero.centerX is always half the stage width).
  const potBox: Box = { x: stage.hero.centerX - potW / 2, y: board.bottom + Math.max(4, image.height * 0.008), w: potW, h: 30 };
  // Viewer's block without its bet: hole cards (+2), hand label (~18), panel; its bet goes above the cards.
  const heroCardsTop = heroPanelHeight !== undefined ? stage.hero.bottom - (heroPanelHeight + 18 + 2 + stage.hero.cardWidth * 1.4) : null;
  const heroBox: Box | null = heroCardsTop === null ? null : { x: stage.hero.centerX - stage.hero.width / 2, y: heroCardsTop, w: stage.hero.width, h: stage.hero.bottom - heroCardsTop };
  // 6-4-6 (FT-UI-025): the viewer's block as drawn, not one wide rectangle — the two hole cards (with their 6 px lift
  // and the winning stick under them), the hand-label row and the panel row. The felt beside the hole cards is free.
  const heroParts: Box[] = heroBox && heroCardsTop !== null ? (() => {
    const cw = stage.hero.cardWidth, cardsW = cw * 2 + Math.round(cw * 0.12) + 8, cardsH = cw * 1.4;
    return [{ x: stage.hero.centerX - cardsW / 2, y: heroCardsTop - 6, w: cardsW, h: cardsH + 6 + 6 },
      { x: heroBox.x, y: heroCardsTop + cardsH + 2, w: heroBox.w, h: heroBox.y + heroBox.h - (heroCardsTop + cardsH + 2) }];
  })() : [];
  const fixed: Box[] = [boardBox, potBox, ...heroParts];
  const target = { x: (board.left + board.right) / 2, y: (cardsTop + cardsBottom) / 2 };
  // Anchors: where each bet belongs (seat panels' row centre; the viewer: just above its cards).
  const anchors = stage.slots.map(s => ({ x: s.x, y: s.y }));
  const heroAnchor = heroBox ? { x: stage.hero.centerX, y: heroBox.y } : null;
  // Who a pill could be mistaken for: every seat panel, and the viewer's bet spot (just above its cards). The viewer's
  // whole block is an obstacle, not an owner — its bet always sits at that one spot.
  const heroSpot: Box | null = heroAnchor ? { x: heroAnchor.x, y: heroAnchor.y, w: 0, h: 0 } : null;

  type Job = { key: number; entry: BetEntry; from: { x: number; y: number }; own: Box | null };
  const jobs: Job[] = [];
  seats.forEach((entry, i) => { if (entry && stage.slots[i]) jobs.push({ key: i, entry, from: anchors[i], own: pods[i] }); });
  if (hero && heroAnchor) jobs.push({ key: -1, entry: hero, from: heroAnchor, own: heroBox });

  // Search a grid around the seat (radius ≈ 1.6 seat widths): closest to the seat wins, with a pull toward the
  // board centre; positions behind the seat (away from the board centre) are not used. `visit` sees every valid box.
  const radius = Math.max(pod.width * 1.6, 120), step = 4;
  const search = (job: Job, taken: Box[], v: BetVariant, visit: (b: Box, score: number) => void) => {
    const dx = target.x - job.from.x, dyv = target.y - job.from.y, len = Math.hypot(dx, dyv) || 1, ux = dx / len, uy = dyv / len;
    const w = betPillWidth(job.entry, v, labelSize), h = v.h;
    for (let gy = -radius; gy <= radius; gy += step) for (let gx = -radius; gx <= radius; gx += step) {
      const d = Math.hypot(gx, gy);
      if (d > radius) continue;
      const along = gx * ux + gy * uy;
      if (along < -0.25 * d) continue;
      const b = { x: job.from.x + gx - w / 2, y: job.from.y + gy - h / 2, w, h };
      if (!boxInFelt(poly, b) || fixed.some(f => overlaps(b, f, 2)) || blocks.some(q => overlaps(b, q, 2)) || taken.some(t => overlaps(b, t, 3))) continue;
      // Never nearer to another seat than to its own: measured to each seat's panel box (and the viewer's block),
      // not to a single anchor point, so a pill beside its own panel is not taken for a neighbour's.
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2, mine = boxDistance(cx, cy, job.own!);
      const rivals = job.key === -1 ? pods : [...pods.filter(q => q !== job.own), ...(heroSpot ? [heroSpot] : [])];
      if (!rivals.every(o => boxDistance(cx, cy, o) >= mine)) continue;
      visit(b, d - 0.35 * along);
    }
  };
  const tryPlace = (order: Job[]) => {
    const placed = new Map<number, BetBox>(), taken: Box[] = [];
    let failures = 0;
    const deferred: Job[] = [];
    for (const job of order) {
      let found: BetBox | null = null;
      for (const v of variantsFor(job.entry)) {
        let bestScore = Infinity;
        search(job, taken, v, (box, score) => { if (score < bestScore) { bestScore = score; found = { ...box, variant: v, ok: true }; } });
        if (found) break;
      }
      // No free spot: decided after every placeable bet has its spot, so a best-effort pill never takes one.
      if (!found) { deferred.push(job); continue; }
      placed.set(job.key, found); taken.push(found);
    }
    for (const job of deferred) {
      let found: BetBox | null = null;
      {
        // Best effort (reported as not ok): the smallest pill, still fully on the felt, where it covers the least —
        // cards, pot, the viewer's block and seat panels weigh 3× another bet. Closer to the own seat breaks ties.
        failures++;
        const vs = variantsFor(job.entry), v = vs[vs.length - 1], w = betPillWidth(job.entry, v, labelSize), h = v.h;
        const area = (a: Box, c: Box) => Math.max(0, Math.min(a.x + a.w, c.x + c.w) - Math.max(a.x, c.x)) * Math.max(0, Math.min(a.y + a.h, c.y + c.h) - Math.max(a.y, c.y));
        let fb: Box | null = null, fbCost = Infinity;
        for (let gy = -radius; gy <= radius; gy += step) for (let gx = -radius; gx <= radius; gx += step) {
          const d = Math.hypot(gx, gy);
          if (d > radius) continue;
          const bx = { x: job.from.x + gx - w / 2, y: job.from.y + gy - h / 2, w, h };
          if (!boxInFelt(poly, bx)) continue;
          const cost = 3 * (fixed.reduce((s2, f) => s2 + area(bx, f), 0) + blocks.reduce((s2, q) => s2 + area(bx, q), 0)) + taken.reduce((s2, t) => s2 + area(bx, t), 0) + d * 0.01;
          if (cost < fbCost) { fbCost = cost; fb = bx; }
        }
        fb ??= { x: target.x - w / 2, y: target.y - h / 2, w, h };
        found = { ...fb, variant: v, ok: false };
      }
      placed.set(job.key, found!); taken.push(found!);
    }
    return { placed, failures };
  };
  // Order matters on a crowded table. Try: seat order; scarcest first (fewest valid spots on an empty table for the
  // smallest pill); and the failures of the better of those first. Keep the order with the fewest unplaced bets.
  let best = tryPlace(jobs);
  if (best.failures) {
    const smallest = BET_VARIANTS[BET_VARIANTS.length - 1];
    const freedom = new Map(jobs.map(j => { let n = 0; const vs = variantsFor(j.entry); search(j, [], vs[vs.length - 1] ?? smallest, () => { n++; }); return [j.key, n]; }));
    const scarce = tryPlace([...jobs].sort((x, y) => freedom.get(x.key)! - freedom.get(y.key)!));
    if (scarce.failures < best.failures) best = scarce;
    if (best.failures) {
      const failed = jobs.filter(j => !best.placed.get(j.key)!.ok);
      const retry = tryPlace([...failed, ...jobs.filter(j => !failed.includes(j))]);
      if (retry.failures < best.failures) best = retry;
    }
  }
  return { seats: seats.map((_, i) => best.placed.get(i) ?? null), hero: best.placed.get(-1) ?? null, felt: poly };
}
