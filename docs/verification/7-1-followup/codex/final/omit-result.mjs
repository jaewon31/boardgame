import {registerHooks} from 'node:module';
registerHooks({load(url,ctx,next){const r=next(url,ctx);if(url.endsWith('/lobby.ts')){const s=String(r.source),from='function recordResult(room: Room): boolean {';if(!s.includes(from))throw Error('missing mutation target');return {...r,source:s.replace(from,from+' return true; // injected missing result copy\n')};}return r;}});
