import {test} from 'node:test';
import assert from 'node:assert/strict';
import {RoomClient,outageCause} from '../../mobile/src/services/RoomClient.ts';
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
function fillWithReachableNativeEvents(t:any,debug=false){
 const h=setup(t,debug);for(let i=0;i<5;i++)h.lose();
 // Categories accepted from native WebSocket error messages; no private diagnostic call or arbitrary code.
 for(const message of ['network timeout','getaddrinfo failed','ECONNREFUSED','ECONNRESET','socket closed','network unavailable']){h.last().onerror({message});h.lose(1006,'',false);}
 // All pairs occur in current lobby.ts closeSocket calls.
 h.last().onopen();h.lose(1013,'Server busy',false);h.last().onopen();h.lose(1013,'Too many connections',false);
 h.open();h.msg({type:'error',code:'AUTH_UNAVAILABLE',message:'fake unavailable',recoverable:false});
 // Its old socket close can arrive later; the new transport fails TLS before that callback is delivered.
 t.mock.timers.tick(1000);
 return h;
}
test('R2 C02 reachable native categories fill 16 slots; first subsequent TLS WARN must survive',t=>{
 const h=fillWithReachableNativeEvents(t);assert.equal(h.outage().attempts,14);
 t.diagnostic(JSON.stringify({attempts:h.outage().attempts,causes:h.outage().causes}));
 h.last().onerror({message:'TLS certificate expired JWT_FAKE_R2 fake@example.invalid'});
 const count=h.entries.filter(e=>e.event==='client_socket_error'&&e.failureCategory==='tls').length;
 h.c.cancel();t.diagnostic(JSON.stringify({tlsLogged:count,summary:h.summary()[0]}));
 assert.equal(count,1,'the seventeenth distinct cause is a WARN and must be logged immediately');
});
test('R2 C02 synthetic server close combinations fill table and hide join-timeout warning',t=>{
 const h=setup(t);for(let i=0;i<5;i++)h.lose();
 for(const [code,reason] of [[1013,'Server busy'],[1013,'Too many connections'],[1011,'Request failed'],[1008,'Too many pending requests'],[1008,'Rate limit'],[1008,'Join timeout']] as const)h.lose(code,reason);
 // Structural coverage only: pending-request/rate-limit failures need additional traffic; this fixture does not prove that traffic during one outage.
 // A retryable auth response precedes its close; the old socket close is received later, as on a real transport.
 const old=h.last();h.msg({type:'error',code:'AUTH_UNAVAILABLE',message:'fake unavailable',recoverable:false});
 old.onclose({code:1013,reason:'Authentication unavailable',wasClean:true});t.mock.timers.tick(1000);h.open();
 h.last().onerror({}); // browser ErrorEvent may carry no textual category => unknown
 t.diagnostic(JSON.stringify({attempts:h.outage().attempts,causes:h.outage().causes}));
 t.mock.timers.tick(8000);
 const found=h.entries.filter(e=>e.event==='client_timeout'&&e.reason==='join_timeout');h.c.cancel();t.diagnostic(JSON.stringify({timeoutLogged:found.length,summary:h.summary()[0]}));
 assert.equal(found.length,1,'first join timeout after a full table cannot be silently omitted');
});
test.skip('R2 C02 untracked counts event occurrences, including repeats and routine outputs',t=>{
 const h=fillWithReachableNativeEvents(t);const before=h.outage().untracked;
 h.last().onerror({message:'TLS certificate expired'});h.last().onerror({message:'TLS certificate expired'});
 assert.equal(h.outage().untracked-before,2,'same unremembered cause counts twice, not one distinct cause');
 for(let i=0;i<6;i++)h.lose();assert.equal(h.outage().attempts,20);
 const n=h.entries.length,u=h.outage().untracked;h.last().onerror({message:'TLS certificate expired'});
 assert.equal(h.entries.length,n+1);assert.equal(h.outage().untracked,u+1,'untracked also includes an event actually printed at attempt 20');
 h.c.cancel();assert.equal(h.summary()[0].causes,16);assert.ok(h.summary()[0].suppressed>0);
});
test('R2 C02 DEBUG emits every new and repeated cause even beyond the default cap',t=>{
 const h=fillWithReachableNativeEvents(t,true);for(let i=0;i<3;i++)h.last().onerror({message:'TLS certificate expired'});
 assert.equal(h.entries.filter(e=>e.failureCategory==='tls').length,3);h.c.cancel();assert.equal(h.summary()[0].suppressed,0);
});
test('R2 stale old-socket error must not suppress first live-socket error in a new outage',t=>{
 const h=setup(t);h.lose();const old=h.last();h.c.cancel();h.c.refresh();h.open();
 for(let i=0;i<5;i++)h.lose();
 old.onerror({});
 h.last().onerror({});
 const live=h.entries.filter(e=>e.event==='client_socket_error'&&e.failureCategory==='unknown'&&e.stale===false);
 t.diagnostic(JSON.stringify(h.entries.filter(e=>e.event==='client_socket_error')));
 assert.equal(live.length,1,'stale diagnostic must not consume the live cause first-occurrence exemption');
});
test('R2 C01 actual left acknowledgment ends outstanding outage once and preserves idle boundary',t=>{
 const h=setup(t);for(let i=0;i<5;i++)h.lose();
 h.msg({type:'left'});assert.equal(h.summary().length,1);assert.equal(h.summary()[0].outcome,'left');assert.equal(h.summary()[0].level,'info');assert.equal(h.summary()[0].durationMs,5000);
 t.mock.timers.tick(60000);h.c.cancel();h.c.dispose();assert.equal(h.summary().length,1);assert.equal(h.outage(),null);
});
test('R2 C01 summary logger exception clears attempts and cause table before next outage',t=>{
 const seen:any[]=[];const h=setup(t,false,(e:any)=>{seen.push(e);if(e.event==='client_retry_summary')throw Error('sink')});
 for(let i=0;i<5;i++)h.lose();h.last().onerror({message:'TLS certificate expired'});h.c.cancel();assert.equal(h.outage(),null);
 t.mock.timers.tick(30000);h.c.refresh();h.open();h.lose();assert.equal(h.outage().attempts,1);assert.ok((h.outage().seen[outageCause('client_socket_error',{failureCategory:'tls'},'warn')>>>5] & (1<<(outageCause('client_socket_error',{failureCategory:'tls'},'warn')&31)))===0);h.c.cancel();
 assert.deepEqual(seen.filter(e=>e.event==='client_retry_summary').map(e=>[e.attempts,e.durationMs,e.outcome]),[[5,5000,'cancelled'],[1,1000,'cancelled']]);
});
for(const debug of [false,true])test('R2 C04 new diagnostics protect fake markers debug='+debug,t=>{
 const h=setup(t,debug),marker='JWT_R2_SECRET fake@example.invalid REFRESH_R2_SECRET';
 for(let i=0;i<8;i++){h.last().onerror({message:'certificate '+marker});h.lose(1011,marker)}
 h.msg({type:'error',code:'AUTH_REQUIRED',message:marker,recoverable:false});
 assert.equal(h.summary().length,1);assert.equal(h.summary()[0].outcome,'auth_required');
 assert.ok(!JSON.stringify(h.entries).includes('SECRET'));assert.ok(!JSON.stringify(h.entries).includes('fake@example.invalid'));
});
test('R2 C01 public leave preserves connected request and offline refresh policy',t=>{
 const h=setup(t);h.c.leave();assert.equal(h.last().sent.at(-1).type,'leave');h.msg({type:'left'});assert.equal(h.summary().length,0,'no outage => no summary');
 h.c.enter({type:'create',nickname:'Fake',game:'holdem'});h.open();h.join();for(let i=0;i<5;i++)h.lose();
 const sent=h.sockets.reduce((n,s)=>n+s.sent.filter((m:any)=>m.type==='leave').length,0);
 h.c.leave();assert.equal(h.sockets.reduce((n,s)=>n+s.sent.filter((m:any)=>m.type==='leave').length,0),sent,'offline leave still asks for refresh without sending leave');
 assert.equal(h.summary().length,0);h.c.cancel();assert.equal(h.summary().length,1);
});
