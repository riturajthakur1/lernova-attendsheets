'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { courseClassOptions, rootLevel, structureFor, teachingKindsFor } from '@/lib/institution-structure';
import { workspaceApi } from '@/lib/workspace-api';
import type { WorkspaceData, WorkspaceRecord } from '@/types/workspace';

export default function ClassSettingsForm({ data, row, token, onSaved }: {
  data: WorkspaceData; row?: WorkspaceRecord; token: string | null; onSaved: () => void;
}) {
  const [name, setName] = useState(String(row?.name || ''));
  const [subject, setSubject] = useState(String(row?.subject || ''));
  const [teacher, setTeacher] = useState(String(row?.teacher_id || (data.user.role === 'teacher' ? data.user.id : '')));
  const [unit, setUnit] = useState(String(row?.academic_unit_id || ''));
  const [department, setDepartment] = useState(String(row?.department_id || ''));
  const [enrollment, setEnrollment] = useState(String(row?.enrollment_mode || 'enrollment_via_id'));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const saving = useRef(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const structure = structureFor(data);
  const placements = courseClassOptions(data, row?.id).filter(option => {
    if (data.user.role !== 'teacher') return true;
    if (row && row.department_id !== data.user.department_id) return option.value === row.academic_unit_id;
    return option.department_id === data.user.department_id;
  });
  const required = !!structure?.requires_batch && (!row || !!row.academic_unit_id);
  const manager = data.user.role === 'owner' || data.user.role === 'hod';
  const root = rootLevel(data);
  const selectedUnit = structure?.units.find(item => item.id === unit);
  const teachingUnit = !!selectedUnit && teachingKindsFor(data).includes(selectedUnit.kind);
  const canonicalName = teachingUnit ? selectedUnit.name : name.trim();
  const newInstitutionClass = !!structure && !row;
  const existingUnavailable = !!row?.academic_unit_id && !placements.some(option => option.value === row.academic_unit_id);
  const currentTeacherUnavailable = !!row?.teacher_id && !data.teachers.some(person => person.id === row.teacher_id);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving.current) return;
    if (required && !unit) { setError('Choose a course, subject or module within a batch.'); return; }
    if (unit && !placements.some(option => option.value === unit) && unit !== row?.academic_unit_id) { setError('Choose an available course, subject or module.'); return; }
    const controller = new AbortController();
    request.current = controller;
    saving.current = true; setBusy(true); setError('');
    try {
      const assign = newInstitutionClass && manager && teachingUnit;
      await workspaceApi(assign ? `/enterprise/academic-units/${encodeURIComponent(unit)}/assign-teacher` : `/enterprise/classes${row ? `/${encodeURIComponent(String(row.id))}` : ''}`, token, {
        method: row ? 'PATCH' : 'POST',
        signal: controller.signal,
        body: JSON.stringify({ ...(!assign ? { name: canonicalName, ...(!teachingUnit ? { subject: subject.trim() } : {}) } : {}), enrollment_mode: enrollment,
          ...(manager ? { teacher_id: teacher } : {}),
          ...(!assign ? structure ? (unit ? { academic_unit_id: unit } : {}) : manager ? { department_id: department || null } : {} : {}),
        }),
      });
      if (!controller.signal.aborted) onSaved();
    } catch (err) { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Unable to save this class. Please retry.'); }
    finally { saving.current = false; if (!controller.signal.aborted) setBusy(false); }
  }

  return <form onSubmit={save}>
    {error && <div className="ws-notice error" role="alert">{error}</div>}
    <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
      {!newInstitutionClass && !teachingUnit && <><label className="ws-field"><span>Class name *</span><input value={name} onChange={event => setName(event.target.value)} required maxLength={120} /></label>
      <label className="ws-field"><span>Subject (optional)</span><input value={subject} onChange={event => setSubject(event.target.value)} maxLength={120} /></label></>}
      {teachingUnit && <div className="ws-notice"><strong>{selectedUnit.name}</strong><span> is the attendance class. Its name follows your academic structure.</span></div>}
      {structure && <label className="ws-field"><span>Course / subject / module{required ? ' *' : ''}</span><select value={unit} onChange={event => setUnit(event.target.value)} required={required}>
        <option value="">{row && !row.academic_unit_id ? 'Keep unassigned for now' : 'Select a course, subject or module'}</option>
        {existingUnavailable && <option value={String(row?.academic_unit_id)}>Current assignment (outside your structure view)</option>}
        {placements.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select><small>{row && !row.academic_unit_id ? 'Choose its course to connect this existing class without losing students or attendance.' : 'Each course, subject or module is one teacher’s class. The path identifies its batch and semester; assigned courses are excluded.'}</small></label>}
      {structure && !placements.length && !row && <div className="ws-notice warning">{manager ? <span>Add courses, subjects or modules in your structure before assigning teachers. <Link href={data.user.role === 'owner' ? '/admin/departments' : '/hod/departments'}>Open structure</Link></span> : 'Ask your institution administrator to create or assign a course in your branch.'}</div>}
      {manager && <label className="ws-field"><span>Teacher *</span><select value={teacher} onChange={event => setTeacher(event.target.value)} required><option value="">Select teacher</option>{currentTeacherUnavailable && <option value={String(row?.teacher_id)}>{String(row?.teacher_name || 'Current assigned teacher')}</option>}{data.teachers.map(person => <option key={String(person.id)} value={String(person.id)}>{String(person.name)}</option>)}</select></label>}
      {manager && !structure && <label className="ws-field"><span>{root.singular}</span><select value={department} onChange={event => setDepartment(event.target.value)}><option value="">Unassigned</option>{data.departments.map(item => <option key={String(item.id)} value={String(item.id)}>{String(item.name)}</option>)}</select></label>}
      <label className="ws-field"><span>Enrollment method *</span><select value={enrollment} onChange={event => setEnrollment(event.target.value)} required><option value="manual_entry">Manual entry</option><option value="enrollment_via_id">Student enrollment via Class Code</option><option value="import_data">Import CSV or Excel</option></select></label>
      <div className="ws-dialog-actions"><button className="ws-button primary" type="submit" disabled={busy || (!!structure?.requires_batch && !row && !placements.length)}>{busy ? 'Saving…' : row ? 'Save class' : structure ? 'Assign class' : 'Create class'}</button></div>
    </fieldset>
  </form>;
}
