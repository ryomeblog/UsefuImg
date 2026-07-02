// 透過PNGを単色背景に合成して不透明PNGを書き出す（透過/白残りの目視確認用）。
// 使い方: node scripts/preview.mjs <in.png> [bgHex=#303030] [out.png]
import { readFileSync, writeFileSync } from 'node:fs'
import zlib from 'node:zlib'

function decode(buf) {
  let pos = 8,
    width = 0,
    height = 0,
    colorType = 0,
    bitDepth = 0
  const idat = []
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos)
    const type = buf.toString('ascii', pos + 4, pos + 8)
    const data = buf.subarray(pos + 8, pos + 8 + len)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      bitDepth = data[8]
      colorType = data[9]
    } else if (type === 'IDAT') idat.push(data)
    else if (type === 'IEND') break
    pos += 12 + len
  }
  if (colorType !== 6 || bitDepth !== 8) throw new Error('expected RGBA8 PNG')
  const raw = zlib.inflateSync(Buffer.concat(idat))
  const ch = 4,
    stride = width * ch
  const out = Buffer.alloc(height * stride)
  const paeth = (a, b, c) => {
    const p = a + b - c
    const pa = Math.abs(p - a),
      pb = Math.abs(p - b),
      pc = Math.abs(p - c)
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c
  }
  let p = 0
  for (let y = 0; y < height; y++) {
    const ft = raw[p++]
    for (let x = 0; x < stride; x++) {
      const v = raw[p++]
      const a = x >= ch ? out[y * stride + x - ch] : 0
      const b = y > 0 ? out[(y - 1) * stride + x] : 0
      const c = x >= ch && y > 0 ? out[(y - 1) * stride + x - ch] : 0
      let r
      switch (ft) {
        case 1:
          r = v + a
          break
        case 2:
          r = v + b
          break
        case 3:
          r = v + ((a + b) >> 1)
          break
        case 4:
          r = v + paeth(a, b, c)
          break
        default:
          r = v
      }
      out[y * stride + x] = r & 0xff
    }
  }
  return { width, height, data: out }
}

const crcTable = (() => {
  const t = []
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()
function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const t = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])))
  return Buffer.concat([len, t, data, crc])
}
function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const stride = width * 4
  const raw = Buffer.alloc(height * (stride + 1))
  for (let y = 0; y < height; y++) rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride)
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

const [, , inPng, bgHex = '#303030', outArg] = process.argv
const out = outArg ?? 'selftest-output/preview.png'
const m = /^#?([0-9a-f]{6})$/i.exec(bgHex)
const bg = m ? [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16)] : [48, 48, 48]
const dec = decode(readFileSync(inPng))
let { width, height, data } = dec
// 任意: LIFT=lo でアルファ黒点リフト（薄い半透明を除去）。alpha'=(a-lo)/(1-lo)
const lift = parseFloat(process.env.LIFT || '0')
if (lift > 0) {
  const span = 1 - lift
  for (let i = 3; i < data.length; i += 4) {
    let a = (data[i] / 255 - lift) / span
    a = a < 0 ? 0 : a > 1 ? 1 : a
    data[i] = (a * 255) | 0
  }
}
const checker = bgHex === 'checker'
for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4
    const a = data[i + 3] / 255
    let br, bgc, bb
    if (checker) {
      const light = (((x >> 3) + (y >> 3)) & 1) === 0
      br = bgc = bb = light ? 255 : 204
    } else {
      br = bg[0]
      bgc = bg[1]
      bb = bg[2]
    }
    data[i] = Math.round(data[i] * a + br * (1 - a))
    data[i + 1] = Math.round(data[i + 1] * a + bgc * (1 - a))
    data[i + 2] = Math.round(data[i + 2] * a + bb * (1 - a))
    data[i + 3] = 255
  }
}

// 任意: CROP="fx,fy,fw,fh"(0-1の割合) で切り出し、SCALE=Nで最近傍拡大
if (process.env.CROP) {
  const [fx, fy, fw, fh] = process.env.CROP.split(',').map(Number)
  const cx = Math.floor(fx * width),
    cy = Math.floor(fy * height)
  const cw = Math.max(1, Math.floor(fw * width)),
    ch2 = Math.max(1, Math.floor(fh * height))
  const cropped = Buffer.alloc(cw * ch2 * 4)
  for (let y = 0; y < ch2; y++)
    data.copy(cropped, y * cw * 4, ((cy + y) * width + cx) * 4, ((cy + y) * width + cx + cw) * 4)
  data = cropped
  width = cw
  height = ch2
}
const scale = Math.max(1, parseInt(process.env.SCALE || '1', 10))
if (scale > 1) {
  const sw = width * scale,
    sh = height * scale
  const big = Buffer.alloc(sw * sh * 4)
  for (let y = 0; y < sh; y++)
    for (let x = 0; x < sw; x++) {
      const si = (Math.floor(y / scale) * width + Math.floor(x / scale)) * 4
      big.copy(big, 0, 0, 0) // no-op to satisfy lints
      data.copy(big, (y * sw + x) * 4, si, si + 4)
    }
  data = big
  width = sw
  height = sh
}
writeFileSync(out, encodePNG(width, height, data))
console.log(`composited over ${bgHex} ${width}x${height} -> ${out}`)
