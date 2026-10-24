export interface TestOffer { plan_id: string; name: string; amount: number | null; currency: 'INR' }
export interface TestPaymentConfig { enabled: boolean; mode: 'test'; offers: TestOffer[] }
export interface TestOrder { id: string; order_id: string; key_id: string; amount: number; currency: 'INR'; plan_id: string; mode: 'test' }
export interface TestPaymentProof { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }
export interface TestOrderStatus { status: 'created' | 'verified'; mode: 'test'; order_id: string; plan_id: string; payment_id?: string }
export interface TestAttempt { plan_id: string; key: string; order?: TestOrder; proof?: TestPaymentProof }
export interface TestVerification { verified: boolean; mode: string; payment_id: string; plan_id: string }

export function testAmount(amount: number | null): string {
  return amount === null ? 'Not configured' : new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(amount / 100);
}

export function validateTestOrder(order: TestOrder): void {
  if (!order || typeof order !== 'object' || Array.isArray(order) || order.mode !== 'test' || typeof order.key_id !== 'string' || !/^rzp_test_[A-Za-z0-9]+$/.test(order.key_id) || typeof order.order_id !== 'string' || !/^order_[A-Za-z0-9]+$/.test(order.order_id) || !['std', 'premium', 'pro'].includes(order.plan_id) || order.currency !== 'INR' || !Number.isSafeInteger(order.amount) || order.amount < 100 || order.amount > 100_000_000) {
    throw new Error('The server returned an invalid test checkout. Please contact support.');
  }
}

export function validTestProof(value: TestPaymentProof, orderId: string): boolean {
  return !!value && typeof value === 'object' && !Array.isArray(value) && value.razorpay_order_id === orderId && typeof value.razorpay_payment_id === 'string' && /^pay_[A-Za-z0-9]+$/.test(value.razorpay_payment_id) && typeof value.razorpay_signature === 'string' && /^[a-fA-F0-9]{64}$/.test(value.razorpay_signature);
}

export function restoreTestAttempt(raw: string | null): TestAttempt | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as TestAttempt;
    if (!value || typeof value !== 'object' || Array.isArray(value) || !['std', 'premium', 'pro'].includes(value.plan_id) || typeof value.key !== 'string' || !/^[A-Za-z0-9_-]{16,100}$/.test(value.key)) return null;
    if (value.order) { validateTestOrder(value.order); if (value.order.plan_id !== value.plan_id) return null; }
    if (value.proof && (!value.order || !validTestProof(value.proof, value.order.order_id))) return null;
    return value;
  } catch { return null; }
}

export function validateTestVerification(result: TestVerification, attempt: TestAttempt): void {
  if (!result || result.verified !== true || result.mode !== 'test' || result.payment_id !== attempt.proof?.razorpay_payment_id || result.plan_id !== attempt.plan_id) {
    throw new Error('The server has not confirmed this test payment. Please retry verification.');
  }
}

interface CheckoutOptions {
  key: string; order_id: string; amount: number; currency: string; name: string; description: string;
  handler: (proof: TestPaymentProof) => void;
  modal: { ondismiss: () => void };
  theme: { color: string };
}
export interface RazorpayCheckout {
  open: () => void;
  close?: () => void;
  on: (name: 'payment.failed', callback: () => void) => void;
}
declare global {
  interface Window { Razorpay?: new (options: CheckoutOptions) => RazorpayCheckout }
}
