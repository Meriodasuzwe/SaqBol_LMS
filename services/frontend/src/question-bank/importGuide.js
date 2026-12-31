import {wordCopy} from './excelCopy.js';

const ru = {
  hint:'Пример и промпт для ИИ', example:'Пример', prompt:'Промпт для ИИ',
  copy:'Скопировать', copied:'Скопировано', manual:'Выделите текст и скопируйте вручную.',
  privacy:'KazMagistr сам ничего не отправляет в ИИ. Уберите личные данные перед отправкой и сверьте результат с оригиналом.',
  wordIntro:'Если вопросы в другом формате, скопируйте промпт в свой ИИ и приложите вопросы с проверенным ключом. Выбор предмета и языка выше меняет промпт.',
  excelIntro:'Приложите к сообщению в своём ИИ скачанный шаблон, вопросы с ключом и данные о темах, уровнях и назначении.',
  shotsIntro:'Если распознавание ошиблось, можно передать один обрезанный снимок своему ИИ вместе с этим промптом.',
  shotsTitle:'Как подготовить скриншоты и разделить варианты',
  steps:[
    'Один снимок — один вопрос со всеми вариантами. Загрузите изображения или ZIP. Выделите область без меню и шапки. Для одинаковых снимков примените общую рамку.',
    'Запустите распознавание в браузере. Сверьте вопрос и варианты со снимком. Правильные ответы отметьте вручную по ключу.',
    'Если получили текст от ИИ, откройте «Оформить» и вставьте его в «Текст вопроса». Нажмите «Разделить текст из формы», проверьте разметку и выберите «Заполнить вопрос и варианты».',
  ],
  shots:'Перепиши один вопрос со снимка на исходном языке. Сохрани код, отступы и порядок. Выведи только текст вопроса без номера и от 2 до 8 вариантов с новой строки, начиная с A) и B) по порядку латинскими буквами до H). Не добавляй интерфейс, галочки, ключ, объяснение или Markdown. Если часть не видна, попроси более чёткий снимок вместо догадки.',
  shotsExample:'Какая структура работает по принципу LIFO?\nA) Стек\nB) Очередь',
  sql:'Какое ключевое слово SQL задаёт условие отбора строк?',
  word:'Подготовь .docx для импорта в KazMagistr. Если файл создать нельзя, верни обычный текст для вставки в Word. Без заголовков, Markdown, автонумерации, таблиц и объектов формул.',
  subjects:{
    first_subject:'Только алгоритмы и структуры данных.',
    second_subject:'Только базы данных.',
    m094_full:'Полный М094. Ровно 50 вопросов, 1–30 по алгоритмам, 31–50 по базам данных. Если состав не совпадает, попроси уточнение.',
  },
  defaultSubject:'Один предмет на файл. Уточни предмет, если он не указан.',
  language:{kk:'Язык вопросов — казахский.',ru:'Язык вопросов — русский.'},
  layout:'Нумеруй вручную с 1 без пропусков. Каждый элемент с нового абзаца. Формат «1. Текст вопроса», «A. Вариант», «B. Вариант», затем «Ответ: A» или «Ответ: A,C». Если есть объяснение, добавь «Объяснение: текст».',
  excel:'Заполни приложенный шаблон KazMagistr и верни .xlsx. Сохрани листы и заголовки. На листе «Вопросы» начни со строки 2, один вопрос на строку, только текст без формул. Оставь неиспользуемые ячейки пустыми.',
  columns:'Предмет «АиСД», «ТГО» или «Базы данных». Для ТГО только «Пробник», TGO-01–04, 4–5 вариантов и один ответ. Код темы и допустимый уровень сверь с листом «Справочник». Язык kk или ru. Назначение «Пробник», «Тренировка» или «Оба». В A–H пиши только тексты вариантов. В «Ответы» внеси латинские буквы через запятую без повторов, например A,C.',
  common:'До 500 вопросов и 900 КБ на файл. Сохрани исходный язык, формулировки, порядок, переносы, отступы кода и имеющиеся объяснения. В каждом вопросе 2–8 разных вариантов подряд с A до H, до 255 символов каждый. Для АиСД один верный ответ, для баз данных от одного до трёх. Используй только подтверждённый ключ, не считай галочки ответами. Если данных не хватает или есть противоречия, сначала запроси уточнения по номерам. Ничего не додумывай.',
};

const kk = {
  hint:'Мысал және ЖИ сұрауы', example:'Мысал', prompt:'ЖИ-ге арналған сұрау',
  copy:'Көшіру', copied:'Көшірілді', manual:'Мәтінді белгілеп, қолмен көшіріңіз.',
  privacy:'KazMagistr ЖИ-ге ештеңе жібермейді. Жіберер алдында жеке деректерді алып тастаңыз. Нәтижені түпнұсқамен салыстырыңыз.',
  wordIntro:'Басқа форматтағы сұрақтар мен тексерілген жауап кілтін осы сұраумен бірге ЖИ-ге беріңіз. Жоғарыда таңдалған пән мен тіл сұрауға қосылады.',
  excelIntro:'ЖИ-ге сұраумен бірге жүктеп алған үлгіні, сұрақтарды, жауап кілтін, тақырыптарды, деңгейлер мен қолдану мақсатын жіберіңіз.',
  shotsIntro:'Мәтін қате танылса, осы сұраумен бірге қиылған бір суретті ЖИ-ге беруге болады.',
  shotsTitle:'Скриншоттарды дайындау және нұсқаларды бөлу',
  steps:[
    'Әр суретте бір сұрақ пен барлық нұсқа болсын. Суреттерді немесе ZIP файлын жүктеңіз. Мәзір мен тақырып жолағын қоспай, аймақты белгілеңіз. Бірдей суреттерге ортақ жақтауды қолданыңыз.',
    'Браузерде мәтінді танып, сұрақ пен нұсқаларды суретпен салыстырыңыз. Дұрыс жауаптарды кілт бойынша қолмен белгілеңіз.',
    'ЖИ берген мәтінді «Толтыру» арқылы «Сұрақ мәтіні» өрісіне қойыңыз. «Формадағы мәтінді бөлу» батырмасын басып, нәтижені тексеріңіз де «Сұрақ пен нұсқаларды толтыру» батырмасын басыңыз.',
  ],
  shots:'Суреттегі бір сұрақты бастапқы тілде көшір. Кодты, шегіністі және ретті сақта. Тек нөмірсіз сұрақ мәтінін және 2–8 нұсқаны шығар. Әр нұсқаны жаңа жолдан латын әрпімен A), B) деп ретімен H) дейін белгіле. Интерфейс, белгілер, кілт, түсіндірме және Markdown қоспа. Оқылмаса, болжамай, анығырақ сурет сұра.',
  shotsExample:'Қай құрылым LIFO қағидасымен жұмыс істейді?\nA) Стек\nB) Кезек',
  sql:'SQL тілінде жолдарды сүзу шартын қай кілт сөз көрсетеді?',
  word:'KazMagistr үшін .docx дайында. Файл жасай алмасаң, Word-қа қоятын жай мәтін бер. Тақырып, Markdown, автоматты нөмірлеу, кесте және формула нысандарын қолданба.',
  subjects:{
    first_subject:'Тек алгоритмдер және деректер құрылымы.',
    second_subject:'Тек деректер базасы.',
    m094_full:'Толық М094. Дәл 50 сұрақ, 1–30 алгоритмдер, 31–50 деректер базасы. Саны сәйкес келмесе, нақтыла.',
  },
  defaultSubject:'Бір файлда бір пән болсын. Пән көрсетілмесе, нақтыла.',
  language:{kk:'Сұрақтар қазақ тілінде.',ru:'Сұрақтар орыс тілінде.'},
  layout:'1-ден бастап ретімен қолмен нөмірле. Әр бөлікті жаңа абзацтан баста. Үлгі «1. Сұрақ мәтіні», «A. Нұсқа», «B. Нұсқа», содан кейін «Жауап: A» немесе «Жауап: A,C». Түсіндірме берілсе, «Түсіндірме: мәтін» деп қос.',
  excel:'KazMagistr үлгісін толтырып, .xlsx файлын қайтар. Парақтар мен баған атауларын сақта. «Вопросы» парағында 2-жолдан бастап әр жолға бір сұрақты формуласыз мәтін ретінде жаз. Артық ұяшықтарды бос қалдыр.',
  columns:'Пән «АиСД», «ТГО» немесе «Базы данных». ТГО үшін тек «Пробник», TGO-01–04, 4–5 нұсқа, бір дұрыс жауап. Тақырып коды мен деңгейін «Справочник» парағымен салыстыр. Тіл kk немесе ru. Мақсаты «Пробник», «Тренировка» немесе «Оба». A–H бағандарына тек нұсқа мәтіндерін, «Ответы» бағанына латын әріптерін үтірмен қайталамай жаз, мысалы A,C.',
  common:'Бір файлда 500 сұраққа дейін, көлемі 900 КБ дейін. Түпнұсқа тілін, мәтінін, ретін, жол ауысымдарын, код шегінісін және берілген түсіндірмелерді сақта. Әр сұраққа A-дан H-қа дейін ретімен 2–8 түрлі нұсқа, әрқайсысы 255 таңбаға дейін. Алгоритмдерде бір, деректер базасында 1–3 дұрыс жауап. Тек расталған кілтті қолдан, суреттегі белгілерді жауап деп санама. Дерек жетіспесе не қайшылық болса, алдымен нөмірі бойынша нақтыла. Ойдан қоспа.',
};

const en = {
  hint:'Example and AI prompt', example:'Example', prompt:'AI prompt',
  copy:'Copy', copied:'Copied', manual:'Select the text and copy it manually.',
  privacy:'KazMagistr sends nothing to AI. Remove personal information before sharing and check the output against the original.',
  wordIntro:'Paste the prompt into your AI tool with the source questions and verified key. Your subject and language selections above update the prompt.',
  excelIntro:'Attach the downloaded template, questions, key, topics, levels and intended use to your AI message.',
  shotsIntro:'If recognition missed something, send one cropped image with this prompt to your AI tool.',
  shotsTitle:'How to prepare screenshots and split options',
  steps:[
    'Include one complete question with all options per image. Upload images or a ZIP. Crop out the menu and header. Apply a shared crop to matching layouts.',
    'Run recognition in your browser. Compare the question and options with the image. Mark correct answers manually using the key.',
    'For AI output, choose “Create question” and paste into “Question text”. Choose “Split text from form”, check the result, then “Fill question and options”.',
  ],
  shots:'Transcribe one question in the original language. Preserve code, indentation and order. Return only the unnumbered question and 2–8 options on separate lines labelled consecutively A), B) up to H). Omit UI, ticks, keys, explanations and Markdown. Request a clearer image instead of guessing if anything is illegible.',
  shotsExample:'Which structure uses LIFO?\nA) Stack\nB) Queue',
  sql:ru.sql,
  word:'Prepare a .docx for KazMagistr or plain text to paste into Word if file output is unavailable. Omit headings, Markdown, automatic numbering, tables and equation objects.',
  subjects:{
    first_subject:'Algorithms and data structures only.',
    second_subject:'Databases only.',
    m094_full:'Full M094. Exactly 50 questions, 1–30 algorithms, 31–50 databases. Ask for clarification if counts differ.',
  },
  defaultSubject:'One subject per file. Ask if unspecified.',
  language:{kk:'Questions in Kazakh.',ru:'Questions in Russian.'},
  layout:'Type consecutive numbers from 1. Use separate paragraphs like “1. Question”, “A. Option”, “B. Option”, then “Answer: A” or “Answer: A,C”. Include “Explanation: text” only when supplied.',
  excel:'Fill the attached KazMagistr template and return an .xlsx. Preserve sheets and headers. Start on row 2 of “Вопросы” with one question per row, plain text only, no formulas. Leave unused cells blank.',
  columns:'Use “АиСД”, “ТГО” or “Базы данных”. For ТГО use “Пробник”, TGO-01–04, 4–5 options and one correct answer. Check topic code and level against “Справочник”. Language kk or ru. Use “Пробник”, “Тренировка” or “Оба”. Put only option texts in A–H and unique comma-separated Latin letters in “Ответы”, e.g. A,C.',
  common:'Up to 500 questions and 900 KB per file. Preserve source language, wording, order, line breaks, code indentation and supplied explanations. Use 2–8 distinct options consecutively from A up to H, at most 255 characters each. Algorithms require one correct answer, databases one to three. Use only a verified key. Ignore ticks. If data is missing or inconsistent, ask for clarification by number first. Never invent content.',
};

export function importGuide(locale, kind, subject, language) {
  const c = locale?.startsWith('kk') ? kk : locale?.startsWith('en') ? en : ru;
  if (kind === 'shots') return {c, intro:c.shotsIntro, prompt:c.shots, sample:c.shotsExample};
  const guide = wordCopy(locale);
  if (kind === 'excel') return {
    c, intro:c.excelIntro, prompt:[c.excel,c.columns,c.common,guide.anchor,guide.imageLimits].join('\n\n'),
    sample:'Предмет · Код темы · Уровень · Язык · Назначение\n' +
      'Базы данных · DB-09 · B · ' + (c === kk ? 'kk' : 'ru') + ' · Пробник\n\n' +
      'Вопрос — ' + c.sql + '\nA — WHERE\nB — ORDER BY\nОтветы — A',
  };
  const tgo = subject === 'readiness';
  const scope = [tgo ? guide.tgo : c.subjects[subject] || c.defaultSubject,c.language[language]].filter(Boolean).join(' ');
  const example = wordCopy(language || locale);
  const sample = tgo ? example.tgoExample : subject === 'second_subject' ? example.databaseExample : example.example;
  return {c, intro:c.wordIntro, prompt:[c.word,c.layout,scope,c.common,guide.inline,guide.imageLimits].join('\n\n'),sample};
}
