import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { HoldemView, PokerAction } from '@boardgame/shared';
import { chipLabel, raiseKind, streetBet } from '../services/betting';
import { GemSurface } from '../design/GemSurface';
import { GEM_LOOKS, type GemTone } from '../design/actionFinish';
import { font } from '../design/tokens';
import { CALL_NOTICE_MS, useCallNoticeOnce } from '../hooks/useCallNotice';

// Bottom action bar for a player dealt into the running hand. Labels follow the server's legal
// actions on this player's turn (immediate actions). Off turn, FOLD and CALL become server-side
// reservations: tap to reserve, tap again to cancel; fold and call replace each other; no raise.
// 6-4-4: gem finish (GemSurface). 6-4-3: while the raise sheet is open the third button confirms the amount.

export type PreActionKind = 'fold' | 'call';
interface Props {
  hand: HoldemView; playerId: string | null; connected: boolean; inBB: boolean;
  /** The viewer's reservation for this hand (server state). */
  preAction: PreActionKind | null;
  onAct: (action: PokerAction) => void;
  onOpenRaise: () => void;
  onPreAction: (action: PreActionKind | null) => void;
  /** Raise sheet open: the third button confirms this street total (`amount` null = not a valid amount yet). */
  raise?: { amount: number | null; onConfirm: () => void } | null;
}
// FT-UI-018 (6-4-6): shown once per device, for 5 s, on the first unconditional call reservation (overlay, never moves the table).
export const CALL_NOTICE = '상대가 레이즈해도 자동으로 콜합니다.';

const TONES: GemTone[] = ['fold', 'call', 'raise', 'allIn'];
/** Label ink per gem tone (contrast measured on the rendered gem: ≥ 4.5 in every enabled state). */
const ink = Object.fromEntries(TONES.map(t => { const k = GEM_LOOKS[t].ink;
  return [t, { color: k.color, textShadowColor: k.shadow, textShadowOffset: { width: 0, height: k.shadowY }, textShadowRadius: t === 'raise' ? 0 : 2 }]; })) as Record<GemTone, object>;
const sub = Object.fromEntries(TONES.map(t => [t, { color: GEM_LOOKS[t].sub }])) as Record<GemTone, object>;

export function actionBarState(hand: HoldemView, playerId: string | null) {
  const me = hand.players.find(p => p.id === playerId);
  const legal = hand.legal;
  const active = !!me && !me.folded && me.stack > 0 && hand.street !== 'complete' && !hand.runout;
  const owed = me ? Math.max(0, streetBet(hand) - me.roundBet) : 0;
  return { me, legal, active, myTurn: !!legal, owed: me ? Math.min(owed, me.stack) : 0, kind: raiseKind(hand) };
}

export function ActionBar({ hand, playerId, connected, inBB, preAction, onAct, onOpenRaise, onPreAction, raise }: Props) {
  const { legal, active, myTurn, owed, kind } = actionBarState(hand, playerId);
  const [notice, setNotice] = useState(false);
  const callNotice = useCallNoticeOnce();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const chips = (v: number) => chipLabel(v, hand.bigBlind, inBB);
  const raiseLabel = kind === 'bet' ? '베팅' : '레이즈';
  function reserve(action: PreActionKind) {
    if (preAction === action) { onPreAction(null); setNotice(false); return; }
    onPreAction(action);
    if (action === 'call' && callNotice.first) { callNotice.markSeen(); setNotice(true); clearTimeout(timer.current); timer.current = setTimeout(() => setNotice(false), CALL_NOTICE_MS); }
    else setNotice(false);
  }
  if (myTurn && legal) {
    const raiseDisabled = !connected || (!legal.canRaise && !legal.canAllIn);
    return <View testID="web-game-actions" style={styles.row}>
      <GemSurface tone="fold" disabled={!connected} style={styles.action} onPress={() => onAct('fold')}><Text style={[styles.text, ink.fold]}>폴드</Text></GemSurface>
      <GemSurface tone="call" disabled={!connected} style={styles.action} onPress={() => onAct(legal.canCheck ? 'check' : 'call')}>
        <Text style={[styles.text, ink.call]}>{legal.canCheck ? '체크' : '콜'}</Text>{!legal.canCheck && <Text style={[styles.amount, sub.call]}>{chips(legal.callAmount)}</Text>}</GemSurface>
      {/* Sheet open: the third button confirms the chosen total. Raising closed: it becomes ALL-IN (all-in tone). */}
      {raise && legal.canRaise
        ? <GemSurface testID="raise-confirm" tone="raise" accessibilityLabel={raise.amount !== null ? `${raiseLabel} ${chips(raise.amount)} 확정` : `${raiseLabel} 확정`}
            disabled={!connected || raise.amount === null} style={styles.action} onPress={raise.onConfirm}>
            <Text style={[styles.text, ink.raise]}>{raiseLabel}</Text><Text style={[styles.amount, sub.raise]}>{raise.amount !== null ? chips(raise.amount) : '금액 확인'}</Text></GemSurface>
        : <GemSurface tone={legal.canRaise ? 'raise' : 'allIn'} accessibilityLabel={`${raiseLabel} 금액 선택`} disabled={raiseDisabled} style={styles.action} onPress={onOpenRaise}>
            <Text style={[styles.text, legal.canRaise ? ink.raise : ink.allIn]}>{legal.canRaise ? raiseLabel : '올인'}</Text></GemSurface>}
    </View>;
  }
  // Off turn: reservations (or everything disabled when this player can no longer act).
  const can = active && connected;
  const callLabel = owed > 0 ? '콜' : '체크';
  return <View style={styles.wrap}>
    {notice && <Text testID="pre-action-notice" accessibilityLiveRegion="polite" pointerEvents="none" style={styles.notice}>{CALL_NOTICE}</Text>}
    <View testID="web-game-preactions" style={styles.row}>
      <GemSurface tone="fold" accessibilityLabel={preAction === 'fold' ? '폴드 예약 취소' : '폴드 예약'} accessibilityState={{ selected: preAction === 'fold', disabled: !can }}
        disabled={!can} selected={preAction === 'fold'} style={styles.action} onPress={() => reserve('fold')}>
        <Text style={[styles.text, ink.fold]}>폴드</Text><Text style={[styles.amount, sub.fold]}>{preAction === 'fold' ? '예약됨 ✓' : '예약'}</Text></GemSurface>
      <GemSurface tone="call" accessibilityLabel={preAction === 'call' ? '콜 예약 취소' : '콜 예약'} accessibilityState={{ selected: preAction === 'call', disabled: !can }}
        disabled={!can} selected={preAction === 'call'} style={styles.action} onPress={() => reserve('call')}>
        <Text style={[styles.text, ink.call]}>{callLabel}{owed > 0 ? ` ${chips(owed)}` : ''}</Text><Text numberOfLines={1} style={[styles.amount, sub.call]}>{preAction === 'call' ? '무조건 예약 ✓' : '무조건 예약'}</Text></GemSurface>
      <GemSurface tone="raise" accessibilityLabel={`${raiseLabel} (내 차례에만)`} disabled style={styles.action} onPress={() => {}}>
        <Text style={[styles.text, ink.raise]}>{raiseLabel}</Text></GemSurface>
    </View>
  </View>;
}
const styles = StyleSheet.create({
  wrap: { position: 'relative' },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'space-between' },
  // 6-5-1 shared face (square, thin champagne border, restrained gradient); pressed = darker only. Reserved = GemSurface's static
  // champagne ring (drawn inside the same box, so the button never changes size).
  action: { flex: 1, height: 52, justifyContent: 'center', alignItems: 'center' },
  text: { fontSize: 15, lineHeight: 19, ...font('semibold'), textAlign: 'center' },
  amount: { fontSize: 11, lineHeight: 14, marginTop: 1, ...font('medium'), fontVariant: ['tabular-nums'], textAlign: 'center' },
  // Floats above the bar (no layout shift, ignores touches) so it never moves or blocks the table.
  notice: { position: 'absolute', left: 0, right: 0, bottom: 60, zIndex: 5, color: '#17130B', backgroundColor: '#E3C98A', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, fontSize: 12, overflow: 'hidden' },
});
