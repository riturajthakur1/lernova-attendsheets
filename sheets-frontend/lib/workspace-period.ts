import type { WorkspaceData, WorkspaceRecord } from '@/types/workspace';

export type WorkspacePeriod =
  | { mode: 'day'; day: string }
  | { mode: 'month'; month: string }
  | { mode: 'year'; year: number }
  | { mode: 'range'; start: string; end: string }
  | { mode: 'all' };
export interface WorkspaceDateRange { start_date: string; end_date: string; label: string }

export function defaultWorkspacePeriod(now = new Date()): WorkspacePeriod {
  return { mode: 'month', month: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}` };
}
function calendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1900 || year > 2199 || month < 1 || month > 12) return false;
  return day >= 1 && day <= new Date(Date.UTC(year, month, 0)).getUTCDate();
}
export function parseWorkspacePeriod(value: unknown): WorkspacePeriod | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (input.mode === 'all') return { mode: 'all' };
  if (input.mode === 'day' && calendarDate(input.day)) return { mode: 'day', day: input.day };
  if (input.mode === 'month' && typeof input.month === 'string' && calendarDate(`${input.month}-01`)) return { mode: 'month', month: input.month };
  if (input.mode === 'year' && Number.isInteger(input.year) && Number(input.year) >= 1900 && Number(input.year) <= 2199) return { mode: 'year', year: Number(input.year) };
  if (input.mode === 'range' && calendarDate(input.start) && calendarDate(input.end) && input.start <= input.end) return { mode: 'range', start: input.start, end: input.end };
  return null;
}
export function workspacePeriodError(value: unknown): string {
  return parseWorkspacePeriod(value) ? '' : 'Choose valid dates between 1900 and 2199, with the end on or after the start.';
}
function dateLabel(day: string, options: Intl.DateTimeFormatOptions) {
  return new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', options);
}
export function rangeForPeriod(value: WorkspacePeriod): WorkspaceDateRange {
  const period = parseWorkspacePeriod(value);
  if (!period) throw new Error(workspacePeriodError(value));
  if (period.mode === 'all') return { start_date: '', end_date: '', label: 'All time' };
  if (period.mode === 'day') return { start_date: period.day, end_date: period.day, label: dateLabel(period.day, { day: 'numeric', month: 'short', year: 'numeric' }) };
  if (period.mode === 'month') {
    const [year, month] = period.month.split('-').map(Number);
    return { start_date: `${period.month}-01`, end_date: `${period.month}-${new Date(Date.UTC(year, month, 0)).getUTCDate()}`, label: dateLabel(`${period.month}-01`, { month: 'long', year: 'numeric' }) };
  }
  if (period.mode === 'year') return { start_date: `${period.year}-01-01`, end_date: `${period.year}-12-31`, label: String(period.year) };
  return { start_date: period.start, end_date: period.end, label: `${dateLabel(period.start, { day: 'numeric', month: 'short', year: 'numeric' })} – ${dateLabel(period.end, { day: 'numeric', month: 'short', year: 'numeric' })}` };
}
export function dateInPeriod(value: unknown, period: WorkspaceDateRange): boolean {
  const day = typeof value === 'string' ? value.slice(0, 10) : '';
  return calendarDate(day) && (!period.start_date || day >= period.start_date) && (!period.end_date || day <= period.end_date);
}
const rows = (value: unknown): WorkspaceRecord[] => Array.isArray(value) ? value.filter(row => row && typeof row === 'object') : [];
/** View-only projection. Never use these reduced rosters in a save request. */
export function attendanceRowsForPeriod(students: WorkspaceRecord[], period: WorkspaceDateRange): WorkspaceRecord[] {
  return students.map(student => ({ ...student, attendance: Object.fromEntries(Object.entries((student.attendance && typeof student.attendance === 'object' && !Array.isArray(student.attendance) ? student.attendance : {}) as Record<string, unknown>).filter(([date]) => dateInPeriod(date, period))) }));
}
export function classesForPeriod(classes: WorkspaceRecord[], period: WorkspaceDateRange): WorkspaceRecord[] {
  return classes.map(cls => ({ ...cls, students: attendanceRowsForPeriod(rows(cls.students), period), sessions: rows(cls.sessions).filter(session => dateInPeriod(session.date, period)) }));
}
export function workspaceForPeriod(data: WorkspaceData, period: WorkspaceDateRange): WorkspaceData {
  return { ...data, classes: classesForPeriod(data.classes, period), absences: data.absences.filter(absence => dateInPeriod(absence.date, period)) };
}

export function readWorkspacePeriod(accountId?: string): WorkspacePeriod {
  try {
    if (accountId && typeof window !== 'undefined') {
      const stored = window.sessionStorage.getItem(`lernova-period:${accountId}`);
      if (stored) { const period = parseWorkspacePeriod(JSON.parse(stored)); if (period) return period; }
    }
  } catch { /* The current selection still works if browser storage is unavailable. */ }
  return defaultWorkspacePeriod();
}
export function saveWorkspacePeriod(accountId: string, value: WorkspacePeriod): void {
  try { if (typeof window !== 'undefined') window.sessionStorage.setItem(`lernova-period:${accountId}`, JSON.stringify(value)); }
  catch { /* Period filtering does not require browser storage. */ }
}
