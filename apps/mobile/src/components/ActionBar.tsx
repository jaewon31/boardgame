import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { HoldemView, PokerAction } from '@boardgame/shared';
import { chipLabel, raiseKind, streetBet } from '../services/betting';
import { ActionSurface } from '../design/components';
import { buttonInk, font } from '../design/tokens';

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
      <ActionSurface tone="fold" disabled={!connected} style={styles.action} onPress={() => onAct('fold')}><Text style={styles.text}>폴드</Text></ActionSurface>
      <ActionSurface tone="call" disabled={!connected} style={styles.action} onPress={() => onAct(legal.canCheck ? 'check' : 'call')}><Text style={styles.text}>{legal.canCheck ? '체크' : '콜'}</Text>{!legal.canCheck && <Text style={styles.amount}>{chips(legal.callAmount)}</Text>}</ActionSurface>
      {/* Raising closed: the third button becomes ALL-IN (same finish, all-in tone). */}
      <ActionSurface tone={legal.canRaise ? 'raise' : 'allIn'} accessibilityLabel={`${raiseLabel} 금액 선택`} disabled={raiseDisabled} style={styles.action} onPress={onOpenRaise}><Text style={[styles.text, legal.canRaise && styles.raiseText]}>{legal.canRaise ? raiseLabel : '올인'}</Text></ActionSurface>
    </View>;
  }
  // Off turn: reservations (or everything disabled when this player can no longer act).
  const can = active && connected;
  const callLabel = owed > 0 ? '콜' : '체크';
  return <View style={styles.wrap}>
    {notice && <Text testID="pre-action-notice" accessibilityLiveRegion="polite" pointerEvents="none" style={styles.notice}>{CALL_NOTICE}</Text>}
    <View testID="web-game-preactions" style={styles.row}>
      <ActionSurface tone="fold" accessibilityLabel={preAction === 'fold' ? '폴드 예약 취소' : '폴드 예약'} accessibilityState={{ selected: preAction === 'fold', disabled: !can }}
        disabled={!can} selected={preAction === 'fold'} style={[styles.action, preAction === 'fold' && styles.reserved]} onPress={() => reserve('fold')}>
        <Text style={styles.text}>폴드</Text><Text style={styles.amount}>{preAction === 'fold' ? '예약됨 ✓' : '예약'}</Text></ActionSurface>
      <ActionSurface tone="call" accessibilityLabel={preAction === 'call' ? '콜 예약 취소' : '콜 예약'} accessibilityState={{ selected: preAction === 'call', disabled: !can }}
        disabled={!can} selected={preAction === 'call'} style={[styles.action, preAction === 'call' && styles.reserved]} onPress={() => reserve('call')}>
        <Text style={styles.text}>{callLabel}{owed > 0 ? ` ${chips(owed)}` : ''}</Text><Text style={styles.amount}>{preAction === 'call' ? '무조건 콜 예약됨 ✓' : '무조건 콜 예약'}</Text></ActionSurface>
      <ActionSurface tone="raise" accessibilityLabel={`${raiseLabel} (내 차례에만)`} disabled style={styles.action} onPress={() => {}}>
        <Text style={[styles.text, styles.raiseText]}>{raiseLabel}</Text></ActionSurface>
    </View>
  </View>;
}
const styles = StyleSheet.create({
  wrap: { position: 'relative' },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'space-between' },
  // 6-3-1: shared button finish (ActionSurface): multi-stop gradient, sheen, inner highlight edge, base shade, pressed sink.
  action: { flex: 1, height: 52, justifyContent: 'center', alignItems: 'center' },
  reserved: { borderColor: '#E3C98A', borderWidth: 2 },
  text: { fontSize: 15, lineHeight: 19, ...font('semibold'), ...buttonInk.light }, raiseText: buttonInk.dark,
  amount: { fontSize: 11, lineHeight: 14, marginTop: 1, ...font('medium'), fontVariant: ['tabular-nums'], ...buttonInk.light, color: 'rgba(251,248,241,0.88)' },
  // Floats above the bar (no layout shift, ignores touches) so it never moves or blocks the table.
  notice: { position: 'absolute', left: 0, right: 0, bottom: 60, zIndex: 5, color: '#17130B', backgroundColor: '#E3C98A', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, fontSize: 12, overflow: 'hidden' },
});
