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

export const goalCopy = {
  ru: {
    grantMin:'Минимум общего конкурса',
    gap:'Цель относительно минимума',
    statsOnly:'Доступна статистика грантов. Курсов и пробников по этой специальности пока нет.',
    confirm:'Проверьте цель и сохраните её в профиле.',
    currentGoal:'Сейчас в профиле',
    replace:'После сохранения прежняя разбивка по предметам будет заменена.',
    cancel:'Отменить',
    chooseLang:'Выберите язык подготовки.',
    needGoal:'Для этой специальности укажите цель и вид магистратуры с данными.',
    breakdown:'По предметам', subjectGap:'До цели по спецпредметам', subjectDone:'Цель по спецпредметам достигнута',
    tab:'Подготовка', title:'Моя цель', type:'Вид магистратуры', none:'Без цели',
    profile:'Профильная', scientific:'Научно-педагогическая', total:'Хочу набрать',
    split:'Распределить по предметам', sum:'Сумма', mismatch:'Заполните все предметы. Сумма должна совпадать с целью.',
    english:'Английский язык', readiness:'ТГО', first_subject:'Первый спецпредмет', second_subject:'Второй спецпредмет',
    ads:'Алгоритмы и структуры данных', db:'Базы данных', tracked:'До первой полной сдачи показываем результат по двум спецпредметам.',
    subjects:'Спецпредметы', current:'Последний пробник', remaining:'До цели', reached:'Цель достигнута', set:'Задать цель',
    waiting:'Здесь появится результат пробника на выбранном языке.', out:'из', target:'Цель', program:'Специальность',
  },
  kk: {
    grantMin:'Жалпы конкурстың ең төменгі балы',
    gap:'Мақсат пен минимум айырмасы',
    statsOnly:'Грант статистикасы бар. Бұл мамандық бойынша курстар мен сынақтар әзірге жоқ.',
    confirm:'Мақсатыңызды тексеріп, профильде сақтаңыз.',
    currentGoal:'Қазіргі мақсат',
    replace:'Сақтаған кезде пәндер бойынша бұрынғы балдар ауыстырылады.',
    cancel:'Бас тарту',
    chooseLang:'Дайындық тілін таңдаңыз.',
    needGoal:'Осы мамандық бойынша мақсатты және дерегі бар магистратура түрін таңдаңыз.',
    breakdown:'Пәндер бойынша', subjectGap:'Бейіндік пәндер мақсатына дейін', subjectDone:'Бейіндік пәндер мақсатына жеттіңіз',
    tab:'Дайындық', title:'Мақсатым', type:'Магистратура түрі', none:'Мақсатсыз',
    profile:'Бейіндік', scientific:'Ғылыми-педагогикалық', total:'Мақсатты балл',
    split:'Пәндерге бөлу', sum:'Қосынды', mismatch:'Барлық пәнді толтырыңыз. Қосынды мақсатты балға тең болуы керек.',
    english:'Ағылшын тілі', readiness:'Оқуға дайындығын анықтау тесті', first_subject:'Бірінші бейіндік пән', second_subject:'Екінші бейіндік пән',
    ads:'Алгоритмдер және деректер құрылымы', db:'Деректер базасы', tracked:'Алғашқы толық сынаққа дейін екі бейіндік пәннің нәтижесін көрсетеміз.',
    subjects:'Бейіндік пәндер', current:'Соңғы сынақ', remaining:'Мақсатқа дейін', reached:'Мақсатқа жеттіңіз', set:'Мақсат қою',
    waiting:'Мұнда таңдалған тілдегі сынақ нәтижесі көрсетіледі.', out:'/', target:'Мақсат', program:'Мамандық',
  },
  en: {
    grantMin:'General competition minimum',
    gap:'Target vs minimum',
    statsOnly:'Grant statistics only. Courses and exams are not available for this programme yet.',
    confirm:'Review your goal and save it to your profile.',
    currentGoal:'Current goal',
    replace:'Saving will replace your previous subject targets.',
    cancel:'Cancel',
    chooseLang:'Choose a study language.',
    needGoal:'Choose a target and a track with data for this programme.',
    breakdown:'By subject', subjectGap:'Subject points to go', subjectDone:'Subject target reached',
    tab:'Preparation', title:'My goal', type:'Master’s track', none:'No goal',
    profile:'Professional', scientific:'Research and teaching', total:'Target score',
    split:'Set subject targets', sum:'Total', mismatch:'Fill in each subject. The scores must add up to your target.',
    english:'English', readiness:'Readiness test', first_subject:'First subject', second_subject:'Second subject',
    ads:'Algorithms and data structures', db:'Databases', tracked:'Until you finish a full exam, only your two specialist subjects are shown.',
    subjects:'Specialist subjects', current:'Latest mock exam', remaining:'Points to go', reached:'Goal reached', set:'Set a goal',
    waiting:'Your mock exam result in the selected language will appear here.', out:'of', target:'Target', program:'Programme',
  },
};

export function subjectLabels(program, copy) {
  return program === 'M094' ? {...copy, first_subject:copy.ads, second_subject:copy.db} : copy;
}

export function goalLimits(format) {
  const profile = {first_subject:30, second_subject:40};
  return format === 'scientific' ? {english:50, readiness:30, ...profile} : profile;
}

export function goalProgress(preference, groups) {
  const goal = preference?.goal;
  if (!goal) return null;
  const matching = groups.filter(g => g.program_code === preference.program_code &&
    g.language === preference.language && g.attempts?.length);
  const full = goal.format === 'scientific' && matching.find(g => g.format === 'scientific' && g.max_points === 150);
  const group = full || matching.find(g => g.format === 'profile' && g.max_points === 70);
  const score = group?.attempts.at(-1)?.earned_points;
  const target = full || goal.format === 'profile' ? goal.total :
    goal.sections ? goal.sections.first_subject + goal.sections.second_subject : null;
  return {score, target, maximum:group?.max_points, sections:group?.latest_sections,
    remaining: Number.isFinite(score) && target > 0 ? Math.max(0, target-score) : null};
}
