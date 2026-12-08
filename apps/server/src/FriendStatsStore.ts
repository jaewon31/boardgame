import { DatabaseSync } from 'node:sqlite';
import { netChipsWire } from '@boardgame/shared';
import { mkdirSync, chmodSync } from 'node:fs';
import { dirname } from 'node:path';
export interface AccountResult {accountId:string;netChips:number;won:boolean}
/**
 * FT-BUG-027 (R711-03): a lifetime net total is summed exactly (BigInt). Within the safe integer range it is
 * sent as `netChips` exactly as before; beyond it a JSON number cannot hold it, so `netChipsText` carries the
 * exact decimal and `netChips` is left out (never rounded).
 */
export interface StatsLine {wins:number;netChips?:number;netChipsText?:string}
export interface FriendStats {hands:number;mine:StatsLine;friend:StatsLine}
/** Exact chip total as the wire form described on FriendStats. */
export function chipLine(wins:number,net:bigint):StatsLine{
  return {wins,...netChipsWire(net)};
}
/** Rows per partial SQL sum: each stored result is a safe integer, so 1,000 of them stay inside SQLite's 64-bit SUM. */
const SUM_CHUNK=1000;
/**
 * R711-R2-04: the partial-sum group of a rowid, floor(rowid / SUM_CHUNK). SQLite's integer division truncates
 * toward zero, so rowid/1000 alone would put -999..999 (1,999 rowids) into group 0; flooring keeps every group
 * at exactly SUM_CHUNK consecutive rowids whatever their sign (no overflow: rowid+1 only for negative rowids).
 */
export const SUM_GROUP=`CASE WHEN a.rowid>=0 THEN a.rowid/${SUM_CHUNK} ELSE (a.rowid+1)/${SUM_CHUNK}-1 END`;
/** R711-R2-01: a hand already recorded with a different result. Never ignored: the caller stops the room. */
export class StatsConflictError extends Error {
  readonly code='STATS_CONFLICT';
  constructor(){super('A different result is already recorded for this hand');this.name='StatsConflictError';}
}
export class FriendStatsStore {
  private db:DatabaseSync;
  constructor(path:string){
    mkdirSync(dirname(path),{recursive:true,mode:0o700});this.db=new DatabaseSync(path);
    try{if(path!==':memory:')chmodSync(path,0o600);this.db.exec(`PRAGMA busy_timeout=1000; PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS recorded_hands(id TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS account_results(hand_id TEXT NOT NULL REFERENCES recorded_hands(id),account_id TEXT NOT NULL,net_chips INTEGER NOT NULL,won INTEGER NOT NULL CHECK(won IN(0,1)),PRIMARY KEY(hand_id,account_id));
      CREATE INDEX IF NOT EXISTS result_account ON account_results(account_id,hand_id);`);
    }catch(error){this.db.close();throw error;}
  }
  record(handId:string,players:AccountResult[]){
    if(players.length<2)return;
    if(new Set(players.map(p=>p.accountId)).size!==players.length||players.some(p=>!Number.isSafeInteger(p.netChips)))throw new Error('Invalid account result');
    this.db.exec('BEGIN IMMEDIATE');
    try{
      const inserted=this.db.prepare('INSERT INTO recorded_hands(id) VALUES(?) ON CONFLICT DO NOTHING').run(handId);
      if(inserted.changes){
        const insert=this.db.prepare('INSERT INTO account_results(hand_id,account_id,net_chips,won) VALUES(?,?,?,?)');
        for(const p of players)insert.run(handId,p.accountId,p.netChips,p.won?1:0);
      }else{
        // R711-R2-01: one hand has one result. The same result again (a retry after a crash) changes nothing;
        // a different one is a conflict, never silently dropped.
        const stored=this.db.prepare('SELECT account_id,net_chips,won FROM account_results WHERE hand_id=? ORDER BY account_id').all(handId)
          .map(r=>`${String(r.account_id)}|${String(r.net_chips)}|${Number(r.won)}`);
        const given=[...players].sort((x,y)=>x.accountId<y.accountId?-1:x.accountId>y.accountId?1:0).map(p=>`${p.accountId}|${p.netChips}|${p.won?1:0}`);
        if(stored.length!==given.length||stored.some((row,i)=>row!==given[i]))throw new StatsConflictError();
      }
      this.db.exec('COMMIT');
    }catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  compare(me:string,friend:string):FriendStats{
    // Partial sums of at most SUM_CHUNK rows each (SQLite SUM raises on 64-bit overflow), read as BigInt and added exactly.
    const query=this.db.prepare(`SELECT count(*) hands,sum(a.won) my_wins,sum(a.net_chips) my_chips,sum(b.won) friend_wins,sum(b.net_chips) friend_chips
      FROM account_results a JOIN account_results b ON a.hand_id=b.hand_id WHERE a.account_id=? AND b.account_id=? GROUP BY ${SUM_GROUP}`);
    query.setReadBigInts(true);
    let hands=0n,myWins=0n,myChips=0n,friendWins=0n,friendChips=0n;
    for(const r of query.iterate(me,friend) as Iterable<Record<string,bigint>>){hands+=r.hands;myWins+=r.my_wins;myChips+=r.my_chips;friendWins+=r.friend_wins;friendChips+=r.friend_chips;}
    return {hands:Number(hands),mine:chipLine(Number(myWins),myChips),friend:chipLine(Number(friendWins),friendChips)};
  }
  close(){this.db.close();}
}

