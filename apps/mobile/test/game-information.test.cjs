const {test}=require('node:test');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const root=path.resolve(__dirname,'../../..');
const load=p=>import(pathToFileURL(path.join(root,p)).href);
const modules=Promise.all([load('apps/mobile/src/services/showdownEquity.ts'),load('apps/mobile/src/services/gameInformation.ts')]);
const cards=s=>s.split(' ');
const player=(id,hole,extra={})=>({id,nickname:id,stack:0,roundBet:100,totalBet:100,folded:false,allIn:true,revealed:true,cards:cards(hole),...extra});
const hand=(board='',extra={})=>({id:'h',revision:1,street:board?'flop':'preflop',board:board?cards(board):[],actorId:null,deadline:10000,runout:{phase:'dealing',card:null},allInShowdown:true,
  players:[player('a','14s 14h'),player('b','13s 13h')],potDetails:{pots:[{amount:200,eligibleIds:['a','b']}],refunds:[]},payouts:[],pots:[],...extra});
const rng=()=>{let x=123456;return()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};};
test('current hand: no pocket-pair label preflop; flop/turn/river update and new hand clears',async()=>{
 const [,info]=await modules; const h=hand('',{actorId:'b'});
 assert.equal(info.currentHand(h,'a'),null);
 h.street='flop';h.board=cards('14d 2c 8d');assert.equal(info.currentHand(h,'a').name,'트리플');
 h.street='turn';h.board.push('2d');assert.equal(info.currentHand(h,'a').name,'풀하우스');
 h.street='river';h.board.push('14c');assert.equal(info.currentHand(h,'a').name,'포카드');
 assert.equal(info.currentHand(h,'a',2),null,'animation-pending flop not displayed early');
 assert.equal(info.currentHand(hand(''),'a'),null);
 h.players[0].folded=true;assert.equal(info.currentHand(h,'a'),null,'fold hides rank without changing own cards');assert.equal(h.players[0].cards.length,2);
 h.players[0].cards=null;assert.equal(info.currentHand(h,'a'),null);
});
test('equity input rejects ongoing betting / incomplete public hands / old server',async()=>{
 const [e]=await modules;
 assert.equal(e.publicEquityInput(hand('',{actorId:'b'})),null);
 assert.equal(e.publicEquityInput(hand('',{allInShowdown:false})),null);
 assert.equal(e.publicEquityInput(hand('',{potDetails:undefined})),null);
 const h=hand();h.players[1].revealed=false;assert.equal(e.publicEquityInput(h),null);
});
test('equity whitelist excludes private folded cards, deck order, future board and privately squeezed river',async()=>{
 const [e]=await modules; const h=hand('2c 3d 9h');h.players.push(player('fold','5s 6s',{folded:true,revealed:false}));
 const a=e.publicEquityInput(h);h.players[2].cards=cards('7s 8s');h.runout.card='14d';h.deck=cards('10s 11s 12s');h.futureBoard=cards('13d 14c');
 assert.deepEqual(e.publicEquityInput(h),a);
 const x=await e.calculateEquity(a), y=await e.calculateEquity(e.publicEquityInput(h));assert.deepEqual(x.pots,y.pots);
 h.players[2].revealed=true;assert.deepEqual(e.publicEquityInput(h).knownExtra,cards('7s 8s'));
});
test('heads-up exact turn probability: two king outs, no ties; flop-turn-river key changes',async()=>{
 const [e]=await modules;const flop=hand('2c 3d 9h');const turn=hand('2c 3d 9h 7c',{street:'turn'});const river=hand('2c 3d 9h 7c 13d',{street:'river'});
 const inputs=[flop,turn,river].map(e.publicEquityInput);assert.equal(new Set(inputs.map(e.equityKey)).size,3);
 const results=await Promise.all(inputs.map(i=>e.calculateEquity(i)));
 assert.deepEqual(results.map(r=>r.samples),[990,44,1]);assert.ok(results.every(r=>r.mode==='exact'));
 assert.equal(results[1].pots[0].players[1].win,2/44);assert.equal(results[1].pots[0].players[1].tie,0);
 assert.equal(results[2].pots[0].players[1].win,1);
});
test('multiway sidepots: eligibility, outright versus joint win, expected total share',async()=>{
 const [e]=await modules;const h=hand('2c 3d 9h 7c 8d',{street:'river',players:[player('a','14s 14h'),player('b','13s 13h'),player('c','12s 12h')],potDetails:{pots:[{amount:300,eligibleIds:['a','b','c']},{amount:200,eligibleIds:['b','c']}],refunds:[]}});
 const r=await e.calculateEquity(e.publicEquityInput(h));assert.deepEqual(r.shares,[{id:'a',share:.6},{id:'b',share:.4},{id:'c',share:0}]);assert.equal(r.pots[1].players.length,2);
 h.board=cards('10c 11c 12c 13c 14c');const tie=await e.calculateEquity(e.publicEquityInput(h));
 assert.equal(tie.pots[0].players[0].win,0);assert.equal(tie.pots[0].players[0].tie,1);assert.equal(tie.pots[0].players[0].share,1/3);
 assert.equal(tie.pots[1].players[0].share,.5);assert.equal(tie.shares.reduce((s,p)=>s+p.share,0),1);
});
test('invalid duplicate cards / missing eligible hand fail closed',async()=>{
 const [e]=await modules;const i=e.publicEquityInput(hand());i.players[1].cards=i.players[0].cards;
 await assert.rejects(e.calculateEquity(i),/Invalid/);
 const j=e.publicEquityInput(hand());j.pots[0].eligibleIds.push('secret');await assert.rejects(e.calculateEquity(j),/Invalid/);
});
test('late previous street and previous hand results cannot publish; cancellation releases work',async()=>{
 const [e]=await modules;const pending=[];const published=[];
 const runner=e.latestEquityRunner((input,options)=>new Promise(resolve=>pending.push({input,options,resolve})));
 const first=runner.run(e.publicEquityInput(hand()),r=>published.push(r));
 const next=runner.run(e.publicEquityInput(hand('2c 3d 9h')),r=>published.push(r));
 pending[1].resolve({street:'flop'});await next;pending[0].resolve({street:'preflop'});await first;assert.deepEqual(published,[{street:'flop'}]);assert.equal(pending[0].options.cancelled(),true);
 const last=runner.run(e.publicEquityInput(hand()),r=>published.push(r));runner.cancel();pending[2].resolve({late:true});await last;assert.equal(published.length,1);
 let yields=0;const result=await e.calculateEquity(e.publicEquityInput(hand()),{yieldTask:async()=>{yields++;},cancelled:()=>yields>0});assert.equal(result,null);assert.equal(yields,1);
});
test('ten-player preflop Monte Carlo and exact flop/turn/river performance, event-loop yields and total share',async t=>{
 const [e]=await modules;const all=['s','h','d','c'].flatMap(s=>Array.from({length:13},(_,i)=>`${i+2}${s}`));
 const h=hand('',{players:Array.from({length:10},(_,i)=>player(String(i),all.slice(i*2,i*2+2).join(' '))),potDetails:{pots:[{amount:1000,eligibleIds:Array.from({length:10},(_,i)=>String(i))}],refunds:[]}});
 const measured=[];let heartbeat=0;const timer=setInterval(()=>heartbeat++,1);
 try {for(const n of [0,3,4,5]){h.board=all.slice(20,20+n);const r=await e.calculateEquity(e.publicEquityInput(h),{random:rng()});measured.push({board:n,mode:r.mode,samples:r.samples,ms:Math.round(r.elapsedMs),maxSliceMs:Math.round(r.maxSliceMs)});assert.ok(Math.abs(r.shares.reduce((s,p)=>s+p.share,0)-1)<1e-10);assert.ok(r.elapsedMs<15000);assert.ok(r.maxSliceMs<250);}}
 finally{clearInterval(timer);}assert.ok(heartbeat>10,'event loop runs while calculating');assert.equal(measured[0].samples,2000);assert.deepEqual(measured.slice(1).map(r=>r.samples),[406,28,1]);t.diagnostic(JSON.stringify({measured,heartbeat}));
});
test('sampling statistically agrees with known AA versus KK heads-up preflop equity',async()=>{
 const [e]=await modules;const r=await e.calculateEquity(e.publicEquityInput(hand()),{random:rng()});assert.equal(r.mode,'sampled');assert.ok(Math.abs(r.shares[0].share-.819)<.04);assert.equal(r.samples,2000);
});
test('winning-five: all public sidepot winners, board play, private loser excluded',async()=>{
 const [,info]=await modules;const h=hand('10c 11c 12c 13c 14c',{street:'complete',payouts:[{playerId:'a',amount:100,handName:'스트레이트 플러시'},{playerId:'b',amount:100,handName:'스트레이트 플러시'}],pots:[{amount:200,winnerIds:['a','b']}]});
 const winners=info.winningHands(h);assert.equal(winners.length,2);for(const w of winners){assert.deepEqual(w.best.cards,h.board);assert.deepEqual(w.pots,[0]);}
 h.players[1].revealed=false;assert.equal(info.winningHands(h).length,1);
});
test('turn uses current server deadline, switches immediately through reservations and clears on runout/end',async()=>{
 const [,info]=await modules;const h=hand('',{actorId:'a',runout:null,deadline:31000,turnDurationMs:30000});
 assert.equal(info.turnRemaining(h,1000),30);assert.equal(info.turnRemaining(h,26000),5);assert.equal(info.turnVisual(5,30000).color,'#FF847C');
 h.actorId='b';h.deadline=56000;assert.equal(info.turnRemaining(h,26000),30);h.actorId='c';h.deadline=56001;assert.equal(info.turnRemaining(h,26001),30);
 h.actorId=null;assert.equal(info.turnRemaining(h,26001),0);h.actorId='a';h.runout={};assert.equal(info.turnRemaining(h,26001),0);h.runout=null;h.street='complete';assert.equal(info.turnRemaining(h,26001),0);
});

test('server clock projection ignores device skew and wall-clock jumps; older servers use existing clock',async()=>{
 const [,info]=await modules;
 assert.equal(info.serverClockNow(100000,500,1500,90000000),101000);
 assert.equal(info.serverClockNow(100000,500,1500,-90000000),101000);
 assert.equal(info.serverClockNow(undefined,500,1500,90000000),90000000);
 const h=hand('',{actorId:'a',runout:null,deadline:130000});
 assert.equal(info.turnRemaining(h,info.serverClockNow(100000,500,15500,0)),15);
});
test('timer UI uses legacy room duration and only the latest actor; preflop label absent',()=>{
 const {components}=require('./game-information-harness.cjs');
 const h=hand('',{actorId:'a',runout:null,turnDurationMs:undefined});
 assert.equal(components.CurrentHandLabel({hand:h,playerId:'a'}),null);
 assert.equal(components.TurnTimer({hand:h,playerId:'b',seconds:15,durationMs:60000}),null);
 const timer=components.TurnTimer({hand:h,playerId:'a',seconds:15,durationMs:60000});
 assert.equal(timer.props.children[1].props.children.props.style.width,'25%');
 h.actorId='b';assert.equal(components.TurnTimer({hand:h,playerId:'a',seconds:15}),null);
});
test('public deterministic seed normalizes players, cards, board and eligibility order',async()=>{
 const [e]=await modules;const h=hand();const a=e.publicEquityInput(h);const first=await e.calculateEquity(a);
 h.players.reverse();h.players.forEach(p=>p.cards.reverse());h.potDetails.pots[0].eligibleIds.reverse();
 const b=e.publicEquityInput(h);assert.equal(e.equityKey(a),e.equityKey(b));const second=await e.calculateEquity(b);assert.deepEqual(first.pots,second.pots);assert.deepEqual(first.shares,second.shares);
 const c=structuredClone(a);c.players[0].cards=['014h','014s'];assert.equal(e.equityKey(a),e.equityKey(c));
 const flop=hand('2c 3d 9h');const f=e.publicEquityInput(flop);flop.board.reverse();assert.equal(e.equityKey(f),e.equityKey(e.publicEquityInput(flop)));
});
test('folded viewer and spectator share public equity, completed hand hides equity and cancels prior work',async()=>{
 const [e,info]=await modules;const h=hand('2c 3d 9h');h.players.push(player('viewer','5s 6s',{folded:true,revealed:false}));
 assert.equal(info.currentHand(h,'viewer'),null);const own=e.publicEquityInput(h);h.players[2].cards=null;const spectator=e.publicEquityInput(h);assert.deepEqual(own,spectator);
 const a=await e.calculateEquity(own),b=await e.calculateEquity(spectator);assert.deepEqual(a.pots,b.pots);
 h.street='complete';assert.equal(e.publicEquityInput(h),null);assert.equal(e.equityKey(e.publicEquityInput(h)),'');
});
test('display mainpot mapping is also used for jointly winning best-five panels',async()=>{
 const [,info]=await modules;const h=hand('10c 11c 12c 13c 14c',{street:'complete',payouts:[{playerId:'a',amount:10,handName:'스트레이트 플러시'},{playerId:'b',amount:8,handName:'스트레이트 플러시'}],pots:[{amount:5,winnerIds:['a','b']},{amount:4,winnerIds:['a','b']},{amount:3,winnerIds:['a','b']},{amount:6,winnerIds:['a','b']}],potDisplay:{pots:[{amount:18,eligibleIds:['a','b'],winnerIds:['a','b'],settlementIndexes:[0,1,2,3]}]}});
 assert.deepEqual(info.winningHands(h).map(p=>p.pots),[[0],[0]]);
});
test('bounded public sampler uses rejection and every position is reachable',async()=>{
 const {uniformIndex,equityRandom}=await load('apps/mobile/src/services/equitySeed.ts');let values=[4294967295/4294967296,2/4294967296];assert.equal(uniformIndex(3,()=>values.shift()),2);
 const [e]=await modules,random=equityRandom(e.publicEquityInput(hand()));const counts=Array(7).fill(0);for(let i=0;i<70000;i++)counts[uniformIndex(7,random)]++;
 assert.ok(counts.every(n=>n>9400&&n<10600),JSON.stringify(counts));
});

test('web scheduler periodically lets timer tasks run and closes both message ports',async()=>{
 const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');const source=fs.readFileSync(path.join(root,'apps/mobile/src/services/equityScheduling.ts'),'utf8');
 const exports={},events=[];let closed=0;
 class Channel{constructor(){this.port1={onmessage:null,close:()=>closed++};this.port2={postMessage:()=>{events.push('message');queueMicrotask(()=>this.port1.onmessage());},close:()=>closed++};}}
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,document:{},MessageChannel:Channel,setTimeout:fn=>{events.push('timer');queueMicrotask(fn);}});
 const scheduler=exports.createEquityYield();for(let i=0;i<12;i++)await scheduler.yieldTask();scheduler.close();assert.equal(closed,2);
 assert.ok(events.includes('message'));assert.ok(events.includes('timer'));assert.ok(events.join(',').split('timer').every(run=>run.split('message').length-1<=3),'bounded message chain permits timer progress');
});
test('portable scheduler works without DOM or MessageChannel',async()=>{
 const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');const source=fs.readFileSync(path.join(root,'apps/mobile/src/services/equityScheduling.ts'),'utf8');const exports={};let calls=0;
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,setTimeout:fn=>{calls++;queueMicrotask(fn);}});
 const scheduler=exports.createEquityYield();await scheduler.yieldTask();scheduler.close();assert.equal(calls,1);
});
