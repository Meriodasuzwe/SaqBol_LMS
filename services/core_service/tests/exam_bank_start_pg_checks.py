"""Real bank-backed starts and races; only the disposable lifecycle PG runner."""
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from threading import Barrier, Event, Lock
from uuid import uuid4
from django.contrib.auth import get_user_model
from django.db import close_old_connections, connection, connections
from django.test import override_settings
from rest_framework.test import APIClient
from quizzes.exam_blueprint import TOPIC_RULES
from quizzes.models import BankQuestion, ExamAttempt


@override_settings(EXAM_SOURCE_MODES={'m094_profile_kk_v1':'question_bank'})
def run_checks():
    assert connection.vendor=='postgresql' and connection.settings_dict['NAME']=='saqbol_exam_lifecycle_test'
    users=get_user_model()
    author=users.objects.create_user(username='synthetic_bank_lifecycle_author',role='teacher')
    student=users.objects.create_user(username='synthetic_bank_lifecycle_student',role='student')
    key='m094_profile_kk_v1'
    rows=[]
    for rule in TOPIC_RULES:
        for level,count in rule['quotas'].items():
            for i in range(count+2):
                rows.append(BankQuestion(owner=author,subject=rule['subject'],topic=rule['title'],language='kk',usage='exam',
                    exam_topic_code=rule['code'],difficulty=level,exam_status='approved',text='Original synthetic start question',
                    explanation='Artificial start explanation',choices=[{'id':str(uuid4()),'text':'A','is_correct':True},
                                                                       {'id':str(uuid4()),'text':'B','is_correct':False}]))
    BankQuestion.objects.bulk_create(rows)
    from django.core.management import call_command
    from django.db import transaction
    from io import StringIO

    def index():
        call_command('index_exam_bank', stdout=StringIO())

    def pool_count():
        with connection.cursor() as cursor:
            cursor.execute("SELECT coalesce(sum(available),0) FROM quizzes_exam_counts WHERE language='kk'")
            return cursor.fetchone()[0]

    initial = pool_count()
    index()
    checked = pool_count()
    assert checked >= initial + len(rows)
    index()
    assert pool_count() == checked
    with transaction.atomic():
        BankQuestion.objects.filter(pk=rows[0].pk).update(choices=[])
        assert pool_count() == checked - 1
        transaction.set_rollback(True)
    assert pool_count() == checked
    observations=[]
    sample_queries=[]; log_lock=Lock()
    def call(method,url,data,*,actor=None,gate=None,hold_bank=None,release=None,bank_attempted=None):
        close_old_connections(); first_attempt=True; bank_seen=False
        def observe(execute,sql,params,many,context):
            nonlocal first_attempt,bank_seen
            if first_attempt and 'quizzes_examattempt' in sql and sql.lstrip().upper().startswith('SELECT'):
                first_attempt=False
                if gate: gate.wait(timeout=10)
            watched=not bank_seen and 'quizzes_bankquestion' in sql and ('FOR SHARE' in sql or 'FOR UPDATE' in sql)
            if watched:
                bank_seen=True
                if bank_attempted: bank_attempted.set()
                # A pool SELECT has no WHERE pk = ...; edits lock a single row.
                if 'exam_status' in sql and 'ORDER BY' in sql:
                    with log_lock: sample_queries.append(url)
            result=execute(sql,params,many,context)
            if watched and hold_bank:
                hold_bank.set(); assert release.wait(10), 'Other request did not reach the bank lock'
            return result
        try:
            client=APIClient(raise_request_exception=False); client.force_authenticate(actor or student)
            with connection.execute_wrapper(observe): response=getattr(client,method)(url,data,format='json')
            return response.status_code,response.json() if response.status_code!=500 else None
        finally: connections.close_all()
    def body(request_id=None): return {'configuration_id':key,'request_id':str(request_id or uuid4())}
    def assert_quotas(content):
        assert len(content['questions'])==50 and len({q['source_bank_id'] for q in content['questions']})==50
        assert Counter((q['exam_topic_code'],q['difficulty']) for q in content['questions'])=={(r['code'],level):count for r in TOPIC_RULES for level,count in r['quotas'].items()}

    # Two missing lookups race before account locking. Only one may draw.
    gate=Barrier(2); payload=body(); before=ExamAttempt.objects.count(); samples_before=len(sample_queries)
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures=[pool.submit(call,'post','/exams/attempts/',payload,gate=gate) for _ in range(2)]
        result=[future.result(timeout=30) for future in futures]
    assert sorted(r[0] for r in result)==[200,201],result
    assert result[0][1]['id']==result[1][1]['id'] and result[0][1]['sections']==result[1][1]['sections']
    assert ExamAttempt.objects.count()==before+1 and len(sample_queries)==samples_before+1,sample_queries
    old=ExamAttempt.objects.get(pk=result[0][1]['id']); frozen=deepcopy(old.content_snapshot); assert_quotas(frozen)
    observations.append({'case':'concurrent_same_bank_start','statuses':[r[0] for r in result],'attempts_created':1,'actual_pool_draws':1})

    gate=Barrier(2); samples_before=len(sample_queries); before=ExamAttempt.objects.count()
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures=[pool.submit(call,'post','/exams/attempts/',body(),gate=gate) for _ in range(2)]
        pair=[future.result(timeout=30) for future in futures]
    assert [r[0] for r in pair]==[201,201] and pair[0][1]['id']!=pair[1][1]['id'],pair
    assert ExamAttempt.objects.count()==before+2 and len(sample_queries)==samples_before+2
    # The second concurrent start must see the first one's committed draw.
    attempts = ExamAttempt.objects.filter(student=student, configuration_key=key).order_by('started_at', 'pk')
    draws = []
    for attempt in attempts:
        assert_quotas(attempt.content_snapshot)
        draws.append({q['source_bank_id'] for q in attempt.content_snapshot['questions']})
    assert len(draws) == 3
    assert not draws[0] & draws[1] and not draws[1] & draws[2]
    assert set.union(*draws) == {row.pk for row in rows}
    observations.append({'case':'concurrent_explicit_new_bank_starts','statuses':[201,201],'attempts_created':2,
                         'consecutive_repeats':0,'covered_bank_ids':len(set.union(*draws))})

    # Two students must be able to read the same pool before either commits.
    other = users.objects.create_user(username='synthetic_concurrent_reader', role='student')
    held, release = Event(), Event()
    with ThreadPoolExecutor(max_workers=2) as pool:
        first = pool.submit(call, 'post', '/exams/attempts/', body(), hold_bank=held, release=release)
        assert held.wait(10)
        try:
            second = pool.submit(call, 'post', '/exams/attempts/', body(), actor=other)
            assert second.result(timeout=8)[0] == 201
        finally:
            release.set()
        assert first.result(timeout=15)[0] == 201

    # An exact pool makes the edited question necessary in every selection.
    for rule in TOPIC_RULES:
        for level,count in rule['quotas'].items():
            candidates=list(BankQuestion.objects.filter(owner=author,exam_topic_code=rule['code'],difficulty=level).order_by('pk').values_list('pk',flat=True))
            BankQuestion.objects.filter(pk__in=candidates[count:]).update(exam_status='draft')
    row=rows[0]
    def available():
        from quizzes.exam_services import list_configurations
        return next(c['available'] for c in list_configurations(student) if c['id'] == key)

    assert available() and available()
    assert pool_count() == checked - len(rows) + 50
    BankQuestion.objects.filter(pk=row.pk).update(choices=[])
    assert not available()
    BankQuestion.objects.filter(pk=row.pk).update(choices=row.choices)
    assert available()
    BankQuestion.objects.filter(pk=row.pk).update(exam_status='draft')
    assert not available()
    BankQuestion.objects.filter(pk=row.pk).update(exam_status='approved')
    assert available()
    index()
    assert pool_count() == checked - len(rows) + 50
    held,reached=Event(),Event()
    with ThreadPoolExecutor(max_workers=2) as pool:
        starting=pool.submit(call,'post','/exams/attempts/',body(),hold_bank=held,release=reached)
        assert held.wait(10)
        editing=pool.submit(call,'patch',f'/quizzes/bank/{row.pk}/',{'revision':1,'text':'Updated synthetic question'},actor=author,bank_attempted=reached)
        started,edited=starting.result(timeout=30),editing.result(timeout=30)
    assert started[0]==201 and edited[0]==200,(started,edited)
    attempt=ExamAttempt.objects.get(pk=started[1]['id']); assert_quotas(attempt.content_snapshot)
    old_row=next(q for q in attempt.content_snapshot['questions'] if q['source_bank_id']==row.pk)
    assert old_row['text']=='Original synthetic start question' and old_row['source_revision']==1
    observations.append({'case':'bank_start_before_edit','statuses':[201,200],'original_revision_frozen':True})

    BankQuestion.objects.filter(pk=row.pk).update(exam_status='approved',revision=1,text='Original synthetic start question')
    held,reached=Event(),Event(); before=ExamAttempt.objects.count()
    with ThreadPoolExecutor(max_workers=2) as pool:
        editing=pool.submit(call,'patch',f'/quizzes/bank/{row.pk}/',{'revision':1,'text':'Updated synthetic question'},actor=author,hold_bank=held,release=reached)
        assert held.wait(10)
        starting=pool.submit(call,'post','/exams/attempts/',body(),bank_attempted=reached)
        edited,started=editing.result(timeout=30),starting.result(timeout=30)
    assert edited[0]==200 and started[0]==400,(edited,started)
    assert ExamAttempt.objects.count()==before
    observations.append({'case':'bank_edit_before_start','statuses':[200,400],'partial_attempts':0})

    # Lost response replay and completion need neither the bank nor current mode.
    BankQuestion.objects.filter(owner=author).delete(); samples_before=len(sample_queries)
    with override_settings(EXAM_SOURCE_MODES={key:'invalid'}):
        retry=call('post','/exams/attempts/',payload)
    assert retry[0]==200 and retry[1]['id']==str(old.pk) and len(sample_queries)==samples_before,retry
    old.refresh_from_db(); assert old.content_snapshot==frozen
    answers=[{'question_id':q['id'],'choice_ids':q['correct_choice_ids']} for q in frozen['questions']]
    finished=call('post',f'/exams/attempts/{old.pk}/finish/',{'request_id':str(uuid4()),'revision':0,'answers':answers})
    assert finished[0]==200 and finished[1]['result']['grading']['earned_points']==70,finished
    observations.append({'case':'replay_and_finish_after_bank_deletion','retry_status':200,'additional_draws':0,'points':'70/70'})
    empty = call('post', f'/exams/attempts/{attempt.pk}/finish/', {
        'request_id': str(uuid4()), 'revision': 0, 'answers': [],
    })
    assert empty[0] == 200
    client = APIClient()
    client.force_authenticate(student)
    groups = client.get('/exams/progress/').json()['groups']
    assert len(groups) == 1 and groups[0]['topic_attempts'] == 2
    assert [row['earned_points'] for row in groups[0]['attempts']] == [70, 0]
    assert sum(t['unanswered'] for t in groups[0]['topics']) == 50
    observations.append({'case': 'personal_progress_after_bank_deletion', 'scores': [70, 0], 'skipped': 50})
    topic = next(item for item in groups[0]['topics'] if item['section_id'] == 'first_subject')
    practice = {'practice_key': topic['practice_key']}
    items = client.post('/exams/practice/', practice, format='json').json()['questions']
    assert len(items) == 3
    practice['answers'] = [{'question_id': q['id'], 'choice_ids': [q['choices'][0]['id']]} for q in items]
    assert client.post('/exams/practice/check/', practice, format='json').json()['score'] == 100
    assert topic['remaining_count'] == 3
    topic['remaining_count'] = 0
    assert client.get('/exams/progress/').json()['groups'] == groups
    observations.append({'case': 'practice_from_frozen_questions', 'correct': 3, 'remaining': 0, 'scores_unchanged': True})
    return observations
