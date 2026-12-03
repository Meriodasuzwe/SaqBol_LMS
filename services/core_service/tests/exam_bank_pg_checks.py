"""Selection versus editorial writes, using the isolated import PG runner."""
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from threading import Event
from uuid import uuid4
from django.contrib.auth import get_user_model
from django.db import close_old_connections, connection, connections
from rest_framework.test import APIRequestFactory, force_authenticate
from quizzes.exam_blueprint import TOPIC_RULES
from quizzes.exam_bank_selection import select_profile_content, readiness, InsufficientExamPool
from quizzes.models import BankQuestion
from quizzes.question_bank import BankDetail


def run_checks():
    assert connection.vendor == 'postgresql' and connection.settings_dict['NAME']=='saqbol_kt_import_test'
    author = get_user_model().objects.create_user(username='synthetic_random_pool_author',role='teacher')
    rows = []
    for rule in TOPIC_RULES:
        for level,count in rule['quotas'].items():
            for i in range(count):
                rows.append(BankQuestion(owner=author,subject=rule['subject'],topic=rule['title'],
                    exam_topic_code=rule['code'],difficulty=level,exam_status='approved',language='kk',usage='exam',
                    text='Original synthetic pool text',explanation='Artificial explanation',choices=[
                        {'id':str(uuid4()),'text':'A','is_correct':True}, {'id':str(uuid4()),'text':'B','is_correct':False}]))
    BankQuestion.objects.bulk_create(rows)
    row = rows[0]
    selected_locked, edit_attempted = Event(), Event()
    def select(*, hold=None, release=None, attempted=None):
        close_old_connections(); entered=False
        def observe(execute,sql,params,many,context):
            nonlocal entered
            watched = not entered and 'quizzes_bankquestion' in sql and 'FOR UPDATE' in sql
            if watched:
                entered=True
                if attempted: attempted.set()
            result=execute(sql,params,many,context)
            if watched and hold:
                hold.set(); assert release.wait(10), 'Writer did not reach bank lock'
            return result
        try:
            with connection.execute_wrapper(observe): return select_profile_content('kk')
        finally: connections.close_all()
    def edit(*, hold=None, release=None, attempted=None):
        close_old_connections(); entered=False
        def observe(execute,sql,params,many,context):
            nonlocal entered
            watched=not entered and 'quizzes_bankquestion' in sql and 'FOR UPDATE' in sql
            if watched:
                entered=True
                if attempted: attempted.set()
            result=execute(sql,params,many,context)
            if watched and hold:
                hold.set(); assert release.wait(10), 'Selector did not reach bank lock'
            return result
        try:
            request=APIRequestFactory().patch('/quizzes/bank/'+str(row.pk)+'/',{'revision':1,'text':'Updated synthetic pool text'},format='json')
            force_authenticate(request,author)
            with connection.execute_wrapper(observe):
                response=BankDetail.as_view()(request,pk=row.pk)
            return response.status_code
        finally: connections.close_all()
    with ThreadPoolExecutor(max_workers=2) as pool:
        selection=pool.submit(select,hold=selected_locked,release=edit_attempted)
        assert selected_locked.wait(10)
        editing=pool.submit(edit,attempted=edit_attempted)
        content,status=selection.result(timeout=25),editing.result(timeout=25)
    assert status==200 and len(content['questions'])==50
    frozen=next(q for q in content['questions'] if q['source_bank_id']==row.pk)
    assert frozen['text']=='Original synthetic pool text' and frozen['source_revision']==1
    row.refresh_from_db(); assert row.text=='Updated synthetic pool text' and row.exam_status=='draft'
    assert not readiness('kk')['ready']
    # Reset artificial state only, to exercise the opposite order at the same revision.
    BankQuestion.objects.filter(pk=row.pk).update(text='Original synthetic pool text',exam_status='approved',revision=1)
    edited_locked, selection_attempted = Event(), Event()
    with ThreadPoolExecutor(max_workers=2) as pool:
        editing=pool.submit(edit,hold=edited_locked,release=selection_attempted)
        assert edited_locked.wait(10)
        selecting=pool.submit(select,attempted=selection_attempted)
        assert editing.result(timeout=25)==200
        try:
            selecting.result(timeout=25)
            raise AssertionError('Selection must not include the withdrawn edited row')
        except InsufficientExamPool as error:
            deficits=error.detail['deficits']
            assert any(r['topic_code']==row.exam_topic_code and r['difficulty']==row.difficulty and r['missing']==1 for r in deficits)
    return {'bank_selection_before_edit':'frozen revision preserved','edit_before_selection':'clear deficit, unreviewed row excluded'}
