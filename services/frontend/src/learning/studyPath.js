export function studyPath(row, language) {
  const byLesson = new Map();
  const topics = new Map(row.topics.map(t => [t.id, new Map()]));
  for (const course of row.courses) {
    for (const lesson of course.lessons) {
      const versions = topics.get(lesson.topic);
      if (!versions || !lesson.steps?.length) continue;
      if (!versions.has(course.id)) versions.set(course.id, []);
      byLesson.set(lesson.id, lesson);
      lesson.steps.forEach((step, index) => versions.get(course.id).push({
        step, lesson, course, number: index + 1,
        viewed: course.position?.step === step.id ? course.position.viewed_at : null,
        url: '/lesson/' + lesson.id + '?step=' + step.id,
      }));
    }
  }

  // All sections of one course must be finished. Parallel translations count once.
  const completed = new Set();
  const pending = [];
  for (const [id, versions] of topics) {
    const tracks = [...versions.values()];
    if (tracks.some(steps => steps.every(s => s.step.done))) {
      completed.add(id);
      continue;
    }
    const candidates = tracks.map(steps => {
      const bookmark = steps.find(s => s.viewed);
      const target = bookmark && !bookmark.step.done ? bookmark : steps.find(s => !s.step.done);
      return {...target, viewed: bookmark?.viewed, started: !!bookmark || steps.some(s => s.step.done)};
    });
    candidates.sort((a,b) => (b.viewed || '').localeCompare(a.viewed || '') ||
      Number(b.started) - Number(a.started) ||
      Number(b.course.language === language) - Number(a.course.language === language));
    if (candidates.length) pending.push(candidates[0]);
  }
  const last = row.courses.map(c => c.position?.viewed_at).filter(Boolean).sort().at(-1);
  const resume = pending.find(s => s.viewed && s.viewed === last) || pending.find(s => s.started && !s.viewed);
  const next = pending.find(s => s !== resume);
  return {completed, byLesson, resume, next, last};
}

export function reviewLinks(groups, path) {
  const links = new Map();
  for (const group of groups) {
    for (const item of group.topics) {
      const study = item.study;
      const lesson = path.byLesson.get(study?.id);
      if (!lesson || !item.remaining_count || !lesson.steps.some(s => s.id === study.step_id)) continue;
      const previous = links.get(lesson.topic);
      if (previous && previous.frequency >= item.affected_attempts) continue;
      links.set(lesson.topic, {
        lesson, language: study.language, frequency: item.affected_attempts,
        url: '/lesson/' + lesson.id + '?step=' + study.step_id + '&exam=' + study.attempt_id,
      });
    }
  }
  return [...links.values()].sort((a,b) => b.frequency - a.frequency);
}
