// Estimate the angle of the printed lines on a small copy of the selected area.
// Horizontal projections have sharper peaks when the rows are level.
export function estimateSkew({width,height,data}){
  const xs=[],ys=[];
  for(let y=1;y<height-1;y++){
    for(let x=1;x<width-1;x++){
      const i=(y*width+x)*4;
      if(Math.max(data[i],data[i+1],data[i+2])>165)continue;
      xs.push(x-width/2);
      ys.push(y);
    }
    if(xs.length>50000)return 0;
  }
  if(xs.length<150||xs.length>width*height*.3)return 0;
  const pad=Math.ceil(width*.18)+2;
  const bins=new Uint32Array(height+2*pad);
  function score(angle){
    const slope=Math.tan(angle*Math.PI/180);
    bins.fill(0);
    for(let i=0;i<xs.length;i++)bins[Math.round(ys[i]-xs[i]*slope)+pad]++;
    let sum=0;
    for(let i=1;i<bins.length;i++)sum+=(bins[i]+bins[i-1])**2;
    return sum;
  }
  const baseline=score(0);
  let best=0,peak=baseline;
  function search(center,step,count){
    for(let i=-count;i<=count;i++){
      const angle=center+i*step;
      const value=score(angle);
      if(value>peak){best=angle;peak=value}
    }
  }
  search(0,.5,32);
  search(best,.05,10);
  return Math.abs(best)<.3||Math.abs(best)>15||peak<baseline*1.04?0:best;
}

export function deskew(canvas){
  const {width,height}=canvas;
  const sample=document.createElement('canvas');
  const scale=Math.min(1,960/Math.max(width,height));
  sample.width=Math.max(1,Math.round(width*scale));
  sample.height=Math.max(1,Math.round(height*scale));
  const ctx=sample.getContext('2d');
  ctx.drawImage(canvas,0,0,sample.width,sample.height);
  const degrees=estimateSkew(ctx.getImageData(0,0,sample.width,sample.height));
  if(!degrees)return canvas;
  const angle=-degrees*Math.PI/180;
  const c=Math.cos(angle),s=Math.abs(Math.sin(angle));
  // Expand the working copy so the corners of the crop are never clipped.
  sample.width=Math.ceil(c*width+s*height);
  sample.height=Math.ceil(c*height+s*width);
  ctx.fillStyle='#fff';
  ctx.fillRect(0,0,sample.width,sample.height);
  ctx.translate(sample.width/2,sample.height/2);
  ctx.rotate(angle);
  ctx.drawImage(canvas,-width/2,-height/2);
  ctx.resetTransform();
  return sample;
}
