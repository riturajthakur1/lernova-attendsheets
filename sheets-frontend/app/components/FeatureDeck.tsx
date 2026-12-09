'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  Building2,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Home,
  KeyRound,
  Layers,
  Lock,
  Mail,
  QrCode,
  Search,
  ShieldCheck,
  Sidebar,
  Smartphone,
  Upload,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';

interface DeckRow {
  icon: LucideIcon;
  label: string;
  color: string;
}

interface DeckCard {
  id: string;
  title: string;
  tone: 'obsidian' | 'emerald' | 'indigo' | 'olive' | 'mist' | 'amber';
  primaryGroup: string;
  primaryRows: DeckRow[];
  secondaryGroup: string;
  secondaryRows: DeckRow[];
}

const DECK_CARDS: DeckCard[] = [
  {
    id: 'teachers',
    title: 'Teachers',
    tone: 'obsidian',
    primaryGroup: 'Classroom',
    primaryRows: [
      { icon: ClipboardCheck, label: 'Mark attendance', color: '#00876b' },
      { icon: QrCode, label: 'Start QR session', color: '#0ea5e9' },
      { icon: Upload, label: 'Import CSV / Excel', color: '#6366f1' },
      { icon: CalendarDays, label: 'Monthly matrix', color: '#d97706' },
      { icon: BarChart3, label: 'Attendance trends', color: '#10b981' },
    ],
    secondaryGroup: 'Tools',
    secondaryRows: [
      { icon: AlertTriangle, label: 'At-risk alerts', color: '#e11d48' },
      { icon: Mail, label: 'Absence reasons', color: '#7c3aed' },
      { icon: FileSpreadsheet, label: 'PDF & Excel export', color: '#00876b' },
      { icon: Smartphone, label: 'Device approvals', color: '#0284c7' },
    ],
  },
  {
    id: 'qr-checkin',
    title: 'QR Check-in',
    tone: 'emerald',
    primaryGroup: 'Anti-proxy',
    primaryRows: [
      { icon: QrCode, label: 'Rotating QR tokens', color: '#00876b' },
      { icon: Clock, label: 'Time-bound windows', color: '#d97706' },
      { icon: Lock, label: 'Class-scoped scans', color: '#0f766e' },
      { icon: ShieldCheck, label: 'Screenshot blocking', color: '#059669' },
      { icon: CheckCircle2, label: 'Instant confirmation', color: '#16a34a' },
    ],
    secondaryGroup: 'Camera flow',
    secondaryRows: [
      { icon: BookOpen, label: 'Select enrolled class', color: '#2563eb' },
      { icon: Smartphone, label: 'Device match check', color: '#00876b' },
      { icon: Layers, label: 'Live count sync', color: '#7c3aed' },
    ],
  },
  {
    id: 'hods',
    title: 'HODs & Admins',
    tone: 'indigo',
    primaryGroup: 'Structure',
    primaryRows: [
      { icon: Building2, label: 'Departments & branches', color: '#4f46e5' },
      { icon: Layers, label: 'Semesters & batches', color: '#00876b' },
      { icon: BookOpen, label: 'Course assignments', color: '#0284c7' },
      { icon: UsersRound, label: 'Teacher permissions', color: '#7c3aed' },
      { icon: KeyRound, label: 'Join codes', color: '#d97706' },
    ],
    secondaryGroup: 'Oversight',
    secondaryRows: [
      { icon: BarChart3, label: 'Department reports', color: '#059669' },
      { icon: Smartphone, label: 'Device moderation', color: '#0ea5e9' },
      { icon: ShieldCheck, label: 'Scoped branch access', color: '#4f46e5' },
    ],
  },
  {
    id: 'students',
    title: 'Students',
    tone: 'olive',
    primaryGroup: 'Workspace',
    primaryRows: [
      { icon: QrCode, label: 'Scan attendance', color: '#00876b' },
      { icon: GraduationCap, label: 'Enrolled classes', color: '#65a30d' },
      { icon: CalendarDays, label: 'Session calendar', color: '#0284c7' },
      { icon: BarChart3, label: 'Period attendance %', color: '#d97706' },
      { icon: Mail, label: 'Submit absence note', color: '#7c3aed' },
    ],
    secondaryGroup: 'Onboarding',
    secondaryRows: [
      { icon: KeyRound, label: 'Dept & batch join', color: '#00876b' },
      { icon: Layers, label: 'Auto course sync', color: '#059669' },
      { icon: ShieldCheck, label: 'Guardian consent', color: '#0ea5e9' },
    ],
  },
  {
    id: 'device-guard',
    title: 'Device Guard',
    tone: 'mist',
    primaryGroup: 'Verification',
    primaryRows: [
      { icon: Smartphone, label: 'Fingerprint binding', color: '#0284c7' },
      { icon: ShieldCheck, label: '1 device per student', color: '#00876b' },
      { icon: UsersRound, label: 'Teacher & HOD review', color: '#4f46e5' },
      { icon: Lock, label: 'Revoke lost devices', color: '#e11d48' },
    ],
    secondaryGroup: 'Safeguards',
    secondaryRows: [
      { icon: CheckCircle2, label: 'Audit-logged changes', color: '#059669' },
      { icon: KeyRound, label: 'Session isolation', color: '#64748b' },
      { icon: Clock, label: 'Reason tracking', color: '#d97706' },
    ],
  },
  {
    id: 'exports',
    title: 'Exports',
    tone: 'amber',
    primaryGroup: 'Reports',
    primaryRows: [
      { icon: FileText, label: 'Branded PDF sheets', color: '#b45309' },
      { icon: FileSpreadsheet, label: 'Excel workbooks', color: '#00876b' },
      { icon: FileText, label: 'Clean CSV exports', color: '#0284c7' },
      { icon: UsersRound, label: 'Distinct student counts', color: '#7c3aed' },
    ],
    secondaryGroup: 'Efficiency',
    secondaryRows: [
      { icon: Layers, label: 'Batched DB reads', color: '#059669' },
      { icon: Clock, label: 'On-demand loading', color: '#d97706' },
      { icon: BarChart3, label: 'Period filtering', color: '#4f46e5' },
    ],
  },
];

export function FeatureDeck() {
  const trackRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLElement | null)[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const focusedIndex = hoveredIndex ?? activeIndex;

  const scrollCardIntoView = (idx: number) => {
    const track = trackRef.current;
    const card = cardRefs.current[idx];
    if (!track || !card) return;

    const padLeft = 20;
    const padRight = 72;
    const cardLeft = card.offsetLeft;
    const cardRight = cardLeft + card.offsetWidth;
    const viewLeft = track.scrollLeft;
    const viewRight = viewLeft + track.clientWidth;

    if (cardLeft - padLeft < viewLeft) {
      track.scrollTo({
        left: Math.max(0, cardLeft - padLeft),
        behavior: 'smooth',
      });
    } else if (cardRight + padRight > viewRight) {
      track.scrollTo({
        left: Math.max(0, cardRight + padRight - track.clientWidth),
        behavior: 'smooth',
      });
    }
  };

  const selectCard = (idx: number) => {
    const clamped = Math.max(0, Math.min(DECK_CARDS.length - 1, idx));
    setActiveIndex(clamped);
    setHoveredIndex(null);
    scrollCardIntoView(clamped);
  };

  const stepCard = (direction: -1 | 1) => {
    selectCard(activeIndex + direction);
  };

  return (
    <section id="features" className="nt-deck-section" aria-label="Platform capabilities">
      <div className="nt-home-container">
        <div className="nt-deck-header" data-scroll-reveal>
          <h2>Built for every role on campus.</h2>
          <Link href="/about" className="nt-deck-cta">
            See how it works
          </Link>
        </div>

        <div
          ref={trackRef}
          className="nt-deck-track"
          data-scroll-reveal
          onMouseLeave={() => setHoveredIndex(null)}
        >
          {DECK_CARDS.map((card, idx) => {
            const isActive = idx === focusedIndex;
            return (
              <article
                key={card.id}
                ref={(node) => {
                  cardRefs.current[idx] = node;
                }}
                tabIndex={0}
                className={`nt-deck-card nt-tone-${card.tone} ${
                  isActive ? 'is-active' : ''
                }`}
                onMouseEnter={() => setHoveredIndex(idx)}
                onFocus={() => selectCard(idx)}
                onClick={() => selectCard(idx)}
              >
                <div className="nt-deck-card-top">
                  <span className="nt-deck-card-title">
                    {card.title}
                    <i aria-hidden="true" />
                  </span>
                </div>

                <div className="nt-deck-sheet" aria-hidden="true">
                  <div className="nt-deck-sheet-bar">
                    <div className="nt-deck-dots">
                      <span />
                      <span />
                      <span />
                    </div>
                    <Sidebar size={11} strokeWidth={1.8} />
                  </div>

                  <div className="nt-deck-search">
                    <Search size={11} strokeWidth={2} />
                    <span>Search or jump</span>
                  </div>

                  <div className="nt-deck-home-row">
                    <span className="nt-deck-home-pill">
                      <Home size={11} strokeWidth={2.1} />
                      Home
                    </span>
                    <div className="nt-deck-mini-icons">
                      <Clock size={11} />
                      <CalendarDays size={11} />
                      <FileText size={11} />
                    </div>
                  </div>

                  <div className="nt-deck-group">
                    <small>{card.primaryGroup}</small>
                    <ul>
                      {card.primaryRows.map((row) => (
                        <li key={row.label}>
                          <row.icon
                            size={12}
                            strokeWidth={2}
                            style={{ color: row.color }}
                          />
                          <span>{row.label}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="nt-deck-group">
                    <small>{card.secondaryGroup}</small>
                    <ul>
                      {card.secondaryRows.map((row) => (
                        <li key={row.label}>
                          <row.icon
                            size={12}
                            strokeWidth={2}
                            style={{ color: row.color }}
                          />
                          <span>{row.label}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        <div className="nt-deck-controls">
          <button
            type="button"
            className="nt-deck-arrow"
            aria-label="Previous feature"
            disabled={activeIndex === 0}
            onClick={() => stepCard(-1)}
          >
            <ArrowLeft size={15} strokeWidth={2} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="nt-deck-arrow"
            aria-label="Next feature"
            disabled={activeIndex === DECK_CARDS.length - 1}
            onClick={() => stepCard(1)}
          >
            <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}
