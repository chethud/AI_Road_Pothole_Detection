"""Run the local detector without HTTP or a database."""
import argparse
import sys
import traceback
from PIL import Image
from config import DEFAULTS, get_model_path
from services.yolo_service import Detector

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("image", nargs="?", help="Optional local road image to analyze")
    args = parser.parse_args()
    path = get_model_path(demo=True)
    print(f"Python: {sys.version.split()[0]} | Model: {path.name}", flush=True)
    if not path.is_file():
        sys.exit("Model file is missing. Run scripts/install-demo-model.ps1 on Windows.")
    try:
        if path.name == "published-yolov8s.onnx":
            import cv2
            print(f"Engine: OpenCV DNN {cv2.__version__} (CPU)", flush=True)
        if args.image:
            with Image.open(args.image) as source:
                image = source.convert("RGB")
        else:
            image = Image.new("RGB", (640, 480), "#767676")
        boxes, elapsed = Detector(path, "cpu").predict(image, DEFAULTS)
    except Exception:
        traceback.print_exc()
        sys.exit("Model check failed. Use the traceback above to identify the missing dependency or model error.")
    print(f"CPU inference passed. Candidates: {len(boxes)} | Inference: {elapsed:.0f} ms")
