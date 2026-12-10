// Railway extracts the display body from message, not from event.
/**
 * 7-2-3 levels: debug = detailed development diagnostics (off unless DEBUG_LOG=1 / EXPO_PUBLIC_DEBUG_LOG=1),
 * info = state transitions needed in operation, warn = abnormal but recoverable, error = failures and integrity.
 */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';
/** A normal operation that took at least this long is logged (warn) even when debug logs are off. */
export const DIAGNOSTIC_SLOW_MS = 1000;
export function logRecord<T extends {event: string}>(entry: T, level: LogLevel = 'info') {
  return {...entry, message: entry.event, level, timestamp: new Date().toISOString()};
}
export function validConnectionId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);
}
// Close reasons are peer-controlled. Never log arbitrary reason/error/message text.
const reasons = new Set([
  'Server busy', 'Too many connections', 'Join timeout', 'Too many pending requests',
  'Request failed', 'Rate limit', 'Authentication unavailable', 'Account session expired',
  'Left room', 'Account replaced', 'Session replaced', 'Authentication required',
]);
export function safeCloseReason(reason: string): string {
  return reason === '' ? 'empty' : reasons.has(reason) ? reason : 'redacted';
}
// Native failures may embed URLs/IPs. Emit only a fixed category, never the text.
export function transportFailure(value: unknown): string {
  if (typeof value !== 'string') return 'unknown';
  if (/timed? ?out|timeout/i.test(value)) return 'timeout';
  if (/unknownhost|resolve host|name resolution|getaddrinfo/i.test(value)) return 'dns';
  if (/ssl|tls|certificate|handshake/i.test(value)) return 'tls';
  if (/refused|econnrefused/i.test(value)) return 'refused';
  if (/reset|econnreset|connection abort/i.test(value)) return 'reset';
  if (/eof|end of stream|socket closed/i.test(value)) return 'closed';
  return 'unknown';
}
