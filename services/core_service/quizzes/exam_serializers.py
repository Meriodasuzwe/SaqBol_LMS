"""Strict exam requests and explicitly redacted attempt representations."""
from django.utils import timezone
from rest_framework import serializers
from .serializers import SubmissionIdField, SubmissionUUIDField
from .exam_practice import corrected_refs, practice_key, remaining_practice


class StrictSerializer(serializers.Serializer):
    def to_internal_value(self, data):
        if isinstance(data, dict):
            unknown = set(data) - set(self.fields)
            if unknown:
                raise serializers.ValidationError({key: 'Неизвестное поле.' for key in sorted(unknown)})
        return super().to_internal_value(data)


class PracticeStartSerializer(StrictSerializer):
    practice_key = serializers.CharField(max_length=8192)


class PracticeCheckSerializer(PracticeStartSerializer):
    answers = serializers.ListField(child=serializers.DictField(), max_length=50, allow_empty=True)


class ExamStartSerializer(StrictSerializer):
    configuration_id = serializers.CharField(max_length=64)
    request_id = SubmissionUUIDField()


class ExamAnswerSerializer(StrictSerializer):
    question_id = SubmissionIdField(min_value=1)
    choice_ids = serializers.ListField(child=SubmissionIdField(min_value=1), allow_empty=True)


class ExamWriteSerializer(StrictSerializer):
    request_id = SubmissionUUIDField()
    revision = SubmissionIdField(min_value=0, max_value=2147483647)
    # The absolute envelope supports the documented full format. The service
    # additionally enforces this attempt's actual size/membership from its snapshot.
    answers = serializers.ListField(child=ExamAnswerSerializer(), allow_empty=True, max_length=130)
    flagged_question_ids = serializers.ListField(child=SubmissionIdField(min_value=1), required=False, allow_empty=True, max_length=130)
    last_question_by_section = serializers.DictField(child=SubmissionIdField(min_value=1), required=False, allow_empty=True)


def result_data(attempt):
    if not attempt.result_id:
        return None
    result = attempt.result
    return {'id': result.pk, 'score': result.score, 'grading': result.scoring_details}


def _answer_state(points, selected):
    if not selected:
        return 'unanswered'
    if points['is_correct']:
        return 'correct'
    return 'partial' if points['earned_points'] else 'incorrect'


def _topic_breakdown(attempt):
    """Include mastered topics for frequency denominators. Never regrade."""
    if attempt.configuration_snapshot.get('content_source') != 'question_bank':
        return {}
    marks = attempt.result.scoring_details['questions']
    topics = {}
    for question in attempt.content_snapshot['questions']:
        code = question.get('exam_topic_code')
        title = question.get('topic')
        if not code or not title:
            # Old snapshots without classification cannot give reliable totals.
            return {}
        section = question['section_id']
        topic = topics.setdefault((section, code), {
            'section_id': section, 'title': title, 'earned_points': 0, 'max_points': 0, 'questions': [],
        })
        qid = question['id']
        points = marks.get(str(qid), marks.get(qid))
        topic['earned_points'] += points['earned_points']
        topic['max_points'] += points['max_points']
        if points['earned_points'] < points['max_points']:
            topic['questions'].append({
                'id': qid, 'number': question['number'],
                'answer_state': _answer_state(points, attempt.answers.get(str(qid))),
            })
    return topics


def topics_to_review(attempt):
    return sorted((t for t in _topic_breakdown(attempt).values() if t['questions']),
                  key=lambda t: t['max_points'] - t['earned_points'], reverse=True)


def progress_data(config, attempts):
    """Oldest first. A topic counts at most once per sitting, regardless of quota."""
    series = []
    totals = {}
    practice = {}
    classified = 0
    for attempt in attempts:
        snapshot = attempt.configuration_snapshot
        series.append({
            'id': str(attempt.pk), 'completed_at': attempt.completed_at,
            'earned_points': attempt.result.scoring_details['earned_points'],
        })
        breakdown = _topic_breakdown(attempt)
        if not breakdown:
            continue
        classified += 1
        titles = {section['id']: section['title'] for section in snapshot['sections']}
        sources = {q['id']: q.get('source_bank_id') for q in attempt.content_snapshot['questions']}
        for (section, code), topic in breakdown.items():
            key = (snapshot.get('blueprint_version'), section, code)
            row = totals.setdefault(key, {
                'section_id': section, 'attempts': 0, 'affected_attempts': 0,
                'incorrect': 0, 'partial': 0, 'unanswered': 0,
            })
            row.update(title=topic['title'], section_title=titles[section])
            row['attempts'] += 1
            issues = topic['questions']
            if not issues:
                continue
            for question in issues:
                row[question['answer_state']] += 1
                # Oldest first: retain the latest missed version of each bank item.
                ref = (str(attempt.pk), question['id'])
                practice.setdefault(key, {})[sources[question['id']] or ref] = ref
            # Prefer a mistake over a skip when linking to a specific review.
            error = next((q for q in issues if q['answer_state'] != 'unanswered'), None)
            if error:
                row['affected_attempts'] += 1
            if error or not row['affected_attempts']:
                row.update(review_attempt_id=str(attempt.pk), question_id=(error or issues[0])['id'])
    corrected = corrected_refs([item['id'] for item in series]) if practice else set()
    for key, refs in practice.items():
        totals[key].update(practice_key=practice_key(refs.values()), practice_count=len(refs),
                           **remaining_practice(refs.values(), corrected))
    topics = sorted(
        (row for row in totals.values() if row['affected_attempts'] or row['unanswered']),
        key=lambda row: (-row['affected_attempts'], -row['incorrect'] - row['partial'],
                         -row['unanswered'], row['title']),
    )
    return {
        'configuration_id': config['id'], 'title': config['title'], 'language': config['language'],
        'max_points': config['max_points'], 'attempts': series, 'topic_attempts': classified, 'topics': topics,
    }


def attempt_summary(attempt):
    return {
        'id': str(attempt.pk), 'status': attempt.status,
        'configuration': attempt.configuration_snapshot,
        'started_at': attempt.started_at, 'deadline': attempt.deadline,
        'completed_at': attempt.completed_at, 'completion_reason': attempt.completion_reason,
        'revision': attempt.revision, 'server_time': timezone.now(),
        'result': result_data(attempt),
    }


def attempt_data(attempt, *, review=False):
    # Never serialize the raw content_snapshot: it contains the server answer key.
    data = attempt_summary(attempt)
    questions = attempt.content_snapshot['questions']
    data['answers'] = [{'question_id': q['id'], 'choice_ids': attempt.answers.get(str(q['id']), [])} for q in questions]
    data['flagged_question_ids'] = attempt.flagged_question_ids
    data['last_question_by_section'] = attempt.last_question_by_section
    data['sections'] = []
    graded = attempt.result.scoring_details['questions'] if review and attempt.result_id else {}
    for section in attempt.configuration_snapshot['sections']:
        public_section = {key: section[key] for key in ('id', 'title', 'response_type', 'question_count', 'max_points')}
        public_section['questions'] = []
        for question in questions:
            if question['section_id'] != section['id']:
                continue
            item = {key: question[key] for key in ('id', 'position', 'number', 'text')}
            if question.get('image_id'):
                item['image_id'] = question['image_id']
            item['choices'] = [{'id': choice['id'], 'text': choice['text']} for choice in question['choices']]
            if review:
                points = graded.get(str(question['id']), graded.get(question['id']))
                selected = attempt.answers.get(str(question['id']), [])
                item.update(
                    correct_choice_ids=question['correct_choice_ids'],
                    explanation=question['explanation'], selected_choice_ids=selected,
                    earned_points=points['earned_points'], max_points=points['max_points'],
                    is_correct=points['is_correct'],
                    answer_state=_answer_state(points, selected),
                )
            public_section['questions'].append(item)
        data['sections'].append(public_section)
    return data
