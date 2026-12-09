const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.join(__dirname,'after'),work=path.join(root,'.qa-web/codex-r3-mutants');
const cases=[
 ['R3-M1-word','word = bit >>> 5','word = bit >>> 6','R3 exhaustive'],
 ['R3-M2-first','if (!routine && !fresh)','if (!routine)','R3 exhaustive'],
 ['R3-M3-stale','if (detail.stale) {','if (false) {','R3 stale full state isolated debug=false'],
 ['R3-M4-reset','    this.outage = null;','    /* missing reset */','R3 fresh bitset']
];
const results=[];for(const [id,from,to,filter] of cases){const dir=path.join(work,id);for(const p of ['apps/mobile/src','apps/mobile/package.json'])fs.cpSync(path.join(root,p),path.join(dir,p),{recursive:true});fs.mkdirSync(path.join(dir,'apps/server/test'),{recursive:true});fs.copyFileSync(path.join(root,'apps/server/test/codex-r3.test.ts'),path.join(dir,'apps/server/test/codex-r3.test.ts'));const file=path.join(dir,'apps/mobile/src/services/RoomClient.ts'),src=fs.readFileSync(file,'utf8');if(src.split(from).length!==2)throw Error(id);fs.writeFileSync(file,src.replace(from,to));const r=spawnSync(process.execPath,['--test','--test-reporter=tap','--test-name-pattern',filter,'apps/server/test/codex-r3.test.ts'],{cwd:dir,encoding:'utf8',timeout:30000});const log=r.stdout+r.stderr;fs.writeFileSync(path.join(__dirname,id+'.log'),log);results.push({id,exit:r.status,assertionFailure:log.includes('ERR_ASSERTION'),failedTests:[...log.matchAll(/^not ok .*$/gm)].map(m=>m[0])});}
fs.writeFileSync(path.join(__dirname,'mutation-results.json'),JSON.stringify(results,null,2));console.log(results);if(results.some(r=>r.exit!==1||!r.assertionFailure||r.failedTests.length!==1))process.exitCode=1;
