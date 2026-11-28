interface Contribution { id: string; totalBet: number; folded: boolean }
/** Server settlement decomposition, never a client-side recreation of pot rules. */
export function potStructure(players: readonly Contribution[]) {
  const ordered = [...players].sort((a, b) => b.totalBet - a.totalBet);
  const excess = ordered.length > 1 ? ordered[0].totalBet - ordered[1].totalBet : 0;
  const refunds: { playerId: string; amount: number }[] = excess > 0 ? [{ playerId: ordered[0].id, amount: excess }] : [];
  const bets = players.map(p => ({ ...p, totalBet: p.totalBet - (p.id === ordered[0]?.id ? excess : 0) }));
  const levels = [...new Set(bets.map(p => p.totalBet).filter(v => v > 0))].sort((a, b) => a - b);
  const pots: { amount: number; eligibleIds: string[] }[] = [];
  let previous = 0;
  for (const level of levels) {
    const contributors = bets.filter(p => p.totalBet >= level);
    const amount = (level - previous) * contributors.length;
    const eligibleIds = contributors.filter(p => !p.folded).map(p => p.id);
    if (!eligibleIds.length) {
      for (const p of contributors) refunds.push({ playerId: p.id, amount: level - previous });
    } else pots.push({ amount, eligibleIds });
    previous = level;
  }
  return { pots, refunds, excess, excessPlayerId: ordered[0]?.id };
}
