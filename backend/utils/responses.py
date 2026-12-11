from flask import current_app, g, jsonify, request
from werkzeug.exceptions import BadRequest
from config import DEFAULTS

def ok(data, status=200):
    return jsonify(success=True, message="OK", data=data), status

def body():
    value = request.get_json(silent=True)
    if not isinstance(value, dict):
        raise BadRequest("Expected a JSON object.")
    return value

def repo():
    return current_app.extensions["repo"]

def settings():
    stored = repo().get("app_settings", g.actor) or {}
    return {key: stored.get(key, value) for key, value in DEFAULTS.items()}
