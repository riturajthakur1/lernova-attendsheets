"use client";
import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShieldCheck, Loader2 } from "lucide-react";
import {
  authRequest,
  useAuth,
  type AuthSession,
} from "@/lib/auth-context-email";
import "../../components/workspace/workspace.css";

export default function BootstrapPage() {
  const { acceptSession } = useAuth();
  const router = useRouter();
  const [available, setAvailable] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [values, setValues] = useState({
    secret: "",
    name: "",
    email: "",
    password: "",
  });
  useEffect(() => {
    const controller = new AbortController();
    authRequest<{ available: boolean }>(
      "/super-admin/bootstrap/status",
      { signal: controller.signal },
      false,
    )
      .then((result) => setAvailable(result.available))
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message);
      });
    return () => controller.abort();
  }, []);
  return (
    <div className="workspace">
      <main
        className="ws-main"
        style={{ width: "100%", maxWidth: 570, paddingTop: 60 }}
      >
        <Link href="/" className="ws-brand" style={{ color: "#123c32" }}>
          <Image src="/logo.png" width={36} height={36} alt="Lernova" />
          <span style={{ color: "#123c32" }}>
            Lernova<small>ATTENDSHEETS</small>
          </span>
        </Link>
        <section className="ws-card">
          <div className="ws-card-head">
            <div>
              <h1 style={{ fontSize: 21, margin: 0 }}>
                Platform administrator setup
              </h1>
              <p>One-time setup for the first platform administrator.</p>
            </div>
            <ShieldCheck size={26} />
          </div>
          <div className="ws-card-body">
            {error && (
              <div className="ws-notice error" role="alert">
                {error}
              </div>
            )}
            {available === null && !error && (
              <div className="ws-loading" style={{ minHeight: 180 }}>
                <Loader2 className="ws-spinner" />
                Checking setup availability…
              </div>
            )}
            {available === false && (
              <div className="ws-notice">
                Setup is locked. An administrator already exists, or the server
                has not enabled bootstrap. Sign in with an existing platform
                account.
              </div>
            )}
            {available && (
              <form
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (busy) return;
                  setBusy(true);
                  setError("");
                  try {
                    const session = await authRequest<AuthSession>(
                      "/super-admin/bootstrap",
                      { method: "POST", body: JSON.stringify(values) },
                      false,
                    );
                    acceptSession(session);
                    setValues({
                      secret: "",
                      name: "",
                      email: "",
                      password: "",
                    });
                    router.replace("/super-admin");
                  } catch (err) {
                    setError(
                      err instanceof Error
                        ? err.message
                        : "Unable to complete setup.",
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <label className="ws-field">
                  <span>Server bootstrap secret</span>
                  <input
                    required
                    type="password"
                    value={values.secret}
                    autoComplete="off"
                    onChange={(e) =>
                      setValues({ ...values, secret: e.target.value })
                    }
                  />
                  <small>
                    Use the exact secret configured on the server. It is
                    required only for this first setup.
                  </small>
                </label>
                <label className="ws-field">
                  <span>Full name</span>
                  <input
                    required
                    maxLength={120}
                    autoComplete="name"
                    value={values.name}
                    onChange={(e) =>
                      setValues({ ...values, name: e.target.value })
                    }
                  />
                </label>
                <label className="ws-field">
                  <span>Email address</span>
                  <input
                    required
                    type="email"
                    autoComplete="email"
                    value={values.email}
                    onChange={(e) =>
                      setValues({ ...values, email: e.target.value })
                    }
                  />
                </label>
                <label className="ws-field">
                  <span>Password</span>
                  <input
                    required
                    type="password"
                    minLength={10}
                    maxLength={128}
                    autoComplete="new-password"
                    value={values.password}
                    onChange={(e) =>
                      setValues({ ...values, password: e.target.value })
                    }
                  />
                  <small>At least 10 characters.</small>
                </label>
                <button
                  className="ws-button primary"
                  disabled={busy}
                  type="submit"
                >
                  {busy
                    ? "Creating administrator…"
                    : "Create first administrator"}
                </button>
              </form>
            )}
            <p className="ws-section-gap">
              <Link className="ws-small-link" href="/super-admin/login">
                Platform sign in →
              </Link>
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
