const fs=require('fs'),path=require('path'),assert=require('assert/strict');
process.argv.push('--audio','--no-throttle');
const base=__dirname,file=path.join(base,'fixed/scripts/review-r2-library.cjs');
// Stronger faults begin before any entry request, including the new prewarm path.
let source=fs.readFileSync(file,'utf8').replace('const Native = window.Audio;',`if(fail?.startsWith('pre:')){fail=fail.slice(4);a.joinedAt=performance.now();if(fail.startsWith('joined:'))a.failLeft=Number(fail.split(':')[1]);} const Native = window.Audio;`);
source=source.replace('if (!fail) return false;','if (!fail || window.__reviewHealthy) return false;');
const stronger=file.replace('library','stronger');fs.writeFileSync(stronger,source);const lib=require(stronger);
const {chromium}=require(path.join(base,'fixed/.qa-web/node_modules/playwright'));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const browser=await chromium.launch({channel:'chrome',headless:true,args:['--autoplay-policy=no-user-gesture-required']}),rows=[];const built=await lib.bundle();lib.setBundle(built);
const save=()=>fs.writeFileSync(path.join(base,'logs/app-restore.json'),JSON.stringify(rows,null,2));
async function context(fail){lib.args['audio-fail']=fail;return{browser,srv:await lib.startServer(built.js,{turnMs:20000,nextHandMs:1500,runoutMs:1500}),bots:[],extra:{}}}
async function close(c,p){await p?.ctx.close();for(const b of c.bots)b.close();c.srv.close()}
async function state(p){return p.page.evaluate(()=>({audio:__audioSummary(),attempts:__audio.reviewAttempts,timers:__perfTimers(),prep:window.__reviewPrep??[],cancel:window.__cancelMark??null,errorMark:window.__errorMark??null}))}
try{
// Reload is a cold restoration, whereas closing a socket in the same mounted App must reuse its pool.
{const c=await context(undefined);let p;try{p=await lib.SCENARIOS.midjoin6.run(c);await wait(300);const first=await state(p);await p.page.reload();await p.page.getByTestId('web-game').waitFor();await wait(300);const restored=await state(p);const actions=await lib.playA(p,Date.now()+12000);rows.push({kind:'midjoin-and-app-reload',first,restored,actions,errors:p.errors});save()}finally{await close(c,p)}}
}finally{await browser.close();save()}})().catch(e=>{console.error(e);process.exitCode=1});
