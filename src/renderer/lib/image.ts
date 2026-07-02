import type { FlipState } from '../../shared/engine/types'

// 透過PNGに上下左右反転を焼き込んで PNG バイト列を返す（反転なしなら元データをそのまま返す）
export async function exportPng(bytes: Uint8Array, flip: FlipState): Promise<Uint8Array> {
  if (!flip.h && !flip.v) return bytes
  const bmp = await createImageBitmap(new Blob([bytes as BlobPart], { type: 'image/png' }))
  try {
    const canvas = new OffscreenCanvas(bmp.width, bmp.height)
    const ctx = canvas.getContext('2d')
    if (!ctx) return bytes
    ctx.translate(flip.h ? bmp.width : 0, flip.v ? bmp.height : 0)
    ctx.scale(flip.h ? -1 : 1, flip.v ? -1 : 1)
    ctx.drawImage(bmp, 0, 0)
    const out = await canvas.convertToBlob({ type: 'image/png' })
    return new Uint8Array(await out.arrayBuffer())
  } finally {
    bmp.close()
  }
}

// 自己診断用: 透過ピクセルの割合と寸法を返す
export async function transparentRatio(
  bytes: Uint8Array
): Promise<{ ratio: number; width: number; height: number }> {
  const bmp = await createImageBitmap(new Blob([bytes as BlobPart]))
  try {
    const canvas = new OffscreenCanvas(bmp.width, bmp.height)
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bmp, 0, 0)
    const { data } = ctx.getImageData(0, 0, bmp.width, bmp.height)
    let transparent = 0
    const total = data.length / 4
    for (let i = 3; i < data.length; i += 4) if (data[i] < 16) transparent++
    return { ratio: total ? transparent / total : 0, width: bmp.width, height: bmp.height }
  } finally {
    bmp.close()
  }
}

// 検証用: 透過結果を単色背景に合成して不透明PNGにする（除去された箇所が背景色で見える）
export async function compositeOver(bytes: Uint8Array, color = '#ff00ff'): Promise<Uint8Array> {
  const bmp = await createImageBitmap(new Blob([bytes as BlobPart], { type: 'image/png' }))
  try {
    const canvas = new OffscreenCanvas(bmp.width, bmp.height)
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = color
    ctx.fillRect(0, 0, bmp.width, bmp.height)
    ctx.drawImage(bmp, 0, 0)
    const out = await canvas.convertToBlob({ type: 'image/png' })
    return new Uint8Array(await out.arrayBuffer())
  } finally {
    bmp.close()
  }
}
