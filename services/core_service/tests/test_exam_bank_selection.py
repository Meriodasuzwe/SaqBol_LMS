"""Artificial pool and real APIs. No production content or working database."""
from collections import Counter
from copy import deepcopy
from uuid import uuid4
import pytest
from django.contrib.auth import get_user_model
from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from rest_framework.test import APIClient
from quizzes.exam_blueprint import VERSION, TOPIC_RULES
from quizzes.exam_bank_selection import readiness, select_profile_content
from quizzes.models import BankQuestion, ExamAttempt, ExamDraft, Quiz, Result

pytestmark = pytest.mark.django_db
BANK = '/quizzes/bank/'

@pytest.fixture
def graph():
    assert connection.vendor == 'sqlite' and 'memory' in str(connection.settings_dict['NAME'])
    users = get_user_model()
    author = users.objects.create_user(username='synthetic_pool_author', role='teacher')
    admin = users.objects.create_user(username='synthetic_pool_admin', role='admin')
    student = users.objects.create_user(username='synthetic_pool_student', role='student')
    client = APIClient(); client.force_authenticate(author)
    return client, author, admin, student

def question_body(code='ADS-01', difficulty='A'):
    rule = next(rule for rule in TOPIC_RULES if rule['code'] == code)
    return {'subject':rule['subject'],'topic':rule['title'],'exam_topic_code':code,'difficulty':difficulty,
            'language':'kk','usage':'exam','text':'  Artificial question\n```sql\nSELECT 1;\n```',
            'explanation':'  Artificial explanation\n','choices':[
                {'id':str(uuid4()),'text':' A\n','is_correct':True},
                {'id':str(uuid4()),'text':'B','is_correct':False}]}

def populate(author, *, surplus=2):
    rows = []
    for rule in TOPIC_RULES:
        for level, count in rule['quotas'].items():
            for i in range(count+surplus):
                body = question_body(rule['code'], level)
                body['text'] += f'\nArtificial extra {i}'
                rows.append(BankQuestion(owner=author, **body, exam_status='approved'))
    BankQuestion.objects.bulk_create(rows)
    return rows


def test_readiness_reuses_only_unchanged_validations(graph):
    from unittest.mock import patch
    from quizzes import exam_bank_selection as bank
    row = populate(graph[1], surplus=0)[0]
    with patch.object(bank, 'validate_candidate', wraps=bank.validate_candidate) as validate:
        assert readiness('kk')['ready']
        validate.reset_mock()
        assert readiness('kk')['ready']
        assert not validate.called
        # Bulk writes can bypass revision and updated_at, including in imports.
        BankQuestion.objects.filter(pk=row.pk).update(choices=[])
        assert not readiness('kk')['ready']
        assert validate.call_count == 1
        BankQuestion.objects.filter(pk=row.pk).update(choices=row.choices, exam_status='draft')
        assert not readiness('kk')['ready']
        BankQuestion.objects.filter(pk=row.pk).update(exam_status='approved')
        assert readiness('kk')['ready']


def test_illustration_survives_replacement_and_is_private(graph, settings):
    import base64
    from io import BytesIO
    from PIL import Image
    from quizzes.models import QuestionImage

    def picture(color):
        buffer = BytesIO()
        Image.new('RGB', (80, 40), color).save(buffer, 'PNG')
        return base64.b64encode(buffer.getvalue()).decode()

    client, author, admin, student = graph
    config = 'm094_profile_kk_v1'
    settings.EXAM_SOURCE_MODES = {config: 'question_bank'}
    for invalid in ['broken', 'YWJj', False, 'X' * 700001]:
        assert client.post(BANK, dict(question_body(), image_data=invalid), format='json').status_code == 400
    body = dict(question_body(), image_data=picture('blue'))
    assert client.post(BANK, dict(body, usage='both'), format='json').status_code == 400
    assert not QuestionImage.objects.exists()
    populate(author, surplus=0)[0].delete()
    key = str(uuid4())
    for status in [201, 200]:
        created = client.post(BANK, body, format='json', HTTP_IDEMPOTENCY_KEY=key)
        assert created.status_code == status, created.data
    assert QuestionImage.objects.count() == 1
    row = created.json()
    assert 'image_data' not in row
    url = BANK + str(row['id']) + '/'
    path = BANK + 'images/' + row['image_id'] + '/'
    original = client.get(path).json()['webp']
    assert Image.open(BytesIO(base64.b64decode(original))).format == 'WEBP'
    client.force_authenticate(admin)
    assert client.post(url+'exam-review/', {'revision':1,'action':'approve'}, format='json').status_code == 200
    client.force_authenticate(student)
    assert client.get(path).status_code == 404
    started = client.post('/exams/attempts/', {'configuration_id':config,'request_id':str(uuid4())}, format='json')
    assert started.status_code == 201, started.data
    attempt = started.json()['id']
    endpoint = '/exams/attempts/' + attempt + '/'
    scoped = path + '?attempt=' + attempt
    assert client.get(scoped).json()['webp'] == original
    client.force_authenticate(author)
    assert client.get(scoped).status_code == 404
    updated = client.patch(url, {'revision':2, 'image_data':picture('red')}, format='json').json()
    assert updated['exam_status']=='draft' and updated['image_id'] != row['image_id']
    replacement = BANK + 'images/' + updated['image_id'] + '/'
    assert client.get(replacement).json()['webp'] != original
    assert client.patch(url, {'revision':3,'text':'New text'}, format='json').json()['image_id']==updated['image_id']
    assert client.patch(url, {'revision':4,'image_data':None}, format='json').json()['image_id'] is None
    client.force_authenticate(student)
    assert client.get(replacement+'?attempt='+attempt).status_code==404
    assert client.post(endpoint+'finish/', {'request_id':str(uuid4()),'answers':[],'revision':0}, format='json').status_code==200
    for data in [started.json(), client.get(endpoint+'review/').json()]:
        assert [q['image_id'] for s in data['sections'] for q in s['questions'] if q.get('image_id')] == [row['image_id']]
    assert client.get(scoped).json()['webp']==original

def test_bulk_review_full_page_filters_readiness_and_withdraw(graph):
    client, author, admin, _ = graph
    populate(author, surplus=0)
    BankQuestion.objects.update(exam_status='draft')
    BankQuestion.objects.create(owner=author, **dict(question_body(), usage='training'))
    client.force_authenticate(admin)
    query = {'exam_status':'draft', 'for_exam':'true', 'page_size':50}
    questions = client.get(BANK, query).json()['results']
    assert len(questions) == 50 and not readiness('kk')['ready']
    subset = client.get(BANK, dict(query, exam_topic_code='ADS-01', difficulty='A')).json()
    assert subset['count'] == 2
    items = [{'id': q['id'], 'revision': q['revision']} for q in questions]
    url = BANK + 'exam-review/'
    result = client.post(url, {'action':'approve', 'items':items}, format='json')
    assert result.status_code == 200 and result.data['status'] == 'approved'
    assert len(result.data['items']) == 50 and readiness('kk')['ready']
    assert client.get(BANK, query).json()['count'] == 0
    assert client.post(url, {'action':'approve', 'items':items}, format='json').status_code == 409
    assert BankQuestion.objects.filter(exam_status='approved', revision=2).count() == 50
    withdrawn = client.post(url, {'action':'withdraw', 'items':result.data['items'][:2]}, format='json')
    assert withdrawn.status_code == 200 and not readiness('kk')['ready']
    assert BankQuestion.objects.filter(exam_status='draft', revision=3).count() == 2
    assert not ExamAttempt.objects.exists()


@pytest.mark.parametrize('problem', ['stale','missing','training','unclassified','duplicate','bool','extra','empty','large'])
def test_bulk_review_never_partially_approves(graph, problem):
    client, author, admin, _ = graph
    first, second = [BankQuestion.objects.create(owner=author, **question_body()) for _ in range(2)]
    client.force_authenticate(admin)
    items = [{'id': first.pk, 'revision':1}, {'id':second.pk, 'revision':1}]
    if problem == 'stale': BankQuestion.objects.filter(pk=second.pk).update(revision=2)
    if problem == 'missing': items[1]['id'] += 100
    if problem == 'training': BankQuestion.objects.filter(pk=second.pk).update(usage='training')
    if problem == 'unclassified': BankQuestion.objects.filter(pk=second.pk).update(difficulty='')
    if problem == 'duplicate': items.append(items[0])
    if problem == 'bool': items[1]['revision'] = True
    if problem == 'extra': items[0]['text'] = 'change'
    if problem == 'empty': items = []
    if problem == 'large': items = [{'id':i+1,'revision':1} for i in range(51)]
    result = client.post(BANK+'exam-review/', {'action':'approve','items':items}, format='json')
    assert result.status_code == (409 if problem in ('stale', 'missing') else 400)
    if problem == 'stale': assert result.data['stale'] == [second.pk]
    if problem in ('training','unclassified'): assert result.data['invalid'] == [second.pk]
    assert not BankQuestion.objects.exclude(exam_status='draft').exists()
    first.refresh_from_db()
    assert first.revision == 1


def test_transcribed_specification_totals_and_normalization_quota():
    counts = Counter()
    for rule in TOPIC_RULES:
        for level,count in rule['quotas'].items(): counts[rule['subject'],level] += count
    assert counts == {('first_subject','A'):9,('first_subject','B'):12,('first_subject','C'):9,
                      ('second_subject','A'):5,('second_subject','B'):9,('second_subject','C'):6}
    assert len(TOPIC_RULES) == 26
    assert next(r for r in TOPIC_RULES if r['code']=='DB-15')['quotas'] == {'C':2}
    assert next(r for r in TOPIC_RULES if r['code']=='ADS-06')['quotas'] == {'A':1,'B':1,'C':1}

def test_bank_classification_review_and_edit_reset_use_real_endpoints(graph):
    client, author, admin, student = graph
    body = question_body()
    saved = client.post(BANK, body, format='json')
    assert saved.status_code == 201, saved.data
    row = saved.json(); assert row['exam_status'] == 'draft'
    review = BANK+str(row['id'])+'/exam-review/'
    assert client.post(review, {'revision':1,'action':'approve'}, format='json').status_code == 403
    client.force_authenticate(admin)
    approved = client.post(review, {'revision':1,'action':'approve'}, format='json')
    assert approved.status_code == 200 and approved.data['revision'] == 2 and approved.data['exam_status'] == 'approved'
    assert client.post(review, {'revision':1,'action':'withdraw'}, format='json').status_code == 400
    client.force_authenticate(author)
    changed = client.patch(BANK+str(row['id'])+'/', {'revision':2,'text':'Changed artificial text'}, format='json')
    assert changed.status_code == 200 and changed.data['exam_status'] == 'draft' and changed.data['revision'] == 3
    client.force_authenticate(admin)
    assert client.post(review, {'revision':2,'action':'approve'}, format='json').status_code == 400

@pytest.mark.parametrize('field,value', [('exam_topic_code','DB-15'),('exam_topic_code','UNKNOWN'),('difficulty','C'),('difficulty',1),('exam_topic_code',None),('exam_status','approved')])
def test_invalid_or_self_approved_classification_rejected(graph, field, value):
    client, author, admin, student = graph
    body = question_body(); body[field] = value
    assert client.post(BANK, body, format='json').status_code == 400
    assert BankQuestion.objects.count() == 0

def test_legacy_request_is_compatible_but_cannot_enter_pool_unclassified(graph):
    client, author, admin, student = graph
    body = question_body(); body.pop('difficulty'); body.pop('exam_topic_code')
    created = client.post(BANK,body,format='json')
    assert created.status_code == 201 and created.data['exam_status'] == 'draft'
    client.force_authenticate(admin)
    assert client.post(BANK+str(created.data['id'])+'/exam-review/', {'revision':1,'action':'approve'}, format='json').status_code == 400
    assert not readiness('kk')['ready']

@pytest.mark.parametrize('role', ['student','teacher','anonymous'])
def test_pool_keys_and_review_are_private_to_managers(graph, role):
    client, author, admin, student = graph
    row = BankQuestion.objects.create(owner=author, **question_body())
    client.force_authenticate(student if role=='student' else author if role=='teacher' else None)
    batch = {'action':'approve', 'items':[{'id':row.pk, 'revision':1}]}
    assert client.post(BANK+'exam-review/', batch, format='json').status_code in (401,403)
    assert client.get(BANK+'exam-pool/', {'language':'kk'}).status_code in (401,403)
    assert client.post(BANK+'exam-selection/', {'language':'kk'}, format='json').status_code in (401,403)
    assert client.post(BANK+str(row.pk)+'/exam-review/', {'revision':1,'action':'approve'}, format='json').status_code in (401,403)

def test_readiness_reports_exact_deficit_not_another_difficulty(graph):
    client, author, admin, student = graph
    populate(author)
    BankQuestion.objects.filter(exam_topic_code='ADS-01',difficulty='A').delete()
    report = readiness('kk')
    assert not report['ready']
    deficits = [r for r in report['requirements'] if r['missing']]
    assert len(deficits) == 1 and deficits[0]['topic_code']=='ADS-01' and deficits[0]['difficulty']=='A'
    assert deficits[0]['required']==2 and deficits[0]['available']==0 and deficits[0]['missing']==2
    client.force_authenticate(admin)
    response = client.post(BANK+'exam-selection/', {'language':'kk'}, format='json')
    assert response.status_code == 400 and response.data['code']=='insufficient_exam_pool'
    assert response.data['deficits'] == deficits
    assert not ExamAttempt.objects.exists() and not ExamDraft.objects.exists()

def test_random_selection_matches_every_quota_and_preserves_content(graph):
    client, author, admin, student = graph
    rows = populate(author)
    client.force_authenticate(admin)
    counts = [m.objects.count() for m in (BankQuestion,ExamAttempt,ExamDraft,Quiz,Result)]
    response = client.post(BANK+'exam-selection/', {'language':'kk'}, format='json')
    assert response.status_code == 200 and response.data['preview_only'] is True
    snap = response.json()['content_snapshot']; selected = snap['questions']
    assert snap['blueprint_version'] == VERSION and len(selected)==50
    assert len({q['source_bank_id'] for q in selected}) == 50
    assert [q['section_id'] for q in selected] == ['first_subject']*30+['second_subject']*20
    actual = Counter((q['exam_topic_code'],q['difficulty']) for q in selected)
    expected = {(r['code'],level):count for r in TOPIC_RULES for level,count in r['quotas'].items()}
    assert actual == expected
    by_id = {r.pk:r for r in rows}
    for q in selected:
        row = by_id[q['source_bank_id']]
        assert q['text'] == row.text and q['explanation'] == row.explanation
        assert [c['text'] for c in q['choices']] == [c['text'] for c in row.choices]
        assert q['source_revision'] == row.revision
    assert [m.objects.count() for m in (BankQuestion,ExamAttempt,ExamDraft,Quiz,Result)] == counts
    frozen = deepcopy(snap)
    BankQuestion.objects.all().update(text='Later bank edit')
    assert snap == frozen

def test_selection_uses_alternative_candidates_without_claiming_every_run_unique(graph):
    client, author, admin, student = graph
    populate(author)
    class TailSampler:
        def sample(self, rows, count): return rows[-count:]
        def shuffle(self, rows): rows.reverse()
    content = select_profile_content('kk', rng=TailSampler())
    selected = {q['source_bank_id'] for q in content['questions']}
    for rule in TOPIC_RULES:
        for level,count in rule['quotas'].items():
            ids = list(BankQuestion.objects.filter(exam_topic_code=rule['code'],difficulty=level).order_by('pk').values_list('pk',flat=True))
            assert set(ids[-count:]) <= selected and not set(ids[:-count]) & selected

@pytest.mark.parametrize('reason', ['draft','language','training','invalid'])
def test_ineligible_or_invalid_questions_never_fill_missing_bucket(graph, reason):
    client, author, admin, student = graph
    populate(author)
    bucket = BankQuestion.objects.filter(exam_topic_code='DB-15')
    if reason=='draft': bucket.update(exam_status='draft')
    elif reason=='language': bucket.update(language='ru')
    elif reason=='training': bucket.update(usage='training')
    else: bucket.update(choices=[])
    report = readiness('kk')
    assert not report['ready']
    assert next(r for r in report['requirements'] if r['topic_code']=='DB-15')['missing']==2
    assert bool(report['invalid_approved_questions']) == (reason=='invalid')

@pytest.mark.parametrize('payload', [{}, [], {'language':'en'}, {'language':'kk','seed':1}])
def test_selection_contract_rejects_invalid_request(graph, payload):
    client, author, admin, student = graph; client.force_authenticate(admin)
    assert client.post(BANK+'exam-selection/',payload,format='json').status_code == 400
    assert not ExamAttempt.objects.exists()

@pytest.mark.django_db(transaction=True)
def test_migration_preserves_old_rows_without_guessing_classification():
    executor = MigrationExecutor(connection); targets = executor.loader.graph.leaf_nodes()
    try:
        executor.migrate([('quizzes','0012_bankcreatereceipt')])
        old = MigrationExecutor(connection).loader.project_state([('quizzes','0012_bankcreatereceipt')]).apps
        user = get_user_model().objects.create_user(username='synthetic_unclassified_legacy',role='teacher')
        row = old.get_model('quizzes','BankQuestion').objects.create(owner_id=user.pk,subject='first_subject',topic='Графы',language='kk',usage='exam',text='Artificial old content',explanation='Old explanation',choices=[],revision=7)
        MigrationExecutor(connection).migrate(targets)
        current = BankQuestion.objects.get(pk=row.pk)
        assert current.topic=='Графы' and current.text=='Artificial old content' and current.revision==7
        assert current.exam_topic_code==current.difficulty=='' and current.exam_status=='draft'
    finally:
        MigrationExecutor(connection).migrate(targets)


def test_current_frontend_put_keeps_working_and_clears_stale_classification(graph):
    client, author, admin, student = graph
    body = question_body()
    saved = client.post(BANK,body,format='json').json()
    client.force_authenticate(admin)
    reviewed = client.post(BANK+str(saved['id'])+'/exam-review/', {'revision':1,'action':'approve'}, format='json').json()
    client.force_authenticate(author)
    # Exact legacy shape from frontend payload(): no new fields or status.
    legacy = {k:v for k,v in body.items() if k not in ('exam_topic_code','difficulty')}
    legacy.update(revision=reviewed['revision'],subject='second_subject',topic='New artificial database topic')
    response = client.put(BANK+str(saved['id'])+'/',legacy,format='json')
    assert response.status_code == 200, response.data
    assert response.data['exam_topic_code']==response.data['difficulty']==''
    assert response.data['exam_status']=='draft'


def test_metadata_reports_review_permission_from_server_identity(graph):
    client, author, admin, student = graph
    assert client.get(BANK+'topics/').json()['can_review_exam_bank'] is False
    client.force_authenticate(admin)
    metadata=client.get(BANK+'topics/').json()
    assert metadata['can_review_exam_bank'] is True and len(metadata['exam_blueprint']['topics'])==26
    client.force_authenticate(student)
    assert client.get(BANK+'topics/').status_code==403


@pytest.mark.parametrize('practice', [False, True])
def test_scientific_attempt_keeps_materials_and_scores_four_sections(graph, settings, practice):
    from quizzes.common_subjects import TOPICS
    from quizzes.models import BankMaterial

    client, author, _, student = graph
    config = 'm094_scientific_kk_v1'
    settings.EXAM_SOURCE_MODES = {config: 'question_bank'}
    populate(author, surplus=0)
    client.force_authenticate(student)
    url = '/exams/attempts/'
    start = {'configuration_id': config, 'request_id': str(uuid4())}
    assert client.post(url, start, format='json').status_code == 400

    def add(subject, topic, levels, size=None, audio=False):
        language = 'en' if subject == 'english' else 'kk'
        material = None
        for index, level in enumerate(levels):
            if size and index % size == 0:
                material = BankMaterial.objects.create(
                    owner=author, title='Synthetic', topic_code=topic, language=language,
                    audio=str(index).encode() if audio else None, content_type='audio/mpeg' if audio else '',
                    passage='' if audio else 'Reading ' + str(index))
            body = question_body()
            body.update(subject=subject, language=language, material=material, exam_topic_code=topic,
                        difficulty=level, text=f'{topic} {index}', exam_status='approved')
            body['choices'].extend([{'id': str(uuid4()), 'text': x, 'is_correct': False} for x in 'CD'])
            BankQuestion.objects.create(owner=author, **body)

    add('english', 'EN-LISTEN', [''] * 16, 8, True)
    add('english', 'EN-READ', [''] * 16, 8)
    add('english', 'EN-GRAM', [''] * 18)
    for rule in TOPICS:
        if rule['subject'] == 'readiness':
            levels = [level for level, count in rule['quotas'].items() for _ in range(count)]
            add('readiness', rule['code'], levels, 3 if rule['code'] in ('TGO-05', 'TGO-06') else None)

    res = client.post(url, start, format='json')
    assert res.status_code == 201, res.content
    data = res.json()
    assert b'correct_choice_ids' not in res.content and b'explanation' not in res.content
    assert [len(s['questions']) for s in data['sections']] == [50, 30, 30, 20]
    assert len(data['materials']) == 8
    questions = [q for s in data['sections'] for q in s['questions']]
    assert len({q['id'] for q in questions}) == 130
    counts = Counter(q['material_id'] for q in questions if 'material_id' in q)
    assert sorted(counts.values()) == [3]*4 + [8]*4
    path = url + data['id'] + '/'
    audio = path + 'audio/' + questions[0]['material_id'] + '/'
    recording = client.get(audio).content
    assert recording in (b'0', b'8')
    client.force_authenticate(author)
    assert client.get(audio).status_code == 404
    client.force_authenticate(student)
    BankQuestion.objects.filter(subject__in=['english', 'readiness']).delete()
    BankMaterial.objects.all().delete()
    assert client.get(audio).content == recording
    assert client.get(path).json()['materials'] == data['materials']
    answers = [dict(question_id=q['id'], choice_ids=[q['choices'][0]['id']]) for q in questions]
    if practice:
        for answer in answers[:80]:
            answer['choice_ids'] = []
        finish = dict(request_id=str(uuid4()), revision=0, answers=answers)
        assert client.post(path+'finish/', finish, format='json').status_code == 200
        progress = '/exams/progress/'
        topics = client.get(progress).json()['groups'][0]['topics']
        assert len(topics) == 9
        for topic in topics:
            key = {'practice_key': topic['practice_key']}
            route = '/exams/practice/'
            batch = client.post(route, key, format='json').json()
            items = batch['questions']
            assert len(items) == topic['practice_count']
            assert all('correct_choice_ids' not in q and 'explanation' not in q for q in items)
            if topic['topic_code'] in ('EN-LISTEN', 'EN-READ', 'TGO-05', 'TGO-06'):
                ids = {q['material_id'] for q in items}
                assert len(ids) == {'TGO-05': 3, 'TGO-06': 1}.get(topic['topic_code'], 2)
                assert batch['materials'] == {data['id']: {mid: data['materials'][mid] for mid in ids}}
                assert all(q['attempt_id'] == data['id'] for q in items)
            else:
                assert not batch['materials']
            picked = [dict(question_id=q['id'], choice_ids=[q['choices'][0]['id']]) for q in items[:-1]]
            checked = client.post(route+'check/', dict(**key, answers=picked), format='json').json()
            assert checked['remaining_count'] == 1
            retry = client.post(route, {'practice_key': checked['remaining_key']}, format='json').json()
            assert [q['text'] for q in retry['questions']] == [items[-1]['text']]
            if batch['materials']:
                assert list(retry['materials'][data['id']]) == [items[-1]['material_id']]
        assert client.get(audio).content == recording
        assert all(t['remaining_count'] == 1 for t in client.get(progress).json()['groups'][0]['topics'])
        assert client.get(path+'result/').json()['result']['grading']['earned_points'] == 70
        client.force_authenticate(author)
        assert client.post(route, key, format='json').status_code == 404
        return
    payload = dict(request_id=str(uuid4()), revision=0, answers=answers)
    assert client.patch(path+'answers/', payload, format='json').status_code == 200
    payload.update(request_id=str(uuid4()), revision=1)
    for _ in range(2):
        result = client.post(path+'finish/', payload, format='json').json()['result']
        assert result['grading']['earned_points'] == result['grading']['max_points'] == 150
    assert Result.objects.get().scoring_mode == Result.SCIENTIFIC
    history = client.get('/exams/progress/').json()['groups']
    assert len(history) == 1
    assert history[0]['configuration_id'] == config
    assert history[0]['format'] == 'scientific' and history[0]['max_points'] == 150
    assert history[0]['latest_sections'] == dict(english=50, readiness=30, first_subject=30, second_subject=40)
    assert history[0]['attempts'][0]['earned_points'] == 150
    assert client.get(path+'review/').json()['materials'] == data['materials']


def test_practice_accepts_ten_grammar_sets_without_raising_course_limit():
    from quizzes.exam_practice import PracticeSubmissionSerializer
    from quizzes.exam_serializers import PracticeCheckSerializer
    from quizzes.serializers import QuizSubmissionSerializer

    answers = [{'question_id': i, 'choice_ids': []} for i in range(1, 181)]
    assert PracticeCheckSerializer(data={'practice_key': 'example', 'answers': answers}).is_valid()
    assert PracticeSubmissionSerializer(data={'answers': answers}).is_valid()
    assert not QuizSubmissionSerializer(data={'answers': answers[:51]}).is_valid()
    assert not PracticeSubmissionSerializer(data={'answers': answers + [{'question_id': 181, 'choice_ids': []}]}).is_valid()
