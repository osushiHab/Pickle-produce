/* =========================================================================
   Chord Drill Studio — theory.js
   Pure music-theory engine (no DOM, no network).
   - Chord symbol parser that NEVER rewrites the original display string.
   - Internal data model: { display, root, quality, notes, bass, intervals, ... }
     with enharmonic spelling separated from internal pitch classes (0-11).
   - Diatonic / degree / function analysis that respects harmonic context.
   - ChordTube paste-text parser (bar numbers, full-width spaces, sections,
     N.C., original spellings fully preserved).
   - Structured progression events (startBeat / endBeat / beats / measure/key/notes).
   Works in browsers (window.Theory) and CommonJS.
   ========================================================================= */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.Theory = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';

  var LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  var LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  var SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  var PC_NAMES = ['C', 'C#/Db', 'D', 'D#/Eb', 'E', 'F', 'F#/Gb', 'G', 'G#/Ab', 'A', 'A#/Bb', 'B'];

  /* ---------------------------------------------------------------- helpers */
  function normAcc(s) {
    return String(s == null ? '' : s).replace(/♯/g, '#').replace(/♭/g, 'b').replace(/＃/g, '#').replace(/ｂ/g, 'b');
  }
  function noteToPc(name) {
    if (!name) return null;
    var m = /^([A-Ga-g])([#b]{0,2})$/.exec(normAcc(name).trim());
    if (!m) return null;
    var pc = LETTER_PC[m[1].toUpperCase()];
    for (var i = 0; i < m[2].length; i++) pc += m[2][i] === '#' ? 1 : -1;
    return ((pc % 12) + 12) % 12;
  }
  function noteLetterOf(name) {
    var m = /^([A-Ga-g])/.exec(normAcc(name || '').trim());
    return m ? m[1].toUpperCase() : null;
  }
  function accString(diff) {
    if (!diff) return '';
    var c = diff > 0 ? '#' : 'b';
    var out = '';
    for (var i = 0; i < Math.abs(diff); i++) out += c;
    return out;
  }
  function spell(rootLetter, rootPc, targetPc, step) {
    var li = LETTERS.indexOf(rootLetter);
    if (li < 0) li = 0;
    var letter = LETTERS[((li + step) % 7 + 7) % 7];
    var natural = LETTER_PC[letter];
    var diff = targetPc - natural;
    while (diff > 6) diff -= 12;
    while (diff < -6) diff += 12;
    if (diff > 2 || diff < -2) {
      // Fall back to the common sharp/flat name for pathological spellings.
      return (diff === 3 || diff < -2) ? FLAT_NAMES[targetPc] : SHARP_NAMES[targetPc];
    }
    return letter + accString(diff);
  }
  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }
  function uniq(arr) {
    var seen = {}, out = [];
    for (var i = 0; i < arr.length; i++) if (!seen[arr[i]]) { seen[arr[i]] = 1; out.push(arr[i]); }
    return out;
  }

  /* ------------------------------------------------------------ tone facts
     pc relative to root (0-11) -> default letter step & role for spelling. */
  var ROLE_ORDER = { root: 0, third: 10, sus: 12, fifth: 20, seventh: 40, tension: 50 };
  var BASE_TONE = {
    root: { pc: 0, step: 0, label: 'R', role: 'root', group: 'root', order: 0 },
    thirdMaj: { pc: 4, step: 2, label: '3', role: 'third', group: 'third', order: 10 },
    thirdMin: { pc: 3, step: 2, label: '♭3', role: 'third', group: 'third', order: 10 },
    fifth: { pc: 7, step: 4, label: '5', role: 'fifth', group: 'fifth', order: 20 },
    fifthFlat: { pc: 6, step: 4, label: '♭5', role: 'fifth', group: 'fifth', order: 20 },
    fifthSharp: { pc: 8, step: 4, label: '♯5', role: 'fifth', group: 'fifth', order: 20 },
    sixth: { pc: 9, step: 5, label: '6', role: 'tension', group: 'tension', order: 45 },
    seventhMin: { pc: 10, step: 6, label: '♭7', role: 'seventh', group: 'seventh', order: 40 },
    seventhMaj: { pc: 11, step: 6, label: '7', role: 'seventh', group: 'seventh', order: 40 },
    seventhDim: { pc: 9, step: 6, label: '♭♭7', role: 'seventh', group: 'seventh', order: 41 },
    sus2: { pc: 2, step: 1, label: 'sus2', role: 'tension', group: 'tension', order: 12 },
    sus4: { pc: 5, step: 3, label: 'sus4', role: 'tension', group: 'tension', order: 12 }
  };
  // Tension / modifier tone definitions
  var TENSION_TONE = {
    b9: { pc: 1, step: 1, label: '♭9', role: 'tension', group: 'tension', order: 52 },
    '9': { pc: 2, step: 1, label: '9', role: 'tension', group: 'tension', order: 50 },
    '#9': { pc: 3, step: 1, label: '♯9', role: 'tension', group: 'tension', order: 54 },
    '11': { pc: 5, step: 3, label: '11', role: 'tension', group: 'tension', order: 56 },
    '#11': { pc: 6, step: 3, label: '♯11', role: 'tension', group: 'tension', order: 58 },
    b13: { pc: 8, step: 5, label: '♭13', role: 'tension', group: 'tension', order: 60 },
    '13': { pc: 9, step: 5, label: '13', role: 'tension', group: 'tension', order: 57 },
    b5: { pc: 6, step: 4, label: '♭5', role: 'fifth', group: 'fifth', order: 20 },
    '#5': { pc: 8, step: 4, label: '♯5', role: 'fifth', group: 'fifth', order: 20 },
    add9: { pc: 2, step: 1, label: '9', role: 'tension', group: 'tension', order: 50 },
    add11: { pc: 5, step: 3, label: '11', role: 'tension', group: 'tension', order: 56 },
    add13: { pc: 9, step: 5, label: '13', role: 'tension', group: 'tension', order: 57 },
    'add#11': { pc: 6, step: 3, label: '♯11', role: 'tension', group: 'tension', order: 58 },
    addb9: { pc: 1, step: 1, label: '♭9', role: 'tension', group: 'tension', order: 52 },
    addb13: { pc: 8, step: 5, label: '♭13', role: 'tension', group: 'tension', order: 60 },
    add6: { pc: 9, step: 5, label: '6', role: 'tension', group: 'tension', order: 45 }
  };
  function mkTone(def) { return { pc: def.pc, step: def.step, label: def.label, role: def.role, group: def.group, order: def.order }; }
  function cloneTone(t) { return { pc: t.pc, step: t.step, label: t.label, role: t.role, group: t.group, order: t.order }; }

  var BASE_QUALITY = {
    maj: { suffix: '', label: 'メジャー', en: 'Major', jp: 'メジャー（長三和音）',
      tones: ['root', 'thirdMaj', 'fifth'] },
    min: { suffix: 'm', label: 'マイナー', en: 'Minor', jp: 'マイナー（短三和音）',
      tones: ['root', 'thirdMin', 'fifth'] },
    dim: { suffix: 'dim', label: 'ディミニッシュ', en: 'Diminished', jp: 'ディミニッシュ（減三和音）',
      tones: ['root', 'thirdMin', 'fifthFlat'] },
    aug: { suffix: 'aug', label: 'オーギュメント', en: 'Augmented', jp: 'オーギュメント（増三和音）',
      tones: ['root', 'thirdMaj', 'fifthSharp'] },
    sus2: { suffix: 'sus2', label: 'サスペンデッド2', en: 'Sus2', jp: 'サスペンデッドセカンド',
      tones: ['root', 'sus2', 'fifth'] },
    sus4: { suffix: 'sus4', label: 'サスペンデッド4', en: 'Sus4', jp: 'サスペンデッドフォース',
      tones: ['root', 'sus4', 'fifth'] },
    power: { suffix: '5', label: 'パワーコード', en: 'Power chord', jp: 'パワーコード（5度）',
      tones: ['root', 'fifth'] },
    dom7: { suffix: '7', label: 'セブンス', en: 'Dominant 7th', jp: 'ドミナントセブンス',
      tones: ['root', 'thirdMaj', 'fifth', 'seventhMin'] },
    maj7: { suffix: 'maj7', label: 'メジャーセブンス', en: 'Major 7th', jp: 'メジャーセブンス',
      tones: ['root', 'thirdMaj', 'fifth', 'seventhMaj'] },
    min7: { suffix: 'm7', label: 'マイナーセブンス', en: 'Minor 7th', jp: 'マイナーセブンス',
      tones: ['root', 'thirdMin', 'fifth', 'seventhMin'] },
    m7b5: { suffix: 'm7b5', label: 'ハーフディミニッシュ', en: 'Half-diminished 7th', jp: 'ハーフディミニッシュ（マイナーセブンスフラットファイブ）',
      tones: ['root', 'thirdMin', 'fifthFlat', 'seventhMin'] },
    dim7: { suffix: 'dim7', label: 'ディミニッシュセブンス', en: 'Diminished 7th', jp: 'ディミニッシュセブンス',
      tones: ['root', 'thirdMin', 'fifthFlat', 'seventhDim'] },
    mmaj7: { suffix: 'mM7', label: 'マイナーメジャーセブンス', en: 'Minor Major 7th', jp: 'マイナーメジャーセブンス',
      tones: ['root', 'thirdMin', 'fifth', 'seventhMaj'] },
    aug7: { suffix: '7#5', label: 'オーギュメントセブンス', en: 'Augmented 7th', jp: 'オーギュメントセブンス（セブンスシャープファイブ）',
      tones: ['root', 'thirdMaj', 'fifthSharp', 'seventhMin'] },
    maj6: { suffix: '6', label: 'シックス', en: 'Sixth', jp: 'シックス（メジャーシックス）',
      tones: ['root', 'thirdMaj', 'fifth', 'sixth'] },
    min6: { suffix: 'm6', label: 'マイナーシックス', en: 'Minor 6th', jp: 'マイナーシックス',
      tones: ['root', 'thirdMin', 'fifth', 'sixth'] }
  };

  function baseTones(type) {
    var def = BASE_QUALITY[type] || BASE_QUALITY.maj;
    return def.tones.map(function (k) { return cloneTone(BASE_TONE[k]); });
  }
  function toneMap(tones) {
    var m = {};
    tones.forEach(function (t) { m[t.pc] = cloneTone(t); });
    return m;
  }
  function mapToTones(m) {
    return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) {
      if (a.order !== b.order) return a.order - b.order;
      return a.pc - b.pc;
    });
  }
  function findToneByRole(map, role) {
    var ks = Object.keys(map);
    for (var i = 0; i < ks.length; i++) if (map[ks[i]].role === role) return map[ks[i]];
    return null;
  }
  function replaceRole(map, role, newDef) {
    var old = findToneByRole(map, role);
    if (old) delete map[old.pc];
    if (newDef) map[newDef.pc] = cloneTone(newDef);
  }

  /* -------------------------------------------------------- chord parsing */
  var NO_CHORD_SET = { 'NC': 1, 'N.C': 1, 'NOCHORD': 1, 'NOC': 1, '-': 1, '—': 1, '−': 1, '×': 1, 'MUTE': 1, 'None': 1 };

  function unsupported(raw, reason, rootName) {
    return {
      display: raw, raw: raw, supported: false, unsupported: true, isNoChord: false,
      root: rootName || null, rootPc: rootName ? noteToPc(rootName) : null,
      quality: 'unsupported', qualityLabel: '未対応表記', label: '未対応表記', jpName: '未対応表記',
      notes: [], bass: null, bassPc: null, intervals: [], tones: [],
      isSlash: false, canonical: raw,
      reason: reason || '自動解析に未対応のコード表記です。元の表記のまま保持しています。'
    };
  }

  function parseChord(input) {
    var rawOuter = (input == null ? '' : String(input)).trim();
    if (!rawOuter) return unsupported('', '空のコード表記です。');
    // Parenthesised continuation chord from ChordTube: "(Am7)" is parsed as Am7
    // while the original display keeps the parentheses.
    var parenWrap = false;
    var raw = rawOuter;
    var wrapM = /^[（(]\s*([^()（）]+?)\s*[)）]$/.exec(rawOuter);
    if (wrapM) { parenWrap = true; raw = wrapM[1].trim(); }
    var compact = normAcc(raw).toUpperCase().replace(/[\s.]/g, '');
    if (NO_CHORD_SET[compact] || NO_CHORD_SET[normAcc(raw).toUpperCase()] || /^N\.?C\.?$/.test(compact) || /^NO\s*CHORD$/i.test(raw)) {
      return {
        display: rawOuter, raw: rawOuter, supported: true, unsupported: false, isNoChord: true, parenthesized: parenWrap,
        root: null, rootPc: null, quality: 'N.C.', qualityLabel: 'コードなし (N.C.)', label: 'コードなし (N.C.)',
        jpName: 'コードなし (N.C.)', notes: [], bass: null, bassPc: null, intervals: [], tones: [],
        isSlash: false, canonical: 'N.C.', reason: ''
      };
    }
    var norm = normAcc(raw);
    var m = /^([A-Ga-g])([#b]?)(.*)$/.exec(norm);
    if (!m) return unsupported(rawOuter, 'ルート音（A〜G）から始まらないため解析できません。', null);
    var rootDisplay = m[1].toUpperCase() + m[2];
    var rootLetter = m[1].toUpperCase();
    var rootPc = noteToPc(rootDisplay);
    var rest = m[3];

    // slash / on chord
    var bassDisplay = null;
    var body = rest;
    var slashM = /^(.*)\/([A-Ga-g][#b]?)$/.exec(rest);
    if (slashM) {
      body = slashM[1];
      bassDisplay = slashM[2].charAt(0).toUpperCase() + slashM[2].slice(1);
    }

    // parentheses
    var parenTokens = [];
    var parenOk = true;
    var bodyClean = body.replace(/\(([^)]*)\)/g, function (_, inner) {
      inner.split(/[,\s、]+/).forEach(function (t) { if (t) parenTokens.push(t); });
      return '';
    });
    if (/[()]/.test(bodyClean)) parenOk = false;
    bodyClean = bodyClean.trim();

    if (!parenOk) return unsupported(rawOuter, '括弧の対応が不正です。', rootDisplay);

    // If the core quality is written inside parentheses: C(maj7), Cm(maj7), C(sus4)...
    var work = bodyClean;
    // Parenthesised bare numbers are additive tensions: Am7(11) = Am7 + 11th (no 9th added).
    var modsExtra = parenTokens.map(function (t) {
      var tl = t.toLowerCase();
      if (tl === '11') return 'add11';
      if (tl === '9') return 'add9';
      if (tl === '13') return 'add13';
      if (tl === '6') return 'add6';
      return t;
    });
    if (!work && modsExtra.length) {
      // C(9), C(11) etc. -> additive tension on the default major triad; C(maj7), C(add9) -> core body
      if (parenTokens.every(function (t) { return /^[0-9]+$/.test(t); })) {
        work = '';
      } else {
        work = parenTokens.join('');
        modsExtra = [];
      }
    } else if (/^m$/i.test(work) && modsExtra.length && /^(maj7|M7|Maj7|Δ7|Δ|ma7|maj9|M9)$/.test(modsExtra[0])) {
      var inner = modsExtra.shift();
      if (inner === 'maj7' || inner === 'M7' || inner === 'Maj7' || inner === 'Δ7' || inner === 'Δ' || inner === 'ma7') work = 'mM7';
      else work = 'mM9';
    }

    var w = work;
    var core = null;       // { type, ext }
    var mods = '';
    var unknown = false;
    var mm;

    function take(type, ext) { core = { type: type, ext: ext || null }; }

    if ((mm = /^(m7[b\-]5|min7b5|ø7?|ø)(.*)$/i.exec(w)) && /^(m7|min7|ø)/i.test(w)) {
      take('m7b5'); mods = mm[2];
    } else if ((mm = /^(dim7|°7|o7)(.*)$/i.exec(w))) {
      take('dim7'); mods = mm[2];
    } else if ((mm = /^(dim|°|°)(.*)$/i.exec(w))) {
      take('dim'); mods = mm[2];
    } else if ((mm = /^(aug7|\+7)(.*)$/i.exec(w))) {
      take('aug7'); mods = mm[2];
    } else if ((mm = /^(aug|\+)(.*)$/i.exec(w))) {
      take('aug'); mods = mm[2];
    } else if ((mm = /^(mMaj9|mM9)(.*)$/.exec(w))) {
      take('mmaj7', '9'); mods = mm[2];
    } else if ((mm = /^(mMaj7|mM7|mMaj|minmaj7|mmaj7|mm7)(.*)$/.exec(w))) {
      take('mmaj7'); mods = mm[2];
    } else if ((mm = /^(maj|Maj|MAJ|M|Δ)(13|11|9|7)?(.*)$/.exec(w))) {
      var majTok = mm[1], majExt = mm[2] || null, after = mm[3];
      if (majExt) { take('maj7', majExt); }
      else if (majTok === 'M' || majTok === 'Δ') { take('maj7'); }
      else { take('maj'); }
      mods = after;
    } else if ((mm = /^(min|mi|m)(13|11|9|7|6)?(.*)$/.exec(w))) {
      var minExt = mm[2] || null;
      if (minExt === '7') { take('min7'); mods = mm[3]; }
      else if (minExt === '9' || minExt === '11' || minExt === '13') { take('min7', minExt); mods = mm[3]; }
      else if (minExt === '6') {
        // m6/9 is an alias for m6(9) (ChordTube writes m6(9)).
        if (/^\/9/.test(mm[3] || '')) { take('min6'); mods = 'add9' + mm[3].slice(2); }
        else { take('min6'); mods = mm[3]; }
      }
      else { take('min'); mods = mm[3]; }
    } else if ((mm = /^(6\/9|69)(.*)$/.exec(w))) {
      take('maj6'); mods = 'add9' + mm[2];
    } else if ((mm = /^(6)(.*)$/.exec(w))) {
      take('maj6'); mods = mm[2];
    } else if ((mm = /^(sus2)(.*)$/i.exec(w))) {
      take('sus2'); mods = mm[2];
    } else if ((mm = /^(sus4|sus)(.*)$/i.exec(w))) {
      take('sus4'); mods = mm[2];
    } else if ((mm = /^(13|11|9|7)(.*)$/.exec(w))) {
      var d = mm[1];
      take('dom7', d === '7' ? null : d); mods = mm[2];
    } else if ((mm = /^(5)(.*)$/.exec(w)) && !/^[b#]/.test(mm[2] || '')) {
      take('power'); mods = mm[2];
    } else {
      // no explicit core: assume major triad and parse all as modifiers (add9, b5, 7, 9 ...)
      take('maj'); mods = w;
    }

    if (!core) { unknown = true; core = { type: 'maj', ext: null }; }

    // Feature state used to compute canonical suffix
    var feat = { adds: [], alts: [], sus: null, no3: false, no5: false, no7: false, sixAdded: false, ext: core.ext, type: core.type };
    var tones = toneMap(baseTones(core.type));

    function getRoleTone(role) { return findToneByRole(tones, role); }

    function applySeventh(kind) {
      // kind: 'min' | 'maj'
      if (kind === 'maj') replaceRole(tones, 'seventh', BASE_TONE.seventhMaj);
      else replaceRole(tones, 'seventh', BASE_TONE.seventhMin);
    }
    function applyExtension(ext) {
      if (!ext) return;
      if (ext === '9') {
        if (!getRoleTone('seventh')) applySeventh(core.type === 'maj7' || core.type === 'mmaj7' ? 'maj' : 'min');
        tones[2] = cloneTone(TENSION_TONE['9']);
      } else if (ext === '11') {
        if (!getRoleTone('seventh')) applySeventh(core.type === 'maj7' || core.type === 'mmaj7' ? 'maj' : 'min');
        tones[2] = cloneTone(TENSION_TONE['9']);
        tones[5] = cloneTone(TENSION_TONE['11']);
      } else if (ext === '13') {
        if (!getRoleTone('seventh')) applySeventh(core.type === 'maj7' || core.type === 'mmaj7' ? 'maj' : 'min');
        tones[2] = cloneTone(TENSION_TONE['9']);
        tones[9] = cloneTone(TENSION_TONE['13']);
      }
    }

    // Core extensions (9/11/13/6)
    if (core.ext === '9' || core.ext === '11' || core.ext === '13') applyExtension(core.ext);

    // Modifier parser
    var remaining = (mods || '') + (modsExtra.length ? modsExtra.join('') : '');
    // tokens originally in parentheses may include bare 'add' etc.
    var guard = 0;
    while (remaining && guard++ < 24) {
      remaining = remaining.trim();
      if (!remaining) break;
      if ((mm = /^(add#11|addb9|addb13|add9|add2|add11|add4|add13|add6)/i.exec(remaining))) {
        var a = mm[1].toLowerCase().replace(/^add2$/, 'add9').replace(/^add4$/, 'add11');
        var def = TENSION_TONE[a];
        if (def) tones[def.pc] = cloneTone(def);
        if (a === 'add9') feat.adds.push('add9');
        else if (a === 'add11') feat.adds.push('add11');
        else if (a === 'add13') feat.adds.push('add13');
        else if (a === 'add#11') feat.adds.push('add#11');
        else if (a === 'addb9') feat.adds.push('addb9');
        else if (a === 'addb13') feat.adds.push('addb13');
        else feat.adds.push(a);
        remaining = remaining.slice(mm[1].length);
      } else if ((mm = /^(sus2|sus4|sus)/i.exec(remaining))) {
        var sKind = mm[1].toLowerCase() === 'sus2' ? 2 : 4;
        replaceRole(tones, 'third', null);
        if (sKind === 2) tones[2] = cloneTone(BASE_TONE.sus2);
        else tones[5] = cloneTone(BASE_TONE.sus4);
        feat.sus = sKind;
        remaining = remaining.slice(mm[1].length);
      } else if ((mm = /^(no3|omit3|no5|omit5|no7|omit7|no9|omit9)/i.exec(remaining))) {
        var no = mm[1].toLowerCase();
        if (/3/.test(no)) { replaceRole(tones, 'third', null); feat.no3 = true; }
        if (/5/.test(no)) { replaceRole(tones, 'fifth', null); feat.no5 = true; }
        if (/7/.test(no)) { replaceRole(tones, 'seventh', null); feat.no7 = true; }
        if (/9/.test(no) && tones[2]) delete tones[2];
        remaining = remaining.slice(mm[1].length);
      } else if ((mm = /^(alt)/i.exec(remaining))) {
        // "Calt" is the standard short form of a dominant altered chord: treat it as dom7 (+alt) so the
        // quality label / canonical / harmony analysis match "C7alt" (notes stay C E G# Bb Db D#).
        if (core.type === 'maj') { core.type = 'dom7'; feat.type = 'dom7'; tones = toneMap(baseTones('dom7')); }
        replaceRole(tones, 'fifth', TENSION_TONE['#5']);
        if (!getRoleTone('seventh')) applySeventh('min');
        tones[1] = cloneTone(TENSION_TONE.b9);
        if (!tones[3]) tones[3] = cloneTone(TENSION_TONE['#9']);
        feat.alts.push('alt');
        remaining = remaining.slice(3);
      } else if ((mm = /^(b5|-5|#5|\+5|b9|-9|#9|\+9|#11|b11|b13|#13|b6|#6)/i.exec(remaining))) {
        var altRaw = mm[1].toLowerCase();
        var alt = altRaw.replace(/^-5$/, 'b5').replace(/^\+5$/, '#5').replace(/^-9$/, 'b9').replace(/^\+9$/, '#9').replace(/^b11$/, '#11').replace(/^#13$/, 'b13').replace(/^b6$/, 'b13').replace(/^#6$/, 'b13');
        if (alt === 'b5') {
          replaceRole(tones, 'fifth', TENSION_TONE.b5);
          feat.alts.push('b5');
        } else if (alt === '#5') {
          replaceRole(tones, 'fifth', TENSION_TONE['#5']);
          if (feat.type === 'dom7') feat.type = 'aug7';
          feat.alts.push('#5');
        } else if (alt === 'b9') {
          tones[1] = cloneTone(TENSION_TONE.b9);
          if (tones[2] && tones[2].role === 'tension' && tones[2].label === '9') delete tones[2];
          feat.alts.push('b9');
        } else if (alt === '#9') {
          if (!tones[3] || tones[3].role !== 'third') tones[3] = cloneTone(TENSION_TONE['#9']);
          feat.alts.push('#9');
        } else if (alt === '#11') {
          if (tones[5] && tones[5].role === 'fifth') replaceRole(tones, 'fifth', null);
          tones[6] = cloneTone(TENSION_TONE['#11']);
          feat.alts.push('#11');
        } else if (alt === 'b13') {
          if (tones[8] && tones[8].role === 'fifth') replaceRole(tones, 'fifth', null);
          tones[8] = cloneTone(TENSION_TONE.b13);
          feat.alts.push('b13');
        }
        remaining = remaining.slice(mm[1].length);
      } else if ((mm = /^(maj7|Maj7|MAJ7|M7|ma7|Δ7|Δ|maj|M)(?![a-z])/.exec(remaining))) {
        switch (core.type) {
          case 'maj': core.type = 'maj7'; tones = toneMap(baseTones('maj7')); feat.type = 'maj7'; break;
          case 'min': core.type = 'mmaj7'; tones = toneMap(baseTones('mmaj7')); feat.type = 'mmaj7'; break;
          case 'dom7': replaceRole(tones, 'seventh', BASE_TONE.seventhMaj); core.type = 'maj7'; feat.type = 'maj7'; break;
          default: break;
        }
        remaining = remaining.slice(mm[1].length);
      } else if ((mm = /^(13|11|9|7|6)/.exec(remaining))) {
        var dg = mm[1];
        if (dg === '7') {
          if (!getRoleTone('seventh')) {
            if (core.type === 'maj') { core.type = 'dom7'; tones = toneMap(baseTones('dom7')); feat.type = 'dom7'; }
            else if (core.type === 'min') { core.type = 'min7'; tones = toneMap(baseTones('min7')); feat.type = 'min7'; }
            else applySeventh('min');
          }
        } else if (dg === '6') {
          tones[9] = cloneTone(BASE_TONE.sixth);
          if (core.type === 'maj') { core.type = 'maj6'; feat.type = 'maj6'; }
          else if (core.type === 'min') { core.type = 'min6'; feat.type = 'min6'; }
          else if (feat.type === 'maj' || feat.type === 'min') { feat.type = feat.type === 'maj' ? 'maj6' : 'min6'; }
          else { feat.sixAdded = true; }
        } else {
          // extension 9/11/13 modifying current core
          feat.ext = dg;
          if (feat.type === 'maj') {
            core.type = 'maj7'; tones = toneMap(baseTones('maj7')); feat.type = 'maj7';
          } else if (feat.type === 'min') {
            core.type = 'min7'; tones = toneMap(baseTones('min7')); feat.type = 'min7';
          } else if (feat.type === 'dom7' || feat.type === 'maj7' || feat.type === 'min7') {
            // keep base seventh
          } else if (!getRoleTone('seventh')) {
            applySeventh('min');
          }
          applyExtension(dg);
        }
        remaining = remaining.slice(mm[1].length);
      } else if ((mm = /^(no|omit)/i.exec(remaining))) {
        unknown = true; break;
      } else {
        unknown = true; break;
      }
    }
    if (unknown || remaining.trim()) {
      return unsupported(rawOuter, '「' + rawOuter + '」は自動解析に未対応の表記です（解釈できない要素: ' + (remaining || '不明') + '）。元の表記のまま保持しています。', rootDisplay);
    }

    // Build output tones with proper enharmonic spelling
    var sortedTones = mapToTones(tones);
    // Ensure root tone exists (if someone wrote no3 etc root stays)
    if (!sortedTones.length || sortedTones[0].pc !== 0) sortedTones.unshift(cloneTone(BASE_TONE.root));
    var noteNames = sortedTones.map(function (t) {
      return spell(rootLetter, rootPc, (rootPc + t.pc) % 12, t.step);
    });
    var intervals = uniq(sortedTones.map(function (t) { return t.pc; })).sort(function (a, b) { return a - b; });
    var outTones = sortedTones.map(function (t, i) {
      return {
        note: noteNames[i], pc: (rootPc + t.pc) % 12, interval: t.pc,
        label: t.label, role: t.role, group: t.group,
        degreeName: (t.role === 'root' ? 'ルート' : t.role === 'third' ? '3度' : t.role === 'fifth' ? '5度' : t.role === 'seventh' ? '7度' : 'テンション')
      };
    });

    // quality & canonical suffix
    var baseDef = BASE_QUALITY[core.type] || BASE_QUALITY.maj;
    var suffix = baseDef.suffix;
    // M7(9) / m7(9) / 7(9) written with parentheses are the same chord as
    // maj9 / m9 / 9: normalize the extension so canonical keys, catalog
    // deduplication and saved learning stats agree with the short alias.
    var extNorm = (core.ext && core.ext !== '7') ? core.ext : null;
    if (!extNorm && !feat.sus && (core.type === 'maj7' || core.type === 'dom7' || core.type === 'min7')) {
      var ai9 = feat.adds.indexOf('add9');
      if (ai9 >= 0 && feat.alts.indexOf('b9') < 0) {
        extNorm = '9';
        feat.ext = '9';
        feat.adds.splice(ai9, 1);
      }
    }
    if (extNorm && extNorm !== '7' && (core.type === 'maj7' || core.type === 'dom7' || core.type === 'min7')) {
      if (core.type === 'maj7') suffix = 'maj' + extNorm;
      else if (core.type === 'dom7') suffix = extNorm;
      else if (core.type === 'min7') suffix = 'm' + extNorm;
    } else if (extNorm && core.type === 'mmaj7') {
      suffix = 'mM' + extNorm;
    }
    if (feat.adds.length) {
      uniq(feat.adds).sort().forEach(function (a) { suffix += a; });
    }
    if (feat.sixAdded) suffix += 'add6';
    uniq(feat.alts).sort().forEach(function (a) {
      if (a === '#5' && core.type === 'aug7') return; // already part of suffix
      suffix += a;
    });
    if (feat.sus && core.type !== 'sus2' && core.type !== 'sus4') suffix += 'sus' + feat.sus;
    if (feat.no3) suffix += 'no3';
    if (feat.no5) suffix += 'no5';
    if (feat.no7) suffix += 'no7';

    var rootCanon = rootDisplay.replace(/♭/g, 'b').replace(/♯/g, '#');
    var bassCanon = bassDisplay ? bassDisplay.replace(/♭/g, 'b').replace(/♯/g, '#') : null;
    var canonical = rootCanon + suffix + (bassCanon ? '/' + bassCanon : '');

    var qualityLabel = baseDef.label;
    if (core.ext === '9') qualityLabel = (core.type === 'maj7' ? 'メジャーナインス' : core.type === 'min7' ? 'マイナーナインス' : 'ナインス');
    if (core.ext === '11') qualityLabel = (core.type === 'maj7' ? 'メジャーイレブンス' : core.type === 'min7' ? 'マイナーイレブンス' : 'イレブンス');
    if (core.ext === '13') qualityLabel = (core.type === 'maj7' ? 'メジャーサーティンス' : core.type === 'min7' ? 'マイナーサーティンス' : 'サーティンス');
    if (feat.adds.length && core.type === 'maj') qualityLabel = feat.adds.indexOf('add9') >= 0 ? 'アドナインス' : qualityLabel + '（テンション付加）';
    if (feat.adds.length && core.type === 'min') qualityLabel = feat.adds.indexOf('add9') >= 0 ? 'マイナーアドナインス' : qualityLabel;
    if (feat.alts.length) qualityLabel += '（' + uniq(feat.alts).join('・') + '）';
    if (feat.sus && core.type !== 'sus2' && core.type !== 'sus4') qualityLabel = 'サスペンデッド' + (feat.sus === 2 ? '2' : '4') + (core.type === 'dom7' ? 'セブンス' : '');

    var bassPc = bassDisplay ? noteToPc(bassDisplay) : null;

    return {
      display: rawOuter, raw: rawOuter, supported: true, unsupported: false, isNoChord: false, parenthesized: parenWrap,
      root: rootDisplay, rootPc: rootPc,
      quality: suffix || 'maj', qualityKey: core.type, qualityLabel: qualityLabel, label: qualityLabel,
      jpName: qualityLabel, enName: baseDef.en,
      notes: noteNames, bass: bassDisplay, bassPc: bassPc,
      intervals: intervals, tones: outTones,
      isSlash: !!bassDisplay, isInversion: false, inversion: null,
      canonical: canonical, reason: '',
      _features: { type: core.type, ext: (feat.ext === '9' && (!core.ext || core.ext === '7')) ? '9' : core.ext, adds: feat.adds.slice(), alts: uniq(feat.alts), sus: feat.sus }
    };
  }

  /* --------------------------------------------------------- human features */
  function chordFeature(parsed) {
    if (!parsed) return '';
    if (parsed.isNoChord) return 'コードなし（無音）の指定です。';
    if (!parsed.supported) return '未対応表記のため特徴を自動表示できません。';
    var type = parsed.qualityKey || 'maj';
    var fr = parsed._features || {};
    var map = {
      maj: '明るく安定した基本の響き。',
      min: '切なく落ち着いた、哀愁のある響き。',
      dim: '不安定で緊張感のある、劇的な響き。',
      aug: '浮遊感と不思議な広がりを持つ響き。',
      sus2: '3度を2度に置き換えた、オープンで透明感のある響き。',
      sus4: '3度を4度に置き換えた、解決を待つような浮遊感のある響き。',
      power: 'ルートと5度だけの力強い響き。ロックの定番。',
      dom7: '緊張感があり、トニックへ解決したがるドミナントの響き。',
      maj7: '明るさと浮遊感のある、おしゃれで洗練された響き。',
      min7: '柔らかく切ない、都会的な響き。',
      m7b5: '不安定で切なさのある、ジャズで定番のハーフディミニッシュ。',
      dim7: '強い緊張感と劇的な解決感を持つディミニッシュセブンス。',
      mmaj7: 'マイナーの哀愁にメジャーセブンスの緊張が重なる、ミステリアスな響き。',
      aug7: 'オーギュメントの浮遊感にセブンスの緊張が加わった響き。',
      maj6: '爽やかでポップ、明るく軽やかな響き。',
      min6: '哀愁とメランコリックな美しさを併せ持つ響き。'
    };
    var text = map[type] || '個性的な響きを持つコードです。';
    if (fr.ext === '9') text += ' 9thのテンションが広がりを加えます。';
    if (fr.ext === '11') text += ' 11thのテンションが浮遊感を加えます。';
    if (fr.ext === '13') text += ' 13thのテンションが華やかさを加えます。';
    if (fr.adds && fr.adds.length) text += ' 付加音（' + fr.adds.join('・') + '）が色合いを加えます。';
    if (fr.alts && fr.alts.length) text += ' 変化音（' + fr.alts.join('・') + '）が緊張を高めます。';
    return text;
  }

  /* ------------------------------------------------------------- key facts */
  var KEY_RE = /^([A-G][#b]?)\s*(major|major key|maj|メジャー|長調|m|min|minor|マイナー|短調|moll)?$/i;
  function parseKey(keyStr) {
    var s = normAcc(String(keyStr == null ? '' : keyStr).trim());
    var m = KEY_RE.exec(s);
    if (!m) return null;
    var tonic = m[1].charAt(0).toUpperCase() + m[1].slice(1);
    var suffix = (m[2] || '').toLowerCase();
    var mode = (/^(m|min|minor|マイナー|短調|moll)$/.test(suffix)) ? 'minor' : 'major';
    return {
      display: m[1] + (mode === 'minor' ? 'm' : ''),
      raw: String(keyStr).trim(),
      tonic: tonic, tonicPc: noteToPc(tonic), mode: mode,
      label: tonic + (mode === 'minor' ? ' マイナー' : ' メジャー')
    };
  }
  var MAJOR_STEPS = [0, 2, 4, 5, 7, 9, 11];
  var MINOR_STEPS = [0, 2, 3, 5, 7, 8, 10];

  // Diatonic table entries keyed by semitone offset from tonic
  var MAJOR_TABLE = {
    0: { degree: 1, roman: 'I', family: 'maj', fn: 'T', seventh: 'IM7', triadSymbol: '' },
    2: { degree: 2, roman: 'ii', family: 'min', fn: 'S', seventh: 'ii7', triadSymbol: 'm' },
    4: { degree: 3, roman: 'iii', family: 'min', fn: 'T', seventh: 'iii7', triadSymbol: 'm' },
    5: { degree: 4, roman: 'IV', family: 'maj', fn: 'S', seventh: 'IVM7', triadSymbol: '' },
    7: { degree: 5, roman: 'V', family: 'maj', fn: 'D', seventh: 'V7', triadSymbol: '' },
    9: { degree: 6, roman: 'vi', family: 'min', fn: 'T', seventh: 'vi7', triadSymbol: 'm' },
    11: { degree: 7, roman: 'vii°', family: 'dim', fn: 'D', seventh: 'vii7(b5)', triadSymbol: 'dim' }
  };
  var MINOR_TABLE = {
    0: { degree: 1, roman: 'i', family: 'min', fn: 'T', seventh: 'i7', triadSymbol: 'm', romanHarm: 'i' },
    2: { degree: 2, roman: 'ii°', family: 'dim', fn: 'S', seventh: 'ii7(b5)', triadSymbol: 'dim', romanHarm: 'ii°' },
    3: { degree: 3, roman: 'III', family: 'maj', fn: 'T', seventh: 'IIIM7', triadSymbol: '', romanHarm: 'III' },
    5: { degree: 4, roman: 'iv', family: 'min', fn: 'S', seventh: 'iv7', triadSymbol: 'm', romanHarm: 'iv' },
    7: { degree: 5, roman: 'v', family: 'min', fn: 'D', seventh: 'v7', triadSymbol: 'm', romanHarm: 'V' },
    8: { degree: 6, roman: 'VI', family: 'maj', fn: 'S', seventh: 'VIM7', triadSymbol: '', romanHarm: 'VI' },
    10: { degree: 7, roman: 'VII', family: 'maj', fn: 'D', seventh: 'VII7', triadSymbol: '', romanHarm: 'VII' },
    11: { degree: 7, roman: 'vii°', family: 'dim', fn: 'D', seventh: 'vii°7', triadSymbol: 'dim', romanHarm: 'vii°' }
  };
  var FN_LABEL = {
    T: 'トニック（主和音）',
    S: 'サブドミナント（下属和音）',
    D: 'ドミナント（属和音）',
    '': '—'
  };

  function familyOf(parsed) {
    if (!parsed || !parsed.supported || parsed.isNoChord) return null;
    var t = parsed.qualityKey;
    if (t === 'dom7') return 'dom';
    if (t === 'maj' || t === 'maj7' || t === 'maj6') return 'maj';
    if (t === 'min' || t === 'min7' || t === 'min6' || t === 'mmaj7') return 'min';
    if (t === 'dim' || t === 'dim7' || t === 'm7b5') return 'dim';
    if (t === 'aug' || t === 'aug7') return 'aug';
    if (t === 'sus2' || t === 'sus4') return 'sus';
    if (t === 'power') return 'power';
    return 'other';
  }

  function romanForDisposition(entry, parsed, key) {
    var fr = parsed._features || {};
    var base = entry.roman;
    // strip degree circle for extension suffix
    var rootRoman = base.replace(/[°]/g, '');
    var suffix = '';
    var type = parsed.qualityKey;
    if (type === 'maj7') suffix = 'M7';
    else if (type === 'min7' || type === 'mmaj7') suffix = '7';
    else if (type === 'dom7') suffix = '7';
    else if (type === 'maj6') suffix = '6';
    else if (type === 'min6') suffix = '6';
    else if (type === 'm7b5') suffix = '7(b5)';
    else if (type === 'dim7') suffix = '°7';
    else if (type === 'dim') suffix = '°';
    if (fr.ext === '9' && type === 'maj7') suffix = 'M7(9)';
    else if (fr.ext === '9' && (type === 'min7' || type === 'mmaj7')) suffix = '7(9)';
    else if (fr.ext === '9') suffix = '7(9)';
    else if (fr.ext === '11' && type === 'maj7') suffix = 'M7(11)';
    else if (fr.ext === '11') suffix = '11';
    else if (fr.ext === '13' && type === 'maj7') suffix = 'M7(13)';
    else if (fr.ext === '13') suffix = '13';
    if (type === 'mmaj7' && fr.ext === '9') suffix = '7(9)';
    if (type === 'm7b5') suffix = '7(b5)';
    if (fr.adds && fr.adds.length) {
      var adds = fr.adds.slice();
      // ChordTube degree style: X(9) / X(11) / X(13) instead of add9 strings.
      if (adds.indexOf('add9') >= 0 && (type === 'maj6' || type === 'min6' || type === 'sus4')) {
        suffix = suffix.replace(/^(M7|m7|7)?$/, function (m0) { return (m0 || '') + '('; }) + '9)';
        adds = adds.filter(function (a) { return a !== 'add9'; });
      }
      if (adds.indexOf('add9') >= 0 && type === 'maj7' && suffix === 'M7') { suffix = 'M7(9)'; adds = adds.filter(function (a) { return a !== 'add9'; }); }
      if (adds.indexOf('add9') >= 0 && type === 'min7' && suffix === '7') { suffix = '7(9)'; adds = adds.filter(function (a) { return a !== 'add9'; }); }
      if (adds.indexOf('add9') >= 0 && type === 'mmaj7' && suffix === '7') { suffix = '7(9)'; adds = adds.filter(function (a) { return a !== 'add9'; }); }
      if (adds.indexOf('add11') >= 0 && type === 'min7' && suffix === '7') { suffix = '7(11)'; adds = adds.filter(function (a) { return a !== 'add11'; }); }
      if (adds.indexOf('add13') >= 0 && type === 'min7' && suffix === '7') { suffix = '7(13)'; adds = adds.filter(function (a) { return a !== 'add13'; }); }
      if (adds.indexOf('add13') >= 0 && type === 'maj7' && suffix === 'M7') { suffix = 'M7(13)'; adds = adds.filter(function (a) { return a !== 'add13'; }); }
      suffix += adds.join('');
    }
    if (fr.alts && fr.alts.length) suffix += fr.alts.join('');
    if (type === 'sus4') suffix = 'sus4';
    if (type === 'sus2') suffix = 'sus2';
    if (fr.sus && type !== 'sus2' && type !== 'sus4') suffix += 'sus' + fr.sus;
    if (entry.roman.indexOf('°') >= 0 && (type === 'dim' || type === 'm7b5')) base = entry.roman;
    var roman = (entry.roman.indexOf('°') >= 0 && type === 'dim') ? entry.roman : rootRoman + suffix;
    if (parsed.bass) roman += '/' + parsed.bass;
    return roman;
  }

  /* ---------------------------------------------- ChordTube notation name
     Internal `canonical` stays stable (saved learning keys, library ids,
     compatibility), while every visible chord symbol follows ChordTube's
     spelling: M7 (not maj7), M7(9) (not maj9), m7(9) (not m9), 7(9) (not 9),
     6(9) / m6(9) (not 6/9), m7(b5) (not m7b5 / ø7), 7(b9) / 7(#9) / 7(#11) /
     7(b13) / 7(#5) / 7(b5), M7(#11), M7(13), m7(11), m7(13), mM7(9),
     sus4(9), 7sus4(9). Unsupported / N.C. keep their raw display unchanged. */
  function chordTubeSuffix(p) {
    var fr = p._features || {};
    var type = p.qualityKey || 'maj';
    var ext = fr.ext || null;
    if (ext === '7') ext = null; // M7 / maj7 matched as extension '7' in the parser
    var adds = (fr.adds || []).slice();
    var alts = (fr.alts || []).slice();
    var sus = fr.sus || null;
    var base = '';
    switch (type) {
      case 'maj': base = ''; break;
      case 'min': base = 'm'; break;
      case 'dim': base = 'dim'; break;
      case 'aug': base = 'aug'; break;
      case 'sus2': base = 'sus2'; break;
      case 'sus4': base = 'sus4'; break;
      case 'power': base = '5'; break;
      case 'dom7': base = '7'; break;
      case 'maj7': base = 'M7'; break;
      case 'min7': base = 'm7'; break;
      case 'm7b5': base = 'm7(b5)'; break;
      case 'dim7': base = 'dim7'; break;
      case 'mmaj7': base = 'mM7'; break;
      case 'aug7': base = '7(#5)'; break;
      case 'maj6': base = '6'; break;
      case 'min6': base = 'm6'; break;
      default: base = '';
    }
    // Sus chords / sus modifier on dominant seventh
    var susTxt = '';
    if (sus && type !== 'sus2' && type !== 'sus4') susTxt = 'sus' + sus;
    if (type === 'dom7') {
      if (susTxt) {
        if (ext === '9') { base = '7' + susTxt + '(9)'; ext = null; }
        else if (ext) { base = '7' + susTxt + '(' + ext + ')'; ext = null; }
        else base = '7' + susTxt;
        susTxt = '';
      } else if (ext === '9') {
        if (alts.indexOf('b9') >= 0) ext = null; // 9th is replaced by b9
        else { base = '7(9)'; ext = null; }
      } else if (ext === '11') { base = '11'; ext = null; }
      else if (ext === '13') { base = '13'; ext = null; }
    } else if (type === 'maj7') {
      if (ext === '9') { base = 'M7(9)'; ext = null; }
      else if (ext === '11') { base = 'M7(11)'; ext = null; }
      else if (ext === '13') { base = 'M7(13)'; ext = null; }
    } else if (type === 'min7') {
      if (ext === '9') { base = 'm7(9)'; ext = null; }
      else if (ext === '11') { base = 'm11'; ext = null; }
      else if (ext === '13') { base = 'm13'; ext = null; }
    } else if (type === 'mmaj7') {
      if (ext === '9') { base = 'mM7(9)'; ext = null; }
    }
    if (susTxt) base += susTxt;
    // Additive tensions mapped to ChordTube parenthesised spellings
    function takeAdd(name) {
      var i = adds.indexOf(name);
      if (i >= 0) { adds.splice(i, 1); return true; }
      return false;
    }
    if (type === 'maj6' && takeAdd('add9')) base = '6(9)';
    else if (type === 'min6' && takeAdd('add9')) base = 'm6(9)';
    else if (type === 'sus4' && takeAdd('add9')) base = 'sus4(9)';
    else if (type === 'dom7' && base === '7sus4' && takeAdd('add9')) base = '7sus4(9)';
    else if (type === 'dom7' && base === '7' && takeAdd('add9') && alts.indexOf('b9') < 0) base = '7(9)';
    else if (type === 'maj7' && base === 'M7' && takeAdd('add9')) base = 'M7(9)';
    else if (type === 'maj7' && base === 'M7' && takeAdd('add13')) base = 'M7(13)';
    else if (type === 'min7' && base === 'm7' && takeAdd('add9')) base = 'm7(9)';
    else if (type === 'min7' && base === 'm7' && takeAdd('add11')) base = 'm7(11)';
    else if (type === 'min7' && base === 'm7' && takeAdd('add13')) base = 'm7(13)';
    else if (type === 'mmaj7' && base === 'mM7' && takeAdd('add9')) base = 'mM7(9)';
    ['addb9', 'add9', 'add#11', 'add11', 'addb13', 'add13', 'add6'].forEach(function (a) {
      if (takeAdd(a)) base += a;
    });
    // Altered tensions
    if (alts.indexOf('alt') >= 0) {
      base = (type === 'dom7' ? '7alt' : base + 'alt');
      alts = [];
    }
    var altList = [];
    alts.forEach(function (a) {
      if (a === '#5' && (type === 'aug7' || base === '7(#5)')) return; // already in base
      if (altList.indexOf(a) < 0) altList.push(a);
    });
    if (altList.length) {
      if (base === '11' || base === '13') base = base + '(' + altList.join(',') + ')';
      else if (base === '7') base = '7(' + altList.join(',') + ')';
      else if (/^7\(9\)$/.test(base)) base = '7(9,' + altList.join(',') + ')';
      else base += '(' + altList.join(',') + ')';
    }
    // Omissions keep their suffix (no3 / no5 / no7)
    var q = p.quality || '';
    ['no3', 'no5', 'no7'].forEach(function (no) { if (q.indexOf(no) >= 0 && base.indexOf(no) < 0) base += no; });
    if (type === 'm7b5' || /^m7b5/.test(q)) {
      // ensure half-diminished always uses the ChordTube m7(b5) spelling
      base = base.replace(/m7b5/g, 'm7(b5)');
    }
    return base;
  }

  function chordTubeName(input) {
    var p = typeof input === 'string' ? parseChord(input) : input;
    if (!p) return '';
    if (!p.supported || p.isNoChord) return p.display != null ? p.display : '';
    return p.root + chordTubeSuffix(p) + (p.bass ? '/' + p.bass : '');
  }

  function analyzeChord(chordInput, keyInput) {
    var parsed = typeof chordInput === 'string' ? parseChord(chordInput) : chordInput;
    var key = typeof keyInput === 'object' && keyInput ? keyInput : parseKey(keyInput || 'C');
    if (!key) key = parseKey('C');
    var base = {
      chord: parsed.display, parsed: parsed, key: key, keyLabel: key.label,
      supported: parsed.supported, isNoChord: !!parsed.isNoChord,
      diatonic: false, degree: null, roman: '—', romanDisplay: '—',
      function: '', functionLabel: '—', category: 'outside', categoryLabel: 'スケール外',
      label: '—', description: '',
      slash: null,
      contextNote: 'コードの機能は前後の進行によって変わります。ここでの分析は単体コードとキーからの目安です。'
    };
    if (parsed.isNoChord) {
      base.category = 'no-chord'; base.categoryLabel = 'コードなし';
      base.label = 'N.C.（コードなし）'; base.description = 'この位置はコードが鳴りません。休符やブレイクとして扱われます。';
      return base;
    }
    if (!parsed.supported) {
      base.category = 'unsupported'; base.categoryLabel = '未対応表記';
      base.label = '未対応表記'; base.roman = '未対応'; base.romanDisplay = '未対応';
      base.description = parsed.reason || 'この表記は自動解析に未対応です。';
      return base;
    }

    var rootOffset = ((parsed.rootPc - key.tonicPc) % 12 + 12) % 12;
    var table = key.mode === 'minor' ? MINOR_TABLE : MAJOR_TABLE;
    var inScale = !!(key.mode === 'minor' ? MINOR_TABLE[rootOffset] : MAJOR_TABLE[rootOffset]);
    var entry = (key.mode === 'minor' ? MINOR_TABLE[rootOffset] : MAJOR_TABLE[rootOffset]) || null;
    var fam = familyOf(parsed);
    var isSlashInfo = null;

    if (parsed.bass) {
      var bTone = null;
      for (var i = 0; i < parsed.tones.length; i++) if (parsed.tones[i].pc === parsed.bassPc) { bTone = parsed.tones[i]; break; }
      var inv = null;
      if (bTone) {
        if (bTone.role === 'root') inv = null;
        else if (bTone.role === 'third') inv = 'first';
        else if (bTone.role === 'fifth') inv = 'second';
        else if (bTone.role === 'seventh') inv = 'third';
        else inv = null;
      }
      isSlashInfo = {
        bass: parsed.bass, bassPc: parsed.bassPc, isChordTone: !!bTone,
        inversion: inv, inversionLabel: inv === 'first' ? '第一転回形' : inv === 'second' ? '第二転回形' : inv === 'third' ? '第三転回形' : (bTone ? '転回形' : 'オンコード（分数コード）'),
        isInversion: !!inv
      };
      base.slash = isSlashInfo;
    }

    var category = 'outside';
    var categoryLabel = 'スケール外';
    var fn = '';
    var roman = '—';
    var label = '';
    var desc = '';
    var diatonic = false;

    // Sus chords on scale tones
    if (inScale && fam === 'sus') {
      diatonic = true; category = 'diatonic'; categoryLabel = 'ダイアトニック（サスペンデッド）';
      fn = entry.fn;
      roman = entry.roman.replace(/°/g, '') + (parsed.qualityKey === 'sus2' ? 'sus2' : 'sus4');
      label = roman + '（' + FN_LABEL[fn] + '・サスペンデッド）';
      desc = '3度の代わりに' + (parsed.qualityKey === 'sus2' ? '2度' : '4度') + 'を使ったサスペンデッド和音です。' + FN_LABEL[fn] + 'の役割を持ちます。';
    } else if (entry) {
      var expected = entry.family;
      var matches = false;
      if (expected === 'maj') {
        if (fam === 'maj') matches = true;
        else if (fam === 'dom' && key.mode === 'major' && entry.degree === 5) matches = true;
        else if (fam === 'dom' && key.mode === 'minor' && entry.degree === 7) matches = true;
      } else if (expected === 'min') {
        if (fam === 'min') matches = true;
        else if (fam === 'dom' && key.mode === 'minor' && entry.degree === 5) {
          // harmonic-minor V7
          matches = true; diatonic = true; category = 'diatonic'; categoryLabel = 'ダイアトニック（ハーモニックマイナー）';
          fn = 'D';
          roman = 'V7';
          label = 'V7（ドミナント・ハーモニックマイナーのV）';
          desc = '自然的マイナーではv（マイナー）ですが、ハーモニックマイナーの第7音（導音）を使うことで強いドミナントV7になります。';
          category = 'diatonic';
        }
      } else if (expected === 'dim') {
        if (fam === 'dim') matches = true;
      }
      if (matches && category === 'outside') {
        diatonic = true; category = 'diatonic'; categoryLabel = 'ダイアトニック';
        fn = entry.fn;
        roman = romanForDisposition(entry, parsed, key);
        roman = roman.replace(/maj7$/, 'maj7');
        label = roman + '（' + FN_LABEL[fn] + '）';
        if (key.mode === 'minor' && entry.degree === 5 && fam === 'min') {
          desc = '自然的マイナーのv（マイナー）です。同じキーでもハーモニックマイナーのV（メジャー）に変わるとドミナント機能が強まります。';
          label = 'v（ドミナント・弱）';
        } else if (parsed.qualityKey === 'dom7' && entry.degree === 5) {
          desc = 'このキーのV7（属七の和音）で、強いドミナント機能を持ちトニックへ解決したがります。';
        } else if (parsed.qualityKey === 'dom7') {
          desc = '自然短音階の第7音の上にできるVII7（サブトニック・ドミナント）です。';
        } else if (parsed.qualityKey === 'maj7') {
          desc = FN_LABEL[fn] + 'の役割を持つメジャーセブンスです。';
        } else {
          desc = FN_LABEL[fn] + 'の役割を持つダイアトニックコードです。';
        }
      }
    }

    // Minor key: major triad / dominant 7th on degree V comes from harmonic minor
    if (!diatonic && key.mode === 'minor' && rootOffset === 7 && (fam === 'maj' || fam === 'dom')) {
      diatonic = true; category = 'diatonic'; categoryLabel = 'ダイアトニック（ハーモニックマイナー）';
      fn = 'D'; roman = (fam === 'dom' ? 'V7' : 'V');
      label = roman + '（ドミナント・ハーモニックマイナーのV）';
      desc = '自然的マイナーではv（マイナー）ですが、ハーモニックマイナーの導音を使った強いドミナント' + (fam === 'dom' ? 'V7' : 'V') + 'です。';
    }

    // Secondary dominant detection (root in scale but family dom on non-V degree, or any dom whose target is a scale tone)
    if (!diatonic && fam === 'dom') {
      var targetOffset = (rootOffset + 5) % 12; // root is a P5 above its target
      var targetEntry = (key.mode === 'minor' ? MINOR_TABLE[targetOffset] : MAJOR_TABLE[targetOffset]) || (key.mode === 'minor' ? MINOR_TABLE[targetOffset] : null);
      // In minor key, harmonic minor scale includes major V; V/iv etc still resolved by offset
      if (!targetEntry) {
        // fallback lookup by pc offset against natural minor / major tones
        var stepsArr = key.mode === 'minor' ? MINOR_STEPS : MAJOR_STEPS;
        if (stepsArr.indexOf(targetOffset) >= 0) {
          var idx = stepsArr.indexOf(targetOffset);
          var romansMaj = ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'];
          var romansMin = ['i', 'ii°', 'III', 'iv', 'v', 'VI', 'VII'];
          targetEntry = { degree: idx + 1, roman: (key.mode === 'minor' ? romansMin : romansMaj)[idx] };
        }
      }
      if (targetEntry) {
        diatonic = false; category = 'secondary-dominant'; categoryLabel = 'セカンダリードミナント';
        fn = 'D';
        var tRoman = targetEntry.roman.replace(/[°]/g, '');
        if (parsed.qualityKey === 'dom7' || parsed.qualityKey === 'aug7' || (parsed._features && parsed._features.type === 'dom7')) {
          roman = 'V7/' + tRoman;
        } else {
          roman = 'V/' + tRoman;
        }
        if (parsed.bass) roman += '/' + parsed.bass;
        label = roman + '（セカンダリードミナント）';
        desc = '次の' + tRoman + '（' + tRoman + 'の和音）を強く導くセカンダリードミナントです。進行の文脈で一時的に調性を借りた響きになります。';
        if (targetOffset === 0) { desc = 'トニックを導くドミナントです。'; }
      }
    }

    // Borrowed chord (modal interchange)
    if (!diatonic && category === 'outside') {
      var borrowed = null;
      if (key.mode === 'major') {
        var borrowMapMaj = {
          0: null,
          1: { name: '♭II（ネアポリタン）', fn: 'S', desc: '同主調マイナーから借りた♭II（ネアポリタン）。切ない響きで♭II→Iと解決します。' },
          3: { name: '♭III', fn: 'T', desc: '同主調マイナー（または平行調）から借りた♭III。明るさの中に哀愁を加えます。' },
          5: { name: 'iv', fn: 'S', desc: '同主調マイナーから借りたiv（マイナーサブドミナント）。切ない響きで定番の借用和音です。' },
          7: { name: 'v', fn: 'D', desc: '同主調マイナーから借りたv（マイナードミナント）。柔らかく解決します。' },
          8: { name: '♭VI', fn: 'S', desc: '同主調マイナーから借りた♭VI。劇的で映画音楽的な響きです。' },
          10: { name: '♭VII', fn: 'D', desc: '同主調マイナーから借りた♭VII。ロックで定番の力強い響きです。' }
        };
        borrowed = borrowMapMaj[rootOffset] || null;
        if (!inScale && fam === 'dim' && rootOffset === 2) borrowed = { name: 'ii°', fn: 'S', desc: '同主調マイナーから借りたii°。' };
      } else {
        var borrowMapMin = {
          0: null,
          4: { name: 'I', fn: 'T', desc: '同主調メジャーから借りたI（メジャー）。ピカルディ終止などで使われます。' },
          5: { name: 'IV', fn: 'S', desc: '同主調メジャー（またはドリアン）から借りたIV。明るさを加えます。' },
          9: { name: 'II', fn: 'S', desc: 'ドリアン的なII（メジャー）。' }
        };
        borrowed = borrowMapMin[rootOffset] || null;
        if(!inScale && (fam === 'maj' || fam === 'dom') && rootOffset === 7) borrowed = { name: 'V', fn: 'D', desc: 'ハーモニックマイナーから生まれるメジャーのV。ドミナントとして機能します。' };
      }
      if (borrowed) {
        category = 'borrowed'; categoryLabel = '借用和音';
        fn = borrowed.fn;
        roman = borrowed.name + (parsed.bass ? '/' + parsed.bass : '');
        label = '借用和音 ' + borrowed.name + (borrowed.fn ? '（' + FN_LABEL[borrowed.fn] + '）' : '');
        desc = borrowed.desc;
      } else if (inScale) {
        category = 'outside'; categoryLabel = 'ダイアトニック外（変化和音）';
        roman = '—';
        label = 'ダイアトニック外';
        desc = 'このキーのダイアトニックコードとは異なる種類（クオリティ）の和音です。借用和音やセカンダリードミナント、転調の可能性があります。';
      } else {
        category = 'outside'; categoryLabel = 'スケール外';
        roman = '—';
        label = 'スケール外';
        desc = 'このキーのスケール外のルートです。借用和音・セカンダリードミナント・転調の一部として現れることが多いです。';
      }
    }

    // Diminished on non-diatonic root which is leading tone to scale tone? secondary leading-tone chord
    if (!diatonic && category === 'outside' && (fam === 'dim')) {
      var ltTargetOffset = (rootOffset + 1) % 12;
      var steps2 = key.mode === 'minor' ? MINOR_STEPS : MAJOR_STEPS;
      if (steps2.indexOf(ltTargetOffset) >= 0) {
        var idx2 = steps2.indexOf(ltTargetOffset);
        var rMaj = ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'];
        var rMin = ['i', 'ii°', 'III', 'iv', 'v', 'VI', 'VII'];
        var tr = (key.mode === 'minor' ? rMin : rMaj)[idx2].replace(/[°]/g, '');
        category = 'secondary-dominant'; categoryLabel = 'セカンダリーディミニッシュ';
        roman = 'vii°/' + tr;
        label = roman + '（セカンダリーディミニッシュ）';
        desc = '次の' + tr + 'へ向かうセカンダリー・リーディングトーン・ディミニッシュです。';
        fn = 'D';
      }
    }

    // slash display enhancement
    if (isSlashInfo) {
      if (isSlashInfo.isInversion) {
        if (category === 'diatonic') categoryLabel += '・' + isSlashInfo.inversionLabel;
        label += '／' + isSlashInfo.inversionLabel;
        desc += ' ベースは' + parsed.bass + 'で' + isSlashInfo.inversionLabel + 'です。';
      } else if (isSlashInfo.isChordTone) {
        label += '／転回形';
        desc += ' ベースは' + parsed.bass + '（コード構成音）です。';
      } else {
        categoryLabel += '・オンコード';
        label += '／オンコード（分数コード）';
        desc += ' ベースの' + parsed.bass + 'はコード構成音外のオンコード（分数コード）です。';
      }
    }

    base.diatonic = diatonic;
    base.degree = entry ? entry.degree : null;
    base.roman = roman;
    base.romanDisplay = roman;
    base.function = fn;
    base.functionLabel = FN_LABEL[fn] || '—';
    base.category = category;
    base.categoryLabel = categoryLabel;
    base.label = label || categoryLabel;
    base.description = desc || parsed.reason || 'このキーでの機能分析です。';
    base.diatonicRoot = inScale;
    return base;
  }

  function analyzeProgression(chordInputs, keyInput) {
    var key = parseKey(keyInput || 'C') || parseKey('C');
    var list = (chordInputs || []).map(function (c) {
      var p = typeof c === 'string' ? parseChord(c) : c;
      return analyzeChord(p, key);
    });
    var tags = [];
    var degrees = list.map(function (a) { return a.diatonic ? a.degree : null; });
    function hasSeq(seq) {
      for (var i = 0; i + seq.length <= degrees.length; i++) {
        var ok = true;
        for (var j = 0; j < seq.length; j++) if (degrees[i + j] !== seq[j]) { ok = false; break; }
        if (ok) return true;
      }
      return false;
    }
    if (hasSeq([2, 5, 1])) tags.push('ii–V–I');
    if (hasSeq([4, 5, 3, 6])) tags.push('王道進行（IV–V–iii–vi）');
    if (hasSeq([6, 4, 5, 1])) tags.push('小室進行（vi–IV–V–I）');
    if (hasSeq([1, 5, 6, 3, 4, 1, 4, 5])) tags.push('カノン進行');
    if (hasSeq([1, 5, 6, 4])) tags.push('循環コード（I–V–vi–IV）');
    // local context notes / cadences
    for (var i = 0; i < list.length; i++) {
      var a = list[i];
      var prev = list[i - 1], next = list[i + 1];
      var notes = [];
      if (prev && prev.roman && prev.roman.indexOf('V/') === 0 && a.diatonic) notes.push('直前のセカンダリードミナントがこのコードへ解決しています。');
      if (next && a.function === 'D' && next.function === 'T') notes.push('次の' + next.roman + '（T）へ解決するドミナント進行です。');
      if (a.diatonic && a.degree === 5 && next && next.diatonic && next.degree === 1) notes.push('V→I の強い終止（オーセンティック・ケーデンス）です。');
      if (a.diatonic && a.degree === 4 && next && next.diatonic && next.degree === 1) notes.push('IV→I の変格終止（プラガル・ケーデンス）です。');
      if (a.diatonic && a.degree === 5 && next && next.diatonic && next.degree === 6) notes.push('V→vi の偽終止（ドceptive）で、意外な切なさを生みます。');
      if (notes.length) a.contextHints = notes;
    }
    return { key: key, keyLabel: key.label, items: list, tags: tags };
  }

  /* ------------------------------------------------------ diatonic list */
  function diatonicChords(keyInput) {
    var key = parseKey(keyInput || 'C') || parseKey('C');
    var steps = key.mode === 'minor' ? MINOR_STEPS : MAJOR_STEPS;
    var table = key.mode === 'minor' ? MINOR_TABLE : MAJOR_TABLE;
    var out = [];
    for (var i = 0; i < steps.length; i++) {
      var off = steps[i];
      var pc = (key.tonicPc + off) % 12;
      var e = table[off];
      if (!e) continue;
      var spelledRoot = spell(key.tonic.charAt(0), key.tonicPc, pc, [0, 1, 2, 3, 4, 5, 6][i]);
      var triad = parseChord(spelledRoot + (e.triadSymbol || ''));
      var seventhSym = null;
      if (key.mode === 'major') {
        var sevenMap = { 1: 'maj7', 2: 'm7', 3: 'm7', 4: 'maj7', 5: '7', 6: 'm7', 7: 'm7b5' };
        seventhSym = spelledRoot + sevenMap[e.degree];
      } else {
        var sevenMapMin = { 1: 'm7', 2: 'm7b5', 3: 'maj7', 4: 'm7', 5: 'm7', 6: 'maj7', 7: '7' };
        seventhSym = spelledRoot + sevenMapMin[e.degree];
      }
      out.push({
        degree: e.degree, roman: e.roman, romanSeventh: e.seventh, function: e.fn, functionLabel: FN_LABEL[e.fn],
        root: spelledRoot, triad: triad, seventh: seventhSym, seventhChord: parseChord(seventhSym)
      });
    }
    return { key: key, chords: out };
  }

  /* ------------------------------------------------ ChordTube text parser */
  function isSectionHeaderLine(line) {
    var s = line.trim();
    if (!s) return false;
    var inner = s;
    var bracketed = /^[【\[［(（]\s*(.+?)\s*[】\]］)）]$/.exec(s);
    if (bracketed) inner = bracketed[1].trim();
    if (!bracketed) {
      // A section line must not look like a chord line with a bar number (except "1番" etc.)
      if (/^\d/.test(s) && !/^[0-9０-９]+\s*番/.test(s)) return false;
    }
    var sectionRe = /^(イントロ|前奏|Aメロ[0-9０-９]?|Bメロ[0-9０-９]?|Cメロ[0-9０-９]?|Dメロ[0-9０-９]?|サビ[0-9０-９]?|落ちサビ|大サビ|ラスサビ|間奏|アウトロ|エンディング|エンド|イントロダクション|[0-9０-９]+番|A[0-9']?|B[0-9']?|C[0-9']?|D[0-9']?|intro|outro|verse|pre[\s\-]?chorus|chorus|bridge|hook|interlude|instrumental|solo|guitar solo|inst|ending|break|Aメロ|Bメロ)$/i;
    if (sectionRe.test(inner)) {
      // "A" etc. only if bracketed to avoid clashing with the A chord
      if (/^[A-D][0-9']?$/i.test(inner) && !bracketed) return false;
      // "inst"/"solo" etc. not chord names
      return true;
    }
    if (bracketed && inner && inner.length <= 20) {
      // Bracketed content that parses as a chord, e.g. "(Am7)" or "(N.C.)",
      // is a continuation chord, not a section header.
      var chordish = /^[A-Ga-g][#b]?/.test(inner) && parseChord(inner).supported;
      if (!chordish) return true;
    }
    return false;
  }

  function stripParenWrap(t) {
    var pm = /^[（(]\s*(.+?)\s*[)）]$/.exec(t);
    return pm ? pm[1].trim() : t;
  }

  function isChordLikeToken(tok) {
    var t = normAcc(tok).trim();
    if (!t) return false;
    t = stripParenWrap(t);
    if (/^(N\.?C\.?|NOC|NOCHORD|-|—|−|×|MUTE)$/i.test(t)) return true;
    return /^[A-Ga-g][#b]?/.test(t);
  }

  /* ChordTube key / modulation lines ("Key: C", "キー C major",
     "C major → Db major", "C majorDb major") */
  var KEY_PREFIX_RE = /^(?:key|キー)\s*[:：]?\s*(.*)$/i;
  var KEY_STRICT_TOKEN_RE = /([A-Ga-g][#b♯♭]?)\s*([Mm]ajor|[Mm]inor|[Mm]aj|メジャー|マイナー|長調|短調)(?![a-z])/g;
  var KEY_LOOSE_TOKEN_RE = /([A-Ga-g][#b♯♭]?)\s*([Mm]ajor|[Mm]inor|[Mm]aj|[Mm]in|[Mm]|メジャー|マイナー|長調|短調)(?![a-z])/g;
  var KEY_LINE_REST_RE = /^(?:[\s\u3000→\-–—>⇒~〜\/|・、,]|to)*$/i;
  function scanKeyTokens(body, re) {
    var keys = [];
    var gap = '';
    var last = 0;
    var mm;
    re.lastIndex = 0;
    while ((mm = re.exec(body))) {
      gap += body.slice(last, mm.index);
      last = re.lastIndex;
      var txt = normAcc(mm[0].trim());
      var kObj = parseKey(txt);
      keys.push({ text: txt, key: kObj ? kObj.display : txt });
      if (mm[0].length === 0) break;
    }
    gap += body.slice(last);
    return { keys: keys, gap: gap };
  }
  function parseKeyLine(line) {
    var s = String(line == null ? '' : line).trim();
    if (!s) return null;
    var m = KEY_PREFIX_RE.exec(s);
    var labeled = !!m;
    var body = (labeled ? m[1] : s).trim();
    if (!body) return null;
    var res = scanKeyTokens(body, labeled ? KEY_LOOSE_TOKEN_RE : KEY_STRICT_TOKEN_RE);
    if (res.keys.length && KEY_LINE_REST_RE.test(res.gap)) {
      return { labeled: labeled, keys: res.keys };
    }
    if (labeled) {
      var k = parseKey(body);
      if (k) return { labeled: true, keys: [{ text: normAcc(body), key: k.display }] };
    }
    return null;
  }

  /* ChordTube URLs / beat-number lines */
  var URL_ONLY_LINE_RE = /^(?:https?:\/\/|www\.)?(?:[\w-]+\.)+[a-z]{2,}(?::\d+)?(?:\/\S*)?$/i;
  var BEAT_NUMBER_LINE_RE = /^[0-9０-９]{1,4}[.．][0-9０-９]{1,2}[.．]?(?:[\s\u3000,]+[0-9０-９]{1,4}[.．][0-9０-９]{1,2}[.．]?)*$/;
  function detectChordTubeUrl(text) {
    var s = String(text == null ? '' : text);
    var m = s.match(/(?:https?:\/\/)?(?:www\.)?chordtube\.net\/[^\s\u3000"'<>()（）]*/i);
    return m ? m[0] : null;
  }
  function isUrlOnlyText(text) {
    var s = String(text == null ? '' : text).trim();
    if (!s) return false;
    var parts = s.split(/[\s\u3000]+/).filter(function (t) { return t.length > 0; });
    if (!parts.length) return false;
    return parts.every(function (t) { return URL_ONLY_LINE_RE.test(t); });
  }

  function parseChordTubeText(text) {
    var rawText = text == null ? '' : String(text);
    var lines = rawText.replace(/\r\n?/g, '\n').split('\n');
    var sections = [];
    var current = { name: '', bars: [] };
    var started = false;
    var meta = { title: '', artist: '', key: '', bpm: null, timeSig: '' };
    var warnings = [];
    var modulations = [];
    var hasBarNumbers = false, hasSections = false;
    var seqMeasure = 0;

    function ensureSection() {
      if (!started || (!current.name && current.bars.length === 0 && sections.length === 0)) {
        // push only when we actually add something
      }
    }
    function pushBar(bar) {
      if (!started) { sections.push(current); started = true; }
      current.bars.push(bar);
    }
    function pushSection(name) {
      if (started) {
        // avoid duplicate empty trailing sections
        if (current.bars.length > 0 || current.name) sections.push(current);
      } else if (current.bars.length && current.name) {
        sections.push(current);
      }
      current = { name: name, bars: [] };
      started = true;
    }

    for (var li = 0; li < lines.length; li++) {
      var orig = lines[li];
      var line = orig.replace(/\u00a0/g, ' ').trim();
      if (!line) continue;

      // URL-only lines (e.g. a ChordTube URL pasted alone): skip silently
      if (URL_ONLY_LINE_RE.test(line)) {
        var ctU = detectChordTubeUrl(line);
        if (ctU) { if (!meta.urls) meta.urls = []; meta.urls.push(ctU); }
        continue;
      }

      // metadata lines
      var mm;
      if ((mm = /^(?:タイトル|曲名|title)\s*[:：]\s*(.+)$/i.exec(line))) { if (!meta.title) meta.title = mm[1].trim(); continue; }
      if ((mm = /^(?:アーティスト|歌手|artist)\s*[:：]\s*(.+)$/i.exec(line))) { if (!meta.artist) meta.artist = mm[1].trim(); continue; }
      if ((mm = /^(?:bpm|テンポ)\s*[:：]?\s*(\d{2,3})(?![0-9])/i.exec(line))) { if (!meta.bpm) meta.bpm = parseInt(mm[1], 10); continue; }
      if ((mm = /^(?:拍子|time(?:\s*sig)?)\s*[:：]?\s*(\d\/\d)/i.exec(line))) { if (!meta.timeSig) meta.timeSig = mm[1]; continue; }

      // key / modulation lines: "Key: C", "キー C major", "C major → Db major", "C majorDb major"
      var keyLine = parseKeyLine(line);
      if (keyLine) {
        if (keyLine.keys.length === 1) {
          if (!meta.key) meta.key = keyLine.keys[0].text;
        } else {
          var kFrom = keyLine.keys[0], kTo = keyLine.keys[keyLine.keys.length - 1];
          modulations.push({ line: li + 1, from: kFrom.text, to: kTo.text, fromKey: kFrom.key, toKey: kTo.key, raw: line });
          if (!meta.key) meta.key = kFrom.text;
        }
        continue;
      }

      if (isSectionHeaderLine(line)) {
        var nm = line;
        var bm = /^[【\[［(（]\s*(.+?)\s*[】\]］)）]$/.exec(line);
        if (bm) nm = bm[1].trim();
        // If only bracket chars around a section name, fine.
        pushSection(nm);
        hasSections = true;
        continue;
      }

      // ChordTube beat-number-only lines ("10.1" "10.2" ...): ignore silently
      if (BEAT_NUMBER_LINE_RE.test(line)) continue;

      // chord line?
      var barNum = null;
      var work = line;
      var bn = /^(\d{1,4})[\s\u3000:：.\-)]*/.exec(work);
      if (bn) { barNum = parseInt(bn[1], 10); work = work.slice(bn[0].length); hasBarNumbers = true; }
      var pickup = false;
      if (/^弱起/.test(work)) { pickup = true; work = work.replace(/^弱起[\s\u3000:：・]*/, '').trim(); }
      work = work.replace(/^[\|\s\u3000]+|[\|\s\u3000]+$/g, '');
      if (!work) {
        if (pickup) {
          // "弱起" alone: an anacrusis bar with no chord written
          pushBar({ bar: barNum, measure: barNum != null ? barNum : 0, pickup: true, raw: line, tokens: [] });
        } else if (barNum != null) {
          // bar number alone: an empty bar
          seqMeasure = barNum;
          pushBar({ bar: barNum, measure: barNum, raw: line, tokens: [] });
        }
        continue;
      }
      var parts = work.split(/[\|\u3000\t]+|\s{1,}/).map(function (p) { return p.trim(); }).filter(function (p) { return p.length > 0; });
      if (!parts.length) continue;
      // Decide if chord line: if bar number was present, accept; otherwise require all tokens chord-like / comments
      var chordLikeCount = 0;
      for (var pi = 0; pi < parts.length; pi++) if (isChordLikeToken(parts[pi])) chordLikeCount++;
      var accept = (barNum != null) || (chordLikeCount > 0 && chordLikeCount === parts.length);
      if (!accept) {
        // Unrecognized plain text line: keep as comment in warnings (not an error)
        warnings.push('解釈しなかった行 ' + (li + 1) + ': ' + line);
        continue;
      }
      var tokens = parts.map(function (tok) {
        var clean = tok.replace(/[、,]+$/g, '');
        if (!isChordLikeToken(clean)) return { raw: tok, parsed: null, isNoChord: false, supported: true, comment: true };
        var paren = /^[（(].*[)）]$/.test(clean);
        var p = parseChord(clean);
        return { raw: tok, parsed: p, isNoChord: !!p.isNoChord, supported: !!p.supported, paren: paren };
      });
      if (pickup && barNum == null) {
        // anacrusis bar without a bar number: keep measure 0 and do not advance numbering
      } else if (barNum == null) { seqMeasure += 1; } else { seqMeasure = barNum; }
      var barMeasure = pickup && barNum == null ? 0 : (barNum != null ? barNum : seqMeasure);
      var barObj = { bar: barNum, measure: barMeasure, raw: line, tokens: tokens };
      if (pickup) barObj.pickup = true;
      // ensure current section is registered in sections list when non-empty
      if (!started) { sections.push(current); started = true; }
      current.bars.push(barObj);
    }
    // finalize sections: drop empty unlabeled and duplicate empties
    var finalSections = [];
    for (var si = 0; si < sections.length; si++) {
      var sec = sections[si];
      if (sec.bars.length || (sec.name && sec !== current)) {
        if (sec.bars.length) finalSections.push(sec);
        else if (sec.name) finalSections.push(sec);
      }
    }
    if (current && current.bars.length) {
      var existing = finalSections.indexOf(current) >= 0;
      if (!existing) finalSections.push(current);
    } else if (current && current.name && !finalSections.length) {
      finalSections.push(current);
    }
    // merge consecutive unlabeled section if any empty names remain fine

    var chordCount = 0, barCount = 0, tokenCount = 0, unsupportedList = [];
    finalSections.forEach(function (sec) {
      sec.bars.forEach(function (b) {
        barCount++;
        b.tokens.forEach(function (t) {
          tokenCount++;
          if (!t.comment && t.parsed && !t.parsed.isNoChord) {
            chordCount++;
            if (!t.supported) unsupportedList.push(t.raw);
          }
        });
      });
    });
    if (!rawText.trim()) warnings.push('テキストが空です。');
    if (modulations.length) meta.modulations = modulations;
    return {
      raw: rawText,
      sections: finalSections,
      meta: meta,
      chordCount: chordCount,
      barCount: barCount,
      tokenCount: tokenCount,
      hasBarNumbers: hasBarNumbers,
      hasSections: hasSections,
      modulations: modulations,
      unsupported: uniq(unsupportedList),
      warnings: warnings
    };
  }

  /* -------------------------------------- structured progression / events */
  function beatsPerBarFromTimeSig(ts) {
    if (!ts) return 4;
    var m = /^(\d)\s*\/\s*(\d)$/.exec(String(ts));
    if (!m) return 4;
    var num = parseInt(m[1], 10), den = parseInt(m[2], 10);
    if (den === 8) return num / 2;
    return num;
  }

  /**
   * Build structured events from:
   *  - array of chord strings (each default `defaultBeats` beats)
   *  - parsed ChordTube object (sections/bars), bars divide beatsPerBar evenly
   * Each event: { chord, display, parsed, notes, startBeat, endBeat, beats, measure, key, section, bar }
   */
  function buildEvents(input, opts) {
    opts = opts || {};
    var key = parseKey(opts.key || (input && input.key) || 'C') || parseKey('C');
    var beatsPerBar = opts.beatsPerBar || beatsPerBarFromTimeSig(opts.timeSig || (input && input.timeSig) || '4/4');
    var defaultBeats = opts.defaultBeats != null ? opts.defaultBeats : beatsPerBar;
    var events = [];
    var pos = 0;
    var measureCounter = 1;

    function pushEvent(display, beats, measure, section, bar, extra) {
      if (beats <= 0) return;
      var parsed = parseChord(display);
      var ev = {
        chord: parsed.display, display: parsed.display, parsed: parsed,
        notes: parsed.notes.slice(), key: key.label,
        startBeat: pos, endBeat: pos + beats, beats: beats,
        measure: measure != null ? measure : measureCounter,
        section: section || '', bar: bar != null ? bar : null,
        isNoChord: !!parsed.isNoChord, supported: !!parsed.supported
      };
      if (extra) for (var k in extra) ev[k] = extra[k];
      events.push(ev);
      pos += beats;
    }

    var parsedInput = null;
    if (typeof input === 'string') {
      parsedInput = parseChordTubeText(input);
    } else if (input && input.sections && Array.isArray(input.sections)) {
      parsedInput = input;
    }
    if (parsedInput) {
      var sectionMap = {};
      parsedInput.sections.forEach(function (sec) {
        sec.bars.forEach(function (bar, bi) {
          var tokens = bar.tokens.filter(function (t) { return !t.comment && t.parsed; });
          if (!tokens.length) {
            // empty bar counted as measure progression only
            return;
          }
          var beatsEach = beatsPerBar / tokens.length;
          var barMeasure = bar.measure != null ? bar.measure : (bar.bar != null ? bar.bar : measureCounter);
          tokens.forEach(function (tk, ti) {
            pushEvent(tk.raw, beatsEach, barMeasure, sec.name, bar.bar != null ? bar.bar : barMeasure);
          });
          measureCounter = barMeasure + 1;
        });
      });
      return { key: key, beatsPerBar: beatsPerBar, totalBeats: pos, events: events, source: parsedInput };
    }

    // Array input: strings or objects { chord/display, beats }
    var arr = Array.isArray(input) ? input : (input && Array.isArray(input.chords) ? input.chords : []);
    arr.forEach(function (item) {
      var display, beats;
      if (typeof item === 'string') { display = item; beats = defaultBeats; }
      else if (item && typeof item === 'object') {
        display = item.chord || item.display || item.raw || '';
        beats = item.beats != null ? item.beats : defaultBeats;
      } else return;
      var m = Math.floor(pos / beatsPerBar) + 1;
      pushEvent(display, beats, item && item.measure != null ? item.measure : m, item && item.section, item && item.bar);
    });
    return { key: key, beatsPerBar: beatsPerBar, totalBeats: pos, events: events };
  }

  /* --------------------------------------------- misc music utilities */
  function flatChordList(parsedOrSong) {
    // returns display strings from parsed ChordTube object / sections
    var out = [];
    if (!parsedOrSong) return out;
    if (parsedOrSong.sections) {
      parsedOrSong.sections.forEach(function (sec) {
        sec.bars.forEach(function (bar) {
          bar.tokens.forEach(function (tk) { if (!tk.comment && tk.parsed && !tk.parsed.isNoChord) out.push(tk.raw); });
        });
      });
    } else if (Array.isArray(parsedOrSong)) {
      parsedOrSong.forEach(function (c) {
        var p = typeof c === 'string' ? parseChord(c) : c;
        if (p && p.supported && !p.isNoChord) out.push(p.display);
      });
    }
    return out;
  }

  function noteNameFromMidi(midi, preferFlat) {
    var pc = ((midi % 12) + 12) % 12;
    var oct = Math.floor(midi / 12) - 1;
    var name = preferFlat ? FLAT_NAMES[pc] : SHARP_NAMES[pc];
    return name + oct;
  }
  function midiFromNote(note, octave) {
    var pc = noteToPc(note);
    if (pc == null) return null;
    return (octave + 1) * 12 + pc;
  }
  function midiFromNoteName(str) {
    var m = /^([A-Ga-g][#b]?)(-?\d)$/.exec(normAcc(str));
    if (!m) return null;
    return midiFromNote(m[1], parseInt(m[2], 10));
  }
  function freqOfMidi(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }
  function prefersFlats(rootName) {
    var n = normAcc(rootName || '');
    return /b$/.test(n) || /^F$/.test(n);
  }

  /* ------------------------------------------ ChordTube root/bass colors
     Measured from the live ChordTube DOM (12 pitch classes; B is interpolated
     between Bb and C). The app renders these through CSS variables --ct-pc-N. */
  var CHORDTUBE_COLORS = [
    '#E5484D', '#EF7B20', '#E3B400', '#89B900', '#21A64B', '#1FAF7D',
    '#00AEB4', '#2679CF', '#4255C3', '#873DD3', '#B93BBD', '#DE3E82'
  ];
  /**
   * Split a chord symbol into colored segments.
   * Root letter + accidental gets the root color, a slash bass letter +
   * accidental gets the bass color; suffix, slash and parentheses stay neutral.
   * Returns [{ text, pc (0-11 | null), kind: 'root' | 'bass' | 'neutral' }].
   */
  function chordColorSegments(symbol) {
    var raw = String(symbol == null ? '' : symbol).trim();
    if (!raw) return [];
    var pm = /^([（(]\s*)([^()（）]+?)(\s*[)）])$/.exec(raw);
    if (pm) {
      var innerSegs = chordColorSegments(pm[2]);
      var onlyNeutral = innerSegs.length === 1 && innerSegs[0].pc == null;
      if (onlyNeutral) return [{ text: raw, pc: null, kind: 'neutral' }];
      return [{ text: pm[1], pc: null, kind: 'neutral' }]
        .concat(innerSegs)
        .concat([{ text: pm[3], pc: null, kind: 'neutral' }]);
    }
    var norm = normAcc(raw);
    var m = /^([A-Ga-g])([#b]?)/.exec(norm);
    if (!m) return [{ text: raw, pc: null, kind: 'neutral' }];
    var rootPc = noteToPc(m[1] + m[2]);
    if (rootPc == null) return [{ text: raw, pc: null, kind: 'neutral' }];
    var rootLen = m[0].length;
    var rootRaw = raw.slice(0, rootLen);
    var restRaw = raw.slice(rootLen);
    var restNorm = norm.slice(rootLen);
    var segs = [{ text: rootRaw, pc: rootPc, kind: 'root' }];
    var slashM = /^(.*\/)([A-Ga-g][#b]?)$/.exec(restNorm);
    if (slashM) {
      var midLen = slashM[1].length;
      var midRaw = restRaw.slice(0, midLen);
      var bassRaw = restRaw.slice(midLen);
      var bassPc = noteToPc(slashM[2]);
      if (midRaw) segs.push({ text: midRaw, pc: null, kind: 'neutral' });
      if (bassPc != null) segs.push({ text: bassRaw, pc: bassPc, kind: 'bass' });
      else if (bassRaw) segs.push({ text: bassRaw, pc: null, kind: 'neutral' });
    } else if (restRaw) {
      segs.push({ text: restRaw, pc: null, kind: 'neutral' });
    }
    return segs;
  }

  /* ------------------------------------------ validation for backups etc. */
  function validateChordData(data) {
    var errors = [];
    if (typeof data === 'string') {
      if (!data.trim()) return { ok: false, errors: ['コードが空です。'] };
      var p = parseChord(data);
      if (!p.supported) errors.push(p.reason);
      return { ok: p.supported, parsed: p, errors: errors };
    }
    return { ok: false, errors: ['コードは文字列で指定してください。'] };
  }

  /* ==================================================== KEYBOARD GUIDE
     Pure voice-leading data for the on-screen piano guide:
       - "right" (右手だけ): one closed root-position voicing at `octave`
         (root at (octave+1)*12 + rootPc, every chord tone within the octave —
         the same pitch classes the chord preview plays, without the slash bass).
       - "both" (両手で): left hand = the slash bass if present, otherwise the
         root, placed in the C3–B3 octave (purple accent). Right hand = the
         remaining chord tones in the closed voicing from C4, with the left-hand
         pitch class removed (so G/B => left B3, right G4 D5 — identical to the
         sounding voicing).
     Fingers are always 1..5 (thumb..pinky) and never repeat inside a hand.
     Chords with more than 5 tones per hand drop the most expendable tones
     (5th first, then the highest tensions) so a hand never needs >5 fingers.
     Works for 1–2-note chords (single note => finger 1 right / 5 left) and
     extended / altered chords. Returns { ok:false } for N.C. / unsupported. */
  var FINGER_NAMES = { 1: '親指', 2: '人差し指', 3: '中指', 4: '薬指', 5: '小指' };
  var GUIDE_RH_BASE_OCTAVE = 4;
  var GUIDE_LH_BASE_OCTAVE = 3;

  function fingerName(f) { return FINGER_NAMES[f] || ''; }
  function midiOctave(m) { return Math.floor(Number(m) / 12) - 1; }

  /* Right-hand fingering for ascending MIDI notes (1..5 notes). Standard
     chord shape fingerings: triads 1-3-5 (clusters 1-2-3), seventh chords
     1-2-3-5 (the reference Dm7-5 shape: D4 F4 Ab4 C5 => 1 2 3 5), five-note
     shapes 1-2-3-4-5. Two notes pick 1 plus a finger matching the gap. */
  function rightHandFingers(midis) {
    var n = midis.length;
    if (!n) return [];
    var span = midis[n - 1] - midis[0];
    if (n === 1) return [1];
    if (n === 2) {
      var gap = midis[1] - midis[0];
      return [1, gap <= 2 ? 2 : gap <= 4 ? 3 : gap <= 7 ? 4 : 5];
    }
    if (n === 3) return span <= 4 ? [1, 2, 3] : [1, 3, 5];
    if (n === 4) return span <= 5 ? [1, 2, 3, 4] : [1, 2, 3, 5];
    return [1, 2, 3, 4, 5];
  }

  /* Closed root-position voicing at `octave` (root at (octave+1)*12+rootPc). */
  function closedVoicing(parsed, octave) {
    var rootPc = parsed.rootPc;
    var baseMidi = (octave + 1) * 12 + rootPc;
    var seen = {};
    var out = [];
    (parsed.tones || []).forEach(function (t) {
      var rel = (t.pc - rootPc + 12) % 12;
      var midi = baseMidi + rel;
      if (seen[midi]) return;
      seen[midi] = 1;
      out.push({ midi: midi, pc: t.pc, tone: t });
    });
    out.sort(function (a, b) { return a.midi - b.midi; });
    return out;
  }

  /* Keep at most 5 notes per hand: the 5th is the most dispensable tone, then
     the highest tensions; root / 3rd / 7th are only dropped as a last resort. */
  function reduceHandNotes(notes) {
    if (notes.length <= 5) return notes;
    function dropScore(n) {
      var g = n.tone ? n.tone.group : '';
      var iv = n.tone && typeof n.tone.interval === 'number' ? n.tone.interval : 0;
      if (g === 'fifth') return 1000;           // dropped first
      if (g === 'tension') return 10 + iv;      // higher tension interval dropped before lower
      return 0;                                  // root/third/seventh: kept whenever possible
    }
    var arr = notes.slice();
    while (arr.length > 5) {
      var best = -1, bestScore = -1;
      for (var i = 0; i < arr.length; i++) {
        var sc = dropScore(arr[i]);
        if (sc > bestScore) { bestScore = sc; best = i; }
      }
      if (best < 0) break;
      arr.splice(best, 1);
    }
    return arr;
  }

  function guideNoteName(parsed, pc) {
    if (parsed) {
      if (parsed.bass != null && parsed.bassPc === pc) return parsed.bass;
      if (parsed.tones) {
        for (var i = 0; i < parsed.tones.length; i++) {
          if (parsed.tones[i].pc === pc) return parsed.tones[i].note;
        }
      }
      if (parsed.root != null && parsed.rootPc === pc) return parsed.root;
    }
    return SHARP_NAMES[pc] || '';
  }

  function keyboardGuide(parsed, opts) {
    opts = opts || {};
    var hands = opts.hands === 'both' ? 'both' : 'right';
    var octave = clamp(Math.round(typeof opts.octave === 'number' ? opts.octave : GUIDE_RH_BASE_OCTAVE), 0, 7);
    var out = {
      ok: !!(parsed && parsed.supported && !parsed.isNoChord),
      hands: hands, octave: octave,
      right: { label: '右手', baseOctave: octave, octaves: 2, notes: [] },
      left: null, all: []
    };
    if (!out.ok) return out;

    function mkNote(entry, finger, hand) {
      var pc = entry.pc;
      var tone = entry.tone || null;
      return {
        midi: entry.midi, pc: pc, octave: midiOctave(entry.midi),
        name: guideNoteName(parsed, pc) + midiOctave(entry.midi),
        finger: finger, fingerName: fingerName(finger), hand: hand,
        tone: tone,
        role: tone ? tone.role : '', group: tone ? tone.group : '', label: tone ? tone.label : '',
        degreeName: tone && tone.degreeName ? tone.degreeName : ''
      };
    }

    if (hands === 'both') {
      var hasSlashBass = parsed.bass != null && parsed.bassPc != null && !isNaN(parsed.bassPc);
      var leftPc = hasSlashBass ? Number(parsed.bassPc) : parsed.rootPc;
      var lhBase = clamp(opts.leftOctave != null ? Math.round(opts.leftOctave) : GUIDE_LH_BASE_OCTAVE, 0, 7);
      var lhMidi = (lhBase + 1) * 12 + leftPc;
      var lhTone = hasSlashBass
        ? { note: parsed.bass, pc: leftPc, label: 'ベース', role: 'bass', group: 'root', degreeName: 'ベース', interval: null }
        : { note: parsed.root, pc: leftPc, label: 'R', role: 'root', group: 'root', degreeName: 'ルート', interval: 0 };
      out.left = {
        label: '左手', baseOctave: lhBase, octaves: 1,
        notes: [mkNote({ midi: lhMidi, pc: leftPc, tone: lhTone }, 5, 'left')]
      };
      var rhNotes = closedVoicing(parsed, GUIDE_RH_BASE_OCTAVE).filter(function (n) { return n.pc !== leftPc; });
      rhNotes = reduceHandNotes(rhNotes);
      var rhFingers = rightHandFingers(rhNotes.map(function (n) { return n.midi; }));
      out.right = {
        label: '右手', baseOctave: GUIDE_RH_BASE_OCTAVE, octaves: 2,
        notes: rhNotes.map(function (n, i) { return mkNote(n, rhFingers[i], 'right'); })
      };
    } else {
      var voicing = reduceHandNotes(closedVoicing(parsed, octave));
      var fingers = rightHandFingers(voicing.map(function (n) { return n.midi; }));
      out.right = {
        label: '右手', baseOctave: octave, octaves: 2,
        notes: voicing.map(function (n, i) { return mkNote(n, fingers[i], 'right'); })
      };
    }
    out.all = (out.left ? out.left.notes : []).concat(out.right.notes);
    return out;
  }

  return {
    VERSION: VERSION,
    LETTERS: LETTERS, SHARP_NAMES: SHARP_NAMES, FLAT_NAMES: FLAT_NAMES, PC_NAMES: PC_NAMES,
    noteToPc: noteToPc, parseChord: parseChord, chordFeature: chordFeature, chordTubeName: chordTubeName, chordTubeSuffix: chordTubeSuffix,
    parseKey: parseKey, diatonicChords: diatonicChords,
    analyzeChord: analyzeChord, analyzeProgression: analyzeProgression,
    parseChordTubeText: parseChordTubeText, buildEvents: buildEvents,
    detectChordTubeUrl: detectChordTubeUrl, isUrlOnlyText: isUrlOnlyText,
    CHORDTUBE_COLORS: CHORDTUBE_COLORS, chordColorSegments: chordColorSegments,
    flatChordList: flatChordList,
    noteNameFromMidi: noteNameFromMidi, midiFromNote: midiFromNote, midiFromNoteName: midiFromNoteName,
    freqOfMidi: freqOfMidi, prefersFlats: prefersFlats, beatsPerBarFromTimeSig: beatsPerBarFromTimeSig,
    validateChordData: validateChordData, spell: spell,
    FINGER_NAMES: FINGER_NAMES, keyboardGuide: keyboardGuide, rightHandFingers: rightHandFingers
  };
});
