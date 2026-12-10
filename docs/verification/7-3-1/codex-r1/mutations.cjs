const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
const root=path.join(__dirname,'copy'),lobby='apps/server/src/lobby.ts',client='apps/mobile/src/services/RoomClient.ts';
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const mutations=[
 ['M1',lobby,"if(stopping || authRefused || socket.readyState!==WebSocket.OPEN || (membership && membership.member.socket!==socket))", "if(stopping || authRefused || socket.readyState!==WebSocket.OPEN)", 'independent race 401','latest membership must survive'],
 ['M2',lobby,'markOffline(room, member, true);\n          const closedAt','remove(room, member);\n          const closedAt','independent default','invalid auth must not remove host'],
 ['M3',lobby,'function markOffline(room: Room, member: Member, confirmed: boolean) {\n    member.socket = undefined;','function markOffline(room: Room, member: Member, confirmed: boolean) {\n    // mutation: retain socket','independent refusal','detached invalid socket'],
 ['M4',client,"&& this.reauth !== 'used'",'&& true','independent one refresh','2 !== 1'],
 ['M5',client,'if (generation !== this.generation || this.disposed || this.replaced) return; // cancelled','if (this.disposed || this.replaced) return; // cancelled','independent cancel','late refresh must not reconnect'],
 ['M6',lobby,/catch \(error\) \{ const reason = error instanceof AuthUnavailableError[^\n]+return; \}/,'catch (error) { accountId=membership?.member.accountId; loginId=membership?.member.loginId; }','independent unavailable','AssertionError'],
];
const results=[];
for(const [id,file,from,to,pattern,expected] of mutations){
 const target=path.join(root,file),original=fs.readFileSync(target,'utf8');
 const normalized=original.replace(/\r\n/g,'\n'),changed=normalized.replace(from,to);
 if(changed===normalized)throw Error(id+' mutation did not apply');
 const diff={id,file,before:hash(original),mutated:hash(changed),from:String(from),to};
 fs.writeFileSync(path.join(__dirname,'evidence',id+'-change.json'),JSON.stringify(diff,null,2));
 try{
 fs.writeFileSync(target,changed);
 const r=cp.spawnSync(process.execPath,['--test','--test-name-pattern='+pattern,'apps/server/test/codex-independent.test.ts'],{cwd:root,encoding:'utf8',timeout:20000});
 const log=(r.stdout||'')+(r.stderr||'');fs.writeFileSync(path.join(__dirname,'evidence',id+'.txt'),log);
 const killed=r.status===1&&log.includes(expected)&&log.includes('AssertionError')&&!log.includes('SyntaxError');
 results.push({...diff,status:r.status,killed,expected});
 }finally{fs.writeFileSync(target,original);}
}
fs.writeFileSync(path.join(__dirname,'evidence','mutations.json'),JSON.stringify(results,null,2));console.log(results.map(r=>({id:r.id,killed:r.killed,status:r.status})));
