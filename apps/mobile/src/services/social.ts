import type { Card, ChatMessage, HandPlayer, HoldemView, LobbyRoom, ReactionId } from '@boardgame/shared';

// FT-FEAT-011 presentation helpers (pure). The server decides everything; these only mirror its
// rules so the screen offers what will be accepted and shows what it sent.

/** Plain emoji (no artwork yet: dedicated assets come in steps 6~8). */
export const REACTION_EMOJI: Record<ReactionId, string> = {
  heart: '💖', angry: '😠', laugh: '😂', sad: '😢', surprised: '😮', thumbs: '👍',
  'water-gun': '🔫', 'heart-throw': '💘', arrow: '🏹', tomato: '🍅', egg: '🥚', rose: '🌹',
};
export const REACTION_LABEL: Record<ReactionId, string> = {
  heart: '하트', angry: '화남', laugh: '웃음', sad: '슬픔', surprised: '놀람', thumbs: '엄지',
  'water-gun': '물총 쏘기', 'heart-throw': '하트 날리기', arrow: '화살 날리기', tomato: '토마토 던지기', egg: '달걀 던지기', rose: '장미 전달',
};
/** The server has chat, reactions, rabbit hunting and card showing (older servers send no chatSession). */
export const socialSupported = (room: LobbyRoom) => !!room.chatSession;

export type PickerState = { mode: 'emote' } | { mode: 'throw'; targetId: string; seat: number };

/** Messages from others newer than the last one seen. */
export const unreadCount = (messages: ChatMessage[], lastSeen: number, me: string | null) =>
  messages.filter(m => m.seq > lastSeen && m.senderId !== me).length;

/** Card values to draw for a player: own/revealed cards, otherwise only the cards they chose to show. */
export function visibleCards(player: HandPlayer): (Card | undefined)[] {
  return [0, 1].map(i => player.cards?.[i] ?? player.shownCards?.[i] ?? undefined);
}
/** FT-UI-026: the server can hide a shown card again (`setShownCards`). */
export const cardVisibilitySupported = (room: LobbyRoom) => room.cardVisibility === true;
/** Live players at the end: more than one means a showdown. */
const showdownHand = (hand: HoldemView) => hand.players.filter(p => !p.folded).length > 1;
/** Public by the game (showdown winner, all-in exposure): never hidden, never drawn as a chosen show. */
export const forcedPublic = (p: HandPlayer, hand: HoldemView) => showdownHand(hand) && !p.folded && (!!hand.allInShowdown || hand.payouts.some(w => w.playerId === p.id));
/**
 * FT-UI-026: card `i` of `p` is on the table right now because its owner chose to show it (fold, win without showdown,
 * a mucked showdown loser). Both shown arrive as `revealed` + `voluntaryShown`; one as `shownCards`.
 */
export function chosenOpen(p: HandPlayer, hand: HoldemView, i: number) {
  if (hand.street !== 'complete') return false;
  if (p.shownCards?.[i]) return true;
  return p.revealed && !forcedPublic(p, hand) && (p.folded || !showdownHand(hand) || !!p.voluntaryShown?.includes(i));
}
/** Whether the viewer may tap own hole card `index` to show it (settled hand, not public yet, not shown). */
export function canShowCard(room: LobbyRoom, playerId: string | null, index: 0 | 1) {
  const hand = room.holdem, me = hand?.players.find(p => p.id === playerId);
  return socialSupported(room) && !!hand && hand.street === 'complete' && !!me && !!me.cards?.[index] && !me.revealed && !me.shownCards?.[index];
}
/** The rabbit icon is offered after a settled hand that ended before the river, until this viewer opened it. */
export function rabbitAvailable(room: LobbyRoom, rabbit: { handId: string } | null | undefined) {
  const hand = room.holdem;
  return socialSupported(room) && !!hand && hand.street === 'complete' && hand.board.length < 5 && rabbit?.handId !== hand.id;
}
/** Board positions for this viewer: real cards first, then (requester only) the rabbit cards in their places. */
export function boardCards(hand: HoldemView, rabbit: { handId: string; cards: Card[] } | null | undefined, shown: number): { card?: Card; rabbit: boolean }[] {
  return Array.from({ length: 5 }, (_, i) => i < hand.board.length
    ? { card: i < shown ? hand.board[i] : undefined, rabbit: false }
    : { card: rabbit?.handId === hand.id ? rabbit.cards[i - hand.board.length] : undefined, rabbit: rabbit?.handId === hand.id });
}
/** Members a reaction can be thrown at: seated (or still in the hand on screen), not the viewer. */
export function throwTarget(room: LobbyRoom, targetId: string, playerId: string | null) {
  if (!socialSupported(room) || targetId === playerId) return false;
  const member = room.players.find(p => p.id === targetId);
  return !!member && (member.seat !== null && member.seat !== undefined || !!room.holdem?.players.some(p => p.id === targetId) && room.handSeats?.[targetId] !== undefined);
}
/** The viewer can send an emote (it is shown next to the viewer's seat). */
export function canEmote(room: LobbyRoom, playerId: string | null) {
  if (!socialSupported(room)) return false;
  const me = room.players.find(p => p.id === playerId);
  return !!me && (me.seat !== null && me.seat !== undefined || (!!room.holdem?.players.some(p => p.id === playerId) && room.handSeats?.[playerId!] !== undefined));
}
