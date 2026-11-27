import { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { LobbyRoom } from '@boardgame/shared';
import { shareInvite } from '../services/shareInvite';
import { copyText } from '../services/platformUI';
import { canStandUp, participation } from '../services/participation';
import { ActionButton } from './ActionButton';
import { ApprovalPanel, pendingApprovals } from './ApprovalPanel';
import { ProfitBoard } from './ProfitBoard';
import { RebuyForm, RebuyPanel, rebuySupported, roomRebuyLimit } from './RebuyPanel';

// Left slide menu, independent of the right-hand hand history panel. It opens only when the
// player asks; new requests show a badge on the button instead of a popup over the game.

export interface MenuActions {
  onLeave: () => void;
  onStandUp?: () => void;
  onResolveSeat: (requestId: string, approve: boolean) => void;
  onRequestRebuy?: (amount: number) => void;
  onCancelRebuy?: () => void;
  onResolveRebuy?: (requestId: string, approve: boolean) => void;
}

export function SideMenuButton({ room, playerId, onOpen }: { room: LobbyRoom; playerId: string | null; onOpen: () => void }) {
  const count = pendingApprovals(room, playerId);
  return <Pressable testID="side-menu-toggle" android_disableSound accessibilityRole="button"
    accessibilityLabel={count > 0 ? `메뉴 열기 · 승인 요청 ${count}건` : '메뉴 열기'} onPress={onOpen} style={styles.toggle}>
    <Text style={styles.toggleText}>☰</Text>
    {count > 0 && <View testID="side-menu-badge" style={styles.badge}><Text style={styles.badgeText}>{count > 9 ? '9+' : count}</Text></View>}
  </Pressable>;
}

interface DrawerProps extends MenuActions { room: LobbyRoom; playerId: string | null; connected: boolean; open: boolean; onClose: () => void }
export function SideMenuDrawer({ room, playerId, connected, open, onClose, onLeave, onStandUp, onResolveSeat, onRequestRebuy, onCancelRebuy, onResolveRebuy }: DrawerProps) {
  const insets = useSafeAreaInsets();
  const [rebuyOpen, setRebuyOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [shareError, setShareError] = useState<string | null>(null);
  if (!open) return null;
  const host = room.hostId === playerId;
  const me = room.players.find(p => p.id === playerId);
  const state = participation(room, playerId, connected);
  // A buy-in sent with a pending seat request counts as this member's one pending chip request.
  const rebuyPending = !!room.rebuyRequests?.some(r => r.playerId === playerId) || !!room.seatRequests?.some(r => r.playerId === playerId && r.extraChips);
  const showRebuy = !!me && !!onRequestRebuy && rebuySupported(room);
  const showStand = !!onStandUp && canStandUp(room, playerId) && !me?.standingUp;
  const approvals = pendingApprovals(room, playerId);
  function close() { setRebuyOpen(false); onClose(); }
  async function share() {
    setShareError(null);
    try { await shareInvite(room.code); } catch { setShareError('공유 창을 열지 못했어요. 초대 코드를 직접 전달해 주세요.'); }
  }
  return <View testID="side-menu" style={styles.layer}>
    <Pressable accessibilityRole="button" accessibilityLabel="메뉴 바깥 눌러 닫기" onPress={close} style={styles.backdrop} />
    <View style={[styles.panel, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 10 }]}>
      <View style={styles.header}>
        <View><Text style={styles.title}>메뉴</Text><Text style={styles.meta}>{room.code} · 착석 {room.players.filter(p => p.seat !== null && p.seat !== undefined).length}/{room.maxPlayers} · 입장 {room.players.length}/{room.maxMembers ?? room.maxPlayers}</Text></View>
        <Pressable accessibilityRole="button" accessibilityLabel="메뉴 닫기" onPress={close} style={styles.close}><Text style={styles.gold}>닫기 ✕</Text></Pressable>
      </View>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <Text accessibilityLiveRegion="polite" style={styles.state}>{state.text}</Text>
        {host && <View style={styles.section}>
          <Text style={styles.heading}>승인 요청{approvals > 0 ? ` ${approvals}건` : ''}</Text>
          <ApprovalPanel room={room} playerId={playerId} connected={connected} onResolveSeat={onResolveSeat} onResolveRebuy={onResolveRebuy} />
        </View>}
        <View style={styles.section}>
          <Text style={styles.heading}>내 자리 · 칩</Text>
          {onCancelRebuy && onResolveRebuy && <RebuyPanel room={{ ...room, rebuyRequests: (room.rebuyRequests ?? []).filter(r => r.playerId === playerId) }} playerId={playerId} connected={connected} onCancel={onCancelRebuy} onResolve={onResolveRebuy} />}
          {showRebuy && !rebuyPending && (rebuyOpen
            ? <RebuyForm stack={me!.stack ?? 0} pending={me!.pendingChips ?? 0} amount={amount} connected={connected} onChange={setAmount}
                limit={roomRebuyLimit(room)} host={host} onClose={() => setRebuyOpen(false)}
                onSubmit={value => { setRebuyOpen(false); onRequestRebuy!(value); }} />
            : <ActionButton compact secondary title={host ? '칩 추가' : '칩 추가 요청'} disabled={!connected} onPress={() => { setAmount(''); setRebuyOpen(true); }} />)}
          {showStand && <ActionButton compact secondary title="자리에서 일어나기" disabled={!connected} onPress={onStandUp!} />}
        </View>
        <View style={styles.section}>
          <Text style={styles.heading}>초대</Text>
          <ActionButton compact secondary title="초대 링크 공유" disabled={!connected} onPress={() => void share()} />
          {Platform.OS === 'web' && <ActionButton compact secondary title="초대 코드 복사" onPress={() => void copyText(room.code)} />}
          {shareError && <Text accessibilityRole="alert" style={styles.error}>{shareError}</Text>}
        </View>
        <View style={styles.section}>
          <Text style={styles.heading}>칩 증감 순위표</Text>
          <ProfitBoard room={room} playerId={playerId} />
        </View>
        <ActionButton compact secondary title="방 나가기" disabled={!connected} onPress={() => { close(); onLeave(); }} />
      </ScrollView>
    </View>
  </View>;
}
const styles = StyleSheet.create({
  toggle: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center' },
  toggleText: { color: '#F3F7F2', fontSize: 22 },
  badge: { position: 'absolute', top: 4, right: 2, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: '#E5735F', alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#FFF', fontSize: 10, fontWeight: '700' },
  layer: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 40, flexDirection: 'row' },
  backdrop: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: '#0008' },
  panel: { width: '86%', maxWidth: 360, height: '100%', backgroundColor: '#0E1C16', paddingHorizontal: 14, gap: 8, borderRightWidth: 1, borderRightColor: '#456054' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { color: '#FAF6E9', fontSize: 17, fontWeight: '800' },
  meta: { color: '#9CB6A9', fontSize: 11, marginTop: 2 },
  close: { minHeight: 44, paddingHorizontal: 8, justifyContent: 'center' },
  gold: { color: '#D6FF94', fontSize: 13, fontWeight: '700' },
  scroll: { flex: 1 },
  content: { gap: 14, paddingBottom: 24 },
  state: { color: '#D5BD7F', fontSize: 12, lineHeight: 18 },
  section: { gap: 8 },
  heading: { color: '#FAF6E9', fontSize: 14, fontWeight: '700' },
  error: { color: '#FFC09E', fontSize: 12 },
});
