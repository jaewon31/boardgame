import { randomInt } from 'node:crypto';
import type { Card } from '@boardgame/shared';

export function newDeck(): Card[] {
  return ['s', 'h', 'd', 'c'].flatMap(s => Array.from({ length: 13 }, (_, i) => `${i + 2}${s}` as Card));
}
export function shuffledDeck(): Card[] {
  const deck = newDeck();
  for (let i = deck.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}
export { evaluate } from '@boardgame/shared';
