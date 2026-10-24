import { PublicChrome } from "@/app/components/PublicChrome";
import { PrivacyReview } from "@/app/components/PrivacyControls";
export default function Page() {
  return (
    <PublicChrome>
      <div className="ln-container">
        <header className="ln-page-head">
          <div className="ln-eyebrow">Privacy</div>
          <h1 className="ln-page-title">Privacy administration</h1>
        </header>
        <article className="ln-article">
          <PrivacyReview />
        </article>
      </div>
    </PublicChrome>
  );
}
