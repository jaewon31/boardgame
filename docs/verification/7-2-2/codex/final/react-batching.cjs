const fs=require('fs'),path=require('path'),assert=require('assert/strict');
// Reuse the previous independent real React probe, without its old loading/failure matrix.
let reusable=fs.readFileSync(path.join(__dirname,'../audio-722-recheck/react-focus.cjs'),'utf8');
reusable=reusable.slice(0,reusable.indexOf('const hand='));
reusable=reusable.replaceAll('fixed/.qa-web','candidate/.qa-web');
reusable=reusable.replace("accountId:'A'}","accountId:'A',entering:false}").replace('props.inRoom,props.accountId);','props.inRoom,props.accountId,props.entering);');
reusable=reusable.replace('window.unmount=()=>',`window.atomic=ops=>flushSync(()=>{for(const o of ops){if(o.prepare)window.audio.prepareRoom();if(o.props){Object.assign(props,o.props);window.owner=props.accountId}}root.render(<Probe/>)});window.unmount=()=>`);
reusable=reusable.replace("b.onLoad({filter:/\\.wav$/}",`b.onLoad({filter:/useGameAudio\\.tsx?$/},a=>({contents:fs.readFileSync(a.path,'utf8').replace('return { prepareRoom, presentation','window.__entryProbe={pool,request,serial,entering,needed,requests}; return { prepareRoom, presentation'),loader:'ts'}));b.onLoad({filter:/\\.wav$/}`);
reusable+='\nmodule.exports={bundle};';fs.writeFileSync(path.join(__dirname,'react-batching-lib.cjs'),reusable);
const {bundle}=require('./react-batching-lib.cjs'),{chromium}=require('./candidate/.qa-web/node_modules/playwright');
const hand={id:'h1',number:1,revision:0,street:'preflop',board:[],players:[],payouts:[],actorId:'b',deadline:null,legal:null};
(async()=>{const browser=await chromium.launch({headless:true,channel:'chrome'}),rows=[];try{const js=await bundle(path.join(__dirname,'candidate'));
for(const label of ['not-started','start-and-end-same-commit','A-end-B-start-same-commit','room-takes-over','account-switch-pending']){const p=await browser.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.setContent('<div id="root"></div>');await p.evaluate(()=>window.loadMs=0);await p.addScriptTag({content:js});await p.waitForFunction(()=>window.audio?.loaded);const state=()=>p.evaluate(()=>({created:players.length,live:players.filter(x=>!x.released).length,attempts:attempts.length,plays:plays.length,preparing:__entryProbe.pool.preparing,request:__entryProbe.request.current,entering:__entryProbe.entering}));
if(label==='not-started')await p.evaluate(()=>atomic([{prepare:true}]));
if(label==='start-and-end-same-commit')await p.evaluate(()=>atomic([{prepare:true},{props:{entering:true}},{props:{entering:false}}]));
if(label==='A-end-B-start-same-commit')await p.evaluate(()=>atomic([{prepare:true},{props:{entering:true}},{props:{entering:false}},{prepare:true},{props:{entering:true}}]));
if(label==='room-takes-over')await p.evaluate(()=>atomic([{prepare:true},{props:{entering:true}},{props:{entering:false,inRoom:true,connected:true}}]));
if(label==='account-switch-pending')await p.evaluate(()=>atomic([{prepare:true},{props:{entering:true}},{props:{accountId:'B',entering:false,inRoom:false}}]));
const immediate=await state();await p.waitForTimeout(200);const later=await state();
if(['not-started','start-and-end-same-commit','account-switch-pending'].includes(label)){assert.equal(later.created,0);assert.equal(later.preparing,false)}else{assert.equal(later.created,16);assert.equal(later.preparing,false);if(label==='A-end-B-start-same-commit'){assert.equal(immediate.request,2);assert.equal(immediate.entering,true);await p.evaluate(()=>setProps({entering:false,inRoom:true,connected:true}));}await p.evaluate(h=>setProps({hand:h}),hand);await p.waitForTimeout(100);assert.ok((await state()).plays>0)}
await p.evaluate(()=>unmount());await p.waitForTimeout(100);const unmounted=await state();assert.equal(unmounted.live,0);assert.equal(unmounted.preparing,false);assert.equal(errors.length,0);rows.push({label,immediate,later,unmounted,errors});await p.close();}
}finally{await browser.close();fs.writeFileSync(path.join(__dirname,'logs/react-batching.json'),JSON.stringify(rows,null,2))}console.log(rows)} )().catch(e=>{console.error(e);process.exitCode=1});
