'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { FormEvent, ReactNode, useState } from 'react';
import { Check, CheckCircle2, Crown, FileDown, Info, LockKeyhole, LogOut, Mail, Pencil, Save, ShieldCheck } from 'lucide-react';
import { downloadReportPdf, workspaceApi } from '@/lib/workspace-api';
import { WorkspaceData } from '@/types/workspace';
import { resolveSettingsTab, settingsTabsFor, type SettingsTab } from '@/lib/settings-navigation';
import WorkspaceBilling from './WorkspaceBilling';
import AccountDeletion from './AccountDeletion';
import { workspaceStudentCount } from '@/lib/student-identity';
import { rootLevel, structureFor } from '@/lib/institution-structure';
import './reference-settings.css';

type SettingsProps = { data: WorkspaceData; token: string | null; onSaved: () => void; securityContent: ReactNode; onEditProfile: () => void; onLogout: () => Promise<void> };

const asText = (value: unknown, fallback = '') => typeof value === 'string' ? value : fallback;
const roleName = (role: string) => ({ owner: 'Institution owner', hod: 'Branch administrator', teacher: 'Teacher', student: 'Student', super_admin: 'Platform administrator' })[role] || role;

function Panel({ title, children, description }: { title: string; children: ReactNode; description?: string }) {
  return <section className="rs-panel"><header><h2>{title}</h2>{description && <p>{description}</p>}</header><div className="rs-panel-body">{children}</div></section>;
}

function AccountInformation({ data, onEditProfile }: Pick<SettingsProps, 'data' | 'onEditProfile'>) {
  const letters = data.user.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  return <div className="rs-account"><span className="rs-avatar">{letters}</span><div><div className="rs-account-name"><h3>{data.user.name}</h3>{data.user.verified === true && <span className="rs-verified"><ShieldCheck size={11}/>Verified</span>}</div><p>{data.user.email}</p><small>{roleName(data.user.role)}{data.institution?.name ? ` · ${String(data.institution.name)}` : ''}</small></div><button type="button" className="ov-pill-btn" onClick={onEditProfile}><Pencil size={13}/>Edit profile</button></div>;
}

function AccessDetails({ data }: Pick<SettingsProps, 'data'>) {
  const department = data.departments.find(item => item.id === data.user.department_id);
  return <Panel title="Your workspace access" description="Access follows your verified account and assigned responsibilities."><dl className="rs-access"><div><dt>Account type</dt><dd>{roleName(data.user.role)}</dd></div><div><dt>Workspace</dt><dd>{asText(data.institution?.name, 'Personal workspace')}</dd></div>{department && <div><dt>{rootLevel(data).singular}</dt><dd>{String(department.name || '')}</dd></div>}</dl><div className="rs-info"><ShieldCheck size={17}/><p>{data.user.institution_id ? 'Your institution and branch permissions are checked whenever you open or change a protected record.' : 'Your personal workspace connects teachers and students through classes. Departments and batches do not apply.'}</p></div></Panel>;
}

function SettingsForm({ tab, data, token, onSaved }: Pick<SettingsProps, 'data' | 'token' | 'onSaved'> & { tab: SettingsTab }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [pdfTitle, setPdfTitle] = useState(asText(data.settings.pdf_title, 'Attendance Report'));
  const [pdfFooter, setPdfFooter] = useState(asText(data.settings.pdf_footer));
  const [exporting, setExporting] = useState(false);
  const root = rootLevel(data); const structure = structureFor(data);
  const isOwner = data.user.role === 'owner';
  const editable = (isOwner || data.user.role === 'teacher') && (tab !== 'attendance' || isOwner || !data.institution);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setSaved(false);
    const form = new FormData(event.currentTarget);
    let settings: Record<string, unknown>;
    if (tab === 'institution') settings = { name: String(form.get('name') || '').trim() };
    else if (tab === 'attendance') settings = { attendance_threshold: Number(form.get('attendance_threshold')), ...(isOwner ? { allow_teacher_exports: form.get('allow_teacher_exports') === 'on' } : {}) };
    else if (tab === 'branding') settings = { pdf_title: pdfTitle.trim(), pdf_footer: pdfFooter.trim() };
    else settings = { notification_email: String(form.get('notification_email') || '').trim(), timezone: String(form.get('timezone') || 'Asia/Kolkata') };
    try {
      await workspaceApi('/enterprise/settings', token, { method: 'PUT', body: JSON.stringify({ settings }) });
      setSaved(true); onSaved();
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to save settings. Please try again.'); }
    finally { setBusy(false); }
  }

  async function previewPdf() {
    setExporting(true); setError('');
    try {
      await downloadReportPdf([], 'Attendance report', { institutionName: asText(data.institution?.name, 'Lernova Attendsheets'), title: pdfTitle, footer: pdfFooter });
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to export the report preview.'); }
    finally { setExporting(false); }
  }

  return <form className="rs-form" onSubmit={submit}>{error && <div className="ws-notice error" role="alert"><Info size={16}/>{error}</div>}{saved && <div className="ws-notice" role="status"><CheckCircle2 size={16}/>Settings saved successfully.</div>}
    {tab === 'institution' && <div className="rs-grid"><Panel title="Institute details"><label className="ws-field"><span>Institution name</span><input name="name" defaultValue={asText(data.institution?.name)} maxLength={120} minLength={1} required disabled={busy || !isOwner}/></label><div className="rs-two-fields"><label className="ws-field"><span>Institution type</span><input value={asText(data.institution?.type, 'Not provided')} readOnly/></label><label className="ws-field"><span>Phone</span><input value={asText(data.institution?.phone, 'Not provided')} readOnly/></label></div><label className="ws-field"><span>Address</span><textarea value={asText(data.institution?.address, 'Not provided')} readOnly rows={3}/></label><p className="rs-help">Institution type, address and contact details are recorded during setup.</p></Panel><div className="rs-column"><Panel title="Organisation structure"><div className="rs-setting-row"><div><h3>{root.label}</h3><p>Organise your classes and teacher access within your institution.</p></div><span className="rs-count">{data.departments.length}</span></div><div className="rs-setting-row"><div><h3>Branch dashboards</h3><p>Branch administrators see their assigned branch, its batches and curriculum.</p></div><span className="rs-count">{data.plan.limits?.max_dept_dashboards == null ? 'Unlimited' : String(data.plan.limits.max_dept_dashboards)}</span></div><div className="rs-setting-row"><div><h3>Batches</h3><p>{structure?.levels.map(level => level.label).join(' → ') || 'Create your learning structure from the workspace.'}</p></div><span className="rs-count">{structure?.units.filter(unit => unit.kind === 'batch').length || 0}</span></div><label className="ws-field"><span>Institution code</span><input value={asText(data.institution?.code) || asText(data.codes.find(item => item.kind === 'institution')?.code, 'Available in Join codes')} readOnly/></label><p className="rs-help">Use Structure & batches and Join codes to manage your learning structure and invitations.</p></Panel><div className="rs-info"><Info size={17}/><p>Your existing logo is used across Lernova. Premium report branding lets you customise the report title and footer.</p></div></div></div>}
    {tab === 'attendance' && <div className="rs-grid"><Panel title="Default attendance settings" description="Use a clear attendance requirement across your workspace."><label className="ws-field"><span>Attendance warning threshold</span><div className="rs-percentage"><input name="attendance_threshold" type="number" min={0} max={100} step={1} defaultValue={typeof data.settings.attendance_threshold === 'number' ? data.settings.attendance_threshold : 75} required disabled={busy || !editable}/><span>%</span></div><small>Attendance below this percentage is shown as at risk.{data.institution && !isOwner ? ' This policy is managed by your institution owner.' : ''}</small></label><div className="rs-info"><Info size={17}/><p>Classroom attendance remains managed by the assigned teacher. Institution and branch administrators can review their authorised classes.</p></div></Panel><Panel title="Explanation and export policy"><div className="rs-setting-row"><div><h3>Absence explanations</h3><p>Students must explain each absent session before continuing to their workspace.</p></div><span className="rs-required"><LockKeyhole size={12}/>Required</span></div>{isOwner ? <label className="rs-setting-row rs-switch-row"><div><h3>Allow teacher exports</h3><p>Allow teachers in this institution to export attendance reports from Lernova.</p></div><span className="rs-switch"><input name="allow_teacher_exports" type="checkbox" defaultChecked={data.settings.allow_teacher_exports !== false} disabled={busy}/><i/></span></label> : <div className="rs-setting-row"><div><h3>Attendance exports</h3><p>{data.settings.allow_teacher_exports === false ? 'Your institution has disabled teacher report exports.' : 'Standard exports follow your workspace permissions.'}</p></div><span className="rs-policy-state">{data.settings.allow_teacher_exports === false ? 'Restricted' : 'Available'}</span></div>}<div className="rs-info"><ShieldCheck size={17}/><p>Attendance and absence review permissions are checked by the server. These preferences do not grant wider access.</p></div></Panel></div>}
    {tab === 'notifications' && <div className="rs-grid"><Panel title="Contact preferences" description="Choose the contact address and timezone saved for your workspace."><label className="ws-field"><span>Notification email</span><div className="rs-icon-input"><Mail size={15}/><input name="notification_email" type="email" defaultValue={asText(data.settings.notification_email, data.user.email)} maxLength={254} disabled={busy || !editable}/></div><small>Preferred address for institution or account communications.</small></label><label className="ws-field"><span>Timezone</span><select name="timezone" defaultValue={asText(data.settings.timezone, 'Asia/Kolkata')} disabled={busy || !editable}>{[['Asia/Kolkata', 'India Standard Time (Asia/Kolkata)'], ['UTC', 'UTC'], ['Europe/London', 'United Kingdom (Europe/London)'], ['America/New_York', 'Eastern Time (America/New_York)'], ['Asia/Dubai', 'United Arab Emirates (Asia/Dubai)'], ['Asia/Singapore', 'Singapore (Asia/Singapore)']].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label></Panel><Panel title="Account email"><div className="rs-info"><Mail size={18}/><p>Verification and password reset codes are sent to <strong>{data.user.email}</strong>, the email used for your verified account.</p></div><p className="rs-help rs-spacing">Notification preferences are saved to your workspace. Email delivery depends on the configured email service.</p>{!editable && <p className="rs-help rs-spacing">Contact your institution owner to change institution communication preferences.</p>}</Panel></div>}
    {tab === 'branding' && <div className="rs-branding-grid"><Panel title="Brand settings" description="Customise exported reports with your institution’s name and report text."><label className="ws-field"><span>Institution logo</span><div className="rs-logo-box"><Image src="/logo.png" alt="Lernova logo" width={42} height={42}/><div><strong>{asText(data.institution?.name, 'Lernova Attendsheets')}</strong><small>Existing project logo</small></div></div></label><label className="ws-field"><span>Report title</span><input value={pdfTitle} onChange={e => setPdfTitle(e.target.value)} maxLength={120} required disabled={busy}/></label><label className="ws-field"><span>Report footer <small>(optional)</small></span><textarea value={pdfFooter} onChange={e => setPdfFooter(e.target.value)} maxLength={300} rows={3} disabled={busy}/><small>For example, an institution contact address or report note.</small></label><div className="rs-brand-elements"><h3>Preview elements</h3>{['Institution name and logo', 'Your report title', 'Report generated date', 'Attendance records from your selected report', 'Your footer text'].map(label => <span key={label}><Check size={13}/>{label}</span>)}</div><button className="ov-pill-btn is-primary rs-save-branding" type="submit" disabled={busy}><Save size={14}/>{busy ? 'Saving…' : 'Save branding'}</button></Panel><section className="rs-preview-panel"><h2>Live report preview</h2><div className="rs-paper"><div className="rs-paper-header"><Image src="/logo.png" alt="" width={38} height={38}/><strong>{asText(data.institution?.name, 'Lernova Attendsheets')}</strong><div className="rs-paper-accent"/></div><h3>{pdfTitle.trim() || 'Attendance Report'}</h3><p className="rs-paper-subtitle">Generated {new Date().toLocaleDateString('en-GB')}</p><div className="rs-paper-metrics"><div><strong>{data.classes.length}</strong><span>Classes</span></div><div><strong>{workspaceStudentCount(data)}</strong><span>Students in workspace</span></div><div><strong>{data.departments.length}</strong><span>{root.label}</span></div></div><h4>Attendance summary</h4><table><thead><tr><th>Class</th><th>Students</th><th>{root.singular}</th></tr></thead><tbody>{data.classes.slice(0, 6).map(item => <tr key={String(item.id)}><td>{asText(item.name)}</td><td>{Array.isArray(item.students) ? item.students.length : 0}</td><td>{asText(data.departments.find(department => department.id === item.department_id)?.name, 'Unassigned')}</td></tr>)}</tbody></table>{!data.classes.length && <div className="rs-preview-empty">Your real class records will appear in exported reports.</div>}<footer><span>Generated with Lernova Attendsheets</span><p>{pdfFooter || asText(data.institution?.name, 'Lernova Attendsheets')}</p></footer></div><p className="rs-preview-caption">Layout preview. Export a generated report from Reports to include its attendance records.</p><button type="button" className="ov-pill-btn rs-preview-export" onClick={previewPdf} disabled={exporting}><FileDown size={14}/>{exporting ? 'Exporting…' : 'Export layout preview'}</button></section></div>}
    {editable && tab !== 'branding' && <div className="rs-actions"><button className="ov-pill-btn is-primary" type="submit" disabled={busy}><Save size={14}/>{busy ? 'Saving changes…' : 'Save changes'}</button></div>}
  </form>;
}

export function WorkspaceSettings({ data, token, onSaved, securityContent, onEditProfile, onLogout }: SettingsProps) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState('');
  const owner = data.user.role === 'owner';
  const premium = owner && data.plan.limits?.custom_pdf_branding === true;
  const tabs = settingsTabsFor(data.user.role, premium);
  const activeTab = resolveSettingsTab(params.get('tab'), tabs);
  function chooseTab(tab: SettingsTab) {
    const query = new URLSearchParams(params.toString());
    query.set('tab', tab);
    router.replace(`${pathname}?${query}`, { scroll: false });
  }
  async function signOut() {
    if (signingOut) return;
    setSigningOut(true); setSignOutError('');
    try { await onLogout(); }
    catch (error) { setSignOutError(error instanceof Error ? error.message : 'Unable to sign out. Please try again.'); }
    finally { setSigningOut(false); }
  }
  return <div className="reference-settings">
    {activeTab === 'branding' && <div className="rs-premium-heading"><h2>Report Branding (Premium)</h2><span><Crown size={12}/>Premium plan</span><p>Customise exported PDF reports with your institution’s branding.</p></div>}
    <div className="rs-tabs" role="tablist" aria-label="Settings sections">{tabs.map((item, index) => <button type="button" id={`settings-tab-${item.id}`} key={item.id} role="tab" tabIndex={activeTab === item.id ? 0 : -1} aria-selected={activeTab === item.id} aria-controls={`settings-${item.id}`} onClick={() => chooseTab(item.id)} onKeyDown={event => {
      let next = index;
      if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
      else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = tabs.length - 1;
      else return;
      event.preventDefault(); chooseTab(tabs[next].id);
      event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
    }}>{item.label}</button>)}</div>
    <div id={`settings-${activeTab}`} role="tabpanel" aria-labelledby={`settings-tab-${activeTab}`}>
      {activeTab === 'account' ? <div className="rs-grid"><Panel title="Account information"><AccountInformation data={data} onEditProfile={onEditProfile}/><p className="rs-help rs-spacing"><Link href="/privacy/requests" className="ws-small-link">Privacy requests and grievances</Link>{data.user.role === 'super_admin' && <> · <Link href="/privacy/review" className="ws-small-link">Review privacy and guardian requests</Link></>}</p><div className="rs-account-actions"><button type="button" className="ov-pill-btn" disabled={signingOut} onClick={() => void signOut()}><LogOut size={14}/>{signingOut ? 'Signing out…' : 'Sign out'}</button>{signOutError && <p className="ws-notice error" role="alert">{signOutError}</p>}</div><AccountDeletion/></Panel><AccessDetails data={data}/></div>
      : activeTab === 'security' ? <div className="rs-grid"><Panel title="Change password" description="We’ll send a verification code to your account email.">{securityContent}</Panel><Panel title="Account protection"><div className="rs-protection-icon"><ShieldCheck size={25}/></div><h3 className="rs-protection-title">Keep your account secure</h3><p className="rs-help">Use a unique password and keep verification codes private. Changing your password signs out existing sessions.</p>{data.user.role === 'student' && <div className="rs-info rs-spacing"><LockKeyhole size={16}/><p>Manage your trusted devices from the Devices tab.</p></div>}</Panel></div>
      : activeTab === 'billing' ? <WorkspaceBilling data={data}/>
      : <SettingsForm key={`${activeTab}-${JSON.stringify(data.settings)}`} tab={activeTab} data={data} token={token} onSaved={onSaved}/>}
    </div>
  </div>;
}

export default WorkspaceSettings;
