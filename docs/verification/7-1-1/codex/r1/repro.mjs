import assert from 'node:assert/strict';
import { grantHostRebuy,applyPendingRebuys,requestRebuy,resolveRebuyRequest } from './apps/server/src/rebuy.ts';
import { FriendStatsStore } from './apps/server/src/FriendStatsStore.ts';
const cap=1e15;
const host={id:'h',nickname:'H',stack:1000,paidIn:cap-100};
const r={hostId:'h',players:[host],rebuyRequests:[],rebuyLog:[],rebuySeen:[]};
const first=grantHostRebuy(r,host,100,1000,()=>true),second=grantHostRebuy(r,host,100,1000,()=>true);
applyPendingRebuys(r,()=>false);
console.log('pending-paidIn',JSON.stringify({first,second,paidIn:host.paidIn,cap,exceeded:host.paidIn>cap}));
assert.equal(host.paidIn,cap+100);
const db=new FriendStatsStore(':memory:');
// Each hand's win is below the table cap. Repeated chip sessions are permitted.
for(let i=0;i<91000;i++)db.record('h'+i,[{accountId:'a',netChips:99999999999,won:true},{accountId:'b',netChips:-99999999999,won:false}]);
try{console.log('aggregate',db.compare('a','b'));}catch(e){console.log('aggregate-error',e.code,e.message);}finally{db.close();}
console.log('multi-session-number',Number.isSafeInteger(Array(10).fill(cap-1).reduce((a,b)=>a+b,0)),Array(10).fill(cap-1).reduce((a,b)=>a+b,0),'exact',String(10n*(1000000000000000n-1n)));
