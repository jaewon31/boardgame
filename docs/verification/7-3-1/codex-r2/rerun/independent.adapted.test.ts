import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setup, table, identity, until, view} from '../../../../../apps/server/test/support/auth-harness.ts';

test('late authentication cannot revive membership after newer device explicitly left', async t => {
  const app = await setup(t), room = await table(app, 1, false);
  const old = room.all[1], account = Number(old.ident.account.slice(-12));
  const pending = await app.connect(old.ident);
  const count = app.fake.started.get(old.ident.token)!;
  const release = app.fake.gate(old.ident.token);
  pending.send({type:'join', code:room.code, nickname:'Old'});
  await until(() => app.fake.started.get(old.ident.token) === count + 1);
  const newer = await app.connect(app.fake.register(identity(account)));
  newer.send({type:'currentRoom'});
  const joined:any = await newer.next('joined');
  assert.equal(joined.playerId, old.id);
  newer.send({type:'leave'});
  await newer.next('left');
  assert.equal((await view(room.host, old.id)).member, false);
  release('ok');
  const observed = await Promise.race([pending.next('joined').then(()=>'joined',()=>undefined),pending.closed().then(c=>c)]);
  assert.equal(observed, 4003, 'stale request must not resurrect explicitly removed membership');
});

test('retry after refresh resolves but before currentRoom is authenticated keeps one refresh', async t => {
  const app = await setup(t, {autoSeat:true});
  const id = app.fake.register(identity(55));
  const c = app.client(id,{heartbeatMs:50,heartbeatTimeoutMs:1500,retryMs:30});
  let count=0, gate:any;
  c.c.refreshAccessToken=async()=>{count++;await new Promise<void>(r=>gate=r);};
  c.c.enter({type:'create',game:'holdem',nickname:'Probe'});
  await until(()=>c.state?.status==='connected');
  app.fake.next(id.token,401);await until(()=>count===1);
  const started=app.fake.started.get(id.token)!;
  const release=app.fake.gate(id.token);
  gate();await until(()=>app.fake.started.get(id.token)===started+1);
  c.c.refresh();
  release(401);
  await until(()=>count>1||c.state?.status==='error');
  assert.equal(count,1,'pending server join is still the same recovery episode');
});
