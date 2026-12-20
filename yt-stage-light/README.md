# YT STAGE LIGHT — AI Lighting Director × Three.js

YouTube の URL（公式 IFrame Player API）と Three.js の 3D ライブステージ照明をリアルタイム同期し、
**楽曲特徴量 → 自前の軽量ニューラルモデル（MLP）→ ステージ形状・照明リグ・LED画面形状・配色・タイムライン**
までを自動設計する、単体静的 Web アプリ（ビルド不要・GitHub Pages 公開可能）です。

> デモモード（内部時計）を標準搭載。ページを開いた瞬間に、初期プロンプト
> 「華やかで疾走感のあるブラス＆ストリングス系ポップ・メジャーデビュー曲（星街すいせい×TAKU INOUE系）」
> から AI が推論した **ARENA / CURVED WIDE / 16ヘッド・52レーザー / 華やか vivid カラー / Double-Time** のショーが動き出します。

---

## 1. クイックスタート

ビルド不要の静的ファイル構成です（ESM + importmap）。

```bash
cd work/yt-stage-light
python3 -m http.server 8080
# ブラウザで http://localhost:8080/ を開く
```

- Three.js は `index.html` の importmap で **`https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js`** を読み込みます。
  CDN に到達できない環境では、`app.js` が自動的に **`./vendor/three.module.js`（同一 0.187.0 のローカル同梱コピー）** にフォールバックします。
- 外部ビルドツール・バンドラ・サーバー処理・外部ライブラリは不要です（Python は MLP 学習スクリプトのみで使用、アプリ実行は純粋なクライアント JS）。

### 採用 Three.js バージョン（実確認済み）

| 項目 | 値 |
|---|---|
| 最新安定版（確認日 2026-12-20 UTC） | **three@0.187.0**（npm registry `three/latest` および jsDelivr `package.json` で確認） |
| CDN | `https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js` |
| 同梱フォールバック | `vendor/three.module.js` (658,900 B, SHA-256 `104f56145899722094556490d787aae0617cc2fc3382f31df02d724ea1aee341`) / `vendor/three.core.js` (1,474,799 B, SHA-256 `613e370f76638fdef83926642bf256dc9615684922de1ce1f63a8583e5d78578`) |
| ランタイム確認 | Playwright 上で `THREE.REVISION === '187'`、`threeSource === 'cdn'` を確認 |

---

## 2. サンプル曲（YouTube）と公式ピアプロ音源

- **デフォルトのサンプル YouTube URL**
  `https://youtu.be/vPuFd6XJcM4?si=3sG1y4XB0JAKHI26`（動画ID `vPuFd6XJcM4`）
- **楽曲**：だって僕は / 星街すいせい (official)（4:01）
  作曲・ギター・ベース：TAKU INOUE ／ 編曲：TAKU INOUE & Hironao Nagayama ／ ドラム：BOBO ／ フルート・ストリングス・ホーン隊
- **公式ピアプロ インスト音源**：https://piapro.jp/t/m4r_
  （概要欄に「商業利用を除き、ご自由にお使いください。」と明記）
- パネルの YOUTUBE SYNC 欄に上記クレジット・公式ピアプロへのリンク・以下の案内を常時表示しています：
  > **ピアプロからDLしたMP3/WAVをドロップすると、YouTubeと同時再生ではなく本物の波形FFT解析で照明を動かせます。**
- 初期 AI 解析プロンプトは「華やかで疾走感のあるブラス＆ストリングス系ポップ・メジャーデビュー曲（星街すいせい×TAKU INOUE系）」。
  このプロンプトでは AI モデルが **STAGE: ARENA（確信度96%）/ SCREEN: CURVED WIDE（87%）/ GROOVE: Double-Time / ムービングヘッド16基 / レーザー52本 / H≈347° S≈99% / 紅×シアン×ゴールド×ヴァイオレットの華やか配色** を推論します。
- 借用・利用規約は各公式配布元に従ってください（本アプリは YouTube 公式 IFrame 埋め込みのみを使用し、動画・音源のダウンロードや DRM 回避は一切行いません）。

---

## 3. 主な機能

### 3.1 YouTube 同期プレイヤー（公式 IFrame Player API のみ）

- 対応 URL 5形式：`watch?v=` / `youtu.be/` / `shorts/` / `live/` / `embed/`（`m.youtube.com`・プロトコル省略も可）。
  11文字の動画IDを抽出し、不正 URL・プレイリスト・チャンネル URL は日本語エラー表示（`#ytError` / `aria-invalid`）。
- 右下に開閉できるコンパクトな公式 YouTube 埋め込みドック（`#ytDock`、折りたたみでヘッダーのみ）。
- **同期方式（正直な仕様）**：クロスオリジン制約のため、YouTube 埋め込みからは音声波形・FFT を取得できません。
  そのため次の組み合わせでリアルタイム同期します：
  - `player.getCurrentTime()` による再生位置追従（毎フレーム）
  - `onStateChange`（再生 / 一時停止 / バッファ / 終了 / キュー）と `onError` の状態同期＆日本語エラー表示
  - BPM（手動・タップテンポ・AI初期値）から算出する拍クロック
  - AI 演出タイムライン（セクション構成）— 動画尺 `getDuration()` に合わせてセクション境界を比例再計算
- 再生終了時は先頭へシークしてリピート再生。埋め込み不可動画（エラー 100/101/150 など）はメッセージ表示のうえ **デモモードへ自動フォールバック**。
- **制約**：セクション区間（Intro/Verse/Build/Drop/…）は BPM と尺に基づく推定であり、実際のサビ位置と一致しない場合があります。
  BPM 調整・タップテンポ・グルーヴ・展開の即時切替・JSON 読み込みで手動補正できます。

### 3.2 3D ライブステージ（Three.js）

- 光沢ステージ床（カスタムシェーダー：グリッド・ムービングヘッドのライトプール・LED反射・木質劇場床・ネオングリッド対応）
- トラス構造（InstancedMesh）：天井リグ／サイドタワー／曲線アーチ／ドームリブ／サイバーフレーム
- **ムービングヘッド（最大16基）**：カスタム加算ブレンドのボリューメトリック・コーン（内外2層シェーダー）＋レンズグロー＋床プール
- **レーザー**：加算ブレンドの LineSegments によるファン／クロス／遠距離ファン／幾何学（サイバー回転平面ファン）／ソフト（劇場）。本数は AI が 0〜96本で推論
- **ストロボ／ブラインダーバンク**：ベジェ／ビルド加速／16分スタッター＋ライブトリガー
- **背面 LED 大画面**：手続き型 CanvasTexture（波形・スペクトラムバー・グリッド・パルスリング・セクション名・テーマ・BPM・進捗）を毎フレーム更新
- **客席ペンライト**：InstancedMesh（PC 700本／スマホ 420本、劇場は減数）。ウェーブ／スウィング／ジャンプ／ハート／フェード、拍同期の色ウェーブ
- **カメラ**：`AUTO (Auto Director)` / `ARENA` / `FRONT (Front Row)` / `CRANE` / `DRONE (Drone Orbit)`。
  高エネルギー区間では 4 小節ごとに自動カット、ビルドでクレーンへ寄る等の演出。カメラ自動切替 ON/OFF トグルあり。
- 霧（`FogExp2`：AI が濃度 0.004〜0.022 を推論）、ダストパーティクル、LED ハロー、ライトグロー等による軽量ブルーム風表現
- **ソフトウェア GL 自動調整**：SwiftShader 等を検出した場合は内部解像度を 0.8 倍にして安定描画（実 GPU ではフル解像度）。
- **WebGL コンテキストロスト対策**：`webglcontextlost/restored` を処理し、消失中は描画を一時停止、復旧時にテクスチャ再アップロードで描画再開（テストで復旧確認済み）。

### 3.3 5種類のステージ＆機材リグ（`stage.buildStageRig(presetId, options)` で動的再構築）

| preset | 日本語 | 構成の特徴 | デフォルト LED |
|---|---|---|---|
| `arena` | ドーム/アリーナ | 曲線オーバーヘッドトラス＋ドームリブ、中央花道＆円形スラスト、大型LED、ムービングヘッド最大16基、ペンライト客席 | `curved_wide` |
| `club` | ライブハウス/クラブ | 天井低め（8.5〜10.6m）、サイドタワー密配置、DJブース、ストロボ＆ブラインダー強化、近距離フロア | `triptych` |
| `festival` | 野外フェス | ワイドパラボラアーチトラス、遠距離レーザーファン、スモーク、星空グラデーション夜空 | `arch_wings` |
| `theater` | アコースティック/劇場 | 温色フレネルスポット（ワイドソフトコーン）、吊り下げアンビエント球、深紅ベルベット幕＋木質プロセニアム、レーザー控えめ | `framed_proscenium` |
| `cyber` | サイバーキューブ | 多重発光 LED フレーム、ネオングリッド床、回転ワイヤーフレーム、幾何学レーザー、シャープビーム | `ring_halo` |

- `_disposeRig()` が旧リグのジオメトリ・マテリアル・テクスチャ（共有テクスチャは除く）をすべて `dispose()` し、`renderer.renderLists.dispose()` も実行。メモリリークなしをテストで確認（geometries 31〜52、リビルド後に 44 へ復帰）。
- 手動でステージ / LED 画面だけを 1 タップ差し替え可能（「AIおまかせ」で復帰）。

### 3.4 6種類の LED 画面形状（手続き型 CanvasTexture を共通利用・UV 調整済み）

| shape | 形状 | UV の扱い |
|---|---|---|
| `curved_wide` | ワイド湾曲パノラマ（曲率に応じ半径・角度を計算、凹面用に U 反転） | 円筒全体に 0〜1 を投影 |
| `triptych` | 3分割マルチパネル（中央 54% ＋ 左右 21% スライス） | 3枚のパネルへ U 区間を切り出し（継ぎ目なく連続映像） |
| `ring_halo` | 巨大円形ハローリング（回転する3本のチェイスアーク）＋中央円形LED | 円形LEDはキャンバス中央の正方形領域 [0.328, 0.672]×[0,1] を切り出し、コンパクト文体で描画 |
| `arch_wings` | 中央メイン＋左右ウイング翼型（角度・傾き付き） | 中央 50% ／左右 25% スライス |
| `framed_proscenium` | 額縁型ソフトスクリーン（木＋金トリム） | 全面 0〜1（通常レイアウト） |
| `floating_diamonds` | 立体ひし形5枚（中央大＋左右小4枚、ゆっくり浮遊） | 中央は正方形切り出し、左右は側面スライス＋パレットグロー |

- コンパクト配置（`ring_halo` / `floating_diamonds`）ではセクション名・テーマ・バーが中央正方形に収まるようフォント自動縮小（`fitFont`）。
- AI 推論結果から選ばれますが、パネルの SCREEN ボタンでいつでも手動切替可能。

### 3.5 楽曲特徴量 → MLP ステージ設計 AI（`train_stage_ai.py` / `ai-director.js`）

**正直な開示（重要）**：この MLP の学習データは、**ルールベースの演出設計関数（teacher）から生成した合成教師データ**です。
実在楽曲のラベルや人間のラベリングに基づくものではありません。したがって本モデルは
「演出設計ルールを滑らかに近似・補間し、入力特徴量に対して連続的で一貫した設計案を返す軽量モデル」であり、
実曲の正解を学習したモデルではありません（README・UI の両方に明記）。

- **入力（8次元）**：`bpm(normalized 60–200→0..1), energy, brightness, rock, electronic, acoustic, pop, dramatic`
  - テキスト解析：日本語/英語キーワード辞書＋「星街すいせい×TAKU INOUE系」ボーナス＋BPMヒント
  - ローカル音声 FFT 特徴：`energy`（RMS）・`brightness`（スペクトル重心）・`dramatic`（ダイナミックレンジ）を簡易推定して更新（`rock/electronic/acoustic/pop` はテキスト/手動値を維持）
  - 手動スライダー：8項目すべてを直接上書き→即再推論
- **モデル構成**：`8 → 32 (tanh) → 24 (tanh) → 30` の**2隠れ層 MLP**、NumPy のみの手書き backprop（Adam、cosine LR、360 epochs、合成データ 5,200 件のうち 14% validation）
- **出力（30次元）**
  - 連続 15（sigmoid→範囲へ復元）：ムービングヘッド基数・配置幅・リグ高さ・円弧半径・仰角・レーザー本数・ストロボ密度・ブラインダー数・LEDサイズ・LED曲率・フォグ濃度・ペンライト振幅・色相 H・彩度 S・コントラスト C
  - 分類確率（softmax）：ステージ形状 5 クラス／LED 画面形状 6 クラス／グルーヴ 4 クラス
- **学習結果**（`training_log.json`）
  - train loss：`4.4129 (epoch 1) → 3.0648 (epoch 360)`、validation MSE `0.01227 → 0.000506`
  - validation 正解率：stage **98.9%** / screen **97.5%** / groove **98.2%**（合成 teacher ラベルに対して）
  - **Python ↔ JS 順伝播一致**：全 24 テストベクトルで最大絶対誤差 **6.66e-16**（要件 < 1e-6 を大きくクリア）
- **JS 実装**（`ai-director.js` の `runStageAI30` / `inferStageAI`）：外部ライブラリゼロの順伝播。重みは `stage_ai_weights.js`（`stage_ai_weights.json` と同一内容）を import。
- **AI 設計根拠の UI 表示**（パネル下部「AI DESIGN RATIONALE」）：8特徴量スライダー／ステージ5・画面6・グルーヴ4の確率バー／生成された実効リグ15項目（ヘッド数・配置幅・高さ・円弧・仰角・レーザー本数・ストロボ密度・ブラインダー数・LEDサイズ・曲率・フォグ・ペンライト振幅・H/S/C）／「別の解釈で再生成」ボタン。
- **「別の解釈で再生成」**：特徴量へ決定論的ジッターを加え、確率上位候補から別解を探索（variation +1、同じ入力で再現可能）。ステージ/画面の手動上書きも可能。
- **推論の実例**（Playwright 実測、10チップ）

| プロンプト | stage | screen | groove | BPM | heads | lasers | 配置幅 | 主色 |
|---|---|---|---|---|---|---|---|---|
| 星街系ブラス×ストリングス（初期値） | arena | curved_wide | double | 186 | 16 | 52 | 26.1m | `#fe1b4b` |
| エモいバラード | theater | framed_proscenium | swing | 74 | 7 | 7 | 13.6m | `#bd302e` |
| ロックフェス | festival | arch_wings | standard | 152 | 16 | 93 | 27.7m | `#f61247` |
| サイバーネオン | cyber | floating_diamonds | standard | 126 | 11 | 88 | 19.4m | `#2c4df2` |
| 疾走感エレクトロ | cyber | floating_diamonds | standard | 132 | 15 | 94 | 26.2m | `#6021fd` |
| 王道アイドル | arena | curved_wide | swing | 142 | 15 | 45 | 25.9m | `#fd1b72` |
| アコースティック | theater | framed_proscenium | swing | 74 | 5 | 1 | 11.4m | `#b73837` |
| ライブハウスロック | club | triptych | standard | 152 | 12 | 72 | 20.2m | `#f11696` |
| ダーク・ダブステップ | cyber | floating_diamonds | half | 140 | 12 | 91 | 19.4m | `#2c34f2` |
| EDMポップ | arena | ring_halo | standard | 128 | 16 | 90 | 28.1m | `#d71aff` |

（5ステージ・6画面すべてが実プロンプトから到達することをテストで検証）

- **配色生成**：AI の H/S/C と気質（acoustic/rock/electronic/pop）から 6 色パレットを HSL 生成。シアター/ロック/エレクトロ/ポップで色相オフセットと明度設計を切替。
- **タイムライン**：Intro → Verse → Build → Drop → Bridge → Final Drop → Outro を BPM と尺（デモは約84秒基準、YouTube/ローカルは実尺）から比例配分。セクションごとにビームパターン・レーザー・ストロボ・ペンライト・LED モード・カメラを設定。

### 3.6 リズム同期コントローラー

- **タップテンポ**：直近最大8タップ（最大7区間）の平均から BPM 算出。タップのたびに拍位相アンカーを現在位置へリセット（`beat = (time − offset − anchor) × bpm/60`）。
- **BPM 手動**：数値入力 ＋ `−` / `＋` ボタン。タイムラインを比例リタイム。
- **拍タイミング微調整**：`−50ms` / `+50ms`（±500ms まで）。`Reset Beat` でオフセット 0 ＋ 現在位置を拍0に再アンカー。
- **グルーヴモード**（`computeGrooveClock`）
  - `4つ打ち (Standard)`：通常拍
  - `ハーフタイム (Half-Time)`：拍クロック 0.5×、ビーム首振り 0.55×
  - `倍速 (Double-Time)`：拍クロック 2×、ビーム首振り 1.75×
  - `スウィング (Swing)`：2:1 の位相ワープ（拍の 2/3 にオフビートパルス）。ストロボ明滅・ビームチェイス・ペンライトの揺れ・ジャンプに反映
- グルーヴは AI が初期推論（例：星街系→double、バラード→swing、ダブステップ→half）し、UI から上書き可能。

### 3.7 即興ライブ・アレンジパネル

- **ライブトリガー**（押している間＋短押しで一定時間バースト）
  - `Strobe`：12Hz ストロボフラッシュ
  - `Blinder`：全灯フラッシュ（スプライト＋露出＋CSS フラッシュ）
  - `Laser`：レーザー全開（倍率 1.0、アンプル・高速化）
  - `Blackout`：暗転トグル（全ライト・LED・露出を消灯）
  - `Color Shift`：配色をランダム（決定論的シフト）に即時切替、セクション配色・CSS テーマも連動
- **展開の即時切替**：`AUTO` / `Intro` / `Verse` / `Build` / `Drop` / `Bridge` / `Outro`。
  曲を止めずに照明演出だけを手動展開へ切り替え（HUD に `MANUAL` 表示、`AUTO` でタイムライン同期に復帰）。
- **JSON 保存 / 読込**：
  `{ app: "yt-stage-light", kind: "arrangement", timeline: {...}, arrangement: { prompt, features, groove, beatOffsetMs, beatAnchor, intensity, cameraMode, autoCamera, stageOverride, screenOverride, sectionOverride, variation, colorShiftCount } }`
  を書き出し/読み込み（タイムライン単体 JSON も読込可）。不正 JSON はトーストでエラー表示。

### 3.8 ローカル音声モード（本物の Web Audio FFT リアクティブ）

- WAV / MP3 / M4A / OGG / FLAC をドロップ or ファイル選択。
- `<audio>` → `MediaElementSource` → `AnalyserNode`（fftSize 512）で **低音（bins 1–5）/ 中音（5–40）/ 高音（40–140）** をリアルタイム解析し、ビーム・ストロボ・レーザー・ペンライト・床プール・LED バーを駆動。
- 読込時に `decodeAudioData` で先頭最大120秒を簡易解析し、**energy / brightness / dramatic** を FFT 特徴として推定 → 特徴量スライダーと AI モデルへ反映してステージ設計を再推論（`LOCAL FFT` バッジ・LOW/MID/HIGH メーター表示）。YouTube モードとは UI 上も処理上も明確に区分。
- 制約：`rock / electronic / acoustic / pop` の4特徴は FFT だけでは判定できないため、テキスト解析/手動値を引き継ぎます（UI の入力ソース表示に明記）。BPM は既存のヒント/手動値を維持します（自動 BPM 推定は行いません）。

### 3.9 UI / UX

- ダーク・シネマティックなガラスモーフィズム。パレット連動で CSS アクセント色（`--c0` 等）が変化。
- **鑑賞モード**（`鑑賞モード` ボタン / `H` キー）：全 UI をフェードアウトし、画面タップで復帰（ヒント表示）。
- デスクトップ 1280×800：左ガラスパネル＋中央ステージ＋下部タイムライン／YouTube ドック（右下）。
- モバイル 390×844：ステージ全面＋上部2段バー＋下部トランスポート、パネルは下から出るボトムシート（`AI演出` ボタンで開閉）。横スクロールなしをテスト確認。
- ショートカット：`Space` 再生/停止、`H` 鑑賞モード、`1–5` カメラ（AUTO/ARENA/FRONT/CRANE/DRONE）、`← →` 5秒シーク、`T` タップテンポ。

---

## 4. ファイル構成

```
work/yt-stage-light/
├── index.html                 # レイアウト・importmap（three@0.187.0 CDN）・全UI
├── style.css                  # ダークガラスUI（PC 1280×800 / スマホ 390×844）
├── app.js                     # 状態管理・UI・YouTube同期・ローカルFFT・JSON・ライブトリガー
├── stage.js                   # Three.js ステージビルダー（5リグ×6画面）＋描画/更新/カメラ
├── ai-director.js             # テキスト特徴解析・MLP順伝播・配色/タイムライン生成・グルーヴクロック・検証
├── stage_ai_weights.js        # MLP重み（train_stage_ai.py が自動生成、ESM export）
├── stage_ai_weights.json      # 同内容のJSON
├── train_stage_ai.py          # 2隠れ層MLP学習スクリプト（NumPy手書きbackprop）
├── training_log.json          # loss曲線・精度・学習設定
├── stage_ai_test_vectors.json # Python推論期待値（JS一致検証用 24ベクトル）
├── stage_ai_archetypes.json   # 代表特徴での推論結果
├── vendor/                    # three@0.187.0 同梱コピー（CDN障害時フォールバック）
│   ├── three.module.js
│   └── three.core.js
├── shots/                     # 最終スクリーンショット 15枚
└── tests/
    ├── test_app.py            # Playwright 総合検証（148 checks）
    ├── test_ai.mjs            # Node で JS順伝播・チップ推論を確認する補助テスト
    ├── report.json            # テスト結果サマリ
    ├── final_run.log          # 実行ログ
    └── fixtures/              # テスト用WAV・書き出しJSONサンプル
```

---

## 5. 検証結果（Playwright / SwiftShader）

実行コマンド（このワークスペース環境）：

```bash
cd work/yt-stage-light
LD_LIBRARY_PATH=/workspace/tmp/libs/usr/lib/x86_64-linux-gnu \
PLAYWRIGHT_BROWSERS_PATH=/workspace/.pw-browsers \
python3 tests/test_app.py
```

**結果：148 checks passed / 0 failed / コンソール・ページエラー 0件**（`tests/report.json`, `tests/final_run.log`）

| カテゴリ | 主な確認内容 | 結果 |
|---|---|---|
| モデル | 構成 `8-32-24-30`、学習 loss 低下（4.4129→3.0648, val MSE 0.01227→0.000506）、val acc stage 98.9%/screen 97.5%/groove 98.2%、**Python↔JS 最大誤差 6.66e-16 (<1e-6)** | PASS |
| AI ディレクター | 10プロンプトで 5ステージ・6画面・10配色・レイアウト差を確認。初期プロンプト→ARENA/CURVED WIDE/Double/16ヘッド/52レーザー。根拠UI（特徴量8・確率15行・リグ15項目）、別解生成、手動スライダー再推論 | PASS |
| リズム同期 | BPM 入力/±、5タップ@480ms→125BPM＋位相アンカー、±50ms オフセット、Reset Beat、4グルーヴ切替、クロック数式（half 0.5× / double 2× / +50ms / anchor / swing 2/3 パルス） | PASS |
| ライブアレンジ | Laser=1.0、Strobe ピーク>0.5、Blinder フラッシュ>0.3、Blackout 消灯＆復帰、Color Shift 配色/ CSS 更新、展開の即時切替（DROP/BUILD/AUTO、MANUAL 表示） | PASS |
| カメラ/UI | 5プリセット切替、自動切替トグル、強度スライダー、鑑賞モード（`body.ui-hidden`・pointer-events none・CSS opacity 0 ルール・タップ復帰） | PASS |
| JSON | ダウンロード書き出し、アレンジ上書き付きインポート復元、ファイル入力インポート、不正 JSON 拒否 | PASS |
| YouTube | URL 5形式＋不正URL判定、サンプル曲カード（星街すいせい/TAKU INOUE/Hironao Nagayama/BOBO/4:01/ピアプロURL/FFT案内文）、**公式APIを模したオフラインモック**で `onReady/onStateChange/onError`、`getCurrentTime` 追従、再生/停止、タイムラインバー50%シーク→`seekTo`、`seek(30)`、終了→リピート、ドック開閉、埋め込みエラー150→デモ復帰、プレイヤー再利用（`loadVideoById`） | PASS |
| ローカル FFT | 90Hz正弦波 vs 5–7.5kHz正弦波で brightness 推定差、LOW/HIGH バンド反応・メーター、ドラム音源で拍パルス検出、AI再推論＆ステージ再構築、デモ復帰、`LOCAL FFT` バッジ | PASS |
| ステージ/リグ | 5ステージ＋6画面の計11リビルド：全切替で **WebGLロスト0**、リグ数値（ヘッド/レーザー/ブラインダー）が AI 実効値と一致、各ステージ制約（club低天井/ theaterレーザー≤12/ festivalレーザー≥20/ cyberレーザー≥12）、GPUメモリ安定（geometries 31〜52→基準44へ復帰、textures 5〜6）、混合4リビルドでもロスト0 | PASS |
| コンテキスト復旧 | 意図的 `WEBGL_lose_context.loseContext()` → 消失検知・描画一時停止 → `restoreContext()` → 同一リグで描画再開・エラー0 | PASS |
| モバイル | 390×844 横スクロールなし、パネル初期閉・ボトムシート開閉、ペンライト420本、プロンプト→AI theater の実描画 | PASS |
| スクリーンショット | 全撮影セッションでエラー0・WebGLロスト0 | PASS |

### スクリーンショット（すべて `read_file` で目視確認済み）

| ファイル | 内容 |
|---|---|
| `shots/01_desktop_arena_intro_star.png` | PC 1280×800：初期プロンプト（星街系）ARENA / CURVED WIDE / INTRO |
| `shots/02_desktop_arena_drop_star.png` | 同・DROP（16ヘッド交差ビーム＋レーザー＋ペンライト＋LED DROP） |
| `shots/03_desktop_appreciation_drop.png` | 鑑賞モード（UI完全非表示） |
| `shots/04_desktop_ai_rationale.png` | AI設計根拠：特徴量スライダー・ステージ/画面/グルーヴ確率 |
| `shots/04b_desktop_ai_rationale_rig.png` | AI生成リグ諸元（ヘッド数/配置幅/円弧半径…）・正直な注記・JSON入出力 |
| `shots/05_desktop_theater_ballad_drop.png` | 「エモいバラード」→ AI THEATER / FRAMED PROSCENIUM（温色・深紅・木質・ペンダント） |
| `shots/06_desktop_festival_rock_drop.png` | 「ロックフェス」→ AI FESTIVAL / ARCH WINGS（夜空・アーチ・93レーザー） |
| `shots/07_desktop_cyber_neon_drop.png` | 「サイバーネオン」→ AI CYBER / FLOATING DIAMONDS（ネオンフレーム・ジオレーザー） |
| `shots/08_desktop_club_rock_drop.png` | 「ライブハウスロック」→ AI CLUB / TRIPTYCH（低天井・DJブース） |
| `shots/09_desktop_ring_halo_edm_drop.png` | 「EDMポップ」→ AI ARENA / RING HALO（巨大リング＋中央円形LED） |
| `shots/10_desktop_youtube_sync_mock.png` | YouTube 同期ドック（オフラインモック表示・YOUTUBE SYNC バッジ） |
| `shots/11_desktop_local_fft.png` | ローカル音源 FFT モード（LOCAL FFT バッジ・ドラム音源） |
| `shots/12_mobile_arena_drop_star.png` | スマホ 390×844：ARENA DROP |
| `shots/13_mobile_panel_open.png` | スマホ：ボトムシートパネル展開 |
| `shots/14_mobile_theater_ballad_drop.png` | スマホ：「エモいバラード」→ THEATER / FRAMED PROSCENIUM |

### 実 YouTube での追加確認（正直な報告）

- このサンドボックスから実 `https://www.youtube.com/iframe_api` を読み込み、サンプル URL を同期したところ、
  **公式 IFrame プレイヤーの初期化・タイトル取得（「だって僕は / 星街すいせい(official)」）・尺取得（241秒 = 4:01）・タイムライン再計算** までは実通信で成功しました。
- ただしヘッドレス環境では埋め込み動画の再生開始が YouTube 側の制限（403）で進まず（状態 `-1` のまま）、**実動画の再生同期そのものはサンドボックスでは検証できませんでした**。
  再生/一時停止・シーク・終了リピート・エラー処理・ドック開閉・再読込は、公式 IFrame Player API の公開インターフェースを忠実に模したオフラインモック（`tests/test_app.py` 内 `YT_MOCK_JS`）で全経路を検証しています。通常のブラウザ環境ではそのまま再生できる想定です。
- テストは SwiftShader（ソフトウェア GL）で実行しているため、描画負荷の高い連続リビルド＋スクリーンショットを 1 ページに詰め込むと GPU プロセスがリセットされることがあります。そのためテストは機能ごとに新しいコンテキストへ分割し、アプリ側もソフトウェア GL 検出時の 0.8 倍解像度調整とコンテキスト復旧処理を実装しています（実 GPU 環境ではフル解像度・60fps 目標）。

---

## 6. GitHub Pages 公開手順（まだ push はしていません）

GitHub アカウント（`@osushiHab`）は接続済みです。公開する場合は以下を実行します（**メインエージェント／ユーザーの確認後に push**）。

```bash
cd work/yt-stage-light
# 必要ならテスト用大容量ファイルを除外（任意）
printf "tests/fixtures/\ntests/final_run.log\n" > .gitignore

git init
git add .
git commit -m "YT STAGE LIGHT: Three.js x YouTube AI lighting director"
git branch -M main
# 例：新規リポジトリ yt-stage-light を作成して push
gh repo create osushiHab/yt-stage-light --public --source=. --remote=origin --push
# （または既存リポジトリへ）
# git remote add origin https://github.com/osushiHab/yt-stage-light.git
# git push -u origin main
```

1. GitHub のリポジトリ → **Settings → Pages**
2. **Build and deployment → Source: Deploy from a branch** → Branch: `main` / `/ (root)` → Save
3. 数十秒後、`https://osushihab.github.io/yt-stage-light/` で公開されます。

- ビルド不要・相対パス完結・サーバー不要。`stage_ai_weights.js`、`vendor/`、`index.html` 等を同一階層のまま配置してください。
- CDN（jsDelivr）が利用できる通常環境では CDN の three@0.187.0 を使用し、遮断環境では同梱 `vendor/` に自動フォールバックします。
- `shots/` と `tests/` は公開に必須ではありません（`.gitignore` で除外してもアプリは動作します）。

---

## 7. 補足・既知の制約

- **YouTube の音声 FFT は不可**（クロスオリジン）。YouTube モードは「タイムコード＋状態＋BPM＋AIタイムライン同期」、ローカル音声モードのみ「本物の波形 FFT リアクティブ」。両者はバッジ・処理で明確に区分しています。
- **MLP は合成教師データ学習**（前述）。実曲の構造解析やサビ検出を行うモデルではありません。
- セクション境界（サビ位置）は BPM と尺からの推定です。実際の曲構成に合わせたい場合は、BPM／タップテンポ／展開の即時切替／JSON 読み込みを利用してください。
- ローカル音源の `energy/brightness/dramatic` 推定は簡易解析（RMS・スペクトル重心・ダイナミックレンジ）です。`rock/electronic/acoustic/pop` は自動判定しません。
- テスト環境ではソフトウェア GL のため解像度を自動的に 0.8 倍にしています（スクリーンショットは CSS 等倍表示のため若干ソフトになります）。
- 曲・音源・イラスト等の権利は各権利者に帰属します。サンプル曲は公式 YouTube 埋め込みと公式ピアプロ配布元の案内のみを扱っています。

### クレジット

- Three.js r187 — MIT License (© 2010-2026 Three.js Authors)
- サンプル曲「だって僕は / 星街すいせい (official)」／公式ピアプロ インスト（https://piapro.jp/t/m4r_）
- AI ステージ設計 MLP・演出エンジン・UI：YT STAGE LIGHT プロジェクト内で実装
