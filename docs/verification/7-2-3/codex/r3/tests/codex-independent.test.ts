import {test} from 'node:test';
import assert from 'node:assert/strict';
import {RoomClient} from '../../mobile/src/services/RoomClient.ts';
import {CardPresentation} from '../../mobile/src/services/cardPresentation.ts';
import {debugLogFromEnvironment, audioTraceLogger} from '../../mobile/src/services/diagnosticsLog.ts';
import {serverConfig} from '../src/config.ts';

function harness(t:any,debug=false, timing:any={}) {
  t.mock.timers.enable({apis:['setTimeout','setInterval','Date']});
  const sockets:any[]=[], entries:any[]=[];
  const old=globalThis.WebSocket;
  globalThis.WebSocket=class {static OPEN=1;readyState=1;sent:any[]=[];constructor(){sockets.push(this)}send(s:string){this.sent.push(JSON.parse(s))}close(){this.readyState=3}} as any;
  const c=new RoomClient('ws://127.0.0.1/lobby',()=>{},timing,undefined,e=>entries.push(e),debug);
  t.after(()=>{c.dispose();globalThis.WebSocket=old});
  const last=()=>sockets.at(-1);
  const msg=(m:any)=>last().onmessage({data:JSON.stringify(m)});
  const join=()=>msg({type:'joined',room:{code:'FAKE_ROOM'},playerId:'FAKE_ACCOUNT',token:'FAKE_TOKEN'});
  const lose=()=>{last().onclose({code:1006,reason:'',wasClean:false});t.mock.timers.tick(1000)};
  c.enter({type:'create',nickname:'FAKE_NICK',game:'holdem'});last().onopen();join();
  return {c,sockets,entries,last,msg,join,lose};
}

test('independent environment: exact opt-in and restricted storage',t=>{
  const env=process.env.EXPO_PUBLIC_DEBUG_LOG, storage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  t.after(()=>{if(env===undefined)delete process.env.EXPO_PUBLIC_DEBUG_LOG;else process.env.EXPO_PUBLIC_DEBUG_LOG=env;if(storage)Object.defineProperty(globalThis,'localStorage',storage);else delete (globalThis as any).localStorage});
  for(const value of ['', '0','true','yes',' 1','1 ']){process.env.EXPO_PUBLIC_DEBUG_LOG=value;Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw Error('denied')}});assert.equal(debugLogFromEnvironment(),false);assert.equal(serverConfig({DEBUG_LOG:value}).debugLog,false)}
  process.env.EXPO_PUBLIC_DEBUG_LOG='1';assert.equal(debugLogFromEnvironment(),true);
  delete process.env.EXPO_PUBLIC_DEBUG_LOG;
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>k==='friends-table.diagnostics.debug'?'1':null}});assert.equal(debugLogFromEnvironment(),true);
});

test('independent lifecycle: cancel must finish outage exactly once',t=>{
  const h=harness(t);for(let i=0;i<5;i++)h.lose();h.c.cancel();h.c.cancel();
  assert.equal(h.entries.filter(e=>e.event==='client_retry_summary').length,1,'cancel must emit summary before dispose');
});
for(const ending of ['AUTH_REQUIRED','SESSION_EXPIRED','noRoom','4003','4001'])test('independent lifecycle: terminal '+ending+' must finish outage',t=>{
  const h=harness(t);for(let i=0;i<5;i++)h.lose();
  if(ending.startsWith('400'))h.last().onclose({code:Number(ending),reason:'',wasClean:false});
  else h.msg(ending==='noRoom'?{type:'noRoom'}:{type:'error',code:ending,message:'fake denial',recoverable:false});
  assert.equal(h.entries.filter(e=>e.event==='client_retry_summary').length,1,'terminal failure must finish outage');
});
test('independent lifecycle: cancelled outage must not suppress next outage first failure',t=>{
  const h=harness(t);for(let i=0;i<5;i++)h.lose();h.c.cancel();h.c.refresh();
  const n=h.entries.filter(e=>e.event==='client_connection_lost').length;h.lose();
  assert.equal(h.entries.filter(e=>e.event==='client_connection_lost').length,n+1,'first loss after explicit restart must be visible');
});
test('independent outage: changed error category must be observable immediately',t=>{
  const h=harness(t);for(let i=0;i<5;i++)h.lose();
  h.last().onerror({message:'certificate expired'});
  assert.ok(h.entries.some(e=>e.event==='client_socket_error'&&e.failureCategory==='tls'),'new TLS failure must not disappear until retry 10');
});
test('independent outage: timeout reason changing during suppression must be observable',t=>{
  const h=harness(t);for(let i=0;i<5;i++)h.lose();t.mock.timers.tick(8000);
  assert.ok(h.entries.some(e=>e.event==='client_timeout'&&e.reason==='join_timeout'),'new join timeout lost');
});
test('independent outage: exact suppressed event count, recovery reset, dispose idempotence',t=>{
  const h=harness(t);for(let i=0;i<25;i++)h.lose();
  assert.equal(h.sockets.length,26);h.join();
  const summary=h.entries.find(e=>e.event==='client_retry_summary');assert.equal(summary.attempts,25);assert.equal(summary.suppressed,99);
  h.lose();h.c.dispose();h.c.dispose();const all=h.entries.filter(e=>e.event==='client_retry_summary');assert.equal(all.length,2);assert.equal(all[1].attempts,1);
});
test('independent outage: retry-window exhaustion ends once',t=>{
  const h=harness(t,false,{retryWindowMs:2500});for(let i=0;i<4;i++)h.lose();
  const all=h.entries.filter(e=>e.event==='client_retry_summary');assert.equal(all.length,1);assert.equal(all[0].outcome,'gave_up');assert.equal(all[0].level,'warn');
});
test('independent cost: disabled client debug arguments are not evaluated',t=>{
  const h=harness(t);let reads=0;let old=h.last().readyState;
  Object.defineProperty(h.last(),'readyState',{configurable:true,get(){reads++;return old},set(v){old=v}});
  // Trap the diagnostic entry construction itself; ordinary network readyState reads still occur.
  const orig=(h.c as any).diagnostic.bind(h.c);(h.c as any).diagnostic=(e:string,...rest:any[])=>{assert.ok(!['client_ping_queued','client_ping_sent','client_request_sent','client_token_wait_started','client_pong'].includes(e));return orig(e,...rest)};
  t.mock.method(performance,'now',()=>5000);t.mock.timers.tick(5000);const ping=h.last().sent.find((m:any)=>m.type==='ping');h.msg({type:'pong',id:ping.id});assert.ok(reads>0);
  let calls=0;const stringify=JSON.stringify;t.mock.method(JSON,'stringify',(...args:any[])=>{calls++;return (stringify as any)(...args)});audioTraceLogger(false)('finished','check');assert.equal(calls,0);
});
test('independent card: repeated restore, revisions, hand transition and observer exceptions',()=>{
  const records:any[]=[];const v=new CardPresentation(()=>{},()=>0,(e,d)=>{records.push({e,...d});throw Error('observer')});
  const hand:any={id:'h1',number:1,revision:1,board:['14s','13s','12s']};
  for(let i=0;i<121;i++)v.restore(hand);assert.equal(records.length,1);assert.equal(v.state.boardCount,3);
  v.restore({...hand,revision:2});v.restore({...hand,revision:2,board:[...hand.board,'11s']});v.restore({...hand,id:'h2',number:2});assert.equal(records.length,4);
  v.restore(null);v.restore(hand);assert.equal(records.length,6);
});
test('independent card: changed cards at same revision are a distinct restore report',()=>{
  const records:any[]=[];const v=new CardPresentation(()=>{},()=>0,(e,d)=>records.push({e,...d}));
  const hand:any={id:'h',number:1,revision:1,board:['14s','13s','12s']};v.restore(hand);v.restore({...hand,board:['2s','3s','4s']});assert.equal(records.length,2);
});
