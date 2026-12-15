// 9-1: accepted friends of the account that owns a verified access token. Uses the existing Supabase RPC
// `list_friends` (002_friends.sql: SECURITY DEFINER, rows where auth.uid() is a participant) with the user's own token,
// exactly as the friend statistics API does; no new RPC, table or permission. Pending rows are never friends.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Accepted friend ids from a `list_friends` answer; throws on anything that is not that answer. */
export function acceptedFriends(rows: unknown): string[] {
  if (!Array.isArray(rows)) throw new Error('FRIENDS_MALFORMED');
  const ids: string[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') throw new Error('FRIENDS_MALFORMED');
    const { other_id: other, status } = row as { other_id?: unknown; status?: unknown };
    if (status === 'accepted' && typeof other === 'string' && UUID.test(other)) ids.push(other.toLowerCase());
  }
  return ids;
}

export function friendDirectory(url: string, key: string) {
  if (!/^https:\/\/[^/]+\.supabase\.co\/?$/.test(url) || !key.startsWith('sb_publishable_')) throw new Error('Invalid Supabase friend configuration');
  return async (token: string): Promise<string[]> => {
    const response = await fetch(url.replace(/\/$/, '') + '/rest/v1/rpc/list_friends', {
      method: 'POST', headers: { apikey: key, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: '{}', signal: AbortSignal.timeout(4000),
    });
    if (response.status !== 200) { void response.body?.cancel().catch(() => {}); throw new Error('FRIENDS_UNAVAILABLE'); }
    return acceptedFriends(await response.json());
  };
}
