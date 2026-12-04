"""Trainer-priced packages with one payment and linked, individually tracked sessions."""
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import Literal, Optional
from uuid import uuid4
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from pymongo.errors import DuplicateKeyError

PK = ZoneInfo("Asia/Karachi")
ACTIVE = ["pending", "accepted", "paid"]
OUTCOMES = ["completed", "no_show_client", "no_show_trainer"]


def utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


@asynccontextmanager
async def calendar_lock(db, trainer_id):
    token, now = uuid4().hex, datetime.now(timezone.utc)
    try:
        await db.schedule_locks.update_one(
            {"_id": trainer_id, "expires_at": {"$lte": now}},
            {"$set": {"token": token, "expires_at": now + timedelta(seconds=30)}}, upsert=True,
        )
    except DuplicateKeyError as exc:
        raise HTTPException(409, "This calendar is being updated. Please try again.") from exc
    try:
        yield
    finally:
        await db.schedule_locks.delete_one({"_id": trainer_id, "token": token})


async def ensure_slot_free(db, trainer_id, start):
    conflict = await db.bookings.find_one({"trainer_id": trainer_id, "status": {"$in": ACTIVE},
        "scheduled_at": {"$gt": start - timedelta(hours=1), "$lt": start + timedelta(hours=1)}}, {"_id": 0, "booking_id": 1})
    if conflict:
        raise HTTPException(409, "One of these times is no longer available. Please choose another time.")


class OfferIn(BaseModel):
    sessions: Literal[4, 6, 12]
    session_type: Literal["online", "in_person"]
    price_pkr: int = Field(ge=0, le=10000000)
    enabled: bool = True


class OfferOut(OfferIn):
    offer_id: str
    trainer_id: str


class OffersIn(BaseModel):
    offers: list[OfferIn] = Field(max_length=6)


class RequestIn(BaseModel):
    offer_id: str
    scheduled_at: list[datetime] = Field(min_length=4, max_length=12)
    notes: str = Field(default="", max_length=2000)
    request_id: str = Field(min_length=16, max_length=80)
    expected_price_pkr: int = Field(gt=0)


class ActionIn(BaseModel):
    status: Literal["accepted", "rejected", "cancelled"]


class VenueOut(BaseModel):
    name: str
    address: str
    city: str


class SessionOut(BaseModel):
    booking_id: str
    scheduled_at: datetime
    status: str
    rate: int
    package_session_index: int


class PackageOut(BaseModel):
    package_booking_id: str
    offer_id: str
    trainer_id: str
    client_id: str
    trainer_name: str
    client_name: str
    session_type: str
    session_count: int
    total_price_pkr: int
    status: str
    paid: bool = False
    completed_count: int = 0
    finished_count: int = 0
    training_venue: Optional[VenueOut] = None
    notes: str = ""
    created_at: datetime
    sessions: list[SessionOut]
    payment_mode: str = "preview"


def allocations(total: int, count: int):
    return [total // count + (1 if i < total % count else 0) for i in range(count)]


async def package_out(db, row):
    sessions = await db.bookings.find({"package_booking_id": row["package_booking_id"]}, {"_id": 0}).sort("package_session_index", 1).to_list(12)
    finished = sum(s["status"] in OUTCOMES for s in sessions)
    complete = sum(s["status"] == "completed" for s in sessions)
    status = row["status"]
    if row.get("paid") and status not in ("cancelled", "rejected"):
        status = "completed" if finished == row["session_count"] else "ongoing"
    fields = {key: row[key] for key in PackageOut.model_fields if key in row}
    return PackageOut(**{**fields, "status": status, "sessions": [SessionOut(**s) for s in sessions],
                         "completed_count": complete, "finished_count": finished})


def build_package_router(db, get_current_user, require_verified):
    router = APIRouter()

    async def owned(package_id, user):
        row = await db.package_bookings.find_one({"package_booking_id": package_id, "status": {"$ne": "creating"}}, {"_id": 0})
        if not row:
            raise HTTPException(404, "Package booking not found")
        if user["user_id"] not in (row["client_id"], row["trainer_id"]) and user["role"] != "admin":
            raise HTTPException(403, "This package belongs to another account")
        return row

    @router.get("/trainers/{trainer_id}/packages", response_model=list[OfferOut])
    async def offers(trainer_id: str):
        rows = await db.package_offers.find({"trainer_id": trainer_id, "enabled": True}, {"_id": 0}).sort([("session_type", 1), ("sessions", 1)]).to_list(6)
        return [OfferOut(**row) for row in rows]

    @router.get("/trainer-packages", response_model=list[OfferOut])
    async def own_offers(user=Depends(get_current_user)):
        if user["role"] != "trainer":
            raise HTTPException(403, "Trainer access required")
        rows = await db.package_offers.find({"trainer_id": user["user_id"]}, {"_id": 0}).to_list(6)
        return [OfferOut(**row) for row in rows]

    @router.put("/trainer-packages", response_model=list[OfferOut])
    async def save_offers(body: OffersIn, user=Depends(get_current_user)):
        if user["role"] != "trainer":
            raise HTTPException(403, "Trainer access required")
        if len({(o.sessions, o.session_type) for o in body.offers}) != len(body.offers):
            raise HTTPException(400, "Each package size and session type must be unique")
        trainer = await db.trainers.find_one({"user_id": user["user_id"]}, {"_id": 0})
        if not trainer:
            raise HTTPException(400, "Create your trainer profile first")
        for offer in body.offers:
            if offer.enabled and offer.price_pkr <= 0:
                raise HTTPException(400, "Set a total price for each enabled package")
            if offer.enabled and offer.session_type == "in_person" and not (trainer.get("venue_name") and trainer.get("venue_address")):
                raise HTTPException(400, "Add your training venue and address before offering in-person packages")
        # Disable omitted offers rather than deleting IDs referenced by old bookings.
        await db.package_offers.update_many({"trainer_id": user["user_id"]}, {"$set": {"enabled": False}})
        for offer in body.offers:
            oid = f"{user['user_id']}_{offer.session_type}_{offer.sessions}"
            await db.package_offers.update_one({"offer_id": oid}, {"$set": {**offer.model_dump(), "offer_id": oid,
                "trainer_id": user["user_id"], "updated_at": datetime.now(timezone.utc)}}, upsert=True)
        await db.trainers.update_one({"user_id": user["user_id"]}, {"$set": {"package_sizes": sorted({offer.sessions for offer in body.offers if offer.enabled})}})
        return await own_offers(user)

    @router.get("/trainers/{trainer_id}/calendar")
    async def calendar(trainer_id: str, start: datetime, end: datetime):
        start, end = utc(start), utc(end)
        if end <= start or end - start > timedelta(days=100):
            raise HTTPException(400, "Choose a calendar range of up to 100 days")
        rows = await db.bookings.find({"trainer_id": trainer_id, "status": {"$in": ACTIVE},
            "scheduled_at": {"$gte": start - timedelta(hours=1), "$lte": end}}, {"_id": 0, "scheduled_at": 1}).to_list(3000)
        return {"busy_slots": [{"start": utc(row["scheduled_at"]), "end": utc(row["scheduled_at"]) + timedelta(hours=1)} for row in rows]}

    @router.post("/package-bookings", response_model=PackageOut)
    async def request_package(body: RequestIn, user=Depends(get_current_user)):
        if user["role"] != "client":
            raise HTTPException(403, "Only clients can book packages")
        await require_verified(user)
        dates = sorted(utc(d) for d in body.scheduled_at)
        previous = await db.package_bookings.find_one({"client_id": user["user_id"], "request_id": body.request_id}, {"_id": 0})
        if previous:
            if previous["status"] == "creating":
                raise HTTPException(409, "This request is still being saved. Please try again.")
            if previous["offer_id"] != body.offer_id or [utc(d) for d in previous["scheduled_at"]] != dates:
                raise HTTPException(409, "This request reference was already used. Please start a new request.")
            return await package_out(db, previous)
        offer = await db.package_offers.find_one({"offer_id": body.offer_id, "enabled": True}, {"_id": 0})
        if not offer:
            raise HTTPException(404, "This package is no longer offered")
        if offer["price_pkr"] != body.expected_price_pkr:
            raise HTTPException(409, "The package price has changed. Reopen the package to review the new total.")
        if len(dates) != offer["sessions"]:
            raise HTTPException(400, "Choose exactly one date for every session in this package")
        if len({d.astimezone(PK).date() for d in dates}) != len(dates):
            raise HTTPException(400, "Choose a different day for each session")
        if dates[0] <= datetime.now(timezone.utc) or dates[-1] - dates[0] > timedelta(days=31):
            raise HTTPException(400, "Choose future dates within 31 days of the first session")
        if any(d.minute or d.second or d.microsecond for d in dates):
            raise HTTPException(400, "Sessions start on the hour and last 60 minutes")
        trainer = await db.trainers.find_one({"user_id": offer["trainer_id"]}, {"_id": 0})
        if not trainer or not trainer.get("available", True):
            raise HTTPException(400, "This trainer is not accepting requests")
        venue = None
        if offer["session_type"] == "in_person":
            if not trainer.get("venue_name") or not trainer.get("venue_address"):
                raise HTTPException(400, "The trainer must add a venue and address first")
            venue = {"name": trainer["venue_name"], "address": trainer["venue_address"], "city": trainer["city"]}
        pid = f"pkg_{uuid4().hex[:16]}"
        now = datetime.now(timezone.utc)
        row = {"package_booking_id": pid, "offer_id": offer["offer_id"], "request_id": body.request_id,
            "trainer_id": trainer["user_id"], "client_id": user["user_id"], "trainer_name": trainer["name"],
            "client_name": user["name"], "session_count": offer["sessions"], "session_type": offer["session_type"],
            "total_price_pkr": offer["price_pkr"], "status": "creating", "paid": False, "notes": body.notes.strip(),
            "created_at": now, "scheduled_at": dates, "training_venue": venue}
        prices = allocations(offer["price_pkr"], len(dates))
        async with calendar_lock(db, trainer["user_id"]):
            for date in dates:
                await ensure_slot_free(db, trainer["user_id"], date)
            try:
                await db.package_bookings.insert_one(row.copy())
                await db.bookings.insert_many([{"booking_id": f"bk_{uuid4().hex[:12]}", "package_booking_id": pid,
                    "package_session_index": i + 1, "package_session_count": len(dates), "trainer_id": trainer["user_id"],
                    "client_id": user["user_id"], "trainer_name": trainer["name"], "client_name": user["name"],
                    "session_type": offer["session_type"], "scheduled_at": date, "status": "pending", "paid": False,
                    "rate": prices[i], "training_venue": venue, "notes": body.notes.strip(), "created_at": now}
                    for i, date in enumerate(dates)])
                await db.package_bookings.update_one({"package_booking_id": pid}, {"$set": {"status": "pending"}})
            except Exception:
                await db.bookings.delete_many({"package_booking_id": pid})
                await db.package_bookings.delete_one({"package_booking_id": pid})
                raise
        tid = "th_" + "_".join(sorted([user["user_id"], trainer["user_id"]]))
        await db.threads.update_one({"thread_id": tid}, {"$setOnInsert": {"thread_id": tid,
            "participants": [user["user_id"], trainer["user_id"]], "created_at": now}}, upsert=True)
        row["status"] = "pending"
        return await package_out(db, row)

    @router.get("/package-bookings", response_model=list[PackageOut])
    async def my_packages(user=Depends(get_current_user)):
        field = "trainer_id" if user["role"] == "trainer" else "client_id"
        query = {} if user["role"] == "admin" else {field: user["user_id"]}
        rows = await db.package_bookings.find({**query, "status": {"$ne": "creating"}}, {"_id": 0}).sort("created_at", -1).to_list(500)
        return [await package_out(db, row) for row in rows]

    @router.get("/package-bookings/{package_id}", response_model=PackageOut)
    async def get_package(package_id: str, user=Depends(get_current_user)):
        return await package_out(db, await owned(package_id, user))

    @router.patch("/package-bookings/{package_id}", response_model=PackageOut)
    async def change_package(package_id: str, body: ActionIn, user=Depends(get_current_user)):
        row = await owned(package_id, user)
        if body.status in ("accepted", "rejected") and row["trainer_id"] != user["user_id"]:
            raise HTTPException(403, "Only the trainer can respond to a package request")
        if body.status == "cancelled" and row["client_id"] != user["user_id"]:
            raise HTTPException(403, "Only the client can cancel this request")
        async with calendar_lock(db, row["trainer_id"]):
            allowed = ["pending"] if body.status != "cancelled" else ["pending", "accepted"]
            result = await db.package_bookings.update_one({"package_booking_id": package_id, "status": {"$in": allowed}, "paid": False}, {"$set": {"status": body.status}})
            if not result.modified_count:
                raise HTTPException(409, "This request has changed. Paid packages cannot be cancelled here.")
            await db.bookings.update_many({"package_booking_id": package_id, "status": {"$in": ACTIVE}}, {"$set": {"status": body.status}})
        row["status"] = body.status
        return await package_out(db, row)

    @router.post("/package-bookings/{package_id}/pay", response_model=PackageOut)
    async def pay_package(package_id: str, user=Depends(get_current_user)):
        row = await owned(package_id, user)
        if row["client_id"] != user["user_id"]:
            raise HTTPException(403, "Only the booking client can record payment")
        async with calendar_lock(db, row["trainer_id"]):
            row = await owned(package_id, user)
            if not row.get("paid") and row["status"] != "accepted":
                raise HTTPException(409, "The trainer must accept this package first")
            if not row.get("paid"):
                await db.package_bookings.update_one({"package_booking_id": package_id}, {"$set": {
                    "status": "paid", "paid": True, "paid_at": datetime.now(timezone.utc),
                    "platform_fee": round(row["total_price_pkr"] * .10), "payment_mode": "preview"}})
            fees = allocations(round(row["total_price_pkr"] * .10), row["session_count"])
            prices = allocations(row["total_price_pkr"], row["session_count"])
            for i, fee in enumerate(fees):
                await db.bookings.update_one({"package_booking_id": package_id, "package_session_index": i + 1, "status": "accepted"}, {"$set": {
                    "paid": True, "status": "paid", "paid_at": datetime.now(timezone.utc), "platform_fee": fee, "trainer_earning": prices[i] - fee}})
        row.update(status="paid", paid=True)
        return await package_out(db, row)

    return router