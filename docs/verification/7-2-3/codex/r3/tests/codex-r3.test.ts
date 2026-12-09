import {test} from 'node:test';
import assert from 'node:assert/strict';
import {RoomClient,outageCause,OUTAGE_CAUSE_WORDS} from '../../mobile/src/services/RoomClient.ts';
function setup(t:any,debug=false,logger?:any){
 t.mock.timers.enable({apis:['setTimeout','setInterval','Date']});
 const old=globalThis.WebSocket, sockets:any[]=[],entries:any[]=[];
 globalThis.WebSocket=class {static OPEN=1;readyState=1;sent:any[]=[];constructor(){sockets.push(this)}send(s:string){this.sent.push(JSON.parse(s))}close(){this.readyState=3}} as any;
 const c=new RoomClient('ws://127.0.0.1/lobby',()=>{}, {},undefined,logger??((e:any)=>entries.push(e)),debug);
 t.after(()=>{c.dispose();globalThis.WebSocket=old});
 const last=()=>sockets.at(-1),msg=(m:any,s=last())=>s.onmessage({data:JSON.stringify(m)});
 const open=()=>{last().onopen();msg({type:'connection',serverId:'11111111-1111-4111-8111-111111111111',connectionId:'22222222-2222-4222-8222-222222222222'})};
 const join=()=>msg({type:'joined',room:{code:'FAKEROOM'},token:'FAKE_TOKEN',playerId:'FAKE_PLAYER'});
 const lose=(code=1006,reason='',autoOpen=true)=>{last().onclose({code,reason,wasClean:code!==1006});t.mock.timers.tick(1000);if(autoOpen)open()};
 c.enter({type:'create',nickname:'Fake',game:'holdem'});open();join();
 const outage=()=> (c as any).outage, summary=()=>entries.filter(e=>e.event==='client_retry_summary');
 return {c,sockets,entries,last,msg,open,join,lose,outage,summary};
}

const failures=['timeout','dns','tls','refused','reset','closed','unknown','OTHER'];
const reasons=['remote_close','join_timeout','server_retryable_error','auth_or_send_failed','send_failed','socket_not_open','leave_timeout','settings_timeout','ping_send_timeout','pong_timeout','retry_requested','connection_lost','new_attempt','reset','OTHER'];
const closeReasons=['empty','redacted','Server busy','Too many connections','Join timeout','Too many pending requests','Request failed','Rate limit','Authentication unavailable','Account session expired','Left room','Account replaced','Session replaced','OTHER'];
const rows:any[]=[];
for(const e of ['client_connect','client_open','client_server_connection','client_cleanup','client_retry_scheduled'])rows.push([e,{}]);
for(const failureCategory of failures)rows.push(['client_socket_error',{failureCategory}]);
for(const e of ['client_timeout','client_connection_lost'])for(const reason of reasons)rows.push([e,{reason}]);
for(const code of [1000,1001,1005,1006,1008,1011,1013,4001,4003,4999]){for(const reason of closeReasons)rows.push(['client_close',{code,reason}]);for(const failureCategory of failures)rows.push(['client_close',{code,failureCategory}]);}
test('R3 exhaustive 1052 indices and actual bit writes including every word boundary',t=>{
 const h=setup(t);for(let i=0;i<5;i++)h.lose();const o=h.outage();o.seen.fill(0);o.causes=0;o.suppressed=0;
 assert.equal(rows.length,263);assert.equal(OUTAGE_CAUSE_WORDS,33);assert.equal(o.seen.byteLength,132);
 const ids:number[]=[];for(const [event,detail] of rows)for(const level of ['debug','info','warn','error']){
 const bit=outageCause(event,detail,level);ids.push(bit);const before=o.causes,n=h.entries.length;
 (h.c as any).diagnostic(event,detail,level);assert.equal(o.causes,before+1,'unique bit '+bit);assert.equal(h.entries.length,n+1,'first cause '+bit);
 assert.ok((o.seen[bit>>>5] & (1<<(bit&31)))!==0,'word boundary '+bit);
 (h.c as any).diagnostic(event,detail,level);assert.equal(o.causes,before+1);assert.equal(h.entries.length,n+1);
 }assert.deepEqual([...ids].sort((a,b)=>a-b),Array.from({length:1052},(_,i)=>i));assert.equal(o.seen[32],0x0fffffff);assert.equal(o.causes,1052);assert.equal(o.suppressed,1052);
});
test('R3 unknown inputs bounded and no raw text retained',t=>{
 const h=setup(t);h.lose();const ids=new Set();for(let i=0;i<1000;i++)ids.add(outageCause('client_close',{code:5000+i,reason:'JWT_SECRET_'+i},'warn'));assert.equal(ids.size,1);
 assert.equal(outageCause('client_close',{code:5000,reason:'x'},'warn'),outageCause('client_close',{code:5001,reason:'fake@example.invalid'},'warn'));
 assert.ok(!JSON.stringify(h.outage()).includes('SECRET'));
});
for(const debug of [false,true])test('R3 stale full state isolated debug='+debug,t=>{
 const h=setup(t,debug);h.lose();const old=h.last();h.c.cancel();h.c.refresh();h.open();for(let i=0;i<5;i++)h.lose();
 const snapshot=()=>JSON.stringify({outage:h.outage(),summaries:h.summary()});const before=snapshot();const ref=h.outage().seen;
 old.onerror({});assert.equal(snapshot(),before);old.onclose({code:1011,reason:'Request failed',wasClean:true});assert.equal(snapshot(),before);assert.equal(h.outage().seen,ref);
 h.last().onerror({});assert.equal(h.entries.filter(e=>e.event==='client_socket_error'&&e.stale===false&&e.failureCategory==='unknown').length,1);
 h.last().onclose({code:1011,reason:'Request failed',wasClean:true});assert.equal(h.entries.filter(e=>e.event==='client_close'&&e.stale===false&&e.code===1011).length,1);
 t.mock.timers.tick(1000);h.join();assert.equal(h.summary().length,2);assert.equal(h.summary()[1].outcome,'recovered');assert.equal(h.summary()[1].attempts,6);assert.equal(h.summary()[1].durationMs,6000);
 if(debug){assert.equal(h.summary()[1].causes,0);assert.equal(h.summary()[1].suppressed,0)}assert.ok(!('untracked' in h.summary()[1]));
});
test('R3 fresh bitset after terminal and duplicate end',t=>{
 const h=setup(t);for(let i=0;i<5;i++)h.lose();h.last().onerror({message:'certificate'});const previous=h.outage().seen;
 h.c.cancel();h.c.cancel();assert.equal(h.outage(),null);assert.equal(h.summary().length,1);t.mock.timers.tick(30000);h.c.refresh();h.open();h.lose();assert.equal(h.outage().attempts,1);assert.notEqual(h.outage().seen,previous);
 const b=outageCause('client_socket_error',{failureCategory:'tls'},'warn');assert.equal(h.outage().seen[b>>>5]&(1<<(b&31)),0);h.c.dispose();assert.equal(h.summary().length,2);assert.equal(h.summary()[1].outcome,'disposed');assert.equal(h.summary()[1].durationMs,1000);
});
