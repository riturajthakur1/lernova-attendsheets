"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertTriangle, ArrowRight, BookOpen, CalendarDays, CheckCircle2, ClipboardList, Crown, FileText, QrCode, Smartphone, Upload, Users } from "lucide-react";
import type { WorkspaceData, WorkspaceRecord as Row } from "@/types/workspace";

import { rootLevel } from "@/lib/institution-structure";
import { rosterStudentEntries, workspaceStudentCount } from '@/lib/student-identity';
import { dateInPeriod, defaultWorkspacePeriod, rangeForPeriod, type WorkspaceDateRange } from "@/lib/workspace-period";

export const rowList = (value: unknown): Row[] => Array.isArray(value) ? value.filter(item => item && typeof item === "object") : [];
export function attendanceMarks(value: unknown): { status: string; count: number }[] {
  if (typeof value === "string") return ["P", "A", "L"].includes(value) ? [{ status: value, count: 1 }] : [];
  if (!value || typeof value !== "object") return [];
  const record = value as Row;
  if (Array.isArray(record.sessions)) return record.sessions.flatMap(attendanceMarks);
  const status = String(record.status || "");
  return ["P", "A", "L"].includes(status) ? [{ status, count: typeof record.count === "number" && record.count > 0 && record.count <= 10000 ? record.count : 1 }] : [];
}
export function classAttendance(classes: Row[], start = "", end = "9999") {
  const counts = { P: 0, A: 0, L: 0 };
  const dates = new Map<string, { present: number; total: number }>();
  for (const cls of classes) for (const student of rowList(cls.students)) {
    for (const [date, value] of Object.entries((student.attendance || {}) as Record<string, unknown>)) {
      if (date < start || date > end) continue;
      for (const mark of attendanceMarks(value)) {
        counts[mark.status as keyof typeof counts] += mark.count;
        const day = dates.get(date) || { present: 0, total: 0 };
        day.total += mark.count;
        if (mark.status !== "A") day.present += mark.count;
        dates.set(date, day);
      }
    }
  }
  const total = counts.P + counts.A + counts.L;
  return { ...counts, total, rate: total ? (counts.P + counts.L) * 100 / total : null,
    dates: [...dates].sort(([a], [b]) => a.localeCompare(b)).map(([date, day]) => ({ date, rate: day.present * 100 / day.total, present: day.present, total: day.total })) };
}

function Trend({ classes, start, end }: { classes: Row[]; start: string; end: string }) {
  const [range, setRange] = useState("8");
  const all = classAttendance(classes, start, end).dates;
  const points = range === "all" ? all : all.slice(-Number(range));
  const plotted = points.map((point, index) => `${48 + index * (480 / Math.max(points.length - 1, 1))},${204 - point.rate * 1.7}`).join(" ");
  return <section className="ws-card ref-chart-card"><div className="ref-card-title"><h2>Attendance trend</h2><select aria-label="Attendance trend period" value={range} onChange={e => setRange(e.target.value)}><option value="8">Last 8 recorded days</option><option value="30">Last 30 recorded days</option><option value="all">Entire selected period</option></select></div>{!points.length ? <div className="ref-chart-empty"><ActivityGraph/><strong>Your attendance trend starts here</strong><p>Record attendance to see changes over time.</p></div> : <svg className="ref-trend" viewBox="0 0 570 244" role="img" aria-label={`Attendance across ${points.length} recorded dates`}><defs><linearGradient id="overview-attendance-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#00aa87" stopOpacity=".2"/><stop offset="100%" stopColor="#00aa87" stopOpacity=".02"/></linearGradient></defs>{[0,25,50,75,100].map(n => <g key={n}><line x1="48" x2="530" y1={204-n*1.7} y2={204-n*1.7} stroke="#e8edf0"/><text x="35" y={208-n*1.7} textAnchor="end">{n}%</text></g>)}<polygon points={`48,204 ${plotted} ${48 + (points.length-1)*(480/Math.max(points.length-1,1))},204`} fill="url(#overview-attendance-area)"/><polyline points={plotted} fill="none" stroke="#009f7f" strokeWidth="2.4"/>{points.map((p,i) => <g key={p.date}><circle cx={48+i*(480/Math.max(points.length-1,1))} cy={204-p.rate*1.7} r="3.4" fill="#fff" stroke="#009f7f" strokeWidth="2"/>{(points.length<=8||i===0||i===points.length-1)&&<text x={48+i*(480/Math.max(points.length-1,1))} y="228" textAnchor="middle">{new Date(p.date+'T12:00:00').toLocaleDateString('en',{day:'numeric',month:'short'})}</text>}</g>)}</svg>}</section>;
}
function ActivityGraph(){return <svg width="100" height="48" viewBox="0 0 100 48" fill="none" aria-hidden="true"><path d="M1 40H99M8 7V40M10 33L30 29L48 19L68 23L89 7" stroke="#bfddd4" strokeWidth="2"/><path d="M10 33L30 29L48 19L68 23L89 7" stroke="#009f7f" strokeWidth="2"/></svg>}

export function overviewSessions(classes: Row[], period: WorkspaceDateRange): (Row & {class: Row})[] {
  return classes.flatMap(cls => rowList(cls.sessions).filter(session => dateInPeriod(session.date, period)).map((session): Row & {class: Row} => ({ ...session, class: cls })))
    .sort((a, b) => `${String(a.date)}|${String(a.startTime || '')}`.localeCompare(`${String(b.date)}|${String(b.startTime || '')}`));
}

export default function WorkspaceOverview({ data, period = rangeForPeriod(defaultWorkspacePeriod()), onClassOpen }: { data: WorkspaceData; period?: WorkspaceDateRange; year?: number; onClassOpen: (row: Row) => void }) {
  const role = data.user.role;
  const teacher = role === "teacher"; const root = rootLevel(data);
  const importClass = !data.user.institution_id && data.classes.find(cls =>
    !cls.institution_id && ['manual_entry', 'import_data'].includes(String(cls.enrollment_mode || 'manual_entry')));
  const base = role === "owner" ? "/admin" : role === "hod" ? "/hod" : "/dashboard";
  const start = period.start_date, end = period.end_date || "9999";
  const attendance = classAttendance(data.classes, start, end);
  const roster = rosterStudentEntries(data.classes, data.students, data.student_identity_keys);
  const students = workspaceStudentCount(data);
  const threshold = typeof data.settings.attendance_threshold === "number" ? data.settings.attendance_threshold : 75;
  const atRisk = new Set(roster.filter(({cls, student}) => { const rate = classAttendance([{ students: [student] }], start, end).rate; const limit = Number((cls.thresholds as Row | undefined)?.atRisk ?? threshold); return rate != null && rate < limit; }).map(entry => entry.key)).size;
  const metrics: {label:string;value:string|number;icon:typeof Users;color:string;note?:string}[] = teacher
    ? [{label:"Classes",value:data.classes.length,icon:CalendarDays,color:"mint",note:"Active in this workspace"},{label:"Students",value:students,icon:Users,color:"blue",note:"Across all classes"},{label:"Overall attendance",value:attendance.rate==null?"—":`${attendance.rate.toFixed(1)}%`,icon:CheckCircle2,color:"mint",note:period.label},{label:"At risk",value:atRisk,icon:AlertTriangle,color:"amber",note:"Students below a class requirement"}]
    : [{label:"Teachers",value:data.teachers.length,icon:Users,color:"blue"},{label:"Students",value:students,icon:Users,color:"mint"},{label:"Classes",value:data.classes.length,icon:CalendarDays,color:"violet"},{label:"Overall attendance",value:attendance.rate==null?"—":`${attendance.rate.toFixed(1)}%`,icon:ClipboardList,color:"mint",note:period.label}];
  const pending = data.absences.filter(row => ["submitted","clarification_requested","pending"].includes(String(row.status))).length;
  const devices = data.devices.filter(row => row.status === "pending").length;
  const allSessions = overviewSessions(data.classes, period);
  const sessions = allSessions.slice(0, 8);
  const oneDay = Boolean(period.start_date && period.start_date === period.end_date);
  const sessionCaption = `${period.label}${allSessions.length > sessions.length ? ` · Showing ${sessions.length} of ${allSessions.length} sessions` : ''}`;
  return <div className="ref-overview">
    <div className="ref-metrics">{metrics.map(metric => <div className="ws-card ref-metric" key={metric.label}><span className={`ref-metric-icon ${metric.color}`}><metric.icon size={25}/></span><div><strong>{metric.value}</strong><span>{metric.label}</span>{metric.note&&<small>{metric.note}</small>}</div></div>)}</div>
    <div className="ref-overview-grid">
      {teacher ? <WeeklyTrend classes={data.classes} start={start} end={end}/> : <Trend classes={data.classes} start={start} end={end}/>}
      {teacher ? <section className="ws-card ref-schedule"><div className="ref-card-title"><div><h2>{oneDay ? "Day’s schedule" : "Sessions in this period"}</h2><p>{sessionCaption}</p></div><Link href={`${base}/classes`}>View all <ArrowRight size={13}/></Link></div>{sessions.length ? sessions.map((s,i)=><div className="ref-schedule-row" key={`${String(s.class.id)}|${String(s.id ?? i)}`}><span>{!oneDay&&<small>{new Date(String(s.date)+'T12:00:00').toLocaleDateString('en',{day:'numeric',month:'short',year:'numeric'})}<br/></small>}{String(s.startTime||'—')} – {String(s.endTime||'—')}</span><div><strong>{String((s.class as Row).name)}</strong><small>{String(s.sessionName||'Attendance session')}</small></div><Link className="ws-button primary" href={`/dashboard?class=${encodeURIComponent(String((s.class as Row).id))}`}>Mark attendance</Link></div>) : <div className="ref-chart-empty"><CalendarDays size={34}/><strong>No sessions in the selected period</strong><p>Sessions you create in your classes appear here.</p><Link className="ws-button" href="/dashboard">Open attendance classroom</Link></div>}</section> : <section className="ws-card ref-departments"><div className="ref-card-title"><div><h2>Attendance by {root.singular.toLowerCase()}</h2><p>{period.label}</p></div></div>{data.departments.length ? <div className="ref-dept-bars">{data.departments.map((dep,i)=>{const marks=classAttendance(data.classes.filter(cls=>cls.department_id===dep.id),start,end);return <div className="ref-dept-bar" key={String(dep.id)}><span>{String(dep.name)}</span><div><i style={{width:`${marks.rate||0}%`,background:['#14ac8b','#41afd0','#eea136','#4a98e0','#a071ec'][i%5]}}/></div><strong>{marks.rate==null?'—':`${marks.rate.toFixed(1)}%`}</strong></div>})}</div> : <div className="ref-chart-empty"><BookOpen size={34}/><strong>Your {root.label.toLowerCase()} will appear here</strong><p>Create your institution structure and assign classes to batches to compare attendance.</p><Link className="ws-button" href={`${base}/departments`}>Manage structure &amp; batches</Link></div>}</section>}
      {!teacher&&<section className="ws-card"><div className="ref-card-title"><h2>Pending actions</h2></div><div className="ref-pending"><Link href={`${base}/absences`}><span className="ref-metric-icon amber"><FileText size={24}/></span><strong>{pending}</strong><span>Absence reasons</span><small>View explanations <Chevron/></small></Link><Link href={`${base}/devices`}><span className="ref-metric-icon violet"><Smartphone size={24}/></span><strong>{devices}</strong><span>Device requests</span><small>Pending approval <Chevron/></small></Link></div></section>}
      {!teacher&&<section className="ws-card"><div className="ref-card-title"><div><h2>Class sessions</h2><p>{sessionCaption}</p></div><Link href={`${base}/classes`}>View all</Link></div>{sessions.length ? <div className="ws-table-wrap"><table className="ws-table"><thead><tr>{!oneDay&&<th>Date</th>}<th>Time</th><th>Class</th><th>Teacher</th></tr></thead><tbody>{sessions.map((s,i)=><tr key={`${String(s.class.id)}|${String(s.id ?? i)}`}>{!oneDay&&<td>{new Date(String(s.date)+'T12:00:00').toLocaleDateString('en',{day:'numeric',month:'short',year:'numeric'})}</td>}<td>{String(s.startTime||'—')}</td><td><button className="ws-small-link" onClick={()=>onClassOpen(s.class as Row)}>{String((s.class as Row).name)}</button></td><td>{String((s.class as Row).teacher_name||'—')}</td></tr>)}</tbody></table></div> : <div className="ref-quiet-empty"><CalendarDays size={26}/><span>No recorded sessions in this period</span><small>Your teachers&apos; saved sessions appear here.</small></div>}</section>}
    </div>
    {teacher&&<section className="ws-card ref-quick-actions"><div className="ref-card-title"><h2>Quick actions</h2></div><div><Link href="/dashboard"><span><Users size={24}/></span><div><strong>Mark attendance</strong><small>Choose a class and mark now</small></div></Link><Link href="/dashboard?intent=qr"><span><QrCode size={24}/></span><div><strong>Start QR</strong><small>Show a QR code for this class</small></div></Link>{importClass && <Link href={`/dashboard?class=${encodeURIComponent(String(importClass.id))}&intent=import`}><span><Upload size={24}/></span><div><strong>Import roster</strong><small>Add students via CSV or Excel</small></div></Link>}</div></section>}
  </div>;
}
function Chevron(){return <ArrowRight size={13}/>}

export function TeacherPlanBadge({ data }: { data: WorkspaceData }) {return <div className="ref-plan-badge"><span><Crown size={22}/>{data.plan.name||'Free plan'}</span><small>{data.plan.limits?.max_classes==null?'Unlimited classes':`${data.classes.length} / ${data.plan.limits.max_classes} classes used`} · {data.plan.limits?.max_students_per_class==null?'Unlimited students':`${data.plan.limits?.max_students_per_class} students per class`}</small></div>}

function WeeklyTrend({ classes, start, end }: { classes: Row[]; start: string; end: string }) {
  const [range, setRange] = useState('4');
  const weeks = new Map<string, {present:number;total:number}>();
  for (const day of classAttendance(classes,start,end).dates) {
    const date = new Date(day.date + 'T12:00:00');
    date.setDate(date.getDate()-((date.getDay()+6)%7));
    const key=date.toISOString().slice(0,10);const week=weeks.get(key)||{present:0,total:0};
    week.present+=day.present;week.total+=day.total;weeks.set(key,week);
  }
  const allWeeks=[...weeks].sort(([a],[b])=>a.localeCompare(b));
  const values=range==='all'?allWeeks:allWeeks.slice(-Number(range));
  const width=480/Math.max(values.length,1);
  return <section className="ws-card ref-chart-card"><div className="ref-card-title"><h2>Attendance trend</h2><select aria-label="Attendance trend period" value={range} onChange={e=>setRange(e.target.value)}><option value="4">Last 4 recorded weeks</option><option value="8">Last 8 recorded weeks</option><option value="all">Entire selected period</option></select></div>{values.length?<svg className="ref-trend" viewBox="0 0 570 244" role="img" aria-label="Weekly attendance percentage"><defs><linearGradient id="weekly-attendance-bar" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#92e2d2"/><stop offset="100%" stopColor="#71cfc4"/></linearGradient></defs>{[0,25,50,75,100].map(n=><g key={n}><line x1="48" x2="530" y1={204-n*1.6} y2={204-n*1.6} stroke="#e8edf0"/><text x="35" y={208-n*1.6} textAnchor="end">{n}%</text></g>)}{values.map(([date,week],i)=>{const rate=week.present*100/week.total;const x=48+i*width+width*.22;return <g key={date}><rect x={x} y={204-rate*1.6} width={width*.56} height={rate*1.6} rx="3" fill="url(#weekly-attendance-bar)"/><text x={x+width*.28} y={195-rate*1.6} textAnchor="middle" style={{fill:'#34485a',fontWeight:600}}>{Number(rate.toFixed(1))}%</text><text x={x+width*.28} y="225" textAnchor="middle">{new Date(date+'T12:00:00').toLocaleDateString('en',{day:'numeric',month:'short'})}</text></g>})}</svg>:<div className="ref-chart-empty"><ActivityGraph/><strong>Your attendance trend starts here</strong><p>Record attendance to see your weekly averages.</p></div>}</section>;
}
