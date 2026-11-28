import { useEffect, useRef } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import type { LobbyRoom } from '@boardgame/shared';

// One physical seat drawn on the table. A press only asks the parent to open the buy-in sheet;
// the server alone assigns seats.

export interface SeatInfo { seat: number; label: string; detail: string; occupied: boolean; reserved: boolean; mine: boolean }

export function seatInfo(room: LobbyRoom, seat: number, playerId: string | null): SeatInfo {
  const player = room.players.find(p => p.seat === seat);
  const request = room.seatRequests?.find(r => r.seat === seat);
  if (player) {
    const presence = player.standingUp ? (player.connected ? '이번 판 후 일어남' : '이번 판 후 자리 해제')
      : !player.connected ? (player.seatHeldUntil ? '연결 끊김 · 자리 보존 중' : '재접속 대기 중')
      : room.holdem && room.holdem.street !== 'complete' && !room.holdem.players.some(p => p.id === player.id) ? '다음 판 참여' : '착석';
    return { seat, label: `${player.nickname}${player.id === playerId ? ' (나)' : ''}`, detail: `${room.hostId === player.id ? '방장 · ' : ''}${presence}`,
      occupied: true, reserved: false, mine: player.id === playerId };
  }
  if (request) return { seat, label: `${request.nickname} 요청 중`, detail: '승인 대기 · 예약됨', occupied: false, reserved: true, mine: request.playerId === playerId };
  return { seat, label: '빈자리', detail: '', occupied: false, reserved: false, mine: false };
}

interface Props {
  info: SeatInfo;
  /** The viewer may press this empty seat now. */
  pickable: boolean;
  /** Gentle pulse for seats that can be taken while a hand is running. */
  blink?: boolean;
  width: number;
  stack?: number;
  onPress: (seat: number) => void;
  /** FT-FEAT-011: an occupied seat opens the reaction menu (your own: emotions, someone else's: throws). */
  onPressOccupied?: () => void;
}

export function TableSeat({ info, pickable, blink, width, stack, onPress, onPressOccupied }: Props) {
  const opacity = useRef(new Animated.Value(1)).current;
  const pulse = !!blink && pickable;
  useEffect(() => {
    if (!pulse) { opacity.setValue(1); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(opacity, { toValue: 0.45, duration: 900, useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(opacity, { toValue: 1, duration: 900, useNativeDriver: Platform.OS !== 'web' }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulse, opacity]);
  const empty = !info.occupied && !info.reserved;
  const enabled = empty && pickable;
  const touch = !empty && info.occupied && !!onPressOccupied;
  return <Animated.View style={{ opacity, width }}>
    <Pressable testID={empty ? 'table-empty-seat' : 'table-seat'} android_disableSound accessibilityRole="button"
      accessibilityLabel={`${info.seat + 1}번 자리 ${info.label}`} accessibilityHint={enabled ? '눌러서 바이인 금액을 고르고 앉기' : undefined}
      accessibilityState={{ disabled: !enabled && !touch }} disabled={!enabled && !touch} onPress={() => touch ? onPressOccupied!() : onPress(info.seat)}
      style={[styles.seat, empty && styles.empty, enabled && styles.open, info.reserved && styles.reserved, info.mine && styles.mine]}>
      <View style={styles.number}><Text style={styles.numberText}>{info.seat + 1}</Text></View>
      {!empty && <View style={styles.info}>
        <Text numberOfLines={1} style={styles.name}>{info.label}</Text>
        <Text numberOfLines={1} style={styles.detail}>{stack !== undefined && info.occupied ? `${stack.toLocaleString()} · ` : ''}{info.detail}</Text>
      </View>}
      {empty && enabled && <Text numberOfLines={1} style={styles.cta}>앉기</Text>}
    </Pressable>
  </Animated.View>;
}
const styles = StyleSheet.create({
  seat: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#1A2B22', paddingVertical: 4, paddingHorizontal: 5, borderRadius: 14, borderWidth: 1, borderColor: '#2E463A' },
  empty: { backgroundColor: '#13221B', justifyContent: 'center' },
  open: { borderColor: '#D5BD7F', borderStyle: 'dashed', backgroundColor: '#1B2C21' },
  reserved: { borderColor: '#6D8A6E' },
  mine: { borderColor: '#DDC88F', borderWidth: 2 },
  number: { backgroundColor: '#344B37', height: 22, width: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  numberText: { color: '#DFCCA0', fontWeight: '700', fontSize: 11 },
  info: { flex: 1, minWidth: 0 },
  name: { color: '#FAF6E9', fontSize: 11, fontWeight: '600' },
  detail: { color: '#A8B6AD', fontSize: 9, marginTop: 1 },
  cta: { color: '#D5BD7F', fontSize: 11, fontWeight: '700' },
});
