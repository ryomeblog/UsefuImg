# CLAUDE.md — UsefuImg（背景除去Electronアプリ）向け指示

このファイルは本リポジトリ（Electronアプリ）を編集する際に **Claude Code が必ず守るべき規約** をまとめたもの。

**プロジェクトの経緯**: 元々はGodotゲーム制作（Vault Breaker）の一環として、背景画像を透過PNG化するための
ツールとして作り始めたが、ゲーム本体とは無関係に使える汎用の画像編集アプリとして独立させた。
現在はゲーム側のリポジトリ・`CLAUDE.md` とは完全に切り離された、**単独のプロジェクト（本リポジトリ直下がルート）**。

---

## 最重要: 実装を変更したら必ず確認すること

**コードを変更するたびに、以下の順で確認を実施する。確認せずに「完了」と報告しない。**

### 1. ビルド + ヘッドレス自己診断（必須）

```bash
npm run build
npm run selftest
```

期待出力: `[selftest] OK transparentRatio=0.6〜0.7 flipOk=true`

- `transparentRatio` が 1.000 → **全面透過（除去が壊れている）**。原因を調べてから報告する。
- `flipOk=false` → 反転処理が壊れている。
- exit code 非0 → 何らかのクラッシュ。ログを確認する。

特定サンプルの指定（日本語ファイル名は `match:` で検索）:
```bash
node scripts/selftest.mjs match:test.jpe
```

### 2. 透過結果の目視確認（推奨）

```bash
# チェッカーボード上に合成して白フチ・モヤを確認
node scripts/preview.mjs selftest-output/result.png checker selftest-output/check.png
# 拡大: CROP="x,y,w,h"(0-1割合) SCALE=N
CROP="0.06,0.30,0.30,0.22" SCALE=2 node scripts/preview.mjs selftest-output/result.png checker selftest-output/crop.png
```

**暗色背景だけでは白フチの確認が不十分**。必ずチェッカーボード（明るい背景）で確認すること。

### 3. GUI実動作確認（UIや処理フローを変えた場合は必須）

PowerShell でアプリを起動してスクリーンショットを撮り、Read ツールで画面を確認する:

```powershell
# 起動（最大化して前面に）
Add-Type @"
using System; using System.Runtime.InteropServices;
public class W { [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c); }
"@
$proc = Start-Process -FilePath ".\node_modules\.bin\electron.cmd" -ArgumentList "." -WorkingDirectory "." -PassThru
Start-Sleep 10
$hw = (Get-Process | Where-Object { $_.Name -like "*electron*" -and $_.MainWindowHandle -ne 0 } | Select-Object -First 1).MainWindowHandle
[W]::ShowWindow($hw, 3); [W]::SetForegroundWindow($hw); Start-Sleep 1

# スクリーンショット
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap($b.Width, $b.Height)
$g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$bmp.Save("selftest-output\screen.png"); $g.Dispose(); $bmp.Dispose()

# ファイルを開いて除去実行（パスは実環境の本リポジトリ配下 input\ サンプル画像に置き換える）
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.SendKeys]::SendWait("^o"); Start-Sleep 2
[System.Windows.Forms.Clipboard]::SetText("<リポジトリのパス>\input\sample\test.jpeg")
[System.Windows.Forms.SendKeys]::SendWait("^v"); Start-Sleep 1
[System.Windows.Forms.SendKeys]::SendWait("{ENTER}"); Start-Sleep 3
[System.Windows.Forms.SendKeys]::SendWait("^r")  # 背景除去実行
```

**キーボードショートカット:**
| 操作 | ショートカット | 備考 |
|---|---|---|
| 画像を開く | `Ctrl+O` | |
| 背景除去 | `Ctrl+R` | F5 がリロード（衝突回避済み） |
| 左右反転 | `Ctrl+H` | |
| 上下反転 | `Ctrl+J` | |
| 保存 | `Ctrl+S` | |
| 設定 | `Ctrl+,` | |

---

## アーキテクチャ上の注意

### 除去エンジンは2系統（重要）
- **BiRefNet（高品質・既定）**: `src/main/birefnet.ts` が `onnxruntime-node`(ネイティブ)で推論。前処理/後処理は `src/renderer/engine/birefnet-client.ts`(canvas)。推論は IPC `birefnetInfer` 経由で Main 実行。**Worker は使わない**。
- **ISNet（高速・フォールバック）**: `src/renderer/engine/imgly-engine.ts`(@imgly/WASM) を `removal.worker.ts` で実行。
- 分岐は `src/renderer/engine/processor.ts`。`engine==='birefnet'` かつ `hasBiRefNet()` の時のみ BiRefNet、失敗時は imgly に自動フォールバック。
- **BiRefNet は ort-web(WASM) では動かない**（一部opが未対応でwasm内部例外＝数値エラー）。必ず `onnxruntime-node`(ネイティブ)を使う。
- 後処理(defringe)は `src/renderer/engine/postprocess.ts` に集約（両エンジン共通）。
- **配布**: onnxruntime-node はネイティブのため `electron-builder.yml` で `asarUnpack` 必須。`files` に `node_modules/onnxruntime-node/**` と `onnxruntime-common/**` を明示同梱（指定しないと梱包されずパッケージ版でBiRefNetが動かない）。不要プラットフォームのバイナリは除外。

### ショートカット衝突に注意
- `menu.ts` の `role: 'reload'` はデフォルト Ctrl+R を持つ。**カスタムショートカットと衝突する**。
- 現在: reload → `F5`、forceReload → `Shift+F5` にリマップ済み。新しいショートカットを追加する際も重複を確認すること。

### 背景除去の品質問題
- `transparentRatio` が 1.000 の場合、**WebGPUのshader-f16非対応でサイレント失敗**している可能性がある。
  → `device: 'auto'` / `'cpu'` を使うこと（GPU は `shader-f16` 確認済みの場合のみ）。
- チェッカーボード上で白フチ・半透明モヤが見える場合は、白フチ除去（defringe）の設定を確認する。

### 設定値の互換性
- `AppSettings` の型を変更した場合、`settings.ts` の `normalize()` で旧バージョン設定を変換する処理を追加すること。
- 設定ファイルの破損は `normalize` でフォールバックするが、**型名変更は必ず旧→新の変換を書く**。

### モデルの同梱
- `resources/models/` はGit追跡外。ビルド後に `npm run prepare:models` が必要。
- `--all` オプション（isnet 168MB）は通常不要。容量の肥大化に注意。

---

## 確認チェックリスト（PR/変更完了前）

- [ ] `npm run typecheck` エラーなし
- [ ] `npm run build && npm run selftest` で `OK transparentRatio=0.6〜0.7 flipOk=true`
- [ ] チェッカーボード合成で髪の縁がクリーン
- [ ] UIを変えた場合: GUIスクリーンショットで画面確認
- [ ] ショートカット追加/変更した場合: 既存との衝突がない
- [ ] 設定型を変えた場合: `normalize()` で旧バージョン互換を担保
