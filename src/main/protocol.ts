import { app, protocol, net } from 'electron'
import { join } from 'node:path'
import { existsSync, readdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

// app:// を fetch 可能・standard・secure として登録（app ready 前に呼ぶ）
export function registerSchemes(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'app',
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        bypassCSP: false,
        stream: true
      }
    }
  ])
}

// 同梱モデルの所在: 配布時は resources/models、開発時は <root>/resources/models
export function modelsDir(): string {
  if (app.isPackaged) return join(process.resourcesPath, 'models')
  return join(app.getAppPath(), 'resources', 'models')
}

export function hasModels(): boolean {
  try {
    return existsSync(modelsDir()) && readdirSync(modelsDir()).length > 0
  } catch {
    return false
  }
}

// app://models/<file> -> resources/models/<file>
export function registerAppProtocol(): void {
  protocol.handle('app', async (request) => {
    try {
      const url = new URL(request.url)
      if (url.hostname === 'models') {
        const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '')
        // パストラバーサル防止
        if (rel.includes('..')) return new Response('Forbidden', { status: 403 })
        const filePath = join(modelsDir(), rel)
        return net.fetch(pathToFileURL(filePath).toString())
      }
      return new Response('Not found', { status: 404 })
    } catch (e) {
      return new Response('Error: ' + String(e), { status: 500 })
    }
  })
}
