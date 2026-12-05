/* 偽電子チケットシミュレーター ── 会場・プリセット・設備データ
   ※ すべて遊び用のシミュレーション。実在プレイガイドの商標・ロゴは使わない。 */

window.TS_DATA = (() => {
  const VENUES = [
    {
      id: 'tokyo-dome', name: '東京ドーム', city: '東京・文京区', shape: 'dome',
      typeLabel: 'ドーム', cap: 55000, arts: 'BIG EGG',
      specs: '屋根付き球場 / コンサート最大55,000人',
      quirk: '天井が高く残響が長い。2F後方まで音を届かせるにはディレイSPが必須。',
      areas: [
        { id: 'vip',          label: 'VIPシート',       cap: 1000,  price: 25000, perk: '限定ラミネートパス / 専用入場口' },
        { id: 'arena-front',  label: 'アリーナ前方',     cap: 7000,  price: 15000, perk: '最速入場' },
        { id: 'arena-rear',   label: 'アリーナ後方',     cap: 5000,  price: 13000, perk: '—' },
        { id: 'stand-1f',     label: 'スタンドS（1F）', cap: 20000, price: 10500, perk: '—' },
        { id: 'stand-2f',     label: 'スタンドA（2F）', cap: 22000, price: 8500,  perk: '—' }
      ]
    },
    {
      id: 'kyocera-dome', name: '京セラドーム大阪', city: '大阪・西区', shape: 'dome',
      typeLabel: 'ドーム', cap: 36000, arts: 'OSAKA DOME',
      specs: '屋根付き球場 / コンサート最大36,000人',
      quirk: 'ドームの中では比較的タイト。ステージ側のスタンドが近く、音が返りやすい。',
      areas: [
        { id: 'vip',          label: 'VIPシート',       cap: 800,  price: 23000, perk: '限定パス / 専用入場口' },
        { id: 'arena-front',  label: 'アリーナ前方',     cap: 5000, price: 14000, perk: '最速入場' },
        { id: 'arena-rear',   label: 'アリーナ後方',     cap: 4200, price: 12000, perk: '—' },
        { id: 'stand-1f',     label: 'スタンドS（1F）', cap: 13000, price: 10000, perk: '—' },
        { id: 'stand-2f',     label: 'スタンドA（2F）', cap: 13000, price: 8000,  perk: '—' }
      ]
    },
    {
      id: 'saitama-sa', name: 'さいたまスーパーアリーナ', city: '埼玉・さいたま市', shape: 'arena',
      typeLabel: 'アリーナ', cap: 37000, arts: 'SSA',
      specs: 'スタジアムモード 37,000人 / アリーナモード 22,500人',
      quirk: '横に長い箱。ステージ正面の距離があり、センターステージとの相性がいい。',
      areas: [
        { id: 'vip',          label: 'VIPシート',       cap: 1000, price: 22000, perk: '限定パス / 専用ラウンジ' },
        { id: 'arena-front',  label: 'アリーナ前方',     cap: 6000, price: 14000, perk: '最速入場' },
        { id: 'arena-rear',   label: 'アリーナ後方',     cap: 5000, price: 12000, perk: '—' },
        { id: 'stand-1f',     label: 'スタンドS（1F）', cap: 13000, price: 9500,  perk: '—' },
        { id: 'stand-2f',     label: 'スタンドA（2F）', cap: 12000, price: 8000,  perk: '—' }
      ]
    },
    {
      id: 'yokohama-arena', name: '横浜アリーナ', city: '神奈川・横浜市', shape: 'arena',
      typeLabel: 'アリーナ', cap: 17000, arts: 'YOKOHAMA ARENA',
      specs: '最大17,000人 / 可動式客席',
      quirk: '客席の傾斜がゆるく、フラットな音場。低域の抜けがいい。',
      areas: [
        { id: 'vip',          label: 'VIPシート',       cap: 600,  price: 20000, perk: '限定パス' },
        { id: 'arena-front',  label: 'アリーナ前方',     cap: 3000, price: 13500, perk: '最速入場' },
        { id: 'arena-rear',   label: 'アリーナ後方',     cap: 2400, price: 11500, perk: '—' },
        { id: 'stand-1f',     label: 'スタンドS（1F）', cap: 5500, price: 9000,  perk: '—' },
        { id: 'stand-2f',     label: 'スタンドA（2F）', cap: 5500, price: 7500,  perk: '—' }
      ]
    },
    {
      id: 'budokan', name: '日本武道館', city: '東京・千代田区', shape: 'octagon',
      typeLabel: 'ホール（八角形）', cap: 14471, arts: 'BUDOKAN',
      specs: '最大14,471人 / 八角形の客席',
      quirk: '八角形の壁が音を反射する。ドラムの音が客席に回り込みやすい。',
      areas: [
        { id: 'vip',          label: 'VIPシート',       cap: 500,  price: 18000, perk: '限定パス / 正面最前列' },
        { id: 'arena-front',  label: 'アリーナ前方',     cap: 2500, price: 13000, perk: '最速入場' },
        { id: 'arena-rear',   label: 'アリーナ後方',     cap: 2000, price: 11000, perk: '—' },
        { id: 'stand-1f',     label: 'スタンドS（1F）', cap: 4800, price: 8500,  perk: '—' },
        { id: 'stand-2f',     label: 'スタンドA（2F）', cap: 4671, price: 7000,  perk: '—' }
      ]
    },
    {
      id: 'osaka-johall', name: '大阪城ホール', city: '大阪・中央区', shape: 'hall',
      typeLabel: 'ホール', cap: 16000, arts: 'JOHALL',
      specs: '最大16,000人 / アリーナ10,000人',
      quirk: '間口の広いホール。上手・下手のスタンドがステージに近い。',
      areas: [
        { id: 'vip',          label: 'VIPシート',       cap: 600,  price: 15000, perk: '限定パス' },
        { id: 'floor',        label: 'アリーナ席',       cap: 5400, price: 9500,  perk: '—' },
        { id: 'stand-1f',     label: 'スタンドS（1F）', cap: 6000, price: 7500,  perk: '—' },
        { id: 'stand-2f',     label: 'スタンドA（2F）', cap: 4000, price: 5500,  perk: '—' }
      ]
    },
    {
      id: 'tokyo-garden', name: '東京ガーデンシアター', city: '東京・江東区', shape: 'hall',
      typeLabel: 'ホール', cap: 8000, arts: 'GARDEN',
      specs: '最大8,000人 / 3層構造',
      quirk: 'バルコニー席が近く、どの席でもステージが視界に入る。',
      areas: [
        { id: 'vip',          label: 'VIPシート',       cap: 400,  price: 15000, perk: '限定パス' },
        { id: 'floor',        label: 'アリーナ席',       cap: 2600, price: 9000,  perk: '—' },
        { id: 'stand-1f',     label: 'スタンドS（1F）', cap: 3000, price: 7000,  perk: '—' },
        { id: 'stand-2f',     label: 'スタンドA（2F）', cap: 2000, price: 5500,  perk: '—' }
      ]
    },
    {
      id: 'zepp-divercity', name: 'Zepp DiverCity (TOKYO)', city: '東京・江東区', shape: 'livehouse',
      typeLabel: 'ライブハウス', cap: 2473, arts: 'ZEPP',
      specs: 'スタンディング 2,473人 / 2Fバルコニーあり',
      quirk: '天井が低く音圧重視。サブウーファーの量で体感がまるで変わる。',
      areas: [
        { id: 'vip',          label: 'VIPスタンディング', cap: 200,  price: 8000, perk: '前方確保 / 優先入場' },
        { id: 'standing',     label: 'スタンディング',     cap: 2000, price: 5500, perk: 'ドリンク代別' },
        { id: 'balcony',      label: '2Fバルコニー',       cap: 273,  price: 6500, perk: '—' }
      ]
    },
    {
      id: 'toyosu-pit', name: '豊洲PIT', city: '東京・江東区', shape: 'livehouse',
      typeLabel: 'ライブハウス', cap: 3103, arts: 'PIT',
      specs: 'スタンディング 3,103人 / 平土間',
      quirk: '平土間が広く奥行きがある。後方まで音を届けるにはディレイが必要。',
      areas: [
        { id: 'vip',          label: 'VIPスタンディング', cap: 250,  price: 8500, perk: '前方確保 / 優先入場' },
        { id: 'standing',     label: 'スタンディング',     cap: 2553, price: 5800, perk: 'ドリンク代別' },
        { id: 'balcony',      label: '2Fバルコニー',       cap: 300,  price: 6800, perk: '—' }
      ]
    },
    {
      id: 'zepp-nagoya', name: 'Zepp Nagoya', city: '愛知・名古屋市', shape: 'livehouse',
      typeLabel: 'ライブハウス', cap: 1792, arts: 'ZEPP',
      specs: 'スタンディング 1,792人',
      quirk: '正方形に近い箱。どこにいてもステージが近い。',
      areas: [
        { id: 'vip',          label: 'VIPスタンディング', cap: 150,  price: 7500, perk: '前方確保 / 優先入場' },
        { id: 'standing',     label: 'スタンディング',     cap: 1442, price: 5000, perk: 'ドリンク代別' },
        { id: 'balcony',      label: '2Fバルコニー',       cap: 200,  price: 6000, perk: '—' }
      ]
    },
    {
      id: 'liquidroom', name: '恵比寿LIQUIDROOM', city: '東京・渋谷区', shape: 'livehouse',
      typeLabel: 'ライブハウス', cap: 900, arts: 'LIQUIDROOM',
      specs: 'スタンディング 900人',
      quirk: '天井が低く反射が少ない。生ドラムがそのまま届く距離感。',
      areas: [
        { id: 'vip',          label: 'VIPスタンディング', cap: 80,   price: 6500, perk: '前方確保 / 優先入場' },
        { id: 'standing',     label: 'スタンディング',     cap: 720,  price: 4500, perk: 'ドリンク代別' },
        { id: 'balcony',      label: '2Fバルコニー',       cap: 100,  price: 5500, perk: '—' }
      ]
    },
    {
      id: 'wwwx', name: '渋谷WWW X', city: '東京・渋谷区', shape: 'livehouse',
      typeLabel: 'ライブハウス', cap: 500, arts: 'WWW X',
      specs: 'スタンディング 500人',
      quirk: '小さな箱。PAは2本で十分だが、低域の処理がすべてを決める。',
      areas: [
        { id: 'vip',          label: 'VIPスタンディング', cap: 50,  price: 6000, perk: '前方確保' },
        { id: 'standing',     label: 'スタンディング',     cap: 450, price: 4000, perk: 'ドリンク代別' }
      ]
    }
  ];

  /* 席種アイコンの色分け（マップ・凡例共通） */
  const AREA_TONE = {
    'vip': 'gold',
    'arena-front': 'hot',
    'arena-rear': 'warm',
    'floor': 'neutral',
    'standing': 'neutral',
    'stand-1f': 'cool',
    'stand-2f': 'deep',
    'balcony': 'mint'
  };

  const EQ = {
    'pa-main':   { name: 'メインSP（ラインアレイ）', group: 'pa',    short: 'MAIN',  desc: 'ステージ左右の主スピーカー。前方をカバー。' },
    'pa-sub':    { name: 'サブウーファー',           group: 'pa',    short: 'SUB',   desc: '低域担当。床に置くと胸に来る。' },
    'pa-delay':  { name: 'ディレイSP',               group: 'pa',    short: 'DELAY', desc: '客席後方から時間差で鳴らす。遠い席を救う。' },
    'pa-foh':    { name: 'FOH音響卓',                group: 'pa',    short: 'FOH',   desc: '客席後方のミックス位置。ここが音の基準。' },
    'pa-monitor':{ name: 'モニター卓',               group: 'pa',    short: 'MON',   desc: 'ステージ上の演者へ返す音。' },
    'truss':     { name: 'トラス',                   group: 'light', short: 'TRUSS', desc: '照明を吊るす骨組み。本数で表現の幅が変わる。' },
    'moving':    { name: 'ムービングライト',         group: 'light', short: 'MOVING',desc: '動く灯体。ビームで空間を切る。' },
    'pinspot':   { name: 'ピンスポット',             group: 'light', short: 'PIN',   desc: '一点を絞る。演者やセンターを浮かび上がらせる。' },
    'laser':     { name: 'レーザー',                 group: 'light', short: 'LASER', desc: '客席へ扇状に放つ。暗転で映える。' },
    'led':       { name: 'LEDビジョン',              group: 'light', short: 'LED',   desc: 'ステージ背面の映像。照明と同じくらい強い。' }
  };

  const PATTERNS = [
    { id: 'grid',    name: 'グリッド' },
    { id: 'rays',    name: 'レイ' },
    { id: 'waves',   name: 'ウェーブ' },
    { id: 'halftone',name: 'ハーフトーン' },
    { id: 'none',    name: 'なし' }
  ];

  const TICKET_FONTS = [
    { id: 'black',  name: '極太ゴシック' },
    { id: 'gothic', name: 'ゴシック' },
    { id: 'serif',  name: '明朝' },
    { id: 'mono',   name: '等幅' }
  ];

  const SEAT_STYLES = [
    { id: 'blockrow', name: 'ブロック / 列 / 番' },
    { id: 'entry',    name: '整理番号' },
    { id: 'simple',   name: '席種のみ' }
  ];

  const THEMES = [
    { id: 'crimson', color: '#E51245' },
    { id: 'violet',  color: '#6C4BFF' },
    { id: 'teal',    color: '#00B3A4' },
    { id: 'amber',   color: '#FF8A00' },
    { id: 'ink',     color: '#1B1E27' },
    { id: 'pink',    color: '#FF4D9D' }
  ];

  const STAGES = [
    { id: 'end',    name: 'エンドステージ', short: 'END',    desc: '正面にステージ。王道の配置。' },
    { id: 'runway', name: '花道付き',       short: 'RUNWAY', desc: 'ステージから客席へ花道を伸ばす。' },
    { id: 'center', name: 'センターステージ', short: 'CENTER', desc: '客席の中央にステージ。360度を意識したPAが必要。' }
  ];

  const PRESETS = [
    {
      id: 'rock-fes',
      label: 'ロックフェス風',
      tag: 'DOME / 2DAYS',
      plan: {
        title: 'BLAZE FEST 2026', artist: 'BLAZE FESTIVAL', tour: '2DAYS / DAY 1',
        date: '2026-08-15', open: '14:00', start: '16:00',
        desc: '今年で5回目。日本のロックシーンを代表する面々が東京ドームに集結する2デイズ。最後は全員で一曲だけ歌う。',
        notes: '・未就学児入場不可\n・傘の使用不可（カッパ可）\n・録音・録画・撮影は一切禁止\n・再入場不可'
      },
      venue: 'tokyo-dome', stage: 'runway',
      design: { theme: '#E51245', pattern: 'halftone', holo: false, font: 'black', seat: 'blockrow', stamp: 'ADMITTED' }
    },
    {
      id: 'club-edm',
      label: 'クラブ / EDM風',
      tag: 'LIVEHOUSE / NIGHT',
      plan: {
        title: 'NEON PULSE', artist: 'DJ AKARI / KAI / MIRAI', tour: 'CLUB NIGHT VOL.12',
        date: '2026-12-19', open: '22:00', start: '23:00',
        desc: '真夜中に開く、光と低音の部屋。3人のDJがフロアを交互に支配する6時間。',
        notes: '・20歳未満入場不可（要身分証）\n・オールスタンディング\n・再入場可（リストバンド再提示）'
      },
      venue: 'zepp-divercity', stage: 'end',
      design: { theme: '#00B3A4', pattern: 'rays', holo: true, font: 'mono', seat: 'entry', stamp: 'ADMITTED' }
    },
    {
      id: 'arena-tour',
      label: 'アリーナツアー風',
      tag: 'ARENA / TOUR',
      plan: {
        title: 'ORBIT', artist: 'ASTERISM', tour: 'TOUR 2027 "ORBIT"',
        date: '2027-02-20', open: '17:00', start: '18:00',
        desc: 'ニューアルバム『ORBIT』を携えた全国ツアー。360度に広がるステージセットと、軌道を描くレーザー。',
        notes: '・全席指定\n・未就学児入場不可\n・公演中の撮影は禁止（終演後の撮影は可）\n・車椅子席は別途お問い合わせください'
      },
      venue: 'saitama-sa', stage: 'center',
      design: { theme: '#6C4BFF', pattern: 'grid', holo: true, font: 'gothic', seat: 'blockrow', stamp: 'ADMITTED' }
    },
    {
      id: 'livehouse',
      label: 'ライブハウス自主企画風',
      tag: 'LIVEHOUSE / ONE-MAN',
      plan: {
        title: 'ワンマンライブ「灯」', artist: 'the paper lanterns', tour: 'レコ発ワンマン',
        date: '2027-01-23', open: '18:00', start: '19:00',
        desc: '3枚目のEP『灯』を引っ提げた、年内最後のワンマン。暗い箱で、灯りだけを頼りに。',
        notes: '・オールスタンディング（ドリンク代別）\n・整理番号順入場\n・再入場不可'
      },
      venue: 'liquidroom', stage: 'end',
      design: { theme: '#FF8A00', pattern: 'waves', holo: false, font: 'serif', seat: 'entry', stamp: 'ADMITTED' }
    }
  ];

  return { VENUES, AREA_TONE, EQ, PATTERNS, TICKET_FONTS, SEAT_STYLES, THEMES, STAGES, PRESETS };
})();
