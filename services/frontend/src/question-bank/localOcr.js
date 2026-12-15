import {toPixels} from './shotRegion.js';
import {deskew} from './ocrSkew.js';
import {splitQuestion} from './ocrFields.js';
import {answerRows,rowText,rowAnchors,technicalList} from './ocrRows.js';

// Process the existing IndexedDB image in the current browser. Nothing is posted.
async function prepareText(encoded,region){
  const img=new Image();
  img.src='data:image/webp;base64,'+encoded;
  await img.decode();
  const canvas=document.createElement('canvas');
  const [x,y,width,height]=toPixels(region,img.naturalWidth,img.naturalHeight);
  const scale=Math.min(4,2600/Math.max(width,height));
  canvas.width=Math.max(1,Math.round(width*scale));
  canvas.height=Math.max(1,Math.round(height*scale));
  const ctx=canvas.getContext('2d');
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(img,x,y,width,height,0,0,canvas.width,canvas.height);
  return deskew(canvas);
}

async function retryRows(canvas,original,recognize){
  const parsed=splitQuestion(original);
  if(parsed.choices.length===8 && parsed.choices.every(Boolean))return null;
  const {width,height}=canvas;
  const ctx=canvas.getContext('2d');
  const pixels=ctx.getImageData(0,0,width,height);
  const layout=answerRows(pixels);
  if(!layout)return null;
  const {rows,stemEnd}=layout;
  if(parsed.choices.length>rows.length||parsed.choices.filter(Boolean).length>=rows.length)return null;
  ctx.putImageData(pixels,0,0);
  // Keep labels and text but omit checkboxes, borders and blue highlights.
  const list=document.createElement('canvas');
  const pitch=rows[1].top-rows[0].top;
  list.width=width+48;
  list.height=pitch*rows.length;
  const listCtx=list.getContext('2d');
  listCtx.fillStyle='white';
  listCtx.fillRect(0,0,width,list.height);
  for(const row of rows){
    const pad=Math.round(Math.min((row.bottom-row.top)*.32,(pitch-row.bottom+row.top)*.22));
    row.top=Math.max(0,row.top-pad);
    row.bottom=Math.min(height,row.bottom+pad);
  }
  rows.forEach(({top,bottom,markerLeft,right},i)=>{
    const h=bottom-top;
    listCtx.drawImage(canvas,markerLeft,top,right-markerLeft,h,24,i*pitch+Math.floor((pitch-h)/2),right-markerLeft,h);
  });
  const crop=document.createElement('canvas');
  const pen=crop.getContext('2d');
  async function part(left,top,right,bottom,mode,technical=false){
    crop.width=right-left+32;
    crop.height=bottom-top+32;
    pen.fillStyle='white';
    pen.fillRect(0,0,crop.width,crop.height);
    pen.drawImage(canvas,left,top,right-left,bottom-top,16,16,right-left,bottom-top);
    return recognize(crop,mode,technical);
  }
  const stem=stemEnd?await part(0,0,width,stemEnd,'6'):'';
  const technical=technicalList(original);
  const cleaned=await recognize(list,'6',technical);
  const initial=rowAnchors(original,rows.length);
  const anchors=rowAnchors(cleaned,rows.length)||initial;
  if(!anchors)return null;
  const values=[];
  const review=[];
  for(const {top,bottom,left,right} of rows){
    const index=values.length;
    const first=initial?.get(index);
    const second=anchors.get(index);
    // Keep clear identifiers from the unfiltered pass. Never guess whether
    // a zero is a letter or an underscore belongs in a gap.
    const clear=technical&&first&&/^[A-Z][A-Z_]{3,}$/.test(first)&&!second?.includes(' ');
    const value=(clear?first:second)||await part(Math.max(0,left-4),top,right,bottom,'7',technical);
    if(!second || (first&&first!==second) || (technical&&/\d/.test(value)))review.push(index);
    values.push(value);
  }
  const result=rowText(stem,values);
  return result&&{...result,review};
}

// A batch owns one worker. Each screenshot still has its own timeout.
export async function withOcr(language,signal,process,onProgress=()=>{}){
  const base=new URL('/ocr/v7/',location.origin).href;
  const moduleUrl=base+'tesseract.esm.min.js';
  const {default:Tesseract}=await import(/* @vite-ignore */ moduleUrl);
  signal.throwIfAborted();
  let worker,closed=false;
  const languages=language==='kk'?'kaz+eng':'rus+eng';
  let active=languages;
  let fail;
  let timer;
  const abort=()=>fail?.(Error('Cancelled'));
  async function wait(operation){
    signal.throwIfAborted();
    const interrupted=new Promise((_,reject)=>{fail=reject});
    timer=setTimeout(abort,90000);
    try {return await Promise.race([operation(),interrupted])}
    finally {clearTimeout(timer)}
  }
  signal.addEventListener('abort',abort,{once:true});
  try {
    await wait(()=>Tesseract.createWorker(languages,1,{
      workerPath:base+'worker.min.js',
      corePath:base+'tesseract-core-lstm.wasm.js',
      langPath:base,
      workerBlobURL:false,
      cacheMethod:'none',
      errorHandler:error=>fail(error),
      logger:({status,progress})=>{
        if(!closed && status==='recognizing text')onProgress(Math.round(100*progress));
      },
    }).then(instance=>{
      if(closed)return instance.terminate();
      worker=instance;
    }));
    return await process(async(encoded,region)=>{
      const picture=await prepareText(encoded,region);
      async function recognize(canvas,mode,technical=false){
        const target=technical?'eng':languages;
        if(active!==target){
          await wait(()=>worker.reinitialize(target));
          active=target;
        }
        const result=await wait(()=>worker.recognize(canvas,{tessedit_pageseg_mode:mode,preserve_interword_spaces:'1'}));
        return result.data.text.trim();
      }
      const original=await recognize(picture,'6');
      return await retryRows(picture,original,recognize) || original;
    });
  } finally {
    closed=true;
    signal.removeEventListener('abort',abort);
    await worker?.terminate();
  }
}

export function recognizeShot(encoded,language,signal,onProgress,region){
  return withOcr(language,signal,read=>read(encoded,region),onProgress);
}
