import { useLayoutEffect, useRef } from 'react';
import type { LobbyRoom } from '@boardgame/shared';
import { EMPTY_MOTION, mergeMotion, TableMotionTracker, type CardsOnScreen, type MotionState } from '../services/tableMotion';
import { useReducedMotion } from './useReducedMotion';
import { usePageVisible } from '../components/PlayerPanel';

/**
 * 8-2: chip / all-in / rebuy motion for the room on screen. Runs where every room snapshot passes (App, next to
 * useGameAudio), so a hand's first state after the waiting room is seen as new. Each new snapshot object is compared
 * with the previous one once (a re-render with the same snapshot changes nothing). Disconnected, hidden page or app in
 * the background: everything stops and the next snapshot is a silent restore, so nothing from before plays late.
 * Reduce Motion: no motion at all (the table already shows the final state). No timer: finished motions are dropped
 * when the next snapshot arrives, and the layer skips ended ones on any re-render.
 * 8-2 R1 (AN82-01): a settled hand's payout waits for its cards on this screen (`cards`, the card presentation of
 * useGameAudio, whose updates re-render this host); it is started with a delay computed from the card reveal times,
 * so no timer is needed.
 * 8-2 R2 (UX-M1): `onPayout(handId, at)` is told the moment a payout starts (page clock), once per hand, also with
 * Reduce Motion (the tracker still runs; only the drawing is skipped), after the commit (layout effect, before paint).
 */
export function useTableMotion(room: LobbyRoom | null | undefined, connected: boolean, cards?: CardsOnScreen, onPayout?: (handId: string, at: number) => void): MotionState {
  const visible = usePageVisible(), reduced = useReducedMotion();
  const ref = useRef<{ tracker: TableMotionTracker; room: LobbyRoom | null | undefined; live: boolean; state: MotionState; started: { handId: string; at: number } | null } | null>(null);
  if (!ref.current) ref.current = { tracker: new TableMotionTracker(), room: undefined, live: false, state: EMPTY_MOTION, started: null };
  const s = ref.current, live = connected && visible && !!room;
  if (s.room !== room || s.live !== live) {
    const now = performance.now();
    const update = s.tracker.update(room ?? null, live, now);
    s.room = room; s.live = live;
    s.state = live ? mergeMotion(s.state, update, room?.holdem?.id ?? null, now) : EMPTY_MOTION;
  }
  if (live && s.tracker.pendingPayout) {
    const now = performance.now(), batch = s.tracker.armPayout(cards, now);
    if (batch) {
      if (batch.flights.length) s.state = mergeMotion(s.state, { batch, flashes: [], splash: null }, room?.holdem?.id ?? null, now);
      s.started = { handId: batch.handId, at: batch.payoutAt ?? now };
    }
  }
  useLayoutEffect(() => {
    const started = s.started;
    if (!started) return;
    s.started = null;
    onPayout?.(started.handId, started.at);
  });
  return reduced ? EMPTY_MOTION : s.state;
}
