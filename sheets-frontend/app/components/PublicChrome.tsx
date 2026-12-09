"use client";

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { ArrowRight, Building2, ChevronDown, Globe, Menu, QrCode, X } from 'lucide-react';
import { dashboardPath, useAuth } from '@/lib/auth-context-email';
import { LERNOVA_SOCIALS } from '@/lib/brand';
import './lernova-public.css';
import './PublicHeader.css';
import './PublicFooter.css';

export function LernovaBrand() {
  return <Link href="/" className="ln-brand" aria-label="Lernova Attendsheets home"><Image src="/logo.png" alt="" width={38} height={38} priority /><span><strong>Lernova</strong><small>Attendsheets</small></span></Link>;
}

export function PublicChrome({ children, footerVariant = 'default' }: { children: ReactNode; footerVariant?: 'default' | 'about' }) {
  const pathname = usePathname();
  const [openAtPath, setOpenAtPath] = useState<string | null>(null);
  const [bannerVisible, setBannerVisible] = useState(true);
  const [resourcesAtPath, setResourcesAtPath] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const open = openAtPath === pathname;
  const resourcesOpen = resourcesAtPath === pathname;
  const { user, isAuthenticated } = useAuth();
  const navigation = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const resourcesButton = useRef<HTMLButtonElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const workspacePath = dashboardPath(user?.role);

  useEffect(() => {
    return () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
    };
  }, []);

  const openResources = () => {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    setResourcesAtPath(pathname);
  };

  const scheduleCloseResources = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => {
      setResourcesAtPath(null);
    }, 140);
  };

  const closeResourcesNow = () => {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    setResourcesAtPath(null);
  };

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!open && !resourcesOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (resourcesOpen) {
          setResourcesAtPath(null);
          resourcesButton.current?.focus();
        }
        if (open) {
          setOpenAtPath(null);
          menuButton.current?.focus();
        }
      }
    };
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !navigation.current?.contains(event.target)) {
        setOpenAtPath(null);
        setResourcesAtPath(null);
      }
    };
    document.addEventListener('keydown', closeOnEscape);
    document.addEventListener('pointerdown', closeOutside);
    return () => {
      document.removeEventListener('keydown', closeOnEscape);
      document.removeEventListener('pointerdown', closeOutside);
    };
  }, [open, resourcesOpen]);

  return (
    <div className="public-site">
      <a href="#main-content" className="ln-skip-link">Skip to content</a>
      {bannerVisible && (
        <div className="nt-announcement" role="region" aria-label="Announcement">
          <div className="nt-announcement-inner">
            <span className="nt-badge-new">New</span>
            <span>Introducing Anti-Proxy QR Attendance</span>
            <Link href="/about" className="nt-announcement-link">
              Learn more <ArrowRight size={13} strokeWidth={2.2} aria-hidden="true" />
            </Link>
          </div>
          <button
            type="button"
            className="nt-announcement-close"
            aria-label="Dismiss announcement"
            onClick={() => setBannerVisible(false)}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      )}
      <header className={`nt-header ${scrolled ? 'scrolled' : ''}`} ref={navigation}>
        <nav className="nt-nav" aria-label="Main navigation">
          <div className="nt-nav-left">
            <Link href="/" className="nt-nav-link" aria-current={pathname === '/' ? 'page' : undefined}>
              Product
            </Link>
            <Link href="/about" className="nt-nav-link" aria-current={pathname === '/about' ? 'page' : undefined}>
              About
            </Link>
            <Link href="/onboarding" className="nt-nav-link" aria-current={pathname === '/onboarding' ? 'page' : undefined}>
              Institutions
            </Link>
            <div
              className="nt-dropdown"
              onMouseEnter={openResources}
              onMouseLeave={scheduleCloseResources}
            >
              <button
                ref={resourcesButton}
                type="button"
                className="nt-nav-link"
                aria-expanded={resourcesOpen}
                aria-haspopup="true"
                aria-controls="nt-resources-menu"
                onClick={() => (resourcesOpen ? closeResourcesNow() : openResources())}
              >
                Resources <ChevronDown size={14} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          </div>

          <Link href="/" className="nt-nav-center" aria-label="Lernova Attendsheets home">
            <Image src="/logo.png" alt="" width={32} height={32} priority />
          </Link>

          <div className="nt-nav-right">
            <div className="nt-nav-right-desktop">
              <Link href="/pricing" className="nt-nav-link" aria-current={pathname === '/pricing' ? 'page' : undefined}>
                Pricing
              </Link>
              {isAuthenticated ? (
                <Link href="/contact" className="nt-nav-link" aria-current={pathname === '/contact' ? 'page' : undefined}>
                  Contact
                </Link>
              ) : (
                <Link href="/auth" className="nt-nav-link" aria-current={pathname === '/auth' ? 'page' : undefined}>
                  Sign in
                </Link>
              )}
              <Link href={isAuthenticated ? workspacePath : '/auth?mode=signup'} className="nt-pill-cta">
                {isAuthenticated ? 'Open Lernova' : 'Get started'}
              </Link>
            </div>

            <div className="nt-mobile-actions">
              <Link href={isAuthenticated ? workspacePath : '/auth?mode=signup'} className="nt-pill-cta">
                {isAuthenticated ? 'Open Lernova' : 'Get started'}
              </Link>
              <button
                ref={menuButton}
                type="button"
                className="nt-mobile-toggle"
                aria-label={open ? 'Close menu' : 'Open menu'}
                aria-expanded={open}
                aria-controls="public-menu"
                onClick={() => setOpenAtPath((prev) => (prev === pathname ? null : pathname))}
              >
                {open ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
              </button>
            </div>
          </div>

          {resourcesOpen && (
            <div
              id="nt-resources-menu"
              className="nt-mega-menu"
              onMouseEnter={openResources}
              onMouseLeave={scheduleCloseResources}
            >
              <div className="nt-mega-grid">
                <div>
                  <h3 className="nt-mega-heading">Lernova for</h3>
                  <div className="nt-mega-primary-list">
                    <Link href="/onboarding" onClick={closeResourcesNow}>Institutions</Link>
                    <Link href="/auth?role=hod" onClick={closeResourcesNow}>Departments &amp; HODs</Link>
                    <Link href="/auth?mode=signup" onClick={closeResourcesNow}>Teachers</Link>
                    <Link href="/auth?mode=signup&role=student" onClick={closeResourcesNow}>Students</Link>
                  </div>
                </div>
                <div>
                  <h3 className="nt-mega-heading">Discover</h3>
                  <div className="nt-mega-list">
                    <Link href="/#features" onClick={closeResourcesNow}>QR attendance</Link>
                    <Link href="/pricing" onClick={closeResourcesNow}>Plans &amp; limits</Link>
                    <Link href="/onboarding" onClick={closeResourcesNow}>Institution setup</Link>
                    <Link href="/about" onClick={closeResourcesNow}>About Lernova</Link>
                    <Link href="/privacy" onClick={closeResourcesNow}>Privacy &amp; security</Link>
                    <Link href="/terms" onClick={closeResourcesNow}>Terms of service</Link>
                  </div>
                </div>
                <div>
                  <h3 className="nt-mega-heading">Learn</h3>
                  <div className="nt-mega-list">
                    <Link href="/about" onClick={closeResourcesNow}>How Lernova works</Link>
                    <Link href="/guardian-consent" onClick={closeResourcesNow}>Guardian consent</Link>
                    <Link href="/contact" onClick={closeResourcesNow}>Contact support</Link>
                  </div>
                </div>
              </div>
              <div className="nt-mega-footer">
                <div className="nt-mega-footer-item">
                  <QrCode size={15} strokeWidth={1.8} aria-hidden="true" />
                  <span>New: Anti-proxy rotating QR &amp; device lock.</span>
                  <Link href="/about" className="nt-mega-footer-cta" onClick={closeResourcesNow}>
                    See how it works <ArrowRight size={13} aria-hidden="true" />
                  </Link>
                </div>
                <Link href="/onboarding" className="nt-mega-footer-link" onClick={closeResourcesNow}>
                  <Building2 size={15} strokeWidth={1.8} aria-hidden="true" />
                  <span>Set up your <strong>institution</strong></span>
                  <ArrowRight size={13} aria-hidden="true" />
                </Link>
              </div>
            </div>
          )}
        </nav>

        {open && (
          <div id="public-menu" className="nt-mobile-drawer">
            <Link href="/" aria-current={pathname === '/' ? 'page' : undefined} onClick={() => setOpenAtPath(null)}>
              Product
            </Link>
            <Link href="/about" aria-current={pathname === '/about' ? 'page' : undefined} onClick={() => setOpenAtPath(null)}>
              About
            </Link>
            <Link href="/onboarding" aria-current={pathname === '/onboarding' ? 'page' : undefined} onClick={() => setOpenAtPath(null)}>
              Institutions
            </Link>
            <Link href="/pricing" aria-current={pathname === '/pricing' ? 'page' : undefined} onClick={() => setOpenAtPath(null)}>
              Pricing
            </Link>
            <div className="nt-mobile-section-label">Resources</div>
            <Link href="/privacy" aria-current={pathname === '/privacy' ? 'page' : undefined} onClick={() => setOpenAtPath(null)}>
              Privacy &amp; security
            </Link>
            <Link href="/guardian-consent" aria-current={pathname === '/guardian-consent' ? 'page' : undefined} onClick={() => setOpenAtPath(null)}>
              Guardian consent
            </Link>
            <Link href="/terms" aria-current={pathname === '/terms' ? 'page' : undefined} onClick={() => setOpenAtPath(null)}>
              Terms of service
            </Link>
            <Link href="/contact" aria-current={pathname === '/contact' ? 'page' : undefined} onClick={() => setOpenAtPath(null)}>
              Contact support
            </Link>
            <div className="nt-mobile-divider" />
            {isAuthenticated ? (
              <Link href={workspacePath} onClick={() => setOpenAtPath(null)}>
                Open Lernova
              </Link>
            ) : (
              <Link href="/auth" aria-current={pathname === '/auth' ? 'page' : undefined} onClick={() => setOpenAtPath(null)}>
                Sign in
              </Link>
            )}
          </div>
        )}
      </header>
      <main id="main-content" tabIndex={-1}>{children}</main>
      <footer className={`nt-footer ${footerVariant === 'about' ? 'nt-footer-about' : ''}`}>
        <div className="nt-footer-inner">
          <div className="nt-footer-grid">
            <div className="nt-footer-brand-col">
              <Link href="/" className="nt-footer-logo" aria-label="Lernova Attendsheets home">
                <Image src="/logo.png" alt="" width={30} height={30} />
                <span>Lernova</span>
              </Link>
            </div>

            <div className="nt-footer-col">
              <h3>Product</h3>
              <ul>
                <li><Link href="/#features">Features</Link></li>
                <li><Link href="/#features">QR attendance</Link></li>
                <li><Link href="/pricing">Plans &amp; pricing</Link></li>
                <li><Link href="/onboarding">Institution setup</Link></li>
                <li><Link href="/demo">Request a demo</Link></li>
                <li><Link href="/auth">Sign in</Link></li>
              </ul>
              <Link href="/about" className="nt-footer-more">
                Explore more <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>

            <div className="nt-footer-col">
              <h3>Resources</h3>
              <ul>
                <li><Link href="/about">How Lernova works</Link></li>
                <li><Link href="/guardian-consent">Guardian consent</Link></li>
                <li><Link href="/privacy">Privacy &amp; security</Link></li>
                <li><Link href="/privacy/requests">Privacy requests</Link></li>
                <li><Link href="/contact">Contact support</Link></li>
              </ul>
            </div>

            <div className="nt-footer-col">
              <h3>Company</h3>
              <ul>
                <li><Link href="/about">About Lernova</Link></li>
                <li><Link href="/terms">Terms of service</Link></li>
                <li><Link href="/privacy">Privacy policy</Link></li>
                <li>
                  <a href={LERNOVA_SOCIALS.instagram} target="_blank" rel="noopener noreferrer">
                    Instagram
                  </a>
                </li>
                <li>
                  <a href={LERNOVA_SOCIALS.linkedin} target="_blank" rel="noopener noreferrer">
                    LinkedIn
                  </a>
                </li>
              </ul>
            </div>

            <div className="nt-footer-col">
              <h3>Lernova for</h3>
              <ul>
                <li><Link href="/onboarding">Institutions</Link></li>
                <li><Link href="/auth?role=hod">Departments &amp; HODs</Link></li>
                <li><Link href="/auth?mode=signup">Teachers</Link></li>
                <li><Link href="/auth?mode=signup&role=student">Students</Link></li>
              </ul>
            </div>
          </div>

          <div className="nt-footer-bottom">
            <p className="nt-footer-copy">© {new Date().getFullYear()} Lernova</p>
            <Link href="/privacy" className="nt-footer-legal-link">
              Privacy &amp; terms
            </Link>
            <span className="nt-footer-locale">
              <Globe size={14} strokeWidth={1.8} aria-hidden="true" />
              <span>English</span>
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}

export function LearningScene(){return <svg className="ln-learning-scene" viewBox="0 0 640 390" fill="none" role="img" aria-label="Teacher and students in a classroom"><rect width="640" height="390" rx="14" fill="#e7f4ed"/><path d="M0 343h640v47H0z" fill="#b9d7c5"/><rect x="123" y="37" width="382" height="222" rx="7" fill="#549c90"/><rect x="132" y="46" width="364" height="204" rx="3" fill="#f1f7ee"/><g stroke="#b6d7cb" strokeWidth="8" strokeLinecap="round"><path d="M159 75h116M159 98h84M159 121h105"/></g><rect x="350" y="66" width="116" height="128" rx="6" fill="white"/><g stroke="#219e7d" strokeWidth="4"><rect x="365" y="86" width="15" height="15" rx="2"/><rect x="365" y="119" width="15" height="15" rx="2"/><rect x="365" y="152" width="15" height="15" rx="2"/></g><g stroke="#c7dcd3" strokeWidth="6" strokeLinecap="round"><path d="M392 94h53m-53 33h47m-47 33h52"/></g><path d="M514 52h93v189h-93z" fill="#aecdbf"/><path d="M521 58h79v177h-79z" fill="#eef6dd"/><path d="M560 58v177m-39-88h79" stroke="#b1cdbd" strokeWidth="6"/><path d="M54 254c-23-11-39-38-35-55 23 9 40 31 35 55zm2-23c-5-29 4-53 22-59 3 23-6 47-22 59zm0 49c-29 0-50-17-52-34 27-1 47 14 52 34z" fill="#69b69e"/><path d="M56 217v106" stroke="#438f79" strokeWidth="5"/><path d="M34 307h47l-8 43H42z" fill="#5ba68d"/><path d="M243 141c-3-37 18-64 44-58 31-5 50 24 41 67l-7 43h-75z" fill="#173f3d"/><ellipse cx="285" cy="128" rx="27" ry="34" fill="#e1a176"/><path d="M260 121c-3-25 17-43 35-31 6 13 17 19 24 21-6-32-46-47-58-18z" fill="#143c3d"/><path d="M275 157v26h24v-26" fill="#db956f"/><path d="M246 178c24-18 56-18 79 4l24 102-117 1z" fill="#009777"/><path d="M269 174l16 35 15-35-4 109h-32z" fill="#f8f6dc"/><path d="M249 184c-11 24-23 44-38 51l-37-24-9 13c31 34 48 43 68 26 16-13 26-30 33-47z" fill="#dda073"/><path d="M174 210l-18-20-8 4 9 26 11 8z" fill="#dda073"/><path d="M319 186l29 55-33 13-5-13 15-6-24-36z" fill="#dba074"/><rect x="291" y="207" width="45" height="58" rx="3" transform="rotate(12 291 207)" fill="#174d43"/><path d="M257 283h59l5 65h-33l-5-51-5 51h-33z" fill="#244f45"/><path d="M110 284c-1-30 39-39 55-14l-1 35h-52z" fill="#1d4140"/><ellipse cx="137" cy="289" rx="22" ry="27" fill="#bc825e"/><path d="M114 291c-9-12-4-35 12-39 23-12 42 11 35 32-13-1-21-12-25-20-4 16-14 22-22 27z" fill="#183c3a"/><path d="M100 326c24-24 52-18 75 3l20 61H84z" fill="#f2e6c9"/><path d="M386 290c-3-31 35-44 54-19l4 41h-59z" fill="#21423c"/><ellipse cx="415" cy="296" rx="23" ry="28" fill="#c68a62"/><path d="M389 289c-5-22 11-38 29-35 21 3 32 21 24 40l-15-30c-4 11-17 21-38 25z" fill="#183c37"/><path d="M375 333c23-22 57-21 80 2l17 55H355z" fill="#0a8d6c"/><path d="M520 297c-4-31 34-43 53-17l4 39h-58z" fill="#173d38"/><ellipse cx="548" cy="304" rx="22" ry="27" fill="#d69a71"/><path d="M524 293c1-29 43-32 50-1-10 3-21-3-25-12-6 10-15 14-25 13z" fill="#163b38"/><path d="M511 340c22-22 53-20 75 2l17 48h-106z" fill="#f5e7c8"/><path d="M69 360h157v14H69zm272 0h155v14H341zm143 0h156v14H484z" fill="#b98761"/><path d="M78 374h7v16h-7zm129 0h7v16h-7zm143 0h7v16h-7zm129 0h7v16h-7" fill="#785b45"/></svg>}
