import {useEffect, useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {ImagePlus, ZoomIn, X} from 'lucide-react';
import api from '../api';
import './question-image.css';

const copy = {
  ru: {title:'Иллюстрация к вопросу', add:'Добавить изображение', replace:'Заменить', remove:'Убрать', zoom:'Увеличить', close:'Закрыть', loading:'Загрузка изображения…', retry:'Загрузить изображение снова', hint:'PNG, JPEG или WebP до 8 МБ. Оставьте только условие, без подсказок и отметок ответа.', error:'Не удалось подготовить изображение. Проверьте формат и размер файла.', scope:'Иллюстрации доступны для назначения «Пробники».'},
  kk: {title:'Сұраққа арналған сурет', add:'Сурет қосу', replace:'Ауыстыру', remove:'Алып тастау', zoom:'Үлкейту', close:'Жабу', loading:'Сурет жүктелуде…', retry:'Суретті қайта жүктеу', hint:'PNG, JPEG немесе WebP, 8 МБ дейін. Жауап белгілері мен кеңестерді алып тастаңыз.', error:'Суретті дайындау мүмкін болмады. Файл пішімі мен өлшемін тексеріңіз.', scope:'Суреттер тек сынақ тестіне қолжетімді.'},
  en: {title:'Question illustration', add:'Add image', replace:'Replace', remove:'Remove', zoom:'Enlarge', close:'Close', loading:'Loading image…', retry:'Retry image download', hint:'PNG, JPEG or WebP up to 8 MB. Remove hints and answer markings.', error:'Could not prepare the image. Check the file type and size.', scope:'Images are available for exam-only questions.'},
};
function useLabels(){
  const {i18n}=useTranslation();
  return copy[(i18n.resolvedLanguage||i18n.language).split('-')[0]] || copy.ru;
}

export function hasImage(item){
  return Boolean(item.image_data === undefined ? item.image_id : item.image_data);
}

export default function QuestionImage({item,attemptId,overlay}){
  if(!hasImage(item)) return null;
  const id=item.image_data ? null : item.image_id;
  return <Illustration key={(attemptId||'bank')+'-'+id} id={id} attemptId={attemptId} local={item.image_data} overlay={overlay}/>;
}

function Illustration({id,attemptId,local,overlay}){
  const c=useLabels();
  const dialog=useRef(null);
  const [encoded,setEncoded]=useState(null);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    if(!id) return;
    let active=true;
    const query=attemptId?'?attempt='+encodeURIComponent(attemptId):'';
    api.get('/quizzes/bank/images/'+encodeURIComponent(id)+'/'+query)
      .then(({data})=>{if(active)setEncoded(data.webp||false)})
      .catch(()=>{if(active)setEncoded(false)});
    return ()=>{active=false};
  },[id,attemptId,retry]);
  if(!local && encoded===false) return <button type="button" className="btn btn-outline" onClick={()=>{setEncoded(null);setRetry(n=>n+1)}}>{c.retry}</button>;
  if(!local && !encoded) return <p role="status">{c.loading}</p>;
  const src='data:image/webp;base64,'+(local||encoded);
  return <div className="sq-illustration">
    <button type="button" className="sq-enlarge" onClick={()=>dialog.current.showModal()}>
      {overlay?<span className="sq-crop-thumb"><img src={src} alt={c.title}/><span className="sq-crop-preview" style={overlay}/></span>:<img src={src} alt={c.title}/>}
      <span><ZoomIn size={16}/>{c.zoom}</span>
    </button>
    <dialog ref={dialog} aria-label={c.title}>
      <button type="button" className="btn btn-sm" onClick={()=>dialog.current.close()}><X size={16}/>{c.close}</button>
      <div><img src={src} alt={c.title}/></div>
    </dialog>
  </div>;
}

export async function prepare(file){
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>8*1024*1024) throw Error();
  const bitmap=await createImageBitmap(file);
  try {
    const canvas=document.createElement('canvas');
    const ctx=canvas.getContext('2d');
    for(const size of [2048,1600,1280,1024]){
      const ratio=Math.min(1,size/Math.max(bitmap.width,bitmap.height));
      canvas.width=Math.max(1,Math.round(bitmap.width*ratio));
      canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
      ctx.fillStyle='white';
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const uri=canvas.toDataURL('image/webp',0.94);
      if(uri.startsWith('data:image/webp;') && uri.length<690000) return uri.split(',')[1];
    }
    throw Error();
  } finally {bitmap.close()}
}

export function ImageEditor({item,change,setBusy}){
  const c=useLabels();
  const input=useRef(null);
  const [error,setError]=useState(false);
  async function choose(e){
    const file=e.target.files[0];
    if(!file)return;
    e.target.value='';
    setBusy(true);
    setError(false);
    try {change({image_data:await prepare(file)})}
    catch {setError(true)}
    finally {setBusy(false)}
  }
  if(item.usage!=='exam') return <small>{c.scope}</small>;
  return <div className="sq-image-editor">
    <strong>{c.title}</strong>
    <small>{c.hint}</small>
    <QuestionImage item={item}/>
    <input hidden ref={input} type="file" accept="image/png,image/jpeg,image/webp" onChange={choose}/>
    <div>
      <button type="button" className="btn btn-sm btn-outline" onClick={()=>input.current.click()}><ImagePlus size={16}/>{hasImage(item)?c.replace:c.add}</button>
      {hasImage(item)&&<button type="button" className="btn btn-sm btn-ghost" onClick={()=>{change({image_data:null});setError(false)}}>{c.remove}</button>}
    </div>
    {error&&<p role="alert">{c.error}</p>}
  </div>;
}
