"""Bank validation and selection for exam starts and editorial previews."""
from collections import defaultdict
from copy import deepcopy
from functools import lru_cache
import json
from random import SystemRandom
from django.db import connection, transaction
from django.utils import timezone
from django.shortcuts import get_object_or_404
from rest_framework.exceptions import APIException, ValidationError
from rest_framework.permissions import BasePermission, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from .exam_blueprint import VERSION, TOPIC_RULES, classification_error
from .exam_pool import candidates, checked_versions, load_selection, mark_checked
from .models import BankMaterial, BankQuestion
from .question_bank import BankSerializer, manager
from .kt_variant_import import _display_text, PackageError
from .grading import calculate_kt_profile_score


class InsufficientExamPool(APIException):
    status_code = 400

    def __init__(self, report):
        # Keep deficit counts numeric in the API, rather than coercing them to
        # ErrorDetail strings as ordinary serializer validation does.
        self.detail = {'code':'insufficient_exam_pool','blueprint_version':VERSION,
                       'deficits':[r for r in report['requirements'] if r['missing']],
                       'invalid_approved_questions':report['invalid_approved_questions']}


class CanReviewExamBank(BasePermission):
    def has_permission(self, request, view):
        return request.user.is_authenticated and manager(request.user)


def validate_candidate(row, *, materials=None):
    if row.subject not in ('english', 'readiness'):
        error = classification_error(row.subject, row.exam_topic_code, row.difficulty, complete=True)
        if error:
            raise ValidationError({'exam_topic_code': error})
    if row.usage not in ('exam','both'):
        raise ValidationError({'usage':'Вопрос должен быть предназначен для пробников или обоих режимов.'})
    fields = ('material_id','subject','topic','language','usage','text','explanation','choices','exam_topic_code','difficulty')
    context = {} if materials is None else {'bank_materials': materials}
    serializer = BankSerializer(data={key:getattr(row,key) for key in fields}, context=context)
    serializer.is_valid(raise_exception=True)
    try:
        _display_text(row.text, 'text')
        _display_text(row.explanation, 'explanation', empty=True)
        for option in row.choices:
            _display_text(option['text'], 'choices.text', limit=255)
    except PackageError as error:
        raise ValidationError({'format':str(error)}) from error


@lru_cache(maxsize=4096)
def _validate_content(subject, topic, language, usage, text, explanation, choices_json,
                      exam_topic_code, difficulty, material_id, material_metadata):
    # Only successful validations are memoized. Include every validation input,
    # even for bulk updates that bypass revision and updated_at.
    row = BankQuestion(subject=subject, topic=topic, language=language, usage=usage,
                       text=text, explanation=explanation, choices=json.loads(choices_json),
                       exam_topic_code=exam_topic_code, difficulty=difficulty, material_id=material_id)
    materials = {}
    if material_metadata:
        code, lang = material_metadata
        materials[material_id] = BankMaterial(pk=material_id, topic_code=code, language=lang)
    validate_candidate(row, materials=materials)


def checked_candidates(query, *, lock):
    # Django has no FOR SHARE API. Keep the ordered, parameterized queryset
    # and hold a shared lock until the snapshot commits. Edits still wait.
    if lock and connection.vendor == 'postgresql':
        if connection.get_autocommit():
            raise transaction.TransactionManagementError('Bank selection requires a transaction')
        sql, params = query.query.sql_with_params()
        query = BankQuestion.objects.raw(sql + ' FOR SHARE', params)
    elif lock:
        query = query.select_for_update()
    rows = list(query)
    verified = checked_versions(rows) if lock else {}
    ids = {row.material_id for row in rows if row.material_id and verified.get(row.pk) != row.revision}
    materials = BankMaterial.objects.only('topic_code', 'language').in_bulk(ids)
    for row in rows:
        if verified.get(row.pk) == row.revision:
            yield row, None
            continue
        material = materials.get(row.material_id)
        metadata = (material.topic_code, material.language) if material else None
        try:
            choices = json.dumps(row.choices, ensure_ascii=False)
            if len(row.text) + len(row.explanation) + len(choices) > 8192:
                validate_candidate(row, materials=materials)
            else:
                _validate_content(row.subject, row.topic, row.language, row.usage, row.text,
                                  row.explanation, choices, row.exam_topic_code, row.difficulty,
                                  row.material_id, metadata)
        except ValidationError as error:
            yield row, error.detail
        else:
            yield row, None


def language_or_error(language):
    if type(language) is not str or language not in ('ru','kk'):
        raise ValidationError({'language':'Нужен язык ru или kk.'})
    return language


def _profile_query(language):
    language_or_error(language)
    return BankQuestion.objects.filter(subject__in=('first_subject', 'second_subject'), language=language, usage__in=('exam','both'), exam_status='approved').order_by('pk')


def pool(language, *, counts_only=False):
    buckets, counts, invalid = candidates(_profile_query(language), language, common=False, counts_only=counts_only)
    requirements = []
    for rule in TOPIC_RULES:
        for difficulty, required in rule['quotas'].items():
            available = counts[(rule['code'],difficulty)]
            requirements.append({'subject':rule['subject'],'topic_code':rule['code'],'topic_title':rule['title'],
                'difficulty':difficulty,'required':required,'available':available,'missing':max(0,required-available)})
    return buckets, {'blueprint_version':VERSION,'language':language,'ready':all(r['missing']==0 for r in requirements),
                     'requirements':requirements,'invalid_approved_questions':invalid}


def readiness(language):
    return pool(language, counts_only=True)[1]


def _sample_quota(rows, required, last_draw, rng):
    if not last_draw:
        return rng.sample(rows, required)
    # Stable sorting keeps random tie breaks. Rank zero means never issued.
    candidates = list(rows)
    rng.shuffle(candidates)
    candidates.sort(key=lambda row: last_draw.get(row.pk, 0))
    return candidates[:required]


@transaction.atomic
def select_profile_content(language, *, last_draw=None, rng=None):
    """Sample without replacement per topic/level; IDs are local to this snapshot.

    rng is a Python-only test seam. No public seed or answer-key override exists.
    No attempts, results, Quiz or ExamDraft records are created here.
    """
    buckets, report = pool(language)
    if not report['ready']:
        raise InsufficientExamPool(report)
    rng = rng or SystemRandom()
    selected = defaultdict(list)
    for rule in TOPIC_RULES:
        for difficulty, required in rule['quotas'].items():
            rows = buckets[(rule['code'], difficulty)]
            selected[rule['subject']].extend(_sample_quota(rows, required, last_draw, rng))
    draw = [q for rows in selected.values() for q in rows]
    try:
        loaded = load_selection(_profile_query(language), draw, buckets)
    except ValidationError:
        current = readiness(language)
        if not current['ready']:
            raise InsufficientExamPool(current)
        raise
    selected = defaultdict(list)
    for row in loaded:
        selected[row.subject].append(row)
    frozen, keys, next_choice = [], {'first_subject':{},'second_subject':{}}, 1
    for subject in ('first_subject','second_subject'):
        rng.shuffle(selected[subject])
        for number,row in enumerate(selected[subject],1):
            choices, correct, key = [], [], {}
            for option in row.choices:
                choices.append({'id':next_choice,'text':option['text']})
                key[next_choice] = option['is_correct']
                if option['is_correct']: correct.append(next_choice)
                next_choice += 1
            qid = len(frozen)+1
            keys[subject][qid] = key
            frozen.append({'id':qid,'position':qid-1,'number':number,'section_id':subject,
                           'text':row.text,'explanation':row.explanation,'choices':choices,'correct_choice_ids':correct,
                           'source_bank_id':row.pk,'source_revision':row.revision,'exam_topic_code':row.exam_topic_code,
                           'difficulty':row.difficulty,'topic':row.topic})
            if row.image_id:
                frozen[-1]['image_id'] = str(row.image_id)
    calculate_kt_profile_score(keys['first_subject'],keys['second_subject'],[])
    return {'quiz':{'id':None,'title':'M094 — подбор по спецификации 2024'},
            'blueprint_version':VERSION,'language':language,'questions':deepcopy(frozen)}


class BankExamReview(APIView):
    permission_classes = [IsAuthenticated, CanReviewExamBank]

    @transaction.atomic
    def post(self, request, pk):
        data = request.data
        if (type(data) is not dict or set(data) != {'revision','action'}
                or type(data['revision']) is not int or data['revision'] < 1
                or type(data['action']) is not str or data['action'] not in ('approve','withdraw')):
            raise ValidationError({'detail':'Нужны целая revision и action: approve или withdraw.'})
        row = get_object_or_404(BankQuestion.objects.select_for_update(), pk=pk)
        if row.revision != data['revision']:
            raise ValidationError({'revision':'Вопрос изменён. Прочитайте актуальную версию перед проверкой.'})
        if data['action'] == 'approve': validate_candidate(row)
        wanted = 'approved' if data['action'] == 'approve' else 'draft'
        if row.exam_status != wanted:
            row.exam_status = wanted
            row.revision += 1
            row.save(update_fields=['exam_status','revision','updated_at'])
        if wanted == 'approved':
            mark_checked([row])
        return Response(BankSerializer(row).data)


class BankBulkReview(APIView):
    """Moderate an explicit page selection, never an implicit filter."""
    permission_classes = [IsAuthenticated, CanReviewExamBank]

    @transaction.atomic
    def post(self, request):
        data = request.data
        if (type(data) is not dict or set(data) != {'action', 'items'}
                or data['action'] not in ('approve', 'withdraw')
                or type(data['items']) is not list or not 1 <= len(data['items']) <= 50):
            raise ValidationError({'detail': 'Нужны действие и от 1 до 50 вопросов.'})
        versions = {}
        for item in data['items']:
            if (type(item) is not dict or set(item) != {'id', 'revision'}
                    or any(type(v) is not int or not 0 < v < 2**63 for v in item.values())
                    or item['id'] in versions):
                raise ValidationError({'detail': 'Проверьте номера и версии вопросов.'})
            versions[item['id']] = item['revision']

        # Match the lock order used by the exam sampler. Validate the whole
        # selection before writing, including when another reviewer got here first.
        rows = list(BankQuestion.objects.select_for_update().filter(pk__in=versions).order_by('pk'))
        wanted = 'approved' if data['action'] == 'approve' else 'draft'
        stale = set(versions) - {row.pk for row in rows}
        invalid = []
        for row in rows:
            if row.revision != versions[row.pk] or row.exam_status == wanted:
                stale.add(row.pk)
            elif row.usage not in ('exam', 'both'):
                invalid.append(row.pk)
            elif wanted == 'approved':
                try:
                    validate_candidate(row)
                except ValidationError:
                    invalid.append(row.pk)
        if stale or invalid:
            return Response({'stale': sorted(stale), 'invalid': invalid}, status=409 if stale else 400)

        now = timezone.now()
        for row in rows:
            row.exam_status = wanted
            row.revision += 1
            row.updated_at = now
        BankQuestion.objects.bulk_update(rows, ['exam_status', 'revision', 'updated_at'])
        if wanted == 'approved':
            mark_checked(rows)
        return Response({'status': wanted, 'items': [
            {'id': row.pk, 'revision': row.revision} for row in rows
        ]})


class BankExamPool(APIView):
    permission_classes = [IsAuthenticated, CanReviewExamBank]

    def get(self, request):
        if set(request.query_params) != {'language'} or len(request.query_params.getlist('language')) != 1:
            raise ValidationError({'language':'Укажите один язык ru или kk.'})
        return Response(readiness(request.query_params['language']))


class BankExamSelection(APIView):
    permission_classes = [IsAuthenticated, CanReviewExamBank]

    def post(self, request):
        if type(request.data) is not dict or set(request.data) != {'language'}:
            raise ValidationError({'detail':'Нужно только поле language. Это проверка подбора, не старт экзамена.'})
        return Response({'preview_only':True,'content_snapshot':select_profile_content(request.data['language'])})
