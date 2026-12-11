import math
from datetime import datetime, timezone
from werkzeug.exceptions import BadRequest

def number(value, low, high, name):
    try:
        result = float(value)
        if isinstance(value, bool) or not math.isfinite(result) or not low <= result <= high:
            raise ValueError
    except (ValueError, TypeError):
        raise BadRequest(f"{name} must be between {low} and {high}") from None
    return result

def choice(value, values, name):
    if value not in values:
        raise BadRequest(f"Invalid {name}")
    return value

def string(value, name, limit=500):
    if not isinstance(value, str) or len(value) > limit:
        raise BadRequest(f"{name} must be text of up to {limit} characters")
    return value.strip()

def location(body):
    lat, lon = body.get("latitude"), body.get("longitude")
    accuracy = body.get("gps_accuracy")
    captured_at = None
    source = choice(body.get("location_source", "Manual"), ("Manual", "Device", "EXIF", "Video GPS", "Unknown"), "location source")
    if lat in (None, "") and lon in (None, ""):
        lat = lon = accuracy = None
        source = "Unknown"
    else:
        lat = number(lat, -90, 90, "Latitude")
        lon = number(lon, -180, 180, "Longitude")
        accuracy = number(accuracy, 0, 100000, "GPS accuracy") if accuracy not in (None, "") else None
        if source == "Device" and body.get("timestamp") is not None:
            seconds = number(body["timestamp"], 0, 4102444800000, "GPS timestamp") / 1000
            captured_at = datetime.fromtimestamp(seconds, timezone.utc).isoformat()
    return dict(latitude=lat, longitude=lon, gps_accuracy=accuracy, location_source=source,
                location_verified=lat is not None and source == "Manual", gps_captured_at=captured_at,
                location_name=string(body.get("location_name", ""), "Location name", 160))
