"use client";
import { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Folder,
  Info,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Share2,
  Trash2,
  Users,
} from "lucide-react";
import type { AcademicUnit, WorkspaceData, WorkspaceRecord as Row } from "@/types/workspace";
import { classAttendance, rowList } from "./WorkspaceOverview";
import {
  batchesFor,
  classForTeachingUnit,
  classStructureLabel,
  rootLevel,
  semestersFor,
  structureFor,
  teachingUnitsFor,
  unitPath,
} from "@/lib/institution-structure";
import "./workspace-views.css";

const initials = (name: unknown) =>
  String(name || "L")
    .split(" ")
    .slice(0, 2)
    .map((v) => v[0])
    .join("")
    .toUpperCase();

export function DepartmentsView({data,edit,remove}:{data:WorkspaceData;edit:(row?:Row)=>void;remove:(row:Row)=>void}){
 const [selected,setSelected]=useState('');const[sort,setSort]=useState('asc');const[collapsed,setCollapsed]=useState<string[]>([]);
 const all=data.departments;const shown=(selected?all.filter(row=>String(row.id)===selected||String(row.parent_id)===selected):all).toSorted((a,b)=>String(a.name).localeCompare(String(b.name))*(sort==='asc'?1:-1));
 const roots=all.filter(row=>!row.parent_id||!all.some(parent=>parent.id===row.parent_id));
 const tree=(items:Row[],level=0):React.ReactNode=>items.map(dep=>{const children=all.filter(row=>row.parent_id===dep.id);const open=!collapsed.includes(String(dep.id));return <div key={String(dep.id)}><button className={`ref-tree-row ${selected===String(dep.id)?'selected':''}`} style={{paddingLeft:10+level*15}} onClick={()=>setSelected(String(dep.id))}>{children.length?<span onClick={event=>{event.stopPropagation();setCollapsed(open?[...collapsed,String(dep.id)]:collapsed.filter(id=>id!==String(dep.id)));}}>{open?<ChevronDown size={13}/>:<ChevronRight size={13}/>}</span>:<Folder size={12}/>}<span>{String(dep.name)}</span></button>{open&&children.length>0&&tree(children,level+1)}</div>});
 return <div className="ref-organization-layout"><aside className="ws-card ref-department-tree"><div className="ref-card-title"><h2>Department structure</h2></div><button className={`ref-tree-row ${!selected?'selected':''}`} onClick={()=>setSelected('')}><Building2 size={15}/>All departments</button>{tree(roots)}{!all.length&&<p>Create a department to start organising your institution.</p>}</aside><section className="ws-card ref-department-panel"><div className="ref-card-title"><h2>Active departments ({shown.length})</h2><select aria-label="Sort departments" value={sort} onChange={e=>setSort(e.target.value)}><option value="asc">Name (A–Z)</option><option value="desc">Name (Z–A)</option></select></div>{shown.length?<div className="ref-department-cards">{shown.map((dep,index)=>{const admin=data.admins.find(a=>a.id===dep.admin_user_id);const members=data.teachers.filter(p=>p.department_id===dep.id).length+data.students.filter(p=>p.department_id===dep.id).length;return <article className="ref-department-card" key={String(dep.id)}><div className="ref-department-card-title"><span className={`ref-metric-icon ${['mint','violet','blue','amber'][index%4]}`}><Building2 size={24}/></span><div><h3>{String(dep.name)}</h3><small>{String(dep.code||'Department')}</small></div><details><summary aria-label={`Actions for ${dep.name}`}><MoreHorizontal size={18}/></summary><div><button onClick={()=>edit(dep)}><Pencil size={13}/>Edit department</button><button onClick={()=>remove(dep)}><Trash2 size={13}/>Delete empty department</button></div></details></div><div className="ref-department-admin"><small>HOD</small>{admin?<div className="ws-person"><span className="ws-avatar">{initials(admin.name)}</span><div><strong>{String(admin.name)}</strong><small>{String(admin.email)}</small></div></div>:<p>No department admin assigned</p>}</div><div className="ref-department-counts">{[[all.filter(row=>row.parent_id===dep.id).length,'Subdepartments'],[data.classes.filter(c=>c.department_id===dep.id).length,'Classes'],[members,'Members']].map(([value,label])=><div key={label}><strong>{value}</strong><span>{label}</span></div>)}</div></article>})}</div>:<div className="ref-chart-empty"><Building2 size={35}/><strong>Create your first department</strong><p>Group your teachers and students, then invite an administrator.</p><button className="ws-button primary" onClick={()=>edit()}><Plus size={15}/>Create department</button></div>}</section></div>;
}

export function ClassesView({
  data,
  open,
  edit,
  remove,
  onAssignTeacher,
}: {
  data: WorkspaceData;
  open: (row: Row) => void;
  edit: (row?: Row) => void;
  remove?: (row: Row) => void;
  onAssignTeacher?: (unit: AcademicUnit) => void;
}) {
  const [department, setDepartment] = useState("");
  const [batch, setBatch] = useState("");
  const [semester, setSemester] = useState("");
  const [teacher, setTeacher] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"asc" | "desc" | "rate-desc" | "rate-asc">("asc");

  const structure = structureFor(data);
  const root = rootLevel(data);
  const batches = batchesFor(data, department);
  const semesters = semestersFor(data, batch === "unassigned" ? "" : batch, department);
  const manager = ["owner", "hod"].includes(data.user.role);

  const unassigned = manager
    ? teachingUnitsFor(data)
        .filter((unit) => !unit.has_class && !classForTeachingUnit(data, unit))
        .map((unit) => {
          const path = unitPath(unit.id, structure?.units || [], data.departments);
          return {
            unit,
            row: {
              id: `unassigned:${unit.id}`,
              name: unit.name,
              academic_unit_id: unit.id,
              department_id: unit.department_id,
              batch_id: path.find((node) => node.kind === "batch")?.id,
              semester_id: path.find((node) => node.kind === "semester")?.id,
              academic_path_label: path.map((node) => String(node.name)).join(" → "),
            } as Row,
          };
        })
    : [];

  const entries = [
    ...data.classes.map((row) => ({
      row,
      unit: undefined as AcademicUnit | undefined,
      rate: classAttendance([row]).rate,
    })),
    ...unassigned.map((entry) => ({ ...entry, rate: null as number | null })),
  ];

  const threshold =
    typeof data.settings.attendance_threshold === "number" ? data.settings.attendance_threshold : 75;
  const hasSemesters = Boolean(structure?.levels.some((level) => level.kind === "semester"));
  const hasActiveFilters = Boolean(
    query || department || batch || semester || teacher || sort !== "asc",
  );

  const shown = entries
    .filter(
      ({ row, unit }) =>
        (!department || row.department_id === department) &&
        (!batch || (batch === "unassigned" ? !row.batch_id : row.batch_id === batch)) &&
        (!semester ||
          (semester === "no-semester" ? !row.semester_id : row.semester_id === semester)) &&
        (!teacher || (teacher === "unassigned" ? !!unit : row.teacher_id === teacher)) &&
        [row.name, row.subject, row.code, row.academic_path_label, row.batch_name, row.semester_name].some(
          (value) => String(value || "").toLowerCase().includes(query.toLowerCase()),
        ),
    )
    .toSorted((a, b) => {
      if (sort === "rate-desc") {
        if (a.rate == null && b.rate == null) return 0;
        if (a.rate == null) return 1;
        if (b.rate == null) return -1;
        return b.rate - a.rate;
      }
      if (sort === "rate-asc") {
        if (a.rate == null && b.rate == null) return 0;
        if (a.rate == null) return 1;
        if (b.rate == null) return -1;
        return a.rate - b.rate;
      }
      return (
        String(a.row.name).localeCompare(String(b.row.name)) * (sort === "asc" ? 1 : -1)
      );
    });

  return (
    <div className="ws-v2-stack">
      <div className="ws-v2-toolbar-card">
        <div className="ws-v2-search">
          <Search size={15} aria-hidden="true" />
          <input
            aria-label="Search classes"
            placeholder={data.institution ? "Search class, subject, or batch…" : "Search class or subject…"}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>

        {manager && (
          <select
            className="ws-v2-select"
            aria-label={`Filter by ${root.singular.toLowerCase()}`}
            value={department}
            onChange={(event) => {
              setDepartment(event.target.value);
              setBatch("");
              setSemester("");
            }}
          >
            <option value="">All {root.label.toLowerCase()}</option>
            {data.departments.map((row) => (
              <option key={String(row.id)} value={String(row.id)}>
                {String(row.name)}
              </option>
            ))}
          </select>
        )}

        {structure && (
          <select
            className="ws-v2-select"
            aria-label="Filter by batch"
            value={batch}
            onChange={(event) => {
              setBatch(event.target.value);
              setSemester("");
            }}
          >
            <option value="">All batches</option>
            <option value="unassigned">Batch not assigned</option>
            {batches.map((row) => (
              <option key={row.id} value={row.id}>
                {unitPath(row.id, structure.units, data.departments)
                  .map((u) => String(u.name))
                  .join(" → ")}
              </option>
            ))}
          </select>
        )}

        {hasSemesters && (
          <select
            className="ws-v2-select"
            aria-label="Filter by semester"
            value={semester}
            onChange={(event) => setSemester(event.target.value)}
            disabled={batch === "unassigned"}
          >
            <option value="">All semesters</option>
            <option value="no-semester">Outside semesters</option>
            {semesters.map((row) => (
              <option key={row.id} value={row.id}>
                {unitPath(row.id, structure!.units, data.departments)
                  .map((u) => String(u.name))
                  .join(" → ")}
              </option>
            ))}
          </select>
        )}

        {manager && (
          <select
            className="ws-v2-select"
            aria-label="Filter by teacher"
            value={teacher}
            onChange={(event) => setTeacher(event.target.value)}
          >
            <option value="">All teachers</option>
            <option value="unassigned">Teacher not assigned</option>
            {data.teachers.map((row) => (
              <option key={String(row.id)} value={String(row.id)}>
                {String(row.name)}
              </option>
            ))}
          </select>
        )}

        <select
          className="ws-v2-select"
          aria-label="Sort classes"
          value={sort}
          onChange={(event) =>
            setSort(event.target.value as "asc" | "desc" | "rate-desc" | "rate-asc")
          }
        >
          <option value="asc">Name (A–Z)</option>
          <option value="desc">Name (Z–A)</option>
          <option value="rate-desc">Highest attendance</option>
          <option value="rate-asc">Lowest attendance</option>
        </select>

        {hasActiveFilters && (
          <button
            type="button"
            className="ws-v2-clear"
            onClick={() => {
              setDepartment("");
              setBatch("");
              setSemester("");
              setTeacher("");
              setQuery("");
              setSort("asc");
            }}
          >
            Clear
          </button>
        )}
      </div>

      <div className="cl-list-head">
        <span className="cl-list-count">
          Showing {shown.length} {shown.length === 1 ? "class" : "classes"}
        </span>
        {manager && structure && (
          <p className="cl-list-note">
            Courses and modules appear here. Assign a teacher to begin marking attendance.
          </p>
        )}
      </div>

      {shown.length ? (
        <div className="cl-grid">
          {shown.map(({ row: cls, unit, rate }) => {
            const assigned = data.teachers.find((row) => row.id === cls.teacher_id);
            const pathLabel = structure ? classStructureLabel(cls) : "";
            const isAtRisk = rate != null && rate < threshold;
            const ratePillClass =
              rate == null ? "ov-rate-pill" : isAtRisk ? "ov-rate-pill is-warn" : "ov-rate-pill is-good";
            const modeLabel =
              cls.enrollment_mode === "import_data"
                ? "Import"
                : cls.enrollment_mode === "enrollment_via_id"
                  ? "Class Code"
                  : "Manual";
            const modeClass =
              cls.enrollment_mode === "import_data"
                ? "cl-mode-pill is-import"
                : cls.enrollment_mode === "enrollment_via_id"
                  ? "cl-mode-pill is-qr"
                  : "cl-mode-pill";
            const studentCount = rowList(cls.students).length;

            return (
              <article
                className={`cl-card ${unit ? "is-unassigned" : ""}`}
                key={String(cls.id)}
              >
                <div className="cl-card-top">
                  <div className="cl-card-title">
                    <h3>{String(cls.name)}</h3>
                    <small>
                      {unit
                        ? "Teacher not assigned yet"
                        : String(cls.subject || cls.code || "Active class")}
                    </small>
                  </div>
                  <div className="cl-card-top-right">
                    {!unit && (
                      <span className={ratePillClass}>
                        {rate == null ? "—" : `${rate.toFixed(1)}%`}
                      </span>
                    )}
                    {!unit && (manager || !data.institution) && (
                      <button
                        type="button"
                        className="ws-v2-icon-btn"
                        aria-label={`Edit ${cls.name}`}
                        onClick={() => edit(cls)}
                      >
                        <Pencil size={15} />
                      </button>
                    )}
                    {!unit && data.user.role === "teacher" && !data.user.institution_id && remove && (
                      <button
                        type="button"
                        className="ws-v2-icon-btn is-danger"
                        aria-label={`Delete ${cls.name}`}
                        onClick={() => remove(cls)}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>

                {pathLabel && (
                  <p className="cl-card-path" title={pathLabel}>
                    {pathLabel}
                  </p>
                )}

                {unit ? (
                  <div className="cl-card-meta">
                    <span className="ws-v2-avatar">
                      <Users size={15} />
                    </span>
                    <div className="cl-card-meta-copy">
                      <strong>Unassigned course</strong>
                      <small>Assign a teacher to start tracking</small>
                    </div>
                  </div>
                ) : (
                  <div className="cl-card-meta">
                    <span className="ws-v2-avatar">
                      {initials(assigned?.name || cls.teacher_name)}
                    </span>
                    <div className="cl-card-meta-copy">
                      <strong>{String(assigned?.name || cls.teacher_name || "Assigned teacher")}</strong>
                      <small>
                        {studentCount} {studentCount === 1 ? "student" : "students"}
                      </small>
                    </div>
                  </div>
                )}

                {!unit && (
                  <div className="cl-card-bar" aria-hidden="true">
                    <i
                      className={isAtRisk ? "is-warn" : ""}
                      style={{ width: `${rate == null ? 0 : Math.min(100, Math.max(0, rate))}%` }}
                    />
                  </div>
                )}

                <footer className="cl-card-foot">
                  {unit ? (
                    <>
                      <span className="cl-mode-pill">Unassigned</span>
                      <button
                        type="button"
                        className="cl-open-btn"
                        disabled={!onAssignTeacher}
                        onClick={() => onAssignTeacher?.(unit)}
                      >
                        Assign teacher <ChevronRight size={14} />
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="cl-card-badges">
                        <span className={modeClass}>{modeLabel}</span>
                        {cls.code ? <code className="ws-v2-mono">{String(cls.code)}</code> : null}
                      </span>
                      <button type="button" className="cl-open-btn" onClick={() => open(cls)}>
                        View attendance <ChevronRight size={14} />
                      </button>
                    </>
                  )}
                </footer>
              </article>
            );
          })}
        </div>
      ) : (
        <section className="ws-v2-card" style={{ padding: 22 }}>
          <div className="ov-empty-box">
            <BookOpen size={26} color="#8a8a86" />
            <strong>{entries.length ? "No matching classes" : "Your classes will appear here"}</strong>
            <p>
              {entries.length
                ? "Try clearing your search or choosing another filter."
                : structure
                  ? "Add courses, subjects or modules in your structure, then assign teachers."
                  : "Create a class to start tracking attendance."}
            </p>
            {!entries.length && (manager || !data.institution) && (
              <button
                type="button"
                className="ov-pill-btn is-primary"
                onClick={() => edit()}
              >
                <Plus size={15} />
                {structure ? "Assign class" : "Create class"}
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

export function CodesView({
  data,
  copy,
  share,
}: {
  data: WorkspaceData;
  copy: (row: Row) => void;
  share: (row: Row) => void;
}) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (copyTimer.current) clearTimeout(copyTimer.current);
  }, []);

  const handleCopy = (row: Row) => {
    copy(row);
    const key = String(row.id || row.code || "");
    setCopiedId(key);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopiedId(null), 1500);
  };

  const root = rootLevel(data);
  const teacher = data.user.role === "teacher" && !data.institution;
  const teacherCode = data.codes.find(
    (c) => c.kind === "teacher" && c.entity_id === data.user.id,
  );
  const institution = data.codes.find((c) => c.kind === "institution");
  const classCodes = data.codes.filter((c) => c.kind === "class");
  const departments = data.codes.filter((c) => c.kind === "department");
  const batches = data.codes.filter((c) => c.kind === "batch");

  const renderGroup = (heading: string, rows: Row[], purpose: string, unitCol: string) => (
    <section className="ws-v2-card">
      <div className="ws-v2-card-head">
        <div>
          <h2>{heading}</h2>
          <p>{purpose}</p>
        </div>
      </div>

      {rows.length ? (
        <div className="ws-v2-table-wrap">
          <table className="ws-v2-table">
            <thead>
              <tr>
                <th scope="col">{unitCol}</th>
                <th scope="col">Code</th>
                <th scope="col" style={{ textAlign: "right" }}>
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const rowKey = String(row.id || row.code || "");
                const isCopied = copiedId === rowKey;
                return (
                  <tr key={rowKey}>
                    <td>
                      <strong style={{ fontWeight: 500, color: "#0a0a0a" }}>
                        {String(row.label)}
                      </strong>
                    </td>
                    <td>
                      <code className="ws-v2-mono">{String(row.code)}</code>
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <div className="ws-v2-row-actions">
                        <button
                          type="button"
                          className="ws-v2-ghost-btn"
                          onClick={() => handleCopy(row)}
                        >
                          {isCopied ? <Check size={13} /> : <Copy size={13} />}
                          {isCopied ? "Copied" : "Copy"}
                        </button>
                        <button
                          type="button"
                          className="ws-v2-icon-btn"
                          aria-label={`Share ${String(row.label)} code`}
                          onClick={() => share(row)}
                        >
                          <Share2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div style={{ padding: "0 22px 22px" }}>
          <div className="ov-empty-box" style={{ minHeight: 130 }}>
            <strong>No {heading.toLowerCase()} yet</strong>
            <p>
              Create a {unitCol.toLowerCase()} in your workspace structure to generate an enrollment
              code.
            </p>
          </div>
        </div>
      )}
    </section>
  );

  return (
    <div className="ws-v2-stack">
      {teacher && teacherCode ? (
        <>
          <section className="code-hero-card">
            <div className="code-hero-top">
              <div>
                <span className="code-hero-kicker">Teacher code</span>
                <h2>Your personal teacher join code</h2>
                <p>
                  Share this code with your students so they can link to your account before joining
                  individual classes.
                </p>
              </div>
            </div>
            <div className="code-hero-row">
              <code className="code-hero-value">{String(teacherCode.code)}</code>
              <div className="ov-header-pills">
                <button
                  type="button"
                  className="ov-pill-btn is-primary"
                  onClick={() => handleCopy(teacherCode)}
                >
                  {copiedId === String(teacherCode.id || teacherCode.code || "") ? (
                    <Check size={14} />
                  ) : (
                    <Copy size={14} />
                  )}
                  {copiedId === String(teacherCode.id || teacherCode.code || "")
                    ? "Copied"
                    : "Copy code"}
                </button>
                <button
                  type="button"
                  className="ov-pill-btn"
                  onClick={() => share(teacherCode)}
                >
                  <Share2 size={14} />
                  Share
                </button>
              </div>
            </div>
          </section>

          <div className="cl-list-head">
            <span className="cl-list-count">Your class codes ({classCodes.length})</span>
            <p className="cl-list-note">
              Share class codes after students have linked to your teacher code.
            </p>
          </div>

          {classCodes.length ? (
            <div className="cl-grid">
              {classCodes.map((code) => {
                const cls = data.classes.find((c) => String(c.id) === String(code.entity_id));
                const open = ["enrollment_via_id", "link_based_enrollment"].includes(
                  String(cls?.enrollment_mode),
                );
                const codeKey = String(code.id || code.code || "");
                const isCopied = copiedId === codeKey;
                const studentCount = rowList(cls?.students).length;
                return (
                  <section className="code-class-card" key={codeKey}>
                    <div className="cl-card-top">
                      <div className="cl-card-title">
                        <h3>{String(code.label)}</h3>
                        <small>{String(cls?.subject || "Class code")}</small>
                      </div>
                      <span className={`ws-v2-status ${open ? "is-active" : ""}`}>
                        <i aria-hidden="true" />
                        {open ? "Active" : "Off"}
                      </span>
                    </div>
                    <div className="code-class-value">
                      <code>{String(code.code)}</code>
                      <div className="ws-v2-row-actions">
                        <button
                          type="button"
                          className="ws-v2-ghost-btn"
                          disabled={!open}
                          onClick={() => handleCopy(code)}
                        >
                          {isCopied ? <Check size={13} /> : <Copy size={13} />}
                          {isCopied ? "Copied" : "Copy"}
                        </button>
                        <button
                          type="button"
                          className="ws-v2-icon-btn"
                          disabled={!open}
                          aria-label={`Share ${String(code.label)} code`}
                          onClick={() => share(code)}
                        >
                          <Share2 size={14} />
                        </button>
                      </div>
                    </div>
                    <footer className="cl-card-foot" style={{ paddingTop: 10 }}>
                      <span className="ws-v2-subline" style={{ marginTop: 0 }}>
                        <Users size={13} style={{ verticalAlign: "-2px", marginRight: 5 }} />
                        {studentCount} {studentCount === 1 ? "student" : "students"}
                      </span>
                      <span className="cl-mode-pill">
                        {open ? "Self-enrollment on" : "Self-enrollment off"}
                      </span>
                    </footer>
                  </section>
                );
              })}
            </div>
          ) : (
            <section className="ws-v2-card" style={{ padding: 20 }}>
              <div className="ov-empty-box">
                <BookOpen size={24} color="#8a8a86" />
                <strong>Create a class to get a Class Code</strong>
                <p>Class enrollment codes are generated automatically for new classes.</p>
              </div>
            </section>
          )}
        </>
      ) : (
        <>
          {institution && (
            <section className="code-hero-card">
              <div className="code-hero-top">
                <div>
                  <span className="code-hero-kicker">Institution access</span>
                  <h2>Institute Code</h2>
                  <p>
                    Share with teachers joining your institution. Students pair a{" "}
                    {root.singular.toLowerCase()} code and batch code below.
                  </p>
                </div>
              </div>
              <div className="code-hero-row">
                <code className="code-hero-value">{String(institution.code)}</code>
                <div className="ov-header-pills">
                  <button
                    type="button"
                    className="ov-pill-btn is-primary"
                    onClick={() => handleCopy(institution)}
                  >
                    {copiedId === String(institution.id || institution.code || "") ? (
                      <Check size={14} />
                    ) : (
                      <Copy size={14} />
                    )}
                    {copiedId === String(institution.id || institution.code || "")
                      ? "Copied"
                      : "Copy code"}
                  </button>
                  <button
                    type="button"
                    className="ov-pill-btn"
                    onClick={() => share(institution)}
                  >
                    <Share2 size={14} />
                    Share
                  </button>
                </div>
              </div>
            </section>
          )}

          {renderGroup(
            `${root.label} codes`,
            departments,
            `Students pair this ${root.singular.toLowerCase()} code with their batch code. Teachers can join using the ${root.singular.toLowerCase()} code.`,
            root.singular,
          )}

          {renderGroup(
            "Batch codes",
            batches,
            `Students enter a ${root.singular.toLowerCase()} code and its batch code to automatically join all matching classes.`,
            "Batch",
          )}
        </>
      )}

      <div className="ws-v2-banner" role="status">
        <Info size={16} aria-hidden="true" />
        <span>
          {teacher
            ? "Students must link to your Teacher Code first, then use a Class Code to enroll."
            : "Code regeneration is restricted to the platform administrator. Request a replacement when a code is compromised."}
        </span>
      </div>
    </div>
  );
}
