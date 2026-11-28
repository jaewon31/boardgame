import { useRef } from 'react';
import type { Card, HoldemView } from '@boardgame/shared';
import { BOARD_DURATION_MS, type CardMotion } from '../services/cardPresentation';
import { visibleCards } from '../services/social';

/**
 * FT-FEAT-011: flip motions for cards that become visible after a hand settled (another player's
 * shown card, this viewer's rabbit cards). Whatever is already visible when a settled hand is first
 * seen (mount, reconnect) is shown without motion, so past flips never replay.
 */
export function useRevealMotions(hand: HoldemView | undefined, rabbit: { handId: string; cards: Card[] } | null | undefined, playerId: string | null) {
  const ref = useRef<{ handId?: string; seen: Map<string, string> | null; motions: Record<string, CardMotion> }>({ seen: null, motions: {} });
  const state = ref.current;
  if (!hand || hand.street !== 'complete') { state.handId = hand?.id; state.seen = null; state.motions = {}; return state.motions; }
  const visible = new Map<string, string>();
  for (const p of hand.players) if (p.id !== playerId) visibleCards(p).forEach((card, i) => { if (card) visible.set(`p:${p.id}:${i}`, card); });
  if (rabbit?.handId === hand.id) rabbit.cards.forEach((card, i) => visible.set(`rabbit:${hand.board.length + i}`, card));
  if (state.handId !== hand.id || !state.seen) { state.handId = hand.id; state.seen = visible; state.motions = {}; return state.motions; }
  let changed = false;
  const motions = { ...state.motions };
  for (const [key, card] of visible) if (state.seen.get(key) !== card) {
    motions[key] = { id: `${hand.id}:${key}:${card}`, startedAt: performance.now(), durationMs: BOARD_DURATION_MS };
    changed = true;
  }
  state.seen = visible;
  if (changed) state.motions = motions;
  return state.motions;
}
