import Link from "next/link";
import { PublicChrome } from "../components/PublicChrome";
export default function PrivacyPage() {
  return (
    <PublicChrome>
      <div className="ln-container">
        <header className="ln-page-head">
          <div className="ln-eyebrow">Privacy · Updated 24 October 2026</div>
          <h1 className="ln-page-title">Your information in Attendsheets</h1>
          <p className="ln-muted">
            What we use, why we use it, and how you can ask for help.
          </p>
        </header>
        <article className="ln-article">
          <h2>Who to contact</h2>
          <p>
            Lernova provides Attendsheets. Our interim privacy and grievance
            contact is{" "}
            <a className="ln-link" href="mailto:lernova.attendsheets@gmail.com">
              lernova.attendsheets@gmail.com
            </a>
            . The operating legal entity and designated responsible person will
            be identified before public production launch. For
            institution-managed educational records, your institution determines
            the attendance purposes and access assignments; Lernova processes
            those records to provide the service. For account security and
            direct account services, Lernova determines the relevant purposes.
          </p>
          <h2>Information and purposes</h2>
          <p>
            Account data includes your name, email, role, password hash, age
            group and any approved guardian-consent reference. Passwords are
            hashed. Institution setup includes institution name, type, address
            and contact details. Optional profile fields may include
            roll/admission number, employee ID, course, designation and phone.
            We use these to set up accounts, assign authorized learning
            workspaces and provide support.
          </p>
          <p>
            Classes, enrollments, attendance, schedules, absence explanations
            and review decisions support classroom management and reporting.
            Provide only information needed for that purpose. Do not submit
            medical records, identity documents, Aadhaar numbers or unrelated
            sensitive information in free-text fields.
          </p>
          <h2>Who can access records</h2>
          <p>
            Students access their own records. Assigned teachers access their
            classes and linked student records. Institution owners and
            department admins access records within their authorized scope.
            Authorized platform staff access information needed for
            administration, security and support. Contact messages are used to
            respond to your request. Exports made by authorized institutions are
            subject to their own handling and retention responsibilities.
          </p>
          <h2>Devices, camera and cookies</h2>
          <p>
            Student device verification uses a random first-party device
            identifier and basic browser, operating system and device-type
            information to recognize trusted devices and approve replacements.
            New identifiers do not use canvas, audio, fonts or GPU
            fingerprinting. Existing cached identifiers remain recognized; older
            trusted-device records may contain screen/timezone information until
            removed or reviewed. Clearing browser storage may require device
            approval again. An approval request and its explanation are shown to
            your eligible approver. QR scanning requests camera access only when
            you choose to scan; camera frames are processed in the browser and
            are not uploaded by the scanner. The QR token and selected class are
            submitted for attendance verification.
          </p>
          <p>
            Authentication uses an HttpOnly session cookie. Remember me extends
            cookie persistence for up to seven days; otherwise it is a
            browser-session cookie. Session tokens are not stored in local or
            session storage. This application does not use advertising or
            behavioral marketing trackers. Browser storage may contain
            non-secret device or test-checkout state needed for those features.
          </p>
          <h2>Students under 18</h2>
          <p>
            An adult parent or lawful guardian must consent before direct
            student sign-up.{" "}
            <Link className="ln-link" href="/guardian-consent">
              Guardian consent
            </Link>{" "}
            first confirms the guardian’s email, then requires a separate
            reliable check of adult age/identity and the guardian relationship.
            Email confirmation alone is insufficient. Approvals remain disabled
            until Lernova has configured that verification process. Do not send
            identity documents through ordinary forms or email. We do not use
            children’s information for targeted advertising or behavioral
            profiling.
          </p>
          <p>
            A verified guardian can withdraw through the same page. Processing
            that relies on this consent is paused. Educational records that must
            be retained lawfully may remain restricted while the request is
            reviewed. Institutions must establish their lawful basis and any
            applicable educational exemption; joining an institution does not
            automatically waive children’s protections.
          </p>
          <h2>Service providers and location</h2>
          <p>
            Configured providers can include MongoDB hosting, the transactional
            email provider and infrastructure hosting. Razorpay is currently
            available only for sandbox testing; test receipts do not activate
            paid plans. Do not enter real payment information in test checkout.
            Providers process the information necessary for their service.
            Hosting regions, subprocessor contracts and any international
            transfer requirements must be confirmed by the operator before
            production use; we do not promise India-only storage.
          </p>
          <h2>Retention and deletion</h2>
          <p>
            Email codes expire after ten minutes and verification challenges are
            automatically cleared. Pending sign-ups are automatically removed
            according to their cleanup time. Session revocations and
            request-limit counters expire automatically after their operational
            window. Account and educational records remain while the service or
            institution needs them for the stated purposes, subject to legal
            retention and verified erasure requests. Security investigation
            records, consent evidence and request handling records may need
            separate legal retention. Deleting or leaving an account does not
            necessarily erase institution-controlled attendance records or
            backups immediately. Individual teachers and students can delete
            their account from Settings after confirming their password.
            Deleting an individual teacher’s account removes their classes,
            but students retain their own accounts. Institute teacher and
            student accounts are deleted by an authorized institution
            administrator; privacy and erasure requests remain available to
            account holders.
          </p>
          <p>
            Before production launch, Lernova and each institution must approve
            a documented retention schedule, backup deletion procedure and any
            applicable minimum retention, including the relevant DPDP Rules
            requirements when they commence. This notice does not claim an
            automated deletion period for historical classroom records that the
            application does not yet enforce.
          </p>
          <h2>Your choices and rights</h2>
          <p>
            You may request information about processing, access, correction,
            erasure, consent withdrawal, nomination and grievance resolution
            through{" "}
            <Link className="ln-link" href="/privacy/requests">
              Privacy requests
            </Link>{" "}
            or the contact email above. We may verify identity and coordinate
            with your institution before releasing or changing records.
            Withdrawals can affect access to features that require the
            information. Requests are tracked; a status change alone does not
            erase data.
          </p>
          <p>
            We aim to acknowledge requests promptly and address grievances
            within 90 days. Contact us first about a concern. You may escalate
            to the Data Protection Board of India using its official process
            when the relevant provisions and process apply. Notices and
            assistance in another supported language can be requested by email.
          </p>
          <h2>Security and incidents</h2>
          <p>
            Controls include role and institution access checks, password
            hashing, request limits and restricted API responses. No system can
            guarantee absolute security. If a personal-data breach occurs,
            Lernova will investigate, contain it and provide notices to affected
            people and authorities as required by applicable law. Significant
            changes to these purposes or this notice will require an updated
            notice and consent where required.
          </p>
        </article>
      </div>
    </PublicChrome>
  );
}
