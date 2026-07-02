// 透過結果の後処理: エッジ白フチ除去（defringe）。エンジン非依存で共通利用する。
// 処理順序: ① 逆合成 → ② 色ブリード → ③ アルファ黒点リフト → ④ 残留白汚染透明化

const LIFT: Record<'normal' | 'strong', number> = { normal: 0.4, strong: 0.6 }

// ① 逆合成: 白背景との合成 `C = fg*a + white*(1-a)` を逆算して前景色を復元
function uncontaminate(d: Uint8ClampedArray): void {
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3]
    if (a < 8 || a > 247) continue
    const alpha = a / 255
    const bg = 255
    d[i] = Math.max(0, Math.min(255, Math.round((d[i] - bg * (1 - alpha)) / alpha)))
    d[i + 1] = Math.max(0, Math.min(255, Math.round((d[i + 1] - bg * (1 - alpha)) / alpha)))
    d[i + 2] = Math.max(0, Math.min(255, Math.round((d[i + 2] - bg * (1 - alpha)) / alpha)))
  }
}

// ② 色ブリード: 不透明部(alpha>=180)から近傍の半透明画素へ色を拡散
function bleedEdges(d: Uint8ClampedArray, width: number, height: number, radius: number): void {
  const N = width * height
  const known = new Uint8Array(N)
  for (let i = 0; i < N; i++) if (d[i * 4 + 3] >= 180) known[i] = 1
  for (let it = 0; it < radius; it++) {
    const add: number[] = []
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const p = y * width + x
        if (known[p] || d[p * 4 + 3] === 0) continue
        let r = 0,
          g = 0,
          b = 0,
          n = 0
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy
          if (yy < 0 || yy >= height) continue
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx
            if (xx < 0 || xx >= width) continue
            const q = yy * width + xx
            if (known[q]) {
              r += d[q * 4]
              g += d[q * 4 + 1]
              b += d[q * 4 + 2]
              n++
            }
          }
        }
        if (n > 0) {
          d[p * 4] = (r / n) | 0
          d[p * 4 + 1] = (g / n) | 0
          d[p * 4 + 2] = (b / n) | 0
          add.push(p)
        }
      }
    }
    for (const p of add) known[p] = 1
  }
}

export async function applyDefringe(blob: Blob, level: 'normal' | 'strong'): Promise<Blob> {
  const bmp = await createImageBitmap(blob)
  try {
    const canvas = new OffscreenCanvas(bmp.width, bmp.height)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return blob
    ctx.drawImage(bmp, 0, 0)
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const d = img.data

    // ① 逆合成
    uncontaminate(d)
    // ② 色ブリード（解像度に応じた半径）
    const radius = Math.min(8, Math.max(3, Math.round(Math.max(bmp.width, bmp.height) / 400)))
    bleedEdges(d, canvas.width, canvas.height, radius)
    // ③ アルファ黒点リフト
    const lo = LIFT[level]
    const span = 1 - lo
    for (let i = 3; i < d.length; i += 4) {
      let a = (d[i] / 255 - lo) / span
      a = a < 0 ? 0 : a > 1 ? 1 : a
      d[i] = (a * 255) | 0
    }
    // ④ 残留白汚染透明化（高輝度・低彩度の半透明画素を透明に）
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3]
      if (a < 8 || a > 239) continue
      const r = d[i] / 255,
        g = d[i + 1] / 255,
        b = d[i + 2] / 255
      const mx = Math.max(r, g, b),
        mn = Math.min(r, g, b)
      const lum = (mx + mn) / 2
      const sat = mx === mn ? 0 : lum < 0.5 ? (mx - mn) / (mx + mn) : (mx - mn) / (2 - mx - mn)
      if (lum > 0.82 && sat < 0.12) d[i + 3] = 0
    }

    ctx.putImageData(img, 0, 0)
    return await canvas.convertToBlob({ type: 'image/png' })
  } finally {
    bmp.close()
  }
}
