import { memo } from 'react';
import { Platform } from 'react-native';
import Svg, { Circle, G, Path, Rect, Text as SvgText } from 'react-native-svg';
import type { Card } from '@boardgame/shared';

// Table Mate classic card (preview stage, not wired into the game yet). Same props as CardArtwork so the
// game can switch by swapping the component. Drawn upright (no table perspective), one layout at every size:
// a large corner index (rank + suit) for small sizes and a large suit at the lower right, as on the concept board.
// Presentation only: card values come from the server state as before.

export const cardInk = {
  face: '#F4EEDD', // ivory, not paper white
  edge: '#CDBE9C',
  red: '#A61C2B',
  black: '#15181D',
  back: '#1C3A72',
} as const;

/** Suit shapes on a 24-unit box centred at 0,0 (classic proportions, original drawing). */
const suitPaths: Record<string, string> = {
  h: 'M0 10C-2.2 7.6-12 2.2-12-4.2C-12-8.8-8.6-11.2-5.6-11.2C-3-11.2-1-9.6 0-7.2C1-9.6 3-11.2 5.6-11.2C8.6-11.2 12-8.8 12-4.2C12 2.2 2.2 7.6 0 10Z',
  d: 'M0-12C2.6-7.6 5.8-3.6 9 0C5.8 3.6 2.6 7.6 0 12C-2.6 7.6-5.8 3.6-9 0C-5.8-3.6-2.6-7.6 0-12Z',
  s: 'M0-12C-2.4-8.6-12-3.4-12 2.8C-12 6.8-9.2 9-6.2 9C-3.8 9-2 7.8-1.1 6.2C-1.3 8.6-2.6 10.6-4.8 12H4.8C2.6 10.6 1.3 8.6 1.1 6.2C2 7.8 3.8 9 6.2 9C9.2 9 12 6.8 12 2.8C12-3.4 2.4-8.6 0-12Z',
  c: 'M-1.1 5.4C-1.3 8.4-2.6 10.5-4.8 12H4.8C2.6 10.5 1.3 8.4 1.1 5.4Z',
};
export const isRed = (suit: string) => suit === 'h' || suit === 'd';
export function rankLabel(card: Card) {
  const rank = card.slice(0, -1);
  return ({ '11': 'J', '12': 'Q', '13': 'K', '14': 'A' } as Record<string, string>)[rank] ?? rank;
}

export function ClassicSuit({ suit, x, y, size, color }: { suit: string; x: number; y: number; size: number; color?: string }) {
  const fill = color ?? (isRed(suit) ? cardInk.red : cardInk.black);
  return <G transform={`translate(${x} ${y}) scale(${size / 24})`}>
    {suit === 'c' && <>
      <Circle cx={0} cy={-6.2} r={5.4} fill={fill} />
      <Circle cx={-6} cy={2} r={5.4} fill={fill} />
      <Circle cx={6} cy={2} r={5.4} fill={fill} />
      <Rect x={-2.4} y={-4} width={4.8} height={8} fill={fill} />
    </>}
    <Path d={suitPaths[suit] ?? suitPaths.s} fill={fill} />
  </G>;
}

/** Classic serif for the index: the bundled TM Display (Libre Baskerville, OFL) on every platform. */
const indexFont = Platform.OS === 'web' ? '"TM Display", "Libre Baskerville", Georgia, "Times New Roman", serif' : 'TMDisplay-Regular';

/** Face geometry in the 100×140 box. One spec per design round; the preview compares them side by side. */
export interface ClassicFaceSpec {
  /** Corner index centre x (two-character "10" uses tenX), baseline y, font sizes, same-colour stroke width. */
  indexX: number; tenX: number; indexY: number; rankSize: number; tenSize: number; stroke: number;
  /** Small suit under the index (centre y, size) and the large suit (centre, size). */
  pipY: number; pipSize: number; bigX: number; bigY: number; bigSize: number;
}
/** Round 1 (first preview). */
export const faceRound1: ClassicFaceSpec = { indexX: 19, tenX: 21, indexY: 42, rankSize: 40, tenSize: 33, stroke: 1.3, pipY: 66, pipSize: 21, bigX: 63, bigY: 97, bigSize: 56 };
/** Round 2 (spacing only): a little more air around the corner index; large suit nudged in from the right edge and down,
 *  so the index column and the large suit read as one diagonal with even margins. */
export const faceTuned: ClassicFaceSpec = { indexX: 22, tenX: 24, indexY: 45, rankSize: 40, tenSize: 33, stroke: 1.3, pipY: 69, pipSize: 20, bigX: 64, bigY: 101, bigSize: 52 };
/** Round 2 with a heavier index (stroke only, so glyph shapes and spacing stay the same). */
export const faceTunedBold: ClassicFaceSpec = { ...faceTuned, stroke: 2.2 };
/** Adopted face (2026-11-30): round 2 tuning with the heavier index. */
export const faceAdopted = faceTunedBold;

function Face({ card, spec }: { card: Card; spec: ClassicFaceSpec }) {
  const suit = card.slice(-1);
  const label = rankLabel(card);
  const color = isRed(suit) ? cardInk.red : cardInk.black;
  const ten = label === '10';
  return <G>
    <Rect x={0.75} y={0.75} width={98.5} height={138.5} rx={7} fill={cardInk.face} stroke={cardInk.edge} strokeWidth={1.2} />
    {/* Index: a thin same-colour stroke gives the regular serif a steady printed weight on web and native alike. */}
    <SvgText x={ten ? spec.tenX : spec.indexX} y={spec.indexY} textAnchor="middle" fontFamily={indexFont} fontSize={ten ? spec.tenSize : spec.rankSize} letterSpacing={ten ? -3 : 0}
      fill={color} stroke={color} strokeWidth={spec.stroke} strokeLinejoin="round">{label}</SvgText>
    <ClassicSuit suit={suit} x={spec.indexX} y={spec.pipY} size={spec.pipSize} />
    <ClassicSuit suit={suit} x={spec.bigX} y={spec.bigY} size={spec.bigSize} />
  </G>;
}

/** Back (2026-11-30 decision): plain navy field inside the thin ivory card border. No pattern, emblem or gradient. */
function Back() {
  return <G>
    <Rect x={0.75} y={0.75} width={98.5} height={138.5} rx={7} fill={cardInk.face} stroke={cardInk.edge} strokeWidth={1.2} />
    <Rect x={6} y={6} width={88} height={128} rx={4} fill={cardInk.back} />
  </G>;
}

/** SVG content in a 100×140 box (for embedding); a missing card draws the back. */
export function ClassicCardDrawing({ card, back = false, spec = faceAdopted }: { card?: Card; back?: boolean; spec?: ClassicFaceSpec }) {
  return back || !card ? <Back /> : <Face card={card} spec={spec} />;
}

/** Card artwork with a fixed face spec; same props as CardArtwork ({ card, back, width }). */
export function classicCardArtwork(spec: ClassicFaceSpec) {
  return memo(function ClassicCardArtwork({ card, back, width }: { card?: Card; back?: boolean; width: number }) {
    return <Svg width={width} height={width * 1.4} viewBox="0 0 100 140" accessible={false}>
      <ClassicCardDrawing card={card} back={back} spec={spec} />
    </Svg>;
  });
}
/** Drop-in counterpart of CardArtwork: the adopted face (tuned + bold index). */
export const ClassicCardArtwork = classicCardArtwork(faceAdopted);
/** Name used during the round 2 review; same component as ClassicCardArtwork. */
export const ClassicCardArtworkTunedBold = ClassicCardArtwork;
/** Round 1 face, kept only for the before/after comparison in the preview. */
export const ClassicCardArtworkRound1 = classicCardArtwork(faceRound1);
