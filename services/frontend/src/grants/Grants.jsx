import {useEffect, useState} from 'react';
import {Link, useSearchParams} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import {ArrowUpRight} from 'lucide-react';
import api from '../api';
import {grantsCopy} from './copy';
import {compareScore, grantSeries} from './stats';
import ProgramSearch from './ProgramSearch';

function Results({program, track, sources, c, lang, isLoggedIn}) {
  const [value, setValue] = useState('');
  const max = track==='profile'?70:150;
  const series = grantSeries(program,track,sources);
  const latest = program[track].at(-1);
  if (!latest) return <p role="status" className="gr-empty">{c.empty}</p>;
  const invalid = compareScore(value,track,0)?.invalid;
  const comparing = !!value && !invalid;
  return <>
    <section className="gr-summary">
      <div className="gr-main">
        <h2>{c.minimum} · {latest.year}</h2>
        <div className="gr-number">{latest.minimum} <span>/ {max}</span></div>
        <p>{c.count} · <strong>{latest.recipients}</strong></p>
      </div>
      <div className="gr-chart">
        <h2>{c.chart}</h2>
        {series.map(({year,row})=>{
          const diff = row && comparing ? compareScore(value,track,row.minimum).difference : null;
          return <div className="gr-line" key={year}>
            <span>{year}</span>
            {row ? <>
              <div className="gr-rail" aria-hidden="true">
                <div style={{width:row.minimum/max*100+'%'}}/>
                {comparing && <i style={{left:Number(value)/max*100+'%'}}/>}
              </div>
              <strong>{row.minimum}</strong>
              {diff!==null && <span className="gr-diff" aria-label={c.diff}>
                {diff>0?'+':''}{diff}
              </span>}
            </> : <span className="gr-none">{c.unavailable}</span>}
          </div>;
        })}
      </div>
    </section>
    <div className="gr-compare">
      <label>{c.score}
        <span><input inputMode="numeric" type="text" value={value} placeholder="—" aria-invalid={!!invalid}
          aria-describedby="gr-hint" onChange={e=>setValue(e.target.value.trim())}/> / {max}</span>
      </label>
      <p aria-live="polite" id="gr-hint">{invalid ? c.invalid+' '+max : <>
        {comparing && <strong>{latest.year} · {Number(value)===latest.minimum ? c.equal :
          c.diff+' '+(Number(value)>latest.minimum?'+':'')+(Number(value)-latest.minimum)}</strong>}
        {c.hint}</>}</p>
      {comparing && Number(value)>0 && <Link className="gr-set"
        to={isLoggedIn ? '/settings?tab=preparation' : '/login'}
        state={{grantGoal:{program:program.code, format:track, total:Number(value)}}}>
        {c.setGoal}
      </Link>}
    </div>
    <section className="gr-history">
      <h2>{c.detail}</h2>
      <div className="gr-table" tabIndex={0} role="region" aria-label={c.detail}>
        <table>
          <thead><tr>{[c.year,c.minimum,c.count,c.median,c.mean,c.maximum,c.source].map(t=><th key={t} scope="col">{t}</th>)}</tr></thead>
          <tbody>{[...series].reverse().map(({year,row})=><tr key={year}>
            <th scope="row">{year}</th>
            {row ? <>
              {[row.minimum,row.recipients,row.median,row.mean,row.maximum].map((n,i)=><td key={i}>{n.toLocaleString(lang)}</td>)}
              <td><a href={sources[year]+'#page='+row.page} target="_blank" rel="noopener noreferrer" aria-label={c.source+' '+year+' PDF'}>PDF <ArrowUpRight size={14}/></a></td>
            </> : <td colSpan={6}>{c.unavailable}</td>}
          </tr>)}</tbody>
        </table>
      </div>
      <details><summary>{c.notes}</summary><p>{c.explanation} {c.sourceInfo}</p></details>
    </section>
  </>;
}

export default function Grants({isLoggedIn}) {
  const {i18n} = useTranslation();
  const lang = i18n.resolvedLanguage || i18n.language;
  const c = grantsCopy(lang);
  const [params,setParams] = useSearchParams();
  const [data,setData] = useState(null);
  const [reload,retry] = useState(0);
  const code = (params.get('program') || 'M094').toUpperCase().replace(/^М/,'M');
  const track = params.get('track')==='profile'?'profile':'scientific';
  const program = data?.programs?.find(p=>p.code===code);
  useEffect(()=>{
    const controller = new AbortController();
    api.get('analytics/grants/',{signal:controller.signal,inlineError:true})
      .then(({data})=>{if(!controller.signal.aborted)setData(data)})
      .catch(()=>{if(!controller.signal.aborted)setData(false)});
    return ()=>controller.abort();
  },[reload]);
  useEffect(()=>{
    const old = document.title;
    document.title = (program ? program.code+' · ' : '')+c.heading+' | KazMagistr';
    return ()=>{document.title=old};
  },[program,c]);
  const years = Object.keys(data?.sources || {}).sort();
  return <div className="gr-page">
    <h1>{c.heading}</h1>
    <p className="gr-lead">{c.lead}{years.length>0 && ' · '+[...new Set([years[0],years.at(-1)])].join('–')}</p>
    {data===null ? <p role="status">{c.loading}</p> : data===false ?
      <p role="alert">{c.error} <button onClick={()=>{setData(null);retry(n=>n+1)}}>{c.retry}</button></p> :
      !data.programs.length ? <p>{c.unavailable}</p> : <>
        <div className="gr-controls">
          <ProgramSearch programs={data.programs} current={program} c={c} choose={program=>setParams({program,track})}/>
          <div className="gr-switch" role="group" aria-label={c.track}>
            {['scientific','profile'].map(t=><button key={t} aria-pressed={track===t}
              onClick={()=>setParams({program:code,track:t})}>{c[t]}</button>)}
          </div>
        </div>
        {program ? <Results key={program.code+track} {...{program,track,c,lang,isLoggedIn}} sources={data.sources}/> : <p>{c.missing}</p>}
      </>}
  </div>;
}
