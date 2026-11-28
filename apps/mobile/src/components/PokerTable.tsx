import { AllInEquity, CurrentHandLabel, PotDetails, TurnTimer, WinningFive } from './GameInformation';
import type { CardPresentationState, CardMotion } from '../services/cardPresentation';
import { WinnerGlow } from './WinnerGlow';
import { chipLabel } from '../services/betting';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { HandPlayer, HoldemView, LobbyRoom } from '@boardgame/shared';
import { PlayingCard } from './PokerCards';
import { canPickSeat, handRunning, legacySeats, viewerSeat } from '../services/participation';
import { ringSlots, rowTops, seatRing } from '../services/tableLayout';
import { seatInfo, TableSeat } from './TableSeat';
import { handPlayerStatus, handSeatOf, showContribution } from '../services/handStatus';
import type { ReactionId, Card } from '@boardgame/shared';
import type { LiveReaction } from '../services/RoomClient';
import { boardCards, canEmote, canShowCard, rabbitAvailable, throwTarget, visibleCards, type PickerState } from '../services/social';
import { ReactionLayer, ReactionPicker, type SeatPoints } from './Reactions';

/** FT-FEAT-011 table interactions (all optional: older servers and tests draw the table without them). */
export interface TableSocial {
  reactions: LiveReaction[];
  rabbit: { handId: string; cards: Card[] } | null;
  /** Flip motions for cards that became visible after settlement (useRevealMotions). */
  reveals: Record<string, CardMotion>;
  picker: PickerState | null;
  reactionReady: boolean;
  onPicker: (picker: PickerState | null) => void;
  onReact: (kind: ReactionId, targetId?: string) => void;
  onRabbit: () => void;
  onShowCard: (index: 0 | 1) => void;
}

function Seat({ player, hand, room, seconds, inBB, holeMotion, hideHole, reveals, onPress }: { hideHole?: boolean; holeMotion?: CardMotion; inBB: boolean; player: HandPlayer; hand: HoldemView; room: LobbyRoom; seconds: number;
  reveals?: Record<string, CardMotion>; onPress?: () => void }) {
  const active = player.id === hand.actorId;
  const winner = hand.payouts.some(p => p.playerId === player.id && p.amount > 0);
  const cards = visibleCards(player);
  const body = <View style={[styles.seat, active && styles.activeSeat, player.folded && styles.folded]}>
    {winner && <WinnerGlow key={hand.id} />}
    <View testID="web-seat-head" style={styles.seatHead}><Text style={[styles.avatar, active && styles.active, winner && styles.winner]}>{player.nickname.slice(0, 1).toUpperCase()}</Text><View style={styles.seatInfo}><Text testID="web-seat-name" accessibilityLabel={player.nickname} numberOfLines={1} style={styles.name}>{player.nickname}</Text><Text style={styles.stack}>{chipLabel(player.stack, hand.bigBlind, inBB)}</Text></View></View>
    <View style={styles.cards}>{[0, 1].map(i => <PlayingCard key={i} card={hideHole ? undefined : cards[i]} width={24} motion={reveals?.[`p:${player.id}:${i}`] ?? holeMotion} />)}</View>
    <Text numberOfLines={1} style={[styles.seatStatus, winner && styles.winnerLabel]}>{handPlayerStatus(player, hand, room, seconds)}</Text>
    {showContribution(player, room) && <Text numberOfLines={1} style={styles.seatStatus}>팟 기여 {chipLabel(player.totalBet, hand.bigBlind, inBB)}</Text>}
    <View style={styles.badges}>{player.id === hand.dealerId && <Text style={styles.badge}>D</Text>}{player.id === hand.smallBlindId && <Text style={styles.badge}>SB</Text>}{player.id === hand.bigBlindId && <Text style={styles.badge}>BB</Text>}</View>
    <TurnTimer durationMs={(room.settings?.turnSeconds ?? 30) * 1000} hand={hand} playerId={player.id} seconds={seconds} />
  </View>;
  // Touching another player's seat opens the throw menu (FT-FEAT-011).
  return onPress ? <Pressable testID="seat-touch" accessibilityRole="button" accessibilityLabel={`${player.nickname} 에게 이모티콘`} android_disableSound onPress={onPress}>{body}</Pressable> : body;
}
const positions = (count: number): [number, number][] => {
  if (count >= 6) {
    const sides = Math.floor((count - 1) / 2);
    const top = count % 2 === 0 ? [[1 / 3, 0], [2 / 3, 0]] : [[.5, 0]];
    return [...Array.from({length:sides}, (_, i) => [0, 1 - i / sides]), ...top,
      ...Array.from({length:sides}, (_, i) => [1, (i + 1) / sides])] as [number, number][];
  }
  switch (count) {
    case 1: return [[.5, 0]];
    case 2: return [[0, 0], [1, 0]];
    case 3: return [[0, 1], [.5, 0], [1, 1]];
    case 4: return [[0, 1], [0, 0], [1, 0], [1, 1]];
    default: return [[0, 1], [0, 0], [.5, 0], [1, 0], [1, 1]];
  }
};
type TableProps = {
  social?: TableSocial;
  presentation?: CardPresentationState; room: LobbyRoom; playerId: string | null; seconds: number; inBB?: boolean; connected: boolean; width: number; height: number;
  onReveal: (handId: string) => void;
  /** Empty physical seat pressed (opens the buy-in sheet). */
  onPickSeat?: (seat: number) => void;
};
export function PokerTable(props: TableProps) {
  // Servers with fixed seats: draw every physical seat. Older servers: the dealt players only.
  return props.room.seatCount !== undefined && !legacySeats(props.room) ? <PhysicalTable {...props} /> : <DealtTable {...props} />;
}
function DealtTable({ room, playerId, seconds, inBB = false, connected, onReveal, width, height, presentation }: TableProps) {
  const hand = room.holdem!;
  const visual = presentation?.handId === hand.id ? presentation : undefined;
  const index = hand.players.findIndex(p => p.id === playerId);
  const me = hand.players[index];
  const winners = hand.payouts.filter(p => p.amount > 0);
  const myWin = winners.find(p => p.playerId === playerId);
  const winnerNames = winners.map(p => hand.players.find(player => player.id === p.playerId)?.nickname ?? '플레이어').join(' · ');
  // Preserve clockwise server seat order while rotating the local player to the bottom.
  const ordered = index >= 0 ? [...hand.players.slice(index + 1), ...hand.players.slice(0, index)] : hand.players;
  const slots = positions(ordered.length);
  const viewportHeight = height;
  const dense = ordered.length >= 6;
  // Keep controls outside the scroll area; preserve readable seat sizes on small screens.
  if (dense) height = Math.max(height, (Math.floor((ordered.length - 1) / 2) + 1) * 156 + (me ? 180 : 0));
  const landscape = Platform.OS === 'web' && height < 360 && width > 400;
  const heroHeight = me ? (hand.canReveal ? 168 : 152) : 0;
  const fieldHeight = height - heroHeight;
  const compact = fieldHeight < 290;
  const seatWidth = Platform.OS === 'web' ? Math.min(112, Math.floor(width / 3) - 8) : width < 350 ? 76 : 86;
  const cardWidth = Math.max(19, Math.min(landscape ? 30 : 44, (width - 54) / 5, dense ? (width - seatWidth * 2 - 24) / 5 : 44));
  const table = <View style={[styles.arena, { height, width }]}>
    <View style={[styles.rail, { bottom: heroHeight + 10, top: 30 }]}><View style={styles.felt}><View style={styles.innerLine} /><Text style={[styles.feltBrand, compact && { opacity: 0 }]}>TEXAS HOLD’EM</Text></View></View>
    {ordered.map((p, i) => {
      // Each participant has a distinct clockwise position, including spectators viewing all ten.
      const [x, y] = slots[i] ?? [.5, 1];
      return <View key={p.id} testID="web-seat" accessibilityLabel={`${p.nickname} 자리`} style={[styles.position, { width: seatWidth, left: x * (width - seatWidth), top: 6 + y * Math.max(0, fieldHeight - (dense ? 156 : 130)) }]}><Seat player={p} hand={hand} room={room} seconds={seconds} inBB={inBB} holeMotion={visual?.hole} hideHole={visual?.holePending} />{p.roundBet > 0 && <Text numberOfLines={1} style={styles.betChip}>● {chipLabel(p.roundBet, hand.bigBlind, inBB)}</Text>}</View>;
    })}
    <View testID="web-community" style={[styles.community, { top: landscape ? 100 : Math.max(100, (fieldHeight - 96) / 2), gap: compact ? 1 : 5 }]}>

      <PotDetails hand={hand} inBB={inBB} />
      <View style={styles.board}>{Array.from({ length: 5 }, (_, i) => <PlayingCard key={`${hand.id}-${i}`} card={i < (visual?.boardCount ?? hand.board.length) ? hand.board[i] : undefined} width={cardWidth} motion={visual?.board[i]} />)}</View>
      <Text accessibilityLiveRegion="polite" numberOfLines={2} style={winners.length ? styles.winnerSummary : styles.blinds}>{winners.length ? `★ ${winnerNames} 승리` : `BLINDS ${hand.smallBlind} / ${hand.bigBlind}`}</Text>
      <AllInEquity hand={hand} />
      <WinningFive hand={hand} />
    </View>
    {me && <View testID="web-hero" style={[styles.hero, hand.actorId === me.id && styles.activeSeat, { top: fieldHeight + 3 }]}>
      {myWin && <WinnerGlow key={hand.id} />}
      <View style={styles.heroHeader}><Text style={styles.heroName}>{me.nickname} <Text style={myWin ? styles.heroWinLabel : styles.you}>{myWin ? '★ WINNER' : 'YOU'}</Text> {me.id === hand.dealerId ? 'Ⓓ' : ''}</Text><Text style={styles.heroStack}>{chipLabel(me.stack, hand.bigBlind, inBB)}</Text></View>
      {<View style={styles.heroCards}>{[0, 1].map(i => <View key={i} style={{ transform: [{ rotate: i === 0 ? '-7deg' : '7deg' }] }}><PlayingCard card={visual?.holePending ? undefined : me.cards?.[i]} width={landscape ? 34 : 44} motion={visual?.hole} /></View>)}</View>}
      <CurrentHandLabel hand={hand} playerId={playerId} boardCount={visual?.boardCount} hidden={visual?.holePending} />
      <TurnTimer durationMs={(room.settings?.turnSeconds ?? 30) * 1000} hand={hand} playerId={me.id} seconds={seconds} />
      {hand.canReveal && <Pressable accessibilityRole="button" disabled={!connected} onPress={() => onReveal(hand.id)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={styles.heroStatus}>내 패 모두에게 공개</Text></Pressable>}
      {!hand.canReveal && <Text style={[styles.heroStatus, myWin && styles.gold]}>{myWin ? `지급 ${chipLabel(myWin.amount, hand.bigBlind, inBB)} · ${myWin.handName}` : me.folded ? '이번 판 폴드' : hand.street === 'complete' ? me.revealed ? '모두에게 공개된 패' : '나만 볼 수 있는 패' : `${hand.actorId === me.id ? `내 차례 · ${seconds}초` : '나만 볼 수 있는 패'}  ·  베팅 ${chipLabel(me.roundBet, hand.bigBlind, inBB)}`}</Text>}
    </View>}
  </View>;
  return dense ? <ScrollView testID="table-seat-scroll" style={{width, height:viewportHeight}}>{table}</ScrollView> : table;
}
// Leave room for fractional font metrics on Windows (blind/status rows exceed 128px).
const FULL_ROW = 156, EMPTY_ROW = 56, EMPTY_WIDTH = 58, HISTORY_TOGGLE = 32;
/** All physical seats around the felt; the viewer's own seat is the hero area at the bottom centre. */
function PhysicalTable({ room, playerId, seconds, inBB = false, connected, onReveal, onPickSeat, width, height: viewportHeight, presentation, social }: TableProps) {
  const hand = room.holdem!;
  const visual = presentation?.handId === hand.id ? presentation : undefined;
  const handBySeat = new Map<number, HandPlayer>();
  // Hand participants keep their hand seat until the hand ends, even after leaving the room.
  for (const p of hand.players) { const seat = handSeatOf(room, p.id); if (seat !== undefined && !handBySeat.has(seat)) handBySeat.set(seat, p); }
  // The viewer's seat goes to the bottom, unless a player from this hand still occupies it there.
  const own = viewerSeat(room, playerId);
  const mine = own !== null && handBySeat.has(own) && handBySeat.get(own)!.id !== playerId ? null : own;
  const me = hand.players.find(p => p.id === playerId);
  const winners = hand.payouts.filter(p => p.amount > 0);
  const myWin = winners.find(p => p.playerId === playerId);
  const winnerNames = winners.map(p => hand.players.find(player => player.id === p.playerId)?.nickname ?? '플레이어').join(' · ');
  const slots = ringSlots(seatRing(room.seatCount!, mine));
  const heroHeight = me ? (hand.canReveal ? 168 : 152) : mine !== null ? 56 : 0;
  const { tops, needed } = rowTops(slots, seat => handBySeat.has(seat), FULL_ROW, EMPTY_ROW, viewportHeight - heroHeight - 12);
  const height = Math.max(viewportHeight, needed + heroHeight + 12);
  const fieldHeight = height - heroHeight;
  const landscape = Platform.OS === 'web' && viewportHeight < 360 && width > 400;
  const compact = fieldHeight < 290;
  const seatWidth = Platform.OS === 'web' ? Math.min(112, Math.floor(width / 3) - 8) : width < 350 ? 76 : 86;
  const side = slots.some(s => (s.x === 0 || s.x === 1) && handBySeat.has(s.seat)) ? seatWidth : EMPTY_WIDTH;
  const cardWidth = Math.max(19, Math.min(landscape ? 30 : 44, (width - 54) / 5, (width - side * 2 - 24) / 5));
  const pickable = !!onPickSeat && canPickSeat(room, playerId, connected);
  const blink = handRunning(room);
  // FT-FEAT-011: where each seat is on screen (reaction start/end points and picker anchor).
  const points: SeatPoints = {};
  const throwAt = (id: string, seat: number) => social && connected && throwTarget(room, id, playerId) ? () => social.onPicker({ mode: 'throw', targetId: id, seat }) : undefined;
  const emote = social && connected && canEmote(room, playerId) ? () => social.onPicker({ mode: 'emote' }) : undefined;
  const rabbit = social && rabbitAvailable(room, social.rabbit);
  const table = <View style={[styles.arena, { height, width }]}>
    <View style={[styles.rail, { bottom: heroHeight + 10, top: 30 }]}><View style={styles.felt}><View style={styles.innerLine} /><Text style={[styles.feltBrand, compact && { opacity: 0 }]}>TEXAS HOLD’EM</Text></View></View>
    {slots.map(slot => {
      const dealt = handBySeat.get(slot.seat);
      const info = seatInfo(room, slot.seat, playerId);
      const w = dealt || info.occupied || info.reserved ? seatWidth : EMPTY_WIDTH;
      // Touchable seat buttons on the right edge stay clear of the hand-history toggle (36 px at the screen edge; the table has a 12 px margin).
      const left = !dealt && slot.x === 1 ? width - w - HISTORY_TOGGLE : slot.x * (width - w);
      const style = { width: w, left, top: 6 + tops[slot.row] };
      points[slot.seat] = { x: left + w / 2, y: 6 + tops[slot.row] + 18 };
      if (dealt) return <View key={slot.seat} testID="web-seat" accessibilityLabel={`${dealt.nickname} 자리`} style={[styles.position, style]}><Seat player={dealt} hand={hand} room={room} seconds={seconds} inBB={inBB} holeMotion={visual?.hole} hideHole={visual?.holePending} reveals={social?.reveals} onPress={throwAt(dealt.id, slot.seat)} />{dealt.roundBet > 0 && <Text numberOfLines={1} style={styles.betChip}>● {chipLabel(dealt.roundBet, hand.bigBlind, inBB)}</Text>}</View>;
      const occupant = room.players.find(p => p.seat === slot.seat);
      return <View key={slot.seat} style={[styles.position, style]}><TableSeat info={info} pickable={pickable} blink={blink} width={w} stack={occupant?.stack} onPress={seat => onPickSeat?.(seat)}
        onPressOccupied={occupant ? occupant.id === playerId ? emote : throwAt(occupant.id, slot.seat) : undefined} /></View>;
    })}
    <View testID="web-community" style={[styles.community, { top: landscape ? 100 : Math.max(100, (fieldHeight - 96) / 2), gap: compact ? 1 : 5 }]}>
      <PotDetails hand={hand} inBB={inBB} />
      <View style={styles.board}>{boardCards(hand, social?.rabbit, visual?.boardCount ?? hand.board.length).map((slot, i) => <PlayingCard key={`${hand.id}-${i}`} card={slot.card} width={cardWidth} motion={slot.rabbit ? social?.reveals[`rabbit:${i}`] : visual?.board[i]} />)}</View>
      {rabbit && <Pressable testID="rabbit-hunt" accessibilityRole="button" accessibilityLabel="래빗 헌팅" disabled={!connected} onPress={social!.onRabbit} style={styles.rabbit}><Text style={styles.rabbitIcon}>🐇</Text></Pressable>}
      <Text accessibilityLiveRegion="polite" numberOfLines={2} style={winners.length ? styles.winnerSummary : styles.blinds}>{winners.length ? `★ ${winnerNames} 승리` : `BLINDS ${hand.smallBlind} / ${hand.bigBlind}`}</Text>
      <AllInEquity hand={hand} />
      <WinningFive hand={hand} />
    </View>
    {me && <View testID="web-hero" style={[styles.hero, hand.actorId === me.id && styles.activeSeat, { top: fieldHeight + 3 }]}>
      {myWin && <WinnerGlow key={hand.id} />}
      <Pressable testID="hero-emote" accessibilityRole="button" accessibilityLabel="내 이모티콘" android_disableSound disabled={!emote} onPress={emote} style={styles.heroHeader}><Text style={styles.heroName}>{me.nickname} <Text style={myWin ? styles.heroWinLabel : styles.you}>{myWin ? '★ WINNER' : 'YOU'}</Text> {me.id === hand.dealerId ? 'Ⓓ' : ''}</Text><Text style={styles.heroStack}>{chipLabel(me.stack, hand.bigBlind, inBB)}</Text></Pressable>
      {<View style={styles.heroCards}>{[0, 1].map(i => { const index = i as 0 | 1, card = <PlayingCard card={visual?.holePending ? undefined : me.cards?.[i]} width={landscape ? 34 : 44} motion={visual?.hole} />;
        // Settled hand: touch a card to show it; a shown card stays lifted (it cannot be hidden again).
        const shown = !!me.shownCards?.[i] || (me.revealed && hand.street === 'complete');
        const style = { transform: [{ rotate: i === 0 ? '-7deg' : '7deg' }, { translateY: shown ? -8 : 0 }] };
        return social && connected && canShowCard(room, playerId, index)
          ? <Pressable key={i} testID={`show-card-${i}`} accessibilityRole="button" accessibilityLabel={`${i + 1}번째 카드 공개`} android_disableSound onPress={() => social.onShowCard(index)} style={style}>{card}</Pressable>
          : <View key={i} testID={shown ? `shown-card-${i}` : undefined} style={style}>{card}</View>; })}</View>}
      <CurrentHandLabel hand={hand} playerId={playerId} boardCount={visual?.boardCount} hidden={visual?.holePending} />
      <TurnTimer durationMs={(room.settings?.turnSeconds ?? 30) * 1000} hand={hand} playerId={me.id} seconds={seconds} />
      {hand.canReveal && !social && <Pressable accessibilityRole="button" disabled={!connected} onPress={() => onReveal(hand.id)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={styles.heroStatus}>내 패 모두에게 공개</Text></Pressable>}
      {(!hand.canReveal || !!social) && <Text style={[styles.heroStatus, myWin && styles.gold]}>{myWin ? `지급 ${chipLabel(myWin.amount, hand.bigBlind, inBB)} · ${myWin.handName}` : me.folded ? '이번 판 폴드' : hand.street === 'complete' ? me.revealed ? '모두에게 공개된 패' : '나만 볼 수 있는 패' : `${hand.actorId === me.id ? `내 차례 · ${seconds}초` : '나만 볼 수 있는 패'}  ·  베팅 ${chipLabel(me.roundBet, hand.bigBlind, inBB)}`}</Text>}
    </View>}
    {!me && mine !== null && <View testID="web-hero-waiting" style={[styles.position, { width: seatWidth, left: (width - seatWidth) / 2, top: fieldHeight + 4 }]}>
      <TableSeat info={seatInfo(room, mine, playerId)} pickable={false} width={seatWidth} stack={room.players.find(p => p.id === playerId)?.stack} onPress={() => {}} onPressOccupied={emote} />
    </View>}
    {social && <ReactionLayer reactions={social.reactions} points={mine === null ? points : { ...points, [mine]: { x: width / 2, y: fieldHeight + 16 } }} />}
    {social?.picker && (() => { const at = social.picker.mode === 'emote' ? (mine === null ? undefined : { x: width / 2, y: fieldHeight + 16 }) : points[social.picker.seat];
      const target = social.picker.mode === 'throw' ? social.picker.targetId : undefined;
      return at ? <ReactionPicker mode={social.picker.mode} at={at} width={width} ready={social.reactionReady} onPick={kind => social.onReact(kind, target)} onClose={() => social.onPicker(null)} /> : null; })()}
  </View>;
  return height > viewportHeight ? <ScrollView testID="table-seat-scroll" style={{ width, height: viewportHeight }}>{table}</ScrollView> : table;
}
const styles = StyleSheet.create({
  activeSeat: { borderWidth: 1, borderColor: '#D6FF94', borderRadius: 8, backgroundColor: '#264C3F' },
  winnerLabel: { color: '#D6FF94', fontSize: 11, fontWeight: '700', letterSpacing: .5 },
  winnerSummary: { color: '#D6FF94', fontSize: 14, fontWeight: '700', textAlign: 'center', maxWidth: '90%' },
  heroWinLabel: { color: '#D6FF94', fontSize: 12, fontWeight: '700' },
  arena: { height: 590, position: 'relative' }, rail: { position: 'absolute', top: 58, bottom: 145, left: 23, right: 23, borderRadius: 170, padding: 6, backgroundColor: '#26423A' },
  felt: { flex: 1, borderRadius: 160, backgroundColor: '#196452', overflow: 'hidden', justifyContent: 'flex-end', alignItems: 'center' }, innerLine: { position: 'absolute', top: 16, bottom: 16, left: 12, right: 12, borderRadius: 150, borderWidth: 1, borderColor: '#347865' },
  feltBrand: { color: '#43816C', fontSize: 10, fontWeight: '500', letterSpacing: 2, textAlign: 'center', marginBottom: 90 },
  position: { position: 'absolute', zIndex: 2 }, seat: { padding: 3, borderWidth: 1, borderColor: 'transparent', borderRadius: 8, gap: 3, alignItems: 'center' }, active: { backgroundColor: '#D6FF94', color: '#14251B' }, winner: { backgroundColor: '#D6FF94', color: '#14251B' }, folded: { opacity: .45 },
  seatHead: { paddingVertical: 4, flexDirection: 'row', alignItems: 'center', gap: 5, width: '100%' }, avatar: { width: 26, height: 26, borderRadius: 13, backgroundColor: '#3D665B', color: '#F3F7F2', textAlign: 'center', lineHeight: 26, fontWeight: '700' }, seatInfo: { flex: 1 }, name: { color: '#F3F7F2', fontWeight: '600', fontSize: 11 }, stack: { color: '#F3F7F2', fontSize: 11, marginTop: 2 },
  cards: { flexDirection: 'row', gap: 4 }, seatStatus: { color: '#B3CCC0', fontSize: 10 }, gold: { color: '#D6FF94', fontWeight: '700' }, badges: { position: 'absolute', right: 0, top: -9, flexDirection: 'row', gap: 4 }, badge: { color: '#D6FF94', fontSize: 9, fontWeight: '700' }, track: { height: 3, width: '100%', backgroundColor: '#254438', borderRadius: 2 }, timer: { height: 3, backgroundColor: '#D6FF94', borderRadius: 2 },
  community: { position: 'absolute', top: 200, left: 0, right: 0, alignItems: 'center', gap: 5 }, pot: { color: '#F3F7F2', fontSize: 18, fontWeight: '700' }, board: { flexDirection: 'row', gap: 4, marginVertical: 2 }, blinds: { color: '#AACDBD', fontSize: 9, letterSpacing: 1.5 },
  hero: { position: 'absolute', top: 430, left: 20, right: 20, alignItems: 'center' },
  rabbit: { minWidth: 44, minHeight: 36, alignItems: 'center', justifyContent: 'center' }, rabbitIcon: { fontSize: 22 }, betChip: { alignSelf: 'center', color: '#E4F3E9', paddingVertical: 2, fontSize: 10 }, heroHeader: { flexDirection: 'row', justifyContent: 'center', gap: 16, marginBottom: 6 }, heroName: { color: '#F3F7F2', fontWeight: '700', fontSize: 14 }, you: { color: '#D6FF94', fontSize: 9 }, heroStack: { color: '#F3F7F2', fontWeight: '700', fontSize: 14 }, heroCards: { flexDirection: 'row', gap: 12, paddingTop: 3 }, heroStatus: { marginTop: 5, color: '#B3CCC0', fontSize: 11 },
});
