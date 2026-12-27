import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api';
import { formatDate, topicTitle } from './ExamPrimitives';
import TopicPractice from './TopicPractice';

export function ScoreChart({ group, c, language }) {
  const { attempts, max_points: max } = group;
  const latest = attempts.at(-1);
  const previous = attempts.at(-2);
  const delta = previous && latest.earned_points - previous.earned_points;
  const best = Math.max(...attempts.map(item => item.earned_points));
  return <div className="exam-trend">
    <div className="exam-trend-stats">
      <div><span>{c.latestScore}</span><strong>{latest.earned_points} / {max}</strong></div>
      {previous && <>
        <div><span>{c.scoreChange}</span><strong>{delta > 0 ? '+' : ''}{delta}</strong></div>
        <div><span>{c.bestScore}</span><strong>{best} / {max}</strong></div>
      </>}
    </div>
    {previous ? <>
      <div className="exam-trend-bars">
        {attempts.map(item => {
          const label = formatDate(item.completed_at, language) + ' · ' + item.earned_points + ' / ' + max + ' · ' + c.result;
          return <Link key={item.id} aria-label={label} title={label} to={'/exams/attempts/' + item.id + '/result'}>
            <strong>{item.earned_points}</strong>
            <span style={{height: (item.earned_points / max * 100) + '%'}} />
          </Link>;
        })}
      </div>
      <div className="exam-trend-dates">
        <time dateTime={attempts[0].completed_at}>{formatDate(attempts[0].completed_at, language)}</time>
        <time dateTime={latest.completed_at}>{formatDate(latest.completed_at, language)}</time>
      </div>
      <p className="exam-muted">{c.chartHint}</p>
    </> : <p className="exam-muted">{c.firstScore} <Link to={'/exams/attempts/' + latest.id + '/result'}>{c.result}</Link></p>}
  </div>;
}

function TopicHistory({ group, c, language, onChecked }) {
  const [practice, setPractice] = useState(null);
  const { topics, topic_attempts: count, attempts } = group;
  if (!count) return <p className="exam-muted">{c.noTopicHistory}</p>;
  const rows = topics.map(topic => {
    const total = topic.practice_count;
    const left = topic.remaining_count ?? total;
    const practiceLabel = left === total ? c.practice : left ? c.practiceRemaining : c.practiceAll;
    const title = topicTitle(topic, language, c);
    const open = key => setPractice({topic: {...topic, title}, key});
    const review = '/exams/attempts/' + topic.review_attempt_id + '/review?section=' + topic.section_id + '&question=' + topic.question_id;
    return <li key={review}><details className="exam-topic-row">
      <summary>
      <div>
        <p className="exam-muted">{topic.section_title}</p>
        <h4>{title}</h4>
        <div className="exam-error-counts">
          {['incorrect','partial','unanswered'].map(state => topic[state] > 0 &&
            <span key={state}>{c[state]} · {topic[state]}</span>)}
        </div>
        {left < total && <p className="exam-practice-count">
          {c.practiceCorrected} · {total - left} {c.of} {total}
        </p>}
      </div>
      </summary>
      <div className="exam-error-frequency">
        {topic.affected_attempts > 0 && <strong>{c.affectedExams} · {topic.affected_attempts} / {topic.attempts}</strong>}
        <div className="exam-topic-actions">
          <Link to={review}>{topic.affected_attempts ? c.reviewMistake : c.reviewSkipped}</Link>
          {left > 0 && left < total && <button type="button" className="exam-button exam-button-quiet"
            aria-label={c.practiceAll + ' · ' + title}
            onClick={() => open(topic.practice_key)}>{c.practiceAll}</button>}
          {total > 0 && <button className="exam-button exam-practice-start" type="button"
            aria-label={practiceLabel + ' · ' + title + ' · ' + (left || total)}
            onClick={() => open(topic.remaining_key || topic.practice_key)}>{practiceLabel} · {left || total}</button>}
        </div>
      </div>
    </details></li>;
  });
  return <section className="exam-error-topics">
    <h3>{c.topicHistory}</h3>
    {count < attempts.length && <p className="exam-muted">{c.classifiedExams} · {count} / {attempts.length}</p>}
    {rows.length ? <>
      <p className="exam-muted">{c.historyHint}</p>
      <ul>{rows.slice(0, 3)}</ul>
      {rows.length > 3 && <details>
        <summary>{c.otherTopics} ({rows.length - 3})</summary>
        <ul>{rows.slice(3)}</ul>
      </details>}
    </> : <p>{c.noTopicErrors}</p>}
    {practice && <TopicPractice key={practice.key} topic={practice.topic} practiceKey={practice.key} c={c}
      onRemaining={key => setPractice({...practice, key})}
      onChecked={update => onChecked(practice.topic.practice_key, update)} onClose={() => setPractice(null)}/>}
  </section>;
}

export default function ExamProgress({ c, language, requested }) {
  const [data, setData] = useState(null);
  const [chosen, setChosen] = useState('');
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    setError(false);
    api.get('exams/progress/').then(response => {
      if (live) setData(response.data);
    }).catch(() => { if (live) setError(true); });
    return () => { live = false; };
  }, [retry]);
  if (error) return <div className="exam-notice" role="alert">
    <p>{c.progressError}</p>
    <button type="button" className="exam-button" onClick={() => setRetry(value => value + 1)}>{c.retry}</button>
  </div>;
  if (!data?.groups?.length) return null;
  const groups = [...data.groups].sort((a,b) =>
    Date.parse(b.attempts.at(-1).completed_at) - Date.parse(a.attempts.at(-1).completed_at));
  const group = groups.find(g => g.configuration_id === (chosen || requested)) || groups[0];
  function updatePractice(key, update) {
    setData(prev => ({...prev, groups: prev.groups.map(g => g.configuration_id !== group.configuration_id ? g : {
      ...g, topics: g.topics.map(t => t.practice_key === key ? {...t, ...update} : t),
    })}));
  }
  return <section className="exam-progress" aria-labelledby="exam-progress-title">
    <div className="exam-progress-heading">
      <h2 id="exam-progress-title">{c.progressTitle}</h2>
      {data.groups.length > 1 && <select aria-label={c.formatFilter} value={group.configuration_id}
        onChange={event => setChosen(event.target.value)}>
        {groups.map(g => <option key={g.configuration_id} value={g.configuration_id}>{g.title} · {g.language.toUpperCase()}</option>)}
      </select>}
    </div>
    <p className="exam-muted">{groups.length === 1 && group.title + ' · ' + group.language.toUpperCase()}
      {group.attempts.length > 1 && <>{groups.length === 1 && ' · '}{c.recentExams} — {group.attempts.length}</>}
    </p>
    <ScoreChart group={group} c={c} language={language}/>
    <TopicHistory key={group.configuration_id} group={group} c={c} language={language} onChecked={updatePractice}/>
  </section>;
}
