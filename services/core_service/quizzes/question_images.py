"""Bounded, metadata-free illustrations. No public media URLs."""
import base64
from io import BytesIO
from uuid import UUID

from django.http import Http404
from django.shortcuts import get_object_or_404
from PIL import Image, ImageOps
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import BankQuestion, ExamAttempt, QuestionImage


def clean_image(value):
    # Keep validated data JSON-compatible for the creation receipt.
    try:
        if not isinstance(value, str) or len(value) > 700000:
            raise ValueError
        raw = base64.b64decode(value, validate=True)
        with Image.open(BytesIO(raw), formats=['PNG', 'JPEG', 'WEBP']) as src:
            if max(src.size) > 4096 or src.width * src.height > 8000000 or getattr(src, 'is_animated', False):
                raise ValueError
            src.thumbnail((2048, 2048))
            rgba = ImageOps.exif_transpose(src).convert('RGBA')
            clean = Image.new('RGB', rgba.size, 'white')
            clean.paste(rgba, mask=rgba.getchannel('A'))
            out = BytesIO()
            clean.save(out, 'WEBP', quality=90)
            if out.tell() > 768 * 1024:
                raise ValueError
            return base64.b64encode(out.getvalue()).decode('ascii')
    except (ValueError, OSError, SyntaxError, Image.DecompressionBombError) as exc:
        raise ValidationError('Нужна статичная схема PNG, JPEG или WebP. Уменьшите размер или проверьте файл.') from exc


class QuestionImageView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        from .question_bank import manager
        if 'attempt' in request.query_params:
            try:
                attempt_id = UUID(request.query_params['attempt'])
            except ValueError:
                raise Http404
            attempt = get_object_or_404(ExamAttempt.objects.only('content_snapshot'),
                                        pk=attempt_id, student=request.user)
            if not any(q.get('image_id') == str(pk) for q in attempt.content_snapshot['questions']):
                raise Http404
        elif not manager(request.user):
            if request.user.role != 'teacher' or not BankQuestion.objects.filter(owner=request.user, image_id=pk).exists():
                raise Http404
        image = get_object_or_404(QuestionImage, pk=pk)
        return Response({'webp': base64.b64encode(bytes(image.content)).decode('ascii')},
                        headers={'Cache-Control': 'private, no-store'})
