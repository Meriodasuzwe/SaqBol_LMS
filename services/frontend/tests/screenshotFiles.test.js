import test from 'node:test';
import assert from 'node:assert/strict';
import {crc32,deflateRawSync} from 'node:zlib';
import {collect,readPicture} from '../src/question-bank/screenshotFiles.js';
import {newDraft,creationRequest} from '../src/question-bank/draft.js';

function zip(name,content,method=8,flags=0){
  const bytes=Buffer.from(content);
  const packed=method===8?deflateRawSync(bytes):bytes;
  const filename=Buffer.from(name);
  const local=Buffer.alloc(30),central=Buffer.alloc(46),end=Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50);
  central.writeUInt32LE(0x02014b50);
  for(const [header,n] of [[local,0],[central,2]]){
    header.writeUInt16LE(20,4+n);
    header.writeUInt16LE(flags,6+n);
    header.writeUInt16LE(method,8+n);
    header.writeUInt32LE(crc32(bytes),14+n);
    header.writeUInt32LE(packed.length,18+n);
    header.writeUInt32LE(bytes.length,22+n);
    header.writeUInt16LE(filename.length,26+n);
  }
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(1,8);
  end.writeUInt16LE(1,10);
  end.writeUInt32LE(central.length+filename.length,12);
  end.writeUInt32LE(local.length+filename.length+packed.length,16);
  return Buffer.concat([local,filename,packed,central,filename,end]);
}
const archive=data=>new File([data],'test.zip');

test('ZIP and loose files use numeric order and identical fingerprints across names',async()=>{
 const entries=await collect([archive(zip('10.png','abc')),new File(['abc'],'2.png'),archive(zip('3.jpg','def',0))]);
 assert.deepEqual(entries.map(e=>e.name),['2.png','3.jpg','10.png']);
 const pictures=await Promise.all(entries.map(readPicture));
 assert.equal(pictures[0].hash,pictures[2].hash);
 assert.equal(await pictures[1].blob.text(),'def');
});
test('unsafe, unsupported and oversized archives stop before decoding',async()=>{
 for(const raw of [zip('../a.png','a'),zip('x.png','a',0,1),zip('x.png','a',99),Buffer.from('bad')]){
   await assert.rejects(collect([archive(raw)]));
 }
 await assert.rejects(collect(Array(501).fill(new File(['x'],'file.png'))));
 await assert.rejects(readPicture({name:'a.png',size:8*1024*1024+1}));
 await assert.rejects(readPicture({name:'b.zip',size:10}));
});
test('wrong CRC and underestimated size cannot produce a picture',async()=>{
 for(const offset of [16,24]){
  const raw=zip('a.png','abc');
  raw.writeUInt32LE(1,raw.indexOf(Buffer.from('504b0102','hex'))+offset);
  const [entry]=await collect([archive(raw)]);
  await assert.rejects(readPicture(entry));
 }
});
test('source information stays local unless the author attaches an illustration',()=>{
 const draft={...newDraft(),_shot:{hash:'local',name:'original.png',key:crypto.randomUUID()}};
 const operation=creationRequest(draft);
 assert.equal(operation.key,draft._shot.key);
 assert.equal('_shot' in operation.body,false);
 assert.equal('image_data' in operation.body,false);
 assert.equal(creationRequest({...draft,image_data:'attached'}).body.image_data,'attached');
});
