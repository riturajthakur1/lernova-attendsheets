import type { Metadata } from 'next';
import Link from 'next/link';
import { Check } from 'lucide-react';
import { PublicChrome } from '../components/PublicChrome';
import styles from './about.module.css';

export const metadata: Metadata = {
  title: 'About Lernova',
  description:
    'A story of classrooms, attendance registers, and why we built Lernova Attendsheets for educators and institutions.',
};

const principles = [
  {
    title: 'Our Mission',
    description:
      'To empower educators with tools that simplify attendance management, allowing them to focus on teaching and student support.',
  },
  {
    title: 'Our Vision',
    description:
      'To become the most trusted attendance management platform for classrooms and campuses, improving education through calm, dependable technology.',
  },
] as const;

const productValues = [
  'Built for real classrooms',
  'Simple and easy to adopt',
  'Reliable and secure',
  'Useful insights, not just records',
  'Designed for India’s diverse education ecosystem',
] as const;

const benefits = [
  {
    title: 'Built for Educators',
    description:
      'Designed around real classroom needs, from a teacher’s first class to a growing institution. Every feature starts with the teaching day.',
  },
  {
    title: 'Data-Driven Decisions',
    description:
      'Understand attendance patterns with clear reports and class insights that help you identify students who may need support.',
  },
  {
    title: 'Secure & Reliable',
    description:
      'Role-based access, trusted-device approval, and protected sign-in help keep student records accessible to the right people.',
  },
  {
    title: 'Easy to Use',
    description:
      'An intuitive workspace for creating classes, adding students, and recording attendance with fewer repetitive steps.',
  },
  {
    title: 'Flexible & Customizable',
    description:
      'Add custom fields, import CSV or Excel records, and export attendance reports that fit the way your classroom works.',
  },
  {
    title: 'Always Improving',
    description:
      'We continue shaping Lernova around feedback from educators and students, with a focus on making everyday work simpler.',
  },
] as const;

function ClassroomDesksScene() {
  return (
    <svg viewBox="0 0 380 184" fill="none" aria-hidden="true">
      {/* Ground baseline */}
      <line
        x1="8"
        y1="174"
        x2="372"
        y2="174"
        stroke="#111111"
        strokeWidth="1.6"
        strokeLinecap="round"
      />

      {/* Person 1 (left, gesturing at laptop & sheet) */}
      <g>
        {/* Hair back + face */}
        <path
          d="M44 45c-11 0-17 9-16 21 0 9-5 14-7 20 8 3 16 1 19-4l17-6c2-17-3-31-13-31z"
          fill="#111111"
        />
        <path
          d="M42 54c0-7 6-12 13-12 6 0 11 5 11 13 0 8-5 14-12 14-7 0-12-6-12-15z"
          fill="#ffffff"
          stroke="#111111"
          strokeWidth="1.6"
        />
        <circle cx="58" cy="54" r="1.4" fill="#111111" />
        <circle cx="63" cy="54" r="1.4" fill="#111111" />
        <path d="M56 61c2 2 5 2 7 0" stroke="#111111" strokeWidth="1.4" strokeLinecap="round" />

        {/* Torso & arms */}
        <path
          d="M41 72c-8 4-11 16-10 31l25 5c4-11 2-25-6-35-3-2-6-2-9-1z"
          fill="#ffffff"
          stroke="#111111"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M52 80l17 8c3 1 5-3 7-7"
          stroke="#111111"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path
          d="M40 88l18 14h21"
          stroke="#111111"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Legs & chair */}
        <path
          d="M32 103l29 3c4 1 6 5 6 10v34l-11 2-4-30-16-4-4-15z"
          fill="#111111"
        />
        <path
          d="M27 110c-5 0-8 4-8 11 0 12 7 18 17 18h20v6H35c-11 0-21-9-21-24 0-6 5-11 13-11z"
          fill="#111111"
        />
        <line x1="36" y1="145" x2="36" y2="168" stroke="#111111" strokeWidth="2.2" />
        <path d="M24 168h24" stroke="#111111" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="26" cy="171.5" r="2.2" fill="#111111" />
        <circle cx="46" cy="171.5" r="2.2" fill="#111111" />
        <path d="M56 150l14 14-8 6-8-14z" fill="#111111" />

        {/* Desk 1 & laptop */}
        <line x1="65" y1="104" x2="128" y2="104" stroke="#111111" strokeWidth="1.8" />
        <line x1="78" y1="104" x2="78" y2="174" stroke="#111111" strokeWidth="1.6" />
        <line x1="119" y1="104" x2="119" y2="174" stroke="#111111" strokeWidth="1.6" />
        <path
          d="M84 104h26l8-22H92l-8 22z"
          fill="#ffffff"
          stroke="#111111"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </g>

      {/* Person 2 (center, leaning on desk looking fatigued) */}
      <g>
        <path
          d="M178 44c-9 0-14 6-14 15 0 4 1 7 3 9 3-5 11-5 18-5 4 0 7-4 7-9 0-6-5-10-14-10z"
          fill="#111111"
        />
        <path
          d="M166 57c0-7 5-11 11-11 7 0 11 5 11 12 0 7-4 13-11 13-6 0-11-6-11-14z"
          fill="#ffffff"
          stroke="#111111"
          strokeWidth="1.6"
        />
        <circle cx="171" cy="57" r="1.3" fill="#111111" />
        <circle cx="176" cy="57" r="1.3" fill="#111111" />
        <line x1="170" y1="64" x2="176" y2="64" stroke="#111111" strokeWidth="1.3" strokeLinecap="round" />

        {/* Body & chin-on-hand arm */}
        <path
          d="M170 72l20 4 6 28-24 2-6-22c-1-5 1-10 4-12z"
          fill="#ffffff"
          stroke="#111111"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M173 79l-10 21h9"
          stroke="#111111"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M180 78l-6-10"
          stroke="#111111"
          strokeWidth="1.6"
          strokeLinecap="round"
        />

        {/* Legs & chair */}
        <path d="M167 104h28v10l-14 38-10-2 7-32-13-2z" fill="#111111" />
        <path
          d="M196 109c7 0 10 5 10 13 0 11-6 18-16 18h-20v6h21c12 0 21-9 21-24 0-7-5-13-16-13z"
          fill="#111111"
        />
        <line x1="190" y1="146" x2="190" y2="168" stroke="#111111" strokeWidth="2.2" />
        <path d="M178 168h24" stroke="#111111" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="180" cy="171.5" r="2.2" fill="#111111" />
        <circle cx="200" cy="171.5" r="2.2" fill="#111111" />

        {/* Desk 2 & laptop */}
        <line x1="138" y1="104" x2="179" y2="104" stroke="#111111" strokeWidth="1.8" />
        <line x1="147" y1="104" x2="147" y2="174" stroke="#111111" strokeWidth="1.6" />
        <path
          d="M145 104h20l-7-21h-19l6 21z"
          fill="#ffffff"
          stroke="#111111"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </g>

      {/* Person 3 (right, working at desk) */}
      <g>
        <path
          d="M312 38c-10 0-17 7-16 18 2 5 6 7 11 6 7 2 14-1 18-8 3-8-2-16-13-16z"
          fill="#111111"
        />
        <path
          d="M298 57c0-7 5-12 12-12 6 0 12 5 12 12 0 8-5 14-12 14-7 0-12-6-12-14z"
          fill="#ffffff"
          stroke="#111111"
          strokeWidth="1.6"
        />
        <circle cx="303" cy="57" r="1.4" fill="#111111" />
        <circle cx="308" cy="57" r="1.4" fill="#111111" />
        <path d="M303 63c2 2 5 2 7 0" stroke="#111111" strokeWidth="1.4" strokeLinecap="round" />

        {/* Shirt & typing arm */}
        <path
          d="M302 72c8-2 16 1 20 8l3 24h-27l-2-23c0-5 2-8 6-9z"
          fill="#ffffff"
          stroke="#111111"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M303 82l-26 20h14"
          stroke="#111111"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Legs & chair */}
        <path d="M286 104h38v11l-22 3-7 32-11-2 7-31z" fill="#111111" />
        <path
          d="M326 108c6 0 10 5 10 14 0 11-7 18-18 18h-22v6h23c13 0 22-9 22-24 0-8-5-14-15-14z"
          fill="#111111"
        />
        <line x1="319" y1="146" x2="319" y2="168" stroke="#111111" strokeWidth="2.2" />
        <path d="M307 168h24" stroke="#111111" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="309" cy="171.5" r="2.2" fill="#111111" />
        <circle cx="329" cy="171.5" r="2.2" fill="#111111" />

        {/* Desk 3 & laptop */}
        <line x1="234" y1="104" x2="294" y2="104" stroke="#111111" strokeWidth="1.8" />
        <line x1="244" y1="104" x2="244" y2="174" stroke="#111111" strokeWidth="1.6" />
        <line x1="286" y1="104" x2="286" y2="174" stroke="#111111" strokeWidth="1.6" />
        <path
          d="M250 104h22l-7-22h-21l6 22z"
          fill="#ffffff"
          stroke="#111111"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}

function SteppingAwayScene() {
  return (
    <svg viewBox="0 0 380 184" fill="none" aria-hidden="true">
      {/* Ground baseline */}
      <line
        x1="8"
        y1="174"
        x2="372"
        y2="174"
        stroke="#111111"
        strokeWidth="1.6"
        strokeLinecap="round"
      />

      {/* Empty swivel chair */}
      <g>
        <ellipse cx="222" cy="116" rx="13" ry="20" fill="#111111" />
        <path
          d="M210 139h28"
          stroke="#111111"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <line x1="224" y1="139" x2="224" y2="167" stroke="#111111" strokeWidth="2.2" />
        <path d="M210 168h28" stroke="#111111" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="212" cy="171.5" r="2.2" fill="#111111" />
        <circle cx="224" cy="171.5" r="2.2" fill="#111111" />
        <circle cx="236" cy="171.5" r="2.2" fill="#111111" />
      </g>

      {/* Motion swirl behind educator */}
      <path
        d="M256 112c-8-4-12-10-12-17"
        stroke="#111111"
        strokeWidth="1.4"
        strokeLinecap="round"
      />

      {/* Educator stepping back and looking thoughtfully */}
      <g>
        {/* Hair & face */}
        <path
          d="M300 32c-10 0-17 7-16 17 0 6 4 8 8 8 8 2 16-2 19-10 2-8-3-15-11-15z"
          fill="#111111"
        />
        <path
          d="M288 53c0-8 5-13 12-13 7 0 12 6 12 13 0 8-5 14-12 14-7 0-12-6-12-14z"
          fill="#ffffff"
          stroke="#111111"
          strokeWidth="1.6"
        />
        <circle cx="293" cy="53" r="1.4" fill="#111111" />
        <circle cx="298" cy="53" r="1.4" fill="#111111" />
        <path d="M294 60c2 1.5 4 1.5 6 0" stroke="#111111" strokeWidth="1.4" strokeLinecap="round" />

        {/* Shirt & raised gesturing arm */}
        <path
          d="M292 68l18 2c4 1 7 5 7 11l3 31h-30l-3-31c-1-7 1-12 5-13z"
          fill="#ffffff"
          stroke="#111111"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M291 79l-14 14-11-8"
          stroke="#111111"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M266 85l-3-6m3 6l-6 1"
          stroke="#111111"
          strokeWidth="1.4"
          strokeLinecap="round"
        />

        {/* Trousers & shoes stepping right */}
        <path
          d="M290 112h29l17 55-12 4-16-43-15 41-12-4z"
          fill="#111111"
        />
        <path d="M281 171h14m32 0h15" stroke="#111111" strokeWidth="2.4" strokeLinecap="round" />
      </g>
    </svg>
  );
}

function VerifiedQrScene() {
  return (
    <svg viewBox="0 0 380 184" fill="none" aria-hidden="true">
      {/* Ground baseline */}
      <line
        x1="8"
        y1="174"
        x2="372"
        y2="174"
        stroke="#111111"
        strokeWidth="1.6"
        strokeLinecap="round"
      />

      {/* Classroom display stand with rotating QR */}
      <g>
        <rect
          x="132"
          y="30"
          width="116"
          height="92"
          rx="10"
          fill="#ffffff"
          stroke="#111111"
          strokeWidth="1.7"
        />
        <line x1="154" y1="122" x2="146" y2="174" stroke="#111111" strokeWidth="1.7" />
        <line x1="226" y1="122" x2="234" y2="174" stroke="#111111" strokeWidth="1.7" />

        {/* Monochrome QR matrix inside frame */}
        <rect x="150" y="48" width="22" height="22" rx="3" stroke="#111111" strokeWidth="1.8" />
        <rect x="156" y="54" width="10" height="10" fill="#111111" />
        <rect x="208" y="48" width="22" height="22" rx="3" stroke="#111111" strokeWidth="1.8" />
        <rect x="214" y="54" width="10" height="10" fill="#111111" />
        <rect x="150" y="84" width="22" height="22" rx="3" stroke="#111111" strokeWidth="1.8" />
        <rect x="156" y="90" width="10" height="10" fill="#111111" />
        <path
          d="M182 52h16M182 64h8M196 64h4M182 76h10M198 76h28M182 88h14M204 88h18M182 100h8M196 100h16"
          stroke="#111111"
          strokeWidth="2.4"
          strokeLinecap="round"
        />

        {/* Emerald verified badge */}
        <circle cx="245" cy="34" r="13" fill="#00876b" stroke="#ffffff" strokeWidth="2.4" />
        <path
          d="M239.5 34.5l3.5 3.5 7.5-7.5"
          stroke="#ffffff"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>

      {/* Educator on left pointing calmly to screen */}
      <g>
        <path
          d="M66 36c-10 0-16 8-15 19 1 7-4 12-5 16 7 2 14 0 18-5l12-4c2-15-2-26-10-26z"
          fill="#111111"
        />
        <path
          d="M64 46c0-7 5-11 11-11 7 0 11 5 11 12 0 7-4 13-11 13-6 0-11-6-11-14z"
          fill="#ffffff"
          stroke="#111111"
          strokeWidth="1.6"
        />
        <circle cx="78" cy="46" r="1.3" fill="#111111" />
        <circle cx="83" cy="46" r="1.3" fill="#111111" />
        <path d="M77 52c2 1.8 4.5 1.8 6 0" stroke="#111111" strokeWidth="1.3" strokeLinecap="round" />

        <path
          d="M63 63l20 3 4 38H59l-2-29c0-6 2-10 6-12z"
          fill="#ffffff"
          stroke="#111111"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M83 74l30-8"
          stroke="#111111"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path d="M60 104h26l6 67-11 1-9-46-8 46-11-1z" fill="#111111" />
      </g>

      {/* Student on right checking in on trusted device */}
      <g>
        <path
          d="M312 62c-9 0-15 7-14 16 0 4 2 7 5 9l15-2c3-4 4-8 4-12 0-7-4-11-10-11z"
          fill="#111111"
        />
        <path
          d="M298 73c0-7 5-11 11-11 6 0 11 5 11 11 0 8-5 13-11 13-6 0-11-5-11-13z"
          fill="#ffffff"
          stroke="#111111"
          strokeWidth="1.6"
        />
        <circle cx="303" cy="73" r="1.3" fill="#111111" />
        <circle cx="308" cy="73" r="1.3" fill="#111111" />

        <path
          d="M297 88l20 2 5 26h-27l-2-18c0-5 1-9 4-10z"
          fill="#ffffff"
          stroke="#111111"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M297 96l-15 11"
          stroke="#111111"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        {/* Handheld smartphone */}
        <rect
          x="274"
          y="97"
          width="10"
          height="16"
          rx="2"
          fill="#ffffff"
          stroke="#111111"
          strokeWidth="1.6"
        />

        {/* Student seated legs & stool */}
        <path d="M286 116h34v12l-16 3-7 39h-11l5-38z" fill="#111111" />
        <path d="M314 134h20v40M324 134v40" stroke="#111111" strokeWidth="1.7" />
      </g>
    </svg>
  );
}

export default function AboutPage() {
  return (
    <PublicChrome footerVariant="about">
      <div className={styles.page}>
        <div className={styles.container}>
          <header className={styles.hero} aria-labelledby="about-title">
            <p className={styles.eyebrow}>About Lernova</p>
            <h1 id="about-title">A story of classrooms and the future of attendance</h1>
          </header>

          <div className={styles.storyList}>
            <section className={styles.beat} aria-label="The everyday attendance problem">
              <div className={styles.art}>
                <ClassroomDesksScene />
              </div>
              <div className={styles.copy}>
                <p>
                  Hi there! If you’re reading this, you’ve probably spent plenty of mornings in a
                  classroom — calling roll names aloud, passing sign-in sheets down crowded rows,
                  or chasing spreadsheets after every lecture.
                </p>
              </div>
            </section>

            <section className={styles.beat} aria-label="Why fragmented registers fail">
              <div className={styles.art}>
                <SteppingAwayScene />
              </div>
              <div className={styles.copy}>
                <p>
                  Teachers still keep ten tabs open: one for rosters, one for daily attendance, one
                  for spreadsheets, one for department reports, and on, and on…
                </p>
                <p>
                  <strong>But</strong> have you ever stopped to ask why marking presence in a
                  fifty-minute lecture still steals ten minutes — or why proxy check-ins undermine
                  every record you collect?
                </p>
                <p>
                  To answer these questions, and to explain why we created Lernova Attendsheets, we
                  looked directly at how real campuses teach every day.
                </p>
              </div>
            </section>

            <section className={styles.beat} aria-label="How Lernova solves it">
              <div className={styles.art}>
                <VerifiedQrScene />
              </div>
              <div className={styles.copy}>
                <p>
                  We designed Lernova so attendance happens in seconds — with{' '}
                  <strong>time-bound rotating QR codes</strong> and{' '}
                  <strong>trusted student devices</strong> that stop screenshot sharing before it
                  starts.
                </p>
                <p>
                  From a single independent teacher’s batch to multi-department colleges and
                  universities, every check-in turns immediately into verified records, at-risk
                  alerts, and export-ready sheets.
                </p>
              </div>
            </section>
          </div>

          <section className={styles.section} aria-labelledby="mission-vision-heading">
            <header className={styles.sectionHeader}>
              <h2 id="mission-vision-heading">Our purpose and principles</h2>
              <p>Simple, transparent attendance built around Indian classrooms and campuses.</p>
            </header>

            <div className={styles.principlesGrid}>
              {principles.map(({ title, description }) => (
                <article className={styles.principle} key={title}>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </article>
              ))}
            </div>

            <div className={styles.valuesBlock}>
              <h3>What guides how we build</h3>
              <ul className={styles.valuesList}>
                {productValues.map((value) => (
                  <li key={value}>
                    <Check size={15} strokeWidth={2.2} aria-hidden="true" />
                    <span>{value}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section className={styles.section} aria-labelledby="why-lernova">
            <header className={styles.sectionHeader}>
              <h2 id="why-lernova">Built for the teaching day</h2>
              <p>Thoughtful tools for teachers, students, and institution administrators.</p>
            </header>

            <ul className={styles.benefitsGrid}>
              {benefits.map(({ title, description }) => (
                <li key={title}>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </li>
              ))}
            </ul>
          </section>

          <section className={styles.closing} aria-labelledby="about-cta-heading">
            <h2 id="about-cta-heading">Bring calm attendance to your campus.</h2>
            <div className={styles.closingActions}>
              <Link className={styles.ctaPrimary} href="/auth?mode=signup">
                Get Lernova free
              </Link>
              <Link className={styles.ctaSecondary} href="/demo">
                Request a demo
              </Link>
            </div>
          </section>
        </div>
      </div>
    </PublicChrome>
  );
}
