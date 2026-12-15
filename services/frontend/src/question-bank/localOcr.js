import {toPixels} from './shotRegion.js';

// Process the existing IndexedDB image in the current browser. Nothing is posted.
async function prepareText(encoded,region){
  const img=new Image();
  img.src='data:image/webp;base64,'+encoded;
  await img.decode();
  const canvas=document.createElement('canvas');
  const [x,y,width,height]=toPixels(region,img.naturalWidth,img.naturalHeight);
  const scale=Math.min(2,2600/Math.max(width,height));
  canvas.width=Math.round(width*scale);
  canvas.height=Math.round(height*scale);
  const ctx=canvas.getContext('2d');
  ctx.filter='grayscale(100%) contrast(155%)';
  ctx.drawImage(img,x,y,width,height,0,0,canvas.width,canvas.height);
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Image decode')),'image/png'));
}

export async function recognizeShot(encoded,language,signal,onProgress,region){
  const base=new URL('/ocr/v7/',location.origin).href;
  const moduleUrl=base+'tesseract.esm.min.js';
  const [{default:Tesseract},picture]=await Promise.all([
    import(/* @vite-ignore */ moduleUrl),prepareText(encoded,region),
  ]);
  signal.throwIfAborted();
  let worker,closed=false;
  let fail;
  const interrupted=new Promise((_,reject)=>{fail=reject});
  const abort=()=>fail(Error('Cancelled'));
  signal.addEventListener('abort',abort,{once:true});
  const timer=setTimeout(abort,90000);
  try {
    const setup=Tesseract.createWorker(language==='kk'?'kaz+eng':'rus+eng',1,{
      workerPath:base+'worker.min.js',
      corePath:base+'tesseract-core-lstm.wasm.js',
      langPath:base,
      workerBlobURL:false,
      cacheMethod:'none',
      errorHandler:fail,
      logger:({status,progress})=>{
        if(!closed && status==='recognizing text')onProgress(Math.round(100*progress));
      },
    }).then(instance=>{
      if(closed)return instance.terminate();
      worker=instance;
    });
    await Promise.race([setup,interrupted]);
    const result=await Promise.race([
      worker.recognize(picture,{tessedit_pageseg_mode:'6',preserve_interword_spaces:'1'}),
      interrupted,
    ]);
    return result.data.text.trim();
  } finally {
    closed=true;
    clearTimeout(timer);
    signal.removeEventListener('abort',abort);
    await worker?.terminate();
  }
}
