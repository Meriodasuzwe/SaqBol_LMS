"""Exercise the actual multipart API with synthetic Excel files only."""
from io import BytesIO
from unittest.mock import patch
from zipfile import ZipFile

import pytest
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from openpyxl import load_workbook
from rest_framework.test import APIClient

from quizzes.bank_workbook import HEADERS, MAX_BYTES, MAX_ROWS, MIME, template
from quizzes.exam_bank_selection import readiness
from quizzes.models import BankQuestion, BankCreateReceipt, ExamAttempt, Quiz

pytestmark = pytest.mark.django_db
BASE = '/quizzes/bank/import/'
FIRST = ['АиСД', 'ADS-01', 'A', 'kk', 'Пробник', 'Синтетикалық сұрақ?\n  x = 1',
         'Бір', 'Екі', '', '', '', '', '', '', 'A', 'Түсіндіру\n  1']
SECOND = ['Базы данных', 'DB-15', 'C', 'ru', 'Оба', 'Искусственный пример\n  SELECT 1;',
          '01', '02', '03', '04', '05', '06', '07', '08', 'h, A, c', ' Код\n  SELECT 1; ']


@pytest.fixture
def client():
    user = get_user_model().objects.create_user(username='test_xlsx_author', role='teacher')
    client = APIClient()
    client.force_authenticate(user)
    return client


def workbook(*rows, edit=None):
    book = load_workbook(BytesIO(template()))
    for row in rows:
        book.active.append(row)
    if edit:
        edit(book)
    stream = BytesIO()
    book.save(stream)
    return stream.getvalue()


def post(client, raw, token=None, name='bank.xlsx'):
    data = {'file': SimpleUploadedFile(name, raw, content_type=MIME)}
    if token is not None:
        data['token'] = token
    return client.post(BASE + ('preview/' if token is None else 'confirm/'), data, format='multipart')


def test_download_fill_preview_confirm_repeat_and_review(client):
    download = client.get(BASE + 'template/')
    assert download.status_code == 200 and download['Content-Type'] == MIME
    book = load_workbook(BytesIO(download.content))
    assert tuple(c.value for c in book.active[1]) == HEADERS
    assert book.active.max_row == 1 and len(book.active.data_validations.dataValidation) == 5
    assert book['Справочник'].max_row == 31
    for row in (FIRST, SECOND):
        book.active.append(row)
    stream = BytesIO()
    book.save(stream)
    raw = stream.getvalue()
    preview = post(client, raw)
    assert preview.status_code == 200, preview.data
    assert preview.data['create'] == 2 and preview.data['skip'] == 0
    assert not BankQuestion.objects.exists() and not BankCreateReceipt.objects.exists()
    token = preview.data['token']
    result = post(client, raw, token)
    assert result.status_code == 201 and result.data['created'] == 2
    first, second = BankQuestion.objects.order_by('pk')
    assert first.owner.username == 'test_xlsx_author' and first.language == 'kk'
    assert first.text == FIRST[5] and first.explanation == FIRST[15]
    assert second.text == SECOND[5] and second.explanation == SECOND[15]
    assert second.choices == preview.data['rows'][1]['data']['choices']
    assert [c['text'] for c in second.choices if c['is_correct']] == ['01', '03', '08']
    assert first.exam_status == second.exam_status == 'draft'
    assert first.usage == 'exam' and second.usage == 'both'
    assert not Quiz.objects.exists() and not ExamAttempt.objects.exists()
    assert not any(r['available'] for r in readiness('kk')['requirements'])
    retry = post(client, raw, token)
    assert retry.status_code == 200 and retry.data == {'created': 0, 'ids': [], 'skipped': 2}
    reordered = post(client, workbook(SECOND, FIRST))
    assert reordered.data['skip'] == 2 and reordered.data['create'] == 0
    assert BankCreateReceipt.objects.count() == BankQuestion.objects.count() == 2
    admin = get_user_model().objects.create_user(username='synthetic_review', role='admin')
    client.force_authenticate(admin)
    review = client.post(f'/quizzes/bank/{first.pk}/exam-review/',
                         {'action': 'approve', 'revision': 1}, format='json')
    assert review.status_code == 200
    assert sum(r['available'] for r in readiness('kk')['requirements']) == 1
    assert not any(r['available'] for r in readiness('ru')['requirements'])


@pytest.mark.parametrize('index,value,field', [
    (0, 'Базы данных', 'Код темы'), (1, '', 'Код темы'), (2, 'C', 'Уровень'),
    (3, 'en', 'Язык'), (4, 'approved', 'Назначение'), (5, '  ', 'Вопрос'),
    (6, '', 'Варианты'), (7, 'Бір', 'Варианты'), (7, 'x'*256, 'B'),
    (14, 'A,B', 'Ответы'), (14, 'A,a', 'Ответы'), (14, 'D', 'Ответы'),
    (14, '', 'Ответы'), (15, '```', 'Объяснение'),
])
def test_bad_row_blocks_entire_file(client, index, value, field):
    bad = FIRST.copy()
    bad[index] = value
    response = post(client, workbook(SECOND, bad))
    assert response.status_code == 400 and 'token' not in response.data
    error = response.data['errors'][0]
    assert error['row'] == 3 and field in error['fields']
    assert not BankQuestion.objects.exists()


def test_multiple_errors_and_duplicates(client):
    bad = SECOND.copy()
    bad[14] = 'A,B,C,D'
    response = post(client, workbook(FIRST, FIRST, bad))
    assert response.status_code == 400
    assert [r['row'] for r in response.data['errors']] == [3, 4]
    assert not BankQuestion.objects.exists()


@pytest.mark.parametrize('role', ['student', 'corporate_admin', None])
def test_forbidden(client, role):
    user = get_user_model().objects.create_user(username='synthetic_other', role=role) if role else None
    client.force_authenticate(user)
    assert client.get(BASE + 'template/').status_code in (401, 403)
    assert post(client, workbook(FIRST)).status_code in (401, 403)
    assert post(client, workbook(FIRST), 'invalid').status_code in (401, 403)
    assert not BankQuestion.objects.exists()


def test_cannot_change_upload_user_or_expiration(client):
    raw = workbook(FIRST)
    token = post(client, raw).data['token']
    assert post(client, workbook(SECOND), token).status_code == 400
    assert post(client, raw, token+'x').status_code == 400
    assert client.post(BASE+'confirm/', {}, format='multipart').status_code == 400
    with patch('django.core.signing.time.time', return_value=9999999999):
        assert post(client, raw, token).status_code == 400
    client.force_authenticate(get_user_model().objects.create_user(username='other_author', role='teacher'))
    assert post(client, raw, token).status_code == 400
    assert not BankQuestion.objects.exists()


def test_existing_manual_question_and_conflicting_change(client):
    raw = workbook(FIRST, SECOND)
    data = post(client, raw).data['rows'][0]['data']
    from uuid import uuid4
    data['choices'][0]['id'] = str(uuid4())
    saved = client.post('/quizzes/bank/', data, format='json')
    assert saved.status_code == 201
    preview = post(client, raw)
    assert preview.data['skip'] == preview.data['create'] == 1
    BankQuestion.objects.update(explanation='New explanation')
    assert post(client, raw, preview.data['token']).status_code == 409
    assert post(client, raw).status_code == 400
    assert BankQuestion.objects.get().explanation == 'New explanation'
    assert not BankCreateReceipt.objects.exists()


def test_previously_skipped_question_must_not_be_recreated(client):
    raw = workbook(FIRST)
    data = post(client, raw).data['rows'][0]['data']
    assert client.post('/quizzes/bank/', data, format='json').status_code == 201
    preview = post(client, raw)
    BankQuestion.objects.update(text='Edited')
    assert post(client, raw, preview.data['token']).status_code == 409
    assert BankQuestion.objects.count() == 1


def test_import_receipt_survives_edits_and_deletion(client):
    raw = workbook(FIRST)
    token = post(client, raw).data['token']
    assert post(client, raw, token).status_code == 201
    BankQuestion.objects.update(text='edited')
    assert post(client, raw, token).status_code == 409
    BankQuestion.objects.all().delete()
    assert post(client, raw).status_code == 400
    assert BankCreateReceipt.objects.count() == 1 and not BankQuestion.objects.exists()


def test_failure_after_second_insert_rolls_back_then_retries(client):
    raw = workbook(FIRST, SECOND)
    token = post(client, raw).data['token']
    original = BankCreateReceipt.objects.create
    def fail_second(**kwargs):
        receipt = original(**kwargs)
        if BankQuestion.objects.count() == 2:
            raise RuntimeError('Synthetic failure')
        return receipt
    with patch.object(BankCreateReceipt.objects, 'create', side_effect=fail_second), pytest.raises(RuntimeError):
        post(client, raw, token)
    assert not BankQuestion.objects.exists() and not BankCreateReceipt.objects.exists()
    assert post(client, raw, token).status_code == 201


def test_only_template_data_accepted(client):
    for raw in [b'bad', b'x'*(MAX_BYTES+1), workbook(),
                workbook(FIRST, edit=lambda b: b.active.cell(1, 2, 'wrong')),
                workbook(FIRST, edit=lambda b: b.active.cell(2, 6, '=1+1')),
                workbook(FIRST, edit=lambda b: b.active.cell(2, 17, 'unexpected')),
                workbook(FIRST, edit=lambda b: b.active.cell(MAX_ROWS+2, 1, 'excess')),
                workbook(FIRST, edit=lambda b: b.create_sheet('extra'))]:
        response = post(client, raw)
        assert response.status_code == 400 and 'file' in response.data, response.data
    assert post(client, workbook(FIRST), name='test.xlsm').status_code == 400
    stream = BytesIO(workbook(FIRST))
    with ZipFile(stream, 'a') as book:
        book.writestr('xl/vbaProject.bin', b'synthetic')
    assert post(client, stream.getvalue()).status_code == 400
    assert not BankQuestion.objects.exists()


def test_hundred_mixed_drafts(client):
    rows = []
    for n in range(100):
        row = (FIRST if n%2 else SECOND).copy()
        row[5] += str(n)
        row[4] = 'Тренировка'
        rows.append(row)
    raw = workbook(*rows)
    preview = post(client, raw)
    assert preview.status_code == 200 and preview.data['create'] == 100
    assert post(client, raw, preview.data['token']).data['created'] == 100
    assert BankQuestion.objects.filter(exam_status='draft', usage='training').count() == 100


def test_excel_picture_by_anchor_and_retry(client):
    from base64 import b64decode
    from openpyxl.drawing.image import Image as Drawing
    from PIL import Image
    from quizzes.models import QuestionImage

    def build(cell, color='red'):
        buf = BytesIO()
        Image.new('RGB', (30, 20), color).save(buf, 'PNG')
        row = ['ТГО', 'TGO-02', 'B', 'ru', 'Пробник', 'Площадь?', '1', '2', '3', '4',
               '', '', '', '', 'A', 'Пример']
        return workbook(FIRST, row, edit=lambda book: book.active.add_image(Drawing(buf), cell))

    for cell in ['P3', 'Q4']:
        assert post(client, build(cell)).status_code == 400
    raw = build('Q3')
    result = post(client, raw)
    assert result.status_code == 200, result.data
    assert not QuestionImage.objects.exists()
    assert 'image_data' not in result.data['rows'][0]['data']
    image = b64decode(result.data['rows'][1]['data']['image_data'])
    assert post(client, raw, result.data['token']).status_code == 201
    question = BankQuestion.objects.get(subject='readiness')
    assert bytes(question.image.content) == image and image[8:12] == b'WEBP'
    assert post(client, raw).data['skip'] == 2
    assert post(client, build('Q3', 'green')).status_code == 400
    assert QuestionImage.objects.count() == 1
