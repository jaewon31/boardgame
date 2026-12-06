import { outsideGame } from '../design/outsideGame';
import { font } from '../design/tokens';
import { StyleSheet, Text, View } from 'react-native';
import type { LobbyRoom } from '@boardgame/shared';
import { ApprovalButtons, useDecisionLock } from './ApprovalButtons';

// Host-only list of seat and chip requests. Decisions go to the server, which keeps one decision
// per request (a second tap on an already decided request is refused there).

const n = (value: number) => value.toLocaleString();
/** Requests waiting for this host (seat + chips). Others never see a count. */
export const pendingApprovals = (room: LobbyRoom, playerId: string | null) =>
  room.hostId !== playerId ? 0 : (room.seatRequests?.length ?? 0) + (room.rebuyRequests?.filter(r => r.playerId !== playerId).length ?? 0);

interface Props {
  room: LobbyRoom; playerId: string | null; connected: boolean;
  onResolveSeat: (requestId: string, approve: boolean) => void;
  onResolveRebuy?: (requestId: string, approve: boolean) => void;
}
export function ApprovalPanel({ room, playerId, connected, onResolveSeat, onResolveRebuy }: Props) {
  const host = room.hostId === playerId;
  const seats = host ? room.seatRequests ?? [] : [];
  const chips = host && onResolveRebuy ? (room.rebuyRequests ?? []).filter(r => r.playerId !== playerId) : [];
  // Hook before the host check: the host can change while the menu is open (hook order must not change).
  const { locked, lock } = useDecisionLock([...seats.map(r => r.id), ...chips.map(r => r.id)]);
  if (!host) return null;
  return <View testID="approval-panel" style={styles.panel}>
    {seats.length === 0 && chips.length === 0 && <Text style={styles.empty}>기다리는 요청이 없어요.</Text>}
    {seats.map(r => <View key={r.id} testID="seat-request" style={styles.request}>
      <Text numberOfLines={3} style={styles.text}>{r.nickname} · {r.seat + 1}번 자리{r.kind === 'resit' ? ' · 재착석' : ''} · 보유 {n(r.stack)}칩
        {r.extraChips ? `\n바이인 ${n(r.stack + r.extraChips)}칩 (추가 +${n(r.extraChips)}) · 승인하면 자리와 칩이 함께 반영` : ''}</Text>
      <ApprovalButtons id={r.id} connected={connected} approveTitle="승인" choice={locked[r.id]} onLock={lock} onDecide={approve => onResolveSeat(r.id, approve)} />
    </View>)}
    {/* Plain chip requests; buy-in chips sent with a seat are part of the seat row above. */}
    {chips.map(r => <View key={r.id} testID="rebuy-request" style={styles.request}>
      <Text numberOfLines={3} style={styles.text}>{r.nickname} · 칩 추가 요청{'\n'}보유 {n(r.stack)}{r.pendingChips > 0 ? ` (+${n(r.pendingChips)} 대기)` : ''} · 요청 +{n(r.amount)} · 승인 후 {n(r.expectedStack)}</Text>
      <ApprovalButtons id={r.id} connected={connected} approveTitle="칩 지급 승인" choice={locked[r.id]} onLock={lock} onDecide={approve => onResolveRebuy!(r.id, approve)} />
    </View>)}
  </View>;
}
const styles = StyleSheet.create({
  panel: { gap: 8 },
  empty: { ...font('regular'), color: outsideGame.textMuted, fontSize: 12 },
  request: { backgroundColor: outsideGame.panel, borderRadius: 14, padding: 8, gap: 6 },
  text: { ...font('regular'), color: '#FAF6E9', fontSize: 13, lineHeight: 19 },
});
