import json
from flask import Blueprint, current_app, g, request, send_file
from io import BytesIO
from datetime import date
from uuid import UUID
from werkzeug.exceptions import BadRequest, NotFound
from config import DEFAULTS
from middleware.auth import demo_login, demo_signup
from services.database_service import SEVERITIES, STATUSES, SOURCES, record, now
from services.analytics_service import filtered, summarize
from services.image_service import decode, jpeg
from services.report_service import csv_report, pdf_report
from utils.responses import ok, body, repo, settings
from utils.validators import choice, location, number, string

core = Blueprint("core", __name__, url_prefix="/api")

@core.get("/health")
def health():
    return ok({"backend": "online", "demo": current_app.config["DEMO"], "version": "1.0.0"})

@core.post("/auth/demo")
def login():
    if not current_app.config["DEMO"]:
        raise NotFound()
    data = body()
    return ok({"token": demo_login(data.get("password"), data.get("email"))})


@core.post("/auth/demo/signup")
def signup():
    if not current_app.config["DEMO"]:
        raise NotFound()
    data = body()
    demo_signup(data.get("full_name"), data.get("email"), data.get("password"))
    return ok({}, 201)

@core.get("/auth/profile")
def profile():
    return ok(g.profile)

@core.post("/auth/logout")
def logout():
    if current_app.config["DEMO"]:
        current_app.extensions["demo_sessions"].pop(request.headers["Authorization"].split()[1], None)
    return ok({})

@core.get("/model/status")
def model():
    return ok(current_app.extensions["detector"].status())

def get_item(key):
    try:
        UUID(key)
    except ValueError:
        raise NotFound("Record not found.") from None
    item = repo().get("potholes", key)
    if item is None:
        raise NotFound("Record not found.")
    return item

def filters():
    params = request.args
    for field in ("start", "end"):
        value = params.get(field)
        if value:
            try:
                if date.fromisoformat(value).isoformat() != value:
                    raise ValueError
            except ValueError:
                raise BadRequest("Filter dates must use YYYY-MM-DD.") from None
    if params.get("start") and params.get("end") and params["start"] > params["end"]:
        raise BadRequest("The start date must be on or before the end date.")
    for field in ("q", "location"):
        if len(params.get(field, "")) > 160:
            raise BadRequest("Search filters must be at most 160 characters.")
    return params

def rows():
    return filtered(repo().all("potholes"), filters())

@core.get("/potholes")
def list_records():
    page = int(number(request.args.get("page", 1), 1, 1_000_000, "Page"))
    size = int(number(request.args.get("size", 20), 1, 100, "Page size"))
    return ok(repo().search(filters(), page, size))

@core.post("/potholes")
def create_record():
    payload = body()
    item = record({**location(payload), "estimated_severity": choice(payload.get("estimated_severity"), SEVERITIES, "severity"),
                   "source_type": choice(payload.get("source_type", "Image"), SOURCES, "source"),
                   "notes": string(payload.get("notes", ""), "Notes", 3000)}, g.actor)
    return ok(repo().put("potholes", item["id"], item), 201)

@core.get("/potholes/<key>")
def detail(key):
    return ok(get_item(key))

@core.patch("/potholes/<key>")
def edit(key):
    get_item(key)
    item = {}
    payload = body()
    if "notes" in payload:
        item["notes"] = string(payload["notes"], "Notes", 3000)
    if "is_archived" in payload:
        item["is_archived"] = choice(payload["is_archived"], (True, False), "archive state")
    return ok(repo().patch("potholes", key, {**item, "updated_at": now()}))

@core.delete("/potholes/<key>")
def remove(key):
    if not get_item(key)["is_archived"]:
        raise BadRequest("Archive the record before permanently deleting it.")
    repo().delete(key)
    return ok({})

@core.post("/potholes/<key>/restore")
def restore(key):
    get_item(key)
    return ok(repo().patch("potholes", key, {"is_archived": False, "updated_at": now()}))

@core.patch("/potholes/<key>/location")
def set_location(key):
    get_item(key)
    return ok(repo().patch("potholes", key, {**location(body()), "updated_at": now()}))

@core.patch("/potholes/<key>/severity")
def set_severity(key):
    get_item(key)
    level = choice(body().get("verified_severity"), (*SEVERITIES, None), "verified severity")
    return ok(repo().patch("potholes", key, {"verified_severity": level, "updated_at": now()}))

@core.patch("/potholes/<key>/status")
def set_status(key):
    item = get_item(key)
    if item["is_archived"]:
        raise BadRequest("Restore this record before changing its repair status.")
    payload = request.form if request.mimetype == "multipart/form-data" else body()
    status = choice(payload.get("status"), STATUSES, "status")
    verify = payload.get("verify") in (True, "true")
    if verify and (status != "Repaired" or item["status"] != "Repaired"):
        raise BadRequest("Complete the repair before verifying it.")
    notes = string(payload.get("repair_notes", ""), "Repair notes", 3000)
    evidence = None
    if request.files.get("file"):
        image, _ = decode(request.files["file"], current_app.config["IMAGE_LIMIT"])
        evidence = current_app.extensions["storage"].write("repair-evidence", jpeg(image))
    return ok(repo().status(key, status, notes, evidence, g.actor, verify))

@core.get("/potholes/<key>/history")
def history(key):
    get_item(key)
    return ok({kind: sorted([row for row in repo().all(kind) if row["pothole_id"] == key],
                            key=lambda row: row.get("updated_at") or row["detected_at"], reverse=True)
               for kind in ("detection_history", "repair_history")})

@core.get("/media/<bucket>/<filename>")
def media(bucket, filename):
    data = current_app.extensions["storage"].read(f"{bucket}/{filename}")
    return send_file(BytesIO(data), mimetype="image/jpeg", max_age=0)

@core.get("/map/potholes")
def map_records():
    records = rows()
    return ok({"located": [row for row in records if row["latitude"] is not None],
               "unknown": [row for row in records if row["latitude"] is None]})

@core.get("/dashboard/stats")
@core.get("/analytics/trends")
@core.get("/analytics/severity")
@core.get("/analytics/repairs")
@core.get("/analytics/sources")
def statistics():
    interval = choice(request.args.get("interval", "daily"), ("daily", "weekly", "monthly"), "interval")
    return ok(summarize(rows(), interval, repo().all("detection_history")))

@core.get("/dashboard/recent")
def recent():
    records = rows()
    identifiers = {row["id"] for row in records}
    repairs = [row for row in repo().all("repair_history") if row["pothole_id"] in identifiers]
    return ok({"detections": records[:6], "repairs": sorted(repairs, key=lambda row: row["updated_at"], reverse=True)[:6]})

@core.get("/analytics/model")
def metrics():
    path = current_app.extensions["detector"].metrics_path
    return ok(json.loads(path.read_text(encoding="utf-8")) if path.is_file() else None)

@core.get("/reports/<kind>")
def report(kind):
    if kind not in ("csv", "pdf"):
        raise NotFound()
    records = rows()
    stream = csv_report(records) if kind == "csv" else pdf_report(records, request.args, current_app.config["DEMO"])
    return send_file(stream, mimetype="text/csv" if kind == "csv" else "application/pdf",
                     as_attachment=True, download_name=f"potholewatch.{kind}")

@core.get("/settings")
def read_settings():
    return ok(settings())

@core.patch("/settings")
def write_settings():
    payload = body()
    values = {**settings(), **payload}
    if payload.get("restore_defaults") is True:
        values = DEFAULTS.copy()
    limits = {"confidence_threshold": (.01, 1), "iou_threshold": (.01, 1), "duplicate_radius": (1, 100),
              "low_severity_threshold": (.001, .99), "high_severity_threshold": (.001, 1),
              "frame_sampling_rate": (1, 120), "live_detection_rate": (.2, 5),
              "default_map_latitude": (-90, 90), "default_map_longitude": (-180, 180)}
    clean = {key: number(values[key], *bounds, key) for key, bounds in limits.items()}
    if clean["low_severity_threshold"] >= clean["high_severity_threshold"]:
        raise BadRequest("High severity threshold must exceed the low threshold.")
    clean["frame_sampling_rate"] = int(clean["frame_sampling_rate"])
    if not isinstance(values["auto_save_enabled"], bool):
        raise BadRequest("Automatic saving must be on or off.")
    clean["auto_save_enabled"] = values["auto_save_enabled"]
    clean["theme"] = choice(values["theme"], ("light", "dark"), "theme")
    repo().put("app_settings", g.actor, {**clean, "user_id": g.actor, "updated_at": now()})
    return ok(clean)
