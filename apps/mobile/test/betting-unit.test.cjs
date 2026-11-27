const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createBettingUnitStore,BETTING_UNIT_KEY}=require('../src/services/bettingUnit.ts');
const {browserStorage,validBrowserSettings}=require('../src/services/browserStorage.ts');
const memory=()=>{const values=new Map();return {values,getItemAsync:async k=>values.get(k)??null,setItemAsync:async(k,v)=>{values.set(k,v);}};};

test('unit preference restores on remount/new process store, defaults to chips for absent/invalid data',async()=>{
 const storage=memory();
 for(const raw of [undefined,'invalid','true','BB','1','{"inBB":true}']){
  if(raw===undefined)storage.values.delete(BETTING_UNIT_KEY);else storage.values.set(BETTING_UNIT_KEY,raw);
  const unit=createBettingUnitStore(storage);await unit.load();assert.equal(unit.get(),false);
 }
 const first=createBettingUnitStore(storage);await first.load();first.set(true);await first.flushed();
 const reopened=createBettingUnitStore(storage);await reopened.load();assert.equal(reopened.get(),true);
 reopened.set(false);await reopened.flushed();const anotherRoom=createBettingUnitStore(storage);await anotherRoom.load();assert.equal(anotherRoom.get(),false);
});

test('late native storage read cannot overwrite a newer user selection',async()=>{
 let resolve;const writes=[];const unit=createBettingUnitStore({getItemAsync:()=>new Promise(r=>resolve=r),setItemAsync:async(k,v)=>writes.push([k,v])});
 const loaded=unit.load();unit.set(true);resolve('chips');await loaded;await unit.flushed();
 assert.equal(unit.get(),true);assert.deepEqual(writes,[[BETTING_UNIT_KEY,'bb']]);
});

test('rapid toggles serialize native writes and subscribers survive room transitions',async()=>{
 const storage=memory(),saved=[];
 const unit=createBettingUnitStore({...storage,setItemAsync:async(k,v)=>{await new Promise(r=>setTimeout(r,v==='bb'?15:1));saved.push(v);storage.values.set(k,v);}});
 let notified=0;const unsubscribe=unit.subscribe(()=>notified++);
 await unit.load();unit.set(true);unit.set(false);unit.set(true);unsubscribe();await unit.flushed();
 assert.deepEqual(saved,['bb','chips','bb']);assert.equal(storage.values.get(BETTING_UNIT_KEY),'bb');assert.equal(notified,4);assert.equal(unit.get(),true);
});

test('storage denial falls back safely and does not reject or reset the in-memory choice',async()=>{
 const unit=createBettingUnitStore({getItemAsync:async()=>{throw Error('denied');},setItemAsync:async()=>{throw Error('denied');}});
 await unit.load();assert.equal(unit.get(),false);unit.set(true);await unit.flushed();assert.equal(unit.get(),true);
});

test('web adapter validates the isolated unit key and preserves unrelated audio/auth values',async()=>{
 const map=new Map([['friends-table.settings.v1.table-audio','audio'],['auth','secret-test-only']]);
 const adapter=browserStorage(()=>({getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}),'friends-table.settings.v1.',validBrowserSettings);
 const storage={getItemAsync:adapter.getItem,setItemAsync:adapter.setItem};
 const unit=createBettingUnitStore(storage);await unit.load();unit.set(true);await unit.flushed();
 assert.equal(map.get('friends-table.settings.v1.table-betting-unit'),'bb');assert.equal(map.get('friends-table.settings.v1.table-audio'),'audio');assert.equal(map.get('auth'),'secret-test-only');
 const reload=createBettingUnitStore(storage);await reload.load();assert.equal(reload.get(),true);
 assert.equal(validBrowserSettings(BETTING_UNIT_KEY,'chips'),true);assert.equal(validBrowserSettings(BETTING_UNIT_KEY,'true'),false);
 map.set('friends-table.settings.v1.table-betting-unit','broken');const bad=createBettingUnitStore(storage);await bad.load();assert.equal(bad.get(),false);
});
