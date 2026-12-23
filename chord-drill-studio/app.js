/* =========================================================================
   Chord Drill Studio — app.js
   Single-page UI controller: 6 screens, storage, spaced-repetition stats,
   practice engine (実践 / 座学 / ミックス), interactive keyboard & guitar,
   structured progression guide player, Web MIDI optional judging,
   analysis charts, settings, backup/restore with schema validation.
   ========================================================================= */
(function () {
  'use strict';

  const T = window.Theory;
  const D = window.ChordData;
  const A = window.ChordAudio;
  const SDB = window.SongDBLib;
  const SDBD = window.SongDBData || { BUILTIN_SONGS: [], LICENSE_SUMMARY: null };
  const MIDIP = window.ChordMidi;
  const NP = window.ChordNotationParser || null;
  const AM = window.ChordAnalyzerModel || null;
  const HM = window.HarmonyModel || null;
  const GM = window.GenreModel || null;
  const AIT = window.ChordAITools || null;
  const RD = window.ChordResearchDocs || null;

  const $ = (sel, el) => (el || document).querySelector(sel);
  const $$ = (sel, el) => Array.from((el || document).querySelectorAll(sel));

  /* ------------------------------------------------------------ constants */
  const STORAGE = {
    settings: 'cds:settings',
    favs: 'cds:favs',
    songs: 'cds:songs',
    progressions: 'cds:progressions',
    history: 'cds:history',
    weak: 'cds:weak',
    mode: (m) => 'cds:mode:' + m,
    stat: (k) => 'cds:stat:' + k,
    songdbPrefix: 'cds:songdb:song:',
    songdbFavPrefix: 'cds:songdb:fav:',
    audioFixes: (id) => 'cds:audio:fixes:' + id
  };
  const DEFAULT_SETTINGS = {
    theme: 'system', instrument: 'piano', volume: 0.82, playStyle: 'chord',
    octave: 4, hintKeyboard: false, hintFretboard: false, customSec: 7,
    chordTubeColors: true, silentModePlayback: false, keyboardHands: 'right'
  };
  const ENGINE_LABELS = { webaudio: 'Web Audio', mp3: 'MP3フォールバック' };
  const SOUND_ACTIONS = { 'pr-play': 1, 'detail-play': 1, 'detail-arp': 1, 'test-audio': 1, 'play-prog': 1, 'play-song': 1, 'ai-next-play': 1, 'ap-play-pause': 1, 'ap-try-chord': 1, 'dict-play': 1 };
  const DEFAULT_MODE_CFG = {
    practice: {
      timeLimit: 'none', customSec: null, count: 10, source: 'random', answerStyle: 'self',
      range: 'all', weakFirst: true, progressionId: 'prog-basic', songId: null,
      bpm: 100, bpmRate: 1, metronome: false, repeat: false
    },
    theory: {
      timeLimit: 'none', customSec: null, count: 10, questionType: 'both',
      range: 'all', key: 'C', weakFirst: false
    },
    mix: {
      timeLimit: 'none', customSec: null, sourceId: 'prog:prog-basic',
      bpm: 100, bpmRate: 1, metronome: false
    }
  };
  const MODE_META = [
    { id: 'practice', label: '実践', desc: '演奏で体に覚える' },
    { id: 'theory', label: '座学', desc: '理論で理解する' },
    { id: 'mix', label: 'ミックス', desc: '確認→構成音→理論→演奏' }
  ];
  const INST_LABELS = { piano: 'ピアノ', synth: 'シンセサイザー', eguitar: 'エレキギター', aguitar: 'アコースティックギター' };
  const TIME_OPTIONS = [
    { v: 'none', l: 'なし' }, { v: '3', l: '3秒' }, { v: '5', l: '5秒' },
    { v: '10', l: '10秒' }, { v: '15', l: '15秒' }, { v: 'custom', l: '自由設定' }
  ];
  const COUNT_OPTIONS = [{ v: '5', l: '5問' }, { v: '10', l: '10問' }, { v: '15', l: '15問' }, { v: '20', l: '20問' }, { v: 'inf', l: '連続' }];
  const RANGE_OPTIONS = [{ v: '1', l: '初級のみ' }, { v: '12', l: '初級〜中級' }, { v: 'all', l: 'すべて' }];
  const KEY_OPTIONS = ['C', 'G', 'D', 'A', 'E', 'F', 'Bb', 'Eb', 'Am', 'Em', 'Bm', 'F#m'];
  const STATUS_LABELS = { new: '未学習', learning: '学習中', almost: '習得途中', mastered: '習得済み' };
  const TAB_META = {
    home: ['ホーム', '今日のドリルをはじめよう'],
    library: ['コードライブラリ', 'コードを検索・分析・お気に入り登録'],
    songs: ['楽曲・進行', '定番進行・楽曲・ChordTube連携'],
    practice: ['練習', 'コードを見て、指が動くまで反復'],
    analysis: ['分析', '習得状況と回答速度を振り返る'],
    settings: ['設定', '音源・表示・データを管理'],
    audio: ['音源コードプレイヤー', '音源に合わせてコードを追いかける']
  };
  const ANALYSIS_POOL_ROMANS = ['I', 'Imaj7', 'ii', 'ii7', 'iii', 'iii7', 'IV', 'IVmaj7', 'V', 'V7', 'vi', 'vi7', 'vii°', 'viiø7', 'V7/V', 'V7/ii', 'V7/vi', 'V7/iii', 'V7/IV', '借用和音（iv）', '借用和音（♭VII）', '借用和音（♭VI）', '借用和音（♭III）', 'スケール外'];

  /* ------------------------------------------------------------- utilities */
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function escapeAttr(s) { return escapeHtml(s).replace(/\n/g, ' '); }

  /* ChordTube-style root / bass colors (measured palette in Theory.CHORDTUBE_COLORS).
     Suffix and slash stay neutral; root and slash-bass letters get their pc color.
     Toggle: settings.chordTubeColors (default ON, OFF = single color). */
  function renderColoredChord(symbol) {
    var raw = symbol == null ? '' : String(symbol);
    if (!state.settings.chordTubeColors) return escapeHtml(raw);
    var segs = T.chordColorSegments(raw);
    var html = '';
    for (var i = 0; i < segs.length; i++) {
      var s = segs[i];
      if (s.pc == null) html += '<span class="ct-neutral">' + escapeHtml(s.text) + '</span>';
      else html += '<span class="ct-note ct-' + s.kind + '" style="--ct-color:var(--ct-pc-' + s.pc + ')">' + escapeHtml(s.text) + '</span>';
    }
    return html;
  }
  function uid(prefix) { return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7); }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function fmtSec(ms) {
    if (ms == null || isNaN(ms)) return '—';
    return (ms / 1000).toFixed(2) + 's';
  }
  function fmtStudyTime(ms) {
    var sec = Math.round((ms || 0) / 1000);
    if (sec < 60) return sec + '秒';
    var m = Math.floor(sec / 60);
    if (m < 60) return m + '分' + (sec % 60) + '秒';
    var h = Math.floor(m / 60);
    return h + '時間' + (m % 60) + '分';
  }
  function todayKey(d) {
    var dt = d ? new Date(d) : new Date();
    return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
  }
  function fmtDateTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }
  function svgIcon(name, cls) {
    return '<svg class="glyph' + (cls ? ' ' + cls : '') + '" aria-hidden="true"><use href="#ic-' + name + '"></use></svg>';
  }
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function debounce(fn, ms) {
    var t = null;
    return function () { var args = arguments, self = this; clearTimeout(t); t = setTimeout(function () { fn.apply(self, args); }, ms); };
  }

  /* ---------------------------------------------- horizontal slide bars
     Every horizontal selection-button bar (.seg, .seg-tabs, .chip-scroll,
     .chip-wrap, .form-switch, .mix-steps): touch uses native momentum scrolling,
     mouse drag scrolls smoothly (pointer helper below), overflowing bars get an
     edge fade mask (.hscroll-left/.hscroll-right) and the active button is
     centered when it sits outside the visible part of the bar. */
  const HSCROLL_SELECTOR = '.seg, .seg-tabs, .chip-scroll, .chip-wrap, .form-switch, .mix-steps';
  let hscrollDragState = null;
  let hscrollRaf = 0;
  function updateHScrollBar(bar) {
    if (!bar) return;
    const max = bar.scrollWidth - bar.clientWidth;
    const can = max > 2;
    bar.dataset.scrollable = can ? '1' : '0';
    const left = can && bar.scrollLeft > 2;
    const right = can && (max - bar.scrollLeft) > 2;
    bar.classList.toggle('hscroll-left', !!left);
    bar.classList.toggle('hscroll-right', !!right);
  }
  function centerActiveHScroll(bar, behavior) {
    if (!bar || bar.scrollWidth - bar.clientWidth <= 2) return false;
    const active = bar.querySelector('.active, [aria-selected="true"], [aria-pressed="true"]');
    if (!active) return false;
    const br = bar.getBoundingClientRect();
    const ar = active.getBoundingClientRect();
    if (ar.width <= 0 || br.width <= 0) return false;
    if (ar.left < br.left + 2 || ar.right > br.right - 2) {
      try { active.scrollIntoView({ inline: 'center', block: 'nearest', behavior: behavior || 'smooth' }); }
      catch (e) { try { active.scrollIntoView(); } catch (e2) {} }
      return true;
    }
    return false;
  }
  function enhanceHScrollBars(opts) {
    opts = opts || {};
    const vh = window.innerHeight || document.documentElement.clientHeight || 0;
    $$(HSCROLL_SELECTOR).forEach(function (bar) {
      const isNew = bar.dataset.hscroll !== '1';
      if (isNew) {
        bar.dataset.hscroll = '1';
        bar.classList.add('hscroll-bar');
        bar.addEventListener('scroll', function () { updateHScrollBar(bar); }, { passive: true });
        if (barResizeObserver) { try { barResizeObserver.observe(bar); } catch (e) {} }
      }
      updateHScrollBar(bar);
      refreshSlideIndicator(bar);
      if (isNew || opts.center) {
        // Center the active button only when the bar is fully inside the viewport
        // (never yank the page vertically).
        const r = bar.getBoundingClientRect();
        if (r.width > 0 && r.top >= 0 && r.bottom <= vh) centerActiveHScroll(bar, opts.behavior || 'smooth');
      }
    });
  }
  let hscrollCenterPending = false;
  function scheduleHScrollRefresh(center) {
    if (center) hscrollCenterPending = true;
    if (hscrollRaf) cancelAnimationFrame(hscrollRaf);
    hscrollRaf = requestAnimationFrame(function () {
      hscrollRaf = 0;
      const c = hscrollCenterPending;
      hscrollCenterPending = false;
      enhanceHScrollBars({ center: c });
    });
  }
  function initHScroll() {
    // Scroll state updates (capture phase: the scroll event does not bubble).
    document.addEventListener('scroll', function (e) {
      const t = e.target;
      if (t && t.dataset && t.dataset.hscroll === '1') updateHScrollBar(t);
    }, true);
    // Mouse drag-to-scroll. Touch/pen pointers are left to native scrolling.
    document.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      const bar = e.target && e.target.closest ? e.target.closest(HSCROLL_SELECTOR) : null;
      if (!bar) return;
      if (bar.scrollWidth - bar.clientWidth <= 2) return;
      hscrollDragState = {
        bar: bar, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY,
        startLeft: bar.scrollLeft, moved: false
      };
    }, true);
    document.addEventListener('pointermove', function (e) {
      const d = hscrollDragState;
      if (!d || e.pointerId !== d.pointerId) return;
      const dx = e.clientX - d.startX, dy = e.clientY - d.startY;
      if (!d.moved) {
        // Small jitter stays a tap/click; only a clear horizontal drag starts dragging.
        if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(dy)) return;
        d.moved = true;
        d.bar.classList.add('is-dragging');
        try { if (d.bar.setPointerCapture) d.bar.setPointerCapture(e.pointerId); } catch (err) {}
        document.documentElement.classList.add('hscroll-dragging');
      }
      e.preventDefault();
      d.bar.scrollLeft = d.startLeft - dx;
      updateHScrollBar(d.bar);
    }, { passive: false, capture: true });
    function endHScrollDrag(e) {
      const d = hscrollDragState;
      if (!d) return;
      if (e && e.pointerId != null && e.pointerId !== d.pointerId) return;
      hscrollDragState = null;
      d.bar.classList.remove('is-dragging');
      document.documentElement.classList.remove('hscroll-dragging');
      if (d.moved) {
        // Wrong-tap guard: swallow the click that immediately follows a drag.
        d.bar._dragSuppressUntil = performance.now() + 280;
        const swallow = function (ev) {
          if (performance.now() <= d.bar._dragSuppressUntil) {
            ev.preventDefault(); ev.stopPropagation();
            if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
          }
          document.removeEventListener('click', swallow, true);
        };
        document.addEventListener('click', swallow, true);
        setTimeout(function () {
          try { document.removeEventListener('click', swallow, true); } catch (err) {}
          updateHScrollBar(d.bar);
        }, 320);
      }
    }
    document.addEventListener('pointerup', endHScrollDrag, true);
    document.addEventListener('pointercancel', endHScrollDrag, true);
    window.addEventListener('resize', function () { scheduleHScrollRefresh(false); });
    // Bars whose size changes (viewport resize, hidden -> shown screens, font
    // swap) re-position their sliding pill immediately.
    if (typeof ResizeObserver !== 'undefined') {
      barResizeObserver = new ResizeObserver(function (entries) {
        for (var i = 0; i < entries.length; i++) {
          var rb = entries[i].target;
          if (rb && rb.isConnected) { updateHScrollBar(rb); refreshSlideIndicator(rb); }
        }
      });
    }
    if (document.fonts && document.fonts.ready && document.fonts.ready.then) {
      try { document.fonts.ready.then(function () { scheduleHScrollRefresh(false); }); } catch (e) {}
    }
    // Bars are re-created with innerHTML all over the app -> observe & enhance.
    // class / aria-selected / aria-pressed changes catch selection changes on
    // persistent bars (songs tabs, doc tabs); childList catches bar rebuilds.
    if (typeof MutationObserver !== 'undefined' && document.body) {
      const mo = new MutationObserver(function (muts) {
        if (slideHandleMutations(muts)) scheduleHScrollRefresh(false);
      });
      mo.observe(document.body, {
        childList: true, subtree: true, attributes: true,
        attributeFilter: ['class', 'aria-selected', 'aria-pressed']
      });
    }
    enhanceHScrollBars();
  }

  /* ------------------------------------------- sliding selection indicator
     iOS segmented-control / Material 3 style sliding pill. Every single-
     selection bar (HSCROLL_SELECTOR) gets one .sliding-indicator child (see
     style.css). It is positioned in the bar's own scroll-content coordinates
     (offsetLeft/offsetTop/offsetWidth/offsetHeight) so it stays glued to the
     active button while the bar scrolls horizontally. Selection changes slide
     (transform + width/height, 280 ms); first paint and resize snap.
     When app.js rebuilds a whole bar with innerHTML, a short-lived memory map
     (bar id, or stable ancestor/signature/index key) remembers the previous
     active button's rect so the rebuilt pill still slides from the old
     selection to the new one. A bar that truly unmounts clears its memory. */
  const SLIDE_MEMORY_GRACE_MS = 1200;
  const slideMemory = Object.create(null);
  let barResizeObserver = null;

  function slidePrefersReducedMotion() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
  }
  function slideIndicatorOf(bar) {
    for (var i = 0; i < bar.children.length; i++) {
      if (bar.children[i].classList && bar.children[i].classList.contains('sliding-indicator')) return bar.children[i];
    }
    return null;
  }
  function slideFindActive(bar) {
    var kids = bar.children, fallback = null;
    for (var i = 0; i < kids.length; i++) {
      var k = kids[i];
      if (!k || k.nodeType !== 1) continue;
      if (k.classList && k.classList.contains('sliding-indicator')) continue;
      if (k.classList && k.classList.contains('active')) return k;
      if (!fallback && k.matches && k.matches('[aria-selected="true"], [aria-pressed="true"]')) fallback = k;
    }
    return fallback;
  }
  function slideActiveIdentity(el) {
    var parts = [];
    if (el.dataset) {
      var ks = Object.keys(el.dataset).sort();
      for (var i = 0; i < ks.length; i++) parts.push(ks[i] + '=' + el.dataset[ks[i]]);
    }
    return (el.textContent || '').replace(/\s+/g, ' ').trim() + '|' + parts.join(',');
  }
  function slideBarLabel(bar) {
    var label = bar.getAttribute('aria-label') || '';
    if (!label) {
      var host = bar.closest ? bar.closest('.setup-field') : null;
      if (host) { var lab = host.querySelector('.setup-label'); if (lab) label = lab.textContent || ''; }
    }
    if (!label) {
      var prev = bar.previousElementSibling;
      if (prev && prev.classList && prev.classList.contains('setup-label')) label = prev.textContent || '';
    }
    return label.replace(/\s+/g, ' ').trim();
  }
  function slideBarAncestorId(bar) {
    var a = bar.parentElement;
    while (a && a !== document.body && a !== document.documentElement) {
      if (a.id) return a.id;
      a = a.parentElement;
    }
    return '';
  }
  function slideBarSignature(bar) {
    var cls = Array.prototype.slice.call(bar.classList).filter(function (c) {
      return c !== 'hscroll-left' && c !== 'hscroll-right' && c !== 'is-dragging' && c !== 'hscroll-bar';
    }).sort().join('.');
    var modeEl = bar.querySelector('[data-mode]');
    var mode = modeEl && modeEl.dataset ? (modeEl.dataset.mode || '') : '';
    return cls + '|' + slideBarLabel(bar) + '|' + mode;
  }
  function slideBarKey(bar) {
    if (bar.id) return '#' + bar.id;
    var anc = slideBarAncestorId(bar);
    var sig = slideBarSignature(bar);
    var idx = 0;
    if (bar.isConnected) {
      var all = document.querySelectorAll(HSCROLL_SELECTOR), seen = 0;
      for (var i = 0; i < all.length; i++) {
        if (all[i] === bar) { idx = seen; break; }
        if (slideBarSignature(all[i]) === sig && slideBarAncestorId(all[i]) === anc) seen++;
      }
    }
    return anc + '|' + sig + '|' + idx;
  }
  function refreshSlideIndicator(bar) {
    if (!bar || !bar.isConnected) return;
    var ind = slideIndicatorOf(bar);
    var fresh = false;
    if (!ind) {
      ind = document.createElement('span');
      ind.className = 'sliding-indicator';
      ind.setAttribute('aria-hidden', 'true');
      // Appended last (absolutely positioned, z-index 0) so existing code/tests
      // that read the bar's first child as its first button keep working.
      bar.appendChild(ind);
      fresh = true;
    }
    var key = slideBarKey(bar);
    if (bar.dataset) bar.dataset.slideKey = key;
    var active = slideFindActive(bar);
    var now = performance.now();
    if (!active) {
      ind.classList.remove('is-ready', 'is-visible');
      ind._slideState = null;
      slideMemory[key] = { id: '', x: null, y: null, w: null, h: null, t: now, bar: bar };
      return;
    }
    var nx = active.offsetLeft, ny = active.offsetTop, nw = active.offsetWidth, nh = active.offsetHeight;
    if (nw <= 0 || nh <= 0) {
      // Bar sits inside a hidden screen: keep the last remembered rect, hide the pill.
      ind.classList.remove('is-visible');
      return;
    }
    var nid = slideActiveIdentity(active);
    var reduce = slidePrefersReducedMotion();
    var st = ind._slideState;
    var mem = slideMemory[key];
    var applyTarget = function (transition) {
      if (transition) ind.classList.add('is-ready'); else ind.classList.remove('is-ready');
      ind.style.transform = 'translate3d(' + nx + 'px, ' + ny + 'px, 0)';
      ind.style.width = nw + 'px';
      ind.style.height = nh + 'px';
      ind.classList.add('is-visible');
    };
    var applyRect = function (r) {
      ind.classList.remove('is-ready');
      ind.style.transform = 'translate3d(' + r.x + 'px, ' + r.y + 'px, 0)';
      ind.style.width = r.w + 'px';
      ind.style.height = r.h + 'px';
      ind.classList.add('is-visible');
    };
    if (fresh || !st) {
      // First paint or a rebuilt bar DOM: slide from the remembered previous
      // active button only when the selection actually changed.
      var canAnimate = false;
      if (mem && mem.id && mem.id !== nid && mem.x != null && mem.w > 0 && mem.h > 0) {
        var sameBar = mem.bar === bar; // bar element persisted, only its children were swapped
        var justRebuilt = (now - mem.t) < SLIDE_MEMORY_GRACE_MS; // freshened by slideHandleMutations
        canAnimate = !reduce && (sameBar || justRebuilt);
      }
      if (canAnimate) {
        applyRect(mem);
        void ind.offsetWidth; // commit the from-rect while the transition is still off
        applyTarget(true);
      } else {
        applyTarget(false);
        void ind.offsetWidth;
        ind.classList.add('is-ready');
      }
    } else {
      var changed = st.x !== nx || st.y !== ny || st.w !== nw || st.h !== nh;
      if (!changed) {
        ind.classList.add('is-visible', 'is-ready');
      } else if (!reduce && st.id !== nid) {
        // Persistent bar (class toggle): the enabled transition glides old -> new.
        applyTarget(true);
      } else {
        // Same selection, geometry moved (resize / relayout): snap without sliding.
        applyTarget(false);
        void ind.offsetWidth;
        ind.classList.add('is-ready');
      }
    }
    ind._slideState = { key: key, id: nid, x: nx, y: ny, w: nw, h: nh };
    slideMemory[key] = { id: nid, x: nx, y: ny, w: nw, h: nh, t: now, bar: bar };
  }
  function slideHandleMutations(muts) {
    if (!muts || !muts.length) return false;
    var relevant = false, removedKeys = null;
    for (var i = 0; i < muts.length; i++) {
      var m = muts[i];
      if (m.type === 'childList') {
        relevant = true;
        var rem = m.removedNodes;
        if (rem && rem.length) {
          for (var r = 0; r < rem.length; r++) {
            var rn = rem[r];
            if (!rn || rn.nodeType !== 1) continue;
            var rk = rn.dataset && rn.dataset.slideKey;
            if (rk) (removedKeys || (removedKeys = [])).push(rk);
            if (rn.querySelectorAll) {
              var inn = rn.querySelectorAll('[data-slide-key]');
              for (var q = 0; q < inn.length; q++) {
                var qk = inn[q].dataset && inn[q].dataset.slideKey;
                if (qk) (removedKeys || (removedKeys = [])).push(qk);
              }
            }
          }
        }
      } else if (m.type === 'attributes') {
        var t = m.target;
        if (t && t.nodeType === 1 && ((t.matches && t.matches(HSCROLL_SELECTOR)) || (t.closest && t.closest(HSCROLL_SELECTOR)))) relevant = true;
      }
    }
    if (removedKeys && removedKeys.length) {
      var connected = Object.create(null);
      var barsNow = $$(HSCROLL_SELECTOR);
      for (var b = 0; b < barsNow.length; b++) {
        var bk = barsNow[b].dataset && barsNow[b].dataset.slideKey;
        if (!bk) bk = slideBarKey(barsNow[b]);
        connected[bk] = true;
      }
      var tNow = performance.now();
      for (var k = 0; k < removedKeys.length; k++) {
        var rkey = removedKeys[k];
        if (connected[rkey]) {
          // In-place rebuild (same screen/modal re-rendered): keep the remembered
          // rect and mark it fresh so the rebuilt pill can slide from it.
          if (slideMemory[rkey]) slideMemory[rkey].t = tNow;
        } else if (slideMemory[rkey]) {
          delete slideMemory[rkey];
        }
      }
    }
    return relevant;
  }

  /* ------------------------------------------------------------- storage */
  function lsGet(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (raw == null) return fallback;
      return JSON.parse(raw);
    } catch (e) { return fallback; }
  }
  function lsSet(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
      return true;
    } catch (e) {
      showToast('保存に失敗しました', 'error', 'ストレージの空き容量不足、またはブラウザの保存制限が原因の可能性があります。不要なデータを削除するか、設定画面からバックアップを書き出してから再度お試しください。');
      return false;
    }
  }
  function lsRemove(key) { try { localStorage.removeItem(key); } catch (e) {} }

  /* ------------------------------------------------------------ app state */
  var state = {
    tab: 'home',
    settings: Object.assign({}, DEFAULT_SETTINGS),
    modeCfg: {
      practice: Object.assign({}, DEFAULT_MODE_CFG.practice),
      theory: Object.assign({}, DEFAULT_MODE_CFG.theory),
      mix: Object.assign({}, DEFAULT_MODE_CFG.mix)
    },
    favs: [],
    weak: [],
    songs: [],
    customProgs: [],
    history: [],
    stats: {},
    recent: [],
    libFilters: { q: '', root: null, cat: 'all', diff: 'all', bass: null, qual: null, rootMode: 'flat', limit: 120 },
    songsTab: 'progressions',
    ctEditingId: null,
    songdb: { localSongs: {}, favs: {}, queryTitle: '', queryArtist: '', filter: 'all', selectedId: null, midiPreview: null, jsonImport: null },
    ctJsonLast: null, ctJsonImport: null, ctJsonData: null,
    detail: null,
    practice: { mode: 'practice', session: null, summary: null, hintKeys: false, hintFret: false },
    guide: { songs: null, practice: null },
    pendingConfirm: null,
    midi: { supported: false, access: null, inputs: [], connected: false, statusText: '', questionPcs: new Set(), heldNotes: new Set(), lastJudge: null }
  };

  /* --------------------------------------------------------- toast / modal */
  function showToast(msg, type, detail) {
    var root = $('#toastRoot');
    if (!root) return;
    var el = document.createElement('div');
    el.className = 'toast ' + (type || 'info');
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.innerHTML = '<div class="toast-body"><strong>' + escapeHtml(msg) + '</strong>' + (detail ? '<p>' + escapeHtml(detail) + '</p>' : '') + '</div><button class="toast-x" aria-label="閉じる">' + svgIcon('x') + '</button>';
    el.querySelector('.toast-x').addEventListener('click', function () { el.remove(); });
    root.appendChild(el);
    while (root.children.length > 3) root.removeChild(root.firstChild);
    setTimeout(function () { if (el.parentNode) el.remove(); }, type === 'error' ? 7000 : 3200);
  }
  function openModal(html, label) {
    var root = $('#modalRoot');
    var wasOpen = root.innerHTML.trim().length > 0;
    root.innerHTML = '<div class="modal-backdrop' + (wasOpen ? '' : ' animated') + '" data-act="modal-backdrop"><div class="modal" role="dialog" aria-modal="true" aria-label="' + escapeAttr(label || 'ダイアログ') + '">' + html + '</div></div>';
    document.body.classList.add('modal-open');
  }
  function closeModal() {
    $('#modalRoot').innerHTML = '';
    document.body.classList.remove('modal-open');
    state.pendingConfirm = null;
    if (state.detail && !$('.detail-modal')) state.detail = null;
  }
  function openConfirm(opts) {
    state.pendingConfirm = opts.onConfirm || null;
    openModal(
      '<div class="modal-head"><h2>' + escapeHtml(opts.title || '確認') + '</h2><button class="icon-btn" data-act="modal-cancel" aria-label="閉じる">' + svgIcon('x') + '</button></div>' +
      '<div class="modal-body"><p class="confirm-msg">' + escapeHtml(opts.message || '') + '</p>' +
      '<div class="confirm-actions"><button class="btn ghost" data-act="modal-cancel">' + escapeHtml(opts.cancelLabel || 'キャンセル') + '</button>' +
      '<button class="btn ' + (opts.danger ? 'danger' : 'primary') + '" data-act="modal-confirm">' + escapeHtml(opts.confirmLabel || 'OK') + '</button></div></div>',
      opts.title || '確認');
  }

  /* ------------------------------------------------------ mastery / stats */
  function newStat() {
    return {
      n: 0, correct: 0, wrong: 0, streak: 0, bestStreak: 0, totalTime: 0, avgTime: 0,
      ease: 2.5, interval: 0, reps: 0, lapses: 0, due: 0, mastery: 0, status: 'new',
      lastPracticed: null, lastMode: null, display: ''
    };
  }
  function statAccuracy(st) { return st && st.n ? st.correct / st.n : 0; }
  function computeMasteryScore(st) {
    if (!st || !st.n) return 0;
    var acc = st.correct / st.n;
    var speedScore = clamp((6000 - (st.avgTime || 0)) / 4500, 0, 1);
    var streakScore = Math.min(st.streak || 0, 5) / 5;
    return Math.round(100 * (0.45 * acc + 0.25 * speedScore + 0.30 * streakScore));
  }
  function statusOf(st) {
    if (!st || !st.n) return 'new';
    var acc = st.correct / st.n;
    if (acc >= 0.8 && st.n >= 3 && (st.avgTime || 0) <= 3500 && (st.streak || 0) >= 3) return 'mastered';
    if (acc >= 0.8 && (st.avgTime || 0) > 3500) return 'almost';
    if (acc >= 0.8 && st.n >= 3) return 'almost';
    return 'learning';
  }
  function statusDetail(st) {
    var status = statusOf(st);
    if (status === 'new') return 'まだ練習していません。';
    var acc = Math.round(statAccuracy(st) * 100);
    if (status === 'mastered') return '正答率' + acc + '%・平均' + fmtSec(st.avgTime) + '・連続' + st.streak + '回 — 習得済みです。';
    if (status === 'almost') {
      if ((st.avgTime || 0) > 3500) return '正答率は' + acc + '%ですが、平均回答時間が' + fmtSec(st.avgTime) + '（基準3.50s以内）のため「習得途中」です。';
      return '正答率は' + acc + '%ですが、連続正解' + (st.streak || 0) + '/3回・練習回数' + st.n + '/3回のため「習得途中」です。';
    }
    return '正答率' + acc + '% — 繰り返し練習して正答率80%以上を目指しましょう。';
  }
  function statusBadgeHtml(status) {
    return '<span class="badge status-' + status + '">' + STATUS_LABELS[status] + '</span>';
  }
  function normalizeStat(raw, key) {
    var st = Object.assign(newStat(), raw || {});
    st.n = Number(st.n) || 0;
    st.correct = Number(st.correct) || 0;
    st.wrong = Number(st.wrong) || 0;
    st.streak = Number(st.streak) || 0;
    st.bestStreak = Number(st.bestStreak) || 0;
    st.totalTime = Number(st.totalTime) || 0;
    st.avgTime = Number(st.avgTime) || 0;
    st.ease = Number(st.ease) || 2.5;
    st.interval = Number(st.interval) || 0;
    st.reps = Number(st.reps) || 0;
    st.lapses = Number(st.lapses) || 0;
    st.due = Number(st.due) || 0;
    if (!st.display) st.display = key;
    st.mastery = computeMasteryScore(st);
    st.status = statusOf(st);
    return st;
  }

  function addHistoryEntry(entry) {
    state.history.push(entry);
    if (state.history.length > 400) state.history = state.history.slice(-400);
    lsSet(STORAGE.history, state.history);
  }
  function updateStat(display, parsed, ok, ms, mode, extra) {
    if (!parsed || !parsed.supported || parsed.isNoChord) return null;
    var canonical = parsed.canonical;
    var st = state.stats[canonical] ? normalizeStat(state.stats[canonical], canonical) : newStat();
    var prevStatus = statusOf(st);
    var prevMastery = computeMasteryScore(st);
    st.display = display || parsed.display;
    st.n += 1;
    if (ok) { st.correct += 1; st.streak += 1; if (st.streak > st.bestStreak) st.bestStreak = st.streak; }
    else { st.wrong += 1; st.streak = 0; st.lapses += 1; }
    st.totalTime += ms;
    st.avgTime = Math.round(st.totalTime / st.n);
    // SM-2-like spacing with speed influence
    if (ok) {
      var bonus = ms <= 3000 ? 0.12 : ms <= 5000 ? 0.05 : -0.04;
      st.ease = clamp((st.ease || 2.5) + bonus, 1.3, 3.2);
      st.reps = (st.reps || 0) + 1;
      st.interval = st.reps === 1 ? 1 : st.reps === 2 ? 3 : Math.round((st.interval || 1) * st.ease);
      st.due = Date.now() + st.interval * 86400000;
    } else {
      st.ease = clamp((st.ease || 2.5) - 0.2, 1.3, 3.2);
      st.reps = 0; st.interval = 0; st.due = Date.now() + 10 * 60000;
    }
    st.lastPracticed = new Date().toISOString();
    st.lastMode = mode;
    st.mastery = computeMasteryScore(st);
    st.status = statusOf(st);
    state.stats[canonical] = st;
    lsSet(STORAGE.stat(canonical), st);
    addHistoryEntry(Object.assign({ t: Date.now(), chord: display || parsed.display, canonical: canonical, mode: mode || 'practice', ok: !!ok, ms: ms }, extra || {}));
    return { prevStatus: prevStatus, newStatus: st.status, prevMastery: prevMastery, newMastery: st.mastery, stat: st };
  }

  /* --------------------------------------------------- favourites / weak */
  function isFav(key) { return state.favs.indexOf(key) >= 0; }
  function toggleFav(key) {
    var idx = state.favs.indexOf(key);
    if (idx >= 0) state.favs.splice(idx, 1); else state.favs.push(key);
    lsSet(STORAGE.favs, state.favs);
    return idx < 0;
  }
  function isWeak(canonical) { return state.weak.indexOf(canonical) >= 0; }
  function toggleWeak(canonical) {
    var idx = state.weak.indexOf(canonical);
    if (idx >= 0) state.weak.splice(idx, 1); else state.weak.push(canonical);
    lsSet(STORAGE.weak, state.weak);
    updateWeakUI(canonical);
    return idx < 0;
  }
  function updateWeakUI(canonical) {
    $$('[data-act="toggle-weak"]').forEach(function (b) {
      if (b.dataset.chord === canonical) {
        var on = isWeak(canonical);
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.innerHTML = svgIcon('flag') + (on ? '苦手を解除' : '苦手に登録');
      }
    });
    $$('.cc-weak').forEach(function (el) { if (el.dataset.chord === canonical) el.classList.toggle('hidden', !isWeak(canonical)); });
  }
  function computeWeakChords(limit) {
    var map = {};
    Object.keys(state.stats).forEach(function (k) {
      var st = normalizeStat(state.stats[k], k);
      var acc = statAccuracy(st);
      var score = (isWeak(k) ? 40 : 0) + (1 - acc) * 45 + (st.avgTime > 3500 ? Math.min(20, (st.avgTime - 3500) / 100) : 0) + st.wrong * 3 + (st.mastery < 50 ? 8 : 0);
      map[k] = { canonical: k, display: st.display || k, stat: st, manual: isWeak(k), score: score };
    });
    state.weak.forEach(function (k) {
      if (!map[k]) {
        var lib = D.CHORD_BY_ID[k];
        map[k] = { canonical: k, display: lib ? lib.symbol : k, stat: null, manual: true, score: 40 };
      }
    });
    return Object.values(map).filter(function (w) { return w.manual || (w.stat && w.stat.n > 0 && (statAccuracy(w.stat) < 0.85 || w.stat.avgTime > 3500 || w.stat.status !== 'mastered')); })
      .sort(function (a, b) { return b.score - a.score; }).slice(0, limit || 8);
  }

  /* --------------------------------------------------- audio helper functions */
  function chordMidiNotes(parsed, octave) {
    if (!parsed || !parsed.supported || parsed.isNoChord) return [];
    var oct = octave != null ? octave : state.settings.octave;
    var base = (oct + 1) * 12 + parsed.rootPc;
    var rp = parsed.rootPc;
    // parsed.tones[].pc is an ABSOLUTE pitch class (0-11, e.g. G major = 7,11,2),
    // so convert it to an interval above the root before adding it to `base`
    // (the old base + t.pc double-counted rootPc for every non-C root and played
    // the wrong chord / wrong octave). Sort so the root is always the lowest note.
    var arr = parsed.tones.map(function (t) {
      return base + ((t.pc - rp + 12) % 12);
    }).sort(function (a, b) { return a - b; });
    if (parsed.bass) {
      var rel = (parsed.bassPc - parsed.rootPc + 12) % 12;
      var bassMidi = base + rel;
      if (bassMidi >= base) bassMidi -= 12;
      arr = arr.filter(function (m) { return (m % 12) !== parsed.bassPc; });
      arr.unshift(bassMidi);
    }
    return arr;
  }
  function playChordPreview(parsed, opts) {
    opts = opts || {};
    if (!parsed || !parsed.supported || parsed.isNoChord) return;
    var oct = opts.octave != null ? opts.octave : state.settings.octave;
    var midis = opts.midis || chordMidiNotes(parsed, oct);
    var inst = opts.instrument || state.settings.instrument;
    var style = opts.style || state.settings.playStyle;
    if (!midis.length) return;
    if (style === 'arpeggio') {
      // Arpeggio = a sequence of single notes on timers -> unlock those note
      // elements inside this user gesture (still capped in audio.js).
      try { if (A.unlock) A.unlock({ midis: midis, notesOnly: true }); } catch (e) {}
      A.stopAll(25);
      A.stopArpeggio();
      A.playArpeggio(midis, { interval: 0.21, instrument: inst, velocity: 0.82 });
      return;
    }
    // Chord preview: ALWAYS one shot (strum 0 -> every note together), no timers.
    // MP3 fallback: pre-warm the single pre-mixed chord <audio> element, stop the
    // previous sound, then fire playChord() synchronously inside this tap gesture.
    try { if (A.prewarmChord) A.prewarmChord(midis); } catch (e) {}
    A.stopAll(25);
    A.stopArpeggio();
    A.playChord(midis, { instrument: inst, velocity: 0.84, strum: 0 });
  }
  function stopAllAudio() { A.stopAll(30); A.stopArpeggio(); releasePressedKey(); }

  /* Guide playback (progression / song / song DB): sound the chord of the event
     the guide just entered. Voices are tagged 'guide' so switching chords, or
     pausing/stopping the guide, releases only the previous guide chord — never
     the metronome clicks (separate path in audio.js) or the user's held notes.
     N.C. and unsupported notations are skipped safely (and silence the previous
     chord). Practice guide playback never calls this (no answer leaking). */
  function triggerGuideChord(idx, ev) {
    silenceGuideChord();
    if (!ev || ev.isNoChord || !ev.parsed || !ev.parsed.supported) return;
    var midis = chordMidiNotes(ev.parsed, state.settings.octave);
    if (!midis.length) return;
    try {
      A.playChord(midis, { instrument: state.settings.instrument, velocity: 0.84, strum: 0, _tag: 'guide' });
    } catch (e) {}
  }
  function silenceGuideChord(fadeMs) {
    try { if (A.stopTaggedVoices) A.stopTaggedVoices('guide', fadeMs == null ? 90 : fadeMs); } catch (e) {}
  }

  /* ------------------------------------------------------------ theme / init */
  function applyTheme() {
    var th = state.settings.theme || 'system';
    if (th === 'light' || th === 'dark') document.documentElement.setAttribute('data-theme', th);
    else document.documentElement.removeAttribute('data-theme');
    document.documentElement.style.colorScheme = (th === 'system') ? 'light dark' : th;
  }
  function updateEngineUI() {
    var eng = A.getEngine();
    var label = ENGINE_LABELS[eng] || ENGINE_LABELS.webaudio;
    var initErr = (A.getInitError ? A.getInitError() : null);
    var pill = $('#enginePill');
    if (pill) {
      pill.textContent = label;
      pill.title = '現在の音源エンジン: ' + label + (initErr ? '（Web Audio初期化失敗: ' + initErr.stage + ' / ' + initErr.name + '）' : '');
    }
    var rail = $('#railEngine'); if (rail) rail.textContent = '音源: ' + label;
  }

  function loadState() {
    var s = lsGet(STORAGE.settings, null);
    if (s && typeof s === 'object') state.settings = Object.assign({}, DEFAULT_SETTINGS, s);
    ['practice', 'theory', 'mix'].forEach(function (m) {
      var c = lsGet(STORAGE.mode(m), null);
      if (c && typeof c === 'object') state.modeCfg[m] = Object.assign({}, DEFAULT_MODE_CFG[m], c);
    });
    var favs = lsGet(STORAGE.favs, null); if (Array.isArray(favs)) state.favs = favs.filter(function (x) { return typeof x === 'string'; });
    var weak = lsGet(STORAGE.weak, null); if (Array.isArray(weak)) state.weak = weak.filter(function (x) { return typeof x === 'string'; });
    var songs = lsGet(STORAGE.songs, null); if (Array.isArray(songs)) state.songs = songs.filter(function (x) { return x && typeof x === 'object' && typeof x.text === 'string'; });
    var progs = lsGet(STORAGE.progressions, null); if (Array.isArray(progs)) state.customProgs = progs.filter(function (x) { return x && typeof x === 'object' && Array.isArray(x.chords); });
    var hist = lsGet(STORAGE.history, null); if (Array.isArray(hist)) state.history = hist.filter(function (x) { return x && typeof x === 'object'; });
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var key = localStorage.key(i);
        if (key && key.indexOf('cds:stat:') === 0) {
          var canon = key.slice('cds:stat:'.length);
          var raw = lsGet(key, null);
          if (raw && typeof raw === 'object') state.stats[canon] = normalizeStat(raw, canon);
        }
      }
    } catch (e) {}
    try {
      var recent = JSON.parse(sessionStorage.getItem('cds:recent') || '[]');
      if (Array.isArray(recent)) state.recent = recent;
      var tab = sessionStorage.getItem('cds:tab');
      if (tab && TAB_META[tab]) state.tab = tab;
    } catch (e) {}
    state.practice.hintKeys = !!state.settings.hintKeyboard;
    state.practice.hintFret = !!state.settings.hintFretboard;
    loadSongDbState();
  }

  /* --------------------------------------------------------- keyboard HTML */
  function keyboardHTML(parsed, opts) {
    opts = opts || {};
    var octaves = opts.octaves || 2;
    var baseOct = opts.baseOctave != null ? opts.baseOctave : state.settings.octave;
    baseOct = clamp(baseOct, 0, 7);
    var toneByPc = {};
    // opts.colorPcs (optional) narrows the coloured keys to one hand's notes.
    if (opts.colorPcs) {
      Object.keys(opts.colorPcs).forEach(function (pc) { toneByPc[pc] = opts.colorPcs[pc]; });
    } else if (parsed && parsed.tones) parsed.tones.forEach(function (t) { toneByPc[t.pc] = t; });
    var bassPc = (parsed && parsed.bassPc != null && !isNaN(parsed.bassPc)) ? Number(parsed.bassPc) : null;
    if (opts.bassDot === false) bassPc = null;
    var fingerMap = opts.fingerMap || null;
    var isLeftHand = opts.hand === 'left';
    function fingerOf(midi) {
      if (!fingerMap) return null;
      var f = fingerMap[midi];
      return (f != null && f >= 1 && f <= 5) ? Number(f) : null;
    }
    // Piano geometry: 7 white keys per octave (C D E F G A B) split the width
    // equally; the 5 black keys sit centered on the white-key boundaries after
    // C, D, F, G, A only — never on E–F (index 2→3) or B–C (index 6→next C).
    var whites = [0, 2, 4, 5, 7, 9, 11];
    var blacks = [{ pc: 1, after: 0 }, { pc: 3, after: 1 }, { pc: 6, after: 3 }, { pc: 8, after: 4 }, { pc: 10, after: 5 }];
    var totalWhite = octaves * 7;
    var wPct = 100 / totalWhite;
    var html = '<div class="piano' + (opts.compact ? ' compact' : '') + (isLeftHand ? ' left-hand-piano' : '') + '" data-piano role="group" aria-label="ピアノ鍵盤（' + baseOct + '〜' + (baseOct + octaves - 1) + 'オクターブ）">';
    for (var o = 0; o < octaves; o++) {
      var oct = baseOct + o;
      for (var wi = 0; wi < 7; wi++) {
        var pc = whites[wi];
        var midi = (oct + 1) * 12 + pc;
        var tone = toneByPc[pc];
        var isBass = bassPc != null && pc === bassPc;
        var finger = fingerOf(midi);
        var echo = false;
        if (opts.colorMidis) { if (!opts.colorMidis[midi]) tone = null; }
        else if (fingerMap && tone && !finger) echo = true;
        var name = T.SHARP_NAMES[pc] + oct;
        var roleTxt = tone ? ((tone.degreeName || tone.role || '') + ' ' + tone.label) : '';
        var aria = name + (tone ? '（' + roleTxt + '）' : '') + (isBass ? '・ベース' : '') + (finger ? '・指' + finger : '');
        html += '<button type="button" class="pk-key white' + (tone ? (isLeftHand ? ' hand-left' : ' role-' + tone.group) : '') + (isBass ? ' bass-key' : '') + (finger ? ' has-finger' : '') + (echo ? ' tone-echo' : '') + '" data-midi="' + midi + '" data-pc="' + pc + '"' + (isBass ? ' data-bass="1"' : '') + ' aria-label="' + escapeAttr(aria) + '">' +
          (finger ? '<span class="pk-finger" data-finger="' + finger + '" aria-hidden="true">' + finger + '</span>' : '') +
          (tone ? '<span class="pk-role" aria-hidden="true">' + escapeHtml(tone.label) + '</span>' : '') +
          '<span class="pk-note">' + name + '</span></button>';
      }
    }
    for (var o2 = 0; o2 < octaves; o2++) {
      var oct2 = baseOct + o2;
      for (var bi = 0; bi < blacks.length; bi++) {
        var b = blacks[bi];
        var pc2 = b.pc;
        var midi2 = (oct2 + 1) * 12 + pc2;
        var tone2 = toneByPc[pc2];
        var isBass2 = bassPc != null && pc2 === bassPc;
        var finger2 = fingerOf(midi2);
        var echo2 = false;
        if (opts.colorMidis) { if (!opts.colorMidis[midi2]) tone2 = null; }
        else if (fingerMap && tone2 && !finger2) echo2 = true;
        var boundary = (o2 * 7 + b.after + 1) * wPct;
        var width = wPct * 0.62;
        var left = boundary - width / 2;
        var bname = T.SHARP_NAMES[pc2] + oct2;
        var roleTxt2 = tone2 ? ((tone2.degreeName || tone2.role || '') + ' ' + tone2.label) : '';
        var aria2 = bname + (tone2 ? '（' + roleTxt2 + '）' : '') + (isBass2 ? '・ベース' : '') + (finger2 ? '・指' + finger2 : '');
        html += '<button type="button" class="pk-key black' + (tone2 ? (isLeftHand ? ' hand-left' : ' role-' + tone2.group) : '') + (isBass2 ? ' bass-key' : '') + (finger2 ? ' has-finger' : '') + (echo2 ? ' tone-echo' : '') + '" data-midi="' + midi2 + '" data-pc="' + pc2 + '"' + (isBass2 ? ' data-bass="1"' : '') + ' style="left:' + left.toFixed(3) + '%;width:' + width.toFixed(3) + '%" aria-label="' + escapeAttr(aria2) + '">' +
          (finger2 ? '<span class="pk-finger" data-finger="' + finger2 + '" aria-hidden="true">' + finger2 + '</span>' : '') +
          (tone2 ? '<span class="pk-role" aria-hidden="true">' + escapeHtml(tone2.label) + '</span>' : '') +
          '<span class="pk-note">' + bname + '</span></button>';
      }
    }
    html += '</div>';
    if (opts.octaveMarks) {
      // Octave landmark labels (C3 / C4 / C5 ...) under the C key of each octave.
      var marks = '<div class="pk-octmarks" aria-hidden="true">';
      for (var om = 0; om < octaves; om++) {
        var cCenter = (om * 7 + 0.5) * wPct;
        marks += '<span class="pk-octmark" style="left:' + cCenter.toFixed(3) + '%">C' + (baseOct + om) + '</span>';
      }
      marks += '</div>';
      return '<div class="piano-wrap">' + html + marks + '</div>';
    }
    return html;
  }

  /* ------------------------------------------- keyboard guide (fingers/hands)
     Renders the keyboard guide from Theory.keyboardGuide():
       - per-key finger number badges (1-5) on the held notes
       - legend chips ("1 D4 親指") right under the keyboard
       - octave landmark labels (C3 / C4 / C5)
       - "right" (右手だけ): one 2-octave keyboard, all chord tones coloured
       - "both" (両手で): left hand (bass/root, C3–B3, purple) + right hand
         (remaining tones, C4–B5) in two panels (stacked on narrow phones). */
  function kbChipHTML(note) {
    return '<span class="kb-chip role-' + (note.group || 'root') + '" data-finger="' + note.finger + '"><span class="kb-chip-f" aria-hidden="true">' + note.finger + '</span><strong>' + escapeHtml(note.name) + '</strong><small>' + escapeHtml(note.fingerName) + '</small></span>';
  }
  function kbFootnoteHTML() {
    return '<p class="kb-footnote tiny muted">鍵盤の1は親指、5は小指。C4は中央のド。指番号は一例なので、手がつらいときは無理に広げないでね。</p>';
  }
  function keyboardGuideHTML(parsed, opts) {
    opts = opts || {};
    var oct = opts.octave != null ? opts.octave : state.settings.octave;
    var hands = opts.hands === 'both' ? 'both' : 'right';
    var guide = T.keyboardGuide(parsed, { octave: oct, hands: hands });
    if (!guide.ok) return keyboardHTML(parsed, { octaves: 2, baseOctave: oct, compact: opts.compact });
    function fingerMapOf(hand) {
      var m = {};
      hand.notes.forEach(function (n) { m[n.midi] = n.finger; });
      return m;
    }
    function colorMapOf(hand) {
      var m = {};
      hand.notes.forEach(function (n) {
        if (n.tone) m[n.pc] = { pc: n.pc, label: n.label, group: n.group, role: n.role, degreeName: n.degreeName };
      });
      return m;
    }
    function midiMapOf(hand) {
      var m = {};
      hand.notes.forEach(function (n) { m[n.midi] = true; });
      return m;
    }
    if (hands === 'both') {
      var left = guide.left, right = guide.right;
      var leftPiano = keyboardHTML(parsed, {
        octaves: left.octaves, baseOctave: left.baseOctave, compact: opts.compact,
        colorPcs: colorMapOf(left), colorMidis: midiMapOf(left), fingerMap: fingerMapOf(left), hand: 'left', bassDot: false, octaveMarks: true
      });
      var rightPiano = keyboardHTML(parsed, {
        octaves: right.octaves, baseOctave: right.baseOctave, compact: opts.compact,
        colorPcs: colorMapOf(right), colorMidis: midiMapOf(right), fingerMap: fingerMapOf(right), hand: 'right', bassDot: false, octaveMarks: true
      });
      return '<div class="kb-guide kb-guide-both" data-hands="both">' +
        '<div class="kb-hands-grid">' +
        '<div class="kb-panel kb-panel-left"><div class="kb-hand-head"><span class="kb-hand-dot left" aria-hidden="true"></span>左手<span class="kb-hand-sub">ベース／ルート C3〜</span></div>' + leftPiano +
        '<div class="kb-chips" aria-label="左手の指番号">' + (left.notes.length ? left.notes.map(kbChipHTML).join('') : '<span class="tiny muted">左手の音はありません</span>') + '</div></div>' +
        '<div class="kb-panel kb-panel-right"><div class="kb-hand-head"><span class="kb-hand-dot right" aria-hidden="true"></span>右手<span class="kb-hand-sub">残りの構成音 C4〜</span></div>' + rightPiano +
        '<div class="kb-chips" aria-label="右手の指番号">' + (right.notes.length ? right.notes.map(kbChipHTML).join('') : '<span class="tiny muted">右手の音はありません（左手のみ）</span>') + '</div></div>' +
        '</div>' + kbFootnoteHTML() + '</div>';
    }
    var r = guide.right;
    var rightOnlyPiano = keyboardHTML(parsed, {
      octaves: r.octaves, baseOctave: r.baseOctave, compact: opts.compact,
      fingerMap: fingerMapOf(r), octaveMarks: true
    });
    return '<div class="kb-guide kb-guide-right" data-hands="right">' + rightOnlyPiano +
      '<div class="kb-chips" aria-label="指番号">' + r.notes.map(kbChipHTML).join('') + '</div>' +
      kbFootnoteHTML() + '</div>';
  }
  function legendHTML() {
    return '<div class="legend" aria-label="役割の色分け凡例">' +
      '<span class="lg"><i class="role-dot role-root"></i>ルート</span>' +
      '<span class="lg"><i class="role-dot role-third"></i>3度</span>' +
      '<span class="lg"><i class="role-dot role-fifth"></i>5度</span>' +
      '<span class="lg"><i class="role-dot role-seventh"></i>7度</span>' +
      '<span class="lg"><i class="role-dot role-tension"></i>テンション</span></div>';
  }

  /* ----------------------------------------------------------- guitar SVG */
  function chordDiagramSVG(parsed, fingering) {
    if (!fingering) return '<p class="muted small">このコードのギター・フォームは自動生成できませんでした。指板タブで構成音の位置を確認できます。</p>';
    var frets = fingering.frets || [];
    var fingers = fingering.fingers || [];
    var barre = fingering.barre || null;
    var base = fingering.baseFret || 1;
    var W = 200, H = 240, left = 38, right = 166, top = 62, bottom = 214;
    var strGap = (right - left) / 5;
    var fretGap = (bottom - top) / 5;
    function x(s) { return left + s * strGap; }
    function yLine(f) { return top + (f - base) * fretGap; }
    function yDot(f) { return top + (f - base + 0.5) * fretGap; }
    var out = '<svg class="chord-diagram" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + escapeAttr(parsed.display + ' のギターコード図') + '">';
    out += '<rect x="' + left + '" y="' + top + '" width="' + (right - left) + '" height="' + (bottom - top) + '" class="cd-board" rx="4"/>';
    // strings
    for (var s = 0; s < 6; s++) {
      var sw = (s === 0 || s === 5) ? 2.2 : 1.4;
      out += '<line x1="' + x(s) + '" y1="' + top + '" x2="' + x(s) + '" y2="' + bottom + '" class="cd-string" stroke-width="' + sw + '"/>';
    }
    // frets & numbers
    for (var r = 0; r <= 5; r++) {
      var yy = top + r * fretGap;
      var isNut = (base === 1 && r === 0);
      out += '<line x1="' + left + '" y1="' + yy + '" x2="' + right + '" y2="' + yy + '" class="' + (isNut ? 'cd-nut' : 'cd-fret') + '" stroke-width="' + (isNut ? 5 : 1.5) + '"/>';
      if (r < 5) {
        var fl = base + r;
        out += '<text x="' + (left - 12) + '" y="' + (yy + fretGap * 0.5 + 4) + '" class="cd-fretnum" text-anchor="end">' + fl + '</text>';
      }
    }
    if (base > 1) out += '<text x="' + (left - 12) + '" y="' + (top - 8) + '" class="cd-fretnum" text-anchor="end">' + base + 'fr</text>';
    // string names bottom
    for (var s2 = 0; s2 < 6; s2++) {
      out += '<text x="' + x(s2) + '" y="' + (bottom + 20) + '" class="cd-stringname" text-anchor="middle">' + D.STRING_NAMES[s2] + '</text>';
    }
    // open / mute markers
    for (var s3 = 0; s3 < 6; s3++) {
      var fv = frets[s3];
      if (fv === -1) {
        out += '<text x="' + x(s3) + '" y="' + (top - 20) + '" class="cd-mute" text-anchor="middle">×</text>';
      } else if (fv === 0) {
        var omidi = D.OPEN_MIDI[s3];
        out += '<g data-fb-midi="' + omidi + '" class="cd-hit"><circle cx="' + x(s3) + '" cy="' + (top - 27) + '" r="7" class="cd-open"/><text x="' + x(s3) + '" y="' + (top - 23.5) + '" class="cd-open-text" text-anchor="middle">○</text></g>';
      }
    }
    // barre
    if (barre && barre.fret >= base && barre.fret <= base + 4) {
      var bx1 = x(barre.from) - 11, bx2 = x(barre.to) + 11;
      var by = yDot(barre.fret);
      out += '<rect x="' + bx1 + '" y="' + (by - 10) + '" width="' + (bx2 - bx1) + '" height="20" rx="10" class="cd-barre"/>';
      out += '<text x="' + ((bx1 + bx2) / 2) + '" y="' + (by + 4) + '" class="cd-finger" text-anchor="middle">1</text>';
    }
    // dots
    for (var s4 = 0; s4 < 6; s4++) {
      var f4 = frets[s4];
      if (f4 > 0 && f4 >= base && f4 <= base + 4) {
        if (barre && f4 === barre.fret && s4 >= barre.from && s4 <= barre.to) continue;
        var cxm = x(s4), cym = yDot(f4);
        var midi4 = D.OPEN_MIDI[s4] + f4;
        out += '<g data-fb-midi="' + midi4 + '" class="cd-hit"><circle cx="' + cxm + '" cy="' + cym + '" r="11" class="cd-dot"/><text x="' + cxm + '" y="' + (cym + 4) + '" class="cd-finger" text-anchor="middle">' + (fingers[s4] || '') + '</text></g>';
      }
    }
    out += '</svg>';
    return out;
  }

  function fretboardSVG(parsed) {
    var W = 360, H = 190, left = 34, right = 352, top = 32, bottom = 156;
    var fretW = (right - left) / 12;
    var strGap = (bottom - top) / 5;
    var toneByPc = {};
    if (parsed && parsed.tones) parsed.tones.forEach(function (t) { toneByPc[t.pc] = t; });
    function yOf(s) { return bottom - s * strGap; }
    var out = '<svg class="fretboard" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + escapeAttr((parsed ? parsed.display : '') + ' のギター指板') + '">';
    out += '<rect x="' + left + '" y="' + (top - 6) + '" width="' + (right - left) + '" height="' + (bottom - top + 12) + '" rx="6" class="fb-board"/>';
    // fret lines
    for (var f = 0; f <= 12; f++) {
      var xx = left + f * fretW;
      out += '<line x1="' + xx + '" y1="' + (top - 6) + '" x2="' + xx + '" y2="' + (bottom + 6) + '" class="' + (f === 0 ? 'fb-nut' : 'fb-fret') + '"/>';
      if (f > 0) out += '<text x="' + (left + (f - 0.5) * fretW) + '" y="' + (top - 14) + '" class="fb-fretnum" text-anchor="middle">' + f + '</text>';
    }
    // fret markers
    [3, 5, 7, 9].forEach(function (fr) {
      out += '<circle cx="' + (left + (fr - 0.5) * fretW) + '" cy="' + ((top + bottom) / 2) + '" r="3.4" class="fb-marker"/>';
    });
    out += '<circle cx="' + (left + (12 - 0.5) * fretW) + '" cy="' + ((top + bottom) / 2 - 17) + '" r="3.4" class="fb-marker"/>';
    out += '<circle cx="' + (left + (12 - 0.5) * fretW) + '" cy="' + ((top + bottom) / 2 + 17) + '" r="3.4" class="fb-marker"/>';
    // strings
    for (var s = 0; s < 6; s++) {
      var yy = yOf(s);
      var sw = (s === 0 || s === 5) ? 1.9 : 1.2;
      out += '<line x1="' + (left - 16) + '" y1="' + yy + '" x2="' + right + '" y2="' + yy + '" class="fb-string" stroke-width="' + sw + '"/>';
      out += '<text x="10" y="' + (yy + 3.5) + '" class="fb-stringname" text-anchor="middle">' + D.STRING_NAMES[s] + '</text>';
    }
    // hit areas
    for (var s2 = 0; s2 < 6; s2++) {
      for (var f2 = 0; f2 <= 12; f2++) {
        var hx = f2 === 0 ? (left - 24) : (left + (f2 - 1) * fretW);
        var hw = f2 === 0 ? 22 : fretW;
        var midi = D.OPEN_MIDI[s2] + f2;
        out += '<rect data-fb-midi="' + midi + '" class="fb-hit" x="' + hx + '" y="' + (yOf(s2) - strGap / 2) + '" width="' + hw + '" height="' + strGap + '"><title>' + escapeHtml(T.noteNameFromMidi(midi, false) + '（' + D.STRING_NAMES[s2] + '弦 ' + f2 + 'フレット）') + '</title></rect>';
      }
    }
    // chord tone markers
    for (var s3 = 0; s3 < 6; s3++) {
      for (var f3 = 0; f3 <= 12; f3++) {
        var midi3 = D.OPEN_MIDI[s3] + f3;
        var pc = midi3 % 12;
        var tone = toneByPc[pc];
        if (!tone) continue;
        var nx = f3 === 0 ? (left - 13) : (left + (f3 - 0.5) * fretW);
        var ny = yOf(s3);
        out += '<g class="fb-note-g" pointer-events="none"><circle cx="' + nx + '" cy="' + ny + '" r="8.6" class="fb-note role-' + tone.group + '"/><text x="' + nx + '" y="' + (ny + 3) + '" class="fb-note-text" text-anchor="middle">' + escapeHtml(T.SHARP_NAMES[pc]) + '</text></g>';
      }
    }
    out += '</svg>';
    return out;
  }

  /* ---------------- piano keyboard: multi-touch + one-shot natural decay ----------------
     Active pointers are tracked per pointerId (Map), so several keys can be held
     at once and lifting one finger never affects the other fingers' keys. Every
     key press plays its note one-shot (no { hold:true }, no noteOff on release):
     the Salamander sample rings out to its natural end (2.8 s with tail fade) and
     synths decay on their own envelope. pointerup / pointercancel / pointerleave
     only clears that pointer's .pressed visual. */
  var activePianoPointers = new Map(); // pointerId -> { el, midi }
  var heldFretMidi = null;
  function pressKeyElement(el, pointerId) {
    var pid = (pointerId == null) ? 0 : pointerId;
    var prev = activePianoPointers.get(pid);
    if (prev && prev.el && prev.el !== el) prev.el.classList.remove('pressed');
    // Visual pressed state is applied synchronously, independent of audio.
    el.classList.add('pressed');
    var midi = Number(el.dataset.midi);
    activePianoPointers.set(pid, { el: el, midi: isNaN(midi) ? null : midi });
    if (!isNaN(midi)) {
      // One-shot: plays to the natural end of the sample (never cut on key-up).
      A.playNote(midi, { instrument: state.settings.instrument, velocity: 0.86 });
    }
  }
  function releaseKeyPointer(pointerId) {
    var pid = (pointerId == null) ? 0 : pointerId;
    var entry = activePianoPointers.get(pid);
    if (!entry) return false;
    activePianoPointers.delete(pid);
    var stillPressed = false;
    activePianoPointers.forEach(function (v) { if (v.el === entry.el) stillPressed = true; });
    if (!stillPressed && entry.el) entry.el.classList.remove('pressed');
    return true;
  }
  function releaseAllKeyPointers() {
    activePianoPointers.forEach(function (entry) { if (entry.el) entry.el.classList.remove('pressed'); });
    activePianoPointers.clear();
  }
  function releaseFretHold() {
    if (heldFretMidi != null) { var fm = heldFretMidi; heldFretMidi = null; try { A.noteOff(fm); } catch (e) {} }
  }
  function releasePressedKey() {
    // Piano keys are one-shot: this only clears their pressed visuals (no noteOff cut).
    releaseAllKeyPointers();
    releaseFretHold();
  }
  function pressFretElement(el) {
    var midi = Number(el.dataset.fbMidi || el.getAttribute('data-fb-midi'));
    if (heldFretMidi != null) { try { A.noteOff(heldFretMidi); } catch (e) {} heldFretMidi = null; }
    if (!isNaN(midi)) {
      heldFretMidi = midi;
      A.playNote(midi, { instrument: state.settings.instrument === 'synth' ? 'synth' : state.settings.instrument, velocity: 0.84, hold: true });
    }
    var target = el.closest ? el.closest('.cd-hit') : null;
    if (target) {
      target.classList.add('pressed');
      setTimeout(function () { target.classList.remove('pressed'); }, 180);
    }
  }

  /* =========================================================== NAVIGATION */
  function showTab(tab, opts) {
    opts = opts || {};
    if (!TAB_META[tab]) tab = 'home';
    var s = state.practice.session;
    if (state.tab === 'practice' && tab !== 'practice' && s && !opts.force) {
      openConfirm({
        title: '練習を中断しますか？', message: '進行中の練習を終了して移動します。',
        confirmLabel: '終了して移動', cancelLabel: '練習を続ける', danger: true,
        onConfirm: function () { finishSession(true); showTab(tab, { force: true }); }
      });
      return;
    }
    if (tab === 'practice' && !s && state.practice.summary && !opts.keepSummary) {
      // user manually returns to practice tab: show summary or setup? show setup only when summary closed; keep summary visible if present
    }
    state.tab = tab;
    try { sessionStorage.setItem('cds:tab', tab); } catch (e) {}
    $$('.screen').forEach(function (el) { el.classList.toggle('hidden', el.dataset.screen !== tab); });
    $$('.nav-btn').forEach(function (b) {
      var on = b.dataset.tab === tab;
      b.classList.toggle('active', on);
      b.setAttribute('aria-current', on ? 'page' : 'false');
    });
    var meta = TAB_META[tab];
    $('#screenTitle').textContent = meta[0];
    $('#screenSubtitle').textContent = meta[1];
    if (tab !== 'songs' && state.guide.songs && state.guide.songs.isPlaying()) state.guide.songs.pause();
    if (tab !== 'practice' && state.guide.practice && state.guide.practice.isPlaying()) state.guide.practice.pause();
    if (tab !== 'audio' && apState.playing) apPause();
    updateEngineUI();
    if (tab === 'home') renderHome();
    else if (tab === 'library') renderLibrary();
    else if (tab === 'songs') renderSongs();
    else if (tab === 'audio') renderAudioScreen();
    else if (tab === 'practice') renderPracticeScreen();
    else if (tab === 'analysis') renderAnalysis();
    else if (tab === 'settings') renderSettings();
    scheduleHScrollRefresh(false);
    window.scrollTo(0, 0);
  }

  /* ================================================================ HOME */
  function getRecentItems() {
    var out = [];
    state.recent.forEach(function (r) {
      if (r.type === 'prog') {
        var p = findProgression(r.id);
        if (p) out.push({ type: 'prog', id: p.id, name: p.name, meta: p.key + ' ・ ' + p.chords.length + 'コード' });
      } else if (r.type === 'song') {
        var s = findSong(r.id);
        if (s) out.push({ type: 'song', id: s.id, name: s.title, meta: (s.artist || '推定') + ' ・ Key ' + (s.key || '—') });
      }
    });
    if (!out.length) {
      out.push({ type: 'prog', id: 'prog-basic', name: '基本進行 C – Am – F – G', meta: 'Key C ・ 4コード' });
      out.push({ type: 'song', id: D.SAMPLE_SONG.id, name: D.SAMPLE_SONG.title, meta: 'ChordTube形式・AI解析推定データ' });
    }
    return out.slice(0, 4);
  }
  function pushRecent(type, id) {
    state.recent = state.recent.filter(function (r) { return !(r.type === type && r.id === id); });
    state.recent.unshift({ type: type, id: id, at: Date.now() });
    state.recent = state.recent.slice(0, 6);
    try { sessionStorage.setItem('cds:recent', JSON.stringify(state.recent)); } catch (e) {}
  }
  function renderHome() {
    var el = $('#homeContent');
    var statList = Object.values(state.stats).map(function (st) { return normalizeStat(st, st.display); });
    var mastered = statList.filter(function (st) { return st.status === 'mastered'; }).length;
    var almost = statList.filter(function (st) { return st.status === 'almost'; }).length;
    var today = todayKey();
    var todayCount = state.history.filter(function (h) { return todayKey(h.t) === today; }).length;
    var totalN = statList.reduce(function (a, b) { return a + b.n; }, 0);
    var totalC = statList.reduce(function (a, b) { return a + (b.correct || 0); }, 0);
    var accuracy = totalN ? Math.round(100 * totalC / totalN) : null;
    var weak = computeWeakChords(6);
    var favItems = buildFavItems();
    var recent = getRecentItems();
    var quickRec = state.modeCfg.practice.source === 'change' ? 'コードチェンジ' : state.modeCfg.practice.source === 'song' ? '楽曲進行' : 'ランダム';
    var html = '';
    html += '<section class="hero-card card">' +
      '<div class="hero-head"><div><p class="eyebrow">TODAY</p><h2>今日のドリル</h2><p class="muted small">' + new Date().toLocaleDateString('ja-JP', { month: 'long', day: 'numeric', weekday: 'short' }) + ' — コードを見た瞬間に、指が動くまで。</p></div>' +
      '<div class="hero-count"><strong>' + todayCount + '</strong><span>今日の練習</span></div></div>' +
      '<div class="stat-grid">' +
      '<div class="stat-tile"><strong>' + mastered + '</strong><span>習得コード数</span>' + (almost ? '<em>習得途中 ' + almost + '</em>' : '') + '</div>' +
      '<div class="stat-tile"><strong>' + (accuracy == null ? '—' : accuracy + '%') + '</strong><span>正答率</span></div>' +
      '<div class="stat-tile"><strong>' + statList.length + '</strong><span>学習コード</span></div>' +
      '</div>' +
      '<div class="hero-actions"><button class="btn primary lg" data-act="quick-start">' + svgIcon('play') + 'ワンタップ練習開始</button>' +
      '<div class="quick-sub"><span class="muted small">現在の設定: ' + quickRec + ' ・ ' + escapeHtml(instLabel()) + '</span>' +
      '<div class="quick-chips"><button class="btn tonal sm" data-act="quick-weak">苦手を集中</button><button class="btn tonal sm" data-act="quick-change">コードチェンジ</button></div></div></div>' +
      '</section>';

    html += '<button type="button" class="home-audio-cta card" data-act="go-audio-drop">' +
      '<span class="hac-ic" aria-hidden="true">🎵</span>' +
      '<span class="hac-text"><strong>音源から自動コード解析</strong><small>MP3 / WAV / M4A を選ぶだけ — コードを判定して音源と一緒に流れます</small></span>' +
      svgIcon('chevron-right') + '</button>';

    html += '<section class="section"><div class="sec-head"><h2>苦手コード</h2><button class="btn ghost sm" data-act="go-library-weak">コードを探す</button></div>';
    if (!weak.length) html += '<div class="empty card"><p class="muted small">まだ苦手コードはありません。練習を始めると、正答率や回答速度から苦手なコードを自動で表示します。コード詳細から手動で「苦手」登録もできます。</p></div>';
    else {
      html += '<div class="card weak-card"><div class="weak-list">';
      weak.forEach(function (w) {
        var st = w.stat;
        html += '<button class="weak-item" data-act="weak-focus" data-chord="' + escapeAttr(w.canonical) + '">' +
          '<span class="weak-sym">' + renderColoredChord(w.display) + '</span>' +
          '<span class="weak-meta">' + (st ? '正答率' + Math.round(statAccuracy(st) * 100) + '% ・ ' + fmtSec(st.avgTime) : '未練習') + '</span>' +
          (w.manual ? '<span class="mini-flag weak">手動</span>' : '') + (st ? statusBadgeHtml(statusOf(st)) : '') + '</button>';
      });
      html += '</div><p class="tiny muted">タップでそのまま集中練習を開始します。</p></div>';
    }
    html += '</section>';

    html += '<section class="section"><div class="sec-head"><h2>お気に入り</h2></div>';
    if (!favItems.length) html += '<div class="empty card"><p class="muted small">コードや進行の ☆ をタップすると、ここに表示されます。</p></div>';
    else {
      html += '<div class="fav-row">';
      favItems.slice(0, 10).forEach(function (f) {
        html += '<button class="fav-chip" data-act="' + f.act + '" data-' + f.attr + '="' + escapeAttr(f.id) + '">' + svgIcon('star') + '<span>' + (f.type === 'chord' ? renderColoredChord(f.label) : escapeHtml(f.label)) + '</span></button>';
      });
      html += '</div>';
    }
    html += '</section>';

    html += '<section class="section"><div class="sec-head"><h2>最近の楽曲・進行</h2></div><div class="recent-list">';
    recent.forEach(function (r) {
      html += '<div class="recent-item"><div><strong>' + escapeHtml(r.name) + '</strong><span class="muted small">' + escapeHtml(r.meta) + '</span></div>' +
        '<button class="btn tonal sm" data-act="' + (r.type === 'prog' ? 'practice-prog' : 'practice-song') + '" data-id="' + escapeAttr(r.id) + '">練習する</button></div>';
    });
    html += '</div></section>';
    el.innerHTML = html;
  }
  function instLabel() { return INST_LABELS[state.settings.instrument] || 'ピアノ'; }
  function buildFavItems() {
    var out = [];
    state.favs.forEach(function (key) {
      var idx = key.indexOf(':');
      var type = key.slice(0, idx), id = key.slice(idx + 1);
      if (type === 'chord') {
        var c = D.CHORD_BY_ID[id];
        out.push({ type: 'chord', id: id, label: c ? c.symbol : id, act: 'open-chord', attr: 'chord' });
      } else if (type === 'prog') {
        var p = findProgression(id);
        if (p) out.push({ type: 'prog', id: id, label: p.name, act: 'practice-prog', attr: 'id' });
      } else if (type === 'song') {
        var s = findSong(id);
        if (s) out.push({ type: 'song', id: id, label: s.title, act: 'practice-song', attr: 'id' });
      }
    });
    return out;
  }

  /* =========================================================================
     CHORD DICTIONARY (網羅コード帳) — 全12音 × 拡張/テンション/オルタード +
     オンコード（分数コード）/X を動的生成。基本253コード（D.CHORDS）はそのまま
     維持し、検索・ルート/種類/ベース音ピッカーで必要な分だけ描画する。
     ========================================================================= */
  const DICT_ROOT_NAMES = {
    flat: ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'],
    sharp: ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
  };
  /* Quality catalog: suffix is the ChordTube-style spelling shown in the dictionary;
     aliases are search-only (M7(9) <-> maj9, m7(9) <-> m9, m7(b5) <-> m7-5 <-> ø7 ...). */
  const DICT_QUALITIES = [
    { id: 'maj', label: 'メジャー', suffix: '', cat: 'major', diff: 1, aliases: 'major M' },
    { id: 'm', label: 'マイナー', suffix: 'm', cat: 'minor', diff: 1, aliases: 'min minor' },
    { id: '5', label: 'パワーコード (5)', suffix: '5', cat: 'other', diff: 1, aliases: 'power' },
    { id: '6', label: '6th', suffix: '6', cat: 'extension', diff: 2, aliases: 'six' },
    { id: 'm6', label: 'm6', suffix: 'm6', cat: 'extension', diff: 2, aliases: 'min6' },
    { id: '6_9', label: '6(9)', suffix: '6(9)', cat: 'extension', diff: 3, aliases: '6/9 69 sixnine' },
    { id: 'm6_9', label: 'm6(9)', suffix: 'm6(9)', cat: 'extension', diff: 3, aliases: 'm6/9' },
    { id: '7', label: '7th', suffix: '7', cat: 'seventh', diff: 1, aliases: 'dom7' },
    { id: 'M7', label: 'M7 (maj7)', suffix: 'M7', cat: 'seventh', diff: 1, aliases: 'maj7 Δ7' },
    { id: 'm7', label: 'm7', suffix: 'm7', cat: 'seventh', diff: 1, aliases: 'min7' },
    { id: 'mM7', label: 'mM7', suffix: 'mM7', cat: 'seventh', diff: 3, aliases: 'mmaj7 m(maj7)' },
    { id: 'dim', label: 'dim', suffix: 'dim', cat: 'other', diff: 2, aliases: '°' },
    { id: 'dim7', label: 'dim7', suffix: 'dim7', cat: 'seventh', diff: 3, aliases: '°7' },
    { id: 'm7b5', label: 'm7(b5)', suffix: 'm7(b5)', cat: 'seventh', diff: 2, aliases: 'm7-5 m7b5 ø7 ø half-diminished' },
    { id: 'aug', label: 'aug', suffix: 'aug', cat: 'other', diff: 2, aliases: '+' },
    { id: '7s5', label: '7(#5) / aug7', suffix: '7(#5)', cat: 'seventh', diff: 3, aliases: 'aug7 7#5 +7' },
    { id: '7b5', label: '7(b5)', suffix: '7(b5)', cat: 'seventh', diff: 3, aliases: '7-5' },
    { id: 'sus2', label: 'sus2', suffix: 'sus2', cat: 'other', diff: 2, aliases: '' },
    { id: 'sus4', label: 'sus4', suffix: 'sus4', cat: 'other', diff: 2, aliases: 'sus' },
    { id: '7sus4', label: '7sus4', suffix: '7sus4', cat: 'seventh', diff: 3, aliases: '7sus' },
    { id: 'add9', label: 'add9', suffix: 'add9', cat: 'extension', diff: 2, aliases: 'add2' },
    { id: 'madd9', label: 'madd9', suffix: 'madd9', cat: 'extension', diff: 3, aliases: 'm(add9)' },
    { id: 'add11', label: 'add11', suffix: 'add11', cat: 'extension', diff: 3, aliases: 'add4' },
    { id: 'add13', label: 'add13', suffix: 'add13', cat: 'extension', diff: 3, aliases: 'add6' },
    { id: 'M7_9', label: 'M7(9) (maj9)', suffix: 'M7(9)', cat: 'ninth', diff: 3, aliases: 'maj9 M9 Δ9' },
    { id: 'm7_9', label: 'm7(9) (m9)', suffix: 'm7(9)', cat: 'ninth', diff: 3, aliases: 'm9 min9' },
    { id: '7_9', label: '7(9) (9)', suffix: '7(9)', cat: 'ninth', diff: 3, aliases: '9 dom9' },
    { id: '11', label: '11', suffix: '11', cat: 'ninth', diff: 3, aliases: 'dom11' },
    { id: '13', label: '13', suffix: '13', cat: 'ninth', diff: 3, aliases: 'dom13' },
    { id: 'm11', label: 'm11', suffix: 'm11', cat: 'ninth', diff: 3, aliases: 'min11' },
    { id: 'm13', label: 'm13', suffix: 'm13', cat: 'ninth', diff: 3, aliases: 'min13' },
    { id: 'm7_11', label: 'm7(11)', suffix: 'm7(11)', cat: 'ninth', diff: 3, aliases: 'm7add11' },
    { id: 'm7_13', label: 'm7(13)', suffix: 'm7(13)', cat: 'ninth', diff: 3, aliases: 'm7add13' },
    { id: 'M7_13', label: 'M7(13)', suffix: 'M7(13)', cat: 'ninth', diff: 3, aliases: 'maj7(13) M7add13' },
    { id: 'M7_s11', label: 'M7(#11)', suffix: 'M7(#11)', cat: 'ninth', diff: 3, aliases: 'maj7#11 M7#11' },
    { id: 'mM7_9', label: 'mM7(9)', suffix: 'mM7(9)', cat: 'ninth', diff: 3, aliases: 'm(maj9)' },
    { id: '7_b9', label: '7(b9)', suffix: '7(b9)', cat: 'alt', diff: 3, aliases: '7b9' },
    { id: '7_s9', label: '7(#9)', suffix: '7(#9)', cat: 'alt', diff: 3, aliases: '7#9' },
    { id: '7_s11', label: '7(#11)', suffix: '7(#11)', cat: 'alt', diff: 3, aliases: '7#11' },
    { id: '7_b13', label: '7(b13)', suffix: '7(b13)', cat: 'alt', diff: 3, aliases: '7b13' },
    { id: '7_alt', label: '7alt (オルタード)', suffix: '7alt', cat: 'alt', diff: 3, aliases: 'alt altered' },
    { id: '7_b9_s9', label: '7(b9,#9)', suffix: '7(b9,#9)', cat: 'alt', diff: 3, aliases: '7b9#9' },
    { id: '13_b9', label: '13(b9)', suffix: '13(b9)', cat: 'alt', diff: 3, aliases: '13b9' },
    { id: '7_b9_b13', label: '7(b9,b13)', suffix: '7(b9,b13)', cat: 'alt', diff: 3, aliases: '7b9b13' }
  ];
  (function ensureDictCategories() {
    var have = {};
    D.CATEGORIES.forEach(function (c) { have[c.id] = 1; });
    [['ninth', '9th・11th・13th'], ['alt', 'オルタード'], ['slash', 'オンコード（/）']].forEach(function (c) {
      if (!have[c[0]]) D.CATEGORIES.push({ id: c[0], label: c[1] });
    });
  })();
  var DICT_LIMIT = 120;
  var dictCache = { rootMode: null, catalog: null, bass: {}, slash: {} };
  var _dictStaticCanon = null;

  function dictNorm(s) {
    return String(s == null ? '' : s).toLowerCase()
      .replace(/♭/g, 'b').replace(/♯/g, '#').replace(/＃/g, '#').replace(/ｂ/g, 'b')
      .replace(/[\s・]/g, '');
  }
  function dictNormExact(s) {
    return String(s == null ? '' : s)
      .replace(/♭/g, 'b').replace(/♯/g, '#').replace(/＃/g, '#').replace(/ｂ/g, 'b')
      .replace(/[\s・]/g, '');
  }
  function dictRoots(mode) { return DICT_ROOT_NAMES[mode === 'sharp' ? 'sharp' : 'flat']; }
  function dictQualById(id) {
    for (var i = 0; i < DICT_QUALITIES.length; i++) if (DICT_QUALITIES[i].id === id) return DICT_QUALITIES[i];
    return null;
  }
  function dictStaticCanonSet() {
    if (_dictStaticCanon) return _dictStaticCanon;
    _dictStaticCanon = {};
    D.CHORDS.forEach(function (c) { _dictStaticCanon[c.canonical] = 1; });
    return _dictStaticCanon;
  }
  function dictSearchParts(sym, parsed, q, rootName, bassSuffix) {
    var parts = [sym, parsed.canonical, parsed.quality, sym.replace(/[()]/g, '')];
    var al = (q && q.aliases) ? q.aliases.split(/\s+/) : [];
    for (var i = 0; i < al.length; i++) {
      if (!al[i]) continue;
      parts.push(rootName + al[i]);
      if (bassSuffix) parts.push(rootName + al[i] + bassSuffix);
    }
    return parts;
  }
  function dictSearchHay(sym, parsed, q, rootName, bassSuffix) {
    return dictSearchParts(sym, parsed, q, rootName, bassSuffix).map(dictNorm).join('|');
  }
  function dictSearchExact(sym, parsed, q, rootName, bassSuffix) {
    return dictSearchParts(sym, parsed, q, rootName, bassSuffix).map(dictNormExact).join('|');
  }
  function dictEntryFromParsed(p, displaySym, mode, qmeta) {
    var sym = displaySym || (p.root + p.quality + (p.bass ? '/' + p.bass : ''));
    var rootName = p.root || '';
    var bassSuffix = p.bass ? '/' + p.bass : '';
    var cat = qmeta ? qmeta.cat : (p.bass ? 'slash' : 'extension');
    var diff = qmeta ? qmeta.diff : (p.bass ? 2 : 3);
    return {
      id: p.canonical, symbol: sym, display: sym,
      root: p.root, rootPc: p.rootPc, quality: p.quality, qualityKey: p.qualityKey,
      typeLabel: p.label, typeName: p.label, notes: p.notes, intervals: p.intervals,
      bass: p.bass, bassPc: p.bassPc, canonical: p.canonical, difficulty: diff, category: cat,
      dictQuality: qmeta ? qmeta.id : (p.bass ? 'slash' : null),
      dictParsed: p,
      feature: T.chordFeature(p),
      searchHay: dictSearchHay(sym, p, qmeta, rootName, bassSuffix) + '|' + dictNorm(sym),
      searchExact: dictSearchExact(sym, p, qmeta, rootName, bassSuffix) + '|' + dictNormExact(sym)
    };
  }
  function dictGetCatalog(mode) {
    if (dictCache.rootMode === mode && dictCache.catalog) return dictCache.catalog;
    var roots = dictRoots(mode);
    var entries = [], byCanon = {};
    for (var pc = 0; pc < 12; pc++) {
      for (var qi = 0; qi < DICT_QUALITIES.length; qi++) {
        var q = DICT_QUALITIES[qi];
        var sym = roots[pc] + q.suffix;
        var p;
        try { p = T.parseChord(sym); } catch (e) { continue; }
        if (!p || !p.supported || p.isNoChord) continue;
        if (byCanon[p.canonical]) continue;
        var ent = dictEntryFromParsed(p, sym, mode, q);
        byCanon[p.canonical] = ent;
        entries.push(ent);
      }
    }
    dictCache.rootMode = mode;
    dictCache.catalog = { entries: entries, byCanonical: byCanon };
    dictCache.bass = {}; dictCache.slash = {};
    return dictCache.catalog;
  }
  function dictGetBassEntries(mode, bassPc) {
    dictGetCatalog(mode);
    if (dictCache.bass[bassPc]) return dictCache.bass[bassPc];
    var roots = dictRoots(mode);
    var catalog = dictCache.catalog.entries;
    var out = [];
    for (var i = 0; i < catalog.length; i++) {
      var base = catalog[i];
      var sym = base.symbol + '/' + roots[bassPc];
      var p;
      try { p = T.parseChord(sym); } catch (e) { continue; }
      if (!p || !p.supported || p.isNoChord) continue;
      var qmeta = dictQualById(base.dictQuality);
      var ent = dictEntryFromParsed(p, sym, mode, qmeta);
      ent.category = qmeta ? qmeta.cat : base.category;
      ent.dictQuality = base.dictQuality;
      ent.slash = true;
      out.push(ent);
    }
    dictCache.bass[bassPc] = out;
    return out;
  }
  function dictGetSlashEntries(mode, rootPc) {
    dictGetCatalog(mode);
    var key = (rootPc == null ? 'all' : String(rootPc));
    if (dictCache.slash[key]) return dictCache.slash[key];
    var roots = dictRoots(mode);
    var baseIds = rootPc == null
      ? ['maj', 'm', '7', 'M7', 'm7', 'add9', 'M7_9', 'm7_9', 'sus4']
      : DICT_QUALITIES.map(function (q) { return q.id; });
    var scope = rootPc == null ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] : [rootPc];
    var out = [], seen = {};
    for (var si = 0; si < scope.length; si++) {
      var pc = scope[si];
      for (var qi = 0; qi < baseIds.length; qi++) {
        var q = dictQualById(baseIds[qi]);
        if (!q) continue;
        var baseSym = roots[pc] + q.suffix;
        var bp;
        try { bp = T.parseChord(baseSym); } catch (e) { continue; }
        if (!bp || !bp.supported) continue;
        var basses = [];
        for (var ti = 0; ti < bp.intervals.length && basses.length < 3; ti++) {
          var iv = bp.intervals[ti];
          if (iv === 0) continue;
          basses.push((bp.rootPc + iv) % 12);
        }
        for (var bi = 0; bi < basses.length; bi++) {
          var sym = baseSym + '/' + roots[basses[bi]];
          var p;
          try { p = T.parseChord(sym); } catch (e2) { continue; }
          if (!p || !p.supported || p.isNoChord || seen[p.canonical]) continue;
          seen[p.canonical] = 1;
          var ent = dictEntryFromParsed(p, sym, mode, q);
          ent.category = 'slash';
          ent.dictQuality = q.id;
          ent.slash = true;
          out.push(ent);
        }
      }
    }
    dictCache.slash[key] = out;
    return out;
  }

  /* -------------------------------------------------- library card HTML (shared) */
  function libCardHTML(c) {
    var fav = isFav('chord:' + c.id);
    var weak = isWeak(c.id);
    var dots = '';
    for (var i = 0; i < 3; i++) dots += '<i class="' + (i < c.difficulty ? 'on' : '') + '"></i>';
    var symLen = String(c.symbol || '').length;
    var longCls = symLen >= 9 ? ' xlong' : (symLen >= 7 ? ' long' : '');
    var bassDot = '';
    if (c.bass && c.bassPc != null) {
      bassDot = '<span class="cc-bass" style="--ct-color:var(--ct-pc-' + c.bassPc + ')" title="ベース音 ' + escapeAttr(c.bass) + '" aria-label="ベース音 ' + escapeAttr(c.bass) + '"></span>';
    }
    return '<div class="chord-card' + (fav ? ' fav' : '') + (symLen >= 7 ? ' has-long-sym' : '') + '" role="button" tabindex="0" data-act="open-chord" data-chord="' + escapeAttr(c.canonical) + '" data-symbol="' + escapeAttr(c.symbol) + '" aria-label="' + escapeAttr(c.symbol + ' ' + c.typeLabel + ' ' + DIFF_LABEL(c.difficulty)) + '">' +
      '<div class="cc-top"><span class="cc-sym' + longCls + '">' + renderColoredChord(c.symbol) + '</span>' +
      '<button class="cc-flag' + (fav ? ' on' : '') + '" data-act="toggle-fav-chord" data-chord="' + escapeAttr(c.canonical) + '" aria-label="お気に入り" aria-pressed="' + (fav ? 'true' : 'false') + '">' + svgIcon('star') + '</button></div>' +
      '<span class="cc-type">' + escapeHtml(c.typeLabel) + '</span>' +
      '<div class="cc-foot"><span class="diff-dots" aria-label="' + DIFF_LABEL(c.difficulty) + '">' + dots + '</span>' + bassDot +
      (weak ? '<span class="mini-flag weak cc-weak" data-chord="' + escapeAttr(c.canonical) + '">苦手</span>' : '<span class="mini-flag weak cc-weak hidden" data-chord="' + escapeAttr(c.canonical) + '">苦手</span>') +
      '</div></div>';
  }

  /* ============================================================= LIBRARY */
  function renderLibraryChips() {
    var f = state.libFilters;
    var rootHtml = '<button class="chip' + (f.root == null ? ' active' : '') + '" data-act="lib-root" data-root="all">すべて</button>';
    D.ROOT_FILTERS.forEach(function (r) {
      rootHtml += '<button class="chip' + (f.root === r.pc ? ' active' : '') + '" data-act="lib-root" data-root="' + r.pc + '">' + r.label + '</button>';
    });
    $('#libRootChips').innerHTML = rootHtml;
    $('#libCatChips').innerHTML = D.CATEGORIES.map(function (c) {
      return '<button class="chip' + (f.cat === c.id ? ' active' : '') + '" data-act="lib-cat" data-cat="' + c.id + '">' + c.label + '</button>';
    }).join('');
    $('#libDiffChips').innerHTML = D.DIFFICULTY_FILTERS.map(function (d) {
      return '<button class="chip' + (String(f.diff) === String(d.id) ? ' active' : '') + '" data-act="lib-diff" data-diff="' + d.id + '">' + d.label + '</button>';
    }).join('');
    renderDictBuilder();
  }
  function dictPreviewSymbol() {
    var f = state.libFilters;
    if (f.root == null) return '';
    var roots = dictRoots(f.rootMode);
    var q = (f.qual && dictQualById(f.qual)) || DICT_QUALITIES[0];
    var sym = roots[f.root] + q.suffix;
    if (f.bass != null) sym += '/' + roots[f.bass];
    return sym;
  }
  function renderDictBuilder() {
    var host = $('#dictBuilder');
    if (!host) return;
    var f = state.libFilters;
    var mode = f.rootMode === 'sharp' ? 'sharp' : 'flat';
    var roots = dictRoots(mode);
    var rootHtml = '<button class="chip' + (f.root == null ? ' active' : '') + '" data-act="lib-root" data-root="all">すべて</button>';
    for (var pc = 0; pc < 12; pc++) {
      rootHtml += '<button class="chip' + (f.root === pc ? ' active' : '') + '" data-act="lib-root" data-root="' + pc + '">' + roots[pc] + '</button>';
    }
    var cat = f.cat || 'all';
    var qlist = DICT_QUALITIES.filter(function (q) {
      if (cat === 'all' || cat === 'slash') return true;
      return q.cat === cat;
    });
    var qHtml = '<button class="chip' + (!f.qual ? ' active' : '') + '" data-act="dict-qual" data-qual="">すべて</button>';
    qlist.forEach(function (q) {
      qHtml += '<button class="chip' + (f.qual === q.id ? ' active' : '') + '" data-act="dict-qual" data-qual="' + escapeAttr(q.id) + '">' + escapeHtml(q.label) + '</button>';
    });
    var bHtml = '<button class="chip' + (f.bass == null ? ' active' : '') + '" data-act="dict-bass" data-pc="none">ベースなし</button>';
    for (var bc = 0; bc < 12; bc++) {
      bHtml += '<button class="chip' + (f.bass === bc ? ' active' : '') + '" data-act="dict-bass" data-pc="' + bc + '">/' + roots[bc] + '</button>';
    }
    var prev = '';
    var sym = dictPreviewSymbol();
    if (!sym) {
      prev = '<p class="tiny muted dict-prev-hint">ルート（例: Ab）と種類・ベース音を選ぶと、ここにコードが組み上がります。検索欄に <strong>DbM7(9)</strong> や <strong>Abadd9/C</strong> と直接入力してもOK。</p>';
    } else {
      var p = T.parseChord(sym);
      if (!p || !p.supported) {
        prev = '<p class="small muted">「' + escapeHtml(sym) + '」は組み立てられませんでした。</p>';
      } else {
        var bassChip = (p.bass && p.bassPc != null) ? '<span class="note-chip bass-chip"><i class="role-dot bass" style="background:var(--ct-pc-' + p.bassPc + ')"></i><strong>' + escapeHtml(p.bass) + '</strong><small>ベース</small></span>' : '';
        prev = '<div class="dict-prev-main"><div class="dict-prev-sym">' + renderColoredChord(p.display) + '</div>' +
          '<div class="dict-prev-meta"><span class="badge tonal">' + escapeHtml(p.label) + '</span><span class="small muted">構成音 ' + escapeHtml(p.notes.join(' ・ ')) + '</span></div>' +
          '<div class="dict-prev-notes">' + p.tones.map(function (t) {
            return '<span class="note-chip role-' + t.group + '"><i class="role-dot role-' + t.group + '"></i><strong>' + escapeHtml(t.note) + '</strong><small>' + escapeHtml(t.role === 'root' ? 'R' : t.label) + '</small></span>';
          }).join('') + bassChip + '</div></div>' +
          '<div class="dict-prev-actions"><button type="button" class="btn primary sm" data-act="dict-open">詳細・鍵盤ガイドを開く</button>' +
          '<button type="button" class="btn tonal sm" data-act="dict-play">' + svgIcon('sound') + '試聴</button></div>';
      }
    }
    host.innerHTML = '<div class="dict-head"><div><h3>🎼 コード帳ビルダー</h3><p class="tiny muted">全12音 × 基本〜9th・11th・13th・オルタード・オンコード（/ベース音）まで。ルート・種類・ベース音を選ぶだけで構成音・鍵盤ガイド・試聴へ。</p></div>' +
      '<div class="seg small dict-mode-seg" role="tablist" aria-label="ルートの表記切替">' +
      '<button type="button" class="' + (mode === 'flat' ? 'active' : '') + '" data-act="dict-rootmode" data-mode="flat" role="tab" aria-selected="' + (mode === 'flat') + '">♭表記（Db）</button>' +
      '<button type="button" class="' + (mode === 'sharp' ? 'active' : '') + '" data-act="dict-rootmode" data-mode="sharp" role="tab" aria-selected="' + (mode === 'sharp') + '">♯表記（C#）</button></div></div>' +
      '<div class="dict-row"><span class="filter-label">ルート</span><div class="dict-chip-row" id="dictRootChips">' + rootHtml + '</div></div>' +
      '<div class="dict-row"><span class="filter-label">種類</span><div class="dict-chip-row" id="dictQualChips">' + qHtml + '</div></div>' +
      '<div class="dict-row"><span class="filter-label">ベース音</span><div class="dict-chip-row" id="dictBassChips">' + bHtml + '</div></div>' +
      '<div class="dict-preview" id="dictPreview">' + prev + '</div>';
    ['#dictRootChips', '#dictQualChips', '#dictBassChips'].forEach(function (sel) {
      var bar = $(sel);
      if (!bar) return;
      var act = bar.querySelector('.chip.active');
      if (!act) return;
      try {
        var ar = act.getBoundingClientRect(), br = bar.getBoundingClientRect();
        if (ar.left < br.left || ar.right > br.right) bar.scrollLeft += (ar.left - br.left) - (br.width - ar.width) / 2;
      } catch (e) {}
    });
  }
  function libDictResults() {
    var f = state.libFilters;
    var mode = f.rootMode === 'sharp' ? 'sharp' : 'flat';
    var qRaw = String(f.q || '').trim();
    var q = dictNorm(qRaw);
    if (q.length > 64) q = q.slice(0, 64);
    var qExact = dictNormExact(qRaw).slice(0, 64);
    var caseSensitive = /[A-Z]/.test(qExact);
    var cat = f.cat || 'all';
    var rootPc = f.root;
    var bassPc = f.bass;
    var qual = f.qual || null;
    var diff = String(f.diff);
    var isNewCat = ['ninth', 'alt', 'slash'].indexOf(cat) >= 0;
    var useDict = !!(q || qual || bassPc != null || isNewCat || rootPc != null);
    if (!useDict) return { entries: [], direct: null, allowedStaticQual: null };
    var direct = null;
    if (q && qRaw.length <= 64) {
      try {
        var dp = T.parseChord(qRaw);
        if (dp && dp.supported && !dp.isNoChord) {
          var dq = null;
          var dpBase = dp.root + '';
          for (var dqi = 0; dqi < DICT_QUALITIES.length; dqi++) {
            var candQ = DICT_QUALITIES[dqi];
            var trySym = dpBase + candQ.suffix;
            var pp = T.parseChord(trySym);
            if (pp && pp.supported) {
              var noBassCanon = pp.canonical;
              // compare against dp's chord part (strip slash bass from canonical)
              var slashIdx = dp.canonical.indexOf('/');
              var dpChordCanon = slashIdx >= 0 ? dp.canonical.slice(0, slashIdx) : dp.canonical;
              if (noBassCanon === dpChordCanon) { dq = candQ; break; }
            }
          }
          direct = dictEntryFromParsed(dp, qRaw, mode, dq);
          if (dq) { direct.category = dq.cat; direct.dictQuality = dq.id; }
          if (dp.bassPc != null) direct.slash = true;
        }
      } catch (e) {}
    }
    var cand = [];
    if (q) {
      cand = dictGetCatalog(mode).entries;
      if (bassPc != null) cand = cand.concat(dictGetBassEntries(mode, bassPc));
    } else if (bassPc != null) {
      cand = dictGetBassEntries(mode, bassPc);
    } else if (cat === 'slash') {
      cand = dictGetSlashEntries(mode, rootPc);
    } else {
      cand = dictGetCatalog(mode).entries;
    }
    var allowedStaticQual = null;
    if (qual) {
      allowedStaticQual = {};
      var catQ = dictGetCatalog(mode).entries;
      for (var ci = 0; ci < catQ.length; ci++) if (catQ[ci].dictQuality === qual) allowedStaticQual[catQ[ci].canonical] = 1;
    }
    function pass(ent) {
      if (rootPc != null && ent.rootPc !== rootPc) return false;
      if (diff !== 'all' && String(ent.difficulty) !== diff) return false;
      if (bassPc != null && ent.bassPc !== bassPc) return false;
      if (qual && ent.dictQuality !== qual) return false;
      if (cat !== 'all') {
        if (cat === 'slash') { if (ent.bassPc == null) return false; }
        else if (ent.category !== cat) return false;
      }
      if (q) {
        if (caseSensitive) { if ((ent.searchExact || '').indexOf(qExact) < 0) return false; }
        else if (ent.searchHay.indexOf(q) < 0) return false;
      }
      return true;
    }
    var out = [];
    for (var i = 0; i < cand.length; i++) if (pass(cand[i])) out.push(cand[i]);
    return { entries: out, direct: direct, allowedStaticQual: allowedStaticQual };
  }
  function filteredChords() {
    var f = state.libFilters;
    var q = (f.q || '').trim().toLowerCase();
    var qVariants = [q];
    var qm = /^([a-g][#b]?)(m7-5|m7b5|m7|maj7|m7\+)$/.exec(q);
    if (qm) {
      var r = qm[1], t = qm[2];
      if (t === 'm7') qVariants.push(r + 'maj7');
      if (t === 'm7-5' || t === 'm7b5') qVariants.push(r + 'm7b5');
    }
    if (q.indexOf('fm7') === 0 || /^[a-g][#b]?m7$/.test(q)) qVariants.push(q.replace(/m7$/, 'maj7'));
    return D.CHORDS.filter(function (c) {
      if (f.root != null && c.rootPc !== f.root) return false;
      if (f.cat !== 'all' && c.category !== f.cat) return false;
      if (String(f.diff) !== 'all' && String(c.difficulty) !== String(f.diff)) return false;
      if (!q) return true;
      var hay = (c.symbol + ' ' + c.canonical + ' ' + (c.typeLabel || '') + ' ' + (c.enName || '') + ' ' + c.notes.join(' ') + ' ' + c.root + ' ' + (c.feature || '')).toLowerCase();
      for (var i = 0; i < qVariants.length; i++) if (hay.indexOf(qVariants[i]) >= 0) return true;
      var notesStr = c.notes.join(' ').toLowerCase();
      if (notesStr === q) return true;
      return false;
    });
  }
  function renderLibGrid() {
    var f = state.libFilters;
    var dres = libDictResults();
    var staticList = filteredChords();
    if (dres.allowedStaticQual) staticList = staticList.filter(function (c) { return !!dres.allowedStaticQual[c.canonical] && (f.bass == null || c.bassPc === f.bass); });
    if (f.bass != null && !dres.allowedStaticQual) staticList = staticList.filter(function (c) { return c.bassPc === f.bass; });
    var seen = {};
    var merged = [];
    staticList.forEach(function (c) { if (!seen[c.canonical]) { seen[c.canonical] = 1; merged.push(c); } });
    if (dres.direct && !seen[dres.direct.canonical]) { seen[dres.direct.canonical] = 1; merged.push(dres.direct); }
    dres.entries.forEach(function (e) { if (!seen[e.canonical]) { seen[e.canonical] = 1; merged.push(e); } });
    var dictActive = !!(dres.entries.length || dres.direct || dres.allowedStaticQual);
    var limit = dictActive ? Math.max(60, f.limit || DICT_LIMIT) : Math.max(merged.length, 1);
    var total = merged.length;
    var shown = merged.slice(0, limit);
    var grid = $('#libGrid');
    var html = '';
    shown.forEach(function (c) { html += libCardHTML(c); });
    if (total > shown.length) {
      html += '<button type="button" class="btn tonal sm block lib-more" data-act="lib-more">もっと表示（残り ' + (total - shown.length) + ' 件）</button>';
    }
    grid.innerHTML = html;
    var countEl = $('#libCount');
    if (countEl) {
      if (dictActive) countEl.textContent = '表示 ' + shown.length + ' / 該当 ' + total + ' 件（コード帳）';
      else countEl.textContent = total + ' / ' + D.CHORDS.length + ' コード';
    }
    $('#libEmpty').classList.toggle('hidden', total > 0);
  }
  function DIFF_LABEL(d) { return D.DIFFICULTY_LABELS[d] || '初級'; }
  function renderLibrary() {
    var input = $('#libSearch');
    if (input) input.value = state.libFilters.q;
    renderLibraryChips();
    renderLibGrid();
  }

  /* ====================================================== CHORD DETAIL MODAL */
  function openChordDetail(chordKey) {
    var parsed = T.parseChord(chordKey);
    if (!parsed.supported && !parsed.isNoChord) {
      // try library symbol lookup (e.g. canonical Cmaj7)
      var lib = D.CHORD_BY_ID[chordKey];
      if (lib) parsed = T.parseChord(lib.symbol);
    }
    if (!parsed || parsed.isNoChord) { showToast('このコードは解析できません', 'error', '未対応表記または N.C. は詳細を表示できません。'); return; }
    if (!parsed.supported) { showToast('未対応表記', 'error', parsed.reason + ' 元の表記のまま保存・表示しています。'); return; }
    state.detail = parsed;
    state.detailView = 'keys';
    state.detailGuitarTab = 'diagram';
    state.detailOctave = state.settings.octave;
    state.detailKey = 'C';
    state.detailFingIdx = 0;
    renderDetailModal();
  }
  function renderDetailModal() {
    var parsed = state.detail;
    if (!parsed) return;
    // Pre-warm the chord's single MP3 element (iPhone fallback) before the user taps コード再生.
    try { if (A.prewarmChord) A.prewarmChord(chordMidiNotes(parsed, state.detailOctave)); } catch (e) {}
    var canon = parsed.canonical;
    var lib = D.CHORD_BY_ID[canon];
    var fav = isFav('chord:' + canon);
    var weak = isWeak(canon);
    var st = state.stats[canon] ? normalizeStat(state.stats[canon], canon) : null;
    var analysis = T.analyzeChord(parsed, state.detailKey);
    var fingering = D.getGuitarFingering(parsed);
    var keyOpts = ['C', 'G', 'D', 'A', 'E', 'F', 'Bb', 'Eb', 'Am', 'Em', 'Bm', 'F#m', 'C#m', 'Gm', 'Dm', 'F#m'].filter(function (v, i, a) { return a.indexOf(v) === i; });
    var html = '';
    html += '<div class="modal-head detail-head">' +
      '<div class="detail-title"><div class="detail-sym-row"><h2 class="detail-sym">' + renderColoredChord(parsed.display) + '</h2><span class="badge tonal">' + escapeHtml(parsed.label) + '</span>' + (weak ? '<span class="mini-flag weak">苦手</span>' : '') + '</div></div>' +
      '<div class="detail-head-actions">' +
      '<button class="icon-btn star-btn' + (fav ? ' on' : '') + '" data-act="toggle-fav-chord" data-chord="' + escapeAttr(canon) + '" aria-label="お気に入り" aria-pressed="' + (fav ? 'true' : 'false') + '">' + svgIcon('star') + '</button>' +
      '<button class="btn sm ghost flag-btn' + (weak ? ' is-on' : '') + '" data-act="toggle-weak" data-chord="' + escapeAttr(canon) + '" aria-pressed="' + (weak ? 'true' : 'false') + '">' + svgIcon('flag') + (weak ? '苦手を解除' : '苦手に登録') + '</button>' +
      '<button class="icon-btn" data-act="close-modal" aria-label="閉じる">' + svgIcon('x') + '</button></div></div>';

    html += '<div class="modal-body">';
    html += '<p class="muted small detail-meta">ルート ' + escapeHtml(parsed.root) + (parsed.bass ? ' ／ ベース ' + escapeHtml(parsed.bass) : '') + ' ・ 構成音 ' + parsed.notes.map(escapeHtml).join('・') + '</p>';
    html += '<div class="sound-row"><button class="btn primary sm" data-act="detail-play">' + svgIcon('sound') + 'コード再生</button>' +
      '<button class="btn tonal sm" data-act="detail-arp">アルペジオ</button>' +
      '<button class="btn ghost sm" data-act="detail-stop">停止</button>' +
      '<button class="btn ghost sm toggle' + (A.getSustain() ? ' active' : '') + '" data-act="sustain-toggle" id="detailSustainBtn" aria-pressed="' + (A.getSustain() ? 'true' : 'false') + '" aria-label="サスティンペダル">サスティン</button>' +
      '<span class="muted small">' + instLabel() + '・' + (ENGINE_LABELS[A.getEngine()] || '') + '</span></div>';
    html += '<div class="note-chips">';
    parsed.tones.forEach(function (t) {
      html += '<span class="note-chip role-' + t.group + '"><i class="role-dot role-' + t.group + '"></i><strong>' + escapeHtml(t.note) + '</strong><small>' + escapeHtml(t.role === 'root' ? 'R' : t.label) + '・' + escapeHtml(t.role === 'root' ? 'ルート' : t.role === 'third' ? '3度' : t.role === 'fifth' ? '5度' : t.role === 'seventh' ? '7度' : 'テンション') + '</small></span>';
    });
    if (parsed.bass) html += '<span class="note-chip bass-chip"><i class="role-dot bass" style="--ct-color:var(--ct-pc-' + (parsed.bassPc != null ? parsed.bassPc : 9) + ')"></i><strong>' + escapeHtml(parsed.bass) + '</strong><small>ベース</small></span>';
    html += '</div>' + legendHTML();

    html += '<div class="detail-grid">';
    html += '<div class="detail-card">';
    html += '<h3>理論分析</h3><div class="row-between key-row"><label for="detailKeySel" class="small muted">キーを選択</label><select id="detailKeySel" aria-label="分析キー">' + keyOpts.map(function (k) { return '<option value="' + k + '"' + (k === state.detailKey ? ' selected' : '') + '>' + k + '</option>'; }).join('') + '</select></div>';
    html += '<div class="analysis-result"><p class="analysis-label">' + escapeHtml(analysis.label) + '</p><p class="small muted">' + escapeHtml(analysis.categoryLabel) + ' ・ ' + escapeHtml(analysis.functionLabel) + '</p><p class="small">' + escapeHtml(analysis.description) + '</p><p class="tiny muted">※コードの機能は前後の進行で変化します。単体コードでの分析は目安です。</p></div>';
    html += '<h3>特徴</h3><p class="small">' + escapeHtml(T.chordFeature(parsed)) + '</p>';
    html += '<h3>習得状況</h3><div class="stat-mini"><p>' + (st ? statusBadgeHtml(statusOf(st)) + '<span class="small muted"> 練習' + st.n + '回 ・ 正答率' + Math.round(statAccuracy(st) * 100) + '% ・ 平均' + fmtSec(st.avgTime) + '</span>' : statusBadgeHtml('new') + '<span class="small muted"> まだ練習していません</span>') + '</p><p class="tiny muted">' + statusDetail(st) + '</p></div>';
    if (weak) html += '<p class="tiny weak-note">' + svgIcon('flag') + ' 手動で「苦手」登録中 — 練習で優先的に出題されます。</p>';
    html += '</div>';

    var kbHands = state.settings.keyboardHands === 'both' ? 'both' : 'right';
    html += '<div class="detail-card instrument-card' + (state.detailView === 'keys' && kbHands === 'both' ? ' kb-both' : '') + '">';
    html += '<div class="seg small" role="tablist" aria-label="表示切替"><button class="' + (state.detailView === 'keys' ? 'active' : '') + '" data-act="detail-view" data-view="keys" role="tab" aria-selected="' + (state.detailView === 'keys') + '">鍵盤</button><button class="' + (state.detailView === 'guitar' ? 'active' : '') + '" data-act="detail-view" data-view="guitar" role="tab" aria-selected="' + (state.detailView === 'guitar') + '">ギター</button></div>';
    if (state.detailView === 'keys') {
      var oct = state.detailOctave;
      html += '<div class="seg small kb-hands-seg" role="tablist" aria-label="鍵盤ガイドの手の表示切替">' +
        '<button class="' + (kbHands === 'right' ? 'active' : '') + '" data-act="detail-hands" data-hands="right" role="tab" aria-selected="' + (kbHands === 'right') + '">右手だけ</button>' +
        '<button class="' + (kbHands === 'both' ? 'active' : '') + '" data-act="detail-hands" data-hands="both" role="tab" aria-selected="' + (kbHands === 'both') + '">両手で</button></div>';
      if (kbHands === 'right') {
        html += '<div class="inst-head"><button class="icon-btn" data-act="detail-oct-dec" aria-label="オクターブを下げる">' + svgIcon('chevron-left') + '</button><span class="oct-label">C' + oct + ' 〜 B' + (oct + 1) + '（2オクターブ）</span><button class="icon-btn" data-act="detail-oct-inc" aria-label="オクターブを上げる">' + svgIcon('chevron-right') + '</button></div>';
      } else {
        html += '<div class="inst-head kb-both-head"><span class="oct-label">左手 C3 〜 B3 ・ 右手 C4 〜 B5</span></div>';
      }
      html += keyboardGuideHTML(parsed, { octave: oct, hands: kbHands });
      html += '<p class="tiny muted">鍵盤をタップすると単音が鳴ります。オクターブ番号（C4など）と役割の色を表示しています。</p>';
    } else {
      html += '<div class="seg small sub" role="tablist"><button class="' + (state.detailGuitarTab === 'diagram' ? 'active' : '') + '" data-act="detail-gtab" data-tab="diagram" role="tab">コード図</button><button class="' + (state.detailGuitarTab === 'fretboard' ? 'active' : '') + '" data-act="detail-gtab" data-tab="fretboard" role="tab">指板</button></div>';
      if (state.detailGuitarTab === 'diagram') {
        var allForms = fingering ? [fingering].concat(fingering.alternatives || []) : [];
        var idx = Math.min(state.detailFingIdx || 0, Math.max(0, allForms.length - 1));
        var f = allForms[idx];
        html += '<div class="guitar-view">' + chordDiagramSVG(parsed, f) + '</div>';
        if (allForms.length > 1) {
          html += '<div class="form-switch" role="group" aria-label="押さえ方の切り替え">' + allForms.map(function (_, i) { return '<button class="chip' + (i === idx ? ' active' : '') + '" data-act="detail-fing" data-idx="' + i + '">フォーム' + (i + 1) + '</button>'; }).join('') + '</div>';
        }
        html += '<p class="tiny muted">' + (f && f.source === 'curated' ? '定番フォーム。' : '自動生成フォーム。') + '○=開放弦、×=ミュート、数字=指番号（1:人差し指〜4:小指）。点をタップすると発音します。</p>';
      } else {
        html += '<div class="guitar-view fret">' + fretboardSVG(parsed) + '</div>';
        html += '<p class="tiny muted">指板をタップするとそのフレットの音が鳴ります。色付きの音がコード構成音です。</p>';
      }
    }
    html += '</div></div>';

    html += '<div class="detail-footer"><button class="btn primary" data-act="practice-chord" data-chord="' + escapeAttr(parsed.display) + '">' + svgIcon('play') + 'このコードを練習する</button>' +
      '<span class="muted small">' + escapeHtml(parsed.canonical) + '</span></div>';
    html += '</div>';
    var prevBody = $('.modal-body');
    var prevScroll = prevBody ? prevBody.scrollTop : 0;
    openModal(html, parsed.display + ' の詳細');
    var modal = $('.modal'); if (modal) modal.classList.add('detail-modal');
    var newBody = $('.detail-modal .modal-body');
    if (newBody && prevScroll) newBody.scrollTop = prevScroll;
  }

  /* ======================================================== SONGS / PROGS */
  function getAllProgressions() {
    var out = D.PROGRESSIONS.map(function (p) { return Object.assign({ sourceType: 'builtin' }, p); });
    state.customProgs.forEach(function (p) { out.push(Object.assign({ sourceType: 'custom' }, p)); });
    return out;
  }
  function findProgression(id) {
    if (!id) return null;
    var b = D.PROGRESSIONS.find(function (p) { return p.id === id; });
    if (b) return b;
    return state.customProgs.find(function (p) { return p.id === id; }) || null;
  }
  function getAllSongs() { return [Object.assign({ builtin: true }, D.SAMPLE_SONG)].concat(state.songs); }
  function findSong(id) {
    if (id === D.SAMPLE_SONG.id) return D.SAMPLE_SONG;
    var s = state.songs.find(function (x) { return x.id === id; });
    if (s) return s;
    return findSongDbSong(id);
  }
  function progressionEvents(prog) {
    return T.buildEvents({ chords: prog.chords, key: prog.key || 'C' }, { defaultBeats: prog.beatsPerBar || 4, key: prog.key || 'C' });
  }
  function songEvents(song) {
    if (song && Array.isArray(song.chords) && !song.text) {
      var keyStr = song.key || 'C';
      return T.buildEvents({ chords: song.chords, key: keyStr }, { defaultBeats: 4, beatsPerBar: 4, key: keyStr });
    }
    var parsed = T.parseChordTubeText(song.text || '');
    var events = T.buildEvents(parsed, { key: song.key || (parsed.meta && parsed.meta.key) || 'C', timeSig: song.timeSig || (parsed.meta && parsed.meta.timeSig) || '4/4' });
    return events;
  }
  function renderSongs() {
    $$('#songsTabs button').forEach(function (b) { b.classList.toggle('active', b.dataset.tab === state.songsTab); b.setAttribute('aria-selected', b.dataset.tab === state.songsTab ? 'true' : 'false'); });
    ['progressions', 'songs', 'custom', 'songdb', 'chordtube', 'ai'].forEach(function (tab) {
      var p = $('#panel-' + tab); if (p) p.classList.toggle('hidden', tab !== state.songsTab);
    });
    if (state.songsTab === 'progressions') renderProgressionsPanel();
    else if (state.songsTab === 'songs') renderSongsPanel();
    else if (state.songsTab === 'custom') renderCustomPanel();
    else if (state.songsTab === 'songdb') renderSongDbPanel();
    else if (state.songsTab === 'ai') ensureAIPanel();
    else ensureChordTubePanel();
    if (state.guide.songs && state.guide.songs.el) $('#songsPlayerDock').classList.remove('hidden');
  }
  function ensureGuide(which, container) {
    if (!state.guide[which]) state.guide[which] = new GuidePlayer(container);
    return state.guide[which];
  }
  function playProgression(prog) {
    if (!prog) return;
    var ev = progressionEvents(prog);
    var gp = ensureGuide('songs', $('#songsPlayerDock'));
    $('#songsPlayerDock').classList.remove('hidden');
    gp.load(ev.events, {
      title: prog.name, key: prog.key || 'C', bpm: prog.bpm || 100, beatsPerBar: ev.beatsPerBar || 4,
      repeat: false, metronome: true, speed: 1,
      onIndexSound: triggerGuideChord
    });
    gp.play();
    pushRecent('prog', prog.id);
    setTimeout(function () { var m = $('#songsPlayerDock .player'); if (m) m.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 60);
  }
  function playSong(song) {
    if (!song) return;
    var parsed = T.parseChordTubeText(song.text || '');
    var ev = T.buildEvents(parsed, { key: song.key || (parsed.meta && parsed.meta.key) || 'C', timeSig: song.timeSig || (parsed.meta && parsed.meta.timeSig) || '4/4' });
    var gp = ensureGuide('songs', $('#songsPlayerDock'));
    $('#songsPlayerDock').classList.remove('hidden');
    gp.load(ev.events, {
      title: song.title, key: song.key || (parsed.meta && parsed.meta.key) || 'C',
      bpm: song.bpm || (parsed.meta && parsed.meta.bpm) || 100,
      beatsPerBar: ev.beatsPerBar || 4, repeat: false, metronome: true, speed: 1,
      onIndexSound: triggerGuideChord
    });
    gp.play();
    pushRecent('song', song.id);
    setTimeout(function () { var m = $('#songsPlayerDock .player'); if (m) m.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 60);
  }
  function renderProgressionsPanel() {
    var host = $('#panel-progressions');
    var html = '<p class="page-lead small muted">定番のコード進行を再生・練習できます。タイムラインの幅は各コードの拍数（演奏時間）に比例します。BPM・メトロノーム・速度を変えてガイド再生できます。</p>';
    getAllProgressions().forEach(function (p) {
      var fav = isFav('prog:' + p.id);
      html += '<article class="card prog-card">' +
        '<div class="row-between"><div><h3>' + escapeHtml(p.name) + ' <span class="badge soft">' + escapeHtml(p.subtitle || '') + '</span></h3>' +
        '<p class="muted small">Key ' + escapeHtml(p.key || 'C') + ' ・ ' + (p.bpm || 100) + ' BPM ・ ' + (p.chords || []).length + 'コード' + (p.sourceType === 'custom' ? ' ・ マイ進行' : '') + '</p></div>' +
        '<button class="icon-btn star-btn' + (fav ? ' on' : '') + '" data-act="fav-prog" data-id="' + escapeAttr(p.id) + '" aria-label="お気に入り" aria-pressed="' + fav + '">' + svgIcon('star') + '</button></div>' +
        '<div class="chord-row">' + p.chords.map(function (c, i) {
          var a = T.analyzeChord(c, p.key || 'C');
          return '<span class="chord-pill" title="' + escapeAttr(a.label) + '">' + renderColoredChord(c) + '<small>' + escapeHtml(a.diatonic ? a.roman : a.categoryLabel) + '</small></span>' + (i < p.chords.length - 1 ? '<span class="arrow" aria-hidden="true">→</span>' : '');
        }).join('') + '</div>' +
        '<p class="small">' + escapeHtml(p.description || '') + '</p>' +
        (p.memo ? '<p class="small muted memo-text">メモ: ' + escapeHtml(p.memo) + '</p>' : '') +
        '<div class="card-actions"><button class="btn primary sm" data-act="play-prog" data-id="' + escapeAttr(p.id) + '">' + svgIcon('play') + '再生</button>' +
        '<button class="btn tonal sm" data-act="practice-prog" data-id="' + escapeAttr(p.id) + '">練習する</button>' +
        '<button class="btn ghost sm" data-act="dup-prog" data-id="' + escapeAttr(p.id) + '">' + svgIcon('copy') + '複製してマイ進行へ</button>' +
        (p.sourceType === 'custom' ? '<button class="btn ghost sm" data-act="edit-prog" data-id="' + escapeAttr(p.id) + '">' + svgIcon('edit') + '編集</button><button class="btn ghost sm danger-text" data-act="del-prog" data-id="' + escapeAttr(p.id) + '">' + svgIcon('trash') + '削除</button>' : '') +
        '</div></article>';
    });
    host.innerHTML = html;
  }
  function renderSongSheet(parsed) {
    var html = '';
    parsed.sections.forEach(function (sec) {
      html += '<div class="sheet-section"><h4>' + escapeHtml(sec.name || 'セクション') + '</h4>';
      sec.bars.forEach(function (bar) {
        var barLabel = bar.pickup ? '<span class="bar-pickup">弱起</span>' : (bar.bar != null ? bar.bar : (bar.measure != null && bar.measure > 0 ? bar.measure : ''));
        html += '<div class="sheet-bar' + (bar.pickup ? ' pickup' : '') + '"><span class="bar-no">' + barLabel + '</span><span class="bar-tokens">';
        bar.tokens.forEach(function (t) {
          if (t.comment) html += '<span class="tok comment">' + escapeHtml(t.raw) + '</span>';
          else if (t.isNoChord) html += '<span class="tok nc">' + escapeHtml(t.raw) + '</span>';
          else if (!t.supported) html += '<span class="tok unsupported" title="' + escapeAttr(t.parsed.reason) + '">' + escapeHtml(t.raw) + '<small>未対応表記</small></span>';
          else html += '<span class="tok">' + renderColoredChord(t.raw) + '</span>';
        });
        html += '</span></div>';
      });
      html += '</div>';
    });
    return html || '<p class="muted small">コード進行がありません。</p>';
  }
  function renderSongsPanel() {
    var host = $('#panel-songs');
    var songs = getAllSongs();
    var html = '<div class="panel-toolbar"><p class="page-lead small muted">ChordTube形式・AI解析推定データのサンプルと、保存した楽曲です。</p>' +
      '<div class="toolbar-actions"><button class="btn ghost sm" data-act="songs-export">' + svgIcon('download') + 'JSON書き出し</button>' +
      '<label class="btn ghost sm file-btn">' + svgIcon('upload') + 'JSON読み込み<input type="file" id="songsImportFile" accept="application/json,.json" hidden></label></div></div>';
    songs.forEach(function (s) {
      var parsed = T.parseChordTubeText(s.text || '');
      var fav = isFav('song:' + s.id);
      var isUser = s.id !== D.SAMPLE_SONG.id;
      var key = s.key || (parsed.meta && parsed.meta.key) || '—';
      var bpm = s.bpm || (parsed.meta && parsed.meta.bpm) || null;
      html += '<article class="card song-card">' +
        '<div class="row-between"><div><h3>' + escapeHtml(s.title || '無題の楽曲') + ' <span class="badge est">推定</span></h3>' +
        '<p class="muted small">' + escapeHtml(s.artist || (parsed.meta && parsed.meta.artist) || 'アーティスト未設定') + ' ・ Key ' + escapeHtml(key) + ' ・ ' + (bpm ? bpm + ' BPM' : 'BPM —') + ' ・ ' + escapeHtml(s.timeSig || (parsed.meta && parsed.meta.timeSig) || '4/4') + '</p></div>' +
        '<button class="icon-btn star-btn' + (fav ? ' on' : '') + '" data-act="fav-song" data-id="' + escapeAttr(s.id) + '" aria-label="お気に入り" aria-pressed="' + fav + '">' + svgIcon('star') + '</button></div>' +
        '<div class="badge-row"><span class="badge est">' + svgIcon('info') + escapeHtml(s.badge || 'ChordTube形式・AI解析推定データ') + '</span>' +
        (s.sourceUrl ? '<a class="inline-link" href="' + escapeAttr(s.sourceUrl) + '" target="_blank" rel="noopener">' + svgIcon('link') + 'ChordTube公式ページ</a>' : '') + '</div>' +
        (s.memo ? '<p class="small muted memo-text">' + escapeHtml(s.memo) + '</p>' : '') +
        '<div class="section-summary">' + parsed.sections.map(function (sec) { return '<span class="pill">' + escapeHtml(sec.name || '無題') + ' ' + sec.bars.length + '小節</span>'; }).join('') + '<span class="pill">' + parsed.chordCount + 'コード</span></div>' +
        '<details class="song-details"><summary>コード進行を表示（' + parsed.chordCount + 'コード）</summary><div class="song-sheet">' + renderSongSheet(parsed) + '</div></details>' +
        '<div class="card-actions"><button class="btn primary sm" data-act="play-song" data-id="' + escapeAttr(s.id) + '">' + svgIcon('play') + '再生</button>' +
        '<button class="btn tonal sm" data-act="practice-song" data-id="' + escapeAttr(s.id) + '">練習する</button>' +
        (isUser ? '<button class="btn ghost sm" data-act="edit-song" data-id="' + escapeAttr(s.id) + '">' + svgIcon('edit') + '編集</button><button class="btn ghost sm danger-text" data-act="del-song" data-id="' + escapeAttr(s.id) + '">' + svgIcon('trash') + '削除</button>' : '<button class="btn ghost sm" data-act="copy-sample-to-editor">' + svgIcon('edit') + '編集して保存</button>') +
        '</div></article>';
    });
    host.innerHTML = html;
  }
  function renderCustomPanel() {
    var host = $('#panel-custom');
    var html = '<div class="panel-toolbar"><p class="page-lead small muted">名前・コード進行・キー・BPM・メモを付けて自分だけの進行を保存できます。編集・複製・削除に対応。</p>' +
      '<div class="toolbar-actions"><button class="btn primary sm" data-act="new-prog">' + svgIcon('plus') + '新しい進行を作成</button>' +
      '<button class="btn ghost sm" data-act="songs-export">' + svgIcon('download') + 'JSON書き出し</button>' +
      '<label class="btn ghost sm file-btn">' + svgIcon('upload') + 'JSON読み込み<input type="file" id="songsImportFileCustom" accept="application/json,.json" hidden></label></div></div>';
    if (!state.customProgs.length) {
      html += '<div class="empty card"><p class="empty-title">保存したマイ進行はまだありません</p><p class="muted small">「新しい進行を作成」から、王道進行や自作進行を保存してみましょう。定番進行の「複製してマイ進行へ」も使えます。</p></div>';
    } else {
      state.customProgs.slice().sort(function (a, b) { return (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''); }).forEach(function (p) {
        var fav = isFav('prog:' + p.id);
        var ev = progressionEvents(p);
        html += '<article class="card prog-card custom-card">' +
          '<div class="row-between"><div><h3>' + escapeHtml(p.name || '無題の進行') + '</h3>' +
          '<p class="muted small">Key ' + escapeHtml(p.key || 'C') + ' ・ ' + (p.bpm || 100) + ' BPM ・ 登録日時 ' + escapeHtml(fmtDateTime(p.createdAt)) + (p.updatedAt && p.updatedAt !== p.createdAt ? ' ・ 更新 ' + escapeHtml(fmtDateTime(p.updatedAt)) : '') + '</p></div>' +
          '<button class="icon-btn star-btn' + (fav ? ' on' : '') + '" data-act="fav-prog" data-id="' + escapeAttr(p.id) + '" aria-label="お気に入り" aria-pressed="' + fav + '">' + svgIcon('star') + '</button></div>' +
          '<div class="chord-row">' + p.chords.map(function (c, i) {
            var parsed = T.parseChord(c);
            return '<span class="chord-pill' + (parsed.supported ? '' : ' unsupported') + '">' + (parsed.supported && !parsed.isNoChord ? renderColoredChord(c) : escapeHtml(c)) + (parsed.supported && !parsed.isNoChord ? '<small>' + escapeHtml(T.analyzeChord(parsed, p.key || 'C').label) + '</small>' : (parsed.isNoChord ? '' : '<small>未対応</small>')) + '</span>' + (i < p.chords.length - 1 ? '<span class="arrow">→</span>' : '');
          }).join('') + '</div>' +
          '<p class="small memo-text">' + (p.memo ? 'メモ: ' + escapeHtml(p.memo) : '<span class="muted">メモなし</span>') + '</p>' +
          '<p class="tiny muted">' + ev.events.length + 'イベント ・ 合計' + ev.totalBeats + '拍</p>' +
          '<div class="card-actions"><button class="btn primary sm" data-act="play-prog" data-id="' + escapeAttr(p.id) + '">' + svgIcon('play') + '再生</button>' +
          '<button class="btn tonal sm" data-act="practice-prog" data-id="' + escapeAttr(p.id) + '">練習する</button>' +
          '<button class="btn ghost sm" data-act="edit-prog" data-id="' + escapeAttr(p.id) + '">' + svgIcon('edit') + '編集</button>' +
          '<button class="btn ghost sm" data-act="dup-prog" data-id="' + escapeAttr(p.id) + '">' + svgIcon('copy') + '複製</button>' +
          '<button class="btn ghost sm danger-text" data-act="del-prog" data-id="' + escapeAttr(p.id) + '">' + svgIcon('trash') + '削除</button></div></article>';
      });
    }
    host.innerHTML = html;
  }

  function parseProgressionInput(text) {
    var raw = String(text || '').trim();
    if (!raw) return { ok: false, error: 'コード進行を入力してください（例: C Am F G ／ 1C　G/B の形式）。' };
    var tokens = [];
    if (/\n/.test(raw) && /\d/.test(raw)) {
      var parsed = T.parseChordTubeText(raw);
      parsed.sections.forEach(function (sec) {
        sec.bars.forEach(function (bar) {
          bar.tokens.forEach(function (tk) { if (!tk.comment) tokens.push(tk.raw); });
        });
      });
    }
    if (!tokens.length) {
      tokens = raw.split(/[\s\u3000,、|→\-]+/).map(function (s) { return s.trim(); }).filter(function (s) { return s.length > 0; });
      // restore arrows like -> not to split chords? hyphen kept inside m7-5: we must not split '-'! redo split without '-'
    }
    // Better simple tokenizer that preserves m7-5 / F#m7-5 / Am7(11) / Cadd9/E
    if (!/\n/.test(raw) || !/\d/.test(raw)) {
      tokens = raw.replace(/→/g, ' ').replace(/[、,|]/g, ' ').split(/[\s\u3000]+/).map(function (s) { return s.trim(); }).filter(Boolean);
    }
    var bad = [];
    tokens.forEach(function (tk) {
      var p = T.parseChord(tk);
      if (!p.supported && !p.isNoChord) bad.push(tk);
    });
    if (bad.length) {
      return { ok: false, error: '未対応のコード表記が含まれています: ' + bad.join(', ') + '。表記を確認・修正してください（対応例: C, Am7, FM7, Cadd9/E, F#m7-5, Bm7♭5, N.C.）。' };
    }
    if (!tokens.length) return { ok: false, error: '解析できるコードが見つかりませんでした。' };
    return { ok: true, tokens: tokens };
  }
  function openProgressionEditor(existing) {
    var p = existing || { name: '', chords: [], key: 'C', bpm: 100, memo: '' };
    var chordsText = Array.isArray(p.chords) ? p.chords.join(' ') : '';
    var html = '<div class="modal-head"><h2>' + (existing ? '進行を編集' : '新しい進行を作成') + '</h2><button class="icon-btn" data-act="modal-cancel" aria-label="閉じる">' + svgIcon('x') + '</button></div>' +
      '<div class="modal-body"><form id="progForm" class="form-stack" novalidate>' +
      '<label>名前 <span class="req">必須</span><input id="progName" type="text" maxlength="60" placeholder="例: 自作進行 / 苦手コード集" value="' + escapeAttr(p.name || '') + '"></label>' +
      '<label>コード進行 <span class="req">必須</span><textarea id="progChords" rows="3" spellcheck="false" placeholder="例: C　Am　F　G（または 1C　G/B のように小節番号付き）">' + escapeHtml(chordsText) + '</textarea></label>' +
      '<div class="form-row"><label>キー<input id="progKey" type="text" placeholder="例: C / Am" value="' + escapeAttr(p.key || 'C') + '"></label>' +
      '<label>BPM<input id="progBpm" type="number" inputmode="numeric" min="40" max="300" value="' + escapeAttr(p.bpm || 100) + '"></label></div>' +
      '<label>メモ（任意）<textarea id="progMemo" rows="2" placeholder="練習のコツや使用曲など">' + escapeHtml(p.memo || '') + '</textarea></label>' +
      '<div id="progFormError" class="inline-msg error hidden" role="alert"></div>' +
      '<div class="confirm-actions"><button type="button" class="btn ghost" data-act="modal-cancel">キャンセル</button><button type="submit" class="btn primary" id="progSaveBtn">保存</button></div>' +
      '</form></div>';
    openModal(html, existing ? '進行を編集' : '新しい進行を作成');
    $('#progForm').addEventListener('submit', function (e) {
      e.preventDefault();
      saveProgressionForm(existing);
    });
  }
  function saveProgressionForm(existing) {
    var name = ($('#progName').value || '').trim();
    var chordsRaw = $('#progChords').value || '';
    var keyInput = ($('#progKey').value || '').trim() || 'C';
    var bpmInput = $('#progBpm').value;
    var memo = ($('#progMemo').value || '').trim();
    var errEl = $('#progFormError');
    function fail(msg) { errEl.textContent = msg; errEl.classList.remove('hidden'); }
    if (!name) { fail('名前を入力してください。'); return; }
    var parsed = parseProgressionInput(chordsRaw);
    if (!parsed.ok) { fail(parsed.error); return; }
    var key = T.parseKey(keyInput);
    if (!key) { fail('キーは「C」「Am」「F#m」のように入力してください。'); return; }
    var bpm = parseInt(bpmInput, 10);
    if (isNaN(bpm) || bpm < 40 || bpm > 300) { fail('BPMは40〜300の数字で入力してください。'); return; }
    var now = new Date().toISOString();
    var prog;
    if (existing) {
      prog = existing;
      prog.name = name; prog.chords = parsed.tokens; prog.key = key.display; prog.bpm = bpm; prog.memo = memo; prog.updatedAt = now;
    } else {
      prog = { id: uid('prog'), name: name, chords: parsed.tokens, key: key.display, bpm: bpm, memo: memo, createdAt: now, updatedAt: now, builtin: false };
      state.customProgs.push(prog);
    }
    if (!lsSet(STORAGE.progressions, state.customProgs)) return;
    closeModal();
    state.songsTab = 'custom';
    renderSongs();
    showToast(existing ? '進行を更新しました' : '進行を保存しました', 'success');
  }
  function duplicateProgression(source) {
    if (!source) return null;
    var baseName = (source.name || '進行') + '（コピー）';
    var name = baseName, n = 2;
    while (state.customProgs.some(function (p) { return p.name === name; })) { name = (source.name || '進行') + '（コピー' + n + '）'; n++; }
    var now = new Date().toISOString();
    var copy = {
      id: uid('prog'), name: name, chords: (source.chords || []).slice(), key: source.key || 'C',
      bpm: source.bpm || 100, memo: source.memo || '', createdAt: now, updatedAt: now, builtin: false,
      beatsPerBar: source.beatsPerBar || 4
    };
    state.customProgs.push(copy);
    lsSet(STORAGE.progressions, state.customProgs);
    return copy;
  }

  /* ---------------------------------------------------- BRAIN FORCE: Guide player class */
  var guideInstanceSeq = 0;
  function GuidePlayer(container) {
    this.container = container;
    this._holdName = 'guide:' + ((container && container.id) ? container.id : ('g' + (++guideInstanceSeq)));
    this.events = [];
    this.meta = {};
    this.bpm = 100;
    this.speed = 1;
    this.beatPos = 0;
    this.totalBeats = 0;
    this.playing = false;
    this.repeat = false;
    this.metronome = true;
    this.beatsPerBar = 4;
    this.timer = null;
    this.lastTick = 0;
    this.activeIndex = -1;
    this.lastBeat = -1;
    this.soundIndex = -1; // last event index whose guide chord was triggered
    this.destroyed = false;
    this.build();
    this.bind();
  }
  GuidePlayer.prototype.build = function () {
    this.container.innerHTML =
      '<div class="player card" role="region" aria-label="進行プレイヤー">' +
      '<div class="player-head"><div class="player-title-wrap"><strong class="player-title">—</strong><span class="player-meta muted small"></span></div>' +
      '<button class="icon-btn" data-gp="close" aria-label="プレイヤーを閉じる">' + svgIcon('x') + '</button></div>' +
      '<div class="timeline-wrap"><div class="timeline" data-gp="timeline" role="list" aria-label="コード進行タイムライン"></div></div>' +
      '<div class="beat-row"><div class="beats" data-gp="beats" aria-label="拍インジケーター"></div><span class="beat-info small muted" data-gp="beatInfo"></span></div>' +
      '<div class="player-controls">' +
      '<button type="button" class="btn primary sm play-btn" data-gp="play" aria-label="再生">' + svgIcon('play') + '<span>再生</span></button>' +
      '<button type="button" class="btn sm" data-gp="stop">■ 停止</button>' +
      '<button type="button" class="btn sm toggle" data-gp="repeat" aria-pressed="false">' + svgIcon('repeat') + 'リピート</button>' +
      '<button type="button" class="btn sm toggle" data-gp="metro" aria-pressed="true">メトロノーム</button>' +
      '<label class="speed-wrap small">速度 <select data-gp="speed" aria-label="練習速度"><option value="0.5">0.5x</option><option value="0.75">0.75x</option><option value="1">1.0x</option><option value="1.25">1.25x</option></select></label>' +
      '</div>' +
      '<div class="bpm-row"><label class="small bpm-label">BPM <input type="range" data-gp="bpmRange" class="bpm-range" min="40" max="240" step="1" aria-label="BPM"></label>' +
      '<span class="bpm-val" data-gp="bpmVal">100</span>' +
      '<button type="button" class="btn xs" data-gp="bpmDec" aria-label="BPMを下げる">−</button>' +
      '<button type="button" class="btn xs" data-gp="bpmInc" aria-label="BPMを上げる">＋</button></div>' +
      '</div>';
    this.el = $('.player', this.container);
    this.titleEl = $('.player-title', this.el);
    this.metaEl = $('.player-meta', this.el);
    this.timeline = $('[data-gp="timeline"]', this.el);
    this.beatsEl = $('[data-gp="beats"]', this.el);
    this.beatInfoEl = $('[data-gp="beatInfo"]', this.el);
    this.playBtn = $('[data-gp="play"]', this.el);
    this.stopBtn = $('[data-gp="stop"]', this.el);
    this.repeatBtn = $('[data-gp="repeat"]', this.el);
    this.metroBtn = $('[data-gp="metro"]', this.el);
    this.speedSel = $('[data-gp="speed"]', this.el);
    this.bpmRange = $('[data-gp="bpmRange"]', this.el);
    this.bpmVal = $('[data-gp="bpmVal"]', this.el);
    this.bpmDec = $('[data-gp="bpmDec"]', this.el);
    this.bpmInc = $('[data-gp="bpmInc"]', this.el);
    this.closeBtn = $('[data-gp="close"]', this.el);
  };
  GuidePlayer.prototype.bind = function () {
    var self = this;
    // Play starts on pointerdown (zero tap delay); the following click is ignored
    // so the player never toggles twice. Keyboard activation still uses click.
    this.playBtn.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      self.playBtn._pdAt = performance.now();
      self.playBtn.classList.add('pressed');
      if (self.playing) self.pause(); else self.play();
    });
    this.playBtn.addEventListener('click', function () {
      if (self.playBtn._pdAt && (performance.now() - self.playBtn._pdAt) < 900) { self.playBtn._pdAt = 0; return; }
      if (self.playing) self.pause(); else self.play();
    });
    this.stopBtn.addEventListener('click', function () { A.unlock(); self.stop(); });
    this.repeatBtn.addEventListener('click', function () { A.unlock(); self.setRepeat(!self.repeat); self.notifyChange(); });
    this.metroBtn.addEventListener('click', function () { A.unlock(); self.setMetronome(!self.metronome); self.notifyChange(); });
    this.speedSel.addEventListener('change', function () { self.setSpeed(parseFloat(self.speedSel.value) || 1); self.notifyChange(); });
    this.bpmRange.addEventListener('input', function () { self.setBpm(parseInt(self.bpmRange.value, 10) || 100, true); });
    this.bpmRange.addEventListener('change', function () { self.setBpm(parseInt(self.bpmRange.value, 10) || 100); self.notifyChange(); });
    this.bpmDec.addEventListener('click', function () { self.setBpm(self.bpm - 2); self.notifyChange(); });
    this.bpmInc.addEventListener('click', function () { self.setBpm(self.bpm + 2); self.notifyChange(); });
    this.closeBtn.addEventListener('click', function () { self.stop(true); self.container.classList.add('hidden'); if (self.meta.onClose) self.meta.onClose(); });
    this.timeline.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.timeline-event') : null;
      if (!btn) return;
      var idx = parseInt(btn.dataset.idx, 10);
      if (!isNaN(idx) && self.events[idx]) { A.unlock(); self.beatPos = self.events[idx].startBeat; self.lastBeat = -1; self.soundIndex = -1; self.evaluate(); }
    });
  };
  GuidePlayer.prototype.notifyChange = function () {
    if (this.meta.onOptionsChange) {
      this.meta.onOptionsChange({ bpm: this.bpm, speed: this.speed, repeat: this.repeat, metronome: this.metronome });
    }
  };
  GuidePlayer.prototype.load = function (events, meta) {
    this.pause(true);
    clearInterval(this.timer); this.timer = null;
    this.meta = meta || {};
    this.events = (events || []).slice();
    this.totalBeats = this.events.length ? this.events[this.events.length - 1].endBeat : 0;
    this.bpm = clamp(parseInt(this.meta.bpm, 10) || 100, 40, 240);
    this.speed = this.meta.speed || 1;
    this.repeat = !!this.meta.repeat;
    this.metronome = this.meta.metronome != null ? !!this.meta.metronome : true;
    this.beatsPerBar = this.meta.beatsPerBar || 4;
    this.beatPos = 0; this.lastBeat = -1; this.activeIndex = -1; this.soundIndex = -1;
    this.titleEl.textContent = this.meta.title || 'コード進行';
    this.metaEl.textContent = (this.meta.key || 'C') + ' ・ ' + this.bpm + ' BPM ・ ' + this.beatsPerBar + '/4 拍';
    this.renderTimeline();
    this.beatsEl.innerHTML = '';
    for (var b = 0; b < this.beatsPerBar; b++) {
      var d = document.createElement('span');
      d.className = 'beat-dot' + (b === 0 ? ' accent' : '');
      d.dataset.beat = String(b);
      this.beatsEl.appendChild(d);
    }
    this.bpmRange.value = String(this.bpm);
    this.bpmVal.textContent = String(this.bpm);
    this.speedSel.value = String(this.speed);
    this.repeatBtn.setAttribute('aria-pressed', this.repeat ? 'true' : 'false');
    this.repeatBtn.classList.toggle('active', this.repeat);
    this.metroBtn.setAttribute('aria-pressed', this.metronome ? 'true' : 'false');
    this.metroBtn.classList.toggle('active', this.metronome);
    this.playBtn.innerHTML = svgIcon('play') + '<span>再生</span>';
    this.beatInfoEl.textContent = '拍 1 / ' + this.beatsPerBar;
    this.updateBeatDots(0);
    this.highlight(0);
  };
  GuidePlayer.prototype.isPlaying = function () { return this.playing; };
  GuidePlayer.prototype.renderTimeline = function () {
    if (!this.timeline) return;
    var minWidth = Math.max(0, this.totalBeats * 20);
    this.timeline.innerHTML = '<div class="timeline-inner" style="min-width:' + minWidth + 'px">' +
      this.events.map(function (ev, i) {
        return '<button type="button" class="timeline-event' + (ev.isNoChord ? ' nc' : '') + '" data-idx="' + i + '" style="flex:' + ev.beats + ' 0 0" title="' + escapeAttr(ev.display + '（' + ev.beats + '拍）') + '"><span class="te-inner">' + renderColoredChord(ev.display) + '</span></button>';
      }).join('') + '</div>';
    var idx = this.activeIndex;
    if (idx >= 0) {
      var nodes = $$('.timeline-event', this.timeline);
      if (nodes[idx]) nodes[idx].classList.add('active');
    }
  };
  GuidePlayer.prototype.play = function () {
    if (!this.events.length || this.totalBeats <= 0) return;
    if (this.beatPos >= this.totalBeats) this.beatPos = 0;
    this.playing = true;
    this.lastTick = performance.now();
    this.lastBeat = -1;
    // Always trigger the chord at the start / resume position (even when the
    // active index is unchanged since load() or from before a pause).
    this.soundIndex = -1;
    this.playBtn.innerHTML = svgIcon('pause') + '<span>一時停止</span>';
    this.playBtn.setAttribute('aria-label', '一時停止');
    var self = this;
    clearInterval(this.timer);
    this.timer = setInterval(function () { self.tick(); }, 25);
    this.evaluate(); // triggers beat 0 click / active event
    // Progression playback / metronome: keep the AudioContext awake while playing
    // (idle suspend only runs when no hold is active).
    try { if (A.setBusyHold) A.setBusyHold(this._holdName, true); } catch (e) {}
    if (this.meta.onStateChange) this.meta.onStateChange(true);
  };
  GuidePlayer.prototype.pause = function (silent) {
    if (this.playing) {
      this.playing = false;
      clearInterval(this.timer); this.timer = null;
      this.playBtn.innerHTML = svgIcon('play') + '<span>再生</span>';
      this.playBtn.setAttribute('aria-label', '再生');
      if (!silent && this.meta.onStateChange) this.meta.onStateChange(false);
    }
    this.soundIndex = -1;
    silenceGuideChord(60);
    try { if (A.setBusyHold) A.setBusyHold(this._holdName, false); } catch (e) {}
  };
  GuidePlayer.prototype.stop = function (silent) {
    this.playing = false;
    clearInterval(this.timer); this.timer = null;
    this.beatPos = 0; this.lastBeat = -1; this.soundIndex = -1;
    silenceGuideChord(80);
    this.playBtn.innerHTML = svgIcon('play') + '<span>再生</span>';
    this.updateBeatDots(-1);
    this.highlight(this.events.length ? 0 : -1);
    this.beatInfoEl.textContent = '停止';
    try { if (A.setBusyHold) A.setBusyHold(this._holdName, false); } catch (e) {}
    if (!silent && this.meta.onStateChange) this.meta.onStateChange(false);
  };
  GuidePlayer.prototype.tick = function () {
    if (!this.playing) return;
    var now = performance.now();
    var dt = (now - this.lastTick) / 1000;
    this.lastTick = now;
    if (dt < 0) dt = 0;
    if (dt > 0.5) dt = 0.5;
    var beatDur = 60 / (this.bpm * this.speed);
    this.beatPos += dt / beatDur;
    if (this.beatPos >= this.totalBeats) {
      if (this.repeat) {
        this.beatPos = this.beatPos % this.totalBeats;
        this.lastBeat = -1;
        this.soundIndex = -1; // repeat wrap: re-trigger the first chord (even a 1-chord loop)
      } else {
        this.beatPos = this.totalBeats;
        this.evaluate(true);
        this.pause(false);
        if (this.meta.onEnd) this.meta.onEnd();
        return;
      }
    }
    this.evaluate(false);
  };
  GuidePlayer.prototype.evaluate = function (atEnd) {
    var pos = Math.min(this.beatPos, Math.max(0, this.totalBeats - 0.0001));
    var beatInt = Math.floor(pos);
    if (this.playing && beatInt !== this.lastBeat && this.beatPos < this.totalBeats) {
      this.lastBeat = beatInt;
      if (this.metronome) {
        var accent = (beatInt % this.beatsPerBar) === 0;
        A.playClick(accent);
      }
    }
    var inBar = this.playing || this.beatPos > 0 ? ((beatInt % this.beatsPerBar) + this.beatsPerBar) % this.beatsPerBar : -1;
    this.updateBeatDots(inBar);
    var barNo = Math.floor(pos / this.beatsPerBar) + 1;
    this.beatInfoEl.textContent = '拍 ' + (inBar >= 0 ? inBar + 1 : 1) + ' / ' + this.beatsPerBar + ' ・ 小節 ' + barNo;
    var idx = -1;
    for (var i = 0; i < this.events.length; i++) {
      if (pos >= this.events[i].startBeat && pos < this.events[i].endBeat) { idx = i; break; }
    }
    if (idx < 0 && atEnd) idx = this.events.length - 1;
    if (idx !== this.activeIndex && idx >= 0) {
      this.highlight(idx);
      if (idx >= 0 && this.meta.onIndexChange) this.meta.onIndexChange(idx, this.events[idx]);
    } else if (idx !== this.activeIndex) {
      this.highlight(idx);
    }
    // Chord sound has its own tracker (independent of activeIndex / onIndexChange
    // so practice mode keeps its exact question-sync behaviour). Fires on start,
    // every chord change, resume, repeat wrap and timeline taps.
    if (idx >= 0 && idx !== this.soundIndex) {
      this.soundIndex = idx;
      if (this.meta.onIndexSound) {
        try { this.meta.onIndexSound(idx, this.events[idx], this); } catch (e) {}
      }
    }
  };
  GuidePlayer.prototype.updateBeatDots = function (inBar) {
    $$('.beat-dot', this.beatsEl).forEach(function (d, i) { d.classList.toggle('active', i === inBar); });
  };
  GuidePlayer.prototype.highlight = function (idx) {
    this.activeIndex = idx;
    var nodes = $$('.timeline-event', this.timeline);
    nodes.forEach(function (n, i) { n.classList.toggle('active', i === idx); });
    if (idx >= 0 && nodes[idx]) {
      var wrap = this.timeline.parentElement;
      var node = nodes[idx];
      // keep active chord visible inside the timeline's own horizontal scroller
      var left = node.offsetLeft - this.timeline.offsetLeft;
      if (wrap && (left < wrap.scrollLeft || left + node.offsetWidth > wrap.scrollLeft + wrap.clientWidth)) {
        wrap.scrollLeft = Math.max(0, left - 12);
      }
    }
  };
  GuidePlayer.prototype.setBpm = function (n, silent) {
    this.bpm = clamp(Math.round(Number(n) || 100), 40, 240);
    this.bpmRange.value = String(this.bpm);
    this.bpmVal.textContent = String(this.bpm);
    this.metaEl.textContent = (this.meta.key || 'C') + ' ・ ' + this.bpm + ' BPM ・ ' + this.beatsPerBar + '/4 拍';
    if (!silent && this.meta.onBpmChange) this.meta.onBpmChange(this.bpm);
  };
  GuidePlayer.prototype.setSpeed = function (r) {
    this.speed = [0.5, 0.75, 1, 1.25].indexOf(Number(r)) >= 0 ? Number(r) : 1;
    this.speedSel.value = String(this.speed);
  };
  GuidePlayer.prototype.setRepeat = function (b) {
    this.repeat = !!b;
    this.repeatBtn.setAttribute('aria-pressed', this.repeat ? 'true' : 'false');
    this.repeatBtn.classList.toggle('active', this.repeat);
  };
  GuidePlayer.prototype.setMetronome = function (b) {
    this.metronome = !!b;
    this.metroBtn.setAttribute('aria-pressed', this.metronome ? 'true' : 'false');
    this.metroBtn.classList.toggle('active', this.metronome);
  };

  /* ================================================== SONG CHORD DATABASE (楽曲DB)
     Built-in open data (songdb-data.js: Public Domain / ChoCo CC BY 4.0 /
     JSIR CC BY-SA 4.0) + local records stored key-by-key in localStorage.
     Local edits always win over built-in data. */
  function loadSongDbState() {
    var local = {}, favs = {};
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k) continue;
        if (k.indexOf(STORAGE.songdbPrefix) === 0) {
          var rec = lsGet(k, null);
          if (rec && typeof rec === 'object' && Array.isArray(rec.chords)) local[rec.id || k.slice(STORAGE.songdbPrefix.length)] = rec;
        } else if (k.indexOf(STORAGE.songdbFavPrefix) === 0) {
          var fid = k.slice(STORAGE.songdbFavPrefix.length);
          if (lsGet(k, null)) favs[fid] = true;
        }
      }
    } catch (e) {}
    state.songdb.localSongs = local;
    state.songdb.favs = favs;
  }
  function getBuiltinSongDb() {
    return (SDBD.BUILTIN_SONGS || []).map(function (s) { return Object.assign({}, s, { builtin: true, origin: 'builtin' }); });
  }
  function getAllSongDb() {
    var locals = state.songdb.localSongs || {};
    var out = [], seen = {};
    getBuiltinSongDb().forEach(function (b) {
      var loc = locals[b.id];
      if (loc) out.push(Object.assign({}, b, loc, { id: b.id, builtin: true, origin: 'builtin', overridden: true }));
      else out.push(b);
      seen[b.id] = true;
    });
    Object.keys(locals).forEach(function (id) {
      if (seen[id]) return;
      var rec = locals[id];
      if (!rec) return;
      out.push(Object.assign({}, rec, { id: id, builtin: false, origin: rec.origin || 'local' }));
    });
    out.forEach(function (s) { s.favorite = !!(state.songdb.favs && state.songdb.favs[s.id]); });
    return out;
  }
  function findSongDbSong(id) {
    if (!id) return null;
    var all = getAllSongDb();
    for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
    return null;
  }
  function saveSongDbRecord(rec) {
    if (!rec || !rec.id) return false;
    var ok = lsSet(STORAGE.songdbPrefix + rec.id, rec);
    if (ok) state.songdb.localSongs[rec.id] = rec;
    return ok;
  }
  function removeSongDbLocal(id) {
    lsRemove(STORAGE.songdbPrefix + id);
    delete state.songdb.localSongs[id];
  }
  function isSongDbFav(id) { return !!(state.songdb.favs && state.songdb.favs[id]); }
  function setSongDbFav(id, on) {
    if (on) {
      if (lsSet(STORAGE.songdbFavPrefix + id, true)) state.songdb.favs[id] = true;
    } else {
      lsRemove(STORAGE.songdbFavPrefix + id);
      delete state.songdb.favs[id];
    }
  }
  function dbSongAsSong(s) {
    return { id: s.id, title: s.title, artist: s.artist || '', key: s.key || 'C', bpm: null, chords: (s.chords || []).slice(), songdb: true, estimated: !!s.estimated };
  }
  function playSongDb(song) {
    if (!song) return;
    var keyStr = song.key || 'C';
    var ev = T.buildEvents({ chords: song.chords || [], key: keyStr }, { defaultBeats: 4, beatsPerBar: 4, key: keyStr });
    var gp = ensureGuide('songs', $('#songsPlayerDock'));
    $('#songsPlayerDock').classList.remove('hidden');
    gp.load(ev.events, { title: song.title, key: keyStr, bpm: 100, beatsPerBar: ev.beatsPerBar || 4, repeat: false, metronome: true, speed: 1, onIndexSound: triggerGuideChord });
    gp.play();
    pushRecent('song', song.id);
    setTimeout(function () { var m = $('#songsPlayerDock .player'); if (m) m.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 60);
  }
  function practiceSongDb(song) {
    if (!song) return;
    startPracticeFromSong(dbSongAsSong(song));
  }
  function sdbShowMsg(msg, type) {
    var el = $('#sdbMsg'); if (!el) return;
    if (!msg) { el.className = 'inline-msg hidden'; el.textContent = ''; return; }
    el.className = 'inline-msg ' + (type || 'info');
    el.textContent = msg;
  }
  function ensureSongDbUi() {
    var host = $('#panel-songdb');
    if (!host || host.dataset.built === '1') return host;
    host.dataset.built = '1';
    host.innerHTML =
      '<div class="card sdb-head">' +
        '<div class="sdb-head-top"><div class="sdb-head-text"><h3>楽曲コードデータベース</h3><p class="small muted">パブリックドメイン曲・オープンデータ（ChoCo / JSIR）＋ローカルで追加・編集したコード進行。ChordTubeの無断データは含みません。</p></div><span class="badge soft" id="sdbCounts"></span></div>' +
        '<div class="sdb-search-grid">' +
          '<label class="sdb-field">曲名で検索<input id="sdbTitleQ" type="search" autocomplete="off" enterkeyhint="search" placeholder="例: カノン / Autumn"></label>' +
          '<label class="sdb-field">アーティスト名で検索<input id="sdbArtistQ" type="search" autocomplete="off" enterkeyhint="search" placeholder="曲名と同時入力でAND検索"></label>' +
        '</div>' +
        '<div class="chip-wrap sdb-filter-chips" id="sdbFilterChips"></div>' +
        '<div class="card-actions sdb-toolbar">' +
          '<button class="btn primary sm" data-act="sdb-new">' + svgIcon('plus') + '手動で新規登録</button>' +
          '<button class="btn tonal sm" data-act="sdb-midi-open">' + svgIcon('upload') + 'MIDI取込（.mid・オフライン）</button>' +
          '<button class="btn ghost sm" data-act="sdb-json-open">統一JSON取込</button>' +
          '<button class="btn ghost sm" data-act="sdb-clear-q">検索クリア</button>' +
        '</div>' +
        '<p class="tiny muted">曲名だけ・アーティスト名だけ・両方（AND）の3通りで検索できます。ローカル編集・保存済みの曲は初期データより優先して表示されます。</p>' +
        '<div id="sdbMidiBox" class="sdb-subbox hidden"></div>' +
        '<div id="sdbJsonBox" class="sdb-subbox hidden"></div>' +
      '</div>' +
      '<div id="sdbMsg" class="inline-msg hidden" role="status"></div>' +
      '<div id="sdbDetail"></div>' +
      '<div class="sec-head"><h2>検索結果</h2><span id="sdbResultCount" class="muted small"></span></div>' +
      '<div id="sdbList" class="sdb-list"></div>' +
      '<div id="sdbLicense" class="card sdb-license"></div>';
    return host;
  }
  function songDbChordPills(chords, max) {
    var list = chords || [];
    var shown = max ? list.slice(0, max) : list;
    var html = shown.map(function (c, i) {
      return '<span class="chord-pill"><span class="sdb-chord-txt">' + renderColoredChord(c) + '</span></span>' + (i < shown.length - 1 ? '<span class="arrow" aria-hidden="true">→</span>' : '');
    }).join('');
    if (max && list.length > max) html += '<span class="pill">+' + (list.length - max) + 'コード</span>';
    return html;
  }
  function songDbBadgesHtml(s) {
    var html = '';
    if (s.estimated) html += '<span class="badge est">' + svgIcon('info') + '推定（MIDI解析）</span>';
    if (!s.builtin) html += '<span class="badge tonal">ローカル</span>';
    else if (s.overridden || s.localEdited) html += '<span class="badge tonal">ローカル編集</span>';
    else html += '<span class="badge soft">初期オープンデータ</span>';
    if (s.license) html += '<span class="badge soft">' + escapeHtml(s.license) + '</span>';
    return html;
  }
  function songDbCardHtml(s) {
    var fav = !!s.favorite;
    return '<article class="card song-card sdb-card' + (state.songdb.selectedId === s.id ? ' selected' : '') + '" data-song-id="' + escapeAttr(s.id) + '">' +
      '<div class="row-between"><div class="sdb-card-main"><button type="button" class="sdb-title-btn" data-act="sdb-select" data-id="' + escapeAttr(s.id) + '">' + escapeHtml(s.title || '無題の楽曲') + '</button>' +
      '<p class="muted small">' + escapeHtml(s.artist || 'アーティスト未設定') + (s.key ? ' ・ Key ' + escapeHtml(s.key) : '') + ' ・ ' + (s.chords || []).length + 'コード</p></div>' +
      '<button type="button" class="icon-btn star-btn' + (fav ? ' on' : '') + '" data-act="sdb-fav" data-id="' + escapeAttr(s.id) + '" aria-label="お気に入り" aria-pressed="' + fav + '">' + svgIcon('star') + '</button></div>' +
      '<div class="badge-row">' + songDbBadgesHtml(s) + '</div>' +
      '<div class="chord-row sdb-card-chords">' + songDbChordPills(s.chords, 8) + '</div>' +
      '<div class="card-actions">' +
        '<button class="btn primary sm" data-act="sdb-play" data-id="' + escapeAttr(s.id) + '">' + svgIcon('play') + '再生</button>' +
        '<button class="btn tonal sm" data-act="sdb-practice" data-id="' + escapeAttr(s.id) + '">練習する</button>' +
        '<button class="btn ghost sm" data-act="sdb-select" data-id="' + escapeAttr(s.id) + '">' + svgIcon('edit') + '詳細・編集</button>' +
      '</div></article>';
  }
  function songDbFilteredList() {
    var all = getAllSongDb();
    var list = SDB.searchSongs(all, { title: state.songdb.queryTitle || '', artist: state.songdb.queryArtist || '' });
    if (state.songdb.filter === 'fav') list = list.filter(function (s) { return s.favorite; });
    else if (state.songdb.filter === 'builtin') list = list.filter(function (s) { return s.builtin; });
    else if (state.songdb.filter === 'local') list = list.filter(function (s) { return !s.builtin || s.overridden || s.localEdited; });
    return list;
  }
  function renderSongDbList() {
    var listHost = $('#sdbList'); if (!listHost) return;
    var all = getAllSongDb();
    var builtinTotal = (SDBD.BUILTIN_SONGS || []).length;
    var localCount = all.filter(function (s) { return !s.builtin; }).length;
    var favCount = all.filter(function (s) { return s.favorite; }).length;
    var counts = $('#sdbCounts'); if (counts) counts.textContent = '全' + all.length + '曲（初期' + builtinTotal + '・ローカル' + localCount + '・★' + favCount + '）';
    var list = songDbFilteredList();
    var rc = $('#sdbResultCount'); if (rc) rc.textContent = list.length + '曲';
    if (!list.length) {
      listHost.innerHTML = '<div class="empty card"><p class="empty-title">該当する楽曲がありません</p><p class="muted small">曲名・アーティスト名の検索語や絞り込みを変えてみてください。</p></div>';
    } else {
      listHost.innerHTML = list.map(songDbCardHtml).join('');
    }
    renderSongDbDetail();
  }
  function renderSongDbDetail() {
    var host = $('#sdbDetail'); if (!host) return;
    var s = findSongDbSong(state.songdb.selectedId);
    if (!s) { host.innerHTML = ''; return; }
    var fav = !!s.favorite;
    var pills = (s.chords || []).map(function (c, i) {
      return '<span class="chord-pill sdb-step-pill"><small>#' + (i + 1) + '</small><span class="sdb-chord-txt">' + renderColoredChord(c) + '</span></span>';
    }).join('');
    host.innerHTML = '<article class="card sdb-detail" id="sdbDetailCard">' +
      '<div class="row-between"><div><p class="eyebrow">SELECTED SONG</p><h3>' + escapeHtml(s.title) + '</h3>' +
      '<p class="small muted">' + escapeHtml(s.artist || 'アーティスト未設定') + (s.key ? ' ・ Key ' + escapeHtml(s.key) : '') + ' ・ ' + (s.chords || []).length + 'コード</p></div>' +
      '<button type="button" class="icon-btn star-btn' + (fav ? ' on' : '') + '" data-act="sdb-fav" data-id="' + escapeAttr(s.id) + '" aria-label="お気に入り" aria-pressed="' + fav + '">' + svgIcon('star') + '</button></div>' +
      '<div class="badge-row">' + songDbBadgesHtml(s) + '</div>' +
      (s.memo ? '<p class="small memo-text">メモ: ' + escapeHtml(s.memo) + '</p>' : '') +
      '<div class="sdb-progress-row" aria-label="コード進行">' + pills + '</div>' +
      '<div class="card-actions">' +
        '<button class="btn primary sm" data-act="sdb-play" data-id="' + escapeAttr(s.id) + '">' + svgIcon('play') + '再生</button>' +
        '<button class="btn tonal sm" data-act="sdb-practice" data-id="' + escapeAttr(s.id) + '">練習画面へ送る</button>' +
        '<button class="btn ghost sm" data-act="sdb-edit" data-id="' + escapeAttr(s.id) + '">' + svgIcon('edit') + '編集</button>' +
        '<button class="btn ghost sm" data-act="sdb-dup" data-id="' + escapeAttr(s.id) + '">' + svgIcon('copy') + '複製</button>' +
        (s.builtin && !s.overridden ? '' : '<button class="btn ghost sm danger-text" data-act="sdb-del" data-id="' + escapeAttr(s.id) + '">' + svgIcon('trash') + (s.builtin ? 'ローカル編集を削除（初期に戻す）' : '削除') + '</button>') +
        '<button class="btn ghost sm" data-act="sdb-export-unified" data-id="' + escapeAttr(s.id) + '">' + svgIcon('download') + '統一JSON</button>' +
        '<button class="btn ghost sm" data-act="sdb-export-simple" data-id="' + escapeAttr(s.id) + '">3項目JSON</button>' +
      '</div>' +
      '<div class="sdb-source small muted"><strong>出典:</strong> ' + escapeHtml(s.source || '—') + (s.sourceUrl ? '（<a class="inline-link" href="' + escapeAttr(s.sourceUrl) + '" target="_blank" rel="noopener">' + svgIcon('link') + 'リンク</a>）' : '') + '</div>' +
      '<div class="sdb-source tiny muted"><strong>ライセンス:</strong> ' + escapeHtml(s.license || '—') + ' — ' + escapeHtml(s.licenseNote || '') + '</div>' +
      '<p class="tiny muted">' + ((s.updatedAt || s.createdAt) ? '最終更新: ' + escapeHtml(fmtDateTime(s.updatedAt || s.createdAt)) : '初期オープンデータ（未編集）') + '</p>' +
      '</article>';
  }
  function buildSongDbLicenseHtml() {
    var L = SDBD.LICENSE_SUMMARY || null;
    var html = '<h3>収録データの出典・ライセンス</h3>';
    if (!L) return html + '<p class="small muted">ライセンス情報がありません。</p>';
    html += '<ul class="small sdb-license-list">' +
      '<li><strong>' + escapeHtml(L.publicDomain.label) + '（' + L.publicDomain.count + '曲）</strong> — ' + escapeHtml(L.publicDomain.detail) + '</li>' +
      '<li><strong>' + escapeHtml(L.choco.label) + '（' + L.choco.count + '曲）</strong> — ' + escapeHtml(L.choco.detail) + ' <a class="inline-link" href="' + escapeAttr(L.choco.url) + '" target="_blank" rel="noopener">' + escapeHtml(L.choco.url) + '</a></li>' +
      '<li><strong>' + escapeHtml(L.jsir.label) + '（' + L.jsir.count + '曲）</strong> — ' + escapeHtml(L.jsir.detail) + ' <a class="inline-link" href="' + escapeAttr(L.jsir.url) + '" target="_blank" rel="noopener">' + escapeHtml(L.jsir.url) + '</a></li>' +
      '</ul><p class="tiny muted">' + escapeHtml(L.policy) + '</p>';
    return html;
  }
  function renderSongDbLicense() {
    var el = $('#sdbLicense'); if (el) el.innerHTML = buildSongDbLicenseHtml();
  }
  function renderSongDbPanel() {
    var host = ensureSongDbUi();
    if (!host) return;
    var qTitleEl = $('#sdbTitleQ'), qArtistEl = $('#sdbArtistQ');
    if (qTitleEl) qTitleEl.value = state.songdb.queryTitle || '';
    if (qArtistEl) qArtistEl.value = state.songdb.queryArtist || '';
    var filters = [['all', 'すべて'], ['fav', '★お気に入り'], ['builtin', '初期オープンデータ'], ['local', 'ローカル追加・編集']];
    var chips = $('#sdbFilterChips');
    if (chips) chips.innerHTML = filters.map(function (f) {
      return '<button type="button" class="chip' + (state.songdb.filter === f[0] ? ' active' : '') + '" data-act="sdb-filter" data-filter="' + f[0] + '" aria-pressed="' + (state.songdb.filter === f[0]) + '">' + f[1] + '</button>';
    }).join('');
    renderSongDbList();
    renderSongDbLicense();
  }
  function openSongDbEditor(existing) {
    var e = existing || {};
    var chordsText = Array.isArray(e.chords) ? e.chords.join(' ') : '';
    var html = '<div class="modal-head"><h2>' + (existing ? '楽曲を編集' : '楽曲を新規登録') + '</h2><button class="icon-btn" data-act="modal-cancel" aria-label="閉じる">' + svgIcon('x') + '</button></div>' +
      '<div class="modal-body"><form id="sdbForm" class="form-stack" novalidate>' +
      (existing && e.builtin ? '<p class="inline-msg info small">初期オープンデータを編集します。保存するとローカル版が作成され、以後はローカル版が優先表示されます（初期データは上書きされません）。</p>' : '') +
      '<label>曲名 <span class="req">必須</span><input id="sdbTitle" type="text" maxlength="100" placeholder="例: きらきら星" value="' + escapeAttr(e.title || '') + '"></label>' +
      '<label>アーティスト名<input id="sdbArtist" type="text" maxlength="100" placeholder="例: Traditional / 作曲者名" value="' + escapeAttr(e.artist || '') + '"></label>' +
      '<div class="form-row"><label>キー（任意）<input id="sdbKey" type="text" maxlength="16" placeholder="例: C / Am" value="' + escapeAttr(e.key || '') + '"></label>' +
      '<label>コード数<input id="sdbChordCount" type="text" readonly tabindex="-1" aria-label="コード数" value="' + (e.chords && e.chords.length ? e.chords.length + 'コード' : '—') + '"></label></div>' +
      '<label>コード進行 <span class="req">必須</span><textarea id="sdbChords" rows="4" spellcheck="false" placeholder="例: C F C G7 C（空白・改行・カンマ区切り）">' + escapeHtml(chordsText) + '</textarea></label>' +
      '<label>メモ（任意）<textarea id="sdbMemo" rows="2" placeholder="練習のコツなど">' + escapeHtml(e.memo || '') + '</textarea></label>' +
      '<div id="sdbFormError" class="inline-msg error hidden" role="alert"></div>' +
      '<div class="confirm-actions"><button type="button" class="btn ghost" data-act="modal-cancel">キャンセル</button><button type="submit" class="btn primary" id="sdbSaveBtn">保存する</button></div>' +
      '</form></div>';
    openModal(html, existing ? '楽曲を編集' : '楽曲を新規登録');
    $('#sdbForm').addEventListener('submit', function (ev) { ev.preventDefault(); saveSongDbForm(existing); });
  }
  function saveSongDbForm(existing) {
    var title = ($('#sdbTitle').value || '').trim();
    var artist = ($('#sdbArtist').value || '').trim();
    var keyInput = ($('#sdbKey').value || '').trim();
    var chordsRaw = $('#sdbChords').value || '';
    var memo = ($('#sdbMemo').value || '').trim();
    var errEl = $('#sdbFormError');
    function fail(msg) { errEl.textContent = msg; errEl.classList.remove('hidden'); }
    if (!title) { fail('曲名を入力してください。'); return; }
    var parsed = parseProgressionInput(chordsRaw);
    if (!parsed.ok) { fail(parsed.error); return; }
    var keyDisplay = '';
    if (keyInput) {
      var k = T.parseKey(keyInput);
      if (!k) { fail('キーは「C」「Am」「F#m」のように入力してください（空欄可）。'); return; }
      keyDisplay = k.display;
    }
    var dup = SDB.findDuplicate(getAllSongDb(), title, artist, existing ? existing.id : null);
    if (dup) {
      fail('既に保存済みです：「' + dup.title + (dup.artist ? ' / ' + dup.artist : '') + '」（曲名＋アーティスト名が一致）');
      showToast('既に保存済みです', 'info', dup.title);
      return;
    }
    var now = new Date().toISOString();
    var rec;
    if (existing) {
      rec = Object.assign({}, existing, { id: existing.id, title: title, artist: artist, key: keyDisplay, chords: parsed.tokens, memo: memo, updatedAt: now, localEdited: true });
      delete rec.favorite;
      if (existing.builtin) { rec.builtin = true; rec.overridden = true; rec.origin = 'builtin'; }
      else { rec.builtin = false; rec.origin = 'local'; }
      if (!rec.createdAt) rec.createdAt = now;
    } else {
      rec = {
        id: uid('sdb'), title: title, artist: artist, key: keyDisplay, chords: parsed.tokens, memo: memo,
        builtin: false, origin: 'local', estimated: false,
        source: '手動登録（ローカル）', sourceUrl: '', license: 'ローカル（ユーザー登録）',
        licenseNote: 'ユーザーが手動で登録・編集したデータです。', createdAt: now, updatedAt: now, localEdited: true
      };
    }
    if (!saveSongDbRecord(rec)) { fail('保存に失敗しました。ストレージの空き容量を確認してください。'); return; }
    closeModal();
    state.songdb.selectedId = rec.id;
    renderSongDbList();
    showToast(existing ? '楽曲を更新しました' : '楽曲を登録しました', 'success', rec.title);
  }
  function addLocalSongRecord(data) {
    var title = (data.title || '').trim(), artist = (data.artist || '').trim();
    if (!title) return { ok: false, message: '曲名を入力してください。' };
    var dup = SDB.findDuplicate(getAllSongDb(), title, artist, null);
    if (dup) return { ok: false, duplicate: true, message: '既に保存済みです：「' + dup.title + (dup.artist ? ' / ' + dup.artist : '') + '」' };
    var now = new Date().toISOString();
    var rec = {
      id: uid('sdb'), title: title, artist: artist, key: data.key || '', chords: (data.chords || []).slice(),
      memo: data.memo || '', builtin: false, origin: 'local', estimated: !!data.estimated,
      source: data.source || 'ローカル登録', sourceUrl: data.sourceUrl || '', license: data.license || 'ローカル（ユーザー登録）',
      licenseNote: data.licenseNote || 'ユーザーが取り込んだローカルデータです。', createdAt: now, updatedAt: now, localEdited: true
    };
    if (!saveSongDbRecord(rec)) return { ok: false, message: '保存に失敗しました。ストレージの空き容量を確認してください。' };
    state.songdb.selectedId = rec.id;
    return { ok: true, song: rec };
  }
  function duplicateSongDb(id) {
    var src = findSongDbSong(id);
    if (!src) return;
    var all = getAllSongDb();
    var title = (src.title || '楽曲') + '（コピー）', n = 2;
    while (SDB.findDuplicate(all, title, src.artist || '', null)) { title = (src.title || '楽曲') + '（コピー' + n + '）'; n++; }
    var now = new Date().toISOString();
    var rec = {
      id: uid('sdb'), title: title, artist: src.artist || '', key: src.key || '', chords: (src.chords || []).slice(),
      memo: src.memo || '', builtin: false, origin: 'local', estimated: !!src.estimated,
      source: (src.source || '') + '（複製）', sourceUrl: src.sourceUrl || '',
      license: src.license || 'ローカル', licenseNote: src.licenseNote || '',
      createdAt: now, updatedAt: now, localEdited: true
    };
    if (!saveSongDbRecord(rec)) return;
    state.songdb.selectedId = rec.id;
    renderSongDbList();
    showToast('「' + title + '」を複製しました', 'success');
  }

  /* ---------------------------------------------- Song DB: MIDI import box */
  function sdbMidiShowError(msg) {
    var el = $('#sdbMidiMsg');
    if (el) { el.className = 'inline-msg error'; el.textContent = msg; el.setAttribute('data-error-type', 'midi_error'); }
    var pv = $('#sdbMidiPreview'); if (pv) { pv.classList.add('hidden'); pv.innerHTML = ''; }
    state.songdb.midiPreview = null;
  }
  function toggleSongDbMidiBox(open) {
    var box = $('#sdbMidiBox'); if (!box) return;
    var show = open == null ? box.classList.contains('hidden') : open;
    if (!show) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    setTimeout(function () { if (box.scrollIntoView) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 60);
    if (box.dataset.built !== '1') {
      box.dataset.built = '1';
      box.innerHTML = '<div class="sdb-subhead"><h4>MIDIファイル取込（.mid / .midi・完全オフライン）</h4></div>' +
        '<p class="small muted">ローカルの標準MIDIファイル（SMF Format 0 / 1）をブラウザ内だけで解析します。ノートイベントを拍グリッドに集約し、<code>theory.js</code> のコード判定で進行を自動推定します。推定結果には「推定」バッジを表示します。</p>' +
        '<div class="card-actions"><label class="btn tonal sm file-btn">' + svgIcon('upload') + 'MIDIファイルを選ぶ<input type="file" id="sdbMidiFile" accept=".mid,.midi,audio/midi,audio/x-midi" hidden></label>' +
        '<button type="button" class="btn ghost sm" data-act="sdb-midi-close">閉じる</button></div>' +
        '<div id="sdbMidiMsg" class="inline-msg hidden" role="alert"></div>' +
        '<div id="sdbMidiPreview" class="sdb-midi-preview hidden"></div>';
    }
  }
  function renderSdbMidiPreview() {
    var host = $('#sdbMidiPreview'); if (!host) return;
    var pv = state.songdb.midiPreview;
    if (!pv) { host.classList.add('hidden'); host.innerHTML = ''; return; }
    var infer = pv.infer;
    var baseName = String(pv.fileName || 'MIDI楽曲').replace(/\.(mid|midi)$/i, '') || 'MIDI楽曲';
    host.classList.remove('hidden');
    host.innerHTML = '<div class="preview-head"><span class="badge est">' + svgIcon('info') + '推定（MIDIファイル自動解析）</span>' +
      '<span class="small muted">Format ' + pv.smf.format + ' ・ PPQ ' + pv.smf.ppq + ' ・ ' + pv.smf.notes + 'ノート ・ ' + infer.chords.length + 'コード ・ ' + infer.tempoBpm + ' BPM ・ ' + escapeHtml(infer.timeSig) + '</span></div>' +
      '<div class="sdb-progress-row">' + infer.chords.map(function (c, i) { return '<span class="chord-pill sdb-step-pill"><small>#' + (i + 1) + '・' + c.beats + '拍</small><span class="sdb-chord-txt">' + renderColoredChord(c.name) + '</span></span>'; }).join('') + '</div>' +
      '<div class="form-grid">' +
        '<label>曲名（保存時に使用）<input id="sdbMidiTitle" type="text" maxlength="100" value="' + escapeAttr(baseName) + '"></label>' +
        '<label>アーティスト名（空欄可）<input id="sdbMidiArtist" type="text" maxlength="100" value="" placeholder="空欄のまま保存できます"></label>' +
      '</div>' +
      '<label class="field-block">推定コード列（必要なら修正して保存）<textarea id="sdbMidiChords" rows="3" spellcheck="false">' + escapeHtml(infer.sequence.join(' ')) + '</textarea></label>' +
      '<div class="card-actions"><button type="button" class="btn primary sm" data-act="sdb-midi-save">' + svgIcon('check') + 'この推定結果を楽曲DBに保存</button>' +
      '<button type="button" class="btn ghost sm" data-act="sdb-midi-cancel">キャンセル</button></div>';
  }
  function handleMidiFile(file) {
    var mEl = $('#sdbMidiMsg');
    if (!MIDIP) { sdbMidiShowError('MIDI解析モジュールが読み込まれていません。'); return; }
    if (mEl) { mEl.className = 'inline-msg info'; mEl.removeAttribute('data-error-type'); mEl.textContent = '「' + (file.name || 'MIDIファイル') + '」を解析中…'; }
    var reader = new FileReader();
    reader.onerror = function () { sdbMidiShowError('ファイルを読み込めませんでした。ファイルが壊れていないか確認してください。'); };
    reader.onload = function () {
      try {
        var bytes = new Uint8Array(reader.result || new ArrayBuffer(0));
        var smf = MIDIP.parseSMF(bytes);
        if (!smf.ok) {
          var label = smf.error === 'not_midi' ? '非MIDIファイル' : smf.error === 'no_notes' ? 'ノートなし' : smf.error === 'unsupported_format' ? '非対応形式' : '破損'; sdbMidiShowError('MIDI解析エラー（' + label + '）：' + smf.message); return;
        }
        var infer = MIDIP.inferChords(smf, { gridBeats: 1 });
        if (!infer.ok) { sdbMidiShowError('MIDIコード推定エラー：' + infer.message); return; }
        state.songdb.midiPreview = { fileName: file.name || '', smf: { format: smf.format, ppq: smf.ppq, notes: smf.notes.length }, infer: infer };
        renderSdbMidiPreview();
        var pvEl0 = $('#sdbMidiPreview'); if (pvEl0 && pvEl0.scrollIntoView) setTimeout(function () { pvEl0.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 60);
        if (mEl) {
          mEl.className = 'inline-msg success'; mEl.removeAttribute('data-error-type');
          mEl.textContent = '推定完了：' + infer.chords.length + 'コード（' + infer.sequence.join(' → ') + '）。内容を確認して「この推定結果を楽曲DBに保存」を押してください。';
        }
      } catch (err) {
        sdbMidiShowError('MIDI解析中にエラーが発生しました：' + (err && err.message ? err.message : '不明なエラー'));
      }
    };
    reader.readAsArrayBuffer(file);
  }
  function saveMidiPreview() {
    var pv = state.songdb.midiPreview;
    if (!pv) return;
    var title = ($('#sdbMidiTitle') ? $('#sdbMidiTitle').value : '').trim();
    var artist = ($('#sdbMidiArtist') ? $('#sdbMidiArtist').value : '').trim();
    var chordsRaw = $('#sdbMidiChords') ? $('#sdbMidiChords').value : '';
    if (!title) { sdbMidiShowError('曲名を入力してください。'); return; }
    var parsed = parseProgressionInput(chordsRaw);
    if (!parsed.ok) { sdbMidiShowError(parsed.error); return; }
    var res = addLocalSongRecord({
      title: title, artist: artist, chords: parsed.tokens, estimated: true,
      source: 'MIDIファイル「' + (pv.fileName || '') + '」（ブラウザ内オフライン解析）', license: 'ローカル（ユーザー取込）',
      licenseNote: 'ユーザーが取り込んだMIDIファイルのノートからブラウザ内で自動推定したコード進行です（推定）。'
    });
    if (!res.ok) { sdbMidiShowError(res.message); return; }
    state.songdb.midiPreview = null;
    var mEl = $('#sdbMidiMsg'); if (mEl) { mEl.className = 'inline-msg success'; mEl.removeAttribute('data-error-type'); mEl.textContent = '楽曲DBに保存しました（推定）：「' + title + '」（' + parsed.tokens.length + 'コード）'; }
    var pvEl = $('#sdbMidiPreview'); if (pvEl) { pvEl.classList.add('hidden'); pvEl.innerHTML = ''; }
    renderSongDbList();
    showToast('推定結果を楽曲DBに保存しました', 'success', title);
    var dc = $('#sdbDetailCard'); if (dc) setTimeout(function () { dc.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 60);
  }

  /* ----------------------------------------- Song DB: unified JSON import box */
  function toggleSongDbJsonBox(open) {
    var box = $('#sdbJsonBox'); if (!box) return;
    var show = open == null ? box.classList.contains('hidden') : open;
    if (!show) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    setTimeout(function () { if (box.scrollIntoView) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 60);
    if (box.dataset.built !== '1') {
      box.dataset.built = '1';
      box.innerHTML = '<div class="sdb-subhead"><h4>統一JSON取込（{ title, artist, chords }）</h4></div>' +
        '<p class="small muted">統一形式（<code>chords: [{ position, root, type, name }]</code>）と3項目シンプル形式（<code>chords: ["C","G","Am","F"]</code>）の両方に対応。欠けている項目は推測せず空文字のまま、出現順序を保持します。</p>' +
        '<textarea id="sdbJsonIn" rows="5" spellcheck="false" placeholder="例: { title, artist, chords } のJSONを貼り付け"></textarea>' +
        '<div class="card-actions"><button type="button" class="btn tonal sm" data-act="sdb-json-import">読み込んでプレビュー</button><button type="button" class="btn ghost sm" data-act="sdb-json-close">閉じる</button></div>' +
        '<div id="sdbJsonMsg" class="inline-msg hidden" role="alert" data-error-type=""></div>' +
        '<div id="sdbJsonPreview" class="sdb-json-preview hidden"></div>';
    }
  }
  function sdbJsonShowError(res) {
    var el = $('#sdbJsonMsg'); if (!el) return;
    el.className = 'inline-msg error';
    el.setAttribute('data-error-type', res.errorType || 'unknown');
    el.textContent = '【' + (res.errorLabel || 'エラー') + '】' + (res.detail || res.message || '');
  }
  function renderSdbJsonPreview(song, droppedCount) {
    var host = $('#sdbJsonPreview'); if (!host) return;
    if (!song) { host.classList.add('hidden'); host.innerHTML = ''; return; }
    host.classList.remove('hidden');
    host.innerHTML = '<div class="preview-head"><span class="badge tonal">' + svgIcon('check') + '取り込んだ統一JSON</span><span class="small muted">' + song.chords.length + 'コード' + (droppedCount ? ' ・ 未対応 ' + droppedCount + '件を除外' : '') + '</span></div>' +
      '<p class="small"><strong>' + escapeHtml(song.title) + '</strong> / ' + escapeHtml(song.artist || 'アーティスト未指定（空文字）') + '</p>' +
      '<div class="sdb-progress-row">' + song.chords.map(function (c, i) { return '<span class="chord-pill sdb-step-pill"><small>#' + (i + 1) + '</small><span class="sdb-chord-txt">' + renderColoredChord(c) + '</span></span>'; }).join('') + '</div>' +
      '<div class="card-actions"><button type="button" class="btn primary sm" data-act="sdb-json-save">楽曲DBに保存</button></div>';
  }
  function sdbJsonImport() {
    var ta = $('#sdbJsonIn');
    var res = SDB.parseJsonInput(ta ? ta.value : '');
    if (!res.ok) { sdbJsonShowError(res); renderSdbJsonPreview(null); state.songdb.jsonImport = null; return; }
    state.songdb.jsonImport = res.song;
    var el = $('#sdbJsonMsg');
    if (el) { el.className = 'inline-msg success'; el.removeAttribute('data-error-type'); el.textContent = '取り込みました：「' + res.song.title + '」（' + res.song.chords.length + 'コード' + (res.droppedCount ? '・未対応 ' + res.droppedCount + '件除外' : '') + '）'; }
    renderSdbJsonPreview(res.song, res.droppedCount);
  }
  function sdbJsonSave() {
    var song = state.songdb.jsonImport;
    if (!song) return;
    var res = addLocalSongRecord({ title: song.title, artist: song.artist, chords: song.chords, source: '統一JSON取込（ローカル）', license: 'ローカル（ユーザー取込）', licenseNote: 'ユーザーが統一JSONを取り込んで保存したデータです。' });
    var el = $('#sdbJsonMsg');
    if (!res.ok) {
      if (el) { el.className = 'inline-msg ' + (res.duplicate ? 'warning' : 'error'); el.setAttribute('data-error-type', res.duplicate ? 'duplicate' : 'save_error'); el.textContent = res.message; }
      return;
    }
    if (el) { el.className = 'inline-msg success'; el.removeAttribute('data-error-type'); el.textContent = '楽曲DBに保存しました：「' + res.song.title + '」'; }
    state.songdb.jsonImport = null;
    renderSdbJsonPreview(null);
    renderSongDbList();
    showToast('楽曲DBに保存しました', 'success', res.song.title);
  }

  /* ====================================================== CHORDTUBE PANEL */
  var CT_PROMPT_BASE = 'Chord Drill StudioのChordTube連携パネルに貼ったURLや曲の練習用コード進行を整理して';
  var CT_URL_GUIDE = 'ミニアプリの通信制限とChordTube利用規約により、URLからの自動取得はできません。ページ上のコード進行をコピーしてこの欄に貼り付けてください。';
  function ensureChordTubePanel() {
    var host = $('#panel-chordtube');
    if (host.dataset.built === '1') return;
    host.dataset.built = '1';
    host.innerHTML =
      '<div class="card ct-notice">' +
      '<h3>ChordTube連携について</h3>' +
      '<p class="ct-why" id="ctWhy"><strong>URLを貼るだけでは読み込めません。</strong> ミニアプリは外部通信ができず、ChordTube（<a href="https://chordtube.net" target="_blank" rel="noopener">chordtube.net</a>）の利用規約（2026年12月13日更新）でも自動取得が禁止されているためです。ChordTubeのページに表示されたコード進行を<strong>コピーして下の欄に貼り付けて</strong>ください（貼ると自動でプレビューされます）。</p>' +
      '<p class="small muted">ChordTubeには公開APIがなく、本アプリはスクレイピングや外部への自動フェッチを一切行いません。コピー＆ペーストしたテキストをそのまま解析し、<code>FM7</code>, <code>Cadd9/E</code>, <code>F#m7-5</code>, <code>Am7(11)</code> 等の元表記を別形式へ変換しません。AI解析による推定コードには<strong>「推定」バッジ</strong>を表示します。</p>' +
      '<div class="badge-row"><span class="badge est">' + svgIcon('info') + 'AI解析推定データには「推定」表示</span><span class="badge soft">元表記を自動変換しません</span></div>' +
      '</div>' +
      '<div class="card">' +
      '<h3>1. 参考URL（任意）</h3>' +
      '<div class="input-row"><input id="ctUrl" type="url" inputmode="url" placeholder="https://chordtube.net/videos/..." aria-label="ChordTubeのURL"><a id="ctOpenLink" class="btn tonal sm" href="https://chordtube.net/" target="_blank" rel="noopener">' + svgIcon('link') + 'ChordTubeを開く</a></div>' +
      '<p class="tiny muted">URLは参照リンクとして保存するだけで、ページ内容を自動取得することはありません。</p>' +
      '<div class="ct-prompt-row"><a id="ctPromptLink" class="ct-prompt-link" href="prompt:' + escapeAttr(CT_PROMPT_BASE) + '">Picoに相談する</a><span class="tiny muted">貼ったURLやコード進行の整理・練習用への変換を1タップで依頼（URLの自動取得は行いません）</span></div>' +
      '</div>' +
      '<div class="card">' +
      '<div class="row-between"><h3>2. コード進行を貼り付けて保存</h3><button class="btn tonal sm" data-act="ct-load-sample">サンプルを貼り付け</button></div>' +
      '<div class="form-grid">' +
      '<label>楽曲名<input id="ctTitle" type="text" maxlength="80" placeholder="例: 春が灯り"></label>' +
      '<label>アーティスト<input id="ctArtist" type="text" maxlength="60" placeholder="例: 米津玄師"></label>' +
      '<label>キー<input id="ctKey" type="text" maxlength="16" placeholder="例: C / Am" value="C"></label>' +
      '<label>BPM<input id="ctBpm" type="number" inputmode="numeric" min="40" max="300" placeholder="例: 139"></label>' +
      '</div>' +
      '<label class="field-block">メモ（任意）<textarea id="ctMemo" rows="2" placeholder="任意のメモ"></textarea></label>' +
      '<label class="field-block">ChordTubeのコード進行テキスト（そのまま貼り付け・貼ると自動プレビュー）<textarea id="ctText" rows="9" spellcheck="false" placeholder="イントロ&#10;弱起N.C.&#10;1C　G/B&#10;2Am　F&#10;Aメロ&#10;7G　E7/G#&#10;16F6　Cadd9/E　G"></textarea></label>' +
      '<div class="card-actions"><button class="btn tonal" data-act="ct-parse">解析プレビュー</button><button class="btn primary" data-act="ct-save" id="ctSaveBtn">保存する</button><button class="btn ghost" data-act="ct-clear">入力をクリア</button></div>' +
      '<div id="ctMsg" class="inline-msg hidden" role="status"></div>' +
      '<div id="ctPreview" class="ct-preview hidden"></div>' +
      '</div>' +
      '<div class="card" id="ctJsonCard">' +
      '<h3>3. 統一JSON 書き出し／取り込み</h3>' +
      '<p class="small muted">上のフォームの内容を <code>{ "title", "artist", "chords": [{ "position", "root", "type", "name" }] }</code> 形式（または3項目シンプル形式 <code>{ "title", "artist", "chords": ["C","G","Am","F"] }</code>）に変換します。取得できない項目（アーティスト名など）は推測せず<strong>空文字のまま</strong>、コードの<strong>出現順序を完全保持</strong>します。</p>' +
      '<div class="card-actions">' +
      '<button type="button" class="btn primary sm" data-act="ct-json-export">' + svgIcon('download') + '統一JSON書き出し</button>' +
      '<button type="button" class="btn tonal sm" data-act="ct-json-export-simple">3項目シンプルJSON書き出し</button>' +
      '<button type="button" class="btn ghost sm" data-act="ct-json-copy">' + svgIcon('copy') + 'コピー</button>' +
      '<button type="button" class="btn ghost sm" data-act="ct-json-download">' + svgIcon('download') + 'ファイル保存</button>' +
      '</div>' +
      '<label class="field-block">書き出し結果（統一JSON / 3項目シンプルJSON）<textarea id="ctJsonOut" rows="6" readonly spellcheck="false" placeholder="「統一JSON書き出し」または「3項目シンプルJSON書き出し」を押すと、ここに変換結果が表示されます"></textarea></label>' +
      '<div id="ctJsonPreview" class="ct-json-preview hidden"></div>' +
      '<div class="sdb-subhead"><h4>統一JSONを取り込む（書き出したJSONを戻す・貼り付け）</h4></div>' +
      '<textarea id="ctJsonIn" rows="5" spellcheck="false" aria-label="取り込む統一JSON" placeholder="例: { &quot;title&quot;: &quot;曲名&quot;, &quot;artist&quot;: &quot;&quot;, &quot;chords&quot;: [&quot;C&quot;,&quot;G&quot;,&quot;Am&quot;,&quot;F&quot;] } ／ chords は { position, root, type, name } の配列でも可"></textarea>' +
      '<div class="card-actions"><button type="button" class="btn tonal sm" data-act="ct-json-import">JSON取り込み</button>' +
      '<button type="button" class="btn ghost sm" data-act="ct-json-url">URLから取得を試す（非対応のご案内）</button>' +
      '<button type="button" class="btn ghost sm" data-act="ct-json-clear">JSON欄をクリア</button></div>' +
      '<div id="ctJsonMsg" class="inline-msg hidden" role="alert" data-error-type=""></div>' +
      '<div id="ctJsonImportPreview" class="ct-json-preview hidden"></div>' +
      '</div>';
  }
  function readCTForm() {
    return {
      url: ($('#ctUrl').value || '').trim() || '',
      title: ($('#ctTitle').value || '').trim(),
      artist: ($('#ctArtist').value || '').trim(),
      key: ($('#ctKey').value || '').trim(),
      bpm: ($('#ctBpm').value || '').trim(),
      memo: ($('#ctMemo').value || '').trim(),
      text: $('#ctText').value || ''
    };
  }
  function fillCTForm(d) {
    if (!d) d = {};
    $('#ctUrl').value = d.sourceUrl || d.url || '';
    $('#ctTitle').value = d.title || '';
    $('#ctArtist').value = d.artist || '';
    $('#ctKey').value = d.key || 'C';
    $('#ctBpm').value = d.bpm != null ? d.bpm : '';
    $('#ctMemo').value = d.memo || '';
    $('#ctText').value = d.text || '';
    updateCTLink();
  }
  function updateCTLink() {
    var url = ($('#ctUrl').value || '').trim();
    var link = $('#ctOpenLink');
    if (link) {
      try {
        if (/^https?:\/\//i.test(url)) link.setAttribute('href', url); else link.setAttribute('href', 'https://chordtube.net/');
      } catch (e) {}
    }
    var pl = $('#ctPromptLink');
    if (pl) {
      var txt = CT_PROMPT_BASE;
      var ref = /^https?:\/\/\S+$/i.test(url) ? url : (T.detectChordTubeUrl(url) || '');
      if (ref) txt += '（参考URL: ' + ref + '）';
      try { pl.setAttribute('href', 'prompt:' + txt); } catch (e) {}
    }
  }
  function ctMsg(msg, type) {
    var el = $('#ctMsg'); if (!el) return;
    if (!msg) { el.classList.add('hidden'); el.textContent = ''; return; }
    el.className = 'inline-msg ' + (type || 'info');
    el.textContent = msg;
  }
  function ctHidePreview() {
    var host = $('#ctPreview');
    if (host) { host.classList.add('hidden'); host.innerHTML = ''; }
  }
  function ctHandleUrlOnly(text) {
    var url = T.detectChordTubeUrl(text) || ((String(text || '').trim().match(/^https?:\/\/\S+$/i) || [])[0]) || '';
    if (url && !($('#ctUrl').value || '').trim()) { $('#ctUrl').value = url; updateCTLink(); }
    ctMsg(CT_URL_GUIDE + (url ? '（URLは参考URL欄に登録しました）' : ''), 'info');
    ctHidePreview();
    return null;
  }
  function applyCTMeta(parsed) {
    var m = (parsed && parsed.meta) || {};
    if (m.title && !($('#ctTitle').value || '').trim()) $('#ctTitle').value = m.title;
    if (m.artist && !($('#ctArtist').value || '').trim()) $('#ctArtist').value = m.artist;
    if (m.key && (!($('#ctKey').value || '').trim() || $('#ctKey').value.trim() === 'C')) { if (T.parseKey(m.key)) $('#ctKey').value = m.key; }
    if (m.bpm && !($('#ctBpm').value || '').trim()) $('#ctBpm').value = m.bpm;
  }
  function renderCTPreview(parsed, extraMeta) {
    var host = $('#ctPreview'); if (!host) return;
    host.classList.remove('hidden');
    var html = '<div class="preview-head"><span class="badge est">' + svgIcon('info') + 'ChordTube形式・AI解析推定データ</span><span class="small muted">' + parsed.chordCount + 'コード ・ ' + parsed.barCount + '小節 ・ ' + parsed.sections.length + 'セクション</span></div>';
    if (parsed.modulations && parsed.modulations.length) {
      html += '<div class="badge-row">' + parsed.modulations.map(function (mo) {
        return '<span class="badge soft">転調: ' + escapeHtml(mo.from) + ' → ' + escapeHtml(mo.to) + '</span>';
      }).join('') + '</div>';
    }
    if (parsed.unsupported && parsed.unsupported.length) {
      html += '<div class="inline-msg warning">未対応表記: ' + parsed.unsupported.map(escapeHtml).join(', ') + ' — 元の表記のまま保持しています。これらは自動解析・練習では「未対応表記」として扱われます。</div>';
    }
    if (parsed.warnings && parsed.warnings.length) {
      html += '<details class="warn-details"><summary>解釈しなかった行 ' + parsed.warnings.length + '件</summary><ul>' + parsed.warnings.map(function (w) { return '<li class="tiny muted">' + escapeHtml(w) + '</li>'; }).join('') + '</ul></details>';
    }
    html += '<div class="song-sheet preview-sheet">' + renderSongSheet(parsed) + '</div>';
    host.innerHTML = html;
  }
  var ctAutoTimer = null;
  function scheduleCTAutoPreview() {
    if (ctAutoTimer) clearTimeout(ctAutoTimer);
    ctAutoTimer = setTimeout(function () { ctAutoTimer = null; ctAutoPreview(); }, 220);
  }
  function ctAutoPreview() {
    var text = ($('#ctText') ? $('#ctText').value : '') || '';
    if (!text.trim()) { ctMsg(''); ctHidePreview(); return null; }
    if (T.isUrlOnlyText(text)) return ctHandleUrlOnly(text);
    var parsed = T.parseChordTubeText(text);
    if (!parsed.chordCount) {
      ctMsg('まだコードを解析できません。ChordTubeに表示される「1C　G/B」「Aメロ」「7G　E7/G#」のような行をそのまま貼り付けてください。', 'info');
      ctHidePreview();
      return null;
    }
    applyCTMeta(parsed);
    ctMsg('');
    renderCTPreview(parsed);
    return parsed;
  }
  function ctParsePreview() {
    var f = readCTForm();
    if (!f.text.trim()) { ctMsg('コード進行テキストが空です。ChordTubeのコード進行を貼り付けるか、「サンプルを貼り付け」を押してください。', 'error'); return null; }
    if (T.isUrlOnlyText(f.text)) return ctHandleUrlOnly(f.text);
    var parsed = T.parseChordTubeText(f.text);
    if (!parsed.chordCount) { ctMsg('コードを1つも解析できませんでした。例: 「1C　G/B」「Aメロ」「7G　E7/G#」の形式で貼り付けてください。', 'error'); return null; }
    applyCTMeta(parsed);
    ctMsg('');
    renderCTPreview(parsed);
    return parsed;
  }
  function ctSave() {
    var f = readCTForm();
    if (!f.text.trim()) { ctMsg('保存できません: コード進行テキストが空です。ChordTubeのコード進行を貼り付けてください。', 'error'); return; }
    if (T.isUrlOnlyText(f.text)) { ctHandleUrlOnly(f.text); return; }
    var parsed = T.parseChordTubeText(f.text);
    if (!parsed.chordCount) { ctMsg('保存できません: コードを1つも解析できませんでした。例: 「1C　G/B」「Aメロ」の形式で入力してください。', 'error'); return; }
    var keyStr = f.key || (parsed.meta && parsed.meta.key) || 'C';
    var keyObj = T.parseKey(keyStr);
    if (!keyObj) { ctMsg('保存できません: キー「' + keyStr + '」が不正です。「C」「Am」「F#m」のように入力してください。', 'error'); return; }
    var bpmVal = f.bpm !== '' ? parseInt(f.bpm, 10) : ((parsed.meta && parsed.meta.bpm) || null);
    if (bpmVal != null && (isNaN(bpmVal) || bpmVal < 40 || bpmVal > 300)) { ctMsg('保存できません: BPMは40〜300の数字で入力してください。', 'error'); return; }
    var title = f.title || (parsed.meta && parsed.meta.title) || '無題の楽曲（推定）';
    var artist = f.artist || (parsed.meta && parsed.meta.artist) || '';
    var now = new Date().toISOString();
    var existing = state.ctEditingId ? state.songs.find(function (s) { return s.id === state.ctEditingId; }) : null;
    var song;
    if (existing) {
      song = existing;
      song.title = title; song.artist = artist; song.key = keyObj.display; song.bpm = bpmVal;
      song.timeSig = (parsed.meta && parsed.meta.timeSig) || song.timeSig || '4/4';
      song.sourceUrl = f.url || song.sourceUrl || ''; song.memo = f.memo; song.text = f.text;
      song.updatedAt = now;
    } else {
      song = {
        id: uid('song'), title: title, artist: artist, key: keyObj.display, bpm: bpmVal,
        timeSig: (parsed.meta && parsed.meta.timeSig) || '4/4', sourceUrl: f.url || '',
        source: 'chordtube-paste', estimated: true, badge: 'ChordTube形式・AI解析推定データ',
        memo: f.memo, text: f.text, createdAt: now, updatedAt: now
      };
      state.songs.push(song);
      state.ctEditingId = song.id;
    }
    if (!lsSet(STORAGE.songs, state.songs)) { ctMsg('保存に失敗しました。ストレージの空き容量を確認してください。', 'error'); return; }
    ctMsg('保存しました: 「' + title + '」（楽曲タブで確認・再生・練習できます）', 'success');
    renderCTPreview(parsed);
    var btn = $('#ctSaveBtn'); if (btn) btn.textContent = '変更を保存';
    showToast('楽曲を保存しました', 'success');
  }
  function ctLoadSample() {
    state.ctEditingId = null;
    fillCTForm({ title: D.SAMPLE_SONG.title, artist: D.SAMPLE_SONG.artist, key: D.SAMPLE_SONG.key, bpm: D.SAMPLE_SONG.bpm, sourceUrl: D.SAMPLE_SONG.sourceUrl, memo: D.SAMPLE_SONG.memo, text: D.SAMPLE_SONG.text });
    var btn = $('#ctSaveBtn'); if (btn) btn.textContent = '保存する';
    var parsed = T.parseChordTubeText(D.SAMPLE_SONG.text);
    ctMsg('ChordTube形式・AI解析推定データのサンプルを読み込みました。内容を確認して保存できます。', 'info');
    renderCTPreview(parsed);
  }
  function loadSongIntoEditor(song) {
    if (!song) return;
    state.ctEditingId = song.id;
    state.songsTab = 'chordtube';
    renderSongs();
    fillCTForm(song);
    var btn = $('#ctSaveBtn'); if (btn) btn.textContent = '変更を保存';
    ctMsg('「' + song.title + '」を編集中です。修正して「変更を保存」を押してください。', 'info');
    renderCTPreview(T.parseChordTubeText(song.text), {});
  }

  /* ------------------------------------- ChordTube paste -> unified JSON */
  function ctJsonClearMsg() {
    var el = $('#ctJsonMsg'); if (!el) return;
    el.className = 'inline-msg hidden'; el.textContent = ''; el.setAttribute('data-error-type', '');
  }
  function ctJsonShowError(res) {
    var el = $('#ctJsonMsg'); if (!el) return;
    el.className = 'inline-msg error ct-json-error';
    el.setAttribute('data-error-type', res.errorType || 'unknown');
    el.textContent = '【' + (res.errorLabel || 'エラー') + '】' + (res.detail || res.message || '');
  }
  function ctJsonShowOk(text) {
    var el = $('#ctJsonMsg'); if (!el) return;
    el.className = 'inline-msg success';
    el.setAttribute('data-error-type', '');
    el.textContent = text;
  }
  function ctJsonPreviewHtml(song, droppedCount, withSave) {
    return '<div class="preview-head"><span class="badge tonal">' + svgIcon('check') + '変換・取込プレビュー</span><span class="small muted">' + song.chords.length + 'コード' + (droppedCount ? ' ・ 未対応 ' + droppedCount + '件を除外' : '') + '</span></div>' +
      '<p class="small"><strong>' + escapeHtml(song.title) + '</strong> / ' + escapeHtml(song.artist || 'アーティスト未指定（空文字のまま）') + '</p>' +
      '<div class="sdb-progress-row">' + song.chords.map(function (c, i) { return '<span class="chord-pill sdb-step-pill"><small>#' + (i + 1) + '</small><span class="sdb-chord-txt">' + renderColoredChord(c) + '</span></span>'; }).join('') + '</div>' +
      (withSave ? '<div class="card-actions"><button type="button" class="btn primary sm" data-act="ct-json-save-db">楽曲DBに保存</button></div>' : '');
  }
  function ctJsonExport(kind) {
    var f = readCTForm();
    var res = SDB.convertChordTubeInput({ title: f.title, artist: f.artist, text: f.text, url: f.url });
    var out = $('#ctJsonOut');
    var pv = $('#ctJsonPreview');
    if (!res.ok) {
      if (out) out.value = '';
      state.ctJsonLast = null;
      if (pv) { pv.classList.add('hidden'); pv.innerHTML = ''; }
      ctJsonShowError(res);
      return;
    }
    var data = kind === 'simple' ? res.simple : res.unified;
    if (out) out.value = JSON.stringify(data, null, 2);
    state.ctJsonLast = { kind: kind, data: data, song: res.song };
    ctJsonShowOk((kind === 'simple' ? '3項目シンプルJSON' : '統一JSON') + 'を書き出しました（' + res.song.chords.length + 'コード・出現順序を保持）。');
    if (pv) { pv.classList.remove('hidden'); pv.innerHTML = ctJsonPreviewHtml(res.song, 0, false); }
  }
  function ctJsonImport() {
    var ta = $('#ctJsonIn');
    var res = SDB.parseJsonInput(ta ? ta.value : '');
    var ipv = $('#ctJsonImportPreview');
    if (!res.ok) {
      state.ctJsonImport = null;
      if (ipv) { ipv.classList.add('hidden'); ipv.innerHTML = ''; }
      ctJsonShowError(res);
      return;
    }
    state.ctJsonImport = res.song;
    var tEl = $('#ctTitle'), aEl = $('#ctArtist');
    if (tEl) tEl.value = res.song.title;
    if (aEl) aEl.value = res.song.artist;
    ctJsonShowOk('JSONを取り込みました：「' + res.song.title + '」（' + res.song.chords.length + 'コード' + (res.droppedCount ? '・未対応 ' + res.droppedCount + '件除外' : '') + '）。');
    if (ipv) { ipv.classList.remove('hidden'); ipv.innerHTML = ctJsonPreviewHtml(res.song, res.droppedCount, true); }
  }
  function ctJsonSaveDb() {
    var song = state.ctJsonImport;
    if (!song) return;
    var res = addLocalSongRecord({
      title: song.title, artist: song.artist, chords: song.chords,
      source: 'ChordTubeパネル→統一JSON取込（ローカル）', license: 'ローカル（ユーザー取込）',
      licenseNote: 'ユーザーがChordTube連携パネルから取り込んだ統一JSONを楽曲DBに保存したデータです。'
    });
    var el = $('#ctJsonMsg');
    if (!res.ok) {
      if (el) { el.className = 'inline-msg ' + (res.duplicate ? 'warning' : 'error'); el.setAttribute('data-error-type', res.duplicate ? 'duplicate' : 'save_error'); el.textContent = res.message; }
      return;
    }
    ctJsonShowOk('楽曲DBに保存しました：「' + res.song.title + '」（' + res.song.chords.length + 'コード）');
    state.ctJsonImport = null;
    var ipv = $('#ctJsonImportPreview'); if (ipv) { ipv.classList.add('hidden'); ipv.innerHTML = ''; }
    showToast('楽曲DBに保存しました', 'success', res.song.title);
  }
  function ctJsonClear() {
    var i = $('#ctJsonIn'), o = $('#ctJsonOut'), p = $('#ctJsonPreview'), ip = $('#ctJsonImportPreview');
    if (i) i.value = '';
    if (o) o.value = '';
    if (p) { p.classList.add('hidden'); p.innerHTML = ''; }
    if (ip) { ip.classList.add('hidden'); ip.innerHTML = ''; }
    state.ctJsonLast = null; state.ctJsonImport = null;
    ctJsonClearMsg();
  }

  /* ============================================================ PRACTICE */
  function getModeCfg(mode) { return state.modeCfg[mode]; }
  function getModeCustomSec(mode) { var c = state.modeCfg[mode]; return (c.customSec != null && c.customSec > 0) ? c.customSec : state.settings.customSec; }
  function timeLimitSecOf(cfg, mode) {
    if (!cfg || cfg.timeLimit === 'none' || cfg.timeLimit == null) return null;
    if (cfg.timeLimit === 'custom') {
      var s = (cfg.customSec != null && cfg.customSec > 0) ? cfg.customSec : state.settings.customSec;
      return clamp(Number(s) || 7, 1, 300);
    }
    return Number(cfg.timeLimit) || null;
  }
  function saveModeCfg(mode) { lsSet(STORAGE.mode(mode), state.modeCfg[mode]); }
  function updateModeCfg(mode, field, value, rerender) {
    state.modeCfg[mode][field] = value;
    saveModeCfg(mode);
    if (rerender !== false) renderPracticeSetup();
  }
  function poolByRange(range) {
    if (range === '1') return D.CHORDS.filter(function (c) { return c.difficulty === 1; });
    if (range === '12') return D.CHORDS.filter(function (c) { return c.difficulty <= 2; });
    return D.CHORDS.slice();
  }
  function chordWeight(canonical) {
    var st = state.stats[canonical];
    var w = 1;
    if (isWeak(canonical)) w *= 5;
    if (st && st.n) {
      var m = computeMasteryScore(st) / 100;
      w *= (1 + 2.2 * (1 - m));
      if (st.due && st.due <= Date.now()) w *= 1.8;
      if (statusOf(st) === 'mastered') w *= 0.4;
    }
    return w;
  }
  function pickWeightedChord(pool, useWeak) {
    if (!pool.length) return null;
    if (!useWeak) return pool[Math.floor(Math.random() * pool.length)];
    var total = 0;
    pool.forEach(function (c) { total += chordWeight(c.id); });
    var r = Math.random() * total;
    for (var i = 0; i < pool.length; i++) {
      r -= chordWeight(pool[i].id);
      if (r <= 0) return pool[i];
    }
    return pool[pool.length - 1];
  }
  function parseCount(v) { return v === 'inf' || v === 0 || v === '0' ? Infinity : (Number(v) || 10); }

  function renderPracticeSetup() {
    var host = $('#practiceSetup');
    if (!host) return;
    host.classList.remove('hidden');
    $('#practiceSession').classList.add('hidden');
    $('#practiceSummary').classList.add('hidden');
    var mode = state.practice.mode || 'practice';
    var cfg = getModeCfg(mode);
    var html = '<div class="card setup-head">' +
      '<p class="eyebrow">PRACTICE</p><h2>練習メニュー</h2>' +
      '<p class="muted small">コードを見た瞬間に、指が動くまで。モードごとの設定（制限時間など）は独立して保存されます。</p>' +
      '<div class="mode-tabs" role="tablist" aria-label="練習モード">' +
      MODE_META.map(function (m) {
        return '<button type="button" class="mode-tab' + (mode === m.id ? ' active' : '') + '" data-act="pr-mode" data-mode="' + m.id + '" role="tab" aria-selected="' + (mode === m.id) + '"><span class="mode-title">' + m.label + '</span><span class="mode-desc">' + m.desc + '</span></button>';
      }).join('') + '</div></div>';

    html += '<div class="card setup-body">';
    if (mode === 'practice') {
      html += setupTimeChips('practice', cfg);
      html += setupCountChips('practice', cfg);
      html += '<div class="setup-field"><span class="setup-label">出題タイプ</span><div class="chip-wrap">' +
        [['single', '単独コード'], ['change', 'コードチェンジ'], ['random', 'ランダム'], ['song', '楽曲進行']].map(function (o) {
          return chipBtn(o[0], o[1], 'cfg-set', 'practice', 'source', cfg.source === o[0]);
        }).join('') + '</div></div>';
      if (cfg.source === 'change') {
        html += '<div class="setup-field"><label class="setup-label" for="cfgProgSel">使用する進行</label><select id="cfgProgSel" data-cfg-select data-mode="practice" data-field="progressionId">' +
          getAllProgressions().map(function (p) { return '<option value="' + escapeAttr(p.id) + '"' + (cfg.progressionId === p.id ? ' selected' : '') + '>' + escapeHtml(p.name) + '（' + escapeHtml(p.key || 'C') + '）</option>'; }).join('') + '</select></div>';
      } else if (cfg.source === 'song') {
        html += '<div class="setup-field"><label class="setup-label" for="cfgSongSel">使用する楽曲</label><select id="cfgSongSel" data-cfg-select data-mode="practice" data-field="songId">' +
          getAllSongs().map(function (s) { return '<option value="' + escapeAttr(s.id) + '"' + (cfg.songId === s.id ? ' selected' : '') + '>' + escapeHtml(s.title) + '（' + escapeHtml(s.key || '—') + '）</option>'; }).join('') + '</select></div>';
      } else {
        html += '<div class="setup-field"><span class="setup-label">難易度・範囲</span><div class="chip-wrap">' +
          RANGE_OPTIONS.map(function (o) { return chipBtn(o.v, o.l, 'cfg-set', 'practice', 'range', cfg.range === o.v); }).join('') + '</div></div>';
      }
      html += '<div class="setup-field"><span class="setup-label">回答方式</span><div class="chip-wrap">' +
        chipBtn('self', '自己判定', 'cfg-set', 'practice', 'answerStyle', cfg.answerStyle === 'self') +
        chipBtn('notes', '構成音タップ', 'cfg-set', 'practice', 'answerStyle', cfg.answerStyle === 'notes') + '</div></div>';
      if (cfg.source !== 'song') {
        html += '<div class="setup-field"><button type="button" class="switch-row' + (cfg.weakFirst ? ' on' : '') + '" data-act="cfg-toggle" data-mode="practice" data-field="weakFirst" aria-pressed="' + (!!cfg.weakFirst) + '"><span class="switch" aria-hidden="true"></span><span><strong>苦手優先</strong><small class="muted">苦手コード・復習時期のコードを出題頻度UP（得意なコードは徐々に抑制）</small></span></button></div>';
      }
      if (cfg.source === 'change' || cfg.source === 'song') {
        html += '<p class="small muted">コードチェンジ／楽曲練習では、下のガイドプレイヤーで再生・一時停止・リピート・練習速度・BPM・メトロノームを操作できます。次のコードは常に事前表示されます。</p>';
      }
    } else if (mode === 'theory') {
      html += '<div class="setup-field"><span class="setup-label">問題タイプ</span><div class="chip-wrap">' +
        chipBtn('notes', '構成音クイズ', 'cfg-set', 'theory', 'questionType', cfg.questionType === 'notes') +
        chipBtn('function', '機能・ディグリークイズ', 'cfg-set', 'theory', 'questionType', cfg.questionType === 'function') +
        chipBtn('both', '両方ランダム', 'cfg-set', 'theory', 'questionType', cfg.questionType === 'both') + '</div></div>';
      html += '<div class="setup-field"><label class="setup-label" for="cfgTheoryKey">キー（機能・ディグリー分析の基準）</label><select id="cfgTheoryKey" data-cfg-select data-mode="theory" data-field="key">' +
        KEY_OPTIONS.map(function (k) { return '<option value="' + k + '"' + (cfg.key === k ? ' selected' : '') + '>' + k + (k.indexOf('m') === 1 ? ' マイナー' : ' メジャー') + '</option>'; }).join('') + '</select></div>';
      html += '<div class="setup-field"><span class="setup-label">難易度・範囲</span><div class="chip-wrap">' + RANGE_OPTIONS.map(function (o) { return chipBtn(o.v, o.l, 'cfg-set', 'theory', 'range', cfg.range === o.v); }).join('') + '</div></div>';
      html += setupCountChips('theory', cfg);
      html += setupTimeChips('theory', cfg);
    } else {
      html += '<div class="setup-field"><label class="setup-label" for="cfgMixSource">使用する進行・楽曲</label><select id="cfgMixSource" data-cfg-select data-mode="mix" data-field="sourceId">' +
        getAllProgressions().map(function (p) { return '<option value="prog:' + escapeAttr(p.id) + '"' + (cfg.sourceId === 'prog:' + p.id ? ' selected' : '') + '>' + escapeHtml(p.name) + '（' + escapeHtml(p.key || 'C') + '）</option>'; }).join('') +
        getAllSongs().map(function (s) { return '<option value="song:' + escapeAttr(s.id) + '"' + (cfg.sourceId === 'song:' + s.id ? ' selected' : '') + '>' + escapeHtml(s.title) + '（' + escapeHtml(s.key || '—') + '）</option>'; }).join('') + '</select></div>';
      html += '<p class="small muted">流れ: ①進行確認（再生・メトロノーム・BPM） → ②各コードの構成音 → ③理論上の役割 → ④実際に演奏 → 何度も反復。</p>';
      html += setupTimeChips('mix', cfg);
    }
    html += '</div>';
    html += '<div class="setup-foot"><p class="tiny muted">使用楽器: ' + instLabel() + '（設定で変更）・マイク判定: 将来対応予定（未実装）</p>' +
      '<button class="btn primary lg block" data-act="start-practice">' + svgIcon('play') + '練習をスタート</button></div>';
    if (mode === 'theory') {
      html += '<details class="card theory-topics"><summary>' + svgIcon('book') + '理論の早見表（' + D.THEORY_TOPICS.length + '項目）</summary><div class="topics-list">' +
        D.THEORY_TOPICS.map(function (t) { return '<div class="topic"><strong>' + escapeHtml(t.title) + '</strong><p class="small muted">' + escapeHtml(t.body) + '</p></div>'; }).join('') + '</div></details>';
    }
    host.innerHTML = html;
  }
  function chipBtn(value, label, act, mode, field, active) {
    return '<button type="button" class="chip' + (active ? ' active' : '') + '" data-act="' + act + '" data-mode="' + mode + '" data-field="' + field + '" data-value="' + escapeAttr(value) + '" aria-pressed="' + (!!active) + '">' + escapeHtml(label) + '</button>';
  }
  function setupTimeChips(mode, cfg) {
    var cur = cfg.timeLimit || 'none';
    var html = '<div class="setup-field"><span class="setup-label">制限時間</span><div class="chip-wrap" role="group" aria-label="制限時間">' +
      TIME_OPTIONS.map(function (o) { return chipBtn(o.v, o.l, 'cfg-set', mode, 'timeLimit', cur === o.v); }).join('') + '</div>';
    if (cur === 'custom') {
      var cs = getModeCustomSec(mode);
      html += '<div class="custom-sec-row"><label class="small muted">カスタム秒数 <input type="number" class="num-input" min="1" max="300" step="1" data-cfg-input data-mode="' + mode + '" data-field="customSec" value="' + cs + '" inputmode="numeric"> 秒（1〜300）</label></div>';
    }
    html += '<p class="tiny muted">制限時間ありでは、コード表示から回答までの時間を計測します。なしでは落ち着いて確認できます。</p></div>';
    return html;
  }
  function setupCountChips(mode, cfg) {
    var cur = String(cfg.count == null ? 10 : cfg.count);
    return '<div class="setup-field"><span class="setup-label">出題数</span><div class="chip-wrap" role="group" aria-label="出題数">' +
      COUNT_OPTIONS.map(function (o) { return chipBtn(o.v, o.l, 'cfg-set', mode, 'count', cur === o.v); }).join('') + '</div></div>';
  }

  /* --------------------------------------------------- session creation */
  function playableEvents(events) {
    return (events || []).filter(function (ev) { return ev && ev.parsed && ev.parsed.supported && !ev.isNoChord; });
  }
  function buildPracticeQuestions(cfg, mode, opts) {
    opts = opts || {};
    var flow = mode; // practice | theory | mix
    var limitSec = timeLimitSecOf(cfg, mode);
    var session = {
      flow: flow, cfg: cfg, limitSec: limitSec, modeLabel: MODE_META.find(function (m) { return m.id === mode; }).label,
      answers: [], streak: 0, bestStreak: 0, startedAt: performance.now(),
      index: 0, total: 10, countInf: false, questions: [], currentQuestion: null,
      answered: false, qStart: 0, timerId: null, nextTimer: null,
      hintKeys: !!state.settings.hintKeyboard, hintFret: !!state.settings.hintFretboard,
      mcSelection: new Set(), source: cfg.source, guideEvents: null, guideCycle: 0,
      mix: null, isChange: false, progressionName: '', pool: null
    };
    if (flow === 'practice') {
      session.total = parseCount(cfg.count);
      session.countInf = session.total === Infinity;
      if (!opts.poolOverride && (cfg.source === 'change' || cfg.source === 'song')) {
        var events = [], name = '', key = 'C', bpm = cfg.bpm || 100;
        if (cfg.source === 'change') {
          var prog = findProgression(cfg.progressionId) || D.PROGRESSIONS[0];
          if (!prog) return null;
          events = playableEvents(progressionEvents(prog).events);
          name = prog.name; key = prog.key || 'C'; bpm = cfg.bpm || prog.bpm || 100;
        } else {
          var song = findSong(cfg.songId) || D.SAMPLE_SONG;
          if (!song) return null;
          events = playableEvents(songEvents(song).events);
          name = song.title; key = song.key || 'C'; bpm = cfg.bpm || song.bpm || 100;
        }
        if (!events.length) return null;
        session.isChange = true; session.progressionName = name; session.progressionKey = key; session.progressionBpm = bpm;
        session.guideEvents = events; session.guideCycle = events.length;
        session.events = events;
        var list = [];
        var n = session.countInf ? Math.max(events.length, 8) : session.total;
        for (var i = 0; i < n; i++) {
          var ev = events[i % events.length];
          var nextEv = events[(i + 1) % events.length];
          list.push({
            type: 'practice', display: ev.display, parsed: ev.parsed,
            context: { progressionName: name, section: ev.section || '', bar: ev.bar, measure: ev.measure, eventIndex: i % events.length },
            eventIndex: i % events.length, nextDisplay: nextEv ? nextEv.display : '—'
          });
        }
        session.questions = list; session.total = session.countInf ? Infinity : session.total; session.baseTotal = list.length;
      } else if (opts.poolOverride) {
        var pool0 = opts.poolOverride;
        session.pool = pool0;
        var n2 = session.countInf ? 8 : session.total;
        var used = [];
        for (var j = 0; j < n2; j++) {
          var c = pickWeightedChord(pool0, cfg.weakFirst) || pool0[0];
          var pobj = T.parseChord(c.symbol || c.display || c);
          var nextC = pickWeightedChord(pool0, cfg.weakFirst);
          list = list || [];
          list.push({ type: 'practice', display: pobj.display, parsed: pobj, context: { sourceLabel: opts.label || '集中練習' }, nextDisplay: nextC ? (nextC.symbol || nextC.display || nextC) : '—' });
        }
        session.questions = list; session.total = session.countInf ? Infinity : list.length;
      } else {
        var pool = poolByRange(cfg.range);
        session.pool = pool;
        var n3 = session.countInf ? 8 : session.total;
        var qlist = [];
        for (var k = 0; k < n3; k++) {
          var ck = pickWeightedChord(pool, cfg.weakFirst) || pool[0];
          var pk = T.parseChord(ck.symbol);
          var nk = pickWeightedChord(pool, cfg.weakFirst) || ck;
          qlist.push({ type: 'practice', display: pk.display, parsed: pk, context: { sourceLabel: cfg.source === 'single' ? '単独コード' : 'ランダム' }, nextDisplay: nk.symbol || nk.display || '—' });
        }
        session.questions = qlist; session.total = session.countInf ? Infinity : qlist.length;
      }
    } else if (flow === 'theory') {
      session.total = parseCount(cfg.count); session.countInf = session.total === Infinity;
      var nTheory = session.countInf ? 8 : session.total;
      var qList2 = [];
      for (var t = 0; t < nTheory; t++) {
        var qt = cfg.questionType === 'both' ? (t % 2 === 0 ? 'notes' : 'function') : cfg.questionType;
        qList2.push(buildTheoryQuestion(qt, cfg, session));
      }
      session.questions = qList2; session.total = session.countInf ? Infinity : qList2.length;
    } else if (flow === 'mix') {
      var srcId = cfg.sourceId || 'prog:prog-basic';
      var srcKind = srcId.indexOf('song:') === 0 ? 'song' : 'prog';
      var srcObj = srcKind === 'song' ? findSong(srcId.slice(5)) : findProgression(srcId.slice(5));
      if (!srcObj) { srcObj = D.PROGRESSIONS[0]; srcKind = 'prog'; }
      var mixEvents = playableEvents(srcKind === 'song' ? songEvents(srcObj).events : progressionEvents(srcObj).events);
      if (!mixEvents.length) return null;
      session.mix = {
        events: mixEvents, chordIdx: 0, stage: 'confirm', round: 1,
        name: srcObj.name || srcObj.title || '進行', key: srcObj.key || 'C',
        bpm: cfg.bpm || srcObj.bpm || 100, beatsPerBar: 4, srcKind: srcKind, srcId: srcId
      };
      session.guideEvents = mixEvents;
      session.total = mixEvents.length; session.countInf = false;
    }
    return session;
  }
  function buildTheoryQuestion(qt, cfg, session) {
    var key = cfg.key || 'C';
    var parsed;
    if (qt === 'function') {
      var keyObj = T.parseKey(key) || T.parseKey('C');
      var dia = T.diatonicChords(key).chords;
      var candidates = [];
      dia.forEach(function (d) { candidates.push(d.triad.display); candidates.push(d.seventh); });
      // add a few common non-diatonic chords sometimes
      var extras = keyObj.mode === 'major' ? ['E7', 'A7', 'D7', 'Bdim', 'Fm', 'Bb', 'C7'] : ['G7', 'D7', 'E7', 'F#m7b5', 'Bb', 'Dm6'];
      extras.forEach(function (e) { candidates.push(e); });
      var pick = candidates[Math.floor(Math.random() * candidates.length)];
      parsed = T.parseChord(pick);
      var analysis = T.analyzeChord(parsed, key);
      var correct = degreeOptionLabel(analysis);
      var poolOpts = ANALYSIS_POOL_ROMANS.filter(function (o) { return o !== correct; });
      // ensure the exact correct's family forms present
      var opts = shuffle(poolOpts).slice(0, 3);
      opts.push(correct);
      opts = shuffle(opts);
      return { type: 'function', display: parsed.display, parsed: parsed, key: key, analysis: analysis, correct: correct, options: opts, nextDisplay: '—' };
    }
    var pool = poolByRange(cfg.range || 'all');
    var c = pickWeightedChord(pool, cfg.weakFirst) || pool[0];
    parsed = T.parseChord(c.symbol);
    var keyName = cfg.key || 'C';
    var analysis2 = T.analyzeChord(parsed, keyName);
    return { type: 'notes', display: parsed.display, parsed: parsed, key: keyName, analysis: analysis2, nextDisplay: '—' };
  }
  function degreeOptionLabel(a) {
    if (a.isNoChord) return 'N.C.（コードなし）';
    if (!a.supported) return '未対応表記';
    if (a.category === 'secondary-dominant') return a.roman;
    if (a.category === 'borrowed') return '借用和音（' + String(a.roman).split('/')[0] + '）';
    if (a.category === 'diatonic') return a.roman;
    return 'スケール外';
  }

  function startPracticeSession(mode, overrideCfg, opts) {
    opts = opts || {};
    var cfg = Object.assign({}, getModeCfg(mode), overrideCfg || {});
    if (mode === 'practice' && cfg.count === 'inf') cfg.count = 'inf';
    var session;
    if (opts.focusPool) {
      session = buildPracticeQuestions(cfg, 'practice', { poolOverride: opts.focusPool, label: opts.label || '集中練習' });
    } else {
      session = buildPracticeQuestions(cfg, mode, {});
    }
    if (!session) { showToast('練習を開始できませんでした', 'error', '出題するコードや進行が見つかりません。設定を確認してください。'); return; }
    stopAllAudio();
    if (state.guide.practice) { state.guide.practice.stop(true); }
    state.practice.session = session;
    state.practice.mode = mode;
    state.practice.summary = null;
    state.practice.hintKeys = !!state.settings.hintKeyboard;
    state.practice.hintFret = !!state.settings.hintFretboard;
    if (state.tab !== 'practice') {
      state.tab = 'practice';
      try { sessionStorage.setItem('cds:tab', 'practice'); } catch (e) {}
      $$('.screen').forEach(function (el) { el.classList.toggle('hidden', el.dataset.screen !== 'practice'); });
      $$('.nav-btn').forEach(function (b) { var on = b.dataset.tab === 'practice'; b.classList.toggle('active', on); b.setAttribute('aria-current', on ? 'page' : 'false'); });
      $('#screenTitle').textContent = TAB_META.practice[0]; $('#screenSubtitle').textContent = TAB_META.practice[1];
    }
    $('#practiceSetup').classList.add('hidden');
    $('#practiceSummary').classList.add('hidden');
    $('#practiceSession').classList.remove('hidden');
    var gp = ensureGuide('practice', $('#practiceGuide'));
    $('#practiceGuide').classList.add('hidden');
    gp.stop(true);
    if (session.mix) {
      setupPracticeGuide(session, session.mix.events, session.mix.name, session.mix.key, session.mix.bpm, session.mix.beatsPerBar);
    } else if (session.isChange) {
      setupPracticeGuide(session, session.guideEvents, session.progressionName, session.progressionKey, session.progressionBpm, 4);
    }
    renderCurrentQuestion();
  }
  function setupPracticeGuide(session, events, title, key, bpm, beatsPerBar) {
    var gp = ensureGuide('practice', $('#practiceGuide'));
    var cfg = session.cfg;
    gp.load(events, {
      title: title, key: key, bpm: cfg.bpm || bpm || 100, beatsPerBar: beatsPerBar || 4,
      repeat: !!cfg.repeat, metronome: cfg.metronome != null ? !!cfg.metronome : false, speed: cfg.bpmRate || 1,
      onOptionsChange: function (o) {
        cfg.bpm = o.bpm; cfg.bpmRate = o.speed; cfg.repeat = o.repeat; cfg.metronome = o.metronome;
        var m = session.flow === 'mix' ? 'mix' : 'practice';
        state.modeCfg[m].bpm = o.bpm; state.modeCfg[m].bpmRate = o.speed; state.modeCfg[m].repeat = o.repeat; state.modeCfg[m].metronome = o.metronome;
        saveModeCfg(m);
      },
      onIndexChange: function (idx) { syncPracticeFromGuide(session, idx); }
    });
  }
  function syncPracticeFromGuide(session, idx) {
    if (!session || state.practice.session !== session) return;
    if (session.flow === 'practice' && session.isChange) {
      if (session.answered) return;
      var q = session.currentQuestion;
      if (!q || q.eventIndex == null) return;
      var cycleLen = session.guideEvents.length;
      var base = Math.floor(session.index / cycleLen) * cycleLen;
      var target = base + idx;
      if (target !== session.index && target < session.questions.length) {
        session.index = target;
        renderCurrentQuestion();
      }
    } else if (session.flow === 'mix') {
      var mx = session.mix;
      if (mx && (mx.stage === 'confirm' || mx.stage === 'play')) {
        // highlight only when the question is on the same chord; don't disrupt quizzes
      }
    }
  }

  /* --------------------------------------------------- render current Q */
  function renderCurrentQuestion() {
    var s = state.practice.session;
    if (!s) return;
    clearTimeout(s.nextTimer); s.nextTimer = null;
    clearInterval(s.timerId); s.timerId = null;
    s.answered = false; s.mcSelection = new Set();
    hideFeedback(); resetExplain(false);
    $('#prNextBtn').classList.add('hidden');
    var q;
    if (s.flow === 'mix') {
      if (s.mix.stage === 'roundDone') {
        renderMixRoundDone(s);
        return;
      }
      if (s.mix.stage === 'confirm') {
        renderMixConfirm(s);
        return;
      }
      q = buildMixStageQuestion(s);
      s.currentQuestion = q;
    } else {
      if (!s.questions[s.index]) {
        if (s.countInf) {
          // extend infinite session
          if (s.flow === 'theory') s.questions.push(buildTheoryQuestion(s.cfg.questionType === 'both' ? (s.index % 2 === 0 ? 'notes' : 'function') : s.cfg.questionType, s.cfg, s));
          else if (s.isChange) {
            var ev = s.guideEvents[s.index % s.guideEvents.length];
            var nextEv = s.guideEvents[(s.index + 1) % s.guideEvents.length];
            s.questions.push({ type: 'practice', display: ev.display, parsed: ev.parsed, context: { progressionName: s.progressionName, section: ev.section || '', bar: ev.bar, measure: ev.measure, eventIndex: s.index % s.guideEvents.length }, eventIndex: s.index % s.guideEvents.length, nextDisplay: nextEv.display });
          } else {
            var pool = s.pool || poolByRange(s.cfg.range);
            var c = pickWeightedChord(pool, s.cfg.weakFirst) || pool[0];
            var cn = pickWeightedChord(pool, s.cfg.weakFirst);
            s.questions.push({ type: 'practice', display: c.symbol, parsed: T.parseChord(c.symbol), context: { sourceLabel: s.source === 'single' ? '単独コード' : 'ランダム' }, nextDisplay: cn.symbol });
          }
        } else {
          finishSession(); return;
        }
      }
      q = s.questions[s.index];
      s.currentQuestion = q;
    }
    renderQuestionUI(s, q);
  }
  function buildMixStageQuestion(s) {
    var mx = s.mix;
    var ev = mx.events[mx.chordIdx];
    var next = mx.events[mx.chordIdx + 1];
    var base = { display: ev.display, parsed: ev.parsed, key: mx.key, eventIndex: mx.chordIdx, nextDisplay: next ? next.display : '—', mixStage: mx.stage };
    if (mx.stage === 'notes') return Object.assign({ type: 'notes' }, base);
    if (mx.stage === 'theory') {
      var analysis = T.analyzeChord(ev.parsed, mx.key);
      var correct = degreeOptionLabel(analysis);
      var poolOpts = ANALYSIS_POOL_ROMANS.filter(function (o) { return o !== correct; });
      var opts = shuffle(poolOpts).slice(0, 3); opts.push(correct); opts = shuffle(opts);
      return Object.assign({ type: 'function', analysis: analysis, correct: correct, options: opts }, base);
    }
    return Object.assign({ type: 'practice' }, base);
  }
  function renderMixConfirm(s) {
    var mx = s.mix;
    s.currentQuestion = null;
    s.answered = false;
    var gp = state.guide.practice;
    $('#practiceGuide').classList.remove('hidden');
    if (gp) gp.highlight(0);
    $('#prContext').textContent = 'ミックスモード ・ 周回 ' + mx.round + ' ・ 進行確認';
    $('#prChord').textContent = mx.name;
    $('#prChord').classList.add('is-title');
    $('#prPrompt').textContent = 'コード進行を確認して、音を聴いてみましょう。';
    $('#prHints').classList.add('hidden');
    $('#prHintToggles').classList.add('hidden');
    $('#prAnswerArea').innerHTML = '<div class="mix-overview">' + mx.events.map(function (ev, i) {
      var a = T.analyzeChord(ev.parsed, mx.key);
      return '<span class="mix-chord"><strong>' + renderColoredChord(ev.display) + '</strong><small>' + escapeHtml(a.diatonic ? a.roman : a.categoryLabel) + '</small></span>' + (i < mx.events.length - 1 ? '<span class="arrow">→</span>' : '');
    }).join('') + '</div><button class="btn primary" data-act="mix-continue">構成音へ進む</button>';
    $('#prNext').innerHTML = mx.events[0] ? renderColoredChord(mx.events[0].display) : '—';
    $('#prTimerLabel').textContent = '進行確認中（タイマーなし）';
    $('#prElapsed').textContent = '0.00s';
    $('#prTimerFill').style.transform = 'scaleX(1)';
    $('#prTimerFill').classList.remove('warn');
    $('#prModeChip').textContent = 'ミックス';
    $('#prProgress').textContent = '進行確認 ・ 周回 ' + mx.round;
    renderMixSteps(-1);
    $('#prInstLabel').textContent = instLabel();
    if (s.flow === 'mix' && state.guide.practice && !state.guide.practice.isPlaying()) {
      // make sure guide is loaded with current config when confirm starts
    }
  }
  function renderMixRoundDone(s) {
    var mx = s.mix;
    s.currentQuestion = null;
    s.answered = false;
    $('#prContext').textContent = 'ミックスモード ・ 周回 ' + mx.round + ' 完了';
    $('#prChord').textContent = '周回完了';
    $('#prChord').classList.add('is-title');
    $('#prPrompt').textContent = '1周分の確認・構成音・理論・演奏が終わりました。反復して定着させましょう。';
    $('#prHints').classList.add('hidden');
    $('#prHintToggles').classList.add('hidden');
    $('#prAnswerArea').innerHTML = '<div class="mix-done-actions"><button class="btn primary" data-act="mix-repeat">' + svgIcon('repeat') + 'もう一周（反復）</button><button class="btn tonal" data-act="mix-finish">練習結果を見る</button></div>';
    $('#prNext').textContent = '—';
    $('#prNextBtn').classList.add('hidden');
    $('#prTimerLabel').textContent = '周回完了';
    $('#prElapsed').textContent = '—';
    $('#prTimerFill').style.transform = 'scaleX(1)';
    renderMixSteps(4);
    $('#prProgress').textContent = '周回 ' + mx.round + ' 完了';
    if (state.guide.practice) { state.guide.practice.pause(true); $('#practiceGuide').classList.add('hidden'); }
  }
  function renderMixSteps(active) {
    var host = $('#prMixSteps');
    if (!host || !state.practice.session || state.practice.session.flow !== 'mix') { host.classList.add('hidden'); return; }
    host.classList.remove('hidden');
    var steps = ['進行確認', '構成音', '理論役割', '演奏'];
    host.innerHTML = steps.map(function (label, i) {
      return '<div class="mix-step' + (active === i ? ' active' : '') + (active > i || active === 4 ? ' done' : '') + '"><span class="ms-num">' + (i + 1) + '</span><span class="ms-label">' + label + '</span></div>' + (i < steps.length - 1 ? '<span class="ms-line"></span>' : '');
    }).join('');
  }
  function renderQuestionUI(s, q) {
    var parsed = q.parsed;
    var key = q.key || s.cfg.key || (s.mix && s.mix.key) || 'C';
    // header
    $('#prModeChip').textContent = MODE_META.find(function (m) { return m.id === s.flow; }).label || s.flow;
    if (s.flow === 'mix') $('#prModeChip').textContent = 'ミックス';
    var progText = '';
    if (s.flow === 'mix') {
      progText = 'コード ' + (s.mix.chordIdx + 1) + '/' + s.mix.events.length + ' ・ 周回 ' + s.mix.round;
      renderMixSteps(['notes', 'theory', 'play'].indexOf(s.mix.stage));
      $('#prMixSteps').classList.remove('hidden');
    } else {
      $('#prMixSteps').classList.add('hidden');
      progText = (s.countInf ? (s.index + 1) + '問目（連続）' : (s.index + 1) + ' / ' + s.questions.length);
    }
    $('#prProgress').textContent = progText;
    $('#prStreak').textContent = String(s.streak);
    // context
    var ctxParts = [];
    if (q.context) {
      if (q.context.progressionName) ctxParts.push(q.context.progressionName);
      if (q.context.section) ctxParts.push(q.context.section);
      if (q.context.measure != null) ctxParts.push(q.context.measure + '小節目');
      if (q.context.sourceLabel) ctxParts.push(q.context.sourceLabel);
    }
    if (s.flow === 'theory' || (s.flow === 'mix' && s.mix.stage === 'theory')) ctxParts.push('Key: ' + key);
    $('#prContext').textContent = ctxParts.join(' ・ ') || '';
    // big chord
    var chordEl = $('#prChord');
    chordEl.classList.remove('is-title');
    chordEl.innerHTML = q.display ? renderColoredChord(q.display) : '—';
    // Pre-warm the current question's chord MP3 element for the 聴く button.
    if (q.parsed) { try { if (A.prewarmChord) A.prewarmChord(chordMidiNotes(q.parsed, state.settings.octave)); } catch (e) {} }
    // prompt
    var prompt = '';
    if (q.type === 'notes') prompt = '構成音をすべて選んでください';
    else if (q.type === 'function') prompt = 'このコードのキー内でのディグリー（機能）は？';
    else if (s.flow === 'mix' && q.mixStage === 'play') prompt = '実際に楽器で鳴らしてみよう';
    else if (q.type === 'practice') prompt = (s.cfg.answerStyle === 'notes' && s.flow === 'practice') ? '構成音をすべて選んでください' : 'コードを見て、すぐに鳴らしてみよう';
    $('#prPrompt').textContent = prompt;
    // hints toggles
    $('#prHintToggles').classList.remove('hidden');
    var tk = $('#prToggleKeys'), tf = $('#prToggleFret');
    tk.classList.toggle('active', s.hintKeys); tk.setAttribute('aria-pressed', s.hintKeys ? 'true' : 'false');
    tf.classList.toggle('active', s.hintFret); tf.setAttribute('aria-pressed', s.hintFret ? 'true' : 'false');
    renderPracticeHints(s, q);
    // answer area
    renderAnswerArea(s, q);
    // sound row / instrument label
    $('#prInstLabel').textContent = instLabel();
    $('#prPlayBtn').classList.remove('hidden');
    // next preview
    $('#prNext').innerHTML = q.nextDisplay ? renderColoredChord(q.nextDisplay) : '—';
    // guide player visibility
    var showGuide = (s.flow === 'practice' && s.isChange) || (s.flow === 'mix' && (s.mix.stage === 'play' || s.mix.stage === 'confirm'));
    $('#practiceGuide').classList.toggle('hidden', !showGuide);
    if (showGuide && state.guide.practice && q.eventIndex != null) state.guide.practice.highlight(q.eventIndex);
    // start timer
    beginQuestionTimer(s, q);
    if (typeof MIDI !== 'undefined') MIDI.resetQuestion();
    if (typeof updateMidiUI === 'function') updateMidiUI();
  }
  function renderPracticeHints(s, q) {
    var host = $('#prHints');
    var parsed = q.parsed;
    if (!parsed || (q.type !== 'practice' && q.type !== 'notes' && q.type !== 'function')) { host.classList.add('hidden'); return; }
    if (!s.hintKeys && !s.hintFret) { host.classList.add('hidden'); host.innerHTML = ''; return; }
    host.classList.remove('hidden');
    var html = '';
    if (s.hintKeys) {
      html += '<div class="hint-block"><div class="hint-head"><span class="small muted">鍵盤ヒント（C' + state.settings.octave + '〜B' + (state.settings.octave + 1) + '）</span></div>' + keyboardHTML(parsed, { octaves: 2, baseOctave: state.settings.octave, compact: true }) + '</div>';
    }
    if (s.hintFret) {
      var f = D.getGuitarFingering(parsed);
      html += '<div class="hint-block fret-hint"><div class="hint-head"><span class="small muted">指板ヒント（コード図）</span></div>' + (f ? chordDiagramSVG(parsed, f) : '<p class="small muted">フォームを自動生成できませんでした。</p>') + '</div>';
    }
    host.innerHTML = html;
  }
  function noteChipsHTML(parsed) {
    var flats = T.prefersFlats(parsed.root) || parsed.notes.some(function (n) { return /b/.test(n); }) && !parsed.notes.some(function (n) { return /#/.test(n); });
    var names = flats ? ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] : ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
    return '<div class="note-options" role="group" aria-label="構成音の選択">' + names.map(function (n, pc) {
      return '<button type="button" class="note-opt" data-act="ans-note" data-pc="' + pc + '" aria-pressed="false">' + n + '</button>';
    }).join('') + '</div>';
  }
  function midiBoxHTML() {
    return '<div class="midi-box" id="midiBox"><div class="midi-head"><strong>MIDI判定</strong><span class="badge soft">オプショナル</span></div>' +
      '<p class="small muted" id="midiStatus">—</p>' +
      '<div class="midi-actions"><button type="button" class="btn tonal sm" id="midiConnectBtn" data-act="midi-connect">MIDIを接続</button>' +
      '<button type="button" class="btn primary sm hidden" id="midiApplyBtn" data-act="midi-apply">この判定で回答する</button></div>' +
      '<div id="midiLive" class="midi-live hidden"></div>' +
      '<p class="tiny muted">判定ルール: オクターブ違い許容 ・ 転回形許容 ・ 不要音許容（結果: 正解／一部正解／不正解／判定不能）</p>' +
      '<p class="tiny muted">マイク判定: 将来対応予定（未実装）</p></div>';
  }
  function renderAnswerArea(s, q) {
    var host = $('#prAnswerArea');
    var html = '';
    if (q.type === 'notes') {
      html = noteChipsHTML(q.parsed) + '<div class="answer-actions"><button type="button" class="btn primary" data-act="ans-submit" id="ansSubmitBtn" disabled>決定</button><button type="button" class="btn ghost" data-act="ans-reset">リセット</button></div>';
    } else if (q.type === 'function') {
      html = '<div class="choice-list" role="group" aria-label="選択肢">' + q.options.map(function (o) {
        return '<button type="button" class="choice-btn" data-act="ans-choice" data-value="' + escapeAttr(o) + '">' + escapeHtml(o) + '</button>';
      }).join('') + '</div>';
    } else if (q.type === 'practice') {
      if (s.flow === 'practice' && s.cfg.answerStyle === 'notes') {
        html = noteChipsHTML(q.parsed) + '<div class="answer-actions"><button type="button" class="btn primary" data-act="ans-submit" id="ansSubmitBtn" disabled>決定</button><button type="button" class="btn ghost" data-act="ans-reset">リセット</button></div>';
      } else {
        html = '<div class="self-judge"><button type="button" class="btn self-ok" data-act="ans-ok">' + svgIcon('check') + '押さえられた</button><button type="button" class="btn self-ng" data-act="ans-ng">' + svgIcon('x') + 'まだ</button></div>' + midiBoxHTML();
      }
    }
    host.innerHTML = html;
  }
  function beginQuestionTimer(s, q) {
    clearInterval(s.timerId); s.timerId = null;
    var limitMs = s.limitSec ? s.limitSec * 1000 : 0;
    s.qStart = performance.now(); s.answered = false;
    var fill = $('#prTimerFill'), label = $('#prTimerLabel'), elEl = $('#prElapsed');
    fill.style.transform = 'scaleX(1)'; fill.classList.remove('warn');
    label.textContent = limitMs ? s.limitSec + '秒制限' : '時間制限なし';
    elEl.textContent = limitMs ? '0.00s / ' + s.limitSec + 's' : '0.00s';
    s.timerId = setInterval(function () {
      var session = state.practice.session;
      if (!session || session !== s || s.answered) return;
      var elapsed = performance.now() - s.qStart;
      if (limitMs) {
        var rem = Math.max(0, 1 - elapsed / limitMs);
        fill.style.transform = 'scaleX(' + rem.toFixed(4) + ')';
        if (rem < 0.3) fill.classList.add('warn');
        elEl.textContent = (elapsed / 1000).toFixed(2) + 's / ' + s.limitSec + 's';
        if (elapsed >= limitMs) {
          clearInterval(s.timerId); s.timerId = null;
          recordAnswer(s, false, { timeout: true, ms: limitMs });
        }
      } else {
        elEl.textContent = (elapsed / 1000).toFixed(2) + 's';
      }
    }, 40);
  }

  /* ------------------------------------------------------- answer / next */
  function recordAnswer(s, ok, meta) {
    if (!s || s.answered && !(meta && meta.force)) return;
    if (!s.answered) s.answered = true;
    clearInterval(s.timerId); s.timerId = null;
    var q = s.currentQuestion;
    if (!q) return;
    var ms = (meta && meta.ms != null) ? meta.ms : Math.max(0, Math.round(performance.now() - s.qStart));
    if (meta && meta.timeout) ms = s.limitSec ? s.limitSec * 1000 : ms;
    var modeKey = s.flow;
    if (s.flow === 'theory') modeKey = q.type === 'function' ? 'theory-function' : 'theory-notes';
    if (s.flow === 'mix') modeKey = 'mix-' + (q.mixStage || 'play');
    var statRes = null;
    if (q.parsed && q.parsed.supported && !q.parsed.isNoChord) {
      statRes = updateStat(q.display, q.parsed, ok, ms, modeKey, { timeout: !!(meta && meta.timeout) });
    }
    if (ok) { s.streak++; if (s.streak > s.bestStreak) s.bestStreak = s.streak; } else s.streak = 0;
    s.answers.push({ chord: q.display, canonical: q.parsed ? q.parsed.canonical : '', ok: !!ok, ms: ms, mode: modeKey, timeout: !!(meta && meta.timeout), t: Date.now() });
    $('#prStreak').textContent = String(s.streak);
    // visual marking of choices/chips
    markAnswerUI(s, q, ok);
    s.answered = true;
    renderFeedback(s, q, ok, ms, statRes, meta);
    // explanation behavior: auto-open in theory (座学/ミックス理論) so learner reads it; otherwise stays collapsed (toggle available)
    if (s.flow === 'theory' || (s.flow === 'mix' && q.mixStage === 'theory')) {
      setExplain(s, q, true);
    } else {
      setExplain(s, q, false);
    }
    // auto-next in 実践 for smooth drill
    if (s.flow === 'practice' && ok && !(meta && meta.timeout)) {
      s.nextTimer = setTimeout(function () {
        if (state.practice.session === s && s.answered) goNext();
      }, 540);
    } else if (s.flow === 'mix' && q.mixStage === 'play' && ok && !(meta && meta.timeout)) {
      s.nextTimer = setTimeout(function () {
        if (state.practice.session === s && s.answered) goNext();
      }, 540);
    } else {
      var nb = $('#prNextBtn');
      nb.classList.remove('hidden');
      nb.textContent = nextButtonLabel(s, q);
    }
    if (s.flow === 'practice' && ok) {
      var nb2 = $('#prNextBtn'); nb2.classList.remove('hidden'); nb2.textContent = '次へ';
    }
  }
  function nextButtonLabel(s, q) {
    if (s.flow === 'mix') {
      if (q.mixStage === 'notes') return '理論へ進む';
      if (q.mixStage === 'theory') return '演奏へ進む';
      return '次のコードへ';
    }
    return '次へ';
  }
  function markAnswerUI(s, q, ok) {
    var required = {};
    if (q.parsed && q.parsed.tones) q.parsed.tones.forEach(function (t) { required[t.pc] = true; });
    // note chips
    $$('#prAnswerArea .note-opt').forEach(function (b) {
      var pc = Number(b.dataset.pc);
      var selected = s.mcSelection ? s.mcSelection.has(pc) : false;
      b.disabled = true;
      b.classList.remove('sel', 'correct', 'wrong', 'missed');
      if (required[pc]) b.classList.add('correct');
      if (selected && !required[pc]) b.classList.add('wrong');
      if (selected && required[pc]) b.classList.add('sel');
      if (required[pc] && !selected) b.classList.add('missed');
    });
    // choice buttons
    $$('#prAnswerArea .choice-btn').forEach(function (b) {
      b.disabled = true;
      if (q.type === 'function') {
        if (b.dataset.value === q.correct) b.classList.add('correct');
        if (b.classList.contains('sel') && b.dataset.value !== q.correct) b.classList.add('wrong');
      }
    });
    // prompt answer display for self-judge: disable self buttons
    $$('#prAnswerArea .self-ok, #prAnswerArea .self-ng').forEach(function (b) { b.disabled = true; });
    var submit = $('#ansSubmitBtn'); if (submit) submit.disabled = true;
    var reset = $('#prAnswerArea [data-act="ans-reset"]'); if (reset) reset.disabled = true;
    // mark selected choice based on meta? handled in click handler before record
  }
  function hideFeedback() { var fb = $('#prFeedback'); if (fb) { fb.className = 'feedback hidden'; fb.innerHTML = ''; } }
  function renderFeedback(s, q, ok, ms, statRes, meta) {
    var fb = $('#prFeedback');
    fb.classList.remove('hidden');
    fb.classList.add(ok ? 'ok' : 'ng');
    var title = ok ? '正解！' : (meta && meta.timeout ? '時間切れ' : '不正解');
    var notesText = q.parsed && q.parsed.supported ? '構成音: ' + q.parsed.notes.join('・') : '';
    var statText = statRes && statRes.stat ? ' ・ 習得状況: ' + STATUS_LABELS[statRes.newStatus] + (statRes.newMastery !== statRes.prevMastery ? '（習得度 ' + statRes.prevMastery + '→' + statRes.newMastery + '）' : '') : '';
    var symbol = ok ? svgIcon('check') : svgIcon('x');
    fb.innerHTML = '<div class="fb-icon">' + symbol + '</div><div class="fb-body"><div class="fb-line"><strong>' + title + '</strong><span class="fb-time">' + fmtSec(ms) + '</span></div>' +
      '<p class="small">' + escapeHtml(notesText) + '</p><p class="tiny muted">' + escapeHtml(statText.replace(/^ ・ /, '')) + '</p></div>';
  }
  function buildExplainHTML(q, s) {
    var parsed = q.parsed;
    if (!parsed) return '';
    if (!parsed.supported) return '<p class="small">' + escapeHtml(parsed.reason) + '</p>';
    var key = q.key || (s && s.cfg && s.cfg.key) || (s && s.mix && s.mix.key) || 'C';
    var a = q.analysis || T.analyzeChord(parsed, key);
    var html = '';
    html += '<div class="explain-block"><h4>理論分析（Key: ' + escapeHtml(key) + '）</h4>';
    html += '<p><strong>' + escapeHtml(a.label) + '</strong> <span class="small muted">' + escapeHtml(a.categoryLabel) + ' ・ ' + escapeHtml(a.functionLabel) + '</span></p>';
    html += '<p class="small">' + escapeHtml(a.description) + '</p>';
    if (a.contextHints && a.contextHints.length) html += '<p class="small">' + a.contextHints.map(escapeHtml).join('<br>') + '</p>';
    html += '<p class="tiny muted">※コードの機能は前後の進行で変わることがあります。単体のコードネームだけで断定せず、進行全体で考えましょう。</p></div>';
    html += '<div class="explain-block"><h4>構成音と役割</h4><div class="note-chips">';
    parsed.tones.forEach(function (t) {
      html += '<span class="note-chip role-' + t.group + '"><i class="role-dot role-' + t.group + '"></i><strong>' + escapeHtml(t.note) + '</strong><small>' + escapeHtml(t.role === 'root' ? 'ルート' : t.role === 'third' ? '3度' : t.role === 'fifth' ? '5度' : t.role === 'seventh' ? '7度' : 'テンション') + '</small></span>';
    });
    html += '</div><p class="small">コードタイプ: ' + escapeHtml(parsed.label) + ' ・ ' + escapeHtml(T.chordFeature(parsed)) + '</p></div>';
    return html;
  }
  function setExplain(s, q, open) {
    var ex = $('#prExplain'), btn = $('#prExplainToggle');
    ex.innerHTML = buildExplainHTML(q, s);
    ex.classList.toggle('hidden', !open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.innerHTML = svgIcon('book') + (open ? '解説を閉じる' : '解説を表示');
    if (open) {
      setTimeout(function () {
        if (state.practice.session === s && !ex.classList.contains('hidden') && ex.scrollIntoView) {
          try { ex.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {}
        }
      }, 90);
    }
  }
  function resetExplain(open) {
    var ex = $('#prExplain'), btn = $('#prExplainToggle');
    ex.classList.add('hidden'); ex.innerHTML = '';
    btn.setAttribute('aria-expanded', 'false'); btn.innerHTML = svgIcon('book') + '解説を表示';
  }
  function toggleExplain() {
    var ex = $('#prExplain'), btn = $('#prExplainToggle');
    var open = ex.classList.contains('hidden');
    if (open && !ex.innerHTML) { var s = state.practice.session; if (s && s.currentQuestion) setExplain(s, s.currentQuestion, true); return; }
    ex.classList.toggle('hidden', !open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.innerHTML = svgIcon('book') + (open ? '解説を閉じる' : '解説を表示');
  }
  function goNext() {
    var s = state.practice.session;
    if (!s) return;
    clearTimeout(s.nextTimer); s.nextTimer = null;
    if (s.flow === 'mix') {
      var mx = s.mix;
      if (mx.stage === 'confirm') { mx.stage = 'notes'; mx.chordIdx = 0; renderCurrentQuestion(); return; }
      if (mx.stage === 'notes') { mx.stage = 'theory'; renderCurrentQuestion(); return; }
      if (mx.stage === 'theory') { mx.stage = 'play'; renderCurrentQuestion(); return; }
      if (mx.stage === 'play') {
        mx.chordIdx++;
        if (mx.chordIdx >= mx.events.length) {
          mx.stage = 'roundDone';
          if (state.guide.practice) state.guide.practice.stop(true);
          renderCurrentQuestion();
        } else {
          mx.stage = 'notes'; renderCurrentQuestion();
        }
        return;
      }
      return;
    }
    if (!s.countInf && s.index + 1 >= s.questions.length) { finishSession(); return; }
    s.index++;
    renderCurrentQuestion();
  }
  function finishSession(aborted) {
    var s = state.practice.session;
    if (state.guide.practice) { state.guide.practice.stop(true); state.guide.practice.pause(true); }
    $('#practiceGuide').classList.add('hidden');
    if (s) { clearInterval(s.timerId); clearTimeout(s.nextTimer); }
    stopAllAudio();
    state.practice.session = null;
    $('#practiceSession').classList.add('hidden');
    if (!s || !s.answers || !s.answers.length) {
      state.practice.summary = null;
      $('#practiceSummary').classList.add('hidden');
      renderPracticeSetup();
      return;
    }
    var total = s.answers.length;
    var correct = s.answers.filter(function (a) { return a.ok; }).length;
    var avg = Math.round(s.answers.reduce(function (a, b) { return a + b.ms; }, 0) / total);
    var accuracy = Math.round(100 * correct / total);
    var duration = Math.max(0, Math.round(performance.now() - s.startedAt));
    state.practice.summary = { total: total, correct: correct, accuracy: accuracy, avgMs: avg, bestStreak: s.bestStreak, duration: duration, flow: s.flow, aborted: !!aborted, answers: s.answers.slice() };
    renderPracticeSummary();
    $('#practiceSetup').classList.add('hidden');
    $('#practiceSummary').classList.remove('hidden');
  }
  function renderPracticeSummary() {
    var sum = state.practice.summary;
    var host = $('#practiceSummary');
    if (!sum) { host.classList.add('hidden'); return; }
    var label = sum.flow === 'theory' ? '座学' : sum.flow === 'mix' ? 'ミックス' : '実践';
    var html = '<div class="card summary-card">' +
      '<p class="eyebrow">SESSION COMPLETE</p><h2>' + label + ' 練習おつかれさまでした！</h2>' +
      '<div class="stat-grid three">' +
      '<div class="stat-tile"><strong>' + sum.correct + ' / ' + sum.total + '</strong><span>正解</span></div>' +
      '<div class="stat-tile"><strong>' + sum.accuracy + '%</strong><span>正答率</span></div>' +
      '<div class="stat-tile"><strong>' + fmtSec(sum.avgMs) + '</strong><span>平均回答時間</span></div>' +
      '</div>' +
      '<div class="summary-meta small muted">連続正解ベスト: ' + sum.bestStreak + '回 ・ 練習時間: ' + fmtStudyTime(sum.duration) + '</div>' +
      '<div class="summary-actions"><button class="btn primary" data-act="summary-again">' + svgIcon('repeat') + 'もう一度</button>' +
      '<button class="btn tonal" data-act="summary-menu">練習メニューへ</button>' +
      '<button class="btn ghost" data-act="summary-home">ホームへ</button></div></div>';
    host.innerHTML = html;
  }
  function renderPracticeScreen() {
    if (state.practice.session) {
      $('#practiceSetup').classList.add('hidden');
      $('#practiceSummary').classList.add('hidden');
      $('#practiceSession').classList.remove('hidden');
      return;
    }
    if (state.practice.summary && !$('#practiceSummary').classList.contains('hidden')) {
      $('#practiceSetup').classList.add('hidden');
      $('#practiceSession').classList.add('hidden');
      $('#practiceSummary').classList.remove('hidden');
      return;
    }
    renderPracticeSetup();
  }
  function startConstructedSession(mode, overrideCfg, opts) {
    state.practice.summary = null;
    startPracticeSession(mode, overrideCfg, opts);
  }
  function quickStartPractice() {
    var cfg = getModeCfg('practice');
    startConstructedSession('practice', {});
  }
  function quickWeakPractice() {
    var weak = computeWeakChords(12).map(function (w) { return D.CHORD_BY_ID[w.canonical] || { id: w.canonical, symbol: w.display, display: w.display }; });
    if (!weak.length) {
      // pick from lower difficulty range
      weak = poolByRange('12').filter(function (c) { return c.difficulty <= 2; });
    }
    startConstructedSession('practice', { source: 'random', weakFirst: true, count: 10 }, { focusPool: weak, label: '苦手集中' });
  }
  function quickChangePractice() {
    var cfg = getModeCfg('practice');
    startConstructedSession('practice', { source: 'change', progressionId: cfg.progressionId || 'prog-basic' });
  }
  function focusChordPractice(chordInput) {
    var parsed = T.parseChord(chordInput);
    if (!parsed.supported || parsed.isNoChord) { showToast('このコードは練習できません（未対応表記）', 'error'); return; }
    var lib = D.CHORD_BY_ID[parsed.canonical];
    var pool = [lib || { id: parsed.canonical, symbol: parsed.display, display: parsed.display }];
    closeModal();
    startConstructedSession('practice', { source: 'single', answerStyle: getModeCfg('practice').answerStyle || 'self', count: 5, weakFirst: false }, { focusPool: pool, label: '集中練習' });
  }
  function startPracticeFromProgression(prog) {
    if (!prog) return;
    state.practice.mode = 'practice';
    startConstructedSession('practice', { source: 'change', progressionId: prog.id, count: getModeCfg('practice').count || 10 });
  }
  function startPracticeFromSong(song) {
    if (!song) return;
    state.practice.mode = 'practice';
    startConstructedSession('practice', { source: 'song', songId: song.id, count: getModeCfg('practice').count || 10 });
  }

  /* ----------------------------------------------------------- WEB MIDI */
  const MIDI = {
    supported() { return typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function'; },
    initState() {
      var m = state.midi;
      m.supported = this.supported();
      m.access = null; m.inputs = []; m.connected = false;
      if (!m.supported) m.statusText = 'この環境はWeb MIDI非対応です（手動判定をご利用ください）';
      else m.statusText = 'Web MIDI対応環境です。MIDIキーボードを接続して「MIDIを接続」を押してください。';
    },
    connect() {
      var self = this;
      var m = state.midi;
      m.supported = this.supported();
      if (!m.supported) {
        m.statusText = 'この環境はWeb MIDI非対応です（手動判定をご利用ください）';
        updateMidiUI(); return;
      }
      m.statusText = 'MIDI接続を要求しています…';
      updateMidiUI();
      try {
        navigator.requestMIDIAccess({ sysex: false }).then(function (access) {
          m.access = access; m.connected = true;
          self.refreshInputs();
          try {
            access.onstatechange = function () { self.refreshInputs(); };
          } catch (e) {}
          if (!m.inputs.length) {
            m.statusText = 'MIDIデバイスが見つかりません。MIDIキーボードを接続してから再度お試しください（手動判定も利用できます）。';
          } else {
            m.statusText = '接続中: ' + m.inputs.length + '台（' + m.inputs.map(function (i) { return i.name || 'MIDI入力'; }).join(', ') + '）';
          }
          updateMidiUI();
        }).catch(function (err) {
          m.connected = false;
          m.statusText = 'MIDI接続が許可されませんでした（手動判定をご利用ください）。' + (err && err.message ? ' 詳細: ' + err.message : '');
          updateMidiUI();
        });
      } catch (e) {
        m.statusText = 'MIDI接続でエラーが発生しました（手動判定をご利用ください）。';
        updateMidiUI();
      }
    },
    refreshInputs() {
      var m = state.midi;
      m.inputs = [];
      if (!m.access) { m.connected = false; return; }
      try {
        var inputs = m.access.inputs;
        if (inputs && typeof inputs.forEach === 'function') {
          inputs.forEach(function (inp) { if (inp) m.inputs.push(inp); });
        } else if (inputs && typeof inputs.length === 'number') {
          for (var i = 0; i < inputs.length; i++) if (inputs[i]) m.inputs.push(inputs[i]);
        }
      } catch (e) {}
      var self = this;
      m.inputs.forEach(function (inp) { try { inp.onmidimessage = function (ev) { self.onMessage(ev); }; } catch (e) {} });
      if (!m.inputs.length) {
        m.connected = false;
        m.statusText = 'MIDIデバイスが切断されました。手動判定に切り替えてください。';
        m.questionPcs = new Set(); m.heldNotes = new Set(); m.lastJudge = null;
      } else {
        m.connected = true;
        m.statusText = '接続中: ' + m.inputs.length + '台（' + m.inputs.map(function (i) { return i.name || 'MIDI入力'; }).join(', ') + '）';
      }
      updateMidiUI();
    },
    onMessage(ev) {
      var data = ev && ev.data;
      if (!data || data.length < 2) return;
      var status = data[0] & 0xf0;
      var midi = data[1];
      var vel = data.length > 2 ? data[2] : 1;
      if (status === 0x90 && vel > 0) this.noteOn(midi);
      else if (status === 0x80 || (status === 0x90 && vel === 0)) this.noteOff(midi);
    },
    noteOn(midi) {
      var m = state.midi;
      m.heldNotes.add(midi);
      m.questionPcs.add(midi % 12);
      // capture recent note-down list for judge notes display
      m.lastNotes = m.lastNotes || [];
      m.lastNotes.push(midi);
      if (m.lastNotes.length > 12) m.lastNotes.shift();
      this.evaluateLive();
    },
    noteOff(midi) {
      state.midi.heldNotes.delete(midi);
      this.evaluateLive();
    },
    resetQuestion() {
      var m = state.midi;
      m.questionPcs = new Set(); m.heldNotes = new Set(); m.lastJudge = null; m.lastNotes = [];
    },
    evaluateLive() {
      var s = state.practice.session;
      var q = s && s.currentQuestion;
      var m = state.midi;
      if (!q || !q.parsed) { m.lastJudge = '判定不能'; updateMidiUI(); return; }
      var res = judgeMidiNotes(q.parsed, Array.from(m.questionPcs));
      m.lastJudge = res.result;
      m.judgeInfo = res;
      updateMidiUI();
    }
  };
  function judgeMidiNotes(parsedOrSymbol, playedPcs) {
    var parsed = typeof parsedOrSymbol === 'string' ? T.parseChord(parsedOrSymbol) : parsedOrSymbol;
    if (!parsed || !parsed.supported || parsed.isNoChord) return { result: '判定不能', detail: '未対応表記またはコードなしのため判定できません。' };
    var required = Array.from(new Set(parsed.tones.map(function (t) { return t.pc; })));
    var played = Array.from(new Set((playedPcs || []).map(function (n) { return ((n % 12) + 12) % 12; })));
    if (!played.length) return { result: '判定不能', detail: '音を検出していません。MIDIキーボードでコードを弾いてください。', matched: [], missing: required, extra: [] };
    var matched = required.filter(function (p) { return played.indexOf(p) >= 0; });
    var missing = required.filter(function (p) { return played.indexOf(p) < 0; });
    var extra = played.filter(function (p) { return required.indexOf(p) < 0; });
    var result;
    if (missing.length === 0) result = '正解';
    else if (matched.length > 0) result = '一部正解';
    else result = '不正解';
    return {
      result: result, matched: matched, missing: missing, extra: extra,
      detail: '検出音: ' + played.map(function (p) { return T.SHARP_NAMES[p]; }).join(' ') +
        ' ／ 一致 ' + matched.length + '/' + required.length +
        (missing.length ? ' ／ 不足: ' + missing.map(function (p) { return T.SHARP_NAMES[p]; }).join(' ') : '') +
        (extra.length ? ' ／ 構成音外（許容）: ' + extra.map(function (p) { return T.SHARP_NAMES[p]; }).join(' ') : '')
    };
  }
  function updateMidiUI() {
    var statusEl = $('#midiStatus'); if (!statusEl) return;
    var m = state.midi;
    if (!m.supported) statusEl.textContent = 'この環境はWeb MIDI非対応です（手動判定をご利用ください）';
    else statusEl.textContent = m.statusText || '';
    var btn = $('#midiConnectBtn');
    if (btn) {
      btn.classList.toggle('hidden', !m.supported);
      btn.textContent = m.connected ? 'MIDIを再接続' : 'MIDIを接続';
    }
    var live = $('#midiLive'), apply = $('#midiApplyBtn');
    if (live) {
      if (m.connected && m.lastJudge) {
        live.classList.remove('hidden');
        var cls = m.lastJudge === '正解' ? 'ok' : (m.lastJudge === '一部正解' ? 'partial' : 'ng');
        live.innerHTML = '<span class="midi-judge ' + cls + '">MIDI判定: ' + escapeHtml(m.lastJudge) + '</span><span class="tiny muted"> ' + escapeHtml(m.judgeInfo && m.judgeInfo.detail ? m.judgeInfo.detail : '') + '</span>';
      } else {
        live.classList.add('hidden'); live.innerHTML = '';
      }
    }
    if (apply) {
      var s = state.practice.session; var q = s && s.currentQuestion; var can = m.connected && m.lastJudge && m.lastJudge !== '判定不能' && q && q.type === 'practice' && !s.answered;
      apply.classList.toggle('hidden', !can);
    }
  }

  /* ============================================================ ANALYSIS */
  function renderAnalysis() {
    var host = $('#analysisContent');
    var statEntries = Object.keys(state.stats).map(function (k) { return { canonical: k, st: normalizeStat(state.stats[k], k) }; });
    var mastered = statEntries.filter(function (e) { return e.st.status === 'mastered'; }).length;
    var almost = statEntries.filter(function (e) { return e.st.status === 'almost'; }).length;
    var totalN = state.history.length;
    var correctN = state.history.filter(function (h) { return h.ok; }).length;
    var accuracy = totalN ? Math.round(100 * correctN / totalN) : null;
    var avgMs = totalN ? Math.round(state.history.reduce(function (a, b) { return a + (b.ms || 0); }, 0) / totalN) : null;
    var totalMs = state.history.reduce(function (a, b) { return a + (b.ms || 0); }, 0);
    var weak = computeWeakChords(8);

    var html = '<div class="card analysis-hero"><p class="eyebrow">ANALYSIS</p><h2>学習分析</h2>' +
      '<div class="stat-grid three">' +
      '<div class="stat-tile"><strong>' + mastered + '</strong><span>習得コード数</span><em>習得途中 ' + almost + ' ・ ' + statEntries.length + 'コード</em></div>' +
      '<div class="stat-tile"><strong>' + (accuracy == null ? '—' : accuracy + '%') + '</strong><span>正答率</span><em>全' + totalN + '回答</em></div>' +
      '<div class="stat-tile"><strong>' + (avgMs == null ? '—' : fmtSec(avgMs)) + '</strong><span>平均回答速度</span><em>学習時間 計 ' + fmtStudyTime(totalMs) + '</em></div>' +
      '</div>' +
      '<p class="tiny muted">習得判定: 正答率80%以上 かつ 平均3.50秒以内 かつ 連続正解3回以上 かつ 3回以上練習。正答率が高くても遅いコードは「習得途中」になります。</p></div>';

    // -------- charts
    var days = buildLast7Days();
    var speedData = days.map(function (d) {
      var entries = state.history.filter(function (h) { return todayKey(h.t) === d.key && h.ms > 0; });
      if (!entries.length) return null;
      return Math.round(entries.reduce(function (a, b) { return a + b.ms; }, 0) / entries.length);
    });
    var series = days.map(function (d, i) { return { label: d.short, value: speedData[i] }; });
    var hasSpeedData = series.some(function (s) { return s.value != null; });

    html += '<div class="card chart-card"><div class="row-between"><h3>回答速度の推移</h3><span class="small muted">直近7日・平均ms</span></div>' +
      (hasSpeedData ? speedLineSVG(series) : '<div class="chart-empty">練習すると、日ごとの平均回答時間（ms）の推移がここに表示されます。</div>') +
      '<p class="tiny muted">縦軸は平均回答時間（ms）。低いほど速く反応できています。正答率が高くても平均3500msを超えると「習得途中」です。</p></div>';

    // mastery distribution bars
    var buckets = [0, 0, 0, 0, 0];
    statEntries.forEach(function (e) {
      var m = e.st.mastery || 0;
      var idx = Math.min(4, Math.floor(m / 21));
      buckets[idx]++;
    });
    html += '<div class="card chart-card"><div class="row-between"><h3>習得度の分布</h3><span class="small muted">練習したコード ' + statEntries.length + '件</span></div>' +
      (statEntries.length ? barChartSVG(['0–20', '21–40', '41–60', '61–80', '81–100'], buckets, '%') : '<div class="chart-empty">コードを練習すると、習得度スコアの分布が表示されます。</div>') + '</div>';

    // weak ranking
    html += '<div class="card"><div class="row-between"><h3>苦手コードランキング</h3><span class="small muted">タップで集中練習</span></div>';
    if (!weak.length) html += '<p class="muted small">苦手コードはまだありません。練習を進めると、正答率・回答速度・手動の苦手マークからランキングを表示します。</p>';
    else {
      html += '<div class="weak-rank">';
      weak.forEach(function (w, i) {
        var st = w.stat;
        html += '<button class="weak-rank-row" data-act="weak-focus" data-chord="' + escapeAttr(w.canonical) + '">' +
          '<span class="rank-no">' + (i + 1) + '</span><span class="weak-sym">' + renderColoredChord(w.display) + '</span>' +
          '<span class="weak-meta">' + (st ? '正答率' + Math.round(statAccuracy(st) * 100) + '% ・ ' + fmtSec(st.avgTime) : '未練習') + '</span>' +
          (w.manual ? '<span class="mini-flag weak">手動</span>' : '') + (st ? statusBadgeHtml(statusOf(st)) : '') + '</button>';
      });
      html += '</div>';
    }
    html += '</div>';

    // history
    html += '<div class="card"><div class="row-between"><h3>練習履歴</h3><span class="small muted">直近' + Math.min(25, state.history.length) + '件</span></div>';
    if (!state.history.length) html += '<p class="muted small">まだ練習履歴がありません。練習を始めるとここに記録されます。</p>';
    else {
      html += '<div class="history-list">';
      state.history.slice(-25).reverse().forEach(function (h) {
        html += '<div class="history-row"><span class="h-time small muted">' + fmtDateTime(h.t) + '</span><strong class="h-chord">' + renderColoredChord(h.chord) + '</strong><span class="h-mode small muted">' + escapeHtml(historyModeLabel(h.mode)) + '</span>' +
          '<span class="h-ok ' + (h.ok ? 'ok' : 'ng') + '">' + (h.ok ? '○' : '×') + '</span><span class="h-ms small muted">' + fmtSec(h.ms) + '</span></div>';
      });
      html += '</div>';
    }
    html += '</div>';
    host.innerHTML = html;
  }
  function buildLast7Days() {
    var out = [];
    var now = new Date();
    for (var i = 6; i >= 0; i--) {
      var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      out.push({ key: todayKey(d), short: (d.getMonth() + 1) + '/' + d.getDate() });
    }
    return out;
  }
  function speedLineSVG(series) {
    var W = 360, H = 180, L = 46, R = 12, Tp = 16, Bt = 30;
    var vals = series.map(function (s) { return s.value; }).filter(function (v) { return v != null; });
    var maxV = Math.max.apply(null, vals.concat([1000]));
    var niceMax = Math.ceil(maxV / 500) * 500;
    var plotW = W - L - R, plotH = H - Tp - Bt;
    function x(i) { return L + (series.length > 1 ? (i / (series.length - 1)) * plotW : plotW / 2); }
    function y(v) { return Tp + plotH - (v / niceMax) * plotH; }
    var svg = '<svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="回答速度の推移グラフ">';
    // grid & y labels
    var steps = 4;
    for (var g = 0; g <= steps; g++) {
      var gv = Math.round(niceMax * g / steps);
      var gy = y(gv);
      svg += '<line x1="' + L + '" y1="' + gy + '" x2="' + (W - R) + '" y2="' + gy + '" class="chart-grid"/>';
      svg += '<text x="' + (L - 6) + '" y="' + (gy + 3.5) + '" class="chart-axis-text" text-anchor="end">' + gv + '</text>';
    }
    // target line 3500ms if in range
    if (3500 <= niceMax) {
      svg += '<line x1="' + L + '" y1="' + y(3500) + '" x2="' + (W - R) + '" y2="' + y(3500) + '" class="chart-target"/>';
      svg += '<text x="' + (W - R) + '" y="' + (y(3500) - 4) + '" class="chart-target-text" text-anchor="end">習得基準 3500ms</text>';
    }
    // x labels
    series.forEach(function (s, i) {
      svg += '<text x="' + x(i) + '" y="' + (H - 10) + '" class="chart-axis-text" text-anchor="middle">' + s.label + '</text>';
    });
    // build segments connecting consecutive non-null points
    var pts = [];
    series.forEach(function (s, i) { if (s.value != null) pts.push({ x: x(i), y: y(s.value), v: s.value, label: s.label, idx: i }); });
    if (pts.length > 1) {
      svg += '<polyline points="' + pts.map(function (p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ') + '" class="chart-line"/>';
    }
    pts.forEach(function (p) {
      svg += '<circle cx="' + p.x + '" cy="' + p.y + '" r="4.5" class="chart-dot"/>';
      svg += '<text x="' + p.x + '" y="' + (p.y - 9) + '" class="chart-value" text-anchor="middle">' + Math.round(p.v / 100) / 10 + 's</text>';
    });
    svg += '</svg>';
    return svg;
  }
  function barChartSVG(labels, values, unit) {
    var W = 360, H = 170, L = 30, R = 10, Tp = 18, Bt = 30;
    var maxV = Math.max.apply(null, values.concat([1]));
    var plotW = W - L - R, plotH = H - Tp - Bt;
    var bw = plotW / labels.length * 0.56;
    var gap = plotW / labels.length;
    var svg = '<svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="分布の棒グラフ">';
    for (var g = 0; g <= 2; g++) {
      var gv = Math.round(maxV * g / 2);
      var gy = Tp + plotH - (gv / maxV) * plotH;
      svg += '<line x1="' + L + '" y1="' + gy + '" x2="' + (W - R) + '" y2="' + gy + '" class="chart-grid"/>';
      svg += '<text x="' + (L - 6) + '" y="' + (gy + 3.5) + '" class="chart-axis-text" text-anchor="end">' + gv + '</text>';
    }
    values.forEach(function (v, i) {
      var bh = (v / maxV) * plotH;
      var bx = L + i * gap + (gap - bw) / 2;
      var by = Tp + plotH - bh;
      svg += '<rect x="' + bx + '" y="' + by + '" width="' + bw + '" height="' + Math.max(1, bh) + '" rx="5" class="chart-bar"/>';
      svg += '<text x="' + (bx + bw / 2) + '" y="' + (by - 5) + '" class="chart-value" text-anchor="middle">' + v + '</text>';
      svg += '<text x="' + (bx + bw / 2) + '" y="' + (H - 10) + '" class="chart-axis-text" text-anchor="middle">' + labels[i] + '</text>';
    });
    svg += '</svg>';
    return svg;
  }
  function historyModeLabel(m) {
    var map = {
      practice: '実践', 'theory-notes': '座学・構成音', 'theory-function': '座学・ディグリー',
      'mix-notes': 'ミックス・構成音', 'mix-theory': 'ミックス・理論', 'mix-play': 'ミックス・演奏'
    };
    return map[m] || m || '練習';
  }

  /* ============================================================ SETTINGS */
  /* Live audio diagnostic line (#settingsAudioDiag) while Settings is open:
     <audio> element count / navigator.audioSession.type / AudioContext state. */
  var settingsDiagTimer = null;
  function updateAudioDiagDom() {
    var el = $('#settingsAudioDiag');
    if (!el || state.tab !== 'settings') return false;
    var ad = (A.getAudioDiagnostics ? A.getAudioDiagnostics() : null);
    if (!ad) return false;
    var adSession = ad.audioSession || '非対応';
    var adCtx = ad.ctxState || 'not-created';
    var adEls = (ad.audioElements != null ? ad.audioElements : 0);
    el.dataset.audioElements = String(adEls);
    el.dataset.audioSession = String(adSession);
    el.dataset.ctx = String(adCtx);
    el.textContent = '<audio>生成数: ' + adEls + ' ／ audioSession: ' + adSession + ' ／ ctx: ' + adCtx;
    return true;
  }
  function scheduleAudioDiagRefresh() {
    if (settingsDiagTimer) { clearTimeout(settingsDiagTimer); settingsDiagTimer = null; }
    settingsDiagTimer = setTimeout(function () {
      settingsDiagTimer = null;
      if (state.tab !== 'settings' || !$('#settingsAudioDiag')) return;
      updateAudioDiagDom();
      scheduleAudioDiagRefresh();
    }, 1000);
  }
  function renderSettings() {
    var host = $('#settingsContent');
    var s = state.settings;
    var eng = A.getEngine();
    var m = state.midi;
    var html = '';
    html += '<div class="settings-section card"><h2>表示</h2>' +
      '<div class="setting-row"><div><strong>テーマ</strong><p class="small muted">自動（システム追従）・ライト・ダークを切り替え</p></div><div class="seg" role="group" aria-label="テーマ">' +
      [['system', 'システム'], ['light', 'ライト'], ['dark', 'ダーク']].map(function (o) { return '<button class="' + (s.theme === o[0] ? 'active' : '') + '" data-act="theme-set" data-theme="' + o[0] + '" aria-pressed="' + (s.theme === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div></div>' +
      '<div class="setting-row"><div><strong>鍵盤オクターブ</strong><p class="small muted">鍵盤・音源の基準オクターブ（C' + s.octave + '〜B' + (s.octave + 1) + '）</p></div><div class="stepper"><button class="icon-btn" data-act="oct-dec" aria-label="オクターブ下げる">−</button><span class="oct-val">C' + s.octave + '</span><button class="icon-btn" data-act="oct-inc" aria-label="オクターブ上げる">＋</button></div></div>' +
      '<div class="setting-row"><div><strong>練習時の鍵盤ヒント初期表示</strong><p class="small muted">練習画面で鍵盤ヒントを最初から表示する</p></div><button class="switch' + (s.hintKeyboard ? ' on' : '') + '" data-act="toggle-setting" data-key="hintKeyboard" role="switch" aria-checked="' + (!!s.hintKeyboard) + '" aria-label="鍵盤ヒント初期表示"><span></span></button></div>' +
      '<div class="setting-row"><div><strong>練習時の指板ヒント初期表示</strong><p class="small muted">練習画面で指板（コード図）ヒントを最初から表示する</p></div><button class="switch' + (s.hintFretboard ? ' on' : '') + '" data-act="toggle-setting" data-key="hintFretboard" role="switch" aria-checked="' + (!!s.hintFretboard) + '" aria-label="指板ヒント初期表示"><span></span></button></div>' +
      '<div class="setting-row"><div><strong>ChordTube式の色分け</strong><p class="small muted">コードのルート音・スラッシュのベース音をChordTubeと同じ12色で表示（OFFで単色）</p></div><button class="switch' + (s.chordTubeColors ? ' on' : '') + '" data-act="toggle-setting" data-key="chordTubeColors" role="switch" aria-checked="' + (!!s.chordTubeColors) + '" aria-label="ChordTube式の色分け"><span></span></button></div>' +
      '</div>';

    var loadInfo = (A.getLoadState ? A.getLoadState() : null);
    var initErr = (A.getInitError ? A.getInitError() : null);
    html += '<div class="settings-section card"><h2>音源</h2>' +
      (function () {
        var acStatus = (A.getAudioContextStatus ? A.getAudioContextStatus() : null) || { available: eng === 'webaudio', error: false };
        var engineName = eng === 'webaudio' ? 'Web Audio' : '&lt;audio&gt; MP3';
        var acText = acStatus.available ? 'あり' : (acStatus.error ? 'なし（初期化エラー' + (initErr ? ': ' + escapeHtml(initErr.stage || '') + ' / ' + escapeHtml(initErr.name || '') : '') + '）' : 'なし');
        var ad = (A.getAudioDiagnostics ? A.getAudioDiagnostics() : null) || { audioElements: 0, audioSession: '非対応', ctxState: 'not-created' };
        var adSession = ad.audioSession || '非対応';
        var adCtx = ad.ctxState || 'not-created';
        var descTxt;
        if (eng === 'webaudio') descTxt = 'この端末は Web Audio 対応です。Salamander Grand Piano（AudioBuffer）を即時再生します（読み込み: ' + (loadInfo ? loadInfo.decoded + '/' + loadInfo.total + '・' + loadInfo.state : '—') + '）。&lt;audio&gt;要素は使用しません（iOSのNow Playing/Dynamic Islandも出ません）。';
        else if (initErr) descTxt = 'AudioContext の初期化に失敗したため（' + escapeHtml(initErr.stage || '') + ' / ' + escapeHtml(initErr.name || '') + '）、Web Audio は利用できません。同梱のSalamander和音MP3（主要13クオリティ×4基準ルート=52本・1発同時発音）＋単音17本＋クリック2本を&lt;audio&gt;で再生します。';
        else descTxt = 'この端末は AudioContext 非対応（iPhoneミニアプリ等）のため、同梱のSalamander和音MP3（主要13クオリティ×4基準ルート=52本・1発同時発音）＋単音17本＋クリック2本を&lt;audio&gt;で再生します。';
        return '<div class="setting-row"><div><strong>現在の音源エンジン</strong>' +
          '<p class="small" id="settingsAudioStatus"><b>現在エンジン：</b><span id="settingsEngineName">' + engineName + '</span><br><b>AudioContext:</b> <span id="settingsAudioContextStatus" data-ac="' + (acStatus.available ? 'available' : (acStatus.error ? 'error' : 'none')) + '">' + acText + '</span>' +
          '<br><b>診断:</b> <span id="settingsAudioDiag" data-audio-elements="' + (ad.audioElements != null ? ad.audioElements : 0) + '" data-audio-session="' + escapeAttr(String(adSession)) + '" data-ctx="' + escapeAttr(String(adCtx)) + '">' + '&lt;audio&gt;生成数: ' + (ad.audioElements != null ? ad.audioElements : 0) + ' ／ audioSession: ' + escapeHtml(String(adSession)) + ' ／ ctx: ' + escapeHtml(String(adCtx)) + '</span></p>' +
          '<p class="small muted" id="settingsEngineDesc">' + descTxt + '</p></div><span class="badge ' + (eng === 'webaudio' ? 'soft' : 'warn') + '" id="settingsEngineBadge" data-engine="' + eng + '">' + (ENGINE_LABELS[eng] || ENGINE_LABELS.webaudio) + '</span>' +
          (initErr ? '<span class="badge warn engine-init-error" id="settingsEngineError" data-stage="' + escapeAttr(initErr.stage) + '" data-name="' + escapeAttr(initErr.name) + '" title="' + escapeAttr(initErr.stage + ': ' + initErr.message) + '">Web Audio初期化失敗: ' + escapeHtml(initErr.stage) + '（' + escapeHtml(initErr.name) + '）</span>' : '') + '</div>' +
          '<div class="setting-row"><div><strong>消音モードでも鳴らす</strong><p class="small muted">OFF（推奨）: iOSに楽器・UI効果音として登録（audioSession: ambient）し、Dynamic Island／Now Playingに再生バーを出さず、他の音楽再生とも共存させます。ただしマナーモード（消音スイッチON）では音が鳴りません。ON: 音楽として登録（playback）しマナーモードでも鳴りますが、Dynamic Islandに再生バーが出やすくなります。</p></div><button class="switch' + (s.silentModePlayback ? ' on' : '') + '" data-act="toggle-setting" data-key="silentModePlayback" role="switch" aria-checked="' + (!!s.silentModePlayback) + '" aria-label="消音モードでも鳴らす"><span></span></button></div>';
      })() +
      '<div class="setting-row column"><div><strong>音テスト（和音＋クリック）</strong><p class="small muted">和音（C4・E4・G4）とメトロノームのクリック音（hi / lo）を1回鳴らして、再生できるか診断します。</p></div>' +
      '<button class="btn tonal sm" data-act="audio-test" id="audioTestBtn">' + svgIcon('sound') + '音テスト（和音＋クリック）</button>' +
      '<div id="audioTestResult" class="inline-msg hidden" role="status"></div></div>' +
      '<div class="setting-row column"><div><strong>デフォルト楽器</strong><p class="small muted">ピアノは Salamander Grand Piano の実サンプル、他の3楽器は軽量シンセで鳴らします</p></div>' +
      '<div class="inst-grid">' + A.INSTRUMENTS.map(function (inst) {
        return '<button class="inst-card' + (s.instrument === inst ? ' active' : '') + '" data-act="inst-set" data-inst="' + inst + '" aria-pressed="' + (s.instrument === inst) + '"><strong>' + INST_LABELS[inst] + '</strong><small>' + ({ piano: 'Salamander実音（17音）', synth: 'Saw＋Tri 2オシレーター', eguitar: 'Square＋共有クランチ', aguitar: 'Triangle プラック' })[inst] + '</small></button>';
      }).join('') + '</div></div>' +
      '<div class="setting-row"><div><strong>マスター音量</strong><p class="small muted">音量 <span id="volumeVal">' + Math.round(s.volume * 100) + '</span>% ・ 変化は短いランプで滑らかに反映</p></div><input type="range" id="settingsVolume" class="vol-range" min="0" max="100" step="1" value="' + Math.round(s.volume * 100) + '" aria-label="マスター音量"></div>' +
      '<div class="setting-row"><div><strong>再生方式</strong><p class="small muted">コード全体再生 / アルペジオ再生</p></div><div class="seg" role="group" aria-label="再生方式">' +
      [['chord', 'コード'], ['arpeggio', 'アルペジオ']].map(function (o) { return '<button class="' + (s.playStyle === o[0] ? 'active' : '') + '" data-act="playstyle-set" data-value="' + o[0] + '" aria-pressed="' + (s.playStyle === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div></div>' +
      '<div class="setting-row"><div><strong>試聴</strong><p class="small muted">現在の楽器・音量・再生方式で Cmaj7 を再生</p></div><button class="btn tonal sm" data-act="test-audio">' + svgIcon('sound') + '試聴する</button></div>' +
      '<p class="tiny muted">エンジン: ' + (eng === 'webaudio' ? 'Web Audio（Salamander AudioBuffer・1音2ノード・ボイス上限16・15ms最古ボイス解放・onended即解放・ゼロ遅延リミッター・和音は全音同一start時刻・&lt;audio&gt;不使用）' : 'MP3フォールバック（AudioContext非対応または初期化エラー時のみ：Salamander和音MP3 13クオリティ×4基準ルート=52本を1本の&lt;audio&gt;で1発同時発音＋単音17音＋クリックhi/lo。未対応ボイシングは単音にフォールバック）') + ' ／ マイク判定: 将来対応予定（未実装）</p>' +
      '</div>';

    html += '<div class="settings-section card"><h2>学習設定</h2>' +
      '<div class="setting-row"><div><strong>カスタム制限時間（秒）</strong><p class="small muted">「自由設定」を選んだときの初期秒数（1〜300秒）。各モードの制限時間は独立して保存されます。</p></div>' +
      '<div class="custom-sec-row"><input type="number" id="settingsCustomSec" class="num-input" min="1" max="300" step="1" inputmode="numeric" value="' + s.customSec + '" aria-label="カスタム制限時間（秒）"><span class="small muted">秒</span></div></div>' +
      '<div class="setting-row"><div><strong>Web MIDI 判定</strong><p class="small muted">' + (MIDI.supported() ? '対応環境です。練習画面の「MIDIを接続」から利用できます（オプショナル）。' : 'この環境はWeb MIDI非対応です（手動判定をご利用ください）') + '</p></div><span class="badge ' + (MIDI.supported() ? 'soft' : 'warn') + '">' + (MIDI.supported() ? '対応' : '非対応') + '</span></div>' +
      '<div class="setting-row"><div><strong>マイク判定</strong><p class="small muted">音声からのコード判定は実装していません。手動判定またはWeb MIDI判定をご利用ください。</p></div><span class="badge warn">将来対応予定（未実装）</span></div>' +
      '</div>';

    html += '<div class="settings-section card"><h2>ChordTube・FinalEncore 仕様／規約メモ</h2>' +
      '<div class="memo-block" id="salamanderCredit"><h4>Salamander Grand Piano V3（ピアノ音源）</h4>' +
      '<ul class="small"><li><strong>Piano samples: Salamander Grand Piano V3 (Yamaha C5) by Alexander Holm, CC BY 3.0</strong></li>' +
      '<li>出典: <a href="https://sfzinstruments.github.io/pianos/salamander/" target="_blank" rel="noopener">https://sfzinstruments.github.io/pianos/salamander/</a> ／ ライセンス: <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener">CC BY 3.0</a></li>' +
      '<li>短3度間隔の公式配布MP3（C2〜C6・17音、Tone.js公式Salamanderセット）を取得し、先頭無音なし・2.8秒・末尾フェード・モノラル44.1kHz 96kbps MP3（合計約0.57MB）に変換して同梱しています。</li>' +
      '<li>和音用には、同じSalamander原本から ffmpeg で事前合成した1発同時発音のコードMP3（13クオリティ：maj/min/7/maj7/m7/sus4/sus2/add9/m7b5/dim/aug/6/dim7 × 4基準ルート C#/E/G/A#＝52本、1.8秒・44.1kHzモノラル64kbps・各約15KB・合計約0.77MB・末尾フェード）を <code>audio/chords/</code> に同梱しています。</li>' +
      '<li>iPhone等のMP3フォールバックでは、和音を1本の <code>&lt;audio&gt;.play()</code> で鳴らすため全構成音が同時に立ち上がります（全12ルートを playbackRate で±1半音以内に移調して再生）。スラッシュ／転回／テンション等の未対応ボイシングのみ単音サンプルの重ね再生にフォールバックします。</li>' +
      '<li>音域外・未デコードの音は最寄りのデコード済みサンプルを playbackRate で移調して再生します。CC BY 3.0 の氏名表示・出典表示をこの設定画面に記載しています。</li></ul></div>' +
      '<div class="memo-block"><h4>ChordTube（<a href="https://chordtube.net" target="_blank" rel="noopener">chordtube.net</a>）</h4>' +
      '<ul class="small"><li>利用規約（2026年12月13日更新）: プログラムによる自動大量取得・アクセス制限回避・営利目的利用・AI学習/蒸留目的の収集は禁止。公開APIの記載なし。</li>' +
      '<li>本アプリは無断スクレイピング・外部fetchを一切行いません。URLは参照リンクとして保存し、公式ページはリンクから手動で開きます。</li>' +
      '<li>コピー＆ペーストしたテキストをそのまま解析し、<code>FM7</code>, <code>Cadd9/E</code>, <code>F#m7-5</code>, <code>Am7(11)</code> 等の元表記を別形式へ変換しません。</li>' +
      '<li>ChordTubeのAI解析による推定コードには「推定」バッジ（ChordTube形式・AI解析推定データ）を明示します。</li></ul></div>' +
      '<div class="memo-block"><h4>FinalEncore（もももんが氏・物理モデルピアノ音源）</h4>' +
      '<ul class="small"><li>無料・任意支援。Windows / Mac 両対応（v1.3.4以降）、単体版 / VST3 / AU。作った音の商用・配信利用可、本体の再配布は不可。</li>' +
      '<li>VST3/AUプラグインはブラウザ内で直接ロードできないため、本アプリはUIと音源エンジンを <code>audio.js</code> に完全分離し、将来サンプル音源へ差し替えられるアダプタ構造（<code>ChordAudio.registerAdapter</code>）を備えています。</li>' +
      '<li>現在のピアノ音は Salamander Grand Piano V3（Yamaha C5）の実サンプル（AudioBuffer / MP3フォールバック）。FinalEncore等へ差し替える場合はアダプタ登録で対応できます。</li>' +
      '<li>iPhoneミニアプリWebViewなど<code>AudioContext</code>が存在しない環境では、同梱のSalamander短3度MP3（17音×1本）とクリック音（<code>audio/click-hi.mp3</code> / <code>audio/click-lo.mp3</code>）を<code>&lt;audio&gt;</code>で再生します。初回タップのアンロックはクリック2本＋最小限の音符1本程度に抑えます（全要素の同時再生はしません）。</li>' +
      '<li>参考: <a href="https://momomonga-audio.booth.pm/items/9305686" target="_blank" rel="noopener">BOOTH FinalEncore</a></li></ul></div>' +
      '</div>';

    html += '<div class="settings-section card" id="songdbLicenseSettings"><h2>楽曲コードDB データの出典・ライセンス</h2>' + buildSongDbLicenseHtml() + '</div>';

    html += '<div class="settings-section card" id="researchDocsSettings"><h2>研究・設計ドキュメント（AI解析の根拠）</h2>' +
      '<div class="setting-row"><div><strong>研究・設計ビューアを開く</strong><p class="small muted">モデル実測スコア・アブレーション・17ロールとG1〜G11・18開発マニュアル・141テーマ→24統合・ガバナンス要点を、検索と横スライドのタブ切替で閲覧します（タップ時のみ描画・練習画面と音源には影響なし）</p></div>' +
      '<button class="btn tonal sm" data-act="open-research-docs">' + svgIcon('book') + '開く</button></div></div>';

    html += '<div class="settings-section card"><h2>データのバックアップ／復元</h2>' +
      '<div class="setting-row"><div><strong>JSONバックアップを書き出す</strong><p class="small muted">設定・お気に入り・苦手・保存楽曲・進行・学習履歴・統計をまとめて保存</p></div><button class="btn tonal sm" data-act="backup-export">' + svgIcon('download') + '書き出す</button></div>' +
      '<div class="setting-row column"><div><strong>JSONバックアップを復元</strong><p class="small muted">ファイルを選ぶか、JSONを貼り付けてください。スキーマを検証し、不正なデータは適用しません。</p></div>' +
      '<div class="backup-controls"><label class="btn tonal sm file-btn">' + svgIcon('upload') + 'ファイルを選ぶ<input type="file" id="backupFile" accept="application/json,.json" hidden></label>' +
      '<button class="btn ghost sm" data-act="backup-restore-paste">貼り付けたJSONを復元</button></div>' +
      '<textarea id="backupPaste" rows="3" placeholder="バックアップJSONを貼り付け" spellcheck="false" aria-label="バックアップJSON"></textarea>' +
      '<div id="backupMsg" class="inline-msg hidden" role="status"></div></div>' +
      '</div>';

    html += '<div class="settings-section card danger-zone"><h2>学習データの初期化</h2>' +
      '<div class="setting-row"><div><strong>学習履歴・統計を初期化</strong><p class="small muted">練習履歴と習得状況・統計を削除します。設定・お気に入り・苦手マーク・保存した楽曲/進行は残ります。</p></div><button class="btn danger sm" data-act="reset-data">' + svgIcon('trash') + '学習データを初期化</button></div>' +
      '</div>';
    html += '<p class="tiny muted center">Chord Drill Studio v1.0 ・ オフライン完結（外部CDNなし） ・ マイク判定は将来対応予定（未実装）</p>';
    host.innerHTML = html;
    scheduleAudioDiagRefresh();
    // Pre-warm the 試聴 chord (Cmaj7) element for the MP3 fallback.
    try { if (A.prewarmChord) A.prewarmChord(chordMidiNotes(T.parseChord('Cmaj7'), state.settings.octave)); } catch (e) {}
  }
  function saveSettings() { lsSet(STORAGE.settings, state.settings); }

  /* ---------------------------------------------- audio self test */
  function runAudioTest() {
    var before = A.getDebugState();
    var beforeSeq = before.playErrorCount || 0;
    A.stopAll(15);
    A.unlock();
    var click1 = A.playClick(true);
    var played = A.playChord([60, 64, 67], { instrument: state.settings.instrument, velocity: 0.86 });
    var click2 = null;
    setTimeout(function () { click2 = A.playClick(false); }, 140);
    var engine = A.getEngine();
    var host = $('#audioTestResult');
    if (host) { host.className = 'inline-msg info'; host.textContent = '音テストを実行中…（和音＋クリック hi / lo）'; }
    setTimeout(function () {
      var dbg = A.getDebugState();
      var err = dbg.lastPlayError;
      var fresh = (dbg.playErrorCount || 0) > beforeSeq && err;
      var el = $('#audioTestResult');
      if (!el) return;
      var engLabel = ENGINE_LABELS[engine] || ENGINE_LABELS.webaudio;
      if (fresh) {
        var isBlocked = err.name === 'NotAllowedError';
        el.className = 'inline-msg error';
        el.textContent = '音テスト: 失敗（' + (err.what || 'audio') + ' / ' + err.name + '）— ' +
          (isBlocked ? '音がブロックされました。消音モードを解除し、もう一度画面をタップしてください。' : '同梱の音源ファイルを再生できませんでした。音源エンジンとファイルの有無を確認してください。') +
          (err.message ? ' 詳細: ' + err.message : '');
        showToast('音テスト: 失敗', 'error', isBlocked ? '消音モードを解除し、もう一度画面をタップしてください（NotAllowedError）。' : '音源を再生できませんでした（' + err.name + '）。');
      } else {
        var clickFiles = [];
        if (click1 && click1.ok) clickFiles.push(click1.file || 'click');
        if (click2 && click2.ok) clickFiles.push(click2.file || 'click');
        el.className = 'inline-msg success';
        el.textContent = '音テスト: 成功 — ' + engLabel + ' で和音（C4・E4・G4）×' + (played ? played.length : 0) + '音とクリック音（' + clickFiles.join(' / ') + '）を再生しました。';
        showToast('音テスト: 成功', 'success', engLabel + '：和音とクリック音を再生しました。');
      }
    }, 420);
  }

  /* ---------------------------------------------- backup / restore */
  function buildBackup(scope) {
    var base = { app: 'chord-drill-studio', schema: 1, exportedAt: new Date().toISOString() };
    if (scope === 'songs') {
      base.songs = state.songs.slice();
      base.customProgressions = state.customProgs.slice();
      return base;
    }
    base.settings = Object.assign({}, state.settings);
    base.favs = state.favs.slice();
    base.weak = state.weak.slice();
    base.songs = state.songs.slice();
    base.customProgressions = state.customProgs.slice();
    base.history = state.history.slice();
    base.stats = {};
    Object.keys(state.stats).forEach(function (k) { base.stats[k] = normalizeStat(state.stats[k], k); });
    base.modeConfigs = {
      practice: Object.assign({}, state.modeCfg.practice),
      theory: Object.assign({}, state.modeCfg.theory),
      mix: Object.assign({}, state.modeCfg.mix)
    };
    return base;
  }
  function validateBackup(obj) {
    var errors = [];
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      return { ok: false, errors: ['JSONの最上位はオブジェクトである必要があります。'] };
    }
    if (obj.app != null && obj.app !== 'chord-drill-studio') errors.push('このアプリのバックアップではありません（app="' + obj.app + '"。app は "chord-drill-studio" である必要があります）。');
    if (obj.schema != null && obj.schema !== 1) errors.push('未対応のスキーマバージョンです（schema=' + obj.schema + '。対応は 1 です）。');
    var known = ['settings', 'favs', 'weak', 'songs', 'customProgressions', 'history', 'stats', 'modeConfigs'];
    if (!known.some(function (k) { return obj[k] != null; })) errors.push('バックアップ対象のデータが見つかりません（settings / songs / history などが必要です）。');
    if (obj.settings != null) {
      if (typeof obj.settings !== 'object' || Array.isArray(obj.settings)) errors.push('settings はオブジェクトである必要があります。');
      else {
        if (obj.settings.theme != null && ['system', 'light', 'dark'].indexOf(obj.settings.theme) < 0) errors.push('settings.theme は system / light / dark のいずれかである必要があります。');
        if (obj.settings.instrument != null && A.INSTRUMENTS.indexOf(obj.settings.instrument) < 0) errors.push('settings.instrument は piano / synth / eguitar / aguitar のいずれかである必要があります。');
        if (obj.settings.volume != null && (typeof obj.settings.volume !== 'number' || obj.settings.volume < 0 || obj.settings.volume > 1)) errors.push('settings.volume は 0〜1 の数値である必要があります。');
        if (obj.settings.octave != null && (!Number.isInteger(obj.settings.octave) || obj.settings.octave < 1 || obj.settings.octave > 6)) errors.push('settings.octave は 1〜6 の整数である必要があります。');
        if (obj.settings.customSec != null && (typeof obj.settings.customSec !== 'number' || obj.settings.customSec < 1 || obj.settings.customSec > 300)) errors.push('settings.customSec は 1〜300 の数値である必要があります。');
        if (obj.settings.keyboardHands != null && ['right', 'both'].indexOf(obj.settings.keyboardHands) < 0) errors.push('settings.keyboardHands は right / both のいずれかである必要があります。');
      }
    }
    if (obj.favs != null && (!Array.isArray(obj.favs) || !obj.favs.every(function (x) { return typeof x === 'string'; }))) errors.push('favs は文字列の配列である必要があります。');
    if (obj.weak != null && (!Array.isArray(obj.weak) || !obj.weak.every(function (x) { return typeof x === 'string'; }))) errors.push('weak は文字列の配列である必要があります。');
    if (obj.history != null) {
      if (!Array.isArray(obj.history)) errors.push('history は配列である必要があります。');
      else obj.history.forEach(function (h, i) {
        if (!h || typeof h !== 'object' || typeof h.chord !== 'string' || typeof h.ok !== 'boolean' || typeof h.ms !== 'number' || !isFinite(h.ms)) errors.push('history[' + i + '] の形式が不正です（chord:文字列, ok:真偽値, ms:数値 が必要）。');
      });
    }
    if (obj.songs != null) {
      if (!Array.isArray(obj.songs)) errors.push('songs は配列である必要があります。');
      else obj.songs.forEach(function (s, i) {
        if (!s || typeof s !== 'object') { errors.push('songs[' + i + '] がオブジェクトではありません。'); return; }
        if (typeof s.id !== 'string' || !s.id) errors.push('songs[' + i + '].id がありません。');
        if (typeof s.title !== 'string') errors.push('songs[' + i + '].title は文字列である必要があります。');
        if (typeof s.text !== 'string') errors.push('songs[' + i + '].text は文字列である必要があります。');
        if (s.key != null && s.key !== '' && !T.parseKey(s.key)) errors.push('songs[' + i + '].key「' + s.key + '」は不正なキーです（例: C, Am）。');
        if (s.bpm != null && (typeof s.bpm !== 'number' || s.bpm < 40 || s.bpm > 300)) errors.push('songs[' + i + '].bpm は 40〜300 の数値である必要があります。');
      });
    }
    if (obj.customProgressions != null) {
      if (!Array.isArray(obj.customProgressions)) errors.push('customProgressions は配列である必要があります。');
      else obj.customProgressions.forEach(function (p, i) {
        if (!p || typeof p !== 'object') { errors.push('customProgressions[' + i + '] がオブジェクトではありません。'); return; }
        if (typeof p.id !== 'string' || !p.id) errors.push('customProgressions[' + i + '].id がありません。');
        if (typeof p.name !== 'string' || !p.name) errors.push('customProgressions[' + i + '].name がありません。');
        if (!Array.isArray(p.chords) || !p.chords.length || !p.chords.every(function (c) { return typeof c === 'string'; })) errors.push('customProgressions[' + i + '].chords は1つ以上の文字列配列である必要があります。');
        if (p.key != null && p.key !== '' && !T.parseKey(p.key)) errors.push('customProgressions[' + i + '].key「' + p.key + '」は不正なキーです。');
        if (p.bpm != null && (typeof p.bpm !== 'number' || p.bpm < 40 || p.bpm > 300)) errors.push('customProgressions[' + i + '].bpm は 40〜300 の数値である必要があります。');
      });
    }
    if (obj.stats != null) {
      if (typeof obj.stats !== 'object' || Array.isArray(obj.stats)) errors.push('stats はオブジェクトである必要があります。');
      else Object.keys(obj.stats).forEach(function (k) {
        var st = obj.stats[k];
        if (!st || typeof st !== 'object' || Array.isArray(st)) { errors.push('stats["' + k + '"] がオブジェクトではありません。'); return; }
        ['n', 'correct', 'wrong', 'streak', 'totalTime', 'avgTime'].forEach(function (f) {
          if (st[f] != null && (typeof st[f] !== 'number' || !isFinite(st[f]) || st[f] < 0)) errors.push('stats["' + k + '"].' + f + ' は0以上の数値である必要があります。');
        });
      });
    }
    if (obj.modeConfigs != null) {
      if (typeof obj.modeConfigs !== 'object' || Array.isArray(obj.modeConfigs)) errors.push('modeConfigs はオブジェクトである必要があります。');
      else ['practice', 'theory', 'mix'].forEach(function (m) {
        if (obj.modeConfigs[m] != null && (typeof obj.modeConfigs[m] !== 'object' || Array.isArray(obj.modeConfigs[m]))) errors.push('modeConfigs.' + m + ' はオブジェクトである必要があります。');
      });
    }
    return { ok: errors.length === 0, errors: errors };
  }
  function applyBackup(obj, opts) {
    opts = opts || {};
    var merge = !!opts.merge;
    if (obj.settings && typeof obj.settings === 'object') {
      state.settings = Object.assign({}, DEFAULT_SETTINGS, state.settings, obj.settings);
      state.settings.octave = clamp(Math.round(state.settings.octave), 1, 6);
      state.settings.volume = clamp(state.settings.volume, 0, 1);
      state.settings.customSec = clamp(Math.round(state.settings.customSec), 1, 300);
      if (state.settings.keyboardHands !== 'both') state.settings.keyboardHands = 'right';
      saveSettings(); applyTheme(); A.setInstrument(state.settings.instrument); A.setVolume(state.settings.volume);
      try { if (A.setAudioSessionMode) A.setAudioSessionMode(state.settings.silentModePlayback ? 'playback' : 'ambient'); } catch (e) {}
      state.practice.hintKeys = !!state.settings.hintKeyboard; state.practice.hintFret = !!state.settings.hintFretboard;
    }
    if (Array.isArray(obj.favs)) { state.favs = obj.favs.slice(); lsSet(STORAGE.favs, state.favs); }
    if (Array.isArray(obj.weak)) { state.weak = obj.weak.slice(); lsSet(STORAGE.weak, state.weak); }
    if (Array.isArray(obj.songs)) {
      if (merge) {
        obj.songs.forEach(function (s) {
          var idx = state.songs.findIndex(function (x) { return x.id === s.id; });
          if (idx >= 0) state.songs[idx] = s; else state.songs.push(s);
        });
      } else state.songs = obj.songs.slice();
      lsSet(STORAGE.songs, state.songs);
    }
    if (Array.isArray(obj.customProgressions)) {
      if (merge) {
        obj.customProgressions.forEach(function (p) {
          var idx = state.customProgs.findIndex(function (x) { return x.id === p.id; });
          if (idx >= 0) state.customProgs[idx] = p; else state.customProgs.push(p);
        });
      } else state.customProgs = obj.customProgressions.slice();
      lsSet(STORAGE.progressions, state.customProgs);
    }
    if (Array.isArray(obj.history)) {
      state.history = obj.history.slice(-400);
      lsSet(STORAGE.history, state.history);
    }
    if (obj.stats && typeof obj.stats === 'object') {
      if (!merge) {
        Object.keys(state.stats).forEach(function (k) { lsRemove(STORAGE.stat(k)); });
        state.stats = {};
      }
      Object.keys(obj.stats).forEach(function (k) {
        var st = normalizeStat(obj.stats[k], k);
        state.stats[k] = st;
        lsSet(STORAGE.stat(k), st);
      });
    }
    if (obj.modeConfigs && typeof obj.modeConfigs === 'object') {
      ['practice', 'theory', 'mix'].forEach(function (m) {
        if (obj.modeConfigs[m] && typeof obj.modeConfigs[m] === 'object') {
          state.modeCfg[m] = Object.assign({}, DEFAULT_MODE_CFG[m], obj.modeConfigs[m]);
          saveModeCfg(m);
        }
      });
    }
  }
  function restoreBackupFromText(text, opts) {
    opts = opts || {};
    var parsed;
    try { parsed = JSON.parse(text); }
    catch (e) { return { ok: false, errors: ['JSONの構文が正しくありません: ' + e.message + '。ファイルが壊れていないか確認してください。'] }; }
    var v = validateBackup(parsed);
    if (!v.ok) return { ok: false, errors: v.errors };
    applyBackup(parsed, opts);
    return { ok: true, errors: [] };
  }
  function downloadFile(filename, text) {
    try {
      var blob = new Blob([text], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = filename; a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { try { a.remove(); } catch (e) {} URL.revokeObjectURL(url); }, 1500);
      return true;
    } catch (e) {
      showToast('書き出しに失敗しました', 'error', 'ブラウザのダウンロード機能が制限されている可能性があります。');
      return false;
    }
  }

  /* ==================================================== AI ANALYSIS (Stage 1)
     Offline scratch-trained models bundled in ai-bundle.js + docs-bundle.js.
     The AI tab is built lazily; the research docs viewer only creates its DOM
     when the user taps it (no effect on practice / audio startup). */
  var AI_SAMPLE_TEXT = 'Aメロ\nC　G　Am　F\nC　F　G　Em\nサビ\nAm　F　G　C　C';
  var aiState = {
    text: AI_SAMPLE_TEXT, lastResult: null, lastError: null,
    textHash: null, attribution: null, linkedSources: [],
    yt: null, audioReport: null, audioHash: null,
    lastExportJSON: null, lastExportCSV: null, lastExportMIDI: null,
    _debounce: 0
  };
  var researchDocState = { tab: 'status', query: '' };

  function aiPct(x, d) {
    if (x == null || isNaN(x)) return '—';
    return (Number(x) * 100).toFixed(d == null ? 1 : d) + '%';
  }
  function aiNum(x, d) {
    if (x == null || isNaN(x)) return '—';
    return Number(x).toFixed(d == null ? 3 : d);
  }
  function aiBar(p, tone) {
    var pct = Math.max(0, Math.min(100, Math.round((Number(p) || 0) * 1000) / 10));
    return '<span class="ai-bar"><span class="ai-bar-fill ' + (tone || '') + '" style="width:' + pct + '%"></span></span>';
  }
  function aiMsg(text, type) {
    var el = $('#aiMsg'); if (!el) return;
    if (!text) { el.className = 'inline-msg hidden'; el.textContent = ''; return; }
    el.className = 'inline-msg ' + (type || 'info');
    el.textContent = text;
  }
  function aiExportMsg(text, type) {
    var el = $('#aiExportMsg'); if (!el) return;
    if (!text) { el.className = 'inline-msg hidden'; el.textContent = ''; return; }
    el.className = 'inline-msg ' + (type || 'info');
    el.textContent = text;
  }

  function ensureAIPanel() {
    var host = $('#panel-ai');
    if (!host) return;
    if (host.dataset.built !== '1') {
      host.dataset.built = '1';
      host.innerHTML =
        '<div class="card ai-card" id="aiInputCard">' +
          '<div class="row-between ai-head"><h3>AI解析（コード進行テキスト）</h3><span class="badge tonal">学習済みモデル・オフライン</span></div>' +
          '<p class="small muted">コード進行テキストを入力・貼り付けると即座に、キー推定（ルール＋キーMLP＋転調検出）、ローマ数字＆和声機能（ルール＋機能MLP確率）、定番コード進行検出、次コード予測 Top-5、ジャンル推定（jazz / folk / pop / rock の学習済み確率＋J-POP / アニソン・ボカロは未学習の理論親和度参考値）、難易度を表示します。すべて端末内のオフラインJS推論で、MLPはルール分析を上書きせず併記します。</p>' +
          '<label class="field-block">コード進行テキスト（ChordTubeのコピペ・手入力）' +
            '<textarea id="aiText" rows="6" spellcheck="false" placeholder="Aメロ&#10;C　G/B　Am　F&#10;F　G　Em　Am"></textarea></label>' +
          '<div class="card-actions">' +
            '<button class="btn primary sm" data-act="ai-run">' + svgIcon('chart') + '解析する</button>' +
            '<button class="btn tonal sm" data-act="ai-sample">サンプルを入れる</button>' +
            '<button class="btn ghost sm" data-act="ai-clear">クリア</button>' +
            '<button class="btn ghost sm" data-act="open-research-docs">' + svgIcon('book') + '研究・設計を見る</button>' +
          '</div>' +
          '<div id="aiMsg" class="inline-msg hidden" role="status"></div>' +
          '<div id="aiResults" class="ai-results"></div>' +
        '</div>' +
        '<div class="card ai-card" id="aiSourceCard">' +
          '<div class="row-between ai-head"><h3>URL / 音声（正規入力）</h3><span class="badge soft">外部取得なし</span></div>' +
          '<div class="ai-gate" id="aiGateNotice"><strong>正規音声取得ゲート：</strong>YouTubeの無断音声ダウンロード（スクレイピング／リッパー等）は利用規約・DRM遵守のため<strong>非対応</strong>です。URLは11文字の動画ID正規化・ローカル重複判定・出典記録にのみ使用し、動画ページや音声の取得は行いません。解析する音声は、<strong>ご自身が権利を持つローカル音声ファイル（WAV / MP3 / FLAC）</strong>を選択してください。</div>' +
          '<label class="field-block">YouTube URL（watch?v= / youtu.be/ / shorts/ / live/ / embed/ の5形式）' +
            '<input id="aiYtUrl" type="url" inputmode="url" autocomplete="off" placeholder="https://www.youtube.com/watch?v=..." aria-label="YouTube URL"></label>' +
          '<div class="card-actions">' +
            '<button class="btn tonal sm" data-act="ai-yt-check">' + svgIcon('link') + 'URLを確認して記録</button>' +
            '<button class="btn ghost sm" data-act="ai-yt-clear">ローカルURL履歴をクリア</button>' +
          '</div>' +
          '<div id="aiYtResult" class="ai-subresult"></div>' +
          '<div class="ai-divider"></div>' +
          '<label class="field-block">ローカル音声ファイル（WAV / MP3 / FLAC・ユーザー提供）' +
            '<input id="aiAudioFile" type="file" accept=".wav,.mp3,.flac,audio/wav,audio/x-wav,audio/mpeg,audio/flac" aria-label="音声ファイルを選択"></label>' +
          '<p class="tiny muted">WAVはRIFFヘッダーと波形を直接検査（長さ・無音率・クリッピング率・推定ノイズフロア）。MP3 / FLACはヘッダーから読める範囲のみ表示し、波形メトリクスは「未解析」と明記します（解析済みと偽りません）。ファイルは端末内だけで処理し、外部送信しません。</p>' +
          '<div id="aiAudioReport" class="ai-subresult"></div>' +
          '<div class="ai-divider"></div>' +
          '<h4 class="ai-subhead">Source Attribution（由来・ハッシュ・モデル版・ライセンス）</h4>' +
          '<div id="aiAttribution" class="ai-attribution"></div>' +
          '<div class="card-actions ai-export-actions">' +
            '<button class="btn primary sm" data-act="ai-export-json-dl">' + svgIcon('download') + 'JSONダウンロード</button>' +
            '<button class="btn tonal sm" data-act="ai-export-json-copy">' + svgIcon('copy') + 'JSONコピー</button>' +
            '<button class="btn primary sm" data-act="ai-export-csv-dl">' + svgIcon('download') + 'CSVダウンロード</button>' +
            '<button class="btn tonal sm" data-act="ai-export-csv-copy">' + svgIcon('copy') + 'CSVコピー</button>' +
            '<button class="btn primary sm" data-act="ai-export-midi-dl">' + svgIcon('download') + 'MIDIダウンロード（.mid）</button>' +
          '</div>' +
          '<div id="aiExportMsg" class="inline-msg hidden" role="status"></div>' +
          '<label class="field-block ai-export-out-wrap hidden" id="aiExportOutWrap">書き出しテキスト（この欄を長押し・選択してコピーできます）' +
            '<textarea id="aiExportOut" rows="6" readonly spellcheck="false" class="ai-export-out"></textarea></label>' +
        '</div>';
      var ta = $('#aiText'); if (ta) ta.value = aiState.text;
    }
    if (aiState.lastResult) renderAIResults();
    else aiAnalyze();
    renderAIAttribution();
    if (aiState.yt) renderAIYt(aiState.yt);
    if (aiState.audioReport) renderAIAudioReport();
  }

  function aiAnalyze() {
    if (!AIT || !AM || !HM || !GM || !NP) {
      aiMsg('AIモデル（ai-bundle.js）が読み込まれていません。', 'error');
      return;
    }
    var ta = $('#aiText');
    var text = ta ? ta.value : aiState.text;
    aiState.text = text;
    if (!text || !text.trim()) {
      aiState.lastResult = null; aiState.lastError = null;
      var host0 = $('#aiResults'); if (host0) host0.innerHTML = '';
      aiMsg('コード進行テキストを入力してください（例: C G Am F）。', 'info');
      renderAIAttribution();
      return;
    }
    try {
      var res = AIT.analyzeText(text);
      if (!res.ok) {
        aiState.lastResult = null; aiState.lastError = 'no_chords';
        var host1 = $('#aiResults'); if (host1) host1.innerHTML = '';
        aiMsg('コードを1つも認識できませんでした。コード名（C, Am7, FM7, G/B など）を含むテキストを入力してください。', 'error');
        return;
      }
      aiState.lastResult = res;
      aiState.lastError = null;
      aiMsg('', 'info');
      aiState.textHash = null;
      renderAIResults();
      aiEnsureAttribution();
    } catch (e) {
      aiState.lastResult = null; aiState.lastError = String(e && e.message || e);
      aiMsg('解析中にエラーが発生しました: ' + aiState.lastError, 'error');
    }
  }

  function renderAIResults() {
    var host = $('#aiResults');
    if (!host) return;
    var res = aiState.lastResult;
    if (!res) { host.innerHTML = ''; return; }
    var a = res.analysis || {};
    var g = res.genre || null;
    var nk = a.neural && a.neural.key ? a.neural.key : null;
    var nf = (a.neural && a.neural.functions) || [];
    var nn = a.neural && a.neural.next ? a.neural.next : null;
    var key = a.key || {};
    var html = '';

    /* ---- key ---- */
    var top3 = nk && nk.top3 ? nk.top3 : [];
    html += '<section class="ai-section" id="aiKeySection">' +
      '<div class="ai-sec-head"><h4>キー推定</h4><span class="badge soft">ルール＋キーMLP＋転調検出</span></div>' +
      '<div class="ai-kv-grid">' +
        '<div class="ai-kv"><span class="muted small">ルール推定</span><strong id="aiKeyRule">' + escapeHtml(key.name || '—') + '</strong><small class="muted">信頼度 ' + aiPct(key.confidence) + (key.score != null ? ' ・ スコア ' + key.score : '') + '</small></div>' +
        '<div class="ai-kv"><span class="muted small">キーMLP Top-1（24クラス）</span><strong id="aiKeyMlpTop">' + (nk && nk.top ? escapeHtml(nk.top.name) + ' <span class="ai-prob-num">' + aiPct(nk.top.prob) + '</span>' : '—') + '</strong><small class="muted">学習済み確率（補助。ルールを上書きしない）</small></div>' +
      '</div>' +
      '<div class="ai-bars" id="aiKeyMlpTop3">' + top3.map(function (r) {
        return '<div class="ai-bar-row"><span class="ai-bar-label">' + escapeHtml(r.name) + '</span>' + aiBar(r.prob, 'primary') + '<span class="ai-bar-val">' + aiPct(r.prob) + '</span></div>';
      }).join('') + '</div>' +
      '<div class="ai-note" id="aiModulations"><strong>転調検出:</strong> ' + ((a.modulations && a.modulations.length) ? a.modulations.length + '回 — ' + a.modulations.map(function (m) { return 'コード#' + (m.atChordIndex + 1) + ' → ' + escapeHtml(m.name); }).join(' / ') : '0回（単一キー）') + '</div>' +
    '</section>';

    /* ---- chord table ---- */
    var chords = a.chords || [];
    html += '<section class="ai-section" id="aiChordSection">' +
      '<div class="ai-sec-head"><h4>ローマ数字＆和声機能</h4><span class="badge soft">ルール＋機能MLP</span></div>' +
      '<div class="rd-table-wrap"><table class="rd-table ai-chord-table" id="aiChordTable"><thead><tr><th>#</th><th>コード</th><th>ローマ数字</th><th>機能（ルール）</th><th>機能MLP Top（確率）</th></tr></thead><tbody>' +
      chords.map(function (c, i) {
        var f = nf[i] && nf[i].neural ? nf[i].neural : null;
        return '<tr>' +
          '<td>' + (i + 1) + '</td>' +
          '<td><strong>' + renderColoredChord(c.raw || c.chord || '') + '</strong></td>' +
          '<td>' + escapeHtml(c.roman || '—') + '</td>' +
          '<td>' + escapeHtml(c.functionRule || '—') + ' <small class="muted">' + escapeHtml(c.functionLabel || '') + '</small></td>' +
          '<td>' + (f ? escapeHtml(f.top) + ' <small class="muted">' + aiPct(f.confidence) + '</small>' : '—') + '</td>' +
        '</tr>';
      }).join('') +
      '</tbody></table></div></section>';

    /* ---- patterns ---- */
    var pats = a.patterns || [];
    html += '<section class="ai-section" id="aiPatternsSection">' +
      '<div class="ai-sec-head"><h4>定番コード進行検出</h4><span class="badge soft">王道 / カノン / 小室 / 丸サ / pop-punk / II-V-I / ブルース / 逆循環 / クリシェ</span></div>' +
      (pats.length ? '<div class="ai-pattern-list" id="aiPatternList">' + pats.map(function (p) {
        return '<span class="ai-pattern-chip">' + escapeHtml(p.name) + ' <small>#' + (p.start + 1) + '–' + p.end + ' ' + escapeHtml(p.desc || '') + '</small></span>';
      }).join('') + '</div>' : '<p class="small muted" id="aiPatternList">定番進行パターンは検出されませんでした。</p>') +
    '</section>';

    /* ---- next chord top5 ---- */
    var preds = nn && nn.predictions ? nn.predictions.slice(0, 5) : [];
    html += '<section class="ai-section" id="aiNextSection">' +
      '<div class="ai-sec-head"><h4>次コード予測 Top-5</h4><span class="badge soft">次コードMLP（タップで追加・試聴）</span></div>' +
      '<div class="ai-next-list" id="aiNextList">' + preds.map(function (p, i) {
        return '<div class="ai-next-row">' +
          '<span class="ai-next-rank">' + (i + 1) + '</span>' +
          '<span class="ai-next-chord"><strong>' + renderColoredChord(p.exampleChord || '') + '</strong> <small class="muted">' + escapeHtml(p.degreeLabel || '') + ' / ' + escapeHtml(p.family || '') + '</small></span>' +
          aiBar(p.prob, 'accent') + '<span class="ai-bar-val">' + aiPct(p.prob) + '</span>' +
          '<span class="ai-next-btns"><button class="btn tonal xs" data-act="ai-next-add" data-chord="' + escapeAttr(p.exampleChord || '') + '">＋追加</button>' +
          '<button class="btn ghost xs" data-act="ai-next-play" data-chord="' + escapeAttr(p.exampleChord || '') + '">' + svgIcon('sound') + '試聴</button></span>' +
        '</div>';
      }).join('') + '</div></section>';

    /* ---- genre ---- */
    if (g) {
      var classes = g.trained_classes || ['jazz', 'folk', 'pop', 'rock'];
      var labels = g.class_labels_jp || {};
      var probs = g.probabilities || {};
      var tf = g.explanation && g.explanation.topFeatures ? g.explanation.topFeatures.slice(0, 8) : [];
      var aff = g.theoreticalAffinity || {};
      var affScores = aff.scores || {};
      html += '<section class="ai-section" id="aiGenreSection">' +
        '<div class="ai-sec-head"><h4>ジャンル推定</h4><span class="badge soft">学習済み4クラスMLP＋未学習の参考値</span></div>' +
        '<p class="small muted">和声スタイル推定（学習済み: jazz / folk / pop / rock）。出力は<strong>未校正のソフトマックス</strong>です。</p>' +
        '<div class="ai-bars" id="aiGenreProbs">' + classes.map(function (cl) {
          var p = (probs[cl] != null) ? probs[cl] : 0;
          return '<div class="ai-bar-row"><span class="ai-bar-label">' + escapeHtml(cl) + (labels[cl] ? ' <small class="muted">' + escapeHtml(labels[cl]) + '</small>' : '') + '</span>' + aiBar(p, 'genre') + '<span class="ai-bar-val">' + aiPct(p, 2) + '</span></div>';
        }).join('') + '</div>' +
        '<div class="ai-note" id="aiGenreTop"><strong>推定 Top:</strong> ' + escapeHtml((g.top && (g.top.label_jp || g.top.genre)) || '—') + '（' + escapeHtml((g.top && g.top.genre) || '') + ' / ' + aiPct(g.top && g.top.prob) + '）</div>' +
        '<h5 class="ai-minihead">根拠特徴量（一次近似・上位8）</h5>' +
        '<div class="ai-feature-chips" id="aiGenreFeatures">' + tf.map(function (f) {
          var v = Number(f.contribution) || 0;
          return '<span class="ai-feature-chip">' + escapeHtml(f.feature || '') + ' <b>' + (v >= 0 ? '+' : '') + v.toFixed(3) + '</b></span>';
        }).join('') + '</div>' +
        '<div class="ai-affinity" id="aiAffinityBox">' +
          '<h5 class="ai-minihead">J-POP / アニソン・ボカロ 親和度（未学習・理論ベース参考値）</h5>' +
          '<p class="tiny muted">trained:false — 学習済み確率とは別物です。実ラベル付き学習データがないため分類器には含まれていません。</p>' +
          '<div class="ai-bars">' + Object.keys(affScores).map(function (k) {
            return '<div class="ai-bar-row"><span class="ai-bar-label">' + escapeHtml(k) + ' <small class="muted">参考値</small></span>' + aiBar(affScores[k], 'warn') + '<span class="ai-bar-val">' + aiNum(affScores[k], 3) + '</span></div>';
          }).join('') + '</div>' +
          (aff.evidence && aff.evidence.length ? '<ul class="ai-evidence-list small">' + aff.evidence.map(function (e) { return '<li>' + escapeHtml(e) + '</li>'; }).join('') + '</ul>' : '') +
        '</div>' +
        '<p class="tiny muted" id="aiGenreDisclaimer">' + escapeHtml(g.disclaimer || '') + '</p>' +
      '</section>';
    }

    /* ---- difficulty ---- */
    var diff = a.difficulty || {};
    html += '<section class="ai-section" id="aiDifficultySection">' +
      '<div class="ai-sec-head"><h4>難易度スコア</h4><span class="badge tonal" id="aiDifficultyLevel">' + escapeHtml(diff.level || '—') + '</span></div>' +
      '<div class="ai-note"><strong>スコア:</strong> ' + (diff.score != null ? diff.score : '—') + ' / 100</div>' +
      (diff.reasons && diff.reasons.length ? '<ul class="ai-evidence-list small">' + diff.reasons.map(function (r) { return '<li>' + escapeHtml(r) + '</li>'; }).join('') + '</ul>' : '') +
    '</section>';

    /* ---- evidence separation ---- */
    html += '<section class="ai-section ai-evidence" id="aiEvidenceSection">' +
      '<div class="ai-sec-head"><h4>音響 / 理論の分離表示</h4><span class="badge warn">未確認の推測を事実扱いしない</span></div>' +
      '<ul class="ai-evidence-list small">' +
        '<li><strong>入力:</strong> コード進行テキスト（記号・ユーザー入力）— 音響観測ではありません。</li>' +
        '<li><strong>ルール理論分析:</strong> キー / ローマ数字 / 和声機能 / 定番進行 / 難易度（決定論的）。</li>' +
        '<li><strong>学習済みMLP:</strong> キー・機能・次コード・ジャンルは確率の補助情報で、ルール結果を上書きしません。</li>' +
        '<li><strong>音響観測:</strong> 未実行（このテキスト解析では音声を解析していません）。</li>' +
        '<li><strong>J-POP / アニソン・ボカロ親和度:</strong> 未学習の理論ベース参考値（trained:false）であり、学習済み確率ではありません。</li>' +
      '</ul>' +
    '</section>';

    host.innerHTML = html;
  }

  /* ------------------------------------------- source attribution (AI) */
  function aiBaseInputDetail() {
    var text = aiState.text || '';
    return {
      chars: text.length, lines: text.split(/\n/).length,
      chordCount: aiState.lastResult ? aiState.lastResult.chordCount : 0,
      preview: text.slice(0, 80)
    };
  }
  function aiAnalysisSettings() {
    return {
      engine: 'local-js-offline', keyHint: null, parser: 'notation_parser(auto)',
      neuralAux: true, genreCalibration: 'uncalibrated-softmax',
      evidenceSeparation: true, youtubeAudioDownload: 'not-supported (terms/DRM)'
    };
  }
  function aiEnsureAttribution() {
    if (!AIT) return Promise.resolve(null);
    return AIT.hashText(aiState.text || '').then(function (h) {
      aiState.textHash = h;
      aiState.attribution = AIT.buildAttribution({
        sourceType: 'manual_text', sourceDetail: aiBaseInputDetail(), hash: h,
        linkedSources: aiState.linkedSources.slice(), settings: aiAnalysisSettings()
      });
      renderAIAttribution();
      return aiState.attribution;
    });
  }
  function aiRebuildAttribution() {
    if (!AIT) return null;
    var h = aiState.textHash || AIT.quickHashBytes(aiState.text || '');
    aiState.attribution = AIT.buildAttribution({
      sourceType: 'manual_text', sourceDetail: aiBaseInputDetail(), hash: h,
      linkedSources: aiState.linkedSources.slice(), settings: aiAnalysisSettings()
    });
    renderAIAttribution();
    return aiState.attribution;
  }
  function renderAIAttribution() {
    var host = $('#aiAttribution'); if (!host) return;
    var at = aiState.attribution;
    if (!at) {
      host.innerHTML = '<p class="small muted">解析すると、入力由来・ハッシュ・モデル版・解析設定・処理日時・ライセンス状態がここに記録されます。</p>';
      return;
    }
    var h = at.input_hash || {};
    var mv = at.model_versions || {};
    var ls = at.license_status || {};
    var html = '<div class="ai-attr-grid" id="aiAttrBox" data-hash-algo="' + escapeAttr(h.algorithm || '') + '">' +
      '<div class="ai-kv"><span class="muted small">入力由来</span><strong>' + escapeHtml(at.source_type) + '</strong><small class="muted">' + (at.source_detail && at.source_detail.chars != null ? at.source_detail.chars + '文字 / ' + at.source_detail.lines + '行 / ' + (at.source_detail.chordCount || 0) + 'コード' : '') + '</small></div>' +
      '<div class="ai-kv"><span class="muted small">入力ハッシュ（' + escapeHtml(h.algorithm || '—') + '）</span><code id="aiAttrHash" class="ai-hash">' + escapeHtml(h.hex || '—') + '</code><small class="muted">' + escapeHtml(h.computedBy || '') + '</small></div>' +
      '<div class="ai-kv"><span class="muted small">モデル版</span><code id="aiAttrModels" class="ai-hash">' + escapeHtml('harmony=' + (mv.harmony || '') + ', genre=' + (mv.genre || '') + ', notation_parser=' + (mv.notation_parser || '') + ', analyzer=' + (mv.analyzer || '') + ', audio_ace_browser=' + (mv.audio_ace_browser || '')) + '</code></div>' +
      '<div class="ai-kv"><span class="muted small">解析設定</span><code class="ai-hash">' + escapeHtml(JSON.stringify(at.analysis_settings || {})) + '</code></div>' +
      '<div class="ai-kv"><span class="muted small">処理日時</span><span id="aiAttrTime">' + escapeHtml(at.processed_at) + '</span></div>' +
      '<div class="ai-kv"><span class="muted small">ライセンス状態</span><ul class="ai-license-list small">' + Object.keys(ls).map(function (k) { return '<li><strong>' + escapeHtml(k) + ':</strong> ' + escapeHtml(ls[k]) + '</li>'; }).join('') + '</ul></div>' +
      (at.linked_sources && at.linked_sources.length ? '<div class="ai-kv"><span class="muted small">リンクされた由来（' + at.linked_sources.length + '件）</span><ul class="ai-license-list small" id="aiAttrLinked">' + at.linked_sources.map(function (s) {
        var d = s.detail || {};
        return '<li><strong>' + escapeHtml(s.type) + ':</strong> ' + escapeHtml(s.type === 'youtube_url' ? ('ID ' + d.videoId + ' / ' + d.normalizedUrl) : (d.fileName || '')) + ' — hash ' + escapeHtml((s.hash && s.hash.algorithm) || '?') + ':' + escapeHtml((s.hash && s.hash.hex || '').slice(0, 24)) + '…</li>';
      }).join('') + '</ul></div>' : '') +
    '</div>';
    host.innerHTML = html;
  }

  /* ------------------------------------------- YouTube URL check (offline) */
  function renderAIYt(rec) {
    var host = $('#aiYtResult'); if (!host) return;
    if (!rec) { host.innerHTML = ''; return; }
    if (!rec.ok) {
      host.innerHTML = '<div class="inline-msg error" id="aiYtError" data-code="' + escapeAttr(rec.error ? rec.error.code : 'invalid') + '">URLを拒否: ' + escapeHtml(rec.error ? rec.error.message : '不正なURLです。') + '</div>';
      return;
    }
    host.innerHTML = '<div class="ai-yt-card" id="aiYtCard">' +
      '<div class="ai-kv-grid">' +
        '<div class="ai-kv"><span class="muted small">動画ID（11文字）</span><strong id="aiYtId"><code>' + escapeHtml(rec.id) + '</code></strong></div>' +
        '<div class="ai-kv"><span class="muted small">検出形式</span><strong id="aiYtFormat">' + escapeHtml(rec.format) + '</strong></div>' +
      '</div>' +
      '<div class="ai-kv"><span class="muted small">正規化URL（参照用・取得は行いません）</span><code id="aiYtNormalized" class="ai-hash">' + escapeHtml(rec.normalizedUrl) + '</code></div>' +
      '<div class="ai-note" id="aiYtDuplicate" data-duplicate="' + (rec.duplicate ? '1' : '0') + '">' + (rec.duplicate ? '重複: ローカルキャッシュに既存（通算 ' + rec.count + ' 回目・初回 ' + escapeHtml(rec.record.firstSeenAt) + '）' : '初回: ローカルキャッシュに記録しました（通算1回目）') + '</div>' +
      '<div class="ai-note muted small">ローカルキャッシュ: ' + rec.historySize + ' 件の動画IDを記録。無断の音声ダウンロードは行いません（利用規約・DRM遵守）。</div>' +
    '</div>';
  }
  function aiCheckYtUrl() {
    if (!AIT) return;
    var inp = $('#aiYtUrl');
    var raw = inp ? inp.value : '';
    var rec = AIT.recordYouTubeLookup(raw);
    aiState.yt = rec;
    renderAIYt(rec);
    if (rec.ok) {
      AIT.hashText(rec.normalizedUrl).then(function (h) {
        aiState.linkedSources = aiState.linkedSources.filter(function (s) { return s.type !== 'youtube_url'; });
        aiState.linkedSources.push({
          type: 'youtube_url',
          detail: { videoId: rec.id, format: rec.format, normalizedUrl: rec.normalizedUrl, lookupCount: rec.count, duplicate: rec.duplicate, audioDownloaded: false, note: 'URLは出典記録・ID検証のみ。音声の取得・ダウンロードは行わない' },
          hash: h
        });
        aiRebuildAttribution();
      });
    }
  }

  /* ------------------------------------------- local audio file (WAV etc.) */
  function renderAIAudioReport() {
    var host = $('#aiAudioReport'); if (!host) return;
    var rep = aiState.audioReport;
    if (!rep) { host.innerHTML = ''; return; }
    var q = rep.quality || {};
    var verdictLabel = { good: '良好', warn: '警告あり', reject: '不合格', unanalyzed: '未解析（波形メトリクスなし）' }[q.verdict] || q.verdict;
    var verdictTone = q.verdict === 'good' ? 'success' : (q.verdict === 'reject' ? 'error' : 'warning');
    var html = '<div class="ai-audio-card" id="aiAudioCard" data-container="' + escapeAttr(rep.container) + '" data-waveform="' + (rep.waveformAnalyzed ? 'analyzed' : 'unanalyzed') + '">' +
      '<div class="row-between ai-sub-head"><strong>' + escapeHtml(rep.fileName) + '</strong><span class="badge ' + (q.verdict === 'good' ? 'soft' : 'warn') + '" id="aiAudioVerdict" data-verdict="' + escapeAttr(q.verdict) + '">' + escapeHtml(verdictLabel) + '</span></div>' +
      '<div class="ai-note small">形式: ' + escapeHtml(rep.formatLabel) + ' ・ ' + (rep.sizeBytes != null ? (Math.round(rep.sizeBytes / 1024 * 10) / 10) + ' KB' : '—') + (rep.durationSec != null ? ' ・ 長さ ' + rep.durationSec + ' 秒' + (rep.container === 'mp3' ? '（推定）' : '') : '') + '</div>';
    if (rep.parsed) {
      var pd = rep.parsed;
      html += '<div class="ai-note small">ヘッダー: ' + [pd.sampleRate ? pd.sampleRate + ' Hz' : null, pd.channels ? pd.channels + ' ch' : null, pd.bitsPerSample ? pd.bitsPerSample + ' bit' : null, pd.bitrateKbps ? pd.bitrateKbps + ' kbps' : null].filter(Boolean).map(escapeHtml).join(' / ') + '</div>';
    }
    if (rep.waveformAnalyzed && rep.metrics) {
      var m = rep.metrics;
      html += '<div class="rd-table-wrap"><table class="rd-table ai-audio-metrics" id="aiAudioMetrics"><thead><tr><th>検査項目</th><th>値</th></tr></thead><tbody>' +
        '<tr><td>長さ</td><td>' + escapeHtml(String(rep.durationSec)) + ' 秒' + (m.trimmedForAnalysis ? '（先頭 ' + escapeHtml(String(rep.analyzedSec)) + ' 秒を検査）' : '') + '</td></tr>' +
        '<tr><td>無音率（-60dBFS未満のフレーム）</td><td>' + aiPct(m.silenceRatio) + '</td></tr>' +
        '<tr><td>クリッピング率（|x|≥0.99）</td><td>' + aiPct(m.clippingRatio, 2) + '</td></tr>' +
        '<tr><td>推定ノイズフロア</td><td>' + (m.estimatedNoiseFloorDbfs != null ? escapeHtml(String(m.estimatedNoiseFloorDbfs)) + ' dBFS' : '—') + '</td></tr>' +
        '<tr><td>ピーク / RMS</td><td>' + (m.peakDbfs != null ? m.peakDbfs + ' dBFS' : '—') + ' / ' + (m.rmsDbfs != null ? m.rmsDbfs + ' dBFS' : '—') + '</td></tr>' +
        '<tr><td>DCオフセット</td><td>' + escapeHtml(String(m.dcOffset)) + '</td></tr>' +
      '</tbody></table></div>';
    } else {
      html += '<div class="inline-msg warning" id="aiAudioUnanalyzed">波形メトリクス（無音率・クリッピング率・推定ノイズフロア）は<strong>未解析</strong>です。' + (rep.container === 'mp3' || rep.container === 'flac' ? 'ヘッダーから読める情報のみ表示しています。' : 'WAVファイルを選択すると波形の品質検査を実行できます。') + '</div>';
    }
    if (q.warnings && q.warnings.length) html += '<ul class="ai-warn-list small">' + q.warnings.map(function (w) { return '<li>⚠ ' + escapeHtml(w) + '</li>'; }).join('') + '</ul>';
    if (q.rejectReasons && q.rejectReasons.length) html += '<ul class="ai-warn-list small">' + q.rejectReasons.map(function (w) { return '<li>✕ ' + escapeHtml(w) + '</li>'; }).join('') + '</ul>';
    if (rep.notes && rep.notes.length) html += '<ul class="ai-evidence-list small">' + rep.notes.map(function (n) { return '<li>' + escapeHtml(n) + '</li>'; }).join('') + '</ul>';
    html += '</div>';
    host.innerHTML = html;
  }
  function aiInspectAudioFile(file) {
    if (!AIT) return;
    var host = $('#aiAudioReport');
    if (host) host.innerHTML = '<p class="small muted">検査中… ' + escapeHtml(file.name) + '</p>';
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var buf = reader.result;
        var rep = AIT.inspectAudioBuffer(file.name, file.type, buf);
        aiState.audioReport = rep;
        renderAIAudioReport();
        AIT.hashBytes(buf).then(function (h) {
          aiState.audioHash = h;
          aiState.linkedSources = aiState.linkedSources.filter(function (s) { return s.type !== 'local_audio_file'; });
          aiState.linkedSources.push({
            type: 'local_audio_file',
            detail: { fileName: rep.fileName, sizeBytes: rep.sizeBytes, container: rep.container, formatLabel: rep.formatLabel,
              waveformAnalyzed: rep.waveformAnalyzed, qualityVerdict: rep.quality ? rep.quality.verdict : 'unanalyzed', durationSec: rep.durationSec },
            hash: h
          });
          aiRebuildAttribution();
        });
      } catch (err) {
        if (host) host.innerHTML = '<div class="inline-msg error">音声ファイルを検査できませんでした: ' + escapeHtml(String(err && err.message || err)) + '</div>';
      }
    };
    reader.onerror = function () { if (host) host.innerHTML = '<div class="inline-msg error">ファイルを読み込めませんでした。</div>'; };
    reader.readAsArrayBuffer(file);
  }

  /* ------------------------------------------- exports (JSON / CSV / MIDI) */
  function aiDownload(filename, data, mime) {
    try {
      var blob = (data instanceof Uint8Array || data instanceof ArrayBuffer)
        ? new Blob([data], { type: mime || 'application/octet-stream' })
        : new Blob([String(data)], { type: mime || 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = filename; a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { try { a.remove(); } catch (e) {} URL.revokeObjectURL(url); }, 1500);
      return true;
    } catch (e) { return false; }
  }
  function aiShowExportText(text) {
    var wrap = $('#aiExportOutWrap');
    var ta = $('#aiExportOut');
    if (ta) ta.value = text;
    if (wrap) wrap.classList.remove('hidden');
  }
  function aiCopyText(text, okMsg) {
    aiShowExportText(text);
    function fallback() {
      try {
        var el = $('#aiExportOut');
        if (el) { el.focus(); el.select(); if (el.setSelectionRange) el.setSelectionRange(0, text.length); }
        var ok = false;
        try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
        if (ok) aiExportMsg(okMsg + '（書き出しテキスト欄にも表示中）', 'success');
        else aiExportMsg('自動コピーはこの端末では使えません。下の書き出しテキスト欄を長押しして「コピー」してください（選択可能なテキストとして表示しています）。', 'info');
      } catch (e) {
        aiExportMsg('下の書き出しテキスト欄を長押しして「コピー」してください（選択可能なテキストとして表示しています）。', 'info');
      }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { aiExportMsg(okMsg + '（書き出しテキスト欄にも表示中）', 'success'); }).catch(fallback);
    } else fallback();
  }
  function aiHandleExport(act) {
    if (!AIT || !aiState.lastResult) { aiExportMsg('先にコード進行テキストを解析してください。', 'warning'); return; }
    aiEnsureAttribution().then(function (attr) {
      var res = aiState.lastResult;
      var stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      if (act.indexOf('json') >= 0) {
        var obj = AIT.buildAnalysisExport(res, { attribution: attr, text: aiState.text });
        var json = JSON.stringify(obj, null, 2);
        aiState.lastExportJSON = json;
        if (/-dl$/.test(act)) {
          var ok = aiDownload('chord-ai-analysis-' + stamp + '.json', json, 'application/json');
          aiExportMsg(ok ? 'JSONをダウンロードしました（Source Attribution付き）。' : 'ダウンロードに失敗しました。', ok ? 'success' : 'error');
        } else aiCopyText(json, 'JSONをコピーしました（Source Attribution付き）。');
      } else if (act.indexOf('csv') >= 0) {
        var csv = AIT.buildAnalysisCSV(res, { attribution: attr });
        aiState.lastExportCSV = csv;
        if (/-dl$/.test(act)) {
          var ok2 = aiDownload('chord-ai-analysis-' + stamp + '.csv', csv, 'text/csv;charset=utf-8');
          aiExportMsg(ok2 ? 'CSVをダウンロードしました（#行にSource Attribution付き）。' : 'ダウンロードに失敗しました。', ok2 ? 'success' : 'error');
        } else aiCopyText(csv, 'CSVをコピーしました。');
      } else if (act === 'ai-export-midi-dl') {
        var tokens = (res.analysis.chords || []).map(function (c) { return c.chord; });
        var attrText = 'attribution: source_type=' + (attr ? attr.source_type : 'manual_text') +
          '; input_hash=' + (attr && attr.input_hash ? attr.input_hash.algorithm + ':' + attr.input_hash.hex : '') +
          '; models=' + JSON.stringify(attr ? attr.model_versions : {});
        var midi = AIT.buildMIDI(tokens, { attributionText: attrText });
        aiState.lastExportMIDI = midi;
        var ok3 = aiDownload('chord-ai-analysis-' + stamp + '.mid', midi, 'audio/midi');
        aiExportMsg(ok3 ? 'MIDI（SMF Format 0・' + tokens.length + 'コード）をダウンロードしました。' : 'ダウンロードに失敗しました。', ok3 ? 'success' : 'error');
      }
    });
  }

  /* ===================================== RESEARCH / DESIGN DOCS VIEWER
     DOM is generated only when the user opens the viewer (lazy). */
  function rdCardText(c) {
    var parts = [c.title || '', c.summary || ''];
    if (c.bullets) parts = parts.concat(c.bullets);
    if (c.table) {
      parts.push((c.table.columns || []).join(' '));
      (c.table.rows || []).forEach(function (r) { parts.push(r.join(' ')); });
    }
    return parts.join('\n');
  }
  function rdTableHtml(t) {
    if (!t) return '';
    var head = '<tr>' + (t.columns || []).map(function (c) { return '<th>' + escapeHtml(c) + '</th>'; }).join('') + '</tr>';
    var rows = (t.rows || []).map(function (r) {
      return '<tr>' + r.map(function (c) { return '<td>' + escapeHtml(c == null ? '' : c) + '</td>'; }).join('') + '</tr>';
    }).join('');
    var minW = Math.max(320, (t.columns || []).length * 92);
    return '<div class="rd-table-wrap"><table class="rd-table" style="min-width:' + minW + 'px"><thead>' + head + '</thead><tbody>' + rows + '</tbody></table></div>';
  }
  function rdCardHtml(c, tabLabel) {
    var h = '<article class="rd-card" data-rd-id="' + escapeAttr(c.id || '') + '">' +
      '<div class="rd-card-head"><h3>' + escapeHtml(c.title || '') + '</h3>' +
      (tabLabel ? '<span class="badge soft">' + escapeHtml(tabLabel) + '</span>' : '') +
      (c.badge ? '<span class="badge tonal">' + escapeHtml(c.badge) + '</span>' : '') + '</div>';
    if (c.summary) h += '<p class="small rd-summary">' + escapeHtml(c.summary) + '</p>';
    if (c.table) h += rdTableHtml(c.table);
    if (c.bullets && c.bullets.length) h += '<ul class="rd-list">' + c.bullets.map(function (b) { return '<li>' + escapeHtml(b) + '</li>'; }).join('') + '</ul>';
    return h + '</article>';
  }
  function renderResearchDocs() {
    if (!RD) return;
    var body = $('#rdBody'); if (!body) return;
    var q = String(researchDocState.query || '').trim();
    var html = '';
    if (q) {
      var ql = q.toLowerCase();
      var matches = [];
      RD.tabs.forEach(function (tab) {
        (tab.cards || []).forEach(function (c) {
          if (rdCardText(c).toLowerCase().indexOf(ql) >= 0) matches.push({ tab: tab, card: c });
        });
      });
      html += '<div class="rd-search-info" id="rdSearchInfo">検索「' + escapeHtml(q) + '」: ' + matches.length + '件（全' + RD.tabs.length + '分類）</div>';
      if (!matches.length) {
        html += '<div class="empty"><p class="empty-title">該当する項目がありません</p><p class="muted small">別のキーワードをお試しください（例: OOF / 承認 / カノン / C16 / ライセンス）。</p></div>';
      } else {
        html += matches.map(function (m) { return rdCardHtml(m.card, m.tab.label); }).join('');
      }
    } else {
      var tab = null;
      for (var i = 0; i < RD.tabs.length; i++) if (RD.tabs[i].id === researchDocState.tab) tab = RD.tabs[i];
      if (!tab) tab = RD.tabs[0];
      html += '<div class="rd-tab-info" id="rdTabInfo">' + escapeHtml(tab.label) + ' ・ ' + tab.cards.length + '項目</div>';
      html += (tab.cards || []).map(function (c) { return rdCardHtml(c, null); }).join('');
    }
    body.innerHTML = html;
    body.dataset.renderedTab = q ? '__search__' : researchDocState.tab;
    $$('#rdTabs button').forEach(function (b) {
      var on = !q && b.dataset.tab === researchDocState.tab;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    scheduleHScrollRefresh(true);
  }
  function openResearchDocs() {
    if (!RD) { showToast('研究ドキュメントを読み込めませんでした', 'error'); return; }
    var tabExists = false;
    RD.tabs.forEach(function (t) { if (t.id === researchDocState.tab) tabExists = true; });
    if (!tabExists) researchDocState.tab = RD.tabs[0].id;
    researchDocState.query = '';
    var tabsHtml = RD.tabs.map(function (t) {
      var on = t.id === researchDocState.tab;
      return '<button role="tab" data-act="rd-tab" data-tab="' + escapeAttr(t.id) + '" class="' + (on ? 'active' : '') + '" aria-selected="' + (on ? 'true' : 'false') + '">' + escapeHtml(t.label) + '</button>';
    }).join('');
    var meta = RD.meta || {};
    openModal(
      '<div class="modal-head rd-head"><div><h2>研究・設計ドキュメント</h2><p class="small muted" id="rdMeta">' + escapeHtml(meta.title || '') + ' ・ ' + escapeHtml(meta.generatedAt || '') + '</p></div>' +
      '<button class="icon-btn" data-act="rd-close" aria-label="閉じる">' + svgIcon('x') + '</button></div>' +
      '<div class="rd-tools">' +
        '<div class="search-row rd-search-row"><svg class="glyph search-ic" aria-hidden="true"><use href="#ic-search"></use></svg>' +
        '<input id="rdSearch" type="search" placeholder="検索（例: OOF / 承認 / カノン / C16 / ライセンス）" autocomplete="off" enterkeyhint="search" aria-label="ドキュメント検索">' +
        '<button class="icon-btn" data-act="rd-search-clear" aria-label="検索をクリア">' + svgIcon('x') + '</button></div>' +
        '<div class="seg-tabs rd-tabs" id="rdTabs" role="tablist" aria-label="ドキュメント分類">' + tabsHtml + '</div>' +
      '</div>' +
      '<div class="modal-body rd-body" id="rdBody" data-docs="lazy"></div>', '研究・設計ドキュメント');
    renderResearchDocs();
  }

  /* =========================================================================
     AUDIO-TO-CHORD PLAYER  (音源から自動解析 → ChordTube風 リアルタイム同期画面)
     -------------------------------------------------------------------------
     Pipeline (all local, zero network):
       1. decodeAudioData (Web Audio) -> mono 16 kHz (box-filtered decimation)
       2. STFT 4096 / hop 0.1 s (Hann) -> peak-picked spectrum with parabolic
          interpolation -> per-note power (MIDI 33..96, ~55 Hz .. 2 kHz)
       3. Harmonic suppression (ascending from low notes: subtract expected
          overtones 2nd..8th harmonic) -> 12-dim chroma (C2..B6, floor + log +
          L2 normalize) and bass chroma (A1..B3, ~55-250 Hz, raw energy)
       4. 9 chord qualities x 12 roots (maj, m, 7, maj7, m7, m7b5, sus4, dim,
          aug) cosine-template scores + N.C. state -> HMM/Viterbi smoothing
          (stay bonus, change penalty 3.5) -> slash-bass candidate (inversion /
          on-chord) from bass chroma -> consecutive-symbol segments
          { start, end, symbol, confidence }
       5. Key: Krumhansl-Schmuckler correlation on aggregate chroma
       6. BPM: onset-envelope autocorrelation (approximate, shown as 推定)
     Playback: Web Audio AudioBufferSourceNode only (no <audio> element, keeps
     the Dynamic Island / single-AudioContext design), optional guide piano
     overlay, loop, 0.5-1.25x speed, per-track volume.
     YouTube sync panel is rendered ONLY on GitHub Pages / localhost (external
     network allowed); the mini-app build never loads YouTube scripts.
     ========================================================================= */
  const AP_SR = 16000, AP_N = 4096, AP_HOP = 1600; // 0.1 s hop @ 16 kHz
  const AP_HOP_SEC = 0.1;
  const AP_MIDI_LO = 33, AP_MIDI_HI = 96;
  const AP_HARM = [[12, 0.5], [19, 0.333], [24, 0.25], [28, 0.2], [31, 0.167], [34, 0.143], [36, 0.125], [38, 0.111]];
  const AP_QUALITIES = [
    { id: 'maj', label: 'メジャー', suffix: '', intervals: [0, 4, 7] },
    { id: 'm', label: 'マイナー', suffix: 'm', intervals: [0, 3, 7] },
    { id: '7', label: '7th', suffix: '7', intervals: [0, 4, 7, 10] },
    { id: 'maj7', label: 'maj7', suffix: 'maj7', intervals: [0, 4, 7, 11] },
    { id: 'm7', label: 'm7', suffix: 'm7', intervals: [0, 3, 7, 10] },
    { id: 'm7b5', label: 'm7♭5', suffix: 'm7b5', intervals: [0, 3, 6, 10] },
    { id: 'sus4', label: 'sus4', suffix: 'sus4', intervals: [0, 5, 7] },
    { id: 'dim', label: 'dim', suffix: 'dim', intervals: [0, 3, 6] },
    { id: 'aug', label: 'aug', suffix: 'aug', intervals: [0, 4, 8] }
  ];
  const AP_ROOT_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  const AP_KEY_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  const AP_YT_SCRIPT = 'https://www.youtube.com/iframe_api';

  var _apFftCache = { n: 0 };
  var _apTplCache = null;

  function apYield() { return new Promise(function (resolve) { setTimeout(resolve, 0); }); }

  /* ------------------------------------------------------------- FFT (radix-2) */
  function apGetFft(n) {
    if (_apFftCache.n === n) return _apFftCache;
    var bits = Math.round(Math.log(n) / Math.LN2);
    var rev = new Uint32Array(n);
    for (var i = 0; i < n; i++) {
      var x = i, r = 0;
      for (var b = 0; b < bits; b++) { r = (r << 1) | (x & 1); x >>= 1; }
      rev[i] = r;
    }
    var cos = new Float32Array(n / 2), sin = new Float32Array(n / 2);
    for (var k = 0; k < n / 2; k++) {
      var ang = 2 * Math.PI * k / n;
      cos[k] = Math.cos(ang); sin[k] = Math.sin(ang);
    }
    _apFftCache = { n: n, rev: rev, cos: cos, sin: sin };
    return _apFftCache;
  }
  function apFftMag(re, im, fft, out) {
    var n = fft.n, rev = fft.rev;
    for (var i = 0; i < n; i++) {
      var j = rev[i];
      if (j > i) { var tr = re[i]; re[i] = re[j]; re[j] = tr; var ti = im[i]; im[i] = im[j]; im[j] = ti; }
    }
    for (var size = 2; size <= n; size <<= 1) {
      var half = size >> 1, step = n / size;
      for (var start = 0; start < n; start += size) {
        for (var k = 0; k < half; k++) {
          var kk = k * step;
          var wr = fft.cos[kk], wi = -fft.sin[kk];
          var a = start + k, b = a + half;
          var xr = re[b] * wr - im[b] * wi;
          var xi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - xr; im[b] = im[a] - xi;
          re[a] += xr; im[a] += xi;
        }
      }
    }
    var halfN = n >> 1;
    for (var m = 0; m <= halfN; m++) out[m] = Math.sqrt(re[m] * re[m] + im[m] * im[m]);
    return out;
  }

  /* --------------------------- mono mixdown + box-filtered downsample to 16k */
  function apDownsampleMono(audioBuffer, targetSr) {
    var chs = audioBuffer.numberOfChannels || 1;
    var len = audioBuffer.length;
    var sr = audioBuffer.sampleRate || 44100;
    var ratio = sr / targetSr;
    var outLen = Math.max(1, Math.floor(len / ratio));
    var out = new Float32Array(outLen);
    var data = [];
    for (var c = 0; c < chs; c++) data.push(audioBuffer.getChannelData(c));
    for (var i = 0; i < outLen; i++) {
      var a = Math.floor(i * ratio), b = Math.max(a + 1, Math.floor((i + 1) * ratio));
      if (b > len) b = len;
      var sum = 0, cnt = 0;
      for (var k = a; k < b; k++) {
        var v = 0;
        for (var c2 = 0; c2 < chs; c2++) v += data[c2][k];
        sum += v; cnt++;
      }
      out[i] = cnt ? sum / (cnt * chs) : 0;
    }
    return out;
  }

  /* -------------------------------------------------------- chord templates */
  function apGetTemplates() {
    if (_apTplCache) return _apTplCache;
    var states = [], vecs = [];
    for (var qi = 0; qi < AP_QUALITIES.length; qi++) {
      var q = AP_QUALITIES[qi];
      var nrm = Math.sqrt(q.intervals.length);
      for (var r = 0; r < 12; r++) {
        var vec = new Float32Array(12);
        for (var k = 0; k < q.intervals.length; k++) vec[(r + q.intervals[k]) % 12] = 1 / nrm;
        states.push({ root: r, qual: q, complex: q.intervals.length >= 4 });
        vecs.push(vec);
      }
    }
    _apTplCache = { states: states, vecs: vecs, nChord: states.length };
    return _apTplCache;
  }

  function apEstimateKey(chroma, frameTot, silent, nFrames) {
    var agg = new Float32Array(12);
    for (var f = 0; f < nFrames; f++) {
      if (silent[f]) continue;
      var w = Math.sqrt(frameTot[f] || 0);
      for (var pc = 0; pc < 12; pc++) agg[pc] += chroma[f * 12 + pc] * w;
    }
    var major = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
    var minor = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
    function corr(profile, tonic) {
      var meanA = 0, meanP = 0, i;
      for (i = 0; i < 12; i++) { meanA += agg[i]; meanP += profile[(i - tonic + 12) % 12]; }
      meanA /= 12; meanP /= 12;
      var num = 0, da = 0, dp = 0;
      for (i = 0; i < 12; i++) {
        var a = agg[i] - meanA, pv = profile[(i - tonic + 12) % 12] - meanP;
        num += a * pv; da += a * a; dp += pv * pv;
      }
      return (da > 0 && dp > 0) ? num / Math.sqrt(da * dp) : 0;
    }
    var best = { tonic: 0, mode: 'major', r: -2 };
    for (var t = 0; t < 12; t++) {
      var rmaj = corr(major, t), rmin = corr(minor, t);
      if (rmaj > best.r) best = { tonic: t, mode: 'major', r: rmaj };
      if (rmin > best.r) best = { tonic: t, mode: 'minor', r: rmin };
    }
    return {
      key: AP_KEY_NAMES[best.tonic] + (best.mode === 'minor' ? 'm' : ''),
      keyMode: best.mode, keyTonic: best.tonic, keyCorrelation: best.r
    };
  }

  function apEstimateBpm(frameTot, nFrames, hopSec) {
    if (nFrames < 12) return null;
    var env = new Float32Array(nFrames);
    var prev = Math.sqrt(frameTot[0] || 0);
    for (var f = 0; f < nFrames; f++) {
      var cur = Math.sqrt(frameTot[f] || 0);
      env[f] = f === 0 ? 0 : Math.max(0, cur - prev);
      prev = cur;
    }
    var mean = 0;
    for (var i = 0; i < nFrames; i++) mean += env[i];
    mean /= nFrames;
    if (mean <= 1e-9) return null;
    for (var i2 = 0; i2 < nFrames; i2++) env[i2] /= mean;
    var maxLag = Math.min(45, nFrames - 2);
    var ac = new Float32Array(maxLag + 2);
    for (var lag = 1; lag <= maxLag + 1 && lag < nFrames; lag++) {
      var s = 0, cnt = nFrames - lag;
      for (var k = 0; k < cnt; k++) s += env[k] * env[k + lag];
      ac[lag] = cnt > 0 ? s / cnt : 0;
    }
    function acAt(x) {
      if (x < 1) return ac[1];
      if (x >= maxLag + 1) return ac[maxLag + 1] || 0;
      var i0 = Math.floor(x), fr = x - i0;
      return ac[i0] * (1 - fr) + ac[i0 + 1] * fr;
    }
    var bestBpm = null, bestScore = 0;
    for (var bpm = 60; bpm <= 180; bpm += 1) {
      var period = 60 / (bpm * hopSec); // frames per beat
      if (period > maxLag) continue;
      var sc = 0;
      for (var m = 1; m <= 4; m++) {
        var x = period * m;
        if (x > maxLag + 1) break;
        sc += acAt(x) / m;
      }
      if (sc > bestScore) { bestScore = sc; bestBpm = bpm; }
    }
    if (!bestBpm || bestScore < 0.12) return null;
    return bestBpm;
  }

  /* ---------------------------------------------------- finish: HMM + segments */
  function apFinishAnalysis(duration, nFrames, nNotes, noteE, frameTot, onProgress) {
    if (onProgress) onProgress(72, '高調波除去・クロマ抽出中…');
    var f, k, i0;
    var total = nFrames * nNotes;
    for (i0 = 0; i0 < total; i0++) noteE[i0] = Math.sqrt(noteE[i0]);

    // silence / low-energy reference (90th percentile)
    var sortedTot = Array.prototype.slice.call(frameTot).sort(function (a, b) { return a - b; });
    var ref = sortedTot[Math.floor(sortedTot.length * 0.9)] || 1e-9;
    var silent = new Uint8Array(nFrames);
    for (f = 0; f < nFrames; f++) silent[f] = frameTot[f] < Math.max(1e-12, ref * 0.002) ? 1 : 0;

    // harmonic suppression (ascending notes, raw energies as source)
    var corr = new Float32Array(total);
    for (f = 0; f < nFrames; f++) {
      var base = f * nNotes;
      for (k = 0; k < nNotes; k++) {
        var leak = 0;
        for (var h = 0; h < AP_HARM.length; h++) {
          var sk = k - AP_HARM[h][0];
          if (sk >= 0) leak += AP_HARM[h][1] * noteE[base + sk];
        }
        var val = noteE[base + k] - leak;
        corr[base + k] = val > 0 ? val : 0;
      }
    }

    // 12-dim chroma + raw bass chroma
    var chroma = new Float32Array(nFrames * 12);
    var bassRaw = new Float32Array(nFrames * 12);
    var chromaRawTot = new Float32Array(nFrames);
    for (f = 0; f < nFrames; f++) {
      var b = f * nNotes;
      for (k = 0; k < nNotes; k++) {
        var mn = AP_MIDI_LO + k, pc = mn % 12, e = corr[b + k];
        if (mn >= 36 && mn <= 95) { chroma[f * 12 + pc] += e; chromaRawTot[f] += e; }
        if (mn >= 33 && mn <= 59) { bassRaw[f * 12 + pc] += e; }
      }
      var mx = 0;
      for (var p = 0; p < 12; p++) if (chroma[f * 12 + p] > mx) mx = chroma[f * 12 + p];
      var nrm = 0;
      for (var p2 = 0; p2 < 12; p2++) {
        var v = chroma[f * 12 + p2] - mx * 0.12;
        if (v < 0) v = 0;
        v = Math.log(1 + 3 * v);
        chroma[f * 12 + p2] = v;
        nrm += v * v;
      }
      nrm = Math.sqrt(nrm) || 1;
      for (var p3 = 0; p3 < 12; p3++) chroma[f * 12 + p3] /= nrm;
    }

    // emissions
    var MS = apGetTemplates();
    var states = MS.states, vecs = MS.vecs, nChord = MS.nChord, nStates = nChord + 1;
    var TEMP = 9.0, COMPLEX_PEN = 0.02, CHORD_PEN = 3.5, NC_EMIT = 0.24 * TEMP;
    var em = new Float32Array(nFrames * nStates);
    var frameConf = new Float32Array(nFrames);
    for (f = 0; f < nFrames; f++) {
      var eBase = f * nStates;
      if (silent[f]) {
        for (var s0 = 0; s0 < nChord; s0++) em[eBase + s0] = -1.5 * TEMP;
        em[eBase + nChord] = 0.9 * TEMP;
        frameConf[f] = 0;
        continue;
      }
      var cBase = f * 12;
      var topSim = 0;
      for (var s = 0; s < nChord; s++) {
        var tvec = vecs[s], dot = 0;
        for (var p4 = 0; p4 < 12; p4++) dot += chroma[cBase + p4] * tvec[p4];
        if (states[s].complex) dot -= COMPLEX_PEN;
        em[eBase + s] = dot * TEMP;
        if (dot > topSim) topSim = dot;
      }
      em[eBase + nChord] = NC_EMIT;
      var cf = (topSim - 0.5) / 0.5;
      frameConf[f] = cf < 0 ? 0 : (cf > 1 ? 1 : cf);
    }

    // Viterbi smoothing
    var dp = new Float32Array(nStates), ndp = new Float32Array(nStates);
    var back = new Int16Array(nFrames * nStates);
    for (var s1 = 0; s1 < nStates; s1++) dp[s1] = em[s1];
    for (f = 1; f < nFrames; f++) {
      var bestPrev = 0, bestVal = dp[0];
      for (var s2 = 1; s2 < nStates; s2++) if (dp[s2] > bestVal) { bestVal = dp[s2]; bestPrev = s2; }
      var eB = f * nStates;
      for (var s3 = 0; s3 < nStates; s3++) {
        var stay = dp[s3], usePrev = s3, valP = stay;
        if (bestPrev !== s3) {
          var chg = bestVal - CHORD_PEN;
          if (chg > valP) { valP = chg; usePrev = bestPrev; }
        }
        ndp[s3] = valP + em[eB + s3];
        back[eB + s3] = usePrev;
      }
      var tmp = dp; dp = ndp; ndp = tmp;
    }
    var path = new Int16Array(nFrames);
    var argBest = 0, argVal = dp[0];
    for (var s4 = 1; s4 < nStates; s4++) if (dp[s4] > argVal) { argVal = dp[s4]; argBest = s4; }
    path[nFrames - 1] = argBest;
    for (f = nFrames - 1; f > 0; f--) path[f - 1] = back[f * nStates + path[f]];

    // per-frame symbol (with slash-bass candidate from bass chroma)
    var syms = new Array(nFrames);
    var confs = new Float32Array(nFrames);
    for (f = 0; f < nFrames; f++) {
      var st = path[f];
      if (st >= nChord) { syms[f] = 'N.C.'; confs[f] = 0; continue; }
      var state = states[st];
      var r = state.root, q = state.qual;
      var br = f * 12;
      var tot = 0, top1 = -1, topIdx = -1, top2 = -1;
      for (var p5 = 0; p5 < 12; p5++) {
        var bv = bassRaw[br + p5];
        tot += bv;
        if (bv > top1) { top2 = top1; top1 = bv; topIdx = p5; }
        else if (bv > top2) { top2 = bv; }
      }
      var share = tot > 0 ? top1 / tot : 0;
      var share2 = tot > 0 ? top2 / tot : 0;
      var strong = share > 0.38 && share > share2 * 1.5 && top1 > 0.04 * chromaRawTot[f];
      var sym = AP_ROOT_NAMES[r] + q.suffix;
      if (q.id !== 'aug' && strong && topIdx !== r && topIdx >= 0) {
        var ct = false;
        for (var ii = 0; ii < q.intervals.length; ii++) if ((r + q.intervals[ii]) % 12 === topIdx) ct = true;
        if (ct && top1 > bassRaw[br + r] * 1.35) sym += '/' + AP_ROOT_NAMES[topIdx];
        else if (!ct && top1 > bassRaw[br + r] * 2.5) sym += '/' + AP_ROOT_NAMES[topIdx];
      }
      syms[f] = sym;
      confs[f] = frameConf[f];
    }

    if (onProgress) onProgress(84, 'キー・テンポを推定中…');
    var keyInfo = apEstimateKey(chroma, frameTot, silent, nFrames);
    var bpm = apEstimateBpm(frameTot, nFrames, AP_HOP_SEC);

    // merge consecutive identical symbols -> segments
    var raw = [], cur = null;
    for (f = 0; f < nFrames; f++) {
      var sy = syms[f], cf2 = confs[f];
      if (cur && cur.symbol === sy) {
        cur.end = (f + 1) * AP_HOP_SEC; cur.confSum += cf2; cur.n++;
      } else {
        if (cur) raw.push(cur);
        cur = { start: f * AP_HOP_SEC, end: (f + 1) * AP_HOP_SEC, symbol: sy, confSum: cf2, n: 1 };
      }
    }
    if (cur) raw.push(cur);
    if (raw.length) { raw[0].start = 0; raw[raw.length - 1].end = duration; }
    var cleaned = [];
    for (var ri = 0; ri < raw.length; ri++) {
      var sg = raw[ri];
      var last = cleaned.length ? cleaned[cleaned.length - 1] : null;
      if (last && ((sg.end - sg.start) < 0.2 - 1e-9 || last.symbol === sg.symbol)) {
        last.end = sg.end; last.confSum += sg.confSum; last.n += sg.n;
      } else {
        cleaned.push(sg);
      }
    }
    var segments = [];
    var confWeighted = 0, totalDur = 0;
    for (var ci = 0; ci < cleaned.length; ci++) {
      var cs = cleaned[ci];
      var start = ci === 0 ? 0 : segments[ci - 1].end;
      var end = ci === cleaned.length - 1 ? duration : cs.end;
      var cAvg = cs.confSum / Math.max(1, cs.n);
      segments.push({
        start: Math.round(start * 1000) / 1000,
        end: Math.round(end * 1000) / 1000,
        symbol: cs.symbol,
        confidence: Math.round(cAvg * 100) / 100,
        origSymbol: cs.symbol,
        fixed: false
      });
      if (cs.symbol !== 'N.C.') { confWeighted += cAvg * (end - start); totalDur += (end - start); }
    }
    if (onProgress) onProgress(96, 'コード区間をまとめています…');
    return {
      segments: segments,
      key: keyInfo.key, keyMode: keyInfo.keyMode, keyTonic: keyInfo.keyTonic, keyCorrelation: keyInfo.keyCorrelation,
      bpm: bpm, duration: duration, frames: nFrames,
      overallConfidence: totalDur > 0 ? Math.round((confWeighted / totalDur) * 100) / 100 : 0
    };
  }

  function apAnalyzeAudioBufferAsync(audioBuffer, onProgress) {
    return new Promise(function (resolve, reject) {
      try {
        var sr = AP_SR, N = AP_N, hop = AP_HOP;
        if (onProgress) onProgress(8, 'モノラル化・リサンプリング中…');
        var samples = apDownsampleMono(audioBuffer, sr);
        var duration = audioBuffer.duration || (samples.length / sr);
        var win = new Float32Array(N);
        for (var wi = 0; wi < N; wi++) win[wi] = 0.5 - 0.5 * Math.cos(2 * Math.PI * wi / (N - 1));
        var fft = apGetFft(N);
        var magBuf = new Float32Array((N >> 1) + 1);
        var re = new Float32Array(N), im = new Float32Array(N);
        var nFrames = Math.max(1, 1 + Math.floor(Math.max(0, samples.length - N) / hop));
        var nNotes = AP_MIDI_HI - AP_MIDI_LO + 1;
        var noteE = new Float32Array(nFrames * nNotes);
        var frameTot = new Float32Array(nFrames);
        var nextFrame = 0;
        var CHUNK = 24;
        function framePass() {
          try {
            var until = Math.min(nFrames, nextFrame + CHUNK);
            for (var f = nextFrame; f < until; f++) {
              var off = f * hop;
              for (var i = 0; i < N; i++) {
                var idx = off + i;
                re[i] = (idx < samples.length ? samples[idx] : 0) * win[i];
                im[i] = 0;
              }
              apFftMag(re, im, fft, magBuf);
              var tot = 0, halfN = N >> 1;
              for (var b = 1; b < halfN; b++) tot += magBuf[b] * magBuf[b];
              frameTot[f] = tot;
              var baseN = f * nNotes;
              var maxB = magBuf.length - 1;
              for (var b2 = 1; b2 < maxB; b2++) {
                var mb = magBuf[b2];
                if (mb > magBuf[b2 - 1] && mb >= magBuf[b2 + 1] && mb > 1e-6) {
                  var a0 = magBuf[b2 - 1], c0 = magBuf[b2 + 1];
                  var den = a0 - 2 * mb + c0;
                  var pr = Math.abs(den) > 1e-12 ? 0.5 * (a0 - c0) / den : 0;
                  if (pr < -0.5) pr = -0.5; else if (pr > 0.5) pr = 0.5;
                  var freq = (b2 + pr) * sr / N;
                  if (freq < 50 || freq > 4200) continue;
                  var midi = 69 + 12 * Math.log(freq / 440) / Math.LN2;
                  var nn = Math.round(midi);
                  if (nn >= AP_MIDI_LO && nn <= AP_MIDI_HI && Math.abs(midi - nn) < 0.42) {
                    var amp = mb - 0.25 * (a0 - c0) * pr;
                    if (amp > 0) noteE[baseN + (nn - AP_MIDI_LO)] += amp * amp;
                  }
                }
              }
            }
            nextFrame = until;
            if (onProgress) onProgress(12 + Math.round(58 * nextFrame / nFrames), 'コードを解析中…');
            if (nextFrame < nFrames) setTimeout(framePass, 0);
            else {
              try { resolve(apFinishAnalysis(duration, nFrames, nNotes, noteE, frameTot, onProgress)); }
              catch (errF) { reject(errF); }
            }
          } catch (errChunk) { reject(errChunk); }
        }
        framePass();
      } catch (err) { reject(err); }
    });
  }

  /* ------------------------------------------------- built-in demo audio (WAV) */
  function apEncodeWav16(samples, sr) {
    var n = samples.length;
    var buf = new ArrayBuffer(44 + n * 2);
    var dv = new DataView(buf);
    function putStr(off, s) { for (var i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i)); }
    putStr(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); putStr(8, 'WAVE'); putStr(12, 'fmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
    putStr(36, 'data'); dv.setUint32(40, n * 2, true);
    for (var i = 0; i < n; i++) {
      var v = samples[i];
      if (v > 1) v = 1; else if (v < -1) v = -1;
      dv.setInt16(44 + i * 2, v < 0 ? Math.round(v * 32768) : Math.round(v * 32767), true);
    }
    return buf;
  }
  function apBuildDemoWavBytes() {
    // 王道進行 IVmaj7 - V7 - iiim7 - vim7 in C major: Fmaj7 - G7 - Em7 - Am7
    var sr = 16000, chordDur = 2.0, decay = 0.9;
    var roots = [5, 7, 4, 9];
    var quals = [AP_QUALITIES[3], AP_QUALITIES[2], AP_QUALITIES[4], AP_QUALITIES[4]];
    var nPer = Math.round(sr * chordDur);
    var total = nPer * roots.length;
    var samples = new Float32Array(total);
    var peak = 0;
    for (var ci = 0; ci < roots.length; ci++) {
      var rootPc = roots[ci], ivs = quals[ci].intervals;
      var midis = [(3 + 1) * 12 + rootPc];
      var base = (4 + 1) * 12 + rootPc;
      for (var k = 1; k < ivs.length; k++) midis.push(base + ivs[k]);
      var mix = new Float32Array(nPer);
      for (var mi = 0; mi < midis.length; mi++) {
        var freq = 440 * Math.pow(2, (midis[mi] - 69) / 12);
        var phase = 0.7 * mi + 1.1 * ci;
        var parts = [];
        for (var h = 1; h <= 8; h++) {
          if (freq * h > sr * 0.45) break;
          parts.push({ w: 2 * Math.PI * freq * h / sr, amp: 1 / Math.pow(h, 1.45), ph: phase * h });
        }
        for (var n = 0; n < nPer; n++) {
          var t = n / sr;
          var env = (0.35 + 0.65 * Math.exp(-t * decay)) * (1 - Math.exp(-t * 120));
          var sig = 0;
          for (var pi = 0; pi < parts.length; pi++) {
            var pt = parts[pi];
            sig += pt.amp * Math.sin(pt.w * n + pt.ph);
          }
          mix[n] += sig * env;
        }
      }
      var relN = Math.round(0.08 * sr);
      for (var rr = 0; rr < relN; rr++) mix[nPer - 1 - rr] *= rr / relN;
      for (var q = 0; q < nPer; q++) {
        var v = mix[q];
        samples[ci * nPer + q] = v;
        if (Math.abs(v) > peak) peak = Math.abs(v);
      }
    }
    var norm = peak > 1e-9 ? 0.8 / peak : 1;
    for (var i = 0; i < total; i++) samples[i] *= norm;
    return apEncodeWav16(samples, sr);
  }

  /* ------------------------------------------------------------ helpers/misc */
  function apFormatTime(sec) {
    sec = Math.max(0, Number(sec) || 0);
    var m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function apFormatShortTime(sec) {
    sec = Math.max(0, Number(sec) || 0);
    if ((apState.duration || 0) < 60) return sec.toFixed(1) + 's';
    return apFormatTime(sec);
  }
  function apGenId(str) {
    var h = 5381;
    str = String(str || '');
    for (var i = 0; i < str.length; i++) h = ((h * 33) ^ str.charCodeAt(i)) >>> 0;
    return h.toString(36);
  }
  function apReadArrayBuffer(file) {
    if (file && typeof file.arrayBuffer === 'function') return file.arrayBuffer();
    return new Promise(function (resolve, reject) {
      try {
        var fr = new FileReader();
        fr.onload = function () { resolve(fr.result); };
        fr.onerror = function () { reject(fr.error || new Error('ファイルを読み込めませんでした')); };
        fr.readAsArrayBuffer(file);
      } catch (e) { reject(e); }
    });
  }

  /* ------------------------------------------------------------- player state */
  var apState = {
    phase: 'idle', runToken: 0, renderedKey: '',
    fileName: '', fileId: '', isDemo: false, duration: 0, buffer: null,
    segments: [], analysis: null, fixes: {},
    activeIdx: -1, selectedIdx: -1,
    playing: false, currentTime: 0, rate: 1, loop: false, volume: 0.9, guideOn: false, seeking: false,
    sourceNode: null, gainNode: null, playCtx: null, startCtxTime: 0, startOffset: 0,
    tickTimer: 0, progress: 0, progressLabel: '', error: '',
    yt: { player: null, ready: false, videoId: '', autoSync: true, apiRequested: false }
  };
  var apFixState = null;

  /* ---------------------------------------------------- file -> decode -> analyze */
  function apSilenceAudioGuide() {
    try { if (A.stopTaggedVoices) A.stopTaggedVoices('audioGuide', 80); } catch (e) {}
  }
  function apStopSource() {
    var src = apState.sourceNode;
    apState.sourceNode = null;
    if (!src) return;
    try { src.onended = null; } catch (e) {}
    try { src.stop(); } catch (e2) {}
    try { src.disconnect(); } catch (e3) {}
  }
  function apStopTicker() { if (apState.tickTimer) { clearInterval(apState.tickTimer); apState.tickTimer = 0; } }
  function apStartTicker() { apStopTicker(); apState.tickTimer = setInterval(apTick, 50); }

  function apCurrentTime() {
    if (!apState.playing || !apState.playCtx) return apState.currentTime;
    var elapsed = Math.max(0, apState.playCtx.currentTime - apState.startCtxTime);
    var t = apState.startOffset + elapsed * apState.rate;
    var dur = apState.duration || 0;
    if (dur > 0 && apState.loop) t = t % dur;
    else if (dur > 0 && t > dur) t = dur;
    return t;
  }
  function apIdxAtTime(t) {
    var segs = apState.segments;
    if (!segs.length) return -1;
    for (var i = 0; i < segs.length; i++) {
      if (t >= segs[i].start && t < segs[i].end) return i;
    }
    if (t >= segs[segs.length - 1].end - 1e-6) return segs.length - 1;
    return 0;
  }

  function apApplyAnalysis(analysis) {
    var segs = (analysis.segments || []).map(function (s, i) {
      return { start: s.start, end: s.end, symbol: s.symbol, confidence: s.confidence, origSymbol: s.symbol, fixed: false, index: i };
    });
    var fixes = apState.fixes || {};
    Object.keys(fixes).forEach(function (k) {
      var i = parseInt(k, 10);
      if (!isNaN(i) && segs[i] && typeof fixes[k] === 'string' && fixes[k]) {
        segs[i].symbol = fixes[k];
        segs[i].fixed = fixes[k] !== segs[i].origSymbol;
      }
    });
    apState.segments = segs;
    apState.analysis = {
      key: analysis.key, keyMode: analysis.keyMode, keyCorrelation: analysis.keyCorrelation,
      bpm: analysis.bpm, overallConfidence: analysis.overallConfidence, frames: analysis.frames
    };
    apState.currentTime = 0;
    apState.selectedIdx = -1;
    apState.activeIdx = -1;
  }

  function apStartFile(file, opts) {
    opts = opts || {};
    if (!file) return;
    var token = ++apState.runToken;
    apPause();
    apStopSource();
    apSilenceAudioGuide();
    apState.phase = 'analyzing';
    apState.renderedKey = '';
    apState.fileName = opts.name || file.name || '音源';
    apState.isDemo = !!opts.demo;
    apState.progress = 0; apState.progressLabel = 'ファイルを読み込み中…'; apState.error = '';
    apState.buffer = null; apState.duration = 0; apState.segments = []; apState.analysis = null;
    apState.fixes = {}; apState.fileId = ''; apState.selectedIdx = -1; apState.activeIdx = -1;
    apState.currentTime = 0; apState.playing = false; apState.seeking = false;
    closeModal();
    showTab('audio', { force: true });
    renderAudioScreen();
    apReadArrayBuffer(file).then(function (ab) {
      if (token !== apState.runToken) return null;
      apState.progress = 4; apState.progressLabel = '音声をデコード中…'; apUpdateAnalyzingUI();
      return A.decodeAudioData(ab).then(function (buf) {
        if (token !== apState.runToken) return null;
        return buf;
      });
    }).then(function (buf) {
      if (!buf || token !== apState.runToken) return null;
      apState.buffer = buf;
      apState.duration = buf.duration;
      var seed = (opts.demo ? 'demo-fmaj7-g7-em7-am7' : (opts.name || file.name || 'audio')) + '|' + Number(buf.duration).toFixed(2) + '|' + buf.length + '|' + (buf.sampleRate || 0);
      apState.fileId = 'a' + apGenId(seed);
      var saved = lsGet(STORAGE.audioFixes(apState.fileId), null);
      apState.fixes = (saved && typeof saved === 'object') ? saved : {};
      return apAnalyzeAudioBufferAsync(buf, function (pct, label) {
        if (token !== apState.runToken) return;
        apState.progress = clamp(pct, 0, 99);
        apState.progressLabel = label;
        apUpdateAnalyzingUI();
      });
    }).then(function (analysis) {
      if (!analysis || token !== apState.runToken) return;
      apApplyAnalysis(analysis);
      apState.progress = 100; apState.progressLabel = '完了';
      apState.phase = 'ready'; apState.renderedKey = '';
      renderAudioScreen();
      var nFix = Object.keys(apState.fixes || {}).length;
      showToast('コード解析が完了しました（' + apState.segments.length + '区間' + (nFix ? '・手直し' + nFix + '件を反映' : '') + '）', 'success');
    }).catch(function (err) {
      if (token !== apState.runToken) return;
      apState.phase = 'error';
      var msg = (err && err.message) ? err.message : String(err || '');
      if (/decode/i.test(msg)) msg = 'この音源ファイルを読み込めませんでした。MP3 / WAV / M4A のファイルか確認してください。';
      else if (!A.hasWebAudio()) msg = 'この端末では Web Audio が利用できないため、音源解析を実行できません。';
      apState.error = msg || '音源を解析できませんでした。';
      renderAudioScreen();
    });
  }

  function apDemo() {
    try { A.unlock(); } catch (e0) {}
    try {
      var bytes = apBuildDemoWavBytes();
      var blob;
      try { blob = new File([bytes], 'demo-Fmaj7-G7-Em7-Am7.wav', { type: 'audio/wav' }); }
      catch (eF) {
        blob = new Blob([bytes], { type: 'audio/wav' });
        try { Object.defineProperty(blob, 'name', { value: 'demo-Fmaj7-G7-Em7-Am7.wav' }); } catch (e2) {}
      }
      apStartFile(blob, { demo: true, name: 'デモ音源（Fmaj7 - G7 - Em7 - Am7）' });
    } catch (e) {
      showToast('デモ音源を作れませんでした', 'error', String(e && e.message || e));
    }
  }

  /* --------------------------------------------------------------- HTML views */
  function apAnalyzingHTML() {
    var pct = clamp(Math.round(apState.progress || 0), 0, 99);
    return '<div class="ap-analyzing card" id="apAnalyzing" role="status" aria-live="polite">' +
      '<div class="ap-an-spin" aria-hidden="true"></div>' +
      '<h2>音源を解析中…</h2>' +
      '<p class="small muted ap-an-file">「' + escapeHtml(apState.fileName) + '」からコードを自動で判定しています。そのまま少しお待ちください。</p>' +
      '<div class="ap-progress" id="apProgressBar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><div class="ap-progress-fill" id="apProgressFill" style="width:' + pct + '%"></div></div>' +
      '<div class="row-between small"><span id="apProgressLabel">' + escapeHtml(apState.progressLabel || '準備中…') + '</span><strong id="apProgressPct">' + pct + '%</strong></div>' +
      '<p class="tiny muted ap-privacy-line">🔒 解析はすべてこの端末の中で行っています（外部サーバー送信ゼロ）。</p>' +
      '<button type="button" class="btn ghost sm" data-act="ap-exit">キャンセルして戻る</button>' +
      '</div>';
  }
  function apErrorHTML() {
    return '<div class="ap-analyzing ap-error card" role="alert">' +
      '<h2>音源を解析できませんでした</h2>' +
      '<p class="small">' + escapeHtml(apState.error || '音源ファイルを読み込めませんでした。') + '</p>' +
      '<p class="tiny muted">MP3 / WAV / M4A の一般的な音源ファイルでお試しください。ファイルは端末内だけで処理され、外部には送信されません。</p>' +
      '<div class="ap-err-actions"><button type="button" class="btn primary sm" data-act="ap-exit">楽曲・進行へ戻る</button>' +
      '<button type="button" class="btn tonal sm" data-act="ap-demo">▶ デモ音源で試す</button></div>' +
      '</div>';
  }
  function apRibbonHTML() {
    var html = '';
    apState.segments.forEach(function (seg, i) {
      var dur = Math.max(0.2, seg.end - seg.start);
      var flex = Math.max(0.5, Math.min(4, dur));
      var cls = 'ap-chip' + (seg.symbol === 'N.C.' ? ' nc' : '') + (seg.fixed ? ' fixed' : '');
      html += '<button type="button" role="listitem" class="' + cls + '" data-act="ap-chip" data-idx="' + i + '" style="flex:' + flex.toFixed(2) + ' 0 0" aria-label="' + escapeAttr(seg.symbol + ' ' + apFormatTime(seg.start) + ' へ移動') + '">' +
        '<span class="ap-chip-sym">' + (seg.symbol === 'N.C.' ? 'N.C.' : renderColoredChord(seg.symbol)) + '</span>' +
        '<span class="ap-chip-meta">' + escapeHtml(apFormatShortTime(seg.start)) + (seg.fixed ? ' ✎' : '') + '</span></button>';
    });
    return html;
  }
  function apDetailHTML(idx) {
    var seg = apState.segments[idx];
    if (!seg) return '<p class="muted small">コードがありません。</p>';
    var a = apState.analysis || {};
    var keyStr = a.key || 'C';
    var parsed = null;
    if (seg.symbol !== 'N.C.') {
      try { parsed = T.parseChord(seg.symbol); } catch (e) { parsed = null; }
    }
    if (!parsed || parsed.isNoChord || !parsed.supported) {
      return '<div class="apd-head"><div class="apd-title"><span class="apd-kicker tiny muted">現在のコード詳細 ・ ' + escapeHtml(apFormatTime(seg.start)) + '〜' + escapeHtml(apFormatTime(seg.end)) + '</span>' +
        '<div class="apd-sym-row"><h2 class="apd-sym" id="apDetailSym"><span class="ap-nc">N.C.</span></h2><span class="badge soft">コードなし（休符・ブレイク）</span>' + (seg.fixed ? '<span class="badge ap-fixed">✎ 手直し済み</span>' : '') + '</div>' +
        '<p class="small muted">この区間は無音、またはコードとして判定できません。正しいコードに直すこともできます。</p></div>' +
        '<div class="apd-actions"><button type="button" class="btn ghost sm ap-edit-btn" data-act="ap-edit-current">✎ コードを直す</button></div></div>';
    }
    var analysis = T.analyzeChord(parsed, keyStr);
    var fingering = null;
    try { fingering = D.getGuitarFingering(parsed); } catch (eG) {}
    var kbHands = state.settings.keyboardHands === 'both' ? 'both' : 'right';
    var fnShort = analysis.function === 'S' ? 'SD' : analysis.function;
    var fnClass = analysis.diatonic ? ('fn-' + (analysis.function || 'x')) : 'fn-x';
    var fnTxt = analysis.diatonic ? ((fnShort || '—') + ' ・ ' + (analysis.romanDisplay || analysis.roman || '')) : '非ダイアトニック';
    var fnTitle = analysis.diatonic ? analysis.functionLabel : 'ダイアトニック外（借用和音・セカンダリードミナントなど）';
    var notesHtml = '';
    parsed.tones.forEach(function (t) {
      notesHtml += '<span class="note-chip role-' + t.group + '"><i class="role-dot role-' + t.group + '"></i><strong>' + escapeHtml(t.note) + '</strong><small>' + escapeHtml(t.role === 'root' ? 'R・ルート' : t.label) + '</small></span>';
    });
    if (parsed.bass) notesHtml += '<span class="note-chip bass-chip"><i class="role-dot bass" style="--ct-color:var(--ct-pc-' + (parsed.bassPc != null ? parsed.bassPc : 9) + ')"></i><strong>' + escapeHtml(parsed.bass) + '</strong><small>ベース</small></span>';
    var h = '';
    h += '<div class="apd-head"><div class="apd-title">' +
      '<span class="apd-kicker tiny muted">現在のコード詳細 ・ ' + escapeHtml(apFormatTime(seg.start)) + '〜' + escapeHtml(apFormatTime(seg.end)) + '</span>' +
      '<div class="apd-sym-row"><h2 class="apd-sym" id="apDetailSym">' + renderColoredChord(parsed.display) + '</h2>' +
      '<span class="badge tonal">' + escapeHtml(parsed.label) + '</span>' +
      '<span class="badge ap-fn ' + fnClass + '" title="' + escapeAttr(fnTitle) + '">' + escapeHtml(fnTxt) + '</span>' +
      (seg.fixed ? '<span class="badge ap-fixed">✎ 手直し済み</span>' : '') + '</div>' +
      '<p class="small muted apd-func">' + escapeHtml(analysis.categoryLabel) + ' ・ ' + escapeHtml(analysis.functionLabel) + (analysis.diatonic && analysis.degree ? ' ・ 度数 ' + analysis.degree : '') + ' ・ 確信度 ' + Math.round((seg.confidence || 0) * 100) + '%</p>' +
      '</div>' +
      '<div class="apd-actions">' +
      '<button type="button" class="btn tonal sm" data-act="ap-try-chord">' + svgIcon('sound') + 'このコードだけ試聴</button>' +
      '<button type="button" class="btn ghost sm" data-act="ap-open-detail" data-chord="' + escapeAttr(parsed.display) + '">詳細を開く</button>' +
      '<button type="button" class="btn ghost sm" data-act="ap-practice-chord" data-chord="' + escapeAttr(parsed.display) + '">🎯 練習モードで特訓</button>' +
      '<button type="button" class="btn ghost sm ap-edit-btn" data-act="ap-edit-current">✎ コードを直す</button>' +
      '</div></div>';
    h += '<div class="apd-notes">' + notesHtml + '</div>' + legendHTML();
    h += '<div class="detail-grid apd-grid">';
    h += '<div class="detail-card instrument-card apd-card">' +
      '<div class="row-between apd-card-head"><h3>鍵盤ガイド</h3>' +
      '<div class="seg small kb-hands-seg" role="tablist" aria-label="鍵盤ガイドの手の表示切替">' +
      '<button type="button" class="' + (kbHands === 'right' ? 'active' : '') + '" data-act="ap-hands" data-hands="right" role="tab" aria-selected="' + (kbHands === 'right') + '">右手だけ</button>' +
      '<button type="button" class="' + (kbHands === 'both' ? 'active' : '') + '" data-act="ap-hands" data-hands="both" role="tab" aria-selected="' + (kbHands === 'both') + '">両手で</button></div></div>' +
      (kbHands === 'both' ? '<p class="tiny muted apd-octnote">左手 C3〜B3 ・ 右手 C4〜B5（指番号 1＝親指〜5＝小指）</p>' : '<p class="tiny muted apd-octnote">C' + state.settings.octave + ' 〜 B' + (state.settings.octave + 1) + '（2オクターブ・指番号 1＝親指〜5＝小指）</p>') +
      keyboardGuideHTML(parsed, { octave: state.settings.octave, hands: kbHands }) +
      '<p class="tiny muted">鍵盤をタップすると単音が鳴ります。</p></div>';
    h += '<div class="detail-card apd-card apd-guitar-card"><div class="apd-card-head"><h3>ギターフォーム</h3></div>';
    if (fingering) h += '<div class="guitar-view apd-guitar-view">' + chordDiagramSVG(parsed, fingering) + '</div><p class="tiny muted">' + (fingering.source === 'curated' ? '定番フォーム。' : '自動生成フォーム。') + '点をタップすると発音します。</p>';
    else h += '<p class="muted small">このコードのギター・フォームは自動生成できませんでした。</p>';
    h += '</div></div>';
    h += '<p class="tiny muted apd-tip">※ コードの機能（T / SD / D）は推定キー ' + escapeHtml(keyStr) + ' をもとにした目安です。前後の進行で変わります。</p>';
    return h;
  }
  function apYtPanelHTML() {
    if (!apIsExternalAllowed()) return '';
    return '<details class="ap-yt card" id="apYtPanel">' +
      '<summary>▶ YouTube動画と一緒に再生（任意）</summary>' +
      '<div class="ap-yt-body">' +
      '<p class="small muted">YouTubeの動画URLを貼ると、解析したコード表示のまま動画と再生位置を合わせられます（対応：watch?v= / youtu.be / shorts / live / embed の5形式）。動画はミュートで同期するので、音はこの音源から鳴ります。</p>' +
      '<div class="ap-yt-row"><input id="apYtUrl" type="url" inputmode="url" placeholder="https://www.youtube.com/watch?v=..." aria-label="YouTubeの動画URL" autocomplete="off">' +
      '<button type="button" class="btn primary sm" data-act="ap-yt-load">動画を読み込む</button></div>' +
      '<p class="tiny ap-yt-status" id="apYtStatus" role="status"></p>' +
      '<div id="apYtPlayerWrap" class="hidden"><div id="apYtPlayer"></div></div>' +
      '<div class="ap-yt-sync" id="apYtSyncRow">' +
      '<button type="button" class="btn tonal sm" data-act="ap-yt-sync-to-local">今の位置を動画に合わせる</button>' +
      '<button type="button" class="btn ghost sm" data-act="ap-yt-sync-from">動画の位置を音源に合わせる</button>' +
      '<button type="button" class="btn sm toggle active" id="apYtAutoBtn" data-act="ap-yt-auto-toggle" aria-pressed="true">再生開始で自動同期</button>' +
      '</div></div></details>';
  }
  function apPlayerHTML() {
    var a = apState.analysis || {};
    var keyLabel = a.key ? (a.key + (a.keyMode === 'minor' ? ' マイナー' : ' メジャー')) : '—';
    var bpmTxt = a.bpm ? ('推定 ' + a.bpm + ' BPM') : 'BPM 推定なし';
    var sub = 'Key ' + keyLabel + ' ・ ' + bpmTxt + ' ・ ' + apFormatTime(apState.duration) + ' ・ ' + apState.segments.length + '区間' + (apState.isDemo ? ' ・ デモ音源' : '');
    var maxMs = Math.round((apState.duration || 0) * 1000);
    var volPct = Math.round((apState.volume != null ? apState.volume : 0.9) * 100);
    var rate = apState.rate || 1;
    var html = '';
    html += '<div class="ap-shell" id="apShell" data-phase="ready">';
    html += '<div class="ap-top card">' +
      '<div class="ap-filebar">' +
      '<button type="button" class="btn ghost sm ap-back" data-act="ap-exit">← 楽曲・進行へ</button>' +
      '<div class="ap-filemeta"><strong id="apFileName">' + escapeHtml(apState.fileName) + '</strong><span class="small muted" id="apFileSub">' + escapeHtml(sub) + '</span></div>' +
      '</div>' +
      '<div class="ap-transport">' +
      '<button type="button" class="btn primary ap-playbtn" id="apPlayBtn" data-act="ap-play-pause" aria-label="再生">' + svgIcon('play') + '<span>再生</span></button>' +
      '<div class="ap-time"><span id="apCurTime">0:00</span><span class="muted"> / </span><span id="apTotTime">' + apFormatTime(apState.duration) + '</span></div>' +
      '<div class="ap-transport-side">' +
      '<button type="button" class="btn sm ghost" data-act="ap-back5" aria-label="5秒戻る">−5秒</button>' +
      '<button type="button" class="btn sm ghost" data-act="ap-fwd5" aria-label="5秒進む">＋5秒</button>' +
      '<label class="ap-speed-wrap small">速度 <select id="apSpeed" aria-label="再生速度">' +
      [0.5, 0.75, 1, 1.25].map(function (r) { return '<option value="' + r + '"' + (r === rate ? ' selected' : '') + '>' + r + 'x</option>'; }).join('') +
      '</select></label>' +
      '<button type="button" class="btn sm toggle" id="apLoopBtn" data-act="ap-loop-toggle" aria-pressed="' + (apState.loop ? 'true' : 'false') + '">' + svgIcon('repeat') + 'ループ</button>' +
      '<button type="button" class="btn sm toggle" id="apGuideBtn" data-act="ap-guide-toggle" aria-pressed="' + (apState.guideOn ? 'true' : 'false') + '">ピアノガイド</button>' +
      '</div></div>' +
      '<input id="apSeek" class="ap-seek" type="range" min="0" max="' + maxMs + '" step="10" value="0" aria-label="再生位置">' +
      '<div class="ap-volrow">' + svgIcon('sound') +
      '<input id="apVolume" type="range" min="0" max="100" step="1" value="' + volPct + '" aria-label="音源音量">' +
      '<span id="apVolVal" class="small muted">' + volPct + '</span>' +
      '<span class="tiny muted ap-local-note">🔒 端末内のみ解析・外部送信なし</span>' +
      '</div></div>';
    html += '<div class="ap-stage card" aria-label="コードタイムライン">' +
      '<div class="ap-now">' +
      '<button type="button" class="ap-neighbor ap-prev" id="apPrevBtn" data-act="ap-chip-step" data-step="-1" aria-label="前のコード"><span class="ap-nb-label">前のコード</span><span class="ap-nb-sym">—</span></button>' +
      '<div class="ap-current-wrap">' +
      '<div class="ap-current-label tiny muted">現在のコード</div>' +
      '<div class="ap-current-chord" id="apCurrentChord" aria-live="polite">—</div>' +
      '<div class="ap-meta-row"><span class="ap-conf" id="apConf" title="音テンプレート一致度を0〜100%に換算した目安です">確信度 —</span><span class="ap-fixbadge hidden" id="apFixedBadge">✎ 手直し済み</span></div>' +
      '<div class="ap-remain" aria-hidden="true"><div class="ap-remain-fill" id="apRemainFill"></div></div>' +
      '<div class="ap-remain-label tiny muted" id="apRemainLabel">次のコードまで — 秒</div>' +
      '</div>' +
      '<button type="button" class="ap-neighbor ap-next" id="apNextBtn" data-act="ap-chip-step" data-step="1" aria-label="次のコード"><span class="ap-nb-label">次のコード</span><span class="ap-nb-sym">—</span></button>' +
      '</div>' +
      '<div class="ap-ribbon-wrap"><div class="ap-ribbon" id="apRibbon" role="list" aria-label="コードチップ（タップでその位置へ）"></div></div>' +
      '<p class="tiny muted ap-ribbon-hint">チップをタップするとその位置へ移動して一時停止します。間違った判定は下の「✎ コードを直す」から選び直せます。</p>' +
      '</div>';
    html += '<div id="apDetail" class="ap-detail card" aria-live="polite"></div>';
    html += apYtPanelHTML();
    html += '</div>';
    return html;
  }

  function renderAudioScreen() {
    var host = $('#audioContent');
    if (!host) return;
    if (apState.phase === 'ready' && apState.renderedKey === apState.fileId && $('#apShell')) {
      apSyncUIFromState();
      return;
    }
    if (apState.phase === 'analyzing') {
      host.innerHTML = apAnalyzingHTML();
      apState.renderedKey = '';
      return;
    }
    if (apState.phase === 'error') {
      host.innerHTML = apErrorHTML();
      apState.renderedKey = '';
      return;
    }
    if (apState.phase === 'ready') {
      // reset YT player references (DOM is rebuilt); re-created below if API is already loaded
      apState.yt.player = null; apState.yt.ready = false;
      host.innerHTML = apPlayerHTML();
      apState.renderedKey = apState.fileId;
      var rib = $('#apRibbon'); if (rib) rib.innerHTML = apRibbonHTML();
      apState.activeIdx = -1;
      apState.selectedIdx = -1;
      apUpdatePlayUI();
      apUpdateTickerUI(apState.currentTime);
      if (apState.yt.videoId && window.YT && window.YT.Player) {
        try { apYtCreatePlayer(apState.yt.videoId); } catch (e) {}
      }
      scheduleHScrollRefresh(false);
      return;
    }
    host.innerHTML = '';
    apState.renderedKey = '';
  }

  function apUpdateAnalyzingUI() {
    var pct = clamp(Math.round(apState.progress || 0), 0, 99);
    var fill = $('#apProgressFill'); if (fill) fill.style.width = pct + '%';
    var lbl = $('#apProgressLabel'); if (lbl) lbl.textContent = apState.progressLabel || '解析中…';
    var pEl = $('#apProgressPct'); if (pEl) pEl.textContent = pct + '%';
    var bar = $('#apProgressBar'); if (bar) bar.setAttribute('aria-valuenow', String(pct));
  }

  function apScrollRibbonTo(idx) {
    var rib = $('#apRibbon'); if (!rib) return;
    var chip = rib.querySelector('.ap-chip[data-idx="' + idx + '"]'); if (!chip) return;
    var left = chip.offsetLeft - (rib.clientWidth - chip.offsetWidth) / 2;
    if (left < 0) left = 0;
    try { rib.scrollTo({ left: left, behavior: 'smooth' }); } catch (e) { rib.scrollLeft = left; }
  }

  function apRefreshCurrentUI(idx) {
    var segs = apState.segments;
    if (!segs.length) return;
    if (idx == null || idx < 0) idx = 0;
    if (idx >= segs.length) idx = segs.length - 1;
    var seg = segs[idx];
    var cur = $('#apCurrentChord');
    if (cur) cur.innerHTML = seg.symbol === 'N.C.' ? '<span class="ap-nc">N.C.</span>' : renderColoredChord(seg.symbol);
    var conf = $('#apConf'); if (conf) conf.textContent = '確信度 ' + Math.round((seg.confidence || 0) * 100) + '%';
    var fb = $('#apFixedBadge'); if (fb) fb.classList.toggle('hidden', !seg.fixed);
    var prevBtn = $('#apPrevBtn'), nextBtn = $('#apNextBtn');
    if (prevBtn) {
      var p = segs[idx - 1];
      prevBtn.innerHTML = '<span class="ap-nb-label">前のコード</span><span class="ap-nb-sym">' + (p ? (p.symbol === 'N.C.' ? 'N.C.' : renderColoredChord(p.symbol)) : '—') + '</span>';
      prevBtn.disabled = !p;
    }
    if (nextBtn) {
      var n = segs[idx + 1];
      nextBtn.innerHTML = '<span class="ap-nb-label">次のコード</span><span class="ap-nb-sym">' + (n ? (n.symbol === 'N.C.' ? 'N.C.' : renderColoredChord(n.symbol)) : '—') + '</span>';
      nextBtn.disabled = !n;
    }
    var det = $('#apDetail'); if (det) det.innerHTML = apDetailHTML(idx);
    var chips = $$('#apRibbon .ap-chip');
    chips.forEach(function (c, i) { c.classList.toggle('active', i === idx); c.classList.toggle('selected', i === apState.selectedIdx); });
    apScrollRibbonTo(idx);
    scheduleHScrollRefresh(false);
  }

  function apSetActive(idx, opts) {
    opts = opts || {};
    var segs = apState.segments;
    if (!segs.length) return;
    idx = clamp(idx, 0, segs.length - 1);
    var changed = idx !== apState.activeIdx;
    apState.activeIdx = idx;
    if (changed || opts.force) {
      apRefreshCurrentUI(idx);
      if (apState.guideOn && apState.playing && !opts.silentGuide) apTriggerGuideChord(idx);
    }
  }

  function apUpdateTickerUI(t) {
    if (t == null) t = apState.currentTime;
    var cur = $('#apCurTime'); if (cur) cur.textContent = apFormatTime(t);
    var seek = $('#apSeek');
    if (seek && !apState.seeking) seek.value = String(Math.round(t * 1000));
    var segs = apState.segments;
    var seg = segs[apState.activeIdx] || segs[0];
    if (seg) {
      var span = Math.max(0.05, seg.end - seg.start);
      var remain = Math.max(0, seg.end - t);
      var pct = clamp(100 * remain / span, 0, 100);
      var fill = $('#apRemainFill'); if (fill) fill.style.width = pct.toFixed(1) + '%';
      var lbl = $('#apRemainLabel');
      if (lbl) lbl.textContent = (apState.activeIdx >= segs.length - 1 && segs.length > 0)
        ? ('最後のコード ・ 残り ' + remain.toFixed(1) + ' 秒')
        : ('次のコードまで ' + remain.toFixed(1) + ' 秒');
    }
    var idx = apIdxAtTime(t);
    if (idx >= 0 && idx !== apState.activeIdx) apSetActive(idx, {});
  }

  function apSyncUIFromState() {
    var a = apState.analysis || {};
    var sub = $('#apFileSub');
    if (sub) {
      var keyLabel = a.key ? (a.key + (a.keyMode === 'minor' ? ' マイナー' : ' メジャー')) : '—';
      var bpmTxt = a.bpm ? ('推定 ' + a.bpm + ' BPM') : 'BPM 推定なし';
      sub.textContent = 'Key ' + keyLabel + ' ・ ' + bpmTxt + ' ・ ' + apFormatTime(apState.duration) + ' ・ ' + apState.segments.length + '区間' + (apState.isDemo ? ' ・ デモ音源' : '');
    }
    var rib = $('#apRibbon'); if (rib) rib.innerHTML = apRibbonHTML();
    apState.activeIdx = -1;
    apUpdatePlayUI();
    apUpdateTickerUI(apState.currentTime);
  }

  function apUpdatePlayUI() {
    var btn = $('#apPlayBtn');
    if (btn) {
      btn.innerHTML = (apState.playing ? svgIcon('pause') + '<span>一時停止</span>' : svgIcon('play') + '<span>再生</span>');
      btn.setAttribute('aria-label', apState.playing ? '一時停止' : '再生');
    }
    var loop = $('#apLoopBtn');
    if (loop) { loop.classList.toggle('active', !!apState.loop); loop.setAttribute('aria-pressed', apState.loop ? 'true' : 'false'); }
    var guide = $('#apGuideBtn');
    if (guide) { guide.classList.toggle('active', !!apState.guideOn); guide.setAttribute('aria-pressed', apState.guideOn ? 'true' : 'false'); }
    var shell = $('#apShell'); if (shell) shell.classList.toggle('is-playing', !!apState.playing);
  }

  /* ------------------------------------------------------- transport controls */
  function apStartSourceAt(sec) {
    apStopSource();
    var target = A.getPlaybackTarget ? A.getPlaybackTarget() : null;
    if (!target || !apState.buffer || !apState.gainNode) return false;
    var ctx = target.ctx;
    var src = ctx.createBufferSource();
    src.buffer = apState.buffer;
    src.playbackRate.value = apState.rate;
    src.loop = !!apState.loop;
    src.connect(apState.gainNode);
    apState.sourceNode = src;
    apState.playCtx = ctx;
    apState.startCtxTime = ctx.currentTime;
    var off = Math.max(0, Math.min(sec, Math.max(0, apState.buffer.duration - 0.002)));
    apState.startOffset = off;
    try { src.start(0, off); }
    catch (e) { try { src.start(0, 0); apState.startOffset = 0; } catch (e2) {} }
    return true;
  }
  function apPlay() {
    if (apState.phase !== 'ready' || !apState.buffer || apState.playing) return;
    var target = A.getPlaybackTarget ? A.getPlaybackTarget() : null;
    if (!target) { showToast('音源を再生できません', 'error', 'この環境では Web Audio が利用できません。'); return; }
    try { A.unlock(); } catch (eU) {}
    var ctx = target.ctx;
    if (apState.currentTime >= apState.duration - 0.03) apState.currentTime = 0;
    if (!apState.gainNode) {
      try {
        apState.gainNode = ctx.createGain();
        apState.gainNode.gain.value = apState.volume;
        apState.gainNode.connect(target.destination);
      } catch (e) { apState.gainNode = null; }
    }
    if (!apState.gainNode) { showToast('音源を再生できません', 'error', '音声出力を初期化できませんでした。'); return; }
    if (!apStartSourceAt(apState.currentTime)) return;
    apState.playing = true;
    try { A.setBusyHold('audioPlayer', true); } catch (eH) {}
    apStartTicker();
    apUpdatePlayUI();
    if (apState.guideOn) apTriggerGuideChord(apState.activeIdx >= 0 ? apState.activeIdx : apIdxAtTime(apState.currentTime));
    if (apState.yt && apState.yt.ready && apState.yt.autoSync) apYtPlayFromLocal();
  }
  function apPause() {
    if (!apState.playing) return;
    apState.currentTime = apCurrentTime();
    apState.playing = false;
    apStopSource();
    apStopTicker();
    apSilenceAudioGuide();
    try { A.setBusyHold('audioPlayer', false); } catch (e) {}
    apUpdatePlayUI();
    var idxNow = apIdxAtTime(apState.currentTime);
    if (idxNow >= 0) apUpdateTickerUI(apState.currentTime);
    if (apState.yt && apState.yt.ready && apState.yt.autoSync) apYtPauseFromLocal();
  }
  function apTick() {
    if (!apState.playing) return;
    var t = apCurrentTime();
    if (!apState.loop && t >= apState.duration - 0.005) {
      apState.currentTime = apState.duration;
      apFinishPlayback();
      return;
    }
    apState.currentTime = t;
    apUpdateTickerUI(t);
  }
  function apFinishPlayback() {
    apState.playing = false;
    apStopSource();
    apStopTicker();
    apSilenceAudioGuide();
    try { A.setBusyHold('audioPlayer', false); } catch (e) {}
    apUpdatePlayUI();
    apUpdateTickerUI(apState.currentTime);
    if (apState.yt && apState.yt.ready && apState.yt.autoSync) apYtPauseFromLocal();
  }
  function apSeekTo(sec, keepPlaying) {
    if (apState.phase !== 'ready') return;
    sec = clamp(Number(sec) || 0, 0, apState.duration || 0);
    if (apState.playing) {
      apStopSource();
      apSilenceAudioGuide();
      apState.currentTime = sec;
      apState.activeIdx = -1;
      apState.selectedIdx = -1;
      apStartSourceAt(sec);
      apUpdateTickerUI(sec);
      if (apState.yt && apState.yt.ready && apState.yt.autoSync) apYtSeekLocal();
    } else {
      apState.currentTime = sec;
      apState.activeIdx = -1;
      apState.selectedIdx = -1;
      apUpdateTickerUI(sec);
      var chips = $$('#apRibbon .ap-chip');
      chips.forEach(function (c) { c.classList.remove('selected'); });
    }
  }
  function apSeekBy(delta) {
    if (apState.phase !== 'ready') return;
    var t = apState.playing ? apCurrentTime() : apState.currentTime;
    apSeekTo(clamp(t + delta, 0, apState.duration || 0));
  }
  function apSetRate(rate) {
    rate = [0.5, 0.75, 1, 1.25].indexOf(Number(rate)) >= 0 ? Number(rate) : 1;
    if (apState.playing) {
      var t = apCurrentTime();
      apState.currentTime = t;
      apState.startOffset = t;
      if (apState.playCtx) apState.startCtxTime = apState.playCtx.currentTime;
    }
    apState.rate = rate;
    if (apState.sourceNode) { try { apState.sourceNode.playbackRate.value = rate; } catch (e) {} }
  }
  function apSetVolume(v) {
    v = clamp(Number(v), 0, 1);
    if (!isFinite(v)) v = 0.9;
    apState.volume = v;
    if (apState.gainNode) { try { apState.gainNode.gain.value = v; } catch (e) {} }
    var lbl = $('#apVolVal'); if (lbl) lbl.textContent = String(Math.round(v * 100));
  }
  function apToggleLoop() {
    apState.loop = !apState.loop;
    if (apState.sourceNode) { try { apState.sourceNode.loop = apState.loop; } catch (e) {} }
    apUpdatePlayUI();
    showToast(apState.loop ? 'ループ再生 ON' : 'ループ再生 OFF', 'info');
  }
  function apTriggerGuideChord(idx) {
    apSilenceAudioGuide();
    if (!apState.guideOn) return;
    var seg = apState.segments[idx];
    if (!seg || seg.symbol === 'N.C.') return;
    var parsed = T.parseChord(seg.symbol);
    if (!parsed || !parsed.supported || parsed.isNoChord) return;
    var midis = chordMidiNotes(parsed, state.settings.octave);
    if (!midis.length) return;
    try { A.playChord(midis, { instrument: state.settings.instrument, velocity: 0.58, strum: 0, _tag: 'audioGuide' }); } catch (e) {}
  }
  function apToggleGuide() {
    apState.guideOn = !apState.guideOn;
    if (apState.guideOn) {
      showToast('ピアノガイド ON（音源に重ねてコードを鳴らします）', 'info');
      if (apState.playing) apTriggerGuideChord(apState.activeIdx >= 0 ? apState.activeIdx : apIdxAtTime(apState.currentTime));
    } else {
      apSilenceAudioGuide();
      showToast('ピアノガイド OFF', 'info');
    }
    apUpdatePlayUI();
  }
  function apChipTap(idx) {
    var seg = apState.segments[idx];
    if (!seg) return;
    if (apState.playing) apPause();
    apSeekTo(seg.start);
    apState.selectedIdx = idx;
    var chips = $$('#apRibbon .ap-chip');
    chips.forEach(function (c, i) { c.classList.toggle('selected', i === idx); });
    apScrollRibbonTo(idx);
    showToast(seg.symbol + '（' + apFormatTime(seg.start) + '）へ移動して一時停止しました', 'info');
  }
  function apChipStep(step) {
    if (!apState.segments.length) return;
    var base = apState.activeIdx >= 0 ? apState.activeIdx : apIdxAtTime(apState.currentTime);
    var idx = clamp(base + step, 0, apState.segments.length - 1);
    if (idx === base) return;
    apChipTap(idx);
  }

  /* ------------------------------------------------- code correction bottom sheet */
  function openApFixModal(idx) {
    var seg = apState.segments[idx];
    if (!seg) return;
    if (apState.playing) apPause();
    var root = 0, qid = 'maj', noChord = false;
    if (seg.symbol === 'N.C.') noChord = true;
    else {
      var parsed = T.parseChord(seg.symbol);
      if (parsed && parsed.supported && !parsed.isNoChord && parsed.rootPc != null) {
        root = parsed.rootPc;
        var map = { maj: 'maj', min: 'm', dom7: '7', maj7: 'maj7', min7: 'm7', m7b5: 'm7b5', dim: 'dim', aug: 'aug', sus4: 'sus4' };
        qid = map[parsed.qualityKey] || 'maj';
        var okQ = false;
        for (var i = 0; i < AP_QUALITIES.length; i++) if (AP_QUALITIES[i].id === qid) okQ = true;
        if (!okQ) qid = 'maj';
      }
    }
    apFixState = { idx: idx, root: root, quality: qid, noChord: noChord };
    renderApFixModal();
  }
  function apFixSymbol() {
    if (!apFixState) return '';
    if (apFixState.noChord) return 'N.C.';
    var q = AP_QUALITIES[0];
    for (var i = 0; i < AP_QUALITIES.length; i++) if (AP_QUALITIES[i].id === apFixState.quality) { q = AP_QUALITIES[i]; break; }
    return AP_ROOT_NAMES[apFixState.root] + q.suffix;
  }
  function renderApFixModal() {
    if (!apFixState) return;
    var seg = apState.segments[apFixState.idx];
    var sym = apFixSymbol();
    var hasFix = !!(apState.fixes && apState.fixes[apFixState.idx]);
    var inner = '';
    inner += '<div class="modal-head"><h2>コードを直す</h2><button type="button" class="icon-btn" data-act="close-modal" aria-label="閉じる">' + svgIcon('x') + '</button></div>';
    inner += '<div class="modal-body ap-fix-body">';
    inner += '<p class="small muted">' + (seg ? escapeHtml(apFormatTime(seg.start)) + '〜' + escapeHtml(apFormatTime(seg.end)) + ' の区間 ・ いまの判定: <strong>' + escapeHtml(seg.symbol) + '</strong>' : '') + '</p>';
    inner += '<div class="ap-fix-preview" id="apFixPreview">' + (apFixState.noChord ? '<span class="ap-nc">N.C.</span>' : renderColoredChord(sym)) + '<small class="muted">このコードに直します</small></div>';
    inner += '<h3>ルート音</h3><div class="ap-fix-grid ap-fix-roots" role="group" aria-label="ルート音">';
    for (var pc = 0; pc < 12; pc++) {
      var on = !apFixState.noChord && apFixState.root === pc;
      inner += '<button type="button" class="ap-fix-btn ap-fix-root' + (on ? ' active' : '') + '" data-act="ap-fix-root" data-pc="' + pc + '" aria-pressed="' + on + '">' + AP_ROOT_NAMES[pc] + '</button>';
    }
    inner += '</div>';
    inner += '<h3>コードの種類</h3><div class="ap-fix-grid ap-fix-quals" role="group" aria-label="コードの種類">';
    AP_QUALITIES.forEach(function (q) {
      var on2 = !apFixState.noChord && apFixState.quality === q.id;
      inner += '<button type="button" class="ap-fix-btn ap-fix-qual' + (on2 ? ' active' : '') + '" data-act="ap-fix-qual" data-q="' + q.id + '" aria-pressed="' + on2 + '">' + escapeHtml(q.label) + '</button>';
    });
    inner += '<button type="button" class="ap-fix-btn ap-fix-qual ap-fix-nc' + (apFixState.noChord ? ' active' : '') + '" data-act="ap-fix-nc" aria-pressed="' + apFixState.noChord + '">N.C.（コードなし）</button>';
    inner += '</div>';
    inner += '<div class="ap-fix-actions">' +
      '<button type="button" class="btn primary" data-act="ap-fix-save" id="apFixSaveBtn">' + (apFixState.noChord ? 'N.C. に直す' : '「' + escapeHtml(sym) + '」に直す') + '</button>' +
      '<button type="button" class="btn ghost" data-act="close-modal">キャンセル</button>' +
      (hasFix ? '<button type="button" class="btn ghost danger-text" data-act="ap-fix-reset">元の判定に戻す</button>' : '') +
      '</div>';
    inner += '<p class="tiny muted">直した内容はこの音源の手直しとして端末内に自動保存されます。次に同じ音源を開いたときも反映されます。</p>';
    inner += '</div>';
    openModal(inner, 'コードを直す');
    var modal = $('.modal'); if (modal) modal.classList.add('ap-fix-modal');
  }
  function apFixSave() {
    if (!apFixState) return;
    var idx = apFixState.idx, seg = apState.segments[idx];
    if (!seg) { closeModal(); return; }
    var sym = apFixSymbol();
    if (sym === seg.origSymbol) delete apState.fixes[idx];
    else apState.fixes[idx] = sym;
    lsSet(STORAGE.audioFixes(apState.fileId), apState.fixes);
    seg.symbol = sym;
    seg.fixed = sym !== seg.origSymbol;
    closeModal();
    var t = apState.playing ? apCurrentTime() : apState.currentTime;
    apState.currentTime = t;
    apState.selectedIdx = idx;
    apRebuildRibbonAndRefresh(idx, t);
    showToast(sym + ' に直しました（端末内に自動保存）', 'success');
  }
  function apFixReset() {
    if (!apFixState) return;
    var idx = apFixState.idx, seg = apState.segments[idx];
    if (!seg) { closeModal(); return; }
    delete apState.fixes[idx];
    lsSet(STORAGE.audioFixes(apState.fileId), apState.fixes);
    seg.symbol = seg.origSymbol;
    seg.fixed = false;
    closeModal();
    var t = apState.playing ? apCurrentTime() : apState.currentTime;
    apState.currentTime = t;
    apRebuildRibbonAndRefresh(idx, t);
    showToast('元の判定に戻しました', 'info');
  }
  function apRebuildRibbonAndRefresh(preferIdx, t) {
    var rib = $('#apRibbon'); if (rib) rib.innerHTML = apRibbonHTML();
    var ai = apIdxAtTime(t);
    if (ai < 0) ai = preferIdx;
    apState.activeIdx = -1;
    if (apState.playing) {
      apUpdateTickerUI(t);
    } else {
      apState.activeIdx = clamp(ai, 0, apState.segments.length - 1);
      apUpdateTickerUI(t);
      apState.activeIdx = clamp(ai, 0, apState.segments.length - 1);
      apRefreshCurrentUI(ai);
    }
  }

  /* ------------------------------------------------------- YouTube sync (Pages only) */
  function apExternalAllowedFor(host, protocol) {
    if (protocol === 'pickle:' || protocol === 'file:') return false;
    host = String(host || '').toLowerCase();
    if (host === 'osushihab.github.io') return true;
    if (host === 'localhost' || host === '127.0.0.1') return true;
    return false;
  }
  function apIsExternalAllowed() {
    try { return apExternalAllowedFor(location.hostname, location.protocol); } catch (e) { return false; }
  }
  function apSetYtStatus(msg, kind) {
    var el = $('#apYtStatus'); if (!el) return;
    el.textContent = msg || '';
    el.className = 'tiny ap-yt-status' + (kind ? ' ' + kind : '');
  }
  function apEnsureYtApi() {
    return new Promise(function (resolve, reject) {
      if (window.YT && window.YT.Player) { resolve(window.YT); return; }
      if (apState.yt.apiRequested) {
        var tries = 0;
        var iv = setInterval(function () {
          tries++;
          if (window.YT && window.YT.Player) { clearInterval(iv); resolve(window.YT); }
          else if (tries > 150) { clearInterval(iv); reject(new Error('timeout')); }
        }, 200);
        return;
      }
      var prevReady = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = function () {
        if (typeof prevReady === 'function') { try { prevReady(); } catch (e) {} }
        resolve(window.YT);
      };
      apState.yt.apiRequested = true;
      var s = document.createElement('script');
      s.src = AP_YT_SCRIPT; s.async = true;
      s.onerror = function () { apState.yt.apiRequested = false; reject(new Error('load failed')); };
      document.head.appendChild(s);
    });
  }
  function apYtCreatePlayer(videoId) {
    var YT = window.YT;
    if (!YT || !YT.Player) return;
    var wrap = $('#apYtPlayerWrap'); if (wrap) wrap.classList.remove('hidden');
    var host = $('#apYtPlayer');
    if (!host) return;
    try { if (apState.yt.player && apState.yt.player.destroy) apState.yt.player.destroy(); } catch (e) {}
    host.innerHTML = '';
    apState.yt.ready = false;
    apState.yt.player = new YT.Player('apYtPlayer', {
      width: '100%', height: '220', videoId: videoId,
      playerVars: { rel: 0, modestbranding: 1, playsinline: 1, mute: 1 },
      events: {
        onReady: function (ev) {
          apState.yt.ready = true;
          try { ev.target.mute(); } catch (e) {}
          apSetYtStatus('動画を読み込みました（ミュート）。位置を同期できます。', 'success');
        },
        onError: function () {
          apState.yt.ready = false;
          apSetYtStatus('この動画は埋め込み再生できませんでした。', 'error');
        }
      }
    });
  }
  function apYtLoadUrl() {
    if (!apIsExternalAllowed()) return;
    var inp = $('#apYtUrl');
    var raw = inp ? inp.value : '';
    var res = (AIT && AIT.parseYouTubeUrl) ? AIT.parseYouTubeUrl(raw) : null;
    if (!res || !res.ok) {
      apSetYtStatus((res && res.error && res.error.message) || 'YouTubeのURLを確認してください（watch?v= / youtu.be / shorts / live / embed の5形式）。', 'error');
      return;
    }
    apState.yt.videoId = res.id;
    apState.yt.ready = false;
    apSetYtStatus('動画を読み込み中…', 'info');
    apEnsureYtApi().then(function () {
      apYtCreatePlayer(res.id);
    }).catch(function () {
      apState.yt.apiRequested = false;
      apSetYtStatus('YouTubeを読み込めませんでした（オフライン環境では動画同期は使えません）。', 'error');
    });
  }
  function apYtSyncToLocal() {
    var yt = apState.yt;
    if (!yt.ready || !yt.player) { apSetYtStatus('先に動画を読み込んでください。', 'error'); return; }
    var t = apState.playing ? apCurrentTime() : apState.currentTime;
    try { yt.player.seekTo(t, true); apSetYtStatus('動画の再生位置を ' + apFormatTime(t) + ' に合わせました。', 'success'); } catch (e) {}
  }
  function apYtSyncFrom() {
    var yt = apState.yt;
    if (!yt.ready || !yt.player || !yt.player.getCurrentTime) { apSetYtStatus('先に動画を読み込んでください。', 'error'); return; }
    try {
      var t = Number(yt.player.getCurrentTime()) || 0;
      if (apState.playing) apPause();
      apSeekTo(clamp(t, 0, apState.duration || 0));
      apSetYtStatus('音源の位置を動画に合わせました（' + apFormatTime(t) + '）。', 'success');
    } catch (e) {}
  }
  function apYtToggleAuto(el) {
    apState.yt.autoSync = !apState.yt.autoSync;
    if (el) { el.classList.toggle('active', apState.yt.autoSync); el.setAttribute('aria-pressed', apState.yt.autoSync ? 'true' : 'false'); }
    apSetYtStatus(apState.yt.autoSync ? '再生開始で動画も同期します。' : '自動同期をOFFにしました。', 'info');
  }
  function apYtPlayFromLocal() {
    var yt = apState.yt; if (!yt.ready || !yt.player) return;
    try { yt.player.seekTo(apCurrentTime(), true); if (yt.player.playVideo) yt.player.playVideo(); } catch (e) {}
  }
  function apYtPauseFromLocal() { var yt = apState.yt; if (!yt || !yt.ready || !yt.player || !yt.player.pauseVideo) return; try { yt.player.pauseVideo(); } catch (e) {} }
  function apYtSeekLocal() { var yt = apState.yt; if (!yt || !yt.ready || !yt.player) return; try { yt.player.seekTo(apCurrentTime(), true); } catch (e) {} }

  /* ========================================================= EVENTS / ACTIONS */
  function clearPressedButtons() {
    $$('.btn.pressed').forEach(function (b) { b.classList.remove('pressed'); });
  }

  function bindGlobalEvents() {
    // click delegation
    document.addEventListener('click', function (e) {
      var el = e.target.closest ? e.target.closest('[data-act], [data-tab]') : null;
      if (!el) return;
      // nav
      if (el.dataset.tab && el.classList.contains('nav-btn')) { showTab(el.dataset.tab); return; }
      var act = el.dataset.act;
      if (!act) return;
      // sound buttons already fired on pointerdown: ignore the follow-up click
      if (el._pdAt && (performance.now() - el._pdAt) < 900) { el._pdAt = 0; return; }
      handleAction(act, el, e);
      scheduleHScrollRefresh(true);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        var el = document.activeElement;
        if (el && el.matches && el.matches('[role="button"][data-act]')) { e.preventDefault(); handleAction(el.dataset.act, el, e); }
      }
      if (e.key === 'Escape') { if ($('#modalRoot').innerHTML) closeModal(); }
    });
    // search input / live ChordTube preview
    document.addEventListener('input', function (e) {
      var id = e.target && e.target.id;
      if (id === 'libSearch') { state.libFilters.q = e.target.value; state.libFilters.limit = DICT_LIMIT; renderLibGrid(); }
      else if (id === 'settingsVolume') {
        var v = clamp(Number(e.target.value) / 100, 0, 1);
        state.settings.volume = v;
        A.setVolume(v);
        var lbl = $('#volumeVal'); if (lbl) lbl.textContent = String(Math.round(v * 100));
      }
      else if (id === 'ctText') { scheduleCTAutoPreview(); }
      else if (id === 'ctUrl') { updateCTLink(); }
      else if (id === 'sdbTitleQ') { state.songdb.queryTitle = e.target.value || ''; renderSongDbList(); }
      else if (id === 'sdbArtistQ') { state.songdb.queryArtist = e.target.value || ''; renderSongDbList(); }
      else if (id === 'aiText') {
        aiState.text = e.target.value;
        clearTimeout(aiState._debounce);
        aiState._debounce = setTimeout(function () { aiAnalyze(); }, 240);
      }
      else if (id === 'rdSearch') {
        researchDocState.query = e.target.value || '';
        renderResearchDocs();
      }
      else if (id === 'apSeek') {
        apState.seeking = true;
        var apSt = (Number(e.target.value) || 0) / 1000;
        var apCurEl = $('#apCurTime'); if (apCurEl) apCurEl.textContent = apFormatTime(apSt);
        var apIdxTmp = apIdxAtTime(apSt);
        var apSegTmp = apState.segments[apIdxTmp];
        if (apSegTmp) {
          var apRemain = Math.max(0, apSegTmp.end - apSt);
          var apFill = $('#apRemainFill');
          if (apFill) apFill.style.width = clamp(100 * apRemain / Math.max(0.05, apSegTmp.end - apSegTmp.start), 0, 100).toFixed(1) + '%';
          var apLbl = $('#apRemainLabel'); if (apLbl) apLbl.textContent = '次のコードまで ' + apRemain.toFixed(1) + ' 秒';
        }
      }
      else if (id === 'apVolume') {
        apSetVolume(clamp(Number(e.target.value) / 100, 0, 1));
      }
    });
    document.addEventListener('paste', function (e) {
      var t = e.target;
      if (t && t.id === 'ctText') setTimeout(scheduleCTAutoPreview, 0);
    });
    document.addEventListener('change', function (e) {
      var id = e.target && e.target.id;
      if (id === 'libSearch') return;
      if (id === 'sdbMidiFile') {
        var mfile = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!mfile) return;
        handleMidiFile(mfile);
        return;
      }
      if (id === 'aiAudioFile') {
        var afile = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!afile) return;
        aiInspectAudioFile(afile);
        return;
      }
      if (id === 'apFileInput') {
        var apfile = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!apfile) return;
        apStartFile(apfile);
        return;
      }
      if (id === 'apSpeed') { apSetRate(parseFloat(e.target.value) || 1); return; }
      if (id === 'apSeek') { apState.seeking = false; apSeekTo((Number(e.target.value) || 0) / 1000); return; }
      if (id === 'apVolume') { apSetVolume(clamp(Number(e.target.value) / 100, 0, 1)); return; }
      if (id === 'settingsVolume') { saveSettings(); return; }
      if (id === 'settingsCustomSec') {
        var n = parseInt(e.target.value, 10);
        if (isNaN(n) || n < 1 || n > 300) { showToast('カスタム秒数は1〜300で入力してください', 'error'); e.target.value = state.settings.customSec; return; }
        state.settings.customSec = n; saveSettings(); showToast(n + '秒をカスタム制限時間の初期値に保存しました', 'success'); return;
      }
      if (id === 'detailKeySel') {
        state.detailKey = e.target.value || 'C'; renderDetailModal(); return;
      }
      if (id === 'backupFile' || id === 'songsImportFile' || id === 'songsImportFileCustom') {
        var file = e.target.files && e.target.files[0];
        if (!file) return;
        var isSongsImport = id !== 'backupFile';
        var msgEl = $('#backupMsg');
        var reader = new FileReader();
        reader.onload = function () {
          var res = restoreBackupFromText(String(reader.result || ''), { merge: isSongsImport });
          if (res.ok) {
            showToast(isSongsImport ? 'JSONを読み込みました' : 'バックアップを復元しました', 'success');
            if (isSongsImport) renderSongs(); else renderSettings();
            var msgOk2 = $('#backupMsg');
            if (msgOk2) { msgOk2.className = 'inline-msg success'; msgOk2.textContent = '復元しました（曲・進行・設定を反映）。'; }
          } else {
            if (msgEl) { msgEl.className = 'inline-msg error'; msgEl.textContent = '復元できません: ' + res.errors.slice(0, 3).join(' / '); }
            showToast('復元できません（データ形式が不正です）', 'error', res.errors.slice(0, 2).join(' '));
          }
        };
        reader.onerror = function () { showToast('ファイルを読み込めませんでした', 'error', 'ファイルが破損していないか確認してください。'); };
        reader.readAsText(file);
        e.target.value = '';
        return;
      }
      if (e.target && e.target.matches && e.target.matches('[data-cfg-select]')) {
        var mode = e.target.dataset.mode, field = e.target.dataset.field;
        var val = e.target.value;
        if (field === 'progressionId' || field === 'songId' || field === 'sourceId' || field === 'key' || field === 'questionType' || field === 'source') {
          updateModeCfg(mode, field, val, true);
        } else {
          updateModeCfg(mode, field, val, false);
        }
        return;
      }
      if (e.target && e.target.matches && e.target.matches('[data-cfg-input]')) {
        var m2 = e.target.dataset.mode, f2 = e.target.dataset.field;
        var v2 = parseInt(e.target.value, 10);
        if (isNaN(v2) || v2 < 1 || v2 > 300) { showToast('カスタム秒数は1〜300で入力してください', 'error'); e.target.value = getModeCustomSec(m2); return; }
        updateModeCfg(m2, f2, v2, false);
        return;
      }
      if (id === 'ctUrl') { updateCTLink(); return; }
    });
    // piano & guitar pointer interactions + sound buttons (fire on pointerdown)
    document.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      var pk = e.target.closest ? e.target.closest('.pk-key') : null;
      if (pk) { e.preventDefault(); pressKeyElement(pk, e.pointerId); return; }
      var fb = e.target.closest ? e.target.closest('[data-fb-midi]') : null;
      if (fb) { e.preventDefault(); pressFretElement(fb); return; }
      var sbtn = e.target.closest ? e.target.closest('[data-act]') : null;
      if (sbtn && SOUND_ACTIONS[sbtn.dataset.act] && !sbtn.disabled) {
        sbtn._pdAt = performance.now();
        sbtn.classList.add('pressed');
        handleAction(sbtn.dataset.act, sbtn, e);
      }
    }, { passive: false });
    // Per-pointer release: lifting one finger only clears that pointer's key.
    document.addEventListener('pointerup', function (e) { releaseKeyPointer(e.pointerId); releaseFretHold(); clearPressedButtons(); });
    document.addEventListener('pointercancel', function (e) { releaseKeyPointer(e.pointerId); releaseFretHold(); clearPressedButtons(); });
    document.addEventListener('pointerleave', function (e) {
      if (e.pointerId != null) {
        var mapped = activePianoPointers.get(e.pointerId);
        if (mapped) {
          var leftKey = e.target && e.target.closest ? e.target.closest('.pk-key') : null;
          // Leaving the key itself / the whole piano (or a synthetic document leave): only this pointer.
          if (!leftKey || leftKey === mapped.el) releaseKeyPointer(e.pointerId);
        }
      }
      releaseFretHold();
      clearPressedButtons();
    }, true);
    window.addEventListener('blur', function () { releasePressedKey(); clearPressedButtons(); });
    // modal backdrop click
    document.addEventListener('click', function (e) {
      if (e.target && e.target.matches && e.target.matches('.modal-backdrop')) closeModal();
    });
    // audio drop card: drag & drop
    function findDropCard(ev) {
      var t = ev.target;
      return (t && t.closest) ? t.closest('#audioDropCard') : null;
    }
    document.addEventListener('dragover', function (e) {
      var card = findDropCard(e);
      if (!card) return;
      e.preventDefault();
      try { e.dataTransfer.dropEffect = 'copy'; } catch (err) {}
      card.classList.add('dragover');
    });
    document.addEventListener('dragleave', function (e) {
      var card = findDropCard(e);
      if (!card) return;
      if (!e.relatedTarget || !card.contains(e.relatedTarget)) card.classList.remove('dragover');
    });
    document.addEventListener('drop', function (e) {
      var card = findDropCard(e);
      if (!card) return;
      e.preventDefault();
      card.classList.remove('dragover');
      var dt = e.dataTransfer;
      var f = dt && dt.files && dt.files[0];
      if (f) apStartFile(f);
      else showToast('音源ファイルをドロップしてください', 'error', 'MP3 / WAV / M4A に対応しています。');
    });
  }

  function handleAction(act, el, e) {
    // Any action arrives inside a user gesture: unlock Web Audio / the MP3 pool
    // synchronously so timers (metronome, progression) can play afterwards on iOS.
    var engBefore = A.getEngine();
    try { A.unlock(); } catch (err) {}
    if (A.getEngine() !== engBefore) {
      // Web Audio failed to initialise -> MP3 fallback: refresh the engine pill
      // and re-render Settings so the short failure reason appears next to it.
      updateEngineUI();
      if (state.tab === 'settings') { try { renderSettings(); } catch (err2) {} }
    }
    var id = el.dataset.id, chord = el.dataset.chord;
    switch (act) {
      /* ---------- generic modal */
      case 'modal-backdrop':
        if (e.target === el) closeModal();
        break;
      case 'close-modal': closeModal(); break;
      case 'modal-cancel': closeModal(); break;
      case 'modal-confirm':
        var fn = state.pendingConfirm;
        closeModal();
        if (typeof fn === 'function') fn();
        break;

      /* ---------- home */
      case 'quick-start': quickStartPractice(); break;
      case 'quick-weak': quickWeakPractice(); break;
      case 'quick-change': quickChangePractice(); break;
      case 'go-library-weak': showTab('library'); break;
      case 'weak-focus': focusChordPractice(chord); break;

      /* ---------- library */
      case 'lib-search-clear':
        state.libFilters.q = ''; state.libFilters.limit = DICT_LIMIT; var inp = $('#libSearch'); if (inp) inp.value = '';
        renderLibGrid(); break;
      case 'lib-root':
        state.libFilters.root = el.dataset.root === 'all' ? null : Number(el.dataset.root);
        state.libFilters.limit = DICT_LIMIT;
        renderLibraryChips(); renderLibGrid(); break;
      case 'lib-cat':
        state.libFilters.cat = el.dataset.cat;
        state.libFilters.qual = null;
        state.libFilters.limit = DICT_LIMIT;
        renderLibraryChips(); renderLibGrid(); break;
      case 'lib-diff':
        state.libFilters.diff = el.dataset.diff;
        state.libFilters.limit = DICT_LIMIT;
        renderLibraryChips(); renderLibGrid(); break;
      case 'lib-more':
        state.libFilters.limit = (state.libFilters.limit || DICT_LIMIT) + DICT_LIMIT;
        renderLibGrid(); break;
      case 'dict-qual':
        state.libFilters.qual = el.dataset.qual || null;
        state.libFilters.limit = DICT_LIMIT;
        renderLibraryChips(); renderLibGrid(); break;
      case 'dict-bass':
        state.libFilters.bass = el.dataset.pc === 'none' ? null : Number(el.dataset.pc);
        state.libFilters.limit = DICT_LIMIT;
        renderLibraryChips(); renderLibGrid(); break;
      case 'dict-rootmode':
        state.libFilters.rootMode = el.dataset.mode === 'sharp' ? 'sharp' : 'flat';
        state.libFilters.limit = DICT_LIMIT;
        renderLibraryChips(); renderLibGrid(); break;
      case 'dict-open':
        var dSym = dictPreviewSymbol();
        if (!dSym) { showToast('先にルートを選んでください', 'info'); break; }
        openChordDetail(dSym); break;
      case 'dict-play':
        var dSym2 = dictPreviewSymbol();
        if (!dSym2) { showToast('先にルートを選んでください', 'info'); break; }
        var dParsed = T.parseChord(dSym2);
        if (dParsed && dParsed.supported && !dParsed.isNoChord) playChordPreview(dParsed, { octave: state.settings.octave, style: 'chord' });
        break;
      case 'lib-reset-filters':
        state.libFilters = { q: '', root: null, cat: 'all', diff: 'all', bass: null, qual: null, rootMode: state.libFilters.rootMode || 'flat', limit: DICT_LIMIT }; var inp2 = $('#libSearch'); if (inp2) inp2.value = '';
        renderLibrary(); break;
      case 'open-chord': openChordDetail(el.dataset.symbol || chord); break;
      case 'toggle-fav-chord':
        e.stopPropagation();
        toggleFav('chord:' + chord);
        var on = isFav('chord:' + chord);
        // update UI marks
        $$('[data-act="toggle-fav-chord"]').forEach(function (b) {
          if (b.dataset.chord === chord) {
            b.classList.toggle('on', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
            var card = b.closest('.chord-card'); if (card) card.classList.toggle('fav', on);
          }
        });
        break;
      case 'toggle-weak':
        e.stopPropagation();
        var nowWeak = toggleWeak(chord);
        showToast(nowWeak ? '苦手コードに登録しました' : '苦手登録を解除しました', 'info');
        break;

      /* ---------- chord detail modal */
      case 'detail-play':
        if (state.detail) playChordPreview(state.detail, { octave: state.detailOctave, style: 'chord' });
        break;
      case 'detail-arp':
        if (state.detail) playChordPreview(state.detail, { octave: state.detailOctave, style: 'arpeggio' });
        break;
      case 'detail-stop': stopAllAudio(); break;
      case 'sustain-toggle':
        var susNow = A.setSustain(!A.getSustain());
        $$('[data-act="sustain-toggle"]').forEach(function (b) {
          b.setAttribute('aria-pressed', susNow ? 'true' : 'false');
          b.classList.toggle('active', susNow);
        });
        showToast(susNow ? 'サスティン ON（ペダルを切るまで余韻が残ります）' : 'サスティン OFF', 'info');
        break;
      case 'detail-view': state.detailView = el.dataset.view; renderDetailModal(); break;
      case 'detail-gtab': state.detailGuitarTab = el.dataset.tab; renderDetailModal(); break;
      case 'detail-oct-dec': state.detailOctave = clamp(state.detailOctave - 1, 1, 6); renderDetailModal(); break;
      case 'detail-oct-inc': state.detailOctave = clamp(state.detailOctave + 1, 1, 6); renderDetailModal(); break;
      case 'detail-hands':
        state.settings.keyboardHands = el.dataset.hands === 'both' ? 'both' : 'right';
        saveSettings();
        renderDetailModal();
        break;
      case 'detail-fing': state.detailFingIdx = Number(el.dataset.idx) || 0; renderDetailModal(); break;
      case 'practice-chord': focusChordPractice(chord); break;

      /* ---------- audio-to-chord player ---------- */
      case 'go-audio-drop':
        showTab('songs');
        setTimeout(function () {
          var ac = $('#audioDropCard');
          if (ac && ac.scrollIntoView) ac.scrollIntoView({ block: 'start', behavior: 'smooth' });
        }, 60);
        break;
      case 'ap-demo': apDemo(); break;
      case 'ap-exit':
        apState.runToken++;
        apPause(); apStopSource(); apSilenceAudioGuide(); apStopTicker();
        if (apState.phase === 'analyzing') apState.phase = 'idle';
        showTab('songs');
        break;
      case 'ap-play-pause': if (apState.playing) apPause(); else apPlay(); break;
      case 'ap-back5': apSeekBy(-5); break;
      case 'ap-fwd5': apSeekBy(5); break;
      case 'ap-loop-toggle': apToggleLoop(); break;
      case 'ap-guide-toggle': apToggleGuide(); break;
      case 'ap-chip': apChipTap(Number(el.dataset.idx)); break;
      case 'ap-chip-step': apChipStep(Number(el.dataset.step) || 0); break;
      case 'ap-try-chord':
        var acSeg = apState.segments[apState.activeIdx];
        if (acSeg && acSeg.symbol !== 'N.C.') {
          var acP = T.parseChord(acSeg.symbol);
          if (acP && acP.supported) playChordPreview(acP, { octave: state.settings.octave, style: 'chord' });
        }
        break;
      case 'ap-open-detail':
        if (apState.playing) apPause();
        openChordDetail(chord || (apState.segments[apState.activeIdx] || {}).symbol || 'C');
        break;
      case 'ap-practice-chord':
        if (apState.playing) apPause();
        focusChordPractice(chord || (apState.segments[apState.activeIdx] || {}).symbol || 'C');
        break;
      case 'ap-hands':
        state.settings.keyboardHands = el.dataset.hands === 'both' ? 'both' : 'right';
        saveSettings();
        var acIdx = apState.activeIdx >= 0 ? apState.activeIdx : apIdxAtTime(apState.currentTime);
        apRefreshCurrentUI(acIdx);
        break;
      case 'ap-edit-current':
        var editIdx = apState.activeIdx >= 0 ? apState.activeIdx : apIdxAtTime(apState.currentTime);
        openApFixModal(editIdx);
        break;
      case 'ap-fix-root':
        if (apFixState) { apFixState.root = Number(el.dataset.pc) || 0; apFixState.noChord = false; renderApFixModal(); }
        break;
      case 'ap-fix-qual':
        if (apFixState) { apFixState.quality = el.dataset.q || 'maj'; apFixState.noChord = false; renderApFixModal(); }
        break;
      case 'ap-fix-nc':
        if (apFixState) { apFixState.noChord = true; renderApFixModal(); }
        break;
      case 'ap-fix-save': apFixSave(); break;
      case 'ap-fix-reset': apFixReset(); break;
      case 'ap-yt-load': apYtLoadUrl(); break;
      case 'ap-yt-sync-to-local': apYtSyncToLocal(); break;
      case 'ap-yt-sync-from': apYtSyncFrom(); break;
      case 'ap-yt-auto-toggle': apYtToggleAuto(el); break;

      /* ---------- songs / progressions */
      case 'songs-tab': state.songsTab = el.dataset.tab; renderSongs(); break;
      case 'play-prog':
        playProgression(findProgression(id)); break;
      case 'practice-prog':
        startPracticeFromProgression(findProgression(id)); break;
      case 'fav-prog':
        toggleFav('prog:' + id);
        el.classList.toggle('on', isFav('prog:' + id)); el.setAttribute('aria-pressed', isFav('prog:' + id) ? 'true' : 'false');
        break;
      case 'dup-prog':
        var src = findProgression(id);
        if (src) {
          var cp = duplicateProgression(src);
          showToast('「' + cp.name + '」をマイ進行に複製しました', 'success');
          if (state.songsTab === 'progressions') renderProgressionsPanel(); else renderCustomPanel();
        }
        break;
      case 'new-prog': openProgressionEditor(null); break;
      case 'edit-prog': openProgressionEditor(findProgression(id)); break;
      case 'del-prog':
        var dp = findProgression(id);
        if (dp) openConfirm({
          title: '進行を削除', message: '「' + dp.name + '」を削除しますか？この操作は元に戻せません。', confirmLabel: '削除する', danger: true,
          onConfirm: function () {
            state.customProgs = state.customProgs.filter(function (p) { return p.id !== id; });
            lsSet(STORAGE.progressions, state.customProgs);
            renderSongs();
            showToast('進行を削除しました', 'info');
          }
        });
        break;
      case 'songs-export':
        var scope = 'songs';
        downloadFile('chord-drill-songs.json', JSON.stringify(buildBackup(scope), null, 2));
        showToast('JSONを書き出しました（楽曲・マイ進行）', 'success');
        break;
      case 'play-song':
        playSong(findSong(id)); break;
      case 'practice-song':
        startPracticeFromSong(findSong(id)); break;
      case 'fav-song':
        toggleFav('song:' + id);
        el.classList.toggle('on', isFav('song:' + id)); el.setAttribute('aria-pressed', isFav('song:' + id) ? 'true' : 'false');
        break;
      case 'edit-song':
        loadSongIntoEditor(findSong(id)); break;
      case 'del-song':
        var ds = findSong(id);
        if (ds) openConfirm({
          title: '楽曲を削除', message: '「' + ds.title + '」を削除しますか？この操作は元に戻せません。', confirmLabel: '削除する', danger: true,
          onConfirm: function () {
            state.songs = state.songs.filter(function (s) { return s.id !== id; });
            if (state.ctEditingId === id) state.ctEditingId = null;
            lsSet(STORAGE.songs, state.songs);
            renderSongs();
            showToast('楽曲を削除しました', 'info');
          }
        });
        break;
      case 'copy-sample-to-editor':
        loadSongIntoEditor(Object.assign({}, D.SAMPLE_SONG, { id: '' }));
        state.ctEditingId = null;
        $('#ctSaveBtn').textContent = '保存する';
        break;

      /* ---------- song database */
      case 'sdb-select':
        state.songdb.selectedId = id;
        renderSongDbList();
        var dc0 = $('#sdbDetailCard'); if (dc0 && dc0.scrollIntoView) setTimeout(function () { dc0.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 30);
        break;
      case 'sdb-fav':
        var favOn = !isSongDbFav(id);
        setSongDbFav(id, favOn);
        renderSongDbList();
        showToast(favOn ? 'お気に入りに登録しました' : 'お気に入りを解除しました', 'info');
        break;
      case 'sdb-filter':
        state.songdb.filter = el.dataset.filter || 'all';
        renderSongDbPanel();
        break;
      case 'sdb-clear-q':
        state.songdb.queryTitle = ''; state.songdb.queryArtist = ''; state.songdb.filter = 'all';
        renderSongDbPanel();
        break;
      case 'sdb-new': openSongDbEditor(null); break;
      case 'sdb-edit': openSongDbEditor(findSongDbSong(id)); break;
      case 'sdb-dup': duplicateSongDb(id); break;
      case 'sdb-del':
        var dsdb = findSongDbSong(id);
        if (dsdb) {
          var isOverride = !!(dsdb.builtin && dsdb.overridden);
          openConfirm({
            title: isOverride ? 'ローカル編集を削除' : '楽曲を削除',
            message: isOverride ? '「' + dsdb.title + '」のローカル編集を削除して初期オープンデータに戻しますか？' : '「' + dsdb.title + '」を削除しますか？この操作は元に戻せません。',
            confirmLabel: isOverride ? '初期データに戻す' : '削除する', danger: true,
            onConfirm: function () {
              removeSongDbLocal(id);
              if (isOverride) { state.songdb.selectedId = id; } else if (state.songdb.selectedId === id) { state.songdb.selectedId = null; }
              renderSongDbList();
              showToast(isOverride ? '初期データに戻しました' : '楽曲を削除しました', 'info');
            }
          });
        }
        break;
      case 'sdb-play': playSongDb(findSongDbSong(id)); break;
      case 'sdb-practice': practiceSongDb(findSongDbSong(id)); break;
      case 'sdb-export-unified':
        var eu = findSongDbSong(id);
        if (eu) { downloadFile((eu.id || 'song') + '-chords-unified.json', JSON.stringify(SDB.toUnifiedSong(eu), null, 2)); showToast('統一JSONを書き出しました', 'success'); }
        break;
      case 'sdb-export-simple':
        var es = findSongDbSong(id);
        if (es) { downloadFile((es.id || 'song') + '-chords.json', JSON.stringify(SDB.toSimpleSong(es), null, 2)); showToast('3項目シンプルJSONを書き出しました', 'success'); }
        break;
      case 'sdb-midi-open': toggleSongDbMidiBox(); break;
      case 'sdb-midi-close': toggleSongDbMidiBox(false); break;
      case 'sdb-midi-cancel':
        state.songdb.midiPreview = null; renderSdbMidiPreview();
        var mm0 = $('#sdbMidiMsg'); if (mm0) { mm0.className = 'inline-msg hidden'; mm0.textContent = ''; }
        break;
      case 'sdb-midi-save': saveMidiPreview(); break;
      case 'sdb-json-open': toggleSongDbJsonBox(); break;
      case 'sdb-json-close': toggleSongDbJsonBox(false); break;
      case 'sdb-json-import': sdbJsonImport(); break;
      case 'sdb-json-save': sdbJsonSave(); break;

      /* ---------- chordtube panel */
      case 'ct-load-sample': ctLoadSample(); break;
      case 'ct-parse': ctParsePreview(); break;
      case 'ct-save': ctSave(); break;
      case 'ct-clear':
        state.ctEditingId = null;
        fillCTForm({ key: 'C' });
        ctMsg(''); $('#ctPreview').classList.add('hidden'); $('#ctPreview').innerHTML = '';
        $('#ctSaveBtn').textContent = '保存する';
        break;
      case 'ct-json-export': ctJsonExport('unified'); break;
      case 'ct-json-export-simple': ctJsonExport('simple'); break;
      case 'ct-json-import': ctJsonImport(); break;
      case 'ct-json-save-db': ctJsonSaveDb(); break;
      case 'ct-json-clear': ctJsonClear(); break;
      case 'ct-json-url':
        ctJsonShowError(SDB.parseJsonInput('https://chordtube.net/videos/auto-fetch-disabled'));
        var ipv0 = $('#ctJsonImportPreview'); if (ipv0) { ipv0.classList.add('hidden'); ipv0.innerHTML = ''; }
        state.ctJsonImport = null;
        break;
      case 'ct-json-copy':
        var outEl = $('#ctJsonOut'); var outVal = outEl ? outEl.value : '';
        if (!outVal) { showToast('先にJSONを書き出してください', 'info'); break; }
        var copied = false;
        if (outEl) {
          try { outEl.focus(); outEl.select(); if (outEl.setSelectionRange) outEl.setSelectionRange(0, outVal.length); } catch (eSel) {}
          try { copied = document.execCommand('copy'); } catch (e2) { copied = false; }
        }
        if (copied) showToast('JSONをコピーしました', 'success');
        else showToast('テキストを選択しました', 'info', 'テキスト欄を長押し（または選択メニュー）から「コピー」してください。');
        break;
      case 'ct-json-download':
        var outEl2 = $('#ctJsonOut'); var outVal2 = outEl2 ? outEl2.value : '';
        if (!outVal2) { showToast('先にJSONを書き出してください', 'info'); break; }
        var isSimple = state.ctJsonLast && state.ctJsonLast.kind === 'simple';
        downloadFile(isSimple ? 'song-chords-simple.json' : 'song-chords-unified.json', outVal2);
        showToast('JSONファイルを書き出しました', 'success');
        break;

      /* ---------- AI analysis (Stage 1) */
      case 'ai-run': aiAnalyze(); break;
      case 'ai-sample':
        var aiTa = $('#aiText'); if (aiTa) aiTa.value = AI_SAMPLE_TEXT;
        aiState.text = AI_SAMPLE_TEXT; aiAnalyze(); break;
      case 'ai-clear':
        var aiTa2 = $('#aiText'); if (aiTa2) { aiTa2.value = ''; aiTa2.focus(); }
        aiState.text = ''; aiState.lastResult = null; aiState.lastError = null;
        var aiHost = $('#aiResults'); if (aiHost) aiHost.innerHTML = '';
        aiMsg('クリアしました。', 'info'); aiEnsureAttribution(); break;
      case 'ai-next-add':
        var addChord = el.dataset.chord || '';
        if (addChord) {
          var aiTa3 = $('#aiText');
          var curText = aiTa3 ? aiTa3.value : aiState.text;
          var sep = (!curText || /\s$/.test(curText)) ? '' : ' ';
          var nextText = (curText || '') + sep + addChord;
          if (aiTa3) aiTa3.value = nextText;
          aiState.text = nextText;
          aiAnalyze();
          showToast(addChord + ' を進行に追加しました', 'success');
        }
        break;
      case 'ai-next-play':
        var pChord = el.dataset.chord || '';
        if (pChord) {
          var pp = T.parseChord(pChord);
          if (pp && pp.supported) playChordPreview(pp, { style: 'chord', octave: state.settings.octave });
        }
        break;
      case 'ai-yt-check': aiCheckYtUrl(); break;
      case 'ai-yt-clear':
        if (AIT) AIT.clearYouTubeHistory();
        aiState.yt = null;
        aiState.linkedSources = aiState.linkedSources.filter(function (s) { return s.type !== 'youtube_url'; });
        renderAIYt(null);
        var ytInp = $('#aiYtUrl'); if (ytInp) ytInp.value = '';
        aiRebuildAttribution();
        showToast('YouTube URLのローカル履歴をクリアしました', 'success');
        break;
      case 'ai-export-json-dl':
      case 'ai-export-json-copy':
      case 'ai-export-csv-dl':
      case 'ai-export-csv-copy':
      case 'ai-export-midi-dl':
        aiHandleExport(act); break;

      /* ---------- research / design docs viewer (lazy DOM) */
      case 'open-research-docs': openResearchDocs(); break;
      case 'rd-close': closeModal(); break;
      case 'rd-tab':
        researchDocState.tab = el.dataset.tab || researchDocState.tab;
        researchDocState.query = '';
        var rdS = $('#rdSearch'); if (rdS) rdS.value = '';
        renderResearchDocs(); break;
      case 'rd-search-clear':
        researchDocState.query = '';
        var rdS2 = $('#rdSearch'); if (rdS2) { rdS2.value = ''; rdS2.focus(); }
        renderResearchDocs(); break;

      /* ---------- practice setup */
      case 'pr-mode':
        state.practice.mode = el.dataset.mode;
        renderPracticeSetup(); break;
      case 'cfg-set':
        updateModeCfg(el.dataset.mode, el.dataset.field, el.dataset.value, true); break;
      case 'cfg-toggle':
        var cur = !!getModeCfg(el.dataset.mode)[el.dataset.field];
        updateModeCfg(el.dataset.mode, el.dataset.field, !cur, true); break;
      case 'start-practice':
        startConstructedSession(state.practice.mode || 'practice', {}); break;

      /* ---------- practice session */
      case 'pr-exit':
        var sess = state.practice.session;
        if (!sess) { renderPracticeSetup(); break; }
        openConfirm({
          title: '練習を終了しますか？', message: sess.answers.length ? 'ここまでの回答を保存して結果を表示します。' : 'まだ回答がありません。練習メニューに戻ります。',
          confirmLabel: '終了する', cancelLabel: '続ける',
          onConfirm: function () {
            if (state.guide.practice) { state.guide.practice.stop(true); state.guide.practice.pause(true); }
            if (sess.answers.length) { state.practice.session = sess; finishSession(); }
            else { state.practice.session = null; $('#practiceSession').classList.add('hidden'); renderPracticeSetup(); }
          }
        });
        break;
      case 'pr-toggle-keys':
        var s1 = state.practice.session; if (!s1) break;
        s1.hintKeys = !s1.hintKeys;
        $('#prToggleKeys').classList.toggle('active', s1.hintKeys);
        $('#prToggleKeys').setAttribute('aria-pressed', s1.hintKeys ? 'true' : 'false');
        renderPracticeHints(s1, s1.currentQuestion);
        break;
      case 'pr-toggle-fret':
        var s2 = state.practice.session; if (!s2) break;
        s2.hintFret = !s2.hintFret;
        $('#prToggleFret').classList.toggle('active', s2.hintFret);
        $('#prToggleFret').setAttribute('aria-pressed', s2.hintFret ? 'true' : 'false');
        renderPracticeHints(s2, s2.currentQuestion);
        break;
      case 'pr-play':
        var s3 = state.practice.session; var q3 = s3 && s3.currentQuestion;
        if (q3 && q3.parsed) {
          var useStyle = state.settings.playStyle;
          playChordPreview(q3.parsed, { octave: state.settings.octave, style: useStyle });
        }
        break;
      case 'pr-stop-audio': stopAllAudio(); break;
      case 'ans-ok':
        var s4 = state.practice.session; if (!s4 || s4.answered) break;
        recordAnswer(s4, true, {}); break;
      case 'ans-ng':
        var s5 = state.practice.session; if (!s5 || s5.answered) break;
        recordAnswer(s5, false, {}); break;
      case 'ans-note':
        var s6 = state.practice.session; if (!s6 || s6.answered) break;
        var pc = Number(el.dataset.pc);
        if (s6.mcSelection.has(pc)) s6.mcSelection.delete(pc); else s6.mcSelection.add(pc);
        el.classList.toggle('sel', s6.mcSelection.has(pc));
        el.setAttribute('aria-pressed', s6.mcSelection.has(pc) ? 'true' : 'false');
        var sb = $('#ansSubmitBtn'); if (sb) sb.disabled = s6.mcSelection.size === 0;
        break;
      case 'ans-reset':
        var s7 = state.practice.session; if (!s7 || s7.answered) break;
        s7.mcSelection = new Set();
        $$('#prAnswerArea .note-opt').forEach(function (b) { b.classList.remove('sel'); b.setAttribute('aria-pressed', 'false'); });
        var sb2 = $('#ansSubmitBtn'); if (sb2) sb2.disabled = true;
        break;
      case 'ans-submit':
        var s8 = state.practice.session; if (!s8 || s8.answered) break;
        var q8 = s8.currentQuestion; if (!q8 || !q8.parsed) break;
        var required = new Set(q8.parsed.tones.map(function (t) { return t.pc; }));
        var sel = s8.mcSelection;
        var ok = required.size === sel.size && Array.from(required).every(function (p) { return sel.has(p); });
        recordAnswer(s8, ok, { selected: Array.from(sel) });
        break;
      case 'ans-choice':
        var s9 = state.practice.session; if (!s9 || s9.answered) break;
        var q9 = s9.currentQuestion; if (!q9 || q9.type !== 'function') break;
        el.classList.add('sel');
        recordAnswer(s9, el.dataset.value === q9.correct, { selected: el.dataset.value });
        break;
      case 'pr-next':
        goNext(); break;
      case 'pr-explain-toggle':
        toggleExplain(); break;
      case 'mix-continue':
        var sm = state.practice.session; if (!sm || !sm.mix) break;
        clearTimeout(sm.nextTimer); sm.nextTimer = null;
        sm.mix.stage = 'notes'; sm.mix.chordIdx = 0;
        renderCurrentQuestion(); break;
      case 'mix-repeat':
        var sm2 = state.practice.session; if (!sm2 || !sm2.mix) break;
        sm2.mix.round++; sm2.mix.chordIdx = 0; sm2.mix.stage = 'confirm';
        if (state.guide.practice) { state.guide.practice.stop(true); }
        renderCurrentQuestion(); break;
      case 'mix-finish':
        finishSession(); break;
      case 'midi-connect':
        MIDI.connect(); break;
      case 'midi-apply':
        var sm3 = state.practice.session; var qm = sm3 && sm3.currentQuestion;
        if (!sm3 || sm3.answered || !qm || !state.midi.lastJudge || state.midi.lastJudge === '判定不能') break;
        recordAnswer(sm3, state.midi.lastJudge === '正解', { midi: state.midi.lastJudge });
        break;

      /* ---------- summary */
      case 'summary-again':
        var smm = state.practice.summary;
        if (!smm) break;
        if (smm.flow === 'mix') startConstructedSession('mix', {});
        else startConstructedSession(smm.flow === 'theory' ? 'theory' : 'practice', {});
        break;
      case 'summary-menu':
        state.practice.summary = null;
        $('#practiceSummary').classList.add('hidden');
        renderPracticeSetup(); break;
      case 'summary-home':
        state.practice.summary = null;
        $('#practiceSummary').classList.add('hidden');
        showTab('home'); break;

      /* ---------- settings */
      case 'theme-set':
        state.settings.theme = el.dataset.theme; applyTheme(); saveSettings(); renderSettings(); break;
      case 'inst-set':
        state.settings.instrument = el.dataset.inst; A.setInstrument(el.dataset.inst); saveSettings(); renderSettings(); break;
      case 'playstyle-set':
        state.settings.playStyle = el.dataset.value; saveSettings(); renderSettings(); break;
      case 'oct-dec':
        state.settings.octave = clamp(state.settings.octave - 1, 1, 6); saveSettings(); renderSettings(); break;
      case 'oct-inc':
        state.settings.octave = clamp(state.settings.octave + 1, 1, 6); saveSettings(); renderSettings(); break;
      case 'toggle-setting':
        var key = el.dataset.key;
        state.settings[key] = !state.settings[key];
        state.practice.hintKeys = !!state.settings.hintKeyboard; state.practice.hintFret = !!state.settings.hintFretboard;
        saveSettings();
        if (key === 'silentModePlayback') {
          try { if (A.setAudioSessionMode) A.setAudioSessionMode(state.settings.silentModePlayback ? 'playback' : 'ambient'); } catch (e) {}
        }
        if (key === 'chordTubeColors') {
          ['songs', 'practice'].forEach(function (g) { if (state.guide[g] && state.guide[g].renderTimeline) state.guide[g].renderTimeline(); });
        }
        renderSettings(); break;
      case 'audio-test':
        runAudioTest();
        break;
      case 'test-audio':
        var testParsed = T.parseChord('Cmaj7');
        playChordPreview(testParsed, { style: state.settings.playStyle, octave: state.settings.octave });
        break;
      case 'backup-export':
        downloadFile('chord-drill-studio-backup.json', JSON.stringify(buildBackup('full'), null, 2));
        showToast('バックアップJSONを書き出しました', 'success');
        break;
      case 'backup-restore-paste':
        var ta = $('#backupPaste'); var msg = $('#backupMsg');
        var txt = ta ? ta.value : '';
        var res = restoreBackupFromText(txt, { merge: false });
        if (res.ok) {
          showToast('バックアップを復元しました', 'success');
          applyTheme(); updateEngineUI(); renderSettings();
          var msgOk = $('#backupMsg');
          if (msgOk) { msgOk.className = 'inline-msg success'; msgOk.textContent = 'バックアップを復元しました。'; }
        } else {
          if (msg) { msg.className = 'inline-msg error'; msg.textContent = '復元できません（適用しませんでした）: ' + res.errors.slice(0, 4).join(' ／ '); }
          showToast('復元できません（データ形式が不正です）', 'error', res.errors.slice(0, 2).join(' '));
        }
        break;
      case 'reset-data':
        openConfirm({
          title: '学習データを初期化', message: '学習履歴（cds:history）と全コードの学習統計（cds:stat:*）を削除します。設定・お気に入り・苦手マーク・保存した楽曲/進行は残ります。この操作は元に戻せません。',
          confirmLabel: '初期化する', danger: true,
          onConfirm: function () {
            Object.keys(state.stats).forEach(function (k) { lsRemove(STORAGE.stat(k)); });
            state.stats = {};
            state.history = [];
            lsRemove(STORAGE.history);
            showToast('学習データを初期化しました', 'success');
            renderSettings();
          }
        });
        break;
      default: break;
    }
  }

  /* --------------------------------------------------------------- INIT */
  function init() {
    loadState();
    applyTheme();
    // iOS audioSession type BEFORE AudioContext creation: default 'ambient'
    // (no Dynamic Island / Now Playing bar; muted by the ring/silent switch).
    // The opt-in setting switches to 'playback' (audible in silent mode).
    try { if (A.setAudioSessionMode) A.setAudioSessionMode(state.settings.silentModePlayback ? 'playback' : 'ambient'); } catch (e) {}
    A.init();
    A.setErrorHandler(function (msg) { showToast('音源エラー', 'error', msg); });
    A.setInstrument(state.settings.instrument);
    A.setVolume(state.settings.volume);
    MIDI.initState();
    bindGlobalEvents();
    initHScroll();
    // pre-build static chordtube panel
    ensureChordTubePanel();
    // initial relink state for nav/screens
    state.tab = state.tab || 'home';
    showTab(state.tab, { force: true });
    updateEngineUI();
  }

  window.ChordApp = {
    state: state, showTab: showTab, closeModal: closeModal, judgeMidiNotes: judgeMidiNotes, MIDI: MIDI,
    _test: {
      updateStat: function (d, p, ok, ms, m) { return updateStat(d, p, ok, ms, m); },
      computeMasteryScore: computeMasteryScore, statusOf: statusOf,
      restoreBackupFromText: restoreBackupFromText, validateBackup: validateBackup,
      buildBackup: buildBackup, parseProgressionInput: parseProgressionInput,
      keyboardHTML: keyboardHTML, keyboardGuideHTML: keyboardGuideHTML, chordDiagramSVG: chordDiagramSVG, fretboardSVG: fretboardSVG,
      openChordDetail: openChordDetail,
      midiNotesForChord: chordMidiNotes, enhanceHScrollBars: enhanceHScrollBars, updateHScrollBar: updateHScrollBar,
      refreshSlideIndicator: refreshSlideIndicator, slideMemory: slideMemory,
      findChordBankMatch: function (midis) { return A.findChordBankMatch ? A.findChordBankMatch(midis) : null; },
      aiState: aiState, aiAnalyze: aiAnalyze, aiCheckYtUrl: aiCheckYtUrl, aiInspectAudioFile: aiInspectAudioFile,
      aiHandleExport: aiHandleExport, openResearchDocs: openResearchDocs, renderResearchDocs: renderResearchDocs,
      researchDocState: researchDocState,
      apState: apState,
      apAnalyzeAudioBufferAsync: apAnalyzeAudioBufferAsync,
      apBuildDemoWavBytes: apBuildDemoWavBytes,
      apEncodeWav16: apEncodeWav16,
      apExternalAllowedFor: apExternalAllowedFor,
      apIsExternalAllowed: apIsExternalAllowed,
      apStartFile: apStartFile,
      apSeekTo: apSeekTo,
      apIdxAtTime: apIdxAtTime,
      apEstimateBpm: apEstimateBpm,
      apEstimateKey: apEstimateKey,
      openApFixModal: openApFixModal,
      apYtCreatePlayer: apYtCreatePlayer,
      apDemo: apDemo,
      dictGetCatalog: dictGetCatalog,
      dictGetBassEntries: dictGetBassEntries,
      dictGetSlashEntries: dictGetSlashEntries,
      dictQualById: dictQualById,
      DICT_QUALITIES: DICT_QUALITIES,
      DICT_ROOT_NAMES: DICT_ROOT_NAMES
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
