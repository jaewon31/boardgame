import { StyleSheet, Text, View } from 'react-native';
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
  return <View testID="participation" accessibilityLabel={`참여 상태 ${state.kind}`} style={styles.row}>
    <Text accessibilityLiveRegion="polite" numberOfLines={compact ? 2 : 3} style={[styles.text, styles.grow, (state.kind === 'rejected') && styles.warn]}>{state.text}</Text>
    {state.kind === 'pending' && <TableButton matte="secondary" title="착석 요청 취소" disabled={!connected} onPress={onCancelSeat} />}
  </View>;
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  text: { color: '#D5BD7F', fontSize: 12, lineHeight: 18 },
  warn: { color: '#F2B9A0' },
  grow: { flex: 1 },
});
