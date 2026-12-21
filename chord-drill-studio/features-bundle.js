/* =========================================================================
   Chord Drill Studio — features-bundle.js
   Bundled to keep the mini-app folder at <= 80 files (mini-app packaging limit)
   while preserving every JS file verbatim:
     data.js + songdb-data.js + songdb.js + midi.js
   Globals: window.ChordData, window.SongDBData, window.SongDBLib, window.ChordMidi
   ========================================================================= */

/* -----------------------------------------------------------------------
   >>> data.js
   ----------------------------------------------------------------------- */
/* =========================================================================
   Chord Drill Studio — data.js
   Curated & systematic chord library, standard progressions, ChordTube-style
   sample song (clearly marked as AI-estimated sample data), curated guitar
   forms and a dynamic guitar fingering fallback calculator.
   Depends on window.Theory (theory.js).
   ========================================================================= */
(function (root, factory) {
  var api = factory(root.Theory);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.ChordData = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Theory) {
  'use strict';

  var ROOTS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  var ROOT_FILTERS = [
    { pc: 0, label: 'C' }, { pc: 1, label: 'C#/Db' }, { pc: 2, label: 'D' }, { pc: 3, label: 'Eb/D#' },
    { pc: 4, label: 'E' }, { pc: 5, label: 'F' }, { pc: 6, label: 'F#/Gb' }, { pc: 7, label: 'G' },
    { pc: 8, label: 'Ab/G#' }, { pc: 9, label: 'A' }, { pc: 10, label: 'Bb/A#' }, { pc: 11, label: 'B' }
  ];

  var CATEGORIES = [
    { id: 'all', label: 'すべて' },
    { id: 'major', label: 'メジャー' },
    { id: 'minor', label: 'マイナー' },
    { id: 'seventh', label: 'セブンス' },
    { id: 'extension', label: 'テンション' },
    { id: 'other', label: 'sus・dim・aug' }
  ];
  var DIFFICULTY_LABELS = { 1: '初級', 2: '中級', 3: '上級' };
  var DIFFICULTY_FILTERS = [
    { id: 'all', label: 'すべて' },
    { id: '1', label: '初級' },
    { id: '2', label: '中級' },
    { id: '3', label: '上級' }
  ];

  // Core types across all 12 roots
  var CORE_TYPES = [
    { suffix: '', key: 'major', diff: 1, cat: 'major' },
    { suffix: 'm', key: 'minor', diff: 1, cat: 'minor' },
    { suffix: '7', key: 'dom7', diff: 1, cat: 'seventh' },
    { suffix: 'maj7', key: 'maj7', diff: 1, cat: 'seventh' },
    { suffix: 'm7', key: 'min7', diff: 1, cat: 'seventh' },
    { suffix: 'sus4', key: 'sus4', diff: 2, cat: 'other' },
    { suffix: 'sus2', key: 'sus2', diff: 2, cat: 'other' },
    { suffix: 'add9', key: 'add9', diff: 2, cat: 'extension' },
    { suffix: 'm7b5', key: 'm7b5', diff: 2, cat: 'seventh' },
    { suffix: 'dim', key: 'dim', diff: 2, cat: 'other' },
    { suffix: 'aug', key: 'aug', diff: 2, cat: 'other' },
    { suffix: '6', key: '6', diff: 2, cat: 'extension' }
  ];
  // Extended types across common roots
  var EXT_ROOTS = ['C', 'F', 'G', 'Bb', 'Eb', 'D', 'A', 'E'];
  var EXT_TYPES = [
    { suffix: 'm6', key: 'm6', diff: 2, cat: 'extension' },
    { suffix: '9', key: 'dom9', diff: 3, cat: 'extension' },
    { suffix: 'maj9', key: 'maj9', diff: 3, cat: 'extension' },
    { suffix: 'm9', key: 'min9', diff: 3, cat: 'extension' },
    { suffix: '11', key: 'dom11', diff: 3, cat: 'extension' },
    { suffix: '13', key: 'dom13', diff: 3, cat: 'extension' },
    { suffix: '7sus4', key: '7sus4', diff: 3, cat: 'extension' },
    { suffix: 'dim7', key: 'dim7', diff: 3, cat: 'seventh' },
    { suffix: 'mM7', key: 'mmaj7', diff: 3, cat: 'seventh' },
    { suffix: 'aug7', key: 'aug7', diff: 3, cat: 'seventh' },
    { suffix: '5', key: '5', diff: 1, cat: 'other' }
  ];

  // ------------------------------------------------------------ CHORD LIBRARY
  var seen = {};
  var CHORDS = [];
  function addChord(rootName, t) {
    var symbol = rootName + t.suffix;
    var parsed = Theory.parseChord(symbol);
    if (!parsed.supported) return;
    var id = parsed.canonical;
    if (seen[id]) return;
    seen[id] = 1;
    CHORDS.push({
      id: id, symbol: symbol, display: parsed.display,
      root: parsed.root, rootPc: parsed.rootPc, quality: parsed.quality,
      qualityKey: parsed.qualityKey, typeLabel: parsed.label, typeName: parsed.label,
      notes: parsed.notes, intervals: parsed.intervals, bass: parsed.bass,
      canonical: parsed.canonical,
      difficulty: t.diff, category: t.cat,
      feature: Theory.chordFeature(parsed),
      favoriteKey: 'chord:' + id
    });
  }
  ROOTS.forEach(function (r) { CORE_TYPES.forEach(function (t) { addChord(r, t); }); });
  EXT_ROOTS.forEach(function (r) { EXT_TYPES.forEach(function (t) { addChord(r, t); }); });
  // Flat-spelled enharmonic aliases (Db / Gb / Ab) — display and note spelling stay flat-spelled
  // (e.g. Dbmaj7 is kept as "Db F Ab C" and never converted to C#maj7).
  ['Db', 'Gb', 'Ab'].forEach(function (r) {
    [
      { suffix: '', diff: 1, cat: 'major' }, { suffix: 'm', diff: 1, cat: 'minor' },
      { suffix: '7', diff: 1, cat: 'seventh' }, { suffix: 'maj7', diff: 1, cat: 'seventh' },
      { suffix: 'm7', diff: 1, cat: 'seventh' }, { suffix: 'sus4', diff: 2, cat: 'other' },
      { suffix: 'add9', diff: 2, cat: 'extension' }, { suffix: 'm7b5', diff: 2, cat: 'seventh' }
    ].forEach(function (t) { addChord(r, t); });
  });
  // A couple of popular slash / tension chords shown in ChordTube examples
  [['C', '/E', 2, 'major'], ['C', 'add9/E', 3, 'extension'], ['G', '/B', 2, 'major'], ['F', '/G', 2, 'major'], ['E', '7/G#', 3, 'seventh']].forEach(function (a) {
    var sym = a[0] + a[1];
    var p = Theory.parseChord(sym);
    if (p.supported && !seen[p.canonical]) {
      seen[p.canonical] = 1;
      CHORDS.push({
        id: p.canonical, symbol: sym, display: sym, root: p.root, rootPc: p.rootPc, quality: p.quality,
        qualityKey: p.qualityKey, typeLabel: p.label, typeName: p.label, notes: p.notes, intervals: p.intervals,
        bass: p.bass, canonical: p.canonical, difficulty: a[2], category: a[3],
        feature: Theory.chordFeature(p), favoriteKey: 'chord:' + p.canonical
      });
    }
  });

  var CHORD_BY_ID = {};
  CHORDS.forEach(function (c) { CHORD_BY_ID[c.id] = c; });

  // -------------------------------------------------------- BUILTIN PROGRESSIONS
  // Each progression stores structured chord events (beats) plus metadata.
  var PROGRESSIONS = [
    {
      id: 'prog-basic', name: '基本進行', subtitle: 'I – vi – IV – V', key: 'C', bpm: 100, beatsPerBar: 4,
      chords: ['C', 'Am', 'F', 'G'], degrees: ['I', 'vi', 'IV', 'V'], difficulty: 1, category: 'basic',
      description: '最初に覚えたい王道の4コード。C → Am → F → G は多くの曲で使われます。',
      memo: '1小節1コード（4拍）で練習しやすい定番進行。'
    },
    {
      id: 'prog-ouji', name: '王道進行', subtitle: 'IV – V – iii – vi（4536）', key: 'C', bpm: 100, beatsPerBar: 4,
      chords: ['F', 'G', 'Em', 'Am'], degrees: ['IV', 'V', 'iii', 'vi'], difficulty: 2, category: 'jpop',
      description: 'J-POPで最も有名な「王道進行」。切なさと盛り上がりを両立します。',
      memo: '定番の「4536」。最後を Am7 にしても気持ちいい。'
    },
    {
      id: 'prog-komuro', name: '小室進行', subtitle: 'vi – IV – V – I', key: 'C', bpm: 104, beatsPerBar: 4,
      chords: ['Am', 'F', 'G', 'C'], degrees: ['vi', 'IV', 'V', 'I'], difficulty: 1, category: 'jpop',
      description: '小室哲哉氏の楽曲で多用された進行。哀愁から明るい解決へ向かいます。',
      memo: 'マイナー始まりの王道。'
    },
    {
      id: 'prog-canon', name: 'カノン進行', subtitle: 'I – V – vi – iii – IV – I – IV – V', key: 'C', bpm: 96, beatsPerBar: 4,
      chords: ['C', 'G', 'Am', 'Em', 'F', 'C', 'F', 'G'], degrees: ['I', 'V', 'vi', 'iii', 'IV', 'I', 'IV', 'V'], difficulty: 2, category: 'jpop',
      description: 'パッヘルベルのカノンを由来とする8コード進行。J-POPでも定番です。',
      memo: '8小節。少し長いので練習速度0.75xから始めるのもおすすめ。'
    },
    {
      id: 'prog-marusa', name: '丸サ進行', subtitle: 'IVM7 – V7 – III7 – vi7', key: 'C', bpm: 108, beatsPerBar: 4,
      chords: ['Fmaj7', 'G7', 'E7', 'Am7'], degrees: ['IVM7', 'V7', 'III7', 'vi7'], difficulty: 3, category: 'jpop',
      description: '「丸の内サディスティック」由来の進行。III7（セカンダリードミナント）が独特の色気を出します。',
      memo: 'E7 は V7/vi（セカンダリードミナント）。'
    },
    {
      id: 'prog-251', name: '2-5-1（ツーファイブ）', subtitle: 'ii7 – V7 – Imaj7', key: 'C', bpm: 92, beatsPerBar: 4,
      chords: ['Dm7', 'G7', 'Cmaj7'], degrees: ['ii7', 'V7', 'Imaj7'], difficulty: 2, category: 'jazz',
      description: 'ジャズの基本進行。ii → V → I の流れはあらゆるジャンルに応用できます。',
      memo: 'ツーファイブワン。'
    },
    {
      id: 'prog-251-minor', name: '2-5-1（マイナー）', subtitle: 'iiø7 – V7 – i7', key: 'Am', bpm: 92, beatsPerBar: 4,
      chords: ['Bm7b5', 'E7', 'Am7'], degrees: ['iiø7', 'V7', 'i7'], difficulty: 3, category: 'jazz',
      description: 'マイナーキーの2-5-1。ハーフディミニッシュとドミナント7thの緊張感が特徴です。',
      memo: 'Aマイナーキーでの練習。'
    },
    {
      id: 'prog-punk', name: 'Pop Punk進行', subtitle: 'I – V – vi – IV', key: 'C', bpm: 140, beatsPerBar: 4,
      chords: ['C', 'G', 'Am', 'F'], degrees: ['I', 'V', 'vi', 'IV'], difficulty: 1, category: 'rock',
      description: '世界中のポップス・ロックで使われる4コード。ギターの練習にもぴったり。',
      memo: '速めのテンポで練習する場合は0.5xから。'
    }
  ];
  PROGRESSIONS.forEach(function (p) { p.builtin = true; });

  // ------------------------------------------------- CHORDTUBE SAMPLE SONG
  // Clearly marked as ChordTube-format AI-estimated demo data.
  var SAMPLE_SONG_TEXT =
    'タイトル: 春が灯り（イントロ〜Bメロ抜粋・推定サンプル）\n' +
    'アーティスト: 米津玄師\n' +
    'Key: C\n' +
    'BPM: 139\n' +
    '拍子: 4/4\n' +
    '\n' +
    'イントロ\n' +
    '1C　G/B\n' +
    '2Am　F\n' +
    '3G　E7/G#\n' +
    '4Am　C/E\n' +
    '\n' +
    'Aメロ\n' +
    '5C　C/E\n' +
    '6F6　Cadd9/E　G\n' +
    '7G　E7/G#\n' +
    '8Am7　C/E\n' +
    '9FM7　Gsus4\n' +
    '10FM7　Gsus4　Am7(11)\n' +
    '11Am7　F#m7-5\n' +
    '12Dm7　G7\n' +
    '16F6　Cadd9/E　G\n' +
    '\n' +
    'Bメロ\n' +
    '30FM7　Gsus4\n' +
    '31Am7　C/E\n' +
    '32Dm7　G7\n' +
    '33C　G/B\n';

  var SAMPLE_SONG = {
    id: 'song-springlight-sample',
    title: '春が灯り（イントロ〜Bメロ抜粋・推定サンプル）',
    artist: '米津玄師',
    key: 'C', bpm: 139, timeSig: '4/4',
    sourceUrl: 'https://chordtube.net/videos/khwBi-fJ1Wo',
    source: 'chordtube-sample',
    estimated: true,
    badge: 'ChordTube形式・AI解析推定データ',
    createdAt: '2026-12-20T00:00:00Z',
    updatedAt: '2026-12-20T00:00:00Z',
    memo: 'ChordTubeの表示形式（小節番号＋全角スペース区切り・セクション見出し）を再現したデモ用の抜粋サンプルです。AI解析による推定コードを含み、実際の楽譜とは異なる場合があります。正確なコード進行はChordTube公式ページで確認してください。',
    text: SAMPLE_SONG_TEXT,
    builtin: true
  };

  // --------------------------------------------------- CURATED GUITAR FORMS
  // frets: low-E string → high-e string (-1 = mute / x, 0 = open)
  // fingers: 0 = none/open/mute, 1-4 = finger index
  // barre: { fret, from, to } string indices 0..5 (low E = 0)
  var GUITAR_FORMS = {
    'C': { frets: [-1, 3, 2, 0, 1, 0], fingers: [0, 3, 2, 0, 1, 0], barre: null },
    'Cm': { frets: [-1, 3, 5, 5, 4, 3], fingers: [0, 1, 3, 4, 2, 1], barre: { fret: 3, from: 1, to: 5 } },
    'D': { frets: [-1, -1, 0, 2, 3, 2], fingers: [0, 0, 0, 1, 3, 2], barre: null },
    'Dm': { frets: [-1, -1, 0, 2, 3, 1], fingers: [0, 0, 0, 2, 3, 1], barre: null },
    'E': { frets: [0, 2, 2, 1, 0, 0], fingers: [0, 2, 3, 1, 0, 0], barre: null },
    'Em': { frets: [0, 2, 2, 0, 0, 0], fingers: [0, 2, 3, 0, 0, 0], barre: null },
    'F': { frets: [1, 3, 3, 2, 1, 1], fingers: [1, 3, 4, 2, 1, 1], barre: { fret: 1, from: 0, to: 5 } },
    'Fm': { frets: [1, 3, 3, 1, 1, 1], fingers: [1, 3, 4, 1, 1, 1], barre: { fret: 1, from: 0, to: 5 } },
    'G': { frets: [3, 2, 0, 0, 0, 3], fingers: [2, 1, 0, 0, 0, 3], barre: null },
    'Gm': { frets: [3, 5, 5, 3, 3, 3], fingers: [1, 3, 4, 1, 1, 1], barre: { fret: 3, from: 0, to: 5 } },
    'A': { frets: [-1, 0, 2, 2, 2, 0], fingers: [0, 0, 1, 2, 3, 0], barre: null },
    'Am': { frets: [-1, 0, 2, 2, 1, 0], fingers: [0, 0, 2, 3, 1, 0], barre: null },
    'B': { frets: [-1, 2, 4, 4, 4, 2], fingers: [0, 1, 2, 3, 4, 1], barre: { fret: 2, from: 1, to: 5 } },
    'Bm': { frets: [-1, 2, 4, 4, 3, 2], fingers: [0, 1, 3, 4, 2, 1], barre: { fret: 2, from: 1, to: 5 } },
    'F#m': { frets: [2, 4, 4, 2, 2, 2], fingers: [1, 3, 4, 1, 1, 1], barre: { fret: 2, from: 0, to: 5 } },
    'C#m': { frets: [-1, 4, 6, 6, 5, 4], fingers: [0, 1, 3, 4, 2, 1], barre: { fret: 4, from: 1, to: 5 } },
    'G#m': { frets: [4, 6, 6, 4, 4, 4], fingers: [1, 3, 4, 1, 1, 1], barre: { fret: 4, from: 0, to: 5 } },
    'Ebm': { frets: [-1, 6, 8, 8, 7, 6], fingers: [0, 1, 3, 4, 2, 1], barre: { fret: 6, from: 1, to: 5 } },
    'Bbm': { frets: [-1, 1, 3, 3, 2, 1], fingers: [0, 1, 3, 4, 2, 1], barre: { fret: 1, from: 1, to: 5 } },

    'C7': { frets: [-1, 3, 2, 3, 1, 0], fingers: [0, 3, 2, 4, 1, 0], barre: null },
    'D7': { frets: [-1, -1, 0, 2, 1, 2], fingers: [0, 0, 0, 2, 1, 3], barre: null },
    'E7': { frets: [0, 2, 0, 1, 0, 0], fingers: [0, 2, 0, 1, 0, 0], barre: null },
    'F7': { frets: [1, 3, 1, 2, 1, 1], fingers: [1, 3, 1, 2, 1, 1], barre: { fret: 1, from: 0, to: 5 } },
    'G7': { frets: [3, 2, 0, 0, 0, 1], fingers: [3, 2, 0, 0, 0, 1], barre: null },
    'A7': { frets: [-1, 0, 2, 0, 2, 0], fingers: [0, 0, 2, 0, 3, 0], barre: null },
    'B7': { frets: [-1, 2, 1, 2, 0, 2], fingers: [0, 2, 1, 3, 0, 4], barre: null },

    'Cmaj7': { frets: [-1, 3, 2, 0, 0, 0], fingers: [0, 3, 2, 0, 0, 0], barre: null },
    'Dmaj7': { frets: [-1, -1, 0, 2, 2, 2], fingers: [0, 0, 0, 1, 1, 1], barre: { fret: 2, from: 3, to: 5 } },
    'Emaj7': { frets: [0, 2, 1, 1, 0, 0], fingers: [0, 2, 1, 1, 0, 0], barre: { fret: 1, from: 2, to: 3 } },
    'Fmaj7': { frets: [-1, -1, 3, 2, 1, 0], fingers: [0, 0, 3, 2, 1, 0], barre: null },
    'Gmaj7': { frets: [3, 2, 0, 0, 0, 2], fingers: [3, 2, 0, 0, 0, 1], barre: null },
    'Amaj7': { frets: [-1, 0, 2, 1, 2, 0], fingers: [0, 0, 2, 1, 3, 0], barre: null },
    'Bmaj7': { frets: [-1, 2, 4, 3, 4, 2], fingers: [0, 1, 3, 2, 4, 1], barre: { fret: 2, from: 1, to: 5 } },
    'Abmaj7': { frets: [4, 6, 5, 5, 4, 4], fingers: [1, 3, 2, 2, 1, 1], barre: { fret: 4, from: 0, to: 5 } },

    'Am7': { frets: [-1, 0, 2, 0, 1, 0], fingers: [0, 0, 2, 0, 1, 0], barre: null },
    'Dm7': { frets: [-1, -1, 0, 2, 1, 1], fingers: [0, 0, 0, 2, 1, 1], barre: { fret: 1, from: 4, to: 5 } },
    'Em7': { frets: [0, 2, 0, 0, 0, 0], fingers: [0, 2, 0, 0, 0, 0], barre: null },
    'Fm7': { frets: [1, 3, 1, 1, 1, 1], fingers: [1, 3, 1, 1, 1, 1], barre: { fret: 1, from: 0, to: 5 } },
    'Gm7': { frets: [3, 5, 3, 3, 3, 3], fingers: [1, 3, 1, 1, 1, 1], barre: { fret: 3, from: 0, to: 5 } },
    'Cm7': { frets: [-1, 3, 5, 3, 4, 3], fingers: [0, 1, 3, 1, 2, 1], barre: { fret: 3, from: 1, to: 5 } },
    'Bm7': { frets: [-1, 2, 0, 2, 0, 2], fingers: [0, 1, 0, 2, 0, 3], barre: null },
    'F#m7': { frets: [2, 4, 2, 2, 2, 2], fingers: [1, 3, 1, 1, 1, 1], barre: { fret: 2, from: 0, to: 5 } },
    'A7sus4': { frets: [-1, 0, 2, 0, 3, 0], fingers: [0, 0, 2, 0, 3, 0], barre: null },
    'G7sus4': { frets: [3, 3, 0, 0, 1, 1], fingers: [2, 3, 0, 0, 1, 1], barre: { fret: 1, from: 4, to: 5 } },

    'Csus4': { frets: [-1, 3, 3, 0, 1, 1], fingers: [0, 3, 4, 0, 1, 1], barre: { fret: 1, from: 4, to: 5 } },
    'Dsus4': { frets: [-1, -1, 0, 2, 3, 3], fingers: [0, 0, 0, 1, 2, 3], barre: null },
    'Esus4': { frets: [0, 2, 2, 2, 0, 0], fingers: [0, 1, 2, 3, 0, 0], barre: null },
    'Gsus4': { frets: [3, 3, 0, 0, 1, 3], fingers: [2, 3, 0, 0, 1, 4], barre: null },
    'Asus4': { frets: [-1, 0, 2, 2, 3, 0], fingers: [0, 0, 1, 2, 3, 0], barre: null },
    'Fsus4': { frets: [1, 1, 3, 3, 1, 1], fingers: [1, 1, 3, 4, 1, 1], barre: { fret: 1, from: 0, to: 5 } },
    'Csus2': { frets: [-1, 3, 0, 0, 3, 3], fingers: [0, 1, 0, 0, 3, 4], barre: null },
    'Dsus2': { frets: [-1, -1, 0, 2, 3, 0], fingers: [0, 0, 0, 1, 3, 0], barre: null },
    'Asus2': { frets: [-1, 0, 2, 2, 0, 0], fingers: [0, 0, 1, 2, 0, 0], barre: null },
    'Esus2': { frets: [0, 2, 4, 4, 0, 0], fingers: [0, 1, 3, 4, 0, 0], barre: null },

    'Cadd9': { frets: [-1, 3, 2, 0, 3, 0], fingers: [0, 2, 1, 0, 3, 0], barre: null },
    'Gadd9': { frets: [3, 2, 0, 2, 0, 3], fingers: [2, 1, 0, 3, 0, 4], barre: null },
    'C6': { frets: [-1, 3, 2, 2, 1, 0], fingers: [0, 4, 2, 3, 1, 0], barre: null },
    'D6': { frets: [-1, -1, 0, 2, 0, 2], fingers: [0, 0, 0, 1, 0, 2], barre: null },
    'E6': { frets: [0, 2, 2, 1, 2, 0], fingers: [0, 2, 3, 1, 4, 0], barre: null },
    'G6': { frets: [3, 2, 0, 0, 0, 0], fingers: [3, 2, 0, 0, 0, 0], barre: null },
    'Am6': { frets: [-1, 0, 2, 2, 1, 2], fingers: [0, 0, 2, 3, 1, 4], barre: null },
    'Dm6': { frets: [-1, -1, 0, 2, 0, 1], fingers: [0, 0, 0, 2, 0, 1], barre: null },

    'Bm7b5': { frets: [-1, 2, 3, 2, 3, -1], fingers: [0, 1, 3, 2, 4, 0], barre: null },
    'Bdim': { frets: [-1, 2, 3, 4, 3, -1], fingers: [0, 1, 2, 4, 3, 0], barre: null },
    'Bdim7': { frets: [-1, 2, 3, 4, 3, 4], fingers: [0, 1, 2, 3, 4, 4], barre: null },
    'Cdim': { frets: [-1, 3, 4, 5, 4, -1], fingers: [0, 1, 2, 4, 3, 0], barre: null },
    'Ddim': { frets: [-1, -1, 0, 1, 3, 1], fingers: [0, 0, 0, 1, 3, 2], barre: null },
    'Edim': { frets: [0, 1, 2, 0, -1, -1], fingers: [0, 1, 2, 0, 0, 0], barre: null },
    'Caug': { frets: [-1, 3, 2, 1, 1, 0], fingers: [0, 3, 2, 1, 1, 0], barre: null },
    'Eaug': { frets: [0, 3, 2, 1, 1, 0], fingers: [0, 4, 3, 1, 2, 0], barre: null },
    'C5': { frets: [-1, 3, 5, 5, -1, -1], fingers: [0, 1, 3, 4, 0, 0], barre: null },
    'G5': { frets: [3, 5, 5, -1, -1, -1], fingers: [1, 3, 4, 0, 0, 0], barre: null },
    'D5': { frets: [-1, -1, 0, 2, 3, -1], fingers: [0, 0, 0, 1, 3, 0], barre: null },
    'E5': { frets: [0, 2, 2, -1, -1, -1], fingers: [0, 1, 2, 0, 0, 0], barre: null },
    'A5': { frets: [-1, 0, 2, 2, -1, -1], fingers: [0, 0, 1, 2, 0, 0], barre: null },

    'C9': { frets: [-1, 3, 2, 3, 3, 3], fingers: [0, 2, 1, 3, 3, 3], barre: { fret: 3, from: 3, to: 5 } },
    'E9': { frets: [0, 2, 0, 1, 0, 2], fingers: [0, 2, 0, 1, 0, 3], barre: null },
    'A9': { frets: [-1, 0, 2, 4, 2, 3], fingers: [0, 0, 1, 3, 1, 2], barre: null },
    'D9': { frets: [-1, -1, 0, 2, 1, 0], fingers: [0, 0, 0, 2, 1, 0], barre: null },
    'G9': { frets: [3, 2, 0, 2, 0, 1], fingers: [3, 2, 0, 4, 0, 1], barre: null },
    'Cmaj9': { frets: [-1, 3, 2, 4, 3, 0], fingers: [0, 2, 1, 4, 3, 0], barre: null },
    'Cm9': { frets: [-1, 3, 1, 3, 3, 3], fingers: [0, 2, 1, 3, 3, 3], barre: { fret: 3, from: 3, to: 5 } }
  };

  // -------------------------------------------------- GUITAR FINGERING ENGINE
  var OPEN_MIDI = [40, 45, 50, 55, 59, 64]; // E2 A2 D3 G3 B3 E4
  var STRING_NAMES = ['E', 'A', 'D', 'G', 'B', 'e'];

  function fretNoteName(stringIdx, fret) {
    var midi = OPEN_MIDI[stringIdx] + fret;
    return Theory.noteNameFromMidi(midi, Theory.prefersFlats(Theory.SHARP_NAMES[((midi % 12) + 12) % 12]));
  }
  function midiAt(stringIdx, fret) { return OPEN_MIDI[stringIdx] + fret; }

  function autoFingers(frets) {
    var fingers = [0, 0, 0, 0, 0, 0];
    var fretted = [];
    for (var s = 0; s < 6; s++) if (frets[s] > 0) fretted.push({ s: s, f: frets[s] });
    if (!fretted.length) return { fingers: fingers, barre: null };
    var uniqFrets = uniqSorted(fretted.map(function (x) { return x.f; }));
    // full/partial barre if >= 2 fretted strings share the lowest fret
    var lowest = uniqFrets[0];
    var atLowest = fretted.filter(function (x) { return x.f === lowest; });
    var barre = null;
    if (atLowest.length >= 2 && uniqFrets.length <= 4) {
      var from = atLowest[0].s, to = atLowest[atLowest.length - 1].s;
      barre = { fret: lowest, from: from, to: to };
      atLowest.forEach(function (x) { fingers[x.s] = 1; });
      var fingerNo = 2;
      uniqFrets.slice(1).forEach(function (f) {
        var group = fretted.filter(function (x) { return x.f === f; });
        group.forEach(function (x) { fingers[x.s] = Math.min(4, fingerNo); });
        fingerNo++;
      });
    } else if (uniqFrets.length <= 4) {
      uniqFrets.forEach(function (f, idx) {
        fretted.filter(function (x) { return x.f === f; }).forEach(function (x) { fingers[x.s] = idx + 1; });
      });
    } else {
      fretted.forEach(function (x, idx) { fingers[x.s] = Math.min(4, idx + 1); });
    }
    return { fingers: fingers, barre: barre };
  }
  function uniqSorted(arr) {
    var out = [];
    arr.sort(function (a, b) { return a - b; }).forEach(function (v) { if (out[out.length - 1] !== v) out.push(v); });
    return out;
  }

  function computeFingerings(parsed) {
    var results = [];
    if (!parsed || !parsed.supported || parsed.isNoChord) return results;
    var pcs = {};
    parsed.tones.forEach(function (t) { pcs[t.pc] = t.role; });
    var chordPcs = Object.keys(pcs).map(Number);
    if (!chordPcs.length) return results;
    var rootPc = parsed.rootPc;
    var essential = [];
    var byRole = {};
    parsed.tones.forEach(function (t) { if (!byRole[t.role]) byRole[t.role] = t.pc; });
    ['root', 'third', 'seventh'].forEach(function (r) { if (byRole[r] != null) essential.push(byRole[r]); });
    if (!essential.length) essential.push(rootPc);

    var seenShapes = {};
    for (var baseFret = 0; baseFret <= 9; baseFret++) {
      var lo = baseFret, hi = baseFret + 4;
      if (baseFret === 0) { lo = 1; hi = 4; }
      var cand = [];
      for (var s = 0; s < 6; s++) {
        var arr = [-1];
        if (baseFret === 0) {
          var opc = OPEN_MIDI[s] % 12;
          if (pcs[opc] != null) arr.push(0);
        }
        for (var f = lo; f <= hi; f++) {
          if (f <= 0) continue;
          var pc = (OPEN_MIDI[s] + f) % 12;
          if (pcs[pc] != null) arr.push(f);
        }
        cand.push(arr);
      }
      // recursive build with bass selection
      for (var bassStr = 0; bassStr <= 4; bassStr++) {
        // bass note must be chord tone; prefer root
        function rec (s, chosen, cov) {
          if (s === 6) {
            var lowness = chosen.findIndex(function (f) { return f >= 0; });
            if (lowness < 0 || lowness !== bassStr) return;
            var fretted = chosen.filter(function (f) { return f > 0; });
            if (!fretted.length) return;
            var minF = Math.min.apply(null, fretted), maxF = Math.max.apply(null, fretted);
            if (maxF - minF > 4) return;
            // coverage
            var missingEss = essential.filter(function (p) { return !cov[p]; });
            if (missingEss.length) return;
            var missingAny = chordPcs.filter(function (p) { return !cov[p]; });
            var count = chosen.filter(function (f) { return f >= 0; }).length;
            var bassPc = (OPEN_MIDI[bassStr] + chosen[bassStr]) % 12;
            var score = 0;
            score += missingAny.length * 12;
            score += maxF * 1.5 + Math.max(0, minF - 1) * 6;
            score -= count * 2.5;
            for (var i = 0; i < 6; i++) {
              if (chosen[i] === 0) score -= 2.5;
              if (chosen[i] === -1 && i > bassStr && i < 5 && chosen[i + 1] >= 0) score += 2;
            }
            if (bassPc !== rootPc) score += 10;
            // finger count / barre
            var uf = uniqSorted(fretted.slice());
            if (uf.length > 4) score += 15;
            if (maxF <= 5) score -= 4;
            var key = chosen.join(',');
            if (!seenShapes[key]) {
              seenShapes[key] = 1;
              results.push({ frets: chosen.slice(), score: score, baseFret: baseFret === 0 ? 1 : Math.max(1, minF) });
            }
            return;
          }
          if (s < bassStr) { rec(s + 1, chosen.concat(-1), cov); return; }
          if (s === bassStr) {
            var options = cand[s].filter(function (f) { return f >= 0; });
            options.forEach(function (f) {
              var pc = (OPEN_MIDI[s] + f) % 12;
              var nc = Object.assign({}, cov); nc[pc] = true;
              rec(s + 1, chosen.concat(f), nc);
            });
            return;
          }
          cand[s].forEach(function (f) {
            var nc = cov;
            if (f >= 0) { nc = Object.assign({}, cov); nc[(OPEN_MIDI[s] + f) % 12] = true; }
            rec(s + 1, chosen.concat(f), nc);
          });
        }
        rec(bassStr, [], {});
      }
    }
    results.sort(function (a, b) { return a.score - b.score; });
    return results.slice(0, 3).map(function (r) {
      var af = autoFingers(r.frets);
      var maxF = Math.max.apply(null, r.frets.filter(function (f) { return f > 0; }).concat([1]));
      var minF = Math.min.apply(null, r.frets.filter(function (f) { return f > 0; }).concat([1]));
      var base = minF <= 1 ? 1 : (maxF - minF <= 3 ? minF : minF);
      return {
        frets: r.frets, fingers: af.fingers, barre: af.barre,
        baseFret: (minF === 1) ? 1 : minF, source: 'computed',
        notes: r.frets.map(function (f, i) { return f < 0 ? null : Theory.noteNameFromMidi(OPEN_MIDI[i] + f, false); })
      };
    });
  }

  var fingeringCache = {};
  function getGuitarFingering(input) {
    var parsed = typeof input === 'string' ? Theory.parseChord(input) : input;
    if (!parsed || !parsed.supported || parsed.isNoChord) return null;
    if (fingeringCache[parsed.canonical]) return fingeringCache[parsed.canonical];
    // Only use curated form if it's an exact plain chord (no slash bass) or the form exists for canonical
    var curated = GUITAR_FORMS[parsed.canonical];
    var alternatives = [];
    if (curated) {
      var primary = {
        frets: curated.frets.slice(), fingers: curated.fingers.slice(), barre: curated.barre,
        baseFret: Math.min.apply(null, curated.frets.filter(function (f) { return f > 0; }).concat([99])) <= 1 ? 1 :
          Math.max.apply(null, curated.frets.filter(function (f) { return f > 0; }).concat([1])) - Math.min.apply(null, curated.frets.filter(function (f) { return f > 0; }).concat([99])) <= 3 ? Math.min.apply(null, curated.frets.filter(function (f) { return f > 0; }).concat([99])) : 1,
        source: 'curated',
        notes: curated.frets.map(function (f, i) { return f < 0 ? null : Theory.noteNameFromMidi(OPEN_MIDI[i] + f, false); })
      };
      // Normalize baseFret for high-position shapes
      var pos = curated.frets.filter(function (f) { return f > 0; });
      if (pos.length) {
        var mn = Math.min.apply(null, pos), mx = Math.max.apply(null, pos);
        if (mx <= 4) primary.baseFret = 1;
        else if (mn > 1) primary.baseFret = mn;
        else primary.baseFret = 1;
      }
      var alt = computeFingerings(parsed).filter(function (c) { return c.frets.join(',') !== curated.frets.join(','); });
      var out = primary;
      out.alternatives = alt;
      fingeringCache[parsed.canonical] = out;
      return out;
    }
    var computed = computeFingerings(parsed);
    if (!computed.length) return null;
    var res = computed[0];
    res.alternatives = computed.slice(1);
    fingeringCache[parsed.canonical] = res;
    return res;
  }

  // ------------------------------------------------- THEORY QUICK REFERENCE
  var THEORY_TOPICS = [
    { title: 'メジャーとマイナー', body: '長三和音（メジャー）はルートから4半音＋3半音（例: C–E–G）。短三和音（マイナー）は3半音＋4半音（例: C–E♭–G）。3度の音が半音下がるだけで明るさが哀愁に変わります。' },
    { title: 'セブンスコード', body: '4つ目の音（7度）を加えたコード。maj7は長7度（明るく浮遊感）、7（ドミナント7th）は短7度（緊張して解決したがる）、m7は短3度＋短7度（柔らかく切ない）が基本です。' },
    { title: 'テンションコード', body: '9th・11th・13thなど、7thより上の音を加えたコード。add9は7thなしで9thだけを加えます。テンションは「色」であり、緊張感や広がり・浮遊感を加えます。' },
    { title: 'ダイアトニックコード', body: 'あるキーのスケールの音だけを使って作った7つのコード。Cメジャーなら C, Dm, Em, F, G, Am, Bdim。曲の土台になる和音です。' },
    { title: 'ディグリーネーム（ローマ数字）', body: 'キーの中での役割をローマ数字で表したもの。I, IV, V, vi など。キーが変わっても度数が同じなら同じ機能を持ちます（例: CキーのIはC、GキーのIはG）。' },
    { title: 'トニック・サブドミナント・ドミナント', body: 'T（トニック）= I・iii・vi で安定した主和音。S（サブドミナント）= ii・IV で準備・広がりの和音。D（ドミナント）= V・vii° で緊張しTへ解決したがる和音。T→S→D→Tが基本の流れです。' },
    { title: 'セカンダリードミナント', body: 'キーのスケール外の音を含み、特定のダイアトニックコードへ解決するドミナント7th。CキーのE7はA（vi）へ向かう V7/vi、D7はG（V）へ向かう V7/V です。' },
    { title: '借用和音', body: '同主調（例: Cメジャーに対するCマイナー）など、別の調から借りてきた和音。CキーのFm（iv）やB♭（♭VII）は切なさや意外性を加える定番の借用和音です。' },
    { title: '転調', body: '楽曲の途中でキーが変わること。セカンダリードミナントや借用和音が続いたり、新しいキーのV7が現れたりすることで転調が起こります。' },
    { title: 'オンコード・分数コード・転回形', body: 'スラッシュコード（C/E, G/B など）は「コード/ベース音」。ベースがコードの3度なら第一転回形、5度なら第二転回形、7度なら第三転回形。構成音以外のベース音ならオンコード（分数コード）と呼ばれます。' },
    { title: '文脈による機能の変化', body: '同じコードでも前後の進行で機能が変わることがあります（例: CキーのGはVだが、C→G→Amでは偽終止として働く）。単体のコードネームだけで機能を断定せず、進行全体で考えましょう。' }
  ];

  return {
    ROOTS: ROOTS, ROOT_FILTERS: ROOT_FILTERS, CATEGORIES: CATEGORIES,
    DIFFICULTY_LABELS: DIFFICULTY_LABELS, DIFFICULTY_FILTERS: DIFFICULTY_FILTERS,
    CHORDS: CHORDS, CHORD_BY_ID: CHORD_BY_ID,
    PROGRESSIONS: PROGRESSIONS, SAMPLE_SONG: SAMPLE_SONG,
    GUITAR_FORMS: GUITAR_FORMS, STRING_NAMES: STRING_NAMES, OPEN_MIDI: OPEN_MIDI,
    getGuitarFingering: getGuitarFingering, computeFingerings: computeFingerings,
    fretNoteName: fretNoteName, midiAt: midiAt,
    THEORY_TOPICS: THEORY_TOPICS
  };
});


/* -----------------------------------------------------------------------
   >>> songdb-data.js
   ----------------------------------------------------------------------- */
/* =========================================================================
   Chord Drill Studio — songdb-data.js
   Built-in open-data song chord database (25 songs, all verified licensing).
   - 9 public-domain classics: own chord charts based on standard harmony.
   - 5 ChoCo Nottingham annotations: CC BY 4.0
     (ChoCo: the Chord Corpus, https://github.com/smashub/choco, LICENSE.md).
   - 10 JSIR lead sheets: CC BY-SA 4.0
     (JSIR — Jazz Standards dataset for Information Retrieval, Sihun Lee &
      Dasaem Jeong 2026, https://github.com/MALerLab/JSIR, README.md License).
   - No ChordTube data is fetched, stored, or reproduced here.
   - No fabricated data: every entry comes from a PD score or a verified
     open dataset file, and carries its source/license note per record.
   ========================================================================= */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.SongDBData = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var BUILTIN_SONGS = [
  {
    "id": "pd-twinkle",
    "title": "きらきら星",
    "altTitle": "Twinkle, Twinkle, Little Star",
    "artist": "Traditional（フランス民謡）",
    "key": "C",
    "chords": [
      "C",
      "F",
      "C",
      "F",
      "C",
      "G7",
      "C",
      "F",
      "C",
      "G7",
      "C",
      "F",
      "C",
      "G7",
      "C",
      "F",
      "C",
      "F",
      "C",
      "G7",
      "C"
    ],
    "license": "Public Domain（パブリックドメイン）",
    "licenseNote": "旋律: フランス民謡「Ah! vous dirai-je, maman」(1761) ／ 歌詞: Jane Taylor「The Star」(1806)。いずれもパブリックドメイン。コード付けは本アプリ独自（標準的な伴奏和声）。",
    "source": "本アプリ独自編集",
    "sourceUrl": "",
    "tags": [
      "童謡",
      "定番"
    ]
  },
  {
    "id": "pd-amazing-grace",
    "title": "アメイジング・グレイス",
    "altTitle": "Amazing Grace",
    "artist": "John Newton / Traditional (New Britain)",
    "key": "G",
    "chords": [
      "G",
      "G7",
      "C",
      "G",
      "Em",
      "D7",
      "G",
      "G7",
      "C",
      "G",
      "Em",
      "D7",
      "G"
    ],
    "license": "Public Domain（パブリックドメイン）",
    "licenseNote": "歌詞: John Newton (1779) ／ 旋律: 伝承曲「New Britain」(19世紀)。いずれもパブリックドメイン。コード付けは本アプリ独自（定番の賛美歌伴奏）。",
    "source": "本アプリ独自編集",
    "sourceUrl": "",
    "tags": [
      "賛美歌",
      "定番"
    ]
  },
  {
    "id": "pd-canon",
    "title": "カノン（ニ長調）",
    "altTitle": "Canon in D",
    "artist": "Johann Pachelbel",
    "key": "D",
    "chords": [
      "D",
      "A",
      "Bm",
      "F#m",
      "G",
      "D",
      "G",
      "A"
    ],
    "license": "Public Domain（パブリックドメイン）",
    "licenseNote": "作曲: Johann Pachelbel (1653–1706) — パブリックドメイン。定番の8コード進行（I–V–vi–iii–IV–I–IV–V）を本アプリでコード表示用に整理。",
    "source": "本アプリ独自編集",
    "sourceUrl": "",
    "tags": [
      "クラシック",
      "定番進行"
    ]
  },
  {
    "id": "pd-ode-to-joy",
    "title": "歓喜の歌（交響曲第9番より）",
    "altTitle": "Ode to Joy",
    "artist": "Ludwig van Beethoven",
    "key": "C",
    "chords": [
      "C",
      "G7",
      "C",
      "G7",
      "C",
      "G7",
      "C",
      "G7",
      "C",
      "G7",
      "C",
      "G7",
      "C",
      "G7",
      "C"
    ],
    "license": "Public Domain（パブリックドメイン）",
    "licenseNote": "作曲: Ludwig van Beethoven (1824) — パブリックドメイン。主旋律を C・G7 の基本和音で伴奏する定番の簡易コード付け（本アプリ独自編集）。",
    "source": "本アプリ独自編集",
    "sourceUrl": "",
    "tags": [
      "クラシック",
      "入門"
    ]
  },
  {
    "id": "pd-silent-night",
    "title": "きよしこの夜",
    "altTitle": "Silent Night",
    "artist": "Franz Xaver Gruber / Joseph Mohr",
    "key": "G",
    "chords": [
      "G",
      "D7",
      "G",
      "C",
      "G",
      "C",
      "G",
      "D7",
      "G",
      "G",
      "D7",
      "G"
    ],
    "license": "Public Domain（パブリックドメイン）",
    "licenseNote": "作詞: Joseph Mohr ／ 作曲: Franz Xaver Gruber (1818) — パブリックドメイン。定番の3コード（G・C・D7）伴奏を本アプリで整理。",
    "source": "本アプリ独自編集",
    "sourceUrl": "",
    "tags": [
      "クリスマス",
      "定番"
    ]
  },
  {
    "id": "pd-greensleeves",
    "title": "グリーンスリーヴス",
    "altTitle": "Greensleeves",
    "artist": "Traditional（イングランド民謡）",
    "key": "Am",
    "chords": [
      "Am",
      "C",
      "G",
      "Em",
      "Am",
      "E",
      "Am",
      "C",
      "G",
      "Em",
      "Am",
      "E7",
      "Am"
    ],
    "license": "Public Domain（パブリックドメイン）",
    "licenseNote": "16世紀イングランドの伝承曲（1580年登録・1584年歌詞）— パブリックドメイン。Aマイナーの定番伴奏コード（本アプリ独自編集）。",
    "source": "本アプリ独自編集",
    "sourceUrl": "",
    "tags": [
      "民謡",
      "マイナー"
    ]
  },
  {
    "id": "pd-joy-to-the-world",
    "title": "もろびとこぞりて",
    "altTitle": "Joy to the World",
    "artist": "Lowell Mason / Isaac Watts",
    "key": "C",
    "chords": [
      "C",
      "G7",
      "C",
      "F",
      "G7",
      "C",
      "C",
      "F",
      "C",
      "F",
      "C",
      "G7",
      "C",
      "F",
      "C",
      "G7",
      "C"
    ],
    "license": "Public Domain（パブリックドメイン）",
    "licenseNote": "歌詞: Isaac Watts (1719) ／ 旋律: Lowell Mason「Antioch」(1836) — パブリックドメイン。定番の賛美歌コード付け（本アプリ独自編集）。",
    "source": "本アプリ独自編集",
    "sourceUrl": "",
    "tags": [
      "クリスマス",
      "賛美歌"
    ]
  },
  {
    "id": "pd-frere-jacques",
    "title": "フレール・ジャック",
    "altTitle": "Frère Jacques",
    "artist": "Traditional（フランス民謡）",
    "key": "C",
    "chords": [
      "C",
      "F",
      "G7",
      "C",
      "F",
      "G7",
      "C",
      "F",
      "G7",
      "C",
      "F",
      "G7",
      "C"
    ],
    "license": "Public Domain（パブリックドメイン）",
    "licenseNote": "18世紀フランスの伝承曲（輪唱）— パブリックドメイン。C・F・G7 の3コードによる定番伴奏（本アプリ独自編集）。",
    "source": "本アプリ独自編集",
    "sourceUrl": "",
    "tags": [
      "童謡",
      "輪唱"
    ]
  },
  {
    "id": "pd-clementine",
    "title": "いとしのクレメンタイン",
    "altTitle": "Oh My Darling Clementine",
    "artist": "Traditional（アメリカ民謡）",
    "key": "C",
    "chords": [
      "C",
      "G7",
      "C",
      "F",
      "C",
      "G7",
      "C",
      "G7",
      "C",
      "F",
      "C",
      "G7",
      "C"
    ],
    "license": "Public Domain（パブリックドメイン）",
    "licenseNote": "19世紀アメリカの伝承曲（1880年代）— パブリックドメイン。C・F・G7 の定番伴奏コード（本アプリ独自編集）。",
    "source": "本アプリ独自編集",
    "sourceUrl": "",
    "tags": [
      "民謡",
      "3コード"
    ]
  },
  {
    "id": "choco-nottingham-559",
    "title": "Ding Dong",
    "altTitle": "",
    "artist": "Traditional（イングランド民謡・クリスマス）",
    "key": "",
    "chords": [
      "Bb",
      "Eb",
      "F",
      "Eb",
      "F7",
      "Bb",
      "Eb",
      "F",
      "Eb",
      "F7",
      "Bb",
      "Eb",
      "F7",
      "Bb",
      "Gm",
      "Cm",
      "F7",
      "Gm",
      "C7",
      "F7",
      "Eb",
      "F7",
      "Bb",
      "Eb",
      "F",
      "Eb",
      "F7",
      "Bb",
      "Eb",
      "F",
      "Eb",
      "F7",
      "Bb",
      "Eb",
      "F7",
      "Bb",
      "Gm",
      "Cm",
      "F7",
      "Gm",
      "C7",
      "F7",
      "Eb",
      "F7",
      "Bb"
    ],
    "license": "CC BY 4.0",
    "licenseNote": "出典: ChoCo: the Chord Corpus（smashub/choco）Nottingham collection — nottingham_559.jams の chord_m21_abc 注釈より抜粋。反復記号・拍情報を圧縮し、B-/E- 表記を Bb/Eb に正規化。ライセンス: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)。原曲は伝承曲。",
    "source": "ChoCo (Nottingham) nottingham_559.jams",
    "sourceUrl": "https://github.com/smashub/choco",
    "tags": [
      "民謡",
      "クリスマス"
    ]
  },
  {
    "id": "choco-nottingham-561",
    "title": "God rest you, merry gentlemen",
    "altTitle": "",
    "artist": "Traditional（イングランド民謡）",
    "key": "",
    "chords": [
      "Em",
      "B7",
      "Em",
      "B7",
      "D7",
      "G",
      "B7",
      "Em",
      "A7",
      "D7",
      "G",
      "C",
      "D",
      "B7",
      "Em",
      "A7",
      "D7",
      "G",
      "Em",
      "A",
      "B7",
      "Em"
    ],
    "license": "CC BY 4.0",
    "licenseNote": "出典: ChoCo: the Chord Corpus（smashub/choco）Nottingham collection — nottingham_561.jams の chord_m21_abc 注釈より抜粋。反復記号・拍情報を圧縮し、B-/E- 表記を Bb/Eb に正規化。ライセンス: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)。原曲は伝承曲。",
    "source": "ChoCo (Nottingham) nottingham_561.jams",
    "sourceUrl": "https://github.com/smashub/choco",
    "tags": [
      "民謡",
      "クリスマス"
    ]
  },
  {
    "id": "choco-nottingham-563",
    "title": "The Holly and the Ivy",
    "altTitle": "",
    "artist": "Traditional（イングランド民謡）",
    "key": "",
    "chords": [
      "D",
      "A7",
      "D",
      "E7",
      "A7",
      "D",
      "D7",
      "G",
      "Gm",
      "D",
      "A7",
      "D"
    ],
    "license": "CC BY 4.0",
    "licenseNote": "出典: ChoCo: the Chord Corpus（smashub/choco）Nottingham collection — nottingham_563.jams の chord_m21_abc 注釈より抜粋。反復記号・拍情報を圧縮し、B-/E- 表記を Bb/Eb に正規化。ライセンス: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)。原曲は伝承曲。",
    "source": "ChoCo (Nottingham) nottingham_563.jams",
    "sourceUrl": "https://github.com/smashub/choco",
    "tags": [
      "民謡",
      "クリスマス"
    ]
  },
  {
    "id": "choco-nottingham-565",
    "title": "Nos Galan (Deck the Halls)",
    "altTitle": "Nos Galan",
    "artist": "Traditional（ウェールズ民謡）",
    "key": "",
    "chords": [
      "F",
      "Bb",
      "Gm",
      "C7",
      "F",
      "Bb",
      "Gm",
      "C7",
      "F",
      "C7",
      "F",
      "C7",
      "F",
      "Bb",
      "G7",
      "C7"
    ],
    "license": "CC BY 4.0",
    "licenseNote": "出典: ChoCo: the Chord Corpus（smashub/choco）Nottingham collection — nottingham_565.jams の chord_m21_abc 注釈より抜粋。反復記号・拍情報を圧縮し、B-/E- 表記を Bb/Eb に正規化。ライセンス: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)。原曲は伝承曲。",
    "source": "ChoCo (Nottingham) nottingham_565.jams",
    "sourceUrl": "https://github.com/smashub/choco",
    "tags": [
      "民謡",
      "クリスマス"
    ]
  },
  {
    "id": "choco-nottingham-727",
    "title": "Blow the Wind Southerly",
    "altTitle": "",
    "artist": "Traditional（イングランド民謡）",
    "key": "",
    "chords": [
      "D",
      "G",
      "D",
      "Em",
      "A",
      "D",
      "G",
      "D",
      "Em",
      "A",
      "D",
      "A",
      "Bm",
      "A7",
      "D",
      "A",
      "E7",
      "A",
      "G",
      "D",
      "A",
      "D",
      "Em",
      "A7",
      "D",
      "A",
      "Bm",
      "A7",
      "D",
      "A",
      "E7",
      "A",
      "G",
      "D",
      "A",
      "D",
      "Em",
      "A7",
      "D"
    ],
    "license": "CC BY 4.0",
    "licenseNote": "出典: ChoCo: the Chord Corpus（smashub/choco）Nottingham collection — nottingham_727.jams の chord_m21_abc 注釈より抜粋。反復記号・拍情報を圧縮し、B-/E- 表記を Bb/Eb に正規化。ライセンス: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)。原曲は伝承曲。",
    "source": "ChoCo (Nottingham) nottingham_727.jams",
    "sourceUrl": "https://github.com/smashub/choco",
    "tags": [
      "民謡",
      "トラッド"
    ]
  },
  {
    "id": "jsir-autumn-leaves",
    "title": "Autumn Leaves",
    "altTitle": "枯葉",
    "artist": "Joseph Kosma",
    "key": "Em",
    "chords": [
      "Am7",
      "D7",
      "Gmaj7",
      "Cmaj7",
      "F#m7b5",
      "B7",
      "Em",
      "Am7",
      "D7",
      "Gmaj7",
      "Cmaj7",
      "F#m7b5",
      "B7",
      "Em",
      "F#m7b5",
      "B7b9",
      "Em",
      "Am7",
      "D7",
      "Gmaj7",
      "F#m7b5",
      "B7b9",
      "Em7",
      "F#m7b5",
      "B7b9",
      "Em"
    ],
    "license": "CC BY-SA 4.0",
    "licenseNote": "出典: JSIR — Jazz Standards dataset for Information Retrieval (Sihun Lee & Dasaem Jeong, 2026), lead_sheets.json「Autumn Leaves」(32小節) の和弦進行を抜粋。反復記号(% )を展開しHarte記法を本アプリ形式へ変換（例: F:min7→Fm7, B:7(b9)→B7b9, F#:hdim7→F#m7b5）。ライセンス: CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/) — 本抜粋も同一ライセンス。",
    "source": "JSIR lead_sheets.json",
    "sourceUrl": "https://github.com/MALerLab/JSIR",
    "tags": [
      "ジャズ",
      "スタンダード"
    ]
  },
  {
    "id": "jsir-blue-bossa",
    "title": "Blue Bossa",
    "altTitle": "ブルー・ボッサ",
    "artist": "Kenny Dorham",
    "key": "Cm",
    "chords": [
      "Cm",
      "Fm7",
      "Dm7b5",
      "G7",
      "Cm",
      "Ebm7",
      "Ab7",
      "Dbmaj7",
      "Dm7b5",
      "G7",
      "Cm",
      "Dm7b5",
      "G7",
      "Cm",
      "Fm7",
      "Dm7b5",
      "G7",
      "Cm",
      "Ebm7",
      "Ab7",
      "Dbmaj7",
      "Dm7b5",
      "G7",
      "Cm",
      "Dm7b5",
      "G7"
    ],
    "license": "CC BY-SA 4.0",
    "licenseNote": "出典: JSIR — Jazz Standards dataset for Information Retrieval (Sihun Lee & Dasaem Jeong, 2026), lead_sheets.json「Blue Bossa」(32小節) の和弦進行を抜粋。反復記号(% )を展開しHarte記法を本アプリ形式へ変換（例: F:min7→Fm7, B:7(b9)→B7b9, F#:hdim7→F#m7b5）。ライセンス: CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/) — 本抜粋も同一ライセンス。",
    "source": "JSIR lead_sheets.json",
    "sourceUrl": "https://github.com/MALerLab/JSIR",
    "tags": [
      "ジャズ",
      "スタンダード"
    ]
  },
  {
    "id": "jsir-summertime",
    "title": "Summertime",
    "altTitle": "サマータイム",
    "artist": "George Gershwin",
    "key": "Gm",
    "chords": [
      "Gm",
      "D7",
      "Gm",
      "D7",
      "Gm",
      "D7",
      "Gm",
      "G7",
      "Cm",
      "Am7b5",
      "D7",
      "Gm",
      "Cm7",
      "F7",
      "Bbmaj7",
      "Eb7",
      "Am7b5",
      "D7",
      "Gm",
      "Am7b5",
      "D7"
    ],
    "license": "CC BY-SA 4.0",
    "licenseNote": "出典: JSIR — Jazz Standards dataset for Information Retrieval (Sihun Lee & Dasaem Jeong, 2026), lead_sheets.json「Summertime」(16小節) の和弦進行を抜粋。反復記号(% )を展開しHarte記法を本アプリ形式へ変換（例: F:min7→Fm7, B:7(b9)→B7b9, F#:hdim7→F#m7b5）。ライセンス: CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/) — 本抜粋も同一ライセンス。",
    "source": "JSIR lead_sheets.json",
    "sourceUrl": "https://github.com/MALerLab/JSIR",
    "tags": [
      "ジャズ",
      "スタンダード"
    ]
  },
  {
    "id": "jsir-i-got-rhythm",
    "title": "I Got Rhythm",
    "altTitle": "アイ・ガット・リズム",
    "artist": "George Gershwin",
    "key": "Bb",
    "chords": [
      "Bbmaj7",
      "Gm7",
      "Cm7",
      "F7",
      "Dm7",
      "Gm7",
      "Cm7",
      "F7",
      "Bbmaj7",
      "Bb7",
      "Eb7",
      "Edim7",
      "Bbmaj7",
      "F7",
      "Bbmaj7",
      "Gm7",
      "Cm7",
      "F7",
      "Dm7",
      "Gm7",
      "Cm7",
      "F7",
      "Bbmaj7",
      "Bb7",
      "Eb7",
      "Edim7",
      "Bbmaj7",
      "F7",
      "Bbmaj7",
      "D7",
      "G7",
      "C7",
      "F7",
      "Bbmaj7",
      "Gm7",
      "Cm7",
      "F7",
      "Dm7",
      "Gm7",
      "Cm7",
      "F7",
      "Bb7",
      "Eb7",
      "Edim7",
      "Bbmaj7",
      "F7",
      "Bbmaj7"
    ],
    "license": "CC BY-SA 4.0",
    "licenseNote": "出典: JSIR — Jazz Standards dataset for Information Retrieval (Sihun Lee & Dasaem Jeong, 2026), lead_sheets.json「I Got Rhythm」(32小節) の和弦進行を抜粋。反復記号(% )を展開しHarte記法を本アプリ形式へ変換（例: F:min7→Fm7, B:7(b9)→B7b9, F#:hdim7→F#m7b5）。ライセンス: CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/) — 本抜粋も同一ライセンス。",
    "source": "JSIR lead_sheets.json",
    "sourceUrl": "https://github.com/MALerLab/JSIR",
    "tags": [
      "ジャズ",
      "スタンダード"
    ]
  },
  {
    "id": "jsir-just-friends",
    "title": "Just Friends",
    "altTitle": "ジャスト・フレンズ",
    "artist": "John Klenner",
    "key": "G",
    "chords": [
      "Cmaj7",
      "Cm7",
      "F7",
      "Gmaj7",
      "Bbm7",
      "Eb7",
      "Am7",
      "D7",
      "B7",
      "Em7",
      "A7",
      "Am7",
      "D7",
      "G7",
      "Cmaj7",
      "Cm7",
      "F7",
      "Gmaj7",
      "Bbm7",
      "Eb7",
      "Am7",
      "D7",
      "B7",
      "Em7",
      "A7",
      "Am7",
      "D7",
      "Gmaj7",
      "Dm7",
      "G7"
    ],
    "license": "CC BY-SA 4.0",
    "licenseNote": "出典: JSIR — Jazz Standards dataset for Information Retrieval (Sihun Lee & Dasaem Jeong, 2026), lead_sheets.json「Just Friends」(32小節) の和弦進行を抜粋。反復記号(% )を展開しHarte記法を本アプリ形式へ変換（例: F:min7→Fm7, B:7(b9)→B7b9, F#:hdim7→F#m7b5）。ライセンス: CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/) — 本抜粋も同一ライセンス。",
    "source": "JSIR lead_sheets.json",
    "sourceUrl": "https://github.com/MALerLab/JSIR",
    "tags": [
      "ジャズ",
      "スタンダード"
    ]
  },
  {
    "id": "jsir-wave",
    "title": "Wave",
    "altTitle": "ウェイヴ",
    "artist": "Antônio Carlos Jobim",
    "key": "D",
    "chords": [
      "Dmaj7",
      "Bbdim7",
      "Am7",
      "D7",
      "Gmaj7",
      "Gm7",
      "F#7",
      "B7",
      "Bm7",
      "E7",
      "Bb7",
      "A7",
      "Dm7",
      "G7",
      "Dm7",
      "G7",
      "Dmaj7",
      "Bbdim7",
      "Am7",
      "D7",
      "Gmaj7",
      "Gm7",
      "F#7",
      "B7",
      "Bm7",
      "E7",
      "Bb7",
      "A7",
      "Dm7",
      "G7",
      "Dm7",
      "G7",
      "Gm7",
      "C7",
      "Am7",
      "Fm7",
      "Bb7",
      "Gm7",
      "A7",
      "Dmaj7",
      "Bbdim7",
      "Am7",
      "D7",
      "Gmaj7",
      "Gm7",
      "F#7",
      "B7",
      "Bm7",
      "E7",
      "Bb7",
      "A7",
      "Dm7",
      "G7",
      "Dm7",
      "G7"
    ],
    "license": "CC BY-SA 4.0",
    "licenseNote": "出典: JSIR — Jazz Standards dataset for Information Retrieval (Sihun Lee & Dasaem Jeong, 2026), lead_sheets.json「Wave」(44小節) の和弦進行を抜粋。反復記号(% )を展開しHarte記法を本アプリ形式へ変換（例: F:min7→Fm7, B:7(b9)→B7b9, F#:hdim7→F#m7b5）。ライセンス: CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/) — 本抜粋も同一ライセンス。",
    "source": "JSIR lead_sheets.json",
    "sourceUrl": "https://github.com/MALerLab/JSIR",
    "tags": [
      "ジャズ",
      "スタンダード"
    ]
  },
  {
    "id": "jsir-giant-steps",
    "title": "Giant Steps",
    "altTitle": "ジャイアント・ステップス",
    "artist": "John Coltrane",
    "key": "Eb",
    "chords": [
      "Bmaj7",
      "D7",
      "Gmaj7",
      "Bb7",
      "Ebmaj7",
      "Am7",
      "D7",
      "Gmaj7",
      "Bb7",
      "Ebmaj7",
      "F#7",
      "Bmaj7",
      "Fm7",
      "Bb7",
      "Ebmaj7",
      "Am7",
      "D7",
      "Gmaj7",
      "C#m7",
      "F#7",
      "Bmaj7",
      "Fm7",
      "Bb7",
      "Ebmaj7",
      "C#m7",
      "F#7"
    ],
    "license": "CC BY-SA 4.0",
    "licenseNote": "出典: JSIR — Jazz Standards dataset for Information Retrieval (Sihun Lee & Dasaem Jeong, 2026), lead_sheets.json「Giant Steps」(16小節) の和弦進行を抜粋。反復記号(% )を展開しHarte記法を本アプリ形式へ変換（例: F:min7→Fm7, B:7(b9)→B7b9, F#:hdim7→F#m7b5）。ライセンス: CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/) — 本抜粋も同一ライセンス。",
    "source": "JSIR lead_sheets.json",
    "sourceUrl": "https://github.com/MALerLab/JSIR",
    "tags": [
      "ジャズ",
      "スタンダード"
    ]
  },
  {
    "id": "jsir-confirmation",
    "title": "Confirmation",
    "altTitle": "コンファメーション",
    "artist": "Charlie Parker",
    "key": "F",
    "chords": [
      "Fmaj7",
      "Em7b5",
      "A7",
      "Dm7",
      "G7",
      "Cm7",
      "F7",
      "Fm7",
      "Bb7",
      "Am7b5",
      "D7",
      "G7",
      "C7",
      "Fmaj7",
      "Em7b5",
      "A7",
      "Dm7",
      "G7",
      "Cm7",
      "F7",
      "Fm7",
      "Bb7",
      "Am7b5",
      "D7",
      "Gm7",
      "C7",
      "Fmaj7",
      "Cm7",
      "F7",
      "Bbmaj7",
      "Ebm7",
      "Ab7",
      "Dbmaj7",
      "Gm7",
      "C7",
      "Fmaj7",
      "Em7b5",
      "A7",
      "Dm7",
      "G7",
      "Cm7",
      "F7",
      "Fm7",
      "Bb7",
      "Am7b5",
      "D7",
      "Gm7",
      "C7",
      "Fmaj7"
    ],
    "license": "CC BY-SA 4.0",
    "licenseNote": "出典: JSIR — Jazz Standards dataset for Information Retrieval (Sihun Lee & Dasaem Jeong, 2026), lead_sheets.json「Confirmation」(32小節) の和弦進行を抜粋。反復記号(% )を展開しHarte記法を本アプリ形式へ変換（例: F:min7→Fm7, B:7(b9)→B7b9, F#:hdim7→F#m7b5）。ライセンス: CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/) — 本抜粋も同一ライセンス。",
    "source": "JSIR lead_sheets.json",
    "sourceUrl": "https://github.com/MALerLab/JSIR",
    "tags": [
      "ジャズ",
      "スタンダード"
    ]
  },
  {
    "id": "jsir-billie-s-bounce",
    "title": "Billie's Bounce",
    "altTitle": "ビリーズ・バウンス",
    "artist": "Charlie Parker",
    "key": "F",
    "chords": [
      "F7",
      "Bb7",
      "F7",
      "Bb7",
      "F7",
      "Am7",
      "D7",
      "Gm",
      "C7",
      "F7",
      "C7"
    ],
    "license": "CC BY-SA 4.0",
    "licenseNote": "出典: JSIR — Jazz Standards dataset for Information Retrieval (Sihun Lee & Dasaem Jeong, 2026), lead_sheets.json「Billie's Bounce」(12小節) の和弦進行を抜粋。反復記号(% )を展開しHarte記法を本アプリ形式へ変換（例: F:min7→Fm7, B:7(b9)→B7b9, F#:hdim7→F#m7b5）。ライセンス: CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/) — 本抜粋も同一ライセンス。",
    "source": "JSIR lead_sheets.json",
    "sourceUrl": "https://github.com/MALerLab/JSIR",
    "tags": [
      "ジャズ",
      "スタンダード"
    ]
  },
  {
    "id": "jsir-lullaby-of-birdland",
    "title": "Lullaby Of Birdland",
    "altTitle": "ララバイ・オブ・バードランド",
    "artist": "George David Weiss, George Shearing",
    "key": "Fm",
    "chords": [
      "Fm",
      "Dm7b5",
      "G7",
      "C7",
      "Fm",
      "Dm7b5",
      "Bbm7",
      "Eb7",
      "Abmaj7",
      "Fm7",
      "Bbm7",
      "Eb7",
      "Abmaj7",
      "Gm7b5",
      "C7",
      "Fm",
      "Dm7b5",
      "G7",
      "C7",
      "Fm",
      "Dm7b5",
      "Bbm7",
      "Eb7",
      "Abmaj7",
      "Fm7",
      "Bbm7",
      "Eb7",
      "Abmaj7",
      "Eb7",
      "Abmaj7",
      "F7",
      "Bbm7",
      "Eb7",
      "Abmaj7",
      "F7",
      "Bbm7",
      "Eb7",
      "Abmaj7",
      "C7",
      "Fm",
      "Dm7b5",
      "G7",
      "C7",
      "Fm",
      "Dm7b5",
      "Bbm7",
      "Eb7",
      "Abmaj7",
      "Fm7",
      "Bbm7",
      "Eb7",
      "Abmaj7"
    ],
    "license": "CC BY-SA 4.0",
    "licenseNote": "出典: JSIR — Jazz Standards dataset for Information Retrieval (Sihun Lee & Dasaem Jeong, 2026), lead_sheets.json「Lullaby Of Birdland」(32小節) の和弦進行を抜粋。反復記号(% )を展開しHarte記法を本アプリ形式へ変換（例: F:min7→Fm7, B:7(b9)→B7b9, F#:hdim7→F#m7b5）。ライセンス: CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/) — 本抜粋も同一ライセンス。",
    "source": "JSIR lead_sheets.json",
    "sourceUrl": "https://github.com/MALerLab/JSIR",
    "tags": [
      "ジャズ",
      "スタンダード"
    ]
  }
];
  var LICENSE_SUMMARY = {
    publicDomain: { count: 9, label: 'Public Domain（パブリックドメイン定番曲）', detail: '旋律・曲がパブリックドメインの定番曲（童謡・民謡・クラシック・賛美歌・クリスマス曲）。コード付けは本アプリ独自に編集した標準的な伴奏和声で、歌詞・楽譜の転載はありません。' },
    choco: { count: 5, label: 'ChoCo — CC BY 4.0', url: 'https://github.com/smashub/choco', detail: 'ChoCo: the Chord Corpus（smashub/choco）Nottingham collection の chord_m21_abc 注釈（JAMS）から少量を抜粋・変換。ライセンス CC BY 4.0（https://creativecommons.org/licenses/by/4.0/）。' },
    jsir: { count: 10, label: 'JSIR — CC BY-SA 4.0', url: 'https://github.com/MALerLab/JSIR', detail: 'JSIR: Jazz Standards dataset for Information Retrieval（Sihun Lee & Dasaem Jeong, 2026）の lead_sheets.json から少量の和弦進行を抜粋し、Harte 記法を本アプリ形式へ変換。ライセンス CC BY-SA 4.0（https://creativecommons.org/licenses/by-sa/4.0/）。JSIR 由来の抜粋データも CC BY-SA 4.0 です。' },
    policy: 'ChordTube（chordtube.net）のデータは利用規約と通信制限により無断取得・スクレイピング・同梱・転載していません。利用許諾が不明なデータ・捏造データも含みません。'
  };
  return { BUILTIN_SONGS: BUILTIN_SONGS, LICENSE_SUMMARY: LICENSE_SUMMARY };
});


/* -----------------------------------------------------------------------
   >>> songdb.js
   ----------------------------------------------------------------------- */
/* =========================================================================
   Chord Drill Studio — songdb.js
   Pure logic for the Song Chord Database (search / dedupe / unified JSON /
   4 error types / chord identification from pitch classes).
   Works in the browser (window.SongDBLib) and in CommonJS tests.
   Depends on window.Theory (theory.js) for chord parsing.
   ========================================================================= */
(function (root, factory) {
  var api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.SongDBLib = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  function theoryOf(T) {
    if (T) return T;
    if (root && root.Theory) return root.Theory;
    if (typeof globalThis !== 'undefined' && globalThis.Theory) return globalThis.Theory;
    return null;
  }

  /* ---------------------------------------------------------------- errors */
  var ERROR_TYPES = {
    NOT_FOUND: 'not_found',
    NO_CHORDS: 'no_chords',
    FORMAT: 'format',
    CONNECTION: 'connection'
  };
  var ERROR_LABELS = {
    not_found: '楽曲が見つかりません',
    no_chords: 'コード情報を取得できません',
    format: 'データ形式が想定と異なります',
    connection: '接続に失敗しました'
  };
  var ERROR_HINTS = {
    not_found: '楽曲名（タイトル）とコード進行テキストの両方が入力されているか確認してください。',
    no_chords: '有効なコードが1つも見つかりませんでした。ChordTubeの「1C　G/B」のような表記、または対応コード名を入力してください。',
    format: 'JSONの構文、および title / artist / chords の必須項目と型を確認してください。',
    connection: 'ChordTube（chordtube.net）のURL自動取得は、利用規約（自動取得の禁止）とミニアプリの通信制限により非対応です。ChordTubeのページに表示されたコード進行をコピーして貼り付けてください。'
  };
  function makeError(type, detail) {
    var label = ERROR_LABELS[type] || 'エラー';
    return {
      ok: false, errorType: type, errorLabel: label,
      message: label + '：' + (detail || ERROR_HINTS[type] || ''),
      detail: detail || ''
    };
  }

  /* ------------------------------------------------------------ normalizers */
  function normalizeText(s) {
    var t = String(s == null ? '' : s);
    try { t = t.normalize('NFKC'); } catch (e) {}
    return t.replace(/\s+/g, ' ').trim().toLowerCase();
  }
  function dedupeKey(title, artist) {
    return normalizeText(title) + '|' + normalizeText(artist);
  }
  function cleanField(s) {
    return String(s == null ? '' : s).replace(/\r\n/g, '\n').trim();
  }

  /* --------------------------------------------------------------- searching */
  /**
   * Search songs by title / artist / both (AND).
   * query: { title?: string, artist?: string }
   * Empty fields match everything; non-empty fields must all match (AND).
   */
  function searchSongs(songs, query) {
    var q = query || {};
    var qt = normalizeText(q.title || '');
    var qa = normalizeText(q.artist || '');
    return (songs || []).filter(function (s) {
      if (!s) return false;
      if (qt) {
        var hay = normalizeText(s.title || '') + ' ' + normalizeText(s.altTitle || '');
        if (hay.indexOf(qt) < 0) return false;
      }
      if (qa) {
        var hayA = normalizeText(s.artist || '');
        if (hayA.indexOf(qa) < 0) return false;
      }
      return true;
    });
  }
  function findDuplicate(songs, title, artist, excludeId) {
    var key = dedupeKey(title, artist);
    var list = songs || [];
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (!s) continue;
      if (excludeId != null && s.id === excludeId) continue;
      if (dedupeKey(s.title, s.artist) === key) return s;
    }
    return null;
  }

  /* ------------------------------------------------------ chord quality type */
  var QUALITY_TYPE_MAP = {
    maj: 'major', min: 'minor', dim: 'diminished', aug: 'augmented',
    sus2: 'sus2', sus4: 'sus4', maj6: 'major6', min6: 'minor6',
    dom7: 'dominant7', maj7: 'major7', min7: 'minor7', minmaj7: 'minorMajor7',
    dim7: 'diminished7', aug7: 'augmented7', hdim7: 'half-diminished',
    dom9: 'dominant9', maj9: 'major9', min9: 'minor9', dom11: 'dominant11',
    dom13: 'dominant13', add9: 'add9', sus: 'sus4'
  };
  function qualityTypeOf(parsed) {
    if (!parsed) return 'major';
    var q = parsed.quality || '';
    var qk = parsed.qualityKey || '';
    if (q === 'maj' || q === '') return 'major';
    if (q === 'm') return 'minor';
    if (q === 'dim') return 'diminished';
    if (q === 'aug') return 'augmented';
    if (q.indexOf('m7b5') === 0) return 'half-diminished';
    if (q.indexOf('mM7') === 0) return 'minorMajor7';
    if (q.indexOf('maj7') === 0) return 'major7';
    if (q.indexOf('dim7') === 0) return 'diminished7';
    if (q.indexOf('aug7') === 0) return 'augmented7';
    if (q.indexOf('m7') === 0) return 'minor7';
    if (q.indexOf('m6') === 0) return 'minor6';
    if (q.indexOf('m') === 0) return 'minor';
    if (q.indexOf('7sus') === 0) return 'dominant7sus4';
    if (q.charAt(0) === '7') {
      var rest = q.slice(1);
      if (!rest) return 'dominant7';
      return 'dominant7' + rest.replace(/#/g, 'sharp').replace(/b/g, 'flat');
    }
    if (q.indexOf('sus4') === 0 || q.indexOf('sus') === 0) return 'sus4';
    if (q.indexOf('sus2') === 0) return 'sus2';
    if (q.indexOf('add9') === 0) return 'add9';
    if (q.charAt(0) === '6') return 'major6';
    if (q.charAt(0) === '9') return 'dominant9';
    if (q.charAt(0) === '1') return q.indexOf('13') === 0 ? 'dominant13' : 'dominant11';
    return QUALITY_TYPE_MAP[qk] || qk || 'major';
  }

  /* -------------------------------------------------------- chord name lists */
  function chordNamesFromText(text, T) {
    var theory = theoryOf(T);
    var parsed = theory.parseChordTubeText(String(text || ''));
    var names = [];
    parsed.sections.forEach(function (sec) {
      sec.bars.forEach(function (bar) {
        bar.tokens.forEach(function (tk) {
          if (tk.comment || !tk.parsed) return;
          if (!tk.parsed.supported || tk.parsed.isNoChord) return;
          names.push(tk.raw);
        });
      });
    });
    return names;
  }

  /* ---------------------------------------------------- unified JSON mapping */
  function unifiedChordFor(name, position, T) {
    var theory = theoryOf(T);
    var p = theory.parseChord(name);
    return {
      position: position,
      root: p && p.supported ? (p.root || '') : '',
      type: p && p.supported ? qualityTypeOf(p) : 'unknown',
      name: name
    };
  }
  /** {title, artist, chords:[names]} -> unified object form */
  function toUnifiedSong(song, T) {
    var names = (song && song.chords) || [];
    return {
      title: song && song.title != null ? String(song.title) : '',
      artist: song && song.artist != null ? String(song.artist) : '',
      chords: names.map(function (n, i) { return unifiedChordFor(typeof n === 'string' ? n : (n && n.name) || '', i, T); })
    };
  }
  /** {title, artist, chords:[names]} -> simple 3-key form */
  function toSimpleSong(song) {
    return {
      title: song && song.title != null ? String(song.title) : '',
      artist: song && song.artist != null ? String(song.artist) : '',
      chords: ((song && song.chords) || []).map(function (n) { return typeof n === 'string' ? n : (n && n.name) || ''; })
    };
  }

  /* -------------------------- ChordTube paste text -> unified JSON (4 errors) */
  var URL_RE = /^https?:\/\/\S+$/i;
  function looksLikeUrl(text) {
    var t = String(text || '').trim();
    if (!t) return false;
    if (URL_RE.test(t)) return true;
    return /^https?:\/\/(?:www\.)?chordtube\.net\//i.test(t);
  }
  /**
   * input: { title, artist, text, url }
   * - URL-only input or url without pasted text -> connection error (4)
   * - empty title or text -> not_found (1)
   * - zero valid chords -> no_chords (2)
   * - Missing fields (e.g. artist) stay empty string (never inferred).
   */
  function convertChordTubeInput(input, T) {
    var theory = theoryOf(T);
    var f = input || {};
    var title = cleanField(f.title);
    var artist = cleanField(f.artist);
    var text = String(f.text == null ? '' : f.text);
    var url = cleanField(f.url);
    var trimmed = text.trim();
    if (trimmed && looksLikeUrl(trimmed)) {
      return makeError(ERROR_TYPES.CONNECTION, 'URLのみが入力されました。' + ERROR_HINTS.connection);
    }
    if (!trimmed) {
      if (url) return makeError(ERROR_TYPES.CONNECTION, 'ChordTubeのURLから自動取得することはできません。' + ERROR_HINTS.connection);
      return makeError(ERROR_TYPES.NOT_FOUND, '楽曲のコード進行テキストが空です。' + ERROR_HINTS.not_found);
    }
    if (!title) {
      return makeError(ERROR_TYPES.NOT_FOUND, '楽曲名（タイトル）が空です。' + ERROR_HINTS.not_found);
    }
    var names = chordNamesFromText(text, theory);
    if (!names.length) {
      return makeError(ERROR_TYPES.NO_CHORDS, 'コード進行テキストから有効なコードが0件でした。' + ERROR_HINTS.no_chords);
    }
    var song = { title: title, artist: artist, chords: names };
    return { ok: true, song: song, unified: toUnifiedSong(song, theory), simple: toSimpleSong(song) };
  }

  /* ------------------------------------------ unified / simple JSON import */
  function parseJsonInput(text, T) {
    var theory = theoryOf(T);
    var raw = String(text == null ? '' : text).trim();
    if (!raw) return makeError(ERROR_TYPES.FORMAT, 'JSONが入力されていません。');
    if (looksLikeUrl(raw)) return makeError(ERROR_TYPES.CONNECTION, 'URLのみが入力されました。' + ERROR_HINTS.connection);
    var obj;
    try { obj = JSON.parse(raw); } catch (e) {
      return makeError(ERROR_TYPES.FORMAT, 'JSONとして解析できません（' + (e && e.message ? e.message : '構文エラー') + '）。');
    }
    return normalizeImportedObject(obj, T);
  }
  function normalizeImportedObject(obj, T) {
    var theory = theoryOf(T);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      return makeError(ERROR_TYPES.FORMAT, '最上位は { title, artist, chords } のオブジェクトである必要があります。');
    }
    var title = obj.title;
    if (title == null) return makeError(ERROR_TYPES.NOT_FOUND, 'title（楽曲名）がありません。' + ERROR_HINTS.not_found);
    if (typeof title !== 'string') return makeError(ERROR_TYPES.FORMAT, 'title は文字列で指定してください。');
    if (!title.trim()) return makeError(ERROR_TYPES.NOT_FOUND, 'title（楽曲名）が空です。' + ERROR_HINTS.not_found);
    var artist = obj.artist;
    if (artist == null) artist = '';
    if (typeof artist !== 'string') return makeError(ERROR_TYPES.FORMAT, 'artist は文字列（空文字可）で指定してください。');
    if (!Array.isArray(obj.chords)) {
      return makeError(ERROR_TYPES.FORMAT, 'chords 配列がありません（例: "chords": ["C","G","Am","F"] または [{ "position":0, "root":"C", "type":"major", "name":"C" }]）。');
    }
    if (obj.chords.length === 0) {
      return makeError(ERROR_TYPES.NO_CHORDS, 'chords 配列が空です。' + ERROR_HINTS.no_chords);
    }
    var names = [];
    var invalid = [];
    for (var i = 0; i < obj.chords.length; i++) {
      var item = obj.chords[i];
      var name = null;
      if (typeof item === 'string') {
        name = item.trim();
      } else if (item && typeof item === 'object' && !Array.isArray(item)) {
        if (typeof item.name === 'string' && item.name.trim()) name = item.name.trim();
        else if (typeof item.root === 'string' && item.root.trim() && typeof item.type === 'string' && item.type.trim()) {
          name = buildNameFromRootType(item.root.trim(), item.type.trim());
        } else {
          return makeError(ERROR_TYPES.FORMAT, 'chords[' + i + '] に name（または root と type）がありません。');
        }
      } else {
        return makeError(ERROR_TYPES.FORMAT, 'chords[' + i + '] は文字列または { position, root, type, name } オブジェクトである必要があります。');
      }
      if (!name) { invalid.push(String(item)); continue; }
      var p = theory.parseChord(name);
      if (!p.supported || p.isNoChord) { invalid.push(name); continue; }
      names.push(p.display);
    }
    if (!names.length) {
      return makeError(ERROR_TYPES.NO_CHORDS, '有効なコードが0件です' + (invalid.length ? '（未対応: ' + invalid.slice(0, 5).join(', ') + '）' : '') + '。' + ERROR_HINTS.no_chords);
    }
    var song = { title: title.trim(), artist: artist.trim(), chords: names };
    return {
      ok: true, song: song, unified: toUnifiedSong(song, theory), simple: toSimpleSong(song),
      dropped: invalid, droppedCount: invalid.length
    };
  }
  var TYPE_TO_SUFFIX = {
    major: '', minor: 'm', dominant7: '7', major7: 'maj7', minor7: 'm7',
    diminished: 'dim', diminished7: 'dim7', 'half-diminished': 'm7b5', augmented: 'aug',
    sus2: 'sus2', sus4: 'sus4', major6: '6', minor6: 'm6', minorMajor7: 'mM7',
    add9: 'add9', dominant9: '9'
  };
  function buildNameFromRootType(root, type) {
    if (Object.prototype.hasOwnProperty.call(TYPE_TO_SUFFIX, type)) return root + TYPE_TO_SUFFIX[type];
    if (/^dominant7(flat|sharp|b|#)/i.test(type)) {
      var alt = type.replace(/^dominant7(flat|sharp|b|#)/i, function (m, g) { return g.toLowerCase().indexOf('flat') === 0 || g === 'b' ? 'b' : '#'; });
      return root + '7' + alt;
    }
    return root + type;
  }

  /* ------------------------------ chord identification (theory.js based) */
  var CANDIDATE_ROOTS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  var CANDIDATE_SUFFIXES = ['', 'm', '7', 'maj7', 'm7', 'm7b5', 'dim', 'sus4', 'sus2', 'dim7', 'aug', '6', 'm6', 'mM7', '9', 'add9'];
  var _templateCache = null;
  function buildTemplates(T) {
    var theory = theoryOf(T);
    if (_templateCache) return _templateCache;
    var list = [];
    for (var si = 0; si < CANDIDATE_SUFFIXES.length; si++) {
      var suf = CANDIDATE_SUFFIXES[si];
      for (var ri = 0; ri < CANDIDATE_ROOTS.length; ri++) {
        var name = CANDIDATE_ROOTS[ri] + suf;
        var p = theory.parseChord(name);
        if (!p || !p.supported || p.isNoChord) continue;
        var pcs = {};
        p.tones.forEach(function (t) { pcs[t.pc] = 1; });
        list.push({
          name: p.display, canonical: p.canonical, rootPc: p.rootPc, type: qualityTypeOf(p),
          pcs: pcs, size: p.tones.length, suffixIndex: si, order: list.length, parsed: p
        });
      }
    }
    _templateCache = list;
    return list;
  }
  /**
   * Identify the best chord symbol for a pitch-class set.
   * opts: { bassPc?: number, T?: Theory }
   * Returns { name, root, type, score, exact, pcs } or null.
   */
  function identifyChordFromPcs(pcsInput, opts) {
    opts = opts || {};
    var T = theoryOf(opts.T);
    var set = {};
    var arr = Array.isArray(pcsInput) ? pcsInput : Array.from(pcsInput || []);
    arr.forEach(function (pc) { pc = ((Number(pc) % 12) + 12) % 12; set[pc] = 1; });
    var target = Object.keys(set).map(Number);
    if (target.length < 2) return null;
    var templates = buildTemplates(T);
    var best = null;
    for (var i = 0; i < templates.length; i++) {
      var tpl = templates[i];
      var matched = 0, missing = 0, extra = 0;
      target.forEach(function (pc) { if (tpl.pcs[pc]) matched++; else extra++; });
      Object.keys(tpl.pcs).forEach(function (k) { if (!set[Number(k)]) missing++; });
      if (matched < 2) continue;
      if (missing > 1 && tpl.size > 3) continue;
      var exact = (missing === 0 && extra === 0);
      var score = matched * 3 - missing * 2 - extra * 1.5 - (tpl.size - 3) * 0.12;
      if (opts.bassPc != null) {
        var bp = ((Number(opts.bassPc) % 12) + 12) % 12;
        if (tpl.rootPc === bp) score += 0.35;
        else if (tpl.pcs[bp]) score += 0.1;
      }
      if (exact) score += 0.5;
      // prefer earlier (simpler) suffix on ties
      score -= tpl.suffixIndex * 0.004 + tpl.order * 0.00001;
      if (!best || score > best.score) {
        best = { name: tpl.name, root: tpl.parsed.root, type: tpl.type, score: score, exact: exact, pcs: Object.keys(tpl.pcs).map(Number), canonical: tpl.canonical };
      }
    }
    if (!best || best.score < 1.5) return null;
    return best;
  }

  return {
    ERROR_TYPES: ERROR_TYPES, ERROR_LABELS: ERROR_LABELS, ERROR_HINTS: ERROR_HINTS,
    normalizeText: normalizeText, dedupeKey: dedupeKey,
    searchSongs: searchSongs, findDuplicate: findDuplicate,
    qualityTypeOf: qualityTypeOf, chordNamesFromText: chordNamesFromText,
    toUnifiedSong: toUnifiedSong, toSimpleSong: toSimpleSong,
    convertChordTubeInput: convertChordTubeInput,
    parseJsonInput: parseJsonInput, normalizeImportedObject: normalizeImportedObject,
    buildNameFromRootType: buildNameFromRootType,
    identifyChordFromPcs: identifyChordFromPcs
  };
});


/* -----------------------------------------------------------------------
   >>> midi.js
   ----------------------------------------------------------------------- */
/* =========================================================================
   Chord Drill Studio — midi.js
   Offline Standard MIDI File (SMF Format 0 / 1) parser and chord-progression
   inference. No external libraries, no network.
   - Binary SMF parsing: MThd / MTrk, delta-time VLQ, running status, meta
     events (tempo 0x51, time signature 0x58, end of track 0x2F), note on/off.
   - Beat/bar grid aggregation of sounding pitch classes, then chord naming
     through Theory (theory.js) via SongDBLib.identifyChordFromPcs.
   Works in the browser (window.ChordMidi) and CommonJS tests.
   ========================================================================= */
(function (root, factory) {
  var api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.ChordMidi = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  function songdbOf() {
    if (root && root.SongDBLib) return root.SongDBLib;
    if (typeof globalThis !== 'undefined' && globalThis.SongDBLib) return globalThis.SongDBLib;
    return null;
  }
  function theoryOf() {
    if (root && root.Theory) return root.Theory;
    if (typeof globalThis !== 'undefined' && globalThis.Theory) return globalThis.Theory;
    return null;
  }

  function fail(error, message) {
    return { ok: false, error: error, message: message };
  }

  /* ------------------------------------------------------------- byte utils */
  function u16(d, p) { return (d[p] << 8) | d[p + 1]; }
  function u32(d, p) { return ((d[p] << 24) >>> 0) + (d[p + 1] << 16) + (d[p + 2] << 8) + d[p + 3]; }
  function readVLQ(d, state, end) {
    var value = 0;
    for (var i = 0; i < 5; i++) {
      if (state.pos >= end || state.pos >= d.length) throw new Error('VLQの読み込み中にファイルが終了しました');
      var b = d[state.pos++];
      value = (value << 7) | (b & 0x7f);
      if (!(b & 0x80)) return value;
    }
    throw new Error('VLQ（可変長数値）が不正です');
  }

  /* --------------------------------------------------------------- SMF parse */
  /**
   * parseSMF(uint8array) -> {
   *   ok, format, ntracks, ppq, tracks:[...], notes:[{track,channel,pitch,velocity,startTick,endTick}],
   *   tempos:[{tick,usPerQuarter}], timeSignatures:[{tick,num,den}], endTick
   * }
   * or { ok:false, error:'not_midi'|'corrupt'|'unsupported_format'|'no_notes', message }
   */
  function parseSMF(input) {
    var data;
    if (input instanceof Uint8Array) data = input;
    else if (input instanceof ArrayBuffer) data = new Uint8Array(input);
    else if (input && input.buffer instanceof ArrayBuffer) data = new Uint8Array(input.buffer, input.byteOffset || 0, input.byteLength);
    else if (Array.isArray(input)) data = new Uint8Array(input);
    else return fail('not_midi', 'MIDIファイルとして読み込めませんでした。');

    if (data.length < 14) return fail('not_midi', 'MIDIファイルではありません（ヘッダが短すぎます）。');
    if (!(data[0] === 0x4d && data[1] === 0x54 && data[2] === 0x68 && data[3] === 0x64)) {
      return fail('not_midi', 'MIDIファイルではありません（先頭が「MThd」ではありません）。標準MIDIファイル（.mid / .midi）を選んでください。');
    }
    var headerLen = u32(data, 4);
    if (headerLen < 6 || 8 + headerLen > data.length) return fail('corrupt', 'MIDIヘッダが壊れています。');
    var format = u16(data, 8);
    var ntracks = u16(data, 10);
    var division = u16(data, 12);
    if (format !== 0 && format !== 1) {
      return fail('unsupported_format', 'SMF Format ' + format + ' には対応していません（Format 0 / 1 に対応）。');
    }
    if (division & 0x8000) {
      return fail('unsupported_format', 'SMPTE（フレーム単位）のタイムベースには対応していません。');
    }
    var ppq = division || 480;
    if (!ntracks) return fail('corrupt', 'トラックが1つもありません。');

    var notes = [];
    var open = {};
    var tempos = [];
    var timeSignatures = [];
    var endTick = 0;
    var parsedTracks = 0;
    var pos = 8 + headerLen;

    function closeOpen(trackIdx, tick) {
      var keys = Object.keys(open);
      keys.forEach(function (k) {
        var arr = open[k];
        if (arr.track !== trackIdx) return;
        arr.list.forEach(function (n) {
          n.endTick = Math.max(n.startTick, tick);
          notes.push(n);
        });
        delete open[k];
      });
    }

    try {
      while (pos + 8 <= data.length && parsedTracks < ntracks) {
        var id = String.fromCharCode(data[pos], data[pos + 1], data[pos + 2], data[pos + 3]);
        var len = u32(data, pos + 4);
        var start = pos + 8;
        var end = start + len;
        if (end > data.length) return fail('corrupt', 'MIDIファイルが途中で切れています（トラック長がファイル末尾を超えています）。');
        pos = end;
        if (id !== 'MTrk') continue; // skip unknown chunks safely
        var trackIdx = parsedTracks++;
        var st = { pos: start };
        var tick = 0;
        var running = 0;
        while (st.pos < end) {
          var delta = readVLQ(data, st, end);
          tick += delta;
          if (st.pos >= end) break;
          var b = data[st.pos];
          var status;
          if (b & 0x80) {
            status = b;
            st.pos++;
            if (status < 0xf0) running = status;
          } else {
            status = running;
            if (!status) throw new Error('ランニングステータスが未定義です');
          }
          if (status === 0xff) {
            if (st.pos >= end) throw new Error('メタイベントが途中で終了しました');
            var metaType = data[st.pos++];
            var metaLen = readVLQ(data, st, end);
            if (st.pos + metaLen > end) throw new Error('メタイベントの長さが不正です');
            if (metaType === 0x51 && metaLen >= 3) {
              var us = (data[st.pos] << 16) | (data[st.pos + 1] << 8) | data[st.pos + 2];
              if (us > 0) tempos.push({ tick: tick, usPerQuarter: us });
            } else if (metaType === 0x58 && metaLen >= 2) {
              var num = data[st.pos];
              var den = Math.pow(2, data[st.pos + 1]);
              if (num > 0 && den > 0) timeSignatures.push({ tick: tick, num: num, den: den });
            }
            st.pos += metaLen;
            if (metaType === 0x2f) { tick = Math.max(tick, tick); break; }
          } else if (status === 0xf0 || status === 0xf7) {
            var slen = readVLQ(data, st, end);
            st.pos += slen;
            if (st.pos > end) throw new Error('SysExイベントの長さが不正です');
          } else if (status >= 0xf0) {
            // System common / real-time messages (rare inside SMF)
            var skip = (status === 0xf2) ? 2 : (status === 0xf1 || status === 0xf3) ? 1 : 0;
            st.pos += skip;
          } else {
            var type = status & 0xf0;
            var ch = status & 0x0f;
            if (type === 0x80 || type === 0x90) {
              if (st.pos + 1 >= end) throw new Error('ノートイベントが途中で終了しました');
              var pitch = data[st.pos++];
              var vel = data[st.pos++];
              if (type === 0x90 && vel > 0) {
                var key = trackIdx + ':' + ch + ':' + pitch;
                var n = { track: trackIdx, channel: ch, pitch: pitch, velocity: vel, startTick: tick, endTick: -1 };
                if (!open[key]) open[key] = { track: trackIdx, list: [] };
                open[key].list.push(n);
              } else {
                var k2 = trackIdx + ':' + ch + ':' + pitch;
                if (open[k2] && open[k2].list.length) {
                  var note = open[k2].list.shift();
                  note.endTick = Math.max(note.startTick, tick);
                  notes.push(note);
                  if (!open[k2].list.length) delete open[k2];
                }
              }
            } else if (type === 0xa0 || type === 0xb0 || type === 0xe0) {
              st.pos += 2;
            } else if (type === 0xc0 || type === 0xd0) {
              st.pos += 1;
            }
            if (st.pos > end) throw new Error('イベントデータがトラック末尾を超えました');
          }
          if (tick > endTick) endTick = tick;
        }
        closeOpen(trackIdx, tick);
        if (tick > endTick) endTick = tick;
      }
    } catch (e) {
      return fail('corrupt', 'MIDIファイルの解析に失敗しました：' + (e && e.message ? e.message : '不明なエラー'));
    }

    if (!notes.length) {
      return fail('no_notes', 'ノート（Note On）が1件も含まれていません。メロディやコードを含むMIDIファイルを選んでください。');
    }
    tempos.sort(function (a, b) { return a.tick - b.tick; });
    timeSignatures.sort(function (a, b) { return a.tick - b.tick; });
    return {
      ok: true, format: format, ntracks: parsedTracks, ppq: ppq,
      notes: notes, tempos: tempos, timeSignatures: timeSignatures, endTick: endTick
    };
  }

  /* ---------------------------------------------------- chord inference grid */
  function mergeConsecutive(cells, step) {
    var chords = [];
    var current = null;
    for (var i = 0; i < cells.length; i++) {
      var c = cells[i];
      if (c && current && current.name === c.name && Math.abs(current.endBeat - i * step) < 1e-6) {
        current.endBeat = (i + 1) * step;
        current.beats = current.endBeat - current.startBeat;
        current.cellCount++;
      } else {
        if (c) {
          current = {
            name: c.name, root: c.root, type: c.type,
            position: chords.length, startBeat: i * step, endBeat: (i + 1) * step,
            beats: step, cellCount: 1
          };
          chords.push(current);
        } else {
          current = null;
        }
      }
    }
    return chords;
  }

  /**
   * inferChords(smf, opts) where smf is parseSMF() result.
   * opts: { gridBeats?: number (default 1), startBeat?: number }
   * Returns { ok, chords:[{name,root,type,position,startBeat,endBeat,beats}], sequence:[names], cells:[names|null], ... }
   */
  function inferChords(smf, opts) {
    opts = opts || {};
    if (!smf || !smf.ok) return fail((smf && smf.error) || 'corrupt', (smf && smf.message) || 'MIDIデータがありません。');
    var songdb = songdbOf();
    if (!songdb || !theoryOf()) return fail('internal', 'コード判定モジュールが読み込まれていません。');
    var ppq = smf.ppq || 480;
    var step = opts.gridBeats && opts.gridBeats > 0 ? opts.gridBeats : 1;
    // Ignore percussion channel 10 (0-based channel 9)
    var melodic = smf.notes.filter(function (n) { return n.channel !== 9; });
    if (!melodic.length) {
      return fail('no_notes', 'ドラム（チャンネル10）以外のノートが含まれていません。メロディやコードを含むMIDIファイルを選んでください。');
    }
    var maxEnd = 0;
    var norm = melodic.map(function (n) {
      var s = n.startTick / ppq;
      var e = Math.max(n.endTick < 0 ? n.startTick + ppq / 4 : n.endTick, n.startTick + 1) / ppq;
      if (e <= s) e = s + step / 4;
      if (e > maxEnd) maxEnd = e;
      return { pitch: n.pitch, pc: n.pitch % 12, start: s, end: e };
    });
    var totalCells = Math.ceil(maxEnd / step - 1e-6);
    if (totalCells > 20000) totalCells = 20000;
    var cells = [];
    var lastGood = null;
    for (var ci = 0; ci < totalCells; ci++) {
      var cs = ci * step, ce = cs + step;
      var pcWeight = {};
      var bassMidi = 999;
      var bassPc = null;
      var overlapAny = false;
      for (var ni = 0; ni < norm.length; ni++) {
        var nn = norm[ni];
        if (nn.start < ce - 1e-4 && nn.end > cs + 1e-4) {
          var ov = Math.min(ce, nn.end) - Math.max(cs, nn.start);
          if (ov <= 1e-4) continue;
          pcWeight[nn.pc] = (pcWeight[nn.pc] || 0) + ov;
          overlapAny = true;
          if (nn.pitch < bassMidi) { bassMidi = nn.pitch; bassPc = nn.pc; }
        }
      }
      if (!overlapAny) { cells.push(null); lastGood = null; continue; }
      var pcs = Object.keys(pcWeight).map(Number);
      var res = songdb.identifyChordFromPcs(pcs, { bassPc: bassPc });
      if (res) { cells.push(res); lastGood = res; }
      else cells.push(null);
    }
    var chords = mergeConsecutive(cells, step);
    if (!chords.length) return fail('no_chords', '拍・小節グリッドからコードを1つも推定できませんでした。');
    var seq = chords.map(function (c) { return c.name; });
    var tempo = smf.tempos && smf.tempos.length ? Math.round(60000000 / smf.tempos[0].usPerQuarter) : 120;
    var ts = smf.timeSignatures && smf.timeSignatures.length ? smf.timeSignatures[0] : { num: 4, den: 4 };
    return {
      ok: true, chords: chords, sequence: seq,
      cells: cells.map(function (c) { return c ? c.name : null; }),
      gridBeats: step, totalBeats: totalCells * step,
      tempoBpm: tempo, timeSig: ts.num + '/' + ts.den, ppq: ppq, format: smf.format
    };
  }

  return { parseSMF: parseSMF, inferChords: inferChords };
});

