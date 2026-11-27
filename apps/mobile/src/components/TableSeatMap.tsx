import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { LobbyRoom } from '@boardgame/shared';
import { canPickSeat, seatCountOf, viewerSeat } from '../services/participation';
import { ringSlots, rowTops, seatRing } from '../services/tableLayout';
import { seatInfo, TableSeat } from './TableSeat';

// Pre-game table: every physical seat around the felt, the viewer's seat at the bottom centre.

interface Props { room: LobbyRoom; playerId: string | null; connected: boolean; onPick: (seat: number) => void }

const ROW = 54;
export function TableSeatMap({ room, playerId, connected, onPick }: Props) {
  const [width, setWidth] = useState(0);
  const count = seatCountOf(room);
  const mine = viewerSeat(room, playerId);
  const slots = ringSlots(seatRing(count, mine));
  const { tops, needed } = rowTops(slots, () => true, ROW, ROW, 0);
  const seatWidth = Math.max(92, Math.min(132, Math.floor(width / 3) - 6));
  const pickable = canPickSeat(room, playerId, connected);
  const stackOf = (seat: number) => room.players.find(p => p.seat === seat)?.stack;
  const height = needed + (mine !== null ? ROW + 8 : 0) + 8;
  return <View testID="table-seat-map" style={[styles.map, { height }]} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
    <View pointerEvents="none" style={[styles.rail, { bottom: mine !== null ? ROW + 2 : 8 }]}><View style={styles.felt}><Text style={styles.brand}>TEXAS HOLD’EM</Text>
      <Text style={styles.capacity}>착석 정원 {room.maxPlayers}명 · 좌석 {count}개</Text></View></View>
    {width > 0 && slots.map(slot => <View key={slot.seat} style={[styles.slot, { left: slot.x * (width - seatWidth), top: 4 + tops[slot.row] }]}>
      <TableSeat info={seatInfo(room, slot.seat, playerId)} pickable={pickable} width={seatWidth} stack={stackOf(slot.seat)} onPress={onPick} />
    </View>)}
    {width > 0 && mine !== null && <View style={[styles.slot, { left: (width - seatWidth) / 2, top: needed + 10 }]}>
      <TableSeat info={seatInfo(room, mine, playerId)} pickable={false} width={seatWidth} stack={stackOf(mine)} onPress={onPick} />
    </View>}
  </View>;
}
const styles = StyleSheet.create({
  map: { position: 'relative', width: '100%', marginVertical: 4 },
  rail: { position: 'absolute', top: 24, left: 34, right: 34, borderRadius: 140, padding: 5, backgroundColor: '#26423A' },
  felt: { flex: 1, borderRadius: 130, backgroundColor: '#1B5545', justifyContent: 'center', alignItems: 'center', gap: 4 },
  brand: { color: '#4C8A74', fontSize: 10, letterSpacing: 2 },
  capacity: { color: '#AACDBD', fontSize: 11 },
  slot: { position: 'absolute', zIndex: 2 },
});
