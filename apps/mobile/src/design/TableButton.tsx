import { matteInk, type MatteRole } from './outsideGame';
import { Platform, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { GemSurface } from './GemSurface';
import { ACTION_MATTE, type ActionMatteTone, GEM_LOOKS, type GemTone } from './actionFinish';
import { font } from './tokens';

// 6-4-5 (FT-UI-028) one text button for in-game sheets, menus and approvals, in the gem finish of the action bar.
// - role: primary = champagne gold, secondary = deep green/black, danger = muted ruby (reject, destructive).
// - Pressed darkens only (GemSurface: no move, no shrink). Disabled = dimmed. Busy = locked at full strength with "… 중".
// - Selected = static champagne ring. The touch box is never below 44 px. The action bar keeps its own layout.

export type TableButtonRole = 'primary' | 'secondary' | 'danger';
export const ROLE_TONE: Record<TableButtonRole, GemTone> = { primary: 'approve', secondary: 'neutral', danger: 'decline' };
/** 6-5-6 (R656-14): approved D-plan Matte face of each role when the caller passes no `matte` / `actionMatte`. */
export const ROLE_MATTE: Record<TableButtonRole, MatteRole> = { primary: 'primary', secondary: 'secondary', danger: 'danger' };

export interface TableButtonProps {
  matte?: MatteRole;
  actionMatte?: ActionMatteTone;
  title: string; onPress: () => void; role?: TableButtonRole; disabled?: boolean;
  /** Processing: no further taps, shown at full strength with `busyTitle` (default "<title> 중…"). */
  busy?: boolean; busyTitle?: string;
  /** Draw dimmed even when not disabled (the other button of a pair while one is processing). */
  dim?: boolean; selected?: boolean; height?: number;
  testID?: string; accessibilityLabel?: string; style?: StyleProp<ViewStyle>;
  /** 8-1: UI click on a valid press (default true); false where the press itself executes a game action. */
  clickSound?: boolean;
}
export function TableButton({ actionMatte, matte: matteProp, title, onPress, role = 'secondary', disabled, busy, busyTitle, dim, selected, height = 44, testID, accessibilityLabel, style, clickSound }: TableButtonProps) {
  const tone = ROLE_TONE[role], ink = GEM_LOOKS[tone].ink, locked = !!disabled || !!busy;
  const matte = matteProp ?? (actionMatte ? undefined : ROLE_MATTE[role]);
  return <GemSurface actionMatte={actionMatte} matte={matte} tone={tone} selected={selected} disabled={locked} dim={dim ?? (!!disabled && !busy)} testID={testID} clickSound={clickSound}
    style={[styles.button, { minHeight: Math.max(44, height) }, style]} {...({ dataSet: { tone, role } } as object)}
    accessibilityLabel={busy ? `${accessibilityLabel ?? title} 처리 중` : accessibilityLabel ?? title}
    accessibilityState={{ disabled: locked, busy: !!busy, selected: !!selected }}
    {...(Platform.OS === 'web' ? { 'aria-disabled': locked, 'aria-busy': !!busy } : {})} onPress={onPress}>
    <Text numberOfLines={1} style={[styles.text, { color: ink.color, textShadowColor: ink.shadow }, matte && matteInk(matte, !!disabled), actionMatte && { color: ACTION_MATTE[disabled && !busy ? "disabled" : actionMatte].ink, textShadowColor: "transparent" }]}>{busy ? busyTitle ?? `${title} 중…` : title}</Text>
  </GemSurface>;
}
const styles = StyleSheet.create({
  button: { justifyContent: 'center', alignItems: 'center', paddingHorizontal: 12 },
  text: { ...font('semibold'), fontSize: 15, lineHeight: 20, textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 1 },
});
