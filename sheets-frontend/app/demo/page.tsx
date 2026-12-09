'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  ArrowLeft,
  BookOpen,
  Building2,
  CheckCircle2,
  GraduationCap,
  Landmark,
  UsersRound,
} from 'lucide-react';
import { contactService } from '@/lib/contactService';
import './demo.css';

type Step = 'email' | 'details' | 'done';

const campusTypes = [
  { icon: GraduationCap, label: 'Schools' },
  { icon: Building2, label: 'Colleges' },
  { icon: Landmark, label: 'Universities' },
  { icon: UsersRound, label: 'Coaching centres' },
  { icon: BookOpen, label: 'Skill institutes' },
  { icon: Building2, label: 'Academic departments' },
];

function DemoIllustration() {
  return (
    <svg
      className="nt-demo-illustration"
      viewBox="0 0 440 360"
      fill="none"
      aria-hidden="true"
    >
      {/* Center-left tilted emerald attendance clipboard */}
      <g transform="rotate(-5 204 190)">
        {/* 3D solid ink extrusion */}
        <rect
          x="96"
          y="64"
          width="206"
          height="252"
          rx="24"
          fill="#0a0a0a"
          transform="translate(10, 12)"
        />
        {/* Emerald clipboard body */}
        <rect
          x="96"
          y="64"
          width="206"
          height="252"
          rx="24"
          fill="#00876b"
          stroke="#0a0a0a"
          strokeWidth="6.5"
          strokeLinejoin="round"
        />
        {/* Inner attendance register sheet */}
        <rect
          x="116"
          y="96"
          width="166"
          height="200"
          rx="12"
          fill="#ffffff"
          stroke="#0a0a0a"
          strokeWidth="5.5"
          strokeLinejoin="round"
        />
        {/* Top clipboard clasp */}
        <rect
          x="160"
          y="46"
          width="78"
          height="32"
          rx="10"
          fill="#ffffff"
          stroke="#0a0a0a"
          strokeWidth="6.5"
          strokeLinejoin="round"
        />
        <circle cx="199" cy="60" r="5" fill="#0a0a0a" />

        {/* Checklist row 1 (present) */}
        <circle
          cx="146"
          cy="140"
          r="13"
          fill="#00876b"
          stroke="#0a0a0a"
          strokeWidth="4.5"
        />
        <path
          d="M140 140l4.5 4.5 8.5-9"
          stroke="#ffffff"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M170 135h74M170 146h52"
          stroke="#0a0a0a"
          strokeWidth="5"
          strokeLinecap="round"
        />

        {/* Checklist row 2 (present) */}
        <circle
          cx="146"
          cy="196"
          r="13"
          fill="#00876b"
          stroke="#0a0a0a"
          strokeWidth="4.5"
        />
        <path
          d="M140 196l4.5 4.5 8.5-9"
          stroke="#ffffff"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M170 191h68M170 202h46"
          stroke="#0a0a0a"
          strokeWidth="5"
          strokeLinecap="round"
        />

        {/* Checklist row 3 (present) */}
        <circle
          cx="146"
          cy="252"
          r="13"
          fill="#00876b"
          stroke="#0a0a0a"
          strokeWidth="4.5"
        />
        <path
          d="M140 252l4.5 4.5 8.5-9"
          stroke="#ffffff"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M170 247h78M170 258h42"
          stroke="#0a0a0a"
          strokeWidth="5"
          strokeLinecap="round"
        />
      </g>

      {/* Upper-right floating 3D QR check-in tile */}
      <g transform="rotate(6 322 114)">
        {/* Rotating QR motion arcs */}
        <path
          d="M276 38c26-13 58-10 82 8"
          stroke="#00876b"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
        <path
          d="M352 49l9-1 1-9"
          stroke="#00876b"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M368 188c-26 13-58 10-82-8"
          stroke="#00876b"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
        <path
          d="M292 177l-9 1-1 9"
          stroke="#00876b"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* 3D solid ink extrusion */}
        <rect
          x="260"
          y="52"
          width="124"
          height="124"
          rx="18"
          fill="#0a0a0a"
          transform="translate(8, 10)"
        />
        {/* White QR tile */}
        <rect
          x="260"
          y="52"
          width="124"
          height="124"
          rx="18"
          fill="#ffffff"
          stroke="#0a0a0a"
          strokeWidth="6.5"
          strokeLinejoin="round"
        />
        {/* Top-left QR finder */}
        <rect
          x="278"
          y="70"
          width="34"
          height="34"
          rx="5"
          fill="#ffffff"
          stroke="#0a0a0a"
          strokeWidth="5"
        />
        <rect x="288" y="80" width="14" height="14" rx="2.5" fill="#00876b" />

        {/* Top-right QR finder */}
        <rect
          x="332"
          y="70"
          width="34"
          height="34"
          rx="5"
          fill="#ffffff"
          stroke="#0a0a0a"
          strokeWidth="5"
        />
        <rect x="342" y="80" width="14" height="14" rx="2.5" fill="#00876b" />

        {/* Bottom-left QR finder */}
        <rect
          x="278"
          y="124"
          width="34"
          height="34"
          rx="5"
          fill="#ffffff"
          stroke="#0a0a0a"
          strokeWidth="5"
        />
        <rect x="288" y="134" width="14" height="14" rx="2.5" fill="#00876b" />

        {/* Modular QR data blocks */}
        <rect x="330" y="122" width="14" height="14" rx="3" fill="#0a0a0a" />
        <rect x="352" y="122" width="14" height="14" rx="3" fill="#00876b" />
        <rect x="330" y="144" width="14" height="14" rx="3" fill="#00876b" />
        <rect x="352" y="144" width="14" height="14" rx="3" fill="#0a0a0a" />
      </g>

      {/* Lower-left floating 3D verified device shield badge */}
      <g transform="rotate(-8 94 260)">
        <path
          d="M94 214l40 16v30c0 28-17 47-40 56-23-9-40-28-40-56v-30l40-16z"
          fill="#0a0a0a"
          transform="translate(6, 8)"
        />
        <path
          d="M94 214l40 16v30c0 28-17 47-40 56-23-9-40-28-40-56v-30l40-16z"
          fill="#00876b"
          stroke="#0a0a0a"
          strokeWidth="6.5"
          strokeLinejoin="round"
        />
        <path
          d="M78 263l12 12 22-24"
          stroke="#ffffff"
          strokeWidth="6.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>

      {/* Editorial ink accent sparkles */}
      <circle cx="58" cy="110" r="5" fill="#0a0a0a" />
      <path
        d="M394 252v14M387 259h14"
        stroke="#0a0a0a"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
      <circle cx="352" cy="296" r="4.5" fill="#00876b" />
    </svg>
  );
}

export default function DemoPage() {
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [institution, setInstitution] = useState('');
  const [campusSize, setCampusSize] = useState('200 – 1,000 students');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleEmailStep = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setError('Enter a valid work or institutional email.');
      return;
    }
    setEmail(trimmed);
    setStep('details');
  };

  const handleDetailsStep = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setError('');

    const messageParts = [
      `Demo request`,
      `Institution: ${institution.trim()}`,
      `Campus size: ${campusSize}`,
      notes.trim() ? `Notes: ${notes.trim()}` : '',
    ].filter(Boolean);

    const result = await contactService.submitContactForm({
      name: name.trim(),
      email: email.trim(),
      subject: 'Institution setup',
      message: messageParts.join('\n'),
    });

    setBusy(false);

    if (!result.success) {
      setError(result.message || 'Unable to submit your demo request. Please try again.');
      return;
    }

    setStep('done');
  };

  return (
    <div className="nt-demo-shell">
      <header className="nt-demo-top">
        <Link href="/" className="nt-demo-logo" aria-label="Lernova Attendsheets home">
          <Image src="/logo.png" alt="" width={28} height={28} priority />
        </Link>
      </header>

      <main className="nt-demo-main">
        <div className="nt-demo-grid">
          <section className="nt-demo-form-col" aria-live="polite">
            {step === 'email' && (
              <>
                <h1>What’s your work email?</h1>
                <form onSubmit={handleEmailStep}>
                  <div className="nt-demo-field">
                    <label htmlFor="demo-work-email">Work email</label>
                    <input
                      id="demo-work-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      maxLength={254}
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                  {error && (
                    <div className="nt-demo-error" role="alert">
                      {error}
                    </div>
                  )}
                  <button type="submit" className="nt-demo-submit">
                    Next
                  </button>
                </form>
              </>
            )}

            {step === 'details' && (
              <>
                <div className="nt-demo-step-meta">
                  <button
                    type="button"
                    className="nt-demo-back"
                    onClick={() => {
                      setError('');
                      setStep('email');
                    }}
                  >
                    <ArrowLeft size={14} aria-hidden="true" />
                    Back
                  </button>
                  <span className="nt-demo-email-chip">{email}</span>
                </div>
                <h1>Tell us about your campus</h1>
                <form onSubmit={handleDetailsStep}>
                  <div className="nt-demo-stack">
                    <div className="nt-demo-field">
                      <label htmlFor="demo-name">Full name</label>
                      <input
                        id="demo-name"
                        name="name"
                        type="text"
                        autoComplete="name"
                        minLength={2}
                        maxLength={100}
                        required
                        disabled={busy}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                      />
                    </div>
                    <div className="nt-demo-field">
                      <label htmlFor="demo-institution">Institution name</label>
                      <input
                        id="demo-institution"
                        name="institution"
                        type="text"
                        autoComplete="organization"
                        minLength={2}
                        maxLength={160}
                        required
                        disabled={busy}
                        value={institution}
                        onChange={(e) => setInstitution(e.target.value)}
                      />
                    </div>
                    <div className="nt-demo-field">
                      <label htmlFor="demo-size">Campus size</label>
                      <select
                        id="demo-size"
                        name="campus_size"
                        disabled={busy}
                        value={campusSize}
                        onChange={(e) => setCampusSize(e.target.value)}
                      >
                        <option>Under 200 students</option>
                        <option>200 – 1,000 students</option>
                        <option>1,000 – 5,000 students</option>
                        <option>5,000+ students</option>
                      </select>
                    </div>
                    <div className="nt-demo-field">
                      <label htmlFor="demo-notes">Notes (optional)</label>
                      <textarea
                        id="demo-notes"
                        name="notes"
                        maxLength={2000}
                        disabled={busy}
                        placeholder="Departments, semesters, or workflows you want to cover"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                      />
                    </div>
                  </div>
                  {error && (
                    <div className="nt-demo-error" role="alert">
                      {error}
                    </div>
                  )}
                  <button type="submit" className="nt-demo-submit" disabled={busy}>
                    {busy ? 'Sending request…' : 'Request demo'}
                  </button>
                </form>
              </>
            )}

            {step === 'done' && (
              <div className="nt-demo-success" role="status">
                <span className="nt-demo-success-badge">
                  <CheckCircle2 size={22} aria-hidden="true" />
                </span>
                <h1>Demo request received</h1>
                <p>
                  Thanks, {name}. We’ve logged your walkthrough request for{' '}
                  <strong>{institution}</strong> and will reach out to <strong>{email}</strong>.
                </p>
                <Link href="/" className="nt-demo-home-link">
                  Back to Lernova
                </Link>
              </div>
            )}
          </section>

          <div className="nt-demo-art">
            <DemoIllustration />
          </div>
        </div>
      </main>

      <footer className="nt-demo-strip" aria-label="Supported institutions">
        <div className="nt-demo-strip-list">
          {campusTypes.map((item) => (
            <span key={item.label}>
              <item.icon size={15} strokeWidth={1.9} aria-hidden="true" />
              {item.label}
            </span>
          ))}
        </div>
      </footer>
    </div>
  );
}
