import type { GameSound } from './soundCatalog.ts';

/**
 * 7-2-2 (FT-BUG-030): the game's sound players, created when they can be needed instead of at app start.
 *
 * Preparation order (R722-02): what a hand needs first comes first. Measured on the local table (7-2-2 runs), a
 * hand's first sound is the hole-card deal at the moment the snapshot arrives, then my-turn and the action sounds
 * (check/call/bet/raise/fold/all-in, the turn warning), then the street reveals and card show, and the result
 * sounds (pot, victory, shuffle) only at the end of the hand.
 *
 * `get` creates a missing player synchronously (so one sound never gets two players) and never throws (R722-01): a
 * failed creation stores nothing, is reported once per failure streak, and the sound is not tried again before its
 * back-off has passed (200 ms, then ×4 up to 30 s), however often the scheduler asks. The next creation after the
 * back-off may succeed (a transient failure) and the sound plays again; other sounds are unaffected. `release` frees
 * every player and forgets the failures and any preparation in progress (account change, unmount).
 */
export const GAME_SOUNDS: readonly GameSound[] = ['deal', 'myTurn', 'check', 'call', 'bet', 'raise', 'fold', 'allIn', 'warning',
  'flopReveal', 'turnReveal', 'riverReveal', 'cardShow', 'potCollect', 'victory', 'shuffle'];
/** Sounds a room's first snapshot can need at once: created synchronously when a room is shown (the rest follow). */
export const FIRST_SOUNDS = 2;
export const RETRY_FIRST_MS = 200;
export const RETRY_MAX_MS = 30_000;

export interface ReleasablePlayer { release(): void }
export interface PoolOptions<P> {
  clock?: () => number;
  /** Runs `fn` later (one preparation step per task); returns a cancel function. Absent: everything is created at once. */
  defer?: (fn: () => void) => () => void;
  /** First failure of a streak (not every retry): the caller logs it once. */
  failed?: (sound: GameSound, error: unknown) => void;
  /** A sound that had failed was created after `attempts` failures. */
  recovered?: (sound: GameSound, attempts: number) => void;
  /** Diagnostics only: called with each created player. */
  created?: (sound: GameSound, player: P) => void;
}

export class AudioPlayerPool<P extends ReleasablePlayer> {
  private players = new Map<GameSound, P>();
  private failures = new Map<GameSound, { attempts: number; retryAt: number }>();
  private create: (sound: GameSound) => P;
  private options: PoolOptions<P>;
  private clock: () => number;
  private cursor = 0;
  private cancelStep: (() => void) | null = null;
  /** Players created / released / creations that threw, over the pool's life (diagnostics and tests). */
  created = 0;
  released = 0;
  failed = 0;
  constructor(create: (sound: GameSound) => P, options: PoolOptions<P> = {}) {
    this.create = create; this.options = options; this.clock = options.clock ?? (() => Date.now());
  }
  get size() { return this.players.size; }
  /** True while a staged preparation still has sounds to visit. */
  get preparing() { return this.cancelStep !== null; }
  has(sound: GameSound) { return this.players.has(sound); }
  /** The sound's player, created if missing; undefined if it cannot be created now (failed, back-off not over). */
  get(sound: GameSound): P | undefined {
    const existing = this.players.get(sound);
    if (existing) return existing;
    const failure = this.failures.get(sound);
    if (failure && this.clock() < failure.retryAt) return undefined;
    let player: P;
    try {
      player = this.create(sound);
    } catch (error) {
      const attempts = (failure?.attempts ?? 0) + 1;
      this.failed++;
      this.failures.set(sound, { attempts, retryAt: this.clock() + Math.min(RETRY_FIRST_MS * 4 ** (attempts - 1), RETRY_MAX_MS) });
      if (attempts === 1) this.report(() => this.options.failed?.(sound, error));
      return undefined;
    }
    this.players.set(sound, player);
    this.created++;
    if (failure) { this.failures.delete(sound); this.report(() => this.options.recovered?.(sound, failure.attempts)); }
    this.report(() => this.options.created?.(sound, player));
    return player;
  }
  /**
   * Creates the first `now` sounds of GAME_SOUNDS at once and visits the others one per deferred step (all at once
   * without `defer`). Existing players are kept; a sound in its failure back-off is skipped (asked again on use).
   * Calling it while a preparation runs only creates the immediate ones; the running one continues.
   */
  prepare(now: number = GAME_SOUNDS.length) {
    for (const sound of GAME_SOUNDS.slice(0, now)) this.get(sound);
    if (this.cancelStep) return;
    if (!this.options.defer) { for (const sound of GAME_SOUNDS) this.get(sound); return; }
    this.cursor = 0;
    this.step();
  }
  private step() {
    while (this.cursor < GAME_SOUNDS.length && this.players.has(GAME_SOUNDS[this.cursor])) this.cursor++;
    if (this.cursor >= GAME_SOUNDS.length) { this.cancelStep = null; return; }
    this.cancelStep = this.options.defer!(() => {
      this.cancelStep = null;
      this.get(GAME_SOUNDS[this.cursor++]);
      this.step();
    });
  }
  /** Stops a staged preparation (mute, leaving, account change); players already created are kept. */
  stopPreparing() {
    const cancel = this.cancelStep;
    this.cancelStep = null;
    cancel?.();
  }
  release() {
    this.stopPreparing();
    this.failures.clear();
    const players = [...this.players.values()];
    this.players.clear();
    for (const player of players) {
      this.released++;
      // A native object may already be gone; releasing must never throw into the caller.
      try { player.release(); } catch { /* Already released. */ }
    }
  }
  /** Diagnostics callbacks never affect sound or the caller. */
  private report(fn: () => void) { try { fn(); } catch { /* Ignored. */ } }
}
