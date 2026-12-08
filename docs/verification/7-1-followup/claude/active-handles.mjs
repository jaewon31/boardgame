process.on('exit',()=>{const h=process.getActiveResourcesInfo().filter(x=>x!=='TTYWrap');console.error('ACTIVE_AT_EXIT '+JSON.stringify(h));});
