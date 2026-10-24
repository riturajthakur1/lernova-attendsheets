"use client";
import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { authRequest, useAuth } from "@/lib/auth-context-email";

type RecordRow = Record<string, string>;
export function GuardianConsent() {
  const [sent, setSent] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [action, setAction] = useState("consent");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(e.currentTarget);
    const body = {
      child_email: String(form.get("child_email")),
      guardian_email: String(form.get("guardian_email")),
      action: String(form.get("action")),
      ...(sent
        ? {
            code: String(form.get("code")),
            adult_guardian: form.get("adult") === "on",
            consent: form.get("consent") === "on",
          }
        : {}),
    };
    try {
      const result = await authRequest<{ message: string }>(
        sent ? "/privacy/guardian/verify" : "/privacy/guardian/request",
        { method: "POST", body: JSON.stringify(body) },
        false,
      );
      setMessage(result.message);
      setSent(!sent);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to submit request.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <p>
        For students under 18, a parent or lawful guardian must confirm the
        purposes below. Lernova must then verify adult age/identity and the
        guardian relationship using reliable evidence. Email confirmation alone
        does not approve a student account.
      </p>
      <p>
        Purposes: account access, class enrollment, attendance records and
        device verification. No advertising or profiling. Read our{" "}
        <Link className="ln-link" href="/privacy">
          Privacy Policy
        </Link>
        . Do not upload identity documents or include document numbers here.
      </p>
      <form className="ln-form" onSubmit={submit}>
        <fieldset className="ln-fieldset" disabled={busy}>
          <div className="ln-form">
            <label className="ln-field">
              Student email
              <input
                type="email"
                name="child_email"
                maxLength={254}
                required
                readOnly={sent}
              />
            </label>
            <label className="ln-field">
              Parent / lawful guardian email
              <input
                type="email"
                name="guardian_email"
                maxLength={254}
                required
                readOnly={sent}
              />
            </label>
            <label className="ln-field">
              Request
              <select
                name="action"
                disabled={sent}
                value={action}
                onChange={(e) => setAction(e.target.value)}
              >
                <option value="consent">Give consent</option>
                <option value="withdraw">Withdraw consent</option>
              </select>
              {sent && <input type="hidden" name="action" value={action} />}
            </label>
            {sent && (
              <>
                <label className="ln-field">
                  Code from guardian email
                  <input
                    name="code"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    required
                    autoComplete="one-time-code"
                  />
                </label>
                <label className="ln-check">
                  <input name="adult" type="checkbox" required />I am at least
                  18 and am this student’s parent or lawful guardian.
                </label>
                <label className="ln-check">
                  <input name="consent" type="checkbox" required />I confirm
                  this consent or withdrawal request for the stated purposes.
                </label>
              </>
            )}
            <button className="ln-btn" disabled={busy}>
              {busy
                ? "Please wait…"
                : sent
                  ? "Confirm request"
                  : "Email guardian code"}
            </button>
            {sent && (
              <button
                type="button"
                className="ln-btn secondary"
                onClick={() => {
                  setSent(false);
                  setMessage("");
                }}
              >
                Change details
              </button>
            )}
          </div>
        </fieldset>
      </form>
      {message && (
        <p className="ln-alert success" role="status">
          {message}
        </p>
      )}
      {error && (
        <p className="ln-alert" role="alert">
          {error}
        </p>
      )}
      <p>
        Contact{" "}
        <a className="ln-link" href="mailto:lernova.attendsheets@gmail.com">
          lernova.attendsheets@gmail.com
        </a>{" "}
        to arrange verification or ask about a request.
      </p>
    </>
  );
}

export function PrivacyRequests() {
  const { user, loading } = useAuth();
  const [rows, setRows] = useState<RecordRow[]>([]),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const load = useCallback(
    () =>
      authRequest<{ requests: RecordRow[] }>("/privacy/requests").then((r) =>
        setRows(r.requests),
      ),
    [],
  );
  useEffect(() => {
    if (user) void load().catch((e) => setError(e.message));
  }, [user, load]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const target = e.currentTarget;
    const data = new FormData(target);
    try {
      const r = await authRequest<{ message: string }>("/privacy/requests", {
        method: "POST",
        body: JSON.stringify({
          kind: data.get("kind"),
          message: data.get("message"),
        }),
      });
      setMessage(r.message);
      target.reset();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to send request.");
    } finally {
      setBusy(false);
    }
  }
  if (loading) return <p>Checking your session…</p>;
  if (!user)
    return (
      <p>
        <Link className="ln-link" href="/auth">
          Sign in
        </Link>{" "}
        to track privacy requests, or email{" "}
        <a className="ln-link" href="mailto:lernova.attendsheets@gmail.com">
          lernova.attendsheets@gmail.com
        </a>
        . Guardians can use{" "}
        <Link className="ln-link" href="/guardian-consent">
          Guardian consent
        </Link>{" "}
        to withdraw consent.
      </p>
    );
  return (
    <>
      <p>
        Request access, correction, erasure, consent withdrawal, nomination or
        help with a grievance. Educational record requests may need verification
        with your institution. Include only what is needed; do not send
        passwords, codes or identity documents.
      </p>
      <form className="ln-form" onSubmit={submit}>
        <label className="ln-field">
          Request type
          <select name="kind">
            {[
              "access",
              "correction",
              "erasure",
              "withdrawal",
              "nomination",
              "grievance",
            ].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <label className="ln-field">
          Details
          <textarea
            name="message"
            required
            minLength={10}
            maxLength={2000}
            rows={4}
          />
        </label>
        <button className="ln-btn" disabled={busy}>
          {busy ? "Submitting…" : "Submit request"}
        </button>
      </form>
      {message && (
        <p className="ln-alert success" role="status">
          {message}
        </p>
      )}
      {error && (
        <p className="ln-alert" role="alert">
          {error}
        </p>
      )}
      <h2>Your requests</h2>
      {rows.length ? (
        rows.map((r) => (
          <article
            key={r.id}
            className="ln-card"
            style={{ marginBottom: 12, padding: 20 }}
          >
            <strong>
              {r.kind} · {r.status.replaceAll("_", " ")}
            </strong>
            <p>{r.message}</p>
            {r.response && <p>Response: {r.response}</p>}
            <small>Reference: {r.id}</small>
          </article>
        ))
      ) : (
        <p>No privacy requests yet.</p>
      )}
    </>
  );
}

export function PrivacyReview() {
  const { user, loading } = useAuth();
  const [queue, setQueue] = useState<{
      guardians: RecordRow[];
      requests: RecordRow[];
      guardian_verification_enabled: boolean;
    } | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const load = useCallback(
    () =>
      authRequest<NonNullable<typeof queue>>("/super-admin/privacy").then(
        setQueue,
      ),
    [],
  );
  useEffect(() => {
    if (user?.role === "super_admin")
      void load().catch((e) => setError(e.message));
  }, [user, load]);
  async function submit(
    e: FormEvent<HTMLFormElement>,
    row: RecordRow,
    guardian: boolean,
  ) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const d = new FormData(e.currentTarget);
    const body = guardian
      ? {
          decision: d.get("decision"),
          verified_adult_and_relationship: d.get("verified") === "on",
          verification_method: d.get("method"),
          verification_reference: d.get("reference"),
        }
      : { status: d.get("status"), response: d.get("response") };
    try {
      await authRequest(
        `/super-admin/privacy/${guardian ? "guardians" : "requests"}/${encodeURIComponent(row.id)}`,
        { method: "PATCH", body: JSON.stringify(body) },
      );
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to review request.");
    } finally {
      setBusy(false);
    }
  }
  if (loading) return <p>Checking your session…</p>;
  if (user?.role !== "super_admin")
    return (
      <p>
        Platform administrator access required.{" "}
        <Link className="ln-link" href="/super-admin/login">
          Sign in
        </Link>
        .
      </p>
    );
  return (
    <>
      {error && (
        <p className="ln-alert" role="alert">
          {error}
        </p>
      )}
      <h2>Guardian verification</h2>
      <p>
        Approval requires reliable evidence of adult age/identity and the
        parental or lawful guardian relationship. Record a non-identifying
        reference, never a document number or copy.
      </p>
      {queue && !queue.guardian_verification_enabled && (
        <p className="ln-alert info">
          Approvals are disabled until the operator configures a reliable
          verification process. Email confirmation is insufficient.
        </p>
      )}
      {queue?.guardians.map((r) => (
        <form
          key={r.id}
          className="ln-form ln-card"
          style={{ padding: 20, marginBottom: 16 }}
          onSubmit={(e) => void submit(e, r, true)}
        >
          <strong>{r.child_email}</strong>
          <p>Guardian: {r.guardian_email}</p>
          <label className="ln-field">
            Decision
            <select name="decision">
              <option value="rejected">Reject</option>
              <option
                value="approved"
                disabled={!queue.guardian_verification_enabled}
              >
                Approve after verification
              </option>
            </select>
          </label>
          <label className="ln-field">
            Reliable verification method
            <input name="method" maxLength={120} />
          </label>
          <label className="ln-field">
            Non-identifying review reference
            <input name="reference" maxLength={120} />
          </label>
          <label className="ln-check">
            <input type="checkbox" name="verified" />I verified adult
            identity/age and the guardian relationship using reliable evidence.
          </label>
          <button className="ln-btn" disabled={busy}>
            Record decision
          </button>
        </form>
      ))}
      {queue?.guardians.length === 0 && <p>No pending guardian reviews.</p>}
      <h2>Privacy requests</h2>
      {queue?.requests.map((r) => (
        <form
          key={r.id}
          className="ln-form ln-card"
          style={{ padding: 20, marginBottom: 16 }}
          onSubmit={(e) => void submit(e, r, false)}
        >
          <strong>
            {r.kind} · {r.email}
          </strong>
          <p>{r.message}</p>
          <small>
            Reference: {r.id} · Received{" "}
            {new Date(r.created_at).toLocaleDateString()}
          </small>
          <label className="ln-field">
            Status
            <select name="status">
              <option value="in_review">In review</option>
              <option value="completed">Completed</option>
              <option value="declined">Declined with explanation</option>
            </select>
          </label>
          <label className="ln-field">
            Response to requester
            <textarea
              name="response"
              required
              minLength={10}
              maxLength={2000}
            />
          </label>
          <p>
            Complete the actual access/correction/erasure work before marking
            completed. Status updates do not delete records.
          </p>
          <button className="ln-btn" disabled={busy}>
            Update request
          </button>
        </form>
      ))}
      {queue?.requests.length === 0 && <p>No pending privacy requests.</p>}
    </>
  );
}
