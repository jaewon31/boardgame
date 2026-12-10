import {test} from 'node:test';import assert from 'node:assert/strict';import {once} from 'node:events';
import {createAppServer} from '../src/http.ts';import {attachLobby} from '../src/lobby.ts';import {attachLobby as headLobby} from '../src/lobby.head.ts';
import {Peer,sleep,until} from './support/auth-harness.ts';import {GoTrueClient} from '@supabase/auth-js';
for(const [version,attach] of [['HEAD',headLobby],['working',attachLobby]] as const){
 test(`passive ${version}: silent socket and continuous unavailable exceed 5s, definite denial stops frames`,async t=>{
  let mode='ok';const server=createAppServer(),logs:any[]=[];
  const lobby=attach(server,{autoSeat:true,diagnostic:e=>logs.push(e),authorize:async token=>{
   if(token==='old'&&mode==='unavailable')throw Error('fake RPC unavailable');
   if(token==='old'&&mode==='ended')return null;
   return {accountId:token,sessionId:token};
  }});server.listen(0,'127.0.0.1');await once(server,'listening');
  const url=`ws://127.0.0.1:${(server.address() as any).port}/lobby`,a=new Peer(url,'host'),b=new Peer(url,'old');
  t.after(async()=>{a.socket.terminate();b.socket.terminate();lobby.close();await new Promise(r=>server.close(r));});
  await Promise.all([once(a.socket,'open'),once(b.socket,'open')]);a.send({type:'create',nickname:'host',game:'holdem'});const j:any=await a.next('joined');b.send({type:'join',code:j.room.code,nickname:'old'});await b.next('joined');
  mode='ended';await sleep(5200);let cut=b.frames.length;
  a.send({type:'chat',text:'silent-session-ended-more-than-five-seconds'});await until(()=>b.frames.slice(cut).some(x=>x.message.type==='chat'));
  console.log(JSON.stringify({version,silentAfter5200ms:true}));
  mode='unavailable';for(let n=0;n<3;n++){b.send({type:'ping',id:n});await b.next('error');}
  cut=b.frames.length;a.send({type:'chat',text:'continuous-unavailable'});await until(()=>b.frames.slice(cut).some(x=>x.message.type==='chat'));
  mode='ended';b.send({type:'ping',id:99});await b.closed();cut=b.frames.length;
  a.send({type:'chat',text:'after-definite-denial'});await sleep(50);assert.equal(b.frames.length,cut);
 });
 test(`nonmember ${version}: stale successful currentRoom RPC after latest login takeover`,async t=>{
  let release:any,started=false,delay=false;const server=createAppServer();
  const lobby=attach(server,{autoSeat:true,diagnostic:()=>{},authorize:async token=>{
    if(token==='old'&&delay){started=true;await new Promise<void>(r=>release=r);}
    return {accountId:'account',sessionId:token};
  }});server.listen(0,'127.0.0.1');await once(server,'listening');const url=`ws://127.0.0.1:${(server.address() as any).port}/lobby`;
  const original=new Peer(url,'old'),recovery=new Peer(url,'old'),newest=new Peer(url,'new');
  t.after(async()=>{for(const p of [original,recovery,newest])p.socket.terminate();lobby.close();await new Promise(r=>server.close(r));});
  await Promise.all([original,recovery,newest].map(p=>once(p.socket,'open')));
  original.send({type:'create',nickname:'owner',game:'holdem'});await original.next('joined');delay=true;
  recovery.send({type:'currentRoom'});await until(()=>started);newest.send({type:'currentRoom'});await newest.next('joined');release();await recovery.next('joined');
  assert.equal(await newest.closed(),4003,'baseline observation: stale authorized nonmember can reclaim');
  console.log(JSON.stringify({version,staleNonmemberReclaimed:true}));
 });
}
for(const mode of ['logout','account-switch'] as const)test(`actual installed auth-js: deferred refresh cannot overwrite ${mode}`,async()=>{
 const key='codex-fake-session',values=new Map<string,string>();
 const session=(user:string,refresh:string)=>({user:{id:user},access_token:'fake.'+user,refresh_token:refresh,expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer'});
 const old=session('account-A','refresh-A'),next=session('account-B','refresh-B');values.set(key,JSON.stringify(old));
 let release:any,started=false;const events:any[]=[];
 const auth=new GoTrueClient({url:'http://127.0.0.1:1/auth/v1',storageKey:key,persistSession:true,autoRefreshToken:false,detectSessionInUrl:false,
 storage:{getItem:k=>values.get(k)??null,setItem:(k,v)=>{values.set(k,v);},removeItem:k=>{values.delete(k);}},
 fetch:async(url:any)=>{if(String(url).includes('/token')){started=true;await new Promise<void>(r=>release=r);return new Response(JSON.stringify(session('account-A','rotated-A')),{status:200,headers:{'Content-Type':'application/json'}});}return new Response('{}',{status:200});}
 });
 await auth.initialize();const {data:{subscription}}=auth.onAuthStateChange((e,s)=>{events.push([e,s?.user?.id]);});
 const pending=auth.refreshSession();await until(()=>started);
 if(mode==='logout')await auth.signOut({scope:'local'});else values.set(key,JSON.stringify(next));
 release();const result=await pending;assert.ok(result.error,'stale refresh discarded by SDK');
 assert.equal(values.has(key)?JSON.parse(values.get(key)!).user.id:null,mode==='logout'?null:'account-B');
 assert.ok(!events.some(e=>e[0]==='TOKEN_REFRESHED'&&e[1]==='account-A'));subscription.unsubscribe();auth.stopAutoRefresh();
});

