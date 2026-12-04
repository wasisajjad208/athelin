"""The published rules are served by the API; any text update changes the version."""
import hashlib
import json

RULES_SECTIONS = [
    {"title": "Respect", "items": [
        "Treat every trainer, client, and staff member with courtesy.",
        "No harassment, threats, hate speech, or discrimination based on gender, religion, race, or body type.",
        "No cursing, slurs, or abusive language. Automated filters block inappropriate posts, comments, and messages.",
    ]},
    {"title": "Authenticity", "items": [
        "Use your real name and a real profile photo.",
        "Do not impersonate ATHLEN, Admin, or any staff account.",
        "No duplicate accounts or fake profiles. One person, one account.",
        "Trainers must display genuine certifications. False credentials are grounds for removal.",
    ]},
    {"title": "Payments & Sessions", "items": [
        "Sessions are only confirmed after payment clears. Unpaid bookings remain unconfirmed.",
        "Athlen charges trainers a 10% platform fee on completed sessions. Clients pay the session price.",
        "No off-platform payments during the first three completed sessions. Doing so may result in suspension.",
        "No-shows on either side impact ratings and may lead to removal.",
        "For in-person sessions, review the training venue before booking. Trainers must keep venue details accurate.",
    ]},
    {"title": "Privacy", "items": [
        "Phone numbers stay private by default. After three completed sessions either party can choose to share.",
        "Do not share another user's contact information, photos, or personal details without consent.",
        "Do not screenshot private conversations for public posting.",
    ]},
    {"title": "Community", "items": [
        "Keep community posts fitness-related, motivational, or educational.",
        "No spam, unsolicited advertising, or get-rich-quick schemes.",
        "Flag abusive content to the ATHLEN team so it can be reviewed.",
    ]},
    {"title": "Enforcement", "items": [
        "Athlen may remove comments, posts, or accounts that violate these rules.",
        "Repeated violations can lead to permanent removal. Fraud or safety issues may be reported to authorities.",
        "Acceptance applies to this version only. You will be asked to review and accept updated rules.",
    ]},
]
RULES_VERSION = "1-" + hashlib.sha256(json.dumps(RULES_SECTIONS, sort_keys=True).encode()).hexdigest()[:10]
RULES_UPDATED_AT = "2026-10-12"


def rules_status(user: dict) -> dict:
    accepted = user.get("accepted_rules_version")
    return {"accepted_rules_version": accepted, "rules_accepted_at": user.get("rules_accepted_at"),
            "current_rules_version": RULES_VERSION, "rules_acceptance_required": accepted != RULES_VERSION}