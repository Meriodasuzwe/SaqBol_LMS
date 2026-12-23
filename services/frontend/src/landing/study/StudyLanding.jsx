import GrantTeaser from '../../grants/GrantTeaser';
import {grantsCopy} from '../../grants/copy';
import Wordmark from '../../Wordmark';
import { useEffect } from 'react';
import { ArrowRight, ArrowDown, Clock3, Files, Target } from 'lucide-react';
import Routes from './graph';
import Tour from './tour';
import { copy } from './copy';
import './study.css';

function SubjectIcon({database}) {
  return <svg className="sl-subject-icon sl-pen" viewBox="0 0 90 78" strokeWidth="2.5" aria-hidden="true">
    {database ? <>
      {[50,32,14].map((y,i)=><g key={y} transform={'translate(0 '+y+')'}>
        <path d="M14 1v14a31 10 0 0 0 62 0V1" fill={i===1?'#fff':'#ffdb55'}/>
        <ellipse cx="45" cy="1" rx="31" ry="10" fill="#ffe990"/>
        <path d="M23 12v3"/>
      </g>)}
    </> : <>
      <path d="M45 17L19 38v24M45 17l26 21v24M19 38l26 24"/>
      {[[45,13],[19,38],[71,38],[19,64],[45,64],[71,64]].map(([x,y],i)=>
        <circle key={i} cx={x} cy={y} r="9" fill={i%3===0?'#225bf5':i===2?'#ffdb55':'white'}/>)}
    </>}
  </svg>;
}

export default function StudyLanding({lang, onLanguageChange, isLoggedIn = false, site = ''}) {
  const c = copy[lang];
  useEffect(()=>{
    const previousTitle = document.title;
    const previousLang = document.documentElement.lang;
    document.documentElement.lang=lang;
    document.title='KazMagistr · '+c.exam+' M094';
    return () => {
      document.title = previousTitle;
      document.documentElement.lang = previousLang;
    };
  },[lang,c]);
  const examLink = (text)=><a className="sl-action" href={site+'/exams'}>{text}<ArrowRight size={21}/></a>;
  return <div className="sq-study">
    <header id="top">
      <nav className="km-frame">
        <a className="km-home" href="#top"><Wordmark /></a>
        <div className="sl-menu"><a href="#tour">{c.how}</a><a href="#format">{c.format}</a><a href={site+'/grants'}>{grantsCopy(lang).nav}</a></div>
        <div className="sl-account">
          <button lang={lang==='ru'?'kk':'ru'} onClick={()=>onLanguageChange(lang==='ru'?'kk':'ru')}>{c.lang}</button>
          <a className="sl-login" href={site+(isLoggedIn?'/profile':'/login')}>{isLoggedIn?c.profile:c.login}</a>
        </div>
      </nav>
    </header>
    <main>
      <section className="sl-intro sl-wrap">
        <div className="sl-lead">
          <h1>{c.title[0]}{lang==='kk' && <br/>}<span>{c.title[1]}
            <svg viewBox="0 0 100 13" preserveAspectRatio="none" aria-hidden="true">
              <path d="M2 9Q40 -2 97 5Q65 5 12 12Z" fill="currentColor"/>
            </svg></span>{lang==='ru'?<br/>:' '}{c.title[2]}</h1>
          <p>{c.intro}</p>
          <div className="sl-lead-actions">{examLink(c.start)}
            <a href="#tour">{c.how}<ArrowDown size={17}/></a>
          </div>
        </div>
        <Routes c={c}/>
      </section>
      <section className="sl-overview" aria-label={c.format}>
        <div className="sl-wrap">
          <a href="#format"><b>M094</b><span>{c.program}</span></a>
          <ul>{[[Files,50,c.questions],[Clock3,100,c.minutes],[Target,70,c.pts]].map(([Icon,n,unit])=>
            <li key={n}><Icon size={22} strokeWidth={1.8}/><span><b>{n}</b> {unit}</span></li>)}</ul>
        </div>
      </section>
      <Tour c={c}/>
      <section id="format">
        <div className="sl-wrap">
          <h2>{c.exam} M094</h2>
          <p>{c.program} · {c.langNote}</p>
          <div className="sl-subjects">
            {c.subjects.map((name,i)=><article key={name}>
              <SubjectIcon database={!!i}/>
              <div><h3>{name}</h3>
              <p>{i?20:30} {c.questions} · {i?40:30} {c.pts}</p>
              <p>{i?c.multiple:c.single}</p></div>
            </article>)}
          </div>
          {examLink(c.open)}
        </div>
      </section>
      <GrantTeaser site={site} c={grantsCopy(lang)}/>
    </main>
  </div>;
}
