import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api';
import { getExamCopy } from './examCopy';
import TopicPractice from './TopicPractice';
import './exams.css';

export default function LessonPractice({ examId, lessonId, language }) {
  const c = getExamCopy(language);
  const [topic, setTopic] = useState(null);
  const [practice, setPractice] = useState(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const result = 'exams/attempts/' + examId + '/result';

  // Revalidate ownership and recover current corrections even after a page reload.
  useEffect(() => {
    let live = true;
    setFailed(false);
    api.get(result + '/').then(({ data }) => {
      if (live) setTopic(data.topics_to_review?.find(t => t.lesson?.id === lessonId));
    }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [result, lessonId, retry]);

  const left = topic?.remaining_count;
  return <>
    <div className="kl-exam-practice">
      <Link to={'/' + result}>← {c.returnExam}</Link>
      {failed && <span role="alert">{c.loadError} <button type="button" onClick={() => setRetry(n => n + 1)}>{c.retry}</button></span>}
      {topic?.practice_key && <button type="button" onClick={() => setPractice(topic.remaining_key || topic.practice_key)}>
        {left === 0 ? c.practiceAll : c.examDrill} · {left || topic.questions.length}
      </button>}
    </div>
    {practice && <TopicPractice key={practice} topic={topic} practiceKey={practice}
      c={{...c, backProgress: c.returnLesson}} onClose={() => setPractice(null)}
      onRemaining={setPractice} onChecked={update => setTopic(previous => ({...previous, ...update}))}/>}
  </>;
}
