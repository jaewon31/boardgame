const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.join(__dirname,'after'),dir=path.join(root,'.qa-web/argument-probe');
for(const p of ['apps/server/src','apps/server/test','apps/server/package.json','apps/mobile/src','apps/mobile/package.json'])fs.cpSync(path.join(root,p),path.join(dir,p),{recursive:true});
fs.cpSync(path.join(root,'apps/server/node_modules/ws'),path.join(dir,'apps/server/node_modules/ws'),{recursive:true});
for(const [file,from,to] of [
 ['apps/server/src/lobby.ts',"diagnostic(socket, 'ws_message_enqueued', {receiveSequence: sequence, queueDepth: queued}, 'debug')","diagnostic(socket, 'ws_message_enqueued', (()=>{(globalThis as any).__argumentProbe++;throw Error('inactive server argument evaluated')})(), 'debug')"],
 ['apps/mobile/src/services/RoomClient.ts',"this.diagnostic('client_ping_queued', {pingId: this.pendingPing}, 'debug')","this.diagnostic('client_ping_queued', (()=>{(globalThis as any).__argumentProbe++;throw Error('inactive client argument evaluated')})(), 'debug')"],
]){const f=path.join(dir,file),s=fs.readFileSync(f,'utf8');if(s.split(from).length!==2)throw Error('missing pattern');fs.writeFileSync(f,s.replace(from,to));}
const file=path.join(dir,'apps/server/test/diagnostic-log-level.test.ts');fs.appendFileSync(file,"\nimport {after} from 'node:test'; (globalThis as any).__argumentProbe=0; after(()=>assert.equal((globalThis as any).__argumentProbe,0,'disabled arguments never execute'));\n");
const r=spawnSync(process.execPath,['--test','--test-name-pattern','server default: no per-request|client default: on-time','apps/server/test/diagnostic-log-level.test.ts'],{cwd:dir,encoding:'utf8',timeout:30000});fs.writeFileSync(path.join(__dirname,'argument-probe.log'),r.stdout+r.stderr);console.log(r.status,r.stdout+r.stderr);
