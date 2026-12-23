import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Check, RotateCcw } from 'lucide-react';
import { DemoNotice, formatDate, topicTitle } from './ExamPrimitives';

function TopicsToReview({ attempt, topics, c, language }) {
  if (!topics?.length) return null;
  const rows = topics.map(topic => {
    const section = attempt.configuration.sections.find(item => item.id === topic.section_id);
    return <article key={topic.section_id + '/' + topic.questions[0].id} className="exam-topic">
      <div>
        <p className="exam-muted">{section.title}</p>
        <h3>{topicTitle(topic, language)}</h3>
      </div>
      <p className="exam-topic-score"><strong>{topic.earned_points}</strong> / {topic.max_points} {c.points}</p>
      <div className="exam-topic-links">
        {topic.lesson && <Link className="exam-lesson-link"
          to={`/lesson/${topic.lesson.id}?step=${topic.lesson.step_id}&exam=${attempt.id}`}
          aria-label={`${c.studyTopic} · ${topicTitle(topic, language)} · ${topic.lesson.language === 'kk' ? 'Қазақша' : 'Русский'}`}>
          <BookOpen size={16} aria-hidden="true" />{c.studyTopic} · {topic.lesson.language === 'kk' ? 'Қазақша' : 'Русский'}
        </Link>}
        {topic.questions.map(question => <Link key={question.id}
          to={'/exams/attempts/' + attempt.id + '/review?section=' + section.id + '&question=' + question.id}>
          {c.question} {question.number} · {c[question.answer_state]}
        </Link>)}
      </div>
    </article>;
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
  return <div className="exam-page exam-result">
    <div className="exam-result-heading"><span className="exam-recorded"><Check size={17} aria-hidden="true" />{c.recorded}</span><h1>{c.result}</h1><p>{attempt.configuration.title}</p><p className="exam-muted">{c.completed}: {formatDate(attempt.completed_at, language)}</p></div>
    <DemoNotice config={attempt.configuration} c={c} />
    {attempt.completion_reason === 'deadline' && <p className="exam-notice">{c.deadlineResult}</p>}
    <section className="exam-result-summary" aria-labelledby="exam-total-heading"><div><h2 id="exam-total-heading">{c.total}</h2><p className="exam-muted">{c.resultNotice}</p></div><p className="exam-result-points"><strong>{grading.earned_points}</strong><span> / {grading.max_points} {c.points}</span></p></section>
    <section className="exam-result-sections" aria-labelledby="exam-sections-heading"><h2 id="exam-sections-heading">{c.sectionResult}</h2>{attempt.configuration.sections.map(section => {
      const points = grading.sections[section.id];
      return <div key={section.id}><div><h3>{section.title}</h3><p>{section.question_count} {c.questions}</p></div><p><strong>{points.earned_points}</strong> / {points.max_points} {c.points}</p></div>;
    })}</section>
    <TopicsToReview attempt={attempt} topics={topics} c={c} language={language} />
    <div className="exam-result-actions"><Link className="exam-button exam-button-primary" to={'/exams/attempts/' + attempt.id + '/review'}>{c.viewReview}<ArrowRight size={18} aria-hidden="true" /></Link><Link className="exam-button" to={'/exams?configuration=' + encodeURIComponent(attempt.configuration.id)}><RotateCcw size={17} aria-hidden="true" />{c.newExam}</Link><Link className="exam-button exam-button-quiet" to="/courses">{c.preparation}</Link></div>
  </div>;
}
