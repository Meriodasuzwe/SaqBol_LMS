import {useEffect,useState} from 'react';
import {bankCopy} from './copy';
import {readinessCopy} from './readinessCopy';
import {readinessSummary} from './readiness';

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
 return <section className="qb-readiness" aria-labelledby="bank-readiness-title">
  <div className="qb-readiness-heading"><div><h2 id="bank-readiness-title">{c.title}</h2><p className="qb-help">{c.intro}</p></div>
   <div className="qb-readiness-controls"><label><span>{c.language}</span><select value={language} onChange={e=>setLanguage(e.target.value)}><option value="kk">Қазақша</option><option value="ru">Русский</option></select></label><button type="button" className="btn btn-outline" disabled={!current} onClick={()=>setAttempt(n=>n+1)}>{c.refresh}</button></div>
  </div>
  <p className="qb-help qb-readiness-help">{c.help}</p>
  {!current?<p role="status">{c.loading}</p>:current.error?<div role="alert"><p>{c[current.error]}</p><button type="button" className="btn btn-sm" onClick={()=>setAttempt(n=>n+1)}>{c.retry}</button></div>:<>
   <p className="qb-readiness-status" role="status">{current.report.ready?c.ready:c.shortage}</p>
   {!!current.report.invalid_approved_questions.length&&<p className="qb-readiness-warning" role="alert">{c.invalid}: {current.report.invalid_approved_questions.length}. {c.invalidHelp}</p>}
   <div className="qb-readiness-subjects">{current.subjects.map(group=><details key={group.subject} className="qb-readiness-subject">
    <summary><span><strong>{group.subject==='first_subject'?bank.first:bank.second}</strong><span className="qb-help">{c.details}</span></span><span className="qb-readiness-count"><span>{c.covered}: <b>{group.covered} {c.of} {group.required}</b></span><span>{c.missing}: <b>{group.missing}</b></span></span></summary>
    <p className="qb-help">{c.service}</p>
    <table><caption className="sr-only">{group.subject==='first_subject'?bank.first:bank.second} — {c.details}</caption><thead><tr><th scope="col">{c.topic}</th><th scope="col">{c.required}</th><th scope="col">{c.available}</th><th scope="col">{c.missing}</th></tr></thead><tbody>{group.rows.map(row=><tr key={row.topic_code+'/'+row.difficulty}><th scope="row"><span>{row.topic_title}</span><small>{row.topic_code} · {bank.level}: {row.difficulty}</small>{onAddQuestion&&<button type="button" className="btn btn-outline btn-sm qb-quota-add" disabled={addDisabled} aria-label={c.add+' — '+row.topic_code+' · '+bank.level+' '+row.difficulty+' · '+(language==='kk'?'Қазақша':'Русский')} onClick={()=>onAddQuestion(row,language)}>{c.add}</button>}</th><td>{row.required}</td><td>{row.available}</td><td className={row.missing?'has-deficit':''}>{row.missing}</td></tr>)}</tbody></table>
   </details>)}</div>
  </>}
 </section>;
}
