import type { NormRect, TableSkin } from '../design/tableSkins';

// Screen geometry for the in-game table (presentation only). The table artwork is drawn once at its
// own aspect ratio (contain); seats, cards and the pot are placed on it in the artwork's coordinates.
// Seat order/assignment stays with the server and seatRing(); this only says where each slot is drawn.

export type BetSide = 'left' | 'right' | 'above' | 'below';
/** `betAlign`: for above/below bets, which pod edge the pill lines up with (edge seats keep a wide pill on screen). */
export interface StageSlot { x: number; y: number; bet: BetSide; betAlign?: BetAlign }
export type BetAlign = 'start' | 'center' | 'end';
export interface StageLayout {
  /** Drawn height (≥ viewport height; larger means the table scrolls). */
  height: number; scroll: boolean;
  image: { left: number; top: number; width: number; height: number };
  /** `offset` (optional, 6-4-1 preview): the seat footprint is centred at anchor y + offset (default 0 = centred on the anchor). */
  pod: { width: number; height: number; avatar: number; empty: number; offset?: number;
    /** FT-UI-022 panel: card-back strip above the panel row and the card width (bets may use the strip beside the cards). */
    overhang?: number; card?: number };
  slots: StageSlot[];
  board: { cardWidth: number; cards: { left: number; top: number }[]; top: number; bottom: number; left: number; right: number };
  hero: { centerX: number; bottom: number; cardWidth: number; width: number };
}
/** Which of the nine rail anchors to use for a ring of `count` opponents (symmetric left/right). */
const SUBSETS: Record<number, number[]> = {
  1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [1, 3, 5, 7], 5: [1, 3, 4, 5, 7], 6: [0, 2, 3, 5, 6, 8],
  7: [0, 2, 3, 4, 5, 6, 8], 8: [0, 1, 2, 3, 5, 6, 7, 8], 9: [0, 1, 2, 3, 4, 5, 6, 7, 8],
};
export function ringAnchors(skin: Pick<TableSkin, 'ring' | 'bottom'>, count: number, withBottom: boolean): [number, number][] {
  if (count <= 0) return [];
  // Spectators (no own seat): the bottom-centre spot is a ring seat too, first in clockwise order.
  if (withBottom) return count === 1 ? [skin.bottom] : [skin.bottom, ...ringAnchors(skin, count - 1, false)];
  const pick = SUBSETS[Math.min(count, 9)] ?? SUBSETS[9];
  return pick.map(i => skin.ring[i]);
}
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** Vertical gap between neighbouring side anchors (fraction of image height). */
const SIDE_GAP = 0.155;
/** Status/controls row height reserved above a scrolling table. */
const STATUS_ROW = 48;
/**
 * FT-UI-021 bet pill (PokerTable BetPill): mini ChipStack (14 px chips, ≤ 2 columns × 4) + the amount label.
 * `w` is the collision estimate for a typical wide bet (2 chip columns + a 7-character amount such as 999,400);
 * longer amounts still render in full, and the layout check (scripts/test-ingame-card-chip.cjs) measures them.
 */
export const BET_PILL = { h: 20, w: 84, chip: 14, columns: 2, perColumn: 4, gap: 3, padLeft: 3, padRight: 6 } as const;
/** Height of the viewer's block above its own hole cards' height: own bet (20 + 4), hand label, panel and timer. */
const HERO_EXTRA = 100;

export function podMetrics(imageWidth: number) {
  const width = clamp(Math.round(imageWidth * 0.2), 64, 88);
  const avatar = clamp(Math.round(width * 0.36), 24, 34);
  // Avatar (half above the info box), name + chips lines (2 × 13), box padding/border (5), one status/timer line (12).
  return { width, avatar, height: avatar + 26 + 5 + 12, empty: clamp(Math.round(imageWidth * 0.12), 44, 56) };
}

/** True when the table cannot fit this area without overlapping seats, so it scrolls (stageLayout().scroll). */
export function stageScrolls(width: number, viewportHeight: number, skin: TableSkin): boolean {
  const aspect = skin.size.width / skin.size.height, fitHeight = Math.min(viewportHeight, width / aspect);
  const needed = Math.ceil((podMetrics(fitHeight * aspect).height + 10) / SIDE_GAP);
  return Math.min(Math.max(fitHeight, needed), width / aspect) > viewportHeight + 0.5;
}

/** Seat footprint used for spacing and bet placement. */
export type PodSize = StageLayout['pod'];
/**
 * `podOf` (optional, 6-4-1 preview): seat size for the drawn table, e.g. the new player panel. The table size
 * itself is still chosen with the current podMetrics, so the game layout is unchanged when it is omitted.
 */
/** `heroOf` (optional, 6-4-1): size of the viewer's panel, so its block (bet + hole cards + hand label + panel + note) is kept clear of bets. */
export function stageLayout(width: number, viewportHeight: number, skin: TableSkin, ringCount: number, viewerSeated: boolean, podOf?: (imageWidth: number) => PodSize,
  heroOf?: (imageWidth: number) => { width: number; height: number }): StageLayout {
  const aspect = skin.size.width / skin.size.height;
  const fitHeight = Math.min(viewportHeight, width / aspect);
  // Smallest image height that keeps side pods apart; below that the stage scrolls instead of overlapping.
  const needed = Math.ceil((podMetrics(fitHeight * aspect).height + 10) / SIDE_GAP);
  const imageHeight = Math.min(Math.max(fitHeight, needed), width / aspect);
  // A scrolling table keeps a strip above the artwork for the status row, which then stays clear of the top seat.
  const scrolling = imageHeight > viewportHeight + 0.5;
  const height = scrolling ? imageHeight + STATUS_ROW : viewportHeight;
  const image = { width: imageHeight * aspect, height: imageHeight, left: (width - imageHeight * aspect) / 2, top: scrolling ? STATUS_ROW : (height - imageHeight) / 2 };
  const pod: StageLayout['pod'] = podOf ? podOf(image.width) : podMetrics(image.width);
  const at = ([nx, ny]: [number, number]) => ({ x: image.left + nx * image.width, y: image.top + ny * image.height });
  const rect = (r: NormRect) => ({ left: image.left + r.x * image.width, top: image.top + r.y * image.height, width: r.w * image.width, height: r.h * image.height });
  const boxes = skin.boardSlots.map(rect);
  // Cards cover the printed slot (slightly taller than it), centred on it.
  const cardWidth = Math.min(...boxes.map(b => b.width * 0.92));
  const cards = boxes.map(b => ({ left: b.left + (b.width - cardWidth) / 2, top: b.top + (b.height - cardWidth * 1.4) / 2 }));
  const heroCard = clamp(Math.round(image.width * 0.11), 32, 54);
  const heroPanel = heroOf?.(image.width);
  const heroWidth = Math.max(pod.width + 24, heroCard * 2 + 40, heroPanel?.width ?? 0), heroBottom = image.top + skin.heroBottom * image.height;
  // Viewer's block above heroBottom: own bet (20 + 4), cards (+2), hand label (~18), panel, note line (~15).
  const heroExtra = heroPanel ? 24 + 2 + 18 + heroPanel.height + 15 : HERO_EXTRA;
  // Areas a bet pill must not cover: the five cards, the pot pill under them, and (FT-UI-021) the viewer's block
  // (own bet + hole cards + hand label + panel) and every seat pod, so wider chip pills never sit on a player.
  type Box = { x: number; y: number; w: number; h: number };
  const keepOut: Box[] = [{ x: boxes[0].left, y: boxes[0].top, w: boxes[4].left + boxes[4].width - boxes[0].left, h: boxes[0].height },
    { x: width / 2 - 64, y: boxes[0].top + boxes[0].height, w: 128, h: 34 }];
  if (viewerSeated) { const h = heroCard * 1.4 + heroExtra, w = Math.max(heroWidth, heroCard * 2.12 + 8); keepOut.push({ x: width / 2 - w / 2, y: heroBottom - h, w, h }); }
  const CHIP = { w: BET_PILL.w, h: BET_PILL.h };
  const alignedX = (x: number, align: BetAlign) => align === 'start' ? x - pod.width / 2 : align === 'end' ? x + pod.width / 2 - CHIP.w : x - CHIP.w / 2;
  const chipAt = (x: number, y: number, side: BetSide, align: BetAlign): Box => side === 'right' ? { x: x + pod.width / 2 + 2, y: y - CHIP.h / 2, ...CHIP } : side === 'left' ? { x: x - pod.width / 2 - 2 - CHIP.w, y: y - CHIP.h / 2, ...CHIP }
    : side === 'below' ? { x: alignedX(x, align), y: y + pod.height / 2 + 2, ...CHIP } : { x: alignedX(x, align), y: y - pod.height / 2 - 2 - CHIP.h, ...CHIP };
  const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const centres = ringAnchors(skin, ringCount, !viewerSeated).map(anchor => {
    const p = at(anchor);
    return { anchor, x: clamp(p.x, pod.width / 2 + 2, width - pod.width / 2 - 2), y: p.y };
  });
  const dy = pod.offset ?? 0;
  const pods: Box[] = centres.map(c => ({ x: c.x - pod.width / 2, y: c.y + dy - pod.height / 2, w: pod.width, h: pod.height }));
  const placed: Box[] = [];
  const slots = centres.map(({ anchor: [nx, ny], x, y }, i) => {
    // Prefer the side facing the felt, then above/below, then the outer side; a side is free when the pill stays on
    // screen and clear of the cards, the pot, the viewer's block, the other seats and the pills already placed.
    const inward: BetSide = nx < 0.35 ? 'right' : nx > 0.65 ? 'left' : ny < 0.5 ? 'below' : 'above';
    const outward: BetSide = inward === 'right' ? 'left' : inward === 'left' ? 'right' : inward === 'below' ? 'above' : 'below';
    const order = [...new Set<BetSide>([inward, ny < 0.5 ? 'below' : 'above', ny < 0.5 ? 'above' : 'below', outward])];
    // Above/below a side seat, the pill starts at the pod edge nearest the screen edge and grows toward the felt.
    const betAlign: BetAlign = nx < 0.35 ? 'start' : nx > 0.65 ? 'end' : 'center';
    const free = (box: Box) => box.x >= 0 && box.x + box.w <= width && !keepOut.some(b => overlaps(box, b)) && !pods.some((b, j) => j !== i && overlaps(box, b)) && !placed.some(b => overlaps(box, b));
    // No free side. Game (podOf omitted): the side facing the felt, as before. 6-4-1 preview (podOf given): the
    // least-covering side — cards, pot, viewer, seats and off-screen weigh 3× an overlap with another pill.
    const area = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    const cost = (box: Box) => 3 * (keepOut.reduce((s, b) => s + area(box, b), 0) + pods.reduce((s, b, j) => s + (j === i ? 0 : area(box, b)), 0)
      + Math.max(0, -box.x) * box.h + Math.max(0, box.x + box.w - width) * box.h) + placed.reduce((s, b) => s + area(box, b), 0);
    const bet = order.find(side => free(chipAt(x, y + dy, side, betAlign)))
      ?? (podOf ? order.reduce((best, side) => cost(chipAt(x, y + dy, side, betAlign)) < cost(chipAt(x, y + dy, best, betAlign)) ? side : best, inward) : inward);
    placed.push(chipAt(x, y + dy, bet, betAlign));
    return { x, y, bet, betAlign };
  });
  return {
    height, scroll: height > viewportHeight + 0.5, image, pod, slots,
    board: { cardWidth, cards, top: boxes[0].top, bottom: boxes[0].top + boxes[0].height, left: boxes[0].left, right: boxes[4].left + boxes[4].width },
    hero: { centerX: width / 2, bottom: heroBottom, cardWidth: heroCard, width: heroWidth },
  };
}
