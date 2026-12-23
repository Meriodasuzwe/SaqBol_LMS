import { useEffect, useRef, useState } from 'react';
import { Calculator, Delete, Grid2X2, LogOut, Maximize, Minimize, Flag, Check, X, GripHorizontal } from 'lucide-react';
import { ExamDialog } from './ExamPrimitives';
import { sectionProgress } from './examSession';
import { calculate } from './calculate';

function AnswerMap({ sections, answers, flags, question, jump, c }) {
  const questions = sections.flatMap(s => s.questions);
  const missing = questions.filter(q => !answers[q.id]?.length);
  const first = missing[0];
  return <div className="desk-map">
    {sections.map(section => {
      const progress = sectionProgress(section, answers);
      return <nav key={section.id} aria-label={section.title}>
        <h3>{section.title}<span>{progress.answered} / {progress.total}</span></h3>
        <div className="desk-grid">{section.questions.map(q => {
          const done = answers[q.id]?.length > 0;
          const marked = flags.includes(q.id);
          return <button key={q.id} className={'exam-map-button ' + (done ? 'state-answered' : 'state-unanswered')}
            aria-current={question.id === q.id ? 'step' : undefined}
            aria-label={[c.question + ' ' + q.number, done ? c.chosen : c.unanswered, marked && c.flagged].filter(Boolean).join(', ')}
            onClick={() => jump(section.id, q.id)}>
            {q.number}
            {done && <Check className="exam-map-check" size={10} />}
            {marked && <Flag className="exam-map-flag" size={12} fill="currentColor" />}
          </button>;
        })}</div>
      </nav>;
    })}
    <div className="desk-summary">
      <span><Check size={16}/>{c.answeredLabel} {questions.length - missing.length}/{questions.length}</span>
      <span>{c.skipped} {missing.length}</span>
      <span><Flag size={14}/>{c.marked} {flags.length}</span>
    </div>
    {first && <button className="exam-button exam-button-primary"
      onClick={() => jump(sections.find(s => s.questions.includes(first)).id, first.id)}>{c.firstMissing}</button>}
  </div>;
}

const keys = ['C','(',')','⌫','√','²','%','÷','7','8','9','×','4','5','6','-','1','2','3','+','0',',','='];
const aliases = { '*':'×', '/':'÷', '.':',', Enter:'=', Backspace:'⌫', Delete:'C', r:'√', '^':'²' };

function Scratchpad({ open, close, c }) {
  const panel = useRef(null);
  const drag = useRef(null);
  const display = useRef(null);
  const [expression, setExpression] = useState('');
  const [result, setResult] = useState(undefined);
  const [offset, setOffset] = useState(null);
  useEffect(() => {
    if (!open) return;
    panel.current.focus({ preventScroll: true });
    const reset = () => setOffset(null);
    window.addEventListener('resize', reset);
    return () => window.removeEventListener('resize', reset);
  }, [open]);
  useEffect(() => {
    if (display.current) display.current.scrollTop = display.current.scrollHeight;
  }, [open, expression, result]);
  function press(key) {
    if (key === '=') {
      if (expression) setResult(calculate(expression));
      return;
    }
    setResult(undefined);
    if (key === 'C') return setExpression('');
    if (key === '⌫') return setExpression(expression.slice(0,-1));
    const base = result != null ? ('+-×÷²%'.includes(key) ? result.replace('.', ',') : '') : expression;
    const next = base + (key === '√' ? '√(' : key);
    if (next.length <= 120) setExpression(next);
  }
  if (!open) return null;
  return <div className="desk-pad" ref={panel} role="dialog" aria-label={c.calc} tabIndex={-1}
    style={offset} onKeyDown={event => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === 'Escape') { event.preventDefault(); close(); return; }
      if (event.key === 'Enter' && event.target !== panel.current) return;
      const key = aliases[event.key] || event.key;
      if (keys.includes(key)) { event.preventDefault(); press(key); }
    }}>
    <div className="desk-pad-head">
      <strong onPointerDown={event => {
        const rect = panel.current.getBoundingClientRect();
        drag.current = [event.clientX - rect.left, event.clientY - rect.top];
        event.currentTarget.setPointerCapture(event.pointerId);
      }} onLostPointerCapture={() => { drag.current = null; }} onPointerMove={event => {
        if (!drag.current) return;
        const box = panel.current;
        setOffset({
          left: Math.max(0, Math.min(innerWidth - box.offsetWidth, event.clientX - drag.current[0])),
          top: Math.max(0, Math.min(innerHeight - box.offsetHeight, event.clientY - drag.current[1])),
          bottom:'auto', right:'auto',
        });
      }}><GripHorizontal size={18}/>{c.calc}</strong>
      <button className="exam-icon-button" aria-label={c.close} onClick={close}><X size={18}/></button>
    </div>
    <output ref={display}>{expression || '0'}{result !== undefined && <b>{result === null ? c.calcError : '= ' + result.replace('.', ',')}</b>}</output>
    <div className="desk-keys">{keys.map(key => <button key={key} aria-label={key === '⌫' ? c.eraseDigit : key === 'C' ? c.clearCalc : undefined}
      onClick={() => { press(key); panel.current.focus({preventScroll:true}); }}>
      {key === '⌫' ? <Delete size={18}/> : key === '²' ? 'x²' : key}
    </button>)}</div>
  </div>;
}

export default function ExamTools({ sections, question, session, modal, setModal, jump, leave, c }) {
  const [full, setFull] = useState(false);
  const [failed, setFailed] = useState(false);
  const trigger = useRef(null);
  useEffect(() => {
    const update = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', update);
    update();
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);
  async function toggleScreen() {
    try {
      setFailed(false);
      if (full) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { setFailed(true); }
  }
  const close = () => setModal(null);
  return <>
    <aside className="desk-tools">
      <button aria-haspopup="dialog" onClick={() => setModal('map')}><Grid2X2/>{c.answerMap}</button>
      <button ref={trigger} aria-expanded={modal === 'calc'} onClick={() => setModal(modal === 'calc' ? null : 'calc')}><Calculator/>{c.calc}</button>
      {typeof document !== 'undefined' && document.fullscreenEnabled &&
        <button onClick={toggleScreen}>{full ? <Minimize/> : <Maximize/>}{full ? c.reduceScreen : c.fullScreen}</button>}
      <button onClick={leave}><LogOut/>{c.exit}</button>
    </aside>
    {failed && <p role="alert">{c.screenError}</p>}
    <ExamDialog open={modal === 'map'} title={c.answerMap} closeLabel={c.close} onClose={close} className="desk-map-window">
      {modal === 'map' && <AnswerMap sections={sections} answers={session.answers} flags={session.flaggedQuestionIds} question={question} jump={jump} c={c}/>}
    </ExamDialog>
    <Scratchpad open={modal === 'calc'} close={() => { close(); trigger.current?.focus(); }} c={c}/>
  </>;
}
