import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, BookOpen, Camera, ChevronRight, Settings } from 'lucide-react';
import api from '../api';
import { getMediaUrl } from '../utils/mediaUrl';
import { getExamCopy } from '../exams/examCopy';
import TopicPractice from '../exams/TopicPractice';
import '../exams/exams.css';
import { studentCopy } from './studentCopy';
import './student.css';

const activeParams = { params: {status: 'active'} };

function useSection(path, options) {
  const [state, setState] = useState({});
  const [revision, refresh] = useState(0);
  useEffect(() => {
    let live = true;
    setState({});
    api.get(path, options).then(({data}) => {
      if (live) setState({data});
    }).catch(() => {
      if (live) setState({error: true});
    });
    return () => { live = false; };
  }, [path, options, revision]);
  return {...state, retry: () => refresh(n => n + 1)};
}

function Status({section, copy, c}) {
  return section.error ? <p role="alert">{copy.failed} <button className="study-link" onClick={section.retry}>{c.retry}</button></p>
    : <p role="status">{c.load}</p>;
}

// A family of page curves sharing a spine, like an open book seen from above.
function BookArt() {
  return <svg className="study-book" viewBox="0 0 340 225" aria-hidden="true" fill="none" stroke="currentColor">
    {Array.from({length: 24}, (_, i) => {
      const y = 86 - i * 3;
      return <path key={i} strokeOpacity={0.28 + i * 0.029} strokeWidth={i === 23 ? 2 : 1.2}
        d={'M170 195 Q118 ' + (y+92) + ' 22 ' + (y+112) + ' V' + y +
          ' Q120 ' + (y-13) + ' 170 83 Q220 ' + (y-13) + ' 318 ' + y +
          ' v112 Q222 ' + (y+92) + ' 170 195 V83'}/>;
    })}
  </svg>;
}

function ExamBanner({active, copy, c, language}) {
  const attempt = active.data?.results[0];
  return <section className="study-banner">
    <BookArt/>
    <div>
      <h2>{c.title}</h2>
      {active.data ? <>
        <p>{attempt ? attempt.configuration.title : copy.intro}
          {attempt?.deadline && <><br/>{copy.deadline} · <time dateTime={attempt.deadline}>
            {new Date(attempt.deadline).toLocaleString(language, {day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}
          </time></>}
        </p>
        <div className="study-actions">
          <Link className="study-open" to={attempt ? '/exams/attempts/' + attempt.id : '/exams'}>
            {attempt ? copy.resume : copy.open} <ArrowRight size={18}/>
          </Link>
          {attempt && <Link to="/exams">{copy.exams}</Link>}
        </div>
      </> : <>
        <Status section={active} copy={copy} c={c}/>
        {active.error && <Link to="/exams">{copy.exams}</Link>}
      </>}
    </div>
  </section>;
}

function PracticeList({progress, copy, c}) {
  const [round, setRound] = useState(null);
  const [updates, setUpdates] = useState({});
  const topics = (progress.data?.groups || []).flatMap(group => group.topics.map(topic => ({
    ...topic, language: group.language, ...updates[topic.practice_key],
  }))).filter(topic => topic.practice_count > 0);
  const pending = topics.filter(topic => (topic.remaining_count ?? topic.practice_count) > 0);
  function row(topic) {
    const left = topic.remaining_count ?? topic.practice_count;
    return <button className="study-row study-topic" key={topic.practice_key}
      onClick={() => setRound({topic, key: topic.remaining_key || topic.practice_key})}>
      <span className="study-label">
        <strong>{topic.title}</strong>
        <small>{topic.section_title} · {topic.language.toUpperCase()}</small>
      </span>
      <span className="study-remaining">{copy.pending} {left} {c.of} {topic.practice_count}</span>
      <ChevronRight size={18} aria-hidden="true"/>
    </button>;
  }
  return <section>
    <div className="study-heading">
      <h2>{copy.practice}</h2>
      {progress.data?.groups?.length > 0 &&
        <Link className="study-link" to="/exams">{c.progressTitle} <ArrowRight size={16}/></Link>}
    </div>
    {!progress.data ? <Status section={progress} copy={copy} c={c}/> :
      pending.length ? <>
        {pending.slice(0,3).map(row)}
        {pending.length > 3 && <details><summary>{copy.more} ({pending.length - 3})</summary>
          {pending.slice(3).map(row)}</details>}
      </> : <p>{topics.length ? copy.resolved : copy.practiceHint}</p>}
    {round && <TopicPractice key={round.key} topic={round.topic} practiceKey={round.key} c={c}
      onChecked={update => setUpdates(prev => ({...prev, [round.topic.practice_key]: update}))}
      onRemaining={key => setRound({...round, key})} onClose={() => setRound(null)}/>}
  </section>;
}

function CourseRow({course}) {
  const [broken, setBroken] = useState(false);
  const src = course.image || course.cover_image || course.image_url;
  return <Link className="study-row" to={'/courses/' + course.id}>
    <span className="study-cover">{src && !broken
      ? <img alt="" loading="lazy" src={getMediaUrl(src)} onError={() => setBroken(true)}/>
      : <BookOpen size={23} aria-hidden="true"/>}</span>
    <span className="study-label"><strong>{course.title}</strong>
      {course.category_title && <small>{course.category_title}</small>}
    </span>
    {Number.isFinite(course.progress) && <span>{course.progress}%</span>}
    <ChevronRight size={18} aria-hidden="true"/>
  </Link>;
}

function Activity({results, copy, t, language}) {
  const now = new Date().getFullYear();
  const [year, setYear] = useState(now);
  const counts = new Map();
  const years = new Set([now]);
  let total = 0;
  for (const result of results) {
    const d = new Date(result.completed_at);
    if (!result.completed_at || isNaN(d)) continue;
    years.add(d.getFullYear());
    if (d.getFullYear() !== year) continue;
    const name = d.toDateString();
    counts.set(name, (counts.get(name) || 0) + 1);
    total++;
  }
  const days = [];
  const date = new Date(year, 0, 1);
  const offset = (date.getDay()+6)%7;
  const formatter = new Intl.DateTimeFormat(language, {day:'numeric', month:'long'});
  for (;date.getFullYear() === year;date.setDate(date.getDate()+1)) {
    const count = counts.get(date.toDateString()) || 0;
    days.push(<span key={date.toDateString()} data-level={Math.min(count,3)}
      style={!days.length ? {gridRowStart:offset+1} : undefined}
      title={formatter.format(date) + ' · ' + count}/>);
  }
  return <section className="study-activity">
    <div className="study-heading"><h2>{copy.activity}</h2>
      <select aria-label={copy.activity} value={year} onChange={e => setYear(Number(e.target.value))}>
        {[...years].sort((a,b)=>b-a).map(y=><option key={y}>{y}</option>)}
      </select>
    </div>
    <p><span>{copy.activeDays} · {counts.size}</span> <span>{t('profile.totalTestsLabel')} · {total}</span></p>
    <div className="study-year" tabIndex={0} role="region" aria-label={copy.activity}>
      <div>{days}</div>
    </div>
  </section>;
}

export default function StudentProfile({user, contact, onPhoto}) {
  const {t, i18n} = useTranslation();
  const language = i18n.resolvedLanguage || i18n.language;
  const c = getExamCopy(language), copy = studentCopy(language);
  const active = useSection('exams/attempts/', activeParams);
  const progress = useSection('exams/progress/');
  const courses = useSection('courses/my_courses/');
  const results = useSection('quizzes/my-results/');
  const latest = progress.data?.groups.flatMap(group => group.attempts)
    .sort((a,b) => Date.parse(b.completed_at)-Date.parse(a.completed_at))[0];
  const list = results.data || [];
  const name = [user.first_name || user.username, user.last_name].filter(Boolean).join(' ');
  return <div className="study-home">
    <header className="study-user">
      <label className="study-photo" title={copy.photo}>
        {user.avatar ? <img src={getMediaUrl(user.avatar)} alt=""/> : name[0]?.toUpperCase()}
        <Camera size={24} aria-hidden="true"/>
        <input type="file" className="sr-only" accept="image/*" aria-label={copy.photo} onChange={onPhoto}/>
      </label>
      <div className="study-label">
        <h1>{name}</h1>
        <small>{t('profile.roleStudent')}{contact && ' · ' + contact}</small>
      </div>
      <Link className="study-settings" to="/settings" aria-label={t('profile.settingsBtn')}>
        <Settings size={18} aria-hidden="true"/><span>{t('profile.settingsBtn')}</span>
      </Link>
    </header>
    <div className="study-layout">
      <ExamBanner {...{active,copy,c,language}}/>
      <div className="study-learning">
        <PracticeList {...{progress,copy,c}}/>
        <section>
          <div className="study-heading"><h2>{copy.courses}</h2>
            <Link to="/courses/library" className="study-link">{t('footer.navCatalog')} <ArrowRight size={16}/></Link>
          </div>
          {!courses.data ? <Status section={courses} copy={copy} c={c}/> :
            courses.data.length ? courses.data.map(course=><CourseRow course={course} key={course.id}/>)
              : <p>{t('profile.noActiveCourses')}</p>}
        </section>
      </div>
      <aside className="study-results">
        <h2>{t('profile.recentResultsTitle')}</h2>
        {!results.data ? <Status section={results} copy={copy} c={c}/> :
          !list.length ? <p>{copy.empty}</p> : <>
            {list.slice(0,5).map(r => <div key={r.id} className="study-row">
              <div className="study-label"><strong>{r.quiz_title || t('profile.untitledQuiz')}</strong>
                {r.completed_at && <small><time dateTime={r.completed_at}>{new Date(r.completed_at).toLocaleDateString(language,
                  {day:'numeric',month:'short',year:'numeric'})}</time></small>}
              </div>
              <b>{r.mode === 'kt_profile' && r.grading ? r.grading.earned_points + ' / ' + r.grading.max_points : r.score + '%'}</b>
            </div>)}
            <div className="study-summary">
              <p>{t('profile.totalTestsLabel')} <strong>{list.length}</strong></p>
              <p>{t('profile.averageScoreLabel')} <strong>{Math.round(list.reduce((n,item)=>n+item.score,0)/list.length)}%</strong></p>
            </div>
          </>}
        {latest && <Link className="study-link" to={'/exams/attempts/'+latest.id+'/result'}>{copy.latest} <ArrowRight size={16}/></Link>}
      </aside>
    </div>
    {list.length > 0 && <Activity results={list} {...{copy,t,language}}/>}
    <Link className="study-office" to="/corporate/dashboard">{t('profile.headsoffice')}</Link>
  </div>;
}
