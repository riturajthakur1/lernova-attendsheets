"use client";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth-context-email";
import { workspaceApi } from "@/lib/workspace-api";
import type { WorkspaceData, WorkspaceRecord } from "@/types/workspace";
import { WorkspaceModal } from "./WorkspaceApp";

/** Server authorization enforces the requirement; this dialog explains how to resolve it. */
export function StudentAbsenceGate() {
  const { user } = useAuth();
  return <StudentAbsenceGateBody key={user?.id || "signed-out"} />;
}
function StudentAbsenceGateBody() {
  const { user, token, isAuthenticated } = useAuth();
  const [pending, setPending] = useState<WorkspaceRecord[]>([]);
  useEffect(() => {
    if (!isAuthenticated || user?.role !== "student") return;
    const controller = new AbortController();
    workspaceApi<WorkspaceData>("/enterprise/workspace", token, {
      signal: controller.signal,
    })
      .then((result) =>
        setPending(
          result.absences.filter((row) =>
            ["pending", "clarification_requested"].includes(String(row.status)),
          ),
        ),
      )
      .catch(() => {
        /* The workspace provides a visible retry state; never substitute fabricated records. */
      });
    return () => controller.abort();
  }, [isAuthenticated, user?.role, token]);
  const row = pending[0];
  if (!row) return null;
  return (
    <div className="workspace" style={{ minHeight: 0 }}>
      <WorkspaceModal
        key={String(row.id)}
        close={() => {}}
        complete={() => setPending((rows) => rows.slice(1))}
        dialog={{
          mandatory: true,
          title: "Please explain your absence",
          values: { reason: row.reason || "" },
          content: (
            <>
              <p className="ws-muted">
                Before continuing, submit the reason for this absence.{" "}
                {pending.length > 1 ? `${pending.length} reasons remain.` : ""}
              </p>
              <p>
                <strong>{String(row.class_name || "Class")}</strong> ·{" "}
                {String(row.date || "")} ·{" "}
                {String(row.session_name || "Attendance")}
              </p>
              {row.review_note ? (
                <p className="ws-notice warning">
                  Reviewer note: {String(row.review_note)}
                </p>
              ) : null}
            </>
          ),
          fields: [
            {
              key: "reason",
              label: "Reason for absence",
              required: true,
              type: "textarea",
            },
          ],
          submitLabel: "Submit reason & continue",
          submit: (values) =>
            workspaceApi(
              `/enterprise/absences/${encodeURIComponent(String(row.id))}/submit`,
              token,
              { method: "POST", body: JSON.stringify(values) },
            ),
        }}
      />
    </div>
  );
}
