import { outsideGame } from '../design/outsideGame';
import { font } from '../design/tokens';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, ScrollView, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { type LobbyRoom } from '@boardgame/shared';
import { TableButton } from '../design/TableButton';
import { GemSurface } from '../design/GemSurface';
import { rebuySupported, roomRebuyLimit } from './RebuyPanel';
import { useReducedMotion } from '../hooks/useReducedMotion';

// Seat touch → one request with the seat and the buy-in. Meanings are unchanged: the first buy-in is
// the room's starting chips, already given on entry (a returning player keeps the chips held here);
// any amount above that is an ordinary rebuy (same per-request limit) that the server attaches to
// the seat request and grants only if the seat is actually taken. The host's own seat and chips are immediate.

const n = (value: number) => value.toLocaleString();

export interface BuyInLimits { held: number; min: number; max: number; canAdd: boolean }
/** Allowed buy-in range: the chips already held here, up to held + the room's rebuy limit. */
export function buyInLimits(room: LobbyRoom, playerId: string | null): BuyInLimits {
  const me = room.players.find(p => p.id === playerId);
  const held = (me?.stack ?? 0) + (me?.pendingChips ?? 0);
  const canAdd = rebuySupported(room) && !room.rebuyRequests?.some(r => r.playerId === playerId);
  return { held, min: held, max: canAdd ? held + roomRebuyLimit(room) : held, canAdd };
}
export type BuyInPlan = { seat: number; extra: number | undefined } | { error: string };
/** What the confirm button sends: the seat plus chips above the held balance (undefined = none). */
export function buyInPlan(room: LobbyRoom, playerId: string | null, seat: number, amountText: string): BuyInPlan {
  const { held, max, canAdd } = buyInLimits(room, playerId);
  const trimmed = amountText.trim();
  const amount = trimmed === '' ? held : /^\d{1,12}$/.test(trimmed) ? Number(trimmed) : NaN;
  if (!Number.isSafeInteger(amount)) return { error: '바이인 금액은 정수로 입력해 주세요.' };
  if (amount <= 0) return { error: canAdd ? '보유 칩이 없어요. 바이인 금액을 입력해 주세요.' : '보유 칩이 없어요. 메뉴의 칩 추가 요청이 처리된 뒤 앉아 주세요.' };
  if (amount < held) return { error: `보유 칩 ${n(held)}칩보다 적게 앉을 수는 없어요.` };
  if (amount > max) return { error: canAdd ? `최대 ${n(max)}칩까지 (보유 ${n(held)} + 1회 추가 ${n(max - held)})` : '대기 중인 칩 추가 요청이 있어 보유 칩으로만 앉을 수 있어요.' };
  return { seat, extra: amount > held ? amount - held : undefined };
}

interface Props {
  room: LobbyRoom; playerId: string | null; connected: boolean;
  seat: number | null;
  onClose: () => void;
  onRequestSeat: (seat: number, extraChips?: number) => void;
}
export function BuyInSheet({ room, playerId, connected, seat, onClose, onRequestSeat }: Props) {
  const [amount, setAmount] = useState('');
  const reduced = useReducedMotion(); // Reduce Motion: the sheet appears without the fade
  useEffect(() => setAmount(''), [seat]);
  if (seat === null) return null;
  const host = room.hostId === playerId;
  const limits = buyInLimits(room, playerId);
  const plan = buyInPlan(room, playerId, seat, amount);
  const total = amount.trim() === '' ? limits.held : Number(amount);
  const extra = 'extra' in plan ? plan.extra ?? 0 : 0;
  const inHand = !!room.holdem && room.holdem.street !== 'complete';
  const presets = [...new Set([limits.held, limits.held + Math.floor((limits.max - limits.held) / 2), limits.max])].filter(v => v > 0);
  function confirm() {
    if ('error' in plan) return;
    onClose();
    onRequestSeat(plan.seat, plan.extra);
  }
  return <Modal visible transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={onClose}>
    <KeyboardAvoidingView testID="web-modal-overlay" enabled={Platform.OS !== 'web'} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.overlay}>
      <View testID="buy-in-sheet" accessibilityViewIsModal style={styles.sheet}>
        <Text style={styles.title}>{seat + 1}번 자리 {host ? '앉기' : '착석 요청'}</Text>
        <ScrollView testID="modal-scroll-body" keyboardShouldPersistTaps="handled" style={styles.body} contentContainerStyle={styles.bodyContent}>
        <View style={styles.line}><Text style={styles.label}>보유 칩 (이 방에서 받은 칩)</Text><Text style={styles.value}>{n(limits.held)}칩</Text></View>
        {limits.canAdd ? <>
          <Text style={styles.label}>바이인 금액</Text>
          <TextInput accessibilityLabel="바이인 금액" accessibilityHint={`${n(limits.min)}부터 ${n(limits.max)}까지의 정수`} placeholder={String(limits.held)} placeholderTextColor={outsideGame.disabledText}
            value={amount} onChangeText={text => setAmount(text.replace(/[^0-9]/g, ''))} keyboardType="number-pad" maxLength={12} returnKeyType="done"
            blurOnSubmit={Platform.OS === 'web' ? false : undefined} onSubmitEditing={confirm} style={styles.input} />
          <View style={styles.presets}>{presets.map(v => <GemSurface matte="normal" tone="neutral" key={v} accessibilityLabel={`바이인 ${n(v)}칩`} accessibilityState={{ selected: total === v }} selected={total === v}
            onPress={() => setAmount(String(v))} style={styles.preset}><Text style={styles.presetText}>{n(v)}</Text></GemSurface>)}</View>
          <Text style={styles.hint}>보유 칩 그대로부터 최대 {n(limits.max)}칩까지 · 보유 칩을 넘는 금액은 칩 추가(리바이, 1회 최대 {n(roomRebuyLimit(room))}칩)로 기록돼요.</Text>
        </> : <Text style={styles.hint}>{rebuySupported(room) ? '대기 중인 칩 추가 요청이 있어 보유 칩으로 앉아요.' : '보유 칩으로 앉아요.'}</Text>}
        {'error' in plan && <Text accessibilityRole="alert" style={styles.warn}>{plan.error}</Text>}
        <View style={styles.line}><Text style={styles.label}>착석 후 칩</Text><Text style={[styles.value, styles.gold]}>{'error' in plan ? '-' : `${n(limits.held + extra)}${extra ? ` (추가 +${n(extra)})` : ''}`}</Text></View>
        <Text style={styles.hint}>{host ? '빈자리에 바로 앉고, 추가 칩도 바로 반영돼요.' : '방장이 한 번에 확인해요. 승인되면 자리와 추가 칩이 함께 반영되고, 거절되거나 자리가 없으면 칩도 지급되지 않아요.'}{inHand ? ' 진행 중인 판에는 끼어들지 않고 다음 판부터 참여해요.' : ''}</Text>
        </ScrollView>
        <View style={styles.actions}>
          <View style={styles.grow}><TableButton matte="secondary" title="닫기" onPress={onClose} /></View>
          <View style={styles.grow}><TableButton matte="primary" role="primary" title={host ? '바로 앉기' : '착석 요청 보내기'} disabled={!connected || 'error' in plan} onPress={confirm} /></View>
        </View>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}
const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#000B', padding: 16 },
  sheet: { width: '100%', maxWidth: 480, backgroundColor: outsideGame.panel, padding: 16, maxHeight: '100%', borderRadius: 16, gap: 12 },
  body: { flexGrow: 0, flexShrink: 1 }, bodyContent: { gap: 10 },
  title: { ...font('bold'), color: '#FAF6E9', fontSize: 17 },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  label: { ...font('regular'), color: outsideGame.textMuted, fontSize: 13 },
  value: { ...font('semibold'), color: '#FAF6E9', fontSize: 15 },
  gold: { color: '#DDC88F' },
  input: { ...font('regular'), backgroundColor: outsideGame.input, color: outsideGame.text, padding: 12, borderRadius: 10, fontSize: 18, minHeight: 48 },
  presets: { flexDirection: 'row', gap: 8 },
  preset: { flex: 1, minHeight: 44, borderRadius: 10, backgroundColor: outsideGame.panel, justifyContent: 'center', alignItems: 'center' },
  presetText: { ...font('semibold'), color: outsideGame.text, fontSize: 13 },
  warn: { ...font('regular'), color: '#F2A29A', fontSize: 12 },
  hint: { ...font('regular'), color: outsideGame.textMuted, fontSize: 12, lineHeight: 18 },
  actions: { flexDirection: 'row', gap: 8 },
  grow: { flex: 1 },
});
