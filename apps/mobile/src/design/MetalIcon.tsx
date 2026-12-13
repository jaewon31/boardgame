import { matteFace, matteInk, type MatteRole } from './outsideGame';
// 6-4-2 (FT-UI-012) function icons: metal symbol (MetalGlyph) and button frame (MetalFrame) are separate layers;
// MetalIconButton / MetalLabelButton combine them with a Pressable. Static by design (no glow animation), one Svg per
// layer, gradient ids unique per instance. Handlers, accessibility labels and testIDs come from the caller.
import { useId, useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, G, LinearGradient, Path, Stop } from 'react-native-svg';
import { font } from './tokens';
import { ActionMatteFace, FaceSvg } from './GemSurface';
import { BUTTON_FACE } from './actionFinish';
import { warmUiClick, withUiClick } from '../services/uiSound';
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
    <G transform="translate(0 0.9)" opacity={0.35}>
      {g.fill && <Path d={g.fill} fill="#000000" fillRule="evenodd" />}
      {g.stroke && <Path d={g.stroke} fill="none" stroke="#000000" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />}
    </G>
    {g.stroke && <Path d={g.stroke} fill="none" stroke={look.glyphEdge} strokeWidth={sw + 0.9} strokeLinecap="round" strokeLinejoin="round" />}
    {g.fill && <Path d={g.fill} fill={`url(#${id})`} fillRule="evenodd" stroke={look.glyphEdge} strokeWidth={0.45} strokeLinejoin="round" />}
    {g.stroke && <Path d={g.stroke} fill="none" stroke={`url(#${id})`} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />}
  </Svg></View>;
}

const HALO = 4; // px the frame Svg extends past the button (room for the static active ring)

/** 6-5-1 (FT-UI-031): the shared flat face (square, thin champagne border, deep-green body; ruby for danger, grey
 * disabled, a brighter ring for active). Replaces the 6-4-2 double metal rim, radial body and drop shadow. */
export function MetalFrame({ width, height, radius, state = 'default', pressed = false }:
  { width: number; height: number; radius: number; state?: IconState; pressed?: boolean }) {
  const look = iconLook(state);
  return <View testID="metal-frame" {...({ dataSet: { state } } as object)} pointerEvents="none" accessible={false} style={{ position: 'absolute', left: -HALO, top: -HALO, width: width + HALO * 2, height: height + HALO * 2 }}>
    <FaceSvg width={width} height={height} pad={HALO} body={look.body} edge={look.edge} radius={radius} pressed={pressed} halo={look.halo} />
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
export function MetalIconButton({ actionMatte, matte: matteProp, legacyMetal = false, clickSound = true, icon, label, size = 48, shape = 'tile', active, danger, badge, badgeTestID, caption, disabled, style, onPress, onPressIn, onPressOut, accessibilityState, ...props }: MetalIconButtonProps & { matte?: MatteRole; actionMatte?: boolean; /** Preview only: the superseded 6-4-2 metal frame. */ legacyMetal?: boolean; /** 8-1: UI click on a valid press (default true). */ clickSound?: boolean }) {
  // 6-5-6 (R656-14): no `matte` → the approved D-plan face (ruby for danger), never the 6-5-1 metal frame.
  const matte = matteProp ?? (actionMatte || legacyMetal ? undefined : danger ? 'danger' : 'normal');
  const [down, setDown] = useState(false);
  // 6-5-1: 'round' is drawn square too (same radius as tiles); the prop stays so callers keep their sizes.
  const state = stateOf({ disabled, active, danger }), m = iconMetrics(size), radius = m.radius;
  void shape;
  const pressed = down && !disabled;
  return <Pressable android_disableSound accessibilityRole="button" accessibilityLabel={label} {...props} disabled={disabled} onPress={withUiClick(onPress, clickSound)}
    accessibilityState={{ ...accessibilityState, disabled: !!disabled, selected: !!active }}
    {...(Platform.OS === 'web' ? { 'aria-disabled': !!disabled, 'aria-pressed': active === undefined ? undefined : !!active } : {})}
    onPressIn={e => { setDown(true); if (clickSound) warmUiClick(); onPressIn?.(e); }} onPressOut={e => { setDown(false); onPressOut?.(e); }}
    style={[styles.column, { minWidth: Math.max(44, size) }, caption ? null : { minHeight: 44, justifyContent: 'center' }, style]}>
    {/* react-native-web ignores hitSlop, so the touch box itself is ≥ 44 px and a smaller tile sits centred in it. */}
    <View testID="metal-icon" style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {actionMatte ? <ActionMatteFace tone="neutral" radius={radius} disabled={disabled} selected={active} pressed={pressed} /> : matte ? <View testID="matte-face" pointerEvents="none" style={[StyleSheet.absoluteFill, matteFace(matte, disabled, active, pressed)]} /> : <MetalFrame width={size} height={size} radius={radius} state={state} pressed={pressed} />}
      <MetalGlyph name={icon} size={m.glyph} state={state} />
      {badge !== undefined && <Badge badge={badge} testID={badgeTestID} />}
    </View>
    {!!caption && <Text testID="icon-caption" numberOfLines={1} style={[styles.caption, state === 'disabled' && { color: ICON_INK.labelDisabled }]}>{caption}</Text>}
  </Pressable>;
}

export interface MetalLabelButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  /** Optional since 6-5-1 (text-only general buttons share the same face). */
  icon?: FunctionIconName; title: string; active?: boolean; danger?: boolean; height?: number; badge?: number | boolean;
  /** Smaller label and padding for the 48 px in-game header (text size never below 13 px). */
  compact?: boolean; style?: StyleProp<ViewStyle>; children?: ReactNode;
}
/** Pill with symbol + flat ivory label (no metal gradient on the text). Same frame and states as the tiles.
 * Pressed = the frame darkens only (6-4-5: no position or size change, tiles included).
 * The pressable box is at least 44 px tall even when the drawn pill is shorter. */
export function MetalLabelButton({ matte: matteProp, legacyMetal = false, clickSound = true, icon, title, active, danger, height = 44, badge, compact, disabled, style, onPress, onPressIn, onPressOut, accessibilityState, ...props }: MetalLabelButtonProps & { matte?: MatteRole; /** Preview only: the superseded 6-4-2 metal frame. */ legacyMetal?: boolean; /** 8-1: UI click on a valid press (default true). */ clickSound?: boolean }) {
  const matte = matteProp ?? (legacyMetal ? undefined : danger ? 'danger' : 'normal');
  const [down, setDown] = useState(false);
  const [width, setWidth] = useState(0);
  const state = stateOf({ disabled, active, danger }), pressed = down && !disabled;
  return <Pressable android_disableSound accessibilityRole="button" accessibilityLabel={title} {...props} disabled={disabled} onPress={withUiClick(onPress, clickSound)}
    accessibilityState={{ ...accessibilityState, disabled: !!disabled, selected: !!active }}
    {...(Platform.OS === 'web' ? { 'aria-disabled': !!disabled } : {})}
    onPressIn={e => { setDown(true); if (clickSound) warmUiClick(); onPressIn?.(e); }} onPressOut={e => { setDown(false); onPressOut?.(e); }}
    style={[styles.pillTouch, style]}>
    <View testID="metal-pill" onLayout={e => { const w = Math.round(e.nativeEvent.layout.width); setWidth(old => old === w ? old : w); }}
      style={[styles.pill, { height, paddingHorizontal: compact ? 10 : Math.round(height * 0.4), gap: compact ? 5 : 8 }]}>
       {matte && <View pointerEvents="none" testID="matte-face" style={[StyleSheet.absoluteFill,
        matteFace(matte, disabled, active, pressed)]} />}
      {!matte && width > 0 && <MetalFrame width={width} height={height} radius={BUTTON_FACE.radius} state={state} pressed={pressed} />}
      {icon && <MetalGlyph name={icon} size={Math.round(height * (compact ? 0.48 : 0.5))} state={state} />}
      <Text testID="icon-label" numberOfLines={1} style={[styles.label, compact && styles.labelCompact, state === 'disabled' && { color: ICON_INK.labelDisabled }, matte && matteInk(matte, disabled)]}>{title}</Text>
      {badge !== undefined && <Badge badge={badge} />}
    </View>
  </Pressable>;
}

const styles = StyleSheet.create({
  column: { alignItems: 'center', gap: 6 },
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
