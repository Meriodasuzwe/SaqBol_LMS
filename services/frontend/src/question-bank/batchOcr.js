import {regionFor,regionGroup,sameRegion} from './shotRegion.js';

export function batchPlan(rows,active,language){
  const {batch}=regionGroup(rows,active);
  return {total:batch.length,remaining:batch.filter(row=>!row.ocr?.[language])};
}

// A tab may have changed the region, finished or re-imported the file while OCR ran.
export function storeResult(current,record,language,text){
  if(!current || current.saved || current.key!==record.key || current.hash!==record.hash ||
    !sameRegion(regionFor(current),regionFor(record)) || current.ocr?.[language])return null;
  return {...current,ocr:{...current.ocr,[language]:text}};
}

export async function readBatch(rows,{signal,load,read,save,progress}){
  const missed=[];
  for(const [index,row] of rows.entries()){
    if(signal.aborted)break;
    progress(index,row);
    const image=await load(row.hash);
    if(signal.aborted)break;
    const text=image && await read(image,regionFor(row));
    if(signal.aborted)break;
    if(!text || !await save(row,text))missed.push(row.name);
  }
  return missed;
}
