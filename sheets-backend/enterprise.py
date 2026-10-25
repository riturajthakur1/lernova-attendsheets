"""Tenant-aware application services. No accounts or sample data are created at startup.

Legacy attendance remains in the existing users/students/classes/enrollments collections.
All privilege and tenancy decisions below use the stored account, never client claims.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import secrets
import time
import uuid
from contextlib import contextmanager, ExitStack
from datetime import datetime, timedelta, timezone
from typing import Any, Literal

from fastapi import Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, EmailStr, Field, ValidationError
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError
from institution_structure import InstitutionStructure, canonical_type, register_institution_structure
from student_identity import roster_student_entries, workspace_student_count


PASSWORD_HASH_ITERATIONS = 600_000
# Perform password work for unknown accounts too; the value is never an account credential.
DUMMY_PASSWORD_HASH = f"pbkdf2_sha256${PASSWORD_HASH_ITERATIONS}$unregistered-account$" + "0" * 64


PLANS = {
    "free": {"id": "free", "name": "Free", "limits": {"max_classes": 5, "max_students_per_class": 35, "max_teachers": 1, "max_dept_dashboards": 0, "custom_pdf_branding": False}},
    "pro": {"id": "pro", "name": "Teacher Pro", "limits": {"max_classes": None, "max_students_per_class": 100, "max_teachers": 1, "max_dept_dashboards": 0, "custom_pdf_branding": False}},
    "std": {"id": "std", "name": "Standard", "limits": {"max_classes": None, "max_students_per_class": 250, "max_teachers": 75, "max_dept_dashboards": 5, "custom_pdf_branding": False}},
    "premium": {"id": "premium", "name": "Premium", "limits": {"max_classes": None, "max_students_per_class": None, "max_teachers": None, "max_dept_dashboards": None, "custom_pdf_branding": True}},
}
MANAGERS = {"owner", "hod"}
ACTIVE = {None, "active"}
ACCOUNT_FIELDS = {"id", "email", "name", "role", "institution_id", "department_id", "batch_id", "linked_teacher_id", "profile", "status", "plan_tier", "created_at", "verified"}
SETTINGS_FIELDS = {"name", "attendance_threshold", "late_threshold", "notification_email", "timezone", "absence_reasons_enabled", "allow_teacher_exports", "pdf_title", "pdf_footer"}


def now():
    return datetime.now(timezone.utc).isoformat()


def uid():
    return str(uuid.uuid4())


def safe(value):
    if isinstance(value, dict):
        return {k: safe(v) for k, v in value.items() if k not in {"_id", "_absence_source_hash", "password", "code_hash", "token_version", "_session_device_id", "_session_device_pending"}}
    if isinstance(value, (tuple, list)):
        return [safe(v) for v in value]
    if isinstance(value, datetime):
        return value.isoformat()
    return value


def account_public(account):
    return {k: safe(v) for k, v in account.items() if k in ACCOUNT_FIELDS}


def fail(status, message):
    raise HTTPException(status_code=status, detail=message)


def text(value, label, maximum=200, required=True):
    if not isinstance(value, str) or len(value.strip()) > maximum or (required and not value.strip()):
        fail(422, f"Enter a valid {label} (maximum {maximum} characters).")
    return value.strip()


def fields(payload, allowed):
    if not isinstance(payload, dict) or any(not isinstance(key, str) for key in payload):
        fail(422, "Expected an object with named fields.")
    unknown = set(payload) - set(allowed)
    if unknown:
        fail(422, "Unsupported fields: " + ", ".join(sorted(unknown)))


def parse(model, **data):
    try:
        return model(**data)
    except ValidationError:
        fail(422, "Check the supplied name, email, password and required fields.")


def attendance_entries(student):
    """Read supported old and current sheet formats without trusting malformed old data."""
    attendance = student.get("attendance")
    if not isinstance(attendance, dict):
        return
    for date, entry in attendance.items():
        try:
            datetime.strptime(date, "%Y-%m-%d")
        except (ValueError, TypeError):
            continue
        if isinstance(entry, dict) and "sessions" in entry:
            sessions = entry["sessions"] if isinstance(entry["sessions"], list) else []
        else:
            sessions = [{"id": "day", "name": "Daily attendance", "status": entry.get("status") if isinstance(entry, dict) else entry, "count": entry.get("count", 1) if isinstance(entry, dict) else 1}]
        yield date, [session for session in sessions if isinstance(session, dict)]


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Signup(StrictModel):
    email: EmailStr
    name: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=10, max_length=128)
    role: str
    join_code: str | None = Field(default=None, max_length=60)
    department_code: str | None = Field(default=None, max_length=60)
    batch_code: str | None = Field(default=None, max_length=60)
    profile: dict = Field(default_factory=dict)
    institution_details: dict | None = None
    age_band: Literal["adult", "under18"] | None = None
    guardian_email: EmailStr | None = None
    device_id: str | None = Field(default=None, max_length=200)
    device_info: dict | str | None = None


class Login(StrictModel):
    remember_me: bool = False
    email: EmailStr
    password: str = Field(max_length=128)
    role: str = "teacher"
    device_id: str | None = Field(default=None, max_length=200)
    device_info: dict | str | None = None


class Verify(StrictModel):
    email: EmailStr
    code: str = Field(min_length=6, max_length=6)


class Email(StrictModel):
    email: EmailStr


class CodeCheck(StrictModel):
    code: str | None = Field(default=None, min_length=4, max_length=60)
    department_code: str | None = Field(default=None, max_length=60)
    batch_code: str | None = Field(default=None, max_length=60)
    role: str = "student"


class EnterpriseService:
    def __init__(self, manager, hash_password, check_password, token, cookie, mail):
        self.manager = manager
        self.db = manager.db
        self.hash_password = hash_password
        self.check_password = check_password
        self.token = token
        self.cookie = cookie
        self.mail = mail
        self.db.enterprise_codes.create_index("code", unique=True)
        self.db.enterprise_limits.create_index("expires_at", expireAfterSeconds=0)
        self.db.attendance_derivations.create_index("expires_at", expireAfterSeconds=0)
        self.db.enterprise_signup.create_index("cleanup_at", expireAfterSeconds=0)
        for name in ("institutions", "departments", "absence_reasons", "enterprise_device_requests", "super_admins", "plan_overrides"):
            self.db[name].create_index("id", unique=True)
        self.db.super_admins.create_index("email", unique=True)
        self.db.departments.create_index([("institution_id", 1), ("parent_id", 1)])
        self.db.absence_reasons.create_index([("student_id", 1), ("active", 1), ("status", 1)])
        self.db.enterprise_audit.create_index([("institution_id", 1), ("created_at", -1)])
        self.db.enterprise_audit.create_index("expires_at", expireAfterSeconds=0)
        self.structure = InstitutionStructure(self)

    def current_user(self, email):
        cached = getattr(email, "account", None)
        if cached:
            return cached
        for name in ("users", "students", "super_admins"):
            account = self.db[name].find_one({"email": str(email).lower()})
            if account:
                account.setdefault("role", "student" if name == "students" else "teacher")
                return account
        fail(401, "Account not found. Please sign in again.")

    def collection(self, account):
        return self.db["students" if account["role"] == "student" else "super_admins" if account["role"] == "super_admin" else "users"]

    def account_by_id(self, identifier):
        if not isinstance(identifier, str) or not identifier or len(identifier) > 200:
            fail(422, "Choose a valid account identifier.")
        for collection in ("users", "students", "super_admins"):
            item = self.db[collection].find_one({"id": identifier})
            if item:
                item.setdefault("role", "student" if collection == "students" else "teacher")
                return item
        fail(404, "Account not found.")

    def validate_active(self, account):
        from privacy import require_child_consent
        require_child_consent(self, account)
        if account.get("status") not in ACTIVE:
            fail(403, "This account is suspended. Contact your administrator.")
        if account.get("institution_id"):
            institution = self.db.institutions.find_one({"id": account["institution_id"]})
            if not institution or institution.get("status") not in ACTIVE:
                fail(403, "This institution is unavailable. Contact its owner.")

    def enrich_user(self, account):
        result = account_public(account)
        result["role"] = account.get("role", "teacher")
        result["plan"] = self.plan(account)
        return result

    def require(self, account, roles):
        self.validate_active(account)
        if account.get("role") not in roles:
            fail(403, "Your account cannot perform this action.")

    def department_ids(self, account):
        if not account.get("institution_id"):
            return set()
        rows = list(self.db.departments.find({"institution_id": account["institution_id"]}))
        if account["role"] == "owner":
            return {row["id"] for row in rows}
        if account["role"] != "hod" or not account.get("department_id"):
            return {account["department_id"]} if account.get("department_id") else set()
        result = {account["department_id"]}
        while True:
            expanded = result | {row["id"] for row in rows if row.get("parent_id") in result}
            if expanded == result:
                return result
            result = expanded

    def department(self, account, identifier, allow_none=False):
        if not identifier and allow_none and account["role"] == "owner":
            return None
        if not isinstance(identifier, str) or not identifier or len(identifier) > 200:
            fail(422, "Choose a valid department identifier.")
        item = self.db.departments.find_one({"id": identifier, "institution_id": account.get("institution_id")})
        if not item or identifier not in self.department_ids(account):
            fail(404, "Department not found in your workspace.")
        return item

    def class_filter(self, account):
        role = account["role"]
        if role == "owner":
            return {"institution_id": account.get("institution_id") or "__none__"}
        if role == "hod":
            return {"institution_id": account.get("institution_id"), "department_id": {"$in": list(self.department_ids(account))}}
        if role == "teacher":
            return {"teacher_id": account["id"], "institution_id": account.get("institution_id")}
        if role == "student":
            identifiers = [str(row["class_id"]) for row in self.db.enrollments.find({"student_id": account["id"], "status": "active"})]
            values = identifiers + [int(identifier) for identifier in identifiers if identifier.isdigit()]
            query = {"id": {"$in": values}}
            if account.get("institution_id"):
                query["institution_id"] = account["institution_id"]
            elif account.get("linked_teacher_id"):
                query["teacher_id"] = account["linked_teacher_id"]
            return query
        return {"id": {"$in": []}}

    def scoped_class(self, account, identifier):
        item = self.db.classes.find_one({"$and": [self.class_filter(account), {"$or": [{"id": identifier}, {"id": int(identifier) if str(identifier).isdigit() else identifier}]}]})
        if not item:
            fail(404, "Class not found in your workspace.")
        return item

    def scoped_person(self, account, identifier):
        item = self.account_by_id(identifier)
        if account["id"] == identifier:
            return item
        if account["role"] in MANAGERS and account.get("institution_id") and item.get("institution_id") == account["institution_id"]:
            if account["role"] == "owner" or item.get("department_id") in self.department_ids(account):
                return item
        if account["role"] == "teacher" and item["role"] == "student":
            classes = list(self.db.classes.find(self.class_filter(account), {"id": 1}))
            if item.get("linked_teacher_id") == account["id"] or self.db.enrollments.find_one({"student_id": identifier, "class_id": {"$in": [str(c["id"]) for c in classes]}, "status": "active"}):
                return item
        fail(404, "Account not found in your workspace.")

    def plan(self, account):
        tier = account.get("plan_tier", "free")
        if account.get("institution_id"):
            institution = self.db.institutions.find_one({"id": account["institution_id"]}) or {}
            tier = institution.get("plan_tier", "std")
        base = PLANS.get(tier, PLANS["free"])
        override = self.db.plan_overrides.find_one({"id": tier}) or {}
        return {"id": base["id"], "name": base["name"], "limits": {**base["limits"], **override.get("limits", {})}, "payments_enabled": False}

    @contextmanager
    def lock(self, key):
        """Short Mongo lease serializes quotas and uniqueness across application workers."""
        token = uid()
        acquired = False
        for _ in range(30):
            timestamp = time.time()
            try:
                row = self.db.enterprise_locks.find_one_and_update({"_id": key, "$or": [{"expires": {"$lt": timestamp}}, {"token": token}]}, {"$set": {"token": token, "expires": timestamp + 30}}, upsert=True, return_document=ReturnDocument.AFTER)
                acquired = row.get("token") == token
            except DuplicateKeyError:
                pass
            if acquired:
                break
            time.sleep(0.02)
        if not acquired:
            fail(409, "Another update is in progress. Please retry.")
        try:
            yield
        finally:
            self.db.enterprise_locks.delete_one({"_id": key, "token": token})

    def rate_limit(self, key, limit=10, window=900):
        identifier = hashlib.sha256(f"{key}:{int(time.time() // window)}".encode()).hexdigest()
        row = self.db.enterprise_limits.find_one_and_update({"_id": identifier}, {"$inc": {"count": 1}, "$setOnInsert": {"expires_at": datetime.now(timezone.utc) + timedelta(seconds=window * 2)}}, upsert=True, return_document=ReturnDocument.AFTER)
        if row["count"] > limit:
            raise HTTPException(429, "Too many attempts. Please try again later.", headers={"Retry-After": str(window)})

    def audit(self, account, action, target, **details):
        self.db.enterprise_audit.insert_one({"id": uid(), "institution_id": account.get("institution_id"), "actor_id": account["id"], "actor_email": account["email"], "action": action, "target": str(target), "details": details, "created_at": now(), "expires_at": datetime.now(timezone.utc) + timedelta(days=366)})

    def create_code(self, kind, entity_id, label, institution_id=None, **extra):
        identifier = f"{kind}:{entity_id}"
        old = self.db.enterprise_codes.find_one({"_id": identifier})
        if old:
            return safe(old)
        alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
        code = {"id": identifier, "code": "".join(secrets.choice(alphabet) for _ in range(12)), "kind": kind, "entity_id": str(entity_id), "label": label, "institution_id": institution_id, "created_at": now(), **extra}
        self.db.enterprise_codes.update_one({"_id": identifier}, {"$setOnInsert": code}, upsert=True)
        return safe(self.db.enterprise_codes.find_one({"_id": identifier}))

    def find_code(self, code):
        value = re.sub(r"[\s-]", "", str(code)).upper()
        item = self.db.enterprise_codes.find_one({"code": value})
        if not item or item.get("revoked") or (item.get("expires_at") and item["expires_at"] < now()) or item.get("consumed_by"):
            fail(400, "This code is invalid or has expired.")
        if item.get("institution_id"):
            tenant = self.db.institutions.find_one({"id": item["institution_id"], "status": "active"})
            if not tenant:
                fail(400, "This institution is not accepting members.")
        return item

    def provision_teacher(self, account):
        if account.get("role", "teacher") == "teacher":
            return self.create_code("teacher", account["id"], account["name"], account.get("institution_id"))

    def batch_context(self, department_code, batch_code):
        department = self.find_code(text(department_code, 'department code', 60))
        batch = self.find_code(text(batch_code, 'batch code', 60))
        if department['kind'] != 'department' or batch['kind'] != 'batch':
            fail(422, 'Enter a Department Code and a Batch Code.')
        root = self.db.departments.find_one({'id': department['entity_id'], 'institution_id': department['institution_id']})
        unit = self.structure.units.find_one({'id': batch['entity_id'], 'kind': 'batch', 'institution_id': department['institution_id'], 'department_id': department['entity_id']})
        if not root or not unit or batch.get('institution_id') != department['institution_id']:
            fail(422, 'The batch must belong to the selected department and institution.')
        return {'institution_id': department['institution_id'], 'department_id': root['id'], 'batch_id': unit['id']}

    def sync_batch_enrollment(self, student, only_class_id=None):
        if student.get('role') != 'student' or not student.get('institution_id') or not student.get('batch_id'):
            return []
        with self.lock('student-enrollments:' + student['id']):
            # Membership may have been revoked while this request waited for the lease.
            student = self.account_by_id(student['id'])
            return self._sync_batch_enrollment(student, only_class_id)

    def _sync_batch_enrollment(self, student, only_class_id=None):
        """Idempotent reconciliation also picks up courses assigned after joining."""
        if student.get('role') != 'student' or not student.get('institution_id') or not student.get('batch_id'):
            return []
        pending = []
        query = {key: student[key] for key in ('institution_id', 'department_id', 'batch_id')}
        if only_class_id is not None:
            query['id'] = only_class_id
        active = {str(row['class_id']) for row in self.db.enrollments.find({'student_id': student['id'], 'status': 'active'}, {'class_id': 1})}
        for item in self.db.classes.find(query):
            if str(item['id']) in active:
                continue
            with self.lock('enrollment:' + str(item['id'])):
                if self.db.enrollments.find_one({'student_id': student['id'], 'class_id': str(item['id']), 'status': 'active'}):
                    continue
                current = self.db.classes.find_one({'_id': item['_id']})
                if not current:
                    continue
                try:
                    self.validate_enrollment(student, current)
                    self.manager.enroll_student(student['id'], current['id'], {
                        'rollNo': str(student.get('profile', {}).get('roll_number', '')), 'custom_fields': {}})
                except HTTPException as error:
                    if error.status_code not in {403, 409}:
                        raise
                    pending.append({'class_name': item['name'], 'reason': str(error.detail)})
        return pending

    def sync_batch_class(self, item):
        if not item.get('institution_id') or not item.get('batch_id'):
            return
        for student in self.db.students.find({**{key: item[key] for key in ('institution_id', 'department_id', 'batch_id')}, 'status': 'active'}):
            self.sync_batch_enrollment(student, item['id'])

    def join_context(self, role, code, email=None, department_code=None, batch_code=None):
        if department_code or batch_code:
            if role != 'student' or code:
                fail(422, 'Students join an institution with Department and Batch codes only.')
            return self.batch_context(department_code, batch_code)
        if not code:
            if role in {"student", "hod"}:
                fail(422, "A valid teacher, institution, or invitation code is required.")
            return {}
        item = self.find_code(code)
        if role == "owner":
            fail(422, "Institution owners create a new institution without a join code.")
        if item["kind"] == "invitation":
            if item.get("role") != role or (email and item.get("email") != email):
                fail(403, "This invitation is for a different account or role.")
            if item.get("department_id") and not self.db.departments.find_one({"id": item["department_id"], "institution_id": item["institution_id"]}):
                fail(400, "This invitation's department is no longer available.")
            return {"institution_id": item["institution_id"], "department_id": item.get("department_id"), "invitation_id": item["id"]}
        if role == "hod":
            fail(403, "Department administrators need an owner-issued invitation.")
        if item["kind"] in {"institution", "department"}:
            if role == 'student':
                fail(422, 'Use both your Department Code and Batch Code to join.')
            return {"institution_id": item["institution_id"], "department_id": item.get("department_id")}
        if role == "student" and item["kind"] == "teacher":
            teacher = self.account_by_id(item["entity_id"])
            self.validate_active(teacher)
            if teacher.get("institution_id"):
                fail(400, "Use your institution code to join this institution.")
            return {"linked_teacher_id": teacher["id"]}
        fail(400, "This code cannot be used for the selected account type.")

    def validate_profile(self, profile):
        fields(profile, {"phone", "roll_number", "admission_number", "year", "section", "course", "designation", "employee_id", "department", "address"})
        return {k: text(v, k.replace("_", " "), 300, False) for k, v in profile.items()}

    def otp_digest(self, email, code):
        key = os.environ.get("SECRET_KEY", "")
        if not key:
            fail(503, "Authentication is not configured.")
        return hmac.new(key.encode(), f"enterprise:{email}:{code}".encode(), hashlib.sha256).hexdigest()

    def issue_verification(self, data):
        code = f"{secrets.randbelow(1000000):06d}"
        email = data["email"]
        self.db.enterprise_signup.update_one({"_id": email}, {"$set": {**data, "code_hash": self.otp_digest(email, code), "expires_at": time.time() + 600, "cleanup_at": datetime.now(timezone.utc) + timedelta(days=1), "attempts": 0, "created_at": now()}}, upsert=True)
        if not self.mail(email, code, data["name"]):
            self.db.enterprise_signup.delete_one({"_id": email, "code_hash": self.otp_digest(email, code)})
            fail(503, "Verification email could not be sent. Please try again later.")

    def authenticate_response(self, account, response, device_pending=False, device_id=None, persistent=False):
        # Bind issuance to the identity/version whose credentials were verified.
        claims = {"sub": account["email"], "role": account["role"],
                  "uid": account["id"], "token_version": account.get("token_version", 0)}
        if device_id:
            claims["device_id"] = device_id
        if device_pending:
            claims["device_pending"] = True
        token = self.token(claims)
        self.cookie(response, token)
        if persistent:
            # Preserve the security attributes set by the injected cookie writer.
            cookie = response.headers.get("set-cookie", "")
            if "Max-Age=" not in cookie and cookie:
                response.headers["set-cookie"] = cookie + "; Max-Age=604800"
        return {"success": True, "access_token": token, "token_type": "bearer", "user": {**self.enrich_user(account), "device_pending": device_pending}, "device_pending": device_pending}

    def before_class_create(self, account, payload):
        self.require(account, {"teacher", "owner", "hod"})
        if account['role'] == 'teacher' and account.get('institution_id'):
            fail(403, 'Your institution administrator creates and assigns classes.')
        teacher = account if account["role"] == "teacher" else self.scoped_person(account, payload.get("teacher_id"))
        if teacher["role"] != "teacher":
            fail(422, "Assign this class to a teacher.")
        self.validate_active(teacher)
        institution_id = teacher.get("institution_id")
        self.structure.assign_class(account, teacher, payload)
        department_id = payload.get("department_id", teacher.get("department_id"))
        if account["role"] == "teacher" and department_id != teacher.get("department_id"):
            fail(403, "Only an administrator can change a class department.")
        if institution_id and department_id:
            dept = self.db.departments.find_one({"id": department_id, "institution_id": institution_id})
            if not dept:
                fail(422, "Choose a department within this institution.")
            if account["role"] in MANAGERS:
                self.department(account, department_id)
        limits = self.plan(teacher)["limits"]
        query = {"institution_id": institution_id} if institution_id else {"teacher_id": teacher["id"]}
        if limits["max_classes"] is not None and self.db.classes.count_documents(query) >= limits["max_classes"]:
            fail(403, "Your plan's class limit has been reached.")
        if limits["max_students_per_class"] is not None and len(payload.get("students", [])) > limits["max_students_per_class"]:
            fail(403, "This class exceeds your plan's student limit.")
        payload.update({"teacher_id": teacher["id"], "institution_id": institution_id, "department_id": department_id})
        return payload

    def require_attendance_consent(self, class_doc, student_id):
        row = next((row for row in class_doc.get('students', []) if str(row.get('id')) == str(student_id)), None)
        if row is None:
            fail(404, 'Student not found in class.')
        record_ids = [row['id'], str(row['id'])]
        if str(row['id']).isdigit():
            record_ids.append(int(row['id']))
        links = list(self.db.enrollments.find({
            'class_id': {'$in': [class_doc['id'], str(class_doc['id'])]},
            'student_record_id': {'$in': record_ids},
        }))
        identifiers = [link['student_id'] for link in links]
        if row.get('student_id'):
            identifiers.append(row['student_id'])
        query = {'$or': [{'id': {'$in': identifiers}}]}
        if row.get('email'):
            query['$or'].append({'email': str(row['email']).strip().lower()})
        from privacy import require_child_consent
        for student in self.db.students.find(query):
            require_child_consent(self, student)
        return row

    def before_class_update(self, account, existing, payload):
        self.scoped_class(account, existing["id"])
        self.require(account, {"teacher", "owner", "hod"})
        if account["role"] == "teacher":
            if existing.get('institution_id'):
                for key in ('name', 'subject', 'thresholds', 'customColumns', 'enrollment_mode', 'academic_unit_id', 'batch_id'):
                    if key in payload and payload[key] != existing.get(key, [] if key == 'customColumns' else None):
                        fail(403, 'Only an institution administrator can change class settings.')
            for key in ("teacher_id", "institution_id", "department_id"):
                if key in payload and payload[key] != existing.get(key):
                    fail(403, "Only an administrator can reassign a class.")
        if existing.get('enrollment_mode') in {'enrollment_via_id', 'link_based_enrollment'} and 'students' in payload:
            old = {str(row['id']): row for row in existing.get('students', [])}
            new = {str(row['id']): row for row in payload['students']}
            if set(old) != set(new) or len(new) != len(payload['students']):
                fail(403, 'Code-enrollment rosters are managed by enrollment, not imports or manual edits. Refresh the sheet if students have joined.')
            if any({k: v for k, v in row.items() if k != 'attendance'} != {k: v for k, v in old[key].items() if k != 'attendance'} for key, row in new.items()):
                fail(403, 'Code-enrollment student details cannot be changed from the attendance sheet.')
        if 'students' in payload:
            old_rows = {str(row['id']): row for row in existing.get('students', [])}
            for row in payload['students']:
                if row.get('attendance') != old_rows.get(str(row['id']), {}).get('attendance'):
                    previous = old_rows.get(str(row['id']))
                    if previous:
                        self.require_attendance_consent({**existing, 'students': [previous]}, row['id'])
                    if not previous or any(row.get(key) != previous.get(key) for key in ('student_id', 'email')):
                        self.require_attendance_consent({**existing, 'students': [row]}, row['id'])
        teacher_id = payload.get('teacher_id', existing.get('teacher_id'))
        if not teacher_id:
            fail(409, 'Assign a teacher to this class before changing it.')
        teacher = self.scoped_person(account, teacher_id) if teacher_id != existing.get('teacher_id') else self.account_by_id(teacher_id)
        if "teacher_id" in payload:
            if teacher['role'] != 'teacher':
                fail(422, 'Choose a teacher.')
            self.validate_active(teacher)
        if teacher.get('institution_id') != account.get('institution_id'):
            fail(403, 'The class teacher must belong to your institution workspace.')
        if 'department_id' in payload and account['role'] in MANAGERS:
            self.department(account, payload['department_id'], allow_none=True)
        self.structure.assign_class(account, teacher, payload, existing)
        maximum = self.plan(teacher)["limits"]["max_students_per_class"]
        if maximum is not None and len(payload.get("students", existing.get("students", []))) > maximum:
            fail(403, "This class exceeds your plan's student limit.")
        return payload

    def validate_enrollment(self, student, class_doc):
        student = self.account_by_id(student['id'])
        self.require(student, {"student"})
        if not class_doc.get('teacher_id'):
            fail(409, 'Your administrator needs to assign a teacher to this class.')
        teacher = self.account_by_id(class_doc["teacher_id"])
        self.validate_active(teacher)
        tenant = class_doc.get("institution_id") or teacher.get("institution_id")
        if tenant:
            if student.get("institution_id") != tenant:
                fail(403, "Join your own institution's classes.")
            if not student.get('batch_id') or student.get('batch_id') != class_doc.get('batch_id') or student.get('department_id') != class_doc.get('department_id'):
                fail(403, 'Join using the Department and Batch codes for this class.')
        elif student.get("institution_id") or student.get("linked_teacher_id") != teacher["id"]:
            fail(403, "Link to this teacher with their Teacher Code before joining a class.")
        if self.db.enrollments.find_one({"student_id": student["id"], "class_id": str(class_doc["id"]), "status": "active"}):
            return
        maximum = self.plan(teacher)["limits"]["max_students_per_class"]
        if maximum is not None and len(class_doc.get("students", [])) >= maximum:
            fail(403, "This class has reached its student limit.")

    def after_attendance_change(self, class_doc, enrollments=None, derivations=None):
        """Derive individual absent-session prompts from the authoritative legacy sheet."""
        if not isinstance(class_doc, dict) or "id" not in class_doc:
            return
        class_id = str(class_doc["id"])
        if enrollments is None:
            enrollments = list(self.db.enrollments.find({"class_id": class_id, "status": "active"}))
        linked = {str(e.get("student_record_id")): e["student_id"] for e in enrollments}
        source_hash = hashlib.sha256(json.dumps([class_doc.get('students', []), enrollments, class_doc.get('teacher_id'), class_doc.get('department_id'), datetime.now(timezone.utc).date().isoformat()], sort_keys=True, default=str).encode()).hexdigest()
        cache_key = str(class_doc.get('teacher_id')) + ':' + class_id
        cached = derivations.get(cache_key) == source_hash if derivations is not None else self.db.attendance_derivations.find_one({'_id': cache_key, 'source_hash': source_hash})
        if cached:
            return
        emails = {s["email"].lower(): s["id"] for s in self.db.students.find({"id": {"$in": list(linked.values())}})}
        active_ids = []
        for student in class_doc.get("students", []):
            if not isinstance(student, dict):
                continue
            student_id = linked.get(str(student.get("id"))) or emails.get(str(student.get("email", "")).lower())
            if not student_id:
                continue
            for date, sessions in attendance_entries(student):
                if date > datetime.now(timezone.utc).date().isoformat():
                    continue
                for session in sessions:
                    if str(session.get("status", "")).upper() not in {"A", "ABSENT"}:
                        continue
                    identifier = hashlib.sha256(f"{class_id}|{student_id}|{date}|{session.get('id', 'day')}".encode()).hexdigest()[:32]
                    active_ids.append(identifier)
                    self.db.absence_reasons.update_one({"_id": identifier}, {"$set": {"active": True, "institution_id": class_doc.get("institution_id"), "department_id": class_doc.get("department_id"), "teacher_id": class_doc["teacher_id"]}, "$setOnInsert": {"id": identifier, "student_id": student_id, "student_name": student.get("name", "Student"), "class_id": class_id, "class_name": class_doc.get("name"), "date": date, "session_id": str(session.get("id", "day")), "session_name": session.get("name", "Session"), "status": "pending", "reason": "", "review_note": "", "created_at": now()}}, upsert=True)
        self.db.absence_reasons.update_many({"class_id": class_id, "id": {"$nin": active_ids}}, {"$set": {"active": False}})
        self.db.attendance_derivations.update_one({'_id': cache_key}, {'$set': {'source_hash': source_hash, 'expires_at': datetime.now(timezone.utc) + timedelta(days=7)}}, upsert=True)

    def pending_absences(self, account):
        if account.get("role") != "student":
            return []
        classes = list(self.db.classes.find(self.class_filter(account)))
        for item in classes:
            self.after_attendance_change(item)
        return safe(list(self.db.absence_reasons.find({"student_id": account["id"], "class_id": {"$in": [str(item["id"]) for item in classes]}, "active": True, "status": {"$in": ["pending", "clarification_requested"]}})))

    def authorize_request(self, request, account):
        path = request.url.path
        if path.startswith("/enterprise/") or path.startswith("/super-admin/"):
            return
        if account["role"] in MANAGERS | {"super_admin"} and path.startswith(("/classes", "/qr/", "/attendance/", "/device-requests")):
            fail(403, "Use your administration workspace for this action.")
        if account["role"] == "student" and (path.startswith(("/student/", "/students/")) or path == "/qr/scan") and request.method != "GET" and "device" not in path:
            if self.pending_absences(account):
                fail(409, "Submit your pending absence explanations before continuing.")

    def workspace(self, account):
        # Display hierarchy is loaded once and discarded at the end of this request.
        with self.structure.read_snapshot(account):
            return self._workspace(account)

    def _workspace(self, account):
        self.validate_active(account)
        role = account["role"]
        pending_enrollments = self.sync_batch_enrollment(account) if role == 'student' else []
        classes = list(self.db.classes.find(self.class_filter(account)))
        ids = [str(item['id']) for item in classes]
        enrollments_by_class = {}
        for enrollment in self.db.enrollments.find({'class_id': {'$in': ids}, 'status': 'active'}):
            enrollments_by_class.setdefault(str(enrollment['class_id']), []).append(enrollment)
        derivations = {row['_id']: row.get('source_hash') for row in self.db.attendance_derivations.find(
            {'_id': {'$in': [str(item.get('teacher_id')) + ':' + str(item['id']) for item in classes]}})}
        for item in classes:
            self.after_attendance_change(item, enrollments_by_class.get(str(item['id']), []), derivations)
        department_ids = self.department_ids(account)
        tenant = self.db.institutions.find_one({"id": account.get("institution_id")}) if account.get("institution_id") else None
        if role in MANAGERS:
            people_filter = {"institution_id": account["institution_id"]}
            if role == "hod":
                people_filter["department_id"] = {"$in": list(department_ids)}
            teachers = list(self.db.users.find({**people_filter, "role": "teacher"}))
            students = list(self.db.students.find(people_filter))
        elif role == "teacher":
            teachers = [account]
            enrolled = [e['student_id'] for rows in enrollments_by_class.values() for e in rows]
            students = list(self.db.students.find({"$or": [{"id": {"$in": enrolled}}, {"linked_teacher_id": account["id"]}]}))
        else:
            teachers, students = [], [account] if role == "student" else []
        student_identity_keys = {}
        if role != 'student':
            # Keep display identity metadata separate from editable attendance rows.
            for cls, row, key in roster_student_entries(self.db, classes, students):
                if key[0] == 'account':
                    student_identity_keys.setdefault(str(cls['id']), {})[str(row.get('id'))] = key[1]
        absence_query = {"active": True, "class_id": {"$in": ids}}
        if role == "student":
            absence_query["student_id"] = account["id"]
        device_query = {"student_id": account["id"]} if role == "student" else {"approver_id": account["id"]}
        if role in MANAGERS:
            device_query = {"student_id": {"$in": [s["id"] for s in students]}}
        code_entities = [str(c["id"]) for c in classes] + [account["id"]] + list(department_ids) + [c["batch_id"] for c in classes if c.get("batch_id")]
        if role in MANAGERS:
            for unit in self.structure.visible_units(account, classes):
                if unit['kind'] == 'batch':
                    self.create_code('batch', unit['id'], unit['name'], unit['institution_id'], department_id=unit['department_id'])
                    code_entities.append(unit['id'])
        if role == "owner":
            codes = list(self.db.enterprise_codes.find({"institution_id": account["institution_id"]}))
        elif role in {"hod", "teacher"}:
            if role == "teacher":
                self.provision_teacher(account)
            codes = list(self.db.enterprise_codes.find({"entity_id": {"$in": code_entities}}))
        else:
            codes = []
        # Fetch shared display data once per request, rather than once per class.
        class_teachers = {person['id']: person for person in self.db.users.find(
            {'id': {'$in': list({item['teacher_id'] for item in classes})}},
            {'id': 1, 'name': 1, 'email': 1})}
        sessions_by_class = {}
        for session in self.db.attendance_sessions.find({'class_id': {'$in': ids}},
                {'_id': 0, 'class_id': 1, 'id': 1, 'date': 1, 'sessionName': 1, 'startTime': 1, 'endTime': 1, 'created_at': 1}):
            class_key = session.pop('class_id')
            sessions_by_class.setdefault(class_key, []).append(session)
        for item in classes:
            teacher = class_teachers.get(item['teacher_id'], {})
            item['teacher_name'] = teacher.get('name', '')
            item['teacher_email'] = teacher.get('email', '')
            # Session metadata is scoped to an enrolled class; never include a classmate's marks.
            item['sessions'] = sessions_by_class.get(str(item['id']), [])
            if role != "student":
                code = self.create_code("class", item["id"], item["name"], item.get("institution_id"))
                item["code"] = code["code"]
                if code["id"] not in {c["id"] for c in codes}:
                    codes.append(code)
            else:
                enrollment = next((row for row in enrollments_by_class.get(str(item['id']), []) if row['student_id'] == account['id']), {})
                item["students"] = [s for s in item.get("students", []) if str(s.get("id")) == str(enrollment.get("student_record_id"))]
        device_rows = list(self.db.enterprise_device_requests.find(device_query))
        approvers = {person['id']: person for person in self.db.users.find(
            {'id': {'$in': list({row.get('approver_id') for row in device_rows})}},
            {'id': 1, 'name': 1, 'role': 1})}
        device_students = {person['id']: person for person in self.db.students.find(
            {'id': {'$in': list({row['student_id'] for row in device_rows})}},
            {'id': 1, 'email': 1})}
        for device_row in device_rows:
            approver = approvers.get(device_row.get('approver_id'), {})
            device_row['approver_name'] = approver.get('name', '')
            device_row['approver_role'] = approver.get('role', '')
            student = device_students.get(device_row['student_id'], {})
            device_row['student_email'] = student.get('email', '')
        preferences = {**(tenant or {}).get('settings', account.get('settings', {}))}
        if tenant and role != 'owner':
            preferences.update({key: value for key, value in account.get('settings', {}).items() if key in {'notification_email', 'timezone'}})
        result = {"student_identity_keys": student_identity_keys, "pending_enrollments": pending_enrollments, "user": self.enrich_user(account), "institution": safe(tenant), "plan": self.plan(account), "usage": {"classes": len(classes), "students": workspace_student_count(self.db, classes, students), "teachers": len(teachers), "departments": len(department_ids)}, "departments": safe(self.structure.context_departments(account, classes)), "teachers": [account_public(p) for p in teachers], "students": [account_public(p) for p in students], "classes": safe([self.structure.enrich_class(item) for item in classes]), "structure": self.structure.workspace(account, classes), "absences": safe(list(self.db.absence_reasons.find(absence_query))), "devices": safe(device_rows), "trusted_devices": safe(account.get("trusted_devices", [])) if role == "student" else [], "codes": safe(codes), "institutions": [], "accounts": [], "admins": [], "audit": [], "settings": safe(preferences), "plans": list(PLANS.values())}
        if role in MANAGERS:
            admin_query = {'institution_id': account['institution_id'], 'role': {'$in': ['owner', 'hod']}}
            if role == 'hod':
                admin_query['department_id'] = {'$in': list(department_ids)}
            result['admins'] = [account_public(p) for p in self.db.users.find(admin_query)]
        if role == "owner":
            result["audit"] = safe(list(self.db.enterprise_audit.find({"institution_id": account["institution_id"]}).sort("created_at", -1).limit(100)))
        if role == "super_admin":
            attendance_count = 0
            for cls in self.db.classes.find({}, {'students.attendance': 1}):
                for student in cls.get('students', []):
                    for _, entries in attendance_entries(student):
                        attendance_count += sum(1 for item in entries if item.get('status') in {'P', 'A', 'L'})
            result['platform_stats'] = {'classes': self.db.classes.count_documents({}), 'attendance_records': attendance_count}
            result.update({"institutions": safe(list(self.db.institutions.find({}))), "accounts": [account_public(p) for collection in ("users", "students") for p in self.db[collection].find({})], "admins": [account_public(p) for p in self.db.super_admins.find({})], "audit": safe(list(self.db.enterprise_audit.find({}).sort("created_at", -1).limit(200))), "codes": safe(list(self.db.enterprise_codes.find({"kind": {"$ne": "invitation"}}))), "plans": [self.plan({"plan_tier": tier}) for tier in PLANS]})
        return result


def register_enterprise(app, db, verify_token, get_password_hash, verify_password, create_access_token, set_auth_cookie, send_verification_email):
    service = EnterpriseService(db, get_password_hash, verify_password, create_access_token, set_auth_cookie, send_verification_email)

    def authenticated(email=Depends(verify_token)):
        account = service.current_user(email).copy()
        claims = getattr(email, "claims", {})
        account["_session_device_id"] = claims.get("device_id")
        account["_session_device_pending"] = bool(claims.get("device_pending"))
        return account

    register_institution_structure(app, service, authenticated)

    @app.post("/enterprise/auth/code")
    def check_code(payload: CodeCheck, request: Request):
        service.rate_limit("code:" + (request.client.host if request.client else "unknown"), 30)
        context = service.join_context(payload.role, payload.code, department_code=payload.department_code, batch_code=payload.batch_code)
        if context.get('batch_id'):
            institution = service.db.institutions.find_one({'id': context['institution_id']})
            batch = service.structure.units.find_one({'id': context['batch_id']})
            return {'valid': True, 'kind': 'batch', 'name': batch['name'], 'institution_name': institution['name']}
        code = service.find_code(payload.code)
        label = "Department administrator invitation" if code["kind"] == "invitation" and code.get("role") == "hod" else "Membership invitation" if code["kind"] == "invitation" else code["label"]
        return {"valid": True, "kind": code["kind"], "name": label, "teacher_name": code["label"] if code["kind"] == "teacher" else None, "institution_name": (service.db.institutions.find_one({"id": context.get("institution_id")}) or {}).get("name")}

    @app.post("/enterprise/auth/signup")
    def signup(payload: Signup, request: Request):
        email = str(payload.email).lower()
        service.rate_limit("signup:" + (request.client.host if request.client else "unknown"), 15)
        service.rate_limit("signup-email:" + email, 4)
        if payload.role not in {"teacher", "student", "owner", "hod"}:
            fail(422, "Choose a supported account type.")
        if payload.role == "student" and not payload.device_id:
            fail(422, "A device identifier is required to create a student account.")
        from privacy import approved_guardian, NOTICE_VERSION
        consent = None
        if payload.role == "student":
            if not payload.age_band:
                fail(422, "Choose whether you are 18 or older, or under 18.")
            if payload.age_band == 'under18':
                consent = approved_guardian(service, email, payload.guardian_email) if payload.guardian_email else None
                if not consent:
                    fail(403, "A verified adult parent or lawful guardian must consent before student sign-up. Open Guardian consent to begin.")
        elif payload.age_band == 'under18':
            fail(422, "Teacher and administrator accounts must be held by adults.")
        privacy = {"age_band": payload.age_band or "adult", "notice_version": NOTICE_VERSION, "accepted_at": now()}
        if consent: privacy['guardian_consent_id'] = consent['id']
        service.join_context(payload.role, payload.join_code, email, payload.department_code, payload.batch_code)
        profile = service.validate_profile(payload.profile)
        if payload.role == "owner":
            details = payload.institution_details or {}
            fields(details, {"name", "type", "address", "phone"})
            details = {k: text(v, k, 300) for k, v in details.items()}
            text(details.get("name"), "institution name", 120)
            selected_type = canonical_type(details.get('type', 'Other'))
            if selected_type is None:
                fail(422, 'Choose University, College, School, Coaching centre, Training institute or Other.')
            details['type'] = selected_type
        else:
            details = None
        for collection in ("users", "students", "super_admins"):
            if service.db[collection].find_one({"email": email}):
                fail(409, "An account already exists for this email. Please sign in.")
        service.issue_verification({"email": email, "name": text(payload.name, "name", 120), "password": service.hash_password(payload.password), "role": payload.role, "join_code": payload.join_code, "department_code": payload.department_code, "batch_code": payload.batch_code, "profile": profile, "institution_details": details, "device_id": payload.device_id, "device_info": payload.device_info, "privacy": privacy})
        return {"success": True, "message": "Check your email for the six-digit verification code."}

    @app.post("/enterprise/auth/resend")
    def resend(payload: Email, request: Request):
        email = str(payload.email).lower()
        service.rate_limit("resend:" + email, 4)
        service.rate_limit("resend-ip:" + (request.client.host if request.client else "unknown"), 15)
        stored = service.db.enterprise_signup.find_one({"_id": email})
        if stored:
            for key in ("_id", "code_hash", "expires_at", "cleanup_at", "attempts", "created_at"):
                stored.pop(key, None)
            service.issue_verification(stored)
        return {"success": True, "message": "If a signup is pending, a new verification code has been sent."}

    @app.post("/enterprise/auth/verify")
    def verify(payload: Verify, response: Response):
        email = str(payload.email).lower()
        service.rate_limit("verify:" + email, 10)
        with service.lock("signup:" + email):
            stored = service.db.enterprise_signup.find_one_and_update({"_id": email, "expires_at": {"$gt": time.time()}, "attempts": {"$lt": 5}}, {"$inc": {"attempts": 1}}, return_document=ReturnDocument.AFTER)
            if not stored or not hmac.compare_digest(stored["code_hash"], service.otp_digest(email, payload.code)):
                fail(400, "The verification code is incorrect or expired.")
            if any(service.db[name].find_one({"email": email}) for name in ("users", "students", "super_admins")):
                fail(409, "This email already has an account. Please sign in.")
            context = service.join_context(stored["role"], stored.get("join_code"), email, stored.get("department_code"), stored.get("batch_code"))
            account = {"id": uid(), "email": email, "name": stored["name"], "password": stored["password"], "role": stored["role"], "profile": stored.get("profile", {}), "privacy": stored.get("privacy", {}), "status": "active", "verified": True, "token_version": 0, "created_at": now(), **{k: v for k, v in context.items() if k != "invitation_id"}}
            service.validate_active(account)
            with service.lock("departments:" + str(context.get("institution_id", email))):
                service.join_context(stored["role"], stored.get("join_code"), email, stored.get("department_code"), stored.get("batch_code"))
                if account["role"] == "teacher" and account.get("institution_id"):
                    maximum = service.plan(account)["limits"]["max_teachers"]
                    if maximum is not None and service.db.users.count_documents({"institution_id": account["institution_id"], "role": "teacher"}) >= maximum:
                        fail(403, "This institution has reached its teacher limit.")
                if context.get("invitation_id"):
                    consumed = service.db.enterprise_codes.update_one({"id": context["invitation_id"], "consumed_by": {"$exists": False}}, {"$set": {"consumed_by": account["id"], "consumed_at": now()}})
                    if not consumed.modified_count:
                        fail(409, "This invitation has already been used.")
                if account["role"] == "owner":
                    institution_id = uid()
                    details = dict(stored["institution_details"])
                    selected_type = canonical_type(details.get('type', 'Other'))
                    if selected_type is None:
                        fail(422, 'Choose University, College, School, Coaching centre, Training institute or Other.')
                    details['type'] = selected_type
                    institution = {"id": institution_id, **details, "owner_id": account["id"], "plan_tier": "std", "billing_status": "manual_setup", "status": "active", "settings": {}, "created_at": now()}
                    service.db.institutions.insert_one(institution)
                    account["institution_id"] = institution_id
                    code = service.create_code("institution", institution_id, institution["name"], institution_id)
                    service.db.institutions.update_one({"id": institution_id}, {"$set": {"code": code["code"]}})
                if account["role"] == "student":
                    account["enrolled_classes"] = []
                    account["trusted_devices"] = []
                    account["device_initialized"] = True
                    if stored.get("device_id"):
                        account["trusted_devices"].append({"id": stored["device_id"], "device_id": stored["device_id"], "device_info": stored.get("device_info"), "added_at": now()})
                service.collection(account).insert_one(account.copy())
                if account["role"] == "hod":
                    service.db.departments.update_one({"id": account["department_id"], "institution_id": account["institution_id"]}, {"$set": {"admin_user_id": account["id"]}})
                service.provision_teacher(account)
                service.db.enterprise_signup.delete_one({"_id": email})
        service.sync_batch_enrollment(account)
        return service.authenticate_response(account, response, device_id=stored.get("device_id"))

    def login_account(payload, request, response, platform=False):
        email = str(payload.email).lower()
        service.rate_limit("login:" + email, 15)
        service.rate_limit("login-ip:" + (request.client.host if request.client else "unknown"), 60)
        collection = "super_admins" if platform else "students" if payload.role == "student" else "users"
        account = service.db[collection].find_one({"email": email})
        allowed = {"super_admin"} if platform else {"owner", "hod"} if payload.role in {"admin", "owner", "hod", "institution_admin"} else {payload.role}
        password_matches = service.check_password(payload.password, account.get("password", "") if account else DUMMY_PASSWORD_HASH)
        if not account or account.get("role", "teacher") not in allowed or not password_matches:
            fail(401, "The email or password is incorrect for this account type.")
        account.setdefault("role", "student" if collection == "students" else "teacher")
        service.validate_active(account)
        if account.get("verified") is False:
            fail(403, "Verify your email before signing in.")
        stored_password = account.get("password", "")
        try:
            needs_rehash = not stored_password.startswith("pbkdf2_sha256$") or int(stored_password.split("$", 2)[1]) < PASSWORD_HASH_ITERATIONS
        except (ValueError, IndexError):
            needs_rehash = True
        if needs_rehash:
            upgraded = service.hash_password(payload.password)
            changed = service.db[collection].update_one(
                {"id": account["id"], "password": stored_password}, {"$set": {"password": upgraded}})
            if changed.matched_count != 1:
                fail(401, "Your credentials changed. Please sign in again.")
            account["password"] = upgraded
        device_pending = False
        if account["role"] == "student":
            if not payload.device_id:
                fail(422, "A device identifier is required for student sign-in.")
            with service.lock("device:" + account["id"]):
                fresh = service.db.students.find_one({"id": account["id"]})
                devices = fresh.get("trusted_devices", [])
                if not devices and not fresh.get("device_initialized"):
                    device = {"id": payload.device_id, "device_id": payload.device_id, "device_info": payload.device_info, "added_at": now()}
                    service.db.students.update_one({"id": account["id"]}, {"$push": {"trusted_devices": device}, "$set": {"device_initialized": True}})
                    account["trusted_devices"] = [device]
                else:
                    service.db.students.update_one({"id": account["id"]}, {"$set": {"device_initialized": True}})
                    device_pending = not any(d.get("id", d.get("device_id")) == payload.device_id for d in devices)
        return service.authenticate_response(account, response, device_pending, payload.device_id, persistent=payload.remember_me)

    @app.post("/enterprise/auth/login")
    def login(payload: Login, request: Request, response: Response):
        return login_account(payload, request, response)

    @app.get("/enterprise/workspace")
    def workspace(account=Depends(authenticated)):
        return service.workspace(account)

    @app.get("/enterprise/plans")
    def plans():
        return {"plans": [service.plan({"plan_tier": tier}) for tier in PLANS], "payments_enabled": False}

    @app.post("/enterprise/departments")
    def create_department(payload: dict, account=Depends(authenticated)):
        service.require(account, MANAGERS)
        fields(payload, {"name", "parent_id", "admin_user_id"})
        name = text(payload.get("name"), "department name", 120)
        parent = payload.get("parent_id") or None
        if account["role"] == "hod" and not parent:
            parent = account["department_id"]
        if parent:
            service.department(account, parent)
        if payload.get("admin_user_id"):
            fail(422, "Create the department, then invite its administrator.")
        with service.lock("departments:" + account["institution_id"]):
            if parent:
                service.department(account, parent)
            maximum = service.plan(account)["limits"]["max_dept_dashboards"]
            if maximum is not None and service.db.departments.count_documents({"institution_id": account["institution_id"]}) >= maximum:
                fail(403, "Your plan's department limit has been reached.")
            item = {"id": uid(), "institution_id": account["institution_id"], "name": name, "parent_id": parent, "admin_user_id": None, "created_at": now()}
            code = service.create_code("department", item["id"], name, account["institution_id"], department_id=item["id"])
            item["code"] = code["code"]
            service.db.departments.insert_one(item.copy())
        service.audit(account, "department.created", item["id"])
        return safe(item)

    @app.patch("/enterprise/departments/{identifier}")
    def update_department(identifier: str, payload: dict, account=Depends(authenticated)):
        service.require(account, MANAGERS)
        with service.lock("departments:" + account["institution_id"]):
            return update_department_locked(identifier, payload, account)

    def update_department_locked(identifier, payload, account):
        service.require(account, MANAGERS)
        fields(payload, {"name", "parent_id", "admin_user_id"})
        current = service.department(account, identifier)
        changes = {}
        if "name" in payload:
            changes["name"] = text(payload["name"], "department name", 120)
        if "parent_id" in payload:
            parent = payload["parent_id"] or None
            if parent:
                service.department(account, parent)
                visited = {identifier}
                ancestor = parent
                while ancestor:
                    if ancestor in visited:
                        fail(422, "A department cannot be moved under itself or a child.")
                    visited.add(ancestor)
                    ancestor = (service.db.departments.find_one({"id": ancestor, "institution_id": account["institution_id"]}) or {}).get("parent_id")
            if account["role"] == "hod" and (identifier == account["department_id"] or not parent):
                fail(403, "Only the owner can move your department.")
            changes["parent_id"] = parent
        if "admin_user_id" in payload:
            service.require(account, {"owner"})
            person = service.scoped_person(account, payload["admin_user_id"])
            if person["role"] != "hod" or person.get("department_id") != identifier:
                fail(422, "Choose the invited administrator for this department.")
            changes["admin_user_id"] = person["id"]
        service.db.departments.update_one({"id": current["id"]}, {"$set": {**changes, "updated_at": now()}})
        service.audit(account, "department.updated", identifier)
        return safe(service.db.departments.find_one({"id": identifier}))

    @app.delete("/enterprise/departments/{identifier}")
    def delete_department(identifier: str, account=Depends(authenticated)):
        service.require(account, MANAGERS)
        with service.lock("departments:" + account["institution_id"]):
            return delete_department_locked(identifier, account)

    def delete_department_locked(identifier, account):
        service.require(account, MANAGERS)
        service.department(account, identifier)
        if account["role"] == "hod" and identifier == account["department_id"]:
            fail(403, "Only the owner can remove your department.")
        for collection, query in (("departments", {"parent_id": identifier}), ("users", {"department_id": identifier}), ("students", {"department_id": identifier}), ("classes", {"department_id": identifier}), ("academic_units", {"department_id": identifier})):
            if service.db[collection].find_one(query):
                fail(409, "Move this department's people, classes and children before deleting it.")
        service.db.departments.delete_one({"id": identifier})
        service.db.enterprise_codes.delete_many({"$or": [{"entity_id": identifier}, {"department_id": identifier}]})
        service.audit(account, "department.deleted", identifier)
        return {"success": True}

    @app.post("/enterprise/invitations")
    def invite(payload: dict, account=Depends(authenticated)):
        service.require(account, MANAGERS)
        fields(payload, {"email", "role", "department_id"})
        email = str(parse(Email, email=payload.get("email")).email).lower()
        role = payload.get("role")
        if not isinstance(role, str) or role not in {"teacher", "student", "hod"}:
            fail(422, "Choose teacher, student or department administrator.")
        if role == "hod":
            service.require(account, {"owner"})
        department_id = payload.get("department_id") or None
        service.department(account, department_id, allow_none=role != "hod")
        if any(service.db[name].find_one({"email": email}) for name in ("users", "students", "super_admins")):
            fail(409, "This email already has an account. Existing accounts cannot change institution.")
        code = service.create_code("invitation", uid(), email, account["institution_id"], role=role, email=email, department_id=department_id, expires_at=(datetime.now(timezone.utc) + timedelta(days=7)).isoformat())
        service.audit(account, "invitation.created", code["id"], role=role, department_id=department_id)
        return {**code, "message": "Share this invitation code with the named recipient. It expires in seven days."}

    @app.patch("/enterprise/people/{identifier}")
    def update_person(identifier: str, payload: dict, account=Depends(authenticated)):
        service.require(account, MANAGERS | {"teacher"})
        with service.lock("departments:" + str(account.get("institution_id") or account["id"])):
            return update_person_locked(identifier, payload, account)

    def update_person_locked(identifier, payload, account):
        service.require(account, MANAGERS | {"teacher"})
        fields(payload, {"name", "department_id", "profile", "status"})
        person = service.scoped_person(account, identifier)
        if person["role"] in {"owner", "super_admin"} or (person["role"] == "hod" and account["role"] != "owner"):
            fail(403, "You cannot change this administrator.")
        changes = {}
        if "name" in payload:
            changes["name"] = text(payload["name"], "name", 120)
        if "profile" in payload:
            changes["profile"] = service.validate_profile(payload["profile"])
        if "department_id" in payload:
            service.require(account, MANAGERS)
            service.department(account, payload["department_id"], allow_none=True)
            changes["department_id"] = payload["department_id"]
        if "status" in payload:
            service.require(account, MANAGERS)
            if not isinstance(payload["status"], str) or payload["status"] not in {"active", "suspended"} or identifier == account["id"]:
                fail(422, "Choose a valid status for another account.")
            changes["status"] = payload["status"]
        update = {"$set": {**changes, "updated_at": now()}}
        if "status" in changes or "department_id" in changes:
            update["$inc"] = {"token_version": 1}
        service.collection(person).update_one({"id": identifier}, update)
        service.audit(account, "account.updated", identifier, fields=list(changes))
        return account_public(service.account_by_id(identifier))

    @app.delete("/enterprise/people/{identifier}")
    def remove_person(identifier: str, permanent: bool = False, payload: dict | None = None, account=Depends(authenticated)):
        service.require(account, MANAGERS)
        with ExitStack() as locks:
            locks.enter_context(service.structure.class_write_lock(account))
            person = service.scoped_person(account, identifier)
            if person['role'] not in {'teacher', 'student'} or identifier == account['id']:
                fail(403, 'Only teachers and students can be removed from this workspace.')
            tenant = account['institution_id']
            if permanent:
                service.rate_limit('admin-delete-account:' + account['id'], 5, 900)
                password = (payload or {}).get('password')
                if not isinstance(password, str) or len(password) > 200 or not service.check_password(password, account['password']):
                    fail(400, 'Enter your current administrator password to delete this account.')
                # Never delete an identity that still owns records outside this tenant.
                if person['role'] == 'teacher' and service.db.classes.find_one({'teacher_id': identifier, 'institution_id': {'$ne': tenant}}):
                    fail(409, 'This teacher has classes outside this institution. Remove their membership instead.')
                if person['role'] == 'student':
                    from account_lifecycle import student_class_query
                    query = student_class_query(person, service.db.enrollments.find({'student_id': identifier}))
                    query['institution_id'] = {'$ne': tenant}
                    if service.db.classes.find_one(query):
                        fail(409, 'This student has classes outside this institution. Remove their membership instead.')
            if person.get('institution_id') != tenant:
                fail(404, 'Account not found in your workspace.')
            locks.enter_context(service.lock('student-batch:' + identifier))
            locks.enter_context(service.lock('student-enrollments:' + identifier))
            class_query = {'institution_id': tenant}
            if person['role'] == 'student':
                enrolled_ids = [str(row['class_id']) for row in service.db.enrollments.find({'student_id': identifier})]
                class_query['$or'] = [{'id': {'$in': enrolled_ids + [int(value) for value in enrolled_ids if value.isdigit()]}}, {'students.student_id': identifier}, {'students.email': {'$regex': '^' + re.escape(person['email']) + '$', '$options': 'i'}}]
            else:
                class_query['teacher_id'] = identifier
            classes = list(service.db.classes.find(class_query))
            if person['role'] == 'teacher':
                classes = [item for item in classes if item.get('teacher_id') == identifier]
                # A branch admin must not detach assignments in another branch.
                if account['role'] == 'hod' and any(item.get('department_id') not in service.department_ids(account) for item in classes):
                    fail(403, 'This teacher has assignments outside your branch. Ask the institution owner to remove them.')
            archived = []
            for item in classes:
                class_id = str(item['id'])
                with service.lock('enrollment:' + class_id):
                    current = service.db.classes.find_one({'_id': item['_id']})
                    if not current:
                        continue
                    if person['role'] == 'teacher':
                        service.db.classes.update_one({'_id': item['_id']}, {'$set': {'teacher_id': None, 'updated_at': now()}})
                        updated = {**current, 'teacher_id': None}
                        service.structure.reconcile_teacher_change(current, updated)
                        service.structure.sync_class_labels(updated)
                        service.db.students.update_many({'institution_id': tenant, 'enrolled_classes.class_id': class_id}, {'$set': {'enrolled_classes.$.teacher_id': None}})
                    else:
                        enrollments = list(service.db.enrollments.find({'student_id': identifier, 'class_id': {'$in': [class_id, item['id']]}}))
                        roster_ids = {str(row.get('student_record_id')) for row in enrollments}
                        removed = [row for row in current.get('students', []) if str(row.get('id')) in roster_ids or row.get('student_id') == identifier or (row.get('email') and row['email'].lower() == person['email'].lower())]
                        if removed:
                            archived.append({'class_id': class_id, 'students': removed})
                            service.db.classes.update_one({'_id': item['_id']}, {'$pull': {'students': {'id': {'$in': [row['id'] for row in removed]}}}, '$set': {'updated_at': now()}})
                        service.db.enrollments.delete_many({'student_id': identifier, 'class_id': {'$in': [class_id, item['id']]}})
            class_ids = [str(item['id']) for item in classes]
            if person['role'] == 'student':
                service.db.students.update_one({'id': identifier}, {'$pull': {'enrolled_classes': {'class_id': {'$in': class_ids + [item['id'] for item in classes]}}}})
                service.db.absence_reasons.update_many({'student_id': identifier, 'institution_id': tenant}, {'$set': {'active': False}})
                service.db.enterprise_device_requests.delete_many({'student_id': identifier, 'institution_id': tenant})
            else:
                service.db.enterprise_device_requests.update_many({'approver_id': identifier, 'status': 'pending'}, {'$set': {'status': 'rejected', 'review_note': 'The approver has left the institution. Submit a request to your new teacher.', 'reviewed_at': now()}})
                service.db.enterprise_codes.update_many({'entity_id': identifier, 'institution_id': tenant}, {'$set': {'revoked': True}})
            # Keep an internal historical record without leaving removed people in active rosters.
            service.db.enterprise_member_removals.insert_one({'id': uid(), 'institution_id': tenant, 'person_id': identifier, 'role': person['role'], 'removed_by': account['id'], 'created_at': now(), 'rosters': archived})
            service.collection(person).update_one({'id': identifier}, {'$unset': {'institution_id': '', 'department_id': '', 'batch_id': '', 'linked_teacher_id': ''}, '$inc': {'token_version': 1}, '$addToSet': {'removed_institution_ids': tenant}, '$set': {'updated_at': now()}})
            if permanent:
                from account_lifecycle import delete_personal_data
                delete_personal_data(service.db, person, institution_id=tenant)
                service.audit(account, 'account.deleted', identifier, role=person['role'])
                return {'message': 'Account deleted. Institutional historical records remain subject to retention policy.'}
            service.audit(account, 'member.removed', identifier, role=person['role'])
            return {'message': 'Member removed from the institution workspace.'}

    @app.post("/enterprise/classes")
    def create_class(payload: dict, account=Depends(authenticated)):
        fields(payload, {"name", "subject", "teacher_id", "department_id", "academic_unit_id", "batch_id", "students", "enrollment_mode"})
        payload["name"] = text(payload.get("name"), "class name", 120)
        payload['subject'] = text(payload.get('subject', ''), 'subject', 160, False)
        if payload.get("students"):
            fail(422, "Create the class first, then add students through its attendance sheet.")
        if not isinstance(payload.get("enrollment_mode", "enrollment_via_id"), str) or payload.get("enrollment_mode", "enrollment_via_id") not in {"manual_entry", "enrollment_via_id", "import_data"}:
            fail(422, "Choose a supported enrollment mode.")
        with service.lock("classes:" + str(account.get("institution_id") or account["id"])), service.structure.class_write_lock(account):
            service.before_class_create(account, payload)
            # Existing classroom components use numeric IDs; remain below JS's safe integer limit.
            class_id = 100000000000000 + secrets.randbelow(899999999999999)
            while service.db.classes.find_one({"id": class_id}):
                class_id = 100000000000000 + secrets.randbelow(899999999999999)
            item = {"id": class_id, "name": payload["name"], "subject": payload.get('subject', ''), "teacher_id": payload["teacher_id"], "institution_id": payload.get("institution_id"), "department_id": payload.get("department_id"), "students": [], "customColumns": [], "enrollment_mode": payload.get("enrollment_mode", "enrollment_via_id"), "sorting_mode": "ascending", "created_at": now(), "updated_at": now()}
            for key in ('academic_unit_id', 'batch_id', 'academic_assignment_key'):
                if key in payload:
                    item[key] = payload[key]
            item["class_id"] = str(item["id"])
            try:
                service.db.classes.insert_one(item.copy())
            except DuplicateKeyError:
                fail(409, 'This course already has an assigned class.')
            service.sync_batch_class(item)
            item["code"] = service.create_code("class", item["id"], item["name"], item.get("institution_id"))["code"]
        service.audit(account, "class.created", item["id"])
        return safe(service.structure.enrich_class(item))

    @app.post("/enterprise/classes/lookup")
    def lookup_class(payload: dict, account=Depends(authenticated)):
        service.require(account, {'student'})
        fields(payload, {'code'})
        service.rate_limit('class-lookup:' + account['id'], 30)
        code = service.find_code(text(payload.get('code'), 'class code', 60))
        if code['kind'] != 'class':
            fail(422, 'Enter a Class Code. Your Teacher Code links your account separately.')
        item = service.db.classes.find_one({'$or': [{'id': code['entity_id']}, {'id': int(code['entity_id']) if code['entity_id'].isdigit() else code['entity_id']}]})
        if not item:
            fail(404, 'Class not found.')
        if item.get('enrollment_mode') not in {'enrollment_via_id', 'link_based_enrollment'}:
            fail(403, 'This class is not open for self-enrollment.')
        service.validate_enrollment(account, item)
        teacher = service.account_by_id(item['teacher_id'])
        return {'id': str(item['id']), 'name': item['name'], 'teacher_name': teacher.get('name', ''),
                'custom_columns': safe(item.get('customColumns', []))}

    @app.post("/enterprise/classes/join")
    def join_class(payload: dict, account=Depends(authenticated)):
        service.require(account, {"student"})
        fields(payload, {"code", "rollNo", "custom_fields"})
        if service.pending_absences(account):
            fail(409, "Submit your pending absence explanations before joining another class.")
        code = service.find_code(text(payload.get("code"), "class code", 60))
        if code["kind"] != "class":
            fail(422, "Use the Class Code supplied by your teacher.")
        with service.lock("enrollment:" + code["entity_id"]):
            class_doc = service.db.classes.find_one({"$or": [{"id": code["entity_id"]}, {"id": int(code["entity_id"]) if code["entity_id"].isdigit() else code["entity_id"]}]})
            if not class_doc:
                fail(404, "Class not found.")
            if class_doc.get("enrollment_mode") not in {"enrollment_via_id", "link_based_enrollment"}:
                fail(403, "This class does not accept self-enrollment.")
            service.validate_enrollment(account, class_doc)
            custom = payload.get("custom_fields") or {}
            allowed = {str(c["id"]) for c in class_doc.get("customColumns", [])}
            fields(custom, allowed)
            if any(not isinstance(v, (str, int, float, bool)) or len(str(v)) > 300 for v in custom.values()):
                fail(422, "Custom field values must be short text or numbers.")
            try:
                result = service.manager.enroll_student(account["id"], class_doc["id"], {"name": account["name"], "email": account["email"], "rollNo": text(str(payload.get("rollNo", "")), "roll number", 80), "custom_fields": custom})
            except ValueError as error:
                fail(409, str(error))
        return result

    @app.post("/enterprise/institutions/join")
    def join_institution(payload: dict, account=Depends(authenticated)):
        service.require(account, {'student'})
        fields(payload, {'department_code', 'batch_code'})
        service.rate_limit('batch-join:' + account['id'], 20)
        context = service.batch_context(payload.get('department_code'), payload.get('batch_code'))
        with service.lock('student-batch:' + account['id']):
            current = service.account_by_id(account['id'])
            if context['institution_id'] in current.get('removed_institution_ids', []):
                fail(403, 'Your access to this institution was removed. Contact its administrator.')
            if current.get('linked_teacher_id') or (current.get('institution_id') and current['institution_id'] != context['institution_id']):
                fail(403, 'This account already belongs to another learning workspace.')
            if current.get('department_id') and current['department_id'] != context['department_id']:
                fail(403, 'Ask your administrator to change your department assignment.')
            if current.get('batch_id') and any(current.get(key) != value for key, value in context.items()):
                fail(403, 'Ask your administrator to change your batch assignment.')
            service.db.students.update_one({'id': account['id']}, {'$set': context})
            updated = service.account_by_id(account['id'])
            service.sync_batch_enrollment(updated)
        return {'success': True, 'user': account_public(updated)}

    @app.post("/enterprise/teacher-link")
    def link_teacher(payload: dict, account=Depends(authenticated)):
        service.require(account, {"student"})
        fields(payload, {"code"})
        if account.get("institution_id") or account.get("linked_teacher_id"):
            fail(409, "This account already belongs to a teacher or institution.")
        context = service.join_context("student", text(payload.get("code"), "teacher code", 60), account["email"])
        teacher_id = context.get("linked_teacher_id")
        if not teacher_id:
            fail(422, "Use an individual teacher's Teacher Code.")
        existing = list(service.db.classes.find(service.class_filter(account)))
        if any(item["teacher_id"] != teacher_id for item in existing):
            fail(409, "Your existing classes belong to another teacher. Contact support before linking.")
        service.db.students.update_one({"id": account["id"], "linked_teacher_id": {"$exists": False}}, {"$set": {"linked_teacher_id": teacher_id}})
        return {"success": True, "user": account_public(service.account_by_id(account["id"]))}

    @app.get("/enterprise/classes/{identifier}")
    def get_class(identifier: str, account=Depends(authenticated)):
        item = service.scoped_class(account, identifier)
        if account["role"] == "student":
            enrollment = service.db.enrollments.find_one({"student_id": account["id"], "class_id": str(item["id"]), "status": "active"}) or {}
            item["students"] = [s for s in item.get("students", []) if str(s.get("id")) == str(enrollment.get("student_record_id"))]
        sessions = list(service.db.attendance_sessions.find({"class_id": str(item["id"])}, {key: 1 for key in ("id", "class_id", "date", "name", "start_time", "end_time", "sessionName", "startTime", "endTime", "created_at")}))
        return {"class": safe(service.structure.enrich_class(item)), "sessions": safe(sessions), "attendance": [{"id": s.get("id"), "name": s.get("name"), "attendance": s.get("attendance", {})} for s in item.get("students", [])]}

    @app.patch("/enterprise/classes/{identifier}")
    def update_class(identifier: str, payload: dict, account=Depends(authenticated)):
        service.require(account, MANAGERS | {"teacher"})
        with service.structure.class_write_lock(account):
            return update_class_locked(identifier, payload, account)

    def update_class_locked(identifier, payload, account):
        fields(payload, {"name", "subject", "teacher_id", "department_id", "academic_unit_id", "batch_id", "thresholds", "enrollment_mode"})
        item = service.scoped_class(account, identifier)
        service.before_class_update(account, item, payload)
        if "name" in payload:
            payload["name"] = text(payload["name"], "class name", 120)
        if 'subject' in payload:
            payload['subject'] = text(payload['subject'], 'subject', 160, False)
        if 'enrollment_mode' in payload and payload['enrollment_mode'] not in {'manual_entry', 'enrollment_via_id', 'import_data'}:
            fail(422, 'Choose a supported enrollment mode.')
        if "thresholds" in payload:
            if not isinstance(payload["thresholds"], dict) or any(not isinstance(v, (int, float)) or not 0 <= v <= 100 for v in payload["thresholds"].values()):
                fail(422, "Attendance thresholds must be percentages from 0 to 100.")
        try:
            service.db.classes.update_one({"_id": item["_id"]}, {"$set": {**payload, "updated_at": now()}})
        except DuplicateKeyError:
            fail(409, 'This course already has an assigned class.')
        updated_class = service.db.classes.find_one({'_id': item['_id']})
        service.structure.sync_class_labels(updated_class)
        service.structure.reconcile_teacher_change(item, updated_class)
        service.audit(account, "class.updated", identifier, fields=list(payload))
        service.after_attendance_change(service.db.classes.find_one({"_id": item["_id"]}))
        return safe(service.structure.enrich_class(service.db.classes.find_one({"_id": item["_id"]})))

    @app.post("/enterprise/absences/{identifier}/submit")
    def submit_absence(identifier: str, payload: dict, account=Depends(authenticated)):
        service.require(account, {"student"})
        fields(payload, {"reason"})
        reason = text(payload.get("reason"), "absence explanation", 2000)
        current = service.db.absence_reasons.find_one({"id": identifier, "student_id": account["id"]})
        if not current:
            fail(404, "Absence not found.")
        service.scoped_class(account, current["class_id"])
        result = service.db.absence_reasons.find_one_and_update({"id": identifier, "student_id": account["id"], "active": True, "status": {"$in": ["pending", "clarification_requested"]}}, {"$set": {"reason": reason, "status": "submitted", "submitted_at": now()}}, return_document=ReturnDocument.AFTER)
        if not result:
            fail(409, "This explanation is unavailable or cannot be edited. Ask your teacher to request clarification.")
        service.audit(account, "absence.submitted", identifier)
        return safe(result)

    @app.post("/enterprise/absences/{identifier}/review")
    def review_absence(identifier: str, payload: dict, account=Depends(authenticated)):
        service.require(account, MANAGERS | {"teacher"})
        fields(payload, {"action", "note"})
        statuses = {"acknowledge": "acknowledged", "reject": "rejected", "request_info": "clarification_requested"}
        if not isinstance(payload.get("action"), str) or payload.get("action") not in statuses:
            fail(422, "Choose acknowledge, reject, or request_info.")
        item = service.db.absence_reasons.find_one({"id": identifier, "active": True})
        if not item:
            fail(404, "Absence not found.")
        service.scoped_class(account, item["class_id"])
        if item["status"] not in {"submitted", "acknowledged", "rejected"}:
            fail(409, "Wait for the student's explanation before reviewing it.")
        note = text(payload.get("note", ""), "review note", 1000, required=payload["action"] in {"reject", "request_info"})
        result = service.db.absence_reasons.find_one_and_update({"id": identifier, "status": item["status"]}, {"$set": {"status": statuses[payload["action"]], "review_note": note, "reviewer_id": account["id"], "reviewed_at": now()}}, return_document=ReturnDocument.AFTER)
        if not result:
            fail(409, "This explanation changed. Refresh and retry.")
        service.audit(account, "absence." + payload["action"], identifier)
        return safe(result)

    def eligible_approvers(student):
        if student.get("institution_id"):
            teachers = list(service.db.users.find({"institution_id": student["institution_id"], "role": {"$in": ["teacher", "hod"]}, "status": {"$ne": "suspended"}}))
            enrolled_teachers = {c["teacher_id"] for c in service.db.classes.find(service.class_filter(student))}
            return [p for p in teachers if (p["role"] == "teacher" and (p["id"] in enrolled_teachers or p.get("department_id") == student.get("department_id"))) or (p["role"] == "hod" and student.get("department_id") in service.department_ids(p))]
        teacher_ids = {c["teacher_id"] for c in service.db.classes.find(service.class_filter(student))}
        if student.get("linked_teacher_id"):
            teacher_ids.add(student["linked_teacher_id"])
        return list(service.db.users.find({"id": {"$in": list(teacher_ids)}, "status": {"$ne": "suspended"}}))

    @app.get("/enterprise/device-approvers")
    def device_approvers(q: str = "", account=Depends(authenticated)):
        service.require(account, {"student"})
        if len(q) > 120:
            fail(422, "Search is too long.")
        matches = [account_public(p) for p in eligible_approvers(account) if q.lower() in (p.get("name", "") + " " + p.get("email", "")).lower()]
        return {"approvers": matches[:30]}

    @app.post("/enterprise/devices/request")
    def device_request(payload: dict, account=Depends(authenticated)):
        service.require(account, {"student"})
        fields(payload, {"approver_id", "device_id", "device_info", "reason"})
        approver = next((p for p in eligible_approvers(account) if p["id"] == payload.get("approver_id")), None)
        if not approver:
            fail(403, "Choose an eligible teacher or department administrator.")
        service.rate_limit("device-request:" + account["id"], 5, 3600)
        device_id = text(payload.get("device_id"), "device identifier", 200)
        if account.get("_session_device_pending") and device_id != account.get("_session_device_id"):
            fail(403, "Request approval for the device used to sign in.")
        reason = text(payload.get("reason"), "device request reason", 1000)
        if len(str(payload.get("device_info", ""))) > 2000:
            fail(422, "Device information is too long.")
        with service.lock("device:" + account["id"]):
            existing = service.db.enterprise_device_requests.find_one({"student_id": account["id"], "device_id": device_id, "status": "pending"})
            if existing:
                if existing["approver_id"] != approver["id"]:
                    service.db.enterprise_device_requests.update_one({"id": existing["id"], "status": "pending"}, {"$set": {"approver_id": approver["id"], "reason": reason, "department_id": account.get("department_id"), "updated_at": now()}})
                    service.audit(account, "device.approver_changed", existing["id"], approver_id=approver["id"])
                    existing = service.db.enterprise_device_requests.find_one({"id": existing["id"]})
                return safe(existing)
            item = {"id": uid(), "student_id": account["id"], "student_name": account["name"], "institution_id": account.get("institution_id"), "department_id": account.get("department_id"), "approver_id": approver["id"], "device_id": device_id, "device_info": payload.get("device_info", {}), "reason": reason, "status": "pending", "created_at": now()}
            service.db.enterprise_device_requests.insert_one(item.copy())
        return safe(item)

    @app.post("/enterprise/devices/{identifier}/review")
    def review_device(identifier: str, payload: dict, account=Depends(authenticated)):
        service.require(account, {"teacher", "hod", "owner"})
        fields(payload, {"action", "note"})
        if not isinstance(payload.get("action"), str) or payload.get("action") not in {"approve", "reject"}:
            fail(422, "Choose approve or reject.")
        item = service.db.enterprise_device_requests.find_one({"id": identifier})
        if not item:
            fail(404, "Device request not found.")
        student = service.scoped_person(account, item["student_id"])
        if item["approver_id"] != account["id"]:
            fail(403, "Only the selected approver can review this request.")
        note = text(payload.get("note", ""), "review note", 1000, False)
        with service.lock("device:" + student["id"]):
            item = service.db.enterprise_device_requests.find_one({"id": identifier, "status": "pending"})
            if not item:
                fail(409, "This request has already been reviewed.")
            if item['approver_id'] != account['id']:
                fail(403, "Only the selected approver can review this request.")
            student = service.scoped_person(account, item['student_id'])
            if payload["action"] == "approve":
                fresh = service.db.students.find_one({"id": student["id"]})
                devices = fresh.get("trusted_devices", [])
                if not any(d.get("id", d.get("device_id")) == item["device_id"] for d in devices):
                    if len(devices) >= 3:
                        fail(409, "The student already has three trusted devices. Remove one first.")
                    service.db.students.update_one({"id": student["id"]}, {"$push": {"trusted_devices": {"id": item["device_id"], "device_id": item["device_id"], "device_info": item.get("device_info"), "added_at": now(), "approved_by": account["id"]}}})
            service.db.enterprise_device_requests.update_one({"id": identifier, "status": "pending"}, {"$set": {"status": "approved" if payload["action"] == "approve" else "rejected", "review_note": note, "reviewed_at": now()}})
        service.audit(account, "device." + payload["action"], identifier)
        return safe(service.db.enterprise_device_requests.find_one({"id": identifier}))

    @app.delete("/enterprise/devices/{identifier}")
    def remove_device(identifier: str, account=Depends(authenticated)):
        service.require(account, {"student"})
        from security_controls import revoke_student_device
        revoke_student_device(service.db.students, account["id"], identifier)
        service.audit(account, "device.removed", identifier)
        return {"success": True, "message": "Device removed. Sign in again to continue."}

    @app.get('/enterprise/people/{student_id}/devices')
    def student_devices(student_id: str, account=Depends(authenticated)):
        service.require(account, MANAGERS | {'teacher'})
        student = service.scoped_person(account, student_id)
        if student['role'] != 'student':
            fail(422, 'Select a student account.')
        return {'devices': safe(student.get('trusted_devices', []))}

    @app.delete("/enterprise/people/{student_id}/devices/{identifier}")
    def administrator_remove_device(student_id: str, identifier: str, account=Depends(authenticated)):
        service.require(account, MANAGERS | {"teacher"})
        student = service.scoped_person(account, student_id)
        if student["role"] != "student":
            fail(422, "Select a student device.")
        from security_controls import revoke_student_device
        revoke_student_device(service.db.students, student_id, identifier)
        service.audit(account, "device.removed_by_administrator", identifier, student_id=student_id)
        return {"success": True}

    @app.put("/enterprise/settings")
    def settings(payload: dict, account=Depends(authenticated)):
        service.require(account, {"owner", "teacher"})
        fields(payload, {"settings"})
        values = payload.get("settings")
        if not isinstance(values, dict):
            fail(422, "Settings must be an object.")
        fields(values, SETTINGS_FIELDS)
        if account['role'] == 'teacher' and account.get('institution_id') and set(values) - {'notification_email', 'timezone'}:
            fail(403, 'Institution policies and branding are managed by your institution owner.')
        if values.get('absence_reasons_enabled') is False:
            fail(422, 'Absence explanations are required for every absent session.')
        if 'allow_teacher_exports' in values and not isinstance(values['allow_teacher_exports'], bool):
            fail(422, 'Export preference must be a boolean.')
        for key, value in values.items():
            if key in {"attendance_threshold", "late_threshold"}:
                if not isinstance(value, (int, float)) or not 0 <= value <= 100:
                    fail(422, "Attendance thresholds must be percentages from 0 to 100.")
            elif key in {"absence_reasons_enabled", "allow_teacher_exports"}:
                if not isinstance(value, bool):
                    fail(422, key + " must be true or false.")
            else:
                text(value, key, 300, False)
        if any(k.startswith("pdf_") for k in values) and not service.plan(account)["limits"]["custom_pdf_branding"]:
            fail(403, "Custom PDF branding requires Premium.")
        if account["role"] == "owner":
            update = {"settings." + key: value for key, value in values.items()}
            if values.get("name"):
                update["name"] = values["name"]
            if update:
                service.db.institutions.update_one({"id": account["institution_id"]}, {"$set": update})
        else:
            if values:
                service.collection(account).update_one({"id": account["id"]}, {"$set": {"settings." + key: value for key, value in values.items()}})
        service.audit(account, "settings.updated", account.get("institution_id", account["id"]), fields=list(values))
        return {"success": True, "settings": values}

    @app.get("/enterprise/reports")
    def reports(department_id: str | None = None, class_id: str | None = None, teacher_id: str | None = None, batch_id: str | None = None, semester_id: str | None = None, start_date: str | None = None, end_date: str | None = None, account=Depends(authenticated)):
        service.require(account, MANAGERS | {"teacher"})
        if account['role'] == 'teacher' and account.get('institution_id'):
            tenant = service.db.institutions.find_one({'id': account['institution_id']}) or {}
            if tenant.get('settings', {}).get('allow_teacher_exports') is False:
                fail(403, 'Your institution has restricted teacher report exports.')
        for date in (start_date, end_date):
            if date:
                try:
                    if datetime.strptime(date, "%Y-%m-%d").strftime("%Y-%m-%d") != date:
                        raise ValueError()
                except ValueError:
                    fail(422, "Dates must use YYYY-MM-DD.")
        if start_date and end_date and start_date > end_date:
            fail(422, "The start date must be before the end date.")
        query = service.class_filter(account)
        if department_id:
            service.department(account, department_id)
            query = {"$and": [query, {"department_id": department_id}]}
        if teacher_id:
            teacher = service.scoped_person(account, teacher_id)
            if teacher['role'] != 'teacher':
                fail(422, 'Select a teacher.')
            query = {'$and': [query, {'teacher_id': teacher_id}]}
        if batch_id:
            batch = service.structure.scoped_unit(account, batch_id)
            if batch['kind'] != 'batch':
                fail(422, 'Select a batch for the report filter.')
        if semester_id:
            semester = service.structure.scoped_unit(account, semester_id)
            if semester['kind'] != 'semester':
                fail(422, 'Select a semester for the report filter.')
            semester_context = service.structure.context({'institution_id': semester['institution_id'], 'academic_unit_id': semester['id']})
            if not semester_context['batch_id'] or (batch_id and semester_context['batch_id'] != batch_id):
                fail(422, 'The selected semester does not match your batch filter.')
        classes = [service.scoped_class(account, class_id)] if class_id else list(service.db.classes.find(query))
        class_contexts = {cls['id']: service.structure.context(cls) for cls in classes}
        if class_id and ((department_id and classes[0].get('department_id') != department_id) or (teacher_id and classes[0].get('teacher_id') != teacher_id)):
            fail(422, 'The selected class does not match your department or teacher filter.')
        if class_id and batch_id and class_contexts[classes[0]['id']]['batch_id'] != batch_id:
            fail(422, 'The selected class does not match your batch filter.')
        if class_id and semester_id and class_contexts[classes[0]['id']]['semester_id'] != semester_id:
            fail(422, 'The selected class does not match your semester filter.')
        # Derive from the current tree so moving a course between semesters
        # updates reports without rewriting classrooms or attendance records.
        if batch_id or semester_id:
            classes = [cls for cls in classes if
                       (not batch_id or class_contexts[cls['id']]['batch_id'] == batch_id) and
                       (not semester_id or class_contexts[cls['id']]['semester_id'] == semester_id)]
        department_names = {row['id']: row.get('name', '') for row in service.db.departments.find(
            {'id': {'$in': list({cls.get('department_id') for cls in classes})}}, {'id': 1, 'name': 1})}
        trend = {}
        rows = []
        if sum(len(cls.get('students', [])) for cls in classes) > 20000:
            fail(413, "This report is too large. Select a department, teacher or class to reduce its size.")
        totals = {"present": 0, "absent": 0, "late": 0, "marks": 0}
        for cls in classes:
            context = class_contexts[cls['id']]
            for student in cls.get("students", []):
                counts = {"present": 0, "absent": 0, "late": 0}
                for date, entries in attendance_entries(student):
                    if (start_date and date < start_date) or (end_date and date > end_date):
                        continue
                    for session in entries:
                        key = {"P": "present", "A": "absent", "L": "late"}.get(str(session.get("status", "")).upper())
                        if key:
                            count = session.get("count", 1)
                            count = count if type(count) is int and 1 <= count <= 10000 else 1
                            counts[key] += count
                            totals[key] += count
                            totals["marks"] += count
                            day = trend.setdefault(date, {'date': date, 'present': 0, 'marks': 0})
                            day['marks'] += count
                            if key != 'absent':
                                day['present'] += count
                marks = sum(counts.values())
                rows.append({"department": department_names.get(cls.get('department_id'), ''), "class_name": cls["name"], "student_name": student.get("name"), "roll_number": student.get("rollNo"), **context, **counts, "attendance_percent": round((counts["present"] + counts["late"]) * 100 / marks, 1) if marks else None})
        return {"trend": [{**day, 'rate': round(day['present'] * 100 / day['marks'], 1) if day['marks'] else None} for _, day in sorted(trend.items())], "classes": [{"id": c["id"], "name": c["name"], **class_contexts[c['id']]} for c in classes], "rows": rows, "summary": {**totals, "students": workspace_student_count(service.db, classes), "student_class_records": len(rows), "classes": len(classes)}}

    @app.get("/super-admin/bootstrap/status")
    def bootstrap_status():
        return {"available": bool(os.environ.get("SUPER_ADMIN_BOOTSTRAP_SECRET")) and service.db.super_admins.count_documents({}) == 0}

    @app.post("/super-admin/bootstrap")
    def bootstrap(payload: dict, request: Request, response: Response):
        fields(payload, {"secret", "name", "email", "password"})
        service.rate_limit("bootstrap:" + (request.client.host if request.client else "unknown"), 5, 3600)
        secret = os.environ.get("SUPER_ADMIN_BOOTSTRAP_SECRET", "")
        if not secret or not secrets.compare_digest(str(payload.get("secret", "")), secret):
            fail(403, "Bootstrap is unavailable or the secret is incorrect.")
        parsed = parse(Signup, email=payload.get("email"), name=payload.get("name"), password=payload.get("password"), role="teacher")
        with service.lock("platform-bootstrap"):
            if service.db.super_admins.count_documents({}):
                fail(403, "The first administrator has already been created.")
            email = str(parsed.email).lower()
            if any(service.db[name].find_one({"email": email}) for name in ("users", "students")):
                fail(409, "Choose an email that is not already registered.")
            item = {"id": uid(), "email": email, "name": text(parsed.name, "name", 120), "password": service.hash_password(parsed.password), "role": "super_admin", "status": "active", "verified": True, "token_version": 0, "created_at": now()}
            service.db.super_admins.insert_one(item.copy())
            service.audit(item, "platform.bootstrapped", item["id"])
        return service.authenticate_response(item, response)

    @app.post("/super-admin/login")
    def platform_login(payload: Login, request: Request, response: Response):
        return login_account(payload, request, response, platform=True)

    @app.post("/super-admin/admins")
    def create_admin(payload: dict, account=Depends(authenticated)):
        service.require(account, {"super_admin"})
        fields(payload, {"email", "name", "password"})
        parsed = parse(Signup, **payload, role="teacher")
        email = str(parsed.email).lower()
        with service.lock("signup:" + email):
            if any(service.db[name].find_one({"email": email}) for name in ("users", "students", "super_admins")):
                fail(409, "This email already has an account.")
            item = {"id": uid(), "name": text(parsed.name, "name", 120), "email": email, "password": service.hash_password(parsed.password), "role": "super_admin", "status": "active", "verified": True, "token_version": 0, "created_at": now()}
            service.db.super_admins.insert_one(item.copy())
        service.audit(account, "platform.admin_created", item["id"])
        return account_public(item)

    @app.patch("/super-admin/institutions/{identifier}/status")
    def institution_status(identifier: str, payload: dict, account=Depends(authenticated)):
        service.require(account, {"super_admin"})
        fields(payload, {"status"})
        if not isinstance(payload.get("status"), str) or payload.get("status") not in {"active", "suspended"}:
            fail(422, "Choose active or suspended.")
        result = service.db.institutions.find_one_and_update({"id": identifier}, {"$set": {"status": payload["status"], "updated_at": now()}}, return_document=ReturnDocument.AFTER)
        if not result:
            fail(404, "Institution not found.")
        service.audit(account, "institution." + payload["status"], identifier)
        return safe(result)

    @app.patch("/super-admin/accounts/{identifier}/status")
    def account_status(identifier: str, payload: dict, account=Depends(authenticated)):
        service.require(account, {"super_admin"})
        fields(payload, {"status"})
        person = service.account_by_id(identifier)
        if person["role"] == "super_admin":
            fail(403, "Platform administrator suspension is not supported here.")
        if not isinstance(payload.get("status"), str) or payload.get("status") not in {"active", "suspended"}:
            fail(422, "Choose active or suspended.")
        service.collection(person).update_one({"id": identifier}, {"$set": {"status": payload["status"]}, "$inc": {"token_version": 1}})
        service.audit(account, "account." + payload["status"], identifier)
        return account_public(service.account_by_id(identifier))

    @app.patch("/super-admin/subscriptions/{identifier}")
    def subscription(identifier: str, payload: dict, account=Depends(authenticated)):
        service.require(account, {"super_admin"})
        fields(payload, {"plan_tier", "note"})
        tier = payload.get("plan_tier")
        if not isinstance(tier, str):
            fail(422, "Choose a valid plan.")
        tenant = service.db.institutions.find_one({"id": identifier})
        if tenant:
            if tier not in {"std", "premium"}:
                fail(422, "Institutions use Standard or Premium.")
            collection = service.db.institutions
            target = tenant
        else:
            target = service.account_by_id(identifier)
            if target["role"] != "teacher" or target.get("institution_id") or tier not in {"free", "pro"}:
                fail(422, "Individual teachers use Free or Teacher Pro.")
            collection = service.db.users
        note = text(payload.get("note", ""), "manual activation note", 1000)
        collection.update_one({"id": identifier}, {"$set": {"plan_tier": tier, "billing_status": "manually_activated", "updated_at": now()}})
        service.audit(account, "subscription.manually_updated", identifier, plan_tier=tier, note=note)
        return {"success": True, "plan_tier": tier, "billing_status": "manually_activated", "payments_enabled": False}

    @app.patch("/super-admin/plans/{tier}")
    def update_plan(tier: str, payload: dict, account=Depends(authenticated)):
        service.require(account, {"super_admin"})
        if tier not in PLANS:
            fail(404, "Plan not found.")
        fields(payload, {"limits"})
        limits = payload.get("limits")
        if not isinstance(limits, dict):
            fail(422, "Supply the limits to update.")
        fields(limits, PLANS[tier]["limits"])
        for key, value in limits.items():
            if key == "custom_pdf_branding":
                if not isinstance(value, bool):
                    fail(422, "Custom PDF branding must be true or false.")
            elif value is not None and (type(value) is not int or not 0 <= value <= 100000):
                fail(422, "Limits must be non-negative integers or null for unlimited.")
        service.db.plan_overrides.update_one({"id": tier}, {"$set": {"limits": {**PLANS[tier]["limits"], **limits}, "updated_at": now()}}, upsert=True)
        service.audit(account, "plan.updated", tier, limits=limits)
        return service.plan({"plan_tier": tier})

    @app.post("/super-admin/codes/{identifier}/regenerate")
    def regenerate_code(identifier: str, account=Depends(authenticated)):
        service.require(account, {"super_admin"})
        item = service.db.enterprise_codes.find_one({"id": identifier})
        if not item or item["kind"] == "invitation":
            fail(404, "Code not found.")
        value = "".join(secrets.choice("ABCDEFGHJKMNPQRSTUVWXYZ23456789") for _ in range(12))
        service.db.enterprise_codes.update_one({"id": identifier}, {"$set": {"code": value, "updated_at": now()}})
        if item["kind"] in {"institution", "department"}:
            service.db["institutions" if item["kind"] == "institution" else "departments"].update_one({"id": item["entity_id"]}, {"$set": {"code": value}})
        service.audit(account, "code.regenerated", identifier)
        return {"success": True, "code": value}

    return service
