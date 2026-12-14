const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'../../..');
const ts=require(require.resolve('typescript',{paths:[root]}));

// Execute the actual hook and scheduler; only React/native/storage boundaries are stubbed.
function harness(saved=null){
  // 8-1: the UI click player (ui-click.wav) is kept apart (uiPlayers); `players` stays the game players, in order.
  const slots=[],players=[],uiPlayers=[],subscriptions=new Set(),timers=new Set(),writes=[],later=[];
  let time=0;
  let cursor=0,dirty=false,effects=[],result,hand=null,connected=true;
  const same=(a,b)=>a&&b&&a.length===b.length&&a.every((v,i)=>Object.is(v,b[i]));
  const react={
    useState(initial){const i=cursor++;slots[i]??={value:typeof initial==='function'?initial():initial};return [slots[i].value,value=>{const next=typeof value==='function'?value(slots[i].value):value;if(!Object.is(next,slots[i].value)){slots[i].value=next;dirty=true;}}];},
    useRef(value){const i=cursor++;slots[i]??={current:value};return slots[i];},
    useMemo(fn,deps){const i=cursor++;if(!slots[i]||!same(slots[i].deps,deps))slots[i]={value:fn(),deps};return slots[i].value;},
    useEffect(fn,deps){const i=cursor++;if(!slots[i]||!same(slots[i].deps,deps)){const prior=slots[i];slots[i]={deps,cleanup:prior?.cleanup};effects.push(()=>{prior?.cleanup?.();slots[i].cleanup=fn();});}},
  };
  react.useLayoutEffect=react.useEffect;
  const native={Platform:{OS:'web'},AppState:{currentState:'active',addEventListener(_event,fn){subscriptions.add(fn);return {remove(){subscriptions.delete(fn);}};}}};
  // 7-2-2: players come from createAudioPlayer (created when a room is entered); same stub player as before.
  const audio={setAudioModeAsync:async()=>{},createAudioPlayer(source){return (()=>{
    const listeners=new Set();
    const p={source,isLoaded:true,ended:false,volume:0,plays:0,pauses:0,seek:null,
      get currentStatus(){return {isLoaded:this.isLoaded||this.ended};},
      pause(){this.pauses++;},seekTo(){return (this.seek?.()??Promise.resolve()).then(()=>{this.isLoaded=true;this.ended=false;});},play(){this.plays++;},
      addListener(_event,fn){listeners.add(fn);return {remove(){listeners.delete(fn);}};},
      finish(){this.isLoaded=false;this.ended=true;for(const fn of [...listeners])fn({didJustFinish:true});},
      release(){this.released=true;},
    };(String(source).endsWith('/ui-click.wav')?uiPlayers:players).push(p);return p;
  })();}};
  const file=path.join(root,'apps/mobile/src/hooks/useGameAudio.ts');
  const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const exports={};
  // R722-02: staged player creation (one per task) runs on flush; players are tagged with their sound by the real pool.
  const Pool=require(path.join(root,'apps/mobile/src/services/audioPlayers.ts'));
  class TaggedPool extends Pool.AudioPlayerPool{constructor(create,options){super(sound=>Object.assign(create(sound),{sound}),options);}}
  vm.runInNewContext(code,{exports,performance:{now:()=>time},Date,Promise,setInterval(fn){timers.add(fn);return fn;},clearInterval(fn){timers.delete(fn);},
    setTimeout(fn){const t={fn};later.push(t);return t;},clearTimeout(t){if(t)t.fn=null;},require(id){
    if(id==='../services/audioPlayers')return {...Pool,AudioPlayerPool:TaggedPool};
    if(id==='react')return react;if(id==='react-native')return native;if(id==='expo-audio')return audio;
    if(id==='../services/settingsStorage')return {getItemAsync:async()=>saved,setItemAsync:async(_key,value)=>{writes.push(JSON.parse(value));}};
    if(id.endsWith('.wav'))return id;
    if(id.startsWith('../services/'))return require(path.join(root,'apps/mobile/src/services',id.split('/').at(-1)+'.ts'));
    throw Error(id);
  }},{filename:file});
  function render(){let limit=0;do{dirty=false;cursor=0;effects=[];result=exports.useGameAudio(hand,'a',connected,undefined,true);effects.forEach(fn=>fn());if(++limit>20)throw Error('Render loop');}while(dirty);return result;}
  async function flush(){for(let i=0;i<10;i++){await Promise.resolve();if(dirty)render();while(later.length){const t=later.shift();t.fn?.();}if(dirty)render();}}
  // Index = the historical one-player-per-sound declaration order the assertions below use.
  const HISTORICAL=['deal','check','call','bet','raise','fold','flopReveal','turnReveal','riverReveal','potCollect','victory','myTurn','warning','shuffle','allIn','cardShow'];
  render();
  return {get players(){return [...players].sort((a,b)=>HISTORICAL.indexOf(a.sound)-HISTORICAL.indexOf(b.sound));},uiPlayers,writes,render,flush,get audio(){return result;},setHand(value){hand=value;render();},
    connect(value){connected=value;render();},tick(ms=400){time+=ms;timers.forEach(fn=>fn());render();},
    get now(){return time;},
    appState(value,renderNow=true){native.AppState.currentState=value;subscriptions.forEach(fn=>fn(value));if(renderNow)render();},
    dispose(){slots.forEach(s=>s?.cleanup?.());},
  };
}

test('audio hook loads per-event settings and master mute cancels deferred native play',async()=>{
  const h=harness(JSON.stringify({level:0.5,muted:false,gains:{myTurn:0.2}}));
  await h.flush();assert.equal(h.audio.loaded,true);assert.equal(h.audio.gains.myTurn,0.2);
  let release;h.players[11].seek=()=>new Promise(r=>{release=r;});h.audio.preview();
  h.audio.setMuted(true);release();await h.flush();assert.equal(h.players[11].plays,0);
  assert.equal(h.writes.at(-1).muted,true);h.dispose();
});

test('background and reconnect suppress catch-up cues and cancel pending preview',async()=>{
  const h=harness();await h.flush();
  const base={id:'hand',number:1,revision:0,street:'preflop',board:[],players:[],payouts:[],actorId:'b',deadline:10000,legal:null};
  h.setHand(base);await h.flush();h.players[0].finish();h.tick();
  const previous=h.players.reduce((n,p)=>n+p.plays,0);
  h.appState('background');h.setHand({...base,revision:1,audioAction:{revision:1,kind:'call'}});h.appState('active');await h.flush();
  assert.equal(h.players.reduce((n,p)=>n+p.plays,0),previous);
  h.connect(false);h.setHand({...base,revision:2,audioAction:{revision:2,kind:'raise'}});h.connect(true);await h.flush();
  assert.equal(h.players.reduce((n,p)=>n+p.plays,0),previous);
  let release;h.players[11].seek=()=>new Promise(r=>{release=r;});h.audio.preview();h.appState('background');release();await h.flush();
  assert.equal(h.players[11].plays,0);h.dispose();
});

test('independent event gains persist and apply through the Expo adapter',async()=>{
  const h=harness();await h.flush();h.audio.setSoundGain('call',0.2);await h.flush();
  h.audio.preview('call');await h.flush();assert.ok(Math.abs(h.players[2].volume-0.225)<1e-9);assert.equal(h.players[2].plays,1);
  assert.equal(h.writes.at(-1).gains.call,0.2);
  h.audio.setSoundGain('call',0);await h.flush();assert.equal(h.players[2].volume,0);h.dispose();
});

// 8-1 R1 (C81-01): the same instance the hook was compiled against (the harness requires the service by this path).
const uiSound=require(path.join(root,'apps/mobile/src/services/uiSound.ts'));
const uiPlays=h=>h.uiPlayers.reduce((n,p)=>n+p.plays,0);

test('batched background/foreground events do not leave playback disabled',async()=>{
  const h=harness();await h.flush();
  assert.equal(uiSound.uiClick.active,true,'UI click on before the switch');
  h.appState('background',false);
  assert.equal(uiSound.uiClick.active,false,'background: the click stops at once');
  h.appState('active');
  h.audio.preview();await h.flush();assert.equal(h.players[11].plays,1);
  // C81-01: the UI click is back on after the batched pair, nothing earlier is replayed, and the next press clicks.
  assert.equal(uiSound.uiClick.active,true,'UI click re-enabled after background → active in one batch');
  assert.equal(uiPlays(h),0,'no click restored or played late on return');
  assert.equal(uiSound.playUiClick(),true);assert.equal(uiPlays(h),1,'the next press clicks');
  assert.equal(h.uiPlayers.length,1,'one UI player');h.dispose();
});

test('8-1 R1 C81-01: batched return keeps the click off while master or UI sound is off; batched mute → unmute restores it',async()=>{
  for(const off of ['master','ui']){
    const h=harness();await h.flush();
    if(off==='master')h.audio.setMuted(true);else h.audio.setUiEnabled(false);
    await h.flush();assert.equal(uiSound.uiClick.active,false,off+' off');
    h.appState('background',false);h.appState('active');await h.flush();
    assert.equal(uiSound.uiClick.active,false,off+' off stays off after the return');
    assert.equal(uiSound.playUiClick(),false);assert.equal(uiPlays(h),0,off+' off: silent');
    h.dispose();
  }
  // Off → on inside one batch (no render in between): the switch-on path syncs the gate itself.
  const h=harness();await h.flush();
  h.audio.setMuted(true);assert.equal(uiSound.uiClick.active,false,'mute stops at once');
  h.audio.setMuted(false);await h.flush();
  assert.equal(uiSound.uiClick.active,true,'unmuted in the same batch: click on again');
  h.audio.setUiEnabled(false);h.audio.setUiEnabled(true);await h.flush();
  assert.equal(uiSound.uiClick.active,true,'UI off → on in the same batch: click on again');
  assert.equal(uiSound.playUiClick(),true);assert.equal(uiPlays(h),1);h.dispose();
});

test('every preview resolves the expected independent player and asset, including replay after STATE_ENDED',async()=>{
  const h=harness();await h.flush();h.audio.setPreviewMode(true);await h.flush();
  const mapping=[['deal','deal-user.wav'],['check','check-user.wav'],['call','bet-user.wav'],['bet','bet-user.wav'],['raise','raise-user.wav'],['fold','cards-fold.wav'],['flopReveal','deal-user.wav'],['turnReveal','deal-user.wav'],['riverReveal','deal-user.wav'],['potCollect','pot-collect.wav'],['victory','win.wav'],['myTurn','turn.wav'],['warning','warning.wav'],['shuffle','shuffle-user.wav'],['allIn','allin-user.wav'],['cardShow','deal-user.wav']];
  for(let i=0;i<mapping.length;i++){
    const [sound,file]=mapping[i];assert.ok(h.players[i].source.endsWith('/'+file));
    h.audio.preview(sound);await h.flush();assert.equal(h.players[i].plays,1,sound);
    h.players[i].finish();h.audio.preview(sound);await h.flush();assert.equal(h.players[i].plays,2,sound+' replay');
    h.players[i].finish();
  }
  assert.notEqual(h.players[2],h.players[3]);h.dispose();
});
test('preview is latest-selection-wins and game/connection changes cannot cancel an open audition',async()=>{
  const h=harness();await h.flush();h.audio.setPreviewMode(true);await h.flush();
  let release;h.players[2].seek=()=>new Promise(r=>{release=r;});
  h.audio.preview('call');h.audio.preview('raise');h.audio.preview('fold');await h.flush();
  release();await h.flush();assert.equal(h.players[2].plays,0);assert.equal(h.players[4].plays,0);assert.equal(h.players[5].plays,1);
  const paused=h.players[5].pauses;
  h.setHand({id:'new',number:1,revision:0,street:'preflop',board:[],players:[],payouts:[],actorId:'b',legal:null});
  h.connect(false);await h.flush();assert.equal(h.players[5].pauses,paused);
  h.audio.setPreviewMode(false);await h.flush();assert.ok(h.players[5].pauses>paused);h.dispose();
});
test('real winning hand sends pot and victory through the hook once',async()=>{
  const {HoldemHand}=require(path.join(root,'apps/server/src/holdem/hand.ts'));
  const hand=new HoldemHand([{id:'a',nickname:'A',stack:100},{id:'b',nickname:'B',stack:100}]);
  const h=harness();await h.flush();h.setHand(hand.viewFor('a',true));await h.flush();h.players[0].finish();h.tick();
  hand.depart('b');h.setHand(hand.viewFor('a',true));await h.flush();assert.equal(h.players[5].plays,1);h.players[5].finish();h.tick();await h.flush();
  // 8-2 R2 (UX-M1): the pot sound waits for the table's payout (released by the motion hook), then plays once.
  assert.equal(h.players[9].plays,0,'not before the payout starts');h.tick();await h.flush();assert.equal(h.players[10].plays,0,'victory stays behind the pot');
  // 8-2 R3 (C82-F01): the payout moment is the current page time, as the motion hook reports it (a moment more than
  // PAYOUT_LATE_MS old would be dropped as late).
  h.audio.payoutStarted(hand.viewFor('a',true).id,h.now);await h.flush();assert.equal(h.players[9].plays,1);
  h.players[9].finish();h.tick();await h.flush();assert.equal(h.players[10].plays,1);
  h.setHand(hand.viewFor('a',true));h.tick();await h.flush();assert.equal(h.players[10].plays,1);h.dispose();
});

test('real-game CHECK and CALL use the same correct assets as previews without card fallback',async()=>{
  const h=harness();await h.flush();
  const base={id:'mapping',number:1,revision:0,street:'preflop',board:[],players:[],payouts:[],actorId:'b',legal:null};
  h.setHand(base);await h.flush();h.players[0].finish();h.tick();await h.flush();
  const baseline=h.players.map(p=>p.plays);
  for(const [i,kind] of ['check','call','raise','allIn','check','call'].entries()){
    h.setHand({...base,revision:i+1,audioAction:{revision:i+1,kind:kind==='allIn'?'raise':kind,...(kind==='allIn'?{allIn:true}:{})}});await h.flush();
    const index={check:1,call:2,raise:4,allIn:14}[kind];
    assert.equal(h.players[index].source,'../../assets/audio/'+{check:'check-user.wav',call:'bet-user.wav',raise:'raise-user.wav',allIn:'allin-user.wav'}[kind]);
    baseline[index]++;assert.deepEqual(h.players.map(p=>p.plays),baseline);
    h.players[index].finish();h.tick();await h.flush();
  }
  h.dispose();
});

test('saved master and per-event levels are retained with bounded player compensation',async()=>{
  const h=harness(JSON.stringify({level:.4,muted:false,gains:{check:.3,call:.2}}));await h.flush();
  assert.equal(h.audio.level,.4);assert.equal(h.audio.gains.check,.3);
  h.audio.preview('check');await h.flush();assert.ok(Math.abs(h.players[1].volume-.18)<1e-9);
  h.audio.setLevel(1);h.audio.setSoundGain('check',1);await h.flush();assert.equal(h.players[1].volume,.8);
  h.audio.setMuted(true);await h.flush();assert.equal(h.writes.at(-1).muted,true);h.dispose();
});

test('rapid alternating CHECK/CALL plays each action on its own state and never queues a backlog',async()=>{
  const h=harness();await h.flush();
  const base={id:'rapid',number:1,revision:0,street:'preflop',board:[],players:[],payouts:[],actorId:'b',legal:null};
  h.setHand(base);await h.flush();h.players[0].finish();h.tick();await h.flush();
  const initial=h.players.map(p=>p.plays);
  for(const [i,kind] of ['check','call','check','call'].entries()){
    const next={...base,revision:i+1,audioAction:{revision:i+1,kind}};
    h.setHand(next);h.setHand({...next});await h.flush();
  }
  // Each newer action stopped the previous one; duplicates of a snapshot never replay.
  initial[1]+=2;initial[2]+=2;assert.deepEqual(h.players.map(p=>p.plays),initial);
  for(const index of [1,2,1,2]){h.players[index].finish();h.tick();await h.flush();}
  assert.deepEqual(h.players.map(p=>p.plays),initial,'nothing plays late after the actions are over');
  assert.equal(h.players[6].plays+h.players[7].plays+h.players[8].plays,0,'no extra card voices');
  h.dispose();
});

test('duplicate CHECK snapshots do not overlap and a rapid distinct CHECK restarts the same player',async()=>{
  const h=harness();await h.flush();
  const base={id:'checks',number:1,revision:0,street:'preflop',board:[],players:[],payouts:[],actorId:'b',legal:null};
  h.setHand(base);await h.flush();h.players[0].finish();h.tick();await h.flush();
  const first={...base,revision:1,audioAction:{revision:1,kind:'check'}};
  h.setHand(first);await h.flush();const pauses=h.players[1].pauses;
  h.setHand({...first});await h.flush();assert.equal(h.players[1].plays,1);assert.equal(h.players[1].pauses,pauses,'a duplicate snapshot does not restart CHECK');
  h.setHand({...base,revision:2,audioAction:{revision:2,kind:'check'}});await h.flush();
  assert.equal(h.players[1].plays,2,'a new CHECK restarts the same voice at once instead of waiting');
  h.players[1].finish();h.tick();await h.flush();assert.equal(h.players[1].plays,2);
  assert.equal(h.players[1].source,'../../assets/audio/check-user.wav');assert.equal(h.players[2].plays,0);
  h.dispose();
});

test('rapid CHECK previews cancel stale seek without double-starting the same voice',async()=>{
  const h=harness();await h.flush();h.audio.setPreviewMode(true);await h.flush();
  let release;h.players[1].seek=()=>new Promise(r=>{release=r;});
  h.audio.preview('check');h.audio.preview('check');await h.flush();assert.equal(h.players[1].plays,0);
  h.players[1].seek=null;release();await h.flush();h.tick();await h.flush();
  assert.equal(h.players[1].plays,1);assert.equal(h.players[1].source,'../../assets/audio/check-user.wav');
  h.players[1].finish();h.audio.preview('check');await h.flush();assert.equal(h.players[1].plays,2);
  h.dispose();
});


test('game sound preference gates playback independently of master and survives reload with legacy gains', async () => {
  const h = harness(JSON.stringify({ level: 0.4, muted: false, gains: { call: 0.2 } }));
  await h.flush();
  assert.equal(h.audio.gameEnabled, true);
  let finishSeek;
  h.players[2].seek = () => new Promise(resolve => { finishSeek = resolve; });
  h.audio.preview('call');
  h.audio.setGameEnabled(false);
  finishSeek();
  await h.flush();
  assert.equal(h.players[2].plays, 0);
  h.audio.setMuted(true);
  await h.flush();
  h.audio.setMuted(false);
  await h.flush();
  h.audio.preview('call');
  await h.flush();
  assert.equal(h.players[2].plays, 0);
  const saved = h.writes.at(-1);
  assert.equal(saved.gameEnabled, false);
  assert.equal(saved.muted, false);
  assert.equal(saved.level, 0.4);
  assert.equal(saved.gains.call, 0.2);
  h.dispose();

  const restored = harness(JSON.stringify(saved));
  await restored.flush();
  assert.equal(restored.audio.gameEnabled, false);
  restored.audio.setGameEnabled(true);
  await restored.flush();
  restored.audio.preview('call');
  await restored.flush();
  assert.equal(restored.players[2].plays, 1);
  restored.dispose();
});
