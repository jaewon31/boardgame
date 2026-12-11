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
/**
 * FT-BUG-032 (7-3-6): exception text that must stay in a log (room_error, audio create_failed) with credentials and
 * e-mail addresses masked. The rest of the text (what failed, engine messages) is kept for diagnosis.
 */
const SECRET_PATTERNS: Array<[RegExp, string]> = [
  [/\b(?:proxy-)?authorization\b(["']?\s*[:=]\s*["']?)(?:(?:bearer|basic|token)\s+)?[^\s,;"'&}]+/gi, 'authorization$1[redacted]'],
  [/\bbearer\s+[^\s,;"'&}]+/gi, 'Bearer [redacted]'],
  [/\beyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]*\.?[A-Za-z0-9_-]*/g, '[redacted-jwt]'],
  [/\bsb_(?:secret|publishable)_[A-Za-z0-9_-]+/g, '[redacted-key]'],
  [/\b((?:access|refresh|id|provider)[_-]?token|api[_-]?key|apikey|client[_-]?secret|secret|password|token)\b(["']?\s*[:=]\s*["']?)[^\s,;"'&}]+/gi, '$1$2[redacted]'],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[redacted-email]'],
];
export function redactSecrets(text: string): string {
  let out = text;
  for (const [pattern, replacement] of SECRET_PATTERNS) out = out.replace(pattern, replacement);
  return out;
}
/** Up to `count` stack frames (`at …` lines only: a multi-line message never leaks into them), masked. */
export function stackFrames(stack: string | undefined, count = 3): string {
  return (stack ?? '').split('\n').map(line => line.trim()).filter(line => line.startsWith('at ')).slice(0, count).map(redactSecrets).join(' | ');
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
