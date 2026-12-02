// 6-4-3 / 6-4-4 preview parts shared by raise-panel-preview-fixture.jsx and raise-table-preview-fixture.jsx (test
// fixtures only, not app code). GemBar = today's ActionBar labels and states drawn with the gem finish.
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { actionBarState } from '../../src/components/ActionBar';
import { GemFace, GemSurface } from '../../src/design/GemSurface';
import { GEM_LOOKS } from '../../src/design/actionFinish';
import { chipLabel } from '../../src/services/betting';
import { font } from '../../src/design';

export const noop = () => {};
const ink = tone => ({ color: GEM_LOOKS[tone].ink.color, textShadowColor: GEM_LOOKS[tone].ink.shadow, textShadowOffset: { width: 0, height: GEM_LOOKS[tone].ink.shadowY }, textShadowRadius: tone === 'raise' ? 0 : 2 });
const T = { text: { fontSize: 15, lineHeight: 19, ...font('semibold'), textAlign: 'center' }, amount: { fontSize: 11, lineHeight: 14, marginTop: 1, ...font('medium'), fontVariant: ['tabular-nums'], textAlign: 'center' } };
export const btn = { flex: 1, height: 52, justifyContent: 'center', alignItems: 'center' };
export const Label = ({ tone, children, sub }) => <><Text testID="gem-label" numberOfLines={1} style={[T.text, ink(tone)]}>{children}</Text>
  {sub !== undefined && <Text testID="gem-sub" numberOfLines={1} style={[T.amount, { color: GEM_LOOKS[tone].sub }]}>{sub}</Text>}</>;

/** `draft` = raise sheet open: the third button confirms the amount (A). `finish` v1 = first preview, v2 = revision. */
export function GemBar({ hand, connected = true, preAction = null, inBB = false, draft, onOpen = noop, onConfirm = noop, onAct = noop, onReserve = noop, testID = 'rp-gem-bar', finish }) {
  const { legal, active, myTurn, owed, kind } = actionBarState(hand, 'me');
  const chips = v => chipLabel(v, hand.bigBlind, inBB), raiseLabel = kind === 'bet' ? '베팅' : '레이즈';
  if (myTurn && legal) {
    const raiseDisabled = !connected || (!legal.canRaise && !legal.canAllIn);
    const third = draft && legal.canRaise
      ? <GemSurface finish={finish} testID="rp-bar-raise" tone="raise" accessibilityLabel={draft.check.ok ? `${raiseLabel} ${chips(draft.check.amount)} 확정` : `${raiseLabel} 확정`} disabled={!connected || !draft.check.ok} style={btn} onPress={onConfirm}>
        <Label tone="raise" sub={draft.check.ok ? chips(draft.check.amount) : '금액 확인'}>{raiseLabel}</Label></GemSurface>
      : <GemSurface finish={finish} testID="rp-bar-raise" tone={legal.canRaise ? 'raise' : 'allIn'} accessibilityLabel={`${raiseLabel} 금액 선택`} disabled={raiseDisabled} style={btn} onPress={onOpen}>
        <Label tone={legal.canRaise ? 'raise' : 'allIn'}>{legal.canRaise ? raiseLabel : '올인'}</Label></GemSurface>;
    return <View testID={testID} style={{ flexDirection: 'row', gap: 8 }}>
      <GemSurface finish={finish} testID="rp-bar-fold" tone="fold" accessibilityLabel="폴드" disabled={!connected} style={btn} onPress={() => onAct('fold')}><Label tone="fold">폴드</Label></GemSurface>
      <GemSurface finish={finish} testID="rp-bar-call" tone="call" accessibilityLabel={legal.canCheck ? '체크' : `콜 ${chips(legal.callAmount)}`} disabled={!connected} style={btn} onPress={() => onAct(legal.canCheck ? 'check' : 'call')}>
        <Label tone="call" sub={legal.canCheck ? undefined : chips(legal.callAmount)}>{legal.canCheck ? '체크' : '콜'}</Label></GemSurface>
      {third}
    </View>;
  }
  const can = active && connected, callLabel = owed > 0 ? '콜' : '체크';
  return <View testID={testID} style={{ flexDirection: 'row', gap: 8 }}>
    <GemSurface finish={finish} testID="rp-bar-fold" tone="fold" accessibilityLabel={preAction === 'fold' ? '폴드 예약 취소' : '폴드 예약'} accessibilityState={{ selected: preAction === 'fold', disabled: !can }} disabled={!can} selected={preAction === 'fold'} style={btn} onPress={() => onReserve('fold')}>
      <Label tone="fold" sub={preAction === 'fold' ? '예약됨 ✓' : '예약'}>폴드</Label></GemSurface>
    <GemSurface finish={finish} testID="rp-bar-call" tone="call" accessibilityLabel={preAction === 'call' ? '콜 예약 취소' : '콜 예약'} accessibilityState={{ selected: preAction === 'call', disabled: !can }} disabled={!can} selected={preAction === 'call'} style={btn} onPress={() => onReserve('call')}>
      <Label tone="call" sub={preAction === 'call' ? '무조건 콜 예약됨 ✓' : '무조건 콜 예약'}>{callLabel}{owed > 0 ? ` ${chips(owed)}` : ''}</Label></GemSurface>
    <GemSurface finish={finish} testID="rp-bar-raise" tone="raise" accessibilityLabel={`${raiseLabel} (내 차례에만)`} disabled style={btn} onPress={noop}><Label tone="raise">{raiseLabel}</Label></GemSurface>
  </View>;
}
/** A held gem drawn statically (live buttons darken while held, no movement). */
export function PressedGem({ tone, children, finish }) {
  const [w, setW] = useState(0);
  return <View testID="rp-pressed" onLayout={e => setW(Math.round(e.nativeEvent.layout.width))} style={[btn, { borderRadius: 12, overflow: 'hidden' }]}>
    {w > 0 && <GemFace tone={tone} width={w} height={52} pressed finish={finish} />}{children}</View>;
}
