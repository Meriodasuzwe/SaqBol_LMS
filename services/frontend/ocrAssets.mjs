import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

// Only these local, version-locked npm files are public. No install-time download script.
const files = new Map([
  ['tesseract.esm.min.js','tesseract.js/dist/tesseract.esm.min.js'],
  ['worker.min.js','tesseract.js/dist/worker.min.js'],
  ['tesseract-core-lstm.wasm.js','tesseract.js-core/tesseract-core-lstm.wasm.js'],
  ['LICENSE.md','tesseract.js/LICENSE.md'],
  ['core-LICENSE.txt','tesseract.js-core/LICENSE'],
  ['worker.min.js.LICENSE.txt','tesseract.js/dist/worker.min.js.LICENSE.txt'],
  ['tesseract.min.js.LICENSE.txt','tesseract.js/dist/tesseract.min.js.LICENSE.txt'],
  ...['kaz','rus','eng'].map(lang=>[lang+'.traineddata.gz',
    '@tesseract.js-data/'+lang+'/4.0.0_best_int/'+lang+'.traineddata.gz']),
].map(([name,path])=>['ocr/v7/'+name, fileURLToPath(new URL('./node_modules/'+path,import.meta.url))]));

export function ocrAssets(){
  return {
    name:'saqbol-local-ocr',
    configureServer(server){
      server.middlewares.use((req,res,next)=>{
        const key=req.url.split('?')[0].slice(1);
        const source=files.get(key);
        if(!source)return next();
        try {
          const bytes=readFileSync(source);
          res.setHeader('Content-Type',key.endsWith('.js')?'text/javascript':'application/octet-stream');
          res.setHeader('Cache-Control','private, max-age=86400');
          res.end(bytes);
        } catch {res.writeHead(404).end()}
      });
    },
    generateBundle(){
      for(const [fileName,path] of files){
        this.emitFile({type:'asset',fileName,source:readFileSync(path)});
      }
    },
  };
}
