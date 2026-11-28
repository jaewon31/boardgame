import { normalizeEquityInput, equityRandom, uniformIndex } from './equitySeed.ts';
import { createEquityYield } from './equityScheduling.ts';
import type { Card, HoldemView } from '@boardgame/shared';
import { evaluate } from '@boardgame/shared';

export interface EquityInput {
  handId: string; board: Card[];
  players: { id: string; cards: Card[] }[];
  knownExtra: Card[];
  pots: { amount: number; eligibleIds: string[] }[];
}
export interface EquityResult {
  mode: 'exact' | 'sampled'; samples: number; combinations: number; elapsedMs: number; maxSliceMs: number;
  pots: { amount: number; players: { id: string; win: number; tie: number; share: number }[] }[];
  shares: { id: string; share: number }[];
}
/** Whitelist public fields. In particular, never copy runout.card or the viewer's private cards. */
export function publicEquityInput(hand: HoldemView): EquityInput | null {
  if (hand.street === 'complete' || !hand.allInShowdown || hand.actorId !== null || !hand.potDetails || !hand.runout) return null;
  const live = hand.players.filter(p => !p.folded);
  if (live.length < 2 || live.some(p => !p.revealed || p.cards?.length !== 2)) return null;
  return normalizeEquityInput({
    handId: hand.id, board: [...hand.board],
    players: live.map(p => ({ id: p.id, cards: [...p.cards!] })),
    knownExtra: hand.players.filter(p => p.folded && p.revealed).flatMap(p => p.cards ?? []),
    pots: (hand.potDisplay?.pots ?? hand.potDetails.pots).map(p => ({ amount: p.amount, eligibleIds: [...p.eligibleIds] })),
  });
}
export const equityKey = (input: EquityInput | null) => input ? JSON.stringify(normalizeEquityInput(input)) : '';
const deck: Card[] = ['s', 'h', 'd', 'c'].flatMap(s => Array.from({ length: 13 }, (_, i) => `${i + 2}${s}` as Card));
const choose = (n: number, k: number) => { let v = 1; for (let i = 1; i <= k; i++) v = v * (n - i + 1) / i; return Math.round(v); };
function* combinations(cards: Card[], count: number, prefix: Card[] = [], start = 0): Generator<Card[]> {
  if (count === 0) { yield prefix; return; }
  for (let i = start; i <= cards.length - count; i++) yield* combinations(cards, count - 1, [...prefix, cards[i]], i + 1);
}
/** Cooperative client-only work. Settlement never imports this module. */
export async function calculateEquity(input: EquityInput, options: { cancelled?: () => boolean; random?: () => number; yieldTask?: () => Promise<void> } = {}): Promise<EquityResult | null> {
  input = normalizeEquityInput(input);
  const { cancelled = () => false, random = equityRandom(input) } = options;
  const known = [...input.board, ...input.players.flatMap(p => p.cards), ...input.knownExtra];
  if (![0, 3, 4, 5].includes(input.board.length) || input.players.length < 2 || input.players.length > 10
    || input.players.some(p => p.cards.length !== 2) || new Set(input.players.map(p => p.id)).size !== input.players.length
    || new Set(known).size !== known.length || known.some(c => !deck.includes(c))
    || !input.pots.length || input.pots.some(p => p.amount <= 0 || !p.eligibleIds.length || new Set(p.eligibleIds).size !== p.eligibleIds.length || p.eligibleIds.some(id => !input.players.some(p => p.id === id)))) throw Error('Invalid public equity input');
  const unseen = deck.filter(c => !known.includes(c)), missing = 5 - input.board.length;
  const count = choose(unseen.length, missing), exact = count <= 1500, samples = exact ? count : 2000;
  const iterator = exact ? combinations(unseen, missing) : null;
  const pots = input.pots.map(p => ({ amount: p.amount, players: p.eligibleIds.map(id => ({ id, win: 0, tie: 0, share: 0 })) }));
  const scheduler = options.yieldTask ? { yieldTask: options.yieldTask, close() {} } : createEquityYield();
  const started = performance.now(); let slice = started, maxSliceMs = 0;
  try {
  for (let n = 0; n < samples; n++) {
    if (cancelled()) return null;
    let future: Card[];
    if (iterator) future = iterator.next().value!;
    else {
      // Partial Fisher-Yates: uniform boards sampled independently with replacement between trials.
      const pool = [...unseen]; future = [];
      for (let i = 0; i < missing; i++) { const j = i + uniformIndex(pool.length - i, random); [pool[i], pool[j]] = [pool[j], pool[i]]; future.push(pool[i]); }
    }
    const board = [...input.board, ...future];
    const scores = new Map<string, number>();
    for (const p of input.players) {
      if (cancelled()) return null;
      scores.set(p.id, evaluate([...p.cards, ...board]).score);
      // Check between players, not only between whole ten-player boards.
      const elapsed = performance.now() - slice;
      maxSliceMs = Math.max(maxSliceMs, elapsed);
      if (elapsed >= 8) { await scheduler.yieldTask(); slice = performance.now(); }
    }
    for (const pot of pots) {
      const best = Math.max(...pot.players.map(p => scores.get(p.id)!));
      const winners = pot.players.filter(p => scores.get(p.id) === best);
      for (const p of winners) { if (winners.length === 1) p.win++; else p.tie++; p.share += 1 / winners.length; }
    }
    const elapsed = performance.now() - slice;
    maxSliceMs = Math.max(maxSliceMs, elapsed);
    if (elapsed >= 8 && n + 1 < samples) { await scheduler.yieldTask(); slice = performance.now(); }
  }
  if (cancelled()) return null;
  for (const pot of pots) for (const p of pot.players) { p.win /= samples; p.tie /= samples; p.share /= samples; }
  const total = pots.reduce((s, p) => s + p.amount, 0);
  return { mode: exact ? 'exact' : 'sampled', samples, combinations: count, elapsedMs: performance.now() - started, maxSliceMs, pots,
    shares: input.players.map(p => ({ id: p.id, share: pots.reduce((s, pot) => s + pot.amount * (pot.players.find(v => v.id === p.id)?.share ?? 0), 0) / total })) };
  } finally { scheduler.close(); }
}
/** Each update invalidates earlier work, even if cancellation races with promise delivery. */
export function latestEquityRunner(calculate = calculateEquity) {
  let generation = 0;
  return {
    cancel() { generation++; },
    async run(input: EquityInput, publish: (result: EquityResult) => void) {
      const current = ++generation;
      const result = await calculate(input, { cancelled: () => current !== generation });
      if (current === generation && result) publish(result);
    },
  };
}
