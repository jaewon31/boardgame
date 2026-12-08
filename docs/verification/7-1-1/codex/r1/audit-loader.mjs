import {registerHooks} from 'node:module';
registerHooks({resolve(specifier,context,next){if(specifier==='@boardgame/shared')return {url:new URL('./packages/shared/src/index.ts',import.meta.url).href,shortCircuit:true};return next(specifier,context);}});
