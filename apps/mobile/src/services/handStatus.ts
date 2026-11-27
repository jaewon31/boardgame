import type { HandPlayer, HoldemView, LobbyRoom } from '@boardgame/shared';

// Status line for a player dealt into the hand on screen. The hand view (server) is the source for
// fold / all-in / bets; the room only says whether the player is still here, connected or standing up.
// A player who left mid-hand is no longer a room member but stays in the hand until it ends.

export function handPlayerStatus(player: HandPlayer, hand: HoldemView, room: LobbyRoom, seconds: number): string {
  const winner = hand.payouts.some(p => p.playerId === player.id && p.amount > 0);
  const member = room.players.find(p => p.id === player.id);
  const active = player.id === hand.actorId;
  if (winner) return member ? '★ WINNER' : '★ WINNER · 퇴장';
  if (!member) return player.folded ? '퇴장 · 폴드' : player.allIn ? '퇴장 · ALL IN' : '퇴장';
  if (player.folded) return member.connected ? '폴드' : '폴드 · 연결 끊김';
  if (!member.connected) return player.allIn ? 'ALL IN · 연결 끊김' : active ? `연결 끊김 · ${seconds}초` : '연결 끊김';
  if (active) return `${seconds}초 · 생각 중`;
  if (player.allIn) return 'ALL IN';
  if (member.standingUp) return '판 후 일어남';
  return '대기';
}
/** Players whose own client may not show their bets any more: their pot contribution is shown on the table. */
export const showContribution = (player: HandPlayer, room: LobbyRoom) => {
  const member = room.players.find(p => p.id === player.id);
  return player.totalBet > 0 && (!member || !member.connected);
};
/** Seat of a dealt player for this hand: the hand's own seat map first (kept after leaving), else the room seat. */
export function handSeatOf(room: LobbyRoom, playerId: string): number | undefined {
  const saved = room.handSeats?.[playerId];
  if (saved !== undefined) return saved;
  const seat = room.players.find(m => m.id === playerId)?.seat;
  return seat === null || seat === undefined ? undefined : seat;
}
