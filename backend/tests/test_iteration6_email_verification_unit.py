"""Iteration 6 isolated unit tests: email provider fault handling + OTP verification security."""

import asyncio
import sys
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException

sys.path.append("/app/backend")

from server import (
    _httpx,
    _send_verification,
    _verification_hash,
    db,
    hash_password,
    send_email,
    verify_email,
    VerifyEmailIn,
)

_LOOP = asyncio.new_event_loop()
asyncio.set_event_loop(_LOOP)


def _arun(coro):
    return _LOOP.run_until_complete(coro)


@pytest.fixture
def unverified_user_doc():
    """Create a disposable unverified client user for OTP unit tests."""
    email = f"delivered+iter6_{uuid.uuid4().hex[:10]}@resend.dev"
    user_id = f"user_test_{uuid.uuid4().hex[:10]}"
    user = {
        "user_id": user_id,
        "email": email,
        "password_hash": hash_password("Client@2026"),
        "name": "TEST Iter6",
        "role": "client",
        "avatar_url": None,
        "email_verified": False,
        "created_at": datetime.now(timezone.utc),
    }
    _arun(db.users.insert_one(user))
    try:
        yield user
    finally:
        _arun(db.email_verifications.delete_many({"email": email}))
        _arun(db.users.delete_one({"user_id": user_id}))


class _FakeAsyncClient429:
    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False

    async def post(self, *args, **kwargs):
        return _httpx.Response(
            status_code=429,
            headers={"Retry-After": "17"},
            request=_httpx.Request("POST", "https://integrations.emergentagent.com/api/v1/email/send"),
            content=b'{"error":"Rate limited"}',
        )


class _FakeAsyncClient502:
    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False

    async def post(self, *args, **kwargs):
        return _httpx.Response(
            status_code=502,
            request=_httpx.Request("POST", "https://integrations.emergentagent.com/api/v1/email/send"),
            text="upstream bad gateway",
        )


def test_send_email_provider_429_maps_to_http_429_with_retry_after(monkeypatch):
    """Provider 429 should surface as truthful HTTP 429 + Retry-After header."""
    monkeypatch.setattr(_httpx, "AsyncClient", lambda timeout=30: _FakeAsyncClient429())

    with pytest.raises(HTTPException) as exc:
        _arun(send_email(to="delivered@resend.dev", subject="test", html="<p>ok</p>"))

    assert exc.value.status_code == 429
    assert (exc.value.headers or {}).get("Retry-After") == "17"
    assert "busy" in exc.value.detail.lower()


def test_send_email_provider_502_maps_to_http_502(monkeypatch):
    """Provider 5xx should remain a truthful backend failure (HTTP 502)."""
    monkeypatch.setattr(_httpx, "AsyncClient", lambda timeout=30: _FakeAsyncClient502())

    with pytest.raises(HTTPException) as exc:
        _arun(send_email(to="delivered@resend.dev", subject="test", html="<p>ok</p>"))

    assert exc.value.status_code == 502
    assert "could not be sent" in exc.value.detail.lower()


def test_send_verification_persists_rate_limited_delivery_status_and_countdown(monkeypatch, unverified_user_doc):
    """On provider 429, resend state should persist as rate_limited with retry timestamp."""
    monkeypatch.setattr(_httpx, "AsyncClient", lambda timeout=30: _FakeAsyncClient429())

    _arun(db.email_verifications.update_one(
        {"email": unverified_user_doc["email"]},
        {
            "$set": {
                "email": unverified_user_doc["email"],
                "requested_at": datetime.now(timezone.utc) - timedelta(minutes=5),
            }
        },
        upsert=True,
    ))

    with pytest.raises(HTTPException) as exc:
        _arun(_send_verification(unverified_user_doc))

    assert exc.value.status_code == 429
    rec = _arun(db.email_verifications.find_one({"email": unverified_user_doc["email"]}, {"_id": 0}))
    assert rec is not None
    assert rec.get("delivery_status") == "rate_limited"
    assert rec.get("provider_retry_at") is not None


def test_verify_email_enforces_wrong_attempt_cap_and_expired_record(unverified_user_doc):
    """Wrong OTP attempts should cap at five and then return expired/too-many response."""
    now = datetime.now(timezone.utc)
    _arun(db.email_verifications.update_one(
        {"email": unverified_user_doc["email"]},
        {
            "$set": {
                "email": unverified_user_doc["email"],
                "code_hash": _verification_hash(unverified_user_doc["user_id"], "112233"),
                "expires_at": now + timedelta(minutes=20),
                "attempts": 0,
                "used": False,
            }
        },
        upsert=True,
    ))

    for _ in range(4):
        with pytest.raises(HTTPException) as wrong_exc:
            _arun(verify_email(VerifyEmailIn(code="000000"), user=unverified_user_doc))
        assert wrong_exc.value.status_code == 400
        assert "attempts remaining" in wrong_exc.value.detail.lower()

    with pytest.raises(HTTPException) as cap_exc:
        _arun(verify_email(VerifyEmailIn(code="000000"), user=unverified_user_doc))
    assert cap_exc.value.status_code == 400
    assert "too many attempts" in cap_exc.value.detail.lower()

    with pytest.raises(HTTPException) as expired_exc:
        _arun(verify_email(VerifyEmailIn(code="000000"), user=unverified_user_doc))
    assert expired_exc.value.status_code == 400
    assert "expired or too many attempts" in expired_exc.value.detail.lower()


def test_verify_email_success_consumes_hash_one_time_only(unverified_user_doc):
    """Valid OTP should verify user, then remove code hash so replay fails."""
    code = "123456"
    _arun(db.users.update_one(
        {"user_id": unverified_user_doc["user_id"]},
        {"$set": {"email_verified": False}},
    ))
    _arun(db.email_verifications.update_one(
        {"email": unverified_user_doc["email"]},
        {
            "$set": {
                "email": unverified_user_doc["email"],
                "code_hash": _verification_hash(unverified_user_doc["user_id"], code),
                "expires_at": datetime.now(timezone.utc) + timedelta(minutes=20),
                "attempts": 0,
                "used": False,
            },
            "$unset": {"code": ""},
        },
        upsert=True,
    ))

    ok = _arun(verify_email(VerifyEmailIn(code=code), user=unverified_user_doc))
    assert ok.get("verified") is True

    rec = _arun(db.email_verifications.find_one({"email": unverified_user_doc["email"]}, {"_id": 0}))
    assert rec is not None
    assert rec.get("used") is True
    assert rec.get("code_hash") in (None, "")

    fresh_user = _arun(db.users.find_one({"user_id": unverified_user_doc["user_id"]}, {"_id": 0, "password_hash": 0}))
    assert fresh_user is not None
    assert fresh_user.get("email_verified") is True
