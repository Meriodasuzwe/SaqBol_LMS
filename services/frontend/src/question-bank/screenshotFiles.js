// ZIP entries stay in memory. Never extract a path to disk. Only stored and
// raw DEFLATE entries in a single-volume, non-ZIP64 archive are supported.
const MiB=1024*1024;
const formats={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp'};
const extension=name=>name.split('.').at(-1).toLowerCase();
const check=(value,reason='archive')=>{if(!value) throw new Error(reason)};
const crcTable=Uint32Array.from({length:256},(_,v)=>{
  for(let n=0;n<8;n++) v=(v>>>1)^((v&1)?0xedb88320:0);
  return v;
});

async function unpack(blob, method, size, checksum){
  const input=method===0?blob.stream():blob.stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const reader=input.getReader();
  let crc=-1, offset=0;
  const bytes=new Uint8Array(size);
  try {
    while(true){
      const {done,value}=await reader.read();
      if(done) break;
      check(offset+value.length<=size);
      bytes.set(value,offset);
      offset+=value.length;
      for(const byte of value) crc=(crc>>>8)^crcTable[(crc^byte)&255];
    }
  } finally {await reader.cancel()}
  check(offset===size && ((~crc)>>>0)===checksum);
  return bytes;
}

async function archive(file){
  const tail=new DataView(await file.slice(-65557).arrayBuffer());
  let end=tail.byteLength-22;
  while(end>=0 && (tail.getUint32(end,true)!==0x06054b50 ||
    end+22+tail.getUint16(end+20,true)!==tail.byteLength)) end--;
  check(end>=0 && tail.getUint32(end+4,true)===0);
  const count=tail.getUint16(end+10,true);
  const length=tail.getUint32(end+12,true);
  const base=tail.getUint32(end+16,true);
  check(count===tail.getUint16(end+8,true) && count<=1000 && length<=2*MiB,'limit');
  check(base+length===file.size-tail.byteLength+end);
  const directory=new DataView(await file.slice(base,base+length).arrayBuffer());
  const entries=[];
  let pos=0;
  for(let i=0;i<count;i++){
    const u16=n=>directory.getUint16(pos+n,true),u32=n=>directory.getUint32(pos+n,true);
    check(u32(0)===0x02014b50 && u16(34)===0);
    const flags=u16(8), method=u16(10), crc=u32(16), compressed=u32(20), size=u32(24), offset=u32(42);
    const name=new TextDecoder().decode(new Uint8Array(directory.buffer,pos+46,u16(28)));
    pos+=46+u16(28)+u16(30)+u16(32);
    if(name.endsWith('/') || name.startsWith('__MACOSX/') || name.split('/').at(-1).startsWith('._')) continue;
    check(!/(^[/\\]|^[A-Za-z]:|(^|[/\\])\.\.([/\\]|$)|\0)/.test(name));
    check(!(flags&1) && [0,8].includes(method) && offset+30+compressed<=base);
    entries.push({name,size,async read(){
      const local=new DataView(await file.slice(offset,offset+30).arrayBuffer());
      check(local.getUint32(0,true)===0x04034b50 && local.getUint16(8,true)===method && !(local.getUint16(6,true)&1));
      const start=offset+30+local.getUint16(26,true)+local.getUint16(28,true);
      check(start+compressed<=base && compressed<=9*MiB);
      return unpack(file.slice(start,start+compressed),method,size,crc);
    }});
  }
  check(pos===length);
  return entries;
}

export async function collect(files){
  check(files.length<=500 && files.reduce((n,f)=>n+f.size,0)<=256*MiB,'limit');
  const items=[];
  const looseBatch=crypto.randomUUID();
  for(const file of files){
    if(extension(file.name)==='zip'){
      const batchId=crypto.randomUUID();
      for(const entry of await archive(file)) items.push({...entry,batchId,archiveName:file.name});
    } else items.push({name:file.name,batchId:looseBatch,size:file.size,read:async()=>new Uint8Array(await file.arrayBuffer())});
    check(items.length<=500,'limit');
  }
  check(items.length && items.reduce((n,i)=>n+i.size,0)<=256*MiB,'limit');
  return items.sort((a,b)=>a.name.localeCompare(b.name,'ru',{numeric:true}));
}

export async function readPicture(entry){
  const type=formats[extension(entry.name)];
  check(typeof type==='string' && entry.size>0 && entry.size<=8*MiB,'picture');
  const bytes=await entry.read();
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  const hash=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
  return {hash,blob:new Blob([bytes],{type})};
}
