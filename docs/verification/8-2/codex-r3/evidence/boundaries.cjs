const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.resolve(process.argv[2] ?? path.join(__dirname, '../../../../..'));
const mobile = path.join(root, 'apps/mobile/src/services');
const { AudioScheduler, PAYOUT_LATE_MS } = require(path.join(mobile, 'audioScheduler.ts'));
const { awardFlights } = require(path.join(mobile, 'tableMotion.ts'));
const flush = async () => { for(let i=0;i<6;i++) await Promise.resolve(); };

function fixture({ready = true, pending = false} = {}) {
  let now=0, resolve;
  const starts=[], trace=[];
  const scheduler=new AudioScheduler({
    player(sound) { return {isLoaded: sound!=='potCollect'||ready, pause(){},
      seekTo(){return sound==='potCollect'&&pending ? new Promise(r=>{resolve=r;}) : Promise.resolve();},
      play(){starts.push([sound,now]);}}; },
    gain:()=>1, onEnd:()=>()=>{}, error(){}, timing(name, fields){trace.push({name,...fields});},
  },()=>now);
  scheduler.setEnabled(true);
  scheduler.enqueue([{id:'h:1:potCollect',sound:'potCollect',waitFor:'payout'}]);
  scheduler.release('h',400);
  return {starts,trace,scheduler, unstall(){resolve();}, time(t){now=t;}, tick(){scheduler.tick();}, ready(){ready=true;}};
}

(async()=>{
  assert.equal(PAYOUT_LATE_MS,220);
  for (const path of ['seek','first-tick']) {
    for (const delay of [219,220,221]) {
      const f=fixture({pending:path==='seek'});
      if(path==='seek'){f.time(400);f.tick();}
      f.time(400+delay);
      if(path==='seek') f.unstall(); else f.tick();
      await flush();
      assert.deepEqual(f.starts,delay<=220 ? [['potCollect',400+delay]] : []);
      console.log(JSON.stringify({case:path,delay,starts:f.starts}));
    }
  }
  for(const readinessAt of [401,619]){
    const f=fixture({ready:false});
    f.time(400);f.tick();await flush();
    assert(f.trace.some(x=>x.reason==='not_ready_at_payout'));
    f.time(readinessAt);f.ready();f.tick();await flush();
    f.time(621);f.tick();await flush();
    assert.deepEqual(f.starts,[]);
    console.log(JSON.stringify({case:'unready at due tick',readinessAt,starts:f.starts}));
  }
  const { HoldemHand } = await import(pathToFileURL(path.join(root,'apps/server/src/holdem/hand.ts')).href);
  const { newDeck } = await import(pathToFileURL(path.join(root,'apps/server/src/holdem/cards.ts')).href);
  const top=['13s','12s','14s','13h','12h','14h','9c','2c','4d','7h','10c','8s','11c','3d'];
  const hand=new HoldemHand([50,100,200].map((stack,i)=>({id:String(i),nickname:String(i),stack})),{deck:[...top,...newDeck().filter(c=>!top.includes(c))]});
  hand.act('0','allIn');hand.act('1','allIn');hand.act('2','call');
  for(let i=0;!hand.complete&&i<10;i++) hand.timeout();
  assert(hand.complete);
  const view=JSON.parse(JSON.stringify(hand.viewFor('0')));
  assert.deepEqual(view.pots.map(p=>p.awards),[[150],[100]]);
  assert.deepEqual(view.refunds,[]);
  assert.equal(view.players.reduce((n,p)=>n+p.stack,0),350);
  const legacy=structuredClone(view);
  for(const pot of legacy.pots) delete pot.awards;
  assert.deepEqual(awardFlights(view,24),awardFlights(legacy,24));
  assert.deepEqual(awardFlights(view,24).map(x=>x.amount),[150,100]);
  console.log(JSON.stringify({case:'actual server through JSON',awards:view.pots.map(p=>p.awards),refunds:view.refunds,payouts:view.payouts.map(p=>[p.playerId,p.amount]),stacks:view.players.map(p=>p.stack)}));

  const royal=['2h','3h','4h','5h','2d','3d','4d','5d','6h','14s','13s','12s','6d','11s','7h','10s'];
  const h2=new HoldemHand([['d',2001],['sb',5000],['bb',3002],['utg',1001]].map(([id,stack])=>({id,nickname:id,stack})),{dealerIndex:0,deck:[...royal,...newDeck().filter(c=>!royal.includes(c))]});
  for(let i=0;h2.actorId&&i<20;i++){
    const id=h2.actorId, legal=h2.legalFor(id);
    h2.act(id,id==='sb'?'fold':legal.canAllIn?'allIn':legal.canCheck?'check':'call');
  }
  for(let i=0;!h2.complete&&i<20;i++) h2.timeout();
  assert(h2.complete);
  const wire=JSON.parse(JSON.stringify(h2.viewFor('')));
  assert.deepEqual(wire.pots.map(p=>p.awards),[[14,13,13],[991,991,991],[1000,1000]]);
  assert.deepEqual(wire.refunds,[]);
  const per = flights=>flights.reduce((sum,f)=>({...sum,[f.w]:(sum[f.w]??0)+f.amount}),{});
  const paid=Object.fromEntries(wire.payouts.map(p=>[p.playerId,p.amount]));
  assert.deepEqual(per(awardFlights(wire,24)),paid);
  assert.equal(wire.players.reduce((n,p)=>n+p.stack,0),11004);
  const old=structuredClone(wire);
  for(const pot of old.pots) delete pot.awards;
  const compat=awardFlights(old,24);
  assert.equal(compat.length,3);
  assert.deepEqual(per(compat),paid);
  delete old.payouts;
  assert.deepEqual(awardFlights(old,24),[]);
  console.log(JSON.stringify({case:'odd chips + multi-pot',awards:wire.pots.map(p=>p.awards),refunds:wire.refunds,paid,legacyFlights:compat,legacyWithoutPayouts:awardFlights(old,24)}));

  const h3=new HoldemHand([{id:'a',nickname:'a',stack:1000},{id:'b',nickname:'b',stack:1000}],{deck:newDeck()});
  const raiser=h3.actorId;
  h3.act(raiser,'raise',100);
  h3.act(h3.actorId,'fold');
  const fold=JSON.parse(JSON.stringify(h3.viewFor(raiser)));
  const refund=fold.refunds[0];
  assert.equal(refund.playerId,raiser);
  assert(refund.amount>0);
  assert.deepEqual(awardFlights(fold,24).map(f=>f.amount),[fold.payouts[0].amount]);
  assert.equal(fold.players.reduce((n,p)=>n+p.stack,0),2000);
  console.log(JSON.stringify({case:'actual fold win and uncalled raise',payouts:fold.payouts,refunds:fold.refunds,stacks:fold.players.map(p=>p.stack)}));
})().catch(e=>{console.error(e);process.exitCode=1;});



