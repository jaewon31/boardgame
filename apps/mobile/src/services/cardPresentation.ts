import type { HoldemView } from '@boardgame/shared';
import type { SoundCue } from './soundCatalog.ts';
import type { ScheduledCue } from './audioScheduler.ts';

export const HOLE_DURATION_MS = 240;
export const BOARD_DURATION_MS = 360;
/** 7-5 PLAY-07: the flop's three cards turn over one after another, this far apart (0 / 100 / 200 ms). */
export const FLOP_STAGGER_MS = 100;
export interface CardMotion { id: string; startedAt: number; durationMs: number }
/** Optional timing observer (diagnostics only); never receives card values. */
export type CardTimingObserver = (event: string, detail: { handId: string | null; revision?: number; kind: 'hole' | 'board'; index?: number; boardCount?: number; animated: boolean }) => void;
export interface CardPresentationState { handId: string | null; boardCount: number; board: Record<number, CardMotion>; hole?: CardMotion; holePending?: boolean }

// One presentation state for the whole table; seat count never creates more deal cues.
// Cards are revealed when the authoritative state arrives, never when a sound starts:
// audio can lag, be muted or be dropped, and the table must look the same in every case.
export class CardPresentation {
  state: CardPresentationState = { handId: null, boardCount: 0, board: {} };
  private previous: HoldemView | null = null;
  private changed: (state: CardPresentationState) => void;
  private clock: () => number;
  private observe?: CardTimingObserver;
  /** 7-2-3: last restore reported to the observer (one key; cleared by prepare) so a repeated identical restore logs once. */
  private restored: string | null = null;
  constructor(changed: (state: CardPresentationState) => void, clock = () => performance.now(), observe?: CardTimingObserver) {
    this.changed = changed; this.clock = clock; this.observe = observe;
  }
  private report(event: string, detail: Parameters<CardTimingObserver>[1]) {
    try { this.observe?.(event, detail); } catch { /* Diagnostics only. */ }
  }
  restore(hand: HoldemView | null) {
    this.previous = hand;
    const handId = hand?.id ?? null, boardCount = hand?.board.length ?? 0, now = this.state;
    // 7-2-3 (R71-12): the 250 ms clock restores the same snapshot 4 times a second while disconnected; the restore
    // itself always runs, only an identical report (same hand, revision and board) is not repeated.
    if (this.observe) {
      const key = `${handId}:${hand?.revision}:${boardCount}`;
      if (key !== this.restored) {
        this.restored = key;
        this.report('client_board_restore', { handId, revision: hand?.revision, kind: 'board', boardCount, animated: false });
      }
    }
    // FT-BUG-029: restoring the state already shown (no motion running) changes nothing, so no new object and no
    // re-render (the 250 ms clock restores repeatedly while disconnected or in the background).
    if (now.handId === handId && now.boardCount === boardCount && !now.hole && now.holePending === undefined && Object.keys(now.board).length === 0) return;
    this.state = { handId, boardCount, board: {} };
    this.changed(this.state);
  }
  /** Applies the visual change for `hand` immediately and returns its sound cues (audio only). */
  prepare(hand: HoldemView | null, cues: SoundCue[]): ScheduledCue[] {
    const before = this.previous;
    if (before && hand && (hand.number < before.number || (hand.id === before.id && hand.revision < before.revision))) return [];
    this.previous = hand;
    this.restored = null;
    if (this.state.handId !== (hand?.id ?? null)) this.restore(hand);
    const now = this.clock();
    let next = this.state;
    if (hand && cues.some(cue => cue.presentation?.kind === 'hole')) {
      this.report('client_card_reveal', { handId: hand.id, revision: hand.revision, kind: 'hole', animated: true });
      next = { ...next, hole: { id: `${hand.id}:hole`, startedAt: now, durationMs: HOLE_DURATION_MS }, holePending: false };
    }
    const target = hand?.board.length ?? 0;
    if (hand && target > next.boardCount) {
      // The cards that became visible in this state are one reveal (one sound, see SoundEvents). 7-5 PLAY-07: the
      // flop's cards start 0 / 100 / 200 ms apart; turn and river are single cards. Only this display is delayed: the
      // state (and the actions it allows) is applied at once, and a restore (reconnect, refresh) shows them still.
      const from = next.boardCount, board = { ...next.board };
      for (let index = from; index < target; index++) {
        const delay = index < 3 ? Math.min(index - from, 2) * FLOP_STAGGER_MS : 0;
        board[index] = { id: `${hand.id}:board:${index}`, startedAt: now + delay, durationMs: BOARD_DURATION_MS };
      }
      this.report('client_card_reveal', { handId: hand.id, revision: hand.revision, kind: 'board', index: from, boardCount: target, animated: true });
      next = { ...next, boardCount: target, board };
    }
    if (next !== this.state) { this.state = next; this.changed(this.state); }
    // Diagnostics only: tag cues with the revision that produced them (absent when not observed).
    return this.observe ? cues.map(cue => ({ ...cue, sourceRevision: hand?.revision })) : cues;
  }
}
