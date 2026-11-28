import type { Card } from '@boardgame/shared';
import type { EquityInput } from './showdownEquity.ts';
const card = (c: Card): Card => `${Number(c.slice(0, -1))}${c.slice(-1).toLowerCase()}` as Card;
const cards = (values: Card[]) => values.map(card).sort();
export function normalizeEquityInput(input: EquityInput): EquityInput {
  return { handId: input.handId, board: cards(input.board),
    players: input.players.map(p => ({ id: p.id, cards: cards(p.cards) })).sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    knownExtra: cards(input.knownExtra), pots: input.pots.map(p => ({ amount: p.amount, eligibleIds: [...p.eligibleIds].sort() })) };
}
/** Public deterministic seed, not a security primitive. Never accepts hidden deck state. */
export function equityRandom(input: EquityInput) {
  const normalized = normalizeEquityInput(input);
  const seedText = JSON.stringify({ ...normalized, pots: normalized.pots.map(p => JSON.stringify(p)).sort() });
  let seed = 2166136261;
  for (let i = 0; i < seedText.length; i++) seed = Math.imul(seed ^ seedText.charCodeAt(i), 16777619) >>> 0;
  // Mulberry32; return a uniform 32-bit output scaled to [0,1).
  return () => {
    seed = (seed + 0x6D2B79F5) >>> 0;
    let value = Math.imul(seed ^ seed >>> 15, seed | 1);
    value ^= value + Math.imul(value ^ value >>> 7, value | 61);
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
  };
}
/** Rejection removes the modulo bias when mapping a 32-bit output to a deck position. */
export function uniformIndex(size: number, random: () => number) {
  const limit = 4294967296 - 4294967296 % size;
  let value: number;
  do { value = Math.floor(random() * 4294967296); } while (value >= limit);
  return value % size;
}
