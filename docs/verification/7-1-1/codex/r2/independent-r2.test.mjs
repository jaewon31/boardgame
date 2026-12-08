import test from 'node:test';
import assert from 'node:assert/strict';
import {HoldemHand} from './apps/server/src/holdem/hand.ts';
import {newDeck} from './apps/server/src/holdem/cards.ts';
import {FriendStatsStore} from './apps/server/src/FriendStatsStore.ts';
import {grantHostRebuy,requestRebuy,resolveRebuyRequest,applyPendingRebuys} from './apps/server/src/rebuy.ts';
import {setup,table,memoryStore,reconnect,sleep} from './apps/server/test/support/seat-harness.ts';
const plain=x=>JSON.parse(JSON.stringify(x));
const exact=x=>'netChipsText' in x?BigInt(x.netChipsText):BigInt(x.netChips);
const total=r=>r.players.reduce((s,p)=>s+p.stack+(p.pendingRebuy??0),0)+(r.hand&&r.hand.street!=='complete'?r.hand.players.reduce((s,p)=>s+p.totalBet,0):0);
const front=['2h','3h','2d','3d','4c','14s','13s','12s','5c','11s','6c','10s'];
const deck=[...front,...newDeck().filter(c=>!front.includes(c))];
const make=()=>new HoldemHand([{id:'a',nickname:'A',stack:1000},{id:'b',nickname:'B',stack:1000}],{deck});
for(const phase of ['pot','evaluate','payout','before-commit','after-commit'])test('NORMAL atomic rollback/retry '+phase,()=>{
 const h=make();h.act(h.actorId,'allIn');h.act(h.actorId,'call');
 const proto=HoldemHand.prototype,original=proto.finish;let fired=false;
 proto.finish=function(showdown){
  if(fired)return original.call(this,showdown);fired=true;
  let undo=()=>{};
  if(phase==='pot'||phase==='evaluate'){
   const p=this.players[0],key=phase==='pot'?'totalBet':'hole',value=p[key];
   Object.defineProperty(p,key,{configurable:true,enumerable:true,get(){throw Error('injected '+phase);}});
   undo=()=>Object.defineProperty(p,key,{configurable:true,enumerable:true,writable:true,value});
  }else if(phase==='payout'){
   const f=proto.distance;proto.distance=()=>{throw Error('injected payout');};undo=()=>proto.distance=f;
  }else if(phase==='before-commit'){
   const f=proto.exposeAllInHands;proto.exposeAllInHands=()=>{throw Error('injected before-commit');};undo=()=>proto.exposeAllInHands=f;
  }
  try{const r=original.call(this,showdown);if(phase==='after-commit')throw Error('injected after-commit');return r;}finally{undo();}
 };
 try{for(let i=0;i<20&&!fired;i++){const before=h.checkpoint(),all=structuredClone({...h});try{h.timeout();}catch(e){assert.match(e.message,/injected/);assert.deepEqual(h.checkpoint(),before);assert.deepEqual({...h},all);assert.equal(h.complete,false);assert.equal(h.players.reduce((s,p)=>s+p.stack+p.totalBet,0),2000);}}assert.ok(fired);}finally{proto.finish=original;}
 for(let i=0;i<20&&!h.complete;i++)h.timeout();assert.ok(h.complete);assert.deepEqual(h.players.map(p=>p.stack),[1000,1000]);
 assert.equal(h.viewFor('').payouts.reduce((s,p)=>s+p.amount,0),2000);
 const before=h.checkpoint();h.timeout();assert.deepEqual(h.checkpoint(),before);
 assert.deepEqual(HoldemHand.restore(plain(before)).checkpoint(),HoldemHand.restore(plain(h.checkpoint())).checkpoint());
});
test('DEFECT reproduction: snapshot failure leaves atomic guard permanently bypassed',()=>{
 const h=make();h.uncloneable=()=>{};assert.throws(()=>h.act(h.actorId,'call'),/could not be cloned/);delete h.uncloneable;
 const p=HoldemHand.prototype,old=p.pay;p.pay=function(...a){old.apply(this,a);throw Error('later pay failure');};
 const before=h.checkpoint();try{assert.throws(()=>h.act(h.actorId,'call'),/later pay failure/);}finally{p.pay=old;}
 assert.notDeepEqual(h.checkpoint(),before);console.log('DEFECT clone guard',before.players.map(p=>p.stack),h.players.map(p=>p.stack));
});
test('LIMITATION external player references retain failed operation mutations',()=>{
 const h=make(),ref=h.players[0],before=structuredClone(ref),cp=h.checkpoint(),p=HoldemHand.prototype,old=p.pay;
 p.pay=function(...a){old.apply(this,a);throw Error('pay failure');};try{assert.throws(()=>h.act(h.actorId,'call'));}finally{p.pay=old;}
 assert.deepEqual(h.checkpoint(),cp);assert.notEqual(h.players[0],ref);assert.notDeepEqual(ref,before);
 console.log('external reference',before.stack,ref.stack,h.players[0].stack);
});
test('LIMITATION rollback assignment can fail on a changed property descriptor',()=>{
 const h=make(),before=h.checkpoint(),p=HoldemHand.prototype,old=p.pay;
 p.pay=function(...a){old.apply(this,a);Object.defineProperty(this,'players',{writable:false});throw Error('first failure');};
 try{assert.throws(()=>h.act(h.actorId,'call'),/read only/);}finally{p.pay=old;}
 assert.notDeepEqual(h.checkpoint(),before);
});
for(const route of ['host','member'])test('NORMAL pending paid-in cap '+route,()=>{
 const cap=10**15,host={id:'h',nickname:'H',stack:1000,paidIn:cap-100},guest={id:'g',nickname:'G',stack:1000,paidIn:cap-100};
 let r={hostId:'h',players:[host,guest],rebuyRequests:[],rebuyLog:[],rebuySeen:[]};
 const m=route==='host'?host:guest;
 if(route==='host')assert.equal(grantHostRebuy(r,m,100,1000,()=>true).ok,true);
 else{assert.equal(requestRebuy(r,m,100,1000).ok,true);assert.equal(resolveRebuyRequest(r,host,r.rebuyRequests[0].id,true,()=>true).ok,true);}
 const before=structuredClone(r);const second=route==='host'?grantHostRebuy(r,m,100,1000,()=>true):requestRebuy(r,m,100,1000);
 assert.equal(second.ok,false);assert.deepEqual(r,before);
 r=plain(r);const rm=r.players.find(p=>p.id===m.id);assert.equal((route==='host'?grantHostRebuy(r,rm,100,1000,()=>true):requestRebuy(r,rm,100,1000)).ok,false);
 applyPendingRebuys(r,()=>false);assert.equal(rm.paidIn,cap);assert.equal(rm.stack,1100);const settled=structuredClone(r);applyPendingRebuys(r,()=>false);assert.deepEqual(r,settled);
});
test('NORMAL 91000 hands exact independent BigInt expected',()=>{
 const db=new FriendStatsStore(':memory:');try{let expected=0n;for(let i=0;i<91000;i++){const n=99999999999;expected+=BigInt(n);db.record('h'+i,[{accountId:'a',netChips:n,won:true},{accountId:'b',netChips:-n,won:false}]);}
 const r=plain(db.compare('a','b'));assert.equal(r.hands,91000);assert.equal(exact(r.mine),expected);assert.equal(exact(r.friend),-expected);console.log('91000 exact',expected.toString());}finally{db.close();}
});
test('NORMAL sparse rowids, mixed accounts, chunk boundaries and sums beyond int64',()=>{
 const db=new FriendStatsStore(':memory:'),MAX=Number.MAX_SAFE_INTEGER;let expected=0n,count=0;
 try{for(let i=0;i<4500;i++){let n=i<3400?MAX:i<4400?-MAX:1;db.record('h'+i,[{accountId:'a',netChips:n,won:n>0},{accountId:i%7===0?'c':'b',netChips:-n,won:n<0}]);if(i%7!==0){expected+=BigInt(n);count++;}}
 const rows=db.db.prepare("SELECT rowid,net_chips FROM account_results WHERE account_id='a' AND rowid%11=1");rows.setReadBigInts(true);
 for(const r of rows.all()){const other=db.db.prepare('SELECT 1 FROM account_results b JOIN account_results a ON a.hand_id=b.hand_id WHERE a.rowid=? AND b.account_id=?').get(r.rowid,'b');if(other){expected-=r.net_chips;count--;}}
 db.db.exec("DELETE FROM account_results WHERE account_id='a' AND rowid%11=1");
 const r=db.compare('a','b');assert.equal(r.hands,count);assert.equal(exact(r.mine),expected);assert.equal(exact(r.friend),-expected);
 assert.ok(1000n*BigInt(MAX)<2n**63n-1n);assert.ok(expected>2n**63n-1n);console.log('sparse exact',count,expected.toString());
 }finally{db.close();}
});
test('NORMAL safe integer boundary both signs and cancellation',()=>{
 for(const values of [[Number.MAX_SAFE_INTEGER],[Number.MAX_SAFE_INTEGER,1],[Number.MAX_SAFE_INTEGER,2],[-Number.MAX_SAFE_INTEGER,-1],[-Number.MAX_SAFE_INTEGER,-2],[Number.MAX_SAFE_INTEGER,1,-Number.MAX_SAFE_INTEGER,-1]]){
  const db=new FriendStatsStore(':memory:');try{let n=0n;for(const [i,v]of values.entries()){n+=BigInt(v);db.record('h'+i,[{accountId:'a',netChips:v,won:v>0},{accountId:'b',netChips:-v,won:v<0}]);}const r=plain(db.compare('a','b'));assert.equal(exact(r.mine),n);assert.equal(exact(r.friend),-n);assert.equal('netChips'in r.mine,n>=-9007199254740991n&&n<=9007199254740991n);}finally{db.close();}
 }
});
test('DEFECT stats committed before checkpoint: different legal replay leaves persistent result inconsistent',async t=>{
 const store=memoryStore(),db=new FriendStatsStore(':memory:');t.after(()=>db.close());let armed=false;
 const app=await setup(t,{store,recordHand:(id,rs)=>db.record(id,rs),roomError:()=>{},faultHook:p=>{if(armed&&p==='stats_recorded'){armed=false;throw Error('after durable stats');}}});
 const s=await table(app);s.host.send({type:'startHand',previousHandId:null});const r=await s.host.room(r=>!!r.holdem),h=r.holdem;
 const peers={[s.hostId]:s.host,[s.guests[0].id]:s.guests[0].peer};armed=true;peers[h.actorId].send({type:'act',handId:h.id,revision:h.revision,action:'fold'});
 await s.host.next('error');const first=db.compare('a','b');assert.equal(first.hands,1);assert.notEqual(store.saved.rooms[0].hand.street,'complete');await app.close();
 const store2=memoryStore(plain(store.saved));const app2=await setup(t,{store:store2,recordHand:(id,rs)=>db.record(id,rs)});const a=await reconnect(app2,'a:s1'),b=await reconnect(app2,'b:s1');const byId={[s.hostId]:a.peer,[s.guests[0].id]:b.peer};
 const h2=a.joined.room.holdem;byId[h2.actorId].send({type:'act',handId:h2.id,revision:h2.revision,action:'call'});
 const turn=await a.peer.room(r=>r.holdem?.id===h2.id&&r.holdem.actorId!==h2.actorId);byId[turn.holdem.actorId].send({type:'act',handId:h2.id,revision:turn.holdem.revision,action:'fold'});
 const done=await a.peer.room(r=>r.holdem?.street==='complete');const daily=done.todayResults.players.find(p=>p.playerId===s.hostId);const after=db.compare('a','b');
 assert.equal(after.hands,1);assert.equal(total(store2.saved.rooms[0]),2000);assert.notEqual(exact(after.mine),exact(daily));
 console.log('DEFECT inconsistent result',JSON.stringify({recorded:first.mine,after:after.mine,daily,stacks:done.players.map(p=>({id:p.id,stack:p.stack}))}));
});
