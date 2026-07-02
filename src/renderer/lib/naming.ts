export function baseName(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(0, dot) : name
}

export function ensurePng(name: string): string {
  return /\.png$/i.test(name) ? name : name + '.png'
}

export function sanitize(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, '_')
}

// パターン例: "{name}_nobg" -> "<元名>_nobg.png"
export function applyNaming(pattern: string, originalName: string): string {
  const out = (pattern || '{name}_nobg').replace('{name}', baseName(originalName))
  return ensurePng(sanitize(out))
}
