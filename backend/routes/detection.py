import csv
import base64
import logging
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from shutil import rmtree
from threading import Event, RLock
from time import monotonic
from uuid import UUID, uuid4
from flask import Blueprint, current_app, g, request, send_file
from werkzeug.exceptions import HTTPException, BadRequest, Conflict, NotFound, RequestEntityTooLarge, ServiceUnavailable, TooManyRequests
from services.database_service import now, record
from services.duplicate_service import iou, nearby
from services.image_service import annotate, decode, jpeg
from services.video_service import parse_road_area, process_video, validate_video
from utils.responses import body, ok, repo, settings
from utils.validators import location, number

detection = Blueprint("detection", __name__, url_prefix="/api")


class Processing:
    def __init__(self, root):
        self.root = root
        self.root.mkdir(parents=True, exist_ok=True)
        self.jobs, self.results, self.live_tracks = {}, {}, {}
        self.lock = RLock()
        self.pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="video")

    def prune(self):
        for key, (seen_at, _) in list(self.live_tracks.items()):
            if monotonic()-seen_at > 3:
                self.live_tracks.pop(key, None)
        for key, job in list(self.jobs.items()):
            if job.get("expires", float("inf")) < monotonic():
                rmtree(job["directory"], ignore_errors=True)
                self.jobs.pop(key)
        for key, result in list(self.results.items()):
            if result["expires"] < monotonic():
                self.results.pop(key)

    def cache(self, owner, source, detections, original, annotated, session, track=None):
        with self.lock:
            self.prune()
            for item in detections:
                if len(self.results) >= 240:
                    self.results.pop(next(iter(self.results)))
                self.results[item["id"]] = dict(owner=owner, item=item, original=original, annotated=annotated,
                                                source=source, session=session, track=track, expires=monotonic()+3600)

    def cache_live(self, owner, user_session, detections, original, annotated):
        with self.lock:
            self.prune()
            key = (owner, user_session)
            if key not in self.live_tracks and len(self.live_tracks) >= 24:
                self.live_tracks.pop(next(iter(self.live_tracks)))
            _, previous = self.live_tracks.get(key, (0, {}))
            tracked = {}
            # Serialize a user-specific capture session independently of browser-supplied IDs.
            from uuid import uuid5
            session = str(uuid5(UUID(user_session), owner))
            for item in sorted(detections, key=lambda value: value["confidence"], reverse=True):
                box = item["bounding_box"]
                overlap, match = max(((iou(box, prior), track) for track, prior in previous.items()
                                       if track not in tracked), default=(0, None))
                match = match if overlap >= .55 else str(uuid4())
                tracked[match] = box
                item["tracking_id"] = match
                self.cache(owner, "Live Camera", [item], original, annotated, session, match)
            self.live_tracks[key] = (monotonic(), tracked)

    def job(self, key, owner):
        with self.lock:
            self.prune()
            found = self.jobs.get(key)
            if found is None or found["owner"] != owner:
                raise NotFound("Video job not found or expired.")
            return found


def extension(name):
    return current_app.extensions[name]


def encoded(data):
    return "data:image/jpeg;base64," + base64.b64encode(data).decode("ascii")


def options(values):
    configured = settings()
    for field in ("confidence_threshold", "iou_threshold"):
        if field in values:
            configured[field] = number(values[field], .01, 1, field)
    return configured


def new_run(id_,upload,source_type,status):
    return {"id":id_, "filename":Path(upload.filename.replace(chr(92), "/")).name[:255],
            "source_type":source_type, "status":status, "created_at":now(),
            "completed_at":None, "candidate_count":None, "result":{}}


def preview(image, size=(720,480)):
    thumbnail = image.copy()
    thumbnail.thumbnail(size)
    return encoded(jpeg(thumbnail))


@detection.get("/detections/history")
def run_history():
    source = request.args.get("source")
    if source and source not in {"Image","Video"}:
        raise BadRequest("Choose Image or Video.")
    page = int(number(request.args.get("page", 1), 1, 1_000_000, "Page"))
    data = repo().run_page(source,page)
    processor = extension("processing")
    with processor.lock:
        processor.prune()
        for entry in data["items"]:
            if entry["source_type"] == "Video" and entry["status"] == "Queued":
                job = processor.jobs.get(entry["id"])
                if job is None:
                    entry["status"] = "Interrupted"
                elif job["state"] == "Processing":
                    entry["status"] = "Processing"
    return ok(data)


@detection.get("/detections/history/<key>")
def run_detail(key):
    run = repo().get("detection_runs", identifier(key))
    if not run:
        raise NotFound("Detection run not found.")
    processor = extension("processing")
    with processor.lock:
        processor.prune()
        job = processor.jobs.get(key)
        run["can_download"] = bool(job and job["owner"] == g.actor and job["state"] == "Completed")
        if job and job["owner"] == g.actor and job["state"] in ("Queued","Processing"):
            run["status"] = job["state"]
        elif run["source_type"] == "Video" and not job and run["status"] in ("Queued","Processing"):
            run["status"] = "Interrupted"
    return ok(run)


@detection.post("/detect/image")
@detection.post("/detect/frame")
def infer():
    upload = request.files.get("file")
    image, gps = decode(upload, current_app.config["IMAGE_LIMIT"])
    live = request.path.endswith("/frame")
    supplied_session = request.form.get("session_id")
    session = identifier(supplied_session) if live and supplied_session else str(uuid4())
    configured = options(request.form)
    entry = new_run(session, upload, "Image", "Processing") if not live else None
    if entry:
        repo().put("detection_runs", session, entry)
    try:
        detections, elapsed = extension("detector").predict(image, configured)
        marked = annotate(image, detections)
        original, annotated = jpeg(image), jpeg(marked)
    except Exception as error:
        if entry:
            message = error.description if isinstance(error, HTTPException) else "Image processing failed."
            repo().patch("detection_runs", session, {"status":"Failed","completed_at":now(),"result":{"error":message}})
        raise
    if not live:
        repo().patch("detection_runs", session, {"status":"Completed","completed_at":now(),"candidate_count":len(detections),
            "result":{"original":preview(image),"annotated":preview(marked),"detections":detections,"inference_ms":elapsed}})
        extension("processing").cache(g.actor, "Image", detections, original, annotated, session)
    else:
        extension("processing").cache_live(g.actor, session, detections, original, annotated)
    return ok(dict(run_id=None if live else session, detections=detections, inference_ms=elapsed, gps=None if live else gps,
                   image_width=image.width, image_height=image.height, annotated=encoded(annotated),
                   original=None if live else encoded(original)))


def identifier(value):
    try:
        return str(UUID(value))
    except (ValueError, TypeError, AttributeError):
        raise BadRequest("A valid detection or session ID is required.") from None


@detection.post("/detections/save")
def save():
    payload = body()
    detection_id = identifier(payload.get("detection_id"))
    processing = extension("processing")
    with processing.lock:
        previous = repo().get("detection_history", detection_id)
        if previous:
            existing = repo().get("potholes", previous["pothole_id"])
            return ok({"record": existing, "nearby": []})
        processing.prune()
        cached = processing.results.get(detection_id)
        if not cached or cached["owner"] != g.actor:
            raise NotFound("Detection expired. Run detection again.")
        gps = location(payload)
        candidates = nearby(repo().all("potholes"), gps["latitude"], gps["longitude"], settings()["duplicate_radius"])
        storage = extension("storage")
        item = cached["item"]
        fields = {key: item[key] for key in ("confidence", "bounding_box", "estimated_severity", "area_ratio", "image_width", "image_height")}
        original_path = storage.write("pothole-images", cached["original"])
        annotated_path = storage.write("pothole-images", cached["annotated"])
        proposed = record({**gps, **fields, "original_image_path": original_path,
                           "annotated_image_path": annotated_path, "source_type": cached["source"]}, g.actor)
        observation = {key: proposed[key] for key in ("confidence", "bounding_box", "latitude", "longitude", "gps_accuracy", "gps_captured_at", "source_type")}
        observation.update(id=detection_id, idempotency_key=detection_id, detection_session_id=cached["session"],
                           tracking_id=cached["track"], image_path=annotated_path, detected_at=now())
        saved = repo().observe(proposed, observation)
        processing.results.pop(detection_id, None)
        return ok({"record": saved, "nearby": [code for code in candidates if code != saved["pothole_code"]]}, 201)


def gps_csv(upload):
    if upload is None:
        return []
    raw = upload.stream.read(1024**2+1)
    if len(raw) > 1024**2:
        raise RequestEntityTooLarge()
    try:
        parsed = []
        for row in csv.DictReader(raw.decode("utf-8-sig").splitlines()):
            parsed.append((number(row["seconds"], 0, 86400, "GPS timestamp"), location({
                "latitude": row["latitude"], "longitude": row["longitude"],
                "gps_accuracy": row.get("gps_accuracy"), "location_source": "Video GPS"})))
        if not parsed:
            raise ValueError
        return sorted(parsed, key=lambda point: point[0])
    except (ValueError, KeyError, UnicodeError):
        raise BadRequest("GPS CSV requires seconds,latitude,longitude headers and at least one point.") from None


@detection.post("/detect/video")
def create_video():
    upload = request.files.get("file")
    suffix = Path(upload.filename).suffix.lower() if upload else ""
    if not upload or suffix not in {".avi", ".mov", ".mp4"} or upload.mimetype not in {
        "video/mp4", "video/quicktime", "video/x-msvideo", "video/avi", "application/octet-stream"}:
        raise BadRequest("Choose an MP4, AVI, or MOV video.")
    gps = gps_csv(request.files.get("gps"))
    configured = options(request.form)
    configured["small_features"] = request.form.get("small_features") == "true"
    configured["road_area"] = parse_road_area(request.form.get("road_area"))
    configured["frame_sampling_rate"] = int(number(request.form.get("sampling", configured["frame_sampling_rate"]), 1, 120, "Sampling"))
    processor, detector = extension("processing"), extension("detector")
    key, owner = str(uuid4()), g.actor
    with processor.lock:
        processor.prune()
        if sum(job["state"] in ("Queued", "Processing") for job in processor.jobs.values()) >= 3 or len(processor.jobs) >= 12:
            raise TooManyRequests("The video queue is full.")
        directory = processor.root / key
        directory.mkdir()
        source = directory / ("source" + suffix)
        raw = upload.stream.read(current_app.config["VIDEO_LIMIT"]+1)
        try:
            if len(raw) > current_app.config["VIDEO_LIMIT"]:
                raise RequestEntityTooLarge()
            source.write_bytes(raw)
            validate_video(source, raw[:32])
            entry = new_run(key, upload, "Video", "Queued")
            repo().put("detection_runs", key, entry)
            if not detector.status()["weights_present"]:
                repo().patch("detection_runs",key,{"status":"Failed","completed_at":now(),
                    "result":{"error":"Trained model weights are unavailable."}})
                raise ServiceUnavailable("Trained model weights are unavailable.")
        except Exception:
            rmtree(directory, ignore_errors=True)
            raise
        job = dict(id=key, owner=owner, state="Queued", cancel=Event(), directory=directory,
                   total_frames=0, processed_frames=0, progress=0)
        processor.jobs[key] = job
    storage_repo = repo()
    def run_job():
        try:
            process_video(processor, detector, job, source, configured, gps)
        finally:
            result = {"detections":[{field:value for field,value in item.items() if field!="gps"} for item in job.get("result",[])],
                      "preview":job.pop("history_preview",None),"error":job.get("error"),"seconds":job.get("seconds"),
                      "processed_frames":job.get("processed_frames"),
                      "format":job["output"].suffix.lstrip(".") if job.get("output") else None}
            try:
                storage_repo.patch("detection_runs",key,{"status":job["state"],"completed_at":now(),
                    "candidate_count":job.get("tracked_detection_count"),"result":result})
            except Exception:
                logging.getLogger(__name__).exception("Could not store video history")
    processor.pool.submit(run_job)
    return ok({"id": key}, 202)


@detection.get("/detect/video/<key>")
def video_status(key):
    job = extension("processing").job(key, g.actor)
    return ok({field: job.get(field) for field in ("id", "state", "progress", "total_frames", "processed_frames",
                                                  "seconds", "error", "tracked_detection_count")})


@detection.post("/detect/video/<key>/cancel")
def cancel_video(key):
    job = extension("processing").job(key, g.actor)
    if job["state"] in ("Queued", "Processing"):
        job["cancel"].set()
    return ok({})


@detection.get("/detect/video/<key>/result")
def video_result(key):
    job = extension("processing").job(key, g.actor)
    if job["state"] != "Completed":
        raise Conflict("Video processing has not completed.")
    if request.args.get("download") == "true":
        path = job["output"]
        return send_file(path, as_attachment=True, download_name=f"potholewatch{path.suffix}")
    return ok({"detections": job["result"], "format": job["output"].suffix})
