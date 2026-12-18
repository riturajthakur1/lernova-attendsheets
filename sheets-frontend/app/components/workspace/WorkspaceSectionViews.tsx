"use client";

import Link from "next/link";
import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Info,
  Mail,
  Pencil,
  Search,
  ShieldCheck,
  Smartphone,
  Users,
} from "lucide-react";
import type { WorkspaceData, WorkspaceRecord as Row } from "@/types/workspace";
import { classStructureLabel, rootLevel } from "@/lib/institution-structure";
import { classAttendance, rowList } from "./WorkspaceOverview";
import "./workspace-views.css";

const text = (value: unknown, fallback = "—") =>
  value == null || value === ""
    ? fallback
    : typeof value === "object"
      ? JSON.stringify(value)
      : String(value);

const initials = (value: unknown) =>
  text(value, "L")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

const deviceLabel = (value: unknown) => {
  if (!value || typeof value !== "object") return text(value, "Device details unavailable");
  const device = value as Row;
  return text(
    device.name,
    [device.browser, device.os, device.device].filter(Boolean).join(" · ") || "Registered device",
  );
};

export function StudentsDirectoryView({
  data,
  periodLabel,
  students,
  depName,
  onViewPerson,
}: {
  data: WorkspaceData;
  periodLabel: string;
  students: Row[];
  depName: (row: Row) => string;
  onViewPerson: (row: Row) => void;
}) {
  const [query, setQuery] = useState("");
  const [riskFilter, setRiskFilter] = useState<"all" | "at-risk" | "on-track">("all");
  const [department, setDepartment] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(0);

  const root = rootLevel(data);
  const threshold =
    typeof data.settings.attendance_threshold === "number" ? data.settings.attendance_threshold : 75;

  const entries = students.map((student) => {
    const email = String(student.email || "");
    const enrolledClasses = data.classes.filter((cls) =>
      rowList(cls.students).some((s) => String(s.email || "") === email),
    );
    const marks = classAttendance(
      enrolledClasses.map((cls) => ({
        ...cls,
        students: rowList(cls.students).filter((s) => String(s.email || "") === email),
      })),
    );
    const roll = text((student.profile as Row | undefined)?.roll_number);
    const status = String(student.status || "active");
    const isAtRisk = marks.rate != null && marks.rate < threshold;
    return {
      student,
      roll,
      status,
      enrolledCount: enrolledClasses.length,
      rate: marks.rate,
      isAtRisk,
    };
  });

  const ratedRates = entries.map((e) => e.rate).filter((r): r is number => r != null);
  const avgRate = ratedRates.length
    ? ratedRates.reduce((sum, r) => sum + r, 0) / ratedRates.length
    : null;
  const atRiskTotal = entries.filter((e) => e.isAtRisk).length;
  const onTrackTotal = entries.filter((e) => e.rate != null && !e.isAtRisk).length;

  const normalizedQuery = query.trim().toLowerCase();
  const filtered = entries
    .filter((item) => {
      if (department && String(item.student.department_id || "") !== department) return false;
      if (statusFilter && item.status !== statusFilter) return false;
      if (riskFilter === "at-risk" && !item.isAtRisk) return false;
      if (riskFilter === "on-track" && (item.rate == null || item.isAtRisk)) return false;
      if (normalizedQuery) {
        const hay = [item.student.name, item.student.email, item.roll]
          .map((v) => String(v || "").toLowerCase())
          .join(" ");
        if (!hay.includes(normalizedQuery)) return false;
      }
      return true;
    })
    .toSorted((a, b) => String(a.student.name || "").localeCompare(String(b.student.name || "")));

  const pageSize = 10;
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const visible = filtered.slice(currentPage * pageSize, currentPage * pageSize + pageSize);
  const hasActiveFilters = Boolean(query || riskFilter !== "all" || department || statusFilter);
  const showDepartment = Boolean(data.user.institution_id);

  return (
    <div className="ws-v2-stack">
      <div className="ws-v2-metrics-3">
        <div className="ov-metric">
          <div className="ov-metric-top">
            <span className="ov-metric-label">Students</span>
            <Users size={16} className="ov-metric-icon" aria-hidden="true" />
          </div>
          <strong className="ov-metric-value">{students.length}</strong>
          <span className="ov-metric-note">Enrolled in this workspace</span>
        </div>

        <div className="ov-metric">
          <div className="ov-metric-top">
            <span className="ov-metric-label">Average attendance</span>
            <CheckCircle2 size={16} className="ov-metric-icon is-emerald" aria-hidden="true" />
          </div>
          <strong className="ov-metric-value">
            {avgRate == null ? "—" : `${avgRate.toFixed(1)}%`}
          </strong>
          <span className="ov-metric-note">{periodLabel}</span>
        </div>

        <div className="ov-metric">
          <div className="ov-metric-top">
            <span className="ov-metric-label">Below threshold</span>
            <AlertTriangle
              size={16}
              className={`ov-metric-icon ${atRiskTotal > 0 ? "is-warn" : ""}`}
              aria-hidden="true"
            />
          </div>
          <strong className="ov-metric-value">{atRiskTotal}</strong>
          <span className="ov-metric-note">Under {threshold}% threshold</span>
        </div>
      </div>

      <section className="ws-v2-card">
        <div className="ws-v2-card-head">
          <div>
            <h2>Student directory</h2>
            <p>
              {filtered.length === students.length
                ? `${students.length} ${students.length === 1 ? "student" : "students"} across enrolled classes`
                : `Showing ${filtered.length} of ${students.length} students`}
            </p>
          </div>
        </div>

        <div className="ws-v2-toolbar">
          <div className="ws-v2-search">
            <Search size={15} aria-hidden="true" />
            <input
              aria-label="Search students"
              placeholder="Search name, roll no., or email…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
            />
          </div>

          <div className="ws-v2-seg" role="group" aria-label="Filter by attendance status">
            <button
              type="button"
              aria-pressed={riskFilter === "all"}
              onClick={() => {
                setRiskFilter("all");
                setPage(0);
              }}
            >
              All <span>{entries.length}</span>
            </button>
            <button
              type="button"
              aria-pressed={riskFilter === "at-risk"}
              onClick={() => {
                setRiskFilter("at-risk");
                setPage(0);
              }}
            >
              At risk <span>{atRiskTotal}</span>
            </button>
            <button
              type="button"
              aria-pressed={riskFilter === "on-track"}
              onClick={() => {
                setRiskFilter("on-track");
                setPage(0);
              }}
            >
              On track <span>{onTrackTotal}</span>
            </button>
          </div>

          {showDepartment && (
            <select
              className="ws-v2-select"
              aria-label={`Filter by ${root.singular.toLowerCase()}`}
              value={department}
              onChange={(e) => {
                setDepartment(e.target.value);
                setPage(0);
              }}
            >
              <option value="">All {root.label.toLowerCase()}</option>
              {data.departments.map((dep) => (
                <option key={String(dep.id)} value={String(dep.id)}>
                  {text(dep.name)}
                </option>
              ))}
            </select>
          )}

          <select
            className="ws-v2-select"
            aria-label="Filter by account status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(0);
            }}
          >
            <option value="">All status</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              className="ws-v2-clear"
              onClick={() => {
                setQuery("");
                setRiskFilter("all");
                setDepartment("");
                setStatusFilter("");
                setPage(0);
              }}
            >
              Clear
            </button>
          )}
        </div>

        {visible.length ? (
          <div className="ws-v2-table-wrap">
            <table className="ws-v2-table">
              <thead>
                <tr>
                  <th scope="col">Student</th>
                  <th scope="col">Roll no.</th>
                  {showDepartment && <th scope="col">{root.singular}</th>}
                  <th scope="col">Classes</th>
                  <th scope="col">Attendance</th>
                  <th scope="col">Status</th>
                  <th scope="col" style={{ textAlign: "right" }}>
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map(({ student, roll, status, enrolledCount, rate, isAtRisk }) => {
                  const statusTone =
                    status === "active"
                      ? "is-active"
                      : /suspend|reject|inactive/.test(status)
                        ? "is-bad"
                        : "is-warn";
                  return (
                    <tr key={String(student.id ?? student.email)}>
                      <td>
                        <button
                          type="button"
                          className="ws-v2-person"
                          onClick={() => onViewPerson(student)}
                        >
                          <span className="ws-v2-avatar">{initials(student.name)}</span>
                          <span className="ws-v2-person-copy">
                            <strong>{text(student.name)}</strong>
                            <small>{text(student.email)}</small>
                          </span>
                        </button>
                      </td>
                      <td>
                        {roll !== "—" ? <code className="ws-v2-mono">{roll}</code> : "—"}
                      </td>
                      {showDepartment && <td>{depName(student)}</td>}
                      <td className="ws-v2-num">{enrolledCount}</td>
                      <td>
                        {rate == null ? (
                          <span className="ov-rate-pill">—</span>
                        ) : (
                          <div className="ws-v2-rate-cell">
                            <div className="ws-v2-bar" aria-hidden="true">
                              <i
                                className={isAtRisk ? "is-warn" : ""}
                                style={{ width: `${Math.min(100, Math.max(0, rate))}%` }}
                              />
                            </div>
                            <span className={`ov-rate-pill ${isAtRisk ? "is-warn" : "is-good"}`}>
                              {rate.toFixed(1)}%
                            </span>
                          </div>
                        )}
                      </td>
                      <td>
                        <span className={`ws-v2-status ${statusTone}`}>
                          <i aria-hidden="true" />
                          {status.replace(/_/g, " ")}
                        </span>
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <div className="ws-v2-row-actions">
                          <button
                            type="button"
                            className="ws-v2-ghost-btn"
                            onClick={() => onViewPerson(student)}
                          >
                            Profile <ArrowRight size={13} aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ padding: 20 }}>
            <div className="ov-empty-box">
              <Users size={24} color="#8a8a86" />
              <strong>{students.length ? "No matching students" : "No students enrolled yet"}</strong>
              <p>
                {students.length
                  ? "Try clearing your search or attendance filter."
                  : "Students will appear here as soon as they join your classes."}
              </p>
            </div>
          </div>
        )}

        {filtered.length > pageSize && (
          <div className="ws-v2-pagination">
            <span>
              Showing {currentPage * pageSize + 1}–{Math.min(filtered.length, (currentPage + 1) * pageSize)} of{" "}
              {filtered.length}
            </span>
            <div className="ws-v2-page-btns">
              <button
                type="button"
                aria-label="Previous page"
                disabled={currentPage === 0}
                onClick={() => setPage(currentPage - 1)}
              >
                ‹
              </button>
              {Array.from({ length: Math.min(5, pageCount) }, (_, i) => {
                const value =
                  Math.min(Math.max(currentPage - 2, 0), Math.max(pageCount - 5, 0)) + i;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-current={value === currentPage ? "page" : undefined}
                    onClick={() => setPage(value)}
                  >
                    {value + 1}
                  </button>
                );
              })}
              <button
                type="button"
                aria-label="Next page"
                disabled={currentPage >= pageCount - 1}
                onClick={() => setPage(currentPage + 1)}
              >
                ›
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export function AttendanceHubView({
  data,
  periodLabel,
  isManager,
  isTeacher,
  teacherName,
  depName,
  onViewClass,
  onEditClass,
}: {
  data: WorkspaceData;
  periodLabel: string;
  isManager: boolean;
  isTeacher: boolean;
  teacherName: (row: Row) => string;
  depName: (row: Row) => string;
  onViewClass: (row: Row) => void;
  onEditClass?: (row: Row) => void;
}) {
  const [query, setQuery] = useState("");
  const [healthFilter, setHealthFilter] = useState<"all" | "at-risk" | "on-track">("all");
  const [sort, setSort] = useState<"asc" | "rate-asc" | "rate-desc">("asc");

  const threshold =
    typeof data.settings.attendance_threshold === "number" ? data.settings.attendance_threshold : 75;
  const overall = classAttendance(data.classes);

  const classEntries = data.classes.map((cls) => {
    const marks = classAttendance([cls]);
    const studentCount = rowList(cls.students).length;
    const structureLabel = classStructureLabel(cls);
    const assignedTeacher = teacherName(cls);
    const departmentLabel = depName(cls);
    const isAtRisk = marks.rate != null && marks.rate < threshold;
    return {
      cls,
      marks,
      studentCount,
      structureLabel,
      assignedTeacher,
      departmentLabel,
      isAtRisk,
    };
  });

  const atRiskTotal = classEntries.filter((e) => e.isAtRisk).length;
  const onTrackTotal = classEntries.filter((e) => e.marks.rate != null && !e.isAtRisk).length;
  const normalizedQuery = query.trim().toLowerCase();

  const filtered = classEntries
    .filter((entry) => {
      if (healthFilter === "at-risk" && !entry.isAtRisk) return false;
      if (healthFilter === "on-track" && (entry.marks.rate == null || entry.isAtRisk)) return false;
      if (normalizedQuery) {
        const hay = [
          entry.cls.name,
          entry.cls.subject,
          entry.cls.code,
          entry.assignedTeacher,
          entry.departmentLabel,
          entry.structureLabel,
        ]
          .map((v) => String(v || "").toLowerCase())
          .join(" ");
        if (!hay.includes(normalizedQuery)) return false;
      }
      return true;
    })
    .toSorted((a, b) => {
      if (sort === "rate-asc") {
        if (a.marks.rate == null && b.marks.rate == null) return 0;
        if (a.marks.rate == null) return 1;
        if (b.marks.rate == null) return -1;
        return a.marks.rate - b.marks.rate;
      }
      if (sort === "rate-desc") {
        if (a.marks.rate == null && b.marks.rate == null) return 0;
        if (a.marks.rate == null) return 1;
        if (b.marks.rate == null) return -1;
        return b.marks.rate - a.marks.rate;
      }
      return String(a.cls.name || "").localeCompare(String(b.cls.name || ""));
    });

  const hasActiveFilters = Boolean(query || healthFilter !== "all" || sort !== "asc");

  return (
    <div className="ws-v2-stack">
      <div className="ov-metrics">
        <div className="ov-metric">
          <div className="ov-metric-top">
            <span className="ov-metric-label">Overall attendance</span>
            <CheckCircle2 size={16} className="ov-metric-icon is-emerald" aria-hidden="true" />
          </div>
          <strong className="ov-metric-value">
            {overall.rate == null ? "—" : `${overall.rate.toFixed(1)}%`}
          </strong>
          <span className="ov-metric-note">{periodLabel}</span>
        </div>

        <div className="ov-metric">
          <div className="ov-metric-top">
            <span className="ov-metric-label">Present</span>
            <ClipboardList size={16} className="ov-metric-icon" aria-hidden="true" />
          </div>
          <strong className="ov-metric-value">{overall.P}</strong>
          <span className="ov-metric-note">On-time check-ins</span>
        </div>

        <div className="ov-metric">
          <div className="ov-metric-top">
            <span className="ov-metric-label">Late</span>
            <ClipboardList size={16} className="ov-metric-icon" aria-hidden="true" />
          </div>
          <strong className="ov-metric-value">{overall.L}</strong>
          <span className="ov-metric-note">Counted as attended</span>
        </div>

        <div className="ov-metric">
          <div className="ov-metric-top">
            <span className="ov-metric-label">Absent</span>
            <AlertTriangle
              size={16}
              className={`ov-metric-icon ${overall.A > 0 ? "is-warn" : ""}`}
              aria-hidden="true"
            />
          </div>
          <strong className="ov-metric-value">{overall.A}</strong>
          <span className="ov-metric-note">
            Across {overall.dates.length} recorded{" "}
            {overall.dates.length === 1 ? "day" : "days"}
          </span>
        </div>
      </div>

      {isManager && (
        <div className="ws-v2-banner" role="status">
          <Info size={16} aria-hidden="true" />
          <span>
            Administrators can inspect saved attendance across classes here. Teachers mark live
            sheets and QR sessions in their classroom.
          </span>
        </div>
      )}

      <section className="ws-v2-card">
        <div className="ws-v2-card-head">
          <div>
            <h2>Attendance by class</h2>
            <p>
              {periodLabel} · {data.classes.length}{" "}
              {data.classes.length === 1 ? "class" : "classes"}
            </p>
          </div>
        </div>

        <div className="ws-v2-toolbar">
          <div className="ws-v2-search">
            <Search size={15} aria-hidden="true" />
            <input
              aria-label="Search class attendance"
              placeholder="Search class, teacher, or code…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div className="ws-v2-seg" role="group" aria-label="Filter classes by threshold">
            <button
              type="button"
              aria-pressed={healthFilter === "all"}
              onClick={() => setHealthFilter("all")}
            >
              All <span>{classEntries.length}</span>
            </button>
            <button
              type="button"
              aria-pressed={healthFilter === "at-risk"}
              onClick={() => setHealthFilter("at-risk")}
            >
              Below {threshold}% <span>{atRiskTotal}</span>
            </button>
            <button
              type="button"
              aria-pressed={healthFilter === "on-track"}
              onClick={() => setHealthFilter("on-track")}
            >
              On track <span>{onTrackTotal}</span>
            </button>
          </div>

          <select
            className="ws-v2-select"
            aria-label="Sort classes"
            value={sort}
            onChange={(e) => setSort(e.target.value as "asc" | "rate-asc" | "rate-desc")}
          >
            <option value="asc">Name (A–Z)</option>
            <option value="rate-asc">Lowest attendance</option>
            <option value="rate-desc">Highest attendance</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              className="ws-v2-clear"
              onClick={() => {
                setQuery("");
                setHealthFilter("all");
                setSort("asc");
              }}
            >
              Clear
            </button>
          )}
        </div>

        {filtered.length ? (
          <div className="ws-v2-table-wrap">
            <table className="ws-v2-table">
              <thead>
                <tr>
                  <th scope="col">Class</th>
                  <th scope="col">Teacher</th>
                  <th scope="col">Students</th>
                  <th scope="col">Breakdown</th>
                  <th scope="col">Attendance</th>
                  <th scope="col" style={{ textAlign: "right" }}>
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(({ cls, marks, studentCount, structureLabel, assignedTeacher, isAtRisk }) => {
                  const trimmedStructure =
                    structureLabel && cls.name && structureLabel.endsWith(` / ${String(cls.name)}`)
                      ? structureLabel.slice(0, -(` / ${String(cls.name)}`.length))
                      : structureLabel;
                  const compactStructure = trimmedStructure
                    ? trimmedStructure
                        .split(" / ")
                        .filter((part, idx, arr) => idx === 0 || idx === arr.length - 1)
                        .join(" · ")
                    : "";
                  const metaParts = [
                    compactStructure || (cls.subject ? String(cls.subject) : ""),
                    cls.code ? String(cls.code) : "",
                  ].filter(Boolean);
                  const subline = metaParts.join(" · ");
                  return (
                    <tr key={String(cls.id)}>
                      <td>
                        <button
                          type="button"
                          className="ws-v2-class-link"
                          onClick={() => onViewClass(cls)}
                        >
                          {text(cls.name)}
                        </button>
                        {subline && (
                          <span className="ws-v2-subline" title={trimmedStructure || subline}>
                            {subline}
                          </span>
                        )}
                      </td>
                      <td>
                        <div className="ws-v2-person">
                          <span className="ws-v2-avatar">{initials(assignedTeacher)}</span>
                          <span className="ws-v2-person-copy">
                            <strong>{assignedTeacher}</strong>
                          </span>
                        </div>
                      </td>
                      <td className="ws-v2-num">{studentCount}</td>
                      <td>
                        <div className="ws-v2-breakdown" title="Present · Late · Absent">
                          <span>
                            <i className="ws-v2-dot is-present" aria-hidden="true" />
                            {marks.P} P
                          </span>
                          <span>
                            <i className="ws-v2-dot is-late" aria-hidden="true" />
                            {marks.L} L
                          </span>
                          <span>
                            <i className="ws-v2-dot is-absent" aria-hidden="true" />
                            {marks.A} A
                          </span>
                        </div>
                      </td>
                      <td>
                        {marks.rate == null ? (
                          <span className="ov-rate-pill">—</span>
                        ) : (
                          <div className="ws-v2-rate-cell">
                            <div className="ws-v2-bar" aria-hidden="true">
                              <i
                                className={isAtRisk ? "is-warn" : ""}
                                style={{ width: `${Math.min(100, Math.max(0, marks.rate))}%` }}
                              />
                            </div>
                            <span className={`ov-rate-pill ${isAtRisk ? "is-warn" : "is-good"}`}>
                              {marks.rate.toFixed(1)}%
                            </span>
                          </div>
                        )}
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <div className="ws-v2-row-actions">
                          {isTeacher && (
                            <Link
                              className="ws-v2-primary-chip"
                              href={`/dashboard?class=${encodeURIComponent(String(cls.id))}`}
                            >
                              Mark
                            </Link>
                          )}
                          <button
                            type="button"
                            className="ws-v2-ghost-btn"
                            onClick={() => onViewClass(cls)}
                          >
                            Details <ArrowRight size={13} aria-hidden="true" />
                          </button>
                          {onEditClass && (
                            <button
                              type="button"
                              aria-label={`Edit ${text(cls.name)}`}
                              className="ws-v2-icon-btn"
                              onClick={() => onEditClass(cls)}
                            >
                              <Pencil size={14} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ padding: 20 }}>
            <div className="ov-empty-box">
              <BookOpen size={24} color="#8a8a86" />
              <strong>
                {data.classes.length ? "No matching classes" : "No classes recorded yet"}
              </strong>
              <p>
                {data.classes.length
                  ? "Adjust your search or filter to see attendance across classes."
                  : "Create or join a class to view attendance breakdowns here."}
              </p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

const absenceStatusMeta = (status: string) => {
  switch (status) {
    case "acknowledged":
      return { label: "Acknowledged", tone: "is-active" };
    case "rejected":
      return { label: "Rejected", tone: "is-bad" };
    case "submitted":
      return { label: "Submitted", tone: "is-warn" };
    case "clarification_requested":
      return { label: "Clarification", tone: "is-warn" };
    default:
      return { label: "Pending", tone: "is-warn" };
  }
};

export function AbsencesQueueView({
  absences,
  classes,
  periodLabel,
  onReview,
}: {
  absences: Row[];
  classes: Row[];
  periodLabel: string;
  onReview: (row: Row) => void;
}) {
  const [statusFilter, setStatusFilter] = useState("all");
  const [classFilter, setClassFilter] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);

  const awaitingCount = absences.filter((row) =>
    ["submitted", "clarification_requested"].includes(String(row.status || "")),
  ).length;
  const pendingCount = absences.filter((row) => String(row.status || "pending") === "pending").length;
  const resolvedCount = absences.filter((row) =>
    ["acknowledged", "rejected"].includes(String(row.status || "")),
  ).length;

  const statusCounts = {
    all: absences.length,
    pending: pendingCount,
    submitted: absences.filter((row) => row.status === "submitted").length,
    clarification_requested: absences.filter((row) => row.status === "clarification_requested").length,
    acknowledged: absences.filter((row) => row.status === "acknowledged").length,
    rejected: absences.filter((row) => row.status === "rejected").length,
  };

  const normalizedQuery = query.trim().toLowerCase();
  const filtered = absences.filter((row) => {
    const status = String(row.status || "pending");
    if (statusFilter !== "all" && status !== statusFilter) return false;
    if (classFilter && String(row.class_id || "") !== classFilter) return false;
    if (dateFilter && String(row.date || "") !== dateFilter) return false;
    if (normalizedQuery) {
      const hay = [
        row.student_name,
        row.student_email,
        row.class_name,
        row.session_name,
        row.reason,
      ]
        .map((v) => String(v || "").toLowerCase())
        .join(" ");
      if (!hay.includes(normalizedQuery)) return false;
    }
    return true;
  });

  const pageSize = 10;
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const visible = filtered.slice(currentPage * pageSize, currentPage * pageSize + pageSize);
  const hasActiveFilters = Boolean(
    query || statusFilter !== "all" || classFilter || dateFilter,
  );

  const pills = [
    { id: "all", label: "All", count: statusCounts.all },
    { id: "pending", label: "Pending", count: statusCounts.pending },
    { id: "submitted", label: "Submitted", count: statusCounts.submitted },
    { id: "clarification_requested", label: "Clarification", count: statusCounts.clarification_requested },
    { id: "acknowledged", label: "Acknowledged", count: statusCounts.acknowledged },
    { id: "rejected", label: "Rejected", count: statusCounts.rejected },
  ];

  return (
    <div className="ws-v2-stack">
      <div className="ov-metrics">
        <div className="ov-metric">
          <div className="ov-metric-top">
            <span className="ov-metric-label">Total records</span>
            <Mail size={16} className="ov-metric-icon" aria-hidden="true" />
          </div>
          <strong className="ov-metric-value">{absences.length}</strong>
          <span className="ov-metric-note">{periodLabel}</span>
        </div>

        <div className="ov-metric">
          <div className="ov-metric-top">
            <span className="ov-metric-label">Awaiting review</span>
            <AlertTriangle
              size={16}
              className={`ov-metric-icon ${awaitingCount > 0 ? "is-warn" : ""}`}
              aria-hidden="true"
            />
          </div>
          <strong className="ov-metric-value">{awaitingCount}</strong>
          <span className="ov-metric-note">Submitted for decision</span>
        </div>

        <div className="ov-metric">
          <div className="ov-metric-top">
            <span className="ov-metric-label">Pending student</span>
            <Clock3 size={16} className="ov-metric-icon" aria-hidden="true" />
          </div>
          <strong className="ov-metric-value">{pendingCount}</strong>
          <span className="ov-metric-note">Waiting for explanation</span>
        </div>

        <div className="ov-metric">
          <div className="ov-metric-top">
            <span className="ov-metric-label">Resolved</span>
            <CheckCircle2 size={16} className="ov-metric-icon is-emerald" aria-hidden="true" />
          </div>
          <strong className="ov-metric-value">{resolvedCount}</strong>
          <span className="ov-metric-note">Acknowledged or rejected</span>
        </div>
      </div>

      <section className="ws-v2-card">
        <div className="ws-v2-card-head">
          <div>
            <h2>Absence review queue</h2>
            <p>Reasons explain an absence; they do not change the saved attendance status.</p>
          </div>
        </div>

        <div className="ws-v2-toolbar">
          <div className="ws-v2-search">
            <Search size={15} aria-hidden="true" />
            <input
              aria-label="Search absence records"
              placeholder="Search student, class, or reason…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
            />
          </div>

          <div className="ws-v2-seg-wrap">
            <div className="ws-v2-seg" role="group" aria-label="Filter by absence status">
              {pills.map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  aria-pressed={statusFilter === pill.id}
                  onClick={() => {
                    setStatusFilter(pill.id);
                    setPage(0);
                  }}
                >
                  {pill.label} <span>{pill.count}</span>
                </button>
              ))}
            </div>
          </div>

          <select
            className="ws-v2-select"
            aria-label="Filter absence class"
            value={classFilter}
            onChange={(e) => {
              setClassFilter(e.target.value);
              setPage(0);
            }}
          >
            <option value="">All classes</option>
            {classes.map((cls) => (
              <option value={String(cls.id)} key={String(cls.id)}>
                {text(cls.name)}
              </option>
            ))}
          </select>

          <input
            className="ws-v2-date"
            aria-label="Filter absence date"
            type="date"
            value={dateFilter}
            onChange={(e) => {
              setDateFilter(e.target.value);
              setPage(0);
            }}
          />

          {hasActiveFilters && (
            <button
              type="button"
              className="ws-v2-clear"
              onClick={() => {
                setQuery("");
                setStatusFilter("all");
                setClassFilter("");
                setDateFilter("");
                setPage(0);
              }}
            >
              Clear
            </button>
          )}
        </div>

        {visible.length ? (
          <div className="ws-v2-table-wrap">
            <table className="ws-v2-table">
              <thead>
                <tr>
                  <th scope="col">Student</th>
                  <th scope="col">Class</th>
                  <th scope="col">Date</th>
                  <th scope="col">Reason</th>
                  <th scope="col">Status</th>
                  <th scope="col" style={{ textAlign: "right" }}>
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row, index) => {
                  const meta = absenceStatusMeta(String(row.status || "pending"));
                  const reasonText = text(row.reason, "");
                  const displayDate = row.date
                    ? new Date(`${String(row.date)}T12:00:00`).toLocaleDateString("en", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })
                    : "—";
                  return (
                    <tr key={String(row.id ?? index)}>
                      <td>
                        <div className="ws-v2-person">
                          <span className="ws-v2-avatar">{initials(row.student_name)}</span>
                          <span className="ws-v2-person-copy">
                            <strong>{text(row.student_name)}</strong>
                            {row.student_email ? <small>{text(row.student_email)}</small> : null}
                          </span>
                        </div>
                      </td>
                      <td>
                        <span className="ws-v2-class-link" style={{ cursor: "default" }}>
                          {text(row.class_name)}
                        </span>
                        {row.session_name ? (
                          <span className="ws-v2-subline">{text(row.session_name)}</span>
                        ) : null}
                      </td>
                      <td className="ws-v2-num">{displayDate}</td>
                      <td>
                        <span
                          className={`ws-v2-reason ${reasonText ? "" : "is-empty"}`.trim()}
                          title={reasonText || undefined}
                        >
                          {reasonText || "Not submitted"}
                        </span>
                      </td>
                      <td>
                        <span className={`ws-v2-status ${meta.tone}`}>
                          <i aria-hidden="true" />
                          {meta.label}
                        </span>
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <div className="ws-v2-row-actions">
                          <button
                            type="button"
                            className="ws-v2-ghost-btn"
                            onClick={() => onReview(row)}
                          >
                            Review <ArrowRight size={13} aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ padding: 20 }}>
            <div className="ov-empty-box">
              <Mail size={24} color="#8a8a86" />
              <strong>
                {absences.length ? "No matching absence reasons" : "No absence reasons in this period"}
              </strong>
              <p>
                {absences.length
                  ? "Try clearing your search or choosing another status filter."
                  : "Submitted explanations from absent students will appear here."}
              </p>
            </div>
          </div>
        )}

        {filtered.length > pageSize && (
          <div className="ws-v2-pagination">
            <span>
              Showing {currentPage * pageSize + 1}–
              {Math.min(filtered.length, (currentPage + 1) * pageSize)} of {filtered.length}
            </span>
            <div className="ws-v2-page-btns">
              <button
                type="button"
                aria-label="Previous page"
                disabled={currentPage === 0}
                onClick={() => setPage(currentPage - 1)}
              >
                ‹
              </button>
              {Array.from({ length: Math.min(5, pageCount) }, (_, i) => {
                const value =
                  Math.min(Math.max(currentPage - 2, 0), Math.max(pageCount - 5, 0)) + i;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-current={value === currentPage ? "page" : undefined}
                    onClick={() => setPage(value)}
                  >
                    {value + 1}
                  </button>
                );
              })}
              <button
                type="button"
                aria-label="Next page"
                disabled={currentPage >= pageCount - 1}
                onClick={() => setPage(currentPage + 1)}
              >
                ›
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export function DevicesQueueView({
  devices,
  onReviewDevice,
}: {
  devices: Row[];
  onReviewDevice: (row: Row) => void;
}) {
  const [statusFilter, setStatusFilter] = useState("pending");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);

  const pendingCount = devices.filter((row) => row.status === "pending").length;
  const approvedCount = devices.filter((row) => row.status === "approved").length;
  const rejectedCount = devices.filter((row) => row.status === "rejected").length;

  const normalizedQuery = query.trim().toLowerCase();
  const filtered = devices.filter((row) => {
    const status = String(row.status || "pending");
    if (statusFilter !== "all" && status !== statusFilter) return false;
    if (normalizedQuery) {
      const hay = [row.student_name, row.student_email, deviceLabel(row.device_info), row.device_id]
        .map((v) => String(v || "").toLowerCase())
        .join(" ");
      if (!hay.includes(normalizedQuery)) return false;
    }
    return true;
  });

  const pageSize = 10;
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const visible = filtered.slice(currentPage * pageSize, currentPage * pageSize + pageSize);
  const hasActiveFilters = Boolean(query || statusFilter !== "pending");

  const tabs = [
    { id: "pending", label: "Pending", count: pendingCount },
    { id: "approved", label: "Approved", count: approvedCount },
    { id: "rejected", label: "Rejected", count: rejectedCount },
    { id: "all", label: "All", count: devices.length },
  ];

  return (
    <div className="ws-v2-stack">
      <div className="ws-v2-metrics-3">
        <div className="ov-metric">
          <div className="ov-metric-top">
            <span className="ov-metric-label">Pending requests</span>
            <AlertTriangle
              size={16}
              className={`ov-metric-icon ${pendingCount > 0 ? "is-warn" : ""}`}
              aria-hidden="true"
            />
          </div>
          <strong className="ov-metric-value">{pendingCount}</strong>
          <span className="ov-metric-note">Waiting for approver</span>
        </div>

        <div className="ov-metric">
          <div className="ov-metric-top">
            <span className="ov-metric-label">Approved devices</span>
            <ShieldCheck size={16} className="ov-metric-icon is-emerald" aria-hidden="true" />
          </div>
          <strong className="ov-metric-value">{approvedCount}</strong>
          <span className="ov-metric-note">Authorised for attendance</span>
        </div>

        <div className="ov-metric">
          <div className="ov-metric-top">
            <span className="ov-metric-label">Rejected</span>
            <Smartphone size={16} className="ov-metric-icon" aria-hidden="true" />
          </div>
          <strong className="ov-metric-value">{rejectedCount}</strong>
          <span className="ov-metric-note">Declined requests</span>
        </div>
      </div>

      <div className="ws-v2-banner" role="status">
        <Info size={16} aria-hidden="true" />
        <span>
          Approved devices can be used for attendance. Only the teacher or branch administrator
          assigned to each request can decide.
        </span>
      </div>

      <section className="ws-v2-card">
        <div className="ws-v2-card-head">
          <div>
            <h2>Device approval requests</h2>
            <p>
              {filtered.length} {filtered.length === 1 ? "request" : "requests"} shown
            </p>
          </div>
        </div>

        <div className="ws-v2-toolbar">
          <div className="ws-v2-search">
            <Search size={15} aria-hidden="true" />
            <input
              aria-label="Search device requests"
              placeholder="Search student or device…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
            />
          </div>

          <div className="ws-v2-seg" role="group" aria-label="Filter device status">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                aria-pressed={statusFilter === tab.id}
                onClick={() => {
                  setStatusFilter(tab.id);
                  setPage(0);
                }}
              >
                {tab.label} <span>{tab.count}</span>
              </button>
            ))}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              className="ws-v2-clear"
              onClick={() => {
                setQuery("");
                setStatusFilter("pending");
                setPage(0);
              }}
            >
              Clear
            </button>
          )}
        </div>

        {visible.length ? (
          <div className="ws-v2-table-wrap">
            <table className="ws-v2-table">
              <thead>
                <tr>
                  <th scope="col">Student</th>
                  <th scope="col">Device</th>
                  <th scope="col">Requested</th>
                  <th scope="col">Status</th>
                  <th scope="col" style={{ textAlign: "right" }}>
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row, index) => {
                  const status = String(row.status || "pending");
                  const tone =
                    status === "approved"
                      ? "is-active"
                      : status === "rejected"
                        ? "is-bad"
                        : "is-warn";
                  const requestedDate = text(row.created_at).split("T")[0];
                  return (
                    <tr key={String(row.id ?? index)}>
                      <td>
                        <div className="ws-v2-person">
                          <span className="ws-v2-avatar">{initials(row.student_name)}</span>
                          <span className="ws-v2-person-copy">
                            <strong>{text(row.student_name)}</strong>
                            {row.student_email ? <small>{text(row.student_email)}</small> : null}
                          </span>
                        </div>
                      </td>
                      <td>
                        <span className="ws-v2-reason" title={deviceLabel(row.device_info)}>
                          {deviceLabel(row.device_info)}
                        </span>
                      </td>
                      <td className="ws-v2-num">{requestedDate}</td>
                      <td>
                        <span className={`ws-v2-status ${tone}`}>
                          <i aria-hidden="true" />
                          {status.replace(/_/g, " ")}
                        </span>
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <div className="ws-v2-row-actions">
                          {status === "pending" && (
                            <button
                              type="button"
                              className="ws-v2-ghost-btn"
                              onClick={() => onReviewDevice(row)}
                            >
                              Review request <ArrowRight size={13} aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ padding: 20 }}>
            <div className="ov-empty-box">
              <Smartphone size={24} color="#8a8a86" />
              <strong>
                {devices.length ? `No ${statusFilter === "all" ? "" : `${statusFilter} `}device requests` : "No device requests yet"}
              </strong>
              <p>
                {devices.length
                  ? "Switch status tabs or clear your search to view other device records."
                  : "Device approval requests from your students will appear here."}
              </p>
            </div>
          </div>
        )}

        {filtered.length > pageSize && (
          <div className="ws-v2-pagination">
            <span>
              Showing {currentPage * pageSize + 1}–
              {Math.min(filtered.length, (currentPage + 1) * pageSize)} of {filtered.length}
            </span>
            <div className="ws-v2-page-btns">
              <button
                type="button"
                aria-label="Previous page"
                disabled={currentPage === 0}
                onClick={() => setPage(currentPage - 1)}
              >
                ‹
              </button>
              {Array.from({ length: Math.min(5, pageCount) }, (_, i) => {
                const value =
                  Math.min(Math.max(currentPage - 2, 0), Math.max(pageCount - 5, 0)) + i;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-current={value === currentPage ? "page" : undefined}
                    onClick={() => setPage(value)}
                  >
                    {value + 1}
                  </button>
                );
              })}
              <button
                type="button"
                aria-label="Next page"
                disabled={currentPage >= pageCount - 1}
                onClick={() => setPage(currentPage + 1)}
              >
                ›
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
