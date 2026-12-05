/* 偽電子チケットシミュレーター ── アプリ本体 */
(() => {
  const D = window.TS_DATA;
  const M = window.TS_MAP;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = (n) => Number(n || 0).toLocaleString('ja-JP');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* ---------------- 状態 ---------------- */
  const KEY = 'fts:';
  const read = (k, d) => {
    try { const v = localStorage.getItem(KEY + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; }
  };
  const write = (k, v) => { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch (e) {} };

  const DEFAULT_PRESET = D.PRESETS.find((p) => p.id === 'arena-tour');

  const S = {
    plan: read('plan', null),
    venue: read('venue', null),
    layout: read('layout', null),
    pricing: read('pricing', null),
    design: read('design', null),
    sale: read('sale', null),
    wallet: read('wallet', null),
    presetId: read('presetId', null)
  };
  if (!S.plan) { S.plan = { ...DEFAULT_PRESET.plan }; S.presetId = DEFAULT_PRESET.id; }
  if (!S.venue) S.venue = { id: DEFAULT_PRESET.venue, stage: DEFAULT_PRESET.stage };
  if (!S.design) S.design = { ...DEFAULT_PRESET.design };
  if (!S.sale) S.sale = { open: false, post: '' };
  if (!S.wallet) S.wallet = { next: 1, ids: [] };
  if (!S.wallet.ids) S.wallet = { next: S.wallet.next || 1, ids: [] };
  const TICKETS = {};
  S.wallet.ids.forEach((id) => { const t = read(`ticket:${id}`, null); if (t) TICKETS[id] = t; });
  function tickets() { return S.wallet.ids.map((id) => TICKETS[id]).filter(Boolean); }
  function saveTicket(t) { TICKETS[t.id] = t; write(`ticket:${t.id}`, t); write('wallet', S.wallet); }
  if (!S.layout) S.layout = { items: null, selected: null, coverage: true, hidden: {} };
  if (!S.layout.hidden) S.layout.hidden = {};

  const venue = () => D.VENUES.find((v) => v.id === S.venue.id) || D.VENUES[0];
  const geo = () => M.build(venue(), S.venue.stage);
  const stageName = () => (D.STAGES.find((s) => s.id === S.venue.stage) || D.STAGES[0]).name;

  function defaultPricing(v) {
    return {
      rows: Object.fromEntries(v.areas.map((a) => [a.id, { price: a.price, cap: a.cap, perk: a.perk }]))
    };
  }
  function pricing() {
    if (!S.pricing || !S.pricing.rows) return defaultPricing(venue());
    return S.pricing;
  }
  function effectiveCap(areaId) {
    if (S.layout.hidden && S.layout.hidden[areaId]) return 0;
    const r = pricing().rows[areaId];
    return Number((r || {}).cap || 0);
  }
  function fieldBottom(g) {
    const f = g.field;
    if (!f) return 520;
    if (f.t === 'rect') return f.y + f.h;
    if (f.t === 'ellipse') return f.cy + f.ry;
    return Math.max(...f.pts.map((p) => p[1]));
  }
  function defaultItems(g) {
    const st = g.stage;
    const c = M.centerOf(st);
    const B = st.y + st.h;
    const items = [];
    const add = (kind, x, y) => items.push({ id: `d-${kind}-${items.length}`, kind, x: Math.round(x), y: Math.round(y), on: true });
    add('pa-main', st.x + 26, B + 34);
    add('pa-main', st.x + st.w - 26, B + 34);
    add('pa-sub', st.x - 16, B - 2);
    add('pa-sub', st.x + st.w + 16, B - 2);
    add('pa-monitor', c.x - 76, B + 2);
    add('pa-foh', 400, Math.round(fieldBottom(g) - 34));
    add('truss', c.x, Math.max(22, st.y - 14));
    add('moving', c.x - 110, Math.max(22, st.y - 14));
    add('moving', c.x + 110, Math.max(22, st.y - 14));
    add('led', c.x, st.y + 20);
    if (venue().cap >= 12000) {
      add('pinspot', 250, 470);
      add('pinspot', 750, 470);
      add('pa-delay', 250, 570);
      add('pa-delay', 750, 570);
      add('laser', st.x - 48, st.y + 34);
    }
    if (venue().cap >= 3000) add('pa-delay', 500, 500);
    return items;
  }
  const items = () => (S.layout.items && S.layout.items.length ? S.layout.items : defaultItems(geo()));
  function materializeItems() {
    if (!S.layout.items) S.layout.items = defaultItems(geo());
    return S.layout.items;
  }
  function save(sec) {
    if (sec === 'layout') write('layout', S.layout);
    else if (sec === 'pricing') write('pricing', S.pricing);
    else write(sec, S[sec]);
  }
  let saveTimer = null;
  function queueSave(sec) { clearTimeout(saveTimer); saveTimer = setTimeout(() => save(sec), 180); }

  /* ---------------- スコア ---------------- */
  function count(itemsArr, kind, onOnly = true) {
    return itemsArr.filter((i) => i.kind === kind && (!onOnly || i.on !== false)).length;
  }
  function scoreLayout() {
    const arr = items();
    const v = venue();
    const big = v.cap >= 12000;
    const tiny = v.cap <= 1000;
    let sound = 0;
    const sNotes = [];
    const mains = count(arr, 'pa-main');
    const subs = count(arr, 'pa-sub');
    const delays = count(arr, 'pa-delay');
    const foh = count(arr, 'pa-foh');
    const mon = count(arr, 'pa-monitor');
    sound += Math.min(mains, 4) * 11;
    sound += Math.min(subs, 4) * 5;
    sound += Math.min(delays, 3) * 8;
    sound += Math.min(foh, 1) * 9;
    sound += Math.min(mon, 1) * 4;
    if (mains === 0) sNotes.push({ t: 'bad', m: 'メインSPがありません。フロントから音が出ていない状態です。' });
    else if (mains === 1) sNotes.push({ t: 'warn', m: 'メインSPが1本だけ。モノラルで、左右の広がりが出ません。' });
    if (big && delays === 0) sNotes.push({ t: 'warn', m: `${v.name}は奥行きがあります。ディレイSPがないと後方の席に音が届きません。` });
    if (!big && delays >= 3) sNotes.push({ t: 'warn', m: '小さい箱にディレイが多すぎます。音が二重に聞こえます。' });
    if (subs === 0) sNotes.push({ t: tiny ? 'warn' : 'warn', m: 'サブウーファーなし。低域が痩せて、ライブの体感が出ません。' });
    if (foh === 0) sNotes.push({ t: 'warn', m: 'FOH卓がありません。誰もミックスしていない音です。' });
    if (mains >= 2 && subs >= 2 && foh && delays >= (big ? 1 : 0)) sNotes.push({ t: 'good', m: 'バランスのいいPA構成。フロントから後方まで音が届く形です。' });

    let light = 0;
    const lNotes = [];
    const truss = count(arr, 'truss');
    const moving = count(arr, 'moving');
    const pin = count(arr, 'pinspot');
    const laser = count(arr, 'laser');
    const led = count(arr, 'led');
    light += Math.min(truss, 3) * 8;
    light += Math.min(moving, 4) * 7;
    light += Math.min(pin, 3) * 5;
    light += Math.min(laser, 2) * 8;
    light += Math.min(led, 2) * 9;
    if (truss === 0 && moving > 0) lNotes.push({ t: 'warn', m: 'トラスなしで灯体が浮いています。吊り位置を決めましょう。' });
    if (moving === 0) lNotes.push({ t: 'warn', m: 'ムービングライトなし。光が止まったままのステージです。' });
    if (big && led === 0 && laser === 0) lNotes.push({ t: 'warn', m: '大きな会場のわりに光量が足りません。LEDかレーザーが欲しいところ。' });
    if (tiny && led > 0) lNotes.push({ t: 'warn', m: 'このキャパにLEDビジョンは過剰かも。ステージが狭くなります。' });
    if (truss && moving && (pin || laser)) lNotes.push({ t: 'good', m: '暗転したときの見せ場が作れます。ビームとピンスポの併用が効いています。' });

    sound = Math.min(100, sound);
    light = Math.min(100, light);
    return { sound, light, sNotes, lNotes, counts: { mains, subs, delays, foh, mon, truss, moving, pin, laser, led } };
  }
  const rank = (n) => (n >= 88 ? 'S' : n >= 72 ? 'A' : n >= 52 ? 'B' : n >= 30 ? 'C' : 'D');

  /* ---------------- 小物 ---------------- */
  function hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rng(seed) {
    let x = seed || 1;
    return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
  }
  function qrSvg(seed) {
    const n = 21, rnd = rng(hashStr(seed));
    let cells = '';
    const finder = (x, y) => `<rect x="${x}" y="${y}" width="7" height="7" class="qr__ring"/><rect x="${x + 2}" y="${y + 2}" width="3" height="3" class="qr__core"/>`;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const inFinder = (x < 8 && y < 8) || (x >= n - 8 && y < 8) || (x < 8 && y >= n - 8);
        if (inFinder) continue;
        if (rnd() > 0.5) cells += `<rect x="${x}" y="${y}" width="1" height="1"/>`;
      }
    }
    return `<svg viewBox="-1.5 -1.5 ${n + 3} ${n + 3}" class="qr" shape-rendering="crispEdges" aria-hidden="true">${cells}${finder(0, 0)}${finder(n - 7, 0)}${finder(0, n - 7)}</svg>`;
  }
  const WD = ['日', '月', '火', '水', '木', '金', '土'];
  function dateObj(s) { const d = new Date(`${s}T00:00:00`); return isNaN(d) ? null : d; }
  function dateLong(s) {
    const d = dateObj(s);
    if (!d) return s || '未定';
    return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')} (${WD[d.getDay()]})`;
  }
  function dateShort(s) {
    const d = dateObj(s);
    if (!d) return s || '未定';
    return `${d.getMonth() + 1}/${d.getDate()}(${WD[d.getDay()]})`;
  }
  function stampNow(iso) {
    const d = iso ? new Date(iso) : new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  function playThud() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(180, ctx.currentTime);
      o.frequency.exponentialRampToValueAtTime(60, ctx.currentTime + 0.18);
      g.gain.setValueAtTime(0.16, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
      o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.24);
      setTimeout(() => { try { ctx.close(); } catch (e) {} }, 600);
    } catch (e) {}
  }
  let toastTimer = null;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    t.classList.remove('is-out');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.classList.add('is-out'); setTimeout(() => { t.hidden = true; }, 260); }, 2100);
  }

  /* ---------------- ステップ定義 ---------------- */
  const STEPS = [
    { id: 'plan', no: '01', label: '企画', title: '公演をつくる' },
    { id: 'venue', no: '02', label: '会場', title: '会場を選ぶ' },
    { id: 'layout', no: '03', label: '配置', title: '音と光を置く' },
    { id: 'pricing', no: '04', label: '価格', title: '席と値段' },
    { id: 'promo', no: '05', label: '告知', title: '世に出す' },
    { id: 'ticket', no: '06', label: '券面', title: '券を作る' },
    { id: 'entry', no: '07', label: '入場', title: '入場する' }
  ];
  const app = { step: 0 };

  /* ---------------- フライヤー / 告知 ---------------- */
  function posterHtml(big = false) {
    const p = S.plan, v = venue();
    return `<div class="poster ${big ? 'poster--big' : ''}" style="--tc:${S.design.theme}">
      <div class="poster__grain"></div>
      <div class="poster__ghost" aria-hidden="true">${esc((p.title || 'LIVE').slice(0, 9))}</div>
      <div class="poster__top">
        <span>${esc(p.tour || 'LIVE')}</span><span class="sim-tag">SIMULATOR</span>
      </div>
      <div class="poster__body">
        <div class="poster__artist">${esc(p.artist || 'ARTIST')}</div>
        <h2 class="poster__title">${esc(p.title || 'LIVE TITLE')}</h2>
        <div class="poster__line"></div>
        <div class="poster__date">${dateLong(p.date)}</div>
        <div class="poster__times">OPEN ${esc(p.open || '--:--')} / START ${esc(p.start || '--:--')}</div>
        <div class="poster__venue">${esc(v.name)}<span>${esc(v.city)}</span></div>
      </div>
      <div class="poster__foot">
        <span>全席種 税込</span><span class="poster__bars"></span><span>${stageName()}</span>
      </div>
    </div>`;
  }

  function saleRows() {
    const pr = pricing(), v = venue();
    return v.areas.filter((a) => pr.rows[a.id] && effectiveCap(a.id) > 0).map((a) => {
      const r = pr.rows[a.id];
      return `<div class="shop__row">
        <span class="shop__seat">${esc(a.label)}</span>
        <span class="shop__price">¥${fmt(r.price)}</span>
        <span class="shop__stock">残り ${fmt(effectiveCap(a.id))}</span>
      </div>`;
    }).join('');
  }

  function shopHtml() {
    const p = S.plan, v = venue();
    return `<div class="shop ${S.sale.open ? 'is-open' : ''}">
      <div class="shop__bar"><span class="dot"></span>ticket.simulator.jp/live/${esc((p.title || 'live').toLowerCase().replace(/[^a-z0-9]+/g, '-'))}</div>
      <div class="shop__hero" style="--tc:${S.design.theme}">
        <div class="shop__hero-kicker">${esc(p.tour || '')}</div>
        <div class="shop__hero-title">${esc(p.title || '')}</div>
        <div class="shop__hero-meta">${dateLong(p.date)} ・ ${esc(v.name)}</div>
      </div>
      <div class="shop__state">
        ${S.sale.open ? '<span class="badge badge--live">販売中</span> SOLD OUT まであと少し' : '<span class="badge">販売前</span> まだ購入できません'}
      </div>
      <div class="shop__list">${saleRows()}</div>
      <button class="btn btn--block ${S.sale.open ? 'btn--primary' : 'is-disabled'}" ${S.sale.open ? '' : 'disabled'}>チケットを購入する</button>
      <div class="shop__note">SIMULATOR ── このページは遊び用のモックです。実際の販売は行われません。</div>
    </div>`;
  }

  function buildPostText() {
    const p = S.plan, v = venue();
    const pr = pricing();
    const prices = v.areas.filter((a) => pr.rows[a.id] && effectiveCap(a.id) > 0)
      .map((a) => `${a.label.replace(/（.*?）/, '')} ¥${fmt(pr.rows[a.id].price)}`).join(' / ');
    const tag = (p.artist || '').split(/[\s/]+/)[0].replace(/[^A-Za-z0-9\u3040-\u30ff\u4e00-\u9fff]/g, '');
    return `【${p.title}】\n${p.artist}\n\n${dateLong(p.date)}\n${v.name}（${v.city}）\nOPEN ${p.open} / START ${p.start}\n\n${prices}\n${S.sale.open ? 'チケット販売開始しました🎫' : 'チケット販売は近日開始予定🎫'}\n\n#${tag || 'LIVE'} #${(p.title || '').replace(/[^A-Za-z0-9\u3040-\u30ff\u4e00-\u9fff]/g, '') || 'ライブ'}`;
  }

  function equipSummary() {
    const arr = items().filter((i) => i.on !== false);
    const names = { 'pa-main': 'LINE ARRAY', 'pa-sub': 'SUB', 'pa-delay': 'DELAY', 'pa-foh': 'FOH', 'pa-monitor': 'MON', truss: 'TRUSS', moving: 'MOVING', pinspot: 'PIN', laser: 'LASER', led: 'LED' };
    const groups = {};
    arr.forEach((i) => { groups[i.kind] = (groups[i.kind] || 0) + 1; });
    return Object.entries(groups).map(([k, n]) => `${names[k]} ×${n}`).join(' / ') || '（未配置）';
  }

  /* ---------------- ステップ描画 ---------------- */
  function screenHead(step, lead) {
    return `<header class="screen__head">
      <div class="eyebrow"><b>${step.no}</b> ${step.label} <span class="eyebrow__sep">/</span> ${lead}</div>
      <h1>${step.title}</h1>
    </header>`;
  }

  function renderPlan() {
    const p = S.plan;
    return `<div class="screen__body">
      <div class="col col--form">
        <div class="presets">
          ${D.PRESETS.map((x) => `<button class="preset ${S.presetId === x.id ? 'is-on' : ''}" data-act="preset" data-id="${x.id}">
            <span class="preset__tag">${x.tag}</span><span class="preset__name">${x.label}</span></button>`).join('')}
        </div>
        <div class="card">
          <div class="card__title">公演情報</div>
          <label class="field"><span>ライブ名</span><input id="f-title" data-bind="plan.title" value="${esc(p.title)}" maxlength="40" placeholder="例：ORBIT"></label>
          <label class="field"><span>アーティスト / 主催</span><input id="f-artist" data-bind="plan.artist" value="${esc(p.artist)}" maxlength="40" placeholder="例：ASTERISM"></label>
          <label class="field"><span>ツアー / サブタイトル</span><input id="f-tour" data-bind="plan.tour" value="${esc(p.tour)}" maxlength="40" placeholder="例：TOUR 2027 ORBIT"></label>
          <div class="field-row">
            <label class="field"><span>開催日</span><input type="date" data-bind="plan.date" value="${esc(p.date)}"></label>
            <label class="field"><span>開場</span><input type="time" data-bind="plan.open" value="${esc(p.open)}"></label>
            <label class="field"><span>開演</span><input type="time" data-bind="plan.start" value="${esc(p.start)}"></label>
          </div>
          <label class="field"><span>説明</span><textarea data-bind="plan.desc" rows="3" maxlength="220" placeholder="公演の説明">${esc(p.desc)}</textarea></label>
          <label class="field"><span>注意事項</span><textarea data-bind="plan.notes" rows="4" maxlength="300" placeholder="入場規定など">${esc(p.notes)}</textarea></label>
        </div>
      </div>
      <div class="col col--preview">
        <div class="preview-head"><span>FLYER</span><span>告知フライヤー</span></div>
        <div id="pv-plan">${posterHtml()}</div>
        <div class="hint">ここで決めた内容が、このあとの会場・価格・券面すべてにつながります。</div>
      </div>
    </div>`;
  }

  function venuePreview() {
    const v = venue();
    const g = geo();
    const sc = scoreLayout();
    return `<div class="mapcard">
      <div class="mapcard__svg">${M.render(g, { uid: 'vp', items: items(), coverage: true })}</div>
      <div class="mapcard__cap">
        <div class="cap-top"><span class="type-chip">${v.typeLabel}</span><span>${v.city}</span></div>
        <div class="cap-name">${esc(v.name)}</div>
        <div class="cap-stats">
          <div><b>${fmt(v.cap)}</b><span>収容上限</span></div>
          <div><b>${v.areas.length}</b><span>客席エリア</span></div>
          <div><b>${rank(sc.sound)}</b><span>音響</span></div>
        </div>
        <p class="cap-quirk">${esc(v.quirk)}</p>
      </div>
    </div>`;
  }

  function renderVenue() {
    return `<div class="screen__body">
      <div class="col col--form">
        <div class="venue-list">
          ${D.VENUES.map((x) => `<button class="venue ${x.id === S.venue.id ? 'is-on' : ''}" data-act="venue" data-id="${x.id}">
            <span class="venue__left"><span class="venue__type">${x.typeLabel}</span></span>
            <span class="venue__mid"><b>${esc(x.name)}</b><span>${esc(x.city)}</span></span>
            <span class="venue__cap">${fmt(x.cap)}<i>人</i></span>
          </button>`).join('')}
        </div>
        <div class="hint">会場を変えると座席配置・収容上限・PA/照明の初期配置が切り替わります（価格と配置はリセットされます）。</div>
      </div>
      <div class="col col--preview">
        <div class="preview-head"><span>FLOOR</span><span>${esc(venue().name)} / ${stageName()}</span></div>
        <div id="pv-venue">${venuePreview()}</div>
      </div>
    </div>`;
  }

  function scoreHtml() {
    const sc = scoreLayout();
    return `<div class="score">
      <div class="score__row">
        <div class="score__label"><span>SOUND</span><b>音響カバレッジ</b></div>
        <div class="gauge"><i style="width:${sc.sound}%"></i><em>${sc.sound}</em></div>
        <div class="rank rank--${rank(sc.sound)}">${rank(sc.sound)}</div>
      </div>
      <div class="score__row">
        <div class="score__label"><span>LIGHT</span><b>照明カバレッジ</b></div>
        <div class="gauge gauge--light"><i style="width:${sc.light}%"></i><em>${sc.light}</em></div>
        <div class="rank rank--${rank(sc.light)}">${rank(sc.light)}</div>
      </div>
      <ul class="notes">
        ${[...sc.sNotes, ...sc.lNotes].slice(0, 5).map((n) => `<li class="note note--${n.t}">${esc(n.m)}</li>`).join('') || '<li class="note note--good">大きな問題はありません。</li>'}
      </ul>
    </div>`;
  }

  function boardHtml(uid = 'board') {
    const g = geo();
    const sel = S.layout.selected;
    return `<div class="mapcard mapcard--board">
      <div class="mapcard__svg">${M.render(g, { uid, items: items(), selected: sel, coverage: S.layout.coverage !== false, hidden: S.layout.hidden })}</div>
      <div class="mapcard__legend">${venue().areas.map((a) => `<span class="legend legend--${D.AREA_TONE[a.id] || 'cool'} ${S.layout.hidden && S.layout.hidden[a.id] ? 'is-off' : ''}"><i></i>${esc(a.label)}</span>`).join('')}</div>
    </div>`;
  }

  function eqListHtml() {
    const arr = items();
    if (!arr.length) return '<div class="empty">まだ何も置かれていません。</div>';
    const groups = [
      { key: 'pa', label: 'SOUND', kinds: ['pa-main', 'pa-sub', 'pa-delay', 'pa-foh', 'pa-monitor'] },
      { key: 'light', label: 'LIGHT', kinds: ['truss', 'moving', 'pinspot', 'laser', 'led'] }
    ];
    return groups.map((gr) => {
      const list = arr.filter((i) => D.EQ[i.kind].group === gr.key);
      if (!list.length) return '';
      return `<div class="eqgroup"><div class="eqgroup__head">${gr.label}<span>${list.length}</span></div>
        ${list.map((i) => `<div class="eqrow ${S.layout.selected === i.id ? 'is-sel' : ''} ${i.on === false ? 'is-off' : ''}" data-act="select-eq" data-id="${i.id}">
          <span class="eqrow__dot eqrow__dot--${D.EQ[i.kind].group}"></span>
          <span class="eqrow__name">${D.EQ[i.kind].name}</span>
          <button class="mini" data-act="toggle-eq" data-id="${i.id}" title="ON/OFF">${i.on === false ? 'OFF' : 'ON'}</button>
          <button class="mini mini--del" data-act="del-eq" data-id="${i.id}" title="削除">✕</button>
        </div>`).join('')}
      </div>`;
    }).join('');
  }

  function renderLayout() {
    const sel = items().find((i) => i.id === S.layout.selected);
    return `<div class="screen__body">
      <div class="col col--form">
        <div class="card">
          <div class="card__title">ステージ形態</div>
          <div class="seg">
            ${D.STAGES.map((s) => `<button class="seg__item ${S.venue.stage === s.id ? 'is-on' : ''}" data-act="stage" data-id="${s.id}">
              <b>${s.short}</b><span>${s.name}</span></button>`).join('')}
          </div>
          <p class="micro">${esc((D.STAGES.find((s) => s.id === S.venue.stage) || D.STAGES[0]).desc)} 形態を変えると配置は初期化されます。</p>
        </div>

        <div class="card">
          <div class="card__title">客席エリア <span>解放 / 閉鎖</span></div>
          <div class="arealist">
            ${venue().areas.map((a) => {
          const off = S.layout.hidden && S.layout.hidden[a.id];
          return `<button class="arearow ${off ? 'is-off' : ''}" data-act="toggle-area" data-id="${a.id}">
                <span class="legend legend--${D.AREA_TONE[a.id] || 'cool'}"><i></i>${esc(a.label)}</span>
                <span class="arearow__cap">${fmt(a.cap)}席</span>
                <b>${off ? '閉鎖' : '解放'}</b></button>`;
        }).join('')}
          </div>
          <p class="micro">閉鎖したエリアはマップから外れ、販売枚数が0になります。</p>
        </div>

        <div class="card">
          <div class="card__title">音響・照明を追加</div>
          <div class="palette">
            ${Object.entries(D.EQ).filter(([, e]) => e.group === 'pa').map(([k, e]) => `<button class="chip chip--pa" data-act="add-eq" data-kind="${k}" title="${esc(e.desc)}"><b>${e.short}</b><span>${esc(e.name)}</span></button>`).join('')}
            ${Object.entries(D.EQ).filter(([, e]) => e.group === 'light').map(([k, e]) => `<button class="chip chip--light" data-act="add-eq" data-kind="${k}" title="${esc(e.desc)}"><b>${e.short}</b><span>${esc(e.name)}</span></button>`).join('')}
          </div>
          <div class="selbar ${sel ? 'is-on' : ''}" id="selbar">
            ${sel ? `<div class="selbar__name"><span class="eqrow__dot eqrow__dot--${D.EQ[sel.kind].group}"></span>${esc(D.EQ[sel.kind].name)}</div>
              <div class="selbar__pos">X ${Math.round(sel.x)} / Y ${Math.round(sel.y)}</div>
              <button class="mini" data-act="toggle-eq" data-id="${sel.id}">${sel.on === false ? 'OFF' : 'ON'}</button>
              <button class="mini mini--del" data-act="del-eq" data-id="${sel.id}">削除</button>` :
        '<div class="selbar__hint">マップ上の機材をタップすると選択。ドラッグで移動できます。</div>'}
          </div>
        </div>

        <div class="card">
          <div class="card__title">配置リスト <button class="mini" data-act="toggle-cov">カバレッジ ${S.layout.coverage !== false ? 'ON' : 'OFF'}</button></div>
          <div class="eqlist" id="eqlist">${eqListHtml()}</div>
        </div>

        <div class="card" id="scorebox">
          <div class="card__title">カバレッジ診断</div>
          ${scoreHtml()}
        </div>
      </div>
      <div class="col col--preview">
        <div id="board-wrap">${boardHtml()}</div>
        <div class="hint">半透明の扇が音の届く範囲、光の帯がビームです。会場の形に合わせて置いてみてください。</div>
      </div>
    </div>`;
  }

  function pricingHtml() {
    const v = venue();
    const pr = pricing();
    const rows = v.areas.map((a) => {
      const r = pr.rows[a.id] || { price: a.price, cap: a.cap, perk: a.perk };
      return `<div class="prow" data-area="${a.id}">
        <div class="prow__head"><span class="legend legend--${D.AREA_TONE[a.id] || 'cool'}"><i></i>${esc(a.label)}</span><span class="prow__max">上限 ${fmt(a.cap)}</span></div>
        <div class="prow__inputs">
          <label class="field field--sm"><span>価格（¥）</span><input type="number" min="0" step="500" data-price="${a.id}" value="${r.price}"></label>
          <label class="field field--sm"><span>発券上限</span><input type="number" min="0" max="${a.cap}" step="10" data-cap="${a.id}" value="${r.cap}"></label>
        </div>
        <label class="field field--sm"><span>特典</span><input data-perk="${a.id}" value="${esc(r.perk)}" maxlength="40" placeholder="例：限定パス"></label>
      </div>`;
    }).join('');
    return `<div class="screen__body">
      <div class="col col--form">
        <div class="card"><div class="card__title">席種ごとの設定</div>${rows}</div>
        <div class="hint">発券上限は会場の実キャパを超えないように自動で丸めます。</div>
      </div>
      <div class="col col--preview">
        <div class="preview-head"><span>REVENUE</span><span>満席時の売上</span></div>
        <div class="money">
          <div class="money__big"><em>¥</em><span id="pv-total">${fmt(totalRevenue())}</span></div>
          <div class="money__sub"><span id="pv-cap">${fmt(totalCap())}</span> 席 / 満席想定</div>
        </div>
        <div class="pricetable" id="pv-ptable">${priceTableHtml()}</div>
        <div class="hint">価格は税込。実際にお金は動きません。</div>
      </div>
    </div>`;
  }
  function totalRevenue() {
    const pr = pricing();
    return venue().areas.reduce((s, a) => s + Number((pr.rows[a.id] || {}).price || 0) * effectiveCap(a.id), 0);
  }
  function totalCap() {
    return venue().areas.reduce((s, a) => s + effectiveCap(a.id), 0);
  }
  function priceTableHtml() {
    const pr = pricing();
    return venue().areas.map((a) => {
      const r = pr.rows[a.id] || {};
      const closed = S.layout.hidden && S.layout.hidden[a.id];
      return `<div class="ptable__row ${closed ? 'is-closed' : ''}"><span>${esc(a.label)}</span><b>¥${fmt(r.price)}</b><i>${closed ? '閉鎖中' : fmt(r.cap) + '枚'}</i></div>`;
    }).join('');
  }

  function renderPromo() {
    return `<div class="screen__body">
      <div class="col col--form">
        <div class="card">
          <div class="card__title">こだわりポイント（自動）</div>
          <p class="micro">${esc(equipSummary())}</p>
          <p class="micro">${esc(venue().quirk)}</p>
        </div>
        <div class="card">
          <div class="card__title">X（SNS）告知文</div>
          <textarea id="post" class="postbox" rows="9" maxlength="280">${esc(S.sale.post || buildPostText())}</textarea>
          <div class="postbar">
            <span id="postcount">${[...(S.sale.post || buildPostText())].length} / 280</span>
            <div>
              <button class="mini" data-act="regen-post">作り直す</button>
              <button class="mini" data-act="copy-post">コピー</button>
            </div>
          </div>
        </div>
        <div class="card">
          <div class="card__title">販売</div>
          <div class="salestate ${S.sale.open ? 'is-live' : ''}">
            <div class="salestate__led"></div>
            <div><b>${S.sale.open ? '販売中' : '販売前'}</b><span>${S.sale.open ? '購入者がチケットを発券できます' : '販売を開始すると券を作れます'}</span></div>
          </div>
          ${S.sale.open
        ? '<button class="btn btn--ghost btn--block" data-act="sale-stop">販売を停止する</button>'
        : '<button class="btn btn--primary btn--block" data-act="sale-start">チケット販売を開始する</button>'}
        </div>
      </div>
      <div class="col col--preview">
        <div class="preview-head"><span>PAGE</span><span>特設販売ページ</span></div>
        <div id="pv-shop">${shopHtml()}</div>
        <div class="preview-head preview-head--gap"><span>X</span><span>タイムラインでの見え方</span></div>
        <div id="pv-x">${xCardHtml()}</div>
      </div>
    </div>`;
  }
  function xCardHtml() {
    const p = S.plan;
    const text = S.sale.post || buildPostText();
    return `<div class="xcard">
      <div class="xcard__ava" style="--tc:${S.design.theme}"></div>
      <div class="xcard__body">
        <div class="xcard__head"><b>${esc(p.artist || 'ARTIST')}</b><span>@${(p.artist || 'artist').replace(/[^A-Za-z0-9]/g, '').toLowerCase() || 'artist'} · 今</span></div>
        <div class="xcard__text">${esc(text).replace(/\n/g, '<br>')}</div>
        <div class="xcard__actions"><span>♡ 0</span><span>↺ 0</span><span>▢ 0</span></div>
      </div>
    </div>`;
  }

  /* ---- チケット ---- */
  function seatLabel(t) {
    const d = S.design;
    if (d.seat === 'simple') return t.areaLabel;
    if (d.seat === 'entry') return `整理番号 ${t.block}-${String(t.no).padStart(3, '0')}`;
    return `${t.block}${t.row}列 ${t.no}番`;
  }
  function stampMarkup(t, extra = '') {
    return `<div class="inkstamp ${extra}" style="left:${t.stampX != null ? t.stampX : 58}%;top:${t.stampY != null ? t.stampY : 60}%;--rot:${t.stampRot || -13}deg">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <defs><filter id="rough-${t.id}"><feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="2" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="2.4"/></filter></defs>
          <g filter="url(#rough-${t.id})">
            <circle cx="60" cy="60" r="51" fill="none" stroke="currentColor" stroke-width="3"/>
            <circle cx="60" cy="60" r="45" fill="none" stroke="currentColor" stroke-width="1.2"/>
            <text x="60" y="56" text-anchor="middle" class="inkstamp__big">${esc(S.design.stamp || 'ADMITTED')}</text>
            <text x="60" y="72" text-anchor="middle" class="inkstamp__date">${stampNow(t.admittedAt)}</text>
            <text x="60" y="86" text-anchor="middle" class="inkstamp__tiny">GATE A / OK</text>
          </g>
        </svg>
        <span class="inkstamp__splat"></span>
      </div>`;
  }

  function ticketHtml(t, opts = {}) {
    const d = S.design;
    const big = opts.big;
    const p = S.plan, v = venue();
    return `<div class="eticket ${big ? 'eticket--big' : ''} ${t.admitted ? 'is-admitted' : ''}"
        style="--tc:${d.theme}" data-pattern="${d.pattern}" data-font="${d.font}" data-holo="${d.holo ? 'on' : 'off'}">
      <div class="eticket__pattern"></div>
      ${d.holo ? '<div class="eticket__holo"></div>' : ''}
      <div class="eticket__head">
        <span class="eticket__brand">E-TICKET <i>SIMULATOR</i></span>
        <span class="eticket__type">${esc(t.areaLabel)}</span>
      </div>
      <div class="eticket__main">
        <div class="eticket__info">
          <div class="eticket__artist">${esc(p.artist)}</div>
          <div class="eticket__title">${esc(p.title)}</div>
          <div class="eticket__sub">${esc(p.tour)}</div>
        </div>
        <div class="eticket__qrbox">${qrSvg(t.id)}</div>
      </div>
      <div class="eticket__seat">
        <span class="eticket__seatlbl">${d.seat === 'entry' ? 'ENTRY NO.' : 'SEAT'}</span>
        <b>${esc(seatLabel(t))}</b>
        <span class="eticket__block">${esc(t.areaLabel)}${t.block ? ` / ${t.block}` : ''}</span>
      </div>
      <div class="eticket__foot">
        <div><span>DATE</span><b>${dateLong(p.date)}</b></div>
        <div><span>OPEN / START</span><b>${esc(p.open)} / ${esc(p.start)}</b></div>
        <div class="eticket__venue"><span>VENUE</span><b>${esc(v.name)}</b></div>
      </div>
      <div class="eticket__perf"></div>
      ${t.admitted ? stampMarkup(t) : ''}
    </div>`;
  }

  function walletHtml(full = false) {
    const list = tickets();
    if (!list.length) {
      return `<div class="empty empty--wallet">
        <div class="empty__icon">🎫</div>
        <b>まだチケットがありません</b>
        <span>下の「発券する」から購入者として席を選んでみてください。</span>
      </div>`;
    }
    return `<div class="wallet">${list.map((t) => `
      <button class="wcard ${t.admitted ? 'is-admitted' : ''}" data-act="open-entry" data-id="${t.id}">
        <div class="wcard__stub" style="--tc:${S.design.theme}"></div>
        <div class="wcard__body">
          <div class="wcard__top"><span>${esc(t.areaLabel)}</span><span class="wcard__st">${t.admitted ? '入場済み' : '未入場'}</span></div>
          <div class="wcard__title">${esc(S.plan.title)}</div>
          <div class="wcard__seat">${esc(seatLabel(t))}</div>
          <div class="wcard__meta">${dateShort(S.plan.date)} ・ ${esc(venue().name)}</div>
        </div>
        <div class="wcard__go">${t.admitted ? '✓' : '入場'}</div>
      </button>`).join('')}</div>`;
  }

  function renderTicket() {
    const d = S.design;
    const v = venue();
    const pr = pricing();
    const avail = v.areas.filter((a) => effectiveCap(a.id) > 0);
    const sample = tickets()[tickets().length - 1] || {
      id: 'SAMPLE-TICKET', areaLabel: avail[0] ? avail[0].label : 'ARENA', block: 'A', row: 3, no: 12
    };
    return `<div class="screen__body">
      <div class="col col--form">
        <div class="card">
          <div class="card__title">券面デザイン</div>
          <div class="field"><span>テーマカラー</span>
            <div class="swatches">
              ${D.THEMES.map((t) => `<button class="swatch ${d.theme.toLowerCase() === t.color.toLowerCase() ? 'is-on' : ''}" style="--c:${t.color}" data-act="theme" data-color="${t.color}" aria-label="${t.id}"></button>`).join('')}
              <label class="swatch swatch--custom" style="--c:${d.theme}"><input type="color" data-color-picker value="${d.theme}"></label>
            </div>
          </div>
          <div class="field"><span>背景パターン</span>
            <div class="seg seg--tight">
              ${D.PATTERNS.map((p) => `<button class="seg__item ${d.pattern === p.id ? 'is-on' : ''}" data-act="pattern" data-id="${p.id}"><b>${p.name}</b></button>`).join('')}
            </div>
          </div>
          <div class="field"><span>フォント雰囲気</span>
            <div class="seg seg--tight">
              ${D.TICKET_FONTS.map((f) => `<button class="seg__item ${d.font === f.id ? 'is-on' : ''}" data-act="font" data-id="${f.id}"><b>${f.name}</b></button>`).join('')}
            </div>
          </div>
          <div class="field"><span>座席の印字</span>
            <div class="seg seg--tight">
              ${D.SEAT_STYLES.map((f) => `<button class="seg__item ${d.seat === f.id ? 'is-on' : ''}" data-act="seatstyle" data-id="${f.id}"><b>${f.name}</b></button>`).join('')}
            </div>
          </div>
          <div class="field-row">
            <label class="field"><span>スタンプ文字</span><input data-bind="design.stamp" value="${esc(d.stamp)}" maxlength="12"></label>
            <label class="switch field"><span>ホログラム</span><button class="toggle ${d.holo ? 'is-on' : ''}" data-act="holo"><i></i></button></label>
          </div>
        </div>

        <div class="card">
          <div class="card__title">購入者として発券</div>
          ${S.sale.open ? '' : `<div class="alert">販売が開始されていません。<button class="mini" data-act="goto" data-step="4">告知で販売を開始する</button></div>`}
          <label class="field"><span>席種</span>
            <select id="buy-area" ${S.sale.open ? '' : 'disabled'}>
              ${avail.map((a) => `<option value="${a.id}">${esc(a.label)} ─ ¥${fmt(pr.rows[a.id].price)}（残 ${fmt(pr.rows[a.id].cap)}）</option>`).join('')}
            </select>
          </label>
          <div class="field-row">
            <label class="field"><span>枚数</span>
              <select id="buy-qty" ${S.sale.open ? '' : 'disabled'}>${[1, 2, 3, 4].map((n) => `<option value="${n}">${n}枚</option>`).join('')}</select>
            </label>
            <label class="field"><span>購入者名（任意）</span><input id="buy-name" maxlength="16" placeholder="H4to7" ${S.sale.open ? '' : 'disabled'}></label>
          </div>
          <button class="btn btn--primary btn--block" data-act="issue" ${S.sale.open ? '' : 'disabled'}>チケットを発券する</button>
          <p class="micro">発券するとウォレットに保存され、STEP 07 で入場できます。</p>
        </div>
      </div>
      <div class="col col--preview">
        <div class="preview-head"><span>TICKET</span><span>券面プレビュー</span></div>
        <div id="pv-ticket">${ticketHtml(sample, { big: true })}</div>
        <div class="preview-head preview-head--gap"><span>WALLET</span><span>発行済み ${tickets().length}枚</span></div>
        <div id="pv-wallet">${walletHtml()}</div>
      </div>
    </div>`;
  }

  function renderEntry() {
    const list = tickets();
    return `<div class="screen__body">
      <div class="col col--form">
        <div class="card">
          <div class="card__title">あなたのチケット</div>
          ${list.length ? `<div class="wallet wallet--entry">${list.map((t) => `
            <div class="ecard ${t.admitted ? 'is-admitted' : ''}">
              <div class="ecard__stub" style="--tc:${S.design.theme}"></div>
              <div class="ecard__body">
                <div class="ecard__top"><span>${esc(t.areaLabel)}</span><span>${t.admitted ? '<b class="ok">ADMITTED</b>' : '未入場'}</span></div>
                <div class="ecard__title">${esc(S.plan.title)}</div>
                <div class="ecard__seat">${esc(seatLabel(t))}</div>
                ${t.admittedAt ? `<div class="ecard__time">${stampNow(t.admittedAt)} 入場</div>` : `<div class="ecard__time">${dateShort(S.plan.date)} OPEN ${esc(S.plan.open)}</div>`}
              </div>
              <button class="btn ${t.admitted ? 'btn--ghost' : 'btn--primary'} ecard__btn" data-act="open-entry" data-id="${t.id}">${t.admitted ? '会場を見る' : '入場する'}</button>
            </div>`).join('')}</div>`
        : `<div class="empty empty--wallet"><div class="empty__icon">🎫</div><b>チケットがありません</b><span>STEP 06 で発券してください。</span><button class="btn btn--primary" data-act="goto" data-step="5">券を作りに行く</button></div>`}
        </div>
      </div>
      <div class="col col--preview">
        <div class="preview-head"><span>GATE</span><span>入場の流れ</span></div>
        <div class="howto">
          <div class="howto__step"><b>1</b><span>チケットを開く</span><p>光沢のあるスマホ券面。QRと座席が出ます。</p></div>
          <div class="howto__step"><b>2</b><span>ゲートでスタンプ／スワイプ</span><p>画面に押しつけるか、スワイプでもぎります。</p></div>
          <div class="howto__step"><b>3</b><span>入場</span><p>入場時刻とADMITTEDが刻まれ、会場の景色が見られます。</p></div>
        </div>
        <div class="hint">この券は遊び用です。実在の公演・プレイガイドとは一切関係ありません。</div>
      </div>
    </div>`;
  }

  const RENDER = { plan: renderPlan, venue: renderVenue, layout: renderLayout, pricing: pricingHtml, promo: renderPromo, ticket: renderTicket, entry: renderEntry };

  function paintSteps() {
    $('#steps').innerHTML = STEPS.map((s, i) => `<button class="stepchip ${i === app.step ? 'is-on' : ''} ${i < app.step ? 'is-done' : ''}" data-act="goto" data-step="${i}">
      <b>${s.no}</b><span>${s.label}</span></button>`).join('');
  }
  function paint() {
    const step = STEPS[app.step];
    $('#main').innerHTML = `<section class="screen screen--${step.id}">
      ${screenHead(step, step.id === 'plan' ? 'まずは公演の骨組み' : step.id === 'venue' ? '実在の箱から選ぶ' : step.id === 'layout' ? 'PAと照明を置いてみる' : step.id === 'pricing' ? '席種と値段を決める' : step.id === 'promo' ? 'フライヤーと販売ページ' : step.id === 'ticket' ? '券面と発券' : '客として入場')}
      ${RENDER[step.id]()}
    </section>`;
    bindInputs();
    if (step.id === 'layout') mountBoard();
    if (step.id === 'pricing') mountPricing();
    if (step.id === 'promo') mountPromo();
    if (step.id === 'ticket') mountTicket();
    paintBar();
    paintSteps();
  }
  function paintBar() {
    const step = STEPS[app.step];
    $('#btn-prev').disabled = app.step === 0;
    $('#btn-next').textContent = app.step === STEPS.length - 1 ? 'はじめから' : '次へ →';
    $('#step-label').innerHTML = `<b>${step.no}</b> / 07 ・ ${step.label}`;
  }
  function goto(i) {
    app.step = clamp(i, 0, STEPS.length - 1);
    paint();
    window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  }

  /* ---------- 入力バインド ---------- */
  function setPath(obj, path, val) {
    const parts = path.split('.');
    let o = obj;
    for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]];
    o[parts[parts.length - 1]] = val;
  }
  function bindInputs() {
    $$('[data-bind]').forEach((inp) => {
      inp.addEventListener('input', () => {
        setPath(S, inp.dataset.bind, inp.value);
        queueSave(inp.dataset.bind.split('.')[0]);
        refreshPreview();
      });
    });
    const picker = $('[data-color-picker]');
    if (picker) picker.addEventListener('input', () => { S.design.theme = picker.value; queueSave('design'); refreshPreview(); });
  }
  function refreshPreview() {
    const id = STEPS[app.step].id;
    if (id === 'plan' && $('#pv-plan')) $('#pv-plan').innerHTML = posterHtml();
    if (id === 'promo' && $('#pv-shop')) { $('#pv-shop').innerHTML = shopHtml(); }
  }

  /* ---------- 価格 ---------- */
  function mountPricing() {
    const pr = pricing();
    $$('[data-price]').forEach((inp) => inp.addEventListener('input', () => {
      pr.rows[inp.dataset.price] = pr.rows[inp.dataset.price] || {};
      pr.rows[inp.dataset.price].price = Math.max(0, Number(inp.value) || 0);
      S.pricing = pr; queueSave('pricing'); updateMoney();
    }));
    $$('[data-cap]').forEach((inp) => inp.addEventListener('change', () => {
      const a = venue().areas.find((x) => x.id === inp.dataset.cap);
      let val = Math.max(0, Math.min(Number(inp.value) || 0, a.cap));
      inp.value = val;
      pr.rows[a.id] = pr.rows[a.id] || {};
      pr.rows[a.id].cap = val;
      S.pricing = pr; save('pricing'); updateMoney();
    }));
    $$('[data-perk]').forEach((inp) => inp.addEventListener('input', () => {
      pr.rows[inp.dataset.perk] = pr.rows[inp.dataset.perk] || {};
      pr.rows[inp.dataset.perk].perk = inp.value;
      S.pricing = pr; queueSave('pricing');
    }));
  }
  function updateMoney() {
    if ($('#pv-total')) $('#pv-total').textContent = fmt(totalRevenue());
    if ($('#pv-cap')) $('#pv-cap').textContent = fmt(totalCap());
    if ($('#pv-ptable')) $('#pv-ptable').innerHTML = priceTableHtml();
  }

  /* ---------- 配置 ---------- */
  function toSvg(svg, e) {
    const r = svg.getBoundingClientRect();
    const scale = Math.min(r.width / M.VIEW.w, r.height / M.VIEW.h);
    const ox = (r.width - M.VIEW.w * scale) / 2;
    const oy = (r.height - M.VIEW.h * scale) / 2;
    return { x: (e.clientX - r.left - ox) / scale, y: (e.clientY - r.top - oy) / scale };
  }
  function repaintBoard() {
    const wrap = $('#board-wrap');
    if (!wrap) return;
    wrap.innerHTML = boardHtml();
    mountBoard();
  }
  function updateSelBar() {
    const sel = items().find((i) => i.id === S.layout.selected);
    const bar = $('#selbar');
    if (!bar) return;
    bar.classList.toggle('is-on', !!sel);
    bar.innerHTML = sel
      ? `<div class="selbar__name"><span class="eqrow__dot eqrow__dot--${D.EQ[sel.kind].group}"></span>${esc(D.EQ[sel.kind].name)}</div>
         <div class="selbar__pos">X ${Math.round(sel.x)} / Y ${Math.round(sel.y)}</div>
         <button class="mini" data-act="toggle-eq" data-id="${sel.id}">${sel.on === false ? 'OFF' : 'ON'}</button>
         <button class="mini mini--del" data-act="del-eq" data-id="${sel.id}">削除</button>`
      : '<div class="selbar__hint">マップ上の機材をタップすると選択。ドラッグで移動できます。</div>';
  }
  function selectEq(id) {
    S.layout.selected = id;
    $$('.eq').forEach((g) => g.classList.toggle('is-sel', g.dataset.eq === id));
    $$('.eqrow').forEach((r) => r.classList.toggle('is-sel', r.dataset.id === id));
    updateSelBar();
  }
  let boardBound = false;
  function mountBoard() {
    const svg = $('#board-wrap svg');
    if (!svg) return;
    let drag = null;
    svg.addEventListener('pointerdown', (e) => {
      const g = e.target.closest('[data-eq]');
      if (!g) { S.layout.selected = null; selectEq(null); return; }
      const item = items().find((i) => i.id === g.dataset.eq);
      if (!item) return;
      materializeItems();
      const it = items().find((i) => i.id === g.dataset.eq);
      const p = toSvg(svg, e);
      drag = { id: it.id, dx: it.x - p.x, dy: it.y - p.y, moved: false };
      selectEq(it.id);
      try { svg.setPointerCapture(e.pointerId); } catch (err) {}
      e.preventDefault();
    });
    svg.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const it = items().find((i) => i.id === drag.id);
      if (!it) return;
      const p = toSvg(svg, e);
      it.x = Math.round(clamp(p.x + drag.dx, 24, M.VIEW.w - 24));
      it.y = Math.round(clamp(p.y + drag.dy, 24, M.VIEW.h - 24));
      drag.moved = true;
      const g = svg.querySelector(`[data-eq="${drag.id}"]`);
      if (g) g.setAttribute('transform', `translate(${it.x},${it.y})`);
    });
    const end = () => {
      if (!drag) return;
      const moved = drag.moved;
      drag = null;
      if (moved) { save('layout'); repaintBoard(); updateSelBar(); $('#scorebox').innerHTML = '<div class="card__title">カバレッジ診断</div>' + scoreHtml(); }
    };
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);
  }

  /* ---------- 告知 ---------- */
  function mountPromo() {
    const box = $('#post');
    if (box) {
      box.addEventListener('input', () => {
        S.sale.post = box.value;
        queueSave('sale');
        const n = [...box.value].length;
        $('#postcount').textContent = `${n} / 280`;
        $('#postcount').classList.toggle('is-over', n > 280);
        const x = $('#pv-x');
        if (x) x.innerHTML = xCardHtml();
      });
    }
  }

  /* ---------- 券面 ---------- */
  function refreshTicketPreview() {
    const v = venue(), pr = pricing();
    const avail = v.areas.filter((a) => effectiveCap(a.id) > 0);
    const sample = tickets()[tickets().length - 1] || {
      id: 'SAMPLE-TICKET', areaLabel: avail[0] ? avail[0].label : 'ARENA', block: 'A', row: 3, no: 12
    };
    if ($('#pv-ticket')) $('#pv-ticket').innerHTML = ticketHtml(sample, { big: true });
    if ($('#pv-wallet')) $('#pv-wallet').innerHTML = walletHtml();
  }
  function mountTicket() {}

  function issueTickets() {
    if (!S.sale.open) { toast('先に販売を開始してください'); return; }
    const areaId = $('#buy-area').value;
    const qty = Number($('#buy-qty').value);
    const buyer = ($('#buy-name').value || '').trim() || 'GUEST';
    const a = venue().areas.find((x) => x.id === areaId);
    const row = pricing().rows[areaId] || {};
    if (!a) return;
    if (effectiveCap(areaId) < tickets().filter((t) => t.areaId === areaId).length + qty) {
      toast('この席種は残席が足りません');
      return;
    }
    const blocks = { vip: 'VIP', 'arena-front': 'A', 'arena-rear': 'B', floor: 'F', standing: 'ST', 'stand-1f': 'S', 'stand-2f': 'C', balcony: 'BL' };
    const block = blocks[areaId] || 'X';
    const made = [];
    for (let i = 0; i < qty; i++) {
      const n = S.wallet.next++;
      const inArea = tickets().filter((t) => t.areaId === areaId).length + made.filter((m) => m.areaId === areaId).length;
      const t = {
        id: `T${Date.now().toString(36).toUpperCase()}${n}`,
        areaId, areaLabel: a.label, price: Number(row.price) || 0, perk: row.perk || '',
        block, row: 1 + Math.floor((inArea) / 20), no: 1 + (inArea % 20),
        buyer, issuedAt: new Date().toISOString(), admitted: false
      };
      S.wallet.ids.push(t.id);
      TICKETS[t.id] = t;
      made.push(t);
    }
    write('wallet', S.wallet);
    made.forEach((m) => write(`ticket:${m.id}`, m));
    playThud();
    paint();
    toast(`${qty}枚を発券しました。ウォレットを見てください`);
    const pv = $('#pv-wallet');
    if (pv) pv.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  /* ---------- 入場オーバーレイ ---------- */
  const overlay = $('#overlay');
  let entryState = { ticket: null, view: 'ticket' };

  function openEntry(ticketId) {
    const t = tickets().find((x) => x.id === ticketId);
    if (!t) return;
    entryState = { ticket: t, view: 'ticket' };
    renderOverlay();
    overlay.hidden = false;
    document.body.classList.add('is-locked');
  }
  function closeOverlay() {
    overlay.hidden = true;
    overlay.innerHTML = '';
    document.body.classList.remove('is-locked');
    if (STEPS[app.step].id === 'entry' || STEPS[app.step].id === 'ticket') paint();
  }
  function renderOverlay() {
    const t = entryState.ticket;
    const now = new Date();
    const clock = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const g = geo();
    overlay.innerHTML = `<div class="phone">
      <div class="phone__bar">
        <span>${clock}</span>
        <span class="phone__icons"><i class="sig"></i><i class="wifi"></i><i class="bat"></i></span>
      </div>
      <div class="phone__screen">
        ${entryState.view === 'ticket' ? ticketView(t) : entryState.view === 'gate' ? gateView(t) : sceneView(t, g)}
      </div>
      <div class="phone__home"></div>
    </div>`;
    if (entryState.view === 'gate') mountGate();
    if (entryState.view === 'scene') mountScene();
  }

  function ticketView(t) {
    const g = geo();
    const p = S.plan;
    const notes = (p.notes || '').split('\n').filter(Boolean).slice(0, 2).map((n) => `<li>${esc(n.replace(/^・/, ''))}</li>`).join('');
    return `<div class="ev">
      <div class="ev__nav"><button class="ev__back" data-act="close-entry">‹</button><span>WALLET</span><span class="ev__sim">SIM</span></div>
      <div class="ev__bright"><span>☀</span><i></i></div>
      <div class="ev__ticket">${ticketHtml(t, { big: true })}</div>
      <div class="ev__hint">${t.admitted ? '入場済み。もう一度ゲートを通れます。' : '画面を明るくしてゲートへ。'}</div>
      <div class="ev__grid">
        <div><span>GATE</span><b>GATE A</b></div>
        <div><span>AREA</span><b>${esc(t.areaLabel)}</b></div>
        <div><span>PERK</span><b>${esc(t.perk || '—')}</b></div>
        <div><span>ISSUED</span><b>${stampNow(t.issuedAt)}</b></div>
      </div>
      <div class="ev__map">${M.render(g, { uid: 'ev', items: items(), coverage: false, seatArea: t.areaId })}</div>
      ${notes ? `<ul class="ev__notes">${notes}</ul>` : ''}
      <button class="btn btn--primary btn--block ev__cta" data-act="go-gate" data-id="${t.id}">${t.admitted ? 'もう一度入場する' : '入場ゲートへ'}</button>
      ${t.admitted ? '<button class="btn btn--ghost btn--block" data-act="go-scene">会場の景色を見る</button>' : ''}
      <div class="ev__note">この画面はシミュレーターです</div>
    </div>`;
  }

  function gateView(t) {
    return `<div class="gate">
      <div class="gate__top"><button class="ev__back" data-act="close-entry">‹</button><span>GATE A</span><span class="gate__live">LIVE</span></div>
      <div class="gate__inst">${t.admitted ? '入場済み' : 'スタンプを押す / スワイプでもぎる'}</div>
      <div class="gate__pad ${t.admitted ? 'is-done' : ''}" id="gatepad">
        <div class="gate__frame"></div>
        <div class="gate__scan"></div>
        <div class="gate__marker" id="gate-marker"></div>
        ${t.admitted ? stampMarkup({ ...t, stampX: t.stampX != null ? t.stampX : 50, stampY: t.stampY != null ? t.stampY : 50 }, 'gate__stamp') : ''}
        ${t.admitted ? '' : `<div class="gate__tip">押しつける / 横にスワイプ</div>`}
      </div>
      ${t.admitted ? `<div class="gate__done">
          <div class="gate__admitted"><span>ADMITTED</span><i>${stampNow(t.admittedAt)}</i></div>
          <div class="gate__seatline"><span>${esc(t.areaLabel)}</span><b>${esc(seatLabel(t))}</b></div>
          <button class="btn btn--primary btn--block" data-act="go-scene">会場へ入る</button>
        </div>`
        : `<div class="gate__mini">${ticketHtml(t, { big: false })}</div>`}
    </div>`;
  }

  function sceneView(t, g) {
    const arr = items();
    const beams = clamp(count(arr, 'moving') + count(arr, 'truss') + count(arr, 'laser') * 2, 0, 12);
    const hasLed = count(arr, 'led') > 0;
    const subs = count(arr, 'pa-sub');
    const delays = count(arr, 'pa-delay');
    const st = g.stage;
    const seat = g.anchors[t.areaId] || { x: 500, y: 450 };
    return `<div class="scene">
      <div class="scene__nav"><button class="ev__back" data-act="close-entry">‹</button><span>${esc(venue().name)}</span><span class="scene__sim">SIM</span></div>
      <div class="scene__view">
        ${sceneSvg(beams, hasLed)}
        <div class="scene__caption">STAGE VIEW</div>
      </div>
      <div class="scene__info">
        <div class="scene__seat"><span>YOUR SEAT</span><b>${esc(seatLabel(t))}</b><i>${esc(t.areaLabel)}</i></div>
        <div class="scene__chips">
          <span>BGM ${subs >= 2 ? '低音あり' : '低音控えめ'}</span>
          <span>${hasLed ? 'LED 点灯' : 'LED なし'}</span>
          <span>${delays ? '後方まで音が届く' : '後方は音が薄い'}</span>
        </div>
        <p class="scene__note">${sceneNote(t, g)}</p>
        <div class="scene__map">${M.render(g, { uid: 'entry', items: arr, coverage: false, seatArea: t.areaId })}</div>
      </div>
      <button class="btn btn--ghost btn--block" data-act="close-entry">チケットに戻る</button>
    </div>`;
  }

  function sceneNote(t, g) {
    const c = scoreLayout().counts;
    if (t.areaId === 'stand-2f' || t.areaId === 'balcony') {
      return c.delays ? '上の席までディレイの音が届いています。ステージ全体が見渡せる位置。' : '上段はメインSPの音が届きにくい。ディレイがないぶん、少し遠く聞こえます。';
    }
    if (t.areaId === 'vip' || t.areaId === 'arena-front') {
      return c.subs ? 'サブウーファーの低音が床から来ます。モニターの音も近い、いちばん熱い位置。' : 'ステージは近いが、低音が物足りない。';
    }
    return c.foh ? 'FOHの真横。ミックスの基準になる音がそのまま聞こえます。' : 'FOHがないので、スピーカーの音を直接聞く形です。';
  }

  function sceneSvg(beams, hasLed) {
    const colors = ['#FF3D6E', '#4DC3FF', '#FFD166', '#A78BFA', '#5EF2C0'];
    let beamMarkup = '', gradDefs = '';
    for (let i = 0; i < beams; i++) {
      const t = beams === 1 ? 0.5 : i / (beams - 1);
      const x = 80 + t * 840;
      const spread = 44 + (i % 3) * 30;
      const c = colors[i % colors.length];
      const topX = 500 + (t - 0.5) * 220;
      gradDefs += `<linearGradient id="bg${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".55"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient>`;
      beamMarkup += `<polygon class="beam" points="${topX},100 ${x - spread},500 ${x + spread},500" fill="url(#bg${i})" style="animation-delay:${(i * 0.37).toFixed(2)}s"/>`;
    }
    return `<svg class="stageview" viewBox="0 0 1000 560" preserveAspectRatio="xMidYMid slice">
      <defs>
        ${gradDefs}
        <radialGradient id="crowd" cx=".5" cy="0" r=".9">
          <stop offset="0" stop-color="#ff5d8f" stop-opacity=".5"/><stop offset="1" stop-color="#ff5d8f" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="ledg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#5EF2C0"/><stop offset=".5" stop-color="#4DC3FF"/><stop offset="1" stop-color="#A78BFA"/>
        </linearGradient>
        <radialGradient id="floorgh" cx=".5" cy=".5" r=".5">
          <stop offset="0" stop-color="#FF3D6E" stop-opacity=".35"/><stop offset="1" stop-color="#FF3D6E" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="1000" height="560" fill="#08090E"/>
      <g class="trussbar"><rect x="40" y="86" width="920" height="16" rx="4" fill="#2A2E3A"/>
        ${Array.from({ length: 9 }).map((_, i) => `<circle cx="${100 + i * 100}" cy="94" r="8" fill="#3A3F4E"/><circle cx="${100 + i * 100}" cy="94" r="3.4" fill="#FFE9A8"/>`).join('')}
      </g>
      ${beamMarkup}
      <rect x="150" y="150" width="700" height="260" rx="8" fill="#0B0D14" stroke="#242835" stroke-width="3"/>
      ${hasLed ? `<rect x="170" y="170" width="660" height="220" rx="4" fill="url(#ledg)" opacity=".9" class="ledscreen"/>
        <text x="500" y="300" text-anchor="middle" class="ledtitle">${esc((S.plan.title || '').slice(0, 14))}</text>` : `<text x="500" y="300" text-anchor="middle" class="ledoff">STAGE</text>`}
      <ellipse cx="500" cy="470" rx="360" ry="90" fill="url(#floorgh)"/>      <rect x="120" y="410" width="760" height="18" fill="#141821"/>
      <g class="speakers">
        <rect x="70" y="250" width="52" height="170" rx="4" fill="#1B1F2A" stroke="#2C3140"/>
        <rect x="878" y="250" width="52" height="170" rx="4" fill="#1B1F2A" stroke="#2C3140"/>
        ${Array.from({ length: 5 }).map((_, i) => `<rect x="76" y="${258 + i * 32}" width="40" height="24" rx="2" fill="#242936"/><rect x="884" y="${258 + i * 32}" width="40" height="24" rx="2" fill="#242936"/>`).join('')}
      </g>
      <g class="crowd">${crowdMarkup()}</g>
      <ellipse cx="500" cy="470" rx="420" ry="60" fill="url(#crowd)"/>
    </svg>`;
  }
  function crowdMarkup() {
    let out = '';
    for (let row = 0; row < 3; row++) {
      const y = 440 + row * 26;
      for (let i = 0; i < 26; i++) {
        const x = 24 + i * 38 + (row % 2) * 14;
        const h = 32 + ((i * 7 + row * 5) % 12);
        out += `<g class="head" style="animation-delay:${((i % 7) * 0.13).toFixed(2)}s"><circle cx="${x}" cy="${y - h}" r="11" fill="#05060A"/><rect x="${x - 13}" y="${y - h + 8}" width="26" height="${h + 90}" rx="12" fill="#05060A"/></g>`;
      }
    }
    return out;
  }

  function mountGate() {
    const pad = $('#gatepad');
    if (!pad) return;
    let start = null;
    const t = entryState.ticket;
    const pos = (e) => {
      const r = pad.getBoundingClientRect();
      return { x: clamp(((e.clientX - r.left) / r.width) * 100, 4, 96), y: clamp(((e.clientY - r.top) / r.height) * 100, 4, 96) };
    };
    const admit = (e, how) => {
      if (t.admitted) return;
      const p = pos(e);
      const marker = $('#gate-marker');
      if (marker) { marker.style.left = p.x + '%'; marker.style.top = p.y + '%'; marker.classList.add('is-hit'); }
      t.admitted = true;
      t.admittedAt = new Date().toISOString();
      t.stampX = Math.round(p.x);
      t.stampY = Math.round(p.y);
      t.stampRot = (Math.random() * 16 - 8).toFixed(1);
      t.how = how;
      saveTicket(t);
      playThud();
      pad.classList.add('is-flash');
      setTimeout(() => { renderOverlay(); }, 520);
    };
    pad.addEventListener('pointerdown', (e) => {
      if (t.admitted) return;
      const p = pos(e);
      start = { x: p.x, y: p.y, t: Date.now() };
      pad.classList.add('is-press');
      const marker = $('#gate-marker');
      if (marker) { marker.style.left = p.x + '%'; marker.style.top = p.y + '%'; }
      pad.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    pad.addEventListener('pointermove', (e) => {
      if (!start) return;
      const p = pos(e);
      if (Math.hypot(p.x - start.x, p.y - start.y) > 14) { admit(e, 'swipe'); start = null; }
    });
    pad.addEventListener('pointerup', (e) => {
      if (!start) return;
      admit(e, Date.now() - start.t > 220 ? 'stamp' : 'tap');
      start = null;
      pad.classList.remove('is-press');
    });
    pad.addEventListener('pointerleave', () => { start = null; pad.classList.remove('is-press'); });
  }

  function mountScene() {
    // アニメーションはCSS。何もしないが、以後の拡張点。
  }

  /* ---------- 全体操作 ---------- */
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    const id = el.dataset.id;
    switch (act) {
      case 'goto': goto(Number(el.dataset.step)); break;
      case 'preset': {
        const pr = D.PRESETS.find((x) => x.id === id);
        if (!pr) break;
        S.plan = { ...pr.plan };
        S.venue = { id: pr.venue, stage: pr.stage };
        S.design = { ...pr.design };
        S.presetId = pr.id;
        S.pricing = null; delete S.pricing;
        S.layout = { items: null, selected: null, coverage: true };
        S.sale = { open: false, post: '' };
        ['plan', 'venue', 'design', 'layout', 'sale', 'presetId'].forEach((k) => save(k));
        try { localStorage.removeItem(KEY + 'pricing'); } catch (err) {}
        paint();
        toast('プリセットを読み込みました');
        break;
      }
      case 'venue': {
        if (S.venue.id === id) break;
        S.venue = { id, stage: S.venue.stage };
        S.pricing = null; try { localStorage.removeItem(KEY + 'pricing'); } catch (err) {}
        S.layout = { items: null, selected: null, coverage: true };
        save('venue'); save('layout');
        paint();
        toast('会場を変更しました。配置と価格をリセットしました');
        break;
      }
      case 'stage': {
        if (S.venue.stage === id) break;
        S.venue.stage = id;
        S.layout = { items: null, selected: null, coverage: true };
        save('venue'); save('layout');
        paint();
        toast('ステージ形態を変更しました');
        break;
      }
      case 'toggle-area': {
        const h = S.layout.hidden || {};
        if (h[id]) delete h[id]; else h[id] = true;
        S.layout.hidden = h;
        save('layout');
        paint();
        toast(h[id] ? 'エリアを閉鎖しました' : 'エリアを解放しました');
        break;
      }
      case 'add-eq': {
        const arr = materializeItems();
        const g = geo();
        const st = g.stage;
        const c = M.centerOf(st);
        const kind = el.dataset.kind;
        const base = kind === 'led' ? { x: c.x, y: st.y + st.h / 2 }
          : kind === 'truss' ? { x: c.x, y: Math.max(24, st.y - 16) }
            : kind === 'pa-delay' ? { x: 500, y: 500 }
              : kind === 'pa-foh' ? { x: 500, y: clamp(st.y + st.h + 220, 320, 600) }
                : { x: c.x + (Math.random() * 120 - 60), y: st.y + st.h + 40 };
        const item = { id: `e-${Date.now().toString(36)}`, kind, x: Math.round(base.x), y: Math.round(base.y), on: true };
        arr.push(item);
        S.layout.items = arr;
        S.layout.selected = item.id;
        save('layout');
        paint();
        toast(`${D.EQ[kind].name}を追加しました`);
        break;
      }
      case 'select-eq': selectEq(id); break;
      case 'toggle-eq': {
        const it = items().find((i) => i.id === id);
        if (!it) break;
        it.on = it.on === false;
        save('layout');
        const g = document.querySelector(`[data-eq="${id}"]`);
        if (g) g.classList.toggle('is-off', it.on === false);
        const row = document.querySelector(`.eqrow[data-id="${id}"] .mini`);
        if (row) row.textContent = it.on === false ? 'OFF' : 'ON';
        updateSelBar();
        $('#scorebox').innerHTML = '<div class="card__title">カバレッジ診断</div>' + scoreHtml();
        break;
      }
      case 'del-eq': {
        const arr = materializeItems();
        S.layout.items = arr.filter((i) => i.id !== id);
        S.layout.selected = null;
        save('layout');
        paint();
        break;
      }
      case 'toggle-cov':
        S.layout.coverage = S.layout.coverage === false;
        save('layout');
        repaintBoard();
        el.textContent = `カバレッジ ${S.layout.coverage !== false ? 'ON' : 'OFF'}`;
        break;
      case 'sale-start':
        S.sale.open = true;
        S.sale.post = S.sale.post || buildPostText();
        save('sale');
        paint();
        toast('販売を開始しました');
        break;
      case 'sale-stop':
        S.sale.open = false; save('sale'); paint();
        toast('販売を停止しました');
        break;
      case 'regen-post':
        S.sale.post = buildPostText(); save('sale');
        paint();
        toast('最新の内容で作り直しました');
        break;
      case 'copy-post': {
        const text = $('#post') ? $('#post').value : S.sale.post;
        const done = () => toast('告知文をコピーしました');
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(done).catch(() => {
            const ta = $('#post'); if (ta) ta.select();
            toast('コピーできない環境です。選択しました');
          });
        } else {
          const ta = $('#post'); if (ta) ta.select();
          toast('選択しました（コピーは端末のメニューから）');
        }
        break;
      }
      case 'theme':
        S.design.theme = el.dataset.color; save('design'); paint(); break;
      case 'pattern': S.design.pattern = id; save('design'); refreshTicketPreview(); paint(); break;
      case 'font': S.design.font = id; save('design'); paint(); break;
      case 'seatstyle': S.design.seat = id; save('design'); paint(); break;
      case 'holo': S.design.holo = !S.design.holo; save('design'); paint(); break;
      case 'issue': issueTickets(); break;
      case 'open-entry': openEntry(id); break;
      case 'close-entry': closeOverlay(); break;
      case 'go-gate': entryState.view = 'gate'; renderOverlay(); break;
      case 'go-scene': entryState.view = 'scene'; renderOverlay(); break;
      case 'reset': resetAll(); break;
      default: break;
    }
  });

  /* オーバーレイ内のクリック（イベント委譲は body 全体で効くが、念のため） */
  function resetAll() {
    confirmDialog('はじめから作り直す', '保存された公演・配置・チケットをすべて消して、初期状態に戻します。元には戻せません。', '消して作り直す').then((ok) => {
      if (!ok) return;
      Object.keys(localStorage).filter((k) => k.startsWith(KEY)).forEach((k) => { try { localStorage.removeItem(k); } catch (e) {} });
      location.reload();
    });
  }

  function confirmDialog(title, body, okLabel) {
    return new Promise((resolve) => {
      const wrap = document.createElement('div');
      wrap.className = 'dialog';
      wrap.innerHTML = `<div class="dialog__box">
        <b>${esc(title)}</b><p>${esc(body)}</p>
        <div class="dialog__acts"><button class="btn btn--ghost" data-no>やめる</button><button class="btn btn--primary" data-yes>${esc(okLabel)}</button></div>
      </div>`;
      document.body.appendChild(wrap);
      wrap.addEventListener('click', (e) => {
        if (e.target.closest('[data-yes]')) { wrap.remove(); resolve(true); }
        else if (e.target.closest('[data-no]') || e.target === wrap) { wrap.remove(); resolve(false); }
      });
    });
  }

  /* ---------- 初期化 ---------- */
  function init() {
    $('#btn-prev').addEventListener('click', () => goto(app.step - 1));
    $('#btn-next').addEventListener('click', () => goto(app.step === STEPS.length - 1 ? 0 : app.step + 1));
    const reset = $('#btn-reset');
    if (reset) reset.addEventListener('click', resetAll);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !overlay.hidden) closeOverlay(); });
    paint();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
