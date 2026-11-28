const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{execFileSync}=require('node:child_process'),{pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),out=path.join(root,'.qa-web/ft010-compare');
const load=p=>import(pathToFileURL(p).href);
let state=0x103a1fc6;const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
const fullDeck=['s','h','d','c'].flatMap(s=>Array.from({length:13},(_,i)=>`${i+2}${s}`));
const shuffled=()=>{const a=[...fullDeck];for(let i=a.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};
(async()=>{
 fs.mkdirSync(out,{recursive:true});
 const original=p=>execFileSync('git',['show','3a1fc63:'+p],{cwd:root,encoding:'utf8'});
 fs.writeFileSync(path.join(out,'cards.ts'),original('apps/server/src/holdem/cards.ts'));
 fs.writeFileSync(path.join(out,'hand.ts'),original('apps/server/src/holdem/hand.ts'));
 const [{HoldemHand:Old},{HoldemHand:New},oldCards,newCards]=await Promise.all([load(path.join(out,'hand.ts')),load(path.join(root,'apps/server/src/holdem/hand.ts')),load(path.join(out,'cards.ts')),load(path.join(root,'packages/shared/src/handEvaluation.ts'))]);
 const view=h=>{const v=h.viewFor('observer');return{players:v.players,board:v.board,street:v.street,pot:v.pot,actorId:v.actorId,legal:v.legal,canReveal:v.canReveal,payouts:v.payouts,refunds:v.refunds,pots:v.pots,revision:v.revision,lastEvent:v.lastEvent,runout:v.runout?{...v.runout,deadline:0}:null};};
 let actions=0,allIns=0,split=0;
 for(let n=0;n<4000;n++){
  const count=2+n%9,seeds=Array.from({length:count},(_,i)=>({id:String(i),nickname:String(i),stack:25+Math.floor(random()*1000)}));
  const options={dealerIndex:n%count,deck:shuffled()},a=new Old(seeds,options),b=new New(seeds,options);
  for(let step=0;!a.complete&&step<200;step++){
   assert.deepEqual(view(b),view(a),`hand ${n} step ${step}`);
   if(!a.actorId){a.timeout();b.timeout();continue;}
   const id=a.actorId,l=a.legalFor(id),r=random();let action=l.canCheck?'check':'call',amount;
   if(r<.16)action='fold';else if(r<.48&&l.canAllIn){action='allIn';allIns++;}else if(r<.65&&l.canRaise&&l.minRaiseTo<=l.maxRaiseTo){action='raise';amount=Math.min(l.maxRaiseTo,l.minRaiseTo+Math.floor(random()*4)*20);}
   a.act(id,action,amount);b.act(id,action,amount);actions++;
  }
  assert.ok(a.complete&&b.complete);assert.deepEqual(view(b),view(a),`hand ${n} final`);
  const v=b.viewFor('x');assert.equal(v.players.reduce((s,p)=>s+p.stack,0),seeds.reduce((s,p)=>s+p.stack,0));
  assert.equal(v.potDisplay.total,v.payouts.reduce((s,p)=>s+p.amount,0));
  assert.equal(v.potDisplay.pots.reduce((s,p)=>s+p.amount,0),v.pots.reduce((s,p)=>s+p.amount,0));
  for(const p of v.potDisplay.pots)assert.equal(p.amount,p.settlementIndexes.reduce((s,i)=>s+v.pots[i].amount,0));
  if(v.pots.some(p=>p.winnerIds.length>1))split++;
 }
 for(let n=0;n<20000;n++){const cards=shuffled().slice(0,5+n%3),a=oldCards.evaluate(cards),b=newCards.evaluate(cards);assert.equal(b.score,a.score);assert.equal(b.name,a.name);assert.equal(oldCards.evaluate(b.cards).score,a.score);}
 const protectedHashes={"finish":"5b00f42af769e7d86d2e2622269f173849e3edb31bf5557d23b09e05f9f4d245","pots":"4e508c05e02d26eb7ee79ccb8089010825f9243b69c96b918a8f95ed45f1c7b8","evaluation":"f65a149e60c87494b2fe314e75fa11c12867ef456e27516d42532544f72f5121"};
 const hash=s=>require('node:crypto').createHash('sha256').update(s).digest('hex');
 const h=fs.readFileSync(path.join(root,'apps/server/src/holdem/hand.ts'),'utf8').replaceAll('\r\n','\n');
 assert.equal(hash(h.slice(h.indexOf('  private finish('),h.indexOf('  private distance('))),protectedHashes.finish);
 assert.equal(hash(fs.readFileSync(path.join(root,'apps/server/src/holdem/pots.ts'),'utf8').replaceAll('\r\n','\n')),protectedHashes.pots);
 assert.equal(hash(fs.readFileSync(path.join(root,'packages/shared/src/handEvaluation.ts'),'utf8').replaceAll('\r\n','\n')),protectedHashes.evaluation);
 const report={baseline:'3a1fc63',hands:4000,evaluations:20000,actions,allIns,splitHands:split,protectedSourcesUnchanged:true};fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));console.log('COMPARISON PASS');
})().catch(e=>{console.error(e);process.exitCode=1;});
