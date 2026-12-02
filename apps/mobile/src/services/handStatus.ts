import type { HandPlayer, LobbyRoom } from '@boardgame/shared';

// Hand-seat helpers for players dealt into the hand on screen. The hand view (server) is the source for fold / all-in /
// bets; the room only says whether the player is still here. A player who left mid-hand stays in the hand until it ends.
// (The old status line handPlayerStatus was replaced by the panel status pill, services/playerPanel, and removed in 6-4-6.)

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
