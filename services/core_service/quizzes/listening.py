import io
import json
import wave
from pathlib import Path

from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView

from courses.models import Enrollment
from .models import Quiz, QuizAudio

MAX_BYTES = 10 * 1024 * 1024


def split_upload(request):
    if not request.content_type.startswith('multipart/form-data'):
        return request.data, None
    files = request.FILES.getlist('audio')
    if len(files) != 1 or set(request.FILES) != {'audio'} or len(request.data.getlist('payload')) != 1:
        raise ValidationError({'audio': 'invalid'})
    try:
        data = json.loads(request.data['payload'])
    except (ValueError, TypeError, RecursionError):
        raise ValidationError({'audio': 'invalid'})
    return data, files[0]


def read_recording(upload):
    from mutagen.mp3 import MPEGInfo, HeaderNotFoundError

    if upload.size > MAX_BYTES:
        raise ValidationError({'audio': 'size'})
    extension = Path(upload.name).suffix.lower()
    raw = upload.read()
    try:
        if extension == '.mp3' and raw.startswith((b'ID3', b'\xff')):
            info = MPEGInfo(io.BytesIO(raw))
            if info.layer == 3 and not info.sketchy and info.length > 0:
                return 'audio/mpeg', raw
        if extension == '.wav' and raw.startswith(b'RIFF'):
            with wave.open(io.BytesIO(raw)) as stream:
                frames = stream.getnframes()
                width = stream.getsampwidth() * stream.getnchannels()
                if (stream.getnchannels() <= 2 and stream.getsampwidth() in (1, 2)
                        and 8000 <= stream.getframerate() <= 96000 and 0 < frames * width <= len(raw)
                        and len(stream.readframes(frames)) == frames * width):
                    return 'audio/wav', raw
    except (HeaderNotFoundError, wave.Error, EOFError, ValueError, OSError):
        pass
    raise ValidationError({'audio': 'format'})


class RecordingView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, quiz_id, recording_id):
        recording = get_object_or_404(
            QuizAudio.objects.select_related('quiz__lesson__course').defer('content'),
            pk=recording_id, quiz_id=quiz_id, quiz__mode=Quiz.Mode.TRAINING)
        course = recording.quiz.lesson.course
        user = request.user
        if not (user.is_superuser or user.role == 'admin' or course.teacher_id == user.id):
            if course.status != 'published' or not (course.open_study or
                    Enrollment.objects.filter(course=course, student=user).exists()):
                raise PermissionDenied()
        content = get_object_or_404(QuizAudio, pk=recording_id, quiz_id=quiz_id).content
        return HttpResponse(bytes(content), content_type=recording.content_type, headers={
            'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store',
        })
