const fs=require('fs'),path=require('path'),{spawnSync}=require('child_process');
const root=path.join(__dirname,'latest'),hook='apps/mobile/src/hooks/useGameAudio.ts',pool='apps/mobile/src/services/audioPlayers.ts',scheduler='apps/mobile/src/services/audioScheduler.ts';
const cases=[
 ['prepare omitted',hook,'if (needed && sounding) pool.prepare();','if (false) pool.prepare();'],
 ['pool cache ignored',pool,'let player = this.players.get(sound);','let player = undefined;'],
 ['account cleanup omitted',hook,'    pool.release();\n  }, [pool, scheduler, accountId]);','    /* fault: omitted */\n  }, [pool, scheduler, accountId]);'],
 ['timer never restarts',scheduler,'this.ticker = null;\n    this.timer?.stop(handle);','this.ticker = handle;\n    this.timer?.stop(handle);'],
 ['timer never stops',scheduler,'this.timer?.stop(handle);','/* fault: timer left running */'],
];
const rows=[];for(const [name,file,from,to]of cases){const p=path.join(root,file),original=fs.readFileSync(p,'utf8'),normalized=original.replace(/\r\n/g,'\n');if(!normalized.includes(from))throw Error('missing pattern '+name);try{fs.writeFileSync(p,normalized.replace(from,to));const r=spawnSync(process.execPath,['--test','apps/mobile/test/audio-init.test.cjs','apps/mobile/test/audio-hook.test.cjs','apps/mobile/test/render-clock.test.cjs'],{cwd:root,encoding:'utf8'});fs.writeFileSync(path.join(__dirname,'logs','mutation-'+rows.length+'.txt'),r.stdout+r.stderr);rows.push({name,exit:r.status,failures:(r.stdout+r.stderr).split('\n').filter(x=>/^[✖]|^ℹ (tests|pass|fail)/.test(x))});}finally{fs.writeFileSync(p,original)}}fs.writeFileSync(path.join(__dirname,'logs/independent-mutations.json'),JSON.stringify(rows,null,2));console.log(JSON.stringify(rows,null,2));
