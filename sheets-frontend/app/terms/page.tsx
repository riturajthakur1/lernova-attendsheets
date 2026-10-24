import Link from "next/link";
import { PublicChrome } from "../components/PublicChrome";
export default function TermsPage() {
  return (
    <PublicChrome>
      <div className="ln-container">
        <header className="ln-page-head">
          <div className="ln-eyebrow">Terms · Updated 24 October 2026</div>
          <h1 className="ln-page-title">Using Lernova Attendsheets</h1>
          <p className="ln-muted">
            Conditions for accounts, classrooms and institution workspaces.
          </p>
        </header>
        <article className="ln-article">
          <h2>Accounts and eligibility</h2>
          <p>
            Use accurate information and an email you control. Teacher, owner
            and administrator accounts must be held by adults authorized to
            perform those responsibilities. Students under 18 require verified
            adult-parent or lawful-guardian consent before sign-up. Keep
            passwords and verification codes private. Use only your own account
            and authorized enrollment or invitation codes.
          </p>
          <h2>Institution responsibilities</h2>
          <p>
            Institutions authorize their administrators, teachers and students,
            establish appropriate educational processing purposes, provide
            required notices and permissions, and respond to educational-record
            requests. Administrators create and assign institution classes.
            Teachers mark attendance only for authorized classes. Removing a
            member restricts workspace access but does not by itself erase
            historical institution records.
          </p>
          <h2>Acceptable use</h2>
          <p>
            Do not falsify attendance, impersonate people, evade device
            approval, share accounts, scrape private records, disrupt the
            service or attempt access outside your assigned role. Do not upload
            unlawful content, identity documents, unnecessary medical
            information or material you do not have permission to process.
            Automated abuse and excessive requests may be blocked or rate
            limited.
          </p>
          <h2>Records and corrections</h2>
          <p>
            Institutions and teachers are responsible for the accuracy and
            appropriate use of entered or imported records and exported copies.
            Students can review their own data and request corrections through
            their teacher or institution and our{" "}
            <Link className="ln-link" href="/privacy/requests">
              privacy request process
            </Link>
            . Attendance indicators support administration; they do not replace
            institution procedures or human review of disputed decisions.
          </p>
          <h2>Plans and sandbox payments</h2>
          <p>
            Plan limits appear on the{" "}
            <Link className="ln-link" href="/pricing">
              Plans page
            </Link>{" "}
            and in Settings. Razorpay checkout, where enabled, is test mode
            only. Sandbox receipts do not activate paid entitlements or
            represent a production charge. Do not use real payment details. Any
            paid activation, commercial terms, taxes, cancellation or refund
            arrangement must be agreed separately before a real purchase; no
            recurring payment is authorized by creating an account.
          </p>
          <h2>Privacy and guardian choices</h2>
          <p>
            The{" "}
            <Link className="ln-link" href="/privacy">
              Privacy Policy
            </Link>{" "}
            explains processing, access, retention and rights. Guardians can
            request or withdraw consent through{" "}
            <Link className="ln-link" href="/guardian-consent">
              Guardian consent
            </Link>
            . Withdrawal can pause features requiring that consent; lawfully
            required records may remain restricted during review. Institutions
            must not assume a blanket educational exemption.
          </p>
          <h2>Availability and account restrictions</h2>
          <p>
            Features may change or be unavailable during maintenance or
            incidents. Lernova may restrict accounts for security, misuse or
            institution instructions, with a way to contact support about an
            error. Back up authorized exports under your institution’s controls.
            No absolute security or uninterrupted-service guarantee is made, and
            nothing in these terms excludes rights or liability that cannot
            lawfully be excluded.
          </p>
          <h2>Support, grievances and legal details</h2>
          <p>
            Contact{" "}
            <a className="ln-link" href="mailto:lernova.attendsheets@gmail.com">
              lernova.attendsheets@gmail.com
            </a>{" "}
            for support or grievances. We aim to address grievances within 90
            days. Applicable Indian law governs where legally appropriate,
            subject to mandatory consumer and privacy rights. The operating
            legal entity, business address and any commercial dispute terms must
            be confirmed before public production launch; these terms do not
            invent a registered entity or jurisdiction agreement.
          </p>
        </article>
      </div>
    </PublicChrome>
  );
}
