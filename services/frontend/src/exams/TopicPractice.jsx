import { useEffect, useRef, useState } from 'react';
import api from '../api';
import { useTranslation } from 'react-i18next';
import ExamMaterial from './ExamMaterial';
import QuestionImage from '../question-bank/QuestionImage';
import { ExamDialog, ExamText } from './ExamPrimitives';

function PracticeQuestion({ question, selected, change, feedback, busy, c }) {
  const single = question.response_type === 'single';
  const toggle = id => change(single ? [id] : selected.includes(id)
    ? selected.filter(value => value !== id) : [...selected, id]);
  return <>
    <div id="practice-stem">
      <ExamText text={question.text}/>
      <QuestionImage item={question} attemptId={question.attempt_id}/>
    </div>
    <fieldset className="exam-options" disabled={busy || !!feedback} aria-describedby="practice-stem">
      <legend>{feedback ? c.reviewOptions : single ? c.single : c.multiple}</legend>
      {question.choices.map((choice, index) => {
        const chosen = selected.includes(choice.id);
        const right = feedback?.correct_choice_ids.includes(choice.id);
        const state = right ? 'is-right' : chosen ? feedback ? 'is-wrong' : 'is-selected' : '';
        return <label className={'exam-option ' + state} key={choice.id}>
          <input type={single ? 'radio' : 'checkbox'} name="practice-choice" checked={chosen} onChange={() => toggle(choice.id)}/>
          <span className="exam-option-letter">{String.fromCharCode(65 + index)}</span>
          <span className="exam-option-body">
            <ExamText className="exam-option-text" text={choice.text}/>
            {feedback && (chosen || right) && <span className="exam-answer-tags">
              {chosen && <span>{c.selected}</span>}{right && <span>{c.rightOption}</span>}
            </span>}
          </span>
        </label>;
      })}
    </fieldset>
    {feedback ? <div className="exam-review-feedback">
      <strong>{!selected.length ? c.unanswered : feedback.is_correct ? c.correct : c.incorrect}</strong>
      <h3>{c.explanation}</h3>
      <ExamText text={feedback.explanation || c.noExplanation} className="exam-explanation"/>
    </div> : <button type="button" className="exam-button exam-button-quiet" disabled={busy || !selected.length}
      onClick={() => change([])}>{c.clear}</button>}
  </>;
}

export default function TopicPractice({ topic, practiceKey, c, onClose, onChecked, onRemaining }) {
  const { i18n } = useTranslation();
  const language = (i18n.resolvedLanguage || i18n.language).split('-')[0];
  const [{questions, materials}, setBatch] = useState({questions: []});
  const [answers, setAnswers] = useState({});
  const [index, setIndex] = useState(0);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);
  const [confirmExit, setConfirmExit] = useState(false);
  const heading = useRef(null);
  const navigation = useRef(null);
  const answered = Object.values(answers).filter(ids => ids.length).length;
  const question = questions[index];

  useEffect(() => {
    let live = true;
    setError(false);
    api.post('exams/practice/', { practice_key: practiceKey }).then(({data}) => {
      if (live) setBatch(data);
    }).catch(() => { if (live) setError(true); });
    return () => { live = false; };
  }, [practiceKey, reload]);

  useEffect(() => {
    if (!heading.current) return;
    heading.current.closest('dialog').scrollTop = 0;
    heading.current.focus({preventScroll: true});
    const strip = navigation.current;
    if (strip && strip.scrollWidth > strip.clientWidth) {
      const active = strip.children[index].getBoundingClientRect();
      const bounds = strip.getBoundingClientRect();
      if (active.left < bounds.left || active.right > bounds.right) {
        strip.scrollLeft += active.left - bounds.left - (strip.clientWidth - active.width) / 2;
      }
    }
  }, [index, question, result, confirmExit]);

  async function check() {
    if (busy || result) return;
    setBusy(true);
    setError(false);
    try {
      const { data } = await api.post('exams/practice/check/', {
        practice_key: practiceKey,
        answers: questions.map(q => ({question_id: q.id, choice_ids: answers[q.id] || []})),
      });
      setIndex(0);
      setResult(data);
      if (data.remaining_count != null) {
        // If nothing new was solved in a shortened round its original key still applies.
        onChecked({remaining_count: data.remaining_count,
          remaining_key: data.remaining_count ? data.remaining_key || practiceKey : null});
      }
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  const close = () => {
    if (confirmExit) setConfirmExit(false);
    else if (!result && answered) setConfirmExit(true);
    else onClose();
  };
  const last = index === questions.length - 1;
  return <ExamDialog open locked={busy} title={c.practiceTitle} className="exam-practice" onClose={close} closeLabel={c.close}>
    {confirmExit ? <>
      <h3 ref={heading} tabIndex={-1}>{c.practiceExit}</h3>
      <div className="exam-dialog-actions">
        <button type="button" className="exam-button" onClick={onClose}>{c.discardPractice}</button>
        <button type="button" className="exam-button exam-button-primary" onClick={close}>{c.backQuestions}</button>
      </div>
    </> : <>
      <h3>{topic.title}</h3>
      <p>{c.practiceHint}</p>
      {!question && !error && <p role="status">{c.load}</p>}
      {question && <>
        {result && <div role="status" className="practice-score">
          <strong>{c.practiceScore} · {result.correct_count} / {result.total_questions} ({result.score}%)</strong>
          {result.remaining_key && <button type="button" className="exam-button exam-button-primary"
            onClick={() => onRemaining(result.remaining_key)}>{c.practiceRemaining} · {result.remaining_count}</button>}
          <button type="button" className="exam-button" onClick={() => {
            setAnswers({}); setIndex(0); setResult(null);
          }}>{c.practiceAgain}</button>
        </div>}
        <div className="practice-position" ref={heading} tabIndex={-1}>
          <strong>{c.question} {index + 1} {c.of} {questions.length}</strong>
          {!result && <span>{c.answeredLabel} · {answered} / {questions.length}</span>}
        </div>
        {questions.length > 1 && <nav ref={navigation} className="practice-nav" aria-label={c.questions}>
          {questions.map((item, i) => {
            const state = !answers[item.id]?.length ? 'unanswered'
              : !result ? 'answered' : result.questions[i].is_correct ? 'correct' : 'incorrect';
            return <button key={item.id} type="button" disabled={busy} data-state={state}
              aria-current={index === i ? 'step' : undefined} aria-label={c.question + ' ' + (i + 1) + ' · ' + c[state]}
              onClick={() => setIndex(i)}>{i + 1}{result && (state === 'correct' ? ' ✓' : state === 'unanswered' ? ' –' : ' ×')}</button>;
          })}
        </nav>}
        <ExamMaterial attemptId={question.attempt_id} materialId={question.material_id}
          material={materials?.[question.attempt_id]?.[question.material_id]} language={language}/>
        <PracticeQuestion question={question} selected={answers[question.id] || []} c={c} busy={busy}
          feedback={result?.questions[index]} change={ids => setAnswers(prev => ({...prev, [question.id]: ids}))}/>
      </>}
      {error && <p role="alert">{question ? c.practiceCheckError : c.practiceLoadError}</p>}
      {error && !question && <button className="exam-button" type="button" onClick={() => setReload(n => n + 1)}>{c.retry}</button>}
      {question && <div className="exam-dialog-actions">
        {index > 0 && <button className="exam-button" type="button" disabled={busy} onClick={() => setIndex(index - 1)}>{c.previous}</button>}
        <button type="button" className="exam-button exam-button-primary" disabled={busy}
          onClick={!last ? () => setIndex(index + 1) : result ? onClose : check}>
          {!last ? c.next : result ? c.backProgress : busy ? c.submitting : c.checkPractice}
        </button>
      </div>}
    </>}
  </ExamDialog>;
}
