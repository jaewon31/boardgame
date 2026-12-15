// 9-1 R5 (Codex R4-01) over the real lobby with the real mobile PresenceClient (ws as its WebSocket): an answer the
// server refused unprocessed (AUTH_UNAVAILABLE that keeps the connection: a refreshed token whose check failed for a
// moment while the verified validity remains) must not leave a still-open invite unanswerable; an answer on its way is
// never sent twice; no answer is retried by itself.
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket as NodeSocket } from 'ws';
import type { ServerMessage } from '@boardgame/shared';
import { setup, identity, jwt, until, sleep, type Identity } from './support/auth-harness.ts';
import { PresenceClient, type PresenceAnswer } from '../../mobile/src/services/presenceClient.ts';

type Msg<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>;

async function world(t: TestContext) {
  const friends = new Map<string, string[]>();
  const app = await setup(t, { friends: async token => friends.get(app.fake.accounts.get(token) ?? '') ?? [] });
  const [a, b] = [1, 2].map(n => app.fake.register(identity(n)));
  friends.set(a.account, [b.account]); friends.set(b.account, [a.account]);
  let n = 0;
  const fresh = (id: Identity) => { const token = jwt(id.account, id.session, 'r5-' + ++n); app.fake.register({ ...id, token }); return token; };
  // A: the real app connection. Its token getter is what the app's session would hand out at each request.
  const original = globalThis.WebSocket;
  (globalThis as { WebSocket: unknown }).WebSocket = NodeSocket;
  let token = a.token;
  const answers: PresenceAnswer[] = [];
  const A = new PresenceClient(app.url, async () => token, () => {}, undefined, { heartbeatMs: 1e9, retryMs: [1e9] });
  A.onAnswer = answer => answers.push(answer);
  t.after(() => { A.dispose(); (globalThis as { WebSocket: unknown }).WebSocket = original; });
  A.start();
  await until(() => A.state.connected);
  // B invites A from its room.
  const host = await app.connect(b);
  host.send({ type: 'create', nickname: 'B', game: 'holdem' });
  await host.next('joined', () => true, 4000);
  const social = await app.connect(b);
  social.send({ type: 'presence' });
  await social.next('friendPresence', () => true, 4000);
  social.send({ type: 'gameInvite', friendId: a.account, requestId: 'r' });
  const sent = await social.next('inviteResult', () => true, 4000) as Msg<'inviteResult'>;
  assert.equal(sent.outcome, 'sent');
  await until(() => A.state.invites.length === 1);
  /** The app's session hands out a refreshed token whose first check fails for a moment (the RPC is briefly down). */
  const flaky = () => { token = fresh(a); app.fake.next(token, 503); return token; };
  return { app, a, b, A, answers, social, host, inviteId: sent.inviteId!, flaky, setToken: (v: string) => { token = v; } };
}

for (const accept of [true, false]) {
  test(`R5 R4-01: ${accept ? 'accept' : 'decline'} refused unprocessed (AUTH_UNAVAILABLE, connection kept) → the open invite can be answered again; it then works`, async t => {
    const w = await world(t);
    w.flaky();
    assert.equal(w.A.respond(w.inviteId, accept), true);
    assert.deepEqual(w.A.state.answering, [w.inviteId], 'waiting');
    // The error, then the client's one list request (handled after the refused answer), with the same token that now checks.
    await until(() => w.A.state.answering.length === 0);
    assert.equal(w.A.state.connected, true, 'the connection stayed');
    assert.deepEqual(w.A.state.invites.map(i => i.id), [w.inviteId], 'the card stays: the server still holds it unanswered');
    assert.equal(w.app.lobby.stats().friends!.invites, 1);
    assert.deepEqual(w.answers, [], 'nothing answered by itself (no automatic accept or join)');
    assert.equal(w.A.respond(w.inviteId, accept), true, 'answerable again');
    await until(() => w.answers.length === 1);
    assert.deepEqual((w.answers as PresenceAnswer[]).map(x => x.outcome), [accept ? 'join' : 'declined']);
    assert.deepEqual(w.A.state.invites, []);
    // The sender hears 'declined' now; an accepted invite is reported to it when the join settles (the app joins).
    if (!accept) await w.social.next('inviteResult', m => (m as Msg<'inviteResult'>).inviteId === w.inviteId && (m as Msg<'inviteResult'>).outcome === 'declined', 4000);
  });
}

test('R5 R4-01: an answer on its way (its auth check still running) is not released: a second tap sends nothing; one answer arrives', async t => {
  const w = await world(t);
  const token = jwt(w.a.account, w.a.session, 'slow'); w.app.fake.register({ ...w.a, token }); w.setToken(token);
  const release = w.app.fake.gate(token); // the answer's auth check waits
  assert.equal(w.A.respond(w.inviteId, true), true);
  await until(() => w.app.fake.started.get(token) === 1);
  w.A.sync(); // even a list asked for now is handled after the answer
  assert.equal(w.A.respond(w.inviteId, true), false, 'no double answer while it is on its way');
  release('ok');
  await until(() => w.answers.length === 1);
  await sleep(150);
  assert.deepEqual((w.answers as PresenceAnswer[]).map(x => x.outcome), ['join'], 'exactly one answer');
  assert.deepEqual(w.A.state.answering, []);
  assert.deepEqual(w.A.state.invites, [], 'an answered invite is not restored by the later list');
});

test('R5 R4-01: refused unprocessed, then the invite is cancelled before the list arrives → the card goes and is not restored', async t => {
  const w = await world(t);
  const token = jwt(w.a.account, w.a.session, 'cancel'); w.app.fake.register({ ...w.a, token }); w.setToken(token);
  const first = w.app.fake.gate(token), release = w.app.fake.gate(token); // the answer's check, then the list request's
  assert.equal(w.A.respond(w.inviteId, true), true);
  await until(() => w.app.fake.started.get(token) === 1);
  first(503); // the answer is refused unprocessed; the client asks for the list, whose check waits
  await until(() => w.app.fake.started.get(token) === 2);
  w.host.send({ type: 'leave' }); // the sender's room ends: the server cancels the invite
  await until(() => w.A.state.invites.length === 0);
  assert.deepEqual(w.A.state.answering, [], 'settled with the card');
  release('ok');
  await sleep(200);
  assert.deepEqual(w.A.state.invites, [], 'the list does not bring it back (no card: nothing to answer)');
  assert.deepEqual(w.A.state.answering, []);
  assert.deepEqual(w.answers, [], 'nothing answered by itself');
});

test('R5 R4-01: the list request fails too → still waiting (no retry loop); the next error may ask once more; then answerable', async t => {
  const w = await world(t);
  const token = w.flaky();
  w.app.fake.next(token, 503); // the list request's check fails as well
  assert.equal(w.A.respond(w.inviteId, true), true);
  await until(() => w.app.fake.count(token) === 2);
  await sleep(200);
  assert.equal(w.app.fake.count(token), 2, 'one list request per error, no loop');
  assert.deepEqual(w.A.state.answering, [w.inviteId], 'still waiting: nothing confirmed');
  w.A.sync(); // the app's own next sync (e.g. friends screen): handled after the refused answer
  await until(() => w.A.state.answering.length === 0);
  assert.equal(w.A.respond(w.inviteId, true), true);
  await until(() => w.answers.length === 1);
  assert.deepEqual((w.answers as PresenceAnswer[]).map(x => x.outcome), ['join']);
});
