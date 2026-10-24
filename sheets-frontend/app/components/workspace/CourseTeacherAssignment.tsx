'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { classForTeachingUnit, teachingKindsFor, unitPath } from '@/lib/institution-structure';
import { workspaceApi } from '@/lib/workspace-api';
import type { AcademicUnit, WorkspaceData } from '@/types/workspace';

/** Used by Structure and Classes, so assigning a teacher always opens the same
 * course class and preserves its existing roster, code and attendance. */
export default function CourseTeacherAssignment({ data, unit, token, onSaved, onCancel }: {
  data: WorkspaceData; unit: AcademicUnit; token: string | null; onSaved: () => void; onCancel?: () => void;
}) {
  const existing = classForTeachingUnit(data, unit);
  const assigned = !!existing || !!unit.has_class;
  const currentTeacher = String(existing?.teacher_id || unit.assigned_teacher_id || '');
  const [teacher, setTeacher] = useState(currentTeacher);
  const [adopt, setAdopt] = useState('');
  const [enrollment, setEnrollment] = useState(String(existing?.enrollment_mode || 'enrollment_via_id'));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  const saving = useRef(false);
  useEffect(() => () => request.current?.abort(), []);
  const units = data.structure?.units || [];
  const path = unitPath(unit.id, units, data.departments);
  const batchId = path.find(node => node.kind === 'batch')?.id;
  const teachingKinds = teachingKindsFor(data);
  const candidates = assigned || !batchId ? [] : data.classes.filter(row => {
    if (String(row.batch_id || '') !== String(batchId)) return false;
    const current = units.find(item => item.id === row.academic_unit_id);
    return !current || !teachingKinds.includes(current.kind);
  });
  const currentUnavailable = !!currentTeacher && !data.teachers.some(person => String(person.id) === currentTeacher);
  const manager = data.user.role === 'owner' || data.user.role === 'hod';

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving.current || !manager) return;
    if (!teacher || (!data.teachers.some(person => String(person.id) === teacher) && teacher !== currentTeacher)) {
      setError('Choose a teacher from your institution.'); return;
    }
    if (adopt && !candidates.some(row => String(row.id) === adopt)) { setError('Choose an available existing class in this batch.'); return; }
    const controller = new AbortController(); request.current = controller;
    saving.current = true; setBusy(true); setError('');
    try {
      const legacy = candidates.find(row => String(row.id) === adopt);
      await workspaceApi(`/enterprise/academic-units/${encodeURIComponent(unit.id)}/assign-teacher`, token, {
        method: 'POST', signal: controller.signal,
        body: JSON.stringify({ teacher_id: teacher, enrollment_mode: enrollment, ...(legacy ? { class_id: legacy.id } : {}) }),
      });
      if (!controller.signal.aborted) onSaved();
    } catch (failure) { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Unable to assign this teacher. Please retry.'); }
    finally { saving.current = false; if (!controller.signal.aborted) setBusy(false); }
  }

  return <form onSubmit={submit}>
    <p className="as-dialog-description"><strong>{unit.name}</strong><br/>{path.slice(0, -1).map(node => String(node.name)).join(' → ')}<br/>{assigned ? 'Changing the teacher keeps the existing students, Class Code and attendance.' : 'This course becomes the teacher’s attendance class when assigned.'}</p>
    {error && <div className="ws-notice error" role="alert">{error}</div>}
    {!manager && <div className="ws-notice warning">Only institution and department admins can assign teachers.</div>}
    <fieldset disabled={busy || !manager} style={{ padding: 0, margin: 0, border: 0, minWidth: 0 }}>
      <label className="ws-field"><span>Teacher *</span><select data-initial-focus required value={teacher} onChange={event => setTeacher(event.target.value)}><option value="">Select teacher</option>{currentUnavailable && <option value={currentTeacher}>{String(existing?.teacher_name || unit.assigned_teacher_name || 'Current assigned teacher')}</option>}{data.teachers.map(person => <option key={String(person.id)} value={String(person.id)}>{String(person.name)}</option>)}</select></label>
      {!data.teachers.length && !currentTeacher && <p className="as-dialog-description">Add or invite a teacher before assigning this class.</p>}
      {!assigned && candidates.length > 0 && <label className="ws-field"><span>Existing class <small>(optional)</small></span><select value={adopt} onChange={event => {
        setAdopt(event.target.value); const row = candidates.find(item => String(item.id) === event.target.value);
        if (row?.enrollment_mode) setEnrollment(String(row.enrollment_mode));
      }}><option value="">Create this course’s class</option>{candidates.map(row => <option key={String(row.id)} value={String(row.id)}>{String(row.name)} · {Array.isArray(row.students) ? row.students.length : 0} students</option>)}</select><small>Link a class already in this batch to retain its students, code and attendance. Its name will match the course.</small></label>}
      <label className="ws-field"><span>Enrollment method *</span><select required disabled={assigned || !!adopt} value={enrollment} onChange={event => setEnrollment(event.target.value)}><option value="manual_entry">Manual entry</option><option value="enrollment_via_id">Student enrollment via Class Code</option><option value="import_data">Import CSV or Excel</option></select>{(assigned || adopt) && <small>The existing class keeps its enrollment method. You can change it in class settings.</small>}</label>
      <div className="ws-dialog-actions">{onCancel && <button type="button" className="ws-button" disabled={busy} onClick={onCancel}>Cancel</button>}<button type="submit" className="ws-button primary" disabled={busy || !manager || (!data.teachers.length && !currentTeacher)}>{busy ? 'Saving…' : assigned ? 'Save teacher assignment' : 'Assign teacher'}</button></div>
    </fieldset>
  </form>;
}
