// FT-BUG-033: how one current_account_session answer is classified, what an RPC `null` really means (checked against
// the real SQL of migrations 001-006 in PGlite), and what the change means for the HTTP friend statistics API.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { get } from 'node:http';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { PGlite } from '@electric-sql/pglite';
import { accountAuthorizer, accountSessionVerifier, AuthUnavailableError } from '../src/accountSession.ts';
import { friendStatsApi } from '../src/friendStatsApi.ts';
import { FriendStatsStore } from '../src/FriendStatsStore.ts';
import { createAppServer } from '../src/http.ts';

const account = '00000000-0000-4000-8000-000000000001', session = '10000000-0000-4000-8000-000000000001';
const token = 'test.' + Buffer.from(JSON.stringify({ sub: account, session_id: session })).toString('base64url') + '.SECRET-SIGNATURE';
type Answer = Response | (() => Promise<Response>) | Error;
function mockFetch(t: import('node:test').TestContext, answer: () => Answer) {
  t.mock.method(globalThis, 'fetch', async (_url: unknown, init: RequestInit) => {
    assert.equal((init.headers as Record<string, string>).Authorization, 'Bearer ' + token);
    const a = answer();
    if (a instanceof Error) throw a;
    return typeof a === 'function' ? a() : a;
  });
}
const verify = accountSessionVerifier('https://test.supabase.co', 'sb_publishable_test');
const status = (code: number) => new Response(JSON.stringify({ code: 'PGRST301', message: 'detail with ' + token }), { status: code });

test('authenticated: 200 UUID with a session claim', async t => {
  mockFetch(t, () => new Response(JSON.stringify(account)));
  assert.deepEqual(await verify(token), { accountId: account, sessionId: session, expiresAt: null });
});

test('definite rejections: 401, RPC null, missing and oversized token', async t => {
  let answer: Answer = status(401);
  mockFetch(t, () => answer);
  assert.deepEqual(await verify(token), { rejected: 'invalid' });
  answer = new Response('null');
  assert.deepEqual(await verify(token), { rejected: 'session_ended' });
  assert.deepEqual(await verify(''), { rejected: 'missing' });
  assert.deepEqual(await verify('x'.repeat(8193)), { rejected: 'invalid' });
});

test('every answer that cannot prove the token invalid is "unavailable", with a fixed reason and no response text', async t => {
  let answer: Answer = status(500);
  mockFetch(t, () => answer);
  const cases: Array<[Answer, string]> = [
    [status(500), 'http_5xx'], [status(502), 'http_5xx'], [status(503), 'http_5xx'], [status(504), 'http_5xx'],
    [status(429), 'http_429'], [status(408), 'http_408'], [status(403), 'http_4xx'], [status(400), 'http_4xx'],
    [status(404), 'http_4xx'], [status(409), 'http_4xx'], [status(422), 'http_4xx'],
    [new DOMException('The operation was aborted due to timeout', 'TimeoutError'), 'timeout'],
    [new TypeError('fetch failed: getaddrinfo ENOTFOUND test.supabase.co'), 'network'],
    [new TypeError('fetch failed: certificate has expired'), 'network'],
    [new TypeError('fetch failed: ECONNREFUSED'), 'network'], [new TypeError('fetch failed: other side closed'), 'network'],
    [new Error('anything else ' + token), 'network'],
    [new Response('<html>gateway</html>'), 'malformed'], [new Response('{"id":"' + account + '"}'), 'malformed'],
    [new Response('42'), 'malformed'], [new Response('"not-a-uuid"'), 'malformed'], [new Response(''), 'malformed'],
  ];
  for (const [value, reason] of cases) {
    answer = value;
    const error = await verify(token).then(() => null, (e: unknown) => e);
    assert.ok(error instanceof AuthUnavailableError, `${reason}: ${String(error)}`);
    assert.equal(error.reason, reason);
    assert.equal(error.message, 'Authentication unavailable');
    assert.ok(!JSON.stringify({ ...error, message: error.message, stack: error.stack }).includes('SECRET-SIGNATURE'), 'no token in the error');
  }
  // RPC accepted the JWT but the claim cannot be read locally: never trusted, never a definite rejection either.
  answer = new Response(JSON.stringify(account));
  await assert.rejects(verify('a.%%%.b'), AuthUnavailableError);
});

test('R1 P2-01: only HTTP 200 with a canonical UUID (any version/variant) authenticates; the session claim likewise', async t => {
  let answer: Answer = new Response(JSON.stringify(account));
  mockFetch(t, () => answer);
  // Accepted: the text forms PostgreSQL's uuid type can print, whatever the version/variant nibbles (also nil).
  for (const id of [account, '00000000-0000-0000-0000-000000000000', 'ffffffff-ffff-ffff-ffff-ffffffffffff', '123e4567-e89b-12d3-a456-426614174000',
    '00000000-0000-0000-c000-000000000000', 'ABCDEF01-2345-6789-ABCD-EF0123456789']) {
    answer = new Response(JSON.stringify(id));
    assert.deepEqual(await verify(token), { accountId: id, sessionId: session, expiresAt: null }, id);
  }
  // Rejected as unproven (never an identity): 36 hex/dash characters that are not 8-4-4-4-12, braces, spaces, short/long.
  for (const id of ['------------------------------------', '000000000000-0000-4000-8000-00000000', '0000000000000000000000000000000000-1',
    '00000000-0000-4000-8000-00000000000g', '{00000000-0000-4000-8000-000000000001}', ' 00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-0000000000012', '000000000000400080000000000000000001']) {
    answer = new Response(JSON.stringify(id));
    await assert.rejects(verify(token), (e: unknown) => e instanceof AuthUnavailableError && e.reason === 'malformed', id);
  }
  // A success body with any status but 200 proves nothing: unavailable (seat protection policy), not authenticated.
  for (const code of [201, 202, 203, 204, 206, 226]) {
    answer = new Response(code === 204 ? null : JSON.stringify(account), { status: code });
    await assert.rejects(verify(token), (e: unknown) => e instanceof AuthUnavailableError && e.reason === 'http_status', String(code));
  }
});

test('R1 P2-01: the session_id claim must be a canonical UUID too', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify(account)));
  const claim = (id: unknown) => 'test.' + Buffer.from(JSON.stringify({ sub: account, session_id: id })).toString('base64url') + '.SECRET-SIGNATURE';
  assert.deepEqual(await verify(claim(session)), { accountId: account, sessionId: session, expiresAt: null });
  for (const id of ['------------------------------------', '00000000000040008000000000000001', '1000000-0000-4000-8000-0000000000001', 42, null])
    await assert.rejects(verify(claim(id)), (e: unknown) => e instanceof AuthUnavailableError && e.reason === 'malformed', String(id));
});

test('real time: a hanging RPC is aborted by the 4 s timeout as "timeout"; a slow but answered RPC still verifies', async t => {
  let hang = true;
  t.mock.method(globalThis, 'fetch', (_url: unknown, init: RequestInit) => hang
    ? new Promise<Response>((_, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason), { once: true }))
    : new Promise<Response>(resolve => setTimeout(() => resolve(new Response(JSON.stringify(account))), 300)));
  const started = Date.now();
  const error = await verify(token).then(() => null, (e: unknown) => e);
  assert.ok(error instanceof AuthUnavailableError); assert.equal(error.reason, 'timeout');
  assert.ok(Date.now() - started >= 3900, `aborted after ${Date.now() - started} ms`);
  hang = false;
  assert.deepEqual(await verify(token), { accountId: account, sessionId: session, expiresAt: null });
});

test('accountAuthorizer keeps the earlier contract: identity, null for a definite rejection, throw when unavailable', async t => {
  let answer: Answer = new Response(JSON.stringify(account));
  mockFetch(t, () => answer);
  const authorize = accountAuthorizer('https://test.supabase.co', 'sb_publishable_test');
  assert.deepEqual(await authorize(token), { accountId: account, sessionId: session });
  answer = status(401); assert.equal(await authorize(token), null);
  answer = new Response('null'); assert.equal(await authorize(token), null);
  assert.equal(await authorize(''), null);
  answer = status(403); await assert.rejects(authorize(token), /unavailable/);
  answer = status(503); await assert.rejects(authorize(token), /unavailable/);
});

test('HTTP friend statistics: definite rejection -> 401, undecidable answer (now including 403/408/malformed) -> 503', async t => {
  let answer: Answer = status(401);
  mockFetch(t, () => answer);
  const dir = mkdtempSync(join(tmpdir(), 'ft-bug-033-'));
  const store = new FriendStatsStore(join(dir, 'stats.sqlite'));
  const server = createAppServer(() => true, friendStatsApi(store, accountAuthorizer('https://test.supabase.co', 'sb_publishable_test'), 'https://test.supabase.co', 'sb_publishable_test'));
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { await new Promise<void>(r => server.close(() => r())); store.close(); rmSync(dir, { recursive: true, force: true }); });
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/friends/00000000-0000-4000-8000-000000000002/stats`;
  const fetchStats = async () => {
    // node:http, not fetch (fetch is the mocked Supabase boundary here).
    const [code, body] = await new Promise<[number, string]>((resolve, reject) => get(url, { headers: { Authorization: 'Bearer ' + token } }, res => {
      let text = ''; res.on('data', c => { text += c; }); res.on('end', () => resolve([res.statusCode!, text]));
    }).on('error', reject));
    return [code, (JSON.parse(body) as { error: string }).error];
  };
  assert.deepEqual(await fetchStats(), [401, 'AUTH_REQUIRED']);
  answer = new Response('null'); assert.deepEqual(await fetchStats(), [401, 'AUTH_REQUIRED']);
  for (const value of [status(403), status(408), status(400), status(503), status(429), new Response('<html>'), new TypeError('fetch failed')]) {
    answer = value; assert.deepEqual(await fetchStats(), [503, 'STATS_UNAVAILABLE']);
  }
});

test('what an RPC null means: current_account_session (migrations 001-006) answers null only when no current session exists', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
      create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb default '{}');
      create table auth.sessions(id uuid primary key,user_id uuid references auth.users on delete cascade,created_at timestamptz not null);
      create function auth.jwt() returns jsonb language sql stable as $$select nullif(current_setting('request.jwt.claims',true),'')::jsonb$$;
      create function auth.uid() returns uuid language sql stable as $$select (auth.jwt()->>'sub')::uuid$$;
      grant usage on schema auth,public to anon,authenticated,service_role;
      alter default privileges in schema public grant execute on functions to service_role;`);
    for (const file of ['001_accounts', '002_friends', '003_single_session', '004_anonymous_onboarding', '005_repair_account_session', '006_readonly_session_policies'])
      await db.exec(readFileSync(new URL(`../../../supabase/migrations/${file}.sql`, import.meta.url), 'utf8'));
    const s2 = '10000000-0000-4000-8000-000000000002';
    await db.query('insert into auth.users(id) values($1)', [account]);
    await db.query("insert into auth.sessions values($1,$2,'2026-01-01')", [session, account]);
    const call = async (claims: Record<string, unknown>) => {
      await db.exec('reset role');
      await db.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify(claims)]);
      await db.exec('set role authenticated');
      const value = (await db.query<{ id: string | null }>('select public.current_account_session() id')).rows[0].id;
      await db.exec('reset role');
      return value;
    };
    assert.equal(await call({ sub: account, session_id: session, role: 'authenticated' }), account, 'current session');
    // R1 P2-01: the RPC's uuid comes back in the canonical 8-4-4-4-12 text form the verifier requires (also for any version).
    for (const v of [account, 'ABCDEF01-2345-6789-ABCD-EF0123456789']) {
      const text = (await db.query<{ t: string }>('select $1::uuid::text t', [v])).rows[0].t;
      assert.match(text, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    }
    assert.equal(await call({ role: 'authenticated' }), null, 'no subject (e.g. a non-user key)');
    assert.equal(await call({ sub: account, role: 'authenticated' }), null, 'no session claim');
    await db.query("insert into auth.sessions values($1,$2,'2026-02-01')", [s2, account]); // newer login on another device
    assert.equal(await call({ sub: account, session_id: session, role: 'authenticated' }), null, 'replaced by a newer login');
    assert.equal(await call({ sub: account, session_id: s2, role: 'authenticated' }), account);
    await db.query('delete from auth.sessions where id=$1', [s2]); // signed out / session removed
    assert.equal(await call({ sub: account, session_id: s2, role: 'authenticated' }), null, 'signed out');
    // A database failure is not null: it is an error (PostgREST 5xx), i.e. "unavailable".
    await db.exec('reset role'); await db.exec('alter table public.account_sessions rename to account_sessions_gone');
    await assert.rejects(call({ sub: account, session_id: session, role: 'authenticated' }));
  } finally { await db.close(); }
});
