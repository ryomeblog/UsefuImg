// onnxruntime-node で BiRefNet が動くか単体確認（ランダム入力でop対応と推論時間を見る）。
import ort from 'onnxruntime-node'

const model = process.argv[2] || 'resources/models/birefnet/model.onnx'
console.log('loading', model, '...')
const t0 = Date.now()
const session = await ort.InferenceSession.create(model, { executionProviders: ['cpu'] })
console.log('session created in', Date.now() - t0, 'ms')
console.log('inputs :', session.inputNames)
console.log('outputs:', session.outputNames)

const data = new Float32Array(1 * 3 * 1024 * 1024)
for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
const tensor = new ort.Tensor('float32', data, [1, 3, 1024, 1024])
const feeds = { [session.inputNames[0]]: tensor }

const t1 = Date.now()
const out = await session.run(feeds)
console.log('inference took', Date.now() - t1, 'ms')
for (const n of session.outputNames) {
  const o = out[n]
  if (o) console.log('output', n, 'dims', o.dims, 'type', o.type)
}
console.log('OK: BiRefNet runs on onnxruntime-node')
