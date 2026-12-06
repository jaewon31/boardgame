// Isolated loopback browser E2E. Reuses the existing fixture bundler and memory server.
const {bundle,startServer,state,until,seatButton,sit,inMenu}=require('./test-seat-e2e.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),out=path.join(root,'.qa-web/capacity-e2e');
const {chromium}=require(process.env.PLAYWRIGHT_PATH || path.join(root,'.qa-web/node_modules/playwright'));
(async()=>{
  fs.mkdirSync(out,{recursive:true});
  const users=Array.from({length:21},(_,i)=>String.fromCharCode(65+i));
  const js=await bundle();
  assert.ok(!/https?:\/\/[^\s"']*(?:supabase\.co|railway\.app|pages\.dev)/i.test(js),'remote service absent from bundle');
  const srv=await startServer(js,users,{turnMs:60000,nextHandMs:60000});
  let browser;const pages=[],errors=[],hosts=new Set(),checks=[];
  const check=(name,ok)=>{assert.ok(ok,name);checks.push(name);};
  try{
    browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH,channel:process.env.CHROME_PATH?undefined:'chrome'});
    for(const u of users){
      const context=await browser.newContext({viewport:{width:390,height:844}});
      await context.route('**/*',route=>{const url=new URL(route.request().url());if(url.protocol==='http:'||url.protocol==='https:'){hosts.add(url.host);if(url.origin!==srv.origin)return route.abort();}return route.continue();});
      const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
      await p.goto(srv.origin+'/?user='+u);await p.waitForFunction(()=>window.e2e);pages.push(p);
    }
    const host=pages[0];
    check('creation defaults to six',await host.getByText('착석 정원 6명 · 입장 최대 20명',{exact:true}).count()===1);
    // 6-5-2 moved the home capacity ± into the room settings sheet (−/＋ steppers); 6-5-6 updates the entry path only,
    // the bounds (2..10), the shown value and the server's selected capacity are checked as before.
    await host.getByRole('button',{name:/^방 설정/}).click();
    const minus=host.getByRole('button',{name:'−',exact:true}),plus=host.getByRole('button',{name:'＋',exact:true});
    for(let n=0;n<4;n++)await minus.click();
    check('capacity lower bound two',await minus.isDisabled()&&await host.getByText('최대 착석 인원 · 2명',{exact:true}).count()===1);
    for(let n=0;n<8;n++)await plus.click();
    check('capacity upper bound ten',await plus.isDisabled()&&await host.getByText('최대 착석 인원 · 10명',{exact:true}).count()===1);
    await host.getByRole('button',{name:'설정 적용'}).click();
    check('home shows the chosen capacity',await host.getByText('착석 정원 10명 · 입장 최대 20명',{exact:true}).count()===1);
    await host.getByRole('button',{name:'우리 방 만들기'}).click();
    const first=await until(host,s=>!!s.code,'create');
    check('server receives selected ten',await host.evaluate(()=>window.e2e.room.room.maxPlayers===10));
    check('ten physical seat buttons',await host.getByRole('button',{name:/^\d+번 자리/}).count()===10);
    await sit(host,10);await until(host,s=>s.seats['방장']===9,'host seat ten');
    for(let i=1;i<21;i++){
      const p=pages[i];await p.evaluate(([code,nickname])=>window.e2e.enter({type:'join',code,nickname}),[first.code,'P'+i]);
      if(i===20){await until(p,s=>!!s.error,'21st denied');check('21st member rejected',!(await state(p)).code);break;}
      await until(p,s=>!!s.code,'join '+i);
      if(i<10){await sit(p,i);await until(host,s=>s.requests.some(r=>r.nickname==='P'+i),'request');await inMenu(host,()=>host.getByRole('button',{name:'승인',exact:true}).click());await until(p,s=>s.seats['P'+i]===i-1,'approved');}
    }
    const full=await state(host);check('20 members and ten unique occupied seats',Object.keys(full.seats).length===20&&new Set(Object.values(full.seats).filter(v=>v!==null)).size===10);
    check('11th player remains spectator',full.seats.P10===null);
    await host.screenshot({path:path.join(out,'lobby-10.png')});
    await host.getByRole('button',{name:'홀덤 시작',exact:true}).click();
    await until(host,s=>s.hand?.players.length===10,'ten player hand');
    check('nine opponents plus local hero',await host.getByTestId('web-seat').count()===9&&await host.getByTestId('web-hero').count()===1);
    const spectator=pages[10];await until(spectator,s=>s.hand?.players.length===10,'spectator hand');
    check('spectator sees ten players',await spectator.getByTestId('web-seat').count()===10);
    for(const [w,h] of [[375,667],[390,844],[1366,768]]){
      await host.setViewportSize({width:w,height:h});
      // 6-3: the table artwork fits the screen and scrolls only when it is too short for ten seats; either way seats must not overlap.
      await host.waitForTimeout(300);
      const geometry=await host.getByTestId('web-seat').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};}));
      const overlap=geometry.some((a,i)=>geometry.slice(i+1).some(b=>a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h));
      if (overlap) { fs.writeFileSync(path.join(out,'overlap.json'),JSON.stringify(geometry,null,2)); await host.screenshot({path:path.join(out,'overlap.png')}); }
      check('no opponent overlap '+w,!overlap);
      await host.getByTestId('web-hero').scrollIntoViewIfNeeded();
      const hero=await host.getByTestId('web-hero').boundingBox();
      check('own cards reachable '+w,hero&&hero.y>=0&&hero.y+hero.height<=h);
      // Seat controls now live in the left menu: the toggle stays on screen and opens them.
      const toggle=await host.getByTestId('side-menu-toggle').boundingBox();
      check('menu reachable '+w,toggle&&toggle.y>=0&&toggle.y+toggle.height<=h);
      await inMenu(host,async()=>check('stand-up in menu '+w,await host.getByRole('button',{name:'자리에서 일어나기',exact:true}).isVisible()));
      await host.screenshot({path:path.join(out,'game-'+w+'.png')});
    }
    await pages[5].reload();const back=await until(pages[5],s=>s.status==='connected'&&s.seats.P5===4,'reload');
    check('reconnect retains seat and ten participants',back.hand.players.length===10);
    const end=Date.now()+30000;
    while(Date.now()<end){const s=await state(host);if(s.hand?.street==='complete')break;const actor=pages.slice(0,10);for(const p of actor){const v=await state(p);if(v.hand?.legal)await p.getByRole('button',{name:/^폴드/}).click();}}
    const done=await until(host,s=>s.hand?.street==='complete','settlement');
    check('ten-player hand settles conserving 20000 room chips',Object.values(done.stacks).reduce((a,b)=>a+b,0)===20000);
    check('loopback only',hosts.size===1&&hosts.has(new URL(srv.origin).host));check('no browser errors',errors.length===0);
    fs.writeFileSync(path.join(out,'report.json'),JSON.stringify({checks,errors,browser:browser.version()},null,2));
    console.log('CAPACITY E2E PASS '+checks.length);
  }catch(e){fs.writeFileSync(path.join(out,'report.json'),JSON.stringify({checks,errors,error:String(e)},null,2));console.error(e);process.exitCode=1;}
  finally{await browser?.close();srv.close();}
})();
