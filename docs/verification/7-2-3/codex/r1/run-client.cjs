const {spawnSync}=require('node:child_process');
const fs=require('node:fs'),path=require('node:path');
const cwd=path.join(__dirname,'after');
const cases=[
 ['A1','../before',[]],['B1','.',[]],['B2','.',[]],['A2','../before',[]],
 ['debug','.', ['--log-storage','friends-table.diagnostics.debug=1']],
 ['timing-before','../before',['--log-storage','friends-table.diagnostics.game-timing=1']],
 ['timing-after','.', ['--log-storage','friends-table.diagnostics.game-timing=1']],
 ['both','.', ['--log-storage','friends-table.diagnostics.game-timing=1','--log-storage','friends-table.diagnostics.debug=1']],
];
for(const [label,src,extra] of cases){
 const only=label.startsWith('timing')?'disconnected6':label==='both'?'game6-active':'game6-active,disconnected6';
 const r=spawnSync(process.execPath,['scripts/measure-client-render.cjs','--logs','--label','codex-'+label,'--src',src,'--reps','1','--seconds',label.startsWith('timing')?'30':'15','--only',only,...extra],{cwd,encoding:'utf8',timeout:180000});
 fs.writeFileSync(path.join(__dirname,'client-'+label+'.log'),r.stdout+r.stderr);console.log(label,r.status,(r.stdout+r.stderr).slice(-500));
 if(r.status!==0)break;
}
