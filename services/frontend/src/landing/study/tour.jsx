import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Bookmark, Check, Clock3, MoveRight, X } from 'lucide-react';
import { Graph } from './graph';

const desktop = '(min-width: 901px) and (min-height: 650px)';
const focusLine = () => Math.min(innerHeight * .48, 345);

function Sample({i,c}) {
  const titles=[c.subjects[0],c.result,c.trend,c.practice];
  return <div className="sl-sheet">
    <div className="sl-sheet-bar"><strong>{titles[i]}</strong>
      {i===0?<span><Clock3 size={15}/> 01:12:46</span>:<span>M094</span>}
    </div>
    {i===0 && <div className="sl-example">
      <div className="sl-track" aria-hidden="true"><i/></div>
      <div className="sl-sample-line"><small>{c.question}</small><small><Bookmark size={15}/>{c.marked}</small></div>
      <b>{c.graphTask}</b>
      <Graph route="ACEF" mini label={c.graph}/>
      <div className="sl-choices">{[6,7,9,10].map(n=><span className={n===9?'sl-chosen':''} key={n}>{n}</span>)}</div>
    </div>}
    {i===1 && <div className="sl-score">
      <div className="sl-sample-line"><strong>54 <small>/ 70</small></strong><span>12 {c.date}</span></div>
      {c.subjects.map((s,j)=><div key={s}>
        <div className="sl-sample-line"><span>{s}</span><b>{j?'30 / 40':'24 / 30'}</b></div>
        <div className="sl-track"><i style={{width:j?'75%':'80%'}}/></div>
      </div>)}
      <div className="sl-solution"><div className="sl-sample-line"><b>{c.why}</b>
        <span><X color="#b23c27" size={17}/>9 <MoveRight size={17}/><Check color="#097455" size={17}/>7</span>
      </div><p>{c.solution}</p></div>
    </div>}
    {i===2 && <div className="sl-trends">
      <div className="sl-bars">{[41,47,45,51,54].map((n,j)=><div key={n}>
        <b>{n}</b><i style={{height:(n/70*100)+'%'}}/><small>{j*2+4} {c.date}</small>
      </div>)}</div>
      <b>{c.errors}</b>
      {c.topics.map((s,j)=><div key={s} className="sl-sample-line"><span>{s}</span><strong>{4-j} / 5</strong></div>)}
    </div>}
    {i===3 && <div className="sl-practice">
      <h3>{c.topics[0]}</h3>
      <p>{c.corrected} · 2 {c.of} 3</p>
      {c.practiceItems.map((s,j)=>
        <div className="sl-sample-line" key={s}><b>{s}</b><span>{j===2?c.skipped:<><Check size={17}/>{c.complete}</>}</span></div>)}
      <div className="sl-todo">{c.left} · 1</div>
    </div>}
  </div>;
}

export default function Tour({c}) {
  const [index,setIndex]=useState(0);
  const steps=useRef([]);
  useEffect(()=>{
    const wide=matchMedia(desktop);
    function follow() {
      if(!wide.matches) return;
      const focus=focusLine();
      const positions=steps.current.map(el=>{
        const rect=el.getBoundingClientRect();
        return Math.abs(rect.top+rect.height/2-focus);
      });
      setIndex(positions.indexOf(Math.min(...positions)));
    }
    follow();
    window.addEventListener('scroll',follow,{passive:true});
    window.addEventListener('resize',follow);
    return ()=>{window.removeEventListener('scroll',follow);window.removeEventListener('resize',follow)};
  },[]);
  function go(i) {
    if(matchMedia(desktop).matches) {
      const rect=steps.current[i].getBoundingClientRect();
      window.scrollBy({top:rect.top+rect.height/2-focusLine()});
    } else setIndex(i);
  }
  return <section className="sl-wrap sl-tour" id="tour">
    <h2>{c.how}</h2>
    <div className="sl-story">
      <div className="sl-steps">
        {c.steps.map(([title,desc],i)=><div className={index===i?'sl-step sl-current':'sl-step'} key={i} ref={el=>steps.current[i]=el}>
          <button onClick={()=>go(i)} aria-pressed={index===i}>{title}{index===i && <ArrowRight aria-hidden="true"/>}</button>
          <h3>{title}</h3>
          <p>{desc}</p>
        </div>)}
      </div>
      <div className="sl-showcase">
        <div className="sl-sample-scene" aria-live="polite">
          <Sample c={c} i={index} key={index}/>
        </div>
        <div className="sl-sample-line sl-controls">
          <small>{c.demo}</small>
          <div>
            <button disabled={index===0} aria-label={c.previous} onClick={()=>go(index-1)}><ArrowLeft size={20}/></button>
            <button disabled={index===3} aria-label={c.next} onClick={()=>go(index+1)}><ArrowRight size={20}/></button>
          </div>
        </div>
      </div>
    </div>
  </section>;
}
