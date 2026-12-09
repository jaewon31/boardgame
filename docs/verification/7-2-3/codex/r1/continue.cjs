const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.join(__dirname,'after');
function run(label,args,cwd=root){const r=spawnSync(process.execPath,args,{cwd,encoding:'utf8',timeout:600000});fs.writeFileSync(path.join(__dirname,label+'.log'),r.stdout+r.stderr);console.log(label,r.status,(r.stdout+r.stderr).slice(-900));}
(async()=>{
 const dir=path.join(root,'.qa-web/logs-723');
 while(!fs.existsSync(dir)||!fs.readdirSync(dir).some(f=>f.startsWith('server-codex-independent-')&&f.endsWith('.json')))await new Promise(r=>setTimeout(r,1000));
 run('independent',['--test','apps/server/test/codex-independent.test.ts','apps/server/test/codex-security-isolation.test.ts','apps/mobile/test/codex-audio.test.cjs']);
 let src=fs.readFileSync(path.join(root,'apps/server/test/codex-security-isolation.test.ts'),'utf8').replace(/^import .*AudioScheduler.*\r?\n/m,'').replace(/^import .*audioTraceLogger.*\r?\n/m,'');
 fs.writeFileSync(path.join(__dirname,'before/apps/server/test/codex-security-isolation.test.ts'),src);
 run('head-security',['--test','--test-name-pattern','residual HEAD risk|raw native exception','apps/server/test/codex-security-isolation.test.ts','apps/mobile/test/codex-audio.test.cjs'],path.join(__dirname,'before'));
 run('mutations',['mutations.cjs'],__dirname);
 run('client-runs',['run-client.cjs'],__dirname);
 run('server-debug',['scripts/measure-server-logs.cjs','--label','codex-debug','--versions','debug=.','--order','A','--seconds','15','--only','game6-active','--env','debug:DEBUG_LOG=1']);
})();
