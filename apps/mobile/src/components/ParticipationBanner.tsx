import { StyleSheet, Text, View } from 'react-native';
import { font } from '../design/tokens';
import type { LobbyRoom } from '@boardgame/shared';
import { participation } from '../services/participation';
import { TableButton } from '../design/TableButton';

// One-line participation state (can sit / waiting approval / rejected / next hand / spectating /
// reconnect and held seat). Only the viewer's own state; the table shows everyone else's.

interface Props { room: LobbyRoom; playerId: string | null; connected: boolean; onCancelSeat: () => void; compact?: boolean }
export function ParticipationBanner({ room, playerId, connected, onCancelSeat, compact }: Props) {
  const state = participation(room, playerId, connected);
  // While playing nothing needs saying in the game strip.
  if (compact && state.kind === 'playing') return null;
  const text = !compact ? state.text
    : state.kind === 'pending' ? `${state.seat! + 1}번 자리 승인 대기${room.holdem?.street !== 'complete' ? ' · 승인되면 다음 판 참여' : ''}`
    : state.kind === 'can-sit' ? `관전 중 · 빈자리를 눌러 ${room.hostId === playerId ? '착석' : '착석 요청'}`
    : state.text;
  return <View testID="participation" accessibilityLabel={`참여 상태 ${state.kind}`} style={styles.row}>
    <Text accessibilityLiveRegion="polite" numberOfLines={compact ? 2 : 3} style={[styles.text, styles.grow, (state.kind === 'rejected') && styles.warn]}>{text}</Text>
    {state.kind === 'pending' && <TableButton matte="secondary" title="착석 요청 취소" disabled={!connected} onPress={onCancelSeat} />}
  </View>;
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  text: { ...font('regular'), color: '#D5BD7F', fontSize: 12, lineHeight: 18 },
  warn: { color: '#F2B9A0' },
  grow: { flex: 1 },
});
