import { app, BrowserWindow, shell } from 'electron'
import { join } from 'node:path'

export function createMainWindow(opts: { show?: boolean } = {}): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 980,
    minHeight: 640,
    backgroundColor: '#16181d',
    show: false,
    title: 'Vault Breaker Program',
    // パッケージ後は build/icon.ico を焼き込んだ実行ファイル自体のアイコンが使われる。
    // 未パッケージ時（開発時）のタスクバー表示用に resources/icon.png を明示する。
    icon: app.isPackaged ? undefined : join(app.getAppPath(), 'resources', 'icon.png'),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  })

  const show = opts.show !== false
  win.once('ready-to-show', () => {
    if (show) win.show()
  })

  // 外部リンクは既定ブラウザへ、window.open は拒否
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devUrl) {
    win.loadURL(devUrl)
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
  return win
}
