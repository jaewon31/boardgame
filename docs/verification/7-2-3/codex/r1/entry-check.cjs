const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
const {pathToFileURL}=require('node:url');
for(const version of ['before','after'])for(const debug of ['0','1']){
 const label=version+'-'+debug,db=path.join(__dirname,'entry-db-'+label);fs.mkdirSync(db,{recursive:true});
 const env={SystemRoot:process.env.SystemRoot,PATH:process.env.PATH,TEMP:process.env.TEMP,HOST:'127.0.0.1',PORT:'39723',NODE_ENV:'test',SUPABASE_URL:'https://fake-independent723.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_FAKE_723',STATE_DB_PATH:path.join(db,'state.sqlite'),STATS_DB_PATH:path.join(db,'stats.sqlite'),DEBUG_LOG:debug};
 const r=spawnSync(process.execPath,['--import',pathToFileURL(path.join(__dirname,'entry-preload.mjs')).href,'apps/server/src/index.ts'],{cwd:path.join(__dirname,version),env,encoding:'utf8',timeout:10000});fs.writeFileSync(path.join(__dirname,'entry-'+label+'.log'),r.stdout+r.stderr);assert.equal(r.status,0,r.stderr);const start=r.stdout.split('\n').filter(Boolean).map(s=>JSON.parse(s)).find(e=>e.event==='server_started');assert.ok(start);assert.equal(start.durable,true);if(version==='after')assert.equal(start.debugLog,debug==='1');console.log(label,'start and SIGTERM graceful exit PASS');
}
