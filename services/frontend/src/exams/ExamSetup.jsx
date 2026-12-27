import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Clock3, Check, BookOpen, RotateCcw } from 'lucide-react';
import api from '../api';
import {Preparation, usePreparation} from '../learning/PreparationForm';
import {selectExam, languageName} from '../learning/preparation';
import { DemoNotice, ExamDialog, ExamLoading, formatDate } from './ExamPrimitives';
import ExamProgress from './ExamProgress';

function resumableRows(data, configurationId) {
  if (!Array.isArray(data?.results) || data.results.some(row => typeof row?.id !== 'string' || row.status !== 'active' || row.configuration?.id !== configurationId)) throw new Error('Invalid active-attempt response');
  return data.results;
}

function AttemptList({ type, c, language, requested }) {
  const [data, setData] = useState({ results: [], next_offset: null });
  const [visible, setVisible] = useState(3);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const load = useCallback(async (offset = 0) => {
    setLoading(true); setError(false);
    try {
      const response = await api.get('exams/attempts/', { params: { status: type, offset } });
      setData(previous => ({ ...response.data, results: offset ? [...previous.results, ...response.data.results] : response.data.results }));
    } catch { setError(true); } finally { setLoading(false); }
  }, [type]);
  useEffect(() => { load(); }, [load]);
  const more = async () => {
    if (visible >= data.results.length && data.next_offset !== null) await load(data.next_offset);
    setVisible(value => value + 5);
  };
  const list = <div className="exam-attempt-list">
    {data.results.slice(0, visible).map(attempt => <div className="exam-attempt-row" key={attempt.id}>
      <div><strong>{attempt.configuration.title}</strong><span>{formatDate(type === 'active' ? attempt.started_at : attempt.completed_at, language)}</span></div>
      {type === 'completed' && attempt.result?.grading && <span className="exam-list-score">{attempt.result.grading.earned_points} / {attempt.result.grading.max_points} {c.points}</span>}
      <Link className="exam-button exam-button-quiet" to={'/exams/attempts/' + attempt.id + (type === 'completed' ? '/result' : '')}>{type === 'active' ? c.resume : c.result}<ArrowRight size={16} aria-hidden="true" /></Link>
    </div>)}
    {!loading && !error && !data.results.length && <p className="exam-muted">{type === 'active' ? c.noActive : c.noHistory}</p>}
    {loading && <p role="status" className="exam-muted">{c.load}</p>}
    {error && <div className="exam-notice" role="alert"><p>{c.loadError}</p><button className="exam-button exam-button-quiet" onClick={() => load(data.results.length ? data.next_offset || 0 : 0)}>{c.retry}</button></div>}
    {(visible < data.results.length || data.next_offset !== null) && <button className="exam-button exam-button-quiet" onClick={more} disabled={loading}>{c.more}</button>}
  </div>;
  if (type === 'active') return list;
  // History finalizes expired attempts before progress is read.
  return <>
    {data.results.length > 0 && <ExamProgress c={c} language={language} requested={requested}/>}
    {!data.results.length ? list : <details className="exam-history"><summary><BookOpen size={19} aria-hidden="true" />{c.history}</summary>{list}</details>}
  </>;
}

export default function ExamSetup({ c, language }) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const results = params.get('view') === 'results';
  const [configurations, setConfigurations] = useState([]);
  const prep = usePreparation();
  const [choice, setSelectedId] = useState('');
  const selectedId = choice || (prep.pending ? '' : selectExam(configurations, prep.preference, params.get('configuration')));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState('');
  const [resumeState, setResumeState] = useState(null);
  const [resumeReload, setResumeReload] = useState(0);
  const [confirmNew, setConfirmNew] = useState(null);
  const startIds = useRef(new Map());
  const startBusy = useRef(false);
  const load = useCallback(async () => {
    setLoading(true); setError(false);
    try {
      const { data } = await api.get('exams/configurations/');
      setConfigurations(data);
      setSelectedId(previous => data.some(item => item.id === previous && item.available) ? previous : '');
    } catch { setError(true); } finally { setLoading(false); }
  }, [params]);
  useEffect(() => { load(); }, [load]);
  const selected = configurations.find(config => config.id === selectedId);
  const demo = configurations.find(config => config.is_demo && config.available);
  const formats = configurations.filter(config => !config.is_demo);
  useEffect(() => {
    if (!selectedId) return;
    let live = true;
    setConfirmNew(null);
    setResumeState({configurationId:selectedId, state:'loading'});
    api.get('exams/attempts/', {params:{status:'active', configuration_id:selectedId}}).then(({data}) => {
      const items=resumableRows(data,selectedId);
      if(live)setResumeState({configurationId:selectedId,state:'ready',items});
    }).catch(() => {if(live)setResumeState({configurationId:selectedId,state:'error'})});
    return () => {live=false};
  }, [selectedId,resumeReload]);
  const resumeReady=resumeState?.configurationId===selectedId&&resumeState.state==='ready';
  const resumeFailed=resumeState?.configurationId===selectedId&&resumeState.state==='error';
  const existing=resumeReady?resumeState.items[0]:null;
  const start = async (confirmed=false) => {
    if (startBusy.current || !selected?.available || !resumeReady) return;
    startBusy.current = true; setStarting(true); setStartError('');
    let checked=false;
    try {
      // Recheck on click: an attempt may have been started in another tab.
      const {data:activeData}=await api.get('exams/attempts/',{params:{status:'active',configuration_id:selected.id}});
      const items=resumableRows(activeData,selected.id);
      checked=true;setResumeState({configurationId:selected.id,state:'ready',items});
      if(items.length&&(!confirmed||confirmNew?.configurationId!==selected.id)){
        setConfirmNew({configurationId:selected.id,attempt:items[0]});return;
      }
      if (!startIds.current.has(selected.id)) startIds.current.set(selected.id, crypto.randomUUID());
      const { data } = await api.post('exams/attempts/', { configuration_id: selected.id, request_id: startIds.current.get(selected.id) });
      setConfirmNew(null);
      navigate('/exams/attempts/' + data.id + (data.status === 'completed' ? '/result' : ''));
    } catch (failure) {
      if(!checked){setResumeState({configurationId:selected.id,state:'error'});setConfirmNew(null);return;}
      const detail = failure.response?.data?.configuration_id;
      setStartError(typeof detail === 'string' ? detail : c.startError);
    } finally { startBusy.current = false; setStarting(false); }
  };
  return <div className="exam-page exam-setup">
    <header className="exam-setup-heading"><h1>{c.title}</h1></header>
    <nav className="exam-views" aria-label={c.title}>
      <button aria-current={!results ? 'page' : undefined} onClick={() => setParams({})}>{c.startTab}</button>
      <button aria-current={results ? 'page' : undefined} onClick={() => setParams({view:'results'})}>{c.resultsTab}</button>
    </nav>
    {results ? <AttemptList type="completed" c={c} language={language} requested={params.get('configuration')}/> : <>
    <section className="exam-continue" aria-labelledby="exam-continue-heading"><h2 id="exam-continue-heading"><RotateCcw size={19} aria-hidden="true" />{c.active}</h2><AttemptList type="active" c={c} language={language} /></section>
    <section className="exam-settings" aria-labelledby="exam-format-heading">
      <h2 id="exam-format-heading">{c.format}</h2>
      <Preparation state={prep} onSave={()=>{setSelectedId(''); setStartError('');}}/>
      {loading || prep.pending ? <ExamLoading label={c.load} /> : error ? <div className="exam-notice" role="alert"><p>{c.loadError}</p><button className="exam-button" onClick={load}>{c.retry}</button></div> : <>
        <fieldset className="exam-format-grid"><legend className="exam-sr-only">{c.format}</legend>{formats.map(config => <label key={config.id} className={'exam-format-option ' + (selectedId === config.id ? 'is-selected' : '') + (!config.available ? ' is-unavailable' : '')}>
          <div className="exam-format-title"><input type="radio" name="exam-format" value={config.id} checked={selectedId === config.id} disabled={!config.available || starting} onChange={() => { setSelectedId(config.id); setStartError(''); }} /><strong>{config.format === 'profile' ? c.profile : c.scientific} · {languageName[config.language] || config.language}</strong></div>
          <div className="exam-format-metrics"><span>{config.total_questions} {c.questions}</span><span>{config.max_points} {c.points}</span><span><Clock3 size={15} aria-hidden="true" />{config.duration_seconds / 60} {c.minutes}</span></div>
          <p className="exam-muted">{config.sections.map(section => section.title).join(' · ')}</p>
          {!config.available && <p className="exam-unavailable"><strong>{c.unavailable}.</strong> {config.unavailable_reason}</p>}
        </label>)}</fieldset>
        {demo && <div className="exam-demo-choice"><div><strong>{demo.title}</strong><p>{c.demoNotice} {c.noTimer}.</p></div><button className="exam-button" aria-pressed={selectedId === demo.id} disabled={starting} onClick={() => { setSelectedId(demo.id); setStartError(''); }}>{selectedId === demo.id ? <><Check size={16} aria-hidden="true" />{c.demoChosen}</> : c.chooseDemo}</button></div>}
        {selected ? <>
          <dl className="exam-configuration-facts"><div><dt>{c.program}</dt><dd>{selected.program.code} · {selected.program.title}</dd></div><div><dt>{c.language}</dt><dd>{languageName[selected.language] || selected.language}</dd><p>{c.materialsHint}</p></div></dl>
          <section className="exam-start-summary" aria-labelledby="exam-start-heading"><div><h2 id="exam-start-heading">{c.confirm}</h2><p>{selected.title}</p><DemoNotice config={selected} c={c} /></div>
            <div className="exam-summary-sections">{selected.sections.map(section => <div key={section.id}><div><strong>{section.title}</strong><span>{section.response_type === 'single' ? c.singleType : c.multipleType}</span></div><span>{section.question_count} {c.questions}</span><span>{section.max_points} {c.points}</span></div>)}</div>
            <p className="exam-rules">{c.rules} {selected.duration_seconds !== null && c.timerRule}</p>
            {!selected.available && <p className="exam-notice">{selected.unavailable_reason || c.notAvailable}</p>}
            {startError && <p className="exam-notice is-error" role="alert">{startError}</p>}
            {existing&&<div className="exam-resume-prompt"><strong>{c.existingAttempt}</strong><p>{c.resumeHint}</p><p className="exam-muted">{c.startDate}: {formatDate(existing.started_at,language)}{existing.deadline&&<> · {c.timerRule}</>}</p></div>}
            {resumeFailed&&<div className="exam-notice is-error" role="alert"><p>{c.resumeCheckError}</p><button type="button" className="exam-button" onClick={()=>setResumeReload(n=>n+1)}>{c.retry}</button></div>}
            <div className="exam-start-actions"><span><Clock3 size={17} aria-hidden="true" />{selected.duration_seconds === null ? c.noTimer : selected.duration_seconds / 60 + ' ' + c.minutes}</span><div className="exam-start-buttons">
              {existing&&<Link className="exam-button exam-button-primary" to={'/exams/attempts/'+existing.id}>{c.resume}<ArrowRight size={18} aria-hidden="true" /></Link>}
              <button type="button" className={'exam-button'+(existing?' exam-button-quiet':' exam-button-primary')} disabled={starting || !selected.available || !resumeReady} onClick={()=>start(false)}>{starting ? c.starting : !resumeReady&&!resumeFailed ? c.checkingAttempts : existing ? c.newAttempt : c.start}{!existing&&<ArrowRight size={18} aria-hidden="true" />}</button>
            </div></div>
          </section>
        </> : <p className="exam-notice">{prep.preference ? prep.c.exam : c.notAvailable}</p>}
      </>}
    </section>
    <ExamDialog open={!!confirmNew} title={c.newAttemptTitle} onClose={()=>setConfirmNew(null)} locked={starting} closeLabel={c.close}>
      <p>{c.newAttemptHint}</p>{confirmNew?.attempt.deadline&&<p>{c.timerRule}</p>}
      {startError&&<p role="alert">{startError}</p>}
      <div className="exam-dialog-actions"><button type="button" className="exam-button" disabled={starting} onClick={()=>start(true)}>{starting?c.starting:c.confirmNewAttempt}</button><Link className="exam-button exam-button-primary" to={'/exams/attempts/'+confirmNew?.attempt.id} onClick={event=>{if(starting)event.preventDefault();else setConfirmNew(null)}}>{c.resume}</Link></div>
    </ExamDialog>
    </>}
  </div>;
}
