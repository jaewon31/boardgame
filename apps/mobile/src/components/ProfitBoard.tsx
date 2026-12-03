import { outsideGame } from '../design/outsideGame';
import { StyleSheet, Text, View } from 'react-native';
import type { LobbyRoom } from '@boardgame/shared';
import { formatNet, profitBoard, profitSupported } from '../services/profit';

// Chip ranking: net = settled stack − paid-in chips (buy-in + rebuys), refreshed when a hand ends.

export function ProfitBoard({ room, playerId }: { room: LobbyRoom; playerId: string | null }) {
  if (!profitSupported(room)) return <Text style={styles.note}>이 서버는 칩 증감 순위표를 지원하지 않아요.</Text>;
  const rows = profitBoard(room);
  return <View testID="profit-board" style={styles.board}>
    {rows.map(row => <View key={row.id} testID="profit-row" accessibilityLabel={`${row.rank ?? '-'}위 ${row.nickname} ${formatNet(row.net)}`} style={[styles.row, row.id === playerId && styles.me]}>
      <Text style={styles.rank}>{row.rank ?? '-'}</Text>
      <Text numberOfLines={1} style={styles.name}>{row.nickname}{row.id === playerId ? ' (나)' : ''}</Text>
      <Text style={[styles.net, row.tone === 'up' && styles.up, row.tone === 'down' && styles.down, row.tone === 'unknown' && styles.unknown]}>{formatNet(row.net)}</Text>
    </View>)}
    <Text style={styles.note}>순수익 = 보유 칩 − 누적 지급 칩(바이인·리바이) · 핸드가 끝날 때 갱신</Text>
    {rows.some(r => r.net === null) && <Text style={styles.note}>집계 불가: 이 기능 이전에 저장된 방이라 지급 기록이 없어요. 방장이 칩을 초기화하면 다시 집계돼요.</Text>}
  </View>;
}
const styles = StyleSheet.create({
  board: { gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, paddingHorizontal: 8, backgroundColor: outsideGame.panel, borderRadius: 10 },
  me: { borderWidth: 1, borderColor: '#DDC88F' },
  rank: { width: 20, color: '#D5BD7F', fontWeight: '700', fontSize: 12, textAlign: 'center' },
  name: { flex: 1, color: '#FAF6E9', fontSize: 13 },
  net: { color: '#C8D2C2', fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  up: { color: '#9BE38B' },
  down: { color: '#FF9C9C' },
  unknown: { color: '#7E9587', fontWeight: '400' },
  note: { color: '#A8B6AD', fontSize: 11, lineHeight: 16 },
});
