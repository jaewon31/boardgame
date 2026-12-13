const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const { designModules } = require('./design-stubs.cjs');
const root=path.resolve(__dirname,'../../..'),ts=require(require.resolve('typescript',{paths:[root]}));
function compile(file,require){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require,performance:{now:()=>100}});return exports;}
const jsx=(type,props)=>({type,props:props||{}});
test('rendered table gives all players identical hole motion and hides pending board faces',()=>{
 const {PokerTable}=compile('apps/mobile/src/components/PokerTable.tsx',id=>{
  if(id==='react/jsx-runtime')return {jsx,jsxs:jsx};
  if(id==='react-native')return {Platform:{OS:'android'},View:'View',Text:'Text',Pressable:'Pressable',Image:'Image',ScrollView:'ScrollView',StyleSheet:{create:v=>v}};
  if(id in designModules)return designModules[id];
  if(id==='./GameInformation')return require('./game-information-harness.cjs').components;
  if(id==='../services/gameInformation')return require('./game-information-harness.cjs').info;
  if(id==='./PokerCards')return {PlayingCard:'PlayingCard'};
  if(id==='./PokerChip')return {ChipStack:'ChipStack'};
  if(id==='../services/betting')return {chipLabel:v=>String(v)};
  // FT-FEAT-008 physical-seat helpers; this room has no seatCount, so the dealt-player table is drawn.
  if(id==='../services/participation')return {canPickSeat:()=>false,handRunning:()=>false,legacySeats:()=>true,viewerSeat:()=>null};
  if(id==='../services/tableLayout')return {};
  if(id==='./TableSeat')return {TableSeat:'TableSeat',seatInfo:()=>({})};
  if(id==='../services/handStatus')return compile('apps/mobile/src/services/handStatus.ts',()=>{throw Error('no imports');});
  // FT-FEAT-011: real pure helpers; the reaction layer is opaque here.
  if(id==='../services/social')return compile('apps/mobile/src/services/social.ts',()=>{throw Error('no imports');});
  if(id==='./Reactions')return {ReactionLayer:'ReactionLayer',ReactionPicker:'ReactionPicker'};
  // 8-1: the real UI click service (off unless configured: a press only runs the caller's handler).
  if(id==='../services/uiSound')return require('../src/services/uiSound.ts');
  throw Error(id);
 });
 const players=['a','b','c'].map(id=>({id,nickname:id,stack:100,roundBet:0,cards:['As','Kh']}));
 const hand={id:'h',players,payouts:[],board:['2s','3s','4s'],bigBlind:20,smallBlind:10,pot:40};
 const hole={id:'h:hole',startedAt:100,durationMs:360};
 const board={0:{id:'h:board:0',startedAt:100,durationMs:540}};
 const tree=PokerTable({room:{holdem:hand,players:players.map(p=>({...p,connected:true}))},playerId:'a',width:400,height:600,seconds:20,connected:true,onReveal(){},presentation:{handId:'h',hole,boardCount:1,board}});
 const cards=[];function walk(n){if(!n)return;if(Array.isArray(n))return n.forEach(walk);if(typeof n!=='object')return;if(typeof n.type==='function')return walk(n.type(n.props));if(n.type==='PlayingCard')cards.push(n.props);walk(n.props?.children);}walk(tree);
 // 6-3: seat and hero card sizes follow the table geometry; hole cards are the ones carrying a hole motion.
 const holes=cards.filter(p=>p.motion===hole);
 assert.equal(holes.length,6);assert.ok(holes.every(p=>p.motion===hole));assert.ok(holes.every(p=>!('delay' in p)));
 const community=cards.filter(p=>p.motion!==hole);assert.equal(community.length,5);assert.equal(community[0].card,'2s');assert.equal(community[1].card,undefined);assert.equal(community[2].card,undefined);
});
test('PlayingCard runs 360/540ms motion, static restore does not animate, reduced motion stays static',()=>{
 for(const reduced of [false,true]){
  const timings=[],values=[];
  // The real reduce-motion hook (hooks/useReducedMotion, 6-4-5) under the same React/AccessibilityInfo stand-ins.
  const resolve=id=>{
   if(id==='../hooks/useReducedMotion')return compile('apps/mobile/src/hooks/useReducedMotion.ts',resolve);
   if(id==='react/jsx-runtime')return {jsx,jsxs:jsx};
   if(id==='react')return {useRef:v=>({current:v}),useState:()=>[reduced,()=>{}],useEffect:fn=>fn(),useLayoutEffect:fn=>fn()};
   if(id==='./ClassicCard')return {ClassicCardArtwork:'ClassicCardArtwork'};
   if(id==='react-native')return {View:'View',AccessibilityInfo:{isReduceMotionEnabled:async()=>reduced,addEventListener:()=>({remove(){}})},Easing:{out:v=>v,cubic:'cubic'},Animated:{View:'AnimatedView',Value:class{setValue(v){values.push(v);}interpolate(){return 1;}},timing(_v,config){timings.push(config);return {start(){},stop(){}};}}};
   throw Error(id);
  };
  const {PlayingCard}=compile('apps/mobile/src/components/PokerCards.tsx',resolve);
  PlayingCard({card:'As'});assert.equal(timings.length,0);
  PlayingCard({card:'As',motion:{id:'hole',startedAt:100,durationMs:360}});
  PlayingCard({card:'Ks',motion:{id:'board',startedAt:100,durationMs:540}});
  assert.deepEqual(timings.map(t=>t.duration),reduced?[]:[360,540]);
  PlayingCard({card:'Ks',motion:{id:'old',startedAt:-1000,durationMs:540}});
  assert.equal(timings.length,reduced?0:2);
 }
});
