const fs=require('fs'),path=require('path');
const base=__dirname,old=path.join(base,'../audio-722-review');
const source=fs.readFileSync(path.join(base,'fixed/scripts/measure-client-render.cjs'),'utf8');
for(const [label,root]of [['head',path.join(old,'head')],['fixed',path.join(base,'fixed')]]){
 let s=source.slice(0,source.indexOf('if (args.compare) compare('));
 s=s.replace("b.onLoad({ filter: /\\.wav$/ }",`b.onLoad({filter:/useGameAudio\\.tsx?$/}, a=>({contents:fs.readFileSync(a.path,'utf8').replace('pool.prepare(0);', '{(window.__reviewPrep??=[]).push({kind:"request",before:window.__audio?.created,at:performance.now()}); pool.prepare(0); (window.__reviewPrep??=[]).push({kind:"request-return",after:window.__audio?.created,at:performance.now()});}').replace('pool.prepare(FIRST_SOUNDS);','(window.__reviewPrep??=[]).push({kind:"fallback",before:window.__audio?.created,at:performance.now()}); pool.prepare(FIRST_SOUNDS); (window.__reviewPrep??=[]).push({kind:"fallback-return",after:window.__audio?.created,at:performance.now()});'),loader:'ts'}));
      b.onLoad({ filter: /\\.wav$/ }`);
 // Expose only the local fixture's auth events, never a production auth service.
 s=s.replace('const session = id ?', 'let session = id ?').replace('const profile = id ?', 'let profile = id ?');
 s=s.replace('onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } })',`onAuthStateChange: cb => {window.__reviewAuth = next => {session=next?{user:{id:next.accountId},access_token:next.token}:null;if(next){Object.assign(id,next);profile={...profile,nickname_setup_complete:true,friend_code:'REVIEWAB2345',id:next.accountId,display_name:next.name??'reviewB'}}else profile=null;cb('SIGNED_IN',session)};return {data:{subscription:{unsubscribe(){}}}}}`);
 s=s.replace('attempts: 0, injected: 0, joinedAt:', 'attempts: 0, reviewAttempts: [], injected: 0, joinedAt:');
 s=s.replace('a.attempts++;','a.attempts++; a.reviewAttempts.push({src:String(src).split("/").pop(),at:performance.now()});');
 s=s.replace("const errors = [];\n  page.on('pageerror'", "const errors = []; const audioLogs=[]; page.on('console',m=>{try{const v=JSON.parse(m.text());if(v.event==='game_audio')audioLogs.push(v)}catch{}});\n  page.on('pageerror'");
 s=s.replace('return { ctx, page, cdp, errors };','return { ctx, page, cdp, errors, audioLogs };');
 s+=`\nmodule.exports={args,bundle,startServer,openPage,homePage,SCENARIOS,runScenario,playA,Bot,setBundle:v=>BUNDLE=v};\n`;
 fs.writeFileSync(path.join(root,'scripts/review-r2-library.cjs'),s);
}
console.log('local libraries ready');
