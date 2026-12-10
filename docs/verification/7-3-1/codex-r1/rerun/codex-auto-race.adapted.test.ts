import {test} from 'node:test';import assert from 'node:assert/strict';
import {setup,identity,until,sleep} from '../../../../../apps/server/test/support/auth-harness.ts';
test('ADAPTED P1 automatic 4004 recovery: stale verified join must not evict latest device',async t=>{
 const host=identity(1),old=identity(2,100),newer=identity(2,200);let stage='normal',rpcStarted=false,releaseRpc:any,releaseRefresh:any;
 const app=await setup(t,{autoSeat:true,authorize:async token=>{
  if(token===host.token)return {accountId:host.account,sessionId:host.session};
  if(token===newer.token)return {accountId:newer.account,sessionId:newer.session};
  if(token!==old.token)return {rejected:'invalid'};
  if(stage==='reject'){stage='refreshing';return {rejected:'invalid'};}
  if(stage==='defer-recovery'){
   // RPC has already verified old login while it was current. Delay only delivery of that successful answer.
   const verified={accountId:old.account,sessionId:old.session};rpcStarted=true;await new Promise<void>(r=>releaseRpc=r);return verified;
  }
  if(stage==='newest')return {rejected:'session_ended'};
  return {accountId:old.account,sessionId:old.session};
 }});
 const a=await app.connect(host);a.send({type:'create',nickname:'host',game:'holdem'});const j:any=await a.next('joined');
 const c=app.client(old,{heartbeatMs:100,heartbeatTimeoutMs:1000,retryMs:20});let refreshCount=0;
 c.c.refreshAccessToken=async()=>{refreshCount++;await new Promise<void>(r=>releaseRefresh=r);};
 c.c.enter({type:'join',code:j.room.code,nickname:'old'});await until(()=>c.state?.status==='connected');
 stage='reject';await until(()=>refreshCount===1);stage='defer-recovery';releaseRefresh();await until(()=>rpcStarted);
 stage='newest';const n=await app.connect(newer);n.send({type:'currentRoom'});await n.next('joined');
 releaseRpc();await until(()=>n.closeCode!==undefined||c.state?.status==='connected'||c.state?.status==='error'); // ADAPTED: the fixed outcome (old recovery ends) also ends the waitawait sleep(20);
 console.log(JSON.stringify({refreshCount,newestCloseCode:n.closeCode,oldRecoveryStatus:c.state?.status}));
 assert.equal(n.closeCode,undefined,'latest device must not be closed by stale successful automatic recovery');
});
