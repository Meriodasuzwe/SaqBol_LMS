from unittest.mock import Mock, patch

import pytest
import requests
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from courses.models import Category, Course, Lesson, LessonStep
from quizzes.models import Choice, Question, Quiz

pytestmark = pytest.mark.django_db


@pytest.fixture
def lesson():
    teacher = get_user_model().objects.create_user(username='teacher', role='teacher')
    category = Category.objects.create(title='Security')
    course = Course.objects.create(title='Course', category=category, teacher=teacher)
    return Lesson.objects.create(title='Lesson', course=course)


@pytest.fixture
def client(lesson, settings):
    settings.AI_ENABLED = True
    client = APIClient()
    client.force_authenticate(lesson.course.teacher)
    client.credentials(HTTP_AUTHORIZATION='Bearer test-token')
    return client


def test_preview_reads_ordered_text_steps_and_forwards_auth(client, lesson, settings):
    settings.AI_SERVICE_URL = 'http://ai.internal:8000/'
    LessonStep.objects.create(lesson=lesson, order=2, content='Second theory paragraph.')
    LessonStep.objects.create(lesson=lesson, order=1, content='First theory paragraph.')
    LessonStep.objects.create(lesson=lesson, step_type='video_url', content='https://video.invalid')
    upstream = Mock(status_code=200)
    upstream.json.return_value = {'questions': []}
    with patch('quizzes.views.requests.post', return_value=upstream) as post:
        response = client.post('/quizzes/generate-preview/', {'lesson_id': lesson.id}, format='json')
    assert response.status_code == 200
    assert post.call_args.args[0] == 'http://ai.internal:8000/generate-quiz'
    assert post.call_args.kwargs['json']['text'] == 'First theory paragraph.\n\nSecond theory paragraph.'
    assert post.call_args.kwargs['headers']['Authorization'] == 'Bearer test-token'


def test_preview_unavailable_returns_503(client):
    with patch('quizzes.views.requests.post', side_effect=requests.ConnectionError):
        response = client.post('/quizzes/generate-preview/', {'custom_text': 'A sufficiently long lesson.'}, format='json')
    assert response.status_code == 503


def test_preview_invalid_count_is_400_without_ai_call(client):
    with patch('quizzes.views.requests.post') as post:
        response = client.post('/quizzes/generate-preview/', {'custom_text': 'A sufficiently long lesson.', 'count': 'invalid'}, format='json')
    assert response.status_code == 400
    post.assert_not_called()


@pytest.fixture
def quiz(lesson):
    quiz = Quiz.objects.create(lesson=lesson, title='Original quiz')
    question = Question.objects.create(quiz=quiz, text='Original question')
    Choice.objects.create(question=question, text='Correct', is_correct=True)
    return quiz


def test_invalid_quiz_update_preserves_existing_questions(client, quiz):
    original_id = quiz.questions.get().id
    response = client.post('/quizzes/save-generated/', {
        'lesson_id': quiz.lesson_id, 'quiz_id': quiz.id, 'quiz_title': 'Changed',
        'questions': [{'question': 'Invalid update', 'options': ['One', 'Two'], 'correct_index': 'invalid'}],
    }, format='json')
    assert response.status_code == 400
    quiz.refresh_from_db()
    assert quiz.title == 'Original quiz'
    assert quiz.questions.get().id == original_id
    assert quiz.questions.get().choices.count() == 1


def test_student_cannot_replace_quiz(client, quiz):
    client.force_authenticate(get_user_model().objects.create_user(username='student'))
    response = client.post('/quizzes/save-generated/', {
        'lesson_id': quiz.lesson_id, 'quiz_id': quiz.id,
        'questions': [{'question': 'Replacement', 'options': ['One', 'Two'], 'correct_index': [0]}],
    }, format='json')
    assert response.status_code == 403
    assert quiz.questions.get().text == 'Original question'


def test_quiz_from_another_lesson_cannot_be_replaced(client, quiz, lesson):
    other_lesson = Lesson.objects.create(course=lesson.course, title='Other lesson')
    response = client.post('/quizzes/save-generated/', {
        'lesson_id': other_lesson.id, 'quiz_id': quiz.id,
        'questions': [{'question': 'Replacement', 'options': ['One', 'Two'], 'correct_index': [0]}],
    }, format='json')
    assert response.status_code == 404
    assert quiz.questions.get().text == 'Original question'


@pytest.mark.parametrize('correct_index', [0, '0', [0, 1]])
def test_valid_quiz_update_accepts_legacy_and_multiple_answers(client, quiz, correct_index):
    response = client.post('/quizzes/save-generated/', {
        'lesson_id': quiz.lesson_id, 'quiz_id': quiz.id,
        'questions': [{'question': 'Replacement', 'options': ['One', 'Two'], 'correct_index': correct_index}],
    }, format='json')
    assert response.status_code == 201
    assert response.data['quiz_id'] == quiz.id
    question = quiz.questions.get()
    assert question.text == 'Replacement'
    assert list(question.choices.filter(is_correct=True).values_list('text', flat=True)) == (
        ['One', 'Two'] if isinstance(correct_index, list) else ['One']
    )


def test_chat_proxy_forwards_auth(client, lesson, settings):
    settings.AI_SERVICE_URL = 'http://ai.internal:8000/'
    step = LessonStep.objects.create(lesson=lesson, step_type='simulation_chat', scenario_data={})
    upstream = Mock(ok=True)
    upstream.json.return_value = {'reply': 'Hello', 'isSuccess': None}
    with patch('courses.views.requests.post', return_value=upstream) as post:
        response = client.post(f'/courses/steps/{step.id}/chat-reply/', {'message': 'Hello'}, format='json')
    assert response.status_code == 200
    assert post.call_args.args[0] == 'http://ai.internal:8000/generate-scenario/chat-reply'
    assert post.call_args.kwargs['headers']['Authorization'] == 'Bearer test-token'


def test_chat_unavailable_returns_503(client, lesson):
    step = LessonStep.objects.create(lesson=lesson, step_type='simulation_chat')
    with patch('courses.views.requests.post', side_effect=requests.ConnectionError):
        response = client.post(f'/courses/steps/{step.id}/chat-reply/', {'message': 'Hello'}, format='json')
    assert response.status_code == 503


@pytest.mark.parametrize('endpoint', ['/quizzes/generate-preview/', '/courses/steps/999/chat-reply/'])
def test_disabled_ai_returns_503_without_upstream_call(client, settings, endpoint):
    settings.AI_ENABLED = False
    with patch('requests.post') as post:
        response = client.post(endpoint, {}, format='json')
    assert response.status_code == 503
    assert 'отключены' in response.data['error']
    post.assert_not_called()


def test_saving_manual_quiz_does_not_require_ai(client, lesson, settings):
    settings.AI_ENABLED = False
    response = client.post('/quizzes/save-generated/', {
        'lesson_id': lesson.id,
        'questions': [{'question': 'Manual question', 'options': ['One', 'Two'], 'correct_index': [0]}],
    }, format='json')
    assert response.status_code == 201


def test_failed_database_write_rolls_back_quiz_replacement(client, quiz):
    original_id = quiz.questions.get().id
    with patch('quizzes.views.Choice.objects.bulk_create', side_effect=RuntimeError('Simulated write failure')):
        with pytest.raises(RuntimeError, match='Simulated write failure'):
            client.post('/quizzes/save-generated/', {
                'lesson_id': quiz.lesson_id, 'quiz_id': quiz.id, 'quiz_title': 'Changed',
                'questions': [{'question': 'Replacement', 'options': ['One', 'Two'], 'correct_index': [0]}],
            }, format='json')
    quiz.refresh_from_db()
    assert quiz.title == 'Original quiz'
    assert quiz.questions.get().id == original_id
    assert quiz.questions.get().choices.count() == 1


def test_shared_recording_is_private_and_saved_atomically(client, lesson):
    import io
    import json
    import wave
    from django.core.files.uploadedfile import SimpleUploadedFile
    from courses.models import Enrollment
    from quizzes.models import QuizAudio

    step = LessonStep.objects.create(lesson=lesson, step_type='quiz', scenario_data={})
    body = dict(lesson_id=lesson.pk, step_id=step.pk, step=dict(
        step_type='quiz', title='Listening', content='', scenario_data={}),
        questions=[dict(question=text, options=['One', 'Two'], correct_index=[0])
                   for text in ['First', 'Second']])
    buffer = io.BytesIO()
    with wave.open(buffer, 'wb') as audio:
        audio.setparams((1, 2, 8000, 0, 'NONE', ''))
        audio.writeframes(bytes(32000))
    save = '/quizzes/save-generated/'

    def upload(raw, name='speech.wav'):
        return client.post(save, {'payload': json.dumps(body),
                                  'audio': SimpleUploadedFile(name, raw)}, format='multipart')

    original = upload(buffer.getvalue())
    assert original.status_code == 201, original.data
    quiz_id = original.data['quiz_id']
    recording = original.data['audio_id']
    path = f'/quizzes/{quiz_id}/audio/{recording}/'
    assert client.get(path).content == buffer.getvalue()
    assert QuizAudio.objects.count() == 1
    body.update(quiz_id=quiz_id, previous_audio=recording)
    student = get_user_model().objects.create_user(username='listening_student')
    client.force_authenticate(student)
    assert client.get(path).status_code == 403
    assert upload(buffer.getvalue()).status_code == 403
    lesson.course.status = 'published'
    lesson.course.save()
    assert client.get(path).status_code == 403
    Enrollment.objects.create(student=student, course=lesson.course)
    response = client.get(path)
    assert response.status_code == 200 and response['Content-Type'] == 'audio/wav'
    assert response.content == buffer.getvalue()
    public = client.get(f'/quizzes/lesson/{lesson.id}/').json()[0]
    assert public['audio_id'] == recording and len(public['questions']) == 2
    assert 'is_correct' not in json.dumps(public)
    client.force_authenticate(lesson.course.teacher)
    assert client.post(save, body, format='json').status_code == 201
    ids = list(Question.objects.values_list('pk', flat=True))
    for raw, name in [(b'broken', 'a.wav'), (b'ID3broken', 'a.mp3'), (buffer.getvalue(), 'a.txt'),
                      (buffer.getvalue()[:100], 'a.wav')]:
        assert upload(raw, name).status_code == 400
    with patch('quizzes.listening.MAX_BYTES', 5):
        assert upload(buffer.getvalue()).status_code == 400
    assert list(Question.objects.values_list('pk', flat=True)) == ids
    assert client.get(path).content == buffer.getvalue()
    updated = upload(buffer.getvalue())
    assert updated.status_code == 201 and updated.data['audio_id'] != recording
    assert client.get(path).status_code == 404
    body['remove_audio'] = True
    assert client.post(save, body, format='json').status_code == 400
    body['previous_audio'] = updated.data['audio_id']
    assert client.post(save, body, format='json').status_code == 201
    assert not QuizAudio.objects.exists() and Question.objects.count() == 2
