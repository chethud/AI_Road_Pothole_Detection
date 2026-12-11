import os
from pathlib import Path
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent
load_dotenv(ROOT / ".env")

DEFAULTS = {
    "confidence_threshold": float(os.getenv("CONFIDENCE_THRESHOLD", ".50")),
    "iou_threshold": float(os.getenv("IOU_THRESHOLD", ".45")),
    "low_severity_threshold": float(os.getenv("LOW_SEVERITY_THRESHOLD", ".02")),
    "high_severity_threshold": float(os.getenv("HIGH_SEVERITY_THRESHOLD", ".08")),
    "duplicate_radius": float(os.getenv("DUPLICATE_RADIUS_METERS", "10")),
    "frame_sampling_rate": 5,
    "live_detection_rate": 2,
    "auto_save_enabled": False,
    "default_map_latitude": 12.2958,
    "default_map_longitude": 76.6394,
    "theme": "light",
}
