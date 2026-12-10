import Link from "next/link";
import { PublicChrome } from "../components/PublicChrome";
import "./privacy.css";

const tocSections = [
  { id: "who-to-contact", label: "1. Who to contact" },
  { id: "information-we-collect", label: "2. Information we collect and purposes" },
  { id: "who-can-access", label: "3. Who can access records" },
  { id: "devices-camera-cookies", label: "4. Devices, camera, and cookies" },
  { id: "students-under-18", label: "5. Students under 18" },
  { id: "service-providers", label: "6. Service providers and location" },
  { id: "retention-and-deletion", label: "7. Retention and deletion" },
  { id: "your-choices-and-rights", label: "8. Your choices and privacy rights" },
  { id: "security-and-incidents", label: "9. Security and incidents" },
];

export default function PrivacyPage() {
  return (
    <PublicChrome>
      <div className="nt-legal-page">
        <article className="nt-legal-article">
          <h1 className="nt-legal-title">Privacy Policy</h1>

          <p>
            Lernova has updated its Privacy Policy effective October 24, 2026. To submit a privacy
            request or manage guardian consent, visit the links below.
          </p>

          <div className="nt-legal-quicklinks">
            <Link className="nt-legal-link" href="/privacy/requests">
              Privacy Requests (Access, Correction &amp; Erasure)
            </Link>
            <Link className="nt-legal-link" href="/guardian-consent">
              Guardian Consent (Students Under 18)
            </Link>
          </div>

          <p>
            Lernova’s Privacy Policy describes how Lernova collects, uses, accesses, retains, and
            discloses your information in Attendsheets.
          </p>
          <p>
            This Privacy Policy also explains your choices surrounding how we use your personal
            information, which include how you can object to certain uses of the information and
            how you can access, correct, or erase certain information.
          </p>

          <p className="nt-legal-lead">
            Here are some important definitions to help you understand our terms and this Privacy
            Policy:
          </p>

          <p>
            Lernova and our relevant service operations for Attendsheets are referred to as{" "}
            <strong>“Lernova,” “we,” “us,”</strong> and <strong>“our.”</strong>
          </p>
          <p>
            Our public websites, including{" "}
            <Link className="nt-legal-link" href="/">
              Lernova Attendsheets
            </Link>
            , are referred to as the <strong>“Website.”</strong>
          </p>
          <p>
            Our online attendance-management platform including any related APIs provided by
            Lernova, together with all related web applications, QR verification flows, and exports,
            are collectively referred to as the <strong>“Services.”</strong>
          </p>
          <p>
            Records submitted, recorded, or managed by institutions, teachers, and students in the
            Service are organized into authorized institution, department, and class environments
            referred to as <strong>“Workspaces.”</strong>
          </p>

          <nav aria-label="Privacy Policy sections">
            <ol className="nt-legal-toc">
              {tocSections.map((section) => (
                <li key={section.id}>
                  <a href={`#${section.id}`}>{section.label}</a>
                </li>
              ))}
            </ol>
          </nav>

          <section id="who-to-contact" className="nt-legal-section">
            <h2>1. Who to contact</h2>
            <p>
              Lernova provides Attendsheets. Our interim privacy and grievance contact is{" "}
              <a className="nt-legal-link" href="mailto:lernova.attendsheets@gmail.com">
                lernova.attendsheets@gmail.com
              </a>
              . The operating legal entity and designated responsible person will be identified
              before public production launch. For institution-managed educational records, your
              institution determines the attendance purposes and access assignments; Lernova
              processes those records to provide the service. For account security and direct
              account services, Lernova determines the relevant purposes.
            </p>
          </section>

          <section id="information-we-collect" className="nt-legal-section">
            <h2>2. Information we collect and purposes</h2>
            <p>
              Account data includes your name, email, role, password hash, age group and any
              approved guardian-consent reference. Passwords are hashed. Institution setup includes
              institution name, type, address and contact details. Optional profile fields may
              include roll/admission number, employee ID, course, designation and phone. We use
              these to set up accounts, assign authorized learning workspaces and provide support.
            </p>
            <p>
              Classes, enrollments, attendance, schedules, absence explanations and review decisions
              support classroom management and reporting. Provide only information needed for that
              purpose. Do not submit medical records, identity documents, Aadhaar numbers or
              unrelated sensitive information in free-text fields.
            </p>
          </section>

          <section id="who-can-access" className="nt-legal-section">
            <h2>3. Who can access records</h2>
            <p>
              Students access their own records. Assigned teachers access their classes and linked
              student records. Institution owners and department admins access records within their
              authorized scope. Authorized platform staff access information needed for
              administration, security and support. Contact messages are used to respond to your
              request. Exports made by authorized institutions are subject to their own handling
              and retention responsibilities.
            </p>
          </section>

          <section id="devices-camera-cookies" className="nt-legal-section">
            <h2>4. Devices, camera, and cookies</h2>
            <p>
              Student device verification uses a random first-party device identifier and basic
              browser, operating system and device-type information to recognize trusted devices
              and approve replacements. New identifiers do not use canvas, audio, fonts or GPU
              fingerprinting. Existing cached identifiers remain recognized; older trusted-device
              records may contain screen/timezone information until removed or reviewed. Clearing
              browser storage may require device approval again. An approval request and its
              explanation are shown to your eligible approver. QR scanning requests camera access
              only when you choose to scan; camera frames are processed in the browser and are not
              uploaded by the scanner. The QR token and selected class are submitted for attendance
              verification.
            </p>
            <p>
              Authentication uses an HttpOnly session cookie. Remember me extends cookie
              persistence for up to seven days; otherwise it is a browser-session cookie. Session
              tokens are not stored in local or session storage. This application does not use
              advertising or behavioral marketing trackers. Browser storage may contain non-secret
              device or test-checkout state needed for those features.
            </p>
          </section>

          <section id="students-under-18" className="nt-legal-section">
            <h2>5. Students under 18</h2>
            <p>
              An adult parent or lawful guardian must consent before direct student sign-up.{" "}
              <Link className="nt-legal-link" href="/guardian-consent">
                Guardian consent
              </Link>{" "}
              first confirms the guardian’s email, then requires a separate reliable check of adult
              age/identity and the guardian relationship. Email confirmation alone is insufficient.
              Approvals remain disabled until Lernova has configured that verification process. Do
              not send identity documents through ordinary forms or email. We do not use children’s
              information for targeted advertising or behavioral profiling.
            </p>
            <p>
              A verified guardian can withdraw through the same page. Processing that relies on
              this consent is paused. Educational records that must be retained lawfully may remain
              restricted while the request is reviewed. Institutions must establish their lawful
              basis and any applicable educational exemption; joining an institution does not
              automatically waive children’s protections.
            </p>
          </section>

          <section id="service-providers" className="nt-legal-section">
            <h2>6. Service providers and location</h2>
            <p>
              Configured providers can include MongoDB hosting, the transactional email provider and
              infrastructure hosting. Razorpay is currently available only for sandbox testing; test
              receipts do not activate paid plans. Do not enter real payment information in test
              checkout. Providers process the information necessary for their service. Hosting
              regions, subprocessor contracts and any international transfer requirements must be
              confirmed by the operator before production use; we do not promise India-only storage.
            </p>
          </section>

          <section id="retention-and-deletion" className="nt-legal-section">
            <h2>7. Retention and deletion</h2>
            <p>
              Email codes expire after ten minutes and verification challenges are automatically
              cleared. Pending sign-ups are automatically removed according to their cleanup time.
              Session revocations and request-limit counters expire automatically after their
              operational window. Account and educational records remain while the service or
              institution needs them for the stated purposes, subject to legal retention and
              verified erasure requests. Security investigation records, consent evidence and
              request handling records may need separate legal retention. Deleting or leaving an
              account does not necessarily erase institution-controlled attendance records or
              backups immediately. Individual teachers and students can delete their account from
              Settings after confirming their password. Deleting an individual teacher’s account
              removes their classes, but students retain their own accounts. Institute teacher and
              student accounts are deleted by an authorized institution administrator; privacy and
              erasure requests remain available to account holders.
            </p>
            <p>
              Before production launch, Lernova and each institution must approve a documented
              retention schedule, backup deletion procedure and any applicable minimum retention,
              including the relevant DPDP Rules requirements when they commence. This notice does
              not claim an automated deletion period for historical classroom records that the
              application does not yet enforce.
            </p>
          </section>

          <section id="your-choices-and-rights" className="nt-legal-section">
            <h2>8. Your choices and privacy rights</h2>
            <p>
              You may request information about processing, access, correction, erasure, consent
              withdrawal, nomination and grievance resolution through{" "}
              <Link className="nt-legal-link" href="/privacy/requests">
                Privacy requests
              </Link>{" "}
              or the contact email above. We may verify identity and coordinate with your
              institution before releasing or changing records. Withdrawals can affect access to
              features that require the information. Requests are tracked; a status change alone
              does not erase data.
            </p>
            <p>
              We aim to acknowledge requests promptly and address grievances within 90 days. Contact
              us first about a concern. You may escalate to the Data Protection Board of India using
              its official process when the relevant provisions and process apply. Notices and
              assistance in another supported language can be requested by email.
            </p>
          </section>

          <section id="security-and-incidents" className="nt-legal-section">
            <h2>9. Security and incidents</h2>
            <p>
              Controls include role and institution access checks, password hashing, request limits
              and restricted API responses. No system can guarantee absolute security. If a
              personal-data breach occurs, Lernova will investigate, contain it and provide notices
              to affected people and authorities as required by applicable law. Significant changes
              to these purposes or this notice will require an updated notice and consent where
              required.
            </p>
          </section>
        </article>
      </div>
    </PublicChrome>
  );
}
