"""Launch RSVP and guest management. Price eligibility is assigned once per account."""
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from pymongo import ReturnDocument

LAUNCH_ID = "evt_launch_2026"
LAUNCH_POLICY = "25-percent-first-25-v1"


class EventOut(BaseModel):
    event_id: str
    title: str
    subtitle: str = ""
    description: str = ""
    city: str = ""
    venue: str = "Venue to be announced"
    cover_image: Optional[str] = None
    starts_at: Optional[datetime] = None
    price_pkr: int = 0
    attendees_count: int = 0
    going: bool = False
    announcement_target: int = 100
    threshold_reached: bool = False
    discount_percent: int = 25
    discount_limit: int = 25
    early_spots_left: int = 25
    my_discount_percent: int = 0
    my_ticket_price_pkr: int = 0
    rsvp_position: Optional[int] = None


class RsvpIn(BaseModel):
    going: bool


class GuestOut(BaseModel):
    user_id: str
    name: str
    email: str
    role: str
    position: int
    rsvped_at: Optional[datetime] = None
    discount_percent: int
    ticket_price_pkr: int


class GuestsOut(BaseModel):
    event: EventOut
    guests: list[GuestOut]
    total: int
    offset: int
    limit: int


class AnnouncementIn(BaseModel):
    starts_at: datetime
    venue: str = Field(min_length=3, max_length=200)


def ledger(event: dict) -> list[dict]:
    if "rsvp_ledger" in event:
        return event["rsvp_ledger"]
    # Preserve the stored order of legacy RSVPs without inventing timestamps.
    return [{"user_id": uid, "position": i + 1, "rsvped_at": None}
            for i, uid in enumerate(dict.fromkeys(event.get("attendees", [])))]


def event_out(event: dict, user_id: Optional[str] = None) -> EventOut:
    history = ledger(event)
    attendees = set(event.get("attendees", []))
    going = user_id in attendees if user_id else False
    receipt = next((row for row in history if row["user_id"] == user_id), None)
    limit = event.get("discount_limit", 25)
    percent = event.get("discount_percent", 25)
    discount = percent if going and receipt and receipt["position"] <= limit else 0
    price = event.get("price_pkr", 0)
    target = event.get("announcement_target", 100)
    return EventOut(
        event_id=event["event_id"], title=event["title"], subtitle=event.get("subtitle", ""),
        description=event.get("description", ""), city=event.get("city", ""), venue=event.get("venue", "Venue to be announced"),
        cover_image=event.get("cover_image"), starts_at=event.get("starts_at"), price_pkr=price,
        attendees_count=len(attendees), going=going, announcement_target=target,
        threshold_reached=len(attendees) >= target, discount_percent=percent, discount_limit=limit,
        early_spots_left=max(0, limit - len(history)), my_discount_percent=discount,
        my_ticket_price_pkr=round(price * (100 - discount) / 100),
        rsvp_position=receipt["position"] if going and receipt else None,
    )


async def seed_launch_event(db):
    await db.events.update_one({"event_id": LAUNCH_ID}, {"$setOnInsert": {
        "event_id": LAUNCH_ID, "attendees": [], "city": "Karachi",
        "created_at": datetime.now(timezone.utc),
    }}, upsert=True)
    # One-time policy update, never reset guest data or a subsequently announced date.
    await db.events.update_one({"event_id": LAUNCH_ID, "launch_policy": {"$ne": LAUNCH_POLICY}}, {"$set": {
        "launch_policy": LAUNCH_POLICY, "title": "Launch party coming soon",
        "subtitle": "We’ll announce the party date once we reach 100 guests.",
        "description": "Meet the Athlen community. Tickets are PKR 5,000. The first 25 RSVPs receive 25% off their ticket price.",
        "venue": "Venue to be announced", "starts_at": None,
        "price_pkr": 5000, "discount_percent": 25, "discount_limit": 25, "announcement_target": 100,
    }})
    rows = await db.events.find({"rsvp_ledger": {"$exists": False}}, {"_id": 0}).to_list(1000)
    for row in rows:
        await db.events.update_one({"event_id": row["event_id"], "rsvp_ledger": {"$exists": False}}, {"$set": {"rsvp_ledger": ledger(row)}})


def build_event_router(db, get_current_user):
    router = APIRouter()

    async def get_event(event_id: str) -> dict:
        event = await db.events.find_one({"event_id": event_id}, {"_id": 0})
        if not event:
            raise HTTPException(404, "Event not found")
        return event

    async def admin_user(user=Depends(get_current_user)):
        if user["role"] != "admin":
            raise HTTPException(403, "Admin access required")
        return user

    async def set_rsvp(event_id: str, user_id: str, going: bool) -> EventOut:
        event = await get_event(event_id)
        await db.events.update_one({"event_id": event_id, "rsvp_ledger": {"$exists": False}}, {"$set": {"rsvp_ledger": ledger(event)}})
        if going:
            receipt = {"user_id": user_id, "position": {"$add": [{"$size": "$rsvp_ledger"}, 1]}, "rsvped_at": datetime.now(timezone.utc)}
            # One atomic document update orders simultaneous RSVPs and prevents duplicates.
            update = [{"$set": {
                "attendees": {"$setUnion": [{"$ifNull": ["$attendees", []]}, [user_id]]},
                "rsvp_ledger": {"$cond": [{"$in": [user_id, "$rsvp_ledger.user_id"]}, "$rsvp_ledger", {"$concatArrays": ["$rsvp_ledger", [receipt]]}]},
            }}]
        else:
            update = {"$pull": {"attendees": user_id}}
        fresh = await db.events.find_one_and_update({"event_id": event_id}, update, projection={"_id": 0}, return_document=ReturnDocument.AFTER)
        if not fresh:
            raise HTTPException(404, "Event not found")
        return event_out(fresh, user_id)

    @router.get("/events", response_model=list[EventOut])
    async def list_events(request: Request):
        user_id = None
        if request.headers.get("Authorization", "").startswith("Bearer "):
            user_id = (await get_current_user(request))["user_id"]
        rows = await db.events.find({}, {"_id": 0}).sort("created_at", -1).to_list(100)
        return [event_out(row, user_id) for row in rows]

    @router.put("/events/{event_id}/rsvp", response_model=EventOut)
    async def update_rsvp(event_id: str, body: RsvpIn, user=Depends(get_current_user)):
        return await set_rsvp(event_id, user["user_id"], body.going)

    @router.post("/events/{event_id}/rsvp", response_model=EventOut)
    async def legacy_toggle_rsvp(event_id: str, user=Depends(get_current_user)):
        event = await get_event(event_id)
        return await set_rsvp(event_id, user["user_id"], user["user_id"] not in event.get("attendees", []))

    @router.get("/admin/events", response_model=list[EventOut])
    async def admin_events(user=Depends(admin_user)):
        rows = await db.events.find({}, {"_id": 0}).sort("created_at", -1).to_list(100)
        return [event_out(row) for row in rows]

    @router.get("/admin/events/{event_id}/attendees", response_model=GuestsOut)
    async def attendees(event_id: str, q: str = "", offset: int = Query(0, ge=0), limit: int = Query(50, ge=1, le=100), user=Depends(admin_user)):
        event = await get_event(event_id)
        active = set(event.get("attendees", []))
        users = await db.users.find({"user_id": {"$in": list(active)}}, {"_id": 0, "user_id": 1, "name": 1, "email": 1, "role": 1}).to_list(None)
        by_id = {row["user_id"]: row for row in users}
        guests = []
        for receipt in ledger(event):
            if receipt["user_id"] not in active:
                continue
            account = by_id.get(receipt["user_id"], {"user_id": receipt["user_id"], "name": "Deleted account", "email": "", "role": "unknown"})
            if q.strip().lower() not in f"{account['name']} {account['email']}".lower():
                continue
            discount = event.get("discount_percent", 25) if receipt["position"] <= event.get("discount_limit", 25) else 0
            guests.append(GuestOut(**account, position=receipt["position"], rsvped_at=receipt.get("rsvped_at"), discount_percent=discount,
                                   ticket_price_pkr=round(event.get("price_pkr", 0) * (100 - discount) / 100)))
        guests.sort(key=lambda row: row.position)
        return GuestsOut(event=event_out(event), guests=guests[offset:offset + limit], total=len(guests), offset=offset, limit=limit)

    @router.patch("/admin/events/{event_id}/announcement", response_model=EventOut)
    async def announce(event_id: str, body: AnnouncementIn, user=Depends(admin_user)):
        event = await get_event(event_id)
        if len(set(event.get("attendees", []))) < event.get("announcement_target", 100):
            raise HTTPException(400, "The date can be announced once 100 guests have RSVP’d.")
        if body.starts_at.tzinfo is None or body.starts_at <= datetime.now(timezone.utc):
            raise HTTPException(400, "Choose a future date with a timezone.")
        if not body.venue.strip():
            raise HTTPException(400, "Enter the event venue.")
        fresh = await db.events.find_one_and_update({"event_id": event_id}, {"$set": {
            "starts_at": body.starts_at, "venue": body.venue.strip(), "announcement_released": True,
        }}, projection={"_id": 0}, return_document=ReturnDocument.AFTER)
        return event_out(fresh)

    return router