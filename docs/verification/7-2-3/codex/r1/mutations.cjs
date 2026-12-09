const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.join(__dirname,'after'),work=path.join(root,'.qa-web/codex-mutations');
const cases=[
 ['C1-gate','apps/server/src/lobby.ts',"if (debugLog) diagnostic(socket, 'ws_message_enqueued'","diagnostic(socket, 'ws_message_enqueued'",'diagnostic-log-level.test.ts','server default: no per-request'],
 ['C2-serialization','apps/mobile/src/services/diagnosticsLog.ts',"return (phase, sound) => { if (phase === 'error')", "return (phase, sound) => { JSON.stringify({event:'game_audio',phase,sound}); if (phase === 'error')",'diagnostic-log-level.test.ts','audio trace:'],
 ['C3-dedupe','apps/mobile/src/services/cardPresentation.ts','if (key !== this.restored) {','if (true) {','diagnostic-log-level.test.ts','client_board_restore: an identical'],
 ['C4-reset','apps/mobile/src/services/RoomClient.ts','this.outage = null;','/* deliberately retain old outage */','codex-independent.test.ts','exact suppressed event count'],
 ['C5-error','apps/server/src/lobby.ts','(options.roomError ?? (e => console.error(JSON.stringify(e))))(entry);','/* omitted error log */','chip-limits.test.ts',''],
 ['C6-secret','apps/server/src/lobby.ts',"diagnostic(socket, 'ws_authenticated', {command: input.type});","diagnostic(socket, 'ws_authenticated', {command: input.type,reason:String(token)});",'diagnostic-log-level.test.ts','server default: no per-request'],
];
const results=[];
for(const [id,file,from,to,test,filter] of cases){
 const dir=path.join(work,id);fs.mkdirSync(dir,{recursive:true});
 for(const p of ['apps/server/src','apps/server/test','apps/server/package.json','apps/mobile/src','apps/mobile/package.json'])fs.cpSync(path.join(root,p),path.join(dir,p),{recursive:true});
 fs.cpSync(path.join(root,'apps/server/node_modules/ws'),path.join(dir,'apps/server/node_modules/ws'),{recursive:true});
 const filename=path.join(dir,file),text=fs.readFileSync(filename,'utf8');if(text.split(from).length!==2)throw Error('pattern '+id);fs.writeFileSync(filename,text.replace(from,to));
 const run=spawnSync(process.execPath,['--test','--test-reporter=tap',...(filter?['--test-name-pattern',filter]:[]),'apps/server/test/'+test],{cwd:dir,encoding:'utf8',timeout:60000});
 const log=run.stdout+run.stderr;fs.writeFileSync(path.join(__dirname,id+'.log'),log);
 const result={id,exit:run.status,assertionFailure:log.includes('ERR_ASSERTION'),failedTests:[...log.matchAll(/^not ok .*$/gm)].map(m=>m[0])};results.push(result);console.log(JSON.stringify(result));
}
fs.writeFileSync(path.join(__dirname,'mutation-results.json'),JSON.stringify(results,null,2));
