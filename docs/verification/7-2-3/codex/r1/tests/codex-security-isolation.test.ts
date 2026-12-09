import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setup,table} from './support/seat-harness.ts';
import {HoldemHand} from '../src/holdem/hand.ts';
import {AudioScheduler} from '../../mobile/src/services/audioScheduler.ts';
import {audioTraceLogger} from '../../mobile/src/services/diagnosticsLog.ts';
const markers=['JWT_FAKE_723','REFRESH_FAKE_723','Authorization_FAKE_723','OTP_FAKE_723','fake723@example.invalid','Nick723','HOLE_FAKE_723','BOARD_FAKE_723','DECK_FAKE_723','PAYLOAD_FAKE_723','SNAPSHOT_FAKE_723'];
for(const debugLog of [false,true])test('security normal malformed and auth failure debug='+debugLog,async t=>{
 const lines:string[]=[];for(const level of ['info','warn','error'] as const)t.mock.method(console,level,(s:any)=>lines.push(String(s)));
 const app=await setup(t,{debugLog,diagnostic:undefined,authorize:async token=>{if(token==='good')return 'account';if(token==='bad')throw Error(markers.join(' '));return null}});
 const a=await app.connect('good');a.send({type:'create',nickname:'Nick723',game:'holdem'});await a.next('joined');
 a.socket.send(JSON.stringify({bad:markers}));await a.next('error');
 a.token='bad';a.send({type:'ping',id:1});await a.next('error');
 const b=await app.connect(markers[0]);b.send({type:'currentRoom'});await b.next('error');
 assert.ok(lines.length>0);for(const marker of markers)assert.ok(!lines.join('\n').includes(marker),marker);
});
test('security residual HEAD risk: room_error forwards injected exception text',async t=>{
 const lines:string[]=[];t.mock.method(console,'error',(s:any)=>lines.push(String(s)));
 const app=await setup(t,{turnMs:30});const game=await table(app);
 const original=HoldemHand.prototype.timeout;
 t.mock.method(HoldemHand.prototype,'timeout',function(){throw Error(markers.join(' '))});
 game.host.send({type:'startHand',previousHandId:null});await game.host.next('error',m=>m.type==='error'&&m.code==='GAME_ERROR',3000);
 const line=lines.find(s=>s.includes('room_error'));assert.ok(line);assert.ok(line.includes(markers[0]),'documents pre-existing raw error.message exposure');
 t.diagnostic('Injected fake JWT marker was present in room_error.errorMessage; this is an unchanged HEAD path.');
});
test('isolation: throwing console and diagnostic serialization do not change game or checkpoint',async t=>{
 let saved=0;const app=await setup(t,{debugLog:true,diagnostic:undefined,store:{load:()=>null,save:()=>{saved++}}});
 const original=JSON.stringify;
 t.mock.method(JSON,'stringify',(value:any,...rest:any[])=>{if(value?.event?.startsWith('ws_'))throw Error('serializer');return (original as any)(value,...rest)});
 t.mock.method(console,'info',()=>{throw Error('console')});
 const game=await table(app);game.host.send({type:'startHand',previousHandId:null});const room=await game.host.room(r=>!!r.holdem);assert.ok(room.holdem);assert.ok(saved>0);
 game.host.send({type:'ping',id:42});await game.host.next('pong');
});
for(const debug of [false,true])test('isolation actual audio scheduler output exceptions debug='+debug,async t=>{
 let plays=0,errors=0,fail:(()=>void)|undefined;
 for(const level of ['info','warn'] as const)t.mock.method(console,level,()=>{throw Error('output')});
 const player={isLoaded:true,volume:1,pause(){},seekTo:async()=>{},play(){plays++}};
 const scheduler=new AudioScheduler({player:()=>player,onEnd:(_s,_end,failed)=>{fail=failed;return ()=>{}},gain:()=>1,error:()=>errors++,trace:audioTraceLogger(debug)},()=>0);
 scheduler.setEnabled(true);scheduler.enqueue([{id:'h:1:check',sound:'check'}]);await Promise.resolve();await Promise.resolve();
 assert.equal(plays,1);assert.doesNotThrow(()=>fail!());assert.equal(errors,1);assert.equal(scheduler.busy,false);scheduler.dispose();
});
