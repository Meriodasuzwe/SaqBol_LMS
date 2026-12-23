import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, BookOpen, Camera, ChevronDown, ChevronRight, Settings } from 'lucide-react';
import api from '../api';
import { getMediaUrl } from '../utils/mediaUrl';
import { getExamCopy } from '../exams/examCopy';
import { topicTitle, studyDateFormatter } from '../exams/ExamPrimitives';
import { ScoreChart } from '../exams/ExamProgress';
import TopicPractice from '../exams/TopicPractice';
import '../exams/exams.css';
import {usePreparation} from '../learning/PreparationForm';
import {goalCopy, goalProgress, subjectLabels} from '../learning/preparation';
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

function PersonalGoal({progress}) {
  const {preference, lang, pending, failed, reference, programs} = usePreparation(true);
  const g = subjectLabels(preference?.program_code, goalCopy[lang] || goalCopy.ru);
  if (pending || failed) return null;
  if (!preference?.goal) return <Link className="study-link goal-add" to="/settings?tab=preparation">
    {g.set} <ChevronRight size={16}/>
  </Link>;
  const {goal, language, program_code} = preference;
  const statsOnly = programs.find(item=>item.code===program_code)?.tracks;
  const difference = reference && goal.total - reference.minimum;
  const scientific = goal.format === 'scientific';
  const {score,target,sections,remaining} = goalProgress(preference, progress.data?.groups || []);
  const gap = scientific ? g.subjectGap : g.remaining;
  const done = scientific ? g.subjectDone : g.reached;
  return <section className="study-goal">
    <div><h2>{g.title} · {goal.total} {g.out} {scientific ? 150 : 70}</h2>
      <Link to="/settings?tab=preparation" aria-label={g.title}><Settings size={17}/></Link>
    </div>
    <p>{program_code} · {g[goal.format]} · {language.toUpperCase()}</p>
    {reference && <Link className="study-reference" to={'/grants?program='+program_code+'&track='+goal.format}>
      <span>{g.grantMin} · {reference.year} · {reference.minimum}</span>
      <strong>{g.gap} {difference>0?'+':''}{difference}</strong>
    </Link>}
    {statsOnly && <p>{g.statsOnly}</p>}
    {!statsOnly && scientific && <p>{g.tracked}{target != null && ' '+g.target+' · '+target+' / 70'}</p>}
    {!statsOnly && progress.data && (score == null ? <p>{g.waiting}</p> : <>
      <div className="goal-track">
        <span>{scientific ? g.subjects : g.current} · <b>{score} / 70</b></span>
        {remaining !== null && <span>{remaining ? gap+' · '+remaining : done}</span>}
      </div>
      {target > 0 && <progress aria-label={scientific ? g.subjects : g.title}
        max={target} value={Math.min(score,target)}/>}
    </>)}
    {goal.sections && <details>
      <summary>{g.breakdown} <ChevronDown size={16}/></summary>
      {Object.entries(goal.sections).map(([key,value])=><div key={key}>
        <span>{g[key]}</span><span>{sections?.[key] != null && sections[key]+' · '}{g.target} {value}</span>
      </div>)}
    </details>}
  </section>;
}

function ExamOverview({active, progress, copy, c, language}) {
  const [selected, setSelected] = useState('');
  const groups = (progress.data?.groups || []).filter(g => g.attempts.length)
    .sort((a,b) => Date.parse(b.attempts.at(-1).completed_at) - Date.parse(a.attempts.at(-1).completed_at));
  const group = groups.find(g => String(g.configuration_id) === selected) || groups[0];
  const attempt = active.data?.results?.[0];
  const latest = group?.attempts.at(-1);
  return <section className="study-overview">
    {!active.data ? <Status section={active} copy={copy} c={c}/> :
      <div className="study-live">
        <div>
          <h2>{attempt ? attempt.configuration.title : c.title}</h2>
          {attempt?.deadline && <p>{copy.deadline} · <time dateTime={attempt.deadline}>
            {studyDateFormatter(language,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}).format(new Date(attempt.deadline))}
          </time></p>}
          {!attempt && !latest && <p>{copy.intro}</p>}
        </div>
        <Link className="study-open" to={attempt ? '/exams/attempts/'+attempt.id : '/exams'}>
          {attempt ? copy.resume : copy.open} <ArrowRight size={17}/>
        </Link>
      </div>}
    <PersonalGoal progress={progress}/>
    {active.error && <Link className="study-link" to="/exams">{copy.exams}</Link>}
    {!progress.data ? <Status section={progress} copy={copy} c={c}/> : group &&
      <details className="study-scores">
        <summary>
          <span>{c.progressTitle}</span>
          <span className="study-score">{copy.latest} · {group.language.toUpperCase()} <b>{latest.earned_points} / {group.max_points}</b></span>
          <ChevronDown aria-hidden="true" size={19}/>
        </summary>
      {groups.length > 1 ? <select aria-label={c.language} value={group.configuration_id} onChange={e=>setSelected(e.target.value)}>
        {groups.map(g=><option key={g.configuration_id} value={g.configuration_id}>{g.title} · {g.language.toUpperCase()}</option>)}
      </select> : <p>{group.title} · {group.language.toUpperCase()}</p>}
      <ScoreChart group={group} c={c} language={language}/>
      {group.attempts.length > 1 && <Link className="study-link" to={'/exams/attempts/'+group.attempts.at(-1).id+'/result'}>
        {copy.latest} <ArrowRight size={16}/>
      </Link>}
      </details>}
  </section>;
}

function PracticeList({progress, copy, c, language}) {
  const [round, setRound] = useState(null);
  const [updates, setUpdates] = useState({});
  const topics = (progress.data?.groups || []).flatMap(group => group.topics.map(topic => ({
    ...topic, language: group.language, ...updates[topic.practice_key],
  }))).filter(topic => topic.practice_count > 0);
  const pending = topics.filter(topic => (topic.remaining_count ?? topic.practice_count) > 0);
  function row(topic) {
    const title = topicTitle(topic, language);
    const left = topic.remaining_count ?? topic.practice_count;
    return <button className="study-row study-topic" key={topic.practice_key}
      onClick={() => setRound({topic: {...topic, title}, key: topic.remaining_key || topic.practice_key})}>
      <span className="study-label">
        <strong>{title}</strong>
        <small>{topic.language.toUpperCase()} · {copy.pending} {left} {c.of} {topic.practice_count}</small>
      </span>
      <ChevronRight size={18} aria-hidden="true"/>
    </button>;
  }
  return <section>
    <div className="study-heading">
      <h2>{copy.practice}</h2>
    </div>
    {!progress.data ? <Status section={progress} copy={copy} c={c}/> :
      pending.length ? <>
        {pending.slice(0,2).map(row)}
        {pending.length > 2 && <details><summary>{copy.more} ({pending.length - 2}) <ChevronDown size={16}/></summary>
          {pending.slice(2).map(row)}</details>}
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

function Activity({results, copy, language}) {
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
  const months = [];
  const [detail, setDetail] = useState('');
  const month = studyDateFormatter(language, {month:'short'});
  const date = new Date(year, 0, 1);
  const offset = (date.getDay()+6)%7;
  const formatter = studyDateFormatter(language, {day:'numeric', month:'long'});
  for (;date.getFullYear() === year;date.setDate(date.getDate()+1)) {
    const count = counts.get(date.toDateString()) || 0;
    const column = Math.floor((offset + days.length) / 7) + 1;
    if (date.getDate() === 1) months.push(<span key={column} style={{gridColumn:column}}>{month.format(date)}</span>);
    const label = formatter.format(date) + ' · ' + copy.tests + ' · ' + count;
    const style = {gridColumn:column, gridRow:(date.getDay()+6)%7+1};
    const key = date.toDateString();
    days.push(count ? <button key={key} style={style} data-level={Math.min(count,3)} title={label} aria-label={label}
      onFocus={()=>setDetail(label)} onClick={()=>setDetail(label)} onBlur={()=>setDetail('')}/> :
      <span key={key} style={style} title={label}/>);
  }
  return <section className="study-activity">
    <div className="study-heading"><h2>{copy.activity}</h2>
      <select aria-label={copy.activity} value={year} onChange={e => {setYear(Number(e.target.value));setDetail('')}}>
        {[...years].sort((a,b)=>b-a).map(y=><option key={y}>{y}</option>)}
      </select>
    </div>
    <p><span>{copy.activeDays} · {counts.size}</span> <span>{copy.tests} · {total}</span></p>
    <div className="study-year" tabIndex={0} role="region" aria-label={copy.activity}>
      <div style={{'--weeks': Math.ceil((days.length+offset)/7)}}>
        <div className="study-months">{months}</div>
        <div className="study-days">{days}</div>
      </div>
    </div>
    <small aria-live="polite">{detail}</small>
  </section>;
}

export default function StudentProfile({user, contact, onPhoto, children}) {
  const {t, i18n} = useTranslation();
  const language = i18n.resolvedLanguage || i18n.language;
  const c = getExamCopy(language), copy = studentCopy(language);
  const [params] = useSearchParams();
  const manage = children && params.get('tab') === 'manage';
  const role = user.role === 'admin' ? copy.admin : user.role === 'teacher' ? t('profile.roleTeacher') : t('profile.roleStudent');
  const name = [user.first_name || user.username, user.last_name].filter(Boolean).join(' ');
  return <div className={manage ? "study-home" : "study-home study-personal"}>
    <header className="study-user">
      <label className="study-photo" title={copy.photo}>
        {user.avatar ? <img src={getMediaUrl(user.avatar)} alt=""/> : name[0]?.toUpperCase()}
        <Camera size={24} aria-hidden="true"/>
        <input type="file" className="sr-only" accept="image/*" aria-label={copy.photo} onChange={onPhoto}/>
      </label>
      <div className="study-label">
        <h1>{name}</h1>
        <small>{role}{contact && ' · ' + contact}</small>
      </div>
      <Link className="study-settings" to="/settings" aria-label={t('profile.settingsBtn')}>
        <Settings size={18} aria-hidden="true"/><span>{t('profile.settingsBtn')}</span>
      </Link>
    </header>
    {children && <nav className="study-tabs">
      <Link to="/profile" aria-current={!manage ? 'page' : undefined}>{copy.personal}</Link>
      <Link to="/profile?tab=manage" aria-current={manage ? 'page' : undefined}>{copy.manage}</Link>
    </nav>}
    {manage ? children : <Personal {...{copy,c,t,language}}/>}
  </div>;
}

function Personal({copy,c,t,language}) {
  const active = useSection('exams/attempts/', activeParams);
  const progress = useSection('exams/progress/');
  const courses = useSection('courses/my_courses/');
  const results = useSection('quizzes/my-results/');
  const list = results.data || [];
  return <>
    <div className="study-layout">
      <ExamOverview {...{active,progress,copy,c,language}}/>
      <div className="study-learning">
        <PracticeList {...{progress,copy,c,language}}/>
        <section>
          <div className="study-heading"><h2>{copy.courses}</h2>
            <Link to="/courses" className="study-link">{copy.learn} <ArrowRight size={16}/></Link>
          </div>
          {!courses.data ? <Status section={courses} copy={copy} c={c}/> :
            courses.data.length ? courses.data.map(course=><CourseRow course={course} key={course.id}/>)
              : <p>{t('profile.noActiveCourses')}</p>}
        </section>
      </div>
    </div>
    {list.length > 0 && <Activity results={list} {...{copy,language}}/>}
    <section className="study-results">
        <h2>{t('profile.recentResultsTitle')}</h2>
        {!results.data ? <Status section={results} copy={copy} c={c}/> :
          !list.length ? <p>{copy.empty}</p> : <>
            {list.slice(0,5).map(r => <div key={r.id} className="study-row">
              <div className="study-label"><strong>{r.quiz_title || t('profile.untitledQuiz')}</strong>
                {r.completed_at && <small><time dateTime={r.completed_at}>{studyDateFormatter(language,
                  {day:'numeric',month:'short',year:'numeric'}).format(new Date(r.completed_at))}</time></small>}
              </div>
              <b>{r.mode === 'kt_profile' && r.grading ? r.grading.earned_points + ' / ' + r.grading.max_points : r.score + '%'}</b>
            </div>)}
          </>}
    </section>
    <Link className="study-office" to="/corporate/dashboard">{t('profile.headsoffice')}</Link>
  </>;
}
