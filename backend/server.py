from dotenv import load_dotenv
from pathlib import Path

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

import os
import uuid
import logging
import hashlib
import hmac
import math
import bcrypt
import jwt
from datetime import datetime, timezone, timedelta
from typing import List, Optional, Literal

from fastapi import FastAPI, APIRouter, HTTPException, Depends, Request, status
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, EmailStr
from rules_content import RULES_SECTIONS, RULES_VERSION, RULES_UPDATED_AT, rules_status
from event_routes import build_event_router, seed_launch_event
from package_routes import build_package_router, calendar_lock, ensure_slot_free, utc

# -----------------------------
# DB setup
# -----------------------------
mongo_url = os.environ["MONGO_URL"]
db_name = os.environ["DB_NAME"]
client = AsyncIOMotorClient(mongo_url)
db = client[db_name]

# -----------------------------
# Auth helpers
# -----------------------------
JWT_ALGO = "HS256"


def jwt_secret() -> str:
    return os.environ["JWT_SECRET"]


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(plain: str, hashed: str) -> bool:
    return bcrypt.checkpw(plain.encode("utf-8"), hashed.encode("utf-8"))


# -----------------------------
# Email (Emergent-managed Resend)
# -----------------------------
import re as _re
import ipaddress as _ipaddr
import httpx as _httpx
from html import escape as _html_escape
from html.parser import HTMLParser as _HTMLParser
from urllib.parse import urlparse as _urlparse

EMAIL_BASE_URL = "https://integrations.emergentagent.com"
EMAIL_KEY = os.environ.get("EMERGENT_EMAIL_KEY", "")
EMAIL_FROM_NAME = os.environ.get("EMAIL_FROM_NAME", "Athlen")
EMAIL_REPLY_TO = os.environ.get("EMAIL_REPLY_TO")

_SHORTENERS = ("bit.ly", "tinyurl.com", "t.co", "is.gd", "cutt.ly", "goo.gl", "rebrand.ly")
_CRED_ASK = (
    "reply with your password", "reply with the code", "send your password", "cvv",
    "send us your password", "enter your password below", "confirm your card number",
    "your full card number", "seed phrase", "recovery phrase", "verify your card",
    "social security number", "confirm your bank details",
)
_HOSTISH = _re.compile(r"\b(?:https?://)?((?:[a-z0-9-]+\.)+[a-z]{2,})", _re.I)


def _host_ok(host: str) -> bool:
    if not host or "xn--" in host:
        return False
    try:
        _ipaddr.ip_address(host)
        return False
    except ValueError:
        pass
    return not any(host == s or host.endswith("." + s) for s in _SHORTENERS)


def _same_site(shown: str, real: str) -> bool:
    return shown == real or real.endswith("." + shown) or shown.endswith("." + real)


class _EmailScan(_HTMLParser):
    def __init__(self):
        super().__init__()
        self.tags, self.urls, self.anchors = set(), [], []
        self._href, self._text = None, []

    def handle_starttag(self, tag, attrs):
        self.tags.add(tag.lower())
        self.urls += [v for k, v in attrs if k.lower() in ("href", "src") and v]
        if tag.lower() == "a":
            self._href = dict((k.lower(), v) for k, v in attrs).get("href")
            self._text = []

    def handle_data(self, data):
        if self._href is not None:
            self._text.append(data)

    def handle_endtag(self, tag):
        if tag.lower() == "a" and self._href is not None:
            self.anchors.append((self._href, "".join(self._text)))
            self._href, self._text = None, []


def _assert_safe_email(subject: str, html: str) -> None:
    scan = _EmailScan(); scan.feed(html)
    if scan.tags & {"form", "input", "textarea", "select"}:
        raise ValueError("No forms or input fields in email (G2)")
    body = f"{subject}\n{html}".lower()
    for p in _CRED_ASK:
        if p in body:
            raise ValueError(f"Email asks the recipient for credentials: {p!r} (G2)")
    for url in scan.urls:
        low = url.strip().lower()
        if low.startswith(("mailto:", "tel:", "cid:", "#")):
            continue
        if not low.startswith("https://"):
            raise ValueError(f"Email links/assets must be absolute https: {url!r} (G3)")
        host = _urlparse(low).hostname or ""
        if not _host_ok(host) or _urlparse(low).username is not None:
            raise ValueError(f"Shortened, numeric-host or credential-bearing URL: {url!r} (G3)")
    for href, text in scan.anchors:
        real = _urlparse(href.strip().lower()).hostname or ""
        if not real:
            continue
        for m in _HOSTISH.finditer(text):
            if not _same_site(m.group(1).lower(), real):
                raise ValueError(f"Anchor text {m.group(1)!r} ≠ real link host {real!r} (G3)")


async def send_email(*, to: str, subject: str, html: str) -> Optional[str]:
    """Send a transactional email; never report success on a provider failure."""
    _assert_safe_email(subject, html)
    if not EMAIL_KEY:
        raise HTTPException(status_code=503, detail="Email service is unavailable. Please try again later.")
    payload = {"to": [to], "subject": subject, "html": html, "from_name": EMAIL_FROM_NAME}
    if EMAIL_REPLY_TO:
        payload["contact_email"] = EMAIL_REPLY_TO
    try:
        async with _httpx.AsyncClient(timeout=30) as client_:
            resp = await client_.post(
                f"{EMAIL_BASE_URL}/api/v1/email/send",
                headers={"X-Email-Key": EMAIL_KEY},
                json=payload,
            )
        resp.raise_for_status()
        email_id = resp.json().get("id")
        if not email_id:
            raise ValueError("Email provider did not acknowledge the send")
        return email_id
    except _httpx.HTTPStatusError as e:
        import logging as _log
        _log.getLogger("athlo").error(f"Email send failed: {e.response.status_code} {e.response.text}")
        if e.response.status_code == 429:
            retry_value = e.response.headers.get("Retry-After", "60")
            retry_after = max(1, int(retry_value)) if retry_value.isdigit() else 60
            raise HTTPException(status_code=429,
                                detail=f"Email service is busy. Please try again in {retry_after} seconds.",
                                headers={"Retry-After": str(retry_after)}) from e
        raise HTTPException(status_code=502, detail="Email could not be sent. Please try again.") from e
    except Exception as e:
        import logging as _log
        _log.getLogger("athlo").error(f"Email send error: {e}")
        raise HTTPException(status_code=502, detail="Email could not be sent. Please try again.") from e


def _verification_email_html(user_name: str, code: str) -> str:
    safe_name = _html_escape(user_name or "there")
    safe_code = _html_escape(code)
    safe_brand = _html_escape(EMAIL_FROM_NAME)
    return (
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F7F7F5;padding:32px 0">'
        '<tr><td align="center">'
        '<table role="presentation" width="520" cellpadding="0" cellspacing="0" '
        'style="background:#0A0A0A;color:#fff;padding:32px;font-family:Arial,Helvetica,sans-serif">'
        '<tr><td>'
        f'<h1 style="letter-spacing:0.5px;margin:0;color:#fff">{safe_brand}</h1>'
        '<p style="color:#CCFF00;letter-spacing:2px;font-size:11px;font-weight:900;margin:4px 0 24px">YES COACH!</p>'
        f'<p style="color:#fff;font-size:15px">Hi {safe_name},</p>'
        '<p style="color:#ddd;font-size:14px">Confirm your email address to activate bookings, chat, and community access on Athlen. This code expires in 30 minutes.</p>'
        f'<div style="background:#CCFF00;color:#0A0A0A;padding:20px;font-size:36px;font-weight:900;letter-spacing:8px;text-align:center;margin:24px 0">{safe_code}</div>'
        '<p style="font-size:12px;color:#999;margin-top:24px">If you didn\'t create an Athlen account, ignore this email.</p>'
        f'<p style="font-size:12px;color:#666">Sent by {safe_brand}. We never ask for your password or card details by email.</p>'
        '</td></tr></table></td></tr></table>'
    )


def _reset_email_html(user_name: str, code: str) -> str:
    safe_name = _html_escape(user_name or "there")
    safe_code = _html_escape(code)
    safe_brand = _html_escape(EMAIL_FROM_NAME)
    return (
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F7F7F5;padding:32px 0">'
        '<tr><td align="center">'
        '<table role="presentation" width="520" cellpadding="0" cellspacing="0" '
        'style="background:#0A0A0A;color:#fff;padding:32px;font-family:Arial,Helvetica,sans-serif">'
        '<tr><td>'
        f'<h1 style="letter-spacing:0.5px;margin:0;color:#fff">{safe_brand}</h1>'
        '<p style="color:#CCFF00;letter-spacing:2px;font-size:11px;font-weight:900;margin:4px 0 24px">YES COACH!</p>'
        f'<p style="color:#fff;font-size:15px">Hi {safe_name},</p>'
        '<p style="color:#ddd;font-size:14px">Use this code to reset your Athlen password. It expires in 15 minutes.</p>'
        f'<div style="background:#CCFF00;color:#0A0A0A;padding:20px;font-size:36px;font-weight:900;letter-spacing:8px;text-align:center;margin:24px 0">{safe_code}</div>'
        '<p style="font-size:12px;color:#999;margin-top:24px">If you didn\'t request this, ignore this email.</p>'
        f'<p style="font-size:12px;color:#666">Sent by {safe_brand}. We never ask for your password or card details by email.</p>'
        '</td></tr></table></td></tr></table>'
    )


# -----------------------------
# Moderation helpers
# -----------------------------
# Reserved brand / staff identities — cannot be used as display names by regular users.
RESERVED_NAMES = {"athlen", "athlen team", "athlen support", "admin", "administrator", "moderator", "staff", "support"}

# Curated profanity list for both English and common Urdu/Hindi transliteration used in PK.
# Intentionally lowercase, matched against normalised whitespace + punctuation-stripped input.
_PROFANITY = {
    # english
    "fuck", "fucker", "fucking", "fck", "fuk", "shit", "shitty", "bullshit", "asshole", "ass",
    "bitch", "bastard", "dick", "cock", "pussy", "cunt", "whore", "slut", "motherfucker",
    "mf", "nigger", "nigga", "faggot", "retard", "moron", "idiot", "dumbass",
    # urdu/hindi transliteration (very common in PK/IN chat)
    "chutiya", "chutya", "chut", "gandu", "gaandu", "gaand", "madarchod", "madarchood", "mc", "bc",
    "behenchod", "bhenchod", "bhosdi", "bhosdike", "bhosdika", "lund", "lauda", "laude", "randi",
    "haramzada", "haramzadi", "haramzade", "kutta", "kutti", "kutte", "saala", "sala", "kamina", "kamini",
}


def _normalise(s: str) -> str:
    """Lowercase, strip punctuation and collapse leetspeak so 'F.U.C.K' or 'fuk!' are caught."""
    import re
    s = s.lower()
    s = s.replace("@", "a").replace("$", "s").replace("0", "o").replace("1", "i").replace("3", "e").replace("!", "i")
    s = re.sub(r"[^a-z\s]", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def _normalise_alt(s: str) -> str:
    """Second-pass leetspeak: @ can also stand for 'u' (f@ck) — check that variant too."""
    import re
    s = s.lower()
    s = s.replace("@", "u").replace("$", "s").replace("0", "o").replace("1", "i").replace("3", "e").replace("!", "i")
    s = re.sub(r"[^a-z\s]", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def _strip_symbols(s: str) -> str:
    """Lowercase and remove EVERYTHING except letters — so 'f.u.c.k', 'f_u_c_k' collapse to 'fuck'."""
    import re
    return re.sub(r"[^a-z]", "", s.lower())


def contains_profanity(text: str) -> bool:
    if not text:
        return False
    norm = _normalise(text)
    norm_alt = _normalise_alt(text)
    stripped = _strip_symbols(text)
    if not norm and not stripped:
        return False
    tokens = set(norm.split(" ")) if norm else set()
    tokens |= set(norm_alt.split(" ")) if norm_alt else set()
    if tokens & _PROFANITY:
        return True
    # substring check for compact/no-space profanity like "fuuuck" or symbol-obfuscated "f@ck"
    compact = norm.replace(" ", "")
    compact_alt = norm_alt.replace(" ", "")
    for w in _PROFANITY:
        if len(w) >= 4 and (w in compact or w in compact_alt or w in stripped):
            return True
    return False


def name_is_reserved(name: str) -> bool:
    if not name:
        return False
    return name.strip().lower() in RESERVED_NAMES


def create_access_token(user_id: str, role: str) -> str:
    payload = {
        "sub": user_id,
        "role": role,
        "exp": datetime.now(timezone.utc) + timedelta(days=7),
        "type": "access",
    }
    return jwt.encode(payload, jwt_secret(), algorithm=JWT_ALGO)


async def get_current_user(request: Request) -> dict:
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Not authenticated")
    token = auth[7:]
    try:
        payload = jwt.decode(token, jwt_secret(), algorithms=[JWT_ALGO])
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")
    user = await db.users.find_one({"user_id": payload["sub"]}, {"_id": 0, "password_hash": 0})
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    # Default legacy accounts to verified so existing seed data + admins keep working
    if "email_verified" not in user:
        user["email_verified"] = True
    return user


async def require_verified(user: dict) -> dict:
    """Reject requests from users who haven't confirmed their email address."""
    if user.get("role") == "admin":
        return user
    if not user.get("email_verified", False):
        raise HTTPException(status_code=403, detail="Please verify your email to continue.")
    return user


async def enforce_rules_for_request(request: Request):
    """Require consent on authenticated business routes, not auth/recovery/consent."""
    path = request.url.path.rstrip("/")
    if path.startswith("/api/auth/") or path in ("/api/rules/current", "/api/rules/accept"):
        return
    if request.headers.get("Authorization", "").startswith("Bearer "):
        user = await get_current_user(request)
        if rules_status(user)["rules_acceptance_required"]:
            raise HTTPException(status_code=403, detail="Please read and accept the current rules to continue.",
                                headers={"X-Rules-Version": RULES_VERSION})


# -----------------------------
# Login rate limiting (brute-force protection)
# -----------------------------
LOGIN_MAX_ATTEMPTS = 5
LOGIN_WINDOW_MINUTES = 15
LOGIN_LOCK_MINUTES = 15


async def _login_locked(email: str) -> Optional[datetime]:
    rec = await db.login_attempts.find_one({"email": email})
    if not rec:
        return None
    lock_until = rec.get("lock_until")
    if lock_until:
        # ensure tz-aware
        if lock_until.tzinfo is None:
            lock_until = lock_until.replace(tzinfo=timezone.utc)
        if lock_until > datetime.now(timezone.utc):
            return lock_until
    return None


async def _record_login_failure(email: str) -> Optional[datetime]:
    """Increment failure counter, return lock_until if now locked."""
    now = datetime.now(timezone.utc)
    window_start = now - timedelta(minutes=LOGIN_WINDOW_MINUTES)
    rec = await db.login_attempts.find_one({"email": email})
    fails = []
    if rec:
        fails = [f for f in (rec.get("failures") or []) if (f.tzinfo and f > window_start) or (not f.tzinfo and f.replace(tzinfo=timezone.utc) > window_start)]
    fails.append(now)
    doc: dict = {"email": email, "failures": fails, "updated_at": now}
    lock_until: Optional[datetime] = None
    if len(fails) >= LOGIN_MAX_ATTEMPTS:
        lock_until = now + timedelta(minutes=LOGIN_LOCK_MINUTES)
        doc["lock_until"] = lock_until
        doc["failures"] = []  # reset counter once locked
    await db.login_attempts.update_one({"email": email}, {"$set": doc}, upsert=True)
    return lock_until


async def _clear_login_failures(email: str) -> None:
    await db.login_attempts.delete_one({"email": email})


# -----------------------------
# Models
# -----------------------------
Role = Literal["client", "trainer", "admin"]


class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6)
    name: str
    role: Literal["client", "trainer"]


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class UserOut(BaseModel):
    user_id: str
    email: str
    name: str
    role: str
    avatar_url: Optional[str] = None
    email_verified: bool = False
    subscription_tier: str = "free"
    phone_verified: bool = False
    profile_verified: bool = False
    trainer_profile_complete: bool = False
    accepted_rules_version: Optional[str] = None
    current_rules_version: str = RULES_VERSION
    rules_accepted_at: Optional[datetime] = None
    rules_acceptance_required: bool = True
    created_at: datetime


async def public_user(user: dict) -> UserOut:
    fields = {key: user[key] for key in UserOut.model_fields if key in user}
    fields.update(rules_status(user))
    fields["email_verified"] = user.get("email_verified", True)
    fields["phone_verified"] = user.get("phone_verified", False)
    fields["profile_verified"] = fields["email_verified"] and fields["phone_verified"]
    # Profile completion is separate from email/phone identity verification.
    if user["role"] == "trainer":
        trainer = await db.trainers.find_one({"user_id": user["user_id"]}, {"_id": 0, "online_rate": 1, "in_person_rate": 1})
        fields["trainer_profile_complete"] = bool(trainer and (trainer.get("online_rate", 0) > 0 or trainer.get("in_person_rate", 0) > 0))
    return UserOut(**fields)


class AcceptRulesIn(BaseModel):
    version: str
    accepted: Literal[True]


class AuthOut(BaseModel):
    token: str
    user: UserOut
    verification_email_sent: Optional[bool] = None


class VerifyEmailIn(BaseModel):
    code: str = Field(pattern=r"^[0-9]{6}$")


class VerificationStatus(BaseModel):
    verified: bool
    resend_after: int = 0
    delivery_status: str = "not_sent"


class FavoriteState(BaseModel):
    favorited: bool


class TrainerProfile(BaseModel):
    user_id: str
    name: str
    avatar_url: Optional[str] = None
    city: str = "Karachi"
    country: str = "Pakistan"
    specializations: List[str] = []
    years_experience: int = 0
    gym_affiliation: Optional[str] = None
    venue_name: Optional[str] = None
    venue_address: Optional[str] = None
    certifications: List[str] = []
    bio: str = ""
    online_rate: int = 0  # PKR per session
    in_person_rate: int = 0
    packages: List[dict] = []
    available: bool = True
    phone: Optional[str] = None  # gated
    whatsapp: Optional[str] = None  # gated
    rating: float = 0.0
    reviews_count: int = 0
    featured: bool = False
    subscription_tier: str = "free"  # free | pro
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class TrainerPublic(BaseModel):
    user_id: str
    name: str
    avatar_url: Optional[str] = None
    city: str
    country: str
    specializations: List[str]
    years_experience: int
    gym_affiliation: Optional[str] = None
    venue_name: Optional[str] = None
    venue_address: Optional[str] = None
    certifications: List[str]
    bio: str
    online_rate: int
    in_person_rate: int
    available: bool
    rating: float
    reviews_count: int
    featured: bool
    contact: Optional[dict] = None  # only if unlocked


class TrainerUpsertIn(BaseModel):
    name: Optional[str] = None
    avatar_url: Optional[str] = None
    city: Optional[str] = None
    country: Optional[str] = None
    specializations: Optional[List[str]] = None
    years_experience: Optional[int] = Field(default=None, ge=0)
    gym_affiliation: Optional[str] = None
    venue_name: Optional[str] = Field(default=None, max_length=150)
    venue_address: Optional[str] = Field(default=None, max_length=500)
    certifications: Optional[List[str]] = None
    bio: Optional[str] = None
    online_rate: Optional[int] = Field(default=None, ge=0)
    in_person_rate: Optional[int] = Field(default=None, ge=0)
    available: Optional[bool] = None
    phone: Optional[str] = None
    whatsapp: Optional[str] = None


class BookingIn(BaseModel):
    trainer_id: str
    session_type: Literal["online", "in_person"]
    scheduled_at: datetime
    notes: Optional[str] = ""


class TrainingVenue(BaseModel):
    name: str
    address: str
    city: str


class BookingOut(BaseModel):
    booking_id: str
    trainer_id: str
    client_id: str
    trainer_name: str
    client_name: str
    session_type: str
    scheduled_at: datetime
    status: Literal[
        "pending", "accepted", "paid", "completed", "rejected", "cancelled",
        "no_show_client", "no_show_trainer",
    ]
    notes: str = ""
    rate: int = 0
    training_venue: Optional[TrainingVenue] = None
    package_booking_id: Optional[str] = None
    package_session_index: Optional[int] = None
    package_session_count: Optional[int] = None
    paid: bool = False
    created_at: datetime


class BookingStatusIn(BaseModel):
    status: Literal[
        "accepted", "rejected", "completed", "cancelled",
        "no_show_client", "no_show_trainer",
    ]


class MessageIn(BaseModel):
    thread_id: str
    text: str


class MessageOut(BaseModel):
    message_id: str
    thread_id: str
    sender_id: str
    text: str
    created_at: datetime


class ThreadOut(BaseModel):
    thread_id: str
    other_user_id: str
    other_user_name: str
    other_user_avatar: Optional[str] = None
    last_message: Optional[str] = None
    last_message_at: Optional[datetime] = None
    contact_unlocked: bool = False


class ReviewIn(BaseModel):
    trainer_id: str
    booking_id: str
    rating: int = Field(ge=1, le=5)
    comment: str = ""


class ReviewOut(BaseModel):
    review_id: str
    trainer_id: str
    client_id: str
    client_name: str
    rating: int
    comment: str
    created_at: datetime


# -----------------------------
# App + Router
# -----------------------------
app = FastAPI(title="Athlo API")
api = APIRouter(prefix="/api", dependencies=[Depends(enforce_rules_for_request)])

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Retry-After", "X-Rules-Version"],
)

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s | %(message)s")
logger = logging.getLogger("athlo")


# -----------------------------
# Auth endpoints
# -----------------------------
@api.get("/rules/current")
async def current_rules():
    return {"version": RULES_VERSION, "updated_at": RULES_UPDATED_AT, "sections": RULES_SECTIONS}


@api.post("/rules/accept", response_model=UserOut)
async def accept_rules(body: AcceptRulesIn, user=Depends(get_current_user)):
    if body.version != RULES_VERSION:
        raise HTTPException(status_code=409, detail="The rules have been updated. Please review the latest version.")
    now = datetime.now(timezone.utc)
    await db.rule_acceptances.update_one(
        {"user_id": user["user_id"], "version": body.version},
        {"$setOnInsert": {"user_id": user["user_id"], "version": body.version, "accepted_at": now}}, upsert=True,
    )
    receipt = await db.rule_acceptances.find_one({"user_id": user["user_id"], "version": body.version}, {"_id": 0})
    await db.users.update_one({"user_id": user["user_id"]}, {"$set": {
        "accepted_rules_version": body.version, "rules_accepted_at": receipt["accepted_at"],
    }})
    fresh = await db.users.find_one({"user_id": user["user_id"]}, {"_id": 0, "password_hash": 0})
    return await public_user(fresh)


def _verification_hash(user_id: str, code: str) -> str:
    # Purpose-separated server key; an offline database dump cannot brute-force OTPs.
    key = hmac.new(jwt_secret().encode(), b"athlen-email-verification", hashlib.sha256).digest()
    return hmac.new(key, f"{user_id}:{code}".encode(), hashlib.sha256).hexdigest()


def _resend_after(rec: Optional[dict]) -> int:
    sent_at = (rec or {}).get("requested_at") or (rec or {}).get("sent_at")
    retry_at = (rec or {}).get("provider_retry_at")
    deadlines = []
    if sent_at:
        deadlines.append(sent_at + timedelta(seconds=60))
    if retry_at:
        deadlines.append(retry_at)
    now = datetime.now(timezone.utc)
    return max([0] + [math.ceil(((d.replace(tzinfo=timezone.utc) if d.tzinfo is None else d) - now).total_seconds()) for d in deadlines])


async def _send_verification(user: dict) -> None:
    email = user["email"]
    now = datetime.now(timezone.utc)
    await db.email_verifications.update_one({"email": email}, {"$setOnInsert": {"email": email}}, upsert=True)
    rec = await db.email_verifications.find_one({"email": email}, {"_id": 0})
    wait = _resend_after(rec)
    if wait:
        raise HTTPException(status_code=429, detail=f"Please wait {wait} seconds before requesting another code.", headers={"Retry-After": str(wait)})
    # Reserve the cooldown atomically so concurrent taps cannot send several emails.
    reserved = await db.email_verifications.update_one(
        {"email": email, "$or": [{"requested_at": {"$exists": False}}, {"requested_at": {"$lte": now - timedelta(seconds=60)}}]},
        {"$set": {"requested_at": now}},
    )
    if not reserved.modified_count:
        rec = await db.email_verifications.find_one({"email": email}, {"_id": 0})
        wait = _resend_after(rec)
        raise HTTPException(status_code=429, detail=f"Please wait {wait} seconds before requesting another code.", headers={"Retry-After": str(wait)})
    code = _generate_reset_code()
    try:
        await send_email(to=email, subject="Verify your Athlen account", html=_verification_email_html(user["name"], code))
    except Exception as e:
        status_update = {"delivery_status": "failed"}
        if isinstance(e, HTTPException) and e.status_code == 429:
            wait = int((e.headers or {}).get("Retry-After", "60"))
            status_update = {"delivery_status": "rate_limited", "provider_retry_at": datetime.now(timezone.utc) + timedelta(seconds=wait)}
        await db.email_verifications.update_one({"email": email}, {"$set": status_update})
        raise
    await db.email_verifications.update_one(
        {"email": email},
        {"$set": {"code_hash": _verification_hash(user["user_id"], code), "expires_at": now + timedelta(minutes=30),
                  "used": False, "attempts": 0, "sent_at": now, "delivery_status": "sent"}, "$unset": {"code": "", "provider_retry_at": ""}},
    )


@api.post("/auth/register", response_model=AuthOut)
async def register(body: RegisterIn):
    email = body.email.lower().strip()
    if name_is_reserved(body.name):
        raise HTTPException(status_code=400, detail="This name is reserved. Please choose another.")
    if contains_profanity(body.name):
        raise HTTPException(status_code=400, detail="Name contains inappropriate language.")
    existing = await db.users.find_one({"email": email})
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    user_id = f"user_{uuid.uuid4().hex[:12]}"
    now = datetime.now(timezone.utc)
    doc = {
        "user_id": user_id,
        "email": email,
        "password_hash": hash_password(body.password),
        "name": body.name.strip(),
        "role": body.role,
        "avatar_url": None,
        "email_verified": False,
        "created_at": now,
    }
    await db.users.insert_one(doc)
    if body.role == "trainer":
        await db.trainers.insert_one(
            TrainerProfile(user_id=user_id, name=body.name.strip()).model_dump()
        )
    email_sent = True
    try:
        await _send_verification(doc)
    except Exception as e:
        email_sent = False
        logger.warning(f"Verification email send failed for {email}: {e}")
    token = create_access_token(user_id, body.role)
    return AuthOut(
        token=token,
        verification_email_sent=email_sent,
        user=await public_user(doc),
    )


@api.get("/auth/verification-status", response_model=VerificationStatus)
async def verification_status(user=Depends(get_current_user)):
    rec = await db.email_verifications.find_one({"email": user["email"]}, {"_id": 0})
    return VerificationStatus(verified=user.get("email_verified", False), resend_after=_resend_after(rec),
                              delivery_status=(rec or {}).get("delivery_status", "not_sent"))


@api.post("/auth/verify-email")
async def verify_email(body: VerifyEmailIn, user=Depends(get_current_user)):
    if user.get("email_verified"):
        return {"verified": True}
    email = user["email"]
    # Each request reserves one of five guesses atomically, including concurrent guesses.
    rec = await db.email_verifications.find_one_and_update(
        {"email": email, "used": False, "expires_at": {"$gt": datetime.now(timezone.utc)},
         "$or": [{"attempts": {"$lt": 5}}, {"attempts": {"$exists": False}}]},
        {"$inc": {"attempts": 1}}, projection={"_id": 0},
    )
    if not rec:
        raise HTTPException(status_code=400, detail="Code expired or too many attempts. Request a new code.")
    expected = _verification_hash(user["user_id"], body.code)
    # Already-issued legacy codes still work once; new sends never store plaintext.
    matches = hmac.compare_digest(rec.get("code_hash", ""), expected) if rec.get("code_hash") else hmac.compare_digest(rec.get("code", ""), body.code)
    if not matches:
        remaining = max(0, 4 - rec.get("attempts", 0))
        detail = f"Incorrect code. {remaining} attempts remaining." if remaining else "Too many attempts. Request a new code."
        raise HTTPException(status_code=400, detail=detail)
    match = {"email": email, "used": False}
    match["code_hash" if rec.get("code_hash") else "code"] = rec.get("code_hash") or rec.get("code")
    consumed = await db.email_verifications.update_one(match, {"$set": {"used": True}, "$unset": {"code": "", "code_hash": ""}})
    if not consumed.modified_count:
        raise HTTPException(status_code=400, detail="Code already used or replaced. Request a new code.")
    await db.users.update_one({"user_id": user["user_id"]}, {"$set": {"email_verified": True}})
    return {"verified": True}


@api.post("/auth/resend-verification")
async def resend_verification(user=Depends(get_current_user)):
    if user.get("email_verified"):
        return {"already_verified": True}
    await _send_verification(user)
    return {"sent": True, "resend_after": 60}


@api.post("/auth/login", response_model=AuthOut)
async def login(body: LoginIn):
    email = body.email.lower().strip()
    locked_until = await _login_locked(email)
    if locked_until:
        minutes = max(1, int((locked_until - datetime.now(timezone.utc)).total_seconds() / 60) + 1)
        raise HTTPException(status_code=429, detail=f"Too many failed attempts. Try again in {minutes} minute(s).")
    user = await db.users.find_one({"email": email})
    if not user or not verify_password(body.password, user["password_hash"]):
        lock_until = await _record_login_failure(email)
        if lock_until:
            raise HTTPException(status_code=429, detail=f"Too many failed attempts. Account locked for {LOGIN_LOCK_MINUTES} minutes.")
        raise HTTPException(status_code=401, detail="Invalid email or password")
    await _clear_login_failures(email)
    token = create_access_token(user["user_id"], user["role"])
    return AuthOut(
        token=token,
        user=await public_user(user),
    )


@api.get("/auth/me", response_model=UserOut)
async def me(user=Depends(get_current_user)):
    return await public_user(user)


@api.post("/auth/logout")
async def logout(user=Depends(get_current_user)):
    return {"ok": True}


class ForgotPasswordIn(BaseModel):
    email: EmailStr


class ResetPasswordIn(BaseModel):
    email: EmailStr
    code: str
    new_password: str = Field(min_length=6)


def _generate_reset_code() -> str:
    import secrets
    return f"{secrets.randbelow(1000000):06d}"


async def _send_reset_email(to_email: str, code: str, user_name: str) -> bool:
    """Send password reset code via Emergent-managed Resend."""
    result = await send_email(
        to=to_email,
        subject="Athlen — reset your password",
        html=_reset_email_html(user_name, code),
    )
    return result is not None


@api.post("/auth/forgot-password")
async def forgot_password(body: ForgotPasswordIn):
    email = body.email.lower().strip()
    user = await db.users.find_one({"email": email})
    if not user:
        # Do not leak whether email exists.
        return {"sent": True, "delivered_via": "email", "dev_code": None}
    code = _generate_reset_code()
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=15)
    await db.password_resets.update_one(
        {"email": email},
        {"$set": {"email": email, "code": code, "expires_at": expires_at, "used": False}},
        upsert=True,
    )
    delivered = await _send_reset_email(email, code, user.get("name", "there"))
    return {
        "sent": True,
        "delivered_via": "email" if delivered else "mock",
        "dev_code": None if delivered else code,
    }


@api.post("/auth/reset-password")
async def reset_password(body: ResetPasswordIn):
    email = body.email.lower().strip()
    rec = await db.password_resets.find_one({"email": email})
    if not rec or rec.get("used"):
        raise HTTPException(status_code=400, detail="Invalid or expired code")
    if rec["code"] != body.code.strip():
        raise HTTPException(status_code=400, detail="Invalid or expired code")
    expires_at = rec["expires_at"]
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="Invalid or expired code")
    user = await db.users.find_one({"email": email})
    if not user:
        raise HTTPException(status_code=400, detail="Invalid or expired code")
    await db.users.update_one(
        {"email": email},
        {"$set": {"password_hash": hash_password(body.new_password)}},
    )
    await db.password_resets.update_one({"email": email}, {"$set": {"used": True}})
    token = create_access_token(user["user_id"], user["role"])
    return {"ok": True, "token": token}


# -----------------------------
# Trainer endpoints
# -----------------------------
async def _accepted_booking_exists(client_id: str, trainer_id: str) -> bool:
    """Contact unlock still relies on paid+ status only."""
    booking = await db.bookings.find_one(
        {"client_id": client_id, "trainer_id": trainer_id, "status": {"$in": ["paid", "completed"]}}
    )
    return booking is not None


def _trainer_public(t: dict, contact: Optional[dict] = None) -> TrainerPublic:
    return TrainerPublic(
        user_id=t["user_id"],
        name=t["name"],
        avatar_url=t.get("avatar_url"),
        city=t.get("city", "Karachi"),
        country=t.get("country", "Pakistan"),
        specializations=t.get("specializations", []),
        years_experience=t.get("years_experience", 0),
        gym_affiliation=t.get("gym_affiliation"),
        venue_name=t.get("venue_name") or t.get("gym_affiliation"),
        venue_address=t.get("venue_address"),
        certifications=t.get("certifications", []),
        bio=t.get("bio", ""),
        online_rate=t.get("online_rate", 0),
        in_person_rate=t.get("in_person_rate", 0),
        available=t.get("available", True),
        rating=t.get("rating", 0.0),
        reviews_count=t.get("reviews_count", 0),
        featured=t.get("featured", False),
        contact=contact,
    )


@api.get("/cities")
async def list_cities():
    """Distinct cities where trainers have profiles."""
    cursor = db.trainers.distinct("city")
    cities = await cursor
    # filter empty + sort alphabetical
    return sorted([c for c in cities if c and str(c).strip()])


@api.get("/trainers", response_model=List[TrainerPublic])
async def list_trainers(
    city: Optional[str] = None,
    session_type: Optional[str] = None,
    min_rate: Optional[int] = None,
    max_rate: Optional[int] = None,
    specialization: Optional[str] = None,
    search: Optional[str] = None,
    featured_only: Optional[bool] = False,
):
    q: dict = {}
    if city:
        q["city"] = city
    if specialization:
        q["specializations"] = specialization
    if search:
        # search matches trainer name OR any specialization
        q["$or"] = [
            {"name": {"$regex": search, "$options": "i"}},
            {"specializations": {"$regex": search, "$options": "i"}},
        ]
    if featured_only:
        q["featured"] = True

    cursor = db.trainers.find(q, {"_id": 0, "phone": 0, "whatsapp": 0})
    trainers = await cursor.to_list(500)

    # For featured_only requests, restrict to high-rated trainers regardless of legacy flag.
    if featured_only:
        trainers = [t for t in trainers if (t.get("rating") or 0) >= 4.7]

    # rate + session type filters (post-query to handle online vs in_person)
    def rate_of(t):
        if session_type == "online":
            return t.get("online_rate", 0)
        if session_type == "in_person":
            return t.get("in_person_rate", 0)
        return min(t.get("online_rate", 0) or 9_999_999, t.get("in_person_rate", 0) or 9_999_999)

    out = []
    for t in trainers:
        r = rate_of(t)
        if min_rate is not None and r < min_rate:
            continue
        if max_rate is not None and r > max_rate:
            continue
        out.append(_trainer_public(t))

    # Featured on discovery = high-rated regardless of legacy flag
    out.sort(key=lambda x: (-(x.rating >= 4.7), not x.featured, -x.rating))
    return out


@api.get("/trainers/{trainer_id}", response_model=TrainerPublic)
async def get_trainer(trainer_id: str, request: Request):
    t = await db.trainers.find_one({"user_id": trainer_id}, {"_id": 0})
    if not t:
        raise HTTPException(status_code=404, detail="Trainer not found")
    contact = None
    # Try extract current user (optional)
    auth = request.headers.get("Authorization", "")
    if auth.startswith("Bearer "):
        try:
            payload = jwt.decode(auth[7:], jwt_secret(), algorithms=[JWT_ALGO])
            user_id = payload["sub"]
            if await _accepted_booking_exists(user_id, trainer_id):
                contact = {"phone": t.get("phone"), "whatsapp": t.get("whatsapp")}
        except jwt.PyJWTError:
            pass
    return _trainer_public(t, contact)


@api.put("/trainers/me", response_model=TrainerPublic)
async def upsert_my_trainer(body: TrainerUpsertIn, user=Depends(get_current_user)):
    if user["role"] != "trainer":
        raise HTTPException(status_code=403, detail="Trainer role required")
    updates = {k: v for k, v in body.model_dump().items() if v is not None}
    for field in ("venue_name", "venue_address"):
        if field in updates:
            updates[field] = updates[field].strip()
    existing = await db.trainers.find_one({"user_id": user["user_id"]}, {"_id": 0})
    combined = {**(existing or {}), **updates}
    if combined.get("in_person_rate", 0) > 0 and (not existing or any(field in updates for field in ("venue_name", "venue_address", "in_person_rate"))):
        if not (combined.get("venue_name") or combined.get("gym_affiliation") or "").strip() or not (combined.get("venue_address") or "").strip():
            raise HTTPException(status_code=400, detail="Add a training venue and full address to offer in-person sessions.")
    if "name" in updates:
        await db.users.update_one({"user_id": user["user_id"]}, {"$set": {"name": updates["name"]}})
    if "avatar_url" in updates:
        await db.users.update_one(
            {"user_id": user["user_id"]}, {"$set": {"avatar_url": updates["avatar_url"]}}
        )
    if not existing:
        profile = TrainerProfile(user_id=user["user_id"], name=user["name"]).model_dump()
        profile.update(updates)
        await db.trainers.insert_one(profile)
    else:
        await db.trainers.update_one({"user_id": user["user_id"]}, {"$set": updates})
    t = await db.trainers.find_one({"user_id": user["user_id"]}, {"_id": 0})
    # trainer gets to see own contact
    return _trainer_public(t, {"phone": t.get("phone"), "whatsapp": t.get("whatsapp")})


@api.get("/trainers/me/profile", response_model=TrainerPublic)
async def get_my_trainer(user=Depends(get_current_user)):
    if user["role"] != "trainer":
        raise HTTPException(status_code=403, detail="Trainer role required")
    t = await db.trainers.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not t:
        raise HTTPException(status_code=404, detail="Profile not found")
    return _trainer_public(t, {"phone": t.get("phone"), "whatsapp": t.get("whatsapp")})


# -----------------------------
# Booking endpoints
# -----------------------------
def _thread_id(a: str, b: str) -> str:
    return "th_" + "_".join(sorted([a, b]))


@api.post("/bookings", response_model=BookingOut)
async def create_booking(body: BookingIn, user=Depends(get_current_user)):
    if user["role"] != "client":
        raise HTTPException(status_code=403, detail="Client role required")
    await require_verified(user)
    body.scheduled_at = utc(body.scheduled_at)
    if body.scheduled_at <= datetime.now(timezone.utc):
        raise HTTPException(400, "Choose a future session time")
    trainer = await db.trainers.find_one({"user_id": body.trainer_id}, {"_id": 0})
    if not trainer:
        raise HTTPException(status_code=404, detail="Trainer not found")

    # Standard access has no monthly booking quota.
    if not trainer.get("available", True):
        raise HTTPException(status_code=400, detail="This trainer is not accepting new bookings.")
    training_venue = None
    if body.session_type == "in_person":
        name = (trainer.get("venue_name") or trainer.get("gym_affiliation") or "").strip()
        address = (trainer.get("venue_address") or "").strip()
        if not name or not address:
            raise HTTPException(status_code=400, detail="The trainer must add their training venue and address before accepting in-person bookings.")
        training_venue = TrainingVenue(name=name, address=address, city=trainer.get("city", "")).model_dump()

    rate = trainer["online_rate"] if body.session_type == "online" else trainer["in_person_rate"]
    if rate <= 0:
        raise HTTPException(status_code=400, detail="This session type is not offered by the trainer.")
    booking_id = f"bk_{uuid.uuid4().hex[:12]}"
    doc = {
        "booking_id": booking_id,
        "trainer_id": body.trainer_id,
        "client_id": user["user_id"],
        "trainer_name": trainer["name"],
        "client_name": user["name"],
        "session_type": body.session_type,
        "scheduled_at": body.scheduled_at,
        "status": "pending",
        "notes": body.notes or "",
        "rate": rate,
        "training_venue": training_venue,
        "created_at": datetime.now(timezone.utc),
    }
    async with calendar_lock(db, body.trainer_id):
        await ensure_slot_free(db, body.trainer_id, body.scheduled_at)
        await db.bookings.insert_one(doc)
    # Ensure chat thread exists
    tid = _thread_id(user["user_id"], body.trainer_id)
    await db.threads.update_one(
        {"thread_id": tid},
        {
            "$setOnInsert": {
                "thread_id": tid,
                "participants": [user["user_id"], body.trainer_id],
                "created_at": datetime.now(timezone.utc),
            }
        },
        upsert=True,
    )
    doc.pop("_id", None)
    return BookingOut(**doc)


@api.get("/bookings", response_model=List[BookingOut])
async def list_my_bookings(user=Depends(get_current_user)):
    field = "client_id" if user["role"] == "client" else "trainer_id"
    cursor = db.bookings.find({field: user["user_id"]}, {"_id": 0}).sort("created_at", -1)
    rows = await cursor.to_list(500)
    return [BookingOut(**r) for r in rows]


@api.patch("/bookings/{booking_id}", response_model=BookingOut)
async def update_booking_status(booking_id: str, body: BookingStatusIn, user=Depends(get_current_user)):
    bk = await db.bookings.find_one({"booking_id": booking_id}, {"_id": 0})
    if not bk:
        raise HTTPException(status_code=404, detail="Booking not found")
    is_trainer = user["user_id"] == bk["trainer_id"]
    is_client = user["user_id"] == bk["client_id"]
    if bk.get("package_booking_id"):
        if body.status in ("accepted", "rejected", "cancelled"):
            raise HTTPException(409, "Manage this whole package from Monthly packages")
        if bk["status"] not in ("paid",) or utc(bk["scheduled_at"]) > datetime.now(timezone.utc):
            raise HTTPException(409, "Only a paid session whose start time has passed can be marked finished")

    # Trainer-side actions
    if body.status in ("accepted", "rejected", "completed", "no_show_client"):
        if not is_trainer:
            raise HTTPException(status_code=403, detail="Only trainer can update")
        # completed / no_show_client require paid first
        if body.status in ("completed", "no_show_client") and not bk.get("paid"):
            raise HTTPException(status_code=400, detail="Session must be paid before marking outcome")
    # Client-side actions
    elif body.status in ("cancelled", "no_show_trainer"):
        if not is_client:
            raise HTTPException(status_code=403, detail="Only client can update")

    await db.bookings.update_one({"booking_id": booking_id}, {"$set": {"status": body.status}})
    bk["status"] = body.status

    # Adjust reliability ratings on no-shows
    if body.status == "no_show_client":
        await _bump_reliability(bk["client_id"], -0.1)
    elif body.status == "no_show_trainer":
        await _bump_reliability(bk["trainer_id"], -0.2)
        # Refund flag on trainer no-show
        await db.bookings.update_one({"booking_id": booking_id}, {"$set": {"refunded": True}})

    return BookingOut(**bk)


async def _bump_reliability(user_id: str, delta: float):
    """Adjust reliability score (used for future featured/idle logic)."""
    await db.users.update_one(
        {"user_id": user_id},
        {"$inc": {"reliability_delta": delta}, "$set": {"reliability_updated_at": datetime.now(timezone.utc)}},
    )
    # For trainers, also nudge their rating aggregate slightly
    user = await db.users.find_one({"user_id": user_id})
    if user and user.get("role") == "trainer":
        # subtract at most 0.5 from rating
        t = await db.trainers.find_one({"user_id": user_id})
        if t:
            new_rating = max(0.0, round(min(5.0, (t.get("rating", 0) or 0) + delta), 2))
            await db.trainers.update_one({"user_id": user_id}, {"$set": {"rating": new_rating}})


@api.post("/bookings/{booking_id}/pay", response_model=BookingOut)
async def pay_booking(booking_id: str, user=Depends(get_current_user)):
    """Mock payment. In production, this would call Stripe/JazzCash."""
    bk = await db.bookings.find_one({"booking_id": booking_id}, {"_id": 0})
    if not bk:
        raise HTTPException(status_code=404, detail="Booking not found")
    if bk["client_id"] != user["user_id"]:
        raise HTTPException(status_code=403, detail="Only booking client can pay")
    if bk.get("package_booking_id"):
        raise HTTPException(409, "Pay for the whole package from Monthly packages, not individual sessions")
    if bk["status"] != "accepted":
        raise HTTPException(status_code=400, detail="Booking is not accepted yet")
    if bk.get("paid"):
        raise HTTPException(status_code=400, detail="Already paid")
    # 10% platform commission — trainer keeps 90%
    rate = bk.get("rate", 0)
    platform_fee = round(rate * 0.10)
    trainer_earning = rate - platform_fee
    await db.bookings.update_one(
        {"booking_id": booking_id},
        {"$set": {
            "paid": True,
            "status": "paid",
            "paid_at": datetime.now(timezone.utc),
            "platform_fee": platform_fee,
            "trainer_earning": trainer_earning,
        }},
    )
    bk["paid"] = True
    bk["status"] = "paid"
    return BookingOut(**bk)


@api.get("/phone-share/status")
async def phone_share_status(other_user_id: str, user=Depends(get_current_user)):
    """How many completed sessions between me and other_user, and who has shared their phone."""
    completed = await db.bookings.count_documents({
        "status": "completed",
        "$or": [
            {"client_id": user["user_id"], "trainer_id": other_user_id},
            {"trainer_id": user["user_id"], "client_id": other_user_id},
        ],
    })
    share = await db.phone_shares.find_one(
        {"from_user": user["user_id"], "to_user": other_user_id},
        {"_id": 0},
    )
    reverse = await db.phone_shares.find_one(
        {"from_user": other_user_id, "to_user": user["user_id"]},
        {"_id": 0},
    )
    other_phone = None
    if reverse:
        other = await db.users.find_one({"user_id": other_user_id}, {"_id": 0, "password_hash": 0})
        other_trainer = await db.trainers.find_one({"user_id": other_user_id}, {"_id": 0})
        if other_trainer and other_trainer.get("phone"):
            other_phone = other_trainer["phone"]
        elif other and other.get("phone"):
            other_phone = other["phone"]
    return {
        "completed_sessions": completed,
        "can_share": completed >= 3,
        "i_shared": bool(share),
        "they_shared": bool(reverse),
        "their_phone": other_phone,
    }


@api.post("/phone-share/toggle")
async def phone_share_toggle(other_user_id: str, user=Depends(get_current_user)):
    completed = await db.bookings.count_documents({
        "status": "completed",
        "$or": [
            {"client_id": user["user_id"], "trainer_id": other_user_id},
            {"trainer_id": user["user_id"], "client_id": other_user_id},
        ],
    })
    if completed < 3:
        raise HTTPException(status_code=400, detail="At least 3 completed sessions required to share your phone")
    existing = await db.phone_shares.find_one({"from_user": user["user_id"], "to_user": other_user_id})
    if existing:
        await db.phone_shares.delete_one({"_id": existing["_id"]})
        return {"shared": False}
    await db.phone_shares.insert_one({
        "from_user": user["user_id"],
        "to_user": other_user_id,
        "created_at": datetime.now(timezone.utc),
    })
    return {"shared": True}


@api.get("/admin/pending-payments")
async def admin_pending_payments(user=Depends(get_current_user)):
    """List accepted-but-unpaid bookings older than 15 minutes — candidates for a payment reminder."""
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Admin only")
    cutoff = datetime.now(timezone.utc) - timedelta(minutes=15)
    rows = await db.bookings.find(
        {"status": "accepted", "paid": {"$ne": True}, "created_at": {"$lt": cutoff}},
        {"_id": 0},
    ).sort("created_at", -1).to_list(200)
    return rows


# -----------------------------
# Messaging
# -----------------------------
@api.get("/threads", response_model=List[ThreadOut])
async def list_threads(user=Depends(get_current_user)):
    cursor = db.threads.find({"participants": user["user_id"]}, {"_id": 0})
    threads = await cursor.to_list(200)
    out: List[ThreadOut] = []
    for t in threads:
        other = [p for p in t["participants"] if p != user["user_id"]][0]
        other_user = await db.users.find_one({"user_id": other}, {"_id": 0, "password_hash": 0})
        if not other_user:
            continue
        last = await db.messages.find_one({"thread_id": t["thread_id"]}, {"_id": 0}, sort=[("created_at", -1)])
        unlocked = await _accepted_booking_exists(user["user_id"], other) or await _accepted_booking_exists(
            other, user["user_id"]
        )
        out.append(
            ThreadOut(
                thread_id=t["thread_id"],
                other_user_id=other,
                other_user_name=other_user["name"],
                other_user_avatar=other_user.get("avatar_url"),
                last_message=(last or {}).get("text"),
                last_message_at=(last or {}).get("created_at"),
                contact_unlocked=unlocked,
            )
        )
    def _sort_key(x):
        dt = x.last_message_at
        if dt is None:
            return datetime.min.replace(tzinfo=timezone.utc)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    out.sort(key=_sort_key, reverse=True)
    return out


@api.get("/threads/{thread_id}/messages", response_model=List[MessageOut])
async def list_messages(thread_id: str, user=Depends(get_current_user)):
    th = await db.threads.find_one({"thread_id": thread_id}, {"_id": 0})
    if not th or user["user_id"] not in th["participants"]:
        raise HTTPException(status_code=404, detail="Thread not found")
    cursor = db.messages.find({"thread_id": thread_id}, {"_id": 0}).sort("created_at", 1)
    rows = await cursor.to_list(500)
    return [MessageOut(**r) for r in rows]


@api.post("/threads/start")
async def start_thread(other_user_id: str, user=Depends(get_current_user)):
    tid = _thread_id(user["user_id"], other_user_id)
    await db.threads.update_one(
        {"thread_id": tid},
        {
            "$setOnInsert": {
                "thread_id": tid,
                "participants": sorted([user["user_id"], other_user_id]),
                "created_at": datetime.now(timezone.utc),
            }
        },
        upsert=True,
    )
    return {"thread_id": tid}


@api.post("/messages", response_model=MessageOut)
async def send_message(body: MessageIn, user=Depends(get_current_user)):
    await require_verified(user)
    th = await db.threads.find_one({"thread_id": body.thread_id}, {"_id": 0})
    if not th or user["user_id"] not in th["participants"]:
        raise HTTPException(status_code=404, detail="Thread not found")
    if contains_profanity(body.text):
        raise HTTPException(status_code=400, detail="Message contains inappropriate language.")
    msg = {
        "message_id": f"msg_{uuid.uuid4().hex[:12]}",
        "thread_id": body.thread_id,
        "sender_id": user["user_id"],
        "text": body.text,
        "created_at": datetime.now(timezone.utc),
    }
    await db.messages.insert_one(msg)
    msg.pop("_id", None)
    return MessageOut(**msg)


# -----------------------------
# Reviews
# -----------------------------
@api.post("/reviews", response_model=ReviewOut)
async def create_review(body: ReviewIn, user=Depends(get_current_user)):
    if user["role"] != "client":
        raise HTTPException(status_code=403, detail="Client role required")
    bk = await db.bookings.find_one({"booking_id": body.booking_id}, {"_id": 0})
    if not bk or bk["client_id"] != user["user_id"] or bk["trainer_id"] != body.trainer_id:
        raise HTTPException(status_code=404, detail="Booking not found")
    if bk["status"] != "completed":
        raise HTTPException(status_code=400, detail="Only completed bookings can be reviewed")
    existing = await db.reviews.find_one({"booking_id": body.booking_id})
    if existing:
        raise HTTPException(status_code=400, detail="Review already submitted")
    rv = {
        "review_id": f"rv_{uuid.uuid4().hex[:12]}",
        "trainer_id": body.trainer_id,
        "booking_id": body.booking_id,
        "client_id": user["user_id"],
        "client_name": user["name"],
        "rating": body.rating,
        "comment": body.comment,
        "created_at": datetime.now(timezone.utc),
    }
    await db.reviews.insert_one(rv)
    # update trainer aggregate
    agg = await db.reviews.aggregate(
        [
            {"$match": {"trainer_id": body.trainer_id}},
            {"$group": {"_id": "$trainer_id", "avg": {"$avg": "$rating"}, "count": {"$sum": 1}}},
        ]
    ).to_list(1)
    if agg:
        await db.trainers.update_one(
            {"user_id": body.trainer_id},
            {"$set": {"rating": round(agg[0]["avg"], 1), "reviews_count": agg[0]["count"]}},
        )
    rv.pop("_id", None)
    return ReviewOut(**rv)


@api.get("/trainers/{trainer_id}/reviews", response_model=List[ReviewOut])
async def list_reviews(trainer_id: str):
    rows = await db.reviews.find({"trainer_id": trainer_id}, {"_id": 0}).sort("created_at", -1).to_list(200)
    return [ReviewOut(**r) for r in rows]


# -----------------------------
# Favorites
# -----------------------------
@api.post("/favorites/{trainer_id}")
async def toggle_favorite(trainer_id: str, user=Depends(get_current_user)):
    existing = await db.favorites.find_one({"user_id": user["user_id"], "trainer_id": trainer_id})
    if existing:
        await db.favorites.delete_one({"_id": existing["_id"]})
        return {"favorited": False}
    await db.favorites.insert_one(
        {"user_id": user["user_id"], "trainer_id": trainer_id, "created_at": datetime.now(timezone.utc)}
    )
    return {"favorited": True}


@api.delete("/favorites/{trainer_id}", response_model=FavoriteState)
async def remove_favorite(trainer_id: str, user=Depends(get_current_user)):
    # Idempotent removal: repeated taps/retries must never add a favorite back.
    await db.favorites.delete_many({"user_id": user["user_id"], "trainer_id": trainer_id})
    return FavoriteState(favorited=False)


@api.get("/favorites", response_model=List[TrainerPublic])
async def list_favorites(user=Depends(get_current_user)):
    favs = await db.favorites.find({"user_id": user["user_id"]}, {"_id": 0}).to_list(500)
    ids = [f["trainer_id"] for f in favs]
    if not ids:
        return []
    trainers = await db.trainers.find({"user_id": {"$in": ids}}, {"_id": 0, "phone": 0, "whatsapp": 0}).to_list(500)
    return [_trainer_public(t) for t in trainers]


# -----------------------------
# Subscription (mock)
# -----------------------------
@api.post("/subscription/upgrade")
async def upgrade_subscription(tier: str = "pro", user=Depends(get_current_user)):
    raise HTTPException(status_code=410, detail="Subscriptions are not available. Standard access includes unlimited bookings.")


# -----------------------------
# Trainer dashboard stats
# -----------------------------
@api.get("/trainer/stats")
async def trainer_stats(user=Depends(get_current_user)):
    if user["role"] != "trainer":
        raise HTTPException(status_code=403, detail="Trainer role required")
    uid = user["user_id"]
    pending = await db.bookings.count_documents({"trainer_id": uid, "status": "pending"})
    accepted = await db.bookings.count_documents({"trainer_id": uid, "status": "accepted"})
    completed = await db.bookings.count_documents({"trainer_id": uid, "status": "completed"})
    earn_cursor = db.bookings.aggregate(
        [
            {"$match": {"trainer_id": uid, "status": "completed"}},
            {"$group": {
                "_id": None,
                "gross": {"$sum": "$rate"},
                "net": {"$sum": {"$ifNull": ["$trainer_earning", {"$multiply": ["$rate", 0.9]}]}},
                "fees": {"$sum": {"$ifNull": ["$platform_fee", {"$multiply": ["$rate", 0.1]}]}},
            }},
        ]
    )
    earn = await earn_cursor.to_list(1)
    gross = int(earn[0]["gross"]) if earn else 0
    net = int(earn[0]["net"]) if earn else 0
    fees = int(earn[0]["fees"]) if earn else 0
    return {
        "pending_requests": pending,
        "active_clients": accepted,
        "completed_sessions": completed,
        "total_earnings_pkr": net,
        "gross_earnings_pkr": gross,
        "platform_fees_pkr": fees,
        "commission_rate": 0.10,
    }


# -----------------------------
# Health
# -----------------------------
@api.get("/")
async def health():
    return {"status": "ok", "service": "athlo-api"}


# -----------------------------
# Startup: indexes, admin seed, sample trainers
# -----------------------------
SAMPLE_TRAINERS = [
    {
        "name": "Ali Raza",
        "city": "Karachi",
        "specializations": ["Strength Training", "Muscle Gain"],
        "years_experience": 7,
        "bio": "NASM certified strength coach helping Karachi clients hit PRs since 2018.",
        "online_rate": 2500,
        "in_person_rate": 4500,
        "avatar_url": "https://images.unsplash.com/photo-1628935291759-bbaf33a66dc6?crop=entropy&cs=srgb&fm=jpg&ixid=M3w3NTY2Nzd8MHwxfHNlYXJjaHwxfHxmaXRuZXNzJTIwdHJhaW5lciUyMHBvcnRyYWl0JTIwZ3ltfGVufDB8fHx8MTc3NzU4MDY5OXww&ixlib=rb-4.1.0&q=85",
        "featured": True,
        "rating": 4.9,
        "reviews_count": 42,
        "certifications": ["NASM-CPT", "Precision Nutrition L1"],
        "gym_affiliation": "Shapes DHA",
        "phone": "+923001234567",
        "whatsapp": "+923001234567",
    },
    {
        "name": "Hina Tariq",
        "city": "Lahore",
        "specializations": ["Fat Loss", "HIIT", "Women's Fitness"],
        "years_experience": 5,
        "bio": "Transformation coach — women-only online programs and in-person at Structure Lahore.",
        "online_rate": 2000,
        "in_person_rate": 4000,
        "avatar_url": "https://images.unsplash.com/photo-1683889842937-bfd75dbc4a81?crop=entropy&cs=srgb&fm=jpg&ixid=M3w3NTY2Nzd8MHwxfHNlYXJjaHw0fHxmaXRuZXNzJTIwdHJhaW5lciUyMHBvcnRyYWl0JTIwZ3ltfGVufDB8fHx8MTc3NzU4MDY5OXww&ixlib=rb-4.1.0&q=85",
        "featured": True,
        "rating": 4.8,
        "reviews_count": 56,
        "certifications": ["ACE-CPT", "Pre/Post Natal"],
        "gym_affiliation": "Structure Gulberg",
        "phone": "+923214567890",
        "whatsapp": "+923214567890",
    },
    {
        "name": "Bilal Ahmed",
        "city": "Karachi",
        "specializations": ["Bodybuilding", "Contest Prep"],
        "years_experience": 10,
        "bio": "IFBB pro card holder. Take your physique to the next level.",
        "online_rate": 3500,
        "in_person_rate": 6000,
        "avatar_url": "https://images.unsplash.com/photo-1641134148191-f90cd3dede13?crop=entropy&cs=srgb&fm=jpg&ixid=M3w3NTY2Nzd8MHwxfHNlYXJjaHwyfHxmaXRuZXNzJTIwdHJhaW5lciUyMHBvcnRyYWl0JTIwZ3ltfGVufDB8fHx8MTc3NzU4MDY5OXww&ixlib=rb-4.1.0&q=85",
        "featured": True,
        "rating": 5.0,
        "reviews_count": 89,
        "certifications": ["IFBB Pro", "ISSA Nutrition"],
        "gym_affiliation": "Core Fitness Clifton",
        "phone": "+923337654321",
        "whatsapp": "+923337654321",
    },
    {
        "name": "Sara Khan",
        "city": "Lahore",
        "specializations": ["Yoga", "Mobility", "Rehab"],
        "years_experience": 6,
        "bio": "RYT-500 yoga teacher and movement specialist. Fix pain, build flexibility.",
        "online_rate": 1800,
        "in_person_rate": 3500,
        "avatar_url": "https://images.unsplash.com/photo-1518310383802-640c2de311b2?w=400",
        "featured": False,
        "rating": 4.7,
        "reviews_count": 31,
        "certifications": ["RYT-500", "FRC Mobility"],
        "gym_affiliation": None,
        "phone": "+923451112233",
        "whatsapp": "+923451112233",
    },
    {
        "name": "Omar Farooq",
        "city": "Karachi",
        "specializations": ["Calisthenics", "Athletic Performance"],
        "years_experience": 4,
        "bio": "National-level athlete. Bodyweight mastery + sport-specific programming.",
        "online_rate": 1500,
        "in_person_rate": 3000,
        "avatar_url": "https://images.unsplash.com/photo-1567013127542-490d757e51fc?w=400",
        "featured": False,
        "rating": 4.6,
        "reviews_count": 18,
        "certifications": ["CF-L1", "Level 1 Athletics Coach"],
        "gym_affiliation": "Street Beast PECHS",
        "phone": "+923099876543",
        "whatsapp": "+923099876543",
    },
    {
        "name": "Ayesha Malik",
        "city": "Lahore",
        "specializations": ["Pilates", "Posture Correction"],
        "years_experience": 8,
        "bio": "Reformer & mat Pilates instructor with desk-worker rehab focus.",
        "online_rate": 2200,
        "in_person_rate": 5000,
        "avatar_url": "https://images.unsplash.com/photo-1594381898411-846e7d193883?w=400",
        "featured": False,
        "rating": 4.8,
        "reviews_count": 27,
        "certifications": ["STOTT Pilates", "NASM-CES"],
        "gym_affiliation": "Body Beat Studio",
        "phone": "+923118765432",
        "whatsapp": "+923118765432",
    },
    {
        "name": "Hassan Sheikh",
        "city": "Karachi",
        "specializations": ["CrossFit", "Olympic Lifting"],
        "years_experience": 6,
        "bio": "CrossFit coach turned Olympic weightlifting specialist.",
        "online_rate": 2800,
        "in_person_rate": 5500,
        "avatar_url": "https://images.unsplash.com/photo-1583454110551-21f2fa2afe61?w=400",
        "featured": False,
        "rating": 4.5,
        "reviews_count": 22,
        "certifications": ["CF-L2", "USAW-L1"],
        "gym_affiliation": "Reebok CrossFit Karachi",
        "phone": "+923212345432",
        "whatsapp": "+923212345432",
    },
    {
        "name": "Zainab Iqbal",
        "city": "Lahore",
        "specializations": ["Fat Loss", "Nutrition Coaching"],
        "years_experience": 3,
        "bio": "Online coach — 90-day transformation programs with weekly check-ins.",
        "online_rate": 1200,
        "in_person_rate": 2500,
        "avatar_url": "https://images.unsplash.com/photo-1548690312-e3b507d8c110?w=400",
        "featured": False,
        "rating": 4.4,
        "reviews_count": 12,
        "certifications": ["ISSA-CPT"],
        "gym_affiliation": None,
        "phone": "+923009988776",
        "whatsapp": "+923009988776",
    },
    {
        "name": "Usman Javed",
        "city": "Karachi",
        "specializations": ["Boxing", "Conditioning"],
        "years_experience": 9,
        "bio": "Amateur national boxer. Fight-ready conditioning + stand-up skills.",
        "online_rate": 2000,
        "in_person_rate": 4500,
        "avatar_url": "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?w=400",
        "featured": False,
        "rating": 4.7,
        "reviews_count": 35,
        "certifications": ["Boxing Coach L2"],
        "gym_affiliation": "Knockout Gym DHA",
        "phone": "+923331122334",
        "whatsapp": "+923331122334",
    },
    {
        "name": "Fatima Noor",
        "city": "Lahore",
        "specializations": ["Pre/Post Natal", "Functional Training"],
        "years_experience": 5,
        "bio": "Safe training for mothers — pre/post natal specialist and functional coach.",
        "online_rate": 1800,
        "in_person_rate": 3800,
        "avatar_url": "https://images.unsplash.com/photo-1609899537878-88d5ba429bdf?w=400",
        "featured": False,
        "rating": 4.9,
        "reviews_count": 40,
        "certifications": ["Pre/Post Natal Specialist", "FMS L2"],
        "gym_affiliation": "Studio X DHA Lahore",
        "phone": "+923225544332",
        "whatsapp": "+923225544332",
    },
]


async def _seed_sample_trainers():
    for t in SAMPLE_TRAINERS:
        email = t["name"].lower().replace(" ", ".") + "@athlen.pk"
        existing = await db.users.find_one({"email": email})
        if existing:
            continue
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        now = datetime.now(timezone.utc)
        await db.users.insert_one(
            {
                "user_id": user_id,
                "email": email,
                "password_hash": hash_password("Trainer@2026"),
                "name": t["name"],
                "role": "trainer",
                "avatar_url": t["avatar_url"],
                "created_at": now,
                "subscription_tier": "pro" if t.get("featured") else "free",
            }
        )
        profile = TrainerProfile(user_id=user_id, name=t["name"]).model_dump()
        profile.update(t)
        profile["country"] = "Pakistan"
        profile["available"] = True
        profile["subscription_tier"] = "pro" if t.get("featured") else "free"
        await db.trainers.insert_one(profile)
    logger.info("Sample trainers seed complete")


async def _seed_admin():
    email = os.environ["ADMIN_EMAIL"].lower()
    password = os.environ["ADMIN_PASSWORD"]
    existing = await db.users.find_one({"email": email})
    if not existing:
        await db.users.insert_one(
            {
                "user_id": f"user_{uuid.uuid4().hex[:12]}",
                "email": email,
                "password_hash": hash_password(password),
                "name": "Athlen Admin",
                "role": "admin",
                "avatar_url": None,
                "email_verified": True,
                "created_at": datetime.now(timezone.utc),
            }
        )
    elif not verify_password(password, existing["password_hash"]):
        await db.users.update_one({"email": email}, {"$set": {"password_hash": hash_password(password), "email_verified": True}})
    # Mark all legacy users (no field) as verified so seed trainers and existing accounts keep working
    await db.users.update_many({"email_verified": {"$exists": False}}, {"$set": {"email_verified": True}})


# -----------------------------
# Admin dashboard stats
# -----------------------------
@api.get("/admin/stats")
async def admin_stats(user=Depends(get_current_user)):
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Admin only")
    total_trainers = await db.users.count_documents({"role": "trainer"})
    total_clients = await db.users.count_documents({"role": "client"})
    total_admins = await db.users.count_documents({"role": "admin"})
    total_bookings = await db.bookings.count_documents({})
    pending = await db.bookings.count_documents({"status": "pending"})
    accepted = await db.bookings.count_documents({"status": "accepted"})
    completed = await db.bookings.count_documents({"status": "completed"})
    rejected = await db.bookings.count_documents({"status": "rejected"})
    cancelled = await db.bookings.count_documents({"status": "cancelled"})
    # trainers who have ever received a booking
    booked_trainer_ids = await db.bookings.distinct("trainer_id")
    booked_trainers = len(booked_trainer_ids)
    idle_trainers = max(total_trainers - booked_trainers, 0)
    # clients who have ever made a booking
    booking_client_ids = await db.bookings.distinct("client_id")
    active_clients = len(booking_client_ids)
    idle_clients = max(total_clients - active_clients, 0)
    total_revenue = await db.bookings.aggregate([
        {"$match": {"status": "completed"}},
        {"$group": {"_id": None, "total": {"$sum": "$rate"}}},
    ]).to_list(1)
    return {
        "totals": {
            "trainers": total_trainers,
            "clients": total_clients,
            "admins": total_admins,
            "bookings": total_bookings,
            "revenue_pkr": (total_revenue[0]["total"] if total_revenue else 0),
        },
        "bookings_by_status": {
            "pending": pending, "accepted": accepted, "completed": completed,
            "rejected": rejected, "cancelled": cancelled,
        },
        "trainers": {"booked": booked_trainers, "idle": idle_trainers},
        "clients": {"active": active_clients, "idle": idle_clients},
    }


@api.get("/admin/idle-trainers")
async def admin_idle_trainers(user=Depends(get_current_user)):
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Admin only")
    booked = set(await db.bookings.distinct("trainer_id"))
    all_t = await db.trainers.find({}, {"_id": 0, "phone": 0, "whatsapp": 0}).to_list(500)
    return [_trainer_public(t) for t in all_t if t["user_id"] not in booked]


@api.get("/admin/recent-bookings")
async def admin_recent_bookings(user=Depends(get_current_user)):
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Admin only")
    rows = await db.bookings.find({}, {"_id": 0}).sort("created_at", -1).to_list(50)
    return rows


@api.get("/admin/users")
async def admin_list_users(role: Optional[str] = None, user=Depends(get_current_user)):
    """List every user with lifetime earnings/spend so admins can moderate the platform."""
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Admin only")
    q: dict = {}
    if role in ("trainer", "client", "admin"):
        q["role"] = role
    users = await db.users.find(q, {"_id": 0, "password_hash": 0}).sort("created_at", -1).to_list(1000)
    # aggregate earnings for trainers, spend for clients
    trainer_earnings = await db.bookings.aggregate([
        {"$match": {"status": "completed"}},
        {"$group": {
            "_id": "$trainer_id",
            "gross": {"$sum": "$rate"},
            "sessions": {"$sum": 1},
        }},
    ]).to_list(1000)
    earn_map = {e["_id"]: e for e in trainer_earnings}
    client_spend = await db.bookings.aggregate([
        {"$match": {"status": {"$in": ["paid", "completed"]}}},
        {"$group": {
            "_id": "$client_id",
            "spent": {"$sum": "$rate"},
            "sessions": {"$sum": 1},
        }},
    ]).to_list(1000)
    spend_map = {s["_id"]: s for s in client_spend}
    out = []
    for u in users:
        uid = u["user_id"]
        row = {
            "user_id": uid,
            "email": u["email"],
            "name": u["name"],
            "role": u["role"],
            "avatar_url": u.get("avatar_url"),
            "email_verified": u.get("email_verified", True),
            "created_at": u.get("created_at"),
        }
        if u["role"] == "trainer":
            e = earn_map.get(uid)
            gross = int(e["gross"]) if e else 0
            row["completed_sessions"] = int(e["sessions"]) if e else 0
            row["gross_pkr"] = gross
            row["platform_fee_pkr"] = int(round(gross * 0.10))
            row["net_pkr"] = gross - row["platform_fee_pkr"]
        elif u["role"] == "client":
            s = spend_map.get(uid)
            row["paid_sessions"] = int(s["sessions"]) if s else 0
            row["spent_pkr"] = int(s["spent"]) if s else 0
        out.append(row)
    return out


@api.delete("/admin/users/{user_id}")
async def admin_delete_user(user_id: str, user=Depends(get_current_user)):
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Admin only")
    target = await db.users.find_one({"user_id": user_id})
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    if target["role"] == "admin":
        raise HTTPException(status_code=400, detail="Cannot delete an admin account")
    # cascade: remove trainer profile, bookings, threads/messages, posts, comments, favorites, reviews
    await db.trainers.delete_many({"user_id": user_id})
    await db.bookings.delete_many({"$or": [{"client_id": user_id}, {"trainer_id": user_id}]})
    thread_ids = [t["thread_id"] async for t in db.threads.find({"participants": user_id}, {"thread_id": 1})]
    if thread_ids:
        await db.messages.delete_many({"thread_id": {"$in": thread_ids}})
        await db.threads.delete_many({"thread_id": {"$in": thread_ids}})
    await db.posts.delete_many({"user_id": user_id})
    # remove this user's comments from any remaining posts
    await db.posts.update_many({}, {"$pull": {"comments": {"user_id": user_id}}})
    await db.favorites.delete_many({"$or": [{"user_id": user_id}, {"trainer_id": user_id}]})
    await db.reviews.delete_many({"$or": [{"client_id": user_id}, {"trainer_id": user_id}]})
    await db.users.delete_one({"user_id": user_id})
    await db.events.update_many({"attendees": user_id}, {"$pull": {"attendees": user_id}})
    await db.rule_acceptances.delete_many({"user_id": user_id})
    return {"deleted": True, "user_id": user_id}


@api.delete("/admin/posts/{post_id}")
async def admin_delete_post(post_id: str, user=Depends(get_current_user)):
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Admin only")
    res = await db.posts.delete_one({"post_id": post_id})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Post not found")
    return {"deleted": True}


@api.post("/admin/users/{user_id}/verify")
async def admin_verify_user(user_id: str, user=Depends(get_current_user)):
    """Force-verify a user's email — bypasses the email code (useful for support)."""
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Admin only")
    target = await db.users.find_one({"user_id": user_id})
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    await db.users.update_one({"user_id": user_id}, {"$set": {"email_verified": True}})
    return {"verified": True}


@api.post("/admin/users/{user_id}/unlock")
async def admin_unlock_user(user_id: str, user=Depends(get_current_user)):
    """Clear login attempt lock for a user (admin override)."""
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Admin only")
    target = await db.users.find_one({"user_id": user_id})
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    await db.login_attempts.delete_one({"email": target["email"]})
    return {"unlocked": True}


# -----------------------------
# Community Posts
# -----------------------------
class PostIn(BaseModel):
    text: str
    image_url: Optional[str] = None


class CommentIn(BaseModel):
    text: str


class CommentOut(BaseModel):
    comment_id: str
    user_id: str
    user_name: str
    text: str
    created_at: datetime


class PostOut(BaseModel):
    post_id: str
    user_id: str
    user_name: str
    user_avatar: Optional[str] = None
    user_role: str
    text: str
    image_url: Optional[str] = None
    likes_count: int
    liked_by_me: bool
    comments_count: int
    comments: List[CommentOut] = []
    created_at: datetime


def _post_to_out(p: dict, my_id: Optional[str]) -> PostOut:
    likes = p.get("likes", []) or []
    comments = p.get("comments", []) or []
    return PostOut(
        post_id=p["post_id"],
        user_id=p["user_id"],
        user_name=p["user_name"],
        user_avatar=p.get("user_avatar"),
        user_role=p.get("user_role", "client"),
        text=p["text"],
        image_url=p.get("image_url"),
        likes_count=len(likes),
        liked_by_me=(my_id in likes) if my_id else False,
        comments_count=len(comments),
        comments=[CommentOut(**c) for c in comments],
        created_at=p["created_at"],
    )


@api.get("/posts", response_model=List[PostOut])
async def list_posts(request: Request):
    rows = await db.posts.find({}, {"_id": 0}).sort("created_at", -1).to_list(200)
    my_id = None
    auth = request.headers.get("Authorization", "")
    if auth.startswith("Bearer "):
        try:
            my_id = jwt.decode(auth[7:], jwt_secret(), algorithms=[JWT_ALGO])["sub"]
        except jwt.PyJWTError:
            pass
    return [_post_to_out(p, my_id) for p in rows]


@api.post("/posts", response_model=PostOut)
async def create_post(body: PostIn, user=Depends(get_current_user)):
    if not body.text.strip():
        raise HTTPException(status_code=400, detail="Post text required")
    await require_verified(user)
    if contains_profanity(body.text):
        raise HTTPException(status_code=400, detail="Post contains inappropriate language.")
    post = {
        "post_id": f"post_{uuid.uuid4().hex[:12]}",
        "user_id": user["user_id"],
        "user_name": "ATHLEN" if user["role"] == "admin" else user["name"],
        "user_avatar": user.get("avatar_url"),
        "user_role": user["role"],
        "text": body.text.strip(),
        "image_url": body.image_url,
        "likes": [],
        "comments": [],
        "created_at": datetime.now(timezone.utc),
    }
    await db.posts.insert_one(post)
    post.pop("_id", None)
    return _post_to_out(post, user["user_id"])


@api.post("/posts/{post_id}/like")
async def toggle_like(post_id: str, user=Depends(get_current_user)):
    p = await db.posts.find_one({"post_id": post_id})
    if not p:
        raise HTTPException(status_code=404, detail="Post not found")
    likes = p.get("likes", []) or []
    if user["user_id"] in likes:
        await db.posts.update_one({"post_id": post_id}, {"$pull": {"likes": user["user_id"]}})
        return {"liked": False}
    await db.posts.update_one({"post_id": post_id}, {"$addToSet": {"likes": user["user_id"]}})
    return {"liked": True}


@api.post("/posts/{post_id}/comments", response_model=CommentOut)
async def add_comment(post_id: str, body: CommentIn, user=Depends(get_current_user)):
    if not body.text.strip():
        raise HTTPException(status_code=400, detail="Comment text required")
    await require_verified(user)
    if contains_profanity(body.text):
        raise HTTPException(status_code=400, detail="Comment contains inappropriate language.")
    p = await db.posts.find_one({"post_id": post_id})
    if not p:
        raise HTTPException(status_code=404, detail="Post not found")
    c = {
        "comment_id": f"cm_{uuid.uuid4().hex[:10]}",
        "user_id": user["user_id"],
        "user_name": "ATHLEN" if user["role"] == "admin" else user["name"],
        "text": body.text.strip(),
        "created_at": datetime.now(timezone.utc),
    }
    await db.posts.update_one({"post_id": post_id}, {"$push": {"comments": c}})
    return CommentOut(**c)


# -----------------------------
# Events
# -----------------------------
api.include_router(build_event_router(db, get_current_user))
api.include_router(build_package_router(db, get_current_user, require_verified))


async def _seed_sample_posts():
    if await db.posts.count_documents({}) > 0:
        return
    trainers = await db.users.find({"role": "trainer"}, {"_id": 0}).to_list(50)
    if not trainers:
        return
    samples = [
        ("Just hit a 180kg deadlift PR with my Karachi client today 🔥 consistency wins.", None),
        ("Pre/Post natal women — DM me, taking 3 new slots this month.", None),
        ("Reminder: protein at every meal, sleep 7+ hours, walk 8k steps. The basics work.", None),
        ("Anyone else doing the Lahore half-marathon in October? Need a training buddy 🏃‍♂️", None),
        ("Quick form fix → push your knees OUT on squats. Saves your knees, fires your glutes.", None),
    ]
    now = datetime.now(timezone.utc)
    for i, (text, img) in enumerate(samples):
        t = trainers[i % len(trainers)]
        await db.posts.insert_one(
            {
                "post_id": f"post_{uuid.uuid4().hex[:12]}",
                "user_id": t["user_id"],
                "user_name": t["name"],
                "user_avatar": t.get("avatar_url"),
                "user_role": t["role"],
                "text": text,
                "image_url": img,
                "likes": [],
                "comments": [],
                "created_at": now - timedelta(hours=i * 6),
            }
        )
    logger.info("Sample posts seed complete")


async def _migrate_athlo_to_athlen():
    """One-time rename of legacy @athlo.pk emails to @athlen.pk."""
    cursor = db.users.find({"email": {"$regex": "@athlo\\.pk$"}}, {"_id": 0, "user_id": 1, "email": 1})
    renamed = 0
    async for u in cursor:
        new_email = u["email"].replace("@athlo.pk", "@athlen.pk")
        # Skip if target already exists
        existing = await db.users.find_one({"email": new_email})
        if existing and existing["user_id"] != u["user_id"]:
            continue
        await db.users.update_one({"user_id": u["user_id"]}, {"$set": {"email": new_email}})
        renamed += 1
    if renamed:
        logger.info(f"Renamed {renamed} legacy @athlo.pk emails to @athlen.pk")
    # Delete any remaining duplicate legacy rows (where target already existed)
    leftover = await db.users.delete_many({"email": {"$regex": "@athlo\\.pk$"}})
    if leftover.deleted_count:
        logger.info(f"Removed {leftover.deleted_count} leftover @athlo.pk duplicates")


# -----------------------------
# Comment edit / delete
# -----------------------------
@api.patch("/posts/{post_id}/comments/{comment_id}", response_model=CommentOut)
async def edit_comment(post_id: str, comment_id: str, body: CommentIn, user=Depends(get_current_user)):
    if not body.text.strip():
        raise HTTPException(status_code=400, detail="Comment text required")
    await require_verified(user)
    if contains_profanity(body.text):
        raise HTTPException(status_code=400, detail="Comment contains inappropriate language.")
    p = await db.posts.find_one({"post_id": post_id})
    if not p:
        raise HTTPException(status_code=404, detail="Post not found")
    comments = p.get("comments", []) or []
    target = next((c for c in comments if c["comment_id"] == comment_id), None)
    if not target:
        raise HTTPException(status_code=404, detail="Comment not found")
    if target["user_id"] != user["user_id"]:
        raise HTTPException(status_code=403, detail="You can only edit your own comments")
    await db.posts.update_one(
        {"post_id": post_id, "comments.comment_id": comment_id},
        {"$set": {"comments.$.text": body.text.strip()}},
    )
    target["text"] = body.text.strip()
    return CommentOut(**target)


@api.delete("/posts/{post_id}/comments/{comment_id}")
async def delete_comment(post_id: str, comment_id: str, user=Depends(get_current_user)):
    p = await db.posts.find_one({"post_id": post_id})
    if not p:
        raise HTTPException(status_code=404, detail="Post not found")
    target = next((c for c in (p.get("comments") or []) if c["comment_id"] == comment_id), None)
    if not target:
        raise HTTPException(status_code=404, detail="Comment not found")
    if target["user_id"] != user["user_id"] and user["role"] != "admin":
        raise HTTPException(status_code=403, detail="You can only delete your own comments")
    await db.posts.update_one({"post_id": post_id}, {"$pull": {"comments": {"comment_id": comment_id}}})
    return {"deleted": True}


@app.on_event("startup")
async def startup():
    await db.users.create_index("email", unique=True)
    await db.users.create_index("user_id", unique=True)
    await db.trainers.create_index("user_id", unique=True)
    await db.bookings.create_index("booking_id", unique=True)
    await db.bookings.create_index("client_id")
    await db.bookings.create_index("trainer_id")
    await db.bookings.create_index([("trainer_id", 1), ("scheduled_at", 1)])
    await db.package_offers.create_index("offer_id", unique=True)
    await db.package_bookings.create_index("package_booking_id", unique=True)
    await db.package_bookings.create_index([("client_id", 1), ("request_id", 1)], unique=True)
    await db.schedule_locks.create_index("expires_at", expireAfterSeconds=0)
    abandoned = await db.package_bookings.find({"status": "creating", "created_at": {"$lt": datetime.now(timezone.utc) - timedelta(minutes=10)}}, {"_id": 0, "package_booking_id": 1}).to_list(1000)
    if abandoned:
        ids = [row["package_booking_id"] for row in abandoned]
        await db.bookings.delete_many({"package_booking_id": {"$in": ids}})
        await db.package_bookings.delete_many({"package_booking_id": {"$in": ids}})
    await db.threads.create_index("thread_id", unique=True)
    await db.messages.create_index("thread_id")
    await db.reviews.create_index("review_id", unique=True)
    await db.favorites.create_index([("user_id", 1), ("trainer_id", 1)], unique=True)
    await db.posts.create_index("post_id", unique=True)
    await db.events.create_index("event_id", unique=True)
    await db.rule_acceptances.create_index([("user_id", 1), ("version", 1)], unique=True)
    await db.login_attempts.create_index("email", unique=True)
    await db.email_verifications.create_index("email", unique=True)
    await _migrate_athlo_to_athlen()
    await _seed_admin()
    await _seed_sample_trainers()
    await seed_launch_event(db)
    await _seed_sample_posts()


@app.on_event("shutdown")
async def shutdown():
    client.close()


app.include_router(api)
