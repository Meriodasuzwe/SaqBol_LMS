"""Full training format based on the supplied 50-question English samples."""
from collections import defaultdict
from hashlib import sha256
from random import SystemRandom

from django.db.models import Q
from rest_framework.exceptions import ValidationError

from .common_subjects import TOPICS
from .exam_bank_selection import validate_candidate, _sample_quota
from .models import BankMaterial, BankQuestion, ExamRecording


def _blocks(rows, count, rng, last_draw):
    groups = defaultdict(list)
    for row in rows:
        groups[row.material_id].append(row)
    eligible = [group for group in groups.values() if len(group) >= 8]
    rng.shuffle(eligible)
    if last_draw:
        eligible.sort(key=lambda group: max(last_draw.get(q.pk, 0) for q in group))
    if len(eligible) < count:
        raise ValidationError('Not enough complete English materials')
    return [q for group in eligible[:count] for q in
            sorted(_sample_quota(group, 8, last_draw, rng), key=lambda q: q.pk)]


def _reading_triples(buckets, rule, rng, last_draw):
    # Keep each TGO passage together while satisfying the topic-wide level counts.
    from itertools import combinations_with_replacement

    groups = defaultdict(lambda: defaultdict(list))
    target = tuple(rule['quotas'].get(level, 0) for level in 'ABC')
    for level in 'ABC':
        for row in buckets[rule['code'], level]:
            groups[row.material_id][level].append(row)
    candidates = list(groups.values())
    rng.shuffle(candidates)
    if last_draw:
        candidates.sort(key=lambda group: max(last_draw.get(row.pk, 0)
                                              for rows in group.values() for row in rows))
    plans = {(0, 0, 0): []}
    for group in candidates:
        for used, plan in list(plans.items()):
            for triple in combinations_with_replacement('ABC', 3):
                counts = tuple(triple.count(level) for level in 'ABC')
                total = tuple(a + b for a, b in zip(used, counts))
                if total in plans or any(n > limit for n, limit in zip(total, target)):
                    continue
                if any(len(group[level]) < count for level, count in zip('ABC', counts)):
                    continue
                rows = [q for level, count in zip('ABC', counts)
                        for q in _sample_quota(group[level], count, last_draw, rng)]
                plans[total] = plan + sorted(rows, key=lambda q: q.pk)
                if total == target:
                    return plans[total]
    raise ValidationError('Incomplete TGO passages')


def select_common(language, last_draw=None, *, lock=False):
    rng = SystemRandom()
    rows = BankQuestion.objects.filter(
        Q(subject='english', language='en') | Q(subject='readiness', language=language),
        exam_status='approved', usage='exam',
    ).order_by('pk')
    if lock:
        rows = rows.select_for_update()
    buckets = defaultdict(list)
    for q in rows:
        try:
            validate_candidate(q)
        except ValidationError:
            continue
        if q.exam_topic_code in ('TGO-05', 'TGO-06') and not q.material_id:
            continue
        buckets[q.exam_topic_code, q.difficulty].append(q)

    def take(topic, level, count):
        pool = buckets[topic, level]
        if len(pool) < count:
            raise ValidationError('Incomplete common section')
        return _sample_quota(pool, count, last_draw, rng)

    english = (_blocks(buckets['EN-LISTEN', ''], 2, rng, last_draw)
               + take('EN-GRAM', '', 18)
               + _blocks(buckets['EN-READ', ''], 2, rng, last_draw))
    readiness = []
    for rule in TOPICS:
        if rule['code'] in ('TGO-05', 'TGO-06'):
            readiness.extend(_reading_triples(buckets, rule, rng, last_draw))
        elif rule['subject'] == 'readiness':
            selected = [q for level, count in rule['quotas'].items()
                        for q in take(rule['code'], level, count)]
            readiness.extend(sorted(selected, key=lambda q: (str(q.material_id), q.pk)))
    return english + readiness


def extend_snapshot(content, common):
    profile = content['questions']
    frozen = []
    materials = {}
    numbers = defaultdict(int)
    choice_id = 1 + max(c['id'] for q in profile for c in q['choices'])
    for row in common:
        numbers[row.subject] += 1
        choices, correct = [], []
        for option in row.choices:
            choices.append(dict(id=choice_id, text=option['text']))
            if option['is_correct']:
                correct.append(choice_id)
            choice_id += 1
        q = dict(id=len(profile)+len(frozen)+1, number=numbers[row.subject], section_id=row.subject,
                 text=row.text, explanation=row.explanation, choices=choices, correct_choice_ids=correct,
                 source_bank_id=row.pk, source_revision=row.revision, exam_topic_code=row.exam_topic_code,
                 difficulty=row.difficulty, topic=row.topic)
        if row.image_id:
            q['image_id'] = str(row.image_id)
        if row.material_id:
            key = q['material_id'] = str(row.material_id)
            if key not in materials:
                source = BankMaterial.objects.get(pk=key)
                if source.audio:
                    digest = sha256(source.audio).hexdigest()
                    ExamRecording.objects.get_or_create(digest=digest, defaults={
                        'audio': source.audio, 'content_type': source.content_type})
                    materials[key] = {'recording': digest}
                elif source.passage.strip():
                    materials[key] = {'passage': source.passage}
                else:
                    raise ValidationError('Missing material')
        frozen.append(q)
    content['materials'] = materials
    content['questions'] = frozen + profile
    for position, question in enumerate(content['questions']):
        question['position'] = position


def grade_full(snapshot, answers, sections, payload):
    from .exam_config import SCIENTIFIC_VERSION
    from .grading import calculate_kt_profile_score

    profile = [a for a in payload if any(a['question_id'] in rows for rows in sections.values())]
    result = calculate_kt_profile_score(sections['first_subject'], sections['second_subject'], profile)
    result['scoring_version'] = SCIENTIFIC_VERSION
    for subject, count in [('english', 50), ('readiness', 30)]:
        rows = [q for q in snapshot['questions'] if q['section_id'] == subject]
        if len(rows) != count:
            raise ValidationError('Incomplete section')
        earned = 0
        for q in rows:
            key = q['correct_choice_ids']
            if len(key) != 1 or key[0] not in {choice['id'] for choice in q['choices']}:
                raise ValidationError('Invalid answer key')
            correct = answers.get(str(q['id']), []) == key
            result['questions'][q['id']] = dict(earned_points=int(correct), max_points=1, is_correct=correct)
            earned += int(correct)
        result['sections'][subject] = dict(earned_points=earned, max_points=count, total_questions=count)
        result['earned_points'] += earned
        result['max_points'] += count
    return result
