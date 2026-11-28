// Isolated loopback browser benchmark. No credentials, storage or external requests.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),out=path.join(root,'.qa-web/ft010-benchmark');
const {build}=require(path.join(root,'.qa-web/node_modules/esbuild'));
const {chromium}=require(path.join(root,'.qa-web/node_modules/playwright'));
(async()=>{
 fs.mkdirSync(out,{recursive:true});
 const js=(await build({stdin:{contents:`import * as before from './apps/mobile/test/fixtures/equity-before-ft010.ts';import * as after from './apps/mobile/src/services/showdownEquity.ts';window.calculators={before,after};`,resolveDir:root},bundle:true,write:false,format:'iife',platform:'browser'})).outputFiles[0].text;
 const srv=http.createServer((req,res)=>{res.setHeader('Content-Type','text/html');res.end(`<button id="tap" onclick="this.textContent=Number(this.textContent)+1">0</button><div id="board"></div><script>${js}</script>`);});await new Promise(r=>srv.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage();const host=`127.0.0.1:${srv.address().port}`;
 await page.route('**/*',r=>new URL(r.request().url()).host===host?r.continue():r.abort());await page.goto('http://'+host);
 const cdp=await page.context().newCDPSession(page),results=[],runouts=[];
 try{
  for(const rate of [1,4,6]){
   await cdp.send('Emulation.setCPUThrottlingRate',{rate});
   for(const count of [2,6,10])for(const boardCount of [0,3])for(const version of ['before','after']){
    await page.bringToFront();
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(resolve)));
    const r=await page.evaluate(async({count,boardCount,version})=>{
     const deck=['s','h','d','c'].flatMap(s=>Array.from({length:13},(_,i)=>`${i+2}${s}`));
     // Same public input and existing evaluator in both versions.
     const input={handId:'benchmark-public-hand',board:deck.slice(20,20+boardCount),players:Array.from({length:count},(_,i)=>({id:String(i),cards:deck.slice(i*2,i*2+2)})),knownExtra:[],pots:[{amount:count*100,eligibleIds:Array.from({length:count},(_,i)=>String(i))}]};
     let last=performance.now(),maxGap=0,frames=0,stopped=false;
     const frame=now=>{maxGap=Math.max(maxGap,now-last);last=now;frames++;if(!stopped)requestAnimationFrame(frame);};requestAnimationFrame(frame);
     let ticks=0;const timer=setInterval(()=>{ticks++;document.getElementById('tap').click();},16);
     try{const result=await window.calculators[version].calculateEquity(input);return{ms:result.elapsedMs,maxSliceMs:result.maxSliceMs,samples:result.samples,frames,maxFrameGapMs:maxGap,uiTicks:ticks,withinRunout:result.elapsedMs<2000};}
     finally{stopped=true;clearInterval(timer);}
    },{count,boardCount,version});results.push({rate,count,boardCount,version,...r});console.log(JSON.stringify(results.at(-1)));
   }
   const r=await page.evaluate(async()=>{
    const deck=['s','h','d','c'].flatMap(s=>Array.from({length:13},(_,i)=>`${i+2}${s}`));let cancelled=false,cardDelay=0;
    const input={handId:'runout-cancel',board:[],players:Array.from({length:10},(_,i)=>({id:String(i),cards:deck.slice(i*2,i*2+2)})),knownExtra:[],pots:[{amount:1000,eligibleIds:Array.from({length:10},(_,i)=>String(i))}]};
    const start=performance.now();const reveal=new Promise(resolve=>setTimeout(()=>{cardDelay=performance.now()-start-2000;document.getElementById('board').textContent='FLOP';cancelled=true;resolve();},2000));
    const result=await window.calculators.after.calculateEquity(input,{cancelled:()=>cancelled});const calculationMs=performance.now()-start;await reveal;
    return{calculationMs,cardDelayMs:cardDelay,cancelled:result===null,elapsedMs:performance.now()-start,board:document.getElementById('board').textContent};
   });runouts.push({rate,...r});console.log('RUNOUT '+JSON.stringify(runouts.at(-1)));fs.writeFileSync(path.join(out,'report.json'),JSON.stringify({browser:browser.version(),results,runouts},null,2));assert.equal(r.board,'FLOP');assert.ok(r.cardDelayMs<150,'card publication not blocked');
  }
  fs.writeFileSync(path.join(out,'report.json'),JSON.stringify({browser:browser.version(),results,runouts},null,2));console.log('BENCHMARK PASS');
 }finally{await browser.close();srv.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
