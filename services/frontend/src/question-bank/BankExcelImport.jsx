import {useEffect, useRef, useState} from 'react';
import {ArrowLeft, ChevronDown, CircleCheck, Download, FileSpreadsheet, FileText, Upload} from 'lucide-react';
import QuestionDetails from './QuestionDetails';
import ImportGuide from './ImportGuide.jsx';
import {downloadTemplate, fileProblem, submitWorkbook} from './excelImport';
import './bank-excel.css';

function PreviewRow({item, c, bank, mixed, word}) {
  const {row, data, fields, action} = item;
  const number = <span className="qbi-row-num">{c.row} {row}</span>;
  if (action === 'error') return <li className="qbi-issue">
    {number}
    <div>{fields.map(([name, text]) => <p key={name}><strong>{name}</strong> · {text}</p>)}</div>
  </li>;
  return <li>
    <details>
      <summary>
        {number}
        <span className="qbi-question">
          <strong>{data.text.split('\n', 1)[0] || data.text}</strong>
          <span>{[data.image_data && c.picture, word && bank[data.subject === 'first_subject' ? 'first' : data.subject === 'second_subject' ? 'second' : data.subject], data.exam_topic_code, data.difficulty, data.language.toUpperCase(), bank[data.usage]].filter(Boolean).join(' · ')}</span>
        </span>
        {mixed && <span className={'qbi-action qbi-' + action}>{action === 'create' ? c.newRow : c.skip}</span>}
        <ChevronDown size={17} aria-hidden="true"/>
      </summary>
      <QuestionDetails data={data} bank={bank} answers={c.answers}/>
    </details>
  </li>;
}

function PreviewList({report, c, bank, word}) {
  const {counts, items} = report;
  const mixed = Object.values(counts).filter(Boolean).length > 1;
  const [filter, setFilter] = useState(counts.error ? 'error' : 'all');
  const [page, setPage] = useState(0);
  const start = useRef(null);
  const rows = filter === 'all' ? items : items.filter(item => item.action === filter);
  const limit = 15;
  function move(next) {
    setPage(next);
    start.current.focus({preventScroll: true});
    start.current.scrollIntoView({block:'start'});
  }
  return <section aria-label={c.details} className="qbi-list" ref={start} tabIndex={-1}>
    {mixed ? <div className="qbi-filters" role="group" aria-label={c.filter}>
      {Object.entries({all:items.length, ...counts}).filter(([, n]) => n).map(([key, n]) =>
        <button type="button" key={key} aria-pressed={filter === key}
          onClick={() => {setFilter(key); setPage(0)}}>{c[key]} <b>{n}</b></button>)}
    </div> : <h3 className="qbi-count">{counts.error ? c.error : counts.skip ? c.skip : c.details} · {items.length}</h3>}
    <ul>{rows.slice(page * limit, (page+1) * limit).map(item => <PreviewRow key={item.row} item={item} c={c} bank={bank} mixed={mixed} word={word}/>)}</ul>
    {rows.length > limit && <nav className="qb-pages" aria-label={bank.page}>
      <button type="button" className="btn" disabled={!page} onClick={() => move(page-1)}>{bank.prev}</button>
      <span aria-live="polite">{page + 1} / {Math.ceil(rows.length/limit)}</span>
      <button type="button" className="btn" disabled={(page+1)*limit >= rows.length} onClick={() => move(page+1)}>{bank.next}</button>
    </nav>}
  </section>;
}

export default function BankExcelImport({apiClient, c, bank, onBack, onImported, onReview, reviewLabel, word = false}) {
  const Icon = word ? FileText : FileSpreadsheet;
  const input = useRef(null), heading = useRef(null), output = useRef(null), lock = useRef(false);
  const [file, setFile] = useState(null);
  const [subject, setSubject] = useState('');
  const [language, setLanguage] = useState('');
  const wordReady = !word || !!(subject && language);
  const [result, setResult] = useState({});
  const [busy, setBusy] = useState('');
  const [drag, setDrag] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadFailed, setDownloadFailed] = useState(false);
  const {report, problem, done} = result;

  useEffect(() => {
    heading.current.focus({preventScroll:true});
    heading.current.parentElement.scrollIntoView({block:'start'});
  }, []);
  useEffect(() => {
    if (!busy && (done || problem || report)) output.current?.focus({preventScroll:true});
  }, [busy, done, problem, report]);

  async function download() {
    setDownloading(true);
    setDownloadFailed(false);
    try { await downloadTemplate(apiClient, word) }
    catch { setDownloadFailed(true) }
    finally { setDownloading(false) }
  }

  async function send(selected, preview = null) {
    if (lock.current) return;
    lock.current = true;
    setBusy(preview ? 'saving' : 'checking');
    setResult({});
    try {
      const response = await submitWorkbook(apiClient, selected, preview, word ? {subject, language} : null);
      setResult(response);
      if (response.done || (response.report?.token && !response.report.counts.create)) onImported();
    } catch (error) {
      const denied = [401, 403].includes(error.response?.status);
      setResult({problem: denied ? 'noAccess' : preview ? 'uncertain' : 'network'});
    } finally {
      setBusy('');
      lock.current = false;
    }
  }

  function select(files) {
    if (!files.length || lock.current) return;
    if (!wordReady) {setResult({problem:'missingSettings'}); return}
    const issue = fileProblem(files, word);
    setFile(issue ? null : files[0]);
    if (issue) setResult({problem: issue});
    else send(files[0]);
  }

  function reset() {
    setFile(null);
    setResult({});
    heading.current.focus();
  }

  return <section className="qbi" aria-labelledby="qbi-title">
    <button type="button" className="qb-back" disabled={busy === 'saving'} onClick={onBack}>
      <ArrowLeft size={16}/>{c.back}
    </button>
    <header className="qbi-head">
      <h1 id="qbi-title" ref={heading} tabIndex={-1}>{c.title}</h1>
      {!done && <button type="button" className="btn btn-outline" disabled={downloading} onClick={download}>
        <Download size={17}/>{downloading ? c.downloading : c.download}
      </button>}
    </header>
    {downloadFailed && <p className="qbi-warning" role="alert">{c.downloadError}</p>}
    {word && !done && <>
      <p>{c.intro}</p>
      <div className="qbi-settings">
        <label><span>{bank.subject}</span><select value={subject} disabled={!!busy} onChange={event => {
          setSubject(event.target.value); setFile(null); setResult({});
        }}>
          <option value="">{c.selectSubject}</option>
          <option value="first_subject">{bank.first}</option>
          <option value="second_subject">{bank.second}</option>
          <option value="readiness">{bank.readiness}</option>
          <option value="m094_full">{c.fullMock}</option>
        </select></label>
        <label><span>{bank.language}</span><select value={language} disabled={!!busy} onChange={event => {
          setLanguage(event.target.value); setFile(null); setResult({});
        }}>
          <option value="">{c.selectLanguage}</option>
          <option value="kk">Қазақша</option>
          <option value="ru">Русский</option>
        </select></label>
      </div>
      {subject === 'readiness' && <p>{c.tgo}</p>}
      {subject === 'm094_full' && <p>{c.fullHint}</p>}
    </>}
    <input type="file" hidden ref={input} accept={word ? '.docx' : '.xlsx'} aria-label={c.choose}
      onChange={event => {select(event.target.files); event.target.value = ''}}/>
    {!done && !file && <>
      {!word && <p>{c.intro}</p>}
      <p className="qb-help">{word ? c.inline : c.anchor} {c.imageLimits}</p>
      <div className={'qbi-drop' + (drag ? ' is-over' : '')}
        onDragOver={e => {e.preventDefault(); setDrag(true)}}
        onDragLeave={e => {if (!e.currentTarget.contains(e.relatedTarget)) setDrag(false)}}
        onDrop={e => {e.preventDefault(); setDrag(false); select(e.dataTransfer.files)}}>
        <Icon size={38} strokeWidth={1.5} aria-hidden="true"/>
        <strong>{c.drop}</strong><span>{c.limits}</span>
        <button className="btn btn-primary" type="button" disabled={!wordReady} onClick={() => input.current.click()}><Upload size={17}/>{c.choose}</button>
      </div>
    </>}
    {file && !done && <div className="qbi-file">
      <Icon size={22} aria-hidden="true"/><strong>{file.name}</strong>
      <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => input.current.click()}>{c.replace}</button>
    </div>}
    {busy && <p className="qbi-busy" role="status"><span className="loading loading-spinner loading-sm"/>{c[busy]}</p>}
    <div tabIndex={-1} ref={output} className="qbi-result" aria-label={c.results}>
      {problem && <div className="qbi-warning" role="alert">
        <strong>{c[problem]}</strong>
        {report?.detail && <p>{report.detail}</p>}
        {file && ['stale','network','uncertain'].includes(problem) &&
          <button className="btn" type="button" onClick={() => send(file)}>{c.recheck}</button>}
      </div>}
      {done && <div className="qbi-done">
        <CircleCheck size={34} aria-hidden="true"/>
        <h2 role="status">{c.success}</h2>
        <p>{c.created} · <b>{done.created}</b> &nbsp; {c.skipped} · <b>{done.skipped}</b></p>
        <div>{onReview && done.created>0 && <button type="button" className="btn btn-primary" onClick={onReview}>{reviewLabel}</button>}
          <button type="button" className={'btn '+(onReview && done.created>0?'btn-outline':'btn-primary')} onClick={onBack}>{c.back}</button>
          <button type="button" className="btn btn-ghost" onClick={reset}>{c.again}</button></div>
      </div>}
      {report?.token && <div className="qbi-plan">
        <div role="status"><h2>{report.counts.create ? c.ready : c.duplicate}</h2>
          {!!report.counts.create && <p>{c.note}</p>}</div>
        {!!report.counts.create && <button className="btn btn-primary" type="button"
          onClick={() => send(file, report)}>{c.confirm} · {report.counts.create}</button>}
      </div>}
    </div>
    {!!report?.items.length && <PreviewList report={report} c={c} bank={bank} word={word}/>}
    {!done && (!file || problem) && <ImportGuide kind={word ? 'word' : 'excel'}
      copy={c} subject={subject} language={language}/>}
  </section>;
}
