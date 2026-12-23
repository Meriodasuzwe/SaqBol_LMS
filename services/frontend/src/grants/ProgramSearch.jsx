import {useId, useRef, useState} from 'react';
import {ChevronDown, Search} from 'lucide-react';
import {findPrograms} from './stats';
import './grants.css';

export default function ProgramSearch({programs, current, choose, c}) {
  const [query, setQuery] = useState(null);
  const [index, setIndex] = useState(0);
  const id = useId();
  const input = useRef(null);
  const matches = query === '' && current
    ? [current, ...programs.filter(p=>p.code !== current.code)]
    : query === null ? [] : findPrograms(programs, query);
  const open = query !== null;
  function select(item) {
    if (!item) return;
    choose(item.code);
    input.current.blur();
    setQuery(null);
  }
  function key(e) {
    if (e.key === 'Escape') return input.current.blur();
    if (e.key === 'Enter') return select(matches[index]);
    if (!['ArrowUp','ArrowDown'].includes(e.key) || !matches.length) return;
    e.preventDefault();
    const next = (index+(e.key==='ArrowDown'?1:-1)+matches.length)%matches.length;
    setIndex(next);
    document.getElementById(id+'-'+next)?.scrollIntoView({block:'nearest'});
  }
  return <div className="gr-search">
    <Search aria-hidden="true" size={19}/>
    {current && <span className="gr-picked" aria-hidden="true">{current.code} · {current.title}</span>}
    <input ref={input} type="text" role="combobox" aria-label={c.program} aria-expanded={open}
      aria-controls={id} aria-autocomplete="list" autoComplete="off" placeholder={c.find}
      aria-activedescendant={open && matches[index] ? id+'-'+index : undefined}
      value={query ?? (current ? current.code+' · '+current.title : '')}
      onFocus={()=>{setQuery('');setIndex(0)}} onBlur={()=>setQuery(null)}
      onChange={e=>{setQuery(e.target.value);setIndex(0);document.getElementById(id)?.scrollTo(0,0)}} onKeyDown={key}/>
    <ChevronDown aria-hidden="true" size={17}/>
    {open && <div className="gr-options" role="listbox" id={id} aria-label={c.program}>
      {matches.map((p,i)=><div role="option" aria-selected={index===i} key={p.code} id={id+'-'+i}
        onMouseDown={e=>e.preventDefault()} onClick={()=>select(p)}>
        <b>{p.code}</b> {p.title}
      </div>)}
      {!matches.length && <p role="status">{c.noMatch}</p>}
    </div>}
  </div>;
}
