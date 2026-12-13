// 6-4-3 (FT-UI-017) compact raise sheet (the game's raise UI since 2026-12-01; the old centre-modal RaisePanel was removed in
// 6-4-6). Reference: docs/design/references/raise-panel-prototype.png. Docks above the action bar. Presets, the vertical
// gauge and direct input share one chip value (the street total sent to the server); limits, preset maths, checkRaise and
// the ALL-IN confirm are the betting service functions.
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { HoldemView, LegalActions, PokerAction } from '@boardgame/shared';
import { amountText, checkRaise, chipLabel, parseAmount, raiseKind, raisePresets, raiseRange, sanitizeAmount } from '../services/betting';
import { Alert } from '../services/platformUI';
import { RaiseGauge } from './RaiseGauge';
import { METAL_GAUGE } from './RaiseGaugeMetal';
import { ChipStack } from './PokerChip';
import { ActionMatteFace, GemSurface, SheetBox } from '../design/GemSurface';
import { MetalIconButton } from '../design/MetalIcon';
import { ACTION_MATTE, RAISE_SHEET } from '../design/actionFinish';
import { font } from '../design/tokens';
import { withUiClick } from '../services/uiSound';

/** The amount being chosen; `initial` exists only so the preview can pin a state. */
export function useRaiseDraft(hand: HoldemView, legal: LegalActions, inBB: boolean, initial?: { chips: number | null; text?: string }) {
  const bb = hand.bigBlind;
  const { min, max } = raiseRange(legal);
  const start = legal.canRaise ? min : max;
  const [chips, setChips] = useState<number | null>(initial ? initial.chips : start);
  const [text, setText] = useState(initial?.text ?? amountText(initial?.chips ?? start, inBB, bb));
  const [unit, setUnit] = useState(inBB);
  if (unit !== inBB) { setUnit(inBB); if (chips !== null) setText(amountText(chips, inBB, bb)); }
  const show = (v: number) => chipLabel(v, bb, inBB);
  const check = checkRaise(chips, legal, inBB, bb);
  const pick = (value: number) => { setChips(value); setText(amountText(value, inBB, bb)); };
  const type = (v: string) => { const t = sanitizeAmount(v, inBB); setText(t); setChips(parseAmount(t, inBB, bb)); };
  return { min, max, chips, text, show, check, pick, type, kind: raiseKind(hand) === 'bet' ? '베팅' : '레이즈', presets: raisePresets(hand) };
}
export type RaiseDraft = ReturnType<typeof useRaiseDraft>;

/** Presets use the neutral Matte face and a champagne selection ring. */
function Preset({ label, value, selected, clamped, disabled, onPress }: { label: string; value: string; selected: boolean; clamped: boolean; disabled?: boolean; onPress: () => void }) {
  const [down, setDown] = useState(false);
  return <Pressable android_disableSound testID="raise-preset" accessibilityRole="button" accessibilityLabel={`${label} ${value}`} accessibilityState={{ selected, disabled: !!disabled }}
    {...(Platform.OS === 'web' ? { 'aria-pressed': selected } : {})}
    accessibilityHint={clamped ? '합법 범위에 맞춰 조정된 금액' : undefined} disabled={disabled} onPress={withUiClick(onPress)}
    onPressIn={() => setDown(true)} onPressOut={() => setDown(false)}
    style={styles.preset}>
    <ActionMatteFace tone="neutral" radius={10} disabled={disabled} selected={selected} pressed={down && !disabled} />
    <Text numberOfLines={1} style={[styles.presetLabel, { color: ACTION_MATTE[disabled ? "disabled" : "neutral"].ink }]}>{label}</Text>
    <Text numberOfLines={1} style={[styles.presetValue, { color: ACTION_MATTE[disabled ? "disabled" : "neutral"].ink }]}>{value}</Text>
  </Pressable>;
}

interface Props {
  hand: HoldemView; legal: LegalActions; inBB: boolean; connected: boolean; draft: RaiseDraft;
  /** `bar`: the action bar's third button confirms (reference layout). `panel`: the sheet keeps its own confirm row. */
  confirm: 'bar' | 'panel';
  onSubmit: (action: PokerAction, amount?: number) => void;
  onClose: () => void;
  /** Escape closes on web (the old centre modal did this through Modal.onRequestClose). */
  escapeCloses?: boolean;
  /** Short screens (e.g. 320×568): no header row — the X joins the preset row, min/max stay on the gauge pills and an
   * invalid amount is reported inside the amount field. Saves 48 px so the docked sheet does not push the board off. */
  compact?: boolean;
  /** 6-4-3 revision: the gauge stands on its own outside the sheet (RaiseGaugeDock), so the sheet has no gauge column. */
  gaugeOutside?: boolean;
  /** Wide screens: presets, amount, ALL-IN and X in one row (one 66 px strip over the table). */
  oneRow?: boolean;
  /** Typing state, so the screen can show its keyboard layer and keep everything else in place. */
  onFocusChange?: (focused: boolean) => void;
}
export function RaiseSheet({ hand, legal, inBB, connected, draft, confirm, onSubmit, onClose, escapeCloses = true, compact: compactProp = false, gaugeOutside = false, oneRow = false, onFocusChange }: Props) {
  const compact = compactProp || oneRow;
  const { min, max, chips, text, show, check, pick, type, kind, presets } = draft;
  const [focused, setFocused] = useState(false);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const submit = () => { if (connected && check.ok) onSubmit(check.action, check.amount); };
  // A (bar confirms): Enter / the keypad's done key and the in-field 완료 only close the keyboard — never a bet.
  const done = () => input.current?.blur();
  const focus = (on: boolean) => { setFocused(on); onFocusChange?.(on); };
  const allIn = () => Alert.alert('올인할까요?', `남은 칩을 모두 베팅합니다 (${show(max)}).`, [{ text: '취소', style: 'cancel' }, { text: '올인', style: 'destructive', onPress: () => onSubmit('allIn') }]);
  useEffect(() => {
    if (Platform.OS !== 'web' || !escapeCloses) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [escapeCloses, onClose]);
  const invalid = !check.ok && text !== '' && legal.canRaise;
  const gauge = !gaugeOutside && legal.canRaise && max > min;
  const allInButton = (wide: boolean) => <GemSurface testID="raise-allin" actionMatte="allIn" tone="allIn" accessibilityLabel="올인" disabled={!connected || !legal.canAllIn} onPress={allIn} style={wide ? styles.confirmBtn : styles.allInSide}>
    <Text numberOfLines={1} style={[styles.gemText, { color: ACTION_MATTE[!connected || !legal.canAllIn ? "disabled" : "allIn"].ink }]}>올인</Text>
    <Text numberOfLines={1} style={[styles.gemSub, { color: ACTION_MATTE[!connected || !legal.canAllIn ? "disabled" : "allIn"].ink }]}>{show(max)}</Text></GemSurface>;
  const close = <MetalIconButton actionMatte testID="raise-close" icon="close" label="닫기" shape="round" size={34} onPress={onClose} />;
  // My panel can sit under the sheet, so the exact stack is repeated in the amount field (detached layout).
  const stack = hand.players.find(p => p.id === hand.actorId)?.stack;
  const reason = invalid ? (check as { reason: string }).reason : '';
  // Compact keeps the warning to the limit it broke (full sentence stays the accessible name).
  const short = !invalid ? '' : chips === null ? (inBB ? 'BB 숫자' : '칩 정수') : chips > max ? `최대 ${show(max)}` : `최소 ${show(min)}`;
  return <SheetBox testID="raise-panel" style={styles.sheet}>
    <View style={styles.body}>
      <View style={styles.main}>
        {!compact && <View testID="raise-head" style={styles.head}>
          <View style={styles.titleRow}><View style={styles.chipIcon}><ChipStack amount={1000} chipSize={16} maxColumns={1} maxPerColumn={2} label={false} /></View>
            <Text numberOfLines={1} accessibilityRole="header" style={styles.title}>{kind}</Text></View>
          {invalid
            ? <Text testID="raise-warn" accessibilityRole="alert" numberOfLines={3} style={styles.warn}>{reason}</Text>
            : <View testID="raise-limits" style={styles.limits}>
              <Text numberOfLines={1} style={styles.limit}>최소 <Text style={styles.limitAmount}>{show(min)}</Text></Text>
              <Text numberOfLines={1} style={styles.limit}>최대 <Text style={styles.limitAmount}>{show(max)}</Text></Text></View>}
          {close}
        </View>}
        {presets.length > 0 && !oneRow && <View style={styles.row}>{presets.map(p => <Preset key={p.label} label={p.label.replace('x', '×')} value={show(p.value)} clamped={p.clamped}
          selected={chips === p.value} disabled={!connected} onPress={() => pick(p.value)} />)}{compact && close}</View>}
        <View style={styles.row}>
          {oneRow && presets.map(p => <Preset key={p.label} label={p.label.replace('x', '×')} value={show(p.value)} clamped={p.clamped}
            selected={chips === p.value} disabled={!connected} onPress={() => pick(p.value)} />)}
          <Pressable android_disableSound testID="raise-field" accessible={false} focusable={false} onPress={() => input.current?.focus()} style={[styles.field, oneRow && styles.fieldWide, focused && styles.fieldFocus, invalid && styles.fieldWarn]}>
            <View style={styles.fieldChip}><ChipStack amount={1000} chipSize={18} maxColumns={1} maxPerColumn={2} label={false} /></View>
            <View style={styles.fieldText}>
              <TextInput ref={input} testID="raise-input" accessibilityLabel={`${kind} 총 금액`} accessibilityHint={`${inBB ? 'BB' : '칩'} 단위, ${show(min)}부터 ${show(max)}까지`} value={text}
                onChangeText={type} onFocus={() => focus(true)} onBlur={() => focus(false)}
                keyboardType={inBB ? 'decimal-pad' : 'number-pad'} maxLength={12} returnKeyType="done" blurOnSubmit={Platform.OS === 'web' ? false : undefined}
                onSubmitEditing={confirm === 'bar' ? done : submit} style={styles.input} />
              {compact && invalid ? <Text testID="raise-warn" accessibilityRole="alert" accessibilityLabel={reason} numberOfLines={1} style={[styles.equiv, { color: S.warn }]}>{short}</Text>
                : inBB && chips !== null ? <Text testID="raise-chips" numberOfLines={1} style={styles.equiv}>{chips.toLocaleString()}칩</Text>
                : gaugeOutside && stack !== undefined && <Text testID="raise-stack" numberOfLines={1} style={styles.equiv}>보유 {show(stack)}</Text>}
            </View>
            <Text style={styles.unit}>{inBB ? 'BB' : '칩'}</Text>
            {focused && confirm === 'bar' && <Pressable testID="raise-done" accessibilityRole="button" accessibilityLabel="입력 완료" android_disableSound
              {...(Platform.OS === 'web' ? { onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault() } : {})} onPress={withUiClick(done)} style={styles.done}>
              <Text style={styles.doneText}>완료</Text></Pressable>}
          </Pressable>
          {confirm === 'bar' && allInButton(false)}
          {compact && (oneRow || presets.length === 0) && close}
        </View>
        {confirm === 'panel' && <View style={styles.row}>
          {allInButton(true)}
          <GemSurface clickSound={false} testID="raise-confirm" actionMatte="raise" tone="raise" accessibilityLabel={kind} accessibilityHint={check.ok ? `${show(check.amount)}까지 ${kind}` : undefined}
            disabled={!connected || !check.ok} onPress={submit} style={[styles.confirmBtn, { flex: 1.4 }]}>
            <Text numberOfLines={1} style={[styles.gemText, { color: ACTION_MATTE[!connected || !check.ok ? "disabled" : "raise"].ink }]}>{kind}{check.ok ? ` ${show(check.amount)}` : ''}</Text></GemSurface>
        </View>}
      </View>
      {gauge && <RaiseGauge look={METAL_GAUGE} min={min} max={max} value={chips !== null ? Math.min(max, Math.max(min, chips)) : min} label={show} disabled={!connected} onChange={pick} />}
    </View>
  </SheetBox>;
}

const S = RAISE_SHEET;
const styles = StyleSheet.create({
  sheet: { width: '100%', maxWidth: 560, alignSelf: 'center', borderRadius: S.radius, padding: S.pad },
  body: { flexDirection: 'row', gap: 8, alignItems: 'stretch' },
  main: { flex: 1, minWidth: 0, gap: S.gap8 },
  head: { minHeight: S.rows.header, flexDirection: 'row', alignItems: 'center', gap: 6 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 0 },
  chipIcon: { width: 18, height: 22, alignItems: 'center', justifyContent: 'center' },
  title: { ...font('semibold'), fontSize: 16, lineHeight: 20, color: S.title },
  limits: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', columnGap: 8, rowGap: 0 },
  limit: { ...font('medium'), fontSize: 11, lineHeight: 14, color: S.label },
  limitAmount: { ...font('semibold'), color: S.amount, fontVariant: ['tabular-nums'] },
  warn: { flex: 1, minWidth: 0, ...font('medium'), fontSize: 11, lineHeight: 13, color: S.warn, textAlign: 'right' },
  row: { flexDirection: 'row', gap: 6 },
  preset: { flex: 1, minWidth: 0, height: S.rows.preset, alignItems: 'center', justifyContent: 'center' },
  presetLabel: { ...font('semibold'), fontSize: 13, lineHeight: 16, color: '#F2EBD9' },
  presetValue: { ...font('medium'), fontSize: 11, lineHeight: 14, color: '#D9BC7C', fontVariant: ['tabular-nums'] },
  field: { flex: 1, minWidth: 0, height: S.rows.amount, borderRadius: 12, borderWidth: 1, borderColor: S.field.border, backgroundColor: S.field.fill,
    flexDirection: 'row', alignItems: 'center', paddingLeft: 8, paddingRight: 10, gap: 6 },
  fieldWide: { flex: 2.2, minWidth: 170 },
  fieldFocus: { borderColor: S.field.focus, borderWidth: 1.5 },
  fieldWarn: { borderColor: S.warn },
  fieldChip: { width: 18, alignItems: 'center' },
  fieldText: { flex: 1, minWidth: 0, justifyContent: 'center' },
  input: { ...font('bold'), color: S.field.text, fontSize: 20, lineHeight: 24, padding: 0, minWidth: 0, fontVariant: ['tabular-nums'], outlineStyle: 'none' } as object,
  equiv: { ...font('medium'), color: S.label, fontSize: 10, lineHeight: 12, fontVariant: ['tabular-nums'] },
  unit: { ...font('semibold'), color: S.amount, fontSize: 12, lineHeight: 16 },
  done: { height: 44, minWidth: 52, marginRight: -8, paddingHorizontal: 10, borderRadius: 5, borderWidth: 1, borderColor: S.field.focus, backgroundColor: S.field.fill, alignItems: 'center', justifyContent: 'center' },
  doneText: { ...font('semibold'), color: S.field.text, fontSize: 13, lineHeight: 16 },
  allInSide: { width: 72, height: S.rows.amount, alignItems: 'center', justifyContent: 'center' },
  confirmBtn: { flex: 1, height: 48, alignItems: 'center', justifyContent: 'center' },
  gemText: { ...font('semibold'), fontSize: 14, lineHeight: 18, textAlign: 'center' },
  gemSub: { ...font('medium'), fontSize: 10, lineHeight: 12, fontVariant: ['tabular-nums'] },
});
