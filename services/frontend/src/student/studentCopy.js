const messages = {
  ru: {
    photo: 'Изменить фото', open: 'Выбрать пробник', resume: 'Продолжить пробник',
    intro: 'Выберите формат и язык, пройдите тест и разберите свои ответы.',
    deadline: 'Завершится', exams: 'Все пробники', courses: 'Мои курсы',
    practice: 'Работа над ошибками', more: 'Ещё темы', pending: 'Осталось',
    resolved: 'Все вопросы из этой подборки решены верно в тренировке.',
    latest: 'Последний пробник', empty: 'После первого теста здесь появятся ваши результаты.',
    activity: 'Активность за год', activeDays: 'Дней с тестами', failed: 'Не удалось загрузить данные.',
    practiceHint: 'Тренировка доступна после пробника с ошибками или пропусками по темам.',
  },
  kk: {
    photo: 'Фотоны өзгерту', open: 'Сынақ тестін таңдау', resume: 'Сынақты жалғастыру',
    intro: 'Формат пен тілді таңдап, сынақтан өтіңіз де, жауаптарыңызды талдаңыз.',
    deadline: 'Аяқталу уақыты', exams: 'Барлық сынақтар', courses: 'Менің курстарым',
    practice: 'Қателермен жұмыс', more: 'Басқа тақырыптар', pending: 'Қалды',
    resolved: 'Осы топтамадағы барлық сұраққа жаттығуда дұрыс жауап бердіңіз.',
    latest: 'Соңғы сынақ', empty: 'Алғашқы тесттен кейін нәтижелеріңіз осында көрінеді.',
    activity: 'Жылдық белсенділік', activeDays: 'Тест тапсырған күндер', failed: 'Деректер жүктелмеді.',
    practiceHint: 'Сынақта қате кеткен немесе жауапсыз қалған сұрақтар болса, осы жерден жаттығуға болады.',
  },
  en: {
    photo: 'Change photo', open: 'Choose a mock exam', resume: 'Resume mock exam',
    intro: 'Choose a format and language, take a mock exam and review your answers.',
    deadline: 'Ends', exams: 'All mock exams', courses: 'My courses',
    practice: 'Review mistakes', more: 'More topics', pending: 'Remaining',
    resolved: 'You have answered every question in this set correctly in practice.',
    latest: 'Latest mock exam', empty: 'Your results will appear here after your first test.',
    activity: 'Yearly activity', activeDays: 'Days with tests', failed: 'Could not load data.',
    practiceHint: 'Practise here after you miss or skip questions in a mock exam with topic data.',
  },
};

export const studentCopy = language => messages[language?.split('-')[0]] || messages.ru;
