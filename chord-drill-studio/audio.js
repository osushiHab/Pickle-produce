/* =========================================================================
   Chord Drill Studio — audio.js
   UI-independent multi-instrument polyphonic audio engine (low-latency / low-CPU).

   Piano source:
     Salamander Grand Piano V3 (Yamaha C5) by Alexander Holm, CC BY 3.0
     https://sfzinstruments.github.io/pianos/salamander/
     Short-third sampled mp3s (C2..C6 = 17 roots) obtained from the official
     Tone.js Salamander set: https://tonejs.github.io/audio/salamander/

   Paths:
   1) Web Audio (AudioContext available: desktop / Android / iOS modern webviews)
      - Web Audio ONLY: while AudioContext is usable, no <audio> element is ever
        created/unlocked/played (avoids the iOS Now Playing / Dynamic Island bar).
        If a sample fetch/decode or playback step fails, a lightweight Web Audio
        synth voice on the same context covers it - never <audio>.
      - Piano: real Salamander mp3 -> fetch -> decodeAudioData -> AudioBuffer.
        Each voice = AudioBufferSourceNode + GainNode ONLY (2 nodes).
        onended -> disconnect + drop JS refs immediately (no polling / no timers).
      - Progressive load: central roots (C3..C5, 9 files) first, then outer roots
        in idle slices. loadState = 'idle' | 'loading' | 'partial' | 'ready' | 'error'.
        A note whose root is not decoded yet uses the nearest decoded buffer with
        playbackRate transposition; if nothing is decoded yet, a tiny 2-node
        triangle fallback sounds (never blocks).
      - Voice cap 16; when exceeded the oldest live voice is faded in 15 ms.
      - synth / eguitar / aguitar: minimized nodes (no per-note noise buffers,
        no per-note WaveShaper; eguitar shares one bus that is torn down when idle).
      - Master stage: GainNode -> zero-latency soft limiter (WaveShaper, cached
        curve). No always-on compressor / effects.
      - Note ON / Note OFF + sustain pedal (noteOff(), setSustain()).
   2) MP3 fallback (<audio>) ONLY when window.AudioContext is undefined or
      AudioContext construction/initialization failed
      - 17 short-third samples x 1 <audio> element each (+ click hi/lo x 1).
        A 2nd element for the same root is created lazily only when two notes
        mapped to that root overlap.
      - unlock() plays ONLY click-hi, click-lo and at most a minimal probe /
        requested handful of note elements muted (never all 52 at once).
      - Ended elements reset currentTime = 0 so the next play() skips seeking;
        paused && readyState >= 2 && currentTime == 0 -> immediate .play().
      - Same Note ON / Note OFF / sustain model as the Web Audio path.
   ========================================================================= */
(function (root, factory) {
  var api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.ChordAudio = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var AC_CTOR = (typeof window !== 'undefined') ? (window.AudioContext || window.webkitAudioContext || null) : null;
  // Whether the AudioContext API existed at load (for the Settings status line:
  // AudioContext あり / なし / なし（初期化エラー）).
  var HAS_AC_API = !!AC_CTOR;
  // iOS shows the Now Playing / Dynamic Island bar for HTML <audio> (AVPlayer)
  // playback, not for Web Audio. So while an AudioContext is usable this engine
  // never creates, unlocks or plays <audio> elements; <audio> is only used when
  // window.AudioContext is undefined or AudioContext construction/init failed.

  /* ------------------------------------------------ iOS audioSession / mediaSession
     iOS Safari / WKWebView 16.4+ treats a running AudioContext as "playing media"
     (Now Playing / Dynamic Island bar, lock-screen scrubber) unless told otherwise.
       navigator.audioSession.type = 'ambient'  -> instrument / UI sound: NOT shown
         as Now Playing media, mixes with other audio, SILENCED by the ring/silent
         switch. This is the default.
       navigator.audioSession.type = 'playback' -> music: audible in silent mode,
         but iOS may show the Now Playing / Dynamic Island bar (opt-in setting).
     The type is set BEFORE `new AudioContext()` (ensureContext) and on unlock().
     We also keep navigator.mediaSession empty (playbackState 'none', metadata
     null, every action handler cleared) so a scrub/seek control has nothing to
     play or seek. */
  var AUDIO_SESSION_AMBIENT = 'ambient';
  var AUDIO_SESSION_PLAYBACK = 'playback';
  var audioSessionMode = AUDIO_SESSION_AMBIENT; // desired type ('ambient' | 'playback')
  var audioSessionSupported = false;
  var audioSessionApplied = null; // last value written to navigator.audioSession.type

  function applyAudioSessionMode() {
    try {
      if (typeof navigator === 'undefined' || !navigator.audioSession) { audioSessionSupported = false; audioSessionApplied = null; return false; }
      audioSessionSupported = true;
      if (navigator.audioSession.type !== audioSessionMode) navigator.audioSession.type = audioSessionMode;
      audioSessionApplied = navigator.audioSession.type || audioSessionMode;
      return true;
    } catch (e) { return false; }
  }
  function setAudioSessionMode(mode) {
    audioSessionMode = (mode === AUDIO_SESSION_PLAYBACK) ? AUDIO_SESSION_PLAYBACK : AUDIO_SESSION_AMBIENT;
    applyAudioSessionMode();
    return audioSessionMode;
  }
  function getAudioSessionInfo() {
    var supported = false, actual = null;
    try {
      if (typeof navigator !== 'undefined' && navigator.audioSession) {
        supported = true;
        actual = navigator.audioSession.type || null;
      }
    } catch (e) { supported = false; }
    return { supported: supported, mode: audioSessionMode, actual: actual, applied: audioSessionApplied };
  }

  var MEDIA_SESSION_ACTIONS = ['play', 'pause', 'seekbackward', 'seekforward', 'seekto', 'previoustrack', 'nexttrack', 'stop'];
  var mediaSessionInfo = { supported: false, cleared: false, clearCount: 0 };
  function clearMediaSession() {
    try {
      if (typeof navigator === 'undefined' || !navigator.mediaSession) return false;
      var ms = navigator.mediaSession;
      mediaSessionInfo.supported = true;
      try { ms.playbackState = 'none'; } catch (e1) {}
      try { ms.metadata = null; } catch (e2) {}
      if (typeof ms.setActionHandler === 'function') {
        for (var i = 0; i < MEDIA_SESSION_ACTIONS.length; i++) {
          try { ms.setActionHandler(MEDIA_SESSION_ACTIONS[i], null); } catch (e3) {}
        }
      }
      mediaSessionInfo.cleared = true;
      mediaSessionInfo.clearCount++;
      return true;
    } catch (e) { return false; }
  }
  function keepMediaSessionNone() {
    try {
      if (typeof navigator === 'undefined' || !navigator.mediaSession) return false;
      try { navigator.mediaSession.playbackState = 'none'; } catch (e1) {}
      try { navigator.mediaSession.metadata = null; } catch (e2) {}
      return true;
    } catch (e) { return false; }
  }

  /* ------------------------------------------------ idle AudioContext.suspend()
     Once no Web Audio voice is live, no metronome / progression guide hold is
     active and no arpeggio is scheduled, wait IDLE_SUSPEND_MS of silence and
     call ctx.suspend() to hand the audio session back to iOS. The next key /
     chord / click resumes it synchronously inside its gesture (wakeWebAudio). */
  var IDLE_SUSPEND_MS = 3500;
  var idleSuspendTimer = null;
  var idleSuspendedByUs = false;
  var lastAudioActivityAt = 0;
  var busyHolds = {}; // name -> true (e.g. progression guide playback / metronome)
  var arpeggioActive = false;

  function hasBusyHold() {
    for (var k in busyHolds) { if (busyHolds[k]) return true; }
    return false;
  }
  function countAudioElements() {
    try {
      if (typeof document === 'undefined' || !document.querySelectorAll) return 0;
      return document.querySelectorAll('audio').length || 0;
    } catch (e) { return 0; }
  }
  function liveAudioCount() { return liveWebAudioVoices() + mp3ActiveVoices.length; }
  function armIdleSuspend() {
    if (idleSuspendTimer) { clearTimeout(idleSuspendTimer); idleSuspendTimer = null; }
    if (!ctx || engineMode !== 'webaudio') return;
    if (hasBusyHold() || arpeggioActive) return;
    if (liveAudioCount() > 0) return; // finalizeVoice / stopArpeggio re-arms when silence starts
    var remain = IDLE_SUSPEND_MS - (nowMs() - lastAudioActivityAt);
    if (remain < 0) remain = 0;
    idleSuspendTimer = setTimeout(idleSuspendCheck, remain + 10);
  }
  function idleSuspendCheck() {
    idleSuspendTimer = null;
    if (!ctx || engineMode !== 'webaudio') return false;
    if (hasBusyHold() || arpeggioActive) return false;
    if (liveAudioCount() > 0) return false;
    var elapsed = nowMs() - lastAudioActivityAt;
    if (elapsed < IDLE_SUSPEND_MS) { armIdleSuspend(); return false; }
    if (ctx.state !== 'running') return false;
    try {
      idleSuspendedByUs = true;
      var p = ctx.suspend();
      if (p && typeof p.then === 'function') {
        p.then(function () { clearMediaSession(); }, function () { idleSuspendedByUs = false; });
      }
      clearMediaSession();
      return true;
    } catch (e) { idleSuspendedByUs = false; return false; }
  }
  function noteSilenceStarted() {
    if (!ctx || engineMode !== 'webaudio') return;
    if (hasBusyHold() || arpeggioActive || liveAudioCount() > 0) return;
    lastAudioActivityAt = nowMs();
    armIdleSuspend();
  }
  function markAudioActivity() {
    lastAudioActivityAt = nowMs();
    keepMediaSessionNone();
    if (idleSuspendTimer) { clearTimeout(idleSuspendTimer); idleSuspendTimer = null; }
    if (hasBusyHold() || arpeggioActive) return;
    armIdleSuspend();
  }
  function setBusyHold(name, on) {
    if (!name) return false;
    if (on) {
      busyHolds[name] = true;
      if (idleSuspendTimer) { clearTimeout(idleSuspendTimer); idleSuspendTimer = null; }
    } else {
      delete busyHolds[name];
      armIdleSuspend();
    }
    return !!busyHolds[name];
  }

  /* ------------------------------------------------ Salamander sample layout */
  var SAMPLE_ROOTS = [36, 39, 42, 45, 48, 51, 54, 57, 60, 63, 66, 69, 72, 75, 78, 81, 84]; // C2..C6 minor thirds
  var SAMPLE_FILES = {
    36: 'C2', 39: 'Ds2', 42: 'Fs2', 45: 'A2',
    48: 'C3', 51: 'Ds3', 54: 'Fs3', 57: 'A3',
    60: 'C4', 63: 'Ds4', 66: 'Fs4', 69: 'A4', 72: 'C5',
    75: 'Ds5', 78: 'Fs5', 81: 'A5', 84: 'C6'
  };
  // Central (most-used) roots are decoded first, in this exact order.
  var CORE_ROOTS = [48, 51, 54, 57, 60, 63, 66, 69, 72]; // C3 Ds3 Fs3 A3 C4 Ds4 Fs4 A4 C5
  var PERIPHERAL_ROOTS = [36, 39, 42, 45, 75, 78, 81, 84];
  var CLICK_FILES = { hi: 'audio/click-hi.mp3', lo: 'audio/click-lo.mp3' };

  /* ------------------------------------------------ pre-mixed chord bank (MP3 fallback)
     Generated offline from the same Salamander Grand Piano V3 samples by
     work/salamander-src/gen_chords.py: 13 core qualities x 4 base roots
     (midi 61/64/67/70 = C#4, E4, G4, Bb4) = 52 MP3s (1.8 s, 44.1 kHz mono 64 kbps).
     Every root of the default octave 4 (midi 60..71) lies within +-1 semitone of a
     bank root, so the <audio> element's playbackRate transposes the whole chord
     (exactly like the single-note samples) and ONE element plays all notes at once. */
  var CHORD_BANK = {
    format: 'mp3', durationSec: 1.8, bitRateKbps: 64,
    roots: [
      { pc: 1, label: 'C#/Db', prefix: 'Cs', midi: 61 },
      { pc: 4, label: 'E', prefix: 'E', midi: 64 },
      { pc: 7, label: 'G', prefix: 'G', midi: 67 },
      { pc: 10, label: 'A#/Bb', prefix: 'As', midi: 70 }
    ],
    qualities: [
      { id: 'maj', label: 'メジャー', intervals: [0, 4, 7] },
      { id: 'min', label: 'マイナー', intervals: [0, 3, 7] },
      { id: 'dom7', label: 'セブンス', intervals: [0, 4, 7, 10] },
      { id: 'maj7', label: 'メジャーセブンス', intervals: [0, 4, 7, 11] },
      { id: 'min7', label: 'マイナーセブンス', intervals: [0, 3, 7, 10] },
      { id: 'sus4', label: 'サスペンデッド4', intervals: [0, 5, 7] },
      { id: 'sus2', label: 'サスペンデッド2', intervals: [0, 2, 7] },
      { id: 'add9', label: 'アドナインス', intervals: [0, 2, 4, 7] },
      { id: 'm7b5', label: 'ハーフディミニッシュ', intervals: [0, 3, 6, 10] },
      { id: 'dim', label: 'ディミニッシュ', intervals: [0, 3, 6] },
      { id: 'aug', label: 'オーギュメント', intervals: [0, 4, 8] },
      { id: 'maj6', label: 'シックス', intervals: [0, 4, 7, 9] },
      { id: 'dim7', label: 'ディミニッシュセブンス', intervals: [0, 3, 6, 9] }
    ]
  };
  var CHORD_BY_REL = {};   // '0,4,7' -> quality def
  var CHORD_FILES = {};    // 'maj@1'  -> 'audio/chords/Cs-maj.mp3'
  (function buildChordBankIndex() {
    for (var i = 0; i < CHORD_BANK.qualities.length; i++) {
      var q = CHORD_BANK.qualities[i];
      CHORD_BY_REL[q.intervals.join(',')] = q;
      for (var j = 0; j < CHORD_BANK.roots.length; j++) {
        var r = CHORD_BANK.roots[j];
        CHORD_FILES[q.id + '@' + r.pc] = 'audio/chords/' + r.prefix + '-' + q.id + '.mp3';
      }
    }
  })();
  var CHORD_PRELOAD_IMMEDIATE = 13; // C#/Db-family (covers C, C#, D) loaded at startup
  var CHORD_PRELOAD_CHUNK = 4;      // then 4 per idle slice (all 52 within ~1-2 s)
  var CHORD_IS_NOTE_GAP_MS = 120;   // informational: one-shot chord file length is 1.8 s

  var SAMPLE_CREDIT = 'Piano samples: Salamander Grand Piano V3 (Yamaha C5) by Alexander Holm, CC BY 3.0';
  var SAMPLE_SOURCE_URL = 'https://sfzinstruments.github.io/pianos/salamander/';

  var MAX_VOICES = 16;          // Web Audio (sample + synth) voice cap (steering: 16-20)
  var VOICE_STEAL_FADE = 0.015; // 15 ms fade for stolen oldest voices
  var NOTE_OFF_FADE = 0.22;     // natural damper release on key-up
  var PEDAL_OFF_FADE = 0.28;
  var MP3_MAX_VOICES = 16;
  var MAX_UNLOCK_NOTES = 4;     // per-gesture note elements unlocked at most

  var ctx = null;
  var master = null;
  var limiter = null;
  var limiterCurveCache = null;
  var engineMode = 'webaudio'; // 'webaudio' | 'mp3'
  var initialized = false;
  var listenersAttached = false;
  var wakeBufferPlayed = false;

  var state = { instrument: 'piano', volume: 0.82, sustain: false };

  var activeVoices = [];      // Web Audio voices (sample + synth)
  var voiceSeq = 0;
  var activeNodeCount = 0;    // live per-voice nodes (+ eguitar shared bus while active)
  var peakVoiceCount = 0;
  var totalVoicesCreated = 0;
  var totalVoicesFinalized = 0;

  var customAdapters = {};
  var errorHandler = null;

  /* ------------------------------------------------ Salamander decode state */
  var sampleBuffers = {};       // root -> AudioBuffer (decoded only)
  var sampleStatus = {};        // root -> 'pending' | 'loading' | 'decoded' | 'error'
  var sampleLoadState = 'idle'; // idle | loading | partial | ready | error
  var sampleLoadStarted = false;
  var sampleLoadPromise = null;
  var sampleLoadingOrder = [];
  var sampleCoreDecoded = 0;
  var sampleDecodeStats = {
    decoded: 0, failed: 0, totalMs: 0, lastDecodeMs: 0, lastFile: null,
    bytesDecoded: 0, bytesSource: 0, startedAt: 0, coreReadyAt: 0, readyAt: 0
  };
  var sampleLoadGeneration = 0;
  var sampleFetchBlocked = false;

  /* ------------------------------------------------ perf instrumentation */
  var perf = {
    lastCallLatencyMs: 0, maxCallLatencyMs: 0, lastStartOffsetMs: 0, maxStartOffsetMs: 0,
    lastNoteOnAt: 0, lastNoteOffAt: 0, noteOns: 0, noteOffs: 0, chords: 0
  };

  function nowMs() { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(); }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function midiToFreq(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }

  /* ------------------------------------------------ MP3 fallback state */
  var mp3Pool = {};             // root -> [audio] (1 base element, extra lazily created)
  var mp3Container = null;
  var mp3Preloaded = false;
  var mp3AssetsReady = false;
  var mp3BasePerRoot = 1;
  var mp3ExtraCreated = 0;
  var mp3ActiveVoices = [];     // { id, el, midi, root, startedAt, sustained }
  var mp3VoiceSeq = 0;
  var clickPool = { hi: [], lo: [] };
  var clickActive = [];         // { el, startedAt }
  var clickPoolReady = false;
  var unlockSeq = 0;
  var probeUnlocked = false;

  /* MP3 chord bank playback state (one <audio> per pre-mixed chord). */
  var chordEls = {};            // 'quality@bankRootPc' -> audio element
  var chordContainer = null;    // #cds-chord-pool (separate from the single-note pool)
  var chordPreloadStarted = false;
  var chordPreloadQueue = [];
  var chordPreloadTimer = null;
  var chordPlayCount = 0;
  var chordFallbackCount = 0;

  /* AudioContext init failure reason (shown next to the engine pill in Settings). */
  var audioInitError = null;

  var lastPlayError = null;
  var playErrorSeq = 0;
  var blockedNoticeShown = false;
  var unsupportedNoticeShown = false;
  var genericErrorShown = false;
  var fetchNoticeShown = false;

  var playStats = {
    noteCalls: 0, chordCalls: 0, clickCalls: 0, webaudioNotes: 0, mp3Notes: 0,
    mp3Chords: 0, webaudioClicks: 0, mp3Clicks: 0, lastNoteAt: 0, lastClickAt: 0
  };
  function resetPlayStats() {
    for (var k in playStats) playStats[k] = 0;
    perf.lastCallLatencyMs = 0; perf.maxCallLatencyMs = 0;
    perf.lastStartOffsetMs = 0; perf.maxStartOffsetMs = 0;
    perf.noteOns = 0; perf.noteOffs = 0; perf.chords = 0;
  }
  function getPlayStats() {
    return {
      noteCalls: playStats.noteCalls, chordCalls: playStats.chordCalls, clickCalls: playStats.clickCalls,
      webaudioNotes: playStats.webaudioNotes, mp3Notes: playStats.mp3Notes, mp3Chords: playStats.mp3Chords,
      webaudioClicks: playStats.webaudioClicks, mp3Clicks: playStats.mp3Clicks,
      lastNoteAt: playStats.lastNoteAt, lastClickAt: playStats.lastClickAt
    };
  }

  function reportError(msg, err) {
    try { if (typeof errorHandler === 'function') errorHandler(msg, err || null); } catch (e) {}
  }
  function setErrorHandler(fn) { errorHandler = fn; }

  /* ------------------------------------------------ AudioContext & master */
  function makeLimiterCurve() {
    var n = 2048, curve = new Float32Array(n), knee = 0.75;
    for (var i = 0; i < n; i++) {
      var x = (i * 2) / (n - 1) - 1;
      var ax = Math.abs(x);
      if (ax <= knee) curve[i] = x;
      else curve[i] = (x < 0 ? -1 : 1) * (knee + (1 - knee) * Math.tanh((ax - knee) / (1 - knee)));
    }
    return curve;
  }

  function recordInitError(stage, err) {
    if (audioInitError) return;
    var e = err || {};
    audioInitError = {
      stage: stage || 'AudioContext', name: e.name || 'Error',
      message: String(e.message || err || '').slice(0, 180), at: Date.now()
    };
  }
  function getInitError() {
    return audioInitError ? { stage: audioInitError.stage, name: audioInitError.name, message: audioInitError.message } : null;
  }

  function ensureContext() {
    if (!AC_CTOR) return null;
    if (ctx) return ctx;
    // Set navigator.audioSession.type BEFORE the AudioContext is created so iOS
    // never registers this page as Now Playing media (Dynamic Island bar).
    applyAudioSessionMode();
    try {
      ctx = new AC_CTOR({ latencyHint: 'interactive' });
    } catch (e) {
      try { ctx = new AC_CTOR(); } catch (e2) {
        ctx = null; AC_CTOR = null; engineMode = 'mp3';
        recordInitError('AudioContext 生成', e2);
        reportError('Web Audio を初期化できませんでした。同梱のMP3音源に切り替えます。', e2);
        startChordBankPreload();
        return null;
      }
    }
    try {
      master = ctx.createGain();
      master.gain.value = state.volume;
      // Lightweight persistent master chain: GainNode -> zero-latency soft limiter only.
      limiter = ctx.createWaveShaper();
      if (!limiterCurveCache) limiterCurveCache = makeLimiterCurve();
      limiter.curve = limiterCurveCache;
      limiter.oversample = 'none';
      master.connect(limiter);
      limiter.connect(ctx.destination);
    } catch (e) {
      master = null; limiter = null;
      recordInitError('音声グラフ初期化', e);
      reportError('音声出力の初期化に失敗しました。同梱のMP3音源に切り替えます。', e);
      engineMode = 'mp3';
      startChordBankPreload();
    }
    clearMediaSession();
    // If the context starts out running (desktop autoplay policy), suspend it
    // after IDLE_SUSPEND_MS unless something is playing.
    lastAudioActivityAt = nowMs();
    armIdleSuspend();
    return ctx;
  }

  function resumeContext() {
    if (!ctx) return;
    if (ctx.state === 'suspended' && ctx.resume) {
      idleSuspendedByUs = false;
      try {
        var rp = ctx.resume();
        if (rp && typeof rp.catch === 'function') {
          rp.catch(function (err) {
            // NotAllowedError is the normal autoplay gate before a gesture; only
            // remember real failures (e.g. audio hardware / policy errors).
            if (!err || err.name !== 'NotAllowedError') recordInitError('AudioContext resume', err);
          });
        }
      } catch (e) { recordInitError('AudioContext resume', e); }
    }
  }

  function wakeWebAudio(c) {
    if (!c) return false;
    applyAudioSessionMode();
    var wasSuspended = c.state === 'suspended';
    resumeContext();
    markAudioActivity();
    if (!wakeBufferPlayed || wasSuspended) {
      try {
        var b = c.createBuffer(1, 1, c.sampleRate || 44100);
        var s = c.createBufferSource();
        s.buffer = b;
        s.connect(c.destination);
        s.start(0);
        wakeBufferPlayed = true;
      } catch (e) {}
    }
    return true;
  }

  function attachListeners() {
    if (listenersAttached || typeof document === 'undefined') return;
    listenersAttached = true;
    var onGesture = function (ev) {
      if (ev && ev.type === 'keydown' && ev.repeat) return;
      unlock();
    };
    document.addEventListener('pointerdown', onGesture, { passive: true, capture: true });
    document.addEventListener('touchstart', onGesture, { passive: true, capture: true });
    document.addEventListener('keydown', onGesture, { capture: true });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) {
        // Don't wake a context we suspended for idle (that would bring the iOS
        // audio session back without any sound). Only keep playing guides awake.
        if (hasBusyHold() || arpeggioActive) { if (ctx) wakeWebAudio(ctx); }
        else if (!idleSuspendedByUs) resumeContext();
      } else releaseAllHeldNotes('hidden');
    });
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('blur', function () { releaseAllHeldNotes('blur'); });
      window.addEventListener('pagehide', function () { releaseAllHeldNotes('pagehide'); });
    }
  }

  function setVolume(v) {
    var val = clamp(Number(v), 0, 1);
    if (!isFinite(val)) val = 0.82;
    state.volume = val;
    if (ctx && master) {
      var t = ctx.currentTime;
      try {
        master.gain.cancelScheduledValues(t);
        master.gain.setTargetAtTime(val, t, 0.025);
      } catch (e) { master.gain.value = val; }
    }
    return val;
  }
  function getVolume() { return state.volume; }
  function setInstrument(name) {
    if (['piano', 'synth', 'eguitar', 'aguitar'].indexOf(name) >= 0) state.instrument = name;
    return state.instrument;
  }
  function getInstrument() { return state.instrument; }

  /* ------------------------------------------------ sustain pedal */
  function setSustain(on) {
    var was = state.sustain;
    state.sustain = !!on;
    if (was && !state.sustain) {
      // Pedal released: fade out voices that were only kept alive by sustain.
      activeVoices.slice().forEach(function (v) {
        if (v.sustained && !v.released) releaseVoice(v, PEDAL_OFF_FADE);
      });
      mp3ReleaseSustained();
    }
    return state.sustain;
  }
  function getSustain() { return state.sustain; }

  /* ------------------------------------------------ voice bookkeeping */
  function liveWebAudioVoices() {
    var n = 0;
    for (var i = 0; i < activeVoices.length; i++) if (!activeVoices[i].released) n++;
    return n;
  }
  function registerVoice(voice) {
    activeVoices.push(voice);
    totalVoicesCreated++;
    var live = activeVoices.filter(function (v) { return !v.released; });
    if (live.length > MAX_VOICES) {
      live.sort(function (a, b) { return a.startedAt - b.startedAt; });
      var steal = live.length - MAX_VOICES;
      for (var i = 0; i < steal; i++) releaseVoice(live[i], VOICE_STEAL_FADE);
      live = live.slice(steal); // surviving live voices after the cap is applied
    }
    if (live.length > peakVoiceCount) peakVoiceCount = live.length;
  }
  function removeVoice(voice) {
    var idx = activeVoices.indexOf(voice);
    if (idx >= 0) activeVoices.splice(idx, 1);
  }
  function finalizeVoice(voice) {
    if (!voice || voice.finalized) return;
    voice.finalized = true;
    try { if (voice.src && voice.src.disconnect) voice.src.disconnect(); } catch (e) {}
    try { if (voice.gain && voice.gain.disconnect) voice.gain.disconnect(); } catch (e) {}
    if (voice.sources) {
      voice.sources.forEach(function (s) { try { s.disconnect(); } catch (e) {} });
    }
    if (voice.extraNodes) {
      voice.extraNodes.forEach(function (n) { try { n.disconnect(); } catch (e) {} });
    }
    if (voice.nodeCount) activeNodeCount = Math.max(0, activeNodeCount - voice.nodeCount);
    voice.nodeCount = 0;
    voice.src = null; voice.gain = null; voice.sources = null; voice.extraNodes = null; voice.buffer = null;
    if (voice.eguitarBus) {
      voice.eguitarBus.voices = Math.max(0, voice.eguitarBus.voices - 1);
      voice.eguitarBus = null;
      checkEguitarBus();
    }
    totalVoicesFinalized++;
    removeVoice(voice);
    if (liveWebAudioVoices() === 0) noteSilenceStarted();
  }
  function releaseVoice(voice, fadeSec) {
    if (!voice || voice.released) return;
    voice.released = true;
    var fade = fadeSec == null ? NOTE_OFF_FADE : fadeSec;
    var c = ctx;
    if (!c) { finalizeVoice(voice); return; }
    try {
      var t = c.currentTime;
      var g = voice.gain && voice.gain.gain;
      if (g) {
        if (typeof g.cancelAndHoldAtTime === 'function') {
          try { g.cancelAndHoldAtTime(t); } catch (e1) { g.cancelScheduledValues(t); try { g.setValueAtTime(Math.max(0.0001, g.value), t); } catch (e2) {} }
        } else {
          g.cancelScheduledValues(t);
          try { g.setValueAtTime(Math.max(0.0001, g.value), t); } catch (e2) {}
        }
        g.linearRampToValueAtTime(0.0001, t + fade);
      }
      if (voice.sources && voice.sources.length) {
        voice.sources.forEach(function (s) { try { s.stop(t + fade + 0.02); } catch (e) {} });
      }
    } catch (e) {
      finalizeVoice(voice);
    }
  }
  function stopAll(fadeMs) {
    var fade = (fadeMs == null ? 30 : fadeMs) / 1000;
    var f = Math.max(VOICE_STEAL_FADE, fade);
    activeVoices.slice().forEach(function (v) { releaseVoice(v, f); });
    stopArpeggio();
    stopMp3All();
  }
  /* Release ONLY voices started with opts._tag === tag (e.g. 'guide' chords from
     the progression player). Unlike stopAll(), metronome clicks are left alone:
     Web Audio clicks are bare oscillators (not in activeVoices), and in MP3
     fallback mode clicks live in clickActive, which is not touched here. */
  function stopTaggedVoices(tag, fadeMs) {
    if (!tag) return 0;
    var fade = Math.max(VOICE_STEAL_FADE, (fadeMs == null ? 80 : fadeMs) / 1000);
    var released = 0;
    activeVoices.slice().forEach(function (v) {
      if (v.tag === tag && !v.released) { releaseVoice(v, fade); released++; }
    });
    for (var i = mp3ActiveVoices.length - 1; i >= 0; i--) {
      var entry = mp3ActiveVoices[i];
      if (entry.tag !== tag) continue;
      entry.cancelled = true;
      try { entry.el.pause(); } catch (e) {}
      try { if (entry.el.currentTime !== 0) entry.el.currentTime = 0; } catch (e) {}
      try { if (entry.startVol) entry.el.volume = entry.startVol; } catch (e) {}
      mp3ActiveVoices.splice(i, 1);
      released++;
    }
    return released;
  }
  function releaseAllHeldNotes() {
    // Prevent stuck notes on visibility/app switches: release every voice that
    // is not a one-shot (i.e. still unreleased) unless pedal is down.
    if (state.sustain) return;
    activeVoices.slice().forEach(function (v) {
      if (!v.released && v.held) releaseVoice(v, NOTE_OFF_FADE);
    });
    mp3ActiveVoices.slice().forEach(function (entry) {
      if (!entry.releasing) mp3FadeRelease(entry);
    });
  }

  /* ------------------------------------------------ Salamander progressive load */
  function idleSlice(ms) {
    return new Promise(function (resolve) {
      if (typeof requestIdleCallback === 'function') {
        requestIdleCallback(function () { resolve(); }, { timeout: ms || 80 });
      } else {
        setTimeout(resolve, ms || 25);
      }
    });
  }
  function fetchSampleArrayBuffer(root) {
    var url = 'audio/' + SAMPLE_FILES[root] + '.mp3';
    return fetch(url, { cache: 'force-cache' }).then(function (r) {
      if (!r || !r.ok) throw new Error('HTTP ' + (r ? r.status : '?'));
      return r.arrayBuffer();
    });
  }
  function decodeArrayBuffer(c, ab) {
    return new Promise(function (resolve, reject) {
      var settled = false;
      var ok = function (buf) { if (!settled) { settled = true; resolve(buf); } };
      var ng = function (err) { if (!settled) { settled = true; reject(err); } };
      try {
        var p = c.decodeAudioData(ab, ok, ng);
        if (p && typeof p.then === 'function') p.then(ok, ng);
      } catch (e) { ng(e); }
    });
  }
  function loadOneSample(c, root, gen) {
    if (gen !== sampleLoadGeneration) return Promise.resolve();
    if (sampleStatus[root] === 'decoded') return Promise.resolve();
    if (!sampleBuffers[root]) sampleStatus[root] = 'loading';
    if (sampleLoadingOrder.indexOf(root) < 0) sampleLoadingOrder.push(root);
    var t0 = nowMs();
    var byteLen = 0;
    return fetchSampleArrayBuffer(root).then(function (ab) {
      byteLen = ab.byteLength || 0;
      return decodeArrayBuffer(c, ab);
    }).then(function (buf) {
      if (gen !== sampleLoadGeneration) return;
      if (!buf || !buf.length) throw new Error('empty buffer');
      sampleBuffers[root] = buf;
      sampleStatus[root] = 'decoded';
      var ms = nowMs() - t0;
      sampleDecodeStats.decoded++;
      sampleDecodeStats.lastDecodeMs = ms;
      sampleDecodeStats.lastFile = SAMPLE_FILES[root] + '.mp3';
      sampleDecodeStats.totalMs += ms;
      sampleDecodeStats.bytesSource += byteLen;
      sampleDecodeStats.bytesDecoded += buf.length * (buf.numberOfChannels || 1) * 4;
      if (CORE_ROOTS.indexOf(root) >= 0) {
        sampleCoreDecoded = 0;
        for (var i = 0; i < CORE_ROOTS.length; i++) if (sampleBuffers[CORE_ROOTS[i]]) sampleCoreDecoded++;
        if (sampleCoreDecoded >= CORE_ROOTS.length && !sampleDecodeStats.coreReadyAt) {
          sampleDecodeStats.coreReadyAt = nowMs();
          if (sampleLoadState === 'loading') sampleLoadState = 'partial';
        }
      }
    }).catch(function (err) {
      if (gen !== sampleLoadGeneration) return;
      sampleStatus[root] = 'error';
      sampleDecodeStats.failed++;
      if (!fetchNoticeShown && root === CORE_ROOTS[0]) {
        fetchNoticeShown = true;
        try { console.warn('Salamander sample fetch/decode failed, using fallback:', err && err.message ? err.message : err); } catch (e) {}
      }
    });
  }
  function startSampleLoad() {
    if (sampleLoadStarted || !AC_CTOR) return sampleLoadPromise;
    sampleLoadStarted = true;
    var c = ensureContext();
    if (!c) { sampleLoadState = 'error'; return null; }
    sampleLoadState = 'loading';
    sampleDecodeStats.startedAt = nowMs();
    for (var i = 0; i < SAMPLE_ROOTS.length; i++) sampleStatus[SAMPLE_ROOTS[i]] = 'pending';
    var gen = ++sampleLoadGeneration;

    // 1) Central roots, one after another: fetch/decode are async so the UI thread
    //    stays free between each file. Each file's decode is awaited before the next.
    var chain = Promise.resolve();
    CORE_ROOTS.forEach(function (root) {
      chain = chain.then(function () {
        if (gen !== sampleLoadGeneration) return null;
        return loadOneSample(c, root, gen);
      });
    });
    // 2) Outer roots only after the core is ready, in idle slices.
    chain = chain.then(function () {
      if (gen !== sampleLoadGeneration) return null;
      if (sampleCoreDecoded === 0) {
        // fetch blocked (e.g. file:// restrictions) -> don't waste 8 more attempts
        sampleFetchBlocked = true;
        sampleLoadState = 'error';
        return null;
      }
      sampleLoadState = sampleCoreDecoded >= CORE_ROOTS.length ? 'partial' : 'error';
      var periph = Promise.resolve();
      PERIPHERAL_ROOTS.forEach(function (root) {
        periph = periph.then(function () {
          if (gen !== sampleLoadGeneration) return null;
          return idleSlice(30).then(function () {
            if (gen !== sampleLoadGeneration) return null;
            return loadOneSample(c, root, gen);
          });
        });
      });
      return periph;
    }).then(function () {
      if (gen !== sampleLoadGeneration) return;
      var decoded = 0;
      for (var r in sampleBuffers) if (sampleBuffers[r]) decoded++;
      if (decoded === 0) sampleLoadState = 'error';
      else if (decoded >= SAMPLE_ROOTS.length) { sampleLoadState = 'ready'; sampleDecodeStats.readyAt = nowMs(); }
      else sampleLoadState = 'partial';
    });
    sampleLoadPromise = chain;
    return chain;
  }
  function preloadSamples() { return startSampleLoad(); }
  function getLoadState() { return { state: sampleLoadState, decoded: Object.keys(sampleBuffers).length, total: SAMPLE_ROOTS.length }; }

  function nearestDecodedRoot(midi) {
    var best = null, bestDist = 999;
    for (var i = 0; i < SAMPLE_ROOTS.length; i++) {
      var r = SAMPLE_ROOTS[i];
      if (!sampleBuffers[r]) continue;
      var d = Math.abs(midi - r);
      if (d < bestDist) { bestDist = d; best = r; }
    }
    return best;
  }
  function nearestRoot(midi) {
    var best = SAMPLE_ROOTS[0], bestDist = 999;
    for (var i = 0; i < SAMPLE_ROOTS.length; i++) {
      var r = SAMPLE_ROOTS[i];
      var d = Math.abs(midi - r);
      if (d < bestDist) { bestDist = d; best = r; }
    }
    return best;
  }

  /* Shared AudioContext start time when playChord() schedules a whole chord:
     every voice then calls start(t0) with the SAME timestamp (0-sample spread). */
  function voiceStartTime(c, opts) {
    return (opts && opts._at != null && isFinite(opts._at)) ? Number(opts._at) : c.currentTime;
  }

  /* ------------------------------------------------ Web Audio sample voice */
  function playSampleNote(c, midi, vel, opts) {
    var root = nearestDecodedRoot(midi);
    if (root == null) return null;
    var buf = sampleBuffers[root];
    var rate = Math.pow(2, (midi - root) / 12);
    var src = c.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    var gain = c.createGain();
    var v = clamp(vel == null ? 0.85 : vel, 0.05, 1);
    var amp = 0.95 * Math.pow(v, 1.15);
    gain.gain.value = amp;
    src.connect(gain);
    gain.connect(master);
    // Snapshot the start time as late as possible (right before start()) so the
    // first note after an idle-suspend resume never carries a stale timestamp.
    var t0 = voiceStartTime(c, opts);
    // Optional explicit duration (one-shot previews): schedule fade + stop up front.
    // Otherwise the source simply plays to the end of the 2.8s sample and onended
    // cleans everything up (no timer, no polling). noteOff() can fade earlier.
    var maxDur = buf.duration / rate;
    if (opts && opts.duration != null && opts.duration < maxDur - 0.05) {
      var ft = t0 + Math.max(0.02, opts.duration);
      try {
        gain.gain.setValueAtTime(amp, ft);
        gain.gain.linearRampToValueAtTime(0.0001, ft + 0.22);
        src.stop(ft + 0.24);
      } catch (e) {}
    }
    var when = t0;
    src.start(when);
    var offset = when - c.currentTime;
    if (offset < 0) offset = 0;
    perf.lastStartOffsetMs = offset;
    if (offset > perf.maxStartOffsetMs) perf.maxStartOffsetMs = offset;
    activeNodeCount += 2; // BufferSource + Gain only
    var voice = {
      id: ++voiceSeq, kind: 'sample', midi: midi, root: root, rate: rate,
      src: src, sources: [src], gain: gain, startedAt: t0,
      released: false, sustained: false, held: false, nodeCount: 2, buffer: buf,
      instrument: 'piano'
    };
    src.onended = function () { finalizeVoice(voice); };
    registerVoice(voice);
    return voice;
  }

  /* ------------------------------------------------ lightweight synth fallback piano
     Used only before the first Salamander buffer is decoded (or if fetch is blocked). */
  function playPianoFallbackNote(c, freq, midi, vel, opts) {
    var t0 = voiceStartTime(c, opts);
    var sustain = opts && opts.sustain != null ? !!opts.sustain : state.sustain;
    var duration = (opts && opts.duration) ? opts.duration : (sustain ? 3.0 : 1.8);
    var amp = 0.2 * Math.pow(clamp(vel, 0.05, 1), 1.2);
    var g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(amp, t0 + 0.004);
    g.gain.linearRampToValueAtTime(amp * 0.5, t0 + duration * 0.45);
    g.gain.linearRampToValueAtTime(0.0001, t0 + duration);
    var o = c.createOscillator();
    o.type = 'triangle';
    o.frequency.value = freq;
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + duration + 0.02);
    activeNodeCount += 2;
    var voice = {
      id: ++voiceSeq, kind: 'synth', midi: midi, src: o, sources: [o], gain: g,
      startedAt: t0, released: false, sustained: false, held: false, nodeCount: 2,
      instrument: 'piano'
    };
    o.onended = function () { finalizeVoice(voice); };
    registerVoice(voice);
    return voice;
  }

  /* ------------------------------------------------ other 3 instruments (minimal nodes) */
  function playSynthNote(c, freq, midi, vel, opts) {
    // 2 oscillators (saw + triangle) + 1 gain = 3 nodes. No filter, no noise source.
    var t0 = voiceStartTime(c, opts);
    var sustain = opts && opts.sustain != null ? !!opts.sustain : state.sustain;
    var duration = (opts && opts.duration) ? opts.duration : (sustain ? 2.4 : 1.5);
    var amp = 0.14 * Math.pow(clamp(vel, 0.05, 1), 1.1);
    var g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(amp, t0 + 0.01);
    g.gain.linearRampToValueAtTime(amp * 0.6, t0 + duration * 0.45);
    g.gain.linearRampToValueAtTime(0.0001, t0 + duration);
    var o1 = c.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = freq; o1.detune.value = -6;
    var o2 = c.createOscillator(); o2.type = 'triangle'; o2.frequency.value = freq; o2.detune.value = 6;
    o1.connect(g); o2.connect(g); g.connect(master);
    o1.start(t0); o2.start(t0);
    o1.stop(t0 + duration + 0.02); o2.stop(t0 + duration + 0.02);
    activeNodeCount += 3;
    var voice = {
      id: ++voiceSeq, kind: 'synth', midi: midi, src: o1, sources: [o1, o2], gain: g,
      startedAt: t0, released: false, sustained: false, held: false, nodeCount: 3, instrument: 'synth'
    };
    o1.onended = function () { finalizeVoice(voice); };
    registerVoice(voice);
    return voice;
  }

  /* eguitar: one shared WaveShaper/cab bus, created lazily and torn down when
     the last eguitar voice ends (no per-note WaveShaper, no idle effect CPU). */
  var eguitarBus = null;
  var distCurveCache = null;
  function makeDistortionCurve(amount) {
    var n = 1024, curve = new Float32Array(n);
    for (var i = 0; i < n; i++) {
      var x = (i * 2) / n - 1;
      curve[i] = Math.tanh(amount * x) * 0.85;
    }
    return curve;
  }
  function ensureEguitarBus(c) {
    if (eguitarBus) return eguitarBus;
    if (!distCurveCache) distCurveCache = makeDistortionCurve(3.2);
    var shaper = c.createWaveShaper();
    shaper.curve = distCurveCache;
    shaper.oversample = 'none';
    var cab = c.createBiquadFilter();
    cab.type = 'lowpass'; cab.frequency.value = 3200; cab.Q.value = 0.8;
    shaper.connect(cab); cab.connect(master);
    activeNodeCount += 2; // shared bus nodes counted while active
    eguitarBus = { shaper: shaper, cab: cab, voices: 0 };
    return eguitarBus;
  }
  function checkEguitarBus() {
    if (eguitarBus && eguitarBus.voices <= 0) {
      try { eguitarBus.shaper.disconnect(); } catch (e) {}
      try { eguitarBus.cab.disconnect(); } catch (e) {}
      activeNodeCount = Math.max(0, activeNodeCount - 2);
      eguitarBus = null;
    }
  }
  function playEGuitarNote(c, freq, midi, vel, opts) {
    // 1 square osc + 1 gain per note (+ shared bus while active).
    var t0 = voiceStartTime(c, opts);
    var bus = ensureEguitarBus(c);
    var duration = (opts && opts.duration) ? opts.duration : (state.sustain ? 2.0 : 1.2);
    var amp = 0.16 * Math.pow(clamp(vel, 0.05, 1), 1.1);
    var g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(amp, t0 + 0.003);
    g.gain.linearRampToValueAtTime(amp * 0.5, t0 + 0.12);
    g.gain.linearRampToValueAtTime(0.0001, t0 + duration);
    var o = c.createOscillator(); o.type = 'square'; o.frequency.value = freq;
    o.connect(g); g.connect(bus.shaper);
    o.start(t0); o.stop(t0 + duration + 0.02);
    activeNodeCount += 2;
    bus.voices++;
    var voice = {
      id: ++voiceSeq, kind: 'synth', midi: midi, src: o, sources: [o], gain: g,
      startedAt: t0, released: false, sustained: false, held: false, nodeCount: 2,
      eguitarBus: bus, instrument: 'eguitar'
    };
    o.onended = function () { finalizeVoice(voice); };
    registerVoice(voice);
    return voice;
  }

  function playAGuitarNote(c, freq, midi, vel, opts) {
    // 1 triangle osc + 1 gain = 2 nodes, fast pluck decay.
    var t0 = voiceStartTime(c, opts);
    var duration = (opts && opts.duration) ? opts.duration : (state.sustain ? 1.9 : 1.1);
    var amp = 0.19 * Math.pow(clamp(vel, 0.05, 1), 1.2);
    var g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(amp, t0 + 0.002);
    g.gain.linearRampToValueAtTime(amp * 0.25, t0 + 0.14);
    g.gain.linearRampToValueAtTime(0.0001, t0 + duration);
    var o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = freq;
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + duration + 0.02);
    activeNodeCount += 2;
    var voice = {
      id: ++voiceSeq, kind: 'synth', midi: midi, src: o, sources: [o], gain: g,
      startedAt: t0, released: false, sustained: false, held: false, nodeCount: 2, instrument: 'aguitar'
    };
    o.onended = function () { finalizeVoice(voice); };
    registerVoice(voice);
    return voice;
  }

  /* ------------------------------------------------ MP3 fallback (iPhone WKWebView) */
  function makeMp3Element(root, extra) {
    var a = document.createElement('audio');
    a.preload = 'auto';
    a.setAttribute('playsinline', '');
    a.setAttribute('webkit-playsinline', '');
    a.dataset.root = String(root);
    a.dataset.file = SAMPLE_FILES[root] + '.mp3';
    a.src = 'audio/' + SAMPLE_FILES[root] + '.mp3'; // relative to the mini-app page
    a.addEventListener('ended', function () {
      // Park at 0 so the next play() needs no seek/decode wait.
      try { if (!a.paused) a.pause(); } catch (e) {}
      try { if (a.currentTime !== 0) a.currentTime = 0; } catch (e) {}
      removeMp3ActiveByEl(a);
      if (extra) a._extraIdleAt = nowMs();
    });
    a.addEventListener('error', function () {
      a.dataset.broken = '1';
      reportError('同梱の音源ファイル（audio/' + SAMPLE_FILES[root] + '.mp3）を読み込めませんでした。ファイルが欠けていないか確認してください。');
    });
    if (mp3Container) mp3Container.appendChild(a);
    try { a.load(); } catch (e) {}
    return a;
  }
  function ensureMp3Pool() {
    if (mp3Preloaded || typeof document === 'undefined') return;
    mp3Preloaded = true;
    mp3Container = document.createElement('div');
    mp3Container.id = 'cds-audio-pool';
    mp3Container.setAttribute('aria-hidden', 'true');
    mp3Container.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none;';
    document.body.appendChild(mp3Container);
    for (var i = 0; i < SAMPLE_ROOTS.length; i++) {
      var root = SAMPLE_ROOTS[i];
      mp3Pool[root] = [makeMp3Element(root, false)]; // 1 element per sample root
    }
  }
  function makeClickElement(kind) {
    var el = document.createElement('audio');
    el.preload = 'auto';
    el.setAttribute('playsinline', '');
    el.setAttribute('webkit-playsinline', '');
    el.dataset.click = kind;
    var file = CLICK_FILES[kind];
    el.src = file;
    el.addEventListener('ended', function () {
      try { if (!el.paused) el.pause(); } catch (e) {}
      try { if (el.currentTime !== 0) el.currentTime = 0; } catch (e) {}
      removeClickActiveByEl(el);
    });
    el.addEventListener('error', function () {
      el.dataset.broken = '1';
      reportError('同梱のクリック音ファイル（' + file + '）を読み込めませんでした。ファイルが欠けていないか確認してください。');
    });
    if (mp3Container) mp3Container.appendChild(el);
    try { el.load(); } catch (e) {}
    return el;
  }
  function ensureClickPool() {
    if (clickPoolReady || typeof document === 'undefined') return;
    if (!mp3Preloaded) ensureMp3Pool();
    clickPoolReady = true;
    ['hi', 'lo'].forEach(function (kind) {
      clickPool[kind] = [makeClickElement(kind)]; // 1 element per click kind
    });
  }
  function ensureMp3Assets() {
    if (mp3AssetsReady || typeof document === 'undefined') return;
    mp3AssetsReady = true;
    applyAudioSessionMode(); // ambient/playback BEFORE any <audio> element is created
    ensureMp3Pool();
    ensureClickPool();
    ensureChordContainer();
  }

  /* ------------------------------------------------ MP3 chord bank helpers */
  function ensureChordContainer() {
    if (chordContainer || typeof document === 'undefined') return chordContainer;
    chordContainer = document.createElement('div');
    chordContainer.id = 'cds-chord-pool';
    chordContainer.setAttribute('aria-hidden', 'true');
    chordContainer.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none;';
    if (document.body) document.body.appendChild(chordContainer);
    return chordContainer;
  }
  function chordUrlForKey(key) {
    return CHORD_FILES[key] || null;
  }
  /* Returns { key, quality, url, bankRootPc, bankRootMidi, delta, rate, notes, relKey }
     when the MIDI list is a plain root-position voicing of a bank quality (spans
     at most an octave, no duplicates). Slash chords / inversions / tensions that
     are not in the bank return null -> caller falls back to single-note MP3s. */
  function findChordBankMatch(midis) {
    if (!midis || midis.length < 2) return null;
    var arr = [];
    for (var i = 0; i < midis.length; i++) {
      if (midis[i] == null || isNaN(midis[i])) continue;
      arr.push(Math.round(Number(midis[i])));
    }
    if (arr.length < 2) return null;
    arr.sort(function (a, b) { return a - b; });
    for (var d = 1; d < arr.length; d++) if (arr[d] === arr[d - 1]) return null;
    var low = arr[0];
    var rel = [];
    for (var k = 0; k < arr.length; k++) rel.push(arr[k] - low);
    if (rel[rel.length - 1] > 11) return null; // wider than an octave: slash chord / open voicing
    var relKey = rel.join(',');
    var q = CHORD_BY_REL[relKey];
    if (!q) return null;
    var rootPc = ((low % 12) + 12) % 12;
    var best = null, bestAbs = 99;
    for (var j = 0; j < CHORD_BANK.roots.length; j++) {
      var r = CHORD_BANK.roots[j];
      var shift = ((rootPc - r.pc + 18) % 12) - 6; // shortest circular distance (-6..+5)
      var a = Math.abs(shift);
      if (a < bestAbs) { bestAbs = a; best = r; }
    }
    if (!best) return null;
    var key = q.id + '@' + best.pc;
    var url = chordUrlForKey(key);
    if (!url) return null;
    var delta = low - best.midi;          // semitones from the bank file's lowest note
    var rate = Math.pow(2, delta / 12);
    return {
      key: key, quality: q.id, qualityLabel: q.label, url: url,
      bankRootPc: best.pc, bankRootMidi: best.midi, delta: delta, rate: rate,
      notes: arr.length, relKey: relKey, intervals: q.intervals.slice()
    };
  }
  function makeChordElement(key) {
    var url = chordUrlForKey(key);
    if (!url || typeof document === 'undefined') return null;
    ensureChordContainer();
    var a = document.createElement('audio');
    a.preload = 'auto';
    a.setAttribute('playsinline', '');
    a.setAttribute('webkit-playsinline', '');
    a.dataset.chordKey = key;
    a.dataset.file = url.split('/').pop();
    a.src = url; // relative to the mini-app page
    a.addEventListener('ended', function () {
      try { if (!a.paused) a.pause(); } catch (e) {}
      try { if (a.currentTime !== 0) a.currentTime = 0; } catch (e) {}
      removeMp3ActiveByEl(a);
    });
    a.addEventListener('error', function () {
      a.dataset.broken = '1';
      reportError('同梱のコード音源ファイル（' + url + '）を読み込めませんでした。ファイルが欠けていないか確認してください。');
    });
    if (chordContainer) chordContainer.appendChild(a);
    chordEls[key] = a;
    try { a.load(); } catch (e) {}
    return a;
  }
  function getOrCreateChordElement(key) {
    if (chordEls[key]) return chordEls[key];
    if (!chordUrlForKey(key)) return null;
    return makeChordElement(key);
  }
  function chordPreloadOrder() {
    var order = [];
    var pcOrder = [1, 4, 7, 10]; // C#/Db family (C..D), E family, G family, A#/Bb family
    for (var i = 0; i < pcOrder.length; i++) {
      for (var j = 0; j < CHORD_BANK.qualities.length; j++) {
        var key = CHORD_BANK.qualities[j].id + '@' + pcOrder[i];
        if (CHORD_FILES[key] && order.indexOf(key) < 0) order.push(key);
      }
    }
    return order;
  }
  function scheduleChordIdle(fn, delayMs) {
    if (typeof requestIdleCallback === 'function') {
      chordPreloadTimer = requestIdleCallback(function () { chordPreloadTimer = null; fn(); }, { timeout: 140 });
    } else {
      chordPreloadTimer = setTimeout(function () { chordPreloadTimer = null; fn(); }, delayMs || 70);
    }
  }
  /* Preload the 13 C-family chord elements immediately (Home / default octave 4
     C-root use), then the remaining 39 progressively in idle slices. Only element
     creation + .load() happens here - never .play() (no unlock spike). */
  function startChordBankPreload() {
    if (chordPreloadStarted || typeof document === 'undefined') return;
    ensureChordContainer();
    chordPreloadStarted = true;
    chordPreloadQueue = chordPreloadOrder();
    var immediate = Math.min(CHORD_PRELOAD_IMMEDIATE, chordPreloadQueue.length);
    for (var i = 0; i < immediate; i++) getOrCreateChordElement(chordPreloadQueue[i]);
    var rest = chordPreloadQueue.slice(immediate);
    var step = function () {
      var n = 0;
      while (rest.length && n < CHORD_PRELOAD_CHUNK) { getOrCreateChordElement(rest.shift()); n++; }
      if (rest.length) scheduleChordIdle(step, 70);
    };
    if (rest.length) scheduleChordIdle(step, 90);
  }
  /* Called when a chord is shown (detail modal / practice question / settings)
     so its single <audio> element already exists and is loaded before the tap. */
  function prewarmChord(midis) {
    if (engineMode !== 'mp3' || typeof document === 'undefined') return null;
    ensureMp3Assets();
    var match = findChordBankMatch(midis);
    if (!match) return null;
    var el = getOrCreateChordElement(match.key);
    return el ? { key: match.key, url: match.url, rate: match.rate, el: el } : null;
  }
  function collectChordElements() {
    var out = [];
    Object.keys(chordEls).forEach(function (k) { out.push(chordEls[k]); });
    return out;
  }
  function collectNoteElements() {
    var out = [];
    Object.keys(mp3Pool).forEach(function (k) { mp3Pool[k].forEach(function (el) { out.push(el); }); });
    return out;
  }
  function collectClickElements() {
    return clickPool.hi.concat(clickPool.lo);
  }
  function finishUnlockFailure(el, err) {
    try { el.muted = false; } catch (e) {}
    try { el.volume = 1; } catch (e) {}
    handlePlayRejection(err, 'unlock');
  }
  function markUnlocking(el) {
    var tok = 'u' + (++unlockSeq);
    el._unlockTok = tok;
    try { el.muted = true; } catch (e) {}
    try { el.volume = 0; } catch (e) {}
    var p = null;
    try { p = el.play(); } catch (e) { el._unlockTok = null; finishUnlockFailure(el, e); return false; }
    if (p && typeof p.then === 'function') {
      p.then(function () {
        if (el._unlockTok !== tok) return;
        el._unlockTok = null;
        try { el.pause(); } catch (e) {}
        try { if (el.currentTime !== 0) el.currentTime = 0; } catch (e) {}
        try { el.muted = false; el.volume = 1; } catch (e) {}
        if (el.dataset) el.dataset.unlocked = '1';
      }).catch(function (err) {
        if (el._unlockTok === tok) el._unlockTok = null;
        finishUnlockFailure(el, err);
      });
    } else {
      el._unlockTok = null;
      try { el.pause(); if (el.currentTime !== 0) el.currentTime = 0; el.muted = false; el.volume = 1; } catch (e) {}
      if (el.dataset) el.dataset.unlocked = '1';
    }
    return true;
  }
  function unlockElements(list) {
    var count = 0;
    list.forEach(function (el) {
      if (!el || el._unlockTok) return;
      if (el.dataset && el.dataset.unlocked === '1') return;
      if (markUnlocking(el)) count++;
    });
    return count;
  }
  function claimUnlocking(el) {
    if (!el) return;
    if (el._unlockTok) el._unlockTok = null;
    try { if (el.muted) el.muted = false; } catch (e) {}
  }

  /* ChordAudio.unlock(): call synchronously inside a user gesture.
     Web Audio: resume context + 1-sample wake buffer + kick off sample loading.
     MP3 fallback: unlock ONLY click-hi / click-lo (2) and at most a minimal set
     of note elements (requested midis capped at MAX_UNLOCK_NOTES, or a single
     C4 probe on the very first gesture). Never plays the whole pool at once. */
  function unlock(opts) {
    var res = { engine: engineMode, webaudio: false, mp3: 0, chords: 0, clicks: 0 };
    var c = null;
    // Set navigator.audioSession.type inside the user gesture as well (before any
    // AudioContext resume / MP3 unlock play).
    applyAudioSessionMode();
    if (AC_CTOR) {
      c = ensureContext();
      if (c && engineMode === 'webaudio') { wakeWebAudio(c); res.webaudio = true; if (!sampleLoadStarted) startSampleLoad(); }
    }
    // <audio> / MP3 assets are ONLY touched when Web Audio is truly unavailable
    // (window.AudioContext undefined, or AudioContext initialization failed).
    // While Web Audio is usable, unlockElements() is never called: no <audio>.play()
    // means no iOS Now Playing / Dynamic Island bar.
    if (!res.webaudio && engineMode === 'mp3' && typeof document !== 'undefined') {
      keepMediaSessionNone();
      ensureMp3Assets();
      if (!chordPreloadStarted) startChordBankPreload();
      res.clicks = unlockElements(collectClickElements());
      var noteEls = [];
      var chordMatched = false;
      if (opts && Array.isArray(opts.midis) && opts.midis.length) {
        // Pre-mixed chord bank: unlock the SINGLE chord element for these notes
        // instead of up to 4 separate single-note elements. Arpeggio playback
        // (sequences of single notes on timers) passes notesOnly:true so its
        // per-note elements are unlocked instead.
        var match = (!opts.notesOnly) ? findChordBankMatch(opts.midis) : null;
        if (match) {
          var cel = getOrCreateChordElement(match.key);
          if (cel) { res.chords = unlockElements([cel]); chordMatched = true; }
        }
        if (!chordMatched) {
          var seen = {};
          for (var i = 0; i < opts.midis.length && noteEls.length < MAX_UNLOCK_NOTES; i++) {
            var m = Math.round(Number(opts.midis[i]));
            if (isNaN(m)) continue;
            var r = nearestRoot(m);
            if (seen[r]) continue;
            seen[r] = 1;
            var list = mp3Pool[r];
            if (list && list[0]) noteEls.push(list[0]);
          }
        }
      } else if (!probeUnlocked && mp3Pool[60] && mp3Pool[60][0]) {
        noteEls = [mp3Pool[60][0]];
        probeUnlocked = true;
      }
      res.mp3 = unlockElements(noteEls);
    }
    res.engine = engineMode;
    return res;
  }

  function handlePlayRejection(err, what) {
    var name = (err && err.name) || 'Error';
    var message = (err && err.message) || String(err || '');
    // AbortError = play() interrupted by pause()/stopAll()/reload (normal when
    // switching chords quickly): not a playback failure, never report it.
    if (name === 'AbortError') return;
    lastPlayError = { name: name, message: message, what: what || 'audio', at: Date.now(), seq: ++playErrorSeq };
    if (name === 'NotAllowedError') {
      if (!blockedNoticeShown) {
        blockedNoticeShown = true;
        reportError('音がブロックされました。消音モードを解除し、もう一度画面をタップしてください（原因: NotAllowedError）', err);
      }
    } else if (name === 'NotSupportedError') {
      if (!unsupportedNoticeShown) {
        unsupportedNoticeShown = true;
        reportError('この端末では同梱のMP3音源を再生できません（原因: NotSupportedError）。', err);
      }
    } else if (!genericErrorShown) {
      genericErrorShown = true;
      reportError('音源の再生に失敗しました（原因: ' + name + '）。画面をタップして再度お試しください。', err);
    }
  }

  function findFreeMp3(root) {
    var list = mp3Pool[root] || (mp3Pool[root] = []);
    var fallback = null;
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el._unlockTok) continue;
      if (el.paused || el.ended) {
        if (el.readyState >= 2) return el; // ready: starts with zero wait
        if (!fallback) fallback = el;
      }
    }
    if (fallback) return fallback;
    // All elements for this root are sounding: lazily add one more (max 3 per root).
    if (list.length < 3) {
      var extra = makeMp3Element(root, true);
      list.push(extra);
      mp3ExtraCreated++;
      return extra;
    }
    return list[0];
  }
  /* Kick load() only for an element with no load in progress at all
     (networkState === NETWORK_EMPTY 0). Calling load() on an element that is
     already loading would abort its in-flight request (net::ERR_ABORTED). */
  function ensureMediaReady(el) {
    if (el && el.readyState < 2 && !el._unlockTok && el.networkState === 0) {
      try { el.load(); } catch (e) {}
    }
  }
  function removeMp3ActiveByEl(el) {
    for (var i = mp3ActiveVoices.length - 1; i >= 0; i--) {
      if (mp3ActiveVoices[i].el === el) {
        mp3ActiveVoices[i].cancelled = true;
        mp3ActiveVoices.splice(i, 1);
      }
    }
  }
  function enforceMp3VoiceCap() {
    while (mp3ActiveVoices.length > MP3_MAX_VOICES) {
      var old = mp3ActiveVoices.shift();
      if (old) {
        old.cancelled = true;
        if (old.el) {
          try { old.el.pause(); } catch (e) {}
          try { if (old.el.currentTime !== 0) old.el.currentTime = 0; } catch (e) {}
        }
      }
    }
  }
  function playMp3Note(midi, vel, opts) {
    playStats.mp3Notes++;
    var root = nearestRoot(midi);
    var rate = Math.pow(2, (midi - root) / 12);
    var el = findFreeMp3(root);
    claimUnlocking(el);
    ensureMediaReady(el);
    try {
      el.preservesPitch = false; el.webkitPreservesPitch = false; el.mozPreservesPitch = false;
      el.playbackRate = rate;
    } catch (e) {}
    el.volume = clamp(state.volume * (vel == null ? 0.9 : vel), 0, 1) * 0.95;
    // Seek only if really needed: a paused element parked at 0 (readyState >= 2)
    // starts immediately with .play() and no seek.
    var free = (el.paused || el.ended);
    if (!free || el.currentTime !== 0) {
      try { el.currentTime = 0; } catch (e) {}
    }
    var startedAt = nowMs();
    var p = null;
    try { p = el.play(); } catch (e) { handlePlayRejection(e, 'note'); }
    if (p && typeof p.then === 'function') {
      p.then(function () { if (el.dataset) el.dataset.unlocked = '1'; })
        .catch(function (err) { handlePlayRejection(err, 'note'); });
    }
    var entry = { id: ++mp3VoiceSeq, el: el, midi: midi, root: root, startedAt: startedAt, sustained: false, releasing: false, startVol: el.volume, tag: (opts && opts._tag) || null };
    mp3ActiveVoices.push(entry);
    enforceMp3VoiceCap();
    return { mp3: true, midi: midi, root: root, el: el, rate: rate, startedAt: startedAt };
  }
  /* Natural release for the <audio> fallback: a short 4-step (~100ms) volume
     fade instead of an abrupt pause. Transient timer only while fading. */
  function mp3FadeRelease(entry) {
    if (!entry || entry.releasing) return;
    entry.releasing = true;
    var el = entry.el;
    var steps = 4, stepMs = 25, i = 0;
    var tick = function () {
      if (entry.cancelled) return;
      i++;
      try { if (!el.paused) el.volume = Math.max(0, entry.startVol * (1 - i / steps)); } catch (e) {}
      if (i >= steps) {
        try { el.pause(); } catch (e) {}
        try { if (el.currentTime !== 0) el.currentTime = 0; } catch (e) {}
        try { el.volume = entry.startVol; } catch (e) {}
        var idx = mp3ActiveVoices.indexOf(entry);
        if (idx >= 0) mp3ActiveVoices.splice(idx, 1);
        return;
      }
      setTimeout(tick, stepMs);
    };
    setTimeout(tick, stepMs);
  }
  function removeClickActiveByEl(el) {
    for (var i = clickActive.length - 1; i >= 0; i--) if (clickActive[i].el === el) clickActive.splice(i, 1);
  }
  function findFreeClick(kind) {
    var list = clickPool[kind] || (clickPool[kind] = []);
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el._unlockTok) continue;
      if (el.paused || el.ended) return el;
    }
    if (list.length < 2) {
      var extra = makeClickElement(kind);
      list.push(extra);
      return extra;
    }
    return list[0];
  }
  function stopMp3All() {
    mp3ActiveVoices.forEach(function (entry) {
      entry.cancelled = true;
      try { entry.el.pause(); } catch (e) {}
      try { if (entry.el.currentTime !== 0) entry.el.currentTime = 0; } catch (e) {}
      try { if (entry.startVol) entry.el.volume = entry.startVol; } catch (e) {}
    });
    mp3ActiveVoices = [];
    clickActive.forEach(function (entry) {
      try { entry.el.pause(); } catch (e) {}
      try { if (entry.el.currentTime !== 0) entry.el.currentTime = 0; } catch (e) {}
    });
    clickActive = [];
  }
  function mp3NoteOff(midi) {
    for (var i = mp3ActiveVoices.length - 1; i >= 0; i--) {
      var entry = mp3ActiveVoices[i];
      if (entry.kind === 'chord') continue; // one-shot chord preview: rings out / stopAll only
      if (midi != null && entry.midi !== midi) continue;
      if (entry.releasing) continue;
      if (state.sustain) { entry.sustained = true; continue; }
      mp3FadeRelease(entry);
    }
  }

  /* One-shot chord playback in the MP3 fallback: ONE <audio> element with the
     pre-mixed chord MP3 -> a single .play() starts every note together (zero
     inter-note gap) and playbackRate transposes the whole chord (<= +-1 st at
     octave 4). Returns one result object per requested note (same length as the
     Web Audio playChord return value) sharing the same element. */
  function playMp3Chord(match, midis, vel, opts) {
    ensureMp3Assets();
    var el = getOrCreateChordElement(match.key);
    if (!el) return null;
    playStats.mp3Chords++;
    chordPlayCount++;
    claimUnlocking(el);
    ensureMediaReady(el);
    try {
      el.preservesPitch = false; el.webkitPreservesPitch = false; el.mozPreservesPitch = false;
      el.playbackRate = match.rate;
    } catch (e) {}
    var vol = clamp(state.volume * (vel == null ? 0.84 : vel), 0, 1) * 0.95;
    try { el.volume = vol; } catch (e) {}
    // A paused element parked at 0 (readyState >= 2) starts immediately with
    // .play() and needs NO seek.
    var free = (el.paused || el.ended);
    if (!free || el.currentTime !== 0) {
      try { el.currentTime = 0; } catch (e) {}
    }
    var startedAt = nowMs();
    var p = null;
    try { p = el.play(); } catch (e) { handlePlayRejection(e, 'chord'); }
    if (p && typeof p.then === 'function') {
      p.then(function () { if (el.dataset) el.dataset.unlocked = '1'; })
        .catch(function (err) { handlePlayRejection(err, 'chord'); });
    }
    var entry = {
      id: ++mp3VoiceSeq, kind: 'chord', el: el, midi: midis[midis.length - 1], root: match.bankRootPc,
      rate: match.rate, chordKey: match.key, notes: midis.length, startedAt: startedAt,
      sustained: false, releasing: false, startVol: vol, tag: (opts && opts._tag) || null
    };
    mp3ActiveVoices.push(entry);
    enforceMp3VoiceCap();
    var out = [];
    for (var i = 0; i < midis.length; i++) {
      out.push({
        mp3: true, chord: true, midi: midis[i], root: match.bankRootPc, rate: match.rate,
        delta: match.delta, key: match.key, quality: match.quality, file: match.url,
        el: el, startedAt: startedAt, notes: midis.length
      });
    }
    return out;
  }
  function mp3ReleaseSustained() {
    for (var i = mp3ActiveVoices.length - 1; i >= 0; i--) {
      var entry = mp3ActiveVoices[i];
      if (!entry.sustained || entry.releasing) continue;
      mp3FadeRelease(entry);
    }
  }

  function playClickFallback(accent) {
    try {
      var kind = accent ? 'hi' : 'lo';
      var el = findFreeClick(kind);
      if (!el) return { click: true, fallback: true, ok: false };
      claimUnlocking(el);
      ensureMediaReady(el);
      el.volume = clamp(state.volume, 0, 1);
      var free = (el.paused || el.ended);
      if (!free || el.currentTime !== 0) {
        try { el.currentTime = 0; } catch (e) {}
      }
      var p = null;
      try { p = el.play(); } catch (e) { handlePlayRejection(e, 'click'); }
      if (p && typeof p.then === 'function') {
        p.then(function () { if (el.dataset) el.dataset.unlocked = '1'; })
          .catch(function (err) { handlePlayRejection(err, 'click'); });
      }
      clickActive.push({ el: el, startedAt: nowMs() });
      playStats.mp3Clicks++;
      return { click: true, fallback: true, ok: true, file: CLICK_FILES[kind], el: el };
    } catch (e) {
      handlePlayRejection(e, 'click');
      return { click: true, fallback: true, ok: false };
    }
  }

  /* ------------------------------------------------ public play / noteOff */
  function playNote(midi, opts) {
    opts = opts || {};
    if (midi == null || isNaN(midi)) return null;
    midi = Math.round(Number(midi));
    var tEntry = nowMs();
    markAudioActivity();
    playStats.noteCalls++;
    playStats.lastNoteAt = tEntry;
    var vel = opts.velocity != null ? clamp(Number(opts.velocity), 0, 1) : 0.85;
    var instrument = opts.instrument || state.instrument;
    attachListeners();
    if (customAdapters[instrument]) {
      try {
        return customAdapters[instrument].playNote(midi, { velocity: vel, duration: opts.duration, sustain: opts.sustain, volume: state.volume }, { ctx: ensureContext() });
      } catch (e) {
        reportError('音源アダプタ「' + instrument + '」の再生に失敗しました。標準音源を使用します。', e);
      }
    }
    var c = null;
    if (engineMode === 'webaudio') c = ensureContext();
    if (c) {
      resumeContext();
      var freq = midiToFreq(midi);
      try {
        var v;
        if (instrument === 'synth') v = playSynthNote(c, freq, midi, vel, opts);
        else if (instrument === 'eguitar') v = playEGuitarNote(c, freq, midi, vel, opts);
        else if (instrument === 'aguitar') v = playAGuitarNote(c, freq, midi, vel, opts);
        else {
          v = playSampleNote(c, midi, vel, opts);
          if (!v) v = playPianoFallbackNote(c, freq, midi, vel, opts); // until Salamander is decoded / if blocked
        }
        if (v && opts.hold) v.held = true;
        if (v && opts._tag) v.tag = opts._tag;
        playStats.webaudioNotes++;
        perf.noteOns++;
        perf.lastNoteOnAt = tEntry;
        var lat = nowMs() - tEntry;
        perf.lastCallLatencyMs = lat;
        if (lat > perf.maxCallLatencyMs) perf.maxCallLatencyMs = lat;
        return v;
      } catch (e) {
        // Stay on Web Audio: dropping to <audio> here would trigger the iOS Now
        // Playing / Dynamic Island bar. Use the lightweight Web Audio synth as
        // the fallback voice on the same context instead.
        try {
          var fbVoice = playPianoFallbackNote(c, midiToFreq(midi), midi, vel, opts);
          if (fbVoice) {
            if (opts._tag) fbVoice.tag = opts._tag;
            playStats.webaudioNotes++;
            perf.noteOns++;
            perf.lastNoteOnAt = tEntry;
            return fbVoice;
          }
        } catch (e2) {
          reportError('Web Audio での再生に失敗しました（フォールバック再生も失敗）。', e2);
        }
        return null; // never touches <audio> while AudioContext is usable
      }
    }
    // Only reached when Web Audio is truly unavailable: window.AudioContext is
    // undefined, or AudioContext initialization failed (ensureContext already
    // set AC_CTOR = null and engineMode = 'mp3').
    engineMode = 'mp3';
    if (typeof document !== 'undefined') ensureMp3Assets();
    var mv = playMp3Note(midi, vel, opts);
    perf.noteOns++;
    perf.lastNoteOnAt = tEntry;
    var lat2 = nowMs() - tEntry;
    perf.lastCallLatencyMs = lat2;
    if (lat2 > perf.maxCallLatencyMs) perf.maxCallLatencyMs = lat2;
    return mv;
  }
  function noteOn(midi, opts) { return playNote(midi, opts); }

  /* noteOff(midi?, opts?): release held voices (natural damper fade).
     With sustain pedal ON the voice is marked sustained and keeps ringing
     until the pedal is released (or the sample ends on its own). */
  function noteOff(midi, opts) {
    var t = nowMs();
    perf.noteOffs++;
    perf.lastNoteOffAt = t;
    var m = (midi == null || isNaN(midi)) ? null : Math.round(Number(midi));
    activeVoices.slice().forEach(function (v) {
      if (v.released) return;
      if (m != null && v.midi !== m) return;
      if (state.sustain) { v.sustained = true; return; }
      releaseVoice(v, NOTE_OFF_FADE);
    });
    mp3NoteOff(m);
    return true;
  }

  function playChord(midis, opts) {
    opts = opts || {};
    markAudioActivity();
    playStats.chordCalls++;
    perf.chords++;
    var list = (midis || []).filter(function (m) { return m != null && !isNaN(m); }).map(function (m) { return Math.round(Number(m)); });
    if (!list.length) return [];
    var strum = opts.strum != null ? opts.strum : 0; // 0 = every note at once
    var instrument = opts.instrument || state.instrument;
    var isAdapter = !!customAdapters[instrument];
    attachListeners();

    // 1) Web Audio: snapshot ONE ctx.currentTime and hand it to every voice as
    //    opts._at -> every AudioBufferSourceNode/OscillatorNode start(t0) on the
    //    same sample. Also resumed here so a suspended context never delays the
    //    first note.
    if (!isAdapter) {
      var c = (engineMode === 'webaudio') ? ensureContext() : null;
      if (c) {
        resumeContext();
        var at = (opts._at != null && isFinite(opts._at)) ? Number(opts._at) : c.currentTime;
        var shared = {};
        for (var k in opts) shared[k] = opts[k];
        shared._at = at; // only the voices fired in this tick share the snapshot
        var out = [];
        list.forEach(function (m, i) {
          if (strum > 0 && i > 0) setTimeout(function () { playNote(m, opts); }, i * strum * 1000);
          else out.push(playNote(m, shared));
        });
        return out;
      }
    }

    // 2) MP3 fallback (iPhone WKWebView, AudioContext undefined): one pre-mixed
    //    chord MP3 in ONE <audio> element = all notes from a single .play().
    if (!isAdapter && strum <= 0 && typeof document !== 'undefined') {
      engineMode = 'mp3';
      var match = findChordBankMatch(list);
      if (match) {
        var chordRes = playMp3Chord(match, list, opts.velocity, opts);
        if (chordRes) {
          perf.noteOns += list.length;
          perf.lastNoteOnAt = nowMs();
          var latC = nowMs();
          perf.lastCallLatencyMs = latC;
          return chordRes;
        }
      }
      chordFallbackCount++;
    }

    // 3) Unmatched voicing (slash / inversion / tension) or strum > 0 / adapter:
    //    per-note playback (still synchronous, strum 0 by default).
    var out2 = [];
    list.forEach(function (m, i) {
      if (strum > 0 && i > 0) setTimeout(function () { playNote(m, opts); }, i * strum * 1000);
      else out2.push(playNote(m, opts));
    });
    return out2;
  }

  var arpeggioRun = 0;
  var arpeggioTimers = [];
  function stopArpeggio() {
    arpeggioRun++;
    arpeggioTimers.forEach(function (t) { clearTimeout(t); });
    arpeggioTimers = [];
    if (arpeggioActive) {
      arpeggioActive = false;
      if (liveAudioCount() === 0) noteSilenceStarted();
    }
  }
  function playArpeggio(midis, opts) {
    opts = opts || {};
    var list = (midis || []).filter(function (m) { return m != null && !isNaN(m); });
    if (!list.length) return;
    stopArpeggio();
    var run = ++arpeggioRun;
    var interval = opts.interval != null ? opts.interval : 0.22;
    arpeggioActive = true; // keep the context awake while notes are scheduled
    markAudioActivity();
    list.forEach(function (m, i) {
      var t = setTimeout(function () {
        if (run !== arpeggioRun) return;
        playNote(m, Object.assign({}, opts, { velocity: opts.velocity != null ? opts.velocity : 0.8 }));
        if (i >= list.length - 1) arpeggioActive = false; // last note scheduled; its voice now keeps the countdown
        if (typeof opts.onNote === 'function') { try { opts.onNote(m, i); } catch (e) {} }
      }, i * interval * 1000);
      arpeggioTimers.push(t);
    });
    var td = setTimeout(function () {
      if (run !== arpeggioRun) return;
      arpeggioActive = false;
      if (liveAudioCount() === 0) noteSilenceStarted();
      if (typeof opts.onDone === 'function') { try { opts.onDone(); } catch (e) {} }
    }, list.length * interval * 1000 + 120);
    arpeggioTimers.push(td);
  }

  function playClick(accent, opts) {
    opts = opts || {};
    markAudioActivity();
    playStats.clickCalls++;
    playStats.lastClickAt = nowMs();
    attachListeners();
    var c = (engineMode === 'webaudio') ? ensureContext() : null;
    if (c) {
      try {
        resumeContext();
        var t0 = c.currentTime;
        var o = c.createOscillator();
        o.type = accent ? 'square' : 'sine';
        o.frequency.value = accent ? 1568 : 1046;
        var g = c.createGain();
        var peak = 0.16 * (accent ? 1.15 : 0.85) * clamp(state.volume, 0, 1);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(Math.max(0.0002, peak), t0 + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.045);
        o.connect(g); g.connect(master);
        o.start(t0); o.stop(t0 + 0.06);
        playStats.webaudioClicks++;
        return { click: true, ok: true, engine: 'webaudio', file: 'Web Audio 合成' };
      } catch (e) {
        // Never fall back to <audio> while Web Audio is usable: try a bare
        // oscillator straight to the destination instead.
        try {
          var tf = c.currentTime;
          var of = c.createOscillator();
          of.type = accent ? 'square' : 'sine';
          of.frequency.value = accent ? 1568 : 1046;
          var gf = c.createGain();
          gf.gain.setValueAtTime(Math.max(0.0002, 0.14 * clamp(state.volume, 0, 1)), tf);
          gf.gain.exponentialRampToValueAtTime(0.0001, tf + 0.045);
          of.connect(gf); gf.connect(c.destination);
          of.start(tf); of.stop(tf + 0.06);
          playStats.webaudioClicks++;
          return { click: true, ok: true, engine: 'webaudio', file: 'Web Audio 合成' };
        } catch (e2) {
          return { click: true, ok: false };
        }
      }
    }
    // Web Audio unavailable (AudioContext undefined / init failed): <audio> fallback.
    return playClickFallback(accent);
  }

  /* ------------------------------------------------ adapter API */
  function registerAdapter(name, adapter) {
    if (!name || !adapter || typeof adapter.playNote !== 'function') return false;
    customAdapters[name] = adapter;
    return true;
  }
  function unregisterAdapter(name) { delete customAdapters[name]; }
  function getAdapters() { return Object.keys(customAdapters); }

  /* ------------------------------------------------ info / debug */
  function init() {
    // Tell iOS the session type (default ambient) and wipe any media session
    // handlers before anything can play.
    applyAudioSessionMode();
    clearMediaSession();
    attachListeners();
    if (!AC_CTOR) {
      engineMode = 'mp3';
      if (typeof document !== 'undefined') { ensureMp3Assets(); startChordBankPreload(); }
    } else {
      // Start async Salamander loading right away; never blocks the UI.
      startSampleLoad();
    }
    initialized = true;
    return { engine: engineMode, hasWebAudio: !!AC_CTOR, loadState: sampleLoadState };
  }
  function getEngine() { return (AC_CTOR && engineMode === 'webaudio') ? 'webaudio' : 'mp3'; }
  function hasWebAudio() { return !!(AC_CTOR && engineMode === 'webaudio'); }
  /* Settings status: is Web Audio available, and if not, why?
     - available true  -> AudioContext: あり (engine Web Audio, <audio> untouched)
     - error true      -> AudioContext: なし（初期化エラー）-> <audio> MP3 fallback
     - both false      -> AudioContext: なし (window.AudioContext undefined) -> <audio> MP3 */
  function getAudioContextStatus() {
    if (AC_CTOR && engineMode === 'webaudio') return { available: true, error: false, apiPresent: true };
    if (AC_CTOR) return { available: false, error: true, apiPresent: true, stage: audioInitError ? audioInitError.stage : '', name: audioInitError ? audioInitError.name : '' };
    if (audioInitError) return { available: false, error: true, apiPresent: HAS_AC_API, stage: audioInitError.stage || '', name: audioInitError.name || '' };
    return { available: false, error: false, apiPresent: HAS_AC_API };
  }
  /* Settings diagnostic line (measured, not guessed): how many <audio> elements
     exist right now, what navigator.audioSession.type is (or 非対応), and the
     live AudioContext state (running / suspended / not-created). */
  function getAudioDiagnostics() {
    var as = getAudioSessionInfo();
    return {
      audioElements: countAudioElements(),
      audioSessionSupported: as.supported,
      audioSession: as.supported ? (as.actual || as.mode) : '非対応',
      audioSessionMode: as.mode,
      ctxState: ctx ? ctx.state : 'not-created',
      mediaSessionSupported: mediaSessionInfo.supported,
      mediaSessionClearCount: mediaSessionInfo.clearCount,
      idleSuspendedByUs: idleSuspendedByUs
    };
  }
  function getActiveVoiceCount() { return liveWebAudioVoices() + mp3ActiveVoices.length; }
  function getLastPlayError() { return lastPlayError; }
  function getPerfMetrics() {
    return {
      loadState: sampleLoadState,
      decodedBuffers: Object.keys(sampleBuffers).length,
      totalSamples: SAMPLE_ROOTS.length,
      decodedMemoryBytes: sampleDecodeStats.bytesDecoded,
      activeVoices: liveWebAudioVoices(),
      activeMp3Voices: mp3ActiveVoices.length,
      activeNodes: activeNodeCount,
      peakVoices: peakVoiceCount,
      maxVoices: MAX_VOICES,
      totalVoicesCreated: totalVoicesCreated,
      totalVoicesFinalized: totalVoicesFinalized,
      lastCallLatencyMs: perf.lastCallLatencyMs,
      maxCallLatencyMs: perf.maxCallLatencyMs,
      lastStartOffsetMs: perf.lastStartOffsetMs,
      maxStartOffsetMs: perf.maxStartOffsetMs,
      noteOns: perf.noteOns,
      noteOffs: perf.noteOffs,
      chords: perf.chords,
      sampleDecodeMs: Math.round(sampleDecodeStats.totalMs),
      lastDecodeMs: Math.round(sampleDecodeStats.lastDecodeMs),
      lastDecodedFile: sampleDecodeStats.lastFile,
      coreReadyMs: sampleDecodeStats.coreReadyAt ? Math.round(sampleDecodeStats.coreReadyAt - sampleDecodeStats.startedAt) : null,
      readyMs: sampleDecodeStats.readyAt ? Math.round(sampleDecodeStats.readyAt - sampleDecodeStats.startedAt) : null
    };
  }
  function getSamplesInfo() {
    return {
      credit: SAMPLE_CREDIT, source: SAMPLE_SOURCE_URL,
      roots: SAMPLE_ROOTS.slice(), files: SAMPLE_FILES, core: CORE_ROOTS.slice(), peripheral: PERIPHERAL_ROOTS.slice(),
      state: sampleLoadState, order: sampleLoadingOrder.slice(),
      decoded: Object.keys(sampleBuffers).length, failed: sampleDecodeStats.failed,
      fetchBlocked: sampleFetchBlocked
    };
  }
  function getDebugState() {
    var noteCount = 0, unlockedCount = 0, brokenCount = 0;
    Object.keys(mp3Pool).forEach(function (k) {
      mp3Pool[k].forEach(function (el) {
        noteCount++;
        if (el.dataset && el.dataset.unlocked === '1') unlockedCount++;
        if (el.dataset && el.dataset.broken === '1') brokenCount++;
      });
    });
    var clickCount = 0, clicksUnlocked = 0;
    collectClickElements().forEach(function (el) {
      clickCount++;
      if (el.dataset && el.dataset.unlocked === '1') clicksUnlocked++;
      if (el.dataset && el.dataset.broken === '1') brokenCount++;
    });
    var chordCount = 0, chordsUnlocked = 0, chordsLoaded = 0, chordsBroken = 0, activeChordVoices = 0;
    Object.keys(chordEls).forEach(function (k) {
      var cel = chordEls[k];
      if (!cel) return;
      chordCount++;
      if (cel.dataset && cel.dataset.unlocked === '1') chordsUnlocked++;
      if (cel.dataset && cel.dataset.broken === '1') chordsBroken++;
      if (cel.readyState >= 2) chordsLoaded++;
    });
    for (var av = 0; av < mp3ActiveVoices.length; av++) if (mp3ActiveVoices[av].kind === 'chord') activeChordVoices++;
    return {
      engine: getEngine(),
      hasWebAudio: hasWebAudio(),
      audioContextApi: HAS_AC_API,
      audioContextStatus: getAudioContextStatus(),
      initError: audioInitError ? { stage: audioInitError.stage, name: audioInitError.name, message: audioInitError.message } : null,
      contextState: ctx ? ctx.state : 'not-created',
      contextCount: ctx ? 1 : 0,
      audioSession: getAudioSessionInfo(),
      mediaSession: {
        supported: mediaSessionInfo.supported, cleared: mediaSessionInfo.cleared,
        clearCount: mediaSessionInfo.clearCount, playbackState: (function () { try { return (typeof navigator !== 'undefined' && navigator.mediaSession) ? navigator.mediaSession.playbackState : null; } catch (e) { return null; } })()
      },
      audioElements: countAudioElements(),
      idleSuspend: {
        idleMs: IDLE_SUSPEND_MS, timerArmed: !!idleSuspendTimer, suspendedByUs: idleSuspendedByUs,
        sinceLastActivityMs: lastAudioActivityAt ? Math.round(nowMs() - lastAudioActivityAt) : null,
        busyHolds: Object.keys(busyHolds), arpeggioActive: !!arpeggioActive
      },
      instrument: state.instrument,
      volume: state.volume,
      sustain: state.sustain,
      activeVoices: liveWebAudioVoices(),
      activeMp3Voices: mp3ActiveVoices.length,
      activeNodes: activeNodeCount,
      masterNodes: (master ? 1 : 0) + (limiter ? 1 : 0),
      maxVoices: MAX_VOICES,
      peakVoices: peakVoiceCount,
      totalVoicesCreated: totalVoicesCreated,
      totalVoicesFinalized: totalVoicesFinalized,
      adapters: getAdapters(),
      wakePlayed: wakeBufferPlayed,
      loadState: sampleLoadState,
      samples: {
        total: SAMPLE_ROOTS.length,
        decoded: Object.keys(sampleBuffers).length,
        failed: sampleDecodeStats.failed,
        coreDecoded: sampleCoreDecoded,
        loadOrder: sampleLoadingOrder.slice(),
        coreRoots: CORE_ROOTS.slice(),
        roots: SAMPLE_ROOTS.slice(),
        totalDecodeMs: Math.round(sampleDecodeStats.totalMs),
        lastDecodeMs: Math.round(sampleDecodeStats.lastDecodeMs),
        lastDecodedFile: sampleDecodeStats.lastFile,
        decodedMemoryBytes: sampleDecodeStats.bytesDecoded,
        sourceBytes: sampleDecodeStats.bytesSource,
        coreReadyMs: sampleDecodeStats.coreReadyAt ? Math.round(sampleDecodeStats.coreReadyAt - sampleDecodeStats.startedAt) : null,
        readyMs: sampleDecodeStats.readyAt ? Math.round(sampleDecodeStats.readyAt - sampleDecodeStats.startedAt) : null,
        fetchBlocked: sampleFetchBlocked,
        credit: SAMPLE_CREDIT,
        source: SAMPLE_SOURCE_URL
      },
      mp3: {
        preloaded: mp3Preloaded, noteElements: noteCount, notesUnlocked: unlockedCount,
        clickElements: clickCount, clicksUnlocked: clicksUnlocked, brokenElements: brokenCount,
        clickFiles: CLICK_FILES, perNote: mp3BasePerRoot, roots: SAMPLE_ROOTS.length,
        extraNoteElements: mp3ExtraCreated, activeVoices: mp3ActiveVoices.length,
        chordElements: chordCount, chordElementsUnlocked: chordsUnlocked, chordElementsLoaded: chordsLoaded,
        chordElementsBroken: chordsBroken, chordBankTotal: Object.keys(CHORD_FILES).length,
        chordPreloadStarted: chordPreloadStarted, chordPlays: chordPlayCount, chordFallbacks: chordFallbackCount,
        activeChordVoices: activeChordVoices,
        chordFiles: CHORD_FILES, chordQualities: CHORD_BANK.qualities.map(function (q) { return q.id; }),
        chordRoots: CHORD_BANK.roots.map(function (r) { return { pc: r.pc, label: r.label, prefix: r.prefix, midi: r.midi }; })
      },
      lastPlayError: lastPlayError,
      playErrorCount: playErrorSeq,
      blockedNoticeShown: blockedNoticeShown,
      playStats: getPlayStats(),
      perf: getPerfMetrics()
    };
  }

  /* ---------------------------------------- audio-file decode / playback bus
     Used by the audio-to-chord player (decodeAudioData + Web Audio buffer
     playback). Keeps the single-AudioContext / no-<audio> policy intact. */
  function getAnalysisContext() {
    if (engineMode !== 'webaudio') return null;
    attachListeners();
    var c = ensureContext();
    if (c) resumeContext();
    return c;
  }
  function decodeAudioData(arrayBuffer) {
    return new Promise(function (resolve, reject) {
      var c = getAnalysisContext();
      if (!c || typeof c.decodeAudioData !== 'function') {
        reject(new Error('Web Audio decodeAudioData is not available'));
        return;
      }
      var done = false;
      function ok(buf) { if (!done) { done = true; resolve(buf); } }
      function ng(err) { if (!done) { done = true; reject(err || new Error('decode failed')); } }
      var p = null;
      try {
        p = c.decodeAudioData(arrayBuffer, ok, ng);
      } catch (e) { ng(e); return; }
      if (p && typeof p.then === 'function') p.then(ok, ng);
    });
  }
  function getPlaybackTarget() {
    if (engineMode !== 'webaudio') return null;
    attachListeners();
    var c = ensureContext();
    if (!c) return null;
    resumeContext();
    markAudioActivity();
    return { ctx: c, destination: master || c.destination };
  }

  return {
    init: init,
    hasWebAudio: hasWebAudio,
    getAnalysisContext: getAnalysisContext,
    decodeAudioData: decodeAudioData,
    getPlaybackTarget: getPlaybackTarget,
    getEngine: getEngine,
    getAudioContextStatus: getAudioContextStatus,
    getAudioDiagnostics: getAudioDiagnostics,
    setAudioSessionMode: setAudioSessionMode,
    getAudioSessionInfo: getAudioSessionInfo,
    setBusyHold: setBusyHold,
    setInstrument: setInstrument,
    getInstrument: getInstrument,
    setVolume: setVolume,
    getVolume: getVolume,
    setSustain: setSustain,
    getSustain: getSustain,
    playNote: playNote,
    noteOn: noteOn,
    noteOff: noteOff,
    playChord: playChord,
    playArpeggio: playArpeggio,
    stopArpeggio: stopArpeggio,
    stopAll: stopAll,
    stopTaggedVoices: stopTaggedVoices,
    playClick: playClick,
    unlock: unlock,
    prewarmChord: prewarmChord,
    findChordBankMatch: findChordBankMatch,
    getInitError: getInitError,
    preloadSamples: preloadSamples,
    getLoadState: getLoadState,
    getSamplesInfo: getSamplesInfo,
    getPerfMetrics: getPerfMetrics,
    registerAdapter: registerAdapter,
    unregisterAdapter: unregisterAdapter,
    getAdapters: getAdapters,
    setErrorHandler: setErrorHandler,
    getActiveVoiceCount: getActiveVoiceCount,
    getLastPlayError: getLastPlayError,
    getPlayStats: getPlayStats,
    resetPlayStats: resetPlayStats,
    getDebugState: getDebugState,
    SAMPLE_CREDIT: SAMPLE_CREDIT,
    SAMPLE_SOURCE_URL: SAMPLE_SOURCE_URL,
    CHORD_BANK: CHORD_BANK,
    INSTRUMENTS: ['piano', 'synth', 'eguitar', 'aguitar']
  };
});
