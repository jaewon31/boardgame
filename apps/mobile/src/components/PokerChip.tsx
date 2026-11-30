import { memo } from 'react';
import { Platform } from 'react-native';
import Svg, { Circle, G, Path, Rect, Text as SvgText } from 'react-native-svg';
import { chipValueLabel, stackColumns, type ChipValue, type StackColumn } from '../services/chipStack';
import { fontStacks, nativeFontFamily } from '../design/tokens';

// Table Mate poker chips (preview stage, not wired into the game yet). Flat colours with one darker side band,
// six edge inserts, an inner ring and a centre value — after the concept board chips, without gradients or gloss.
// One Svg per chip or per pile keeps many piles cheap to draw. Presentation only: amounts come from the server.

export interface ChipTone { body: string; band: string; insert: string; ring: string; ink: string }
export const chipTones: Record<ChipValue, ChipTone> = {
  1: { body: '#E8E1CF', band: '#C2B89F', insert: '#2C4A7A', ring: '#2C4A7A', ink: '#1E2430' },
  5: { body: '#8B5A2E', band: '#64401F', insert: '#F1EBDD', ring: '#F1EBDD', ink: '#FFF9EC' },
  25: { body: '#17797F', band: '#0F5559', insert: '#F1EBDD', ring: '#F1EBDD', ink: '#FFF9EC' },
  100: { body: '#B4232C', band: '#7F161D', insert: '#F3EEE2', ring: '#F3EEE2', ink: '#FFF9EC' },
  500: { body: '#1E8541', band: '#135C2C', insert: '#F3EEE2', ring: '#F3EEE2', ink: '#FFF9EC' },
  1000: { body: '#25282D', band: '#121417', insert: '#E9E4D8', ring: '#E9E4D8', ink: '#FFF9EC' },
  5000: { body: '#2347A6', band: '#172F72', insert: '#F3EEE2', ring: '#F3EEE2', ink: '#FFF9EC' },
  10000: { body: '#6A2C99', band: '#4A1D6C', insert: '#F3EEE2', ring: '#F3EEE2', ink: '#FFF9EC' },
  // Gold chip: dark label (white on amber would be about 2.4:1).
  50000: { body: '#D8921F', band: '#9E6614', insert: '#FFF6E2', ring: '#FFF6E2', ink: '#2E1D05' },
};

const labelFont = Platform.OS === 'web' ? fontStacks.sans : nativeFontFamily.bold;
/** Below this pixel diameter the centre value is not drawn (colour and inserts identify the chip). */
export const CHIP_LABEL_MIN = 22;

/** Top face in a 100×100 box. `turn` rotates the inserts (degrees, clockwise; 0 = one insert on the far side). */
function TopFace({ value, label, turn = 0 }: { value: ChipValue; label: boolean; turn?: number }) {
  const tone = chipTones[value];
  const text = chipValueLabel(value);
  return <G>
    <Circle cx={50} cy={50} r={49} fill={tone.body} stroke={tone.band} strokeWidth={1.5} />
    {[0, 60, 120, 180, 240, 300].map(a => <Rect key={a} x={44} y={1.6} width={12} height={13} rx={1.5} fill={tone.insert} transform={`rotate(${a + turn} 50 50)`} />)}
    <Circle cx={50} cy={50} r={34} fill="none" stroke={tone.ring} strokeWidth={1.6} opacity={0.75} />
    {label && <SvgText x={50} y={50} dy={text.length >= 3 ? 8.5 : 10} textAnchor="middle" fontFamily={labelFont} fontWeight="700"
      fontSize={text.length >= 3 ? 24 : 29} fill={tone.ink}>{text}</SvgText>}
  </G>;
}

/** One chip seen from above. */
export const PokerChip = memo(function PokerChip({ value, size }: { value: ChipValue; size: number }) {
  return <Svg width={size} height={size} viewBox="0 0 100 100" accessible={false}>
    <TopFace value={value} label={size >= CHIP_LABEL_MIN} />
  </Svg>;
});

const RY = 21, T = 11, GAP = 14;
export const CHIP_STACK_LABEL_MIN = 36;
/** Side band of one stacked chip whose top ellipse is centred at (x0 + 50, cy). */
function Band({ value, x0, cy, turn }: { value: ChipValue; x0: number; cy: number; turn: number }) {
  const tone = chipTones[value];
  // Same insert angles as the top face (rotation 0 = the far side), so side inserts line up with the rim.
  const inserts = [0, 60, 120, 180, 240, 300].map(a => (270 + a + turn) * Math.PI / 180)
    .map(t => ({ s: Math.sin(t), c: Math.cos(t) })).filter(p => p.s > 0.2);
  return <G>
    <Path d={`M${x0} ${cy}A50 ${RY} 0 0 0 ${x0 + 100} ${cy}L${x0 + 100} ${cy + T}A50 ${RY} 0 0 1 ${x0} ${cy + T}Z`} fill={tone.band} />
    {inserts.map((p, i) => { const half = 8 * p.s; return <Rect key={i} x={x0 + 50 + 50 * p.c - half} y={cy + RY * p.s} width={half * 2} height={T} fill={tone.insert} opacity={0.92} />; })}
    <Path d={`M${x0} ${cy + T}A50 ${RY} 0 0 0 ${x0 + 100} ${cy + T}`} fill="none" stroke="#000000" strokeWidth={0.8} opacity={0.35} />
  </G>;
}

/**
 * A pile of chips seen at a slight angle: one column per denomination, bottom-aligned, in one Svg.
 * `amount` uses the shared breakdown; `columns` draws explicit counts. `chipSize` is the chip diameter in px.
 */
export const ChipStack = memo(function ChipStack({ amount = 0, columns, chipSize, maxColumns = 3, maxPerColumn = 8, label = true }:
  { amount?: number; columns?: StackColumn[]; chipSize: number; maxColumns?: number; maxPerColumn?: number; label?: boolean }) {
  const piles = columns ?? stackColumns(amount, { maxColumns, maxPerColumn });
  if (!piles.length) return null;
  const tallest = Math.max(...piles.map(p => p.shown));
  const width = piles.length * 100 + (piles.length - 1) * GAP;
  const height = RY * 2 + T * tallest + 2;
  const bottom = height - 1 - RY; // centre of the lowest chip's bottom ellipse
  // The top face is foreshortened, so its value only reads on larger piles.
  const showLabel = label && chipSize >= CHIP_STACK_LABEL_MIN;
  return <Svg width={chipSize * width / 100} height={chipSize * height / 100} viewBox={`0 0 ${width} ${height}`} accessible={false}>
    {piles.map((pile, col) => {
      const x0 = col * (100 + GAP);
      const topCy = bottom - T * pile.shown;
      return <G key={col}>
        {Array.from({ length: pile.shown }, (_, i) => <Band key={i} value={pile.value} x0={x0} cy={bottom - T * (i + 1)} turn={0} />)}
        <G transform={`translate(${x0} ${topCy - RY}) scale(1 ${RY / 50})`}><TopFace value={pile.value} label={showLabel} /></G>
      </G>;
    })}
  </Svg>;
});
