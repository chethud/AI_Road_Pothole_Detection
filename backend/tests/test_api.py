from io import BytesIO
from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4

import pytest
from PIL import Image
from app import create_app
from config import DEFAULTS
from services.duplicate_service import iou, nearby
from services.gps_service import distance
from services.severity_service import severity


@pytest.fixture
def system(tmp_path):
    app = create_app({"TESTING": True, "DEMO": True, "DATA_DIR": tmp_path, "IMAGE_LIMIT": 4096})
    app.extensions["detector"].path = tmp_path / "missing.pt"
    client = app.test_client()
    login = client.post("/api/auth/demo", json={"password": app.config["DEMO_PASSWORD"]})
    token = login.json["data"]["token"]
    return app, client, {"Authorization": f"Bearer {token}"}


def jpg():
    stream = BytesIO()
    Image.new("RGB", (100, 100), "#353535").save(stream, "JPEG")
    stream.seek(0)
    return stream


def test_health_auth_and_model(system):
    _, client, headers = system
    assert client.get("/api/health").json["data"]["demo"]
    assert client.get("/api/potholes").status_code == 401
    assert client.post("/api/auth/demo", json={"password": "invalid"}).status_code == 401
    assert not client.get("/api/model/status", headers=headers).json["data"]["loaded"]
    response = client.post("/api/detect/image", data={"file": (jpg(), "road.jpg")}, headers=headers)
    assert response.status_code == 503 and response.json["error_code"] == "MODEL_NOT_LOADED"
    assert client.post("/api/auth/logout", headers=headers).status_code == 200
    assert client.get("/api/auth/profile", headers=headers).status_code == 401


def test_trusted_admin_profile(system):
    app, client, headers = system
    app.config["DEMO"] = False
    user = SimpleNamespace(id="user-1", user_metadata={"role": "admin"})
    app.extensions["supabase"] = SimpleNamespace(auth=SimpleNamespace(get_user=lambda _: SimpleNamespace(user=user)))
    assert client.get("/api/potholes", headers=headers).status_code == 403
    app.extensions["repo"].put("profiles", "user-1", {"role":"admin","full_name":"Test Administrator"})
    assert client.get("/api/potholes", headers=headers).status_code == 200


def test_upload_validation(system):
    _, client, headers = system
    assert client.post("/api/detect/image", data={"file": (BytesIO(b"invalid"),"bad.jpg")},headers=headers).status_code == 400
    assert client.post("/api/detect/image", data={"file": (BytesIO(b"a"*5000),"huge.jpg")},headers=headers).status_code == 413
    assert client.post("/api/detect/video", data={"file": (BytesIO(b"invalid"),"bad.mp4")},headers=headers).status_code == 400


def test_records_repairs_reports_and_archive(system):
    _, client, headers = system
    base = {"estimated_severity":"High","latitude":12.3,"longitude":76.6,"location_name":"=Demo road"}
    assert client.post("/api/potholes", json={**base,"latitude":91}, headers=headers).status_code == 400
    assert client.post("/api/potholes", json=[], headers=headers).status_code == 400
    item = client.post("/api/potholes", json=base, headers=headers).json["data"]
    path = "/api/potholes/" + item["id"]
    assert client.get(path, headers=headers).json["data"]["location_name"] == "=Demo road"
    assert client.get("/api/potholes?q=%3DDemo&severity=High", headers=headers).json["data"]["total"] == 1
    assert client.patch(path+"/status", json={"status":"Refused"}, headers=headers).status_code == 400
    changed = client.patch(path+"/status", json={"status":"Repaired","repair_notes":"Filled"}, headers=headers)
    assert changed.json["data"]["repaired_at"]
    history = client.get(path+"/history", headers=headers).json["data"]["repair_history"]
    assert history[0]["previous_status"] == "Pending" and history[0]["repair_notes"] == "Filled"
    assert b"'=Demo road" in client.get("/api/reports/csv", headers=headers).data
    assert client.get("/api/reports/pdf", headers=headers).data.startswith(b"%PDF")
    assert client.delete(path, headers=headers).status_code == 400
    assert client.patch(path, json={"is_archived":True}, headers=headers).status_code == 200
    assert client.post(path+"/restore", headers=headers).json["data"]["is_archived"] is False
    client.patch(path, json={"is_archived":True}, headers=headers)
    assert client.delete(path, headers=headers).status_code == 200
    assert client.get(path, headers=headers).status_code == 404


def test_real_save_workflow_with_mocked_inference(system, monkeypatch):
    app, client, headers = system
    detection = dict(id=str(uuid4()), class_name="pothole", confidence=.91, bounding_box=[5,5,40,40],
                     estimated_severity="High", area_ratio=.1225, image_width=100, image_height=100, inference_ms=10)
    monkeypatch.setattr(app.extensions["detector"], "predict", lambda *_: ([detection],10))
    result = client.post("/api/detect/image", data={"file":(jpg(),"test.jpg")}, headers=headers)
    assert result.json["data"]["detections"] == [detection]
    body = {"detection_id":detection["id"]}
    first = client.post("/api/detections/save", json=body, headers=headers)
    repeat = client.post("/api/detections/save", json=body, headers=headers)
    assert first.status_code == 201 and repeat.status_code == 200
    row = first.json["data"]["record"]
    assert row["id"] == repeat.json["data"]["record"]["id"]
    assert row["latitude"] is None
    assert client.get("/api/media/"+row["annotated_image_path"], headers=headers).mimetype == "image/jpeg"


def test_settings_and_severity_boundaries(system):
    _, client, headers = system
    assert client.patch("/api/settings", json={"confidence_threshold":9},headers=headers).status_code == 400
    assert client.patch("/api/settings", json={"low_severity_threshold":.4},headers=headers).status_code == 400
    assert client.patch("/api/settings", json={"frame_sampling_rate":8},headers=headers).json["data"]["frame_sampling_rate"] == 8
    assert client.get("/api/settings",headers=headers).json["data"]["frame_sampling_rate"] == 8
    assert severity([0,0,10,20],100,100,DEFAULTS) == ("Medium",.02)
    assert severity([0,0,20,40],100,100,DEFAULTS) == ("High",.08)
    assert severity([0,0,10,10],100,100,DEFAULTS) == ("Low",.01)


def test_candidate_proximity_and_overlap():
    assert 10 < distance(12,76,12.0001,76) < 12
    rows = [{"pothole_code":"near","is_archived":False,"latitude":12,"longitude":76}]
    assert nearby(rows,12,76,10) == ["near"]
    assert iou([0,0,10,10],[0,0,10,10]) == 1
    assert iou([0,0,10,10],[8,8,10,10]) == .04


def test_track_observation_merge(system):
    app, _, _ = system
    from services.database_service import record
    repo = app.extensions["repo"]
    session, track = str(uuid4()),str(uuid4())
    for confidence in (.5,.8):
        item = record({"estimated_severity":"Medium","source_type":"Video","confidence":confidence},"demo")
        observed = repo.observe(item, {"id":str(uuid4()),"confidence":confidence,"tracking_id":track,"detection_session_id":session})
    assert observed["observation_count"] == 2 and observed["confidence"] == .8


def test_voc_conversion(tmp_path):
    import sys
    sys.path.insert(0,str(Path(__file__).resolve().parents[2]/"machine_learning"))
    from prepare_dataset import labels
    xml=tmp_path/"road.xml"
    xml.write_text("<annotation><size><width>100</width><height>100</height></size><object><name>D10</name></object><object><name>D40</name><bndbox><xmin>10</xmin><ymin>20</ymin><xmax>30</xmax><ymax>60</ymax></bndbox></object></annotation>")
    assert labels(xml,100,100) == ["0 0.20000000 0.40000000 0.20000000 0.40000000"]
def test_video_worker_with_decoded_clip(system, tmp_path, monkeypatch):
    import cv2
    import numpy as np
    from time import monotonic, sleep

    app, client, headers = system
    detector = app.extensions["detector"]
    monkeypatch.setattr(detector, "status", lambda: {"weights_present": True})
    def infer_frame(image, settings, background=False):
        return [dict(id=str(uuid4()), class_name="pothole", confidence=.8, bounding_box=[4,4,16,16],
                     estimated_severity="High", area_ratio=.14, image_width=image.width,
                     image_height=image.height)], 5
    monkeypatch.setattr(detector, "predict", infer_frame)
    path = tmp_path / "road.avi"
    writer = cv2.VideoWriter(str(path),cv2.VideoWriter_fourcc(*"MJPG"),10,(32,32))
    if not writer.isOpened():
        pytest.skip("Local OpenCV distribution cannot encode MJPEG test input")
    try:
        for _ in range(12):
            writer.write(np.zeros((32,32,3),dtype=np.uint8))
    finally:
        writer.release()
    created = client.post("/api/detect/video", data={
        "file":(BytesIO(path.read_bytes()),"road.avi","video/x-msvideo"),"sampling":"2",
        "gps":(BytesIO(b"seconds,latitude,longitude\n0,12.3,76.6\n"),"location.csv")}, headers=headers)
    assert created.status_code == 202
    job = "/api/detect/video/" + created.json["data"]["id"]
    deadline = monotonic()+10
    while monotonic() < deadline:
        status = client.get(job, headers=headers).json["data"]
        if status["state"] in ("Completed","Failed"):
            break
        sleep(.03)
    assert status["state"] == "Completed"
    assert status["processed_frames"] == 12
    assert status["tracked_detection_count"] == 1
    result = client.get(job+"/result",headers=headers).json["data"]
    assert result["detections"][0]["gps"]["location_source"] == "Video GPS"
    response = client.get(job+"/result?download=true",headers=headers)
    assert response.status_code == 200
    assert result["format"] == ".mp4" and response.mimetype == "video/mp4"
    assert b"ftyp" in response.data[:32]


def test_live_frame_tracks_merge_only_same_session(system, monkeypatch):
    app, client, headers = system
    def infer_frame(*args):
        return [dict(id=str(uuid4()), class_name="pothole", confidence=.8,
                     bounding_box=[2,2,20,20], estimated_severity="Medium", area_ratio=.0324,
                     image_width=100, image_height=100)], 5
    monkeypatch.setattr(app.extensions["detector"],"predict",infer_frame)
    session = str(uuid4())
    for _ in range(2):
        result = client.post("/api/detect/frame", data={
            "file":(jpg(),"frame.jpg"),"session_id":session}, headers=headers)
        assert result.status_code == 200
        saved = client.post("/api/detections/save", json={
            "detection_id":result.json["data"]["detections"][0]["id"]}, headers=headers)
        assert saved.status_code == 201
    assert saved.json["data"]["record"]["observation_count"] == 2

def test_demo_signup_and_login(system):
    app, client, _ = system
    account = {"full_name":"Local Operator", "email":"operator@example.test", "password":"local-test-password"}
    path = "/api/auth/demo/signup"
    assert client.post(path, json={**account, "password":"short"}).status_code == 400
    assert client.post(path, json=account).status_code == 201
    assert client.post(path, json=account).status_code == 409
    stored = app.extensions["repo"].get("demo_accounts", account["email"])
    assert stored["password_hash"] != account["password"]
    signed_in = client.post("/api/auth/demo", json={**account, "email":"OPERATOR@example.test"})
    assert signed_in.status_code == 200
    token = signed_in.json["data"]["token"]
    assert client.get("/api/auth/profile", headers={"Authorization": f"Bearer {token}"}).json["data"]["full_name"] == account["full_name"]
    app.config["DEMO"] = False
    assert client.post(path, json=account).status_code == 404

def test_video_road_area_masks_background_and_restores_coordinates():
    from services.video_service import RoadArea, parse_road_area
    from werkzeug.exceptions import BadRequest

    with pytest.raises(BadRequest):
        parse_road_area('[[0,0],[1,1],[2,0]]')
    points = parse_road_area('[[0.25,0.25],[0.75,0.25],[0.25,0.75]]')

    def predict(crop, settings, background):
        assert background
        assert crop.getpixel((48,48)) == (114,114,114)
        return [
            {"bounding_box":[4,4,20,20],"confidence":.8},
            {"bounding_box":[40,40,48,48],"confidence":.99},
        ], 1

    classifier = SimpleNamespace(predict=predict)
    found = RoadArea(points, 100, 100).predict(classifier, Image.new("RGB",(100,100)), DEFAULTS)
    assert len(found) == 1
    assert found[0]["bounding_box"] == [29,29,45,45]
    assert found[0]["image_width"] == 100
    assert found[0]["estimated_severity"] == "Medium"

def test_history_includes_unsaved_and_zero_detection_runs(system, monkeypatch):
    app, client, headers = system
    monkeypatch.setattr(app.extensions["detector"],"predict",lambda *args: ([], 20))
    analyzed = client.post("/api/detect/image",data={"file":(jpg(),"zero.jpg")},headers=headers)
    assert analyzed.status_code == 200
    key = analyzed.json["data"]["run_id"]
    assert client.get("/api/detections/history").status_code == 401
    listing = client.get("/api/detections/history?source=Image",headers=headers).json["data"]
    assert listing["total"] == 1 and listing["items"][0]["candidate_count"] == 0
    assert "result" not in listing["items"][0]
    assert client.get("/api/detections/history?source=Video",headers=headers).json["data"]["total"] == 0
    result = client.get("/api/detections/history/"+key,headers=headers).json["data"]
    assert result["filename"] == "zero.jpg" and result["status"] == "Completed"
    assert result["result"]["annotated"].startswith("data:image/jpeg;base64,")
    assert not app.extensions["repo"].all("detection_history")
