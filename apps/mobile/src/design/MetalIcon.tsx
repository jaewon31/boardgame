// 6-4-2 (FT-UI-012) function icons: metal symbol (MetalGlyph) and button frame (MetalFrame) are separate layers;
// MetalIconButton / MetalLabelButton combine them with a Pressable. Static by design (no glow animation), one Svg per
// layer, gradient ids unique per instance. Handlers, accessibility labels and testIDs come from the caller.
import { useId, useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { font } from './tokens';
import { GLYPHS, ICON_BADGE, ICON_INK, iconLook, iconMetrics, type FunctionIconName, type Glyph, type IconState } from './functionIcons';

const uid = (raw: string) => raw.replace(/[^a-zA-Z0-9_-]/g, '');
const spread = (stops: readonly string[]) => stops.map((c, i) => <Stop key={i} offset={`${(i / (stops.length - 1)) * 100}%`} stopColor={c} />);

/** The gold (or silver / coral) symbol alone. Engraved look: dark offset shadow + gradient face + thin dark edge. */
export function MetalGlyph({ name, size = 24, state = 'default' }: { name: FunctionIconName; size?: number; state?: IconState }) {
  const id = `tm-glyph-${uid(useId())}`, look = iconLook(state), g: Glyph = GLYPHS[name];
  const sw = g.strokeWidth ?? 2;
  // Wrapped in a View so the symbol paints above the absolutely positioned MetalFrame on web and native.
  return <View pointerEvents="none" style={{ width: size, height: size }}><Svg testID={`icon-glyph-${name}`} width={size} height={size} viewBox="0 0 24 24" accessible={false} aria-hidden>
    <Defs><LinearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1="2" x2="0" y2="22">{spread(look.glyph)}</LinearGradient></Defs>
    <G transform="translate(0 0.9)" opacity={0.6}>
      {g.fill && <Path d={g.fill} fill="#000000" fillRule="evenodd" />}
      {g.stroke && <Path d={g.stroke} fill="none" stroke="#000000" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />}
    </G>
    {g.stroke && <Path d={g.stroke} fill="none" stroke={look.glyphEdge} strokeWidth={sw + 0.9} strokeLinecap="round" strokeLinejoin="round" />}
    {g.fill && <Path d={g.fill} fill={`url(#${id})`} fillRule="evenodd" stroke={look.glyphEdge} strokeWidth={0.45} strokeLinejoin="round" />}
    {g.stroke && <Path d={g.stroke} fill="none" stroke={`url(#${id})`} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />}
  </Svg></View>;
}

const HALO = 4; // px the frame Svg extends past the button for the active halo and the drop shadow

/** Button frame: drop shadow, diagonal gold rim, dark gap, thin inner gold line, deep-green body, upper sheen. */
export function MetalFrame({ width, height, radius, state = 'default', pressed = false }:
  { width: number; height: number; radius: number; state?: IconState; pressed?: boolean }) {
  const id = `tm-frame-${uid(useId())}`, look = iconLook(state), s = Math.min(width, height);
  const rim = Math.max(1.6, s * 0.045), gap = Math.max(0.8, s * 0.018), inner = Math.max(0.8, s * 0.016);
  const box = (inset: number) => ({ x: HALO + inset, y: HALO + inset, width: Math.max(0, width - inset * 2), height: Math.max(0, height - inset * 2), rx: Math.max(0, radius - inset) });
  const body = box(rim + gap + inner);
  return <View testID="metal-frame" pointerEvents="none" accessible={false} style={{ position: 'absolute', left: -HALO, top: -HALO, width: width + HALO * 2, height: height + HALO * 2 }}>
    <Svg width={width + HALO * 2} height={height + HALO * 2} accessible={false} aria-hidden>
      <Defs>
        <LinearGradient id={`${id}-rim`} x1="0%" y1="0%" x2="100%" y2="100%">{spread(look.rim)}</LinearGradient>
        <LinearGradient id={`${id}-in`} x1="0%" y1="0%" x2="0%" y2="100%">{spread(look.inner)}</LinearGradient>
        <RadialGradient id={`${id}-body`} cx="50%" cy="22%" rx="80%" ry="90%" fx="50%" fy="18%">{spread(look.body)}</RadialGradient>
        <LinearGradient id={`${id}-sheen`} x1="0%" y1="0%" x2="0%" y2="100%"><Stop offset="0%" stopColor="#FFFFFF" stopOpacity={pressed ? look.sheen * 0.4 : look.sheen} /><Stop offset="100%" stopColor="#FFFFFF" stopOpacity={0} /></LinearGradient>
        <LinearGradient id={`${id}-ref`} x1="0%" y1="0%" x2="100%" y2="0%"><Stop offset="0%" stopColor={look.inner[0]} stopOpacity={0} /><Stop offset="50%" stopColor={look.inner[0]} stopOpacity={0.35} /><Stop offset="100%" stopColor={look.inner[0]} stopOpacity={0} /></LinearGradient>
      </Defs>
      {look.halo && <>
        <Rect testID="metal-halo" x={1} y={1} width={width + HALO * 2 - 2} height={height + HALO * 2 - 2} rx={radius + HALO - 1} fill="none" stroke={look.halo} strokeOpacity={0.22} strokeWidth={2} />
        <Rect x={HALO - 1.2} y={HALO - 1.2} width={width + 2.4} height={height + 2.4} rx={radius + 1.2} fill="none" stroke={look.halo} strokeOpacity={0.5} strokeWidth={1.4} />
      </>}
      <Rect {...box(0)} y={HALO + 1.6} fill="#000000" opacity={0.5} />
      <Rect {...box(0)} fill={`url(#${id}-rim)`} />
      <Rect {...box(rim)} fill={look.gap} />
      <Rect {...box(rim + gap)} fill={`url(#${id}-in)`} />
      <Rect {...body} fill={`url(#${id}-body)`} />
      <Rect x={body.x + 1} y={body.y + 0.5} width={Math.max(0, body.width - 2)} height={body.height * 0.48} rx={Math.max(0, body.rx - 1)} fill={`url(#${id}-sheen)`} />
      <Rect x={body.x + body.width * 0.2} y={body.y + body.height - Math.max(2, body.height * 0.08)} width={body.width * 0.6} height={1} fill={`url(#${id}-ref)`} />
      {pressed && <Rect {...body} fill="#000000" opacity={0.24} />}
    </Svg>
  </View>;
}

function Badge({ badge, testID = 'icon-badge' }: { badge: number | boolean; testID?: string }) {
  const count = typeof badge === 'number' ? badge : 0;
  if (!badge || (typeof badge === 'number' && count <= 0)) return null;
  const text = count > 9 ? '9+' : count > 0 ? String(count) : '';
  return <View testID={testID} pointerEvents="none" style={[styles.badge, text ? styles.badgeCount : styles.badgeDot]}>
    <View style={styles.badgeShine} />
    {!!text && <Text style={styles.badgeText}>{text}</Text>}
  </View>;
}

const stateOf = (o: { disabled?: boolean | null; active?: boolean; danger?: boolean }): IconState =>
  o.disabled ? 'disabled' : o.active ? 'active' : o.danger ? 'danger' : 'default';

export interface MetalIconButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  icon: FunctionIconName; label: string; size?: number; shape?: 'tile' | 'round';
  active?: boolean; danger?: boolean; badge?: number | boolean; caption?: string; style?: StyleProp<ViewStyle>;
  /** testID of the badge, so existing hooks (side-menu-badge, chat-unread) keep working. */
  badgeTestID?: string;
}
/** Icon tile (or round chip). `label` is the accessibility name; `caption` only where the screen already shows a word. */
export function MetalIconButton({ icon, label, size = 48, shape = 'tile', active, danger, badge, badgeTestID, caption, disabled, style, onPressIn, onPressOut, accessibilityState, ...props }: MetalIconButtonProps) {
  const [down, setDown] = useState(false);
  const state = stateOf({ disabled, active, danger }), m = iconMetrics(size), radius = shape === 'round' ? size / 2 : m.radius;
  const pressed = down && !disabled;
  return <Pressable android_disableSound accessibilityRole="button" accessibilityLabel={label} {...props} disabled={disabled}
    accessibilityState={{ ...accessibilityState, disabled: !!disabled, selected: !!active }}
    {...(Platform.OS === 'web' ? { 'aria-disabled': !!disabled, 'aria-pressed': active === undefined ? undefined : !!active } : {})}
    onPressIn={e => { setDown(true); onPressIn?.(e); }} onPressOut={e => { setDown(false); onPressOut?.(e); }}
    style={[styles.column, { minWidth: Math.max(44, size) }, caption ? null : { minHeight: 44, justifyContent: 'center' }, style]}>
    {/* react-native-web ignores hitSlop, so the touch box itself is ≥ 44 px and a smaller tile sits centred in it. */}
    <View testID="metal-icon" style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, pressed && styles.down]}>
      <MetalFrame width={size} height={size} radius={radius} state={state} pressed={pressed} />
      <MetalGlyph name={icon} size={m.glyph} state={state} />
      {badge !== undefined && <Badge badge={badge} testID={badgeTestID} />}
    </View>
    {!!caption && <Text testID="icon-caption" numberOfLines={1} style={[styles.caption, state === 'disabled' && { color: ICON_INK.labelDisabled }]}>{caption}</Text>}
  </Pressable>;
}

export interface MetalLabelButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  icon: FunctionIconName; title: string; active?: boolean; danger?: boolean; height?: number; badge?: number | boolean;
  /** Smaller label and padding for the 48 px in-game header (text size never below 13 px). */
  compact?: boolean; style?: StyleProp<ViewStyle>; children?: ReactNode;
  /** Pressed = darker only (no 1 px drop). Used by the in-game left menu (6-4-4 wrap-up). */
  still?: boolean;
}
/** Pill with symbol + flat ivory label (no metal gradient on the text). Same frame and states as the tiles.
 * The pressable box is at least 44 px tall even when the drawn pill is shorter. */
export function MetalLabelButton({ icon, title, active, danger, height = 44, badge, compact, still, disabled, style, onPressIn, onPressOut, accessibilityState, ...props }: MetalLabelButtonProps) {
  const [down, setDown] = useState(false);
  const [width, setWidth] = useState(0);
  const state = stateOf({ disabled, active, danger }), pressed = down && !disabled;
  return <Pressable android_disableSound accessibilityRole="button" accessibilityLabel={title} {...props} disabled={disabled}
    accessibilityState={{ ...accessibilityState, disabled: !!disabled, selected: !!active }}
    {...(Platform.OS === 'web' ? { 'aria-disabled': !!disabled } : {})}
    onPressIn={e => { setDown(true); onPressIn?.(e); }} onPressOut={e => { setDown(false); onPressOut?.(e); }}
    style={[styles.pillTouch, style]}>
    <View testID="metal-pill" onLayout={e => { const w = Math.round(e.nativeEvent.layout.width); setWidth(old => old === w ? old : w); }}
      style={[styles.pill, { height, paddingHorizontal: compact ? 10 : Math.round(height * 0.4), gap: compact ? 5 : 8 }, pressed && !still && styles.down]}>
      {width > 0 && <MetalFrame width={width} height={height} radius={height / 2} state={state} pressed={pressed} />}
      <MetalGlyph name={icon} size={Math.round(height * (compact ? 0.48 : 0.5))} state={state} />
      <Text testID="icon-label" numberOfLines={1} style={[styles.label, compact && styles.labelCompact, state === 'disabled' && { color: ICON_INK.labelDisabled }]}>{title}</Text>
      {badge !== undefined && <Badge badge={badge} />}
    </View>
  </Pressable>;
}

const styles = StyleSheet.create({
  column: { alignItems: 'center', gap: 6 },
  down: { transform: [{ translateY: 1 }] },
  caption: { ...font('medium'), fontSize: 12, lineHeight: 16, color: ICON_INK.label, textAlign: 'center', maxWidth: 88 },
  pillTouch: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', maxWidth: '100%' },
  pill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  label: { ...font('semibold'), fontSize: 14, lineHeight: 18, color: ICON_INK.label, flexShrink: 1 },
  labelCompact: { fontSize: 13, lineHeight: 16 },
  badge: { position: 'absolute', top: -4, right: -4, backgroundColor: ICON_BADGE.fill, borderColor: ICON_BADGE.ring, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  badgeDot: { width: 14, height: 14, borderRadius: 7 },
  badgeCount: { minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4 },
  badgeShine: { position: 'absolute', top: 1.5, left: 3, width: 6, height: 3.5, borderRadius: 2, backgroundColor: ICON_BADGE.light, opacity: 0.7 },
  badgeText: { ...font('bold'), color: ICON_BADGE.text, fontSize: 10, lineHeight: 12 },
});
