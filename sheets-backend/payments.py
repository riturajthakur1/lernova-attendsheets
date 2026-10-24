"""Razorpay sandbox checkout. Test receipts never grant paid application access."""
import base64
import hashlib
import hmac
import json
import os
import re
import uuid
from datetime import datetime, timezone
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request as UrlRequest, build_opener

from fastapi import Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field
from starlette.concurrency import run_in_threadpool


OFFERS = (
    ('std', 'Standard', 'RAZORPAY_TEST_STANDARD_AMOUNT_PAISE'),
    ('premium', 'Premium', 'RAZORPAY_TEST_PREMIUM_AMOUNT_PAISE'),
    ('pro', 'Teacher Pro', 'RAZORPAY_TEST_PRO_AMOUNT_PAISE'),
)
IDENTIFIER = r'^[A-Za-z0-9_-]+$'
ORDER_ID = r'^order_[A-Za-z0-9]+$'
PAYMENT_ID = r'^pay_[A-Za-z0-9]+$'


def timestamp():
    return datetime.now(timezone.utc).isoformat()


def fail(status, message):
    raise HTTPException(status_code=status, detail=message)


class OrderRequest(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    plan_id: str = Field(pattern=r'^(std|premium|pro)$')
    idempotency_key: str = Field(min_length=16, max_length=100, pattern=IDENTIFIER)


class VerifyRequest(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    order_id: str = Field(max_length=100, pattern=ORDER_ID)
    payment_id: str = Field(max_length=100, pattern=PAYMENT_ID)
    signature: str = Field(pattern=r'^[a-fA-F0-9]{64}$')


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        # Never forward the Authorization header away from the fixed API origin.
        return None


class RazorpayTestGateway:
    """Only the fixed HTTPS Razorpay API is reachable; caller URLs are never used."""

    def request(self, key_id, secret, method, path, body=None):
        if not re.fullmatch(r'rzp_test_[A-Za-z0-9]+', key_id):
            fail(503, 'Razorpay test checkout is not configured.')
        if path != '/orders' and not re.fullmatch(r'/(orders/order_|payments/pay_)[A-Za-z0-9]+', path):
            fail(422, 'Invalid payment identifier.')
        headers = {'Authorization': 'Basic ' + base64.b64encode(f'{key_id}:{secret}'.encode()).decode(),
                   'Accept': 'application/json', 'Content-Type': 'application/json'}
        encoded = json.dumps(body).encode() if body is not None else None
        request = UrlRequest('https://api.razorpay.com/v1' + path, data=encoded, headers=headers, method=method)
        try:
            with build_opener(NoRedirect()).open(request, timeout=8) as response:
                raw = response.read(131073)
                if len(raw) > 131072:
                    raise ValueError('Oversized gateway response')
                result = json.loads(raw)
                if not isinstance(result, dict):
                    raise ValueError('Invalid gateway response')
                return result
        except (HTTPError, URLError, TimeoutError, OSError, ValueError, UnicodeError):
            # Gateway bodies can contain private account configuration. Never echo them.
            fail(502, 'Unable to confirm the Razorpay test request. Please try again later.')


class TestBillingService:
    def __init__(self, enterprise):
        self.enterprise = enterprise
        self.orders = enterprise.db.billing_test_orders
        self.events = enterprise.db.billing_test_events
        self.gateway = RazorpayTestGateway()
        self.orders.create_index([('account_id', 1), ('idempotency_key', 1)], unique=True)
        self.orders.create_index('order_id', unique=True, sparse=True)
        self.orders.create_index('payment_id', unique=True, sparse=True)
        self.events.create_index('digest', unique=True)

    def configuration(self):
        key_id = os.getenv('RAZORPAY_TEST_KEY_ID', '').strip()
        secret = os.getenv('RAZORPAY_TEST_KEY_SECRET', '').strip()
        configured = bool(re.fullmatch(r'rzp_test_[A-Za-z0-9]+', key_id) and secret)
        offers = []
        for plan_id, name, variable in OFFERS:
            raw = os.getenv(variable, '').strip()
            amount = int(raw) if len(raw) <= 9 and raw.isascii() and raw.isdecimal() else None
            if amount is not None and not 100 <= amount <= 100_000_000:
                amount = None
            offers.append({'plan_id': plan_id, 'name': name, 'amount': amount, 'currency': 'INR'})
        return {'enabled': configured and any(offer['amount'] is not None for offer in offers), 'mode': 'test', 'offers': offers}

    def credentials(self):
        config = self.configuration()
        if not config['enabled']:
            fail(503, 'Razorpay test checkout is not configured.')
        return os.getenv('RAZORPAY_TEST_KEY_ID', '').strip(), os.getenv('RAZORPAY_TEST_KEY_SECRET', '').strip()

    def authorize(self, account, plan_id=None):
        self.enterprise.require(account, {'owner', 'teacher'})
        if not account.get('verified'):
            fail(403, 'Verify your email before opening test checkout.')
        if account['role'] == 'owner':
            institution = self.enterprise.db.institutions.find_one({'id': account.get('institution_id')})
            if not institution or institution.get('owner_id') != account['id']:
                fail(403, 'Only the institution owner can manage test checkout.')
            if plan_id is not None and plan_id not in {'std', 'premium'}:
                fail(403, 'Choose an institution plan.')
        elif account.get('institution_id') or plan_id is not None and plan_id != 'pro':
            fail(403, 'Only independent teachers can test Teacher Pro checkout.')

    def owned_order(self, account, order_id):
        self.authorize(account)
        order = self.orders.find_one({'order_id': order_id, 'account_id': account['id']})
        if not order or order.get('institution_id') != account.get('institution_id'):
            fail(404, 'Test order not found.')
        return order

    def checkout_response(self, order):
        return {key: order[key] for key in ('id', 'order_id', 'key_id', 'amount', 'currency', 'plan_id', 'mode')}

    def create_order(self, account, payload):
        self.authorize(account, payload.plan_id)
        key_id, secret = self.credentials()
        offer = next(item for item in self.configuration()['offers'] if item['plan_id'] == payload.plan_id)
        if offer['amount'] is None:
            fail(503, 'The test checkout amount has not been configured for this plan.')
        self.enterprise.rate_limit('test-order:' + account['id'], 12)
        with self.enterprise.lock('test-order:' + account['id']):
            query = {'account_id': account['id'], 'idempotency_key': payload.idempotency_key}
            previous = self.orders.find_one(query)
            if previous:
                if previous['plan_id'] != payload.plan_id or previous['key_id'] != key_id:
                    fail(409, 'This checkout attempt belongs to a different plan or test key.')
                if not previous.get('order_id'):
                    fail(409, 'The previous test order could not be confirmed. Start a new checkout attempt later.')
                return self.checkout_response(previous)
            identifier = uuid.uuid4().hex
            order = {**query, 'id': identifier, 'institution_id': account.get('institution_id'),
                     'plan_id': payload.plan_id, 'key_id': key_id, 'mode': 'test', 'amount': offer['amount'],
                     'currency': 'INR', 'status': 'creating', 'created_at': timestamp()}
            # Persist intent first. A lost gateway response must never cause an automatic write retry.
            self.orders.insert_one(order.copy())
            try:
                remote = self.gateway.request(key_id, secret, 'POST', '/orders', {
                    'amount': order['amount'], 'currency': 'INR', 'receipt': 'test_' + identifier,
                    'partial_payment': False, 'notes': {'mode': 'test', 'plan_id': payload.plan_id},
                })
                order_id = remote.get('id')
                if (not isinstance(order_id, str) or not re.fullmatch(ORDER_ID, order_id)
                        or type(remote.get('amount')) is not int or remote['amount'] != order['amount']
                        or remote.get('currency') != 'INR' or remote.get('status') != 'created'):
                    fail(502, 'Razorpay returned an unexpected test order. Please contact support.')
                self.orders.update_one({'id': identifier}, {'$set': {'order_id': order_id, 'status': 'created'}})
                order.update(order_id=order_id, status='created')
                return self.checkout_response(order)
            except Exception:
                self.orders.update_one({'id': identifier}, {'$set': {'status': 'unconfirmed'}})
                raise

    def reconcile(self, order, payment_id):
        key_id, secret = self.credentials()
        if key_id != order['key_id']:
            fail(409, 'This test order belongs to a different Razorpay test key.')
        payment = self.gateway.request(key_id, secret, 'GET', '/payments/' + payment_id)
        remote_order = self.gateway.request(key_id, secret, 'GET', '/orders/' + order['order_id'])
        if (payment.get('id') != payment_id or payment.get('order_id') != order['order_id']
                or type(payment.get('amount')) is not int or payment['amount'] != order['amount']
                or payment.get('currency') != order['currency'] or payment.get('status') != 'captured'
                or payment.get('captured') is not True or type(payment.get('amount_refunded')) is not int
                or payment['amount_refunded'] != 0
                or payment.get('refund_status') is not None
                or remote_order.get('id') != order['order_id'] or remote_order.get('status') != 'paid'
                or type(remote_order.get('amount')) is not int or remote_order['amount'] != order['amount']
                or remote_order.get('currency') != order['currency']
                or type(remote_order.get('amount_paid')) is not int or remote_order['amount_paid'] != order['amount']
                or type(remote_order.get('amount_due')) is not int or remote_order['amount_due'] != 0):
            fail(409, 'The test payment is not fully captured for this order. Confirm its status and try again.')
        if order.get('payment_id') and order['payment_id'] != payment_id:
            fail(409, 'This test order has already been verified with another payment.')
        self.orders.update_one({'id': order['id']}, {'$set': {
            'status': 'verified', 'payment_id': payment_id, 'verified_at': order.get('verified_at') or timestamp(),
        }})
        # Deliberately do not update users, institutions, paid quotas or live billing status.
        return {'verified': True, 'mode': 'test', 'payment_id': payment_id, 'plan_id': order['plan_id']}

    def verify(self, account, payload):
        order = self.owned_order(account, payload.order_id)
        self.enterprise.rate_limit('test-verify:' + account['id'], 40)
        key_id, secret = self.credentials()
        if key_id != order['key_id']:
            fail(409, 'This test order belongs to a different Razorpay test key.')
        expected = hmac.new(secret.encode(), f"{order['order_id']}|{payload.payment_id}".encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, payload.signature.lower()):
            fail(400, 'Test payment signature could not be verified.')
        with self.enterprise.lock('test-verify:' + order['id']):
            current = self.orders.find_one({'id': order['id']})
            return self.reconcile(current, payload.payment_id)

    def order_status(self, account, order_id):
        order = self.owned_order(account, order_id)
        return {key: order[key] for key in ('order_id', 'plan_id', 'status', 'mode', 'amount', 'currency', 'payment_id') if key in order}

    def webhook(self, raw, signature):
        secret = os.getenv('RAZORPAY_TEST_WEBHOOK_SECRET', '').strip()
        if not secret or not self.configuration()['enabled']:
            fail(503, 'Razorpay test webhooks are not configured.')
        expected = hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest()
        if not re.fullmatch(r'[a-fA-F0-9]{64}', signature or '') or not hmac.compare_digest(expected, signature.lower()):
            fail(400, 'Invalid webhook signature.')
        try:
            event = json.loads(raw)
        except (ValueError, UnicodeError):
            fail(400, 'Invalid webhook payload.')
        if not isinstance(event, dict):
            fail(400, 'Invalid webhook payload.')
        if event.get('event') not in {'payment.captured', 'order.paid'}:
            return {'received': True, 'ignored': True}
        payload = event.get('payload')
        payment_wrapper = payload.get('payment') if isinstance(payload, dict) else None
        payment = payment_wrapper.get('entity') if isinstance(payment_wrapper, dict) else None
        if not isinstance(payment, dict):
            fail(400, 'Missing webhook payment.')
        order_id, payment_id = payment.get('order_id'), payment.get('id')
        if not isinstance(order_id, str) or not re.fullmatch(ORDER_ID, order_id) or not isinstance(payment_id, str) or not re.fullmatch(PAYMENT_ID, payment_id):
            fail(400, 'Invalid webhook payment identifier.')
        order = self.orders.find_one({'order_id': order_id, 'mode': 'test'})
        if not order:
            return {'received': True, 'ignored': True}
        digest = hashlib.sha256(raw).hexdigest()
        with self.enterprise.lock('test-verify:' + order['id']):
            if self.events.find_one({'digest': digest}):
                return {'received': True, 'duplicate': True}
            current = self.orders.find_one({'id': order['id']})
            self.reconcile(current, payment_id)
            self.events.insert_one({'digest': digest, 'order_id': order_id, 'processed_at': timestamp()})
        return {'received': True}


def register_test_billing(app, enterprise, verify_token):
    service = TestBillingService(enterprise)

    def authenticated(email=Depends(verify_token)):
        account = enterprise.current_user(email)
        enterprise.validate_active(account)
        return account

    @app.get('/billing/test/config')
    def config():
        return service.configuration()

    @app.post('/billing/test/orders')
    def create_order(payload: OrderRequest, account=Depends(authenticated)):
        return service.create_order(account, payload)

    @app.post('/billing/test/verify')
    def verify(payload: VerifyRequest, account=Depends(authenticated)):
        return service.verify(account, payload)

    @app.get('/billing/test/orders/{order_id}')
    def order_status(order_id: str, account=Depends(authenticated)):
        if not re.fullmatch(ORDER_ID, order_id) or len(order_id) > 100:
            fail(404, 'Test order not found.')
        return service.order_status(account, order_id)

    @app.post('/billing/test/webhook')
    async def webhook(request: Request):
        raw = await request.body()
        if len(raw) > 131072:
            fail(413, 'Webhook payload is too large.')
        return await run_in_threadpool(service.webhook, raw, request.headers.get('x-razorpay-signature', ''))

    return service
