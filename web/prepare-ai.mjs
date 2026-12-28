import {mkdirSync,copyFileSync} from 'node:fs'
mkdirSync('public/runtime',{recursive:true})
for (const file of ['transformers.min.js','ort-wasm-simd-threaded.jsep.mjs','ort-wasm-simd-threaded.jsep.wasm']) {
  copyFileSync('node_modules/@huggingface/transformers/dist/'+file,'public/runtime/'+file)
}
