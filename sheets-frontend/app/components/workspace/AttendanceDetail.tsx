"use client";
import { useState } from "react";
import { Download, CalendarDays } from "lucide-react";
import { downloadCsv } from "@/lib/workspace-api";
import type { WorkspaceRecord as Row } from "@/types/workspace";

function entries(value: unknown): Row[] {
  if (typeof value === "string")
    return [{ status: value, name: "Daily attendance" }];
  if (!value || typeof value !== "object") return [];
  const record = value as Row;
  if (Array.isArray(record.sessions)) return record.sessions as Row[];
  return record.status ? [{ ...record, name: "Daily attendance" }] : [];
}
export default function AttendanceDetail({
  students,
  className,
  allowExport = true,
  periodLabel,
}: {
  students: Row[];
  className: string;
  allowExport?: boolean;
  periodLabel?: string;
}) {
  const dates = [
    ...new Set(
      students.flatMap((student) =>
        Object.keys((student.attendance || {}) as object),
      ),
    ),
  ].sort();
  const months = [...new Set(dates.map((date) => date.slice(0, 7)))].reverse();
  const [month, setMonth] = useState(periodLabel ? "" : months[0] || "");
  const [selected, setSelected] = useState<{
    name: string;
    date: string;
    sessions: Row[];
  } | null>(null);
  const visible = dates.filter((date) => !month || date.startsWith(month));
  const exportRows = students.flatMap((student) =>
    visible.flatMap((date) =>
      entries(
        ((student.attendance || {}) as Record<string, unknown>)[date],
      ).map((session) => ({
        class: className,
        student: String(student.name || ""),
        roll_number: String(student.rollNo || ""),
        date,
        session: String(session.name || ""),
        status: String(session.status || ""),
      })),
    ),
  );
  return (
    <>
      {periodLabel && <p className="ws-muted">Attendance · {periodLabel}</p>}
      <div className="ws-toolbar">
        <label className="ws-field" style={{ margin: 0 }}>
          <span>Attendance month</span>
          <select
            value={month}
            onChange={(event) => {
              setMonth(event.target.value);
              setSelected(null);
            }}
          >
            <option value="">All recorded dates</option>
            {months.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <button
          className="ws-button"
          type="button"
          disabled={!exportRows.length || !allowExport}
          onClick={() => downloadCsv("lernova-class-attendance", exportRows)}
        >
          <Download size={14} />
          Export CSV
        </button>
      </div>
      {!students.length ? (
        <div className="ws-empty">
          <CalendarDays size={32} />
          <h3>No students enrolled</h3>
          <p>This class is ready for its first students.</p>
        </div>
      ) : (
        <div className="ws-table-wrap">
          <table className="ws-table">
            <thead>
              <tr>
                <th scope="col">Student</th>
                <th scope="col">Roll number</th>
                {visible.map((date) => (
                  <th scope="col" key={date}>
                    {date}
                  </th>
                ))}
                {!visible.length && <th scope="col">Attendance</th>}
              </tr>
            </thead>
            <tbody>
              {students.map((student, index) => (
                <tr key={String(student.id || index)}>
                  <td>{String(student.name || "")}</td>
                  <td>{String(student.rollNo || "—")}</td>
                  {visible.map((date) => {
                    const sessions = entries(
                      ((student.attendance || {}) as Record<string, unknown>)[
                        date
                      ],
                    );
                    const status = sessions
                      .map((session) => String(session.status || ""))
                      .filter(Boolean)
                      .join("/");
                    return (
                      <td key={date}>
                        <button
                          type="button"
                          className={`ws-badge ${status.includes("A") ? "bad" : status.includes("L") ? "warn" : ""}`}
                          disabled={!sessions.length}
                          aria-label={`${student.name}, ${date}: ${status || "not recorded"}. Show sessions`}
                          onClick={() =>
                            setSelected({
                              name: String(student.name || ""),
                              date,
                              sessions,
                            })
                          }
                        >
                          {status || "—"}
                        </button>
                      </td>
                    );
                  })}
                  {!visible.length && (
                    <td className="ws-muted">{periodLabel ? "No marks in this period" : "Not recorded yet"}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {selected && (
        <section className="ws-card ws-section-gap">
          <div className="ws-card-head">
            <div>
              <h2>{selected.name}</h2>
              <p>{selected.date} · Session details</p>
            </div>
            <button
              type="button"
              className="ws-small-link"
              onClick={() => setSelected(null)}
            >
              Close details
            </button>
          </div>
          <div className="ws-card-body">
            {selected.sessions.map((session, index) => (
              <div className="ws-item" key={String(session.id || index)}>
                <div>
                  <strong>{String(session.name || "Session")}</strong>
                  <small>{String(session.id || "")}</small>
                </div>
                <span
                  className={`ws-badge ${session.status === "A" ? "bad" : session.status === "L" ? "warn" : ""}`}
                >
                  {session.status === "P"
                    ? "Present"
                    : session.status === "A"
                      ? "Absent"
                      : session.status === "L"
                        ? "Late"
                        : String(session.status || "Not recorded")}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
