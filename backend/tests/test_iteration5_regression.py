"""Iteration 5 targeted backend regression: favorites delete, email verification, and unverified gating."""

import asyncio
import os
import uuid
import sys
from datetime import datetime, timedelta, timezone

import pytest
import requests
from dotenv import load_dotenv

sys.path.append("/app/backend")
from server import db, hash_password, _verification_hash, send_email

_LOOP = asyncio.new_event_loop()
asyncio.set_event_loop(_LOOP)


def _arun(coro):
    return _LOOP.run_until_complete(coro)


load_dotenv("/app/frontend/.env")
BASE_URL = (os.environ.get("EXPO_BACKEND_URL") or os.environ.get("EXPO_PUBLIC_BACKEND_URL") or "").rstrip("/")

ADMIN_EMAIL = "admin@athlen.pk"
ADMIN_PASSWORD = "Athlen@2026"
TRAINER_EMAIL = "ali.raza@athlen.pk"
TRAINER_PASSWORD = "Trainer@2026"
CLIENT_EMAIL = "test_ui_fav2_1789899795443_64goag@athlen.pk"
CLIENT_PASSWORD = "Client@2026"


def _hdr(token: str) -> dict:
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


def _login(email: str, password: str) -> dict:
    r = requests.post(f"{BASE_URL}/api/auth/login", json={"email": email, "password": password}, timeout=30)
    assert r.status_code == 200, r.text
    return r.json()


async def _insert_user(*, email: str, name: str, role: str, password: str, email_verified: bool = False) -> dict:
    user_id = f"user_test_{uuid.uuid4().hex[:10]}"
    now = datetime.now(timezone.utc)
    doc = {
        "user_id": user_id,
        "email": email,
        "password_hash": hash_password(password),
        "name": name,
        "role": role,
        "avatar_url": None,
        "email_verified": email_verified,
        "created_at": now,
    }
    await db.users.insert_one(doc)
    return doc


async def _cleanup_user(user_id: str, email: str) -> None:
    await db.email_verifications.delete_many({"email": email})
    await db.users.delete_one({"user_id": user_id})


@pytest.fixture(scope="module")
def base_ready():
    if not BASE_URL:
        pytest.skip("EXPO_BACKEND_URL / EXPO_PUBLIC_BACKEND_URL is missing")


@pytest.fixture(scope="module")
def auth_state(base_ready):
    admin = _login(ADMIN_EMAIL, ADMIN_PASSWORD)
    trainer = _login(TRAINER_EMAIL, TRAINER_PASSWORD)
    client = _login(CLIENT_EMAIL, CLIENT_PASSWORD)
    return {"admin": admin, "trainer": trainer, "client": client}


@pytest.fixture(scope="module")
def unverified_pair(base_ready):
    pw = "Client@2026"
    email_a = f"delivered+otp_a_{uuid.uuid4().hex[:8]}@resend.dev"
    email_b = f"delivered+otp_b_{uuid.uuid4().hex[:8]}@resend.dev"
    user_a = _arun(_insert_user(email=email_a, name="TEST OTP A", role="client", password=pw, email_verified=False))
    user_b = _arun(_insert_user(email=email_b, name="TEST OTP B", role="client", password=pw, email_verified=False))
    try:
        yield {"pw": pw, "user_a": user_a, "user_b": user_b}
    finally:
        _arun(_cleanup_user(user_a["user_id"], user_a["email"]))
        _arun(_cleanup_user(user_b["user_id"], user_b["email"]))


class TestEmailProviderAndVerification:
    """Email provider acceptance + hashed OTP verification behavior."""

    def test_send_email_accepts_delivered_resend_address(self, base_ready):
        email_id = _arun(
            send_email(
                to="delivered@resend.dev",
                subject="Athlen test delivery probe",
                html="<p>Testing provider 202 acceptance.</p>",
            )
        )
        assert isinstance(email_id, str)
        assert len(email_id) > 5

    def test_verify_email_hashed_code_success_and_hash_removed(self, unverified_pair):
        user = unverified_pair["user_a"]
        token = _login(user["email"], unverified_pair["pw"])["token"]
        code = "123456"
        now = datetime.now(timezone.utc)
        _arun(
            db.email_verifications.update_one(
                {"email": user["email"]},
                {
                    "$set": {
                        "email": user["email"],
                        "code_hash": _verification_hash(user["user_id"], code),
                        "expires_at": now + timedelta(minutes=30),
                        "attempts": 0,
                        "used": False,
                        "requested_at": now - timedelta(minutes=2),
                    },
                    "$unset": {"code": ""},
                },
                upsert=True,
            )
        )

        verify = requests.post(f"{BASE_URL}/api/auth/verify-email", headers=_hdr(token), json={"code": code}, timeout=30)
        assert verify.status_code == 200, verify.text
        assert verify.json().get("verified") is True

        me = requests.get(f"{BASE_URL}/api/auth/me", headers=_hdr(token), timeout=30)
        assert me.status_code == 200
        assert me.json()["email_verified"] is True

        rec = _arun(db.email_verifications.find_one({"email": user["email"]}, {"_id": 0}))
        assert rec is not None
        assert rec.get("used") is True
        assert rec.get("code_hash") in (None, "")

    def test_authenticated_user_cannot_verify_other_users_code(self, unverified_pair):
        user_a = unverified_pair["user_a"]
        user_b = unverified_pair["user_b"]
        token_b = _login(user_b["email"], unverified_pair["pw"])["token"]
        code = "654321"
        now = datetime.now(timezone.utc)
        _arun(
            db.email_verifications.update_one(
                {"email": user_a["email"]},
                {
                    "$set": {
                        "email": user_a["email"],
                        "code_hash": _verification_hash(user_a["user_id"], code),
                        "expires_at": now + timedelta(minutes=30),
                        "attempts": 0,
                        "used": False,
                        "requested_at": now - timedelta(minutes=2),
                    },
                },
                upsert=True,
            )
        )

        wrong_identity = requests.post(
            f"{BASE_URL}/api/auth/verify-email",
            headers=_hdr(token_b),
            json={"code": code},
            timeout=30,
        )
        assert wrong_identity.status_code == 400

    def test_resend_verification_cooldown_works(self, unverified_pair):
        token_b = _login(unverified_pair["user_b"]["email"], unverified_pair["pw"])["token"]
        first = requests.post(f"{BASE_URL}/api/auth/resend-verification", headers=_hdr(token_b), timeout=30)
        assert first.status_code == 200, first.text
        second = requests.post(f"{BASE_URL}/api/auth/resend-verification", headers=_hdr(token_b), timeout=30)
        assert second.status_code == 429, second.text


class TestFavoritesDeleteAndVerificationGates:
    """Favorites idempotent delete + unverified block for post/comment/message/booking."""

    @pytest.mark.parametrize("actor", ["admin", "trainer", "client"])
    def test_delete_favorite_idempotent(self, auth_state, actor):
        actor_state = auth_state[actor]
        trainer_id = auth_state["trainer"]["user"]["user_id"]
        token = actor_state["token"]

        add = requests.post(f"{BASE_URL}/api/favorites/{trainer_id}", headers=_hdr(token), timeout=30)
        assert add.status_code == 200, add.text

        d1 = requests.delete(f"{BASE_URL}/api/favorites/{trainer_id}", headers=_hdr(token), timeout=30)
        assert d1.status_code == 200, d1.text
        assert d1.json()["favorited"] is False

        d2 = requests.delete(f"{BASE_URL}/api/favorites/{trainer_id}", headers=_hdr(token), timeout=30)
        assert d2.status_code == 200, d2.text
        assert d2.json()["favorited"] is False

        favs = requests.get(f"{BASE_URL}/api/favorites", headers=_hdr(token), timeout=30)
        assert favs.status_code == 200
        assert all(t["user_id"] != trainer_id for t in favs.json())

    def test_unverified_user_blocked_on_post_comment_message_booking(self, unverified_pair, auth_state):
        user = unverified_pair["user_b"]
        token = _login(user["email"], unverified_pair["pw"])["token"]
        trainer_id = auth_state["trainer"]["user"]["user_id"]

        post = requests.post(f"{BASE_URL}/api/posts", headers=_hdr(token), json={"text": "TEST unverified post"}, timeout=30)
        assert post.status_code == 403, post.text

        trainer_post = requests.post(
            f"{BASE_URL}/api/posts",
            headers=_hdr(auth_state["trainer"]["token"]),
            json={"text": f"TEST trainer post {uuid.uuid4().hex[:6]}"},
            timeout=30,
        )
        assert trainer_post.status_code == 200, trainer_post.text
        post_id = trainer_post.json()["post_id"]
        try:
            comment = requests.post(
                f"{BASE_URL}/api/posts/{post_id}/comments",
                headers=_hdr(token),
                json={"text": "TEST unverified comment"},
                timeout=30,
            )
            assert comment.status_code == 403, comment.text
        finally:
            requests.delete(f"{BASE_URL}/api/admin/posts/{post_id}", headers=_hdr(auth_state["admin"]["token"]), timeout=30)

        thread = requests.post(f"{BASE_URL}/api/threads/start?other_user_id={trainer_id}", headers=_hdr(token), timeout=30)
        assert thread.status_code == 200, thread.text
        msg = requests.post(
            f"{BASE_URL}/api/messages",
            headers=_hdr(token),
            json={"thread_id": thread.json()["thread_id"], "text": "hello coach"},
            timeout=30,
        )
        assert msg.status_code == 403, msg.text

        when = (datetime.now(timezone.utc) + timedelta(days=2)).isoformat()
        booking = requests.post(
            f"{BASE_URL}/api/bookings",
            headers=_hdr(token),
            json={"trainer_id": trainer_id, "session_type": "online", "scheduled_at": when, "notes": "test"},
            timeout=30,
        )
        assert booking.status_code == 403, booking.text
