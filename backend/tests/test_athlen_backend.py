"""
Comprehensive backend tests for Athlen / Athlo API.
Covers: health, auth, trainers (list/filter/detail), bookings (CRUD + quota + RBAC),
messaging threads, reviews, favorites, subscription upgrade, trainer stats, trainer
upsert, and contact gating logic.
"""
import time
import uuid
import requests
import pytest
from datetime import datetime, timezone, timedelta

BASE_URL = "https://trainer-connect-87.preview.emergentagent.com"
API = f"{BASE_URL}/api"

ADMIN_EMAIL = "admin@athlo.pk"
ADMIN_PASSWORD = "Athlo@2026"

TRAINER1_EMAIL = "ali.raza@athlo.pk"     # featured Karachi
TRAINER2_EMAIL = "hina.tariq@athlo.pk"   # featured Lahore
TRAINER_PASSWORD = "Trainer@2026"


def _h(token=None):
    h = {"Content-Type": "application/json"}
    if token:
        h["Authorization"] = f"Bearer {token}"
    return h


# Generate unique client emails per session
_uniq = uuid.uuid4().hex[:8]
CLIENT_EMAIL = f"test.client.{_uniq}@athlo.pk"
CLIENT_PASSWORD = "Client@2026"
CLIENT2_EMAIL = f"test.client2.{_uniq}@athlo.pk"


# ---------- Module-scope shared state via fixtures ----------
@pytest.fixture(scope="module")
def trainer1_token():
    r = requests.post(f"{API}/auth/login", json={"email": TRAINER1_EMAIL, "password": TRAINER_PASSWORD})
    assert r.status_code == 200, r.text
    return r.json()["token"]


@pytest.fixture(scope="module")
def trainer1_id(trainer1_token):
    r = requests.get(f"{API}/auth/me", headers=_h(trainer1_token))
    return r.json()["user_id"]


@pytest.fixture(scope="module")
def trainer2_token():
    r = requests.post(f"{API}/auth/login", json={"email": TRAINER2_EMAIL, "password": TRAINER_PASSWORD})
    assert r.status_code == 200, r.text
    return r.json()["token"]


@pytest.fixture(scope="module")
def trainer2_id(trainer2_token):
    r = requests.get(f"{API}/auth/me", headers=_h(trainer2_token))
    return r.json()["user_id"]


@pytest.fixture(scope="module")
def client_token():
    """Register a fresh test client and return JWT."""
    r = requests.post(f"{API}/auth/register", json={
        "email": CLIENT_EMAIL, "password": CLIENT_PASSWORD,
        "name": "TEST Client", "role": "client"
    })
    assert r.status_code == 200, r.text
    return r.json()["token"]


@pytest.fixture(scope="module")
def client_id(client_token):
    r = requests.get(f"{API}/auth/me", headers=_h(client_token))
    return r.json()["user_id"]


# ============ Health ============
class TestHealth:
    def test_health(self):
        r = requests.get(f"{API}/")
        assert r.status_code == 200
        body = r.json()
        assert body["status"] == "ok"
        assert body["service"] == "athlo-api"


# ============ Auth ============
class TestAuth:
    def test_register_client_and_login(self):
        email = f"test.reg.{uuid.uuid4().hex[:8]}@athlo.pk"
        r = requests.post(f"{API}/auth/register", json={
            "email": email, "password": "Pass@1234",
            "name": "TEST Reg", "role": "client"
        })
        assert r.status_code == 200, r.text
        data = r.json()
        assert "token" in data and "user" in data
        assert data["user"]["email"] == email
        assert data["user"]["role"] == "client"

        # login
        r2 = requests.post(f"{API}/auth/login", json={"email": email, "password": "Pass@1234"})
        assert r2.status_code == 200
        assert r2.json()["user"]["user_id"] == data["user"]["user_id"]

    def test_register_trainer_creates_profile(self):
        email = f"test.trainer.{uuid.uuid4().hex[:8]}@athlo.pk"
        r = requests.post(f"{API}/auth/register", json={
            "email": email, "password": "Pass@1234",
            "name": "TEST Trainer", "role": "trainer"
        })
        assert r.status_code == 200
        tok = r.json()["token"]
        uid = r.json()["user"]["user_id"]
        # confirm trainer profile exists via /trainers/me/profile
        r2 = requests.get(f"{API}/trainers/me/profile", headers=_h(tok))
        assert r2.status_code == 200
        assert r2.json()["user_id"] == uid

    def test_register_duplicate_email_rejected(self):
        email = f"test.dup.{uuid.uuid4().hex[:8]}@athlo.pk"
        body = {"email": email, "password": "Pass@1234", "name": "Dup", "role": "client"}
        r1 = requests.post(f"{API}/auth/register", json=body)
        assert r1.status_code == 200
        r2 = requests.post(f"{API}/auth/register", json=body)
        assert r2.status_code == 400

    def test_register_short_password_rejected(self):
        r = requests.post(f"{API}/auth/register", json={
            "email": f"x{uuid.uuid4().hex[:6]}@athlo.pk", "password": "123",
            "name": "Short", "role": "client"
        })
        assert r.status_code == 422

    def test_login_wrong_password(self):
        r = requests.post(f"{API}/auth/login", json={"email": ADMIN_EMAIL, "password": "wrong"})
        assert r.status_code == 401

    def test_login_unknown_email(self):
        r = requests.post(f"{API}/auth/login", json={"email": "nobody@athlo.pk", "password": "x"})
        assert r.status_code == 401

    def test_me_requires_auth(self):
        r = requests.get(f"{API}/auth/me")
        assert r.status_code == 401

    def test_me_with_token(self, client_token):
        r = requests.get(f"{API}/auth/me", headers=_h(client_token))
        assert r.status_code == 200
        assert r.json()["role"] == "client"


# ============ Trainers ============
class TestTrainers:
    def test_list_returns_10_seeded(self):
        r = requests.get(f"{API}/trainers")
        assert r.status_code == 200
        items = r.json()
        assert len(items) >= 10
        # Featured first
        featured_flags = [t["featured"] for t in items[:3]]
        assert all(featured_flags), f"Expected first 3 trainers featured, got {featured_flags}"
        # Cities Karachi/Lahore
        cities = {t["city"] for t in items}
        assert cities.issubset({"Karachi", "Lahore"}), cities

    def test_filter_city_karachi(self):
        r = requests.get(f"{API}/trainers", params={"city": "Karachi"})
        assert r.status_code == 200
        items = r.json()
        assert len(items) >= 1
        assert all(t["city"] == "Karachi" for t in items)

    def test_filter_city_lahore(self):
        r = requests.get(f"{API}/trainers", params={"city": "Lahore"})
        assert r.status_code == 200
        items = r.json()
        assert all(t["city"] == "Lahore" for t in items)

    def test_filter_online_max_rate(self):
        r = requests.get(f"{API}/trainers", params={"session_type": "online", "max_rate": 2500})
        assert r.status_code == 200
        items = r.json()
        for t in items:
            assert t["online_rate"] <= 2500, t

    def test_filter_specialization_yoga(self):
        r = requests.get(f"{API}/trainers", params={"specialization": "Yoga"})
        assert r.status_code == 200
        items = r.json()
        assert len(items) >= 1
        assert all("Yoga" in t["specializations"] for t in items)

    def test_filter_search_hina(self):
        r = requests.get(f"{API}/trainers", params={"search": "Hina"})
        assert r.status_code == 200
        items = r.json()
        assert len(items) >= 1
        assert any("Hina" in t["name"] for t in items)

    def test_trainer_detail_contact_null_when_anon(self, trainer1_id):
        r = requests.get(f"{API}/trainers/{trainer1_id}")
        assert r.status_code == 200
        assert r.json().get("contact") is None

    def test_trainer_detail_contact_null_no_accepted_booking(self, trainer1_id, client_token):
        r = requests.get(f"{API}/trainers/{trainer1_id}", headers=_h(client_token))
        assert r.status_code == 200
        assert r.json().get("contact") is None

    def test_trainer_detail_404(self):
        r = requests.get(f"{API}/trainers/user_doesnotexist123")
        assert r.status_code == 404

    def test_put_trainer_me_upsert(self, trainer1_token, trainer1_id):
        payload = {"bio": "Updated bio TEST", "city": "Karachi", "online_rate": 2600}
        r = requests.put(f"{API}/trainers/me", headers=_h(trainer1_token), json=payload)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["bio"] == "Updated bio TEST"
        assert body["online_rate"] == 2600
        # Restore original bio to avoid pollution
        requests.put(f"{API}/trainers/me", headers=_h(trainer1_token), json={
            "bio": "NASM certified strength coach helping Karachi clients hit PRs since 2018.",
            "online_rate": 2500
        })

    def test_put_trainer_me_forbidden_for_client(self, client_token):
        r = requests.put(f"{API}/trainers/me", headers=_h(client_token), json={"bio": "x"})
        assert r.status_code == 403


# ============ Bookings ============
class TestBookings:
    @pytest.fixture(scope="class")
    def booking_id(self, client_token, trainer1_id):
        when = (datetime.now(timezone.utc) + timedelta(days=3)).isoformat()
        r = requests.post(f"{API}/bookings", headers=_h(client_token), json={
            "trainer_id": trainer1_id, "session_type": "online",
            "scheduled_at": when, "notes": "TEST booking"
        })
        assert r.status_code == 200, r.text
        return r.json()["booking_id"]

    def test_create_booking_pending(self, booking_id, client_token):
        r = requests.get(f"{API}/bookings", headers=_h(client_token))
        assert r.status_code == 200
        bookings = r.json()
        match = next((b for b in bookings if b["booking_id"] == booking_id), None)
        assert match is not None
        assert match["status"] == "pending"
        assert match["rate"] > 0

    def test_create_booking_forbidden_for_trainer(self, trainer1_token, trainer2_id):
        when = (datetime.now(timezone.utc) + timedelta(days=3)).isoformat()
        r = requests.post(f"{API}/bookings", headers=_h(trainer1_token), json={
            "trainer_id": trainer2_id, "session_type": "online", "scheduled_at": when
        })
        assert r.status_code == 403

    def test_trainer_sees_booking(self, booking_id, trainer1_token):
        r = requests.get(f"{API}/bookings", headers=_h(trainer1_token))
        assert r.status_code == 200
        ids = [b["booking_id"] for b in r.json()]
        assert booking_id in ids

    def test_client_cannot_accept(self, booking_id, client_token):
        r = requests.patch(f"{API}/bookings/{booking_id}",
                           headers=_h(client_token), json={"status": "accepted"})
        assert r.status_code == 403

    def test_trainer_accepts(self, booking_id, trainer1_token):
        r = requests.patch(f"{API}/bookings/{booking_id}",
                           headers=_h(trainer1_token), json={"status": "accepted"})
        assert r.status_code == 200
        assert r.json()["status"] == "accepted"

    def test_contact_unlocked_after_accept(self, trainer1_id, client_token):
        r = requests.get(f"{API}/trainers/{trainer1_id}", headers=_h(client_token))
        assert r.status_code == 200
        c = r.json().get("contact")
        assert c is not None and c.get("phone") and c.get("whatsapp"), c

    def test_trainer_cannot_cancel(self, booking_id, trainer1_token):
        r = requests.patch(f"{API}/bookings/{booking_id}",
                           headers=_h(trainer1_token), json={"status": "cancelled"})
        assert r.status_code == 403

    def test_trainer_completes(self, booking_id, trainer1_token):
        r = requests.patch(f"{API}/bookings/{booking_id}",
                           headers=_h(trainer1_token), json={"status": "completed"})
        assert r.status_code == 200
        assert r.json()["status"] == "completed"

    def test_free_tier_quota_402(self, trainer2_id):
        """Register a fresh client and book 3 times then expect 402."""
        email = f"test.quota.{uuid.uuid4().hex[:8]}@athlo.pk"
        rr = requests.post(f"{API}/auth/register", json={
            "email": email, "password": "Pass@1234",
            "name": "Quota Client", "role": "client"
        })
        tok = rr.json()["token"]
        when = (datetime.now(timezone.utc) + timedelta(days=2)).isoformat()
        for i in range(3):
            r = requests.post(f"{API}/bookings", headers=_h(tok), json={
                "trainer_id": trainer2_id, "session_type": "online",
                "scheduled_at": when, "notes": f"q{i}"
            })
            assert r.status_code == 200, f"booking {i} failed: {r.text}"
        # 4th must be 402
        r = requests.post(f"{API}/bookings", headers=_h(tok), json={
            "trainer_id": trainer2_id, "session_type": "online",
            "scheduled_at": when, "notes": "q4"
        })
        assert r.status_code == 402, r.text


# ============ Reviews ============
class TestReviews:
    @pytest.fixture(scope="class")
    def completed_booking(self, client_token, trainer2_id, trainer2_token):
        # Create + accept + complete a booking with trainer2 so it's reviewable
        when = (datetime.now(timezone.utc) + timedelta(days=4)).isoformat()
        r = requests.post(f"{API}/bookings", headers=_h(client_token), json={
            "trainer_id": trainer2_id, "session_type": "in_person",
            "scheduled_at": when, "notes": "for-review"
        })
        # client may be over quota already from earlier tests — handle 402 gracefully
        if r.status_code == 402:
            pytest.skip("Client quota reached; cannot create reviewable booking")
        assert r.status_code == 200, r.text
        bid = r.json()["booking_id"]
        r2 = requests.patch(f"{API}/bookings/{bid}", headers=_h(trainer2_token),
                            json={"status": "accepted"})
        assert r2.status_code == 200
        r3 = requests.patch(f"{API}/bookings/{bid}", headers=_h(trainer2_token),
                            json={"status": "completed"})
        assert r3.status_code == 200
        return bid

    def test_create_review(self, completed_booking, client_token, trainer2_id):
        r = requests.post(f"{API}/reviews", headers=_h(client_token), json={
            "trainer_id": trainer2_id, "booking_id": completed_booking,
            "rating": 5, "comment": "TEST excellent"
        })
        assert r.status_code == 200, r.text
        assert r.json()["rating"] == 5

    def test_review_rating_validation(self, completed_booking, client_token, trainer2_id):
        r = requests.post(f"{API}/reviews", headers=_h(client_token), json={
            "trainer_id": trainer2_id, "booking_id": completed_booking,
            "rating": 6, "comment": "bad"
        })
        assert r.status_code == 422

    def test_list_reviews_for_trainer(self, trainer2_id):
        r = requests.get(f"{API}/trainers/{trainer2_id}/reviews")
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_review_requires_completed_booking(self, client_token, trainer1_id):
        # try to review a non-existent booking
        r = requests.post(f"{API}/reviews", headers=_h(client_token), json={
            "trainer_id": trainer1_id, "booking_id": "bk_nonexistent",
            "rating": 5, "comment": ""
        })
        assert r.status_code == 404


# ============ Threads / Messages ============
class TestMessaging:
    def test_start_thread_and_send(self, client_token, trainer1_id):
        r = requests.post(f"{API}/threads/start",
                          headers=_h(client_token),
                          params={"other_user_id": trainer1_id})
        assert r.status_code == 200, r.text
        tid = r.json()["thread_id"]
        # send message
        r2 = requests.post(f"{API}/messages", headers=_h(client_token),
                           json={"thread_id": tid, "text": "TEST hello"})
        assert r2.status_code == 200
        assert r2.json()["text"] == "TEST hello"
        # list messages
        r3 = requests.get(f"{API}/threads/{tid}/messages", headers=_h(client_token))
        assert r3.status_code == 200
        texts = [m["text"] for m in r3.json()]
        assert "TEST hello" in texts

    def test_list_threads(self, client_token):
        r = requests.get(f"{API}/threads", headers=_h(client_token))
        assert r.status_code == 200
        assert isinstance(r.json(), list)
        assert len(r.json()) >= 1

    def test_messages_thread_not_found(self, client_token):
        r = requests.get(f"{API}/threads/th_unknown/messages", headers=_h(client_token))
        assert r.status_code == 404


# ============ Favorites ============
class TestFavorites:
    def test_toggle_favorite(self, client_token, trainer1_id):
        r1 = requests.post(f"{API}/favorites/{trainer1_id}", headers=_h(client_token))
        assert r1.status_code == 200
        state1 = r1.json()["favorited"]
        # list contains trainer if favorited
        r2 = requests.get(f"{API}/favorites", headers=_h(client_token))
        assert r2.status_code == 200
        ids = [t["user_id"] for t in r2.json()]
        if state1:
            assert trainer1_id in ids
        # toggle back
        r3 = requests.post(f"{API}/favorites/{trainer1_id}", headers=_h(client_token))
        assert r3.status_code == 200
        assert r3.json()["favorited"] != state1


# ============ Subscription + Trainer stats ============
class TestSubscriptionAndStats:
    def test_upgrade_to_pro(self, client_token):
        r = requests.post(f"{API}/subscription/upgrade",
                          headers=_h(client_token),
                          params={"tier": "pro"})
        assert r.status_code == 200
        assert r.json()["tier"] == "pro"

    def test_trainer_stats(self, trainer1_token):
        r = requests.get(f"{API}/trainer/stats", headers=_h(trainer1_token))
        assert r.status_code == 200
        data = r.json()
        for key in ("pending_requests", "active_clients", "completed_sessions", "total_earnings_pkr"):
            assert key in data
        assert isinstance(data["total_earnings_pkr"], int)

    def test_trainer_stats_403_for_client(self, client_token):
        r = requests.get(f"{API}/trainer/stats", headers=_h(client_token))
        assert r.status_code == 403
