import type { LobbyRoom } from '@boardgame/shared';

// Chip ranking rows. The server computes net = settled stack − paid-in chips at hand end;
// this module only orders and formats what the server sent.

export type ProfitTone = 'up' | 'down' | 'even' | 'unknown';
export interface ProfitRow { id: string; nickname: string; net: number | null; paidIn: number | null; stack: number | null; tone: ProfitTone; rank: number | null }

/** Older servers send no net field at all: there is no ranking to show. */
export const profitSupported = (room: LobbyRoom) => room.players.some(p => p.net !== undefined);

export function profitBoard(room: LobbyRoom): ProfitRow[] {
  const rows = room.players.map(p => {
    const net = typeof p.net === 'number' ? p.net : null;
    const tone: ProfitTone = net === null ? 'unknown' : net > 0 ? 'up' : net < 0 ? 'down' : 'even';
    return { id: p.id, nickname: p.nickname, net, paidIn: typeof p.paidIn === 'number' ? p.paidIn : null, stack: p.stack ?? null, tone, rank: null as number | null };
  });
  // Highest net first; unknown results last; ties keep the server's member order.
  const order = rows.map((row, index) => ({ row, index })).sort((a, b) =>
    a.row.net === null ? (b.row.net === null ? a.index - b.index : 1) : b.row.net === null ? -1 : b.row.net - a.row.net || a.index - b.index);
  let rank = 0, previous: number | null = null;
  return order.map(({ row }, i) => {
    if (row.net !== null && row.net !== previous) { rank = i + 1; previous = row.net; }
    return { ...row, rank: row.net === null ? null : rank };
  });
}

export function formatNet(net: number | null) {
  if (net === null) return '집계 불가';
  if (net === 0) return '0';
  return `${net > 0 ? '+' : '−'}${Math.abs(net).toLocaleString()}`;
}
