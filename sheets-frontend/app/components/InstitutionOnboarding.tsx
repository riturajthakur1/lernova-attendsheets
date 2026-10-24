'use client';

import { FormEvent, ReactNode, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Building2, Check, CheckCircle2, Copy, Layers3, Loader2, Mail, Plus, RefreshCw, ShieldCheck, UserRound, UsersRound, X } from 'lucide-react';
import { authRequest, dashboardPath, useAuth } from '@/lib/auth-context-email';
import { LernovaBrand } from './PublicChrome';
import { INSTITUTION_LEVELS } from '@/lib/institution-structure';
import styles from './onboarding.module.css';

type Stage = 'workspace' | 'details' | 'account' | 'verify' | 'ready';
type Busy = 'signup' | 'verify' | 'resend' | 'departments' | 'logout' | null;
type Plan = { id: string; name: string; limits: Record<string, number | boolean | null> };
type Workspace = { user: { id: string }; institution?: { name?: string; code?: string; type?: string }; codes?: { kind: string; code: string }[]; departments: { name: string }[] };
type InstitutionDetails = { name: string; type: string; phone: string; country: string; otherCountry: string; address: string; city: string; region: string; postal: string };
const steps = [
  { title: 'Choose workspace', short: 'Workspace', description: 'A home for your institution' },
  { title: 'Institution details', short: 'Institution', description: 'Your institution and learning structure' },
  { title: 'Owner account', short: 'Account', description: 'Your institution administrator' },
  { title: 'Verify & finish', short: 'Verify', description: 'Confirm your email and get started' },
];
const stageIndex: Record<Stage, number> = { workspace: 0, details: 1, account: 2, verify: 3, ready: 4 };
const countries = ['India', 'United States', 'United Kingdom', 'United Arab Emirates', 'Canada', 'Australia', 'Other'];
const institutionTypes = ['College', 'School', 'University', 'Coaching centre', 'Training institute', 'Other'];
const errorText = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;
const normalName = (value: string) => value.trim().toLocaleLowerCase();

function combinedAddress(details: InstitutionDetails) {
  return [details.address, details.city, details.region, details.postal, details.country === 'Other' ? details.otherCountry : details.country].map(value => value.trim()).filter(Boolean).join(', ');
}
function limitText(plan: Plan, key: string, label: string) {
  const value = plan.limits[key];
  return value === null ? `Unlimited ${label}` : typeof value === 'number' ? `Up to ${value} ${label}` : `${label.charAt(0).toUpperCase()}${label.slice(1)} included`;
}
function Field({ label, hint, wide = false, children }: { label: string; hint?: string; wide?: boolean; children: ReactNode }) {
  return <label className={`${styles.field} ${wide ? styles.wide : ''}`}><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}

export function InstitutionOnboarding() {
  const auth = useAuth();
  const [stage, setStage] = useState<Stage>('workspace');
  const [kind, setKind] = useState<'institution' | 'individual'>('institution');
  const [plans, setPlans] = useState<Plan[]>([]);
  const [planError, setPlanError] = useState('');
  const [planRetry, setPlanRetry] = useState(0);
  const [resumeRetry, setResumeRetry] = useState(0);
  const [resumeError, setResumeError] = useState('');
  const [details, setDetails] = useState<InstitutionDetails>({ name: '', type: 'College', phone: '', country: 'India', otherCountry: '', address: '', city: '', region: '', postal: '' });
  const [owner, setOwner] = useState({ name: '', email: '', password: '', confirmPassword: '', terms: false });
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
  const standard = plans.find(plan => plan.id === 'std');
  const free = plans.find(plan => plan.id === 'free');
  const departmentLimit = typeof standard?.limits.max_dept_dashboards === 'number' ? Math.min(5, standard.limits.max_dept_dashboards) : 5;
  const levels = INSTITUTION_LEVELS[workspace?.institution?.type || details.type] || INSTITUTION_LEVELS.College;
  const root = levels[0];
  const ready = stage === 'ready' && !!workspace && workspace.user.id === auth.user?.id;
  const displayedStage = stage === 'ready' && !ready ? 'workspace' : stage;
  const current = stageIndex[ready ? 'ready' : displayedStage];
  const otherAccount = !!auth.user && auth.user.role !== 'owner';
  const resumingOwner = auth.user?.role === 'owner' && !ready && stage !== 'verify';
  const institutionCode = workspace?.institution?.code || workspace?.codes?.find(item => item.kind === 'institution')?.code;
  const headings: Record<Stage, string> = { workspace: 'Choose your workspace', details: 'Tell us about your institution', account: 'Create your owner account', verify: accountVerified ? 'Finish your institution setup' : 'Verify your email address', ready: 'Your institution is ready' };

  useEffect(() => {
    const controller = new AbortController();
    authRequest<{ plans: Plan[] }>('/enterprise/plans', { signal: controller.signal }, false)
      .then(result => { if (!controller.signal.aborted) { setPlans(result.plans); setPlanError(''); } })
      .catch(error => { if (!controller.signal.aborted) setPlanError(errorText(error, 'Unable to load workspace plans.')); });
    return () => controller.abort();
  }, [planRetry]);

  useEffect(() => {
    if (auth.loading || auth.user?.role !== 'owner' || completingVerification.current) return;
    const controller = new AbortController();
    authRequest<Workspace>('/enterprise/workspace', { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted && !completingVerification.current) { setWorkspace(result); setStage('ready'); setResumeError(''); } })
      .catch(error => { if (!controller.signal.aborted && !completingVerification.current) setResumeError(errorText(error, 'Unable to load your institution.')); });
    return () => controller.abort();
  }, [auth.loading, auth.user?.id, auth.user?.role, resumeRetry]);

  useEffect(() => { heading.current?.focus(); }, [displayedStage, ready, accountVerified, auth.loading, otherAccount, resumingOwner]);
  useEffect(() => { if (!resendSeconds) return; const timer = setTimeout(() => setResendSeconds(value => Math.max(0, value - 1)), 1000); return () => clearTimeout(timer); }, [resendSeconds]);
  useEffect(() => () => operation.current?.abort(), []);

  function changeStage(next: Stage) { setStage(next); setError(''); setMessage(''); }
  function updateDetails(key: keyof InstitutionDetails, value: string) { setDetails(current => ({ ...current, [key]: value })); }
  function startOperation(next: Exclude<Busy, null>) {
    if (running.current) return null;
    running.current = true;
    operation.current?.abort();
    const controller = new AbortController();
    operation.current = controller;
    setBusy(next); setError(''); setMessage('');
    return controller;
  }
  function finishOperation(controller: AbortController) {
    if (operation.current === controller) { running.current = false; if (!controller.signal.aborted) setBusy(null); }
  }
  function addDepartment() {
    const name = departmentDraft.trim();
    if (!name) return;
    if (departments.some(item => normalName(item) === normalName(name))) { setDepartmentError(`This ${root.singular.toLowerCase()} is already listed.`); return; }
    if (departments.length >= departmentLimit) { setDepartmentError(`You can add up to ${departmentLimit} ${root.label.toLowerCase()} during setup.`); return; }
    setDepartments(current => [...current, name]); setDepartmentDraft(''); setDepartmentError('');
  }
  function validateDetails() {
    if (![details.name, details.type, details.address, details.city, details.region, details.postal, details.country === 'Other' ? details.otherCountry : details.country].every(value => value.trim())) return 'Complete the required institution details.';
    if (details.country === 'India' && !/^\d{6}$/.test(details.postal.trim())) return 'Enter a valid six-digit PIN code.';
    if (combinedAddress(details).length > 300) return 'The complete address must be 300 characters or fewer. Shorten the address or location details.';
    if (departments.length > departmentLimit) return `Your plan allows ${departmentLimit} branches. Remove an extra ${root.singular.toLowerCase()} before continuing.`;
    return '';
  }
  function continueDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const invalid = validateDetails();
    if (invalid) { setError(invalid); return; }
    changeStage('account');
  }
  async function createInstitution(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const invalid = validateDetails();
    if (invalid) { setError(invalid); return; }
    if (!owner.name.trim() || !owner.email.trim() || owner.password.length < 10 || !owner.terms) { setError('Complete your account details and accept the terms to continue.'); return; }
    if (owner.password !== owner.confirmPassword) { setError('The passwords do not match.'); return; }
    const controller = startOperation('signup'); if (!controller) return;
    try {
      const email = owner.email.trim().toLowerCase();
      const result = await auth.signup(email, owner.password, owner.name.trim(), 'owner', { institution_details: { name: details.name.trim(), type: details.type, address: combinedAddress(details), ...(details.phone.trim() ? { phone: details.phone.trim() } : {}) } });
      if (controller.signal.aborted) return;
      if (!result.success) throw new Error(result.message);
      setVerificationEmail(email); setOwner(current => ({ ...current, password: '', confirmPassword: '' }));
      setCode(''); setResendSeconds(60); changeStage('verify');
    } catch (error) { if (!controller.signal.aborted) setError(errorText(error, 'Unable to create your institution. Please try again.')); }
    finally { finishOperation(controller); }
  }

  async function finishWorkspace(signal: AbortSignal) {
    const before = await authRequest<Workspace>('/enterprise/workspace', { signal });
    const existing = new Set(before.departments.map(item => normalName(item.name)));
    const failed: string[] = [];
    for (const name of departments) {
      if (signal.aborted) return;
      if (existing.has(normalName(name))) continue;
      try { await authRequest('/enterprise/departments', { method: 'POST', body: JSON.stringify({ name, parent_id: null }), signal }); existing.add(normalName(name)); }
      catch (error) { if (signal.aborted) throw error; failed.push(name); }
    }
    const result = await authRequest<Workspace>('/enterprise/workspace', { signal });
    if (signal.aborted) return;
    const created = new Set(result.departments.map(item => normalName(item.name)));
    const remaining = failed.filter(name => !created.has(normalName(name)));
    setFailedDepartments(remaining); setWorkspace(result); setStage('ready');
    if (remaining.length) setMessage(`Your institution is ready. We could not add ${remaining.join(', ')}. Retry here or add them from Departments.`);
  }
  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accountVerified && !/^\d{6}$/.test(code)) { setError('Enter the six-digit verification code from your email.'); return; }
    const controller = startOperation('verify'); if (!controller) return;
    completingVerification.current = true;
    try {
      if (!accountVerified) {
        const result = await auth.verifyEmail(verificationEmail, code);
        if (controller.signal.aborted) return;
        if (!result.success) throw new Error(result.message);
        setAccountVerified(true); setCode('');
      }
      await finishWorkspace(controller.signal);
    } catch (error) { if (!controller.signal.aborted) setError(errorText(error, 'Unable to finish setup. Please try again.')); }
    finally { completingVerification.current = false; finishOperation(controller); }
  }
  async function resend() {
    if (resendSeconds) return;
    const controller = startOperation('resend'); if (!controller) return;
    try { const result = await auth.resendVerificationCode(verificationEmail); if (controller.signal.aborted) return; if (!result.success) throw new Error(result.message); setResendSeconds(60); setMessage(result.message); }
    catch (error) { if (!controller.signal.aborted) setError(errorText(error, 'Unable to resend your code.')); }
    finally { finishOperation(controller); }
  }
  async function retryDepartments() {
    const controller = startOperation('departments'); if (!controller) return;
    try { await finishWorkspace(controller.signal); }
    catch (error) { if (!controller.signal.aborted) setError(errorText(error, 'Unable to refresh your institution.')); }
    finally { finishOperation(controller); }
  }
  async function signOut() {
    const controller = startOperation('logout'); if (!controller) return;
    try { await auth.logout(); if (!controller.signal.aborted) { setWorkspace(null); setAccountVerified(false); setStage('workspace'); setOwner(current => ({ ...current, password: '', confirmPassword: '' })); } }
    catch (error) { if (!controller.signal.aborted) setError(errorText(error, 'Unable to sign out. Please try again.')); }
    finally { finishOperation(controller); }
  }

  return <div className={styles.shell}>
    <aside className={styles.sidebar}>
      <LernovaBrand />
      <div className={styles.sidebarCopy}><h2>One institution.<br />Every classroom.<br /><span>Connected.</span></h2><p>A shared workspace for your teachers, students, curriculum and batches.</p></div>
      <ol className={styles.progress} aria-label="Institution setup progress">{steps.map((step, index) => <li className={`${index === current ? styles.active : ''} ${index < current ? styles.complete : ''}`} aria-current={index === current ? 'step' : undefined} key={step.title}><span className={styles.stepNumber}>{index < current ? <Check size={15} aria-hidden="true" /> : index + 1}</span><div><strong className={styles.longStep}>{step.title}</strong><strong className={styles.shortStep}>{step.short}</strong><small>{step.description}</small></div></li>)}</ol>
      <div className={styles.sidebarNote}><ShieldCheck size={17} aria-hidden="true" /><span>Your institution. Your people.<br />One organised learning day.</span></div>
    </aside>
    <div className={styles.body}>
      <header className={styles.topbar}><Link href="/"><ArrowLeft size={15} />Back to Lernova</Link>{!auth.user && <span>Already registered? <Link href="/auth">Sign in</Link></span>}{auth.user && <button type="button" onClick={() => void signOut()} disabled={!!busy}>{busy === 'logout' ? 'Signing out…' : 'Sign out'}</button>}</header>
      <main className={styles.main}>
        <header className={styles.heading}><div className={styles.eyebrow}>{ready ? 'SETUP COMPLETE' : otherAccount ? 'YOUR ACCOUNT' : `STEP ${Math.min(current + 1, 4)} OF 4`}</div><h1 ref={heading} tabIndex={-1}>{auth.loading ? 'Checking your account…' : otherAccount ? 'You’re already signed in' : resumingOwner ? 'Open your institution workspace' : headings[ready ? 'ready' : displayedStage]}</h1><p>{ready ? `${workspace?.institution?.name || details.name || 'Your institution'} is ready for its first teaching day.` : otherAccount ? 'Continue to your current workspace, or sign out to create a separate institution account.' : resumingOwner ? 'Your institution already exists. We’ll load its details so you can continue.' : displayedStage === 'workspace' ? 'Choose the workspace that fits how you teach.' : displayedStage === 'details' ? 'Add your institution details and choose the structure that fits how you teach.' : displayedStage === 'account' ? 'This account will manage your institution and invite its people.' : accountVerified ? 'Your email is verified. We’ll finish preparing your institution structure and code.' : `Enter the six-digit code we sent to ${verificationEmail}.`}</p></header>
        {error && <div className={styles.error} role="alert">{error}</div>}{message && <div className={styles.notice} role="status">{message}</div>}
        {auth.loading ? <div className={styles.loading} role="status"><Loader2 size={24} className={styles.spinner} />Checking your account…</div> : otherAccount ? <section className={styles.panel}><div className={styles.accountSummary}><UserRound size={28} /><div><strong>{auth.user?.name}</strong><span>{auth.user?.email}</span></div></div><div className={styles.actions}><Link className={styles.primary} href={auth.user?.device_pending ? '/auth' : dashboardPath(auth.user?.role)}>{auth.user?.device_pending ? 'Continue sign-in' : 'Open my workspace'}<ArrowRight size={15} /></Link><button className={styles.secondary} disabled={!!busy} onClick={() => void signOut()}>Sign out and create an institution</button></div></section> : resumingOwner ? <section className={styles.panel}>{resumeError ? <><div className={styles.error} role="alert">{resumeError}</div><button type="button" className={styles.secondary} onClick={() => { setResumeError(''); setResumeRetry(value => value + 1); }}><RefreshCw size={15} />Retry loading workspace</button></> : <div className={styles.loading} role="status"><Loader2 size={24} className={styles.spinner} />Loading your institution…</div>}</section> : ready ? <div className={styles.ready}>
          <section className={styles.panel}><div className={styles.successHeading}><span><CheckCircle2 size={27} /></span><div><h2>Ready to bring your people together</h2><p>Share your institution code with your teachers and students.</p></div></div><div className={styles.codeCard}><div><small>INSTITUTION CODE</small><strong>{institutionCode || 'Code unavailable'}</strong></div>{institutionCode ? <button type="button" className={styles.secondary} onClick={async () => { try { await navigator.clipboard.writeText(institutionCode); setCopied(true); } catch { setError('Copy is unavailable. Select and copy your institution code.'); } }}><Copy size={15} />{copied ? 'Copied' : 'Copy code'}</button> : <button type="button" className={styles.secondary} onClick={() => void retryDepartments()} disabled={!!busy}><RefreshCw size={15} />Reload code</button>}</div><div className={styles.nextSteps}><Link href="/admin/teachers"><span><UsersRound size={21} /></span><div><strong>Invite teachers</strong><small>Welcome your teaching team</small></div><ArrowRight size={15} /></Link><Link href="/admin/departments"><span><Layers3 size={21} /></span><div><strong>Set up structure &amp; batches</strong><small>Add programs, batches, semesters and curriculum</small></div><ArrowRight size={15} /></Link></div>{failedDepartments.length > 0 && <button type="button" className={styles.secondary} disabled={!!busy} onClick={() => void retryDepartments()}><RefreshCw size={15} />{busy === 'departments' ? 'Adding branches…' : 'Retry remaining branches'}</button>}<div className={styles.actions}><Link className={styles.primary} href="/admin/overview">Open institution dashboard<ArrowRight size={16} /></Link></div></section>
          <Link className={styles.secondary} href="/admin/settings?tab=billing">Billing &amp; plan settings<ArrowRight size={15}/></Link>
        </div> : <>
          {displayedStage === 'workspace' && <><div className={styles.workspaceCards} aria-label="Workspace type">{[{ kind: 'institution' as const, title: 'Institution', description: 'For schools, colleges and training institutes. Bring teachers, students, curriculum and batches into one workspace.', icon: Building2, plan: standard }, { kind: 'individual' as const, title: 'Individual teacher', description: 'For independent teachers and tutors. Create and manage your own classes with your Teacher Code.', icon: UserRound, plan: free }].map(item => <button type="button" className={`${styles.workspaceCard} ${kind === item.kind ? styles.selected : ''}`} aria-pressed={kind === item.kind} onClick={() => setKind(item.kind)} key={item.kind}><span className={styles.workspaceIcon}><item.icon size={26} /></span><span className={styles.radio}>{kind === item.kind && <Check size={12} />}</span><strong>{item.title}</strong><p>{item.description}</p><div className={styles.planSummary}><b>{item.plan?.name || 'Loading plan…'}</b>{item.plan ? <ul>{[limitText(item.plan, 'max_classes', 'classes'), limitText(item.plan, 'max_students_per_class', 'students per class'), ...(item.kind === 'institution' ? [limitText(item.plan, 'max_teachers', 'teachers'), limitText(item.plan, 'max_dept_dashboards', 'branch dashboards')] : [])].map(label => <li key={label}><Check size={13} />{label}</li>)}</ul> : <span>Loading current workspace limits…</span>}</div></button>)}</div>{planError && <div className={styles.error} role="alert">{planError}<button type="button" onClick={() => { setPlanError(''); setPlanRetry(value => value + 1); }}>Retry</button></div>}<div className={styles.joinNotice}><UsersRound size={19} /><div><strong>Joining an existing institution?</strong><p>Use its Institute Code or your branch administrator’s invitation.</p></div><Link href="/auth?mode=signup&join=true">Join your institution<ArrowRight size={14} /></Link></div><div className={styles.actions}><span className={styles.actionHint}>Individual and institution workspaces use separate accounts.</span>{kind === 'individual' ? <Link className={styles.primary} href="/auth?mode=signup">Continue as a teacher<ArrowRight size={15} /></Link> : <button className={styles.primary} type="button" disabled={!standard || !!planError} onClick={() => changeStage('details')}>Continue<ArrowRight size={15} /></button>}</div></>}
          {displayedStage === 'details' && <form onSubmit={continueDetails}><section className={styles.panel}><h2>Institution details</h2><p className={styles.panelDescription}>The name and contact details for your institution workspace.</p><div className={styles.formGrid}><Field label="Institution name *" wide><input value={details.name} onChange={event => updateDetails('name', event.target.value)} maxLength={120} required autoComplete="organization" /></Field><Field label="Institution type"><select value={details.type} onChange={event => updateDetails('type', event.target.value)}>{institutionTypes.map(type => <option key={type}>{type}</option>)}</select></Field><Field label="Institution phone (optional)"><input type="tel" value={details.phone} onChange={event => updateDetails('phone', event.target.value)} maxLength={30} autoComplete="tel" /></Field><Field label="Country"><select value={details.country} onChange={event => updateDetails('country', event.target.value)}>{countries.map(country => <option key={country}>{country}</option>)}</select></Field>{details.country === 'Other' && <Field label="Country name *"><input value={details.otherCountry} onChange={event => updateDetails('otherCountry', event.target.value)} maxLength={80} required /></Field>}<Field label="Campus / street address *" wide><input value={details.address} onChange={event => updateDetails('address', event.target.value)} maxLength={120} required autoComplete="street-address" /></Field><Field label="City / district *"><input value={details.city} onChange={event => updateDetails('city', event.target.value)} maxLength={60} required autoComplete="address-level2" /></Field><Field label="State / region *"><input value={details.region} onChange={event => updateDetails('region', event.target.value)} maxLength={60} required autoComplete="address-level1" /></Field><Field label={details.country === 'India' ? 'PIN code *' : 'Postal code *'}><input value={details.postal} onChange={event => updateDetails('postal', event.target.value)} maxLength={16} pattern={details.country === 'India' ? '[0-9]{6}' : undefined} required autoComplete="postal-code" /></Field></div><p className={`${styles.fieldHint} ${combinedAddress(details).length > 300 ? styles.invalid : ''}`}>Complete address: {combinedAddress(details).length}/300 characters</p></section><section className={styles.panel}><h2>Your learning structure</h2><p className={styles.panelDescription}>Every institution type includes batches. Add optional semesters within a batch for semester-wise curriculum. You create the names and content for each level.</p><ol className={styles.structurePreview} aria-label={`${details.type} structure`}>{levels.map(level => <li key={level.kind} data-optional={level.optional || undefined}><Layers3 size={15}/><span>{level.label}</span>{level.kind === 'batch' && <small>Required for new classes</small>}{level.optional && <small title="Curriculum can also be added directly to a batch.">Optional</small>}</li>)}</ol></section><section className={styles.panel}><div className={styles.panelTitle}><h2>{root.label} <span>(optional)</span></h2><span>{departments.length}/{departmentLimit}</span></div><p className={styles.panelDescription}>Add your first {root.label.toLowerCase()} now, or create them in Structure &amp; batches later. Programs, batches, optional semesters and curriculum are added there after verification.</p><div className={styles.departmentInput}><input aria-label={`${root.singular} name`} value={departmentDraft} maxLength={120} onChange={event => { setDepartmentDraft(event.target.value); setDepartmentError(''); }} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addDepartment(); } }} placeholder={`${root.singular} name`} /><button type="button" className={styles.secondary} onClick={addDepartment} disabled={!departmentDraft.trim() || departments.length >= departmentLimit}><Plus size={15} />Add</button></div>{departmentError && <p className={styles.invalid} role="alert">{departmentError}</p>}<div className={styles.chips}>{departments.map(name => <span key={name}>{name}<button type="button" aria-label={`Remove ${name}`} onClick={() => setDepartments(current => current.filter(item => item !== name))}><X size={13} /></button></span>)}</div></section><div className={styles.actions}><button type="button" className={styles.secondary} onClick={() => changeStage('workspace')}><ArrowLeft size={15} />Back</button><button className={styles.primary} type="submit">Continue to owner account<ArrowRight size={15} /></button></div></form>}
          {displayedStage === 'account' && <form onSubmit={createInstitution}><fieldset className={styles.fieldset} disabled={!!busy}><section className={styles.panel}><h2>Owner account</h2><p className={styles.panelDescription}>You’ll use this email to sign in and manage {details.name || 'your institution'}.</p><div className={styles.formGrid}><Field label="Your full name *"><input value={owner.name} onChange={event => setOwner({ ...owner, name: event.target.value })} minLength={2} maxLength={120} required autoComplete="name" /></Field><Field label="Email address *"><input type="email" value={owner.email} onChange={event => setOwner({ ...owner, email: event.target.value })} maxLength={254} required autoComplete="email" /></Field><Field label="Create password *" hint="Use at least 10 characters."><input type="password" value={owner.password} onChange={event => setOwner({ ...owner, password: event.target.value })} minLength={10} maxLength={128} required autoComplete="new-password" /></Field><Field label="Confirm password *"><input type="password" value={owner.confirmPassword} onChange={event => setOwner({ ...owner, confirmPassword: event.target.value })} minLength={10} maxLength={128} required autoComplete="new-password" /></Field></div><label className={styles.terms}><input type="checkbox" checked={owner.terms} onChange={event => setOwner({ ...owner, terms: event.target.checked })} required /><span>I agree to the <Link href="/terms" target="_blank" rel="noopener noreferrer">Terms of Service</Link> and have read the <Link href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</Link>.</span></label><div className={styles.accountNote}><ShieldCheck size={18} /><p>We’ll send a verification code to confirm your email before creating your institution.</p></div></section><div className={styles.actions}><button type="button" className={styles.secondary} onClick={() => changeStage('details')}><ArrowLeft size={15} />Back</button><button className={styles.primary} type="submit">{busy === 'signup' ? <><Loader2 size={16} className={styles.spinner} />Sending verification…</> : <>Create owner account<ArrowRight size={15} /></>}</button></div></fieldset></form>}
          {displayedStage === 'verify' && <section className={`${styles.panel} ${styles.verifyPanel}`}><span className={styles.verifyIcon}>{accountVerified ? <CheckCircle2 size={30} /> : <Mail size={30} />}</span><h2>{accountVerified ? 'Email confirmed' : 'Check your inbox'}</h2><p>{accountVerified ? 'Your owner account is verified. Complete the remaining setup to open your institution.' : <>We’ve sent your code to <strong>{verificationEmail}</strong>.</>}</p><form onSubmit={verify}>{!accountVerified && <Field label="Verification code"><input className={styles.otp} value={code} onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" minLength={6} maxLength={6} required disabled={!!busy} /></Field>}<button type="submit" className={styles.primary} disabled={!!busy}>{busy === 'verify' ? <><Loader2 size={16} className={styles.spinner} />Preparing your workspace…</> : accountVerified ? 'Finish institution setup' : 'Verify email and finish'}<ArrowRight size={15} /></button></form>{!accountVerified && <div className={styles.verificationLinks}><button type="button" onClick={() => void resend()} disabled={!!busy || resendSeconds > 0}>{busy === 'resend' ? 'Sending…' : resendSeconds ? `Resend code in ${resendSeconds}s` : 'Resend verification code'}</button><button type="button" disabled={!!busy} onClick={() => changeStage('account')}>Edit owner details</button></div>}</section>}
        </>}
      </main>
    </div>
  </div>;
}
