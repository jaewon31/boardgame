import {FriendStatsStore as Old} from '../verify-711-r2/apps/server/src/FriendStatsStore.ts';
import {FriendStatsStore as New} from './apps/server/src/FriendStatsStore.ts';
import {writeFileSync} from 'node:fs';import assert from 'node:assert/strict';
const a=new Old(':memory:'),b=new New(':memory:');
try{const query="SELECT type,name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name";const old=a.db.prepare(query).all(),latest=b.db.prepare(query).all();assert.deepEqual(latest,old);writeFileSync('schema-check.json',JSON.stringify({same:true,schema:latest},null,2));console.log('SQLite schema unchanged');}finally{a.close();b.close();}
