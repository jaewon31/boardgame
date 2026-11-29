import type { NormRect, TableSkin } from '../design/tableSkins';

// Screen geometry for the in-game table (presentation only). The table artwork is drawn once at its
// own aspect ratio (contain); seats, cards and the pot are placed on it in the artwork's coordinates.
// Seat order/assignment stays with the server and seatRing(); this only says where each slot is drawn.

export type BetSide = 'left' | 'right' | 'above' | 'below';
export interface StageSlot { x: number; y: number; bet: BetSide }
export interface StageLayout {
  /** Drawn height (≥ viewport height; larger means the table scrolls). */
  height: number; scroll: boolean;
  image: { left: number; top: number; width: number; height: number };
  pod: { width: number; height: number; avatar: number; empty: number };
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

export function stageLayout(width: number, viewportHeight: number, skin: TableSkin, ringCount: number, viewerSeated: boolean): StageLayout {
  const aspect = skin.size.width / skin.size.height;
  const fitHeight = Math.min(viewportHeight, width / aspect);
  // Smallest image height that keeps side pods apart; below that the stage scrolls instead of overlapping.
  const needed = Math.ceil((podMetrics(fitHeight * aspect).height + 10) / SIDE_GAP);
  const imageHeight = Math.min(Math.max(fitHeight, needed), width / aspect);
  // A scrolling table keeps a strip above the artwork for the status row, which then stays clear of the top seat.
  const scrolling = imageHeight > viewportHeight + 0.5;
  const height = scrolling ? imageHeight + STATUS_ROW : viewportHeight;
  const image = { width: imageHeight * aspect, height: imageHeight, left: (width - imageHeight * aspect) / 2, top: scrolling ? STATUS_ROW : (height - imageHeight) / 2 };
  const pod = podMetrics(image.width);
  const at = ([nx, ny]: [number, number]) => ({ x: image.left + nx * image.width, y: image.top + ny * image.height });
  const rect = (r: NormRect) => ({ left: image.left + r.x * image.width, top: image.top + r.y * image.height, width: r.w * image.width, height: r.h * image.height });
  const boxes = skin.boardSlots.map(rect);
  // Cards cover the printed slot (slightly taller than it), centred on it.
  const cardWidth = Math.min(...boxes.map(b => b.width * 0.92));
  const cards = boxes.map(b => ({ left: b.left + (b.width - cardWidth) / 2, top: b.top + (b.height - cardWidth * 1.4) / 2 }));
  // Areas a bet chip must not cover: the five cards and the pot pill under them.
  const keepOut = [{ x: boxes[0].left, y: boxes[0].top, w: boxes[4].left + boxes[4].width - boxes[0].left, h: boxes[0].height },
    { x: width / 2 - 64, y: boxes[0].top + boxes[0].height, w: 128, h: 34 }];
  const CHIP = { w: 58, h: 18 };
  const chipAt = (x: number, y: number, side: BetSide) => side === 'right' ? { x: x + pod.width / 2 + 2, y: y - CHIP.h / 2, ...CHIP } : side === 'left' ? { x: x - pod.width / 2 - 2 - CHIP.w, y: y - CHIP.h / 2, ...CHIP }
    : side === 'below' ? { x: x - CHIP.w / 2, y: y + pod.height / 2 + 2, ...CHIP } : { x: x - CHIP.w / 2, y: y - pod.height / 2 - 2 - CHIP.h, ...CHIP };
  const hits = (a: { x: number; y: number; w: number; h: number }) => keepOut.some(b => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h);
  const slots = ringAnchors(skin, ringCount, !viewerSeated).map(anchor => {
    const p = at(anchor), [nx, ny] = anchor;
    const x = clamp(p.x, pod.width / 2 + 2, width - pod.width / 2 - 2), y = p.y;
    // Prefer the side facing the felt; fall back to above/below when that would cover the cards or the pot.
    const inward: BetSide = nx < 0.35 ? 'right' : nx > 0.65 ? 'left' : ny < 0.5 ? 'below' : 'above';
    const bet = ([inward, ny < 0.5 ? 'below' : 'above', ny < 0.5 ? 'above' : 'below'] as BetSide[]).find(side => !hits(chipAt(x, y, side))) ?? inward;
    return { x, y, bet };
  });
  const heroCard = clamp(Math.round(image.width * 0.11), 32, 54);
  return {
    height, scroll: height > viewportHeight + 0.5, image, pod, slots,
    board: { cardWidth, cards, top: boxes[0].top, bottom: boxes[0].top + boxes[0].height, left: boxes[0].left, right: boxes[4].left + boxes[4].width },
    hero: { centerX: width / 2, bottom: image.top + skin.heroBottom * image.height, cardWidth: heroCard, width: Math.max(pod.width + 24, heroCard * 2 + 40) },
  };
}
