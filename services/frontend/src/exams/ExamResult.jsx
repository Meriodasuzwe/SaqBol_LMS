import { usePreparation } from '../learning/PreparationForm';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Check, RotateCcw } from 'lucide-react';
import { DemoNotice, formatDate, topicTitle } from './ExamPrimitives';

function TopicsToReview({ attempt, topics, c, language }) {
  if (!topics?.length) return null;
  const rows = topics.map(topic => {
    const section = attempt.configuration.sections.find(item => item.id === topic.section_id);
    return <details key={topic.section_id + '/' + topic.questions[0].id} className="exam-topic-row">
      <summary>
      <div>
        <p className="exam-muted">{section.title}</p>
        <h3>{topicTitle(topic, language, c)}</h3>
      </div>
      <p className="exam-topic-score"><strong>{topic.earned_points}</strong> / {topic.max_points} {c.points}</p>
      </summary>
      <div className="exam-topic-links">
        {topic.lesson && <Link className="exam-lesson-link"
          to={`/lesson/${topic.lesson.id}?step=${topic.lesson.step_id}&exam=${attempt.id}`}
          aria-label={`${c.studyTopic} · ${topicTitle(topic, language, c)} · ${topic.lesson.language === 'kk' ? 'Қазақша' : 'Русский'}`}>
          <BookOpen size={16} aria-hidden="true" />{c.studyTopic} · {topic.lesson.language === 'kk' ? 'Қазақша' : 'Русский'}
        </Link>}
        {topic.questions.map(question => <Link key={question.id}
          to={'/exams/attempts/' + attempt.id + '/review?section=' + section.id + '&question=' + question.id}>
          {c.question} {question.number} · {c[question.answer_state]}
        </Link>)}
      </div>
    </details>;
  });
  return <section className="exam-topics" aria-labelledby="exam-topics-heading">
    <h2 id="exam-topics-heading">{c.reviewTopics}</h2>
    <p className="exam-muted">{c.reviewTopicsHint}</p>
    {rows.slice(0, 3)}
    {rows.length > 3 && <details>
      <summary>{c.otherTopics} ({rows.length - 3})</summary>
      {rows.slice(3)}
    </details>}
  </section>;
}

export default function ExamResult({ attempt, result, topics, c, language }) {
  const grading = result.grading;
  const { preference } = usePreparation(true);
  const config = attempt.configuration;
  const goal = preference?.goal;
  const target = !config.is_demo && goal?.format === config.format &&
    preference?.language === config.language && preference.program_code === config.program.code
    ? goal.total : null;
  const priority = topics?.find(t => t.questions.some(q => q.answer_state !== 'unanswered')) || topics?.[0];
  const first = priority?.questions.find(q => q.answer_state !== 'unanswered') || priority?.questions[0];
  const review = '/exams/attempts/' + attempt.id + '/review';
  const history = '/exams?view=results&configuration=' + encodeURIComponent(config.id);
  return <div className="exam-page exam-result">
    <Link className="exam-back-results" to={history}>← {c.resultsTab}</Link>
    <div className="exam-result-heading"><span className="exam-recorded"><Check size={17} aria-hidden="true" />{c.recorded}</span><h1>{c.result}</h1><p>{attempt.configuration.title}</p><p className="exam-muted">{c.completed}: {formatDate(attempt.completed_at, language)}</p></div>
    <DemoNotice config={attempt.configuration} c={c} />
    {attempt.completion_reason === 'deadline' && <p className="exam-notice">{c.deadlineResult}</p>}
    <section className="exam-scoreboard" aria-label={c.total}>
      <div>
        <p className="exam-result-points"><strong>{grading.earned_points}</strong> / {grading.max_points} {c.points}</p>
        {target > 0 && <p>{c.targetScore} {target} · {target > grading.earned_points
          ? c.toGoal + ' ' + (target - grading.earned_points) : c.targetMet}</p>}
      </div>
      <div className="exam-section-scores">
        {config.sections.map(section => {
          const points = grading.sections[section.id];
          return <div key={section.id}>
            <span>{section.title}</span><b>{points.earned_points} / {points.max_points}</b>
            <progress aria-label={section.title} value={points.earned_points} max={points.max_points}/>
          </div>;
        })}
      </div>
    </section>
    {first && <section className="exam-next-review">
      <div><p>{c.startWith}</p><h2>{topicTitle(priority, language, c)}</h2>
        <p>{c.lost} · {priority.max_points - priority.earned_points}</p></div>
      <Link className="exam-button exam-button-primary"
        to={review + '?section=' + priority.section_id + '&question=' + first.id}>
        {first.answer_state === 'unanswered' ? c.openSkip : c.openMistake}<ArrowRight size={17} aria-hidden="true"/>
      </Link>
    </section>}
    <TopicsToReview attempt={attempt} topics={topics} c={c} language={language} />
    <div className="exam-result-actions"><Link className={'exam-button' + (first ? '' : ' exam-button-primary')} to={review}>{c.viewReview}<ArrowRight size={18} aria-hidden="true" /></Link><Link className="exam-button" to={'/exams?configuration=' + encodeURIComponent(attempt.configuration.id)}><RotateCcw size={17} aria-hidden="true" />{c.newExam}</Link><Link className="exam-button exam-button-quiet" to="/courses">{c.preparation}</Link></div>
    <p className="exam-muted exam-result-note">{c.resultNotice}</p>
  </div>;
}
