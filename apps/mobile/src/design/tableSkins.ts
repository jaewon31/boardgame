import { assets, type DesignAsset } from './assets';

// Table artwork + where things sit on it. Geometry is normalised to the source image (0…1), so the
// same numbers work at any rendered size. Presentation only: never derive seats, order or rules here.
export interface NormRect { x: number; y: number; w: number; h: number }
export interface TableSkin {
  id: string;
  asset: DesignAsset;
  /** Source pixel size; the image is always drawn at this aspect ratio (contain, never stretched). */
  size: { width: number; height: number };
  /** The five dashed community-card slots printed on the felt. */
  boardSlots: NormRect[];
  /** Opponent seat anchors on the rail, clockwise from lower-left (up the left, over the top, down the right). */
  ring: [number, number][];
  /** Bottom-centre seat (the viewer, or a ring seat for spectators). */
  bottom: [number, number];
  /** Where the viewer's block (hole cards → panel) ends, as a fraction of the image height. */
  heroBottom: number;
  /** Hole cards per player for this game (Omaha would register its own skin with 4). */
  holeCards: number;
}
const W = 941, H = 1672;
const slot = (x: number, right: number): NormRect => ({ x: x / W, y: 741 / H, w: (right - x) / W, h: (853 - 741) / H });

export const holdemPortrait: TableSkin = {
  id: 'holdem-portrait',
  asset: assets.tables.holdemPortrait,
  size: { width: W, height: H },
  boardSlots: [slot(196, 293), slot(309, 406), slot(422, 519), slot(534, 631), slot(645, 745)],
  ring: [[0.11, 0.71], [0.07, 0.555], [0.07, 0.4], [0.19, 0.245], [0.5, 0.155], [0.81, 0.245], [0.93, 0.4], [0.93, 0.555], [0.89, 0.71]],
  bottom: [0.5, 0.815],
  heroBottom: 0.9,
  holeCards: 2,
};
/** One entry per table artwork. Omaha gets its own skin (asset + holeCards: 4) when its artwork is supplied. */
export const tableSkins: Record<'holdem', TableSkin> = { holdem: holdemPortrait };
export function tableSkinFor(_game?: string): TableSkin {
  // Only Hold'em artwork exists today; other games fall back to it until their own skin is registered.
  return tableSkins.holdem;
}
