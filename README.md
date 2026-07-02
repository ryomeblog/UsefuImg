# UsefuImg

画像の背景を自動で消して **透過PNG** を作る Windows デスクトップアプリ（remove.bg 風）。
AIモデルを **ローカル実行**するため、**オフライン・無料・画像を外部送信しない**。

> 元々はGodotゲーム制作の一環（ゲーム用背景画像の透過処理ツール）として作り始めたが、
> ゲーム本体とは独立した汎用の画像編集アプリとして切り出したプロジェクト。

- 設計書: [`doc/design.md`](doc/design.md)
- 技術: Electron + React + TypeScript（electron-vite）/ 背景除去は `@imgly/background-removal`（ONNX）

## 主な機能
- 画像を開く / ドラッグ&ドロップ（複数可）
- **除去エンジン選択**: 高品質 **BiRefNet**（remove.bg級・既定）/ 高速 **ISNet**（@imgly）
- 背景除去 → 透過PNG
- Before/After 比較スライダ（市松模様で透過を確認）
- **上下反転 / 左右反転**（保存時に焼き込み）
- **白フチ除去（なし / 標準 / 強）**: 髪などの縁の白フチ・半透明モヤを除去（既定=強）
- 一括処理（バッチ）: 複数画像をまとめて除去 → フォルダへ書き出し
- 設定（品質 / 端末 / 白フチ除去 / 命名規則 / 既定出力先 / テーマ / 言語 ja・en）

## 必要環境
- Node.js 20+（開発時）
- Windows 10/11（実行ターゲット）

## セットアップ
```bash
npm install
npm run prepare:models     # AIモデルを取得（ISNet約160MB + BiRefNet約110MB, オフライン同梱用）
```
> `prepare:models` は `resources/models/` にモデルを配置する。容量が大きいため Git では追跡しない。
> 高品質エンジンは BiRefNet_lite(MIT) を `resources/models/birefnet/model.onnx` に配置し、
> ネイティブの **onnxruntime-node** で推論する（CPU・約12秒/枚）。

## 開発
```bash
npm run dev          # HMR 付きで起動
```

## ビルド / 動作確認
```bash
npm run build        # main/preload/renderer をビルド（out/）
npm run selftest     # ヘッドレスで サンプル画像→透過PNG を検証（要 build）
npm run typecheck    # 型チェック
```

---

## 実装変更後の確認手順（Claude Codeが実装を変更した際に必ず実施）

### Step 1: ヘッドレス自己診断（自動・コード変更のたびに）

```bash
npm run build
npm run selftest
# → [selftest] OK transparentRatio=... flipOk=true が出れば正常
```

特定のサンプルを指定する場合（日本語ファイル名は `match:` プレフィックスで検索）:
```bash
node scripts/selftest.mjs match:test.jpe
```

### Step 2: 透過結果の目視確認（チェッカーボード合成）

```bash
# selftest-output/result.png が生成されているので、チェッカーボード上で確認
node scripts/preview.mjs selftest-output/result.png checker selftest-output/check.png
# → check.png を開いて白フチ・モヤ・透過崩れがないか目視

# 気になる箇所を拡大（0〜1の割合でトリミング）
CROP="0.06,0.30,0.30,0.22" SCALE=2 node scripts/preview.mjs selftest-output/result.png checker selftest-output/crop.png
```

### Step 3: GUI での実動作確認（UIや処理フローを変えた場合）

PowerShell でアプリを起動し、スクリーンショットで確認する方法:

```powershell
# アプリを起動（バックグラウンド）
Start-Process -FilePath ".\node_modules\.bin\electron.cmd" -ArgumentList "." -WorkingDirectory "." -WindowStyle Normal

# 10秒後にスクリーンショット
Start-Sleep 10
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap($b.Width, $b.Height)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$bmp.Save("selftest-output\screen.png")
$g.Dispose(); $bmp.Dispose()
```

操作はキーボードショートカットで実施:
- `Ctrl+O` … 画像を開く（ファイルダイアログ）
- `Ctrl+R` … 背景除去を実行（※ `F5` がページリロード）
- `Ctrl+H` … 左右反転
- `Ctrl+J` … 上下反転
- `Ctrl+S` … 保存
- `Ctrl+,` … 設定

> **注意**: `role: 'reload'` のデフォルトは `F5` にリマップ済み。`Ctrl+R` は必ず「背景除去」に向く。

### 確認チェックリスト

- [ ] `npm run typecheck` がエラーなし
- [ ] `npm run selftest` で `OK transparentRatio=0.6〜0.7 flipOk=true`
- [ ] チェッカーボード合成で髪の縁に白フチ・モヤがない
- [ ] GUI起動でアプリ画面が表示される（クラッシュしない）
- [ ] Ctrl+R で除去が実行される（ページリロードにならない）
- [ ] 反転がプレビューに即反映される

---

## パッケージ（Windows 専用）
```bash
npm run dist         # NSIS インストーラ + portable を release/ に生成
npm run dist:dir     # 未パッケージ(展開済み)を release/win-unpacked/ に生成（動作確認用）
```
モデルは `extraResources` で配布物の `resources/models/` に同梱される（オフライン動作の要）。

## ディレクトリ
```
src/main/        Mainプロセス（窓・IPC・app://プロトコル・設定・自己診断）
src/preload/     contextBridge（window.api）
src/shared/      main/renderer 共有の型（IPC契約・エンジン型）
src/renderer/    React UI / 状態管理(zustand) / エンジン / Worker / i18n
resources/models/  同梱モデル(生成物)
scripts/         fetch-models.mjs（モデル取得） / selftest.mjs（自己診断）
```

## 実装メモ / 既知の制約
- **エンジンは2系統**:
  - **BiRefNet（高品質・既定）**: `onnxruntime-node`（ネイティブ）で Main プロセス実行。前処理/後処理は Renderer の canvas。remove.bg 級のエッジ品質。約12秒/枚(CPU)。MITライセンス。
  - **ISNet（高速）**: `@imgly/background-removal`（WASM）を Worker 実行。粗いが約2秒/枚。BiRefNet 失敗時の自動フォールバックも兼ねる。
- BiRefNet は ort-web(WASM) では一部opが非対応のため **onnxruntime-node(ネイティブ)** を採用。配布時は `asarUnpack` で展開し、Windows x64 バイナリのみ同梱（他プラットフォームは除外）。
- **既定の処理端末は CPU(WASM)**。`SharedArrayBuffer` を有効化しているためマルチスレッドで動作する。
- **GPU(WebGPU) は実験的**。onnxruntime-web の WebGPU カーネルは `shader-f16` 拡張を要求するため、
  非対応環境では結果が壊れる。設定で GPU を選んでも、`shader-f16` 未対応なら自動的に CPU にフォールバックする。
- 品質は **高速(quint8) / 標準(fp16)** を同梱。高品質(isnet) は容量が大きいため既定では未同梱（`--all` で追加可）。
- **白フチ除去（なし/標準/強）**: 髪などの縁に残る白フチ・半透明モヤを2段階で除去。①半透明エッジのRGBを近傍の不透明色で塗り替え（色デコンタミ・背景色非依存）②アルファ黒点リフトで薄い半透明モヤを除去（アルファを下げる方向のみ＝白残りは発生しない）。既定=強。明るい背景上で確認すると効果が分かる。
- 出力は **PNG（透過）固定**。
- 透過結果の目視確認: `node scripts/preview.mjs <透過png> [#背景色] [出力png]`（暗色合成で白フチを確認可。`CROP="fx,fy,fw,fh" SCALE=N` で拡大）。
