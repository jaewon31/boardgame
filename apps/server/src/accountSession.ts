/** A verified account and login session (RPC success for this exact JWT). */
export type AuthIdentity = { accountId: string; sessionId: string };
/**
 * FT-BUG-033: a definite "not authenticated" answer, by cause. None of them grants anything.
 * - `missing`: no token was sent.
 * - `invalid`: the auth server refused this token (HTTP 401: expired, forged, wrong key, ... — not told apart).
 * - `session_ended`: the RPC ran with a valid JWT and found no current session for it (signed out, replaced by a
 *   newer login, session removed or no session claim; see current_account_session in 005_repair_account_session.sql).
 */
export type AuthRejection = 'missing' | 'invalid' | 'session_ended';
export type AuthResult = AuthIdentity | { rejected: AuthRejection };
/** Why the answer could not be trusted either way. Fixed values only: never response bodies or exception text. */
export type AuthUnavailableReason = 'timeout' | 'network' | 'http_5xx' | 'http_429' | 'http_408' | 'http_4xx' | 'http_status' | 'malformed';
/** The auth check could not be completed: the request is refused, but nothing is concluded about the account. */
export class AuthUnavailableError extends Error {
  readonly reason: AuthUnavailableReason;
  constructor(reason: AuthUnavailableReason) { super('Authentication unavailable'); this.name = 'AuthUnavailableError'; this.reason = reason; }
}
export const isAuthRejection = (value: unknown): value is { rejected: AuthRejection } =>
  typeof value === 'object' && value !== null && 'rejected' in value;

// FT-BUG-033 (R1 P2-01): the canonical text form PostgreSQL's uuid type prints (8-4-4-4-12 hex). Any version and
// variant, as the column type accepts them; 36 hex/dash characters alone are not a UUID.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Classifies one current_account_session call. Throws AuthUnavailableError for every answer that cannot prove the
 * token invalid (timeouts, network/DNS/TLS failures, 5xx, 429, 408, other 4xx such as gateway 403/400, malformed or
 * unexpected bodies). Only HTTP 401 and a well-formed RPC `null` are definite rejections.
 */
export function accountSessionVerifier(url: string, key: string) {
  if (!/^https:\/\/[^/]+\.supabase\.co\/?$/.test(url) || !key.startsWith('sb_publishable_')) {
    throw new Error('Invalid Supabase authentication configuration');
  }
  return async (token: string): Promise<AuthResult> => {
    if (!token) return { rejected: 'missing' };
    if (token.length > 8192) return { rejected: 'invalid' };
    let response: Response;
    try {
      response = await fetch(url.replace(/\/$/, '') + '/rest/v1/rpc/current_account_session', {
        method: 'POST',
        headers: { apikey: key, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: '{}', signal: AbortSignal.timeout(4000),
      });
    } catch (error) {
      throw new AuthUnavailableError((error as { name?: unknown })?.name === 'TimeoutError' || (error as { name?: unknown })?.name === 'AbortError' ? 'timeout' : 'network');
    }
    // The RPC answers 200 on success; any other status (including other 2xx/3xx) proves nothing about the token.
    if (response.status !== 200) {
      // Drain without reading it into anything that could be logged.
      void response.body?.cancel().catch(() => {});
      if (response.status === 401) return { rejected: 'invalid' };
      throw new AuthUnavailableError(response.status >= 500 ? 'http_5xx' : response.status === 429 ? 'http_429' : response.status === 408 ? 'http_408'
        : response.status >= 400 ? 'http_4xx' : 'http_status');
    }
    let id: unknown;
    try { id = await response.json(); } catch { throw new AuthUnavailableError('malformed'); }
    if (id === null) return { rejected: 'session_ended' };
    if (typeof id !== 'string' || !UUID.test(id)) throw new AuthUnavailableError('malformed');
    // RPC success verifies this exact JWT (and that it carries a session claim); only then trust that claim.
    let sessionId: unknown;
    try { sessionId = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).session_id; } catch { throw new AuthUnavailableError('malformed'); }
    if (typeof sessionId !== 'string' || !UUID.test(sessionId)) throw new AuthUnavailableError('malformed');
    return { accountId: id, sessionId };
  };
}

/**
 * The same check with the earlier contract: identity, `null` for a definite rejection, throw when unavailable.
 * Used by the HTTP friend statistics API (401 vs 503).
 */
export function accountAuthorizer(url: string, key: string) {
  const verify = accountSessionVerifier(url, key);
  return async (token: string): Promise<AuthIdentity | null> => {
    const result = await verify(token);
    return isAuthRejection(result) ? null : result;
  };
}
