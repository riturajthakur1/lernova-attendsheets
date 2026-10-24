"use client";

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { Instagram, Linkedin, Menu, X } from 'lucide-react';
import { dashboardPath, useAuth } from '@/lib/auth-context-email';
import { LERNOVA_SOCIALS, LERNOVA_TEAM, LERNOVA_UNIVERSITY } from '@/lib/brand';
import './lernova-public.css';

export function LernovaBrand() {
  return <Link href="/" className="ln-brand" aria-label="Lernova Attendsheets home"><Image src="/logo.png" alt="" width={38} height={38} priority /><span><strong>Lernova</strong><small>Attendsheets</small></span></Link>;
}

export function PublicChrome({ children, footerVariant = 'default' }: { children: ReactNode; footerVariant?: 'default' | 'about' }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const { user, isAuthenticated } = useAuth();
  const navigation = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const workspacePath = dashboardPath(user?.role);

  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOpen(false); menuButton.current?.focus(); }
    };
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !navigation.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('keydown', closeOnEscape);
    document.addEventListener('pointerdown', closeOutside);
    return () => {
      document.removeEventListener('keydown', closeOnEscape);
      document.removeEventListener('pointerdown', closeOutside);
    };
  }, [open]);

  return (
    <div className="public-site">
      <a href="#main-content" className="ln-skip-link">Skip to content</a>
      <header className="ln-header">
        <div className="ln-container ln-nav" ref={navigation}>
          <LernovaBrand />
          <button ref={menuButton} type="button" className="ln-mobile-toggle" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} aria-controls="public-menu" onClick={() => setOpen(!open)}>{open ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}</button>
          <Link href={isAuthenticated ? workspacePath : '/auth?mode=signup'} className="ln-btn ln-header-cta">{isAuthenticated ? 'Workspace' : 'Get started'}</Link>
          <nav id="public-menu" className={`ln-nav-links ${open ? 'open' : ''}`} aria-label="Main navigation">
            {[['/', 'Product'], ['/pricing', 'Pricing'], ['/about', 'About'], ['/contact', 'Contact']].map(([href, label]) => <Link key={href} href={href} aria-current={pathname === href ? 'page' : undefined} onClick={() => setOpen(false)}>{label}</Link>)}
            {isAuthenticated ? <Link href={workspacePath} className="ln-btn">Open workspace</Link> : <><Link href="/auth">Sign in</Link><Link href="/auth?mode=signup" className="ln-btn">Get started</Link></>}
          </nav>
        </div>
      </header>
      <main id="main-content" tabIndex={-1}>{children}</main>
      <footer className={`ln-footer ${footerVariant === 'about' ? 'ln-footer-about' : ''}`}>
        <div className="ln-container">
          <div className="ln-footer-grid">
            <div><LernovaBrand /><p className="ln-muted ln-footer-caption">A clearer picture of every class.</p><p className="ln-muted ln-footer-copyright">Lernova Attendsheets by Lernova © {new Date().getFullYear()}. All rights reserved.</p></div>
            <nav className="ln-footer-links" aria-label="Footer"><Link href="/pricing">Plans</Link><Link href="/about">About</Link><Link href="/contact">Contact</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></nav>
          </div>
          <div className="ln-footer-credits">
            <p>By {LERNOVA_TEAM.join(' · ')}<span>Students at {LERNOVA_UNIVERSITY}</span></p>
            <nav className="ln-social-links" aria-label="Lernova social media">
              <a href={LERNOVA_SOCIALS.instagram} target="_blank" rel="noopener noreferrer" aria-label="Lernova on Instagram (opens in a new tab)"><Instagram size={18} aria-hidden="true" /></a>
              <a href={LERNOVA_SOCIALS.linkedin} target="_blank" rel="noopener noreferrer" aria-label="Lernova on LinkedIn (opens in a new tab)"><Linkedin size={18} aria-hidden="true" /></a>
            </nav>
          </div>
        </div>
      </footer>
    </div>
  );
}

export function LearningScene(){return <svg className="ln-learning-scene" viewBox="0 0 640 390" fill="none" role="img" aria-label="Teacher and students in a classroom"><rect width="640" height="390" rx="14" fill="#e7f4ed"/><path d="M0 343h640v47H0z" fill="#b9d7c5"/><rect x="123" y="37" width="382" height="222" rx="7" fill="#549c90"/><rect x="132" y="46" width="364" height="204" rx="3" fill="#f1f7ee"/><g stroke="#b6d7cb" strokeWidth="8" strokeLinecap="round"><path d="M159 75h116M159 98h84M159 121h105"/></g><rect x="350" y="66" width="116" height="128" rx="6" fill="white"/><g stroke="#219e7d" strokeWidth="4"><rect x="365" y="86" width="15" height="15" rx="2"/><rect x="365" y="119" width="15" height="15" rx="2"/><rect x="365" y="152" width="15" height="15" rx="2"/></g><g stroke="#c7dcd3" strokeWidth="6" strokeLinecap="round"><path d="M392 94h53m-53 33h47m-47 33h52"/></g><path d="M514 52h93v189h-93z" fill="#aecdbf"/><path d="M521 58h79v177h-79z" fill="#eef6dd"/><path d="M560 58v177m-39-88h79" stroke="#b1cdbd" strokeWidth="6"/><path d="M54 254c-23-11-39-38-35-55 23 9 40 31 35 55zm2-23c-5-29 4-53 22-59 3 23-6 47-22 59zm0 49c-29 0-50-17-52-34 27-1 47 14 52 34z" fill="#69b69e"/><path d="M56 217v106" stroke="#438f79" strokeWidth="5"/><path d="M34 307h47l-8 43H42z" fill="#5ba68d"/><path d="M243 141c-3-37 18-64 44-58 31-5 50 24 41 67l-7 43h-75z" fill="#173f3d"/><ellipse cx="285" cy="128" rx="27" ry="34" fill="#e1a176"/><path d="M260 121c-3-25 17-43 35-31 6 13 17 19 24 21-6-32-46-47-58-18z" fill="#143c3d"/><path d="M275 157v26h24v-26" fill="#db956f"/><path d="M246 178c24-18 56-18 79 4l24 102-117 1z" fill="#009777"/><path d="M269 174l16 35 15-35-4 109h-32z" fill="#f8f6dc"/><path d="M249 184c-11 24-23 44-38 51l-37-24-9 13c31 34 48 43 68 26 16-13 26-30 33-47z" fill="#dda073"/><path d="M174 210l-18-20-8 4 9 26 11 8z" fill="#dda073"/><path d="M319 186l29 55-33 13-5-13 15-6-24-36z" fill="#dba074"/><rect x="291" y="207" width="45" height="58" rx="3" transform="rotate(12 291 207)" fill="#174d43"/><path d="M257 283h59l5 65h-33l-5-51-5 51h-33z" fill="#244f45"/><path d="M110 284c-1-30 39-39 55-14l-1 35h-52z" fill="#1d4140"/><ellipse cx="137" cy="289" rx="22" ry="27" fill="#bc825e"/><path d="M114 291c-9-12-4-35 12-39 23-12 42 11 35 32-13-1-21-12-25-20-4 16-14 22-22 27z" fill="#183c3a"/><path d="M100 326c24-24 52-18 75 3l20 61H84z" fill="#f2e6c9"/><path d="M386 290c-3-31 35-44 54-19l4 41h-59z" fill="#21423c"/><ellipse cx="415" cy="296" rx="23" ry="28" fill="#c68a62"/><path d="M389 289c-5-22 11-38 29-35 21 3 32 21 24 40l-15-30c-4 11-17 21-38 25z" fill="#183c37"/><path d="M375 333c23-22 57-21 80 2l17 55H355z" fill="#0a8d6c"/><path d="M520 297c-4-31 34-43 53-17l4 39h-58z" fill="#173d38"/><ellipse cx="548" cy="304" rx="22" ry="27" fill="#d69a71"/><path d="M524 293c1-29 43-32 50-1-10 3-21-3-25-12-6 10-15 14-25 13z" fill="#163b38"/><path d="M511 340c22-22 53-20 75 2l17 48h-106z" fill="#f5e7c8"/><path d="M69 360h157v14H69zm272 0h155v14H341zm143 0h156v14H484z" fill="#b98761"/><path d="M78 374h7v16h-7zm129 0h7v16h-7zm143 0h7v16h-7zm129 0h7v16h-7" fill="#785b45"/></svg>}
