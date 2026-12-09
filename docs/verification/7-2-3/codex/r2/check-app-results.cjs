const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const dir=path.join(__dirname,'after/.qa-web/logs-723');
const read=p=>JSON.parse(fs.readFileSync(path.join(dir,fs.readdirSync(dir).find(f=>f.startsWith(p)))));
const life=read('client-codex-r2-lifecycle-'),normal=read('client-codex-r2-normal-');
const result=[];for(const r of life.outageLifecycle){assert.deepEqual(r.pageErrors,[]);assert.deepEqual(r.timersBefore.intervals,[10000]);assert.deepEqual(r.timersAfter.intervals,[5000,10000]);assert.equal(r.timersAfter.timeouts,0);
 const phases=Object.values(r.phases),[b,c,a,d]=phases;
 assert.ok(b.cancelButton&&b.recheckButton&&c.roomCreated&&a.recovered);
 for(const [p,outcome,attempts] of [[b,'cancelled',5],[c,'no_room',4],[a,'recovered',17]]){assert.equal(p.summaries.length,1);assert.equal(p.summaries[0].outcome,outcome);assert.equal(p.summaries[0].level,'info');assert.equal(p.summaries[0].attempts,attempts);}
 assert.ok(b.summaries[0].durationMs>=4500&&b.summaries[0].durationMs<6000,'4-second idle excluded');assert.equal(d.socketsCreated,0);assert.equal(d.summaries.length,0);
 assert.ok(a.newCauses.includes('client_timeout:join_timeout'));assert.equal(a.byEvent.client_timeout,r.debug?3:1);
 if(!r.debug){assert.equal(d.lines,0);assert.equal(a.summaries[0].suppressed,79)}else for(const p of [b,c,a])assert.equal(p.summaries[0].suppressed,0);
 result.push({debug:r.debug,sockets:phases.map(p=>p.socketsCreated),lines:phases.map(p=>p.lines),summaries:phases.flatMap(p=>p.summaries),timersAfter:r.timersAfter,pageErrors:r.pageErrors});
}assert.deepEqual(result[0].sockets,result[1].sockets);
for(const r of normal.runs){assert.equal(r.logs.calls,0);assert.deepEqual(r.pageErrors,[]);assert.ok(r.acceptedActions>0);assert.ok(r.completedHands>0)}
const summary={status:'PASS',lifecycle:result,normal:normal.runs.map(r=>({seconds:r.seconds,calls:r.logs.calls,acceptedActions:r.acceptedActions,completedHands:r.completedHands,pageErrors:r.pageErrors}))};
fs.writeFileSync(path.join(__dirname,'app-checks.json'),JSON.stringify(summary,null,2));console.log(JSON.stringify(summary,null,2));
