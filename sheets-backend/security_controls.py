"""Shared controls for legacy and enterprise routes. No application data is seeded."""
from datetime import datetime, timedelta, timezone
import ipaddress
import hashlib
import hmac
import logging
import math
import secrets
import json
import asyncio
import os
import time
import threading
from collections import OrderedDict
import jwt
from fastapi import HTTPException
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool
from pymongo import ReturnDocument


class LocalRequestBudget:
    """Bound unauthenticated traffic before it causes any database operation."""
    def __init__(self, maximum_keys=10000):
        self.windows = OrderedDict()
        self.maximum_keys = maximum_keys
        self.lock = threading.Lock()

    def allow(self, key, limit, seconds=60):
        timestamp = time.monotonic()
        with self.lock:
            count, expires = self.windows.pop(key, (0, timestamp + seconds))
            if expires <= timestamp:
                count, expires = 0, timestamp + seconds
            self.windows[key] = (count + 1, expires)
            while len(self.windows) > self.maximum_keys:
                self.windows.popitem(last=False)
            return count < limit


def safe_json_document(value, depth=0):
    if depth > 24:
        raise ValueError('Request nesting is too deep')
    if isinstance(value, float) and not math.isfinite(value):
        raise ValueError('Numbers must be finite')
    if isinstance(value, dict):
        for key, item in value.items():
            if key.startswith('$') or '\x00' in key or key in {'__proto__', 'prototype', 'constructor'}:
                raise ValueError('Unsupported object key')
            safe_json_document(item, depth + 1)
    elif isinstance(value, list):
        if len(value) > 10000:
            raise ValueError('Request contains too many items')
        for item in value:
            safe_json_document(item, depth + 1)


def consume_mail_budget(db):
    """A provider-wide daily cap shared across workers limits email costs."""
    limit = max(0, int(os.getenv('EMAIL_DAILY_SEND_LIMIT', '200')))
    if not limit:
        return False
    timestamp = datetime.now(timezone.utc)
    row = db.db.enterprise_limits.find_one_and_update(
        {'_id': 'email-budget:' + timestamp.strftime('%Y-%m-%d')},
        {'$inc': {'count': 1}, '$setOnInsert': {'expires_at': timestamp + timedelta(days=2)}},
        upsert=True, return_document=ReturnDocument.AFTER)
    return row['count'] <= limit


class RequestSizeLimit:
    """Bound streamed bodies too; Content-Length is optional and client-controlled."""
    def __init__(self, app, maximum=5_000_000):
        self.app, self.maximum = app, maximum

    async def __call__(self, scope, receive, send):
        if scope['type'] != 'http' or scope.get('method') in {'GET', 'HEAD', 'OPTIONS'}:
            return await self.app(scope, receive, send)
        chunks, size = [], 0
        deadline = time.monotonic() + 30
        while True:
            try:
                message = await asyncio.wait_for(receive(), timeout=max(0, deadline - time.monotonic()))
            except TimeoutError:
                return await JSONResponse({'detail': 'Request body timed out'}, status_code=408)(scope, receive, send)
            if message['type'] == 'http.disconnect':
                return
            chunk = message.get('body', b'')
            size += len(chunk)
            if size > self.maximum:
                response = JSONResponse({'detail': 'Request exceeds the 5 MB limit'}, status_code=413)
                return await response(scope, receive, send)
            chunks.append(chunk)
            if not message.get('more_body', False):
                break
        body = b''.join(chunks)
        content_type = dict(scope.get('headers', [])).get(b'content-type', b'').lower()
        if (not content_type or b'application/json' in content_type or b'+json' in content_type) and body:
            try:
                safe_json_document(json.loads(body))
            except (ValueError, RecursionError, UnicodeDecodeError):
                response = JSONResponse({'detail': 'Invalid or unsupported JSON request'}, status_code=422)
                return await response(scope, receive, send)
        delivered = False
        async def bounded_receive():
            nonlocal delivered
            if not delivered:
                delivered = True
                return {'type': 'http.request', 'body': body, 'more_body': False}
            return await receive()
        return await self.app(scope, bounded_receive, send)


def validate_roster(rows):
    identifiers = set()
    for row in rows:
        identifier = row.get('id')
        if not isinstance(identifier, (str, int)) or isinstance(identifier, bool) or not str(identifier) or str(identifier) in identifiers:
            raise ValueError('Each student must have a distinct ID')
        identifiers.add(str(identifier))
        if not isinstance(row.get('name'), str) or not row['name'].strip() or len(row['name']) > 160:
            raise ValueError('Each student needs a valid name')
        attendance = row.get('attendance', {})
        if not isinstance(attendance, dict) or len(attendance) > 10000:
            raise ValueError('Invalid attendance record')
        for date, entry in attendance.items():
            try:
                if datetime.strptime(date, '%Y-%m-%d').strftime('%Y-%m-%d') != date:
                    raise ValueError()
            except (TypeError, ValueError):
                raise ValueError('Attendance dates must use YYYY-MM-DD')
            if isinstance(entry, dict) and 'count' in entry and (not isinstance(entry['count'], int) or isinstance(entry['count'], bool) or not 1 <= entry['count'] <= 100):
                raise ValueError('Attendance counts must be whole numbers from 1 to 100')
            if entry is None or isinstance(entry, str) and entry in {'P', 'A', 'L'}:
                continue
            if not isinstance(entry, dict):
                raise ValueError('Attendance must be P, A, L or a session record')
            if 'sessions' in entry:
                sessions = entry['sessions']
                if not isinstance(sessions, list) or len(sessions) > 100:
                    raise ValueError('A day can contain at most 100 sessions')
                seen = set()
                for session in sessions:
                    if not isinstance(session, dict) or not isinstance(session.get('id'), str) or not session['id'] or len(session['id']) > 120:
                        raise ValueError('Each session needs a valid ID')
                    if 'count' in session and (not isinstance(session['count'], int) or isinstance(session['count'], bool) or not 1 <= session['count'] <= 100):
                        raise ValueError('Session counts must be whole numbers from 1 to 100')
                    if session['id'] in seen or session.get('status') not in {'P', 'A', 'L', None}:
                        raise ValueError('Duplicate session or invalid attendance status')
                    seen.add(session['id'])
            elif entry.get('status') not in {'P', 'A', 'L', None}:
                raise ValueError('Invalid attendance status')
    return rows


class AuthEmail(str):
    def __new__(cls, account, claims):
        value = super().__new__(cls, account['email'])
        value.account = account
        value.role = account.get('role', 'teacher')
        value.claims = claims
        return value


def account_collection(db, role):
    return db.db['students' if role == 'student' else 'super_admins' if role == 'super_admin' else 'users']


def find_account(db, email, role=None):
    collections = [account_collection(db, role)] if role else [db.db['users'], db.db['students'], db.db['super_admins']]
    for collection in collections:
        account = collection.find_one({'email': str(email).strip().lower()})
        if account:
            account.setdefault('role', 'student' if collection.name == 'students' else 'super_admin' if collection.name == 'super_admins' else 'teacher')
            return account
    return None


def revoke_student_device(collection, student_id, device_id):
    """Remove either stored identifier format without replacing a device snapshot."""
    removed = False
    for field in ('id', 'device_id'):
        result = collection.update_one(
            {'id': student_id, f'trusted_devices.{field}': device_id},
            {'$pull': {'trusted_devices': {field: device_id}},
             '$set': {'device_initialized': True}, '$inc': {'token_version': 1}},
        )
        removed = removed or result.matched_count > 0
    return removed


def issue_token(db, data, secret, algorithm, lifetime):
    claims = data.copy()
    account = find_account(db, claims.get('sub', ''), claims.get('role'))
    if not account:
        raise HTTPException(401, 'Account no longer exists')
    if (claims.get('uid', account['id']) != account['id'] or
            claims.get('token_version', account.get('token_version', 0)) != account.get('token_version', 0)):
        raise HTTPException(401, 'Your credentials changed. Please sign in again.')
    now = datetime.now(timezone.utc)
    claims.update(sub=account['email'], uid=account['id'], role=account['role'],
                  token_version=account.get('token_version', 0), iat=now, exp=now + lifetime,
                  jti=secrets.token_urlsafe(24))
    return jwt.encode(claims, secret, algorithm=algorithm)


def authenticate(request, credentials, db, secret, algorithm, cookie_name, origins, service=None):
    token = credentials.credentials if credentials else request.cookies.get(cookie_name)
    if not token:
        raise HTTPException(401, 'Not authenticated')
    if not credentials and request.method not in {'GET', 'HEAD', 'OPTIONS'}:
        origin = request.headers.get('origin')
        if not origin or origin not in origins:
            raise HTTPException(403, 'Untrusted request origin')
    try:
        claims = jwt.decode(token, secret, algorithms=[algorithm], options={'require': ['exp', 'sub', 'uid', 'role', 'jti', 'token_version']})
    except jwt.PyJWTError:
        raise HTTPException(401, 'Your session has expired. Please sign in again.')
    if not isinstance(claims.get('sub'), str) or not claims['sub']:
        raise HTTPException(401, 'Invalid session')
    account = find_account(db, claims['sub'], claims['role'])
    if (not account or account['id'] != claims['uid'] or account['role'] != claims['role']
            or account.get('token_version', 0) != claims['token_version']
            or db.db['revoked_tokens'].find_one({'_id': claims['jti']})):
        raise HTTPException(401, 'Your session is no longer valid. Please sign in again.')
    if account.get('status', 'active') not in {'active', 'verified'} or account.get('suspended'):
        raise HTTPException(403, 'This account is unavailable. Contact your administrator.')
    path = request.url.path
    role = account['role']
    if role == 'student':
        trusted = any(d.get('id') == claims.get('device_id') for d in account.get('trusted_devices', []))
        pending = bool(claims.get('device_pending'))
        if pending and path not in {'/auth/me', '/auth/logout', '/enterprise/device-approvers', '/enterprise/devices/request'}:
            raise HTTPException(403, 'Device approval required. Sign in again after approval.')
        if not pending and not trusted:
            raise HTTPException(401, 'This device is no longer trusted. Please sign in again.')
    if path.startswith(('/classes', '/sessions', '/teacher/')) or (path.startswith('/qr/') and path != '/qr/scan'):
        if role != 'teacher':
            raise HTTPException(403, 'Only the assigned teacher may use this classroom endpoint.')
    if path.startswith(('/student/', '/class/verify/')) or path == '/qr/scan':
        if role != 'student':
            raise HTTPException(403, 'Student access required')
    if path == '/auth/delete-account' and role != 'teacher':
        raise HTTPException(403, 'Manage institutional accounts through administration.')
    if path == '/auth/student/delete-account' and role != 'student':
        raise HTTPException(403, 'Student access required')
    request.state.account_id = account["id"]
    identity = AuthEmail(account, claims)
    if service:
        service.validate_active(account)
        path_group = 'reports' if path.endswith('/reports') else 'qr-scan' if path == '/qr/scan' else 'api'
        service.rate_limit(f'account-budget:{account["id"]}:{path_group}',
                           10 if path_group == 'reports' else 20 if path_group == 'qr-scan' else 300, 60)
        service.authorize_request(request, account)
    return identity


def install_http_controls(app, db, production=False, allowed_origins=None):
    app.add_middleware(RequestSizeLimit)
    db.db['request_limits'].create_index('expires_at', expireAfterSeconds=0)
    db.db['revoked_tokens'].create_index('expires_at', expireAfterSeconds=0)
    retired = {'/auth/signup', '/auth/student/signup', '/auth/verify-email', '/auth/verify-email-legacy',
               '/auth/student/verify-email', '/auth/resend-verification', '/auth/login', '/auth/student/login',
               '/student/request-device'}
    ingress = LocalRequestBudget()
    audit_budget = LocalRequestBudget()
    db.db.security_events.create_index('expires_at', expireAfterSeconds=0)

    def finish(response):
        response.headers['X-Content-Type-Options'] = 'nosniff'
        response.headers['X-Frame-Options'] = 'DENY'
        response.headers['Referrer-Policy'] = 'no-referrer'
        response.headers['Permissions-Policy'] = 'camera=(), microphone=(), geolocation=()'
        response.headers['Cache-Control'] = 'no-store'
        if production:
            response.headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains'
            response.headers['Content-Security-Policy'] = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
        return response

    @app.middleware('http')
    async def security_headers(request, call_next):
        proxy_key = os.getenv('API_PROXY_SECRET', '')
        public_probe = request.url.path == '/health' and request.method in {'GET', 'HEAD'}
        signed_webhook = request.url.path == '/billing/test/webhook' and request.method == 'POST'
        if proxy_key and not public_probe and not signed_webhook:
            supplied = request.headers.get('x-lernova-proxy-key', '')
            if not hmac.compare_digest(supplied.encode(), proxy_key.encode()):
                return finish(JSONResponse({'detail': 'Use the application website to access this API.'}, status_code=403))
            address = request.headers.get('x-lernova-client-ip')
            if address:
                try:
                    address = str(ipaddress.ip_address(address))
                except ValueError:
                    return finish(JSONResponse({'detail': 'Invalid proxy client address.'}, status_code=400))
                request.scope['client'] = (address, 0)
        if request.method not in {'GET', 'HEAD', 'OPTIONS'} and request.headers.get('origin') and allowed_origins is not None and request.headers['origin'] not in allowed_origins:
            return finish(JSONResponse({'detail': 'Untrusted request origin'}, status_code=403))
        address = request.client.host if request.client else 'unknown'
        path = request.url.path
        if not public_probe and request.method != 'OPTIONS' and not ingress.allow(('ip', address), int(os.getenv('API_REQUESTS_PER_MINUTE', '300'))):
            return finish(JSONResponse({'detail': 'Too many requests. Please wait a minute.'}, status_code=429, headers={'Retry-After': '60'}))
        if request.url.path in retired:
            return finish(JSONResponse({'detail': 'Please use the updated sign-in and enrollment screens.'}, status_code=410))
        if len(path) > 512 or len(request.url.query) > 4096:
            return finish(JSONResponse({'detail': 'Request URL is too long'}, status_code=414))
        try:
            length = int(request.headers.get('content-length', '0'))
        except ValueError:
            return finish(JSONResponse({'detail': 'Invalid content length'}, status_code=400))
        if length > 5_000_000:
            return finish(JSONResponse({'detail': 'Request exceeds the 5 MB limit'}, status_code=413))
        path = request.url.path
        if request.method == 'POST' and (path.startswith(('/auth/', '/enterprise/auth/', '/enterprise/bootstrap', '/super-admin/', '/privacy/guardian/')) or path == '/contact'):
            if not ingress.allow(('auth', address, path), 20):
                return finish(JSONResponse({'detail': 'Too many attempts. Please wait a minute.'}, status_code=429, headers={'Retry-After': '60'}))
            # Shared, atomic counter across workers. Do not trust client-supplied forwarding headers.
            address = request.client.host if request.client else 'unknown'
            window = int(datetime.now(timezone.utc).timestamp()) // 60
            key = hashlib.sha256(f'{address}|{path}|{window}'.encode()).hexdigest()
            try:
                record = await run_in_threadpool(db.db['request_limits'].find_one_and_update, {'_id': key},
                    {'$inc': {'count': 1}, '$setOnInsert': {'expires_at': datetime.now(timezone.utc) + timedelta(minutes=2)}},
                    upsert=True, return_document=ReturnDocument.AFTER)
            except Exception:
                return finish(JSONResponse({'detail': 'Sign-in service temporarily unavailable'}, status_code=503))
            if record['count'] > 20:
                return finish(JSONResponse({'detail': 'Too many attempts. Please wait a minute.'}, status_code=429, headers={'Retry-After': '60'}))
        try:
            response = await call_next(request)
            if response.status_code in {401, 403, 429} and audit_budget.allow(f'{address}:{response.status_code}', 1):
                try:
                    await run_in_threadpool(db.db.security_events.insert_one, {
                        'event': 'request_rejected', 'status': response.status_code,
                        'actor_id': getattr(request.state, 'account_id', None),
                        'source_hash': hmac.new(os.environ['SECRET_KEY'].encode(), address.encode(), hashlib.sha256).hexdigest(),
                        'created_at': datetime.now(timezone.utc), 'expires_at': datetime.now(timezone.utc) + timedelta(days=366)})
                except Exception:
                    logging.getLogger('uvicorn.error').warning('Security event storage unavailable')
            return finish(response)
        except Exception as error:
            event_id = secrets.token_hex(8)
            logging.getLogger('uvicorn.error').error('Request %s failed (%s)', event_id, type(error).__name__)
            return finish(JSONResponse({'detail': 'The service could not complete this request. Please retry.', 'reference': event_id}, status_code=500))


def consume_reset_code(db, email, code):
    collection = db.db['password_reset_codes']
    record = collection.find_one_and_update({'email': str(email), '$or': [{'attempts': {'$lt': 5}}, {'attempts': {'$exists': False}}]},
                                           {'$inc': {'attempts': 1}}, return_document=ReturnDocument.AFTER)
    if not record:
        raise HTTPException(400, 'Invalid or expired verification code')
    expires = record.get('expires_at_dt')
    if not expires or expires.replace(tzinfo=timezone.utc) <= datetime.now(timezone.utc):
        raise HTTPException(400, 'Invalid or expired verification code')
    code_hash = db._hash_one_time_code(code)
    import hmac
    if not hmac.compare_digest(record.get('code_hash', ''), code_hash):
        raise HTTPException(400, 'Invalid or expired verification code')
    consumed = collection.delete_one({'_id': record['_id'], 'code_hash': code_hash})
    if not consumed.deleted_count:
        raise HTTPException(400, 'Verification code has already been used')


def reset_account_password(db, account, password_hash):
    account_collection(db, account['role']).update_one({'id': account['id']},
        {'$set': {'password': password_hash}, '$inc': {'token_version': 1}})


def public_account(identity):
    account = identity.account
    return {key: account.get(key) for key in ('id', 'email', 'name', 'role', 'institution_id', 'department_id', 'batch_id', 'plan_tier', 'teacher_id')} | {
        'device_pending': bool(identity.claims.get('device_pending'))}
