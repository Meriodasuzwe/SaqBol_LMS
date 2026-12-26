import {useEffect,useState} from 'react';
import {BookOpen, Languages, Braces, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Clock3, Database, FileQuestion, Pencil, Search, SlidersHorizontal, X} from 'lucide-react';
import QuestionDetails from './QuestionDetails';
import {emptyFilters,filterChange} from './library';

function LibraryFilters({filters,apply,c,m,t,topics}) {
  const [query,setQuery] = useState(filters.search);
  const [expanded,setExpanded] = useState(false);
  const available = topics.filter(topic=>!filters.subject || topic.subject===filters.subject);
  const change = (key,value) => apply({...filterChange(filters,key,value), search:query.trim()});
  useEffect(()=>{
    if(query.trim()===filters.search) return;
    const timer=setTimeout(()=>apply({...filters, search:query.trim()}),300);
    return ()=>clearTimeout(timer);
  },[query,filters,apply]);
  const options = {
    subject:[c.subject, c.all, [['first_subject',c.first],['second_subject',c.second],['readiness',c.readiness],['english',c.english]]],
    language:[c.language,c.allLanguages,[['kk','Қазақша'],['ru','Русский'],['en','English']]],
    usage:[c.usage,c.allUsage,['exam','both','training'].map(id=>[id,c[id]])],
    difficulty:[c.level,m.anyLevel,['A','B','C'].map(id=>[id,c.level+' '+id])],
    exam_topic_code:[c.topic,m.anyTopic,available.map(topic=>[topic.code,topic.code+' · '+topic.title])],
    status:[t.status,t.anyStatus,[['draft',t.pending],['approved',t.approved]]]
  };
  function select(key) {
    const [label,all,items]=options[key];
    return <label key={key} className={'qbl-select-'+key}>
      <span className="sr-only">{label}</span>
      <select value={filters[key]} onChange={e=>change(key,e.target.value)}>
        <option value="">{all}</option>
        {items.map(([id,text])=><option key={id} value={id}>{text}</option>)}
      </select>
    </label>;
  }
  const more=['exam_topic_code','difficulty','usage','status'];
  const active=more.filter(key=>filters[key]);
  const reset=()=>{setQuery('');apply({...emptyFilters})};
  return <form className="qbl-controls" role="search" onSubmit={e=>{e.preventDefault();apply({...filters,search:query.trim()})}}>
    <div className="qbl-tools">
      <div className="qbl-search">
        <Search size={18} aria-hidden="true"/>
        <input type="search" aria-label={t.search} placeholder={t.shortSearch} maxLength={255} value={query} onChange={e=>setQuery(e.target.value)}/>
        {query && <button type="button" aria-label={t.clear} onClick={()=>{setQuery('');apply({...filters,search:''})}}><X size={17}/></button>}
      </div>
      {select('subject')}{select('language')}
      <button type="button" className="btn qbl-trigger" aria-expanded={expanded} aria-controls="qbl-more" onClick={()=>setExpanded(!expanded)}>
        <SlidersHorizontal size={17}/>{m.filter}{!!active.length && <b>{active.length}</b>}
      </button>
    </div>
    <div id="qbl-more" hidden={!expanded}>{more.map(select)}</div>
    {Object.values(filters).some(Boolean) && <div className="qbl-active" aria-label={t.active}>
      {!expanded && active.map(key=><button key={key} type="button" onClick={()=>change(key,'')}>
        {options[key][2].find(item=>item[0]===filters[key])?.[1]} <X size={14}/>
      </button>)}
      <button type="button" onClick={reset}>{c.reset}</button>
    </div>}
  </form>;
}

function QuestionRow({row,c,t,answers,disabled,onOpen}) {
  const [expanded,setExpanded]=useState(false);
  const training=row.usage==='training';
  const approved=row.exam_status==='approved';
  const first=row.subject==='first_subject';
  const Icon=first?Braces:row.subject==='english'?Languages:row.subject==='readiness'?BookOpen:Database;
  const title=row.text.split('\n').find(line=>line.trim()&&!line.startsWith('```')) || row.text;
  return <li className="qbl-row">
    <div className="qbl-line">
      <button type="button" className="qbl-expand" onClick={()=>setExpanded(!expanded)} aria-expanded={expanded}>
        <span className={'qbl-icon '+(first?'alg':'db')}><Icon size={19}/></span>
        <span className="qbl-question">
          <strong>{title}</strong>
          <span className="qbl-topic">{row.exam_topic_code && <b>{row.exam_topic_code}{row.difficulty && ' · '+row.difficulty}</b>}{row.topic}{row.material_title && ' · '+row.material_title}</span>
        </span>
        <span className="qbl-usage">{c[row.usage]}<span>{row.language.toUpperCase()}</span></span>
        <span className={'qbl-status '+(training?'training':approved?'approved':'pending')}>
          {!training && (approved?<CheckCircle2 size={15}/>:<Clock3 size={15}/>)}
          {training?t.training:approved?t.ready:t.pending}
        </span>
        <ChevronDown className="qbl-arrow" size={17}/>
      </button>
      <button className="qbl-edit" type="button" aria-label={t.edit+' №'+row.id} title={t.edit} disabled={disabled} onClick={e=>onOpen(row,e.currentTarget)}>
        <Pencil size={16}/>
      </button>
    </div>
    {expanded && <div className="qbl-details">
      <QuestionDetails data={row} bank={c} answers={answers} showText={title!==row.text}/>
      <button type="button" className="btn btn-outline" disabled={disabled} onClick={e=>onOpen(row,e.currentTarget)}><Pencil size={16}/>{c.edit}</button>
    </div>}
  </li>;
}

export default function QuestionLibrary({filters,apply,c,m,t,topics,answers,rows,count,loading,loadError,retry,page,changePage,hasNext,disabled,onOpen}) {
  const filtered=Object.values(filters).some(Boolean);
  return <section className="qbl" aria-label={c.library}>
    <LibraryFilters {...{filters,apply,c,m,t,topics}}/>
    {loading?<p className="qbl-feedback" role="status">{c.loading}</p>:loadError?
      <div className="qbl-feedback" role="alert">{c.error} <button className="btn" onClick={retry}>{c.retry}</button></div>:
      !rows.length?<div className="qbl-feedback" role="status"><FileQuestion size={32}/><h2>{filtered?t.noResults:c.empty}</h2>
        <p>{filtered?t.relax:t.hint}</p></div>:<>
        <div className="qbl-caption">
          <span role="status">{c.total} <b>{count}</b></span><span>{c.usage} · {c.language}</span><span>{t.status}</span>
        </div>
        <ul>{rows.map(row=><QuestionRow key={row.id+'-'+row.revision} {...{row,c,t,answers,disabled,onOpen}}/>)}</ul>
        {(hasNext||page>1)&&<nav className="qb-pages" aria-label={c.page}>
          <button className="btn btn-outline" disabled={page===1} onClick={()=>changePage(page-1)}><ChevronLeft size={16}/>{c.prev}</button>
          <span>{c.page} {page}</span>
          <button className="btn btn-outline" disabled={!hasNext} onClick={()=>changePage(page+1)}>{c.next}<ChevronRight size={16}/></button>
        </nav>}
      </>}
  </section>;
}
