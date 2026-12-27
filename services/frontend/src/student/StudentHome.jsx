import {useState} from 'react';
import {Link} from 'react-router-dom';
import {ArrowRight, BookOpen, ChevronRight, ClipboardList, GraduationCap, Pencil, RotateCcw} from 'lucide-react';
import {getExamCopy} from '../exams/examCopy';
import {studyDateFormatter, topicTitle} from '../exams/ExamPrimitives';
import {ScoreChart} from '../exams/ExamProgress';
import TopicPractice from '../exams/TopicPractice';
import {grantsCopy} from '../grants/copy';
import {usePreparation} from '../learning/PreparationForm';
import {goalCopy, languageName} from '../learning/preparation';
import {studentCopy} from './studentCopy';
import {activeParams, useSection} from './useSection';
import {homePlan} from './homePlan';
import './home.css';

const messages = {
  ru: {
    hello:'Привет', start:'Проверьте свой уровень', again:'Пройдите ещё один пробник',
    exam:'Выбрать пробник', questions:'вопросов', minutes:'мин', points:'баллов',
    read:'Начать урок', resume:'Продолжить урок', first:'Первая тема', next:'Следующая тема',
    courses:'Изучить теорию', path:'Учебный маршрут', active:'Пробник начат', progress:'Посмотреть динамику',
    setup:'Выберите специальность', edit:'Настроить подготовку', grants:'Статистика грантов',
    score:'Цель', title:'Профильные предметы', browse:'Другие специальности',
  },
  kk: {
    hello:'Сәлем', start:'Деңгейіңізді тексеріңіз', again:'Тағы бір сынақ тапсырыңыз',
    exam:'Сынақты таңдау', questions:'сұрақ', minutes:'мин', points:'балл',
    read:'Сабақты бастау', resume:'Сабақты жалғастыру', first:'Алғашқы тақырып', next:'Келесі тақырып',
    courses:'Теорияны оқу', path:'Оқу бағыты', active:'Сынақ басталды', progress:'Нәтижелерді салыстыру',
    setup:'Мамандықты таңдаңыз', edit:'Дайындықты баптау', grants:'Гранттар статистикасы',
    score:'Мақсат', title:'Бейіндік пәндер', browse:'Басқа мамандықтар',
  },
  en: {
    hello:'Hello', start:'Check your level', again:'Take another mock exam',
    exam:'Choose a mock exam', questions:'questions', minutes:'min', points:'points',
    read:'Start lesson', resume:'Continue lesson', first:'First topic', next:'Next topic',
    courses:'Study theory', path:'Learning path', active:'Exam in progress', progress:'See progress',
    setup:'Choose your programme', edit:'Set up your studies', grants:'Grant statistics',
    score:'Goal', title:'Subject tests', browse:'Other programmes',
  },
};

function Notebook() {
  return <svg className="sh-art" viewBox="0 0 320 240" aria-hidden="true" strokeLinecap="round" strokeLinejoin="round">
    <g transform="rotate(-11 154 120)" stroke="#183572" strokeWidth="3">
      <rect x="71" y="29" width="153" height="188" rx="13" fill="#1643c2"/>
      <rect x="82" y="20" width="150" height="188" rx="12" fill="#fff"/>
      <path d="M111 21v186" stroke="#bdcff9" strokeWidth="2"/>
      {[45,77,109,141,173].map(y=><path key={y} d={'M72 '+y+'h21'} strokeWidth="6"/>)}
      <path d="M132 48h75M132 60h44" strokeWidth="6"/>
      {[91,126,161].map(y=><g key={y} transform={'translate(129 '+y+')'}>
        <rect width="16" height="16" rx="4" fill="#c5f4df" strokeWidth="2"/>
        <path d="m3 6 5 6 13-16" stroke="#00755e" strokeWidth="4"/>
        <path d="M32 8h43" stroke="#95b6fa" strokeWidth="5"/>
      </g>)}
    </g>
    <g transform="translate(268 56) rotate(33)" stroke="#183572" strokeWidth="3">
      <rect x="-12" width="24" height="129" rx="6" fill="#ffbf56"/>
      <path d="M-12 15V4q0-6 6-6H6q6 0 6 6v11Z" fill="#ff917b"/>
      <path d="M-12 23h24M-3 27v95" strokeWidth="2"/>
      <path d="M-12 128h24L0 154Z" fill="#fff2d5"/><path d="M-4 145h8l-4 9Z" fill="#183572"/>
    </g>
    <path d="M36 118v24m-12-12h24m205 53v16m-8-8h16" stroke="#2056e6" strokeWidth="5"/>
  </svg>;
}

export default function StudentHome({name}) {
  const prep = usePreparation(true);
  const active = useSection('exams/attempts/',activeParams);
  const progress = useSection('exams/progress/');
  const courses = useSection('courses/learning/');
  const configs = useSection('exams/configurations/');
  const [round,setRound] = useState(null);
  const {lang,preference:pref,programs} = prep;
  const t = messages[lang] || messages.ru;
  const g = goalCopy[lang] || goalCopy.ru;
  const c = getExamCopy(lang);
  const copy = studentCopy(lang);
  const sources = [active,progress,courses,configs];
  const errors = sources.filter(s=>s.error);
  const pending = !active.data?.results?.length && (prep.pending || sources.some(s=>!s.data && !s.error));
  const plan = homePlan({preference:pref,programs,language:lang,attempts:active.data?.results || [],
    groups:progress.data?.groups || [], rows:courses.data || [], configurations:configs.data || []});
  const {program,practice,latest,exam,statsOnly} = plan;
  const goal = pref?.goal;
  const settings = '/settings?tab=preparation';
  const grants = program ? '/grants?program='+program.code+(goal?'&track='+goal.format:'') : '/grants';
  const lesson = plan.resume || plan.next;
  const attempt = plan.active;
  const topic = practice && topicTitle(practice,lang,c);
  const stats = [program?.code,goal && g[goal.format],languageName[pref?.language]].filter(Boolean).join(' · ');
  const action = {
    active: attempt && [t.active,attempt.configuration.title,attempt.deadline && copy.deadline+' · '+studyDateFormatter(lang,
      {day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}).format(new Date(attempt.deadline)),
      copy.resume,'/exams/attempts/'+attempt.id],
    exam: exam && [t.title,latest?t.again:t.start,
      [exam.total_questions+' '+t.questions,Math.round(exam.duration_seconds/60)+' '+t.minutes,exam.max_points+' '+t.points].join(' · '),
      t.exam,'/exams?configuration='+encodeURIComponent(exam.id)],
    lesson: lesson && [plan.started?t.next:t.first,lesson.lesson.title,lesson.step.title,t.read,lesson.url],
    resume: lesson && [t.path,lesson.lesson.title,lesson.step.title,t.resume,lesson.url],
    practice: practice && [copy.practice,topic,copy.pending+' '+(practice.remaining_count ?? practice.practice_count)+' '+c.of+' '+practice.practice_count,c.practice],
    grants: [program?.code,t.grants,g.statsOnly,grantsCopy(lang).nav,grants],
    setup: [copy.personal,t.setup,prep.c.hint,t.edit,settings],
    courses: [program?.code,t.path,program?.title,t.courses,'/courses'],
    result: latest && [copy.latest,latest.earned_points+' / '+plan.max,t.title,c.result,'/exams/attempts/'+latest.id+'/result'],
    check: [copy.personal,copy.failed,'',copy.exams,'/exams'],
  };
  const primary = attempt ? 'active' : active.error || prep.failed ? 'check' : plan.primary;
  const [label,title,detail,cta,url] = action[primary];
  const startPractice = () => setRound({topic:{...practice,title:topic}, key:practice.remaining_key || practice.practice_key});
  const failed = prep.failed || errors.length>0;
  const retry = () => {if (prep.failed) prep.retry(); errors.forEach(s=>s.retry());};
  const hero = <>{cta}<ArrowRight size={20}/></>;
  const programName = lang==='kk' && program?.title_kk || program?.title;
  return <div className="student-home">
    <div className="sh-intro">
      <div><h1>{t.hello}{name && ', '+name}!</h1>
        {stats && <p>{stats}</p>}
      </div>
      {!pending && !prep.failed && (goal || program) && <Link className="sh-goal" to={settings}>
        {goal ? <>{t.score} <b>{goal.total} / {goal.format==='scientific'?150:70}</b></> : g.set}<Pencil size={15}/>
      </Link>}
    </div>
    {failed && <p role="alert">{copy.failed} <button onClick={retry}>{prep.c.retry}</button></p>}
    {pending ? <p className="sh-loading" role="status">{c.load}</p> : <>
      <section className="sh-feature">
        <div>
          <span>{label}</span>
          <h2>{title}</h2>
          {detail && <p>{detail}</p>}
          {url ? <Link to={url}>{hero}</Link> : <button onClick={startPractice}>{hero}</button>}
        </div>
        <Notebook/>
      </section>
      <div className="sh-links">
        {!statsOnly && <>
          {primary!=='courses' && <Link to="/courses"><BookOpen/><span>{t.path}<small>{programName || t.courses}</small></span><ChevronRight/></Link>}
          {primary!=='exam' && primary!=='active' && <Link to="/exams"><ClipboardList/><span>{copy.exams}</span><ChevronRight/></Link>}
          {practice && primary!=='practice' && <button onClick={startPractice}><RotateCcw/><span>{copy.practice}<small>{topic}</small></span><ChevronRight/></button>}
          <Link to={grants}><GraduationCap/><span>{t.grants}</span><ChevronRight/></Link>
        </>}
        {statsOnly && <Link to={settings}><Pencil/><span>{t.browse}</span><ChevronRight/></Link>}
        {latest && primary!=='result' && <Link to={'/exams/attempts/'+latest.id+'/result'}>
          <ClipboardList/><span>{copy.latest}<small>{latest.earned_points} / {plan.max} · {languageName[plan.history.language]}</small></span><ChevronRight/>
        </Link>}
      </div>
      {plan.history?.attempts.length>1 && <details className="sh-progress">
        <summary>{t.progress}</summary><ScoreChart group={plan.history} c={c} language={lang}/>
      </details>}
    </>}
    {round && <TopicPractice key={round.key} topic={round.topic} practiceKey={round.key} c={c}
      onChecked={progress.retry} onRemaining={key=>setRound({...round,key})} onClose={()=>setRound(null)}/>}
  </div>;
}
