from hashlib import file_digest
from threading import Lock
from time import perf_counter
from uuid import uuid4
from werkzeug.exceptions import ServiceUnavailable, TooManyRequests
from services.severity_service import severity

PUBLISHED_SHA256 = "91dd7de7a110c61314ea19a958fcc85c7b3461cc6d60d87fefc08b41ac6e32c5"


class Detector:
    def __init__(self, path, device, size=640):
        self.path, self.device, self.size = path, device, size
        self.model = None
        self.lock = Lock()

    @property
    def metrics_path(self):
        return self.path.with_name("metrics.json") if self.path.name == "best.pt" else self.path.with_suffix(".metrics.json")

    def status(self):
        name = ("Published YOLOv8s pothole detector" if self.path.name == "published-yolov8s.onnx"
                else "YOLO pothole detector")
        return {"loaded": self.model is not None, "weights_present": self.path.is_file(),
                "name": name, "path": self.path.name, "device": self.device,
                "classes": ["pothole"] if self.model else [],
                "evaluation_available": self.metrics_path.is_file()}

    def predict(self, image, settings, background=False):
        if not self.lock.acquire(blocking=background):
            raise TooManyRequests("The inference engine is busy. Try again shortly.")
        try:
            if self.model is None:
                if not self.path.is_file():
                    raise ServiceUnavailable("Trained model weights are unavailable.")
                from ultralytics import YOLO
                try:
                    candidate = YOLO(str(self.path), task="detect" if self.path.suffix == ".onnx" else None)
                    names = [label.strip().casefold() for label in candidate.names.values()]
                    if names == ["0"] and self.path.suffix == ".onnx":
                        # The publisher identifies class 0 as pothole. Only map this exact artifact.
                        with self.path.open("rb") as model_file:
                            if file_digest(model_file, "sha256").hexdigest() == PUBLISHED_SHA256:
                                names = ["pothole"]
                    if candidate.task != "detect" or names not in (["pothole"], ["potholes"]):
                        raise ValueError("Invalid model classes")
                    self.model = candidate
                except Exception as error:
                    raise ServiceUnavailable("The configured pothole model could not load.") from error
            start = perf_counter()
            result = self.model.predict(image, imgsz=self.size, device=self.device, verbose=False,
                                        conf=settings["confidence_threshold"], iou=settings["iou_threshold"])[0]
            elapsed = (perf_counter() - start) * 1000
            width, height = image.size
            detections = []
            for box, confidence in zip(result.boxes.xyxy.cpu().tolist(), result.boxes.conf.cpu().tolist()):
                if box[2] <= box[0] or box[3] <= box[1]:
                    continue
                level, ratio = severity(box, width, height, settings)
                detections.append(dict(id=str(uuid4()), class_name="pothole", confidence=confidence, bounding_box=box,
                                       estimated_severity=level, area_ratio=ratio, image_width=width, image_height=height,
                                       inference_ms=round(elapsed, 2)))
            return detections, round(elapsed, 2)
        finally:
            self.lock.release()
