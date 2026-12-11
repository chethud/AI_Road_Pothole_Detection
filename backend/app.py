import os
from pathlib import Path
from flask import Flask, jsonify, request
from flask_cors import CORS
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address
from werkzeug.exceptions import HTTPException, ServiceUnavailable

from config import ROOT, DEFAULTS
from middleware.auth import authenticate
from services.database_service import Repository
from services.storage_service import Storage
from services.yolo_service import Detector
from routes.core import core, login, signup
from routes.detection import detection, Processing


def create_app(overrides=None):
    app = Flask(__name__)
    app.config.update(DEMO=os.getenv("DEMO_MODE", "false").lower() == "true",
                      PRODUCTION=os.getenv("APP_ENV") == "production",
                      DEMO_PASSWORD=os.getenv("DEMO_PASSWORD", "potholewatch-demo"),
                      DATA_DIR=ROOT / os.getenv("DATA_DIR", "outputs"),
                      IMAGE_LIMIT=int(os.getenv("MAX_IMAGE_SIZE_MB", "10")) * 1024**2,
                      VIDEO_LIMIT=int(os.getenv("MAX_VIDEO_SIZE_MB", "100")) * 1024**2)
    app.config.update(overrides or {})
    if app.config["DEMO"] and app.config["PRODUCTION"]:
        raise RuntimeError("Demo mode is disabled in production.")
    app.config["MAX_CONTENT_LENGTH"] = max(app.config["IMAGE_LIMIT"], app.config["VIDEO_LIMIT"]) + 1024**2
    client = None
    if not app.config["DEMO"]:
        url, anon, service = (os.getenv("SUPABASE_" + key) for key in ("URL", "ANON_KEY", "SERVICE_ROLE_KEY"))
        if not all((url, anon, service)):
            raise RuntimeError("Configure SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY, or explicitly enable DEMO_MODE.")
        from supabase import create_client
        client = create_client(url, service)
    root = Path(app.config["DATA_DIR"])
    root.mkdir(parents=True, exist_ok=True)
    model_path = ROOT / "models/best.pt"
    published_model = ROOT / "models/published-yolov8s.onnx"
    if app.config["DEMO"] and not model_path.is_file() and published_model.is_file():
        model_path = published_model
    app.extensions.update(repo=Repository(root / "demo.sqlite", client), supabase=client,
                          storage=Storage(root / "evidence", client), demo_sessions={},
                          detector=Detector(ROOT / os.getenv("MODEL_PATH", str(model_path)),
                                            os.getenv("MODEL_DEVICE", "cpu"), int(os.getenv("MODEL_IMAGE_SIZE", "640"))),
                          processing=Processing(root / "processing"))
    CORS(app, resources={r"/api/*": {"origins": os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")}})
    limiter = Limiter(get_remote_address, app=app, default_limits=["900 per minute"],
                      storage_uri=os.getenv("RATE_LIMIT_STORAGE", "memory://"))
    limiter.limit("10/minute")(login)
    limiter.limit("5/minute")(signup)
    app.register_blueprint(core)
    app.register_blueprint(detection)

    @app.before_request
    def gate():
        if request.method != "OPTIONS" and request.endpoint and request.endpoint not in {"core.health", "core.login", "core.signup", "static"}:
            authenticate()

    @app.errorhandler(HTTPException)
    def request_error(error):
        code = "MODEL_NOT_LOADED" if isinstance(error, ServiceUnavailable) and "model" in error.description.lower() else error.name.upper().replace(" ", "_")
        return jsonify(success=False, message=error.description, error_code=code), error.code

    @app.errorhandler(Exception)
    def unexpected(error):
        app.logger.exception("Request failed")
        return jsonify(success=False, message="The service could not complete the request.", error_code="INTERNAL_ERROR"), 500

    return app


if __name__ == "__main__":
    application = create_app()
    from waitress import serve
    serve(application, host=os.getenv("HOST", "127.0.0.1"), port=int(os.getenv("PORT", "5000")),
          max_request_body_size=application.config["MAX_CONTENT_LENGTH"], threads=8)
