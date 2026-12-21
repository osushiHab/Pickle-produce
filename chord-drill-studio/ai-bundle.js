/* =========================================================================
   Chord Drill Studio — ai-bundle.js
   Zero-dependency offline JS inference for the scratch-trained models in
   work/chord-models/, bundled into one file (mini-app 80-file limit):
     notation_parser.js -> window.ChordNotationParser
     analyzer.js        -> window.ChordAnalyzerModel
     harmony_model_weights.js + harmony_model.js
                        -> window.HARMONY_MODEL_WEIGHTS + window.HarmonyModel
     genre_model_weights.js + genre_model.js
                        -> window.GENRE_MODEL_WEIGHTS + window.GenreModel
   plus ChordAITools (YouTube URL id, audio quality check, source attribution,
   JSON/CSV/MIDI exporters) -> window.ChordAITools
   ========================================================================= */

/* -----------------------------------------------------------------------
   >>> work/chord-models/notation_parser.js
   ----------------------------------------------------------------------- */
/* =========================================================================
   Chord Drill Studio — models/notation_parser.js
   Zero-dependency Japanese chord-chart notation parser & chord normalizer.
   Works in browsers (window.ChordNotationParser) and CommonJS (module.exports).
   ========================================================================= */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.ChordNotationParser = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';
  var SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  var LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  var NO_CHORD_RE = /^(?:n\.?c\.?|no\s*chord|n|none|-|なし|無音)$/i;

  var SUFFIX_ALIASES = [
    [/^(?:maj7|M7|Ma7|j7|△7|Δ7)$/, 'maj7'],
    [/^(?:maj9|M9|△9)$/, 'maj9'],
    [/^(?:maj11|M11)$/, 'maj11'],
    [/^(?:maj13|M13)$/, 'maj13'],
    [/^(?:maj7#11|M7#11|△7#11)$/, 'maj7#11'],
    [/^(?:maj6|6)$/, '6'],
    [/^(?:maj|M|△|Δ)$/, ''],
    [/^(?:m7-5|m7b5|m7♭5|ø7?|m7\(b5\)|min7b5|min7-5)$/, 'm7b5'],
    [/^(?:mM7|mMaj7|mmaj7|minmaj7|m-j7)$/, 'mMaj7'], // canonical export name is mMaj7
    [/^(?:mmaj9|mMaj9)$/, 'mMaj9'],
    [/^min7$/, 'm7'],
    [/^min9$/, 'm9'],
    [/^min11$/, 'm11'],
    [/^min13$/, 'm13'],
    [/^min6$/, 'm6'],
    [/^(?:min|m|-)$/, 'm'],
    [/^m9$/, 'm9'],
    [/^m11$/, 'm11'],
    [/^m13$/, 'm13'],
    [/^m6$/, 'm6'],
    [/^(?:m69|m6\/9)$/, 'm69'],
    [/^(?:madd9|m\(add9\)|madd2)$/, 'madd9'],
    [/^m7b5$/, 'm7b5'],
    [/^(?:dim7|o7|°7|07)$/, 'dim7'],
    [/^(?:dim|o|°)$/, 'dim'],
    [/^(?:aug7|\+7|7#5|7\+5|7\(\+5\))$/, 'aug7'],
    [/^(?:augmaj7|augM7|maj7#5|M7#5)$/, 'augmaj7'],
    [/^(?:aug|\+|aug5|\(\+5\))$/, 'aug'],
    [/^(?:sus4|sus|s4)$/, 'sus4'],
    [/^sus2$/, 'sus2'],
    [/^(?:7sus4|sus47|7sus|sus7)$/, '7sus4'],
    [/^(?:9sus4|9sus|sus79|sus4\(b7,9\)|7sus4\(9\))$/, '9sus4'],
    [/^(?:13sus4|13sus|sus7913|sus4\(b7,9,13\))$/, '13sus4'],
    [/^(?:7alt|alt)$/, '7alt'],
    [/^(?:7b9|7-9|7\(b9\)|79b)$/, '7b9'],
    [/^(?:7#9|7\+9|7\(#9\)|79#)$/, '7#9'],
    [/^(?:7#11|7911#|7\(#11\)|7add11#)$/, '7#11'],
    [/^(?:7b13|7913b|7\(b13\))$/, '7b13'],
    [/^(?:7b9b13|79b13b|7\(b9,b13\))$/, '7b9b13'],
    [/^7b9#11$/, '7b9#11'],
    [/^7b5$/, '7b5'],
    [/^(?:7add11|7\(11\)|7\+11|711)$/, '7add11'],
    [/^(?:7add13|7\(13\))$/, '7add13'],
    [/^(?:7add9|7\(9\))$/, '7add9'],
    [/^(?:add9|add2|\(9\)|\(add9\))$/, 'add9'],
    [/^(?:add11|add4)$/, 'add11'],
    [/^(?:add13|add6)$/, 'add13'],
    [/^(?:69|6\/9|6\(9\)|maj6\(9\))$/, '69'],
    [/^(?:9|dom9)$/, '9'],
    [/^(?:11|dom11)$/, '11'],
    [/^(?:13|dom13)$/, '13'],
    [/^(?:5|no3|power)$/, '5'],
    [/^(?:7|dom7)$/, '7'],
    [/^6b9$/, '6b9']
  ];
  var CANONICAL_SUFFIXES = ['', 'm', '5', '6', 'm6', '7', 'maj7', 'm7', 'mMaj7', 'mMaj9', 'dim', 'dim7',
    'm7b5', 'aug', 'aug7', 'augmaj7', 'sus2', 'sus4', '7sus4', '9sus4', '13sus4',
    '9', 'm9', 'maj9', '11', 'm11', '13', 'm13', '69', 'm69', 'add9', 'madd9',
    'add11', 'add13', '7b9', '7#9', '7#11', '7b13', '7b9b13', '7b9#11', '7b5',
    '7add11', '7add13', '7add9', 'maj7#11', '7alt', '6b9', 'maj11', 'maj13'];

  function nfkc(s) {
    var t = String(s == null ? '' : s);
    try { t = t.normalize('NFKC'); } catch (e) {}
    return t.replace(/♯/g, '#').replace(/♭/g, 'b').replace(/＃/g, '#').replace(/ｂ/g, 'b')
      .replace(/－/g, '-').replace(/＋/g, '+');
  }
  function notePc(name) {
    var m = /^([A-Ga-g])([#b]{0,2})$/.exec(String(name || '').trim());
    if (!m) return null;
    var pc = LETTER_PC[m[1].toUpperCase()];
    for (var i = 0; i < m[2].length; i++) pc += m[2][i] === '#' ? 1 : -1;
    return ((pc % 12) + 12) % 12;
  }
  function pcName(pc, preferFlat) {
    return (preferFlat ? FLAT_NAMES : SHARP_NAMES)[((pc % 12) + 12) % 12];
  }
  function mapSuffix(sfx) {
    var s = String(sfx == null ? '' : sfx).trim();
    if (s === '') return '';
    if (CANONICAL_SUFFIXES.indexOf(s) >= 0) return s;
    for (var i = 0; i < SUFFIX_ALIASES.length; i++) {
      if (SUFFIX_ALIASES[i][0].test(s)) return SUFFIX_ALIASES[i][1];
    }
    return null;
  }
  function classifySuffix(s) {
    var out = { suffix: s, family: 'maj', triad: 'maj', seventh: null, tensions: [],
      isTension: false, isSeventh: false, isMinor: false, isDim: false,
      isHalfDim: false, isAug: false, isSus: false };
    if (s === '') return out;
    if (s === 'm') { out.family = 'min'; out.triad = 'min'; out.isMinor = true; return out; }
    if (s === '5') { out.triad = 'pow'; return out; }
    if (s === '6' || s === '69' || s === '6b9' || s === 'add9' || s === 'add11' || s === 'add13') {
      if (s === '6') out.tensions = ['6'];
      else if (s === '69') out.tensions = ['6', '9'];
      else if (s === '6b9') out.tensions = ['6', 'b9'];
      else if (s === 'add9') out.tensions = ['9'];
      else if (s === 'add11') out.tensions = ['11'];
      else out.tensions = ['13'];
      out.isTension = true; return out;
    }
    if (s === 'm6' || s === 'm69' || s === 'madd9') {
      out.family = 'min'; out.triad = 'min'; out.isMinor = true;
      out.tensions = s === 'm6' ? ['6'] : (s === 'm69' ? ['6', '9'] : ['9']);
      out.isTension = true; return out;
    }
    if (['7', '9', '11', '13', '7b9', '7#9', '7#11', '7b13', '7b9b13', '7b9#11', '7b5',
      '7add11', '7add13', '7add9', '7alt', 'aug7', '7sus4', '9sus4', '13sus4'].indexOf(s) >= 0) {
      out.family = 'dom7'; out.triad = 'maj'; out.seventh = 'dom7'; out.isSeventh = true;
      if (s === '7sus4' || s === '9sus4' || s === '13sus4') {
        out.family = 'sus'; out.triad = 'sus'; out.isSus = true;
      }
      if (s === 'aug7') { out.family = 'aug'; out.triad = 'aug'; out.isAug = true; }
      var tens = [];
      if (s === '7sus4') tens = ['sus4'];
      else if (s === '9sus4') tens = ['sus4', '9'];
      else if (s === '13sus4') tens = ['sus4', '13'];
      else if (s !== '7' && s !== 'aug7') {
        if (s.indexOf('b9') >= 0) tens.push('b9');
        if (s.indexOf('#9') >= 0) tens.push('#9');
        if (s.indexOf('#11') >= 0) tens.push('#11');
        if (s.indexOf('b13') >= 0) tens.push('b13');
        if (s.indexOf('alt') >= 0) tens.push('alt');
        if (s === '7b5') tens.push('b5');
        if (s === '9' || s === '11' || s === '13') tens.push('9');
        if (s === '11' || s === '13') tens.push('11');
        if (s === '13') tens.push('13');
        if (s === '7add11') tens.push('11');
        if (s === '7add13') tens.push('13');
        if (s === '7add9') tens.push('9');
        if (s === '7#11') tens = ['#11'];
        if (s === '7b9') tens = ['b9'];
        if (s === '7#9') tens = ['#9'];
        if (s === '7b13') tens = ['b13'];
        if (s === '7b9b13') tens = ['b9', 'b13'];
        if (s === '7b9#11') tens = ['b9', '#11'];
      }
      var uniq = [];
      tens.forEach(function (t) { if (uniq.indexOf(t) < 0) uniq.push(t); });
      out.tensions = uniq;
      out.isTension = uniq.some(function (t) { return t !== 'sus4'; });
      return out;
    }
    if (s === 'maj7' || s === 'maj9' || s === 'maj7#11' || s === 'maj11' || s === 'maj13') {
      out.family = 'maj7'; out.triad = 'maj'; out.seventh = 'maj7'; out.isSeventh = true;
      out.tensions = s === 'maj9' ? ['9'] : s === 'maj7#11' ? ['#11'] : s === 'maj11' ? ['11'] : s === 'maj13' ? ['13'] : [];
      out.isTension = out.tensions.length > 0; return out;
    }
    if (s === 'm7' || s === 'm9' || s === 'm11' || s === 'm13') {
      out.family = 'min7'; out.triad = 'min'; out.seventh = 'min7'; out.isMinor = true; out.isSeventh = true;
      out.tensions = s === 'm9' ? ['9'] : s === 'm11' ? ['9', '11'] : s === 'm13' ? ['9', '11', '13'] : [];
      out.isTension = out.tensions.length > 0; return out;
    }
    if (s === 'mMaj7' || s === 'mMaj9') {
      out.family = 'minmaj7'; out.triad = 'min'; out.seventh = 'maj7'; out.isMinor = true; out.isSeventh = true;
      out.tensions = s === 'mMaj9' ? ['9'] : []; out.isTension = out.tensions.length > 0; return out;
    }
    if (s === 'm7b5') { out.family = 'm7b5'; out.triad = 'dim'; out.seventh = 'm7b5'; out.isMinor = true; out.isHalfDim = true; out.isSeventh = true; return out; }
    if (s === 'dim') { out.family = 'dim'; out.triad = 'dim'; out.isDim = true; return out; }
    if (s === 'dim7') { out.family = 'dim7'; out.triad = 'dim'; out.seventh = 'dim7'; out.isDim = true; out.isSeventh = true; return out; }
    if (s === 'aug') { out.family = 'aug'; out.triad = 'aug'; out.isAug = true; return out; }
    if (s === 'augmaj7') { out.family = 'aug'; out.triad = 'aug'; out.seventh = 'maj7'; out.isAug = true; out.isSeventh = true; return out; }
    if (s === 'sus4') { out.family = 'sus'; out.triad = 'sus'; out.isSus = true; out.tensions = ['sus4']; return out; }
    if (s === 'sus2') { out.family = 'sus'; out.triad = 'sus'; out.isSus = true; out.tensions = ['sus2']; return out; }
    return out;
  }
  function chordIntervals(suffix) {
    var q = classifySuffix(suffix), s = suffix, iv = [0], triad = q.triad;
    if (triad === 'pow') iv = [0, 7];
    else if (q.isSus) iv = [0, (s === 'sus2') ? 2 : 5, 7];
    else if (triad === 'dim') iv = [0, 3, 6];
    else if (triad === 'aug') iv = [0, 4, 8];
    else if (triad === 'min') iv = [0, 3, 7];
    else iv = [0, 4, 7];
    if (q.seventh === 'dom7') iv.push(10);
    else if (q.seventh === 'maj7') iv.push(11);
    else if (q.seventh === 'min7') iv.push(10);
    else if (q.seventh === 'dim7') iv.push(9);
    else if (q.seventh === 'm7b5') iv.push(10);
    function add(pc) { if (iv.indexOf(pc) < 0) iv.push(pc); }
    (q.tensions || []).forEach(function (t) {
      if (t === '9') add(2); else if (t === 'b9') add(1); else if (t === '#9') add(3);
      else if (t === '11') add(5); else if (t === '#11') add(6); else if (t === 'b13') add(8);
      else if (t === '13') add(9); else if (t === '6') add(9); else if (t === 'b5') add(6);
      else if (t === 'alt') { add(1); add(3); add(6); }
    });
    return iv;
  }
  function chordPcs(rootPc, suffix) {
    var iv = chordIntervals(suffix), out = [];
    iv.forEach(function (i) { var pc = ((rootPc + i) % 12 + 12) % 12; if (out.indexOf(pc) < 0) out.push(pc); });
    out.sort(function (a, b) { return a - b; });
    return out;
  }

  function makeNoChord(raw) {
    return { raw: raw, canonical: 'N.C.', canonicalName: 'N.C.', isNoChord: true, supported: true,
      root: null, rootPc: null, bass: null, bassPc: null, slash: null, suffix: '',
      quality: classifySuffix(''), tones: [] };
  }

  function normalizeChordToken(rawInput) {
    var raw = String(rawInput == null ? '' : rawInput).trim();
    if (raw === '') return null;
    var s = nfkc(raw).trim();
    if (NO_CHORD_RE.test(s)) return makeNoChord(raw);
    // strip trailing punctuation; strip enclosing brackets only when they wrap the whole token
    s = s.replace(/[,、。;；:：]+$/, '').trim();
    var wrap = /^([\(\[（【]+)(.+)([\)\]）】]+)$/.exec(s);
    if (wrap && wrap[1].length === wrap[3].length) {
      var inner = wrap[2].trim();
      // only unwrap when balanced (do not break chord extensions like F7(11) or Am7(b5))
      var opens = (inner.match(/[\(\[（【]/g) || []).length;
      var closes = (inner.match(/[\)\]）】]/g) || []).length;
      if (opens === closes) s = inner;
    }
    if (NO_CHORD_RE.test(s)) return makeNoChord(raw);
    var m = /^([A-Ga-g])([#b]{0,2})(.*)$/.exec(s);
    if (!m) return null;
    var rootLetter = m[1].toUpperCase();
    // lowercase root only valid as minor when user writes e.g. 'am' (not standard); keep uppercase behavior
    var acc = m[2] || '';
    var rest = (m[3] || '').trim();
    var slash = null;
    var sufStr = rest;
    if (rest.indexOf('/') >= 0) {
      var parts = rest.split('/');
      sufStr = parts[0].trim();
      var bm = /^([A-Ga-g])([#b]{0,2})$/.exec(parts[1].trim());
      if (bm) slash = bm[1].toUpperCase() + (bm[2] || '');
      else if (parts[1] && parts[1].trim() !== '') {
        // slash with non-note (e.g. Harte degree '/3') -> ignore bass but still parse chord
        slash = null;
      }
    }
    var suffix = mapSuffix(sufStr);
    if (suffix === null) return null;
    var root = rootLetter + acc;
    var rootPc = notePc(root);
    if (rootPc === null) return null;
    var q = classifySuffix(suffix);
    var bass = slash || root;
    var bassPc = slash ? notePc(slash) : rootPc;
    var canon = root + suffix + (slash ? '/' + slash : '');
    return { raw: raw, canonical: canon, canonicalName: canon, isNoChord: false, supported: true,
      root: root, rootPc: rootPc, bass: bass, bassPc: bassPc, slash: slash, suffix: suffix,
      quality: q, tones: chordPcs(rootPc, suffix) };
  }

  /* ----------------------------------------------------------- section heads */
  var SECTION_MAP = [
    { re: /^(イントロ|前奏|導入|intro)$/i, type: 'intro', jp: 'イントロ' },
    { re: /^(Aメロ|aメロ|1番A|A\s*メロ|verse|V1|Aセクション|Aセク)$/i, type: 'verse', jp: 'Aメロ' },
    { re: /^(Bメロ|bメロ|B\s*メロ|pre[- ]?chorus|prechorus|プリコーラス|Bセクション|Bセク)$/i, type: 'pre-chorus', jp: 'Bメロ' },
    { re: /^(Cメロ|cメロ|C\s*メロ|bridge|ブリッジ)$/i, type: 'bridge', jp: 'Cメロ' },
    { re: /^(間奏|interlude|solo|ソロ)$/i, type: 'interlude', jp: '間奏' },
    { re: /^(サビ|chorus|hook|refrain|コーラス)$/i, type: 'chorus', jp: 'サビ' },
    { re: /^(大サビ|ラスサビ|落ちサビ|ラストサビ|最後のサビ|final\s*chorus)$/i, type: 'chorus', jp: '大サビ' },
    { re: /^(アウトロ|後奏|outro|coda|ending|エンディング)$/i, type: 'outro', jp: 'アウトロ' },
    { re: /^(Dメロ|dメロ|D\s*メロ|ラップ|rap)$/i, type: 'verse', jp: 'Dメロ' }
  ];
  function matchSection(rawLabel) {
    var t = nfkc(rawLabel).trim();
    t = t.replace(/^[■●★◆◇▼▽▶►→※\*\#\-–—\s【\[（(「『]+/, '').replace(/[】\]）)」』\s:：]+$/, '');
    t = t.replace(/\s*\d+\s*(番|回目|回)?$/, '').trim();
    t = t.replace(/\s*\(.*\)\s*$/, '').trim();
    for (var i = 0; i < SECTION_MAP.length; i++) {
      if (SECTION_MAP[i].re.test(t)) {
        return { rawLabel: rawLabel, label: SECTION_MAP[i].jp, type: SECTION_MAP[i].type };
      }
    }
    return null;
  }
  var SECTION_TOKEN_TEST = /^(?:【[^】]+】|\[[^\]]+\]|■.+|●.+|★.+)$/;

  /* ------------------------------------------------------------- modulation */
  var KEY_TOKEN = /^([A-Ga-g])([#b]?)(?:\s*(major|minor|maj|min|メジャー|マイナー|長調|短調|m))?$/i;
  function parseKeyToken(rootStr, accStr, modeStr) {
    var pc = notePc((rootStr || '').toUpperCase() + (accStr || ''));
    if (pc === null) return null;
    var ms = String(modeStr || '').toLowerCase();
    var mode = (ms === 'minor' || ms === 'min' || ms === 'マイナー' || ms === '短調' || ms === 'm') ? 'minor' : 'major';
    return { root: (rootStr || '').toUpperCase() + (accStr || ''), tonic: pc, mode: mode, name: pcName(pc, (accStr || '').indexOf('b') >= 0) + ' ' + mode };
  }
  var MOD_LINE_RE = /^(?:(?:key|キー|調|転調)\s*[:：]?\s*)?([A-Ga-g][#b]?(?:\s*(?:major|minor|maj|min|メジャー|マイナー|長調|短調))?)\s*(?:→|->|⇒|=>|＞|>|から|to)\s*([A-Ga-g][#b]?(?:\s*(?:major|minor|maj|min|メジャー|マイナー|長調|短調))?)\s*(?:へ)?\s*(?:転調)?$/i;
  function parseModulationLine(line) {
    var t = nfkc(line).trim();
    var m = MOD_LINE_RE.exec(t);
    if (!m) return null;
    function parsePart(p) {
      var mm = /^([A-Ga-g])([#b]?)\s*(.*)$/.exec(p.trim());
      if (!mm) return null;
      return parseKeyToken(mm[1], mm[2], mm[3]);
    }
    var from = parsePart(m[1]), to = parsePart(m[2]);
    if (!from || !to) return null;
    return { from: from, to: to };
  }

  function isBeatLine(line) {
    var t = nfkc(line).trim();
    return /^\d+\.\d+$/.test(t);
  }

  /* ------------------------------------------------------------- main parser */
  function parseChart(text, opts) {
    opts = opts || {};
    var rawText = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
    var lines = rawText.split('\n');
    var chords = [], events = [], sections = [], modulations = [], beats = [];
    var curSection = null;
    var curBarNumber = null;
    var lastBarNumber = null;
    var pendingModTo = null;
    var rawChordCount = 0;

    function ensureSection() {
      if (!curSection) {
        curSection = { index: sections.length, rawLabel: '(先頭)', label: '先頭', type: 'verse', startChordIndex: 0, endChordIndex: 0 };
        sections.push(curSection);
      }
    }
    function pushChord(c, extra) {
      ensureSection();
      rawChordCount++;
      var obj = {
        index: chords.length,
        raw: c.raw,
        canonical: c.canonical,
        canonicalName: c.canonicalName,
        isNoChord: c.isNoChord,
        supported: true,
        root: c.root,
        rootPc: c.rootPc,
        bass: c.bass,
        bassPc: c.bassPc,
        slash: c.slash,
        suffix: c.suffix,
        quality: c.quality,
        tones: c.tones,
        barNumber: extra.barNumber != null ? extra.barNumber : curBarNumber,
        beat: extra.beat != null ? extra.beat : null,
        parenthesized: !!extra.parenthesized,
        sectionIndex: curSection.index
      };
      chords.push(obj);
      curSection.endChordIndex = chords.length;
      events.push({ type: c.isNoChord ? 'no_chord' : 'chord', index: obj.index, chord: obj, parenthesized: obj.parenthesized, line: extra.lineNo });
      return obj;
    }

    for (var li = 0; li < lines.length; li++) {
      var line = nfkc(lines[li]);
      var trimmed = line.trim();
      if (trimmed === '') continue;
      // 1. modulation line
      var mod = parseModulationLine(trimmed);
      if (mod) {
        modulations.push({ from: mod.from, to: mod.to, atChordIndex: chords.length, line: li + 1 });
        events.push({ type: 'modulation', from: mod.from, to: mod.to, atChordIndex: chords.length, line: li + 1 });
        pendingModTo = mod.to;
        continue;
      }
      // 2. beat-number-only line (e.g. '10.1')
      if (isBeatLine(trimmed)) {
        var bm = /^(\d+)\.(\d+)$/.exec(trimmed);
        curBarNumber = parseInt(bm[1], 10);
        var beatEv = { type: 'beat', bar: curBarNumber, beat: parseInt(bm[2], 10), atChordIndex: chords.length, line: li + 1 };
        beats.push({ bar: beatEv.bar, beat: beatEv.beat, atChordIndex: chords.length });
        events.push(beatEv);
        continue;
      }
      // 3. section-heading-only line
      var sec = matchSection(trimmed);
      if (sec) {
        // only treat as heading when line doesn't contain obvious chord tokens beyond the heading text
        curSection = { index: sections.length, rawLabel: sec.rawLabel, label: sec.label, type: sec.type,
          startChordIndex: chords.length, endChordIndex: chords.length, line: li + 1 };
        sections.push(curSection);
        events.push({ type: 'section', section: curSection, line: li + 1 });
        continue;
      }
      // 4. general token line: keep parentheses as part of token (to flag continuation)
      //    normalize decorative chars
      var cleaned = trimmed
        .replace(/[|｜‖]/g, ' ')
        .replace(/[：:／]/g, function (m) { return m === '／' ? '/' : ' '; });
      // spaces (incl. full-width, tabs)
      var toks = cleaned.split(/[\s\u3000]+/).filter(function (x) { return x !== ''; });
      for (var ti = 0; ti < toks.length; ti++) {
        var tok = toks[ti].trim();
        if (tok === '') continue;
        if (tok === '|' || tok === '｜') continue;
        if (/^(弱起|アウフタクト|pickup)$/i.test(tok)) {
          events.push({ type: 'pickup', atChordIndex: chords.length, line: li + 1 });
          continue;
        }
        if (/^(%|／|\/|repeat|くり返し|反復)$/.test(tok)) {
          events.push({ type: 'repeat', atChordIndex: chords.length, line: li + 1 });
          continue;
        }
        // inline section token like 【サビ】 or ■Aメロ
        if (SECTION_TOKEN_TEST.test(tok)) {
          var sec2 = matchSection(tok);
          if (sec2) {
            curSection = { index: sections.length, rawLabel: sec2.rawLabel, label: sec2.label, type: sec2.type,
              startChordIndex: chords.length, endChordIndex: chords.length, line: li + 1 };
            sections.push(curSection);
            events.push({ type: 'section', section: curSection, line: li + 1 });
            continue;
          }
        }
        // parenthesized continuation
        var parenthesized = false;
        var mpar = /^[\(（](.+)[\)）]$/.exec(tok);
        if (mpar) { parenthesized = true; tok = mpar[1].trim(); }
        // bar number prefix (e.g. '30FM7', '12.3G7', '30')
        var tokBar = null, tokBeat = null;
        var mbar = /^(\d+)(?:\.(\d+))?(.*)$/.exec(tok);
        if (mbar) {
          var restAfter = mbar[3] || '';
          if (restAfter === '') {
            curBarNumber = parseInt(mbar[1], 10);
            lastBarNumber = curBarNumber;
            events.push({ type: 'bar', bar: curBarNumber, atChordIndex: chords.length, line: li + 1 });
            continue;
          }
          if (/^[A-Ga-g]/.test(restAfter)) {
            tokBar = parseInt(mbar[1], 10);
            if (mbar[2] != null) tokBeat = parseInt(mbar[2], 10);
            curBarNumber = tokBar;
            lastBarNumber = tokBar;
            tok = restAfter;
          }
        }
        // chord might itself contain '/' (slash chord) — handled by normalizeChordToken
        var c = normalizeChordToken(tok);
        if (c) {
          pushChord(c, { barNumber: tokBar, beat: tokBeat, parenthesized: parenthesized, lineNo: li + 1 });
        } else {
          // unrecognized token: could be a section heading with suffix like 'サビ2' or lyric-ish text
          var sec3 = matchSection(tok);
          if (sec3) {
            curSection = { index: sections.length, rawLabel: sec3.rawLabel, label: sec3.label, type: sec3.type,
              startChordIndex: chords.length, endChordIndex: chords.length, line: li + 1 };
            sections.push(curSection);
            events.push({ type: 'section', section: curSection, line: li + 1 });
          } else {
            events.push({ type: 'unknown', token: tok, line: li + 1 });
          }
        }
      }
    }
    // derive modulation spans for analysis
    sections.forEach(function (s) { if (s.endChordIndex < s.startChordIndex) s.endChordIndex = s.startChordIndex; });
    var realChords = chords.filter(function (c) { return !c.isNoChord; });
    return {
      ok: true,
      version: VERSION,
      rawText: rawText,
      sections: sections,
      chords: chords,
      events: events,
      modulations: modulations,
      beats: beats,
      stats: {
        chordEvents: chords.length,
        chordCount: realChords.length,
        noChordCount: chords.length - realChords.length,
        sectionCount: sections.length,
        modulationCount: modulations.length,
        beatMarkerCount: beats.length,
        parenthesizedCount: chords.filter(function (c) { return c.parenthesized; }).length,
        unknownTokenCount: events.filter(function (e) { return e.type === 'unknown'; }).length,
        barNumbersSeen: lastBarNumber != null
      }
    };
  }

  /** Parse a plain array of chord strings (canonical or common notation). */
  function parseChordList(list) {
    var chords = [];
    (list || []).forEach(function (raw, i) {
      var c = normalizeChordToken(raw);
      if (!c) return;
      chords.push({
        index: chords.length, raw: c.raw, canonical: c.canonical, canonicalName: c.canonicalName,
        isNoChord: c.isNoChord, supported: true, root: c.root, rootPc: c.rootPc, bass: c.bass,
        bassPc: c.bassPc, slash: c.slash, suffix: c.suffix, quality: c.quality, tones: c.tones,
        barNumber: null, beat: null, parenthesized: false, sectionIndex: 0
      });
    });
    return {
      ok: true, version: VERSION, rawText: (list || []).join(' '), sections: [{ index: 0, rawLabel: '(リスト)', label: 'リスト', type: 'verse', startChordIndex: 0, endChordIndex: chords.length }],
      chords: chords, events: chords.map(function (c) { return { type: c.isNoChord ? 'no_chord' : 'chord', index: c.index, chord: c }; }),
      modulations: [], beats: [], stats: { chordEvents: chords.length,
        chordCount: chords.filter(function (c) { return !c.isNoChord; }).length,
        noChordCount: chords.filter(function (c) { return c.isNoChord; }).length, sectionCount: 1,
        modulationCount: 0, beatMarkerCount: 0, parenthesizedCount: 0, unknownTokenCount: 0, barNumbersSeen: false }
    };
  }

  return {
    VERSION: VERSION,
    SHARP_NAMES: SHARP_NAMES, FLAT_NAMES: FLAT_NAMES, CANONICAL_SUFFIXES: CANONICAL_SUFFIXES,
    nfkc: nfkc, notePc: notePc, pcName: pcName, mapSuffix: mapSuffix, classifySuffix: classifySuffix,
    chordIntervals: chordIntervals, chordPcs: chordPcs, normalizeChordToken: normalizeChordToken,
    matchSection: matchSection, parseModulationLine: parseModulationLine,
    parseChart: parseChart, parseChordList: parseChordList
  };
});


/* -----------------------------------------------------------------------
   >>> work/chord-models/analyzer.js
   ----------------------------------------------------------------------- */
/* =========================================================================
   Chord Drill Studio — models/analyzer.js
   Zero-dependency chord-progression analyzer (key / modulation / degree /
   function / pattern / difficulty), with optional neural harmony model hooks.
   Also exposes the exact deterministic key scoring used by genre features
   (kept integer-valued so Python and JS agree bit-for-bit).
   Works in browsers (window.ChordAnalyzerModel) and CommonJS.
   ========================================================================= */
(function (root, factory) {
  var P = null;
  if (typeof module !== 'undefined' && module.exports) {
    try { P = require('./notation_parser.js'); } catch (e) { P = null; }
  }
  if (!P && root && root.ChordNotationParser) P = root.ChordNotationParser;
  var api = factory(P, root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.ChordAnalyzerModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (P, root) {
  'use strict';
  var VERSION = '1.0.0';

  var SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  function pcName(pc, preferFlat) { return (preferFlat ? FLAT_NAMES : SHARP_NAMES)[((pc % 12) + 12) % 12]; }
  function parserOf(opts) {
    if (opts && opts.parser) return opts.parser;
    if (P) return P;
    if (root && root.ChordNotationParser) return root.ChordNotationParser;
    throw new Error('ChordNotationParser is not loaded');
  }
  function toChords(input, opts) {
    if (typeof input === 'string') {
      var pp = parserOf(opts);
      return pp.parseChart(input, opts).chords;
    }
    if (Array.isArray(input)) {
      if (input.length && typeof input[0] === 'string') return parserOf(opts).parseChordList(input).chords;
      return input;
    }
    if (input && Array.isArray(input.chords)) return input.chords;
    return [];
  }

  var MAJOR_SCALE = { 0: 0, 2: 1, 4: 2, 5: 3, 7: 4, 9: 5, 11: 6 };
  var MINOR_SCALE = { 0: 0, 2: 1, 3: 2, 5: 3, 7: 4, 8: 5, 10: 6 };
  var MAJOR_W = { 0: 10, 2: 5, 4: 4, 5: 8, 7: 9, 9: 6, 11: 3 };
  var MINOR_W = { 0: 10, 2: 4, 3: 6, 5: 8, 7: 9, 8: 6, 10: 5 };
  var MAJOR_DIATONIC_Q = { 0: ['maj', 'maj7'], 2: ['min', 'min7'], 4: ['min', 'min7'], 5: ['maj', 'maj7'], 7: ['maj', 'dom7', 'maj7'], 9: ['min', 'min7'], 11: ['dim', 'dim7', 'm7b5'] };
  var MINOR_DIATONIC_Q = { 0: ['min', 'min7'], 2: ['dim', 'm7b5'], 3: ['maj', 'maj7'], 5: ['min', 'min7'], 7: ['min', 'dom7', 'maj'], 8: ['maj', 'maj7'], 10: ['maj', 'dom7'] };

  function isNoC(c) { return !c || c.isNoChord || c.rootPc == null; }
  function famOf(c) { return (c.quality && c.quality.family) ? c.quality.family : 'maj'; }
  function seventhOf(c) { return c.quality ? c.quality.seventh : null; }

  /* --------------------------------------------------------- key scoring */
  function keyScore(chords, tonic, mode) {
    var total = 0;
    var scale = mode === 'major' ? MAJOR_SCALE : MINOR_SCALE;
    var wmap = mode === 'major' ? MAJOR_W : MINOR_W;
    var dq = mode === 'major' ? MAJOR_DIATONIC_Q : MINOR_DIATONIC_Q;
    var n = chords.length, prev = null;
    for (var i = 0; i < n; i++) {
      var c = chords[i];
      if (isNoC(c)) { prev = c; continue; }
      var deg = ((c.rootPc - tonic) % 12 + 12) % 12;
      var fam = famOf(c);
      if (Object.prototype.hasOwnProperty.call(scale, deg)) {
        total += wmap[deg];
        if (dq[deg] && dq[deg].indexOf(fam) >= 0) total += 3;
        if (deg === 7 && fam === 'dom7' && mode === 'major') total += 5;
      } else {
        if ((fam === 'maj' || fam === 'maj7') && [1, 3, 8, 10].indexOf(deg) >= 0) total -= 1;
        else if (deg === 1 && fam === 'dom7') total += 1;
        else total -= 4;
      }
      if (prev && !isNoC(prev)) {
        if ((famOf(prev) === 'dom7' || famOf(prev) === 'aug') && seventhOf(prev) === 'dom7') {
          if (((prev.rootPc - 5) % 12 + 12) % 12 === c.rootPc) {
            total += 8;
            if (((prev.rootPc - tonic) % 12 + 12) % 12 === 7) total += 4;
          }
        }
      }
      if (i === 0 && deg === 0 && ['maj', 'maj7', 'min', 'min7'].indexOf(fam) >= 0) total += 4;
      if (i === n - 1 && deg === 0) {
        if (mode === 'major' && ['maj', 'maj7', '6'].indexOf(fam) >= 0) total += 8;
        else if (mode === 'minor' && ['min', 'min7', 'mMaj7', 'm6'].indexOf(fam) >= 0) total += 8;
        else if (['maj', 'maj7', 'min', 'min7'].indexOf(fam) >= 0) total += 3;
      }
      prev = c;
    }
    return total;
  }

  function round3(x) { return Math.round(x * 1000) / 1000; }

  function estimateKey(chords, opts) {
    opts = opts || {};
    if (opts.tonic != null && opts.mode) {
      return { tonic: opts.tonic, mode: opts.mode, name: pcName(opts.tonic, false) + ' ' + opts.mode,
        score: keyScore(chords, opts.tonic, opts.mode), confidence: 1.0, scores: [], method: 'given' };
    }
    var scores = [];
    for (var t = 0; t < 12; t++) {
      ['major', 'minor'].forEach(function (mode) {
        var sc = keyScore(chords, t, mode);
        scores.push({ tonic: t, mode: mode, name: pcName(t) + ' ' + mode, score: sc });
      });
    }
    scores.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      if (a.tonic !== b.tonic) return a.tonic - b.tonic;
      return a.mode === b.mode ? 0 : (a.mode === 'major' ? -1 : 1);
    });
    var best = scores[0];
    var margin = scores.length > 1 ? best.score - scores[1].score : 0;
    var conf = best.score > 0 ? Math.max(0, Math.min(1, 0.5 + margin / 20.0)) : 0.2;
    return { tonic: best.tonic, mode: best.mode, name: best.name, score: best.score,
      confidence: round3(conf), scores: scores, margin: margin, method: 'rule' };
  }

  function detectModulations(chords, opts) {
    opts = opts || {};
    var window_ = opts.window || 8, step = opts.step || 4, minTail = opts.minTail || 4;
    var n = chords.length;
    if (n < window_ + 2) {
      var k0 = estimateKey(chords);
      return [{ tonic: k0.tonic, mode: k0.mode, name: k0.name, start: 0, end: n, confidence: k0.confidence }];
    }
    var labels = [];
    var maxStart = Math.max(1, n - window_ + 1);
    for (var start = 0; start < maxStart; start += step) {
      var win = chords.slice(start, Math.min(n, start + window_));
      var k = estimateKey(win);
      labels.push({ start: start, end: Math.min(n, start + window_), tonic: k.tonic, mode: k.mode, name: k.name, score: k.score });
    }
    if (labels.length && labels[labels.length - 1].end < n) {
      var kt = estimateKey(chords.slice(labels[labels.length - 1].end));
      labels.push({ start: labels[labels.length - 1].end, end: n, tonic: kt.tonic, mode: kt.mode, name: kt.name, score: kt.score });
    }
    var segs = [];
    labels.forEach(function (w) {
      if (segs.length && segs[segs.length - 1].tonic === w.tonic && segs[segs.length - 1].mode === w.mode) {
        segs[segs.length - 1].end = w.end;
      } else {
        segs.push({ tonic: w.tonic, mode: w.mode, name: w.name, start: w.start, end: w.end });
      }
    });
    if (segs.length <= 1) {
      var kw = estimateKey(chords);
      return [{ tonic: kw.tonic, mode: kw.mode, name: kw.name, start: 0, end: n, confidence: kw.confidence }];
    }
    var merged = [segs[0]];
    for (var i = 1; i < segs.length; i++) {
      if ((segs[i].end - segs[i].start) < minTail) merged[merged.length - 1].end = segs[i].end;
      else merged.push(segs[i]);
    }
    for (var mi = 0; mi < merged.length; mi++) {
      var s = merged[mi], b = s.start;
      if (mi > 0) {
        var prevKey = [merged[mi - 1].tonic, merged[mi - 1].mode];
        var curKey = [s.tonic, s.mode];
        var lo = Math.max(merged[mi - 1].start, b - 4);
        var hi = Math.min(s.end, b + 4);
        var bestD = -999, bestB = b;
        for (var cand = lo; cand <= hi; cand++) {
          var left = chords.slice(lo, cand);
          var right = chords.slice(cand, Math.min(s.end, cand + 4));
          if (!left.length || !right.length) continue;
          var d = keyScore(left, prevKey[0], prevKey[1]) + keyScore(right, curKey[0], curKey[1])
            - keyScore(left, curKey[0], curKey[1]) - keyScore(right, prevKey[0], prevKey[1]);
          if (d > bestD) { bestD = d; bestB = cand; }
        }
        if (bestD > 0) {
          b = bestB;
          merged[mi - 1].end = b;
          s.start = b;
        }
      }
      s.confidence = 0.6;
    }
    merged[0].start = 0;
    merged[merged.length - 1].end = n;
    merged[merged.length - 1].confidence = estimateKey(chords.slice(merged[merged.length - 1].start)).confidence;
    return merged;
  }

  /* ------------------------------------------------- roman & function rules */
  var DEGREE_NAMES = ['I', 'bII', 'II', 'bIII', 'III', 'IV', '#IV', 'V', 'bVI', 'VI', 'bVII', 'VII'];
  var MINOR_DEGREE_NAMES = ['I', 'bII', 'II', 'III', '#III', 'IV', '#IV', 'V', 'VI', '#VI', 'VII', '#VII'];
  var ROMAN_SUFFIX = {
    '': '', 'm': 'm', '5': '5', '6': '6', 'm6': 'm6', '7': '7', 'maj7': 'M7', 'm7': 'm7', 'mMaj7': 'mM7',
    'dim': 'dim', 'dim7': 'dim7', 'm7b5': 'm7-5', 'aug': 'aug', 'aug7': '7#5', 'augmaj7': 'M7#5',
    'sus2': 'sus2', 'sus4': 'sus4', '7sus4': '7sus4', '9sus4': '9sus4', '13sus4': '13sus4',
    '9': '9', 'm9': 'm9', 'maj9': 'M9', '11': '11', 'm11': 'm11', '13': '13', 'm13': 'm13',
    '69': '69', 'm69': 'm69', 'add9': 'add9', 'madd9': 'madd9', 'add11': 'add11', 'add13': 'add13',
    '7b9': '7b9', '7#9': '7#9', '7#11': '7#11', '7b13': '7b13', '7b9b13': '7b9b13', '7b9#11': '7b9#11',
    '7b5': '7b5', '7add11': '7(11)', '7add13': '7(13)', '7add9': '7(9)', 'maj7#11': 'M7#11', '7alt': '7alt',
    'maj11': 'M11', 'maj13': 'M13', 'mMaj9': 'mM9'
  };
  function romanFor(c, tonic, mode) {
    if (isNoC(c)) return 'N.C.';
    var deg = ((c.rootPc - tonic) % 12 + 12) % 12;
    var num = (mode === 'minor' ? MINOR_DEGREE_NAMES : DEGREE_NAMES)[deg];
    // Japanese chord-chart convention keeps the roman numeral upper-case and shows
    // minor quality with the suffix letter 'm' (e.g. VIm7, IIm7, IM7) — same as Python roman_for.
    var rsfx = Object.prototype.hasOwnProperty.call(ROMAN_SUFFIX, c.suffix) ? ROMAN_SUFFIX[c.suffix] : c.suffix;
    return num + rsfx;
  }

  function functionFor(c, tonic, mode) {
    if (isNoC(c)) return 'Other';
    var deg = ((c.rootPc - tonic) % 12 + 12) % 12;
    var fam = famOf(c);
    var q = c.quality || {};
    var isDom7 = fam === 'dom7' && q.seventh === 'dom7';
    var isMaj = fam === 'maj' || fam === 'maj7';
    var isMin = fam === 'min' || fam === 'min7' || fam === 'minmaj7';
    var isDim = fam === 'dim' || fam === 'dim7' || fam === 'm7b5';
    if (mode === 'major') {
      if (deg === 0) return isMaj ? 'T' : (isMin ? 'Modal' : 'T');
      if (deg === 2) { if (isMin) return 'SD'; if (isDom7) return 'Sec.Dom'; return isDim ? 'Modal' : 'SD'; }
      if (deg === 4) { if (isMin) return 'T'; if (isDom7) return 'Sec.Dom'; return 'Modal'; }
      if (deg === 5) { if (isMaj) return 'SD'; if (isDom7) return 'Sec.Dom'; return 'Modal'; }
      if (deg === 7) { if (isMin) return 'Modal'; return 'D'; }
      if (deg === 9) { if (isMin) return 'T'; return 'Sec.Dom'; }
      if (deg === 11) { if (isDim) return 'D'; if (isDom7) return 'Sec.Dom'; return 'Modal'; }
      if (deg === 1) { if (isDom7) return 'SubV7'; return 'Modal'; }
      if (deg === 3 || deg === 8 || deg === 10) { if (isDom7) return 'Sec.Dom'; return 'Modal'; }
      if (deg === 6) { if (isDim || isDom7) return 'Sec.Dom'; return 'Modal'; }
      return 'Modal';
    }
    if (deg === 0) { if (isMin || isMaj) return 'T'; return 'Modal'; }
    if (deg === 2) { if (isDim || isMin) return 'SD'; if (isDom7) return 'Sec.Dom'; return 'SD'; }
    if (deg === 3) { if (isMaj) return 'T'; if (isDom7) return 'Sec.Dom'; return 'Modal'; }
    if (deg === 5) { if (isMin) return 'SD'; if (isDom7) return 'Sec.Dom'; return 'Modal'; }
    if (deg === 7) return 'D';
    if (deg === 8) { if (isMaj) return 'T'; if (isDom7) return 'Sec.Dom'; return 'Modal'; }
    if (deg === 10) { if (isDom7) return 'Sec.Dom'; return 'D'; }
    if (deg === 1) { if (isDom7) return 'SubV7'; return 'SD'; }
    if (deg === 4 || deg === 6 || deg === 9) { if (isDim || isDom7) return 'Sec.Dom'; return 'Modal'; }
    return 'Modal';
  }
  function function4(fn) {
    if (fn === 'T') return 'T';
    if (fn === 'SD') return 'SD';
    if (fn === 'D' || fn === 'SubV7') return 'D';
    return 'Other';
  }
  var FUNCTION_JP = { T: 'トニック (T)', SD: 'サブドミナント (SD)', D: 'ドミナント (D)',
    'Sec.Dom': 'セカンダリードミナント (Sec.Dom)', SubV7: '裏コード (SubV7)', Modal: 'モーダル/借用 (Modal)', Other: 'その他' };

  /* -------------------------------------------------------------- patterns */
  function detectPatterns(chords, tonic, mode) {
    var n = chords.length;
    var degs = [], fams = [], sfxs = [];
    for (var i = 0; i < n; i++) {
      if (isNoC(chords[i])) { degs.push(null); fams.push(null); sfxs.push(null); }
      else {
        degs.push(((chords[i].rootPc - tonic) % 12 + 12) % 12);
        fams.push(famOf(chords[i]));
        sfxs.push(chords[i].suffix);
      }
    }
    var out = [];
    function add(name, a, b, conf, desc) { out.push({ name: name, start: a, end: b, confidence: conf, desc: desc }); }
    function isMajish(k) { return fams[k] === 'maj' || fams[k] === 'maj7' || sfxs[k] === '6' || sfxs[k] === '69' || sfxs[k] === 'add9' || sfxs[k] === 'maj9'; }
    function isMin(k) { return fams[k] === 'min' || fams[k] === 'min7' || fams[k] === 'minmaj7' || sfxs[k] === 'm6' || sfxs[k] === 'm69' || sfxs[k] === 'm9' || sfxs[k] === 'm11' || sfxs[k] === 'madd9'; }
    function isDom(k) { return fams[k] === 'dom7'; }
    for (var i2 = 0; i2 < n; i2++) {
      if (i2 + 4 <= n && degs.slice(i2, i2 + 4).every(function (d) { return d !== null; })) {
        var s = degs.slice(i2, i2 + 4);
        if (mode === 'major' && s[0] === 5 && s[1] === 7 && s[2] === 4 && s[3] === 9 && isMajish(i2) && (isMajish(i2 + 1) || isDom(i2 + 1)) && isMin(i2 + 2) && isMin(i2 + 3)) {
          add('王道進行 (IV-V-III-VI)', i2, i2 + 4, 0.95, 'IV-V-iii-vi');
        }
        if (mode === 'major' && s[0] === 9 && s[1] === 5 && s[2] === 7 && s[3] === 0 && isMin(i2) && isMajish(i2 + 1) && (isMajish(i2 + 2) || isDom(i2 + 2)) && isMajish(i2 + 3)) {
          add('小室進行 (VI-IV-V-I)', i2, i2 + 4, 0.95, 'vi-IV-V-I');
        }
        if (mode === 'major' && s[0] === 5 && s[1] === 4 && s[2] === 9 && s[3] === 0 && isMajish(i2) && isDom(i2 + 1) && isMin(i2 + 2) && isMajish(i2 + 3)) {
          var strict = sfxs[i2] === 'maj7' && sfxs[i2 + 2] === 'm7';
          add('丸サ進行 (IVM7-III7-VIm7-I)', i2, i2 + 4, strict ? 0.95 : 0.8, strict ? 'IVM7-III7-VIm7-I' : 'IV-III7-vi-I');
        }
        if (mode === 'major' && s[0] === 0 && s[1] === 7 && s[2] === 9 && s[3] === 5 && isMajish(i2) && (isMajish(i2 + 1) || isDom(i2 + 1)) && isMin(i2 + 2) && isMajish(i2 + 3)) {
          add('pop-punk進行 (I-V-VI-IV)', i2, i2 + 4, 0.9, 'I-V-vi-IV');
        }
        if (mode === 'major' && s[0] === 2 && s[1] === 7 && s[2] === 0 && (fams[i2] === 'min' || fams[i2] === 'min7') && (fams[i2 + 1] === 'maj' || fams[i2 + 1] === 'dom7' || fams[i2 + 1] === 'maj7') && isMajish(i2 + 2)) {
          add('II-V-I', i2, i2 + 3, 0.95, 'ii-V-I');
        }
        if (mode === 'minor' && s[0] === 2 && s[1] === 7 && s[2] === 0 && (fams[i2] === 'm7b5' || fams[i2] === 'dim') && (fams[i2 + 1] === 'dom7' || fams[i2 + 1] === 'maj' || fams[i2 + 1] === 'min') && isMin(i2 + 2)) {
          add('II-V-I (minor)', i2, i2 + 3, 0.9, 'ii°-V-i');
        }
      }
      if (i2 + 8 <= n && mode === 'major' && degs[i2] === 0 && degs[i2 + 1] === 7 && degs[i2 + 2] === 9 && degs[i2 + 3] === 4 && degs[i2 + 4] === 5 && degs[i2 + 5] === 0 && degs[i2 + 6] === 5 && degs[i2 + 7] === 7) {
        if (isMajish(i2) && isMajish(i2 + 1) && isMin(i2 + 2) && isMin(i2 + 3) && isMajish(i2 + 4) && isMajish(i2 + 5) && isMajish(i2 + 6) && (isMajish(i2 + 7) || isDom(i2 + 7))) {
          add('カノン進行 (I-V-VI-III-IV-I-IV-V)', i2, i2 + 8, 0.95, 'I-V-vi-iii-IV-I-IV-V');
        }
      }
    }
    // reverse cycle: root motion +5 semitones chain length >= 4
    var i3 = 0;
    while (i3 + 3 < n) {
      var j = i3;
      while (j + 1 < n && degs[j] !== null && degs[j + 1] !== null) {
        if (((degs[j + 1] - degs[j]) % 12 + 12) % 12 === 5) j++;
        else break;
      }
      if (j - i3 + 1 >= 4) {
        add('逆循環進行 (4度進行)', i3, j + 1, 0.85, 'root motion up a 4th / down a 5th chain length ' + (j - i3 + 1));
        i3 = j;
      }
      i3++;
    }
    // cliché
    var i4 = 0;
    while (i4 + 3 < n) {
      var allBass = true;
      for (var k = i4; k < i4 + 4; k++) if (isNoC(chords[k]) || chords[k].bassPc == null) allBass = false;
      if (allBass) {
        var dirs = [];
        for (var k2 = i4; k2 < i4 + 3; k2++) dirs.push(((chords[k2 + 1].bassPc - chords[k2].bassPc) % 12 + 12) % 12);
        if (dirs[0] === 11 && dirs[1] === 11 && dirs[2] === 11) { add('クリシェ (ベース半音下降)', i4, i4 + 4, 0.85, 'bass descends chromatically by semitone'); i4 += 3; }
        else if (dirs[0] === 1 && dirs[1] === 1 && dirs[2] === 1) { add('クリシェ (ベース半音上昇)', i4, i4 + 4, 0.85, 'bass ascends chromatically by semitone'); i4 += 3; }
        else if (dirs[0] === 10 && dirs[1] === 10 && dirs[2] === 10) { add('クリシェ (ベース全音下降)', i4, i4 + 4, 0.8, 'bass descends by whole tone'); i4 += 3; }
        else if (dirs[0] === 2 && dirs[1] === 2 && dirs[2] === 2) { add('クリシェ (ベース全音上昇)', i4, i4 + 4, 0.8, 'bass ascends by whole tone'); i4 += 3; }
      }
      if (i4 + 3 < n && sfxs[i4] !== null && sfxs[i4 + 1] !== null && sfxs[i4 + 2] !== null && sfxs[i4 + 3] !== null) {
        var sameRoot = degs[i4] === degs[i4 + 1] && degs[i4 + 1] === degs[i4 + 2] && degs[i4 + 2] === degs[i4 + 3];
        if (sfxs[i4] === 'm' && sfxs[i4 + 1] === 'mMaj7' && sfxs[i4 + 2] === 'm7' && ['m6', 'm7b5', 'mM7'].indexOf(sfxs[i4 + 3]) >= 0 && sameRoot) {
          add('クリシェ (ライン・クリシェ)', i4, i4 + 4, 0.9, 'm - mM7 - m7 - m6');
          i4 += 3;
        }
      }
      i4++;
    }
    // 12-bar blues
    if (n >= 12 && mode === 'major') {
      var pat = [0, 0, 0, 0, 5, 5, 0, 0, 7, 5, 0, 7];
      for (var st = 0; st <= n - 12; st++) {
        var ok = true;
        for (var q = 0; q < 12; q++) if (degs[st + q] !== pat[q]) { ok = false; break; }
        if (ok) {
          var allDom = true, allM = true;
          for (var q2 = 0; q2 < 12; q2++) {
            if (!isDom(st + q2)) allDom = false;
            if (!(isMajish(st + q2) || isDom(st + q2))) allM = false;
          }
          if (allDom) { add('ブルース進行 (12-bar I7-IV7-V7)', st, st + 12, 0.95, '12-bar blues, all dominant 7ths'); break; }
          else if (allM) { add('ブルース進行 (12-bar 簡易)', st, st + 12, 0.75, '12-bar blues (triads/7ths)'); break; }
        }
      }
    }
    return out;
  }

  /* -------------------------------------------------------------- difficulty */
  function difficulty(chords, analysis) {
    var real = chords.filter(function (c) { return !isNoC(c); });
    var n = real.length;
    var key = analysis && analysis.key ? analysis.key : estimateKey(chords);
    var tonic = key.tonic, mode = key.mode;
    var scale = mode === 'major' ? [0, 2, 4, 5, 7, 9, 11] : [0, 2, 3, 5, 7, 8, 10];
    var tension = 0, seventh = 0, nonDiat = 0, slash = 0;
    real.forEach(function (c) {
      if (c.quality && c.quality.isTension) tension++;
      if (c.quality && c.quality.isSeventh) seventh++;
      if (scale.indexOf(((c.rootPc - tonic) % 12 + 12) % 12) < 0) nonDiat++;
      if (c.slash) slash++;
    });
    var patterns = analysis && analysis.patterns ? analysis.patterns : detectPatterns(chords, tonic, mode);
    var segs = analysis && analysis.segments ? analysis.segments : detectModulations(chords);
    var modulationCount = Math.max(0, segs.length - 1);
    var sections = analysis && analysis.sectionCount ? analysis.sectionCount : 1;
    // bass motion
    var motionSum = 0, motionCnt = 0;
    for (var i = 1; i < real.length; i++) {
      var d = Math.abs(real[i].bassPc - real[i - 1].bassPc);
      d = Math.min(d, 12 - d);
      motionSum += d; motionCnt++;
    }
    var avgBassMotion = motionCnt ? motionSum / motionCnt : 0;
    var bassSmoothness = Math.max(0, Math.min(1, 1 - avgBassMotion / 7.0));
    var tensionRate = n ? tension / n : 0;
    var nonDiatonicRate = n ? nonDiat / n : 0;
    var seventhRate = n ? seventh / n : 0;
    var slashRate = n ? slash / n : 0;
    var uniqueRatio = n ? (new Set(real.map(function (c) { return c.canonical; }))).size / n : 0;
    var avgPerSection = sections ? n / sections : n;

    var comp = {};
    comp.chordCount = n <= 8 ? 2 : n <= 16 ? 6 : n <= 24 ? 10 : n <= 40 ? 16 : 20;
    comp.tensionRate = Math.round(tensionRate * 20 * 100) / 100;
    comp.nonDiatonicRate = Math.round(nonDiatonicRate * 20 * 100) / 100;
    comp.seventhRate = Math.round(seventhRate * 10 * 100) / 100;
    comp.modulation = Math.min(16, modulationCount * 8);
    comp.bassLeaps = Math.round((1 - bassSmoothness) * 15 * 100) / 100;
    comp.slashRate = Math.round(slashRate * 10 * 100) / 100;
    comp.sectionDensity = avgPerSection > 16 ? 4 : avgPerSection > 10 ? 2 : 0;
    var score = 0;
    Object.keys(comp).forEach(function (k) { score += comp[k]; });
    score = Math.max(0, Math.min(100, Math.round(score * 10) / 10));
    var level = score < 30 ? '初級' : score < 60 ? '中級' : '上級';
    var reasons = [];
    reasons.push('コード数 ' + n + '（' + n + '個）');
    reasons.push('転調 ' + modulationCount + '回');
    reasons.push('テンション率 ' + Math.round(tensionRate * 100) + '% / 非ダイアトニック率 ' + Math.round(nonDiatonicRate * 100) + '% / 7th率 ' + Math.round(seventhRate * 100) + '%');
    reasons.push('ベース平均移動 ' + (Math.round(avgBassMotion * 100) / 100) + '半音（滑らかさ ' + (Math.round(bassSmoothness * 100) / 100) + '）');
    reasons.push('オンコード率 ' + Math.round(slashRate * 100) + '% / セクションあたり平均コード数 ' + (Math.round(avgPerSection * 10) / 10));
    return { level: level, score: score, components: comp,
      features: { chordCount: n, modulationCount: modulationCount, tensionRate: round3(tensionRate),
        nonDiatonicRate: round3(nonDiatonicRate), seventhRate: round3(seventhRate), slashRate: round3(slashRate),
        avgBassMotion: Math.round(avgBassMotion * 1000) / 1000, bassSmoothness: round3(bassSmoothness),
        uniqueChordRatio: round3(uniqueRatio), avgChordsPerSection: Math.round(avgPerSection * 100) / 100,
        sections: sections }, reasons: reasons, patternsDetected: patterns.length };
  }

  /* ----------------------------------------------------------- main analyze */
  function analyzeProgression(input, opts) {
    opts = opts || {};
    var chords = toChords(input, opts);
    var keyInfo = (opts.tonic != null && opts.mode) ? estimateKey(chords, opts) : estimateKey(chords);
    var segs = detectModulations(chords);
    // apply explicit key hint or detected segments
    var per = [];
    for (var i = 0; i < chords.length; i++) {
      var c = chords[i];
      var seg = segs[segs.length - 1];
      for (var si = 0; si < segs.length; si++) { if (i >= segs[si].start && i < segs[si].end) { seg = segs[si]; break; } }
      var tonic = (opts.tonic != null) ? opts.tonic : seg.tonic;
      var mode = (opts.mode != null) ? opts.mode : seg.mode;
      var fn = functionFor(c, tonic, mode);
      per.push({ index: i, raw: c.raw, chord: c.canonical, isNoChord: !!c.isNoChord,
        root: c.root, rootPc: c.rootPc, suffix: c.suffix, bass: c.bass, bassPc: c.bassPc,
        roman: romanFor(c, tonic, mode), degree: isNoC(c) ? null : ((c.rootPc - tonic) % 12 + 12) % 12,
        keyName: pcName(tonic, false) + ' ' + mode,
        functionRule: fn, functionLabel: FUNCTION_JP[fn] || fn, function4: function4(fn) });
    }
    var finalKey = { name: (opts.tonic != null) ? keyInfo.name : keyInfo.name, tonic: keyInfo.tonic, mode: keyInfo.mode,
      confidence: keyInfo.confidence, score: keyInfo.score, method: keyInfo.method };
    var pats = detectPatterns(chords, keyInfo.tonic, keyInfo.mode);
    var chartSections = (typeof input === 'string' && opts.parser !== null) ? null : null;
    var result = {
      version: VERSION,
      key: finalKey,
      keyScores: keyInfo.scores || [],
      segments: segs,
      modulationCount: Math.max(0, segs.length - 1),
      modulations: segs.length > 1 ? segs.slice(1).map(function (s) { return { atChordIndex: s.start, name: s.name, tonic: s.tonic, mode: s.mode }; }) : [],
      chords: per,
      patterns: pats,
      sectionCount: 1
    };
    return result;
  }

  /**
   * Full analysis: accepts chart text (with sections/modulations/bar numbers) or chord list.
   * Combines deterministic theory analysis with the neural HarmonyModel when available.
   */
  function analyze(input, opts) {
    opts = opts || {};
    var pp = parserOf(opts);
    var chart = (typeof input === 'string') ? pp.parseChart(input, opts)
      : (Array.isArray(input) ? (input.length && typeof input[0] === 'string' ? pp.parseChordList(input) : { chords: input, sections: [], stats: {} }) : input);
    var chords = chart.chords || [];
    // If the chart declares explicit modulations, apply them to the segment list
    var prog = analyzeProgression(chords, opts);
    if (chart.modulations && chart.modulations.length) {
      var tonic0 = chart.modulations[0].from.tonic;
      var mode0 = chart.modulations[0].from.mode;
      var name0 = (chart.modulations[0].from.root || pcName(tonic0)) + ' ' + mode0;
      var mods = chart.modulations;
      // build segments from explicit modulation markers
      var segs = [];
      var curT = tonic0, curM = mode0, curName = name0, curStart = 0;
      mods.forEach(function (m, mi) {
        if (m.atChordIndex > curStart) segs.push({ tonic: curT, mode: curM, name: curName, start: curStart, end: m.atChordIndex, confidence: 1.0 });
        curT = m.to.tonic; curM = m.to.mode; curName = (m.to.root || pcName(curT)) + ' ' + curM; curStart = m.atChordIndex;
      });
      if (curStart < chords.length) segs.push({ tonic: curT, mode: curM, name: curName, start: curStart, end: chords.length, confidence: 1.0 });
      if (segs.length) {
        prog.segments = segs;
        prog.modulationCount = segs.length - 1;
        prog.modulations = segs.slice(1).map(function (s) { return { atChordIndex: s.start, name: s.name, tonic: s.tonic, mode: s.mode }; });
        prog.key = { name: segs[0].name, tonic: segs[0].tonic, mode: segs[0].mode, confidence: 1.0, score: keyScore(chords, segs[0].tonic, segs[0].mode), method: 'explicit-modulation' };
        prog.chords.forEach(function (row, i) {
          var seg = segs[segs.length - 1];
          for (var k = 0; k < segs.length; k++) if (i >= segs[k].start && i < segs[k].end) { seg = segs[k]; break; }
          var c = chords[i];
          row.roman = romanFor(c, seg.tonic, seg.mode);
          row.degree = isNoC(c) ? null : ((c.rootPc - seg.tonic) % 12 + 12) % 12;
          row.keyName = seg.name;
          row.functionRule = functionFor(c, seg.tonic, seg.mode);
          row.functionLabel = FUNCTION_JP[row.functionRule] || row.functionRule;
          row.function4 = function4(row.functionRule);
        });
        prog.patterns = [];
        segs.forEach(function (s) {
          var sub = chords.slice(s.start, s.end);
          detectPatterns(sub, s.tonic, s.mode).forEach(function (p) {
            p.start += s.start; p.end += s.start; prog.patterns.push(p);
          });
        });
      }
    }
    prog.sectionCount = Math.max(1, (chart.sections || []).length);
    prog.sections = chart.sections || [];
    prog.chartStats = chart.stats || null;
    prog.beats = chart.beats || [];
    prog.chartModulations = chart.modulations || [];
    prog.difficulty = difficulty(chords, prog);

    // ---- optional neural enhancement (never overwrites rule evidence; added alongside)
    var HM = opts.harmonyModel || (root && root.HarmonyModel) || null;
    if (HM && HM.isLoaded && HM.isLoaded()) {
      try {
        var keyPred = HM.predictKey(chords);
        prog.neural = {
          key: keyPred,
          functions: HM.predictFunction(chords, prog.key),
          next: HM.predictNext(chords, prog.key)
        };
      } catch (e) {
        prog.neuralError = String(e && e.message || e);
      }
    }
    return prog;
  }

  return {
    VERSION: VERSION,
    keyScore: keyScore, estimateKey: estimateKey, detectModulations: detectModulations,
    romanFor: romanFor, functionFor: functionFor, function4: function4, FUNCTION_JP: FUNCTION_JP,
    detectPatterns: detectPatterns, difficulty: difficulty,
    analyzeProgression: analyzeProgression, analyze: analyze,
    pcName: pcName, toChords: toChords
  };
});


/* -----------------------------------------------------------------------
   >>> work/chord-models/harmony_model_weights.js
   ----------------------------------------------------------------------- */
/* Auto-generated by train_harmony_model.py — do not edit */
(function (root) { root.HARMONY_MODEL_WEIGHTS = {"model_version": "harmony-1.0.0", "created": "2026-12-20", "description": "Scratch-trained NumPy neural harmony models (key / next-chord / function) — pure JS inference in harmony_model.js", "weights_format": "float64 weights rounded to 6 decimals; Python and JS read the same rounded JSON (parity < 1e-6)", "key_model": {"classes": [{"tonic": 0, "mode": "major", "name": "C major"}, {"tonic": 0, "mode": "minor", "name": "C minor"}, {"tonic": 1, "mode": "major", "name": "C# major"}, {"tonic": 1, "mode": "minor", "name": "C# minor"}, {"tonic": 2, "mode": "major", "name": "D major"}, {"tonic": 2, "mode": "minor", "name": "D minor"}, {"tonic": 3, "mode": "major", "name": "D# major"}, {"tonic": 3, "mode": "minor", "name": "D# minor"}, {"tonic": 4, "mode": "major", "name": "E major"}, {"tonic": 4, "mode": "minor", "name": "E minor"}, {"tonic": 5, "mode": "major", "name": "F major"}, {"tonic": 5, "mode": "minor", "name": "F minor"}, {"tonic": 6, "mode": "major", "name": "F# major"}, {"tonic": 6, "mode": "minor", "name": "F# minor"}, {"tonic": 7, "mode": "major", "name": "G major"}, {"tonic": 7, "mode": "minor", "name": "G minor"}, {"tonic": 8, "mode": "major", "name": "G# major"}, {"tonic": 8, "mode": "minor", "name": "G# minor"}, {"tonic": 9, "mode": "major", "name": "A major"}, {"tonic": 9, "mode": "minor", "name": "A minor"}, {"tonic": 10, "mode": "major", "name": "A# major"}, {"tonic": 10, "mode": "minor", "name": "A# minor"}, {"tonic": 11, "mode": "major", "name": "B major"}, {"tonic": 11, "mode": "minor", "name": "B minor"}], "feature_spec": "pc_hist12 + root_hist12 + bass_hist12 + first_root12 + last_root12 (uniform weights)", "mlp": {"mean": [0.09801, 0.057566, 0.1228, 0.053652, 0.09957, 0.071631, 0.069395, 0.121463, 0.048858, 0.114823, 0.058629, 0.083603, 0.121478, 0.031492, 0.157422, 0.05449, 0.086069, 0.086401, 0.031657, 0.152171, 0.044487, 0.124615, 0.066795, 0.042924, 0.120664, 0.031339, 0.154436, 0.054591, 0.08613, 0.084502, 0.034096, 0.151097, 0.046515, 0.1256, 0.065882, 0.045148, 0.134615, 0.028846, 0.17735, 0.056624, 0.074786, 0.089744, 0.017094, 0.192308, 0.047009, 0.088675, 0.070513, 0.022436, 0.141026, 0.037393, 0.179487, 0.060897, 0.068376, 0.07906, 0.013889, 0.165598, 0.036325, 0.107906, 0.067308, 0.042735], "std": [0.072457, 0.059897, 0.068952, 0.06535, 0.06879, 0.072045, 0.057658, 0.071208, 0.059426, 0.070649, 0.069024, 0.061644, 0.129596, 0.077418, 0.149739, 0.108091, 0.122012, 0.118341, 0.075394, 0.144415, 0.097427, 0.143893, 0.110043, 0.085684, 0.131805, 0.073655, 0.148617, 0.109159, 0.121897, 0.119411, 0.077847, 0.145069, 0.102137, 0.143669, 0.108579, 0.088274, 0.341312, 0.167374, 0.381965, 0.231123, 0.263046, 0.285814, 0.129622, 0.394113, 0.211657, 0.284274, 0.256009, 0.148096, 0.348048, 0.189723, 0.38376, 0.239142, 0.25239, 0.269832, 0.11703, 0.37172, 0.187097, 0.310262, 0.250554, 0.202259], "activation": "relu", "layers": [{"W": [[-0.063441, -0.0042, 0.140731, -0.294441, 0.321804, 0.018258, 0.158437, 0.257148, -0.429064, -0.131028, 0.030878, -0.085878, 0.214444, -0.172237, 0.210697, 0.200497, 0.276766, 0.328336, 0.014102, -0.164281, 0.08544, -0.127705, -0.456399, -0.267035, -0.086054, 0.593351, -0.093634, 0.353907, -0.034144, 0.177064, 0.145594, 0.109053, -0.095846, 0.07964, -0.040286, -0.325125, -0.090033, 0.069546, 0.305424, 0.091731, 0.241734, 0.134457, 0.160215, 0.001897, -0.459173, -0.198153, -0.03175, 0.379931, -0.063226, -0.335931, -0.289692, -0.298843, 0.106151, 0.065578, -0.311692, 0.237339, -0.167127, -0.153543, 0.182512, 0.014299, 0.058373, 0.119355, 0.10736, -0.155427], [0.162397, -0.147663, 0.205244, 0.228537, -0.124031, 0.099943, -0.229905, 0.148852, 0.073704, -0.14599, 0.073958, -0.23457, -0.331045, -0.033219, 0.05554, 0.184393, 0.098306, 0.194623, -0.138711, -0.220898, -0.05489, 0.157546, 0.121467, 0.0049, -0.44693, -0.211503, 0.082276, 0.228061, 0.393204, -0.08087, -0.219167, -0.044501, 0.061548, 0.077911, 0.272477, -0.105707, -0.250981, 0.052635, -0.091462, -0.180632, -0.214094, -0.125215, 0.0506, -0.247221, 0.221377, 0.347736, -0.264526, 0.046795, -0.183442, -0.057557, 0.11557, 0.00236, -0.081669, 0.185882, -0.140917, 0.032972, 0.044338, -0.206759, 0.237522, 0.191848, -0.01763, -0.25038, 0.098663, -0.192007], [-0.089857, -0.168495, -0.035876, 0.5411, 0.085833, -0.083294, -0.293105, 0.068411, -0.114326, 0.133763, 0.209049, -0.101681, 0.280763, 0.041934, -0.323995, -0.147154, -0.344883, -0.076659, 0.069985, 0.080528, -0.050354, -0.105909, 0.133726, 0.364275, -0.406198, 0.234129, 0.062829, -0.244647, 0.092871, 0.005781, -0.310965, -0.050368, -0.003465, -0.032849, 0.099701, 0.18415, -0.087458, -0.283518, -0.243085, -0.207119, -0.402956, 0.122791, -0.298121, 0.256101, 0.024262, -0.150638, -0.156206, -0.060668, -0.122007, -0.33476, -0.042271, -0.492669, 0.162131, 0.34082, 0.367014, 0.198468, 0.088795, -0.066612, 0.160763, 0.135759, -0.01216, 0.016989, 0.065228, 0.002131], [-0.008387, 0.108612, -0.103401, -0.055633, 0.315631, -0.137423, 0.187637, -0.085817, -0.261885, 0.125212, -0.286788, -0.331827, 0.133817, 0.316102, 0.193322, -0.323852, -0.277264, 0.656983, -0.241495, -0.202344, 0.056708, -0.058724, -0.232863, 0.05944, 0.234936, -0.564017, 0.060729, -0.006552, 0.060971, 0.242624, 0.071721, -0.22232, -0.301786, -0.044008, -0.030432, 0.264913, -0.124061, -0.38816, -0.405727, 0.381685, -0.010747, -0.03998, 0.048408, -0.323184, 0.101536, -0.110766, 0.190105, -0.245602, 0.005887, 0.169817, -0.375443, 0.15461, -0.082667, -0.267407, -0.081525, -0.327372, -0.043154, 0.045942, -0.151032, -0.269271, -0.191088, -0.088142, 0.088874, 0.055911], [-0.032216, 0.174686, 0.213038, 0.217516, -0.283195, 0.077736, -0.040668, 0.324373, 0.026297, -0.227557, 0.021816, 0.143447, -0.016341, -0.490455, 0.068384, -0.15254, -0.231572, 0.069917, -0.183781, -0.004651, -0.101945, 0.257107, 0.132607, -0.083708, -0.00277, 0.155707, 0.21971, -0.442182, 0.042919, 0.648985, 0.000106, -0.146253, 0.273991, 0.2676, 0.10309, -0.29878, -0.088605, -0.124773, 0.12424, 0.18954, 0.031026, 0.148824, -0.066169, 0.129523, -0.332513, -0.035427, -0.102501, 0.305097, -0.103876, 0.442319, 0.319414, -0.182059, -0.03082, 0.078555, 0.09764, 0.091153, 0.262169, 0.018434, 0.103459, -0.136951, -0.122428, 0.251369, -0.156338, 0.098385], [-0.036539, 0.17583, -0.302201, 0.012816, -0.171406, 0.104915, -0.07411, -0.334178, -0.31083, -0.186419, 0.269106, -0.476937, 0.212634, 0.091465, 0.160215, -0.024206, 0.123489, 0.532106, 0.184446, -0.156355, -0.07741, -0.172965, -0.049209, -0.130537, 0.03208, 0.11229, -0.233823, -0.197744, -0.118484, -0.028589, 0.238328, 0.09258, -0.02505, -0.162487, 0.183941, -0.137722, -0.155481, 0.201212, 0.02666, -0.269909, 0.556412, -0.016121, -0.101303, 0.166134, 0.342823, 0.074876, 0.03947, 0.014957, 0.326674, -0.108993, -0.048307, -0.103071, 0.001184, -0.1424, 0.368167, 0.093848, -0.276082, -0.088273, -0.156965, -0.151263, -0.174485, -0.089066, 0.235433, 0.079268], [0.187255, 0.04554, 0.280378, 0.273116, 0.300618, -0.265088, 0.103477, 0.206357, 0.134901, 0.216569, 0.035571, -0.280045, -0.297572, -0.405851, 0.156107, 0.272998, 0.108302, -0.265342, 0.053087, 0.058119, 0.273989, 0.048144, -0.228034, 0.028804, 0.226258, -0.058641, 0.108756, 0.167676, 0.227712, 0.109162, -0.130126, 0.141127, -0.058847, -0.09567, -0.013831, -0.125788, -0.435323, -0.134168, -0.311969, -0.253042, -0.172551, 0.273051, -0.12875, -0.191712, -0.353705, -0.054975, -0.300228, -0.098087, 0.396713, 0.132471, -0.125156, 0.148997, 0.021059, 0.203503, -0.249711, -0.35947, -0.070596, -0.078855, 0.304159, 0.338734, -0.236827, 0.127602, 0.133018, -0.270595], [0.171828, -0.153497, -0.103355, -0.096843, 0.220631, 0.076719, 0.06099, 0.089121, 0.055517, 0.468926, -0.172641, 0.010555, -0.014711, -0.018494, -0.109795, 0.414481, -0.024142, 0.202233, 0.015338, 0.307272, 0.27116, -0.533228, 0.031036, 0.073848, -0.003078, 0.010612, -0.044408, 0.217395, 0.086024, 0.019438, -0.092388, -0.144904, -0.113726, 0.166823, -0.255297, -0.185745, 0.344679, -0.260203, -0.142157, 0.215858, 0.156384, 0.109108, 0.056172, -0.016696, -0.03923, 0.22573, 0.121759, 0.012053, -0.174421, -0.209577, 0.425536, -0.06536, 0.245247, 0.22206, 0.179181, 0.100507, -0.433529, -0.08979, 0.058906, -0.254001, 0.373096, -0.012794, -0.022733, 0.046848], [-0.029803, 0.059293, 0.256162, -0.157887, -0.359357, 0.199154, 0.047772, -0.369568, 0.150688, 0.076465, -0.042772, 0.025012, -0.078101, -0.019972, 0.475049, 0.168756, 0.073591, -0.083362, -0.337332, 0.458839, -0.029147, 0.097527, 0.200225, -0.287795, -0.273012, -0.154697, -0.286567, 0.029526, -0.286469, -0.212452, 0.067824, -0.095078, -0.008274, -0.04889, 0.072655, -0.186612, -0.3342, 0.220756, 0.072427, 0.19132, 0.555442, 0.369729, 0.057918, 0.040281, 0.380043, 0.16241, -0.040821, 0.192495, 0.113667, -0.233681, 0.297642, 0.186234, 0.500631, 0.111177, 0.165294, -0.09857, -0.022602, -0.138054, 0.070686, 0.223748, -0.037707, -0.031426, -0.072549, 0.211943], [-0.005732, -0.161262, -0.105512, -0.112367, -0.195892, 0.300486, 0.25692, 0.014477, 0.021952, -0.185314, -0.537451, 0.298815, -0.032387, -0.00668, -0.185101, 0.078923, -0.489033, -0.15045, -0.034486, 0.124772, -0.12908, -0.215, 0.079407, 0.290506, -0.006446, 0.324892, -0.019542, 0.467692, 0.235426, -0.410559, 0.341851, 0.017403, 0.276974, 0.162089, -0.206572, -0.019098, 0.028328, 0.161411, -0.075108, -0.139834, 0.19396, 0.300587, -0.284865, -0.119535, 0.260851, 0.138186, 0.201476, 0.247482, -0.306587, 0.223578, 0.135654, -0.140617, 0.078688, -0.209602, 0.302082, -0.227556, 0.177333, -0.006148, 0.078741, 0.031037, 0.11156, -0.310907, 0.123086, 0.152568], [-0.442504, -0.241306, -0.434883, 0.139115, -0.174324, -0.240436, -0.483034, -0.101781, -0.065569, 0.151086, 0.329746, 0.16392, 0.152368, 0.121643, 0.272643, -0.147959, -0.234478, -0.067941, 0.262799, 0.292422, 0.094541, -0.199697, 0.002319, 0.338681, -0.381304, -0.061788, -0.046876, -0.183236, 0.11188, 0.147277, 0.036578, 0.092194, -0.143458, -0.270653, -0.170845, 0.001192, 0.311389, -0.285352, 0.196955, 0.22354, -0.037794, 0.092753, -0.024683, -0.001942, 0.251718, -0.232299, 0.132271, 0.069221, 0.245794, 0.064217, 0.016437, 0.109535, 0.042669, -0.139899, -0.246689, -0.265207, 0.070234, -0.084716, 0.064475, -0.153429, 0.190161, -0.037604, -0.145754, -0.550637], [-0.161044, 0.114341, 0.261494, 0.092446, -0.021417, 0.016678, 0.00271, 0.474962, 0.575327, 0.124195, 0.110077, 0.338398, 0.133151, -0.105925, -0.207304, 0.360971, 0.053411, 0.115546, -0.056379, -0.082458, 0.191846, -0.294494, 0.004443, -0.347737, -0.355557, 0.074593, -0.061577, -0.234499, -0.022004, -0.238513, 0.118678, -0.227101, 0.205579, 0.053761, 0.098522, 0.155347, -0.03397, -0.093517, 0.183252, -0.014022, 0.015581, 0.18658, -0.211262, -0.096832, -0.069847, -0.225822, -0.02519, 0.071311, -0.108555, 0.331099, 0.134659, 0.169893, 0.13493, -0.272125, -0.194444, 0.326468, -0.172084, 0.222732, 0.282834, 0.126679, 0.084561, -0.177452, 0.118222, -0.351929], [-0.346314, -0.007661, 0.15639, -0.333108, -0.145846, -0.119027, 0.083545, 0.023753, -0.067501, -0.16807, 0.195727, 0.38804, 0.042339, -0.110992, 0.029678, -0.003005, 0.063992, 0.25671, -0.400474, 0.143638, -0.255251, -0.026637, 0.176833, 0.270647, 0.144346, -0.012765, 0.028336, -0.054556, 0.462247, 0.020042, 0.135932, 0.204655, 0.143424, -0.122627, -0.295188, -0.483303, 0.13167, 0.282574, 0.0288, 0.003551, 0.114235, 0.13241, -0.086546, -0.073152, -0.436464, -0.001683, -0.350637, 0.17254, -0.312057, -0.154419, -0.041363, -0.258794, 0.296402, 0.150635, -0.03457, -0.117887, -0.236052, 0.275619, 0.208836, -0.102789, 0.051312, 0.04404, -0.232067, -0.187727], [0.202945, -0.428277, 0.030118, 0.031632, -0.122222, -0.23192, 0.050466, -0.268055, -0.168641, -0.226503, -0.08357, 0.016826, -0.010383, -0.022593, 0.09698, 0.194736, 0.356004, -0.252472, 0.164224, -0.069151, 0.339415, -0.220844, 0.036256, -0.136455, -0.156361, -0.139212, -0.142859, -0.16243, 0.025747, -0.148445, 0.349171, 0.044174, 0.303216, 0.018061, 0.134547, 0.147891, -0.168889, 0.151741, 0.270784, -0.224297, 0.038846, -0.100121, -0.102898, 0.02722, 0.051133, 0.026875, 0.022304, 0.113886, 0.082885, -0.075395, 0.036478, 0.004652, -0.041626, 0.091997, 0.127026, -0.247969, -0.020559, -0.350413, 0.068121, 0.127635, 0.044847, -0.151929, -0.020946, 0.147561], [0.018409, 0.002446, 0.328772, 0.083303, -0.377794, 0.194475, -0.226369, 0.091165, 0.255732, 0.079074, -0.228452, -0.053867, 0.067779, 0.124113, 0.061677, 0.080232, 0.170018, 0.013343, 0.311514, -0.063911, -0.310902, -0.356091, -0.156783, 0.047496, 0.157348, 0.453656, -0.195453, 0.121338, -0.113393, 0.219775, 0.143945, -0.177325, 0.326921, 0.185909, 0.014363, 0.061389, -0.062556, 0.118253, -0.030714, -0.256618, -0.026842, 0.188928, -0.260388, 0.008981, 0.136739, 0.324317, -0.119441, 0.177461, -0.160109, 0.007445, 0.281237, 0.070483, -0.437003, -0.161053, -0.233274, 0.145067, 0.143469, -0.402253, -0.180578, -0.187683, 0.180403, 0.144011, 0.267479, -0.017148], [-0.317467, 0.174432, 0.073824, -0.065364, -0.123827, -0.063911, -0.247784, -0.059278, 0.13924, -0.098616, -0.02468, -0.374176, 0.426554, -0.184716, -0.182347, -0.088899, 0.005757, 0.009966, -0.343854, 0.198064, 0.331172, -0.246037, -0.322802, 0.020525, 0.120533, 0.115777, 0.062903, 0.073699, -0.109888, 0.083359, 0.196748, -0.081377, -0.625786, 0.110364, -0.015162, -0.059176, 0.202401, 0.174312, -0.259797, 0.244933, 0.147669, 0.257961, -0.00047, -0.342369, -0.480912, -0.240377, 0.294643, -0.271695, 0.011102, -0.204685, -0.02992, -0.160054, 0.15819, 0.324491, -0.175063, -0.237919, 0.33062, 0.247614, 0.282249, 0.018001, -0.543358, 0.04966, -0.465126, 0.287768], [0.433949, -0.015507, 0.262668, 0.058375, -0.11276, 0.016538, -0.098785, 0.095619, -0.137237, -0.149261, -0.123906, 0.099878, 0.110187, -0.013746, -0.276061, -0.192334, -0.117572, 0.066124, -0.128666, 0.224769, -0.254238, 0.122474, 0.074602, -0.130228, 0.08776, 0.225187, -0.08522, -0.118793, 0.395429, 0.252072, -0.022222, -0.00311, 0.046285, -0.058284, 0.029508, -0.404086, -0.284537, -0.071205, -0.239216, 0.143045, 0.105375, -0.007137, -0.211165, -0.086029, -0.161766, 0.102296, 0.253724, 0.164495, 0.34224, 0.091634, -0.140598, 0.094396, -0.226684, -0.137828, -0.205896, -0.234105, 0.059071, -0.223702, -0.007374, 0.27259, -0.258981, 0.040684, 0.189398, -0.106148], [-0.028199, 0.473978, -0.291163, 0.039756, -0.259781, 0.043631, 0.164199, -0.106699, 0.049596, -0.161866, 0.315821, -0.434827, 0.154139, -0.363194, -0.077546, -0.047472, 0.212455, 0.065626, -0.134726, 0.086774, 0.151916, 0.249424, 0.220279, 0.093999, 0.177378, 0.058045, 0.159557, 0.016014, 0.00918, 0.012844, 0.137909, 0.224804, 0.129945, 0.096277, 0.062869, -0.237307, 0.237588, 0.118796, -0.215153, 0.313639, 0.275834, 0.050673, 0.202461, -0.201543, -0.188022, -0.15824, 0.201287, 0.437175, 0.28592, -0.2132, -0.032674, -0.109107, 0.209984, 0.133128, -0.370156, 0.09945, -0.058536, 0.34735, 0.233428, 0.089103, 0.21985, 0.179487, -0.017948, -0.145883], [-0.035893, 0.023322, 0.205204, 0.241002, -0.239919, -0.032857, -0.089182, -0.147346, -0.215516, 0.282464, 0.06075, -0.271683, -0.064897, 0.226243, 0.462651, 0.248011, 0.116264, -0.041692, 0.293639, 0.294305, 0.175342, 0.005502, 0.332027, 0.03165, 0.081954, -0.129627, 0.264167, -0.462968, -0.175091, -0.060293, -0.218569, -0.163415, -0.228705, -0.421801, 0.312768, 0.22824, 0.142816, 0.083348, 0.187247, -0.148566, 0.094161, 0.170394, -0.006468, 0.01948, 0.033268, 0.006238, -0.156501, -0.072009, -0.226229, 0.069376, 0.033016, 0.21926, -0.065929, 0.26321, 0.064179, 0.171984, 0.015664, 0.026812, 0.058089, 0.07116, 0.068681, -0.186166, -0.066947, -0.319977], [0.083307, 0.013411, -0.219252, -0.193135, 0.373572, -0.419678, -0.022384, 0.230887, -0.044332, -0.151239, 0.059691, 0.051603, 0.234981, -0.190995, 0.241246, 0.367111, 0.105532, -0.03197, 0.039602, 0.021643, 0.196375, -0.117401, 0.017307, 0.091138, -0.099941, -0.195469, 0.006709, 0.028955, -0.218756, -0.115344, 0.388245, 0.251222, 0.040417, -0.025817, -0.074038, -0.017575, 0.011206, -0.046509, -0.2134, 0.007891, 0.334666, 0.154438, -0.025748, -0.389403, -0.159947, -0.067938, -0.190553, 0.160107, -0.086958, -0.24146, -0.160468, 0.107305, -0.116672, 0.109718, -0.133958, -0.302768, -0.046655, -0.010177, -0.192038, -0.154693, 0.277252, 0.092744, 0.36565, 0.114641], [0.016587, -0.251097, 0.050789, -0.226597, -0.344061, 0.130998, -0.01506, 0.095515, -0.351661, -0.184172, -0.039003, -0.055832, 0.390882, -0.13889, 0.267743, -0.118444, 0.059772, 0.246542, -0.145232, -0.143915, -0.042066, -0.220359, 0.238533, 0.325143, 0.358892, -0.215243, -0.414789, 0.111607, -0.528687, 0.131846, 0.363372, -0.113907, 0.203538, -0.265152, -0.227116, -0.165328, 0.210768, 0.12456, 0.135512, 0.118248, -0.223305, 0.362957, -0.053616, 0.035386, 0.296479, 0.387548, 0.033986, 0.004962, 0.201122, 0.136513, 0.054442, -0.196529, -0.252254, 0.118588, 0.266308, -0.349572, -0.343212, -0.209323, 0.047893, -0.000677, -0.099185, 0.295466, 0.251812, 0.009213], [-0.215242, 0.31843, 0.054239, -0.043831, -0.163401, 0.302772, 0.127637, 0.005341, -0.013434, -0.088487, 0.043127, 0.101377, 0.076017, -0.066834, 0.207934, 0.078287, 0.085642, 0.012552, 0.432832, -0.480352, 0.261139, 0.10359, -0.088894, 0.518827, 0.266875, -0.349946, -0.112736, 0.204575, 0.018198, 0.117311, -0.231947, -0.072896, -0.091477, -0.07962, 0.048291, -0.236579, -0.062891, 0.099629, -0.211443, 0.159315, 0.049721, 0.212474, -0.012107, 0.013957, -0.109355, -0.155456, 0.080841, -0.26086, -0.074718, -0.277715, -0.114477, -0.144385, 0.106469, -0.236735, -0.368402, 0.050867, -0.080716, 0.186083, 0.17476, -0.048442, -0.055528, -0.066354, -0.213694, -0.136315], [-0.20758, 0.33753, 0.013081, 0.042119, -0.276756, 0.063481, -0.013867, 0.124868, -0.368351, 0.210031, 0.071916, 0.207731, -0.007694, 0.290308, 0.179086, -0.417892, -0.191414, 0.113236, 0.183633, -0.024141, 0.133204, -0.005757, -0.013382, -0.170135, -0.389169, -0.107137, -0.029261, -0.221117, 0.078155, 0.2611, -0.332887, 0.400482, 0.007391, -0.268753, -0.284307, -0.007851, 0.252665, 0.057354, -0.309896, -0.059326, -0.018448, 0.120225, -0.240242, -0.075616, -0.090682, 0.126445, 0.060753, 0.163562, 0.072198, 0.180199, 0.210729, 0.212073, -0.046818, 0.204676, -0.039605, -0.082261, -0.422137, -0.069825, 0.110637, 0.100391, -0.200974, 0.280981, -0.008844, -0.191506], [0.061072, -0.004656, -0.17837, 0.134218, 0.061806, 0.335276, -0.113535, -0.163993, -0.141101, 0.295927, -0.366626, 0.109693, -0.122795, 0.234562, -0.096444, -0.264465, -0.433978, 0.214916, 0.097218, -0.100227, 0.083944, 0.176002, 0.164671, -0.249975, -0.028559, -0.144656, -0.401535, -0.032042, 0.206532, -0.180838, -0.148681, -0.08643, 0.001895, 0.260937, 0.259503, 0.185471, 0.087285, -0.036037, -0.11686, -0.017849, 0.132721, -0.282089, 0.00341, -0.241199, 0.169792, -0.089147, -0.039623, 0.216422, -0.081455, 0.246866, 0.095037, -0.130315, 0.012844, -0.056493, 0.093101, 0.38887, -0.092475, 0.045191, 0.209145, -0.106103, -0.06679, 0.256474, -0.371395, -0.148266], [0.01379, -0.012209, -0.114976, -0.068353, 0.275832, -0.077721, 0.302832, -0.13538, -0.121586, -0.22321, 0.120608, 0.089122, -0.076998, 0.230802, 0.068911, 0.12392, 0.157106, -0.086966, -0.244704, 0.06798, -0.059186, 0.001168, -0.076165, -0.0176, 0.170185, -0.259405, -0.271277, -0.103026, 0.31332, -0.02591, 0.085783, 0.048082, 0.280485, 0.343932, 0.156856, -0.412613, -0.194119, 0.099486, 0.12369, -0.293365, 0.043529, 0.024669, -0.198633, 0.128535, 0.050543, -0.221411, -0.250075, 0.193953, -0.111012, -0.14407, 0.120959, -0.031854, -0.083593, 0.178223, 0.17685, -0.072583, 0.010857, 0.059914, 0.037219, 0.10991, 0.008926, -0.130876, 0.02262, 0.222094], [-0.134614, -0.005084, 0.060984, 0.135588, -0.289697, -0.026925, -0.096681, -0.024042, 0.147123, -0.218123, -0.049722, 0.194644, 0.030177, -0.008296, -0.275595, 0.0412, -0.071211, 0.108917, 0.091334, 0.20163, 0.065802, 0.216186, -0.019365, -0.201373, -0.152161, -0.104201, -0.074272, -0.176247, -0.357752, 0.350639, 0.002313, -0.103957, -0.168577, -0.228736, 0.336738, 0.027698, 0.652168, 0.023604, 0.02412, 0.00289, -0.534393, -0.341017, -0.000966, 0.139893, 0.189804, -0.374304, -0.17466, -0.397544, 0.188989, 0.219332, -0.138296, 0.035704, 0.052557, 0.28694, 0.066932, -0.012288, 0.210736, -0.196076, 0.187994, 0.196758, -0.022673, 0.066512, 0.240745, -0.005481], [-0.250365, -0.221256, 0.208953, -0.149693, -0.257795, -0.120825, -0.201863, -0.022939, -0.284862, -0.315152, 0.099811, -0.138058, -0.057528, -0.29853, 0.017858, -0.115726, -0.219706, -0.035165, 0.096036, -0.041169, 0.147198, -0.063382, 0.127039, 0.160872, -0.013022, -0.001856, 0.230351, 0.175815, -0.049277, -0.615558, -0.28966, 0.006912, -0.042853, 0.053668, -0.241232, -0.056429, 0.153401, -0.083728, -0.000418, -0.282466, 0.03369, -0.188994, -0.024133, 0.085326, 0.248241, -0.036276, 0.135936, -0.190324, -0.140998, 0.18354, -0.041626, -0.088739, 0.182076, -0.002779, 0.24536, 0.284806, -0.276046, 0.081822, -0.211402, 0.128048, -0.015689, 0.012773, -0.03803, -0.199918], [-0.163259, -0.223292, -0.259684, 0.116287, -0.034744, 0.072915, -0.1017, -0.183015, -0.067335, 0.489055, 0.023297, -0.151663, -0.144558, -0.053637, -0.062481, 0.087685, 0.106958, -0.250327, -0.086066, 0.049169, 0.599758, -0.022497, -0.303355, 0.039385, -0.017452, 0.085756, 0.203194, -0.104699, 0.08786, 0.06852, -0.112647, 0.126961, -0.27786, 0.234617, -0.302795, -0.15763, -0.099802, -0.491021, -0.10243, 0.091761, -0.280617, 0.075292, -0.117999, -0.23913, 0.153632, 0.132887, 0.000295, -0.172853, 0.111396, -0.376387, 0.06296, 0.120506, 0.085936, 0.06928, 0.188294, 0.026654, 0.208959, -0.068667, 0.173253, 0.16383, -0.049628, 0.297013, 0.358502, -0.043999], [0.107829, -0.068278, 0.152306, 0.061014, -0.044564, 0.121028, 0.145713, 0.329151, -0.264611, -0.045496, -0.272546, 0.044551, 0.352062, -0.287842, 0.062682, -0.30219, 0.076122, -0.013486, -0.178869, 0.24837, -0.144185, 0.120365, 0.002975, -0.108107, 0.073782, -0.323322, -0.216428, -0.21905, 0.119744, 0.148165, -0.071198, -0.283537, -0.250593, -0.017982, 0.12224, -0.173516, 0.127801, 0.051516, 0.054242, 0.078917, 0.096081, -0.017849, -0.386929, 0.219842, -0.543689, 0.315815, 0.052422, 0.060525, 0.434888, -0.054581, -0.207578, -0.234458, 0.176984, -0.083701, 0.065855, -0.171825, -0.072879, 0.065756, -0.220884, -0.180059, 0.117358, -0.227674, -0.102351, -0.046939], [0.023265, 0.08661, 0.058272, 0.04614, -0.219219, 0.505845, 0.024764, -0.000432, 0.326883, -0.090561, 0.245233, -0.061031, 0.159012, 0.110233, 0.323112, 0.07556, 0.46377, -0.410899, 0.17599, 0.538796, 0.058851, 0.039622, -0.091509, 0.005912, -0.25512, 0.090658, 0.019557, -0.082208, -0.079984, 0.064657, 0.024451, -0.086677, 0.047981, -0.226613, -0.34747, -0.051113, 0.121532, -0.033089, 0.153532, -0.153887, 0.020961, 0.259066, -0.0941, 0.02468, -0.234138, 0.189826, 0.166272, -0.354771, 0.430219, -0.067574, -0.040751, 0.16973, 0.342818, 0.073571, -0.096419, 0.022418, 0.23979, -0.091825, -0.208232, 0.227852, 0.446122, -0.068327, 0.257553, -0.147767], [-0.192199, 0.250729, -0.026972, 0.127936, 0.278094, 0.175001, 0.422513, -0.013991, 0.095824, -0.01922, -0.301803, 0.114934, 0.011754, -0.22802, 0.132946, -0.392287, 0.011654, 0.350527, 0.084957, 0.360834, 0.30675, 0.198265, 0.371915, -0.248465, -0.41007, 0.240231, 0.187383, -0.073447, 0.265908, 0.284093, 0.300473, 0.026212, 0.375463, 0.09175, -0.381219, 0.143978, 0.276016, 0.103998, 0.185883, 0.242918, 0.454594, -0.269745, 0.176047, -0.159794, 0.177256, 0.03379, -0.360872, 0.088623, -0.301836, 0.124684, -0.111396, -0.075439, 0.121439, -0.027117, 0.142323, -0.00494, 0.072515, -0.235098, -0.076368, -0.247344, 0.231347, 0.036957, 0.012442, 0.044768], [-0.193854, -0.280449, -0.011123, 0.027512, 0.121746, 0.009453, -0.07329, 0.025544, 0.015815, -0.042635, 0.216052, 0.103156, -0.012084, 0.125776, -0.103764, -0.210818, -0.393855, -0.127116, -0.423276, -0.071815, -0.130837, 0.003762, -0.311098, -0.219323, -0.123723, -0.122092, -0.118725, -0.215845, 0.269842, 0.069961, -0.216452, 0.004601, 0.221568, 0.181018, 0.140362, -0.092479, -0.085083, -0.051054, -0.008252, -0.234224, 0.108759, 0.077815, 0.560429, -0.075649, -0.065045, -0.016842, 0.144926, -0.312648, -0.320875, -0.116595, -0.063769, 0.177231, 0.247382, -0.236604, 0.489363, 0.056802, 0.039573, -0.269772, 0.20138, 0.108449, -0.311746, -0.208493, 0.061447, 0.095522], [0.184308, 0.067566, -0.078505, -0.196356, -0.244377, -0.295305, -0.190967, -0.033028, -0.162026, 0.18181, -0.314535, -0.033303, 0.179911, 0.178829, 0.136332, -0.301353, 0.343252, 0.076772, 0.07923, -0.060302, -0.282399, 0.222486, 0.029338, 0.211502, 0.113295, 0.062905, -0.036019, 0.07436, -0.14862, -0.001989, 0.118875, -0.187332, 0.01755, -0.241726, 0.051098, 0.016594, 0.408553, 0.1894, -0.213433, 0.20689, 0.139259, 0.109593, 0.314301, 0.196683, 0.028798, -0.341209, -0.100487, 0.07309, -0.045499, -0.13285, 0.178895, 0.068749, -0.102809, -0.288755, 0.238255, -0.001035, 0.183693, 0.176691, -0.080812, -0.092308, -0.316602, 0.201187, -0.044194, 0.230691], [-0.006951, -0.097514, -0.156733, 0.178149, 0.005203, 0.170249, 0.120724, -0.103184, 0.234959, 0.202289, 0.053262, -0.049453, 0.213405, 0.176322, -0.093301, 0.250622, -0.019121, 0.082034, -0.198856, -0.17527, 0.016677, 0.01999, -0.080806, 0.148497, 0.243189, -0.054909, -0.243806, -0.225742, -0.06521, 0.063741, -0.045571, 0.313659, 0.306235, 0.05187, -0.019423, -0.065763, -0.030414, 0.250719, -0.016748, -0.069487, -0.086546, 0.036099, 0.138447, 0.095448, 0.108696, -0.247174, -0.063764, -0.348759, -0.160615, 0.223735, 0.011683, -0.114271, 0.272056, -0.060132, -0.25947, 0.093013, 0.253643, 0.109856, 0.010105, -0.188556, -0.618701, 0.029332, 0.078589, -0.175567], [-0.295409, 0.015464, 0.369731, -0.165145, 0.071973, 0.220979, -0.176466, 0.124006, -0.044179, -0.115615, 0.213683, 0.03372, -0.116956, 0.005052, -0.079471, 0.005866, 0.033837, 0.398162, -0.079434, -0.329396, 0.15115, 0.006273, 0.07965, 0.049838, -0.155823, 0.182835, 0.022055, 0.374497, -0.341168, 0.231093, 0.391968, 0.289744, -0.021708, 0.066533, 0.004276, 0.366408, 0.296928, -0.268514, 0.210449, 0.254293, 0.320696, -0.266347, -0.165974, 0.142379, -0.301508, 0.071023, 0.055901, -0.28032, -0.127964, -0.06339, -0.258488, -0.015745, 0.107882, 0.120206, 0.069364, 0.035483, -0.108806, 0.139574, -0.00681, -0.254213, -0.309835, -0.006095, 0.096192, 0.006127], [-0.119218, 0.078141, -0.050535, 0.116753, -0.012976, -0.312004, -0.273429, 0.374888, 0.121534, 0.209318, -0.154799, 0.307067, -0.186215, 0.013378, 0.280262, -0.007712, -0.109606, 0.08407, 0.001182, -0.265264, -0.10585, -0.012575, -0.288489, 0.08211, 0.199928, -0.1163, -0.296921, -0.264196, 0.252424, -0.008063, -0.208973, 0.065849, 0.0608, 0.05178, 0.14965, 0.074259, 0.364777, -0.21953, 0.032456, -0.170825, -0.061236, -0.290859, 0.183979, -0.1438, -0.050866, -0.3834, -0.023236, -0.191159, 0.053709, 0.009167, -0.173509, 0.057053, 0.280674, -0.106604, 0.000884, -0.013158, -0.346303, -0.070531, -0.440557, 0.109013, 0.118253, 0.115697, -0.004624, 0.120551], [-0.046674, -0.126392, -0.123401, -0.249267, 0.00215, -0.056905, 0.169718, -0.332028, -0.1965, 0.04158, 0.332373, -0.062662, -0.075054, 0.339559, 0.19387, -0.233549, 0.017033, 0.213823, 0.045838, 0.108313, 0.139397, -0.254819, 0.455124, -0.225956, -0.206639, -0.032762, -0.138693, 0.203051, 0.027739, -0.742378, -0.238151, -0.12084, 0.075585, 0.215339, 0.038429, 0.061923, 0.037313, -0.195501, -0.030492, -0.348377, 0.144452, -0.388347, -0.46121, -0.040148, -0.133779, -0.060211, 0.00981, 0.031663, -0.018368, -0.099592, 0.189981, 0.173829, 0.031756, -0.044877, -0.137413, 0.214929, 0.273438, 0.336987, -0.227462, 0.316894, -0.016104, 0.108644, -0.048926, 0.04636], [-0.288484, -0.149826, -0.042019, -0.052222, -0.17609, 0.092327, -0.288004, 0.246632, -0.156284, -0.231373, -0.208232, 0.406583, -0.063032, 0.111361, 0.029168, -0.195583, 0.110277, 0.166638, 0.100707, 0.140543, 0.294598, 0.117826, -0.368828, 0.049547, 0.035249, -0.576774, 0.011504, -0.094024, -0.166363, -0.232071, -0.162597, 0.118213, -0.190963, -0.020888, -0.182656, -0.255274, 0.286845, 0.015038, -0.271928, 0.046863, 0.057616, -0.194025, 0.216107, -0.291011, -0.130376, 0.101607, -0.160295, -0.066563, -0.00508, -0.345402, -0.026142, -0.366559, 0.060299, -0.106408, -0.239644, -0.16533, 0.385107, 0.053837, -0.134203, 0.209354, -0.057006, -0.11595, -0.009561, 0.09585], [0.146107, -0.397412, -0.452497, -0.083993, -0.140806, -0.155087, -0.065882, 0.174363, 0.090262, -0.233273, 0.126014, -0.184319, -0.150837, -0.113971, -0.040711, 0.029299, -0.181845, -0.284471, 0.111499, 0.150698, -0.398581, -0.120051, 0.19211, 0.148931, 0.127504, -0.294209, -0.142037, 0.181215, 0.260582, 0.030864, 0.346123, 0.070366, -0.001537, 0.059587, 0.196759, 0.278621, -0.029099, 0.041532, 0.01326, -0.094968, 0.345967, 0.149893, -0.161107, 0.210555, 0.229603, 0.051124, -0.053962, -0.309129, 0.223322, -0.047997, -0.05201, -0.053308, 0.194553, -0.738458, -0.061488, 0.485477, -0.189705, -0.117124, -0.00847, 0.242848, 0.067037, 0.258453, 0.126084, -0.024281], [0.0112, 0.090005, -0.056015, -0.020078, 0.344307, -0.134731, 0.422345, -0.060045, 0.323317, 0.123902, 0.057827, 0.105974, 0.210173, -0.436479, -0.26071, 0.143957, -0.007419, 0.13027, -0.19655, -0.002723, 0.033247, -0.380741, 0.103046, 0.118579, -0.268046, 0.201853, -0.168297, 0.32121, 0.246555, -0.163393, -0.302664, -0.040338, -0.166669, -0.027674, 0.213613, -0.028882, -0.322124, 0.037464, 0.220052, 0.054783, 0.066316, 0.031547, 0.094081, -0.225731, -0.031331, 0.315512, -0.084428, 0.071342, 0.394159, 0.191623, -0.020306, 0.130542, 0.32933, -0.404662, -0.089264, 0.359216, -0.239965, -0.239355, -0.005938, 0.381375, -0.003138, -0.018818, 0.091418, -0.256901], [0.047093, 0.077738, 0.079071, -0.29834, -0.147291, -0.216009, -0.069427, -0.181356, 0.202908, 0.141266, 0.103857, 0.167804, -0.109501, 0.120585, -0.07672, -0.213456, -0.136239, -0.101591, -0.328438, 0.332783, 0.066508, -0.139011, 0.343352, -0.154352, -0.226183, 0.078083, 0.215763, -0.298548, 0.245615, 0.082715, -0.201906, 0.095168, -0.365815, -0.293526, -0.076745, -0.040674, -0.184142, -0.003485, 0.224022, 0.095177, -0.108947, -0.102562, 0.386652, 0.133888, -0.428059, 0.076363, 0.173606, 0.167004, 0.431076, 0.254106, 0.102086, -0.034685, 0.114421, -0.024429, 0.352864, 0.254403, 0.196449, -0.206229, 0.358814, -0.224862, 0.024431, -0.212519, 0.109265, -0.082253], [-0.160684, -0.173385, 0.186074, -0.023095, 0.087927, 0.104828, 0.224703, -0.299671, 0.157249, -0.013807, -0.035384, 0.002524, 0.095855, -0.071604, -0.147538, -0.250992, -0.151935, -0.454477, 0.039935, -0.079707, 0.054822, 0.153534, 0.080466, 0.142089, 0.027504, 0.30209, -0.00485, -0.231774, -0.308936, -0.07706, -0.011188, -0.204324, 0.220326, 0.217395, -0.009959, -0.049534, 0.23474, 0.052056, 0.459061, 0.049847, -0.059764, 0.278926, -0.050749, -0.247255, -0.432881, 0.081678, 0.244546, -0.091744, 0.296828, 0.293776, 0.386091, -0.573997, 0.090902, 0.191405, -0.161126, 0.063227, 0.187375, -0.054763, 0.122881, -0.223256, -0.273909, -0.063414, -0.060092, -0.164678], [-0.139117, 0.100938, -0.313567, -0.166243, -0.121313, -0.084404, 0.147204, 0.067829, -0.215938, -0.111582, -0.059661, 0.007297, -0.073341, 0.247628, -0.131131, -0.128007, 0.374664, -0.154876, -0.314995, 0.077814, 0.252454, -0.102779, 0.079925, 0.196304, 0.190245, 1e-06, 0.447031, -0.08152, 0.190759, -0.116494, 0.001399, -0.135623, 0.139958, -0.013428, -0.261407, 0.153672, -0.168539, -0.204077, 0.168059, 0.101359, -0.04099, -0.04467, -0.029445, -0.125044, -0.111983, 0.010318, -0.105399, -0.008019, -0.296449, -0.32404, -0.032156, 0.067394, -0.215696, -0.411339, 0.209389, -0.036313, -0.176916, 0.337803, -0.43046, -0.029848, 0.210915, 0.019513, 0.183005, 0.048678], [-0.264239, 0.176162, 0.146679, -0.213942, 0.197183, -0.08821, -0.282113, -0.032938, 0.028824, 0.592643, -0.056653, 0.116506, 0.37475, 0.011401, 0.344203, 0.248834, 0.13892, 0.069268, 0.17105, 0.185125, -0.215476, -0.071414, -0.070683, -0.197471, -0.167785, 0.40063, 0.295215, 0.086917, 0.067068, -0.043377, 0.248247, -0.128057, -0.111524, 0.050845, 0.284576, 0.024543, 0.047926, -0.110369, -0.228197, -0.114207, 0.200677, 0.22066, -0.089564, -0.110405, 0.532622, -0.044981, -0.336469, -0.319052, -0.38306, 0.140358, -0.290259, -0.144901, -0.110918, 0.102595, -0.204391, -0.006074, -0.126268, -0.181711, -0.073517, -0.667885, 0.068269, -0.264742, 0.060442, -0.042002], [0.276271, 0.040443, -0.232043, -0.135069, 0.044488, -0.104928, 0.274398, -0.476285, 0.414028, 0.310386, -0.077886, 0.024437, -0.025785, 0.192584, -0.258336, 0.077088, -0.046244, -0.129328, -0.15586, -0.173323, -0.057453, -0.049577, 0.033347, -0.362951, 0.045792, -0.066604, 0.095601, -0.071624, 0.036431, 0.280429, -0.13966, -0.06509, -0.301523, -0.007554, -0.002818, -0.151137, 0.153739, 0.075809, 0.014627, -0.006257, 0.14557, -0.164124, 0.166359, 0.063692, -0.009758, -0.181916, -0.206575, 0.121622, 0.193915, -0.155255, -0.260707, 0.333004, 0.181896, 0.179206, 0.366622, 0.44719, -0.371914, 0.173409, -0.263483, -0.25689, 0.105217, 0.010111, 0.283582, 0.037895], [-0.45471, -0.11312, -0.359448, 0.044171, -0.083542, 0.255328, -0.303781, -0.01101, 0.39246, -0.111854, -0.284511, -0.057456, -0.125607, -0.261796, 0.077871, 0.301366, -0.193268, -0.421815, -0.045702, -0.134694, 0.026377, 0.016223, 0.016051, -0.242058, -0.000249, -0.132986, 0.00335, 0.089169, -0.149191, -0.174984, -0.001264, 0.21034, -0.102402, -0.429717, -0.278106, -0.068175, 0.011138, 0.287049, -0.333445, -0.232186, 0.193374, 0.116257, 0.383865, 0.156749, 0.111724, -0.017659, 0.137588, -0.32403, -0.145059, 0.39868, 0.099991, 0.032665, 0.019436, -0.365322, -0.147645, -0.387848, 0.450918, -0.235478, -0.219793, 0.283188, -0.136432, -0.336201, -0.466643, 0.079649], [-0.246974, 0.20239, 0.027405, 0.141299, -0.089795, -0.043569, -0.122673, 0.237708, 0.044387, -0.033834, 0.141027, -0.520616, -0.06624, 0.276324, 0.224234, -0.200135, -0.028518, 0.102049, -0.011499, 0.371961, 0.285862, 0.044593, 0.076485, -0.340719, 0.031035, -0.151542, -0.576148, 0.093163, -0.218463, 0.049653, 0.131425, -0.033826, -0.080925, -0.116215, 0.296328, 0.254529, 0.087428, 0.109501, 0.096256, 0.366908, 0.150756, -0.222368, -0.332925, 0.044724, -0.215079, -0.010483, -0.031559, 0.188735, -0.241154, -0.370658, 0.088733, -0.332896, 0.180603, -0.019297, 0.286882, 0.150192, 0.099079, -0.004713, 0.012005, -0.177665, -0.149231, 0.068511, -0.142184, 0.29555], [-0.093627, 0.03529, -0.12827, -0.00903, 0.00342, 0.072454, 0.098167, 0.120341, -0.20189, -0.014915, -0.052284, 0.128444, -0.122442, 0.32196, -0.028546, -0.191764, -0.338942, 0.138631, 0.01607, -0.23353, 0.255901, -0.623591, -0.249871, 0.130604, 0.16833, 0.006832, 0.036235, 0.283253, 0.246117, 0.20131, 0.196442, -0.227975, -0.056221, -0.188501, 0.06678, -0.220445, -0.116091, -0.015417, 0.088099, 0.035843, -0.025133, -0.024972, 0.029453, -0.319418, -0.057171, 0.190311, 0.01679, -0.039595, -0.089696, 0.149743, 0.284824, -0.008717, -0.196635, -0.00106, -0.051615, 0.169006, 0.012286, 0.158309, 0.010182, 0.250985, 0.234042, -0.099787, -0.352354, -0.057797], [-0.128757, 0.217786, 0.141827, -0.082164, -0.026835, -0.044026, 0.182794, -0.350818, -0.048082, -0.015607, 0.269575, -0.00705, -0.028984, -0.037895, 0.235037, -0.133453, 0.19646, -0.033642, -0.026302, -0.187281, 0.179436, 0.078206, 0.032097, -0.014236, 0.179248, 0.202494, 0.028432, -0.456562, -0.503074, -0.138809, -0.034426, -0.042869, 0.064618, 0.066251, -0.129868, -0.173574, 0.003317, 0.232131, 0.005066, -0.127875, -0.269382, -0.257531, -0.135143, 0.191671, -0.056228, -0.535092, 0.057551, 0.008176, 0.200569, -0.000672, -0.144893, 0.088044, 0.054822, -0.323161, 0.241566, 0.200174, -0.292758, -0.255004, -0.296467, -0.081197, 0.011846, -0.049438, 0.115823, -0.23036], [-0.109437, -0.518142, 0.139484, -0.315739, -0.247492, -0.126755, 0.157343, -0.375926, -0.560875, 0.149781, -0.631701, 0.25175, 0.130667, 0.220879, 0.226848, -0.007244, 0.243602, -0.10178, -0.276012, -0.283269, -0.078936, 0.154143, -0.082367, -0.412071, -0.126298, -0.003477, -0.00016, -0.081438, 0.311545, -0.251875, -0.087145, 0.133496, -0.196509, -0.264137, 0.178711, 0.454584, -0.147502, 0.117487, 0.063004, 0.254867, -0.053861, 0.127082, -0.118104, 0.073172, 0.214595, -0.159683, -0.144252, 0.096024, -0.070678, -0.201032, 0.049951, 0.175597, 0.120621, 0.141419, 0.116407, 0.113038, 0.313429, 0.230706, 0.312839, -0.242879, -0.253636, 0.21454, -0.109248, -0.216314], [-0.210115, 0.340279, 0.077055, 0.378491, -0.374642, 0.053674, -0.407514, -0.092588, 0.073335, -0.069562, 0.03298, -0.309187, -0.155781, -0.035521, 0.163953, 0.315923, 0.204967, -0.091621, -0.330235, -0.089875, -0.136604, -0.403782, -0.029735, 0.068984, 0.119388, -0.108185, 0.053033, 0.052786, 0.250844, -0.180911, 0.136933, -0.220225, 0.157605, 0.077218, 0.033497, -0.083552, 0.261673, -0.104674, -0.261322, -0.339975, 0.001603, 0.010634, -0.380192, -0.048374, 0.608456, 0.164689, 0.028172, -0.205399, -0.367623, -0.496782, -0.075067, -0.030439, 0.165028, -0.068682, 0.36415, 0.137216, -0.330642, -0.187028, 0.050233, -0.139629, -0.367013, 0.123619, -0.468036, 0.042088], [-0.081734, 0.066143, 0.406937, -0.101855, -0.174381, -0.012626, -0.216485, 0.148929, -0.022565, 0.114929, -0.283707, -0.047682, 0.195972, 0.081624, 0.208126, -0.439101, 0.149314, -0.173667, -0.146634, 0.051459, 0.218138, -0.272704, -0.012821, 0.053231, -0.048061, -0.0175, 0.074617, 0.068269, -0.067535, 0.007965, -0.076825, 0.134601, -0.231702, 0.142879, -0.031503, -0.420029, 0.072867, 0.21009, 0.235553, 0.146276, 0.150222, -0.046202, 0.021725, -0.030508, 0.070019, -0.093923, 0.095483, -0.224955, 0.061351, -0.282573, 0.21101, -0.030897, 0.01711, -0.133032, 0.035576, -0.289843, -0.00985, 0.16925, 0.162437, -0.143323, -0.151228, -0.175184, 0.357593, 0.198612], [0.269776, -0.170318, 0.077965, -0.062861, -0.284022, 0.195081, 0.109783, 0.210079, 0.239427, -0.078127, -0.416204, 0.276385, 0.086917, 0.097485, -0.061597, -0.365472, -0.091296, -0.323712, 0.184571, 0.012702, -0.300031, -0.041234, -0.031663, -0.339023, -0.320858, 0.192109, 0.184292, -0.210692, -0.149221, 0.01588, -0.029566, 0.003727, -0.191452, -0.188636, 0.033535, -0.126232, 0.010483, -0.420322, 0.034845, -0.214629, 0.006995, -0.073393, -0.194655, 0.012011, 0.069873, 0.118387, 0.179682, 0.109224, 0.056842, -0.159441, 0.041841, 0.281092, 0.066059, 0.24749, 0.346678, -0.023039, 0.209901, -0.132672, -0.081903, 0.30631, 0.229256, 0.128383, 0.229864, -0.183152], [-0.286968, -0.265518, 0.376926, 0.065229, -0.417651, -0.061047, -0.112164, -0.153265, 0.075072, -0.344823, -0.112518, 0.362571, 0.024098, 0.209987, 0.275428, 0.293364, -0.089618, 0.211778, 0.082341, 0.052238, -0.03952, 0.179343, -0.222875, -0.224838, 0.173427, 0.222165, -0.087398, 0.064887, 0.190014, 0.045518, 0.287941, 0.050148, -0.15781, -0.063133, -0.012181, 0.267843, 0.219819, 0.370073, 0.12502, 0.12534, 0.014845, 0.139476, 0.08015, 0.180842, -0.0643, 0.04747, -0.014005, 0.154397, 0.096054, 0.091234, 0.191767, -0.232407, -0.278573, -0.266557, 0.153059, 0.073079, 0.222272, -0.145106, 0.081916, -0.014022, -0.099105, -0.186452, 0.085203, 0.17305], [0.06892, 0.002556, -0.237689, -0.384706, -0.214129, 0.111118, 0.144195, 0.021007, -0.437363, 0.094724, -0.278828, -0.104283, 0.137354, -0.412382, -0.005167, -0.178723, 0.102682, 0.189319, -0.272911, 0.277012, 0.005242, -0.216616, -0.150699, -0.405578, 0.004819, 0.157632, 0.004967, 0.064373, 0.080586, 0.09588, -0.262516, 0.007349, -0.256645, 0.012263, -0.033333, 0.103608, 0.075046, -0.222236, 0.063107, -0.303294, -0.370308, -0.156198, -0.194256, -0.435937, 0.193814, 0.024207, -0.404333, -0.436766, -0.015385, 0.230468, 0.016248, -0.016116, -0.03985, -0.305327, -0.005523, -0.022754, 0.194599, 0.16051, -0.059487, -0.408613, 0.029294, -0.138165, -0.367723, 0.153209], [-0.181561, 0.128783, 0.206838, -0.031112, -0.096149, 0.03588, 0.082693, 0.086931, -0.054971, 0.035034, -0.257039, 0.123736, -0.068526, -0.163638, -0.164155, -0.118135, 0.150611, 0.228657, 0.032826, 0.016477, -0.230006, -0.088059, -0.0277, -0.203601, 0.004822, -0.098543, 0.115699, -0.25143, 0.30246, 0.095746, 0.180962, -0.238052, -0.116172, -0.080763, 0.282736, 0.301266, -0.132429, -0.141184, 0.077285, 0.072377, -0.117078, -0.174752, -0.126957, 0.069988, 0.133334, 0.061831, -0.024313, -0.030396, -0.071175, -0.003402, 0.030791, 0.333902, -0.047122, -0.132615, -0.204576, -0.1974, -0.375795, 0.094515, -0.321695, 0.102978, 0.22703, 0.178581, 0.141845, -0.10612], [0.07598, -0.15613, -0.076761, -0.10174, 0.088407, -0.059018, -0.070356, -0.02879, -0.224484, -0.116139, 0.358438, 0.24226, -0.0039, -0.140073, -0.015591, -0.019051, 0.134231, 0.271947, -0.123322, -0.028213, -0.141131, 0.119701, 0.102762, -0.354554, -0.046169, -0.390047, 0.105891, -0.05349, 0.040239, 0.006851, 0.084709, 0.213088, 0.058461, 0.075193, -0.060385, 0.334951, -0.228594, -0.002676, -0.009599, -0.018472, -0.031104, 0.498274, 0.20312, 0.093384, 0.075416, 0.154114, 0.048145, 0.015971, 0.167064, 0.234308, 0.102409, -0.350809, 0.031944, 0.219288, -0.040133, 0.256006, -0.046665, 0.138919, -0.202559, -0.031583, -0.099896, 0.18712, -0.056054, 0.150388], [-0.105192, -0.239874, 0.086143, 0.201963, 0.061155, 0.185265, 0.202906, -0.08995, 0.188545, -0.233248, -0.316553, -0.285314, -0.525385, 0.156949, -0.14388, 0.161189, -0.327347, 0.234579, -0.055569, 0.036961, -0.338109, -0.126245, -0.333117, -0.283195, 0.181683, 0.045605, -0.064015, 0.227503, 0.057668, 0.016564, 0.084394, -0.384166, 0.258455, -0.149392, -0.039203, -0.17287, -0.026426, -0.024444, 0.034412, 0.071555, -0.31077, 0.293822, -0.04802, 0.137914, 0.101442, -0.021697, 0.108181, -0.190384, -0.055168, -0.348519, -0.049363, -0.28637, -0.210045, -0.364772, -0.088125, 0.166806, 0.232569, 0.09753, -0.042606, -0.235133, 0.077952, 0.101331, 0.012831, 0.125057], [0.124535, -0.018641, 0.233812, -0.219618, -0.08318, 0.22717, -0.14437, 0.027176, -0.279835, 0.03744, -0.126547, 0.1904, -0.01311, 0.382001, -0.094679, -0.195579, 0.027615, -0.296312, -0.033338, 0.053072, 0.224778, -0.455214, -0.166018, 0.146142, -0.104061, -0.165564, -0.12371, 0.442403, 0.127005, 0.148487, -0.028406, -0.109704, -0.314675, -0.186662, -0.10278, -0.239548, -0.035717, -0.100068, 0.157764, -0.104626, 0.087329, 0.229167, 0.326139, 0.104924, -0.181031, 0.117947, 0.267858, -0.182457, 0.003691, -0.383309, 0.412597, -0.115589, 0.05155, -0.242152, 0.304362, -0.062382, 0.089548, -0.175608, -0.175476, 0.566906, -0.16607, -0.171935, 0.421156, 0.068872], [-0.223278, 0.076259, 0.218578, -0.074537, 0.030632, 0.233847, 0.132274, -0.061355, -0.181487, -0.103054, 0.09403, 0.121691, -0.012798, 0.021574, 0.330162, 0.298892, -0.315163, 0.242803, 0.202181, -0.300925, -0.138418, -0.065452, 0.02926, -0.023925, 0.183679, -0.10533, -0.126324, -0.184856, -0.398207, -0.398773, 0.533161, 0.403233, 0.032091, -0.097786, 0.207399, 0.253976, 0.388062, -0.031673, 0.06897, -0.023788, 0.017249, -0.055112, 0.064345, 0.054538, 0.017621, 0.292676, -0.278977, 0.018057, 0.213649, -0.211173, 0.139863, 0.021352, -0.069673, 0.159124, 0.083808, 0.155873, 0.053468, -0.018335, 0.168983, 0.043034, 0.023502, -0.217052, 0.155316, -0.14162]], "b": [0.00298, 0.013018, 0.09593, 0.029667, 0.024614, -0.069694, -0.016792, 0.056288, 0.048928, 0.021189, 0.052238, -0.044299, 0.013753, -0.004876, 0.057487, 0.041718, 0.032211, 0.028999, 0.01031, -0.006474, 0.066981, 0.048199, -0.041754, 0.11211, -0.057059, 0.055786, 0.037128, -0.017129, 0.110605, 0.049744, 0.109659, 0.028669, 0.103082, 0.075661, 0.002313, 0.125629, 0.003395, 0.159309, -0.044047, 0.078115, 0.056144, 0.041872, 0.070603, 0.019063, 0.070016, 0.034228, 0.01449, 0.147122, 0.017326, 0.025429, 0.007412, 0.05496, -0.109966, 0.131419, -0.04502, 0.036498, 0.08472, -0.037091, 0.02104, 0.086702, 0.007067, 0.11839, 0.116668, -0.082057]}, {"W": [[0.049804, 0.243255, -0.058467, 0.195807, 0.240275, 0.066123, 0.334318, 0.245558, -0.051117, -0.149236, 0.01559, -0.153809, -0.268233, 0.174413, -0.008851, -0.022598, 0.08845, -0.029691, 0.113153, -0.298117, -0.01536, -0.239207, -0.030913, 0.098583, 0.101296, 0.111248, 0.331197, 0.092677, 0.24548, -0.265548, 0.076172, 0.168129], [0.046655, -0.158717, 0.246918, -0.114031, -0.204164, -0.132077, 0.294081, -0.143866, 0.052442, 0.028899, -0.272118, -0.259181, -0.16752, 0.373921, -0.021894, 0.238947, 0.260347, 0.099265, 0.427867, 0.012277, 0.216246, 0.059736, -0.342179, 0.115231, -0.006609, 0.084003, 0.41643, -0.1923, 0.182297, -0.000816, -0.363, 0.265382], [-0.138069, 0.297934, -0.106465, -0.177966, 0.03338, 0.401231, 0.39424, -0.020919, 0.160222, -0.325368, -0.287579, 0.097753, 0.096342, 0.002213, -0.070975, 0.204145, 0.01373, -0.247529, -0.011719, -0.229702, -0.091991, -0.015313, 0.315277, -0.204248, -0.306665, 0.146656, 0.099934, 0.14844, -0.024918, 0.120832, 0.141253, 0.398293], [0.007302, -0.028387, 0.15762, -0.073645, -0.129836, 0.161156, -0.213374, -0.200894, 0.061055, 0.138581, -0.144342, -0.086783, 0.193025, 0.414891, 0.177856, -0.066338, -0.070426, 0.081485, 0.252232, 0.093487, 0.003348, 0.046405, -0.157705, 0.442529, 0.029855, -0.239587, 0.187038, 0.444177, 0.004988, -0.225835, -0.051654, 0.029028], [-0.212883, 0.070707, -0.175855, 0.336225, 0.037735, -0.401523, 0.028674, -0.03818, -0.244422, 0.223016, 0.055957, 0.113903, -0.104052, 0.401357, 0.434636, 0.095103, 0.060709, -0.299113, 0.007476, -0.171052, 0.179747, 0.245637, 0.149729, -0.256336, 0.194588, -0.156839, 0.140951, -0.344886, -0.244569, 0.033719, -0.025177, -0.117517], [0.346892, 0.185959, 0.17957, 0.081023, -0.262603, 0.30831, 0.303489, 0.047853, -0.152584, 0.028848, -0.291996, -0.109177, -0.123199, 0.052073, -0.054584, -0.098752, -0.187869, -0.288464, -0.031408, -0.266435, 0.17651, 0.077562, 0.171646, -0.318131, -0.115542, 0.083301, 0.001816, -0.019304, 0.305885, 0.173891, -0.144453, -0.048522], [-0.342341, -0.325092, -0.008941, 0.186866, -0.055347, 0.057851, 0.033411, -0.214691, -0.084223, 0.314535, 0.232319, 0.2613, -0.317162, 0.106555, -0.077142, 0.074805, 0.002656, 0.110713, 0.095859, 0.056346, -0.073481, 0.014908, -0.093594, -0.011752, 0.397004, -0.04015, 0.100929, -0.237937, -0.028431, 0.143296, -0.033453, -0.352466], [0.108841, 0.279475, 0.197738, 0.113847, 0.432543, -0.109228, 0.282298, 0.23355, -0.081944, -0.022732, 0.33184, -0.133472, 0.060645, -0.122233, 0.296564, 0.159915, 0.415826, -0.140835, -0.030875, 0.132786, -0.17181, -0.052886, -0.1649, -0.005594, 0.394806, 0.058869, -0.043999, 0.156138, -0.144601, -0.12797, -0.190077, 0.213399], [0.276753, 0.134364, 0.057646, 0.007469, 0.253695, 0.158319, -0.223377, -0.12228, 0.051792, -0.145547, -0.159399, -0.293681, 0.03411, -0.232386, 0.073736, 0.275276, 0.231439, 0.172836, -0.087123, 0.059093, 0.320175, -0.222537, 0.073915, 0.171902, 0.00492, 0.11864, -0.102229, 0.399263, -0.108716, -0.140338, -0.140246, 0.187007], [0.327112, -0.165827, -0.09006, -0.22268, 0.172479, -0.306686, -0.362754, 0.198328, 0.43597, -0.307851, 0.12501, 0.161008, -0.323849, -0.016143, 0.103921, -0.141831, -0.015564, -0.262874, -0.104824, -0.136532, -0.148529, 0.010602, -0.126419, -0.015282, 0.021375, 0.023766, 0.475844, -0.15974, -0.361395, -0.122062, -0.296725, -0.250688], [-0.056843, -0.21209, 0.032258, 0.330677, -0.21207, -0.075493, 0.18268, 0.244134, 0.174598, -0.130908, 0.037497, -0.157417, 0.099093, 0.286598, -0.16506, 0.102782, -0.172441, -0.217912, -0.06823, 0.197374, 0.066176, -0.04366, -0.116218, -0.107127, -0.404355, 0.059346, -0.181073, -0.092807, 0.166075, 0.274765, -0.178686, 0.314678], [-0.190588, 0.534298, 0.099418, -0.076888, 0.255585, -0.040201, 0.093321, -0.070588, 0.1006, 0.008252, -0.200962, -0.200495, -0.239204, -0.079643, 0.221701, -0.429295, 0.401854, -0.338976, 0.062285, -0.121226, -0.009386, 0.065689, 0.274942, -0.159887, 0.114779, 0.061251, 0.018793, -0.343623, 0.272197, -0.104126, -0.066166, 0.270537], [0.21836, 0.034642, 0.258527, -0.079449, -0.020739, -0.306267, 0.205027, -0.293273, 0.262162, 0.035223, -0.16589, 0.163579, -0.167609, -0.075641, 0.098319, 0.412394, -0.099883, 0.105789, 0.039181, -0.064156, 0.076444, -0.288291, -0.014987, 0.196316, 0.019044, -0.041449, 0.44144, 0.237887, 0.137877, 0.024305, -0.20051, -0.070921], [0.142008, -0.152441, 0.228426, -0.171463, -0.27014, 0.090191, -0.083355, -0.308668, -0.098241, 0.062118, -0.075531, -0.130338, -0.077766, 0.006105, 0.268706, 0.317256, 0.021474, -0.002895, 0.352372, -0.040406, -0.196136, -0.138121, 0.009751, -0.275127, -0.066213, -0.627903, -0.104596, -0.063451, 0.166615, 0.256746, -0.048855, 0.021258], [-0.106431, -0.221921, -0.037943, -0.386613, -0.007144, 0.149617, -0.04103, -0.287221, 0.161273, -0.114215, -0.222589, -0.067302, 0.168872, -0.088256, 0.269639, -0.410178, 0.13106, -0.219598, 0.087902, 0.081099, 0.061422, 0.262265, -0.230025, -0.182571, 0.116374, 0.104017, 0.24659, 0.100715, 0.044322, -0.102888, -0.177539, 0.161161], [0.063326, 0.183953, 0.079861, 0.138148, 0.197869, -0.140202, 0.321902, -0.401128, 0.254023, 0.013648, -0.118109, -0.043653, 0.226519, 0.223197, -0.214315, 0.14275, -0.052485, -0.370785, -0.023828, 0.234968, 0.039091, -0.247963, 0.090563, -0.044871, 0.020896, -0.157312, -0.449805, 0.297173, -0.046424, -0.081612, -0.037837, -0.17381], [0.131688, 0.088463, 0.122474, 0.093687, 0.342601, -0.213829, -0.232117, -0.22958, -0.039516, 0.290857, -0.114019, 0.03781, 0.09878, -0.206779, 0.035685, -0.00016, -0.31194, 0.17085, 0.158379, 0.196879, -0.38923, 0.311532, -0.212271, -0.238464, -0.078038, -0.132714, 0.101869, 0.331511, 0.04059, -0.21996, -0.072397, -0.019294], [-0.135137, -0.348932, 0.037326, -0.239207, -0.037567, 0.292738, -0.232389, 0.180867, 0.377089, 0.398704, -0.035766, 0.268095, -0.177358, 0.171566, 0.274788, 0.190416, -0.211948, -0.012743, -0.002773, -0.065346, 0.25555, 0.044503, -0.127576, 0.097457, -0.060522, -0.131352, -0.073501, -0.168681, -0.133234, 0.100452, -0.26268, -0.154727], [0.16129, -0.074318, 0.271007, -0.031272, -0.253938, 0.160894, -0.318226, -0.077436, 0.022637, -0.116133, 0.094391, 0.083285, 0.183922, 0.133113, -0.083868, -0.317689, 0.345309, -0.23948, -0.236329, -0.267147, -0.136174, -0.100336, 0.145531, -0.057234, -0.283227, -0.04799, 0.214679, 0.070324, 0.218055, -0.054752, 0.040167, 0.220427], [0.045508, -0.23317, 0.076417, -0.247407, 0.17842, 0.15995, 0.102141, -0.124187, -0.048755, -0.243579, 0.044574, -0.342832, 0.431757, 0.280833, -0.181781, 0.068342, -0.149849, 0.037441, -0.051294, 0.305093, 0.005663, 0.084104, 0.095579, 0.136314, 0.294037, -0.060364, 0.164995, 0.188319, 0.106929, -0.123965, 0.013431, 0.068277], [0.008056, 0.266215, 0.136324, -0.168121, -0.117164, 0.009545, -0.257935, -0.584407, 0.002496, -0.038053, -0.036065, 0.261177, -0.130435, -0.029376, 0.315934, 0.162841, 0.055923, -0.06556, 0.068797, -0.379255, 0.001277, 0.040342, 0.030108, -0.23737, -0.291619, -0.078817, -0.095706, 0.346154, -0.066052, -0.334316, -0.469666, -0.270442], [-0.204261, 0.244538, 0.030868, 0.191221, -0.065549, 0.116502, 0.506167, -0.112458, -0.004472, -0.24793, -0.149195, 0.137464, 0.096534, -0.105261, 0.120255, -0.166509, -0.023951, 0.195994, 0.24577, -0.174586, 0.008117, -0.52238, -0.135997, -0.133549, -0.386055, 0.410023, 0.004177, -0.10809, -0.088455, -0.205361, -0.086489, 0.058066], [0.117616, -0.125157, 0.085786, 0.024249, 0.022377, 0.095317, 0.102584, 0.050233, 0.157387, 0.117979, -0.159793, -0.176572, -0.219302, 0.241967, 0.106257, 0.42713, -0.054606, 0.003702, -0.064104, -0.094582, 0.234001, -0.109884, -0.213096, 0.235467, 0.027612, 0.300688, 0.074508, -0.351273, 0.093534, 0.058806, -0.080561, -0.106521], [-0.028819, 0.335605, 0.173158, -0.080164, -0.173729, -0.102111, 0.039843, -0.104488, 0.511847, -0.145622, -0.212299, 0.053844, -0.341127, -0.639873, 0.033398, 0.128912, -0.105358, 0.0442, 0.121146, 0.345956, 0.214302, 0.249288, -0.141967, 0.165821, -0.120085, 0.629933, 0.25683, 0.058282, 0.119754, -0.135906, -0.008351, -0.312864], [0.005691, 0.03345, 0.07258, -0.206051, -0.255356, 0.293348, -0.279703, -0.192524, -0.087615, 0.316998, -0.147187, 0.113589, -0.060809, -0.264357, 0.191009, 0.071154, -0.187621, -0.031017, 0.114901, 0.132667, -0.021493, 0.058799, 0.15957, 0.056526, 0.330807, 0.075265, 0.146144, -0.06417, -0.033333, 0.176718, -0.195774, -0.156668], [-0.221192, -0.391181, -0.030862, -0.003236, 0.126396, 0.094239, 0.600676, -0.012177, 0.122187, 0.056179, 0.214335, -0.00426, 0.339633, -0.075623, -0.052322, 0.182837, 0.206767, 0.234993, 0.00519, -0.427793, 0.052776, 0.09915, 0.059649, -0.060709, -0.040389, 0.104455, -0.37854, 0.031033, 0.279652, 0.377786, 0.153004, 0.104621], [-0.058201, -0.775349, -0.2305, 0.046589, -0.285309, -0.133697, 0.047972, 0.015202, 0.082491, -0.144135, 0.071817, -0.196543, 0.020669, 0.280433, 0.020998, 0.039057, 0.023189, 0.511127, -0.328692, 0.091925, -0.145584, -0.516951, 0.049926, -0.189692, 0.12121, -0.274637, 0.373931, 0.160111, -0.130087, 0.223541, 0.0337, 0.253113], [0.05698, 0.316366, 0.001682, 0.188491, 0.213781, -0.306998, -0.119785, -0.002719, 0.17419, 0.138189, -0.365929, 0.28489, -0.02296, 0.426542, 0.0094, 0.393515, 0.065534, 0.064564, 0.151439, 0.08382, 0.27116, -0.167295, 0.059936, -0.112556, -0.271768, 0.175155, -0.061428, 0.101214, -0.177785, -0.14288, -0.264481, 0.047447], [-0.258222, -0.220495, -0.212563, 0.231494, -0.279359, 0.170828, -0.008604, -0.186524, 0.474, 0.04483, 0.188668, -0.017263, -0.234214, 0.126832, 0.136149, -0.226398, 0.374406, 0.119674, 0.087345, 0.18384, -0.209493, -0.346336, 0.21186, 0.324203, 0.117334, -0.005027, 0.388275, 0.070644, 0.021441, -0.152916, -0.121489, 0.329927], [-0.12203, -0.263711, -0.024632, -0.145835, 0.164111, 0.007563, 0.209459, -0.017484, 0.174247, 0.212428, -0.522744, -0.258452, -0.161072, -0.060767, 0.006371, 0.100907, 0.092279, -0.00688, 0.051932, 0.15675, 0.278981, -0.122995, -0.274179, -0.054512, -0.089925, -0.019716, -0.342181, -0.100454, -0.038464, 0.056059, 0.183888, -0.052493], [-0.007138, -0.583663, 0.009971, -0.034525, 0.156649, 0.021385, 0.259209, 0.068568, 0.250165, -0.271879, -0.277593, -0.107628, -0.114497, -0.133155, 0.219522, -0.096249, 0.018914, 0.096972, 0.188319, 0.170862, -0.150557, 0.159985, -0.164723, 0.06409, -0.30236, 0.152051, -0.041392, -0.232986, -0.028522, 0.012542, 0.032662, 0.292162], [0.180715, 0.045541, 0.176327, 0.16196, -0.228311, 0.156387, -0.090678, 0.19412, -0.212741, -0.082346, 0.045296, 0.035037, -0.101779, 0.142146, -0.22991, 0.088706, -0.176456, -0.155912, 0.077113, 0.112757, -0.00825, -0.369353, -0.230567, 0.278455, 0.222819, -0.199016, -0.143663, 0.175965, 0.25772, -0.007945, -0.010043, -0.096201], [0.05014, 0.351893, -0.118451, 0.393322, 0.105666, -0.14944, 0.289903, -0.00827, -0.119914, -0.010449, -0.159132, -0.016223, -0.556194, 0.004935, 0.192073, 0.029282, -0.008569, -0.058053, 0.092389, 0.221198, -0.116848, 0.131694, 0.007045, 0.41261, -0.109077, -0.011007, 0.014911, -0.292969, -0.030763, 0.037171, -0.398328, 0.24353], [0.015781, -0.16071, -0.094344, 0.22207, 0.300357, -0.010593, 0.229373, -0.09817, 0.478893, -0.099243, 0.175042, -0.126137, -0.025307, 0.232929, -0.194059, -0.004874, 0.074419, 0.086371, -0.023889, 0.129922, -0.078424, 0.142132, 0.435849, 0.239125, 0.180745, -0.122836, 0.09091, -0.237542, 0.165849, -0.264666, -0.210289, 0.085601], [-0.02726, 0.055757, 0.203827, -0.076071, -0.003702, 0.192748, 0.090375, -0.055148, 0.057799, 0.207937, -0.02693, 0.004133, 0.325643, -0.019127, 0.071556, 0.141644, 0.151371, 0.144325, -0.208993, 0.206713, -0.278072, 0.039371, -0.147002, 0.188156, -0.210208, -0.079535, 0.220691, -0.226835, 0.119006, 0.044469, 0.017281, -0.017068], [0.039936, 0.05842, 0.024082, 0.059423, -0.119341, -0.151199, -0.102665, -0.006543, -0.044968, 0.01589, 0.017303, 0.171334, -0.140923, 0.26977, 0.249023, 0.245514, 0.03747, 0.359419, -0.118489, -0.04172, -0.211213, 0.236308, -0.240589, 0.222147, -0.178379, -0.290268, -0.024003, 0.096101, 0.106695, 0.176427, 0.081825, 0.088132], [-0.06984, -0.067345, -0.022074, -0.015481, 0.160766, -0.018014, -0.01344, -0.222939, 0.158563, -0.020241, -0.047623, -0.177523, 0.319379, 0.192819, 0.130579, 0.034897, 0.334245, -0.187181, -0.016251, 0.063054, -0.021105, 0.055735, -0.140697, -0.019481, 0.038264, -0.102849, -0.280252, -0.162575, 0.46056, 0.065742, 0.105789, 0.092688], [-0.068207, 0.006703, 0.061917, 0.202627, 0.257871, 0.279456, 0.071216, -0.044893, 0.005503, 0.125729, -0.179371, 0.062292, -0.141242, -0.183248, -0.040727, -0.139109, -0.088383, -0.380407, 0.314666, 0.048009, 0.32255, 0.231967, -0.070912, -0.194624, -0.092581, -0.240416, -0.172638, -0.017487, 0.109676, -0.34708, -0.065016, -0.015504], [0.19986, 0.103801, -0.005522, -0.164734, 0.204837, 0.242949, 0.062293, -0.009523, -0.150784, -0.13239, -0.212438, 0.237121, -0.236584, 0.356803, -0.577293, -0.397863, -0.284893, 0.08885, -0.134127, -0.047802, 0.250057, -0.31414, -0.015995, 0.068009, -0.092226, -0.055279, 0.344859, 0.148196, -0.05211, 0.249633, -0.126825, -0.336185], [-0.158232, 0.047159, 0.10751, -0.281492, 0.079418, 0.254798, -0.062779, -0.03882, 0.190816, 0.018976, -0.139655, 0.075865, 0.142008, 0.100802, 0.094136, 0.407338, 0.279484, 0.148635, 0.219027, -0.121935, 0.317651, -0.458937, 0.049888, -0.252859, -0.327872, 0.250336, 0.167901, 0.010741, -0.318623, -0.158155, -0.034793, 0.412025], [-0.180216, -0.01118, 0.139481, 0.087539, 0.086829, 0.046672, -0.029143, 0.140708, 0.020593, 0.204709, -0.119976, 0.237473, 0.063686, 0.036275, -0.016313, -0.002362, -0.111861, -0.121446, 0.107134, -0.344335, 0.135991, 0.122217, -0.36848, 0.23525, -0.453342, 0.115388, -0.191188, 0.256412, 0.241996, -0.345393, -0.269945, -0.285241], [0.235962, 0.38161, 0.011766, 0.087469, 0.092715, 0.12308, 0.040655, 0.106642, -0.065013, 0.381446, -0.035682, 0.104425, 0.073694, -0.256076, 0.136202, -0.079622, 0.43083, -0.241294, 0.403718, -0.076313, 0.079038, 0.17569, -0.109956, 0.051627, 0.207414, -0.268127, -0.0874, 0.131345, 0.034476, -0.183156, -0.104714, 0.470009], [-0.157146, 0.194002, 0.302989, -0.002604, 0.075379, -0.03137, 0.397037, 0.201881, -0.031622, 0.159696, -0.215486, -0.075562, 0.161284, -0.234507, 0.220449, -0.055095, -0.132979, -0.094791, 0.116755, -0.494002, -0.159258, -0.051326, -0.013916, 0.055635, 0.023517, 0.15111, -0.289653, -0.002823, -0.176623, 0.252521, -0.330315, -0.167983], [0.013183, -0.17975, 0.293677, -0.023338, 0.074458, 0.018152, 0.202101, -0.010688, 0.341632, 0.253825, -0.036931, 0.03437, -0.050048, -0.208294, -0.19227, 0.330251, -0.04477, 0.355464, 0.089696, 0.370341, 0.518091, 0.067882, -0.173219, 0.000189, 0.254948, -0.038374, -0.054979, -0.230935, 0.091346, -0.004816, 0.045707, -0.230385], [0.241793, 0.061994, -0.088635, 0.125879, 0.132278, -0.064826, -0.211712, -0.142458, -0.309495, -0.451532, -0.516518, 0.218024, 0.114103, 0.014487, 0.085191, -0.086852, -0.030444, 0.114524, -0.177495, 0.131097, -0.206414, 0.388761, 0.073259, 0.081352, -0.221505, 0.005453, -0.315351, -0.165609, 0.057497, -0.507717, 0.148163, -0.154274], [0.167539, 0.103278, 0.043946, -0.046473, 0.174129, 0.208462, -0.164484, -0.04988, -0.10321, -0.137449, -0.113575, -0.208156, -0.078597, -0.037023, -0.161373, -0.463916, 0.283386, 0.377632, -0.047733, 0.064214, 0.246263, 0.199149, 0.23286, 0.092809, 0.228154, 0.234882, 0.272801, 0.360642, 0.301408, -0.294383, 0.191979, -0.092392], [0.097218, 0.019441, 0.096359, -0.071042, -0.071805, 0.204959, -0.08931, 0.01107, 0.093946, -0.315651, 0.1967, -0.240163, 0.178242, 0.079663, 0.085164, -0.134354, 0.017116, -0.027581, 0.273367, -0.316345, 0.433534, -0.140797, -0.034406, -0.341931, 0.06004, 0.041827, -0.076922, -0.337011, 0.025897, 0.000891, -0.000318, 0.275371], [-0.053492, -0.241583, -0.129043, -0.067223, 0.088147, -0.035716, 0.154662, 0.245454, 0.025969, 0.137435, 0.106101, 0.151294, 0.003359, -0.024901, -0.000747, 0.234701, -0.122303, -0.095209, 0.301508, 0.037199, 0.006145, 0.231934, -0.492942, 0.161287, -0.208361, 0.014607, -0.158882, -0.273468, 0.081754, 0.025532, 0.020019, 0.153553], [0.276343, -0.251972, 0.223948, -0.434613, 0.136366, 0.060178, 0.406749, 0.198843, 0.262969, -0.567196, -0.132146, 0.503534, 0.217128, -0.153991, -0.08288, 0.022698, 0.082648, -0.359211, 0.139765, -0.182698, -0.073444, 0.342476, -0.270917, -0.036349, -0.324196, 0.125667, 0.149959, 0.062599, 0.252364, -0.159004, -0.226827, 0.019791], [0.025384, 0.121035, 0.124729, -0.247541, 0.109157, 0.628161, 0.090751, -0.172021, -0.232492, 0.003025, 0.012317, -0.160055, 0.003812, -0.028705, 0.115596, -0.062801, 0.179952, -0.259623, 0.305529, 0.048284, 0.201047, -0.065744, 0.077707, 0.234555, 0.008691, 0.020154, 0.04853, -0.125845, -0.303234, 0.045396, 0.029699, 0.009807], [0.211876, 0.34786, 0.168829, -0.178174, -0.100603, 0.187964, -0.055197, 0.254889, -0.194655, -0.052068, -0.144071, 0.078456, 0.116697, 0.238057, 0.014294, 0.232895, -0.472588, -0.245287, 0.097042, -0.117525, -0.385046, -0.081506, -0.083821, 0.196773, 0.252257, 0.103574, 0.454039, 0.440896, 0.302989, -0.281537, -0.131113, -0.194124], [0.078817, -0.082897, -0.227678, -0.0203, 0.121242, -0.044393, -0.04095, -0.208498, 0.008029, 0.259054, -0.160925, -0.117613, -0.039483, -0.028659, -0.034412, 0.160063, 0.073348, 0.213112, -0.367273, -0.176717, -0.168039, 0.135651, 0.120835, -0.048588, 0.075421, 0.246081, 0.158191, -0.063683, -0.089824, -0.147429, 0.242502, -0.272353], [0.095479, 0.074134, -0.071002, 0.033707, -0.340811, 0.250792, -0.220843, -0.02821, 0.037221, 0.465153, 0.067795, 0.052032, 0.019022, -0.065653, -0.087529, 0.091621, 0.158373, 0.054964, 0.318043, -0.274595, -0.106275, -0.094946, -0.278676, -0.096018, -0.134822, 0.019771, -0.090747, -0.076465, 0.205525, -0.063897, -0.161002, -0.352808], [-0.212755, -0.044426, -0.061412, 0.273634, 0.320952, 0.084378, -0.073152, 0.28546, 0.290732, 0.118016, 0.306098, -0.053168, 0.268099, 0.087635, 0.166238, 0.065335, 0.038807, -0.271207, 0.117751, -0.279465, -0.426104, 0.155543, 0.17793, -0.160388, 0.160537, -0.02585, -0.274369, 0.388609, -0.175593, -0.139215, -0.130996, 0.169959], [-0.039431, -0.248181, -0.27104, 0.206245, 0.339922, 0.216326, -0.04503, 0.346028, -0.109775, -0.098366, 0.065658, 0.252335, -0.074145, 0.085471, 0.152382, 0.052611, 0.108578, 0.337774, 0.087378, -0.109654, 0.204354, 0.294998, -0.240553, 0.083103, -0.225677, 0.17772, -0.277889, 0.071893, -0.228097, 0.187529, 0.003188, -0.150372], [0.148121, 0.331564, 0.456762, 0.421527, 0.075488, 0.272355, -0.017841, 0.128501, -0.128748, -0.107252, 0.035764, -0.23877, 0.384379, -0.055476, -0.142261, -0.034855, -0.136145, 0.093193, 0.284172, 0.093939, -0.099024, 0.344825, 0.106161, 0.078645, -0.0488, -0.074719, 0.110602, 0.133207, -0.157702, 0.45171, 0.270823, 0.032666], [-0.174103, -0.234093, 0.071184, 0.0703, -0.299444, 0.233883, 0.011752, 0.011311, 0.074146, 0.241463, 0.349744, 0.48744, -0.066405, -0.098887, 0.292762, 0.191931, -0.175262, 0.049895, 0.282656, -0.224298, 0.281343, 0.071839, 0.000598, 0.196152, 0.188909, 0.162562, -0.04093, -0.025969, 0.131184, -0.37827, 0.074839, 0.028064], [-0.304548, 0.060782, 0.332582, 0.222606, -0.199713, -0.164683, -0.182854, -0.097479, -0.009085, 0.339379, -0.023161, -0.08149, -0.231653, 0.397997, -0.134925, 0.066974, 0.176265, 0.000577, -0.105337, -0.066064, -0.42753, -0.015274, -0.515082, 0.082738, -0.077052, -0.118472, 0.14447, -0.234343, -0.182305, 0.155379, 0.041717, 0.151788], [0.059979, 0.045001, 0.089929, -0.063744, -0.33705, 0.160925, 0.074915, 0.145516, 0.016913, 0.359104, 0.246014, -0.082363, 0.064475, -0.083209, -0.136908, 0.269697, -0.198892, 0.24546, 0.146575, -0.194973, 0.131198, 0.082283, -0.310376, 0.008395, 0.096238, -0.073778, 0.167849, 0.409839, -0.018459, 0.080285, 0.079897, 0.250875], [-0.05331, 0.409236, -0.018248, 0.233471, -0.01158, 0.258922, 0.092805, -0.18303, -0.22182, 0.21719, 0.011467, -0.105669, -0.108373, -0.068056, -0.035451, 0.093364, -0.083518, -0.131302, 0.354257, -0.043696, 0.309128, 0.5492, -0.186505, 0.137892, -0.141558, 0.04536, 0.220075, -0.096135, -0.120962, 0.191405, -0.053357, -0.288439], [-0.038823, 0.011891, 0.019475, -0.092958, 0.2866, -0.020919, -0.045805, -0.292002, 0.044957, 0.108013, 0.02716, -0.055156, 0.123177, -0.005202, -0.083936, 0.157851, 0.08544, 0.012207, -0.058641, 0.127844, -0.28331, 0.180951, 0.246011, 0.233316, 0.063665, 0.117982, -0.116436, -0.261353, -0.201194, -0.348274, -0.194736, 0.0198], [0.204753, 0.081734, -0.061296, 0.068978, 0.279814, -0.272896, -0.017854, 0.111371, -0.048444, 0.018447, -0.097055, -0.163169, 0.034879, -0.011488, 0.016612, 0.366052, 0.156787, 0.433566, -0.181197, 0.159519, -0.08879, 0.438845, -0.214418, 0.142349, -0.233301, -0.247627, -0.219784, 0.033033, -0.26455, -0.353587, 0.313808, -0.127381], [0.260081, 0.100765, -0.031626, 0.134412, 0.249179, 0.161262, 0.060743, -0.054556, 0.059708, -0.306128, -0.217186, -0.184272, -0.161969, -0.018256, 0.387883, 0.009885, -0.146429, 0.145061, 0.111681, -0.17687, 0.001641, -0.245989, 0.003445, 0.136867, -0.197041, -0.260606, 0.015223, 0.327846, -0.093592, -0.390815, -0.196692, 0.144433], [0.129501, -0.193386, -0.031829, 0.012389, 0.23026, 0.088475, 0.025799, -0.020331, -0.014203, 0.34005, -0.033153, 0.433685, -0.084945, 0.117079, -0.1047, 0.096515, 0.172692, -0.146834, 0.052601, -0.391812, -0.195574, -0.326418, -0.418376, -0.097912, -0.25538, 0.155057, -0.000307, -0.067272, -0.256114, 0.142565, -0.283351, -0.138592]], "b": [-0.060365, -0.005553, -0.042618, 0.092305, 0.035891, 0.096404, 0.103269, 0.005857, 0.033589, 0.012263, -0.022185, -0.015097, -0.002208, 0.008077, 0.118882, 0.008549, 0.034359, -0.012945, 0.071343, -0.000899, -0.010538, 0.01368, 0.003058, 0.10141, -0.047555, -0.03679, 0.005733, 0.127232, -0.004543, -0.013756, -0.053501, 0.015296]}, {"W": [[-0.36888, 0.130381, -0.254164, 0.047218, 0.079963, 0.254634, 0.150287, -0.223688, -0.346716, -0.228975, -0.302645, -0.231338, -0.126645, 0.164946, -0.135813, -0.125209, 0.218809, 0.123252, -0.001812, -0.490463, 0.025723, -0.164564, -0.243618, -0.272627], [-0.160676, 0.122468, 0.12708, -0.111428, 0.296524, 0.115895, -0.170577, -0.142738, 0.005198, 0.002073, -0.32138, -0.013716, -0.152723, 0.059066, 0.018141, -0.216978, -0.180012, 0.044667, 0.073609, 0.438886, -0.569522, -0.550363, -0.334682, 0.207594], [-0.147417, 0.156212, 0.076445, 0.166827, 0.353623, -0.093774, -0.009155, 0.188437, -0.199224, -0.338299, 0.43637, -0.004711, -0.259003, -0.288774, -0.225748, -0.279485, -0.413921, -0.248606, -0.332159, 0.064565, -0.017822, 0.304577, 0.099031, -0.234748], [0.526886, -0.244303, -0.078061, -0.387313, 0.343701, -0.081386, -0.113017, -0.218475, -0.442256, -0.475666, -0.312538, -0.135699, 0.061384, 0.397047, -0.140309, -0.056093, -0.304019, 0.057111, 0.190412, -0.205671, 0.154072, 0.049829, 0.061115, -0.087599], [-0.018793, -0.435976, 0.063057, -0.643424, -0.18603, 0.01127, -0.115086, 0.009845, -0.311373, 0.40272, 0.151165, 0.045885, 0.052106, -0.205526, 0.15181, -0.015092, 0.407309, -0.259512, -0.638426, -0.223132, -0.43232, 0.136712, -0.35701, -0.279464], [-0.142394, -0.404547, 0.199508, -0.828736, -0.217011, -0.276519, -0.439549, 0.076297, -0.01696, -0.135913, 0.073, 0.026585, -0.613296, -0.426941, -0.491953, -0.451555, 0.142222, -0.132506, 0.198787, -0.315507, -0.251481, 0.047858, 0.066501, -0.343147], [0.208693, -0.13915, -0.224656, -0.137125, -0.319235, -0.215028, -0.1806, -0.221279, 0.390012, 0.091191, 0.103943, -0.301805, 0.21745, -0.221813, 0.093321, -0.395369, 0.335109, 0.129156, 0.075341, 0.12783, -0.276003, -0.404496, -0.086531, -0.1997], [-0.25321, -0.094706, -0.189544, -0.178976, 0.589217, -0.434502, -0.072063, -0.073355, -0.059625, 0.312233, -0.230994, -0.120831, -0.483151, -0.629379, -0.11176, 0.170254, -0.096198, -0.173152, -0.259841, 0.311493, 0.164521, -0.243262, -0.099262, 0.34194], [-0.351527, -0.079034, -0.319721, 0.068182, 0.17258, -0.022482, 0.121468, -0.26229, -0.067868, -0.460138, 0.354219, 0.121734, -0.276163, 0.467287, 0.333925, 0.015181, -0.329001, -0.419265, -0.598775, -0.474168, 0.181927, -0.276102, 0.163241, -0.178015], [0.063178, 0.240522, -0.644917, 0.047113, -0.297808, -0.336713, -0.228536, 0.087883, -0.452075, -0.203471, 0.025858, -0.023338, -0.241738, 0.012254, -0.272398, -0.327271, -0.04026, -0.000464, -0.19345, 0.187885, -0.414977, -0.441531, 0.180434, 0.340708], [0.039645, 0.128978, 0.06304, -0.146759, 0.11724, -0.060637, 0.201312, -0.148221, -0.409836, -0.155035, 0.296362, -0.241402, -0.125451, -0.238846, 0.145052, 0.101081, -0.315997, 0.08648, -0.092043, 0.46076, -0.629071, -0.196558, -0.229241, -0.167034], [0.386416, -0.05718, -0.119829, 0.246479, -0.203355, 0.225366, 0.413336, -0.334758, 0.286308, -0.179922, -0.221101, 0.06513, -0.01715, 0.268378, -0.250121, -0.244877, 0.629429, -0.030156, -0.017622, -0.189843, -0.345838, -0.085765, -0.262385, 0.315075], [-0.18758, 0.014142, 0.181483, -0.402991, 0.074325, -0.272375, 0.11052, -0.203635, -0.369642, 0.418504, -0.040628, -0.507337, 0.239685, -0.794825, -0.066847, 0.49014, -0.313071, -0.074442, -0.384788, -0.466521, 0.147828, 0.248775, 0.057931, -0.271325], [0.097661, -0.392644, -0.360686, -0.476612, -0.382195, 0.019583, -0.026516, -0.555848, 0.229074, -0.105677, -0.051613, 0.370023, 0.385171, 0.076458, -0.114314, -0.015013, -0.43794, -0.838075, 0.378381, 0.302822, 0.262674, -0.127657, 0.132181, 0.405646], [-0.336004, 0.036807, 0.329492, 0.014143, -0.330684, -0.481756, 0.197717, -0.033241, -0.234161, -0.229606, -0.65835, -0.151669, 0.324467, 0.224699, 0.185392, -0.215981, 0.027624, -0.122692, 0.134798, 0.031028, 0.166368, -0.641593, -0.025913, 0.239658], [0.354416, -0.065792, -0.36639, 0.129416, 0.348976, -0.531091, 0.465121, -0.400004, -0.0903, -0.532308, -0.192535, 0.161012, 0.05291, -0.049492, 0.13534, 0.097211, 0.337549, -0.565356, 0.123278, 0.236992, 0.213265, -0.139723, 0.016517, -0.018265], [-0.250998, -0.166186, 0.072331, -0.158819, -0.053434, 0.026605, 0.028207, -0.138478, -0.037867, 0.144456, -0.379742, -0.233698, 0.252271, -0.105022, 0.354062, 0.007176, -0.140075, -0.026025, -0.21118, -0.142302, 0.145576, -0.236689, 0.016536, -0.16356], [-0.175011, -0.557635, 0.538772, -0.060721, 0.060081, -0.091474, -0.355136, -0.326042, -0.263861, 0.167963, -0.711112, 0.208457, 0.254613, 0.068894, -0.70802, -0.143917, -0.265784, 0.113076, -0.787149, -0.171691, -0.660639, 0.178598, -0.624243, -0.65272], [0.256023, 0.13047, 0.052532, -0.319582, 0.00591, 0.191753, -0.507301, -0.334718, 0.274122, 0.482736, -0.429738, -0.272836, -0.216874, -0.300805, -0.008266, -0.287411, 0.036133, 0.25841, 0.356802, -0.043517, 0.111599, -0.566247, -0.111687, 0.014334], [-0.576543, -0.274006, 0.016393, 0.170271, 0.311017, 0.27461, 0.153206, -0.622715, 0.192743, -0.159881, 0.13353, -0.346273, -0.129296, -0.021031, 0.292306, 0.043725, -0.421162, -0.332899, -0.36481, 0.039339, -0.074827, -0.371845, 0.04698, -0.267405], [-0.232755, -0.336669, -0.185918, -0.08242, -0.204039, 0.210214, 0.405233, -0.083979, -0.060925, -0.348285, 0.166389, -0.761493, -0.607497, -0.388142, -0.533723, 0.34868, -0.125912, 0.115345, 0.499847, 0.348043, -0.11047, -0.367078, -0.093107, -0.212943], [0.031058, 0.206663, 0.048489, 0.250249, -0.214384, 0.397738, 0.016555, 0.104778, -0.257685, -0.394056, 0.078362, -0.147516, -0.304416, -0.242954, -0.008767, 0.468181, -0.236811, -0.202595, -0.487095, -0.47254, -0.13226, -0.000796, 0.238347, -0.008419], [-0.073499, -0.35133, 0.21362, -0.236806, -0.040973, -0.456363, -0.254238, 0.176736, -0.013011, -0.26273, -0.679452, -0.598405, -0.134039, 0.031001, 0.468043, 0.63021, 0.195311, -0.1177, -0.26839, -0.420122, 0.042309, -0.392858, -0.199028, -0.050211], [0.265845, -0.173041, -0.103016, 0.08729, 0.463034, -0.088997, -0.52453, 0.045147, 0.143136, -0.258653, 0.036806, -0.01504, 0.146445, -0.046078, 0.042522, 0.124318, -0.427146, -0.013828, 0.220847, -0.306129, 0.058147, 0.177626, 0.537991, -0.244284], [-0.433588, 0.284216, 0.063779, -0.367029, 0.060833, -0.097968, -0.288, -0.141418, 0.28715, 0.228118, -0.009835, -0.052426, -0.196724, 0.374221, 0.112441, -0.019058, -0.04074, 0.02643, -0.230177, 0.374968, 0.138175, -0.015395, 0.507288, -0.697934], [-0.408441, -0.103838, -0.14165, 0.16412, -0.061044, 0.570857, 0.091182, 0.381401, 0.242727, 0.258879, -0.188032, -0.676088, -0.063606, -0.585555, -0.396462, 0.00083, 0.11906, -0.046102, -0.153237, -0.144371, -0.016116, 0.108037, -0.228794, -0.307501], [0.001698, -0.016639, -0.234669, -0.014081, 0.064359, 0.021542, -0.211566, 0.052626, 0.210849, -0.367189, -0.039383, 0.049779, 0.292303, -0.242039, -0.330965, 0.097549, -0.289391, -0.637372, -0.285155, -0.300464, -0.318298, -0.290696, 0.232365, 0.374812], [0.492852, -0.08201, 0.16694, 0.194925, 0.532673, -0.049971, -0.106178, -0.186887, -0.335624, 0.419457, -0.214328, 0.033212, -0.097761, -0.012677, 0.265779, 0.083198, -0.399568, -0.494814, 0.222754, -0.076637, -0.120074, -0.228137, -0.434644, 0.007751], [-0.17339, -0.227215, 0.080995, -0.236653, -0.217062, -0.130868, -0.085933, 0.144499, 0.08416, -0.233407, 0.771286, -0.040016, -0.537416, -0.140792, -0.427415, -0.188769, -0.521288, -0.314404, -0.174413, -0.34678, -0.001157, 0.175209, -0.324124, -0.081497], [-0.079679, 0.198046, -0.261316, 0.043603, 0.062008, 0.10558, 0.288376, 0.126928, -0.54112, -0.134975, 0.119935, -0.373952, -0.096349, -0.539085, 0.503797, 0.017298, -0.456115, 0.294206, 0.138504, -0.107715, -0.106462, -0.434737, -0.254797, -0.063367], [-0.031534, -0.118091, -0.135513, 0.195793, -0.093401, 0.256418, 0.021314, 0.023762, -0.145714, 0.073722, 0.927279, -0.14594, -0.042149, -0.272046, 0.018217, 0.214149, 0.4121, -0.094264, 0.177315, -0.088523, 0.008444, 0.016389, 0.251234, -0.130984], [-0.163227, 0.406681, -0.160351, -0.572767, 0.047125, -0.030409, -0.405066, -0.109109, 0.435692, 0.648447, 0.08999, -0.721252, -0.062148, -0.332455, 0.738961, 0.093741, -0.59342, 0.253979, 0.20517, 0.404344, 0.383733, 0.416403, -0.43699, -0.12333]], "b": [0.140346, -0.021162, 0.156486, 0.098957, -0.054566, -0.11445, -0.135622, -0.063209, 0.064318, -0.099257, 0.065111, 0.060743, 0.062263, -0.02602, 0.072061, -0.080133, -0.050507, -0.061645, 0.019475, -0.117366, -0.011814, -0.13966, 0.008981, -0.101739]}], "input_dim": 60, "output_dim": 24}, "temperature": 1.15}, "next_chord_model": {"context": 3, "emb_dim": 16, "vocab": ["0:0", "5:0", "7:0", "7:2", "10:0", "0:1", "9:1", "2:1", "8:2", "8:0", "3:1", "1:2", "1:0", "5:1", "3:0", "0:2", "10:2", "1:1", "2:2", "5:2", "4:1", "1:3", "7:1", "6:2", "2:4", "2:0", "3:2", "9:2", "9:4", "0:4", "7:8", "6:1", "10:1", "4:2", "11:2", "4:4", "0:3", "9:0", "6:0", "5:4", "8:1", "4:0", "7:4", "5:3", "11:1", "3:5", "8:3", "10:8"], "unk_id": 48, "token_format": "relative_root(0..11 semitones above tonic):quality_family_index(0=maj,1=min,2=dom7,3=maj7,4=min7,5=m7b5,6=dim,7=aug,8=sus)", "emb": [[0.081354, 0.132553, 0.187331, -0.085146, 0.29021, -0.159539, 0.231297, 0.211108, -0.331413, -0.214261, -0.31626, 0.11236, 0.371942, -0.28907, 0.318166, 0.194708], [0.069639, 0.43481, 0.014693, -0.181948, 0.000635, -0.326952, -0.612001, -0.013714, -0.21462, 0.567657, -0.106335, 0.430591, -0.098269, 0.005226, 0.103505, 0.064743], [-0.214438, 0.144806, -0.313623, -0.5113, -0.149481, -0.170429, 0.455997, 0.317818, -0.006526, -0.048123, -0.11095, -0.048377, -0.652597, -0.140824, 0.142127, 0.055775], [-0.086318, -0.297963, -0.489466, -0.340979, 0.314066, -0.08718, -0.525161, 0.345003, -0.019564, -0.367156, 0.150642, 0.175524, 0.008548, 0.146426, 0.180103, -0.672424], [-0.043288, 0.0225, 0.137855, -0.167417, 0.242089, 0.002391, -0.522659, 0.631761, 0.22587, -0.424542, 0.400035, 0.023538, -0.20657, 0.046035, -0.294203, 0.46252], [0.069098, 0.77987, -0.219995, 0.108207, 0.009188, 0.210902, 0.180667, 0.014111, -0.265632, -0.181895, 0.318173, -0.0151, 0.732165, 0.141815, -0.57222, 0.318474], [0.316152, 0.050214, 0.432419, -0.454284, 0.089243, -0.273097, 0.158426, -0.4861, 0.011122, -0.559307, -0.447236, 0.072101, -0.118868, 0.418098, 0.120225, 0.159223], [0.187923, -0.013785, 0.579262, -0.398143, -0.625339, 0.38809, -0.209787, 0.215364, -0.182365, 0.135979, -0.116323, 0.085382, -0.034513, -0.390779, 0.20843, -0.147747], [-0.078116, -0.23803, 0.209006, 0.728705, 0.057684, 0.054099, 0.113946, 0.388106, -0.251447, 0.346342, 0.147333, -0.448694, 0.273195, 0.137327, -0.304797, -0.436892], [-0.551579, 0.124756, 0.06376, 0.051201, 0.132978, 0.288287, 0.262642, 0.617934, -0.49222, 0.263712, -0.250969, -0.31765, -0.314492, 0.000516, -0.690115, 0.017256], [-0.183403, -0.138627, -0.100321, 0.05822, -0.471893, -0.330714, -0.100818, -0.667887, -0.53838, 0.161258, -0.148265, 0.261098, -0.029151, 0.265754, -0.316173, -0.649518], [-0.476702, -0.471607, -0.365731, -0.55251, 0.087944, 0.401306, 0.187054, -0.154111, 0.284589, 0.181476, 0.666073, 0.065509, 0.072788, 0.122385, 0.040109, -0.3349], [-0.730038, 0.29025, -0.150692, 0.158587, -0.332329, 0.227441, -0.06612, -0.13898, -0.18833, -0.128413, -0.407214, -0.443037, -0.146885, 0.380153, -0.022143, -0.168335], [-0.190977, 0.756318, 0.268199, -0.377415, -0.234945, -0.246679, -0.159333, 0.139191, 0.420165, 0.007464, 0.600354, -0.065931, 0.201704, 0.523623, 0.295637, -0.317646], [-0.384438, 0.475806, -0.225903, 0.180948, -0.201366, -0.522114, -0.091002, 0.650978, 0.701818, -0.143636, -0.093018, -0.465073, 0.29676, -0.005259, -0.232299, 0.315186], [0.035594, -0.041823, -0.364971, 0.181455, 0.098182, -0.327762, -0.347283, -0.266921, 0.060229, -0.388927, -0.050382, -1.078997, 0.291334, -0.563673, 0.347726, -0.01524], [-0.446513, -0.179328, 0.384088, 0.450564, -0.381814, 0.227129, -0.20135, -0.197797, -0.065872, -0.30231, 0.425228, 0.095727, 0.058412, -0.604089, 0.136857, -0.389016], [-0.164837, -0.313897, -0.275349, 0.199334, 0.363442, 0.450081, -0.229745, -0.159402, -0.284395, 0.303385, 0.31021, -0.232283, -0.11199, 0.780179, 0.85378, 0.198374], [0.402027, 0.020491, 0.727842, 0.354504, -0.089185, -0.011317, 0.061333, -0.13257, -0.132393, 0.505821, -0.292137, -0.177766, 0.151046, -0.367213, 0.126491, -0.524884], [-0.378927, 0.466332, 0.273428, 0.039216, 0.445863, 0.534856, -0.145856, -0.153957, 0.742431, -0.070599, -0.198398, 0.192695, -0.48562, 0.429162, -0.366417, -0.789267], [0.067485, -0.027419, -0.302351, 0.083764, -0.840764, -0.049483, -0.079758, 0.097214, -0.725959, -0.498305, 0.093306, -0.059741, -0.034186, -0.068462, 0.52474, 0.284261], [-0.248358, 0.06434, 0.208235, -0.10131, -0.163878, -0.360668, -0.222232, -0.11757, 0.216839, 0.018064, 0.268061, -0.365918, 0.051865, 0.172783, -0.078532, -0.374448], [0.009623, -0.096101, -0.393844, -0.31709, -0.554714, 0.269381, -0.443634, -0.062116, 0.692132, -0.371724, -0.027486, 0.0459, 0.008206, -0.564377, -0.20271, 0.443443], [0.350699, -0.223329, -0.106866, 0.060411, -0.34718, -0.278532, 0.647381, 0.020749, 0.078252, 0.052823, 0.380237, -0.412667, 0.616292, 0.258701, -0.043813, -0.275412], [0.852873, -0.078303, 0.244629, 0.123248, 0.084033, -0.48308, -0.180094, 0.057746, 0.170987, 0.381215, 0.247553, -0.179126, -0.512081, -0.706255, 0.162435, 0.092392], [0.226532, -0.212088, 0.358026, 0.087009, -0.174981, -0.46911, 0.446457, 0.311806, 0.41202, 0.30307, -0.183881, 0.255735, -0.090392, 0.696931, -0.12769, 0.563885], [-0.458326, -0.178401, 0.085147, 0.246495, -0.209467, 0.089543, -0.609574, -0.441596, -0.526502, 0.350263, 0.089208, 0.001373, -0.219721, 0.293303, 0.070211, -0.414616], [0.177475, -0.02327, 0.039833, 0.232018, 0.367968, 0.162763, 0.053927, -0.681756, -0.630485, -0.176354, 0.153325, 0.219903, -0.562107, 0.34923, 0.382673, -0.328632], [0.753109, -0.245341, 0.008152, -0.051679, 0.604464, 0.616756, 0.112488, -0.307731, 0.149291, -0.058093, -0.261849, 0.06063, -0.103771, -0.165271, -0.161581, 0.502074], [-0.645798, -0.337065, -0.10864, 0.580901, 0.616765, -0.414043, 0.517448, 0.232628, -0.013853, -0.09348, 0.346542, 0.4039, 0.486848, -0.479627, -0.545819, 0.142191], [0.582317, -0.223327, -0.271733, -0.03487, 0.316491, -0.000248, -0.206004, 0.21642, -0.0505, 0.02552, -0.175749, 0.473324, -0.1225, 0.02041, -0.313367, 0.214045], [0.555735, -0.412941, 0.078181, -0.12402, -0.222823, -0.00224, 0.335423, -0.584266, -0.103707, -0.058558, 0.217717, -0.410086, 0.481793, 0.328861, -0.060732, -0.038645], [-0.453832, -0.02424, 0.247819, 0.261944, -0.207779, -0.113972, -0.365338, -0.479403, 0.269929, -0.45561, 0.374322, 0.030862, -0.036035, -0.120521, 0.032118, 0.067978], [-0.378417, -0.112304, -0.185784, 0.424487, -0.039608, 0.138589, 0.593459, -0.071031, -0.386791, -0.200241, 0.311006, 0.277786, -0.00806, -0.215051, 0.514706, -0.055809], [-0.109196, -0.194723, 0.1833, -0.098632, 0.096214, 0.218616, 0.176175, -0.039655, 0.42768, 0.285471, -0.403886, 0.014096, 0.478582, 0.499605, 0.139245, -0.584418], [0.493907, -0.906985, 0.158269, 0.511066, 0.196695, -0.21266, 0.191739, -0.092138, -0.823336, -0.684252, -0.301696, 0.189139, -0.642913, 0.101986, 0.050453, 0.283487], [0.707823, -0.183512, -0.590588, 0.588433, -0.38525, 0.161338, -0.090615, -0.168902, 0.237051, -0.230334, -0.093845, 0.285657, -0.05668, -0.387115, 0.459706, -0.1595], [-0.017084, -0.339099, 0.059361, -1.1e-05, 0.26413, -0.096263, 0.345451, -0.305968, 0.049429, 0.157692, -0.113833, 0.052587, -0.349902, 0.191258, 0.55845, 0.676862], [-0.264246, -0.364225, -1.073938, 0.485163, -0.565404, -0.22507, -0.143201, -0.170319, -0.104646, -0.133114, -0.042152, -0.239877, 0.167162, 0.091773, -0.439015, 0.435289], [-0.384487, 0.22166, -0.138782, -0.001014, 0.229213, -0.159806, 0.334369, -0.261557, 0.55126, 0.151061, 0.37626, -0.030058, 0.039001, -0.304357, -0.233206, 0.229751], [0.310151, -0.019139, 0.121308, 0.632231, -0.47389, 0.081545, -0.035772, -0.238489, 0.592634, 0.862427, -0.409195, -0.449265, -0.003743, 0.797138, 0.036113, 0.266857], [-0.715551, -0.369181, 0.176944, -0.018888, 0.031844, -0.2794, 0.522872, 0.198585, -0.26874, 0.057395, 0.19799, 0.05455, -0.014162, 0.004933, 0.183469, 0.344675], [-0.414714, -0.144454, 0.051432, 0.079574, 0.767307, 0.314657, -0.05962, 0.26884, 0.77055, 0.117306, 0.289756, -0.098829, 0.35351, -0.668519, 0.190382, 0.42457], [0.467932, -0.38073, 0.249112, 0.20462, 0.1385, -0.249372, 0.3051, -0.232615, 0.579203, -0.074171, 0.074956, 0.147199, -0.057333, -0.267894, 0.124604, -0.186811], [-0.507481, -0.245074, 0.279285, -0.303359, -0.485066, 0.209911, -0.025801, 0.241125, 0.625405, 0.227703, -0.262209, 0.22479, -0.273499, 0.314112, 0.377716, 0.253787], [0.030207, -0.638364, -0.512747, 0.366422, 0.041353, -0.212072, -0.681758, -0.480301, -0.43975, 0.855906, 0.10549, -0.049868, -0.259149, -0.140794, -0.103443, -0.227266], [0.459075, 0.265285, 0.253463, -0.050462, 0.052751, 0.949055, 0.228145, -0.107958, -0.331834, -0.156409, 0.010956, -0.609971, 0.632198, 0.017142, -0.407642, -0.042727], [-0.074081, 0.171256, -0.492901, 0.454567, 0.584622, -0.100554, -0.501252, 0.353779, 0.745935, 0.320607, 0.691033, 0.05946, -0.044121, -0.362158, -0.339592, 0.109571], [-0.065309, -0.128894, 0.045736, 0.053877, 0.0043, -0.11951, -0.04611, 0.009157, -0.01476, -0.017433, 0.03927, 0.113869, 0.123651, 0.128178, 0.029878, -0.107304]], "mlp": {"activation": "relu", "layers": [{"W": [[0.108299, 0.313667, 0.162119, 0.160136, -0.326553, -0.302853, -0.136784, 0.067597, -0.397578, -0.201002, -0.330275, -0.39428, 0.392722, -0.137154, 0.380275, -0.257605, -0.067331, 0.148591, 0.046988, -0.270132, -0.045151, 0.001428, -0.382211, -0.339885, -0.242439, 0.631734, -0.197476, 0.681324, -0.093897, -0.056, 0.062983, -0.105711, -0.283881, 0.23509, -0.280328, -0.289378, -0.111982, -0.217182, 0.332712, 0.181225, 0.230187, -0.074669, -0.191911, -0.118489, -0.503883, -0.125242, 0.355365, 0.278952, -0.175591, -0.1966, -0.023461, -0.416903, -0.178544, -0.270175, -0.550169, 0.476796, -0.045637, -0.336376, 0.214194, -0.191548, -0.471695, 0.040283, 0.2639, -0.342556], [0.379542, 0.026911, -0.149774, 0.107802, 0.115738, 0.259223, -0.347096, 0.534623, 0.425084, -0.167449, 0.318151, -0.246105, -0.279526, 0.148961, -0.346413, 0.159093, -0.128191, 0.223004, -0.263897, -0.184904, -0.126381, 0.153806, 0.03033, 0.463176, -0.459722, -0.071856, 0.196555, 0.56155, 0.562193, -0.141315, -0.1677, 0.031157, 0.369476, 0.315104, 0.642259, -0.267966, -0.30053, 0.222961, -0.033197, -0.113204, -0.528843, -0.061141, 0.171214, -0.720158, 0.206279, 0.37413, -0.201095, 0.245613, -0.40799, -0.095214, 0.126384, 0.257061, -0.045136, 0.455906, 0.209033, 0.071659, 0.094484, -0.225281, 0.453765, 0.040513, 0.324443, -0.291557, 0.033823, -0.401873], [-0.108349, 0.175791, -0.04761, 0.247734, -0.03788, -0.008627, -0.212061, 0.096683, -0.06043, 0.35189, 0.303772, 0.053559, 0.192719, 0.262924, 0.064569, -0.144897, -0.052501, -0.145537, 0.346408, 0.283525, -0.419692, 0.229515, 0.454648, 0.139654, -0.146685, 0.259294, 0.306145, -0.725481, 0.107317, -0.386549, -0.257984, 0.057672, -0.167879, 0.02703, 0.212426, 0.239969, 0.138855, -0.60753, -0.418851, -0.400193, -0.837311, -0.035887, -0.498301, 0.308896, -0.128007, -0.437198, 0.04676, 0.099821, 0.045163, -0.198356, -0.128505, -0.34411, -0.027851, 0.431279, 0.0393, 0.175391, 0.429941, -0.035226, -0.001117, 0.263712, -0.108877, -0.004569, -0.302545, 0.107879], [0.019328, -0.185929, -0.191274, 0.039013, 0.174263, 0.064864, 0.277614, 0.064535, -0.226372, -0.050244, -0.162383, -0.168137, 0.121513, -0.238707, 0.195662, 0.115267, -0.56845, 0.377494, -0.353651, 0.40515, 0.196357, -0.183866, -0.072124, 0.13673, 0.133332, -0.606562, -0.032927, -0.089964, -0.132822, 0.337589, 0.164146, -0.362436, -0.370834, 0.068425, -0.181949, 0.133035, -0.20792, -0.141972, -0.419863, 0.302805, 0.380496, 0.109367, 0.154945, 0.032301, -0.180873, -0.097884, -0.288418, -0.032649, -0.184693, -0.098866, -0.332621, 0.044338, -0.337203, -0.456708, -0.371401, -0.053002, -0.040942, -0.014888, -0.347795, -0.307143, -0.06218, 0.185262, 0.131597, -0.060754], [-0.17148, 0.020785, 0.112183, 0.242412, -0.822836, 0.171125, 0.309006, 0.30016, -0.407243, 0.013693, 0.116121, 0.006603, 0.078595, -0.625119, 0.190159, -0.247409, -0.439472, 0.17922, -0.533078, -0.512091, -0.060197, 0.032578, 0.35854, 0.336383, 0.132724, 0.243355, 0.314262, -0.640636, -0.279699, 0.668804, 0.183583, -0.011827, 0.257474, 0.363006, 0.008472, -0.297653, 0.261277, -0.231165, -0.32719, 0.426758, 0.018222, 0.223036, -0.637535, -0.290603, -0.239002, -0.246553, -0.153853, 0.008683, -0.301324, 0.43809, 0.354305, -0.149722, 0.091297, 0.109708, 0.30231, -0.11768, 0.148802, -0.068005, -0.016576, -0.053187, -0.607514, 0.489869, 0.132056, -0.340004], [-0.04771, -0.101431, -0.223572, 0.078093, 0.138534, 0.12754, 0.422034, -0.237615, -0.070909, -0.357194, 0.360499, -0.503795, -0.126347, 0.042548, 0.449134, 0.077965, 0.23128, 0.313906, 0.225202, -0.38604, 0.157958, -0.088169, -0.201186, -0.270351, -0.354086, -0.127252, -0.412366, -0.478199, 0.063044, 0.2657, 0.324394, 0.301642, 0.505872, -0.154538, -0.099023, -0.414291, -0.210628, -0.04372, -0.292719, -0.400828, 0.436212, 0.067531, -0.134942, 0.174338, 0.268724, -0.206733, 0.272865, -0.06648, 0.072862, 0.273475, 0.090119, -0.246123, 0.238355, -0.542792, 0.309582, -0.03156, -0.716122, -0.089135, -0.246648, 0.021081, 0.069337, 0.067994, -0.017025, 0.426864], [0.177617, -0.182, 0.164968, -0.047332, 0.048893, -0.265875, 0.421905, 0.459257, -0.103891, 0.53213, 0.433413, -0.62544, -0.04776, -0.459032, 0.290647, -0.130327, -0.054093, -0.260828, 0.390764, 0.171185, 0.531684, 0.369568, -0.282055, 0.030937, 0.487359, 0.087545, 0.43764, -0.166933, 0.223971, 0.148477, 0.311742, 0.26938, -0.332806, -0.073246, 0.000752, 0.017459, -0.657796, -0.312356, -0.721438, -0.239297, -0.127096, 0.575521, -0.449952, -0.221994, -0.320731, -0.335998, -0.161387, 0.051974, 0.647026, 0.450631, -0.010001, 0.117535, -0.108181, 0.461043, -0.007255, -0.281298, 0.161627, -0.344075, 0.290895, 0.020788, -0.285537, 0.230833, -0.031343, -0.229377], [0.220424, -0.301024, -0.101538, 0.180879, 0.546552, 0.425491, 0.265393, 0.203437, 0.146638, 0.644129, -0.385976, -0.324003, 0.002959, -0.083161, -0.445672, 0.166084, -0.104806, 0.223995, -0.235704, 0.418497, 0.194396, -0.345855, 0.10088, 0.050213, 0.201206, -0.285544, -0.203324, 0.287322, 0.231499, -0.031825, -0.05427, 0.223387, 0.203568, 0.067355, -0.078973, -0.226184, 0.422445, 0.031786, -0.22922, 0.568442, 0.305483, 0.130796, -0.331846, 0.027624, 0.012894, 0.259397, 0.142825, 0.25144, 0.251105, 0.24122, 0.335403, 0.022875, 0.474214, 0.44465, 0.373444, 0.280475, -0.364384, 0.069486, 0.13986, 0.162958, 0.144531, 0.057132, -0.084315, -0.023778], [-0.468216, -0.070473, 0.255235, -0.299334, -0.457524, 0.219469, 0.250746, -0.387686, 0.098885, 0.015885, -0.005462, 0.172834, -0.082887, 0.427421, 0.317312, 0.415564, -0.421172, -0.208606, -0.287192, 0.462755, 0.059165, -0.250123, 0.146939, -0.474454, -0.385587, 0.040736, -0.260392, 0.12472, -0.24046, -0.508042, -0.187605, -0.367725, 0.110115, 0.249193, -0.101822, -0.275966, -0.332727, 0.094061, 0.135755, 0.096659, 0.313628, 0.499733, 0.170966, -0.325381, 0.747637, -0.114644, -0.103575, -0.010144, -0.061568, -0.450067, 0.344001, 0.000448, 0.19482, 0.413585, -0.153675, -0.158358, -0.152295, -0.198023, -0.015823, 0.111613, -0.107878, 0.104781, 0.184515, -0.047863], [-0.356878, -0.21664, -0.444652, -0.008389, -0.417384, 0.238471, -0.131758, -0.004559, 0.048298, -0.281434, -0.949781, 0.237859, -0.203917, 0.248601, -0.109859, 0.251786, -0.354824, -0.158948, -0.182637, 0.432932, -0.222661, -0.383406, -0.111426, 0.395333, 0.027651, 0.222599, -0.318813, 0.588906, 0.141587, -0.294409, 0.070312, -0.067849, 0.298174, 0.051446, -0.386924, -0.111506, 0.299348, -0.03739, -0.095883, -0.189518, -0.16116, 0.060764, 0.226241, -0.067299, 0.239155, -0.005036, -0.105503, 0.157594, -0.409046, -0.01636, -0.143286, 0.065804, 0.226501, -0.134777, 0.490802, -0.00099, 0.292053, 0.001392, -0.105694, -0.246457, 0.107815, -0.701187, 0.371759, 0.144213], [-0.335993, -0.838871, -0.384857, -0.053846, -0.181752, -0.127541, -0.033778, -0.247082, -0.22261, -0.091961, 0.325504, 0.257939, 0.256989, 0.446033, 0.349804, 0.042582, -0.262026, -0.201344, 0.228532, 0.015868, 0.479593, -0.272589, -0.100627, 0.292453, -0.535567, -0.002712, -0.244193, -0.086972, 0.040905, -0.08228, -0.326191, 0.079872, -0.314134, -0.319169, 0.027269, -0.175457, 0.421815, 0.011716, 0.350194, 0.201577, 0.199736, 0.669205, 0.040201, 0.153209, 0.363121, -0.102048, -0.050256, 0.29352, -0.136715, 0.415593, 0.034935, -0.178214, 0.410475, -0.162451, -0.05787, -0.211473, -0.190659, -0.191591, 0.160436, 0.033893, 0.3044, -0.02091, -0.290016, -0.451894], [0.00151, 0.168428, 0.335051, 0.024711, -0.166388, -0.306877, -0.187875, 0.566314, 0.516355, 0.124311, -0.01941, 0.475829, 0.296957, 0.0333, -0.014348, 0.123382, 0.051877, 0.175383, -0.205525, -0.238372, 0.016471, -0.335508, -0.081709, -0.229898, -0.810237, 0.423746, 0.094108, -0.046405, 0.140589, -0.27959, 0.253543, -0.224207, -0.168979, 0.058218, 0.173874, 0.081233, 0.234856, -0.157605, 0.151106, 0.136379, -0.382413, 0.301409, -0.232213, 0.073396, 0.131269, -0.171839, 0.173616, -0.223252, -0.041128, 0.250094, 0.049024, 0.35155, 0.364848, -0.139072, 0.02676, 0.381142, 0.091851, 0.609587, 0.326474, 0.167739, -0.404287, -0.290257, 0.200725, -0.525087], [-0.307476, 0.119385, 0.188639, -0.422359, -0.017694, -0.118618, -0.175189, 0.316199, -0.244063, -0.191127, 0.25757, 0.458416, 0.042918, -0.179061, 0.074641, -0.134198, 0.141556, 0.207165, -0.195089, 0.055698, -0.188267, 0.309175, 0.178239, 0.49934, -0.008125, -0.248375, -0.014833, 0.086441, 0.265349, 0.527352, 0.432765, 0.125746, -0.437035, -0.122579, -0.346966, -0.44199, -0.130242, 0.493984, 0.156941, 0.190902, 0.061945, 0.163192, -0.204918, 0.256984, 0.014699, 0.099703, -0.163549, 0.09055, -0.384337, -0.021075, -0.027173, -0.47507, 0.337789, 0.120363, -0.35121, -0.073969, -0.331851, 0.460173, 0.306327, -0.290316, 0.137291, 0.40004, -0.703573, -0.22428], [0.330207, -0.222038, -0.023344, -0.083988, -0.167152, -0.554438, -0.342116, -0.221125, 0.098081, -0.244173, 0.09923, 0.47914, -0.042314, 0.370422, 0.080671, 0.351519, 0.271822, -0.192342, 0.469772, 0.091532, 0.411914, -0.01764, -0.122898, 0.129518, -0.450061, 0.022195, -0.005315, -0.186455, 0.26275, 0.231738, 0.508257, 0.003234, 0.182712, -0.011272, 0.037459, 0.111174, 0.035712, 0.207505, 0.338239, -0.305578, -0.544573, -0.221082, -0.128545, -0.077934, -0.212386, 0.251193, 0.202311, -0.190673, -0.311118, 0.140834, 0.068696, 0.40119, -0.124014, 0.589019, -0.017615, -0.147808, -0.231643, -0.605574, 0.268728, 0.267349, 0.383818, -0.486121, -0.00531, 0.376984], [0.238304, 0.284664, 0.480316, 0.105445, -0.503147, 0.154023, -0.440687, -0.068385, 0.133855, 0.062637, -0.431723, 0.037179, 0.201691, 0.172691, 0.080856, -0.450127, 0.822671, 0.250414, 0.365177, -0.339938, -0.550014, 0.056797, 0.340086, -0.285067, 0.476071, 0.399509, -0.265076, 0.17865, 0.192559, 0.317263, 0.273296, -0.251244, 0.073801, -0.077221, 0.306269, 0.514831, -0.02001, 0.05296, 0.155114, 0.118017, -0.132027, -0.226509, -0.195433, 0.594737, 0.426375, 0.307599, -0.310798, 0.294554, -0.132472, 0.093646, 0.065194, -0.002895, -0.761791, -0.242194, -0.307215, -0.05196, 0.219822, -0.391741, -0.101665, -0.4261, -0.141897, 0.0889, 0.417187, 0.188552], [-0.160176, 0.143849, -0.43923, 0.366624, -0.196946, -0.289521, -0.464853, 0.178894, 0.525197, 0.070688, -0.135082, -0.456267, 0.141028, -0.467773, -0.365523, -0.21789, -0.250285, -0.248384, -0.266268, 0.099264, 0.090002, -0.196426, -0.241418, 0.128952, 0.114103, 0.171586, -0.239875, -0.139314, 0.289163, -0.22766, 0.2888, 0.037704, -0.907889, 0.661021, 0.35164, -0.537876, 0.013581, 0.045204, -0.368492, 0.005262, 0.343475, 0.542516, 0.192963, -0.255795, -0.664285, 0.004212, 0.788619, -0.294825, -0.372858, 0.00954, -0.00246, 0.273777, 0.054439, 0.303148, -0.055847, -0.14393, 0.548092, 0.289283, 0.34487, -0.06201, -0.830448, 0.125347, -0.51173, 0.019657], [0.603716, -0.261786, 0.43541, 0.105106, -0.408126, 0.363232, -0.269092, -0.307459, -0.530878, -0.172316, 0.013761, -0.259192, 0.286241, -0.363568, -0.414356, -0.652403, 0.225121, -0.199112, -0.236187, 0.048043, -0.611713, 0.372841, -0.197903, -0.523926, -0.462355, 0.486763, -0.143213, -0.096849, 0.161722, 0.1796, 0.102924, 0.562555, 0.260474, 0.074548, 0.101659, -0.083998, -0.353775, -0.307992, -0.332527, 0.287059, 0.484635, -0.287724, -0.754736, -0.265218, 0.011864, -0.053294, 0.376548, -0.126039, -0.244363, -0.159235, -0.168322, 0.026548, -0.3386, 0.042008, -0.663529, -0.132122, 0.248687, -0.255591, -0.555977, 0.570635, -0.764224, 0.17445, 0.701281, -0.251354], [0.120898, 0.162567, -0.008612, 0.26846, -0.017601, 0.33685, -0.013488, 0.434663, 0.045991, -0.323245, 0.313376, -0.520022, 0.152141, -0.47796, -0.352233, 0.346163, 0.77727, 0.19775, -0.514089, -0.048263, -0.095884, 0.175788, 0.155465, 0.467601, 0.119745, -0.151345, 0.305663, 0.284042, 0.282291, -0.038793, -0.311967, 0.238575, 0.176061, 0.429057, 0.205442, -0.201246, 0.148567, 0.20318, -0.16061, 0.031736, 0.410115, -0.169614, 0.529181, -0.483675, 0.148546, 0.018649, 0.207077, 0.571844, 0.210815, -0.320186, -0.144048, 0.028588, 0.315789, 0.528665, -0.037788, 0.050917, -0.133179, 0.45131, 0.166156, 0.028481, 0.483657, 0.158214, -0.335152, -0.666984], [0.184872, 0.263069, 0.321561, 0.171012, -0.563269, 0.178627, -0.206267, -0.370272, -0.111536, 0.320731, 0.148352, -0.192145, -0.303651, 0.249551, 0.497775, 0.156305, 0.337354, 0.071018, -0.073994, 0.102667, -0.292516, -0.081269, 0.460369, -0.072554, -0.162799, -0.134507, 0.283636, -0.813759, -0.262889, 0.177958, -0.18983, 0.16111, 0.430942, -0.319474, 0.307383, 0.127439, 0.225392, -0.326121, 0.163837, -0.019942, -0.089103, 0.054263, -0.576508, 0.251071, 0.373158, -0.243361, 0.069687, 0.031186, -0.116653, 0.135247, -0.009428, 0.15545, -0.105332, 0.168278, -0.10451, 0.459295, 0.085137, -0.302436, -0.075589, 0.395096, -0.325206, 0.150708, -0.380549, -0.444454], [-0.369653, -0.515775, -0.109406, -0.436291, 0.362028, -0.488527, -0.306611, -0.041792, -0.190165, -0.257448, -0.563093, 0.100384, 0.433381, 0.05187, 0.437066, 0.703959, -0.476315, 0.022738, 0.35221, -0.103376, 0.398882, -0.25014, 0.119431, 0.245388, -0.266232, -0.373068, -0.025935, -0.401587, -0.37925, -0.436798, 0.032753, 0.152726, 0.39399, -0.096327, -0.431902, -0.377165, 0.178568, -0.088353, -0.595125, 0.120629, 0.365633, 0.571002, 0.24415, -0.139201, -0.406584, -0.240677, -0.518816, 0.129044, -0.354768, -0.394239, -0.160712, 0.11685, -0.05504, -0.159802, -0.292027, -0.749292, 0.214716, 0.060843, -0.183019, -0.270246, 0.170066, 0.561458, 0.234317, 0.285128], [-0.093778, -0.206558, -0.390416, 0.358062, -0.632252, 0.427762, 0.006026, 0.362002, -0.205577, 0.232469, -0.201779, 0.176722, 0.433286, -0.149111, 0.127002, 0.03292, -0.067601, -0.086048, -0.283996, 0.097913, -0.021256, -0.43063, 0.312004, 0.279576, 0.516897, -0.10686, -0.129483, 0.337163, -0.64546, 0.26386, 0.695984, -0.23794, 0.306434, 0.195464, -0.182446, -0.31617, 0.385258, -0.13694, 0.095632, 0.13044, -0.451758, 0.499538, -0.091307, -0.229105, 0.090143, 0.374725, 0.159931, -0.472838, -0.240881, -0.004315, 0.3751, 0.193533, -0.229226, -0.362163, 0.272658, -0.239011, -0.473527, -0.060684, 0.048546, 0.206816, -0.303496, 0.629865, 0.415823, -0.245939], [-0.532395, 0.532034, -0.113524, -0.093781, -0.09595, 0.098238, 0.397491, -0.569917, -0.12276, -0.25778, 0.543405, 0.238772, -0.06765, -0.040391, 0.498492, 0.069403, 0.170628, 0.04862, 0.395432, -0.64571, 0.330327, 0.279268, -0.238438, 0.115769, 0.665285, -0.488491, -0.311068, -0.208801, 0.435886, 0.369725, -0.34107, 0.230699, -0.132678, -0.105926, -0.03562, -0.800767, 0.308344, 0.26793, -0.320534, 0.352682, -0.326156, -0.060608, 0.277069, 0.201501, -0.391609, 0.054697, 0.21692, -0.363979, -0.382302, -0.278736, 0.065099, -0.380413, -0.258589, -0.187029, -0.579314, 0.181423, -0.2648, 0.265146, 0.071575, -0.130554, 0.078165, 0.015168, 0.168316, 0.240346], [-0.0331, -0.007802, 0.22458, -0.148607, -0.037143, -0.350357, -0.001518, -0.015301, -0.395714, 0.227362, -0.189224, 0.596543, -0.259408, 0.101674, 0.459882, -0.585444, -0.393837, -0.051808, 0.50201, -0.327316, 0.361702, -0.04369, 0.000475, -0.581257, -0.226618, 0.233636, -0.328286, 0.047233, 0.149275, 0.20727, 0.051354, -0.20881, -0.518382, -0.527034, -0.207432, -0.127376, 0.065558, -0.465459, -0.47421, -0.455325, 0.113114, -0.028087, -0.287082, -0.516585, -0.214598, -0.052438, 0.089714, 0.653304, 0.210961, 0.468255, -0.111212, 0.493692, -0.259749, 0.396229, -0.011933, 0.059163, -0.34298, -0.006329, 0.426616, 0.094959, -0.427664, -0.061737, -0.412221, -0.26617], [-0.151135, 0.183731, -0.361997, 0.316359, 0.221262, 0.532365, -0.00119, -0.162951, 0.380734, 0.354767, -0.445841, -0.174235, -0.149104, 0.234531, -0.534246, -0.521609, -0.420766, 0.54637, -0.346849, 0.121219, 0.200496, -0.026479, 0.304089, -0.158555, 0.147482, -0.011876, -0.3097, 0.203055, 0.175421, -0.417606, -0.111494, -0.073822, 0.074585, 0.41217, 0.293134, 0.049264, -0.162027, -0.0598, 0.111443, -0.020032, -0.083, -0.134334, -0.017785, -0.256388, 0.483075, -0.165831, 0.360456, -0.088141, 0.053505, 0.375058, 0.343073, -0.268679, 0.32678, 0.070974, 0.076479, 0.326373, 0.124254, 0.283819, 0.604101, 0.010098, 0.096379, 0.536495, -0.364088, -0.493681], [-0.421303, 0.287543, -0.583033, -0.502701, -0.056322, 0.034651, 1.071155, -0.593917, -0.064175, -0.321161, -0.01418, -0.073661, 0.068977, 0.054681, 0.050491, 0.216254, -0.009133, -0.537959, -0.308939, -0.127521, 0.230833, -0.132111, -0.047883, -0.160428, 0.105885, -0.39236, -0.329488, -0.187787, 0.266905, -0.286396, -0.37374, -0.272897, 0.621754, 0.176988, -0.041263, -0.686345, -0.403797, -0.10185, 0.417792, -0.170865, 0.280883, -0.141804, -0.335623, 0.268974, -0.213939, -0.449012, -0.240756, 0.039482, -0.01895, -0.14864, 0.17489, -0.15068, -0.18982, 0.072235, 0.23795, -0.344683, 0.286399, -0.118664, -0.339543, -0.050446, -0.476307, -0.324826, 0.07114, 0.049722], [-0.450675, -0.351939, 0.430424, 0.123029, -0.367044, -0.091211, -0.329539, 0.281911, 0.237502, -0.528681, -0.258577, 0.017486, 0.157876, 0.185834, 0.025319, 0.226916, -0.508112, 0.400966, 0.572436, 0.441989, 0.012885, 0.215059, 0.030596, -0.049231, -0.08101, -0.043353, -0.205759, 0.030507, -0.331072, 0.358813, -0.115716, -0.191226, -0.040696, 0.013974, -0.164771, -0.326651, 0.724844, -0.098573, -0.196555, 0.186774, -0.383861, -0.393302, 0.267546, 0.506729, 0.365054, -0.486491, -0.145631, -0.587558, 0.339963, 0.03671, 0.054488, 0.171022, 0.080757, 0.190395, 0.502363, 0.112583, 0.262056, -0.147885, 0.097257, -0.07764, 0.024084, 0.023499, 0.127645, 0.336999], [-0.309932, -0.25769, -0.125684, -0.423203, -0.4916, -0.091849, 0.233576, 0.044062, -0.53385, -0.550959, -0.080264, -0.366081, 0.212588, -0.370407, 0.380636, 0.147967, -0.003401, 0.216134, 0.170702, 0.223089, 1.047727, 0.167823, 0.176733, 0.177985, 0.024329, -0.284934, 0.399238, 0.394083, 0.105403, -0.642275, -0.699443, 0.309333, -0.194726, -0.063438, -0.045138, -0.207613, 0.136328, -0.025975, 0.290162, -0.216645, -0.097022, 0.176178, 0.062274, 0.172107, 0.150797, 0.022899, 0.167386, 0.069709, -0.042253, 0.17447, 0.00269, -0.468169, 0.695905, -0.089, 0.183065, 0.111991, -0.421303, 0.036956, -0.021529, -0.220897, 0.136889, -0.051982, -0.28878, 0.042097], [-0.22056, 0.085214, 0.103253, 0.489746, -0.098526, 0.270988, -0.515285, -0.003083, 0.082946, 0.482105, 0.377041, -0.410585, -0.20772, 0.081035, 0.163644, 0.03658, 0.174664, -0.233674, -0.676642, 0.234804, 0.822993, 0.116811, -0.272326, -0.037683, -0.05537, 0.411995, 0.219382, -0.078988, 0.448417, 0.070211, -0.035478, -0.103142, -0.061383, 0.371309, -0.270264, 0.030675, -0.086012, -0.775871, -0.194056, 0.139949, -0.737692, 0.224839, -0.47124, -0.220531, 0.29114, 0.192169, 0.056477, -0.374371, 0.091296, -0.329504, -0.023271, 0.219929, -0.080895, -0.007402, 0.198396, -0.000388, 0.15434, 0.087825, -0.011306, 0.21268, -0.412614, 0.346641, 0.546348, -0.467028], [-0.135893, -0.160078, 0.162404, 0.004023, -0.151697, 0.132821, 0.257503, 0.309237, -0.621983, -0.211641, -0.498861, -0.054269, 0.294828, -0.165692, -0.098646, -0.026053, 0.482815, -0.197982, 0.193938, 0.336756, 0.021878, 0.096856, -0.268794, -0.06775, -0.499161, -0.72205, -0.113645, -0.462348, 0.240915, 0.142658, -0.311536, -0.087529, -0.176158, 0.364547, 0.261481, -0.247198, 0.39863, 0.193558, -0.277197, 0.14289, 0.112525, 0.217962, -0.169959, 0.19949, -0.481543, 0.412778, -0.163012, 0.038784, 0.435683, -0.114622, 0.004723, -0.159576, 0.680647, 0.018651, -0.02815, -0.326448, -0.022932, 0.36891, -0.369752, -0.031029, 0.397104, 0.086906, 0.029215, -0.568555], [-0.117207, -0.214669, -0.104212, -0.149466, -0.041122, 0.325447, -0.572307, -0.207006, 0.504969, 0.160663, 0.326041, -0.29073, 0.143701, -0.136467, 0.583031, -0.151167, 0.31039, -0.72153, 0.625203, 0.605102, 0.512747, -0.521306, -0.572073, 0.237925, 0.097387, -0.387044, -0.016436, -0.272949, -0.014157, 0.076728, 0.239581, -0.293053, 0.466842, -0.28896, -0.233267, -0.373598, 0.26273, 0.109726, 0.244401, -0.561857, -0.145, 0.325865, 0.366226, -0.009874, -0.345835, 0.27619, -0.128488, -0.516015, 0.307941, -0.002868, 0.438632, -0.01784, 0.073424, 0.372069, 0.123364, 0.377365, 0.215145, -0.254613, 0.06178, -0.104433, 0.891852, -0.377221, 0.13217, -0.17241], [0.056146, 0.379375, -0.06761, 0.255571, -0.189575, -0.032597, 0.03776, -0.057651, 0.350331, 0.162388, -0.904468, -0.045403, 0.007394, -0.43703, 0.381824, -0.563209, 0.361882, 0.526388, 0.201935, 0.526576, -0.201966, 0.3959, 0.484924, -0.680361, -0.214933, 0.637228, -0.187164, -0.169842, 0.285785, 0.506999, 0.719003, 0.201375, -0.132164, 0.142137, -0.145465, 0.56118, 0.243694, 0.056338, 0.015817, 0.21622, 0.511601, -0.673847, 0.010428, 0.103491, 0.258058, -0.330693, -0.250762, 0.181966, -0.193416, 0.186767, -0.234468, -0.010358, -0.280897, -0.038989, 0.203088, 0.309078, 0.316877, -0.643709, -0.400272, -0.081288, -0.368805, 0.003033, 0.41598, 0.551629], [0.191451, -0.308073, -0.02544, 0.465469, -0.040263, 0.175185, 0.088934, -0.045239, 0.466716, -0.295376, 0.032099, 0.020509, 0.214392, 0.056132, -0.572735, -0.337622, -0.550084, -0.217878, -0.863726, -0.050627, -0.192244, 0.084605, -0.240764, -0.253407, -0.21212, 0.085955, -0.440039, -0.408486, 0.078875, -0.130932, -0.242915, 0.268611, 0.507746, 0.384403, 0.524919, -0.307876, -0.554946, -0.297273, 0.047797, -0.46021, -0.39812, 0.060901, 0.356241, -0.432194, -0.204776, -0.013285, 0.848675, -0.080868, -0.3894, -0.010737, -0.048384, 0.62482, 0.261324, -0.087524, 0.390081, 0.026854, 0.428216, -0.310097, 0.551228, 0.560985, -0.788304, -0.21709, -0.337559, -0.133236], [-0.076921, 0.292523, 0.294209, -0.024829, -0.266012, -0.195366, 0.193209, 0.030988, -0.399725, 0.55942, 0.117346, -0.314133, 0.505403, 0.30711, -0.085871, -0.931436, -0.174364, 0.459493, -0.155826, -0.368247, -0.91694, 0.290955, -0.051111, 0.241381, 0.473901, 0.644878, 0.569105, 0.334486, 0.125051, 0.035166, 0.198495, 0.284744, -0.088132, -0.34747, -0.139426, 0.132037, 0.844876, 0.464886, -0.222913, 0.328156, -0.248736, 0.287297, 0.015629, 0.145192, 0.329228, -0.779903, -0.254088, -0.121473, 0.00422, -0.078068, 0.125787, 0.344313, -0.078869, -0.369592, 0.663527, -0.09042, -0.151737, 0.259459, -0.194922, -0.317119, -0.738965, 0.020996, 0.013881, -0.1981], [0.274097, -0.085338, 0.151253, 0.018692, -0.246543, 0.099729, 0.383255, -0.57642, -0.112813, 0.325472, 0.344469, 0.270749, -0.126512, 0.183223, -0.377321, 0.641332, 0.372955, 0.259808, -0.760366, 0.038885, 0.338225, -0.086506, -0.212574, 0.477483, 0.318642, 0.025032, -0.587453, -0.417926, 0.019944, 0.089837, -0.063609, 0.397607, 0.183379, 0.363482, 0.509663, -0.110785, 0.085401, 0.396002, 0.068552, -0.089271, -0.179382, 0.191946, 0.208006, 0.106026, 0.177203, 0.295003, 0.070808, -0.49234, -0.280919, 0.557069, -0.193743, -0.320556, 0.508511, -0.102195, -0.150607, 0.183471, 0.361893, 0.299067, 0.294568, -0.233867, -0.697761, -0.098127, -0.378203, -0.912869], [-0.255535, -0.26527, 1.225291, -0.515107, 0.566429, 0.610205, -0.125853, 0.22923, -0.135914, -0.017832, 0.227597, 0.122304, -0.000639, -0.41224, 0.24941, 0.151614, 0.177945, 0.833668, 0.021569, -0.469005, 0.389324, -0.05549, -0.13594, 0.665405, -0.085309, 0.675593, -0.48924, 0.258813, -0.726437, 0.340971, 0.533848, 0.162493, -0.390504, 0.066862, 0.170362, 0.373457, 0.467046, -0.11766, 0.503901, -0.004259, 0.28879, -0.065202, -0.11639, 0.596958, 0.0497, 0.03843, 0.543437, -0.453909, -0.074896, 0.077168, -0.502479, 0.048703, 0.227334, 0.289914, 0.395717, -0.279396, -0.148541, -0.017346, -0.212521, -0.791267, -0.470703, -0.755792, -0.240022, -0.308473], [-0.072793, -0.15384, -0.002863, 0.227488, -0.205412, -0.062026, 0.117795, 0.523952, -0.097654, -0.220567, 0.352663, 0.224312, 0.127104, 0.375231, 0.485294, -0.029046, -0.320343, 0.288947, -0.046183, -0.567297, -0.147944, -0.428156, -0.530246, 0.513465, 0.08444, -0.198999, -0.708207, -0.152092, 0.018201, 0.380557, -0.292428, 0.13512, -0.208412, -0.073278, -0.256768, -0.027695, 0.366189, -0.272051, -0.176106, -0.548617, -0.468572, -0.282877, 0.131787, 0.318325, 0.040325, -0.705907, -0.038696, -0.309635, 0.1213, -0.098508, -0.016557, 0.291088, 0.543909, 0.12862, -0.019674, 0.050564, -0.477241, -0.429511, -0.930444, 0.289223, -0.057041, 0.027172, 0.264401, 0.413426], [0.1074, -0.043639, -0.038071, -0.274782, 0.107968, 0.186818, 0.367021, -0.394496, 0.104338, 0.319268, 0.772397, 0.246284, 0.259117, 0.089582, -0.4482, -0.114268, -0.178489, 0.272968, -0.351994, 0.066864, 0.322666, -0.143532, 0.877912, -0.269261, -0.103114, 0.152132, 0.182678, 0.684893, -0.090859, -1.102688, -0.334499, 0.020774, 0.226351, 0.358546, 0.224315, 0.563186, 0.206863, -0.477731, -0.202525, -0.306183, 0.210245, -0.237546, -0.37226, -0.158938, 0.251562, -7.5e-05, -0.075613, 0.260336, -0.204626, -0.084505, 0.285505, 0.368289, -0.302272, -0.037323, -0.017063, 0.014499, 0.546563, 0.295133, -0.315889, 0.427466, -0.089609, 0.069951, 0.3014, -0.031937], [-0.40486, -0.348707, 0.029531, -0.185442, -0.023418, 0.109924, -0.680332, 0.126251, -0.07482, -0.334134, 0.197402, 0.048394, -0.237638, 0.381668, 0.135122, 0.073834, 0.261584, 0.548712, 0.067931, 0.157669, -0.070829, -0.232522, -0.409573, 0.461623, -0.04097, -0.192237, -0.137382, 0.384246, -0.143442, 0.276697, -0.001589, 0.145893, 0.314749, 0.129483, -0.168718, -0.221469, 0.173766, -0.732998, -0.439886, 0.271475, 0.176847, -0.008568, -0.09925, -0.295595, 0.092703, 0.175277, -0.29139, 0.536077, 0.05213, -0.34035, -0.137017, -0.322576, 0.301768, 0.018694, -0.184892, -0.271272, 0.800233, 0.322408, -0.420203, -0.177823, -0.558953, -0.162819, -0.296429, 0.396089], [0.152771, -0.232204, -0.375043, -0.472865, -0.05579, -0.673209, -0.103804, -0.492581, -0.04739, 0.133767, 0.30699, -0.572036, -0.365667, -0.445287, -0.02573, -0.184526, 0.28656, -0.491048, -0.080177, -0.051618, -0.473513, -0.279661, 0.120257, 0.198622, -0.132087, -0.178909, -0.608561, 0.319951, -0.434215, 0.068123, 0.676858, 0.133175, -0.368092, -0.213103, -0.144485, 0.136393, -0.188556, -0.092312, -0.091643, -0.053522, 0.531279, -0.199755, -0.427136, 0.327257, 0.573603, 0.272895, 0.031651, -0.218542, 0.908615, -0.298654, -0.521421, -0.052138, 0.422736, -0.690286, -0.00302, 0.823782, -0.155956, -0.124105, 0.063983, 0.382686, -0.514262, 0.160669, 0.079758, 0.4421], [0.331444, 0.264284, -0.164019, -0.28865, 0.68485, -0.165871, 0.168631, -0.120831, 0.740786, 0.180212, 0.082302, 0.624894, -0.010532, -1.099835, -0.823564, -0.411094, -0.420362, 0.055483, -0.263759, -0.235692, 0.285424, -0.527036, -0.244777, 0.607072, -0.391127, 0.460373, 0.317466, 0.396521, 0.529065, -0.298411, -0.179852, -0.141364, -0.32098, 0.070015, 0.079429, -0.099749, -0.670485, -0.705112, -0.073475, -0.037643, -0.245712, 0.154875, 0.398406, -0.185879, -0.058236, 0.720617, 0.082054, 0.130241, 0.291074, 0.44083, 0.319186, 0.156813, 0.489546, -0.28191, -0.17061, 0.320698, -0.357576, -0.169662, 0.344158, 0.402418, 0.010127, -0.072996, 0.662321, -0.90105], [-0.210977, -0.180177, -0.100915, -0.275423, -0.154121, 0.068743, -0.133666, -0.132948, 0.001966, 0.144025, 0.001781, 0.34114, -0.742251, -0.033503, -0.751258, -0.04742, -0.234993, -0.245974, -0.023746, 0.208678, 0.646145, -0.286022, 0.807154, -0.294912, -0.33935, -0.107146, 0.295013, -0.334576, 0.224562, -0.358403, -0.270292, -0.384881, -0.730637, -0.296915, 0.128385, -0.146899, -0.332402, -0.312067, -0.000875, 0.259275, 0.194108, -0.223221, 0.707225, 0.591423, -0.742372, 0.157844, 0.187941, 0.036409, 0.398472, 0.188242, 0.400484, -0.049778, 0.115409, -0.262857, 0.61442, 0.388908, 0.794384, -0.01834, 0.400178, -0.327643, -0.302357, 0.356634, -0.305534, -0.870782], [-0.332802, -0.420023, 0.427633, -0.010361, 0.269814, 0.149223, 0.313269, -0.36583, 0.220111, 0.012093, -0.262574, -0.186851, -0.014386, 0.040896, -0.124379, -0.290826, -0.66222, -0.266177, 0.578814, 0.187978, -0.556015, 0.094019, -0.180054, 0.407704, 0.281791, 0.215881, -0.144465, -0.555751, -0.087249, -0.034619, -0.164511, -0.305092, 0.640428, -0.061622, 0.072988, -0.159655, 0.860332, -0.064049, 0.722338, -0.271922, 0.091389, 0.088405, 0.106411, -0.371316, -0.182964, -0.078071, 0.484003, -0.485305, 0.964999, 0.862617, 0.384884, -0.73847, 0.386511, 0.169035, -0.10061, -0.051224, 0.148371, -0.011071, -0.185637, -0.765476, -0.095727, -0.384815, -0.272109, -0.200641], [-0.112529, -0.163198, -0.336733, -0.032542, -0.331585, 0.124544, 0.410792, 0.32048, 0.164978, -0.190478, 0.209607, 0.365153, -0.330196, 0.336734, 0.263342, -0.328876, 0.554106, -0.270605, 0.179631, 0.488483, 0.656698, -0.354719, 0.046338, 0.140858, 0.113269, -0.117134, 0.196403, -0.082747, 0.94297, -0.162319, 0.183131, -0.252352, 0.162133, 0.134263, -0.4635, 0.123317, -0.190107, -0.388951, 0.329248, 0.218237, -0.540701, 0.038315, -0.076304, -0.205153, -0.40265, -0.406993, -0.035856, 0.390898, -0.473653, -0.001082, 0.39786, 0.189433, -0.27353, -0.199954, 0.185297, 0.285414, 0.090171, 0.227181, -0.667484, 0.002095, 0.484762, 0.528229, 0.074842, 0.069869], [-0.553394, 0.221538, -0.037522, -0.070124, 0.267991, 0.054223, -0.629683, -0.187821, 0.383893, 0.558095, -0.085453, 0.022813, 0.621732, -0.037916, 0.447611, 0.590413, 0.362371, 0.309557, -0.248831, 0.360177, -0.090291, 0.256861, 0.133894, -0.639417, 0.361299, 0.605599, 0.453583, -0.129104, 0.415214, -0.265583, -0.010373, -0.295416, 0.024721, 0.124527, 0.0387, 0.111633, 0.62232, 0.116845, 0.104353, -0.036643, 0.449425, 0.438633, 0.11899, -0.474711, 0.343535, -0.350514, -0.236169, -0.085745, -0.196087, 0.078376, -0.075062, -0.428968, -0.045236, 0.196317, -0.686987, -0.160317, -0.055788, -0.647919, 0.044574, -0.528629, 0.128029, 0.097856, 0.100044, -0.23918], [0.389794, -0.077446, -0.003403, -0.474915, -0.078737, -0.107308, 0.682609, -0.683176, -0.181766, 0.413483, 0.642372, -0.033478, -0.112916, 0.303356, -0.411636, -0.116448, -0.035848, 0.1734, -0.339183, -0.309662, -0.415912, -0.501573, -0.243535, -0.044481, 0.294796, -0.000392, -0.158853, 0.094139, 0.093653, 0.110015, -0.389539, 0.24, -0.359916, 0.086781, -0.055443, -0.190852, -0.265608, 0.448688, 0.159067, -0.399198, 0.088514, -0.220176, -0.222, 0.64444, 0.205446, 0.151926, -0.436491, 0.492636, -0.020911, 0.012318, -0.486565, 0.555136, 0.402168, 0.139043, 0.709064, 0.899072, -0.531106, 0.07589, -0.451014, -0.275283, -0.1531, -0.372912, 0.018722, 0.050351], [-0.524847, -0.308494, -0.31869, 0.002672, -0.079233, 0.285066, -0.516223, 0.108614, 0.331003, 0.087569, -0.28396, -0.58531, -0.308532, -0.138708, 0.480896, 0.0175, 0.102233, -0.267261, 0.431185, -0.010962, 0.212408, 0.405164, -0.223159, -0.248108, -0.224846, 0.020192, 0.10012, 0.189501, 0.52219, -0.886084, -0.253437, 0.455574, 0.267447, -0.378836, -0.238163, -0.021213, 0.087835, 0.615165, -0.490889, -0.113204, -0.015225, -0.148229, 0.001914, 0.57405, 0.290652, -0.16102, 0.23494, -0.720003, 0.328985, 0.624051, 0.068504, 0.280085, 0.002876, -0.669155, -0.260858, -0.495771, 0.815328, -0.358908, -0.039923, 0.261093, -0.640961, -0.407856, -0.845105, 0.711729], [-0.115643, 0.406199, 0.351537, 0.132522, -0.185644, -0.078867, -0.295547, -0.128299, 0.504265, 0.206635, -0.139937, -0.254613, 0.063623, -0.027262, 0.475584, -0.357655, 0.55216, 0.094925, -0.125265, 0.368444, 0.552521, 0.076496, -0.025987, -0.923838, 0.462527, -0.007058, -0.940978, -0.148701, 0.25613, 0.069213, 0.104911, -0.266538, 0.143029, -0.213721, 0.438515, 0.799478, -0.316261, -0.067346, 0.039688, 0.28554, -0.068712, 0.060182, -0.607624, -0.126381, 0.011748, 0.109578, -0.077679, 0.403281, -0.537499, -0.199974, -0.202157, -0.354434, 0.098304, 0.083452, 0.217532, 0.104219, 0.10968, -0.164939, 0.136614, 0.028023, -0.121369, -0.366231, 0.149064, 0.24167], [0.291851, 0.334533, -0.124659, 0.139328, 0.091184, -0.478192, 0.133959, 0.117354, 0.014595, 0.220836, 0.269327, -0.03001, -0.39662, 0.19457, -0.087463, -0.247052, -0.329788, -0.093518, -0.323618, -0.865121, 0.031049, -1.215836, -0.28596, -0.344934, 0.210281, -0.287645, -0.17625, 0.415981, 0.12894, 0.375282, 0.405243, -0.286959, -0.461283, 0.179867, 0.313222, -0.478115, -0.353614, -0.006351, -0.127478, 0.241965, -0.559189, -0.68784, 0.137416, -0.397578, 0.480559, 0.049943, -0.153973, 0.082458, -0.388115, -0.386793, 0.140973, -0.162764, -0.645365, 0.13627, 0.220619, 0.531662, 0.021332, 0.200693, 0.074577, 0.536798, -0.076327, -0.212092, -0.419023, -0.538934]], "b": [0.199895, 0.212122, -0.086793, 0.132944, -0.043337, -0.167471, 0.164673, 0.128878, 0.177153, 0.109916, -0.117388, 0.0333, 0.217122, 0.109478, 0.07379, 0.09675, 0.162369, 0.041271, 0.251514, 0.120521, 0.090239, 0.095469, 0.146012, 0.181787, -0.041533, 0.146031, 0.208005, 0.013121, 0.10646, -0.097244, 0.069831, 0.123251, -0.277864, 0.204733, 0.125608, 0.141031, -0.014318, -0.009945, 0.146521, 0.262349, 0.134693, -0.017177, 0.060917, 0.285388, 0.077927, 0.080861, 0.219572, 0.047526, -0.029903, 0.002423, -0.026734, 0.306336, 0.170319, -0.003877, 0.113415, -0.149864, 0.243513, 0.118363, 0.114411, 0.199569, 0.27109, 0.146677, 0.356853, 0.271699]}, {"W": [[0.011889, 0.315574, 0.05923, 0.024801, 0.316517, -0.328838, 0.368691, 0.015187, 0.066063, 0.180004, -0.042983, -0.476753, -0.075033, 0.078647, 0.175624, -0.035807, -0.003037, -0.239519, -0.055028, 0.096368, 0.094368, -0.228783, -0.109376, -0.133556, 0.206744, 0.05898, -0.550257, -0.611507, -0.517346, -0.414254, -0.092767, -0.062237, -0.144933, 0.049856, -0.190776, -0.222501, -0.139083, -0.094431, -0.139785, -0.572585, -0.894223, -0.129507, -0.528339, 0.248677, -0.152387, -0.74964, -0.188112, -0.396009], [0.242101, 0.085823, -0.01383, 0.073627, -0.131655, -0.445866, 0.445386, 0.345837, -0.883389, -0.62698, -0.196752, -0.40089, 0.092061, -0.008867, -0.165006, 0.03987, -0.545708, -0.383593, 0.094066, -0.229369, -0.115524, -0.582033, 0.037412, -0.385309, -0.531119, -0.028752, -0.862131, 0.28186, 0.211688, 0.086034, 0.187995, -0.075172, 0.381938, 0.177628, -0.405167, -0.271677, 0.089162, 0.211446, -0.393588, -0.451572, -0.537578, -0.079912, -0.390458, -0.01632, 0.067094, -0.446726, -0.538099, -0.288255], [-0.19462, -0.127439, 0.478147, 0.737363, -0.17406, 0.232065, -0.097222, -0.02212, -0.768252, -0.16297, -0.188796, 0.21062, -0.107345, -0.190464, -0.636055, -0.356943, -0.289639, -0.372207, 0.063824, 0.06079, 0.098578, 0.171897, 0.021778, 0.072104, 0.476053, 0.088052, -0.200649, -0.417728, -0.276201, -0.442119, 0.194304, 0.081121, -0.691621, 0.286437, -0.401783, 0.321437, 0.043678, -0.030292, -0.470317, -0.294987, 0.079338, -0.03466, 0.243288, -0.456673, -0.229717, -0.266116, 0.022307, -0.468348], [0.293684, 0.094995, -0.153769, -0.398228, -0.081277, -0.450013, 0.137967, 0.309704, 0.265916, -0.134596, 0.206103, -0.208764, 0.21248, -0.207705, 0.13838, -0.792283, -0.137341, -0.207988, -0.176414, 0.143221, 0.232338, -0.285062, -0.342883, -0.306523, -0.0105, -0.019638, -0.457117, -0.406706, 0.552592, -0.160646, 0.227164, -0.303886, -0.390399, -0.508491, -0.065369, 0.011273, -0.121321, 0.042105, 0.201453, -0.711202, -0.17968, -0.037295, -0.036799, 0.017253, -0.25168, -0.043443, -0.290493, -0.594211], [0.241376, 0.050312, 0.007675, -0.365359, -0.187451, 0.172575, -0.221722, 0.023547, -0.108948, 0.209532, -0.055444, -0.435622, 0.455158, -0.491125, 0.405932, -0.054502, 0.143937, -0.614706, -0.195575, -0.133651, 0.587915, -0.032419, 0.150829, -0.324467, -0.425275, 0.201734, -0.451378, -0.015649, -0.531415, -0.356511, -0.009708, -0.392817, -0.35352, -0.293163, -0.456592, -0.269927, 0.15452, 0.0329, 0.431811, -0.02468, 0.12405, -0.104869, -0.067956, -0.424714, 0.085798, -0.187074, -0.608294, -0.16124], [0.11257, -0.166503, 0.256415, 0.217108, -0.180047, -0.532647, -0.037066, -0.082373, -0.583547, -0.108272, -0.533628, 0.009986, -0.434424, -0.199148, 0.401939, 0.348342, -0.336765, -0.302103, 0.110857, 0.117695, 0.082617, -0.227132, 0.193252, -0.046607, 0.050901, -0.300012, -0.496196, 0.10076, -0.058717, 0.232492, -0.198699, -0.509402, 0.144506, 0.073429, -0.509678, -0.024149, -0.2511, -0.178152, -0.740704, -0.619387, -0.185282, 0.110329, 0.417271, -0.465748, 0.103254, -0.043173, 0.117067, -0.098464], [0.202552, 0.037662, -0.221987, 0.075656, 0.095317, -0.409514, -0.999695, -0.752906, 0.063114, -0.098614, -0.07408, 0.058141, 0.006099, 0.057656, 0.141809, 0.030019, 0.150399, -0.614128, -0.257632, 0.724217, -1.045686, 0.117743, 0.577617, -0.044017, -0.123641, -0.170375, -0.352315, -0.043288, 0.136015, -0.090864, -0.204217, 0.263493, -0.398929, -0.61264, 0.142118, -0.3923, -0.042942, -0.830842, -0.136789, 0.243205, -0.429144, -0.451904, 0.048906, 0.68084, -0.235068, -0.0973, 0.434225, 0.301335], [-0.023615, 0.488035, -0.008209, -0.155407, -0.563588, 0.031873, -0.119666, -0.076698, 0.024276, 0.513158, 0.278209, -0.175681, 0.215447, 0.239752, 0.309998, -0.358365, -0.772833, 0.003211, 0.131533, -0.284211, 0.021462, 0.412563, 0.118513, -0.313684, 0.148788, 0.004625, -0.061681, 0.317902, 0.050031, 0.312119, 0.093727, -0.369339, -0.359586, -0.077699, -0.134365, -0.36799, -1.032561, -0.367878, 0.123357, 0.364628, 0.086493, -0.016854, -0.523394, 0.242137, -0.169699, -0.096307, 0.051374, -0.043916], [0.232073, -0.005766, 0.079238, -0.296884, -0.25901, 0.308928, 0.247075, 0.157995, -0.723437, 0.160771, -0.373022, -0.223214, 0.358606, -0.750559, 0.134868, -0.328238, -0.517461, 0.349703, -0.484147, -0.279521, 0.181014, -0.347442, 0.022172, -0.302228, 0.02251, 0.242693, -0.202824, -0.222436, -0.043, 0.069607, -0.227062, -0.317682, -0.162422, -0.136194, -0.49074, -0.089937, -0.200268, 0.165881, 0.091167, -0.466057, -0.59048, -0.056068, -0.357337, -0.788088, 0.322259, 0.073617, -0.617755, -0.496982], [0.164584, 0.369032, 0.155228, 0.05994, 0.143798, -0.549284, 0.142917, 0.129589, -0.034191, 0.097567, -0.479244, -0.805672, -0.342513, 0.018052, -0.540689, 0.148508, -0.075113, -0.381152, 0.185226, 0.136491, -0.129387, -0.189374, 0.057191, -0.000308, -0.035332, 0.109952, -0.404152, 0.120349, -0.033419, -0.261133, -0.47377, -0.448475, -0.207542, 0.124064, -0.208826, 0.086197, -0.031586, -0.020028, -0.548382, -0.429158, -0.416176, 0.018085, 0.012116, -0.364304, 0.100383, -0.335676, -0.375765, -0.546026], [-0.950952, -0.146602, 0.428063, 0.163268, 0.265083, 0.184324, 0.553982, -0.027237, -0.299235, -0.174759, -0.358831, 0.2181, -0.151988, 0.205297, -0.322267, 0.049158, 0.156217, -0.74954, 0.196371, 0.568528, 0.009023, -0.286119, 0.121394, -0.265179, -0.320523, 0.001414, -0.155228, -0.371038, -0.183406, -0.087744, 0.229114, -0.184349, 0.135433, -0.078239, -0.491021, -0.368425, -0.13346, -0.327229, -0.540089, 0.153625, 0.10723, -0.38192, 0.17324, 0.01826, -0.632282, -0.33855, 0.061679, -0.157553], [0.252091, 0.411678, -0.419464, 0.038331, -0.138514, 0.385248, 0.186334, -0.236001, -0.249666, -0.579952, 0.171083, -0.180877, 0.07197, 0.271642, -0.076501, 0.439944, 0.357268, 0.103349, -0.001288, 0.160792, -0.583275, -0.156568, -0.240574, -0.015059, -0.148622, 0.122552, 0.280495, -0.16452, 0.202609, 0.09941, -0.157339, -0.326293, 0.495446, 0.375086, -0.029363, -0.490989, 0.077928, -0.085104, 0.051641, 0.431191, -0.140493, -0.152969, -0.125576, -0.158123, -0.418001, -0.245492, -0.302118, -0.169303], [0.092939, -0.40833, 0.276757, 0.083445, 0.169998, 0.059599, -0.009889, -0.067024, 0.298753, 0.076965, -0.853393, -0.359548, -0.518401, 0.169193, -0.145412, 0.084325, -0.019572, 0.363061, -0.134677, -0.180862, -0.291346, -0.368948, -0.239828, -0.855707, 0.173155, 0.122196, -0.372791, 0.205866, 0.177256, 0.066302, 0.450976, -0.336204, -0.359823, -0.282107, -0.438394, 0.232701, 0.15756, -0.040274, -0.601256, 0.301213, -0.737031, 0.012609, -0.153814, 0.086216, -0.199205, -0.286393, 0.034541, 0.304783], [-0.112165, -0.424507, -0.322961, -0.50674, 0.105333, -0.612866, -0.077119, 0.245284, 0.091993, 0.290694, -0.01481, -0.089479, -0.044588, 0.396755, 0.081122, -0.239727, 0.098925, -0.425637, 0.410823, -0.189594, -0.293037, 0.076734, 0.19926, 0.179939, -0.200649, 0.237218, 0.125175, -0.11571, -0.186446, 0.374974, -0.316775, -0.233165, 0.276993, -0.490983, 0.171713, -0.319596, -0.301671, -0.512731, -0.225082, -0.204884, 0.248254, -0.784145, -0.257765, 0.353363, 0.120723, 0.21588, -0.09448, -0.3812], [-0.521744, -0.899357, -0.929892, -0.738673, -0.659634, -0.444266, -0.084399, -0.274495, 0.323496, -0.416016, 0.442049, 0.468316, -0.252145, -0.461556, -0.493039, -0.21591, 0.148345, -0.306269, 0.20706, 0.005715, -0.30697, -0.375434, 0.173302, 0.027578, -0.16948, 0.010762, 0.130633, 0.623983, 0.219965, -0.039246, -0.335894, 0.40783, -0.221692, 0.214572, 0.22604, -0.224797, -0.745017, 0.226385, -0.194125, -0.528466, 0.195995, -0.331808, -0.272067, -0.07739, -0.159821, 0.161701, 0.167522, -0.343896], [-0.320454, 0.544986, -0.173337, -0.849548, 0.041318, 0.088001, 0.161224, -0.216109, 0.115381, 0.051889, -0.067967, -0.24475, -0.386201, -0.53147, 0.542918, 0.261375, 0.2756, -0.419734, 0.263117, 0.521412, -0.312671, 0.182493, -0.018248, -0.329932, -0.148436, -0.497521, 0.331932, -0.285943, -0.115629, 0.500203, -0.344047, -0.349761, 0.597273, 0.031774, -0.469732, -0.099645, -0.401842, -0.117141, 0.361371, -0.043928, 0.246973, -0.653517, -0.04991, -0.647849, -0.11647, -0.293481, 0.004016, 0.175744], [0.163678, 0.096102, 0.119589, 0.302407, -0.047806, -0.009933, 0.495549, 0.537051, -0.348488, -0.574323, 0.378676, -0.433236, -0.40255, 0.484067, -0.535971, -0.05705, 0.014381, 0.114088, 0.048147, -0.505417, 0.323651, -0.062745, -0.083665, -0.156465, -0.152763, -0.183023, 0.69112, 0.283062, 0.036442, -0.677339, -0.222988, -0.174253, 0.199633, -0.071976, 0.071451, -0.516426, -0.153595, -0.573072, -0.286595, -0.597135, -0.16619, -0.093776, -0.700617, -0.598858, -0.081199, 0.462762, 0.096807, -0.477526], [0.270191, 0.246773, 0.428869, 0.107433, 0.272245, 0.079857, -0.581619, 0.026647, -0.351733, -0.183655, 0.203979, -0.167268, 0.130326, -0.140608, -0.204798, 0.362079, -0.017906, 0.143396, 0.043276, -0.415767, 0.378771, -0.095919, -0.037612, -0.557541, 0.364751, -0.347999, -0.260633, 0.013169, 0.154059, -0.016801, -0.088538, -0.421489, -0.376697, -0.041023, -0.994244, -0.122409, -0.132796, -0.132775, -0.33686, -0.035328, -0.750169, 0.035131, 0.285005, 0.061257, -0.088893, -0.121717, -0.214037, 0.055178], [-0.591003, -0.903806, -0.302446, -0.162305, -0.801013, -0.595857, -0.761296, -0.312413, 0.373337, -0.047197, -0.010901, 0.279358, 0.247844, 0.207204, -0.423675, -0.190714, 0.057919, 0.354028, 0.056535, -0.165005, 0.10857, 0.139503, -0.284494, 0.478822, -0.395701, -0.541492, 0.034303, 0.298162, -0.480181, -0.816012, -0.420101, 0.33941, -0.159729, 0.277967, -0.068875, 0.094135, -0.465581, -0.310419, -0.052149, -0.493833, 0.080534, 0.163075, -0.639998, -0.576119, -0.088934, 0.294821, -0.042403, -0.482531], [0.250974, -0.379165, -0.177272, -0.328734, 0.295559, 0.356063, 0.105808, -0.50373, 0.086486, -0.85961, 0.145804, -1.013414, -0.550308, -0.054359, 0.213737, 0.084387, 0.170124, 0.232075, 0.100395, 0.098776, -0.088317, -0.160013, 0.271902, 0.443772, 0.002468, 0.25063, -0.086468, -0.379226, -0.378735, 0.200319, -0.317342, 0.160885, -0.042638, -0.243851, -0.123815, -0.226087, 0.164128, 0.266767, 0.115792, -0.49525, -0.104455, 0.10502, 0.06251, -0.265632, 0.044735, 0.015887, -0.16666, -0.275798], [-0.391071, -0.611151, 0.378556, 0.038602, -0.312354, 0.127944, -0.584439, -0.452938, -0.076772, 0.273595, 0.555484, 0.272514, -0.626336, -0.478661, -0.34349, -0.156246, 0.3735, -0.27022, -0.419867, -0.279465, -0.377099, -0.521995, -0.570883, 0.364457, -0.206766, -0.221548, 0.338154, -0.059264, -0.415249, 0.394051, -0.317179, 0.103952, 0.379079, 0.459219, -0.281062, 0.250437, 0.171636, 0.003626, 0.378671, 0.367527, 0.104664, -0.588289, -0.194907, 0.098035, -0.002977, -0.113253, 0.272186, 0.073186], [0.39315, -0.203255, -0.124434, 0.350023, -0.216756, 0.301234, -0.418315, 0.091542, 0.577847, -0.025534, -0.019493, -0.032255, -0.396115, -0.08934, -0.328594, 0.124103, 0.194222, -0.173515, 0.196703, -0.367712, 0.328494, 0.007319, -0.343222, -0.145349, 0.00291, -0.229877, -0.752025, -0.802486, -0.035286, -0.342367, -0.012882, -0.191581, 0.178673, 0.211688, -0.209577, -0.186644, 0.600473, -0.648637, -0.27029, -0.181761, 0.017937, 0.079114, -0.211323, 0.112871, -0.373446, -0.035858, 0.269896, -0.242847], [0.478343, -0.201767, -0.32886, 0.105249, 0.133175, -0.318521, -0.323143, 0.211785, 0.126654, -0.704319, -0.246796, -0.03884, -0.409177, 0.033459, 0.104231, 0.114944, 0.29734, -0.347195, 0.349593, 0.147622, -0.282421, -0.40642, -0.389741, 0.274176, 0.142464, -0.268099, 0.337145, -0.384277, -0.237121, -0.056362, -0.585184, -0.244465, 0.018045, -0.052641, 0.012805, 0.006848, 0.029274, -0.638602, 0.103202, 0.197065, -0.319309, -0.228743, 0.189268, -0.368783, -0.559733, -0.32641, -0.092216, 0.148128], [-0.164233, -0.154361, -0.452776, 0.367867, 0.290709, 0.08567, -0.984435, -0.48158, -0.327204, 0.142405, 0.123734, 0.178893, 0.276825, 0.207924, 0.021403, -0.175568, -0.174344, 0.650563, -0.15701, 0.273075, -0.741708, 0.199552, -0.22406, -0.395695, -0.002113, -0.513748, -0.065574, -0.382704, -0.580706, 0.15111, 0.385803, -0.5584, 0.294413, -1.329859, -0.330534, -0.653347, -0.113065, -0.549498, 0.13037, -0.019947, 0.292688, -0.324197, 0.047203, -1.033145, -0.209905, -0.094183, -0.133606, 0.40056], [0.066038, 0.171817, 0.242937, -0.07792, 0.105943, -0.6535, 0.114466, 0.14516, 0.251883, 0.099965, -0.183405, 0.140768, -0.3095, -0.315434, 0.082398, 0.478161, -0.456196, -0.137158, 0.027336, 0.630306, 0.167181, -0.739957, -0.128389, 0.306055, 0.087997, -0.124739, 0.599304, 0.093384, 0.245152, -0.196263, -0.650505, -0.535361, -0.055451, -0.28905, 0.178373, -0.248353, -0.346929, -0.238841, -0.274148, -0.781223, -0.3833, -0.109, -0.081768, -0.208181, -0.108699, -0.080005, -0.01043, 0.295869], [0.101983, 0.087024, 0.425918, 0.104104, -0.191713, -0.434555, 0.152326, -0.368264, -0.556449, -0.675306, -0.605527, -0.14345, -0.431351, -0.080628, -0.35991, -0.086457, -0.17015, -0.263825, -0.115607, -0.275223, 0.115934, -0.334534, -0.053254, -0.23576, 0.1892, -0.209757, -0.440312, -0.079209, 0.281381, -0.252667, 0.295171, -0.607008, -0.197798, 0.030877, -0.473518, 0.32969, 0.267163, 0.438645, -0.413893, -0.240497, -0.509818, -0.068159, 0.01389, 0.130172, -0.106364, -0.45035, -0.6455, -0.571274], [0.283681, 0.122237, -0.051311, 0.15164, -0.378372, 0.073689, 0.025454, -0.35928, 0.260138, 0.414156, -0.200555, -0.489019, 0.199571, 0.174245, -0.216546, 0.358689, -0.249485, -0.60063, 0.090242, 0.596632, -0.217099, -0.157694, 0.095067, -0.023656, -0.154609, -0.722162, -0.915393, 0.235533, -0.096949, 0.102581, -0.204583, 0.086505, 0.271151, -0.207092, 0.41942, 0.128094, 0.319334, -0.148512, -0.220043, -0.084592, -0.33629, -0.099589, -0.315608, 0.039777, -0.899891, -0.943772, -0.262721, -0.774453], [-0.562155, 0.209957, 0.262438, 0.43137, -0.505476, 0.315737, -0.0673, -0.059795, -0.14238, -0.325607, -0.441213, 0.135627, -0.617908, -0.236972, 0.168014, 0.185871, -0.828788, -0.26812, 0.329031, -0.318726, 0.180621, -0.100251, -0.518862, 0.33202, 0.433058, -0.171391, -0.545083, 0.352749, 0.029981, 0.053593, -0.000593, -0.031995, -0.410424, 0.191995, 0.108113, 0.157432, 0.235919, -0.110812, -0.043444, 0.241676, 0.013745, -0.310772, -0.305667, -0.00124, -0.051829, -0.112543, -0.948398, 0.190901], [0.300933, -0.065587, 0.399303, -0.409118, -0.371438, 0.321148, 0.005083, 0.160625, -0.294457, 0.147291, 0.111963, 0.124298, -0.065955, 0.200422, -0.144829, -0.445565, 0.170083, -0.200653, -0.881008, -0.162833, 0.077524, -0.244874, 0.354384, 0.051626, -0.489614, -0.149795, 0.08049, -0.006658, -0.268568, -0.094664, -0.138058, 0.204391, 0.166506, -0.849459, -0.366211, -0.38708, 0.379803, 0.021776, -0.047113, -0.20487, -0.523542, -0.370334, -0.352436, -0.151695, 0.151158, -0.106792, 0.050625, -0.598162], [-0.396087, 0.276381, 0.125755, 0.415447, -0.307083, -0.424559, 0.208458, 0.017282, 0.207307, -0.199742, 0.406272, 0.045072, -0.040174, -0.403587, 0.022941, 0.030498, -0.31115, 0.498911, 0.089901, -0.253656, -0.356233, 0.113329, -0.495412, -0.797751, 0.153771, -0.164235, 0.241371, 0.287764, -0.104524, -0.133918, 0.344757, -0.141868, 0.035973, -0.006983, -0.043882, -0.303853, 0.047971, -0.12308, -0.330561, -0.545788, -0.298434, -0.177282, -0.027312, 0.080424, 0.261009, -0.136806, -0.669776, -0.81427], [-0.167381, 0.546287, 0.152807, 0.26112, -0.311476, -0.320981, 0.48526, -0.108261, 0.258842, -0.653517, -0.248299, -0.743762, -0.399249, -0.276563, -0.27602, -0.260636, -0.070291, 0.217876, 0.177241, -0.243094, 0.007983, -0.597097, -0.453534, -0.672371, -0.032548, 0.31015, 0.12277, 0.05268, 0.056069, -0.365325, 0.206768, -0.466664, -0.096176, 0.11167, 0.206929, -0.014227, 0.060561, 0.249379, 0.019112, -0.048009, 0.103232, 0.0681, -0.109329, -0.185422, -0.180163, 0.271724, -0.415846, -0.325465], [-0.108965, -0.230908, 0.011545, -0.01922, 0.459244, -0.057437, -0.622866, 0.297791, 0.115768, 0.367927, -0.227193, -0.561706, -0.165001, 0.069409, 0.072184, -0.255123, 0.000741, 0.234211, 0.068592, -0.269187, -0.006269, -0.008811, 0.308094, -0.21743, 0.505164, 0.008986, -0.215829, -0.554469, -0.37089, -0.216163, 0.096446, -0.322879, 0.201413, -0.333359, -0.20866, -0.43768, 0.033971, -0.178904, -0.235934, -0.0807, -0.422548, 0.559159, 0.100285, -0.166588, 0.102564, -0.232106, 0.339032, -0.414838], [0.19877, 0.049029, -0.036247, -0.020564, -0.912245, 0.698167, -0.480213, 0.06234, -0.154418, 0.620425, -0.107827, -0.176504, -0.149942, -0.226473, -0.201758, 0.459783, -0.585205, -0.001628, 0.408047, 0.285734, -0.209396, -0.554891, 0.187389, -0.109525, 0.327618, 0.277247, -0.280388, -0.204155, -0.553782, 0.262888, -0.473684, -0.364626, -0.164674, -0.291066, -0.392725, -0.303991, -0.091545, -0.12662, 0.183704, -0.641082, 0.394477, -0.267905, -0.424657, -0.357058, 0.13824, 0.033273, 0.127588, 0.046945], [0.277282, 0.150198, -0.015786, -0.428069, 0.191184, -0.003562, 0.213998, 0.033167, 0.005775, 0.114711, -0.784047, -0.085201, -0.08423, 0.146099, 0.458637, 0.005099, -0.545992, -0.756477, -0.350681, 0.020711, -0.410647, -0.540129, 0.246275, -0.669365, -0.011145, -0.098921, -0.324999, -0.146544, -0.004261, 0.315152, 0.239584, -0.267118, -0.125686, -0.115433, -0.411094, 0.339853, -0.103123, -0.449688, -0.147623, -0.141749, -0.004843, -0.217744, 0.438135, 0.038009, -0.133864, 0.009811, 0.021542, 0.363759], [0.191235, 0.207094, 0.176058, 0.112397, 0.351814, -0.297698, 0.080846, 0.18698, -0.147353, 0.167899, -0.72665, -0.138643, -0.088239, 0.336303, 0.094126, 0.453609, -0.451859, -0.269518, 0.034427, 0.057155, 0.256848, -0.268585, 0.174338, -0.339227, -0.214821, 0.169174, -0.216547, -0.23452, -0.162036, -0.718564, -0.221623, 0.022511, -0.570537, -0.312004, -0.478334, 0.101295, -0.389796, 0.035391, -0.400746, -0.422203, -0.029251, 0.159144, 0.06403, -0.040395, -0.38874, -0.342969, -0.157308, -0.290618], [0.286537, 0.270543, 0.173314, 0.123615, -0.435296, -0.690204, 0.309292, 0.316467, -0.177088, -0.213593, 0.527269, -0.07779, -0.006269, -0.297604, -0.634396, 0.206017, 0.066787, -0.557514, 0.037659, 0.175996, 0.300982, -0.088043, -0.030243, 0.013619, 0.202577, 0.189866, -0.407305, -0.25239, -0.202763, -0.437931, -0.272919, -0.263863, -0.00026, 0.046816, -0.190569, 0.351615, 0.265268, -0.130034, -0.69993, -0.302731, -0.167587, -0.146706, -0.724962, -0.194805, -0.412624, 0.141401, -0.035158, -0.73492], [-0.005558, -0.997946, 0.314335, 0.176485, 0.616027, -0.440042, -0.567417, -0.090946, 0.492478, -0.608152, -0.434615, 0.310063, 0.011185, -0.322614, 0.30346, -0.260641, -0.143619, 0.18573, 0.27901, 0.099703, -0.403203, 0.235872, -0.116733, -0.541112, 0.070561, 0.016773, 0.002253, -0.219616, -0.209136, -0.345393, 0.01593, -0.009367, 0.235094, -0.131883, 0.053317, 0.217232, -0.618292, -0.345626, -0.709111, -0.136425, -0.108309, -0.225136, 0.285922, 0.109659, -0.232246, 0.213891, -0.116773, 0.178309], [0.055003, 0.064705, -0.0622, 0.427198, -0.428307, -0.536261, -0.181354, 0.537237, 0.363797, -0.232894, -0.083211, 0.301424, 0.305164, 0.261725, 0.039764, 0.034319, 0.349048, 0.095895, -0.044063, 0.30955, -0.036189, -0.430404, 0.307755, -0.265317, -0.509811, -0.331389, -0.425277, -0.285943, -0.827371, -0.105518, -0.287935, -0.012637, -0.10083, -0.042447, 0.240222, -0.484659, -0.09214, -0.306453, -0.263144, 0.084205, -0.091035, -0.022772, -0.579667, -0.656203, -0.156062, 0.288074, -0.425923, -0.193214], [0.263965, -0.219397, -0.336864, 0.195729, 0.314096, 0.240127, 0.399686, -0.295599, 0.32807, -0.19139, 0.490109, -0.171231, 0.135897, -0.072262, -0.235414, 0.153113, 0.010869, 0.410918, -0.081676, -0.047884, 0.100953, 0.422722, 0.3363, 0.054867, -0.055876, -0.476188, 0.013058, -0.245462, -0.032639, -0.934752, -0.24418, -0.01304, 0.178222, 0.122407, -0.143351, 0.051468, -0.121007, -0.131888, -0.184706, -0.466241, 0.085989, -0.317332, -0.549297, -0.275815, 0.302642, -0.117639, 0.453349, -0.258237], [0.148637, 0.220106, -0.353415, 0.27625, -0.178101, -0.020198, -0.042209, 0.369256, -0.415586, 0.026987, -0.193437, -0.138377, -0.543416, -0.212143, 0.070002, -0.029303, -0.481229, -0.389898, 0.297141, -0.142802, -0.058128, -0.397904, -0.065693, -0.143862, 0.189815, -0.511623, -0.134608, 0.10863, -0.005814, 0.276174, 0.116592, -0.099948, -0.639175, 0.168211, -0.147715, 0.12837, 0.11391, -0.190446, -0.337697, 0.214127, -0.138138, -0.306617, -0.035174, 0.177853, 0.032121, -0.416928, -0.235712, 0.274449], [-0.160989, -0.228835, -0.316575, -0.302582, 0.193623, -0.3033, 0.002794, -0.26757, -0.187964, -0.267214, -0.067387, -0.463453, 0.147861, 0.451618, -0.46393, 0.335908, 0.583627, -0.347964, 0.106039, -0.185184, 0.353904, 0.146995, 0.205894, -0.144365, 0.263913, -0.245635, -0.065614, -0.361708, 0.309662, -0.560573, -0.018191, -0.289729, -0.126297, 0.432335, 0.021181, 0.052822, 0.444403, -0.09864, 0.035714, 0.344993, -0.248818, 0.157917, 0.514198, 0.04426, -0.456474, -0.385744, -0.679406, -0.088503], [-0.245774, -0.394736, 0.436317, -0.111147, 0.283755, 0.426988, 0.0382, -0.236197, 0.214955, 0.139243, -0.577195, 0.098096, 0.093429, -0.302112, -0.396882, -0.592993, -0.010116, -0.486763, -0.509514, -0.359722, -0.246364, -0.305784, -0.292277, -0.077047, 0.106967, 0.105456, -0.376767, 0.056147, -0.310484, 0.763043, -0.109305, -0.762073, -0.22099, 0.08316, -0.238553, 0.035761, 0.182625, 0.001445, -0.140504, 0.084828, -0.225375, -0.086735, 0.367943, -0.169388, -0.758534, -0.496684, -0.068639, 0.05067], [-0.298559, 0.32898, 0.246823, -0.391238, 0.087326, 0.275205, -0.284326, -0.173673, -0.074141, 0.283458, 0.022995, 0.220818, 0.565796, 0.092302, 0.120983, 0.59819, 0.194895, 0.071884, -0.282661, -0.430616, -0.002301, -0.436002, 0.124842, -0.520853, -0.551734, -0.152345, 0.173129, -0.485931, -0.695738, -0.068846, -0.531932, 0.226495, 0.049722, -0.137719, -0.388777, -0.454061, -0.480654, -0.260353, 0.128341, 0.024866, -0.139661, -0.238298, -0.622913, -0.143243, -0.081183, 0.050283, 0.070957, 0.157168], [-0.354716, 0.031214, -0.43925, -0.542438, -0.712246, -0.127206, -1.026475, -0.12193, -0.646068, -0.117329, -0.081159, 0.460371, 0.033503, -0.087113, -0.737856, -0.195297, 0.535159, 0.35185, -0.323641, 0.181998, 0.066394, 0.434214, 0.11451, 0.107992, -0.258059, -0.439481, 0.054561, -0.246155, -0.429435, -0.581918, -0.852146, 0.20263, 0.26919, 0.008655, 0.629661, 0.005715, -0.360452, -0.358675, -0.504366, 0.003383, 0.450489, 0.134996, -0.151736, -0.001717, 0.287375, 0.001549, -0.362636, 0.109647], [-0.128582, 0.073417, 0.365318, 0.190515, -0.090493, 0.003832, 0.450988, 0.470447, 0.049145, 0.314845, -0.257054, -0.263356, -0.489122, -0.184932, 0.154681, -0.440709, -0.436949, -0.700831, 0.192168, -0.594827, -0.174548, -0.027604, 0.12233, -0.457918, 0.255163, 0.020303, -0.137048, 0.154361, 0.161342, -0.099789, -0.477567, -0.45819, -0.473918, -0.088327, -0.247304, -0.219511, 0.001305, -0.136002, -0.57467, -0.696051, 0.20768, 0.027367, 0.216269, 0.125697, -0.021754, -0.207129, -0.60905, -0.053241], [0.150874, 0.487501, 0.08795, 0.310729, 0.543525, 0.087537, 0.088325, -0.033802, 0.282247, 0.211006, -0.496945, -0.773415, -0.327736, -0.075947, 0.107664, -0.03789, 0.293042, -0.05214, -0.074656, -0.05487, 0.239063, -0.254471, -0.370332, -0.309666, -0.578233, -0.335118, -0.554225, 0.161076, -0.097052, -0.018767, -0.318583, -0.3374, -0.204473, -0.00931, -0.278328, -0.117194, -0.214369, -0.003732, 0.315915, -0.042425, -0.29588, 0.164527, -0.647334, -0.614715, -0.311629, -0.778845, 0.186318, -0.010023], [0.169823, 0.170872, 0.120839, 0.038605, 0.395001, 0.090151, -0.096498, -0.094748, -0.107282, 0.09381, -0.41019, -0.576519, -0.258867, -0.156293, 0.091136, -0.864583, -0.480712, -0.111811, -0.374372, -0.071607, 0.208838, -0.1547, 0.166872, -0.252566, -0.10447, 0.201345, 0.002045, -0.118366, 0.500699, -0.902205, 0.490735, -0.247641, -0.311057, -0.431316, -0.17194, -0.057982, -0.62057, 0.124501, -0.117334, 0.04332, -0.365403, -0.19109, -0.117738, -0.191946, 0.006464, -0.402718, 0.440775, -0.080537], [0.279734, -0.13173, -0.102907, -0.586031, -0.399963, 0.171005, 0.237961, -0.265161, -0.047784, -0.0898, 0.128114, -0.664139, -0.548286, 0.254195, -0.010917, 0.57484, -0.054365, -0.348215, 0.075212, -0.15693, 0.088115, -0.113565, -0.490344, 0.344396, -0.123182, -0.205335, 0.02954, 0.100607, -0.186628, -0.322234, -0.436486, 0.047431, -0.209329, -0.246575, 0.096343, 0.073523, 0.155705, 0.022277, -0.144044, 0.428153, -0.423817, -0.55165, -0.304762, 0.075164, -0.249662, -0.259978, -0.053945, -0.430417], [0.336906, -0.163544, 0.310398, -0.282765, 0.17068, 0.044625, 0.137257, -0.491587, 0.222621, -1.056574, -0.041359, 0.720176, 0.372547, 0.263292, -0.093984, -0.283636, -0.056847, -0.436919, -0.042009, -0.153547, -0.139768, 0.424698, -0.172316, 0.080452, -0.551663, 0.108907, -0.093018, -0.548224, -0.188475, -0.619862, -0.0873, 0.123485, -0.064407, 0.259526, -0.261353, 0.081757, -0.543047, -0.048275, 0.235282, -0.089379, -0.089733, 0.261925, -0.66219, -0.204926, -0.010261, -0.426731, -0.324559, -0.174867], [0.284611, -0.640078, 0.445202, 0.25992, 0.021363, -0.065462, -0.239353, 0.189177, -0.046564, -0.100749, -0.348418, 0.251876, -0.140954, 0.163779, 0.252781, -0.220357, 0.495719, 0.082514, 0.003236, -0.369901, 0.184268, -0.477446, -0.375732, 0.223164, -0.195722, -0.12781, -0.055933, 0.180988, 0.218232, 0.327769, 0.110627, -0.303104, -0.068202, 0.020249, -0.462078, 0.154357, -0.363548, -0.179883, -0.552225, -0.342591, -0.081619, 0.142833, 0.022816, -0.372443, 0.227834, -0.462343, -0.190108, -0.395737], [0.260027, -0.037403, -0.114183, 0.225547, -0.323262, 0.054565, -0.088328, 0.116072, -0.220429, 0.358566, -0.714325, -0.456803, 0.149969, 0.025496, -0.125193, -0.090547, -0.429997, -0.263519, -0.245003, -0.117144, -0.263733, -0.208235, 0.136504, 0.050076, -0.032148, 0.153748, -0.223364, -0.202743, 0.115471, -0.160636, 0.247748, -0.035324, -0.109557, -0.190519, 0.132987, -0.024071, -0.184487, 0.077595, -0.334386, -0.063382, -0.000148, -0.0107, -0.282281, -0.012703, -0.058135, -0.489312, -0.117919, 0.004567], [0.401164, 0.352343, 0.120569, -0.578867, -0.485347, 0.105376, -0.354472, -0.389589, -0.604902, 0.079716, -0.143509, -0.383498, 0.503136, 0.012262, -0.37707, -0.273735, -0.175935, -0.016597, -0.379209, -0.003888, -0.064209, 0.12136, -0.235282, 0.003346, 0.112691, 0.262336, 0.177793, -0.22453, 0.347674, 0.054262, -0.223676, -0.29143, -0.212972, -0.226999, 0.299247, 0.011279, -0.241747, 0.29052, 0.020613, 0.112454, 0.095626, 0.280519, -0.530813, 0.589516, -0.019279, -0.349378, -0.308251, -0.619431], [-0.253437, -0.011833, -0.46983, 0.241595, 0.495852, 0.364192, -0.258019, -0.290122, -0.27407, 0.058697, 0.308019, 0.59529, 0.096102, 0.038371, 0.071658, -0.493627, -0.101847, 0.019584, -0.510891, -0.187242, 0.27343, 0.426371, 0.13852, -0.376295, -0.472849, 0.106799, -0.367831, -0.14296, -0.529298, 0.192665, 0.13261, -0.500144, -0.039698, 0.304487, -0.377068, -0.101107, -0.378371, -0.501333, -0.189213, 0.266936, -0.213132, 0.154285, 0.273529, -0.507532, 0.103384, -0.284545, 0.296194, 0.339756], [-0.021433, -0.061244, 0.467122, 0.090432, -0.156232, 0.13747, 0.205706, 0.122179, 0.058018, 0.013733, 0.323384, -0.231028, 0.224255, 0.394192, 0.77162, -0.168696, -0.505239, -0.587574, 0.14927, -0.078018, -0.396898, 0.226051, -0.355743, -0.586621, 0.010314, 0.34019, 0.339606, 0.44296, -0.238484, -0.205117, 0.04025, -0.012552, 0.006081, 0.174848, -0.154317, -0.504142, -0.047159, -0.03617, -0.153834, 0.334011, 0.320775, 0.083778, -0.098309, -0.466499, -0.090937, -0.170809, 0.120918, -0.395635], [-0.469202, 0.232359, 0.323414, 0.281362, 0.232284, -0.933994, -0.286594, -0.074426, -0.404194, 0.369448, -0.152139, 0.177308, -0.139686, 0.153832, -0.048819, -0.18558, -0.120743, -0.268712, -0.386765, -0.105436, -0.380303, -0.233525, -0.526228, -0.398611, -0.471251, 0.106107, -0.017196, -0.527244, 0.006424, 0.187955, -0.074118, -0.012244, -0.448578, -0.14345, 0.441849, -0.05346, -0.512222, 0.084641, -0.01466, 0.411123, -0.176204, 0.625942, 0.43392, 0.101385, 0.527994, -0.106367, 0.109593, -0.011945], [-0.419216, 0.155965, 0.203731, -0.195999, 0.614311, -0.107638, 0.026903, 0.138568, 0.384221, -0.317393, -0.713429, 0.119555, -0.296158, 0.310185, 0.162496, 0.255172, -0.656567, 0.281045, 0.079962, 0.022107, 0.014535, -0.67872, 0.049575, -0.711396, -0.045443, 0.050966, -0.23556, -0.080848, -0.417724, -0.357337, -0.334273, -0.535553, 0.053288, 0.183551, 0.089307, -0.037996, -0.071171, 0.51288, -0.22416, -0.060681, -0.599139, 0.002304, 0.116277, -0.612302, -0.09852, -0.435638, 0.204973, -0.225497], [0.225356, 0.20135, 0.224224, -0.360848, 0.272596, -0.376731, -0.505514, -0.053843, -0.497755, -0.470265, -0.289083, -0.052904, -0.921055, -0.329347, -0.204891, 0.205139, -0.175101, 0.068151, 0.111405, -0.761229, -0.050169, -0.476609, 0.186475, 0.257515, -0.081157, 0.377358, -0.286436, -0.266929, -0.332536, 0.052699, -0.305524, 0.274688, 0.442692, 0.083265, -0.284346, 0.482142, 0.073125, -0.031152, 0.119182, -0.412293, -0.081681, 0.236294, -0.52704, -0.310788, 0.297015, 0.028873, -0.565835, 0.116481], [-0.034699, 0.477425, -0.024059, 0.214369, 0.210673, 0.613459, -0.292236, 0.248247, 0.026995, -0.162217, -0.367202, -0.279104, -0.123792, -0.186956, 0.367434, -0.205451, 0.104062, -0.417098, 0.180324, -0.06266, 0.241973, -0.326173, 0.306863, -0.407618, -0.423818, -0.524482, -0.604447, -0.189134, -0.431745, 0.087547, 0.141658, -0.349581, -0.203624, -0.219877, -0.038676, -0.171909, -0.194996, -0.326912, 0.116496, 0.173521, -0.004443, -0.348594, -0.047542, 0.229947, -0.297699, -0.591159, -0.243793, 0.464905], [0.237397, -0.160064, 0.047107, -0.093378, 0.282603, 0.278212, 0.0416, -0.151644, -0.098825, 0.400674, -0.576971, -0.043343, 0.098379, 0.100185, -0.200998, -0.324911, -0.207937, -0.342899, -0.025381, -0.691214, 0.031013, -0.330901, -0.503967, -0.008045, -0.441478, 0.510975, -0.502363, -0.220038, -0.158472, 0.018285, -0.282646, -0.238148, -0.547911, 0.276267, -0.483171, -0.311268, -0.605389, 0.222208, 0.252679, -0.297404, -0.189177, 0.168298, -0.664666, -0.750645, -0.412455, -0.495079, 0.003219, -0.070402], [0.107575, 0.330652, -0.136448, -0.473883, 0.316008, 0.231232, 0.052309, 0.090756, -0.383879, 0.24131, -0.285121, -0.373771, -0.069044, 0.057236, 0.078365, -0.463818, -0.322118, -0.514545, -0.065028, 0.087322, -0.45196, -0.35563, 0.032463, 0.039266, 0.316606, 0.397375, -0.293278, 0.135698, 0.04879, -0.362509, 0.00662, 0.203378, -0.442473, -0.332756, -0.313749, -0.178954, 0.025031, 0.222845, -0.151776, 0.197428, -0.686581, -0.100479, -0.023077, 0.358585, -0.104004, -0.409051, -0.335865, -0.255965], [-0.514605, -0.441214, -0.465366, 0.198684, -0.788776, 0.429969, -0.450123, -0.506606, 0.458411, -0.05282, 0.418233, -0.078931, 0.605777, 0.226975, 0.108091, -0.113122, -0.124468, -0.000893, -0.43948, 0.229467, -0.263885, 0.446236, -0.645998, 0.182907, -0.796092, -0.489009, 0.23206, -0.104176, -0.101437, -0.294071, -0.483866, 0.050847, -0.035485, -0.457352, -0.018476, -1.04691, -0.531192, -0.21529, 0.212684, -0.077363, 0.174021, -0.452641, -0.178837, -0.423233, -0.444486, -0.064643, -0.229312, -0.0014], [0.404458, 0.068587, -0.571903, -0.000146, -0.241035, 0.492346, 0.155339, -0.192299, -0.128248, -0.122964, -0.482954, -0.305073, -0.247579, -0.477964, -0.228625, 0.208783, -0.06836, -0.452473, 0.132774, -0.276906, -0.579431, -0.239889, -0.858165, 0.05594, 0.112938, -0.133136, -0.163839, -0.295265, -0.079573, 0.17055, -0.12211, -0.304487, -0.205067, -0.374426, -0.00997, 0.144359, -0.005741, -0.085763, -0.047119, -0.104442, -0.579814, -0.074922, 0.115457, 0.087563, -0.175436, -0.570432, 0.169546, 0.034825], [0.253109, 0.226537, -0.129814, 0.286238, -0.3625, -0.634303, 0.153709, -0.069652, -0.501712, -0.39154, -0.23606, -0.144124, 0.095508, -0.828954, -0.108683, 0.106086, -0.150242, 0.490937, -0.228606, 0.340895, -0.315572, -0.075689, -0.097751, -0.376085, 0.139057, -0.348121, 0.053605, 0.331976, 0.367644, 0.152238, 0.589137, 0.421564, -0.46064, -0.17447, -0.117678, 0.444422, 0.483294, -0.12114, -0.489031, -0.335547, -0.295287, -0.557109, 0.31974, 0.252218, -0.055381, 0.161759, -0.389158, -0.208084], [-1.348342, -0.436653, -1.444858, -0.47847, -0.739677, -0.764558, -0.184132, 0.012835, 0.19081, 0.313502, -0.264631, 0.004771, -0.069831, -0.188848, -0.516704, -0.188593, -0.12681, 0.277303, -0.007681, -0.210495, -0.39428, 0.282835, -0.252152, 0.10922, -0.209714, 0.006831, -0.094929, 0.133655, -0.180224, -0.827663, -0.289333, 0.29926, -0.228915, -0.193101, 0.357972, -0.535666, -0.252982, 0.234356, 0.29208, -0.121193, 0.084485, -0.044997, -0.264066, -0.067117, 0.322778, 0.192926, -0.14936, -0.493813]], "b": [0.113293, 0.071304, -0.045219, -0.016122, -0.004445, 0.050725, -0.012351, -0.001842, -0.092832, -0.028114, 0.009043, -0.041853, -0.082697, -0.171187, -0.083059, -0.030586, 0.082677, -0.054846, -0.107366, -0.079093, -0.062045, 0.007804, -0.0221, -0.020284, -0.084187, -0.026718, 0.027366, -0.05119, 0.132277, -0.036534, 0.078623, 0.141112, -0.01458, 0.049501, -0.095801, 0.120311, 0.017411, -0.064673, -0.120927, 0.06439, -0.052229, -0.019489, -0.133681, -0.014757, -0.016814, -0.045583, 0.026541, -0.036898]}], "input_dim": 48, "output_dim": 48}}, "function_model": {"classes": ["T", "SD", "D", "Other"], "feature_spec": "rel_root12 + fam9_10 + prev_rel_root12 + next_rel_root12 = 45", "label_source": "theory-rule pseudo-labels (function_for rule) on real progressions; classifier learns context-dependent probabilities", "mlp": {"mean": [0.272914, 0.050509, 0.057689, 0.041305, 0.027811, 0.166147, 0.021931, 0.173919, 0.055637, 0.05347, 0.066791, 0.011876, 0.532478, 0.174411, 0.183484, 0.030672, 0.039832, 0.011052, 0.006689, 0.002846, 0.018536, 0.265257, 0.048515, 0.057227, 0.041074, 0.027653, 0.164976, 0.021758, 0.171434, 0.054785, 0.053066, 0.06617, 0.011702, 0.262772, 0.048515, 0.057414, 0.040843, 0.027638, 0.165135, 0.021657, 0.173009, 0.055276, 0.053066, 0.066473, 0.011818], "std": [0.445457, 0.218992, 0.233154, 0.198996, 0.164432, 0.372212, 0.146459, 0.37904, 0.22922, 0.224969, 0.24966, 0.108327, 0.498944, 0.379462, 0.387062, 0.172428, 0.195564, 0.104548, 0.081514, 0.053273, 0.13488, 0.44147, 0.214851, 0.232275, 0.198462, 0.163975, 0.371159, 0.145892, 0.376888, 0.22756, 0.224165, 0.248578, 0.107543, 0.440139, 0.214851, 0.232633, 0.197927, 0.163934, 0.371303, 0.14556, 0.378255, 0.228519, 0.224165, 0.249107, 0.108067], "activation": "relu", "layers": [{"W": [[0.310314, 0.292207, -0.303125, -0.642138, -0.268142, -0.268712, -0.175549, -0.330759, -0.367053, -0.249521, -0.264412, -0.540463, -0.070132, -0.24609, 0.636835, 0.511664, -0.104174, 0.636854, 0.171473, -0.075703, -0.175722, 0.205045, -1.131323, -0.479207, 0.379701, 0.702306, -0.187721, 0.272339, 0.023469, 0.082582, 0.306075, 0.678492], [-0.567563, 0.068495, -0.100762, -0.695046, -0.307235, 0.315836, 0.633338, -0.127332, 0.416016, -0.048285, 0.222573, -0.095306, -0.458276, 0.222699, 0.370468, 0.216437, -0.70573, -0.166821, -0.535745, -0.981711, -0.178748, -0.352461, 0.430117, 0.307976, -0.368649, -0.413878, 0.164643, 0.419695, 0.319111, 0.13436, 0.02244, -0.680505], [0.038012, -0.026094, 0.753137, 0.324467, 0.498639, 0.51456, 0.152089, 0.265797, -0.26003, 0.035322, 0.653692, 0.330173, -0.30064, -0.192178, -0.592728, 0.035983, -0.225512, 0.372736, -0.455645, -0.356761, -0.131044, -0.202269, -0.235792, 0.250439, -0.403525, -0.357025, -0.265373, 0.650726, 0.386904, -0.082515, -0.581977, -0.538478], [0.438684, -0.119547, 0.09438, 0.139129, -0.282106, 0.032747, -0.085926, -0.388617, -0.030498, -0.304432, -0.033491, -0.394814, 0.21949, 0.122665, 0.012663, -0.036019, 0.043514, -0.215847, -0.107769, 0.151654, -0.209743, 0.391519, -0.290868, -0.111218, -0.070775, -0.507392, 0.370447, -0.069389, 0.24717, 0.135802, 0.337395, -0.342634], [0.432412, 0.146998, 0.07343, 0.393929, 0.418992, -0.199839, 0.228397, 0.017739, 0.075497, 0.092867, -0.129453, -0.329637, 0.081616, -0.182327, -0.012907, -0.066349, -0.782781, 0.544854, 0.276155, 0.039883, -0.3162, 0.091133, 0.074118, 0.158673, -0.391942, 0.432349, -0.114308, -0.33588, 0.274926, -0.002201, -0.335839, -0.532237], [-0.164219, -0.089709, 0.458604, 0.267385, 0.218635, -0.59285, -0.373562, 0.290838, -0.243963, 0.355019, 0.035133, 0.603195, 0.132443, -0.592513, -0.318257, -0.40673, 0.112232, -0.414903, -0.377775, 0.109662, 0.536834, 0.343886, -0.265675, 0.396678, 0.251469, -0.319888, 0.316557, 0.479385, -0.422834, 0.078178, -0.178404, -0.453605], [-0.033552, -0.108382, -0.130985, 0.330421, 0.437199, -0.080874, 0.376999, -0.08534, -0.041336, 0.009787, -0.0732, -0.411852, 0.124677, 0.050742, 0.136899, -0.24067, -0.14717, 0.430373, -0.273476, 0.008289, -0.095507, 0.069856, -0.228486, 0.198512, -0.144691, -0.555002, 0.176105, -0.169461, 0.171159, 0.445197, 0.23475, -0.492314], [-0.637108, -0.092416, -0.442884, -0.018353, -0.48535, -0.096766, 0.009565, 0.803921, -0.069513, -0.195981, -0.064976, -0.621251, 0.357832, 0.283385, -0.204461, -0.531852, 0.445062, -0.166786, -0.251697, 0.015953, 0.143393, -0.526128, 0.485414, -0.46214, -0.43411, 0.417867, -0.006543, -0.667327, -0.478866, -0.226964, 0.08329, 0.589624], [0.196607, 0.291906, -0.085275, 0.289652, -0.2441, -0.026467, -0.108792, -0.037337, 0.067879, -0.187803, 0.039419, -0.117825, -0.241723, -0.33729, 0.423231, -0.354821, -0.325377, -0.166252, -0.482202, 0.144048, -0.278777, 0.338621, -0.366392, -0.251282, -0.094682, 0.13456, 0.390472, -0.475423, 0.102247, 0.793248, 0.154352, -0.561877], [0.394404, 0.237093, 0.263981, 0.51155, 0.510425, -0.313874, 0.384187, 0.205235, 0.300222, -0.059305, -0.220171, -0.38134, 0.194508, -0.066987, -0.051933, 0.554976, -0.949707, 0.682545, 0.501823, -0.516207, -0.376593, 0.13797, 0.239062, 0.106737, 0.484963, -0.152278, -0.130989, -0.408692, 0.321023, 0.166533, -0.277089, -0.50234], [-0.028999, -0.199865, -0.495603, 0.417604, 0.194662, 0.186408, 0.215585, -0.295829, -0.263293, -0.097852, 0.035818, -0.529679, 0.526623, 0.052759, -0.016974, -0.052075, 0.634654, 0.204361, 0.145098, -0.436794, -0.397013, -0.454628, -0.48334, -0.236153, -0.290372, -0.313047, -0.038719, -0.613722, 0.286337, -0.048469, 0.341267, -0.206307], [0.113104, 0.245587, 0.063726, 0.182821, 0.107981, 0.104754, 0.087237, -0.206724, 0.549096, -0.017155, 0.190819, -0.134501, 0.278663, -0.283506, 0.068771, -0.185248, 0.19327, 0.333371, -0.038017, -0.278941, 0.012224, 0.131831, 0.379766, -0.208704, -0.33853, -0.045234, -0.135612, -0.525846, -0.082772, 0.05735, 0.381431, 0.100733], [-0.079233, 0.115906, 0.462552, 0.135198, 0.451825, -0.457345, 0.29656, 0.596663, 0.448398, 0.455238, 0.177076, -0.10721, 0.098152, -0.471049, 0.2843, 0.443496, -0.510645, -0.310042, -0.036778, -0.560443, 0.701925, -0.334497, -0.155182, 0.463134, -0.128618, 0.072333, -0.100837, 0.515624, 0.370155, 0.321299, -0.049048, 0.61796], [-0.11988, 0.063383, 0.273206, -0.810803, -0.800162, 0.389211, -0.970919, -0.566301, -0.323345, 0.18705, 0.038936, -0.049147, -0.326678, -0.288209, -0.235378, -0.37874, 0.907745, 0.311825, 0.025603, 0.482811, -0.42946, 0.349837, -1.062494, -0.245116, 0.238517, -0.340574, 0.444717, 0.583633, -0.946474, 0.249178, 0.441982, -0.843782], [0.599596, -0.277719, -0.787421, 0.675806, 0.61766, 0.17197, 0.271231, -0.060449, -0.505555, 0.197264, -0.570655, -0.584988, -0.341057, 0.457161, -0.437632, 0.319389, -0.350305, 0.160034, -0.308428, 1.053258, -0.015705, 0.079455, 0.697741, -0.422962, 0.173928, -0.021787, 0.091059, -0.802078, 0.42298, -0.240249, -0.405374, 0.075674], [-0.261087, 0.184844, 0.104527, -0.22681, 0.395733, -0.294587, 0.040643, 0.226636, 0.280063, 0.097894, 0.156214, 0.049602, -0.112948, 0.164743, 0.464377, 0.087127, -0.226184, -0.138664, 0.144591, -0.321237, 0.416279, 0.045828, -0.027819, -0.008879, -0.304772, -0.000651, 0.022282, 0.197249, 0.1698, 0.249419, -0.064437, 0.204646], [-0.07465, 0.135902, 0.261435, -0.550051, -0.554462, 0.211255, -0.272823, -0.397869, 0.160536, 0.061107, 0.233198, 0.120549, -0.320095, -0.043122, 0.623231, 0.201239, 0.628351, 0.153601, 0.055094, 0.424684, -0.284171, 0.09693, -0.446041, -0.409497, -0.217948, -0.238492, -0.196852, 0.131463, -0.511538, -0.117306, 0.233898, -0.77361], [0.256525, 0.030867, -0.259438, -0.228967, -0.112244, 0.255306, -0.008891, -0.041265, 0.675103, 0.385624, -0.056755, -0.147224, 0.332711, -0.057208, -0.069997, 0.263275, 0.19433, -0.321152, 0.403954, 0.374529, 0.468682, 0.205353, 0.223016, -0.022577, -0.211798, -0.229323, 0.021672, 0.385193, 0.096061, -0.061715, -0.404391, 0.289251], [-0.157684, -0.193096, -0.19942, 0.048019, -0.07858, 0.129921, 0.385343, 0.039452, -0.060995, -0.144209, -0.290167, 0.08772, 0.064985, -0.068064, -0.026316, 0.13122, -0.396644, -0.168066, -0.205617, 0.348806, -0.131912, -0.284227, 0.136421, 0.133708, 0.144258, 0.324007, -0.129051, 0.370053, 0.294713, -0.141763, 0.395133, 0.185759], [0.09282, 0.154707, -0.076121, 0.075887, 0.127009, 0.173473, -0.229835, -0.09495, 0.246886, 0.321575, -0.02216, -0.197179, 0.353532, 0.064433, 0.149063, -0.057146, -0.292468, 0.010826, 0.235703, -0.066141, -0.10928, 0.096382, 0.074164, -0.092879, -0.0248, -0.030284, 0.10692, 0.05935, 0.043945, -0.090769, -0.036534, 0.10766], [-0.465754, -0.115419, 0.004464, 0.054968, -0.211305, 0.09938, -0.166867, 0.127426, 0.262069, -0.027562, 0.179584, 0.124756, 0.093471, 0.130668, 0.218401, -0.113019, -0.145101, -0.218371, 0.444555, 0.168426, -0.127505, 0.21002, 0.157664, 0.234596, -0.19316, 0.176625, 0.178866, 0.109761, 0.273794, 0.046963, 0.231531, 0.105708], [-0.048268, -0.105271, 0.009133, -0.244344, 0.107673, -0.225263, 0.155462, 0.201855, 0.077195, 0.317582, -0.127115, 0.084346, 0.13353, -0.162815, 0.157028, 0.284696, 0.251406, 0.028327, 0.291468, -0.11783, 0.125207, -0.071769, -0.209611, -0.203197, -0.025489, -0.064708, -0.086631, -0.069322, 0.365242, -0.44129, 0.202596, -0.242263], [-0.060119, 0.20408, -0.165281, 0.192285, 0.096849, 0.023363, 0.093142, 0.349696, 0.59692, -0.026118, 0.036412, 0.041032, -0.00736, -0.00741, -0.122147, 0.207256, -0.054511, 0.058583, -0.024347, 0.091665, 0.389814, -0.096948, -0.200766, -0.293154, -0.602836, 0.004816, 0.107961, -0.004188, -0.335607, -0.055276, 0.447827, 0.09589], [-0.030424, 0.020788, 0.06688, -0.038877, 0.09284, 0.146642, 0.207705, -0.104403, -0.052463, 0.184734, 0.057062, -0.050996, 0.034234, -0.018574, -0.119454, 0.037395, 0.089249, 0.108878, 0.121764, 0.00689, 0.121997, -0.23688, 0.048128, 0.313496, -0.179079, 0.179063, 0.437059, 0.316992, 0.045624, -0.122372, 0.171598, -0.242784], [-0.123522, 0.161557, -0.076771, 0.020213, -0.224357, 0.097677, -0.007486, -0.077433, -0.114117, 0.13893, 0.043079, 0.022608, 0.065801, -0.150017, 0.00503, -0.130323, -0.087224, 0.128559, -0.400652, 0.188887, 0.027699, -0.089076, -0.182973, 0.139583, -0.043372, -0.027905, 0.020728, -0.052474, 0.185581, -0.056417, 0.013005, -0.000825], [0.237867, 0.012328, -0.040884, 0.007067, 0.110561, 0.247617, 0.140213, 0.098235, -0.008102, 0.034856, 0.01708, -0.01516, -0.078512, 0.038714, -0.316997, 0.149932, -0.201569, 0.144598, 0.014412, -0.171145, 0.080709, 0.054267, -0.099017, 0.06608, 0.027611, 0.143118, 0.253247, -0.014092, -0.061339, 0.106217, -0.004012, 0.012743], [0.106558, -0.538898, -0.066625, 0.016761, -0.25274, -0.390164, -0.084416, -0.117861, -0.043106, -0.197827, 0.144751, -0.016045, 0.117614, 0.040947, -0.077936, 0.216913, 0.227377, 0.17265, 0.259052, 0.127272, 0.058897, 0.025508, -0.261115, 0.053705, 0.335512, -0.106887, 0.145213, -0.066524, 0.001492, -0.140726, 0.308592, 0.009092], [0.203972, 0.124111, 0.090815, 0.208439, -0.029502, 0.31401, 0.190207, -0.149958, -0.003798, -0.103611, -0.013094, -0.038702, 0.035245, 0.124731, -0.071829, 0.124756, -0.115088, 0.123116, -0.263801, 0.1298, -0.148523, 0.053838, -0.132029, -0.139753, -0.075574, -0.252941, -0.059832, 0.12897, 0.075147, 0.131465, -0.120701, 0.13643], [0.102359, 0.138686, 0.127285, 0.039712, -0.065257, 0.182917, -0.027824, -0.106219, 0.259779, 0.310374, -0.497968, -0.200373, 0.267543, -0.218848, 0.099216, 0.079558, 0.130644, -0.070571, 0.21954, -0.098019, -0.164053, -0.482038, 0.182986, -0.174777, 0.163766, 0.346242, -0.263126, 0.015264, -0.231394, 0.41341, 0.074541, -0.254782], [0.219635, -0.046707, -0.081094, 0.026777, -0.005012, 0.279881, 0.048486, -0.185575, -0.034927, 0.0037, 0.031007, 0.085837, 0.13899, 0.1977, -0.042735, 0.10462, 0.017013, -0.182652, 0.177293, 0.106113, -0.182278, -0.1906, -0.131971, 0.093479, 0.210865, -0.584475, -0.020227, 0.006877, 0.110654, 0.36894, 0.139205, -0.037581], [-0.316664, 0.197563, 0.070215, -0.148091, 0.104789, -0.012164, -0.051942, 0.006398, -0.03666, 0.018061, 0.021354, -0.09226, 0.209438, -0.143714, -0.111273, 0.02197, 0.161029, -0.029083, -0.357014, 0.142056, 0.041137, -0.046318, -0.054214, -0.096121, -0.028803, 0.268984, -0.137665, -0.010018, 0.115344, -0.027917, 0.053417, -0.21151], [-0.351522, 0.026723, 0.019903, 0.055652, 0.360367, 0.054104, -0.10477, 0.249224, 0.289865, 0.233927, -0.114124, -0.070571, -0.437481, -0.387573, 0.303152, -0.319646, 0.010367, -0.127286, -0.085588, -0.083843, 0.288446, 0.300137, -0.063821, -0.068902, 0.200466, 0.072071, 0.326739, -0.197445, -0.716726, 0.202456, -0.670453, 0.264205], [0.2693, -0.167258, 0.211023, -0.045067, 0.125563, 0.078854, -0.004693, 0.023279, -0.013023, 0.057794, 0.035871, -0.059758, 0.19683, -0.075944, -0.206167, -0.409206, 0.047469, -0.052679, -0.104696, 0.086919, -0.068766, 0.032948, 0.079374, -0.087362, 0.06803, 0.078982, -0.189036, -0.022856, 0.142192, 0.223598, -0.11263, 0.093206], [-0.114818, -0.168788, 0.257587, -0.417074, -0.267463, -0.325223, -0.165819, 0.306596, 0.23795, 0.097338, -0.377823, 0.064509, 0.059524, 0.252602, 0.223831, 0.091957, 0.22453, -0.090068, -0.087128, 0.168375, -0.152014, -0.05089, -0.251548, -0.047735, 0.065081, -0.267335, -0.025112, 0.195128, -0.166477, 0.281061, 0.21561, -0.095891], [-0.128659, 0.243717, -0.10879, 0.18513, 0.019724, 0.126337, 0.047451, -0.061294, 0.095617, -0.012082, 0.442965, -0.258181, -0.13779, -0.135561, 0.098657, -0.000681, 0.103748, 0.003548, -0.266067, -0.049493, 0.246196, 0.002641, -0.027916, 0.108974, 0.238336, -0.249634, 0.177096, 0.050198, 0.017485, -0.162517, -0.031122, 0.217905], [-0.026465, 0.131199, 0.208446, -0.164499, -0.017337, 0.212034, 0.071828, -0.029587, -0.030954, 0.021563, 0.078993, -0.311219, 0.080054, -0.119913, 0.049765, 0.200593, 0.239189, -0.343438, -0.096566, -0.055842, 0.190328, 0.242775, 0.01268, 0.175214, -0.459777, 0.272992, -0.006415, 0.250005, 0.153799, -0.242528, 0.021288, -0.068887], [0.065887, -0.101555, 0.221169, 0.053418, -0.056945, -0.023876, -0.023117, -0.150596, 0.068846, 0.213455, 0.177725, -0.302241, 0.08998, -0.07928, 0.308694, 0.054888, 0.092222, -0.24184, 0.099635, 0.243777, 0.019153, -0.103032, -0.07385, -0.126864, 0.051612, -0.04977, 0.324024, -0.249544, -0.176317, 0.052528, -0.157727, 0.044232], [0.069185, -0.119493, 0.108462, 0.081265, -0.073042, 0.050518, -0.039256, 0.167776, -0.0846, 0.145502, -0.009586, -0.046013, 0.15114, 0.09883, 0.075015, 0.059605, 0.066341, 0.100975, 0.291715, 0.20923, 0.023042, 0.208587, 0.035826, 0.16468, 0.006896, 0.047727, -0.059939, -0.039646, 0.00761, -0.047647, -0.093799, -0.192419], [0.101327, 0.117563, -0.108425, 0.036132, 0.121382, -0.201052, -0.070683, 0.131245, 0.01035, -0.118843, 0.261386, -0.018354, 0.044832, -0.11439, 0.38748, 0.304155, 0.125429, 0.270505, -0.004912, -0.031803, 0.055879, -0.23899, -0.001301, 0.333068, 0.124457, -0.13948, -0.008216, -0.106065, -0.156631, -0.050896, 0.530796, 0.077114], [-0.096564, 0.0114, 0.026143, -0.007549, -0.027632, 0.119658, 0.025315, 0.184006, 0.15311, 0.252231, 0.062767, -0.453075, -0.187451, 0.153082, 0.079011, 0.013763, 0.056189, -0.207407, -0.257871, -0.039858, 0.115783, 0.087426, -0.147046, -0.304923, 0.022131, -0.107309, -0.18041, 0.180576, -0.094633, 0.154913, 0.336831, -0.023256], [0.069464, -0.184884, -0.100086, -0.046087, -0.021842, 0.202039, -0.16957, 0.066878, -0.094327, -0.043774, -0.006119, -0.1588, 0.321063, -0.119348, 0.271468, 0.125286, -0.019995, 0.234124, -0.029105, -0.094252, 0.048468, -0.279962, 0.415597, 0.179673, 0.353951, -0.258781, -0.324864, -0.090272, -0.300193, 0.072082, 0.419163, 0.191247], [0.536288, 0.130542, -0.400955, -0.137005, 0.258896, 0.079257, 0.02303, 0.137835, -0.075469, 0.417957, 0.046288, -0.054392, 0.443907, 0.299885, 0.268103, 0.089699, 0.042982, 0.062279, -0.055776, -0.08067, 0.059956, 0.095195, 0.18514, -0.072428, -0.310785, -0.076881, 0.033097, 0.0848, -0.053282, 0.256311, 0.214971, -0.017452], [-0.236808, 0.158489, -0.014704, 0.08581, 0.078382, 0.155771, 0.062117, 0.024554, -0.242261, -0.230913, 0.028272, 0.045571, 0.025029, -0.126979, 0.058918, 0.099474, 0.189683, 0.072152, 0.373775, -0.520507, 0.224161, 0.179457, -0.038981, 0.438664, 0.15675, -0.286507, -0.222855, 0.05126, 0.116443, 0.067643, -0.599553, -0.054061], [0.207668, 0.03846, -0.028185, -0.30987, 0.145065, 0.058995, -0.136948, 0.258016, 0.034732, 0.00758, 0.056738, -0.147348, -0.125253, -0.022037, 0.191871, -0.25292, -0.006421, -0.289006, -0.169604, 0.010396, 0.0187, 0.016484, -0.128205, 0.130655, 0.002748, 0.188761, 0.125825, -0.134543, 0.058875, -0.031836, -0.318845, -0.120652], [-0.177837, 0.099815, 0.014294, 0.099986, -0.143152, 0.028988, 0.127231, 0.044344, -0.179312, 0.186457, 0.0328, 0.234097, -0.111861, 0.223829, 0.337694, -0.307254, 0.105708, 0.074334, 0.247556, 0.052675, -0.044129, 0.098566, -0.136053, -0.140856, -0.281677, -0.157191, 0.069222, -0.075196, 0.151482, 0.242957, -0.298111, 0.07836]], "b": [0.408105, -0.032161, 0.141078, 0.152493, -0.039873, -0.182645, 0.000895, 0.037351, 0.094315, -0.072329, -0.033622, 0.222898, -0.011579, -0.055173, 0.316556, 0.241117, 0.362801, 0.072037, 0.277829, 0.434619, 0.021284, 0.231128, 0.433872, -0.000835, 0.3613, 0.328928, 0.228299, 0.264382, 0.37895, 0.15662, 0.208767, 0.549318]}, {"W": [[0.331422, -0.604866, -0.76399, 0.17644], [0.380989, -0.040566, -0.601038, -0.105092], [0.06474, 0.622829, -0.799517, -0.555269], [-0.603495, 0.036641, -0.116539, 0.685112], [-0.148146, 0.506986, -0.258279, 0.846388], [-0.448848, 0.288169, 0.314919, -0.287619], [-0.6501, -0.339445, 0.449714, 0.352081], [-0.608336, 0.197733, 0.369843, -0.423825], [-0.085093, -0.278691, -0.24737, 0.410209], [-0.065292, 0.497416, -0.030839, -0.254979], [-0.487213, 0.507543, -0.398839, 0.068214], [-0.638346, 0.561666, -0.811714, -0.109722], [-0.726632, 0.18983, 0.467428, -0.09487], [-0.002972, 0.091014, 0.62428, -0.319853], [0.246116, -0.347987, -0.700972, 0.138306], [0.591609, -0.470784, -0.341472, -0.015418], [-0.703375, -0.032833, 0.645461, 0.768032], [0.497514, -0.031948, -0.423676, -0.092692], [0.372437, -0.493163, 0.177032, -0.108522], [0.292059, -0.435826, 0.030453, 0.629349], [-0.106991, 0.465547, 0.377277, -0.542209], [0.463235, -0.169645, -0.306417, 0.645281], [-0.58872, -0.374712, 1.008003, 0.077398], [-0.444881, 0.338232, -0.618475, 0.048245], [0.351701, -0.061609, -0.786768, -0.012073], [0.755547, -0.317867, 0.402921, -0.257363], [-0.254406, -0.31479, -0.151367, 0.118965], [0.072331, 0.603676, -0.75369, 0.223948], [0.15335, -0.672455, -0.18814, 0.314961], [-0.183198, -0.128019, -0.387522, 0.194631], [-0.237415, -0.698229, -0.199269, 0.239695], [0.872333, -0.138543, 0.688736, -0.640072]], "b": [-0.026323, -0.149486, 0.165853, 0.090272]}], "input_dim": 45, "output_dim": 4}}, "metrics": {"key_model": {"cv_oof_acc": 0.6764, "cv_oof_macro_f1": 0.4031, "folds": [{"fold": 0, "n_val": 227, "acc": 0.6167, "macro_f1": 0.3501, "best_epoch": 120}, {"fold": 1, "n_val": 223, "acc": 0.6547, "macro_f1": 0.3626, "best_epoch": 120}, {"fold": 2, "n_val": 217, "acc": 0.7465, "macro_f1": 0.4823, "best_epoch": 120}, {"fold": 3, "n_val": 214, "acc": 0.6542, "macro_f1": 0.3566, "best_epoch": 120}, {"fold": 4, "n_val": 213, "acc": 0.7136, "macro_f1": 0.4001, "best_epoch": 120}], "rule_baseline_acc": 0.521, "rule_baseline_fold_mean_acc": 0.5216, "final_val_acc": 0.7215, "final_val_ece": 0.0579, "final_val_ece_calibrated": 0.0394, "temperature": 1.15, "n_songs": 1094}, "next_chord_model": {"cv_folds": [{"fold": 0, "n_val": 14738, "top1": 0.4106, "top3": 0.6772, "bigram_top1": 0.3505, "bigram_top3": 0.5974}, {"fold": 1, "n_val": 15741, "top1": 0.4356, "top3": 0.6948, "bigram_top1": 0.3749, "bigram_top3": 0.6251}, {"fold": 2, "n_val": 14849, "top1": 0.4225, "top3": 0.6905, "bigram_top1": 0.377, "bigram_top3": 0.6096}, {"fold": 3, "n_val": 14608, "top1": 0.4334, "top3": 0.6711, "bigram_top1": 0.3773, "bigram_top3": 0.6235}, {"fold": 4, "n_val": 16110, "top1": 0.4843, "top3": 0.7485, "bigram_top1": 0.3739, "bigram_top3": 0.6575}], "cv_oof_top1": 0.4381, "final_val_top1": 0.4583, "final_val_top3": 0.7072, "n_examples": 76046, "vocab_size": 48}, "function_model": {"cv_oof_acc": 0.9722, "cv_oof_macro_f1": 0.9742, "folds": [{"fold": 0, "n_val": 16514, "acc": 0.9834, "macro_f1": 0.9842}, {"fold": 1, "n_val": 16178, "acc": 0.9784, "macro_f1": 0.98}, {"fold": 2, "n_val": 16021, "acc": 0.9839, "macro_f1": 0.985}, {"fold": 3, "n_val": 15951, "acc": 0.9384, "macro_f1": 0.9429}, {"fold": 4, "n_val": 15957, "acc": 0.9764, "macro_f1": 0.9784}], "final_val_acc": 0.9788, "confusion_matrix": [[22406, 0, 0, 830], [0, 15031, 0, 172], [0, 0, 14295, 645], [238, 182, 173, 26649]], "classes": ["T", "SD", "D", "Other"], "n_examples": 80621, "note": "labels are deterministic theory-rule pseudo-labels; model provides context-aware probabilities"}}}; })(typeof globalThis !== "undefined" ? globalThis : this);


/* -----------------------------------------------------------------------
   >>> work/chord-models/harmony_model.js
   ----------------------------------------------------------------------- */
/* =========================================================================
   Chord Drill Studio — models/harmony_model.js
   Pure-JS forward-inference engine (zero dependencies) for the scratch-trained
   neural harmony models (Model 1):
     * key_model        : 48 -> ... -> 24 soft-max (12 major + 12 minor)
     * next_chord_model : 3 chord-token embeddings -> MLP -> next-degree soft-max
     * function_model   : 45 -> ... -> 4 (T / SD / D / Other)
   Weights are produced by train_harmony_model.py (NumPy backprop, Adam, L2)
   and loaded from HARMONY_MODEL_WEIGHTS (window global) or JSON in Node.
   Works in browsers (window.HarmonyModel) and CommonJS (module.exports).
   ========================================================================= */
(function (root, factory) {
  var api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.HarmonyModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  var VERSION = '1.0.0';
  function parser() {
    if (root && root.ChordNotationParser) return root.ChordNotationParser;
    if (typeof require === 'function') { try { return require('./notation_parser.js'); } catch (e) {} }
    return null;
  }
  function analyzer() {
    if (root && root.ChordAnalyzerModel) return root.ChordAnalyzerModel;
    if (typeof require === 'function') { try { return require('./analyzer.js'); } catch (e) {} }
    return null;
  }
  function toChords(input) {
    var P = parser();
    if (typeof input === 'string') return P.parseChart(input).chords;
    if (Array.isArray(input)) {
      if (!input.length) return [];
      if (typeof input[0] === 'string') return P.parseChordList(input).chords;
      return input;
    }
    if (input && Array.isArray(input.chords)) return input.chords;
    return [];
  }
  var PC_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var PC_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  var DEG_MAJOR = ['I', 'bII', 'II', 'bIII', 'III', 'IV', '#IV', 'V', 'bVI', 'VI', 'bVII', 'VII'];
  var DEG_MINOR = ['I', 'bII', 'II', 'III', '#III', 'IV', '#IV', 'V', 'VI', '#VI', 'VII', '#VII'];
  var FAM9_SUFFIX = ['', 'm', '7', 'maj7', 'm7', 'm7b5', 'dim', 'aug', 'sus4'];
  var FAM9_NAMES = ['maj', 'min', 'dom7', 'maj7', 'min7', 'm7b5', 'dim', 'aug', 'sus'];

  function fam9(c) {
    var f = (c.quality && c.quality.family) || 'maj';
    if (f === 'maj') return 0;
    if (f === 'min' || f === 'minmaj7') return 1;
    if (f === 'dom7') return 2;
    if (f === 'maj7') return 3;
    if (f === 'min7') return 4;
    if (f === 'm7b5') return 5;
    if (f === 'dim' || f === 'dim7') return 6;
    if (f === 'aug') return 7;
    if (f === 'sus') return 8;
    return 0;
  }
  function relRoot(c, tonic) { return ((c.rootPc - tonic) % 12 + 12) % 12; }
  function isNoC(c) { return !c || c.isNoChord || c.rootPc == null; }

  /* --------------------------------------------- key model feature extraction */
  function keyFeatures(chords) {
    var pc = new Array(12).fill(0), rootH = new Array(12).fill(0), bassH = new Array(12).fill(0);
    var first = new Array(12).fill(0), last = new Array(12).fill(0);
    var pcSum = 0, rootSum = 0, bassSum = 0, firstSet = false, lastPc = null;
    for (var i = 0; i < chords.length; i++) {
      var c = chords[i];
      if (isNoC(c)) continue;
      (c.tones || []).forEach(function (t) { pc[t] += 1; pcSum += 1; });
      rootH[c.rootPc] += 1; rootSum += 1;
      bassH[c.bassPc] += 1; bassSum += 1;
      if (!firstSet) { first[c.rootPc] = 1; firstSet = true; }
      lastPc = c.rootPc;
    }
    if (lastPc != null) last[lastPc] = 1;
    var out = [];
    for (var k = 0; k < 12; k++) out.push(pcSum ? pc[k] / pcSum : 0);
    for (var k2 = 0; k2 < 12; k2++) out.push(rootSum ? rootH[k2] / rootSum : 0);
    for (var k3 = 0; k3 < 12; k3++) out.push(bassSum ? bassH[k3] / bassSum : 0);
    for (var k4 = 0; k4 < 12; k4++) out.push(first[k4]);
    for (var k5 = 0; k5 < 12; k5++) out.push(last[k5]);
    return out;
  }

  /* --------------------------------------------- MLP forward (float64) */
  function forwardMLP(mlp, x) {
    var a = x, layers = mlp.layers;
    for (var li = 0; li < layers.length; li++) {
      var W = layers[li].W, b = layers[li].b;
      var out = new Array(b.length).fill(0);
      for (var r = 0; r < W.length; r++) {
        var ar = a[r];
        if (ar === 0) continue;
        var Wr = W[r];
        for (var c = 0; c < b.length; c++) out[c] += ar * Wr[c];
      }
      for (var c2 = 0; c2 < b.length; c2++) out[c2] += b[c2];
      if (li < layers.length - 1) {
        if (mlp.activation === 'relu') { for (var k = 0; k < out.length; k++) if (out[k] < 0) out[k] = 0; }
        else if (mlp.activation === 'tanh') { for (var k2 = 0; k2 < out.length; k2++) out[k2] = Math.tanh(out[k2]); }
      }
      a = out;
    }
    return a;
  }
  function standardize(x, mean, std) {
    var out = new Array(x.length);
    for (var i = 0; i < x.length; i++) out[i] = (x[i] - mean[i]) / std[i];
    return out;
  }
  function softmax(logits) {
    var mx = -Infinity, i;
    for (i = 0; i < logits.length; i++) if (logits[i] > mx) mx = logits[i];
    var s = 0, e = new Array(logits.length);
    for (i = 0; i < logits.length; i++) { e[i] = Math.exp(logits[i] - mx); s += e[i]; }
    for (i = 0; i < logits.length; i++) e[i] /= s;
    return e;
  }
  function entropy(probs) {
    var h = 0;
    for (var i = 0; i < probs.length; i++) if (probs[i] > 1e-12) h -= probs[i] * Math.log(probs[i]);
    return h;
  }

  /* --------------------------------------------- state / weight loading */
  var W = null;
  function setWeights(w) { W = w; }
  function loadDefaultWeights() {
    if (W) return W;
    if (root && root.HARMONY_MODEL_WEIGHTS) { W = root.HARMONY_MODEL_WEIGHTS; return W; }
    if (typeof require === 'function') {
      try { W = require('./harmony_model_weights.json'); return W; } catch (e) {}
    }
    return null;
  }
  function isLoaded() { return !!loadDefaultWeights(); }
  function info() {
    var w = loadDefaultWeights();
    return w ? { model_version: w.model_version, created: w.created, metrics: w.metrics || null, file: 'harmony_model_weights.json' } : null;
  }

  /* ---------------------------------------------------------- key inference */
  function predictKey(input) {
    var w = loadDefaultWeights();
    if (!w) throw new Error('harmony weights not loaded');
    var chords = toChords(input);
    var feats = keyFeatures(chords);
    var x = standardize(feats, w.key_model.mlp.mean, w.key_model.mlp.std);
    var logits = forwardMLP(w.key_model.mlp, x);
    var probs = softmax(logits);
    var classes = w.key_model.classes;
    var rows = classes.map(function (cl, i) { return { tonic: cl.tonic, mode: cl.mode, name: cl.name, prob: probs[i] }; });
    rows.sort(function (a, b) { return b.prob - a.prob; });
    return {
      top: rows[0], top3: rows.slice(0, 3), probs: probs,
      classes: classes.map(function (c) { return c.name; }),
      entropy: entropy(probs), confidence: rows[0].prob,
      features: feats
    };
  }

  /* ------------------------------------------------ next-chord model */
  function tokenIdFor(chords, i, tonic, w) {
    var c = chords[i];
    if (isNoC(c)) return w.next_chord_model.unk_id;
    var tok = relRoot(c, tonic) + ':' + fam9(c);
    var idx = w.next_chord_model.vocab.indexOf(tok);
    return idx >= 0 ? idx : w.next_chord_model.unk_id;
  }
  function nextFeatures(chords, tonic, w) {
    var ctx = w.next_chord_model.context, embDim = w.next_chord_model.emb_dim;
    var ids = [];
    for (var i = 0; i < chords.length; i++) if (!isNoC(chords[i])) ids.push(tokenIdFor(chords, i, tonic, w));
    var last = ids.slice(Math.max(0, ids.length - ctx));
    while (last.length < ctx) last.unshift(w.next_chord_model.unk_id);
    var x = [];
    last.forEach(function (id) {
      var row = w.next_chord_model.emb[id];
      for (var k = 0; k < embDim; k++) x.push(row[k]);
    });
    return { x: x, contextIds: last, contextTokens: last.map(function (id) { return id === w.next_chord_model.unk_id ? '<UNK>' : w.next_chord_model.vocab[id]; }) };
  }
  function decodeToken(tok, tonic, mode) {
    var p = tok.split(':');
    var rel = parseInt(p[0], 10), f = parseInt(p[1], 10);
    var degName = (mode === 'minor' ? DEG_MINOR : DEG_MAJOR)[rel] || '';
    var example = PC_SHARP[((tonic + rel) % 12 + 12) % 12] + FAM9_SUFFIX[f];
    return { relRoot: rel, family: FAM9_NAMES[f], degreeLabel: degName, exampleChord: example };
  }
  function predictNext(input, keyInfo) {
    var w = loadDefaultWeights();
    if (!w) throw new Error('harmony weights not loaded');
    var chords = toChords(input);
    var tonic = null, mode = 'major';
    if (keyInfo && keyInfo.tonic != null) { tonic = keyInfo.tonic; mode = keyInfo.mode || 'major'; }
    else {
      var A = analyzer();
      var k = A ? A.estimateKey(chords) : null;
      if (k) { tonic = k.tonic; mode = k.mode; } else tonic = 0;
    }
    var nf = nextFeatures(chords, tonic, w);
    var logits = forwardMLP(w.next_chord_model.mlp, nf.x);
    var probs = softmax(logits);
    var rows = w.next_chord_model.vocab.map(function (tok, i) {
      var d = decodeToken(tok, tonic, mode);
      d.token = tok; d.prob = probs[i]; return d;
    });
    rows.sort(function (a, b) { return b.prob - a.prob; });
    return { key: { tonic: tonic, mode: mode }, contextTokens: nf.contextTokens, predictions: rows.slice(0, 5), top: rows[0],
      probs: probs, entropy: entropy(probs) };
  }

  /* ------------------------------------------------ function model */
  function functionFeatures(chord, prev, nxt, tonic) {
    var x = new Array(45).fill(0);
    if (isNoC(chord)) return x;
    x[relRoot(chord, tonic)] = 1;
    x[12 + fam9(chord)] = 1;
    if (prev && !isNoC(prev)) x[21 + relRoot(prev, tonic)] = 1;
    if (nxt && !isNoC(nxt)) x[33 + relRoot(nxt, tonic)] = 1;
    return x;
  }
  function predictFunction(input, keyInfo) {
    var w = loadDefaultWeights();
    if (!w) throw new Error('harmony weights not loaded');
    var chords = toChords(input);
    var tonic = null, mode = 'major';
    if (keyInfo && keyInfo.tonic != null) { tonic = keyInfo.tonic; mode = keyInfo.mode || 'major'; }
    else {
      var A = analyzer();
      var k = A ? A.estimateKey(chords) : null;
      if (k) { tonic = k.tonic; mode = k.mode; } else tonic = 0;
    }
    var classes = w.function_model.classes;
    var mean = w.function_model.mlp.mean, std = w.function_model.mlp.std;
    return chords.map(function (c, i) {
      if (isNoC(c)) return { index: i, chord: c.canonical, neural: { probs: { T: 0, SD: 0, D: 0, Other: 1 }, top: 'Other', confidence: 1 } };
      var f = functionFeatures(c, i > 0 ? chords[i - 1] : null, i + 1 < chords.length ? chords[i + 1] : null, tonic);
      var x = standardize(f, mean, std);
      var probs = softmax(forwardMLP(w.function_model.mlp, x));
      var best = 0;
      for (var k2 = 1; k2 < probs.length; k2++) if (probs[k2] > probs[best]) best = k2;
      var obj = {};
      classes.forEach(function (cl, ci) { obj[cl] = probs[ci]; });
      return { index: i, chord: c.canonical, neural: { probs: obj, top: classes[best], confidence: probs[best], entropy: entropy(probs) } };
    });
  }

  return {
    VERSION: VERSION, setWeights: setWeights, loadDefaultWeights: loadDefaultWeights, isLoaded: isLoaded, info: info,
    keyFeatures: keyFeatures, functionFeatures: functionFeatures, nextFeatures: nextFeatures,
    forwardMLP: forwardMLP, softmax: softmax, standardize: standardize, fam9: fam9,
    predictKey: predictKey, predictNext: predictNext, predictFunction: predictFunction
  };
});


/* -----------------------------------------------------------------------
   >>> work/chord-models/genre_model_weights.js
   ----------------------------------------------------------------------- */
/* Auto-generated by train_genre_model.py — do not edit */
(function (root) { root.GENRE_MODEL_WEIGHTS = {"model_version": "genre-1.0.0", "created": "2026-12-20", "description": "Scratch-trained 2-layer MLP genre classifier (NumPy backprop) + pure JS inference in genre_model.js", "trained_classes": ["jazz", "folk", "pop", "rock"], "class_labels_jp": {"jazz": "ジャズ", "folk": "フォーク・トラディショナル", "pop": "ポップス", "rock": "ロック"}, "numeric_features": ["seventh_rate", "maj7_rate", "min7_rate", "dom7_rate", "m7b5_rate", "dim_rate", "dim7_rate", "aug_rate", "tension_rate", "triad_rate", "sus4_rate", "sus2_rate", "add9_rate", "non_diatonic_rate", "modulations_per_100", "ii_v_i_rate", "slash_rate", "minor_chord_rate", "major_chord_rate", "avg_chord_density", "unique_chord_ratio", "dom7_to_I_rate", "blues_score", "outou_score", "komuro_score", "marusa_score", "canon_score", "pop_punk_score", "reverse_cycle_score", "cliche_score", "avg_tensions_per_chord", "avg_bass_motion_norm", "chord_count_norm"], "ngram_vocab": ["I", "IV", "V", "V7", "I>IV", "IV>I", "V7>I", "V>I", "Im", "I>V", "I>IV>I", "bVII", "VIm", "IIm", "IV>V", "I>V7", "IV>I>IV", "I>V7>I", "bVI7", "I>V>I", "bVI", "V7>I>IV", "V>I>V", "V7>I>V7", "IV>V>I", "bIIIm", "V>IV", "bII7", "I>VIm", "V>I>IV", "IV>V7", "IVm", "IV>I>V", "IV>V7>I", "bIII", "I7", "I>IV>V7", "II7", "bIIm", "IIIm", "I>IV>V", "bIIIm>bVI7", "Vm", "bIIM7", "bVII7", "IV7", "bII", "IIm7", "IIm>V7", "#IV7", "VI7", "V>IV>I", "I>IIm", "I>bVII", "Im>bVII", "bVII>Im", "VIm>IV", "IIm>V7>I", "I>V>IV", "II", "VIm7", "bVII>IV", "Im7", "bIII7", "VII", "bVI>bVII", "V>VIm", "#IVm", "bVI7>bIIM7", "bVII>I", "III7", "IV>I>V7", "bII7>#IV7", "IIIm7", "bVII7>bIIIm", "bVII>bVI", "VII>Im", "bVI>Im", "VII7", "bVIIm", "IM7", "VI", "IIm>V", "V7>I>VIm", "IV>V>IV", "#IV7>bII7", "bVII>Im>bVII", "V>I>VIm", "Im>bVI", "bVII7>bIIIm>bVI7", "bII7>#IV7>bII7", "IVm7", "VIm>IV>V", "I>VIm>IV", "bVI7>bII7", "bVI>bVII>Im", "I>IIm>V7", "bII6", "VIm>I", "bIIIm>bVI7>bIIM7", "V>Im", "I5", "VIm>IIm", "Im>IVm", "V>IV>V", "II7>V7", "VIm>V7", "Im>bVII>bVI", "I>bVII>I", "VIm>V", "Vm7", "bVII>IV>I", "III", "VIm>V7>I", "IVM7", "IIIm>IIm", "bVII>I>bVII", "#IV", "Im>Vm", "bIII>IV", "IV>IIm", "IV>bVII", "V7>I>IIm", "Im>bVII>Im", "I7>IV", "bVIm", "I>bVII>IV", "bVI7>bII", "IIm>IV", "Vm>Im", "I>V>VIm", "I>I7", "II7>V7>I", "Im>IV", "I6", "bIII7>bVI7", "IIm>V>I", "V7>Im", "IV>I>bVII", "VI7>bIIm", "IIm7>V7", "IIm>IIIm", "I>I", "IIm>I", "Iadd9", "Im>bVI>bVII", "VIIm", "#IVM7", "II>V", "IV6", "IV>I>IIm", "IV>I>VIm", "V>IIm", "bVII>Im>bVI", "bVIm>bII7", "I>IIm7", "bVI>Im>bVII", "#IV7>bII7>#IV7", "I>VIm>V7", "IVm>bVII7", "I>VIm>I", "V7>I>V", "V9sus4", "bIII>bVI", "bVII7>bIII7", "IIm>IIIm>IIm", "V>bVII", "VIm>IV>I", "I>I7>IV", "IIIm>IIm>IIIm", "IVadd9", "bVII>bVI>bVII", "II7>V", "Im>Vm>Im", "V7sus4", "bVI7>bII6", "IV>VIm", "V>VIm>IV", "I>VIm>V", "IV>bIII", "VIm>I>VIm", "Im>IV7", "bVIM7", "I>IIm>V", "Im7>IV7", "Im>bIII", "I>IIIm", "bVI7>bII7>#IV7", "bIII>bVII", "bIIIm>bVI7>bII7", "I>IV>IIm", "IV>Im", "IV>V>VIm", "IVm>Im", "I>VIm>IIm", "Im>VII", "IVm7-5", "IIIm>VIm", "IV>Vm", "VM7", "III7>VIm", "V6", "Im>VII>Im", "IIIm>IV", "I>II7", "IIIm7-5", "bVI>bIII", "VIm>V>IV", "I7>IV7", "#VI7", "IV7>Im7", "IVm6", "I>VIm7", "IVm>bVII7>bIIIm", "IIM7", "IV7>Im7>IV7", "Im7>IV7>Im7", "Im>V7", "VIm>IIIm", "bIIm>#IVm", "bVII>bVI>Im", "IIm7>I", "V7>I7", "VI>VII", "VI>VII>Im", "bVIIm>bIII7", "I>VI7", "IV>bVII>IV", "IV7>bVIIm", "VIm>IIm>V7", "Vm>IV", "I>V>IIm", "IV>IIIm", "bIIIm>bVI7>bII6", "#IVm>VII7", "I>bIII", "IV7>I7", "IV7>VII", "IV7>VII>Im", "Im>IV7>VII", "Vm>Im>Vm", "VIM7", "VIm>II7", "IVm>V", "V>II", "VI7>II7", "bII7>bVI7", "bVII7>bIII7>bVI7", "#IV>bII", "IIm7>V7>I", "Im>IVm>Im", "Im>Im7", "bII7>#IVM7", "Im>V7>Im", "V7>IM7", "IV>bVI", "Vsus4", "I>II", "I7>IV>I", "Im7-5", "V>I>IIm", "V>bVII>IV", "V>IVadd9", "VII>Im>VII", "I7>V7", "bVI7>bII7>bVI7", "IIm7-5", "IVm>Vm", "I>Vm7", "VIIm7", "bIIIM7", "I>I>IV", "I>II7>V7", "I>IV>bVII", "I>V6", "IIIm7>IIm7", "IVm>I", "Im>V", "VII>Im>Vm", "bIIIm7", "#VII7", "IV>IIm>V7", "bIIM7>bVII7", "bVII7b9", "bII7>bVI7>bII7", "bVII>V", "IIIM7", "Im7>Im", "V7>I>I7", "V>VIm>V7", "VIm7>IV", "bVIIm7", "IV5", "bII>bVI", "bIII7>bIIIm", "bVII>I>IV", "I7sus4", "IIm>IV>I", "Im>VI", "bII>bVI7", "bVII>bIII", "Im>IV>bIII", "bIII>Im", "V>V7", "bIIm>#IV7", "bVIm>bII7>#IVM7", "I>IIm7>I", "III7>VIM7", "IIm7>IV", "IVm>Im>IVm", "Isus4", "V6>VIm", "V9sus4>I", "#VIIm", "I6>IV", "IIIm>VI7", "Im>VI>VII", "VII>Im>VI", "bII7>bVII7", "IIIm7>VI7"], "ngram_idf": [1.476213, 1.520118, 1.769639, 1.866332, 1.868874, 1.926481, 2.14559, 2.172802, 2.859077, 2.32523, 2.211472, 2.695189, 2.197236, 2.132256, 2.644186, 2.569684, 2.730695, 2.622327, 2.59041, 2.930028, 3.160552, 2.695189, 3.133153, 2.998496, 2.944843, 2.893923, 2.805731, 2.937409, 2.901041, 2.799258, 3.115295, 2.780088, 2.967486, 3.179244, 3.278335, 2.611575, 3.435964, 2.554416, 3.435964, 2.975149, 3.21771, 3.071999, 3.267972, 3.288806, 2.845471, 3.006401, 3.160552, 3.237513, 2.886856, 3.115295, 2.944843, 3.267972, 2.852251, 3.78224, 4.475387, 4.231765, 3.473235, 3.022402, 3.411866, 3.237513, 3.623176, 3.594188, 4.058494, 3.106485, 4.231765, 4.231765, 3.331824, 3.288806, 3.653029, 3.971482, 3.21771, 3.247563, 3.89144, 3.668296, 3.423843, 4.510479, 4.898244, 4.846951, 3.354047, 3.376775, 3.653029, 3.950863, 3.331824, 3.853699, 3.799632, 4.259164, 5.00947, 3.799632, 4.623807, 3.6838, 4.287335, 4.036021, 4.105014, 4.014042, 3.89144, 4.798161, 3.460657, 4.058494, 3.950863, 3.910858, 4.707189, 4.898244, 3.400032, 4.510479, 3.950863, 3.342874, 4.129111, 5.134633, 4.623807, 4.179122, 4.153804, 4.287335, 3.93066, 4.287335, 3.910858, 4.584587, 4.707189, 3.765146, 4.751641, 4.408696, 3.748339, 4.153804, 3.637991, 5.277734, 3.400032, 3.950863, 4.584587, 3.715549, 4.408696, 4.798161, 3.910858, 3.435964, 3.608577, 4.623807, 4.510479, 3.748339, 3.668296, 4.376947, 4.664629, 4.376947, 4.081483, 5.203626, 3.992536, 3.93066, 5.070095, 5.203626, 4.058494, 3.910858, 4.105014, 4.475387, 3.817332, 4.036021, 4.408696, 5.357777, 4.287335, 4.441486, 5.763242, 4.408696, 5.357777, 3.950863, 5.00947, 3.668296, 4.898244, 5.070095, 3.93066, 6.456389, 4.475387, 4.751641, 3.623176, 6.456389, 5.203626, 5.357777, 3.89144, 5.203626, 4.441486, 4.376947, 4.316323, 4.898244, 5.203626, 4.952312, 5.203626, 5.070095, 4.584587, 4.081483, 5.540098, 5.134633, 4.441486, 4.408696, 4.751641, 4.475387, 4.231765, 4.846951, 4.546846, 4.846951, 3.853699, 5.134633, 4.510479, 4.231765, 5.444788, 4.798161, 4.376947, 4.898244, 5.203626, 4.441486, 3.950863, 4.475387, 4.846951, 5.00947, 4.846951, 4.707189, 5.896773, 5.763242, 4.952312, 4.287335, 4.441486, 6.744071, 6.744071, 4.798161, 4.546846, 4.751641, 5.763242, 4.664629, 4.376947, 6.744071, 6.744071, 4.287335, 4.798161, 4.898244, 4.376947, 4.179122, 5.203626, 5.134633, 4.898244, 4.584587, 4.546846, 4.952312, 5.357777, 7.149536, 7.149536, 7.149536, 5.645459, 4.798161, 4.058494, 5.540098, 4.798161, 4.751641, 4.623807, 4.179122, 4.798161, 4.623807, 5.203626, 5.357777, 4.623807, 4.952312, 4.316323, 5.134633, 4.664629, 4.510479, 4.179122, 4.952312, 4.510479, 5.00947, 5.763242, 5.645459, 5.277734, 4.846951, 4.751641, 5.540098, 5.763242, 4.798161, 4.751641, 4.584587, 4.376947, 4.898244, 5.645459, 5.277734, 4.584587, 5.203626, 5.896773, 4.846951, 4.751641, 4.952312, 5.444788, 5.070095, 4.846951, 5.277734, 4.846951, 5.896773, 4.105014, 4.952312, 5.203626, 4.623807, 5.763242, 5.070095, 4.441486, 5.00947, 5.203626, 5.540098, 6.456389, 4.546846, 4.707189, 6.456389, 5.540098, 4.346176, 4.952312, 4.898244, 5.203626, 5.134633, 5.357777, 5.444788, 5.540098, 5.763242, 5.645459, 5.277734, 6.050924, 4.751641, 6.744071, 6.456389, 4.846951, 4.751641], "ngram_scopes": [1, 2, 3], "ngram_tfidf_formula": "(1 + ln(count)) * idf, 0 if absent", "mlp": {"mean": [0.33476, 0.03323, 0.0372, 0.23534, 0.01089, 0.00891, 0.00424, 0.00363, 0.03203, 0.64792, 0.01432, 0.00085, 0.00525, 0.24479, 6.7259, 0.04985, 0.0375, 0.21999, 0.50606, 74.72222, 0.17754, 0.04113, 0.0, 0.00027, 0.01143, 0.00024, 0.0, 0.00366, 0.11261, 0.01807, 0.04876, 0.61246, 0.76501, 3.44836, 2.88732, 2.5013, 2.22472, 2.24061, 2.14903, 1.93344, 1.81856, 1.46635, 1.62086, 1.70466, 1.46623, 1.71848, 1.69892, 1.41007, 1.31711, 1.24736, 1.25663, 1.38255, 1.05702, 1.01961, 1.09789, 0.87178, 0.91712, 1.09174, 1.16373, 1.13039, 1.04142, 0.98423, 1.09458, 0.77684, 1.07377, 1.00514, 0.74194, 0.86784, 1.03488, 0.61967, 1.08071, 0.83782, 0.89405, 0.88102, 0.95947, 0.78175, 0.87207, 0.9832, 0.83305, 0.88094, 0.8626, 0.96171, 0.83594, 0.90297, 0.78522, 0.9509, 0.62201, 0.45394, 0.51787, 0.70496, 0.87331, 0.73573, 0.74978, 0.65249, 0.68998, 0.49827, 0.73666, 0.39254, 0.47265, 0.68617, 0.7019, 0.62306, 0.52452, 0.7288, 0.70322, 0.54779, 0.58484, 0.641, 0.36368, 0.26682, 0.3037, 0.629, 0.60821, 0.57159, 0.46647, 0.63757, 0.39955, 0.51451, 0.43585, 0.27839, 0.50142, 0.3343, 0.54694, 0.42481, 0.46138, 0.45879, 0.46076, 0.46692, 0.31149, 0.59, 0.44662, 0.4318, 0.49737, 0.29757, 0.2851, 0.59107, 0.34869, 0.47655, 0.56775, 0.31885, 0.26071, 0.33925, 0.38323, 0.39726, 0.39344, 0.47906, 0.29173, 0.43987, 0.27827, 0.3026, 0.46643, 0.28151, 0.32425, 0.47299, 0.39393, 0.50636, 0.21879, 0.53194, 0.42436, 0.32851, 0.46583, 0.32385, 0.27462, 0.41248, 0.49165, 0.47086, 0.27119, 0.33468, 0.44448, 0.47396, 0.36419, 0.2946, 0.36719, 0.37934, 0.16395, 0.37168, 0.39849, 0.2455, 0.21628, 0.37592, 0.41056, 0.37106, 0.31603, 0.41885, 0.34793, 0.29684, 0.20117, 0.34021, 0.31951, 0.14911, 0.30622, 0.13109, 0.3935, 0.21475, 0.41505, 0.26697, 0.20631, 0.37308, 0.07187, 0.30954, 0.24657, 0.41568, 0.06709, 0.2044, 0.19679, 0.36797, 0.18587, 0.30619, 0.296, 0.32522, 0.23777, 0.18933, 0.19729, 0.18943, 0.16513, 0.27457, 0.34769, 0.1381, 0.21542, 0.28116, 0.29291, 0.26684, 0.28397, 0.31183, 0.25141, 0.28216, 0.24392, 0.37087, 0.20322, 0.28192, 0.31009, 0.15113, 0.23041, 0.303, 0.2253, 0.19259, 0.28005, 0.33648, 0.26376, 0.2372, 0.18807, 0.24479, 0.22288, 0.08743, 0.11654, 0.21606, 0.30053, 0.26503, 0.07118, 0.07118, 0.24654, 0.26329, 0.24096, 0.10571, 0.2378, 0.25351, 0.05729, 0.05729, 0.26744, 0.22544, 0.22521, 0.25161, 0.30817, 0.1697, 0.16891, 0.20975, 0.23672, 0.2485, 0.19562, 0.183, 0.0425, 0.0425, 0.0425, 0.13721, 0.22498, 0.2976, 0.14855, 0.22213, 0.21888, 0.22598, 0.27793, 0.19431, 0.21776, 0.18042, 0.1367, 0.23784, 0.21678, 0.26124, 0.18748, 0.2347, 0.24898, 0.27694, 0.20415, 0.25077, 0.20289, 0.10328, 0.11764, 0.16712, 0.20499, 0.20895, 0.13164, 0.09839, 0.20477, 0.21868, 0.21077, 0.24599, 0.2078, 0.13522, 0.16597, 0.22678, 0.15903, 0.09276, 0.20324, 0.2151, 0.19444, 0.1494, 0.18102, 0.19163, 0.16044, 0.19652, 0.09968, 0.26568, 0.17644, 0.15017, 0.2176, 0.12827, 0.16296, 0.22988, 0.17679, 0.1871, 0.1132, 0.06652, 0.21131, 0.19747, 0.05916, 0.12952, 0.24217, 0.18074, 0.18709, 0.15746, 0.17736, 0.15995, 0.14371, 0.12503, 0.12262, 0.12791, 0.16858, 0.10188, 0.18155, 0.05436, 0.05894, 0.1672, 0.19658], "std": [0.29823, 0.08143, 0.09893, 0.23758, 0.03823, 0.02949, 0.02206, 0.02262, 0.08247, 0.30144, 0.07484, 0.0081, 0.03123, 0.32123, 5.93434, 0.1172, 0.08682, 0.19089, 0.30091, 102.76105, 0.13426, 0.12568, 1.0, 0.00567, 0.07316, 0.00736, 1.0, 0.04943, 0.1708, 0.06378, 0.12885, 0.14506, 0.26968, 2.85471, 2.6727, 2.9716, 2.8294, 2.89843, 2.93848, 3.03321, 2.99946, 3.68691, 2.95618, 2.8815, 3.37785, 2.84516, 2.66144, 3.09948, 2.75849, 2.98894, 2.72879, 2.94616, 2.82577, 3.11931, 2.51526, 2.63533, 2.50712, 2.89221, 2.92877, 2.76607, 2.79324, 2.61494, 2.70221, 2.29523, 2.59328, 2.71836, 2.26222, 2.82226, 2.32211, 2.18746, 2.29612, 2.9001, 2.47053, 2.7466, 2.69655, 2.57207, 2.76813, 2.46999, 2.37075, 2.60903, 2.66765, 2.41555, 2.48398, 2.40826, 2.53548, 2.34811, 2.65375, 2.75562, 2.74559, 2.53917, 2.36657, 2.52912, 2.38307, 2.53977, 2.58018, 2.4928, 2.18618, 2.21266, 2.53458, 2.26667, 2.27503, 2.43969, 2.45533, 2.24023, 2.1676, 2.40975, 2.33415, 2.21247, 2.315, 2.07385, 2.30772, 2.10702, 2.09505, 2.24916, 2.16612, 2.08174, 1.81112, 2.1997, 2.33121, 2.26562, 2.16156, 2.23838, 2.16703, 2.30261, 2.22529, 2.26372, 2.20111, 2.13445, 2.25915, 2.0568, 2.19798, 2.07175, 2.20937, 2.12222, 2.22214, 1.98634, 2.1754, 2.17112, 1.89697, 1.70941, 2.21331, 2.21589, 2.06592, 2.06747, 2.1762, 2.14408, 1.68997, 2.03882, 1.85378, 2.09689, 1.95948, 2.02705, 2.00048, 1.95836, 2.04408, 1.94816, 2.07076, 1.8016, 1.9785, 2.10637, 1.90735, 1.95298, 2.01715, 1.88652, 1.72676, 1.81153, 1.88942, 2.05593, 1.85645, 1.85445, 2.05667, 2.02253, 2.06711, 1.89266, 1.57823, 1.82116, 1.84664, 2.00703, 1.94674, 1.85942, 1.84216, 1.85942, 1.94543, 1.78218, 1.71641, 1.78873, 1.95486, 1.87998, 1.90185, 1.85628, 1.83702, 1.42321, 1.7907, 1.81355, 1.63847, 1.97549, 1.78316, 1.71497, 1.41881, 1.87631, 1.80105, 1.59111, 1.37395, 1.83196, 1.88787, 1.66249, 1.74562, 1.83656, 1.76093, 1.81421, 1.82672, 1.7476, 1.6537, 1.76181, 1.47038, 1.78639, 1.70031, 1.5997, 1.85592, 1.73583, 1.75252, 1.8595, 1.75711, 1.67774, 1.82954, 1.76605, 1.79887, 1.59135, 1.73122, 1.73955, 1.67488, 1.64115, 1.71066, 1.7244, 1.74553, 1.69884, 1.68752, 1.53656, 1.64623, 1.74893, 1.57506, 1.78595, 1.59735, 1.39783, 1.53135, 1.70582, 1.63253, 1.5991, 1.53829, 1.53829, 1.74111, 1.65826, 1.68165, 1.48371, 1.61526, 1.52238, 1.33339, 1.33339, 1.50877, 1.6467, 1.70852, 1.50739, 1.56015, 1.57625, 1.51099, 1.61598, 1.56875, 1.58581, 1.60437, 1.74673, 1.29964, 1.29964, 1.29964, 1.58443, 1.63929, 1.45309, 1.62169, 1.60382, 1.57937, 1.53313, 1.45474, 1.47307, 1.4882, 1.61484, 1.46639, 1.57083, 1.65866, 1.4859, 1.611, 1.57077, 1.5326, 1.42965, 1.58578, 1.5286, 1.61976, 1.40931, 1.40162, 1.59073, 1.54091, 1.51902, 1.48135, 1.31234, 1.50976, 1.53931, 1.42168, 1.42905, 1.56533, 1.55648, 1.56079, 1.4687, 1.49588, 1.30216, 1.53151, 1.51802, 1.5287, 1.5543, 1.52143, 1.46686, 1.51274, 1.46562, 1.41395, 1.31077, 1.41321, 1.43772, 1.44276, 1.55799, 1.44332, 1.39112, 1.47194, 1.60884, 1.30119, 1.28671, 1.37267, 1.40605, 1.22233, 1.4729, 1.36221, 1.45511, 1.46026, 1.43479, 1.5192, 1.52458, 1.46138, 1.39617, 1.49798, 1.45823, 1.53596, 1.44988, 1.34299, 1.2518, 1.1988, 1.3499, 1.41129], "activation": "relu", "layers": [{"W": [[0.06928, 0.02361, 0.11305, -0.07426, 0.11493, 0.06653, 0.03744, 0.05144, -0.17535, -0.06268, -0.01911, -0.04016, 0.12562, -0.05255, 0.06358, 0.07784, 0.04945, 0.06675, -0.031, -0.11774, -0.04588, -0.0719, -0.14789, -0.03259, -0.01442, 0.19385, -0.06961, 0.11577, 0.0384, 0.01746, 0.04103, 0.05828, -0.01159, 0.00622, -0.06437, -0.18781, -0.08426, -0.00989, 0.10606, 0.09986], [0.1033, 0.01988, 0.06857, -0.018, -0.1844, 0.01799, 0.0018, 0.11448, -0.06656, -0.08625, -0.05904, -0.14405, 0.08329, -0.03453, -0.16071, 0.1116, -0.01882, -0.17154, 0.09326, 0.02472, -0.00673, 0.04091, 0.04469, -0.04585, 0.03925, -0.03941, 0.07468, -0.01675, 0.02253, 0.02781, -0.10685, 0.10161, 0.04621, -0.09654, 0.04517, -0.10586, -0.1208, 0.07145, -0.0565, 0.1075], [0.02873, 0.14262, -0.0305, -0.17342, -0.00414, 0.04992, -0.00133, -0.03155, -0.1761, -0.02564, 0.03843, 0.0866, 0.14419, 0.05087, -0.07295, -0.02085, 0.06335, -0.0256, 0.08384, -0.09217, -0.09536, -0.0086, -0.07006, -0.06058, -0.06545, -0.05573, -0.07284, -0.09253, 0.11457, 0.10588, -0.06772, 0.09435, -0.00359, -0.06446, 0.03224, -0.06314, -0.00383, 0.06265, 0.00783, 0.07503], [0.03839, -0.07088, 0.10083, 0.04702, 0.05149, -0.07935, 0.01701, -0.06277, -0.02569, -0.03305, -0.02055, 0.20367, 0.06283, -0.03688, -0.13742, -0.00454, -0.06539, 0.02077, 0.00711, -0.09758, 0.03583, 0.01568, -0.08666, -0.00931, -0.08486, -0.04408, -0.00759, 0.01994, -0.04175, -0.03531, 0.06354, 0.08382, -0.1323, 0.02768, -0.05185, -0.143, -0.00813, 0.02491, -0.19543, -0.03749], [-0.00743, -0.09121, 0.09443, 0.00877, 0.06419, -0.04509, -0.06354, -0.051, -0.15159, 0.02516, -0.09896, 0.13137, 0.00583, -0.03306, -0.1505, 0.04739, -0.10184, -0.14516, -0.01007, -0.20354, 0.04276, 0.0806, 0.13185, -0.00747, 0.0164, 0.07379, 0.06547, 0.03324, 0.02355, -0.04828, -0.01073, 0.05033, -0.00171, 0.06551, -0.00393, -0.02938, 0.03142, -0.04436, 0.03333, -0.00066], [-0.0953, -0.0014, -0.07008, -0.1609, 0.11916, 0.15854, 0.03995, -0.09018, -0.10094, 0.19697, -0.08155, 0.03664, -0.0319, 0.01957, -0.01741, 0.09763, 0.02738, -0.23448, 0.03727, -0.04655, 0.03928, -0.00123, 0.09481, -0.14393, -0.10993, 0.10811, 0.03928, 0.081, 0.03985, -0.04596, -0.16677, 0.21887, 0.03232, 0.11392, 0.05951, -0.14938, 0.03282, -0.07136, 0.0867, -0.07475], [-0.01176, 0.00041, -0.059, 0.00528, -0.01355, -0.00978, -0.05549, -0.00727, -0.03351, -0.03578, -0.08727, -0.03552, -0.08053, 0.05619, 0.09207, 0.00557, -0.10271, 0.02014, 0.08987, 0.06381, -0.08532, -0.06114, 0.03591, 0.06924, -0.04568, -0.07676, 0.03935, 0.02909, 0.07244, -0.16151, 0.03043, -0.00063, -0.09967, 0.14919, -0.06493, -0.06683, -0.04402, 0.01753, 0.05551, -0.07005], [-0.04313, 0.05109, 0.13322, -0.20871, 0.01485, 0.30383, -0.0219, -0.03418, 0.03975, 0.04752, 0.04133, -0.053, 0.00944, -0.05323, -0.00875, 0.10591, -0.02711, -0.02807, -0.00253, -0.02584, -0.08037, -0.05312, -0.03636, 0.04888, -0.09104, 0.14128, 0.10665, -0.08587, 0.05329, 0.06788, 0.03774, 0.00711, 0.07795, -0.04819, 0.0314, -0.08854, -0.07188, 0.03025, -0.07913, 0.08297], [-0.00941, 0.01274, -0.06872, -0.00533, -0.02179, 0.01671, -0.00274, -0.08934, -0.11424, -0.06725, 0.10231, -0.09635, 0.05693, 0.06101, 0.06214, 0.04632, 0.04374, 0.12021, 0.07976, -0.15498, -0.03875, -0.0787, -0.034, -0.10703, 0.02862, 0.05326, -0.06528, -0.01758, 0.03635, -0.03509, 0.08643, 0.0532, -0.0056, -0.01122, 0.0423, -0.1042, -0.14422, 0.03536, 0.00523, -0.07815], [0.13862, 0.01806, -0.08067, 0.06211, 0.0735, -0.09044, -0.03451, 0.06068, 0.15719, 0.00119, -0.03126, -0.05655, -0.06404, -0.05355, 0.20287, 0.03778, -0.14824, 0.0439, -0.06449, 0.00174, 0.04438, -0.01792, 0.10711, 0.00445, 0.07104, 0.00253, 0.10295, 0.09879, 0.08703, -0.00135, 0.07931, 0.03884, 0.02155, 0.14914, 0.12862, -0.07383, -0.04255, -0.18853, 0.09483, 0.08229], [0.11211, -0.074, -0.04022, -0.00862, 0.09993, 0.04762, -0.11165, 0.05508, 0.08687, 0.02628, 0.00408, 0.07441, 0.12001, 0.09174, -0.08356, 0.0575, -0.03366, -0.10855, -0.00328, -0.12074, -0.18397, -0.03028, -0.14044, -0.03434, -0.04157, 0.12524, -0.04622, -0.05976, -0.15228, -0.0865, -0.10379, -0.00241, 0.1709, 0.00067, -0.11594, -0.0149, 0.00185, 0.14602, -0.12709, -0.16655], [0.02483, -0.05205, 0.10341, 0.10336, -0.14091, 0.05099, 0.04238, -0.09736, 0.08878, 0.00506, -0.02335, -0.04822, 0.12591, 0.11256, 0.02244, -0.02342, 0.01491, 0.15044, -0.14399, -0.03675, -0.04968, -0.01032, -0.05322, 0.13599, -0.05414, -0.00568, -0.02041, 0.13339, 0.06569, -0.14553, 0.03821, -0.05743, -0.02929, -0.04533, -0.02685, 0.03164, 0.04488, -0.0035, -0.02662, -0.05878], [-0.04468, 0.06564, -0.12525, -0.08065, 0.08824, -0.12425, 0.00012, 0.08162, 0.04544, 0.08437, 0.06685, -0.02247, 0.01467, 0.13073, 0.12688, -0.01586, -0.00882, -0.06626, 0.16489, -0.02769, 0.10458, 0.07418, 0.02799, 0.01216, -0.06321, -0.06599, 0.02935, -0.06049, 0.07858, -0.00059, -0.02985, -0.03683, -0.09139, -0.00779, 0.06181, -0.09038, -0.08761, 0.06919, 0.00292, -0.12812], [0.1466, 0.03855, 0.11388, 0.04322, -0.00028, 0.10047, 0.16648, 0.08959, -0.03936, -0.01296, -0.11425, 0.18976, 0.0578, 0.00344, -0.03272, -0.06025, -0.15192, -0.05018, -0.08978, -0.00316, -0.18571, -0.1037, 0.0873, -0.01713, 0.02206, 0.07967, 0.00258, -0.06757, -0.05045, 0.04535, -0.02407, 0.14065, 0.21921, 0.15193, -0.06271, -0.03415, 0.14793, 0.02579, -0.04824, 0.10058], [0.01819, -0.1048, 0.06752, 0.02183, 0.2075, 0.09506, 0.02609, -0.04468, -0.08074, -0.00282, 0.08008, 0.00299, 0.0613, 0.04574, -0.06298, 0.02251, 0.02838, -0.12579, -0.08776, -0.09597, -0.07949, 0.06966, 0.07182, 0.06408, -0.02063, -0.04608, -0.2756, 0.04248, -0.01798, -0.01337, -0.08551, 0.04312, -0.12228, -0.04508, -0.11773, 0.01536, 0.03557, -0.11902, 0.10702, 0.12888], [0.0334, 0.13735, -0.01946, 0.21096, 0.0687, -0.20447, 0.10697, 0.01673, 0.10441, 0.03063, -0.07886, -0.04713, -0.05633, 0.0264, -0.09509, -0.03047, 0.09442, 0.10967, -0.14074, -0.0707, 0.14024, 0.04206, 0.05093, 0.05806, -0.11654, 0.01485, 0.06178, 0.00457, 0.06172, -0.01019, 0.15171, -0.13586, 0.05088, 0.04586, 0.00746, -0.03282, 0.03673, -0.12411, 0.00763, 0.10169], [-0.12013, -0.07544, -0.17258, 0.025, -0.02759, -0.10841, -0.15012, 0.00568, -0.02223, 0.05012, 0.15435, 0.03577, 0.05653, 0.05427, 0.11686, -0.0855, -0.00646, -0.07632, 0.13923, 0.07652, 0.00987, -0.02373, -0.06391, 0.10786, -0.18617, -0.00255, -0.05105, -0.09519, 0.06843, 0.02544, -0.04217, 0.00742, -0.0169, -0.16958, -0.09356, 0.02595, 0.13111, -0.01243, 0.12221, 0.06557], [0.05348, 0.06583, 0.03891, -0.03558, 0.05293, -0.06751, 0.02514, 0.09381, 0.0742, 0.03513, 0.03507, 0.05434, 0.00474, -0.03701, -0.06414, -0.08406, 0.03837, -0.06498, 0.04165, 0.00516, 0.07399, -0.11013, 0.03916, -0.20723, -0.1354, 0.07816, 0.06007, 0.0466, -0.02872, -0.0107, -0.01119, 0.17765, 0.17313, 0.09884, 0.03961, 0.10919, 0.01797, -0.05786, -0.09273, 0.13144], [-0.03796, 0.06889, -0.05386, -0.02503, 0.09781, -0.16943, -0.01383, -0.10421, -0.17118, 0.01732, -0.03418, -0.17461, -0.07639, -0.11299, 0.11886, -0.06586, 0.03913, 0.07259, 0.02573, 0.09686, 0.07094, 0.0139, 0.03106, -0.03938, -0.00995, 0.01279, -0.0628, 0.02936, 0.02399, -0.01994, 0.03596, -0.07044, -0.03617, 0.12852, 0.09612, 0.09139, 0.13728, -0.1206, -0.07317, 0.11215], [-0.13567, 0.09454, 0.05579, 0.04732, 0.0003, -0.10053, 0.02292, -0.24423, -0.20573, -0.0274, 0.0409, -0.14674, -0.08281, 0.02203, -0.02085, -0.03979, -0.00415, -0.04876, 0.01411, 0.11962, 0.06048, -0.02236, -0.03847, -0.04364, 0.00324, 0.06308, -0.17321, 0.02088, -0.10045, -0.0301, 0.08235, 0.11279, -0.08073, -0.023, 0.06411, -0.01649, 0.13841, -0.02957, 0.05479, 0.06736], [0.12498, -0.085, -0.02468, -0.057, 0.07902, 0.2056, -0.02485, 0.05829, 0.10243, 0.03027, -0.01541, 0.0129, -0.0819, 0.00073, -0.15791, 0.09393, -0.13085, -0.05021, -0.06724, -0.099, 0.04314, 0.0997, -0.02989, -0.02769, -0.09731, 0.12111, 0.07884, -0.00776, 0.02985, 0.05319, -0.04352, -0.10727, 0.14682, -0.2229, -0.04009, 0.04351, -0.04182, -0.12558, -0.06718, -0.14858], [-0.03048, -0.05067, 0.02661, -0.01265, 0.01118, 0.01884, 0.05982, 0.06882, 0.10109, -0.05368, 0.12142, -0.07495, 0.17803, -0.07052, 0.02035, -0.00455, -0.02093, -0.1498, -0.05652, -0.11418, -0.03889, -0.0692, 0.12417, 0.03387, 0.1511, 0.04112, 0.01981, -0.0047, -0.0659, 0.06444, 0.06503, -0.08074, 0.03505, -0.05814, -0.13598, -0.01943, 0.00422, -0.01975, 0.00498, 0.02346], [0.0, 0.0, -0.0, -0.0, -0.0, 0.0, 0.0, 0.0, -0.0, -0.00026, -0.0, 0.0, -0.0, 0.0, -0.0, 0.0, 0.0, -0.0, -0.0, -0.0, -6e-05, 0.00011, 0.0, -0.0, 0.0, -0.0, 0.0, -0.0, 0.0, -0.0, 0.0, 0.0, 0.0, 0.0, 2e-05, 0.0, -5e-05, -0.00167, -0.0, -0.0], [0.0785, 0.13552, -0.12076, 0.0667, -0.06307, 0.09454, 0.05755, 0.0167, 0.11123, 0.04496, 0.02607, -0.0058, -0.04955, 0.00622, 0.06281, -0.02243, -0.02167, 0.04903, -0.11556, 0.01226, -0.00729, 0.08658, -0.08145, 0.12655, -0.05774, -0.03005, 0.13208, 0.05226, -0.14021, -0.04183, -0.11863, 0.06456, 0.05745, -0.13207, -0.07417, -0.09297, 0.01393, 0.10577, 0.11247, 0.03518], [-0.16912, 0.02715, 0.05506, -0.08588, -0.05251, -0.04912, -0.10349, -0.02482, 0.04461, -0.01284, 0.04649, -0.15295, 0.13785, -0.08007, -0.12035, -0.07628, 0.00011, -0.02002, -0.12653, 0.06425, 0.13627, -0.01948, -0.13615, 0.02039, 0.05446, 0.04792, 0.01161, 0.02202, -0.02847, 0.01813, 0.08639, -0.01349, -0.19219, 0.10342, 0.04159, -0.07883, 0.08765, 0.10926, -0.05705, 0.07174], [0.06157, 0.11223, -0.0123, -0.15542, -0.1938, -0.18152, 0.08196, -0.03471, -0.00714, -0.03013, -0.04101, -0.09009, -0.02636, 0.00499, -0.10422, -0.073, 0.11923, 0.07451, 0.0796, -0.02007, -0.29478, -0.02, -0.18771, 0.13301, 0.15109, -0.00268, 0.08756, 0.01324, 0.00103, -0.02232, -0.05671, 0.06931, -0.11179, -0.04658, -0.01099, 0.00239, 0.00459, 0.00461, -0.15228, -0.11452], [-0.0, -0.0, 0.0, 0.0, -0.0, 0.0, -0.0, -0.0, -0.0, 1e-05, -0.0, -0.0, 0.00123, -0.0, -0.0, -0.0, -0.0, -0.0, 0.0, -0.00074, -1e-05, 0.0, -0.00216, -0.0, -0.0, -0.0, -0.0, 0.0, 0.0, -0.0, 0.00022, -0.0, 0.00011, -0.0, 0.0, 0.0, -0.0, 0.0, 0.0, -0.0], [0.03572, -0.07303, -0.02558, 0.06617, -0.11142, 0.02734, 0.10861, -0.06646, -0.00601, 0.14415, -0.06157, 0.03154, -0.13757, -0.00886, 0.0524, 0.00916, 0.01605, -0.03696, 0.06659, -0.14319, -0.00687, -0.17818, -0.03081, -0.00052, 0.0928, 0.03961, -0.04231, 0.03511, 0.08044, 0.05113, 0.07686, 0.06134, 0.08086, 0.00107, 0.08551, 0.02283, 0.0421, 0.03195, 0.03764, 0.07831], [0.10478, 0.07829, 0.08738, -0.07321, 0.08137, 0.02652, -0.14052, 0.07678, 0.15596, -0.03695, 0.07141, -0.12291, 0.00134, -0.15058, -0.01636, 0.16364, 0.08102, -0.05716, -0.01702, 0.01366, 0.02745, 0.06552, -0.08461, 0.06248, -0.05401, 0.13843, 0.08092, 0.04067, 0.12749, 0.05763, 0.04359, -0.09157, 0.01959, -0.02972, 0.03266, 0.11881, -0.12739, -0.00139, -0.11634, 0.00544], [-0.06059, 0.09918, 0.08402, -0.08709, -0.00478, 0.13906, 0.19471, 0.10136, 0.06243, -0.0244, 0.11688, 0.09642, 0.07611, -0.01241, 0.06827, 0.04839, 0.025, -0.04237, 0.06559, -0.22051, -0.11907, 0.02676, -0.10634, -0.0683, -0.07238, -0.10688, 0.06774, 0.07809, 0.10402, 0.02196, 0.06576, -0.09302, 0.00897, 0.02165, -0.03948, 0.00027, 0.05998, -0.01206, -0.01993, 0.01672], [-0.09875, -0.00198, -0.01367, 0.01617, -0.05418, 0.18643, 0.04504, 0.10723, 0.00162, -0.02499, -0.0062, 0.00434, 0.07305, -0.0198, -0.05437, -0.11109, 0.02703, -0.0581, -0.09184, -0.08811, 0.1246, -0.20222, 0.02309, 0.07719, 0.00955, -0.06073, -0.03379, 0.03109, 0.12691, -0.06829, 0.05695, 0.18113, -0.00245, -0.01039, 0.00849, -0.02445, 0.04647, -0.03655, 0.05856, 0.09128], [-0.04757, -0.1541, 0.05996, 0.05847, -0.05657, -0.06418, 0.12671, 0.16059, 0.05792, -0.07745, -0.14947, -0.04682, -0.04509, -0.01793, -0.04914, 0.09601, 0.07326, 0.13775, -0.02716, -0.04922, -0.14938, -0.01119, 0.02093, -0.03975, -0.00404, -0.05077, 0.01378, 0.05746, 0.00546, 0.04238, -0.04789, -0.12302, 0.0933, 0.06334, -0.02216, -0.031, 0.0555, -0.01188, 0.09668, 0.00472], [-0.09599, -0.03245, -0.06543, -0.1315, -0.07734, 0.06362, 0.02656, -0.00338, -0.19053, -0.06536, 0.06017, -0.0366, 0.10394, 0.04025, 0.12192, -0.06741, 0.04536, 0.04349, -0.04508, -0.08957, 0.04054, -0.19994, 0.0694, 0.10668, 0.17908, -0.13656, -0.16586, -0.00206, -0.17295, 0.00671, 0.10099, 0.03157, 0.04492, -0.08925, -0.07059, -0.16673, 0.11647, 0.00436, 0.15297, 0.13034], [-0.17636, 0.22436, -0.13077, -0.01809, 0.0923, 0.07755, 0.04532, -0.03745, 0.0135, 0.09894, 0.06676, -0.15616, -0.1181, 0.02771, 0.15861, -0.14742, -0.10306, -0.05402, -0.01904, 0.02608, 0.03899, 0.1377, 0.04758, -0.02398, -0.07204, 0.07157, 0.03229, -0.04151, -0.14313, 0.16295, 0.07557, -0.02736, -0.07974, -0.10785, 0.07136, 0.05385, 0.06665, -0.05726, 0.13246, 0.01547], [-0.0237, 0.06393, 0.08438, -0.23239, 0.09436, -0.04082, -0.00353, 0.18199, 0.08047, -0.0874, -0.06244, -0.01038, -0.04756, 0.07284, -0.01205, -0.05804, -0.02679, -0.02454, -0.02992, -0.09243, 0.07632, 0.01543, -0.14095, 0.04597, 0.05949, 0.03239, -0.0061, -0.00744, -0.10697, -0.01768, 0.02115, -0.12294, -0.05411, -0.12341, -0.00528, -0.04989, 0.09958, -0.04467, -0.04505, 0.05715], [-0.13988, 0.1025, 0.0144, -0.04962, 0.06547, -0.09686, -0.03439, -0.04104, -0.07754, 0.10629, 0.06458, 0.011, -0.17383, 0.03402, -0.00024, 0.02012, -0.15169, 0.10518, -0.00451, 0.14047, 0.05743, 0.11084, 0.11559, -0.17043, -0.04881, 0.04514, 0.15735, -0.00546, 0.01777, 0.0253, -0.03992, -0.05882, -0.15601, -0.00558, 0.02979, -0.14295, 0.06888, 0.03336, -0.08643, 0.13591], [0.03065, -0.07071, -0.1411, 0.0043, 0.04058, -0.05374, -0.145, -0.08347, -0.0559, 0.10771, -0.06492, -0.13625, -0.02239, 0.0262, -0.02662, 0.05618, 0.06942, 0.17217, 0.02056, 0.11507, -0.04584, 0.13045, -0.02117, -0.03823, -0.12891, -0.05402, -0.01489, 0.01044, -0.06148, 0.06344, -0.0144, -0.13266, 0.06334, -0.04854, -0.14937, 0.08262, 0.03087, 0.17027, -0.05489, -0.12918], [-0.09369, 0.13158, -0.16186, -0.01185, -0.04955, 0.08488, -0.065, -0.05795, -0.15175, 0.09627, -0.01093, -0.0875, 0.02175, 0.05435, 0.08113, -0.12798, -0.01532, 0.00526, -0.15813, 0.01625, 0.10401, -0.09023, -0.07223, -0.0508, -0.02069, 0.0827, 0.0972, 0.09495, -0.00394, 0.08217, -0.04488, -0.04814, 0.06526, -0.06735, 0.07917, -0.05546, 0.09354, -0.04519, 0.00533, 0.06772], [-0.09139, 0.0972, 0.01015, -0.13701, 0.07334, -0.03838, 0.06668, 0.16107, -0.01105, 0.0068, 0.10007, -0.03143, -0.08181, 0.10352, -0.08319, -0.08248, 0.01995, -0.00188, -0.06166, -0.01076, 0.17468, -0.04684, 0.07587, -0.09961, -0.05822, -0.08622, -0.01547, 0.01411, 0.00666, 0.13824, 0.02867, -0.0288, 0.04127, -0.07949, -0.03078, 0.00207, 0.01446, -0.02348, 0.0187, 0.04739], [0.04263, -0.09873, -0.17254, -0.00728, 0.05176, -0.08041, 0.0346, -0.03222, 0.08158, 0.14408, 0.06778, -0.18808, -0.10863, -0.00397, 0.05191, -0.08437, 0.02825, 0.01416, -0.12804, 0.09328, 0.04872, -0.00172, -0.05304, 0.08682, 0.00687, -0.09023, 0.00986, -0.00044, -0.10897, 0.04508, 0.09673, -0.08924, 0.04498, -0.03037, 0.02565, 0.08494, -0.02462, -0.00914, -0.00154, 0.04208], [-0.11233, 0.00227, 0.01434, 0.05379, -0.08252, -0.10848, -0.04182, -0.02238, 0.06991, -0.094, 0.02173, 0.06625, 0.00257, 0.04644, -0.13362, 0.01679, -0.03268, 0.07016, 0.06056, 0.07466, 0.03539, 0.10701, -0.06848, -0.07462, -0.04494, -0.07369, 0.01587, -0.06667, -0.15555, 0.17902, 0.02037, -0.04814, -0.07264, -0.02978, 0.15135, -0.02866, 0.25547, 0.01549, 0.00745, 0.0028], [-0.25565, -0.13121, -0.07224, 0.02558, 0.04414, -0.21672, -0.04305, -0.15004, 0.06728, 0.09594, -0.04644, -0.02048, -0.02651, 0.12935, 0.09335, 0.03753, 0.05334, -0.06998, 0.0823, 0.08958, -0.05446, -0.05923, 0.10369, -0.04341, -0.06832, -0.07071, 0.03735, -0.10021, -0.10644, -0.01425, -0.04287, -0.01577, -0.15696, -0.04199, 0.11426, -0.03771, 0.03654, -0.12098, 0.02451, -0.05037], [-0.12121, 0.01048, -0.02495, -0.00918, 0.05904, -0.09651, 0.1249, 0.01683, 0.00897, -0.02459, 0.07494, 0.07856, -0.07026, -0.20654, -0.15337, 0.00711, -0.03878, 0.03631, -0.10141, 0.01384, 0.11167, 0.0057, 0.01065, -0.10239, 0.06848, -0.09654, -0.01909, 0.04494, 0.02355, -0.06647, 0.04272, -0.08297, -0.05554, 0.09809, -0.00774, -0.00134, 0.11531, -0.02569, 0.09105, 0.04826], [-0.14312, 0.03629, -0.08295, 0.03946, 0.01064, -0.00224, 0.04142, -0.0186, -0.06774, -0.12773, -0.10665, 0.0295, -0.0576, 0.04833, -0.05695, -0.05846, -0.0281, 0.21972, 0.03639, 0.01111, -0.07279, -0.0956, -0.01003, -0.04771, -0.00328, -0.12723, 0.01576, 0.03996, 0.20712, 0.14038, -0.10005, 0.03444, 0.03951, 0.0726, 0.1138, -0.04214, 0.09336, 0.00396, -0.04346, 0.0382], [-0.13215, 0.13321, -0.1667, -0.12095, -0.01824, -0.25246, -0.04012, 0.00906, -0.13442, 0.06633, -0.05161, -0.09416, 0.05302, 0.06243, 0.00735, -0.04308, 0.06092, -0.11802, -0.02496, 0.06173, -0.01559, -0.04238, 0.07978, 0.00921, 0.04032, -0.01425, 0.00689, 0.05201, -0.06212, 0.08889, 0.13033, 0.01976, 0.01931, -0.00942, 0.07015, 0.02389, 0.01844, 0.04969, 0.07077, 0.14386], [-0.15824, 0.00512, -0.09918, -0.01941, 0.11518, -0.19809, 0.06168, -0.13092, 0.03468, -0.02836, -0.02918, 0.02499, -0.05965, 0.01901, -0.04728, -0.08398, -0.01185, -0.09269, -0.10791, -0.09488, 0.09189, 0.05667, -0.03244, -0.09984, -0.06667, -0.05372, 0.10776, -0.02412, 0.04151, -0.02866, -0.01962, 0.04829, 0.037, -0.00175, -0.17548, 0.07106, -0.17589, 0.13904, 0.06229, 0.03784], [0.11854, -0.06187, -0.08444, -0.09766, 0.07987, -0.02732, 0.03064, -0.00334, 0.02472, 0.04105, -0.11684, -0.12846, -0.05294, -0.08709, -0.07691, -0.0335, -0.02556, 0.01963, 0.00478, 0.08782, -0.03588, 0.2416, 0.02715, 0.00803, 0.12984, -0.03185, 0.09741, 0.00953, 0.02149, 0.05417, 0.17209, 0.08392, 0.20611, -0.13859, 0.03816, 0.24264, 0.04539, -0.06114, -0.07249, 0.0231], [-0.13427, 0.03352, -0.02017, 0.00111, -0.00291, 0.02033, -0.04172, -0.07873, -0.00428, -0.08977, -0.09689, -0.02788, -0.00435, -0.00243, 0.02736, -0.112, 0.01175, 0.0464, -0.04236, -0.00396, -0.00701, 0.05154, -0.00395, -0.1653, 0.1487, -0.04375, 0.00497, 0.09558, 0.11523, 0.01773, 0.00296, 0.07799, 0.05676, -0.03998, -0.09909, 0.08249, 0.20791, -0.0273, 0.14753, -0.05126], [-0.07337, 0.12389, -0.05471, 0.06276, 0.08532, 0.00015, 0.14439, -0.00075, 0.03564, 0.03174, -0.0872, -0.02645, 0.00128, -0.13079, 0.02516, -0.1376, 0.04445, 0.172, -0.03439, 0.12957, 0.10749, 0.11538, 0.11291, -0.05019, -0.13188, 0.10338, -0.00175, -0.02765, 0.07395, 0.13232, 0.11806, -0.03244, 0.19682, 0.04764, -0.20387, 0.05601, 0.15217, 0.08093, 0.07017, 0.03851], [0.11776, -0.13512, 0.06181, -0.06291, 0.1134, 0.02169, -0.11061, 0.08112, -0.12787, 0.02813, -0.07529, -0.07542, -0.00622, 0.03265, 0.04808, 0.01, 0.05015, -0.12894, -0.04459, -0.12343, 0.18405, -0.01034, -0.01815, -0.00894, -0.1032, -0.10756, -0.00682, 0.05416, 0.06866, 0.06825, -0.03445, -0.01871, 0.03724, -0.03495, 0.08015, 0.04195, 0.04287, 0.05811, -0.068, -0.09444], [-0.18192, -0.05312, -0.22772, 0.02134, -0.062, -0.05461, -0.10696, -0.07977, -0.06698, -0.02549, -0.08422, -0.15528, 0.07978, -0.01223, -0.1, 0.05398, 0.08208, 0.11107, -0.0372, -0.04297, -0.04519, 0.05012, 0.04953, -0.05199, 0.05945, -0.00853, 0.16773, 0.00579, -0.08591, 0.03052, 0.09979, -0.17498, -0.07394, -0.03722, -0.03719, 0.04213, 0.14477, -0.08081, 0.15903, -0.0108], [0.10893, -0.12711, 0.12502, 0.08644, -0.11604, -0.04005, -0.02162, -0.02828, 0.03214, 0.10766, -0.01608, -0.04616, -0.06571, -0.1151, -0.09684, 0.00228, -0.0527, 0.03244, -0.08648, -0.0433, 0.02195, 0.07136, 0.02673, -0.07936, 0.13358, 0.07808, 0.03021, -0.0491, -0.10633, 0.03407, -0.00149, 0.07617, 0.06073, -0.01313, -0.00632, 0.00726, -0.04553, -0.04155, 0.03642, -0.00309], [0.03398, -0.05818, -0.03872, 0.06091, 0.16694, 0.00062, -0.06048, 0.09457, 0.07223, 0.05903, 0.09864, 0.02701, -0.03889, -0.1261, -0.0552, 0.02204, -0.04636, 0.02405, 0.098, 0.05465, -0.0316, -0.05519, 0.08093, 0.00172, 0.09792, 0.07184, -0.03629, -0.00701, -0.14482, 0.04762, -0.02227, 0.0156, 0.01708, 0.0345, -0.04697, 0.04973, -0.04947, 0.04663, 0.04182, -0.08597], [0.00599, 0.04376, -0.02314, -0.08253, 0.06238, 0.00394, -0.05486, 0.07625, 0.00629, 0.07096, -0.08769, -0.05069, 0.00172, 0.03365, -0.00964, 0.01864, 0.10032, 0.007, -0.16046, -0.17958, -0.03702, -0.02376, -0.03119, 0.18093, 0.13011, 0.02864, 0.0014, -0.02844, -0.02956, 0.0416, -0.02418, 0.00854, -0.02688, -0.01418, 0.08884, -0.01436, 0.08333, -0.12657, 0.00453, -0.11038], [-0.06791, 0.04666, -0.03779, -0.04493, 0.12969, -0.02145, -0.06851, 0.04549, 0.06872, 0.05707, -0.03129, -0.13665, -0.23335, -0.03916, 0.0253, -0.02679, -0.10223, 0.00678, 0.1558, -0.04154, 0.00252, 0.09583, -0.04666, 0.03044, 0.00196, -0.06851, 0.05863, 0.06678, -0.073, 0.00947, 0.03097, 0.01671, 0.09131, 0.14278, 0.03019, -0.12817, 0.03154, 0.02539, -0.01531, 0.00864], [-0.0599, 0.09567, -0.01846, 0.15746, -0.10275, -0.01464, 0.22036, 0.10248, 0.02907, 0.04141, -0.00083, 0.09291, 0.07159, -0.10545, 0.02445, 0.05738, 0.14247, -0.02215, -0.04256, 0.07499, -0.10881, 0.09799, -0.03642, -0.17824, 0.01797, 0.04436, -0.1086, 0.05291, -0.01985, 0.01067, 0.02652, -0.03548, -0.07263, 0.10063, -0.0542, -0.11422, -0.13209, -0.06474, -0.05342, -0.04812], [-0.07868, 0.03923, -0.07268, 0.08861, -0.03915, -0.22093, -0.0851, 0.13422, 0.06503, 0.12241, -0.09665, 0.01293, -0.12379, -0.04194, 0.03897, 0.07085, -0.02368, 0.09206, -0.0814, -0.09402, -0.05698, 0.08161, -0.1059, 0.0657, 0.12423, -0.07442, -0.11677, -0.11541, 0.07763, -0.05517, -0.08168, 0.05424, -0.01433, -0.01708, 0.01413, 0.07153, 0.12743, 0.01046, -0.04492, -0.14153], [-0.07966, -0.05959, 0.07106, -0.04841, -0.00295, -0.17421, -0.01619, -0.14398, -0.0054, -0.01694, -0.05184, -0.03444, 0.16571, 0.01449, -0.03295, -0.00654, -0.06544, -0.05414, -0.18101, 0.03218, 0.05599, 0.04352, -0.04399, 0.03403, -0.05304, -0.08057, -0.01449, -0.13851, -0.03289, -0.03718, 0.02986, -0.08062, -0.05996, 0.01501, 0.11519, -0.00114, -0.02512, 0.12464, 0.06615, -0.07069], [0.00084, -0.0098, 0.0868, 0.02053, 0.1191, -0.03481, 0.13808, -0.03749, -0.11845, -0.02767, -0.02832, 0.07226, 0.03374, -0.30982, -0.13042, 0.01567, -0.00861, 0.04516, 0.0067, 0.03069, 0.01774, -0.06731, 0.01778, -0.11044, 0.02858, -0.10827, -0.14655, -0.03873, 0.0149, -0.03863, 0.0311, -0.01171, -0.02325, -0.03266, -0.00233, -0.02738, -0.05848, -0.03327, -0.10903, 0.05981], [0.00449, 0.11329, -0.12263, 0.08322, 0.00289, 0.01241, 0.0163, -0.02374, -0.15237, -0.00866, -0.01865, -0.00209, -0.07484, 0.02309, -0.09634, 0.05158, -0.05639, -0.08925, -0.03002, 0.14108, 0.06255, -0.00305, -0.03527, -0.06559, 0.00442, 0.10259, 0.00153, 0.10292, 0.07757, 0.03101, -0.11029, 0.03914, -0.03117, -0.24858, 0.09682, -0.00591, -0.0507, -0.05173, 0.00193, 0.07076], [0.04625, -0.00718, -0.03542, -0.0708, 0.17218, 0.0133, -0.11625, 0.07045, -0.02039, -0.02264, -0.01936, -0.09318, -0.06022, 0.01783, -0.09083, 0.02537, -0.0275, -0.21618, 0.01795, -0.15618, -0.08208, -0.05848, -0.09695, -0.06566, 0.10216, 0.09282, -0.08159, 0.01834, 0.02505, -0.10053, 0.01839, 0.09872, -0.03203, -0.12855, -0.1786, -0.11018, -0.01848, -0.0357, -0.0675, 0.03617], [-0.00728, -0.03359, 0.08241, -0.13321, -0.12305, -0.11138, -0.01319, -0.03201, -0.10468, -0.06676, 0.06824, -0.00503, -0.18032, -0.05102, 0.07542, 0.01584, 0.00033, -0.06745, -0.12106, 0.06302, 0.12257, 0.07389, 0.0726, 0.00391, -0.0044, -0.06231, 0.00899, 0.09672, 0.01078, 0.02875, 0.04684, 0.04387, 0.13563, 0.04785, -0.08396, 0.06375, -0.02037, -0.03211, 0.05229, -0.05492], [0.08445, -0.00047, -0.09672, -0.03919, 0.127, -0.28055, -0.01286, 0.1254, -0.02777, -0.04971, 0.03181, 0.07575, -0.04284, 0.1558, 0.08872, 0.03983, -0.01012, 0.03662, -0.02151, -0.03544, 0.1405, -0.0943, 0.09019, -0.02205, 0.06098, 0.09958, 0.02706, 0.09363, 0.06566, -0.14553, -0.07856, 0.00922, -0.0285, 0.07443, -0.00062, -0.06077, 0.00164, -0.10015, 0.03047, 0.03373], [-0.10836, 0.11837, -0.1169, 0.08945, 0.10452, -0.10268, -0.11532, -0.02941, -0.01565, -0.00261, 0.07133, -0.1113, -0.11307, -0.03928, 0.02094, -0.01092, 0.00169, 0.04617, 0.01787, -0.05107, -0.0356, 0.13429, -0.07221, 0.0303, 0.17913, 0.11475, -0.04017, 0.05083, 0.08892, -0.14957, -0.09174, 0.08325, -0.13461, -0.06017, -0.02509, 0.1642, -0.02093, 0.02026, 0.02523, -0.15324], [0.00831, 0.03968, -0.01762, -0.12477, -0.04145, -0.13602, 0.01189, -0.07671, 0.05769, 0.06679, 0.07192, -0.02716, -0.05071, 0.05717, -0.02581, -0.03305, -0.03954, -0.02484, -0.09179, 0.11395, 0.04274, -0.05877, 0.14903, -0.07088, -0.12641, 0.04392, 0.10549, -0.09133, 0.08256, 0.02495, -0.03761, 0.00039, -0.15214, -0.07808, -0.05542, 0.02759, -0.06465, -0.00117, 0.02678, -0.01749], [-0.05572, -0.04674, 0.15453, 0.00586, -0.13143, -0.01062, 0.14466, 0.04595, 0.15697, 0.07816, 0.05655, 0.05392, 0.07647, 0.07433, 0.16851, 0.11643, 0.09196, -0.05415, 0.13937, -0.11442, 0.0183, -0.04483, -0.01197, -0.05979, -0.03121, -0.08075, 0.02565, 0.02662, 0.02848, -0.03626, 0.06636, -0.09931, 0.05644, 0.08033, -0.00137, -0.03299, 0.11187, -0.00949, 0.04442, -0.05978], [-0.07523, -0.15757, 0.01282, -0.04855, -0.02663, -0.03654, 0.03039, 0.05434, 0.01704, 0.06577, -0.02605, -0.11652, -0.13302, -0.06647, -0.02425, -0.04887, 0.08974, 0.1098, -0.00389, 0.02586, 0.08407, -0.01195, 0.20938, -0.058, -0.01009, 0.04713, -0.03034, -0.13348, -0.15402, 0.00942, 0.07096, -0.08123, 0.09022, 0.11994, 0.19098, -0.16655, -0.00199, 0.08183, -0.05722, 0.02394], [0.01869, 0.024, -0.04851, -0.12391, -0.1322, -0.12128, -0.0157, -0.0993, -0.04686, 0.04025, -0.01152, -0.07998, -0.07886, 0.03836, 0.12793, 0.0034, -0.07496, -0.08161, 0.01883, 0.01595, -0.115, 0.09567, -0.05721, -0.04871, 0.16259, -0.05604, -0.09469, 0.03393, 0.04673, -0.00536, -0.00389, 0.06901, 0.03922, -0.02012, 0.15389, -0.05618, 0.13181, 0.00325, 0.05114, -0.05725], [0.0205, 0.01666, -0.14346, -0.00848, -0.0337, -0.07468, 0.09977, 0.02891, -0.01784, 0.03272, 0.07969, -0.03341, -0.09626, -0.01447, -0.05026, 0.0174, -0.12672, -0.10381, -0.04151, -0.08724, -0.13602, -0.10045, 0.04128, 0.04305, -0.00354, 0.08681, -0.18526, -0.03496, 0.08216, -0.05006, 0.05244, -0.04353, -0.00835, 0.03644, -0.03863, -0.08818, 0.05161, -0.00817, -0.13459, -0.03953], [0.06053, 0.19079, -0.01932, 0.02452, 0.14973, 0.03832, 0.11483, 0.11742, 0.06812, 0.06805, 0.00435, 0.07919, -0.14596, -0.01108, -0.00793, -0.02646, -0.02439, 0.1815, 0.06039, 0.07238, 0.01084, -0.00549, 0.13985, -0.03841, -0.06401, 0.00893, 0.08728, -0.00306, -0.00078, 0.00448, -0.11048, -0.03181, 0.07384, 0.14253, -0.00829, 0.00593, 0.21311, 0.03382, -0.12471, -0.13551], [-0.10343, 0.10257, 0.00419, -0.05884, -0.02029, 0.11376, -0.08266, -0.00036, -0.00559, -0.0983, -0.00647, -0.16521, 0.03802, -0.04228, -0.0721, -0.07586, 0.11471, 0.0181, -0.08771, -0.02399, -0.02931, -0.01721, 0.10383, -0.14465, 0.15288, 0.08968, -0.0106, 0.00806, -0.01784, -0.00992, -0.09849, 0.00676, -0.03522, -0.07959, -0.08484, -0.06084, -0.09814, -0.0382, -0.01959, -0.11697], [0.15674, -0.00522, 0.09686, 0.01742, 0.11004, 0.14126, -0.06493, 0.0003, -0.05746, -0.00966, -0.05796, -0.03058, 0.12708, 0.06591, -0.05766, -0.01063, 0.02532, -0.12052, 0.06354, 0.00638, -0.04994, -0.05451, -0.03876, 0.05801, 0.08666, 0.00668, -0.05375, 0.07147, 0.07313, -6e-05, 0.15918, 0.26545, -0.14321, 0.05944, -0.15877, -0.09207, -0.02589, -0.02224, -0.00358, 0.02125], [-0.18253, -0.02329, -0.09116, -0.0254, 0.02173, 0.10023, -0.12098, -0.01818, 0.14171, -0.08907, -0.05601, 0.00927, -0.08208, -0.03097, 0.06518, 0.07577, -0.04616, -0.26248, -0.0615, -0.09201, 0.05156, -0.02939, -0.02499, -0.06078, -0.06256, -0.0139, 0.02141, 0.01231, -0.01712, -0.12494, 0.01337, 0.13423, -0.05581, -0.1489, -0.04818, 0.01053, 0.00993, 0.01991, -0.12357, -0.00408], [0.04128, 0.02041, 0.0945, 0.01167, 0.07323, 0.03304, -0.03039, -0.09094, -0.03345, 0.10794, 0.03459, 0.00049, -0.00186, -0.12589, -0.08599, -0.09865, 0.14055, -0.06765, -0.12973, 0.14854, -0.02243, -0.09578, -0.18445, 0.08051, -0.12902, 0.03789, 0.01764, 0.03105, -0.07583, 0.03144, 0.0049, 0.08931, 0.04254, 0.01773, 0.01791, -0.19775, 0.00159, 0.03152, 0.09927, -0.12393], [0.04289, 0.03273, 0.02434, 0.11396, 0.19984, 0.0495, -0.01846, -0.1068, 0.00307, -0.07561, -0.25094, 0.00946, -0.00949, -0.07262, 0.01083, 0.0015, -0.01849, -0.06753, 0.17457, 0.08709, -0.07209, 0.0689, 0.04662, 0.08014, 0.05013, -0.05672, -0.1111, 0.00327, 0.00162, 0.01283, -0.06272, 0.07355, -0.14172, -0.12216, -0.00986, -0.10478, 0.08407, -0.03358, 0.08789, 0.07323], [0.06414, -0.06796, -0.10065, 0.01437, -0.01057, -0.02653, -0.0468, 0.16731, 0.01175, -0.04025, -0.0692, -0.04892, 0.00445, -0.0061, 0.01012, 0.07907, -0.03325, -0.04444, 0.03039, 0.06374, -0.08165, 0.16068, -0.05305, -0.04197, -0.12521, 0.0173, -0.02757, -0.12794, 0.15309, -0.22944, -0.10287, 0.0894, 0.01202, -0.00192, 0.00771, 0.16413, 0.06233, 0.03024, 0.07483, -0.06225], [0.01828, -0.04731, 0.04606, -0.09306, -0.02102, 0.04042, 0.03215, 0.02505, 0.00958, -0.00623, 0.03233, -0.14122, 0.0693, 0.00586, -0.04817, -0.00267, -0.02511, -0.03886, 0.13378, -0.04434, -0.15384, 0.02162, -0.01198, 0.1233, -0.04665, 0.09024, 0.01421, 0.0745, 0.11482, -0.05494, -0.09931, -0.00128, -0.0593, 0.06535, -0.01789, -0.05659, -0.01712, -0.03757, 0.0221, -0.07596], [0.0167, 0.01607, 0.03893, 0.02603, -0.00385, -0.03948, 0.01227, -0.09555, 0.05259, 0.00277, -0.02242, -0.12605, 0.10069, 0.00208, -0.00045, -0.02748, 0.12943, -0.02127, 0.03873, -0.12296, -0.2075, -0.06464, -0.04326, 0.01112, 0.01592, 0.04662, -0.10782, -0.07604, -0.02022, 0.01522, 0.01784, 0.03219, -0.14555, -0.10789, -0.06393, 0.07123, 0.02674, -0.20116, -0.0133, 0.02528], [0.0352, 0.04215, -0.0678, 0.00671, -0.00068, -0.11322, 0.18094, 0.04613, -0.12578, -0.10847, -0.04538, -0.03308, 0.13521, -0.06018, 0.10838, -0.08899, -0.00291, -0.25071, 0.04708, -0.15419, -0.15751, -0.0998, -0.03938, -0.08128, -0.21536, 0.03183, -0.27709, 0.08913, 0.04984, 0.13405, 0.11062, 0.01512, 0.05685, -0.05513, -0.14663, -0.13248, -0.00566, 0.08972, -0.08247, -0.13007], [-0.09215, 0.02493, -0.00046, -0.08532, 0.15515, -0.00163, -0.05383, -0.01598, -0.11282, -0.06715, 0.14351, 0.16847, 0.0288, 0.09936, -0.03758, 0.03955, -0.04767, -0.05425, -0.01177, -0.00547, 0.11796, -0.07667, -0.01222, 0.0226, 0.01189, -0.06902, -0.03494, 0.0409, 0.04227, 0.02004, 0.00607, 0.03944, 0.08444, 0.05409, 0.03209, -0.13532, -0.08835, 0.02465, 0.02558, -0.14372], [-0.15492, 0.14897, 0.00351, 0.0774, -0.13337, 0.05816, -0.16613, -0.10809, -0.0053, -0.01331, 0.06237, -0.15729, -0.07293, 0.0698, 0.12903, 0.06189, 0.1488, -0.07954, -0.14241, -0.1087, -0.04831, -0.21226, -0.03158, -0.02775, 0.09633, -0.07645, -0.01961, 0.02026, 0.107, -0.09324, 0.02161, -0.09678, 0.07798, -0.0209, 0.00562, -0.09499, 0.07475, -0.02407, -0.08969, -0.04278], [0.04505, 0.01772, -0.17744, -0.04039, 0.18988, -0.09192, 0.00187, 0.00194, -0.10338, -0.19594, -0.06213, -0.04015, 0.05463, -0.04408, 0.10604, 0.07749, -0.0773, -0.04881, -0.01519, -0.05247, -0.1389, 0.13378, -0.1185, 0.006, -0.08256, 0.00756, 0.08695, 0.00332, -0.08071, 0.02794, -0.03977, 0.03268, 0.00812, 0.04758, -0.15358, -0.02279, -0.00651, 0.03899, 0.05733, -0.20475], [0.08702, -0.08597, 0.00498, -0.01276, 0.08595, -0.02589, -0.08387, -0.0245, 0.00505, 0.01587, 0.01273, 0.01842, 0.01335, 0.02304, -0.12505, 0.06112, -0.09026, 0.03745, -0.00689, -0.10535, 0.00249, 0.07212, 0.09213, -0.00571, 0.05475, 0.04403, 0.01163, -0.0052, 0.05786, -0.06111, 0.0097, 0.00418, -0.05408, -0.07574, 0.01646, -0.04354, -0.07367, -0.05839, -0.04963, -0.09351], [0.00025, 0.04366, 0.07827, -0.09768, -0.07356, 0.00112, 0.09392, 0.10015, 0.06251, -0.11528, 0.02365, 0.04141, -0.01472, 0.11674, -0.0422, 0.07077, 0.09948, -0.10576, -0.18557, 0.02839, 0.00998, 0.04951, -0.04244, -0.11454, -0.01992, -0.08864, -0.00204, -0.01443, -0.07724, -0.01665, -0.04067, -0.11425, -0.09084, 0.08306, 0.06191, -0.11394, -0.07074, -0.06082, 0.00763, 0.0478], [-0.09342, -0.06348, 0.02171, -0.06414, 0.00915, -0.15077, 0.04704, -0.149, 0.00219, 0.00276, -0.05311, -0.00104, 0.01985, 0.09675, 0.10326, 0.04629, 0.02177, -0.1208, 0.07611, 0.0797, 0.09577, 0.06075, 0.11695, -0.00125, 0.12443, -0.01696, -0.01017, 0.14981, 0.08595, 0.02988, 0.06176, -0.08158, -0.10943, -0.1495, 0.16953, -0.02664, -0.10164, -0.04647, -0.05107, 0.03669], [-0.01097, -0.12837, -0.04249, 0.14305, 0.00808, 0.12617, 0.16412, 0.13125, 0.00856, 0.07587, 0.01116, -0.05475, -0.06666, 0.02216, -0.14244, -0.07104, 0.02158, 0.09806, -0.06723, 0.02818, 0.07046, 0.04355, 0.15297, -0.01632, -0.05625, -0.07535, 0.07327, 0.18618, 0.08657, 0.13656, 0.029, 0.04295, 0.00451, 0.05032, 0.03791, 0.11007, 0.01762, 0.04255, -0.04961, -0.00525], [-0.07232, 0.026, 0.05361, -0.10083, -0.1014, -0.13634, 0.03551, 0.08891, 0.02355, -0.01752, -0.01051, -0.05795, -0.01731, -0.08611, 0.06368, 0.00581, 0.05464, 0.00227, -0.0915, -0.10005, -0.04333, 0.06263, 0.09146, -0.01949, -0.1858, 0.09944, -0.11847, -0.02844, 0.0635, -0.17099, 0.00971, -0.05849, 0.05402, 0.08316, -0.1499, 0.10614, 0.00783, -0.06911, -0.04507, -0.11679], [0.00535, 0.03417, -0.09575, -0.01111, 0.01709, 0.04761, -0.06249, -0.02409, -0.10227, -0.01066, -0.0265, 0.00196, 0.02301, -0.0378, 0.01474, -0.09803, -0.12849, -0.03936, -0.05364, -0.14967, 0.09074, -0.01013, -0.16744, -0.1277, 0.00244, 0.1463, 0.05499, 0.01352, -0.04136, -0.1193, 0.00967, 0.049, 0.07613, 0.08677, -0.01738, -0.14061, 0.05606, -0.03515, -0.08524, 0.07777], [-0.09894, 0.0489, 0.04903, -0.03372, -0.0899, -0.02457, 0.05273, -0.01854, 0.002, -0.05123, -0.09624, -0.00035, -0.02652, -0.01902, -0.06782, -0.03102, 0.06937, 0.07614, 0.02266, 0.02086, -0.12889, -0.04598, -0.04485, -0.0213, -0.04846, -0.00442, 0.05989, -0.11651, 0.08099, 0.05418, 0.06269, 0.00812, -0.08996, -0.04511, 0.12263, 0.06123, 0.00902, -0.0494, 0.1096, 0.01542], [-0.06423, -0.08192, -0.07355, 0.03505, 0.02417, 0.00027, 0.02479, -0.0147, -0.01727, 0.05363, 0.06441, 0.06586, 0.00604, -0.07725, -0.1123, -0.09988, -0.08891, -0.00148, -0.11043, 0.01385, 0.12512, 0.0622, -0.04272, -0.03967, 0.08459, -0.04073, -0.06446, -0.02371, -0.01615, -0.00642, -0.03815, -0.00526, -0.09231, -0.00918, 0.18616, 0.11999, 0.00014, -0.09222, 0.06238, 0.04435], [0.08275, 0.12442, -0.06037, 0.09686, -0.08586, -0.04431, 0.04784, -0.05506, 0.00841, -0.13972, 0.02537, -0.08545, -0.01104, -0.04973, 0.0194, 0.1405, 0.05786, 0.12592, -0.06579, 0.17414, -0.05244, 0.04445, 0.00068, -0.04885, -0.02528, 0.17792, 0.04438, 0.0572, 0.02301, 0.11999, 0.04344, -0.01407, 0.15063, 0.10555, 0.08163, -0.08599, -0.01249, 0.09185, -0.0535, 0.08375], [-0.01366, 0.04015, -0.06916, 0.01347, -0.03153, 0.07561, -0.01809, 0.01738, -0.03293, -0.04735, 0.0975, 0.0563, 0.02103, 0.07678, 0.06807, 0.01218, 0.10784, -0.06921, -0.105, -0.07374, -0.1962, 0.00611, -0.04794, 0.06441, -0.08111, 0.056, 0.03832, 0.01714, -0.12546, -0.10303, -0.12127, -0.14435, -0.01025, 0.02307, 0.01287, 0.14195, 0.06799, 0.03269, 0.0746, -0.1072], [0.06805, -0.00098, -0.00319, -0.05551, 0.01397, -0.02895, -0.04574, 0.07227, -0.11993, 0.15446, -0.04414, 0.03475, 0.02315, 0.08114, 0.04227, -0.08356, -0.04992, -0.2305, -0.00679, -0.09135, -0.05935, -0.14546, -0.089, 0.08967, 0.07847, 0.07237, 0.01791, -0.10569, 0.04838, 0.00853, 0.05953, 0.0193, -0.02384, -0.07384, 0.14839, -0.05326, 0.00855, 0.06972, 0.04112, 0.02274], [-0.11322, 0.0401, 0.0122, 0.07085, 0.04385, 0.13146, -0.00537, -0.09591, 0.00049, -0.10485, 0.07981, -0.00126, 0.07669, -0.12081, -0.04408, 0.06665, -0.05098, -0.07184, -0.05976, 0.11888, 0.11901, -0.00635, 0.00578, -0.0687, -0.08852, -0.07501, -0.07311, -0.11179, -0.00809, 0.01834, 0.03465, -0.04851, 0.03485, 0.01849, 0.13205, 0.02279, -0.06874, 0.01059, 0.09627, -0.08851], [0.03306, -0.18985, 0.15523, 0.00549, -0.02955, -0.19365, 0.09545, -0.03043, -0.00453, -0.0191, -0.08405, 0.22486, -0.06751, -0.07567, 0.18226, -0.00057, -0.09427, -0.03477, 0.07977, -0.09442, -0.02404, 0.03991, 0.04947, -0.03402, -0.09617, -0.07318, -0.01182, 0.06455, -0.03598, -0.08344, 0.11214, 0.14048, -0.07718, 0.12099, 0.00704, -0.16396, -0.03607, -0.01291, 0.01428, -0.01155], [0.10762, 0.01556, -0.06135, -0.07187, -0.15575, -0.17359, 0.25783, 0.06783, -0.02564, 0.01029, 0.12569, 0.08754, 0.145, 0.02134, 0.08265, -0.05764, 0.07531, -0.04158, -0.00492, -0.02599, -0.04967, 0.10112, -0.09288, 0.06011, 0.09204, -0.09878, -0.0341, 0.03334, -0.08643, 0.06596, 0.03425, 0.06518, 0.01143, -0.04815, 0.00605, -0.00375, 0.0496, -0.0108, 0.11478, -0.04331], [0.05608, 0.03423, 0.01202, 0.08843, 0.0987, -0.04624, 0.1129, 0.07431, -0.02808, -0.03621, 0.04289, -0.04756, -0.0733, 0.06804, -0.03207, -0.01627, 0.0503, -0.06613, 0.02706, -0.16678, -0.00605, -0.09665, -0.04584, 0.1046, 0.04637, 0.06704, 0.09709, 0.01112, 0.11499, -0.17146, 0.03057, 0.05532, 0.02401, -0.08418, 0.04319, -0.06233, -0.0981, -0.04817, 0.04818, -0.02245], [-0.01177, 0.02107, -0.08033, -0.04096, -0.03088, 0.14366, -0.00086, 0.0844, 0.08086, -0.0011, 0.14892, 0.00071, 0.07434, 0.02801, -0.20052, 0.04969, 0.0333, 0.05959, 0.15348, -0.10146, 0.01318, -0.02275, -0.13093, 0.09879, -0.02094, 0.10979, -0.00767, -0.03827, 0.04249, 0.14731, 0.0589, -0.00911, 0.10879, -0.10662, -0.12571, 0.02436, 0.01561, 0.00111, -0.084, 0.04599], [-0.05487, -0.07209, -0.11544, -0.12085, -0.0598, -0.04137, 0.08151, -0.13451, -0.10537, 0.08868, 0.04933, 0.00259, 0.00808, 0.08425, 0.10623, 0.07079, -0.00033, -0.09256, 0.05935, -0.07186, -0.05182, -0.00324, -0.07744, -0.02906, -0.00833, 0.09013, -0.06849, 0.00143, 0.04182, 0.13292, 0.00634, -0.01528, -0.06263, -0.01186, 0.10328, -0.03044, -0.00675, 0.00509, -0.07183, 0.1626], [0.00693, -0.09225, 0.02766, 0.15356, 0.01645, -0.09922, 0.01009, 0.01667, -0.05002, 0.08088, -0.02904, 0.09344, 0.01974, -0.17061, -0.0216, -0.00653, -0.10044, 0.08512, 0.00015, 0.06303, 0.01877, 0.1355, 0.11342, 0.03052, 0.0368, -0.09474, 0.05872, -0.01626, 0.04762, 0.09864, 0.08676, -0.07058, 0.11594, -0.01422, 0.04782, -0.11683, -0.06432, 0.02596, -0.00934, -0.07614], [0.14796, -0.00562, 0.14018, -0.01523, -0.06497, 0.11759, 0.10768, 0.05177, -0.05803, 0.01799, -0.1016, -0.01992, 0.01714, 0.0049, -0.1236, -0.00598, -0.09532, -0.1854, -0.02651, -0.13199, -0.05293, 0.02382, 0.09216, -0.14369, -0.00635, 0.09016, 0.0167, -0.02861, 0.13621, 0.00878, -0.07772, -0.00424, -0.12313, -0.12114, 0.00838, 0.03481, -0.01549, -0.02499, -0.06457, -0.03899], [0.03953, 0.04212, 0.15628, 0.06532, -0.06648, -0.01266, -0.09864, -0.00857, 0.06198, 0.0232, -0.00159, 0.02282, 0.00792, -0.04653, -0.06946, 0.03635, 0.15982, -0.00309, 0.00292, -0.03816, -0.06705, 0.05871, -0.01048, -0.13455, 0.04125, 0.12444, 0.08013, 0.0323, 0.1643, -0.04033, 0.09374, 0.10999, -0.09578, -0.00014, 0.09487, -0.05933, 0.02431, -0.03505, 0.03431, 0.02918], [0.05278, -0.0305, -0.02856, 0.03078, -0.05384, -0.04358, -0.09046, -0.01147, 0.1575, -0.00112, -0.05293, -0.03622, -0.0433, -0.06081, -0.0391, 0.03167, 0.12581, 0.01381, 0.02514, 0.01524, 0.10453, 0.03082, -0.10633, -0.01452, -0.00481, -0.02859, -0.06364, -0.10825, 0.02395, -0.09285, 0.011, 0.10802, 0.06531, 0.08553, -0.04946, -0.00728, 0.11604, -0.05339, 0.00986, 0.0336], [0.03258, 0.07249, -0.02311, 0.11106, 0.01446, -0.01008, -0.05594, 0.01611, 0.16602, -0.00828, -0.08237, -0.08388, 0.07426, -0.12552, -0.17083, 0.07899, 0.13499, -0.11053, 0.06811, 0.08792, -0.0623, 0.02233, -0.0173, -0.07255, -0.03786, -0.12493, 0.03295, -0.04759, -0.0333, 0.00299, -0.08132, -0.01517, 0.00153, -0.00367, 0.203, -0.11726, -0.13289, -0.04359, -0.13634, -0.0982], [-0.02902, -0.06299, -0.01274, 0.11919, -0.08783, -0.13649, 0.0283, 0.06608, 0.03719, -0.04498, 0.06212, -0.05465, -0.04554, 0.11263, -0.08597, 0.09597, -0.01278, -0.04101, -0.07978, 0.09632, 0.04158, 0.01831, 0.01563, -0.0284, -0.10688, 0.0253, -0.07522, -0.00968, -0.01873, 0.10484, -0.02242, 0.11967, 0.02107, 0.21682, 0.04835, 0.02312, 0.10114, -0.00067, -0.03658, -0.035], [0.06597, -0.07591, -0.04718, -0.09564, -0.03608, 0.0063, 0.04295, -0.17604, 0.13404, -0.10144, 0.00776, -0.02273, 0.03639, -0.01459, 0.03591, -0.01175, 0.03757, -0.02872, 0.0204, -0.12694, 0.07291, -0.03056, -0.01721, 0.07383, 0.03132, 0.06679, 0.12281, -0.07008, -0.00607, -0.13232, 0.02963, -0.06152, 0.02091, 0.04529, -0.09017, -0.00915, -0.05527, -0.01617, -0.01685, 0.13435], [-0.03546, 0.09068, 0.03427, 0.00725, 0.05315, -0.06953, 0.01546, 0.06868, 0.01369, -0.0181, 0.21553, 0.07249, 0.07814, 0.01047, -0.11605, -0.07108, 0.10809, -0.09343, 0.14011, -0.10271, -0.09066, 0.01887, -0.09998, -0.11602, -0.04461, -0.03674, -0.02551, -0.07418, -0.0139, -0.06063, 0.0156, 0.15357, 0.01261, -0.02468, 0.09303, -0.02045, -0.0827, -0.03146, 0.03092, -0.18224], [-0.0016, -0.27447, -0.01058, -0.01764, 0.10436, 0.14019, -0.02074, 0.02887, -0.00798, -0.0855, -0.03875, -0.12707, -0.02741, 0.01711, -0.08999, -0.0631, 0.05089, -0.09127, -0.07592, -0.03528, 0.00333, -0.0282, 0.09664, -0.19067, 0.03142, -0.05206, 0.02796, 0.04014, 0.05803, 0.08656, -0.0792, -0.02757, 0.02459, 0.01685, 0.07994, -0.00068, -0.01821, -0.0248, -0.12171, 0.07135], [0.01552, 0.07363, 0.00648, -0.02935, 0.03503, -0.04818, 0.14531, -0.172, 0.07528, 0.04229, -0.04926, -0.08349, 0.06316, 0.10588, -0.115, -0.00715, -0.02431, -0.11778, -0.02234, 0.06788, -0.02054, -0.12064, 0.0103, 0.00124, 0.01359, -0.04024, -0.17391, 0.07954, -0.02005, -0.02961, -0.01067, -0.07226, 0.0559, 0.01952, 0.04889, 0.02421, 0.124, -0.10019, -0.10648, -0.10133], [0.01665, 0.06924, -0.07774, 0.06748, -0.0172, -0.09121, -0.00835, 0.03174, -0.09422, 0.04231, 0.05377, 0.05975, -0.11786, 0.10832, -0.07463, -0.04346, -0.00879, -0.01005, 0.02678, 0.14592, -0.02785, -0.09882, -0.00088, -0.0064, -0.02805, -0.13571, 0.03158, -0.04609, -0.01643, 0.13419, -0.08719, 0.00552, 0.22707, 0.10456, -0.0346, 0.14646, -0.10548, 0.07517, -0.03082, 0.05412], [-0.13845, -0.02862, -0.00536, -0.06834, 0.11908, 0.0038, -0.02845, 0.0819, -0.0034, -0.05787, -0.01393, -0.04263, -0.08188, 0.06956, -0.07328, -0.03129, 0.0382, -0.06866, 0.08616, -0.00399, -0.11824, 0.01954, -0.10608, -0.05333, -0.03367, -0.02222, 0.025, 0.09169, 0.03048, 0.0565, -0.06095, -0.05582, 0.09125, -0.07537, -0.0531, -0.12752, -0.02444, -0.08862, 0.05261, -0.04048], [-0.03452, -0.07869, 0.14699, 0.01651, 0.10071, -0.03665, 0.02451, 0.14651, 0.0689, -0.03543, 0.00819, -0.11731, 0.10031, 0.00082, 0.09686, 0.04708, -0.09099, -0.13813, 0.08064, -0.07873, 0.10858, 0.06853, -0.08212, 0.0554, -0.07868, 0.0519, -0.02518, 0.14881, 0.01678, 0.02985, 0.00681, 0.04886, 0.1126, 0.01643, 0.02998, 0.04438, 0.01031, -0.00857, -0.03267, -0.0169], [0.03248, 0.09334, 0.0774, -0.09966, 0.03151, 0.00868, -0.0821, -0.20012, 0.03689, -0.00126, -0.02776, 0.08832, -0.12081, -0.13029, 0.05338, 0.06666, -0.00157, -0.0612, 0.01294, -0.10461, -0.09961, -0.00791, 0.03668, -0.10579, -0.0956, -0.01981, -0.05743, 0.12023, 0.048, -0.14891, -0.19298, -0.05418, -0.09798, 0.16912, 0.0167, 0.13791, -0.11068, -0.00962, 0.12998, -0.05918], [0.02354, -0.04916, -0.06914, 0.01678, 0.04212, -0.00591, 0.03384, -0.07981, -0.06978, 0.11023, 0.0879, -0.06277, 0.03386, -0.20695, -0.11163, -0.07983, -0.06729, 0.08044, -0.04472, -0.08165, 0.01889, -0.04073, -0.0468, 0.06492, 0.0628, -0.14482, -0.00636, -0.03889, 0.02106, -0.0121, -0.00143, -0.01945, 0.08067, 0.01005, -0.08455, -0.10557, -0.06926, 0.1361, 0.03651, 0.1472], [0.02361, -0.01291, -0.04928, -0.08965, 0.1131, -0.11656, -0.08773, 0.04611, 0.04364, 0.13679, 0.00346, -0.14852, 0.02295, 0.07865, -0.04708, -0.02995, -0.07179, 0.06124, 0.06687, -0.09867, -0.00416, -0.06898, 0.04769, 0.00798, 0.17443, 0.00867, -0.01014, -0.03333, -0.0737, -0.24768, -0.0327, 0.09659, -0.05626, -0.06635, 0.04255, 0.0811, 0.09368, 0.06079, -0.05141, 0.06384], [-0.07363, 0.24795, 0.13962, 0.02418, 0.04917, -0.07707, 0.03995, -0.11548, 0.05428, 0.00033, -0.03004, -0.11802, -0.13025, 0.07384, -0.13566, -0.04881, -0.08896, 0.17229, -0.06717, 0.08373, -0.03831, -0.08104, 0.01264, 0.05019, -0.10144, -0.07704, 0.1229, 0.00763, 0.00781, -0.00158, 0.06268, 0.03279, 0.13676, 0.05647, 0.02878, -0.05112, -0.05815, 0.06665, -0.09722, -0.0157], [-0.07944, -0.06694, -0.0054, -0.02112, -0.05033, -0.06965, 0.15185, 0.00102, 0.05542, 0.05305, 0.08617, -0.02562, 0.14159, -0.05272, -0.00632, 0.09705, 0.0543, 0.10255, -0.05555, -0.13526, 0.02297, 0.0601, -0.00349, 0.00957, 0.10236, 0.01419, -0.08729, -0.00587, 0.08332, 0.08145, 0.1338, 0.0125, -0.03727, -0.28127, -0.09551, 0.0664, -0.16269, -0.05678, 0.02527, 0.05207], [0.00663, 0.00667, 0.01672, -0.12454, 0.02523, 0.16973, -0.08462, 0.05117, -0.04316, 0.1733, -0.09569, 0.06936, -0.08858, -0.16912, -0.01375, -0.08838, 0.08008, -0.12666, 0.17818, 0.05367, 0.04699, 0.11634, 0.02442, 0.13728, 0.00274, 0.12436, 0.00876, 0.01486, 0.05042, -0.1147, -0.05354, 0.01915, 0.07934, 0.01514, -0.12716, 0.06968, -0.00522, 0.15201, 0.02435, 0.19855], [0.05896, -0.02976, 0.04457, 0.01945, 0.12796, -0.06301, -0.00576, -0.05691, -0.08507, 0.07994, -0.02838, -0.01833, -0.0543, -0.05848, -0.14261, 0.06709, -0.12487, -0.11138, -0.07522, 0.10422, -0.18605, 0.06856, -0.01419, -0.06119, 0.13932, 0.05377, 0.10161, -0.00528, -0.04749, 0.01459, 0.03301, -0.07752, 0.0307, 0.05034, 0.02524, -0.03243, -0.07771, -0.17462, 0.00902, 0.07323], [0.00572, -0.02448, 0.10157, 0.00621, 0.04612, -0.05226, -0.02627, 0.10644, -0.01461, -0.09706, -0.00398, -0.03939, 0.03282, 0.01596, 0.08179, 0.02563, 0.0805, 0.13208, -0.2117, -0.08452, -0.12267, -0.00701, -0.03951, 0.01592, -0.02675, 0.01014, 0.0379, 0.12127, 0.11683, -0.01872, -0.17429, 0.00726, -0.04016, 0.01093, -0.08617, -0.06373, 0.04272, 0.02138, 0.10834, -0.007], [-0.00858, -0.17358, 0.02115, -0.02255, 0.04549, -0.03702, 0.0188, -0.0107, 0.08368, -0.1114, -0.09993, -0.08003, -0.07604, -0.10914, 0.005, -0.01701, -0.03462, 0.06265, 0.03308, 0.07728, -0.0454, 0.05485, -0.08403, 0.02239, -0.09385, 0.04977, -0.00615, -0.09872, -0.02158, -0.01533, 0.02681, 0.13224, 0.08187, 0.01494, 0.06005, -0.02103, -0.07678, 0.03329, -0.02081, 0.03459], [-0.10258, -0.04329, -0.00747, -0.02378, -0.05005, 0.02368, -0.10353, 0.00471, -0.03432, -0.05745, 0.01309, 0.07748, -0.08875, -0.07617, -0.02431, 0.11105, 0.09982, -0.05255, -0.01297, 0.05144, 0.05415, -0.04974, 0.02161, -0.04097, 0.00493, 0.05314, -0.01399, 0.11745, 0.05577, -0.13474, 0.11018, 0.03541, -0.10012, 0.02056, -0.02, -0.02176, -0.16485, -0.00729, 0.0974, -0.00539], [0.05099, -0.03105, 0.03446, 0.04978, -0.05905, 0.04867, 0.0367, 0.15012, -0.02236, -0.00071, -0.05045, -0.14014, -0.04974, -0.01604, -0.19702, 0.14954, 0.01999, -0.05902, -0.03051, 0.0132, 0.0487, 0.02832, 0.0199, -0.01525, 0.1538, -0.03284, 0.05627, -0.09851, 0.06237, 0.04261, -0.0815, -0.02473, 0.00876, 0.0628, -0.01529, 0.0227, -0.01966, 0.04183, 0.14655, 0.10255], [0.14005, -0.0435, 0.06039, -0.13374, 0.06217, -0.11705, -0.07068, 0.05004, 0.01667, 0.04939, 0.05903, 0.01522, 0.01723, 0.0553, -0.03937, 0.01195, 0.01093, 0.06855, -0.00937, 0.00558, 0.11482, -0.0802, -0.01058, 0.0305, 0.00612, 0.07889, -0.09268, 0.09337, -0.04309, -0.00677, -0.05515, 0.08645, -0.12746, -0.05286, 0.01273, -0.09852, 0.04096, 0.041, -0.0207, -0.04191], [0.01149, 0.04514, -0.02472, -0.09245, -0.00768, -0.08014, -0.03181, -0.06867, -0.00601, 0.02937, 0.01214, 0.04285, -0.0598, 0.10294, 0.01938, 0.03472, -0.00977, 0.15073, -0.06743, -0.03686, -0.12373, 0.09023, -0.11188, 0.04355, -0.04405, -0.12512, -0.08864, 0.02731, 0.06662, 0.04939, 0.08096, 0.0361, -0.00206, -0.08172, -0.01587, -0.06029, 0.03277, -0.05466, 0.00681, -0.1325], [0.01333, 0.00491, -0.03927, -0.10624, 0.12417, 0.05219, 0.01909, 0.00081, 0.05938, -0.0621, 0.02025, 0.0192, 0.00487, 0.06232, -0.09391, 0.0005, 0.0741, -0.09402, -0.07123, -0.08486, 0.23027, 0.05444, 0.03214, 0.01808, -0.07505, 0.01841, 0.01107, 0.0831, 0.05142, 0.05339, -0.02394, 0.04742, 0.03432, 0.08056, -0.01616, -0.01112, -0.0657, -0.06672, -0.02511, -0.02054], [-0.06157, -0.16953, 0.09033, -0.04226, 0.09732, 0.04904, 0.04491, -0.07181, -0.0603, -0.04946, 0.0056, -0.00901, 0.01716, -0.18876, -0.08179, -0.04733, 0.12788, 0.00082, -0.02812, -0.13615, 0.11635, 0.05432, -0.07729, 0.00122, -0.03275, -0.05982, -0.09473, 0.08266, -0.1116, 0.12264, -0.25122, -0.17542, -0.11492, 0.01345, -0.04003, -0.04499, 0.09825, -0.08214, 0.07478, 0.0424], [0.01568, -0.03977, 0.13353, 0.05449, -0.02811, 0.11667, -0.04932, -0.11741, -0.08984, 0.02575, 0.0219, -0.06216, 0.0103, 0.08398, -0.07769, 0.02793, 0.04783, -0.01768, -0.03993, 0.00636, 0.03412, 0.07572, 0.02374, 0.14345, 0.08536, 0.0891, 0.08106, -0.03, 0.1377, -0.20935, -0.00175, -0.05342, -0.17076, 0.09418, 0.07337, -0.06417, -0.10467, -0.05062, -0.03676, 0.18011], [-0.11463, -0.01957, 0.01828, -0.01248, 0.05808, -0.05141, -0.05913, 0.03973, -0.00668, 0.05276, -0.02758, 0.08518, 0.02269, 0.02745, -0.00487, 0.01885, -0.00673, -0.00823, 0.0141, -0.16672, -0.01015, 0.04844, -0.10093, 0.12031, -0.17486, 0.06029, -0.12582, 0.0844, 0.06347, -0.16948, -0.10806, -0.0925, 0.06584, 0.13614, 0.06167, -0.00159, 0.06899, 0.06056, 0.02276, 0.05041], [-0.04185, 0.11649, -0.02011, 0.07201, 0.01958, -0.17698, 0.03005, 0.01207, 0.20709, -0.1268, 0.12945, -0.04824, -0.05097, 0.08105, -0.10411, 0.07156, 0.06592, -0.07207, -0.03164, 0.05436, 0.07099, -0.03165, -0.00142, 0.14935, -0.08784, 0.01993, 0.13195, 0.06472, 0.00015, 0.0168, 0.19064, 0.0943, 0.02322, 0.06454, -0.04325, 0.02396, 0.03292, -0.04321, -0.00806, -0.04499], [-0.05351, -0.06071, 0.11334, -0.19077, -0.03808, 0.03992, 0.01822, 0.0738, 0.01704, 0.05718, -0.13704, -0.01162, -0.03793, 0.07823, -0.17594, -0.02352, -0.0403, -0.13164, 0.12402, -0.05185, -0.03126, -0.10532, 0.07033, -0.01929, 0.1006, 0.13878, 0.00047, 0.00101, 0.03295, -0.0609, -0.05906, 0.0892, 0.00089, 0.13621, 0.00383, 0.09068, 0.17428, 0.03594, -0.12843, -0.0521], [0.07643, -0.01135, -0.02857, -0.1185, -0.0245, -0.03092, 0.04245, -0.05447, 0.103, 0.0076, -0.0488, -0.01407, 0.02479, -0.04999, -0.0647, -0.05855, -0.14134, -0.07479, -0.19838, 0.11016, 0.06365, 0.02576, -0.03817, -0.00914, -0.04332, -0.02762, -0.05852, 0.11088, -0.08082, 0.18616, 0.05973, 0.06362, -0.07635, -0.01009, -0.08599, -0.05254, 0.03951, -0.237, 0.09184, -0.08261], [0.05686, -0.01535, 0.06049, -0.01224, 0.0945, 0.04012, -0.07278, -0.02026, -0.04317, -0.03855, -0.06108, -0.09053, -0.05076, -0.05987, -0.12588, -0.13474, 0.09734, 0.10863, -0.06626, -0.06101, 0.04826, 0.07302, 0.05338, -0.0224, 0.02857, 0.09007, 0.12842, 0.08922, 0.15955, -0.16076, 0.08998, -0.04413, -0.04444, -0.03113, 0.04503, -0.07566, -0.08452, 0.05363, -0.1155, 0.05162], [0.05597, -0.14332, 0.09343, -0.17152, 0.07188, 0.03301, 0.05948, 0.01002, 0.00871, -0.07144, 0.07193, -0.04997, 0.09126, -0.02404, 0.07956, -0.13014, -0.00427, -0.01394, 0.03311, -0.13934, -0.00331, -0.01073, 0.03842, 0.0192, -0.05759, -0.01732, 0.01158, -0.02877, 0.00438, -0.05204, -0.01309, 0.11436, -0.02436, 0.06299, 0.08845, 0.05059, 0.02663, -0.00242, 0.03931, 0.04347], [-0.0367, 0.00742, 0.0724, -0.02233, 0.00329, 0.04503, -0.17284, 0.02976, -0.09479, 0.05974, -0.05705, -0.12326, 0.02442, 0.00509, 0.03436, 0.04477, 0.1548, -0.07496, 0.10656, -0.16618, -0.03927, -0.06493, 0.09059, 0.10868, 0.15231, -0.18899, -0.05881, 0.18019, 0.04019, -0.04266, -0.00928, -0.03055, 0.0126, -0.20161, -0.00163, -0.04264, -0.0175, 0.18334, -0.11191, -0.00067], [-0.16901, 0.06014, 0.05719, 0.00251, 0.07346, -0.14349, -0.04599, 0.05074, 0.07373, 0.05467, 0.08219, -0.12457, -0.00019, 0.14893, 0.04451, -0.05891, -0.12166, 0.06796, -0.0377, -0.05207, 0.03774, 0.02171, 0.01702, -0.00484, 0.09446, -0.19241, 0.17146, 0.09271, 0.02524, -0.0111, 0.03176, 0.05634, 0.05876, 0.02649, 0.01366, 0.01768, -0.1354, 0.03316, -0.01114, -0.04044], [0.11179, 0.18651, 0.05061, -0.03737, -0.09704, -0.04975, -0.04297, 0.13309, -0.06276, -0.04204, -0.03953, 0.037, 0.0172, 0.08681, 0.10324, 0.0686, -0.16933, -0.09144, 0.01599, 0.05101, -0.16895, -0.01389, -0.03122, 0.01015, 0.10686, 0.02559, 0.20341, 0.12622, 0.07305, -0.09685, -0.03972, -0.09855, 0.05662, -0.04872, -0.11476, 0.09945, -0.00916, -0.05665, -0.03592, -0.12272], [-0.04255, 0.16601, -0.07718, 0.00479, -0.01391, -0.02542, -0.04757, 0.05813, 0.01547, 0.06319, -0.09854, -0.06824, -0.04568, 0.05989, 0.04429, 0.00686, 0.04549, 0.10016, 0.048, -0.0285, -0.00293, 0.00079, 0.09723, -0.04846, 0.02556, 0.00654, -0.04915, -0.02695, -0.15555, 0.06414, -0.0796, 0.0086, -0.03304, 0.19094, 0.01041, 0.08746, -0.01977, -0.02523, 0.00458, 0.01528], [0.06144, 0.06136, 0.06715, -0.10602, -0.03548, -0.02445, -0.13225, -0.09396, -0.03772, -0.00445, -0.09567, -0.12673, 0.07752, -0.02125, -0.07612, -0.19351, -0.08368, 0.05631, -0.04384, 0.07317, 0.1142, 0.0295, -0.06453, 0.11887, 0.15771, -0.0033, 0.18645, 0.00567, 0.08716, 0.01908, 0.0603, 0.00095, -0.03492, -0.13558, 0.01998, -0.00739, -0.15242, 0.0816, 0.03544, -0.07754], [0.07463, 0.01791, -0.10693, 0.15889, -0.08691, -0.07646, -0.04418, 0.05206, -0.01584, -0.09614, -0.084, 0.08957, 0.05528, 0.0377, 0.00406, 0.11305, -0.03303, 0.01816, 0.00464, 0.12902, 0.00411, 0.06223, 0.01303, -0.00789, 0.03807, 0.10654, 0.04713, 4e-05, 0.11697, 0.13808, -0.04298, 0.02483, -0.06785, 0.06366, -0.08734, 0.02672, -0.10454, 0.12929, -0.03645, -0.01795], [0.03464, 0.14016, 0.15648, 0.10858, -0.03102, 0.06452, -0.01581, 0.02931, -0.08015, -0.0076, 0.03262, -0.11685, 0.16029, 0.03957, 0.002, -0.05201, -0.02317, 0.03564, 0.09632, 0.00288, -0.07231, 0.10862, 0.07572, 0.03902, -0.00298, -0.00725, 0.02208, 0.02844, -0.1313, 0.17438, 0.12604, 0.02318, -0.07795, -0.11059, 0.07435, 0.01728, -0.03392, 0.04254, -0.03954, 0.03511], [0.04091, 0.06209, 0.13782, 0.16791, -0.03225, -0.05464, 0.09836, 0.0955, -0.03494, 0.04313, 0.03938, -0.12968, 0.07843, -0.01181, 0.02222, 0.04255, 0.10322, 0.09342, -0.0322, -0.01462, 0.10276, -0.13859, 0.0356, 0.00519, -0.15132, 0.07765, 0.14802, 0.04698, 0.0043, -0.10042, -0.08392, -0.09564, 0.04996, 0.10487, -0.01742, -0.00413, -0.02951, 0.13695, -0.09827, -0.05673], [0.07163, 0.02834, -0.0641, -0.0124, -0.18572, -0.08163, -0.18057, 0.00586, -0.06163, -0.00865, 0.01822, -0.11928, -0.06727, -0.00014, 0.06231, 0.08813, 0.07527, 0.06898, 0.01858, -0.0402, -0.1459, 0.08836, 0.01841, 0.07666, -0.02278, 0.10904, 0.14692, -0.07359, -0.01043, -0.0329, 0.01516, 0.01736, -0.05838, 0.10386, 0.0232, -0.08233, 0.07069, 0.01078, -0.17209, -0.04711], [0.04472, -0.05853, 0.00989, 0.06827, -0.00101, 0.02444, 0.01966, 0.04801, -0.05174, 0.20403, 0.05427, 0.04179, 0.05391, 0.03988, 0.0526, -0.0899, -0.04656, 0.03734, -0.02201, -0.03963, -0.07766, -0.08758, -0.02806, 0.07794, 0.02434, -0.00417, 0.06158, -0.03042, 0.09566, 0.20698, -0.09884, -0.03495, -0.07846, -0.01666, 0.08357, -0.10027, -0.02083, 0.09577, 0.02676, -0.14829], [0.01005, 0.05423, 0.01497, -0.04119, 0.10548, 0.00389, -0.07302, -0.13062, -0.0242, 0.04328, -0.02186, -0.01497, 0.04395, -0.01765, -0.05137, 0.05864, 0.0158, -0.00866, -0.01404, 0.07811, -0.13747, 0.03169, 0.07406, 0.06129, 0.05816, 0.05064, -0.10376, -0.06115, -0.13674, -0.16954, -0.06699, -0.01723, 0.12162, 0.06968, -0.05686, 0.00415, 0.10667, -0.09532, 0.04082, -0.00587], [-0.04517, 0.02795, -0.06059, -0.02231, -0.03078, -0.04849, -0.10879, 0.14652, 0.06564, 0.16515, -0.04298, -0.01022, -0.02272, 0.12265, -0.10486, 0.06084, -0.07584, -0.02185, -0.03072, -0.00727, -0.04559, -0.09453, 0.17724, -0.0826, 0.10201, -0.01379, -0.00689, -0.01772, 0.0717, 0.07504, 0.02839, -0.05498, 0.0307, -0.07382, -0.08593, 0.00591, -0.07318, 0.04874, 0.09743, -0.05251], [-0.08637, 0.062, 0.02095, -0.03039, -0.02376, -0.13329, -0.00577, 0.02191, -0.00694, -0.10454, 9e-05, 0.07107, -0.08513, -0.18402, -0.03346, 0.11545, 0.01985, -0.07006, 0.00994, 0.00078, 0.07164, 0.03087, 0.02892, -0.07555, 0.02277, 0.11966, -0.02143, 0.22231, -0.00289, 0.05701, -0.12357, 0.01859, 0.08073, -0.0225, 0.01969, -0.11638, -0.11551, -0.08525, -0.19016, -0.04215], [-0.0642, 0.11141, 0.03686, -0.07637, -0.11996, 0.02872, -0.10492, -0.09009, -0.14825, 0.13159, -0.07461, -0.02281, 0.02886, 0.06549, 0.07456, -0.05072, -0.00022, -0.08554, -0.11859, -0.11785, 0.01263, 0.07733, -0.06884, -0.03054, 0.07794, 0.04262, -0.06151, -0.13452, 0.04846, -0.0482, -0.06193, -0.06612, 0.03004, 0.00347, 0.01705, -0.05832, 0.05177, 0.04985, 0.00579, -0.04808], [-0.02498, 0.00574, -0.01762, 0.07124, 0.00562, 0.05568, -0.03027, -0.08962, -0.00024, 0.01426, 0.00057, 0.14034, -0.12394, -0.15616, -0.11512, 0.04745, -0.10198, 0.02273, -0.00818, 0.02727, 0.13577, -0.02575, 0.02409, 0.03115, -0.1313, -0.12693, 0.11951, -0.00646, -0.03341, 0.04277, -0.07282, -0.04617, -0.16061, -0.01597, -0.10598, 0.02546, -0.01198, 0.09049, 0.06788, -0.03936], [0.05274, -0.04134, -0.01092, -0.06582, 0.10369, -0.03718, 0.00769, -0.01077, -0.09987, -0.06573, -0.16443, -0.06808, -0.00564, 0.1133, -0.05144, 0.03907, -0.0368, 0.03894, 0.05057, -0.02507, 0.07774, 0.08133, 0.02132, 0.00441, -0.0496, -0.10755, -0.04544, -0.22544, 0.00866, 0.01355, -0.00537, 0.02472, -0.03814, 0.14674, 0.02827, 0.00689, 0.02542, -0.03614, 0.02013, 0.01892], [0.11131, 0.00736, -0.11254, -0.04263, -0.04397, 0.13432, -0.08282, -0.09532, -0.05799, -0.1156, 0.06451, -0.16749, 0.009, 0.01345, -0.18361, -0.0216, 0.01487, -0.08107, 0.03692, -0.0932, -0.1323, -0.02631, -0.14836, -0.04108, 0.0479, -0.02848, -0.03427, -0.08804, -0.05761, 0.03163, -0.0063, -0.06187, 0.07062, -0.03748, -0.15307, -0.08088, -0.03466, -0.00467, -0.00638, -0.1202], [0.06395, 0.05004, -0.03163, -0.03975, 0.03169, -0.0332, 0.00961, -0.02984, 0.06604, 0.04713, 0.03054, 0.07115, -0.0325, -0.06067, 0.06878, 0.05999, -0.01782, -0.0443, -0.02956, 0.04832, 0.0785, -0.11862, 0.0492, -0.0332, -0.0339, 0.04425, -0.11655, 0.05305, -0.06408, -0.12895, 0.00716, 0.06531, -0.0381, -0.01102, -0.04585, 0.11203, 0.09746, -0.08033, 0.07963, 0.10313], [-0.12701, 0.03181, -0.15823, -0.03706, 0.03057, -0.04411, 0.06708, -0.02979, -0.04717, -0.08191, 0.16878, 0.02977, -0.09732, 0.09903, 0.12621, -0.0107, -0.08094, -0.08602, -0.16701, -0.13166, 0.03793, -0.03939, 0.02004, 0.00423, -0.0074, 0.02988, -0.12726, -0.03214, -0.10206, -0.02739, -0.06665, 0.01025, -0.0964, -0.01539, 0.01369, -0.05669, -0.02476, 0.12238, -0.10194, 0.01069], [-0.01163, -0.02187, -0.04984, 0.08946, -0.08085, -0.07252, 0.02518, 0.06187, 0.01444, 0.04144, 0.04411, -0.13677, 0.0014, -0.01013, 0.07415, -0.05341, -0.14221, -0.02673, 0.08889, -0.01011, 0.10767, -0.04631, 0.01096, 0.02349, -0.04488, 0.03135, -0.00722, 0.17682, -0.13817, -0.02991, -0.00545, 0.0236, 0.07635, -0.03402, -0.05924, 0.05551, -0.04169, 0.05076, 0.10692, -0.03625], [0.05921, -0.00053, -0.0697, 0.02926, 0.02347, 0.08366, -0.0991, -0.02549, 0.15915, 0.04989, 0.01614, -0.00773, -0.0954, -0.02411, -0.03271, 0.06888, -0.02798, -0.00186, 0.01656, -0.01929, -0.04663, -0.028, 0.00237, -0.0304, -0.13469, 0.0615, -0.06121, -0.01812, 0.08238, -0.17923, -0.03129, 0.08054, -0.04617, -0.01189, -0.03498, -0.09506, -0.01038, 0.12322, 0.06052, -0.03274], [-0.00884, -0.09547, -0.09364, -0.09379, -0.10669, -0.02512, 0.04478, -0.09383, 0.07704, -0.00243, -0.06231, 0.02166, 0.04196, 0.02462, -0.07632, 0.05232, -0.08188, -0.17711, 0.09504, 0.1378, 0.02981, 0.04946, 0.06237, 0.11247, -0.11299, -0.03669, 0.03781, 0.03312, -0.06386, -0.0716, 0.08245, -0.00963, -0.06698, 0.00568, -0.12681, -0.01605, 0.05769, 0.05039, -0.02165, -0.06315], [0.00854, -0.03123, 0.01424, 0.02122, 0.00785, -0.12248, -0.01236, 0.0883, 0.08123, 0.01325, -0.14402, -0.00541, 0.13162, -0.11538, 0.16537, -0.08531, 0.0002, -0.0563, -0.05754, 0.04084, 0.02363, -0.00834, -0.00598, 0.04815, 0.07822, -0.12345, 0.03563, 0.12397, 0.04534, 0.03358, 0.04571, 0.03519, -0.09699, -0.00622, 0.03107, -0.08263, 0.01223, 0.02584, 0.03256, -0.09867], [-0.03716, 0.04136, -0.05542, -0.01672, 0.04287, -0.08247, 0.05661, 0.0343, -0.00024, 0.02064, -0.03481, -0.05679, 0.00111, -0.00063, 0.01038, 0.0168, -0.0744, -0.06419, 0.08718, -0.03813, 0.04788, 0.01279, -0.01845, -0.0171, -0.02073, 0.05656, -0.13995, 0.11598, 0.01313, 0.03242, -0.21221, -0.06349, -0.02442, 0.12745, -0.16707, 0.01347, -0.12345, 0.11211, -0.18352, -0.17972], [0.07371, 0.03176, 0.0266, -0.11489, 0.05613, 0.10678, -0.135, -0.07419, 0.06676, 0.16917, -0.16278, -0.09233, -0.02381, -0.10422, -0.05647, -0.00406, -0.01735, 0.06136, 0.09424, 0.00905, -0.02396, -0.12955, -0.03454, 0.02496, -0.1538, 0.03213, -0.01755, 0.00183, 0.09344, 0.05157, 0.08192, -0.13095, 0.04251, -0.01035, 0.00852, -0.08109, -0.09234, -0.02869, 0.0162, 0.01414], [-0.08681, -0.06034, -0.04015, 0.06646, -0.00434, -0.13366, -0.00556, 0.01289, -0.06276, -0.07005, -0.08365, -0.03889, -0.0487, 0.03237, 0.12014, -0.02726, -0.0231, -0.02916, 0.04156, -0.08686, -0.12993, -0.11939, -0.1217, 0.09956, -0.05124, 0.01416, 0.08698, 0.17021, -0.03735, -0.09158, -0.01286, 0.01172, -0.0027, 0.08496, -0.04092, 0.0432, 0.00165, 0.12776, 0.07322, 0.11087], [-0.00798, -0.03378, 0.00615, -0.05206, 0.04302, -0.00918, -0.06813, 0.10703, -0.12066, 0.04187, -0.05427, -0.12247, -0.02732, 0.07687, 0.04578, 0.01349, -0.05877, -0.13272, 0.15263, -0.11609, 0.06496, -0.10855, 0.02337, 0.1484, 0.07599, -0.03325, -0.22158, -0.14063, -0.04204, -0.00057, 0.09366, 0.16725, 0.17878, -0.05377, -0.05552, -0.10168, 0.0364, -0.11087, 0.08303, 0.06887], [0.03061, 0.01986, -0.05703, -0.00566, 0.1183, -0.0283, -0.09884, -0.0135, 0.04656, -0.0494, 0.00132, -0.0411, 0.02278, 0.12265, -0.00437, 0.0698, -0.07512, -0.03122, 0.05368, -0.03688, 0.10723, 0.1508, 0.11931, -0.0717, -0.16833, 0.08659, 0.02576, -0.06804, 0.03447, 0.00289, -0.07953, -0.04098, 0.0387, 0.04981, 0.02412, -0.04313, -0.08392, 0.06994, -0.01346, 0.01457], [0.03886, 0.06571, -0.05956, 0.12735, 0.03482, -0.02636, 0.18245, -0.19753, -0.05372, -0.00975, -0.07752, 0.00837, -0.03159, 0.13037, 0.09228, 0.08951, 0.04002, 0.08803, -0.03918, -0.1082, 0.04611, -0.14525, -0.08809, -0.02747, -0.00706, -0.03733, -0.10923, 0.01286, 0.07041, 0.05826, 0.00626, -0.0943, -0.00222, 0.00069, -0.0223, 0.00411, -0.058, -0.00979, -0.05096, 0.01107], [0.02151, -0.11042, -0.01929, -0.00187, 0.09559, -0.10654, -0.072, 0.05002, -0.09489, -0.11579, -0.0445, -0.05765, -0.05102, -0.08422, 0.04414, 0.13898, 0.17162, 0.0451, -0.02292, 0.0984, 0.10695, 0.02054, -0.0209, -0.0042, -0.07633, 0.12383, -0.03608, 0.02944, -0.07996, 4e-05, 0.05076, 0.06346, -0.08889, -0.07237, 0.01983, 0.01406, 0.04632, -0.01988, -0.08574, 0.03028], [-0.08498, -0.04858, -0.01584, -0.06821, -0.03586, -0.07672, -0.05004, 0.11779, -0.03137, -0.07654, 0.23264, -0.02369, -0.08177, -0.00509, -0.0532, -0.02657, -0.06969, -0.04562, -0.1052, -0.05021, 0.02203, 0.12827, -0.06129, 0.07669, -0.0431, 0.04751, -0.07138, 0.04832, 0.0219, 0.05054, 0.07002, 0.04344, -0.09747, -0.03587, -0.01299, -0.0041, -0.00598, -0.14261, 0.11401, 0.04294], [-0.129, 0.1801, 0.02002, 0.01373, -0.07166, -0.16113, -0.05352, -0.03966, 0.03859, -0.01317, -0.0624, -0.01006, -0.03548, 0.0551, 0.04336, 0.04389, -0.04442, 0.07442, 0.2859, -0.05266, 0.00612, -0.02563, -0.04186, 0.11479, 0.16955, -0.07152, 0.11476, -0.02252, 0.0173, -0.01196, 0.15459, -0.00687, -0.0976, 0.08402, -0.034, -0.08998, -2e-05, 0.0488, -0.14242, -0.03103], [0.06975, 0.19751, 0.01769, -0.12905, -0.06506, -0.04719, 0.2038, 0.04311, -0.19929, 0.04579, 0.08226, 0.15804, 0.05884, 0.19283, -0.03247, 0.0637, -0.13371, -0.00408, 0.04917, -0.08022, 0.07041, -0.04424, 0.00438, -0.10692, -0.01177, 0.03831, 0.15535, 0.15159, 0.19311, -0.09488, 0.0085, -0.03949, 0.14653, -0.04257, 0.03982, 0.03729, -0.06576, -0.0754, -0.08986, 0.00359], [-0.10692, 0.0757, -0.08403, -0.08301, 0.18852, -0.02878, -0.11922, 0.05398, -0.02253, 0.10275, 0.02575, 0.06022, 0.07664, -0.00688, 0.09873, -0.06955, 0.02354, -0.05694, 0.0696, -0.01484, 0.04146, 0.02382, -0.03033, -0.04809, -0.07906, -0.01021, 0.01666, 0.03046, -0.07701, -0.03206, 0.00918, 0.10838, -0.02049, 0.04167, 0.07124, 0.03682, -0.00415, -0.07127, 0.04299, -0.07923], [-0.01898, -0.00828, 0.03012, -0.07938, 0.064, 0.03905, -0.00334, 0.04805, 0.05455, 0.05023, -0.03626, -0.0097, 0.08232, -0.0441, -0.05913, 0.02629, -0.05324, 0.04959, -0.00829, 0.02823, 0.12229, 0.05419, 0.11366, 0.02655, -0.08408, -0.05613, -0.0082, 0.03953, -0.05363, -0.07051, -0.00899, -0.0761, -0.01576, -0.07643, 0.0564, 0.01042, -0.07025, 0.0237, -0.0058, 0.00599], [-0.01543, 0.08723, 0.00163, 0.04472, 0.01611, 0.04301, 0.09671, 0.10988, -0.02425, 0.0662, -0.07499, -0.03571, -0.02164, -0.10336, -0.12336, -0.05329, 0.03301, 0.07473, -0.01794, 0.07384, 0.04734, 0.03892, -0.06019, 0.02143, 0.07728, -0.00341, 0.0685, -0.08588, -0.02593, -0.10026, 0.07052, -0.06189, -0.00733, 0.02999, -0.06373, -0.04551, 0.07558, 0.08066, 0.0445, 0.06909], [-0.05296, 0.05167, 0.00813, -0.01434, -0.02857, -0.06743, -0.15314, -0.05571, -0.09238, -0.02268, -0.00544, 0.06758, 0.01071, -0.12058, 0.08068, 0.01953, -0.06009, -0.13334, 0.03467, -0.03558, -0.13876, -0.06458, -0.02816, 0.02557, 0.15318, -0.06693, 0.0032, 0.01781, 0.05754, 0.05152, 0.03255, 0.04271, -0.04055, 0.01927, -0.01452, 0.05155, -0.00255, 0.03517, 0.03272, -0.01139], [0.05578, -0.07367, -0.0809, -0.03526, 0.15963, -0.03551, -0.01597, -0.0085, -0.1249, 0.11789, -0.00723, 0.11302, -0.05734, -0.00263, 0.03488, 0.05449, -0.02879, 0.06535, -0.05487, -0.03847, -0.00999, -0.06638, 0.00416, 0.04983, 0.02313, 0.01289, 0.05983, 0.0201, -0.01984, -0.04228, -0.03733, -0.05193, -0.01984, 0.072, -0.01406, -0.00488, -0.03282, -0.0687, -0.04551, -0.09996], [0.01564, 0.00262, -0.02869, 0.06148, -0.04992, 0.0716, 0.04806, 0.08624, 0.12372, 0.14891, -0.05148, -0.05931, 0.1915, 0.0035, -0.01047, 0.04938, -0.09997, -0.0401, -0.07475, -0.09282, -0.03172, -0.09486, 0.13127, -0.04908, -0.0264, -0.08796, -0.17415, 0.03913, 0.04297, -0.09398, 0.01117, -0.04924, 0.03324, -0.1492, 0.03906, -0.08161, -0.1223, 0.06591, -0.04714, 0.10684], [-0.00083, -0.03351, 0.01106, 0.17877, -0.02602, -0.01834, 0.03179, 0.08966, 0.10806, 0.02515, -0.1356, -0.02938, -0.01799, 0.12191, -0.04274, -0.19943, -0.0309, -0.10389, -0.01965, -0.07077, -0.02763, -0.02566, -0.13203, -0.16233, -0.0858, -0.18005, 0.17091, -0.05235, -0.00147, 0.05743, 0.08103, -0.02247, 0.09564, 0.05028, -0.0788, -0.08218, 0.06875, 0.03651, -0.05568, 0.13259], [0.07766, 0.02516, -0.16962, -0.0275, -0.0563, -0.03388, 0.0144, 0.09585, 0.06618, 0.10803, 0.05914, -0.17014, -0.0546, -0.03678, -0.05312, -0.05093, 0.00023, -0.05636, -0.01073, 0.06355, 0.08792, -0.20322, -0.02066, 0.06267, -0.10392, -0.06119, -0.09777, -0.07051, 0.04871, 0.07137, 0.03513, -0.11533, -0.17607, -0.11083, -0.05067, -0.05145, 0.0294, 0.06375, 0.01524, -0.01139], [0.02917, -0.01866, -0.03749, 0.04563, -0.088, -0.12428, 0.02563, -0.03453, -0.08896, 0.08095, 0.02681, -0.09787, -0.09988, -0.09301, -0.04907, -0.05951, 0.17156, -0.01712, 0.02557, -0.07249, -0.02543, 0.13149, -0.07141, 0.09789, 0.02852, 0.08623, -0.18876, -0.05481, -0.12449, -0.11849, 0.07176, -0.03304, 0.07274, -0.02486, -0.07981, 0.1053, 0.04159, 0.02347, -0.13639, -0.05398], [0.05135, -0.06627, -0.10952, -0.02866, 0.08526, 0.03549, 0.11802, 0.09924, 0.06024, 0.02444, -0.00807, -0.15078, -0.06379, -0.12584, -0.10386, -0.05727, 0.06191, 0.06983, 0.03153, -0.04003, 0.12387, -0.05236, -0.01787, -0.17961, 0.0532, 0.03228, -0.15278, -0.07585, -0.00995, -0.03719, -0.05825, 0.05103, -0.18113, -0.00757, 0.01143, -0.03763, -0.00911, -0.01722, 0.02564, 0.0307], [0.07035, 0.03327, -0.03333, -0.07073, -0.14325, -0.00026, -0.00283, -0.04154, 0.00937, -0.09451, 0.03707, -0.20231, -0.13052, 0.01917, -0.07109, 0.05375, 0.05943, -0.09729, 0.04671, -0.04558, -0.0649, -0.01657, -0.00466, -0.08723, 0.07812, -0.07166, 0.00449, 0.04283, -0.15199, -0.0401, 0.01467, 0.10723, -0.05016, 0.03925, -0.11563, 0.11491, 0.03826, 0.14891, -0.00169, -0.06143], [0.13952, -0.00898, 0.01731, -0.03555, 0.05886, -0.01544, 0.12863, 0.07271, -0.06425, -0.03283, 0.13115, -0.00075, -0.03565, 0.11567, 0.05935, 0.20115, 0.12267, -0.13288, -0.06136, -0.10873, 0.02206, -0.16507, -0.06242, 0.07186, 0.05164, -0.07613, 0.00096, -0.01, 0.01657, 0.00465, -0.05693, 0.06155, -0.1226, -0.04326, -0.05298, 0.05619, -0.08593, 0.18599, 0.1777, -0.05102], [0.05302, 0.02552, 0.08468, -0.19322, -0.00231, -0.02478, 0.17066, 0.14293, -0.05693, -0.02664, 0.08403, 0.02387, -0.01587, -0.09858, -0.04061, 0.04771, -0.11539, 0.06061, 0.06624, 0.02586, -0.03708, 0.03932, 0.01953, -0.1536, -0.12157, 0.04653, -0.0398, 0.01663, -0.11389, -0.08619, -0.09222, 0.03164, 0.00812, 0.00021, -0.01346, 0.04733, -0.08614, -0.01431, -0.1114, -0.14861], [0.04069, 0.05646, 0.03445, -0.04689, -0.09213, 0.1296, 0.08186, -0.14582, 0.00334, 0.01511, 0.04573, 0.07875, 0.01162, -0.01136, 0.07455, 0.07652, -0.0448, -0.0152, 0.04305, 0.06297, -0.03366, -0.00777, -0.02608, -0.05247, -0.04197, 0.01947, 0.05348, 0.00231, 0.04953, 0.03891, -0.10261, 0.05053, -0.10366, 0.02962, -0.06469, 0.06254, 0.05343, 0.02069, -0.122, 0.07561], [-0.00757, -0.01409, 0.06033, 0.02489, 0.01531, -0.03966, 0.07912, 0.04702, -0.02042, -0.02887, 0.0165, -0.0075, -0.00091, 0.00527, -0.02865, -0.07767, -0.01805, 0.06978, -0.08338, 0.11517, 0.00479, 0.02293, -0.15423, 0.1574, 0.11127, 0.1074, 0.02941, 0.08322, 0.00768, 0.00903, 0.07806, -0.01018, 0.02356, 0.0384, 0.07359, 0.06099, 0.04584, -0.08235, -0.0008, 0.05915], [0.01949, 0.04482, -0.07202, 0.03554, 0.01773, 0.01438, 0.09708, -0.01428, 0.07814, 0.01931, -0.11711, 0.03067, 0.07919, 0.04525, 0.01274, 0.06431, 0.14996, -0.1508, 0.21145, -0.10402, 0.0486, -0.00204, 0.0026, -0.03016, 0.06295, 0.11302, -0.07044, 0.08739, -0.00787, 0.07328, -0.13387, 0.23252, -0.10451, 0.09904, -0.08031, -0.15434, 0.01638, 0.10062, -0.06207, -0.10868], [-0.02608, 0.05858, 0.02972, 0.12075, -0.12107, -0.02516, 0.07152, 0.00284, 0.03001, 0.12344, -0.05366, -0.16484, -0.0788, -0.0999, -0.00982, 0.01729, -0.03659, 0.05819, -0.13485, 0.03849, 0.01438, 0.02547, -0.05886, 0.02765, 0.07311, 0.00813, -0.07584, 0.15645, 0.11503, 0.02716, -0.0397, -0.01354, 0.05714, -0.03062, 0.02902, 0.00768, 0.00199, 0.09168, -0.09756, -0.05555], [0.11682, 0.01366, -0.15535, -0.04433, 0.02702, -0.04685, 0.16574, -0.00646, -0.06887, 0.01488, 0.04823, -0.09345, 0.03622, -0.12365, -0.04029, 0.07462, 0.00355, -0.10682, -0.07529, -0.05227, 0.03654, -0.05996, -0.0847, -0.05343, -0.01249, 0.05084, -0.01459, 0.06941, 0.06162, -0.01958, 0.08097, -0.07137, -0.10794, -0.06918, -0.02023, 0.01457, 0.07853, -0.03572, 0.10412, 0.11856], [-0.10607, -0.08345, -0.0304, -0.02772, 0.05418, 0.04004, -0.06595, 0.00067, 0.01942, 0.1671, -0.11893, -0.09706, -0.11762, -0.01418, -0.01622, -0.08397, -0.06586, -0.00342, -0.07326, -0.11201, 0.13627, 0.07471, 0.04906, -0.03081, -0.00541, 0.02441, 0.04595, -0.0796, -0.11645, -0.02506, -0.10668, 0.06395, -0.13767, -0.07131, 0.05304, 0.02164, 0.07599, 0.0508, -0.02061, -0.17348], [-0.09083, -0.02068, 0.01078, -0.02562, -0.12124, -0.1233, 0.11218, -0.07161, 0.03031, 0.05886, -0.02094, 0.00347, 0.01855, -0.06969, -0.04729, -0.01358, 0.00949, 0.00942, -0.20305, 0.04555, -0.14302, 0.09985, -0.00822, -0.06621, 0.0207, -0.09469, -0.04368, 0.06956, -0.07197, -0.12735, 0.02215, 0.07117, -0.12341, -0.08786, -0.00205, 0.0172, -0.10855, -0.04801, 0.03352, 0.01272], [0.11157, -0.02472, -0.04336, 0.05605, -0.03762, 0.03972, -0.11451, -0.07451, -0.21755, 0.02153, -0.13607, 0.05695, -0.04281, 0.00673, 0.10458, -0.07157, -0.08285, 0.16922, 0.11753, 0.17733, -0.00208, -0.11508, 0.02933, -0.0713, -0.03324, 0.01868, 0.04364, -0.11633, 0.07985, 0.06867, 0.07394, 0.02553, -0.0996, 0.03179, 0.0812, -0.04966, -0.06483, 0.09876, 0.00114, 0.05554], [-0.01837, 0.08495, -0.03945, -0.00528, 0.02377, -0.13876, 0.07525, -0.03706, -0.01791, -0.18131, -0.05369, 0.12474, 0.19983, -0.02831, 0.02927, 0.07535, 0.12216, -0.13018, -0.01586, -0.03576, -0.06106, -0.0445, 0.03059, -0.0224, 0.03348, -0.02833, -0.1261, -0.09715, -0.11699, 0.06374, -0.21274, -0.02826, 0.13489, 0.01277, 0.09148, 0.05256, 0.06618, 0.06521, -0.04655, 0.02664], [0.04762, -0.03922, 0.0325, 0.02771, -0.0141, 0.10999, 0.02152, -0.03667, 0.06548, -0.15193, 0.09107, -0.03766, -0.0025, 0.0062, -0.01504, 0.06838, 0.00626, 0.06532, 0.12199, 0.01443, 0.09932, -0.00455, -0.0701, 0.11599, 0.08561, 0.05041, -0.00467, 0.08223, -0.1455, 0.05813, -0.0953, -0.02937, -0.08896, 0.12442, 0.00866, -0.07222, -0.03631, -0.01746, 0.14854, 0.04592], [-0.0027, -0.13776, 0.03336, -0.06336, 0.04799, -0.01159, 0.00407, 0.06804, 0.12715, -0.07757, -0.01166, 0.09751, 0.08353, 0.11338, -0.05945, 0.12584, -0.03616, -0.02919, 0.00767, -0.03881, -0.14836, -0.04273, -0.08544, 0.05772, -0.04941, -0.04217, 0.06721, -0.06058, -0.02237, -0.05993, -0.07593, 0.07304, 0.05422, 0.15462, 0.02101, 0.00352, -0.01256, -0.03062, -0.05507, -0.08723], [0.0431, 0.10173, -0.09598, 0.05078, 0.07369, 0.20228, -0.03756, -0.02554, -0.08335, 0.15916, 0.02994, -0.04619, 0.12744, -0.08537, 0.08568, 0.1384, -0.02205, 0.01294, -0.03873, 0.03209, 0.09868, -0.01112, 0.00425, -0.11859, 9e-05, 0.02071, 0.0529, 0.03506, 0.06818, 0.10567, 0.02356, -0.04643, -0.08872, 0.01462, 0.06247, 0.18213, -0.13177, 0.03661, 0.03913, -0.0572], [0.10808, -0.1192, -0.02284, -0.0516, 0.04707, -0.03632, -0.01561, -0.0073, 0.09374, 0.05954, 0.01398, 0.02571, 0.15599, 0.05589, -0.08085, -0.06379, 0.00624, -0.05313, -0.16955, 0.1138, 0.00259, -0.0102, -0.00495, 0.00392, -0.04307, 0.02562, -0.095, 0.03537, 0.09294, 0.02035, -0.08384, 0.03652, 0.11479, -0.07452, -0.07892, 0.06288, -0.08952, 0.03499, -0.0787, 0.10185], [0.06137, -0.00487, -0.0145, -0.20558, -0.06536, 0.05459, 0.05217, 0.08111, -0.07069, 0.06162, -0.1317, -0.16064, 0.0628, 0.03379, 0.0193, -0.14538, -0.0559, -0.04172, -0.08588, -0.05791, 0.02848, -0.01299, -0.01961, -0.0266, 0.15219, -0.02045, -0.07626, -0.11928, -0.06317, 0.0454, -0.03414, 0.0794, -0.04811, -0.06585, 0.03691, -0.12595, 0.00572, -0.05462, 0.08052, -0.06202], [0.10786, 0.12903, 0.0002, 0.01319, 0.06624, -0.06328, -0.04083, 0.09429, -0.00016, -0.02319, -0.09512, 0.02781, -0.0227, 0.04823, 0.05828, -0.04602, -0.02882, 0.03365, -0.08133, 0.05536, -0.01434, 0.02924, -0.0033, -0.06741, -0.12025, 0.00716, 0.02706, 0.00028, 0.01748, -0.02695, 0.20592, -0.08599, -0.02197, -0.00098, 0.16767, 0.04141, 0.06669, 0.02935, -0.00663, -0.01635], [0.05551, 0.09682, -0.07271, -0.13105, 0.10632, -0.158, 0.03498, 0.06985, -0.13827, -0.03535, 0.18428, -0.08019, 0.04305, -0.07489, 0.16824, 0.0335, -0.01198, -0.01195, -0.10497, 0.02013, -0.05096, -0.09682, 0.03255, 0.06717, -0.08435, 0.0392, -0.07327, -0.13746, -0.06877, -0.02188, 0.04809, 0.01304, 0.05567, -0.04646, 0.07537, 0.04419, 0.04905, 0.07207, 0.03389, 0.13947], [-0.04022, -0.06959, 0.0622, -0.01436, -0.06534, -0.00058, -0.06123, 0.0589, 0.09111, 0.05239, -0.00211, -0.03073, -0.0904, -0.02291, -0.08162, -0.08582, 0.01567, -0.00104, -0.00633, 0.05297, -0.19434, -0.03212, -0.15565, 0.05382, -0.06271, 0.08483, -0.11781, 0.01693, 0.08878, -0.19593, -0.09122, 0.02874, -0.04171, 0.03129, 0.00656, 0.04031, 0.11088, -0.06361, 0.06668, -0.02073], [-0.08643, -0.04621, -0.03535, 0.0962, 0.08189, -0.08867, 0.03133, 0.0037, 0.10294, -0.08797, 0.07213, -0.0202, 0.10844, -0.16621, -0.00982, 0.03346, -0.00137, -0.13845, -0.01171, -0.01964, -0.05534, -0.09114, -0.0215, 0.01787, -0.02642, 0.01766, 0.08392, -0.03888, 0.03928, -0.00165, -0.06096, -0.08337, -0.01874, 0.04877, -0.01786, 0.05182, 0.01103, -0.0818, -0.16007, 0.02012], [0.03854, 0.00837, 0.02994, -0.09743, 0.01478, 0.05918, 0.10023, 0.00098, 0.04349, -0.11748, -0.09771, -0.02635, 0.11144, -0.03129, 0.01962, 0.03708, 0.01676, -0.01517, -0.02342, 0.03864, -0.08778, 0.00636, -0.03863, -0.01474, 0.01789, -0.01835, 0.14536, -0.17814, -0.03846, 0.01997, -0.04645, 0.08128, 0.03142, -0.08217, 0.16391, -0.06936, -0.01537, -0.06869, -0.01603, -0.12171], [-0.07067, -0.00481, -0.02237, 0.04148, -0.02547, 0.00298, 0.14043, 0.01795, 0.16896, -0.03671, 0.07004, 0.02871, 0.03526, -0.00332, 0.01241, 0.07138, -0.07053, 0.14827, -0.02796, 0.11237, 0.15781, -0.03007, 0.04095, 0.20657, 0.01093, 0.0624, 0.00722, 0.00802, -0.01662, 0.02967, -0.02122, 0.00687, -0.04564, 0.01161, -0.13565, -0.14393, 0.01508, 0.01988, -0.03152, 0.07167], [-0.03336, -0.00815, 0.09128, -0.08786, -0.00018, 0.15946, 0.14617, -0.08202, -0.00359, -0.04402, -0.12256, -0.03481, -0.03298, -0.03278, 0.09469, -0.1101, 0.0044, 0.03478, -0.01197, 0.11029, 0.03411, -0.03684, -0.05364, 0.06835, 0.07798, -0.06989, 0.10457, 0.06352, 0.13646, -0.02093, -0.00931, 0.03936, -0.0188, 0.03836, 0.00923, 0.05794, 0.02217, -0.01771, 0.01423, -0.00125], [0.08589, 0.02224, -0.00911, 0.00505, -0.00381, -0.09917, -0.07799, 0.02373, 0.04747, 0.04536, 0.03079, -0.01952, 0.0115, 0.00401, 0.00322, -0.08388, -0.08933, -0.09361, 0.02758, -0.00978, -0.05798, 0.04946, 0.03895, 0.06318, 0.05584, -0.07808, -0.03838, 0.0199, 0.13451, -0.13591, -0.01834, 0.02696, -0.08628, 0.0103, 0.03727, -0.04445, 0.0503, -0.00134, -0.04973, -0.08338], [-0.07986, 0.05291, 0.07904, 0.03758, 0.02766, -0.10142, 0.06966, -0.05363, 0.03066, -0.07211, -0.04287, -0.11405, 0.01703, -0.29347, 0.06577, -0.01708, 0.09058, -0.13335, 0.03005, 0.06437, 0.24851, -0.05055, -0.05782, -0.05925, 0.01587, 0.05372, -0.07641, 0.10213, 0.08528, -0.02144, -0.00369, 0.15992, 0.06836, 0.06055, 0.08672, -0.00591, 0.06987, 0.01357, -0.0003, 0.07313], [-0.01746, 0.01368, 0.00924, 0.06434, -0.06468, 0.0431, 0.04662, 0.08867, 0.06923, 0.00392, 0.00723, -0.0329, -0.00813, -0.02003, 0.04914, 0.0906, 0.23551, 0.03721, 0.02554, 0.00535, -0.02556, 0.05437, -0.16869, 0.18705, 0.22767, -0.03407, 0.09724, 0.02488, -0.12702, 0.03873, -0.06431, 0.12352, 0.04205, 0.05338, -0.05521, 0.21998, -0.01026, 0.04177, 0.16766, 0.03347], [-0.02253, -0.00508, 0.13022, 0.02514, 0.12046, -0.10046, 0.12445, 0.00371, -0.09075, 0.02771, -0.06253, -0.03064, 0.05172, 0.04356, -0.15069, 0.05459, 0.05082, 0.05742, -0.07809, 0.09704, 0.02181, 0.00295, 0.01009, -0.1022, -0.01964, 0.02793, -0.00751, -0.13344, 0.118, 0.14223, 0.02174, -0.0538, -0.01071, 0.01925, 0.06542, 0.13987, 0.01848, 0.01116, -0.19986, -0.05324], [0.08667, -0.08958, -0.00117, 0.02182, 0.02293, -0.15003, 0.11564, -0.02763, 0.0271, -0.00279, -0.07299, 0.07636, -0.03544, -0.00547, -0.17848, -0.03078, -0.03839, 0.06928, 0.02204, -0.04627, 0.00805, 0.03446, 0.00637, 0.02366, 0.04653, -0.1097, -0.01236, -0.06161, -0.08512, -0.08977, -0.06385, 0.04095, -0.08041, 0.00794, 0.01347, 0.05904, -0.08043, 0.03477, -0.00354, 0.02683], [0.11862, -0.10821, -0.08996, -0.08677, 0.05132, 0.06121, -0.06831, 0.16713, 0.02646, 0.01532, -0.02384, 0.09855, 0.13299, 0.01757, 0.12612, -0.00515, -0.01097, 0.16253, 0.10758, 0.10549, -0.01685, 0.02897, -0.04386, 0.03405, 0.10636, -0.07795, -0.05473, -0.16566, 0.01735, 0.04541, 0.13488, -0.05457, -0.02009, 0.0149, 0.02628, 0.02143, -0.17052, 0.05741, -0.02356, 0.09646], [0.05274, 0.13324, -0.02676, 0.05202, 0.08358, -0.01417, 0.09198, -0.05041, 0.02487, -0.03602, 0.01928, -0.03716, 0.1625, 0.1253, 0.02899, -0.00112, 0.06846, 0.03809, -0.09889, 0.03163, 0.14889, -0.12721, 0.02225, 0.08985, -0.02779, -0.02896, 0.01499, -0.10902, 0.06535, 0.05519, -0.00454, 0.0076, -0.07169, 0.06054, 0.0217, -0.12244, 0.00626, -0.05563, -0.13222, -0.06698], [0.06647, -0.07906, 0.10395, 0.09325, 0.03846, -0.05542, -0.12284, -0.12994, 0.09398, -0.09312, 0.03082, -0.13355, 0.01163, -0.14351, -0.0127, -0.04592, -0.17661, -0.17135, -0.07017, -0.01285, 0.04443, -0.19591, -0.06412, -0.04007, -0.00721, -0.12698, 0.03591, -0.0544, 0.09719, 0.01471, 0.01489, -0.0126, -0.12423, 0.0409, 0.00172, 0.09339, -0.04801, 0.03365, -0.08623, -0.0507], [0.01635, 0.04034, -0.02416, 0.04043, 0.06331, -0.04057, 0.06001, -0.10107, -0.02964, -0.07299, -0.10604, 0.05487, -0.06455, -0.09596, -0.04306, 0.13834, -0.01824, -0.0973, 0.01428, 0.01872, 0.02134, -0.00396, -0.02604, 0.06961, -0.03586, 0.00781, -0.09992, -0.00876, 0.00657, -0.04167, -0.03745, 0.01754, -0.17238, -0.01004, 0.04735, -0.0511, 0.00564, 0.12117, -0.05633, 0.13722], [-0.135, -0.03833, 0.02302, 0.02084, 0.00011, -0.25537, 0.01161, -0.03454, -0.02001, 0.03908, 0.14165, 0.02238, -0.00892, -0.09452, 0.00032, -0.05097, 0.00868, 0.00897, -0.02882, -0.0507, -0.03867, -0.02036, 0.03441, 0.12642, 0.05872, 0.00772, -0.18417, 0.06693, 0.03031, -0.05066, 0.06941, 0.07833, 0.02581, 0.12466, -0.01033, -0.01757, -0.00106, 0.03554, -0.02441, 0.1233], [0.01261, 0.09772, 0.19903, 0.06719, -0.10819, -0.0414, -0.09193, 0.05627, 0.05885, -0.08663, 0.04465, -0.03808, 0.00501, 0.11359, 0.03826, -0.01755, -0.02064, -0.0475, 0.07914, -0.03388, -0.01339, 0.02032, 0.02675, -0.00681, 0.021, -0.03462, 0.08772, -0.14617, 0.05167, -0.06469, -0.16086, -0.0652, 0.171, 0.01401, -0.01793, -0.13375, -0.03315, -0.06312, -0.01194, 0.04519], [0.06093, -0.07839, 0.02995, -0.02716, -0.09073, 0.184, 0.07232, 0.01824, -0.00624, 0.08587, 0.01707, -0.12614, 0.03444, -0.08997, 0.01472, -0.06586, 0.08922, -0.05959, -0.04249, 0.05272, -0.04042, -0.10991, -0.01097, 0.11144, -0.031, -0.03387, -0.02093, 0.07484, -0.03023, 0.08008, 0.00775, 0.00477, 0.04927, 0.0447, 0.11586, -0.13494, -0.06171, -0.00908, -0.13539, 0.09794], [-0.0004, -0.01521, 0.02591, -0.23722, 0.10903, 0.02417, 0.02746, -0.0315, 0.01447, 0.08454, 0.07815, 0.04719, 0.03203, 0.07069, -0.01089, 0.06278, -0.09117, -0.10978, 0.11053, -0.00549, -0.02922, -0.01102, 0.09942, 0.01791, 0.03162, -0.03239, -0.0037, 0.08172, -0.07444, -0.04273, -0.04297, -0.03848, 0.0398, -0.03674, 0.03984, -0.05143, -0.00475, -0.05784, 0.00803, -0.04899], [0.06564, -0.02594, -0.0368, 0.01499, 0.05305, 0.04424, 0.06288, -0.02463, 0.1432, 0.0455, -0.07875, 0.04717, -0.07116, -0.05788, 0.06162, 0.11401, -0.01569, -0.0867, 0.08142, -0.03989, -0.2005, -0.07412, 0.03211, 0.05461, -0.05481, -0.06583, -0.02371, -0.10137, 0.05661, 0.09538, 0.09268, -0.00523, -0.01006, -0.01545, 0.0296, 0.04792, -0.14928, 0.19012, -0.11492, -0.14487], [0.03867, -0.06846, 0.04861, 0.00322, 0.15836, 0.03016, 0.1095, -0.00141, -0.0353, 0.01237, -0.07523, 0.00218, 0.01355, 0.0643, -0.04251, -0.01563, 0.03697, -0.03871, -0.03949, -0.04459, -0.07438, -0.00228, -0.08877, 0.08807, -0.0587, -0.06939, -0.03265, -0.00793, -0.07633, -0.11888, 0.16587, 0.01831, -0.04575, 0.02962, -0.12442, 0.12956, 0.0367, -0.05235, 0.03066, -0.01776], [0.01768, 0.02255, 0.11368, -0.13134, 0.04435, -0.11017, 0.1978, 0.02011, -0.04125, 0.03202, 0.04343, -0.06472, -0.12686, 0.02947, -0.11211, 0.05968, 0.03972, 0.09789, 0.06678, 0.08445, 0.05478, -0.10381, 0.02689, -0.10557, -0.09463, -0.09034, 0.09803, -0.00342, 0.0085, -0.09144, -0.09928, -0.05098, 0.19486, -0.17887, 0.05354, -0.04361, -0.13425, 0.12863, -0.10716, -0.02287], [0.13165, 0.01959, -0.0476, -0.15108, 0.1436, 0.08219, -0.0819, 0.18045, 0.03106, 0.07179, -0.01786, 0.13356, 0.13898, -0.0217, -0.1256, 0.04416, -0.11193, -0.04321, 0.05485, -0.05522, -0.00169, -0.21559, -0.08118, -0.00089, 0.09623, 0.0945, -0.01247, 0.12813, -0.01323, -0.01813, -0.03869, -0.0469, 0.01344, 0.04133, -0.08448, -0.13441, 0.13815, -0.06931, -0.029, -0.15849], [0.07431, 0.05676, 0.04363, 0.0008, 0.0563, -0.11671, 0.09761, 0.00401, 0.11738, 0.01862, -0.13161, -0.08762, -0.02043, 0.16633, 0.07687, -0.03003, -0.0127, 0.00474, -0.07698, 0.12601, 0.07272, -0.03335, 0.03481, 0.02252, -0.09483, 0.0429, 0.09926, -0.01727, -0.02465, -0.05919, 0.09539, 0.16099, 0.0957, 0.0576, 0.10732, 0.06841, 0.04211, 0.00169, 0.14986, 0.07898], [0.00426, -0.04771, -0.02509, -0.09181, 0.0149, 0.0646, 0.08368, 0.23223, -0.05436, -0.04552, 0.03299, -0.00158, -0.0181, 0.03825, -0.03776, -0.02343, -0.06616, 0.10786, 0.01395, -0.06962, 0.19563, -0.00634, -0.04972, 0.03553, -0.15917, -0.08443, 0.01277, 0.07695, 0.08598, 0.0849, -0.01178, 0.05073, 0.06037, -0.06554, 0.00263, -0.07858, -0.00821, 0.05381, 0.12453, -0.06242], [0.11731, -0.07624, 0.08669, 0.06489, -0.06008, -0.03015, 0.09907, -0.04465, -0.02504, 0.01475, -0.06594, -0.05968, -0.04134, -0.14931, -0.05942, -0.02264, -0.09626, -0.02732, 0.19015, -0.01542, -0.01772, -0.03337, 0.15763, -0.05294, -0.07677, 0.12203, 0.09499, 0.08638, -0.04215, -0.07934, 0.07071, 0.03133, 0.09747, 0.03818, 0.05133, 0.02524, 0.02388, -0.04517, 0.05983, 0.10654], [0.04755, 0.05543, -0.10944, -0.01912, -0.04912, 0.01637, 0.104, 0.06103, 0.03704, 0.05049, -0.14531, -0.10042, 0.06394, -0.00812, 0.04058, -0.07597, -0.09935, -0.0041, 0.02584, 0.08546, -0.01631, -0.08496, 0.15409, 0.04119, -0.00323, -0.01258, 0.1022, 0.05961, 0.03879, 0.00344, 0.00202, -0.02432, 0.03307, 0.01549, 0.09475, -0.00529, -0.05093, -0.01338, -0.00088, 0.10766], [-0.01274, 0.06736, 0.07208, -0.08762, 0.09015, -0.0272, 0.0112, -0.0255, -0.01404, -0.06764, -0.04713, -0.05946, -0.05009, -0.0404, -0.20107, 0.09737, 0.01944, 0.04365, -0.15903, 0.05986, 0.00755, 0.04589, 0.12424, 0.08546, 0.15672, 0.152, 0.13052, -0.1317, 0.02668, -0.18859, 0.06407, 0.0212, -0.05639, -0.00346, -0.08875, -0.03975, 0.03107, -0.06763, 0.10979, 0.07955], [0.04629, -0.10879, 0.03834, 0.03809, 0.05342, -0.02508, 0.05095, -0.02348, 0.16137, 0.06653, 0.02571, 0.00888, -0.03453, -0.04558, -0.00698, -0.03972, 0.01285, 0.01058, 0.09967, -0.0419, -0.00367, -0.11501, 0.15921, 0.03398, -0.0301, 0.0606, -0.03422, 0.09157, 0.00111, 0.05324, 0.10015, 0.06115, 0.15249, -0.03833, 0.03599, 0.00116, 0.05057, -0.1218, -0.03483, -0.08704], [-0.08003, 0.0695, -0.14142, -0.21899, -0.03231, 0.16252, 0.05433, -0.0353, 0.04509, -0.01894, -0.00723, 0.03955, 0.00852, -0.08452, 0.19582, 0.04229, 0.0078, 0.00021, -0.02992, -0.15542, -0.22558, 0.01756, 0.00739, -0.15351, -0.03469, -0.12859, 0.11787, 0.02018, -0.07405, 0.00966, -0.04825, 0.00248, -0.08409, 0.08137, 0.02101, 0.12229, -0.03018, 0.07176, 0.08807, 0.11124], [-0.0261, 0.03723, -0.12929, -0.01738, 0.08024, -0.02096, -0.08533, -0.13445, 0.03651, -0.04564, -0.01764, 0.08586, 0.03073, -0.11742, -0.13116, 0.00285, -0.07523, -0.09192, 0.01338, -0.07103, -0.0214, -0.06851, 0.03041, 0.00684, -0.00106, 0.06766, -0.07464, 0.09371, -0.04737, 0.0502, 0.08478, 0.08998, 0.11748, 0.00821, -0.01371, 0.06083, -0.01134, -0.02171, 0.03074, -0.08568], [-0.02511, 0.08068, -0.10304, 0.08122, -0.04438, -0.05396, 0.01692, 0.11555, -0.10823, 0.07115, 0.0075, 0.04473, -0.00032, -0.08828, -0.08479, -0.09795, 0.08841, 0.03069, 0.16151, 0.0091, 0.02536, 0.00025, -0.1159, -0.00747, 0.0269, 0.09419, 0.04893, -0.06483, -0.13539, -0.06029, -0.09865, 0.08054, -0.04732, 0.05646, 0.07563, 0.02781, -0.05235, -0.17392, -0.00888, -0.02001], [0.00408, 0.0152, 0.04911, -0.05523, -0.05402, -0.01997, -0.03058, -0.05005, 0.06857, 0.01143, 0.00181, 0.03584, 0.04351, -0.04655, -0.07619, 0.00436, 0.18956, 0.01886, -0.04003, 0.13401, -0.02206, 0.02762, -0.15052, -0.13927, 0.07905, -0.08941, 0.09762, 0.00711, 0.10365, 0.09501, 0.00688, -0.02737, -0.06089, 0.00443, -0.08579, 0.08151, -0.08719, -0.0073, -0.12686, -0.09421], [0.13495, 0.0538, -0.07857, 0.08582, -0.0932, -0.00663, -0.03971, -0.09063, -0.11219, -0.0764, -0.09598, 0.06759, 0.0412, -0.24264, 0.1737, 0.03829, -0.11375, 0.0343, -0.08957, 0.16711, -0.08498, 0.0383, -0.00813, -0.07124, 0.03011, -0.0819, -0.13071, 0.03399, -0.06544, 0.0089, 0.00756, 0.10158, -0.05974, -0.07448, -0.13195, -0.0046, -0.03071, -0.10635, -0.03572, -0.11273], [0.1052, -0.05484, -0.02134, -0.06974, 0.09883, -0.1581, 0.0502, 0.03742, 0.0836, -0.11848, 0.10551, 0.08903, 0.04631, -0.09409, -0.07373, -0.02057, -0.06973, 0.05516, 0.07132, 0.12603, -0.09675, -0.07497, -0.06144, 0.05692, 0.0514, -0.02267, -0.14242, 0.06442, -0.12237, -0.00897, -0.01674, -0.12038, -0.01258, 0.08148, -0.08839, -0.00518, 0.03413, 0.0337, -0.02752, 0.06879], [-0.04667, 0.0804, 0.00067, -0.04206, -0.03874, -0.00311, -0.0569, -0.02475, -0.03029, 0.20324, -0.00819, 0.07865, -0.00392, -0.02514, -0.04834, 0.07148, 0.0631, 0.02264, -0.01769, 0.06768, -0.13469, -0.09889, -0.13743, -0.05324, -0.00979, -0.04271, 0.07836, 0.10087, 0.18304, 0.00514, 0.08079, -0.0102, -0.05825, 0.06993, -0.05338, 0.03488, 0.09202, -0.03436, -0.01125, 0.06783], [0.00537, -0.01004, -0.1145, 0.04826, 0.01053, -0.15352, 0.00807, 0.02807, 0.01294, -0.0518, 0.16509, -0.04494, -0.17687, -0.03081, 0.03663, -0.05623, 0.02926, -0.00789, 0.08186, 0.00672, -0.10097, 0.01831, 0.00617, -0.03101, -0.06758, 0.11735, -0.09217, 0.14227, 0.13339, -0.06975, 0.08997, -0.0649, 0.04421, 0.16821, -0.02987, 0.10813, -0.159, 0.07046, -0.02413, -0.00283], [0.23473, -0.03883, 0.05182, -0.03274, 0.14347, 0.09637, 0.12375, 0.00378, -0.06151, 0.13522, -0.01811, 0.02321, 0.05627, 0.11127, -0.00073, -0.03305, -0.1418, -0.00217, 0.07715, -0.12358, 0.10159, 0.0769, -0.01229, 0.10578, 0.00832, 0.07603, 0.04441, -0.06451, 0.08641, -0.06648, 0.09859, 0.01885, 0.04297, 0.00708, 0.0712, -0.09634, -0.0379, -0.03043, -0.06426, -0.06139], [0.05699, 0.05014, 0.01428, 0.12045, 0.03747, -0.02472, -0.04015, -0.07896, 0.04529, 0.04779, -0.06077, -0.00194, -0.02879, -0.11511, -0.04801, 0.0296, -0.06597, 0.07171, -0.08322, 0.08653, 0.0411, -0.01664, -0.06084, -0.07478, 0.11466, 0.02851, -0.05181, -0.01395, -0.04796, -0.14423, 0.08665, 0.07324, 0.01819, -0.08702, 0.16425, 0.00337, 0.04122, -0.07336, -0.02717, -0.05445], [-0.00835, 0.00558, -0.02466, -0.00829, -0.02705, -0.0009, 0.04388, -0.01634, 0.03274, 0.11622, -0.04509, 0.02732, -0.0927, -0.04618, -0.09002, 0.0856, -0.02911, -0.03498, -0.07658, 0.03277, 0.0452, -0.02147, -0.00992, -0.01101, 0.08419, -0.02587, 0.09469, 0.00823, -0.01521, -0.03835, -0.06594, -0.0657, 0.03394, 0.03011, -0.05482, -0.0101, 0.06419, -0.03741, 0.11541, 0.01586], [-0.10974, -0.06817, 0.01164, 0.0683, -0.01567, -0.01747, 0.04116, 0.00989, 0.02344, 0.09977, 0.05758, 0.07358, -0.10261, -0.02354, -0.07104, -0.02397, 0.1237, 0.19506, 0.08826, 0.0987, 0.06222, -0.15294, -0.13806, -0.03627, -0.06553, 0.11003, -0.0802, -0.08611, -0.03958, 0.19471, -0.07204, -0.06109, 0.10197, -0.05704, 0.0559, 0.17736, -0.15365, 0.1187, 0.0598, 0.02893], [-0.05352, 0.00643, 0.02469, -0.02036, -0.11278, -0.00408, 0.09701, 0.06989, -0.01337, 0.04082, 0.08049, -0.08898, 0.09783, 0.04741, -0.00843, 0.09978, -0.02877, -0.16947, 0.09135, 0.0085, -0.00903, 0.03234, -0.05935, -0.04861, 0.12839, 0.08315, -0.03668, -0.09993, -0.12446, 0.03924, 0.06719, 0.16171, -0.01951, -0.05741, -0.09466, 0.07024, -0.12035, 0.02118, 0.19248, -0.06789], [-0.03021, -0.09792, 0.07136, 0.00657, -0.06642, -0.10845, 0.05264, 0.24339, -0.07524, -0.01787, 0.04349, 0.02244, -0.10042, -0.18125, -0.07709, 0.04046, 0.10485, 0.00692, -0.11773, 0.01119, -0.04376, -0.02087, -0.07053, -0.01675, 0.05396, -0.07316, -0.05632, 0.03976, -0.08974, 0.04454, 0.01468, 0.05874, 0.13486, -0.0535, -0.15623, 0.16104, -0.00328, 0.12453, 0.08683, -0.07878], [0.16339, 0.00728, 0.01756, -0.1388, -0.01818, -0.05136, 0.03062, -0.01637, -0.04554, -0.08905, 0.00444, -0.00125, -0.00556, -0.0574, -0.1379, 0.06903, -0.04387, -0.06363, -0.15538, 0.17577, -0.01335, 0.04665, -0.01703, -0.00617, -0.0189, 0.04029, 0.11016, -0.06071, -0.01551, 0.05538, -0.05802, -0.12801, 0.09604, -0.09286, -0.02857, 0.06735, 0.04834, 0.01862, 0.01223, -0.02881], [0.02037, 0.00521, -0.11703, -0.14347, -0.01962, -0.00031, -0.00018, 0.13925, 0.07032, 0.11862, 0.07195, -0.07906, -0.00402, 0.0087, 0.10806, -0.04039, -0.04775, -0.02911, 0.01227, -0.02162, -0.07841, 0.1786, -0.10798, 0.02904, -0.01115, 0.1115, -0.05593, -0.00258, -0.12685, 0.00647, -0.09044, -0.06219, -0.17691, 0.10452, -0.0862, -0.01835, -0.07086, 0.02701, 0.19679, 0.00696], [-0.04849, -0.01801, -0.03039, -0.10268, 0.07586, -0.01134, -0.13654, -0.00205, -0.04703, 0.02241, -0.04422, -0.04869, 0.12672, -0.22293, 0.02527, -0.0037, -0.00532, 0.11843, -0.08899, 0.12972, 0.01233, 0.10354, 0.00582, 0.07379, -0.0435, 0.02798, 0.04129, -0.09147, 0.00624, -0.04589, 0.05445, -0.01805, -0.04768, 0.01145, 0.07445, 0.04257, -0.01014, 0.03776, 0.03955, -0.02737], [0.13791, 0.11531, -0.10573, 0.03164, -0.02461, -0.02553, -0.02218, -0.0681, -0.04393, -0.01886, -0.03146, 0.1037, 0.03447, -0.14864, -0.0683, 0.06652, 0.05695, 0.10436, 0.11075, 0.13478, 0.07821, -0.07701, -0.01091, 0.07629, 0.1536, 0.02385, -0.05033, -0.14397, -0.00689, -0.02393, 0.10771, -0.07561, -0.04899, -0.13968, -0.0079, 0.06666, -0.09578, 0.061, -0.05895, -0.12653], [-0.09177, -0.01009, 0.1214, -0.13227, 0.01712, -0.00449, 0.18371, -0.04567, 0.04751, -0.04383, -0.16769, -0.01794, 0.06123, -0.00425, -0.00248, 0.04776, -0.03524, 0.0124, 0.09281, -0.08082, -0.05343, -0.12022, -0.06214, 0.01711, 0.09913, 0.14843, -0.02162, -0.03144, -0.08839, 0.0715, 0.0346, -0.09969, -0.20796, -0.05108, 0.07216, 0.10686, -0.0317, 0.03994, 0.04501, -0.07585], [-0.02345, -0.02597, 0.01232, -0.03289, -0.01439, -0.04627, -0.02076, -0.08889, -0.01628, -0.0755, 0.07862, 0.06352, 0.05501, 0.00357, 0.0561, -0.10313, -0.02117, 0.15245, 0.10796, -0.09354, -0.03902, -0.02006, -0.0179, 0.05979, -0.01591, -0.08943, -0.01167, 0.05739, 0.05374, -0.16704, -0.02566, -0.07997, -0.04345, -0.05979, 0.07333, 0.1014, 0.053, 0.05458, 0.01418, 0.04266], [0.17806, -0.01946, -0.10023, 0.03393, -0.00899, -0.05835, -0.04696, -0.02433, 0.02352, -0.0741, 0.0177, -0.04921, 0.10311, -0.00178, -0.01038, -0.08333, 0.02438, 0.02965, -0.08185, -0.12926, 0.11781, -0.10557, -0.00112, -0.08776, 0.01707, 0.06577, 0.02579, 0.05094, 0.11194, 0.13409, 0.0279, 0.01583, 0.03405, -0.07337, -0.00935, 0.05802, -0.04009, 0.0555, 0.14357, -0.07415], [-0.0403, 0.01038, -0.04213, -0.06013, 0.07235, -0.0117, 0.02067, 0.07391, 0.0763, -0.04537, 0.03389, 0.12688, 0.09834, -0.09712, 0.01774, -0.02856, 0.05675, -0.04758, 0.01747, 0.03861, -0.12198, -0.1929, -0.09144, 0.03459, 0.03114, -0.00581, 0.00691, -0.00759, -0.01225, -0.10845, 0.00024, 0.00735, -0.09024, 0.1043, 0.05557, -0.0498, -0.00423, 0.01077, 0.15704, -0.08369], [-0.0498, 0.01047, 0.05226, 0.12898, -0.06725, 0.09119, 0.01065, 0.05346, 0.03809, 0.16118, -0.09194, -0.14297, 0.04391, 0.01609, -0.15148, 0.02191, 0.11456, -0.21773, -0.01326, 0.01585, -0.09453, -0.04876, 0.01561, -0.09214, 0.02426, 0.0208, 0.00365, -0.04901, 0.03353, -0.12152, 0.00701, 0.12931, -0.04151, 0.04551, -0.05491, -0.07659, -0.00712, 0.01618, -0.12745, -0.04372], [-0.06911, 0.01911, 0.16516, 0.01015, -0.03223, 0.08247, -0.05704, -0.03766, 0.10408, 0.0449, -0.09758, -0.16111, 0.02466, -0.01515, -0.01492, 0.01048, 0.08513, -0.00344, -0.13164, -0.06438, -0.09545, -0.0554, -0.01532, 0.00385, 0.0292, 0.078, 0.08273, -0.06328, 0.01204, -0.03949, -0.05373, -0.06785, 0.1608, -0.01579, 0.01291, -0.03504, 0.1214, 0.06858, -0.01154, -0.0458], [0.08106, -0.17224, 0.0181, -0.04482, 0.07283, 0.00165, -0.06381, -0.08258, -0.00983, -0.01443, 0.15591, -0.00512, 0.06095, 0.12825, -0.08926, -0.08491, -0.05005, 0.02506, -0.03576, 0.02429, -0.11071, 0.03313, -0.03007, 0.09558, 0.03491, 0.06892, -0.03553, -0.03174, 0.04527, -0.07029, -0.01823, -0.00605, -0.05571, -0.05846, -0.11279, -0.05893, 0.02359, -0.06376, -0.06915, 0.02072], [-0.11762, 0.02774, -0.04858, -0.11325, 0.01134, 0.00901, 0.04828, 0.0064, -0.05715, 0.04074, -0.05826, -0.04564, -0.00448, 0.00189, 0.08483, 0.15903, -0.12839, 0.02471, -0.04808, 0.03248, -0.0684, 0.05441, -0.03131, -0.01369, -0.00709, -0.10093, 0.15403, 0.01529, 0.03808, -0.11874, -0.01073, 0.13019, -0.08971, 0.07002, -0.03192, -0.08739, 0.01029, -0.05849, -0.03098, -0.07562], [-0.04885, 0.10792, -0.06231, 0.12999, 0.0593, -0.05102, -0.03664, 0.06102, 0.22798, -0.00898, -0.01041, -0.02515, 0.03244, 0.00574, 0.12288, -0.01086, -0.12344, -0.0102, 0.06727, 0.12265, -0.1445, 0.01747, 0.08111, 0.00152, 0.09145, -0.00523, -0.0186, -0.08951, 0.00389, -0.13132, -0.08317, -0.03728, 0.11853, -0.04718, 0.02252, 0.00802, -0.00799, 0.08222, -0.06495, -0.05056], [-0.03683, -0.04942, -0.07598, 0.0826, -0.0336, -0.00863, -0.28409, -0.05902, 0.05472, 0.16545, 0.01484, 0.18569, -0.14425, -0.04375, 0.23602, -0.12873, 0.10537, -0.05964, 0.0713, 0.00847, 0.07225, 0.00062, 0.0082, -0.0099, 0.07337, 0.09446, -0.03683, -0.05805, 0.09327, 0.02135, 0.13428, -0.03609, -0.13851, 0.02829, 0.10002, 0.01039, -0.08584, -0.02341, -0.04958, -0.01676], [0.10553, -0.02951, 0.09009, -0.10139, -0.0324, -0.00893, 0.02911, -0.09248, -0.14709, 0.09122, -0.00531, 0.13724, 0.0774, -0.03382, 0.20794, -0.00454, -0.0504, -0.19502, -0.00691, 0.0962, 0.13538, -0.09321, 0.0409, 0.07821, 0.0124, 0.02717, -0.01646, -0.0488, -0.01845, -0.01904, 0.04042, -0.10803, 0.04687, 0.06568, 0.06498, 0.01955, 0.017, -0.10445, 0.11431, -0.01379], [-0.04968, -0.1239, 0.0368, -0.06313, -0.03184, 0.03963, 0.01533, 0.00293, -0.05817, -0.03344, 0.03129, 0.00081, -0.14533, -0.03771, 0.05351, -0.05661, 0.03548, 0.02556, -0.16509, -0.07279, 0.02828, -0.02693, -0.06701, -0.07026, 0.09582, 0.05888, 0.18214, 0.01884, -0.04337, 0.01843, -0.0952, -0.00796, -0.05285, -0.06035, -0.03375, -0.00722, 0.02725, -0.01691, 0.11002, -0.05931], [-0.16598, -0.047, -0.01343, -0.00252, -0.00954, -0.26271, -0.01267, -0.01265, 0.01292, 0.01266, -0.18468, 0.02371, -0.07763, 0.11811, 0.08051, -0.05791, 0.01537, -0.06768, -0.0701, 0.05957, -0.08584, -0.15825, 0.053, -0.03168, 0.08651, -0.1201, -0.0571, 0.00519, -0.02655, -0.04292, 0.01036, -0.03935, -0.07179, -0.01206, 0.07464, -0.06154, -0.04513, 0.05279, 0.03806, 0.01205], [0.01958, -0.08827, -0.04317, -0.07376, 0.12339, -0.03743, -0.00126, 0.02517, -0.11875, -0.01562, 0.04269, -0.07729, 0.04817, 0.03521, 0.06033, 0.12543, -0.10838, 0.03549, 0.05068, -0.04069, -0.00498, -0.09595, -0.09343, -0.03248, -0.11, 0.14849, 0.15743, 0.03539, 0.03729, -0.18106, -0.05915, 0.12571, 0.09361, 0.01936, 0.04185, -0.02118, -0.03772, 0.07586, -0.1382, -0.05415], [0.06237, -0.11445, -0.0419, -0.04112, -0.01124, -0.05024, 0.10136, 0.17052, -0.13128, 0.07004, -0.05567, 0.05746, -0.03776, -0.11932, 0.00951, -0.00721, -0.02041, 0.07663, -0.09329, -0.03947, -0.14194, -0.0834, 0.14712, -0.00229, 0.0183, 0.13994, -0.09616, -0.11754, 0.08192, -0.05448, -0.03665, -0.02377, -0.00027, 0.05585, -0.10608, 0.07796, -0.01275, 0.00295, 0.00761, -0.02783], [0.06259, 0.05298, 0.00413, -0.06544, -0.09146, -0.10524, 0.03126, 0.07181, 0.05668, 0.09042, -0.16666, 0.03862, 0.04317, -0.14073, -0.00933, 0.02298, 0.0209, -0.16747, 0.00215, 0.05232, 0.04401, -0.01701, -0.09618, -0.12544, -0.01754, -0.07599, -0.03287, 0.01929, -0.01778, 0.04453, -0.01001, 0.00576, -0.02385, 0.16852, 0.06121, 0.04682, -0.09903, 0.0099, -0.06725, -0.0454], [-0.06287, -6e-05, 0.04989, 0.01225, -0.10065, -0.00983, 0.0136, -0.00502, 0.09714, 0.00187, -0.05166, 0.05895, -0.02648, -0.09531, -0.08687, -0.11475, -0.00719, 0.01308, 0.15595, 0.00819, -0.00501, 0.00264, -0.11144, 0.02842, -0.04059, 0.10086, 0.04451, -0.02863, 0.10511, 0.01626, 0.01714, 0.06807, -0.06384, 0.04598, -0.16477, -0.14609, -0.08533, -0.09243, -0.10095, 0.00329], [0.05375, 0.02718, 0.18704, 0.03398, 0.07673, -0.06418, -0.05878, -0.0347, 0.02944, -0.1317, 0.06245, 0.02843, -0.09554, 0.15083, -0.13094, -0.08659, 0.04803, 0.05767, -0.03332, 0.07884, 0.04552, -0.00307, 0.03678, 0.10814, -0.07947, 0.00688, -0.07294, 0.04634, -0.0607, -0.07289, 0.10756, -0.10562, 0.07273, -0.16216, -0.06017, -0.05032, -0.02295, -0.07607, -0.08416, -0.00625], [-0.04538, 0.15087, -0.05188, -0.05607, -0.05694, -0.00553, -0.02489, -0.05859, 0.04999, 0.07531, -0.11489, 0.06053, 0.03356, 0.08181, 0.01003, 0.12813, 0.14863, -0.00989, 0.08791, 0.08877, -0.06345, -0.06948, -0.04214, -0.14549, 0.02574, -0.13769, -0.02673, 0.01165, -0.05572, 0.02437, -0.12601, -0.02338, 0.0921, -0.03726, -0.11626, 0.01834, 0.00657, 0.10447, -0.02007, 0.02633], [0.02904, 0.10616, 0.08825, 0.04404, 0.11336, -0.06191, 0.00309, 0.01643, 0.05896, -0.12292, 0.02303, 0.04463, 0.10702, 0.05201, -0.02119, 0.0846, -0.06079, -0.04889, 0.06543, 0.0857, -0.04244, -0.02781, 0.01095, -0.06644, 0.13586, -0.08258, -0.06511, -0.14058, 0.09392, -0.06246, -0.0315, 0.03916, -0.04526, -0.02166, 0.09797, -0.07056, -0.03271, -0.04152, -0.03104, -0.05193], [0.06363, 0.10935, -0.02841, -0.07506, 0.07351, -0.06713, 0.08126, -0.01501, 0.11347, -0.10072, 0.01385, -0.08805, 0.0434, -0.04098, -0.0787, 0.0237, -0.04357, -0.04746, -0.04674, -0.14145, -0.05455, 0.0916, 0.05585, -0.0669, 0.03011, 0.12553, -0.06621, -0.03934, -0.02299, -0.14177, 0.15026, -0.0861, 0.04902, -0.0951, 0.06757, 0.14827, -0.18749, -0.00223, 0.01865, 0.05482], [-0.0695, -0.04012, 0.0213, -0.0245, -0.12922, -0.00167, 0.02703, -0.04233, -0.02384, -0.05449, -0.15456, 0.00139, -0.05174, 0.05085, 0.05203, 0.07484, -0.03962, 0.00838, 0.04789, 0.06184, -0.10709, 0.06216, -0.06715, 0.00993, 0.12048, 0.00456, -0.03949, -0.0592, -0.01849, 0.01543, 0.03636, 0.06907, 0.01065, 0.02303, 0.01756, -0.00713, -0.12349, -0.04603, 0.16545, 0.02103], [0.04279, 0.05237, 0.00377, -0.02966, 0.01538, 0.01696, 0.05952, -0.05569, -0.01187, 0.00474, 0.00574, -0.07863, -0.12944, 0.02063, -0.1393, 0.0651, 0.01088, -0.0885, -0.05994, -0.00703, 0.14959, 0.15062, -0.02287, 0.16851, -0.02176, -0.02714, -0.009, -0.04572, 0.02244, 0.01294, 0.13083, 0.09519, 0.08952, 0.03573, -0.12248, 0.05059, 0.02221, -0.13246, -0.21646, 0.01335], [-0.15934, 0.07265, 0.02584, -0.10451, -0.02357, -0.03452, 0.00348, 0.05127, 0.00674, 0.02684, -0.10801, -0.06386, -0.04179, 0.1243, 0.11793, 0.05551, 0.07029, -0.25834, -0.00886, -0.01168, 0.1354, 0.01456, -0.02769, -0.01178, -0.03286, -0.055, 0.12172, 0.06958, -0.08337, 0.08704, 0.09191, 0.07036, 0.0094, -0.07753, -0.0185, 0.01058, 0.03538, -0.00375, -0.08579, 0.15573], [0.02758, -0.04138, 0.21912, 0.0774, 0.1151, -0.12317, -0.00782, 0.075, 0.05904, -0.08602, -0.14266, -0.02437, -0.0343, -0.00789, -0.06257, 0.04203, 0.01717, -0.03238, 0.09205, -0.00217, 0.03236, 0.08034, -0.14764, -0.09466, -0.05602, 0.04814, -0.03387, -0.00198, 0.05533, 0.05977, 0.00755, 0.07472, 0.12682, 0.02116, 0.08238, 0.06097, -0.05871, -0.13348, -0.05334, 0.01473], [-0.05091, 0.06829, -0.04926, -0.0956, -0.07103, -0.00101, -0.13351, 0.02181, -0.07847, 0.01615, 0.03698, -0.03257, 0.10437, -0.08668, -0.10969, -0.10146, 0.02099, -0.0149, -0.02696, -0.05045, 0.04572, -0.08671, -0.03838, -0.05712, -0.03132, 0.02482, 0.03895, -0.02512, 0.04139, 0.04028, 0.11476, -0.15249, -0.04084, -0.02965, 0.00453, -0.08104, -0.03608, 0.02172, -0.10687, -0.02308], [0.10773, 0.05884, 0.04544, -0.01616, 0.13208, -0.02958, -0.12055, 0.01737, -0.07912, 0.05468, 0.02608, -0.01955, 0.00312, -0.03259, -0.03578, -0.0501, -0.00773, -0.05207, -0.12731, -0.07458, -0.0126, -0.06662, 0.01044, 0.04694, -0.02707, -0.14188, -0.11263, 0.08944, 0.0425, -0.08046, -0.09433, -0.00144, -0.04987, -0.00235, 0.01068, 0.01178, -0.11392, -0.05762, 0.10747, -0.09184], [0.02168, 0.14813, 0.0194, -0.01298, -0.03072, -0.17241, 0.07466, -0.1046, -0.08292, -0.09518, -0.02646, 0.08252, 0.09639, -0.14053, 0.16056, -0.05725, 0.03892, -0.02584, -0.00845, -0.12751, 0.20463, 0.00222, -0.03102, 0.06171, 0.05597, 0.0305, -0.02405, -0.04855, 0.07562, 0.01592, -0.02042, 0.01624, -0.04897, 0.02477, -0.03473, 0.04402, -0.13293, 0.02616, 0.07816, -0.07022], [0.02333, 0.04035, 0.05964, -0.04087, -0.08184, -0.24857, 0.05678, 0.1175, 0.01329, 0.08648, 0.00152, -0.05838, 0.03179, -0.09988, 0.02055, 0.01289, 0.0032, -0.23494, -0.10951, -0.12409, -0.06193, -0.02444, 0.00083, 0.03968, -0.08306, 0.01828, -0.01458, -0.0393, 0.0117, -0.10872, -0.09204, 0.08897, -0.00862, -0.16939, 0.04909, -0.07058, -0.04029, -0.01916, -0.05204, -0.14092], [-0.02566, 0.00509, -0.05654, 0.06423, -0.05062, -0.08974, 0.07686, -0.00726, -0.01798, -0.08163, -0.07154, -0.07245, -0.11593, -0.01301, 0.01883, -0.07318, 0.01052, -0.1577, 0.05099, 0.0016, -0.11467, 0.00743, 0.09576, -0.0203, -0.04087, -0.10781, 0.02308, 0.0959, 0.02057, -0.15588, 0.06362, 0.01624, -0.07361, -0.01671, 0.06155, 0.01004, -0.12784, -0.06468, -0.11145, -0.04759], [-0.00434, 0.0362, -0.0948, -0.03205, 0.08373, 0.01029, -0.00529, 0.07901, 0.12301, 0.17125, 0.17124, -0.05958, -0.1356, -0.00102, -0.02393, 0.07295, -0.06849, -0.08121, -0.0191, -0.00494, -0.03993, -0.07218, 0.04508, 0.06319, -0.00282, -0.02095, 0.0792, -0.14182, 0.02463, 0.03927, -0.0938, 0.00543, -0.07222, 0.03189, -0.01924, -0.09022, -0.05101, 0.02701, 0.0537, 0.0127], [0.04019, -0.02047, 0.12568, 0.11402, -0.09427, 0.004, 0.08282, 0.06754, 0.04096, -0.02767, 0.06583, -0.10992, 0.05275, 0.11353, 0.00378, -0.02826, 0.05757, 0.02053, 0.03649, -0.09884, -0.0175, 0.10264, 0.06214, -0.03039, -0.03357, -0.0473, 0.08811, -0.0554, 0.01109, 0.09191, -0.03888, -0.07248, -0.08706, -0.1103, 0.15199, 0.03058, -0.04456, 0.07378, 0.02928, 0.06092], [0.02305, 0.05865, 0.14018, 0.00957, -0.01508, 0.03419, 0.02472, 0.023, 0.05737, -0.04286, -0.02769, 0.13846, -0.16105, -0.08243, -0.08197, 0.02059, -0.04449, -0.01955, 0.10431, -0.00616, 0.06, -0.23233, 0.00751, 0.0521, -0.07543, 0.09998, -0.11267, -0.1862, -0.00491, -0.01133, -0.00073, -0.03983, 0.01197, 0.08683, 0.00703, -0.00123, -0.05746, -0.11289, -0.02101, -0.15825], [-0.06794, 0.07288, 0.14482, 0.10173, -0.11315, -0.01709, -0.146, 0.03877, 0.08482, -0.02264, -0.00869, 0.0342, 0.15833, -0.06539, -0.02211, -0.04936, 0.06234, 0.07489, -0.12726, -0.08885, 0.0107, 0.0681, 0.09313, -0.11321, 0.02995, 0.00598, -0.03571, -0.04199, 0.05583, -0.01199, 0.13698, 0.0441, -0.09038, -0.00644, 0.04933, -0.15401, -0.04089, -0.08689, 0.05292, -0.05794], [0.02151, -0.029, 0.04326, -0.01964, 0.09661, -0.04638, -0.03818, 0.00847, -0.09748, -0.05056, -0.09555, 0.05093, -0.02405, 0.22139, 0.00889, 0.01582, 0.05621, -0.03094, 0.12638, -0.05036, 0.09273, 0.1563, 0.01112, 0.01653, 0.04455, 0.07029, -0.01546, 0.04943, -0.10976, 0.02616, 0.0513, 0.03505, -0.01407, 0.02831, 0.09336, -0.17994, -0.02077, -0.05743, 0.00027, -0.02454], [0.00766, 0.1727, 0.0435, 0.07496, -0.04324, 0.0129, -0.10995, 0.02082, -0.11093, 0.01516, 0.0122, -0.03396, 0.02362, 0.06757, -0.00431, 0.05898, -0.12448, 0.07229, -0.07238, 0.04963, -0.06288, 0.00985, -0.12764, 0.0755, 0.03752, -0.07383, 0.05476, 0.04752, -0.05199, 0.00164, 0.06903, -0.02035, -0.03269, 0.00548, -0.00536, -0.01336, -0.05714, -0.07816, 0.00297, -0.14746], [0.04626, 0.00561, -0.01365, -0.03546, -0.02292, 0.07576, -0.04771, 0.0924, -0.05431, -0.00885, -0.10417, 0.09454, -0.02632, -0.03315, -0.00145, 0.09951, -0.0563, 0.02034, -0.01944, 0.00604, 0.07495, 0.04038, 0.09629, 0.00051, 0.04402, 0.10139, -0.04081, -0.00403, 0.10366, -0.05194, -0.2095, -0.05331, -0.14225, 0.17197, -0.12214, -0.01286, -0.17638, -0.08866, -0.19799, -0.00531], [0.0547, -0.10128, 0.11428, 0.10764, -0.03003, -0.02942, 0.03579, -0.07072, 0.10395, 0.14705, 0.01029, 0.11958, 0.01764, 0.21448, 0.01075, -0.03812, -0.04832, -0.03619, 0.05311, -0.1881, 0.02938, 0.13362, -0.06672, 0.03393, -0.03418, 0.0235, -0.01495, -0.00725, 0.06737, 0.08712, -0.1052, 0.18262, -0.06125, 0.01288, 0.0377, -0.1555, -0.00149, -0.04398, -0.11068, 0.058], [0.01508, -0.07571, 0.00137, 0.13304, 0.1479, -0.08691, 0.02027, 0.01251, 0.05967, 0.00187, -0.00779, 0.0141, -0.20865, -0.05185, -0.09052, 0.03937, -0.14009, -0.06791, -0.02183, -0.04154, 0.12461, -0.02175, 0.09198, 0.06551, -0.09061, -0.0983, -0.02969, 0.12518, 0.16801, -0.05189, -0.04954, 0.0774, -0.07882, -0.0177, -0.0444, -0.03364, -0.01456, 0.22753, 0.06534, 0.06205], [-0.08103, 0.01665, 0.12602, 0.12109, -0.09269, -0.05308, 0.03037, -0.08487, -0.02063, -0.11101, 0.09651, 0.02526, 0.09291, -0.04864, 0.01653, -0.07481, -0.0574, -0.02012, -0.03032, 0.02093, -0.03592, -0.00842, 0.06535, -0.05284, -0.03839, 0.04507, 0.20268, -0.00762, -0.00519, -0.14415, -0.00955, 0.13625, 0.10725, 0.00263, -0.07611, -0.10014, -0.01672, -0.01652, 0.0551, -0.08384], [-0.03514, 0.08441, 0.01164, 0.05059, 0.08715, 0.10464, 0.00315, -0.12461, -0.00382, 0.02618, -0.1086, 0.05249, -0.0537, 0.03747, -0.09436, 0.04487, 0.16349, -0.03179, -0.08194, -0.0166, 0.11265, -0.08787, 0.03436, 0.001, -0.04838, -0.0689, -0.00539, -0.03555, 0.03468, 0.10852, -2e-05, -0.01126, -0.0656, -0.12397, -0.11542, -0.04552, 0.04634, -0.11262, -0.17679, 0.1183], [-0.07971, 0.09495, 0.00116, 0.04226, 0.0577, -0.00653, 0.04525, -0.10025, -0.08112, 0.02953, -0.04522, -0.02559, 0.0209, 0.01665, 0.08292, -0.05544, -0.04766, 0.00382, 0.05546, 0.08393, 0.11561, 0.07843, -0.01379, 0.01808, 0.05664, 0.05445, -0.02315, -0.00499, 0.102, -0.06397, -0.00914, -0.13898, 0.02996, -0.02693, 0.02641, 0.05547, -0.0468, 0.03843, -0.05239, -0.1035], [0.21402, 0.04869, -0.01428, -0.08029, -0.04924, -0.15985, 0.18049, 0.0671, 0.01076, 0.01168, -0.03168, 0.10302, 0.06916, -0.04635, 0.031, 0.14352, 0.12273, 0.06695, -0.09888, -0.13067, -0.10302, -0.07829, -0.05407, -0.08548, 0.06526, -0.03596, -0.05223, 0.02029, 0.05483, -0.0515, 0.15874, -0.01605, -0.05793, 0.03909, -0.1055, 0.13863, 0.03735, 0.08891, 0.04098, 0.02347], [0.036, -0.0416, -0.07515, 0.04829, 0.09672, -0.11352, 0.10081, 0.01159, 0.15124, -0.04944, -0.1012, 0.01967, -0.00384, -0.11989, -0.012, -0.00984, 0.10019, -0.12871, 0.02287, -0.06576, -0.01067, 0.02847, -0.08065, -0.03857, 0.09919, 0.10343, 0.13701, 0.06069, -0.02787, -0.06222, 0.24775, -0.0038, -0.13943, -0.13242, 0.07937, -0.04809, 0.0579, 0.04215, 0.02726, 0.00869], [0.0413, -0.02606, -0.03546, -0.09246, -0.02522, -0.08547, -0.03847, 0.0068, 0.01694, -0.04376, 0.07002, 0.06727, 0.0491, -0.04202, -0.02113, -0.05625, -0.05228, -0.00866, 0.03861, -0.02112, -0.08663, 0.05562, -0.08509, -0.10498, 0.05008, 0.01199, 0.15111, 0.0665, 0.04773, 0.02132, -0.03539, 0.06242, 0.05673, 0.01278, 0.0842, -0.04717, -0.04285, 0.02114, -0.16514, 0.12328], [0.12919, -0.06365, 0.10522, 0.01206, 0.08734, 0.08931, 0.00372, -0.01821, 0.03639, -0.09299, -0.13067, -0.12501, -0.17094, -0.10358, -0.0135, 0.04145, -0.06066, -0.0295, 0.03943, -0.04818, 0.03859, -0.06794, 0.00632, -0.00912, -0.05164, -0.13413, -0.17483, -0.10105, 0.06425, 0.04484, -0.05297, -0.1363, 0.05336, 0.06901, -0.01668, -0.11546, 0.05147, -0.03592, -0.07522, -0.08728], [0.00248, 0.03672, 0.02754, -0.04064, -0.00771, 0.05359, 0.19838, 0.10833, -0.0315, -0.15349, -0.00416, 0.08723, 0.03687, 0.08246, 0.14427, 0.03618, 0.08652, -0.00026, 0.00513, -0.04313, 0.09133, -0.08735, 0.05184, 0.08587, 0.00927, -0.17477, 0.03349, -0.04749, -0.03338, -0.07214, -0.06735, -0.15402, -0.12196, 0.01518, 0.11105, 0.12082, -0.02597, -0.07953, 0.08966, -0.03193], [-0.00505, 0.13319, 0.0066, -0.02361, -0.14626, -0.20659, -0.00868, -0.03086, -0.1737, 0.08533, 0.06926, 0.00187, 0.02918, 0.02453, 0.13455, 0.05747, 0.09227, -0.00516, -0.01479, -0.05568, -0.03339, -0.07698, -0.0932, 0.07641, 0.01936, -0.1098, -0.08523, -0.10393, -0.02795, 0.08072, -0.11249, -0.1489, 0.04078, -0.05756, 0.00242, -0.0756, -0.05992, 0.02203, -0.02079, -0.07543], [-0.02517, -0.11409, 0.08597, -0.11813, -0.00587, -0.01179, 0.00673, -0.02363, 0.07609, -0.05224, -0.05351, -0.09862, -0.02625, -0.0614, 0.03165, -0.02391, -0.00941, -0.07551, 0.16703, 0.01181, -0.0681, -0.03161, 0.01551, -0.02619, -0.01132, -0.00082, -0.11023, 0.079, 0.00192, 0.03289, -0.07151, 0.14922, 0.07925, -0.15364, -0.00026, 0.13296, -0.12458, -0.13882, -0.07459, 0.02584], [0.022, 0.09228, -0.01835, 0.02188, 0.02478, -0.20075, -0.08936, 0.05753, 0.04536, 0.11686, -0.001, -0.08291, -0.01185, -0.01386, -0.02839, 0.08441, 0.14117, 0.01026, -0.02597, -0.10739, 0.06664, -0.06466, -0.04204, 0.11199, 0.01228, 0.02538, 0.04797, 0.13891, -0.01878, -0.01451, 0.12382, -0.00313, 0.05609, -0.04231, -0.06702, 0.03222, -0.00852, 0.00538, -0.06436, -0.0039], [0.03546, 0.03057, -0.08472, -0.0641, -0.01638, -0.00087, 0.06716, 0.02259, 0.05551, -0.01779, -0.08493, -0.06912, -0.04314, -0.12719, -0.08385, -0.01272, -0.04409, 0.08023, 0.01222, 0.18218, -0.0248, 0.17129, -0.01406, 0.01902, -0.01944, 0.10612, -0.0929, -0.04098, 0.06037, 0.004, 0.06617, 0.13016, 0.01373, -0.06472, -0.07417, -0.16469, -0.13753, 0.00043, 0.02282, 0.12397], [-0.03516, -0.0824, 0.03663, -0.06635, -0.05911, 0.05295, 0.03033, 0.00583, 0.0104, -0.01139, 0.01937, 0.05323, -0.13333, 0.04909, 0.0919, 0.02959, -0.0736, 0.02256, -0.02817, 0.02339, 0.05322, 0.02435, 0.1308, 0.09099, 0.05169, -0.08621, 0.05404, -0.10794, 0.12629, -0.14043, 0.05973, 0.147, 0.15512, -0.01681, 0.03838, -0.01829, -0.00541, 0.09186, -0.08757, 0.13674], [-0.08472, 0.23518, 0.01432, 0.02628, -0.1657, -0.1419, -0.00157, -0.02517, -0.12558, 0.09214, -0.03535, 0.05686, -0.01413, 0.01644, 0.03137, 0.04326, -0.01955, -0.14327, 0.03103, -0.05241, 0.07813, 0.0669, 0.0166, 0.04211, 0.03318, -0.05599, 0.17758, 0.0326, -0.05158, 0.05327, 0.06181, 0.05867, 0.08278, 0.09005, -0.03851, 0.00803, 0.04537, -0.04533, 0.06389, 0.09377], [-0.16347, 0.00724, -0.01614, 0.01418, -0.04469, -0.09962, -0.00458, -0.16501, -0.04848, 0.06135, -0.04573, 0.05719, 0.01273, -0.09758, 0.04929, 0.10482, -0.02273, -0.11797, -0.18142, -0.09168, 0.00645, -0.01608, -0.00153, 0.03934, -0.04446, 0.04905, 0.04805, 0.02597, 0.03311, -0.20351, 0.03733, 0.02745, 0.00711, 0.02847, -0.09273, 0.0497, 0.0039, 0.0852, 0.05326, -0.07339], [-0.1296, -0.10348, 0.00854, -0.07615, -0.02235, 0.07144, 0.09454, 0.02144, 0.01965, -0.01866, -0.03577, -0.11881, -0.01807, -0.11269, 0.03107, 0.0088, -0.06285, -0.0431, -0.00473, 0.1826, -0.01082, -0.00954, 0.11512, -0.01598, 0.1755, 0.10156, -0.03954, -0.04305, 0.02806, 0.04042, -0.10442, -0.03552, 0.13614, 0.15391, 0.02635, 0.03932, -0.05651, -4e-05, -0.13678, -0.01901], [0.06215, 0.24006, 0.11342, -0.08726, 0.0049, -0.08978, 0.02784, 0.05426, 0.04608, 0.10892, 0.04403, -0.095, -0.01574, 0.11842, -0.03905, 0.03738, 0.0736, -0.03563, 0.07347, -0.00289, 0.0782, 0.05108, -0.04215, -0.10169, 0.02946, 0.03705, 0.00548, 0.09882, 0.04587, -0.01182, -0.09684, -0.16012, -0.02667, 0.04289, -0.15545, -0.04791, -0.08895, 0.0049, -0.09272, -0.03225], [-0.04871, 0.03416, -0.02256, 0.14572, 0.1174, -0.02794, 0.10395, 0.01294, -0.01018, 0.15948, -0.14405, -0.04505, 0.02254, 0.09966, -0.04281, -0.03746, -0.07333, -0.06333, 0.02539, 0.09842, 0.04352, 0.03595, 0.01011, -0.00728, 0.07662, -0.10478, -0.12191, -0.01692, 0.02603, -0.05382, -0.07854, 0.07521, -0.10561, -0.18085, -0.00022, -0.0921, 0.06282, 0.00447, -0.03938, -0.0106], [0.08621, -0.11824, -0.04416, 0.04519, -0.00464, 0.00933, 0.12613, -0.01246, -0.04696, 0.0241, -0.04554, 0.068, -0.08755, 0.05758, 0.0049, 0.0246, -0.03551, 0.00608, 0.00974, -0.04607, 0.04037, -0.02529, -0.02339, 0.04045, 0.03035, -0.07461, 0.00739, -0.07406, -0.07915, -0.10708, -0.03897, 0.01384, -0.02388, 0.03507, -0.08742, -0.03167, -0.04525, -0.08151, 0.1117, -0.18145], [0.00955, -0.03161, -0.06965, 0.13459, -0.06029, -0.08666, 0.02541, 0.0516, -0.03977, -0.02866, -0.06713, -0.03775, 0.04918, 0.15239, -0.04704, 0.02697, -0.15036, 0.03814, -0.06458, -0.09172, 0.08791, -0.07418, -0.15658, -0.18181, 0.02596, -0.05308, 0.09265, -0.01625, -0.09598, 0.03494, -0.04253, 0.01877, -0.03046, 0.05212, 0.0316, -0.10278, -0.11965, 0.02228, -0.1571, -0.05995], [-0.0913, 0.01506, 0.03882, -0.00758, 0.18635, 0.14091, -0.06451, 0.10069, 0.06303, -0.01792, 0.01396, -0.13666, -0.08123, -0.06258, 0.14338, 0.05491, -0.02504, 0.11411, -0.10214, -0.1206, -0.06911, -0.18128, 0.02069, -0.05324, -0.05164, 0.10206, -0.09845, -0.03075, 0.04801, -0.04719, 0.03813, -0.0226, 0.10268, -0.1179, -0.08905, 0.01284, 0.03709, 0.05778, 0.04993, -0.1795], [-0.00181, -0.15618, 0.04666, -0.0361, 0.04174, 0.11361, 0.06629, -0.02582, 0.0626, 0.12341, 0.0224, 0.06675, 0.03131, -0.03883, 0.02403, -0.00215, 0.01473, -0.01673, 0.04756, -0.06327, -0.0385, -0.01538, 0.0401, -0.13327, 0.00603, 0.04344, -0.10649, 0.04359, -0.01812, 0.04609, -0.09776, -0.10395, 0.14528, -0.08587, 0.10301, -0.01746, -0.08192, -0.11052, 0.04769, -0.06193], [0.08835, 0.00394, 0.04226, 0.00825, 0.15841, -0.04716, -0.07952, 0.01569, -0.02572, 0.01583, -0.08159, -0.04814, 0.09831, 0.10404, -0.12447, 0.12927, 0.09616, -0.09058, -0.02156, 0.09632, -0.01591, -0.06393, 0.02073, -0.15377, 0.06572, 0.04109, 0.08641, -0.06946, 0.08086, 0.00791, 0.14012, -0.01163, -0.1336, 0.00689, -0.02483, 0.01705, 0.14946, -0.0805, 0.02252, -0.05687], [-0.05413, 0.09015, -0.16113, 0.10668, -0.15489, -0.03329, 0.10199, 0.02468, 0.09644, -0.00388, -0.00406, -0.1007, 0.08927, -0.06135, 0.05234, -0.08051, 0.08613, -0.01568, 0.09186, -0.10364, 0.12564, 0.13722, 0.01567, -0.03341, -0.03395, -0.10525, -0.07745, -0.07827, 0.09847, 0.00132, 0.06448, 0.00796, -0.10121, 0.01058, -0.09709, -0.0268, -0.09725, -0.03524, 0.00848, -0.08391], [-0.10584, 0.03492, -0.06173, -0.09802, -0.09214, -0.03014, 0.01004, 0.10581, -0.01091, 0.07517, -0.07622, -0.11364, 0.06156, 0.08427, -0.02811, 0.0403, -0.11733, 0.17076, 0.06866, -0.05369, 0.02826, -0.07416, -0.02933, 0.07477, 0.08823, 0.02295, 0.02683, 0.17329, 0.16366, -0.01328, -0.06825, -0.00595, -0.06068, -0.01051, -0.01406, 0.09116, -0.07833, 0.07066, -0.01166, 0.12012], [0.08534, 0.00051, 0.03262, 0.05667, 0.01177, 0.00875, -0.03493, -0.09378, -0.02645, -0.00431, 0.0329, 0.02454, 0.08706, -0.08862, 0.08319, 0.01725, -0.06226, 0.04825, -0.08736, -0.06011, -0.04592, 0.04285, -0.01708, -0.07763, 0.00788, 0.10835, 0.06399, -0.18284, 0.01309, -0.14764, -0.08732, 0.07442, 0.09758, 0.09144, 0.16067, 0.02824, -0.06783, 0.0521, -0.07473, 0.03228], [0.14641, 0.07032, 0.07571, -0.0847, 0.16882, -0.1031, 0.10062, 0.12355, 0.11806, 0.02823, -0.04573, -0.26424, 0.10542, 0.0214, 0.04484, -0.05362, 0.02233, -0.03231, 0.02035, -0.0106, 0.14656, 0.06698, 0.02087, -0.09893, -0.03836, 0.03855, 0.08302, -0.11042, -0.00518, 0.207, -0.0642, 0.07526, 0.03023, -0.01454, 0.0414, -0.02316, -0.05066, -0.02457, 0.09379, -0.00957], [-0.07749, 0.02607, -0.01317, -0.10606, 0.01547, 0.04306, 0.00844, -0.06512, 0.11718, 0.02878, -0.06927, 0.09663, 0.04113, 0.06169, 0.04993, 0.06939, -0.0573, 0.06174, -0.06226, 0.01383, 0.08938, 0.05205, -0.09494, 0.16956, 0.06454, 0.03649, 0.03515, -0.13345, 0.00351, 0.07414, -0.02153, -0.01845, -0.1357, -0.09185, -0.07628, 0.04233, 0.0072, 0.02742, 0.10662, -0.05959], [0.04888, 0.1343, 0.05548, 0.06128, 0.05146, 0.1108, 0.00991, 0.10468, -0.02604, -0.05511, -0.01113, 0.00705, 0.11321, -0.0383, -0.05674, 0.15344, -0.16118, -0.05843, 0.05306, -0.05361, -0.01683, 0.04257, -0.14421, 0.03653, -0.03322, 0.02915, -0.07748, -0.02112, 0.01033, -0.03339, 0.01987, -0.02904, 0.12078, -0.08731, 0.14689, -0.02491, -0.01339, 0.06751, -0.02713, 0.12542], [0.10884, 0.08149, 0.01895, -0.03031, -0.00489, -0.05467, -0.09787, 0.18544, 0.03826, 0.06652, -0.02111, 0.08817, -0.08774, -0.01237, 0.18295, 0.0348, 0.01854, -0.00723, 0.00484, -0.05306, -0.0066, 0.03444, 0.08181, -0.0155, -0.03386, -0.03297, 0.05144, 0.13173, -0.03749, -0.06661, 0.10861, -0.06235, -0.0438, -0.01767, 0.12882, -0.13635, -0.00398, -0.14816, 0.04568, 0.00729], [0.00696, -0.01535, -0.1076, 0.02425, 0.05023, 0.0235, 0.05439, 0.13793, -0.01945, -0.01463, -0.07022, -0.03535, 0.04441, -0.1542, 0.01338, -0.0327, 0.05417, 0.11395, 0.04125, -0.02184, 0.02255, 0.02654, 0.12856, 0.02652, 0.02425, 0.0574, 0.04619, 0.02407, -0.00442, 0.02255, 0.03147, 0.12592, 0.0085, -0.06003, 0.01118, 0.03576, -0.0908, -0.07614, -0.0299, 0.00748], [-0.01609, 0.07975, 0.05929, -0.02931, 0.10988, -0.12809, 0.10597, -0.01746, -0.06931, -0.00497, 0.06102, -0.08022, -0.01151, -0.04392, -0.07933, -0.07461, 0.04633, -0.11571, 0.01052, -0.14323, 0.11777, -0.1541, -0.03005, 0.03332, -0.05375, -0.06309, -0.13851, 0.00986, -0.16676, -0.00606, -0.06437, -0.06647, 0.06092, 0.04274, -0.02201, 0.0313, 0.11244, -0.04466, 0.12091, -0.05037], [0.01057, 0.04745, 0.01405, -0.03737, 0.10592, 0.19662, 0.0304, 0.0214, -0.03871, -0.02045, 0.04368, 0.12281, 0.0097, 0.01092, -0.05124, -0.03943, 0.02889, -0.07605, -0.06338, -0.02488, -0.07444, 0.01352, -0.12599, 0.04332, -0.08049, 0.0101, -0.09833, -0.00525, -0.07257, -0.0163, 0.11355, 0.11571, -0.03785, 0.03026, -0.0487, 0.0127, -0.10173, -0.01257, -0.08277, 0.01385], [0.07013, -0.10645, -0.00369, 0.04668, 0.00678, -0.17709, -0.09994, 0.01438, 0.03779, 0.08396, 0.02925, -0.08511, 0.00853, 0.02262, -0.01857, 0.07423, 0.05387, -0.02688, 0.1331, 0.14969, -0.16555, 0.00557, 0.01702, -0.15651, 0.02968, 0.08272, -0.15389, 0.15858, -0.04637, -0.11028, -0.02373, -0.0365, 0.06062, -0.05895, -0.06558, -0.02559, 0.05839, -0.11665, -0.19358, -0.1058], [0.04913, 0.00883, 0.12699, 0.01112, -0.02628, 0.00657, 0.09553, 0.02026, -0.04771, 0.02923, -0.07592, -0.16994, 0.13799, -0.1273, 0.03633, 0.04458, -0.01347, -0.13276, -0.09614, -0.13771, 0.05401, -0.06306, -0.01488, -0.0119, -0.02266, -0.07933, 0.03113, -0.01107, -0.01329, -0.03995, 0.07357, 0.0154, -0.0318, 0.02706, 0.09837, -0.09711, -0.08675, 0.12002, 0.03624, 0.11165], [0.05435, 0.02132, 0.05417, 0.04709, -0.01808, -0.01798, -0.05246, 0.16916, -0.14183, -0.0166, 0.04103, 0.12724, 0.03859, -0.16329, -0.11495, 0.03576, -0.17586, -0.13883, 0.05007, -0.11558, -0.00404, -0.02601, 0.15952, -0.07267, 0.1377, 0.13334, -0.07696, 0.09758, 0.0481, 0.06285, -0.03216, -0.03203, 0.1522, 0.05352, -0.08427, -0.1174, 0.0114, 0.09377, -0.08485, -0.0439], [0.08451, -0.10721, -0.06571, 0.08832, -0.11233, 0.07266, 0.06545, -0.11566, -0.01075, -0.09507, -0.04923, 0.02006, 0.00915, -0.06377, 0.14267, 0.00497, -0.00714, 0.07343, 0.18138, -0.01248, 0.02329, -0.06581, -0.10225, 0.09553, 0.12193, 0.12808, 0.03934, -0.05785, -0.08399, 0.06245, -0.1056, 0.06015, -0.04514, 0.01344, 0.09085, 0.006, 0.01601, -0.00793, -0.03151, -0.08321], [0.05051, -0.1516, -0.07954, -0.07281, -0.06204, 0.0643, -0.01946, 0.12781, 0.0144, 0.09674, 0.01186, -0.00829, -0.02323, 0.16213, 0.0409, -0.02418, -0.02849, -0.08282, -0.02577, -0.10461, 0.01609, -0.0508, 0.03076, 0.00926, 0.0611, 0.08916, -0.0119, 0.06422, 0.02152, 0.03425, -0.07839, 0.08905, 0.00764, -0.11999, 0.006, 0.00269, 0.02502, -0.01844, 0.1305, -0.08002], [0.01273, 0.02309, 0.07487, -0.11128, 0.01867, 0.02479, 0.07005, -0.02802, -0.04602, -0.02655, 0.10312, 0.02394, 0.02705, -0.00344, 0.03213, 0.07637, -0.05492, -0.07015, 0.05716, -0.06805, -0.09049, 0.06668, 0.00834, -0.05446, 0.01233, 0.02459, -0.05209, 0.03548, 0.08077, -0.05915, -0.00232, -0.02861, -0.05973, 0.03407, 0.0125, 0.03121, 0.10204, 0.0819, -0.13804, 0.10548], [0.0021, 0.07257, -0.04697, -0.0981, 0.13624, 0.08776, -0.03078, 0.07715, -0.028, 0.01758, -0.03149, -0.01273, 0.13388, 0.01797, -0.08541, -0.12541, 0.19947, -0.04662, -0.01762, -0.01093, 0.07241, -0.06282, -0.13221, -0.18269, -0.1087, -0.15437, 0.00896, 0.12104, -0.0329, 0.02277, 0.01601, 0.03836, -0.02739, -0.17642, -0.00463, 0.08144, -0.05974, -0.11997, -0.06779, -0.03553], [-0.1281, 0.1542, -0.04294, 0.05908, -0.07607, -0.07186, -0.0701, -0.0655, 0.0401, -0.05068, 0.01133, 0.06841, -0.04219, -0.0405, 0.16695, 0.09043, 0.01959, 0.10237, -0.01469, -0.04737, -0.02897, 0.08839, -0.02368, 0.01121, 0.06369, -0.10326, -0.00901, 0.0246, 0.08705, -0.06548, 0.08207, 0.03857, 0.05375, -0.05481, 0.01075, -0.03951, -0.01794, -0.00418, -0.00444, 0.10107], [0.00757, -0.07298, -0.12225, -0.06177, -0.00649, -0.20487, -0.03091, -0.01377, 0.10471, 0.02622, -0.04559, -0.01374, -0.14013, -0.05366, -0.15668, -0.00442, 0.10557, -0.09342, 0.05717, -0.03164, 0.00681, 0.01291, 0.00435, -0.16374, 0.03503, -0.07672, 0.02174, 0.05457, -0.16025, -0.07052, -0.07625, -0.10878, 0.01867, -0.10491, -0.07371, -0.11629, 0.08065, -0.03123, -0.05383, 0.0605], [-0.08374, -0.03838, -0.0492, 0.08627, 0.08102, 0.02548, -0.04572, -0.13493, -0.01209, 0.13162, -0.01101, 0.00047, -0.00756, -0.00392, 0.04461, -0.10191, -0.11699, -0.06929, -0.01017, -0.05764, 0.10782, 0.01775, 0.02057, -0.02766, 0.06727, -0.13233, 0.04991, -0.05025, -0.11779, 0.19476, -0.08104, 0.03646, -0.15044, -0.07305, -0.04951, 0.0355, 0.01634, 0.0046, 0.07521, 0.02201], [0.0919, 0.05458, -0.02366, 0.02182, -0.07211, -0.10319, -0.01939, -0.13929, 0.0505, 0.01933, 0.02187, 0.00266, 0.01207, -0.0143, -0.04877, 0.04887, 0.08117, -0.1802, -0.05369, 0.03471, -0.15735, 0.00622, -0.01417, 0.03679, -0.03364, 0.04286, 0.04777, 0.11336, -0.03095, -0.05207, 0.01435, 0.06249, 0.02265, 0.02386, 0.14414, 0.14069, -0.08145, -0.04178, -0.03788, -0.01359], [-0.0076, 0.07572, 0.09713, 0.07158, 0.03941, 0.04744, -0.08956, 0.10307, 0.00768, 0.01834, 0.09573, -0.07791, 0.10936, -0.13207, 0.13522, 0.04542, -0.08017, 0.0872, 0.03432, -0.02193, -0.12653, 0.04642, 0.01814, 0.05906, -0.02046, -0.09068, -0.04659, 0.05121, 0.05447, 0.04224, 0.0134, -0.08015, -0.03151, -0.01477, -0.02335, -0.06164, 0.08101, 0.06807, 0.10842, -0.11196], [-0.00985, 0.06465, 0.0616, -0.14202, 0.08459, -0.07178, -0.13978, -0.04845, -0.04944, 0.0003, -0.01841, 0.06756, 0.12018, -0.03036, -0.03323, -0.00679, 0.0202, -0.107, -0.09047, -0.00555, 0.01714, 0.06124, 0.09823, -0.0079, 0.13277, -0.05296, -0.12904, 0.03274, 0.00535, -0.00627, -0.08872, 0.01185, 0.11095, 0.01516, 0.00092, -0.03071, -0.00185, 0.02632, -0.0385, 0.00343], [-0.02964, 0.01974, 0.19675, -0.02241, 0.1008, 0.0731, -0.0711, 0.02243, -0.07006, -0.04873, -0.1102, -0.0665, -0.03041, -0.12652, -0.01499, -0.02421, -0.07751, -0.02982, 0.0393, 0.03642, -0.17443, -0.06214, -0.11234, 0.0081, 0.00126, -0.02201, -0.03058, -0.01276, -0.10385, 0.00704, 0.0548, 0.01642, -0.00435, -0.01969, -0.0445, -0.0147, -0.07675, 0.09113, 0.06332, 0.04824], [-0.02809, 0.08683, 0.07564, 0.07282, 0.01897, -0.05916, 0.02114, -0.11134, -0.00963, 0.01512, -0.03963, -0.04356, -0.06027, 0.02981, 0.08845, -0.02933, -0.0508, 0.05835, -0.03087, 0.01048, -0.00524, -0.05775, -0.018, 0.07231, 0.04001, 0.16442, 0.00758, -0.13448, 0.18488, 0.00421, 0.06526, 0.11188, 0.02874, 0.08116, 0.11279, 0.09116, -0.05968, -0.02805, -0.03472, -0.05128], [0.08581, 0.13401, 0.01879, -0.0241, 0.0127, 0.06773, -0.06261, -0.10175, 0.09452, -0.03955, 0.10177, 0.03828, -0.00718, -0.03871, -0.14864, 0.09165, 0.16108, -0.17913, -0.03742, 0.05635, -0.07411, 0.05904, 0.09267, 0.06325, 0.05797, -0.12855, 0.1734, 0.03125, 0.13135, -0.04402, 0.01362, -0.01072, 0.01792, 0.01131, 0.05885, -0.05033, 0.01791, -0.07928, -0.07016, -0.18456], [-0.07716, -0.07743, -0.0252, -0.01153, 0.04881, 0.08509, -0.02493, -0.0984, -0.00905, 0.09601, 0.01489, -0.06963, -0.05026, 0.06564, -0.03384, -0.07784, 0.05741, -0.07243, -0.12432, -0.0875, -0.02307, -0.07001, -0.09092, 0.00947, 0.05071, 0.00803, -0.04903, -0.08385, -0.09894, 0.00936, 0.06953, 0.01035, -0.16039, 0.04662, 0.16601, 0.05281, -0.1243, -0.05092, 0.03334, 0.0423], [-0.01279, -0.06414, -0.09391, -0.15104, -0.07031, -0.10056, 0.09861, -0.00917, 0.08808, 0.11158, -0.07443, -0.07475, -0.0414, 0.03574, 0.13138, -0.0316, 0.10509, -0.07081, 0.07597, -0.02664, -0.08429, -0.00935, 0.07767, 0.06144, -0.02448, -0.03231, -0.00064, 0.0283, 0.11364, 0.06544, 0.01627, -0.01327, 0.0125, 0.11174, 0.14352, -0.1349, 0.05793, 0.11299, -0.10729, 0.00176], [-0.06977, -0.09815, 0.10028, 0.08825, 0.10633, 0.13501, 0.00802, -0.03728, -0.09502, -0.00231, -0.02539, 0.01298, -0.01271, 0.03332, -0.04896, -0.02563, -0.08175, -0.00469, -0.07972, 0.0051, 0.00897, 0.0312, 0.15636, 0.05409, -0.10222, -0.00654, 0.00762, 0.02222, 0.0676, 0.13872, -0.05031, 0.03298, 0.08399, -0.08324, 0.06117, -0.11979, 0.09919, -0.06191, 0.00653, 0.07856], [-0.04717, 0.17682, -0.0995, -0.00266, 0.04551, -0.02122, -0.12559, -0.07711, -0.03734, 0.09212, 0.07262, -0.06537, 0.05735, 0.05488, -0.04614, -0.08244, 0.07347, -0.04844, 0.0369, 0.00553, 0.00729, -0.10896, -0.05793, -0.11559, -0.10711, -0.17965, -0.10238, 0.11588, -0.00196, -0.08007, -0.07979, -0.06881, -0.13831, 0.05903, -0.0144, 0.09761, 0.09662, -0.02237, 0.05745, 0.03127], [0.08769, 0.00771, -0.0925, -0.06363, 0.06043, 0.03797, 0.03373, 0.08267, -0.03309, -0.06361, 0.07827, 0.07423, 0.04168, -0.09415, 0.01956, 0.09394, 0.00473, 0.06874, -0.01581, 0.04226, -0.05504, -0.0448, -0.00221, 0.05067, -0.03034, -0.04237, 0.06544, 0.09883, 0.00505, 0.04999, 0.07592, 0.00232, 0.11123, 0.07178, -0.01288, -0.00091, 0.04937, 0.12862, -0.11289, 0.11147], [0.01106, -0.04981, 0.06752, 0.03504, -0.07041, 0.03943, -0.06816, -0.06922, -0.07753, 0.0234, 0.08753, -0.12372, -0.17826, 0.05928, -0.11053, -0.00698, -0.06851, 0.10728, 0.12108, -0.03481, 0.05513, -0.00859, -0.02524, -0.09449, 0.02128, -0.01291, 0.05555, 0.00672, -0.09245, 0.03576, -0.06019, -0.03322, -0.17191, -0.08146, 0.04469, 0.02841, 0.00831, -0.05521, 0.02314, 0.15256], [-0.10471, 0.20622, -0.0374, -0.0162, -0.0433, -0.18461, -0.05768, -0.13662, 0.0531, 0.02211, -0.14253, -0.05447, -0.01736, -0.11268, -0.03877, 0.1494, -0.06377, -0.04211, -0.03718, 0.01647, -0.07233, -0.02842, -0.00631, 0.05316, 0.2194, -0.06519, -0.05524, 0.07629, 0.0171, 0.0357, 0.19533, -0.03506, -0.05399, -0.14051, 0.02763, -0.06458, 0.22636, -0.06079, -0.02182, -0.09797], [-0.08123, 0.00395, 0.11322, 0.01942, -0.08053, 0.02506, 0.02144, 0.01834, -0.05599, 0.0894, -0.00155, -0.10188, 0.08417, 0.05888, -0.04028, 0.12789, -0.03064, -0.01424, 0.06902, -0.02081, -0.15503, -0.07891, 0.02431, 0.07804, 0.01278, -0.06146, -0.12832, -0.10882, -0.02248, -0.06714, -0.03413, 0.05428, 0.06514, -0.01759, -0.05561, -0.05307, 0.07468, -0.07957, -0.2376, 0.01946], [-0.11712, -0.05284, -0.03819, 0.04098, 0.01653, 0.00837, 0.06692, -0.08805, 0.02438, 0.05167, -0.00567, 0.03689, 0.06043, -0.10169, 0.08409, -0.05513, 0.0398, 0.11986, 0.01549, -0.05434, -0.06332, -0.01919, -0.01432, -0.09367, 0.0084, -0.14886, 0.09249, -0.09812, 0.04691, 0.02237, -0.00018, 0.09526, -0.04981, 0.12765, -0.06663, -0.00277, 0.07247, 0.03189, -0.09855, -0.03484], [0.03854, -0.08489, -0.01196, -0.14322, -0.04058, -0.20524, -0.10554, 0.08026, -0.04274, -0.10392, -0.04323, 0.12457, 0.03755, 0.02928, 0.00167, 0.01344, 0.00857, -0.13209, 0.00046, -0.05619, -0.14192, -0.01373, -0.0598, -0.15904, 0.02155, -0.02639, 0.13768, 0.02891, -0.1337, -0.11907, -0.01337, 0.03287, -0.04086, 0.02438, 0.01591, 0.11506, 0.03637, 0.07037, -0.04667, -0.08364], [-0.0302, 0.01683, -0.00315, 0.08608, -0.16295, -0.0866, -0.08647, 0.03833, 0.05909, -0.00951, -0.10721, 0.12699, -0.0624, 0.09235, 0.03401, -0.1127, -0.04507, -0.09803, 0.02996, 0.10626, -0.20144, -0.04467, -0.03764, 0.06079, 0.059, 0.03244, 0.03185, 0.00938, 0.10621, -0.03109, 0.04977, 0.0075, -0.01141, -0.05901, 0.00533, 0.08338, 0.04615, 0.01047, -0.12612, -0.05023], [-0.0589, 0.13892, -0.01792, -0.06842, -0.00158, -0.04563, -0.03686, -0.08545, 0.09578, 0.07753, -0.00317, -0.14086, 0.01928, -0.09139, -0.03624, 0.03192, -0.07423, 0.0493, 0.00111, 0.0808, -0.14091, -0.1096, 0.0198, -0.03916, -0.11879, -0.0098, -0.06288, 0.15308, -0.00645, -0.0919, -0.0413, -0.1295, -0.10962, 0.06082, -0.07876, -0.12716, -0.05826, -0.05475, 0.16678, -0.04523], [0.01262, 0.03556, -0.00883, -0.02539, 0.03591, 0.21414, -0.00943, -0.08403, -0.03788, -0.02011, -0.03339, -0.12644, 0.06176, 0.1723, 0.00623, -0.05816, -0.04206, -0.04036, 0.01501, -0.00465, -0.05889, 0.01276, -0.09426, -0.14843, -0.12364, -0.19295, -0.01318, -0.0902, 0.05537, 0.08521, 0.04402, 0.0231, -0.02623, -0.04507, -0.10926, -0.1203, -0.0536, 0.04929, -0.11443, -0.09346], [-0.1539, -0.08853, -0.0834, -0.13314, -0.03836, 0.11022, -0.01813, -0.11778, 0.05704, 0.01126, 0.03746, -0.01545, 0.03165, -0.21855, 0.00546, 0.09008, 0.10611, -0.0983, -0.02624, 0.07735, -0.10009, -0.12504, 0.14283, -0.02388, -0.04139, -0.03038, 0.00386, -0.06579, 0.07121, -0.06103, -0.05694, -0.09949, 0.08746, -0.01001, 0.07312, -0.08755, 0.03903, -0.10664, 0.00266, 0.09236], [0.01454, -0.08982, -0.04173, -0.02902, -0.0155, -0.0576, -0.02196, -0.026, 0.12328, 0.10121, -0.02911, -0.08773, -0.00377, 0.14255, 0.14308, -0.02781, -0.09691, -0.11896, 0.08346, 0.13846, -0.03877, -0.12034, -0.01164, 0.10559, -0.03906, 0.07652, -0.00536, -0.07882, 0.03046, 0.02091, -0.01254, -0.06663, 0.00903, -0.02131, 0.06245, 0.08326, -0.02109, -0.02636, 0.15782, -0.07285], [0.1566, 0.04346, -0.0023, 0.13941, -0.02565, 0.02041, 0.03479, -0.02266, -0.07568, 0.04385, -0.03729, -0.00959, 0.01383, -0.15257, 0.06736, -0.00723, -0.16444, -0.16331, 0.03958, -0.0555, -0.05019, 0.06124, -0.13732, 0.04734, 0.16121, -0.11178, 0.15402, -0.06032, 0.0124, 0.05573, 0.01096, -0.01973, -0.00961, 0.00038, 0.08798, 0.13518, -0.01565, 0.09316, -0.03616, -0.1702], [0.00788, 0.02471, 0.09494, -0.10091, -0.03835, 0.05447, -0.03863, 0.09641, 0.12918, 0.07987, -0.06278, -0.05108, 0.0755, 0.14903, -0.0448, 0.02301, -0.14756, 0.00615, -0.04835, -0.19844, -0.08584, 0.15406, -0.09876, -0.08207, -0.04001, -0.04027, 0.04033, 0.09801, -0.06228, 0.07045, -0.07304, -0.05704, 0.02019, 0.0361, 0.03386, -0.13951, -0.00964, 0.1379, -0.00431, 0.24796], [0.13962, 0.038, 0.1487, -0.03309, -0.00078, 0.14999, -0.00466, -0.0757, -0.01254, 0.00302, 0.10053, -0.04795, -0.05018, 0.01554, 0.08475, 0.04481, -0.11692, -0.05359, 0.15777, 0.13157, 0.08293, 0.03306, -0.05264, -0.00698, -0.00022, -0.02924, 0.0415, -0.04634, 0.00083, -0.06864, -0.16911, -0.05658, -0.06201, -0.00266, 0.16353, 0.16395, 0.07246, -0.04715, -0.08781, 0.12838], [-0.03397, -0.03897, -0.00864, -0.00301, 0.16458, 0.04519, -0.00046, -0.01332, 0.05538, -0.04285, -0.02388, -0.00531, -0.01133, 0.08279, -0.03423, -0.03087, 0.07178, -0.02886, 0.01325, -0.1309, 0.12318, 0.00316, 0.0067, 0.02558, 0.04731, -0.05867, -0.1015, -0.05824, 0.00836, -0.08444, 0.0474, 0.06374, -0.00575, 0.01371, -0.07143, -0.11398, -0.01697, 0.08501, -0.11739, -0.04406], [0.069, 0.02088, 0.2213, -0.06062, -0.03014, -0.11665, 0.06554, -0.08919, -0.01642, 0.06854, 0.04368, -0.07584, 0.07032, -0.20486, -0.02753, 0.0841, -0.0851, 0.06313, 0.11842, 0.13086, -0.02011, -0.04243, 0.07029, -0.0948, 0.01606, -0.09326, -0.01302, 0.01413, -0.13701, 0.01692, -0.01543, -0.13892, -0.10161, 0.12743, 0.08149, -0.02181, -0.09589, -0.03962, -0.15776, -0.07322], [0.15568, 0.1588, 0.00051, 0.01353, -0.06696, -0.12481, -0.02839, -0.00859, -0.02587, -0.14045, 0.02458, -0.06238, -0.06187, -0.0169, -0.03689, -0.14059, -0.11898, 0.04878, -0.02195, 0.10226, 0.14151, -0.03725, -0.0313, 0.04294, 0.05804, 0.21201, -0.06236, 0.12214, -0.00144, -0.00555, 0.06281, 0.01675, 0.02118, 0.06993, -0.0574, 0.08804, -0.06036, -0.01563, -0.02457, 0.05068], [-0.11235, 0.06832, -0.03346, 0.02187, 0.01254, 0.0714, -0.07898, 0.0043, 0.05061, -0.04132, -0.06107, 0.08745, 0.1018, 0.00151, -0.02018, -0.15733, -0.07761, -0.0016, 0.04118, -0.14546, 0.00991, -0.01188, -0.00697, -0.04528, -0.12934, 0.06045, 0.14133, -0.03292, -0.05875, 0.05339, 0.03719, 0.01228, -0.03939, 0.0354, 0.02617, -0.0288, -0.00701, 0.01781, 0.09645, -0.08749], [0.05027, 0.03929, -0.00169, 0.08861, 0.05756, 0.15858, -0.02953, -0.08955, 0.02713, -0.14883, -0.12263, -0.07194, 0.05529, -0.13196, 0.08373, -0.08739, -0.0036, -0.08589, 0.00072, -0.05466, 0.00608, -0.03047, 0.09042, -0.06194, -0.03492, -0.01662, 0.00668, -0.09607, 0.08519, -0.0041, -0.0495, -0.11051, -0.06026, 0.06269, -0.06969, -0.04344, 0.0475, -0.09947, -0.11229, -0.09648]], "b": [0.0094, 0.02198, 0.01403, 0.04401, -0.00407, 0.08314, -0.01887, -0.01656, 0.00189, -0.0134, 0.02599, 0.03493, 0.05407, 0.06745, 0.04904, -0.0285, 0.01005, 0.02208, 0.00252, -0.0039, 0.05855, 0.01869, -0.01135, 0.00831, -0.00395, 0.00093, -0.00256, -0.0068, -0.01886, 0.00618, -0.00593, -0.0263, 0.05203, -0.01391, -0.00473, 0.01571, 0.02676, -0.01259, 0.05668, 0.0229]}, {"W": [[0.37934, -0.09134, 0.14926, 0.18508, -0.16765, -0.22933, 0.33464, -0.15553, 0.46348, 0.13413, 0.09675, 0.16886, 0.19669, 0.43466, 0.33139, 0.44494, 0.20319, -0.12009, 0.0375, -0.00973, -0.10116, -0.01294, -0.31689, 0.06763], [0.59452, 0.11594, 0.02847, 0.06865, 0.11799, 0.38783, 0.09675, 0.15215, -0.27196, 0.18633, 0.23866, -0.02877, -0.11837, -0.13462, 0.42034, -0.08893, 0.11037, -0.06339, -0.46894, -0.02859, 0.32996, -0.03948, -0.07957, -0.09248], [-0.33464, -0.26569, -0.54407, -0.04298, 0.23562, 0.15506, 0.27547, -0.12011, -0.01795, 0.01983, -0.13373, -0.1174, 0.11473, 0.17322, 0.00244, 0.0281, 0.37405, -0.24846, 0.01866, 0.02033, -0.61048, -0.37066, -0.06751, 0.00659], [0.2962, -0.41437, 0.44385, -0.43329, 0.25823, -0.09731, 0.23627, -0.01484, 0.14116, 0.19401, 0.46694, -0.09862, 0.25032, 0.08883, -0.1366, 0.05036, 0.35206, 0.22974, -0.27127, -0.37656, 0.08011, -0.09007, -0.11355, 0.096], [-0.20281, -0.0068, -0.41176, -0.30788, 0.21051, 0.0414, 0.11321, -0.1828, -0.39937, 0.04839, -0.25614, -0.21744, 0.02522, 0.43131, -0.27315, -0.09476, 0.44918, 0.31648, 0.11653, 0.1939, 0.26406, -0.25842, -0.50352, -0.32246], [0.19489, 0.05284, 0.0958, 0.10736, 0.21171, 0.19659, -0.12217, 0.01469, 0.12536, -0.07174, -0.11819, 0.09532, 0.47809, 0.29697, -0.0517, 0.17474, 0.30754, 0.40781, 0.13444, -0.09016, 0.21692, -0.0454, -0.15451, -0.17895], [-0.14484, -0.1764, 0.08658, -0.15386, -0.01197, -0.24732, 0.00769, -0.04553, 0.05021, -0.57928, 0.41147, 0.27839, 0.3333, 0.0281, 0.08726, 0.17656, -0.1957, 0.08845, 0.3243, -0.3003, 0.26361, 0.1916, 0.33967, -0.31821], [-0.1563, 0.1514, -0.00565, 0.06813, -0.16914, 0.1418, 0.58303, -0.38292, -0.42863, 0.43951, 0.14417, 0.28434, -0.2875, 0.24555, -0.18747, 0.02338, 0.23897, -0.122, 0.03986, 0.09251, -0.17555, -0.06727, 0.11815, -0.33226], [0.03484, 0.02147, 0.30611, 0.19846, -0.10895, 0.18905, 0.61043, -0.00397, 0.11036, -0.26763, 0.0725, 0.19239, -0.41649, 0.23801, -0.13436, -0.12044, 0.38299, -0.31142, 0.17849, -0.34181, 0.11059, 0.40847, -0.09667, 0.13984], [0.11501, -0.01351, -0.16589, -0.01103, -0.01037, 0.28359, -0.18654, -0.06855, 0.27467, -0.00699, 0.34333, 0.26301, 0.0633, 0.04854, 0.35419, 0.26908, -0.05943, -0.31767, 0.34065, 0.09153, -0.07149, 0.18389, 0.01122, 0.3181], [-0.1456, -0.14264, -0.10808, -0.15663, -0.04731, 0.26144, 0.18764, -0.12587, 0.01688, 0.2166, 0.31429, -0.34323, 0.3348, 0.18282, 0.43075, 0.22945, -0.24088, -0.25663, -0.00705, 0.23005, 0.14704, 0.22842, -0.57873, -0.3044], [-0.28481, -0.24624, -0.24925, 0.03808, -0.14447, 0.02977, 0.25342, -0.05883, 0.38346, -0.27205, 0.13388, -0.06428, 0.3477, -0.13385, 0.04145, -0.09899, 0.37139, 0.08299, -0.2182, -0.30441, 0.21567, -0.13059, 0.40421, -0.28343], [0.16534, -0.00459, 0.23331, -0.06299, -0.16152, -0.37123, -0.24642, -0.03277, -0.00387, -0.03379, 0.33642, -0.21113, -0.0001, 0.28972, -0.07849, 0.1387, 0.08218, 0.42239, 0.28895, 0.14543, 0.27137, -0.35432, 0.30121, 0.44901], [-0.03854, -0.00673, 0.15526, 0.47557, 0.15117, 0.05358, -0.40627, 0.02381, -0.1401, -0.04414, 0.15699, 0.0936, 0.23751, 0.06936, -0.26045, 0.06536, -0.22701, 0.01647, 0.2172, 0.50371, 0.16263, -0.34982, -0.01139, -0.31685], [-0.31324, -0.13739, -0.14963, -0.03434, -0.04662, -0.05117, 0.52784, 0.07535, -0.2821, 0.14366, 0.24201, 0.05897, 0.14498, -0.06513, 0.20239, -0.49549, -0.37787, -0.09791, -0.05034, 0.07776, 0.55913, -0.09308, -0.26872, 0.14542], [-0.04886, -0.38722, 0.00585, 0.05493, -0.30432, -0.10341, 0.29478, -0.00412, -0.21142, -0.08452, -0.38199, 0.12479, 0.14208, 0.39952, -0.13486, 0.06738, -0.12451, 0.13061, 0.13444, -0.3001, 0.25941, 0.15165, -0.21399, 0.37896], [0.33232, -0.3094, -0.15193, -0.15912, -0.30754, -0.08697, -0.58406, -0.19366, 0.06809, -0.2861, 0.22234, 0.12258, 0.18698, -0.28594, 0.20002, -0.42505, 0.33336, 0.24379, -0.24622, 0.26252, 0.15744, 0.11745, -0.22718, -0.2157], [0.09687, 0.07724, -0.15205, 0.04757, 0.19091, -0.00863, -0.17014, 0.54523, -0.33647, -0.01714, 0.09587, -0.10098, -0.05149, 0.06242, -0.02205, 0.23744, -0.3591, -0.13468, -0.20981, 0.21306, -0.06692, 0.27076, 0.13734, 0.30465], [-0.00424, 0.33639, 0.00823, -0.17589, -0.48091, -0.45286, 0.15858, 0.23214, -0.01507, -0.22386, 0.34459, 0.25388, -0.36402, 0.10297, 0.09208, -0.18681, 0.15977, -0.21424, 0.34196, -0.03409, -0.20223, -0.19124, 0.28638, -0.05792], [0.22223, 0.18996, -0.06118, -0.4141, 0.39716, 0.03818, 0.42623, 0.05998, 0.19912, -0.31009, -0.23597, 0.2664, 0.08003, 0.20919, -0.1004, 0.09071, -0.10752, -0.2714, 0.06376, 0.17973, -0.09542, 0.22577, -0.03384, 0.06541], [0.07594, 0.13015, 0.31635, -0.21034, 0.09403, 0.57966, 0.13279, 0.03882, 0.65471, 0.0908, 0.03059, 0.07963, 0.37231, -0.02433, -0.19767, 0.23867, -0.51986, 0.09786, 0.16135, 0.2613, 0.27575, 0.16795, -0.05453, 0.35164], [0.0866, -0.22844, 0.25367, 0.22254, 0.28128, -0.18783, -0.07561, -0.03187, 0.28801, 0.12469, 0.33723, -0.15227, -0.2095, -0.25715, -0.05831, -0.31285, -0.18992, 0.13822, 0.13514, -0.10492, -0.2182, -0.06761, -0.14253, 0.3462], [0.00552, 0.13634, -0.22056, 0.22612, -0.12157, 0.16511, 0.12105, -0.09285, -0.25963, 0.15516, -0.06094, 0.17388, 0.3063, -0.06392, -0.24596, -0.21541, 0.23602, 0.19815, -0.14852, 0.01029, -0.26303, -0.0644, -0.02366, 0.01556], [-0.10315, -0.22688, -0.01009, -0.37904, 0.03871, 0.01072, 0.15376, -0.30251, -0.02698, -0.2967, -0.0277, -0.16646, -0.25344, 0.06949, 0.66292, 0.00416, 0.21347, 0.40769, -0.07716, 0.12981, -0.11109, 0.06431, 0.12331, 0.21053], [0.03681, -0.02622, -0.23914, 0.32792, -0.02908, -0.01892, -0.15193, 0.02638, 0.20979, -0.06213, -0.00655, 0.03524, 0.13792, -0.1934, 0.3321, 0.1986, 0.09485, -0.14939, -0.26133, -0.18889, -0.1733, 0.37464, 0.06761, -0.2183], [-0.02521, 0.24479, 0.04028, 0.10839, -0.13088, -0.07236, -0.06204, 0.29477, -0.11984, -0.1543, -0.18223, -0.1878, -0.32707, 0.31291, 0.16325, 0.18789, 0.12249, -0.11602, 0.11241, -0.4602, -0.09771, 0.23539, -0.38808, -0.43144], [0.11679, 0.06673, -0.20816, 0.21272, -0.06791, -0.25883, 0.18318, 0.44118, -0.15781, -0.27009, 0.03976, 0.23659, -0.04531, 0.24805, 0.03822, -0.21045, 0.10329, -0.15876, -0.04326, -0.152, 0.3387, 0.12918, -0.14323, -0.14917], [0.09763, -0.0996, 0.31362, -0.02113, -0.12694, 0.09889, 0.12257, -0.01395, -0.3179, -0.03063, 0.2081, 0.25714, 0.14351, 0.14605, -0.17637, 0.07157, -0.12192, -0.30508, 0.43411, 0.18206, 0.15777, 0.23305, 0.23458, -0.04566], [0.0966, 0.0234, 0.29248, 0.25006, -0.23513, -0.18932, 0.07118, -0.00024, 0.06571, 0.22005, -0.18805, -0.08601, 0.07605, 0.21828, -0.31468, 0.04789, -0.013, 0.23359, 0.25216, -0.09224, 0.13529, -0.26547, -0.18577, -0.25269], [0.01972, 0.34107, -0.02538, -0.19737, 0.02132, 0.19138, 0.15732, -0.24962, 0.02011, 0.04679, -0.12609, 0.24516, -0.12528, -0.18728, -0.33755, -0.07093, -0.27251, 0.34488, 0.05319, 0.0966, 0.09892, -0.05233, 0.31929, 0.15402], [-0.05743, -0.23971, 0.06164, 0.13988, 0.09466, 0.2716, 0.25578, 0.54606, -0.31358, 0.2059, 0.02896, -0.13754, -0.05673, 0.06504, -0.1775, -0.24711, -0.05774, -0.2209, -0.04407, 0.51129, -0.07716, 0.18403, -0.03443, -0.07365], [-0.10857, 0.37523, 0.14374, 0.07817, -0.3425, 0.16859, 0.31319, -0.0138, 0.10984, -0.38878, -0.13042, 0.09335, 0.08997, -0.03002, -0.01627, -0.09976, 0.26254, 0.19322, 0.03832, 0.00907, 0.15111, -0.21872, -0.57081, 0.23359], [-0.09629, -0.14571, -0.03275, -0.04293, 0.25599, -0.13388, 0.06973, -0.18571, -0.0273, 0.07155, -0.16326, -0.0568, -0.00778, 0.15053, -0.09118, -0.01872, 0.02594, 0.25868, -0.15395, 0.15132, 0.26466, 0.04247, 0.24023, 0.04544], [-0.04864, 0.07284, 0.0876, 0.0761, 0.2537, 0.1469, 0.27194, 0.16249, -0.1521, -0.28047, -0.23521, -0.18766, 0.06805, 0.0264, -0.09365, 0.13669, 0.11822, -0.17487, -0.08079, 0.00937, 0.13226, 0.13634, -0.3104, 0.04422], [-0.20972, 0.2033, 0.33828, 0.0374, -0.23913, 0.30422, 0.3, 0.28587, 0.20868, 0.07186, -0.10446, 0.04911, -0.66062, -0.49058, -0.04134, -0.24615, -0.28965, 0.32616, 0.19933, -0.10279, 0.5292, 0.15812, -0.56795, 0.18395], [0.27538, 0.30376, -0.24503, -0.50461, 0.19479, 0.13657, 0.03701, 0.15895, 0.25207, -0.12097, 0.03221, 0.10457, -0.26312, -0.13837, 0.10262, 0.00598, 0.03967, -0.17415, 0.03738, -0.17124, -0.21822, 0.29416, 0.20814, 0.04332], [0.44224, 0.08947, -0.24823, -0.19506, -0.09511, -0.05014, -0.47141, 0.02949, -0.29692, 0.01911, -0.16924, -0.02976, 0.28967, -0.08801, -0.01966, -0.0494, -0.20701, -0.37806, 0.01307, 0.04509, 0.20741, 0.09037, 0.22736, -0.00244], [-0.41413, 0.15769, -0.22766, -0.05953, -0.12284, -0.12907, -0.09631, -0.36305, 0.03365, -0.11869, 0.29252, -0.07013, 0.00239, 0.54269, 0.23413, -0.03214, -0.18673, 0.02103, -0.17403, -0.20237, -0.10466, 0.14701, -0.17687, 0.46889], [0.121, 0.18077, -0.24633, 0.17425, 0.06834, 0.12742, -0.23347, -0.04851, -0.05562, 0.24226, -0.54866, -0.14331, 0.05915, -0.35968, 0.06983, -0.14267, -0.15023, -0.07505, 0.16009, 0.17311, 0.44838, 0.203, 0.10796, -0.13332], [-0.36315, -0.15399, -0.24537, 0.12209, -0.2393, 0.10325, -0.10649, 0.19981, 0.06206, 0.2006, -0.49378, -0.13375, -0.13385, -0.10794, 0.30785, 0.43009, -0.23768, -0.00862, 0.27769, -0.07733, 0.33525, -0.24397, -0.00202, -0.00863]], "b": [-0.00745, -0.00022, 0.04554, -0.02542, 0.04329, 0.05653, -0.03551, -0.03185, 0.02968, 0.02289, 0.02387, -0.0261, 0.06307, -0.02595, 0.0177, 0.00608, 0.04432, 0.0748, 0.00528, 0.04636, 0.06512, 0.00768, -0.03143, -0.01921]}, {"W": [[-0.28501, 0.43165, 0.1183, -0.34864], [0.03059, -0.29726, 0.01577, 0.6447], [0.02793, -0.03956, 0.16364, -0.07429], [0.29383, 0.1735, -0.31644, 0.09222], [-0.00914, 0.36518, 0.22948, -0.04873], [-0.15488, -0.18087, 0.01065, 0.27107], [0.28917, 0.68943, -0.21222, 0.305], [0.21525, 0.18578, -0.52807, 0.23541], [0.12764, -0.48367, 0.28134, -0.12321], [0.03935, 0.29344, 0.35371, 0.12276], [-0.47272, 0.00158, 0.32365, -0.5713], [-0.22825, 0.31202, -0.01176, 0.11847], [0.16733, -0.32309, 0.01318, 0.19711], [0.37499, -0.00667, -0.35179, -0.16491], [-0.05369, -0.41281, 1.19025, -0.14618], [0.10939, -0.05225, -0.11258, -0.03688], [0.5225, -0.23277, -0.06739, 0.02337], [0.00789, -0.40079, -0.1075, -0.54587], [0.36316, -0.30779, -0.09192, 0.23399], [-0.29801, -0.01833, 0.80381, 0.10911], [-0.19572, -0.29671, 0.20809, 0.41317], [-0.59609, 0.67396, -0.023, -0.21105], [0.07998, 0.18165, -0.345, -0.34085], [-0.2844, 0.53338, 0.14719, -0.16768]], "b": [-0.04006, -0.0419, 0.05019, 0.02415]}], "input_dim": 353, "output_dim": 4}, "theoretical_affinity_note": "J-POP / アニソン・ボカロ are NOT in the training labels. genre_model.js returns them only as a separate heuristic harmony-affinity reference score (not a trained probability).", "metrics": {"cv": {"nb": {"acc": 0.7998, "macro_f1": 0.7913, "per_class_f1": {"jazz": 0.9485, "folk": 0.86, "pop": 0.6902, "rock": 0.6667}, "per_class_precision": {"jazz": 0.9787, "folk": 0.8703, "pop": 0.7782, "rock": 0.5643}, "per_class_recall": {"jazz": 0.92, "folk": 0.85, "pop": 0.62, "rock": 0.8144}, "confusion_matrix": [[276, 3, 20, 1], [1, 255, 7, 37], [5, 25, 186, 84], [0, 10, 26, 158]], "ece": 0.1944}, "logreg": {"acc": 0.7952, "macro_f1": 0.7798, "per_class_f1": {"jazz": 0.9481, "folk": 0.859, "pop": 0.6907, "rock": 0.6216}, "per_class_precision": {"jazz": 0.9529, "folk": 0.8452, "pop": 0.7128, "rock": 0.6049}, "per_class_recall": {"jazz": 0.9433, "folk": 0.8733, "pop": 0.67, "rock": 0.6392}, "confusion_matrix": [[283, 5, 8, 4], [2, 262, 20, 16], [10, 28, 201, 61], [2, 15, 53, 124]], "ece": 0.1281}, "mlp": {"acc": 0.8099, "macro_f1": 0.7913, "per_class_f1": {"jazz": 0.9632, "folk": 0.8764, "pop": 0.72, "rock": 0.6057}, "per_class_precision": {"jazz": 0.9664, "folk": 0.8664, "pop": 0.72, "rock": 0.6138}, "per_class_recall": {"jazz": 0.96, "folk": 0.8867, "pop": 0.72, "rock": 0.5979}, "confusion_matrix": [[288, 3, 7, 2], [2, 266, 17, 15], [7, 21, 216, 56], [1, 17, 60, 116]], "ece": 0.1434}}, "folds": [{"fold": 0, "n_val": 219, "vocab_size": 320, "mlp_best_epoch": 90, "nb_acc": 0.79, "logreg_acc": 0.7945, "mlp_acc": 0.8082}, {"fold": 1, "n_val": 219, "vocab_size": 320, "mlp_best_epoch": 90, "nb_acc": 0.8128, "logreg_acc": 0.8311, "mlp_acc": 0.8265}, {"fold": 2, "n_val": 219, "vocab_size": 320, "mlp_best_epoch": 90, "nb_acc": 0.7808, "logreg_acc": 0.7854, "mlp_acc": 0.7991}, {"fold": 3, "n_val": 219, "vocab_size": 320, "mlp_best_epoch": 90, "nb_acc": 0.7854, "logreg_acc": 0.7763, "mlp_acc": 0.7991}, {"fold": 4, "n_val": 218, "vocab_size": 320, "mlp_best_epoch": 90, "nb_acc": 0.8303, "logreg_acc": 0.789, "mlp_acc": 0.8165}], "vocab_size": 320, "final_val_acc": 0.8291, "final_val_macro_f1": 0.8175, "final_val_ece": 0.0898, "final_best_epoch": 11, "n_songs": 1094, "n_train_final": 936, "n_val_final": 158}}; })(typeof globalThis !== "undefined" ? globalThis : this);


/* -----------------------------------------------------------------------
   >>> work/chord-models/genre_model.js
   ----------------------------------------------------------------------- */
/* =========================================================================
   Chord Drill Studio — models/genre_model.js
   Pure-JS inference for the scratch-trained genre classifier (Model 2).
   - 33 symbolic harmony features + Roman-numeral 1/2/3-gram TF-IDF (V=320)
   - 2-layer MLP exported from train_genre_model.py (float weights rounded to 5 dp)
   - feature attribution (first-order) + detected progression patterns
   - theoretical affinity score for J-POP / アニソン・ボカロ is kept SEPARATE
     from the trained classifier probabilities (no labelled training data -> not trained)
   Works in browsers (window.GenreModel) and CommonJS (module.exports).
   ========================================================================= */
(function (root, factory) {
  var api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.GenreModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  var VERSION = '1.0.0';
  function parser() {
    if (root && root.ChordNotationParser) return root.ChordNotationParser;
    if (typeof require === 'function') { try { return require('./notation_parser.js'); } catch (e) {} }
    return null;
  }
  function analyzer() {
    if (root && root.ChordAnalyzerModel) return root.ChordAnalyzerModel;
    if (typeof require === 'function') { try { return require('./analyzer.js'); } catch (e) {} }
    return null;
  }
  var W = null;
  function setWeights(w) { W = w; }
  function loadWeights() {
    if (W) return W;
    if (root && root.GENRE_MODEL_WEIGHTS) { W = root.GENRE_MODEL_WEIGHTS; return W; }
    if (typeof require === 'function') {
      try { W = require('./genre_model_weights.json'); return W; } catch (e) {}
    }
    return null;
  }
  function isLoaded() { return !!loadWeights(); }

  var NUMERIC_NAMES = [
    'seventh_rate', 'maj7_rate', 'min7_rate', 'dom7_rate', 'm7b5_rate', 'dim_rate', 'dim7_rate',
    'aug_rate', 'tension_rate', 'triad_rate', 'sus4_rate', 'sus2_rate', 'add9_rate',
    'non_diatonic_rate', 'modulations_per_100', 'ii_v_i_rate', 'slash_rate', 'minor_chord_rate',
    'major_chord_rate', 'avg_chord_density', 'unique_chord_ratio', 'dom7_to_I_rate',
    'blues_score', 'outou_score', 'komuro_score', 'marusa_score', 'canon_score', 'pop_punk_score',
    'reverse_cycle_score', 'cliche_score', 'avg_tensions_per_chord', 'avg_bass_motion_norm',
    'chord_count_norm'
  ];
  var TRIAD_SUFFIXES = ['', 'm', 'dim', 'aug', 'sus2', 'sus4', '5'];
  var SUS4_SUFFIXES = ['sus4', '7sus4', '9sus4', '13sus4'];
  var ADD9_SUFFIXES = ['add9', 'madd9', 'add11', 'add13', '69', 'm69'];
  var MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];
  var MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10];

  function isNoC(c) { return !c || c.isNoChord || c.rootPc == null; }
  function famOf(c) { return (c.quality && c.quality.family) ? c.quality.family : 'maj'; }
  function qTensions(c) { return (c.quality && c.quality.tensions) ? c.quality.tensions : []; }
  function inList(arr, v) { return arr.indexOf(v) >= 0; }

  function extractNumeric(chords, tonic, mode, patterns, modulationCount, sectionCount) {
    var real = chords.filter(function (c) { return !isNoC(c); });
    var n = real.length;
    var out = new Array(NUMERIC_NAMES.length).fill(0);
    if (n === 0) return out;
    var cnt = { seventh: 0, maj7: 0, min7: 0, dom7: 0, m7b5: 0, dim: 0, dim7: 0, aug: 0, tension: 0,
      triad: 0, sus4: 0, sus2: 0, add9: 0, nondiat: 0, slash: 0, minchord: 0, majchord: 0, tensions_sum: 0 };
    var scale = mode === 'major' ? MAJOR_SCALE : MINOR_SCALE;
    for (var i = 0; i < n; i++) {
      var c = real[i], q = c.quality || {}, fam = famOf(c), sfx = c.suffix;
      if (q.isSeventh) cnt.seventh++;
      if (fam === 'maj7') cnt.maj7++;
      if (fam === 'min7') cnt.min7++;
      if (fam === 'dom7') cnt.dom7++;
      if (fam === 'm7b5') cnt.m7b5++;
      if (fam === 'dim' || fam === 'dim7') cnt.dim++;
      if (fam === 'dim7') cnt.dim7++;
      if (fam === 'aug') cnt.aug++;
      if (q.isTension) cnt.tension++;
      if (inList(TRIAD_SUFFIXES, sfx)) cnt.triad++;
      if (inList(SUS4_SUFFIXES, sfx)) cnt.sus4++;
      if (sfx === 'sus2') cnt.sus2++;
      if (inList(ADD9_SUFFIXES, sfx)) cnt.add9++;
      if (!inList(scale, ((c.rootPc - tonic) % 12 + 12) % 12)) cnt.nondiat++;
      if (c.slash) cnt.slash++;
      if (fam === 'min' || fam === 'min7' || fam === 'minmaj7') cnt.minchord++;
      if (fam === 'maj' || fam === 'maj7') cnt.majchord++;
      cnt.tensions_sum += qTensions(c).length;
    }
    var motionSum = 0;
    for (var k = 1; k < n; k++) {
      var d = Math.abs(real[k].bassPc - real[k - 1].bassPc);
      d = Math.min(d, 12 - d);
      motionSum += d;
    }
    var avgBassMotion = n > 1 ? motionSum / (n - 1) : 0;
    var dom7Den = 0, dom7Num = 0;
    for (var k2 = 0; k2 < n - 1; k2++) {
      var c2 = real[k2];
      if (famOf(c2) === 'dom7' && c2.quality && c2.quality.seventh === 'dom7') {
        dom7Den++;
        if (((c2.rootPc - 5) % 12 + 12) % 12 === real[k2 + 1].rootPc) dom7Num++;
      }
    }
    var pc = { outou: 0, komuro: 0, marusa: 0, canon: 0, pop_punk: 0, reverse: 0, cliche: 0, blues: 0, iivi: 0 };
    (patterns || []).forEach(function (p) {
      var nm = p.name || '';
      if (nm.indexOf('王道') === 0) pc.outou++;
      else if (nm.indexOf('小室') === 0) pc.komuro++;
      else if (nm.indexOf('丸サ') === 0) pc.marusa++;
      else if (nm.indexOf('カノン') === 0) pc.canon++;
      else if (nm.indexOf('pop-punk') === 0) pc.pop_punk++;
      else if (nm.indexOf('逆循環') === 0) pc.reverse++;
      else if (nm.indexOf('クリシェ') === 0) pc.cliche++;
      else if (nm.indexOf('ブルース') === 0) pc.blues += nm.indexOf('簡易') >= 0 ? 0.5 : 1.0;
      else if (nm.indexOf('II-V-I') === 0) pc.iivi++;
    });
    var uniq = {};
    real.forEach(function (c) { uniq[c.canonical] = 1; });
    var u = Object.keys(uniq).length;
    var mods = Math.max(0, modulationCount || 0);
    var v = [
      cnt.seventh / n, cnt.maj7 / n, cnt.min7 / n, cnt.dom7 / n, cnt.m7b5 / n, cnt.dim / n, cnt.dim7 / n,
      cnt.aug / n, cnt.tension / n, cnt.triad / n, cnt.sus4 / n, cnt.sus2 / n, cnt.add9 / n,
      cnt.nondiat / n, mods * 100.0 / n, pc.iivi * 3.0 / n, cnt.slash / n, cnt.minchord / n,
      cnt.majchord / n, n / Math.max(1, sectionCount), u / n, dom7Den > 0 ? dom7Num / dom7Den : 0.0,
      pc.blues * 12.0 / n, pc.outou * 4.0 / n, pc.komuro * 4.0 / n, pc.marusa * 4.0 / n, pc.canon * 8.0 / n,
      pc.pop_punk * 4.0 / n, pc.reverse * 4.0 / n, pc.cliche * 4.0 / n, cnt.tensions_sum / n,
      Math.min(1.0, avgBassMotion / 6.0), Math.min(1.0, n / 64.0)
    ];
    return v;
  }

  function romanTokens(chords, tonic, mode) {
    var A = analyzer();
    var toks = [];
    chords.forEach(function (c) { if (!isNoC(c)) toks.push(A.romanFor(c, tonic, mode)); });
    return toks;
  }
  function ngramCounts(chords, tonic, mode) {
    var toks = romanTokens(chords, tonic, mode);
    var cnt = {};
    for (var n = 1; n <= 3; n++) {
      for (var i = 0; i <= toks.length - n; i++) {
        var key = toks.slice(i, i + n).join('>');
        cnt[key] = (cnt[key] || 0) + 1;
      }
    }
    return cnt;
  }

  function prepareInput(input) {
    var P = parser(), A = analyzer();
    var chords, sectionCount = 1, explicitChart = null;
    if (typeof input === 'string') {
      explicitChart = P.parseChart(input);
      chords = explicitChart.chords;
      sectionCount = Math.max(1, explicitChart.sections.length);
    } else if (Array.isArray(input)) {
      chords = (input.length && typeof input[0] === 'string') ? P.parseChordList(input).chords : input;
    } else if (input && Array.isArray(input.chords)) {
      chords = input.chords;
      if (input.sections && input.sections.length) sectionCount = Math.max(1, input.sections.length);
    } else chords = [];
    return { chords: chords, sectionCount: sectionCount, chart: explicitChart };
  }

  /** Extract full feature vector (numeric 33 + TF-IDF V) exactly as in Python. */
  function extractFeatures(input, opts) {
    opts = opts || {};
    var w = loadWeights();
    if (!w) throw new Error('genre weights not loaded');
    var A = analyzer(), P = parser();
    var prep = prepareInput(input);
    var chords = prep.chords;
    var key = opts.key || null;
    var tonic, mode;
    if (key && key.tonic != null) { tonic = key.tonic; mode = key.mode || 'major'; }
    else if (opts.tonic != null) { tonic = opts.tonic; mode = opts.mode || 'major'; }
    else {
      // explicit modulation chart: use first declared key when present (matches analyzer.analyze)
      if (prep.chart && prep.chart.modulations && prep.chart.modulations.length) {
        tonic = prep.chart.modulations[0].from.tonic; mode = prep.chart.modulations[0].from.mode;
      } else {
        var k = A.estimateKey(chords); tonic = k.tonic; mode = k.mode;
      }
    }
    var patterns = A.detectPatterns(chords, tonic, mode);
    var segs = A.detectModulations(chords);
    var modulationCount = (prep.chart && prep.chart.modulations && prep.chart.modulations.length)
      ? prep.chart.modulations.length : Math.max(0, segs.length - 1);
    var numeric = extractNumeric(chords, tonic, mode, patterns, modulationCount, prep.sectionCount);
    var counts = ngramCounts(chords, tonic, mode);
    var vocab = w.ngram_vocab, idf = w.ngram_idf;
    var tfidf = new Array(vocab.length);
    for (var i = 0; i < vocab.length; i++) {
      var c = counts[vocab[i]] || 0;
      tfidf[i] = c > 0 ? (1.0 + Math.log(c)) * idf[i] : 0;
    }
    var names = NUMERIC_NAMES.map(function (n) { return n; }).concat(vocab.map(function (t) { return 'roman_ngram:' + t; }));
    return { numeric: numeric, tfidf: tfidf, full: numeric.concat(tfidf), names: names, key: { tonic: tonic, mode: mode },
      patterns: patterns, modulationCount: modulationCount, sectionCount: prep.sectionCount, chords: chords, counts: counts };
  }

  function forwardWithActs(mlp, x) {
    var acts = [x], a = x;
    for (var li = 0; li < mlp.layers.length; li++) {
      var Wl = mlp.layers[li].W, b = mlp.layers[li].b;
      var out = new Array(b.length).fill(0);
      for (var r = 0; r < Wl.length; r++) {
        var ar = a[r];
        if (ar === 0) continue;
        var Wr = Wl[r];
        for (var c = 0; c < b.length; c++) out[c] += ar * Wr[c];
      }
      for (var c2 = 0; c2 < b.length; c2++) out[c2] += b[c2];
      if (li < mlp.layers.length - 1) {
        if (mlp.activation === 'relu') { for (var k = 0; k < out.length; k++) if (out[k] < 0) out[k] = 0; }
        else if (mlp.activation === 'tanh') { for (var k2 = 0; k2 < out.length; k2++) out[k2] = Math.tanh(out[k2]); }
      }
      acts.push(out); a = out;
    }
    return { logits: acts[acts.length - 1], acts: acts };
  }
  function standardize(x, mean, std) {
    var out = new Array(x.length);
    for (var i = 0; i < x.length; i++) out[i] = (x[i] - mean[i]) / std[i];
    return out;
  }
  function softmax(z) {
    var mx = -Infinity, i;
    for (i = 0; i < z.length; i++) if (z[i] > mx) mx = z[i];
    var s = 0, e = new Array(z.length);
    for (i = 0; i < z.length; i++) { e[i] = Math.exp(z[i] - mx); s += e[i]; }
    for (i = 0; i < z.length; i++) e[i] /= s;
    return e;
  }
  function entropy(p) {
    var h = 0;
    for (var i = 0; i < p.length; i++) if (p[i] > 1e-12) h -= p[i] * Math.log(p[i]);
    return h;
  }

  function probsFromFull(full) {
    var w = loadWeights();
    if (!w) throw new Error('genre weights not loaded');
    var x = standardize(full, w.mlp.mean, w.mlp.std);
    var fw = forwardWithActs(w.mlp, x);
    var probs = softmax(fw.logits);
    return { probs: probs, logits: fw.logits, xStd: x, acts: fw.acts };
  }
  function predictFromFeatures(full) {
    var w = loadWeights();
    var r = probsFromFull(full);
    var out = {};
    w.trained_classes.forEach(function (c, i) { out[c] = r.probs[i]; });
    var best = 0;
    for (var i = 1; i < r.probs.length; i++) if (r.probs[i] > r.probs[best]) best = i;
    return { probabilities: out, top: { genre: w.trained_classes[best], prob: r.probs[best] }, probs: r.probs };
  }

  function attribute(full, xStd, acts, topClass) {
    var w = loadWeights();
    var mlp = w.mlp, L = mlp.layers.length;
    var delta = new Array(mlp.layers[L - 1].b.length).fill(0);
    delta[topClass] = 1;
    for (var li = L - 1; li >= 1; li--) {
      var Wl = mlp.layers[li].W;
      var prevLen = Wl.length;
      var dprev = new Array(prevLen).fill(0);
      for (var r = 0; r < prevLen; r++) {
        var Wr = Wl[r], s = 0;
        for (var c = 0; c < delta.length; c++) s += Wr[c] * delta[c];
        dprev[r] = (acts[li][r] > 0) ? s : 0;
      }
      delta = dprev;
    }
    var W0 = mlp.layers[0].W, nIn = W0.length;
    var grad = new Array(nIn).fill(0);
    for (var r2 = 0; r2 < nIn; r2++) {
      var W0r = W0[r2], s2 = 0;
      for (var c2 = 0; c2 < delta.length; c2++) s2 += W0r[c2] * delta[c2];
      grad[r2] = s2;
    }
    var contrib = [];
    for (var f = 0; f < nIn; f++) {
      var val = xStd[f] * grad[f];
      if (Math.abs(val) > 1e-12) contrib.push({ index: f, contribution: val, x_std: xStd[f] });
    }
    contrib.sort(function (a, b) { return Math.abs(b.contribution) - Math.abs(a.contribution); });
    return contrib.slice(0, 10).map(function (c) {
      return { feature: w.numeric_features && c.index < w.numeric_features.length ? w.numeric_features[c.index] : w.numeric_features.concat(w.ngram_vocab)[c.index],
        contribution: Math.round(c.contribution * 1000) / 1000, value_std: Math.round(c.x_std * 1000) / 1000 };
    });
  }

  /* ---------------- theoretical affinity (NOT trained: J-POP / anison-vocaloid) */
  function theoreticalAffinity(features, patterns) {
    var num = features.numeric, nReal = features.chords.filter(function (c) { return !isNoC(c); }).length;
    var pc = { outou: 0, komuro: 0, marusa: 0, canon: 0, popPunk: 0, cliche: 0, reverse: 0, blues: 0, iivi: 0 };
    (patterns || []).forEach(function (p) {
      var nm = p.name || '';
      if (nm.indexOf('王道') === 0) pc.outou++;
      else if (nm.indexOf('小室') === 0) pc.komuro++;
      else if (nm.indexOf('丸サ') === 0) pc.marusa++;
      else if (nm.indexOf('カノン') === 0) pc.canon++;
      else if (nm.indexOf('pop-punk') === 0) pc.popPunk++;
      else if (nm.indexOf('クリシェ') === 0) pc.cliche++;
      else if (nm.indexOf('逆循環') === 0) pc.reverse++;
      else if (nm.indexOf('ブルース') === 0) pc.blues += (nm.indexOf('簡易') >= 0 ? 0.5 : 1.0);
      else if (nm.indexOf('II-V-I') === 0) pc.iivi++;
    });
    var n = Math.max(1, nReal);
    var coreRate = (pc.outou * 1.0 + pc.komuro * 0.85 + pc.marusa * 0.9 + pc.canon * 0.5 +
      pc.cliche * 0.35 + pc.popPunk * 0.45 + pc.reverse * 0.3) * 4 / n;
    var seventh_rate = num[0], tension_rate = num[8], sus4_rate = num[10], add9_rate = num[12];
    var non_diatonic_rate = num[13], modulations_per_100 = num[14], minor_chord_rate = num[17];
    var avg_chord_density = num[19], chord_count_norm = num[32];
    function clamp01(x) { return Math.max(0, Math.min(1, x)); }
    var popLike = 0.45 * clamp01(coreRate * 1.4) + 0.2 * clamp01(1 - non_diatonic_rate) +
      0.15 * clamp01(minor_chord_rate * 2) +
      0.1 * clamp01(seventh_rate * 1.5 + sus4_rate * 2 + add9_rate * 4) +
      0.1 * clamp01(modulations_per_100 / 20);
    var anisonLike = 0.5 * clamp01(coreRate * 1.5) + 0.15 * clamp01(modulations_per_100 / 25) +
      0.1 * clamp01(1 - non_diatonic_rate) +
      0.15 * clamp01(minor_chord_rate * 2.5 + num[3] + num[15]) +
      0.1 * clamp01((avg_chord_density > 16 ? avg_chord_density : chord_count_norm * 64) / 64);
    var evidence = [];
    if (pc.outou) evidence.push('王道進行 (IV-V-III-VI) ×' + pc.outou);
    if (pc.komuro) evidence.push('小室進行 (VI-IV-V-I) ×' + pc.komuro);
    if (pc.marusa) evidence.push('丸サ進行 (IVM7-III7-VIm7-I) ×' + pc.marusa);
    if (pc.canon) evidence.push('カノン進行 ×' + pc.canon);
    if (pc.popPunk) evidence.push('pop-punk進行 ×' + pc.popPunk);
    if (pc.cliche) evidence.push('クリシェ ×' + pc.cliche);
    if (pc.reverse) evidence.push('逆循環進行 ×' + pc.reverse);
    evidence.push('非ダイアトニック率 ' + Math.round(non_diatonic_rate * 100) + '%');
    evidence.push('転調 ' + Math.max(0, features.modulationCount) + '回 (' + (Math.round(modulations_per_100 * 10) / 10) + ' /100コード)');
    evidence.push('マイナーコード率 ' + Math.round(minor_chord_rate * 100) + '% / 7th率 ' + Math.round(seventh_rate * 100) + '% / sus4+add9率 ' + Math.round((sus4_rate + add9_rate) * 100) + '%');
    evidence.push('コード数 ' + nReal);
    return {
      note: '理論ベース参考スコア（学習済み確率ではありません）。J-POP / アニソン・ボカロの実ラベル学習データは本データセットに存在しないため、学習済み分類器の確率とは明確に分離しています。',
      trained: false,
      scores: { 'J-POP': Math.round(popLike * 1000) / 1000, 'アニソン・ボカロ': Math.round(anisonLike * 1000) / 1000 },
      rawCoreRate: Math.round(coreRate * 1000) / 1000,
      evidence: evidence
    };
  }

  function predict(input, opts) {
    opts = opts || {};
    var w = loadWeights();
    if (!w) throw new Error('genre weights not loaded');
    var feats = extractFeatures(input, opts);
    var r = probsFromFull(feats.full);
    var classes = w.trained_classes;
    var probsObj = {};
    classes.forEach(function (c, i) { probsObj[c] = r.probs[i]; });
    var best = 0;
    for (var i = 1; i < r.probs.length; i++) if (r.probs[i] > r.probs[best]) best = i;
    var margin = r.probs[best] - (function () { var copy = r.probs.slice().sort(function (a, b) { return b - a; }); return copy[1] || 0; })();
    var attr = attribute(feats.full, r.xStd, r.acts, best);
    return {
      model_version: w.model_version,
      trained_classes: classes,
      class_labels_jp: w.class_labels_jp,
      probabilities: probsObj,
      probs: r.probs,
      top: { genre: classes[best], label_jp: w.class_labels_jp[classes[best]], prob: r.probs[best] },
      confidence: r.probs[best],
      margin: margin,
      entropy: entropy(r.probs),
      calibration: '未校正のソフトマックス出力（校正済み確率ではありません）',
      key: feats.key,
      patterns: feats.patterns,
      explanation: {
        topFeatures: attr,
        method: 'first-order attribution: x_std * d(logit_top)/d(x_std)',
        detectedPatterns: feats.patterns.map(function (p) { return { name: p.name, start: p.start, end: p.end, confidence: p.confidence }; })
      },
      theoreticalAffinity: theoreticalAffinity(feats, feats.patterns),
      disclaimer: '学習済み確率は jazz / folk / pop / rock の4クラスのみ。J-POP・アニソン・ボカロは未学習であり、theoreticalAffinity はヒューリスティックな参考スコアです。'
    };
  }

  return {
    VERSION: VERSION, setWeights: setWeights, loadWeights: loadWeights, isLoaded: isLoaded,
    NUMERIC_NAMES: NUMERIC_NAMES, extractFeatures: extractFeatures, extractNumeric: extractNumeric,
    romanTokens: romanTokens, ngramCounts: ngramCounts,
    predictFromFeatures: predictFromFeatures, predict: predict, theoreticalAffinity: theoreticalAffinity
  };
});


/* -----------------------------------------------------------------------
   >>> Stage 1 integration tools: ChordAITools
   ----------------------------------------------------------------------- */
/* =========================================================================
   Chord Drill Studio — ChordAITools (Stage 1 integration utilities)
   Zero-dependency offline helpers built on top of ai-bundle.js models:
     * YouTube URL identification (watch?v= / youtu.be / shorts / live / embed)
       — offline normalization, 11-char ID validation, local duplicate cache
     * Local audio quality check (WAV PCM/float waveform inspection; MP3/FLAC
       header-only inspection explicitly marked as not waveform-analyzed)
     * Source attribution (SHA-256 via crypto.subtle when available, otherwise
       an explicit FNV-1a-64 fallback hash)
     * JSON / CSV / Standard MIDI File (Format 0) exporters
   Works in the browser as window.ChordAITools. No network access.
   ========================================================================= */
(function (root) {
  'use strict';

  var VERSION = '1.0.0';
  var YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;
  var YT_HISTORY_KEY = 'cds:ai:ytHistory';
  var SUPPORTED_YT_FORMATS = ['watch', 'youtu.be', 'shorts', 'live', 'embed'];

  /* ------------------------------------------------------------- bytes utils */
  function bytesOf(input) {
    if (input == null) return new Uint8Array(0);
    if (typeof input === 'string') return utf8Bytes(input);
    if (input instanceof Uint8Array) return input;
    if (typeof ArrayBuffer !== 'undefined' && input instanceof ArrayBuffer) return new Uint8Array(input);
    if (typeof ArrayBuffer !== 'undefined' && ArrayBuffer.isView && ArrayBuffer.isView(input)) {
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    if (Array.isArray(input)) return new Uint8Array(input);
    return new Uint8Array(0);
  }
  function utf8Bytes(str) {
    var s = String(str == null ? '' : str);
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s);
    var out = [];
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xC0 | (c >> 6), 0x80 | (c & 0x3F));
      else out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 0x3F), 0x80 | (c & 0x3F));
    }
    return new Uint8Array(out);
  }
  function bytesToHex(u8) {
    var s = '';
    for (var i = 0; i < u8.length; i++) s += (u8[i] < 16 ? '0' : '') + u8[i].toString(16);
    return s;
  }
  function pad2(n) { return (n < 16 ? '0' : '') + n.toString(16); }
  function fallbackHash64(u8) {
    var h1 = 0x811c9dc5, h2 = 0xcbf29ce4 ^ 0x9e3779b9;
    h1 = h1 >>> 0; h2 = h2 >>> 0;
    for (var i = 0; i < u8.length; i++) {
      h1 = Math.imul(h1 ^ u8[i], 16777619) >>> 0;
      h2 = Math.imul(h2 ^ u8[i], 2246822519) >>> 0;
    }
    return pad2((h2 >>> 24) & 255) + pad2((h2 >>> 16) & 255) + pad2((h2 >>> 8) & 255) + pad2(h2 & 255) +
      pad2((h1 >>> 24) & 255) + pad2((h1 >>> 16) & 255) + pad2((h1 >>> 8) & 255) + pad2(h1 & 255);
  }
  /** Async hash: SHA-256 via crypto.subtle when available, otherwise FNV-1a-64 fallback (labelled honestly). */
  function hashBytes(input) {
    var u8 = bytesOf(input);
    var subtle = null;
    try { subtle = (typeof crypto !== 'undefined' && crypto && crypto.subtle && typeof crypto.subtle.digest === 'function') ? crypto.subtle : null; } catch (e) { subtle = null; }
    if (subtle) {
      var copy;
      try { copy = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength); } catch (e) { copy = u8.slice().buffer; }
      return subtle.digest('SHA-256', copy).then(function (buf) {
        return { algorithm: 'SHA-256', computedBy: 'crypto.subtle', hex: bytesToHex(new Uint8Array(buf)), bytes: u8.length };
      }).catch(function () {
        return { algorithm: 'FNV-1a-64-fallback', computedBy: 'fallback', hex: fallbackHash64(u8), bytes: u8.length };
      });
    }
    return Promise.resolve({ algorithm: 'FNV-1a-64-fallback', computedBy: 'fallback', hex: fallbackHash64(u8), bytes: u8.length });
  }
  function hashText(text) { return hashBytes(String(text == null ? '' : text)); }
  function quickHashBytes(input) {
    var u8 = bytesOf(input);
    return { algorithm: 'FNV-1a-64-fallback', computedBy: 'fallback', hex: fallbackHash64(u8), bytes: u8.length };
  }

  /* ----------------------------------------------------------- YouTube URLs */
  function ytFail(code, message, raw) {
    return { ok: false, id: null, format: null, input: String(raw == null ? '' : raw), normalizedUrl: null, error: { code: code, message: message }, supportedFormats: SUPPORTED_YT_FORMATS.slice() };
  }
  function firstUrlToken(raw) {
    var t = String(raw == null ? '' : raw).trim();
    if (!/\s/.test(t)) return t;
    var m = /(?:https?:\/\/|(?:www\.|m\.|music\.)?youtube\.com\/|youtu\.be\/)\S+/i.exec(t);
    return m ? m[0] : t;
  }
  function parseQuery(q) {
    var out = {};
    String(q || '').replace(/^\?/, '').split('&').forEach(function (kv) {
      if (!kv) return;
      var i = kv.indexOf('=');
      var k = i < 0 ? kv : kv.slice(0, i);
      var v = i < 0 ? '' : kv.slice(i + 1);
      try { k = decodeURIComponent(k); v = decodeURIComponent(v); } catch (e) {}
      if (!Object.prototype.hasOwnProperty.call(out, k)) out[k] = v;
    });
    return out;
  }
  /**
   * Parse an arbitrary user string as a YouTube URL.
   * Supported 5 formats: youtube.com/watch?v=ID, youtu.be/ID, youtube.com/shorts/ID,
   * youtube.com/live/ID, youtube.com/embed/ID (m./music. subdomains allowed).
   */
  function parseYouTubeUrl(input) {
    var raw = String(input == null ? '' : input).trim();
    if (!raw) return ytFail('empty', 'URLが入力されていません。', raw);
    // Reject dangerous / non-web schemes (javascript:, data:, vbscript:, file:, blob:, ftp: …)
    // before URL parsing so they always come back as invalid_url (http/https only).
    if (/^(?:javascript|data|vbscript|file|blob|ftp):/i.test(raw)) return ytFail('invalid_url', 'http/httpsのURLのみ対応しています。', raw);
    var token = firstUrlToken(raw);
    var m = /^(?:([a-zA-Z][a-zA-Z0-9+.-]*):\/\/)?([^\/?#\s]+)([^?#\s]*)(\?[^#\s]*)?(#\S*)?$/.exec(token);
    if (!m) return ytFail('invalid_url', 'URLの形式が正しくありません。YouTubeのURLを貼り付けてください。', raw);
    var scheme = (m[1] || 'https').toLowerCase();
    if (scheme !== 'http' && scheme !== 'https') return ytFail('invalid_url', 'http/httpsのURLのみ対応しています。', raw);
    var hostRaw = m[2].toLowerCase();
    if (hostRaw.indexOf('@') >= 0 || hostRaw.indexOf(':') >= 0 && hostRaw.indexOf(']') < 0) {
      // allow host:port for local tests? YouTube URLs never have userinfo; reject userinfo.
    }
    if (hostRaw.indexOf('@') >= 0) return ytFail('invalid_url', 'URLにユーザー情報（@）は含められません。', raw);
    var host = hostRaw.replace(/^www\./, '').replace(/^m\./, '').replace(/^music\./, '');
    var path = m[3] || '';
    var query = m[4] || '';
    var id = null, format = null;
    if (host === 'youtu.be') {
      var segs = path.split('/').filter(Boolean);
      if (!segs.length) return ytFail('missing_id', 'youtu.be の後に11文字の動画IDがありません。', raw);
      id = segs[0]; format = 'youtu.be';
    } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      var parts = path.replace(/\/+$/, '').split('/').filter(Boolean);
      if (!parts.length || parts[0] === 'watch') {
        var q = parseQuery(query);
        if (q.v) { id = q.v; format = 'watch'; }
        else return ytFail('missing_id', 'watch?v= の後に11文字の動画IDがありません。', raw);
      } else if (parts[0] === 'shorts' && parts[1]) { id = parts[1]; format = 'shorts'; }
      else if (parts[0] === 'live' && parts[1]) { id = parts[1]; format = 'live'; }
      else if (parts[0] === 'embed' && parts[1]) { id = parts[1]; format = 'embed'; }
      else {
        return ytFail('unsupported_path', '対応しているYouTube URLは watch?v= / youtu.be/ / shorts/ / live/ / embed/ の5形式です。', raw);
      }
    } else {
      return ytFail('unsupported_host', 'YouTubeのURLではありません（対応ホスト: youtube.com / youtu.be）。', raw);
    }
    // strip surrounding punctuation that may come from pasted text
    id = String(id || '').replace(/[),.;!?]+$/, '');
    if (!YT_ID_RE.test(id)) {
      return ytFail('invalid_id', '動画IDは11文字の英数字・_・-である必要があります（検出: "' + id.slice(0, 24) + '"）。', raw);
    }
    return {
      ok: true, id: id, format: format, input: raw, token: token,
      normalizedUrl: 'https://www.youtube.com/watch?v=' + id,
      watchUrl: 'https://www.youtube.com/watch?v=' + id,
      embedUrl: 'https://www.youtube.com/embed/' + id,
      shortUrl: 'https://youtu.be/' + id,
      thumbnailUrl: 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg',
      supportedFormats: SUPPORTED_YT_FORMATS.slice(),
      error: null,
      note: 'オフラインで正規化した参照URLです。動画ページ・音声の取得は行いません。'
    };
  }

  /* ------------------------------------------------ YouTube local history */
  function readYouTubeHistory(store) {
    if (store && typeof store === 'object') return store;
    try {
      var raw = (typeof localStorage !== 'undefined') ? localStorage.getItem(YT_HISTORY_KEY) : null;
      var obj = raw ? JSON.parse(raw) : {};
      return (obj && typeof obj === 'object' && !Array.isArray(obj)) ? obj : {};
    } catch (e) { return {}; }
  }
  function writeYouTubeHistory(hist) {
    try {
      if (typeof localStorage === 'undefined') return false;
      localStorage.setItem(YT_HISTORY_KEY, JSON.stringify(hist));
      return true;
    } catch (e) { return false; }
  }
  /**
   * Parse + record a URL lookup into a local cache (localStorage by default,
   * or opts.store object for pure tests). Returns duplicate flag and the record.
   */
  function recordYouTubeLookup(input, opts) {
    opts = opts || {};
    var parsed = parseYouTubeUrl(input);
    if (!parsed.ok) return Object.assign({}, parsed, { duplicate: false, record: null, count: 0, historySize: 0, firstLookup: false });
    var hist = readYouTubeHistory(opts.store);
    var now = opts.now || new Date().toISOString();
    var prev = hist[parsed.id] || null;
    var rec = {
      id: parsed.id, format: parsed.format, normalizedUrl: parsed.normalizedUrl,
      input: parsed.input, firstSeenAt: prev ? prev.firstSeenAt : now,
      lastSeenAt: now, count: prev ? (Number(prev.count) || 1) + 1 : 1
    };
    hist[parsed.id] = rec;
    if (!opts.dryRun && !opts.store) writeYouTubeHistory(hist);
    return Object.assign({}, parsed, {
      duplicate: !!prev, record: rec, count: rec.count, previous: prev,
      historySize: Object.keys(hist).length, firstLookup: !prev
    });
  }
  function clearYouTubeHistory() {
    try { if (typeof localStorage !== 'undefined') localStorage.removeItem(YT_HISTORY_KEY); } catch (e) {}
    return true;
  }

  /* --------------------------------------------- audio header/wave inspection */
  function d2(p) { return ''; }
  function fourcc(d, p) { return String.fromCharCode(d[p] || 0, d[p + 1] || 0, d[p + 2] || 0, d[p + 3] || 0); }
  function isId3(d) { return d.length >= 3 && d[0] === 0x49 && d[1] === 0x44 && d[2] === 0x33; }
  function u16le(d, p) { return (d[p] || 0) | ((d[p + 1] || 0) << 8); }
  function u32le(d, p) { return ((d[p] || 0) | ((d[p + 1] || 0) << 8) | ((d[p + 2] || 0) << 16) | ((d[p + 3] || 0) << 24)) >>> 0; }
  function i16le(d, p) { var v = (d[p] || 0) | ((d[p + 1] || 0) << 8); return (v & 0x8000) ? v - 0x10000 : v; }
  function i24le(d, p) { var v = (d[p] || 0) | ((d[p + 1] || 0) << 8) | ((d[p + 2] || 0) << 16); return (v & 0x800000) ? v - 0x1000000 : v; }
  function i32le(d, p) { return ((d[p] || 0) | ((d[p + 1] || 0) << 8) | ((d[p + 2] || 0) << 16) | ((d[p + 3] || 0) << 24)); }
  function round(x, n) { if (typeof x !== 'number' || !isFinite(x)) return 0; var k = Math.pow(10, n == null ? 3 : n); return Math.round(x * k) / k; }
  function db(v) { return (isFinite(v) && v > 0) ? round(20 * Math.log10(v), 2) : null; }

  function emptyQuality(verdict, notes, warnings) {
    return { verdict: verdict || 'unanalyzed', warnings: warnings || [], rejectReasons: [], notes: notes || [] };
  }

  function evaluateWavQuality(m) {
    var warnings = [], rejectReasons = [];
    if (m.durationSec < 0.5) rejectReasons.push('長さが0.5秒未満（' + round(m.durationSec, 3) + '秒）');
    if (m.silenceRatio >= 0.98) rejectReasons.push('ほぼ無音（無音率 ' + round(m.silenceRatio * 100, 1) + '%）');
    if (m.clippingRatio > 0.10) rejectReasons.push('クリッピングが10%超（' + round(m.clippingRatio * 100, 2) + '%）');
    if (m.clippingRatio > 0.01 && m.clippingRatio <= 0.10) warnings.push('クリッピング検出（' + round(m.clippingRatio * 100, 2) + '% ≥ 0.99）');
    if (m.silenceRatio > 0.5 && m.silenceRatio < 0.98) warnings.push('無音区間が多い（' + round(m.silenceRatio * 100, 1) + '%）');
    if (m.estimatedNoiseFloorDbfs != null && m.estimatedNoiseFloorDbfs > -40) warnings.push('推定ノイズフロアが高め（' + m.estimatedNoiseFloorDbfs + ' dBFS > -40）');
    if (Math.abs(m.dcOffset) > 0.02) warnings.push('DCオフセット検出（' + round(m.dcOffset, 4) + '）');
    if (m.durationSec >= 0.5 && m.durationSec < 3) warnings.push('短い音声（' + round(m.durationSec, 2) + '秒）');
    if (m.nonFiniteSamples > 0) rejectReasons.push('非有限のサンプル値（NaN / Infinity）を' + m.nonFiniteSamples + '件検出（破損したfloatデータの可能性）');
    return { verdict: rejectReasons.length ? 'reject' : (warnings.length ? 'warn' : 'good'), warnings: warnings, rejectReasons: rejectReasons };
  }

  function inspectWav(bytes, opts) {
    opts = opts || {};
    var maxSec = opts.maxAnalyzeSec || 60;
    if (bytes.length < 12 || fourcc(bytes, 0) !== 'RIFF' || fourcc(bytes, 8) !== 'WAVE') return null;
    var pos = 12, fmt = null, dataOff = -1, dataLen = 0;
    while (pos + 8 <= bytes.length) {
      var id = fourcc(bytes, pos);
      var size = u32le(bytes, pos + 4);
      var body = pos + 8;
      if (id === 'fmt ' && body + 16 <= bytes.length) {
        var audioFormat = u16le(bytes, body);
        var channels = u16le(bytes, body + 2);
        var sampleRate = u32le(bytes, body + 4);
        var byteRate = u32le(bytes, body + 8);
        var blockAlign = u16le(bytes, body + 12);
        var bitsPerSample = u16le(bytes, body + 14);
        var subFormat = null;
        if (audioFormat === 0xFFFE && size >= 40 && body + 26 <= bytes.length) subFormat = u16le(bytes, body + 24);
        fmt = { audioFormat: audioFormat, effectiveFormat: (audioFormat === 0xFFFE && subFormat != null) ? subFormat : audioFormat,
          channels: channels, sampleRate: sampleRate, byteRate: byteRate, blockAlign: blockAlign, bitsPerSample: bitsPerSample, subFormat: subFormat };
      } else if (id === 'data') {
        dataOff = body; dataLen = Math.max(0, Math.min(size, bytes.length - body));
        if (dataLen > 0) break;
      }
      if (size === 0xFFFFFFFF) break;
      pos = body + size + (size % 2);
    }
    if (!fmt) {
      return { ok: false, container: 'wav', formatLabel: 'WAV (RIFF)', error: { code: 'wav_no_fmt', message: 'WAVのfmtチャンクが見つかりません。' },
        parsed: null, waveformAnalyzed: false, metrics: null, quality: emptyQuality('reject', ['WAVヘッダーを解釈できませんでした（未解析）。'], []),
        notes: ['WAVヘッダーを解釈できませんでした。ファイルが破損していないか確認してください。'], durationSec: null, analyzedSec: null };
    }
    var fmtEff = fmt.effectiveFormat;
    var supportedEnc = (fmtEff === 1 || fmtEff === 3);
    var bits = fmt.bitsPerSample, ch = fmt.channels, sr = fmt.sampleRate;
    var validBits = (fmtEff === 1 && [8, 16, 24, 32].indexOf(bits) >= 0) || (fmtEff === 3 && [32, 64].indexOf(bits) >= 0);
    if (!supportedEnc || !validBits || !ch || !sr) {
      return { ok: false, container: 'wav', formatLabel: 'WAV (RIFF)', error: { code: 'wav_unsupported_encoding', message: '未対応のWAVエンコードです（PCM 8/16/24/32bit または float 32/64bit のみ波形検査に対応）。' },
        parsed: { audioFormat: fmt.audioFormat, effectiveFormat: fmtEff, sampleRate: sr, channels: ch, bitsPerSample: bits, durationSec: null },
        waveformAnalyzed: false, metrics: null, quality: emptyQuality('unanalyzed', ['このWAVエンコードの波形検査は未対応（未解析）。'], []),
        notes: ['未対応のWAVエンコード（例: ADPCM等）のため、波形メトリクスは未解析です。'], durationSec: null, analyzedSec: null };
    }
    if (dataOff < 0 || dataLen <= 0) {
      return { ok: false, container: 'wav', formatLabel: 'WAV (RIFF)', error: { code: 'wav_no_data', message: 'WAVのdataチャンクが見つからないか空です。' },
        parsed: { audioFormat: fmt.audioFormat, effectiveFormat: fmtEff, sampleRate: sr, channels: ch, bitsPerSample: bits, durationSec: null },
        waveformAnalyzed: false, metrics: null, quality: emptyQuality('reject', ['音声データ（dataチャンク）がありません（未解析）。'], []),
        notes: ['dataチャンクが空のため波形を検査できませんでした。'], durationSec: null, analyzedSec: null };
    }
    var bytesPerSample = bits / 8;
    var frameSize = bytesPerSample * ch;
    var totalFrames = frameSize > 0 ? Math.floor(dataLen / frameSize) : 0;
    if (!(totalFrames > 0)) {
      return { ok: false, container: 'wav', formatLabel: 'WAV (RIFF)', error: { code: 'wav_no_data', message: 'WAVのdataチャンクに1フレーム分の音声データがありません。' },
        parsed: { audioFormat: fmt.audioFormat, effectiveFormat: fmtEff, sampleRate: sr, channels: ch, bitsPerSample: bits, durationSec: null },
        waveformAnalyzed: false, metrics: null, quality: emptyQuality('reject', ['音声データが1サンプルフレームにも満たないため波形を検査できません（未解析）。'], []),
        notes: ['dataチャンクが短すぎるため波形を検査できませんでした。'], durationSec: null, analyzedSec: null };
    }
    var durationSec = totalFrames / sr;
    var maxFrames = Math.max(1, Math.floor(Math.min(totalFrames, sr * maxSec)));
    var frames = Math.min(totalFrames, maxFrames);
    var analyzedSec = frames / sr;
    var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var buf = bytes;
    var nonFiniteSamples = 0;
    function sample(off) {
      if (fmtEff === 1) {
        if (bits === 8) return ((buf[off] || 0) - 128) / 128;
        if (bits === 16) return i16le(buf, off) / 32768;
        if (bits === 24) return i24le(buf, off) / 8388608;
        return i32le(buf, off) / 2147483648;
      }
      var fv = (bits === 32) ? view.getFloat32(off, true) : view.getFloat64(off, true);
      if (!isFinite(fv)) { nonFiniteSamples++; return 0; }
      return fv;
    }
    // Frame-level analysis (1024-sample frames over the mono mix).
    var analysisFrame = 1024;
    var frameRmsList = [];
    var fAcc = 0, fCnt = 0;
    var sum = 0, sumSq = 0, peak = 0, clipCount = 0, sampleCount = 0;
    for (var fi = 0; fi < frames; fi++) {
      var base = dataOff + fi * frameSize;
      var mix = 0;
      for (var ci = 0; ci < ch; ci++) mix += sample(base + ci * bytesPerSample);
      mix /= ch;
      sum += mix; sumSq += mix * mix; sampleCount++;
      var am = mix < 0 ? -mix : mix;
      if (am > peak) peak = am;
      if (am >= 0.99) clipCount++;
      fAcc += mix * mix; fCnt++;
      if (fCnt === analysisFrame) {
        var r = Math.sqrt(fAcc / fCnt);
        frameRmsList.push(r);
        fAcc = 0; fCnt = 0;
      }
    }
    if (fCnt > 0) frameRmsList.push(Math.sqrt(fAcc / fCnt));
    var rms = sampleCount ? Math.sqrt(sumSq / sampleCount) : 0;
    var dcOffset = sampleCount ? sum / sampleCount : 0;
    var silenceThreshold = Math.pow(10, -60 / 20); // -60 dBFS
    var silentFrames = 0;
    for (var k = 0; k < frameRmsList.length; k++) if (frameRmsList[k] < silenceThreshold) silentFrames++;
    var silenceRatio = frameRmsList.length ? silentFrames / frameRmsList.length : 1;
    var clippingRatio = sampleCount ? clipCount / sampleCount : 0;
    var frameDb = frameRmsList.map(function (r) { return r > 0 ? 20 * Math.log10(r) : -120; }).sort(function (a, b) { return a - b; });
    var noiseFloor = null;
    var noiseFloorNote = '';
    if (frameDb.length) {
      var lowN = Math.max(1, Math.round(frameDb.length * 0.1));
      var low = frameDb.slice(0, lowN);
      var med = low.length % 2 ? low[Math.floor(low.length / 2)] : (low[low.length / 2 - 1] + low[low.length / 2]) / 2;
      if (med <= -50) noiseFloor = round(med, 2);
      else noiseFloorNote = '全フレームに信号が連続し、無音区間がないためノイズフロアを分離できません（推定不可）。';
    } else noiseFloorNote = 'フレームがありません（推定不可）。';
    var metrics = {
      peak: round(peak, 4), peakDbfs: db(peak), rms: round(rms, 5), rmsDbfs: db(rms),
      dcOffset: round(dcOffset, 5), clippingRatio: round(clippingRatio, 5),
      silenceRatio: round(silenceRatio, 4), silenceThresholdDbfs: -60,
      estimatedNoiseFloorDbfs: noiseFloor,
      noiseFloorDefinition: 'フレームRMS(dBFS, 1024サンプル)の下位10%の中央値（-50dBFS以下である場合のみ推定ノイズフロアとして採用、それより大きい場合は連続信号とみなし推定不可）',
      noiseFloorNote: noiseFloorNote,
      analysisFrameSamples: analysisFrame, analyzedFrames: frames, totalFrames: totalFrames,
      nonFiniteSamples: nonFiniteSamples,
      trimmedForAnalysis: frames < totalFrames
    };
    var q = evaluateWavQuality({
      durationSec: durationSec, silenceRatio: silenceRatio, clippingRatio: clippingRatio,
      estimatedNoiseFloorDbfs: noiseFloor, dcOffset: dcOffset, nonFiniteSamples: nonFiniteSamples
    });
    var notes = [];
    if (nonFiniteSamples > 0) notes.push('NaN / Infinity のサンプルを' + nonFiniteSamples + '件検出し、0として扱いました（破損したfloat WAVの可能性）。');
    if (frames < totalFrames) notes.push('長さ' + round(durationSec, 2) + '秒のうち先頭' + round(analyzedSec, 2) + '秒を検査しました。');
    notes.push('WAV（' + (fmtEff === 3 ? 'float' : 'PCM') + ' ' + bits + 'bit / ' + sr + 'Hz / ' + ch + 'ch）のRIFFヘッダーと波形をローカル検査しました。');
    return {
      ok: true, container: 'wav', formatLabel: 'WAV (RIFF) ' + (fmtEff === 3 ? 'IEEE float' : 'PCM') + ' ' + bits + 'bit',
      error: null,
      parsed: { audioFormat: fmt.audioFormat, effectiveFormat: fmtEff, sampleRate: sr, channels: ch, bitsPerSample: bits,
        byteRate: fmt.byteRate, blockAlign: fmt.blockAlign, totalFrames: totalFrames, durationSec: round(durationSec, 4) },
      waveformAnalyzed: true, metrics: metrics,
      quality: { verdict: q.verdict, warnings: q.warnings, rejectReasons: q.rejectReasons, notes: notes },
      notes: notes, durationSec: round(durationSec, 4), analyzedSec: round(analyzedSec, 4)
    };
  }

  function inspectFlac(bytes) {
    if (bytes.length < 42 || fourcc(bytes, 0) !== 'fLaC') return null;
    var p = 4;
    var h = bytes[p];
    var type = h & 0x7f;
    var len = ((bytes[p + 1] || 0) << 16) | ((bytes[p + 2] || 0) << 8) | (bytes[p + 3] || 0);
    var notes = ['FLACコンテナを検出しました。ヘッダー（STREAMINFO）の範囲のみ読み取り、波形メトリクス（無音率・クリッピング率・ノイズフロア）は未解析です。'];
    if (type !== 0 || len < 34 || p + 4 + 34 > bytes.length) {
      return { ok: false, container: 'flac', formatLabel: 'FLAC', error: { code: 'flac_header_unreadable', message: 'FLACのSTREAMINFOを読み取れませんでした（未解析）。' },
        parsed: null, waveformAnalyzed: false, metrics: null,
        quality: emptyQuality('unanalyzed', notes, []), notes: notes, durationSec: null, analyzedSec: null };
    }
    var b = p + 4;
    var hi = (((bytes[b + 10] || 0) << 24) | ((bytes[b + 11] || 0) << 16) | ((bytes[b + 12] || 0) << 8) | (bytes[b + 13] || 0)) >>> 0;
    var lo = (((bytes[b + 14] || 0) << 24) | ((bytes[b + 15] || 0) << 16) | ((bytes[b + 16] || 0) << 8) | (bytes[b + 17] || 0)) >>> 0;
    var sampleRate = hi >>> 12;
    var channels = ((hi >>> 9) & 0x7) + 1;
    var bitsPerSample = ((hi >>> 4) & 0x1f) + 1;
    var totalSamples = (hi & 0xF) * 4294967296 + lo;
    var durationSec = (sampleRate && totalSamples) ? totalSamples / sampleRate : null;
    notes.push('FLAC STREAMINFO: ' + sampleRate + 'Hz / ' + channels + 'ch / ' + bitsPerSample + 'bit' + (durationSec != null ? ' / ' + round(durationSec, 3) + '秒' : '') + '。');
    notes.push('WAVに変換してから選択すると、波形の品質検査（無音率・クリッピング率・推定ノイズフロア）を実行できます。');
    return {
      ok: true, container: 'flac', formatLabel: 'FLAC（ヘッダーのみ）', error: null,
      parsed: { sampleRate: sampleRate, channels: channels, bitsPerSample: bitsPerSample, totalSamples: totalSamples, durationSec: durationSec != null ? round(durationSec, 4) : null, headerOnly: true },
      waveformAnalyzed: false, metrics: null,
      quality: { verdict: 'unanalyzed', warnings: [], rejectReasons: [], notes: ['波形メトリクスは未解析（FLACヘッダーのみ確認）。'] },
      notes: notes, durationSec: durationSec != null ? round(durationSec, 4) : null, analyzedSec: null
    };
  }

  function inspectMp3(bytes) {
    if (bytes.length < 4) return null;
    var p = 0;
    var hasId3 = isId3(bytes) && bytes.length >= 10;
    if (hasId3) {
      var sz = ((bytes[6] & 0x7f) << 21) | ((bytes[7] & 0x7f) << 14) | ((bytes[8] & 0x7f) << 7) | (bytes[9] & 0x7f);
      p = 10 + sz;
    } else if (bytes[0] !== 0xFF && !hasId3) {
      return null; // not mp3
    }
    if (p >= bytes.length - 4) return null;
    // find first valid frame sync within a bounded scan
    var limit = Math.min(bytes.length - 4, p + 131072);
    var found = null;
    for (var i = p; i <= limit; i++) {
      if (bytes[i] !== 0xFF) continue;
      var b1 = bytes[i + 1], b2 = bytes[i + 2];
      if ((b1 & 0xE0) !== 0xE0) continue;
      var verBits = (b1 >> 3) & 3;   // 0=MPEG2.5, 2=MPEG2, 3=MPEG1
      var layerBits = (b1 >> 1) & 3; // 3=Layer I, 2=Layer II, 1=Layer III
      var brIdx = (b2 >> 4) & 0xF, srIdx = (b2 >> 2) & 3;
      if (verBits === 1 || layerBits === 0 || brIdx === 0 || brIdx === 15 || srIdx === 3) continue;
      var srBase = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] }[verBits];
      var sampleRate = srBase[srIdx];
      var layer = layerBits === 3 ? 1 : layerBits === 2 ? 2 : 3;
      var brTable;
      if (verBits === 3) {
        brTable = layer === 1 ? [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448]
          : layer === 2 ? [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384]
            : [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
      } else {
        brTable = layer === 1 ? [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256]
          : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
      }
      var bitrateKbps = brTable[brIdx];
      var channelMode = (bytes[i + 3] >> 6) & 3;
      var channels = channelMode === 3 ? 1 : 2;
      found = { offset: i, sampleRate: sampleRate, bitrateKbps: bitrateKbps, layer: layer, channels: channels,
        mpegVersion: verBits === 3 ? '1' : (verBits === 2 ? '2' : '2.5'), cbrAssumed: true };
      break;
    }
    var notes = ['MP3ヘッダーを検出しました。波形メトリクス（無音率・クリッピング率・ノイズフロア）は未解析です（ブラウザ内オフラインJSではMP3波形を検査しません）。'];
    if (!found) {
      return { ok: false, container: 'mp3', formatLabel: 'MP3', error: { code: 'mp3_frame_unreadable', message: 'MP3フレームヘッダーを検出できませんでした（未解析）。' },
        parsed: { hasId3: hasId3 }, waveformAnalyzed: false, metrics: null,
        quality: emptyQuality('unanalyzed', ['波形メトリクスは未解析（MPEGフレームヘッダー未検出）。'], []), notes: notes,
        durationSec: null, analyzedSec: null };
    }
    var audioBytes = bytes.length - found.offset;
    var estDuration = found.bitrateKbps > 0 ? (audioBytes * 8) / (found.bitrateKbps * 1000) : null;
    if (estDuration != null) notes.push('MPEG' + found.mpegVersion + ' Layer ' + ['I', 'II', 'III'][found.layer - 1] + ' / ' + found.sampleRate + 'Hz / ' + found.channels + 'ch / ' + found.bitrateKbps + 'kbps（CBR仮定） / 推定' + round(estDuration, 2) + '秒。');
    notes.push('推定長さはCBR仮定に基づく参考値です（VBRでは実際とずれます）。WAVに変換してから選択すると波形の品質検査を実行できます。');
    return {
      ok: true, container: 'mp3', formatLabel: 'MP3（ヘッダーのみ・長さ推定）', error: null,
      parsed: { hasId3: hasId3, sampleRate: found.sampleRate, channels: found.channels, bitsPerSample: 16, bitrateKbps: found.bitrateKbps,
        mpegVersion: found.mpegVersion, layer: found.layer, durationSec: estDuration != null ? round(estDuration, 3) : null, durationEstimated: true, cbrAssumed: true, headerOnly: true },
      waveformAnalyzed: false, metrics: null,
      quality: { verdict: 'unanalyzed', warnings: [], rejectReasons: [], notes: ['波形メトリクスは未解析（MP3ヘッダーのみ確認）。'] },
      notes: notes, durationSec: estDuration != null ? round(estDuration, 3) : null, analyzedSec: null
    };
  }

  /**
   * Inspect a local audio file. WAV => full waveform metrics.
   * MP3 / FLAC => header-only info with waveformAnalyzed:false and verdict 'unanalyzed'.
   * Anything else => explicit unanalyzed report (never pretends to be analyzed).
   */
  function inspectAudioBuffer(fileName, mimeType, input, opts) {
    var bytes = bytesOf(input);
    var name = String(fileName == null ? '' : fileName);
    var ext = (name.match(/\.([a-zA-Z0-9]+)$/) || [])[1];
    ext = ext ? ext.toLowerCase() : '';
    var mt = String(mimeType == null ? '' : mimeType).toLowerCase();
    var base = { fileName: name, sizeBytes: bytes.length, mimeType: mt || null, container: 'unknown', formatLabel: '不明' };
    var rep = null;
    if (bytes.length >= 12 && fourcc(bytes, 0) === 'RIFF' && fourcc(bytes, 8) === 'WAVE') rep = inspectWav(bytes, opts);
    else if (bytes.length >= 4 && fourcc(bytes, 0) === 'fLaC') rep = inspectFlac(bytes);
    else if (bytes.length >= 4 && (isId3(bytes) || (bytes[0] === 0xFF && (bytes[1] & 0xE0) === 0xE0) || ext === 'mp3' || mt.indexOf('mpeg') >= 0)) rep = inspectMp3(bytes);
    if (!rep) {
      var hint = 'WAV / MP3 / FLAC のファイルを選択してください。';
      if (ext === 'wav' || mt.indexOf('wav') >= 0) hint = '拡張子はWAVですがRIFF/WAVEヘッダーを確認できませんでした。ファイルが破損している可能性があります（未解析）。';
      else if (ext === 'flac' || mt.indexOf('flac') >= 0) hint = '拡張子はFLACですがfLaCヘッダーを確認できませんでした（未解析）。';
      var notes = [hint];
      rep = { ok: false, container: 'unknown', formatLabel: '未対応形式（未解析）', error: { code: 'unsupported_format', message: hint },
        parsed: null, waveformAnalyzed: false, metrics: null,
        quality: emptyQuality('unanalyzed', notes, []), notes: notes, durationSec: null, analyzedSec: null };
    }
    // map container labels back even for failures
    if (rep.container === 'wav') { base.container = 'wav'; base.formatLabel = rep.formatLabel || 'WAV (RIFF)'; }
    else if (rep.container === 'flac') { base.container = 'flac'; base.formatLabel = rep.formatLabel || 'FLAC'; }
    else if (rep.container === 'mp3') { base.container = 'mp3'; base.formatLabel = rep.formatLabel || 'MP3'; }
    else { base.formatLabel = rep.formatLabel || '不明'; }
    return Object.assign(base, rep, {
      formatLabel: base.formatLabel,
      knownExtensions: ['wav', 'mp3', 'flac'],
      analyzedAt: opts && opts.now ? opts.now : new Date().toISOString()
    });
  }

  /* ------------------------------------------------------- source attribution */
  function getModelVersions() {
    var v = { notation_parser: '1.0.0', analyzer: '1.0.0', harmony: 'unknown', genre: 'unknown' };
    try { if (root.ChordNotationParser && root.ChordNotationParser.VERSION) v.notation_parser = root.ChordNotationParser.VERSION; } catch (e) {}
    try { if (root.ChordAnalyzerModel && root.ChordAnalyzerModel.VERSION) v.analyzer = root.ChordAnalyzerModel.VERSION; } catch (e) {}
    try { v.harmony = (root.HARMONY_MODEL_WEIGHTS && root.HARMONY_MODEL_WEIGHTS.model_version) || (root.HarmonyModel && root.HarmonyModel.VERSION) || 'unknown'; } catch (e) {}
    try { v.genre = (root.GENRE_MODEL_WEIGHTS && root.GENRE_MODEL_WEIGHTS.model_version) || (root.GenreModel && root.GenreModel.VERSION) || 'unknown'; } catch (e) {}
    v.audio_ace_browser = 'not-implemented (Python local inference only; synthetic audio only)';
    return v;
  }
  function buildAttribution(o) {
    o = o || {};
    return {
      schema: 'chord-source-attribution/1.0',
      source_type: o.sourceType || 'unknown',
      source_detail: o.sourceDetail || {},
      input_hash: o.hash || null,
      linked_sources: o.linkedSources || [],
      model_versions: o.modelVersions || getModelVersions(),
      analysis_settings: o.settings || {},
      processed_at: o.processedAt || new Date().toISOString(),
      license_status: {
        input: 'ユーザーがローカルで入力・提供したデータ（アプリ内処理のみ・外部送信なし）',
        models: '自前学習モデル（work/chord-models: harmony-1.0.0 / genre-1.0.0）を本アプリに同梱',
        training_data: 'ChoCo CC BY 4.0（chordify/mozart/jaah区分は不使用）、JSIR lead_sheets CC BY-SA 4.0（記号6曲）、Salamander Grand Piano V3 CC BY 3.0（音源）',
        app_bundle: 'Chord Drill Studio 同梱（オフライン・外部CDNなし）',
        youtube_audio: 'YouTube音声の無断ダウンロードは非対応（利用規約・DRM遵守）'
      }
    };
  }

  /* --------------------------------------------------------------- analysis */
  function analyzeText(text, opts) {
    opts = opts || {};
    var AM = root.ChordAnalyzerModel, GM = root.GenreModel, HM = root.HarmonyModel, NP = root.ChordNotationParser;
    if (!AM || !GM || !HM || !NP) throw new Error('AI models are not loaded (ai-bundle.js)');
    var src = String(text == null ? '' : text);
    var chart = NP.parseChart(src, opts);
    var analysis = AM.analyze(src, opts);
    if (!analysis.neural && HM && HM.isLoaded && HM.isLoaded()) {
      analysis.neural = { key: HM.predictKey(chart.chords), functions: HM.predictFunction(chart.chords, analysis.key), next: HM.predictNext(chart.chords, analysis.key) };
    }
    var genre = null, genreError = null;
    try { genre = GM.predict(src, opts); } catch (e) { genreError = String(e && e.message || e); }
    var realChords = (chart.chords || []).filter(function (c) { return !c.isNoChord && c.rootPc != null; });
    return {
      ok: (chart.chords || []).length > 0 && realChords.length > 0,
      text: src, chart: chart, analysis: analysis, genre: genre, genreError: genreError,
      versions: getModelVersions(), chordCount: realChords.length
    };
  }

  /* ------------------------------------------------------------- exporters */
  function buildAnalysisExport(result, opts) {
    opts = opts || {};
    var res = result || {};
    var a = res.analysis || res;
    var genre = res.genre || null;
    var chords = a.chords || [];
    var neuralFns = (a.neural && a.neural.functions) || [];
    var neuralKey = a.neural && a.neural.key ? a.neural.key : null;
    var neuralNext = a.neural && a.neural.next ? a.neural.next : null;
    return {
      schema: 'chord-ai-analysis/1.0',
      generated_at: new Date().toISOString(),
      attribution: opts.attribution || null,
      input: { text: opts.text != null ? opts.text : (res.text != null ? res.text : null), chord_count: chords.length },
      analysis: {
        version: a.version || null,
        key: a.key || null,
        modulations: a.modulations || [],
        segments: a.segments || [],
        chords: chords.map(function (c, i) {
          var nf = neuralFns[i] && neuralFns[i].neural ? neuralFns[i].neural : null;
          return {
            index: c.index, raw: c.raw, chord: c.chord, roman: c.roman, degree: c.degree, keyName: c.keyName,
            functionRule: c.functionRule, functionLabel: c.functionLabel, function4: c.function4,
            mlp_function: nf ? { top: nf.top, confidence: nf.confidence, probs: nf.probs } : null
          };
        }),
        patterns: a.patterns || [],
        neural_key: neuralKey ? { top: neuralKey.top, top3: neuralKey.top3 } : null,
        next_chord: neuralNext && neuralNext.predictions ? neuralNext.predictions.map(function (p) {
          return { token: p.token, relRoot: p.relRoot, family: p.family, degreeLabel: p.degreeLabel, exampleChord: p.exampleChord, prob: p.prob };
        }) : [],
        difficulty: a.difficulty || null,
        genre: genre ? {
          class_labels_jp: genre.class_labels_jp,
          probabilities: genre.probabilities,
          probs: genre.probs,
          top: genre.top,
          calibration: genre.calibration,
          disclaimer: genre.disclaimer,
          explanation: genre.explanation,
          theoreticalAffinity: genre.theoreticalAffinity
        } : null,
        evidence_separation: {
          symbolic_input: 'コード進行テキスト（ユーザー入力）',
          rule_analysis: '記号理論による決定論的推定（キー/ローマ数字/和声機能/定番進行/難易度）',
          neural_inference: '学習済みMLPの確率（補助。ルール結果を上書きしない）',
          acoustic_observation: '未実行（音声は解析されていません）',
          note: 'この出力は音響観測ではなく記号（テキスト）解析です。J-POP/アニソン・ボカロ親和度は未学習の理論ベース参考値であり、学習済み確率ではありません。'
        }
      }
    };
  }

  function csvEscape(v) {
    var s = v == null ? '' : String(v);
    if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }
  function buildCSV(rows, columns) {
    var lines = [];
    if (columns) lines.push(columns.map(csvEscape).join(','));
    (rows || []).forEach(function (row) {
      if (Array.isArray(row)) lines.push(row.map(csvEscape).join(','));
      else if (columns) lines.push(columns.map(function (c) { return csvEscape(row[c]); }).join(','));
    });
    return lines.join('\r\n') + '\r\n';
  }
  function buildAnalysisCSV(result, opts) {
    opts = opts || {};
    var res = result || {};
    var a = res.analysis || res;
    var chords = a.chords || [];
    var neuralFns = (a.neural && a.neural.functions) || [];
    var lines = [];
    lines.push('# Chord Drill Studio AI analysis CSV (schema chord-ai-analysis-csv/1.0)');
    if (opts.attribution) {
      var at = opts.attribution;
      lines.push('# source_type=' + at.source_type);
      lines.push('# processed_at=' + at.processed_at);
      lines.push('# input_hash=' + (at.input_hash ? at.input_hash.algorithm + ':' + at.input_hash.hex : 'none'));
      lines.push('# model_versions=' + JSON.stringify(at.model_versions));
      lines.push('# license=' + (at.license_status && at.license_status.input ? at.license_status.input : ''));
    }
    var header = ['index', 'chord', 'raw', 'roman', 'degree', 'key', 'function_rule', 'function_label', 'mlp_function_top', 'mlp_T', 'mlp_SD', 'mlp_D', 'mlp_Other'];
    lines.push(header.join(','));
    chords.forEach(function (c, i) {
      var nf = neuralFns[i] && neuralFns[i].neural ? neuralFns[i].neural : null;
      var pr = nf && nf.probs ? nf.probs : {};
      lines.push([c.index, c.chord, c.raw, c.roman, c.degree, c.keyName, c.functionRule, c.functionLabel,
        nf ? nf.top : '', pr.T, pr.SD, pr.D, pr.Other].map(csvEscape).join(','));
    });
    return lines.join('\r\n') + '\r\n';
  }

  /* ------------------------------------------------------------ MIDI writer */
  function vlqBytes(n) {
    n = Math.max(0, Math.round(n));
    var buf = [n & 0x7f];
    n = Math.floor(n / 128);
    while (n > 0) { buf.unshift((n & 0x7f) | 0x80); n = Math.floor(n / 128); }
    return buf;
  }
  function u32be(n) { n = n >>> 0; return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]; }
  /**
   * Build a Standard MIDI File (Format 0, PPQ 480) from chord tokens.
   * Each chord is one block chord of 4/4 (beatsPerChord quarters). Unsupported/NoChord => rest.
   */
  function buildMIDI(chordTokens, opts) {
    opts = opts || {};
    var T = root.Theory;
    var ppq = opts.ppq || 480;
    var beatsPerChord = opts.beatsPerChord || 4;
    var ticksPerChord = ppq * beatsPerChord;
    var tempoUs = opts.tempoUs || 500000;
    var track = [];
    function push(arr) { for (var i = 0; i < arr.length; i++) track.push(arr[i] & 255); }
    function event(delta, bytes) { push(vlqBytes(delta)); push(bytes); }
    var nameBytes = utf8Bytes('Chord Drill Studio AI Analysis');
    event(0, [0xFF, 0x03].concat(vlqBytes(nameBytes.length)).concat(Array.prototype.slice.call(nameBytes)));
    var attrText = opts.attributionText || 'attribution: Chord Drill Studio AI (offline; see JSON export for full source attribution)';
    var txtBytes = utf8Bytes(attrText);
    event(0, [0xFF, 0x01].concat(vlqBytes(txtBytes.length)).concat(Array.prototype.slice.call(txtBytes)));
    event(0, [0xFF, 0x51, 0x03, (tempoUs >> 16) & 255, (tempoUs >> 8) & 255, tempoUs & 255]);
    event(0, [0xFF, 0x58, 0x04, 0x04, 0x02, 0x18, 0x08]);
    var pending = 0;
    var totalNotes = 0;
    (chordTokens || []).forEach(function (tok) {
      var parsed = null;
      try { parsed = (T && T.parseChord) ? T.parseChord(String(tok)) : null; } catch (e) { parsed = null; }
      if (!parsed || !parsed.supported || parsed.isNoChord || !parsed.tones || !parsed.tones.length) {
        pending += ticksPerChord;
        return;
      }
      var rootPc = parsed.rootPc != null ? parsed.rootPc : 0;
      var base = 48 + rootPc; // C3..B3
      var intervals = (parsed.intervals && parsed.intervals.length) ? parsed.intervals
        : (parsed.tones || []).map(function (t) { return (typeof t === 'number') ? t : (((t.pc - rootPc) % 12 + 12) % 12); });
      var notes = intervals.map(function (iv) { return base + iv; });
      if (parsed.bassPc != null && parsed.bassPc !== rootPc) notes.push(36 + parsed.bassPc);
      notes = notes.filter(function (n, i, a) { return a.indexOf(n) === i; }).sort(function (a, b) { return a - b; });
      var first = true;
      notes.forEach(function (n) { event(first ? pending : 0, [0x90, n & 0x7f, 90]); first = false; totalNotes++; });
      pending = 0;
      var firstOff = true;
      notes.forEach(function (n) { event(firstOff ? ticksPerChord : 0, [0x80, n & 0x7f, 0]); firstOff = false; });
    });
    event(pending, [0xFF, 0x2F, 0x00]);
    var out = [];
    out = out.concat([0x4D, 0x54, 0x68, 0x64], u32be(6), [0, 0, 0, 1], [(ppq >> 8) & 255, ppq & 255]);
    out = out.concat([0x4D, 0x54, 0x72, 0x6B], u32be(track.length));
    out = out.concat(track);
    var u8 = new Uint8Array(out);
    try { u8._meta = { notes: totalNotes, chords: (chordTokens || []).length, ppq: ppq, beatsPerChord: beatsPerChord }; } catch (e) {}
    return u8;
  }
  function bytesToBase64(u8) {
    var b = bytesOf(u8);
    var bin = '';
    for (var i = 0; i < b.length; i++) bin += String.fromCharCode(b[i]);
    try { return btoa(bin); } catch (e) { return ''; }
  }

  root.ChordAITools = {
    VERSION: VERSION,
    YT_HISTORY_KEY: YT_HISTORY_KEY,
    SUPPORTED_YT_FORMATS: SUPPORTED_YT_FORMATS,
    parseYouTubeUrl: parseYouTubeUrl,
    recordYouTubeLookup: recordYouTubeLookup,
    readYouTubeHistory: readYouTubeHistory,
    clearYouTubeHistory: clearYouTubeHistory,
    inspectAudioBuffer: inspectAudioBuffer,
    hashBytes: hashBytes, hashText: hashText, quickHashBytes: quickHashBytes,
    getModelVersions: getModelVersions, buildAttribution: buildAttribution,
    analyzeText: analyzeText,
    buildAnalysisExport: buildAnalysisExport, buildAnalysisCSV: buildAnalysisCSV,
    buildCSV: buildCSV, csvEscape: csvEscape,
    buildMIDI: buildMIDI, bytesToBase64: bytesToBase64
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

