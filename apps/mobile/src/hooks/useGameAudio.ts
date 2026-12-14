import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as settingsStorage from '../services/settingsStorage';
import type { HoldemView } from '@boardgame/shared';
import { SoundEvents } from '../services/soundEvents';
import { CardPresentation } from '../services/cardPresentation';
import { AudioScheduler } from '../services/audioScheduler';
import { AudioPlayerPool, FIRST_SOUNDS } from '../services/audioPlayers';
import { boardFrameTracker, gameTiming, handRef } from '../services/gameTiming';
import { audioTraceLogger, debugLog, redactSecrets } from '../services/diagnosticsLog';
import { defaultSoundGains, readSoundGains, DEFAULT_MASTER_LEVEL, playerGain, type GameSound } from '../services/soundCatalog';
import { uiClick, UI_CLICK_GAIN } from '../services/uiSound';

// User-provided replacements; other effects retain their original assets. One player per sound (lanes play independently).
const SOURCES: Record<GameSound, number> = {
  deal: require('../../assets/audio/deal-user.wav'),
  check: require('../../assets/audio/check-user.wav'),
  call: require('../../assets/audio/bet-user.wav'),
  bet: require('../../assets/audio/bet-user.wav'),
  raise: require('../../assets/audio/raise-user.wav'),
  fold: require('../../assets/audio/cards-fold.wav'),
  flopReveal: require('../../assets/audio/deal-user.wav'),
  turnReveal: require('../../assets/audio/deal-user.wav'),
  riverReveal: require('../../assets/audio/deal-user.wav'),
  potCollect: require('../../assets/audio/pot-collect.wav'),
  victory: require('../../assets/audio/win.wav'),
  // Historical filename turn.wav is exclusively the MY TURN notification.
  myTurn: require('../../assets/audio/turn.wav'),
  warning: require('../../assets/audio/warning.wav'),
  shuffle: require('../../assets/audio/shuffle-user.wav'),
  allIn: require('../../assets/audio/allin-user.wav'),
  // FT-UI-026 card show: the existing card sound.
  cardShow: require('../../assets/audio/deal-user.wav'),
};
// 8-1 (FT-ANIM-017): the UI button click (scripts/generate-ui-click.cjs). Its own player, outside the game pool.
const UI_CLICK_SOURCE: number = require('../../assets/audio/ui-click.wav');

/**
 * `inRoom`: the account is in a room (waiting room or game, also while the home screen is shown over it).
 * `accountId`: the signed-in account; a change (logout, another account) releases the players.
 * 7-2-2 (FT-BUG-030): no sound player exists at app start (login, home, friends, records). The 16 players are created
 * for the account's first room with sound on, and then kept: leaving and re-entering a room reuses them, because a
 * re-created player downloads and decodes its asset again (measured on the web: all 16 files, 1.2 MB, per room
 * entry). They are released on an account change and on unmount. A sound requested without its player (a preview
 * outside a room) creates only that player, at once.
 * R722-02/03: preparation starts when the user asks to create or join a room (`prepareRoom`, called by the app with
 * the request; nothing is created at that moment, the first player follows in the next task) so the players load
 * during the request. A room shown without such a request (restored room, reconnect, a hand already in progress) or
 * before the staged creation reached them creates the first-hand sounds (deal, my turn) at once and the rest one per
 * task, never all 16 in one layout effect. Muting, leaving the room, an account change and unmount stop a staged
 * preparation; players already created stay (released only on an account change and unmount).
 * R722-01: a player that cannot be created never reaches React or the game screen (see AudioPlayerPool.get).
 * `entering` (R722-R2-01): an entry request is in flight (the app's room status is connecting/reconnecting). A
 * preparation started by `prepareRoom` belongs to that request: when the request ends without a room (refused code,
 * error, the user's cancel, or a request the room client did not start) the remaining staged creations stop at that
 * moment; players already created stay for the account. A room that appears takes the preparation over (it then
 * stops on leaving, mute, account change or unmount as above). Only the current state is read, so a late reply of
 * an earlier request cannot stop a newer one unless it really ends the request in flight.
 */
/** "Name: message" of a thrown value (also from another realm), at most 160 characters. */
function describeError(error: unknown) {
  const e = error as { name?: unknown; message?: unknown } | null;
  return e && typeof e === 'object' && typeof e.message === 'string' ? redactSecrets(`${String(e.name ?? 'Error')}: ${e.message}`).slice(0, 160) : typeof error;
}
export function useGameAudio(hand: HoldemView | null, playerId: string | null, connected: boolean, nextHandAt?: number | null,
  inRoom = false, accountId: string | null = null, entering = false) {
  const pool = useMemo(() => new AudioPlayerPool<AudioPlayer>(sound => createAudioPlayer(SOURCES[sound]), {
    clock: () => performance.now(),
    defer: fn => { const id = setTimeout(fn, 0); return () => clearTimeout(id); },
    // Once per failure streak (not per retry). Sound name and error type and message only: no account or hand data.
    failed: (sound, error) => console.warn(JSON.stringify({ event: 'game_audio', phase: 'create_failed', sound,
      error: describeError(error) })),
    recovered: (sound, attempts) => console.info(JSON.stringify({ event: 'game_audio', phase: 'create_recovered', sound, attempts })),
  }), []);
  const [level, setLevelState] = useState(DEFAULT_MASTER_LEVEL), [muted, setMutedState] = useState(false);
  const [gameEnabled, setGameEnabledState] = useState(true);
  // 8-1 (FT-ANIM-019): UI sound (button clicks). Saved with the other settings; absent in older saves → on.
  const [uiEnabled, setUiEnabledState] = useState(true);
  const [gains, setGains] = useState({ ...defaultSoundGains });
  const [loaded, setLoaded] = useState(false), [ready, setReady] = useState(false);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const [previewOpen, setPreviewOpen] = useState(false);
  const previewMode = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const events = useRef(new SoundEvents());
  const [presentation, setPresentation] = useState<CardPresentation['state']>({ handId: null, boardCount: 0, board: {} });
  // Diagnostics only: board frames are attributed to the revision that produced the board change.
  const frames = useMemo(() => boardFrameTracker(gameTiming), []);
  const presentationChanged = useMemo(() => gameTiming.enabled
    ? (state: CardPresentation['state']) => { setPresentation(state); frames.changed(state); }
    : setPresentation, [frames]);
  const visuals = useMemo(() => new CardPresentation(presentationChanged, () => performance.now(), gameTiming.enabled
    ? (event, d) => {
      if (d.kind === 'board') frames.source(d.revision);
      gameTiming.record(event, { handRef: handRef(d.handId), revision: d.revision, kind: d.kind, index: d.index, boardCount: d.boardCount, animated: d.animated,
        sinceReceiptMs: gameTiming.sinceReceipt(handRef(d.handId), d.revision) });
    }
    : undefined), [presentationChanged, frames]);
  const lastTimed = useRef<string | null>(null);
  const writes = useRef(Promise.resolve());
  const mix = useRef({ level, gains });
  mix.current = { level, gains };
  const gate = useRef({ loaded, ready, muted, gameEnabled, uiEnabled, level, connected, previewOpen, active });
  gate.current = { loaded, ready, muted, gameEnabled, uiEnabled, level, connected, previewOpen, active };
  // 8-1 R1 (C81-01): the UI click gate from the latest settings and app state. Called by the layout effect below and
  // directly by the AppState callback and the setters, so an off → on pair inside one React batch (background →
  // active, mute → unmute) cannot leave the click disabled: that pair leaves the effect's dependencies unchanged.
  function syncClick() {
    const g = gate.current;
    uiClick.configure({ enabled: g.loaded && g.ready && !g.muted && g.uiEnabled && g.level > 0 && g.active,
      volume: playerGain(g.level, UI_CLICK_GAIN), create: () => createAudioPlayer(UI_CLICK_SOURCE),
      // C81-04: native seeks complete asynchronously → play after the seek; web stays inside the gesture.
      waitSeek: Platform.OS !== 'web' });
  }
  const scheduler = useMemo(() => new AudioScheduler({
    player: sound => pool.get(sound),
    gain: sound => playerGain(mix.current.level, mix.current.gains[sound]),
    onEnd: (sound, done, failed) => {
      const player = pool.get(sound);
      // Called right after the scheduler obtained this player; missing only if it was released meanwhile.
      if (!player) throw Error('player released');
      const sub = player.addListener('playbackStatusUpdate', status => {
        if ((status as {error?: unknown}).error) failed?.();
        else if (status.didJustFinish) done();
      });
      return () => sub.remove();
    },
    error: () => setError('효과음을 재생하지 못했어요.'),
    // Fixed event/sound names only: no hand IDs, cards, accounts or native error text. 7-2-3: a playback failure is
    // always logged (warn); per-cue play/finish/cancel lines are debug (EXPO_PUBLIC_DEBUG_LOG / diagnosticsLog.ts).
    trace: audioTraceLogger(debugLog),
    // Opt-in timing (gameTiming); absent when disabled so the scheduler skips it entirely.
    timing: gameTiming.enabled ? (event, detail) => gameTiming.record(event, { ...detail,
      sinceReceiptMs: gameTiming.sinceReceipt(typeof detail.handRef === 'string' ? detail.handRef : undefined,
        typeof detail.revision === 'number' ? detail.revision : Number(detail.cueKey)) }) : undefined,
  // 7-2-2: the 16 ms playback tick runs only while a cue is queued or playing (the scheduler starts and stops it).
  }, () => performance.now(), { start: (tick, ms) => setInterval(tick, ms), stop: handle => clearInterval(handle as ReturnType<typeof setInterval>) }), [pool]);
  useEffect(() => {
    let live = true;
    void settingsStorage.getItemAsync('table-audio').then(raw => {
      if (!live || !raw) return;
      const value = JSON.parse(raw);
      if (typeof value.level === 'number' && value.level >= 0 && value.level <= 1) setLevelState(value.level);
      if (typeof value.muted === 'boolean') setMutedState(value.muted);
      if (typeof value.gameEnabled === 'boolean') setGameEnabledState(value.gameEnabled);
      if (typeof value.uiEnabled === 'boolean') setUiEnabledState(value.uiEnabled);
      setGains(readSoundGains(value.gains));
    }).catch(() => { if (live) setError('소리 설정을 불러오지 못했어요.'); }).finally(() => { if (live) setLoaded(true); });
    void setAudioModeAsync({ playsInSilentMode: false, shouldPlayInBackground: false, allowsRecording: false, interruptionMode: 'mixWithOthers' })
      .then(() => { if (live) setReady(true); }).catch(() => { if (live) setError('오디오 초기화에 실패했어요.'); });
    return () => { live = false; };
  }, []);
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      gate.current.active = state === 'active';
      if (state !== 'active') {
        scheduler.setEnabled(false);
        // 8-1: a click still sounding stops now; none is played or resumed on return (nothing is queued).
        uiClick.configure({ enabled: false, volume: 0 });
        events.current.update(null, null, false, Date.now());
      } else {
        const current = gate.current;
        scheduler.setEnabled(current.loaded && current.ready && !current.muted && current.gameEnabled && current.level > 0 && (current.connected || current.previewOpen));
        syncClick(); // C81-01: back on only if master and UI sound are on; nothing earlier is replayed.
      }
      setActive(state === 'active');
    });
    return () => { sub.remove(); scheduler.setEnabled(false); };
  }, [scheduler]);
  // Unmount: no tick timer, queued cue or player is left behind.
  useEffect(() => () => { scheduler.dispose(); pool.release(); uiClick.release(); }, [scheduler, pool]);
  useEffect(() => {
    if (!loaded) return;
    let live = true;
    const raw = JSON.stringify({ level, muted, gameEnabled, uiEnabled, gains });
    writes.current = writes.current.then(() => settingsStorage.setItemAsync('table-audio', raw))
      .catch(() => { if (live) setError('소리 설정을 저장하지 못했어요.'); });
    return () => { live = false; };
  }, [level, muted, gameEnabled, uiEnabled, gains, loaded]);
  useEffect(() => {
    scheduler.setEnabled(loaded && ready && !muted && gameEnabled && level > 0 && active && (connected || previewOpen));
    scheduler.refreshVolumes();
  }, [scheduler, loaded, ready, muted, gameEnabled, level, gains, active, connected, previewOpen]);
  // 8-1: the UI click follows the master and UI switches and the app state only (not the game switch or the room
  // connection: home, login and lobby buttons click too). Off or in the background: the click stops at once.
  const clicking = loaded && ready && !muted && uiEnabled && level > 0 && active;
  useLayoutEffect(() => { syncClick(); }, [clicking, level]);
  // The one click player is prepared after the commit (a passive effect, never the layout pass, no timer), so the first
  // press of a session can already sound. An account change released it (layout effect above) and prepares a new one.
  useEffect(() => { if (clicking) uiClick.warm(); }, [clicking, accountId]);
  // Account change (logout or another account): nothing of the previous session keeps playing or stays allocated.
  // R722-R2-01: the entry request that owns a staged preparation (0 = none); a new request re-renders (requests).
  const request = useRef(0), serial = useRef(0);
  const [requests, setRequests] = useState(0);
  const account = useRef(accountId);
  useLayoutEffect(() => {
    if (account.current === accountId) return;
    account.current = accountId;
    scheduler.cancel();
    pool.release();
    uiClick.release();
    request.current = 0;
  }, [pool, scheduler, accountId]);
  // Before the presentation below, so a room's first snapshot already finds its players.
  const needed = inRoom || !!hand, sounding = loaded && !muted && gameEnabled && level > 0;
  useLayoutEffect(() => {
    if (!needed || !sounding) return;
    pool.prepare(FIRST_SOUNDS);
    return () => pool.stopPreparing();
  }, [pool, needed, sounding]);
  // The request ended without a room: stop what it scheduled (the players it already created are kept).
  useLayoutEffect(() => {
    if (needed) { request.current = 0; return; }
    if (entering || !request.current) return;
    request.current = 0;
    pool.stopPreparing();
  }, [pool, needed, entering, requests]);
  useLayoutEffect(() => {
    if (!previewMode.current) scheduler.cancel();
  }, [scheduler, hand?.id, playerId]);
  // FT-BUG-029: the time-based cues (turn warning, between-hands shuffle) are checked every 250 ms by calling this
  // directly, not through React state: a clock state here re-rendered the whole app root 4 times a second, even at
  // home. A new snapshot or prop runs it at once (layout effect below); the clock runs only while a hand is shown and
  // the app is in the foreground (returning to the foreground runs it at once with the current time).
  const present = useRef<(now: number) => void>(() => {});
  const presentNow = (now: number) => {
    const cues = events.current.update(hand, playerId, connected && active, now, nextHandAt);
    // Log once per received revision, not on every 250 ms clock tick.
    if (gameTiming.enabled && hand && lastTimed.current !== `${hand.id}:${hand.revision}`) {
      lastTimed.current = `${hand.id}:${hand.revision}`;
      gameTiming.record('client_presentation_update', { handRef: handRef(hand.id), revision: hand.revision, street: hand.street, boardCount: hand.board.length,
        cues: cues.length, boardCues: cues.filter(cue => cue.presentation?.kind === 'board').length,
        mode: !connected || !active || previewMode.current ? 'restore' : 'animate', sinceReceiptMs: gameTiming.sinceReceipt(handRef(hand.id), hand.revision) });
    }
    if (!connected || !active || previewMode.current) {
      visuals.restore(hand);
    } else {
      // A restored/initial snapshot has no cues and is displayed without catch-up animation.
      scheduler.enqueue(visuals.prepare(hand, cues).map(cue => cue.sound === 'shuffle' && nextHandAt
        ? { ...cue, endAt: performance.now() + nextHandAt - Date.now() } : cue));
    }
  };
  useLayoutEffect(() => { present.current = presentNow; });
  useLayoutEffect(() => { present.current(Date.now()); }, [scheduler, hand, playerId, connected, active, nextHandAt]);
  const showing = !!hand;
  useEffect(() => {
    if (!showing || !active) return;
    const clockTimer = setInterval(() => present.current(Date.now()), 250);
    return () => clearInterval(clockTimer);
  }, [showing, active]);
  // Silence also stops a preparation started by an entry request (the room effect above covers a shown room).
  function setMuted(value: boolean) {
    gate.current.muted = value;
    if (value) { scheduler.setEnabled(false); pool.stopPreparing(); }
    syncClick();
    setMutedState(value);
  }
  function setUiEnabled(value: boolean) {
    gate.current.uiEnabled = value;
    syncClick();
    setUiEnabledState(value);
  }
  function setGameEnabled(value: boolean) {
    gate.current.gameEnabled = value;
    if (!value) { scheduler.setEnabled(false); pool.stopPreparing(); }
    setGameEnabledState(value);
  }
  function setLevel(value: number) {
    if (!Number.isFinite(value)) return;
    const next = Math.max(0, Math.min(1, value));
    gate.current.level = next;
    if (!next) { scheduler.setEnabled(false); pool.stopPreparing(); }
    setLevelState(next);
  }
  function setSoundGain(sound: GameSound, value: number) {
    if (Number.isFinite(value)) setGains(current => ({ ...current, [sound]: Math.max(0, Math.min(1, value)) }));
  }
  const setPreviewMode = useMemo(() => (open: boolean) => {
    if (previewMode.current !== open) scheduler.cancel();
    previewMode.current = open;
    gate.current.previewOpen = open;
    setPreviewOpen(open);
  }, [scheduler]);
  const previews = useRef(0);
  /** Room create/join requested (R722-02): start loading the players now, staged, if the sound is on. */
  const prepareRoom = useMemo(() => () => {
    const current = gate.current;
    if (!current.loaded || current.muted || !current.gameEnabled || current.level <= 0) return;
    request.current = ++serial.current;
    setRequests(serial.current);
    pool.prepare(0);
  }, [pool]);
  /** 8-2 R2 (UX-M1): the table's payout of this hand starts at `at` (performance.now clock): its pot sound starts then. */
  const payoutStarted = useMemo(() => (handId: string, at: number) => scheduler.release(handId, at), [scheduler]);
  return { payoutStarted, prepareRoom, presentation, level, muted, gameEnabled, setGameEnabled, uiEnabled, setUiEnabled, gains, loaded, error, setLevel, setMuted, setSoundGain, setPreviewMode,
    preview: (sound: GameSound = 'myTurn') => scheduler.preview({ id: `preview:${++previews.current}`, sound }) };
}
export type GameAudio = ReturnType<typeof useGameAudio>;
