"""
Tests for:
  1. Email migration (@athlo.pk -> @athlen.pk) on startup
  2. Admin login with new email
  3. POST /api/posts/{id}/comments
  4. PATCH /api/posts/{post_id}/comments/{comment_id}  (owner-only edit, validation, 404)
  5. DELETE /api/posts/{post_id}/comments/{comment_id} (owner-only delete, 404)
  6. Regression: GET /api/trainers count, login for hina.tariq@athlen.pk
"""
import os
import uuid
import pytest
import requests

BASE_URL = "https://trainer-connect-87.preview.emergentagent.com"
API = f"{BASE_URL}/api"


def _login(email: str, password: str):
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": password}, timeout=20)
    return r


def _register_client(email: str, password: str = "Client@2026", name: str = "TEST Client"):
    return requests.post(
        f"{API}/auth/register",
        json={"email": email, "password": password, "name": name, "role": "client"},
        timeout=20,
    )


def _auth(token: str):
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


# ----------------------------------------------------------------------
# 1) Email migration / admin login
# ----------------------------------------------------------------------
class TestEmailMigration:
    def test_admin_new_email_login_success(self):
        r = _login("admin@athlen.pk", "Athlen@2026")
        assert r.status_code == 200, r.text
        data = r.json()
        assert "token" in data
        assert data["user"]["email"] == "admin@athlen.pk"
        assert data["user"]["role"] == "admin"

    def test_admin_old_email_login_fails(self):
        r = _login("admin@athlo.pk", "Athlen@2026")
        assert r.status_code in (400, 401), f"Old admin email should not login, got {r.status_code} {r.text}"

    def test_seeded_trainer_new_email_login_success(self):
        r = _login("ali.raza@athlen.pk", "Trainer@2026")
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["user"]["email"] == "ali.raza@athlen.pk"
        assert data["user"]["role"] == "trainer"

    def test_seeded_trainer_old_email_login_fails(self):
        r = _login("ali.raza@athlo.pk", "Trainer@2026")
        assert r.status_code in (400, 401)

    def test_second_seeded_trainer_new_email(self):
        r = _login("hina.tariq@athlen.pk", "Trainer@2026")
        assert r.status_code == 200, r.text
        assert r.json()["user"]["email"] == "hina.tariq@athlen.pk"


# ----------------------------------------------------------------------
# 2) Trainers regression
# ----------------------------------------------------------------------
class TestTrainersRegression:
    def test_trainers_list_returns_seeded(self):
        r = requests.get(f"{API}/trainers", timeout=20)
        assert r.status_code == 200
        data = r.json()
        # Could be list or {"trainers":[...]}
        trainers = data if isinstance(data, list) else data.get("trainers", [])
        assert len(trainers) >= 10, f"Expected >=10 trainers, got {len(trainers)}"


# ----------------------------------------------------------------------
# 3) Comments: create, edit, delete (owner-only)
# ----------------------------------------------------------------------
@pytest.fixture(scope="module")
def two_clients_and_post():
    """Register 2 fresh clients + a logged-in trainer for post creation."""
    uid = uuid.uuid4().hex[:8]
    c1_email = f"test.c1.{uid}@athlen.pk"
    c2_email = f"test.c2.{uid}@athlen.pk"

    r1 = _register_client(c1_email)
    assert r1.status_code in (200, 201), f"c1 register: {r1.status_code} {r1.text}"
    t1 = r1.json()["token"]

    r2 = _register_client(c2_email)
    assert r2.status_code in (200, 201), f"c2 register: {r2.status_code} {r2.text}"
    t2 = r2.json()["token"]

    # Use trainer to create a post (clients may not be allowed)
    rl = _login("ali.raza@athlen.pk", "Trainer@2026")
    assert rl.status_code == 200
    trainer_token = rl.json()["token"]

    post_resp = requests.post(
        f"{API}/posts",
        headers=_auth(trainer_token),
        json={"text": f"TEST post {uid}"},
        timeout=20,
    )
    # If trainer can't post, try with client
    if post_resp.status_code not in (200, 201):
        post_resp = requests.post(
            f"{API}/posts",
            headers=_auth(t1),
            json={"text": f"TEST post {uid}"},
            timeout=20,
        )
    assert post_resp.status_code in (200, 201), f"create post: {post_resp.status_code} {post_resp.text}"
    post_id = post_resp.json()["post_id"]

    return {"c1_token": t1, "c2_token": t2, "post_id": post_id, "trainer_token": trainer_token}


class TestComments:
    def test_create_comment_requires_auth(self, two_clients_and_post):
        d = two_clients_and_post
        r = requests.post(f"{API}/posts/{d['post_id']}/comments", json={"text": "hello"}, timeout=20)
        assert r.status_code in (401, 403), f"expected 401/403, got {r.status_code}"

    def test_create_comment_success(self, two_clients_and_post):
        d = two_clients_and_post
        r = requests.post(
            f"{API}/posts/{d['post_id']}/comments",
            headers=_auth(d["c1_token"]),
            json={"text": "TEST original comment"},
            timeout=20,
        )
        assert r.status_code in (200, 201), r.text
        c = r.json()
        assert c["text"] == "TEST original comment"
        assert "comment_id" in c
        d["comment_id"] = c["comment_id"]

    def test_comment_visible_in_get_posts(self, two_clients_and_post):
        d = two_clients_and_post
        r = requests.get(f"{API}/posts", timeout=20)
        assert r.status_code == 200
        posts = r.json() if isinstance(r.json(), list) else r.json().get("posts", [])
        post = next((p for p in posts if p["post_id"] == d["post_id"]), None)
        assert post, "Created post not in GET /api/posts"
        cmt = next((c for c in (post.get("comments") or []) if c["comment_id"] == d["comment_id"]), None)
        assert cmt, "Created comment not present"
        assert cmt["text"] == "TEST original comment"

    # ---- PATCH (edit) ----
    def test_edit_comment_owner_success(self, two_clients_and_post):
        d = two_clients_and_post
        r = requests.patch(
            f"{API}/posts/{d['post_id']}/comments/{d['comment_id']}",
            headers=_auth(d["c1_token"]),
            json={"text": "TEST updated"},
            timeout=20,
        )
        assert r.status_code == 200, r.text
        assert r.json()["text"] == "TEST updated"

        # Verify via GET
        r2 = requests.get(f"{API}/posts", timeout=20)
        posts = r2.json() if isinstance(r2.json(), list) else r2.json().get("posts", [])
        post = next(p for p in posts if p["post_id"] == d["post_id"])
        cmt = next(c for c in post["comments"] if c["comment_id"] == d["comment_id"])
        assert cmt["text"] == "TEST updated"

    def test_edit_comment_non_owner_403(self, two_clients_and_post):
        d = two_clients_and_post
        r = requests.patch(
            f"{API}/posts/{d['post_id']}/comments/{d['comment_id']}",
            headers=_auth(d["c2_token"]),
            json={"text": "hacked"},
            timeout=20,
        )
        assert r.status_code == 403, f"expected 403, got {r.status_code} {r.text}"

    def test_edit_comment_empty_text_400(self, two_clients_and_post):
        d = two_clients_and_post
        r = requests.patch(
            f"{API}/posts/{d['post_id']}/comments/{d['comment_id']}",
            headers=_auth(d["c1_token"]),
            json={"text": "   "},
            timeout=20,
        )
        assert r.status_code == 400, f"expected 400, got {r.status_code} {r.text}"

    def test_edit_nonexistent_comment_404(self, two_clients_and_post):
        d = two_clients_and_post
        r = requests.patch(
            f"{API}/posts/{d['post_id']}/comments/cm_nonexistent",
            headers=_auth(d["c1_token"]),
            json={"text": "hi"},
            timeout=20,
        )
        assert r.status_code == 404

    def test_edit_in_nonexistent_post_404(self, two_clients_and_post):
        d = two_clients_and_post
        r = requests.patch(
            f"{API}/posts/post_nope/comments/{d['comment_id']}",
            headers=_auth(d["c1_token"]),
            json={"text": "hi"},
            timeout=20,
        )
        assert r.status_code == 404

    # ---- DELETE ----
    def test_delete_comment_non_owner_403(self, two_clients_and_post):
        d = two_clients_and_post
        r = requests.delete(
            f"{API}/posts/{d['post_id']}/comments/{d['comment_id']}",
            headers=_auth(d["c2_token"]),
            timeout=20,
        )
        assert r.status_code == 403

    def test_delete_nonexistent_comment_404(self, two_clients_and_post):
        d = two_clients_and_post
        r = requests.delete(
            f"{API}/posts/{d['post_id']}/comments/cm_nonexistent",
            headers=_auth(d["c1_token"]),
            timeout=20,
        )
        assert r.status_code == 404

    def test_delete_in_nonexistent_post_404(self, two_clients_and_post):
        d = two_clients_and_post
        r = requests.delete(
            f"{API}/posts/post_nope/comments/{d['comment_id']}",
            headers=_auth(d["c1_token"]),
            timeout=20,
        )
        assert r.status_code == 404

    def test_delete_comment_owner_success_and_gone(self, two_clients_and_post):
        d = two_clients_and_post
        r = requests.delete(
            f"{API}/posts/{d['post_id']}/comments/{d['comment_id']}",
            headers=_auth(d["c1_token"]),
            timeout=20,
        )
        assert r.status_code == 200, r.text
        assert r.json().get("deleted") is True

        # Confirm gone in GET /api/posts
        r2 = requests.get(f"{API}/posts", timeout=20)
        posts = r2.json() if isinstance(r2.json(), list) else r2.json().get("posts", [])
        post = next(p for p in posts if p["post_id"] == d["post_id"])
        cmt = next((c for c in (post.get("comments") or []) if c["comment_id"] == d["comment_id"]), None)
        assert cmt is None, "Comment still present after delete"
