const assert=require('node:assert/strict');
const root=require('node:path').resolve(__dirname, '../../../../../apps/mobile/src/services') + '/';
const {AudioScheduler}=require(root+'audioScheduler.ts');
const {TableMotionTracker}=require(root+'tableMotion.ts');
async function main(){
  let now=0,potReady=false; const played=[],end={};
  const scheduler=new AudioScheduler({
    player:sound=>({isLoaded:sound!=='potCollect'||potReady, pause(){},async seekTo(){},play(){played.push([sound,now]);}}),
    gain:()=>1,onEnd:(sound,done)=>(end[sound]=done,()=>{}),error(){},trace(){},
  },()=>now);
  const flush=async()=>{for(let i=0;i<5;i++)await Promise.resolve();};
  scheduler.setEnabled(true);
  scheduler.enqueue([{id:'h:12:potCollect',sound:'potCollect',waitFor:'payout'},{id:'h:12:victory',sound:'victory'}]);
  scheduler.release('h',400);
  now=399;scheduler.tick();await flush();
  assert.deepEqual(played,[]);
  now=400;scheduler.tick();await flush();
  assert.deepEqual(played,[['victory',400]]);
  now=650;potReady=true;end.victory();scheduler.tick();await flush();
  assert.deepEqual(played,[['victory',400],['potCollect',650]]);
  console.log(JSON.stringify({case:'pot unavailable at payout but ready 250ms after',payoutAt:400,expectedOrder:['potCollect','victory'],played}));
  now=700; scheduler.cancel();

  const tracker=new TableMotionTracker();
  const buyState=paidIn=>({code:'REBUY',holdem:null,settings:{startingChips:1000},players:[{id:'a',seat:0,paidIn,stack:paidIn}]});
  const counts=[1000,1500,1000,1500].map((paid,i)=>tracker.update(buyState(paid),true,i*1000).flashes.length);
  assert.deepEqual(counts,[0,1,0,0]);
  console.log(JSON.stringify({case:'same rebuy amount after reset in same room',paidIn:[1000,1500,1000,1500],expected:[0,1,0,1],observed:counts}));

  const t=new TableMotionTracker();
  const hp=(id,stack,totalBet)=>({id,stack,roundBet:0,totalBet,allIn:false,folded:false});
  const p=['a','b','c'];
  const hand={id:'split',number:1,revision:8,street:'river',players:[hp('a',900,960),hp('b',0,1580),hp('c',0,1580)],board:['10c','11c','12c','13c','14c']};
  const room=holdem=>({code:'ROOM',holdem,players:[],settings:{startingChips:1000}});
  t.update(room(hand),true,0);
  const pots=[{amount:2880,winnerIds:p},{amount:1240,winnerIds:['b','c']}];
  const payouts=[{playerId:'a',amount:960},{playerId:'b',amount:1580},{playerId:'c',amount:1580}];
  t.update(room({...hand,revision:9,street:'complete',pots,payouts}),true,100);
  const award=t.armPayout({handId:'split',boardCount:5,holePending:false,board:{}},100);
  const rendered=award.flights.map(({playerId,amount,pot})=>({playerId,amount,pot}));
  assert.deepEqual(rendered.map(f=>f.amount),[2880,2880,2880,1240,1240]);
  console.log(JSON.stringify({case:'split pot visual amounts',payouts,rendered,visualTotal:rendered.reduce((n,f)=>n+f.amount,0),settledTotal:4120}));
}
main().catch(error=>{console.error(error);process.exitCode=1;});


