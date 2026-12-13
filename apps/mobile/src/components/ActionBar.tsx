import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { HoldemView, PokerAction } from '@boardgame/shared';
import { chipLabel, raiseKind, streetBet } from '../services/betting';
import { GemSurface } from '../design/GemSurface';
import { ACTION_MATTE, type ActionMatteTone } from '../design/actionFinish';
import { font } from '../design/tokens';
import { CALL_NOTICE_MS, useCallNoticeOnce } from '../hooks/useCallNotice';

// Bottom action bar for a player dealt into the running hand. Labels follow the server's legal
// actions on this player's turn (immediate actions). Off turn, FOLD and CALL become server-side
// reservations: tap to reserve, tap again to cancel; fold and call replace each other; no raise.
// 7-5 PLAY-02: with nothing to call the middle button reserves a CHECK only (the server cancels it on a bet or raise);
// with chips to call it reserves the unconditional CALL. The two are labelled apart.
// 6-4-4: gem finish (GemSurface). 6-4-3: while the raise sheet is open the third button confirms the amount.
// 8-1 (FT-ANIM-017): executing fold / check / call / the raise confirmation keeps only its game sound (clickSound off);
// opening the raise sheet and every reservation / cancel play the UI click.

/** 7-5 R1: `callAny` is the explicit unconditional call; this app never sends the legacy `call` (check-only on newer servers). */
export type PreActionKind = 'fold' | 'callAny' | 'check';
interface Props {
  hand: HoldemView; playerId: string | null; connected: boolean; inBB: boolean;
  /** The viewer's reservation for this hand (server state). */
  preAction: PreActionKind | null;
  /** The server takes check-only reservations (7-5). Older servers: the check reservation stays unavailable. */
  checkReservation?: boolean;
  /** The server takes explicit unconditional-call reservations (7-5 R1). Older servers: unavailable (no CALL fallback). */
  callAnyReservation?: boolean;
  onAct: (action: PokerAction) => void;
  onOpenRaise: () => void;
  onPreAction: (action: PreActionKind | null) => void;
  /** Raise sheet open: the third button confirms this street total (`amount` null = not a valid amount yet). */
  raise?: { amount: number | null; onConfirm: () => void } | null;
}
// FT-UI-018 (6-4-6): shown once per device, for 5 s, on the first unconditional call reservation (overlay, never moves the table).
export const CALL_NOTICE = '상대가 레이즈해도 자동으로 콜합니다.';

const ink = (tone: ActionMatteTone, disabled = false) => ({ color: ACTION_MATTE[disabled ? 'disabled' : tone].ink });

export function actionBarState(hand: HoldemView, playerId: string | null) {
  const me = hand.players.find(p => p.id === playerId);
  const legal = hand.legal;
  const active = !!me && !me.folded && me.stack > 0 && hand.street !== 'complete' && !hand.runout;
  const owed = me ? Math.max(0, streetBet(hand) - me.roundBet) : 0;
  return { me, legal, active, myTurn: !!legal, owed: me ? Math.min(owed, me.stack) : 0, kind: raiseKind(hand) };
}

export function ActionBar({ hand, playerId, connected, inBB, preAction, checkReservation = true, callAnyReservation = true, onAct, onOpenRaise, onPreAction, raise }: Props) {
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
    if (action === 'callAny' && callNotice.first) { callNotice.markSeen(); setNotice(true); clearTimeout(timer.current); timer.current = setTimeout(() => setNotice(false), CALL_NOTICE_MS); }
    else setNotice(false);
  }
  if (myTurn && legal) {
    const raiseDisabled = !connected || (!legal.canRaise && !legal.canAllIn);
    return <View testID="web-game-actions" style={styles.row}>
      <GemSurface clickSound={false} actionMatte="fold" tone="fold" disabled={!connected} style={styles.action} onPress={() => onAct('fold')}><Text style={[styles.text, ink("fold", !connected)]}>폴드</Text></GemSurface>
      <GemSurface clickSound={false} actionMatte="call" tone="call" disabled={!connected} style={styles.action} onPress={() => onAct(legal.canCheck ? 'check' : 'call')}>
        <Text style={[styles.text, ink("call", !connected)]}>{legal.canCheck ? '체크' : '콜'}</Text>{!legal.canCheck && <Text style={[styles.amount, ink("call", !connected)]}>{chips(legal.callAmount)}</Text>}</GemSurface>
      {/* Sheet open: the third button confirms the chosen total. Raising closed: it becomes ALL-IN (all-in tone). */}
      {raise && legal.canRaise
        ? <GemSurface clickSound={false} testID="raise-confirm" actionMatte="raise" tone="raise" accessibilityLabel={raise.amount !== null ? `${raiseLabel} ${chips(raise.amount)} 확정` : `${raiseLabel} 확정`}
            disabled={!connected || raise.amount === null} style={styles.action} onPress={raise.onConfirm}>
            <Text style={[styles.text, ink("raise", !connected || raise.amount === null)]}>{raiseLabel}</Text><Text style={[styles.amount, ink("raise", !connected || raise.amount === null)]}>{raise.amount !== null ? chips(raise.amount) : '금액 확인'}</Text></GemSurface>
        : <GemSurface actionMatte={legal.canRaise ? "raise" : "allIn"} tone={legal.canRaise ? 'raise' : 'allIn'} accessibilityLabel={`${raiseLabel} 금액 선택`} disabled={raiseDisabled} style={styles.action} onPress={onOpenRaise}>
            <Text style={[styles.text, ink(legal.canRaise ? "raise" : "allIn", raiseDisabled)]}>{legal.canRaise ? raiseLabel : '올인'}</Text></GemSurface>}
    </View>;
  }
  // Off turn: reservations (or everything disabled when this player can no longer act).
  const can = active && connected;
  // Nothing to call: CHECK reservation (check only). Chips to call: unconditional CALL reservation.
  const middle: PreActionKind = owed > 0 ? 'callAny' : 'check';
  const canMiddle = can && (middle === 'callAny' ? callAnyReservation : checkReservation);
  const middleOn = preAction === middle;
  return <View style={styles.wrap}>
    {notice && <Text testID="pre-action-notice" accessibilityLiveRegion="polite" pointerEvents="none" style={styles.notice}>{CALL_NOTICE}</Text>}
    <View testID="web-game-preactions" style={styles.row}>
      <GemSurface actionMatte="fold" tone="fold" accessibilityLabel={preAction === 'fold' ? '폴드 예약 취소' : '폴드 예약'} accessibilityState={{ selected: preAction === 'fold', disabled: !can }}
        disabled={!can} selected={preAction === 'fold'} style={styles.action} onPress={() => reserve('fold')}>
        <Text style={[styles.text, ink("fold", !can)]}>폴드</Text><Text style={[styles.amount, ink("fold", !can)]}>{preAction === 'fold' ? '예약 ✓' : '예약'}</Text></GemSurface>
      {middle === 'callAny'
        ? <GemSurface actionMatte="call" tone="call" accessibilityLabel={middleOn ? '콜 예약 취소' : '콜 예약'} accessibilityState={{ selected: middleOn, disabled: !canMiddle }}
            disabled={!canMiddle} selected={middleOn} style={styles.action} onPress={() => reserve('callAny')}>
            <Text style={[styles.text, ink("call", !canMiddle)]}>콜 {chips(owed)}</Text><Text numberOfLines={1} style={[styles.amount, ink("call", !canMiddle)]}>{middleOn ? '무조건 ✓' : '무조건'}</Text></GemSurface>
        : <GemSurface actionMatte="call" tone="call" accessibilityLabel={middleOn ? '체크 예약 취소' : '체크 예약'} accessibilityState={{ selected: middleOn, disabled: !canMiddle }}
            disabled={!canMiddle} selected={middleOn} style={styles.action} onPress={() => reserve('check')}>
            <Text style={[styles.text, ink("call", !canMiddle)]}>체크</Text><Text numberOfLines={1} style={[styles.amount, ink("call", !canMiddle)]}>{middleOn ? '예약 ✓' : '예약'}</Text></GemSurface>}
      <GemSurface actionMatte="raise" tone="raise" accessibilityLabel={`${raiseLabel} (내 차례에만)`} disabled style={styles.action} onPress={() => {}}>
        <Text style={[styles.text, ink("raise", true)]}>{raiseLabel}</Text></GemSurface>
    </View>
  </View>;
}
const styles = StyleSheet.create({
  wrap: { position: 'relative' },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'space-between' },
  // Approved Matte action face; pressed darkens in place. Reserved = the static
  // champagne ring (drawn inside the same box, so the button never changes size).
  action: { flex: 1, height: 52, justifyContent: 'center', alignItems: 'center' },
  text: { fontSize: 15, lineHeight: 19, ...font('semibold'), textAlign: 'center' },
  amount: { fontSize: 11, lineHeight: 14, marginTop: 1, ...font('medium'), fontVariant: ['tabular-nums'], textAlign: 'center' },
  // Floats above the bar (no layout shift, ignores touches) so it never moves or blocks the table.
  notice: { position: 'absolute', left: 0, right: 0, bottom: 60, zIndex: 5, color: '#17130B', backgroundColor: '#E3C98A', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, fontSize: 12, overflow: 'hidden' },
});
