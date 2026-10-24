'use client';
import { useState } from 'react';
import ModalLayer from '../ModalLayer';
import { BookOpen, Check, Plus, X } from 'lucide-react';
import { Class } from '@/types';
import { authRequest } from '@/lib/auth-context-email';

type Status = 'P' | 'A' | 'L' | null;
interface Session { id: string; name: string; status: Status }
interface Props { activeClass: Class; date: string; onClose: () => void; onUpdate: (value: Class) => void }
function initialRows(activeClass: Class, date: string) {
  const rows: Record<string, Session[]> = {};
  for (const student of activeClass.students) {
    const entry = student.attendance[date];
    rows[student.id] = typeof entry === 'string' ? [{ id: 'session_1', name: 'Session 1', status: entry }]
      : entry && 'sessions' in entry ? entry.sessions.map(session => ({ ...session }))
        : entry && 'status' in entry ? Array.from({ length: Math.min(entry.count || 1, 100) }, (_, index) => ({ id: `session_${index + 1}`, name: `Session ${index + 1}`, status: entry.status })) : [];
  }
  return rows;
}
export function DaySessionsDrawer({ activeClass, date, onClose, onUpdate }: Props) {
  const [rows, setRows] = useState(() => initialRows(activeClass, date));
  const [original] = useState(() => initialRows(activeClass, date));
  const [count, setCount] = useState(() => Math.max(1, ...Object.values(initialRows(activeClass, date)).map(sessions => sessions.length)));
  const [selected, setSelected] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  function mark(identifier: number, status: Exclude<Status, null>) {
    setSaved(false);
    setRows(current => {
      const sessions = Array.from({ length: count }, (_, index) => current[identifier]?.[index] || { id: `session_${index + 1}`, name: `Session ${index + 1}`, status: null });
      sessions[selected] = { ...sessions[selected], status: sessions[selected].status === status ? null : status };
      return { ...current, [identifier]: sessions };
    });
  }
  async function save() {
    setBusy(true); setError(''); setSaved(false);
    try {
      // Preserve order: each legacy endpoint updates one student's day.
      for (const student of activeClass.students) {
        const sessions = rows[student.id] || [];
        if (JSON.stringify(sessions) === JSON.stringify(original[student.id] || [])) continue;
        await authRequest(`/classes/${activeClass.id}/multi-session-attendance`, { method: 'PUT', body: JSON.stringify({ student_id: String(student.id), date, sessions }) });
      }
      const fresh = await authRequest<{ class: Class }>(`/classes/${activeClass.id}`);
      onUpdate(fresh.class); setSaved(true);
    } catch (err) {
      setError((err instanceof Error ? err.message : 'Unable to save session.') + ' Any completed changes are saved. Review the sheet before retrying.');
      try { const fresh = await authRequest<{ class: Class }>(`/classes/${activeClass.id}`); onUpdate(fresh.class); } catch { /* Keep the actionable save error visible. */ }
    } finally { setBusy(false); }
  }
  return <ModalLayer onClose={onClose} closeDisabled={busy} labelledBy="day-sessions-title"><div className="classroom-session-overlay"><aside className="classroom-session-drawer classroom-day-sessions">
    <header><h2 id="day-sessions-title">{new Date(date + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })} · Sessions</h2><button onClick={onClose} aria-label="Close day sessions" disabled={busy}><X size={18}/></button></header>
    <div className="classroom-session-tabs" role="tablist" aria-label="Attendance sessions">{Array.from({ length: count }, (_, index) => <button role="tab" aria-selected={selected === index} key={index} onClick={() => setSelected(index)}>Session {index + 1}</button>)}</div>
    <div className="classroom-session-person"><BookOpen size={18}/><div><strong>{activeClass.subject || activeClass.name}</strong><span>{activeClass.students.length} students · Session {selected + 1}</span></div></div>
    <div className="classroom-session-body">
      {error && <div className="classroom-error" role="alert">{error}</div>}{saved && <div className="classroom-import-valid" role="status"><Check size={17}/>Session saved successfully.</div>}
      {activeClass.students.length ? <table><thead><tr><th>#</th><th>Student name</th><th>Status</th></tr></thead><tbody>{activeClass.students.map((student, index) => <tr key={student.id}><td>{index + 1}</td><td>{student.name}</td><td><div className="classroom-status-picker">{(['P', 'A', 'L'] as const).map(status => <button data-status={status} aria-pressed={rows[student.id]?.[selected]?.status === status} aria-label={`${student.name}: ${status === 'P' ? 'Present' : status === 'A' ? 'Absent' : 'Late'}`} key={status} onClick={() => mark(student.id, status)}>{status}</button>)}</div></td></tr>)}</tbody></table> : <p className="classroom-muted">Add students to this class before marking attendance.</p>}
    </div>
    <footer><button disabled={busy || count >= 100} onClick={() => { setCount(count + 1); setSelected(count); setSaved(false); }}><Plus size={15}/>Add another session</button><button disabled={busy || !activeClass.students.length} className="primary" onClick={() => void save()}><Check size={15}/>{busy ? 'Saving…' : 'Save session'}</button></footer>
  </aside></div></ModalLayer>;
}
