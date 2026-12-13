// 7-5 R1 C75-01: client × server compatibility matrix with the REAL old code.
// - Old client: the f6f34f4 ActionBar (rendered from `git show`) decides what its middle button reserves, and the
//   f6f34f4 RoomClient message shape ({ type, handId, street, requestId, action }) carries it.
// - Old server: f6f34f4 apps/server + packages/shared extracted with `git archive` into a temp folder (own ws copy and
//   @boardgame/shared copy), driven through its own test harness. Nothing in the repository is modified.
// - New client / new server: the working tree.
// Usage (repository root): node --test docs/verification/7-5/r1/compat-matrix.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';

const root = process.cwd();
const BASE = 'f6f34f4';
const require = createRequire(path.join(root, 'apps/mobile/package.json'));
const ts = require('typescript');
const { designModules } = require(path.join(root, 'apps/mobile/test/design-stubs.cjs'));

// ---------- old server tree ----------
function oldTree() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-r1-old-'));
  const archive = path.join(dir, 'old.tar');
  const git = spawnSync('git', ['archive', '--output', archive, BASE, 'apps/server/package.json', 'apps/server/src', 'apps/server/test/support', 'packages/shared'], { cwd: root });
  assert.equal(git.status, 0, String(git.stderr));
  const tar = fs.existsSync('C:/Windows/System32/tar.exe') ? 'C:/Windows/System32/tar.exe' : 'tar';
  const x = spawnSync(tar, ['-xf', archive, '-C', dir]);
  assert.equal(x.status, 0, String(x.stderr));
  // The server's own ws (apps/server/node_modules/ws, v8), as in the repository.
  fs.cpSync(path.join(root, 'apps/server/node_modules/ws'), path.join(dir, 'apps/server/node_modules/ws'), { recursive: true });
  // A junction like the repository's own link: Node strips TypeScript only outside node_modules (resolved real path).
  fs.mkdirSync(path.join(dir, 'node_modules/@boardgame'), { recursive: true });
  fs.symlinkSync(path.join(dir, 'packages/shared'), path.join(dir, 'node_modules/@boardgame/shared'), 'junction');
  return dir;
}
const oldDir = oldTree();
process.on('exit', () => fs.rmSync(oldDir, { recursive: true, force: true }));
const servers = {
  old: await import(pathToFileURL(path.join(oldDir, 'apps/server/test/support/seat-harness.ts')).href),
  new: await import(pathToFileURL(path.join(root, 'apps/server/test/support/seat-harness.ts')).href),
};

// ---------- client ActionBar (old from git, new from the working tree) ----------
const jsx = (type, props) => ({ type, props: props || {} });
function compileSource(source, imports) {
  const exports = {};
  const code = ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(code, { exports, setTimeout, clearTimeout, require(id) {
    if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'Fragment' };
    if (id in imports) return imports[id];
    throw Error('Unexpected import: ' + id);
  } });
  return exports;
}
const betting = compileSource(fs.readFileSync(path.join(root, 'apps/mobile/src/services/betting.ts'), 'utf8'), {});
const react = { useEffect() {}, useRef: v => ({ current: v }), useState: v => [typeof v === 'function' ? v() : v, () => {}] };
const native = { View: 'View', Text: 'Text', Pressable: 'Pressable', StyleSheet: { create: x => x }, Platform: { OS: 'web' } };
const imports = { react, 'react-native': native, '../services/betting': betting, ...designModules };
const bars = {
  old: compileSource(spawnSync('git', ['show', `${BASE}:apps/mobile/src/components/ActionBar.tsx`], { cwd: root, encoding: 'utf8' }).stdout, imports).ActionBar,
  new: compileSource(fs.readFileSync(path.join(root, 'apps/mobile/src/components/ActionBar.tsx'), 'utf8'), imports).ActionBar,
};
const text = n => n == null || typeof n === 'boolean' ? '' : Array.isArray(n) ? n.map(text).join('') : typeof n === 'object' ? text(n.props.children) : String(n);
function middleButton(client, hand, playerId, room) {
  const nodes = []; const visit = n => { if (n == null || typeof n !== 'object') return; if (Array.isArray(n)) return n.forEach(visit); if (typeof n.type === 'function') return visit(n.type(n.props)); nodes.push(n); visit(n.props.children); };
  const sent = [];
  // Same wiring as each version's GameScreen: the new one passes the server capability flags from the snapshot.
  const flags = client === 'new' ? { checkReservation: !!room.checkReservation, callAnyReservation: !!room.callAnyReservation } : {};
  visit(jsx(bars[client], { hand, playerId, connected: true, inBB: false, preAction: null, onAct() {}, onOpenRaise() {}, onPreAction: a => sent.push(a), ...flags }));
  const buttons = nodes.filter(n => typeof n.props?.onPress === 'function' && /예약/.test(n.props.accessibilityLabel ?? ''));
  const middle = buttons.find(n => !/폴드/.test(n.props.accessibilityLabel));
  if (!middle.props.disabled) middle.props.onPress();
  return { label: middle.props.accessibilityLabel, disabled: !!middle.props.disabled, sent: sent[0] ?? null };
}
/** f6f34f4 RoomClient.preAction message (the new RoomClient sends the same shape). */
const message = (hand, action) => ({ type: 'preAction', handId: hand.id, street: hand.street, requestId: randomUUID(), action });

// ---------- one heads-up table per run: host 2,000 (button, acts first), guest = big blind 1,000 ----------
async function headsUp(t, server) {
  const app = await servers[server].setup(t);
  const { host, hostId, guests: [{ peer, id }] } = await servers[server].table(app);
  host.send({ type: 'requestRebuy', amount: 1000 });
  await host.room(r => r.players.find(p => p.id === hostId).stack === 2000);
  host.send({ type: 'startHand', previousHandId: null });
  const room = await peer.room(r => !!r.holdem && r.holdem.street === 'preflop');
  return { host, peer, bbId: id, room };
}
const bbOf = (room, id) => room.holdem.players.find(p => p.id === id);
const results = [];

for (const client of ['old', 'new']) for (const server of ['old', 'new']) {
  test(`${client} client × ${server} server: BB chose the middle reservation with nothing owed; the opponent's all-in reaches the server first`, async t => {
    const { host, peer, bbId, room } = await headsUp(t, server);
    const pick = middleButton(client, room.holdem, bbId, room);             // what this client's button sends now (owed 0)
    host.send({ type: 'act', handId: room.holdem.id, revision: room.holdem.revision, action: 'allIn' });
    const facing = await host.room(r => r.holdem?.actorId === bbId && r.holdem.revision > room.holdem.revision);
    let outcome;
    if (pick.sent === null) outcome = 'no request (button unavailable)';
    else {
      peer.send(message(room.holdem, pick.sent));                             // delayed: arrives after the all-in
      // One pending wait per harness peer: the refusal is awaited on the BB's socket, the all-in call on the host's.
      // R1 follow-up (PLAY-02 final policy): a new CHECK refused because chips are owed sends no error at all.
      const reply = await Promise.race([peer.error().then(e => 'refused ' + e.code), host.room(r => !!r.holdem && bbOf(r, bbId).stack === 0).then(() => 'AUTO ALL-IN CALL'),
        new Promise(r => setTimeout(r, 400)).then(() => 'refused silently (no error)')]);
      outcome = reply;
    }
    await new Promise(r => setTimeout(r, 80));
    const last = host.latest();
    const view = last?.holdem && last.holdem.id === facing.holdem.id && last.holdem.revision >= facing.holdem.revision ? last : facing;
    const bb = bbOf(view, bbId);
    results.push({ client, server, button: pick.label + (pick.disabled ? ' (disabled)' : ''), request: pick.sent, outcome, bbTotalBet: bb.totalBet, bbStack: bb.stack });
    if (client === 'old' && server === 'old') assert.equal(outcome, 'AUTO ALL-IN CALL', 'the pre-existing defect of the old pair (C75-01 origin)');
    else assert.notEqual(outcome, 'AUTO ALL-IN CALL', 'never an unchosen all-in call');
    if (server === 'new' && client === 'old') assert.equal(outcome, 'refused PRE_ACTION_INVALID');
    if (server === 'new' && client === 'new') { assert.equal(outcome, 'refused silently (no error)'); assert.equal(peer.latest()?.preAction ?? null, null, 'no reservation shown to the BB'); }
  });
}

for (const server of ['old', 'new']) test(`new client × ${server} server: unconditional call while chips are owed`, async t => {
  const { host, peer, bbId, room } = await headsUp(t, server);
  host.send({ type: 'act', handId: room.holdem.id, revision: room.holdem.revision, action: 'raise', amount: 60 });
  const facing = await peer.room(r => r.holdem?.actorId === bbId && r.holdem.revision > room.holdem.revision);
  // Off turn is needed for a reservation: look at the bar as the host would, then as the BB in its own off-turn moment.
  const offTurn = { ...facing.holdem, actorId: facing.holdem.players.find(p => p.id !== bbId).id, legal: null };
  const pick = middleButton('new', offTurn, bbId, facing);
  results.push({ client: 'new', server, button: pick.label + (pick.disabled ? ' (disabled)' : ''), request: pick.sent, outcome: server === 'old' ? 'button unavailable on an old server (no CALL fallback)' : 'callAny request', bbTotalBet: bbOf(facing, bbId).totalBet, bbStack: bbOf(facing, bbId).stack });
  if (server === 'old') { assert.equal(pick.disabled, true); assert.equal(pick.sent, null); }
  else { assert.equal(pick.disabled, false); assert.equal(pick.sent, 'callAny'); }
});

test('report', () => { console.table(results); });
