import {useEffect, useRef, useState} from 'react';
import {ArrowLeft, Check, ChevronDown, CircleCheck, Download, FileSpreadsheet, Upload} from 'lucide-react';
import {ExamText} from '../exams/ExamPrimitives';
import {downloadTemplate, fileProblem, submitWorkbook} from './excelImport';
import './bank-excel.css';

function PreviewRow({item, c, bank, mixed}) {
  const {row, data, fields, action} = item;
  const number = <span className="qbi-row-num">{c.row} {row}</span>;
  if (action === 'error') return <li className="qbi-issue">
    {number}
    <div>{fields.map(([name, text]) => <p key={name}><strong>{name}</strong> · {text}</p>)}</div>
  </li>;
  const letter = i => String.fromCharCode(65 + i);
  return <li>
    <details>
      <summary>
        {number}
        <span className="qbi-question">
          <strong>{data.text.split('\n', 1)[0] || data.text}</strong>
          <span>{data.exam_topic_code} · {data.difficulty} · {data.language.toUpperCase()} · {bank[data.usage]}</span>
        </span>
        {mixed && <span className={'qbi-action qbi-' + action}>{action === 'create' ? c.newRow : c.skip}</span>}
        <ChevronDown size={17} aria-hidden="true"/>
      </summary>
      <div className="qbi-detail">
        <p>{data.subject === 'first_subject' ? bank.first : bank.second} · {data.topic}</p>
        <ExamText text={data.text}/>
        <h3>{c.answers} · {data.choices.flatMap((option, i) => option.is_correct ? [letter(i)] : []).join(', ')}</h3>
        <ol>{data.choices.map((option, i) => <li key={option.id} className={option.is_correct ? 'qbi-key' : ''}>
          <b>{letter(i)}</b><ExamText text={option.text}/>{option.is_correct && <Check size={18} aria-label={bank.correct}/>}
        </li>)}</ol>
        {data.explanation && <><h3>{bank.explanation}</h3><ExamText text={data.explanation}/></>}
      </div>
    </details>
  </li>;
}

function PreviewList({report, c, bank}) {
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
    <ul>{rows.slice(page * limit, (page+1) * limit).map(item => <PreviewRow key={item.row} item={item} c={c} bank={bank} mixed={mixed}/>)}</ul>
    {rows.length > limit && <nav className="qb-pages" aria-label={bank.page}>
      <button type="button" className="btn" disabled={!page} onClick={() => move(page-1)}>{bank.prev}</button>
      <span aria-live="polite">{page + 1} / {Math.ceil(rows.length/limit)}</span>
      <button type="button" className="btn" disabled={(page+1)*limit >= rows.length} onClick={() => move(page+1)}>{bank.next}</button>
    </nav>}
  </section>;
}

export default function BankExcelImport({apiClient, c, bank, onBack, onImported}) {
  const input = useRef(null), heading = useRef(null), output = useRef(null), lock = useRef(false);
  const [file, setFile] = useState(null);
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
    try { await downloadTemplate(apiClient) }
    catch { setDownloadFailed(true) }
    finally { setDownloading(false) }
  }

  async function send(selected, preview = null) {
    if (lock.current) return;
    lock.current = true;
    setBusy(preview ? 'saving' : 'checking');
    setResult({});
    try {
      const response = await submitWorkbook(apiClient, selected, preview);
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
    const issue = fileProblem(files);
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
    <input type="file" hidden ref={input} accept=".xlsx" aria-label={c.choose}
      onChange={event => {select(event.target.files); event.target.value = ''}}/>
    {!done && !file && <>
      <p>{c.intro}</p>
      <div className={'qbi-drop' + (drag ? ' is-over' : '')}
        onDragOver={e => {e.preventDefault(); setDrag(true)}}
        onDragLeave={e => {if (!e.currentTarget.contains(e.relatedTarget)) setDrag(false)}}
        onDrop={e => {e.preventDefault(); setDrag(false); select(e.dataTransfer.files)}}>
        <FileSpreadsheet size={38} strokeWidth={1.5} aria-hidden="true"/>
        <strong>{c.drop}</strong><span>{c.limits}</span>
        <button className="btn btn-primary" type="button" onClick={() => input.current.click()}><Upload size={17}/>{c.choose}</button>
      </div>
    </>}
    {file && !done && <div className="qbi-file">
      <FileSpreadsheet size={22} aria-hidden="true"/><strong>{file.name}</strong>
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
        <div><button type="button" className="btn btn-primary" onClick={onBack}>{c.back}</button>
          <button type="button" className="btn btn-ghost" onClick={reset}>{c.again}</button></div>
      </div>}
      {report?.token && <div className="qbi-plan">
        <div role="status"><h2>{report.counts.create ? c.ready : c.duplicate}</h2>
          {!!report.counts.create && <p>{c.note}</p>}</div>
        {!!report.counts.create && <button className="btn btn-primary" type="button"
          onClick={() => send(file, report)}>{c.confirm} · {report.counts.create}</button>}
      </div>}
    </div>
    {!!report?.items.length && <PreviewList report={report} c={c} bank={bank}/>}
    {!file && <details className="qbi-help"><summary>{c.help}</summary>
      <ul>{c.instructions.map(line => <li key={line}>{line}</li>)}</ul>
      <p>{c.note}</p>
    </details>}
  </section>;
}
