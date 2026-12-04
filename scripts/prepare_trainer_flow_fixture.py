"""Prepare/remove ONE existing disposable QA trainer. Never operates on seeded users."""
import argparse
from pathlib import Path

import bcrypt
from dotenv import dotenv_values
from pymongo import MongoClient

EMAIL = "test_trainer_venue_85f8d1f6@athlen.pk"
PASSWORD = "Trainer@2026"
EXPECTED_ID = "user_a8bd16117af0"


def main(cleanup=False):
    env = dotenv_values(Path(__file__).resolve().parents[1] / "backend" / ".env")
    with MongoClient(env["MONGO_URL"]) as client:
        db = client[env["DB_NAME"]]
        user = db.users.find_one({"email": EMAIL, "user_id": EXPECTED_ID, "name": {"$regex": "^TEST"}})
        if not user:
            print("Disposable fixture absent; no accounts changed.")
            return
        if not bcrypt.checkpw(PASSWORD.encode(), user["password_hash"].encode()):
            raise ValueError("Fixture password mismatch; aborting without changing credentials")
        if cleanup:
            db.users.delete_one({"user_id": EXPECTED_ID, "email": EMAIL})
            db.trainers.delete_many({"user_id": EXPECTED_ID})
            db.bookings.delete_many({"$or": [{"trainer_id": EXPECTED_ID}, {"client_id": EXPECTED_ID}]})
            db.favorites.delete_many({"$or": [{"trainer_id": EXPECTED_ID}, {"user_id": EXPECTED_ID}]})
            db.events.update_many({"attendees": EXPECTED_ID}, {"$pull": {"attendees": EXPECTED_ID}})
            db.rule_acceptances.delete_many({"user_id": EXPECTED_ID})
            db.email_verifications.delete_many({"email": EMAIL})
            # This QA RSVP was added after the five original guests. Remove only
            # that last test claim, never renumber real guests or their offers.
            db.events.update_one({"event_id": "evt_launch_2026", "rsvp_ledger.5.user_id": "user_3da2f1c68fe0", "rsvp_ledger.6": {"$exists": False}}, {
                "$pull": {"attendees": "user_3da2f1c68fe0", "rsvp_ledger": {"user_id": "user_3da2f1c68fe0"}},
            })
            # The prior tester created this isolated UI signup but did not clean it.
            extra = db.users.find_one({"user_id": "user_df98057f46db", "email": "athlen.rules.ui.1791794438@gmail.com", "name": "TEST Rules UI", "role": "client"})
            if extra:
                uid = extra["user_id"]
                db.users.delete_one({"user_id": uid})
                db.rule_acceptances.delete_many({"user_id": uid})
                db.email_verifications.delete_many({"email": extra["email"]})
                db.bookings.delete_many({"client_id": uid})
                db.events.update_many({"attendees": uid}, {"$pull": {"attendees": uid}})
            print("Removed disposable trainer and its fixture records.")
        else:
            db.users.update_one({"user_id": EXPECTED_ID}, {"$set": {"email_verified": True, "accepted_rules_version": "0-qa-old"}})
            print(f"Prepared outdated-consent QA trainer: {EMAIL}; no emails sent.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--cleanup", action="store_true")
    main(parser.parse_args().cleanup)