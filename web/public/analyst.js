import { pipeline, env } from './runtime/transformers.min.js'
env.allowLocalModels = false
env.backends.onnx.wasm.numThreads = 1
env.backends.onnx.wasm.wasmPaths = new URL('./runtime/', self.location.href).href
let encoder, whisper
let cachedKey, vectors
async function rank({query, passages}) {
  encoder ??= await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2',
    {dtype:'q8', revision:'751bff37182d3f1213fa05d7196b954e230abad9'})
  const encode = async texts => (await encoder(texts, {pooling:'mean',normalize:true})).tolist()
  const key = JSON.stringify(passages)
  if (cachedKey !== key) {
    const rows = []
    for (let i=0; i<passages.length; i+=4) rows.push(...await encode(passages.slice(i,i+4)))
    vectors = rows
    cachedKey = key
  }
  const [question] = await encode([query.slice(0,512)])
  return vectors.map((v,index) => ({index,score:v.reduce((s,x,i)=>s+x*question[i],0)}))
    .sort((a,b)=>b.score-a.score).slice(0,3)
}
async function transcribe(samples) {
  whisper ??= await pipeline('automatic-speech-recognition','Xenova/whisper-tiny.en',
    {dtype:'q8',revision:'79fb389fc764e7c395bd330e9531d9d32ada7049'})
  return (await whisper(samples)).text.trim()
}
self.onmessage = async ({data}) => {
  try {
    const result = data.samples ? await transcribe(data.samples) : await rank(data)
    self.postMessage({id:data.id,result})
  } catch (error) {
    self.postMessage({id:data.id,error:String(error.message).slice(0,160)})
  }
}
