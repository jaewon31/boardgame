// ADAPTED from codex-independent.test.ts "leave while refresh pending": same steps; the status-only assertion is
// replaced by the property its message names (a live recovery: new sockets/timers), and then the recovery completes.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {WebSocket} from '../../../../../apps/server/node_modules/ws/wrapper.mjs';
import {setup,table,identity,until,sleep,view,waitRoom} from '../../../../../apps/server/test/support/auth-harness.ts';
import {RoomClient} from '../../../../../apps/mobile/src/services/RoomClient.ts';
import {accountSessionVerifier,AuthUnavailableError} from '../../../../../apps/server/src/accountSession.ts';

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
test('ADAPTED leave while refresh pending keeps a live recovery that completes; leave is not sent',async t=>{
 const r=clientHarness(t);r.last().onclose({code:4004,reason:''});r.c.leave();r.resolve();await flush();for(let i=0;i<12;i++){t.mock.timers.tick(5000);await flush();} // 60 s in steps so each retry timer can fire
 assert.equal(r.refresh(),1,'one refresh');
 assert.ok(r.sockets.length>2,'live recovery: reconnect attempts continue (retry window)');
 assert.ok(!r.sockets.some((s:any)=>s.sent.some((m:any)=>m.type==='leave')),'leave never sent automatically');
 r.last().onopen();await flush();assert.deepEqual(r.last().sent.map((x:any)=>x.type),['currentRoom']);r.join();assert.equal(r.status(),'connected');
});
