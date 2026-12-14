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
export const finishShot=(owner,record,id)=>transact(owner,(items,images)=>{
  items.put({...record,saved:id});
  images.delete(record.hash);
});
