import type { LobbyRoom } from '@boardgame/shared';

// Viewer's participation state, derived only from the server snapshot (no game logic here).

export type ParticipationKind =
  | 'can-sit' | 'pending' | 'rejected' | 'waiting-next-hand' | 'spectating'
  | 'playing' | 'seated' | 'standing-up' | 'reconnecting' | 'restored';

export interface Participation { kind: ParticipationKind; text: string; seat: number | null }

const chips = (n: number) => `${n.toLocaleString()}칩`;
/** Older servers send no seat field: every listed player counts as seated in list order. */
export const legacySeats = (room: LobbyRoom) => room.players.every(p => p.seat === undefined);
export const seatCountOf = (room: LobbyRoom) => room.seatCount ?? room.maxPlayers;
export function viewerSeat(room: LobbyRoom, playerId: string | null): number | null {
  const me = room.players.find(p => p.id === playerId);
  if (!me) return null;
  return me.seat === undefined ? room.players.indexOf(me) : me.seat;
}
/** Physical seats with their occupant and pending request. Older servers send no seat field: list order. */
export function seatsOf(room: LobbyRoom) {
  const legacy = legacySeats(room);
  return Array.from({ length: seatCountOf(room) }, (_, seat) => ({
    seat, player: legacy ? room.players[seat] : room.players.find(p => p.seat === seat), request: room.seatRequests?.find(r => r.seat === seat),
  }));
}
/** Servers that hold seats/keep chips send `standingUp`; older ones don't support standing up. */
export const canStandUp = (room: LobbyRoom, playerId: string | null) => {
  const me = room.players.find(p => p.id === playerId);
  return !!me && me.seat !== null && me.seat !== undefined && me.standingUp !== undefined;
};
/** Seated players plus pending requests fill the seated capacity (server rule mirrored for display). */
export const capacityFull = (room: LobbyRoom) =>
  room.players.filter(p => p.seat !== null && p.seat !== undefined).length + (room.seatRequests?.length ?? 0) >= room.maxPlayers;
export const handRunning = (room: LobbyRoom) => !!room.holdem && room.holdem.street !== 'complete';
/** Whether the viewer may touch an empty seat right now (the server still decides). */
export function canPickSeat(room: LobbyRoom, playerId: string | null, connected: boolean) {
  if (!connected || legacySeats(room) || room.seatRequests === undefined) return false;
  if (viewerSeat(room, playerId) !== null) return false;
  if (room.seatRequests.some(r => r.playerId === playerId)) return false;
  return !capacityFull(room);
}

export function participation(room: LobbyRoom, playerId: string | null, connected: boolean): Participation {
  const me = room.players.find(p => p.id === playerId);
  const seat = viewerSeat(room, playerId);
  const inHand = handRunning(room);
  const dealt = !!room.holdem?.players.some(p => p.id === playerId);
  const balance = me?.stack !== undefined ? `보유 ${chips(me.stack)} · ` : '';
  if (!connected) return { kind: 'reconnecting', seat, text: seat !== null && !legacySeats(room)
    ? `재접속 중 · ${seat + 1}번 자리와 칩은 잠시 보존돼요.` : '재접속 중이에요. 잠시만 기다려 주세요.' };
  if (seat !== null) {
    if (me?.standingUp) return { kind: 'standing-up', seat, text: `이번 판이 끝나면 자리에서 일어나요. ${me.stack !== undefined ? `보유 ${chips(me.stack)}은 그대로 보관돼요.` : ''}`.trim() };
    if (room.seatRestore) return { kind: 'restored', seat, text: `연결이 복구됐어요. ${room.seatRestore.seat + 1}번 자리와 보유 ${chips(room.seatRestore.stack)}을 그대로 이어가요.` };
    if (inHand && !dealt) return { kind: 'waiting-next-hand', seat, text: `${seat + 1}번 자리에 앉았어요. 다음 판부터 카드를 받아요.` };
    if (inHand) return { kind: 'playing', seat, text: `${seat + 1}번 자리 · 게임 참여 중` };
    if (me?.stack === 0 && !(me.pendingChips)) return { kind: 'waiting-next-hand', seat, text: '칩을 모두 잃어 다음 판부터 관전해요' }; // 6-4-6: one line (was two notes on the table); chip add stays in the menu
    return { kind: 'seated', seat, text: room.holdem ? `${seat + 1}번 자리 · 다음 판을 기다리는 중` : `${seat + 1}번 자리 착석 · 게임 시작을 기다리는 중` };
  }
  const mine = room.seatRequests?.find(r => r.playerId === playerId);
  if (mine) return { kind: 'pending', seat: mine.seat, text: `${balance}${mine.seat + 1}번 자리${mine.extraChips ? ` · 추가 칩 +${chips(mine.extraChips)} 포함` : ''} · 방장 승인 대기 중${inHand ? ' · 승인되면 다음 판부터 참여' : ''}` };
  const notice = room.seatNotice;
  if (notice && !notice.approved) return { kind: 'rejected', seat: notice.seat, text: `${balance}방장이 ${notice.seat + 1}번 자리 요청을 거절했어요. 다른 빈자리를 눌러 다시 요청할 수 있어요.` };
  if (canPickSeat(room, playerId, connected)) return { kind: 'can-sit', seat: null, text: room.hostId === playerId
    ? `${balance}테이블의 빈자리를 누르면 바로 앉아요.` : `${balance}테이블의 빈자리를 눌러 방장에게 착석을 요청하세요.${inHand ? ' 다음 판부터 참여해요.' : ''}` };
  return { kind: 'spectating', seat: null, text: `${balance}관전 중${capacityFull(room) ? ' · 착석 정원이 찼어요.' : ''}` };
}
