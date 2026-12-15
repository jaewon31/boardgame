// 9-1 R1 (C91-04) cost comparison, not part of `npm test` (file name outside test/*.test.ts). Wire protocol only, so
// the same file measures the code before and after R1:
//   node --test test/support/measure-presence-r1.ts
// Per scenario: auth RPC calls (current_account_session), friend reads (list_friends), friendPresence frames received
// by every connection, and active WebSocket connections at the end of the scenario. Printed as one JSON line.
import { test } from 'node:test';
import type { ServerMessage } from '@boardgame/shared';
import { setup, identity, sleep, until, type Identity, type Peer } from './auth-harness.ts';

type Row = { scenario: string; authCalls: number; friendReads: number; statusFrames: number; connections: number };
const rows: Row[] = [];

async function scenario(t: import('node:test').TestContext, name: string, run: (ctx: {
  online: (id: Identity) => Promise<Peer>; room: (id: Identity, nick: string) => Promise<Peer>; a: Identity; b: Identity;
  connect: (id: Identity) => Promise<Peer>;
}) => Promise<void>) {
  const reads: string[] = [];
  let accounts!: Map<string, string>;
  const pairs = new Set<string>();
  const app = await setup(t, { friends: async token => {
    const me = accounts.get(token); if (!me) throw new Error('unknown'); reads.push(me);
    return [...pairs].flatMap(k => { const [x, y] = k.split('|'); return x === me ? [y] : y === me ? [x] : []; });
  } });
  accounts = app.fake.accounts;
  const a = app.fake.register(identity(1)), b = app.fake.register(identity(2));
  pairs.add([a.account, b.account].sort().join('|'));
  const peers: Peer[] = [];
  const connect = async (id: Identity) => { const p = await app.connect(id); peers.push(p); return p; };
  const online = async (id: Identity) => {
    const p = await connect(id); p.send({ type: 'presence' });
    await p.next('friendPresence', m => (m as Extract<ServerMessage, { type: 'friendPresence' }>).full, 4000); return p;
  };
  const room = async (id: Identity, nick: string) => { const p = await connect(id); p.send({ type: 'create', nickname: nick, game: 'holdem' }); await p.next('joined'); return p; };
  await run({ online, room, a, b, connect });
  await sleep(300);
  const authCalls = [...app.fake.calls.values()].reduce((s, n) => s + n, 0);
  const statusFrames = peers.reduce((s, p) => s + p.frames.filter(f => f.message.type === 'friendPresence').length, 0);
  rows.push({ scenario: name, authCalls, friendReads: reads.length, statusFrames, connections: app.lobby.stats().connections });
}

test('measure', async t => {
  for (const tabs of [1, 2, 5]) await scenario(t, `B ${tabs} social tab(s), A watching`, async ({ online, a, b }) => {
    await online(a);
    await Promise.all(Array.from({ length: tabs }, () => online(b)));
  });
  await scenario(t, 'B game socket + 2 social tabs, enters a room', async ({ online, room, a, b }) => {
    await online(a); await online(b); await online(b);
    await room(b, 'B');
  });
  await scenario(t, 'B 3 social tabs, 6 status changes in a row', async ({ online, connect, a, b }) => {
    await online(a); await online(b); await online(b); await online(b);
    for (let n = 0; n < 3; n++) {
      const p = await connect(b); p.send({ type: 'create', nickname: 'B', game: 'holdem' }); await p.next('joined');
      p.send({ type: 'leave' }); await p.next('left');
    }
  });
  await scenario(t, 'B 2 social tabs + A 2 tabs, B logs out (all B tabs close)', async ({ online, a, b }) => {
    await online(a); await online(a);
    const tabs = [await online(b), await online(b)];
    for (const p of tabs) p.socket.close();
    await until(() => tabs.every(p => p.closeCode !== undefined));
  });
  console.log('MEASURE ' + JSON.stringify(rows));
});
