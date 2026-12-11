// FT-BUG-032 (7-3-6 A3): exception text in room_error (both paths) keeps what failed and where, with credentials and
// e-mail addresses masked. Fake values only. The FT-BUG-027 diagnostic fields stay as they were.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { redactSecrets, stackFrames } from '@boardgame/shared';
import { HandIntegrityError, HoldemHand } from '../src/holdem/hand.ts';
import { memoryStore, setup, sleep, table } from './support/seat-harness.ts';

const FAKE = {
  jwt: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJGQUtFIn0.FAKE_SIGNATURE',
  bearer: 'FAKE_BEARER_VALUE', header: 'FAKE_HEADER_VALUE', access: 'FAKE_ACCESS_VALUE', refresh: 'FAKE_REFRESH_VALUE',
  secretKey: 'sb_secret_FAKE0123', publishableKey: 'sb_publishable_FAKE4567', email: 'fake.user+1@example.invalid',
};
const SECRET_TEXT = `upstream failed jwt ${FAKE.jwt} Bearer ${FAKE.bearer} authorization=${FAKE.header} `
  + `access_token=${FAKE.access} "refresh_token":"${FAKE.refresh}" ${FAKE.secretKey} ${FAKE.publishableKey} ${FAKE.email}`;
const leaked = (text: string) => Object.values(FAKE).filter(v => text.includes(v));

test('redactSecrets masks every credential form and e-mail, keeps ordinary and engine text', () => {
  const out = redactSecrets(SECRET_TEXT);
  assert.deepEqual(leaked(out), []);
  assert.match(out, /^upstream failed /);
  for (const keep of ['현재 판이 끝난 후 진행해 주세요.', 'Cannot read properties of undefined (reading \'stack\')', 'hand 3f2a revision 12 actor seat 4'])
    assert.equal(redactSecrets(keep), keep);
});

test('stackFrames keeps "at" frames only (a multi-line message never reaches them) and masks them', () => {
  const stack = `Error: first line\nsecond line Bearer ${FAKE.bearer}\n    at a (/app/x.ts:1:1)\n    at b (/app/${FAKE.email}/y.ts:2:2)\n    at c (z.ts:3:3)\n    at d (w.ts:4:4)`;
  const frames = stackFrames(stack);
  assert.deepEqual(leaked(frames), []);
  assert.equal(frames.split(' | ').length, 3);
  assert.ok(frames.startsWith('at a (/app/x.ts:1:1)'));
});

test('room_error (exception path): errorMessage and errorAt are masked; where/reason/roomRef/handRef/errorName kept', async t => {
  const errors: Array<Record<string, unknown>> = [];
  const app = await setup(t, { turnMs: 30, roomError: e => errors.push(e) }); const game = await table(app);
  t.mock.method(HoldemHand.prototype, 'timeout', function () { throw Error(SECRET_TEXT + '\nnext line ' + FAKE.jwt); });
  game.host.send({ type: 'startHand', previousHandId: null });
  await game.host.next('error', m => m.type === 'error' && m.code === 'GAME_ERROR', 3000);
  const entry = errors.find(e => e.event === 'room_error')!;
  assert.ok(entry);
  assert.deepEqual(leaked(JSON.stringify(entry)), []);
  assert.match(String(entry.errorMessage), /^upstream failed jwt \[redacted-jwt\]/);
  for (const k of ['where', 'reason', 'roomRef', 'handRef', 'errorName', 'errorAt']) assert.ok(entry[k] !== undefined && entry[k] !== '', k);
  assert.ok(String(entry.errorAt).startsWith('at '), 'stack frames only');
});

test('room_error (integrity path, room stopped): the masked message is logged with its diagnostic fields', async t => {
  const store = memoryStore(), errors: Array<Record<string, unknown>> = [];
  const app = await setup(t, { store, roomError: e => errors.push(e) });
  const s = await table(app);
  s.host.send({ type: 'startHand', previousHandId: null });
  const h = (await s.host.room(r => !!r.holdem)).holdem!;
  await sleep(20);
  const proto = HoldemHand.prototype as unknown as Record<string, (...args: unknown[]) => unknown>, pay = proto.pay;
  // An integrity failure whose own text carries the fake values (class B: the room stops, the error is logged as is).
  proto.pay = function (this: HoldemHand) { proto.pay = pay; throw new HandIntegrityError(SECRET_TEXT); };
  t.after(() => { proto.pay = pay; });
  (h.actorId === s.hostId ? s.host : s.guests[0].peer).send({ type: 'act', handId: h.id, revision: h.revision, action: 'call' });
  await s.host.next('error', m => m.type === 'error', 3000);
  const entry = errors.find(e => e.reason === 'integrity')!;
  assert.ok(entry, 'integrity room_error logged');
  assert.deepEqual(leaked(JSON.stringify(entry)), []);
  assert.match(String(entry.errorMessage), /^upstream failed jwt \[redacted-jwt\]/, 'the masked text itself is logged');
  assert.equal(entry.errorName, 'HandIntegrityError');
  for (const k of ['where', 'roomRef', 'errorName', 'kept']) assert.ok(entry[k] !== undefined, k);
});
