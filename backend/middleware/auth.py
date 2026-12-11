import hmac
import secrets
import time
import re
from flask import g, request, current_app
from werkzeug.security import generate_password_hash, check_password_hash
from werkzeug.exceptions import BadRequest, Conflict, Forbidden, Unauthorized, ServiceUnavailable

def authenticate():
    scheme, _, token = request.headers.get("Authorization", "").partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise Unauthorized("Sign in to continue.")
    if current_app.config["DEMO"]:
        session = current_app.extensions["demo_sessions"].get(token)
        if not session or session["expiry"] < time.time():
            raise Unauthorized("Your demonstration session has expired.")
        g.actor = "demo"
        g.profile = {"full_name": session["full_name"], "role": "admin"}
        return
    from supabase_auth.errors import AuthApiError
    try:
        user = current_app.extensions["supabase"].auth.get_user(token).user
    except AuthApiError as error:
        if error.status >= 500:
            raise ServiceUnavailable("Authentication service unavailable.") from error
        raise Unauthorized("Your session is invalid or expired.") from error
    if user is None:
        raise Unauthorized("Your session is invalid.")
    g.actor = str(user.id)
    g.profile = current_app.extensions["repo"].get("profiles", g.actor)
    if not g.profile or g.profile["role"] != "admin":
        raise Forbidden("Administrator access is required.")

def demo_signup(name, email, password):
    if not isinstance(name, str) or not 1 <= len(name.strip()) <= 80:
        raise BadRequest("Enter a name between 1 and 80 characters.")
    if not isinstance(email, str) or len(email) > 254 or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email.strip()):
        raise BadRequest("Enter a valid email address.")
    if not isinstance(password, str) or not 8 <= len(password) <= 128:
        raise BadRequest("Use a password between 8 and 128 characters.")
    account = {"full_name": name.strip(), "password_hash": generate_password_hash(password)}
    if not current_app.extensions["repo"].add_demo_account(email.strip().casefold(), account):
        raise Conflict("An account with this email already exists.")


def demo_login(password, email=None):
    if not isinstance(password, str) or len(password) > 128:
        raise Unauthorized("Invalid email or password.")
    full_name = "Demo Administrator"
    if email:
        account = current_app.extensions["repo"].get("demo_accounts", email.strip().casefold()) if isinstance(email, str) else None
        if not account or not check_password_hash(account["password_hash"], password):
            raise Unauthorized("Invalid email or password.")
        full_name = account["full_name"]
    elif not hmac.compare_digest(password.encode(), current_app.config["DEMO_PASSWORD"].encode()):
        raise Unauthorized("Invalid demo password.")
    token = secrets.token_urlsafe(32)
    sessions = current_app.extensions["demo_sessions"]
    for key, session in list(sessions.items()):
        if session["expiry"] < time.time():
            sessions.pop(key, None)
    sessions[token] = {"expiry": time.time() + 8 * 3600, "full_name": full_name}
    return token
