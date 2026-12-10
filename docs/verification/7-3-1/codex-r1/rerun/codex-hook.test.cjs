const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const ts=require(require.resolve('typescript',{paths:[path.resolve(__dirname,'../../../../..')]})),file=path.resolve(__dirname,'../../../../../apps/mobile/src/hooks/useRoom.ts');
const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function harness(){
 const clients=[],slots=[];let cursor=0,effects=[],response,session={user:{id:'A'},access_token:'fake-A'};
 const same=(a,b)=>a&&b&&a.length===b.length&&a.every((v,i)=>v===b[i]);
 const react={useRef(v){const i=cursor++;return slots[i]??=( {current:v});},useState(v){const i=cursor++;slots[i]??={value:v};return [slots[i].value,x=>slots[i].value=x];},useEffect(fn,deps){const i=cursor++;if(!same(slots[i]?.deps,deps)){const previous=slots[i];slots[i]={deps};effects.push(()=>{previous?.cleanup?.();slots[i].cleanup=fn();});}}};
 class Client {constructor(){clients.push(this);}restore(){}dispose(){this.disposed=true;}}
 const auth={getSession:async()=>({data:{session}}),refreshSession:()=>response()};
 const exports={};vm.runInNewContext(code,{exports,console:{info(){}},require(id){
  if(id==='react')return react;if(id==='@boardgame/shared')return {logRecord:x=>x};if(id==='expo-crypto')return {CryptoDigestAlgorithm:{SHA256:'x'},digestStringAsync:async()=>'fakehash'};
  if(id==='../services/authClient')return {authClient:{auth}};if(id==='../services/sessionStore')return {createSessionStore:()=>({})};if(id==='../services/roomLifecycle')return {watchRoomLifecycle:()=>()=>{}};
  if(id==='../services/RoomClient')return {RoomClient:Client,emptyState:{}};if(id==='../services/roomView')return {roomPhase:()=>'',roomStateForAccount:()=>({})};if(id==='../services/serverUrl')return {getServerUrl:()=>''};throw Error(id);
 }});
 return {render(id='A'){cursor=0;effects=[];exports.useRoom(id);effects.forEach(f=>f());return clients.at(-1);},setResponse(f){response=f;},clients};
}
for(const kind of ['success','null','throw','other-user','missing-token','error'] )test(`actual useRoom refresh boundary: ${kind}`,async()=>{
 const h=harness(),c=h.render();h.setResponse(async()=>{if(kind==='throw')throw Error('fake');return {data:{session:kind==='null'?null:{user:{id:kind==='other-user'?'B':'A'},access_token:kind==='missing-token'?'':'fake'}},error:kind==='error'?{}:null};});
 if(kind==='success')await c.refreshAccessToken();else await assert.rejects(c.refreshAccessToken());
});
for(const next of [null,'B'])test(`actual useRoom: pending refresh after ${next===null?'logout':'account change'} rejected`,async()=>{
 const h=harness(),old=h.render();let release;h.setResponse(()=>new Promise(r=>release=r));const p=old.refreshAccessToken();h.render(next);assert.equal(old.disposed,true);
 release({data:{session:{user:{id:'A'},access_token:'fake'}},error:null});await assert.rejects(p);
});
