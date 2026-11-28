import { potStructure } from './pots.ts';
interface Player { id: string; totalBet: number; roundBet: number; stack: number; folded: boolean }
export interface DisplayPot { amount: number; eligibleIds: string[]; winnerIds: string[]; settlementIndexes: number[] }
export interface PotDisplay {
  phase: 'betting' | 'runout' | 'complete';
  /** Header total = displayed pots + pending bets; confirmed returns are excluded. */
  total: number; pending: number; pots: DisplayPot[]; refunds: { playerId: string; amount: number }[];
}
/** Presentation only. Never used by finish, chip awards, or odd-chip allocation. */
export function displayPotStructure(players: readonly Player[], phase: PotDisplay['phase'], settled: { amount: number; winnerIds: string[] }[] = [], refunds: PotDisplay['refunds'] = []): PotDisplay {
  const pots: DisplayPot[] = [];
  const add = (pot: DisplayPot) => {
    const previous = pots.at(-1);
    if (previous && previous.eligibleIds.length === pot.eligibleIds.length && previous.eligibleIds.every(id => pot.eligibleIds.includes(id))) {
      previous.amount += pot.amount;
      previous.settlementIndexes.push(...pot.settlementIndexes);
      previous.winnerIds = [...new Set([...previous.winnerIds, ...pot.winnerIds])];
    } else pots.push(pot);
  };
  if (phase !== 'betting') {
    const structure = potStructure(players);
    structure.pots.forEach((p, i) => add({ ...p, winnerIds: phase === 'complete' ? [...(settled[i]?.winnerIds ?? [])] : [], settlementIndexes: [i] }));
    return { phase, pots, pending: 0, total: pots.reduce((s, p) => s + p.amount, 0), refunds: (phase === 'complete' ? refunds : structure.refunds).map(r => ({ ...r })) };
  }
  // Current-street bets remain pending until the betting round closes. Do not predict a refund.
  const committed = players.map(p => ({ ...p, amount: Math.max(0, p.totalBet - p.roundBet) }));
  const highest = Math.max(0, ...committed.map(p => p.amount));
  const limits = [...new Set([...players.filter(p => !p.folded && p.stack === 0 && p.totalBet > 0 && p.totalBet < highest).map(p => p.totalBet), highest])].sort((a,b) => a-b);
  let lower = 0;
  for (const upper of limits) {
    const amount = committed.reduce((s, p) => s + Math.max(0, Math.min(p.amount, upper) - lower), 0);
    const eligibleIds = players.filter(p => !p.folded && (p.stack > 0 || p.totalBet > lower)).map(p => p.id);
    if (amount > 0) add({ amount, eligibleIds, winnerIds: [], settlementIndexes: [] });
    lower = upper;
  }
  if (!pots.length) pots.push({ amount: 0, eligibleIds: players.filter(p => !p.folded).map(p => p.id), winnerIds: [], settlementIndexes: [] });
  const pending = players.reduce((s, p) => s + p.roundBet, 0);
  return { phase, pots, pending, total: pending + pots.reduce((s, p) => s + p.amount, 0), refunds: [] };
}
