export const emptyFilters = {
  search:'', subject:'', language:'', usage:'', exam_topic_code:'', difficulty:'', status:''
};

export function libraryQuery(filters,page) {
  const {status,...fields} = filters;
  const query = new URLSearchParams({page:String(page)});
  for(const [key,value] of Object.entries(fields)) {
    if(value) query.set(key,value);
  }
  if(status) {
    query.set('for_exam','true');
    query.set('exam_status',status);
  }
  return '/quizzes/bank/?'+query;
}

// Counts refer to the entire accessible bank, independent of search and pagination.
// Only exam-eligible usages belong to either review queue.
export async function bankCounts(api) {
  const counts = await Promise.all(['','draft','approved'].map(async status=>{
    const {data} = await api.get(libraryQuery({status},1)+'&page_size=1');
    if (!Number.isSafeInteger(data.count) || data.count < 0) throw new Error('Invalid bank count');
    return data.count;
  }));
  return {total:counts[0],pending:counts[1],approved:counts[2]};
}

export function filterChange(filters, key, value) {
  const next = {...filters,[key]:value};
  if(key==='subject') next.exam_topic_code='';
  if(key==='usage' && value==='training') next.status='';
  if(key==='status' && value && filters.usage==='training') next.usage='';
  return next;
}

const ru = {
  library:'Все вопросы', coverage:'Наполнение по темам', shortCoverage:'По темам',
  all:'Всего', pending:'На проверке', approved:'Одобрено', status:'Статус', anyStatus:'Все статусы',
  shortSearch:'Поиск', search:'Поиск по вопросу или теме', edit:'Изменить', resume:'Продолжить', clear:'Очистить поиск',
  exams:'Для пробников', noResults:'Ничего не найдено', relax:'Измените запрос или сбросьте фильтры.',
  training:'Для тренировок', hint:'Добавьте вопрос вручную или импортируйте файл Excel.',
  reserve:'В запасе', exact:'Без запаса', deficit:'Не хватает',
  coverageHint:'Сравниваем проверенные вопросы с тем, сколько нужно на один пробник. В запасе остаются вопросы сверх этого количества.',
  complete:'Квоты закрыты — вопросов достаточно для обоих предметов.', incomplete:'На полный пробник ещё не хватает вопросов',
  needs:'Сначала дефицит, затем темы без запаса.',
  saved:'Вернуться к списку', supply:'Наполнение', ready:'Одобрен',
  summary:'Всего в банке и статус вопросов для пробников', goReview:'Открыть модерацию'
};
const kk = {
  library:'Барлық сұрақ', coverage:'Тақырыптар бойынша қор', shortCoverage:'Тақырыптар',
  all:'Барлығы', pending:'Тексерілуде', approved:'Мақұлданды', status:'Күйі', anyStatus:'Барлық күй',
  shortSearch:'Іздеу', search:'Сұрақ немесе тақырып бойынша іздеу', edit:'Өзгерту', resume:'Жалғастыру', clear:'Іздеуді тазарту',
  exams:'Сынаққа', noResults:'Ештеңе табылмады', relax:'Сұрауды өзгертіңіз немесе сүзгілерді тазалаңыз.',
  training:'Жаттығуға', hint:'Сұрақты қолмен енгізіңіз немесе Excel файлын жүктеңіз.',
  reserve:'Қосымша қор', exact:'Қосымша қор жоқ', deficit:'Жетіспейді',
  coverageHint:'Тексерілген сұрақтар санын бір сынаққа қажетті санмен салыстырамыз. Артық сұрақтар қосымша қорды құрайды.',
  complete:'Сұрақтар жеткілікті.', incomplete:'Бір сынаққа жетіспейтін сұрақтар саны',
  needs:'Алдымен сұрақтары жеткіліксіз, кейін қосымша қоры жоқ тақырыптар.',
  saved:'Тізімге оралу', supply:'Қор', ready:'Мақұлданған',
  summary:'Банктегі барлық сұрақ және сынақ сұрақтарының күйі', goReview:'Модерацияға өту'
};
const en = {
  library:'All questions', coverage:'Topic coverage', shortCoverage:'Coverage',
  all:'Total', pending:'Awaiting review', approved:'Approved', status:'Status', anyStatus:'All statuses',
  shortSearch:'Search', search:'Search questions or topics', edit:'Edit', resume:'Resume', clear:'Clear search',
  exams:'Mock exams', noResults:'No results', relax:'Change your search or reset filters.',
  training:'Training only', hint:'Create your first question or import an Excel file.',
  reserve:'In reserve', exact:'No reserve', deficit:'Missing',
  coverageHint:'Compare approved questions with the number needed for one exam. Extra questions are shown as reserves.',
  complete:'Enough questions available.', incomplete:'More questions needed for one exam',
  needs:'Shortages first, then topics without reserves.',
  saved:'Back to list', supply:'Coverage', ready:'Approved',
  summary:'Total in the bank and review status for exam questions', goReview:'Open moderation'
};

export const libraryCopy = language => language?.startsWith('kk') ? kk : language?.startsWith('en') ? en : ru;
