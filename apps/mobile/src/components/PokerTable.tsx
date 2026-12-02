import { AllInEquity, CurrentHandLabel, PotDetails, WinningFive } from './GameInformation';
import type { CardPresentationState, CardMotion } from '../services/cardPresentation';
import { chipLabel } from '../services/betting';
import type { ReactNode } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { HandPlayer, HoldemView, LobbyRoom } from '@boardgame/shared';
import { PlayingCard } from './PokerCards';
import { FoldRevealCard, type CardLook } from './FoldRevealCard';
import { canReserve } from '../services/showReserve';
import { canPickSeat, handRunning, legacySeats, viewerSeat } from '../services/participation';
import { seatRing } from '../services/tableLayout';
import { seatInfo, TableSeat } from './TableSeat';
import { handSeatOf, showContribution } from '../services/handStatus';
import type { ReactionId, Card } from '@boardgame/shared';
import type { LiveReaction } from '../services/RoomClient';
import { boardCards, canEmote, canShowCard, chosenOpen, rabbitAvailable, throwTarget, visibleCards, type PickerState } from '../services/social';
import { ReactionLayer, ReactionPicker, type SeatPoints } from './Reactions';
import { stageLayout, type StageLayout, type StageSlot } from '../services/tableStage';
import { placeBets, type BetBox, type BetEntry, type BetVariant } from '../services/betPlacement';
import { ChipStack } from './PokerChip';
import { tableSkinFor } from '../design/tableSkins';
import { EmptySeatPanel, PlayerPanel, type Badge } from './PlayerPanel';
import { animalFor, compactChips, heroMetrics, panelMetrics, panelStateFor, type PanelMetrics } from '../services/playerPanel';
import { colors, font, gold } from '../design/tokens';
import { boardMark, holeMark, winningHighlight, type WinHighlight, type WinMarkKind } from '../services/gameInformation';
import { WinMark } from './WinMark';
/** The card as is, or inside its winning-hand mark (only when there is one, so the usual tree is unchanged). */
const winWrap = (mark: WinMarkKind, width: number, card: ReactNode, key?: string) => mark ? <WinMark key={key} mark={mark} width={width}>{card}</WinMark> : card;

// 6-3 in-game table: the supplied portrait table artwork drawn at its own aspect ratio, with seat
// panels, cards and the pot placed in the artwork's coordinates (services/tableStage). Presentation
// only — seat assignment/order, actions and settlement all come from the server state as before.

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
  /** After settlement: show a hidden own card, or hide a shown one (FT-UI-026; older servers: show only). */
  onShowCard: (index: 0 | 1) => void;
  /** Whether own card `index` takes that touch now (absent: the older show-only rule). */
  canTapCard?: (index: 0 | 1) => boolean;
  /** FT-UI-026: my local "show after the hand" choices (folded, hand running) and their toggle. */
  reserved?: [boolean, boolean];
  onReserve?: (index: 0 | 1) => void;
}
/** A card on the table because its owner chose to show it (fold, win without showdown) — drawn with the gold "shown" look. Showdown cards are not. */
const chosenShown = chosenOpen;
/** FT-UI-026 look of a seat card for everyone else: grey back after a fold, gold once shown. */
const seatLook = (p: HandPlayer, hand: HoldemView, i: number): CardLook => chosenShown(p, hand, i) ? 'shown' : p.folded ? 'folded' : 'live';

/** 6-4-5 winning five, once the board and the hole cards are fully on screen (not during the run-out or a pending deal). */
const tableWin = (hand: HoldemView, visual?: CardPresentationState) =>
  visual?.holePending || (visual?.boardCount ?? hand.board.length) < 5 ? null : winningHighlight(hand);

/** D / SB / BB of a hand player. */
const badgesOf = (player: HandPlayer, hand: HoldemView) => [player.id === hand.dealerId && 'D', player.id === hand.smallBlindId && 'SB', player.id === hand.bigBlindId && 'BB'].filter(Boolean) as Badge[];
/** Stack label; the short form (1M, 12.5M) is used by the panel only when the full number does not fit. */
const stackText = (value: number, hand: HoldemView, inBB: boolean) => ({ stack: chipLabel(value, hand.bigBlind, inBB), stackShort: inBB ? undefined : compactChips(value) });
const turnMs = (hand: HoldemView, room: LobbyRoom) => hand.turnDurationMs ?? (room.settings?.turnSeconds ?? 30) * 1000;

/** FT-UI-021 bet pill: a chip pile (one svg, capped columns) and the unchanged amount label (chips or BB); size from the placement variant. */
function BetPill({ chips, label, testID, variant }: { chips: number; label: string; testID: string; variant: BetVariant }) {
  return <View testID={testID} {...({ dataSet: { betVariant: variant.name } } as object)} style={[styles.bet, { height: variant.h, borderRadius: variant.h / 2, gap: variant.gap, paddingLeft: variant.padLeft, paddingRight: variant.padRight }]}>
    {variant.chip > 0 && <ChipStack amount={chips} chipSize={variant.chip} maxColumns={variant.columns} maxPerColumn={variant.perColumn} label={false} />}
    <Text numberOfLines={1} style={styles.betText}>{label}</Text>
  </View>;
}
/**
 * A seat's bet spot: this street's bet, or — when there is none — the pot contribution of a player whose own
 * client may not show it any more (left / disconnected, handStatus.showContribution). Keeps the panel one line high.
 */
function betEntry(player: HandPlayer, hand: HoldemView, room: LobbyRoom, inBB: boolean): BetEntry | null {
  if (player.roundBet > 0) return { amount: player.roundBet, label: chipLabel(player.roundBet, hand.bigBlind, inBB) };
  if (showContribution(player, room)) return { amount: player.totalBet, label: `팟 기여 ${chipLabel(player.totalBet, hand.bigBlind, inBB)}` };
  return null;
}
/**
 * All bets of the table, placed together (services/betPlacement): inside the felt, toward the board from their own
 * seat, clear of cards, pot, panels, the viewer's block and each other, at their real rendered size.
 */
function TableBets({ stage, hand, inBB, seats, hero, heroPanelHeight }: { stage: StageLayout; hand: HoldemView; inBB: boolean; seats: (BetEntry | null)[]; hero: BetEntry | null; heroPanelHeight?: number }) {
  const potLabel = chipLabel(hand.potDisplay?.total ?? hand.pot, hand.bigBlind, inBB);
  // placeBets caches its last results, so the one-second timer re-render does not search again.
  const placed = placeBets({ stage, felt: tableSkinFor('holdem').felt, seats, hero, heroPanelHeight, potLabel });
  const pill = (box: BetBox | null, entry: BetEntry | null, testID: string, key: string) => box && entry
    ? <View key={key} pointerEvents="none" style={[styles.betSpot, { left: box.x, top: box.y + (box.h - box.variant.h) / 2 }]}><BetPill testID={testID} chips={entry.amount} label={entry.label} variant={box.variant} /></View> : null;
  return <>{placed.seats.map((box, i) => pill(box, seats[i], 'seat-bet', `b${i}`))}{pill(placed.hero, hero, 'hero-bet', 'hero')}</>;
}
/** 6-4-1 (FT-UI-022) dealt seat: animal avatar + black panel, one status pill, fixed size; cards keep their deal/reveal motion. */
function Seat({ player, hand, room, seconds, inBB, holeMotion, hideHole, reveals, onPress, layout, cardSide, win }: { win?: WinHighlight | null; hideHole?: boolean; holeMotion?: CardMotion; inBB: boolean; player: HandPlayer; hand: HoldemView; room: LobbyRoom; seconds: number;
  reveals?: Record<string, CardMotion>; onPress?: () => void; layout: PanelMetrics; cardSide: 'start' | 'end' }) {
  const cards = visibleCards(player);
  // FT-UI-026: a folded player's cards stay on the seat as grey, smaller backs (faces only when shown), so nobody's seat changes on a fold.
  const state = panelStateFor(player, hand, room, seconds);
  const body = <PlayerPanel name={player.nickname} {...stackText(player.stack, hand, inBB)} metrics={layout} state={state} animal={animalFor(player.id)} badges={badgesOf(player, hand)}
    cards={[0, 1].map(i => hideHole ? undefined : cards[i])} durationMs={turnMs(hand, room)} cardSide={cardSide} decorative={!!onPress}
    dimCards={false} renderCard={(card, i, w) => <FoldRevealCard look={seatLook(player, hand, i)} width={w} card={card} flipBack={hand.street === 'complete'}>{winWrap(holeMark(win ?? null, player.id, card), w, <PlayingCard card={card} width={w} motion={reveals?.[`p:${player.id}:${i}`] ?? holeMotion} />)}</FoldRevealCard>} />;
  // Touching another player's seat opens the throw menu (FT-FEAT-011).
  return onPress ? <Pressable testID="seat-touch" accessibilityRole="button" accessibilityLabel={`${player.nickname} 에게 이모티콘`} android_disableSound onPress={onPress}>{body}</Pressable> : body;
}
type TableProps = {
  social?: TableSocial;
  presentation?: CardPresentationState; room: LobbyRoom; playerId: string | null; seconds: number; inBB?: boolean; connected: boolean; width: number; height: number;
  /** Empty physical seat pressed (opens the buy-in sheet). */
  onPickSeat?: (seat: number) => void;
};
export function PokerTable(props: TableProps) {
  // Servers with fixed seats: draw every physical seat. Older servers: the dealt players only.
  return props.room.seatCount !== undefined && !legacySeats(props.room) ? <PhysicalTable {...props} /> : <DealtTable {...props} />;
}

/** Artwork, side fades and the community area shared by both table kinds. */
function Felt({ stage, width }: { stage: StageLayout; width: number }) {
  const skin = tableSkinFor('holdem'), { image } = stage;
  const fade = Math.min(48, Math.max(0, image.left));
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>
    <Image testID="table-art" accessibilityIgnoresInvertColors source={skin.asset.source} resizeMode="contain" style={{ position: 'absolute', left: image.left, top: image.top, width: image.width, height: image.height }} />
    {/* Soften the artwork's left/right edges into the room colour when the screen is wider than the table. */}
    {fade > 0 && [0, 1, 2, 3].map(i => <View key={i} style={{ position: 'absolute', top: image.top, height: image.height, width: fade / 4, left: image.left + i * fade / 4, backgroundColor: colors.background, opacity: 0.8 - i * 0.24 }} />)}
    {fade > 0 && [0, 1, 2, 3].map(i => <View key={'r' + i} style={{ position: 'absolute', top: image.top, height: image.height, width: fade / 4, left: Math.min(width, image.left + image.width) - (i + 1) * fade / 4, backgroundColor: colors.background, opacity: 0.8 - i * 0.24 }} />)}
  </View>;
}
function Community({ room, hand, stage, inBB, visual, social, connected, win }: { room: LobbyRoom; hand: HoldemView; stage: StageLayout; inBB: boolean; visual?: CardPresentationState; social?: TableSocial; connected: boolean; win: WinHighlight | null }) {
  const winners = hand.payouts.filter(p => p.amount > 0);
  const winnerNames = winners.map(p => hand.players.find(player => player.id === p.playerId)?.nickname ?? '플레이어').join(' · ');
  const { board, image } = stage;
  const rabbit = social && rabbitAvailable(room, social.rabbit);
  const gap = board.cards[1].left - board.cards[0].left - board.cardWidth;
  const info = <>
    {/* 6-4-5: the WINNER pill and the champagne panel already show who won; this line is for screen readers only. */}
    {winners.length > 0 && <Text testID="winner-announce" accessibilityLiveRegion="polite" style={styles.srOnly}>{winnerNames} 승리</Text>}
    <AllInEquity hand={hand} />
    <WinningFive hand={hand} />
  </>;
  return <View testID="web-community" pointerEvents="box-none" style={StyleSheet.absoluteFill}>
    <View pointerEvents="box-none" style={[styles.potRow, { top: board.bottom + Math.max(4, image.height * 0.008) }]}>
      <View testID="pot-pill" style={styles.pot}><PotDetails hand={hand} inBB={inBB} /></View>
      {rabbit && <Pressable testID="rabbit-hunt" accessibilityRole="button" accessibilityLabel="래빗 헌팅" disabled={!connected} onPress={social!.onRabbit} style={styles.rabbit}><Text style={styles.rabbitIcon}>🐇</Text></Pressable>}
    </View>
    <View testID="board-cards" pointerEvents="box-none" style={{ position: 'absolute', left: board.cards[0].left, top: board.cards[0].top, height: board.cardWidth * 1.4 }}>
      <View style={[styles.board, { gap }]}>{boardCards(hand, social?.rabbit, visual?.boardCount ?? hand.board.length).map((slot, i) => <PlayingCard key={`${hand.id}-${i}`} card={slot.card} width={board.cardWidth} motion={slot.rabbit ? social?.reveals[`rabbit:${i}`] : visual?.board[i]} />).map((card, i) => winWrap(boardMark(win, hand.board[i]), board.cardWidth, card, `${hand.id}-w${i}`))}</View>
    </View>
    <View pointerEvents="box-none" style={[styles.info, { left: image.left + image.width * 0.07, width: image.width * 0.86, bottom: stage.height - board.top + 6 }]}>{info}</View>
  </View>;
}

function Hero({ hand, room, me, playerId, seconds, inBB, connected, stage, visual, social, emote, win }: { win: WinHighlight | null; hand: HoldemView; room: LobbyRoom; me: HandPlayer; playerId: string | null; seconds: number; inBB: boolean; connected: boolean;
  stage: StageLayout; visual?: CardPresentationState; social?: TableSocial; emote?: () => void }) {
  const myWin = hand.payouts.find(p => p.amount > 0 && p.playerId === playerId);
  const { hero } = stage;
  // FT-BUG-023: no fold note (the dimmed cards already say it). The label and note lines keep fixed slots, so nothing
  // that appears or disappears (hand label hidden on fold, payout note) moves my cards or panel.
  // 6-4-4 wrap-up: no '모두에게 공개된 패' line (the cards themselves show it: gold = my choice, plain = showdown).
  const note = myWin ? `지급 ${chipLabel(myWin.amount, hand.bigBlind, inBB)} · ${myWin.handName}` : '';
  return <View testID="web-hero" style={[styles.hero, { width: hero.width, left: hero.centerX - hero.width / 2, bottom: stage.height - hero.bottom }]}>
    <View style={[styles.heroCards, { gap: Math.round(hero.cardWidth * 0.12) }]}>{[0, 1].map(i => { const index = i as 0 | 1, own = visual?.holePending ? undefined : me.cards?.[i];
      // FT-UI-026: folded → grey and smaller; while the hand runs a touch toggles the local "show after the hand" choice
      // (lift + gold, seen only here); after settlement, until the next hand, a touch shows a hidden card or hides a shown
      // one (one server event each). The look follows the server; my pending request only lifts the card until it lands.
      const shown = chosenShown(me, hand, i), reserved = !!social?.reserved?.[i];
      const look: CardLook = shown ? 'shown' : reserved ? 'reserved' : me.folded ? 'folded' : 'live';
      const card = <FoldRevealCard look={look} width={hero.cardWidth} card={own}>{winWrap(holeMark(win, me.id, own), hero.cardWidth, <PlayingCard card={own} width={hero.cardWidth} motion={visual?.hole} />)}</FoldRevealCard>;
      const box = { width: hero.cardWidth, height: hero.cardWidth * 1.4 };
      if (social?.onReserve && canReserve(hand, me) && !visual?.holePending) return <Pressable key={i} testID={`reserve-card-${i}`} accessibilityRole="button" accessibilityState={{ selected: reserved }}
        accessibilityLabel={`${i + 1}번째 카드 ${reserved ? '공개 예약 취소' : '핸드 후 공개 예약'}`} android_disableSound onPress={() => social.onReserve!(index)} style={box}>{card}</Pressable>;
      const tappable = social && connected && (social.canTapCard ? social.canTapCard(index) : canShowCard(room, playerId, index) && !reserved);
      return tappable
        ? <Pressable key={i} testID={shown ? `shown-card-${i}` : `show-card-${i}`} accessibilityRole="button" accessibilityState={{ selected: shown }}
          accessibilityLabel={`${i + 1}번째 카드 ${shown ? '다시 숨기기' : '공개'}`} android_disableSound onPress={() => social.onShowCard(index)} style={box}>{card}</Pressable>
        : <View key={i} testID={shown ? `shown-card-${i}` : undefined} style={box}>{card}</View>; })}</View>
    <View testID="hero-label-slot" style={styles.labelSlot}><CurrentHandLabel hand={hand} playerId={playerId} boardCount={visual?.boardCount} hidden={visual?.holePending} /></View>
    <Pressable testID="hero-emote" accessibilityRole="button" accessibilityLabel="내 이모티콘" android_disableSound disabled={!emote} onPress={emote} style={styles.heroPress}>
      <PlayerPanel variant="hero" decorative name={me.nickname} {...stackText(me.stack, hand, inBB)} metrics={heroMetrics(stage.image.width)} state={panelStateFor(me, hand, room, seconds)}
        animal={animalFor(me.id)} badges={badgesOf(me, hand)} durationMs={turnMs(hand, room)} />
    </Pressable>
    <View testID="hero-note-slot" style={styles.noteSlot}>{!!note && <Text numberOfLines={1} style={[styles.heroStatus, myWin && styles.gold]}>{note}</Text>}</View>
  </View>;
}

function Stage({ stage, width, viewportHeight, children }: { stage: StageLayout; width: number; viewportHeight: number; children: ReactNode }) {
  const table = <View style={[styles.arena, { height: stage.height, width }]}>{children}</View>;
  return stage.scroll ? <ScrollView testID="table-seat-scroll" style={{ width, height: viewportHeight }}>{table}</ScrollView> : table;
}
// Seat footprint; the panel row (not the card strip above it) sits on the anchor (pod.offset, FT-UI-022).
const podBox = (slot: StageSlot, pod: StageLayout['pod'], w = pod.width) => ({ width: w, left: slot.x - w / 2, top: slot.y + (pod.offset ?? 0) - pod.height / 2 });
const cardSideOf = (slot: StageSlot): 'start' | 'end' => slot.betAlign === 'end' ? 'end' : 'start';

function DealtTable({ room, playerId, seconds, inBB = false, connected, width, height, presentation }: TableProps) {
  const hand = room.holdem!;
  const visual = presentation?.handId === hand.id ? presentation : undefined;
  const index = hand.players.findIndex(p => p.id === playerId);
  const me = hand.players[index];
  // Preserve clockwise server seat order while rotating the local player to the bottom.
  const ordered = index >= 0 ? [...hand.players.slice(index + 1), ...hand.players.slice(0, index)] : hand.players;
  const stage = stageLayout(width, height, tableSkinFor('holdem'), ordered.length, !!me, panelMetrics, heroMetrics);
  const pod = panelMetrics(stage.image.width);
  const win = tableWin(hand, visual);
  return <Stage stage={stage} width={width} viewportHeight={height}>
    <Felt stage={stage} width={width} />
    {ordered.map((p, i) => {
      // Each participant has a distinct clockwise position, including spectators viewing all ten.
      const slot = stage.slots[i];
      return <View key={p.id} testID="web-seat" accessibilityLabel={`${p.nickname} 자리`} style={[styles.position, podBox(slot, stage.pod)]}>
        <Seat player={p} hand={hand} room={room} seconds={seconds} inBB={inBB} holeMotion={visual?.hole} hideHole={visual?.holePending} layout={pod} cardSide={cardSideOf(slot)} win={win} />
      </View>;
    })}
    <Community room={room} hand={hand} stage={stage} inBB={inBB} visual={visual} connected={connected} win={win} />
    <TableBets stage={stage} hand={hand} inBB={inBB} seats={ordered.map(p => betEntry(p, hand, room, inBB))} hero={me && me.roundBet > 0 && hand.street !== 'complete' ? betEntry(me, hand, room, inBB) : null}
      heroPanelHeight={me ? heroMetrics(stage.image.width).height + 16 : undefined} />
    {me && <Hero hand={hand} room={room} me={me} playerId={playerId} seconds={seconds} inBB={inBB} connected={connected} stage={stage} visual={visual} win={win} />}
  </Stage>;
}

/** All physical seats around the felt; the viewer's own seat is the hero area at the bottom centre. */
function PhysicalTable({ room, playerId, seconds, inBB = false, connected, onPickSeat, width, height: viewportHeight, presentation, social }: TableProps) {
  const hand = room.holdem!;
  const visual = presentation?.handId === hand.id ? presentation : undefined;
  const handBySeat = new Map<number, HandPlayer>();
  // Hand participants keep their hand seat until the hand ends, even after leaving the room.
  for (const p of hand.players) { const seat = handSeatOf(room, p.id); if (seat !== undefined && !handBySeat.has(seat)) handBySeat.set(seat, p); }
  // The viewer's seat goes to the bottom, unless a player from this hand still occupies it there.
  const own = viewerSeat(room, playerId);
  const mine = own !== null && handBySeat.has(own) && handBySeat.get(own)!.id !== playerId ? null : own;
  const me = hand.players.find(p => p.id === playerId);
  const ring = seatRing(room.seatCount!, mine);
  const stage = stageLayout(width, viewportHeight, tableSkinFor('holdem'), ring.length, mine !== null, panelMetrics, heroMetrics);
  const pod = panelMetrics(stage.image.width);
  const pickable = !!onPickSeat && canPickSeat(room, playerId, connected);
  const blink = handRunning(room);
  const win = tableWin(hand, visual);
  // FT-FEAT-011: where each seat is on screen (reaction start/end points and picker anchor).
  const points: SeatPoints = {};
  const heroPoint = { x: stage.hero.centerX, y: stage.hero.bottom - 30 };
  const throwAt = (id: string, seat: number) => social && connected && throwTarget(room, id, playerId) ? () => social.onPicker({ mode: 'throw', targetId: id, seat }) : undefined;
  const emote = social && connected && canEmote(room, playerId) ? () => social.onPicker({ mode: 'emote' }) : undefined;
  return <Stage stage={stage} width={width} viewportHeight={viewportHeight}>
    <Felt stage={stage} width={width} />
    {ring.map((seat, i) => {
      const slot = stage.slots[i];
      const dealt = handBySeat.get(seat);
      const info = seatInfo(room, seat, playerId);
      // Reactions start/end at the avatar, which sits on the seat anchor.
      points[seat] = { x: slot.x, y: slot.y };
      if (dealt) return <View key={seat} testID="web-seat" accessibilityLabel={`${dealt.nickname} 자리`} style={[styles.position, podBox(slot, stage.pod)]}>
        <Seat player={dealt} hand={hand} room={room} seconds={seconds} inBB={inBB} holeMotion={visual?.hole} hideHole={visual?.holePending} reveals={social?.reveals} onPress={throwAt(dealt.id, seat)} layout={pod} cardSide={cardSideOf(slot)} win={win} />
      </View>;
      const occupant = room.players.find(p => p.seat === seat);
      // Seats without a hand player keep TableSeat's button (labels, buy-in press, pulse) with the new look inside.
      const look = info.occupied && occupant
        ? <PlayerPanel decorative name={occupant.nickname} stack={(occupant.stack ?? 0).toLocaleString()} stackShort={compactChips(occupant.stack ?? 0)} metrics={pod} animal={animalFor(occupant.id)}
            state={{ connected: occupant.connected, held: !!occupant.seatHeldUntil, standingUp: !!occupant.standingUp }} />
        : <EmptySeatPanel decorative metrics={pod} kind={info.reserved ? 'pending' : pickable ? 'open' : 'idle'} />;
      return <View key={seat} style={[styles.position, podBox(slot, stage.pod)]}><TableSeat variant="table" info={info} pickable={pickable} blink={blink} width={pod.width} stack={occupant?.stack} onPress={s => onPickSeat?.(s)}
        onPressOccupied={occupant ? occupant.id === playerId ? emote : throwAt(occupant.id, seat) : undefined} panel={look} /></View>;
    })}
    <Community room={room} hand={hand} stage={stage} inBB={inBB} visual={visual} social={social} connected={connected} win={win} />
    <TableBets stage={stage} hand={hand} inBB={inBB} seats={ring.map(seat => { const d = handBySeat.get(seat); return d ? betEntry(d, hand, room, inBB) : null; })}
      hero={me && me.roundBet > 0 && hand.street !== 'complete' ? betEntry(me, hand, room, inBB) : null} heroPanelHeight={mine !== null ? heroMetrics(stage.image.width).height + 16 : undefined} />
    {me && <Hero hand={hand} room={room} me={me} playerId={playerId} seconds={seconds} inBB={inBB} connected={connected} stage={stage} visual={visual} social={social} emote={emote} win={win} />}
    {!me && mine !== null && (() => { const hm = heroMetrics(stage.image.width), self = room.players.find(p => p.id === playerId);
      return <View testID="web-hero-waiting" style={[styles.position, { width: hm.width, left: stage.hero.centerX - hm.width / 2, top: stage.hero.bottom - hm.height }]}>
        <TableSeat variant="table" info={seatInfo(room, mine, playerId)} pickable={false} width={hm.width} stack={self?.stack} onPress={() => {}} onPressOccupied={emote}
          panel={self ? <PlayerPanel variant="hero" decorative name={self.nickname} stack={(self.stack ?? 0).toLocaleString()} stackShort={compactChips(self.stack ?? 0)} metrics={hm} animal={animalFor(self.id)}
            state={{ connected: self.connected, standingUp: !!self.standingUp }} /> : undefined} />
      </View>; })()}
    {social && <ReactionLayer reactions={social.reactions} points={mine === null ? points : { ...points, [mine]: heroPoint }} />}
    {social?.picker && (() => { const at = social.picker.mode === 'emote' ? (mine === null ? undefined : heroPoint) : points[social.picker.seat];
      const target = social.picker.mode === 'throw' ? social.picker.targetId : undefined;
      return at ? <ReactionPicker mode={social.picker.mode} at={at} width={width} ready={social.reactionReady} onPick={kind => social.onReact(kind, target)} onClose={() => social.onPicker(null)} /> : null; })()}
  </Stage>;
}

const panel = 'rgba(9,12,11,0.86)';
const styles = StyleSheet.create({
  arena: { position: 'relative', overflow: 'hidden' },
  position: { position: 'absolute', zIndex: 2 },
  pod: { alignItems: 'center' },
  head: { width: '100%', zIndex: 2, position: 'relative' },
  avatarSlot: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  avatar: { backgroundColor: '#1B2A24', borderWidth: 1, borderColor: 'rgba(185,146,74,0.55)', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatarLit: { borderColor: gold.base, borderWidth: 1.5 },
  initial: { color: gold.light, ...font('semibold'), textAlign: 'center' },
  mini: { position: 'absolute', flexDirection: 'row' },
  badgeSlot: { position: 'absolute', top: -4 },
  badges: { flexDirection: 'row', gap: 2 },
  badge: { minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 3, backgroundColor: '#14201C', color: gold.light, fontSize: 8, lineHeight: 15, textAlign: 'center', overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(227,201,138,0.5)', ...font('bold') },
  dealer: { backgroundColor: '#F4F0E6', color: '#17130B', borderColor: '#F4F0E6' },
  box: { width: '100%', alignItems: 'stretch', backgroundColor: panel, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(110,104,90,0.45)', paddingHorizontal: 4, paddingBottom: 5 },
  boxActive: { borderColor: gold.base, borderWidth: 1.5 },
  boxWinner: { borderColor: gold.light },
  name: { color: colors.text, fontSize: 11, lineHeight: 13, ...font('medium'), maxWidth: '100%' },
  stack: { color: gold.light, fontSize: 11, lineHeight: 13, ...font('semibold'), fontVariant: ['tabular-nums'] },
  status: { color: colors.textSecondary, fontSize: 9, lineHeight: 12, marginTop: 1, ...font('regular'), maxWidth: '100%' },
  winnerLabel: { color: gold.light, fontSize: 9, lineHeight: 12, ...font('bold'), letterSpacing: 0.4 },
  center: { textAlign: 'center' },
  betSpot: { position: 'absolute', zIndex: 2 },
  bet: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(6,10,9,0.72)' },
  betText: { color: colors.text, fontSize: 10, lineHeight: 13, ...font('semibold'), fontVariant: ['tabular-nums'] },
  potRow: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 4 },
  pot: { borderRadius: 999, backgroundColor: 'rgba(6,10,9,0.62)', borderWidth: 1, borderColor: 'rgba(185,146,74,0.45)', paddingHorizontal: 12 },
  board: { flexDirection: 'row' },
  info: { position: 'absolute', alignItems: 'center', gap: 1 },
  // Visually hidden but read by screen readers (web: clipped 1 px box; native: transparent and out of layout).
  srOnly: { position: 'absolute', width: 1, height: 1, opacity: 0, overflow: 'hidden' },
  // (the artwork's logo sits right behind this area, so every line here carries its own dark backing)
  rabbit: { minWidth: 44, minHeight: 36, alignItems: 'center', justifyContent: 'center' }, rabbitIcon: { fontSize: 20 },
  hero: { position: 'absolute', alignItems: 'center', zIndex: 3 },
  heroBet: { marginBottom: 4 },
  heroCards: { flexDirection: 'row', marginBottom: 2 },
  heroPress: { marginTop: 3 },
  // Fixed line slots in the viewer's block: hand label 2 + 15 + 2, note 2 + 15 (stageLayout already budgets both).
  labelSlot: { height: 19, alignItems: 'center', justifyContent: 'flex-end' }, noteSlot: { height: 17, alignItems: 'center' },
  heroStatus: { marginTop: 2, color: colors.textSecondary, fontSize: 11, ...font('regular') },
  gold: { color: gold.light, ...font('semibold') },
});
