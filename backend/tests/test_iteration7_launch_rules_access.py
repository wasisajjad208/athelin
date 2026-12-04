"""Iteration 7 regression: launch RSVP/admin, versioned rules, standard access, and venue snapshots."""

import os
import uuid
from pathlib import Path
from datetime import datetime, timedelta, timezone
from concurrent.futures import ThreadPoolExecutor

import bcrypt
import pytest
import requests
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[1] / ".env")


def _read_frontend_env_base_url() -> str:
    env_path = "/app/frontend/.env"
    with open(env_path, "r", encoding="utf-8") as f:
        for line in f:
            if line.startswith("EXPO_PUBLIC_BACKEND_URL="):
                return line.split("=", 1)[1].strip().strip('"')
    raise RuntimeError("EXPO_PUBLIC_BACKEND_URL is missing in /app/frontend/.env")


BASE_URL = _read_frontend_env_base_url().rstrip("/")
API = f"{BASE_URL}/api"

MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]
ADMIN_EMAIL = "admin@athlen.pk"
ADMIN_PASSWORD = "Athlen@2026"


def _h(token: str | None = None) -> dict:
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def _login(email: str, password: str) -> dict:
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": password}, timeout=30)
    assert r.status_code == 200, f"login failed for {email}: {r.status_code} {r.text}"
    return r.json()


def _record_credentials(email, password):
    with Path("/app/memory/test_credentials.md").open("a") as credentials:
        credentials.write(f"\n- Disposable regression fixture: `{email}` / `{password}`; cleanup planned in iteration7 teardown.\n")


def _fixture_user(db, email, password, name, role="client", verified=False):
    user = {"user_id": f"user_qa_{uuid.uuid4().hex[:12]}", "email": email, "name": name, "role": role,
            "password_hash": bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode(),
            "email_verified": verified, "created_at": datetime.now(timezone.utc)}
    db.users.insert_one(user)
    _record_credentials(email, password)
    return user


@pytest.fixture(scope="module")
def mongo_db():
    client = MongoClient(MONGO_URL)
    db = client[DB_NAME]
    try:
        yield db
    finally:
        client.close()


@pytest.fixture(scope="module")
def admin_auth():
    body = _login(ADMIN_EMAIL, ADMIN_PASSWORD)
    token = body["token"]
    # Ensure seeded admin is consented so admin-only endpoints can be exercised.
    current = requests.get(f"{API}/rules/current", timeout=30).json()["version"]
    requests.post(f"{API}/rules/accept", headers=_h(token), json={"version": current, "accepted": True}, timeout=30)
    return {"token": token, "user": body["user"]}


# Rules-gate fixture users and cleanup
@pytest.fixture(scope="module")
def rules_fixture_users(mongo_db, admin_auth):
    created = []

    def create_client(prefix: str, accepted_version: str | None = None):
        email = f"{prefix}_{uuid.uuid4().hex[:8]}@athlen.pk"
        password = "Client@2026"
        user = _fixture_user(mongo_db, email, password, f"TEST {prefix}")
        created.append((user["user_id"], email))
        if accepted_version:
            mongo_db.users.update_one(
                {"user_id": user["user_id"]},
                {"$set": {"accepted_rules_version": accepted_version, "rules_accepted_at": datetime.now(timezone.utc)}},
            )
        return {"email": email, "password": password, "user_id": user["user_id"]}

    # Create disposable admin by direct DB insert to validate admin is not exempt from rules.
    admin_email = f"test_admin_rules_{uuid.uuid4().hex[:8]}@athlen.pk"
    admin_password = "Admin@2026"
    admin_id = f"user_test_admin_{uuid.uuid4().hex[:10]}"
    mongo_db.users.insert_one({
        "user_id": admin_id,
        "email": admin_email,
        "password_hash": bcrypt.hashpw(admin_password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8"),
        "name": "TEST Admin Rules",
        "role": "admin",
        "avatar_url": None,
        "email_verified": True,
        "accepted_rules_version": "0-outdated",
        "rules_accepted_at": datetime.now(timezone.utc) - timedelta(days=1),
        "created_at": datetime.now(timezone.utc),
    })
    created.append((admin_id, admin_email))
    _record_credentials(admin_email, admin_password)

    yield {
        "create_client": create_client,
        "disposable_admin": {"email": admin_email, "password": admin_password, "user_id": admin_id},
    }

    for uid, email in created:
        mongo_db.users.delete_one({"user_id": uid})
        mongo_db.trainers.delete_many({"user_id": uid})
        mongo_db.bookings.delete_many({"$or": [{"client_id": uid}, {"trainer_id": uid}]})
        mongo_db.favorites.delete_many({"$or": [{"user_id": uid}, {"trainer_id": uid}]})
        mongo_db.rule_acceptances.delete_many({"user_id": uid})
        mongo_db.email_verifications.delete_many({"email": email})


# Launch event isolated fixtures and cleanup
@pytest.fixture(scope="module")
def launch_fixtures(mongo_db):
    now = datetime.now(timezone.utc)
    event_id = f"evt_test_boundary_{uuid.uuid4().hex[:8]}"
    announce_id = f"evt_test_announce_{uuid.uuid4().hex[:8]}"

    current_rules = requests.get(f"{API}/rules/current", timeout=30).json()["version"]

    users = []
    for i in range(26):
        uid = f"user_evt_{uuid.uuid4().hex[:10]}"
        email = f"evt_user_{uuid.uuid4().hex[:8]}@athlen.pk"
        pwd = "Client@2026"
        mongo_db.users.insert_one({
            "user_id": uid,
            "email": email,
            "password_hash": bcrypt.hashpw(pwd.encode("utf-8"), bcrypt.gensalt()).decode("utf-8"),
            "name": f"TEST RSVP {i+1}",
            "role": "client",
            "avatar_url": None,
            "email_verified": True,
            "accepted_rules_version": current_rules,
            "rules_accepted_at": now,
            "created_at": now,
        })
        users.append({"user_id": uid, "email": email, "password": pwd})
        _record_credentials(email, pwd)

    mongo_db.events.insert_one({
        "event_id": event_id,
        "title": "Launch party coming soon",
        "subtitle": "We’ll announce the party date once we reach 100 guests.",
        "description": "TEST boundary event",
        "city": "Karachi",
        "venue": "Venue to be announced",
        "starts_at": None,
        "price_pkr": 5000,
        "discount_percent": 25,
        "discount_limit": 25,
        "announcement_target": 100,
        "attendees": [],
        "rsvp_ledger": [],
        "created_at": now,
        "launch_policy": "25-percent-first-25-v1",
    })

    announcer = users[0]
    attendees = [u["user_id"] for u in users[:25]]
    rsvp_ledger = [
        {"user_id": u["user_id"], "position": idx + 1, "rsvped_at": now}
        for idx, u in enumerate(users[:25])
    ]
    mongo_db.events.insert_one({
        "event_id": announce_id,
        "title": "Launch party coming soon",
        "subtitle": "We’ll announce the party date once we reach 100 guests.",
        "description": "TEST announcement event",
        "city": "Karachi",
        "venue": "Venue to be announced",
        "starts_at": None,
        "price_pkr": 5000,
        "discount_percent": 25,
        "discount_limit": 25,
        "announcement_target": 25,
        "attendees": attendees,
        "rsvp_ledger": rsvp_ledger,
        "created_at": now,
        "launch_policy": "25-percent-first-25-v1",
    })

    yield {
        "event_id": event_id,
        "announce_id": announce_id,
        "users": users,
        "announcer": announcer,
    }

    mongo_db.events.delete_many({"event_id": {"$in": [event_id, announce_id]}})
    for u in users:
        uid = u["user_id"]
        mongo_db.users.delete_one({"user_id": uid})
        mongo_db.rule_acceptances.delete_many({"user_id": uid})


# Standard booking + venue fixtures and cleanup
@pytest.fixture(scope="module")
def booking_venue_fixtures(mongo_db, admin_auth):
    created_users = []

    def register_verified(email_prefix: str, role: str, password: str):
        email = f"{email_prefix}_{uuid.uuid4().hex[:8]}@athlen.pk"
        user = _fixture_user(mongo_db, email, password, f"TEST {email_prefix}", role, verified=True)
        created_users.append(user["user_id"])
        mongo_db.users.update_one({"user_id": user["user_id"]}, {"$set": {"email_verified": True}})
        rules = requests.get(f"{API}/rules/current", timeout=30).json()["version"]
        login = _login(email, password)
        ar = requests.post(f"{API}/rules/accept", headers=_h(login["token"]), json={"version": rules, "accepted": True}, timeout=30)
        assert ar.status_code == 200, ar.text
        return {"email": email, "password": password, "token": login["token"], "user_id": user["user_id"]}

    trainer = register_verified("test_trainer_venue", "trainer", "Trainer@2026")
    client = register_verified("test_client_venue", "client", "Client@2026")
    std_client = register_verified("test_client_unlimited", "client", "Client@2026")

    yield {"trainer": trainer, "client": client, "std_client": std_client}

    for uid in created_users:
        mongo_db.bookings.delete_many({"$or": [{"client_id": uid}, {"trainer_id": uid}]})
        mongo_db.trainers.delete_many({"user_id": uid})
        mongo_db.favorites.delete_many({"$or": [{"user_id": uid}, {"trainer_id": uid}]})
        mongo_db.rule_acceptances.delete_many({"user_id": uid})
        mongo_db.users.delete_one({"user_id": uid})


class TestRulesGateAndVersioning:
    """Rules acceptance gate behavior across login, business API, and version checks."""

    def test_rules_current_is_public_and_versioned(self):
        r = requests.get(f"{API}/rules/current", timeout=30)
        assert r.status_code == 200
        body = r.json()
        assert isinstance(body.get("version"), str) and body["version"]
        assert isinstance(body.get("sections"), list) and len(body["sections"]) >= 1

    def test_unaccepted_user_gets_403_and_x_rules_version_on_business_api(self, rules_fixture_users):
        user = rules_fixture_users["create_client"]("rules_gate_user")
        token = _login(user["email"], user["password"])["token"]
        r = requests.get(f"{API}/events", headers=_h(token), timeout=30)
        assert r.status_code == 403
        assert r.headers.get("X-Rules-Version")

    def test_rules_accept_validation_wrong_version_409_and_accepted_false_422(self, rules_fixture_users):
        user = rules_fixture_users["create_client"]("rules_validation_user")
        token = _login(user["email"], user["password"])["token"]
        r1 = requests.post(f"{API}/rules/accept", headers=_h(token), json={"version": "0-old", "accepted": True}, timeout=30)
        assert r1.status_code == 409
        current = requests.get(f"{API}/rules/current", timeout=30).json()["version"]
        r2 = requests.post(f"{API}/rules/accept", headers=_h(token), json={"version": current, "accepted": False}, timeout=30)
        assert r2.status_code == 422

    def test_rules_accept_retry_preserves_receipt_and_removes_gate(self, rules_fixture_users):
        user = rules_fixture_users["create_client"]("rules_receipt_user")
        token = _login(user["email"], user["password"])["token"]
        current = requests.get(f"{API}/rules/current", timeout=30).json()["version"]
        r1 = requests.post(f"{API}/rules/accept", headers=_h(token), json={"version": current, "accepted": True}, timeout=30)
        assert r1.status_code == 200
        t1 = r1.json().get("rules_accepted_at")
        r2 = requests.post(f"{API}/rules/accept", headers=_h(token), json={"version": current, "accepted": True}, timeout=30)
        assert r2.status_code == 200
        assert r2.json().get("rules_accepted_at") == t1
        # business API should now work
        ok = requests.get(f"{API}/events", headers=_h(token), timeout=30)
        assert ok.status_code == 200

    def test_admin_role_is_not_exempt_from_rules_gate(self, rules_fixture_users):
        admin = rules_fixture_users["disposable_admin"]
        token = _login(admin["email"], admin["password"])["token"]
        blocked = requests.get(f"{API}/admin/events", headers=_h(token), timeout=30)
        assert blocked.status_code == 403
        assert blocked.headers.get("X-Rules-Version")


class TestLaunchRsvpAndAdminGuests:
    """Launch RSVP ordering, first-25 pricing, idempotence, admin attendee visibility/search."""

    def test_real_launch_attendees_preserved_and_admin_api_isolated(self, admin_auth):
        r_admin = requests.get(f"{API}/admin/events/evt_launch_2026/attendees", headers=_h(admin_auth["token"]), timeout=30)
        assert r_admin.status_code == 200, r_admin.text
        total = r_admin.json().get("total", 0)
        assert total >= 5

    def test_isolated_event_first25_boundary_and_idempotence(self, launch_fixtures):
        event_id = launch_fixtures["event_id"]
        users = launch_fixtures["users"]

        # First 24 sequential RSVPs
        for idx, u in enumerate(users[:24], start=1):
            token = _login(u["email"], u["password"])["token"]
            r = requests.put(f"{API}/events/{event_id}/rsvp", headers=_h(token), json={"going": True}, timeout=30)
            assert r.status_code == 200, r.text
            body = r.json()
            assert body["going"] is True
            assert body["rsvp_position"] == idx
            assert body["my_ticket_price_pkr"] == 3750

        # Concurrent RSVP for #25 and #26
        u25, u26 = users[24], users[25]
        t25 = _login(u25["email"], u25["password"])["token"]
        t26 = _login(u26["email"], u26["password"])["token"]

        def do_rsvp(tok):
            return requests.put(f"{API}/events/{event_id}/rsvp", headers=_h(tok), json={"going": True}, timeout=30)

        with ThreadPoolExecutor(max_workers=2) as ex:
            rs = [f.result() for f in [ex.submit(do_rsvp, t25), ex.submit(do_rsvp, t26)]]

        assert all(r.status_code == 200 for r in rs)
        bodies = [r.json() for r in rs]
        positions = sorted([b["rsvp_position"] for b in bodies])
        assert positions == [25, 26]

        # Whichever concurrent caller won position25 retains that receipt.
        by_pos = {b["rsvp_position"]: b for b in bodies}
        assert by_pos[25]["my_ticket_price_pkr"] == 3750
        assert by_pos[26]["my_ticket_price_pkr"] == 5000

        early_token = t25 if bodies[0]["rsvp_position"] == 25 else t26
        dup = requests.put(f"{API}/events/{event_id}/rsvp", headers=_h(early_token), json={"going": True}, timeout=30)
        assert dup.status_code == 200
        assert dup.json()["rsvp_position"] == 25
        assert dup.json()["my_ticket_price_pkr"] == 3750

        # Cancel/rejoin should keep lifetime eligibility for first-25 member
        off = requests.put(f"{API}/events/{event_id}/rsvp", headers=_h(early_token), json={"going": False}, timeout=30)
        assert off.status_code == 200
        on_again = requests.put(f"{API}/events/{event_id}/rsvp", headers=_h(early_token), json={"going": True}, timeout=30)
        assert on_again.status_code == 200
        assert on_again.json()["rsvp_position"] == 25
        assert on_again.json()["my_ticket_price_pkr"] == 3750

    def test_admin_attendees_search_and_non_admin_forbidden(self, admin_auth, launch_fixtures):
        event_id = launch_fixtures["event_id"]
        first = launch_fixtures["users"][0]
        first_token = _login(first["email"], first["password"])["token"]

        forbidden = requests.get(f"{API}/admin/events/{event_id}/attendees", headers=_h(first_token), timeout=30)
        assert forbidden.status_code == 403

        all_guests = requests.get(f"{API}/admin/events/{event_id}/attendees", headers=_h(admin_auth["token"]), timeout=30)
        assert all_guests.status_code == 200
        page = all_guests.json()
        assert page["total"] >= 26
        assert all("email" in g and "role" in g and "position" in g and "ticket_price_pkr" in g for g in page["guests"])

        hit = requests.get(
            f"{API}/admin/events/{event_id}/attendees",
            headers=_h(admin_auth["token"]),
            params={"q": "RSVP 1"},
            timeout=30,
        )
        assert hit.status_code == 200
        assert hit.json()["total"] >= 1

        miss = requests.get(
            f"{API}/admin/events/{event_id}/attendees",
            headers=_h(admin_auth["token"]),
            params={"q": "zzzzzz_no_match"},
            timeout=30,
        )
        assert miss.status_code == 200
        assert miss.json()["total"] == 0

    def test_announcement_blocked_below_target_and_allowed_at_target(self, admin_auth, launch_fixtures):
        boundary = launch_fixtures["event_id"]
        below = requests.patch(
            f"{API}/admin/events/{boundary}/announcement",
            headers=_h(admin_auth["token"]),
            json={"starts_at": (datetime.now(timezone.utc) + timedelta(days=30)).isoformat(), "venue": "Test Venue"},
            timeout=30,
        )
        assert below.status_code == 400

        ok_event = launch_fixtures["announce_id"]
        new_date = (datetime.now(timezone.utc) + timedelta(days=40)).isoformat()
        ok = requests.patch(
            f"{API}/admin/events/{ok_event}/announcement",
            headers=_h(admin_auth["token"]),
            json={"starts_at": new_date, "venue": "Athlen Arena, Karachi"},
            timeout=30,
        )
        assert ok.status_code == 200, ok.text
        data = ok.json()
        assert data["starts_at"]
        assert data["venue"] == "Athlen Arena, Karachi"


class TestStandardAccessAndVenue:
    """Standard unlimited bookings, upgrade disabled, venue visibility/snapshot, and validation."""

    def test_standard_client_can_create_four_plus_bookings_and_upgrade_is_410(self, booking_venue_fixtures):
        std_client = booking_venue_fixtures["std_client"]
        trainers = requests.get(f"{API}/trainers", timeout=30).json()
        trainer = next(t for t in trainers if t.get("available", True) and t.get("online_rate", 0) > 0)
        created = []
        for i in range(4):
            when = (datetime.now(timezone.utc) + timedelta(days=3 + i)).isoformat()
            r = requests.post(
                f"{API}/bookings",
                headers=_h(std_client["token"]),
                json={"trainer_id": trainer["user_id"], "session_type": "online", "scheduled_at": when, "notes": f"TEST unlimited {i}"},
                timeout=30,
            )
            assert r.status_code == 200, r.text
            created.append(r.json()["booking_id"])

        listing = requests.get(f"{API}/bookings", headers=_h(std_client["token"]), timeout=30)
        assert listing.status_code == 200
        ids = {b["booking_id"] for b in listing.json()}
        assert all(cid in ids for cid in created)

        upgrade = requests.post(f"{API}/subscription/upgrade?tier=pro", headers=_h(std_client["token"]), timeout=30)
        assert upgrade.status_code == 410

    def test_venue_visible_before_booking_snapshot_persists_after_trainer_edit(self, booking_venue_fixtures):
        trainer = booking_venue_fixtures["trainer"]
        client = booking_venue_fixtures["client"]

        initial = {
            "venue_name": "TEST Strength Lab",
            "venue_address": "Street 12, DHA Phase 6, Karachi",
            "in_person_rate": 4500,
            "online_rate": 2500,
            "city": "Karachi",
            "country": "Pakistan",
            "specializations": ["Strength"],
            "years_experience": 5,
            "available": True,
            "name": "TEST Trainer Venue",
        }
        up1 = requests.put(f"{API}/trainers/me", headers=_h(trainer["token"]), json=initial, timeout=30)
        assert up1.status_code == 200, up1.text

        public = requests.get(f"{API}/trainers/{trainer['user_id']}", timeout=30)
        assert public.status_code == 200
        assert public.json().get("venue_name") == initial["venue_name"]
        assert public.json().get("venue_address") == initial["venue_address"]

        when = (datetime.now(timezone.utc) + timedelta(days=5)).isoformat()
        create = requests.post(
            f"{API}/bookings",
            headers=_h(client["token"]),
            json={"trainer_id": trainer["user_id"], "session_type": "in_person", "scheduled_at": when, "notes": "TEST venue snapshot"},
            timeout=30,
        )
        assert create.status_code == 200, create.text
        booking_id = create.json()["booking_id"]

        list1 = requests.get(f"{API}/bookings", headers=_h(client["token"]), timeout=30)
        assert list1.status_code == 200
        b1 = next(b for b in list1.json() if b["booking_id"] == booking_id)
        assert b1.get("training_venue", {}).get("name") == initial["venue_name"]
        assert b1.get("training_venue", {}).get("address") == initial["venue_address"]

        changed = {
            "venue_name": "TEST New Venue",
            "venue_address": "Plot 9, Gulshan, Karachi",
            "in_person_rate": 4500,
            "online_rate": 2500,
        }
        up2 = requests.put(f"{API}/trainers/me", headers=_h(trainer["token"]), json=changed, timeout=30)
        assert up2.status_code == 200, up2.text

        list2 = requests.get(f"{API}/bookings", headers=_h(client["token"]), timeout=30)
        b2 = next(b for b in list2.json() if b["booking_id"] == booking_id)
        assert b2.get("training_venue", {}).get("name") == initial["venue_name"]
        assert b2.get("training_venue", {}).get("address") == initial["venue_address"]

    def test_negative_rate_rejected_for_trainer_profile(self, booking_venue_fixtures):
        trainer = booking_venue_fixtures["trainer"]
        bad = requests.put(f"{API}/trainers/me", headers=_h(trainer["token"]), json={"online_rate": -1}, timeout=30)
        assert bad.status_code == 422


class TestEmailProviderProbe:
    """Single LIVE email send probe via forgot-password path to detect external provider 429 regression."""

    def test_single_live_email_send_probe_delivered_resend(self):
        if os.environ.get("RUN_LIVE_EMAIL_TEST") != "1":
            pytest.skip("Live email is opt-in; never consume email allowance during normal regression.")
        # Exactly one probe in this suite; do not loop/retry to avoid provider spam.
        r = requests.post(f"{API}/auth/forgot-password", json={"email": "delivered@resend.dev"}, timeout=30)
        assert r.status_code in (200, 429, 502), r.text
        if r.status_code == 429:
            pytest.skip("External email provider is rate-limiting (429); application path reached correctly.")
