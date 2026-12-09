// R722-01~03 real React probe. Extends the Codex review script react-races.cjs (same expo-audio mock: a player is
// "loaded" loadMs after its creation; the same production React DOM bundle of the real useGameAudio, scheduler,
// SoundEvents and CardPresentation) to the requested conditions and to three source trees:
//   node react-races-r722.cjs <out.json> head=<dir> prev=<dir> now=<dir>
// head = HEAD cc40c81 (players created at app start), prev = first 7-2-2 round (Codex FAIL), now = R722 fix.
// Timeline per condition: app start, 1 s at home, [entry request, `lead` ms], room shown, `gap` ms, first snapshot.
// `prepareRoom` exists only in `now`; in head/prev the request step does nothing (as in their App).
// Records every play() (sound file, ms after its snapshot), created players, creation attempts, live players,
// pageerrors and what remains after unmount. A record, not an assertion suite.
const fs = require('fs'), path = require('path');
const repo = path.resolve(__dirname, '../../../..');
const { build } = require(path.join(repo, '.qa-web/node_modules/esbuild'));
const { chromium } = require(path.join(repo, '.qa-web/node_modules/playwright'));
const [out, ...specs] = process.argv.slice(2);
const versions = specs.map(s => s.split('=')).map(([name, dir]) => ({ name, dir: path.resolve(dir) }));

const audio = `import {useMemo,useEffect} from 'react';
export const setAudioModeAsync=async()=>{};
export function createAudioPlayer(source){
 window.attempts++;
 if(window.failing(source)){window.injected++;throw Error('injected create failure');}
 const born=performance.now(), listeners=new Set();
 const p={source,born,released:false,volume:1,get isLoaded(){return performance.now()-born>=window.loadMs},get currentStatus(){return {isLoaded:this.isLoaded}},pause(){},seekTo:async()=>{},play(){window.plays.push({source,at:performance.now(),afterRelease:this.released});setTimeout(()=>{for(const f of listeners)f({didJustFinish:true})},40)},addListener(_,fn){listeners.add(fn);return {remove(){listeners.delete(fn)}}},release(){this.released=true},get listeners(){return listeners.size}};
 window.players.push(p); return p;
}
export function useAudioPlayer(source){const p=useMemo(()=>createAudioPlayer(source),[]);useEffect(()=>()=>p.release(),[p]);return p;}`;
async function bundle(root) {
  return (await build({ stdin: { contents: `import React from 'react';import{createRoot}from'react-dom/client';import{flushSync}from'react-dom';import{useGameAudio}from './apps/mobile/src/hooks/useGameAudio';
window.players=[];window.plays=[];window.attempts=0;window.injected=0;window.failing=()=>false;
let props={hand:null,connected:false,inRoom:false,accountId:'A'};const root=createRoot(document.getElementById('root'));
function Probe(){window.audio=useGameAudio(props.hand,'a',props.connected,undefined,props.inRoom,props.accountId);return null}
window.setProps=p=>{Object.assign(props,p);flushSync(()=>root.render(<Probe/>))};window.unmount=()=>flushSync(()=>root.unmount());window.setProps({});`,
    resolveDir: root, loader: 'jsx' }, bundle: true, write: false, platform: 'browser', define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [{ name: 'controlled-player', setup(b) {
    b.onResolve({ filter: /^(expo-audio|react-native)$|settingsStorage$/ }, a => ({ path: a.path, namespace: 'mock' }));
    b.onLoad({ filter: /.*/, namespace: 'mock' }, a => ({ resolveDir: root, contents: a.path === 'expo-audio' ? audio : a.path === 'react-native'
      ? `export const AppState={currentState:'active',addEventListener:()=>({remove(){}})};` : `export const getItemAsync=async()=>null;export const setItemAsync=async()=>{};` }));
    b.onLoad({ filter: /\.wav$/ }, a => ({ contents: `module.exports=${JSON.stringify(path.basename(a.path))}`, loader: 'js' }));
  } }] })).outputFiles[0].text;
}
const hand = (revision = 0, kind, id = 'h1') => ({ id, number: 1, revision, street: 'preflop', board: [], players: [], payouts: [], actorId: 'b', deadline: null, legal: null,
  ...(kind ? { audioAction: { revision, kind } } : {}) });

// [label, loadMs, request lead ms (null = no request), gap room->first snapshot ms, extra steps]
const COLD = [];
for (const load of [300, 480, 510, 800]) COLD.push([`cold-${load} (immediate start, no lead)`, load, null, 10]);
for (const lead of [150, 300, 400]) COLD.push([`request-lead-${lead} load-800`, 800, lead, 10]);
COLD.push(['request-lead-150 load-300', 300, 150, 10]);
COLD.push(['prepared-800 (waiting room 950 ms)', 800, null, 950]);
COLD.push(['request-lead-150 + waiting room 3000 ms, load-800 (normal start)', 800, 150, 3000]);

async function page(browser, js, loadMs) {
  const p = await browser.newPage(); const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.setContent('<div id="root"></div>');
  await p.evaluate(l => { window.loadMs = l; }, loadMs);
  await p.addScriptTag({ content: js });
  await p.waitForTimeout(1000);                      // home
  return { p, errors };
}
const state = p => p.evaluate(() => ({ created: players.length, attempts, injected, live: players.filter(x => !x.released).length,
  plays: plays.map(x => ({ source: x.source, ms: +(x.at - (window.eventAt ?? 0)).toFixed(1), afterRelease: x.afterRelease })) }));
async function finish(p, errors, row) {
  await p.evaluate(() => window.unmount());
  row.afterUnmount = await p.evaluate(() => ({ live: players.filter(x => !x.released).length, listeners: players.reduce((s, x) => s + x.listeners, 0) }));
  const a = await p.evaluate(() => attempts); await p.waitForTimeout(600);
  row.afterUnmount.attemptsAfter = (await p.evaluate(() => attempts)) - a;
  row.errors = errors; await p.close(); return row;
}
const snapshot = (p, h) => p.evaluate(h => { window.eventAt = performance.now(); window.setProps({ hand: h }); }, h);

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' }); const rows = [];
  try {
    for (const { name: version, dir } of versions) {
      const js = await bundle(dir);
      for (const [label, loadMs, lead, gap] of COLD) {
        const { p, errors } = await page(browser, js, loadMs);
        if (lead !== null) { await p.evaluate(() => window.audio.prepareRoom?.()); await p.waitForTimeout(lead); }
        await p.evaluate(() => window.setProps({ connected: true, inRoom: true })); await p.waitForTimeout(gap);
        await snapshot(p, hand()); await p.waitForTimeout(1000);
        rows.push(await finish(p, errors, { version, label, loadMs, lead, gap, ...(await state(p)) }));
      }
      // Muted at home, entry and first hand muted, then the sound is switched on and the next action arrives.
      { const { p, errors } = await page(browser, js, 300);
        await p.evaluate(() => window.audio.setMuted(true)); await p.waitForTimeout(50);
        await p.evaluate(() => window.audio.prepareRoom?.()); await p.waitForTimeout(150);
        await p.evaluate(() => window.setProps({ connected: true, inRoom: true })); await p.waitForTimeout(10);
        await snapshot(p, hand()); await p.waitForTimeout(500);
        const mutedCreated = await p.evaluate(() => players.length);
        await p.evaluate(() => window.audio.setMuted(false)); await p.waitForTimeout(50);
        await snapshot(p, hand(1, 'check')); await p.waitForTimeout(1000);
        rows.push(await finish(p, errors, { version, label: 'muted entry, unmute, next action after 50 ms (load-300)', mutedCreated, ...(await state(p)) })); }
      // Joining a hand in progress / reconnect: the restored snapshot is silent; the next action after 100 ms or 1 s.
      for (const [label, connectedAtEntry, wait] of [['mid-hand join, next action +100 ms (load-800)', true, 100], ['mid-hand join, next action +1000 ms (load-800)', true, 1000],
        ['reconnect into a running hand, next action +100 ms (load-800)', false, 100]]) {
        const { p, errors } = await page(browser, js, 800);
        await p.evaluate(c => window.setProps({ connected: c, inRoom: true, hand: { id: 'h1', number: 1, revision: 3, street: 'flop', board: [], players: [], payouts: [], actorId: 'b', deadline: null, legal: null } }), connectedAtEntry);
        if (!connectedAtEntry) { await p.waitForTimeout(10); await p.evaluate(() => window.setProps({ connected: true })); }
        await p.waitForTimeout(wait);
        await snapshot(p, { ...hand(4, 'check'), street: 'flop' }); await p.waitForTimeout(1000);
        rows.push(await finish(p, errors, { version, label, ...(await state(p)) }));
      }
      // R722-01 creation failures from the room entry on (load 0). Actions every 500 ms afterwards.
      const FAIL = [
        ['17 consecutive failures (Codex repro)', 'window.n=17;window.failing=()=>window.n-->0'],
        ['transient: every creation fails for 300 ms', 'window.t=performance.now()+300;window.failing=()=>performance.now()<window.t'],
        ['one file permanently (deal-user.wav: deal, reveals, card show)', "window.failing=s=>s==='deal-user.wav'"],
        ['all permanently, lifted after 8 s', 'window.t=performance.now()+8000;window.failing=()=>performance.now()<window.t'],
      ];
      for (const [label, code] of FAIL) {
        const { p, errors } = await page(browser, js, 0);
        await p.evaluate(c => { (0, eval)(c); window.setProps({ connected: true, inRoom: true }); }, code);
        await p.waitForTimeout(10); await snapshot(p, hand());
        const marks = [];
        for (let r = 1; r <= 40; r++) { await p.waitForTimeout(500); await snapshot(p, hand(r, r % 2 ? 'check' : 'call')); if (r === 2 || r === 15 || r === 40) marks.push({ at: r * 500, ...(await state(p)) }); }
        await p.waitForTimeout(600);
        const s = await state(p);
        rows.push(await finish(p, errors, { version, label, marks: marks.map(m => ({ at: m.at, attempts: m.attempts, created: m.created, plays: m.plays.length })),
          created: s.created, attempts: s.attempts, injected: s.injected, live: s.live, playsBySource: s.plays.reduce((o, x) => (o[x.source] = (o[x.source] ?? 0) + 1, o), {}),
          playsAfterLift: s.plays.filter(x => x.source !== 'deal-user.wav').length }));
      }
      // Failures during logout and unmount.
      { const { p, errors } = await page(browser, js, 0);
        await p.evaluate(() => { window.failing = () => true; window.setProps({ connected: true, inRoom: true }); });
        await snapshot(p, hand()); await p.waitForTimeout(300);
        await p.evaluate(() => window.setProps({ accountId: null, inRoom: false, connected: false, hand: null }));
        const at = await p.evaluate(() => attempts); await p.waitForTimeout(3000);
        const after = await p.evaluate(() => attempts);
        await p.evaluate(() => { window.failing = () => false; window.setProps({ accountId: 'B', connected: true, inRoom: true }); }); await p.waitForTimeout(100);
        rows.push(await finish(p, errors, { version, label: 'failing creation, then logout; next account', attemptsAfterLogout: after - at, ...(await state(p)) })); }
      { const { p, errors } = await page(browser, js, 0);
        await p.evaluate(() => { window.failing = () => true; window.setProps({ connected: true, inRoom: true }); });
        await snapshot(p, hand()); await p.waitForTimeout(100);
        rows.push(await finish(p, errors, { version, label: 'failing creation, then unmount', ...(await state(p)) })); }
    }
  } finally {
    await browser.close();
    fs.writeFileSync(out, JSON.stringify(rows, null, 2));
  }
  for (const r of rows) console.log(r.version.padEnd(5), r.label.padEnd(66), JSON.stringify({ created: r.created, attempts: r.attempts, live: r.live,
    plays: r.playsBySource ?? r.plays?.map(x => `${x.source.replace('.wav', '')}@${x.ms}`), errors: r.errors.length, unmount: r.afterUnmount, ...(r.marks ? { marks: r.marks } : {}),
    ...(r.attemptsAfterLogout !== undefined ? { attemptsAfterLogout: r.attemptsAfterLogout } : {}), ...(r.mutedCreated !== undefined ? { mutedCreated: r.mutedCreated } : {}) }));
})().catch(e => { console.error(e); process.exitCode = 1; });
