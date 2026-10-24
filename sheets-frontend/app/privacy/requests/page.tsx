import { PublicChrome } from "@/app/components/PublicChrome";
import { PrivacyRequests } from "@/app/components/PrivacyControls";
export default function Page() {
  return (
    <PublicChrome>
      <div className="ln-container">
        <header className="ln-page-head">
          <div className="ln-eyebrow">Privacy</div>
          <h1 className="ln-page-title">Your privacy requests</h1>
        </header>
        <article className="ln-article">
          <PrivacyRequests />
        </article>
      </div>
    </PublicChrome>
  );
}
