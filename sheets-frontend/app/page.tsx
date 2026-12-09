import Image from 'next/image';
import Link from 'next/link';
import { FeatureDeck } from './components/FeatureDeck';
import { PublicChrome } from './components/PublicChrome';
import { SilkMeshLettering } from './components/SilkMeshLettering';
import { SmoothScroll } from './components/SmoothScroll';
import './home.css';

export default function Home() {
  return (
    <PublicChrome>
      <SmoothScroll>
        <div className="nt-home">
          <section className="nt-hero-shell">
            <div className="nt-home-container">
              <div className="nt-hero-copy">
                <h1>
                  Precision attendance
                  <br />
                  for modern classrooms.
                </h1>
                <p>
                  Lernova turns classroom check-ins into verified records with anti-proxy QR and live insights.
                </p>
                <div className="nt-hero-actions">
                  <Link className="nt-hero-btn-primary" href="/auth?mode=signup">
                    Get Lernova free
                  </Link>
                  <Link className="nt-hero-btn-secondary" href="/demo">
                    Request a demo
                  </Link>
                </div>
              </div>

              <div className="nt-hero-stage">
                <div className="nt-hero-window">
                  <div className="nt-hero-window-bar" aria-hidden="true">
                    <div className="nt-window-dots">
                      <span />
                      <span />
                      <span />
                    </div>
                    <span className="nt-window-title">Lernova Attendsheets · Overview</span>
                  </div>
                  <Image
                    src="/hero-dashboard.png"
                    alt="Lernova Attendsheets workspace overview showing active classes, attendance trend, and quick actions"
                    width={1024}
                    height={584}
                    priority
                    unoptimized
                    className="nt-hero-screenshot"
                  />
                </div>
              </div>
            </div>
          </section>

          <section className="nt-lightweight-section" aria-label="Light as air" data-scroll-reveal>
            <div className="nt-home-container">
              <SilkMeshLettering text="Light as air" />
            </div>
          </section>

          <FeatureDeck />

          <section className="nt-closing-cta" data-scroll-reveal>
            <div className="nt-home-container">
              <h2>Join the new way of teaching.</h2>
              <div className="nt-hero-actions">
                <Link className="nt-hero-btn-primary" href="/auth?mode=signup">
                  Get Lernova free
                </Link>
                <Link className="nt-hero-btn-secondary" href="/demo">
                  Request a demo
                </Link>
              </div>
            </div>
          </section>
        </div>
      </SmoothScroll>
    </PublicChrome>
  );
}
