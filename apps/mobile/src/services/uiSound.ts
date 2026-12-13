/**
 * 8-1 (FT-ANIM-017 / FT-ANIM-019): the UI button click, independent of the game sound scheduler.
 *
 * - One player, one voice: a click while the previous one still sounds stops it and starts again from the beginning;
 *   nothing is ever queued, so no click is heard late (a click whose player is not loaded yet is skipped, never
 *   deferred). It never touches a game sound player, and the game scheduler never waits for it.
 * - One small player only (the 16 game players stay lazy, 7-2-2): useGameAudio prepares it in a passive effect once the
 *   saved settings say UI sound is on (`warm`), so the first press of a session can already click; a press-in warms it too
 *   (after an account change or a failed creation). It is never created while the UI sound, the master sound or the
 *   app is off / in the background.
 * - A press is one click: a second request within UI_DUPLICATE_MS (the same gesture reported twice in one event
 *   turn) is ignored; any two real presses are further apart than that. Disabled buttons and cancelled touches never reach `play` (the Pressable does not fire onPress).
 * - Never throws: an audio failure can never stop the button's own handler (see `withUiClick`).
 * - `configure` comes from useGameAudio (saved settings, app state); `release` on account change and unmount.
 * - 8-1 R1 (C81-04) restart order. Web (`waitSeek` off): pause → seekTo(0) → play in the same call, inside the user
 *   gesture (Expo web sets currentTime before its first await, so the restart is already at 0 s). Native (`waitSeek`
 *   on, the seek is asynchronous): pause now, play only after the seek has completed, and only for the latest press,
 *   if it is still valid — UI sound on, the same unreleased player, not stopped since, and no later than
 *   UI_SEEK_STALE_MS after that press. R2 (C81-04-R1): at most one unfinished seek per player. A press while a seek
 *   is in flight joins it, however long it has been running, and only updates the latest press: a second native seek
 *   on the same player could land after the newest click started and move it back to 0 s. UI_SEEK_STALE_MS expires a
 *   press, never the seek. Mute, background and stop void the press but keep tracking the seek; release (a new
 *   player) clears it. A failed seek plays nothing and frees the player for the next press. No timer, retry or queue.
 */
export const UI_CLICK_GAIN = 0.25;
export const UI_DUPLICATE_MS = 10;
/** A creation that threw is not tried again for this long (no retry storm on every tap). */
export const UI_RETRY_MS = 1000;
/** Native: a click whose seek completes later than this after its press is dropped (never heard late). */
export const UI_SEEK_STALE_MS = 80;

export interface UiPlayer {
  readonly isLoaded: boolean;
  volume: number;
  pause(): void;
  seekTo(seconds: number): Promise<void> | void;
  play(): void;
  release(): void;
}
export interface UiClickOptions { enabled: boolean; volume: number; create?: () => UiPlayer; /** Native: play after seekTo(0) completes. */ waitSeek?: boolean }

export class UiClick {
  private player: UiPlayer | null = null;
  private create: (() => UiPlayer) | undefined;
  private enabled = false;
  private volume = 0;
  private last = -Infinity;
  private retryAt = -Infinity;
  private clock: () => number;
  private waitSeek = false;
  /** Native wait mode: bumped by stop and release; the latest press records it, so a completion after a stop is void. */
  private epoch = 0;
  private pressEpoch = -1;
  private pressAt = -Infinity;
  /** The seek in flight on the current player (native): its id (a released player's completion is ignored). */
  private seekId = 0;
  private seeking = false;
  /** Counters for diagnostics and tests. */
  played = 0;
  skipped = 0;
  created = 0;
  constructor(clock: () => number = () => Date.now()) { this.clock = clock; }
  get ready() { return !!this.player && this.loaded(this.player); }
  get active() { return this.enabled; }
  configure({ enabled, volume, create, waitSeek }: UiClickOptions) {
    if (create) this.create = create;
    if (waitSeek !== undefined) this.waitSeek = waitSeek;
    this.volume = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0));
    const on = enabled && this.volume > 0;
    if (!on) this.stop();
    this.enabled = on;
  }
  /** Press-in (a user gesture): creates the single player if UI sound is on. Cheap when it exists. */
  warm() {
    if (!this.enabled || this.player || !this.create || this.clock() < this.retryAt) return;
    try { this.player = this.create(); this.seenLoaded = false; this.created++; } catch { this.player = null; this.retryAt = this.clock() + UI_RETRY_MS; }
  }
  /** One click for one valid press. Returns whether playback was started. */
  play(): boolean {
    if (!this.enabled) return false;
    const now = this.clock();
    if (now - this.last < UI_DUPLICATE_MS) return false;
    this.last = now;
    this.warm();
    const player = this.player;
    if (!player || !this.loaded(player)) { this.skipped++; return false; }
    if (this.waitSeek) return this.playAfterSeek(player, now);
    try {
      player.pause();
      const seek = player.seekTo(0);
      if (seek && typeof seek.catch === 'function') seek.catch(() => {});
      player.volume = this.volume;
      player.play();
      this.played++;
      return true;
    } catch { this.skipped++; return false; }
  }
  /** Native restart: stop now, play from 0 s once the seek has completed, for the latest valid press only. */
  private playAfterSeek(player: UiPlayer, now: number): boolean {
    this.pressEpoch = this.epoch;
    this.pressAt = now;
    try { player.pause(); } catch { this.skipped++; return false; }
    // A seek still in flight (any age): this press joins it; its completion plays for the latest press if still valid.
    if (this.seeking) return true;
    const id = ++this.seekId;
    this.seeking = true;
    let seek: Promise<void> | void;
    try { seek = player.seekTo(0); } catch { this.seeking = false; this.skipped++; return false; }
    const done = (ok: boolean) => {
      if (id !== this.seekId) return; // the player was released: its completion touches nothing
      this.seeking = false;
      // Valid only for the latest press, while on, on the same player, and not late.
      if (!ok || this.pressEpoch !== this.epoch || !this.enabled || this.player !== player || this.clock() - this.pressAt > UI_SEEK_STALE_MS) {
        this.skipped++;
        return;
      }
      try { player.volume = this.volume; player.play(); this.played++; } catch { this.skipped++; }
    };
    if (seek && typeof (seek as Promise<void>).then === 'function') (seek as Promise<void>).then(() => done(true), () => done(false));
    else done(true);
    return true;
  }
  /** Silence now (setting off, background): the current click stops; nothing is resumed later. */
  stop() {
    this.epoch++; // a native seek completing after this plays nothing (until a newer press)
    try { this.player?.pause(); } catch { /* Already released. */ }
  }
  /** Account change / unmount: the player is freed; the next press-in creates a new one. */
  release() {
    const player = this.player;
    this.player = null;
    this.epoch++;
    this.seeking = false;
    this.seekId++;
    this.seenLoaded = false;
    this.retryAt = -Infinity;
    this.last = -Infinity;
    if (player) { try { player.pause(); } catch { /* Gone. */ } try { player.release(); } catch { /* Gone. */ } }
  }
  /** Set once the current player has reported loaded (cleared with the player). */
  private seenLoaded = false;
  private loaded(player: UiPlayer) {
    // Expo Audio web: currentStatus.isLoaded is always true, only the isLoaded getter tracks the data (loadeddata).
    // Android: the getter turns false again once playback ended (STATE_ENDED). So the getter decides, and a player
    // that has been loaded once stays playable (seek 0 + play restarts an ended one).
    if (this.seenLoaded) return true;
    try { this.seenLoaded = !!player.isLoaded; } catch { this.seenLoaded = false; }
    return this.seenLoaded;
  }
}

export const uiClick = new UiClick();
export function warmUiClick() { try { uiClick.warm(); } catch { /* Never blocks the press. */ } }
export function playUiClick() { try { return uiClick.play(); } catch { return false; } }
/**
 * Wraps a button handler: one click, then the handler, unchanged (arguments and return value pass through). The
 * click can never prevent or break the handler. `undefined` stays `undefined` (the Pressable keeps its own state).
 */
export function withUiClick<A extends unknown[], R>(handler: ((...args: A) => R) | null | undefined, enabled = true) {
  if (!handler) return handler ?? undefined;
  if (!enabled) return handler;
  return (...args: A): R => { playUiClick(); return handler(...args); };
}
