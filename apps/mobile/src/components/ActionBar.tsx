import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { HoldemView, PokerAction } from '@boardgame/shared';
import { chipLabel, raiseKind, streetBet } from '../services/betting';

// Bottom action bar for a player dealt into the running hand. Labels follow the server's legal
// actions on this player's turn (immediate actions). Off turn, FOLD and CALL become server-side
// reservations: tap to reserve, tap again to cancel; fold and call replace each other; no raise.

export type PreActionKind = 'fold' | 'call';
interface Props {
  hand: HoldemView; playerId: string | null; connected: boolean; inBB: boolean;
  /** The viewer's reservation for this hand (server state). */
  preAction: PreActionKind | null;
  onAct: (action: PokerAction) => void;
  onOpenRaise: () => void;
  onPreAction: (action: PreActionKind | null) => void;
}
export const CALL_NOTICE = '무조건 콜 예약: 상대가 더 올려도 자동으로 콜해요. 칩이 모자라면 올인 콜, 낼 칩이 없으면 체크해요.';

export function actionBarState(hand: HoldemView, playerId: string | null) {
  const me = hand.players.find(p => p.id === playerId);
  const legal = hand.legal;
  const active = !!me && !me.folded && me.stack > 0 && hand.street !== 'complete' && !hand.runout;
  const owed = me ? Math.max(0, streetBet(hand) - me.roundBet) : 0;
  return { me, legal, active, myTurn: !!legal, owed: me ? Math.min(owed, me.stack) : 0, kind: raiseKind(hand) };
}

export function ActionBar({ hand, playerId, connected, inBB, preAction, onAct, onOpenRaise, onPreAction }: Props) {
  const { legal, active, myTurn, owed, kind } = actionBarState(hand, playerId);
  const [notice, setNotice] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const chips = (v: number) => chipLabel(v, hand.bigBlind, inBB);
  const raiseLabel = kind === 'bet' ? '베팅' : '레이즈';
  function reserve(action: PreActionKind) {
    if (preAction === action) { onPreAction(null); setNotice(false); return; }
    onPreAction(action);
    if (action === 'call') { setNotice(true); clearTimeout(timer.current); timer.current = setTimeout(() => setNotice(false), 2000); } else setNotice(false);
  }
  if (myTurn && legal) {
    const raiseDisabled = !connected || (!legal.canRaise && !legal.canAllIn);
    return <View testID="web-game-actions" style={styles.row}>
      <Pressable android_disableSound accessibilityRole="button" disabled={!connected} style={[styles.action, styles.fold, !connected && styles.disabled]} onPress={() => onAct('fold')}><Text style={styles.text}>폴드</Text></Pressable>
      <Pressable android_disableSound accessibilityRole="button" disabled={!connected} style={[styles.action, styles.call, !connected && styles.disabled]} onPress={() => onAct(legal.canCheck ? 'check' : 'call')}><Text style={styles.text}>{legal.canCheck ? '체크' : '콜'}</Text>{!legal.canCheck && <Text style={styles.amount}>{chips(legal.callAmount)}</Text>}</Pressable>
      <Pressable android_disableSound accessibilityRole="button" accessibilityLabel={`${raiseLabel} 금액 선택`} disabled={raiseDisabled} style={[styles.action, styles.raise, raiseDisabled && styles.disabled]} onPress={onOpenRaise}><Text style={[styles.text, styles.raiseText]}>{legal.canRaise ? raiseLabel : '올인'}</Text></Pressable>
    </View>;
  }
  // Off turn: reservations (or everything disabled when this player can no longer act).
  const can = active && connected;
  const callLabel = owed > 0 ? '콜' : '체크';
  return <View style={styles.wrap}>
    {notice && <Text testID="pre-action-notice" accessibilityLiveRegion="polite" pointerEvents="none" style={styles.notice}>{CALL_NOTICE}</Text>}
    <View testID="web-game-preactions" style={styles.row}>
      <Pressable android_disableSound accessibilityRole="button" accessibilityLabel={preAction === 'fold' ? '폴드 예약 취소' : '폴드 예약'} accessibilityState={{ selected: preAction === 'fold', disabled: !can }}
        disabled={!can} style={[styles.action, styles.fold, preAction === 'fold' && styles.reserved, !can && styles.disabled]} onPress={() => reserve('fold')}>
        <Text style={styles.text}>폴드</Text><Text style={styles.amount}>{preAction === 'fold' ? '예약됨 ✓' : '예약'}</Text></Pressable>
      <Pressable android_disableSound accessibilityRole="button" accessibilityLabel={preAction === 'call' ? '콜 예약 취소' : '콜 예약'} accessibilityState={{ selected: preAction === 'call', disabled: !can }}
        disabled={!can} style={[styles.action, styles.call, preAction === 'call' && styles.reserved, !can && styles.disabled]} onPress={() => reserve('call')}>
        <Text style={styles.text}>{callLabel}{owed > 0 ? ` ${chips(owed)}` : ''}</Text><Text style={styles.amount}>{preAction === 'call' ? '무조건 콜 예약됨 ✓' : '무조건 콜 예약'}</Text></Pressable>
      <Pressable android_disableSound accessibilityRole="button" accessibilityLabel={`${raiseLabel} (내 차례에만)`} disabled style={[styles.action, styles.raise, styles.disabled]} onPress={() => {}}>
        <Text style={[styles.text, styles.raiseText]}>{raiseLabel}</Text></Pressable>
    </View>
  </View>;
}
const styles = StyleSheet.create({
  wrap: { position: 'relative' },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'space-between' },
  action: { flex: 1, height: 54, borderRadius: 18, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: 'transparent' },
  fold: { backgroundColor: '#172822' }, call: { backgroundColor: '#1C352C' }, raise: { backgroundColor: '#D6FF94' },
  reserved: { borderColor: '#D6FF94', backgroundColor: '#2E4A36' },
  text: { color: '#F3F7F2', fontSize: 15, fontWeight: '700' }, raiseText: { color: '#14251B' }, amount: { color: '#BDD0C6', fontSize: 11, marginTop: 2 },
  disabled: { opacity: .4 },
  // Floats above the bar (no layout shift, ignores touches) so it never moves or blocks the table.
  notice: { position: 'absolute', left: 0, right: 0, bottom: 62, zIndex: 5, color: '#14251B', backgroundColor: '#D6FF94', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, fontSize: 12, overflow: 'hidden' },
});
