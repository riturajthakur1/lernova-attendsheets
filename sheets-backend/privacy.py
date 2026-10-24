"""Privacy requests and a fail-closed guardian consent review. No identity documents are uploaded."""
from datetime import datetime, timedelta, timezone
from typing import Literal
import hmac
import secrets
import os
from fastapi import Depends, Request
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from pymongo import ReturnDocument
from enterprise import uid, now, fail, safe

NOTICE_VERSION = "2026-10-24"
PURPOSE = "Account, class enrollment, attendance records and device verification; no advertising or profiling."

class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

class GuardianRequest(Input):
    child_email: EmailStr
    guardian_email: EmailStr
    action: Literal["consent", "withdraw"] = "consent"

class GuardianVerify(GuardianRequest):
    code: str = Field(pattern=r"^\d{6}$")
    adult_guardian: bool
    consent: bool

class Review(Input):
    decision: Literal["approved", "rejected"]
    verified_adult_and_relationship: bool = False
    verification_method: str = Field(default="", max_length=120)
    verification_reference: str = Field(default="", max_length=120)

class PrivacyRequest(Input):
    kind: Literal["access", "correction", "erasure", "withdrawal", "nomination", "grievance"]
    message: str = Field(min_length=10, max_length=2000)

class Resolve(Input):
    status: Literal["in_review", "completed", "declined"]
    response: str = Field(min_length=10, max_length=2000)


def approved_guardian(service, child_email, guardian_email=None):
    query = {"child_email": str(child_email).lower(), "status": "approved"}
    if guardian_email:
        query["guardian_email"] = str(guardian_email).lower()
    return service.db.guardian_consents.find_one(query)


def require_child_consent(service, account):
    if account.get('role') == 'student' and not account.get('privacy', {}).get('age_band') and os.getenv('APP_ENV') == 'production':
        fail(403, "Age eligibility and any required guardian consent must be reviewed before using this account in production. Contact privacy support.")
    if account.get("privacy", {}).get("age_band") == "under18":
        consent = service.db.guardian_consents.find_one({"id": account["privacy"].get("guardian_consent_id"), "child_email": account["email"], "status": "approved"})
        if not consent or consent["id"] != account["privacy"].get("guardian_consent_id"):
            fail(403, "Guardian consent is required. Contact Lernova privacy support.")


def register_privacy(app, service, authenticated, send_guardian_code):
    service.db.guardian_consents.create_index("id", unique=True)
    service.db.privacy_challenges.create_index("expires_at", expireAfterSeconds=0)
    service.db.privacy_requests.create_index("id", unique=True)

    def guardian_key(child, parent, action):
        return service.otp_digest(child + ":" + parent, action)

    def public_consent(row):
        return {key: safe(row[key]) for key in ("id", "child_email", "guardian_email", "status", "created_at", "updated_at", "notice_version", "purpose", "verification_method", "verification_reference") if key in row}

    @app.post("/privacy/guardian/request")
    def request_code(payload: GuardianRequest, request: Request):
        child, parent = str(payload.child_email).lower(), str(payload.guardian_email).lower()
        if child == parent:
            fail(422, "Use the parent or lawful guardian's own email address.")
        service.rate_limit("guardian-ip:" + (request.client.host if request.client else "unknown"), 5)
        service.rate_limit("guardian-mail:" + parent, 3)
        code = ''.join(secrets.choice('0123456789') for _ in range(6))
        key = guardian_key(child, parent, payload.action)
        service.db.privacy_challenges.replace_one({"_id": key}, {"_id": key, "code_hash": service.otp_digest(key, code), "attempts": 0, "expires_at": datetime.now(timezone.utc) + timedelta(minutes=10)}, upsert=True)
        if not send_guardian_code(parent, child, code, payload.action):
            service.db.privacy_challenges.delete_one({"_id": key})
            fail(503, "Unable to send the guardian code. Please try later.")
        return {"message": "A code has been sent to the guardian. Email confirmation alone does not approve consent."}

    @app.post("/privacy/guardian/verify")
    def verify_guardian(payload: GuardianVerify):
        child, parent = str(payload.child_email).lower(), str(payload.guardian_email).lower()
        if not payload.adult_guardian or not payload.consent:
            fail(422, "An adult parent or lawful guardian must confirm this request.")
        key = guardian_key(child, parent, payload.action)
        row = service.db.privacy_challenges.find_one_and_update({"_id": key, "attempts": {"$lt": 5}, "expires_at": {"$gt": datetime.now(timezone.utc)}}, {"$inc": {"attempts": 1}}, return_document=ReturnDocument.AFTER)
        if not row or not hmac.compare_digest(row['code_hash'], service.otp_digest(key, payload.code)):
            fail(400, "The guardian code is incorrect or expired.")
        consumed = service.db.privacy_challenges.delete_one({"_id": key, "code_hash": row['code_hash']})
        if consumed.deleted_count != 1:
            fail(409, "This code has already been used.")
        existing = service.db.guardian_consents.find_one({"child_email": child, "guardian_email": parent})
        if payload.action == "withdraw":
            if existing:
                service.db.guardian_consents.update_many({"child_email": child, "guardian_email": parent}, {"$set": {"status": "withdrawn", "updated_at": now()}})
                service.db.students.update_many({"email": child, "privacy.guardian_consent_id": existing['id']}, {"$inc": {"token_version": 1}})
            return {"message": "Withdrawal recorded. Processing requiring this consent is paused; contact privacy support about retained educational records."}
        if existing and existing.get('status') == 'approved':
            return {"message": "This guardian consent is already approved."}
        identifier = existing['id'] if existing else uid()
        service.db.guardian_consents.update_one({"id": identifier}, {"$set": {"child_email": child, "guardian_email": parent, "status": "email_verified", "notice_version": NOTICE_VERSION, "purpose": PURPOSE, "updated_at": now()}, "$setOnInsert": {"id": identifier, "created_at": now()}}, upsert=True)
        return {"message": "Guardian email confirmed. Lernova must verify adult identity/age and parental or lawful guardian relationship before student sign-up is enabled."}

    @app.get("/privacy/requests")
    def requests(account=Depends(authenticated)):
        rows = service.db.privacy_requests.find({"account_id": account['id']}, {"_id": 0, "account_id": 0, "email": 0}).sort("created_at", -1).limit(100)
        return {"requests": list(rows)}

    @app.post("/privacy/requests")
    def create_request(payload: PrivacyRequest, account=Depends(authenticated)):
        service.rate_limit("privacy-request:" + account['id'], 5, 86400)
        record = {"id": uid(), "account_id": account['id'], "email": account['email'], "kind": payload.kind, "message": payload.message.strip(), "status": "received", "created_at": now(), "updated_at": now()}
        service.db.privacy_requests.insert_one(record.copy())
        service.audit(account, 'privacy.request.created', record['id'])
        return {"id": record['id'], "message": "Request received. Track its status here or contact lernova.attendsheets@gmail.com. Grievances are addressed within 90 days."}

    @app.get("/super-admin/privacy")
    def review_queue(account=Depends(authenticated)):
        service.require(account, {'super_admin'})
        guardians = service.db.guardian_consents.find({"status": "email_verified"}).sort("updated_at", 1).limit(100)
        requests = service.db.privacy_requests.find({"status": {"$in": ['received', 'in_review']}}, {"_id": 0}).sort("created_at", 1).limit(100)
        return {"guardians": [public_consent(row) for row in guardians], "requests": list(requests), "guardian_verification_enabled": os.getenv('GUARDIAN_VERIFICATION_ENABLED', 'false').lower() == 'true'}

    @app.patch("/super-admin/privacy/guardians/{identifier}")
    def review(identifier: str, payload: Review, account=Depends(authenticated)):
        service.require(account, {'super_admin'})
        if payload.decision == 'approved':
            if os.getenv('GUARDIAN_VERIFICATION_ENABLED', 'false').lower() != 'true':
                fail(503, "Guardian approvals are disabled until a reliable age/identity and relationship verification process is configured.")
            if not payload.verified_adult_and_relationship or len(payload.verification_method.strip()) < 10 or len(payload.verification_reference.strip()) < 6:
                fail(422, "Record a reliable verification method and non-identifying reference after checking adult age/identity and guardian relationship. Email alone is insufficient.")
        row = service.db.guardian_consents.find_one_and_update({"id": identifier, "status": 'email_verified'}, {"$set": {"status": payload.decision, "reviewed_by": account['id'], "updated_at": now(), "verification_method": payload.verification_method.strip(), "verification_reference": payload.verification_reference.strip()}}, return_document=ReturnDocument.AFTER)
        if not row: fail(404, "Pending guardian request not found.")
        service.audit(account, 'guardian.' + payload.decision, identifier)
        return {"consent": public_consent(row)}

    @app.patch("/super-admin/privacy/requests/{identifier}")
    def resolve(identifier: str, payload: Resolve, account=Depends(authenticated)):
        service.require(account, {'super_admin'})
        changed = service.db.privacy_requests.update_one({"id": identifier}, {"$set": {"status": payload.status, "response": payload.response.strip(), "updated_at": now()}})
        if not changed.matched_count: fail(404, "Privacy request not found.")
        service.audit(account, 'privacy.request.' + payload.status, identifier)
        return {"success": True}
