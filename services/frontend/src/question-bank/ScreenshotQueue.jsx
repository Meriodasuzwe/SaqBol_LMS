import {useEffect,useRef,useState} from 'react';
import {Files, ImagePlus, ScanText, Trash2} from 'lucide-react';
import {collect,readPicture} from './screenshotFiles';
import {addShot,clearShots,listShots,loadShot,removeShot,saveOcr,shotOrder} from './shotQueue';
import {batchPlan,readBatch} from './batchOcr';
import {withOcr} from './localOcr';
import QuestionImage,{prepare} from './QuestionImage';
import ShotOcr from './ShotOcr';
import ImportGuide from './ImportGuide.jsx';
import RegionPicker from './RegionPicker';
import {regionGroup,regionFor,regionStyle} from './shotRegion';
import './screenshots.css';

function Picture({owner,record,c,onAttach,disabled,draft,change,onRegionChange}){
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
    onSaved={source=>{setGroup({...group,source});onRegionChange?.()}}/>;
  return <>
    <QuestionImage item={{image_data:data}} overlay={region&&regionStyle(region)}/>
    {draft?<ShotOcr key={draft.language+JSON.stringify(region)} encoded={data} region={region} cached={group.source.ocr?.[draft.language]} {...{draft,disabled,change}}>{picker}</ShotOcr>:picker}
    {onAttach&&<>
      <p className="qb-help">{c.hint}</p>
      <RegionPicker encoded={data} group={group} disabled={disabled} attachment={{copy:c,onAttach}}/>
      <button type="button" disabled={disabled} className="btn btn-outline btn-sm" onClick={()=>{
        if(window.confirm(c.confirm))onAttach(data);
      }}><ImagePlus size={16}/>{c.whole}</button>
    </>}
  </>;
}

export function ShotSource({owner,record,c,onAttach,disabled,draft,change}){
  return <aside className="sq-source">
    <small>{c.source}</small><h2>{record.name}</h2>
    <Picture key={record.hash} {...{owner,record,c,onAttach,disabled,draft,change}}/>
  </aside>;
}

export default function ScreenshotQueue({owner,c,back,start,current,message,locked,forgetDraft,discardDraft,language,setLanguage}){
  const input=useRef(null),stop=useRef(false);
  const [items,setItems]=useState([]);
  const [progress,setProgress]=useState('');
  const [report,setReport]=useState(null);
  const [error,setError]=useState('');
  const [selected,setSelected]=useState('');
  const [job,setJob]=useState(null);
  const [missed,setMissed]=useState([]);
  const running=useRef(null);
  async function refresh(){
    const rows=await listShots(owner);
    rows.sort(shotOrder);
    setItems(rows);
  }
  useEffect(()=>{
    refresh().catch(()=>setError(c.storage));
    return ()=>{stop.current=true;running.current?.abort()};
  },[owner]);
  const pending=items.filter(row=>!row.saved);
  const active=pending.find(row=>row.hash===selected)||pending[0];
  const busy=!!progress||!!job;
  const plan=active&&batchPlan(items,active,language);
  async function recognizeBatch(){
    if(busy||running.current||!plan.remaining.length)return;
    const controller=new AbortController();
    running.current=controller;
    const {signal}=controller;
    setError('');setMissed([]);setReport(null);
    setJob({index:0,name:plan.remaining[0].name,total:plan.remaining.length});
    let storageFailed=false;
    try {
      const skipped=await withOcr(language,signal,read=>readBatch(plan.remaining,{
        signal,read,
        load:hash=>loadShot(owner,hash).catch(e=>{storageFailed=true;throw e}),
        save:async(row,text)=>{
          const updated=await saveOcr(owner,row,language,text).catch(e=>{storageFailed=true;throw e});
          if(updated)setItems(all=>all.map(item=>item.key===row.key?updated:item));
          return updated;
        },
        progress:(index,row)=>setJob({index,name:row.name,total:plan.remaining.length}),
      }));
      setMissed(skipped);
    } catch {
      if(!signal.aborted)setError(storageFailed?c.storage:c.ocrError);
    } finally {
      await refresh().catch(()=>setError(c.storage));
      running.current=null;setJob(null);
    }
  }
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
    <ImportGuide kind="shots"/>
    {message&&<p role="status">{message}</p>}
    {progress&&<p role="status">{progress} <button className="btn btn-sm" onClick={()=>{stop.current=true}}>{c.cancel}</button></p>}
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
        <button key={row.hash} disabled={busy} aria-pressed={row===active} onClick={()=>{setSelected(row.hash);setMissed([])}}>
          {row.name}{row.ocr?.[language]&&<small>{c.recognized}</small>}
        </button>)}</div>
      <section>
        <h2>{active.name}</h2>
        <div className="sq-total">
          <button className="btn btn-primary" disabled={busy||locked} onClick={()=>{
            const {ocr,...record}=active;
            start(record,language);
          }}>{active.hash===current?c.resume:c.open}</button>
          <button className="btn btn-ghost" disabled={busy||locked} onClick={()=>discard(active)}><Trash2 size={16}/>{c.remove}</button>
        </div>
        {locked&&<p>{c.busy}</p>}
        <Picture key={active.key} owner={owner} record={active} c={c} disabled={busy}
          onRegionChange={()=>{setMissed([]);refresh().catch(()=>setError(c.storage))}}/>
        {(plan.total>1||active.ocr||job)&&<section className="sq-recognize">
          <div className="sq-total">
            <strong>{active.archiveName||c.batch}</strong>
            <span role="status">{c.recognized} · {plan.total-plan.remaining.length} / {plan.total}</span>
          </div>
          {job?<>
            <progress className="progress progress-primary" max={job.total} value={job.index}/>
            <div className="sq-total">
              <span role="status">{job.index+1} / {job.total} · {job.name}</span>
              <button className="btn btn-sm" onClick={()=>running.current?.abort()}>{c.cancel}</button>
            </div>
          </>:<>
            <div className="sq-recognize-actions">
              <label>{c.ocrLanguage}
                <select value={language} disabled={busy} onChange={e=>{setLanguage(e.target.value);setMissed([])}}>
                  <option value="kk">Қазақша</option><option value="ru">Русский</option>
                </select>
              </label>
              {plan.remaining.length>0&&<button className="btn btn-outline" disabled={busy||locked} onClick={recognizeBatch}>
                <ScanText size={18}/>{active.archiveName?c.readArchive:c.readBatch} · {plan.remaining.length}
              </button>}
            </div>
            <p className="qb-help">{plan.remaining.length?c.ocrHint:c.review}</p>
            {missed.length>0&&<details><summary>{c.missed} · {missed.length}</summary>
              {missed.map((name,i)=><p key={i}>{name}</p>)}
            </details>}
          </>}
        </section>}
      </section>
    </div>}
  </div>;
}
