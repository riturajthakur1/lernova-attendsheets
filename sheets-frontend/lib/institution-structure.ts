import type { AcademicUnit, InstitutionStructure, StructureLevel, WorkspaceData, WorkspaceRecord } from '@/types/workspace';

const level = (kind: string, label: string, singular: string): StructureLevel => ({ kind, label, singular });
const programs = level('program', 'Programs', 'Program');
const batches = level('batch', 'Batches', 'Batch');
const semesters: StructureLevel = { ...level('semester', 'Semesters', 'Semester'), optional: true };
const subjects = level('subject', 'Subjects', 'Subject');
const modules = level('module', 'Modules', 'Module');
const lessons = level('lesson', 'Lessons', 'Lesson');
/** Display fallback for onboarding before a workspace exists. Saved workspaces
 * use the server's schema so permissions and available levels stay aligned. */
export const INSTITUTION_LEVELS: Record<string, StructureLevel[]> = {
  University: [level('department', 'Departments / Schools', 'Department / School'), programs, batches, semesters, level('course', 'Courses / Subjects', 'Course / Subject')],
  College: [level('department', 'Departments', 'Department'), programs, batches, semesters, level('course', 'Courses / Subjects', 'Course / Subject')],
  School: [level('section', 'Sections', 'Section'), level('grade', 'Grades / Classes', 'Grade / Class'), batches, semesters, level('division', 'Divisions', 'Division'), subjects],
  'Coaching centre': [level('exam_category', 'Exam categories', 'Exam category'), programs, batches, semesters, subjects, level('topic', 'Topics', 'Topic')],
  'Training institute': [level('training_category', 'Training categories', 'Training category'), level('program', 'Programs / Courses', 'Program / Course'), batches, semesters, modules, lessons],
  Other: [level('category', 'Categories', 'Category'), level('program', 'Programs / Courses', 'Program / Course'), batches, semesters, modules, lessons],
};

/** Optional levels may be skipped; required levels must still be respected. */
export function parentKindsFor(levels: StructureLevel[], kind: string): string[] {
  const parents: string[] = [];
  for (let index = levels.findIndex(item => item.kind === kind) - 1; index >= 0; index--) {
    parents.push(levels[index].kind);
    if (!levels[index].optional) break;
  }
  return parents;
}

export function structureFor(data: Pick<WorkspaceData, 'structure' | 'institution'>): InstitutionStructure | null {
  if (data.structure) return data.structure;
  const institutionType = String(data.institution?.type || '');
  const levels = INSTITUTION_LEVELS[institutionType];
  return levels ? { institution_type: institutionType, levels, units: [], requires_batch: true } : null;
}

export function rootLevel(data: Pick<WorkspaceData, 'structure' | 'institution'>): StructureLevel {
  return structureFor(data)?.levels[0] || level('department', 'Departments', 'Department');
}

export function unitPath(unitId: string, units: AcademicUnit[], departments: WorkspaceRecord[]): WorkspaceRecord[] {
  const path: WorkspaceRecord[] = [];
  const seen = new Set<string>();
  let current = unitId;
  while (current && !seen.has(current)) {
    seen.add(current);
    const node = units.find(unit => unit.id === current) || departments.find(dep => String(dep.id) === current);
    if (!node) break;
    path.unshift(node);
    current = String(node.parent_id || '');
  }
  return path;
}

export function academicOptions(data: Pick<WorkspaceData, 'structure' | 'institution' | 'departments'>) {
  const structure = structureFor(data);
  if (!structure) return [];
  const batchIndex = structure.levels.findIndex(item => item.kind === 'batch');
  return structure.units.filter(unit => structure.levels.findIndex(item => item.kind === unit.kind) >= batchIndex && batchIndex >= 0)
    .map(unit => ({ value: unit.id, label: unitPath(unit.id, structure.units, data.departments).map(node => String(node.name)).join(' → '), department_id: unit.department_id }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
}

/** Courses, subjects and modules are the teaching classes, not a second layer
 * of separately named attendance records. Older workspaces omit this metadata. */
export function teachingKindsFor(data: Pick<WorkspaceData, 'structure' | 'institution'>): string[] {
  const structure = structureFor(data);
  if (!structure) return [];
  if (Array.isArray(structure.teaching_kinds)) return structure.teaching_kinds;
  const type = structure.institution_type;
  return type === 'University' || type === 'College' ? ['course']
    : type === 'School' || type === 'Coaching centre' ? ['subject']
    : type === 'Training institute' || type === 'Other' ? ['module'] : [];
}

export function teachingUnitsFor(data: Pick<WorkspaceData, 'structure' | 'institution'>): AcademicUnit[] {
  const kinds = teachingKindsFor(data);
  return (structureFor(data)?.units || []).filter(unit => kinds.includes(unit.kind));
}

export function classForTeachingUnit(data: Pick<WorkspaceData, 'classes'>, unit: AcademicUnit): WorkspaceRecord | undefined {
  return data.classes.find(row => String(row.academic_unit_id || '') === unit.id)
    || (unit.assigned_class_id != null ? data.classes.find(row => String(row.id) === String(unit.assigned_class_id)) : undefined);
}

export function courseClassOptions(data: Pick<WorkspaceData, 'structure' | 'institution' | 'departments' | 'classes'>, currentClassId?: string | number) {
  const structure = structureFor(data);
  return teachingUnitsFor(data).filter(unit => {
    const linked = classForTeachingUnit(data, unit);
    return linked ? String(linked.id) === String(currentClassId)
      : !unit.has_class || (currentClassId != null && String(unit.assigned_class_id) === String(currentClassId));
  }).map(unit => ({ value: unit.id, name: unit.name, department_id: unit.department_id,
    label: unitPath(unit.id, structure?.units || [], data.departments).map(node => String(node.name)).join(' → ') }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
}

export function batchesFor(data: Pick<WorkspaceData, 'structure' | 'institution' | 'departments'>, departmentId = '') {
  return (structureFor(data)?.units || []).filter(unit => unit.kind === 'batch' && (!departmentId || unit.department_id === departmentId));
}

export function semestersFor(data: Pick<WorkspaceData, 'structure' | 'institution' | 'departments'>, batchId = '', departmentId = '') {
  return (structureFor(data)?.units || []).filter(unit => unit.kind === 'semester' && (!batchId || unit.parent_id === batchId) && (!departmentId || unit.department_id === departmentId))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

export function classStructureLabel(row: WorkspaceRecord): string {
  return String(row.academic_path_label || row.batch_name || 'Batch not assigned');
}

/** Reports carry descriptor arrays for the app. Export readable scalar columns. */
export function attendanceReportRows(rows: WorkspaceRecord[]): WorkspaceRecord[] {
  const internal = new Set(['academic_path', 'academic_unit_id', 'batch_id', 'semester_id', 'department_id']);
  return rows.map(row => Object.fromEntries(Object.entries(row).filter(([key]) => !internal.has(key))));
}

/** Roster/attendance saves must never replay an older administrator assignment. */
export function classroomUpdatePayload(row: object): Record<string, unknown> {
  const placement = new Set(['academic_unit_id', 'batch_id', 'semester_id', 'department_id', 'institution_id', 'academic_path', 'academic_path_label', 'batch_name', 'semester_name', 'program_name']);
  return Object.fromEntries(Object.entries(row).filter(([key]) => !placement.has(key)));
}
