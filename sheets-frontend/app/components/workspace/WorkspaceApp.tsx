"use client";

import {
  Suspense,
  useCallback,
  useMemo,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  Activity,
  Bell,
  ChevronDown,
  ArrowRight,
  BookOpen,
  Building2,
  ChevronRight,
  ClipboardList,
  Copy,
  Download,
  FileBarChart,
  GraduationCap,
  LayoutDashboard,
  Loader2,
  Menu,
  Moon,
  PanelLeft,
  Plus,
  RefreshCw,
  QrCode,
  Search,
  Settings,
  ShieldCheck,
  Smartphone,
  Sun,
  Ticket,
  UserPlus,
  Users,
  Wallet,
  X,
  AlertCircle,
  FolderOpen,
  Mail,
  Pencil,
  Trash2,
  LockKeyhole,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context-email";
import {
  downloadCsv,
  downloadReportPdf,
  workspaceApi,
} from "@/lib/workspace-api";
import type {
  AcademicUnit,
  WorkspaceData,
  WorkspaceRecord as Row,
  WorkspaceRole,
} from "@/types/workspace";
import ModalLayer from "../ModalLayer";
import AttendanceDetail from "./AttendanceDetail";
import WorkspaceOverview, { classAttendance } from "./WorkspaceOverview";
import { AttendanceHubView, StudentsDirectoryView } from "./WorkspaceSectionViews";
import StudentInstituteJoin from "./StudentInstituteJoin";
import TeacherEmptyClasses from "./TeacherEmptyClasses";
import PersonProfile from "./PersonProfile";
import { ClassesView, CodesView } from "./OrganizationViews";
import AcademicStructureView from './AcademicStructureView';
import ClassSettingsForm from './ClassSettingsForm';
import CourseTeacherAssignment from './CourseTeacherAssignment';
import WorkspacePeriodPicker from './WorkspacePeriodPicker';
import { attendanceRowsForPeriod, rangeForPeriod, readWorkspacePeriod, saveWorkspacePeriod, workspaceForPeriod, type WorkspacePeriod } from '@/lib/workspace-period';
import { classStructureLabel, rootLevel } from '@/lib/institution-structure';
import ReviewDrawer from "./ReviewDrawer";
import WorkspaceSettings from "./WorkspaceSettings";
import PlatformOverview from "./PlatformOverview";
import ReportBuilder from "./ReportBuilder";
import StudentClassJoin from "./StudentClassJoin";
import StudentWorkspaceViews, { STUDENT_VISUAL_SECTIONS } from "./StudentWorkspaceViews";
import { StudentQRScanner } from "../StudentQRScanner";
import "./workspace.css";
import "./reference-workspace.css";
import "./workspace-layout.css";
import "./workspace-sidebar.css";

const text = (value: unknown, fallback = "—"): string =>
  value == null || value === ""
    ? fallback
    : typeof value === "object"
      ? JSON.stringify(value)
      : String(value);
const title = (value: string) =>
  value.replace(/_/g, " ").replace(/\b\w/g, (x) => x.toUpperCase());
const id = (row: Row) => encodeURIComponent(String(row.id));
const initials = (value: unknown) =>
  text(value, "L")
    .split(" ")
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();
const greetingName = (value: unknown) => {
  const parts = text(value, "").trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2 && /^(prof\.?|dr\.?|mr\.?|ms\.?|mrs\.?)$/i.test(parts[0])) {
    return `${parts[0]} ${parts[1]}`;
  }
  return parts[0] || "there";
};
const deviceLabel = (value: unknown) => {
  if (!value || typeof value !== 'object') return text(value, 'Device details unavailable');
  const device = value as Row;
  return text(device.name, [device.browser, device.os, device.device].filter(Boolean).join(' · ') || 'Registered device');
};
const records = (value: unknown): Row[] =>
  Array.isArray(value) ? value.filter((x) => x && typeof x === "object") : [];
const roleBase: Record<WorkspaceRole, string> = {
  owner: "/admin",
  hod: "/hod",
  teacher: "/dashboard",
  student: "/student/dashboard",
  super_admin: "/super-admin",
};
const menus: Record<WorkspaceRole, string[]> = {
  owner: [
    "overview",
    "departments",
    "teachers",
    "students",
    "classes",
    "attendance",
    "absences",
    "devices",
    "codes",
    "reports",
    "settings",
  ],
  hod: [
    "overview",
    "departments",
    "teachers",
    "students",
    "classes",
    "attendance",
    "absences",
    "devices",
    "codes",
    "reports",
    "settings",
  ],
  teacher: [
    "overview",
    "classes",
    "students",
    "attendance",
    "absences",
    "devices",
    "codes",
    "reports",
    "settings",
  ],
  student: [
    "overview",
    "classes",
    "attendance",
    "absences",
    "devices",
    "settings",
  ],
  super_admin: [
    "overview",
    "institutions",
    "accounts",
    "subscriptions",
    "plans",
    "codes",
    "admins",
    "audit",
    "settings",
  ],
};
const menuNames: Record<string, string> = {
  overview: "Overview",
  teachers: "Teachers",
  students: "Students",
  departments: "Structure & batches",
  classes: "Classes",
  attendance: "Attendance",
  absences: "Absence reasons",
  devices: "Devices",
  codes: "Join codes",
  reports: "Reports",
  billing: "Billing",
  settings: "Settings",
  institutions: "Institutions",
  accounts: "Accounts",
  subscriptions: "Subscriptions",
  plans: "Plans",
  admins: "Administrators",
  audit: "Audit log",
};
const icons = {
  overview: LayoutDashboard,
  teachers: Users,
  students: GraduationCap,
  departments: Building2,
  classes: BookOpen,
  attendance: ClipboardList,
  absences: Mail,
  devices: Smartphone,
  codes: Ticket,
  reports: FileBarChart,
  billing: Wallet,
  settings: Settings,
  institutions: Building2,
  accounts: Users,
  subscriptions: Wallet,
  plans: Wallet,
  admins: ShieldCheck,
  audit: Activity,
};
const descriptions: Record<string, string> = {
  overview: "Your attendance workspace, in one place.",
  teachers: "Manage the people teaching in your institution.",
  students: "Student profiles and their connected classes.",
  departments: "Organise your institution, curriculum and batches.",
  classes: "Your classes, rosters and teaching assignments.",
  attendance: "Explore attendance from your connected classes.",
  absences: "Keep absence explanations and reviews together.",
  devices: "Manage attendance devices and approval requests.",
  codes: "Share the right code with the right people.",
  reports: "Generate a report from your saved attendance.",
  billing: "Your current plan and actual workspace usage.",
  settings: "Manage your profile and workspace preferences.",
  institutions: "Review institutions and their access.",
  accounts: "Manage platform accounts.",
  subscriptions:
    "Manage institution plan access. Online payments are not enabled.",
  plans: "Review and update platform plan limits.",
  admins: "Manage platform administrator access.",
  audit: "A record of platform administrative actions.",
};
const sidebarGroupConfig: Record<
  WorkspaceRole,
  { primary: string[]; groupLabel: string; secondary: string[] }
> = {
  owner: {
    primary: ["overview", "departments", "teachers", "students", "classes"],
    groupLabel: "Operations",
    secondary: ["attendance", "absences", "devices", "codes", "reports", "settings"],
  },
  hod: {
    primary: ["overview", "departments", "teachers", "students", "classes"],
    groupLabel: "Operations",
    secondary: ["attendance", "absences", "devices", "codes", "reports", "settings"],
  },
  teacher: {
    primary: ["overview", "classes", "students", "attendance"],
    groupLabel: "Workspace",
    secondary: ["absences", "devices", "codes", "reports", "settings"],
  },
  student: {
    primary: ["overview", "classes", "attendance"],
    groupLabel: "Account",
    secondary: ["absences", "devices", "settings"],
  },
  super_admin: {
    primary: ["overview", "institutions", "accounts"],
    groupLabel: "Platform",
    secondary: ["subscriptions", "plans", "codes", "admins", "audit", "settings"],
  },
};

type Field = {
  key: string;
  label: string;
  type?: "text" | "email" | "number" | "password" | "textarea" | "select";
  required?: boolean;
  options?: { value: string; label: string }[];
  hint?: string;
  min?: number;
};
type Dialog = {
  title: string;
  fields?: Field[];
  values?: Record<string, unknown>;
  submit?: (values: Record<string, string>) => Promise<unknown>;
  content?: ReactNode;
  submitLabel?: string;
  danger?: boolean;
  wide?: boolean;
  mandatory?: boolean;
  drawer?: boolean;
};

export function WorkspaceModal({
  dialog,
  close,
  complete,
}: {
  dialog: Dialog;
  close: () => void;
  complete: () => void;
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      (dialog.fields || []).map((field) => [
        field.key,
        text(dialog.values?.[field.key], ""),
      ]),
    ),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const FormContainer = dialog.submit ? "form" : "div";
  return (
    <ModalLayer onClose={close} closeDisabled={busy || !!dialog.mandatory} labelledBy="workspace-dialog-title">
    <div className={`ws-dialog-overlay ${dialog.drawer ? "ref-drawer-overlay" : ""}`}>
      <div
        className={`ws-dialog lernova-modal-surface ${dialog.wide ? "wide" : ""}`}
      >
        <div className="ws-dialog-head">
          <h2 id="workspace-dialog-title">{dialog.title}</h2>
          {!dialog.mandatory && (
            <button
              className="ws-icon-button"
              aria-label="Close dialog"
              disabled={busy}
              onClick={close}
            >
              <X size={20} />
            </button>
          )}
        </div>
        <div className="ws-dialog-body">
          <FormContainer
            onSubmit={dialog.submit ? async (event: React.FormEvent<HTMLElement>) => {
              event.preventDefault();
              if (!dialog.submit || busy) return;
              setBusy(true);
              setError("");
              try {
                await dialog.submit(values);
                complete();
              } catch (err) {
                setError(
                  err instanceof Error
                    ? err.message
                    : "Unable to save. Please retry.",
                );
              } finally {
                setBusy(false);
              }
            } : undefined}
          >
            {dialog.content}
            {error && <Notice error>{error}</Notice>}
            {dialog.fields?.map((field) => (
              <label className="ws-field" key={field.key}>
                <span>
                  {field.label}
                  {field.required ? " *" : ""}
                </span>
                {field.type === "textarea" ? (
                  <textarea
                    required={field.required}
                    maxLength={4000}
                    value={values[field.key] || ""}
                    onChange={(e) =>
                      setValues({ ...values, [field.key]: e.target.value })
                    }
                  />
                ) : field.type === "select" ? (
                  <select
                    required={field.required}
                    value={values[field.key] || ""}
                    onChange={(e) =>
                      setValues({ ...values, [field.key]: e.target.value })
                    }
                  >
                    <option value="">Select {field.label.toLowerCase()}</option>
                    {field.options?.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type={field.type || "text"}
                    required={field.required}
                    min={field.min}
                    maxLength={field.type === "password" ? 128 : 250}
                    autoComplete={
                      field.type === "password" ? "new-password" : undefined
                    }
                    value={values[field.key] || ""}
                    onChange={(e) =>
                      setValues({ ...values, [field.key]: e.target.value })
                    }
                  />
                )}{" "}
                {field.hint && <small>{field.hint}</small>}
              </label>
            ))}
            <div className="ws-dialog-footer">
              {!dialog.mandatory && (
                <button
                  type="button"
                  className="ws-button"
                  disabled={busy}
                  onClick={close}
                >
                  {dialog.submit ? "Cancel" : "Close"}
                </button>
              )}
              {dialog.submit && (
                <button
                  className={`ws-button ${dialog.danger ? "danger" : "primary"}`}
                  disabled={busy}
                  type="submit"
                >
                  {busy && <Loader2 size={14} className="ws-spinner" />}
                  {busy ? "Saving…" : dialog.submitLabel || "Save changes"}
                </button>
              )}
            </div>
          </FormContainer>
        </div>
      </div>
    </div>
    </ModalLayer>
  );
}
function Notice({
  children,
  error = false,
  warning = false,
}: {
  children: ReactNode;
  error?: boolean;
  warning?: boolean;
}) {
  return (
    <div
      className={`ws-notice ${error ? "error" : warning ? "warning" : ""}`}
      role={error ? "alert" : "status"}
    >
      <AlertCircle size={17} />
      <div>{children}</div>
    </div>
  );
}
function Badge({ value }: { value: unknown }) {
  const val = text(value, "active");
  return (
    <span
      className={`ws-badge ${/pending|submitted|clarification|trial/.test(val) ? "warn" : /reject|suspend|expired|inactive|revok/.test(val) ? "bad" : /draft/.test(val) ? "neutral" : ""}`}
    >
      {val.replace(/_/g, " ")}
    </span>
  );
}
function Empty({
  title: heading = "Nothing here yet",
  children,
  action,
}: {
  title?: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="ws-empty">
      <FolderOpen size={36} />
      <h3>{heading}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}
function Person({ row }: { row: Row }) {
  return (
    <div className="ws-person">
      <span className="ws-avatar">
        {initials(row.name || row.student_name)}
      </span>
      <div>
        <strong>{text(row.name || row.student_name)}</strong>
        {row.email ? <small>{text(row.email)}</small> : null}
      </div>
    </div>
  );
}
function Card({
  heading,
  description,
  children,
  action,
}: {
  heading?: string;
  description?: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="ws-card">
      {heading && (
        <div className="ws-card-head">
          <div>
            <h2>{heading}</h2>
            {description && <p>{description}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
type Column = { label: string; key: string; render?: (row: Row) => ReactNode };
function Table({
  rows,
  columns,
  empty,
  action,
  search = true,
}: {
  rows: Row[];
  columns: Column[];
  empty: string;
  action?: ReactNode;
  search?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const filtered = rows.filter(
    (row) =>
      !query ||
      Object.values(row).some(
        (value) =>
          typeof value !== "object" &&
          text(value, "").toLowerCase().includes(query.toLowerCase()),
      ),
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / 10));
  const currentPage = Math.min(page, pageCount - 1);
  const visibleRows = filtered.slice(currentPage * 10, currentPage * 10 + 10);
  return (
    <>
      {search && (
        <div className="ws-toolbar">
          <div className="ws-search">
            <Search size={16} />
            <input
              aria-label="Search records"
              placeholder="Search…"
              value={query}
              onChange={(e) => {setQuery(e.target.value);setPage(0);}}
            />
          </div>
          <span className="ws-muted">
            {filtered.length} {filtered.length === 1 ? "record" : "records"}
          </span>
          {action}
        </div>
      )}
      {filtered.length ? (
        <div className="ws-table-wrap">
          <table className="ws-table">
            <thead>
              <tr>
                {columns.map((column) => (
                  <th scope="col" key={column.key}>
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row, index) => (
                <tr key={String(row.id ?? index)}>
                  {columns.map((column) => (
                    <td key={column.key}>
                      {column.render
                        ? column.render(row)
                        : text(row[column.key])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title={query ? "No matching results" : "No records yet"}>
          {query ? "Try another name, email or code." : empty}
        </Empty>
      )}
      {filtered.length > 0 && search && <div className="ref-pagination"><span>Showing {currentPage * 10 + 1}–{Math.min(filtered.length, currentPage * 10 + 10)} of {filtered.length}</span><div><button aria-label="Previous page" disabled={!currentPage} onClick={()=>setPage(currentPage-1)}>‹</button>{Array.from({length:Math.min(5,pageCount)},(_,i)=>{const value=Math.min(Math.max(currentPage-2,0),Math.max(pageCount-5,0))+i;return <button key={value} aria-current={value===currentPage?'page':undefined} onClick={()=>setPage(value)}>{value+1}</button>})}<button aria-label="Next page" disabled={currentPage>=pageCount-1} onClick={()=>setPage(currentPage+1)}>›</button></div></div>}
    </>
  );
}

function WorkspaceSearchResults({ rows, onSelect }: { rows: (Row & {search_kind:string})[]; onSelect: (row: Row & {search_kind:string}) => void }) {
  return <div className="ref-search-results">{rows.length ? rows.map(row => <button key={`${row.search_kind}-${row.id}`} onClick={()=>onSelect(row)}><span className="ws-avatar">{initials(row.name)}</span><span><strong>{text(row.name)}</strong><small>{row.search_kind === 'class' ? 'Class' : text(row.email)}</small></span><ChevronRight size={14}/></button>) : <p>No matching classes or people.</p>}</div>;
}
export default function WorkspaceApp(props: {
  expectedRole: WorkspaceRole;
  section?: string;
}) {
  const { user } = useAuth();
  return <WorkspaceView key={user?.id || "signed-out"} {...props} />;
}
function WorkspaceView({
  expectedRole,
  section = "overview",
}: {
  expectedRole: WorkspaceRole;
  section?: string;
}) {
  const {
    user,
    token,
    loading: authLoading,
    isAuthenticated,
    logout,
    updateProfile,
    refreshUser,
  } = useAuth();
  const router = useRouter();
  const [data, setData] = useState<WorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [invitationCode, setInvitationCode] = useState("");
  const [mobile, setMobile] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarDark, setSidebarDark] = useState(false);
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const [sidebarQuery, setSidebarQuery] = useState("");
  const [inviteBannerDismissed, setInviteBannerDismissed] = useState(false);
  const [globalQuery, setGlobalQuery] = useState("");
  const [period, setPeriod] = useState<WorkspacePeriod>(() => readWorkspacePeriod(user?.id));
  const [personDepartment, setPersonDepartment] = useState("");
  const [personStatus, setPersonStatus] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [absenceStatus, setAbsenceStatus] = useState('all');
  const [deviceStatus, setDeviceStatus] = useState('pending');
  const [absenceClass, setAbsenceClass] = useState('');
  const [absenceDate, setAbsenceDate] = useState('');
  const classOpenRequest = useRef(0);
  useEffect(() => () => { classOpenRequest.current++; }, []);
  const dateRange = useMemo(() => rangeForPeriod(period), [period]);
  const filteredData = useMemo(() => data ? workspaceForPeriod(data, dateRange) : null, [data, dateRange]);
  const changePeriod = (value: WorkspacePeriod) => {
    classOpenRequest.current++;
    setPeriod(value);
    setAbsenceDate('');
    if (user?.id) saveWorkspacePeriod(user.id, value);
  };
  const [profileFocus, setProfileFocus] = useState<Row|null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [report, setReport] = useState<Row[]>([]);
  const [reportLoaded, setReportLoaded] = useState(false);
  const [reportBusy, setReportBusy] = useState(false);
  const [reportFilters, setReportFilters] = useState({
    department_id: "",
    class_id: "",
    start_date: "",
    end_date: "",
  });
  const api = useCallback(
    <T,>(path: string, method = "GET", body?: unknown) =>
      workspaceApi<T>(path, token, {
        method,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    [token],
  );
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await api<WorkspaceData>("/enterprise/workspace");
      setData(result);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load workspace.",
      );
    } finally {
      setLoading(false);
    }
  }, [api]);
  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) {
      router.replace("/auth");
      return;
    }
    const controller = new AbortController();
    workspaceApi<WorkspaceData>("/enterprise/workspace", token, {
      signal: controller.signal,
    })
      .then(setData)
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [authLoading, isAuthenticated, token, router]);
  const role = data?.user.role || expectedRole;
  const studentVisual = role === 'student' && STUDENT_VISUAL_SECTIONS.includes(section);
  useEffect(() => {
    if (data && data.user.role !== expectedRole)
      router.replace(`${roleBase[data.user.role] || "/auth"}/overview`);
  }, [data, expectedRole, router]);
  const href = (page: string) => `${roleBase[role]}/${page}`;
  const isManager = role === "owner" || role === "hod";
  const isPlatform = role === "super_admin";
  const isStudent = role === "student";
  const root = rootLevel(data || { institution: null });
  const mutate = (path: string, method: string, body?: unknown) =>
    api(path, method, body);
  const options = (rows: Row[]) =>
    rows.map((row) => ({ value: String(row.id), label: text(row.name) }));
  const departmentField: Field = {
    key: "department_id",
    label: root.singular,
    type: "select",
    options: options(data?.departments || []),
  };
  const depName = (row: Row) =>
    text(
      data?.departments.find(
        (dep) => String(dep.id) === String(row.department_id),
      )?.name,
      "Unassigned",
    );
  const teacherName = (row: Row) =>
    text(
      data?.teachers.find(
        (teacher) => String(teacher.id) === String(row.teacher_id),
      )?.name,
      row.teacher_id === user?.id ? user?.name : "Unassigned",
    );
  const makeDialog = (config: Dialog) => {
    setNotice("");
    setDialog(config);
  };
  const done = () => {
    setDialog(null);
    setNotice("Changes saved successfully.");
    void load();
  };
  const invite = (inviteRole: string) =>
    makeDialog({
      title: `Invite ${inviteRole === "hod" ? "branch admin" : inviteRole}`,
      fields: [
        { key: "email", label: "Email address", type: "email", required: true },
        { ...departmentField, required: inviteRole === "hod" },
      ],
      submitLabel: "Create invitation",
      submit: async (values) => {
        const result = await api<Row>("/enterprise/invitations", "POST", {
          ...values,
          department_id: values.department_id || null,
          role: inviteRole,
        });
        if (result.code) setInvitationCode(String(result.code));
      },
    });
  const editPerson = (row: Row) =>
    makeDialog({
      title: text(row.name),
      values: { ...row },
      content: (
        <div className="ws-notice">
          <Mail size={16} />
          <span>{text(row.email)}</span>
        </div>
      ),
      fields: [
        { key: "name", label: "Full name", required: true },
        ...(isManager
          ? [
              departmentField,
              {
                key: "status",
                label: "Access",
                type: "select" as const,
                options: [
                  { value: "active", label: "Active" },
                  { value: "suspended", label: "Suspended" },
                ],
              },
            ]
          : []),
      ],
      submit: (values) =>
        mutate(`/enterprise/people/${id(row)}`, "PATCH", {
          ...values,
          ...(isManager ? { department_id: values.department_id || null } : {}),
        }),
    });
  const removePerson = (row: Row) => makeDialog({
    title: `Remove ${text(row.name)} from this institution?`,
    danger: true,
    content: <p className="ws-muted">{row.role === 'teacher' ? 'Their institute access will be revoked and their classes will become unassigned. Classes and recorded attendance remain available for reassignment.' : 'Their institute access, batch membership and class enrollments will be removed. They will no longer appear in your active class rosters and cannot rejoin using the same institute codes.'} Their Lernova account will remain. This action signs them out.</p>,
    submitLabel: 'Remove from institution',
    submit: async () => { await mutate(`/enterprise/people/${encodeURIComponent(id(row))}`, 'DELETE'); setProfileFocus(null); },
  });
  const deletePersonAccount = (row: Row) => makeDialog({
    title: `Delete ${text(row.name)}’s account?`, danger: true,
    content: <p className="ws-muted">This permanently removes their sign-in account and institute access. Teacher classes become unassigned. Restricted institutional history is retained under your retention policy. This cannot be undone.</p>,
    fields: [{ key: 'password', label: 'Your administrator password', type: 'password', required: true }],
    submitLabel: 'Permanently delete account',
    submit: async values => { await mutate(`/enterprise/people/${encodeURIComponent(id(row))}?permanent=true`, 'DELETE', { password: values.password }); setProfileFocus(null); },
  });
  const removeClass = (row: Row) => makeDialog({
    title: `Delete ${text(row.name)}?`, danger: true,
    content: <p className="ws-muted">Permanently delete this class, its attendance, sessions and enrollments. Students keep their accounts and other classes. This cannot be undone.</p>,
    submitLabel: 'Delete class',
    submit: () => mutate(`/classes/${encodeURIComponent(id(row))}`, 'DELETE'),
  });
  const editDepartment = (row?: Row) =>
    makeDialog({
      title: `${row ? 'Edit' : 'Create'} ${root.singular.toLowerCase()}`,
      fields: [
        { key: "name", label: `${root.singular} name`, required: true },
        ...(role === "hod" && row?.id === data?.user.department_id
          ? []
          : [
              {
                key: "parent_id",
                label: `Parent ${root.singular.toLowerCase()}`,
                type: "select" as const,
                required: role === "hod",
                options: options(
                  (data?.departments || []).filter((dep) => dep.id !== row?.id),
                ),
                hint:
                  role === "hod"
                    ? "Choose a branch within your scope. Programs and batches are created within this branch."
                    : "Leave empty for a top-level branch. Add programs and batches from Structure & batches.",
              },
            ]),
      ],
      values: row || {
        parent_id: role === "hod" ? data?.user.department_id : "",
      },
      submitLabel: row ? 'Save changes' : `Create ${root.singular.toLowerCase()}`,
      submit: (values) =>
        mutate(
          `/enterprise/departments${row ? `/${id(row)}` : ""}`,
          row ? "PATCH" : "POST",
          {
            ...values,
            ...("parent_id" in values
              ? { parent_id: values.parent_id || null }
              : {}),
          },
        ),
    });
  const editClass = (row?: Row) =>
    makeDialog({
      title: row ? "Class settings" : data?.structure ? "Assign class" : "Create class",
      content: data ? <ClassSettingsForm data={data} row={row} token={token} onSaved={done}/> : null,
    });
  const assignTeacher = (unit: AcademicUnit) => makeDialog({
    title: unit.has_class ? 'Reassign teacher' : 'Assign teacher',
    content: data ? <CourseTeacherAssignment data={data} unit={unit} token={token} onSaved={done} onCancel={()=>setDialog(null)}/> : null,
  });
  const viewClass = async (row: Row) => {
    if (isStudent) { router.push(`/student/dashboard/classes?class=${encodeURIComponent(id(row))}`); return; }
    const requestId = ++classOpenRequest.current;
    setError("");
    try {
      const result = await api<Row>(`/enterprise/classes/${id(row)}`);
      if (requestId !== classOpenRequest.current) return;
      const item = (result.class || result) as Row;
      makeDialog({
        title: text(item.name || row.name),
        wide: true,
        content: (
          <>
            <p className="ws-muted">
              {item.batch_id ? classStructureLabel(item) : depName(item)} · {teacherName(item)}
            </p>
            <AttendanceDetail
              students={attendanceRowsForPeriod(records(item.students), dateRange)}
              periodLabel={dateRange.label}
              className={text(item.name || row.name)}
              allowExport={role !== 'teacher' || data?.settings.allow_teacher_exports !== false}
            />
            {role === "teacher" && (
              <p className="ws-section-gap">
                <Link className="ws-button primary" href={`/dashboard?class=${encodeURIComponent(String(item.id))}`}>
                  Open attendance classroom <ArrowRight size={14} />
                </Link>
              </p>
            )}
            {isStudent && (
              <p className="ws-section-gap">
                <Link className="ws-button primary" href="/student/dashboard/attendance">
                  Open my attendance <ArrowRight size={14} />
                </Link>
              </p>
            )}
          </>
        ),
      });
    } catch (err) {
      if (requestId === classOpenRequest.current) setError(err instanceof Error ? err.message : "Unable to load class.");
    }
  };
  const viewPerson = (person: Row) => setProfileFocus(person);
  const joinClass = () => makeDialog({ title: data?.institution ? 'Department & batch' : 'Join a class', content: data?.institution ? <StudentInstituteJoin token={token} complete={done} assigned={!!data.user.batch_id}/> : <StudentClassJoin token={token} complete={done} /> });
  const reviewAbsence = (row: Row) => {
    if (!isStudent) { makeDialog({title:'Review Absence Request',drawer:true,content:<ReviewDrawer kind="absence" row={row} token={token} complete={done}/>}); return; }
    makeDialog({
      title: isStudent ? "Submit absence reason" : "Review absence reason",
      values: row,
      content: (
        <>
          <dl className="ws-detail-grid">
            <div>
              <dt>Class</dt>
              <dd>{text(row.class_name)}</dd>
            </div>
            <div>
              <dt>Date & session</dt>
              <dd>
                {text(row.date)} · {text(row.session_name, "Attendance")}
              </dd>
            </div>
          </dl>
          {!isStudent && (
            <div className="ws-notice ws-section-gap">
              <div>
                <strong>{text(row.student_name)}</strong>
                <p>{text(row.reason, "No reason submitted yet.")}</p>
              </div>
            </div>
          )}
          {row.review_note ? (
            <Notice warning>Reviewer note: {text(row.review_note)}</Notice>
          ) : null}
        </>
      ),
      fields: isStudent
        ? [
            {
              key: "reason",
              label: "Reason for absence",
              type: "textarea",
              required: true,
              hint: "Your teacher or branch administrator will review this explanation.",
            },
          ]
        : [
            {
              key: "action",
              label: "Decision",
              type: "select",
              required: true,
              options: [
                { value: "acknowledge", label: "Acknowledge" },
                { value: "request_info", label: "Request clarification" },
                { value: "reject", label: "Reject" },
              ],
            },
            {
              key: "note",
              label: "Review note",
              type: "textarea",
              required: true,
            },
          ],
      submitLabel: isStudent ? "Submit reason" : "Save review",
      submit: (values) =>
        mutate(
          `/enterprise/absences/${id(row)}/${isStudent ? "submit" : "review"}`,
          "POST",
          values,
        ),
    });
  };
  const deviceRequest = () =>
    makeDialog({
      title: "Request device approval",
      content: <DeviceRequest token={token} complete={done} />,
    });
  const reviewDevice = (row: Row) => makeDialog({title:'Review Device Request',drawer:true,content:<ReviewDrawer kind="device" row={row} token={token} complete={done} viewerId={data?.user.id}/>});
  const revokeDevice = (row: Row) =>
    makeDialog({
      title: "Revoke device access?",
      content: (
        <p className="ws-muted">
          This device will need approval before it can be used for attendance
          again.
        </p>
      ),
      danger: true,
      submitLabel: "Revoke device",
      submit: async () => {
        await mutate(
          `/enterprise/devices/${encodeURIComponent(text(row.device_id || row.id))}`,
          "DELETE",
        );
        await logout();
      },
    });
  const copyCode = async (row: Row) => {
    try {
      await navigator.clipboard.writeText(text(row.code, ""));
      setNotice("Join code copied. Share it only with the intended people.");
    } catch {
      setError(
        "Clipboard access is unavailable. Select and copy the code manually.",
      );
    }
  };
  const shareCode = async (row: Row) => {
    const message = `${row.label || 'Lernova'} · ${row.kind === 'teacher' ? 'Teacher Code' : 'Class Code'}: ${row.code}`;
    if (navigator.share) { try { await navigator.share({ title: 'Lernova Attendsheets', text: message }); } catch (err) { if (!(err instanceof Error && err.name === 'AbortError')) setError('Unable to share. Copy the code instead.'); } }
    else await copyCode(row);
  };
  const removeDepartment = (row: Row) => makeDialog({title:`Delete ${text(row.name)}?`,danger:true,content:<p className="ws-muted">Only empty branches can be deleted. Remove curriculum items, batches and child branches, and reassign people and classes first.</p>,submitLabel:`Delete ${root.singular.toLowerCase()}`,submit:()=>mutate(`/enterprise/departments/${id(row)}`,'DELETE')});
  const platformStatus = (kind: string, row: Row) =>
    makeDialog({
      title: `Manage ${kind === "institutions" ? "institution" : "account"} access`,
      values: row,
      content: <p className="ws-muted">{text(row.name || row.email)}</p>,
      fields: [
        {
          key: "status",
          label: "Status",
          required: true,
          type: "select",
          options: [
            { value: "active", label: "Active" },
            { value: "suspended", label: "Suspended" },
          ],
        },
      ],
      submit: (values) =>
        mutate(`/super-admin/${kind}/${id(row)}/status`, "PATCH", values),
    });

  if (authLoading || (!data && loading))
    return (
      <div className="workspace">
        <div className="ws-loading" style={{ width: "100%" }}>
          <Loader2 className="ws-spinner" size={26} />
          <span>Opening your workspace…</span>
        </div>
      </div>
    );
  if (!isAuthenticated) return null;
  if (!data)
    return (
      <div className="workspace">
        <div className="ws-main" style={{ width: "100%", maxWidth: 650 }}>
          <h1>Workspace unavailable</h1>
          <Notice error>
            {error || "Your workspace could not be loaded."}
          </Notice>
          <button className="ws-button primary" onClick={() => void load()}>
            <RefreshCw size={15} />
            Try again
          </button>
        </div>
      </div>
    );
  if (role !== expectedRole)
    return (
      <div className="workspace">
        <div className="ws-loading">Opening your authorised workspace…</div>
      </div>
    );
  const periodData = filteredData!;
  const personClasses = (person: Row) => periodData.classes.filter(cls => person.role === 'teacher' ? cls.teacher_id === person.id : records(cls.students).some(student => student.email === person.email));
  const peopleColumns: Column[] = [
    ...(section === 'students' ? [{ key: 'roll_number', label: 'Roll No.', render: (row: Row) => text((row.profile as Row)?.roll_number) }] : []),
    { key: 'name', label: 'Name', render: row => <button className="ref-directory-person" onClick={() => viewPerson(row)}><span className="ws-avatar">{initials(row.name)}</span><strong>{text(row.name)}</strong></button> },
    { key: 'email', label: 'Email' },
    ...(section === 'teachers' ? [{ key: 'designation', label: 'Designation', render: (row: Row) => text((row.profile as Row)?.designation) }] : []),
    ...(data?.user.institution_id ? [{ key: 'department_id', label: root.singular, render: depName }] : []),
    { key: 'classes', label: section === 'teachers' ? 'Classes' : 'Enrolled classes', render: row => personClasses(row).length },
    ...(section === 'teachers' ? [{ key: 'created_at', label: 'Join date', render: (row: Row) => row.created_at ? new Date(String(row.created_at)).toLocaleDateString('en',{day:'numeric',month:'short',year:'numeric'}) : '—' }] : [{ key: 'attendance', label: 'Attendance', render: (row: Row) => { const marks = classAttendance(personClasses(row).map(cls => ({...cls,students:records(cls.students).filter(s => s.email === row.email)}))); return <strong className={marks.rate!=null&&marks.rate<Number(data?.settings.attendance_threshold??75)?'ref-rate-risk':'ref-rate'}>{marks.rate==null?'—':`${marks.rate.toFixed(1)}%`}</strong>; } }]),
    { key: 'status', label: 'Status', render: row => <Badge value={row.status} /> },
    { key: 'actions', label: 'Actions', render: row => <button className="ws-button ref-table-button" onClick={() => viewPerson(row)}>View profile</button> }
  ];
  const classColumns: Column[] = [
    {
      key: "name",
      label: "Class",
      render: (row) => (
        <button className="ws-small-link" onClick={() => void viewClass(row)}>
          {text(row.name)}
        </button>
      ),
    },
    { key: "teacher_id", label: "Teacher", render: teacherName },
    { key: "department_id", label: root.singular, render: depName },
    {
      key: "students",
      label: "Students",
      render: (row) => records(row.students).length,
    },
    { key: "attendance", label: "Attendance", render: (row) => { const marks = classAttendance([row]); return <strong className="ref-rate">{marks.rate == null ? "—" : `${marks.rate.toFixed(1)}%`}</strong>; } },
    {
      key: "code",
      label: "Class code",
      render: (row) =>
        row.code ? <code className="ws-code">{text(row.code)}</code> : "—",
    },
    {
      key: "actions",
      label: "Actions",
      render: (row) => (
        <div className="ws-actions">
          <button className="ws-small-link" onClick={() => void viewClass(row)}>
            View
          </button>
          {!isStudent && (isManager || !data.institution) && (
            <button
              aria-label={`Edit ${text(row.name)}`}
              className="ws-icon-button"
              onClick={() => editClass(row)}
            >
              <Pencil size={14} />
            </button>
          )}
        </div>
      ),
    },
  ];
  const displayedDevices = [
    ...records(data.trusted_devices).map((device) => ({
      ...device,
      id: `trusted-${device.id || device.device_id}`,
      device_id: device.id || device.device_id,
      device_info: device.name || device.device_info || device,
      status: "approved",
    })),
    ...data.devices.filter(
      (request) =>
        request.status !== "approved" ||
        !records(data.trusted_devices).some(
          (device) =>
            String(device.id || device.device_id) === String(request.device_id),
        ),
    ),
  ];
  const pendingAbsences = data.absences.filter((row) =>
    ["pending", "clarification_requested"].includes(text(row.status)),
  );
  const stats = isPlatform
    ? [
        {
          name: "Institutions",
          value: data.institutions.length,
          icon: Building2,
        },
        { name: "Accounts", value: data.accounts.length, icon: Users },
        {
          name: "Administrators",
          value: data.admins.length,
          icon: ShieldCheck,
        },
        { name: "Audit events", value: data.audit.length, icon: Activity },
      ]
    : [
        { name: "Classes", value: data.classes.length, icon: BookOpen },
        {
          name: isStudent ? "Absence records" : "Students",
          value: isStudent ? data.absences.length : data.students.length,
          icon: GraduationCap,
        },
        {
          name: isStudent ? "Approved devices" : "Teachers",
          value: isStudent
            ? displayedDevices.filter((x) => x.status === "approved").length
            : data.teachers.length,
          icon: isStudent ? Smartphone : Users,
        },
        {
          name: "Needs attention",
          value: data.absences.filter((row) =>
            ["pending", "submitted", "clarification_requested"].includes(
              text(row.status),
            ),
          ).length,
          icon: Mail,
        },
      ];
  let headerAction: ReactNode = null;
  if (section === "overview" && role === "teacher")
    headerAction = (
      <div className="ov-header-pills">
        <Link href="/dashboard?intent=qr" className="ov-pill-btn">
          <QrCode size={15} />
          Start QR
        </Link>
        <Link href="/dashboard" className="ov-pill-btn is-primary">
          <ClipboardList size={15} />
          Mark attendance
        </Link>
      </div>
    );
  if (section === "teachers" && isManager)
    headerAction = (
      <button className="ws-button primary" onClick={() => invite("teacher")}>
        <Plus size={15} />
        Invite teacher
      </button>
    );
  if (section === "students" && isManager)
    headerAction = (
      <button className="ov-pill-btn is-primary" onClick={() => invite("student")}>
        <Plus size={15} />
        Invite student
      </button>
    );
  if (section === "attendance" && !isStudent)
    headerAction =
      role === "teacher" ? (
        <div className="ov-header-pills">
          <Link href="/dashboard?intent=qr" className="ov-pill-btn">
            <QrCode size={15} />
            Start QR
          </Link>
          <Link href="/dashboard" className="ov-pill-btn is-primary">
            <ClipboardList size={15} />
            Open classroom
          </Link>
        </div>
      ) : isManager ? (
        <Link href={href("reports")} className="ov-pill-btn">
          <FileBarChart size={15} />
          Reports
        </Link>
      ) : null;
  if (section === "departments" && isManager)
    headerAction = (
      <div className="ws-actions">
        {role === "owner" && (
          <button className="ws-button" onClick={() => invite("hod")}>
            <Mail size={14} />
            Invite branch admin
          </button>
        )}
        <button className="ws-button primary" onClick={() => editDepartment()}>
          <Plus size={15} />
          Create {root.singular.toLowerCase()}
        </button>
      </div>
    );
  if (section === "classes")
    headerAction = isStudent ? (
      <Link href="/student/dashboard" className="ws-button primary">
        <Plus size={15} />
        Join a class
      </Link>
    ) : (
      <div className="ov-header-pills">
        {role === "teacher" && (
          <Link href="/dashboard" className="ov-pill-btn">
            Open classroom <ArrowRight size={14} />
          </Link>
        )}
        {(isManager || !data.institution) && (
          <button
            className="ov-pill-btn is-primary"
            onClick={() => (role === "teacher" ? router.push("/dashboard?intent=create") : editClass())}
          >
            <Plus size={15} />
            {isManager && data.structure ? "Assign class" : "Create class"}
          </button>
        )}
      </div>
    );
  if (section === "devices" && isStudent)
    headerAction = (
      <button className="ws-button primary" onClick={deviceRequest}>
        <Plus size={15} />
        Request approval
      </button>
    );
  if (section === "admins")
    headerAction = (
      <button
        className="ws-button primary"
        onClick={() =>
          makeDialog({
            title: "Create platform administrator",
            fields: [
              { key: "name", label: "Full name", required: true },
              {
                key: "email",
                label: "Email address",
                type: "email",
                required: true,
              },
              {
                key: "password",
                label: "Initial password",
                type: "password",
                required: true,
                hint: "Use at least 12 characters with upper/lowercase letters, a number and a symbol.",
              },
            ],
            submitLabel: "Create administrator",
            submit: (values) => mutate("/super-admin/admins", "POST", values),
          })
        }
      >
        <Plus size={15} />
        Add administrator
      </button>
    );

  let content: ReactNode;
  if (!menus[role].includes(section))
    content = (
      <Card>
        <Empty
          title="Page not found"
          action={
            <Link className="ws-button primary" href={href("overview")}>
              Back to overview
            </Link>
          }
        >
          This page is not available in your workspace.
        </Empty>
      </Card>
    );
  else if (section === 'overview' && !isPlatform && !isStudent)
    content = <WorkspaceOverview data={periodData} period={dateRange} onClassOpen={row => void viewClass(row)} />;
  else if (section === "overview")
    content = (
      <>
        <div className="ws-stats">
          {stats.map((stat) => (
            <div className="ws-card ws-stat" key={stat.name}>
              <div>
                <span className="ws-stat-label">{stat.name}</span>
                <strong className="ws-stat-value">{stat.value}</strong>
                <span className="ws-stat-note">Your current workspace</span>
              </div>
              <span className="ws-stat-icon">
                <stat.icon size={19} />
              </span>
            </div>
          ))}
        </div>
        {isStudent && pendingAbsences.length > 0 && (
          <Notice warning>
            You have {pendingAbsences.length} absence{" "}
            {pendingAbsences.length === 1 ? "reason" : "reasons"} to submit.{" "}
            <Link className="ws-small-link" href={href("absences")}>
              Complete your reasons →
            </Link>
          </Notice>
        )}
        <div className="ws-grid">
          <Card
            heading={isPlatform ? "Institutions" : "Your classes"}
            description={
              isPlatform
                ? "Institutions registered on the platform"
                : "Connected classes and attendance records"
            }
            action={
              <Link
                className="ws-small-link"
                href={href(isPlatform ? "institutions" : "classes")}
              >
                View all →
              </Link>
            }
          >
            <Table
              search={false}
              rows={(isPlatform ? data.institutions : data.classes).slice(0, 5)}
              columns={
                isPlatform
                  ? [
                      { key: "name", label: "Institution" },
                      { key: "plan_tier", label: "Plan" },
                      {
                        key: "status",
                        label: "Status",
                        render: (row) => <Badge value={row.status} />,
                      },
                    ]
                  : classColumns.slice(0, 4)
              }
              empty={
                isStudent
                  ? "Join your first class to see your attendance here."
                  : "Create your first class to start recording attendance."
              }
            />
          </Card>
          <Card
            heading="Quick actions"
            description="Continue where you need to"
          >
            <div className="ws-card-body">
              {(isPlatform
                ? ["institutions", "accounts", "audit"]
                : isStudent
                  ? ["attendance", "absences", "devices"]
                  : ["attendance", "absences", "reports"]
              ).map((page) => {
                const Icon = icons[page as keyof typeof icons];
                return (
                  <Link key={page} className="ws-item" href={href(page)}>
                    <span className="ws-stat-icon">
                      <Icon size={19} />
                    </span>
                    <div>
                      <strong>{menuNames[page]}</strong>
                      <small>{descriptions[page]}</small>
                    </div>
                    <ChevronRight size={16} />
                  </Link>
                );
              })}
            </div>
          </Card>
        </div>
        <Card
          heading={
            isPlatform ? "Recent administrative activity" : "Absence follow-up"
          }
          action={
            <Link
              href={href(isPlatform ? "audit" : "absences")}
              className="ws-small-link"
            >
              View all →
            </Link>
          }
        >
          <Table
            search={false}
            rows={(isPlatform ? data.audit : data.absences).slice(0, 5)}
            columns={
              isPlatform
                ? [
                    { key: "action", label: "Action" },
                    { key: "actor_email", label: "Administrator" },
                    { key: "created_at", label: "Time" },
                  ]
                : [
                    { key: "student_name", label: "Student" },
                    { key: "class_name", label: "Class" },
                    { key: "date", label: "Date" },
                    {
                      key: "status",
                      label: "Status",
                      render: (row) => <Badge value={row.status} />,
                    },
                  ]
            }
            empty="There is no activity to show yet. New records will appear here as your workspace is used."
          />
        </Card>
      </>
    );
  else if (section === "teachers")
    content = (
      <Card heading={`${menuNames[section]} directory`}>
        <Table
          rows={data[section].filter(row => (!personDepartment || row.department_id === personDepartment) && (!personStatus || (row.status || 'active') === personStatus))}
          columns={peopleColumns}
          action={<>{data.user.institution_id && <select aria-label="Filter by department" value={personDepartment} onChange={e=>setPersonDepartment(e.target.value)}><option value="">All {root.label.toLowerCase()}</option>{data.departments.map(dep=><option key={String(dep.id)} value={String(dep.id)}>{text(dep.name)}</option>)}</select>}<select aria-label="Filter by status" value={personStatus} onChange={e=>setPersonStatus(e.target.value)}><option value="">All status</option><option value="active">Active</option><option value="suspended">Suspended</option></select><button className="ws-small-link" onClick={()=>{setPersonDepartment('');setPersonStatus('');}}>Clear filters</button></>}
          empty="Invite people or share the relevant join code to grow your institution."
        />
      </Card>
    );
  else if (section === "students")
    content = (
      <StudentsDirectoryView
        data={periodData}
        periodLabel={dateRange.label}
        students={data.students}
        depName={depName}
        onViewPerson={viewPerson}
      />
    );
  else if (section === 'classes' && role === 'teacher' && !data.classes.length)
    content = data.institution ? <Card heading="Your assigned classes"><p>Your administrator will assign your course classes here.</p></Card> : <TeacherEmptyClasses />;
  else if (section === "classes")
    content = (
      <Card heading={isStudent ? "My classes" : "Class directory"}>
        <Table
          rows={periodData.classes}
          columns={classColumns}
          empty="Your classes will appear here once created or joined."
        />
      </Card>
    );
  else if (section === "attendance")
    content = (
      <AttendanceHubView
        data={periodData}
        periodLabel={dateRange.label}
        isManager={isManager}
        isTeacher={role === "teacher"}
        teacherName={teacherName}
        depName={depName}
        onViewClass={(row) => void viewClass(row)}
        onEditClass={(isManager || !data.institution) ? editClass : undefined}
      />
    );
  else if (section === "departments")
    content = data.departments.length ? (
      <div className="ws-cards">
        {data.departments.map((department) => (
          <article
            key={String(department.id)}
            className="ws-card ws-department"
          >
            <div
              className="ws-actions"
              style={{ justifyContent: "space-between" }}
            >
              <span className="ws-stat-icon">
                <Building2 size={21} />
              </span>
              <div className="ws-actions">
                <button
                  className="ws-icon-button"
                  aria-label={`Edit ${text(department.name)}`}
                  onClick={() => editDepartment(department)}
                >
                  <Pencil size={15} />
                </button>
                <button
                  className="ws-icon-button"
                  aria-label={`Delete ${text(department.name)}`}
                  onClick={() =>
                    makeDialog({
                      title: "Delete department?",
                      content: (
                        <p className="ws-muted">
                          Only empty departments can be deleted. Move assigned
                          people, classes and child departments first.
                        </p>
                      ),
                      danger: true,
                      submitLabel: "Delete department",
                      submit: () =>
                        mutate(
                          `/enterprise/departments/${id(department)}`,
                          "DELETE",
                        ),
                    })
                  }
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
            <h3>{text(department.name)}</h3>
            <p>
              {department.parent_id
                ? `Part of ${text(data.departments.find((dep) => String(dep.id) === String(department.parent_id))?.name)}`
                : "Top-level department"}
            </p>
            <div className="ws-item">
              <div>
                <strong>
                  {
                    data.teachers.filter(
                      (row) => row.department_id === department.id,
                    ).length
                  }{" "}
                  teachers
                </strong>
                <small>
                  {
                    data.students.filter(
                      (row) => row.department_id === department.id,
                    ).length
                  }{" "}
                  students ·{" "}
                  {
                    data.classes.filter(
                      (row) => row.department_id === department.id,
                    ).length
                  }{" "}
                  classes
                </small>
              </div>
            </div>
            {department.code ? (
              <div className="ws-item">
                <div>
                  <small>Department join code</small>
                  <code className="ws-code">{text(department.code)}</code>
                </div>
                <button
                  className="ws-icon-button"
                  aria-label="Copy department code"
                  onClick={() => void copyCode(department)}
                >
                  <Copy size={15} />
                </button>
              </div>
            ) : null}
            <p>
              {department.admin_user_id
                ? "Department administrator assigned"
                : "No department administrator assigned"}
            </p>
          </article>
        ))}
      </div>
    ) : (
      <Card>
        <Empty
          title="Create your first department"
          action={
            <button
              className="ws-button primary"
              onClick={() => editDepartment()}
            >
              <Plus size={15} />
              Create department
            </button>
          }
        >
          Group your teachers and students, then invite department
          administrators with scoped access.
        </Empty>
      </Card>
    );
  else if (section === "absences")
    content = (
      <Card
        heading={isStudent ? "My absence reasons" : "Absence review queue"}
        description="Reasons explain an absence; they do not change the saved attendance status."
      >
        <Table
          rows={periodData.absences.filter(row=>(absenceStatus==='all'||row.status===absenceStatus)&&(!absenceClass||String(row.class_id)===absenceClass)&&(!absenceDate||row.date===absenceDate))}
          action={<><select aria-label="Filter absence class" value={absenceClass} onChange={e=>setAbsenceClass(e.target.value)}><option value="">All classes</option>{data.classes.map(cls=><option value={String(cls.id)} key={String(cls.id)}>{text(cls.name)}</option>)}</select><input aria-label="Filter absence date" type="date" value={absenceDate} onChange={e=>setAbsenceDate(e.target.value)}/><button className="ws-small-link" onClick={()=>{setAbsenceClass('');setAbsenceDate('');}}>Clear filters</button></>}
          empty="No absence reasons are awaiting attention."
          columns={[
            ...(!isStudent
              ? [
                  {
                    key: "student_name",
                    label: "Student",
                    render: (row: Row) => <Person row={row} />,
                  },
                ]
              : []),
            { key: "class_name", label: "Class" },
            { key: "date", label: "Date" },
            { key: "session_name", label: "Session" },
            {
              key: "reason",
              label: "Reason",
              render: (row) => (
                <div className="ws-wrap">
                  {text(row.reason, "Not submitted")}
                </div>
              ),
            },
            {
              key: "status",
              label: "Status",
              render: (row) => <Badge value={row.status} />,
            },
            {
              key: "actions",
              label: "Action",
              render: (row) => (
                <button
                  className="ws-small-link"
                  onClick={() =>
                    isStudent &&
                    !["pending", "clarification_requested"].includes(
                      text(row.status),
                    )
                      ? makeDialog({
                          title: "Absence reason",
                          content: (
                            <>
                              <p className="ws-muted">
                                {text(row.class_name)} · {text(row.date)}
                              </p>
                              <Badge value={row.status} />
                              <p className="ws-wrap ws-section-gap">
                                {text(row.reason)}
                              </p>
                              {row.review_note ? (
                                <Notice>
                                  Reviewer note: {text(row.review_note)}
                                </Notice>
                              ) : null}
                            </>
                          ),
                        })
                      : reviewAbsence(row)
                  }
                >
                  {isStudent
                    ? ["pending", "clarification_requested"].includes(
                        text(row.status),
                      )
                      ? "Submit reason"
                      : "View reason"
                    : "Review"}
                </button>
              ),
            },
          ]}
        />
      </Card>
    );
  else if (section === "devices")
    content = (
      <>
        <Notice>
          Approved devices can be used for attendance. Approval decisions are
          limited to the teacher or department administrator assigned to each
          request.
        </Notice>
        <Card
          heading={
            isStudent ? "My devices & requests" : "Device approval requests"
          }
        >
          <Table
            rows={displayedDevices.filter(row=>deviceStatus==='all'||row.status===deviceStatus)}
            empty={
              isStudent
                ? "Request approval for this device before marking attendance."
                : "Device requests from your students will appear here."
            }
            columns={[
              ...(!isStudent
                ? [{ key: "student_name", label: "Student" }]
                : []),
              {
                key: "device_info",
                label: "Device",
                render: (row) => (
                  <div className="ws-wrap">{deviceLabel(row.device_info)}</div>
                ),
              },
              {
                key: "created_at",
                label: "Requested",
                render: (row) => text(row.created_at).split("T")[0],
              },
              {
                key: "status",
                label: "Status",
                render: (row) => <Badge value={row.status} />,
              },
              {
                key: "actions",
                label: "Action",
                render: (row) => (
                  <div className="ws-actions">
                    {!isStudent && row.status === "pending" && (
                      <button
                        className="ws-small-link"
                        onClick={() => reviewDevice(row)}
                      >
                        Review request
                      </button>
                    )}
                    {isStudent && row.status === "approved" && (
                      <button
                        className="ws-small-link"
                        onClick={() => revokeDevice(row)}
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                ),
              },
            ]}
          />
        </Card>
      </>
    );
  else if (section === "codes")
    content = (
      <>
        <Notice>
          Teacher codes link students to a teacher. Class codes enrol them in a
          class. Institution and department codes connect people to the
          appropriate organisation.
        </Notice>
        <Card heading="Workspace join codes">
          <Table
            rows={data.codes}
            empty="Join codes will appear when their associated institution, department or class exists."
            columns={[
              { key: "label", label: "Name" },
              {
                key: "kind",
                label: "Code type",
                render: (row) => <Badge value={row.kind} />,
              },
              {
                key: "code",
                label: "Join code",
                render: (row) => (
                  <code className="ws-code">{text(row.code)}</code>
                ),
              },
              {
                key: "actions",
                label: "Actions",
                render: (row) => (
                  <div className="ws-actions">
                    <button
                      className="ws-button"
                      onClick={() => void copyCode(row)}
                    >
                      <Copy size={14} />
                      Copy
                    </button>
                    {isPlatform && (
                      <button
                        className="ws-small-link"
                        onClick={() =>
                          makeDialog({
                            title: "Regenerate join code?",
                            content: (
                              <p className="ws-muted">
                                The current code will stop working. Share the
                                replacement with the intended people.
                              </p>
                            ),
                            submitLabel: "Regenerate code",
                            submit: () =>
                              mutate(
                                `/super-admin/codes/${id(row)}/regenerate`,
                                "POST",
                              ),
                          })
                        }
                      >
                        Regenerate
                      </button>
                    )}
                  </div>
                ),
              },
            ]}
          />
        </Card>
      </>
    );
  else if (section === "reports")
    content = (
      <div className="ws-stack">
        <Card
          heading="Attendance report"
          description="Choose a range and generate a report from real attendance records."
        >
          <div className="ws-card-body">
            <form
              className="ws-filter-row"
              onSubmit={async (e) => {
                e.preventDefault();
                if (
                  reportFilters.start_date &&
                  reportFilters.end_date &&
                  reportFilters.start_date > reportFilters.end_date
                ) {
                  setError("End date must be on or after the start date.");
                  return;
                }
                setReportBusy(true);
                setError("");
                try {
                  const query = new URLSearchParams(
                    Object.fromEntries(
                      Object.entries(reportFilters).filter(
                        ([, value]) => value,
                      ),
                    ),
                  );
                  const result = await api<{ rows: Row[] }>(
                    `/enterprise/reports?${query}`,
                  );
                  setReport(records(result.rows));
                  setReportLoaded(true);
                } catch (err) {
                  setError(
                    err instanceof Error
                      ? err.message
                      : "Unable to generate report.",
                  );
                } finally {
                  setReportBusy(false);
                }
              }}
            >
              <label className="ws-field">
                <span>Department</span>
                <select
                  value={reportFilters.department_id}
                  onChange={(e) =>
                    setReportFilters({
                      ...reportFilters,
                      department_id: e.target.value,
                    })
                  }
                >
                  <option value="">All departments</option>
                  {options(data.departments).map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="ws-field">
                <span>Class</span>
                <select
                  value={reportFilters.class_id}
                  onChange={(e) =>
                    setReportFilters({
                      ...reportFilters,
                      class_id: e.target.value,
                    })
                  }
                >
                  <option value="">All classes</option>
                  {options(data.classes).map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              {(["start_date", "end_date"] as const).map((key) => (
                <label className="ws-field" key={key}>
                  <span>{key === "start_date" ? "From" : "To"}</span>
                  <input
                    type="date"
                    value={reportFilters[key]}
                    onChange={(e) =>
                      setReportFilters({
                        ...reportFilters,
                        [key]: e.target.value,
                      })
                    }
                  />
                </label>
              ))}
              <button className="ws-button primary" disabled={reportBusy}>
                {reportBusy ? (
                  <Loader2 size={15} className="ws-spinner" />
                ) : (
                  <FileBarChart size={15} />
                )}
                Generate report
              </button>
            </form>
          </div>
        </Card>
        {reportLoaded && (
          <Card
            heading="Report results"
            action={
              <div className="ws-actions">
                <button
                  className="ws-button"
                  disabled={!report.length}
                  onClick={() =>
                    void downloadReportPdf(report, "Attendance report", data.plan.limits?.custom_pdf_branding ? {institutionName:text(data.institution?.name,''),title:text(data.settings.pdf_title,'Attendance report'),footer:text(data.settings.pdf_footer,'')} : undefined).catch((err) =>
                      setError(err.message),
                    )
                  }
                >
                  <Download size={15} />
                  PDF
                </button>
                <button
                  className="ws-button"
                  disabled={!report.length}
                  onClick={() => downloadCsv("lernova-attendance", report)}
                >
                  <Download size={15} />
                  Export CSV
                </button>
              </div>
            }
          >
            <Table
              rows={report}
              columns={[...new Set(report.flatMap((row) => Object.keys(row)))]
                .filter((key) => key !== "id")
                .slice(0, 12)
                .map((key) => ({ key, label: title(key) }))}
              empty="No attendance records match this range. Try a different class or date range."
            />
          </Card>
        )}
      </div>
    );
  else if (section === "settings")
    content = (
      <div className="ws-grid equal">
        <Card
          heading="Your profile"
          description="Your account details across Lernova."
        >
          <div className="ws-card-body">
            <div className="ws-person">
              <span className="ws-avatar">{initials(data.user.name)}</span>
              <div>
                <strong>{data.user.name}</strong>
                <small>{data.user.email}</small>
              </div>
            </div>
            <dl className="ws-detail-grid ws-section-gap">
              <div>
                <dt>Role</dt>
                <dd>{title(role)}</dd>
              </div>
              <div>
                <dt>Workspace</dt>
                <dd>{text(data.institution?.name, "Personal")}</dd>
              </div>
            </dl>
            <div className="ws-actions ws-section-gap">
              <button
                className="ws-button"
                onClick={() =>
                  makeDialog({
                    title: "Edit profile",
                    fields: [
                      { key: "name", label: "Full name", required: true },
                    ],
                    values: { name: data.user.name },
                    submit: async (values) => {
                      const result = await updateProfile(values.name);
                      if (!result.success)
                        throw new Error(
                          "Profile could not be updated. Please try again.",
                        );
                      await refreshUser();
                    },
                  })
                }
              >
                <Pencil size={14} />
                Edit profile
              </button>
              <button
                className="ws-button"
                onClick={() =>
                  makeDialog({
                    title: "Change password",
                    content: <PasswordChange />,
                  })
                }
              >
                <LockKeyhole size={14} />
                Change password
              </button>
            </div>
          </div>
        </Card>
        <Card
          heading="Workspace preferences"
          description={
            isManager
              ? "Shared preferences for your institution."
              : "Preferences saved to your account."
          }
        >
          <div className="ws-card-body">
            {role === "owner" || role === "teacher" ? (
              <SettingsForm
                settings={data.settings}
                save={(values) =>
                  mutate("/enterprise/settings", "PUT", { settings: values })
                }
                complete={() => {
                  setNotice("Preferences saved.");
                  void load();
                }}
              />
            ) : (
              <dl className="ws-detail-grid">
                <div>
                  <dt>Timezone</dt>
                  <dd>{text(data.settings.timezone, "Not configured")}</dd>
                </div>
                <div>
                  <dt>Notification email</dt>
                  <dd>
                    {text(data.settings.notification_email, "Not configured")}
                  </dd>
                </div>
              </dl>
            )}
          </div>
        </Card>
      </div>
    );
  else if (section === "institutions" || section === "subscriptions")
    content = (
      <Card heading={menuNames[section]}>
        <Table
          rows={
            section === "subscriptions"
              ? [
                  ...data.institutions,
                  ...data.accounts.filter(
                    (account) =>
                      account.role === "teacher" && !account.institution_id,
                  ),
                ]
              : data.institutions
          }
          empty="Registered institutions and eligible accounts will appear here."
          columns={[
            {
              key: "name",
              label:
                section === "subscriptions"
                  ? "Account / institution"
                  : "Institution",
            },
            { key: "code", label: "Code" },
            { key: "plan_tier", label: "Plan" },
            {
              key: "status",
              label: "Status",
              render: (row) => <Badge value={row.status} />,
            },
            {
              key: "actions",
              label: "Actions",
              render: (row) =>
                section === "institutions" ? (
                  <button
                    className="ws-small-link"
                    onClick={() => platformStatus("institutions", row)}
                  >
                    Manage access
                  </button>
                ) : (
                  <button
                    className="ws-small-link"
                    onClick={() =>
                      makeDialog({
                        title: "Manage plan access",
                        values: row,
                        fields: [
                          {
                            key: "plan_tier",
                            label: "Plan",
                            required: true,
                            type: "select",
                            options:
                              row.role === "teacher"
                                ? [
                                    { value: "free", label: "Free" },
                                    { value: "pro", label: "Teacher Pro" },
                                  ]
                                : [
                                    {
                                      value: "std",
                                      label: "Institution Standard",
                                    },
                                    {
                                      value: "premium",
                                      label: "Institution Premium",
                                    },
                                  ],
                          },
                          {
                            key: "note",
                            label: "Manual activation note",
                            type: "textarea",
                            required: true,
                          },
                        ],
                        content: (
                          <Notice>
                            Changing access is a manual administrative action.
                            No payment is collected.
                          </Notice>
                        ),
                        submit: (values) =>
                          mutate(
                            `/super-admin/subscriptions/${id(row)}`,
                            "PATCH",
                            values,
                          ),
                      })
                    }
                  >
                    Manage plan
                  </button>
                ),
            },
          ]}
        />
      </Card>
    );
  else if (section === "accounts" || section === "admins")
    content = (
      <Card heading={menuNames[section]}>
        <Table
          rows={section === "accounts" ? data.accounts : data.admins}
          empty="No accounts are available."
          columns={[
            {
              key: "name",
              label: "Account",
              render: (row) => <Person row={row} />,
            },
            {
              key: "role",
              label: "Role",
              render: (row) => <Badge value={row.role} />,
            },
            {
              key: "status",
              label: "Status",
              render: (row) => <Badge value={row.status} />,
            },
            {
              key: "actions",
              label: "Actions",
              render: (row) =>
                section !== "admins" &&
                String(row.id) !== String(data.user.id) ? (
                  <button
                    className="ws-small-link"
                    onClick={() => platformStatus("accounts", row)}
                  >
                    Manage access
                  </button>
                ) : (
                  <span className="ws-muted">
                    {String(row.id) === String(data.user.id)
                      ? "Current account"
                      : "Platform administrator"}
                  </span>
                ),
            },
          ]}
        />
      </Card>
    );
  else if (section === "plans")
    content = <Plans token={token} makeDialog={makeDialog} api={api} />;
  else
    content = (
      <Card heading="Administrative audit log">
        <Table
          rows={data.audit}
          empty="Administrative actions will be recorded here."
          columns={[
            { key: "action", label: "Action" },
            { key: "actor_email", label: "Administrator" },
            {
              key: "target",
              label: "Target",
              render: (row) => (
                <div className="ws-wrap">
                  {text(row.target || row.target_id)}
                </div>
              ),
            },
            { key: "created_at", label: "Time" },
          ]}
        />
      </Card>
    );

  if (section === 'reports') content = <ReportBuilder data={data} token={token} period={dateRange}/>;
  if (section === 'overview' && isPlatform) content = <PlatformOverview data={data}/>;
  if (section === 'settings') content = <Suspense fallback={<div className="ws-loading">Loading settings…</div>}><WorkspaceSettings onLogout={logout} data={data} token={token} onSaved={()=>{setNotice('Settings saved.');void load();}} securityContent={<PasswordChange/>} onEditProfile={()=>makeDialog({title:'Edit your profile',fields:[{key:'name',label:'Full name',required:true}],values:data.user,submit:async values=>{const result=await updateProfile(values.name);if(!result.success)throw new Error('Unable to update your profile.');await refreshUser();}})}/></Suspense>;
  if (section === 'departments' && isManager) content = <AcademicStructureView data={data} token={token} onSaved={()=>{setNotice('');void load();}} editRoot={editDepartment} removeRoot={removeDepartment} onAssignTeacher={assignTeacher} onOpenClass={row=>void viewClass(row)}/>;
  if (section === 'classes' && !isStudent && (data.classes.length > 0 || isManager)) content = <ClassesView data={periodData} open={row=>void viewClass(row)} edit={editClass} remove={removeClass} onAssignTeacher={assignTeacher}/>;
  if (section === 'codes' && !isPlatform) content = <CodesView data={data} copy={row=>void copyCode(row)} share={row=>void shareCode(row)}/>;
  if (section === 'absences' && !isStudent) content = <><div className="ws-tabs ref-queue-tabs" role="tablist">{['all','pending','submitted','clarification_requested','acknowledged','rejected'].map(status=><button key={status} role="tab" aria-selected={absenceStatus===status} onClick={()=>setAbsenceStatus(status)}>{title(status)}<span>{status==='all'?periodData.absences.length:periodData.absences.filter(row=>row.status===status).length}</span></button>)}</div>{content}</>;
  if (section === 'devices' && !isStudent) content = <><div className="ws-tabs ref-queue-tabs" role="tablist">{['pending','approved','rejected'].map(status=><button key={status} role="tab" aria-selected={deviceStatus===status} onClick={()=>setDeviceStatus(status)}>{title(status)}<span>{data.devices.filter(row=>row.status===status).length}</span></button>)}</div>{content}</>;
  if (profileFocus) { const person = [...data.teachers,...data.students].find(row=>row.id===profileFocus.id)||profileFocus; content = <><div className="ws-actions"><button className="ws-small-link ref-profile-back" onClick={()=>setProfileFocus(null)}>‹ Back to {person.role === 'teacher' ? 'teachers' : 'students'}</button>{isManager && ['teacher', 'student'].includes(String(person.role)) && <><button className="ws-button" onClick={()=>removePerson(person)}>Remove from institution</button><button className="ws-button danger" onClick={()=>deletePersonAccount(person)}>Delete account</button></>}</div><PersonProfile person={person} data={periodData} token={token} onSaved={()=>void load()} edit={()=>editPerson(person)} openClass={row=>void viewClass(row)}/></>; }
  if (studentVisual) content = <StudentWorkspaceViews data={periodData} period={dateRange} section={section} onJoin={joinClass} onExplain={reviewAbsence} onRequestDevice={deviceRequest} onRemoveDevice={revokeDevice} onClassOpen={row=>void viewClass(row)} />;
  if (isStudent && data.pending_enrollments?.length) content = <><div className="ws-notice" role="status">Some batch classes are waiting for enrollment. Ask your administrator to resolve these limits: {data.pending_enrollments.map(item=>`${item.class_name}: ${item.reason}`).join('; ')}. Enrollment retries when you refresh.</div>{content}</>;
  const searchPool: (Row & {search_kind:string})[] = [
    ...data.classes.map(row=>({...row, search_kind:'class'})),
    ...data.teachers.map(row=>({...row, search_kind:'person'})),
    ...data.students.map(row=>({...row, search_kind:'person'})),
  ];
  const searchResults = globalQuery.trim() ? searchPool.filter(row=>[row.name,row.email].some(value=>String(value||'').toLowerCase().includes(globalQuery.toLowerCase()))).slice(0,8) : [];
  const trimmedSidebarQuery = sidebarQuery.trim().toLowerCase();
  const sidebarSearchHits = trimmedSidebarQuery
    ? searchPool
        .filter((row) =>
          [row.name, row.email].some((value) =>
            String(value || "").toLowerCase().includes(trimmedSidebarQuery),
          ),
        )
        .slice(0, 4)
    : [];
  const pendingAbsenceCount = data.absences.filter((row) =>
    ["pending", "submitted", "clarification_requested"].includes(String(row.status)),
  ).length;
  const pendingDeviceCount = data.devices.filter((row) => row.status === "pending").length;
  const groupSpec = sidebarGroupConfig[role];
  const matchesNavQuery = (page: string) =>
    !trimmedSidebarQuery || menuNames[page].toLowerCase().includes(trimmedSidebarQuery);
  const primaryPages = groupSpec.primary.filter(matchesNavQuery);
  const secondaryPages = groupSpec.secondary.filter(matchesNavQuery);
  const classroomMatches =
    role === "teacher" &&
    (!trimmedSidebarQuery || "mark attendance classroom".includes(trimmedSidebarQuery));
  const workspaceDisplayName = text(
    data.institution?.name,
    isPlatform ? "Lernova Admin" : "Lernova",
  );
  const renderNavLink = (page: string) => {
    const Icon = icons[page as keyof typeof icons];
    const count =
      page === "absences"
        ? pendingAbsenceCount
        : page === "devices"
          ? pendingDeviceCount
          : 0;
    const locked = page === "settings" || page === "admins";
    return (
      <Link
        key={page}
        href={href(page)}
        title={menuNames[page]}
        onClick={() => {
          setMobile(false);
          setWorkspaceMenuOpen(false);
          setNotice("");
          setProfileFocus(null);
        }}
        aria-current={page === section ? "page" : undefined}
      >
        <Icon size={17} />
        <span className="ws-sb-label">{menuNames[page]}</span>
        {count > 0 && <span className="ws-sb-count">{count}</span>}
        {locked && count === 0 && (
          <LockKeyhole size={14} className="ws-sb-lock" aria-hidden="true" />
        )}
      </Link>
    );
  };
  return (
    <div
      className={`workspace ${sidebarCollapsed ? "is-sidebar-collapsed" : ""}`}
      data-role={role}
    >
      {mobile && (
        <button
          className="ws-scrim"
          aria-label="Close navigation"
          onClick={() => setMobile(false)}
        />
      )}
      <aside className={`ws-sidebar ${mobile ? "open" : ""} ${sidebarDark ? "is-dark" : ""}`}>
        <div className="ws-sb-head">
          <button
            type="button"
            className="ws-sb-workspace-btn"
            aria-expanded={workspaceMenuOpen}
            aria-label="Workspace details"
            title={workspaceDisplayName}
            onClick={() => setWorkspaceMenuOpen((open) => !open)}
          >
            <span className="ws-sb-logo-tile">
              <Image src="/logo.png" width={20} height={20} alt="" />
            </span>
            <span className="ws-sb-workspace-name">{workspaceDisplayName}</span>
            <ChevronDown size={14} className="ws-sb-workspace-caret" aria-hidden="true" />
          </button>

          <div className="ws-sb-controls">
            <button
              type="button"
              className="ws-sb-ctrl-btn ws-sb-theme-btn"
              aria-label={sidebarDark ? "Switch to light sidebar" : "Switch to dark sidebar"}
              title={sidebarDark ? "Light sidebar" : "Dark sidebar"}
              onClick={() => setSidebarDark((dark) => !dark)}
            >
              {sidebarDark ? <Sun size={14} /> : <Moon size={14} />}
            </button>
            <button
              type="button"
              className="ws-sb-ctrl-btn ws-sb-collapse-btn"
              aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              onClick={() => {
                setWorkspaceMenuOpen(false);
                setSidebarCollapsed((collapsed) => !collapsed);
              }}
            >
              <PanelLeft size={14} />
            </button>
            <button
              type="button"
              className="ws-sidebar-close"
              aria-label="Close navigation"
              onClick={() => setMobile(false)}
            >
              <X size={15} />
            </button>
          </div>

          {workspaceMenuOpen && !sidebarCollapsed && (
            <div className="ws-sb-popover" role="region" aria-label="Active workspace">
              <span className="ws-sb-popover-eyebrow">
                {isPlatform
                  ? "Platform administrator"
                  : role === "hod"
                    ? "Department workspace"
                    : isManager
                      ? "Institution workspace"
                      : "Educator workspace"}
              </span>
              <strong>{workspaceDisplayName}</strong>
              <small>{text(data.user.email)}</small>
            </div>
          )}
        </div>

        <div className="ws-sb-search-wrap">
          <div className="ws-sb-search">
            <Search size={15} className="ws-sb-search-icon" aria-hidden="true" />
            <input
              type="text"
              aria-label="Search navigation and workspace"
              placeholder="Search"
              value={sidebarQuery}
              onChange={(event) => setSidebarQuery(event.target.value)}
            />
            {sidebarQuery && (
              <button
                type="button"
                className="ws-sb-search-clear"
                aria-label="Clear sidebar search"
                onClick={() => setSidebarQuery("")}
              >
                <X size={13} />
              </button>
            )}
          </div>
          {sidebarSearchHits.length > 0 && (
            <div className="ws-sb-hits" role="region" aria-label="Workspace matches">
              <div className="ws-sb-hits-title">Jump to</div>
              {sidebarSearchHits.map((row) => (
                <button
                  key={`${row.search_kind}-${row.id}`}
                  type="button"
                  className="ws-sb-hit-btn"
                  onClick={() => {
                    setSidebarQuery("");
                    setMobile(false);
                    if (row.search_kind === "class") void viewClass(row);
                    else viewPerson(row);
                  }}
                >
                  <span>{text(row.name)}</span>
                  <small>{row.search_kind}</small>
                </button>
              ))}
            </div>
          )}
        </div>

        <nav aria-label="Workspace" className="ws-nav">
          {primaryPages.map(renderNavLink)}

          {secondaryPages.length > 0 && (
            <>
              <div className="ws-sb-group">{groupSpec.groupLabel}</div>
              {secondaryPages.map(renderNavLink)}
            </>
          )}

          {classroomMatches && (
            <>
              <div className="ws-sb-group">Classroom</div>
              <Link
                href="/dashboard"
                title="Mark attendance"
                onClick={() => setMobile(false)}
              >
                <BookOpen size={17} />
                <span className="ws-sb-label">Mark attendance</span>
              </Link>
            </>
          )}
        </nav>

        <div className="ws-sb-bottom">
          {!isStudent && !inviteBannerDismissed && !trimmedSidebarQuery && (
            <div className="ws-sb-invite">
              <Link
                href={href("codes")}
                className="ws-sb-invite-link"
                onClick={() => {
                  setMobile(false);
                  setNotice("");
                  setProfileFocus(null);
                }}
              >
                <UserPlus size={16} />
                <span className="ws-sb-label">Invite &amp; share codes</span>
              </Link>
              <button
                type="button"
                className="ws-sb-invite-close"
                aria-label="Dismiss invite shortcut"
                onClick={() => setInviteBannerDismissed(true)}
              >
                <X size={14} />
              </button>
            </div>
          )}

          <div className="ws-sidebar-footer">
            <Link
              href={`${href("settings")}?tab=account`}
              className="ws-account-settings-link"
              title={`${text(data.user.name)} — Account settings`}
              onClick={() => {
                setMobile(false);
                setWorkspaceMenuOpen(false);
                setProfileFocus(null);
                setNotice("");
              }}
            >
              <span className="ws-avatar">{initials(data.user.name)}</span>
              <span className="ws-account-meta">
                <strong>{text(data.user.name)}</strong>
                <small>Account settings</small>
              </span>
            </Link>
          </div>
        </div>
      </aside>
      <div className="ws-shell">
        <header className="ws-topbar">
          <button
            className="ws-icon-button ws-mobile-menu"
            onClick={() => setMobile(true)}
            aria-label="Open navigation"
          >
            <Menu size={21} />
          </button>
          <div className="ws-breadcrumb">
            Workspace{" "}
            <ChevronRight
              size={12}
              style={{ display: "inline", margin: "0 9px" }}
            />
            <strong>{menuNames[section] || "Page"}</strong>
          </div>
          <div className="ws-top-actions">
            {isStudent && <button className="ws-button primary student-universal-scan" onClick={()=>setScannerOpen(true)}><QrCode size={17}/>Scan attendance</button>}
            <WorkspacePeriodPicker value={period} onChange={changePeriod}/>
            <div className="ref-global-search"><Search size={16}/><input aria-label="Search your workspace" placeholder="Search students, classes…" value={globalQuery} onChange={e=>setGlobalQuery(e.target.value)}/>{globalQuery&&<WorkspaceSearchResults rows={searchResults} onSelect={row=>{setGlobalQuery('');if(row.search_kind==='class')void viewClass(row);else viewPerson(row);}}/>}</div>
            <div className="ws-header-icons">
              <button className="ws-icon-button ref-notification-button" aria-label="View pending actions" onClick={()=>router.push(href(isPlatform?'audit':'absences'))}><Bell size={20}/>{(data.absences.some(row=>['pending','submitted','clarification_requested'].includes(String(row.status)))||data.devices.some(row=>row.status==='pending'))&&<i/>}</button>
              <button className="ws-icon-button ref-refresh" onClick={()=>void load()} aria-label="Refresh workspace" title="Refresh workspace" aria-busy={loading} disabled={loading}><RefreshCw size={18} className={loading?'ws-spinner':''}/></button>
            </div>
          </div>
        </header>
        <main className="ws-main">
          {!studentVisual && !profileFocus && <div className="ws-heading">
            <div>
              <h1>
                {section === "overview"
                  ? isPlatform ? 'Platform Overview' : `${isManager ? 'Good morning' : 'Welcome back'}, ${greetingName(data.user.name)}`
                  : menuNames[section] || "Page not found"}
              </h1>
              <p>{section === 'overview' && isManager ? `Here’s what’s happening at ${text(data.institution?.name,'your institution')} · ${dateRange.label}.` : descriptions[section]}</p>
            </div>
            {headerAction}
          </div>}
          {error && (
            <Notice error>
              {error}{" "}
              <button className="ws-small-link" onClick={() => setError("")}>
                Dismiss
              </button>
            </Notice>
          )}
          {isStudent &&
            !data.user.institution_id &&
            !data.user.linked_teacher_id &&
            ["overview", "classes"].includes(section) && (
              <Notice warning>
                Link your teacher before joining a class. Ask your teacher for
                their teacher code.{" "}
                <button
                  className="ws-small-link"
                  onClick={() =>
                    makeDialog({
                      title: "Link your teacher",
                      fields: [
                        {
                          key: "code",
                          label: "Teacher code",
                          required: true,
                          hint: "A teacher code links your account. A class code is used separately to join a class.",
                        },
                      ],
                      submitLabel: "Link teacher",
                      submit: (values) =>
                        mutate("/enterprise/teacher-link", "POST", values),
                    })
                  }
                >
                  Enter teacher code
                </button>
              </Notice>
            )}
          {notice && <Notice>{notice}</Notice>}
          {invitationCode && (
            <Notice>
              Invitation created. Share this code with the named recipient:{" "}
              <code className="ws-code">{invitationCode}</code> It expires in
              seven days.{" "}
              <button
                className="ws-small-link"
                onClick={() => void copyCode({ code: invitationCode })}
              >
                Copy
              </button>{" "}
              <button
                className="ws-small-link"
                onClick={() => setInvitationCode("")}
              >
                Dismiss
              </button>
            </Notice>
          )}
          {content}
        </main>
      </div>
      {scannerOpen && <StudentQRScanner onClose={()=>{setScannerOpen(false);void load();}} classes={data.classes.map(cls=>({classid:String(cls.id),classname:text(cls.name),teachername:text(cls.teacher_name),context:text(cls.academic_path_label, "")}))}/>}
      {dialog && (
        <WorkspaceModal
          key={dialog.title}
          dialog={dialog}
          close={() => setDialog(null)}
          complete={done}
        />
      )}
    </div>
  );
}

function SettingsForm({
  settings,
  save,
  complete,
}: {
  settings: Record<string, unknown>;
  save: (values: Record<string, unknown>) => Promise<unknown>;
  complete: () => void;
}) {
  const [timezone, setTimezone] = useState(
    text(settings.timezone, "Asia/Kolkata"),
  );
  const [notificationEmail, setNotificationEmail] = useState(
    text(settings.notification_email, ""),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
          await save({ timezone, notification_email: notificationEmail });
          complete();
        } catch (err) {
          setError(
            err instanceof Error ? err.message : "Unable to save settings.",
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      {error && <Notice error>{error}</Notice>}
      <label className="ws-field">
        <span>Timezone</span>
        <select value={timezone} onChange={(e) => setTimezone(e.target.value)}>
          <option value="Asia/Kolkata">
            India Standard Time (Asia/Kolkata)
          </option>
          <option value="UTC">UTC</option>
          <option value="Europe/London">Europe/London</option>
          <option value="America/New_York">America/New York</option>
          <option value="Asia/Dubai">Asia/Dubai</option>
          <option value="Asia/Singapore">Asia/Singapore</option>
        </select>
      </label>
      <label className="ws-field">
        <span>Notification email</span>
        <input
          type="email"
          value={notificationEmail}
          onChange={(e) => setNotificationEmail(e.target.value)}
          placeholder="Your email address"
        />
        <small>
          Saved as your preferred contact address. Delivery depends on the
          configured email service.
        </small>
      </label>
      <button className="ws-button primary" disabled={busy}>
        {busy ? "Saving…" : "Save preferences"}
      </button>
    </form>
  );
}
function PasswordChange() {
  const { requestChangePassword, changePassword } = useAuth();
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function action() {
    setBusy(true);
    setError("");
    try {
      const result = sent
        ? await changePassword(code, password)
        : await requestChangePassword();
      if (!result.success) {
        setError(result.message);
        return;
      }
      setMessage(result.message);
      if (result.success) {
        setSent(!sent);
        setPassword("");
        setCode("");
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to change password.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      {error && <Notice error>{error}</Notice>}
      {message && <Notice>{message}</Notice>}
      <p className="ws-muted">
        Verify your email address to change your password.
      </p>
      {sent && (
        <>
          <label className="ws-field">
            <span>Email verification code</span>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoComplete="one-time-code"
            />
          </label>
          <label className="ws-field">
            <span>New password</span>
            <input
              type="password"
              minLength={10}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
        </>
      )}
      <button
        type="button"
        disabled={busy || (sent && (!code || password.length < 10))}
        className="ws-button primary"
        onClick={() => void action()}
      >
        {busy
          ? "Please wait…"
          : sent
            ? "Update password"
            : "Send verification code"}
      </button>
    </div>
  );
}
function DeviceRequest({
  token,
  complete,
}: {
  token: string | null;
  complete: () => void;
}) {
  const [query, setQuery] = useState("");
  const [approvers, setApprovers] = useState<Row[]>([]);
  const [selected, setSelected] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [searched, setSearched] = useState(false);
  return (
    <div>
      {error && <Notice error>{error}</Notice>}
      <label className="ws-field">
        <span>Teacher or department admin</span>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name or email"
        />
      </label>
      <button
        className="ws-button"
        type="button"
        disabled={busy || query.trim().length < 2}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            const result = await workspaceApi<Row[] | { approvers: Row[] }>(
              `/enterprise/device-approvers?q=${encodeURIComponent(query)}`,
              token,
            );
            setApprovers(
              Array.isArray(result) ? result : result.approvers || [],
            );
            setSearched(true);
          } catch (err) {
            setError(err instanceof Error ? err.message : "Search failed.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <Search size={14} />
        Search approvers
      </button>
      {searched && !approvers.length && (
        <p className="ws-muted">
          No eligible approvers found. Try the name of your linked teacher or
          department administrator.
        </p>
      )}
      {approvers.length > 0 && (
        <label className="ws-field ws-section-gap">
          <span>Select approver</span>
          <select
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
          >
            <option value="">Choose an approver</option>
            {approvers.map((row) => (
              <option key={String(row.id)} value={String(row.id)}>
                {text(row.name)} · {text(row.email)}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="ws-field ws-section-gap">
        <span>Why are you requesting approval?</span>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={2000}
        />
      </label>
      <button
        type="button"
        className="ws-button primary"
        disabled={busy || !selected || !reason.trim()}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            const { getDeviceFingerprint } = await import(
              "@/lib/deviceFingerprint"
            );
            const info = await getDeviceFingerprint();
            await workspaceApi("/enterprise/devices/request", token, {
              method: "POST",
              body: JSON.stringify({
                approver_id: selected,
                device_id: info.id,
                device_info: info,
                reason,
              }),
            });
            complete();
          } catch (err) {
            setError(
              err instanceof Error
                ? err.message
                : "Unable to request approval.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Submitting…" : "Request approval for this device"}
      </button>
    </div>
  );
}
function Plans({
  token,
  makeDialog,
  api,
}: {
  token: string | null;
  makeDialog: (dialog: Dialog) => void;
  api: <T>(path: string, method?: string, body?: unknown) => Promise<T>;
}) {
  const [plans, setPlans] = useState<Row[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    workspaceApi<Row[] | { plans: Row[] }>("/enterprise/plans", token)
      .then((result) =>
        setPlans(Array.isArray(result) ? result : result.plans || []),
      )
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [token]);
  if (error) return <Notice error>{error}</Notice>;
  if (loading)
    return (
      <div className="ws-loading">
        <Loader2 className="ws-spinner" />
        Loading plans…
      </div>
    );
  return (
    <>
      <Notice>
        Plan limits control access. Payment collection and automated billing are
        not enabled.
      </Notice>
      <div className="ws-cards">
        {plans.map((plan) => (
          <Card key={String(plan.id || plan.tier)} heading={text(plan.name)}>
            <div className="ws-card-body">
              <dl className="ws-detail-grid">
                {Object.entries(
                  (plan.limits || {}) as Record<string, unknown>,
                ).map(([key, value]) => (
                  <div key={key}>
                    <dt>{title(key.replace(/^max_/, ""))}</dt>
                    <dd>
                      {value === null
                        ? "Unlimited"
                        : typeof value === "boolean"
                          ? value
                            ? "Included"
                            : "Not included"
                          : text(value)}
                    </dd>
                  </div>
                ))}
              </dl>
              <button
                className="ws-button ws-section-gap"
                onClick={() =>
                  makeDialog({
                    title: `Edit ${text(plan.name)} limits`,
                    values: (plan.limits || {}) as Record<string, unknown>,
                    fields: [
                      "max_classes",
                      "max_students_per_class",
                      "max_teachers",
                      "max_dept_dashboards",
                    ].map((key) => ({
                      key,
                      label: title(key.replace(/^max_/, "")),
                      type: "number",
                      min: 0,
                      hint: "Leave empty for unlimited.",
                    })),
                    submit: async (values) => {
                      const updated = await api<Row>(
                        `/super-admin/plans/${encodeURIComponent(text(plan.id || plan.tier))}`,
                        "PATCH",
                        {
                          limits: Object.fromEntries(
                            Object.entries(values).map(([key, value]) => [
                              key,
                              value === "" ? null : Number(value),
                            ]),
                          ),
                        },
                      );
                      setPlans((current) =>
                        current.map((item) =>
                          item.id === plan.id ? updated : item,
                        ),
                      );
                    },
                  })
                }
              >
                Edit limits
              </button>
            </div>
          </Card>
        ))}
      </div>
      {!plans.length && (
        <Card>
          <Empty title="No plans available">
            The platform did not return any configured plans.
          </Empty>
        </Card>
      )}
    </>
  );
}
