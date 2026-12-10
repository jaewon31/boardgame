import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setup,table,identity,until,deferred,view} from '../../../../../apps/server/test/support/auth-harness.ts';

test('pruning drops only the prefix no pending check can use, across accounts and rooms',async t=>{
  const app=await setup(t),room=await table(app,1,false),old=room.all[1];
  const stats=()=>{const {authPending,loginChanges}=app.lobby.stats();return [authPending,loginChanges];};
  const hold=async(id:any)=>{
    const peer=await app.connect(id), n=app.fake.started.get(id.token)??0, release=app.fake.gate(id.token);
    peer.send({type:'currentRoom'});
    await until(()=>app.fake.started.get(id.token)===n+1);
    return {peer,release};
  };
  const early=await hold(old.ident);
  const next=app.fake.register(identity(2)), b=await app.connect(next);
  b.send({type:'currentRoom'});await b.next('joined');assert.deepEqual(stats(),[1,1]);
  const middle=await hold(next);
  const independent=await app.connect(app.fake.register(identity(41)));
  independent.send({type:'create',game:'holdem',nickname:'Other'});await independent.next('joined');
  assert.deepEqual(stats(),[2,2]);
  early.release('ok');assert.equal(await early.peer.closed(),4003);
  assert.deepEqual(stats(),[1,1],'only the later record may still matter');
  middle.release('ok');await middle.peer.next('joined');assert.deepEqual(stats(),[0,0]);
  assert.equal((await view(room.host,old.id)).connected,true);
  independent.send({type:'ping',id:42});await independent.next('pong');
  for(const identity of [old.ident,next])for(const secret of [identity.account,identity.session,identity.token])
    assert.ok(!JSON.stringify(app.lobby.stats()).includes(secret));
});

test('two unavailable rejoin attempts and manual retries preserve one refresh until terminal denial',async t=>{
  const app=await setup(t,{autoSeat:true}), id=app.fake.register(identity(52));
  const c=app.client(id,{heartbeatMs:60,heartbeatTimeoutMs:1000,retryMs:30});
  const gate=deferred();let count=0;
  c.c.refreshAccessToken=async()=>{count++;await gate.promise;};
  c.c.enter({type:'create',game:'holdem',nickname:'Tester'});
  await until(()=>c.state?.status==='connected');
  app.fake.next(id.token,401);await until(()=>count===1);
  const nextAnswer=app.fake.gate(id.token);const started=app.fake.started.get(id.token)!;
  app.fake.next(id.token,503,401);gate.resolve();
  await until(()=>app.fake.started.get(id.token)===started+1);
  c.c.refresh();nextAnswer(503);
  await until(()=>app.fake.count(id.token)>=started+2);
  for(let i=0;i<4;i++)c.c.refresh();
  await until(()=>c.state?.status==='error');
  assert.equal(count,1);
  assert.equal(c.diagnostics.filter(e=>e.event==='client_reauth_started').length,1);
  c.c.refresh();await until(()=>c.state?.status==='connected');assert.equal(count,1);
});

test('closed sockets can leave more pending checks than the concurrent connection cap; settlements drain them',async t=>{
  const app=await setup(t,{maxConnections:2});
  const releases=[];
  for(let i=0;i<3;i++){
    const id=app.fake.register(identity(80+i)), peer=await app.connect(id);
    const release=app.fake.gate(id.token);releases.push(release);
    peer.send({type:'currentRoom'});
    await until(()=>app.fake.started.get(id.token)===1);
    peer.socket.terminate();await peer.closed();
    await until(()=>app.lobby.stats().connections===0);
  }
  assert.equal(app.lobby.stats().authPending,3);
  for(const release of releases)release('network');
  await until(()=>app.lobby.stats().authPending===0);
  assert.equal(app.lobby.stats().loginChanges,0);
});
