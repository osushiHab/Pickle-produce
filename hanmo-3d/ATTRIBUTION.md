# 謝辞・データ出典（ATTRIBUTION）

## 漢字データ `kanji-data.json`
- **漢字の配当学年（1,026字）**: 文部科学省「小学校学習指導要領」別表 学年別漢字配当表（1年80 / 2年160 / 3年200 / 4年202 / 5年193 / 6年191）。
- **音読み・訓読み・画数・部首**: スクールコンパス「学年別漢字配当表 1026字のデータ（JSON・CSV）」
  https://eleschool-compass.com/contents/kanji/kanji-data.php （2026-09-02 版を利用。再配布時の出典表示に基づく記載）。
- **意味（小学生向けの短い日本語の意味）**: 当アプリ用に独自に編集。
- 読みの表記は辞書・教科書により範囲が異なる場合があります。

## 3D・シェーダー
- すべて本アプリの独自実装（プロシージャルテクスチャ・GLSL）。参考サイト `https://hanmo.oooo.so/` の
  アセット・コード・画像は使用していません。
- **Three.js r187（npm `three@0.187.0`）** — MIT License, Copyright © 2010-2026 three.js authors.
  `vendor/three.module.js` / `vendor/three.core.js` を同梱（未改変）。
