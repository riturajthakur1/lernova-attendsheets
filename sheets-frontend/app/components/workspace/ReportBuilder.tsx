"use client";

import { useEffect, useRef, useState } from "react";
import type { WorkspaceDateRange } from "@/lib/workspace-period";
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Download,
  FileBarChart,
  Info,
  Users,
} from "lucide-react";
import { downloadCsv, downloadReportPdf, workspaceApi } from "@/lib/workspace-api";
import type { WorkspaceData, WorkspaceRecord as Row } from "@/types/workspace";
import {
  attendanceReportRows,
  batchesFor,
  rootLevel,
  semestersFor,
  structureFor,
  unitPath,
} from "@/lib/institution-structure";
import "./workspace-views.css";

type Report = {
  rows: Row[];
  trend: { date: string; rate: number | null }[];
  summary: {
    present: number;
    absent: number;
    late: number;
    marks: number;
    students: number;
    classes: number;
  };
};

const dateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;

export default function ReportBuilder({
  data,
  token,
  period: selectedPeriod,
}: {
  data: WorkspaceData;
  token: string | null;
  period?: WorkspaceDateRange;
}) {
  const [filters, setFilters] = useState({
    department_id: "",
    batch_id: "",
    semester_id: "",
    teacher_id: "",
    class_id: "",
    start_date: "",
    end_date: "",
  });
  const [result, setResult] = useState<{ key: string; report: Report } | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [period, setPeriod] = useState("all");

  const activeFilters = {
    ...filters,
    ...(selectedPeriod
      ? { start_date: selectedPeriod.start_date, end_date: selectedPeriod.end_date }
      : {}),
  };
  const queryKey = JSON.stringify(activeFilters);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => {
    request.current?.abort();
  }, [queryKey, token]);

  const report = result?.key === queryKey ? result.report : null;
  const busy = busyKey === queryKey;
  const structure = structureFor(data);
  const root = rootLevel(data);
  const batches = batchesFor(data, filters.department_id);
  const semesters = semestersFor(data, filters.batch_id, filters.department_id);
  const threshold =
    typeof data.settings.attendance_threshold === "number" ? data.settings.attendance_threshold : 75;
  const manager = ["owner", "hod"].includes(data.user.role);
  const allowed = manager || data.settings.allow_teacher_exports !== false;

  function update(key: keyof typeof filters, value: string) {
    setFilters({
      ...filters,
      ...(key === "department_id"
        ? { batch_id: "", semester_id: "", teacher_id: "", class_id: "" }
        : key === "batch_id"
          ? { semester_id: "", class_id: "" }
          : key === "teacher_id" || key === "semester_id"
            ? { class_id: "" }
            : {}),
      [key]: value,
    });
    setResult(null);
    setError("");
    setPeriod("custom");
  }

  function range(value: string) {
    const end = new Date();
    const start = new Date();
    if (value === "month") start.setDate(1);
    else start.setDate(start.getDate() - (value === "7" ? 6 : 29));
    setFilters({ ...filters, start_date: dateKey(start), end_date: dateKey(end) });
    setPeriod(value);
    setResult(null);
    setError("");
  }

  async function generate(e: React.FormEvent) {
    e.preventDefault();
    if (!allowed || busy) return;
    if (
      activeFilters.start_date &&
      activeFilters.end_date &&
      activeFilters.start_date > activeFilters.end_date
    ) {
      setError("The end date must be on or after the start date.");
      return;
    }
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusyKey(queryKey);
    setError("");
    try {
      const params = new URLSearchParams(
        Object.entries(activeFilters).filter(([, value]) => value),
      );
      const value = await workspaceApi<Report>(`/enterprise/reports?${params}`, token, {
        signal: controller.signal,
      });
      if (!controller.signal.aborted) setResult({ key: queryKey, report: value });
    } catch (err) {
      if (!controller.signal.aborted)
        setError(err instanceof Error ? err.message : "Unable to generate report.");
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusyKey(null);
      }
    }
  }

  async function pdf() {
    if (!report) return;
    setExporting(true);
    setError("");
    try {
      await downloadReportPdf(
        attendanceReportRows(report.rows),
        "Attendance report",
        data.plan.limits?.custom_pdf_branding
          ? {
              institutionName: String(data.institution?.name || ""),
              title: String(data.settings.pdf_title || "Attendance report"),
              footer: String(data.settings.pdf_footer || ""),
            }
          : undefined,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to export PDF.");
    } finally {
      setExporting(false);
    }
  }

  async function excel() {
    if (!report) return;
    setExporting(true);
    setError("");
    try {
      const XLSX = await import("xlsx");
      const sheet = XLSX.utils.json_to_sheet(attendanceReportRows(report.rows));
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, sheet, "Attendance");
      XLSX.writeFile(book, "lernova-attendance-report.xlsx");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to export Excel file.");
    } finally {
      setExporting(false);
    }
  }

  const marks = report?.summary.marks || 0;
  const rate = marks
    ? (((report!.summary.present + report!.summary.late) * 100) / marks).toFixed(1)
    : null;
  const validTrend = report?.trend.filter((day) => day.rate != null) || [];
  const plotPts = validTrend.map((day, i) => {
    const x =
      validTrend.length === 1 ? 390 : 56 + i * (688 / (validTrend.length - 1));
    const y = 186 - Number(day.rate) * 1.48;
    return {
      date: day.date,
      rate: Number(day.rate),
      x,
      y,
      label: new Date(`${day.date}T12:00:00`).toLocaleDateString("en", {
        day: "numeric",
        month: "short",
      }),
    };
  });
  const plottedLine = plotPts.map((p) => `${p.x},${p.y}`).join(" ");

  return (
    <div className="ws-v2-stack">
      {error && (
        <div className="ws-v2-banner is-error" role="alert">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {!allowed && (
        <div className="ws-v2-banner is-warn" role="status">
          <Info size={16} aria-hidden="true" />
          <span>
            Your institution has restricted teacher report exports. Ask your administrator for an
            institution report.
          </span>
        </div>
      )}

      <section className="ws-v2-card">
        <div className="ws-v2-card-head">
          <div>
            <h2>Build attendance report</h2>
            <p>
              {selectedPeriod
                ? `Report period · ${selectedPeriod.label}. Use the selector above to change dates.`
                : "Filter by class, batch, or date range to generate an attendance report."}
            </p>
          </div>
        </div>

        <form className="rep-form" onSubmit={generate}>
          <fieldset disabled={busy || !allowed} className="rep-fieldset">
            <div className="rep-grid">
              {manager && (
                <>
                  <label className="rep-field">
                    <span>{root.singular}</span>
                    <select
                      className="ws-v2-select"
                      value={filters.department_id}
                      onChange={(e) => update("department_id", e.target.value)}
                    >
                      <option value="">All {root.label.toLowerCase()}</option>
                      {data.departments.map((dep) => (
                        <option key={String(dep.id)} value={String(dep.id)}>
                          {String(dep.name)}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="rep-field">
                    <span>Teacher</span>
                    <select
                      className="ws-v2-select"
                      value={filters.teacher_id}
                      onChange={(e) => update("teacher_id", e.target.value)}
                    >
                      <option value="">All teachers</option>
                      {data.teachers
                        .filter((row) => !filters.department_id || row.department_id === filters.department_id)
                        .map((person) => (
                          <option key={String(person.id)} value={String(person.id)}>
                            {String(person.name)}
                          </option>
                        ))}
                    </select>
                  </label>
                </>
              )}

              {structure && (
                <label className="rep-field">
                  <span>Batch</span>
                  <select
                    className="ws-v2-select"
                    value={filters.batch_id}
                    onChange={(e) => update("batch_id", e.target.value)}
                  >
                    <option value="">All batches</option>
                    {batches.map((batch) => (
                      <option key={batch.id} value={batch.id}>
                        {unitPath(batch.id, structure.units, data.departments)
                          .map((node) => String(node.name))
                          .join(" → ")}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {structure?.levels.some((level) => level.kind === "semester") && (
                <label className="rep-field">
                  <span>Semester</span>
                  <select
                    className="ws-v2-select"
                    value={filters.semester_id}
                    onChange={(e) => update("semester_id", e.target.value)}
                  >
                    <option value="">All semesters</option>
                    {semesters.map((semester) => (
                      <option key={semester.id} value={semester.id}>
                        {unitPath(semester.id, structure.units, data.departments)
                          .map((node) => String(node.name))
                          .join(" → ")}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="rep-field">
                <span>Class</span>
                <select
                  className="ws-v2-select"
                  value={filters.class_id}
                  onChange={(e) => update("class_id", e.target.value)}
                >
                  <option value="">All classes</option>
                  {data.classes
                    .filter(
                      (cls) =>
                        (!filters.department_id || cls.department_id === filters.department_id) &&
                        (!filters.teacher_id || cls.teacher_id === filters.teacher_id) &&
                        (!filters.batch_id || cls.batch_id === filters.batch_id) &&
                        (!filters.semester_id || cls.semester_id === filters.semester_id),
                    )
                    .map((cls) => (
                      <option key={String(cls.id)} value={String(cls.id)}>
                        {String(cls.name)}
                      </option>
                    ))}
                </select>
              </label>
            </div>

            <div className="rep-footer">
              <div className="rep-dates">
                <label className="rep-field">
                  <span>From</span>
                  <input
                    className="ws-v2-date"
                    type="date"
                    value={activeFilters.start_date}
                    readOnly={!!selectedPeriod}
                    onChange={(e) => update("start_date", e.target.value)}
                  />
                </label>
                <label className="rep-field">
                  <span>To</span>
                  <input
                    className="ws-v2-date"
                    type="date"
                    value={activeFilters.end_date}
                    min={activeFilters.start_date}
                    readOnly={!!selectedPeriod}
                    onChange={(e) => update("end_date", e.target.value)}
                  />
                </label>
                {!selectedPeriod && (
                  <div className="ws-v2-seg" role="group" aria-label="Quick report range">
                    {[
                      ["7", "Last 7 days"],
                      ["30", "Last 30 days"],
                      ["month", "This month"],
                    ].map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={period === value}
                        onClick={() => range(value)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button type="submit" className="ov-pill-btn is-primary" disabled={busy || !allowed}>
                <FileBarChart size={15} />
                {busy ? "Generating…" : "Generate report"}
              </button>
            </div>
          </fieldset>
        </form>
      </section>

      {report ? (
        <>
          <div className="ov-metrics">
            <div className="ov-metric">
              <div className="ov-metric-top">
                <span className="ov-metric-label">Average attendance</span>
                <CheckCircle2 size={16} className="ov-metric-icon is-emerald" aria-hidden="true" />
              </div>
              <strong className="ov-metric-value">{rate == null ? "—" : `${rate}%`}</strong>
              <span className="ov-metric-note">Selected report range</span>
            </div>

            <div className="ov-metric">
              <div className="ov-metric-top">
                <span className="ov-metric-label">Students</span>
                <Users size={16} className="ov-metric-icon" aria-hidden="true" />
              </div>
              <strong className="ov-metric-value">{report.summary.students}</strong>
              <span className="ov-metric-note">Matched student rows</span>
            </div>

            <div className="ov-metric">
              <div className="ov-metric-top">
                <span className="ov-metric-label">Present + late</span>
                <ClipboardList size={16} className="ov-metric-icon" aria-hidden="true" />
              </div>
              <strong className="ov-metric-value">
                {report.summary.present + report.summary.late}
              </strong>
              <span className="ov-metric-note">Attended marks</span>
            </div>

            <div className="ov-metric">
              <div className="ov-metric-top">
                <span className="ov-metric-label">Absent</span>
                <AlertTriangle
                  size={16}
                  className={`ov-metric-icon ${report.summary.absent > 0 ? "is-warn" : ""}`}
                  aria-hidden="true"
                />
              </div>
              <strong className="ov-metric-value">{report.summary.absent}</strong>
              <span className="ov-metric-note">Missed sessions</span>
            </div>
          </div>

          <section className="ws-v2-card">
            <div className="ws-v2-card-head">
              <div>
                <h2>Attendance trend</h2>
                <p>
                  {plotPts.length
                    ? `Daily attendance across ${plotPts.length} recorded ${
                        plotPts.length === 1 ? "day" : "days"
                      }`
                    : "No daily marks in this period"}
                </p>
              </div>
            </div>

            {plotPts.length ? (
              <div className="rep-chart-pad">
                <svg
                  className="ov-chart-svg"
                  viewBox="0 0 780 220"
                  role="img"
                  aria-label="Daily attendance in the generated report"
                >
                  <defs>
                    <linearGradient id="ov-report-area" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#00876b" stopOpacity="0.14" />
                      <stop offset="100%" stopColor="#00876b" stopOpacity="0.01" />
                    </linearGradient>
                  </defs>
                  {[0, 25, 50, 75, 100].map((n) => (
                    <g key={n}>
                      <line
                        x1="46"
                        x2="752"
                        y1={186 - n * 1.48}
                        y2={186 - n * 1.48}
                        stroke="#ececeb"
                        strokeDasharray={n === 0 ? undefined : "3 3"}
                      />
                      <text x="36" y={190 - n * 1.48} textAnchor="end">
                        {n}%
                      </text>
                    </g>
                  ))}
                  {plotPts.length > 1 && (
                    <>
                      <polygon
                        points={`${plotPts[0].x},186 ${plottedLine} ${plotPts[plotPts.length - 1].x},186`}
                        fill="url(#ov-report-area)"
                      />
                      <polyline
                        points={plottedLine}
                        fill="none"
                        stroke="#00876b"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </>
                  )}
                  {plotPts.map((pt, i) => {
                    const step = plotPts.length <= 10 ? 1 : Math.ceil(plotPts.length / 8);
                    const showLabel =
                      i === 0 || i === plotPts.length - 1 || (i % step === 0 && plotPts.length - 1 - i >= step / 2);
                    return (
                      <g key={pt.date}>
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r="3.8"
                          fill="#ffffff"
                          stroke="#00876b"
                          strokeWidth="2"
                        />
                        {showLabel && (
                          <text x={pt.x} y="208" textAnchor="middle">
                            {pt.label}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>
              </div>
            ) : (
              <div style={{ padding: "0 22px 22px" }}>
                <div className="ov-empty-box" style={{ minHeight: 150 }}>
                  <CalendarDays size={22} color="#8a8a86" />
                  <strong>No attendance marks in this period</strong>
                  <p>Select another class or date range to plot daily attendance.</p>
                </div>
              </div>
            )}
          </section>

          <section className="ws-v2-card">
            <div className="ws-v2-card-head">
              <div>
                <h2>Report details</h2>
                <p>
                  {report.rows.length} {report.rows.length === 1 ? "record" : "records"} ready to
                  export
                </p>
              </div>
              <div className="ws-v2-row-actions">
                <button
                  type="button"
                  className="ws-v2-ghost-btn"
                  disabled={!report.rows.length || exporting || !allowed}
                  onClick={() =>
                    downloadCsv("lernova-attendance-report", attendanceReportRows(report.rows))
                  }
                >
                  <Download size={13} />
                  CSV
                </button>
                <button
                  type="button"
                  className="ws-v2-ghost-btn"
                  disabled={!report.rows.length || exporting || !allowed}
                  onClick={() => void excel()}
                >
                  <Download size={13} />
                  Excel
                </button>
                <button
                  type="button"
                  className="ws-v2-ghost-btn"
                  disabled={!report.rows.length || exporting || !allowed}
                  onClick={() => void pdf()}
                >
                  <Download size={13} />
                  PDF
                </button>
              </div>
            </div>

            {report.rows.length ? (
              <div className="ws-v2-table-wrap">
                <table className="ws-v2-table">
                  <thead>
                    <tr>
                      <th scope="col">#</th>
                      <th scope="col">Student</th>
                      <th scope="col">Class</th>
                      <th scope="col">Breakdown</th>
                      <th scope="col">Attendance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.rows.map((row, i) => {
                      const pct =
                        row.attendance_percent != null ? Number(row.attendance_percent) : null;
                      const isAtRisk = pct != null && pct < threshold;
                      const classSub = [
                        row.department ? String(row.department) : "",
                        structure
                          ? String(
                              row.academic_path_label || row.batch_name || "",
                            )
                          : "",
                      ]
                        .filter(Boolean)
                        .join(" · ");
                      return (
                        <tr key={i}>
                          <td className="ws-v2-num">{i + 1}</td>
                          <td>
                            <div className="ws-v2-person-copy">
                              <strong>{String(row.student_name || "—")}</strong>
                              {row.roll_number ? (
                                <small>
                                  <code className="ws-v2-mono">{String(row.roll_number)}</code>
                                </small>
                              ) : null}
                            </div>
                          </td>
                          <td>
                            <span className="ws-v2-class-link" style={{ cursor: "default" }}>
                              {String(row.class_name || "—")}
                            </span>
                            {classSub && (
                              <span className="ws-v2-subline" title={classSub}>
                                {classSub}
                              </span>
                            )}
                          </td>
                          <td>
                            <div className="ws-v2-breakdown" title="Present · Late · Absent">
                              <span>
                                <i className="ws-v2-dot is-present" aria-hidden="true" />
                                {String(row.present)} P
                              </span>
                              <span>
                                <i className="ws-v2-dot is-late" aria-hidden="true" />
                                {String(row.late)} L
                              </span>
                              <span>
                                <i className="ws-v2-dot is-absent" aria-hidden="true" />
                                {String(row.absent)} A
                              </span>
                            </div>
                          </td>
                          <td>
                            <span
                              className={`ov-rate-pill ${
                                pct == null ? "" : isAtRisk ? "is-warn" : "is-good"
                              }`.trim()}
                            >
                              {pct == null ? "—" : `${pct}%`}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div style={{ padding: "0 22px 22px" }}>
                <div className="ov-empty-box" style={{ minHeight: 140 }}>
                  <strong>No student records match these filters</strong>
                  <p>Adjust your class or date filters and generate the report again.</p>
                </div>
              </div>
            )}
          </section>
        </>
      ) : (
        <section className="ws-v2-card" style={{ padding: 22 }}>
          <div className="ov-empty-box" style={{ minHeight: 230 }}>
            <FileBarChart size={28} color="#8a8a86" />
            <strong>Ready to generate your report</strong>
            <p>
              Choose your filters above and click Generate report to inspect attendance trends and
              export CSV, Excel, or PDF summaries.
            </p>
          </div>
        </section>
      )}
    </div>
  );
}
