from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import UploadedFile

from chatballs.i18n import t
from chatballs.identity.logo_svg import SVG_CONTENT_TYPE, looks_like_svg, svg_is_safe

MAX_LOGO_BYTES = 2 * 1024 * 1024


def _image_type(data: bytes) -> tuple[str, str] | None:
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png", ".png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg", ".jpg"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp", ".webp"
    if looks_like_svg(data):
        return SVG_CONTENT_TYPE, ".svg"
    return None


def read_logo_image(upload: UploadedFile) -> tuple[bytes, str, str]:
    data = upload.read(MAX_LOGO_BYTES + 1)
    if not data:
        raise ValidationError({"file": t("admin.choose_logo_file")})
    if len(data) > MAX_LOGO_BYTES:
        raise ValidationError({"file": t("admin.logo_too_large")})
    detected = _image_type(data)
    if detected is None:
        raise ValidationError({"file": t("admin.image_formats")})
    if detected[0] == SVG_CONTENT_TYPE and not svg_is_safe(data):
        # Скрипты, внешние ссылки и обработчики событий в логотипе не нужны:
        # файл отклоняется целиком, а не переписывается молча.
        raise ValidationError({"file": t("admin.svg_logo_unsafe")})
    content_type, suffix = detected
    content_type, suffix = detected
    return data, content_type, suffix
