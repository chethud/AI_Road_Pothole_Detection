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

def get_model_path(demo=False):
    custom = ROOT / "models/best.pt"
    published = ROOT / "models/published-yolov8s.onnx"
    default = published if demo and not custom.is_file() and published.is_file() else custom
    return ROOT / os.getenv("MODEL_PATH", str(default))
