import {useEffect,useRef,useState} from 'react';
import {Files, ImagePlus, Trash2} from 'lucide-react';
import {collect,readPicture} from './screenshotFiles';
import {addShot,clearShots,listShots,loadShot,removeShot} from './shotQueue';
import QuestionImage,{prepare} from './QuestionImage';
import ShotOcr from './ShotOcr';
import RegionPicker from './RegionPicker';
import {regionGroup,regionFor,regionStyle} from './shotRegion';
import './screenshots.css';

function Picture({owner,record,c,onAttach,disabled,draft,change}){
  const [data,setData]=useState(null);
  const [group,setGroup]=useState(null);
  useEffect(()=>{
    let active=true;
    Promise.all([loadShot(owner,record.hash),listShots(owner)]).then(([value,rows])=>{
      if(!active)return;
      const {source,batch}=regionGroup(rows,record);
      setGroup({source,count:batch.length});
      setData(value||false);
    })
      .catch(()=>{if(active)setData(false)});
    return ()=>{active=false};
  },[owner,record.hash,record.key]);
  if(data===false)return <p role="alert">{c.storage}</p>;
  if(!data)return <p role="status">{c.progress}…</p>;
  const region=regionFor(group.source);
  const picker=<RegionPicker owner={owner} encoded={data} group={group} disabled={disabled}
    onSaved={source=>setGroup({...group,source})}/>;
  return <>
    <QuestionImage item={{image_data:data}} overlay={region&&regionStyle(region)}/>
    {draft?<ShotOcr encoded={data} region={region} {...{draft,disabled,change}}>{picker}</ShotOcr>:picker}
    {onAttach&&<>
      <p className="qb-help">{c.hint}</p>
      <button type="button" disabled={disabled} className="btn btn-outline btn-sm" onClick={()=>{
        if(window.confirm(c.confirm))onAttach(data);
      }}><ImagePlus size={16}/>{c.attach}</button>
    </>}
  </>;
}

export function ShotSource({owner,record,c,onAttach,disabled,draft,change}){
  return <aside className="sq-source">
    <small>{c.source}</small><h2>{record.name}</h2>
    <Picture key={record.hash} {...{owner,record,c,onAttach,disabled,draft,change}}/>
  </aside>;
}

export default function ScreenshotQueue({owner,c,back,start,current,message,locked,forgetDraft,discardDraft}){
  const input=useRef(null),stop=useRef(false);
  const [items,setItems]=useState([]);
  const [progress,setProgress]=useState('');
  const [report,setReport]=useState(null);
  const [error,setError]=useState('');
  const [selected,setSelected]=useState('');
  async function refresh(){
    const rows=await listShots(owner);
    rows.sort((a,b)=>a.order-b.order||a.name.localeCompare(b.name,'ru',{numeric:true}));
    setItems(rows);
  }
  useEffect(()=>{
    refresh().catch(()=>setError(c.storage));
    return ()=>{stop.current=true};
  },[owner]);
  const pending=items.filter(row=>!row.saved);
  const active=pending.find(row=>row.hash===selected)||pending[0];
  const busy=!!progress;
  async function upload(event){
    const files=Array.from(event.target.files);
    event.target.value='';
    if(!files.length)return;
    stop.current=false;
    setError('');setReport(null);setProgress(c.progress);
    const summary={added:0,duplicate:0,skipped:[]};
    const seen=new Set(items.map(item=>item.hash));
    const order=Date.now();
    try {
      let entries;
      try {entries=await collect(files)}
      catch(e){setError(e.message==='limit'?c.limit:c.archive);return}
      for(const [index,entry] of entries.entries()){
        if(stop.current)break;
        setProgress((index+1)+' / '+entries.length+' · '+entry.name);
        let image,hash;
        try {
          const source=await readPicture(entry);
          hash=source.hash;
          if(seen.has(hash)){summary.duplicate++;continue}
          image=await prepare(source.blob);
        } catch {
          summary.skipped.push(entry.name);
          continue;
        }
        const record={hash,name:entry.name,order,key:crypto.randomUUID(),batchId:entry.batchId,archiveName:entry.archiveName};
        await addShot(owner,record,image);
        seen.add(hash);
        summary.added++;
      }
    } catch {setError(c.storage)}
    finally {
      await refresh().catch(()=>setError(c.storage));
      setProgress('');setReport(summary);
    }
  }
  async function discard(record){
    const dropsDraft=current&&(!record||current===record.hash);
    if(!window.confirm(dropsDraft?discardDraft+' '+c.discard:c.discard))return;
    try {
      if(record)await removeShot(owner,record.hash);
      else {await clearShots(owner);setReport(null)}
      if(dropsDraft)forgetDraft();
      await refresh();
    } catch {setError(c.storage)}
  }
  return <div className="sq-queue">
    <button className="qb-back" disabled={busy} onClick={back}>← {c.back}</button>
    <h1>{c.title}</h1>
    <p>{c.intro}</p>
    <div className="sq-upload">
      <input type="file" multiple hidden ref={input} accept=".png,.jpg,.jpeg,.webp,.zip" onChange={upload}/>
      <button className="btn btn-primary" disabled={busy} onClick={()=>input.current.click()}><Files size={18}/>{c.pick}</button>
      <div><strong>{c.limits}</strong><p className="qb-help">{c.privacy}</p></div>
    </div>
    {message&&<p role="status">{message}</p>}
    {busy&&<p role="status">{progress} <button className="btn btn-sm" onClick={()=>{stop.current=true}}>{c.cancel}</button></p>}
    {report&&<div role="status">{c.added} · {report.added}　{c.duplicate} · {report.duplicate}　{c.skipped} · {report.skipped.length}
      {report.skipped.length>0&&<details><summary>{c.skipped}</summary>{report.skipped.map((name,i)=><p key={i}>{name}</p>)}</details>}
    </div>}
    {error&&<p className="qb-error" role="alert">{error}</p>}
    {items.length>0&&<div className="sq-total">
      <b>{c.waiting} · {pending.length}　{c.saved} · {items.length-pending.length}</b>
      <button className="btn btn-ghost btn-sm" disabled={busy||locked} onClick={()=>discard(null)}>{c.clear}</button>
    </div>}
    {active&&<div className="sq-batch">
      <div className="sq-files">{pending.map(row=>
        <button key={row.hash} aria-pressed={row===active} onClick={()=>setSelected(row.hash)}>{row.name}</button>)}</div>
      <section>
        <h2>{active.name}</h2>
        <div className="sq-total">
          <button className="btn btn-primary" disabled={busy||locked} onClick={()=>start(active)}>{active.hash===current?c.resume:c.open}</button>
          <button className="btn btn-ghost" disabled={busy||locked} onClick={()=>discard(active)}><Trash2 size={16}/>{c.remove}</button>
        </div>
        {locked&&<p>{c.busy}</p>}
        <Picture key={active.key} owner={owner} record={active} c={c} disabled={busy}/>
      </section>
    </div>}
  </div>;
}
