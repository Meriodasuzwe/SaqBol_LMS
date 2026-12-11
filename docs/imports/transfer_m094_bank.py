"""One reviewed content batch; not an application API or a general bank importer.

Run through manage.py shell with execute(package, apply=False) first.
Only BankQuestion and the existing BankCreateReceipt may be written.
No source switch, Quiz edit, deletion or attempt operation is performed.
"""
import hashlib
import json
from collections import Counter
from types import SimpleNamespace
from uuid import NAMESPACE_URL, uuid5

PACKAGE_ID = 'm094-bank-kk-20261211-v1'
FIELDS = {'subject', 'topic', 'language', 'usage', 'exam_topic_code', 'difficulty', 'text', 'explanation', 'choices'}


class TransferConflict(ValueError):
    pass


def checksum(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def source_payload(question):
    return {'subject': question.kt_subject, 'text': question.text, 'explanation': question.explanation or '',
            'choices': list(question.choices.order_by('id').values('text', 'is_correct'))}


def validate(package):
    from quizzes.exam_blueprint import TOPIC_RULES, VERSION
    from quizzes.exam_bank_selection import validate_candidate
    from quizzes.question_bank import BankSerializer
    if package.get('schema_version') != 1 or package.get('package_id') != PACKAGE_ID or package.get('blueprint_version') != VERSION:
        raise TransferConflict('package: wrong schema, identity or blueprint')
    if package.get('source_quiz_id') != 118 or package.get('source_package_id') != 'm094-profile-kk-saqbol-20261112-v1':
        raise TransferConflict('source: unexpected fixed source')
    source_ids = [q['id'] for q in package['source_questions']]
    expected_ids = {f'ALG-{i:03}' for i in range(1, 31)} | {f'DB-{i:03}' for i in range(1, 21)}
    if len(source_ids) != 50 or set(source_ids) != expected_ids:
        raise TransferConflict('source_questions: expected the original 30+20 exactly once')
    items = package['items']
    if len(items) != 60 or len({item['id'] for item in items}) != 60:
        raise TransferConflict('items: expected 60 distinct editorial items')
    inherited = [item['origin'].get('source_id') for item in items if item['origin']['kind'] != 'authored']
    if len(inherited) != 50 or set(inherited) != expected_ids:
        raise TransferConflict('origin: every original position must be accounted for exactly once')
    source_digests = {q['id']: q['digest'] for q in package['source_questions']}
    counts = Counter()
    texts = set()
    validated = []
    for item in items:
        key, body = item['id'], item['payload']
        if set(body) != FIELDS or body['language'] != 'kk' or body['usage'] != 'exam':
            raise TransferConflict(f'{key}: unexpected payload fields/language/usage')
        if item['origin']['kind'] not in ('source', 'revision', 'replacement', 'authored'):
            raise TransferConflict(f'{key}.origin: unknown kind')
        if item['origin']['kind'] != 'authored' and item['origin']['source_digest'] != source_digests[item['origin']['source_id']]:
            raise TransferConflict(f'{key}.origin: source digest differs')
        serializer = BankSerializer(data=body)
        if not serializer.is_valid():
            raise TransferConflict(f'{key}: invalid fields {sorted(serializer.errors)}')
        try:
            validate_candidate(SimpleNamespace(**body))
        except Exception as error:
            raise TransferConflict(f'{key}: candidate validation failed ({type(error).__name__})') from error
        rule = next(r for r in TOPIC_RULES if r['code'] == body['exam_topic_code'])
        if body['topic'] != rule['title']:
            raise TransferConflict(f'{key}.topic: not the canonical topic title')
        signature = ' '.join(body['text'].split()).casefold()
        if signature in texts:
            raise TransferConflict(f'{key}.text: duplicate statement in package')
        texts.add(signature)
        counts[body['exam_topic_code'], body['difficulty']] += 1
        validated.append((item, serializer.validated_data))
    deficits = [(r['code'], level) for r in TOPIC_RULES for level, n in r['quotas'].items() if counts[r['code'], level] < n]
    if deficits:
        raise TransferConflict(f'quotas: missing {deficits}')
    return validated


def verify_source(package, *, lock=False):
    from quizzes.models import Quiz, Question, QuizImportReceipt
    queries = Quiz.objects.all()
    if lock:
        queries = queries.select_for_update()
    source = queries.get(pk=package['source_quiz_id'])
    if source.mode != 'kt_profile' or source.exam_configuration_key != 'm094_profile_kk_v1' or source.lesson.course.status != 'published':
        raise TransferConflict('source: expected the published fixed KK profile')
    receipt = QuizImportReceipt.objects.get(quiz=source)
    if receipt.package_id != package['source_package_id']:
        raise TransferConflict('source: import receipt differs')
    expected = {item['id']: item['digest'] for item in package['source_questions']}
    manifest = {item['id']: item['question_id'] for item in receipt.manifest['questions']}
    if set(manifest) != set(expected):
        raise TransferConflict('source: manifest composition differs')
    questions = Question.objects.filter(quiz=source).order_by('id')
    if lock:
        questions = questions.select_for_update()
    actual = {q.pk: checksum(source_payload(q)) for q in questions}
    if set(actual) != set(manifest.values()):
        raise TransferConflict('source: question composition differs')
    for key, question_id in manifest.items():
        if actual[question_id] != expected[key]:
            raise TransferConflict(f'{key}: original source has been changed; no writes allowed')
    return source, checksum(actual)


def execute(package, *, apply=False, owner_id=None):
    from django.contrib.auth import get_user_model
    from django.db import connection, transaction
    from django.db.models import Q
    from rest_framework.test import APIRequestFactory, force_authenticate
    from quizzes.models import BankQuestion, BankCreateReceipt
    from quizzes.question_bank import BankList, manager
    from quizzes.exam_bank_selection import BankExamReview, readiness
    validated = validate(package)
    with transaction.atomic():
        if not apply and connection.vendor == 'postgresql':
            with connection.cursor() as cursor:
                cursor.execute('SET TRANSACTION READ ONLY')
        source, source_digest = verify_source(package, lock=apply)
        users = get_user_model()
        author_query = users.objects.only('id', 'role', 'is_active', 'is_staff', 'is_superuser')
        if apply:
            author_query = author_query.select_for_update()
        author = author_query.get(pk=owner_id if owner_id is not None else source.lesson.course.teacher_id)
        if not author.is_active or not (manager(author) or author.role == 'teacher'):
            raise TransferConflict('author: selected owner cannot edit the bank')
        if owner_id is not None and author.pk != source.lesson.course.teacher_id and not manager(author):
            raise TransferConflict('author: explicit different owner must be an active manager')
        reviewer = author if manager(author) else users.objects.filter(Q(is_staff=True) | Q(is_superuser=True) | Q(role='admin'), is_active=True).only('id', 'role', 'is_active', 'is_staff', 'is_superuser').order_by('id').first()
        if reviewer is None:
            raise TransferConflict('review: no active manager; no writes allowed')
        planned = []
        for item, data in validated:
            key = item['id']
            request_id = uuid5(NAMESPACE_URL, f'saqbol/{PACKAGE_ID}/{key}/create')
            receipt = BankCreateReceipt.objects.filter(owner=author, request_id=request_id).first()
            row = None
            if receipt is not None:
                if receipt.fingerprint != checksum(data):
                    raise TransferConflict(f'{key}: receipt content conflict; no overwrite')
                query = BankQuestion.objects.filter(owner=author)
                if apply:
                    query = query.select_for_update()
                row = query.filter(pk=receipt.response['id']).first()
                if row is None or any(getattr(row, field) != item['payload'][field] for field in FIELDS):
                    raise TransferConflict(f'{key}: saved row was edited or removed; no overwrite')
                if row.exam_status != 'approved' or row.revision != 2:
                    raise TransferConflict(f'{key}: review state changed; no automatic reapproval')
            elif BankQuestion.objects.filter(language='kk', text=item['payload']['text']).exists():
                raise TransferConflict(f'{key}: statement already exists outside this batch; no duplicate')
            planned.append((item, request_id, row))
        # The complete batch has passed validation and conflict checks before the first INSERT.
        factory = APIRequestFactory()
        targets = []
        created = 0
        for item, request_id, row in planned:
            if row is None and apply:
                request = factory.post('/api/quizzes/bank/', item['payload'], format='json', HTTP_IDEMPOTENCY_KEY=str(request_id))
                force_authenticate(request, user=author)
                response = BankList.as_view()(request)
                if response.status_code != 201:
                    raise TransferConflict(f'{item["id"]}: create HTTP {response.status_code}; batch rolled back')
                row = BankQuestion.objects.get(pk=response.data['id'])
                request = factory.post(f'/api/quizzes/bank/{row.pk}/exam-review/', {'revision':row.revision, 'action':'approve'}, format='json')
                force_authenticate(request, user=reviewer)
                response = BankExamReview.as_view()(request, pk=row.pk)
                if response.status_code != 200:
                    raise TransferConflict(f'{item["id"]}: review HTTP {response.status_code}; batch rolled back')
                row.refresh_from_db()
                if row.exam_status != 'approved' or row.revision != 2:
                    raise TransferConflict(f'{item["id"]}: review not persisted')
                created += 1
            targets.append({'item_id':item['id'],'bank_id':row.pk if row else None,'request_id':str(request_id)})
        if verify_source(package)[1] != source_digest:
            raise TransferConflict('source: changed during transfer; batch rolled back')
        report = readiness('kk')
        return {'package_id':PACKAGE_ID, 'mode':'apply' if apply else 'dry-run', 'items':len(planned),
                'would_create':sum(row is None for _,_,row in planned), 'created':created,
                'reused':sum(row is not None for _,_,row in planned), 'targets':targets,
                'source_unchanged':True,'source_digest':source_digest,
                'bank_total':BankQuestion.objects.count(),'kk_ready':report['ready'],
                'kk_missing':sum(row['missing'] for row in report['requirements']),
                'quotas':[{'code':r['topic_code'],'level':r['difficulty'],'required':r['required'],'available':r['available'],'missing':r['missing']} for r in report['requirements']]}