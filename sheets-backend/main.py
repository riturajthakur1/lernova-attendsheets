from fastapi import FastAPI, HTTPException, Depends, status, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.trustedhost import TrustedHostMiddleware
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel, ConfigDict, EmailStr, field_validator, Field
from typing import Optional, List, Dict, Any, Callable, Literal
import json
import os
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
from html import escape as escape_html
from urllib.parse import urlsplit, parse_qs
import string
import secrets
from dotenv import load_dotenv
import sib_api_v3_sdk
from sib_api_v3_sdk.rest import ApiException
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from starlette.middleware.base import BaseHTTPMiddleware
import asyncio
import time
from enterprise import PASSWORD_HASH_ITERATIONS
from pymongo.errors import DuplicateKeyError
from console_encoding import configure_console_streams

configure_console_streams()

# Load environment variables from this file's directory so running uvicorn from repo root still works
ENV_PATH = os.path.join(os.path.dirname(__file__), ".env")
load_dotenv(dotenv_path=ENV_PATH)

app = FastAPI(title="Lernova Attendsheets API",
    docs_url=None if os.getenv("APP_ENV", "development").strip().lower() == "production" else "/docs",
    redoc_url=None if os.getenv("APP_ENV", "development").strip().lower() == "production" else "/redoc",
    openapi_url=None if os.getenv("APP_ENV", "development").strip().lower() == "production" else "/openapi.json")


@app.exception_handler(RequestValidationError)
async def invalid_request(request: Request, exc: RequestValidationError):
    # Never echo input, context, password, OTP or arbitrary user payloads.
    return JSONResponse(status_code=422, content={"detail": [
        {"loc": list(error["loc"]), "msg": "Invalid field value", "type": error["type"]}
        for error in exc.errors()[:20]
    ]})

# Environment
APP_ENV = os.getenv("APP_ENV", "development").strip().lower()
if APP_ENV not in {"development", "production"}:
    raise ValueError("APP_ENV must be development or production")
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:3000").rstrip("/")
frontend_origin = urlsplit(FRONTEND_URL)
if frontend_origin.scheme not in {"http", "https"} or not frontend_origin.netloc or frontend_origin.username or frontend_origin.password or frontend_origin.query or frontend_origin.fragment:
    raise ValueError("FRONTEND_URL must be an HTTP(S) frontend URL without credentials, a query, or a fragment")
EMAIL_LOGO_URL = escape_html(FRONTEND_URL + "/logo.png", quote=True)

# CORS Configuration
# In production you should set CORS_ORIGINS to a comma-separated list, e.g.
#   CORS_ORIGINS=https://yourdomain.com,https://www.yourdomain.com
cors_origins_env = os.getenv("CORS_ORIGINS", "").strip()

cors_kwargs: Dict[str, Any] = {
    "allow_credentials": True,
    "allow_methods": ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    "allow_headers": ["Authorization", "Content-Type", "X-Requested-With"],
}

if APP_ENV == "production" and not cors_origins_env:
    raise ValueError("CORS_ORIGINS must list the frontend origin in production")

if cors_origins_env:
    # Strict allow-list
    cors_kwargs["allow_origins"] = [o.strip() for o in cors_origins_env.split(",") if o.strip()]
else:
    # Dev-friendly defaults (localhost + LAN IPs for phone/tablet testing)
    cors_kwargs["allow_origins"] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:3001",
        "http://127.0.0.1:3001",
    ]

if APP_ENV == "production":
    origins = cors_kwargs["allow_origins"]
    if frontend_origin.scheme != "https" or FRONTEND_URL not in origins:
        raise ValueError("Production FRONTEND_URL must be HTTPS and included in CORS_ORIGINS")
    for allowed_origin in origins:
        parsed = urlsplit(allowed_origin)
        if parsed.scheme != "https" or not parsed.netloc or parsed.path or parsed.query or parsed.fragment or parsed.username or parsed.password:
            raise ValueError("Production CORS_ORIGINS must contain exact HTTPS origins")


if APP_ENV == "production":
    allowed_hosts = [host.strip() for host in os.getenv('ALLOWED_HOSTS', '').split(',') if host.strip()]
    render_hostname = os.getenv('RENDER_EXTERNAL_HOSTNAME', '').strip()
    if render_hostname and render_hostname not in allowed_hosts:
        allowed_hosts.append(render_hostname)
    if not allowed_hosts or any('*' in host or '/' in host or ':' in host for host in allowed_hosts):
        raise ValueError('ALLOWED_HOSTS must list exact production API hostnames without schemes or ports')
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=allowed_hosts)

SECRET_KEY = os.getenv("SECRET_KEY") or (secrets.token_urlsafe(48) if APP_ENV == "development" else "")
if APP_ENV != "development" and (len(SECRET_KEY) < 32 or SECRET_KEY == "your-secret-key-change-this-in-production"):
    raise ValueError("SECRET_KEY must be set in production")
os.environ["SECRET_KEY"] = SECRET_KEY

if APP_ENV == "production":
    mongo_options = {key.lower(): values[-1].lower() for key, values in parse_qs(urlsplit(os.getenv('MONGO_URI', '')).query).items()}
    mongo_scheme = urlsplit(os.getenv('MONGO_URI', '')).scheme
    tls_enabled = mongo_options.get('tls', mongo_options.get('ssl', 'true' if mongo_scheme == 'mongodb+srv' else 'false')) == 'true'
    if not tls_enabled or any(mongo_options.get(key) == 'true' for key in ('tlsallowinvalidcertificates', 'tlsallowinvalidhostnames', 'tlsinsecure')):
        raise ValueError('Production MongoDB must use TLS with certificate and hostname verification')

# Reject invalid budget configuration at startup, before serving traffic.
for budget_name, default, minimum, maximum in [('API_REQUESTS_PER_MINUTE', 300, 1, 10000), ('EMAIL_DAILY_SEND_LIMIT', 200, 0, 10000)]:
    try:
        value = int(os.getenv(budget_name, str(default)))
    except ValueError:
        raise ValueError(budget_name + ' must be an integer') from None
    if not minimum <= value <= maximum:
        raise ValueError(budget_name + ' is outside its supported range')
    os.environ[budget_name] = str(value)

if os.getenv('API_PROXY_SECRET') and len(os.environ['API_PROXY_SECRET']) < 32:
    raise ValueError('API_PROXY_SECRET must contain at least 32 characters')

# Check database type from environment
DB_TYPE = os.getenv("DB_TYPE", "mongodb")  # "file" or "mongodb"

if DB_TYPE == "mongodb":
    from mongodb_manager import MongoDBManager
    MONGO_URI = os.getenv("MONGO_URI")
    MONGO_DB_NAME = os.getenv("MONGO_DB_NAME", "lernova_db")

    if not MONGO_URI:
        raise ValueError("MONGO_URI environment variable not set")

    db = MongoDBManager(mongo_uri=MONGO_URI, db_name=MONGO_DB_NAME)
else:
    raise RuntimeError("Enterprise workspaces require DB_TYPE=mongodb and MONGO_URI. No sample database is created.")

# ==================== TIMEOUT MIDDLEWARE ====================

class TimeoutMiddleware(BaseHTTPMiddleware):
    """
    Middleware to enforce request timeouts
    Prevents requests from hanging indefinitely
    """

    def __init__(self, app, timeout: int = 30):
        super().__init__(app)
        self.timeout = timeout

    async def dispatch(
        self,
        request: Request,
        call_next: Callable
    ) -> Response:
        start_time = time.time()

        try:
            # Set timeout for request processing
            response = await asyncio.wait_for(
                call_next(request),
                timeout=self.timeout
            )

            # Log slow requests
            duration = time.time() - start_time
            if duration > 5:  # Warn on requests > 5 seconds
                pass

            return response

        except asyncio.TimeoutError:
            duration = time.time() - start_time

            return JSONResponse(
                status_code=504,
                content={
                    "detail": f"Request timeout - operation took longer than {self.timeout} seconds",
                    "error": "GATEWAY_TIMEOUT",
                    "path": str(request.url.path),
                    "method": request.method
                }
            )
        except Exception as e:
            raise

# Add middleware to app
app.add_middleware(TimeoutMiddleware, timeout=30)

class RequestTimingMiddleware(BaseHTTPMiddleware):
    """Expose timing without recording URLs, identifiers or request bodies."""

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        start_time = time.time()

        try:
            response = await call_next(request)
            duration = time.time() - start_time

            status_icon = "✅" if response.status_code < 400 else "❌"

            response.headers["X-Process-Time"] = f"{duration:.4f}"
            return response

        except Exception as e:
            duration = time.time() - start_time
            raise

# Add after TimeoutMiddleware
app.add_middleware(RequestTimingMiddleware)

# Security
security = HTTPBearer(auto_error=False)

# Configuration
if not db._otp_hash_pepper:
    db._otp_hash_pepper = SECRET_KEY
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24 * 7  # 7 days
ACCESS_TOKEN_COOKIE_NAME = "access_token"
COOKIE_SECURE = APP_ENV == "production"

# Brevo Configuration
BREVO_API_KEY = os.getenv("BREVO_API_KEY")
FROM_EMAIL = os.getenv("FROM_EMAIL")

# Initialize Brevo
configuration = sib_api_v3_sdk.Configuration()
configuration.api_key['api-key'] = BREVO_API_KEY

# Verification codes are now stored in MongoDB instead of memory
# This allows the app to work across server restarts and multiple instances

from security_controls import (issue_token, authenticate, install_http_controls, find_account,
    consume_reset_code, reset_account_password, public_account, account_collection, validate_roster, consume_mail_budget)
install_http_controls(app, db, APP_ENV == 'production', cors_kwargs['allow_origins'])

# ==================== PYDANTIC MODELS ====================


class StudentEnrollmentRequest(BaseModel):
    class_id: str
    name: str = Field(min_length=1, max_length=160)
    rollNo: str
    email: EmailStr
    custom_fields: Optional[Dict[str, str]] = None


class PasswordResetRequest(BaseModel):
    email: EmailStr

class VerifyResetCodeRequest(BaseModel):
    email: EmailStr
    code: str = Field(pattern=r"^\d{6}$")
    new_password: str = Field(min_length=10, max_length=128)

class UpdateProfileRequest(BaseModel):
    name: str = Field(min_length=1, max_length=160)

class ChangePasswordRequest(BaseModel):
    code: str = Field(pattern=r"^\d{6}$")
    new_password: str = Field(min_length=10, max_length=128)

class UserResponse(BaseModel):
    role: str = "teacher"
    institution_id: Optional[str] = None
    department_id: Optional[str] = None
    batch_id: Optional[str] = None
    plan_tier: Optional[str] = None
    teacher_id: Optional[str] = None
    device_pending: bool = False
    id: str
    email: str
    name: str = Field(min_length=1, max_length=160)


class ClassRequest(BaseModel):
    subject: str = Field(default="", max_length=160)
    academic_unit_id: Optional[str] = Field(default=None, max_length=200)
    batch_id: Optional[str] = Field(default=None, max_length=200)
    id: int
    name: str = Field(min_length=1, max_length=160)
    students: List[Dict[str, Any]] = Field(max_length=10000)
    customColumns: List[Dict[str, Any]] = Field(max_length=100)
    thresholds: Optional[Dict[str, Any]] = None
    enrollment_mode: Optional[Literal["manual_entry", "enrollment_via_id", "link_based_enrollment", "import_data"]] = "manual_entry"
    sorting_mode: Optional[str] = None

    @field_validator('students')
    @classmethod
    def validate_students(cls, rows):
        return validate_roster(rows)

class ContactRequest(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    email: EmailStr
    subject: str = Field(min_length=1, max_length=200)
    message: str = Field(min_length=10, max_length=5000)


class AttendanceSessionRequest(BaseModel):
    class_id: str
    date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    sessionName: str = Field(min_length=1, max_length=120)
    startTime: str = Field(max_length=40)
    endTime: str = Field(max_length=40)

class QRScanRequest(BaseModel):
    class_id: str
    qr_code: str = Field(max_length=4096)

class SessionAttendanceUpdate(BaseModel):
    session_id: str
    student_id: str
    status: Literal["P", "A", "L"]

class SessionData(BaseModel):
    id: str
    name: str = Field(min_length=1, max_length=160)
    status: Optional[str] = None  # ✅ This allows null

    model_config = ConfigDict(extra="allow", validate_assignment=True)

    @field_validator('status')
    @classmethod
    def validate_status(cls, v):
        # ✅ Allow None/null values
        if v is None:
            return None
        # ✅ Only validate if value is provided
        if v not in ['P', 'A', 'L']:
            raise ValueError('Status must be P, A, L, or null')
        return v


class MultiSessionAttendanceUpdate(BaseModel):
    student_id: str
    date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    sessions: List[SessionData] = Field(max_length=100)

    model_config = ConfigDict(extra="allow")


class DeviceRequestResponse(BaseModel):
    action: Literal["approve", "reject"]

# ==================== HELPER FUNCTIONS ====================

def get_current_session_number_for_date(class_data: dict, date: str) -> int:
    """
    Calculate what the next session number should be based on existing attendance.
    FIXED: Now respects manually entered sessions.
    """
    max_sessions = 0

    students = class_data.get("students", [])

    for student in students:
        attendance = student.get("attendance", {})
        day_data = attendance.get(date)

        if not day_data:
            continue

        # Count sessions for this student on this date
        session_count = 0

        if isinstance(day_data, dict) and "sessions" in day_data:
            # NEW FORMAT: { sessions: [...], updated_at: "..." }
            session_count = len(day_data["sessions"])
        elif isinstance(day_data, dict) and "status" in day_data:
            # OLD FORMAT: { status: 'P', count: 2 }
            session_count = day_data.get("count", 1)
        elif isinstance(day_data, str):
            # VERY OLD FORMAT: 'P' | 'A' | 'L'
            session_count = 1

        # Track the maximum
        max_sessions = max(max_sessions, session_count)

    # Next session number is max + 1 (respects manual entries)
    return max_sessions + 1

def get_password_hash(password: str) -> str:
    """
    Hash a password using PBKDF2-HMAC-SHA256 with random salt.
    Format: pbkdf2_sha256$iterations$salt$hash
    """
    salt = secrets.token_hex(16)
    hashed = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt.encode("utf-8"),
        PASSWORD_HASH_ITERATIONS,
    ).hex()
    return f"pbkdf2_sha256${PASSWORD_HASH_ITERATIONS}${salt}${hashed}"


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify password against PBKDF2 hash (with legacy SHA-256 fallback)."""
    if not hashed_password:
        return False

    if hashed_password.startswith("pbkdf2_sha256$"):
        try:
            _, iterations, salt, expected_hash = hashed_password.split("$", 3)
            calculated_hash = hashlib.pbkdf2_hmac(
                "sha256",
                plain_password.encode("utf-8"),
                salt.encode("utf-8"),
                int(iterations),
            ).hex()
            return hmac.compare_digest(calculated_hash, expected_hash)
        except Exception:
            return False

    legacy_hash = hashlib.sha256(plain_password.encode("utf-8")).hexdigest()
    return hmac.compare_digest(legacy_hash, hashed_password)


def is_legacy_password_hash(hashed_password: str) -> bool:
    return bool(hashed_password) and not hashed_password.startswith("pbkdf2_sha256$")


def set_auth_cookie(response: Response, token: str, persistent: bool = False) -> None:
    response.set_cookie(
        key=ACCESS_TOKEN_COOKIE_NAME,
        value=token,
        httponly=True,
        secure=COOKIE_SECURE,
        samesite="lax",
        max_age=ACCESS_TOKEN_EXPIRE_MINUTES * 60 if persistent else None,
        path="/",
    )


def clear_auth_cookie(response: Response) -> None:
    response.delete_cookie(
        key=ACCESS_TOKEN_COOKIE_NAME,
        path="/",
        samesite="lax",
    )


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None):
    return issue_token(db, data, SECRET_KEY, ALGORITHM,
                       expires_delta or timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES))


def generate_verification_code() -> str:
    """Generate a 6-digit verification code"""
    return ''.join(secrets.choice(string.digits) for _ in range(6))

def mask_email(email: str) -> str:
    """Mask email for logs to avoid leaking full identifiers."""
    if "@" not in email:
        return "***"
    local, domain = email.split("@", 1)
    if len(local) <= 2:
        masked_local = local[0] + "*" if local else "*"
    else:
        masked_local = local[:2] + "*" * (len(local) - 2)
    return f"{masked_local}@{domain}"

def mask_email_for_teacher_response(email: Optional[str]) -> str:
    """Mask student email in teacher-facing API payloads."""
    if not email:
        return ""
    return mask_email(str(email))


def send_verification_email(to_email: str, code: str, name: str):
    """Send verification email using Brevo within the shared daily budget."""
    if not consume_mail_budget(db):
        return False
    safe_name = escape_html(str(name))
    try:
        api_instance = sib_api_v3_sdk.TransactionalEmailsApi(
            sib_api_v3_sdk.ApiClient(configuration)
        )

        html = f"""
        <!DOCTYPE html>
        <html lang="en">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>Email Verification</title>
        </head>
        <body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #a8edea;">
            <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background: linear-gradient(135deg, #a8edea 0%, #c2f5e9 100%); min-height: 100vh;">
                <tr>
                    <td style="padding: 40px 20px;">
                        <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="max-width: 600px; margin: 0 auto; background: white; border-radius: 20px; box-shadow: 0 10px 40px rgba(0, 0, 0, 0.1); overflow: hidden;">

                            <!-- Header Section -->
                            <tr>
                                <td style="background: linear-gradient(135deg, #16a085 0%, #2ecc71 100%); padding: 50px 40px; text-align: center;">
                                    <!-- Icon -->
                                    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="70" style="margin: 0 auto 20px; background: white; border-radius: 14px; box-shadow: 0 4px 15px rgba(0, 0, 0, 0.1);">
                                        <tr>
                                            <td style="padding: 5px; text-align: center;">
                                                <img src="{EMAIL_LOGO_URL}" alt="Logo" width="80" height="80" />
                                            </td>
                                        </tr>
                                    </table>
                                    <!-- Title -->
                                    <h1 style="margin: 0 0 8px 0; color: white; font-size: 28px; font-weight: 600;">Lernova Attendsheets</h1>
                                    <p style="margin: 0; color: white; font-size: 15px; opacity: 0.95;">Modern Attendance Management</p>
                                </td>
                            </tr>

                            <!-- Content Section -->
                            <tr>
                                <td style="padding: 40px;">
                                    <!-- Welcome Message -->
                                    <h2 style="margin: 0 0 20px 0; color: #2c3e50; font-size: 26px; font-weight: 600;">Welcome, {safe_name}! 👋</h2>
                                    <p style="margin: 0 0 30px 0; color: #7f8c8d; font-size: 15px; line-height: 1.6;">
                                        Thank you for signing up for Lernova Attendsheets. To complete your registration and start managing attendance, please verify your email address.
                                    </p>

                                    <!-- Code Section -->
                                    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="margin-bottom: 25px; background: linear-gradient(135deg, #d4f1f4 0%, #c3f0d8 100%); border-radius: 16px;">
                                        <tr>
                                            <td style="padding: 30px; text-align: center;">
                                                <p style="margin: 0 0 15px 0; font-size: 11px; font-weight: 600; letter-spacing: 1.5px; color: #16a085; text-transform: uppercase;">Your Verification Code</p>

                                                <!-- Code Box -->
                                                <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background: white; border-radius: 12px; margin-bottom: 15px;">
                                                    <tr>
                                                        <td style="padding: 20px; text-align: center;">
                                                            <span style="font-size: 42px; font-weight: 700; letter-spacing: 14px; color: #16a085; font-family: 'Courier New', monospace;">{code}</span>
                                                        </td>
                                                    </tr>
                                                </table>

                                                <p style="margin: 0; font-size: 13px; color: #16a085;">This code will expire in 15 minutes</p>
                                            </td>
                                        </tr>
                                    </table>

                                    <!-- Security Tip -->
                                    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background: #f8f9fa; border-left: 4px solid #16a085; border-radius: 8px;">
                                        <tr>
                                            <td style="padding: 15px 20px;">
                                                <p style="margin: 0 0 5px 0; color: #2c3e50; font-size: 14px; font-weight: 600;">Security Tip:</p>
                                                <p style="margin: 0; color: #7f8c8d; font-size: 13px; line-height: 1.5;">If you didn't create an account with Lernova Attendsheets, you can safely ignore this email.</p>
                                            </td>
                                        </tr>
                                    </table>
                                </td>
                            </tr>

                            <!-- Footer Section -->
                            <tr>
                                <td style="padding: 30px 40px; text-align: center; border-top: 1px solid #ecf0f1;">
                                    <p style="margin: 0 0 10px 0; color: #95a5a6; font-size: 14px;">
                                        Need help? Contact us at <a href="mailto:lernova.attendsheets@gmail.com" style="color: #16a085; text-decoration: none; font-weight: 500;">lernova.attendsheets@gmail.com</a>
                                    </p>
                                    <p style="margin: 0; color: #95a5a6; font-size: 12px;">
                                        © 2026 Lernova Attendsheets by Lernova. All rights reserved.<br>
                                        Built by students at Atharva University, Mumbai
                                    </p>
                                </td>
                            </tr>

                        </table>
                    </td>
                </tr>
            </table>
        </body>
        </html>
        """

        send_smtp_email = sib_api_v3_sdk.SendSmtpEmail(
            to=[{"email": to_email, "name": name}],
            sender={"email": FROM_EMAIL, "name": "Lernova Attendsheets"},
            subject="Verify Your Lernova Attendsheets Account",
            html_content=html
        )

        api_response = api_instance.send_transac_email(send_smtp_email, _request_timeout=10)
        return True

    except ApiException as e:
        return False
    except Exception as e:
        return False

def send_password_reset_email(to_email: str, code: str, name: str):
    """Send password reset email using Brevo within the shared daily budget."""
    if not consume_mail_budget(db):
        return False
    safe_name = escape_html(str(name))
    try:
        api_instance = sib_api_v3_sdk.TransactionalEmailsApi(
            sib_api_v3_sdk.ApiClient(configuration)
        )

        html = f"""
        <!DOCTYPE html>
        <html lang="en">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>Password Reset</title>
        </head>
        <body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #a8edea;">
            <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background: linear-gradient(135deg, #a8edea 0%, #c2f5e9 100%); min-height: 100vh;">
                <tr>
                    <td style="padding: 40px 20px;">
                        <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="max-width: 600px; margin: 0 auto; background: white; border-radius: 20px; box-shadow: 0 10px 40px rgba(0, 0, 0, 0.1); overflow: hidden;">

                            <!-- Header Section -->
                            <tr>
                                <td style="background: linear-gradient(135deg, #16a085 0%, #2ecc71 100%); padding: 50px 40px; text-align: center;">
                                    <!-- Icon -->
                                    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="70" style="margin: 0 auto 20px; background: white; border-radius: 14px; box-shadow: 0 4px 15px rgba(0, 0, 0, 0.1);">
                                        <tr>
                                            <td style="padding: 5px; text-align: center;">
                                                <img src="{EMAIL_LOGO_URL}" alt="Logo" width="80" height="80" />
                                            </td>
                                        </tr>
                                    </table>
                                    <!-- Title -->
                                    <h1 style="margin: 0 0 8px 0; color: white; font-size: 28px; font-weight: 600;">Password Reset</h1>
                                    <p style="margin: 0; color: white; font-size: 15px; opacity: 0.95;">Lernova Attendsheets</p>
                                </td>
                            </tr>

                            <!-- Content Section -->
                            <tr>
                                <td style="padding: 40px;">
                                    <!-- Welcome Message -->
                                    <h2 style="margin: 0 0 20px 0; color: #2c3e50; font-size: 26px; font-weight: 600;">Hi {safe_name}, 🔒</h2>
                                    <p style="margin: 0 0 30px 0; color: #7f8c8d; font-size: 15px; line-height: 1.6;">
                                        We received a request to reset your password for your Lernova Attendsheets account. Use the verification code below to set a new password.
                                    </p>

                                    <!-- Code Section -->
                                    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="margin-bottom: 25px; background: linear-gradient(135deg, #d4f1f4 0%, #c3f0d8 100%); border-radius: 16px;">
                                        <tr>
                                            <td style="padding: 30px; text-align: center;">
                                                <p style="margin: 0 0 15px 0; font-size: 11px; font-weight: 600; letter-spacing: 1.5px; color: #16a085; text-transform: uppercase;">Your Password Reset Code</p>

                                                <!-- Code Box -->
                                                <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background: white; border-radius: 12px; margin-bottom: 15px;">
                                                    <tr>
                                                        <td style="padding: 20px; text-align: center;">
                                                            <span style="font-size: 42px; font-weight: 700; letter-spacing: 14px; color: #16a085; font-family: 'Courier New', monospace;">{code}</span>
                                                        </td>
                                                    </tr>
                                                </table>

                                                <p style="margin: 0; font-size: 13px; color: #16a085;">This code will expire in 15 minutes</p>
                                            </td>
                                        </tr>
                                    </table>

                                    <!-- Security Tip -->
                                    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background: #f8f9fa; border-left: 4px solid #e74c3c; border-radius: 8px;">
                                        <tr>
                                            <td style="padding: 15px 20px;">
                                                <p style="margin: 0 0 5px 0; color: #2c3e50; font-size: 14px; font-weight: 600;">Security Alert:</p>
                                                <p style="margin: 0; color: #7f8c8d; font-size: 13px; line-height: 1.5;">If you didn't request a password reset, please ignore this email or contact support if you have concerns about your account security.</p>
                                            </td>
                                        </tr>
                                    </table>
                                </td>
                            </tr>

                            <!-- Footer Section -->
                            <tr>
                                <td style="padding: 30px 40px; text-align: center; border-top: 1px solid #ecf0f1;">
                                    <p style="margin: 0 0 10px 0; color: #95a5a6; font-size: 14px;">
                                        Need help? Contact us at <a href="mailto:lernova.attendsheets@gmail.com" style="color: #16a085; text-decoration: none; font-weight: 500;">lernova.attendsheets@gmail.com</a>
                                    </p>
                                    <p style="margin: 0; color: #95a5a6; font-size: 12px;">
                                        © 2026 Lernova Attendsheets by Lernova. All rights reserved.<br>
                                        Built by students at Atharva University, Mumbai
                                    </p>
                                </td>
                            </tr>

                        </table>
                    </td>
                </tr>
            </table>
        </body>
        </html>
        """

        send_smtp_email = sib_api_v3_sdk.SendSmtpEmail(
            to=[{"email": to_email, "name": name}],
            sender={"email": FROM_EMAIL, "name": "Lernova Attendsheets"},
            subject="Reset Your Lernova Attendsheets Password",
            html_content=html
        )

        api_response = api_instance.send_transac_email(send_smtp_email, _request_timeout=10)
        return True

    except ApiException as e:
        return False
    except Exception as e:
        return False

def send_untrusted_device_alert(to_email: str, name: str, device_info: Dict[str, Any]):
    if not consume_mail_budget(db):
        return False
    """Send alert email when student tries to login from untrusted device using Brevo"""
    safe_name = escape_html(str(name))
    try:
        api_instance = sib_api_v3_sdk.TransactionalEmailsApi(
            sib_api_v3_sdk.ApiClient(configuration)
        )

        device_name = escape_html(str(device_info.get("name", "Unknown Device")))
        browser = escape_html(str(device_info.get("browser", "Unknown Browser")))
        os_name = escape_html(str(device_info.get("os", "Unknown OS")))
        login_time = datetime.now(timezone.utc).strftime("%B %d, %Y at %I:%M %p UTC")

        html = f"""
        <!DOCTYPE html>
        <html lang="en">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>Login Blocked</title>
        </head>
        <body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f8f9fa;">
            <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background: #f8f9fa; min-height: 100vh;">
                <tr>
                    <td style="padding: 40px 20px;">
                        <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="max-width: 600px; margin: 0 auto; background: white; border-radius: 20px; box-shadow: 0 10px 40px rgba(0, 0, 0, 0.1); overflow: hidden;">
                            <!-- Header -->
                            <tr>
                                <td style="background: linear-gradient(135deg, #dc2626 0%, #991b1b 100%); padding: 50px 40px; text-align: center;">
                                    <h1 style="margin: 0 0 8px 0; color: white; font-size: 28px; font-weight: 600;">🚫 Login Blocked</h1>
                                    <p style="margin: 0; color: white; font-size: 15px; opacity: 0.95;">New Device Not Authorized</p>
                                </td>
                            </tr>

                            <!-- Content -->
                            <tr>
                                <td style="padding: 40px;">
                                    <h2 style="margin: 0 0 20px 0; color: #1e293b; font-size: 24px; font-weight: 600;">Hi {safe_name},</h2>

                                    <p style="margin: 0 0 25px 0; color: #64748b; font-size: 15px; line-height: 1.6;">
                                        A login attempt to your Lernova Attendsheets account was <strong>blocked</strong> because it came from an untrusted device.
                                    </p>

                                    <!-- Device Info Box -->
                                    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="margin-bottom: 25px; background: #fee2e2; border-left: 4px solid #dc2626; border-radius: 8px;">
                                        <tr>
                                            <td style="padding: 20px;">
                                                <p style="margin: 0 0 12px 0; color: #991b1b; font-size: 14px; font-weight: 600;">Blocked Login Details:</p>
                                                <p style="margin: 0 0 6px 0; color: #991b1b; font-size: 13px;">
                                                    <strong>Time:</strong> {login_time}
                                                </p>
                                                <p style="margin: 0 0 6px 0; color: #991b1b; font-size: 13px;">
                                                    <strong>Device:</strong> {device_name}
                                                </p>
                                                <p style="margin: 0 0 6px 0; color: #991b1b; font-size: 13px;">
                                                    <strong>Browser:</strong> {browser}
                                                </p>
                                                <p style="margin: 0; color: #991b1b; font-size: 13px;">
                                                    <strong>Operating System:</strong> {os_name}
                                                </p>
                                            </td>
                                        </tr>
                                    </table>

                                    <!-- Info Box -->
                                    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="margin-bottom: 25px; background: #dbeafe; border-left: 4px solid #3b82f6; border-radius: 8px;">
                                        <tr>
                                            <td style="padding: 20px;">
                                                <p style="margin: 0 0 10px 0; color: #1e40af; font-size: 14px; font-weight: 600;">ℹ️ Why was this blocked?</p>
                                                <p style="margin: 0; color: #1e40af; font-size: 13px; line-height: 1.6;">
                                                    For security reasons, you can only login from devices you've previously used.
                                                    If this was you trying to login from a new device, please use one of your trusted devices or contact your administrator.
                                                </p>
                                            </td>
                                        </tr>
                                    </table>

                                    <!-- Action Box -->
                                    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background: #fef3c7; border-left: 4px solid #f59e0b; border-radius: 8px;">
                                        <tr>
                                            <td style="padding: 20px;">
                                                <p style="margin: 0 0 10px 0; color: #92400e; font-size: 14px; font-weight: 600;">📱 Need to add a new device?</p>
                                                <p style="margin: 0; color: #92400e; font-size: 13px; line-height: 1.6;">
                                                    Contact your teacher or administrator to authorize a new device for your account.
                                                </p>
                                            </td>
                                        </tr>
                                    </table>
                                </td>
                            </tr>

                            <!-- Footer -->
                            <tr>
                                <td style="padding: 30px 40px; text-align: center; border-top: 1px solid #e2e8f0;">
                                    <p style="margin: 0 0 10px 0; color: #94a3b8; font-size: 14px;">
                                        Need help? Contact us at
                                        <a href="mailto:lernova.attendsheets@gmail.com" style="color: #dc2626; text-decoration: none; font-weight: 500;">lernova.attendsheets@gmail.com</a>
                                    </p>
                                    <p style="margin: 0; color: #94a3b8; font-size: 12px;">
                                        © 2026 Lernova Attendsheets by Lernova. All rights reserved.<br/>
                                        Built by students at Atharva University, Mumbai
                                    </p>
                                </td>
                            </tr>
                        </table>
                    </td>
                </tr>
            </table>
        </body>
        </html>
        """

        send_smtp_email = sib_api_v3_sdk.SendSmtpEmail(
            to=[{"email": to_email, "name": name}],
            sender={"email": FROM_EMAIL, "name": "Lernova Attendsheets Security"},
            subject="🚫 Login Attempt from New Device Blocked - Lernova Attendsheets",
            html_content=html
        )

        api_response = api_instance.send_transac_email(send_smtp_email, _request_timeout=10)
        return True

    except ApiException as e:
        return False
    except Exception as e:
        return False

def verify_token(request: Request, credentials: Optional[HTTPAuthorizationCredentials] = Depends(security)):
    return authenticate(request, credentials, db, SECRET_KEY, ALGORITHM,
                        ACCESS_TOKEN_COOKIE_NAME, cors_kwargs.get('allow_origins', []),
                        globals().get('enterprise_service'))


def is_trusted_device(user_data: Dict[str, Any], device_id: str) -> bool:
    """Check if a device is in the user's trusted devices list"""
    trusted_devices = user_data.get("trusted_devices", [])
    return any(d.get("id") == device_id for d in trusted_devices)

def add_trusted_device(user_id: str, device_info: Dict[str, Any]):
    with enterprise_service.lock("device:" + user_id):
        """Add a device to user's trusted devices"""
        user_data = db.get_user(user_id) or db.get_student(user_id)
        if not user_data:
            return

        trusted_devices = user_data.get("trusted_devices", [])

        # Check if device already exists
        device_exists = any(d.get("id") == device_info.get("id") for d in trusted_devices)

        if not device_exists:
            if len(trusted_devices) >= 3:
                raise HTTPException(409, 'Remove a trusted device before approving another')
            new_device = {
                "id": device_info.get("id"),
                "name": device_info.get("name", "Unknown Device"),
                "browser": device_info.get("browser", "Unknown"),
                "os": device_info.get("os", "Unknown"),
                "device": device_info.get("device", "Unknown"),
                "screen": device_info.get("screen", "Unknown"),
                "timezone": device_info.get("timezone", "Unknown"),
                "approved_by": device_info.get("approved_by"),       # None for first device, teacher name for subsequent
                "approved_at": device_info.get("approved_at"),       # None for first device, timestamp for subsequent
                "first_seen": datetime.utcnow().isoformat(),
                "last_seen": datetime.utcnow().isoformat(),
                "login_count": 1
            }
            trusted_devices.append(new_device)
        else:
            # Update last seen and increment login count
            for device in trusted_devices:
                if device.get("id") == device_info.get("id"):
                    device["last_seen"] = datetime.now(timezone.utc).isoformat()
                    device["login_count"] = device.get("login_count", 0) + 1
                    break

        # Update user data
        if db.get_user(user_id):
            db.update_user(user_id, trusted_devices=trusted_devices)
        else:
            db.update_student(user_id, {"trusted_devices": trusted_devices})

# ==================== API ENDPOINTS ====================

# Probes are public, bounded and cached so monitors do not repeatedly hit MongoDB.
import threading
from pymongo import timeout as mongo_timeout
_health_lock = threading.Lock()
_health_result = {'checked_at': 0.0, 'connected': False}


@app.api_route('/health', methods=['GET', 'HEAD'])
def health():
    with _health_lock:
        if time.monotonic() - _health_result['checked_at'] > 5:
            try:
                with mongo_timeout(3):
                    db.client.admin.command('ping')
                _health_result['connected'] = True
            except Exception:
                _health_result['connected'] = False
            _health_result['checked_at'] = time.monotonic()
        connected = _health_result['connected']
    if not connected:
        return JSONResponse({'status': 'unavailable', 'database': 'unavailable'}, status_code=503)
    return {'status': 'ok', 'database': 'connected', 'service': 'Lernova Attendsheets API'}

@app.get("/")
def read_root():
    return {
        "message": "Lernova Attendsheets API",
        "version": "1.0.0",
        "status": "online",
        "database": DB_TYPE
    }


@app.get("/stats")
def get_stats(email: str = Depends(verify_token)):
    if email.role != 'super_admin':
        raise HTTPException(403, 'Platform administrator access required')
    return db.get_database_stats()


# ==================== AUTH ENDPOINTS ====================


@app.post("/auth/request-password-reset")
def request_password_reset(request: PasswordResetRequest):
    """Request password reset code"""
    user = find_account(db, request.email)

    # Also check if it's a student
    if not user:
        student = db.get_student_by_email(request.email)
        if student:
            user = student  # Use student data if found

    if not user:
        # Don't reveal if email exists - security best practice
        return {"success": True, "message": "If account exists, reset code sent"}

    # Generate verification code
    code = generate_verification_code()

    # Store the code in database
    db.store_password_reset_code(request.email, code, {
        "expires_at": (datetime.utcnow() + timedelta(minutes=15)).isoformat(), "attempts": 0
    })

    # 🔧 FIX: Actually send the email with all required parameters
    email_sent = send_password_reset_email(request.email, code, user["name"])

    if email_sent:
        pass
    else:
        pass
    return {"success": True, "message": "If account exists, reset code sent"}

@app.post("/auth/reset-password")
def reset_password(request: VerifyResetCodeRequest):
    consume_reset_code(db, request.email, request.code)
    account = find_account(db, request.email)
    if not account:
        raise HTTPException(400, 'Invalid reset request')
    reset_account_password(db, account, get_password_hash(request.new_password))
    return {"success": True, "message": "Password reset successfully. Please sign in again."}


@app.post("/auth/change-password")
def change_password(request: ChangePasswordRequest, email: str = Depends(verify_token)):
    consume_reset_code(db, email, request.code)
    reset_account_password(db, email.account, get_password_hash(request.new_password))
    return {"success": True, "message": "Password changed. Please sign in again."}


@app.post("/auth/request-change-password")
def request_change_password(email: str = Depends(verify_token)):
    code = generate_verification_code()
    db.store_password_reset_code(str(email), code, {
        "expires_at": (datetime.utcnow() + timedelta(minutes=15)).isoformat(), "attempts": 0
    })
    if not send_password_reset_email(str(email), code, email.account['name']):
        raise HTTPException(503, 'Email could not be sent. Please try again later.')
    return {"success": True, "message": "Verification code sent"}


@app.put("/auth/update-profile", response_model=UserResponse)
def update_profile(request: UpdateProfileRequest, email: str = Depends(verify_token)):
    name = request.name.strip()
    if not name:
        raise HTTPException(422, 'Name is required')
    account_collection(db, email.role).update_one({'id': email.account['id']}, {'$set': {'name': name}})
    email.account['name'] = name
    return public_account(email)


@app.post("/auth/logout")
def logout(response: Response, email: str = Depends(verify_token)):
    db.db['revoked_tokens'].update_one({'_id': email.claims['jti']}, {'$set': {
        'expires_at': datetime.fromtimestamp(email.claims['exp'], timezone.utc)}}, upsert=True)
    clear_auth_cookie(response)
    return {"success": True, "message": "Logged out successfully"}


@app.get("/auth/me", response_model=UserResponse)
def get_current_user(email: str = Depends(verify_token)):
    return public_account(email)

class DeleteAccountRequest(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    password: str = Field(min_length=1, max_length=200)


def delete_individual_account(payload, response, identity):
    account = identity.account
    if account.get('institution_id') or account['role'] not in {'teacher', 'student'}:
        raise HTTPException(403, 'Only your institution administrator can delete this account.')
    enterprise_service.rate_limit('delete-account:' + account['id'], 5, 900)
    if not verify_password(payload.password, account['password']):
        raise HTTPException(400, 'Your current password is incorrect.')
    from account_lifecycle import delete_personal_data
    with enterprise_service.lock('account-delete:' + account['id']):
        current = enterprise_service.account_by_id(account['id'])
        if current.get('institution_id'):
            raise HTTPException(403, 'Only your institution administrator can delete this account.')
        if current['role'] == 'teacher' and db.classes.find_one({'teacher_id': current['id'], 'institution_id': {'$nin': [None, '']}}):
            raise HTTPException(403, 'An institution administrator must remove your institute assignments first.')
        # Revoke existing sessions before cleanup. On failure the user can sign in and retry.
        enterprise_service.collection(current).update_one({'id': current['id']},
            {'$inc': {'token_version': 1}})
        delete_personal_data(db.db, current)
    clear_auth_cookie(response)
    return {'success': True, 'message': 'Your account has been deleted.'}


@app.delete('/auth/delete-account')
def delete_account(payload: DeleteAccountRequest, response: Response, email=Depends(verify_token)):
    return delete_individual_account(payload, response, email)


@app.delete('/auth/student/delete-account')
def delete_student_account(payload: DeleteAccountRequest, response: Response, email=Depends(verify_token)):
    return delete_individual_account(payload, response, email)


# ==================== DEVICE MANAGEMENT ENDPOINTS ====================


@app.get("/teacher/device-requests")
def get_device_requests(email: str = Depends(verify_token)):
    """Get all pending device requests for teacher's students"""
    try:

        user = db.get_user_by_email(email)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")


        # Get all classes for this teacher
        classes = db.get_all_classes(user["id"])

        # Get all enrolled student IDs across all classes
        enrolled_student_ids = set()
        for cls in classes:
            try:
                enrollments = db.enrollments.find({"class_id": str(cls["id"]), "status": "active"})
                for enrollment in enrollments:
                    enrolled_student_ids.add(enrollment["student_id"])
            except Exception as e:
                continue


        # Get device requests for these students
        if enrolled_student_ids:
            requests = db.get_device_requests_for_students(list(enrolled_student_ids))
        else:
            requests = []


        # Privacy: only return masked student emails to teachers in this listing.
        masked_requests = []
        for req in requests:
            item = dict(req)
            item["student_email"] = mask_email_for_teacher_response(item.get("student_email"))
            masked_requests.append(item)

        return {"requests": masked_requests}

    except HTTPException:
        raise
    except Exception as e:
        import traceback
        traceback.print_exc()

        # Return empty list instead of 401
        return {"requests": []}

@app.post("/teacher/device-requests/{request_id}/respond")
def respond_to_device_request(
    request_id: str,
    response: DeviceRequestResponse,
    email: str = Depends(verify_token)
):
    """Approve or reject a device request"""
    try:
        user = db.get_user_by_email(email)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        # Get the request
        request_data = db.get_device_request(request_id)
        if not request_data:
            raise HTTPException(status_code=404, detail="Request not found")

        if request_data.get('teacher_id') != user['id']:
            raise HTTPException(403, 'Only the selected approver may review this request')
        if request_data["status"] != "pending":
            raise HTTPException(status_code=400, detail="Request already processed")

        # Verify teacher has this student in their classes
        student_id = request_data["student_id"]
        has_access = db.teacher_has_student(user["id"], student_id)

        if not has_access:
            raise HTTPException(
                status_code=403,
                detail="You don't have permission to respond to this request"
            )

        if response.action == "approve":
            # Add device to student's trusted devices
            student = db.get_student(student_id)
            if student:
                device_info = dict(request_data["device_info"])
                device_info['id'] = request_data['device_id']
                device_info["approved_by"] = user["name"]
                device_info["approved_at"] = datetime.now(timezone.utc).isoformat()

                add_trusted_device(student_id, device_info)

                # Update request status
                db.update_device_request(request_id, {
                    "status": "approved",
                    "approved_by": user["id"],
                    "approved_by_name": user["name"],
                    "processed_at": datetime.now(timezone.utc).isoformat()
                })

                return {
                    "success": True,
                    "message": "Device access approved",
                    "action": "approved"
                }
        else:
            # Reject request
            db.update_device_request(request_id, {
                "status": "rejected",
                "rejected_by": user["id"],
                "rejected_by_name": user["name"],
                "processed_at": datetime.now(timezone.utc).isoformat()
            })

            return {
                "success": True,
                "message": "Device access rejected",
                "action": "rejected"
            }

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail="Failed to process device request"
        )

@app.get("/teacher/student-devices")
def get_all_student_devices(email: str = Depends(verify_token)):
    """Get all devices for all students enrolled in teacher's classes"""
    try:
        user = db.get_user_by_email(email)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        # Get all classes for this teacher
        classes = db.get_all_classes(user["id"])

        if not classes:
            return {"students": []}

        # Get all enrolled student IDs across all classes
        enrolled_student_ids = set()
        for cls in classes:
            class_id = str(cls["id"])
            enrollments = db.enrollments.find({"class_id": class_id, "status": "active"})
            for enrollment in enrollments:
                enrolled_student_ids.add(enrollment["student_id"])

        if not enrolled_student_ids:
            return {"students": []}

        # Get device info for each student
        student_devices = []
        for student_id in enrolled_student_ids:
            student = db.get_student(student_id)
            if student:
                devices = student.get("trusted_devices", [])
                if devices:  # Only include students who have devices
                    student_devices.append({
                        "student_id": student_id,
                        "student_name": student.get("name", "Unknown"),
                        "student_email": mask_email_for_teacher_response(student.get("email", "")),
                        "devices": devices
                    })

        # Sort by student name
        student_devices.sort(key=lambda x: x["student_name"].lower())

        return {"students": student_devices}

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail="Failed to fetch student devices"
        )


@app.delete("/teacher/student-devices/{student_id}/{device_id}")
def remove_student_device(
    student_id: str,
    device_id: str,
    email: str = Depends(verify_token)
):
    """Remove a device from a student's trusted devices (teacher only)"""
    try:
        user = db.get_user_by_email(email)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        # Verify teacher has this student in their classes
        has_access = db.teacher_has_student(user["id"], student_id)

        if not has_access:
            raise HTTPException(
                status_code=403,
                detail="You don't have permission to manage this student's devices"
            )

        # Get student
        student = db.get_student(student_id)
        if not student:
            raise HTTPException(status_code=404, detail="Student not found")

        # Remove the device
        trusted_devices = student.get("trusted_devices", [])
        updated_devices = [d for d in trusted_devices if d.get("id") != device_id]

        if len(updated_devices) == len(trusted_devices):
            raise HTTPException(status_code=404, detail="Device not found")

        db.db.students.update_one({"id": student_id}, {"$set": {"trusted_devices": updated_devices, "device_initialized": True}, "$inc": {"token_version": 1}})

        return {
            "success": True,
            "message": "Device removed successfully"
        }

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail="Failed to remove device"
        )

@app.get("/student/devices")
def get_student_devices(email: str = Depends(verify_token)):
    """Get student's trusted devices"""
    try:
        student = db.get_student_by_email(email)
        if not student:
            raise HTTPException(status_code=404, detail="Student not found")

        trusted_devices = student.get("trusted_devices", [])

        return {"devices": trusted_devices}

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail="Failed to fetch devices"
        )


@app.delete("/student/devices/{device_id}")
def remove_student_device(device_id: str, email: str = Depends(verify_token)):
    """Remove a trusted device (student can only have one device, but keeping for future extensibility)"""
    try:
        student = db.get_student_by_email(email)
        if not student:
            raise HTTPException(status_code=404, detail="Student not found")

        student_id = student["id"]
        trusted_devices = student.get("trusted_devices", [])

        # Remove the device
        updated_devices = [d for d in trusted_devices if d.get("id") != device_id]

        if len(updated_devices) == len(trusted_devices):
            raise HTTPException(status_code=404, detail="Device not found")

        db.db.students.update_one({"id": student_id}, {"$set": {"trusted_devices": updated_devices, "device_initialized": True}, "$inc": {"token_version": 1}})

        return {
            "success": True,
            "message": "Device removed successfully"
        }

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail="Failed to remove device"
        )

# ==================== STUDENT ENROLLMENT ENDPOINTS ====================

@app.post("/student/enroll")
def enroll_in_class(request: StudentEnrollmentRequest, email: str = Depends(verify_token)):
    """
    Enroll student in a class.
    - If student was previously enrolled and unenrolled, restore their data
    - If new enrollment, create new record
    - Email must match logged-in user (security)
    """
    try:
        # Get student data
        student = db.get_student_by_email(email)
        if not student:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student not found")

        student_id = student['id']

        # SECURITY: Ensure the email in request matches logged-in user
        if request.email != email:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You must use your registered email"
            )

        # Prepare student info
        student_info = {
            "name": request.name,
            "rollNo": request.rollNo,
            "email": request.email,
            "custom_fields": request.custom_fields or {},
        }

        # Enroll student - this handles re-enrollment with data preservation
        target_class = db.get_class_by_id(request.class_id)
        if not target_class:
            raise HTTPException(404, 'Class not found')
        if target_class.get('enrollment_mode') not in {'enrollment_via_id', 'link_based_enrollment'}:
            raise HTTPException(403, 'This class is not open for self-enrollment')
        with enterprise_service.lock('enrollment:' + request.class_id):
            target_class = db.get_class_by_id(request.class_id)
            enterprise_service.validate_enrollment(email.account, target_class)
            enrollment = db.enroll_student(student_id, request.class_id, student_info)

        return {
            "success": True,
            "message": enrollment.get("message", "Successfully enrolled in class"),
            "enrollment": enrollment
        }

    except ValueError:
        raise HTTPException(status_code=400, detail="Unable to enroll with the supplied details. Check your class code and membership.")

    except HTTPException:
        raise
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to enroll in class"
        )


@app.delete("/student/unenroll/{class_id}")
def unenroll_from_class(class_id: str, email: str = Depends(verify_token)):
    """Unenroll student from a class"""
    try:
        # Get student data
        student = db.get_student_by_email(email)
        if not student:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Student not found"
            )

        # Verify class exists
        class_data = db.get_class_by_id(class_id)
        if not class_data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Class not found"
            )

        # Unenroll student
        success = db.unenroll_student(student["id"], class_id)

        if not success:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You are not enrolled in this class"
            )

        return {
            "success": True,
            "message": "Successfully unenrolled from class"
        }

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to unenroll from class"
        )

@app.get("/student/classes")
def get_student_classes(email: str = Depends(verify_token)):
    classes = []
    for item in db.classes.find(enterprise_service.class_filter(email.account)):
        detail = db.get_student_class_details(email.account['id'], str(item['id']))
        if detail:
            detail.update(enterprise_service.structure.context(item))
            classes.append(detail)
    return {'classes': classes}


@app.get("/student/class/{class_id}")
def get_student_class_detail(class_id: str, email: str = Depends(verify_token)):
    item = enterprise_service.scoped_class(email.account, class_id)
    detail = db.get_student_class_details(email.account['id'], class_id)
    if not detail:
        raise HTTPException(404, 'Class not found or student not enrolled')
    detail.update(enterprise_service.structure.context(item))
    return {'class': detail}


@app.get("/class/verify/{class_id}")
def verify_class_exists(class_id: str, email: str = Depends(verify_token)):
    """Verify if a class exists and return enrollment-required custom columns."""
    try:
        class_data = db.get_class_by_id(class_id)
        if not class_data:
            raise HTTPException(status_code=404, detail="Class not found")

        enterprise_service.validate_enrollment(email.account, class_data)
        teacher_id = class_data.get("teacher_id")
        teacher_name = "Unknown"
        if teacher_id:
            teacher = db.get_user(teacher_id)
            if teacher:
                teacher_name = teacher.get("name", "Unknown")

        # Only expose columns the teacher marked as required on enrollment
        custom_columns = [
            c for c in class_data.get("customColumns", [])
            if c.get("requiredOnEnrollment")
        ]

        return {
            "exists": True,
            "class_name": class_data.get("name", ""),
            "teacher_name": teacher_name,
            "class_id": class_id,
            "custom_columns": custom_columns,   # ← NEW
        }

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail="Failed to verify class")


# ==================== CLASS ENDPOINTS ====================

@app.get("/classes")
def get_classes(email: str = Depends(verify_token)):
    """Get all classes for the current user"""
    user = db.get_user_by_email(email)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    classes = db.get_all_classes(user["id"])
    allowed = {str(item['id']) for item in db.classes.find(enterprise_service.class_filter(email.account), {'id': 1})}
    return {"classes": [enterprise_service.structure.enrich_class(item) for item in classes if str(item['id']) in allowed]}


@app.post("/classes")
def create_class(class_data: ClassRequest, email: str = Depends(verify_token)):
    """Create a new class"""
    user = db.get_user_by_email(email)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    payload = class_data.model_dump(exclude_unset=True)
    with enterprise_service.lock('class-id:' + str(payload['id'])):
        if db.classes.find_one({'$or': [{'id': payload['id']}, {'id': str(payload['id'])}]}):
            raise HTTPException(409, 'This class identifier is already in use. Please create the class again.')
        with enterprise_service.lock('classes:' + str(email.account.get('institution_id') or user['id'])), enterprise_service.structure.class_write_lock(email.account):
            enterprise_service.before_class_create(email.account, payload)
            try:
                created_class = db.create_class(user["id"], payload)
            except DuplicateKeyError:
                raise HTTPException(409, 'This course already has an assigned class.')
            enterprise_service.after_attendance_change(created_class)
    return {"success": True, "class": enterprise_service.structure.enrich_class(created_class)}


@app.get("/classes/{class_id}")
def get_class(class_id: str, email: str = Depends(verify_token)):
    """Get a specific class"""
    user = db.get_user_by_email(email)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    enterprise_service.scoped_class(email.account, class_id)

    class_data = db.get_class(user["id"], class_id)
    if not class_data:
        raise HTTPException(status_code=404, detail="Class not found")

    return {"class": enterprise_service.structure.enrich_class(class_data)}


@app.put("/classes/{class_id}")
def update_class(class_id: str, class_data: ClassRequest, email: str = Depends(verify_token)):
    if str(class_data.id) != class_id:
        raise HTTPException(400, 'Class ID cannot be changed')
    payload = class_data.model_dump(exclude_unset=True)
    with enterprise_service.structure.class_write_lock(email.account), enterprise_service.lock('enrollment:' + class_id):
        existing = db.get_class(email.account['id'], class_id)
        if not existing:
            raise HTTPException(404, 'Class not found')
        enterprise_service.before_class_update(email.account, existing, payload)
        try:
            updated = db.update_class(email.account['id'], class_id, payload)
        except DuplicateKeyError:
            raise HTTPException(409, 'This course already has an assigned class.')
        except ValueError:
            raise HTTPException(400, 'Invalid class update')
        enterprise_service.structure.sync_class_labels(updated)
    enterprise_service.after_attendance_change(updated)
    return {'success': True, 'class': enterprise_service.structure.enrich_class(updated)}

@app.put("/classes/{class_id}/multi-session-attendance")
def update_multi_session_attendance(
    class_id: str,
    request: MultiSessionAttendanceUpdate,
    email: str = Depends(verify_token)
):
    try:

        # Get user
        user = db.get_user_by_email(email)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")


        # Filter valid sessions
        valid_sessions = [
            s for s in request.sessions
            if s.status is not None and s.status in ['P', 'A', 'L']
        ]


        # Get class
        class_data = db.get_class(user["id"], str(class_id))
        if not class_data:
            raise HTTPException(status_code=404, detail="Class not found")


        # Find student
        student_found = False
        student_name = None

        # Convert request.student_id to string for comparison
        target_student_id = str(request.student_id)

        for student in class_data['students']:
            # Convert student ID to string for comparison
            if str(student['id']) == target_student_id:
                student_found = True
                student_name = student.get('name', 'Unknown')


                # Initialize attendance
                if 'attendance' not in student:
                    student['attendance'] = {}

                # Save or clear attendance
                if valid_sessions:
                    student['attendance'][request.date] = {
                        'sessions': [
                            {
                                'id': s.id,
                                'name': s.name,
                                'status': s.status
                            }
                            for s in valid_sessions
                        ],
                        'updated_at': datetime.now(timezone.utc).isoformat()
                    }
                else:
                    if request.date in student['attendance']:
                        del student['attendance'][request.date]

                break

        if not student_found:
            raise HTTPException(
                status_code=404,
                detail=f"Student not found in class"
            )

        # Recalculate statistics
        total_present = 0
        total_absent = 0
        total_late = 0
        total_sessions = 0

        for student in class_data['students']:
            if 'attendance' in student:
                for date_key, attendance_data in student['attendance'].items():
                    if isinstance(attendance_data, dict) and 'sessions' in attendance_data:
                        for session in attendance_data['sessions']:
                            total_sessions += 1
                            if session['status'] == 'P':
                                total_present += 1
                            elif session['status'] == 'A':
                                total_absent += 1
                            elif session['status'] == 'L':
                                total_late += 1
                    elif isinstance(attendance_data, dict) and 'status' in attendance_data:
                        count = attendance_data.get('count', 1)
                        total_sessions += count
                        if attendance_data['status'] == 'P':
                            total_present += count
                        elif attendance_data['status'] == 'A':
                            total_absent += count
                        elif attendance_data['status'] == 'L':
                            total_late += count
                    elif isinstance(attendance_data, str):
                        total_sessions += 1
                        if attendance_data == 'P':
                            total_present += 1
                        elif attendance_data == 'A':
                            total_absent += 1
                        elif attendance_data == 'L':
                            total_late += 1

        avg_attendance = 0
        if total_sessions > 0:
            avg_attendance = ((total_present + total_late) / total_sessions) * 100

        class_data['statistics'] = {
            'totalStudents': len(class_data['students']),
            'avgAttendance': round(avg_attendance, 3),
            'atRiskCount': 0,
            'excellentCount': 0
        }

        # Save to database
        class_data['updated_at'] = datetime.now(timezone.utc).isoformat()
        class_file = db.get_class_file(user["id"], str(class_id))
        db.write_json(class_file, class_data)
        enterprise_service.after_attendance_change(class_data)


        return {
            "success": True,
            "message": f"Attendance updated for {student_name}",
            "class": class_data
        }

    except HTTPException:
        raise
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(
            status_code=500,
            detail="Failed to update attendance"
        )

@app.delete("/classes/{class_id}")
def delete_class(class_id: str, email: str = Depends(verify_token)):
    if email.account.get('role') == 'teacher' and email.account.get('institution_id'):
        raise HTTPException(403, 'Only an institution administrator can delete a class.')
    """Delete a class"""
    user = db.get_user_by_email(email)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    from account_lifecycle import delete_class_data
    with enterprise_service.lock('enrollment:' + class_id):
        item = enterprise_service.scoped_class(email.account, class_id)
        if item.get('institution_id'):
            raise HTTPException(403, 'Only an institution administrator can delete a class.')
        delete_class_data(db.db, item)
    db.update_user_overview(user['id'])
    return {"success": True, "message": "Class deleted successfully"}

# ==================== ATTENDANCE SESSION ENDPOINTS ====================

@app.post("/sessions")
def create_session(request: AttendanceSessionRequest, email: str = Depends(verify_token)):
    """Create a new attendance session"""

    try:
        # Get user
        user = db.get_user_by_email(email)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")


        # Verify class ownership
        class_data = db.get_class(user["id"], request.class_id)
        if not class_data:
            raise HTTPException(status_code=404, detail="Class not found")


        # Create session
        session_data_dict = request.model_dump()

        session = db.create_attendance_session(
            user["id"],
            request.class_id,
            session_data_dict
        )

        return {"success": True, "session": session}

    except HTTPException:
        raise
    except ValueError:
        raise HTTPException(400, 'Invalid session request or inaccessible class')
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(
            status_code=500,
            detail="Failed to create session"
        )

@app.get("/sessions/{class_id}")
def get_sessions(class_id: str, date: Optional[str] = None, email: str = Depends(verify_token)):
    """Get all sessions for a class, optionally filtered by date"""
    try:
        user = db.get_user_by_email(email)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        sessions = db.get_class_sessions(user["id"], class_id, date)
        return {"sessions": sessions}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail="Failed to get sessions")


@app.put("/sessions/attendance")
def update_session_attendance(
    request: SessionAttendanceUpdate,
    class_id: str,
    email: str = Depends(verify_token)
):
    """Update attendance for a specific session"""
    try:
        user = db.get_user_by_email(email)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        success = db.update_session_attendance(
            user["id"],
            class_id,
            request.session_id,
            request.student_id,
            request.status
        )

        if not success:
            raise HTTPException(status_code=404, detail="Session not found")

        enterprise_service.after_attendance_change(db.get_class(user["id"], class_id))
        return {"success": True}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail="Failed to update attendance")


@app.delete("/sessions/{class_id}/{session_id}")
def delete_session(class_id: str, session_id: str, email: str = Depends(verify_token)):
    """Delete an attendance session"""
    try:
        user = db.get_user_by_email(email)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        success = db.delete_attendance_session(user["id"], class_id, session_id)

        if not success:
            raise HTTPException(status_code=404, detail="Session not found")

        enterprise_service.after_attendance_change(db.get_class(user['id'], class_id))
        return {"success": True, "message": "Session deleted"}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail="Failed to delete session")


@app.get("/sessions/{class_id}/student/{student_id}/day/{date}")
def get_student_day_stats(
    class_id: str,
    student_id: str,
    date: str,
    email: str = Depends(verify_token)
):
    """Get student's attendance stats for a specific day across all sessions"""
    try:
        user = db.get_user_by_email(email)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        stats = db.get_student_day_attendance(user["id"], class_id, student_id, date)
        return stats
    except HTTPException:
        raise
    except ValueError:
        raise HTTPException(400, 'Invalid session request or inaccessible class')
    except Exception as e:
        raise HTTPException(status_code=500, detail="Failed to get day stats")

# ==================== CONTACT ENDPOINT ====================

@app.post("/contact")
def submit_contact(request: ContactRequest):
    """Submit contact form"""
    try:
        message_data = {
            "name": request.name,
            "subject": request.subject,
            "message": request.message
        }

        success = db.save_contact_message(request.email, message_data)

        if success:
            return {"success": True, "message": "Message received successfully"}
        else:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to save message"
            )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to process contact form"
        )

    # ==================== QR CODE ATTENDANCE ENDPOINTS ====================

def rotate_qr_code_if_needed(session: Dict[str, Any]) -> Dict[str, Any]:
    """
    Check if QR code needs rotation and rotate if needed.
    Returns updated session data.
    """
    import random
    import string
    from datetime import datetime, timezone

    rotation_interval = session.get("rotation_interval", 5)

    # Get last rotation time
    last_rotation = session.get("code_generated_at") or session.get("last_rotation") or session.get("started_at")

    if not last_rotation:
        return session

    # Parse ISO timestamp
    try:
        if isinstance(last_rotation, str):
            # Handle both formats: with and without 'Z' suffix
            last_rotation_clean = last_rotation.replace('Z', '').replace('+00:00', '')
            last_rotation_dt = datetime.fromisoformat(last_rotation_clean)
            # Ensure timezone aware
            if last_rotation_dt.tzinfo is None:
                last_rotation_dt = last_rotation_dt.replace(tzinfo=timezone.utc)
        else:
            last_rotation_dt = last_rotation
            if last_rotation_dt.tzinfo is None:
                last_rotation_dt = last_rotation_dt.replace(tzinfo=timezone.utc)
    except Exception as e:
        return session

    # Calculate elapsed time
    now = datetime.now(timezone.utc)
    elapsed_seconds = (now - last_rotation_dt).total_seconds()


    # Only rotate if we're past the interval
    if elapsed_seconds >= (rotation_interval - 0.5):
        new_code = secrets.token_urlsafe(24)
        now_iso = now.isoformat()

        # Update all timestamp fields
        session["current_code"] = new_code
        session["last_rotation"] = now_iso
        session["code_generated_at"] = now_iso

        return session
    else:
        return session


@app.post("/qr/start-session")
def start_qr_session(request: dict, email: str = Depends(verify_token)):
    with enterprise_service.lock("qr:" + str(request.get("class_id"))):
        """Start QR session - MongoDB compatible"""
        class_id = request.get("class_id")
        date = request.get("date")
        rotation_interval = request.get("rotation_interval", 5)
        try:
            datetime.strptime(date, '%Y-%m-%d')
            if not isinstance(class_id, (str, int)) or not 3 <= int(rotation_interval) <= 60:
                raise ValueError()
        except (ValueError, TypeError):
            raise HTTPException(422, 'Provide a valid date and rotation interval from 3 to 60 seconds')

        if not class_id or not date:
            raise HTTPException(status_code=400, detail="class_id and date are required")


        user = db.get_user_by_email(email)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        class_data = db.get_class(user["id"], class_id)
        if not class_data:
            raise HTTPException(status_code=404, detail="Class not found")

        try:
            existing = db.db.qr_sessions.find_one({'_id': f'{class_id}_{date}', 'teacher_id': user['id']}, {'_id': 0})
            if existing:
                return {'success': True, 'session': existing}
            session_number = get_current_session_number_for_date(class_data, date)

            import random
            import string
            code = secrets.token_urlsafe(24)

            now = datetime.now(timezone.utc)
            now_iso = now.isoformat()

            session_data = {
                "_id": f"{class_id}_{date}",
                "class_id": class_id,
                "teacher_id": user["id"],
                "date": date,
                "current_code": code,
                "rotation_interval": int(rotation_interval),
                "session_number": session_number,
                "scanned_students": [],
                "scans": [],
                "paused": False,
                "started_at": now_iso,
                "last_rotation": now_iso,
                "code_generated_at": now_iso
            }

            if db.db.qr_sessions.find_one({'_id': session_data['_id'], 'teacher_id': {'$ne': user['id']}}):
                raise HTTPException(409, 'Another class uses this legacy identifier. Contact your administrator before starting QR attendance.')
            # ✅ Store in MongoDB
            if DB_TYPE == "mongodb":
                db.db["qr_sessions"].replace_one(
                    {"_id": session_data["_id"]},
                    session_data,
                    upsert=True
                )
            else:
                if not hasattr(db, 'active_qr_sessions'):
                    db.active_qr_sessions = {}
                db.active_qr_sessions[session_data["_id"]] = session_data


            return {"success": True, "session": session_data}

        except HTTPException:
            raise
        except Exception as e:
            import traceback
            traceback.print_exc()
            raise HTTPException(status_code=500, detail="Failed to start QR session")


@app.get("/qr/session/{class_id}")
def get_qr_session(class_id: str, date: str, email: str = Depends(verify_token)):
    with enterprise_service.lock("qr:" + str(class_id)):
        """Get and rotate QR session - MongoDB compatible"""
        user = db.get_user_by_email(email)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        session_key = f"{class_id}_{date}"

        # ✅ Read from MongoDB
        if DB_TYPE == "mongodb":
            session = db.db["qr_sessions"].find_one({"_id": session_key}, {"_id": 0})
        else:
            if not hasattr(db, 'active_qr_sessions'):
                db.active_qr_sessions = {}
            session = db.active_qr_sessions.get(session_key)

        if not session or session.get("teacher_id") != user["id"]:
            return {"active": False}


        # Rotate if needed
        updated_session = session if session.get('paused') else rotate_qr_code_if_needed(session)

        # ✅ Save to MongoDB
        if DB_TYPE == "mongodb":
            db.db["qr_sessions"].update_one(
                {"_id": session_key, "teacher_id": user['id']},
                {"$set": {key: updated_session[key] for key in ('current_code', 'last_rotation', 'code_generated_at')}}
            )
        else:
            if not hasattr(db, 'active_qr_sessions'):
                db.active_qr_sessions = {}
            db.active_qr_sessions[session_key] = updated_session


        return {"active": True, "session": updated_session}


@app.post('/qr/pause-session')
def pause_qr_session(payload: dict, email: str = Depends(verify_token)):
    if set(payload) - {'class_id', 'date', 'paused'} or not isinstance(payload.get('paused'), bool):
        raise HTTPException(422, 'Provide class_id, date and a paused boolean')
    class_id = str(payload.get('class_id', ''))
    if not db.get_class(email.account['id'], class_id):
        raise HTTPException(404, 'Class not found')
    session_key = f"{class_id}_{payload.get('date')}"
    with enterprise_service.lock('qr:' + class_id):
        updates = {'paused': payload['paused']}
        if not payload['paused']:
            stamp = datetime.now(timezone.utc).isoformat()
            updates.update(current_code=secrets.token_urlsafe(24), code_generated_at=stamp, last_rotation=stamp)
        session = db.db.qr_sessions.find_one_and_update({'_id': session_key, 'teacher_id': email.account['id']}, {'$set': updates}, return_document=True)
        if not session:
            raise HTTPException(404, 'QR session not found')
        session.pop('_id', None)
        return {'success': True, 'session': session}


@app.post("/qr/scan")
def scan_qr_code(request: QRScanRequest, email: str = Depends(verify_token)):
    with enterprise_service.lock("qr:" + str(request.class_id)):
        """Student scans QR - MongoDB compatible"""

        try:
            student = db.get_student_by_email(email)
            if not student:
                raise HTTPException(status_code=404, detail="Student not found")

            student_id = student["id"]

            # Parse QR
            try:
                qr_data = json.loads(request.qr_code)
                if not isinstance(qr_data, dict):
                    raise ValueError()
                datetime.strptime(qr_data['date'], '%Y-%m-%d')
                if not isinstance(qr_data.get('code'), str) or not isinstance(qr_data.get('class_id'), (str, int)):
                    raise ValueError()
            except (ValueError, KeyError, TypeError):
                raise HTTPException(400, 'Invalid QR code')
            date = qr_data["date"]
            qr_code_value = qr_data["code"]
            qr_class_id = str(qr_data["class_id"])


            if qr_class_id != str(request.class_id):
                raise HTTPException(status_code=400, detail="Wrong class QR code")

            # ✅ Read session from MongoDB
            session_key = f"{request.class_id}_{date}"

            if DB_TYPE == "mongodb":
                session = db.db["qr_sessions"].find_one({"_id": session_key}, {"_id": 0})
            else:
                if not hasattr(db, 'active_qr_sessions'):
                    db.active_qr_sessions = {}
                session = db.active_qr_sessions.get(session_key)

            if not session:
                raise HTTPException(
                    status_code=404,
                    detail="No active QR session for this date"
                )


            if session.get('paused'):
                raise HTTPException(409, 'Attendance scanning is paused. Wait for your teacher to resume.')
            # Reject stale codes even when the teacher's display stops polling.
            generated = datetime.fromisoformat(session['code_generated_at'].replace('Z', '+00:00'))
            if generated.tzinfo is None:
                generated = generated.replace(tzinfo=timezone.utc)
            age = (datetime.now(timezone.utc) - generated).total_seconds()
            if age < 0 or age > int(session.get('rotation_interval', 5)) + 2:
                raise HTTPException(400, 'QR code expired. Scan the current code.')
            # Validate code
            if not hmac.compare_digest(session["current_code"], qr_code_value):
                raise HTTPException(status_code=400, detail="Invalid or expired QR code")

            session_number = session["session_number"]

            # Check enrollment
            enrollment = db.enrollments.find_one({
                "student_id": student_id,
                "class_id": request.class_id,
                "status": "active"
            })

            if not enrollment:
                raise HTTPException(status_code=403, detail="Not enrolled in class")

            student_record_id = enrollment["student_record_id"]

            # Get class
            enterprise_service.validate_active(enterprise_service.account_by_id(session['teacher_id']))
            class_data = db.get_class(session["teacher_id"], request.class_id)
            if not class_data:
                raise HTTPException(status_code=404, detail="Class not found")

            # Find student in class
            students = class_data["students"]
            student_record = None
            student_index = None

            for idx, s in enumerate(students):
                if s["id"] == student_record_id:
                    student_record = s
                    student_index = idx
                    break

            if not student_record:
                raise HTTPException(status_code=404, detail="Student record not found")

            # Mark attendance
            if "attendance" not in student_record:
                student_record["attendance"] = {}

            current_value = student_record["attendance"].get(date)

            if session_number == 1:
                if current_value is None or isinstance(current_value, str):
                    student_record["attendance"][date] = "P"
                else:
                    if isinstance(current_value, str):
                        sessions = [{"id": "session_1", "name": "Session 1", "status": current_value}]
                    elif isinstance(current_value, dict) and "sessions" in current_value:
                        sessions = current_value["sessions"]
                    else:
                        sessions = [{"id": "session_1", "name": "Session 1", "status": "P"}]

                    student_record["attendance"][date] = {
                        "sessions": sessions,
                        "updated_at": datetime.now(timezone.utc).isoformat()
                    }
            else:
                if isinstance(current_value, str) or current_value is None:
                    sessions = []
                    for i in range(1, session_number + 1):
                        status = current_value if (i == 1 and isinstance(current_value, str)) else ("P" if i == session_number else "A")
                        sessions.append({"id": f"session_{i}", "name": f"Session {i}", "status": status})

                    student_record["attendance"][date] = {
                        "sessions": sessions,
                        "updated_at": datetime.now(timezone.utc).isoformat()
                    }
                elif isinstance(current_value, dict) and "sessions" in current_value:
                    sessions = current_value["sessions"]
                    session_found = False

                    for s in sessions:
                        if s["id"] == f"session_{session_number}":
                            s["status"] = "P"
                            session_found = True
                            break

                    if not session_found:
                        existing_ids = {int(s['id'].split('_')[1]) for s in sessions if str(s.get('id', '')).startswith('session_') and str(s['id']).split('_', 1)[1].isdigit()}
                        for i in range(1, session_number + 1):
                            if i not in existing_ids:
                                sessions.append({"id": f"session_{i}", "name": f"Session {i}", "status": "A" if i != session_number else "P"})

                    sessions.sort(key=lambda x: int(str(x.get('id', '')).split('_', 1)[1]) if str(x.get('id', '')).startswith('session_') and str(x.get('id', '')).split('_', 1)[1].isdigit() else 10000)
                    student_record["attendance"][date] = {
                        "sessions": sessions,
                        "updated_at": datetime.now(timezone.utc).isoformat()
                    }

            # Save class
            students[student_index] = student_record
            class_data["students"] = students
            class_data["updated_at"] = datetime.now(timezone.utc).isoformat()
            class_data["statistics"] = db.calculate_class_statistics(class_data, request.class_id)

            if DB_TYPE == "mongodb":
                db.classes.update_one(
                    {"teacher_id": session["teacher_id"], "id": class_data['id'], "students.id": student_record_id},
                    {"$set": {f"students.$.attendance.{date}": student_record['attendance'][date], 'updated_at': class_data['updated_at']}}
                )
            else:
                class_file = db.get_class_file(session["teacher_id"], request.class_id)
                db.write_json(class_file, class_data)

            # ✅ Update session scanned list in MongoDB
            scanned = session.get("scanned_students", [])
            if student_record_id not in scanned:
                scanned.append(student_record_id)

                if DB_TYPE == "mongodb":
                    db.db["qr_sessions"].update_one(
                        {"_id": session_key},
                        {"$addToSet": {"scanned_students": student_record_id}, "$push": {"scans": {"student_record_id": student_record_id, "scanned_at": datetime.now(timezone.utc).isoformat()}}}
                    )
                else:
                    session["scanned_students"] = scanned
                    if not hasattr(db, 'active_qr_sessions'):
                        db.active_qr_sessions = {}
                    db.active_qr_sessions[session_key] = session

            enterprise_service.after_attendance_change(db.get_class(session["teacher_id"], request.class_id))

            return {
                "success": True,
                "message": f"Attendance marked! (Session #{session_number})",
                "session_number": session_number,
                "student_name": student_record["name"]
            }

        except HTTPException:
            raise
        except Exception as e:
            import traceback
            traceback.print_exc()
            raise HTTPException(status_code=500, detail="Failed to scan QR code")


@app.post("/qr/stop-session")
def stop_qr_session(payload: dict, email: str = Depends(verify_token)):
    with enterprise_service.lock("qr:" + str(payload.get("class_id"))):
        """Stop QR session - MongoDB compatible"""
        class_id = payload.get("class_id")
        date = payload.get("date")

        if not class_id or not date:
            raise HTTPException(status_code=400, detail="class_id and date required")

        user = db.get_user_by_email(email)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        try:
            session_key = f"{class_id}_{date}"

            # ✅ Read from MongoDB
            if DB_TYPE == "mongodb":
                session = db.db["qr_sessions"].find_one({"_id": session_key}, {"_id": 0})
            else:
                if not hasattr(db, 'active_qr_sessions'):
                    db.active_qr_sessions = {}
                session = db.active_qr_sessions.get(session_key)

            if not session:
                raise HTTPException(status_code=404, detail="No active session")

            if session.get("teacher_id") != user["id"]:
                raise HTTPException(status_code=403, detail="Unauthorized")

            session_number = session.get("session_number", 1)
            scanned_students = set(session.get("scanned_students", []))

            # Get class
            class_data = db.get_class(user["id"], class_id)
            if not class_data:
                raise HTTPException(status_code=404, detail="Class not found")

            students = class_data.get("students", [])
            absent_count = 0

            # Mark absent
            for student in students:
                student_id = student.get("id")

                if student_id not in scanned_students:
                    if "attendance" not in student:
                        student["attendance"] = {}

                    current_value = student["attendance"].get(date)

                    if session_number == 1:
                        student["attendance"][date] = "A"
                    else:
                        if isinstance(current_value, str) or current_value is None:
                            sessions = []
                            for i in range(1, session_number + 1):
                                sessions.append({
                                    "id": f"session_{i}",
                                    "name": f"Session {i}",
                                    "status": current_value if (i == 1 and isinstance(current_value, str)) else "A"
                                })
                            student["attendance"][date] = {
                                "sessions": sessions,
                                "updated_at": datetime.now(timezone.utc).isoformat()
                            }
                        elif isinstance(current_value, dict) and "sessions" in current_value:
                            sessions = current_value.get("sessions", [])
                            existing_ids = {s.get("id") for s in sessions}

                            for i in range(1, session_number + 1):
                                session_id = f"session_{i}"
                                if session_id not in existing_ids:
                                    sessions.insert(i - 1, {"id": session_id, "name": f"Session {i}", "status": "A"})

                            student["attendance"][date] = {
                                "sessions": sessions,
                                "updated_at": datetime.now(timezone.utc).isoformat()
                            }

                    absent_count += 1

            # Save class
            class_data["students"] = students
            class_data["updated_at"] = datetime.now(timezone.utc).isoformat()
            class_data["statistics"] = db.calculate_class_statistics(class_data, class_id)

            if DB_TYPE == "mongodb":
                db.classes.update_one(
                    {"teacher_id": user["id"], "id": int(class_id) if isinstance(class_id, str) and class_id.isdigit() else class_id},
                    {"$set": class_data}
                )
            else:
                class_file = db.get_class_file(user["id"], class_id)
                db.write_json(class_file, class_data)

            enterprise_service.after_attendance_change(class_data)
            # Update overview
            db.update_user_overview(user["id"])

            # ✅ Delete from MongoDB
            if DB_TYPE == "mongodb":
                db.db["qr_sessions"].delete_one({"_id": session_key})
            else:
                if hasattr(db, 'active_qr_sessions') and session_key in db.active_qr_sessions:
                    del db.active_qr_sessions[session_key]


            return {
                "success": True,
                "scanned_count": len(scanned_students),
                "scans": session.get('scans', []),
                "absent_count": absent_count,
                "session_number": session_number
            }

        except HTTPException:
            raise
        except Exception as e:
            import traceback
            traceback.print_exc()
            raise HTTPException(status_code=500, detail="Failed to stop QR session")


@app.get("/qr/debug/{class_id}")
def debug_qr_session(class_id: str, date: str, email: str = Depends(verify_token)):
    """Debug endpoint to see raw session data"""
    if APP_ENV == "production":
        raise HTTPException(status_code=404, detail="Not found")

    user = db.get_user_by_email(email)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    class_data = db.get_class(user["id"], class_id)
    if not class_data:
        raise HTTPException(status_code=403, detail="Unauthorized")

    session_key = f"{class_id}_{date}"

    # ✅ Read from MongoDB
    if DB_TYPE == "mongodb":
        session = db.db["qr_sessions"].find_one({"_id": session_key}, {"_id": 0})
    else:
        if not hasattr(db, 'active_qr_sessions'):
            return {"error": "No active sessions"}
        session = db.active_qr_sessions.get(session_key)

    if not session:
        return {"error": "Session not found", "session_key": session_key}

    # Calculate time info
    now = datetime.now(timezone.utc)
    last_rotation = session.get("code_generated_at") or session.get("last_rotation")

    if last_rotation:
        try:
            last_rotation_clean = str(last_rotation).replace('Z', '').replace('+00:00', '')
            last_rotation_dt = datetime.fromisoformat(last_rotation_clean)
            if last_rotation_dt.tzinfo is None:
                last_rotation_dt = last_rotation_dt.replace(tzinfo=timezone.utc)
            elapsed = (now - last_rotation_dt).total_seconds()
        except:
            elapsed = -1
    else:
        elapsed = -1

    return {
        "session_key": session_key,
        "current_code_masked": "***",
        "rotation_interval": session.get("rotation_interval"),
        "session_number": session.get("session_number"),
        "started_at": session.get("started_at"),
        "last_rotation": session.get("last_rotation"),
        "code_generated_at": session.get("code_generated_at"),
        "elapsed_seconds": round(elapsed, 2) if elapsed >= 0 else "N/A",
        "time_until_next": round(session.get("rotation_interval", 5) - elapsed, 2) if elapsed >= 0 else "N/A",
        "scanned_count": len(session.get("scanned_students", [])),
        "now_utc": now.isoformat()
    }


# Enterprise service reuses the existing MongoDB collections and identity helpers.
from enterprise import register_enterprise
enterprise_service = register_enterprise(app, db, verify_token, get_password_hash,
    verify_password, create_access_token, set_auth_cookie, send_verification_email)

# Sandbox receipts remain separate from plan entitlements and live billing.
def send_guardian_code(parent, child, code, action):
    if not consume_mail_budget(db): return False
    try:
        message = sib_api_v3_sdk.SendSmtpEmail(
            to=[{"email": parent}], sender={"name": "Lernova Attendsheets", "email": FROM_EMAIL},
            subject="Lernova guardian " + ("withdrawal" if action == "withdraw" else "consent") + " request",
            html_content="<h2>Guardian request for Lernova Attendsheets</h2><p>A request concerns student email " + escape_html(child) + ".</p><p>Code: <strong>" + code + "</strong> (10 minutes).</p><p>Use it only at the Lernova Guardian consent page. The service processes account, class enrollment, attendance and device verification data, with no advertising or profiling. Email confirmation does not verify adult age or guardianship. A separate reliable verification review is required. Ignore this message if you did not request it. Contact lernova.attendsheets@gmail.com for help or withdrawal.</p>")
        sib_api_v3_sdk.TransactionalEmailsApi(sib_api_v3_sdk.ApiClient(configuration)).send_transac_email(message, _request_timeout=10)
        return True
    except Exception:
        return False

from privacy import register_privacy
privacy_service = register_privacy(app, enterprise_service, lambda email=Depends(verify_token): enterprise_service.current_user(email), send_guardian_code)

from payments import register_test_billing
test_billing_service = register_test_billing(app, enterprise_service, verify_token)

# CORS wraps early size/rate/retired-route responses as well as successful routes.
app.add_middleware(CORSMiddleware, **cors_kwargs)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host=os.getenv("HOST", "127.0.0.1"), port=int(os.getenv("PORT", "8000")), access_log=APP_ENV != "production")
