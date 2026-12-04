"""Tests for Community Posts + Events + regression on trainers/auth.

Endpoints under test:
- GET /api/posts              (public)
- POST /api/posts             (auth)
- POST /api/posts/{id}/like   (auth)
- POST /api/posts/{id}/comments (auth)
- GET /api/events             (public, anonymous + with token)
- POST /api/events/{id}/rsvp  (auth)

Plus regression: GET /api/trainers, POST /api/auth/login, GET /api/auth/me.
"""
import os
import uuid
import requests
import pytest

BASE_URL = "https://trainer-connect-87.preview.emergentagent.com"
API = f"{BASE_URL}/api"

SEEDED_TRAINER_EMAIL = "ali.raza@athlo.pk"
SEEDED_TRAINER_PASSWORD = "Trainer@2026"
EVENT_ID = "evt_launch_2026"


# --- shared fixtures -------------------------------------------------------
@pytest.fixture(scope="module")
def trainer_token():
    r = requests.post(
        f"{API}/auth/login",
        json={"email": SEEDED_TRAINER_EMAIL, "password": SEEDED_TRAINER_PASSWORD},
        timeout=15,
    )
    assert r.status_code == 200, f"trainer login failed: {r.status_code} {r.text}"
    return r.json()["token"]


@pytest.fixture(scope="module")
def client_token():
    # Register a fresh client so we have an isolated user for like/rsvp toggles
    email = f"test.client.{uuid.uuid4().hex[:8]}@athlo.pk"
    r = requests.post(
        f"{API}/auth/register",
        json={"email": email, "password": "Client@2026", "name": "Test Client", "role": "client"},
        timeout=15,
    )
    assert r.status_code == 200, f"client register failed: {r.status_code} {r.text}"
    return r.json()["token"]


def _hdr(tok):
    return {"Authorization": f"Bearer {tok}", "Content-Type": "application/json"}


# --- Regression ------------------------------------------------------------
class TestRegression:
    def test_trainers_list_returns_10(self):
        r = requests.get(f"{API}/trainers", timeout=15)
        assert r.status_code == 200
        data = r.json()
        assert isinstance(data, list)
        assert len(data) >= 10, f"expected >=10 trainers, got {len(data)}"
        # validate shape
        t = data[0]
        for k in ("user_id", "name", "city", "specializations", "online_rate", "in_person_rate", "rating"):
            assert k in t, f"missing {k} on trainer"

    def test_login_seeded_trainer(self):
        r = requests.post(
            f"{API}/auth/login",
            json={"email": SEEDED_TRAINER_EMAIL, "password": SEEDED_TRAINER_PASSWORD},
            timeout=15,
        )
        assert r.status_code == 200
        body = r.json()
        assert "token" in body and body["token"]
        assert body["user"]["email"] == SEEDED_TRAINER_EMAIL
        assert body["user"]["role"] == "trainer"

    def test_auth_me_with_bearer(self, trainer_token):
        r = requests.get(f"{API}/auth/me", headers=_hdr(trainer_token), timeout=15)
        assert r.status_code == 200
        u = r.json()
        assert u["email"] == SEEDED_TRAINER_EMAIL
        assert u["role"] == "trainer"


# --- Posts -----------------------------------------------------------------
class TestPosts:
    def test_list_posts_public_returns_at_least_5(self):
        r = requests.get(f"{API}/posts", timeout=15)
        assert r.status_code == 200
        posts = r.json()
        assert isinstance(posts, list)
        assert len(posts) >= 5, f"expected >=5 seeded posts, got {len(posts)}"
        p = posts[0]
        for k in ("post_id", "user_id", "user_name", "text", "likes_count", "liked_by_me", "comments_count"):
            assert k in p
        # Anonymous viewer: liked_by_me should always be False
        assert all(p["liked_by_me"] is False for p in posts)

    def test_create_post_requires_auth(self):
        r = requests.post(f"{API}/posts", json={"text": "no auth attempt"}, timeout=15)
        assert r.status_code == 401, f"expected 401 got {r.status_code} {r.text}"

    def test_create_post_empty_text_rejected(self, client_token):
        r = requests.post(
            f"{API}/posts", json={"text": "   "}, headers=_hdr(client_token), timeout=15
        )
        assert r.status_code == 400, f"expected 400 got {r.status_code} {r.text}"

    def test_create_post_success(self, client_token):
        text = f"TEST post {uuid.uuid4().hex[:6]}"
        r = requests.post(
            f"{API}/posts", json={"text": text}, headers=_hdr(client_token), timeout=15
        )
        assert r.status_code == 200, r.text
        p = r.json()
        assert p["text"] == text
        assert p["likes_count"] == 0
        assert p["liked_by_me"] is False
        assert p["comments_count"] == 0
        # verify via GET listing
        listing = requests.get(f"{API}/posts", timeout=15).json()
        assert any(x["post_id"] == p["post_id"] for x in listing)

    def test_like_toggle_and_liked_by_me_reflected(self, client_token):
        # pick first seeded post
        posts = requests.get(f"{API}/posts", timeout=15).json()
        target = posts[0]
        post_id = target["post_id"]
        initial_likes = target["likes_count"]

        # like
        r = requests.post(
            f"{API}/posts/{post_id}/like", headers=_hdr(client_token), timeout=15
        )
        assert r.status_code == 200, r.text
        assert r.json() == {"liked": True}

        # GET with auth -> liked_by_me True, likes_count +1
        listing = requests.get(f"{API}/posts", headers=_hdr(client_token), timeout=15).json()
        after = next(x for x in listing if x["post_id"] == post_id)
        assert after["liked_by_me"] is True
        assert after["likes_count"] == initial_likes + 1

        # toggle off
        r = requests.post(
            f"{API}/posts/{post_id}/like", headers=_hdr(client_token), timeout=15
        )
        assert r.status_code == 200
        assert r.json() == {"liked": False}
        listing = requests.get(f"{API}/posts", headers=_hdr(client_token), timeout=15).json()
        after = next(x for x in listing if x["post_id"] == post_id)
        assert after["liked_by_me"] is False
        assert after["likes_count"] == initial_likes

    def test_add_comment(self, client_token):
        posts = requests.get(f"{API}/posts", timeout=15).json()
        post_id = posts[0]["post_id"]
        comment_text = f"TEST comment {uuid.uuid4().hex[:6]}"
        r = requests.post(
            f"{API}/posts/{post_id}/comments",
            json={"text": comment_text},
            headers=_hdr(client_token),
            timeout=15,
        )
        assert r.status_code == 200, r.text
        c = r.json()
        assert c["text"] == comment_text
        assert "comment_id" in c
        # Verify it shows up
        listing = requests.get(f"{API}/posts", timeout=15).json()
        target = next(x for x in listing if x["post_id"] == post_id)
        assert any(cm["comment_id"] == c["comment_id"] for cm in target["comments"])
        assert target["comments_count"] >= 1

    def test_comment_requires_auth(self):
        posts = requests.get(f"{API}/posts", timeout=15).json()
        post_id = posts[0]["post_id"]
        r = requests.post(f"{API}/posts/{post_id}/comments", json={"text": "x"}, timeout=15)
        assert r.status_code == 401

    def test_like_nonexistent_post_404(self, client_token):
        r = requests.post(
            f"{API}/posts/post_doesnotexist/like", headers=_hdr(client_token), timeout=15
        )
        assert r.status_code == 404


# --- Events ----------------------------------------------------------------
class TestEvents:
    def test_list_events_returns_launch_event(self):
        r = requests.get(f"{API}/events", timeout=15)
        assert r.status_code == 200
        events = r.json()
        assert isinstance(events, list)
        assert len(events) >= 1
        launch = next((e for e in events if e["event_id"] == EVENT_ID), None)
        assert launch is not None, f"seed event {EVENT_ID} not found"
        assert "Athlen Launch Party" in launch["title"]
        # Anonymous viewer -> going False
        assert launch["going"] is False

    def test_rsvp_toggle_and_attendees_count(self, client_token):
        # Initial
        events = requests.get(f"{API}/events", headers=_hdr(client_token), timeout=15).json()
        launch = next(e for e in events if e["event_id"] == EVENT_ID)
        initial_going = launch["going"]
        initial_count = launch["attendees_count"]

        # Toggle once -> opposite state
        r = requests.post(
            f"{API}/events/{EVENT_ID}/rsvp", headers=_hdr(client_token), timeout=15
        )
        assert r.status_code == 200, r.text
        toggled = r.json()["going"]
        assert toggled is (not initial_going)

        events = requests.get(f"{API}/events", headers=_hdr(client_token), timeout=15).json()
        launch = next(e for e in events if e["event_id"] == EVENT_ID)
        assert launch["going"] is toggled
        expected_count = initial_count + (1 if toggled else -1)
        assert launch["attendees_count"] == expected_count, (
            f"attendees_count mismatch: got {launch['attendees_count']} expected {expected_count}"
        )

        # Toggle back to original
        r = requests.post(
            f"{API}/events/{EVENT_ID}/rsvp", headers=_hdr(client_token), timeout=15
        )
        assert r.status_code == 200
        assert r.json()["going"] is initial_going

        events = requests.get(f"{API}/events", headers=_hdr(client_token), timeout=15).json()
        launch = next(e for e in events if e["event_id"] == EVENT_ID)
        assert launch["attendees_count"] == initial_count

    def test_rsvp_requires_auth(self):
        r = requests.post(f"{API}/events/{EVENT_ID}/rsvp", timeout=15)
        assert r.status_code == 401

    def test_rsvp_unknown_event_404(self, client_token):
        r = requests.post(
            f"{API}/events/evt_unknown/rsvp", headers=_hdr(client_token), timeout=15
        )
        assert r.status_code == 404
