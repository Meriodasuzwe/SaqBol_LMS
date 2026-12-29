// Coordinates are fractions of the stored image, independent of screen size.
const clamp=(v,min=0,max=1)=>Math.max(min,Math.min(v,max));
const minSize=0.03;
export const validRegion=r=>r && [r.left,r.top,r.right,r.bottom].every(Number.isFinite)
  && r.left>=0 && r.top>=0 && r.right<=1 && r.bottom<=1
  && r.right-r.left>=minSize-1e-9 && r.bottom-r.top>=minSize-1e-9;

export function toPixels(region,width,height){
  if(!region)return [0,0,width,height];
  if(!validRegion(region))throw Error('Invalid OCR region');
  const x=Math.floor(region.left*width),y=Math.floor(region.top*height);
  return [x,y,Math.ceil(region.right*width)-x,Math.ceil(region.bottom*height)-y];
}

export function dragRegion({start,base,mode},point){
  const dx=point.x-start.x,dy=point.y-start.y;
  if(mode==='draw'){
    const x=clamp(point.x),y=clamp(point.y);
    return {left:Math.min(start.x,x),top:Math.min(start.y,y),right:Math.max(start.x,x),bottom:Math.max(start.y,y)};
  }
  const {left,top,right,bottom}=base;
  if(mode==='move'){
    const x=clamp(dx,-left,1-right),y=clamp(dy,-top,1-bottom);
    return {left:clamp(left+x),top:clamp(top+y),right:clamp(right+x),bottom:clamp(bottom+y)};
  }
  return {
    left:mode.includes('w')?clamp(left+dx,0,right-minSize):left,
    top:mode.includes('n')?clamp(top+dy,0,bottom-minSize):top,
    right:mode.includes('e')?clamp(right+dx,left+minSize,1):right,
    bottom:mode.includes('s')?clamp(bottom+dy,top+minSize,1):bottom,
  };
}

export function regionStyle(r){
  return {left:r.left*100+'%',top:r.top*100+'%',width:(r.right-r.left)*100+'%',height:(r.bottom-r.top)*100+'%'};
}

// Legacy uploads have one timestamp per file-picker operation.
export function regionGroup(rows,record){
  const source=rows.find(row=>row.key===record.key && row.hash===record.hash && !row.saved);
  if(!source)throw Error('Screenshot unavailable');
  const batch=rows.filter(row=>!row.saved && (source.batchId
    ? row.batchId===source.batchId
    : !row.batchId && (row.key===source.key || (source.order!=null && row.order===source.order))));
  return {source,batch};
}

export const regionFor=row=>Object.hasOwn(row,'ownRegion') ? row.ownRegion : row.batchRegion??null;

export function sameRegion(a,b){
  return a===b || !!(a && b && ['left','top','right','bottom'].every(key=>a[key]===b[key]));
}

function invalidateText(previous,next){
  if(!sameRegion(regionFor(previous),regionFor(next)))delete next.ocr;
  return next;
}

export function updateRegions(rows,record,scope,region){
  const {source,batch}=regionGroup(rows,record);
  if(region!==null&&!validRegion(region))throw Error('Invalid OCR region');
  if(scope==='batch'){
    return batch.map(row=>{
      const updated={...row,batchRegion:region};
      if(row.key===source.key)delete updated.ownRegion;
      return invalidateText(row,updated);
    });
  }
  const updated={...source};
  if(scope==='inherit'||(scope==='single'&&region===null&&!source.batchRegion))delete updated.ownRegion;
  else if(scope==='single')updated.ownRegion=region;
  else throw Error('Invalid scope');
  return [invalidateText(source,updated)];
}

// A student illustration is always an explicit crop, independent of the OCR region.
export function cropIllustration(image,box){
  if(!validRegion(box))throw Error('Select an illustration');
  const [x,y,w,h]=toPixels(box,image.naturalWidth,image.naturalHeight);
  const canvas=document.createElement('canvas');
  canvas.width=w;
  canvas.height=h;
  canvas.getContext('2d').drawImage(image,x,y,w,h,0,0,w,h);
  const url=canvas.toDataURL('image/webp',.93);
  if(!url.startsWith('data:image/webp;base64,')||url.length>700023)throw Error('Invalid crop');
  return url.split(',')[1];
}
