import { Image, Text, View, useWindowDimensions } from 'react-native';
import { useState } from 'react';
import type { LobbyRoom } from '@boardgame/shared';
import { canPickSeat, seatCountOf, viewerSeat } from '../services/participation';
import { seatRing } from '../services/tableLayout';
import { seatInfo, TableSeat } from './TableSeat';
import { EmptySeatPanel, PlayerPanel } from './PlayerPanel';
import { animalFor, panelMetrics } from '../services/playerPanel';
import { tableSkinFor } from '../design/tableSkins';

interface Props { room: LobbyRoom; playerId: string | null; connected: boolean; onPick: (seat: number) => void }

export function TableSeatMap({ room, playerId, connected, onPick }: Props) {
  const [width, setWidth] = useState(0);
  const { height: viewport } = useWindowDimensions();
  const skin = tableSkinFor(room.game);
  const mine = viewerSeat(room, playerId);
  const count = seatCountOf(room);
  const seats = seatRing(count, mine);
  if (mine !== null) seats.push(mine);
  const anchors = [...skin.ring, skin.bottom];
  // Keep the rail spacing on short screens. The lobby scrolls above its fixed footer.
  const height = Math.max(600, Math.min(610, viewport - 250));
  const imageWidth = Math.min(width, height * skin.asset.aspectRatio);
  const base = panelMetrics(imageWidth);
  const targetWidth = Math.max(44, base.width);
  const metrics = { ...base, width: targetWidth };
  const pickable = canPickSeat(room, playerId, connected);
  return <View testID="table-seat-map" style={{ height }} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
    <Image testID="lobby-table-art" source={skin.asset.source} resizeMode="contain"
      accessibilityIgnoresInvertColors style={{ position: 'absolute', left: (width - imageWidth) / 2, width: imageWidth, height }} />
    {width > 0 && seats.map((seat, index) => {
      const [x, y] = mine !== null && seat === mine ? skin.bottom : anchors[index];
      const center = (width - imageWidth) / 2 + x * imageWidth;
      const left = Math.min(width - targetWidth, Math.max(0, center - targetWidth / 2));
      const info = seatInfo(room, seat, playerId);
      const occupant = room.players.find(p => p.seat === seat);
      const panel = occupant
        ? <PlayerPanel decorative name={occupant.nickname} stack={(occupant.stack ?? 0).toLocaleString()}
            metrics={metrics} animal={animalFor(occupant.id)} host={room.hostId === occupant.id}
            state={{ connected: occupant.connected, held: !!occupant.seatHeldUntil, standingUp: occupant.standingUp, note: info.detail }} />
        : <EmptySeatPanel decorative metrics={metrics} kind={info.reserved ? 'pending' : pickable ? 'open' : 'idle'} />;
      return <View key={seat} style={{ position: 'absolute', left, top: height * (0.06 + 0.88 * y) - 22 }}>
        <TableSeat variant="table" info={info} pickable={pickable} width={targetWidth} onPress={onPick} panel={panel} />
        {/* 7-3 (FT-BUG-035): no separate state line under the seat (it was drawn at a fixed 44 px over taller panels). The
            panel's status row shows the state (착석 / 자리 보존 / 연결 끊김), an own pending seat shows "승인 대기" on its ring,
            and the seat button's accessible name carries the full text. */}
      </View>;
    })}
  </View>;
}
