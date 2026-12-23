"""Real lifecycle against a synthetic classified bank, no working database."""
from copy import deepcopy
from collections import Counter
from datetime import timedelta
from random import Random
from unittest.mock import patch
from uuid import uuid4
import pytest
from django.contrib.auth import get_user_model
from django.db import connection
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APIClient
from quizzes.exam_blueprint import VERSION, TOPIC_RULES
from quizzes.exam_bank_selection import select_profile_content
from quizzes.models import BankQuestion, ExamAttempt, Quiz, Result

pytestmark=pytest.mark.django_db
CONFIG='m094_profile_kk_v1'
START='/exams/attempts/'

@pytest.fixture
def graph(settings):
    assert connection.vendor=='sqlite' and 'memory' in str(connection.settings_dict['NAME'])
    settings.EXAM_SOURCE_MODES={CONFIG:'question_bank'}
    users=get_user_model()
    teacher=users.objects.create_user(username='synthetic_bank_start_author',role='teacher')
    student=users.objects.create_user(username='synthetic_bank_start_student',role='student')
    other=users.objects.create_user(username='synthetic_bank_start_other',role='student')
    rows=[]
    for rule in TOPIC_RULES:
        for level,count in rule['quotas'].items():
            for index in range(count+2):
                keys=1 if rule['subject']=='first_subject' else 1+index%3
                rows.append(BankQuestion(owner=teacher,subject=rule['subject'],topic=rule['title'],
                    exam_topic_code=rule['code'],difficulty=level,language='kk',usage='exam',exam_status='approved',
                    text=f'Artificial {rule["code"]}/{level}/{index}\nSELECT 1;',explanation='  Artificial explanation\n',
                    choices=[{'id':str(uuid4()),'text':f'Artificial option {n}\n','is_correct':n<keys} for n in range(6)]))
    BankQuestion.objects.bulk_create(rows)
    client=APIClient(); client.force_authenticate(student)
    return client,teacher,student,other

def start(client, key=None):
    return client.post(START,{'configuration_id':CONFIG,'request_id':str(key or uuid4())},format='json')


def draw(client):
    # Identical entropy at every start makes accidental repeats reproducible.
    with patch('quizzes.exam_bank_selection.SystemRandom', return_value=Random(42)):
        response = start(client)
    assert response.status_code == 201, response.content
    snapshot = ExamAttempt.objects.get(pk=response.data['id']).content_snapshot
    ids = {q['source_bank_id'] for q in snapshot['questions']}
    assert len(ids) == len(snapshot['questions']) == 50
    assert Counter((q['exam_topic_code'], q['difficulty']) for q in snapshot['questions']) == {
        (rule['code'], level): count for rule in TOPIC_RULES for level, count in rule['quotas'].items()
    }
    return ids


def test_new_starts_rotate_unseen_then_oldest_within_each_quota(graph):
    client, _, _, _ = graph
    # Every cell has quota + 2 candidates, enough for two disjoint exams.
    first = draw(client)
    second = draw(client)
    assert len(first & second) == 0
    third = draw(client)
    assert not second & third
    assert first | second | third == set(BankQuestion.objects.values_list('pk', flat=True))
    singles = set(BankQuestion.objects.filter(exam_topic_code='DB-01').values_list('pk', flat=True))
    fourth = draw(client)
    assert fourth & singles == first & singles


def test_minimum_pool_repeats_only_necessary_items_and_prioritizes_additions(graph):
    client, _, _, _ = graph
    first = draw(client)
    BankQuestion.objects.exclude(pk__in=first).update(exam_status='draft')
    assert draw(client) == first
    extra = BankQuestion.objects.filter(exam_topic_code='DB-02', exam_status='draft').last()
    extra.exam_status = 'approved'
    extra.save(update_fields=['exam_status'])
    third = draw(client)
    assert extra.pk in third and len(first & third) == 49
    # With two seats for three candidates, the one omitted last time must return.
    fourth = draw(client)
    assert first - third <= fourth and len(third & fourth) == 49


def test_completed_history_is_personal_and_scoped_to_bank_configuration(graph):
    client, _, student, other = graph
    first = draw(client)
    attempt = ExamAttempt.objects.get(student=student)
    finished = client.post(START + str(attempt.pk) + '/finish/', {
        'request_id': str(uuid4()), 'revision': 0, 'answers': [],
    }, format='json')
    assert finished.status_code == 200, finished.content
    client.force_authenticate(other)
    assert draw(client) == first
    client.force_authenticate(student)
    assert not draw(client) & first


@pytest.mark.parametrize('change', [
    {'configuration_key': 'm094_profile_ru_v1'},
    {'configuration_snapshot': {'content_source': 'legacy_quiz'}},
])
def test_unrelated_attempt_does_not_affect_selection(graph, change):
    client, _, student, _ = graph
    first = draw(client)
    ExamAttempt.objects.filter(student=student).update(**change)
    assert draw(client) == first

def assert_redacted(value):
    if isinstance(value,dict):
        assert not {'difficulty','exam_topic_code','source_bank_id','source_revision','correct_choice_ids','explanation','is_correct'} & value.keys()
        for item in value.values(): assert_redacted(item)
    elif isinstance(value,list):
        for item in value: assert_redacted(item)

def test_start_freezes_exact_quotas_and_hides_editorial_fields(graph):
    client,teacher,student,other=graph
    response=start(client)
    assert response.status_code==201,response.content
    data=response.json(); assert_redacted(data)
    attempt=ExamAttempt.objects.get(pk=data['id'])
    assert attempt.source_quiz_id is None and not Quiz.objects.exists()
    assert attempt.configuration_snapshot['content_source']=='question_bank'
    assert attempt.configuration_snapshot['blueprint_version']==VERSION
    snap=attempt.content_snapshot
    assert len(snap['questions'])==50
    assert len({q['source_bank_id'] for q in snap['questions']})==50
    assert Counter((q['exam_topic_code'],q['difficulty']) for q in snap['questions'])=={(r['code'],level):count for r in TOPIC_RULES for level,count in r['quotas'].items()}
    assert (attempt.deadline-attempt.started_at).total_seconds()==6000
    assert attempt.configuration_snapshot['max_points']==70


def test_listing_checks_readiness_without_sampling_or_writes(graph):
    client,teacher,student,other=graph
    with patch('quizzes.exam_bank_selection.select_profile_content',wraps=select_profile_content) as selected:
        data=client.get('/exams/configurations/').json()
        row=next(c for c in data if c['id']==CONFIG)
        assert row['available'] is True and row['content_source']=='question_bank'
        assert selected.call_count==0
    assert not ExamAttempt.objects.exists() and not Result.objects.exists()


def test_same_start_and_reload_keep_snapshot_after_bank_and_configuration_change(graph,settings):
    client,teacher,student,other=graph
    key=uuid4()
    with patch('quizzes.exam_bank_selection.select_profile_content',wraps=select_profile_content) as selected:
        first=start(client,key); assert first.status_code==201,first.content
        saved=ExamAttempt.objects.get(pk=first.json()['id']); snapshot=deepcopy(saved.content_snapshot)
        BankQuestion.objects.all().delete()
        settings.EXAM_SOURCE_MODES={CONFIG:'invalid_mode'}
        retry=start(client,key); assert retry.status_code==200,retry.content
        assert retry.json()['id']==str(saved.pk)
        read=client.get(START+str(saved.pk)+'/'); assert read.status_code==200
        assert first.json()['sections']==retry.json()['sections']==read.json()['sections']
        assert retry.json()['deadline']==first.json()['deadline']
        assert selected.call_count==1
    saved.refresh_from_db(); assert saved.content_snapshot==snapshot and ExamAttempt.objects.count()==1


def test_new_start_uses_current_pool_and_keeps_old_attempt(graph):
    client,teacher,student,other=graph
    first=start(client); assert first.status_code==201,first.content
    saved=ExamAttempt.objects.get(pk=first.json()['id']); frozen=deepcopy(saved.content_snapshot)
    ids={q['source_bank_id'] for q in frozen['questions']}
    BankQuestion.objects.filter(pk__in=ids).update(exam_status='draft')
    second=start(client); assert second.status_code==201,second.content
    new=ExamAttempt.objects.get(pk=second.json()['id'])
    assert new.pk!=saved.pk
    assert not ids & {q['source_bank_id'] for q in new.content_snapshot['questions']}
    saved.refresh_from_db(); assert saved.content_snapshot==frozen and ExamAttempt.objects.count()==2


PROGRESS = '/exams/progress/'
PRACTICE = '/exams/practice/'


def test_result_links_open_theory_and_practises_only_this_attempt(graph):
    from django.core.management import call_command
    from courses.models import Category, Course, Lesson, LessonStep, ProgramSubject, Topic

    client, teacher, student, other = graph
    call_command('load_m094_catalog')
    category = Category.objects.create(title='M094')
    subject = ProgramSubject.objects.get(subject__code='ADS')
    topic = Topic.objects.get(code='ADS-01')

    def create(language):
        course = Course.objects.create(category=category, teacher=teacher, program_subject=subject,
                                       language=language, title='Course', status='published')
        lesson = Lesson.objects.create(course=course, title='Different title', topic=topic, order=1)
        LessonStep.objects.create(lesson=lesson, step_type='quiz', order=1)
        return lesson

    ru, kk = create('ru'), create('kk')
    step = LessonStep.objects.create(lesson=ru, order=2, step_type='text', content='Theory')
    url = START + str(start(client).json()['id']) + '/'
    assert client.get(url + 'result/').status_code == 409
    client.post(url + 'finish/', {'request_id': str(uuid4()), 'revision': 0, 'answers': []}, format='json')
    def linked():
        topics = client.get(url + 'result/').json()['topics_to_review']
        return [t for t in topics if 'lesson' in t]

    row, = linked()
    assert row['lesson'] == {'id': ru.pk, 'step_id': step.pk, 'language': 'ru'}
    history = client.get('/exams/progress/').json()['groups'][0]['topics']
    assert [t['study'] for t in history if 'study' in t] == [
        dict(**row['lesson'], attempt_id=str(ExamAttempt.objects.get().pk))]
    assert_redacted(row)
    assert client.get(f'/courses/lessons/{ru.pk}/').status_code == 200
    body = {'practice_key': row['practice_key']}
    questions = client.post(PRACTICE, body, format='json').json()['questions']
    assert len(questions) == row['remaining_count'] == 3
    assert all('ADS-01/' in q['text'] for q in questions)
    client.force_authenticate(other)
    assert client.post(PRACTICE, body, format='json').status_code == 404
    client.force_authenticate(student)
    LessonStep.objects.create(lesson=kk, order=2, step_type='text', content='Theory')
    assert linked()[0]['lesson']['id'] == kk.pk
    Course.objects.filter(pk=kk.course_id).update(status='draft')
    assert linked()[0]['lesson']['id'] == ru.pk
    Course.objects.filter(pk=ru.course_id).update(price=10)
    assert linked() == []



def test_practice_from_progress_is_private_frozen_and_independent_of_exam_scores(graph):
    client, _, student, other = graph
    # Exact quotas force the same bank items to recur with different local IDs.
    pool = draw(client)
    BankQuestion.objects.exclude(pk__in=pool).update(exam_status='draft')
    latest = {}
    for attempt_id in [ExamAttempt.objects.get().pk, start(client).json()['id']]:
        answers = []
        for q in ExamAttempt.objects.get(pk=attempt_id).content_snapshot['questions']:
            selected = q['correct_choice_ids']
            if q['exam_topic_code'] == 'DB-01':
                selected = selected[:-1] if len(selected) > 1 else selected + [q['choices'][-1]['id']]
                latest['partial'] = q
            if q['exam_topic_code'] == 'ADS-01' and 'wrong' not in latest:
                latest['wrong'] = q
            if 'wrong' in latest and q['source_bank_id'] == latest['wrong']['source_bank_id']:
                selected = [q['choices'][-1]['id']]
            if q['exam_topic_code'] == 'DB-03':
                latest['skipped'] = q
                continue
            answers.append({'question_id': q['id'], 'choice_ids': selected})
        finished = client.post(START + str(attempt_id) + '/finish/', {
            'request_id': str(uuid4()), 'revision': 0, 'answers': answers,
        }, format='json')
        assert finished.status_code == 200

    before = client.get(PROGRESS).json()
    topics = before['groups'][0]['topics']
    assert len(topics) == 3
    BankQuestion.objects.all().delete()
    for kind, q in latest.items():
        topic = next(t for t in topics if t['title'] == q['topic'])
        assert topic['practice_count'] == 1 and topic['attempts'] == 2
        body = {'practice_key': topic['practice_key']}
        response = client.post(PRACTICE, body, format='json')
        assert response.status_code == 200, response.content
        assert_redacted(response.json())
        question, = response.json()['questions']
        assert question['text'] == q['text']
        assert question['response_type'] == ('single' if kind == 'wrong' else 'multiple')
        assert [c['text'] for c in question['choices']] == [c['text'] for c in q['choices']]
        right = [c['id'] for c, original in zip(question['choices'], q['choices'])
                 if original['id'] in q['correct_choice_ids']]
        def check(ids):
            return client.post(PRACTICE + 'check/', {**body, 'answers': [
                {'question_id': question['id'], 'choice_ids': ids}]}, format='json')
        correct = check(right[::-1]).json()
        assert correct['correct_count'] == 1 and correct['score'] == 100
        assert correct['questions'][0]['explanation'] == q['explanation']
        assert correct['questions'][0]['correct_choice_ids'] == right
        assert check([]).json()['score'] == 0
        assert check(right + right).status_code == 400
        assert check([123456]).status_code == 400
        if kind == 'wrong':
            assert check([1, 2]).status_code == 400
        else:
            assert check(right[:-1] if len(right) > 1 else right + [question['choices'][-1]['id']]).json()['score'] == 0
    after = client.get(PROGRESS).json()
    for topic in topics:
        assert topic['remaining_count'] == 1
        topic['remaining_count'] = 0
    assert after == before  # Only the practice counter changed.
    assert ExamAttempt.objects.count() == Result.objects.count() == 2
    assert client.post(PRACTICE, {'practice_key': body['practice_key'] + 'x'}, format='json').status_code == 400
    client.force_authenticate(other)
    assert client.post(PRACTICE, body, format='json').status_code == 404
    assert check(right).status_code == 404
    assert APIClient().post(PRACTICE, body, format='json').status_code in (401, 403)


def test_practice_skips_stay_in_denominator_and_question_ids_do_not_collide(graph):
    client, *_ = graph
    for _ in range(2):
        ident = start(client).json()['id']
        client.post(START + ident + '/finish/', {'request_id':str(uuid4()), 'revision':0, 'answers':[]}, format='json')
    topic = next(t for t in client.get(PROGRESS).json()['groups'][0]['topics'] if t['section_id']=='first_subject')
    body = {'practice_key': topic['practice_key']}
    questions = client.post(PRACTICE, body, format='json').json()['questions']
    assert len(questions) == len({q['id'] for q in questions}) == 6
    answer = {'question_id':questions[0]['id'], 'choice_ids':[questions[0]['choices'][0]['id']]}
    def check(answers):
        return client.post(PRACTICE + 'check/', {**body, 'answers': answers}, format='json')
    assert check([answer]).json()['score'] == 16
    assert check([]).json()['correct_count'] == 0
    assert check([answer, answer]).status_code == 400
    assert check([{**answer, 'choice_ids':[questions[1]['choices'][0]['id']]}]).status_code == 400
    assert check([{**answer, 'question_id':999}]).status_code == 400


def test_practice_saves_only_corrected_items_and_new_exam_misses_return(graph):
    client, _, student, other = graph
    pool = draw(client)
    BankQuestion.objects.exclude(pk__in=pool).update(exam_status='draft')

    def finish_empty(attempt_id):
        response = client.post(START + str(attempt_id) + '/finish/', {
            'request_id': str(uuid4()), 'revision': 0, 'answers': [],
        }, format='json')
        assert response.status_code == 200

    def topic():
        topics = client.get(PROGRESS).json()['groups'][0]['topics']
        return next(t for t in topics if t['section_id'] == 'first_subject')

    def load(key):
        return client.post(PRACTICE, {'practice_key': key}, format='json').json()['questions']

    def check(key, items):
        return client.post(PRACTICE + 'check/', {'practice_key': key, 'answers': [
            {'question_id': q['id'], 'choice_ids': [q['choices'][0]['id']]} for q in items
        ]}, format='json')

    finish_empty(ExamAttempt.objects.get().pk)
    original = topic()
    key = original['practice_key']
    items = load(key)
    assert original['remaining_count'] == len(items) == 3
    assert check(key, [items[0], items[0]]).status_code == 400
    assert topic() == original
    for _ in range(2):
        result = check(key, items[:1]).json()
        assert result['remaining_count'] == 2
    assert topic()['remaining_key'] == result['remaining_key']
    pending = load(result['remaining_key'])
    assert [q['text'] for q in pending] == [q['text'] for q in items[1:]]
    client.force_authenticate(other)
    assert check(result['remaining_key'], pending).status_code == 404
    client.force_authenticate(student)
    assert topic()['remaining_count'] == 2
    assert check(result['remaining_key'], pending).json()['remaining_count'] == 0
    assert topic()['remaining_key'] is None
    assert load(key) == items
    assert check(key, []).json()['remaining_count'] == 0
    finish_empty(start(client).json()['id'])
    assert topic()['remaining_count'] == 3
    assert check(key, items).json()['remaining_count'] == 0
    assert topic()['remaining_count'] == 3


def test_personal_progress_counts_distinct_attempts_and_keeps_skips_separate(graph):
    client, _, student, other = graph
    assert APIClient().get(PROGRESS).status_code in (401, 403)
    assert client.get(PROGRESS).json()['groups'] == []
    ids = []
    for run in range(3):
        ident = start(client).json()['id']
        ids.append(ident)
        questions = ExamAttempt.objects.get(pk=ident).content_snapshot['questions']
        answers = []
        for q in questions:
            code = q['exam_topic_code']
            selected = q['correct_choice_ids']
            if code == 'ADS-01' and run == 0:  # Three misses in one sitting.
                selected = [q['choices'][-1]['id']]
            if code == 'DB-01' and run < 2:
                selected = selected[:-1] if len(selected) > 1 else selected + [q['choices'][-1]['id']]
                last_partial = q['id']
            if code == 'DB-02':
                continue
            answers.append({'question_id': q['id'], 'choice_ids': selected})
        response = client.post(START + ident + '/finish/', {
            'request_id': str(uuid4()), 'revision': 0, 'answers': answers,
        }, format='json')
        assert response.status_code == 200, response.content
    assert start(client).status_code == 201  # Never include a live exam.
    BankQuestion.objects.all().delete()
    data = client.get(PROGRESS).json()
    assert_redacted(data)
    assert len(data['groups']) == 1
    group = data['groups'][0]
    assert group['configuration_id'] == CONFIG and group['max_points'] == 70
    assert [a['id'] for a in group['attempts']] == ids
    assert [a['earned_points'] for a in group['attempts']] == [62, 65, 66]
    assert group['topic_attempts'] == 3
    partial, incorrect, skipped = group['topics']
    assert partial['affected_attempts'] == 2 and partial['partial'] == 2
    assert partial['review_attempt_id'] == ids[1] and partial['question_id'] == last_partial
    assert incorrect['affected_attempts'] == 1 and incorrect['incorrect'] == 3
    assert skipped['affected_attempts'] == 0 and skipped['unanswered'] == 6
    assert all(t['attempts'] == 3 for t in group['topics'])
    client.force_authenticate(other)
    assert client.get(PROGRESS, {'student': student.pk}).json()['groups'] == []


def test_progress_limits_each_language_by_completion_date_and_excludes_demos(graph):
    client, _, student, _ = graph
    ident = start(client).json()['id']
    client.post(START + ident + '/finish/', {'request_id': str(uuid4()), 'revision': 0, 'answers': []}, format='json')
    original = ExamAttempt.objects.get(pk=ident)
    # Reuse synthetic snapshots to exercise ordering without grading a dozen more exams.
    def clone(config, days):
        result = Result.objects.get(pk=original.result_id)
        result.pk = None
        result.save()
        snapshot = dict(original.configuration_snapshot, id=config,
                        language='kk' if config == CONFIG else 'ru', is_demo='demo' in config)
        return ExamAttempt.objects.create(
            student=student, start_id=uuid4(), configuration_key=config, configuration_snapshot=snapshot,
            content_snapshot=original.content_snapshot, status='completed', result=result,
            completed_at=original.completed_at + timedelta(days=days))

    additional = [clone(CONFIG, i) for i in range(10, 0, -1)]
    russian = clone('m094_profile_ru_v1', 2)
    clone('m094_profile_ru_demo_v1', 11)
    data = client.get(PROGRESS).json()
    assert data['limit'] == 10
    groups = {g['configuration_id']: g for g in data['groups']}
    assert set(groups) == {CONFIG, 'm094_profile_ru_v1'}
    assert [a['id'] for a in groups[CONFIG]['attempts']] == [str(a.pk) for a in reversed(additional)]
    assert [a['id'] for a in groups['m094_profile_ru_v1']['attempts']] == [str(russian.pk)]


def test_result_groups_lost_points_from_snapshot_without_exposing_editorial_data(graph):
    client, _, student, other = graph
    begun = start(client).json()
    url = START + begun['id'] + '/'
    assert 'topics_to_review' not in begun
    assert client.get(url + 'result/').status_code == 409
    questions = ExamAttempt.objects.get(student=student).content_snapshot['questions']
    first = questions[0]
    multiple = next(q for q in questions if q['section_id'] == 'second_subject')
    skipped = next(q for q in questions if q['section_id'] == 'second_subject'
                   and q['exam_topic_code'] != multiple['exam_topic_code'])
    answers = []
    for q in questions:
        if q == skipped:
            continue
        selected = q['correct_choice_ids']
        if q == first:
            selected = [q['choices'][-1]['id']]
        if q == multiple:
            selected = selected[:-1] if len(selected) > 1 else selected + [q['choices'][-1]['id']]
        answers.append({'question_id': q['id'], 'choice_ids': selected})
    finished = client.post(url + 'finish/', {'request_id': str(uuid4()), 'revision': 0,
                                              'answers': answers}, format='json')
    assert finished.data['result']['grading']['earned_points'] == 66
    BankQuestion.objects.all().delete()
    result = client.get(url + 'result/').json()
    topics = result['topics_to_review']
    assert len(topics) == 3 and topics[0]['title'] == skipped['topic']
    from quizzes.bank_topics import TOPICS_KK
    assert topics[0]['title_kk'] == TOPICS_KK[skipped['exam_topic_code']]
    assert_redacted(topics)
    for q, state, loss in [(first, 'incorrect', 1), (multiple, 'partial', 1), (skipped, 'unanswered', 2)]:
        topic = next(t for t in topics if t['title'] == q['topic'])
        assert topic['section_id'] == q['section_id']
        total = sum(1 if item['section_id'] == 'first_subject' else 2 for item in questions
                    if item['exam_topic_code'] == q['exam_topic_code'])
        assert (topic['earned_points'], topic['max_points']) == (total - loss, total)
        assert topic['questions'] == [{'id': q['id'], 'number': q['number'], 'answer_state': state}]
    client.force_authenticate(other)
    assert client.get(url + 'result/').status_code == 404


def test_finish_and_review_use_saved_keys_after_bank_deletion(graph):
    client,teacher,student,other=graph
    first=start(client); assert first.status_code==201,first.content
    saved=ExamAttempt.objects.get(pk=first.json()['id']); frozen=deepcopy(saved.content_snapshot)
    BankQuestion.objects.all().delete()
    url=START+str(saved.pk)+'/'
    answers=[{'question_id':q['id'],'choice_ids':q['correct_choice_ids']} for q in frozen['questions']]
    payload={'request_id':str(uuid4()),'revision':0,'answers':answers}
    response=client.post(url+'finish/',payload,format='json')
    assert response.status_code==200,response.content
    assert response.data['result']['grading']['earned_points']==70
    assert client.get(url+'result/').json()['topics_to_review'] == []
    assert client.post(url+'finish/',payload,format='json').status_code==200
    assert Result.objects.count()==1 and saved.student_id==student.pk
    review=client.get(url+'review/').json()
    assert review['sections'][0]['questions'][0]['text']==frozen['questions'][0]['text']
    assert review['sections'][0]['questions'][0]['explanation']==frozen['questions'][0]['explanation']
    # Review intentionally reveals solutions, but never editorial difficulty.
    for section in review['sections']:
        for question in section['questions']:
            assert 'difficulty' not in question and 'exam_topic_code' not in question
    client.force_authenticate(other)
    assert client.get(url).status_code==404 and client.get(url+'review/').status_code==404


def test_insufficient_bank_never_creates_attempt_or_exposes_private_deficits(graph):
    client,teacher,student,other=graph
    BankQuestion.objects.filter(exam_topic_code='DB-15').delete()
    response=start(client)
    assert response.status_code==400,response.content
    assert not ExamAttempt.objects.exists() and not Result.objects.exists()
    assert 'difficulty' not in str(response.data) and 'invalid_approved_questions' not in str(response.data)
    row=next(c for c in client.get('/exams/configurations/').json() if c['id']==CONFIG)
    assert row['available'] is False and row['unavailable_reason']
    assert 'DB-15' not in str(row) and 'difficulty' not in str(row)


def test_late_insert_failure_rolls_back_and_same_key_can_retry(graph):
    client,teacher,student,other=graph
    key=uuid4(); original=ExamAttempt.objects.get_or_create
    def fail(*args,**kwargs):
        original(*args,**kwargs); raise RuntimeError('Artificial failure after attempt INSERT')
    with patch.object(ExamAttempt.objects,'get_or_create',side_effect=fail),pytest.raises(RuntimeError):
        start(client,key)
    assert not ExamAttempt.objects.exists() and not Result.objects.exists()
    assert start(client,key).status_code==201


def test_expired_retry_finishes_original_selection_without_redrawing(graph):
    client,teacher,student,other=graph
    key=uuid4(); response=start(client,key); assert response.status_code==201,response.content
    attempt=ExamAttempt.objects.get(pk=response.json()['id']); frozen=deepcopy(attempt.content_snapshot)
    deadline=timezone.now()-timedelta(seconds=1)
    ExamAttempt.objects.filter(pk=attempt.pk).update(deadline=deadline)
    BankQuestion.objects.all().delete()
    retry=start(client,key); assert retry.status_code==200,retry.content
    assert retry.data['status']=='completed' and retry.data['completion_reason']=='deadline'
    attempt.refresh_from_db(); assert attempt.content_snapshot==frozen
    assert Result.objects.count()==1 and attempt.result.scoring_details['earned_points']==0


@pytest.mark.parametrize('config', [None,[],{'m094_profile_kk_v1':'unknown'},{'typo_configuration':'question_bank'}])
def test_bad_source_setting_fails_closed(graph,settings,config):
    client,teacher,student,other=graph; settings.EXAM_SOURCE_MODES=config
    response=start(client)
    assert response.status_code==400 and 'источник' in str(response.data)
    assert not ExamAttempt.objects.exists()


def test_bank_mode_does_not_fall_back_to_a_published_quiz(graph):
    from courses.models import Category,Course,Lesson
    client,teacher,student,other=graph
    course=Course.objects.create(teacher=teacher,category=Category.objects.create(title='Artificial fixed source'),title='Existing artificial source',status='published')
    lesson=Lesson.objects.create(course=course,title='Artificial lesson')
    import importlib.util
    from pathlib import Path
    spec=importlib.util.spec_from_file_location('synthetic_fixed_profile_start',Path(__file__).parent/'fixtures/kt_profile.py')
    fixture=importlib.util.module_from_spec(spec); spec.loader.exec_module(fixture)
    fixed,_=fixture.create_profile_quiz(lesson)
    fixed.exam_configuration_key=CONFIG; fixed.save(update_fields=['exam_configuration_key'])
    response=start(client); assert response.status_code==201,response.content
    assert ExamAttempt.objects.get(pk=response.data['id']).source_quiz_id is None
    BankQuestion.objects.all().delete()
    assert start(client).status_code==400
    assert Quiz.objects.get(pk=fixed.pk).exam_configuration_key==CONFIG


def test_same_uuid_belongs_to_each_account_separately(graph):
    client,teacher,student,other=graph; key=uuid4()
    first=start(client,key); assert first.status_code==201,first.content
    client.force_authenticate(other)
    second=start(client,key); assert second.status_code==201,second.content
    assert first.data['id']!=second.data['id'] and ExamAttempt.objects.count()==2


@pytest.mark.parametrize('field,value',[('seed',1),('content_source','legacy_quiz'),('answers',[]),('score',70)])
def test_client_cannot_choose_seed_source_or_score(graph,field,value):
    client,teacher,student,other=graph
    response=client.post(START,{'configuration_id':CONFIG,'request_id':str(uuid4()),field:value},format='json')
    assert response.status_code==400 and not ExamAttempt.objects.exists()


def test_saved_answers_and_positions_resume_from_snapshot_after_bank_edit(graph):
    client,teacher,student,other=graph; key=uuid4()
    first=start(client,key); assert first.status_code==201,first.content
    attempt=ExamAttempt.objects.get(pk=first.data['id']); frozen=deepcopy(attempt.content_snapshot)
    q=frozen['questions'][30]; url=START+str(attempt.pk)+'/'
    data={'revision':0,'request_id':str(uuid4()),'answers':[{'question_id':q['id'],'choice_ids':q['correct_choice_ids']}],
          'flagged_question_ids':[q['id']], 'last_question_by_section':{'second_subject':q['id']}}
    saved=client.patch(url+'answers/',data,format='json'); assert saved.status_code==200,saved.content
    BankQuestion.objects.all().update(text='Later artificial text',exam_status='draft')
    read=client.get(url); retry=start(client,key)
    assert read.status_code==retry.status_code==200
    assert read.data['answers']==retry.data['answers']==saved.data['answers']
    assert read.data['sections']==retry.data['sections']==first.data['sections']
    assert read.data['flagged_question_ids']==[q['id']]
    assert read.data['last_question_by_section']['second_subject']==q['id']
    assert_redacted(read.json())
    attempt.refresh_from_db(); assert attempt.content_snapshot==frozen


def test_existing_start_uuid_cannot_be_reassigned_to_another_configuration(graph):
    client,teacher,student,other=graph; key=uuid4()
    first=start(client,key); assert first.status_code==201,first.content
    response=client.post(START,{'configuration_id':'m094_profile_ru_v1','request_id':str(key)},format='json')
    assert response.status_code==409 and response.data['code']=='request_id_conflict'
    assert ExamAttempt.objects.count()==1


def test_complete_bank_does_not_enable_itself_without_explicit_source_mode(graph,settings):
    client,teacher,student,other=graph; settings.EXAM_SOURCE_MODES={}
    response=start(client)
    assert response.status_code==400 and 'опубликованного набора' in str(response.data)
    assert not ExamAttempt.objects.exists()
