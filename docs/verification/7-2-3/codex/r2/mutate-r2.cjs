const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.join(__dirname,'after'),work=path.join(root,'.qa-web/codex-r2-mutants');
const cases=[
 ['R2-M1-terminal',"    if (terminal) this.endOutage(terminal);",'','C01 terminal cancel:'],
 ['R2-M2-first-cause','if (!routine && !fresh) { outage.suppressed++; return; }','if (!routine) { outage.suppressed++; return; }','C02 a new TLS failure'],
 ['R2-M3-reuse','    this.outage = null;','    /* retained old outage */','C01 cancel → refresh:'],
 ['R2-M4-stale',"      if (generation !== this.generation) return;\n      clearTimeout(this.timeout);\n      if(event.code===4003)","      clearTimeout(this.timeout);\n      if(event.code===4003)",'C01 race:'],
];
const results=[];
for(const [id,from,to,filter] of cases){const dir=path.join(work,id);
 for(const p of ['apps/server/src','apps/server/test','apps/server/package.json','apps/mobile/src','apps/mobile/package.json'])fs.cpSync(path.join(root,p),path.join(dir,p),{recursive:true});
 fs.cpSync(path.join(root,'apps/server/node_modules/ws'),path.join(dir,'apps/server/node_modules/ws'),{recursive:true});
 const file=path.join(dir,'apps/mobile/src/services/RoomClient.ts'),src=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');if(src.split(from).length!==2)throw Error('pattern '+id);fs.writeFileSync(file,src.replace(from,to));
 const r=spawnSync(process.execPath,['--test','--test-reporter=tap','--test-name-pattern',filter,'apps/server/test/diagnostic-outage-lifecycle.test.ts'],{cwd:dir,encoding:'utf8',timeout:30000});
 const log=r.stdout+r.stderr;fs.writeFileSync(path.join(__dirname,id+'.log'),log);const res={id,exit:r.status,assertionFailure:log.includes('ERR_ASSERTION'),failedTests:[...log.matchAll(/^not ok .*$/gm)].map(m=>m[0])};results.push(res);console.log(JSON.stringify(res));
}fs.writeFileSync(path.join(__dirname,'mutation-results.json'),JSON.stringify(results,null,2));
