'use client';
import { Plus, Upload } from 'lucide-react';
interface EmptyStateProps { onCreateClass: () => void; onImportRoster?: () => void }
export const EmptyState = ({ onCreateClass, onImportRoster }: EmptyStateProps) => <div className="classroom-first-class">
  <div className="classroom-sheet-title"><div><h1>My classes</h1><p>Create your first class to start taking attendance.</p></div></div>
  <section>
    <svg viewBox="0 0 300 170" role="img" aria-label="An empty classroom ready for your first class"><ellipse cx="150" cy="157" rx="125" ry="7" fill="#e0f1eb"/><path d="M40 145V53a8 8 0 0 1 8-8h210v101" fill="#edf7f4"/><rect x="101" y="15" width="139" height="97" rx="3" fill="#cee5dd"/><rect x="106" y="20" width="129" height="84" fill="#7ab3a1"/><path d="M112 101h118" stroke="#eff8f5" strokeWidth="4"/><path d="M87 90h77v10H87z" fill="#c6b69a"/><path d="m97 99-6 56m63-56 8 56" stroke="#608e7e" strokeWidth="5"/><rect x="116" y="69" width="34" height="27" rx="4" fill="#83a495"/><path d="m119 95-5 60m34-60 6 60m-39-17h37" stroke="#416d5f" strokeWidth="4"/><path d="M40 132c-15-6-17-22-13-27 9 2 14 13 13 27m1-8c-2-17 5-29 12-30 3 11-3 24-12 30m0 16v-27" fill="#7fb6a4" stroke="#619d87" strokeWidth="2"/><path d="M30 136h25l-4 21H34z" fill="#8bbbab"/></svg>
    <h2>Your first class starts here</h2><p>Create a class, add your students, and start taking attendance<br className="hidden sm:block"/> in a few simple steps.</p>
    <div className="classroom-first-actions"><button className="primary" onClick={onCreateClass}><Plus size={17}/>Create class</button><button onClick={onImportRoster||onCreateClass}><Upload size={17}/>Import roster</button></div>
    <ol>{[{title:'Create',copy:'Set a class name and subject (optional)'},{title:'Invite',copy:'Share your class code with students'},{title:'Mark',copy:'Start taking attendance your way'}].map((step,index)=><li key={step.title}><span>{index+1}</span><strong>{step.title}</strong><p>{step.copy}</p></li>)}</ol>
  </section>
</div>;
