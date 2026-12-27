from io import StringIO

import pytest
from django.contrib import admin
from django.core.management import call_command, CommandError
from django.db import IntegrityError, transaction
from django.db.models.deletion import ProtectedError

from courses.models import Course, Lesson, LessonStep, Program, ProgramSubject, Subject, Topic
from quizzes.exam_blueprint import TOPIC_RULES
from quizzes.models import BankQuestion, ExamAttempt, Quiz

pytestmark = pytest.mark.django_db


def load(*args):
    call_command('load_m094_catalog', *args, stdout=StringIO())


def test_preparation_is_private_explicit_and_independent_of_study(django_user_model):
    from courses.models import Enrollment, PreparationPreference, StudyPosition
    from rest_framework.test import APIClient

    load()
    client = APIClient()
    url = '/courses/preparation/'
    first, other = [django_user_model.objects.create_user(username=name, role='student')
                    for name in ('learner_one', 'learner_two')]
    payload = {'program_code': 'M094', 'language': 'kk'}
    assert client.get(url).status_code in (401, 403)
    assert client.put(url, payload, format='json').status_code in (401, 403)
    client.force_authenticate(first)
    initial = client.get(url).json()
    assert initial['preference'] is None
    assert [p['code'] for p in initial['programs']] == ['M094']
    assert client.put(url, payload, format='json').json() == payload
    Program.objects.create(code='EMPTY', title='No subjects')
    for invalid in [dict(language='en'), dict(language=None), dict(student=other.pk),
                    dict(program_code='EMPTY'), dict(program_code='UNKNOWN')]:
        assert client.put(url, {**payload, **invalid}, format='json').status_code == 400
    assert client.get(url).json()['preference'] == payload
    client.force_authenticate(other)
    assert client.get(url).json()['preference'] is None
    client.force_authenticate(first)
    payload['language'] = 'ru'
    assert client.put(url, payload, format='json').status_code == 200
    assert client.get(url).json()['preference'] == payload
    assert PreparationPreference.objects.count() == 1
    assert not Enrollment.objects.exists() and not StudyPosition.objects.exists() and not ExamAttempt.objects.exists()


def test_dry_run_does_not_persist_catalog():
    load('--dry-run')
    for model in (Program, ProgramSubject, Subject, Topic):
        assert not model.objects.exists()


def test_catalog_matches_blueprint_and_preserves_custom_translation_on_repeat():
    load()
    program = Program.objects.get(code='M094')
    assert list(program.subject_links.values_list('subject__code', flat=True)) == ['ADS', 'DB']
    assert program.title_kk and all(s.title_kk for s in program.subjects.all())
    assert list(Topic.objects.values_list('code', 'title')) == [(r['code'], r['title']) for r in TOPIC_RULES]
    topic = Topic.objects.get(code='DB-15', subject__code='DB', position=15)
    assert 'Нормализация' in topic.title
    topic.title_kk = 'Тест'
    topic.save()
    load()
    assert Topic.objects.count() == 26
    assert Topic.objects.get(pk=topic.pk).title_kk == 'Тест'
    for model in (Course, Lesson, Quiz, BankQuestion, ExamAttempt):
        assert not model.objects.exists()


def test_late_conflict_rolls_back_everything():
    subject = Subject.objects.create(code='OTHER', title='Другой предмет')
    Topic.objects.create(subject=subject, code='DB-16', title='Другая тема', position=1)
    with pytest.raises(CommandError, match='DB-16'):
        load()
    assert not Program.objects.exists()
    assert Subject.objects.get() == subject
    assert Topic.objects.get().title == 'Другая тема'


def test_shared_subject_and_unique_positions():
    load()
    db = Subject.objects.get(code='DB')
    other = Program.objects.create(code='TEST', title='Тест')
    ProgramSubject.objects.create(program=other, subject=db, position=1)
    assert db.programs.count() == 2
    assert db.topics.count() == 16
    with pytest.raises(ProtectedError):
        db.delete()
    for subject, position in [(db, 2), (Subject.objects.get(code='ADS'), 1)]:
        with pytest.raises(IntegrityError), transaction.atomic():
            ProgramSubject.objects.create(program=other, subject=subject, position=position)
    for position in (0, 1):
        with pytest.raises(IntegrityError), transaction.atomic():
            Topic.objects.create(subject=db, position=position, code='NEW', title='Тест')


def test_admin_exposes_subject_links_and_protects_existing_codes():
    for model in (Program, Subject, Topic):
        model_admin = admin.site._registry[model]
        assert 'code' not in model_admin.get_readonly_fields(None)
        assert 'code' in model_admin.get_readonly_fields(None, model())
    assert admin.site._registry[Program].inlines[0].model is ProgramSubject


def test_builder_catalog_roundtrip_and_access(django_user_model):
    from courses.models import Category
    from rest_framework.test import APIClient
    load()
    teacher = django_user_model.objects.create_user(username='author', role='teacher')
    student = django_user_model.objects.create_user(username='learner', role='student')
    client = APIClient()
    client.force_authenticate(teacher)
    catalog = client.get('/courses/study-catalog/').json()
    ads, db = catalog
    assert [len(row['topics']) for row in catalog] == [10, 16]
    topic = db['topics'][14]['id']
    fields = dict(title='Test', category=Category.objects.create(title='IT').pk, description='Test')
    assert client.post('/courses/', dict(fields, program_subject=db['id']), format='json').status_code == 400
    course = client.post('/courses/', dict(fields, program_subject=db['id'], language='kk'), format='json')
    assert course.status_code == 201
    url = f"/courses/{course.data['id']}/"
    assert client.post(url+'lessons/', dict(title='Test', topic=ads['topics'][0]['id']), format='json').status_code == 400
    lesson = client.post(url+'lessons/', dict(title='Test', topic=topic), format='json')
    assert lesson.status_code == 201
    detail = f"/courses/lessons/{lesson.data['id']}/"
    assert client.patch(detail, {'course': 9999}, format='json').status_code == 400
    assert client.patch(url, {'program_subject': ads['id']}, format='json').status_code == 400
    saved = client.get(url).json()
    assert saved['lessons'][0]['topic'] == topic and saved['program_subject'] == db['id']
    assert saved['language'] == 'kk'
    client.force_authenticate(student)
    assert client.get('/courses/study-catalog/').status_code == 403
    assert client.patch(detail, {'topic': None}, format='json').status_code == 403
    client.force_authenticate(teacher)
    assert client.patch(detail, {'topic': None}, format='json').status_code == 200
    assert client.patch(url, {'program_subject': ads['id']}, format='multipart').status_code == 200
    assert client.patch(detail, {'topic': topic}, format='json').status_code == 400
    assert client.patch(detail, {'topic': ads['topics'][0]['id']}, format='json').status_code == 200
    old = client.post('/courses/', fields, format='json')
    assert old.status_code == 201 and old.data['program_subject'] is None


def test_learning_outline_only_exposes_published_materials_and_own_progress(django_user_model):
    from courses.models import Category, Enrollment, LessonStep, StepProgress
    from rest_framework.test import APIClient
    load()
    client = APIClient()
    url = '/courses/learning/'
    assert client.get(url).status_code in (401, 403)
    teacher = django_user_model.objects.create_user(username='author', role='teacher')
    student = django_user_model.objects.create_user(username='learner', role='student')
    client.force_authenticate(student)
    link = ProgramSubject.objects.get(subject__code='DB')
    fields = dict(teacher=teacher, category=Category.objects.create(title='IT'), language='kk')
    course = Course.objects.create(**fields, title='SQL', program_subject=link, status='published')
    Course.objects.create(**fields, title='Draft', program_subject=link)
    Course.objects.create(**fields, title='Legacy', status='published')
    topic = Topic.objects.get(code='DB-15')
    lesson = Lesson.objects.create(course=course, topic=topic, title='Forms')
    Lesson.objects.create(course=course, topic=topic, title='Empty')
    step = LessonStep.objects.create(lesson=lesson, content='private text')
    ads, db = client.get(url).json()
    assert not ads['courses'] and len(db['topics']) == 16
    assert db['courses'] == [dict(id=course.pk, title='SQL', language='kk', progress=None, open_study=True,
                                  lessons=[dict(id=lesson.pk, title='Forms', topic=topic.pk,
                                                steps=[dict(id=step.pk, title=step.title, done=False)])])]
    position = f'/courses/steps/{step.pk}/position/'
    for _ in range(2):
        assert client.put(position).status_code == 204
    assert client.get(url).json()[1]['courses'][0]['position']['step'] == step.pk
    assert not Enrollment.objects.filter(student=student).exists()
    assert not StepProgress.objects.filter(student=student).exists()
    client.force_authenticate(teacher)
    assert 'position' not in client.get(url).json()[1]['courses'][0]
    client.force_authenticate(student)
    Course.objects.filter(pk=course.pk).update(price=5)
    assert client.put(position).status_code == 403
    locked = client.get(url).json()[1]['courses'][0]
    assert 'position' not in locked and 'steps' not in locked['lessons'][0]
    Course.objects.filter(pk=course.pk).update(status='draft')
    assert client.put(position).status_code == 404
    Course.objects.filter(pk=course.pk).update(status='published', price=0)
    Enrollment.objects.create(student=student, course=course)
    StepProgress.objects.create(student=student, step=step, is_completed=True)
    # One completed topic out of sixteen, even when the rest are not published.
    assert client.get(url).json()[1]['courses'][0]['progress'] == 6
    client.force_authenticate(teacher)
    assert client.get(url).json()[1]['courses'][0]['progress'] is None


def test_free_programme_topic_access_completion_and_admin_edit(django_user_model):
    from courses.models import Category, Certificate, Enrollment, LessonStep
    from quizzes.models import Quiz, Question, Choice, Result
    from rest_framework.test import APIClient
    load()
    client = APIClient()
    admin = django_user_model.objects.create_user(username='editor', role='admin')
    teacher = django_user_model.objects.create_user(username='author', role='teacher')
    student = django_user_model.objects.create_user(username='reader', role='student')
    course = Course.objects.create(teacher=teacher, category=Category.objects.create(title='IT'),
                                   program_subject=ProgramSubject.objects.get(subject__code='ADS'),
                                   title='Algorithms', language='ru', status='published')
    lesson = Lesson.objects.create(course=course, topic=Topic.objects.get(code='ADS-01'), title='Basics')
    step = LessonStep.objects.create(lesson=lesson, content='Text')
    quiz = Quiz.objects.create(lesson=lesson, title='Training')
    question = Question.objects.create(quiz=quiz, text='Q', explanation='Reason')
    Choice.objects.create(question=question, text='A', is_correct=True)
    final = LessonStep.objects.create(lesson=lesson, step_type='quiz', scenario_data={'quiz_id': quiz.pk})
    url = f'/courses/lessons/{lesson.pk}/'
    edit = f'/courses/steps/{step.pk}/'
    assert client.get(url).status_code in (401, 403)
    client.force_authenticate(student)
    for status, price in [('draft', 0), ('archived', 0), ('published', 10)]:
        Course.objects.filter(pk=course.pk).update(status=status, price=price)
        assert client.get(url).status_code == 403
        assert client.post(edit + 'complete/').status_code == 403
    Course.objects.filter(pk=course.pk).update(status='published', price=0)
    assert client.get(url).status_code == 200
    assert client.patch(edit, {'content': 'no'}).status_code == 403
    assert not Enrollment.objects.filter(course=course).exists()
    for _ in range(2):
        assert client.post(edit + 'complete/').status_code == 200
    assert Enrollment.objects.filter(course=course, student=student).count() == 1
    finish = f'/courses/steps/{final.pk}/complete/'
    Result.objects.create(student=student, quiz=Quiz.objects.create(lesson=lesson, title='Other'), score=100)
    assert client.post(finish).status_code == 400
    Result.objects.create(student=student, quiz=quiz, score=70)
    assert client.post(finish).data['just_completed'] is False
    assert client.get(f'/courses/{course.pk}/').data['progress'] == 10
    outline = client.get('/courses/learning/').json()[0]['courses'][0]['lessons'][0]
    assert [s['done'] for s in outline['steps']] == [True, True]
    assert not Certificate.objects.filter(course=course).exists()
    client.force_authenticate(admin)
    version = client.get(edit).data['edit_version']
    assert client.patch(edit, {'expected_version': version, 'content': 'Updated'}, format='json').status_code == 200
    assert client.get(edit).data['content'] == 'Updated'
    read = f'/quizzes/lesson/{lesson.pk}/'
    assert b'"is_correct"' not in client.get(read).content
    editor = client.get(read + '?edit=1').data[0]['questions'][0]
    assert editor['explanation'] == 'Reason' and editor['choices'][0]['is_correct']


def test_personal_goals_are_optional_private_and_bounded(django_user_model):
    from rest_framework.test import APIClient

    load()
    client = APIClient()
    student = django_user_model.objects.create_user(username='goal_owner')
    client.force_authenticate(student)
    url = '/courses/preparation/'
    base = {'program_code': 'M094', 'language': 'ru'}
    sections = {'english': 40, 'readiness': 25, 'first_subject': 25, 'second_subject': 30}
    goal = {'format': 'scientific', 'total': 120, 'sections': sections}

    def put(value):
        return client.put(url, {**base, 'goal': value}, format='json')

    for mode, maximum in [('profile', 70), ('scientific', 150)]:
        assert put({'format': mode, 'total': maximum}).status_code == 200
        for bad in [0, -1, True, 2.5, maximum + 1, '10']:
            assert put({'format': mode, 'total': bad}).status_code == 400
    assert put(goal).json()['goal'] == goal
    for invalid in [[], {}, dict(goal, total=119), dict(goal, format='other'),
                    dict(goal, sections=dict(sections, english=51, readiness=14)),
                    dict(goal, sections=dict(sections, first_subject=31, second_subject=24)),
                    dict(goal, sections={}), dict(goal, student=2)]:
        assert put(invalid).status_code == 400
    assert client.put(url, dict(base, language='kk'), format='json').json()['goal'] == goal
    client.force_authenticate(django_user_model.objects.create_user(username='goal_other'))
    assert client.get(url).json()['preference'] is None
    client.force_authenticate(student)
    assert client.get(url).json()['preference']['goal'] == goal
    assert put(None).json() == base
    assert client.get(url).json()['preference'] == base


def test_catalog_has_kazakh_fallback_for_all_m094_topics():
    from courses.views import StudyCatalogView
    from quizzes.bank_topics import TOPICS_KK

    load()
    assert set(TOPICS_KK) == {rule['code'] for rule in TOPIC_RULES}
    Topic.objects.filter(code='ADS-01').update(title_kk='Арнайы атау')
    titles = {topic['code']: topic['title_kk'] for row in StudyCatalogView.catalog() for topic in row['topics']}
    assert titles == {**TOPICS_KK, 'ADS-01': 'Арнайы атау'}


def cover_file(fmt):
    from io import BytesIO
    from django.core.files.uploadedfile import SimpleUploadedFile
    from PIL import Image

    data = BytesIO()
    metadata = Image.Exif()
    metadata[315] = 'synthetic author'
    metadata[274] = 6
    Image.new('RGB', (80, 40), 'red').save(data, fmt, exif=metadata)
    if fmt != 'GIF':
        assert Image.open(data).getexif()[315] == 'synthetic author'
    return SimpleUploadedFile('personal.' + fmt.lower(), data.getvalue(), 'image/' + fmt.lower())


@pytest.mark.parametrize('fmt', ['PNG', 'JPEG', 'WEBP'])
def test_course_cover_private_metadata(fmt, settings, tmp_path, django_user_model):
    from PIL import Image
    from rest_framework.test import APIClient
    from courses.models import Category

    settings.MEDIA_ROOT = tmp_path
    teacher = django_user_model.objects.create_user(username='cover_teacher', role='teacher')
    course = Course.objects.create(teacher=teacher, category=Category.objects.create(title='IT'),
                                   title='Algorithms', status='published')
    client = APIClient()
    client.force_authenticate(teacher)
    url = f'/courses/{course.pk}/'
    response = client.patch(url, {'cover_image': cover_file(fmt)}, format='multipart')
    assert response.status_code == 200, response.data
    course.refresh_from_db()
    with course.cover_image.open() as stored, Image.open(stored) as image:
        assert not image.getexif()
        assert image.size == (40, 80)
        assert image.format == 'WEBP'
    assert 'personal' not in course.cover_image.name
    previous = course.cover_image.name
    assert client.patch(url, {'cover_image': cover_file('GIF')}, format='multipart').status_code == 400
    course.refresh_from_db()
    assert course.cover_image.name == previous
    assert client.patch(url, {'cover_image': None}, format='json').status_code == 200
    course.refresh_from_db()
    assert not course.cover_image


def test_course_cover_admin_form():
    from django.forms import modelform_factory
    from PIL import Image

    form_class = modelform_factory(Course, form=admin.site._registry[Course].form, fields=['cover_image'])
    form = form_class(data={}, files={'cover_image': cover_file('JPEG')})
    assert form.is_valid(), form.errors
    with Image.open(form.cleaned_data['cover_image']) as image:
        assert not image.getexif()
        assert image.size == (40, 80)
    existing = Course(cover_image='course_covers/existing.png')
    unchanged = form_class(data={}, instance=existing)
    assert unchanged.is_valid()
    assert unchanged.cleaned_data['cover_image'].name == existing.cover_image.name


def test_shared_courses_in_library_not_preparation_programmes(django_user_model):
    from rest_framework.test import APIClient
    from courses.models import Category

    load()
    call_command('load_common_subjects', '--dry-run')
    assert not Program.objects.filter(code='COMMON').exists()
    for _ in range(2):
        call_command('load_common_subjects')
    client = APIClient()
    teacher = django_user_model.objects.create_user(username='shared_author', role='teacher')
    learner = django_user_model.objects.create_user(username='shared_learner', role='student')
    client.force_authenticate(teacher)
    rows = client.get('/courses/study-catalog/').json()
    common = [r for r in rows if r['program']['code'] == 'COMMON']
    assert [r['subject']['code'] for r in common] == ['TGO', 'ENGLISH']
    assert not Course.objects.exists()
    data = dict(title='Listening', description='Example', program_subject=common[1]['id'])
    assert client.post('/courses/', data, format='json').status_code == 400
    data['language'] = 'kk'
    created = client.post('/courses/', data, format='json')
    assert created.status_code == 201
    assert created.json()['study_subject']['title_kk'] == 'Ағылшын тілі'
    client.force_authenticate(learner)
    assert client.post('/courses/', data, format='json').status_code == 400
    assert client.get('/courses/').json() == []
    Course.objects.filter(pk=created.json()['id']).update(status='published')
    assert client.get('/courses/').json()[0]['study_subject']['code'] == 'ENGLISH'
    assert Category.objects.count() == 1
    assert {r['program']['code'] for r in client.get('/courses/learning/').json()} == {'M094'}
    course = Course.objects.get(pk=created.json()['id'])
    topic = Topic.objects.create(code='EN-LISTEN', title='Listening', position=1,
                                 subject=course.program_subject.subject)
    lesson = Lesson.objects.create(course=course, topic=topic, title='First recording', order=1)
    LessonStep.objects.create(lesson=lesson, order=1, step_type='text', title='Intro', content='Start here')
    shared, = [r for r in client.get('/courses/learning/').json() if r['program']['code']=='COMMON']
    assert shared['courses'][0]['lessons'][0]['id'] == lesson.pk
    assert [p['code'] for p in client.get('/courses/preparation/').json()['programs']] == ['M094']
    assert client.put('/courses/preparation/', dict(program_code='COMMON', language='kk'),
                      format='json').status_code == 400


def test_shared_subject_conflict_does_not_overwrite_existing_material():
    Subject.objects.create(code='ENGLISH', title='Existing')
    with pytest.raises(CommandError):
        call_command('load_common_subjects')
    assert not Program.objects.filter(code='COMMON').exists()
    assert list(Subject.objects.values_list('title', flat=True)) == ['Existing']
