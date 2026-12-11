from io import BytesIO
from PIL import Image, ImageOps, ImageDraw, UnidentifiedImageError, ExifTags
from werkzeug.exceptions import BadRequest, RequestEntityTooLarge

FORMATS = {".jpg": "JPEG", ".jpeg": "JPEG", ".png": "PNG", ".webp": "WEBP"}

def decode(upload, limit):
    from pathlib import Path
    if not upload:
        raise BadRequest("Choose an image file.")
    expected = FORMATS.get(Path(upload.filename).suffix.lower())
    allowed_mimes = {"JPEG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp"}
    if not expected or upload.mimetype not in (allowed_mimes[expected], "application/octet-stream"):
        raise BadRequest("Choose a JPG, PNG, or WEBP image.")
    raw = upload.stream.read(limit + 1)
    if len(raw) > limit:
        raise RequestEntityTooLarge()
    try:
        with Image.open(BytesIO(raw)) as source:
            if source.format != expected or source.width * source.height > 30_000_000:
                raise ValueError
            gps = exif_location(source)
            return ImageOps.exif_transpose(source).convert("RGB"), gps
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
        raise BadRequest("The image could not be decoded or exceeds the pixel limit.") from None

def exif_location(source):
    try:
        info = source.getexif().get_ifd(ExifTags.IFD.GPSInfo)
        def coordinate(index, negative):
            degrees, minutes, seconds = map(float, info[index])
            return (degrees + minutes / 60 + seconds / 3600) * (-1 if info[index-1] == negative else 1)
        if 2 in info and 4 in info:
            return {"latitude": coordinate(2, "S"), "longitude": coordinate(4, "W"), "location_source": "EXIF"}
    except (KeyError, ValueError, TypeError, ZeroDivisionError, OSError):
        pass
    return None

def jpeg(image):
    stream = BytesIO()
    if max(image.size) > 1920:
        image = image.copy()
        image.thumbnail((1920, 1920), Image.Resampling.LANCZOS)
    image.save(stream, "JPEG", quality=85, exif=b"")
    return stream.getvalue()

def annotate(image, detections):
    result = image.copy()
    draw = ImageDraw.Draw(result)
    for detection in detections:
        x, y, _, _ = detection["bounding_box"]
        label = f'Pothole {detection["confidence"]:.0%}'
        draw.rectangle(detection["bounding_box"], outline="#22c55e", width=max(2, image.width // 320))
        label_y = max(0, y - 16)
        draw.rectangle((x, label_y, x + draw.textlength(label) + 8, label_y + 16), fill="#166534")
        draw.text((x+4, label_y+2), label, fill="white")
    return result
