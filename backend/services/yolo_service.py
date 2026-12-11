import logging
from hashlib import file_digest
from threading import Lock
from time import perf_counter
from uuid import uuid4
from werkzeug.exceptions import ServiceUnavailable, TooManyRequests
from services.severity_service import severity

PUBLISHED_SHA256 = "91dd7de7a110c61314ea19a958fcc85c7b3461cc6d60d87fefc08b41ac6e32c5"


class PublishedModel:
    """Run the pinned YOLOv8s ONNX export directly with the CPU runtime."""

    def __init__(self, path):
        import onnxruntime
        with path.open("rb") as stream:
            if file_digest(stream, "sha256").hexdigest() != PUBLISHED_SHA256:
                raise ValueError("Published model checksum mismatch")
        options = onnxruntime.SessionOptions()
        options.intra_op_num_threads = 2
        options.inter_op_num_threads = 1
        self.session = onnxruntime.InferenceSession(str(path), sess_options=options,
                                                    providers=["CPUExecutionProvider"])
        source = self.session.get_inputs()[0]
        self.input_name = source.name
        if source.shape != [1, 3, 640, 640] or self.session.get_outputs()[0].shape != [1, 5, 8400]:
            raise ValueError("Unexpected input or output format for published model")

    def boxes(self, image, settings):
        import cv2
        import numpy as np
        width, height = image.size
        scale = min(640 / width, 640 / height)
        resized = cv2.resize(np.asarray(image), (round(width * scale), round(height * scale)))
        top = (640 - resized.shape[0]) // 2
        left = (640 - resized.shape[1]) // 2
        canvas = np.full((640, 640, 3), 114, dtype=np.uint8)
        canvas[top:top+resized.shape[0], left:left+resized.shape[1]] = resized
        tensor = np.ascontiguousarray(canvas.transpose(2, 0, 1)[None], dtype=np.float32) / 255
        predictions = self.session.run(None, {self.input_name: tensor})[0][0].T
        predictions = predictions[predictions[:,4] > settings["confidence_threshold"]]
        if not len(predictions):
            return []
        centers = predictions[:, :4]
        scores = predictions[:,4].tolist()
        corners = centers.copy()
        corners[:, :2] -= centers[:, 2:] / 2
        chosen = cv2.dnn.NMSBoxes(corners.tolist(), scores, settings["confidence_threshold"],
                                  settings["iou_threshold"])
        rows = []
        for index in np.asarray(chosen).flatten()[:300]:
            x, y, w, h = corners[index]
            bounds = [(x-left)/scale,(y-top)/scale,(x+w-left)/scale,(y+h-top)/scale]
            box = [float(min(limit,max(0,value))) for value,limit in zip(bounds,(width,height,width,height))]
            rows.append((box, scores[index]))
        return rows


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
                try:
                    if self.path.name == "published-yolov8s.onnx":
                        self.model = PublishedModel(self.path)
                    else:
                        from ultralytics import YOLO
                        candidate = YOLO(str(self.path), task="detect" if self.path.suffix == ".onnx" else None)
                        names = [label.strip().casefold() for label in candidate.names.values()]
                        if candidate.task != "detect" or names not in (["pothole"], ["potholes"]):
                            raise ValueError("Invalid model classes")
                        self.model = candidate
                except (ImportError, OSError) as error:
                    logging.getLogger(__name__).exception("Inference dependencies could not load")
                    raise ServiceUnavailable("AI dependencies could not load. Run npm run check:model on this laptop.") from error
                except Exception as error:
                    logging.getLogger(__name__).exception("Pothole model initialization failed")
                    raise ServiceUnavailable("The pothole model could not load. Run npm run check:model on this laptop.") from error
            start = perf_counter()
            try:
                if isinstance(self.model, PublishedModel):
                    boxes = self.model.boxes(image, settings)
                else:
                    result = self.model.predict(image, imgsz=self.size, device=self.device, verbose=False,
                                                conf=settings["confidence_threshold"], iou=settings["iou_threshold"])[0]
                    boxes = zip(result.boxes.xyxy.cpu().tolist(), result.boxes.conf.cpu().tolist())
            except Exception as error:
                logging.getLogger(__name__).exception("Pothole inference failed")
                raise ServiceUnavailable("The AI model could not analyze this image. Run npm run check:model on this laptop.") from error
            elapsed = (perf_counter() - start) * 1000
            width, height = image.size
            detections = []
            for box, confidence in boxes:
                if box[2] <= box[0] or box[3] <= box[1]:
                    continue
                level, ratio = severity(box, width, height, settings)
                detections.append(dict(id=str(uuid4()), class_name="pothole", confidence=confidence, bounding_box=box,
                                       estimated_severity=level, area_ratio=ratio, image_width=width, image_height=height,
                                       inference_ms=round(elapsed, 2)))
            return detections, round(elapsed, 2)
        finally:
            self.lock.release()
