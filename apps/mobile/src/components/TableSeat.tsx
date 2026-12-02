import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import type { LobbyRoom } from '@boardgame/shared';
import { useReducedMotion } from '../hooks/useReducedMotion';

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
  /** 6-3 in-game table look (round empty seat, compact panel). The lobby seat map keeps the default look. */
  variant?: 'grid' | 'table';
  /** 6-4-1 (FT-UI-022): draw this instead of the table-variant look (empty seat ring / player panel). Press, labels and pulse are unchanged. */
  panel?: ReactNode;
}

export function TableSeat({ info, pickable, blink, width, stack, onPress, onPressOccupied, variant = 'grid', panel }: Props) {
  const opacity = useRef(new Animated.Value(1)).current;
  // Reduce Motion: no blinking; the open seat keeps its static dashed gold ring.
  const reduced = useReducedMotion();
  const pulse = !!blink && pickable && !reduced;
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
  const table = variant === 'table';
  return <Animated.View style={{ opacity, width }}>
    <Pressable testID={empty ? 'table-empty-seat' : 'table-seat'} android_disableSound accessibilityRole="button"
      accessibilityLabel={`${info.seat + 1}번 자리 ${info.label}`} accessibilityHint={enabled ? '눌러서 바이인 금액을 고르고 앉기' : undefined}
      accessibilityState={{ disabled: !enabled && !touch }} disabled={!enabled && !touch} onPress={() => touch ? onPressOccupied!() : onPress(info.seat)}
      style={panel ? t.custom : table ? [t.seat, empty ? [t.empty, { height: width, borderRadius: width / 2 }] : t.panel, enabled && t.open, info.reserved && t.reserved, info.mine && t.mine]
        : [styles.seat, empty && styles.empty, enabled && styles.open, info.reserved && styles.reserved, info.mine && styles.mine]}>
      {panel}
      {!panel && (!table || empty) && <View style={table ? t.number : styles.number}><Text style={table ? t.numberText : styles.numberText}>{info.seat + 1}</Text></View>}
      {!panel && !empty && <View style={table ? t.info : styles.info}>
        <Text numberOfLines={1} style={table ? t.name : styles.name}>{info.label}</Text>
        <Text numberOfLines={1} style={table ? t.detail : styles.detail}>{stack !== undefined && info.occupied ? `${stack.toLocaleString()} · ` : ''}{info.detail}</Text>
      </View>}
      {!panel && empty && enabled && <Text numberOfLines={1} style={table ? t.cta : styles.cta}>앉기</Text>}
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
// In-game table look (6-3): matches the seat panels drawn on the table artwork.
const t = StyleSheet.create({
  seat: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  custom: { minHeight: 44, alignItems: 'center' },
  empty: { backgroundColor: 'rgba(9,12,11,0.62)', borderWidth: 1, borderColor: 'rgba(110,104,90,0.55)', gap: 0 },
  panel: { backgroundColor: 'rgba(9,12,11,0.86)', borderRadius: 8, borderWidth: 1, borderColor: 'rgba(110,104,90,0.45)', paddingHorizontal: 5, paddingVertical: 4 },
  open: { borderColor: '#C9A75A', borderStyle: 'dashed' },
  reserved: { borderColor: 'rgba(185,146,74,0.6)' },
  mine: { borderColor: '#E3C98A', borderWidth: 1.5 },
  number: { alignItems: 'center', justifyContent: 'center' },
  numberText: { color: '#C9A75A', fontWeight: '600', fontSize: 12, lineHeight: 15 },
  info: { alignItems: 'center', maxWidth: '100%' },
  name: { color: '#F4F0E6', fontSize: 11, fontWeight: '500' },
  detail: { color: '#9CA7A3', fontSize: 9, marginTop: 1 },
  cta: { color: '#E3C98A', fontSize: 9, fontWeight: '600', lineHeight: 11 },
});
