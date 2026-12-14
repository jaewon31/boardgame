import { memo, useLayoutEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';
import { ChipStack } from './PokerChip';
import { ALL_IN_KEYS, batchEnd, type AllInSplash, type Flight, type MotionState } from '../services/tableMotion';

// 8-2 motion layer over the table (display only, pointerEvents none, never in the accessibility tree). Chips fly
// between the seat panels, the bet pills and the pot; the ALL IN splash sits over the felt. Positions come from the
// same table geometry and bet placement as the drawn table, so nothing on the table moves or changes size.
// Transform and opacity only (native driver). Each motion starts from its own start time, so a re-render or a remount
// continues it instead of starting over, and a motion that already ended is not drawn again.

export interface MotionPt { x: number; y: number }
export interface MotionGeometry {
  /** Seat panel centres by player id (the viewer: its own panel). */
  seats: Record<string, MotionPt>;
  /** Centre of the POT pill. */
  pot: MotionPt;
  /** Centre of the ALL IN splash, and its text size. */
  splash: MotionPt; splashSize: number;
  /** Bet pill centres for these street bets (the table's own bet placement). */
  spots: (bets: Record<string, number>) => Record<string, MotionPt>;
}
/** Chip picture of a flight: one column of at most three 14 px chips, whatever the amount. */
export const FLIGHT_CHIP = { size: 14, perColumn: 3 } as const;
/**
 * ALL IN purple (the ALL-IN action button's amethyst family, actionFinish GEM_LOOKS.allIn). 8-2 R1 (AN82-03): light
 * lavender letters with a soft amethyst halo, no outline.
 */
export const ALL_IN_INK = { text: '#EEE2FA', glow: 'rgba(160,96,204,0.7)', plate: 'rgba(16,8,24,0.55)', rim: '#B57AD8', halo: '160,96,204' } as const;

/** Ease-out (cubic) sampled for the position; the motion value itself runs linearly with time. */
const EASE_IN = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
const EASE_OUT = EASE_IN.map(t => 1 - (1 - t) ** 3);
/** The chip stays fully visible until it arrives and fades over the last 15 % of its time. */
const FADE_FROM = 0.85;
const ChipFlight = memo(function ChipFlight({ flight: f, startedAt, from, to }: { flight: Flight; startedAt: number; from: MotionPt; to: MotionPt }) {
  // -1 … 0: waiting for its turn (hidden, or shown at the start point when `early`); 0 … 1: time of the move (linear).
  const p = useRef(new Animated.Value(-1)).current;
  useLayoutEffect(() => {
    const elapsed = performance.now() - startedAt - f.delay;
    if (elapsed >= f.duration) { p.setValue(1); return; }
    const move = (fromValue: number) => Animated.timing(p, { toValue: 1, duration: f.duration * (1 - fromValue), easing: Easing.linear, useNativeDriver: true });
    let run: Animated.CompositeAnimation;
    if (elapsed >= 0) { const at = elapsed / f.duration; p.setValue(at); run = move(at); }
    else { p.setValue(f.early ? 0 : -1); run = Animated.sequence([Animated.delay(-elapsed), Animated.timing(p, { toValue: 0, duration: 0, useNativeDriver: true }), move(0)]); }
    run.start();
    return () => run.stop();
  }, [p, f, startedAt]);
  const half = FLIGHT_CHIP.size / 2;
  const path = (d: number) => p.interpolate({ inputRange: [-1, ...EASE_IN], outputRange: [0, ...EASE_OUT.map(e => e * d)], extrapolate: 'clamp' });
  return <Animated.View testID="chip-flight" {...({ dataSet: { motion: f.kind, ms: f.duration, start: Math.round(startedAt + f.delay), player: f.playerId } } as object)} pointerEvents="none"
    style={[styles.flight, { left: from.x - half, top: from.y - half,
      opacity: p.interpolate({ inputRange: [-1, -0.001, 0, FADE_FROM, 1], outputRange: [0, 0, 1, 1, 0], extrapolate: 'clamp' }),
      transform: [{ translateX: path(to.x - from.x) }, { translateY: path(to.y - from.y) }] }]}>
    <ChipStack amount={f.amount} chipSize={FLIGHT_CHIP.size} maxColumns={1} maxPerColumn={FLIGHT_CHIP.perColumn} label={false} />
  </Animated.View>;
});

/**
 * ALL IN over the felt (8-2 R1, AN82-03 · 1,000 ms): fade in 150 ms with a small settle, hold 650 ms, fade out 200 ms.
 * Upright TM Inter Bold (bundled), capitals with wide tracking; no slant, outline or flashing.
 */
// ALL IN wordmark (8-2 R1 final): drawn letters, not a UI font. Heavy upright block capitals (stems 30 % of the cap
// height, about twice Inter Bold) with clipped corners and wide tracking, so it reads as a game call and never as
// interface text. Lavender fill; the purple halo is two soft strokes under the letters (no SVG filter, same on native).
// Units: cap height 100; letters A 0–86 · L 100–166 · L 180–246 · (word gap) · I 298–328 · N 342–426.
export const ALL_IN_MARK = {
  width: 426, height: 100,
  d: [
    'M0 100L24 0H62L86 100H58L54 82H32L28 100ZM36 62H50L45 26H41Z',
    'M108 0H130V72H166V92L158 100H100V8Z',
    'M188 0H210V72H246V92L238 100H180V8Z',
    'M306 0H328V92L320 100H298V8Z',
    'M350 0H372L396 40V0H426V92L418 100H396L372 60V100H342V8Z',
  ].join(''),
} as const;

const AllInMark = memo(function AllInMark({ width }: { width: number }) {
  const pad = 12, w = ALL_IN_MARK.width + pad * 2, h = ALL_IN_MARK.height + pad * 2;
  // Wrapped in a View: on web a bare <svg> is not positioned and would paint under the absolute capsule.
  return <View pointerEvents="none"><Svg testID="allin-mark" width={width * w / ALL_IN_MARK.width} height={width * h / ALL_IN_MARK.width} viewBox={`${-pad} ${-pad} ${w} ${h}`} pointerEvents="none">
    <G fillRule="evenodd">
      <Path d={ALL_IN_MARK.d} fill="none" stroke={ALL_IN_INK.glow} strokeOpacity={0.22} strokeWidth={18} strokeLinejoin="round" />
      <Path d={ALL_IN_MARK.d} fill="none" stroke={ALL_IN_INK.glow} strokeOpacity={0.4} strokeWidth={8} strokeLinejoin="round" />
      <Path d={ALL_IN_MARK.d} fill={ALL_IN_INK.text} />
    </G>
  </Svg></View>;
});

const Splash = memo(function Splash({ splash, at, size }: { splash: AllInSplash; at: MotionPt; size: number }) {
  const p = useRef(new Animated.Value(0)).current;
  useLayoutEffect(() => {
    const elapsed = Math.max(0, performance.now() - splash.startedAt);
    if (elapsed >= splash.durationMs) { p.setValue(1); return; }
    p.setValue(elapsed / splash.durationMs);
    const run = Animated.timing(p, { toValue: 1, duration: splash.durationMs - elapsed, easing: Easing.linear, useNativeDriver: true });
    run.start();
    return () => run.stop();
  }, [p, splash]);
  const w = size * 6.4, h = size * 1.5;
  return <Animated.View testID="allin-splash" {...({ dataSet: { ms: splash.durationMs, start: Math.round(splash.startedAt) } } as object)} pointerEvents="none"
    style={[styles.splash, { left: at.x - w / 2, top: at.y - h / 2, width: w, height: h,
      // 8-2 R2 (UX-R2): a splash that replaces one still on screen starts at its opacity and full size (no blink, no re-pop).
      opacity: p.interpolate({ inputRange: [0, ALL_IN_KEYS.in, ALL_IN_KEYS.out, 1], outputRange: [splash.from ?? 0, 1, 1, 0] }),
      transform: [{ scale: p.interpolate({ inputRange: [0, ALL_IN_KEYS.in, 1], outputRange: [splash.from ? 1 : 0.94, 1, 1] }) }] }]}>
    {/* A quiet dark capsule keeps the letters clear of the felt logo underneath (no outline, no shine). */}
    <View testID="allin-plate" style={[styles.splashPlate, { width: size * 4.75, height: h * 0.86, borderRadius: h }]} />
    <AllInMark width={size * 3.8} />
  </Animated.View>;
});

export function TableMotionLayer({ motion, geometry }: { motion: MotionState; geometry: MotionGeometry }) {
  // Bet spots per batch, computed once (the table re-renders every second for its clock).
  const spots = useRef(new Map<string, Record<string, MotionPt>>()).current;
  const now = performance.now();
  const live = motion.batches.filter(b => now - b.startedAt < batchEnd(b));
  for (const id of [...spots.keys()]) if (!live.some(b => b.id === id)) spots.delete(id);
  const flights = live.flatMap(b => {
    let at = spots.get(b.id);
    if (!at) { at = geometry.spots(b.bets); spots.set(b.id, at); }
    const point = (kind: Flight['from'], pid: string) => kind === 'pot' ? geometry.pot : kind === 'seat' ? geometry.seats[pid] : at![pid];
    return b.flights.filter(f => now - b.startedAt < f.delay + f.duration).map(f => {
      const from = point(f.from, f.playerId), to = point(f.to, f.playerId);
      // A seat or bet spot that is not on this table (left the view): no motion rather than a guessed position.
      return from && to ? <ChipFlight key={f.id} flight={f} startedAt={b.startedAt} from={from} to={to} /> : null;
    });
  });
  const splash = motion.splash && now - motion.splash.startedAt < motion.splash.durationMs ? motion.splash : null;
  if (!flights.some(Boolean) && !splash) return null;
  return <View testID="table-motion" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" {...({ 'aria-hidden': true } as object)} style={styles.layer}>
    {flights}
    {splash && <Splash key={splash.id} splash={splash} at={geometry.splash} size={geometry.splashSize} />}
  </View>;
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, zIndex: 4 },
  flight: { position: 'absolute', width: FLIGHT_CHIP.size, alignItems: 'center' },
  splash: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  splashPlate: { position: 'absolute', backgroundColor: ALL_IN_INK.plate },
});
