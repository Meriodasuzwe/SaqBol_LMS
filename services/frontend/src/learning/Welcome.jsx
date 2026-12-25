import {useEffect, useRef, useState} from 'react';
import {Navigate, useNavigate} from 'react-router-dom';
import {ArrowLeft, ArrowRight, Check, Search} from 'lucide-react';
import api from '../api';
import {findPrograms} from '../grants/stats';
import {goalCopy, goalLimits, languageName} from './preparation';
import {goalPath, usePreparation} from './PreparationForm';
import './welcome.css';

const copy = {
  ru: {
    steps:['Какая магистратура вам подходит?', 'На какую специальность поступаете?', 'На каком языке хотите учиться?', 'Сколько баллов хотите набрать?', 'Всё готово!'],
    hint:'От этого зависит состав теста и максимальный балл.', skip:'Пропустить', next:'Дальше', back:'Назад',
    scientific:'Иностранный язык, тест на готовность к обучению и два профильных предмета', profile:'Только два профильных предмета',
    points:'баллов', search:'Код или название специальности', full:'Подготовка', stats:'Только гранты',
    empty:'Ничего не нашли. Попробуйте код или другое название.', later:'Пока не знаю',
    start:'Начать подготовку', grants:'Открыть статистику грантов', done:'Изменить выбор можно в настройках аккаунта.',
    note:'Прошлые результаты не гарантируют грант.', noGoal:'Сохранить без цели', step:'Шаг',
    cannot:'Не удалось сохранить настройки. Повторите попытку.', language:'Язык подготовки',
    browse:'Посмотреть статистику без сохранения', exam:'Пробник охватывает только профильные предметы, до 70 баллов.',
  },
  kk: {
    steps:['Магистратураның қай түрін таңдадыңыз?', 'Қай мамандыққа түсесіз?', 'Қай тілде дайындаласыз?', 'Қанша балл жинағыңыз келеді?', 'Бәрі дайын!'],
    hint:'Тест бөлімдері мен ең жоғары балл осы таңдауға байланысты.', skip:'Өткізіп жіберу', next:'Әрі қарай', back:'Артқа',
    scientific:'Шет тілі, оқуға дайындығын анықтау тесті және екі бейіндік пән', profile:'Тек екі бейіндік пән',
    points:'балл', search:'Мамандық коды немесе атауы', full:'Дайындық', stats:'Тек гранттар',
    empty:'Ештеңе табылмады. Кодты немесе басқа атауды енгізіңіз.', later:'Әлі білмеймін',
    start:'Дайындықты бастау', grants:'Гранттар статистикасын ашу', done:'Таңдауды аккаунт баптауларында өзгерте аласыз.',
    note:'Бұрынғы нәтижелер грантқа кепілдік бермейді.', noGoal:'Мақсатсыз сақтау', step:'Қадам',
    cannot:'Баптаулар сақталмады. Қайталап көріңіз.', language:'Дайындық тілі',
    browse:'Сақтамай статистиканы көру', exam:'Сынақта тек бейіндік пәндер бар, ең жоғары балл — 70.',
  },
  en: {
    steps:['Which degree are you pursuing?', 'What will you study?', 'Which language do you prefer?', 'What score are you aiming for?', 'You’re all set!'],
    hint:'This determines the test sections and maximum score.', skip:'Skip', next:'Continue', back:'Back',
    scientific:'Foreign language, aptitude test and two subject tests', profile:'Two subject tests only',
    points:'points', search:'Programme code or name', full:'Study materials', stats:'Grants only',
    empty:'No matches. Try a code or another name.', later:'Not sure yet', start:'Start learning', grants:'View grant statistics',
    done:'You can change these choices in your account settings.', note:'Past results do not guarantee a grant.',
    noGoal:'Save without a goal', step:'Step', cannot:'Could not save your choices. Try again.', language:'Study language',
    browse:'View statistics without saving', exam:'Mock exams cover the two subject tests only, worth up to 70 points.',
  },
};

function Art({type}) {
  return <svg viewBox="0 0 128 88" width="128" height="88" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round">
    {type==='scientific' ? <>
      <path fill="#95baff" d="M29 38v25q36 24 70 0V38"/>
      <path fill="#2056e6" d="M6 33 64 9l58 24-58 24Z"/>
      <path stroke="#fff" d="M64 32 19 47"/>
      <path d="M19 47v17"/><path fill="#ffbc52" d="m19 59-6 17h12Z"/>
      <path stroke="#fff" d="M49 64q16 6 31 0"/>
    </> : <>
      <path d="M46 29V17q0-6 6-6h24q6 0 6 6v12h-9V20H55v9Z" fill="#74d2b7"/>
      <rect x="14" y="26" width="100" height="53" rx="8" fill="#079879"/>
      <path fill="#9ee7d4" d="M14 43V31q0-6 8-6h84q8 0 8 6v12q-50 27-100 0Z"/>
      <rect x="56" y="48" width="16" height="16" rx="3" fill="#ffbc52"/>
    </>}
  </svg>;
}

const maximum = type => Object.values(goalLimits(type)).reduce((a,b)=>a+b,0);

export default function Welcome({userId}) {
  const key = userId && 'km:welcome:skip:' + userId;
  let skipped = false;
  try { skipped = key && localStorage.getItem(key)==='1'; } catch { /* storage optional */ }
  return skipped ? <Navigate replace to="/"/> : <Setup skipKey={key}/>;
}

function Setup({skipKey}) {
  const {lang,c,programs,preference,pending,failed,retry} = usePreparation(true);
  const t = copy[lang] || copy.ru;
  const g = goalCopy[lang] || goalCopy.ru;
  const navigate = useNavigate();
  const [step,setStep] = useState(0);
  const [format,setFormat] = useState('');
  const [query,setQuery] = useState('');
  const [program,setProgram] = useState(null);
  const [language,setLanguage] = useState('');
  const [score,setScore] = useState(null);
  const [status,setStatus] = useState('');
  const [grants,setGrants] = useState([]);
  const heading = useRef(null);
  const saving = status==='saving';
  const max = maximum(format);
  const statsOnly = !!program?.tracks;
  const matches = findPrograms(programs.filter(p=>!p.tracks || p.tracks.includes(format))
    .map(p=>({...p,title:(lang==='kk' && p.title_kk) || p.title})), query);
  const grantsUrl = '/grants?program='+encodeURIComponent(program?.code)+'&track='+format;
  const latest = grants.find(p=>p.code===program?.code)?.[format]?.at(-1);
  const ready = [format,program,language,score, true][step];

  useEffect(()=>{
    if (step!==3) return;
    const controller = new AbortController();
    api.get('analytics/grants/', {signal:controller.signal,inlineError:true})
      .then(({data})=>{if (!controller.signal.aborted) setGrants(data.programs || []);})
      .catch(()=>{}); // Historical data is optional.
    return ()=>controller.abort();
  },[step]);

  useEffect(()=>{
    heading.current?.focus();
    window.scrollTo(0,0);
  },[step,pending]);

  function skip(to) {
    try { if (skipKey) localStorage.setItem(skipKey,'1'); } catch { /* allow skipping without storage */ }
    navigate(to,{replace:true});
  }

  async function save(total) {
    if (saving) return;
    setStatus('saving');
    try {
      await api.put(goalPath,{program_code:program.code,language,goal:total ? {format,total} : null},{inlineError:true});
      setScore(total);
      setStatus('');
      setStep(4);
    } catch { setStatus('error'); }
  }

  if (preference) return <Navigate replace to="/"/>;
  if (pending) return <main className="min-h-screen grid place-items-center"><span role="status" className="loading loading-spinner"/></main>;

  return <main className="km-welcome">
    <header>
      <span className="km-wordmark">Kaz<span>Magistr</span></span>
      {step<4 && <button disabled={saving} onClick={()=>skip('/')}>{t.skip}</button>}
    </header>
    {failed || !programs.length ? <section><p role="alert">{failed?c.load:c.empty}</p>
      <button className="kw-primary" onClick={retry}>{c.retry}</button></section> :
    <section>
      {step<4 && <div className="kw-progress">
        <span>{t.step} {step+1} / 4</span>
        <progress value={step+1} max="4"/>
      </div>}
      <div className="kw-stage" key={step}>
        {step===4 && <Check className="kw-success" size={54}/>}
        <h1 tabIndex={-1} ref={heading}>{t.steps[step]}</h1>
        {step===0 && <>
          <p>{t.hint}</p>
          <div className="kw-grid">
            {['scientific','profile'].map(type=><button key={type} aria-pressed={format===type} onClick={()=>{
              if (type!==format) {setFormat(type); setScore(null); setQuery(''); setProgram(null);}
            }}>
              <Art type={type}/><strong>{g[type]}</strong><span>{t[type]}</span>
              <b>{maximum(type)} {t.points}</b>
            </button>)}
          </div>
        </>}
        {step===1 && <>
          <label className="kw-search"><Search size={20}/><input type="search" value={query} aria-label={t.search} placeholder={t.search}
            onChange={e=>{setQuery(e.target.value);setProgram(null);}}/></label>
          <div className="kw-list">
            {!matches.length && <p>{t.empty}</p>}
            {matches.map(p=><button key={p.code} aria-pressed={p.code===program?.code} onClick={()=>setProgram(p)}>
              <b>{p.code}</b><span>{p.title}</span><small>{p.tracks?t.stats:t.full}</small>
            </button>)}
          </div>
          {statsOnly && <p>{g.statsOnly}</p>}
        </>}
        {step===2 && <>
          <p>{statsOnly?g.statsOnly:c.hint}</p>
          <div className="kw-grid kw-languages">
            {Object.entries(languageName).map(([code,name])=><button key={code} aria-pressed={language===code} onClick={()=>setLanguage(code)}>
              <strong lang={code}>{name}</strong>
            </button>)}
          </div>
        </>}
        {step===3 && <>
          <p>{program.code} · {g[format]}</p>
          <div className="kw-score"><strong>{score ?? '—'}</strong> {g.out} {max}</div>
          <input type="range" min="1" max={max} disabled={saving} aria-label={g.total}
            value={score ?? Math.round(max*0.8)} onChange={e=>setScore(Number(e.target.value))}/>
          <div className="kw-presets">
            {[0.6,0.8,1].map(f=><button key={f} disabled={saving} aria-pressed={score===Math.round(max*f)} onClick={()=>setScore(Math.round(max*f))}>{Math.round(max*f)}</button>)}
          </div>
          {latest?.minimum!=null && <p>{g.grantMin} · {latest.year} — <b>{latest.minimum} / {max}</b><br/>{t.note}</p>}
          {!statsOnly && format==='scientific' && <p>{t.exam}</p>}
          <button className="kw-later" disabled={saving} onClick={()=>statsOnly?skip(grantsUrl):save(null)}>
            {statsOnly?t.browse:t.later+' · '+t.noGoal}
          </button>
        </>}
        {step===4 && <>
          <p>{t.done}</p>
          <dl>{[[g.program,program.code+' · '+program.title],[g.type,g[format]],[t.language,languageName[language]],
            ...(score?[[g.title,score+' / '+max]]:[])].map(([label,value])=>
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          {statsOnly && <p>{g.statsOnly}</p>}
        </>}
        {status==='error' && <p role="alert">{t.cannot}</p>}
      </div>
      <footer>
        {step>0 && step<4 && <button disabled={saving} onClick={()=>{setStatus('');setStep(step-1);}}><ArrowLeft size={18}/>{t.back}</button>}
        <button className="kw-primary" disabled={!ready || saving} onClick={()=>{
          if (step===4) navigate(statsOnly?grantsUrl:'/',{replace:true});
          else if (step===3) save(score);
          else {
            if (step===2 && !score) setScore(Math.round(max*0.8));
            setStep(step+1);
          }
        }}>{saving?'…':step===4?(statsOnly?t.grants:t.start):step===3?c.save:t.next}<ArrowRight size={19}/></button>
      </footer>
    </section>}
  </main>;
}
