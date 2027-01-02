"""End-to-end from Excel to a bank exam on disposable PostgreSQL only."""
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from threading import Barrier
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import close_old_connections, connection, connections
from django.test import override_settings
from openpyxl import load_workbook
from rest_framework.test import APIClient

from quizzes.bank_workbook import MIME
from quizzes.exam_blueprint import TOPIC_RULES
from quizzes.models import BankCreateReceipt, BankQuestion, ExamAttempt


@override_settings(EXAM_SOURCE_MODES={'m094_profile_kk_v1': 'question_bank'})
def check_import():
    assert connection.vendor == 'postgresql' and connection.settings_dict['NAME'] == 'saqbol_exam_lifecycle_test'
    users = get_user_model()
    author = users.objects.create_user(username='xlsx_pg_author', role='teacher')
    admin = users.objects.create_user(username='xlsx_pg_admin', role='admin')
    student = users.objects.create_user(username='xlsx_pg_student', role='student')
    client = APIClient()
    client.force_authenticate(author)
    base = '/quizzes/bank/import/'
    book = load_workbook(BytesIO(client.get(base + 'template/').content))
    for rule in TOPIC_RULES:
        first = rule['subject'] == 'first_subject'
        for level, count in rule['quotas'].items():
            for i in range(count):
                book.active.append([
                    'АиСД' if first else 'Базы данных', rule['code'], level, 'kk', 'Пробник',
                    f"Синтетикалық сұрақ {rule['code']} {level} {i}\n  SELECT 1;",
                    'Бір', 'Екі', 'Үш', 'Төрт', 'Бес', 'Алты', '', '',
                    'A' if first else 'A,B,C', 'Түсіндірме',
                ])
    stream = BytesIO()
    book.save(stream)

    def upload():
        return SimpleUploadedFile('bank.xlsx', stream.getvalue(), content_type=MIME)

    preview = client.post(base + 'preview/', {'file': upload()}, format='multipart')
    assert preview.status_code == 200 and preview.data['create'] == 50
    assert not BankQuestion.objects.filter(owner=author).exists()
    gate = Barrier(2)

    def submit():
        close_old_connections()
        try:
            c = APIClient()
            c.force_authenticate(author)
            gate.wait(timeout=10)
            result = c.post(base + 'confirm/', {'file': upload(), 'token': preview.data['token']},
                            format='multipart')
            return result.status_code, result.data['created'], result.data['skipped']
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(submit) for _ in range(2)]
        assert sorted(f.result(timeout=30) for f in futures) == [(200, 0, 50), (201, 50, 0)]
    ids = set(BankQuestion.objects.filter(owner=author, exam_status='draft').values_list('pk', flat=True))
    assert len(ids) == BankCreateReceipt.objects.filter(owner=author).count() == 50

    def start():
        client.force_authenticate(student)
        return client.post('/exams/attempts/', {'configuration_id': 'm094_profile_kk_v1',
                                               'request_id': str(uuid4())}, format='json')

    assert start().status_code == 400
    client.force_authenticate(admin)
    for pk in ids:
        response = client.post(f'/quizzes/bank/{pk}/exam-review/',
                               {'revision': 1, 'action': 'approve'}, format='json')
        assert response.status_code == 200
    from unittest.mock import patch
    from quizzes.exam_pool import checked_versions
    approved = list(BankQuestion.objects.filter(pk__in=ids))
    assert checked_versions(approved) == {q.pk: q.revision for q in approved}
    with patch('quizzes.exam_bank_selection.validate_candidate', side_effect=AssertionError('revalidated')):
        started = start()
    assert started.status_code == 201
    snapshot = ExamAttempt.objects.get(pk=started.data['id']).content_snapshot
    assert {q['source_bank_id'] for q in snapshot['questions']} == ids
    client.force_authenticate(admin)
    batch = [{'id': q.pk, 'revision': q.revision} for q in approved]
    review_url = '/quizzes/bank/exam-review/'
    removed = client.post(review_url, {'action': 'withdraw', 'items': batch}, format='json')
    assert removed.status_code == 200 and not checked_versions(approved)
    assert start().status_code == 400
    client.force_authenticate(admin)
    restored = client.post(review_url, {'action': 'approve', 'items': removed.data['items']}, format='json')
    assert restored.status_code == 200
    assert checked_versions(approved) == {item['id']: item['revision'] for item in restored.data['items']}
    assert start().status_code == 201
    return {'case': 'concurrent_xlsx_import_review_and_start', 'created': 50, 'replayed': 50,
            'blocked_before_review': True, 'exam_after_review': 50}
