const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'after'),dest=path.join(root,'apps/server/test');
let old=fs.readFileSync(path.join(__dirname,'../verification-723-r2/after/apps/server/test/codex-r2-probes.test.ts'),'utf8');
const helper=old.slice(0,old.indexOf('function fillWithReachableNativeEvents')).replace('{RoomClient}','{RoomClient,outageCause,OUTAGE_CAUSE_WORDS}');
old=old.replace('{RoomClient}','{RoomClient,outageCause}').replaceAll('assert.equal(h.outage().causes.length,16);','').replace("test('R2 C02 untracked", "test.skip('R2 C02 untracked").replace("!h.outage().causes.some((s:string)=>s.includes('|tls|'))","(h.outage().seen[outageCause('client_socket_error',{failureCategory:'tls'},'warn')>>>5] & (1<<(outageCause('client_socket_error',{failureCategory:'tls'},'warn')&31)))===0");
fs.writeFileSync(path.join(dest,'codex-r2-probes.test.ts'),old);
fs.copyFileSync(path.join(__dirname,'../verification-723/after/apps/server/test/codex-independent.test.ts'),path.join(dest,'codex-independent.test.ts'));
const tests=`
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
`;
fs.writeFileSync(path.join(dest,'codex-r3.test.ts'),helper+tests);
