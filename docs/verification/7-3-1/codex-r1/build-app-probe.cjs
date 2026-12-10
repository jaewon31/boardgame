const fs=require('node:fs'),path=require('node:path');
const dir=path.join(__dirname,'copy/docs/verification/7-3-1/scripts');
const source=fs.readFileSync(path.join(dir,'app-auth-recovery.cjs'),'utf8');
const prefix=source.slice(0,source.indexOf('(async () => {'));
const body=`
(async()=>{
 const js=await bundle(),results=[];
 for(const scenario of ['retry_button','leave_button']){
 const srv=await startServer(js),browser=await chromium.launch({headless:true,channel:'chrome'});
 try{
 const ctx=await browser.newContext({viewport:{width:390,height:844}}),A=await ctx.newPage();
 const other=await browser.newContext({viewport:{width:390,height:844}}),B=await other.newPage();
 await A.goto(srv.origin+'/?user=A');await B.goto(srv.origin+'/?user=B');
 await until(A,s=>s.status==='idle','idle A');await until(B,s=>s.status==='idle','idle B');
 await A.evaluate(()=>window.e2e.enter({type:'create',game:'holdem',nickname:'방장'}));await until(A,s=>s.status==='connected','created');
 const code=await A.evaluate(()=>window.e2e.room.room.code);await B.evaluate(code=>window.e2e.enter({type:'join',code,nickname:'민수'}),code);
 await until(B,s=>s.status==='connected','joined');
 if(scenario==='leave_button'){await A.evaluate(()=>window.e2e.room.startHand());await A.waitForSelector('[data-testid="game-leave"]');await B.waitForSelector('[data-testid="game-leave"]');}
 const token=srv.issue('B');await B.evaluate(token=>{window.__friendsTableE2E.nextToken=token;window.__friendsTableE2E.refreshDelayMs=4000;},token);
 srv.refuse(await pageToken(B));await until(B,s=>s.status==='reconnecting'&&s.refreshCalls===1,'refresh pending');
 if(scenario==='retry_button')await B.getByText('연결 재시도',{exact:true}).click();else await B.getByTestId('game-leave').click();
 await sleep(17000);const observed=await state(B);
 const destination=path.join(root,'..','evidence',scenario+'.png');await B.screenshot({path:destination});
 results.push({scenario,after17000ms:observed,stuck:observed.status==='reconnecting'});
 console.log(JSON.stringify(results.at(-1)));
 }finally{await browser.close();srv.close();}}
 fs.writeFileSync(path.join(root,'..','evidence','app-independent.json'),JSON.stringify(results,null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
`;
fs.writeFileSync(path.join(dir,'codex-app-probe.cjs'),prefix+body);
