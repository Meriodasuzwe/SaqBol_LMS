export const languageName = {kk:'Қазақша',ru:'Русский'};

export function selectExam(configs, preference, requested) {
  const explicit = configs.find(item => item.available && item.id === requested);
  if (explicit) return explicit.id;
  if (!preference) return configs.find(item => item.available)?.id || configs[0]?.id || '';
  return configs.find(item => item.available && !item.is_demo &&
    item.program?.code === preference.program_code && item.language === preference.language)?.id || '';
}

export function returningCourse(rows, courseId) {
  if (!courseId) return null;
  for (const row of rows) {
    const course = row.courses.find(item=>String(item.id)===courseId);
    if (course) return {program:row.program,subject:row.subject.code,language:course.language};
  }
  return null;
}

export function courseLanguage(row, preference, override) {
  const preferred = preference?.language;
  if (!preferred) {
    if (!override || !row.courses.some(c=>c.language===override)) return row;
    return {...row,language:override,courses:row.courses.filter(c=>c.language===override)};
  }
  const languages = new Set(row.courses.map(c=>c.language));
  const language = languages.has(override) ? override : preferred;
  const alternate = [...languages].find(code=>languageName[code] && code!==language);
  const courses = row.courses.filter(c=>c.language===language);
  return {...row, courses, language, alternate,
    missing: !courses.length && !!alternate, switched: language!==preferred};
}
