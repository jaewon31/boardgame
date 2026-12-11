// 7-3-7 + 7-4 minimal reproduction (verification only; product and test code untouched).
// Run from the repo root: node --test docs/verification/7-3-7-to-4/scripts/auth-recovered-outage.repro.test.ts
// Fake identities only; auth goes to the in-process SupabaseFake (no real service).
//
// Finding (soak): a short auth outage that covers a connection's server re-check AND its 500 ms retries, but ENDS BEFORE
// the validity expires, still ends the connection with 1013 at expiry: onAuthExpiry() sees auth.unavailable and calls
// expireUnavailable() without one more check, although the service already answers again. The approved policy D5 is
// "the outage continues until the validity expires -> 1013"; 7-3-2 B3 covers only "re-check fails once, the retry succeeds".
// Same timing as B3/B4 in apps/server/test/auth-validity.test.ts (validity 3000 ms, re-check at 1000 ms, no jitter):
// re-check at ~1000 ms and its retries at ~1500/~2000 ms fail (retries stop once less than lead 900 + 500 ms is left), the service is
// healthy again from ~2000 ms, expiry at ~3000 ms. Production timing (validity 15 s, re-check 9-10.5 s, lead 4.5 s): retries stop at
// about 10.5 s, so an outage covering the re-check that ends anywhere before 15 s gives the same 1013.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, table, observerFor, view, until } from '../../../../apps/server/test/support/auth-harness.ts';

test('AUTH-R1 outage over the re-check and its retries, recovered ~1 s before expiry: connection still ends with 1013 at expiry (current behaviour)', async t => {
  const app = await setup(t, { authValidityMs: 3000, authRecheckMs: 1000, authRecheckJitterMs: [0, 0], seatRetentionMs: 300_000 });
  const tb = await table(app), who = tb.bystander, obs = observerFor(tb, who);
  const before = await view(obs, who.id);
  app.fake.next(who.ident.token, 503, 503, 503); // the re-check and its retries (every 500 ms while >= lead + 500 ms is left) fail; every later RPC succeeds
  const at = Date.now();
  await until(() => app.lobby.stats().auth.recheckUnavailable >= 3, 2500);
  const recoveredAfter = Date.now() - at;
  const code = await who.peer.closed(4000);
  const closedAfter = Date.now() - at;
  t.diagnostic(`service healthy again after ${recoveredAfter} ms; connection closed with ${code} after ${closedAfter} ms`);
  assert.equal(code, 1013, 'current behaviour: 1013 although the auth service answered again before expiry');
  assert.equal(who.peer.closeReason, 'Authentication unavailable');
  assert.ok(closedAfter - recoveredAfter >= 800, 'the close comes about 1 s after the service recovered');
  // No further RPC was attempted for this token between the recovery and the close (the healthy service was never asked).
  const after = await view(obs, who.id);
  assert.deepEqual([after.member, after.seat, after.stack, after.held, after.connected], [true, before.seat, before.stack, true, false], 'seat and chips kept (ordinary disconnect path)');
});

test('AUTH-R2 control: the same outage ending before the retry (one failure) keeps the connection (B3 behaviour)', async t => {
  const app = await setup(t, { authValidityMs: 3000, authRecheckMs: 1000, authRecheckJitterMs: [0, 0], seatRetentionMs: 300_000 });
  const tb = await table(app), who = tb.bystander;
  app.fake.next(who.ident.token, 503);
  await until(() => app.lobby.stats().auth.recheckOk >= 1, 2500);
  assert.equal(await who.peer.closed(3500), undefined);
});
