from io import BytesIO
from uuid import uuid4

from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile, UploadedFile
from PIL import Image, ImageOps


def clean_course_cover(value):
    """Only re-encode fresh uploads, preserving unchanged fields and explicit clears."""
    if not isinstance(value, UploadedFile):
        return value
    try:
        value.seek(0)
        with Image.open(value, formats=['PNG', 'JPEG', 'WEBP']) as image:
            if image.width * image.height > 16_000_000 or getattr(image, 'is_animated', False):
                raise ValueError
            image.thumbnail((2048, 2048))
            pixels = ImageOps.exif_transpose(image).convert('RGBA')
            pixels.info.clear()
            output = BytesIO()
            pixels.save(output, 'WEBP', quality=90)
    except (ValueError, OSError, SyntaxError, Image.DecompressionBombError) as exc:
        raise ValidationError('Выберите статичную обложку PNG, JPEG или WebP до 16 мегапикселей.') from exc
    return SimpleUploadedFile(f'{uuid4().hex}.webp', output.getvalue(), content_type='image/webp')