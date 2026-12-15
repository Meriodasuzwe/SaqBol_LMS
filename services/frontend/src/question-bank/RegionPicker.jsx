import {useRef,useState} from 'react';
import {useTranslation} from 'react-i18next';
import {Crop,X} from 'lucide-react';
import {dragRegion,regionFor,regionStyle,validRegion} from './shotRegion';
import {saveRegion} from './shotQueue';
import {regionCopy} from './regionCopy';
import './region-picker.css';

const corners=['nw','ne','se','sw'];

function point(event){
  const rect=event.currentTarget.getBoundingClientRect();
  const unit=v=>Math.max(0,Math.min(1,v));
  return {x:unit((event.clientX-rect.left)/rect.width),y:unit((event.clientY-rect.top)/rect.height)};
}

export default function RegionPicker({owner,encoded,group,disabled,onSaved}){
  const {i18n}=useTranslation();
  const c=regionCopy(i18n.resolvedLanguage||i18n.language);
  const {source,count}=group;
  const region=regionFor(source);
  const custom=Object.hasOwn(source,'ownRegion');
  const dialog=useRef(null),gesture=useRef(null);
  const [box,setBox]=useState(null);
  const [aspect,setAspect]=useState(1);
  const [error,setError]=useState('');
  const [saving,setSaving]=useState(false);

  function open(){
    setBox(region);setError('');gesture.current=null;
    dialog.current.showModal();
  }
  function begin(e){
    if(saving||!e.isPrimary||e.button!==0||gesture.current)return;
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current={id:e.pointerId,mode:e.target.dataset.handle||'draw',base:box,start:point(e)};
    setError('');
  }
  function drag(e){
    if(gesture.current?.id===e.pointerId)setBox(dragRegion(gesture.current,point(e)));
  }
  function end(e){
    const action=gesture.current;
    if(!action||action.id!==e.pointerId)return;
    gesture.current=null;
    const next=dragRegion(action,point(e));
    if(e.type==='pointercancel'||!validRegion(next)){
      setBox(action.base);
      if(e.type!=='pointercancel')setError(c.small);
    }else setBox(next);
  }
  function arrow(e){
    if(!box||saving||!e.key.startsWith('Arrow'))return;
    e.preventDefault();
    const step=e.shiftKey?0.05:0.005;
    setBox(dragRegion({base:box,mode:e.target.dataset.handle,start:{x:0,y:0}},{
      x:e.key==='ArrowLeft'?-step:e.key==='ArrowRight'?step:0,
      y:e.key==='ArrowUp'?-step:e.key==='ArrowDown'?step:0,
    }));
  }
  async function apply(scope){
    if(saving||gesture.current)return;
    setSaving(true);setError('');
    try {
      const row=await saveRegion(owner,source,scope,box);
      onSaved(row);dialog.current.close();
    } catch {setError(c.error)}
    finally {setSaving(false)}
  }

  return <div className="sq-region">
    <button type="button" className="btn btn-outline btn-sm" disabled={disabled} onClick={open}>
      <Crop size={16}/>{region?c.edit:c.choose}
    </button>
    <small role="status">{region?(custom?c.custom:c.shared):c.full}</small>
    <dialog ref={dialog} aria-label={c.title} onCancel={e=>{if(saving)e.preventDefault()}}>
      <header>
        <h2>{c.title}</h2>
        <button type="button" className="btn btn-ghost btn-sm" disabled={saving} onClick={()=>dialog.current.close()}><X size={16}/>{c.cancel}</button>
      </header>
      <p>{c.hint}</p>
      <div className="sq-crop-stage" style={{width:'min(100%, '+aspect*49+'dvh)'}}
        tabIndex={0} role="group" aria-label={c.keyboard}
        onKeyDown={e=>{
          if(e.target===e.currentTarget&&(e.key==='Enter'||e.key===' ')){
            e.preventDefault();setBox({left:.1,top:.1,right:.9,bottom:.9});
          }
        }}
        onPointerDown={begin} onPointerMove={drag} onPointerUp={end} onPointerCancel={end}
        onLostPointerCapture={e=>{
          if(gesture.current?.id===e.pointerId){
            setBox(gesture.current.base);gesture.current=null;
          }
        }}>
        <img draggable={false} alt={source.name} src={'data:image/webp;base64,'+encoded}
          onLoad={e=>setAspect(e.target.naturalWidth/e.target.naturalHeight)}/>
        {box&&<div className="sq-crop-frame" style={regionStyle(box)}>
          <button type="button" data-handle="move" onKeyDown={arrow} aria-label={c.move} title={c.keyboard}/>
          {corners.map((name,i)=><button key={name} type="button" data-handle={name} onKeyDown={arrow} aria-label={c.corners[i]} title={c.keyboard}/>)}
        </div>}
      </div>
      <div className="sq-region-tools">
        <button type="button" className="btn btn-ghost btn-sm" disabled={!box||saving} onClick={()=>{setBox(null);setError('')}}>{c.reset}</button>
        {custom&&<button type="button" className="btn btn-ghost btn-sm" disabled={saving} onClick={()=>apply('inherit')}>{c.inherit}</button>}
        <small>{c.only}</small>
      </div>
      {count>1&&<p className="qb-help">
        <strong>{source.archiveName&&source.archiveName+' · '}{c.notice} · {count}</strong> {c.keep} {!source.batchId&&c.legacy}
      </p>}
      {error&&<p className="qb-error" role="alert">{error}</p>}
      <footer>
        <button type="button" className="btn btn-primary" disabled={saving} onClick={()=>apply('single')}>{c.single}</button>
        {count>1&&<button type="button" className="btn btn-outline" disabled={saving||(!box&&!source.batchRegion)} onClick={()=>apply('batch')}>
          {!box&&source.batchRegion?c.resetBatch:source.archiveName?c.zip:c.batch}
        </button>}
      </footer>
    </dialog>
  </div>;
}
