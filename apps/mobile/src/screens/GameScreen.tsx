import { serverClockNow, turnRemaining } from '../services/gameInformation';
import { useBettingUnit } from '../hooks/useBettingUnit';
import { SoundSettings } from '../components/SoundSettings';
import type { GameAudio } from '../hooks/useGameAudio';
import { HandReviewButton } from '../components/HandReview';
import { chipLabel, raiseKind } from '../services/betting';
const raiseKindLabel = (hand: Parameters<typeof raiseKind>[0]) => raiseKind(hand) === 'bet' ? '베팅' : '레이즈';
import { DEFAULT_SETTINGS } from '@boardgame/shared';
import { RoomRecords } from '../components/RoomRecords';
import { RiverSqueeze } from '../components/RiverSqueeze';
import { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Alert } from '../services/platformUI';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { LobbyRoom, PokerAction } from '@boardgame/shared';
import { PokerTable } from '../components/PokerTable';
import { ActionButton } from '../components/ActionButton';
import { SideMenuButton, SideMenuDrawer } from '../components/SideMenu';
import { ParticipationBanner } from '../components/ParticipationBanner';
import { BuyInSheet } from '../components/BuyInSheet';
import { ActionBar, type PreActionKind } from '../components/ActionBar';
import { RaisePanel } from '../components/RaisePanel';
import { TableChat } from '../components/TableChat';
import { useRevealMotions } from '../hooks/useRevealMotions';
import { socialSupported, type PickerState } from '../services/social';
import type { Card, HandReview, ReactionId } from '@boardgame/shared';
import type { ChatState, LiveReaction } from '../services/RoomClient';

/** FT-FEAT-011 chat, reactions, rabbit hunting and card showing (RoomClient state + commands). */
export interface SocialProps {
  chat?: ChatState | null; reactions?: LiveReaction[]; rabbit?: { handId: string; cards: Card[] } | null;
  sendChat: (text: string) => boolean; loadOlderChat: () => void;
  react: (kind: ReactionId, targetId?: string) => boolean; reactionReady: () => boolean;
  rabbitHunt: () => void; showCard: (index: 0 | 1) => void;
  reviewDetails?: Record<string, HandReview>; requestReview?: (handId: string) => void; releaseReview?: () => void; reviewFailed?: string | null;
}

interface Props {
  audio: GameAudio;
  room: LobbyRoom; playerId: string | null; connected: boolean; error: string | null;
  onRevealRiver: (handId: string) => void;
  onLeave: () => void; onReset: () => void; onReveal: (handId: string) => void;
  onAct: (action: PokerAction, amount?: number) => void;
  /** Seat and chip commands (the server decides; these only send requests). */
  onRequestSeat: (seat: number, extraChips?: number) => void;
  onCancelSeat: () => void;
  onResolveSeat: (requestId: string, approve: boolean) => void;
  onStandUp?: () => void;
  onRequestRebuy?: (amount: number) => void;
  onCancelRebuy?: () => void;
  onResolveRebuy?: (requestId: string, approve: boolean) => void;
  /** Reserve FOLD / unconditional CALL off turn (null cancels). Server-owned. */
  onPreAction?: (action: PreActionKind | null) => void;
  social?: SocialProps;
}
const streets = { preflop: '프리플롭', flop: '플롭', turn: '턴', river: '리버', complete: '결과' };
export function GameScreen({ audio, room, playerId, connected, error, onLeave, onReset, onAct, onReveal, onRevealRiver, onRequestSeat, onCancelSeat, onResolveSeat, onStandUp, onRequestRebuy, onCancelRebuy, onResolveRebuy, onPreAction, social }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [pickSeat, setPickSeat] = useState<number | null>(null);
  const hand = room.holdem!;
  const insets = useSafeAreaInsets();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [now, setNow] = useState(Date.now());
  const [panel, setPanel] = useState<'raise' | 'result' | null>(null);
  const [page, setPage] = useState(0);
  const [inBB, setInBB] = useBettingUnit();
  const chips = (value: number) => chipLabel(value, hand.bigBlind, inBB);
  const [picker, setPicker] = useState<PickerState | null>(null);
  const reveals = useRevealMotions(hand, social?.rabbit, playerId);
  const tableSocial = social && socialSupported(room) ? { reactions: social.reactions ?? [], rabbit: social.rabbit ?? null, reveals, picker, reactionReady: social.reactionReady(),
    onPicker: setPicker, onReact: (kind: ReactionId, targetId?: string) => { social.react(kind, targetId); }, onRabbit: social.rabbitHunt, onShowCard: social.showCard } : undefined;
  useEffect(() => { const timer = setInterval(() => { const value=Date.now(); setNow(old=>Platform.OS==='web' && Math.floor(old/1000)===Math.floor(value/1000)?old:value); }, 250); return () => clearInterval(timer); }, []);
  // Close the amount panel only when this turn ends or a new hand starts — not on other server updates
  // (a timer or presence change must not wipe what is being typed).
  useEffect(() => { setPanel(null); setPage(0); }, [hand.id, !!hand.legal]);
  const legal = hand.legal;
  const runout = hand.runout;
  const runoutSeconds = runout ? Math.max(0, Math.ceil((runout.deadline - now) / 1000)) : 0;
  const squeezeName = hand.players.find(p => p.id === runout?.playerId)?.nickname;
  const nextLabel = runout?.nextStreet === 'showdown' ? '결과 확인' : runout ? streets[runout.nextStreet] + ' 공개' : '';
  const done = hand.street === 'complete';
  const ended = done && (room.fundedPlayers ?? 2) < 2;
  const actor = hand.players.find(p => p.id === hand.actorId);
  const me = hand.players.find(p => p.id === playerId);
  const clockAnchor = useMemo(() => ({ server: hand.serverNow, local: performance.now() }), [hand.id, hand.serverNow]);
  const serverNow = serverClockNow(clockAnchor.server, clockAnchor.local, performance.now(), now);
  const seconds = turnRemaining(hand, serverNow);
  const nextSeconds = room.nextHandAt ? Math.max(0, Math.ceil((room.nextHandAt - now) / 1000)) : 0;
  const name = (id: string) => hand.players.find(p => p.id === id)?.nickname ?? '퇴장한 친구';
  const results = [
    ...hand.payouts.map(p => `${name(p.playerId)} · ${p.handName} · +${p.amount}`),
    ...hand.refunds.map(p => `${name(p.playerId)} · 미성립 베팅 ${p.amount} 반환`),
    ...hand.pots.map((p, i) => `${i ? `사이드 팟 ${i}` : '메인 팟'} ${p.amount} · ${p.winnerIds.map(name).join(', ')}`),
  ];
  const status = !connected ? '연결 복구 중…' : done ? ended ? '경기 종료' : room.nextHandAt ? `${nextSeconds}초 후 다음 판` : '접속 중인 플레이어 2명 대기' : runout ? runout.phase === 'squeezing' ? `${squeezeName}님 리버 째기 · ${runoutSeconds}초` : `${nextLabel} · ${runoutSeconds}초` : legal ? '● 내 차례' : actor ? `${actor.nickname}님 차례 · ${seconds}초` : '관전 중';
  function leave() { onLeave(); }
  return <View testID="web-game" style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
    <View testID="web-game-header" style={styles.header}><SideMenuButton room={room} playerId={playerId} onOpen={() => setMenuOpen(true)} /><View style={styles.grow}><Text style={styles.meta}>{room.code} · {hand.smallBlind}/{hand.bigBlind}</Text><Text style={styles.title}>홀덤 #{hand.number} · {streets[hand.street]}</Text></View><RoomRecords room={room} /><Pressable android_disableSound accessibilityRole="button" onPress={leave} style={styles.link}><Text style={styles.text}>나가기 ↗</Text></Pressable></View>
    <View testID="web-game-ribbon" style={styles.ribbon}><Text numberOfLines={1} style={[styles.gold, { flex: 1 }]}>{status}</Text>{social && <TableChat chat={social.chat} playerId={playerId} connected={connected} onSend={social.sendChat} onLoadOlder={social.loadOlderChat} />}<SoundSettings audio={audio} /><Pressable android_disableSound accessibilityRole="button" accessibilityLabel="칩과 BB 표시 전환" onPress={() => setInBB(value => !value)} style={styles.unit}><Text style={styles.gold}>{inBB ? 'BB' : '칩'} ⇄</Text></Pressable></View>
    <View testID="web-game-table" style={styles.table} onLayout={e => { const {width,height}=e.nativeEvent.layout; setSize(old=>old.width===width&&old.height===height?old:{width,height}); }}>
      {size.width > 0 && size.height > 0 && <PokerTable social={tableSocial} presentation={audio.presentation} room={room} playerId={playerId} width={size.width} height={size.height} seconds={seconds} inBB={inBB} connected={connected} onReveal={onReveal} onPickSeat={setPickSeat} />}
    </View>
    <View testID="web-game-footer" style={styles.footer}>
      {!!error && <Pressable android_disableSound accessibilityRole="button" accessibilityLabel="오류 자세히 보기" onPress={() => Alert.alert('게임 오류', error)}><Text accessibilityLiveRegion="polite" numberOfLines={2} style={styles.error}>{error}</Text></Pressable>}
      {done ? <>
        {(ended || me?.stack === 0) && <Text numberOfLines={1} style={styles.text}>{ended ? '칩이 남은 플레이어가 승리했어요.' : '칩을 모두 잃었어요. 다음 판부터 관전합니다.'}</Text>}
        <View style={styles.row}>{ended && room.hostId === playerId && <View style={styles.grow}><ActionButton compact title="새 경기 준비" disabled={!connected} onPress={() => Alert.alert('새 경기를 준비할까요?', `모두 ${(room.settings ?? DEFAULT_SETTINGS).startingChips.toLocaleString()}칩으로 대기실에 돌아갑니다. 칩 증감 순위표(순수익)도 0부터 다시 시작해요. 오늘 기록은 유지됩니다.`, [{ text: '취소', style: 'cancel' }, { text: '준비', onPress: onReset }])} /></View>}</View>
      </> : me ? <ActionBar hand={hand} playerId={playerId} connected={connected} inBB={inBB} preAction={room.preAction?.handId === hand.id ? room.preAction.action : null}
        onAct={action => onAct(action)} onOpenRaise={() => setPanel('raise')} onPreAction={action => onPreAction?.(action)} /> : null}
      <ParticipationBanner compact room={room} playerId={playerId} connected={connected} onCancelSeat={onCancelSeat} />
    </View>
    {runout?.phase === 'squeezing' && runout.playerId === playerId && runout.card && <RiverSqueeze key={hand.id} card={runout.card} deadline={runout.deadline} connected={connected} onReveal={() => onRevealRiver(hand.id)} />}
    <Modal visible={panel !== null} transparent animationType="fade" onRequestClose={() => setPanel(null)}>
      <KeyboardAvoidingView enabled={Platform.OS !== 'web'} testID="web-modal-overlay" behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={[styles.overlay, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
        <View testID="web-modal-panel" style={styles.panel}>
          <View style={styles.row}><Text style={styles.title}>{panel === 'raise' ? (raiseKindLabel(hand) + ' 금액') : '이번 판 결과'}</Text><Pressable android_disableSound accessibilityRole="button" onPress={() => setPanel(null)} style={styles.link}><Text style={styles.gold}>닫기 ✕</Text></Pressable></View>
          {panel === 'raise' && legal && <RaisePanel key={`${hand.id}:${hand.street}:${legal.minRaiseTo}:${legal.maxRaiseTo}`} hand={hand} legal={legal} inBB={inBB} connected={connected}
            onSubmit={(action, amount) => { setPanel(null); if (amount === undefined) onAct(action); else onAct(action, amount); }} />}
          {panel === 'result' && <>
            {results.slice(page * 3, page * 3 + 3).map((line, i) => <Text key={i} style={styles.result}>{line}</Text>)}
            <View style={styles.row}><View style={styles.grow}><ActionButton compact title="이전" secondary disabled={page === 0} onPress={() => setPage(p => p - 1)} /></View><Text style={styles.text}>{page + 1}/{Math.max(1, Math.ceil(results.length / 3))}</Text><View style={styles.grow}><ActionButton compact title="다음" secondary disabled={(page + 1) * 3 >= results.length} onPress={() => setPage(p => p + 1)} /></View></View>
          </>}
        </View>
      </KeyboardAvoidingView>
    </Modal>
    <HandReviewButton room={room} playerId={playerId} inBB={inBB} details={social?.reviewDetails} onRequest={social?.requestReview} onRelease={social?.releaseReview} failed={social?.reviewFailed} />
    <BuyInSheet room={room} playerId={playerId} connected={connected} seat={pickSeat} onClose={() => setPickSeat(null)} onRequestSeat={onRequestSeat} />
    <SideMenuDrawer room={room} playerId={playerId} connected={connected} open={menuOpen} onClose={() => setMenuOpen(false)}
      onLeave={leave} onStandUp={onStandUp} onResolveSeat={onResolveSeat} onRequestRebuy={onRequestRebuy} onCancelRebuy={onCancelRebuy} onResolveRebuy={onResolveRebuy} />
  </View>;
}
const styles = StyleSheet.create({
  action: { flex: 1, height: 54, borderRadius: 18, justifyContent: 'center', alignItems: 'center' },
  foldAction: { backgroundColor: '#172822' }, callAction: { backgroundColor: '#1C352C' }, raiseAction: { backgroundColor: '#D6FF94' },
  actionText: { color: '#F3F7F2', fontSize: 15, fontWeight: '700' }, raiseText: { color: '#14251B' }, actionAmount: { color: '#BDD0C6', fontSize: 11, marginTop: 2 },
  panelAction: { minHeight: 52, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
  allInAction: { marginTop: 14, backgroundColor: '#492324' }, allInText: { color: '#FF9C9C', fontSize: 15, fontWeight: '700' },
  disabled: { opacity: .4 }, screen: { flex: 1, backgroundColor: '#07130F' }, unit: { minHeight: 44, paddingHorizontal: 8, justifyContent: 'center' }, selected: { backgroundColor: '#3C5946' }, header: { paddingHorizontal: 10, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  meta: { color: '#9CB6A9', fontSize: 10 }, title: { color: '#F3F7F2', fontSize: 15, fontWeight: '700' }, link: { padding: 12, minHeight: 44, justifyContent: 'center' },
  ribbon: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 }, gold: { color: '#D6FF94', fontSize: 13, fontWeight: '700' },
  table: { flex: 1, minHeight: 0, marginHorizontal: 12, maxWidth: 560, width: 'auto' }, footer: { minHeight: 72, paddingHorizontal: 12, paddingVertical: 9, gap: 8 },
  error: { color: '#FFB4AA', fontSize: 12 }, text: { color: '#B2C4B8', fontSize: 12 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'space-between' }, grow: { flex: 1 },
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#000B', paddingHorizontal: 16 }, panel: { width: '100%', maxWidth: 480, backgroundColor: '#14271F', padding: 16, borderRadius: 22, gap: 10 },
  preset: { flex: 1, minHeight: 44, backgroundColor: '#263D32', borderRadius: 10, justifyContent: 'center', alignItems: 'center' }, input: { backgroundColor: '#091B12', color: '#F3F7F2', padding: 12, borderRadius: 10, fontSize: 18, minHeight: 48 }, result: { color: '#DCE9DF', fontSize: 13, lineHeight: 20 },
});
