import {useEffect, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {Link} from 'react-router-dom';
import {Check, Pencil} from 'lucide-react';
import api from '../api';
import {languageName} from './preparation';
import './preparation.css';

const copy = {
  ru: {
    title:'К чему готовимся?', settings:'Настройки подготовки', program:'Направление', language:'Язык подготовки',
    hint:'На этом языке будем подбирать курсы и пробники. Язык интерфейса останется прежним.',
    save:'Сохранить', saved:'Настройки сохранены', error:'Не удалось сохранить выбор. Попробуйте ещё раз.',
    load:'Не удалось загрузить настройки подготовки.', retry:'Повторить', empty:'Пока нет доступных направлений.',
    change:'Изменить настройки подготовки', missing:'По этому предмету пока нет курса на выбранном языке.',
    show:'Показать курсы', back:'Вернуться к выбранному языку', exam:'На выбранном языке пока нет доступного пробника для вашего направления. Можно выбрать другой вариант ниже.',
  },
  kk: {
    title:'Қай бағытқа дайындаласыз?', settings:'Дайындық параметрлері', program:'Бағыт', language:'Дайындық тілі',
    hint:'Курстар мен сынақтарды осы тілде ұсынамыз. Интерфейс тілі өзгермейді.',
    save:'Сақтау', saved:'Параметрлер сақталды', error:'Таңдауды сақтау мүмкін болмады. Қайталап көріңіз.',
    load:'Дайындық параметрлерін жүктеу мүмкін болмады.', retry:'Қайталау', empty:'Қолжетімді бағыттар әзірге жоқ.',
    change:'Дайындық параметрлерін өзгерту', missing:'Бұл пән бойынша таңдалған тілде курс әзірге жоқ.',
    show:'Курстарды көрсету', back:'Таңдалған тілге оралу', exam:'Бұл бағытта таңдалған тілде сынақ әзірге жоқ. Төменнен басқа нұсқаны таңдауға болады.',
  },
  en: {
    title:'What are you preparing for?', settings:'Study preferences', program:'Programme', language:'Study language',
    hint:'We’ll use this language for courses and mock exams. Your interface language stays the same.',
    save:'Save', saved:'Preferences saved', error:'Could not save your preferences. Try again.',
    load:'Could not load study preferences.', retry:'Retry', empty:'No programmes available yet.',
    change:'Edit study preferences', missing:'This subject has no course in your study language yet.',
    show:'Show courses', back:'Return to your study language', exam:'No mock exam is available for this programme in your study language yet. You can choose a different option below.',
  },
};

export function usePreparation() {
  const {i18n} = useTranslation();
  const lang = (i18n.resolvedLanguage || i18n.language).split('-')[0];
  const [data,setData] = useState(null);
  const [retry,setRetry] = useState(0);
  useEffect(()=>{
    const controller = new AbortController();
    api.get('courses/preparation/', {signal:controller.signal, inlineError:true})
      .then(({data})=>{if(!controller.signal.aborted) setData(data);})
      .catch(()=>{if(!controller.signal.aborted) setData(false);});
    return ()=>controller.abort();
  },[retry]);
  return {lang, c:copy[lang] || copy.ru, pending:data===null, failed:data===false,
    programs:data?.programs || [], preference:data?.preference,
    retry:()=>{setData(null);setRetry(n=>n+1);},
    apply:preference=>setData(prev=>({...prev,preference}))};
}

export function Preparation({state, settings=false, onSave}) {
  const {lang,c,programs,preference} = state;
  const [code,setCode] = useState('');
  const [chosen,setChosen] = useState('');
  const [status,setStatus] = useState('');
  const program = code || preference?.program_code || programs[0]?.code;
  const language = chosen || preference?.language;
  const changed = language && (language!==preference?.language || program!==preference?.program_code);
  if(state.pending) return null;
  if(state.failed) return <p role="alert">{c.load} <button type="button" className="btn btn-sm" onClick={state.retry}>{c.retry}</button></p>;
  if(!programs.length) return settings ? <p>{c.empty}</p> : null;
  if(!settings && preference) return <Link className="prep-edit" to="/settings" title={c.change}>
    {languageName[preference.language]}<Pencil size={14} aria-label={c.change}/>
  </Link>;

  async function save(e) {
    e.preventDefault();
    if (!changed || status==='saving') return;
    setStatus('saving');
    try {
      const {data} = await api.put('courses/preparation/',{program_code:program,language},{inlineError:true});
      state.apply(data);
      setStatus('saved');
      onSave?.(data);
    } catch { setStatus('error'); }
  }
  return <form onSubmit={save} className="prep-form">
    <h2>{settings ? c.settings : c.title}</h2>
    <p>{c.hint}</p>
    <div className="prep-fields">
      <label>{c.program}
        <select value={program} disabled={status==='saving'} onChange={e=>{setCode(e.target.value);setStatus('');}}>
          {programs.map(p=><option key={p.code} value={p.code}>{p.code} · {lang==='kk' && p.title_kk || p.title}</option>)}
        </select>
      </label>
      <fieldset disabled={status==='saving'}>
        <legend>{c.language}</legend>
        <div>{Object.entries(languageName).map(([key,name])=>
          <label key={key}><input type="radio" name="studyLanguage" value={key} checked={key===language}
            onChange={()=>{setChosen(key);setStatus('');}}/>{name}</label>)}</div>
      </fieldset>
      <button type="submit" disabled={!changed || status==='saving'}>{status==='saving'?'…':c.save}</button>
    </div>
    {status==='error' && <p role="alert">{c.error}</p>}
    {status==='saved' && <p role="status"><Check size={16}/>{c.saved}</p>}
  </form>;
}

export function PreparationSettings() {
  const state = usePreparation();
  return <Preparation state={state} settings/>;
}
