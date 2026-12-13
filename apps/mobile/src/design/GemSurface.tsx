import { matteFace, type MatteRole } from './outsideGame';
// Button faces and the raise sheet frame.
// 6-5-1 (FT-UI-031): ButtonFace is the one face every button draws (GemSurface / TableButton / action bar, MetalFrame icon
// and label buttons, design Button / ActionButton). Reference docs/design/references/unified-button-system.png: square
// (radius 5), thin champagne border, restrained vertical gradient, no metal rims or convex gloss (the 6-4-4 gem
// finishes v1/v2 were removed after the 6-5-1 approval). Pressed darkens only: the button never moves, shrinks or loses
// thickness. Static (no animation), so Reduce Motion needs nothing extra.
import { useId, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { ACTION_MATTE, ACTION_SELECTION, type ActionMatteTone, BUTTON_FACE, GEM_LOOKS, RAISE_SHEET, type GemTone } from './actionFinish';
import { radius as radii } from './tokens';
import { warmUiClick, withUiClick } from '../services/uiSound';

const uid = (raw: string) => raw.replace(/[^a-zA-Z0-9_-]/g, '');
const spread = (stops: readonly string[]) => stops.map((c, i) => <Stop key={i} offset={`${(i / (stops.length - 1)) * 100}%`} stopColor={c} />);
function useSize() {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const onLayout = (e: LayoutChangeEvent) => { const w = Math.round(e.nativeEvent.layout.width), h = Math.round(e.nativeEvent.layout.height);
    setSize(old => old.w === w && old.h === h ? old : { w, h }); };
  return [size, onLayout] as const;
}


export interface FaceProps { width: number; height: number; body: readonly string[]; edge: string; radius?: number;
  pressed?: boolean; selected?: boolean; disabled?: boolean; halo?: string | null;
  /** Extra transparent space around the face (room for the static active ring). */
  pad?: number }
/** 6-5-1 flat face Svg (no wrapper): body gradient, soft upper light, base shade, 1 px top bevel, one thin border. */
export function FaceSvg({ width, height, body, edge, radius = BUTTON_FACE.radius, pressed = false, selected = false, disabled = false, halo = null, pad = 0 }: FaceProps) {
  const id = `tm-face-${uid(useId())}`, f = BUTTON_FACE, r = Math.max(0, Math.min(radius, height / 2, width / 2));
  const box = { x: pad, y: pad, width: Math.max(0, width), height: Math.max(0, height), rx: r };
  const line = (inset: number) => ({ x: pad + inset, y: pad + inset, width: Math.max(0, width - inset * 2), height: Math.max(0, height - inset * 2), rx: Math.max(0, r - inset) });
  const bevelIn = Math.max(2, r * 0.6);
  return <Svg width={width + pad * 2} height={height + pad * 2} accessible={false} aria-hidden>
    <Defs>
      <LinearGradient id={`${id}-body`} x1="0%" y1="0%" x2="0%" y2="100%">{spread(body)}</LinearGradient>
      <LinearGradient id={`${id}-light`} x1="0%" y1="0%" x2="0%" y2="100%">
        <Stop offset={0} stopColor="#FFFFFF" stopOpacity={pressed ? f.highlight * 0.4 : f.highlight} /><Stop offset={f.highlightTo} stopColor="#FFFFFF" stopOpacity={0} /></LinearGradient>
      <LinearGradient id={`${id}-shade`} x1="0%" y1="0%" x2="0%" y2="100%">
        <Stop offset={0.55} stopColor="#000000" stopOpacity={0} /><Stop offset={1} stopColor="#000000" stopOpacity={f.baseShade} /></LinearGradient>
    </Defs>
    {!!halo && <Rect testID="metal-halo" x={pad - 2} y={pad - 2} width={width + 4} height={height + 4} rx={r + 2} fill="none" stroke={halo} strokeOpacity={0.55} strokeWidth={1.2} />}
    <Rect testID="gem-body" {...box} fill={`url(#${id}-body)`} />
    <Rect {...box} fill={`url(#${id}-light)`} />
    <Rect {...box} fill={`url(#${id}-shade)`} />
    <Rect x={pad + bevelIn} y={pad + 1.5} width={Math.max(0, width - bevelIn * 2)} height={1} fill="#FFFFFF" opacity={pressed ? f.bevel * 0.4 : f.bevel} />
    {pressed && <Rect testID="gem-shade" {...box} fill="#000000" opacity={f.pressed} />}
    {disabled && <Rect testID="face-disabled" {...box} fill={f.disabled.mix} opacity={f.disabled.alpha} />}
    <Rect {...line(f.border / 2)} fill="none" stroke={disabled ? f.disabled.edge : edge} strokeWidth={f.border} />
    {selected && <Rect testID="gem-reserved" {...line(f.border + f.selected.width / 2 + 0.5)} fill="none" stroke={f.selected.color} strokeWidth={f.selected.width} />}
  </Svg>;
}
/** FaceSvg filling its parent (absolute), with the gem-face hook the browser checks use. */
export function ButtonFace(props: FaceProps & { tone?: string }) {
  return <View testID="gem-face" {...({ dataSet: { finish: 'flat', tone: props.tone } } as object)} pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill}>
    <FaceSvg {...props} />
  </View>;
}

/** The face of one tone (GEM_LOOKS body + edge). `reserved` = selected ring (pre-action reservation, chosen option). */
export function GemFace({ tone, width, height, radius = radii.button, pressed = false, reserved = false, disabled = false }:
  { tone: GemTone; width: number; height: number; radius?: number; pressed?: boolean; reserved?: boolean; disabled?: boolean }) {
  return <ButtonFace tone={tone} width={width} height={height} body={GEM_LOOKS[tone].body} edge={GEM_LOOKS[tone].edge} radius={radius} pressed={pressed} selected={reserved} disabled={disabled} />;
}

export type GemSurfaceProps =Omit<PressableProps, 'style' | 'children'> & { tone: GemTone; selected?: boolean; style?: StyleProp<ViewStyle>; children: ReactNode;
  /** Draw dimmed (default: when disabled). A button locked while its own request is processed stays at full strength. */
  dim?: boolean; matte?: MatteRole; actionMatte?: ActionMatteTone;
  /** Preview fixtures only: keep the superseded 6-5-1 flat face when no matte is given. */
  legacyFace?: boolean;
  /** 8-1 (FT-ANIM-017): UI click on a valid press (default). false where the press itself executes a game action
   * (fold / check / call / bet / raise / all-in): that action keeps only its game sound. */
  clickSound?: boolean };
/** 6-5-6 (R656-14): the approved face a tone falls back to when the caller passes neither `matte` nor `actionMatte` —
 * game actions keep their Matte role colour, general buttons the D-plan Matte face. Nothing falls back to the 6-5-1 face. */
export const TONE_FALLBACK: Record<GemTone, { matte?: MatteRole; actionMatte?: ActionMatteTone }> = {
  fold: { actionMatte: 'fold' }, call: { actionMatte: 'call' }, raise: { actionMatte: 'raise' }, allIn: { actionMatte: 'allIn' },
  approve: { matte: 'primary' }, decline: { matte: 'danger' }, neutral: { matte: 'normal' },
};
/** Pressable on the shared face (every app button). `selected` = static champagne ring (reservation, chosen option). */
export function GemSurface({ actionMatte: actionMatteProp, matte: matteProp, legacyFace = false, clickSound = true, tone, selected = false, disabled, dim = !!disabled, style, children, onPress, onPressIn, onPressOut, ...props }: GemSurfaceProps) {
  const fallback = matteProp || actionMatteProp || legacyFace ? null : TONE_FALLBACK[tone];
  const matte = matteProp ?? fallback?.matte, actionMatte = actionMatteProp ?? fallback?.actionMatte;
  const [pressed, setPressed] = useState(false);
  const [size, onLayout] = useSize();
  const down = pressed && !disabled;
  return <Pressable android_disableSound accessibilityRole="button" {...props} disabled={disabled} onLayout={onLayout} onPress={withUiClick(onPress, clickSound)}
    onPressIn={e => { setPressed(true); if (clickSound) warmUiClick(); onPressIn?.(e); }} onPressOut={e => { setPressed(false); onPressOut?.(e); }}
    style={[styles.surface, { backgroundColor: matte || actionMatte ? 'transparent' : GEM_LOOKS[tone].body[2] }, style, !matte && !actionMatte && dim && styles.dimFace]}>
    {actionMatte && <ActionMatteFace tone={actionMatte} disabled={dim} pressed={down} selected={selected} />}
    {matte && <View pointerEvents="none" testID="matte-face" style={[StyleSheet.absoluteFill,
      matteFace(matte, dim, selected, down)]} />}
    {!matte && !actionMatte && size.w > 0 && <GemFace tone={tone} width={size.w} height={size.h} pressed={down} reserved={selected} disabled={dim} />}
    {children}
  </Pressable>;
}

export function ActionMatteFace({ tone, radius = radii.button, disabled = false, pressed = false, selected = false }:
  { tone: ActionMatteTone; radius?: number; disabled?: boolean; pressed?: boolean; selected?: boolean }) {
  const look = ACTION_MATTE[disabled ? 'disabled' : tone];
  return <View pointerEvents="none" testID="gem-face" {...({ dataSet: { finish: 'matte', tone } } as object)}
    style={[StyleSheet.absoluteFill, { borderRadius: radius, backgroundColor: pressed ? look.pressed : look.fill }]}>
    {pressed && <View pointerEvents="none" testID="gem-shade" />}
    {selected && <View pointerEvents="none" testID="gem-reserved" style={{ position: 'absolute', top: 2, right: 2, bottom: 2, left: 2, borderRadius: Math.max(0, radius - 2), borderWidth: 1, borderColor: ACTION_SELECTION }} />}
  </View>;
}

export function SheetFrame({ width, height }: { width: number; height: number }) {
  const s = RAISE_SHEET;
  return <View testID="sheet-frame" pointerEvents="none" accessible={false} style={[StyleSheet.absoluteFill, { borderRadius: s.radius, backgroundColor: s.edge }]}>
    <View style={{ position: 'absolute', top: s.inset, left: s.inset, width: Math.max(0, width - 2 * s.inset), height: Math.max(0, height - 2 * s.inset),
      borderRadius: s.radius - s.inset, backgroundColor: s.fill }} />
  </View>;
}
/** View that paints SheetFrame behind its children at its measured size. */
export function SheetBox({ style, children, testID }: { style?: StyleProp<ViewStyle>; children: ReactNode; testID?: string }) {
  const [size, onLayout] = useSize();
  return <View testID={testID} onLayout={onLayout} style={style}>{size.w > 0 && <SheetFrame width={size.w} height={size.h} />}{children}</View>;
}

const styles = StyleSheet.create({
  surface: { overflow: 'hidden', borderRadius: radii.button },
  // 6-5-1: the flat face greys itself; the label keeps most of its strength so it stays readable.
  dimFace: { opacity: BUTTON_FACE.disabled.opacity },
});
