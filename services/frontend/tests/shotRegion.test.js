import test from 'node:test';
import assert from 'node:assert/strict';
import {dragRegion,regionFor,regionGroup,toPixels,updateRegions,validRegion} from '../src/question-bank/shotRegion.js';
import {collect} from '../src/question-bank/screenshotFiles.js';
import {payload,newDraft} from '../src/question-bank/draft.js';

const area={left:0.1,top:0.25,right:0.9,bottom:0.75};
const other={...area,top:0.35};
const make=(n,batchId='a')=>({hash:'hash'+n,key:'key'+n,order:100,batchId});

test('drawing in reverse, moving and resizing never escape the stored image',()=>{
  const start={x:.9,y:.75};
  const base=dragRegion({mode:'draw',start},{x:.1,y:.25});
  assert.deepEqual(base,area);
  assert.ok(!validRegion(dragRegion({mode:'draw',start},start)));
  const moved=dragRegion({mode:'move',start,base},{x:0,y:1});
  assert.deepEqual(moved,{left:0,top:.5,right:.8,bottom:1});
  for(const mode of ['nw','ne','sw','se']){
    for(const p of [{x:-4,y:-4},{x:5,y:5}]){
      assert.ok(validRegion(dragRegion({mode,start,base},p)));
    }
  }
});

test('one normalized selection works for different sizes and rounds outwards',()=>{
  assert.deepEqual(toPixels(area,1000,800),[100,200,800,400]);
  assert.deepEqual(toPixels(area,500,400),[50,100,400,200]);
  assert.deepEqual(toPixels(area,101,81),[10,20,81,41]);
  assert.deepEqual(toPixels(null,300,600),[0,0,300,600]);
  assert.throws(()=>toPixels({...area,top:-1},100,100));
});

test('batch respects other archives, completed questions, individual positions and full-image overrides',()=>{
  const rows=[make(1),make(2),make(3),make(4,'b'),{...make(5),saved:11}];
  const first=updateRegions(rows,rows[0],'batch',area);
  assert.equal(first.length,3);
  assert.ok(first.every(row=>regionFor(row)===area));
  assert.equal(regionFor(rows[0]),null);
  const [adjusted]=updateRegions(first,first[1],'single',other);
  const [full]=updateRegions(first,first[2],'single',null);
  const next=updateRegions([first[0],adjusted,full],rows[0],'batch',{...area,left:0});
  assert.equal(regionFor(next[0]).left,0);
  assert.deepEqual(regionFor(next[1]),other);
  assert.equal(regionFor(next[2]),null);
  const [restored]=updateRegions(next,rows[1],'inherit',null);
  assert.deepEqual(regionFor(restored),regionFor(next[0]));
  const cleared=updateRegions(next,rows[0],'batch',null);
  assert.deepEqual(cleared.map(regionFor),[null,other,null]);
  assert.throws(()=>updateRegions(rows,rows[4],'batch',area));
  assert.throws(()=>updateRegions(rows,{...rows[0],key:'replaced'},'single',area));
});

test('legacy uploads group by original timestamp only, with no crop data in question requests',()=>{
  const old=[1,2,3].map(n=>({key:String(n),hash:String(n),order:n===3?101:100}));
  assert.equal(regionGroup([...old,make(4)],old[0]).batch.length,2);
  assert.deepEqual(regionFor(old[0]),null);
  const draft=newDraft();
  assert.deepEqual(payload({...draft,_shot:{...old[0],ownRegion:area}}),payload(draft));
});

test('loose images share a group only within a single selection',async()=>{
  const images=['a.png','b.jpg'].map(name=>new File(['fake'],name));
  const [a,b]=await collect(images);
  assert.ok(a.batchId);
  assert.equal(a.batchId,b.batchId);
  assert.notEqual(a.batchId,(await collect(images))[0].batchId);
});

test('illustration uses the selected source pixels and refuses an implicit full screenshot', async () => {
  const {cropIllustration}=await import('../src/question-bank/shotRegion.js');
  const image={naturalWidth:800,naturalHeight:600};
  assert.throws(()=>cropIllustration(image,null));
  const original=globalThis.document;
  let args;
  const canvas={
    getContext:()=>({drawImage:(...values)=>{args=values}}),
    toDataURL:()=> 'data:image/webp;base64,abcd',
  };
  try {
    globalThis.document={createElement:()=>canvas};
    assert.equal(cropIllustration(image,{left:.25,top:.25,right:.75,bottom:.5}),'abcd');
    assert.deepEqual(args,[image,200,150,400,150,0,0,400,150]);
    assert.deepEqual([canvas.width,canvas.height],[400,150]);
  } finally {
    if(original===undefined)delete globalThis.document;
    else globalThis.document=original;
  }
});
