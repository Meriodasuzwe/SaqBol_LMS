import {useEffect, useRef, useState} from 'react';
import {ArrowLeft, CheckCheck, ChevronDown, ChevronRight, ListChecks, Search, SlidersHorizontal} from 'lucide-react';
import {classifiedForExam} from './draft';
import {confirmedReview, initialFilters, reviewPayload, reviewQuery} from './bulkReview';
import QuestionDetails from './QuestionDetails';
import './moderation.css';

function Filters({bank, c, topics, filters, onApply}) {
  const [input, setInput] = useState(filters);
  const [open, setOpen] = useState(false);
  const active = [filters.search,filters.subject,filters.language,filters.exam_topic_code,filters.difficulty].filter(Boolean);
  const change = field => e => {
    const next = {...input, [field]:e.target.value, ...(field === 'subject' ? {exam_topic_code:''} : {})};
    if (field === 'search' || onApply(next)) setInput(next);
  };
  const available = topics.filter(t => !input.subject || input.subject === t.subject);
  return <>
    <button type="button" className="qbm-filter-toggle" aria-expanded={open} aria-controls="qbm-filters"
      onClick={()=>setOpen(!open)}><SlidersHorizontal size={17}/>{c.filter}{!!active.length && ' · '+active.length}
      <ChevronDown size={17}/></button>
    <form id="qbm-filters" className={'qbm-filters'+(open?' is-open':'')} onSubmit={e => {
      e.preventDefault();
      if (onApply(input)) setOpen(false);
    }}>
    <label className="qbm-search"><span>{bank.search}</span>
      <input type="search" value={input.search} onChange={change('search')} maxLength={255}/>
    </label>
    <label><span>{bank.subject}</span><select value={input.subject} onChange={change('subject')}>
      <option value="">{bank.all}</option><option value="first_subject">{bank.first}</option>
      <option value="second_subject">{bank.second}</option>
      <option value="readiness">{bank.readiness}</option><option value="english">{bank.english}</option>
    </select></label>
    <label><span>{bank.language}</span><select value={input.language} onChange={change('language')}>
      <option value="">{bank.allLanguages}</option><option value="kk">Қазақша</option><option value="ru">Русский</option><option value="en">English</option>
    </select></label>
    <label className="qbm-topic"><span>{bank.topic}</span>
      <select value={input.exam_topic_code} onChange={change('exam_topic_code')}>
        <option value="">{c.anyTopic}</option>
        {available.map(t => <option key={t.code} value={t.code}>{t.code} · {t.title}</option>)}
      </select>
    </label>
    <label className="qbm-level"><span>{bank.level}</span><select value={input.difficulty} onChange={change('difficulty')}>
      <option value="">{c.anyLevel}</option>{['A','B','C'].map(k => <option key={k}>{k}</option>)}
    </select></label>
    <div className="qbm-buttons">
      <button className="btn btn-outline"><Search size={16}/>{bank.find}</button>
      <button type="button" className="btn btn-ghost" onClick={() => {
        const defaults = {...initialFilters, exam_status:filters.exam_status};
        if (onApply(defaults)) setInput(defaults);
      }}>{bank.reset}</button>
    </div>
    </form>
  </>;
}

function ReviewRow({row, c, bank, answers, checked, disabled, unavailable, toggle, expanded, onExpand}) {
  return <li className={checked ? 'is-selected' : ''}>
    <label className="qbm-box"><input type="checkbox" aria-label={c.select+' №'+row.id}
      checked={checked} disabled={disabled || unavailable} onChange={toggle}/></label>
    <div className="qbm-content">
      <button type="button" aria-expanded={expanded} className="qbm-summary" onClick={onExpand}>
        <span><span className="qbm-meta">№{row.id} · {row.exam_topic_code || bank.topic} {row.difficulty} · {row.language.toUpperCase()} · {bank[row.usage]}{row.material_title && ' · '+row.material_title}</span>
          <strong>{expanded && row.text.includes('\n') ? row.topic : row.text.split('\n',1)[0] || row.text}</strong>
          {unavailable && <span className="qbm-help">{c.missing}</span>}
        </span>
        <ChevronDown size={19} aria-hidden="true"/>
      </button>
      {expanded && <QuestionDetails data={row} bank={bank} answers={answers} showText={row.text.includes('\n')}/>}
    </div>
  </li>;
}

export default function BankModeration({apiClient, topics, bank, c, answers, header, onChange}) {
  const [filters, setFilters] = useState(initialFilters);
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const [picked, setPicked] = useState([]);
  const [expanded, setExpanded] = useState([]);
  const [reviewRows, setReviewRows] = useState(null);
  const confirm = reviewRows !== null;
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);
  const heading = useRef(null), busy = useRef(false);
  const isDraft = filters.exam_status === 'draft';
  const rows = result?.results || [];
  const eligible = rows.filter(row => !isDraft || classifiedForExam(row,topics));
  const selected = eligible.filter(row => picked.includes(row.id));
  const visible = reviewRows ?? rows;
  const allOpen = visible.every(row => expanded.includes(row.id));
  const focusTitle = () => {
    const target=heading.current;
    target?.focus({preventScroll:true});
    target?.parentElement.scrollIntoView({block:'start'});
  };


  useEffect(() => {
    let active = true;
    apiClient.get(reviewQuery(filters,page)).then(({data}) => {
      if (active) setResult(data);
    }).catch(error => {
      if (!active) return;
      if (error.response?.status === 404 && page > 1) setPage(1);
      else setResult({error:true});
    });
    return () => {active=false};
  }, [apiClient,filters,page,attempt]);

  function refresh(nextFilters, nextPage, message=null) {
    setPicked([]); setExpanded([]); setResult(null); setNotice(message);
    setReviewRows(null); setFilters(nextFilters); setPage(nextPage); setAttempt(n=>n+1);
  }
  const discard = () => !picked.length || window.confirm(c.discard);
  function navigate(nextFilters, nextPage=1, scroll=true) {
    if (!discard()) return false;
    refresh(nextFilters,nextPage);
    if (scroll) focusTitle();
    return true;
  }
  function toggleReview(value) {
    setReviewRows(value ? selected : null);
    requestAnimationFrame(focusTitle);
  }
  function toggle(row) {
    const next = picked.includes(row.id) ? picked.filter(id=>id!==row.id) : [...picked,row.id];
    setPicked(next);
  }

  async function submit() {
    if (busy.current || !confirm || !selected.length) return;
    busy.current = true;
    setSaving(true);
    try {
      const request = reviewPayload(selected, filters.exam_status);
      const {data} = await apiClient.post('/quizzes/bank/exam-review/', request);
      if (!confirmedReview(request,data)) throw new Error('Unconfirmed review');
      refresh(filters,1,{key:isDraft?'done':'removed',count:selected.length});
      onChange(selected);
    } catch (error) {
      const {status, data} = error.response || {};
      const key = status === 409 ? 'stale' : status === 400 ? 'invalid' :
        status === 403 ? 'denied' : 'unknown';
      const ids = [...(data?.stale || []), ...(data?.invalid || [])];
      setNotice({error:true,key,ids});
      setReviewRows(null);
      setPicked([]);
      onChange(selected);
    } finally {
      busy.current = false;
      setSaving(false);
      requestAnimationFrame(focusTitle);
    }
  }

  return <>
    {!confirm && header(()=>!busy.current && discard())}
    <div className="qbi qbm">
    {confirm && <button type="button" className="qb-back" disabled={saving} onClick={()=>toggleReview(false)}>
      <ArrowLeft size={16}/>{c.cancel}
    </button>}
    <h2 className={confirm?'qbm-confirm':'sr-only'} ref={heading} tabIndex={-1}>{confirm ? (isDraft?c.approve:c.withdraw) : c.title}</h2>
    <p className="qbm-intro">{confirm ? (isDraft?c.approval:c.withdrawal) : c.intro}</p>
    {!confirm && <>
      <div className="qbi-filters" role="group" aria-label={c.status}>
        {['draft','approved'].map(status=><button key={status} type="button" aria-pressed={filters.exam_status===status}
          onClick={()=>navigate({...filters,exam_status:status})}>{status==='draft'?c.pending:c.approved}</button>)}
      </div>
      <Filters key={filters.exam_status} bank={bank} c={c} filters={filters} topics={topics} onApply={value=>navigate(value,1,false)}/>
    </>}
    {notice && (notice.error ? <div role="alert" className="qbi-warning">
      <p>{c[notice.key]} {notice.ids.map(id=>'№'+id).join(', ')}</p>
      <button type="button" className="btn" onClick={()=>refresh(filters,1)}>{c.reload}</button>
    </div> : <p className="qbm-success" role="status"><CheckCheck size={18}/>{c[notice.key]} · {notice.count}</p>)}
    {notice?.error ? null : !result ? <p role="status">{bank.loading}</p> : result.error ?
      <div role="alert">{bank.error} <button className="btn" onClick={()=>refresh(filters,page)}>{bank.retry}</button></div> :
      !rows.length ? <p className="qb-empty" role="status">{c.none}</p> : <>
      <div className="qbm-tools">
        {!confirm && <label className="qbm-select">
          <input type="checkbox" disabled={!eligible.length} checked={!!eligible.length && selected.length===eligible.length}
            ref={node=>{if(node) node.indeterminate=!!selected.length && selected.length<eligible.length}}
            onChange={e=>setPicked(e.target.checked ? eligible.map(row=>row.id) : [])}/>
          {c.page} ({eligible.length})
        </label>}
        <span>{confirm?c.selected:bank.total} · {confirm?selected.length:result.count}</span>
        <button type="button" className="btn btn-ghost" onClick={()=>setExpanded(allOpen?[]:visible.map(r=>r.id))}>
          {allOpen?c.close:c.open}
        </button>
      </div>
      <ul className="qbm-list">
        {visible.map(row=><ReviewRow key={row.id} row={row} c={c} bank={bank} answers={answers}
          checked={picked.includes(row.id)} disabled={saving} unavailable={isDraft&&!classifiedForExam(row,topics)}
          toggle={()=>toggle(row)} expanded={expanded.includes(row.id)}
          onExpand={()=>setExpanded(ids=>ids.includes(row.id)?ids.filter(id=>id!==row.id):[...ids,row.id])}/>)}
      </ul>
      {!confirm && (page>1 || result.next) && <nav className="qb-pages" aria-label={bank.page}>
        <button className="btn" disabled={page===1} onClick={()=>navigate(filters,page-1)}>{bank.prev}</button>
        <span>{bank.page} {page}</span>
        <button className="btn" disabled={!result.next} onClick={()=>navigate(filters,page+1)}>{bank.next}</button>
      </nav>}
      {(confirm || !!selected.length) && <div className="qbm-bar">
        <strong role="status">{c.selected} · {selected.length}</strong>
        <button type="button" className="btn btn-ghost" disabled={saving}
          onClick={()=>confirm ? toggleReview(false) : setPicked([])}>{confirm?c.cancel:c.clear}</button>
        {confirm ? <button type="button" key="submit" className="btn btn-primary" disabled={saving||!selected.length} onClick={submit}>
          <ListChecks size={18}/>{saving?bank.saving:(isDraft?c.approve:c.withdraw)} · {selected.length}
        </button> : <button type="button" key="next" className="btn btn-primary" onClick={()=>toggleReview(true)}>
          {c.review}<ChevronRight size={17}/>
        </button>}
      </div>}
    </>}
    </div>
  </>;
}
