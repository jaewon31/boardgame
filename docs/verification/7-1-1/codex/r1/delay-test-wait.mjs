const original=globalThis.setTimeout;
globalThis.setTimeout=(fn,ms,...args)=>original(fn,ms===220?800:ms,...args);
