"""Two-step Excel and Word import into the existing draft bank. No uploaded files retained."""
import base64
from collections import defaultdict
from hashlib import sha256
from uuid import NAMESPACE_URL, uuid5

from django.contrib.auth import get_user_model
from django.core import signing
from django.db import transaction
from django.http import HttpResponse
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .bank_word import DOCX, FULL_MOCK, read_word_rows, template as word_template
from .bank_workbook import LETTERS, MAX_BYTES, MIME, SUBJECTS, TGO, USAGES, WorkbookError, read_rows, template
from .exam_blueprint import RULE_BY_CODE, classification_error
from .kt_variant_import import PackageError, _display_text, checksum
from .models import BankCreateReceipt, BankQuestion, QuestionImage
from .question_bank import BankSerializer, CanEditBank, manager

SALT = 'quizzes.bank-import.v1'
FIELDS = {'image_data': 'Иллюстрация', 'text': 'Вопрос', 'choices': 'Варианты', 'explanation': 'Объяснение',
          'language': 'Язык', 'exam_topic_code': 'Код темы', 'difficulty': 'Уровень'}


def _validate_row(values, *, complete=True):
    subject, code, level, language, usage = (v.strip() for v in values[:5])
    if subject not in SUBJECTS:
        raise ValidationError({'Предмет': 'Выберите АиСД, Базы данных или ТГО.'})
    if usage not in USAGES:
        raise ValidationError({'Назначение': 'Выберите Пробник, Тренировка или Оба.'})
    if language not in ('ru', 'kk'):
        raise ValidationError({'Язык': 'Выберите kk или ru.'})
    subject = SUBJECTS[subject]
    code, level = code.upper(), level.upper()
    if subject == 'readiness' and code not in TGO:
        raise ValidationError({'Код темы': 'Для отдельных заданий ТГО выберите TGO-01–04.'})
    error = None if subject == 'readiness' else classification_error(subject, code, level, complete=complete)
    if error:
        field = 'Код темы' if code not in RULE_BY_CODE or RULE_BY_CODE[code]['subject'] != subject else 'Уровень'
        raise ValidationError({field: error})

    text, answers, explanation = values[5], values[14], values[15]
    options = values[6:14]
    while options and not options[-1].strip():
        options.pop()
    if not 2 <= len(options) <= 8 or not all(v.strip() for v in options):
        raise ValidationError({'Варианты': 'Заполните от 2 до 8 вариантов с A подряд, без пропусков.'})
    if len({v.strip() for v in options}) != len(options):
        raise ValidationError({'Варианты': 'Повторяется текст варианта.'})
    keys = [k.strip().upper() for k in answers.split(',')]
    if any(len(k) != 1 or k not in LETTERS[:len(options)] for k in keys) or len(set(keys)) != len(keys):
        raise ValidationError({'Ответы': 'Укажите буквы заполненных вариантов через запятую без повторов.'})
    if len(keys) > (3 if subject == 'second_subject' else 1):
        raise ValidationError({'Ответы': 'Для АиСД и ТГО нужен один ответ, для баз данных от одного до трёх.'})
    try:
        _display_text(text, 'Вопрос', limit=50000)
        _display_text(explanation, 'Объяснение', limit=50000, empty=True)
        for letter, value in zip(LETTERS, options):
            _display_text(value, letter, limit=255)
    except PackageError as exc:
        field, _, message = str(exc).partition(': ')
        raise ValidationError({field: message}) from exc

    # Use stable option IDs across preview, confirmation and re-saved workbooks.
    row_id = uuid5(NAMESPACE_URL, SALT + checksum([subject, language, text]))
    choices = [{'id': str(uuid5(row_id, letter)), 'text': value, 'is_correct': letter in keys}
               for letter, value in zip(LETTERS, options)]
    topic = TGO.get(code) or RULE_BY_CODE.get(code)
    serializer = BankSerializer(data={
        **({'image_data': base64.b64encode(values[16]).decode('ascii')} if len(values) > 16 else {}),
        'subject': subject, 'topic': topic['title'] if topic else 'М094', 'exam_topic_code': code,
        'difficulty': level, 'language': language, 'usage': USAGES[usage], 'text': text,
        'choices': choices, 'explanation': explanation,
    })
    if not serializer.is_valid():
        raise ValidationError({FIELDS.get(k, k): v for k, v in serializer.errors.items()})
    return row_id, serializer.validated_data


def _parse(raw, *, word=None):
    try:
        source = read_word_rows(raw, *word) if word is not None else read_rows(raw)
    except WorkbookError as exc:
        raise ValidationError({'file': str(exc)}) from exc
    rows, errors, seen = [], [], {}
    image_size = 0
    for number, values in source:
        try:
            key, data = _validate_row(values, complete=word is None)
            image_size += len(data.get('image_data', ''))
            if image_size > 4_000_000:
                raise ValidationError({'file': 'Разделите рисунки на несколько файлов.'})
            if key in seen:
                raise ValidationError({'Вопрос': f'Вопрос уже встречается под номером {seen[key]}.'})
            seen[key] = number
            rows.append((number, key, data))
        except ValidationError as exc:
            errors.append({'row': number, 'fields': exc.detail})
    return rows, errors


def _matches(question, data):
    # The same question entered manually may have unrelated option UUIDs.
    if bool(question.image_id) != bool(data.get('image_data')):
        return False
    if question.image_id and bytes(question.image.content) != base64.b64decode(data['image_data']):
        return False
    return (all(getattr(question, k) == v for k, v in data.items() if k not in ('choices', 'image_data'))
            and [(c['text'], c['is_correct']) for c in question.choices] ==
                [(c['text'], c['is_correct']) for c in data['choices']])


def _plan(user, rows, errors, *, lock=False):
    questions = BankQuestion.objects.filter(text__in=[data['text'] for _, _, data in rows])
    if not manager(user):
        questions = questions.filter(owner=user)
    if lock:
        questions = questions.select_for_update()
    existing = defaultdict(list)
    for question in questions.order_by('pk'):
        existing[(question.subject, question.language, question.text)].append(question)
    receipts = {r.request_id: r for r in BankCreateReceipt.objects.filter(
        owner=user, request_id__in=[key for _, key, _ in rows])}
    create, skip = [], []
    for number, key, data in rows:
        matches = existing[(data['subject'], data['language'], data['text'])]
        receipt = receipts.get(key)
        if not receipt and not matches:
            create.append((number, key, data))
        elif (matches and all(_matches(q, data) for q in matches)
              and (not receipt or (receipt.fingerprint == checksum(data)
                   and any(q.pk == receipt.response['id'] for q in matches)))):
            skip.append(number)
        else:
            errors.append({'row': number, 'fields': {
                'Вопрос': 'Конфликт с вопросом в банке или прежним импортом. Перезаписи не будет.'}})
    return create, skip


class BankImportTemplate(APIView):
    permission_classes = [IsAuthenticated, CanEditBank]

    def get(self, request):
        word = request.query_params.get('kind') == 'word'
        response = HttpResponse(word_template() if word else template(), content_type=DOCX if word else MIME)
        extension = 'docx' if word else 'xlsx'
        response['Content-Disposition'] = f'attachment; filename="SAQBol-bank-v1.{extension}"'
        return response


class BankImportPreview(APIView):
    permission_classes = [IsAuthenticated, CanEditBank]
    parser_classes = [MultiPartParser]
    confirm = False

    def post(self, request):
        allowed = {'file', 'token'} if self.confirm else {'file'}
        upload = request.FILES.get('file')
        extension = upload.name.lower().rsplit('.', 1)[-1] if upload else ''
        word = None
        if extension == 'docx':
            allowed.update({'subject', 'language'})
        if set(request.data) != allowed or any(len(request.data.getlist(k)) != 1 for k in allowed):
            raise ValidationError({'detail': 'Нужен один файл. Для Word выберите предмет и язык; при добавлении нужен токен проверки.'})
        if not upload or extension not in ('xlsx', 'docx') or not upload.size or upload.size > MAX_BYTES:
            raise ValidationError({'file': f'Загрузите один файл .xlsx или .docx до {MAX_BYTES // 1024} КБ.'})
        if extension == 'docx':
            subject = request.data['subject']
            if subject != FULL_MOCK:
                subject = next((label for label, key in SUBJECTS.items() if key == subject), None)
            language = request.data['language']
            if subject is None or language not in ('kk', 'ru'):
                raise ValidationError({'file': 'Для Word выберите предмет и язык вопросов.'})
            word = (subject, language)
        raw = upload.read()
        identity = {'author': request.user.pk, 'file': sha256(raw).hexdigest()}
        if word is not None:
            identity.update({'format': 'docx', 'subject': word[0], 'language': word[1]})
        if self.confirm:
            try:
                approved = signing.loads(request.data['token'], salt=SALT, max_age=1800)
            except (signing.BadSignature, TypeError, AttributeError):
                raise ValidationError({'token': 'Повторите проверку файла.'})
            if any(approved.get(k) != v for k, v in identity.items()) or (word is None and approved.get('format')):
                raise ValidationError({'token': 'Файл, автор или параметры изменились. Повторите проверку.'})
        rows, errors = _parse(raw, word=word)
        if self.confirm:
            if errors or approved['data'] != checksum([data for _, _, data in rows]):
                raise ValidationError({'token': 'Данные изменились. Повторите проверку файла.'})
            return _commit(request.user, rows, approved['skip'])

        create, skip = _plan(request.user, rows, errors)
        invalid = {e['row'] for e in errors}
        result = {'errors': errors, 'create': len(create), 'skip': len(skip),
                  'rows': [{'row': n, 'data': data, 'action': 'skip' if n in skip else 'create'}
                           for n, _, data in rows if n not in invalid]}
        if not errors:
            result['token'] = signing.dumps({
                **identity, 'data': checksum([data for _, _, data in rows]), 'skip': skip,
            }, salt=SALT)
        return Response(result, status=400 if errors else 200)


class BankImportConfirm(BankImportPreview):
    confirm = True


@transaction.atomic
def _commit(user, rows, previously_skipped):
    # Same lock order as BankList.create. Recheck after any concurrent import.
    get_user_model().objects.select_for_update().get(pk=user.pk)
    errors = []
    create, skip = _plan(user, rows, errors, lock=True)
    if errors or not set(previously_skipped).issubset(skip):
        return Response({'detail': 'Банк изменился. Проверьте файл заново.', 'errors': errors}, status=409)
    created = []
    for _, key, data in create:
        attrs = data.copy()
        if 'image_data' in attrs:
            attrs['image'] = QuestionImage.objects.create(content=base64.b64decode(attrs.pop('image_data')))
        question = BankQuestion.objects.create(owner=user, **attrs)
        BankCreateReceipt.objects.create(owner=user, request_id=key, fingerprint=checksum(data),
                                         response=dict(BankSerializer(question).data))
        created.append(question.pk)
    return Response({'created': len(created), 'ids': created, 'skipped': len(skip)},
                    status=201 if created else 200)
