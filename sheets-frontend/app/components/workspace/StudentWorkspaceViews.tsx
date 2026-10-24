"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import {

  ArrowRight, BookOpen, CalendarDays, Check, CheckCircle2, ChevronLeft,

  ChevronRight, Clock3, FileText, GraduationCap, Info, Laptop, Mail,

  MapPin, Monitor, Plus, ShieldCheck, Smartphone, TriangleAlert,

  UserRound, X,

} from "lucide-react";

import type { WorkspaceData, WorkspaceRecord } from "@/types/workspace";
import { dateInPeriod, type WorkspaceDateRange } from "@/lib/workspace-period";

import "./student-workspace.css";
import "./student-class-overview.css";

type Row = WorkspaceRecord;

type Mark = {

  key: string; classId: string; className: string; date: string; sessionId: string;

  sessionName: string; status: "P" | "A" | "L"; count: number;

  method: string; markedAt: string; time: string;

};

type Counts = { present: number; absent: number; late: number; total: number; percent: number | null };

type Scheduled = { key: string; classId: string; className: string; name: string; date: string; start: string; end: string; room: string; teacher: string };

export const STUDENT_VISUAL_SECTIONS = ["overview", "classes", "attendance", "absences", "devices"];

export interface StudentWorkspaceViewsProps {

  data: WorkspaceData;

  section: string;

  period?: WorkspaceDateRange;

  onJoin: () => void;


  onExplain: (row: WorkspaceRecord) => void;

  onRequestDevice?: () => void;

  onRemoveDevice?: (row: WorkspaceRecord) => void;

  onClassOpen?: (row: WorkspaceRecord) => void;

}

const record = (value: unknown): Row => value && typeof value === "object" && !Array.isArray(value) ? value as Row : {};

const rows = (value: unknown): Row[] => Array.isArray(value) ? value.filter(item => item && typeof item === "object") as Row[] : [];

const label = (value: unknown, fallback = ""): string => typeof value === "string" || typeof value === "number" ? String(value) : fallback;

const identifier = (row: Row) => label(row.id);

const localDate = (value: Date) => `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;

const percentage = (value: number | null) => value === null ? "—" : `${Number(value.toFixed(1))}%`;

const dateLabel = (value: unknown, options?: Intl.DateTimeFormatOptions) => {

  const text = label(value);

  if (!text) return "Not recorded";

  const parsed = new Date(text.length === 10 ? `${text}T12:00:00` : text);

  return Number.isNaN(parsed.getTime()) ? text : parsed.toLocaleDateString("en-IN", options || { day: "numeric", month: "short", year: "numeric" });

};

const timeLabel = (value: unknown) => {

  const text = label(value);

  if (!text) return "";

  if (/^\d{2}:\d{2}/.test(text)) {

    const [hour, minute] = text.split(":").map(Number);

    return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour >= 12 ? "PM" : "AM"}`;

  }

  const parsed = new Date(text);

  return Number.isNaN(parsed.getTime()) ? text : parsed.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

};

/** The student aggregate contains only their own roster row, never classmates. */

export function studentAttendance(classes: Row[]): Mark[] {

  return classes.flatMap(cls => rows(cls.students).flatMap(student => {

    const attendance = record(student.attendance);

    return Object.entries(attendance).flatMap(([date, value]) => {

      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];

      const entry = record(value);

      const sessions = Array.isArray(entry.sessions) ? rows(entry.sessions) : [{ ...entry, id: "day", name: "Daily attendance", status: typeof value === "string" ? value : entry.status }];

      return sessions.flatMap((session, index): Mark[] => {

        const status = label(session.status).toUpperCase();

        if (status !== "P" && status !== "A" && status !== "L") return [];

        const count = Number(session.count || 1);

        const sessionId = label(session.id, String(index));

        const metadata = rows(cls.sessions).find(item => identifier(item) === sessionId) || {};

        return [{ key: `${identifier(cls)}|${date}|${sessionId}`, classId: identifier(cls), className: label(cls.name, "Class"), date,

          sessionId, sessionName: label(session.name || metadata.sessionName, "Daily attendance"), status,

          count: Number.isInteger(count) && count > 0 && count <= 10000 ? count : 1,

          method: label(session.method || session.source || entry.method || entry.source),

          markedAt: label(session.marked_at || session.markedAt || entry.marked_at || entry.markedAt),

          time: [timeLabel(metadata.startTime || session.startTime), timeLabel(metadata.endTime || session.endTime)].filter(Boolean).join(" – ") }];

      });

    });

  })).sort((a, b) => b.date.localeCompare(a.date) || a.sessionId.localeCompare(b.sessionId));

}

export function attendanceCounts(marks: Mark[]): Counts {

  const counts = { present: 0, absent: 0, late: 0, total: 0, percent: null as number | null };

  for (const mark of marks) {

    counts[mark.status === "P" ? "present" : mark.status === "A" ? "absent" : "late"] += mark.count;

    counts.total += mark.count;

  }

  counts.percent = counts.total ? (counts.present + counts.late) * 100 / counts.total : null;

  return counts;

}

function scheduledSessions(classes: Row[]): Scheduled[] {

  return classes.flatMap(cls => rows(cls.sessions).map(session => ({

    key: `${identifier(cls)}|${identifier(session)}`, classId: identifier(cls), className: label(cls.name, "Class"),

    name: label(session.sessionName || session.name, "Session"), date: label(session.date), start: label(session.startTime),

    end: label(session.endTime), room: label(session.room || cls.room), teacher: label(cls.teacher_name),

  }))).filter(session => /^\d{4}-\d{2}-\d{2}$/.test(session.date))

    .sort((a, b) => `${a.date}|${a.start}`.localeCompare(`${b.date}|${b.start}`));

}

function StudentHeading({ title, description, children }: { title: string; description: string; children?: ReactNode }) {

  return <header className="student-heading"><div><h1>{title}</h1><p>{description}</p></div>{children && <div className="student-heading-actions">{children}</div>}</header>;

}

function JoinClass({ onJoin, institution = false }: Pick<StudentWorkspaceViewsProps, "onJoin"> & { institution?: boolean }) {

  return <><button className="student-button primary" onClick={onJoin}><ArrowRight size={15} />{institution ? 'Department & batch' : 'Join class'}</button></>;

}

function Panel({ title, action, children, className = "" }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {

  return <section className={`student-panel ${className}`}>{title && <header className="student-panel-head"><h2>{title}</h2>{action}</header>}{children}</section>;

}

function NoRecords({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {

  return <div className="student-empty"><BookOpen size={30} strokeWidth={1.5} /><h3>{title}</h3><p>{children}</p>{action}</div>;

}

function Ring({ value, small = false, labelText }: { value: number | null; small?: boolean; labelText: string }) {

  const bounded = Math.min(100, Math.max(0, value ?? 0));

  return <div className={`student-ring ${small ? "small" : ""}`} role="img" aria-label={`${labelText}: ${percentage(value)}`}>

    <svg viewBox="0 0 120 120" aria-hidden="true"><circle className="student-ring-track" cx="60" cy="60" r="49" /><circle className="student-ring-value" cx="60" cy="60" r="49" pathLength="100" strokeDasharray={`${bounded} ${100 - bounded}`} /></svg>

    <strong>{percentage(value)}</strong>

  </div>;

}

function CountLegend({ counts }: { counts: Counts }) {

  return <dl className="student-count-legend"><div><dt><i className="present" />Present</dt><dd>{counts.present}</dd></div><div><dt><i className="absent" />Absent</dt><dd>{counts.absent}</dd></div>{counts.late > 0 && <div><dt><i className="late" />Late</dt><dd>{counts.late}</dd></div>}<div className="total"><dt>Total sessions</dt><dd>{counts.total}</dd></div></dl>;

}

function ClassSymbol({ index = 0 }: { index?: number }) {

  return <span className={`student-class-symbol tone-${index % 3}`}><GraduationCap size={23} strokeWidth={1.6} /></span>;

}

const classHref = (item: Row) => `/student/dashboard/classes?class=${encodeURIComponent(identifier(item))}`;
const classRequirement = (item: Row, data: WorkspaceData) => {
  const value = record(item.thresholds).atRisk ?? data.settings.attendance_threshold;
  return typeof value === "number" && value >= 0 && value <= 100 ? value : 75;
};

function ClassMetrics({ data, marks }: { data: WorkspaceData; marks: Mark[] }) {
  const counts = attendanceCounts(marks);
  const needingAttention = data.classes.filter(item => {
    const rate = attendanceCounts(marks.filter(mark => mark.classId === identifier(item))).percent;
    return rate !== null && rate < classRequirement(item, data);
  }).length;
  return <div className="student-metrics" aria-label="Attendance summary">
    {[["Attendance", percentage(counts.percent), `${counts.present + counts.late} of ${counts.total} sessions attended`],
      ["Enrolled classes", data.classes.length, "Your current course enrollments"],
      ["Needs attention", needingAttention, "Classes below their requirement"],
      ["Absent sessions", counts.absent, `${counts.late} late · included in attendance`]].map(([name, value, hint]) =>
      <div className="student-metric" key={name}><span>{name}</span><strong>{value}</strong><small>{hint}</small></div>)}
  </div>;
}

function StudentClassCard({ item, index, marks, today, period, required = 75 }: { item: Row; index: number; marks: Mark[]; today: string; period?: WorkspaceDateRange; required?: number }) {
  const counts = attendanceCounts(marks.filter(mark => mark.classId === identifier(item)));
  const risk = counts.percent !== null && counts.percent < required;
  const next = scheduledSessions([item]).find(session => period ? dateInPeriod(session.date, period) : session.date >= today);
  return <Link className={`student-course-card ${risk ? "needs-attention" : ""}`} href={classHref(item)}>
    <div className="student-course-top"><ClassSymbol index={index} /><span className={`student-course-status ${risk ? "warning" : ""}`}>{counts.percent === null ? "No records yet" : risk ? "Needs attention" : "On track"}</span><ChevronRight size={17} /></div>
    <h2>{label(item.name, "Class")}</h2><p className="student-course-teacher"><UserRound size={14} />{label(item.teacher_name, "Teacher assignment pending")}</p>
    <p className="student-course-path">{label(item.academic_path_label || item.subject, "Independent class")}</p>
    <div className="student-course-rate"><strong>{percentage(counts.percent)}</strong><span>attendance <small>{required}% required</small></span></div>
    <div className="student-course-progress" aria-hidden="true"><i style={{ width: `${counts.percent ?? 0}%` }} /><b style={{ left: `${Math.min(required, 99)}%` }} /></div>
    <dl className="student-course-counts"><div><dt>Present</dt><dd>{counts.present}</dd></div><div><dt>Late</dt><dd>{counts.late}</dd></div><div><dt>Absent</dt><dd>{counts.absent}</dd></div><div><dt>Total</dt><dd>{counts.total}</dd></div></dl>
    <div className="student-course-footer"><CalendarDays size={14} /><span>{next ? `${dateLabel(next.date, { day: "numeric", month: "short" })}${next.start ? ` · ${timeLabel(next.start)}` : " · Time not set"}` : "No scheduled sessions in this period"}</span><ArrowRight size={14} /></div>
  </Link>;
}

function Overview({ data, marks, clock, period, onJoin }: StudentWorkspaceViewsProps & { marks: Mark[]; clock: Date }) {

  const counts = attendanceCounts(marks);


  const risk = data.classes.map(cls => ({ cls, counts: attendanceCounts(marks.filter(mark => mark.classId === identifier(cls))) })).filter(item => item.counts.percent !== null && item.counts.percent < classRequirement(item.cls, data)).sort((a, b) => (a.counts.percent ?? 0) - (b.counts.percent ?? 0))[0];

  const today = localDate(clock);

  const selectedSessions = scheduledSessions(data.classes).filter(session => period ? dateInPeriod(session.date, period) : session.date === today);

  const visibleSessions = selectedSessions.slice(0, 8);

  const greeting = clock.getHours() < 12 ? "Good morning" : clock.getHours() < 18 ? "Good afternoon" : "Good evening";

  return <>

    <StudentHeading title={`${greeting}, ${data.user.name.split(" ")[0]}!`} description={`Here’s your attendance overview${data.institution?.name ? ` at ${label(data.institution.name)}` : ""}${period ? ` · ${period.label}` : ""}.`}><JoinClass onJoin={onJoin} institution={!!data.institution} /></StudentHeading>

    <ClassMetrics data={data} marks={marks} />
    <div className="student-overview-insights">
      <Panel><Trend marks={marks} period={period} /></Panel>
      <Panel title="Where to focus" className={risk ? "student-risk-panel" : "student-clear-panel"}>
        <div className="student-focus-copy">{risk ? <TriangleAlert size={24} /> : <ShieldCheck size={24} />}<h3>{risk ? `${label(risk.cls.name)} needs attention` : counts.total ? "You're on track" : "Your progress starts here"}</h3>
          <p>{risk ? `${percentage(risk.counts.percent)} attendance in this period. This class requires ${classRequirement(risk.cls, data)}%. Open the class to review your attendance and absence explanations.` : counts.total ? "Your recorded classes meet their attendance requirements in this period. Keep checking your attendance after each session." : "Attendance appears here when your teacher records it. You can already explore your enrolled classes and schedules."}</p>
          <Link className="student-button outline" href={risk ? classHref(risk.cls) : "/student/dashboard/classes"}>{risk ? "Review this class" : "Explore my classes"}<ArrowRight size={14} /></Link>
        </div>
      </Panel>
    </div>
    <Panel title={period ? "Sessions in this period" : "Today’s sessions"} action={<span className="student-caption">{period?.label || dateLabel(today, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}{selectedSessions.length > visibleSessions.length ? ` · Showing ${visibleSessions.length} of ${selectedSessions.length}` : ""}</span>}>

      {visibleSessions.length ? <div className="student-session-list">{visibleSessions.map(session => <div className="student-session-row" key={session.key}><strong className="student-session-time">{period && <small>{dateLabel(session.date)}<br /></small>}{session.start ? `${timeLabel(session.start)}${session.end ? ` – ${timeLabel(session.end)}` : ""}` : "Time not set"}</strong><div><strong>{session.className}</strong><small>{session.name}</small></div>{session.room && <span className="student-inline-meta"><MapPin size={13} />{session.room}</span>}{session.teacher && <span className="student-inline-meta"><UserRound size={13} />{session.teacher}</span>}</div>)}</div> : <div className="student-quiet-empty"><CalendarDays size={20} /><div><strong>{period ? "No sessions in the selected period" : "No sessions scheduled for today"}</strong><p>Your teacher’s scheduled sessions will appear here.</p></div></div>}

    </Panel>

    <Panel title="My enrolled classes" action={<Link className="student-text-link" href="/student/dashboard/classes">View all classes <ArrowRight size={13} /></Link>}>

      {data.classes.length ? <div className="student-enrolled-grid">{data.classes.slice(0, 6).map((cls, index) => <Link className="student-enrolled-link" href={classHref(cls)} key={identifier(cls)}><ClassSymbol index={index} /><div><strong>{label(cls.name)}</strong>{cls.teacher_name ? <small>{label(cls.teacher_name)}</small> : null}</div><strong className="student-enrolled-rate">{percentage(attendanceCounts(marks.filter(mark => mark.classId === identifier(cls))).percent)}</strong><ChevronRight size={14} /></Link>)}</div> : <NoRecords title="Your first class starts here" action={<button className="student-button primary" onClick={onJoin}><Plus size={15} />{data.institution ? 'Department & batch' : 'Join class'}</button>}>{data.institution ? 'Your department and batch determine your classes. Connect your batch or ask your administrator to assign its courses.' : 'Ask your teacher for a Class Code to connect your attendance.'}</NoRecords>}

    </Panel>

  </>;

}

function Classes({ data, marks, clock, period, onJoin, onExplain }: StudentWorkspaceViewsProps & { marks: Mark[]; clock: Date }) {

  const selectedId = useSearchParams().get("class") || "";
  const [activeTab, setActiveTab] = useState({ id: "", value: "overview" });
  const tab = activeTab.id === selectedId ? activeTab.value : "overview";
  const setTab = (value: string) => setActiveTab({ id: selectedId, value });
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const selected = data.classes.find(cls => identifier(cls) === selectedId);
  const visible = data.classes.filter(cls => {
    const rate = attendanceCounts(marks.filter(mark => mark.classId === identifier(cls))).percent;
    return [cls.name, cls.subject, cls.teacher_name, cls.academic_path_label].map(value => label(value)).join(" ").toLowerCase().includes(search.trim().toLowerCase()) && (filter === "all" || (rate !== null && rate < classRequirement(cls, data)));
  });

  const today = localDate(clock);

  const counts = attendanceCounts(marks.filter(mark => mark.classId === identifier(selected || {})));

  const sessions = selected ? scheduledSessions([selected]) : [];

  const next = sessions.find(session => period ? dateInPeriod(session.date, period) : session.date >= today);

  const teacher = data.teachers.find(item => identifier(item) === label(selected?.teacher_id));

  if (!selected) return <>
    <StudentHeading title="My classes" description={`All your enrolled classes, with attendance for ${period?.label || "all recorded dates"}.`}><JoinClass onJoin={onJoin} institution={!!data.institution} /></StudentHeading>
    {selectedId && <div className="student-info-note"><Info size={17} /><span>This class is no longer available in your enrollments.</span><Link href="/student/dashboard/classes">Back to all classes</Link></div>}
    <ClassMetrics data={data} marks={marks} />
    {data.classes.length ? <>
      <div className="student-class-toolbar"><label><span>Find a class</span><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder={data.user.institution_id ? "Search class, teacher or batch…" : "Search class or teacher…"} /></label><label><span>Show</span><select value={filter} onChange={event => setFilter(event.target.value)}><option value="all">All enrolled classes</option><option value="attention">Needs attention</option></select></label><span className="student-caption" aria-live="polite">{visible.length} {visible.length === 1 ? "class" : "classes"}</span></div>
      <div className="student-course-grid">{visible.map((cls, index) => <StudentClassCard key={identifier(cls)} item={cls} index={index} marks={marks} today={today} period={period} required={classRequirement(cls, data)} />)}</div>
      {!visible.length && <Panel><NoRecords title="No matching classes">Try another search or show all enrolled classes.</NoRecords></Panel>}
    </> : <Panel><NoRecords title="Your first class starts here" action={<button className="student-button primary" onClick={onJoin}><Plus size={15} />{data.institution ? "Department & batch" : "Join class"}</button>}>{data.institution ? "Connect your Department and Batch codes. Matching course classes appear automatically." : "Join with the Class Code shared by your teacher."}</NoRecords></Panel>}
  </>;
  return <>
    <Link href="/student/dashboard/classes" className="student-text-link student-back-link"><ChevronLeft size={16} />All enrolled classes</Link>
    <StudentHeading title={label(selected.name, "Class details")} description={`${label(selected.academic_path_label || selected.subject, "Class details")} · ${period?.label || "All recorded dates"}`} />
    <div className="student-class-focus">
      <Panel className="student-class-detail"><div className="student-class-detail-head"><ClassSymbol index={data.classes.indexOf(selected)} /><div><h2>{label(selected.name)}</h2>{selected.subject ? <p>{label(selected.subject)}</p> : null}</div></div>

        <div className="student-tabs" role="tablist" aria-label="Class details">{[["overview", "Overview"], ["attendance", "My attendance"], ["schedule", "Class schedule"], ["teacher", "Teacher"]].map(([value, name], index, tabs) => <button key={value} id={`student-class-tab-${value}`} role="tab" aria-selected={tab === value} aria-controls="student-class-panel" tabIndex={tab === value ? 0 : -1} onClick={() => setTab(value)} onKeyDown={event => {
          const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1;
          if (next < 0) return;
          event.preventDefault(); setTab(tabs[next][0]);
          event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`#student-class-tab-${tabs[next][0]}`)?.focus();
        }}>{name}</button>)}</div>

        <div className="student-class-tab" id="student-class-panel" role="tabpanel" aria-labelledby={`student-class-tab-${tab}`} tabIndex={0}>

          {tab === "overview" && <><section className="student-inset-panel"><h3>Attendance (you){period ? ` · ${period.label}` : ""}</h3><div className="student-class-attendance"><Ring value={counts.percent} labelText="Class attendance" /><CountLegend counts={counts} /><div className="student-next-session"><h3>{period ? "First session in period" : "Next session"}</h3>{next ? <><p><CalendarDays size={14} />{dateLabel(next.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</p>{next.start && <p><Clock3 size={14} />{timeLabel(next.start)}{next.end ? ` – ${timeLabel(next.end)}` : ""}</p>}{next.room && <p><MapPin size={14} />{next.room}</p>}{next.teacher && <p><UserRound size={14} />{next.teacher}</p>}</> : <p>{period ? "No sessions in the selected period." : "No upcoming session scheduled."}</p>}</div></div></section><section className="student-inset-panel"><h3>Attendance requirement: {classRequirement(selected, data)}%</h3><p>Present and late marks count as attended sessions. Unmarked dates are not counted.</p></section><section className="student-inset-panel"><h3>About this class</h3><p>{label(selected.description, "Your teacher manages this class and its attendance records. You can review your recorded sessions and submit explanations for any absences.")}</p>{selected.subject ? <span className="student-neutral-chip">{label(selected.subject)}</span> : null}</section></>}

          {tab === "attendance" && <AttendanceView key={`${period?.start_date}|${period?.end_date}`} period={period} classes={[selected]} marks={marks.filter(mark => mark.classId === identifier(selected))} absences={data.absences} clock={clock} onExplain={onExplain} compact />}

          {tab === "schedule" && <SessionSchedule sessions={sessions} today={today} period={period} />}

          {tab === "teacher" && <div className="student-teacher-detail"><span className="student-teacher-avatar"><UserRound size={26} /></span><h3>{label(selected.teacher_name || teacher?.name, "Your assigned teacher")}</h3>{selected.teacher_email || teacher?.email ? <a href={`mailto:${label(selected.teacher_email || teacher?.email)}`}><Mail size={14} />{label(selected.teacher_email || teacher?.email)}</a> : <p>Contact your teacher through your classroom or institution.</p>}<span className="student-neutral-chip">Teacher</span></div>}

        </div>

      </Panel>

    </div>

  </>;

}

function SessionSchedule({ sessions, today, period }: { sessions: Scheduled[]; today: string; period?: WorkspaceDateRange }) {

  const upcoming = sessions.filter(session => period ? dateInPeriod(session.date, period) : session.date >= today);

  return upcoming.length ? <div className="student-schedule-list">{upcoming.map(session => <div className="student-schedule-row" key={session.key}><span className="student-calendar-icon"><CalendarDays size={19} /></span><div><strong>{session.name}</strong><p>{dateLabel(session.date, { weekday: "long", day: "numeric", month: "long" })}</p>{session.start && <small>{timeLabel(session.start)}{session.end ? ` – ${timeLabel(session.end)}` : ""}{session.room ? ` · ${session.room}` : ""}</small>}</div></div>)}</div> : <NoRecords title={period ? "No sessions in this period" : "No upcoming sessions"}>Scheduled sessions will appear here when your teacher adds them.</NoRecords>;

}

function Calendar({ marks, month, setMonth, selectedDate, setSelectedDate, period }: { marks: Mark[]; month: Date; setMonth: (date: Date) => void; selectedDate: string; setSelectedDate: (date: string) => void; period?: WorkspaceDateRange }) {

  const year = month.getFullYear(); const index = month.getMonth();

  const first = new Date(year, index, 1).getDay(); const days = new Date(year, index + 1, 0).getDate();

  const cells = Array.from({ length: Math.ceil((first + days) / 7) * 7 }, (_, cell) => cell < first || cell >= first + days ? null : cell - first + 1);

  return <div className="student-calendar"><header><button aria-label="Previous month" className="student-icon-button" disabled={Boolean(period?.start_date && localDate(new Date(year, index, 1)).slice(0, 7) <= period.start_date.slice(0, 7))} onClick={() => { setMonth(new Date(year, index - 1, 1)); setSelectedDate(""); }}><ChevronLeft size={16} /></button><strong>{month.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</strong><button aria-label="Next month" className="student-icon-button" disabled={Boolean(period?.end_date && localDate(new Date(year, index, 1)).slice(0, 7) >= period.end_date.slice(0, 7))} onClick={() => { setMonth(new Date(year, index + 1, 1)); setSelectedDate(""); }}><ChevronRight size={16} /></button></header><div className="student-calendar-grid">{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(day => <span className="weekday" key={day}>{day}</span>)}{cells.map((day, cell) => {

    if (!day) return <span key={`empty-${cell}`} />;

    const date = localDate(new Date(year, index, day)); const entries = marks.filter(mark => mark.date === date);

    const status = entries.some(mark => mark.status === "A") ? "absent" : entries.some(mark => mark.status === "L") ? "late" : entries.length ? "present" : "";

    return <button key={date} disabled={Boolean(period && !dateInPeriod(date, period))} className={`${status} ${selectedDate === date ? "selected" : ""}`} aria-label={`${dateLabel(date)}${status ? `: ${entries.map(mark => mark.status === "P" ? "Present" : mark.status === "A" ? "Absent" : "Late").join(", ")}` : ": no attendance recorded"}`} aria-pressed={selectedDate === date} onClick={() => setSelectedDate(selectedDate === date ? "" : date)}>{day}</button>;

  })}</div><div className="student-calendar-legend"><span><i className="present">P</i>Present</span><span><i className="absent">A</i>Absent</span><span><i className="late">L</i>Late</span></div></div>;

}

function Trend({ marks, period }: { marks: Mark[]; period?: WorkspaceDateRange }) {
  const dates = [...new Set(marks.map(mark => mark.date))].sort();
  const span = dates.length ? (new Date(dates[dates.length - 1]).getTime() - new Date(dates[0]).getTime()) / 86400000 : 0;
  const buckets = new Map<string, Mark[]>();
  for (const mark of marks) {
    const key = span > 90 ? `${mark.date.slice(0, 7)}-01` : mark.date;
    buckets.set(key, [...(buckets.get(key) || []), mark]);
  }
  const values = [...buckets].sort(([a], [b]) => a.localeCompare(b));
  const points = values.map(([date, entries], index) => ({ date, x: 44 + index * 348 / Math.max(values.length - 1, 1), y: 155 - (attendanceCounts(entries).percent || 0) * 1.18, value: attendanceCounts(entries).percent }));
  const overall = attendanceCounts(marks).percent;
  const path = points.map((point, index) => `${index ? "L" : "M"}${point.x},${point.y}`).join(" ");
  return <div className="student-trend"><div className="student-trend-title"><h3>Attendance trend</h3><div><strong>{percentage(overall)}</strong><small>{period?.label || "Recorded attendance"}</small></div></div><svg viewBox="0 0 420 190" role="img" aria-label={`Attendance trend: ${period?.label || "all recorded dates"}. ${points.length ? `${points.length} recorded ${span > 90 ? "months" : "days"}` : "No attendance recorded"}`}>
    <defs><linearGradient id="student-attendance-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#16b69a" stopOpacity=".18" /><stop offset="100%" stopColor="#16b69a" stopOpacity=".015" /></linearGradient></defs>
    {[25, 50, 75, 100].map(value => <g key={value}><text x="3" y={159 - value * 1.18}>{value}%</text><line x1="37" x2="403" y1={155 - value * 1.18} y2={155 - value * 1.18} /></g>)}
    {points.length > 1 && <path d={`${path} L${points[points.length - 1].x},155 L${points[0].x},155 Z`} fill="url(#student-attendance-area)" />}{points.length > 1 && <path d={path} className="student-trend-line" />}{points.map((point, index) => <g key={point.date}><circle cx={point.x} cy={point.y} r="3.5" className="student-trend-point" /><title>{`${dateLabel(point.date)}: ${percentage(point.value)}`}</title>{(points.length <= 4 || index === 0 || index === points.length - 1) && <text textAnchor="middle" x={point.x} y="179">{dateLabel(point.date, span > 90 ? { month: "short", year: "2-digit" } : { day: "numeric", month: "short" })}</text>}</g>)}{!points.length && <text className="student-chart-empty" x="220" y="100" textAnchor="middle">No attendance in this period</text>}
  </svg></div>;
}

function AttendanceView({ classes, marks, absences, clock, period, onExplain, compact = false }: { classes: Row[]; marks: Mark[]; absences: Row[]; clock: Date; period?: WorkspaceDateRange; onExplain: (row: Row) => void; compact?: boolean }) {

  const [readReason, setReadReason] = useState<Row | null>(null);

  const [classId, setClassId] = useState(""); const [month, setMonth] = useState(() => { const anchor = period?.start_date || marks[0]?.date || localDate(clock); return new Date(`${anchor.slice(0, 7)}-01T12:00:00`); }); const [selectedDate, setSelectedDate] = useState("");

  const selectedClass = classes.find(cls => identifier(cls) === classId) || classes[0];

  const classMarks = marks.filter(mark => !selectedClass || mark.classId === identifier(selectedClass));

  const visibleMarks = classMarks.filter(mark => selectedDate ? mark.date === selectedDate : period ? dateInPeriod(mark.date, period) : mark.date.startsWith(localDate(month).slice(0, 7)));

  const classSelect = classes.length > 1 ? <select aria-label="Select attendance class" className="student-select" value={identifier(selectedClass || {})} onChange={event => { setClassId(event.target.value); setSelectedDate(""); }}>{classes.map(cls => <option key={identifier(cls)} value={identifier(cls)}>{label(cls.name)}</option>)}</select> : null;

  return <div className={compact ? "student-attendance-compact" : ""}>

    {!compact && <StudentHeading title="My attendance" description={`View your personal attendance history and records${period ? ` · ${period.label}` : ""}.`}>{classSelect}</StudentHeading>}

    {classes.length ? <><div className="student-attendance-layout"><Panel><Calendar period={period} marks={classMarks} month={month} setMonth={setMonth} selectedDate={selectedDate} setSelectedDate={setSelectedDate} /></Panel><Panel><Trend marks={period ? classMarks : classMarks.filter(mark => mark.date.startsWith(localDate(month).slice(0, 7)))} period={period} /></Panel></div><Panel title="Session history" action={selectedDate ? <button className="student-text-link" onClick={() => setSelectedDate("")}>{period ? "Show selected period" : "Show full month"} <X size={12} /></button> : <span className="student-caption">{period?.label || month.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</span>}><div className="student-table-wrap"><table className="student-table"><thead><tr><th>Date</th><th>Session</th><th>Attendance</th><th>Method</th><th>Marked at</th><th>Absence reason</th></tr></thead><tbody>{visibleMarks.map(mark => {

      const absence = absences.find(item => label(item.class_id) === mark.classId && label(item.date) === mark.date && (label(item.session_id) === mark.sessionId || mark.sessionId === "day"));

      return <tr key={mark.key}><td>{dateLabel(mark.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</td><td><strong>{mark.sessionName}</strong>{mark.time && <small>{mark.time}</small>}{mark.count > 1 && <small>{mark.count} marks</small>}</td><td><span className={`student-status mark-${mark.status.toLowerCase()}`}>{mark.status === "P" ? "Present" : mark.status === "A" ? "Absent" : "Late"}</span></td><td>{mark.method ? mark.method.replaceAll("_", " ") : "—"}</td><td>{timeLabel(mark.markedAt) || "—"}</td><td>{absence ? <button className="student-text-link" onClick={() => ["pending", "clarification_requested"].includes(label(absence.status)) ? onExplain(absence) : setReadReason(absence)}>{["pending", "clarification_requested"].includes(label(absence.status)) ? "Submit reason" : "View reason"}</button> : "—"}</td></tr>;

    })}</tbody></table>{!visibleMarks.length && <div className="student-table-empty">No attendance recorded{selectedDate ? ` on ${dateLabel(selectedDate)}` : period ? " in the selected period" : " for this month"}.</div>}</div></Panel></> : <Panel><NoRecords title="Your attendance will appear here">Join a class to see your attendance calendar, trend and recorded sessions.</NoRecords></Panel>}

    {readReason && <DetailModal title="Absence details" close={() => setReadReason(null)}><div className="student-detail-class"><BookOpen size={22} /><div><strong>{label(readReason.class_name)}</strong><p>{dateLabel(readReason.date)} · {label(readReason.session_name, "Daily attendance")}</p></div><Status value={readReason.status} /></div><div className="student-original-reason"><FileText size={21} /><div><h3>Your reason</h3><p>{label(readReason.reason, "No reason submitted.")}</p></div></div>{readReason.review_note ? <div className="student-clarification"><Info size={19} /><div><h3>Review note</h3><p>{label(readReason.review_note)}</p></div></div> : null}</DetailModal>}

  </div>;

}

const absenceStatuses = [["all", "All"], ["pending", "Pending"], ["submitted", "Submitted"], ["acknowledged", "Acknowledged"], ["rejected", "Rejected"], ["clarification_requested", "Clarification requested"]];

function Status({ value }: { value: unknown }) { const status = label(value, "pending"); return <span className={`student-status status-${status}`}>{status.replaceAll("_", " ")}</span>; }

function DetailModal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {

  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => { const element = ref.current; if (element && !element.open) element.showModal(); return () => element?.close(); }, []);

  return <dialog ref={ref} className="student-detail-dialog" onCancel={close} aria-labelledby="student-detail-title"><header><h2 id="student-detail-title">{title}</h2><button className="student-icon-button" onClick={close} aria-label="Close details"><X size={19} /></button></header><div className="student-detail-dialog-body">{children}</div></dialog>;

}

function Absences({ data, period, onExplain }: Pick<StudentWorkspaceViewsProps, "data" | "period" | "onExplain">) {

  const [filter, setFilter] = useState("all"); const [selected, setSelected] = useState<Row | null>(null);

  const visible = data.absences.filter(item => filter === "all" || item.status === filter).sort((a, b) => label(b.date).localeCompare(label(a.date)));

  const editable = (row: Row) => ["pending", "clarification_requested"].includes(label(row.status));

  return <>

    <StudentHeading title="My absence history" description={`View the status of your absence explanations for all classes${period ? ` · ${period.label}` : ""}.`} />

    <div className="student-tabs student-absence-tabs" role="tablist" aria-label="Absence statuses">{absenceStatuses.map(([value, name]) => <button role="tab" aria-selected={filter === value} key={value} onClick={() => setFilter(value)}>{name} <span>({value === "all" ? data.absences.length : data.absences.filter(item => item.status === value).length})</span></button>)}</div>

    <Panel><div className="student-table-wrap"><table className="student-table absence"><thead><tr><th>Class</th><th>Date</th><th>Session</th><th>Reason</th><th>Status</th><th>Action</th></tr></thead><tbody>{visible.map(item => <tr key={identifier(item)}><td><strong>{label(item.class_name, "Class")}</strong></td><td>{dateLabel(item.date)}<small>{dateLabel(item.date, { weekday: "long" })}</small></td><td>{label(item.session_name, "Daily attendance")}</td><td className="student-reason-cell"><button onClick={() => setSelected(item)} className="student-reason-preview">{label(item.reason, "Reason not submitted")}</button></td><td><Status value={item.status} /></td><td><button className={`student-button small ${editable(item) ? "outline" : "quiet"}`} onClick={() => editable(item) ? onExplain(item) : setSelected(item)}>{item.status === "clarification_requested" ? "Edit reason" : item.status === "pending" ? "Submit reason" : "View details"}</button></td></tr>)}</tbody></table>{!visible.length && <NoRecords title={data.absences.length ? "No matching absence reasons" : "No absence records"}>{data.absences.length ? "Choose another status to view your explanations." : "When your teacher records an absence, its explanation and review status will appear here."}</NoRecords>}</div></Panel>

    <div className="student-info-note"><Info size={17} /><span>Explanations help your teacher understand an absence. They do not change the saved attendance mark.</span></div>

    {selected && <DetailModal title={selected.status === "clarification_requested" ? "Respond to clarification" : "Absence details"} close={() => setSelected(null)}><div className="student-detail-class"><BookOpen size={22} /><div><strong>{label(selected.class_name)}</strong><p>{dateLabel(selected.date)} · {label(selected.session_name, "Daily attendance")}</p></div><Status value={selected.status} /></div>{selected.review_note ? <div className="student-clarification"><TriangleAlert size={19} /><div><h3>{selected.status === "clarification_requested" ? "Question from your teacher" : "Review note"}</h3><p>{label(selected.review_note)}</p></div></div> : null}<div className="student-original-reason"><FileText size={21} /><div><h3>Your original reason</h3><p>{label(selected.reason, "No reason submitted yet.")}</p></div></div>{editable(selected) && <><div className="student-info-note"><Info size={16} /><span>Once submitted, you can edit your reason only if your teacher requests clarification.</span></div><button className="student-button primary" onClick={() => { const item = selected; setSelected(null); onExplain(item); }}> {selected.status === "clarification_requested" ? "Update reason" : "Submit reason"}<ArrowRight size={15} /></button></>}</DetailModal>}

  </>;

}

function deviceName(row: Row) {

  const info = record(row.device_info);

  return label(info.name || info.device || row.name || row.device, "Registered device");

}

function deviceDescription(row: Row) {

  const info = record(row.device_info);

  return [label(info.browser || row.browser), label(info.os || row.os)].filter(Boolean).join(" · ");

}

function Devices({ data, onRequestDevice, onRemoveDevice }: Pick<StudentWorkspaceViewsProps, "data" | "onRequestDevice" | "onRemoveDevice">) {

  const devices = rows(data.trusted_devices);

  const requests = [...data.devices].sort((a, b) => label(b.created_at).localeCompare(label(a.created_at)));

  return <>

    <StudentHeading title="My devices" description="Manage the devices registered for your attendance.">{onRequestDevice && <button className="student-button primary" onClick={onRequestDevice}><Plus size={15} />Request device approval</button>}</StudentHeading>

    <Panel title="Trusted devices" action={<span className="student-caption">{devices.length} / 3 devices</span>}>

      {devices.length ? <div className="student-device-list">{devices.map((device, index) => <div className="student-device-row" key={label(device.id || device.device_id, String(index))}><span className="student-device-icon"><Laptop size={25} /></span><div><strong>{deviceName(device)}</strong><p>{deviceDescription(device) || "Approved for attendance"}</p><small>Added {dateLabel(device.added_at || device.first_seen)}</small></div><span className="student-status status-acknowledged"><ShieldCheck size={12} />Trusted device</span>{onRemoveDevice && <button className="student-button small quiet danger" onClick={() => onRemoveDevice({ ...device, device_id: device.id || device.device_id, status: "approved" })}>Remove</button>}</div>)}</div> : <NoRecords title="No trusted devices">{data.user.institution_id ? 'Use your registered device or ask your teacher or department administrator to approve a device.' : 'Use your registered device or ask your teacher to approve a device.'}</NoRecords>}

    </Panel>

    <Panel title="Device approval requests"><div className="student-device-requests">{requests.length ? requests.map(request => <article className={`student-device-request ${label(request.status)}`} key={identifier(request)}><header><span className="student-request-icon">{request.status === "approved" ? <CheckCircle2 size={25} /> : request.status === "rejected" ? <X size={25} /> : <Clock3 size={25} />}</span><div><h3>{request.status === "approved" ? "Device approved" : request.status === "rejected" ? "Request rejected" : "Awaiting approval"}</h3><p>{request.status === "approved" ? "Sign in again on this device to use your approved access." : request.status === "rejected" ? "This device request was not approved. Review the note below." : "Your selected approver will review this request."}</p></div><Status value={request.status} /></header><div className="student-device-request-body"><dl><div><dt>Request sent on</dt><dd><CalendarDays size={15} />{dateLabel(request.created_at)}</dd></div><div><dt>Device</dt><dd><Monitor size={16} />{deviceName(request)}</dd><small>{deviceDescription(request)}</small></div>{request.approver_name ? <div><dt>Requested approver</dt><dd><UserRound size={15} />{label(request.approver_name)}</dd></div> : null}</dl>{request.status === "pending" && <div className="student-request-progress"><span className="complete"><i><Check size={12} /></i><strong>Requested</strong><small>{dateLabel(request.created_at)}</small></span><span className="current"><i /><strong>Under review</strong><small>Pending</small></span><span><i /><strong>Approved</strong><small>Pending</small></span></div>}<div className="student-device-note"><strong>Your note</strong><p>{label(request.reason, "No note provided.")}</p></div>{request.review_note ? <div className="student-device-note"><strong>Review note</strong><p>{label(request.review_note)}</p></div> : null}</div></article>) : <div className="student-quiet-empty"><Smartphone size={23} /><div><strong>No approval requests</strong><p>Any new device requests will appear here with their review status.</p></div></div>}</div></Panel>

    <div className="student-info-note"><ShieldCheck size={17} /><span>Use a device you own. Removing a trusted device signs you out so its access can be checked again.</span></div>

  </>;

}

export function StudentWorkspaceViews(props: StudentWorkspaceViewsProps) {

  const [clock] = useState(() => new Date());

  const marks = studentAttendance(props.data.classes).filter(mark => !props.period || dateInPeriod(mark.date, props.period));

  return <div className="student-workspace-views">

    {props.section === "overview" && <Overview {...props} marks={marks} clock={clock} />}

    {props.section === "classes" && <Classes {...props} marks={marks} clock={clock} />}

    {props.section === "attendance" && <AttendanceView key={`${props.period?.start_date}|${props.period?.end_date}`} period={props.period} classes={props.data.classes} marks={marks} absences={props.data.absences} clock={clock} onExplain={props.onExplain} />}

    {props.section === "absences" && <Absences data={props.data} period={props.period} onExplain={props.onExplain} />}

    {props.section === "devices" && <Devices data={props.data} onRequestDevice={props.onRequestDevice} onRemoveDevice={props.onRemoveDevice} />}

  </div>;

}

export default StudentWorkspaceViews;
