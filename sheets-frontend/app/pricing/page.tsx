'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, RefreshCw } from 'lucide-react';
import { authRequest } from '@/lib/auth-context-email';
import { PublicChrome } from '../components/PublicChrome';
import './pricing.css';

interface Plan {
  id: string;
  name: string;
  limits: {
    max_classes: number | null;
    max_students_per_class: number | null;
    max_teachers: number | null;
    max_dept_dashboards: number | null;
    custom_pdf_branding: boolean;
  };
  payments_enabled?: boolean;
}

type AudienceFilter = 'all' | 'individual' | 'institution';

function CampusPricingDoodle() {
  return (
    <svg
      className="nt-pricing-doodle"
      viewBox="0 0 156 76"
      fill="none"
      aria-hidden="true"
    >
      {/* Left warm-amber circle: rotating QR glyph */}
      <circle cx="34" cy="40" r="24" fill="#fde68a" stroke="#0a0a0a" strokeWidth="2.4" />
      <rect x="23" y="29" width="8" height="8" rx="1.5" fill="#ffffff" stroke="#0a0a0a" strokeWidth="2" />
      <rect x="37" y="29" width="8" height="8" rx="1.5" fill="#ffffff" stroke="#0a0a0a" strokeWidth="2" />
      <rect x="23" y="43" width="8" height="8" rx="1.5" fill="#ffffff" stroke="#0a0a0a" strokeWidth="2" />
      <path d="M37 43h4v4h-4zm4 4h4v4h-4z" fill="#0a0a0a" />

      {/* Right mint-emerald circle: campus / roster glyph */}
      <circle cx="122" cy="40" r="24" fill="#cceee3" stroke="#0a0a0a" strokeWidth="2.4" />
      <rect x="111" y="30" width="22" height="19" rx="3" fill="#ffffff" stroke="#0a0a0a" strokeWidth="2" />
      <path d="M116 36h12M116 41h8" stroke="#0a0a0a" strokeWidth="2" strokeLinecap="round" />

      {/* Center overlapping white badge: verified attendance checkmark */}
      <circle cx="78" cy="36" r="28" fill="#ffffff" stroke="#0a0a0a" strokeWidth="2.4" />
      <circle cx="78" cy="36" r="17" fill="#00876b" />
      <path
        d="M70.5 36.5l5 5 10.5-10.5"
        stroke="#ffffff"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const amount = (value: number | null) => (value === null ? 'Unlimited' : String(value));

function buildFeatures(plan: Plan): string[] {
  const { max_classes, max_students_per_class, max_teachers, max_dept_dashboards, custom_pdf_branding } =
    plan.limits;

  const items: string[] = [
    `${amount(max_classes)} classes`,
    `${amount(max_students_per_class)} students per class`,
    `${amount(max_teachers)} teacher${max_teachers === 1 ? '' : 's'}`,
  ];

  if (max_dept_dashboards !== 0) {
    items.push(`${amount(max_dept_dashboards)} department dashboards`);
  }

  if (custom_pdf_branding) {
    items.push('Custom PDF branding');
  }

  if (plan.id === 'free') {
    items.push('Rotating anti-proxy QR sessions');
    items.push('Analytics and standard exports');
    items.push('Device management');
  } else if (plan.id === 'pro') {
    items.push('Teacher Code student linking');
    items.push('Analytics and standard exports');
    items.push('Device management');
  } else if (plan.id === 'std') {
    items.push('Owner & invited HOD controls');
    items.push('Device approval workflows');
    items.push('Analytics and standard exports');
  } else {
    items.push('Analytics and standard exports');
    items.push('Device management');
  }

  return items;
}

function tierCopy(planId: string) {
  switch (planId) {
    case 'free':
      return {
        description: 'For independent teachers running personal classes and QR check-ins.',
        ctaLabel: 'Start free',
        ctaHref: '/auth?mode=signup',
        ctaStyle: 'is-soft',
        leadIn: 'Includes:',
        recommended: false,
      };
    case 'pro':
      return {
        description: 'For busy educators managing larger batches and multiple cohorts.',
        ctaLabel: 'Contact us',
        ctaHref: '/contact',
        ctaStyle: 'is-soft',
        leadIn: 'Everything in Free, and:',
        recommended: false,
      };
    case 'std':
      return {
        description: 'For schools and colleges coordinating departments, batches, and faculty.',
        ctaLabel: 'Set up an institution',
        ctaHref: '/onboarding',
        ctaStyle: 'is-primary',
        leadIn: 'Everything in Teacher Pro, and:',
        recommended: true,
      };
    default:
      return {
        description: 'For institutions scaling across campuses with custom PDF branding.',
        ctaLabel: 'Contact sales',
        ctaHref: '/contact',
        ctaStyle: 'is-white',
        leadIn: 'Everything in Standard, and:',
        recommended: false,
      };
  }
}

export default function PricingPage() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [audience, setAudience] = useState<AudienceFilter>('all');

  async function load() {
    try {
      const data = await authRequest<{ plans: Plan[] }>('/enterprise/plans', {}, false);
      setPlans(data.plans);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load plans.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    authRequest<{ plans: Plan[] }>('/enterprise/plans', {}, false)
      .then((data) => {
        if (active) setPlans(data.plans);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load plans.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const individualPlans = plans.filter((p) => p.id === 'free' || p.id === 'pro');
  const institutionPlans = plans.filter((p) => p.id !== 'free' && p.id !== 'pro');

  const showIndividual = audience === 'all' || audience === 'individual';
  const showInstitution = audience === 'all' || audience === 'institution';
  const singleGroup = audience !== 'all';

  const renderTier = (plan: Plan) => {
    const meta = tierCopy(plan.id);
    const features = buildFeatures(plan);

    return (
      <div className="nt-pricing-tier" key={plan.id}>
        <div className="nt-pricing-tier-head">
          <h3>{plan.name}</h3>
          {meta.recommended && <span className="nt-pricing-badge">Recommended</span>}
        </div>

        <div className="nt-pricing-price">
          {plan.id === 'free' ? (
            <>
              <span className="nt-pricing-price-amount">₹0</span>
              <span className="nt-pricing-price-unit">per teacher / forever</span>
            </>
          ) : plan.id === 'premium' ? (
            <span className="nt-pricing-price-custom">Custom pricing</span>
          ) : (
            <span className="nt-pricing-price-custom">Manual activation</span>
          )}
        </div>

        <p className="nt-pricing-desc">{meta.description}</p>

        <Link className={`nt-pricing-cta ${meta.ctaStyle}`} href={meta.ctaHref}>
          {meta.ctaLabel}
        </Link>

        <p className="nt-pricing-includes">{meta.leadIn}</p>

        <ul className="nt-pricing-list">
          {features.map((item) => (
            <li key={item}>
              <Check size={14} className={meta.recommended ? 'is-accent' : undefined} />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  };

  return (
    <PublicChrome>
      <div className="nt-pricing-page">
        <div className="nt-pricing-inner">
          <div className="nt-pricing-toolbar">
            <div className="nt-pricing-toolbar-left">
              <div className="nt-pricing-segment" role="group" aria-label="Filter plans by audience">
                <button
                  type="button"
                  aria-pressed={audience === 'all'}
                  onClick={() => setAudience('all')}
                >
                  All plans
                </button>
                <button
                  type="button"
                  aria-pressed={audience === 'individual'}
                  onClick={() => setAudience('individual')}
                >
                  Individual
                </button>
                <button
                  type="button"
                  aria-pressed={audience === 'institution'}
                  onClick={() => setAudience('institution')}
                >
                  Institutions
                </button>
              </div>
              <span className="nt-pricing-toolbar-note">
                Live billing off · Standard workspace included on setup
              </span>
            </div>
            <span className="nt-pricing-currency">Price in INR (₹)</span>
          </div>

          {loading ? (
            <div role="status" className="nt-pricing-status">
              Loading current plans…
            </div>
          ) : error ? (
            <div className="nt-pricing-error" role="alert">
              <span>{error}</span>
              <button
                type="button"
                className="nt-pricing-retry"
                onClick={() => {
                  setLoading(true);
                  setError('');
                  void load();
                }}
              >
                <RefreshCw size={14} />
                Retry
              </button>
            </div>
          ) : (
            <div className={`nt-pricing-groups ${singleGroup ? 'is-single' : ''}`}>
              {showIndividual && (
                <section
                  className="nt-pricing-panel is-essentials"
                  aria-labelledby="pricing-individual-heading"
                >
                  <div className="nt-pricing-panel-head">
                    <h2 id="pricing-individual-heading">Essentials for individual teachers.</h2>
                  </div>
                  <div className="nt-pricing-tiers">{individualPlans.map(renderTier)}</div>
                </section>
              )}

              {showInstitution && (
                <section
                  className="nt-pricing-panel is-campus"
                  aria-labelledby="pricing-campus-heading"
                >
                  <div className="nt-pricing-panel-head">
                    <h2 id="pricing-campus-heading">
                      The campus workspace for institutions that scale.
                    </h2>
                    <CampusPricingDoodle />
                  </div>
                  <div className="nt-pricing-tiers">{institutionPlans.map(renderTier)}</div>
                </section>
              )}
            </div>
          )}

          <div className="nt-pricing-notice">
            <strong>Live payments are not enabled.</strong> Institution setup creates a Standard
            workspace. Verified owners and independent teachers can use optional Razorpay test
            checkout when configured. Test payments do not charge real money or change workspace
            plans.
          </div>

          <section className="nt-pricing-editorial" aria-label="Platform overview">
            <p className="nt-pricing-editorial-label">Lernova Attendsheets</p>
            <blockquote className="nt-pricing-editorial-quote">
              “One calm attendance system built for rotating anti-proxy QR sessions, verified
              student devices, and department-wide reporting.”
            </blockquote>
          </section>

          <section className="nt-pricing-faq" aria-labelledby="pricing-faq-heading">
            <h2 id="pricing-faq-heading">A few useful answers</h2>
            <div className="nt-pricing-faq-grid">
              <article className="nt-pricing-faq-item">
                <h3>Do students need a plan?</h3>
                <p>
                  Students join a teacher or institution using a valid code. Class capacity follows
                  that teacher’s or institution’s plan.
                </p>
              </article>
              <article className="nt-pricing-faq-item">
                <h3>Who signs in as Admin / HOD?</h3>
                <p>
                  Institution owners and invited department admins use the Admin / HOD sign-in tab.
                  Their verified account opens the assigned workspace.
                </p>
              </article>
              <article className="nt-pricing-faq-item">
                <h3>What does Join institute do?</h3>
                <p>
                  It connects your account to an existing institution using its code. To start a
                  separate institution, use institution setup.
                </p>
              </article>
            </div>
          </section>
        </div>
      </div>
    </PublicChrome>
  );
}
