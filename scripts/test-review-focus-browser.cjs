// Local-only focused verification; run with repository root as cwd. No production services.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.cwd(), helper=path.join(root,'scripts/test-seat-e2e.cjs');
const {startServer}=require(helper),{build}=require(path.join(root,'.qa-web/node_modules/esbuild'));
const {chromium}=require(path.join(root,'.qa-web/node_modules/playwright'));
const source=fs.readFileSync(helper,'utf8');
let bundleCode=source.slice(source.indexOf('async function bundle()'),source.indexOf('// `page.viewportMeta`'));
// Instrument only the test fixture: real useRoom lifecycle, dynamic local identity, render observations.
bundleCode=bundleCode.replace("b.onResolve({ filter:",`b.onLoad({filter:/game-e2e-fixture\\.jsx$/},args=>({loader:'jsx',contents:fs.readFileSync(args.path,'utf8')
.replace("import { useEffect }", "import { useEffect, useState }")
.replace("const room = useRoom(identity?.accountId ?? null);", "const [account,setAccount]=useState(identity?.accountId ?? null); window.switchIdentity=next=>{Object.assign(identity,next);setAccount(next.accountId)}; const room=useRoom(account); (window.identityRenders??=[]).push({account,details:room.reviewDetails,failed:room.reviewFailed});")}));
b.onResolve({ filter:`);
const bundle=new Function('require','root','build','fs','path',bundleCode+';return bundle;')(require,root,build,fs,path);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const srv=await startServer(await bundle(),['A','B','D'],{autoSeat:true,nextHandMs:60000,turnMs:60000},{viewportMeta:true});
 const browser=await chromium.launch({channel:'chrome',headless:true});const checks=[],errors=[];
 const check=(name,ok)=>{checks.push({name,ok:!!ok});};
 try{
 const pages={};for(const user of ['A','B','D']){const p=await browser.newPage({viewport:{width:1000,height:800}});pages[user]=p;p.on('pageerror',e=>errors.push(e.message));
 await p.addInitScript(()=>{window.reviewRequests=0;window.dropped=[];const send=WebSocket.prototype.send;WebSocket.prototype.send=function(data){if(JSON.parse(data).type==='handReview')window.reviewRequests++;return send.call(this,data)};
 const d=Object.getOwnPropertyDescriptor(WebSocket.prototype,'onmessage');Object.defineProperty(WebSocket.prototype,'onmessage',{configurable:true,get:d.get,set(fn){d.set.call(this,function(e){if(window.dropReview&&JSON.parse(e.data).type==='handReview'){window.dropped.push({socket:this,fn,event:e});return;}return fn.call(this,e)})}});
 window.replayOldReview=()=>{for(const x of window.dropped)x.fn.call(x.socket,x.event)};
 });await p.goto(srv.origin+'/?user='+user);await p.waitForFunction(()=>window.e2e);}
 const {A,B,D}=pages;await A.evaluate(()=>window.e2e.enter({type:'create',nickname:'A',game:'holdem'}));await A.waitForFunction(()=>window.e2e.room.room);
 const code=await A.evaluate(()=>window.e2e.room.room.code);
 for(const [nickname,p] of [['B',B],['D',D]]){await p.evaluate(({code,nickname})=>window.e2e.enter({type:'join',code,nickname}),{code,nickname});await p.waitForFunction(()=>window.e2e.room.room);}
 await D.evaluate(()=>window.e2e.room.standUp());await D.waitForFunction(()=>window.e2e.room.room.players.find(p=>p.id===window.e2e.room.playerId).seat===null);
 await A.evaluate(()=>window.e2e.room.startHand());await A.waitForFunction(()=>window.e2e.room.room.holdem?.legal);
 await A.evaluate(()=>window.e2e.room.act('fold'));await A.waitForFunction(()=>window.e2e.room.room.holdem?.street==='complete');
 const handId=await A.evaluate(()=>window.e2e.room.room.holdem.id),aid=await A.evaluate(()=>window.e2e.room.playerId),bid=await B.evaluate(()=>window.e2e.room.playerId);
 // Empty-cache timeout: actual default 8 seconds, retry button, late response ignored without pending.
 await D.getByTestId('records-toggle').click();
 await D.getByRole('button',{name:'결과 공유',exact:true}).click();
 const share=await D.getByRole('textbox',{name:'복사할 내용'}).inputValue();
 check('results share includes the aggregate and player rows',share.includes('오늘의 게임 결과')&&share.includes('판 승리'));
 await D.getByRole('button',{name:'닫기',exact:true}).last().click();
 await D.evaluate(()=>window.dropReview=true);const begin=Date.now();
 await D.getByRole('button',{name:'핸드 복기',exact:true}).click();
 await D.waitForFunction(()=>window.dropped.length>0);
 check('today results close and open exactly one review',await D.getByText('오늘의 게임 결과',{exact:true}).count()===0&&await D.getByTestId('web-review').count()===1&&await D.getByTestId('history-toggle').count()===0);
 check('results entry requests a single hand detail',await D.evaluate(()=>window.reviewRequests)===1);
 await D.getByTestId('review-retry').waitFor({timeout:11000});const elapsed=Date.now()-begin;check('default timeout approximately 8 seconds',elapsed>=7800&&elapsed<11000);
 await D.evaluate(()=>window.replayOldReview());check('timed-out late response ignored',await D.evaluate(()=>Object.keys(window.e2e.room.reviewDetails).length===0));
 await D.evaluate(()=>window.dropReview=false);await D.getByTestId('review-retry').click();await D.getByTestId('review-player').first().waitFor();check('retry button loads detail',true);
 const n=await D.evaluate(()=>window.reviewRequests);await D.getByRole('button',{name:'히스토리 닫기'}).click();await D.getByTestId('history-toggle').click();await sleep(100);check('normal cache reopen sends no request',await D.evaluate(()=>window.reviewRequests)===n);
 // Cached private A cards plus an unanswered newer revision, then same-room account B transition.
 await A.getByTestId('history-toggle').click();await A.getByTestId('review-player').first().waitFor();
 check('A cache contains own hidden cards',await A.evaluate(({handId,aid})=>window.e2e.room.reviewDetails[handId].hand.players.find(p=>p.id===aid).cards?.length===2,{handId,aid}));
 await A.evaluate(()=>window.dropReview=true);await B.evaluate(()=>window.e2e.room.showCard(0));await A.waitForFunction(()=>window.dropped.length>0);
 // Probe update timeout as well: must offer recovery when cached revision is obsolete.
 await A.waitForFunction(()=>!!window.e2e.room.reviewFailed,{},{timeout:11000});
 const updateTimeout=await A.evaluate(handId=>({failed:window.e2e.room.reviewFailed===handId,cached:window.e2e.room.reviewDetails[handId].hand.revision,index:window.e2e.room.room.handReviewIndex.find(x=>x.handId===handId).revision,retry:!!document.querySelector('[data-testid="review-retry"]'),shownInCachedReview:window.e2e.room.reviewDetails[handId].hand.players.some(p=>p.voluntaryShown?.length)}),handId);
 const output=path.join(root,'.qa-web/review-focus');fs.mkdirSync(output,{recursive:true});await A.screenshot({path:path.join(output,'stale-review-timeout.png')});
 check('stale cached detail timeout offers retry',updateTimeout.retry);
 // Queue a real pending request again before changing accounts.
 await A.evaluate(handId=>window.e2e.room.requestReview(handId),handId);await A.waitForFunction(()=>window.dropped.length>=2);
 const identity=await B.evaluate(()=>window.__friendsTableE2E);await B.close();
 await A.evaluate(identity=>{window.dropReview=false;window.identityRenders=[];window.switchIdentity(identity);},identity);
 await A.waitForFunction(bid=>window.e2e.room.playerId===bid&&window.e2e.room.status==='connected',bid);
 check('same-room new account starts without old details',await A.evaluate(()=>Object.keys(window.e2e.room.reviewDetails).length===0));
 await A.evaluate(()=>window.replayOldReview());await sleep(50);
 check('disposed account late callback cannot fill new cache',await A.evaluate(()=>Object.keys(window.e2e.room.reviewDetails).length===0));
 check('every new-account render masks old private cache',await A.evaluate(({account,aid})=>window.identityRenders.filter(x=>x.account===account).every(x=>Object.values(x.details??{}).every(d=>!d.hand.players.find(p=>p.id===aid)?.cards)),{account:identity.accountId,aid}));
 await A.getByTestId('history-toggle').click();await A.getByTestId('review-player').first().waitFor();
 check('B detail contains own cards, never A hidden cards',await A.evaluate(({handId,aid,bid})=>{const p=window.e2e.room.reviewDetails[handId].hand.players;return p.find(x=>x.id===aid).cards===null&&p.find(x=>x.id===bid).cards.length===2},{handId,aid,bid}));
 await sleep(8200);check('old account timeout cannot mark B failed',await A.evaluate(()=>!window.e2e.room.reviewFailed));check('no page exceptions',errors.length===0);
 const report={checks,elapsed,updateTimeout,pageErrors:errors};fs.writeFileSync(path.join(output,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));assert.ok(checks.every(c=>c.ok),'all focused browser assertions must pass');
 }finally{await browser.close();srv.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
