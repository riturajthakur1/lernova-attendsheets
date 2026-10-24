"use client";
import { useEffect, useRef, useState } from "react";
import { AlertCircle, BookOpen, CalendarDays, CheckCircle2, Laptop, LoaderCircle, Mail, Monitor, Pencil, RefreshCw, ShieldCheck, Smartphone, Trash2, Users, X } from "lucide-react";
import { rootLevel } from "@/lib/institution-structure";
import type { WorkspaceData, WorkspaceRecord as Row } from "@/types/workspace";
import { classAttendance, rowList } from "./WorkspaceOverview";
import { workspaceApi } from "@/lib/workspace-api";
import "./PersonProfile.css";

interface PersonProfileProps { person: Row; data: WorkspaceData; edit: () => void; openClass: (row: Row) => void; token: string | null; onSaved?: () => void }
const textValue = (value: unknown, fallback = "—") => typeof value === "string" || typeof value === "number" ? String(value) || fallback : fallback;
const objectValue = (value: unknown): Row => value && typeof value === "object" && !Array.isArray(value) ? value as Row : {};
const profileDate = (value: unknown, includeTime = false) => {
  const text = textValue(value, "");
  if (!text) return "Not recorded";
  const date = new Date(text.length === 10 ? `${text}T12:00:00` : text);
  return Number.isNaN(date.getTime()) ? "Not recorded" : date.toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", ...(includeTime ? { hour: "numeric", minute: "2-digit" } as const : {}) });
};
const statusName = (value: unknown) => textValue(value, "pending").replaceAll("_", " ");

function StudentProfile({ person, data, edit, openClass, token, onSaved }: PersonProfileProps) {
  const [tab, setTab] = useState("Overview");
  const profile = Object.fromEntries(Object.entries(objectValue(person.profile)).filter(([key]) => data.user.institution_id || !['department', 'batch', 'batch_id', 'semester', 'year', 'section'].includes(key)));
  const root = rootLevel(data);
  const department = data.departments.find(row => String(row.id) === String(person.department_id));
  const email = textValue(person.email, "").toLowerCase();
  const matchesStudent = (row: Row) => (email && textValue(row.email, "").toLowerCase() === email) || (row.student_id && String(row.student_id) === String(person.id));
  const classes = data.classes.filter(cls => rowList(cls.students).some(matchesStudent));
  const attendanceClasses: Row[] = classes.map(cls => ({ ...cls, students: rowList(cls.students).filter(matchesStudent) }));
  const attendance = classAttendance(attendanceClasses);
  const absences = data.absences.filter(row => String(row.student_id) === String(person.id)).sort((a, b) => textValue(b.date, "").localeCompare(textValue(a.date, "")));
  const firstRosterRow = attendanceClasses.flatMap(cls => rowList(cls.students))[0];
  const roll = profile.roll_number || profile.admission_number || firstRosterRow?.rollNo;
  const joined = profileDate(person.created_at);
  const name = textValue(person.name, "Student");
  const tabs = ["Overview", "Enrolled classes", "Attendance", "Absence reasons", "Devices", "Personal details"];
  const facts = [["Roll number", roll], ...(data.user.institution_id ? [["Year", profile.year], ["Semester", profile.semester], [root.singular, department?.name || profile.department]] : []), ["Join date", joined]];
  const classTable = <section className="owner-student-panel"><header><h3>Enrolled classes ({classes.length})</h3></header><div className="owner-student-table-scroll"><table className="owner-student-table"><thead><tr><th>#</th><th>Class name</th><th>Class code</th><th>Attendance rate</th><th><span className="owner-student-sr-only">Open class</span></th></tr></thead><tbody>{attendanceClasses.map((cls, index) => { const rate = classAttendance([cls]).rate; return <tr key={String(cls.id)}><td>{index + 1}</td><td><button className="owner-student-class-link" onClick={() => openClass(cls)}>{textValue(cls.name)}</button></td><td className="owner-student-class-code">{textValue(cls.subject_code || cls.code)}</td><td><span className={`owner-student-rate ${rate !== null && rate < (Number(data.settings.attendance_threshold) || 75) ? "warning" : ""}`}>{rate === null ? "—" : `${Number(rate.toFixed(1))}%`}</span></td><td><button className="owner-student-icon-action" onClick={() => openClass(cls)} aria-label={`View ${textValue(cls.name)} attendance`}><BookOpen size={15} /></button></td></tr>; })}</tbody></table>{!classes.length && <div className="owner-student-empty"><BookOpen size={27} /><strong>No enrolled classes</strong><p>Classes will appear when this student joins or is enrolled.</p></div>}</div></section>;
  const timeline = <section className="owner-student-panel"><header><h3>Absence reason timeline</h3><span>{absences.length} {absences.length === 1 ? "record" : "records"}</span></header>{absences.length ? <ol className="owner-student-timeline">{absences.map(absence => <li key={String(absence.id)} className={`status-${textValue(absence.status)}`}><time>{profileDate(absence.date)}</time><i aria-hidden="true" /><div><strong>{statusName(absence.status)}</strong><small>{textValue(absence.class_name, "Class")} · {textValue(absence.session_name, "Daily attendance")}</small><p>{textValue(absence.reason, "Reason not submitted yet.")}</p>{absence.review_note ? <details><summary>Review note</summary><p>{textValue(absence.review_note)}</p></details> : null}</div></li>)}</ol> : <div className="owner-student-empty"><CheckCircle2 size={27} /><strong>No absence reasons</strong><p>This student has no absence explanations recorded in your workspace.</p></div>}</section>;
  const devices = <StudentTrustedDevices person={person} token={token} onSaved={onSaved} />;
  return <div className="owner-student-profile">
    <section className="owner-student-summary"><header><span className="owner-student-avatar">{name.split(" ").filter(Boolean).slice(0, 2).map(part => part[0]).join("")}</span><div><h2>{name}<span className={`owner-student-status ${person.status === "suspended" ? "suspended" : ""}`}>{person.status === "suspended" ? "Suspended" : "Active student"}</span></h2><p>{[roll, profile.year ? `Year ${textValue(profile.year)}` : null, profile.semester ? `Semester ${textValue(profile.semester)}` : null, profile.course].filter(Boolean).map(value => textValue(value)).join("  |  ") || "Student"}</p><p>{root.singular}: {textValue(department?.name || profile.department, "Unassigned")}</p><div><a href={`mailto:${textValue(person.email, "")}`}><Mail size={13} />{textValue(person.email)}</a><span><CalendarDays size={13} />Joined {joined}</span></div></div><button className="owner-student-button primary" onClick={edit}><Pencil size={13} />Edit profile</button></header><dl className="owner-student-facts">{facts.map(([label, value]) => <div key={String(label)}><dt>{String(label)}</dt><dd>{textValue(value)}</dd></div>)}</dl></section>
    <div className="owner-student-tabs" role="tablist" aria-label="Student profile sections">{tabs.map(item => <button role="tab" aria-selected={tab === item} key={item} onClick={() => setTab(item)}>{item}</button>)}</div>
    {tab === "Overview" && <><div className="owner-student-overview-grid">{classTable}{timeline}</div>{devices}</>}
    {tab === "Enrolled classes" && classTable}
    {tab === "Absence reasons" && timeline}
    {tab === "Devices" && devices}
    {tab === "Attendance" && <><div className="owner-student-attendance-summary">{[["Present", attendance.P], ["Absent", attendance.A], ["Late", attendance.L], ["Attendance", attendance.rate === null ? "—" : `${Number(attendance.rate.toFixed(1))}%`]].map(([label, value]) => <div key={label}><strong>{value}</strong><span>{label}</span></div>)}</div><section className="owner-student-panel"><header><h3>Recorded attendance</h3><span>Last {Math.min(31, attendance.dates.length)} recorded days</span></header>{attendance.dates.length ? <div className="owner-student-attendance-bars">{attendance.dates.slice(-31).map(day => <div key={day.date} title={`${profileDate(day.date)}: ${Number(day.rate.toFixed(1))}%`}><i style={{ height: `${day.rate}%` }} /><small>{Number(day.date.slice(-2))}</small></div>)}</div> : <div className="owner-student-empty"><CalendarDays size={27} /><strong>No attendance recorded</strong><p>The student’s own attendance will appear after it is recorded.</p></div>}</section>{classTable}</>}
    {tab === "Personal details" && <section className="owner-student-panel"><header><h3>Personal details</h3><button className="owner-student-button" onClick={edit}><Pencil size={13} />Edit details</button></header><dl className="owner-student-personal">{Object.entries({ Name: person.name, Email: person.email, Role: person.role, ...(data.user.institution_id ? { [root.singular]: department?.name } : {}), ...profile }).map(([key, value]) => <div key={key}><dt>{key.replaceAll("_", " ")}</dt><dd>{textValue(value)}</dd></div>)}</dl></section>}
  </div>;
}

function StudentTrustedDevices({ person, token, onSaved }: Pick<PersonProfileProps, "person" | "token" | "onSaved">) {
  const [devices, setDevices] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [version, setVersion] = useState(0);
  const [selected, setSelected] = useState<Row | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    workspaceApi<{ devices: Row[] }>(`/enterprise/people/${encodeURIComponent(String(person.id))}/devices`, token, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]) })
      .then(result => { if (!controller.signal.aborted) setDevices(rowList(result.devices)); })
      .catch(failure => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Unable to load trusted devices."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [person.id, token, version]);
  const nameOf = (device: Row) => { const info = objectValue(device.device_info); return textValue(info.name || device.name || info.device || device.device, "Registered device"); };
  return <section className="owner-student-panel"><header><h3>Trusted devices {loading || error ? "" : `(${devices.length})`}</h3><button className="owner-student-button" disabled={loading} onClick={() => { setError(""); setLoading(true); setVersion(value => value + 1); }}><RefreshCw size={13} className={loading ? "owner-student-spin" : ""} />Refresh</button></header>{notice && <div className="owner-student-notice"><ShieldCheck size={16} />{notice}</div>}{error && <div className="owner-student-notice error"><AlertCircle size={16} />{error}</div>}{loading ? <div className="owner-student-empty" role="status"><LoaderCircle className="owner-student-spin" size={24} /><span>Loading trusted devices…</span></div> : <div className="owner-student-table-scroll"><table className="owner-student-table devices"><thead><tr><th>Device name</th><th>Type</th><th>Last used</th><th>Added on</th><th>Actions</th></tr></thead><tbody>{devices.map(device => { const info = objectValue(device.device_info); const type = textValue(info.os || device.os || info.device || device.device); const mobile = /android|ios|iphone|ipad|phone/i.test(type); return <tr key={textValue(device.id || device.device_id)}><td><span className="owner-student-device-name">{mobile ? <Smartphone size={16} /> : <Laptop size={17} />}{nameOf(device)}</span></td><td>{type}</td><td>{profileDate(device.last_seen || device.last_used_at || device.last_used, true)}</td><td>{profileDate(device.added_at || device.first_seen)}</td><td><button className="owner-student-icon-action danger" onClick={() => setSelected(device)} aria-label={`Remove ${nameOf(device)} trusted access`}><Trash2 size={14} /></button></td></tr>; })}</tbody></table>{!devices.length && !error && <div className="owner-student-empty"><Monitor size={27} /><strong>No trusted devices</strong><p>Device access is registered through sign-in and the teacher or department approval workflow.</p></div>}</div>}{selected && <RemoveStudentDevice person={person} device={selected} deviceName={nameOf(selected)} token={token} close={() => setSelected(null)} removed={() => { setDevices(current => current.filter(device => textValue(device.id || device.device_id) !== textValue(selected.id || selected.device_id))); setSelected(null); setNotice("Trusted device access removed. The student’s sessions have been revoked."); onSaved?.(); }} />}</section>;
}

function RemoveStudentDevice({ person, device, deviceName, token, close, removed }: { person: Row; device: Row; deviceName: string; token: string | null; close: () => void; removed: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { const dialog = dialogRef.current; if (dialog && !dialog.open) dialog.showModal(); return () => dialog?.close(); }, []);
  const remove = async () => {
    setBusy(true); setError("");
    try { await workspaceApi(`/enterprise/people/${encodeURIComponent(String(person.id))}/devices/${encodeURIComponent(textValue(device.id || device.device_id, ""))}`, token, { method: "DELETE" }); removed(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Unable to remove this device. Please try again."); setBusy(false); }
  };
  return <dialog ref={dialogRef} className="owner-student-remove-dialog" onCancel={event => { if (busy) event.preventDefault(); else close(); }} aria-labelledby="owner-student-remove-title"><header><h2 id="owner-student-remove-title">Remove trusted device?</h2><button className="owner-student-icon-action" onClick={close} aria-label="Close device confirmation" disabled={busy}><X size={19} /></button></header><div><span className="owner-student-removal-symbol"><ShieldCheck size={28} /></span><p>Remove <strong>{deviceName}</strong> from <strong>{textValue(person.name)}</strong>’s trusted devices?</p><p>The student will be signed out. This device will need approval before it can be used for attendance again.</p>{error && <div className="owner-student-notice error"><AlertCircle size={16} />{error}</div>}</div><footer><button className="owner-student-button" onClick={close} disabled={busy}>Cancel</button><button className="owner-student-button danger" disabled={busy} onClick={() => void remove()}>{busy ? <LoaderCircle className="owner-student-spin" size={14} /> : <Trash2 size={14} />}{busy ? "Removing…" : "Remove trusted access"}</button></footer></dialog>;
}

export default function PersonProfile({ person, data, edit, openClass, token, onSaved }: PersonProfileProps) {
  const [tab, setTab] = useState("Overview");
  const profile = (person.profile || {}) as Row;
  const root = rootLevel(data);
  const department = data.departments.find(row=>row.id===person.department_id);
  const teacher = person.role === 'teacher';
  const classes = data.classes.filter(cls=>teacher?cls.teacher_id===person.id:rowList(cls.students).some(s=>s.email===person.email));
  const attendanceClasses = teacher ? classes : classes.map(cls=>({...cls,students:rowList(cls.students).filter(row=>row.email===person.email)}));
  const summary = classAttendance(attendanceClasses);
  const name=String(person.name||'');
  const joined=person.created_at?new Date(String(person.created_at)).toLocaleDateString('en',{day:'numeric',month:'short',year:'numeric'}):'Not recorded';
  const tabs = ['Overview','Assigned classes','Attendance','Personal details'];
  if (person.role === "student") return <StudentProfile key={String(person.id)} person={person} data={data} edit={edit} openClass={openClass} token={token} onSaved={onSaved} />;
  return <div className="ref-person-profile"><header><span className="ref-profile-avatar">{name.split(' ').slice(0,2).map(p=>p[0]).join('')}</span><div><h2>{name}<span className={`ws-badge ${person.status==='suspended'?'bad':''}`}>{String(person.status||'active')}</span></h2><p>{String(profile.designation|| (teacher?'Teacher':'Student'))}{department?` · ${department.name}`:''}</p><div><span><Mail size={14}/>{String(person.email||'—')}</span><span><CalendarDays size={14}/>Joined {joined}</span></div></div><button className="ws-button" onClick={edit}><Pencil size={14}/>Edit profile</button></header><div className="ws-tabs" role="tablist">{tabs.map(item=><button role="tab" aria-selected={tab===item} key={item} onClick={()=>setTab(item)}>{item}</button>)}</div>{tab==='Overview'?<div className="ref-profile-grid"><section className="ws-card"><div className="ref-card-title"><h3>About</h3></div><dl>{[['Role',teacher?'Teacher':'Student'],...(data.user.institution_id ? [[root.singular,department?.name]] : []),['Designation',profile.designation],['Employee / roll number',profile.employee_id||profile.roll_number],['Email address',person.email],['Join date',joined]].map(([label,value])=><div key={String(label)}><dt>{String(label)}</dt><dd>{String(value||'—')}</dd></div>)}</dl></section><section className="ws-card"><div className="ref-card-title"><h3>Assigned classes ({classes.length})</h3></div><div className="ref-profile-classes">{classes.length?classes.map(cls=><div key={String(cls.id)}><BookOpen size={20}/><strong>{String(cls.name)}</strong><small>{String(cls.subject||'')}</small><span><Users size={14}/>{rowList(cls.students).length} students</span><button className="ws-button" onClick={()=>openClass(cls)}>View class</button></div>):<div className="ref-quiet-empty"><BookOpen size={26}/><span>No assigned classes yet</span></div>}</div></section><section className="ws-card ref-profile-attendance"><div className="ref-card-title"><h3>Recorded attendance</h3><strong>{summary.rate==null?'—':`${summary.rate.toFixed(1)}%`}</strong></div>{summary.dates.length?<div className="ref-mini-bars">{summary.dates.slice(-31).map(day=><div key={day.date} title={`${day.date}: ${day.rate.toFixed(1)}%`}><i style={{height:`${day.rate}%`}}/><small>{Number(day.date.slice(-2))}</small></div>)}</div>:<div className="ref-quiet-empty"><CalendarDays size={26}/><span>No recorded attendance yet</span></div>}</section></div>:tab==='Assigned classes'?<div className="ref-profile-class-list">{classes.length?classes.map(cls=><button className="ws-card" key={String(cls.id)} onClick={()=>openClass(cls)}><BookOpen size={24}/><strong>{String(cls.name)}</strong><span>{rowList(cls.students).length} students · View attendance</span></button>):<div className="ref-quiet-empty">No assigned classes yet.</div>}</div>:tab==='Attendance'?<div className="ref-profile-attendance-tab"><div className="ref-metrics">{[['Present',summary.P],['Absent',summary.A],['Late',summary.L],['Attendance',summary.rate==null?'—':`${summary.rate.toFixed(1)}%`]].map(([label,value])=><div className="ws-card ref-metric" key={label}><div><strong>{value}</strong><span>{label}</span></div></div>)}</div><p className="ws-muted">Choose an assigned class to view its attendance sheet and individual sessions.</p>{classes.map(cls=><button className="ws-button" key={String(cls.id)} onClick={()=>openClass(cls)}>{String(cls.name)}</button>)}</div>:<dl className="ws-detail-grid ref-person-details">{Object.entries({Name:person.name,Email:person.email,Role:person.role,...(data.user.institution_id ? {[root.singular]:department?.name} : {}),...profile}).map(([key,value])=><div key={key}><dt>{key.replaceAll('_',' ')}</dt><dd>{String(value||'—')}</dd></div>)}</dl>}</div>;
}
