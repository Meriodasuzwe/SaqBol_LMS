import {updateRegions,regionGroup} from './shotRegion.js';
import {storeResult} from './batchOcr.js';

// One local database per bank author. Listing the queue never loads the images.
async function transact(owner,run){
  if(!owner) throw Error('owner');
  const db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open('saqbol.shots.'+owner,1);
    req.onupgradeneeded=()=>{
      req.result.createObjectStore('items',{keyPath:'hash'});
      req.result.createObjectStore('images');
    };
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>resolve(req.result);
  });
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction(['items','images'],'readwrite');
      tx.onabort=()=>reject(tx.error);
      const request=run(tx.objectStore('items'),tx.objectStore('images'));
      tx.oncomplete=()=>resolve(request?.result);
    });
  } finally {db.close()}
}

export const listShots=owner=>transact(owner,items=>items.getAll());
export const shotOrder=(a,b)=>a.order-b.order||a.name.localeCompare(b.name,'ru',{numeric:true});

export function nextShot(rows,record){
  const {source,batch}=regionGroup(rows,record);
  batch.sort(shotOrder);
  if(batch.length<2)return null;
  const {ocr,...next}=batch[(batch.indexOf(source)+1)%batch.length];
  return next;
}

export async function saveOcr(owner,record,language,text){
  let updated;
  await transact(owner,items=>{
    const request=items.get(record.hash);
    request.onsuccess=()=>{
      updated=storeResult(request.result,record,language,text);
      if(updated)items.put(updated);
    };
  });
  return updated;
}

// Read and update metadata in the same transaction. Do not rewrite image blobs
// or revive records removed in another tab.
export async function saveRegion(owner,record,scope,region){
  let saved;
  await transact(owner,items=>{
    const read=items.getAll();
    read.onsuccess=()=>{
      try {
        for(const row of updateRegions(read.result,record,scope,region)){
          items.put(row);
          if(row.key===record.key)saved=row;
        }
      } catch {items.transaction.abort()}
    };
  });
  return saved;
}
export const loadShot=(owner,hash)=>transact(owner,(_,images)=>images.get(hash));
export const removeShot=(owner,hash)=>transact(owner,(items,images)=>{
  items.delete(hash);
  images.delete(hash);
});
export const clearShots=owner=>transact(owner,(items,images)=>{
  items.clear();
  images.clear();
});
export const addShot=(owner,record,encoded)=>transact(owner,(items,images)=>{
  items.add(record);
  images.add(encoded,record.hash);
});
export async function finishShot(owner,record,id,advance){
  let next=null;
  await transact(owner,(items,images)=>{
    const request=items.getAll();
    request.onsuccess=()=>{
      try{
        // Another tab may have finished, removed or re-imported this screenshot.
        // A stale receipt must not touch the replacement or trap the author in retry.
        const source=request.result.find(row=>row.hash===record.hash);
        if(!source||source.key!==record.key||source.saved)return;
        if(advance)next=nextShot(request.result,source);
        const {ocr,...metadata}=source;
        items.put({...metadata,saved:id});
        images.delete(record.hash);
      }catch{items.transaction.abort()}
    };
  });
  return next;
}
