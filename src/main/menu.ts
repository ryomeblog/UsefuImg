import { Menu, BrowserWindow, type MenuItemConstructorOptions } from 'electron'
import { IPC } from '../shared/ipc-contract'

export function buildMenu(win: BrowserWindow): void {
  const send = (action: string) => win.webContents.send(IPC.menuAction, action)

  const template: MenuItemConstructorOptions[] = [
    {
      label: 'ファイル',
      submenu: [
        { label: '画像を開く...', accelerator: 'CmdOrCtrl+O', click: () => send('open') },
        { label: '保存...', accelerator: 'CmdOrCtrl+S', click: () => send('save') },
        { label: '一括保存...', accelerator: 'CmdOrCtrl+Shift+S', click: () => send('save-all') },
        { type: 'separator' },
        { label: '終了', role: 'quit' }
      ]
    },
    {
      label: '編集',
      submenu: [
        { label: '背景除去を実行', accelerator: 'CmdOrCtrl+R', click: () => send('run') },
        { type: 'separator' },
        { label: '左右反転', accelerator: 'CmdOrCtrl+H', click: () => send('flip-h') },
        { label: '上下反転', accelerator: 'CmdOrCtrl+J', click: () => send('flip-v') },
        { type: 'separator' },
        { label: '設定...', accelerator: 'CmdOrCtrl+,', click: () => send('settings') }
      ]
    },
    {
      label: '表示',
      submenu: [
        // role:'reload' のデフォルトショートカットは Ctrl+R で「背景除去(Ctrl+R)」と衝突するため
        // 独自ラベル+加速子でリマップする（開発時のみ必要なため F5 に変更）
        { label: 'ページリロード', accelerator: 'F5', role: 'reload' },
        { label: '強制リロード', accelerator: 'Shift+F5', role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { label: 'テーマ切替', click: () => send('toggle-theme') },
        { role: 'togglefullscreen' }
      ]
    }
  ]

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}
