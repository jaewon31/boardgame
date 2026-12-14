import { soundCatalog, type GameSound, type SoundCue } from './soundCatalog.ts';

export interface SoundPlayer {
  readonly isLoaded: boolean;
  readonly currentStatus?: { isLoaded: boolean };
  volume: number;
  shouldCorrectPitch?: boolean;
  setPlaybackRate?(rate: number, quality?: 'high'): void;
  pause(): void;
  seekTo(seconds: number): Promise<void>;
  play(): void;
}
export interface AudioPort {
  /**
   * The sound's player. 7-2-2 R722-01: may return undefined (or throw) when the player cannot be created right now;
   * the scheduler then treats the sound as not ready (a waiting cue becomes stale after its maxWaitMs as before) and
   * never lets the failure reach its caller (React effects, the tick timer).
   */
  player(sound: GameSound): SoundPlayer | undefined;
  onEnd(sound: GameSound, done: () => void, failed?: () => void): () => void;
  trace?(event: string, sound: GameSound): void;
  /** Opt-in timing diagnostics (gameTiming). Must not throw into playback; failures are ignored. */
  timing?(event: string, detail: Record<string, string | number | boolean | undefined>): void;
  gain(sound: GameSound): number;
  error(): void;
}
type Lane = 'action' | 'board' | 'result' | 'notice' | 'flip';
const LANES: readonly Lane[] = ['action', 'board', 'result', 'notice', 'flip'];
/** Lanes where a newer event replaces an older one instead of queueing behind it. */
const LATEST_WINS: ReadonlySet<Lane> = new Set(['action', 'board', 'flip']);
/** A result cue lets a running action sound finish for at most this long, then interrupts it. */
export const RESULT_YIELD_MS = 400;
export interface ScheduledCue extends SoundCue {
  /** Diagnostics only: revision of the state that produced this cue (set when timing is observed). */
  sourceRevision?: number;
  /** Monotonic end of the server-owned between-hand window. */
  endAt?: number;
}
/** Playback tick while there is work (queued or running cues). */
export const TICK_MS = 16;
/**
 * 7-2-2 (FT-BUG-030): optional repeating timer the scheduler drives itself: started when a cue is queued or
 * running, stopped as soon as both are empty (home, waiting room, a quiet table). Without it the owner calls tick().
 */
export interface TickTimer { start(tick: () => void, ms: number): unknown; stop(handle: unknown): void }
/** `startAt`: the monotonic moment a released payout cue is due (8-2 R2). */
interface Queued extends ScheduledCue { at: number; startAt?: number }
/** Payout moments released before their cue arrived (same commit, other effect order); a few hands at most. */
const RELEASES_KEPT = 8;
/**
 * 8-2 R3 (C82-F01): a pot sound is heard with the payout or not at all. A due payout cue that cannot start at its moment
 * (voice not ready, seek still busy, lane taken) is dropped, never played later; one whose start (seek) has not
 * reached play() this long after the moment is ended unplayed. Same length as the payout chips' flight (MOTION_MS.award):
 * after it the chips have landed. Checked on the existing ticks and after the seek; no timer of its own.
 */
export const PAYOUT_LATE_MS = 220;
interface Run { cue: Queued; started: number; playing: boolean; ended?: boolean; remove?: () => void; outcome?: string }

// Sound only: card visuals never wait for this scheduler (see CardPresentation).
// - action/board: latest-wins. A new action (or street) stops the older one and replaces anything
//   still waiting, so sounds never pile up behind the game state; a cue that cannot start within
//   its short maxWaitMs (unloaded voice, slow seek) is skipped as stale.
// - result: pot → victory → shuffle in event order. It yields briefly to the final action sound.
//   8-2 R2 (UX-M1): the pot cue waits for the table's payout (`waitFor: 'payout'`) and starts at that moment
//   (release); the result cues after it keep their order. Exception (reported): at its moment it neither waits for nor
//   interrupts a running action sound — both play (as board and action already can), so the pot sound starts with
//   the chips and the last action (a fold win's fold) is still heard in full. Other result cues keep the yield above.
//   8-2 R3 (C82-F01): only for that pot cue, "first ready cue wins" does not apply: at its moment it starts or is
//   dropped (PAYOUT_LATE_MS), so a late voice never plays an old pot sound after the victory sound. Every other cue keeps
//   the ready-first search.
// - notice: my-turn/warning, independent of the table.
// - flip (FT-UI-026 card show / hide): latest-wins on its own voice, so a new flip restarts it and never stops other lanes.
export class AudioScheduler {
  private enabled = false;
  private queue: Queued[] = [];
  private seen = new Set<string>();
  private running = new Map<Lane, Run>();
  private seeking = new Set<GameSound>();
  private port: AudioPort;
  private clock: () => number;
  private timer: TickTimer | undefined;
  private ticker: unknown = null;
  private releases = new Map<string, number>();
  constructor(port: AudioPort, clock: () => number = () => performance.now(), timer?: TickTimer) { this.port = port; this.clock = clock; this.timer = timer; }
  setEnabled(enabled: boolean) {
    if (!enabled) this.cancel();
    this.enabled = enabled;
  }
  /** True while a cue waits or plays: the only time the playback tick has anything to do. */
  get busy() { return this.queue.length > 0 || this.running.size > 0; }
  /** Whether the self-driven tick timer is currently running (diagnostics and tests). */
  get ticking() { return this.ticker !== null; }
  private wake() {
    if (this.timer && this.ticker === null && this.busy) this.ticker = this.timer.start(() => this.tick(), TICK_MS);
  }
  private idle() {
    if (this.ticker === null || this.busy) return;
    const handle = this.ticker;
    this.ticker = null;
    this.timer?.stop(handle);
  }
  /** Owner unmount: stop everything, including the tick timer. */
  dispose() {
    this.cancel();
    this.enabled = false;
    if (this.ticker !== null) { const handle = this.ticker; this.ticker = null; this.timer?.stop(handle); }
  }
  private lane(sound: GameSound): Lane { return soundCatalog[sound].lane; }
  private maxWait(sound: GameSound) {
    const profile = soundCatalog[sound];
    return 'maxWaitMs' in profile ? profile.maxWaitMs : 1500;
  }
  /** The player, or undefined when it is unavailable; a throwing port is contained here (R722-01). */
  private voice(sound: GameSound): SoundPlayer | undefined {
    try { return this.port.player(sound); } catch { return undefined; }
  }
  private ready(sound: GameSound) {
    const player = this.voice(sound);
    if (!player) return false;
    // Expo Audio 58 Android's direct getter is false in STATE_ENDED;
    // currentStatus.isLoaded explicitly includes ended, so seekTo(0) can replay it.
    try { return player.currentStatus?.isLoaded ?? player.isLoaded; } catch { return false; }
  }
  private trace(event: string, sound: GameSound) {
    try { this.port.trace?.(event, sound); } catch { /* Diagnostics cannot affect sound. */ }
  }
  private timing(event: string, cue: Queued, detail: Record<string, string | number | boolean | undefined> = {}) {
    if (!this.port.timing) return;
    // Cue ids are `${handId}:${revisionOrKey}:${sound}`; log only the short hand ref and key.
    const [hand, key] = cue.id.split(':');
    try { this.port.timing(event, { sound: cue.sound, handRef: hand?.slice(0, 8), cueKey: key, revision: cue.sourceRevision, lane: this.lane(cue.sound), ...detail }); } catch { /* Diagnostics cannot affect sound. */ }
  }
  preview(cue: SoundCue) {
    // Explicit audition is latest-selection-wins.
    this.cancel();
    this.enqueue([cue]);
  }
  /**
   * 8-2 R2: the payout of hand `handId` starts at `at` (monotonic, same clock). Its waiting pot cue becomes due then;
   * a cue not queued yet takes the moment when it arrives. A cancelled cue (hand change, background, account change,
   * mute) is gone and is not brought back.
   */
  release(handId: string, at: number) {
    let found = false;
    for (const cue of this.queue) if (cue.waitFor === 'payout' && cue.startAt === undefined && cue.id.startsWith(handId + ':')) { cue.startAt = at; found = true; }
    if (!found) {
      this.releases.set(handId, at);
      if (this.releases.size > RELEASES_KEPT) this.releases.delete(this.releases.keys().next().value!);
    }
    this.tick();
  }
  /** A queued cue that is not due yet (waiting for its payout, or released for a later moment). */
  private waiting(cue: Queued, now: number) { return cue.waitFor === 'payout' && (cue.startAt === undefined || now < cue.startAt); }
  /** Time since the cue became due (enqueue, or its payout moment). */
  private since(cue: Queued, now: number) { return now - (cue.startAt ?? cue.at); }
  enqueue(cues: ScheduledCue[]) {
    for (const cue of cues) {
      if (this.seen.has(cue.id)) continue;
      this.seen.add(cue.id);
      if (this.seen.size > 512) this.seen.delete(this.seen.values().next().value!);
      if (!this.enabled || this.port.gain(cue.sound) <= 0) continue;
      const queued: Queued = { ...cue, at: this.clock() }, lane = this.lane(cue.sound);
      if (cue.waitFor === 'payout') {
        const hand = cue.id.split(':')[0], at = this.releases.get(hand);
        if (at !== undefined) { queued.startAt = at; this.releases.delete(hand); }
      }
      if (LATEST_WINS.has(lane)) {
        this.queue = this.queue.filter(old => {
          if (this.lane(old.sound) !== lane) return true;
          this.timing('client_audio_dropped', old, { reason: 'superseded', waitedMs: Math.round(queued.at - old.at) });
          return false;
        });
        const current = this.running.get(lane);
        if (current) { current.outcome = 'superseded'; this.finish(lane, current, true); }
      }
      this.queue.push(queued);
      this.timing('client_audio_queued', queued, { queueDepth: this.queue.length });
    }
    this.queue = this.queue.slice(-32);
    this.tick();
  }
  tick() {
    const now = this.clock();
    this.queue = this.queue.filter(cue => {
      const keep = (cue.endAt === undefined || now < cue.endAt) && now - cue.at <= this.maxWait(cue.sound) && this.since(cue, now) <= this.maxWait(cue.sound)
        && this.enabled && this.port.gain(cue.sound) > 0;
      if (!keep) this.timing('client_audio_dropped', cue, { reason: 'stale', waitedMs: Math.round(now - cue.at) });
      return keep;
    });
    for (const lane of LANES) {
      const current = this.running.get(lane);
      if (current?.cue.endAt !== undefined) {
        if (now >= current.cue.endAt) { current.outcome = 'window_end'; this.finish(lane, current, true); continue; }
        const player = this.voice(current.cue.sound);
        if (player) player.volume = this.volume(current, now);
      }
      if (current?.ended) this.finish(lane, current, false);
      // C82-F01: a pot cue whose async start (seek) is still pending past its payout window never plays.
      if (current && this.running.get(lane) === current && !current.playing && this.lateForPayout(current.cue, now)) { current.outcome = 'payout_late'; this.finish(lane, current, true); }
      // A broken native completion callback must not block the lane indefinitely.
      if (current && this.running.get(lane) === current && now - current.started > ('maxPlayMs' in soundCatalog[current.cue.sound] ? (soundCatalog[current.cue.sound] as { maxPlayMs: number }).maxPlayMs : 5000)) { current.outcome = 'max_play_timeout'; this.finish(lane, current, true); this.port.error(); }
      if (this.running.has(lane)) { this.dropDuePayouts(lane, now); continue; }
      // A cue waiting for its moment holds the cues behind it in the same lane (event order: pot → victory → shuffle).
      let index = -1;
      for (let i = 0; i < this.queue.length; i++) {
        const cue = this.queue[i];
        if (this.lane(cue.sound) !== lane) continue;
        if (this.waiting(cue, now)) break;
        const playable = !this.seeking.has(cue.sound) && this.ready(cue.sound);
        // C82-F01: a due pot cue is not skipped for a ready cue behind it: it starts now or is dropped.
        if (cue.startAt !== undefined && (!playable || this.lateForPayout(cue, now))) { this.dropPayout(i, now); i--; continue; }
        if (playable) { index = i; break; }
      }
      if (index < 0) continue;
      const cue = this.queue[index];
      if (lane === 'result') {
        // Event order: the action that ended the hand is heard first, but only briefly.
        const action = this.running.get('action');
        if (action && cue.startAt === undefined) {
          if (now - cue.at < RESULT_YIELD_MS) continue;
          action.outcome = 'interrupted'; this.finish('action', action, true);
        }
      }
      // An unavailable voice must not block ready effects behind it.
      this.queue.splice(index, 1);
      const run: Run = { cue, started: now, playing: false };
      this.running.set(lane, run);
      void this.start(lane, run);
    }
    if (this.busy) this.wake(); else this.idle();
  }
  private async start(lane: Lane, run: Run) {
    const sound = run.cue.sound;
    this.seeking.add(sound);
    try {
      const player = this.voice(sound);
      // Released between the ready check and the start: nothing to play, not a playback error.
      if (!player) { run.outcome = 'unavailable'; this.finish(lane, run, false); return; }
      player.pause();
      await player.seekTo(run.cue.endAt === undefined ? 0 : Math.max(0, (this.clock() - (run.cue.endAt - 5000)) / 1000));
      if (!this.enabled || this.running.get(lane) !== run) return;
      const gain = this.port.gain(sound);
      run.started = this.clock();
      player.volume = this.volume(run, run.started);
      if (player.setPlaybackRate) {
        player.shouldCorrectPitch = true;
        player.setPlaybackRate(sound === 'deal' ? 1.5 : 1, 'high');
      }
      if (run.cue.endAt !== undefined && this.clock() >= run.cue.endAt) { run.outcome = 'window_end'; this.finish(lane, run, true); return; }
      // Android applies the native volume setter asynchronously; do not read it back.
      // A slow seek must never start a sound that no longer matches the table.
      if (gain <= 0 || this.since(run.cue, this.clock()) > this.maxWait(sound) || this.lateForPayout(run.cue, this.clock())) { run.outcome = 'expired'; this.finish(lane, run, false); return; }
      run.remove = this.port.onEnd(sound, () => {
        if (!run.playing || this.running.get(lane) !== run) return;
        run.ended = true;
        this.finish(lane, run, false);
      }, () => {
        if (this.running.get(lane) !== run) return;
        this.trace('error', sound); run.outcome = 'error'; this.finish(lane, run, true); this.port.error();
      });
      run.playing = true;
      player.play();
      this.timing('client_audio_started', run.cue, { mode: 'sound', queueWaitMs: Math.round(run.started - run.cue.at) });
      this.trace('play_requested', sound);
    } catch {
      if (this.running.get(lane) === run) { run.outcome = 'play_failed'; this.finish(lane, run, true); this.port.error(); }
    } finally { this.seeking.delete(sound); }
  }
  /** A released pot cue past its payout window (C82-F01). */
  private lateForPayout(cue: Queued, now: number) { return cue.startAt !== undefined && now - cue.startAt > PAYOUT_LATE_MS; }
  private dropPayout(index: number, now: number) {
    const [cue] = this.queue.splice(index, 1);
    this.timing('client_audio_dropped', cue, { reason: 'not_ready_at_payout', waitedMs: Math.round(now - cue.at) });
  }
  /** The lane is taken at a pot cue's moment: the cue cannot start with its payout, so it is dropped (C82-F01). */
  private dropDuePayouts(lane: Lane, now: number) {
    for (let i = 0; i < this.queue.length; i++) {
      const cue = this.queue[i];
      if (this.lane(cue.sound) === lane && cue.startAt !== undefined && now >= cue.startAt) { this.dropPayout(i, now); i--; }
    }
  }
  private finish(lane: Lane, run: Run, pause: boolean) {
    if (this.running.get(lane) !== run) return;
    this.trace(pause ? 'cancelled' : 'finished', run.cue.sound);
    if (this.port.timing) {
      const now = this.clock();
      this.timing('client_audio_finished', run.cue, { outcome: run.outcome ?? (pause ? 'cancelled' : 'finished'),
        playMs: Math.round(now - run.started), totalMs: Math.round(now - run.cue.at) });
    }
    this.running.delete(lane);
    run.remove?.();
    this.idle();
    if (pause) {
      // Native hook disposal can precede this hook's cleanup.
      try { this.voice(run.cue.sound)?.pause(); } catch { /* Already released. */ }
    }
  }
  private volume(run: Run, now: number) {
    const envelope = run.cue.endAt === undefined ? 1 : Math.max(0, Math.min(1, (now - run.started) / 60, (run.cue.endAt - now) / 180));
    return this.port.gain(run.cue.sound) * envelope;
  }
  refreshVolumes() {
    for (const run of this.running.values()) {
      const player = this.voice(run.cue.sound);
      if (player) player.volume = this.volume(run, this.clock());
    }
  }
  cancel() {
    this.queue = [];
    this.releases.clear();
    for (const [lane, run] of this.running) this.finish(lane, run, true);
    // Outstanding seeks retain their lock until settled, even after re-enable.
    this.idle();
  }
}
