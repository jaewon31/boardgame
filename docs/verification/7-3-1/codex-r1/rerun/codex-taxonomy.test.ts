import {test} from 'node:test';import assert from 'node:assert/strict';import {outageCause,OUTAGE_CAUSE_WORDS} from '../../../../../apps/mobile/src/services/RoomClient.ts';
test('exhaustive taxonomy: all 1184 bits, every 32-bit boundary, no collision',()=>{
 const bits=new Set<number>(),words=new Uint32Array(37);
 const add=(event:string,detail:any)=>{for(const level of ['debug','info','warn','error']){const bit=outageCause(event,detail,level);assert.ok(bit>=0&&bit<1184);assert.ok(!bits.has(bit));bits.add(bit);const word=bit>>>5,mask=1<<(bit&31);assert.equal(words[word]&mask,0);words[word]|=mask;assert.notEqual(words[word]&mask,0);}};
 for(const e of ['client_connect','client_open','client_server_connection','client_cleanup','client_retry_scheduled'])add(e,{});
 const failures=['timeout','dns','tls','refused','reset','closed','unknown','OTHER'];
 for(const failureCategory of failures)add('client_socket_error',{failureCategory});
 for(const reason of ['remote_close','join_timeout','server_retryable_error','auth_or_send_failed','send_failed','socket_not_open','leave_timeout','settings_timeout','ping_send_timeout','pong_timeout','retry_requested','connection_lost','new_attempt','reset','OTHER'])for(const e of ['client_timeout','client_connection_lost'])add(e,{reason});
 for(const code of [1000,1001,1005,1006,1008,1011,1013,4001,4003,4004,9999]){
  for(const reason of ['empty','redacted','Server busy','Too many connections','Join timeout','Too many pending requests','Request failed','Rate limit','Authentication unavailable','Account session expired','Left room','Account replaced','Session replaced','Authentication required','OTHER'])add('client_close',{code,reason});
  for(const failureCategory of failures)add('client_close',{code,failureCategory});
 }
 assert.equal(OUTAGE_CAUSE_WORDS,37);assert.equal(bits.size,1184);assert.ok(words.every(v=>v===0xffffffff));console.log('taxonomy: 1184/1184 bits, 37/37 full words');
});
