import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { HoldemView, LegalActions, PokerAction } from '@boardgame/shared';
import { amountText, checkRaise, chipLabel, parseAmount, raiseKind, raisePresets, raiseRange, sanitizeAmount } from '../services/betting';
import { Alert } from '../services/platformUI';
import { RaiseGauge } from './RaiseGauge';

// BET/RAISE amount: presets, vertical gauge and direct input share one chip value (the street total
// sent to the server). The unit follows the table's existing BB/칩 toggle; only the display and the
// typed text change with it, never the chips. Mount with a `key` per turn so input survives updates.

interface Props {
  hand: HoldemView; legal: LegalActions; inBB: boolean; connected: boolean;
  onSubmit: (action: PokerAction, amount?: number) => void;
}
export function RaisePanel({ hand, legal, inBB, connected, onSubmit }: Props) {
  const bb = hand.bigBlind;
  const { min, max } = raiseRange(legal);
  const [chips, setChips] = useState<number | null>(legal.canRaise ? min : max);
  const [text, setText] = useState(amountText(legal.canRaise ? min : max, inBB, bb));
  const [unit, setUnit] = useState(inBB);
  // Unit switched on the table: re-show the same chips in the new unit (the amount itself is unchanged).
  if (unit !== inBB) { setUnit(inBB); if (chips !== null) setText(amountText(chips, inBB, bb)); }
  const show = (v: number) => chipLabel(v, bb, inBB);
  const kind = raiseKind(hand) === 'bet' ? '베팅' : '레이즈';
  const check = checkRaise(chips, legal, inBB, bb);
  const pick = (value: number) => { setChips(value); setText(amountText(value, inBB, bb)); };
  const submit = () => { if (connected && check.ok) onSubmit(check.action, check.amount); };
  return <View testID="raise-panel" style={styles.body}>
    <View style={styles.main}>
      <View style={styles.row}>{raisePresets(hand).map(p => <Pressable android_disableSound key={p.label} accessibilityRole="button" accessibilityState={{ selected: chips === p.value }}
        accessibilityHint={p.clamped ? '합법 범위에 맞춰 조정된 금액' : undefined} onPress={() => pick(p.value)} style={[styles.preset, chips === p.value && styles.selected]}>
        <Text style={styles.text}>{p.label}</Text><Text style={styles.gold}>{show(p.value)}</Text></Pressable>)}</View>
      <TextInput accessibilityLabel={`${kind} 총 금액`} accessibilityHint={`${inBB ? 'BB' : '칩'} 단위, ${show(min)}부터 ${show(max)}까지`} value={text}
        onChangeText={v => { const t = sanitizeAmount(v, inBB); setText(t); setChips(parseAmount(t, inBB, bb)); }}
        keyboardType={inBB ? 'decimal-pad' : 'number-pad'} maxLength={12} returnKeyType="done" blurOnSubmit={Platform.OS === 'web' ? false : undefined}
        onSubmitEditing={submit} style={styles.input} />
      <Text style={styles.note}>{inBB ? 'BB' : '칩'} 단위 · {show(min)} ~ {show(max)}{inBB && chips !== null ? ` · ${chips.toLocaleString()}칩` : ''}</Text>
      {!check.ok && text !== '' && legal.canRaise && <Text accessibilityRole="alert" style={styles.warn}>{check.reason}</Text>}
      <View style={styles.column}>
        <Pressable android_disableSound accessibilityRole="button" accessibilityLabel={kind} accessibilityHint={check.ok ? `${show(check.amount)}까지 ${kind}` : undefined}
          disabled={!connected || !check.ok} style={[styles.panelAction, styles.raiseAction, (!connected || !check.ok) && styles.disabled]} onPress={submit}>
          <Text style={[styles.actionText, styles.raiseText]}>{kind}{check.ok ? ` ${show(check.amount)}` : ''}</Text></Pressable>
        <Pressable android_disableSound accessibilityRole="button" accessibilityLabel="올인" disabled={!connected || !legal.canAllIn} style={[styles.panelAction, styles.allInAction, (!connected || !legal.canAllIn) && styles.disabled]}
          onPress={() => Alert.alert('올인할까요?', `남은 칩을 모두 베팅합니다 (${show(max)}).`, [{ text: '취소', style: 'cancel' }, { text: '올인', style: 'destructive', onPress: () => onSubmit('allIn') }])}>
          <Text style={styles.allInText}>올인 {show(max)}</Text></Pressable>
      </View>
    </View>
    {legal.canRaise && max > min && <RaiseGauge min={min} max={max} value={chips !== null ? Math.min(max, Math.max(min, chips)) : min} label={show} disabled={!connected} onChange={pick} />}
  </View>;
}
const styles = StyleSheet.create({
  body: { flexDirection: 'row', gap: 12, alignItems: 'stretch' },
  main: { flex: 1, gap: 10 },
  row: { flexDirection: 'row', gap: 8 },
  column: { gap: 0 },
  preset: { flex: 1, minHeight: 44, backgroundColor: '#263D32', borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  selected: { backgroundColor: '#3C5946' },
  text: { color: '#B2C4B8', fontSize: 12 }, gold: { color: '#D6FF94', fontSize: 13, fontWeight: '700' },
  input: { backgroundColor: '#091B12', color: '#F3F7F2', padding: 12, borderRadius: 10, fontSize: 18, minHeight: 48 },
  note: { color: '#9CB6A9', fontSize: 11 }, warn: { color: '#FFB4AA', fontSize: 12 },
  panelAction: { minHeight: 52, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
  raiseAction: { backgroundColor: '#D6FF94' }, raiseText: { color: '#14251B' },
  actionText: { color: '#F3F7F2', fontSize: 15, fontWeight: '700' },
  allInAction: { marginTop: 14, backgroundColor: '#492324' }, allInText: { color: '#FF9C9C', fontSize: 15, fontWeight: '700' },
  disabled: { opacity: .4 },
});
