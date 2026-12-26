import {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {useTranslation} from 'react-i18next';
import api from '../api';
import {Player} from '../Listening';
import {audioLimit, listeningCopy} from '../quizRecording';
import {ExamText} from '../exams/ExamPrimitives';

const base='/quizzes/bank/materials/';

export function MaterialPreview({item, c, client=api}) {
  const {i18n}=useTranslation();
  const path=base+item.material_id+'/';
  const [passage,setPassage]=useState(null);
  const audio=item.exam_topic_code==='EN-LISTEN';
  useEffect(()=>{
    if(audio) return;
    const controller=new AbortController();
    client.get(path,{inlineError:true,signal:controller.signal})
      .then(({data})=>{if(!controller.signal.aborted)setPassage(data.passage);})
      .catch(()=>{if(!controller.signal.aborted)setPassage(false);});
    return ()=>controller.abort();
  },[path,audio,client]);
  if(audio) return <Player path={path} client={client} copy={listeningCopy(i18n.language)}/>;
  if(passage===false) return <p role="alert">{c.materialError}</p>;
  return <div className="max-h-72 overflow-auto whitespace-pre-wrap">{passage && <ExamText text={passage}/>}</div>;
}

function CreateMaterial({rule,language,c,client,close,attach}) {
  const dialog=useRef(null);
  const {i18n}=useTranslation();
  const copy=listeningCopy(i18n.language);
  const [file,setFile]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const audio=rule.material==='audio';
  useEffect(()=>{
    const node=dialog.current;
    node.showModal();
    return ()=>node.close();
  },[]);
  async function submit(e) {
    e.stopPropagation();
    e.preventDefault();
    if(busy)return;
    const data=new FormData(e.currentTarget);
    if(file?.size>audioLimit)return setError(copy.size);
    data.set('topic_code',rule.code);
    data.set('language',language);
    setBusy(true);
    try {
      const response=await client.post(base,data,{inlineError:true});
      attach(response.data);
    } catch(err) {
      setError(copy[err.response?.data?.audio] || c.materialError);
      setBusy(false);
    }
  }
  return createPortal(<dialog ref={dialog} aria-labelledby="material-title" className="modal"
    onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <form className="modal-box space-y-5" onSubmit={submit}>
      <h2 className="text-xl font-bold" id="material-title">{c.newMaterial}</h2>
      <p className="text-sm">{c.materialHint}</p>
      <label className="block">{c.materialTitle}
        <input name="title" required maxLength={150} className="input w-full mt-2"/>
      </label>
      {audio ? <label className="block">MP3 / WAV · 10 MB
        <input type="file" name="audio" accept=".mp3,.wav" required className="file-input w-full mt-2"
          onChange={e=>{setFile(e.target.files[0]);setError('');}}/>
      </label> : <label className="block">{c.passage}
        <textarea name="passage" required rows={9} maxLength={50000} className="textarea mt-2 w-full"/>
      </label>}
      {file && file.size<=audioLimit && <Player file={file} copy={copy}/>}
      {error && <p className="text-error" role="alert">{error}</p>}
      <div className="modal-action">
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={close}>{copy.undo}</button>
        <button className="btn btn-primary" disabled={busy}>{c.attach}</button>
      </div>
    </form>
  </dialog>,document.body);
}

export default function BankMaterial({client,draft,rule,change,c,reload}) {
  const [rows,setRows]=useState([]);
  const [open,setOpen]=useState(false);
  const [failed,setFailed]=useState(false);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    setFailed(false);
    client.get(base+'?'+new URLSearchParams({topic_code:rule.code,language:draft.language}),
      {inlineError:true,signal:controller.signal})
      .then(({data})=>{if(!controller.signal.aborted)setRows(data);})
      .catch(()=>{if(!controller.signal.aborted)setFailed(true);});
    return ()=>controller.abort();
  },[client,draft.language,rule.code,retry,reload]);
  return <fieldset className="qb-classification">
    <legend>{c.material}</legend>
    {failed && <p role="alert">{c.materialError} <button type="button" onClick={()=>setRetry(n=>n+1)}>{c.retry}</button></p>}
    <select aria-label={c.material} required={draft.subject==='english'} value={draft.material_id||''}
      onChange={e=>change({material_id:e.target.value||null})}>
      <option value="">{draft.subject==='english'?c.pick:c.optional}</option>
      {rows.map(row=><option key={row.id} value={row.id}>{row.title} · {row.count}</option>)}
    </select>
    {draft.material_id && <MaterialPreview key={draft.material_id} item={draft} c={c} client={client}/>}
    <button type="button" className="btn btn-outline btn-sm" onClick={()=>setOpen(true)}>+ {c.newMaterial}</button>
    {open && <CreateMaterial rule={rule} language={draft.language} c={c} client={client} close={()=>setOpen(false)}
      attach={row=>{setRows(prev=>[row,...prev]);change({material_id:row.id});setOpen(false);}}/>}
  </fieldset>;
}
