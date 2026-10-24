import type { Metadata } from 'next';
import Image from 'next/image';
import { BookOpen, Check, Diamond, Target } from 'lucide-react';
import { LearningScene, PublicChrome } from '../components/PublicChrome';
import { LERNOVA_TEAM, LERNOVA_UNIVERSITY } from '@/lib/brand';
import styles from './about.module.css';

export const metadata: Metadata = {
  title: 'About Lernova Attendsheets',
  description: 'Our mission, values, and the student team at Atharva University building Lernova Attendsheets for educators and institutions.',
};

const principles = [
  { title: 'Our Mission', description: 'To empower educators with tools that simplify attendance management, allowing them to focus on teaching and student support.' },
  { title: 'Our Vision', description: 'To become the world’s most trusted attendance management platform, improving education through innovative technology.' },
] as const;

const benefits = [
  { title: 'Built for Educators', description: 'Designed around real classroom needs, from a teacher’s first class to a growing institution. Every feature starts with the teaching day.' },
  { title: 'Data-Driven Decisions', description: 'Understand attendance patterns with clear reports and class insights that help you identify students who may need support.' },
  { title: 'Secure & Reliable', description: 'Role-based access, trusted-device approval, and protected sign-in help keep student records accessible to the right people.' },
  { title: 'Easy to Use', description: 'An intuitive workspace for creating classes, adding students, and recording attendance with fewer repetitive steps.' },
  { title: 'Flexible & Customizable', description: 'Add custom fields, import CSV or Excel records, and export attendance reports that fit the way your classroom works.' },
  { title: 'Always Improving', description: 'We continue shaping Lernova around feedback from educators and students, with a focus on making everyday work simpler.' },
] as const;

export default function AboutPage() {
  return (
    <PublicChrome>
      <div className={`ln-container ${styles.about}`}>
        <section className={styles.hero} aria-labelledby="about-title">
          <div className={styles.heroCopy}>
            <div className="ln-home-tag">OUR STORY</div>
            <h1 id="about-title">More time for teaching.<br />Less time on attendance.</h1>
            <p>Lernova Attendsheets was created to make attendance simple and dependable for Indian classrooms and institutions. We believe teachers should spend less time on repetitive work and more time with students.</p>
            <p className={styles.heroNote}>From a single classroom to a growing campus, Lernova helps educators keep attendance organised, transparent and accessible to those who need it.</p>
          </div>
          <div className={styles.heroScene}><LearningScene /></div>
        </section>

        <section className={styles.panels} aria-label="Our purpose, values and team">
          <article className={styles.panel}>
            <header className={styles.panelHeading}><span className={styles.panelIcon}><Target size={23} strokeWidth={1.8} aria-hidden="true" /></span><h2>Our purpose</h2></header>
            <div className={styles.purposeDetails}>{principles.map(({ title, description }) => <div key={title}><h3>{title}</h3><p>{description}</p></div>)}</div>
          </article>
          <article className={styles.panel}>
            <header className={styles.panelHeading}><span className={styles.panelIcon}><Diamond size={23} strokeWidth={1.8} aria-hidden="true" /></span><h2>Our Values</h2></header>
            <p>Innovation, integrity, and user-first design guide every decision we make. Your success is our success.</p>
            <ul className={styles.productValues}>{['Built for real classrooms', 'Simple and easy to adopt', 'Reliable and secure', 'Useful insights, not just records', 'Designed for India’s diverse education ecosystem'].map(value => <li key={value}><Check size={13} aria-hidden="true" /><span>{value}</span></li>)}</ul>
          </article>
          <article className={`${styles.panel} ${styles.teamPanel}`}>
            <header className={styles.teamHeading}><Image src="/clogo.png" alt="" width={34} height={34} /><h2>The Lernova Team</h2></header>
            <ul className={styles.teamMembers}>{LERNOVA_TEAM.map(name => <li key={name}><span className={styles.initials} aria-hidden="true">{name.split(' ').map(part => part[0]).join('')}</span><span>{name}</span></li>)}</ul>
            <p className={styles.university}>Students at {LERNOVA_UNIVERSITY}</p>
          </article>
        </section>

        <section className={styles.reasons} aria-labelledby="why-lernova">
          <header className={styles.sectionHeading}><h2 id="why-lernova">Why Choose Us?</h2><p>Thoughtful tools for the everyday teaching day.</p></header>
          <ul className={styles.benefits}>
            {benefits.map(({ title, description }) => <li key={title}><span className={styles.benefitIcon}><Check size={17} strokeWidth={2} aria-hidden="true" /></span><div><h3>{title}</h3><p>{description}</p></div></li>)}
          </ul>
        </section>

        <section className={styles.story} aria-labelledby="student-team-title">
          <span className={styles.storyIcon}><BookOpen size={25} strokeWidth={1.7} aria-hidden="true" /></span>
          <div>
            <h2 id="student-team-title">Built by Passionate Students</h2>
            <p>Lernova Attendsheets, a product of Lernova, is created by students at Atharva University who understand the challenges educators face. We’re committed to building tools that make a real difference in education.</p>
          </div>
        </section>
      </div>
    </PublicChrome>
  );
}
