const fs=require('fs'),path=require('path'),assert=require('assert/strict');
process.argv.push('--audio','--no-throttle');
const base=__dirname,old=path.join(base,'../audio-722-review');
const{chromium}=require(path.join(base,'fixed/.qa-web/node_modules/playwright'));
const libs={head:require(path.join(old,'head/scripts/review-r2-library.cjs')),fixed:require(path.join(base,'fixed/scripts/review-r2-library.cjs'))};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const browser=await chromium.launch({channel:'chrome',headless:true,args:['--autoplay-policy=no-user-gesture-required']});const rows=[];try{
 for(const label of ['head','fixed','fixed','head']){const lib=libs[label],built=await lib.bundle();lib.setBundle(built);const c={browser,srv:await lib.startServer(built.js,{turnMs:120000,nextHandMs:600000}),bots:[],extra:{}};let p;try{p=await lib.SCENARIOS.lobby.run(c);const shown=await p.page.evaluate(()=>({created:__audio.created,prep:window.__reviewPrep??[]}));await wait(300);rows.push({kind:'lobby',version:label,latency:p.latencyMs,shown,audio:await p.page.evaluate(()=>__audioSummary()),network:c.srv.audioServed,errors:p.errors});}finally{await p?.ctx.close();c.srv.close()}}
 const lib=libs.fixed,built=await lib.bundle();lib.setBundle(built);
 for(const scenario of ['login','home']){const r=await lib.runScenario(browser,scenario,1,1);rows.push({kind:scenario,...r});assert.equal(r.audio.created,0)}
 fs.writeFileSync(path.join(base,'logs/lobby.json'),JSON.stringify(rows,null,2));console.log('LOBBY',JSON.stringify(rows.map(x=>({kind:x.kind,version:x.version,latency:x.latency,shown:x.shown,created:x.audio?.created}))));
 // Standard joined faults reuse the prior repro; pre-request preparation may avoid some injected attempts.
 const failures=[];for(const mode of ['joined:17','joined-ms:300','file:deal-user.wav','all','all-until:8000']){lib.args['audio-fail']=mode;const r=await lib.runScenario(browser,'game6-active',mode==='all-until:8000'?22:8,1);failures.push({mode,...r});fs.writeFileSync(path.join(base,'logs/app-failures.json'),JSON.stringify(failures,null,2));console.log('FAILURE',mode,JSON.stringify({attempts:r.audio.attempts,injected:r.audio.injectedFailures,plays:r.audio.plays,errors:r.pageErrors,actions:r.actionLatencyMs.length,shown:r.gameShown,unmount:r.unmount}));assert.equal(r.pageErrors.length,0);assert.equal(r.gameShown,true);assert.ok(r.actionLatencyMs.length>0)}
}finally{await browser.close();fs.writeFileSync(path.join(base,'logs/lobby.json'),JSON.stringify(rows,null,2))}})().catch(e=>{console.error(e);process.exitCode=1});
