import { PublicChrome } from "@/app/components/PublicChrome";
import { GuardianConsent } from "@/app/components/PrivacyControls";
export default function Page() {
  return (
    <PublicChrome>
      <div className="ln-container">
        <header className="ln-page-head">
          <div className="ln-eyebrow">Privacy</div>
          <h1 className="ln-page-title">Guardian consent</h1>
        </header>
        <article className="ln-article">
          <GuardianConsent />
        </article>
      </div>
    </PublicChrome>
  );
}
