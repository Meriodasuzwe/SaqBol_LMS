import {useEffect, useState} from 'react';
import {Link, useSearchParams} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {ArrowRight, Check, Library, RotateCw} from 'lucide-react';
import api from '../api';
import './learning.css';

const labels = {
  ru: {title:'Моё обучение', program:'Направление', subjects:'Профильные предметы', topics:'Темы', outline:'Программа', courses:'Курсы', all:'Все курсы', more:'Открыть курс', progress:'Пройдено', empty:'Материалы по предмету ещё не опубликованы. Пока можно изучить список тем.', none:'Программа пока не опубликована.', loading:'Загружаем программу…', error:'Не удалось загрузить программу', retry:'Повторить'},
  kk: {title:'Менің оқуым', program:'Бағыт', subjects:'Бейіндік пәндер', topics:'Тақырыптар', outline:'Оқу бағдарламасы', courses:'Курстар', all:'Барлық курстар', more:'Курсты ашу', progress:'Аяқталды', empty:'Пән материалдары әлі жарияланбаған. Әзірге тақырыптармен таныса аласыз.', none:'Бағдарлама әлі жарияланбаған.', loading:'Бағдарлама жүктелуде…', error:'Бағдарламаны жүктеу мүмкін болмады', retry:'Қайталау'},
  en: {title:'My learning', program:'Programme', subjects:'Profile subjects', topics:'Topics', outline:'Syllabus', courses:'Courses', all:'All courses', more:'Open course', progress:'Completed', empty:'No materials have been published for this subject yet. Explore the syllabus below.', none:'No programme is available yet.', loading:'Loading syllabus…', error:'Could not load syllabus', retry:'Try again'},
};

function Diagram({code}) {
  return <svg viewBox="0 0 160 112" aria-hidden="true" className="km-diagram" fill="none" stroke="currentColor" strokeWidth="2.5">
    {code==='DB' ? <>
      <path d="M56 34h25v44h22M81 51h28" strokeDasharray="5 3"/>
      {[[9,13],[96,33]].map(([x,y])=><g key={x} transform={`translate(${x},${y})`}>
        <rect width="55" height="66" rx="7" fill="var(--paper)"/>
        <path d="M0 16h55M0 33h55M0 49h55M16 16v50" opacity=".55"/>
        <rect width="55" height="16" rx="5" fill="currentColor"/>
        <circle cx="8" cy="24" r="3" fill="currentColor"/><path d="M24 24h18M24 41h11M24 57h22"/>
      </g>)}
    </> : <>
      <path d="M16 69 53 18 96 45 141 16 132 88 96 45 57 94 16 69 96 45M53 18l4 76 75-6" opacity=".48"/>
      <path d="M16 69 53 18 96 45 132 88" strokeWidth="4"/>
      {[[16,69],[53,18],[96,45],[141,16],[132,88],[57,94]].map(([x,y],i)=>
        <circle key={x} cx={x} cy={y} r={i===2?11:8} fill={i===3||i===5?'var(--paper)':'currentColor'}/>)}
      <circle cx="96" cy="45" r="4" fill="var(--paper)" stroke="none"/>
    </>}
  </svg>;
}

export default function Learning() {
  const {i18n} = useTranslation();
  const lang = (i18n.resolvedLanguage || i18n.language || 'ru').split('-')[0];
  const c = labels[lang] || labels.ru;
  const name = item => lang==='kk' && item.title_kk ? item.title_kk : item.title;
  const [params,setParams] = useSearchParams();
  const [rows,setRows] = useState(null);
  const [retry,setRetry] = useState(0);
  useEffect(()=>{
    const controller = new AbortController();
    api.get('courses/learning/', {signal:controller.signal,inlineError:true})
      .then(({data})=>{if(!controller.signal.aborted) setRows(data);})
      .catch(()=>{if(!controller.signal.aborted) setRows(false);});
    return ()=>controller.abort();
  },[retry]);
  const programs = [...new Map((rows || []).map(r=>[r.program.code,r.program])).values()];
  const program = programs.find(p=>p.code===params.get('program')) || programs.find(p=>p.code==='M094') || programs[0];
  const subjects = (rows || []).filter(r=>r.program.id===program?.id);
  const current = subjects.find(r=>r.subject.code===params.get('subject')) || subjects[0];
  return <div className="km-study">
    <header><h1>{c.title}</h1><Link to="/courses/library"><Library size={18}/>{c.all}</Link></header>
    {!current ? <div role="status">{rows===false ? <>{c.error} <button onClick={()=>{setRows(null);setRetry(n=>n+1)}}><RotateCw size={16}/>{c.retry}</button></> : rows===null ? c.loading : c.none}</div> : <>
      <label className="km-program">{c.program}
        <select value={program.code} onChange={e=>setParams({program:e.target.value})}>
          {programs.map(p=><option key={p.id} value={p.code}>{p.code} · {name(p)}</option>)}
        </select>
      </label>
      <div className="km-subjects" role="group" aria-label={c.subjects}>
        {subjects.map(row=><button type="button" key={row.id} aria-pressed={current.id===row.id}
            onClick={()=>setParams({program:program.code,subject:row.subject.code},{replace:true})}>
          <span><small>{row.subject.code} {current.id===row.id && <Check size={16}/>}</small>
          <strong>{name(row.subject)}</strong><span>{c.topics} · {row.topics.length}</span></span>
          <Diagram code={row.subject.code}/>
        </button>)}
      </div>
      <section aria-live="polite">
        {current.courses.length ? <>
          <h2>{c.courses}</h2>
          {current.courses.map(course=><Link key={course.id} className="km-course" to={'/courses/'+course.id}>
            <strong>{course.title}</strong><small>{course.language?.toUpperCase()}</small>
            {course.progress!=null && <span>{c.progress} {course.progress}% <progress value={course.progress} max="100"/></span>}
            <ArrowRight size={20}/>
          </Link>)}
        </> : <p>{c.empty}</p>}
        <h2>{c.outline}</h2>
        <ol>{current.topics.map(topic=><li key={topic.id}>
          <small>{topic.code}</small><div>{name(topic)}
          {current.courses.map(course=>course.lessons.filter(l=>l.topic===topic.id).map(lesson=>
            <Link key={lesson.id} to={course.open_study || course.progress!=null ? '/lesson/'+lesson.id : '/courses/'+course.id}>
              {course.open_study || course.progress!=null ? lesson.title : c.more+' · '+course.title} · {course.language?.toUpperCase()} <ArrowRight size={16}/>
            </Link>))}
          </div></li>)}</ol>
      </section>
    </>}
  </div>;
}
