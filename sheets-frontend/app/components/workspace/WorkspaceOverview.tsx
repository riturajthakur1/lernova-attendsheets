"use client";

import Link from "next/link";
import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Crown,
  FileText,
  QrCode,
  Smartphone,
  Upload,
  Users,
} from "lucide-react";
import type { WorkspaceData, WorkspaceRecord as Row } from "@/types/workspace";

import { rootLevel } from "@/lib/institution-structure";
import { rosterStudentEntries, workspaceStudentCount } from "@/lib/student-identity";
import {
  dateInPeriod,
  defaultWorkspacePeriod,
  rangeForPeriod,
  type WorkspaceDateRange,
} from "@/lib/workspace-period";
import "./workspace-overview.css";

export const rowList = (value: unknown): Row[] =>
  Array.isArray(value) ? value.filter((item) => item && typeof item === "object") : [];

export function attendanceMarks(value: unknown): { status: string; count: number }[] {
  if (typeof value === "string")
    return ["P", "A", "L"].includes(value) ? [{ status: value, count: 1 }] : [];
  if (!value || typeof value !== "object") return [];
  const record = value as Row;
  if (Array.isArray(record.sessions)) return record.sessions.flatMap(attendanceMarks);
  const status = String(record.status || "");
  return ["P", "A", "L"].includes(status)
    ? [
        {
          status,
          count:
            typeof record.count === "number" && record.count > 0 && record.count <= 10000
              ? record.count
              : 1,
        },
      ]
    : [];
}

export function classAttendance(classes: Row[], start = "", end = "9999") {
  const counts = { P: 0, A: 0, L: 0 };
  const dates = new Map<string, { present: number; total: number }>();
  for (const cls of classes)
    for (const student of rowList(cls.students)) {
      for (const [date, value] of Object.entries(
        (student.attendance || {}) as Record<string, unknown>,
      )) {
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
  return {
    ...counts,
    total,
    rate: total ? ((counts.P + counts.L) * 100) / total : null,
    dates: [...dates]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, day]) => ({
        date,
        rate: (day.present * 100) / day.total,
        present: day.present,
        total: day.total,
      })),
  };
}

function ActivityGraph() {
  return (
    <svg width="96" height="44" viewBox="0 0 96 44" fill="none" aria-hidden="true">
      <path d="M2 38H94M10 8V38" stroke="#d9dad7" strokeWidth="1.8" strokeLinecap="round" />
      <path
        d="M12 31L30 26L48 18L67 22L86 8"
        stroke="#00876b"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Trend({ classes, start, end }: { classes: Row[]; start: string; end: string }) {
  const [range, setRange] = useState("8");
  const all = classAttendance(classes, start, end).dates;
  const points = range === "all" ? all : all.slice(-Number(range));
  const plotted = points
    .map(
      (point, index) =>
        `${48 + index * (480 / Math.max(points.length - 1, 1))},${204 - point.rate * 1.7}`,
    )
    .join(" ");

  return (
    <section className="ov-card">
      <div className="ov-card-head">
        <div>
          <h2>Attendance trend</h2>
          <p>
            {points.length
              ? `Daily average across ${points.length} recorded ${points.length === 1 ? "day" : "days"}`
              : "No recorded days in this period"}
          </p>
        </div>
        <select
          className="ov-select"
          aria-label="Attendance trend period"
          value={range}
          onChange={(e) => setRange(e.target.value)}
        >
          <option value="8">Last 8 recorded days</option>
          <option value="30">Last 30 recorded days</option>
          <option value="all">Entire selected period</option>
        </select>
      </div>

      {!points.length ? (
        <div className="ov-empty-box">
          <ActivityGraph />
          <strong>Your attendance trend starts here</strong>
          <p>Record attendance to see changes over time.</p>
        </div>
      ) : (
        <div className="ov-chart-wrap">
          <svg
            className="ov-chart-svg"
            viewBox="0 0 570 244"
            role="img"
            aria-label={`Attendance across ${points.length} recorded dates`}
          >
            <defs>
              <linearGradient id="ov-attendance-area" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#00876b" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#00876b" stopOpacity="0.01" />
              </linearGradient>
            </defs>
            {[0, 25, 50, 75, 100].map((n) => (
              <g key={n}>
                <line
                  x1="48"
                  x2="532"
                  y1={204 - n * 1.7}
                  y2={204 - n * 1.7}
                  stroke="#ececeb"
                  strokeDasharray={n === 0 ? undefined : "3 3"}
                />
                <text x="36" y={208 - n * 1.7} textAnchor="end">
                  {n}%
                </text>
              </g>
            ))}
            <polygon
              points={`48,204 ${plotted} ${48 + (points.length - 1) * (480 / Math.max(points.length - 1, 1))},204`}
              fill="url(#ov-attendance-area)"
            />
            <polyline points={plotted} fill="none" stroke="#00876b" strokeWidth="2.2" />
            {points.map((p, i) => (
              <g key={p.date}>
                <circle
                  cx={48 + i * (480 / Math.max(points.length - 1, 1))}
                  cy={204 - p.rate * 1.7}
                  r="3.5"
                  fill="#ffffff"
                  stroke="#00876b"
                  strokeWidth="2"
                />
                {(points.length <= 8 || i === 0 || i === points.length - 1) && (
                  <text x={48 + i * (480 / Math.max(points.length - 1, 1))} y="228" textAnchor="middle">
                    {new Date(`${p.date}T12:00:00`).toLocaleDateString("en", {
                      day: "numeric",
                      month: "short",
                    })}
                  </text>
                )}
              </g>
            ))}
          </svg>
        </div>
      )}
    </section>
  );
}

function WeeklyTrend({ classes, start, end }: { classes: Row[]; start: string; end: string }) {
  const [range, setRange] = useState("4");
  const weeks = new Map<string, { present: number; total: number }>();
  for (const day of classAttendance(classes, start, end).dates) {
    const date = new Date(`${day.date}T12:00:00`);
    date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
    const key = date.toISOString().slice(0, 10);
    const week = weeks.get(key) || { present: 0, total: 0 };
    week.present += day.present;
    week.total += day.total;
    weeks.set(key, week);
  }
  const allWeeks = [...weeks].sort(([a], [b]) => a.localeCompare(b));
  const values = range === "all" ? allWeeks : allWeeks.slice(-Number(range));
  const points = values.map(([date, week], i) => {
    const rate = (week.present * 100) / week.total;
    const x = values.length === 1 ? 288 : 76 + i * (424 / (values.length - 1));
    const y = 202 - rate * 1.56;
    return {
      date,
      rate,
      x,
      y,
      label: new Date(`${date}T12:00:00`).toLocaleDateString("en", {
        day: "numeric",
        month: "short",
      }),
    };
  });
  const plotted = points.map((p) => `${p.x},${p.y}`).join(" ");

  return (
    <section className="ov-card">
      <div className="ov-card-head">
        <div>
          <h2>Attendance trend</h2>
          <p>
            {values.length
              ? `Weekly averages across ${values.length} ${values.length === 1 ? "week" : "weeks"}`
              : "No recorded classes in this period"}
          </p>
        </div>
        <select
          className="ov-select"
          aria-label="Attendance trend period"
          value={range}
          onChange={(e) => setRange(e.target.value)}
        >
          <option value="4">Last 4 recorded weeks</option>
          <option value="8">Last 8 recorded weeks</option>
          <option value="all">Entire selected period</option>
        </select>
      </div>

      {points.length ? (
        <div className="ov-chart-wrap">
          <svg
            className="ov-chart-svg"
            viewBox="0 0 560 238"
            role="img"
            aria-label="Weekly attendance percentage"
          >
            <defs>
              <linearGradient id="ov-weekly-area" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#00876b" stopOpacity="0.14" />
                <stop offset="100%" stopColor="#00876b" stopOpacity="0.01" />
              </linearGradient>
            </defs>
            {[0, 25, 50, 75, 100].map((n) => (
              <g key={n}>
                <line
                  x1="48"
                  x2="528"
                  y1={202 - n * 1.56}
                  y2={202 - n * 1.56}
                  stroke="#ececeb"
                  strokeDasharray={n === 0 ? undefined : "3 3"}
                />
                <text x="38" y={206 - n * 1.56} textAnchor="end">
                  {n}%
                </text>
              </g>
            ))}
            {points.map((p) => (
              <line
                key={`guide-${p.date}`}
                x1={p.x}
                x2={p.x}
                y1={46}
                y2={202}
                stroke="#f0f0ee"
                strokeDasharray="3 3"
              />
            ))}
            {points.length > 1 && (
              <>
                <polygon
                  points={`${points[0].x},202 ${plotted} ${points[points.length - 1].x},202`}
                  fill="url(#ov-weekly-area)"
                />
                <polyline
                  points={plotted}
                  fill="none"
                  stroke="#00876b"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </>
            )}
            {points.map((p) => (
              <g key={p.date}>
                <circle
                  cx={p.x}
                  cy={p.y}
                  r="4.2"
                  fill="#ffffff"
                  stroke="#00876b"
                  strokeWidth="2.2"
                />
                <text className="ov-chart-value" x={p.x} y={Math.max(p.y - 12, 16)} textAnchor="middle">
                  {Number(p.rate.toFixed(1))}%
                </text>
                <text x={p.x} y="224" textAnchor="middle">
                  {p.label}
                </text>
              </g>
            ))}
          </svg>
        </div>
      ) : (
        <div className="ov-empty-box">
          <ActivityGraph />
          <strong>Your attendance trend starts here</strong>
          <p>Record attendance to see your weekly averages.</p>
        </div>
      )}
    </section>
  );
}

export function overviewSessions(
  classes: Row[],
  period: WorkspaceDateRange,
): (Row & { class: Row })[] {
  return classes
    .flatMap((cls) =>
      rowList(cls.sessions)
        .filter((session) => dateInPeriod(session.date, period))
        .map((session): Row & { class: Row } => ({ ...session, class: cls })),
    )
    .sort((a, b) =>
      `${String(a.date)}|${String(a.startTime || "")}`.localeCompare(
        `${String(b.date)}|${String(b.startTime || "")}`,
      ),
    );
}

export default function WorkspaceOverview({
  data,
  period = rangeForPeriod(defaultWorkspacePeriod()),
  onClassOpen,
}: {
  data: WorkspaceData;
  period?: WorkspaceDateRange;
  year?: number;
  onClassOpen: (row: Row) => void;
}) {
  const role = data.user.role;
  const teacher = role === "teacher";
  const root = rootLevel(data);
  const importClass =
    !data.user.institution_id &&
    data.classes.find(
      (cls) =>
        !cls.institution_id &&
        ["manual_entry", "import_data"].includes(String(cls.enrollment_mode || "manual_entry")),
    );
  const base = role === "owner" ? "/admin" : role === "hod" ? "/hod" : "/dashboard";
  const start = period.start_date;
  const end = period.end_date || "9999";
  const attendance = classAttendance(data.classes, start, end);
  const roster = rosterStudentEntries(data.classes, data.students, data.student_identity_keys);
  const students = workspaceStudentCount(data);
  const threshold =
    typeof data.settings.attendance_threshold === "number" ? data.settings.attendance_threshold : 75;
  const atRisk = new Set(
    roster
      .filter(({ cls, student }) => {
        const rate = classAttendance([{ students: [student] }], start, end).rate;
        const limit = Number((cls.thresholds as Row | undefined)?.atRisk ?? threshold);
        return rate != null && rate < limit;
      })
      .map((entry) => entry.key),
  ).size;

  const metrics: {
    label: string;
    value: string | number;
    icon: typeof Users;
    tone: "default" | "emerald" | "warn";
    note: string;
    href: string;
  }[] = teacher
    ? [
        {
          label: "Classes",
          value: data.classes.length,
          icon: CalendarDays,
          tone: "default",
          note: "Active in this workspace",
          href: `${base}/classes`,
        },
        {
          label: "Students",
          value: students,
          icon: Users,
          tone: "default",
          note: "Across all classes",
          href: `${base}/students`,
        },
        {
          label: "Overall attendance",
          value: attendance.rate == null ? "—" : `${attendance.rate.toFixed(1)}%`,
          icon: CheckCircle2,
          tone: "emerald",
          note: period.label,
          href: `${base}/attendance`,
        },
        {
          label: "At risk",
          value: atRisk,
          icon: AlertTriangle,
          tone: atRisk > 0 ? "warn" : "default",
          note: "Below class threshold",
          href: `${base}/students`,
        },
      ]
    : [
        {
          label: "Teachers",
          value: data.teachers.length,
          icon: Users,
          tone: "default",
          note: "Active faculty",
          href: `${base}/teachers`,
        },
        {
          label: "Students",
          value: students,
          icon: Users,
          tone: "default",
          note: "Enrolled learners",
          href: `${base}/students`,
        },
        {
          label: "Classes",
          value: data.classes.length,
          icon: CalendarDays,
          tone: "default",
          note: "Active courses",
          href: `${base}/classes`,
        },
        {
          label: "Overall attendance",
          value: attendance.rate == null ? "—" : `${attendance.rate.toFixed(1)}%`,
          icon: ClipboardList,
          tone: "emerald",
          note: period.label,
          href: `${base}/attendance`,
        },
      ];

  const pending = data.absences.filter((row) =>
    ["submitted", "clarification_requested", "pending"].includes(String(row.status)),
  ).length;
  const devices = data.devices.filter((row) => row.status === "pending").length;
  const allSessions = overviewSessions(data.classes, period);
  const sessions = allSessions.slice(0, 4);
  const oneDay = Boolean(period.start_date && period.start_date === period.end_date);
  const sessionCaption = `${period.label}${allSessions.length > sessions.length ? ` · Showing ${sessions.length} of ${allSessions.length}` : ""}`;
  const previewClasses = data.classes.slice(0, 4);

  return (
    <div className="ov-root">
      <div className="ov-metrics">
        {metrics.map((metric) => {
          const Icon = metric.icon;
          const iconClass =
            metric.tone === "emerald"
              ? "ov-metric-icon is-emerald"
              : metric.tone === "warn"
                ? "ov-metric-icon is-warn"
                : "ov-metric-icon";
          return (
            <Link className="ov-metric" key={metric.label} href={metric.href}>
              <div className="ov-metric-top">
                <span className="ov-metric-label">{metric.label}</span>
                <Icon size={16} className={iconClass} aria-hidden="true" />
              </div>
              <strong className="ov-metric-value">{metric.value}</strong>
              <span className="ov-metric-note">{metric.note}</span>
            </Link>
          );
        })}
      </div>

      <div className="ov-grid">
        {teacher ? (
          <WeeklyTrend classes={data.classes} start={start} end={end} />
        ) : (
          <Trend classes={data.classes} start={start} end={end} />
        )}

        {teacher ? (
          <section className="ov-card">
            <div className="ov-card-head">
              <div>
                <h2>{oneDay ? "Day’s schedule" : "Sessions in this period"}</h2>
                <p>{sessionCaption}</p>
              </div>
              <Link href={`${base}/classes`} className="ov-view-all">
                View all <ArrowRight size={13} />
              </Link>
            </div>

            {sessions.length ? (
              <div className="ov-session-list">
                {sessions.map((s, i) => (
                  <div
                    className="ov-session-row"
                    key={`${String(s.class.id)}|${String(s.id ?? i)}`}
                  >
                    <span className="ov-session-time">
                      {!oneDay &&
                        `${new Date(`${String(s.date)}T12:00:00`).toLocaleDateString("en", {
                          day: "numeric",
                          month: "short",
                        })} · `}
                      {String(s.startTime || "—")}
                    </span>
                    <div className="ov-session-meta">
                      <strong>{String((s.class as Row).name)}</strong>
                      <small>{String(s.sessionName || "Attendance session")}</small>
                    </div>
                    <Link
                      className="ov-inline-cta is-primary"
                      href={`/dashboard?class=${encodeURIComponent(String((s.class as Row).id))}`}
                    >
                      Mark
                    </Link>
                  </div>
                ))}
              </div>
            ) : (
              <div className="ov-empty-inline">
                <div className="ov-empty-inline-left">
                  <span className="ov-empty-inline-icon">
                    <CalendarDays size={16} aria-hidden="true" />
                  </span>
                  <div>
                    <strong>No sessions in this period</strong>
                    <small>Recorded sessions appear here automatically.</small>
                  </div>
                </div>
                <Link className="ov-inline-cta" href="/dashboard">
                  Open classroom
                </Link>
              </div>
            )}

            {previewClasses.length > 0 && (
              <div className="ov-classes-mini">
                <div className="ov-subhead">
                  <span>Active classes</span>
                  <small>{data.classes.length} total</small>
                </div>
                <div className="ov-class-list">
                  {previewClasses.map((cls) => {
                    const clsStats = classAttendance([cls], start, end);
                    const clsCount = rowList(cls.students).length;
                    const ratePillClass =
                      clsStats.rate == null
                        ? "ov-rate-pill"
                        : clsStats.rate >= threshold
                          ? "ov-rate-pill is-good"
                          : "ov-rate-pill is-warn";
                    return (
                      <button
                        type="button"
                        key={String(cls.id)}
                        className="ov-class-row"
                        onClick={() => onClassOpen(cls)}
                      >
                        <div className="ov-class-info">
                          <strong>{String(cls.name || "Untitled class")}</strong>
                          <small>
                            {clsCount} {clsCount === 1 ? "student" : "students"}
                          </small>
                        </div>
                        <span className="ov-class-right">
                          <span className={ratePillClass}>
                            {clsStats.rate == null ? "—" : `${clsStats.rate.toFixed(1)}%`}
                          </span>
                          <ChevronRight size={14} className="ov-class-chevron" aria-hidden="true" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        ) : (
          <section className="ov-card">
            <div className="ov-card-head">
              <div>
                <h2>Attendance by {root.singular.toLowerCase()}</h2>
                <p>{period.label}</p>
              </div>
            </div>
            {data.departments.length ? (
              <div className="ov-dept-bars">
                {data.departments.map((dep) => {
                  const marks = classAttendance(
                    data.classes.filter((cls) => cls.department_id === dep.id),
                    start,
                    end,
                  );
                  return (
                    <div className="ov-dept-row" key={String(dep.id)}>
                      <span>{String(dep.name)}</span>
                      <div className="ov-dept-track">
                        <i style={{ width: `${marks.rate || 0}%` }} />
                      </div>
                      <strong>{marks.rate == null ? "—" : `${marks.rate.toFixed(1)}%`}</strong>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="ov-empty-box">
                <BookOpen size={24} color="#8a8a86" />
                <strong>Your {root.label.toLowerCase()} will appear here</strong>
                <p>Create your institution structure and assign classes to compare attendance.</p>
                <Link className="ov-inline-cta" href={`${base}/departments`}>
                  Manage structure &amp; batches
                </Link>
              </div>
            )}
          </section>
        )}

        {!teacher && (
          <section className="ov-card">
            <div className="ov-card-head">
              <div>
                <h2>Pending actions</h2>
                <p>Items waiting for review</p>
              </div>
            </div>
            <div className="ov-pending-grid">
              <Link className="ov-pending-tile" href={`${base}/absences`}>
                <div className="ov-pending-top">
                  <span>Absence reasons</span>
                  <FileText size={16} />
                </div>
                <strong>{pending}</strong>
                <small>
                  View explanations <ArrowRight size={12} />
                </small>
              </Link>
              <Link className="ov-pending-tile" href={`${base}/devices`}>
                <div className="ov-pending-top">
                  <span>Device requests</span>
                  <Smartphone size={16} />
                </div>
                <strong>{devices}</strong>
                <small>
                  Pending approval <ArrowRight size={12} />
                </small>
              </Link>
            </div>
          </section>
        )}

        {!teacher && (
          <section className="ov-card">
            <div className="ov-card-head">
              <div>
                <h2>Class sessions</h2>
                <p>{sessionCaption}</p>
              </div>
              <Link href={`${base}/classes`} className="ov-view-all">
                View all <ArrowRight size={13} />
              </Link>
            </div>
            {sessions.length ? (
              <div className="ws-table-wrap">
                <table className="ws-table">
                  <thead>
                    <tr>
                      {!oneDay && <th>Date</th>}
                      <th>Time</th>
                      <th>Class</th>
                      <th>Teacher</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sessions.map((s, i) => (
                      <tr key={`${String(s.class.id)}|${String(s.id ?? i)}`}>
                        {!oneDay && (
                          <td>
                            {new Date(`${String(s.date)}T12:00:00`).toLocaleDateString("en", {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            })}
                          </td>
                        )}
                        <td>{String(s.startTime || "—")}</td>
                        <td>
                          <button className="ws-small-link" onClick={() => onClassOpen(s.class as Row)}>
                            {String((s.class as Row).name)}
                          </button>
                        </td>
                        <td>{String((s.class as Row).teacher_name || "—")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="ov-empty-inline">
                <div className="ov-empty-inline-left">
                  <span className="ov-empty-inline-icon">
                    <CalendarDays size={16} aria-hidden="true" />
                  </span>
                  <div>
                    <strong>No recorded sessions in this period</strong>
                    <small>Your teachers’ saved sessions appear here.</small>
                  </div>
                </div>
              </div>
            )}
          </section>
        )}
      </div>

      {teacher && (
        <section className="ov-actions-section" aria-label="Quick actions">
          <h3 className="ov-section-label">Quick actions</h3>
          <div className="ov-actions-grid">
            <Link className="ov-action-tile" href="/dashboard">
              <span className="ov-action-icon">
                <Users size={18} />
              </span>
              <span className="ov-action-copy">
                <strong>Mark attendance</strong>
                <small>Choose a class and mark today’s sheet</small>
              </span>
              <ArrowRight size={15} className="ov-action-arrow" aria-hidden="true" />
            </Link>
            <Link className="ov-action-tile" href="/dashboard?intent=qr">
              <span className="ov-action-icon">
                <QrCode size={18} />
              </span>
              <span className="ov-action-copy">
                <strong>Start QR session</strong>
                <small>Launch an anti-proxy rotating QR code</small>
              </span>
              <ArrowRight size={15} className="ov-action-arrow" aria-hidden="true" />
            </Link>
            {importClass && (
              <Link
                className="ov-action-tile"
                href={`/dashboard?class=${encodeURIComponent(String(importClass.id))}&intent=import`}
              >
                <span className="ov-action-icon">
                  <Upload size={18} />
                </span>
                <span className="ov-action-copy">
                  <strong>Import roster</strong>
                  <small>Add students via CSV or Excel</small>
                </span>
                <ArrowRight size={15} className="ov-action-arrow" aria-hidden="true" />
              </Link>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

export function TeacherPlanBadge({ data }: { data: WorkspaceData }) {
  return (
    <div className="ref-plan-badge">
      <span>
        <Crown size={22} />
        {data.plan.name || "Free plan"}
      </span>
      <small>
        {data.plan.limits?.max_classes == null
          ? "Unlimited classes"
          : `${data.classes.length} / ${data.plan.limits.max_classes} classes used`}{" "}
        ·{" "}
        {data.plan.limits?.max_students_per_class == null
          ? "Unlimited students"
          : `${data.plan.limits?.max_students_per_class} students per class`}
      </small>
    </div>
  );
}
