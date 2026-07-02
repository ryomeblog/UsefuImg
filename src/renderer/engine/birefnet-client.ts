// BiRefNet 用クライアント（Renderer側）。前処理/後処理は canvas で行い、
// 推論本体は window.api.birefnetInfer 経由で Main(onnxruntime-node) に委譲する。
import { applyDefringe } from './postprocess'
import type { DefringeLevel } from '../../shared/engine/types'

const SIZE = 1024
const MEAN = [0.485, 0.456, 0.406] // ImageNet
const STD = [0.229, 0.224, 0.225]

export interface BiRefClientResult {
  output: Uint8Array
  width: number
  height: number
}

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x))
}

export async function birefnetRemove(
  bytes: Uint8Array,
  defringe: DefringeLevel,
  onProgress?: (ratio: number, stage: string) => void
): Promise<BiRefClientResult> {
  onProgress?.(0.05, 'preprocess')
  const bmp = await createImageBitmap(new Blob([bytes as BlobPart], { type: 'application/octet-stream' }))
  const W = bmp.width
  const H = bmp.height

  // 前処理: 1024x1024 リサイズ → 正規化 → CHW float32
  const inCanvas = new OffscreenCanvas(SIZE, SIZE)
  const ictx = inCanvas.getContext('2d', { willReadFrequently: true })!
  ictx.drawImage(bmp, 0, 0, SIZE, SIZE)
  const px = ictx.getImageData(0, 0, SIZE, SIZE).data
  const plane = SIZE * SIZE
  const chw = new Float32Array(3 * plane)
  for (let i = 0; i < plane; i++) {
    chw[i] = (px[i * 4] / 255 - MEAN[0]) / STD[0]
    chw[plane + i] = (px[i * 4 + 1] / 255 - MEAN[1]) / STD[1]
    chw[2 * plane + i] = (px[i * 4 + 2] / 255 - MEAN[2]) / STD[2]
  }

  // 推論（Main の onnxruntime-node）
  onProgress?.(0.2, 'infer')
  const res = await window.api.birefnetInfer(chw, [1, 3, SIZE, SIZE])
  if (!res.ok) {
    bmp.close()
    throw new Error(res.error)
  }
  onProgress?.(0.85, 'compose')

  const dims = res.dims
  const mw = dims[dims.length - 1] || SIZE
  const mh = dims[dims.length - 2] || SIZE
  const mdata = res.data

  // sigmoid 要否（0..1 を外れていればロジット）
  let mn = Infinity
  let mx = -Infinity
  for (let i = 0; i < mdata.length; i++) {
    const v = mdata[i]
    if (v < mn) mn = v
    if (v > mx) mx = v
  }
  const needSig = mn < -0.01 || mx > 1.01

  // マスクをグレースケール ImageData → 元解像度へスムーズ拡大
  const maskImg = new ImageData(mw, mh)
  for (let i = 0; i < mw * mh; i++) {
    let v = mdata[i]
    if (needSig) v = sigmoid(v)
    const a = v < 0 ? 0 : v > 1 ? 255 : Math.round(v * 255)
    maskImg.data[i * 4] = a
    maskImg.data[i * 4 + 1] = a
    maskImg.data[i * 4 + 2] = a
    maskImg.data[i * 4 + 3] = 255
  }
  const maskCanvas = new OffscreenCanvas(mw, mh)
  maskCanvas.getContext('2d')!.putImageData(maskImg, 0, 0)

  const fullMask = new OffscreenCanvas(W, H)
  const fmctx = fullMask.getContext('2d', { willReadFrequently: true })!
  fmctx.imageSmoothingEnabled = true
  fmctx.imageSmoothingQuality = 'high'
  fmctx.drawImage(maskCanvas, 0, 0, W, H)
  const fmData = fmctx.getImageData(0, 0, W, H).data

  // 元画像RGB + マスクをアルファとして合成
  const outCanvas = new OffscreenCanvas(W, H)
  const octx = outCanvas.getContext('2d', { willReadFrequently: true })!
  octx.drawImage(bmp, 0, 0)
  const oImg = octx.getImageData(0, 0, W, H)
  for (let p = 0; p < W * H; p++) oImg.data[p * 4 + 3] = fmData[p * 4]
  octx.putImageData(oImg, 0, 0)
  bmp.close()

  let blob = await outCanvas.convertToBlob({ type: 'image/png' })
  if (defringe === 'normal' || defringe === 'strong') {
    blob = await applyDefringe(blob, defringe)
  }

  onProgress?.(0.98, 'encode')
  const output = new Uint8Array(await blob.arrayBuffer())
  return { output, width: W, height: H }
}
