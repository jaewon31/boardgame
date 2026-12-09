const fs=require('fs'),path=require('path');
const S='C:/Users/<user>/AppData/Local/Temp/claude/s/460890687753/scratchpad';
const dirs={head:S+'/cmp/head/.qa-web/perf-7-2-2',prev:S+'/cmp/prev/.qa-web/perf-7-2-2',now:'.qa-web/perf-7-2-2'};
const files=v=>fs.readdirSync(dirs[v]).filter(f=>f.endsWith('.json')).map(f=>({f,j:JSON.parse(fs.readFileSync(path.join(dirs[v],f)))}));
const med=x=>{x=x.filter(Number.isFinite).sort((a,b)=>a-b);return x.length?x[Math.floor(x.length/2)]:null};
const mean=x=>x.length?+(x.reduce((a,b)=>a+b,0)/x.length).toFixed(3):null;
const out={fail:{},delay:{},abba:{}};
for(const v of ['head','prev','now'])for(const {f,j} of files(v)){
 if(f.startsWith('fail-'))for(const r of j.runs)out.fail[f.split('-20')[0]]={plays:r.audio.plays,created:r.audio.created,attempts:r.audio.attempts,injected:r.audio.injectedFailures,gameShown:r.gameShown,acts:r.actionLatencyMs?.length,hands:r.handsSeen,errors:r.pageErrors.length,unmount:r.unmount&&{intervals:r.unmount.intervals,timeouts:r.unmount.timeouts,live:r.unmount.audioLive},tick16:r.intervalTicks['16']||0,sounds:[...new Set(r.audio.sounds)].length};
 if(f.startsWith('delay800'))for(const r of j.runs)out.delay[v+' '+r.scenario]={first:r.audio.firstPlay,plays:r.audio.plays,errors:r.pageErrors.length};
}
for(const v of ['head','prev','now']){const runs=files(v).filter(x=>x.f.startsWith('abba')).flatMap(x=>x.j.runs);
 for(const s of ['home','lobby','game6-static','game6-active']){const rs=runs.filter(r=>r.scenario===s);out.abba[s]??={};out.abba[s][v]={n:rs.length,nav:rs.map(r=>r.navigationLatencyMs).filter(x=>x!==undefined),created:rs.map(r=>r.audio.created),req:rs.map(r=>r.audioServed.requests),kb:rs.map(r=>Math.round(r.audioServed.bytes/1024)),tickPerMin:mean(rs.map(r=>(r.intervalTicks['16']||0)/r.seconds*60)),cpu:mean(rs.map(r=>r.cpuPercent)),heap:mean(rs.map(r=>r.heapAfterMB)),plays:rs.map(r=>r.audio.plays),first:rs.map(r=>r.audio.firstPlay&&[r.audio.firstPlay.sinceWsMs,r.audio.firstPlay.playingMs]),wsPlay:med(rs.flatMap(r=>r.audio.wsToPlayMs)),playPlaying:med(rs.flatMap(r=>r.audio.playToPlayingMs)),act:med(rs.flatMap(r=>r.actionLatencyMs||[])),renders:rs.map(r=>[r.renders.Screens||0,r.renders.Seat||0]),errors:rs.flatMap(r=>r.pageErrors).length};}}
const life=files('now').filter(x=>x.f.startsWith('life-now')).map(x=>x.j)[0];
out.life=life&&JSON.stringify(life).slice(0,0);
fs.writeFileSync(process.argv[2],JSON.stringify(out,null,1));
for(const [k,v] of Object.entries(out.fail))console.log(k.padEnd(34),JSON.stringify(v));
for(const [k,v] of Object.entries(out.delay))console.log(k.padEnd(24),JSON.stringify(v));
for(const [s,o] of Object.entries(out.abba))for(const [v,x] of Object.entries(o))console.log(s.padEnd(13),v,JSON.stringify(x));
