import {useEffect,useState} from 'react';
import {bankCopy} from './copy';
import {readinessCopy} from './readinessCopy';
import {libraryCopy} from './library';
import {coverageRows, readinessSummary} from './readiness';

export default function BankReadiness({apiClient,topics,uiLanguage,revision,onAddQuestion,addDisabled=false}) {
 const c=readinessCopy(uiLanguage),bank=bankCopy(uiLanguage);
 const [language,setLanguage]=useState('kk'),[attempt,setAttempt]=useState(0),[state,setState]=useState(null);
 useEffect(()=>{
  let active=true;
  apiClient.get('/quizzes/bank/exam-pool/?language='+language).then(({data})=>{
   const subjects=readinessSummary(data,topics,language);
   if(active)setState({language,revision,attempt,report:data,subjects});
  }).catch(error=>{if(active)setState({language,revision,attempt,error:error.response?.status===403?'denied':'error'})});
  return()=>{active=false};
 },[apiClient,topics,language,revision,attempt]);
 // Never display a prior language/revision's successful report while refreshing.
 const current=state?.language===language&&state?.revision===revision&&state?.attempt===attempt?state:null;
 const [subject,setSubject]=useState('');
 const t=libraryCopy(uiLanguage);
 const rows=coverageRows(current?.subjects||[],subject);
 // One subject can be full while the other still lacks questions.
 const missing=current?.subjects?.reduce((total,group)=>total+group.missing,0);
 return <section className="qbc" aria-labelledby="bank-readiness-title">
  <div className="qbc-header">
   <div><h2 id="bank-readiness-title">{c.intro}</h2><p>{t.coverageHint}</p></div>
   <div className="qbc-tools">
    <select aria-label={c.language} value={language} onChange={e=>setLanguage(e.target.value)}>
     <option value="kk">Қазақша</option><option value="ru">Русский</option>
    </select>
    <button type="button" className="btn btn-outline" disabled={!current} onClick={()=>setAttempt(n=>n+1)}>{c.refresh}</button>
   </div>
  </div>
  {!current?<p role="status">{c.loading}</p>:current.error?<div role="alert"><p>{c[current.error]}</p><button type="button" className="btn btn-sm" onClick={()=>setAttempt(n=>n+1)}>{c.retry}</button></div>:<>
   <p className={'qbc-result '+(missing?'short':'enough')} role="status">{missing?t.incomplete+' · '+missing:t.complete}</p>
   <div className="qbc-filter">
    <select aria-label={bank.subject} value={subject} onChange={e=>setSubject(e.target.value)}>
     <option value="">{bank.all}</option>
     <option value="first_subject">{bank.first}</option><option value="second_subject">{bank.second}</option>
    </select>
    <p className="qb-help">{t.needs}</p>
   </div>
   {!!current.report.invalid_approved_questions.length&&<p className="qb-readiness-warning" role="alert">{c.invalid}: {current.report.invalid_approved_questions.length}. {c.invalidHelp}</p>}
   <table>
    <caption className="sr-only">{c.topic}</caption>
    <thead><tr><th scope="col">{c.topic}</th><th scope="col">{c.available}</th><th scope="col">{c.required}</th>
     <th scope="col">{t.supply}</th>{onAddQuestion&&<th scope="col" aria-label={c.add}/>}</tr></thead>
    <tbody>{rows.map(row=><tr key={row.topic_code+'/'+row.difficulty}>
     <th scope="row"><small>{row.topic_code} · {bank.level} {row.difficulty}</small><span>{row.topic_title}</span></th>
     <td><span>{c.available} </span>{row.available}</td><td><span>{c.required} </span>{row.required}</td>
     <td><b className={row.missing?'short':row.reserve?'enough':'exact'}>
      {row.missing?t.deficit+' '+row.missing:row.reserve?t.reserve+' '+row.reserve:t.exact}
     </b></td>
     {onAddQuestion&&<td><button type="button" className="btn btn-outline qb-quota-add" disabled={addDisabled}
      aria-label={c.add+' — '+row.topic_code+' · '+bank.level+' '+row.difficulty+' · '+(language==='kk'?'Қазақша':'Русский')}
      onClick={()=>onAddQuestion(row,language)}>{c.add}</button></td>}
    </tr>)}</tbody>
   </table>
   <p className="qb-help">{c.service}</p>
  </>}
 </section>;
}
