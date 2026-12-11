/**
 * 7-2-3 (FT-BUG-031): client debug-level diagnostics switch, read once at start.
 * Debug lines (heartbeat ping/pong, every request sent, per-cue audio playback trace, retries beyond the first ones
 * of an outage) describe normal operation and are off by default. Enable with EXPO_PUBLIC_DEBUG_LOG=1 at build time,
 * or on web with localStorage['friends-table.diagnostics.debug'] = '1' and a reload (same mechanism as the game timing
 * switch in gameTiming.ts). Only this device's own console is affected; it is not a secret and grants nothing.
 * Info/warn/error diagnostics (connection state changes, failures, audio creation failure/recovery) are always on.
 */
/** FT-BUG-032: credentials and e-mail addresses masked in exception text that is logged (shared with the server). */
export { redactSecrets } from '@boardgame/shared';

export const DEBUG_LOG_STORAGE_KEY = 'friends-table.diagnostics.debug';

export function debugLogFromEnvironment(): boolean {
  try { if (process.env.EXPO_PUBLIC_DEBUG_LOG === '1') return true; } catch { /* No process env on this platform. */ }
  try { return (globalThis as { localStorage?: Storage }).localStorage?.getItem(DEBUG_LOG_STORAGE_KEY) === '1'; } catch { return false; }
}

export const debugLog = debugLogFromEnvironment();

/**
 * Console method for a structured entry's level (warn/error stand out on web consoles and Android logcat). Debug lines
 * use console.info like info: they only exist when debug logs were switched on, and must then be visible by default.
 */
export function consoleFor(level: unknown): (line: string) => void {
  return level === 'error' ? console.error : level === 'warn' ? console.warn : console.info;
}

/**
 * Audio scheduler trace (useGameAudio): a playback error is always logged (warn). Per-cue play_requested/finished/
 * cancelled lines (about 2 per sound, hundreds per minute in a game) only with debug logs on; when off, nothing is
 * built or serialized for them. Fields: fixed event and phase names and the sound name only.
 */
export function audioTraceLogger(debug: boolean): (phase: string, sound: string) => void {
  if (debug) return (phase, sound) => (phase === 'error' ? console.warn : console.info)(JSON.stringify({ event: 'game_audio', phase, sound }));
  return (phase, sound) => { if (phase === 'error') console.warn(JSON.stringify({ event: 'game_audio', phase, sound })); };
}
