import { useId, useState, type ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View,
  type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { border, buttonBorders, buttonGlow, colors, gold, gradients, inkFor, layout, opacity, radius, shadows, space, typography, type ButtonTone } from './tokens';

// Short Latin caps labels (FOLD, CALL, ALL-IN) read as crisp tracked caps; Korean/long labels use the UI button style.
const actionLabel = (title: string) => /^[A-Z][A-Z0-9 .+\-]{0,11}$/.test(title);

/** SVG works on native + web without an additional gradient dependency. No bitmap controls.
 * `finish="button"` (6-3-1, concept-board buttons): multi-stop body, soft top sheen, thin inner highlight
 * edge, shaded base and a faint reflection line; `pressed` darkens it and drops the sheen. Decorative only. */
export function Gradient({ tone = 'neutral', finish = 'flat', pressed = false, radius: r = 0 }: { tone?: keyof typeof gradients; finish?: 'flat' | 'button'; pressed?: boolean; radius?: number }) {
  const metallic = tone === 'gold' || tone === 'raise';
  const id = `tm-gradient-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const stops = gradients[tone];
  const button = finish === 'button' && tone !== 'panel';
  const glow = button ? buttonGlow[tone as keyof typeof buttonGlow] : '#FFFFFF';
  return <View pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill}>
    <Svg width="100%" height="100%" accessible={false} aria-hidden>
      <Defs>
        <LinearGradient id={id} x1="0%" y1="0%" x2="0%" y2="100%">
          {stops.map((color, i, all) => <Stop key={i} offset={`${(i / (all.length - 1)) * 100}%`} stopColor={color} />)}
        </LinearGradient>
        {button && <>
          <LinearGradient id={`${id}-sheen`} x1="0%" y1="0%" x2="0%" y2="100%"><Stop offset="0%" stopColor="#FFFFFF" stopOpacity={metallic ? 0.3 : 0.22} /><Stop offset="100%" stopColor="#FFFFFF" stopOpacity={0} /></LinearGradient>
          <LinearGradient id={`${id}-shade`} x1="0%" y1="0%" x2="0%" y2="100%"><Stop offset="0%" stopColor="#000000" stopOpacity={0} /><Stop offset="100%" stopColor="#000000" stopOpacity={0.32} /></LinearGradient>
          <LinearGradient id={`${id}-edge`} x1="0%" y1="0%" x2="0%" y2="100%"><Stop offset="0%" stopColor="#FFFFFF" stopOpacity={0.42} /><Stop offset="55%" stopColor="#FFFFFF" stopOpacity={0.1} /><Stop offset="100%" stopColor="#FFFFFF" stopOpacity={0.05} /></LinearGradient>
          <LinearGradient id={`${id}-glow`} x1="0%" y1="0%" x2="100%" y2="0%"><Stop offset="0%" stopColor={glow} stopOpacity={0} /><Stop offset="50%" stopColor={glow} stopOpacity={pressed ? 0.16 : 0.42} /><Stop offset="100%" stopColor={glow} stopOpacity={0} /></LinearGradient>
        </>}
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
      {button ? <>
        {/* Sheen: upper half only, fading downwards (reflection of the room light, not a plastic gloss). */}
        {!pressed && <Rect x="3%" y="1" width="94%" height="48%" rx={Math.max(0, r - 2)} fill={`url(#${id}-sheen)`} />}
        <Rect x="0" y="55%" width="100%" height="45%" fill={`url(#${id}-shade)`} />
        <Rect x="18%" y="88%" width="64%" height="1.5" fill={`url(#${id}-glow)`} />
        <Rect x="1" y="1" width="99%" height="96%" rx={Math.max(0, r - 1.5)} fill="none" stroke={`url(#${id}-edge)`} strokeWidth={1} />
        {pressed && <Rect width="100%" height="100%" fill="#000000" opacity={0.16} />}
      </> : <>
        {metallic && <Rect x="0" y="0" width="100%" height="46%" fill="#FFFFFF" opacity={0.07} />}
        <Rect x="0" y="0" width="100%" height="1" fill={metallic ? gold.light : '#FFFFFF'} opacity={metallic ? 0.7 : 0.24} />
        <Rect x="0" y="98%" width="100%" height="2%" fill="#000000" opacity={0.22} />
      </>}
    </Svg>
  </View>;
}

/**
 * Pressable with the shared button finish, for screens that lay out their own label rows (in-game action
 * bar, raise panel). Accessibility props and children pass through unchanged. Pressed = darkens only (6-4-5: no
 * position or size change); disabled = dimmed and not pressable. The caller decides tone, size and text.
 */
export function ActionSurface({ tone, selected = false, disabled, style, children, onPressIn, onPressOut, ...props }:
  Omit<PressableProps, 'style' | 'children'> & { tone: ButtonTone; selected?: boolean; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const [pressed, setPressed] = useState(false);
  const down = pressed && !disabled;
  const corner = radius.button;
  return <Pressable android_disableSound accessibilityRole="button" {...props} disabled={disabled}
    onPressIn={e => { setPressed(true); onPressIn?.(e); }} onPressOut={e => { setPressed(false); onPressOut?.(e); }}
    style={[styles.surface, { borderColor: buttonBorders[tone], backgroundColor: gradients[tone][2], borderRadius: corner }, style,
      selected && styles.selected, disabled && styles.disabled]}>
    <Gradient tone={tone} finish="button" pressed={down} radius={corner} />
    {children}
  </Pressable>;
}
/** Label style for a button tone (colour + legibility shadow). */
export const buttonLabel = (tone: ButtonTone) => inkFor(tone);

export interface ButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  title: string; detail?: string; tone?: ButtonTone; busy?: boolean; selected?: boolean;
  compact?: boolean; icon?: ReactNode; style?: StyleProp<ViewStyle>;
}
export function Button({ title, detail, tone = 'gold', busy = false, selected, compact = false,
  icon, disabled, style, accessibilityState, onFocus, onBlur, ...props }: ButtonProps) {
  const [focused, setFocused] = useState(false);
  const blocked = !!disabled || busy;
  const ink = inkFor(tone);
  const [down, setDown] = useState(false);
  return <Pressable {...props} android_disableSound accessibilityRole="button"
    accessibilityLabel={props.accessibilityLabel ?? [title, detail].filter(Boolean).join(' ')}
    accessibilityState={{ ...accessibilityState, selected, disabled: blocked, busy }} disabled={blocked}
    {...(Platform.OS === 'web' ? { 'aria-pressed': selected, 'aria-busy': busy, 'aria-disabled': blocked } : {})}
    onFocus={e => { setFocused(true); onFocus?.(e); }} onBlur={e => { setFocused(false); onBlur?.(e); }}
    onPressIn={e => { setDown(true); props.onPressIn?.(e); }} onPressOut={e => { setDown(false); props.onPressOut?.(e); }}
    style={[styles.button, compact && styles.compact, actionLabel(title) && styles.actionPadding, { borderColor: buttonBorders[tone], backgroundColor: gradients[tone][2] },
      style, (selected || focused) && styles.selected, blocked && styles.disabled]}>
    <Gradient tone={tone} finish="button" pressed={down && !blocked} radius={radius.button} />
    <View pointerEvents="none" style={styles.buttonContent}>
      {busy ? <ActivityIndicator color={ink.color} /> : icon}
      <View style={styles.label}>{title !== '' && <Text style={[actionLabel(title) ? typography.action : typography.button, ink, { textAlign: 'center' }]}>{title}</Text>}
        {detail && <Text style={[typography.caption, ink, { textAlign: 'center', fontVariant: ['tabular-nums'], opacity: 0.88 }]}>{detail}</Text>}</View>
      {selected && <Text style={[typography.button, ink]}>✓</Text>}
    </View>
  </Pressable>;
}

export type IconName = 'close' | 'menu' | 'settings' | 'review' | 'plus' | 'minus' | 'chevronLeft';
const paths: Record<IconName, string> = {
  close: 'M6 6L18 18M18 6L6 18', menu: 'M4 6H20M4 12H20M4 18H20',
  settings: 'M9 3H15L16 6L19 7L21 12L19 17L16 18L15 21H9L8 18L5 17L3 12L5 7L8 6Z M12 9A3 3 0 1 0 12 15A3 3 0 1 0 12 9',
  review: 'M5 3H16L20 7V21H5Z M16 3V8H20 M8 12H16M8 16H14',
  plus: 'M12 5V19M5 12H19', minus: 'M5 12H19', chevronLeft: 'M15 4L7 12L15 20',
};
export function Icon({ name, color = colors.text, size = 22 }: { name: IconName; color?: string; size?: number }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false} aria-hidden>
    <Path d={paths[name]} fill="none" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>;
}
export function IconButton({ icon, label, ...props }: Omit<ButtonProps, 'title' | 'icon' | 'detail'> & { icon: IconName; label: string }) {
  return <Button {...props} compact title="" accessibilityLabel={label} tone={props.tone ?? 'neutral'}
    icon={<Icon name={icon} color={props.tone === 'gold' || props.tone === 'raise' ? colors.ink : colors.text} />}
    style={[{ width: layout.touchTarget, minWidth: layout.touchTarget, borderRadius: radius.round }, props.style]} />;
}

export function Panel({ children, active = false, style, testID }: { children: ReactNode; active?: boolean; style?: StyleProp<ViewStyle>; testID?: string }) {
  return <View testID={testID} style={[styles.panelOuter, shadows.panel, active && shadows.turn, style]}>
    <View style={[styles.panel, active && { borderColor: colors.gold, borderWidth: border.selected }]}>
      <Gradient tone="panel" />{children}
    </View>
  </View>;
}
export function Badge({ label, tone = 'neutral', selected = false }: { label: string; tone?: ButtonTone; selected?: boolean }) {
  return <View style={[styles.badge, selected && { borderColor: colors.gold }]}>
    <Gradient tone={tone} /><Text style={[typography.label, { color: tone === 'gold' || tone === 'raise' ? colors.ink : colors.text }]}>{label}{selected ? ' ✓' : ''}</Text>
  </View>;
}

/** Time is supplied by the existing server-clock presentation; this component never owns a timer. */
export function TurnTimer({ remaining, total, active = false }: { remaining: number; total: number; active?: boolean }) {
  const seconds = Number.isFinite(remaining) ? Math.max(0, remaining) : 0;
  const ratio = total > 0 && Number.isFinite(total) ? Math.min(1, seconds / total) : 0;
  return <View accessibilityRole="progressbar" accessibilityLabel="남은 턴 시간"
    {...(Platform.OS === 'web' ? { 'aria-valuemin': 0, 'aria-valuemax': Math.max(1, Number.isFinite(total) ? total : 1), 'aria-valuenow': Math.min(seconds, Math.max(1, Number.isFinite(total) ? total : 1)), 'aria-valuetext': `${Math.ceil(seconds)}초` } : {})}
    accessibilityValue={{ min: 0, max: Math.max(1, Number.isFinite(total) ? total : 1), now: Math.min(seconds, Math.max(1, Number.isFinite(total) ? total : 1)), text: `${Math.ceil(seconds)}초` }} style={styles.timer}>
    <Svg width={44} height={44} viewBox="0 0 44 44" accessible={false} aria-hidden style={StyleSheet.absoluteFill}>
      <Circle cx={22} cy={22} r={19} fill={colors.surface} stroke={colors.border} strokeWidth={2} />
      <Circle cx={22} cy={22} r={19} fill="none" stroke={active ? colors.gold : colors.textSecondary} strokeWidth={3}
        strokeDasharray={`${2 * Math.PI * 19}`} strokeDashoffset={(1 - ratio) * 2 * Math.PI * 19} rotation={-90} origin="22,22" />
    </Svg><Text style={[typography.amount, { color: colors.text, fontSize: 15 }]}>{Math.ceil(seconds)}</Text>
  </View>;
}
export function PlayerPanel({ name, chips, active, status, children }: { name: string; chips: string; active?: boolean; status?: string; children?: ReactNode }) {
  return <Panel active={active}><Text numberOfLines={1} style={[typography.nickname, { color: colors.text }]}>{name}</Text>
    <Text style={[typography.amount, { color: colors.amount }]}>{chips}</Text>
    {status && <Text style={[typography.caption, { color: colors.textSecondary }]}>{status}</Text>}{children}</Panel>;
}
export function Dialog({ visible, title, onClose, children }: { visible: boolean; title: string; onClose: () => void; children: ReactNode }) {
  return <Modal visible={visible} accessibilityLabel={title} transparent animationType="fade" onRequestClose={onClose}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.overlay}>
      <View accessibilityViewIsModal style={styles.dialog}>
        <Panel><View style={styles.dialogHeading}><Text accessibilityRole="header" style={[typography.title, { color: colors.text, flex: 1 }]}>{title}</Text>
          <IconButton icon="close" label={`${title} 닫기`} onPress={onClose} /></View>
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingTop: space.md }}>{children}</ScrollView>
        </Panel>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}
const styles = StyleSheet.create({
  button: { minHeight: layout.buttonHeight, minWidth: layout.touchTarget, padding: space.md, borderRadius: radius.button,
    borderWidth: border.thin, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  compact: { minHeight: layout.touchTarget, padding: space.sm },
  // FT-BUG-019 (6-4-6): 4 px sides so a tracked caps label (CHECK, 56.6 px) fits a 74 px button at 320 px on one line.
  actionPadding: { paddingHorizontal: space.xs },
  buttonContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs, maxWidth: '100%' },
  label: { flexShrink: 1 }, selected: { borderColor: colors.highlight, borderWidth: border.selected }, disabled: { opacity: opacity.disabled },
  surface: { borderWidth: border.thin, overflow: 'hidden' },
  panelOuter: { borderRadius: radius.panel, flexShrink: 1 },
  panel: { borderRadius: radius.panel, borderWidth: border.thin, borderColor: colors.border, padding: space.lg, overflow: 'hidden', flexShrink: 1, backgroundColor: colors.surface },
  badge: { alignSelf: 'flex-start', borderRadius: radius.badge, paddingHorizontal: space.sm, paddingVertical: space.xs, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  timer: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  overlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'center', alignItems: 'center', padding: space.lg },
  dialog: { width: '100%', maxWidth: layout.modalMax, maxHeight: '100%', flexShrink: 1 },
  dialogHeading: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
