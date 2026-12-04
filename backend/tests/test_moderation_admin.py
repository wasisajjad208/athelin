"""Tests for moderation batch: profanity, reserved names, admin users list,
admin cascade delete, admin post/comment delete, admin display name, paper-plane
send unrelated (frontend), plus regression on booking flow & phone-share gate.
"""
import os
import uuid
import pytest
import requests
from datetime import datetime, timezone, timedelta

BASE = "https://trainer-connect-87.preview.emergentagent.com"

ADMIN_EMAIL = "admin@athlen.pk"
ADMIN_PASSWORD = "Athlen@2026"
TRAINER_EMAIL = "ali.raza@athlen.pk"
TRAINER_PASSWORD = "Trainer@2026"


def _hdr(token):
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


# ---------- fixtures ----------
@pytest.fixture(scope="module")
def admin_token():
    r = requests.post(f"{BASE}/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    assert r.status_code == 200, r.text
    return r.json()["token"]


@pytest.fixture(scope="module")
def trainer_login():
    r = requests.post(f"{BASE}/api/auth/login", json={"email": TRAINER_EMAIL, "password": TRAINER_PASSWORD})
    assert r.status_code == 200, r.text
    d = r.json()
    return {"token": d["token"], "user_id": d["user"]["user_id"], "name": d["user"]["name"]}


@pytest.fixture(scope="module")
def client_login():
    """Create a fresh client for isolated cascade tests."""
    email = f"test_mod_{uuid.uuid4().hex[:8]}@athlen.pk"
    r = requests.post(f"{BASE}/api/auth/register", json={
        "email": email, "password": "Client@2026",
        "name": f"TEST Mod Client {uuid.uuid4().hex[:4]}", "role": "client",
    })
    assert r.status_code == 200, r.text
    d = r.json()
    return {"token": d["token"], "user_id": d["user"]["user_id"], "email": email}


# ---------- 1. Reserved name & profane name on register ----------
class TestRegisterReserved:
    def test_reserved_athlen(self):
        r = requests.post(f"{BASE}/api/auth/register", json={
            "email": f"x{uuid.uuid4().hex[:6]}@athlen.pk",
            "password": "Test@2026", "name": "ATHLEN", "role": "client",
        })
        assert r.status_code == 400
        assert "reserved" in r.json()["detail"].lower()

    def test_reserved_admin(self):
        r = requests.post(f"{BASE}/api/auth/register", json={
            "email": f"x{uuid.uuid4().hex[:6]}@athlen.pk",
            "password": "Test@2026", "name": "admin", "role": "client",
        })
        assert r.status_code == 400
        assert "reserved" in r.json()["detail"].lower()

    def test_reserved_athlen_team_case_insensitive(self):
        r = requests.post(f"{BASE}/api/auth/register", json={
            "email": f"x{uuid.uuid4().hex[:6]}@athlen.pk",
            "password": "Test@2026", "name": "Athlen Team", "role": "client",
        })
        assert r.status_code == 400

    def test_profane_name(self):
        r = requests.post(f"{BASE}/api/auth/register", json={
            "email": f"x{uuid.uuid4().hex[:6]}@athlen.pk",
            "password": "Test@2026", "name": "fucker guy", "role": "client",
        })
        assert r.status_code == 400
        assert "inappropriate" in r.json()["detail"].lower()

    def test_clean_name_ok(self):
        email = f"clean_{uuid.uuid4().hex[:8]}@athlen.pk"
        r = requests.post(f"{BASE}/api/auth/register", json={
            "email": email, "password": "Test@2026",
            "name": f"TEST Clean {uuid.uuid4().hex[:4]}", "role": "client",
        })
        assert r.status_code == 200, r.text


# ---------- 2. Profanity on posts / comments (with admin display name) ----------
class TestPostsCommentsModeration:
    def test_profane_post_rejected(self, trainer_login):
        r = requests.post(f"{BASE}/api/posts", headers=_hdr(trainer_login["token"]),
                          json={"text": "This session was fucking amazing"})
        assert r.status_code == 400
        assert "inappropriate" in r.json()["detail"].lower()

    def test_profane_post_leetspeak(self, trainer_login):
        r = requests.post(f"{BASE}/api/posts", headers=_hdr(trainer_login["token"]),
                          json={"text": "you are a chutiya bro"})
        assert r.status_code == 400

    def test_clean_post_ok(self, trainer_login):
        r = requests.post(f"{BASE}/api/posts", headers=_hdr(trainer_login["token"]),
                          json={"text": "TEST clean post - moderation module"})
        assert r.status_code == 200
        # cleanup
        pid = r.json()["post_id"]
        requests.delete(f"{BASE}/api/admin/posts/{pid}",
                        headers=_hdr(_admin_tok()))

    def test_admin_post_shows_as_ATHLEN(self, admin_token):
        r = requests.post(f"{BASE}/api/posts", headers=_hdr(admin_token),
                          json={"text": "TEST admin announcement"})
        assert r.status_code == 200
        body = r.json()
        assert body["user_name"] == "ATHLEN"
        assert body["user_role"] == "admin"
        # cleanup
        requests.delete(f"{BASE}/api/admin/posts/{body['post_id']}", headers=_hdr(admin_token))

    def test_profane_comment_rejected(self, admin_token, trainer_login):
        # create a post by admin, comment as trainer with profanity
        p = requests.post(f"{BASE}/api/posts", headers=_hdr(admin_token),
                          json={"text": "TEST post for comment moderation"})
        assert p.status_code == 200
        pid = p.json()["post_id"]
        try:
            r = requests.post(f"{BASE}/api/posts/{pid}/comments",
                              headers=_hdr(trainer_login["token"]),
                              json={"text": "shit take"})
            assert r.status_code == 400
        finally:
            requests.delete(f"{BASE}/api/admin/posts/{pid}", headers=_hdr(admin_token))

    def test_admin_comment_shows_as_ATHLEN(self, admin_token, trainer_login):
        p = requests.post(f"{BASE}/api/posts", headers=_hdr(trainer_login["token"]),
                          json={"text": "TEST trainer post for admin comment"})
        assert p.status_code == 200
        pid = p.json()["post_id"]
        try:
            r = requests.post(f"{BASE}/api/posts/{pid}/comments",
                              headers=_hdr(admin_token),
                              json={"text": "TEST moderated by admin"})
            assert r.status_code == 200
            assert r.json()["user_name"] == "ATHLEN"
        finally:
            requests.delete(f"{BASE}/api/admin/posts/{pid}", headers=_hdr(admin_token))


# ---------- 3. Messages profanity ----------
class TestMessagesProfanity:
    def test_profane_message_rejected(self, admin_token, trainer_login):
        # Start a thread between admin and trainer
        r = requests.post(f"{BASE}/api/threads/start?other_user_id={trainer_login['user_id']}",
                          headers=_hdr(admin_token))
        assert r.status_code == 200, r.text
        tid = r.json()["thread_id"]
        # Send profanity from trainer (participant)
        m = requests.post(f"{BASE}/api/messages", headers=_hdr(trainer_login["token"]),
                          json={"thread_id": tid, "text": "you fucking idiot"})
        assert m.status_code == 400
        assert "inappropriate" in m.json()["detail"].lower()

    def test_leetspeak_message_rejected(self, admin_token, trainer_login):
        r = requests.post(f"{BASE}/api/threads/start?other_user_id={trainer_login['user_id']}",
                          headers=_hdr(admin_token))
        tid = r.json()["thread_id"]
        m = requests.post(f"{BASE}/api/messages", headers=_hdr(admin_token),
                          json={"thread_id": tid, "text": "f@ck this"})
        assert m.status_code == 400

    def test_urdu_profane_message_rejected(self, admin_token, trainer_login):
        r = requests.post(f"{BASE}/api/threads/start?other_user_id={trainer_login['user_id']}",
                          headers=_hdr(admin_token))
        tid = r.json()["thread_id"]
        m = requests.post(f"{BASE}/api/messages", headers=_hdr(admin_token),
                          json={"thread_id": tid, "text": "madarchod stop"})
        assert m.status_code == 400

    def test_clean_message_ok(self, admin_token, trainer_login):
        r = requests.post(f"{BASE}/api/threads/start?other_user_id={trainer_login['user_id']}",
                          headers=_hdr(admin_token))
        tid = r.json()["thread_id"]
        m = requests.post(f"{BASE}/api/messages", headers=_hdr(admin_token),
                          json={"thread_id": tid, "text": "TEST hello from admin"})
        assert m.status_code == 200
        assert m.json()["text"] == "TEST hello from admin"


# ---------- 4. Admin users list ----------
class TestAdminUsersList:
    def test_admin_users_all(self, admin_token):
        r = requests.get(f"{BASE}/api/admin/users", headers=_hdr(admin_token))
        assert r.status_code == 200
        rows = r.json()
        assert isinstance(rows, list) and len(rows) > 0
        # every row has core fields
        for u in rows:
            assert "email" in u and "name" in u and "role" in u and "user_id" in u

    def test_admin_users_trainer_earnings(self, admin_token):
        r = requests.get(f"{BASE}/api/admin/users?role=trainer", headers=_hdr(admin_token))
        assert r.status_code == 200
        rows = r.json()
        assert all(u["role"] == "trainer" for u in rows)
        for u in rows:
            assert "completed_sessions" in u
            assert "gross_pkr" in u
            assert "platform_fee_pkr" in u
            assert "net_pkr" in u
            # 10% commission math
            assert u["platform_fee_pkr"] == round(u["gross_pkr"] * 0.10)
            assert u["net_pkr"] == u["gross_pkr"] - u["platform_fee_pkr"]

    def test_admin_users_client_fields(self, admin_token, client_login):
        r = requests.get(f"{BASE}/api/admin/users?role=client", headers=_hdr(admin_token))
        assert r.status_code == 200
        rows = r.json()
        assert any(u["user_id"] == client_login["user_id"] for u in rows)
        for u in rows:
            assert "paid_sessions" in u
            assert "spent_pkr" in u

    def test_admin_users_forbidden_for_non_admin(self, trainer_login):
        r = requests.get(f"{BASE}/api/admin/users", headers=_hdr(trainer_login["token"]))
        assert r.status_code == 403


# ---------- 5. Admin cascade delete ----------
class TestAdminCascadeDelete:
    def test_delete_admin_forbidden(self, admin_token):
        # find admin user_id
        r = requests.get(f"{BASE}/api/admin/users?role=admin", headers=_hdr(admin_token))
        assert r.status_code == 200
        admin_row = r.json()[0]
        d = requests.delete(f"{BASE}/api/admin/users/{admin_row['user_id']}", headers=_hdr(admin_token))
        assert d.status_code == 400

    def test_delete_non_admin_caller_403(self, trainer_login, client_login):
        d = requests.delete(f"{BASE}/api/admin/users/{client_login['user_id']}",
                            headers=_hdr(trainer_login["token"]))
        assert d.status_code == 403

    def test_cascade_delete_client(self, admin_token):
        # register a throwaway client, add favorite + post, then delete
        email = f"cascade_{uuid.uuid4().hex[:8]}@athlen.pk"
        r = requests.post(f"{BASE}/api/auth/register", json={
            "email": email, "password": "Test@2026",
            "name": f"TEST Cascade {uuid.uuid4().hex[:4]}", "role": "client",
        })
        assert r.status_code == 200
        d = r.json()
        uid = d["user"]["user_id"]
        tok = d["token"]
        # create a post
        p = requests.post(f"{BASE}/api/posts", headers=_hdr(tok),
                          json={"text": "TEST cascade post"})
        assert p.status_code == 200
        pid = p.json()["post_id"]
        # add a favorite (any trainer)
        trainers = requests.get(f"{BASE}/api/trainers").json()
        assert len(trainers) > 0
        tid = trainers[0]["user_id"]
        requests.post(f"{BASE}/api/favorites/{tid}", headers=_hdr(tok))
        # get stats before
        s0 = requests.get(f"{BASE}/api/admin/stats", headers=_hdr(admin_token)).json()
        clients_before = s0["totals"]["clients"]
        # delete
        dd = requests.delete(f"{BASE}/api/admin/users/{uid}", headers=_hdr(admin_token))
        assert dd.status_code == 200, dd.text
        assert dd.json()["deleted"] is True
        # verify user gone
        login = requests.post(f"{BASE}/api/auth/login",
                              json={"email": email, "password": "Test@2026"})
        assert login.status_code == 401
        # verify post gone
        posts = requests.get(f"{BASE}/api/posts").json()
        assert all(px["post_id"] != pid for px in posts)
        # stats totals dropped by 1
        s1 = requests.get(f"{BASE}/api/admin/stats", headers=_hdr(admin_token)).json()
        assert s1["totals"]["clients"] == clients_before - 1


# ---------- 6. Admin delete post / comment (with admin bypass) ----------
class TestAdminPostCommentDelete:
    def test_admin_delete_post(self, admin_token, trainer_login):
        p = requests.post(f"{BASE}/api/posts", headers=_hdr(trainer_login["token"]),
                          json={"text": "TEST delete me"})
        pid = p.json()["post_id"]
        d = requests.delete(f"{BASE}/api/admin/posts/{pid}", headers=_hdr(admin_token))
        assert d.status_code == 200
        # verify gone
        posts = requests.get(f"{BASE}/api/posts").json()
        assert all(px["post_id"] != pid for px in posts)

    def test_admin_delete_post_forbidden_non_admin(self, trainer_login):
        p = requests.post(f"{BASE}/api/posts", headers=_hdr(trainer_login["token"]),
                          json={"text": "TEST forbidden delete"})
        pid = p.json()["post_id"]
        d = requests.delete(f"{BASE}/api/admin/posts/{pid}", headers=_hdr(trainer_login["token"]))
        assert d.status_code == 403
        # cleanup
        r = requests.post(f"{BASE}/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
        requests.delete(f"{BASE}/api/admin/posts/{pid}", headers=_hdr(r.json()["token"]))

    def test_admin_can_delete_others_comment(self, admin_token, trainer_login):
        # Trainer creates post, trainer creates comment, admin deletes comment
        p = requests.post(f"{BASE}/api/posts", headers=_hdr(trainer_login["token"]),
                          json={"text": "TEST post for comment del"})
        pid = p.json()["post_id"]
        c = requests.post(f"{BASE}/api/posts/{pid}/comments",
                          headers=_hdr(trainer_login["token"]),
                          json={"text": "TEST comment by trainer"})
        assert c.status_code == 200
        cid = c.json()["comment_id"]
        # admin deletes comment they did not author
        d = requests.delete(f"{BASE}/api/posts/{pid}/comments/{cid}",
                            headers=_hdr(admin_token))
        assert d.status_code == 200, d.text
        # cleanup post
        requests.delete(f"{BASE}/api/admin/posts/{pid}", headers=_hdr(admin_token))


# ---------- 7. Regression: existing admin endpoints ----------
class TestAdminRegression:
    def test_admin_stats(self, admin_token):
        r = requests.get(f"{BASE}/api/admin/stats", headers=_hdr(admin_token))
        assert r.status_code == 200
        d = r.json()
        assert "totals" in d and "bookings_by_status" in d

    def test_idle_trainers(self, admin_token):
        r = requests.get(f"{BASE}/api/admin/idle-trainers", headers=_hdr(admin_token))
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_recent_bookings(self, admin_token):
        r = requests.get(f"{BASE}/api/admin/recent-bookings", headers=_hdr(admin_token))
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_pending_payments(self, admin_token):
        r = requests.get(f"{BASE}/api/admin/pending-payments", headers=_hdr(admin_token))
        assert r.status_code == 200
        assert isinstance(r.json(), list)


# ---------- 8. Booking pay flow + phone-share gate ----------
class TestBookingAndPhoneShare:
    def test_full_booking_pay(self, trainer_login, client_login):
        # Client books trainer
        r = requests.post(f"{BASE}/api/bookings", headers=_hdr(client_login["token"]),
                          json={
                              "trainer_id": trainer_login["user_id"],
                              "session_type": "online",
                              "scheduled_at": (datetime.now(timezone.utc) + timedelta(days=1)).isoformat(),
                              "notes": "TEST booking",
                          })
        assert r.status_code == 200, r.text
        bid = r.json()["booking_id"]
        # trainer accepts
        a = requests.patch(f"{BASE}/api/bookings/{bid}",
                           headers=_hdr(trainer_login["token"]),
                           json={"status": "accepted"})
        assert a.status_code == 200
        # client pays
        pay = requests.post(f"{BASE}/api/bookings/{bid}/pay",
                            headers=_hdr(client_login["token"]))
        assert pay.status_code == 200
        pd = pay.json()
        assert pd["paid"] is True and pd["status"] == "paid"

    def test_phone_share_gate_below_threshold(self, trainer_login, client_login):
        s = requests.get(
            f"{BASE}/api/phone-share/status?other_user_id={trainer_login['user_id']}",
            headers=_hdr(client_login["token"])
        )
        assert s.status_code == 200
        d = s.json()
        assert "completed_sessions" in d
        assert d["can_share"] is (d["completed_sessions"] >= 3)
        if d["completed_sessions"] < 3:
            # toggle should fail
            t = requests.post(
                f"{BASE}/api/phone-share/toggle?other_user_id={trainer_login['user_id']}",
                headers=_hdr(client_login["token"]),
            )
            assert t.status_code == 400


# ---------- helpers ----------
def _admin_tok():
    r = requests.post(f"{BASE}/api/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD})
    return r.json()["token"]
