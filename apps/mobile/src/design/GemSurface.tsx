// 6-4-4 (FT-UI-023) gem action button and 6-4-3 (FT-UI-017) raise sheet frame — preview stage, not wired into the game.
// GemSurface takes the same props as ActionSurface (tone, selected, disabled, style, children) so applying it later is
// a component swap. Pressed darkens only: the button never moves, shrinks or loses thickness. Static (no animation).
import { useId, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { GEM_BODY_STOPS, GEM_BODY_STOPS_V2, GEM_FINISH, GEM_LOOKS, GEM_PRESSED, GEM_RESERVED, RAISE_SHEET, gemRim, type GemTone } from './actionFinish';
import { opacity, radius as radii } from './tokens';

const uid = (raw: string) => raw.replace(/[^a-zA-Z0-9_-]/g, '');
const spread = (stops: readonly string[]) => stops.map((c, i) => <Stop key={i} offset={`${(i / (stops.length - 1)) * 100}%`} stopColor={c} />);
function useSize() {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const onLayout = (e: LayoutChangeEvent) => { const w = Math.round(e.nativeEvent.layout.width), h = Math.round(e.nativeEvent.layout.height);
    setSize(old => old.w === w && old.h === h ? old : { w, h }); };
  return [size, onLayout] as const;
}

/**
 * Static gem face. `v2` (default, 6-4-4 revision): the body is shaded as one convex surface across the whole width —
 * vertical light→dark curvature, a crown highlight that follows the rounded outline edge to edge, ends that turn away
 * over a fixed pixel width (so wide PC buttons are not lit only in the middle), a soft rim light at each end and a
 * bevel line around every corner. `v1` = the first preview (radial body, centred sheen), kept for comparison.
 */
export function GemFace({ tone, width, height, radius = radii.button, pressed = false, reserved = false, finish = 'v2' }:
  { tone: GemTone; width: number; height: number; radius?: number; pressed?: boolean; reserved?: boolean; finish?: 'v1' | 'v2' }) {
  if (finish === 'v2') return <GemFaceV2 tone={tone} width={width} height={height} radius={radius} pressed={pressed} reserved={reserved} />;
  const id = `tm-gem-${uid(useId())}`, look = GEM_LOOKS[tone], t = gemRim(width, height);
  const box = (inset: number) => ({ x: inset, y: inset, width: Math.max(0, width - inset * 2), height: Math.max(0, height - inset * 2), rx: Math.max(0, radius - inset) });
  const body = box(t.rim + t.gap + t.inner);
  return <View testID="gem-face" {...({ dataSet: { finish: 'v1' } } as object)} pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill}>
    <Svg width={width} height={height} accessible={false} aria-hidden>
      <Defs>
        <LinearGradient id={`${id}-rim`} x1="0%" y1="0%" x2="100%" y2="100%">{spread(look.rim)}</LinearGradient>
        <LinearGradient id={`${id}-in`} x1="0%" y1="0%" x2="0%" y2="100%">{spread(look.inner)}</LinearGradient>
        {/* Centre slightly above the middle so the top reads as the raised crown of the gem. */}
        <RadialGradient id={`${id}-body`} cx="50%" cy="44%" rx="62%" ry="78%" fx="50%" fy="36%">{look.body.map((s, i) => <Stop key={i} offset={GEM_BODY_STOPS[i] ?? 1} stopColor={s} />)}</RadialGradient>
        <LinearGradient id={`${id}-sheen`} x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop offset="0%" stopColor="#FFFFFF" stopOpacity={look.sheen * (pressed ? GEM_PRESSED.sheenScale : 1)} /><Stop offset="100%" stopColor="#FFFFFF" stopOpacity={0} /></LinearGradient>
        <LinearGradient id={`${id}-ref`} x1="0%" y1="0%" x2="100%" y2="0%"><Stop offset="0%" stopColor={look.reflect} stopOpacity={0} /><Stop offset="50%" stopColor={look.reflect} stopOpacity={pressed ? 0.2 : 0.55} /><Stop offset="100%" stopColor={look.reflect} stopOpacity={0} /></LinearGradient>
      </Defs>
      <Rect {...box(0)} fill={`url(#${id}-rim)`} />
      <Rect {...box(t.rim)} fill={look.gap} />
      <Rect {...box(t.rim + t.gap)} fill={`url(#${id}-in)`} />
      <Rect {...body} fill={`url(#${id}-body)`} />
      <Rect x={body.x + body.width * 0.06} y={body.y + 1} width={body.width * 0.88} height={body.height * 0.44} rx={Math.max(0, body.rx - 2)} fill={`url(#${id}-sheen)`} />
      <Rect x={body.x + body.width * 0.2} y={body.y + body.height - Math.max(3, body.height * 0.1)} width={body.width * 0.6} height={1.2} fill={`url(#${id}-ref)`} />
      {pressed && <Rect testID="gem-shade" {...body} fill="#000000" opacity={GEM_PRESSED.shade} />}
      {reserved && <Rect testID="gem-reserved" x={1} y={1} width={width - 2} height={height - 2} rx={Math.max(0, radius - 1)} fill="none" stroke={GEM_RESERVED} strokeWidth={2} />}
    </Svg>
  </View>;
}

function GemFaceV2({ tone, width, height, radius, pressed, reserved }: { tone: GemTone; width: number; height: number; radius: number; pressed: boolean; reserved: boolean }) {
  const id = `tm-gem-${uid(useId())}`, look = GEM_LOOKS[tone], f = GEM_FINISH, t = gemRim(width, height);
  const box = (inset: number) => ({ x: inset, y: inset, width: Math.max(0, width - inset * 2), height: Math.max(0, height - inset * 2), rx: Math.max(0, radius - inset) });
  const body = box(t.rim + t.gap + t.inner);
  const k = pressed ? GEM_PRESSED.sheenScale : 1;
  // End falloff in pixels (not %): the same curved ends on a 100 px phone button and a 290 px PC button.
  const end = Math.min(f.endWidth, body.width * 0.18), L = body.x, R = body.x + body.width;
  const edgeFade = (gid: string, color: string, a: number) => <LinearGradient id={gid} gradientUnits="userSpaceOnUse" x1={L} y1={0} x2={R} y2={0}>
    <Stop offset={0} stopColor={color} stopOpacity={a} /><Stop offset={end / body.width} stopColor={color} stopOpacity={0} />
    <Stop offset={1 - end / body.width} stopColor={color} stopOpacity={0} /><Stop offset={1} stopColor={color} stopOpacity={a} /></LinearGradient>;
  return <View testID="gem-face" {...({ dataSet: { finish: 'v2' } } as object)} pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill}>
    <Svg width={width} height={height} accessible={false} aria-hidden>
      <Defs>
        <LinearGradient id={`${id}-rim`} x1="0%" y1="0%" x2="100%" y2="100%">{spread(look.rim)}</LinearGradient>
        <LinearGradient id={`${id}-in`} x1="0%" y1="0%" x2="0%" y2="100%">{spread(look.inner)}</LinearGradient>
        {/* Convex body: light crown at the top, the tone's colour through the middle, deep at the bottom. */}
        <LinearGradient id={`${id}-body`} x1="0%" y1="0%" x2="0%" y2="100%">{look.body.map((s, i) => <Stop key={i} offset={GEM_BODY_STOPS_V2[i] ?? 1} stopColor={s} />)}</LinearGradient>
        <LinearGradient id={`${id}-crown`} x1="0%" y1="0%" x2="0%" y2="100%">
          {f.crown.map(([o, a], i) => <Stop key={i} offset={o} stopColor="#FFFFFF" stopOpacity={a * look.sheen * k} />)}</LinearGradient>
        {edgeFade(`${id}-ends`, '#000000', f.endShade)}
        <LinearGradient id={`${id}-bevel`} x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop offset={0} stopColor="#FFFFFF" stopOpacity={f.bevelLight * k} /><Stop offset={0.45} stopColor="#FFFFFF" stopOpacity={0} />
          <Stop offset={0.6} stopColor="#000000" stopOpacity={0} /><Stop offset={1} stopColor="#000000" stopOpacity={f.bevelDark} /></LinearGradient>
        <LinearGradient id={`${id}-ref`} gradientUnits="userSpaceOnUse" x1={L} y1={0} x2={R} y2={0}>
          <Stop offset={0} stopColor={look.reflect} stopOpacity={0} /><Stop offset={Math.min(0.45, (end * 1.2) / body.width)} stopColor={look.reflect} stopOpacity={pressed ? 0.15 : f.bounce} />
          <Stop offset={1 - Math.min(0.45, (end * 1.2) / body.width)} stopColor={look.reflect} stopOpacity={pressed ? 0.15 : f.bounce} /><Stop offset={1} stopColor={look.reflect} stopOpacity={0} /></LinearGradient>
      </Defs>
      <Rect {...box(0)} fill={`url(#${id}-rim)`} />
      <Rect {...box(t.rim)} fill={look.gap} />
      <Rect {...box(t.rim + t.gap)} fill={`url(#${id}-in)`} />
      <Rect testID="gem-body" {...body} fill={`url(#${id}-body)`} />
      {/* Crown highlight: the body outline itself, fading out before the label — no straight-sided patch. */}
      <Rect {...body} fill={`url(#${id}-crown)`} />
      {/* Ends turn away from the light, then catch a thin rim light just inside each end. */}
      <Rect {...body} fill={`url(#${id}-ends)`} />
      <GemGlints x={L} y={body.y} w={body.width} h={body.height} rx={body.rx} inset={f.glintIn} alpha={f.glint * k} />
      <Rect x={body.x + 0.6} y={body.y + 0.6} width={Math.max(0, body.width - 1.2)} height={Math.max(0, body.height - 1.2)} rx={Math.max(0, body.rx - 0.6)} fill="none" stroke={`url(#${id}-bevel)`} strokeWidth={1.2} />
      <Rect x={L + 2} y={body.y + body.height - 3.2} width={Math.max(0, body.width - 4)} height={1.2} rx={0.6} fill={`url(#${id}-ref)`} />
      {pressed && <Rect testID="gem-shade" {...body} fill="#000000" opacity={GEM_PRESSED.shade} />}
      {reserved && <Rect testID="gem-reserved" x={1} y={1} width={width - 2} height={height - 2} rx={Math.max(0, radius - 1)} fill="none" stroke={GEM_RESERVED} strokeWidth={2} />}
    </Svg>
  </View>;
}
/** Soft vertical rim lights just inside the left and right ends (rounded, fading downward). */
function GemGlints({ x, y, w, h, rx, inset, alpha }: { x: number; y: number; w: number; h: number; rx: number; inset: number; alpha: number }) {
  const id = `tm-glint-${uid(useId())}`, gw = Math.max(2, inset * 0.9), gh = h * 0.62, top = y + Math.max(2, rx * 0.35);
  return <>
    <Defs><LinearGradient id={id} x1="0%" y1="0%" x2="0%" y2="100%"><Stop offset={0} stopColor="#FFFFFF" stopOpacity={alpha} /><Stop offset={1} stopColor="#FFFFFF" stopOpacity={0} /></LinearGradient></Defs>
    <Rect testID="gem-glint" x={x + inset - gw / 2} y={top} width={gw} height={gh} rx={gw / 2} fill={`url(#${id})`} />
    <Rect testID="gem-glint" x={x + w - inset - gw / 2} y={top} width={gw} height={gh} rx={gw / 2} fill={`url(#${id})`} />
  </>;
}

export type GemSurfaceProps =Omit<PressableProps, 'style' | 'children'> & { tone: GemTone; selected?: boolean; style?: StyleProp<ViewStyle>; children: ReactNode;
  /** Draw dimmed (default: when disabled). A button locked while its own request is processed stays at full strength. */
  dim?: boolean };
/** Drop-in for ActionSurface with the gem finish. `selected` = reserved pre-action (static champagne ring). */
export function GemSurface({ tone, selected = false, disabled, dim = !!disabled, style, children, onPressIn, onPressOut, finish, ...props }: GemSurfaceProps & { finish?: 'v1' | 'v2' }) {
  const [pressed, setPressed] = useState(false);
  const [size, onLayout] = useSize();
  const down = pressed && !disabled;
  return <Pressable android_disableSound accessibilityRole="button" {...props} disabled={disabled} onLayout={onLayout}
    onPressIn={e => { setPressed(true); onPressIn?.(e); }} onPressOut={e => { setPressed(false); onPressOut?.(e); }}
    style={[styles.surface, { backgroundColor: GEM_LOOKS[tone].body[2] }, style, dim && styles.disabled]}>
    {size.w > 0 && <GemFace tone={tone} width={size.w} height={size.h} pressed={down} reserved={selected} finish={finish} />}
    {children}
  </Pressable>;
}

/** Raise sheet frame: deep green → black body inside a double champagne border with a soft upper sheen. */
export function SheetFrame({ width, height }: { width: number; height: number }) {
  const id = `tm-sheet-${uid(useId())}`, s = RAISE_SHEET, r = s.radius;
  const box = (inset: number) => ({ x: inset, y: inset, width: Math.max(0, width - inset * 2), height: Math.max(0, height - inset * 2), rx: Math.max(0, r - inset) });
  const body = box(2 + 1.5 + 1);
  return <View testID="sheet-frame" pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill}>
    <Svg width={width} height={height} accessible={false} aria-hidden>
      <Defs>
        <LinearGradient id={`${id}-rim`} x1="0%" y1="0%" x2="100%" y2="100%">{spread(s.rim)}</LinearGradient>
        <LinearGradient id={`${id}-in`} x1="0%" y1="0%" x2="0%" y2="100%">{spread(s.inner)}</LinearGradient>
        <LinearGradient id={`${id}-body`} x1="0%" y1="0%" x2="0%" y2="100%">{spread(s.body)}</LinearGradient>
        <LinearGradient id={`${id}-sheen`} x1="0%" y1="0%" x2="0%" y2="100%"><Stop offset="0%" stopColor="#FFFFFF" stopOpacity={s.sheen} /><Stop offset="100%" stopColor="#FFFFFF" stopOpacity={0} /></LinearGradient>
      </Defs>
      <Rect {...box(0)} fill={`url(#${id}-rim)`} />
      <Rect {...box(2)} fill={s.gap} />
      <Rect {...box(3.5)} fill={`url(#${id}-in)`} />
      <Rect {...body} fill={`url(#${id}-body)`} />
      <Rect x={body.x + 2} y={body.y + 1} width={Math.max(0, body.width - 4)} height={Math.min(28, body.height * 0.2)} rx={Math.max(0, body.rx - 2)} fill={`url(#${id}-sheen)`} />
    </Svg>
  </View>;
}
/** View that paints SheetFrame behind its children at its measured size. */
export function SheetBox({ style, children, testID }: { style?: StyleProp<ViewStyle>; children: ReactNode; testID?: string }) {
  const [size, onLayout] = useSize();
  return <View testID={testID} onLayout={onLayout} style={style}>{size.w > 0 && <SheetFrame width={size.w} height={size.h} />}{children}</View>;
}

const styles = StyleSheet.create({
  surface: { overflow: 'hidden', borderRadius: radii.button },
  disabled: { opacity: opacity.disabled },
});
