'use client';

import { FormEvent, ReactNode, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Layers3,
  Loader2,
  Mail,
  Plus,
  RefreshCw,
  ShieldCheck,
  UserRound,
  UsersRound,
  X,
} from 'lucide-react';
import { authRequest, dashboardPath, useAuth } from '@/lib/auth-context-email';
import { INSTITUTION_LEVELS } from '@/lib/institution-structure';
import styles from './onboarding.module.css';

type Stage = 'workspace' | 'details' | 'account' | 'verify' | 'ready';
type DetailsSubstep = 'profile' | 'structure';
type Busy = 'signup' | 'verify' | 'resend' | 'departments' | 'logout' | null;
type Plan = { id: string; name: string; limits: Record<string, number | boolean | null> };
type Workspace = {
  user: { id: string };
  institution?: { name?: string; code?: string; type?: string };
  codes?: { kind: string; code: string }[];
  departments: { name: string }[];
};
type InstitutionDetails = {
  name: string;
  type: string;
  phone: string;
  country: string;
  otherCountry: string;
  address: string;
  city: string;
  region: string;
  postal: string;
};

const steps = [
  { short: 'Workspace', title: 'Choose workspace' },
  { short: 'Institution', title: 'Institution details' },
  { short: 'Account', title: 'Owner account' },
  { short: 'Verify', title: 'Verify & finish' },
];

const stageIndex: Record<Stage, number> = {
  workspace: 0,
  details: 1,
  account: 2,
  verify: 3,
  ready: 4,
};

const countries = [
  'India',
  'United States',
  'United Kingdom',
  'United Arab Emirates',
  'Canada',
  'Australia',
  'Other',
];

const institutionTypes = [
  'College',
  'School',
  'University',
  'Coaching centre',
  'Training institute',
  'Other',
];

const errorText = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

const normalName = (value: string) => value.trim().toLocaleLowerCase();

function combinedAddress(details: InstitutionDetails) {
  return [
    details.address,
    details.city,
    details.region,
    details.postal,
    details.country === 'Other' ? details.otherCountry : details.country,
  ]
    .map((value) => value.trim())
    .filter(Boolean)
    .join(', ');
}

function limitText(plan: Plan, key: string, label: string) {
  const value = plan.limits[key];
  return value === null
    ? `Unlimited ${label}`
    : typeof value === 'number'
      ? `Up to ${value} ${label}`
      : `${label.charAt(0).toUpperCase()}${label.slice(1)} included`;
}

function Field({
  label,
  hint,
  wide = false,
  children,
}: {
  label: string;
  hint?: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <label className={`${styles.field} ${wide ? styles.wide : ''}`}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

function PasswordInput({
  value,
  onChange,
  minLength,
  maxLength,
  placeholder,
  autoComplete,
  required,
}: {
  value: string;
  onChange: (value: string) => void;
  minLength?: number;
  maxLength?: number;
  placeholder?: string;
  autoComplete?: string;
  required?: boolean;
}) {
  const [shown, setShown] = useState(false);

  return (
    <span className={styles.passwordWrap}>
      <input
        type={shown ? 'text' : 'password'}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        minLength={minLength}
        maxLength={maxLength}
        placeholder={placeholder}
        autoComplete={autoComplete}
        required={required}
      />
      <button
        type="button"
        className={styles.passwordToggle}
        aria-label={shown ? 'Hide password' : 'Show password'}
        onClick={() => setShown((prev) => !prev)}
      >
        {shown ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </span>
  );
}

function OtpInputs({
  code,
  onChange,
  disabled,
}: {
  code: string;
  onChange: (nextCode: string) => void;
  disabled?: boolean;
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length: 6 }, (_, index) => code[index] || '');

  return (
    <div className={styles.otpGrid}>
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(node) => {
            refs.current[index] = node;
          }}
          aria-label={`Verification digit ${index + 1}`}
          value={digit}
          inputMode="numeric"
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          pattern="[0-9]"
          maxLength={1}
          disabled={disabled}
          required
          onChange={(event) => {
            const val = event.target.value.replace(/\D/g, '').slice(-1);
            const next = digits.map((item, i) => (i === index ? val : item)).join('');
            onChange(next);
            if (val && index < 5) refs.current[index + 1]?.focus();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Backspace' && !digit && index > 0) {
              refs.current[index - 1]?.focus();
            }
          }}
          onPaste={(event) => {
            const pasted = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
            if (pasted) {
              event.preventDefault();
              onChange(pasted);
              refs.current[Math.min(pasted.length, 5)]?.focus();
            }
          }}
        />
      ))}
    </div>
  );
}

export function InstitutionOnboarding() {
  const auth = useAuth();
  const [stage, setStage] = useState<Stage>('workspace');
  const [detailsSubstep, setDetailsSubstep] = useState<DetailsSubstep>('profile');
  const [kind, setKind] = useState<'institution' | 'individual'>('institution');
  const [plans, setPlans] = useState<Plan[]>([]);
  const [planError, setPlanError] = useState('');
  const [planRetry, setPlanRetry] = useState(0);
  const [resumeRetry, setResumeRetry] = useState(0);
  const [resumeError, setResumeError] = useState('');
  const [details, setDetails] = useState<InstitutionDetails>({
    name: '',
    type: 'College',
    phone: '',
    country: 'India',
    otherCountry: '',
    address: '',
    city: '',
    region: '',
    postal: '',
  });
  const [owner, setOwner] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
    terms: false,
  });
  const [departments, setDepartments] = useState<string[]>([]);
  const [departmentDraft, setDepartmentDraft] = useState('');
  const [departmentError, setDepartmentError] = useState('');
  const [failedDepartments, setFailedDepartments] = useState<string[]>([]);
  const [verificationEmail, setVerificationEmail] = useState('');
  const [accountVerified, setAccountVerified] = useState(false);
  const [code, setCode] = useState('');
  const [resendSeconds, setResendSeconds] = useState(0);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);

  const heading = useRef<HTMLHeadingElement>(null);
  const running = useRef(false);
  const completingVerification = useRef(false);
  const operation = useRef<AbortController | null>(null);

  const standard = plans.find((plan) => plan.id === 'std');
  const free = plans.find((plan) => plan.id === 'free');
  const departmentLimit =
    typeof standard?.limits.max_dept_dashboards === 'number'
      ? Math.min(5, standard.limits.max_dept_dashboards)
      : 5;
  const levels =
    INSTITUTION_LEVELS[workspace?.institution?.type || details.type] || INSTITUTION_LEVELS.College;
  const root = levels[0];
  const ready = stage === 'ready' && !!workspace && workspace.user.id === auth.user?.id;
  const displayedStage = stage === 'ready' && !ready ? 'workspace' : stage;
  const current = stageIndex[ready ? 'ready' : displayedStage];
  const otherAccount = !!auth.user && auth.user.role !== 'owner';
  const resumingOwner = auth.user?.role === 'owner' && !ready && stage !== 'verify';
  const institutionCode =
    workspace?.institution?.code ||
    workspace?.codes?.find((item) => item.kind === 'institution')?.code;

  useEffect(() => {
    const controller = new AbortController();
    authRequest<{ plans: Plan[] }>('/enterprise/plans', { signal: controller.signal }, false)
      .then((result) => {
        if (!controller.signal.aborted) {
          setPlans(result.plans);
          setPlanError('');
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setPlanError(errorText(err, 'Unable to load workspace plans.'));
        }
      });
    return () => controller.abort();
  }, [planRetry]);

  useEffect(() => {
    if (auth.loading || auth.user?.role !== 'owner' || completingVerification.current) return;
    const controller = new AbortController();
    authRequest<Workspace>('/enterprise/workspace', { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted && !completingVerification.current) {
          setWorkspace(result);
          setStage('ready');
          setResumeError('');
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted && !completingVerification.current) {
          setResumeError(errorText(err, 'Unable to load your institution.'));
        }
      });
    return () => controller.abort();
  }, [auth.loading, auth.user?.id, auth.user?.role, resumeRetry]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    heading.current?.focus({ preventScroll: true });
  }, [displayedStage, detailsSubstep, ready, accountVerified, auth.loading, otherAccount, resumingOwner]);

  useEffect(() => {
    if (!resendSeconds) return;
    const timer = setTimeout(() => setResendSeconds((value) => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [resendSeconds]);

  useEffect(() => () => operation.current?.abort(), []);

  function changeStage(next: Stage, substep?: DetailsSubstep) {
    setStage(next);
    if (substep) setDetailsSubstep(substep);
    setError('');
    setMessage('');
  }

  function updateDetails(key: keyof InstitutionDetails, value: string) {
    setDetails((prev) => ({ ...prev, [key]: value }));
  }

  function startOperation(next: Exclude<Busy, null>) {
    if (running.current) return null;
    running.current = true;
    operation.current?.abort();
    const controller = new AbortController();
    operation.current = controller;
    setBusy(next);
    setError('');
    setMessage('');
    return controller;
  }

  function finishOperation(controller: AbortController) {
    if (operation.current === controller) {
      running.current = false;
      if (!controller.signal.aborted) setBusy(null);
    }
  }

  function addDepartment() {
    const depName = departmentDraft.trim();
    if (!depName) return;
    if (departments.some((item) => normalName(item) === normalName(depName))) {
      setDepartmentError(`This ${root.singular.toLowerCase()} is already listed.`);
      return;
    }
    if (departments.length >= departmentLimit) {
      setDepartmentError(
        `You can add up to ${departmentLimit} ${root.label.toLowerCase()} during setup.`,
      );
      return;
    }
    setDepartments((prev) => [...prev, depName]);
    setDepartmentDraft('');
    setDepartmentError('');
  }

  function validateProfileDetails() {
    if (
      ![
        details.name,
        details.type,
        details.address,
        details.city,
        details.region,
        details.postal,
        details.country === 'Other' ? details.otherCountry : details.country,
      ].every((value) => value.trim())
    ) {
      return 'Complete the required institution details.';
    }
    if (details.country === 'India' && !/^\d{6}$/.test(details.postal.trim())) {
      return 'Enter a valid six-digit PIN code.';
    }
    if (combinedAddress(details).length > 300) {
      return 'The complete address must be 300 characters or fewer. Shorten the address or location details.';
    }
    return '';
  }

  function validateDetails() {
    const profileInvalid = validateProfileDetails();
    if (profileInvalid) return profileInvalid;
    if (departments.length > departmentLimit) {
      return `Your plan allows ${departmentLimit} branches. Remove an extra ${root.singular.toLowerCase()} before continuing.`;
    }
    return '';
  }

  function continueProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const invalid = validateProfileDetails();
    if (invalid) {
      setError(invalid);
      return;
    }
    setError('');
    setMessage('');
    setDetailsSubstep('structure');
  }

  function continueDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const invalid = validateDetails();
    if (invalid) {
      setError(invalid);
      return;
    }
    changeStage('account');
  }

  async function createInstitution(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const invalid = validateDetails();
    if (invalid) {
      setError(invalid);
      return;
    }
    if (!owner.name.trim() || !owner.email.trim() || owner.password.length < 10 || !owner.terms) {
      setError('Complete your account details and accept the terms to continue.');
      return;
    }
    if (owner.password !== owner.confirmPassword) {
      setError('The passwords do not match.');
      return;
    }
    const controller = startOperation('signup');
    if (!controller) return;
    try {
      const email = owner.email.trim().toLowerCase();
      const result = await auth.signup(email, owner.password, owner.name.trim(), 'owner', {
        institution_details: {
          name: details.name.trim(),
          type: details.type,
          address: combinedAddress(details),
          ...(details.phone.trim() ? { phone: details.phone.trim() } : {}),
        },
      });
      if (controller.signal.aborted) return;
      if (!result.success) throw new Error(result.message);
      setVerificationEmail(email);
      setOwner((prev) => ({ ...prev, password: '', confirmPassword: '' }));
      setCode('');
      setResendSeconds(60);
      changeStage('verify');
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(errorText(err, 'Unable to create your institution. Please try again.'));
      }
    } finally {
      finishOperation(controller);
    }
  }

  async function finishWorkspace(signal: AbortSignal) {
    const before = await authRequest<Workspace>('/enterprise/workspace', { signal });
    const existing = new Set(before.departments.map((item) => normalName(item.name)));
    const failed: string[] = [];
    for (const depName of departments) {
      if (signal.aborted) return;
      if (existing.has(normalName(depName))) continue;
      try {
        await authRequest('/enterprise/departments', {
          method: 'POST',
          body: JSON.stringify({ name: depName, parent_id: null }),
          signal,
        });
        existing.add(normalName(depName));
      } catch (err) {
        if (signal.aborted) throw err;
        failed.push(depName);
      }
    }
    const result = await authRequest<Workspace>('/enterprise/workspace', { signal });
    if (signal.aborted) return;
    const created = new Set(result.departments.map((item) => normalName(item.name)));
    const remaining = failed.filter((depName) => !created.has(normalName(depName)));
    setFailedDepartments(remaining);
    setWorkspace(result);
    setStage('ready');
    if (remaining.length) {
      setMessage(
        `Your institution is ready. We could not add ${remaining.join(', ')}. Retry here or add them from Departments.`,
      );
    }
  }

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accountVerified && !/^\d{6}$/.test(code)) {
      setError('Enter the six-digit verification code from your email.');
      return;
    }
    const controller = startOperation('verify');
    if (!controller) return;
    completingVerification.current = true;
    try {
      if (!accountVerified) {
        const result = await auth.verifyEmail(verificationEmail, code);
        if (controller.signal.aborted) return;
        if (!result.success) throw new Error(result.message);
        setAccountVerified(true);
        setCode('');
      }
      await finishWorkspace(controller.signal);
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(errorText(err, 'Unable to finish setup. Please try again.'));
      }
    } finally {
      completingVerification.current = false;
      finishOperation(controller);
    }
  }

  async function resend() {
    if (resendSeconds) return;
    const controller = startOperation('resend');
    if (!controller) return;
    try {
      const result = await auth.resendVerificationCode(verificationEmail);
      if (controller.signal.aborted) return;
      if (!result.success) throw new Error(result.message);
      setResendSeconds(60);
      setMessage(result.message);
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(errorText(err, 'Unable to resend your code.'));
      }
    } finally {
      finishOperation(controller);
    }
  }

  async function retryDepartments() {
    const controller = startOperation('departments');
    if (!controller) return;
    try {
      await finishWorkspace(controller.signal);
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(errorText(err, 'Unable to refresh your institution.'));
      }
    } finally {
      finishOperation(controller);
    }
  }

  async function signOut() {
    const controller = startOperation('logout');
    if (!controller) return;
    try {
      await auth.logout();
      if (!controller.signal.aborted) {
        setWorkspace(null);
        setAccountVerified(false);
        setDetailsSubstep('profile');
        setStage('workspace');
        setOwner((prev) => ({ ...prev, password: '', confirmPassword: '' }));
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(errorText(err, 'Unable to sign out. Please try again.'));
      }
    } finally {
      finishOperation(controller);
    }
  }

  const getHeaderCopy = () => {
    if (auth.loading) {
      return {
        eyebrow: 'Onboarding',
        title: 'Checking your account…',
        subtitle: 'Just a moment while we prepare your setup.',
      };
    }
    if (otherAccount) {
      return {
        eyebrow: 'Signed-in account',
        title: 'You’re already signed in',
        subtitle: 'Continue to your current workspace, or sign out to create a separate institution.',
      };
    }
    if (resumingOwner) {
      return {
        eyebrow: 'Your workspace',
        title: 'Open your institution workspace',
        subtitle: 'Your institution already exists. We’ll load its details so you can continue.',
      };
    }
    if (ready) {
      return {
        eyebrow: 'Setup complete',
        title: 'Your institution is ready',
        subtitle: `${workspace?.institution?.name || details.name || 'Your institution'} is ready for its first teaching day.`,
      };
    }
    if (displayedStage === 'workspace') {
      return {
        eyebrow: 'Step 1 of 4',
        title: 'How do you want to use Lernova?',
        subtitle: 'Choose the workspace that matches your classroom or campus.',
      };
    }
    if (displayedStage === 'details') {
      if (detailsSubstep === 'profile') {
        return {
          eyebrow: 'Step 2 of 4 · Institution',
          title: 'Tell us about your institution',
          subtitle: 'The name and campus address for your institution workspace.',
        };
      }
      return {
        eyebrow: 'Step 2 of 4 · Structure',
        title: 'Your learning structure',
        subtitle: `Preview your academic levels and optionally add initial ${root.label.toLowerCase()}.`,
      };
    }
    if (displayedStage === 'account') {
      return {
        eyebrow: 'Step 3 of 4',
        title: 'Create your owner account',
        subtitle: 'This account will manage your institution and invite its teachers and HODs.',
      };
    }
    return {
      eyebrow: 'Step 4 of 4',
      title: accountVerified ? 'Finish your institution setup' : 'Check your inbox',
      subtitle: accountVerified
        ? 'Your email is verified. We’ll finish preparing your institution structure and code.'
        : `Enter the six-digit verification code sent to ${verificationEmail}.`,
    };
  };

  const headerCopy = getHeaderCopy();

  const stageWidthClass =
    auth.loading || otherAccount || resumingOwner || displayedStage === 'account' || displayedStage === 'verify'
      ? styles.mainNarrow
      : displayedStage === 'details' || ready
        ? styles.mainMedium
        : '';

  return (
    <div className={styles.shell}>
      <header className={styles.topbar}>
        <div className={styles.topbarLeft}>
          <Link href="/" className={styles.brandBack} aria-label="Back to Lernova home">
            <Image src="/logo.png" alt="Lernova" width={26} height={26} priority />
            <span className={styles.brandBackSep} aria-hidden="true" />
            <span className={styles.brandBackLabel}>
              <ArrowLeft size={13} />
              <span className={styles.brandBackText}>Back to Lernova</span>
            </span>
          </Link>
        </div>

        <ol className={styles.progress} aria-label="Institution setup progress">
          {steps.map((step, index) => (
            <li
              key={step.title}
              className={`${index === current ? styles.active : ''} ${index < current ? styles.complete : ''}`}
              aria-current={index === current ? 'step' : undefined}
            >
              <span className={styles.stepDot}>
                {index < current ? <Check size={12} aria-hidden="true" /> : index + 1}
              </span>
              <span>{step.short}</span>
            </li>
          ))}
        </ol>

        <div className={styles.topbarRight}>
          {!auth.user ? (
            <span>
              Already registered? <Link href="/auth">Sign in</Link>
            </span>
          ) : (
            <button
              type="button"
              className={styles.signoutBtn}
              onClick={() => void signOut()}
              disabled={!!busy}
            >
              {busy === 'logout' ? 'Signing out…' : 'Sign out'}
            </button>
          )}
        </div>
      </header>

      <main className={`${styles.main} ${stageWidthClass}`}>
        <header className={styles.heading}>
          <div className={styles.stepEyebrow}>{headerCopy.eyebrow}</div>
          <h1 ref={heading} tabIndex={-1}>
            {headerCopy.title}
          </h1>
          <p>{headerCopy.subtitle}</p>
        </header>

        {error && (
          <div className={styles.error} role="alert">
            {error}
          </div>
        )}
        {message && (
          <div className={styles.notice} role="status">
            {message}
          </div>
        )}

        {auth.loading ? (
          <div className={styles.loading} role="status">
            <Loader2 size={22} className={styles.spinner} />
            Checking your account…
          </div>
        ) : otherAccount ? (
          <section className={styles.card}>
            <div className={styles.accountSummary}>
              <UserRound size={24} />
              <div>
                <strong>{auth.user?.name}</strong>
                <span>{auth.user?.email}</span>
              </div>
            </div>
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.secondary}
                disabled={!!busy}
                onClick={() => void signOut()}
              >
                Sign out and create an institution
              </button>
              <Link
                className={styles.primary}
                href={auth.user?.device_pending ? '/auth' : dashboardPath(auth.user?.role)}
              >
                {auth.user?.device_pending ? 'Continue sign-in' : 'Open my workspace'}
                <ArrowRight size={15} />
              </Link>
            </div>
          </section>
        ) : resumingOwner ? (
          <section className={styles.card}>
            {resumeError ? (
              <>
                <div className={styles.error} role="alert">
                  {resumeError}
                </div>
                <button
                  type="button"
                  className={styles.secondary}
                  onClick={() => {
                    setResumeError('');
                    setResumeRetry((value) => value + 1);
                  }}
                >
                  <RefreshCw size={15} />
                  Retry loading workspace
                </button>
              </>
            ) : (
              <div className={styles.loading} role="status">
                <Loader2 size={22} className={styles.spinner} />
                Loading your institution…
              </div>
            )}
          </section>
        ) : ready ? (
          <div className={styles.ready}>
            <section className={styles.card}>
              <div className={styles.successHeading}>
                <span>
                  <CheckCircle2 size={24} />
                </span>
                <div>
                  <h2>Ready to bring your people together</h2>
                  <p>Share your institution code with your teachers and students.</p>
                </div>
              </div>

              <div className={styles.codeCard}>
                <div>
                  <small>INSTITUTION CODE</small>
                  <strong>{institutionCode || 'Code unavailable'}</strong>
                </div>
                {institutionCode ? (
                  <button
                    type="button"
                    className={styles.secondary}
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(institutionCode);
                        setCopied(true);
                      } catch {
                        setError('Copy is unavailable. Select and copy your institution code.');
                      }
                    }}
                  >
                    <Copy size={15} />
                    {copied ? 'Copied' : 'Copy code'}
                  </button>
                ) : (
                  <button
                    type="button"
                    className={styles.secondary}
                    onClick={() => void retryDepartments()}
                    disabled={!!busy}
                  >
                    <RefreshCw size={15} />
                    Reload code
                  </button>
                )}
              </div>

              <div className={styles.nextSteps}>
                <Link href="/admin/teachers">
                  <UsersRound size={20} />
                  <div>
                    <strong>Invite teachers</strong>
                    <small>Welcome your teaching team</small>
                  </div>
                  <ArrowRight size={15} />
                </Link>
                <Link href="/admin/departments">
                  <Layers3 size={20} />
                  <div>
                    <strong>Set up structure &amp; batches</strong>
                    <small>Add programs, batches, semesters and curriculum</small>
                  </div>
                  <ArrowRight size={15} />
                </Link>
              </div>

              {failedDepartments.length > 0 && (
                <button
                  type="button"
                  className={styles.secondary}
                  disabled={!!busy}
                  onClick={() => void retryDepartments()}
                >
                  <RefreshCw size={15} />
                  {busy === 'departments' ? 'Adding branches…' : 'Retry remaining branches'}
                </button>
              )}

              <div className={styles.actions}>
                <Link className={styles.primary} href="/admin/overview" style={{ width: '100%' }}>
                  Open institution dashboard
                  <ArrowRight size={16} />
                </Link>
              </div>
            </section>

            <Link
              className={`${styles.secondary} ${styles.readyFooterLink}`}
              href="/admin/settings?tab=billing"
            >
              Billing &amp; plan settings
              <ArrowRight size={15} />
            </Link>
          </div>
        ) : (
          <>
            {displayedStage === 'workspace' && (
              <>
                <div className={styles.workspaceCards} aria-label="Workspace type">
                  {[
                    {
                      kind: 'institution' as const,
                      title: 'Institution',
                      description:
                        'For schools, colleges and training institutes. Bring teachers, students, curriculum and batches into one workspace.',
                      icon: Building2,
                      plan: standard,
                    },
                    {
                      kind: 'individual' as const,
                      title: 'Individual teacher',
                      description:
                        'For independent teachers and tutors. Create and manage your own classes with your Teacher Code.',
                      icon: UserRound,
                      plan: free,
                    },
                  ].map((item) => (
                    <button
                      type="button"
                      className={`${styles.workspaceCard} ${kind === item.kind ? styles.selected : ''}`}
                      aria-pressed={kind === item.kind}
                      onClick={() => setKind(item.kind)}
                      key={item.kind}
                    >
                      <span className={styles.workspaceIcon}>
                        <item.icon size={22} />
                      </span>
                      <span className={styles.radio}>{kind === item.kind && <Check size={12} />}</span>
                      <strong>{item.title}</strong>
                      <p>{item.description}</p>
                      <div className={styles.planSummary}>
                        <b>{item.plan?.name || 'Loading plan…'}</b>
                        {item.plan ? (
                          <ul>
                            {[
                              limitText(item.plan, 'max_classes', 'classes'),
                              limitText(item.plan, 'max_students_per_class', 'students per class'),
                              ...(item.kind === 'institution'
                                ? [
                                    limitText(item.plan, 'max_teachers', 'teachers'),
                                    limitText(item.plan, 'max_dept_dashboards', 'branch dashboards'),
                                  ]
                                : []),
                            ].map((label) => (
                              <li key={label}>
                                <Check size={13} />
                                {label}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <span>Loading current workspace limits…</span>
                        )}
                      </div>
                    </button>
                  ))}
                </div>

                {planError && (
                  <div className={styles.error} role="alert" style={{ marginTop: 16 }}>
                    {planError}
                    <button
                      type="button"
                      onClick={() => {
                        setPlanError('');
                        setPlanRetry((value) => value + 1);
                      }}
                    >
                      Retry
                    </button>
                  </div>
                )}

                <div className={styles.joinNotice}>
                  <UsersRound size={18} />
                  <div>
                    <strong>Joining an existing institution?</strong>
                    <p>Use its Institute Code or your branch administrator’s invitation.</p>
                  </div>
                  <Link href="/auth?mode=signup&join=true">
                    Join your institution
                    <ArrowRight size={13} />
                  </Link>
                </div>

                <div className={styles.actions}>
                  <span className={styles.actionHint}>
                    Individual and institution workspaces use separate accounts.
                  </span>
                  {kind === 'individual' ? (
                    <Link className={styles.primary} href="/auth?mode=signup">
                      Continue as a teacher
                      <ArrowRight size={15} />
                    </Link>
                  ) : (
                    <button
                      className={styles.primary}
                      type="button"
                      disabled={!standard || !!planError}
                      onClick={() => changeStage('details', 'profile')}
                    >
                      Continue
                      <ArrowRight size={15} />
                    </button>
                  )}
                </div>
              </>
            )}

            {displayedStage === 'details' && detailsSubstep === 'profile' && (
              <form className={styles.card} onSubmit={continueProfile}>
                <div className={styles.stepBar}>
                  <span className={styles.contextPill}>
                    <Building2 size={13} />
                    <span className={styles.contextPillText}>Institution profile</span>
                  </span>
                  <span className={styles.substepMeta}>Part 1 of 2</span>
                </div>

                <div className={styles.formGrid}>
                  <Field label="Institution name *" wide>
                    <input
                      value={details.name}
                      onChange={(event) => updateDetails('name', event.target.value)}
                      maxLength={120}
                      placeholder="e.g. St. Xavier's College"
                      required
                      autoComplete="organization"
                    />
                  </Field>

                  <Field label="Institution type">
                    <select
                      value={details.type}
                      onChange={(event) => updateDetails('type', event.target.value)}
                    >
                      {institutionTypes.map((type) => (
                        <option key={type}>{type}</option>
                      ))}
                    </select>
                  </Field>

                  <Field label="Institution phone (optional)">
                    <input
                      type="tel"
                      value={details.phone}
                      onChange={(event) => updateDetails('phone', event.target.value)}
                      maxLength={30}
                      placeholder="+91 22 0000 0000"
                      autoComplete="tel"
                    />
                  </Field>

                  <Field label="Country">
                    <select
                      value={details.country}
                      onChange={(event) => updateDetails('country', event.target.value)}
                    >
                      {countries.map((country) => (
                        <option key={country}>{country}</option>
                      ))}
                    </select>
                  </Field>

                  {details.country === 'Other' && (
                    <Field label="Country name *">
                      <input
                        value={details.otherCountry}
                        onChange={(event) => updateDetails('otherCountry', event.target.value)}
                        maxLength={80}
                        required
                      />
                    </Field>
                  )}

                  <Field label="Campus / street address *" wide>
                    <input
                      value={details.address}
                      onChange={(event) => updateDetails('address', event.target.value)}
                      maxLength={120}
                      placeholder="Street address or campus road"
                      required
                      autoComplete="street-address"
                    />
                  </Field>

                  <Field label="City / district *">
                    <input
                      value={details.city}
                      onChange={(event) => updateDetails('city', event.target.value)}
                      maxLength={60}
                      required
                      autoComplete="address-level2"
                    />
                  </Field>

                  <Field label="State / region *">
                    <input
                      value={details.region}
                      onChange={(event) => updateDetails('region', event.target.value)}
                      maxLength={60}
                      required
                      autoComplete="address-level1"
                    />
                  </Field>

                  <Field label={details.country === 'India' ? 'PIN code *' : 'Postal code *'}>
                    <input
                      value={details.postal}
                      onChange={(event) => updateDetails('postal', event.target.value)}
                      maxLength={16}
                      pattern={details.country === 'India' ? '[0-9]{6}' : undefined}
                      required
                      autoComplete="postal-code"
                    />
                  </Field>
                </div>

                <p
                  className={`${styles.fieldHint} ${combinedAddress(details).length > 300 ? styles.invalid : ''}`}
                >
                  Complete address: {combinedAddress(details).length}/300 characters
                </p>

                <div className={styles.actions}>
                  <button
                    type="button"
                    className={styles.secondary}
                    onClick={() => changeStage('workspace')}
                  >
                    <ArrowLeft size={15} />
                    Back
                  </button>
                  <button className={styles.primary} type="submit">
                    Continue
                    <ArrowRight size={15} />
                  </button>
                </div>
              </form>
            )}

            {displayedStage === 'details' && detailsSubstep === 'structure' && (
              <form className={styles.card} onSubmit={continueDetails}>
                <div className={styles.stepBar}>
                  <span className={styles.contextPill} title={`${details.name} · ${details.type}`}>
                    <Layers3 size={13} />
                    <span className={styles.contextPillText}>
                      {details.name} · {details.type}
                    </span>
                  </span>
                  <span className={styles.substepMeta}>Part 2 of 2</span>
                </div>

                <div className={styles.structureSection}>
                  <h2>Academic hierarchy</h2>
                  <p className={styles.panelDescription}>
                    Every institution type includes batches. Add optional semesters within a batch
                    for semester-wise curriculum. You create the names and content for each level.
                  </p>
                  <ol className={styles.structurePreview} aria-label={`${details.type} structure`}>
                    {levels.map((level) => (
                      <li key={level.kind} data-optional={level.optional || undefined}>
                        <Layers3 size={14} />
                        <span>{level.label}</span>
                        {level.kind === 'batch' && <small>Required for new classes</small>}
                        {level.optional && (
                          <small title="Curriculum can also be added directly to a batch.">
                            Optional
                          </small>
                        )}
                      </li>
                    ))}
                  </ol>
                </div>

                <div className={styles.structureSection}>
                  <div className={styles.panelTitle}>
                    <h2>
                      {root.label} <span>(optional)</span>
                    </h2>
                    <span>
                      {departments.length}/{departmentLimit}
                    </span>
                  </div>
                  <p className={styles.panelDescription}>
                    Add your first {root.label.toLowerCase()} now, or create them in Structure &amp;
                    batches later. Programs, batches, optional semesters and curriculum are added
                    there after verification.
                  </p>

                  <div className={styles.departmentInput}>
                    <input
                      aria-label={`${root.singular} name`}
                      value={departmentDraft}
                      maxLength={120}
                      onChange={(event) => {
                        setDepartmentDraft(event.target.value);
                        setDepartmentError('');
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          addDepartment();
                        }
                      }}
                      placeholder={`${root.singular} name (e.g. Computer Science)`}
                    />
                    <button
                      type="button"
                      className={styles.secondary}
                      onClick={addDepartment}
                      disabled={!departmentDraft.trim() || departments.length >= departmentLimit}
                    >
                      <Plus size={15} />
                      Add
                    </button>
                  </div>

                  {departmentError && (
                    <p className={styles.invalid} role="alert">
                      {departmentError}
                    </p>
                  )}

                  {departments.length > 0 && (
                    <div className={styles.chips}>
                      {departments.map((depName) => (
                        <span key={depName}>
                          {depName}
                          <button
                            type="button"
                            aria-label={`Remove ${depName}`}
                            onClick={() =>
                              setDepartments((prev) => prev.filter((item) => item !== depName))
                            }
                          >
                            <X size={13} />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className={styles.actions}>
                  <button
                    type="button"
                    className={styles.secondary}
                    onClick={() => {
                      setError('');
                      setMessage('');
                      setDetailsSubstep('profile');
                    }}
                  >
                    <ArrowLeft size={15} />
                    Back
                  </button>
                  <button className={styles.primary} type="submit">
                    Continue to owner account
                    <ArrowRight size={15} />
                  </button>
                </div>
              </form>
            )}

            {displayedStage === 'account' && (
              <form className={styles.card} onSubmit={createInstitution}>
                <div className={styles.stepBar}>
                  <span className={styles.contextPill} title={`${details.name} · ${details.type}`}>
                    <Building2 size={13} />
                    <span className={styles.contextPillText}>
                      {details.name} · {details.type}
                    </span>
                  </span>
                </div>

                <fieldset className={styles.fieldset} disabled={!!busy}>
                  <div className={styles.formGrid}>
                    <Field label="Your full name *" wide>
                      <input
                        value={owner.name}
                        onChange={(event) => setOwner({ ...owner, name: event.target.value })}
                        minLength={2}
                        maxLength={120}
                        placeholder="Enter your full name"
                        required
                        autoComplete="name"
                      />
                    </Field>

                    <Field label="Email address *" wide>
                      <input
                        type="email"
                        value={owner.email}
                        onChange={(event) => setOwner({ ...owner, email: event.target.value })}
                        maxLength={254}
                        placeholder="owner@institution.edu"
                        required
                        autoComplete="email"
                      />
                    </Field>

                    <Field label="Create password *" hint="Use at least 10 characters." wide>
                      <PasswordInput
                        value={owner.password}
                        onChange={(value) => setOwner({ ...owner, password: value })}
                        minLength={10}
                        maxLength={128}
                        placeholder="Minimum 10 characters"
                        autoComplete="new-password"
                        required
                      />
                    </Field>

                    <Field label="Confirm password *" wide>
                      <PasswordInput
                        value={owner.confirmPassword}
                        onChange={(value) => setOwner({ ...owner, confirmPassword: value })}
                        minLength={10}
                        maxLength={128}
                        placeholder="Re-enter your password"
                        autoComplete="new-password"
                        required
                      />
                    </Field>
                  </div>

                  <label className={styles.terms}>
                    <input
                      type="checkbox"
                      checked={owner.terms}
                      onChange={(event) => setOwner({ ...owner, terms: event.target.checked })}
                      required
                    />
                    <span>
                      I agree to the{' '}
                      <Link href="/terms" target="_blank" rel="noopener noreferrer">
                        Terms of Service
                      </Link>{' '}
                      and have read the{' '}
                      <Link href="/privacy" target="_blank" rel="noopener noreferrer">
                        Privacy Policy
                      </Link>
                      .
                    </span>
                  </label>

                  <div className={styles.tipBox}>
                    <ShieldCheck size={17} />
                    <p>
                      We’ll send a verification code to confirm your email before creating{' '}
                      {details.name || 'your institution'}.
                    </p>
                  </div>

                  <div className={styles.actions}>
                    <button
                      type="button"
                      className={styles.secondary}
                      onClick={() => changeStage('details', 'structure')}
                    >
                      <ArrowLeft size={15} />
                      Back
                    </button>
                    <button className={styles.primary} type="submit">
                      {busy === 'signup' ? (
                        <>
                          <Loader2 size={16} className={styles.spinner} />
                          Sending verification…
                        </>
                      ) : (
                        <>
                          Create owner account
                          <ArrowRight size={15} />
                        </>
                      )}
                    </button>
                  </div>
                </fieldset>
              </form>
            )}

            {displayedStage === 'verify' && (
              <section className={`${styles.card} ${styles.verifyPanel}`}>
                <span className={styles.verifyIcon}>
                  {accountVerified ? <CheckCircle2 size={26} /> : <Mail size={26} />}
                </span>
                <h2>{accountVerified ? 'Email confirmed' : 'Verify your email'}</h2>
                <p>
                  {accountVerified ? (
                    'Your owner account is verified. Complete the remaining setup to open your institution.'
                  ) : (
                    <>
                      We’ve sent your six-digit code to <strong>{verificationEmail}</strong>.
                    </>
                  )}
                </p>

                <form className={styles.verifyForm} onSubmit={verify}>
                  {!accountVerified && (
                    <OtpInputs code={code} onChange={setCode} disabled={!!busy} />
                  )}
                  <button
                    type="submit"
                    className={styles.primary}
                    disabled={!!busy || (!accountVerified && code.length < 6)}
                    style={{ width: '100%' }}
                  >
                    {busy === 'verify' ? (
                      <>
                        <Loader2 size={16} className={styles.spinner} />
                        Preparing your workspace…
                      </>
                    ) : accountVerified ? (
                      'Finish institution setup'
                    ) : (
                      'Verify email and finish'
                    )}
                    {busy !== 'verify' && <ArrowRight size={15} />}
                  </button>
                </form>

                {!accountVerified && (
                  <div className={styles.verificationLinks}>
                    <button
                      type="button"
                      onClick={() => void resend()}
                      disabled={!!busy || resendSeconds > 0}
                    >
                      {busy === 'resend'
                        ? 'Sending…'
                        : resendSeconds
                          ? `Resend code in ${resendSeconds}s`
                          : 'Resend verification code'}
                    </button>
                    <button
                      type="button"
                      disabled={!!busy}
                      onClick={() => changeStage('account')}
                    >
                      Edit owner details
                    </button>
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
