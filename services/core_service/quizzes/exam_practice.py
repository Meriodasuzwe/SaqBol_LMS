"""Practice from frozen exams. Only corrections are written, never exam scores."""
from django.core import signing
from django.db import transaction
from rest_framework import serializers
from rest_framework.exceptions import NotFound, ValidationError

from .grading import calculate_submission_score
from .models import ExamAttempt, PracticeCorrection
from .serializers import AnswerItemSerializer, QuizSubmissionSerializer


# Progress covers ten attempts, with up to 18 grammar items per attempt.
PRACTICE_LIMIT = 180


class PracticeSubmissionSerializer(QuizSubmissionSerializer):
    answers = serializers.ListField(child=AnswerItemSerializer(), max_length=PRACTICE_LIMIT)


def _signer():
    return signing.Signer(salt='quizzes.exam_practice.v1')


def practice_key(references):
    # Only public attempt/question references. No answers or bank identifiers.
    return _signer().sign_object(list(references), compress=True)


def corrected_refs(attempt_ids):
    rows = PracticeCorrection.objects.filter(attempt_id__in=attempt_ids)
    return {(str(attempt), qid) for attempt, qid in rows.values_list('attempt_id', 'question_id')}


def remaining_practice(refs, corrected):
    remaining = [ref for ref in refs if ref not in corrected]
    return {
        'remaining_count': len(remaining),
        'remaining_key': practice_key(remaining) if 0 < len(remaining) < len(refs) else None,
    }


def load_practice(user, key):
    try:
        refs = [tuple(ref) for ref in _signer().unsign_object(key)]
    except signing.BadSignature:
        raise ValidationError({'practice_key': 'Некорректная подборка.'})

    # Keep the original set stable if another exam finishes while practising.
    attempts = ExamAttempt.objects.filter(
        student=user, status=ExamAttempt.Status.COMPLETED, result__student=user,
        pk__in={attempt_id for attempt_id, _ in refs},
    ).only('content_snapshot', 'configuration_snapshot')
    lookup = {}
    for attempt in attempts:
        sections = {s['id']: s['response_type'] for s in attempt.configuration_snapshot['sections']}
        for question in attempt.content_snapshot['questions']:
            lookup[str(attempt.pk), question['id']] = (question, sections[question['section_id']], attempt)

    questions, answer_key, explanations = [], {}, {}
    materials = {}
    choice_id = 0
    for question_id, (attempt_id, original_id) in enumerate(refs, 1):
        source = lookup.get((attempt_id, original_id))
        if not source:
            raise NotFound()
        original, response_type, attempt = source
        # Original IDs are local to one exam. Reindex across the entire practice set.
        item = {'id': question_id, 'text': original['text'], 'response_type': response_type, 'choices': []}
        material_id = original.get('material_id')
        if material_id:
            # A bank material may have changed between attempts.
            material = attempt.content_snapshot['materials'][material_id]
            item.update(attempt_id=attempt_id, material_id=material_id)
            materials.setdefault(attempt_id, {})[material_id] = (
                {'audio': True} if 'recording' in material else {'passage': material['passage']}
            )
        if original.get('image_id'):
            item.update(image_id=original['image_id'], attempt_id=attempt_id)
        answer_key[question_id] = {}
        for option in original['choices']:
            choice_id += 1
            item['choices'].append({'id': choice_id, 'text': option['text']})
            answer_key[question_id][choice_id] = option['id'] in original['correct_choice_ids']
        questions.append(item)
        explanations[question_id] = original['explanation']
    return questions, answer_key, explanations, refs, materials


def check_practice(user, key, answers):
    questions, answer_key, explanations, refs, _ = load_practice(user, key)
    submission = PracticeSubmissionSerializer(data={'answers': answers}, context={'question_choices': answer_key})
    submission.is_valid(raise_exception=True)
    validated = submission.validated_data['answers']
    for answer in validated:
        question = questions[answer['question_id'] - 1]
        if question['response_type'] == 'single' and len(answer['choice_ids']) > 1:
            raise ValidationError({'answers': 'Для этого вопроса выберите один вариант.'})
    score = calculate_submission_score(answer_key, validated)
    # The unique snapshot reference makes retries and concurrent checks additive.
    # A later miss in a new exam has a different attempt ID, even for the same bank item.
    with transaction.atomic():
        PracticeCorrection.objects.bulk_create([
            PracticeCorrection(attempt_id=attempt_id, question_id=original_id)
            for qid, (attempt_id, original_id) in enumerate(refs, 1)
            if score['is_correct_by_question'][qid]
        ], ignore_conflicts=True)
        corrected = corrected_refs({attempt_id for attempt_id, _ in refs})
    return {
        **remaining_practice(refs, corrected),
        'score': score['score'], 'correct_count': score['correct_count'], 'total_questions': len(questions),
        'questions': [{
            'id': qid, 'is_correct': score['is_correct_by_question'][qid],
            'correct_choice_ids': score['correct_answers_ids'][qid], 'explanation': explanations[qid],
        } for qid in answer_key],
    }
