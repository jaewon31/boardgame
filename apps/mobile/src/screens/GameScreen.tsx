import { serverClockNow, turnRemaining } from '../services/gameInformation';
import { outsideGame } from '../design/outsideGame';
import { font } from '../design/tokens';
import { useBettingUnit } from '../hooks/useBettingUnit';
import { useDisplayClock } from '../hooks/useDisplayClock';
import { SoundSettings } from '../components/SoundSettings';
import type { GameAudio } from '../hooks/useGameAudio';
import type { MotionState } from '../services/tableMotion';
import { HandReviewButton } from '../components/HandReview';
import { DEFAULT_SETTINGS } from '@boardgame/shared';
import { RoomRecords } from '../components/RoomRecords';
import { RiverSqueeze } from '../components/RiverSqueeze';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { MetalIconButton, MetalLabelButton } from '../design/MetalIcon';
import { Alert } from '../services/platformUI';
import { HostMark } from '../components/HostMark';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { LobbyRoom, PokerAction } from '@boardgame/shared';
import { PokerTable } from '../components/PokerTable';
import { TableButton } from '../design/TableButton';
import { SideMenuButton, SideMenuDrawer } from '../components/SideMenu';
import { ParticipationBanner } from '../components/ParticipationBanner';
import { BuyInSheet } from '../components/BuyInSheet';
import type { PreActionKind } from '../components/ActionBar';
import { TurnActions } from '../components/RaiseControls';
import { TableChat } from '../components/TableChat';
import { gold } from '../design/tokens';
import { stageScrolls } from '../services/tableStage';
import { tableSkinFor } from '../design/tableSkins';
import { useRevealMotions } from '../hooks/useRevealMotions';
import { useShowReservations } from '../hooks/useShowReservations';
import { socialSupported, type PickerState } from '../services/social';
import type { Card, HandReview, ReactionId } from '@boardgame/shared';
import type { ChatState, LiveReaction } from '../services/RoomClient';
import { withUiClick } from '../services/uiSound';

/** FT-FEAT-011 chat, reactions, rabbit hunting and card showing (RoomClient state + commands). */
export interface SocialProps {
  chat?: ChatState | null; reactions?: LiveReaction[]; rabbit?: { handId: string; cards: Card[] } | null;
  sendChat: (text: string) => boolean; loadOlderChat: () => void;
  react: (kind: ReactionId, targetId?: string) => boolean; reactionReady: () => boolean;
  rabbitHunt: () => void; showCard: (index: 0 | 1) => void;
  /** FT-UI-026: show / hide my cards as one event (servers with `cardVisibility`). */
  setShownCards?: (indexes: (0 | 1)[], shown: boolean) => void;
  reviewDetails?: Record<string, HandReview>; requestReview?: (handId: string) => void; releaseReview?: () => void; reviewFailed?: string | null;
}

interface Props {
  audio: GameAudio;
  /** 8-2 chip / all-in / rebuy motion (App: useTableMotion). Optional: without it the table has no motion. */
  motion?: MotionState;
  room: LobbyRoom; playerId: string | null; connected: boolean; error: string | null;
  onRevealRiver: (handId: string) => void;
  onLeave: () => void; onReset: () => void;
  onAct: (action: PokerAction, amount?: number) => void;
  /** Seat and chip commands (the server decides; these only send requests). */
  onRequestSeat: (seat: number, extraChips?: number) => void;
  onCancelSeat: () => void;
  onResolveSeat: (requestId: string, approve: boolean) => void;
  onStandUp?: () => void;
  /** 7-3: host transfer from the left menu (host only, servers with `hostTransfer`). */
  onTransferHost?: (playerId: string) => void;
  onRequestRebuy?: (amount: number) => void;
  onCancelRebuy?: () => void;
  onResolveRebuy?: (requestId: string, approve: boolean) => void;
  /** Reserve FOLD / unconditional CALL / CHECK (7-5) off turn (null cancels). Server-owned. */
  onPreAction?: (action: PreActionKind | null) => void;
  social?: SocialProps;
}
/** Below this window width the header shows icon-only records/leave buttons (6-4-2). */
export const NARROW_HEADER = 400;
const streets = { preflop: '프리플롭', flop: '플롭', turn: '턴', river: '리버', complete: '결과' };
export function GameScreen({ audio, motion, room, playerId, connected, error, onLeave, onReset, onAct, onRevealRiver, onRequestSeat, onCancelSeat, onResolveSeat, onStandUp, onTransferHost, onRequestRebuy, onCancelRebuy, onResolveRebuy, onPreAction, social }: Props) {
  const [reviewOpen, setReviewOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pickSeat, setPickSeat] = useState<number | null>(null);
  const hand = room.holdem!;
  const insets = useSafeAreaInsets();
  // 6-4-2: on narrow screens the header's function buttons show only their icons so the room line is not cut.
  // Measured: with text labels the room line is cut at 360 px; 400 px keeps it whole up to 390 px (430 px+ shows labels).
  const narrowHeader = useWindowDimensions().width < NARROW_HEADER;
  const [size, setSize] = useState({ width: 0, height: 0, y: 0 });
  // 6-4-6 (FT-UI-019): only the raise sheet; the old per-hand result modal had no way to open and is removed
  // (results stay in the table, the pot details and the hand history).
  const [panel, setPanel] = useState<'raise' | null>(null);
  const [inBB, setInBB] = useBettingUnit();
  const [picker, setPicker] = useState<PickerState | null>(null);
  const reveals = useRevealMotions(hand, social?.rabbit, playerId);
  // FT-UI-026: local "show after the hand" choices, sent as one event once the hand settled; then a touch shows / hides a card.
  const shows = useShowReservations(room, playerId, connected, !!social && socialSupported(room), { showCard: index => social?.showCard(index), setShownCards: social?.setShownCards });
  const legal = hand.legal;
  const runout = hand.runout;
  const clockAnchor = useMemo(() => ({ server: hand.serverNow, local: performance.now() }), [hand.id, hand.serverNow]);
  // FT-BUG-029: everything on this screen that depends on the time, as displayed (whole seconds, reaction cooldown).
  // The screen re-renders only when one of these values changes (about once a second while a countdown runs, never
  // while nothing counts down), instead of on every 250 ms tick; see useDisplayClock.
  const shown = useDisplayClock((at: number) => {
    const serverNow = serverClockNow(clockAnchor.server, clockAnchor.local, performance.now(), at);
    return { seconds: turnRemaining(hand, serverNow), nextSeconds: room.nextHandAt ? Math.max(0, Math.ceil((room.nextHandAt - at) / 1000)) : 0,
      runoutSeconds: runout ? Math.max(0, Math.ceil((runout.deadline - at) / 1000)) : 0, reactionReady: !!social?.reactionReady() };
  });
  const tableSocial = social && socialSupported(room) ? { reactions: social.reactions ?? [], rabbit: social.rabbit ?? null, reveals, picker, reactionReady: shown.reactionReady,
    onPicker: setPicker, onReact: (kind: ReactionId, targetId?: string) => { social.react(kind, targetId); }, onRabbit: social.rabbitHunt, onShowCard: shows.tap, canTapCard: shows.canTap, reserved: shows.cards, onReserve: shows.toggle } : undefined;
  // Close the amount panel only when this turn ends or a new hand starts — not on other server updates
  // (a timer or presence change must not wipe what is being typed).
  useEffect(() => { setPanel(null); }, [hand.id, !!hand.legal]);
  const { seconds, nextSeconds, runoutSeconds } = shown;
  const squeezeName = hand.players.find(p => p.id === runout?.playerId)?.nickname;
  const nextLabel = runout?.nextStreet === 'showdown' ? '결과 확인' : runout ? streets[runout.nextStreet] + ' 공개' : '';
  const done = hand.street === 'complete';
  const ended = done && (room.fundedPlayers ?? 2) < 2;
  const actor = hand.players.find(p => p.id === hand.actorId);
  const me = hand.players.find(p => p.id === playerId);
  // 6-4-6: whose turn it is shows on the table (neon panel + timer) and the action bar; the ribbon keeps only other
  // game states. The turn is still announced to screen readers (turnNote, without the ticking seconds).
  const turnNote = !connected || done || runout ? '' : legal ? '내 차례' : actor ? `${actor.nickname}님 차례` : '';
  const status = !connected ? '연결 복구 중…' : done ? ended ? '경기 종료' : room.nextHandAt ? `${nextSeconds}초 후 다음 판` : '접속 중인 플레이어 2명 대기' : runout ? runout.phase === 'squeezing' ? `${squeezeName}님 리버 째기 · ${runoutSeconds}초` : `${nextLabel} · ${runoutSeconds}초` : legal || actor ? '' : '관전 중';
  const seated = (room.players ?? []).filter(p => p.seat !== null && p.seat !== undefined).length;
  // Table chrome lines up with the 900 px header on wide screens. When the table must scroll, the bottom
  // corners hold seats, so chat and the history toggle move up into the status row.
  const inset = Math.max(6, (size.width - 900) / 2);
  const scrolls = size.height > 0 && stageScrolls(size.width, size.height, tableSkinFor('holdem'));
  const chat = social ? <TableChat chat={social.chat} playerId={playerId} connected={connected} onSend={social.sendChat} onLoadOlder={social.loadOlderChat} /> : null;
  function leave() { onLeave(); }
  return <View testID="web-game" style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
    <View testID="web-game-header" style={styles.header}><SideMenuButton room={room} playerId={playerId} onOpen={() => setMenuOpen(true)} />
      <View style={styles.grow}><View style={styles.titleRow}><Text numberOfLines={1} style={[styles.title, styles.titleText]}>홀덤 #{hand.number} · {streets[hand.street]}</Text><HostMark room={room} /></View><Text numberOfLines={1} style={styles.meta}>{room.code} · {hand.smallBlind}/{hand.bigBlind} · 착석 {seated}/{room.seatCount ?? room.maxPlayers ?? hand.players.length}</Text></View>
      <RoomRecords iconOnly={narrowHeader} room={room} onReview={() => setReviewOpen(true)} />
      {narrowHeader ? <MetalIconButton matte="danger" testID="game-leave" icon="leave" label="나가기" size={36} danger onPress={leave} />
        : <MetalLabelButton matte="danger" testID="game-leave" icon="leave" title="나가기" height={34} compact danger onPress={leave} />}</View>
    <View testID="web-game-table" style={styles.table} onLayout={e => { const {width,height,y}=e.nativeEvent.layout; setSize(old=>old.width===width&&old.height===height&&old.y===y?old:{width,height,y}); }}>
      {size.width > 0 && size.height > 0 && <PokerTable social={tableSocial} presentation={audio.presentation} motion={motion} room={room} playerId={playerId} width={size.width} height={size.height} seconds={seconds} inBB={inBB} connected={connected} onPickSeat={setPickSeat} />}
      {/* Status and table preferences float over the room backdrop above the table; chat sits at the lower-left corner. */}
      <View testID="web-game-ribbon" pointerEvents="box-none" style={[styles.ribbon, { left: inset, right: inset + (scrolls ? 48 : 0) }]}>{!!status && <Text testID="ribbon-status" numberOfLines={1} style={styles.status}>{status}</Text>}<Text testID="turn-announce" accessibilityLiveRegion="polite" style={styles.srOnly}>{turnNote}</Text><View style={styles.grow} />{scrolls && chat}<SoundSettings audio={audio} /><MetalLabelButton matte="normal" testID="unit-toggle" icon="unitSwap" title={inBB ? 'BB' : '칩'} height={34} compact accessibilityLabel="칩과 BB 표시 전환" onPress={() => setInBB(value => !value)} /></View>
      {!scrolls && chat && <View style={[styles.chat, { left: inset }]}>{chat}</View>}
    </View>
    <View testID="web-game-footer" style={[styles.footer, panel === 'raise' && styles.footerRaised]}>
      {/* Use the reserved footer for viewers without actions. Keep active controls in place. */}
      <View testID="web-game-footer-notes" pointerEvents="box-none" style={[styles.notes, me && !done && styles.notesAboveActions, me && !done && !scrolls && { left: inset + 48, right: inset + 48 }]}>
        {!!error && <Pressable android_disableSound accessibilityRole="button" accessibilityLabel="오류 자세히 보기" onPress={withUiClick(() => Alert.alert('게임 오류', error))}><Text accessibilityLiveRegion="polite" numberOfLines={2} style={[styles.error, styles.noteBox]}>{error}</Text></Pressable>}
        {/* 6-4-6: running out of chips is said once, by the participation line below (no second note). */}
        {done && ended && <Text numberOfLines={1} style={[styles.text, styles.noteBox]}>칩이 남은 플레이어가 승리했어요.</Text>}
        <ParticipationBanner compact room={room} playerId={playerId} connected={connected} onCancelSeat={onCancelSeat} />
      </View>
      {done ? ended && room.hostId === playerId && <View style={styles.grow}><TableButton matte="primary" role="primary" title="새 경기 준비" disabled={!connected} onPress={() => Alert.alert('새 경기를 준비할까요?', `모두 ${(room.settings ?? DEFAULT_SETTINGS).startingChips.toLocaleString()}칩으로 대기실에 돌아갑니다. 칩 증감 순위표(순수익)도 0부터 다시 시작해요. 오늘 기록은 유지됩니다.`, [{ text: '취소', style: 'cancel' }, { text: '준비', style: 'destructive', onPress: onReset }])} /></View> : me ? <TurnActions hand={hand} playerId={playerId} connected={connected} inBB={inBB} preAction={room.preAction?.handId === hand.id ? room.preAction.checkOnly ? 'check' : room.preAction.action === 'call' ? 'callAny' : room.preAction.action : null} checkReservation={!!room.checkReservation} callAnyReservation={!!room.callAnyReservation}
        open={panel === 'raise'} onOpen={() => setPanel('raise')} onClose={() => setPanel(null)}
        onAct={(action, amount) => { if (amount === undefined) onAct(action); else onAct(action, amount); }} onPreAction={action => onPreAction?.(action)} /> : null}
    </View>
    {runout?.phase === 'squeezing' && runout.playerId === playerId && runout.card && <RiverSqueeze key={hand.id} card={runout.card} deadline={runout.deadline} connected={connected} onReveal={() => onRevealRiver(hand.id)} />}
    <HandReviewButton open={reviewOpen} onOpenChange={setReviewOpen} room={room} playerId={playerId} inBB={inBB} details={social?.reviewDetails} onRequest={social?.requestReview} onRelease={social?.releaseReview} failed={social?.reviewFailed}
      toggleStyle={size.height > 0 ? [{ right: inset, top: scrolls ? size.y + 4 : size.y + size.height - 52 }] : undefined} />
    <BuyInSheet room={room} playerId={playerId} connected={connected} seat={pickSeat} onClose={() => setPickSeat(null)} onRequestSeat={onRequestSeat} />
    <SideMenuDrawer room={room} playerId={playerId} connected={connected} open={menuOpen} onClose={() => setMenuOpen(false)}
      onLeave={leave} onStandUp={onStandUp} onTransferHost={onTransferHost} onResolveSeat={onResolveSeat} onRequestRebuy={onRequestRebuy} onCancelRebuy={onCancelRebuy} onResolveRebuy={onResolveRebuy} />
  </View>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0B0908' },
  // 6-3 in-game chrome: one slim header, overlays on the room backdrop, the table fills everything between.
  header: { height: 48, paddingHorizontal: 4, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#0B0908', borderBottomWidth: 1, borderBottomColor: 'rgba(185,146,74,0.18)' },
  meta: { ...font('regular'), color: outsideGame.textMuted, fontSize: 10, lineHeight: 13 }, title: { ...font('semibold'), color: '#F4F0E6', fontSize: 14, lineHeight: 18 },
  ribbon: { position: 'absolute', top: 4, flexDirection: 'row', alignItems: 'center', gap: 4, zIndex: 4 },
  srOnly: { position: 'absolute', width: 1, height: 1, opacity: 0, overflow: 'hidden' },
  status: { ...font('semibold'), flexShrink: 1, color: gold.light, fontSize: 12, lineHeight: 16, backgroundColor: 'rgba(6,10,9,0.66)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden' },
  chat: { position: 'absolute', bottom: 4, zIndex: 4 },
  table: { flex: 1, minHeight: 0, width: '100%' },
  // Fixed bar area (8 + 52 + 8): nothing a button opens changes it, so the table keeps its size.
  footer: { minHeight: 68, paddingHorizontal: 10, paddingTop: 8, paddingBottom: 8, gap: 6, backgroundColor: '#0B0908', position: 'relative', zIndex: 5 },
  // While the raise sheet is open it must sit above the table's own corner buttons (history toggle layer is 30).
  footerRaised: { zIndex: 35 },
  notes: { gap: 2 },
  notesAboveActions: { position: 'absolute', left: 10, right: 10, bottom: '100%', marginBottom: 6 },
  noteBox: { backgroundColor: 'rgba(6,10,9,0.86)', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden' },
  error: { ...font('regular'), color: '#FFB4AA', fontSize: 12 }, text: { ...font('regular'), color: outsideGame.textMuted, fontSize: 12 },
  grow: { flex: 1 },
  // 7-3: the hand title (never shortened), then the spectating host's mark, which takes the rest of the shorter line.
  titleRow: { flexDirection: 'row', alignItems: 'center', minWidth: 0 }, titleText: { flexShrink: 0 },
});
