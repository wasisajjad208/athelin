"""Deletion + favorite toggle regression tests for admin/trainer/client critical flows."""

import os
import uuid

import pytest
import requests
from dotenv import load_dotenv


load_dotenv("/app/frontend/.env")
BASE_URL = (os.environ.get("EXPO_BACKEND_URL") or os.environ.get("EXPO_PUBLIC_BACKEND_URL") or "").rstrip("/")

ADMIN_EMAIL = "admin@athlen.pk"
ADMIN_PASSWORD = "Athlen@2026"
TRAINER_EMAIL = "ali.raza@athlen.pk"
TRAINER_PASSWORD = "Trainer@2026"


def _headers(token: str) -> dict:
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


def _login(email: str, password: str) -> dict:
    r = requests.post(f"{BASE_URL}/api/auth/login", json={"email": email, "password": password}, timeout=30)
    assert r.status_code == 200, r.text
    return r.json()


@pytest.fixture(scope="module")
def session_state():
    if not BASE_URL:
        pytest.skip("EXPO_BACKEND_URL / EXPO_PUBLIC_BACKEND_URL not configured")

    admin = _login(ADMIN_EMAIL, ADMIN_PASSWORD)
    trainer = _login(TRAINER_EMAIL, TRAINER_PASSWORD)

    created_users: list[str] = []
    created_posts: list[str] = []

    def register_client(name_prefix: str) -> dict:
        email = f"test_del_{uuid.uuid4().hex[:8]}@athlen.pk"
        rr = requests.post(
            f"{BASE_URL}/api/auth/register",
            json={
                "email": email,
                "password": "Client@2026",
                "name": f"TEST_{name_prefix}_{uuid.uuid4().hex[:4]}",
                "role": "client",
            },
            timeout=30,
        )
        assert rr.status_code == 200, rr.text
        body = rr.json()
        uid = body["user"]["user_id"]
        created_users.append(uid)
        # verify disposable user for gated actions (post/comment)
        vr = requests.post(
            f"{BASE_URL}/api/admin/users/{uid}/verify",
            headers=_headers(admin["token"]),
            timeout=30,
        )
        assert vr.status_code == 200, vr.text
        return {"email": email, "user_id": uid, "token": body["token"]}

    state = {
        "admin": admin,
        "trainer": trainer,
        "created_users": created_users,
        "created_posts": created_posts,
        "register_client": register_client,
    }

    yield state

    # cleanup
    for post_id in created_posts:
        requests.delete(f"{BASE_URL}/api/admin/posts/{post_id}", headers=_headers(admin["token"]), timeout=30)
    for user_id in created_users:
        requests.delete(f"{BASE_URL}/api/admin/users/{user_id}", headers=_headers(admin["token"]), timeout=30)


class TestCommentDeletionPermissions:
    """Comment deletion permissions + persistence checks."""

    def test_admin_deletes_other_users_comment_persists(self, session_state):
        c1 = session_state["register_client"]("OWNER")
        c2 = session_state["register_client"]("COMMENTER")
        admin_token = session_state["admin"]["token"]

        p = requests.post(
            f"{BASE_URL}/api/posts",
            headers=_headers(c1["token"]),
            json={"text": "TEST deletion verification post"},
            timeout=30,
        )
        assert p.status_code == 200, p.text
        post_id = p.json()["post_id"]
        session_state["created_posts"].append(post_id)

        c = requests.post(
            f"{BASE_URL}/api/posts/{post_id}/comments",
            headers=_headers(c2["token"]),
            json={"text": "TEST other-user comment"},
            timeout=30,
        )
        assert c.status_code == 200, c.text
        comment_id = c.json()["comment_id"]

        d = requests.delete(
            f"{BASE_URL}/api/posts/{post_id}/comments/{comment_id}",
            headers=_headers(admin_token),
            timeout=30,
        )
        assert d.status_code == 200, d.text
        assert d.json()["deleted"] is True

        posts = requests.get(f"{BASE_URL}/api/posts", timeout=30).json()
        post = next(x for x in posts if x["post_id"] == post_id)
        assert all(cm["comment_id"] != comment_id for cm in post.get("comments", []))

    def test_non_owner_non_admin_cannot_delete_comment(self, session_state):
        owner = session_state["register_client"]("OWNER2")
        commenter = session_state["register_client"]("COMMENTER2")
        trainer_token = session_state["trainer"]["token"]

        p = requests.post(
            f"{BASE_URL}/api/posts",
            headers=_headers(owner["token"]),
            json={"text": "TEST permission post"},
            timeout=30,
        )
        assert p.status_code == 200, p.text
        post_id = p.json()["post_id"]
        session_state["created_posts"].append(post_id)

        c = requests.post(
            f"{BASE_URL}/api/posts/{post_id}/comments",
            headers=_headers(commenter["token"]),
            json={"text": "TEST protected comment"},
            timeout=30,
        )
        assert c.status_code == 200, c.text
        comment_id = c.json()["comment_id"]

        d = requests.delete(
            f"{BASE_URL}/api/posts/{post_id}/comments/{comment_id}",
            headers=_headers(trainer_token),
            timeout=30,
        )
        assert d.status_code == 403, d.text


class TestFavoritesToggleByRole:
    """Favorites persistence check for admin, trainer, and client users."""

    def test_toggle_favorite_client(self, session_state):
        client = session_state["register_client"]("FAVCLIENT")
        trainer_id = session_state["trainer"]["user"]["user_id"]

        add = requests.post(f"{BASE_URL}/api/favorites/{trainer_id}", headers=_headers(client["token"]), timeout=30)
        assert add.status_code == 200, add.text
        assert add.json()["favorited"] is True

        favs = requests.get(f"{BASE_URL}/api/favorites", headers=_headers(client["token"]), timeout=30)
        assert favs.status_code == 200
        assert any(t["user_id"] == trainer_id for t in favs.json())

        rem = requests.post(f"{BASE_URL}/api/favorites/{trainer_id}", headers=_headers(client["token"]), timeout=30)
        assert rem.status_code == 200
        assert rem.json()["favorited"] is False

        favs2 = requests.get(f"{BASE_URL}/api/favorites", headers=_headers(client["token"]), timeout=30)
        assert all(t["user_id"] != trainer_id for t in favs2.json())

    def test_toggle_favorite_trainer(self, session_state):
        trainer = session_state["trainer"]
        trainer_id = trainer["user"]["user_id"]

        add = requests.post(f"{BASE_URL}/api/favorites/{trainer_id}", headers=_headers(trainer["token"]), timeout=30)
        assert add.status_code == 200

        rem = requests.post(f"{BASE_URL}/api/favorites/{trainer_id}", headers=_headers(trainer["token"]), timeout=30)
        assert rem.status_code == 200
        assert rem.json()["favorited"] is False

    def test_toggle_favorite_admin(self, session_state):
        admin = session_state["admin"]
        trainer_id = session_state["trainer"]["user"]["user_id"]

        add = requests.post(f"{BASE_URL}/api/favorites/{trainer_id}", headers=_headers(admin["token"]), timeout=30)
        assert add.status_code == 200

        rem = requests.post(f"{BASE_URL}/api/favorites/{trainer_id}", headers=_headers(admin["token"]), timeout=30)
        assert rem.status_code == 200
        assert rem.json()["favorited"] is False
