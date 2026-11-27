import { StyleSheet, Text, View } from 'react-native';
import type { LobbyRoom } from '@boardgame/shared';
import { ActionButton } from './ActionButton';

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
  if (room.hostId !== playerId) return null;
  const seats = room.seatRequests ?? [];
  const chips = onResolveRebuy ? (room.rebuyRequests ?? []).filter(r => r.playerId !== playerId) : [];
  return <View testID="approval-panel" style={styles.panel}>
    {seats.length === 0 && chips.length === 0 && <Text style={styles.empty}>기다리는 요청이 없어요.</Text>}
    {seats.map(r => <View key={r.id} testID="seat-request" style={styles.request}>
      <Text numberOfLines={3} style={styles.text}>{r.nickname} · {r.seat + 1}번 자리{r.kind === 'resit' ? ' · 재착석' : ''} · 보유 {n(r.stack)}칩
        {r.extraChips ? `\n바이인 ${n(r.stack + r.extraChips)}칩 (추가 +${n(r.extraChips)}) · 승인하면 자리와 칩이 함께 반영` : ''}</Text>
      <View style={styles.actions}>
        <View style={styles.grow}><ActionButton compact secondary title="거절" disabled={!connected} onPress={() => onResolveSeat(r.id, false)} /></View>
        <View style={styles.grow}><ActionButton compact title="승인" disabled={!connected} onPress={() => onResolveSeat(r.id, true)} /></View>
      </View>
    </View>)}
    {/* Plain chip requests; buy-in chips sent with a seat are part of the seat row above. */}
    {chips.map(r => <View key={r.id} testID="rebuy-request" style={styles.request}>
      <Text numberOfLines={3} style={styles.text}>{r.nickname} · 칩 추가 요청{'\n'}보유 {n(r.stack)}{r.pendingChips > 0 ? ` (+${n(r.pendingChips)} 대기)` : ''} · 요청 +{n(r.amount)} · 승인 후 {n(r.expectedStack)}</Text>
      <View style={styles.actions}>
        <View style={styles.grow}><ActionButton compact secondary title="거절" disabled={!connected} onPress={() => onResolveRebuy!(r.id, false)} /></View>
        <View style={styles.grow}><ActionButton compact title="칩 지급 승인" disabled={!connected} onPress={() => onResolveRebuy!(r.id, true)} /></View>
      </View>
    </View>)}
  </View>;
}
const styles = StyleSheet.create({
  panel: { gap: 8 },
  empty: { color: '#A8B6AD', fontSize: 12 },
  request: { backgroundColor: '#24392C', borderRadius: 14, padding: 8, gap: 6 },
  text: { color: '#FAF6E9', fontSize: 13, lineHeight: 19 },
  actions: { flexDirection: 'row', gap: 8 },
  grow: { flex: 1 },
});
