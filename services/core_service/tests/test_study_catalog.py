from io import StringIO

import pytest
from django.contrib import admin
from django.core.management import call_command, CommandError
from django.db import IntegrityError, transaction
from django.db.models.deletion import ProtectedError

from courses.models import Course, Lesson, Program, ProgramSubject, Subject, Topic
from quizzes.exam_blueprint import TOPIC_RULES
from quizzes.models import BankQuestion, ExamAttempt, Quiz

pytestmark = pytest.mark.django_db


def load(*args):
    call_command('load_m094_catalog', *args, stdout=StringIO())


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
