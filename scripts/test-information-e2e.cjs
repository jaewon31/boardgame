// Local-only real browser and real server regression for FT-FEAT-010.
const {bundle,startServer,until,sit,inMenu}=require('./test-seat-e2e.cjs');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),out=path.join(root,'.qa-web/information-e2e');
const {chromium}=require(process.env.PLAYWRIGHT_PATH??path.join(root,'.qa-web/node_modules/playwright'));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 fs.mkdirSync(out,{recursive:true});const js=await bundle();
 const first=['13s','14s','12s','13h','14h','12h','9c','2c','4d','7h','10c','8s','11c','3d'];
 const deck=()=>[...first,...['s','h','d','c'].flatMap(s=>Array.from({length:13},(_,i)=>`${i+2}${s}`)).filter(c=>!first.includes(c))];
 const srv=await startServer(js,undefined,{turnMs:60000,nextHandMs:12000,runoutMs:1600,riverSqueezeMs:6000,deck});
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH,channel:process.env.CHROME_PATH?undefined:'chrome'});
 const pages={},checks=[],errors=[],hosts=new Set();
 const check=(name,ok,detail)=>{checks.push({name,ok:!!ok,detail});if(!ok)throw Error(name+' '+JSON.stringify(detail??''));};
 const get=p=>p.evaluate(()=>window.e2e.room.room.holdem);
 const wait=async(p,fn,label)=>{const end=Date.now()+12000;for(;;){const h=await get(p);if(h&&fn(h))return h;if(Date.now()>end)throw Error('timeout '+label);await sleep(20);}};
 const act=async(p,kind)=>p.evaluate(kind=>window.e2e.room.act(kind),kind);
 try{
  for(const u of ['A','B','C']){
   const p=await(await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1})).newPage();pages[u]=p;
   p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!m.location().url?.endsWith('/favicon.ico'))errors.push(m.text());});
   await p.route('**/*',route=>{const u=new URL(route.request().url());if(!['data:','blob:'].includes(u.protocol)){hosts.add(u.host);if(u.host!==new URL(srv.origin).host)return route.abort();}return route.continue();});
   p.on('websocket',s=>hosts.add(new URL(s.url()).host));await p.goto(srv.origin+'/?user='+u);await p.waitForFunction(()=>!!window.e2e);
  }
  const {A,B,C}=pages;await A.evaluate(()=>window.e2e.enter({type:'create',nickname:'A',game:'holdem'}));const a=await until(A,s=>!!s.code,'create');
  for(const [u,n]of [['B',2],['C',3]]){await pages[u].evaluate(([code,nickname])=>window.e2e.enter({type:'join',code,nickname}),[a.code,u]);await until(pages[u],s=>!!s.code,'join');}
  await sit(A,1,2000);
  for(const [u,n,amount]of [['B',2,1500],['C',3,1000]]){await sit(pages[u],n,amount);await until(A,s=>s.requests.length===1,'request');await inMenu(A,()=>A.getByRole('button',{name:'승인',exact:true}).click());await until(pages[u],s=>s.seats[u]===n-1,'seat');}
  await A.getByRole('button',{name:'홀덤 시작'}).click();await wait(A,h=>h.street==='preflop','preflop');
  check('preflop pocket pairs have no current-hand label',await A.getByTestId('current-hand').count()===0&&await B.getByTestId('current-hand').count()===0);
  check('one current timer per client and server duration is 60s',(await get(A)).turnDurationMs===60000&&await A.getByTestId('turn-timer').count()===1);
  await A.getByRole('button',{name:'팟 상세 정보',exact:true}).click();
  check('live blinds show pending bets without a promised refund',await A.getByTestId('pending-bets').count()===1&&await A.getByText(/반환 확정|현재 미콜/).count()===0);
  await A.getByRole('button',{name:'팟 상세 정보 닫기'}).click();
  // 7-5 PLAY-02: the BB (C) owes nothing before the shove, so a reservation then would be check-only and cancelled by the
  // all-in. C reserves the unconditional call after the shove, while B is still to act (same result: C calls the all-in).
  await act(A,'allIn');await wait(B,h=>h.legal!==null,'B turn');
  await C.getByRole('button',{name:'콜 예약',exact:true}).click();await C.waitForFunction(()=>window.e2e.room.room.preAction?.action==='call'&&!window.e2e.room.room.preAction.checkOnly);
  check('partial all-in keeps equity hidden and opponents private',await A.getByTestId('all-in-equity').count()===0&&(await get(B)).players.filter(p=>p.id!==(a.playerId)).some(p=>p.cards===null));
  const bTimer=await B.getByTestId('turn-timer').getAttribute('aria-label');check('timer moved to B with fresh server deadline',/60초/.test(bTimer),bTimer);
  await act(B,'call');await wait(A,h=>!!h.runout,'reserved C call');
  check('reserved call clears every action timer',await A.getByTestId('turn-timer').count()===0&&await B.getByTestId('turn-timer').count()===0&&await C.getByTestId('turn-timer').count()===0);
  check('all-in reveals only after betting closes',(await get(A)).players.every(p=>p.revealed&&p.cards.length===2));
  check('runout header excludes confirmed refund',/POT\s+4,000/.test(await A.getByRole('button',{name:'팟 상세 정보',exact:true}).innerText()));
  await A.getByRole('button',{name:'팟 상세 정보',exact:true}).click();
  check('server main and side pot, eligibility and unmatched return shown',await A.getByText('메인팟 · 3,000',{exact:true}).count()===1&&await A.getByText('사이드팟 1 · 1,000',{exact:true}).count()===1&&await A.getByText(/베팅 종료 · 반환 확정.*500/).count()===1);
  await A.getByRole('button',{name:'팟 상세 정보 닫기'}).click();
  await A.getByRole('button',{name:'칩과 BB 표시 전환'}).click();await A.getByRole('button',{name:'팟 상세 정보',exact:true}).click();
  check('pot detail applies existing BB preference',await A.getByText('메인팟 · 150 BB',{exact:true}).count()===1&&await A.getByText('사이드팟 1 · 50 BB',{exact:true}).count()===1);
  await A.getByRole('button',{name:'팟 상세 정보 닫기'}).click();
  await wait(A,h=>h.board.length>=3,'flop');await A.getByTestId('current-hand').waitFor();
  check('flop current hand visible below hero cards',/현재 · 원 페어/.test(await A.getByTestId('current-hand').innerText()));
  await wait(A,h=>h.board.length===4,'turn');
  await A.getByRole('button',{name:'올인 승률 상세',exact:true}).click();await A.getByText(/전수 계산 · 42개 보드/).waitFor();
  check('turn exact equity includes per-pot win, tie and expected share',await A.getByText(/전수 계산 · 42개 보드/).count()===1&&await A.getByText(/무승부.*지분/).count()>=1);
  await A.getByRole('button',{name:'올인 승률 상세 닫기'}).click();
  const squeeze=await wait(A,h=>h.runout?.phase==='squeezing','squeeze');
  for(const p of Object.values(pages)){const id=await p.evaluate(()=>window.e2e.room.playerId);if(id===squeeze.runout.playerId)await p.evaluate(id=>window.e2e.revealRiver(id),squeeze.id);}
  await wait(A,h=>h.board.length===5,'river');await A.getByRole('button',{name:'올인 승률 상세',exact:true}).click();await A.getByText('전수 계산 · 1개 보드',{exact:true}).waitFor();
  check('river replaces previous street equity with exact one-board result',await A.getByText('전수 계산 · 1개 보드',{exact:true}).count()===1);
  await A.getByRole('button',{name:'올인 승률 상세 닫기'}).click();
  const done=await wait(A,h=>h.street==='complete','complete');
  check('completed hand hides equity',await A.getByTestId('all-in-equity').count()===0);
  check('two different sidepot winners and chip conservation',done.payouts.length===2&&done.players.reduce((s,p)=>s+p.stack,0)===4500&&done.refunds[0].amount===500);
  // 6-4-6: no separate button; the per-winner five is in the pot details sheet (the table marks the five itself).
  check('no separate winning-five button',await A.getByRole('button',{name:'승리 카드 5장 보기'}).count()===0);
  await A.getByRole('button',{name:'팟 상세 정보',exact:true}).click();
  check('each pot winner has exactly five emphasized cards and two unused cards',await A.getByTestId('winning-five').count()===2&&await A.getByTestId('winning-card').count()===10&&await A.getByTestId('unused-card').count()===4);
  await A.getByTestId('winning-card').last().scrollIntoViewIfNeeded();
  check('last winner cards remain reachable by scrolling',await A.getByTestId('winning-card').last().isVisible());
  await A.screenshot({path:path.join(out,'winning-five.png')});
  check('settled refund is separate and not counted twice',await A.getByText('A · 반환 25 BB · 팟에서 제외',{exact:true}).count()===1);
  await A.screenshot({path:path.join(out,'pot-details.png')});await A.getByRole('button',{name:'팟 상세 정보 닫기'}).click();
  await wait(A,h=>h.id!==done.id&&h.street==='preflop','next hand');
  check('new hand clears previous rank, equity and the winning-five marks',await A.getByTestId('current-hand').count()===0&&await A.getByTestId('all-in-equity').count()===0&&await A.getByTestId('win-card').count()===0&&await A.getByTestId('win-dim').count()===0);
  // 7-5 PLAY-02: C (SB, owes 10) reserves the unconditional call; A (BB, owes nothing) now gets a check reservation.
  await C.getByRole('button',{name:'콜 예약',exact:true}).click();await C.waitForFunction(()=>window.e2e.room.room.preAction?.action==='call'&&!window.e2e.room.room.preAction.checkOnly);
  await A.getByRole('button',{name:'체크 예약',exact:true}).click();await A.waitForFunction(()=>window.e2e.room.room.preAction?.checkOnly===true);
  await act(B,'call');await wait(A,h=>h.street==='flop','two consecutive reserved actions');
  check('consecutive reservations leave one timer on the final actor only',await A.getByTestId('turn-timer').count()===1&&await A.getByTestId('turn-timer').evaluate(n=>n.closest('[data-testid="web-seat"]')?.getAttribute('aria-label'))==='C 자리');
  check('reservations consumed through the street change',await A.evaluate(()=>window.e2e.room.room.preAction===null)&&await C.evaluate(()=>window.e2e.room.room.preAction===null));
  await wait(C,h=>h.legal!==null,'C flop turn');await act(C,'check');await wait(A,h=>h.legal!==null,'A flop turn');await act(A,'fold');
  await wait(A,h=>h.players.find(p=>p.id===a.playerId).folded,'fold acknowledged');await A.getByTestId('current-hand').waitFor({state:'hidden'});
  check('fold hides own rank but preserves own private cards',await A.getByTestId('current-hand').count()===0&&(await get(A)).players.find(p=>p.id===a.playerId).cards.length===2);
  await wait(B,h=>h.legal!==null,'B flop turn');await act(B,'allIn');await wait(C,h=>h.legal!==null,'C response');await act(C,'call');await wait(A,h=>!!h.runout,'folded viewer runout');
  check('folded viewer can still see public all-in equity',await A.getByTestId('all-in-equity').count()===1&&await A.getByTestId('current-hand').count()===0);
  check('no console/page errors',errors.length===0,errors);check('no non-local requests',[...hosts].every(h=>h===new URL(srv.origin).host),[...hosts]);
  fs.writeFileSync(path.join(out,'report.json'),JSON.stringify({checks,browser:browser.version()},null,2));console.log('INFORMATION E2E PASSED '+checks.length);
 }catch(error){fs.writeFileSync(path.join(out,'report.json'),JSON.stringify({checks,error:String(error),errors},null,2));await pages.A?.screenshot({path:path.join(out,'failure.png')}).catch(()=>{});console.error(error);process.exitCode=1;}
 finally{await browser.close();srv.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
