// 7-3-2 ADAPTED COPY of docs/verification/7-3-1/codex-r1/rerun/codex-independent.test.ts (original unchanged). Only change:
// the request that receives the deferred/faulted RPC carries a refreshed token of the same login (`tok`), because within
// the 15 s validity the member's current token is not checked per request any more. Assertions unchanged.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {WebSocket} from '../../../../apps/server/node_modules/ws/wrapper.mjs';
import {setup,table,identity,until,sleep,view,waitRoom,refreshed} from '../../../../apps/server/test/support/auth-harness.ts';
import {RoomClient} from '../../../../apps/mobile/src/services/RoomClient.ts';
import {accountSessionVerifier,AuthUnavailableError} from '../../../../apps/server/src/accountSession.ts';

// Only setup/room creation helpers are reused; event order and assertions below are independent.
// Keep server transport OPEN after close is requested: proves detachment, not readyState filtering.
function transport(t:any){
 const servers:any[]=[]; const sent:any[]=[]; const closes:any[]=[]; let held:any;
 const send=WebSocket.prototype.send, close=WebSocket.prototype.close;
 t.mock.method(WebSocket.prototype,'send',function(this:any,raw:any,...args:any[]){
   if(this._isServer){if(!servers.includes(this))servers.push(this);sent.push({socket:this,m:JSON.parse(String(raw))});}
   return send.call(this,raw,...args);
 });
 t.mock.method(WebSocket.prototype,'close',function(this:any,...args:any[]){if(this===held){closes.push(args);return;}return close.apply(this,args);});
 return {servers,sent,closes,hold(s:any){held=s;},release(){const s=held;held=undefined;close.call(s,4003,'Account replaced');}};
}
for(const answer of [401,'null','ok'] as const)test(`independent race ${answer}: deferred RPC, takeover, queued act, delayed close`,async t=>{
 const tr=transport(t),app=await setup(t,{offlineGraceMs:2000}),tb=await table(app),who=tb.actor;
 const observer=tb.all.find(p=>p!==who)!.peer;
 const server=tr.sent.find(e=>e.m.type==='joined'&&e.m.playerId===who.id)!.socket;tr.hold(server);
 const tok=refreshed(app,who.ident);
 const before=await view(observer,who.id), count=app.fake.started.get(tok)??0;
 const release=app.fake.gate(tok);
 who.peer.send({type:'act',handId:tb.hand!.id,revision:tb.hand!.revision,action:'fold'},tok);
 who.peer.send({type:'standUp'},tok);
 await until(()=>app.fake.started.get(tok)===count+1);
 const nextId=app.fake.register(identity(Number(who.ident.account.slice(-12))));
 const next=await app.connect(nextId);next.send({type:'currentRoom'});await next.next('joined');
 assert.equal(server.readyState,WebSocket.OPEN,'close held before readyState change');
 const cut=tr.sent.length;release(answer);await sleep(70);
 let after=await view(observer,who.id);
 assert.deepEqual([after.connected,after.held,after.seat,after.stack,after.revision],[true,false,before.seat,before.stack,before.revision],'latest membership must survive stale authorization');
 assert.equal(app.fake.started.get(tok),count+1,'queued old request never authenticates');
 assert.equal(tr.sent.slice(cut).filter(e=>e.socket===server).length,0,'old transport receives no new frames');
 tr.release();await who.peer.closed();await sleep(30);
 after=await view(observer,who.id);assert.equal(after.connected,true);assert.equal(after.held,false);
 next.send({type:'ping',id:99});await next.next('pong');assert.equal(next.closeCode,undefined);
});

test('independent refusal: OPEN transport detached before subsequent game, chat and requests',async t=>{
 const tr=transport(t),app=await setup(t,{offlineGraceMs:2000}),tb=await table(app),who=tb.bystander;
 const old=tr.sent.find(e=>e.m.type==='joined'&&e.m.playerId===who.id)!.socket;tr.hold(old);
 const tok=refreshed(app,who.ident);app.fake.next(tok,401);who.peer.send({type:'ping',id:11},tok);await who.peer.next('error');
 assert.equal(old.readyState,1);assert.equal(tr.closes[0][0],4004);
 const cut=tr.sent.length,frameCut=who.peer.frames.length, count=app.fake.started.get(who.ident.token);
 tb.actor.peer.send({type:'act',handId:tb.hand!.id,revision:tb.hand!.revision,action:'call'});
 await waitRoom(tb.host,r=>r.holdem!.revision>tb.hand!.revision);
 tb.host.send({type:'chat',text:'post-refusal-independent'});
 who.peer.send({type:'currentRoom'});who.peer.send({type:'handReview',handId:tb.hand!.id});
 await sleep(80);
 assert.equal(app.fake.started.get(who.ident.token),count);
 assert.equal(tr.sent.slice(cut).filter(e=>e.socket===old).length,0,'detached invalid socket must not receive any room data');
 assert.equal(who.peer.frames.length,frameCut,'real receiver observes no new frames while transport remains open');
 const state=await view(tb.host,who.id);assert.equal(state.member,true);assert.equal(state.held,true);
});

test('independent unavailable cannot execute own-turn action',async t=>{
 const app=await setup(t),tb=await table(app);const tok=refreshed(app,tb.actor.ident);app.fake.next(tok,503);
 tb.actor.peer.send({type:'act',handId:tb.hand!.id,revision:tb.hand!.revision,action:'fold'},tok);
 await sleep(60);
 const state=await view(tb.all.find(p=>p!==tb.actor)!.peer,tb.actor.id);
 assert.equal(state.revision,tb.hand!.revision);assert.equal(state.folded,false);
 const result:any=await tb.actor.peer.next('error');assert.equal(result.code,'AUTH_UNAVAILABLE');
});

test('independent default three-minute protection and host ownership',async t=>{
 const app=await setup(t,{seatRetentionMs:300000}),tb=await table(app,1,false),start=Date.now();
 const tok=refreshed(app,tb.all[0].ident);app.fake.next(tok,401);tb.host.send({type:'ping',id:1},tok);await tb.host.closed();
 const state=await view(tb.all[1].peer,tb.hostId);
 assert.equal(state.member,true,'invalid auth must not remove host');assert.equal(state.hostId,tb.hostId);
 assert.equal(state.seat,0);assert.equal(state.stack,1000);assert.ok(state.heldUntil!>=start+179900&&state.heldUntil!<=Date.now()+180000);
});

const flush=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
function clientHarness(t:any){
 t.mock.timers.enable({apis:['setTimeout','setInterval','Date']});
 const sockets:any[]=[],states:any[]=[],logs:any[]=[];
 class Socket {static OPEN=1;readyState=1;sent:any[]=[];onopen:any;onmessage:any;onclose:any;onerror:any;constructor(){sockets.push(this);}send(x:string){this.sent.push(JSON.parse(x));}close(){this.readyState=3;}}
 const realSocket=globalThis.WebSocket;globalThis.WebSocket=Socket as any;t.after(()=>{globalThis.WebSocket=realSocket;});
 const c=new RoomClient('ws://127.0.0.1/lobby',s=>states.push(s),{},undefined,e=>logs.push(e));
 c.accessToken=async()=>'fake';let resolve:any,reject:any,calls=0;
 c.refreshAccessToken=()=>{calls++;return new Promise<void>((a,b)=>{resolve=a;reject=b;});};
 const last=()=>sockets.at(-1), msg=(m:any,s=last())=>s.onmessage({data:JSON.stringify(m)});
 const join=()=>msg({type:'joined',room:{code:'ABCDEFGH',players:[]},playerId:'p',token:'t'});
 c.enter({type:'create',nickname:'tester',game:'holdem'});last().onopen();join();
 t.after(()=>c.dispose());
 return {c,sockets,last,msg,join,states,logs,refresh:()=>calls,resolve:()=>resolve(),reject:()=>reject(Error('fake.user@example.invalid FAKE_SECRET')),status:()=>states.at(-1).status};
}
test('independent one refresh per episode; no completion before joined; no action replay',async t=>{
 const r=clientHarness(t),old=r.last(),lateClose=old.onclose;
 lateClose({code:4004,reason:'Authentication required'});lateClose({code:4004,reason:''});
 assert.equal(r.refresh(),1);r.c.act('fold');r.c.requestRebuy(100);r.c.resolveSeatRequest('x',true);
 r.resolve();await flush();assert.notEqual(r.status(),'connected');r.last().onopen();await flush();
 assert.deepEqual(r.last().sent.map((x:any)=>x.type),['currentRoom']);
 r.last().onclose({code:4004,reason:''});assert.equal(r.refresh(),1);assert.equal(r.status(),'error');
});
for(const terminal of ['cancel','dispose'] as const)test(`independent ${terminal} discards late refresh`,async t=>{
 const r=clientHarness(t);r.last().onclose({code:4004,reason:''});r.c[terminal]();r.resolve();await flush();t.mock.timers.tick(60000);await flush();assert.equal(r.sockets.length,1,'late refresh must not reconnect');
});
test('independent newer verified connection survives old refresh',async t=>{
 const r=clientHarness(t);r.last().onclose({code:4004,reason:''});r.c.cancel();r.c.refresh();r.last().onopen();r.join();r.resolve();await flush();assert.equal(r.sockets.length,2);assert.equal(r.status(),'connected');
 r.last().onclose({code:4004,reason:''});assert.equal(r.refresh(),2,'later independent episode can refresh');
});
test('independent refresh failure and noRoom terminate safely',async t=>{
 const r=clientHarness(t);r.last().onclose({code:4004,reason:''});r.reject();await flush();assert.equal(r.status(),'error');assert.ok(!JSON.stringify(r.logs).includes('FAKE_SECRET'));
 r.c.refresh();r.last().onopen();r.msg({type:'noRoom'});assert.equal(r.status(),'idle');
});
test('independent leave while refresh pending must not strand reconnecting forever',async t=>{
 const r=clientHarness(t);r.last().onclose({code:4004,reason:''});r.c.leave();r.resolve();await flush();t.mock.timers.tick(60000);await flush();
 assert.notEqual(r.status(),'reconnecting','leave must finish or retain a live recovery; cannot strand UI without socket/timer');
});
test('independent explicit refresh while refreshing must retain a live recovery',async t=>{
 const r=clientHarness(t);r.last().onclose({code:4004,reason:''});r.c.refresh();r.resolve();await flush();t.mock.timers.tick(60000);await flush();
 assert.ok(r.sockets.length>1||r.status()==='error','retry must not invalidate the only pending recovery without starting another');
});

test('independent malformed schema and unexpected successful HTTP status',async t=>{
 const verify=accountSessionVerifier('https://test.supabase.co','sb_publishable_test');
 const account='00000000-0000-4000-8000-000000000001',session='10000000-0000-4000-8000-000000000001';
 const token='x.'+Buffer.from(JSON.stringify({session_id:session})).toString('base64url')+'.x';
 let body:any=[];t.mock.method(globalThis,'fetch',async()=>new Response(JSON.stringify(body)));
 for(const value of [[],[account],{}, {id:account},'',42,true]){body=value;await assert.rejects(verify(token),AuthUnavailableError);}
 body='------------------------------------';await assert.rejects(verify(token),AuthUnavailableError,'non UUID must not authenticate');
});
