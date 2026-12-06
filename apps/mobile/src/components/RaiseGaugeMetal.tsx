// 6-4-3 (FT-UI-017) gold metal skin for RaiseGauge — preview stage. Drawing only: the gesture, value mapping and
// accessibility stay in RaiseGauge, so the gauge behaves exactly like today's.
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import { GAUGE_DOCK, GAUGE_METAL } from '../design/actionFinish';
import { font } from '../design/tokens';
import { RaiseGauge, type GaugeLook } from './RaiseGauge';

const W = 44;
/** Gold groove + fill + ticks + thumb at the measured track height. */
function MetalTrack({ height, ratio, pad }: { height: number; ratio: number; pad: number }) {
  const g = GAUGE_METAL, cx = W / 2, top = pad, bottom = height - pad, y = bottom - ratio * (bottom - top);
  const groove = { x: cx - g.groove / 2, y: 2, width: g.groove, height: height - 4, rx: g.groove / 2 };
  const ticks = Array.from({ length: 9 }, (_, i) => top + (i / 8) * (bottom - top));
  return <Svg pointerEvents="none" width={W} height={height} accessible={false} aria-hidden style={StyleSheet.absoluteFill}>
    {ticks.map((t, i) => <Rect key={i} x={cx + g.groove / 2 + 4} y={t - 0.5} width={i % 4 === 0 ? 7 : 4} height={1} fill={g.tick} />)}
    <Rect {...groove} x={groove.x - 1.5} width={groove.width + 3} rx={groove.rx + 1.5} fill={g.rim} />
    <Rect {...groove} fill={g.grooveFill} />
    <Rect testID="raise-gauge-fill" x={groove.x + 2} y={y} width={groove.width - 4} height={Math.max(0, height - 4 - y)} rx={(groove.width - 4) / 2} fill={g.fill} />
    <Rect testID="raise-gauge-thumb" x={cx - g.thumbW / 2} y={y - g.thumbH / 2} width={g.thumbW} height={g.thumbH} rx={g.thumbH / 2} fill={g.thumb} stroke={g.thumbEdge} strokeWidth={0.8} />
  </Svg>;
}

const styles = StyleSheet.create({
  wrap: { width: 64, alignItems: 'center', gap: 4, alignSelf: 'stretch' },
  track: { flex: 1, minHeight: 48, width: W },
  pill: { minWidth: 56, maxWidth: 64, height: 20, borderRadius: 10, paddingHorizontal: 4, backgroundColor: GAUGE_METAL.pill.fill, borderWidth: 1, borderColor: GAUGE_METAL.pill.border, alignItems: 'center', justifyContent: 'center' },
  dock: { width: GAUGE_DOCK.col, alignItems: 'center' },
  capsule: { position: 'absolute', left: 6, right: 6, top: 8, bottom: 8, borderRadius: 26, backgroundColor: 'rgba(4,9,7,0.72)', borderWidth: 1, borderColor: 'rgba(201,167,90,0.38)' },
  pillText: { ...font('semibold'), color: GAUGE_METAL.pill.text, fontSize: 10, lineHeight: 13, fontVariant: ['tabular-nums'] },
});
/**
 * 6-4-3 revision: the gauge standing on its own beside the raise sheet. Same RaiseGauge (gesture, values, min/max
 * pills, accessibility) at a fixed track length chosen by gaugeDock(); a dark capsule keeps it readable on the felt.
 */
export function RaiseGaugeDock({ length, min, max, value, disabled, label, onChange, style }: { length: number; min: number; max: number; value: number; disabled?: boolean;
  label: (v: number) => string; onChange: (v: number) => void; style?: StyleProp<ViewStyle> }) {
  return <View testID="raise-gauge-dock" style={[styles.dock, { height: length + GAUGE_DOCK.pills }, style]}>
    <View pointerEvents="none" style={styles.capsule} />
    <RaiseGauge look={DOCK_LOOK} min={min} max={max} value={value} disabled={disabled} label={label} onChange={onChange} />
  </View>;
}

export const METAL_GAUGE: GaugeLook = {
  wrap: styles.wrap, track: styles.track,
  edge: (text, which) => <View testID={`raise-gauge-${which}`} style={styles.pill}><Text numberOfLines={1} style={styles.pillText}>{text}</Text></View>,
  body: (height, ratio, pad) => <MetalTrack height={height} ratio={ratio} pad={pad} />,
};

/** Same skin, filling the dock's fixed height (the track length). */
const DOCK_LOOK: GaugeLook = { ...METAL_GAUGE, wrap: [styles.wrap, { flex: 1 }] };
