import {useEffect, useState} from 'react';
import {Link, useSearchParams} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {ArrowRight, ArrowDown, Check, ChevronDown, Library, Play, RotateCw} from 'lucide-react';
import api from '../api';
import {Preparation, usePreparation} from './PreparationForm';
import {courseLanguage, languageName, returningCourse} from './preparation';
import CourseEditLink from './CourseEditLink';
import {studyPath, reviewLinks} from './studyPath';
import './learning.css';

const labels = {
  ru: {resume:'Продолжить обучение', next:'Следующая тема', start:'Начать обучение', count:'Пройдено тем', step:'Шаг', review:'Стоит повторить', reason:'По ошибкам в пробниках', finished:'Все темы пройдены', failed:'Не удалось загрузить темы для повторения',
    title:'Моё обучение', program:'Направление', subjects:'Профильные предметы', topics:'Темы', outline:'Программа', courses:'Курсы', all:'Все курсы', more:'Открыть курс', progress:'Пройдено', empty:'Материалы по предмету ещё не опубликованы. Пока можно изучить список тем.', none:'Программа пока не опубликована.', loading:'Загружаем программу…', error:'Не удалось загрузить программу', retry:'Повторить'},
  kk: {resume:'Оқуды жалғастыру', next:'Келесі тақырып', start:'Оқуды бастау', count:'Өтілген тақырыптар', step:'Қадам', review:'Қайталауға арналған тақырыптар', reason:'Сынақтағы қателер бойынша', finished:'Барлық тақырыптар өтілді', failed:'Қайталау тақырыптарын жүктеу мүмкін болмады',
    title:'Менің оқуым', program:'Бағыт', subjects:'Бейіндік пәндер', topics:'Тақырыптар', outline:'Оқу бағдарламасы', courses:'Курстар', all:'Барлық курстар', more:'Курсты ашу', progress:'Аяқталды', empty:'Пән материалдары әлі жарияланбаған. Әзірге тақырыптармен таныса аласыз.', none:'Бағдарлама әлі жарияланбаған.', loading:'Бағдарлама жүктелуде…', error:'Бағдарламаны жүктеу мүмкін болмады', retry:'Қайталау'},
  en: {resume:'Continue learning', next:'Next topic', start:'Start learning', count:'Topics completed', step:'Step', review:'Worth revisiting', reason:'Based on your mock exams', finished:'All topics completed', failed:'Could not load topics to review',
    title:'My learning', program:'Programme', subjects:'Profile subjects', topics:'Topics', outline:'Syllabus', courses:'Courses', all:'All courses', more:'Open course', progress:'Completed', empty:'No materials have been published for this subject yet. Explore the syllabus below.', none:'No programme is available yet.', loading:'Loading syllabus…', error:'Could not load syllabus', retry:'Try again'},
};

function Diagram({code}) {
  return <svg viewBox="0 0 160 112" aria-hidden="true" className="km-diagram" fill="none" stroke="currentColor" strokeWidth="2.5">
    {code==='ENGLISH' ? <g strokeWidth="6" strokeLinecap="round">
      <path d="M26 68V56a54 51 0 0 1 108 0v12"/>
      <rect x="16" y="57" width="24" height="40" rx="10"/><rect x="120" y="57" width="24" height="40" rx="10"/>
      <path d="M56 65v14m12-24v34m12-47v60m12-47v34m12-24v14"/>
    </g> : code==='TGO' ? <g strokeWidth="4" strokeLinejoin="round">
      <path d="M14 97V15m0 82h135M32 97V69h21v28m15 0V48h21v49m15 0V31h21v66"/>
      <path d="m31 47 32-28 29 5 38-18" strokeDasharray="6 5"/>
    </g> : code==='DB' ? <>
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

const routeCopy = {
  ru: ['Учебный маршрут','К текущей теме','О курсе','Курсы по предмету','Пройдено','Продолжить','Начать','Материалы готовятся','Шагов'],
  kk: ['Оқу бағыты','Ағымдағы тақырыпқа','Курс туралы','Пән курстары','Аяқталды','Жалғастыру','Бастау','Материалдар дайындалуда','Қадам саны'],
  en: ['Learning path','Current topic','About the course','Subject courses','Completed','Continue','Start','Materials coming soon','Steps'],
};

function Trail({current,path,c,name,words}) {
  const focus = path.resume || path.next;
  const [heading,jump,,,done,resume,start,unavailable,steps] = words;
  const index = current.topics.findIndex(t=>t.id===focus?.lesson.topic);
  const bends = [0,1,2,1];
  return <section className="km-trail">
    <div className="km-trail-head">
      <h2>{heading}</h2>
      {index > 1 && <a href="#km-current">{jump}<ArrowDown size={16}/></a>}
    </div>
    {!current.courses.length && !current.missing && <p>{c.empty}</p>}
    {current.topics.length>0 && path.completed.size===current.topics.length &&
      <p className="km-finished"><Check size={20}/>{c.finished}</p>}
    <ol>{current.topics.map((topic,i)=>{
      const active = index===i;
      const complete = path.completed.has(topic.id);
      const next = path.resume && topic.id===path.next?.lesson.topic;
      const options = current.courses.flatMap(course=>course.lessons
        .filter(lesson=>lesson.topic===topic.id).map(lesson=>({course,lesson})));
      const primary = active ? focus : next ? path.next : options[0];
      const rest = options.filter(o=>o.lesson.id!==primary?.lesson.id);
      const available = primary && (primary.course.open_study || primary.course.progress!=null);
      const url = item => item.url || (item.course.open_study || item.course.progress!=null
        ? '/lesson/'+item.lesson.id : '/courses/'+item.course.id);
      const count = primary?.lesson.steps?.length;
      const finished = primary?.lesson.steps?.filter(s=>s.done).length;
      const bend = bends[i%4];
      const content = <>
        <span className="km-orb" aria-hidden="true">{complete ? <Check strokeWidth={3}/> :
          active ? <Play size={23} fill="currentColor"/> : i+1}</span>
        <span className="km-topic-info">
          <strong>{available ? primary.lesson.title : name(topic)}</strong>
          {active ? <>
            <span>{c.step} {focus.number} / {count}{focus.step.title && ' · '+focus.step.title}</span>
            <b>{path.resume ? resume : start}<ArrowRight size={17}/></b>
          </> : <span>{complete ? done : !primary ? unavailable : !available ? c.more :
            next ? c.next : count ? steps+' · '+(finished ? finished+' / ' : '')+count : primary.course.title}</span>}
        </span>
      </>;
      return <li key={topic.id} className={active?'is-current':complete?'is-done':''}
        style={{'--bend':bend}} id={active?'km-current':undefined}>
        {i<current.topics.length-1 && <svg aria-hidden="true" className="km-connector" viewBox="0 0 100 100" preserveAspectRatio="none">
          <path d={bends[(i+1)%4]>bend?'M0 0 C0 72 100 50 100 100':'M100 0 C100 55 0 45 0 100'}
            vectorEffect="non-scaling-stroke" />
        </svg>}
        {primary ? <Link to={url(primary)} className="km-stop" aria-current={active?'step':undefined}>{content}</Link>
          : <div className="km-stop">{content}</div>}
        {rest.map(item=><Link className="km-extra" key={item.lesson.id} to={url(item)}>
          {item.lesson.title} · {item.course.title} <ArrowRight size={15}/>
        </Link>)}
      </li>;
    })}</ol>
  </section>;
}

function Review({links,c,retry,error}) {
  if(error) return <div role="status">{c.failed} <button onClick={retry}>{c.retry}</button></div>;
  if(!links.length) return null;
  return <details className="km-revisit" open={!window.matchMedia('(max-width: 760px)').matches}>
    <summary><RotateCw size={18}/>{c.review} · {links.length}<ChevronDown size={17}/></summary>
    <p>{c.reason}</p>
    {links.map(({url, lesson})=><Link key={lesson.id} to={url}>{lesson.title}<ArrowRight size={16}/></Link>)}
  </details>;
}

export default function Learning({isAdmin}) {
  const {i18n} = useTranslation();
  const lang = (i18n.resolvedLanguage || i18n.language || 'ru').split('-')[0];
  const c = labels[lang] || labels.ru;
  const name = item => lang==='kk' && item.title_kk ? item.title_kk : item.title;
  const [params,setParams] = useSearchParams();
  const prep = usePreparation();
  const pref = prep.preference;
  const [rows,setRows] = useState(null);
  const [reviews,setReviews] = useState(null);
  const [reviewRetry,setReviewRetry] = useState(0);
  useEffect(()=>{
    const controller = new AbortController();
    api.get('exams/progress/', {signal:controller.signal,inlineError:true})
      .then(({data})=>{if(!controller.signal.aborted) setReviews(data.groups);})
      .catch(()=>{if(!controller.signal.aborted) setReviews(false);});
    return ()=>controller.abort();
  },[reviewRetry]);
  const [retry,setRetry] = useState(0);
  useEffect(()=>{
    const controller = new AbortController();
    api.get('courses/learning/', {signal:controller.signal,inlineError:true})
      .then(({data})=>{if(!controller.signal.aborted) setRows(data);})
      .catch(()=>{if(!controller.signal.aborted) setRows(false);});
    return ()=>controller.abort();
  },[retry]);
  const programs = [...new Map((rows || []).filter(r=>r.program.code!=='COMMON').map(r=>[r.program.code,r.program])).values()];
  const returning = returningCourse(rows || [],params.get('course'));
  const program = (returning?.program.code!=='COMMON' && returning?.program) || programs.find(p=>p.code===params.get('program')) || programs.find(p=>p.code===pref?.program_code) || programs.find(p=>p.code==='M094') || programs[0];
  const subjects = (rows || []).filter(r=>r.program.id===program?.id || r.program.code==='COMMON')
    .map(row=>courseLanguage(row,pref,returning?.language || params.get('materials')));
  const paths = new Map(subjects.map(r=>[r.id,studyPath(r,r.language || lang)]));
  const recent = subjects.filter(r=>paths.get(r.id).last && paths.get(r.id).resume)
    .sort((a,b)=>paths.get(b.id).last.localeCompare(paths.get(a.id).last))[0];
  const current = subjects.find(r=>r.subject.code===(returning?.subject || params.get('subject'))) || recent ||
    subjects.find(r=>paths.get(r.id).resume) || subjects.find(r=>paths.get(r.id).next) || subjects[0];
  const path = paths.get(current?.id);
  const words = routeCopy[lang] || routeCopy.ru;
  const [,,about,editions] = words;
  const links = path ? reviewLinks(reviews || [],path) : [];
  const courses = current?.courses || [];
  return <div className="km-study">
    <header><h1>{c.title}</h1><Link to="/courses/library"><Library size={18}/>{c.all}</Link></header>
    {!pref && <Preparation state={prep} onSave={({program_code})=>setParams({program:program_code},{replace:true})}/>}
    {!current || prep.pending ? <div role="status">{rows===false ? <>{c.error} <button onClick={()=>{setRows(null);setRetry(n=>n+1)}}><RotateCw size={16}/>{c.retry}</button></> : rows===null || prep.pending ? c.loading : c.none}</div> : <>
      <div className="km-program">
        {programs.length===1 ? <span>{program.code} · {name(program)}</span> :
          <select aria-label={c.program} value={program?.code || ''} onChange={e=>setParams({program:e.target.value})}>
            {programs.map(p=><option key={p.id} value={p.code}>{p.code} · {name(p)}</option>)}
          </select>}
        <div>
          {pref && <Preparation state={prep}/>}
          {isAdmin && courses.length===1 && <CourseEditLink courseId={courses[0].id}/>}
          {courses.length===1 && <Link to={'/courses/'+courses[0].id}>{about}<ArrowRight size={16}/></Link>}
        </div>
      </div>
      <div className="km-subjects" role="group" aria-label={c.title}>
        {subjects.map(row=><button type="button" key={row.id} aria-pressed={current.id===row.id}
            onClick={()=>setParams({program:program?.code || '',subject:row.subject.code,...(current.switched?{materials:current.language}:{})},{replace:true})}>
          <span><small>{row.subject.code} {current.id===row.id && <Check size={16}/>}</small>
          <strong>{name(row.subject)}</strong><span>{c.count} · {paths.get(row.id).completed.size} / {row.topics.length}
          {row.courses.length===1 && row.courses[0].progress!=null && ' · '+row.courses[0].progress+'%'}</span></span>
          <Diagram code={row.subject.code}/>
        </button>)}
      </div>
      {(current.alternate || current.switched) && <div className="prep-alt">
        {current.missing && <span>{prep.c.missing}</span>}
        {current.switched && <strong>{languageName[current.language]}</strong>}
        <button type="button" onClick={()=>setParams({
          program:program?.code || '',subject:current.subject.code,...(current.switched?{}:{materials:current.alternate})
        },{replace:true})}>
          {current.switched ? prep.c.back : prep.c.show+' · '+languageName[current.alternate]}
        </button>
      </div>}
      <div key={current.id} className="km-journey" aria-live="polite">
        {(links.length>0 || reviews===false) && <Review c={c} links={links} error={reviews===false}
          retry={()=>{setReviews(null);setReviewRetry(n=>n+1)}}/>}
        <Trail current={current} path={path} c={c} name={name} words={words}/>
      </div>
      {courses.length>1 && <section className="km-editions"><h2>{editions}</h2>
        {courses.map(course=><div key={course.id} className="flex flex-wrap items-center gap-x-4">
          <Link to={'/courses/'+course.id}>
            {course.title} · {course.language==='kk'?'Қазақша':'Русский'} {course.progress!=null && ' · '+course.progress+'%'}<ArrowRight size={16}/>
          </Link>
          {isAdmin && <CourseEditLink courseId={course.id} title={course.title+' · '+languageName[course.language]}/>}
        </div>)}
      </section>}
    </>}
  </div>;
}
