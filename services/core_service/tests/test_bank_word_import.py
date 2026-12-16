"""Synthetic Word documents exercised through the multipart bank API."""
from io import BytesIO
from xml.sax.saxutils import escape
from zipfile import ZIP_DEFLATED, ZipFile

import pytest
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient

from quizzes.bank_word import CT, DOCX, DOCUMENT, DOCUMENT_TYPE, W, read_word_rows
from quizzes.bank_workbook import WorkbookError
from quizzes.models import BankCreateReceipt, BankQuestion, ExamAttempt, Quiz

pytestmark = pytest.mark.django_db
BASE = '/quizzes/bank/import/'
CHOICES = ['A. Бір', 'B. Екі', 'C. Үш']


def package(*lines, before='', extra=()):
    stream = BytesIO()
    with ZipFile(stream, 'w', ZIP_DEFLATED) as archive:
        archive.writestr('[Content_Types].xml', f'<Types xmlns="{CT[1:-1]}"><Override '
                         f'PartName="/{DOCUMENT}" ContentType="{DOCUMENT_TYPE}"/></Types>')
        paragraphs = ''.join(f'<w:p><w:r><w:t xml:space="preserve">{escape(line)}</w:t>'
                             '</w:r></w:p>' for line in lines)
        archive.writestr(DOCUMENT, before + f'<w:document xmlns:w="{W[1:-1]}"><w:body>'
                         f'{paragraphs}</w:body></w:document>')
        for name, data in extra:
            archive.writestr(name, data)
    return stream.getvalue()


@pytest.fixture
def client():
    user = get_user_model().objects.create_user(username='test_docx_author', role='teacher')
    client = APIClient()
    client.force_authenticate(user)
    return client


def send(client, raw, token=None, subject='second_subject', language='kk'):
    data = {'file': SimpleUploadedFile('m094.docx', raw, content_type=DOCX),
            'subject': subject, 'language': language}
    if token is not None:
        data['token'] = token
    return client.post(BASE + ('confirm/' if token is not None else 'preview/'), data, format='multipart')


def test_sql_qualifiers_survive_preview_and_import(client):
    query = ['Что вернёт запрос?', 'SELECT', '  A.id,', '  B.id', 'FROM A JOIN B ON A.id = B.id']
    raw = package('1. ' + query[0], *query[1:], 'A. Два столбца', 'B)Один столбец',
                  'Ответ: A', 'Объяснение: Выбраны', 'A.id и B.id')
    preview = send(client, raw, language='ru')
    assert preview.status_code == 200, preview.data
    assert preview.data['rows'][0]['data']['text'] == '\n'.join(query)
    assert not BankQuestion.objects.exists()
    assert send(client, raw, preview.data['token'], language='ru').status_code == 201
    question = BankQuestion.objects.get()
    assert question.text == '\n'.join(query)
    assert question.explanation == 'Выбраны\nA.id и B.id'
    assert [choice['text'] for choice in question.choices] == ['Два столбца', 'Один столбец']


def test_answer_key_order_does_not_change_import(client):
    raw = package('1. Сұрақ?', *CHOICES, 'Жауап: A, C', 'Ключ ответов', '1. с; а')
    preview = send(client, raw)
    assert preview.status_code == 200, preview.data
    assert send(client, raw, preview.data['token']).status_code == 201
    assert [c['is_correct'] for c in BankQuestion.objects.get().choices] == [True, False, True]


@pytest.mark.parametrize('inline, key', [
    ('A,C', 'A,B'), ('A,C', 'C,A,A'), ('A,C,C', 'A,C'), ('A,A', 'A,A'),
])
def test_mismatched_or_duplicate_keys_still_block_import(client, inline, key):
    raw = package('1. Сұрақ?', *CHOICES, 'Жауап: ' + inline, 'Ключ', '1. ' + key)
    preview = send(client, raw)
    assert preview.status_code == 400 and 'token' not in preview.data
    assert not BankQuestion.objects.exists()


def test_preview_then_import_fifty_questions_only_as_drafts(client):
    lines = ['Дайындық тесті']
    for number in range(1, 51):
        lines.extend([f'{number}. Сұрақ {number}?', 'Қосымша жол', *CHOICES])
    lines.extend(['Жауаптар кілті', *(f'{n}: A, C' for n in range(1, 51))])
    raw = package(*lines)
    preview = send(client, raw)
    assert preview.status_code == 200, preview.data
    assert preview.data['create'] == 50 and preview.data['skip'] == 0
    assert preview.data['rows'][49]['row'] == 50
    assert preview.data['rows'][0]['data']['text'] == 'Сұрақ 1?\nҚосымша жол'
    assert not BankQuestion.objects.exists()
    token = preview.data['token']
    for changed in ({'subject': 'first_subject'}, {'language': 'ru'}, {'raw': package('1. Another', *CHOICES, 'Answer: A')}):
        payload = changed.copy()
        assert send(client, payload.pop('raw', raw), token, **payload).status_code == 400
        assert not BankQuestion.objects.exists()
    result = send(client, raw, token)
    assert result.status_code == 201 and result.data['created'] == 50
    first = BankQuestion.objects.order_by('pk').first()
    assert first.owner.username == 'test_docx_author' and first.language == 'kk'
    assert first.usage == 'exam' and first.exam_status == 'draft'
    assert first.exam_topic_code == first.difficulty == ''
    assert [item['text'] for item in first.choices if item['is_correct']] == ['Бір', 'Үш']
    assert not Quiz.objects.exists() and not ExamAttempt.objects.exists()
    retry = send(client, raw, token)
    assert retry.status_code == 200 and retry.data['skipped'] == 50
    assert BankCreateReceipt.objects.count() == BankQuestion.objects.count() == 50


def test_downloaded_example_is_parseable_and_can_be_previewed(client):
    example = client.get(BASE + 'template/', {'kind': 'word'})
    assert example.status_code == 200 and example['Content-Type'] == DOCX
    assert '.docx' in example['Content-Disposition']
    rows = read_word_rows(example.content, 'АиСД', 'ru')
    assert rows[0][1][5] == 'Как работает стек?'
    assert rows[0][1][14] == 'A'
    result = send(client, example.content, subject='first_subject', language='ru')
    assert result.status_code == 200 and result.data['create'] == 1


@pytest.mark.parametrize('broken, row', [
    (['1. Сұрақ?', *CHOICES], 1),
    (['1. Сұрақ?', *CHOICES, 'Жауап: H'], 1),
    (['1. Сұрақ?', *CHOICES, 'Жауап: A', 'Ответы:', '1. B'], None),
    (['1. Сұрақ?', 'A. Бір', 'C. Үш', 'Жауап: A'], None),
])
def test_invalid_questions_never_produce_a_confirmation_token(client, broken, row):
    r = send(client, package(*broken))
    assert r.status_code == 400 and 'token' not in r.data
    if row is not None:
        assert r.data['errors'][0]['row'] == row and 'Ответы' in r.data['errors'][0]['fields']
    assert not BankQuestion.objects.exists()


def test_word_rejects_students(client):
    raw = package('1. Сұрақ?', *CHOICES, 'Ответ: A')
    student = get_user_model().objects.create_user(username='synthetic_docx_student', role='student')
    client.force_authenticate(student)
    assert send(client, raw).status_code == 403


def test_word_archive_rejects_oversize_entities_and_unsafe_attachments():
    cases = [
        package('1. Sample', *CHOICES, 'Answer: A', extra=[('unused.xml', 'x' * (8 * 1024 * 1024))]),
        package('1. Sample', *CHOICES, 'Answer: A', before='<!DOCTYPE doc [<!ENTITY example "x">]>'),
        package('1. Sample', *CHOICES, 'Answer: A', extra=[('word/embeddings/test.bin', 'unused')]),
    ]
    for raw in cases:
        with pytest.raises(WorkbookError):
            read_word_rows(raw, 'АиСД', 'ru')

def test_full_m094_requires_exact_numbers_and_applies_the_split_before_validation(client):
    def document(count, bad=False):
        return package(*(line for n in range(1, count + 1) for line in (
            f'{n}. Сұрақ {n}?', *CHOICES, 'Жауап: A,C' if n > 30 or (bad and n == 30) else 'Жауап: A'
        )))
    incomplete = send(client, document(49), subject='m094_full')
    assert incomplete.status_code == 400 and 'token' not in incomplete.data
    error = send(client, document(50, bad=True), subject='m094_full')
    assert error.status_code == 400 and error.data['errors'][0]['row'] == 30
    raw = document(50)
    preview = send(client, raw, subject='m094_full')
    assert preview.status_code == 200 and preview.data['create'] == 50, preview.data
    assert preview.data['rows'][29]['data']['subject'] == 'first_subject'
    assert preview.data['rows'][30]['data']['subject'] == 'second_subject'
    assert not BankQuestion.objects.exists()
    assert send(client, raw, preview.data['token'], subject='m094_full').status_code == 201
    assert BankQuestion.objects.filter(subject='first_subject').count() == 30
    assert BankQuestion.objects.filter(subject='second_subject').count() == 20
