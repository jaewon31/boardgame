globalThis.fetch=async()=>{throw Error('External access blocked by independent verification')};
const write=process.stdout.write.bind(process.stdout);
process.stdout.write=function(chunk,...rest){if(String(chunk).includes('server_started'))setTimeout(()=>process.emit('SIGTERM'),150);return write(chunk,...rest)};
