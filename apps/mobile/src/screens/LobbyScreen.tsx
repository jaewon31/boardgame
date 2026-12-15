import { outsideGame } from '../design/outsideGame';
import { font } from '../design/tokens';
import { BRAND_NAME } from '../brand';
import { DEFAULT_SETTINGS, type RoomSettings } from '@boardgame/shared';
import { RoomSettingsEditor, settingsLabel } from '../components/RoomSettingsEditor';
import { HandReviewButton } from '../components/HandReview';
import { RoomRecords } from '../components/RoomRecords';
import { shareInvite } from '../services/shareInvite';
import { Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { copyText } from '../services/platformUI';
import type { LobbyRoom } from '@boardgame/shared';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionButton } from '../components/ActionButton';
import { seatsOf } from '../services/participation';
import { TableSeatMap } from '../components/TableSeatMap';
import { HostMark } from '../components/HostMark';
import { ParticipationBanner } from '../components/ParticipationBanner';
import { BuyInSheet } from '../components/BuyInSheet';
import { SideMenuButton, SideMenuDrawer } from '../components/SideMenu';
import { usePresenceContext } from '../hooks/usePresence';
import { useState } from 'react';
import { MetalIconButton, MetalLabelButton } from '../design/MetalIcon';
/** Same threshold as GameScreen.NARROW_HEADER: below it header buttons show only their icons. */
const NARROW_HEADER = 400;
import { TableChat } from '../components/TableChat';
import type { SocialProps } from './GameScreen';

interface Props {
  room: LobbyRoom;
  playerId: string | null;
  connected: boolean;
  error: string | null;
  onHome: () => void;
  onRetry: () => void;
  onLeave: () => void;
  onStart: () => void;
  onSettings: (settings: RoomSettings, revision?: number) => Promise<void>;
  onRequestSeat: (seat: number, extraChips?: number) => void;
  onCancelSeat: () => void;
  onResolveSeat: (requestId: string, approve: boolean) => void;
  onStandUp?: () => void;
  /** 7-3: host transfer from the left menu (host only, servers with `hostTransfer`). */
  onTransferHost?: (playerId: string) => void;
  onRequestRebuy?: (amount: number) => void;
  onCancelRebuy?: () => void;
  onResolveRebuy?: (requestId: string, approve: boolean) => void;
  /** FT-FEAT-011: the same table chat is available in the lobby. */
  social?: Pick<SocialProps, 'chat' | 'sendChat' | 'loadOlderChat' | 'reviewDetails' | 'requestReview' | 'releaseReview' | 'reviewFailed'>;
}
export function LobbyScreen({ room, playerId, connected, error, onHome, onRetry, onLeave, onStart, onSettings, onRequestSeat, onCancelSeat, onResolveSeat, onStandUp, onTransferHost, onRequestRebuy, onCancelRebuy, onResolveRebuy, social }: Props) {
  const [reviewOpen, setReviewOpen] = useState(false);
  const [editing, setEditing] = useState<{settings: RoomSettings; revision: number | undefined} | null>(null);
  const settings = room.settings ?? DEFAULT_SETTINGS;
  const seated = seatsOf(room).flatMap(s => s.player ? [s.player] : []);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [shareError, setShareError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  // 9-1: direct invites live in the menu's invite section; this only opens it (shown when the server offers them).
  const presence = usePresenceContext();
  const [pickSeat, setPickSeat] = useState<number | null>(null);
  async function share() {
    setShareError(null);
    try { await shareInvite(room.code); }
    catch { setShareError('공유 창을 열지 못했어요. 초대 코드를 직접 전달해 주세요.'); }
  }
  return (<View style={styles.screen}>
    <ScrollView testID="web-lobby" style={styles.screen} contentContainerStyle={[styles.content, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8 }]}>
      {/* 6-5-1 (FT-UI-031): the lobby uses the same icon buttons as the game (menu, records, chat). */}
      <View style={styles.header}><SideMenuButton room={room} playerId={playerId} onOpen={() => setMenuOpen(true)} /><Text style={styles.brand}>{BRAND_NAME}</Text><RoomRecords iconOnly={width < NARROW_HEADER} room={room} onReview={() => setReviewOpen(true)} />{social && <TableChat chat={social.chat} playerId={playerId} connected={connected} onSend={social.sendChat} onLoadOlder={social.loadOlderChat} />}<Text style={styles.status}>{connected ? '● 연결됨' : '○ 연결 확인 중'}</Text></View>
      <View style={styles.eyebrowRow}><Text style={[styles.eyebrow, styles.eyebrowFixed]}>{room.game === 'holdem' ? '텍사스 홀덤' : '섯다'} · 비공개 대기실</Text><HostMark room={room} /></View>

      <View style={styles.invite}>
        <View style={styles.header}>
          <View><Text style={styles.label}>초대 코드</Text>
            <Text selectable accessibilityLabel={`초대 코드 ${room.code}`} style={styles.code}>{room.code}</Text></View>
          <View style={styles.inviteActions}>
            <MetalIconButton matte="normal" icon="invite" label="초대 링크 공유" disabled={!connected} onPress={share} />
            {Platform.OS === 'web' && <MetalIconButton matte="normal" icon="copy" label="방 코드 복사" onPress={() => void copyText(room.code)} />}
            {presence.connected && <MetalIconButton matte="normal" icon="friends" label="친구 초대" testID="lobby-friend-invite" onPress={() => setMenuOpen(true)} />}
          </View>
        </View>
        {shareError && <Text accessibilityRole="alert" style={styles.error}>{shareError}</Text>}
      </View>
      {!connected && <ActionButton matte="secondary" compact secondary title="연결 재시도" onPress={onRetry} />}
      {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      <View style={styles.header}><Text style={styles.section}>좌석</Text><Text style={styles.count}>착석 {seated.length} / {room.maxPlayers} · 참가 {room.players.length} / {room.maxMembers ?? room.maxPlayers}</Text></View>
      <TableSeatMap room={room} playerId={playerId} connected={connected} onPick={setPickSeat} />
      <ParticipationBanner room={room} playerId={playerId} connected={connected} onCancelSeat={onCancelSeat} />
      <View style={styles.note}><Text style={styles.noteText}>{room.game === 'holdem' ? settingsLabel(settings) + ' · 첫 판 이후 자동 진행' : '섯다 게임은 준비 중이에요.'}</Text></View>
      {room.hostId === playerId && <MetalLabelButton matte="secondary" icon="settings" title="방 설정 변경" height={44} disabled={!connected} onPress={()=>setEditing({settings: {...settings}, revision: room.settingsRevision})} style={styles.wide} />}
      {editing && room.hostId === playerId && <RoomSettingsEditor existingRoom capacity={{ value: room.maxPlayers }} initial={editing.settings} onClose={()=>setEditing(null)} onSave={value=>onSettings(value, editing.revision)} />}
      <ActionButton matte="secondary" compact secondary title="홈으로 · 방 참여 유지" onPress={onHome} />
    </ScrollView>
    <View style={[styles.footer, { paddingBottom: insets.bottom + 8 }]}>
      <View style={{ flexDirection: 'row', gap: 8 }}>{room.game === 'holdem' && room.hostId === playerId && <View style={{ flex: 1 }}><ActionButton matte="primary" compact title="홀덤 시작" onPress={onStart} disabled={!connected || seated.filter(p => p.connected).length < 2} /></View>}
      <View style={{ flex: 1 }}><ActionButton matte="danger" compact danger title="방 나가기" onPress={onLeave} disabled={!connected} /></View></View>
    </View>
    <HandReviewButton hideToggle open={reviewOpen} onOpenChange={setReviewOpen} room={room} playerId={playerId}
      details={social?.reviewDetails} onRequest={social?.requestReview} onRelease={social?.releaseReview} failed={social?.reviewFailed} />
    <BuyInSheet room={room} playerId={playerId} connected={connected} seat={pickSeat} onClose={() => setPickSeat(null)} onRequestSeat={onRequestSeat} />
    <SideMenuDrawer room={room} playerId={playerId} connected={connected} open={menuOpen} onClose={() => setMenuOpen(false)}
      onLeave={onLeave} onStandUp={onStandUp} onTransferHost={onTransferHost} onResolveSeat={onResolveSeat} onRequestRebuy={onRequestRebuy} onCancelRebuy={onCancelRebuy} onResolveRebuy={onResolveRebuy} />
  </View>);
}
const styles = StyleSheet.create({
  inviteActions: { flexDirection: 'row', gap: 8 },
  footer: { alignSelf: 'center', width: '100%', maxWidth: 560, paddingHorizontal: 16, paddingTop: 8 },
  wide: { alignSelf: 'stretch' },
  screen: { flex: 1, backgroundColor: '#0B0908' },
  content: { gap: 6, justifyContent: 'flex-start', paddingHorizontal: 16, width: '100%', maxWidth: 560, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 },
  brand: { ...font('bold'), color: '#F2E8CE', fontSize: 14, letterSpacing: 2 },
  status: { ...font('regular'), color: outsideGame.textMuted, fontSize: 11 },
  // 7-3: room info line + the spectating host's mark (shrinks first).
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', minWidth: 0 }, eyebrowFixed: { flexShrink: 0 },
  eyebrow: { ...font('regular'), color: '#D5BD7F', fontSize: 12, marginTop: 2, marginBottom: 2 },
  invite: { backgroundColor: outsideGame.panel, padding: 10, borderRadius: 20, marginVertical: 4 },
  label: { ...font('regular'), color: outsideGame.textMuted, fontSize: 12, textAlign: 'center' },
  code: { ...font('bold'), color: '#F5EBD1', fontSize: 22, letterSpacing: 4, textAlign: 'center', marginVertical: 6 },
  section: { ...font('bold'), color: '#FAF6E9', fontSize: 18 },
  count: { ...font('regular'), color: '#D5BD7F', fontSize: 14 },
  note: { paddingVertical: 4, marginBottom: 0 },
  noteText: { ...font('regular'), color: outsideGame.textMuted, fontSize: 12, lineHeight: 20 },
  error: { ...font('regular'), color: '#FFC09E', fontSize: 13, lineHeight: 21, marginBottom: 2 },
});
