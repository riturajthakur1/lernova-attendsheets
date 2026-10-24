'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Script from 'next/script';
import { CheckCircle2, CreditCard, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';
import { authRequest, useAuth } from '@/lib/auth-context-email';
import { currentAccessToken } from '@/lib/api-client';
import { restoreTestAttempt, testAmount, validateTestOrder, validateTestVerification, validTestProof, type RazorpayCheckout, type TestAttempt, type TestOrder, type TestOrderStatus, type TestPaymentConfig, type TestPaymentProof, type TestVerification } from '@/lib/test-checkout';
import styles from './test-checkout.module.css';

function subscribe(listener: () => void) {
  window.addEventListener('storage', listener);
  window.addEventListener('lernova:test-order', listener);
  return () => { window.removeEventListener('storage', listener); window.removeEventListener('lernova:test-order', listener); };
}

export function TestCheckout({ initialPlan = 'std' }: { initialPlan?: string }) {
  const { user, token } = useAuth();
  const eligible = user?.role === 'owner' ? ['std', 'premium'] : user?.role === 'teacher' && !user.institution_id ? ['pro'] : [];
  if (!user || !token || !eligible.length) return null;
  return <AccountTestCheckout key={`${user.id}:${token}`} accountId={user.id} token={token} eligible={eligible} initialPlan={initialPlan} />;
}

function AccountTestCheckout({ accountId, token, eligible, initialPlan }: { accountId: string; token: string; eligible: string[]; initialPlan: string }) {
  const nonce = typeof document === 'undefined' ? undefined : document.querySelector<HTMLMetaElement>('meta[name="csp-nonce"]')?.content;
  const [config, setConfig] = useState<TestPaymentConfig | null>(null);
  const [plan, setPlan] = useState(initialPlan);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [scriptReady, setScriptReady] = useState(false);
  const [verified, setVerified] = useState(false);
  const alive = useRef(true);
  const running = useRef(false);
  const verifying = useRef(false);
  const checkout = useRef<RazorpayCheckout | null>(null);
  const storageKey = `lernova:test-checkout:${accountId}`;
  const rawAttempt = useSyncExternalStore(subscribe, () => sessionStorage.getItem(storageKey), () => null);
  const attempt = restoreTestAttempt(rawAttempt);
  const offers = config?.offers.filter(offer => eligible.includes(offer.plan_id)) || [];
  const selected = offers.find(offer => offer.plan_id === (attempt?.plan_id || plan)) || offers[0];

  function isCurrent() { return alive.current && currentAccessToken() === token; }
  function saveAttempt(value: TestAttempt | null) {
    if (value) sessionStorage.setItem(storageKey, JSON.stringify(value)); else sessionStorage.removeItem(storageKey);
    window.dispatchEvent(new Event('lernova:test-order'));
  }
  function success() {
    saveAttempt(null); setVerified(true); setError('');
    setNotice('Test payment verified. No money was charged and your current workspace plan is unchanged.');
  }
  async function loadConfig(signal?: AbortSignal) {
    try {
      const result = await authRequest<TestPaymentConfig>('/billing/test/config', { signal }, false);
      if (isCurrent() && !signal?.aborted) { setConfig(result); setError(''); }
    } catch (err) { if (isCurrent() && !signal?.aborted) setError(err instanceof Error ? err.message : 'Unable to load test checkout.'); }
  }
  useEffect(() => {
    alive.current = true;
    const controller = new AbortController();
    authRequest<TestPaymentConfig>('/billing/test/config', { signal: controller.signal }, false)
      .then(result => { if (!controller.signal.aborted) setConfig(result); })
      .catch(err => { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Unable to load test checkout.'); });
    return () => { alive.current = false; controller.abort(); checkout.current?.close?.(); };
  }, []);

  async function verifyPayment(value: TestAttempt) {
    if (!isCurrent() || verifying.current || !value.order || !value.proof) return;
    verifying.current = true; running.current = true; setBusy(true); setError(''); setNotice('Confirming the test payment with Razorpay…');
    try {
      const result = await authRequest<TestVerification>('/billing/test/verify', { method: 'POST', body: JSON.stringify({ order_id: value.order.order_id, payment_id: value.proof.razorpay_payment_id, signature: value.proof.razorpay_signature }) });
      if (!isCurrent()) return;
      validateTestVerification(result, value); success();
    } catch (err) { if (isCurrent()) { setError(err instanceof Error ? err.message : 'Verification is pending. Please retry.'); setNotice('Your test order is saved in this browser tab. Retry verification without creating another order.'); } }
    finally { verifying.current = false; running.current = false; if (isCurrent()) setBusy(false); }
  }

  async function start() {
    if (!isCurrent() || running.current || !selected || !window.Razorpay) return;
    running.current = true; setBusy(true); setError(''); setNotice(''); setVerified(false);
    let opened = false;
    try {
      let pending: TestAttempt = attempt || { plan_id: selected.plan_id, key: crypto.randomUUID() };
      saveAttempt(pending);
      if (!pending.order) {
        const order = await authRequest<TestOrder>('/billing/test/orders', { method: 'POST', body: JSON.stringify({ plan_id: pending.plan_id, idempotency_key: pending.key }) });
        if (!isCurrent()) return;
        validateTestOrder(order);
        if (order.plan_id !== pending.plan_id) throw new Error('The test order does not match the selected plan. Please contact support.');
        pending = { ...pending, order }; saveAttempt(pending);
      }
      const order = pending.order!;
      const instance = new window.Razorpay({
        key: order.key_id, order_id: order.order_id, amount: order.amount, currency: order.currency,
        name: 'Lernova Attendsheets', description: `${selected.name} — test checkout`, theme: { color: '#008d70' },
        handler: (proof: TestPaymentProof) => {
          if (!isCurrent() || verifying.current) return;
          if (!validTestProof(proof, order.order_id)) { setError('The checkout response did not match this test order. Please check its status.'); running.current = false; setBusy(false); return; }
          const completed = { ...pending, proof }; saveAttempt(completed); void verifyPayment(completed);
        },
        modal: { ondismiss: () => {
          if (isCurrent() && !verifying.current) { running.current = false; setBusy(false); setNotice('Test checkout closed. Your order is saved; you can reopen it or continue to your dashboard.'); }
        } },
      });
      instance.on('payment.failed', () => { if (isCurrent()) setError('The test payment did not complete. Retry in checkout or close it to try again.'); });
      checkout.current = instance; instance.open(); opened = true;
    } catch (err) { if (isCurrent()) { setError(err instanceof Error ? err.message : 'Unable to open test checkout.'); setNotice('Retry uses the same saved attempt. If its creation could not be confirmed, check Razorpay before choosing a new test attempt.'); } }
    finally { if (!opened && !verifying.current) { running.current = false; if (isCurrent()) setBusy(false); } }
  }

  async function checkOrder() {
    if (!isCurrent() || !attempt?.order || running.current) return;
    running.current = true; setBusy(true); setError('');
    try {
      const result = await authRequest<TestOrderStatus>(`/billing/test/orders/${encodeURIComponent(attempt.order.order_id)}`);
      if (!isCurrent()) return;
      if (result.mode !== 'test' || result.order_id !== attempt.order.order_id || result.plan_id !== attempt.plan_id) throw new Error('The server returned a different test order. Please contact support.');
      if (result.status === 'verified' && result.payment_id && /^pay_[A-Za-z0-9]+$/.test(result.payment_id)) success();
      else setNotice('No verified test payment has been received yet. Reopen this saved order, or retry verification if checkout has returned payment details.');
    } catch (err) { if (isCurrent()) setError(err instanceof Error ? err.message : 'Unable to check the test payment.'); }
    finally { running.current = false; if (isCurrent()) setBusy(false); }
  }

  return <section className={styles.card} aria-labelledby="test-checkout-title">
    {config?.enabled && <Script nonce={nonce} id="razorpay-test-checkout" src="https://checkout.razorpay.com/v1/checkout.js" strategy="afterInteractive" onReady={() => setScriptReady(true)} onError={() => setError('Razorpay checkout could not load. Check your connection and reload this page.')} />}
    <div className={styles.header}><span className={styles.icon}>{verified ? <CheckCircle2 size={23} /> : <CreditCard size={23} />}</span><div><span className={styles.badge}>TEST MODE</span><h2 id="test-checkout-title">Try the payment flow</h2></div></div>
    <p>No real money is charged. Test payments are recorded separately and do not activate or change your workspace plan.</p>
    {!config && !error && <p role="status"><Loader2 size={15} className={styles.spinner} /> Loading test checkout…</p>}
    {config && !config.enabled && <div className={styles.note}><ShieldCheck size={18} /><span>Test checkout will be available once your test keys and plan amounts are configured. You can continue to your dashboard.</span></div>}
    {config?.enabled && <div className={styles.controls}><label>Test plan<select value={selected?.plan_id || ''} onChange={event => { setPlan(event.target.value); setVerified(false); setNotice(''); }} disabled={busy || !!attempt}>{offers.map(offer => <option key={offer.plan_id} value={offer.plan_id}>{offer.name} · {testAmount(offer.amount)}</option>)}</select></label><button type="button" className={styles.primary} onClick={() => void start()} disabled={busy || !scriptReady || !selected?.amount || !!attempt?.proof}>{busy ? <Loader2 size={16} className={styles.spinner} /> : <CreditCard size={16} />}{busy ? 'Processing…' : attempt?.order ? 'Reopen test checkout' : `Open test checkout${selected?.amount ? ` · ${testAmount(selected.amount)}` : ''}`}</button></div>}
    {error && <div className={styles.error} role="alert">{error}{!config && <button type="button" onClick={() => void loadConfig()}><RefreshCw size={14} /> Retry</button>}</div>}
    {notice && <p role="status" className={verified ? styles.success : styles.note}>{notice}</p>}
    {attempt?.proof && <button type="button" className={styles.secondary} disabled={busy} onClick={() => void verifyPayment(attempt)}>Retry verification</button>}
    {attempt?.order && <button type="button" className={styles.secondary} disabled={busy} onClick={() => void checkOrder()}><RefreshCw size={14} /> Check test payment</button>}
    {attempt && <button type="button" className={styles.secondary} disabled={busy} onClick={() => { saveAttempt(null); checkout.current = null; setVerified(false); setNotice('A new test attempt is ready. Any previous test order stays in the test history.'); setError(''); }}>Start a new test attempt</button>}
  </section>;
}
