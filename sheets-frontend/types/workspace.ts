export type WorkspaceRole =
  | "owner"
  | "hod"
  | "teacher"
  | "student"
  | "super_admin";
export type WorkspaceRecord = { id?: string | number; [key: string]: unknown };
export interface StructureLevel { kind: string; label: string; singular: string; optional?: boolean }
export interface AcademicUnit extends WorkspaceRecord {
  id: string;
  kind: string;
  name: string;
  parent_id: string;
  department_id: string;
  start_date?: string | null;
  end_date?: string | null;
  is_teaching_unit?: boolean;
  has_class?: boolean;
  assigned_class_id?: string | number | null;
  assigned_teacher_id?: string | null;
  assigned_teacher_name?: string;
  linked_class_count?: number;
}
export interface InstitutionStructure {
  institution_type: string;
  levels: StructureLevel[];
  units: AcademicUnit[];
  requires_batch: boolean;
  teaching_kinds?: string[];
}
export interface WorkspaceData {
  user: WorkspaceRecord & {
    id: string;
    name: string;
    email: string;
    role: WorkspaceRole;
  };
  institution: WorkspaceRecord | null;
  structure?: InstitutionStructure | null;
  plan: WorkspaceRecord & {
    name?: string;
    limits?: Record<string, number | boolean | null>;
  };
  usage: Record<string, number>;
  platform_stats?: { classes: number; attendance_records: number };
  departments: WorkspaceRecord[];
  teachers: WorkspaceRecord[];
  students: WorkspaceRecord[];
  student_identity_keys?: Record<string, Record<string, string>>;
  classes: WorkspaceRecord[];
  pending_enrollments?: { class_name: string; reason: string }[];
  absences: WorkspaceRecord[];
  devices: WorkspaceRecord[];
  trusted_devices?: WorkspaceRecord[];
  codes: WorkspaceRecord[];
  institutions: WorkspaceRecord[];
  accounts: WorkspaceRecord[];
  audit: WorkspaceRecord[];
  admins: WorkspaceRecord[];
  settings: Record<string, unknown>;
}
