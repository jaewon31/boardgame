import { outsideGame } from '../design/outsideGame';
import { font } from '../design/tokens';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { LobbyRoom } from '@boardgame/shared';
import { shareInvite } from '../services/shareInvite';
import { canStandUp } from '../services/participation';
import { ApprovalPanel, pendingApprovals } from './ApprovalPanel';
import { ProfitBoard } from './ProfitBoard';
import { RebuyForm, RebuyPanel, rebuySupported, roomRebuyLimit } from './RebuyPanel';
import { MetalGlyph, MetalIconButton, MetalLabelButton } from '../design/MetalIcon';
import type { FunctionIconName } from '../design/functionIcons';

// Left slide menu, independent of the right-hand hand history panel. It opens only when the
// player asks; new requests show a badge on the button instead of a popup over the game.
// 6-4-2 (FT-UI-012) metal icon look; since 6-5-1 (FT-UI-031) the lobby uses it too, so it is the only look.
// 6-4-4 wrap-up: the drawn pill is MENU_PILL (36 px) inside a 44 px touch box; stacked buttons touch boxes 2 px apart (10 px
// between the drawn pills); pressing only darkens (all metal buttons, 6-4-5).

const MENU_PILL = 36;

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
  const label = count > 0 ? `메뉴 열기 · 승인 요청 ${count}건` : '메뉴 열기';
  return <MetalIconButton matte="normal" testID="side-menu-toggle" icon="menu" label={label} size={40} badge={count} badgeTestID="side-menu-badge" onPress={onOpen} />;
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
  // A buy-in sent with a pending seat request counts as this member's one pending chip request.
  const rebuyPending = !!room.rebuyRequests?.some(r => r.playerId === playerId) || !!room.seatRequests?.some(r => r.playerId === playerId && r.extraChips);
  const showRebuy = !!me && !!onRequestRebuy && rebuySupported(room);
  const showStand = !!onStandUp && canStandUp(room, playerId) && !me?.standingUp;
  const approvals = pendingApprovals(room, playerId);
  function close() { setRebuyOpen(false); onClose(); }
  const button = (icon: FunctionIconName, title: string, onPress: () => void, extra: { disabled?: boolean; danger?: boolean } = {}) =>
    <MetalLabelButton matte={extra.danger ? "danger" : "normal"} icon={icon} title={title} onPress={onPress} disabled={extra.disabled} danger={extra.danger} height={MENU_PILL} style={styles.menuButton} />;
  // The invite heading has no symbol: the share button right below already carries it (6-4-5 duplicate cleanup);
  // its empty slot keeps the heading text in line with the others.
  const heading = (icon: FunctionIconName | null, text: string) => <View style={styles.headingRow}>
    <View style={styles.headingIcon}>{icon && <MetalGlyph name={icon} size={20} />}</View><Text style={styles.heading}>{text}</Text></View>;
  async function share() {
    setShareError(null);
    try { await shareInvite(room.code); } catch { setShareError('공유 창을 열지 못했어요. 초대 코드를 직접 전달해 주세요.'); }
  }
  return <View testID="side-menu" style={styles.layer}>
    <Pressable accessibilityRole="button" accessibilityLabel="메뉴 바깥 눌러 닫기" onPress={close} style={styles.backdrop} />
    <View style={[styles.panel, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 10 }]}>
      <View style={styles.header}>
        <View><Text style={styles.title}>메뉴</Text><Text style={styles.meta}>{room.code} · 착석 {room.players.filter(p => p.seat !== null && p.seat !== undefined).length}/{room.maxPlayers} · 입장 {room.players.length}/{room.maxMembers ?? room.maxPlayers}</Text></View>
        <MetalIconButton matte="normal" icon="close" label="메뉴 닫기" shape="round" size={36} onPress={close} />
      </View>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        {/* 6-4-6: no participation line here (the table shows it); the actions below follow the same state. */}
        {host && approvals > 0 && <View testID="menu-section" style={styles.section}>
          {heading('approve', `승인 요청${approvals > 0 ? ` ${approvals}건` : ''}`)}
          <ApprovalPanel room={room} playerId={playerId} connected={connected} onResolveSeat={onResolveSeat} onResolveRebuy={onResolveRebuy} />
        </View>}
        <View testID="menu-section" style={styles.section}>
          {heading('seat', '내 자리 · 칩')}
          {/* Own request status and cancel only; every approval (seat and chips) is in the host section above (6-4-5). */}
          {onCancelRebuy && <RebuyPanel room={room} playerId={playerId} connected={connected} onCancel={onCancelRebuy} />}
          {showRebuy && !rebuyPending && (rebuyOpen
            ? <RebuyForm stack={me!.stack ?? 0} pending={me!.pendingChips ?? 0} amount={amount} connected={connected} onChange={setAmount}
                limit={roomRebuyLimit(room)} host={host} onClose={() => setRebuyOpen(false)}
                onSubmit={value => { setRebuyOpen(false); onRequestRebuy!(value); }} />
            : button('rebuy', host ? '칩 추가' : '칩 추가 요청', () => { setAmount(''); setRebuyOpen(true); }, { disabled: !connected }))}
          {showStand && button('standUp', '자리에서 일어나기', onStandUp!, { disabled: !connected })}
        </View>
        <View testID="menu-section" style={styles.section}>
          {heading(null, '초대')}
          {button('invite', '초대 링크 공유', () => void share(), { disabled: !connected })}
          {shareError && <Text accessibilityRole="alert" style={styles.error}>{shareError}</Text>}
        </View>
        <View testID="menu-section" style={styles.section}>
          {heading('rank', '방 누적 순수익')}
          <ProfitBoard room={room} playerId={playerId} />
        </View>
        {button('leave', '방 나가기', () => { close(); onLeave(); }, { disabled: !connected, danger: true })}
      </ScrollView>
    </View>
  </View>;
}
const styles = StyleSheet.create({
  layer: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 40, flexDirection: 'row' },
  backdrop: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: '#0008' },
  panel: { width: '86%', maxWidth: 360, height: '100%', backgroundColor: outsideGame.background, paddingHorizontal: 14, gap: 8, borderRightWidth: 1, borderRightColor: 'rgba(185,146,74,0.45)' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { ...font('bold'), color: '#FAF6E9', fontSize: 17 },
  meta: { ...font('regular'), color: outsideGame.textMuted, fontSize: 11, marginTop: 2 },
  scroll: { flex: 1 },
  content: { gap: 12, paddingBottom: 24 },
  section: { gap: 2 },
  heading: { ...font('bold'), color: '#FAF6E9', fontSize: 14 },
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headingIcon: { width: 22, alignItems: 'center' },
  menuButton: { alignSelf: 'stretch' },
  error: { ...font('regular'), color: '#FFC09E', fontSize: 12 },
});
