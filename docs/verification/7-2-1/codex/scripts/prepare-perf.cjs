const fs=require('node:fs');let s=fs.readFileSync('current/scripts/measure-client-render.cjs','utf8');
function edit(a,b){if(!s.includes(a))throw Error('target missing: '+a);s=s.replace(a,b)}
edit("const lobby = attachLobby(server, { allowedOrigins: [origin], diagnostic: () => {}, autoSeat: true, ...timing,", "const throughput={actions:0,hands:0};\n  const lobby = attachLobby(server, { allowedOrigins: [origin], diagnostic: () => {}, autoSeat: true, ...timing, gameTiming:e=>{if(e.event==='game_action_applied' && e.command==='act')throughput.actions++}, faultHook:p=>{if(p==='hand_settled')throughput.hands++},");
edit('return { origin, identities, close:', 'return { origin, identities, throughput, close:');
edit('const result = await sample(p, seconds,', 'const throughputBefore={...c.srv.throughput};\n    const result = await sample(p, seconds,');
edit('return { scenario: name, screen:', 'result.processedActions=c.srv.throughput.actions-throughputBefore.actions;result.completedHands=c.srv.throughput.hands-throughputBefore.hands;\n    return { scenario: name, screen:');
edit("['home', 'lobby', 'game6-static', 'game6-active'].filter", "['game6-active'].filter");
edit('for (const name of names) { const r', "for (const name of names.filter(n=>n!=='game6-active')) { const r");
for(const variant of ['current','head'])fs.writeFileSync(variant+'/scripts/measure-audit.cjs',s);
