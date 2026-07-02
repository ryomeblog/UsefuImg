import { app, BrowserWindow, ipcMain, session } from 'electron'
import { readFile, writeFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { registerSchemes, registerAppProtocol } from './protocol'
import { registerIpc } from './ipc'
import { createMainWindow } from './windows'
import { buildMenu } from './menu'

// 標準出力/標準エラーが未接続(GUI起動)やパイプ切断の状態でも、console 書き込みの
// EPIPE 例外でアプリが落ちないようにする。これが無いと「A JavaScript error occurred
// in the main process / EPIPE: broken pipe」ダイアログでクラッシュする。
process.stdout.on('error', () => {})
process.stderr.on('error', () => {})

// onnxruntime-web のマルチスレッドWASMには SharedArrayBuffer が必須。
// crossOriginIsolation(COOP/COEP) を強制する代わりに、ローカル専用アプリとして
// SharedArrayBuffer を有効化する（無効だとスレッドが競合し推論結果が壊れる）。
app.commandLine.appendSwitch('enable-features', 'SharedArrayBuffer')

// app:// は ready 前に登録する必要がある
registerSchemes()

const selftestIn = process.env['VBP_SELFTEST_IN']
const selftestOut = process.env['VBP_SELFTEST_OUT']
const selftestViz = process.env['VBP_SELFTEST_VIZ']
const selftestQuality = process.env['VBP_SELFTEST_QUALITY']
const selftestDevice = process.env['VBP_SELFTEST_DEVICE']
const selftestDefringe = process.env['VBP_SELFTEST_DEFRINGE']
const selftestEngine = process.env['VBP_SELFTEST_ENGINE']
const isSelftest = !!selftestIn

if (!app.requestSingleInstanceLock() && !isSelftest) {
  app.quit()
} else {
  let mainWindow: BrowserWindow | null = null

  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.whenReady().then(async () => {
    registerAppProtocol()
    setupCsp()
    registerIpc()
    mainWindow = createMainWindow({ show: !isSelftest })
    buildMenu(mainWindow)
    if (isSelftest) await runSelftest(mainWindow)

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createMainWindow()
        buildMenu(mainWindow)
      }
    })
  })

  app.on('window-all-closed', () => {
    app.quit()
  })
}

function setupCsp(): void {
  const dev = !app.isPackaged
  const csp = dev
    ? "default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob: app: http://localhost:* ws://localhost:*; img-src 'self' data: blob: app:; connect-src 'self' data: blob: app: http://localhost:* ws://localhost:*; worker-src 'self' blob: app:; script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob: app: http://localhost:*; style-src 'self' 'unsafe-inline'; font-src 'self' data:;"
    : "default-src 'self'; img-src 'self' data: blob: app:; connect-src 'self' data: blob: app:; worker-src 'self' blob: app:; script-src 'self' 'wasm-unsafe-eval' blob: app:; style-src 'self' 'unsafe-inline'; font-src 'self' data:;"
  session.defaultSession.webRequest.onHeadersReceived((details, cb) => {
    cb({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp]
      }
    })
  })
}

// ヘッドレス自己診断: サンプル画像を除去し、透過率を検証して終了する
async function runSelftest(win: BrowserWindow): Promise<void> {
  const fail = (msg: string): void => {
    console.error('[selftest] FAIL', msg)
    app.exit(1)
  }
  try {
    const bytes = await readFile(selftestIn as string)
    const name = basename(selftestIn as string)

    ipcMain.handleOnce(
      'selftest:done',
      async (
        _e,
        out: Uint8Array,
        stats: { transparentRatio: number; width: number; height: number; flipOk: boolean },
        viz?: Uint8Array
      ) => {
        try {
          if (!stats.flipOk) {
            fail('flip produced an invalid PNG')
            return true
          }
          if (selftestOut) await writeFile(selftestOut, Buffer.from(out))
          if (selftestViz && viz) await writeFile(selftestViz, Buffer.from(viz))
          console.log(
            `[selftest] OK transparentRatio=${stats.transparentRatio.toFixed(3)} size=${stats.width}x${stats.height} bytes=${out.byteLength} flipOk=${stats.flipOk}`
          )
          if (selftestOut) console.log('[selftest] wrote', selftestOut)
          if (selftestViz && viz) console.log('[selftest] wrote viz', selftestViz)
          app.exit(0)
        } catch (e) {
          fail('write failed: ' + String(e))
        }
        return true
      }
    )
    ipcMain.handleOnce('selftest:fail', async (_e, msg: string) => {
      fail(msg)
      return true
    })

    const send = (): void => {
      win.webContents.send('selftest:run', {
        bytes: new Uint8Array(bytes),
        name,
        quality: selftestQuality,
        device: selftestDevice,
        defringe: selftestDefringe,
        engine: selftestEngine
      })
    }
    if (win.webContents.isLoading()) {
      win.webContents.once('did-finish-load', send)
    } else {
      send()
    }
    setTimeout(() => fail('timeout (180s)'), 180000)
  } catch (e) {
    fail(String(e))
  }
}
