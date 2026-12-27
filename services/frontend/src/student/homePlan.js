import {courseLanguage} from '../learning/preparation.js';
import {studyPath} from '../learning/studyPath.js';

export function homePlan({preference, programs, attempts, groups, rows, configurations, language}) {
  const program = programs.find(p=>p.code===preference?.program_code);
  const statsOnly = Boolean(program?.tracks);
  const matching = item => !preference || (item.language===preference.language &&
    (item.program_code ?? item.program?.code)===preference.program_code);
  // An open attempt remains accessible even after changing preferences.
  const active = attempts.find(a=>matching(a.configuration)) || attempts[0];
  const exam = !statsOnly && configurations.find(c=>!c.is_demo && c.available && matching(c));
  const subjects = rows.filter(r=>r.program.code==='COMMON' ||
    (!statsOnly && (!preference || r.program.code===preference.program_code)));
  const paths = subjects.map(row=>studyPath(courseLanguage(row,preference),preference?.language || language))
    .sort((a,b)=>(b.last || '').localeCompare(a.last || ''));
  const accessible = item => item && (item.course.open_study || item.course.progress!=null);
  const resume = paths.map(p=>p.resume).find(accessible);
  const next = paths.map(p=>p.next).find(accessible);
  const history = statsOnly ? [] : groups.filter(g=>matching(g) && g.attempts.length)
    .sort((a,b)=>Date.parse(b.attempts.at(-1).completed_at)-Date.parse(a.attempts.at(-1).completed_at));
  const latest = history[0]?.attempts.at(-1);
  const practice = history.flatMap(g=>g.topics)
    .filter(t=>t.practice_key && t.practice_count>0 && (t.remaining_count ?? t.practice_count)>0)
    .sort((a,b)=>b.affected_attempts-a.affected_attempts)[0];
  let primary = 'setup';
  if (active) primary = 'active';
  else if (statsOnly) primary = 'grants';
  else if (resume) primary = 'resume';
  else if (practice) primary = 'practice';
  else if (next && (latest || !exam)) primary = 'lesson';
  else if (exam) primary = 'exam';
  else if (latest) primary = 'result';
  else if (program) primary = 'courses';
  const started = paths.some(p=>p.completed.size || p.last);
  return {started,history:history[0],primary,active,program,statsOnly,exam,resume,next,practice,latest,max:history[0]?.max_points};
}
