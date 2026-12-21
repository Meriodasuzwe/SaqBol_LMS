import json
from io import StringIO

import pytest
from django.core.management import call_command, CommandError

from courses.lesson_package import export_package
from courses.models import Category, Course, Lesson, LessonStep, ProgramSubject, Topic
from quizzes.models import Choice, Question, Quiz

pytestmark = pytest.mark.django_db


@pytest.fixture
def package(tmp_path, django_user_model):
    call_command('load_m094_catalog', stdout=StringIO())
    author = django_user_model.objects.create_user(username='author', role='teacher')
    target = django_user_model.objects.create_user(username='editor', role='admin')
    course = Course.objects.create(teacher=author, category=Category.objects.create(title='IT'),
                                   program_subject=ProgramSubject.objects.get(subject__code='ADS'),
                                   title='C++', language='ru', description='Intro', status='published')
    for i in [1, 2]:
        lesson = Lesson.objects.create(course=course, title=f'Unit {i}', order=i,
                                       topic=Topic.objects.get(code=f'ADS-0{i}'))
        LessonStep.objects.create(lesson=lesson, order=1, content='<pre>if (a)\n    a++;\n</pre>\nҚазақша')
        LessonStep.objects.create(lesson=lesson, order=2, step_type='video_url',
                                  content='https://example.org/video')
        quiz = Quiz.objects.create(lesson=lesson, title='Practice')
        question = Question.objects.create(quiz=quiz, text='Pick two', topic='Intro', explanation='Why\n  B')
        for letter in 'ABC':
            Choice.objects.create(question=question, text=letter, is_correct=letter != 'B')
        LessonStep.objects.create(lesson=lesson, order=3, step_type='quiz', scenario_data={'quiz_id': quiz.pk})
    path = tmp_path / 'course.json'
    call_command('export_lessons', '--course-id', str(course.pk), '--output', str(path))
    return course, target, path


def run(path, teacher, mode='--apply'):
    output = StringIO()
    call_command('import_lessons', str(path), '--teacher-id', str(teacher.pk), mode, stdout=output)
    return output.getvalue()


def test_roundtrip_and_repeat(package):
    course, teacher, path = package
    assert 'К добавлению: 2' in run(path, teacher, '--dry-run')
    assert Course.objects.count() == 1 and Lesson.objects.count() == 2
    assert 'Добавлено: 2' in run(path, teacher)
    copy = Course.objects.get(teacher=teacher)
    assert copy.status == 'draft'
    assert export_package(copy.pk) == export_package(course.pk)
    for lesson in copy.lessons.all():
        assert lesson.steps.get(step_type='quiz').scenario_data == {'quiz_id': lesson.quizzes.get().pk}
    assert 'Совпало: 2' in run(path, teacher)
    assert Lesson.objects.count() == 4 and Quiz.objects.count() == 4 and Choice.objects.count() == 12
    Choice.objects.filter(question__quiz__lesson__course=copy, text='A').update(is_correct=False)
    with pytest.raises(CommandError, match='конфликт'):
        run(path, teacher)
    assert not Choice.objects.filter(question__quiz__lesson__course=copy, text='A', is_correct=True).exists()


def test_append_to_draft_only(package):
    course, teacher, path = package
    data = json.loads(path.read_text(encoding='utf8'))
    first = path.with_name('one.json')
    first.write_text(json.dumps(dict(data, lessons=data['lessons'][:1])), encoding='utf8')
    run(first, teacher)
    copy = Course.objects.get(teacher=teacher)
    args = ['import_lessons', str(path), '--course-id', str(copy.pk), '--apply']
    copy.status = 'published'
    copy.save()
    with pytest.raises(CommandError, match='черновик'):
        call_command(*args)
    copy.status = 'draft'
    copy.save()
    call_command(*args)
    assert export_package(copy.pk) == export_package(course.pk)


@pytest.mark.parametrize('fault', ['topic', 'boolean', 'no_key', 'order', 'foreign_id', 'format', 'video', 'duplicate'])
def test_invalid_second_lesson_cannot_leave_partial_course(package, fault):
    _, teacher, path = package
    data = json.loads(path.read_text(encoding='utf8'))
    lesson = data['lessons'][1]
    quiz = lesson['steps'][2]['quiz']
    options = quiz['questions'][0]['choices']
    if fault == 'topic':
        lesson['topic'] = 'DB-01'
    elif fault == 'boolean':
        options[0]['is_correct'] = 'false'
    elif fault == 'no_key':
        for option in options:
            option['is_correct'] = False
    elif fault == 'order':
        lesson['order'] = 1
    elif fault == 'foreign_id':
        quiz['id'] = 999
    elif fault == 'video':
        lesson['steps'][1]['content'] = 'not a URL'
    elif fault == 'duplicate':
        lesson.update(topic='ADS-01', title='Unit 1')
    else:
        data['format'] = 'unknown'
    path.write_text(json.dumps(data), encoding='utf8')
    for mode in ['--dry-run', '--apply']:
        with pytest.raises(CommandError):
            run(path, teacher, mode)
    assert not Course.objects.filter(teacher=teacher).exists()
    assert Lesson.objects.count() == 2


def test_atomic_on_late_write_error(package, monkeypatch):
    _, teacher, path = package
    original = Lesson.objects.create

    def fail_second(**kwargs):
        if kwargs['order'] == 2:
            raise RuntimeError('late failure')
        return original(**kwargs)

    monkeypatch.setattr(Lesson.objects, 'create', fail_second)
    with pytest.raises(RuntimeError, match='late failure'):
        run(path, teacher)
    assert not Course.objects.filter(teacher=teacher).exists()
    assert Choice.objects.count() == 6


def test_export_refuses_exam_and_overwrite(package):
    course, _, path = package
    with pytest.raises(CommandError, match='Файл не записан'):
        call_command('export_lessons', '--course-id', str(course.pk), '--output', str(path))
    Quiz.objects.filter(lesson__course=course).update(mode='kt_profile')
    with pytest.raises(CommandError, match='пробники'):
        export_package(course.pk)
