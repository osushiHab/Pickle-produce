// 漢字ドリル（テスト）モード: 小学1〜6年の教育漢字1,026字から出題。
// 読み方・意味・画数・学年を表示し、漢字本体は隠す（テスト形式）。
// 「答えを見る」で宣紙の上に朱色のお手本を重ね、「なぞり書き」で最初から表示。
const LS_KEY = 'hanmo-drill-v1';

function todayStr() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function yesterdayStr() {
  const d = new Date(Date.now() - 86400000);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function toKatakana(str) {
  return str.replace(/[\u3041-\u3096]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export class KanjiDrill {
  constructor(data, els, cb) {
    this.data = data;
    this.els = els;
    this.cb = cb; // { onNewQuestion(char, showGuide), onGuide(char, visible), onClearPaper() }
    this.grade = 'all';
    this.current = null;
    this.revealed = false;
    this.tracing = false;
    this.practicedThisQ = false;
    this.bag = [];
    this.stats = this.loadStats();
    this.doneTimer = null;
    this.bind();
    this.rollover();
    this.renderStats();
    this.next(true);
  }

  loadStats() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(LS_KEY) || 'null'); } catch (e) { s = null; }
    if (!s || typeof s !== 'object') s = {};
    return {
      date: s.date || '',
      today: s.today || 0,
      learnedToday: Array.isArray(s.learnedToday) ? s.learnedToday : [],
      learnedAll: Array.isArray(s.learnedAll) ? s.learnedAll : [],
      streak: s.streak || 0,
      lastDate: s.lastDate || '',
      total: s.total || 0,
    };
  }

  save() { try { localStorage.setItem(LS_KEY, JSON.stringify(this.stats)); } catch (e) { /* ignore */ } }

  rollover() {
    const t = todayStr();
    if (this.stats.date !== t) {
      this.stats.date = t;
      this.stats.today = 0;
      this.stats.learnedToday = [];
    }
  }

  touchActivity() {
    const t = todayStr();
    if (this.stats.lastDate !== t) {
      this.stats.streak = (this.stats.lastDate === yesterdayStr()) ? (this.stats.streak + 1) : 1;
      this.stats.lastDate = t;
    }
  }

  pool() {
    return this.grade === 'all' ? this.data : this.data.filter((k) => k.grade === Number(this.grade));
  }

  pick() {
    if (!this.bag.length) {
      this.bag = shuffle(this.pool().slice());
      if (this.bag.length > 1 && this.current && this.bag[this.bag.length - 1].kanji === this.current.kanji) {
        [this.bag[0], this.bag[this.bag.length - 1]] = [this.bag[this.bag.length - 1], this.bag[0]];
      }
    }
    return this.bag.pop();
  }

  next(silent) {
    clearTimeout(this.doneTimer);
    this.current = this.pick() || this.data[0];
    this.revealed = this.tracing;
    this.practicedThisQ = false;
    this.renderCard();
    this.renderStats();
    if (this.cb.onNewQuestion) this.cb.onNewQuestion(this.current.kanji, this.tracing);
  }

  reveal() {
    if (!this.current) return;
    this.revealed = true;
    this.renderCard();
    if (this.cb.onGuide) this.cb.onGuide(this.current.kanji, true);
  }

  setTracing(on) {
    this.tracing = on;
    this.els.dTrace.classList.toggle('on', on);
    this.els.dTrace.setAttribute('aria-pressed', String(on));
    if (on) {
      this.revealed = true;
      this.renderCard();
      if (this.cb.onGuide) this.cb.onGuide(this.current.kanji, true);
    } else {
      if (this.cb.onGuide) this.cb.onGuide(this.current.kanji, this.revealed);
    }
  }

  again() {
    this.practicedThisQ = false;
    if (this.cb.onClearPaper) this.cb.onClearPaper();
    if (this.cb.onGuide) this.cb.onGuide(this.current.kanji, this.revealed || this.tracing);
  }

  // called by main on the first stroke laid on the paper for the current question
  notePractice() {
    if (this.practicedThisQ) return;
    this.practicedThisQ = true;
    this.rollover();
    this.touchActivity();
    this.stats.today += 1;
    this.stats.total += 1;
    this.save();
    this.renderStats();
  }

  markDone() {
    if (!this.current) return;
    this.rollover();
    this.touchActivity();
    const ch = this.current.kanji;
    if (!this.stats.learnedAll.includes(ch)) this.stats.learnedAll.push(ch);
    if (!this.stats.learnedToday.includes(ch)) this.stats.learnedToday.push(ch);
    // 書けた=覚えた: 未練習なら練習数にも数える
    if (!this.practicedThisQ) { this.practicedThisQ = true; this.stats.today += 1; this.stats.total += 1; }
    this.save();
    this.renderStats();
    if (this.cb.onDone) this.cb.onDone(ch);
    this.doneTimer = setTimeout(() => this.next(), 420);
  }

  setGrade(g) {
    this.grade = g === 'all' ? 'all' : Number(g);
    this.bag = [];
    for (const b of this.els.gradeSeg.querySelectorAll('button')) {
      b.classList.toggle('on', b.dataset.grade === String(g));
    }
    this.next();
  }

  renderCard() {
    const k = this.current; if (!k) return;
    const e = this.els;
    const show = this.revealed || this.tracing;
    e.dChar.textContent = show ? k.kanji : '？';
    e.dChar.classList.toggle('revealed', show);
    e.dOn.textContent = k.onyomi.length ? k.onyomi.map(toKatakana).join('・') : '—';
    e.dKun.textContent = k.kunyomi.length ? k.kunyomi.join('・') : '—';
    e.dMeaning.textContent = k.meaning || '—';
    e.dGradeBadge.textContent = `小学${k.grade}年`;
    e.dStrokes.textContent = `${k.strokes}画`;
    e.dRadical.textContent = k.radical ? `部首 ${k.radical}` : '';
    e.dReveal.textContent = show ? 'お手本を表示中' : '答えを見る（お手本）';
    e.dReveal.classList.toggle('gold', !show);
    e.dReveal.disabled = show;
    e.dTrace.classList.toggle('on', this.tracing);
    e.dTrace.setAttribute('aria-pressed', String(this.tracing));
  }

  renderStats() {
    const s = this.stats;
    this.els.dStats.textContent = `今日 ${s.today}字 ・ 覚えた ${s.learnedToday.length}字 ・ 連続 ${s.streak}日 ・ 累計 ${s.learnedAll.length}字`;
  }

  bind() {
    const e = this.els;
    e.gradeSeg.addEventListener('click', (ev) => {
      const b = ev.target.closest('button'); if (!b) return;
      this.setGrade(b.dataset.grade);
    });
    e.dReveal.addEventListener('click', () => this.reveal());
    e.dTrace.addEventListener('click', () => this.setTracing(!this.tracing));
    e.dDone.addEventListener('click', () => this.markDone());
    e.dAgain.addEventListener('click', () => this.again());
    e.dNext.addEventListener('click', () => this.next());
  }

  state() {
    return {
      grade: this.grade, current: this.current ? this.current.kanji : null,
      revealed: this.revealed, tracing: this.tracing, practicedThisQ: this.practicedThisQ,
      stats: { today: this.stats.today, learnedToday: this.stats.learnedToday.length, learnedAll: this.stats.learnedAll.length, streak: this.stats.streak },
    };
  }
}
