import base64
import logging
import json
import math
from fractions import Fraction
from time import monotonic
from uuid import uuid4
from PIL import Image
from werkzeug.exceptions import BadRequest
from services.duplicate_service import iou
from services.image_service import annotate, jpeg
from services.severity_service import severity


def validate_video(path, header):
    import cv2
    valid_header = (header.startswith(b"RIFF") and header[8:12] == b"AVI ") if path.suffix == ".avi" else (
        header[4:8] in (b"ftyp", b"moov", b"mdat", b"wide", b"free"))
    if not valid_header:
        raise BadRequest("The uploaded file does not match a supported video container.")
    capture = cv2.VideoCapture(str(path))
    try:
        width = capture.get(cv2.CAP_PROP_FRAME_WIDTH)
        height = capture.get(cv2.CAP_PROP_FRAME_HEIGHT)
        if not 0 < width*height <= 3840*2160 or not capture.read()[0]:
            raise BadRequest("The video cannot be decoded or exceeds the supported resolution.")
    finally:
        capture.release()


def parse_road_area(raw):
    if raw is None:
        return None
    try:
        points = json.loads(raw)
        if not isinstance(points, list) or not 3 <= len(points) <= 12:
            raise ValueError
        for point in points:
            if not isinstance(point, list) or len(point) != 2 or any(
                type(value) not in (float, int) or not 0 <= value <= 1 for value in point
            ):
                raise ValueError
        area = abs(sum(x1*y2 - x2*y1 for (x1, y1), (x2, y2) in zip(points, points[1:] + points[:1]))) / 2
        if area < .005:
            raise ValueError
    except (ValueError, TypeError):
        raise BadRequest("Draw a road area with 3 to 12 points in order around the road.") from None
    return points


class RoadArea:
    def __init__(self, points, width, height):
        import cv2
        import numpy as np
        self.polygon = np.array([(round(x*(width-1)), round(y*(height-1))) for x,y in points], dtype=np.int32)
        self.x, self.y, self.width, self.height = cv2.boundingRect(self.polygon)
        self.mask = np.zeros((self.height, self.width), dtype=np.uint8)
        cv2.fillPoly(self.mask, [self.polygon - (self.x, self.y)], 1)

    def predict(self, detector, image, settings):
        import cv2
        import numpy as np
        crop = image.crop((self.x, self.y, self.x+self.width, self.y+self.height))
        pixels = np.array(crop)
        pixels[self.mask == 0] = 114
        detections, _ = detector.predict(Image.fromarray(pixels), settings, background=True)
        accepted = []
        for item in detections:
            x1,y1,x2,y2 = item["bounding_box"]
            bounds = [x1+self.x, y1+self.y, x2+self.x, y2+self.y]
            center = ((bounds[0]+bounds[2])/2, (bounds[1]+bounds[3])/2)
            if cv2.pointPolygonTest(self.polygon, center, False) < 0:
                continue
            level, ratio = severity(bounds, image.width, image.height, settings)
            accepted.append({**item, "bounding_box":bounds, "image_width":image.width, "image_height":image.height,
                             "estimated_severity":level, "area_ratio":ratio})
        return accepted


class MP4Writer:
    """Encode browser-compatible H.264 without depending on a system OpenH264 DLL."""

    def __init__(self, path, fps, width, height):
        import av
        self.av = av
        self.container = av.open(str(path), "w", options={"movflags":"+faststart"})
        try:
            rate = Fraction(fps).limit_denominator(1001)
            self.stream = self.container.add_stream("libx264", rate=rate, options={"preset":"veryfast","crf":"23"})
            self.stream.width = width - width % 2
            self.stream.height = height - height % 2
            self.stream.pix_fmt = "yuv420p"
            self.stream.codec_context.open()
        except Exception:
            self.container.close()
            raise

    def write(self, bgr):
        frame = self.av.VideoFrame.from_ndarray(bgr, format="bgr24")
        for packet in self.stream.encode(frame):
            self.container.mux(packet)

    def release(self):
        if self.container is None:
            return
        container, self.container = self.container, None
        try:
            for packet in self.stream.encode():
                container.mux(packet)
        finally:
            container.close()


def process_video(processor, detector, job, source, settings, gps):
    capture = writer = None
    start = monotonic()
    try:
        import cv2
        import numpy as np
        if job["cancel"].is_set():
            job["state"] = "Cancelled"
            return
        capture = cv2.VideoCapture(str(source))
        fps = capture.get(cv2.CAP_PROP_FPS)
        fps = fps if math.isfinite(fps) and 0 < fps <= 240 else 25
        total = int(capture.get(cv2.CAP_PROP_FRAME_COUNT))
        job.update(state="Processing", total_frames=total)
        width, height = (int(capture.get(field)) for field in (cv2.CAP_PROP_FRAME_WIDTH, cv2.CAP_PROP_FRAME_HEIGHT))
        points = settings.get("road_area")
        area = RoadArea(points, width, height) if points else None
        output = job["directory"] / "annotated.mp4"
        try:
            writer = MP4Writer(output, fps, width, height)
        except Exception:
            logging.getLogger(__name__).warning("H.264 encoder unavailable; using AVI", exc_info=True)
            output.unlink(missing_ok=True)
            output = output.with_suffix(".avi")
            writer = cv2.VideoWriter(str(output), cv2.CAP_FFMPEG, cv2.VideoWriter_fourcc(*"MJPG"), fps, (width, height))
            if not writer.isOpened():
                raise RuntimeError("Video writer unavailable")
        tracks, gallery = {}, {}
        total_tracks = 0
        frame_no = sampled = 0
        stride = settings["frame_sampling_rate"]
        while not job["cancel"].is_set():
            readable, raw = capture.read()
            if not readable:
                break
            image = Image.fromarray(cv2.cvtColor(raw, cv2.COLOR_BGR2RGB))
            active = []
            if frame_no == 0:
                thumbnail = image.copy()
                thumbnail.thumbnail((480,270))
                job["history_preview"] = "data:image/jpeg;base64," + base64.b64encode(jpeg(thumbnail)).decode()
            if frame_no % stride == 0:
                if area:
                    active = area.predict(detector, image, settings)
                else:
                    active, _ = detector.predict(image, settings, background=True)
                sampled += 1
                tracks = {key: value for key, value in tracks.items() if sampled-value[1] <= 2}
                claimed = set()
                for item in sorted(active, key=lambda value: value["confidence"], reverse=True):
                    box = item["bounding_box"]
                    score, identifier = max(((iou(box, last_box), key) for key, (last_box, seen) in tracks.items()
                                             if key not in claimed), default=(0, ""))
                    if score < .35:
                        identifier = str(uuid4())
                        total_tracks += 1
                    claimed.add(identifier)
                    tracks[identifier] = (box, sampled)
                    item["tracking_id"] = identifier
                    timestamp = frame_no/fps
                    point = min(gps, key=lambda pair: abs(pair[0]-timestamp)) if gps else None
                    if identifier not in gallery and len(gallery) < 100:
                        evidence = annotate(image, [item])
                        original, annotated = jpeg(image), jpeg(evidence)
                        processor.cache(job["owner"], "Video", [item], original, annotated, job["id"], identifier)
                        evidence.thumbnail((320, 180))
                        gallery[identifier] = {**item, "seconds": round(timestamp, 2),
                                               "gps": point[1] if point and abs(point[0]-timestamp) <= 2 else None,
                                               "preview": "data:image/jpeg;base64," + base64.b64encode(jpeg(evidence)).decode()}
            writer.write(cv2.cvtColor(np.asarray(annotate(image, active)), cv2.COLOR_RGB2BGR))
            frame_no += 1
            job.update(processed_frames=frame_no, progress=min(99, int(frame_no*100/max(1,total))))
            if frame_no >= 36000 or monotonic()-start > 1800 or (frame_no % 100 == 0 and output.stat().st_size > 400*1024**2):
                raise RuntimeError("Video processing limit reached")
        writer.release()
        writer = None
        if job["cancel"].is_set():
            output.unlink(missing_ok=True)
            job["state"] = "Cancelled"
        elif frame_no:
            job.update(state="Completed", progress=100, output=output, result=list(gallery.values()), tracked_detection_count=total_tracks)
        else:
            raise RuntimeError("No decodable frames")
    except Exception:
        logging.getLogger(__name__).exception("Video processing failed")
        job.update(state="Failed", error="Video processing failed. Check the model, codec and video size.")
    finally:
        if capture is not None:
            capture.release()
        if writer is not None:
            try:
                writer.release()
            except Exception:
                logging.getLogger(__name__).exception("Unable to close failed video writer")
        source.unlink(missing_ok=True)
        if job["state"] != "Completed":
            for path in job["directory"].glob("annotated.*"):
                path.unlink(missing_ok=True)
        job.update(seconds=round(monotonic()-start, 1), expires=monotonic()+3600)
