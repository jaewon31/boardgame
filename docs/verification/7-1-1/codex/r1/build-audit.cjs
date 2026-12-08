const fs=require('node:fs');
let s=fs.readFileSync('../tablemate-7-1-audit-210a9409/engine.mjs','utf8').replaceAll('./source/apps/','./apps/');
s=s.replace('samples:[]','samples:[], nearLimit:0, splitPots:0, oddPots:0, refunds:0, maxStack:0');
s=s.replace('stack:20+Math.floor(random()*2000)','stack:run%4===0?1000001+Math.floor(random()*2000000):run%4===1?1000000000+Math.floor(random()*2000000000):20+Math.floor(random()*(90000000000/n))');
s=s.replace('const total=seeds.reduce', 'if(run%4===3){const sum=seeds.reduce((s,p)=>s+p.stack,0);seeds[0].stack+=100000000000-sum;report.nearLimit++;}report.maxStack=Math.max(report.maxStack,...seeds.map(p=>p.stack));const total=seeds.reduce');
s=s.replace("const before=h.checkpoint();", "for(const p of h.players)for(const k of ['stack','roundBet','totalBet'])assert.ok(Number.isSafeInteger(p[k])&&p[k]>=0);assert.ok(Number.isSafeInteger(v.pot));const before=h.checkpoint();");
s=s.replace('const end=h.checkpoint();','report.splitPots+=v.pots.filter(p=>p.winnerIds.length>1).length;report.oddPots+=v.pots.filter(p=>p.amount%p.winnerIds.length!==0).length;report.refunds+=v.refunds.length;for(const x of [...v.pots,...v.payouts,...v.refunds])assert.ok(Number.isSafeInteger(x.amount));const end=h.checkpoint();');
fs.writeFileSync('engine.mjs',s);
