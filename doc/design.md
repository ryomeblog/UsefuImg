# Vault Breaker Program — 透過画像作成アプリ 設計書

> 背景を自動で消して透過PNGを作るデスクトップアプリ。remove.bg 風の体験を **オフライン・無料・プライバシー保護** で提供する。
> 本書は実装の正本。仕様変更時は本書を更新してから実装する。

- 文書バージョン: 0.2
- 最終更新: 2026-06-29
- アプリ名: **Vault Breaker Program**（確定）
- プラットフォーム: **Windows 専用**（mac / Linux は対象外）
- 出力形式: **PNG（透過）のみ**（確定）
- 追加機能: 画像の **上下左右反転（フリップ）**（確定）

---

## 目次

1. [目的とスコープ](#1-目的とスコープ)
2. [確定した設計方針](#2-確定した設計方針)
3. [技術スタック](#3-技術スタック)
4. [アーキテクチャ概要](#4-アーキテクチャ概要)
5. [背景除去エンジン設計](#5-背景除去エンジン設計)
6. [データフロー](#6-データフロー)
7. [プロジェクト構成](#7-プロジェクト構成)
8. [プロセス別の責務と IPC API](#8-プロセス別の責務と-ipc-api)
9. [状態管理（Renderer）](#9-状態管理renderer)
10. [UI/UX 設計](#10-uiux-設計)
11. [セキュリティ方針](#11-セキュリティ方針electron-ハードニング)
12. [パフォーマンス方針](#12-パフォーマンス方針)
13. [設定・保存・ローカライズ](#13-設定保存ローカライズ)
14. [テスト方針](#14-テスト方針)
15. [ビルド・配布](#15-ビルド配布)
16. [開発フェーズ / ロードマップ](#16-開発フェーズ--ロードマップ)
17. [リスクと対策](#17-リスクと対策)
18. [未決定事項（要確認）](#18-未決定事項要確認)
19. [用語集](#19-用語集)

---

## 1. 目的とスコープ

### 1.1 目的
- 画像から背景を自動で除去し、**透過PNG**（アルファ付き）を生成する。
- ネット接続・API課金・アップロード不要で、**ローカル完結 / オフライン / 無料 / 画像を外部送信しない**。
- 将来「様々な機能」を足せる **拡張しやすい土台** を最初から用意する。

### 1.2 MVP（最初に動かす範囲）
- 画像を1枚 開く / ドラッグ&ドロップ
- 背景除去を実行（オフラインAI）
- Before/After を市松模様背景で確認
- **上下反転 / 左右反転（フリップ）** を適用
- 透過PNGとして保存

### 1.3 スコープ外（現時点）
- クラウドAPI連携（将来オプション。抽象化だけ用意 → §5.4）
- 手動レタッチ、背景差し替え、画像編集全般（将来。土台のみ意識）

### 1.4 拡張の最優先（今回の確定）
- **一括処理（バッチ）**。複数画像をまとめて除去 → フォルダへ書き出し。
- このため MVP 時点から **エンジン抽象化 + ジョブキュー** を入れておく（後付けで壊さない）。

---

## 2. 確定した設計方針

| 項目 | 決定 | 理由 |
|---|---|---|
| 除去方式 | **オフラインAI** | 無料・オフライン・画像を外部送信しない。デスクトップアプリの強み |
| 既定エンジン | `@imgly/background-removal`（ONNX/WASM, WebGPU対応） | 前処理〜アルファ生成まで一括。導入が容易。ブラウザ環境で動く＝Renderer/Workerで完結 |
| UI | **React + TypeScript** | エコシステム最大・型安全・electron-vite と好相性 |
| ビルド | **electron-vite** | main/preload/renderer を Vite で統合、TS・HMR 標準 |
| 状態管理 | **Zustand** | 軽量・ボイラープレート少・Workerクライアントと相性良 |
| 推論実行場所 | **Renderer の Web Worker** | UIスレッドを止めない。Chromium の **WebGPU** が使える |
| 配布 | **electron-builder**（Windows: NSIS） | 実績豊富・自動更新と連携可 |
| 最優先拡張 | **バッチ処理** | エンジン+キューを初期から設計 |

---

## 3. 技術スタック

| 区分 | 採用 | 備考 |
|---|---|---|
| ランタイム | Electron（最新安定版, v30+ 想定） | Chromium + Node |
| 言語 | TypeScript | main / preload / renderer / worker すべて |
| ビルド/開発 | electron-vite + Vite | HMR・3プロセス同時ビルド |
| UI | React 18 | 関数コンポーネント + Hooks |
| 状態管理 | Zustand | 必要十分。Redux は採用しない |
| AI除去 | `@imgly/background-removal` | ONNX Runtime Web（WASM/WebGPU）内蔵 |
| 設定保存 | electron-store もしくは userData 配下の JSON | §13 |
| パッケージ | electron-builder | NSIS(Win) / dmg(mac) / AppImage(linux) |
| Lint/整形 | ESLint + Prettier | CIで強制 |
| テスト | Vitest（単体）+ Playwright(Electron)（E2E, 後期） | §14 |
| Worker補助 | comlink（任意） | postMessage を関数呼び出し風に |

> 実装着手時に各パッケージの **実バージョンのAPIを確認** すること（特に `@imgly/background-removal` のオプション名／モデル種別／アセット指定方法）。本書のAPI記述は「設計上の想定シグネチャ」。

---

## 4. アーキテクチャ概要

Electron のマルチプロセス構成。**ロジック（除去・キュー）と描画（React）を分離**し、ファイルI/Oは必ず Main 経由（セキュア）。

```mermaid
flowchart TB
  subgraph Main["Main Process (Node)"]
    W["Window / Menu / 単一インスタンス"]
    IPC["IPC ハンドラ(入力検証)"]
    FS["ファイル入出力 (fs)"]
    ST["設定ストア"]
    PROTO["app:// プロトコル(ローカルモデル配信)"]
  end
  subgraph Preload["Preload (contextBridge)"]
    API["window.api (最小・型付き)"]
  end
  subgraph Renderer["Renderer (Chromium / React + TS)"]
    UI["React UI"]
    STORE["Zustand Store"]
    EC["Engine Client"]
  end
  subgraph Worker["Web Worker"]
    Q["Job Queue"]
    ENG["ImglyEngine (@imgly/background-removal)"]
  end

  UI <--> STORE
  STORE <--> EC
  EC <-->|postMessage| Q
  Q --> ENG
  UI -->|invoke| API
  API -->|ipcRenderer| IPC
  IPC --> FS
  IPC --> ST
  ENG -.->|モデル取得| PROTO
```

**設計原則**
- **描画とロジックの分離**: 除去結果は「データ（ArrayBuffer/進捗イベント）」として Worker から Renderer に返すだけ。React はそれを表示・保存依頼するのみ。
- **ファイルアクセスは Main に集約**: Renderer/Worker から直接 fs を触らない。
- **モデルはローカル同梱**: ネット不要を保証（§5.3）。

---

## 5. 背景除去エンジン設計

### 5.1 エンジン抽象化（差し替え可能に）
将来「GPUネイティブ推論」「クラウド高品質」を足せるよう、**共通インターフェース**を切る。MVP は `ImglyEngine` のみ実装。

```ts
// src/shared/engine/types.ts
export type ModelQuality = 'fast' | 'balanced' | 'high';     // → quint8 / fp16 / fp32
export type Device = 'auto' | 'cpu' | 'gpu';                 // gpu = WebGPU
export type OutputFormat = 'png';                           // 現状PNGのみ（透過）。将来拡張可
export type FlipState = { h: boolean; v: boolean };          // 左右(h)/上下(v)反転

export interface RemovalOptions {
  quality: ModelQuality;
  device: Device;
  output: OutputFormat;
  // 将来: alphaMatting, returnMaskOnly, edgeFeather など
}

export interface RemovalJob {
  id: string;                 // UUID
  input: ArrayBuffer;         // 入力画像のバイト列
  fileName: string;           // 元ファイル名（命名規則に使用）
  options: RemovalOptions;
}

export interface RemovalProgress {
  id: string;
  stage: 'load' | 'infer' | 'compose';
  ratio: number;              // 0..1
}

export interface RemovalResult {
  id: string;
  output: ArrayBuffer;        // 透過PNG/WebP のバイト列
  width: number;
  height: number;
  durationMs: number;
  deviceUsed: 'cpu' | 'gpu';
}

export interface IRemovalEngine {
  init(): Promise<void>;                       // モデル読み込み・ウォームアップ
  remove(job: RemovalJob,
         onProgress?: (p: RemovalProgress) => void): Promise<RemovalResult>;
  dispose(): void;
}
```

### 5.2 既定実装: `ImglyEngine`
- `@imgly/background-removal` を Web Worker 内で使用。
- モデル品質マッピング: `fast→isnet_quint8` / `balanced→isnet_fp16` / `high→isnet`（実モデル名は実装時に確認）。
- `device: 'auto'` は WebGPU 利用可能なら GPU、無理なら WASM(CPU) にフォールバック。
- 出力は PNG（アルファ付き）を基本。

```ts
// 想定（実APIは要確認）
import { removeBackground } from '@imgly/background-removal';
const blob = await removeBackground(inputBlob, {
  model: 'isnet_fp16',
  device: 'gpu',
  output: { format: 'image/png' },
  publicPath: 'app://models/',          // ← ローカル同梱アセット（§5.3）
  progress: (key, cur, total) => { /* onProgress に変換 */ },
});
```

### 5.3 モデルのローカル同梱（オフライン保証・重要）
- `@imgly/background-removal` は既定でモデル/WASMアセットを **CDNから取得** する。これではオフラインで動かない & 起動が不安定になる。
- 対策: **モデル・WASM を `resources/models/` に同梱** し、Main で独自プロトコル `app://models/...` を登録してローカル配信。エンジンの `publicPath` をそこに向ける。
- これにより「初回もネット不要」「完全オフライン」を保証する。
- 同梱ファイルは配布物に含める（electron-builder の `extraResources` 等）。容量は数十MB想定 → §15 / §17。

### 5.4 将来のエンジン（インターフェースのみ用意）
| エンジン | 実行場所 | 用途 | 備考 |
|---|---|---|---|
| `OnnxEngine` | Main の **utilityProcess** + `onnxruntime-node` | GPU(CUDA/DirectML)ネイティブ推論 | WebGPU不可環境での高速化。RMBG-1.4等 |
| `CloudEngine` | Main 経由でAPI | 最高品質が必要な時のみ | 任意・既定OFF・要APIキー・要同意（画像送信） |

> いずれも `IRemovalEngine` を満たす形で後付け。MVP では実装しない。

---

## 6. データフロー

### 6.1 単体処理
```mermaid
sequenceDiagram
  participant U as User
  participant R as Renderer(UI)
  participant Wk as Worker(Engine)
  participant M as Main
  U->>R: 画像を開く / ドロップ
  R->>M: openImages() / ファイル読込
  M-->>R: ArrayBuffer + メタ
  R->>R: 元画像を市松背景に表示
  R->>Wk: enqueue(RemovalJob)
  Wk-->>R: progress(load/infer/compose)
  Wk-->>R: RemovalResult(透過PNG)
  R->>U: Before/After 表示
  U->>R: 保存
  R->>M: saveImage(buffer, 推奨名)
  M-->>U: 透過PNGを書き出し
```

### 6.2 バッチ処理（最優先拡張・初期から設計）
- 複数ファイルを **ジョブキュー** に積む（Worker内）。
- 直列 or 小さな並列度（WASMは実質シングル、WebGPUでも過剰並列はメモリ圧迫 → 既定は **直列**、設定で1〜2並列）。
- 各ジョブ: `queued → processing → done | error`。全体進捗を集計。
- 出力: 指定フォルダへ命名規則（既定 `{name}_nobg.png`）で保存。元のサブフォルダ構成保持は任意設定。
- **キャンセル / リトライ / 個別スキップ** に対応。

```mermaid
stateDiagram-v2
  [*] --> Queued
  Queued --> Processing
  Processing --> Done
  Processing --> Error
  Error --> Queued: リトライ
  Processing --> Canceled: キャンセル
  Done --> [*]
```

---

## 7. プロジェクト構成

```
program/
├─ doc/
│  └─ design.md                 # 本書
├─ resources/
│  └─ models/                   # 同梱モデル/WASM（オフライン用, app:// で配信）
├─ build/                       # アイコン・インストーラ素材
├─ src/
│  ├─ main/                     # Main プロセス
│  │  ├─ index.ts               # エントリ（窓・単一インスタンス・プロトコル登録）
│  │  ├─ ipc.ts                 # IPC ハンドラ（入力検証）
│  │  ├─ windows.ts             # BrowserWindow 生成（セキュア設定）
│  │  ├─ menu.ts                # ネイティブメニュー
│  │  ├─ settings.ts            # 設定の読み書き
│  │  └─ protocol.ts            # app:// 登録（モデル配信）
│  ├─ preload/
│  │  └─ index.ts               # contextBridge で window.api を公開
│  ├─ shared/                   # main/renderer 共有の型・定数
│  │  ├─ engine/types.ts        # IRemovalEngine 他（§5.1）
│  │  └─ ipc-contract.ts        # IPC チャンネル名・型（§8）
│  └─ renderer/
│     ├─ index.html
│     ├─ main.tsx               # React マウント
│     ├─ App.tsx
│     ├─ components/            # Dropzone, CompareView, Toolbar, BatchPanel ...
│     ├─ store/                 # Zustand（appStore, jobStore）
│     ├─ engine/
│     │  ├─ engine-client.ts    # Worker との橋渡し（comlink 等）
│     │  └─ imgly-engine.ts     # ImglyEngine 実装
│     └─ workers/
│        └─ removal.worker.ts   # キュー + ImglyEngine をホスト
├─ electron.vite.config.ts
├─ electron-builder.yml
├─ package.json
├─ tsconfig.json
├─ .eslintrc.cjs / .prettierrc
└─ .gitignore
```

---

## 8. プロセス別の責務と IPC API

### 8.1 責務
- **Main**: ウィンドウ/メニュー/単一インスタンス、ファイルダイアログ・読込・保存、設定永続化、`app://` プロトコル、（後期）自動更新・ログ。**全 IPC 入力を検証**。
- **Preload**: `contextBridge.exposeInMainWorld('api', ...)` で **最小限・型付き** API を公開。Node を直接露出しない。
- **Renderer**: React UI / 状態管理 / Engine Client。fs は触らない。
- **Worker**: 推論キュー + `ImglyEngine`。重い処理を隔離。

### 8.2 Preload で公開する API（`window.api`）
```ts
// src/shared/ipc-contract.ts（抜粋・型の正本）
export interface OpenedImage { path: string; name: string; bytes: ArrayBuffer; }
export interface SaveRequest { bytes: ArrayBuffer; suggestedName: string; }
export interface BatchSaveItem { bytes: ArrayBuffer; name: string; }

export interface Api {
  openImages(): Promise<OpenedImage[]>;            // ファイル選択ダイアログ
  saveImage(req: SaveRequest): Promise<string|null>; // 保存ダイアログ→パス
  chooseOutputDir(): Promise<string|null>;          // バッチ出力先
  saveBatch(dir: string, items: BatchSaveItem[]): Promise<{ok:number; failed:string[]}>;
  revealInFolder(path: string): Promise<void>;
  getSettings(): Promise<AppSettings>;
  setSettings(patch: Partial<AppSettings>): Promise<AppSettings>;
  onMenuAction(cb: (action: string) => void): () => void; // メニュー→UI 通知
}
declare global { interface Window { api: Api } }
```

### 8.3 IPC 設計ルール
- チャンネル名・型は `ipc-contract.ts` に集約（main/preload/renderer で共有）。
- `ipcRenderer.invoke` / `ipcMain.handle`（リクエスト/レスポンス）を基本。
- **入力検証必須**: パスのサニタイズ、サイズ上限、拡張子ホワイトリスト。
- Renderer から任意パス書き込みを許さない（保存は必ずダイアログ or 明示フォルダ）。

---

## 9. 状態管理（Renderer）

Zustand で2ストア。

```ts
// appStore: アプリ全体
{ settings: AppSettings; theme: 'dark'|'light'; engineReady: boolean; deviceInUse: 'cpu'|'gpu' }

// jobStore: 画像/ジョブ（単体・バッチ共通モデル）
type JobStatus = 'idle'|'queued'|'processing'|'done'|'error'|'canceled';
interface ImageJob {
  id: string; name: string; srcPath?: string;
  srcBitmap?: ImageBitmap;      // 表示用（元画像）
  resultBytes?: ArrayBuffer;    // 透過結果
  resultUrl?: string;           // 表示用 ObjectURL
  status: JobStatus; progress: number; error?: string; durationMs?: number;
}
{ jobs: ImageJob[]; selectedId?: string; /* add/remove/update/clear, enqueue, cancel */ }
```

- 単体もバッチも **同じ `ImageJob` 配列** で表現（バッチは要素が増えるだけ）→ UI/ロジックを共通化。
- `resultUrl` は ObjectURL。破棄時に `revokeObjectURL` でリーク防止。

---

## 10. UI/UX 設計

### 10.1 画面（単一ウィンドウ）
```
┌───────────────────────────────────────────────┐
│ ツールバー: [開く][保存][設定]   品質:◔ 端末:GPU  🌙 │
├───────────────┬───────────────────────────────┤
│  サムネ/キュー  │      Before | After 比較ビュー       │
│ (バッチ時に展開) │   ┌───────────┬───────────┐        │
│  □ a.png  done │   │  元画像     ║  透過(市松)  │ ← スライダ │
│  □ b.png  ◐62% │   └───────────┴───────────┘        │
│  □ c.png  queue│      [ 背景除去を実行 ]                │
├───────────────┴───────────────────────────────┤
│ ステータス: 1/3 処理中 ・ 1.2s ・ GPU ・ 1024x1024     │
└───────────────────────────────────────────────┘
```

- **空状態**: 中央に大きな Dropzone「画像をドラッグ&ドロップ / クリックで開く」。
- **比較ビュー**: 透過部分は **市松模様** で表示。中央の **スライダー** で Before/After を重ねて比較。
- **保存**: 単体＝保存ダイアログ。バッチ＝出力フォルダ選択 → 一括書き出し。
- **テーマ**: ダーク既定 / ライト切替。

### 10.2 主なコンポーネント
- `Dropzone` / `Toolbar` / `CompareView`（市松+スライダ）/ `BatchPanel`（キュー一覧・進捗）/ `SettingsDialog` / `StatusBar` / `ProgressBar`。

### 10.3 設定項目（UI）
- 品質（高速/標準/高品質）、端末（自動/CPU/GPU）、既定保存先、命名規則（`{name}_nobg`）、サブフォルダ保持、テーマ、言語。
- 出力形式は **PNG固定**（UIに選択肢は出さない）。

### 10.4 反転（フリップ）機能
- ツールバーに **左右反転 / 上下反転** ボタン。ジョブごとに `FlipState{h,v}` を保持。
- プレビューは CSS transform で即時反映。**保存時に Canvas で実ピクセルに焼き込む**（除去後の透過画像へ適用）。
- バッチでは「全ジョブに同一フリップを適用」するトグルを用意（任意）。

---

## 11. セキュリティ方針（Electron ハードニング）

`game` ではなくデスクトップアプリとして、Electron の推奨を厳守。

- `contextIsolation: true` / `nodeIntegration: false` / `sandbox: true`
- `webSecurity: true`、リモートURLを読み込まない（ローカル資産のみ）
- 厳格な **CSP**（`default-src 'self'`、必要に応じ `app:` / `blob:` のみ許可、`script-src 'self'`）
- `@electron/remote` は使用しない
- **全 IPC 入力を Main で検証**（パス・拡張子・サイズ）
- 外部リンクは `shell.openExternal` を明示利用、`window.open` は拒否
- 自動更新は署名付き配布（後期, §15）
- 画像は外部送信しない（オフライン原則）。CloudEngine 採用時のみ明示同意フローを追加。

---

## 12. パフォーマンス方針

- 推論は **Worker** で実行 → UI を固めない。
- **WebGPU 優先**、不可なら WASM(CPU)。WASM は SIMD/threads が効くと高速だが、threads には COOP/COEP（クロスオリジン分離）が必要 → `app://` 配信時にヘッダ付与を検討。
- モデルは init で読み込み常駐・ウォームアップ。2枚目以降は高速。
- 巨大画像はメモリ注意（数千px四方）。必要なら処理解像度に上限を設け、マスクを元解像度へ合成（将来）。
- バッチは既定 **直列**（メモリ安定）。設定で 1〜2 並列。
- 表示は ObjectURL を都度 revoke してメモリリーク防止。

---

## 13. 設定・保存・ローカライズ

- **設定**: `app.getPath('userData')` 配下に JSON（または electron-store）。スキーマは `AppSettings`。破損時は既定値にフォールバック。
- **保存形式**: **透過PNG のみ**（確定）。JPEGは透過不可のため非対応。WebP等は将来拡張余地として型(`OutputFormat`)だけ残す。
- **ローカライズ**: 文言は最初から **翻訳キー管理**（日本語/英語）。UIに生文字列をベタ書きしない。i18n 辞書（JSON）を `renderer` に持つ。

```ts
interface AppSettings {
  quality: ModelQuality; device: Device;   // 出力はPNG固定のため output は持たない
  defaultOutputDir?: string; namingPattern: string; preserveSubdirs: boolean;
  concurrency: 1|2; theme: 'dark'|'light'; locale: 'ja'|'en';
}
```

---

## 14. テスト方針

- **単体（Vitest）**: 命名規則ユーティリティ、キューの状態遷移、設定マージ、エンジンアダプタのI/O整形。
- **結合**: テスト用小画像で Worker 往復（入力→透過PNG出力、アルファ存在を検証）。
- **E2E（Playwright for Electron, 後期）**: 開く→除去→保存 の一連、バッチ。
- **ヘッドレス検証**: バッチ処理をコマンド的に回す簡易スクリプト（CIで回帰確認）。
- ロジックが描画非依存なので **描画なしでテスト可能**（§4の分離方針の効用）。

---

## 15. ビルド・配布

- **開発**: `electron-vite dev`（HMR）。
- **パッケージ**: electron-builder（**Windows 専用**）。
  - Windows: NSIS インストーラ（+ 署名は後日）／portable も可
  - mac / Linux ターゲットは設定しない（対象外）
- **同梱物**: `resources/models/`（モデル・WASM）を `extraResources` で同梱（§5.3）。
- **自動更新（後期）**: electron-updater + 署名済み配布。
- インストーラ容量はモデル分増える（数十MB）。配布サイズ最適化は §17。

---

## 16. 開発フェーズ / ロードマップ

| Phase | 内容 | 完了条件 |
|---|---|---|
| **0 足場** | electron-vite + React + TS 雛形、セキュア窓、Hello | 起動して空UIが出る／Lint通過 |
| **1 MVP** | 1枚 開く→オフライン除去→透過PNG保存。Worker+ImglyEngine、モデルローカル同梱 | ネット切断でも1枚処理・保存できる |
| **2 体験** | D&D、市松+比較スライダ、**反転(左右/上下)**、設定(品質/端末)、ダーク/ライト、進捗表示 | 主要UXが快適に動く |
| **3 バッチ** | 複数追加→キュー→フォルダ書き出し、命名規則、キャンセル/リトライ、進捗集計 | 10枚を一括処理・保存できる |
| **4 配布** | electron-builder(NSIS)、アイコン、i18n(ja/en)、(任意)自動更新 | 署名前のインストーラが配れる |
| **5+ 拡張** | エンジン差し替え(OnnxEngine/CloudEngine)、将来機能の素地 | 抽象境界を壊さず追加できる |

> まず **Phase 0→1** を最短で通し、オフライン除去を1枚成立させることを最優先にする。

---

## 17. リスクと対策

| リスク | 影響 | 対策 |
|---|---|---|
| モデル初回ロードが重い/ネット依存 | 起動が遅い・オフラインで失敗 | **ローカル同梱 + app:// 配信**（§5.3）、進捗表示、常駐キャッシュ |
| 低スペックで遅い | 体感品質低下 | `fast(quint8)` モデル + WebGPU、処理解像度上限（将来） |
| 巨大画像でメモリ不足 | クラッシュ | 解像度上限・直列処理・ObjectURL解放 |
| Electron のセキュリティ事故 | 重大 | §11 を厳守、IPC入力検証、CSP、ローカル資産のみ |
| 配布サイズ増（モデル同梱） | DL負担 | quint8主体・不要モデル除外・必要なら初回のみDL同意オプション |
| `@imgly/...` のAPI差異 | 実装手戻り | 着手時に実バージョンのAPIを確認し本書を更新 |
| クロスプラットフォーム差 | 不具合 | パス処理はMainに集約、CIで各OSビルド（後期） |

---

## 18. 未決定事項（要確認）

- [x] **正式アプリ名** → **Vault Breaker Program**（確定）
- [x] 対応OS → **Windows 専用**（確定）
- [x] 出力形式 → **PNG固定**（確定）
- [x] 反転機能 → **左右/上下フリップを実装**（確定）
- [ ] バッチ以外の将来機能の優先順位（手動レタッチ / 背景差し替え / 画像編集 など）
- [ ] 配布方法（自前配布 / ストア）と署名・公証の要否時期
- [ ] クラウドエンジン（remove.bg 等）を将来入れるか（入れるなら同意・課金フロー要設計）

---

## 18.9 実装メモ（確定した技術判断・既知の制約）

- **エンジン**: `@imgly/background-removal` を Web Worker 内で使用。入力Blobは `application/octet-stream` で渡し、内部の `createImageBitmap` に実フォーマットを自動判定させる（png/jpeg/webp 等すべて対応）。
- **既定端末は CPU(WASM)**。`app.commandLine.appendSwitch('enable-features','SharedArrayBuffer')` で SAB を有効化し CPU 推論をマルチスレッド化（COOP/COEP は使わない）。
- **WebGPU は実験的**。onnxruntime-web の WebGPU カーネルが `shader-f16` 拡張を要求するため、非対応環境ではシェーダ生成に失敗し結果が壊れる（全面透過）。`shader-f16` を確認できない場合は CPU にフォールバック。`auto`/`cpu` は常に CPU。
- **オフラインモデル同梱**: CDN マニフェスト(`resources.json`)に従い chunk(ハッシュ名)を `resources/models/` に取得（`npm run prepare:models`）→ `app://models/` で配信し `publicPath` に指定。既定同梱は wasm(cpu/gpu) + isnet_fp16 + isnet_quint8（約160MB）。高品質 isnet(168MB) は `--all` で追加。
- **除去エンジンは2系統**:
  - **BiRefNet(高品質・既定)**: onnx-community/BiRefNet_lite(MIT, fp16 110MB) を **onnxruntime-node**(ネイティブ) で Main 実行。前処理(1024²・ImageNet正規化)/後処理(マスク→アルファ合成)は Renderer の canvas、推論は IPC 委譲。remove.bg 級。約12秒/枚(CPU)。
  - **ISNet(高速)**: @imgly/background-removal(WASM/Worker)。約2秒/枚。フォールバック兼用。
  - BiRefNet は ort-web(WASM) では一部opが非対応で動かないため、ネイティブ onnxruntime-node を採用。配布は asarUnpack + files で win-x64 のみ同梱。
- **品質オプション(ISNet時)**: 高速(quint8) / 標準(fp16)。
- **白フチ除去(defringe: off/normal/strong)**: 髪などの縁の白フチ・半透明モヤを2段階で除去。①色デコンタミ: 半透明エッジ(alpha<216)のRGBを近傍の不透明色でブリード（背景色非依存）②アルファ黒点リフト(normal=0.4 / strong=0.6)で薄い半透明モヤを除去（アルファを下げる方向のみ＝白残り副作用なし）。既定=strong。明るい背景(チェッカーボード等)で効果確認。検証は scripts/preview.mjs（`checker`合成・CROP/SCALE/LIFT対応）。
- **自己診断**: `VBP_SELFTEST_IN/OUT` 環境変数で、ウィンドウ非表示のままサンプル画像を処理し透過率・反転PNGの健全性を検証して終了（`npm run selftest`）。
- **検証結果**（CPU）: サンプルで透過率 0.67〜0.69（前景保持）・反転OK・1枚あたり約6〜7秒。

## 19. 用語集

| 用語 | 意味 |
|---|---|
| 透過PNG | アルファチャンネル付きPNG。背景が透明 |
| エンジン | 背景除去の実処理実装（`IRemovalEngine`）。差し替え可能 |
| ImglyEngine | 既定の除去エンジン（`@imgly/background-removal`） |
| ジョブ / キュー | 1枚の処理単位 / その待ち行列（バッチの基盤） |
| Worker | Renderer から起動する Web Worker。推論を隔離実行 |
| 市松模様 | 透過を視認するためのチェッカーボード背景 |
| app:// | モデル等ローカル資産を配信する独自プロトコル（オフライン用） |

---

### 付録: 推奨 `.gitignore`（program/ 用）
```
node_modules/
dist/
out/
release/
*.log
.DS_Store
# モデルは容量大。配布同梱はするが、巨大バイナリの直コミットは方針次第
# resources/models/
```
