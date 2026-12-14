const ru = {
  title:'Модерация', intro:'Раскройте вопрос, сверьте ответы и отметьте нужные строки. Здесь только вопросы для пробников.',
  pending:'На проверке', approved:'Проверенные', anyTopic:'Все темы', anyLevel:'Все уровни',
  select:'Выбрать вопрос', page:'Выбрать страницу', selected:'Выбрано', clear:'Снять выбор',
  open:'Развернуть все', close:'Свернуть все', review:'К подтверждению', cancel:'Назад к списку',
  approve:'Одобрить для пробников', withdraw:'Снять с подбора', missing:'Уточните тему и уровень в редакторе',
  approval:'Проверьте выбранные вопросы. После одобрения они смогут попасть в новые пробники.',
  withdrawal:'Вопросы останутся в банке, но перестанут попадать в новые пробники. Начатые попытки не изменятся.',
  done:'Одобрено', removed:'Снято с подбора', discard:'Выбор действует на этой странице. Сбросить его и продолжить?',
  stale:'Ничего не изменено. Вопросы изменились или недоступны', invalid:'Ничего не изменено. Проверьте данные вопросов',
  unknown:'Ответ сервера не подтверждён. Обновите список и сверьте статусы перед повтором.',
  reload:'Обновить список', denied:'Недостаточно прав для модерации.', none:'По этим условиям вопросов нет.',
  status:'Статус проверки', back:'К банку вопросов', filter:'Фильтры', savedOnly:'Сначала сохраните изменения открытого вопроса.'
};
const kk = {
  title:'Модерация', intro:'Сұрақты ашып, жауаптарды тексеріңіз де, қажетті жолдарды белгілеңіз. Мұнда тек сынаққа арналған сұрақтар бар.',
  pending:'Тексерілуде', approved:'Тексерілген', anyTopic:'Барлық тақырып', anyLevel:'Барлық деңгей',
  select:'Сұрақты таңдау', page:'Осы бетті таңдау', selected:'Таңдалды', clear:'Таңдауды алып тастау',
  open:'Барлығын ашу', close:'Барлығын жабу', review:'Растауға өту', cancel:'Тізімге оралу',
  approve:'Сынаққа мақұлдау', withdraw:'Іріктеуден шығару', missing:'Редакторда тақырып пен деңгейді нақтылаңыз',
  approval:'Таңдалған сұрақтарды тексеріңіз. Мақұлданғаннан кейін олар жаңа сынақтарға кіруі мүмкін.',
  withdrawal:'Сұрақтар банкте қалады, бірақ жаңа сынақтарға кірмейді. Басталған сынақтар өзгермейді.',
  done:'Мақұлданды', removed:'Іріктеуден алынды', discard:'Таңдау тек осы бетте сақталады. Таңдауды өшіріп, жалғастырасыз ба?',
  stale:'Ештеңе өзгерген жоқ. Сұрақтар өзгерген немесе қолжетімсіз', invalid:'Ештеңе өзгерген жоқ. Сұрақ деректерін тексеріңіз',
  unknown:'Серверден растау келмеді. Қайталау алдында тізімді жаңартып, күйін тексеріңіз.',
  reload:'Тізімді жаңарту', denied:'Модерацияға рұқсат жоқ.', none:'Бұл шарттарға сәйкес сұрақтар жоқ.',
  status:'Тексеру күйі', back:'Сұрақтар банкіне оралу', filter:'Сүзгілер', savedOnly:'Алдымен ашық сұрақтың өзгерістерін сақтаңыз.'
};
const en = {
  title:'Moderation', intro:'Open a question, check its answers and select the rows to review. Only mock exam questions are listed.',
  pending:'Awaiting review', approved:'Approved', anyTopic:'All topics', anyLevel:'All levels',
  select:'Select question', page:'Select page', selected:'Selected', clear:'Clear selection',
  open:'Expand all', close:'Collapse all', review:'Review selection', cancel:'Back to list',
  approve:'Approve for exams', withdraw:'Remove from selection', missing:'Check the topic and level in the editor',
  approval:'Check the selected questions. Once approved, they can appear in new exams.',
  withdrawal:'The questions will stay in the bank but will no longer appear in new exams. Existing attempts will not change.',
  done:'Approved', removed:'Removed from selection', discard:'Selection only applies to this page. Clear it and continue?',
  stale:'No changes made. Questions changed or unavailable', invalid:'No changes made. Check the question data',
  unknown:'The server did not confirm the change. Refresh and check the statuses before retrying.',
  reload:'Refresh list', denied:'You do not have permission to review questions.', none:'No questions match these filters.',
  status:'Review status', back:'Back to question bank', filter:'Filters', savedOnly:'Save the current question before moderating.'
};
export const moderationCopy = language => language?.startsWith('kk') ? kk : language?.startsWith('en') ? en : ru;
