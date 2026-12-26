"""Portable, append-only packages for free programme courses. No user or progress data."""
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.management.base import CommandError
from django.core.validators import URLValidator
from django.db import transaction

from quizzes.models import Choice, Question, Quiz
from .models import Category, Course, Lesson, LessonStep, ProgramSubject, Topic


FORMAT = 'kazmagistr.lessons.v1'


def require(condition, path, message):
    if not condition:
        raise CommandError(f'{path}: {message}')


def fields(obj, path, names):
    require(isinstance(obj, dict), path, 'ожидается объект')
    diff = set(obj) ^ set(names.split())
    require(not diff, path, f'проверьте поля {sorted(diff)}')


def string(value, path, limit=None, blank=False):
    require(isinstance(value, str) and (blank or value.strip()) and '\x00' not in value,
            path, 'проверьте текст')
    try:
        value.encode('utf-8')
    except UnicodeEncodeError as exc:
        raise CommandError(f'{path}: недопустимый символ Unicode') from exc
    if limit:
        require(len(value) <= limit, path, f'максимум {limit} символов')


def items(values, path, ordered=False):
    require(isinstance(values, list) and values, path, 'нужен непустой список')
    previous = -1
    for i, value in enumerate(values, 1):
        label = f'{path}[{i}]'
        require(isinstance(value, dict), label, 'ожидается объект')
        if ordered:
            number = value.get('order')
            require(type(number) is int and previous < number <= 2147483647,
                    label + '.order', 'нужны возрастающие целые номера без повторов')
            previous = number
        yield value, label


def validate_quiz(quiz, path):
    fields(quiz, path, 'title description questions')
    string(quiz['title'], path + '.title', 255)
    string(quiz['description'], path + '.description', blank=True)
    for question, qp in items(quiz['questions'], path + '.questions'):
        fields(question, qp, 'text explanation topic kt_subject choices')
        string(question['text'], qp + '.text')
        string(question['topic'], qp + '.topic', 255, blank=True)
        require(question['kt_subject'] in ['', *Question.KTSubject.values], qp + '.kt_subject', 'неизвестный предмет')
        if question['explanation'] is not None:
            string(question['explanation'], qp + '.explanation', blank=True)
        options = set()
        for choice, cp in items(question['choices'], qp + '.choices'):
            fields(choice, cp, 'text is_correct')
            string(choice['text'], cp + '.text', 255)
            require(type(choice['is_correct']) is bool, cp + '.is_correct', 'нужно true или false')
            text = choice['text'].strip()
            require(text not in options, cp + '.text', 'повтор варианта')
            options.add(text)
        require(len(options) >= 2 and any(c['is_correct'] for c in question['choices']),
                qp + '.choices', 'нужны хотя бы два варианта и верный ответ')


def validate(package):
    fields(package, 'package', 'format course lessons')
    require(package['format'] == FORMAT, 'format', 'неподдерживаемая версия')
    meta = package['course']
    fields(meta, 'course', 'program subject language category title short_description description')
    for key, limit in [('program', 32), ('subject', 32), ('category', 200), ('title', 255)]:
        string(meta[key], 'course.' + key, limit)
    require(meta['language'] in ('ru', 'kk'), 'course.language', 'ожидается ru или kk')
    string(meta['description'], 'course.description', blank=True)
    if meta['short_description'] is not None:
        string(meta['short_description'], 'course.short_description', blank=True)
    seen = set()
    for lesson, lp in items(package['lessons'], 'lessons', ordered=True):
        fields(lesson, lp, 'title order topic steps')
        string(lesson['topic'], lp + '.topic', 32)
        string(lesson['title'], lp + '.title', 255)
        identity = (lesson['topic'], lesson['title'])
        require(identity not in seen, lp, 'повтор названия в одной теме')
        seen.add(identity)
        for step, sp in items(lesson['steps'], lp + '.steps', ordered=True):
            kind = step.get('type')
            require(kind in ('text', 'video_url', 'quiz'), sp + '.type', 'нужен текст, видеоссылка или тест')
            fields(step, sp, 'order title type content' + (' quiz' if kind == 'quiz' else ''))
            string(step['title'], sp + '.title', 255, blank=True)
            string(step['content'], sp + '.content', blank=kind == 'quiz')
            if kind == 'quiz':
                validate_quiz(step['quiz'], sp + '.quiz')
            elif kind == 'video_url':
                try:
                    URLValidator(schemes=['http', 'https'])(step['content'])
                except ValidationError as exc:
                    raise CommandError(f'{sp}.content: нужна ссылка HTTP(S)') from exc


def metadata(course):
    require(course.program_subject_id and course.price == 0 and not course.cover_image,
            'course', 'нужен бесплатный курс программы без файловой обложки')
    link = course.program_subject
    return dict(program=link.program.code, subject=link.subject.code, language=course.language,
                category=course.category.title, title=course.title,
                short_description=course.short_description, description=course.description)


def serialize_lesson(lesson):
    label = f'Урок {lesson.pk}'
    require(lesson.topic_id and lesson.topic.subject_id == lesson.course.program_subject.subject_id,
            label, 'проверьте тему и предмет')
    quizzes = {q.pk: q for q in lesson.quizzes.all()}
    steps = []
    for step in lesson.steps.order_by('order', 'pk'):
        path = f'{label}, шаг {step.order}'
        require(not step.file, path, 'локальные файлы не поддерживаются')
        payload = dict(title=step.title, order=step.order, type=step.step_type, content=step.content)
        if step.step_type == 'quiz':
            fields(step.scenario_data, path, 'quiz_id')
            key = step.scenario_data['quiz_id']
            require(type(key) is int and key in quizzes, path, 'чужой, отсутствующий или повторный тест')
            quiz = quizzes.pop(key)
            require(not hasattr(quiz, 'listening'), path, 'JSON-экспорт не поддерживает тесты с аудио')
            require(quiz.mode == Quiz.Mode.TRAINING and not quiz.exam_configuration_key,
                    path, 'нельзя переносить пробники')
            questions = []
            for question in quiz.questions.order_by('pk'):
                choices = list(question.choices.order_by('pk').values('text', 'is_correct'))
                questions.append(dict(text=question.text, topic=question.topic, kt_subject=question.kt_subject,
                                      explanation=question.explanation, choices=choices))
            payload['quiz'] = dict(title=quiz.title, description=quiz.description, questions=questions)
        else:
            require(step.scenario_data in (None, {}), path, 'неподдерживаемые данные сценария')
        steps.append(payload)
    require(not quizzes, label, 'есть тесты без привязки к шагу')
    return dict(title=lesson.title, order=lesson.order, topic=lesson.topic.code, steps=steps)


@transaction.atomic
def export_package(course_id):
    course = Course.objects.filter(pk=course_id).first()
    require(course, 'course', 'курс не найден')
    package = dict(format=FORMAT, course=metadata(course),
                   lessons=[serialize_lesson(lesson) for lesson in course.lessons.order_by('order', 'pk')])
    validate(package)
    return package


def create_lesson(course, topic, data):
    lesson = Lesson.objects.create(course=course, topic=topic, title=data['title'], order=data['order'])
    for step in data['steps']:
        scenario = None
        if step['type'] == 'quiz':
            spec = step['quiz']
            quiz = Quiz.objects.create(lesson=lesson, title=spec['title'], description=spec['description'],
                                       mode=Quiz.Mode.TRAINING)
            for item in spec['questions']:
                question = Question.objects.create(quiz=quiz, text=item['text'], topic=item['topic'],
                                                   kt_subject=item['kt_subject'], explanation=item['explanation'])
                Choice.objects.bulk_create([Choice(question=question, **option) for option in item['choices']])
            scenario = {'quiz_id': quiz.pk}
        LessonStep.objects.create(lesson=lesson, title=step['title'], step_type=step['type'],
                                  order=step['order'], content=step['content'], scenario_data=scenario)


@transaction.atomic
def import_package(package, *, course_id, teacher_id, apply):
    validate(package)
    meta = package['course']
    # Serialize competing imports even before the first course exists.
    links = ProgramSubject.objects.select_for_update() if apply else ProgramSubject.objects.all()
    link = links.filter(
        program__code=meta['program'], subject__code=meta['subject']).first()
    require(link, 'course.subject', 'нет связи направления и предмета в справочнике')
    topics = {t.code: t for t in Topic.objects.filter(subject=link.subject)}
    courses = Course.objects.select_for_update() if apply else Course.objects.all()
    if course_id is not None:
        course = courses.filter(pk=course_id).first()
        require(course, 'course', 'целевой курс не найден')
    else:
        teacher = get_user_model().objects.filter(pk=teacher_id, is_active=True).first()
        require(teacher and (teacher.is_superuser or teacher.role in ('admin', 'teacher')),
                'teacher', 'нужен действующий автор или администратор')
        matches = list(courses.filter(program_subject=link, language=meta['language'], teacher=teacher)[:2])
        require(len(matches) <= 1, 'course', 'несколько курсов, укажите --course-id')
        course = matches[0] if matches else None
    if course:
        require(metadata(course) == meta, 'course', 'конфликт метаданных курса')
    pending = []
    existing = []
    if course:
        existing = list(course.lessons.select_for_update() if apply else course.lessons.all())
    for data in package['lessons']:
        path = f"Урок {data['order']} ({data['topic']})"
        require(data['topic'] in topics, path, 'тема отсутствует или принадлежит другому предмету')
        same = [lesson for lesson in existing if lesson.order == data['order'] or
                (lesson.topic_id == topics[data['topic']].pk and lesson.title == data['title'])]
        if same:
            require(len(same) == 1 and serialize_lesson(same[0]) == data, path,
                    'конфликт порядка или содержимого, перезапись запрещена')
        else:
            pending.append(data)
    if course:
        require(not pending or course.status == 'draft', 'course', 'добавлять уроки можно только в черновик')
    else:
        categories = list(Category.objects.filter(title=meta['category'])[:2])
        require(len(categories) <= 1, 'course.category', 'неоднозначное название категории')
        if apply:
            category = categories[0] if categories else Category.objects.create(title=meta['category'])
            course = Course.objects.create(program_subject=link, language=meta['language'], teacher=teacher,
                                           title=meta['title'], description=meta['description'],
                                           short_description=meta['short_description'], category=category,
                                           status='draft', price=0)
    if apply:
        for data in pending:
            create_lesson(course, topics[data['topic']], data)
    return course, len(pending)
