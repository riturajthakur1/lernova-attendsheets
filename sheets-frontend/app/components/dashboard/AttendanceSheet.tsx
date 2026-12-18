'use client';
import { apiFetch, authorizationHeaders, currentAccessToken, API_URL } from '@/lib/api-client';




import ModalLayer from '../ModalLayer';
import React, { useState } from 'react';
import { Plus, X, Users, Trash2, Settings, Download, FileText, FileSpreadsheet, Check, Edit2, QrCode, UserPlus, Search, ArrowUpDown, Upload, ChevronLeft, ChevronRight, ChevronDown, ShieldCheck } from 'lucide-react';
import { MultiSessionModal } from './MultiSessionAttendance';
import { RosterImport } from './RosterImport';
import { DaySessionsDrawer } from './DaySessionsDrawer';
import { Class, AttendanceThresholds } from '@/types';

interface AttendanceValue {
  sessions?: Array<{ id: string; name: string; status: 'P' | 'A' | 'L' }>;
  status?: 'P' | 'A' | 'L';
  count?: number;
}

interface Student {
  id: number;
  name: string;
  rollNo: string;
  attendance: Record<string, AttendanceValue | 'P' | 'A' | 'L' | undefined>;
  [key: string]: unknown;
}



interface AttendanceSheetProps {
  activeClass: Class;
  canManageClass?: boolean;
  startImport?: boolean;
  exportsAllowed?: boolean;
  classOptions: Class[];
  onClassSelect: (id: number) => void;
  periodSelector: React.ReactNode;
  saving: boolean;
  saveError: string;
  onSave: () => Promise<boolean>;
  onPersistClass: (value: Class) => Promise<boolean>;
  currentMonth: number;
  currentYear: number;
  onAddStudent: () => void;
  onUpdateStudent: (studentId: number, field: string, value: unknown) => void;
  onDeleteStudent: (studentId: number) => void;
  onToggleAttendance: (studentId: number, day: number) => void;
  onAddColumn: () => void;
  onDeleteColumn: (columnId: string) => void;
  defaultThresholds: AttendanceThresholds;
  onOpenSettings: () => void;
  onUpdateClassName: (newName: string) => void;
  onOpenQRAttendance: () => void;
  onIncrementAttendance: (studentId: number, day: number) => void;
  onUpdateClassData: (updatedClass: Class) => void;
}

type SortingMode = 'file_order' | 'ascending' | 'descending';

function StudentNameInput({ name, onCommit }: { name: string; onCommit: (value: string) => void }) {
  const [draft, setDraft] = useState(name);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const cancelCommit = React.useRef(false);
  const errorId = React.useId();
  return <>
    <input
      type="text"
      value={editing ? draft : name}
      maxLength={160}
      aria-label="Student name"
      aria-invalid={!!error}
      aria-describedby={error ? errorId : undefined}
      onFocus={() => { cancelCommit.current = false; setDraft(name); setEditing(true); setError(''); }}
      onChange={event => { setDraft(event.target.value); setError(''); }}
      onBlur={event => {
        setEditing(false);
        if (cancelCommit.current) { cancelCommit.current = false; return; }
        const next = event.currentTarget.value.trim();
        if (!next || next.length > 160) {
          setDraft(name);
          setError('Student name is required (up to 160 characters).');
          return;
        }
        setError('');
        setDraft(next);
        if (next !== name) onCommit(next);
      }}
      onKeyDown={event => {
        if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); }
        if (event.key === 'Escape') { event.preventDefault(); cancelCommit.current = true; setDraft(name); setError(''); event.currentTarget.blur(); }
      }}
      className="w-full text-xs sm:text-sm font-medium text-black bg-transparent focus:bg-white focus:ring-2 focus:ring-emerald-500 rounded-lg px-2 py-1 border border-transparent focus:border-emerald-500 transition-all cursor-text"
      placeholder="Student Name"
    />
    {error && <small id={errorId} role="alert" className="block px-2 text-xs text-rose-600">{error}</small>}
  </>;
}

export const AttendanceSheet: React.FC<AttendanceSheetProps> = ({
  activeClass,
  canManageClass = true,
  startImport = false,
  exportsAllowed = true,
  classOptions,
  onClassSelect,
  periodSelector,
  saving,
  saveError,
  onSave,
  onPersistClass,
  currentMonth,
  currentYear,
  onAddStudent,
  onUpdateStudent,
  onDeleteStudent,
  onToggleAttendance,
  onAddColumn,
  onDeleteColumn,
  defaultThresholds,
  onOpenSettings,
  onUpdateClassName,
  onOpenQRAttendance,
  onUpdateClassData,
}) => {
  const codeEnrollment = ['enrollment_via_id', 'link_based_enrollment'].includes(activeClass.enrollment_mode || '');
  const canEditRoster = !codeEnrollment;
  const [daySessionsDate,setDaySessionsDate]=useState('');
  const [showRosterImport, setShowRosterImport] = useState(startImport && !codeEnrollment);
  const [weekStart, setWeekStart] = useState(() => {
    const today = new Date();
    return today.getMonth() === currentMonth && today.getFullYear() === currentYear ? Math.max(1, Math.min(today.getDate() - 3, new Date(currentYear, currentMonth + 1, 0).getDate() - 6)) : 1;
  });
  const [viewAllDays, setViewAllDays] = useState(false);
  const [showStudentDetails,setShowStudentDetails] = useState(false);
  const [today] = useState(()=>new Date());
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportSuccess, setExportSuccess] = useState(false);
  const [isEditingClassName, setIsEditingClassName] = useState(false);
  const [editedClassName, setEditedClassName] = useState(activeClass.name);
  const [showPdfPreview, setShowPdfPreview] = useState(false);
  const [showExportOptions, setShowExportOptions] = useState(false);
  const [pdfOrientation, setPdfOrientation] = useState<'portrait' | 'landscape'>('landscape');
  const [exportOnlyClassDays, setExportOnlyClassDays] = useState(true);
  const [pendingExportType, setPendingExportType] = useState<'csv' | 'excel' | null>(null);
  const [copiedClassId, setCopiedClassId] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [classMenuOpen, setClassMenuOpen] = useState(false);
  const classMenuRef = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => {
    if (!classMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (classMenuRef.current && !classMenuRef.current.contains(event.target as Node)) {
        setClassMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setClassMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [classMenuOpen]);
  const defaultSortingMode: SortingMode =
    activeClass.enrollment_mode === 'import_data' ? 'file_order' : 'ascending';
  const sortingMode: SortingMode = (activeClass.sorting_mode as SortingMode) || defaultSortingMode;
  const [showMultiSessionModal, setShowMultiSessionModal] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState<number | null>(null);
  const [multiSessionStudentName, setMultiSessionStudentName] = useState('');
  const [multiSessionDate, setMultiSessionDate] = useState('');
  const [multiSessionCurrentData, setMultiSessionCurrentData] = useState<Array<{ id: string; name: string; status: 'P' | 'A' | 'L' | null }>>([]);

  const fetchClassData = async (classId: number) => {
    try {
      const token = currentAccessToken();
      if (!token) return null;
  
      const response = await apiFetch(
        `${API_URL}/classes/${classId}`,
        {
          headers: {
            ...authorizationHeaders(token)
          }
        }
      );
  
      if (response.ok) {
        const data = await response.json();
        return data.class;
      }
      return null;
    } catch (error) {
      console.error('Failed to fetch class data:', error);
      return null;
    }
  };

  const handleRightClick = (e: React.MouseEvent, studentId: number, day: number) => {
    e.preventDefault();
    if (saving) return;
    const student = activeClass.students.find(s => s.id === studentId);
    if (!student) return;
  
    const dateKey = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const dayData = student.attendance[dateKey];
  

  
    // Parse current sessions with proper typing
    let currentSessions: Array<{ id: string; name: string; status: 'P' | 'A' | 'L' | null }> = [];
  
    if (dayData) {
      if (typeof dayData === 'object' && dayData !== null && 'sessions' in dayData) {
        // NEW FORMAT: sessions array
        const sessionsData = dayData as { sessions: Array<{ id: string; name: string; status: 'P' | 'A' | 'L' }> };
        currentSessions = sessionsData.sessions.map(s => ({ 
          id: s.id,
          name: s.name,
          status: s.status as 'P' | 'A' | 'L' | null 
        }));
      } else if (typeof dayData === 'object' && dayData !== null && 'status' in dayData) {
        // OLD FORMAT: { status: 'P', count: 2 }
        const oldFormat = dayData as { status: 'P' | 'A' | 'L'; count?: number };
        const count = oldFormat.count || 1;
        for (let i = 0; i < count; i++) {
          currentSessions.push({
            id: `session_${i + 1}`,
            name: `Session ${i + 1}`,
            status: oldFormat.status
          });
        }
      } else if (typeof dayData === 'string') {
        // VERY OLD FORMAT: 'P' | 'A' | 'L'
        currentSessions.push({
          id: 'session_1',
          name: 'Session 1',
          status: dayData as 'P' | 'A' | 'L'
        });
      }
    }
  
    // Ensure at least 3 session slots
    while (currentSessions.length < 3) {
      currentSessions.push({
        id: `session_${currentSessions.length + 1}`,
        name: `Session ${currentSessions.length + 1}`,
        status: null
      });
    }
  
  
    setMultiSessionStudentName(student.name);
    setMultiSessionDate(dateKey);
    setMultiSessionCurrentData(currentSessions);
    setSelectedStudent(studentId);
    setShowMultiSessionModal(true);
  };

  const handleSaveMultiSession = async (sessions: Array<{ id: string; name: string; status: 'P' | 'A' | 'L' | null }>) => {
    if (selectedStudent === null || !multiSessionDate) {
      console.error('[MULTI_SESSION] Missing student or date');
      return;
    }
  
    try {
      const token = currentAccessToken();
      if (!token) {
        console.error('[MULTI_SESSION] No auth token');
        alert('Please login again');
        return;
      }
  
  
      // Prepare payload
      const payload = {
        student_id: String(selectedStudent),
        date: multiSessionDate,
        sessions: sessions.map(s => ({
          id: s.id,
          name: s.name,
          status: s.status
        }))
      };
  
  
      const response = await apiFetch(
        `${API_URL}/classes/${activeClass.id}/multi-session-attendance`,
        {
          method: 'PUT',
          headers: {
            ...authorizationHeaders(token),
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(payload)
        }
      );
  
  
      if (!response.ok) {
        let errorMessage = 'Failed to save attendance';
        try {
          const errorData = await response.json();
          console.error('[MULTI_SESSION] Error response:', errorData);
          errorMessage = errorData.detail || errorData.message || JSON.stringify(errorData);
        } catch {
          const errorText = await response.text();
          console.error('[MULTI_SESSION] Error text:', errorText);
          errorMessage = errorText || `Server error ${response.status}`;
        }
        throw new Error(errorMessage);
      }
  
      await response.json();
  
      // Update local state with proper typing
      const validSessions = sessions.filter(s => s.status !== null) as Array<{ 
        id: string; 
        name: string; 
        status: 'P' | 'A' | 'L' 
      }>;
      
      const updatedClass: typeof activeClass = {
        ...activeClass,
        students: activeClass.students.map(student => {
          if (student.id === selectedStudent) {
            const newAttendanceValue = validSessions.length > 0 
              ? {
                  sessions: validSessions,
                  updated_at: new Date().toISOString()
                }
              : undefined;
  
            return {
              ...student,
              attendance: {
                ...student.attendance,
                [multiSessionDate]: newAttendanceValue
              }
            };
          }
          return student;
        })
      };
  
      // Recalculate stats
      let totalPresent = 0;
      let totalLate = 0;
      let total = 0;
  
      updatedClass.students.forEach(student => {
        Object.values(student.attendance).forEach(dayData => {
          if (dayData) {
            if (typeof dayData === 'object' && 'sessions' in dayData) {
              const sessionsData = dayData as { sessions: Array<{ status: 'P' | 'A' | 'L' }> };
              sessionsData.sessions.forEach((session) => {
                total++;
                if (session.status === 'P') totalPresent++;

                else if (session.status === 'L') totalLate++;
              });
            } else if (typeof dayData === 'object' && 'status' in dayData) {
              const oldFormat = dayData as { status: 'P' | 'A' | 'L'; count?: number };
              const count = oldFormat.count || 1;
              total += count;
              if (oldFormat.status === 'P') totalPresent += count;

              else if (oldFormat.status === 'L') totalLate += count;
            } else if (typeof dayData === 'string') {
              total++;
              if (dayData === 'P') totalPresent++;

              else if (dayData === 'L') totalLate++;
            }
          }
        });
      });
  
      const avgAttendance = total > 0 ? ((totalPresent + totalLate) / total * 100) : 0;
  
      updatedClass.statistics = {
        totalStudents: updatedClass.students.length,
        avgAttendance: parseFloat(avgAttendance.toFixed(3)),
        atRiskCount: 0,
        excellentCount: 0
      };
  
      onUpdateClassData(updatedClass);
      
  
      // Close modal
      setShowMultiSessionModal(false);
      setSelectedStudent(null);
  
    } catch (error) {
      console.error('[MULTI_SESSION] ❌ FAILED:', error);
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      alert(`Failed to save attendance:\n\n${errorMessage}\n\nPlease try again.`);
    }
  };
    
  const handleCloseMultiSession = () => {
    setShowMultiSessionModal(false);
    setSelectedStudent(null);
  };

  const handleCopyClassId = async () => {
    try {
      await navigator.clipboard.writeText(activeClass.id.toString());
      setCopiedClassId(true);
      setTimeout(() => setCopiedClassId(false), 2000);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  };
  const getDaysInMonth = (month: number, year: number) => new Date(year, month + 1, 0).getDate();
  const daysInMonth = getDaysInMonth(currentMonth, currentYear);
  const thresholds = activeClass.thresholds || defaultThresholds;
  const monthName = new Date(currentYear, currentMonth).toLocaleString('default', {
    month: 'long',
    year: 'numeric'
  });

  const calculateAttendance = (
    student: Student,
    daysInMonth: number,
    currentMonth: number,
    currentYear: number
  ): string => {
    let present = 0;
    let late = 0;
    let total = 0;


    for (let day = 1; day <= daysInMonth; day++) {
      const dateKey = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const attendanceValue = student.attendance[dateKey];

      if (attendanceValue) {
        // ✅ NEW FORMAT: { sessions: [...], updated_at: "..." }
        if (typeof attendanceValue === 'object' && 'sessions' in attendanceValue && attendanceValue.sessions) {
          attendanceValue.sessions.forEach((session) => {
            if (session.status) {
              total++;
              if (session.status === 'P') present++;

              else if (session.status === 'L') late++;
            }
          });
        }
        // OLD FORMAT: { status: 'P', count: 2 }
        else if (typeof attendanceValue === 'object' && 'status' in attendanceValue && attendanceValue.status) {
          const count = attendanceValue.count || 1;
          total += count;
          if (attendanceValue.status === 'P') present += count;

          else if (attendanceValue.status === 'L') late += count;
        }
        // VERY OLD FORMAT: 'P' | 'A' | 'L'
        else if (typeof attendanceValue === 'string') {
          total++;
          if (attendanceValue === 'P') present++;

          else if (attendanceValue === 'L') late++;
        }
      }
    }

    const percentage = total > 0 ? ((present + late) / total) * 100 : 0;


    return percentage.toFixed(3);
  };

  const getRiskLevel = (percentage: string) => {
    const pct = parseFloat(percentage);
    if (pct >= thresholds.excellent) {
      return { label: 'Excellent', color: 'text-emerald-700', dot: 'bg-emerald-500', bg: 'bg-emerald-50' };
    }
    if (pct >= thresholds.good) {
      return { label: 'Good', color: 'text-blue-700', dot: 'bg-blue-500', bg: 'bg-blue-50' };
    }
    if (pct >= thresholds.moderate) {
      return { label: 'Moderate', color: 'text-amber-700', dot: 'bg-amber-500', bg: 'bg-amber-50' };
    }
    return { label: 'At Risk', color: 'text-rose-700', dot: 'bg-rose-500', bg: 'bg-rose-50' };
  };

  const handleClassNameSave = () => {
    if (editedClassName.trim() && editedClassName !== activeClass.name) {
      onUpdateClassName(editedClassName.trim());
    }
    setIsEditingClassName(false);
  };

  const handleClassNameCancel = () => {
    setEditedClassName(activeClass.name);
    setIsEditingClassName(false);
  };

  const prepareExportData = () => {
    const exportStudents = getSortedStudents(activeClass.students);

    // Build headers in the correct order
    const headers: string[] = [];

    // 1. Sr No
    headers.push('Sr No');

    // 2. Student Name
    headers.push('Student Name');

    // 3. Roll No (if any student has it)
    const hasRollNo = exportStudents.some(s => s.rollNo && s.rollNo.trim() !== '');
    if (hasRollNo) {
      headers.push('Roll No');
    }

    // 4. Custom columns in order
    activeClass.customColumns.forEach(col => {
      headers.push(col.label);
    });

    // 5. Determine which days to include
    const daysToInclude: number[] = [];
    if (exportOnlyClassDays) {
      // Only include days where attendance is marked
      for (let day = 1; day <= daysInMonth; day++) {
        const dateKey = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const hasAttendance = exportStudents.some(student => student.attendance[dateKey]);
        if (hasAttendance) {
          daysToInclude.push(day);
        }
      }
    } else {
      // Include all days in the month
      for (let day = 1; day <= daysInMonth; day++) {
        daysToInclude.push(day);
      }
    }

    // Add day headers (just the day number)
    daysToInclude.forEach(day => {
      headers.push(`${day}`);
    });

    // 6. Attendance %, Status, and Totals at the end
    headers.push('Attendance %');
    headers.push('Status');
    headers.push('Total Present');
    headers.push('Total Absent');
    headers.push('Total Late');

    // Build rows
    const rows = exportStudents.map((student, index) => {
      const row: Record<string, string | number> = {};

      // Sr No
      row['Sr No'] = index + 1;

      // Student Name
      row['Student Name'] = student.name || '';

      // Roll No (if applicable)
      if (hasRollNo) {
        row['Roll No'] = student.rollNo || '';
      }

      // Custom columns
      activeClass.customColumns.forEach(col => {
        const customValue = student[col.id];
        row[col.label] = (typeof customValue === 'string' || typeof customValue === 'number')
          ? customValue
          : '';
      });

      // Initialize totals
      let totalPresent = 0;
      let totalAbsent = 0;
      let totalLate = 0;

      // Day columns - show status with appropriate format
      daysToInclude.forEach(day => {
        const dateKey = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const headerKey = `${day}`;

        // Get monthly attendance for this student
        const dayAttendance = student.attendance[dateKey];

        if (dayAttendance) {
          let present = 0;
          let absent = 0;
          let late = 0;
          let totalSessions = 0;

          // Parse the attendance data based on format
          if (
            typeof dayAttendance === 'object' &&
            'sessions' in dayAttendance &&
            Array.isArray(dayAttendance.sessions)
          ) {
            // NEW FORMAT: sessions array { sessions: [...], updated_at: "..." }
            dayAttendance.sessions.forEach((session: { status: 'P' | 'A' | 'L' }) => {
              totalSessions++;
              if (session.status === 'P') present++;
              else if (session.status === 'A') absent++;
              else if (session.status === 'L') late++;
            });
          } else if (typeof dayAttendance === 'object' && 'status' in dayAttendance) {
            // OLD FORMAT: { status: 'P', count: 2 }
            const status = dayAttendance.status;
            const count = dayAttendance.count || 1;
            totalSessions = count;

            if (status === 'P') present = count;
            else if (status === 'A') absent = count;
            else if (status === 'L') late = count;
          } else if (typeof dayAttendance === 'string') {
            // VERY OLD FORMAT: 'P' | 'A' | 'L'
            totalSessions = 1;
            if (dayAttendance === 'P') present = 1;
            else if (dayAttendance === 'A') absent = 1;
            else if (dayAttendance === 'L') late = 1;
          }

          // Update totals
          totalPresent += present;
          totalAbsent += absent;
          totalLate += late;

          // Determine display format based on session composition
          let dayStatus = '';

          if (totalSessions === 0) {
            dayStatus = '';
          } else if (present === totalSessions) {
            // All present: P or P(3)
            dayStatus = totalSessions > 1 ? `P(${totalSessions})` : 'P';
          } else if (absent === totalSessions) {
            // All absent: A or A(3)
            dayStatus = totalSessions > 1 ? `A(${totalSessions})` : 'A';
          } else if (late === totalSessions) {
            // All late: L or L(3)
            dayStatus = totalSessions > 1 ? `L(${totalSessions})` : 'L';
          } else {
            // MIXED - show breakdown like "2P/1A" or "1P/1L/1A"
            const parts: string[] = [];
            if (present > 0) parts.push(`${present}P`);
            if (late > 0) parts.push(`${late}L`);
            if (absent > 0) parts.push(`${absent}A`);
            dayStatus = parts.join('/');
          }

          row[headerKey] = dayStatus;
        } else {
          row[headerKey] = '';
        }
      });

      // Calculate percentage (Present + Late count as attendance)
      const total = totalPresent + totalAbsent + totalLate;
      const attendancePercent = total > 0 ? ((totalPresent + totalLate) / total * 100).toFixed(3) : '0.000';

      // Add final columns
      row['Attendance %'] = attendancePercent;
      row['Status'] = getRiskLevel(attendancePercent).label;
      row['Total Present'] = totalPresent;
      row['Total Absent'] = totalAbsent;
      row['Total Late'] = totalLate;

      return row;
    });

    return { headers, rows, classDaysCount: daysToInclude.length };
  };

  const exportToCSV = async () => {
    setExporting(true);
    try {
      const { default: Papa } = await import('papaparse');
      const { headers, rows } = prepareExportData();

      // Ensure rows maintain the correct column order
      const orderedRows = rows.map(row => {
        const orderedRow: Record<string, string | number> = {};
        headers.forEach(header => {
          orderedRow[header] = row[header];
        });
        return orderedRow;
      });

      const csv = Papa.unparse(orderedRows, {
        quotes: true,
        escapeFormulae: /^[\s]*[=+@\-\t\r]/,
        header: true,
        columns: headers // Explicitly specify column order
      });

      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);

      link.setAttribute('href', url);
      link.setAttribute('download', `${activeClass.name}_${monthName.replace(' ', '_')}_Attendance.csv`);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      setExportSuccess(true);
      setTimeout(() => {
        setExportSuccess(false);
        setShowExportMenu(false);
        setShowExportOptions(false);
        setPendingExportType(null);
      }, 2000);
    } catch (error) {
      console.error('Export failed:', error);
      alert('Failed to export CSV file');
    } finally {
      setExporting(false);
    }
  };

  const exportToExcel = async () => {
    setExporting(true);
    try {
      const XLSX = await import('xlsx');
      const { headers, rows } = prepareExportData();

      // Ensure rows maintain the correct column order
      const orderedRows = rows.map(row => {
        const orderedRow: Record<string, string | number> = {};
        headers.forEach(header => {
          orderedRow[header] = row[header];
        });
        return orderedRow;
      });

      const ws = XLSX.utils.json_to_sheet(orderedRows, { header: headers });
      const wb = XLSX.utils.book_new();

      // Set column widths
      const colWidths: Array<{ wch: number }> = [];
      headers.forEach(header => {
        if (header === 'Sr No') {
          colWidths.push({ wch: 8 });
        } else if (header === 'Student Name') {
          colWidths.push({ wch: 25 });
        } else if (header === 'Roll No') {
          colWidths.push({ wch: 15 });
        } else if (header === 'Attendance %') {
          colWidths.push({ wch: 13 });
        } else if (header === 'Status') {
          colWidths.push({ wch: 12 });
        } else if (header.startsWith('Total')) {
          colWidths.push({ wch: 12 });
        } else if (!isNaN(Number(header))) {
          // Day columns
          colWidths.push({ wch: 7 });
        } else {
          // Custom columns
          colWidths.push({ wch: 15 });
        }
      });

      ws['!cols'] = colWidths;

      XLSX.utils.book_append_sheet(wb, ws, 'Attendance');
      XLSX.writeFile(wb, `${activeClass.name}_${monthName.replace(' ', '_')}_Attendance.xlsx`);

      setExportSuccess(true);
      setTimeout(() => {
        setExportSuccess(false);
        setShowExportMenu(false);
        setShowExportOptions(false);
        setPendingExportType(null);
      }, 2000);
    } catch (error) {
      console.error('Export failed:', error);
      alert('Failed to export Excel file');
    } finally {
      setExporting(false);
    }
  };

  const exportToPDF = async () => {
    setExporting(true);
    try {
      const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
      const { headers, rows } = prepareExportData();

      const pdf = new jsPDF({
        orientation: pdfOrientation,
        unit: 'mm',
        format: 'a4'
      });

      const pageWidth = pdf.internal.pageSize.width;
      const pageHeight = pdf.internal.pageSize.height;

      // Title section
      pdf.setFontSize(14);
      pdf.setFont('helvetica', 'bold');
      pdf.text(`${activeClass.name}`, pageWidth / 2, 8, { align: 'center' });

      pdf.setFontSize(9);
      pdf.setFont('helvetica', 'normal');
      pdf.text(`Attendance Sheet - ${monthName}`, pageWidth / 2, 13, { align: 'center' });

      pdf.setFontSize(7);
      pdf.text(`Class ID: ${activeClass.id}  |  Students: ${activeClass.students.length}  |  Generated: ${new Date().toLocaleDateString()}`, pageWidth / 2, 17, { align: 'center' });

      const tableData = rows.map(row => headers.map(header => {
        const value = row[header];
        return value !== undefined && value !== null ? String(value) : '';
      }));

      autoTable(pdf, {
        head: [headers],
        body: tableData,
        startY: 20,
        theme: 'grid',
        styles: {
          fontSize: 6,
          cellPadding: 1,
          overflow: 'linebreak',
          valign: 'middle',
          halign: 'center',
          lineColor: [200, 200, 200],
          lineWidth: 0.1,
        },
        headStyles: {
          fillColor: [16, 185, 129],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: 6,
          halign: 'center',
          cellPadding: 1.5,
        },
        columnStyles: {
          0: { cellWidth: 8, halign: 'center' },  // Sr No
          1: { halign: 'left', minCellWidth: 20 },  // Student Name
        },
        alternateRowStyles: {
          fillColor: [248, 250, 252],
        },
        margin: { top: 20, right: 5, bottom: 10, left: 5 },
        tableWidth: 'auto',
        horizontalPageBreak: true,
        showHead: 'everyPage',
        didParseCell: function (data: unknown) {
          const parsed = data as {
            section: string;
            column: { index: number };
            cell: { raw: unknown; styles: Record<string, unknown> };
          };
          if (parsed.section === 'body') {
            const header = headers[parsed.column.index];
            const cellValue = parsed.cell.raw;

            // Color day columns
            const isDayColumn = !isNaN(Number(header));
            if (isDayColumn) {
              const status = String(cellValue ?? '').charAt(0);

              if (status === 'P') {
                parsed.cell.styles.fillColor = [209, 250, 229];
                parsed.cell.styles.textColor = [6, 95, 70];
                parsed.cell.styles.fontStyle = 'bold';
              } else if (status === 'A') {
                parsed.cell.styles.fillColor = [254, 226, 226];
                parsed.cell.styles.textColor = [153, 27, 27];
                parsed.cell.styles.fontStyle = 'bold';
              } else if (status === 'L') {
                parsed.cell.styles.fillColor = [254, 243, 199];
                parsed.cell.styles.textColor = [146, 64, 14];
                parsed.cell.styles.fontStyle = 'bold';
              }
            }
            // Color status column
            else if (header === 'Status') {
              if (cellValue === 'Excellent') {
                parsed.cell.styles.textColor = [6, 95, 70];
                parsed.cell.styles.fontStyle = 'bold';
              } else if (cellValue === 'Good') {
                parsed.cell.styles.textColor = [30, 64, 175];
                parsed.cell.styles.fontStyle = 'bold';
              } else if (cellValue === 'Moderate') {
                parsed.cell.styles.textColor = [146, 64, 14];
                parsed.cell.styles.fontStyle = 'bold';
              } else if (cellValue === 'At Risk') {
                parsed.cell.styles.textColor = [153, 27, 27];
                parsed.cell.styles.fontStyle = 'bold';
              }
            }
            // Left-align name column
            else if (header === 'Student Name') {
              parsed.cell.styles.halign = 'left';
            }
          }
        },
        didDrawPage: function (data: unknown) {
          const pageData = data as { pageNumber: number };
          // Header on continuation pages
          if (pageData.pageNumber > 1) {
            pdf.setFontSize(11);
            pdf.setFont('helvetica', 'bold');
            pdf.text(`${activeClass.name} - Continued`, pageWidth / 2, 8, { align: 'center' });
          }

          // Page numbers
          pdf.setFontSize(7);
          pdf.setTextColor(100);
          pdf.text(
            `Page ${pageData.pageNumber}`,
            pageWidth / 2,
            pageHeight - 5,
            { align: 'center' }
          );
        }
      });

      pdf.save(`${activeClass.name}_${monthName.replace(' ', '_')}_Attendance.pdf`);

      setExportSuccess(true);
      setTimeout(() => {
        setExportSuccess(false);
        setShowExportMenu(false);
        setShowPdfPreview(false);
      }, 2000);
    } catch (error) {
      console.error('Export failed:', error);
      alert('Failed to export PDF');
    } finally {
      setExporting(false);
    }
  };

  const handleExportWithOptions = () => {
    if (pendingExportType === 'csv') {
      exportToCSV();
    } else if (pendingExportType === 'excel') {
      exportToExcel();
    }
  };

  const compareRollNo = (a: Student, b: Student) => {
    const ra = String(a?.rollNo ?? '').trim();
    const rb = String(b?.rollNo ?? '').trim();

    if (!ra && !rb) return String(a?.name ?? '').localeCompare(String(b?.name ?? ''), undefined, { numeric: true, sensitivity: 'base' });
    if (!ra) return 1; // empty last
    if (!rb) return -1;

    const na = /^[0-9]+$/.test(ra) ? parseInt(ra, 10) : NaN;
    const nb = /^[0-9]+$/.test(rb) ? parseInt(rb, 10) : NaN;

    const aIsNum = Number.isFinite(na);
    const bIsNum = Number.isFinite(nb);

    if (aIsNum && bIsNum) return na - nb;
    if (aIsNum) return -1;
    if (bIsNum) return 1;

    return ra.localeCompare(rb, undefined, { numeric: true, sensitivity: 'base' });
  };

  const compareImportOrder = (a: Student, b: Student) => {
    const aOrder = Number(a.__importOrder);
    const bOrder = Number(b.__importOrder);
    const aValid = Number.isFinite(aOrder);
    const bValid = Number.isFinite(bOrder);

    if (aValid && bValid) {
      return aOrder - bOrder;
    }
    if (aValid) return -1;
    if (bValid) return 1;
    return 0;
  };

  const getSortedStudents = (students: Student[]): Student[] => {
    const copy = students.slice();
    if (sortingMode === 'file_order') {
      return copy.sort(compareImportOrder);
    }
    copy.sort(compareRollNo);
    if (sortingMode === 'descending') {
      copy.reverse();
    }
    return copy;
  };

  const handleSortingModeChange = async (newMode: SortingMode) => {
    if (saving || newMode === sortingMode) return;
    const updatedClass: Class = { ...activeClass, sorting_mode: newMode };
    onUpdateClassData(updatedClass);
    // Share the classroom save queue, timeout and visible retry/error state.
    await onPersistClass(updatedClass);
  };

  // Filter students based on search query
  const filteredStudents = getSortedStudents(searchQuery.trim()
    ? activeClass.students.filter(student =>
      student.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      student.rollNo.toLowerCase().includes(searchQuery.toLowerCase())
    )
    : activeClass.students
  );


  React.useEffect(() => {
    const handleQRScan = async (event: CustomEvent) => {
      const { classId: scannedClassId } = event.detail;
      
      // Only refresh if it's for this class
      if (String(scannedClassId) !== String(activeClass.id)) {
        return;
      }
      
      
      // Fetch updated class data
      const updatedClass = await fetchClassData(activeClass.id);
      if (updatedClass) {
        onUpdateClassData(updatedClass);
      }
    };
    
    const handleSessionCompleted = async (event: CustomEvent) => {
      const { classId: completedClassId } = event.detail;
      
      // Only refresh if it's for this class
      if (String(completedClassId) !== String(activeClass.id)) {
        return;
      }
      
      
      // Fetch updated class data
      const updatedClass = await fetchClassData(activeClass.id);
      if (updatedClass) {
        onUpdateClassData(updatedClass);
      }
    };
    
    // Listen for QR scan events
    window.addEventListener('qr-student-scanned', handleQRScan as unknown as EventListener);
    window.addEventListener('qr-session-completed', handleSessionCompleted as unknown as EventListener);
    
    
    return () => {
      window.removeEventListener('qr-student-scanned', handleQRScan as unknown as EventListener);
      window.removeEventListener('qr-session-completed', handleSessionCompleted as unknown as EventListener);
    };
  }, [activeClass.id, onUpdateClassData]);

  const visibleDays = Array.from({ length: viewAllDays ? daysInMonth : Math.min(7, daysInMonth - weekStart + 1) }, (_, index) => viewAllDays ? index + 1 : weekStart + index);
  const presentTotal = (student: Student) => {
    let present = 0, total = 0;
    for (let day = 1; day <= daysInMonth; day++) {
      const entry = student.attendance[`${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`];
      if (!entry) continue;
      const sessions = typeof entry === 'object' && entry.sessions ? entry.sessions : [{ status: typeof entry === 'string' ? entry : entry.status, count: typeof entry === 'object' ? entry.count || 1 : 1 }];
      sessions.forEach(item => { const count = 'count' in item && typeof item.count === 'number' ? item.count : 1; if (item.status) total += count; if (item.status === 'P' || item.status === 'L') present += count; });
    }
    return `${present} / ${total}`;
  };
  return (
    <>
      <div className="classroom-sheet-title"><div><h1>Attendance Sheet</h1><p>Mark and manage attendance for your class.</p></div><div className="classroom-save-state" role="status">{saving ? 'Saving changes…' : saveError ? 'Changes not saved' : <><ShieldCheck size={15}/>All changes saved</>}</div></div>
      {/* Header Section */}
      <div className="classroom-sheet-heading mb-4 sm:mb-6">
      <span className="sr-only" role="status">{exportSuccess ? 'Export downloaded successfully.' : ''}</span>
        <div className="bg-white rounded-xl sm:rounded-2xl shadow-md border border-emerald-200 p-3 sm:p-4 lg:p-6">
          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3 sm:gap-4">
            {/* Left: Class name and info */}
            <div className="flex-1 min-w-0 w-full lg:w-auto">
              {isEditingClassName ? (
                <div className="w-full">
                  <input
                    type="text"
                    value={editedClassName}
                    onChange={(e) => setEditedClassName(e.target.value)}
                    className="w-full text-xl sm:text-2xl font-bold text-emerald-900 bg-white border-2 border-emerald-500 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-emerald-500 mb-2"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleClassNameSave();
                      if (e.key === 'Escape') handleClassNameCancel();
                    }}
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={handleClassNameSave}
                      className="flex-1 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer"
                    >
                      Save
                    </button>
                    <button
                      onClick={handleClassNameCancel}
                      className="flex-1 px-4 py-2 bg-gray-200 hover:bg-gray-300 text-gray-700 text-sm font-medium rounded-lg transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <div className="classroom-class-select" ref={classMenuRef}>
                      <div className="classroom-class-dropdown">
                        <button
                          type="button"
                          className="classroom-class-trigger"
                          aria-label="Select class"
                          aria-haspopup="listbox"
                          aria-expanded={classMenuOpen}
                          onClick={() => setClassMenuOpen((open) => !open)}
                        >
                          <span className="classroom-class-trigger-label">{activeClass.name}</span>
                          <ChevronDown
                            size={14}
                            className={`classroom-class-trigger-caret${classMenuOpen ? ' is-open' : ''}`}
                            aria-hidden="true"
                          />
                        </button>
                        {classMenuOpen && (
                          <div className="classroom-class-popover" role="listbox" aria-label="Select class">
                            {classOptions.map((row) => {
                              const selected = row.id === activeClass.id;
                              return (
                                <button
                                  key={row.id}
                                  type="button"
                                  role="option"
                                  aria-selected={selected}
                                  className={`classroom-class-option${selected ? ' is-selected' : ''}`}
                                  onClick={() => {
                                    setClassMenuOpen(false);
                                    if (row.id !== activeClass.id) onClassSelect(row.id);
                                  }}
                                >
                                  <span className="classroom-class-option-name">{row.name}</span>
                                  <span className="classroom-class-option-meta">
                                    {row.students.length} students
                                    {selected && <Check size={14} aria-hidden="true" />}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                      <small>{activeClass.students.length} students</small>
                    </div>
                    {canManageClass && (<button
                      onClick={() => setIsEditingClassName(true)}
                      className="p-1.5 sm:p-2 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer group flex-shrink-0"
                      title="Edit class name"
                    >
                      <Edit2 className="w-4 h-4 sm:w-5 sm:h-5 text-slate-400 group-hover:text-emerald-600" />
                    </button>)}
                  </div>
                  <div className="flex items-center gap-2">
                    {/* Students pill */}
                    <div className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 sm:py-1.5 bg-gradient-to-r from-emerald-50 to-emerald-100 border border-emerald-200 rounded-full shadow-sm">
                      <Users className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-600" />
                      <span className="text-xs font-semibold text-emerald-900">{activeClass.students.length}</span>
                    </div>

                    {/* Class ID pill - Click to Copy */}
                    {activeClass.enrollment_mode === 'enrollment_via_id' && (
                      <button
                        onClick={handleCopyClassId}
                        className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 sm:py-1.5 bg-gradient-to-r from-slate-50 to-slate-100 border border-slate-200 rounded-full shadow-sm hover:bg-slate-100 hover:border-slate-300 active:scale-95 transition-all cursor-pointer group"
                        title="Click to copy ID"
                      >
                        <span className="text-xs font-mono font-semibold text-slate-700">ID: {activeClass.id}</span>
                        {copiedClassId ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <svg className="w-3 h-3 text-slate-400 group-hover:text-slate-600 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                          </svg>
                        )}
                      </button>
                    )}

                    {/* Month pill - hidden on mobile, shown on desktop */}
                    <div className="hidden sm:inline-flex items-center px-3 py-1.5 bg-gradient-to-r from-teal-50 to-cyan-50 border border-teal-200 rounded-full shadow-sm">
                      <span className="text-xs font-semibold text-teal-700">{monthName}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="classroom-period-select">{periodSelector}</div>
            {/* Right: Action buttons */}
            <div className="flex flex-wrap items-center justify-start lg:justify-end gap-2 w-full lg:w-auto">
              {activeClass.enrollment_mode === 'enrollment_via_id' && (
                <button
                  onClick={onOpenQRAttendance}
                  disabled={saving}
                  className="flex items-center gap-1.5 px-3 py-2 text-sm bg-gradient-to-r from-teal-600 to-cyan-600 hover:shadow-lg transition-all text-white font-medium rounded-lg cursor-pointer whitespace-nowrap"
                >
                  <QrCode className="w-4 h-4" />
                  <span className="hidden sm:inline">Start QR</span>
                  <span className="sm:hidden">QR</span>
                </button>
              )}
              {canEditRoster && <button type="button" className="classroom-action" disabled={saving} onClick={() => setShowRosterImport(true)}><Upload size={15}/>Import</button>}
              {saveError && <button type="button" className="classroom-action" disabled={saving} onClick={() => void onSave()}>Retry saving</button>}
              <div className="relative">
                <button
                  onClick={() => setShowExportMenu(!showExportMenu)}
                  title={exportsAllowed ? 'Export attendance' : 'Exports are disabled by your institution'}
                  disabled={!exportsAllowed || activeClass.students.length === 0}
                  className="flex items-center gap-1.5 px-3 py-2 text-sm bg-gradient-to-r from-teal-600 to-emerald-600 text-white font-medium rounded-lg hover:shadow-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  <span className="hidden sm:inline">Export</span>
                  <span className="sm:hidden">Export</span>
                </button>

                {/* Export Format Selection Modal */}
                {showExportMenu && (
                  <ModalLayer onClose={() => setShowExportMenu(false)} label="Export attendance">
                  <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
                    <div className="lernova-modal-surface bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-y-auto">
                      {/* Header */}
                      <div className="bg-gradient-to-r from-teal-600 to-cyan-600 px-6 py-5 flex items-center justify-between">
                        <div>
                          <h3 className="text-xl font-bold text-white">Export Attendance</h3>
                          <p className="text-white/90 text-sm mt-1">Choose your format</p>
                        </div>
                        <button aria-label="Close export dialog"
                          onClick={() => setShowExportMenu(false)}
                          className="p-2 hover:bg-teal-700 rounded-lg transition-colors cursor-pointer"
                        >
                          <X className="w-5 h-5 text-white" />
                        </button>
                      </div>

                      {/* Content */}
                      <div className="p-6">
                        <div className="space-y-3">
                          {/* CSV Option */}
                          <button
                            onClick={() => {
                              setPendingExportType('csv');
                              setShowExportMenu(false);
                              setShowExportOptions(true);
                            }}
                            className="w-full flex items-center gap-4 p-4 rounded-xl border-2 border-slate-200 hover:border-teal-500 hover:bg-teal-50 transition-all cursor-pointer group"
                          >
                            <div className="w-12 h-12 bg-emerald-100 rounded-xl flex items-center justify-center flex-shrink-0 group-hover:bg-emerald-200 transition-colors">
                              <FileText className="w-6 h-6 text-emerald-700" />
                            </div>
                            <div className="text-left flex-1">
                              <p className="font-semibold text-slate-900 text-base">CSV Format</p>
                              <p className="text-xs text-slate-600 mt-0.5">Compatible with Excel, Google Sheets</p>
                            </div>
                          </button>

                          {/* Excel Option */}
                          <button
                            onClick={() => {
                              setPendingExportType('excel');
                              setShowExportMenu(false);
                              setShowExportOptions(true);
                            }}
                            className="w-full flex items-center gap-4 p-4 rounded-xl border-2 border-slate-200 hover:border-green-500 hover:bg-green-50 transition-all cursor-pointer group"
                          >
                            <div className="w-12 h-12 bg-green-100 rounded-xl flex items-center justify-center flex-shrink-0 group-hover:bg-green-200 transition-colors">
                              <FileSpreadsheet className="w-6 h-6 text-green-700" />
                            </div>
                            <div className="text-left flex-1">
                              <p className="font-semibold text-slate-900 text-base">Excel Format</p>
                              <p className="text-xs text-slate-600 mt-0.5">Native .xlsx file with formatting</p>
                            </div>
                          </button>

                          {/* PDF Option */}
                          <button
                            onClick={() => {
                              setShowExportMenu(false);
                              setShowPdfPreview(true);
                            }}
                            className="w-full flex items-center gap-4 p-4 rounded-xl border-2 border-slate-200 hover:border-red-500 hover:bg-red-50 transition-all cursor-pointer group"
                          >
                            <div className="w-12 h-12 bg-red-100 rounded-xl flex items-center justify-center flex-shrink-0 group-hover:bg-red-200 transition-colors">
                              <FileText className="w-6 h-6 text-red-700" />
                            </div>
                            <div className="text-left flex-1">
                              <p className="font-semibold text-slate-900 text-base">PDF Format</p>
                              <p className="text-xs text-slate-600 mt-0.5">Configure & preview layout</p>
                            </div>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                  </ModalLayer>
                )}
              </div>

              {canManageClass && (<button
                onClick={onOpenSettings}
                className="flex items-center gap-1.5 px-3 py-2 text-sm bg-white border-2 border-emerald-300 text-emerald-700 font-medium rounded-lg hover:bg-emerald-50 transition-all cursor-pointer whitespace-nowrap"
              >
                <Settings className="w-4 h-4" />
                <span className="hidden sm:inline">Sheet Settings</span>
                <span className="sm:hidden">Settings</span>
              </button>)}
            </div>
          </div>
        </div>
      </div>

      {/* Search Bar */}
      {activeClass.students.length > 0 && (
        <div className="classroom-student-search mb-4">
          <div className="bg-white rounded-xl sm:rounded-2xl shadow-md border border-emerald-200 p-3 sm:p-4">
            <div className="flex flex-col md:flex-row gap-3 sm:gap-4 items-stretch md:items-center max-w-4xl mx-auto">
              <div className="relative w-full order-1 md:order-1">
                <div className="relative group ">
                  <Search className="absolute left-3 sm:left-4 top-1/2 -translate-y-1/2 w-4 h-4 sm:w-5 sm:h-5 text-slate-400 group-focus-within:text-emerald-500 transition-colors duration-200 pointer-events-none z-10" />

                  <input
                    type="text"
                    placeholder="Search students by name or roll number..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-10 sm:pl-12 pr-10 sm:pr-12 py-2.5 sm:py-3 border-2 border-slate-200 rounded-xl sm:rounded-2xl focus:ring-4 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all duration-300 hover:border-slate-300 hover:shadow-sm bg-white text-sm sm:text-base placeholder-slate-500 font-medium text-slate-900 focus:outline-none"
                  />

                  {searchQuery && (
                    <>
                      {/* Results count badge */}
                      <div className="absolute right-12 sm:right-14 top-1/2 -translate-y-1/2 bg-emerald-100 text-emerald-700 text-xs font-semibold px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full shadow-sm border border-emerald-200">
                        {filteredStudents.length}
                      </div>

                      {/* Clear button */}
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="group/clear absolute right-2 sm:right-3 top-1/2 -translate-y-1/2 p-1.5 hover:bg-emerald-100 hover:border-emerald-300 transition-all duration-200 rounded-lg sm:rounded-xl shadow-sm border border-slate-200 hover:shadow-md active:scale-95 z-20"
                        aria-label="Clear search"
                      >
                        <svg className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-500 group-hover/clear:text-emerald-600 transition-colors"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                          strokeWidth={2.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </>
                  )}

                  {/* Bottom accent glow on focus */}
                  <div className="absolute -bottom-1 left-3 sm:left-4 right-3 sm:right-4 h-1 bg-gradient-to-r from-emerald-400/0 via-emerald-500/50 to-emerald-400/0 rounded-full scale-x-0 group-focus-within:scale-x-100 transition-transform duration-500 origin-center opacity-0 group-focus-within:opacity-100" />
                </div>
              </div>

              <div className="w-full md:w-auto md:min-w-[210px] md:max-w-[250px] order-2 md:order-2 md:ml-auto">
                <div className="flex items-center gap-2 rounded-xl border-2 border-slate-200 bg-slate-50 p-1.5">
                  <ArrowUpDown className="w-4 h-4 text-slate-500 ml-1 shrink-0 pointer-events-none" />
                  <select
                    value={sortingMode}
                    disabled={saving}
                    onChange={(e) => handleSortingModeChange(e.target.value as SortingMode)}
                    aria-label="Sort students"
                    className="w-full min-w-0 px-2 py-2 bg-transparent text-sm sm:text-base font-medium text-slate-900 focus:outline-none cursor-pointer"
                  >
                    {activeClass.enrollment_mode === 'import_data' && (
                      <option value="file_order">File Order</option>
                    )}
                    <option value="ascending">Ascending</option>
                    <option value="descending">Descending</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Search info */}
            {searchQuery && (
              <div className="mt-3 flex items-center justify-between text-xs sm:text-sm text-slate-600">
                <span>
                  {filteredStudents.length === 0
                    ? 'No students found'
                    : `Showing ${filteredStudents.length} of ${activeClass.students.length} students`
                  }
                </span>
                {filteredStudents.length > 0 && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="text-emerald-600 hover:text-emerald-700 font-medium"
                  >
                    Clear search
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="classroom-view-controls"><div><button className={showStudentDetails?'selected':''} onClick={()=>setShowStudentDetails(!showStudentDetails)}>{showStudentDetails?'Hide details':'Student details'}</button><button className={!viewAllDays ? 'selected' : ''} onClick={()=>setViewAllDays(false)}>Week</button><button className={viewAllDays ? 'selected' : ''} onClick={()=>setViewAllDays(true)}>Month</button></div>{!viewAllDays&&<div><button aria-label="Previous week" disabled={weekStart===1} onClick={()=>setWeekStart(Math.max(1,weekStart-7))}><ChevronLeft size={14}/></button><span>{weekStart}–{Math.min(weekStart+6,daysInMonth)} {new Date(currentYear,currentMonth).toLocaleDateString('en-US',{month:'short'})}</span><button aria-label="Next week" disabled={weekStart+6>=daysInMonth} onClick={()=>setWeekStart(Math.min(daysInMonth-6,weekStart+7))}><ChevronRight size={14}/></button></div>}</div>
      {/* Attendance Table */}
      <div className={`classroom-attendance-table ${showStudentDetails?'show-details':''} bg-white rounded-2xl shadow-md border border-emerald-200 overflow-hidden`}>
        <div className="max-h-[62vh] overflow-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-gradient-to-r from-emerald-50 to-teal-50 border-b border-emerald-200">
                <th className="px-2 py-2 sm:px-4 sm:py-3 lg:px-6 lg:py-4 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider" style={{ minWidth: '80px' }}>Sr No.</th>
                <th className="px-2 py-2 sm:px-4 sm:py-3 lg:px-6 lg:py-4 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider" style={{ minWidth: '250px' }}>Student Name</th>
                <th className="classroom-detail-column px-2 py-2 sm:px-4 sm:py-3 lg:px-6 lg:py-4 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider" style={{ minWidth: '120px' }}>Roll No</th>

                {activeClass.customColumns.map((column) => (
                  <th
                    key={column.id}
                    className="px-2 py-2 sm:px-4 sm:py-3 lg:px-6 lg:py-4 text-left text-xs font-semibold text-slate-700 uppercase tracking-wider group relative" style={{ minWidth: '150px' }}>
                    <div className="flex items-center justify-between">
                      <span>{column.label}</span>
                      {canManageClass && (<button aria-label="Close export dialog"
                        onClick={() => onDeleteColumn(column.id)}
                        className="opacity-0 group-hover:opacity-100 ml-2 p-1 hover:bg-rose-100 rounded transition-all cursor-pointer"
                      >
                        <X className="w-3 h-3 text-rose-500" />
                      </button>)}
                    </div>
                  </th>
                ))}

                {canManageClass && (<th className="px-2 py-2 sm:px-3 sm:py-3 lg:px-4 lg:py-4 text-center">
                  {canManageClass && (<button
                    onClick={onAddColumn}
                    className="p-1.5 hover:bg-emerald-100 rounded-lg transition-colors group cursor-pointer"
                    title="Add custom column"
                  >
                    <Plus className="w-4 h-4 text-slate-400 group-hover:text-emerald-600" />
                  </button>)}
                </th>)}

                {visibleDays.map(day => (
                  <th key={day} data-today={day===today.getDate()&&currentMonth===today.getMonth()&&currentYear===today.getFullYear()} className="classroom-day-heading"><button className="classroom-day-open" disabled={saving} title={saving?'Wait for changes to save':'Manage this day’s sessions'} aria-label={`Open sessions for ${day} ${monthName}`} onClick={()=>setDaySessionsDate(`${currentYear}-${String(currentMonth+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`)}><strong>{day}</strong><small>{new Date(currentYear,currentMonth,day).toLocaleDateString('en-US',{weekday:'short'})}</small></button></th>
                ))}

                <th className="classroom-summary-heading">Present<br/>/ Total</th><th className="px-6 py-4 text-center text-xs font-semibold text-slate-700 uppercase tracking-wider w-24">Attendance<br/>Rate</th>
                <th className="classroom-detail-column px-6 py-4 text-center text-xs font-semibold text-slate-700 uppercase tracking-wider w-28">Performance</th>
                {canEditRoster && <th className="px-2 py-2 sm:px-3 sm:py-3 lg:px-4 lg:py-4 w-12 sm:w-14 lg:w-16"></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-emerald-100">
              {filteredStudents.map((student, index) => {
                const attendance = calculateAttendance(student, daysInMonth, currentMonth, currentYear);
                const risk = getRiskLevel(attendance);

                return (
                  <tr key={student.id} className="hover:bg-emerald-50/50 transition-colors group">
                    <td className="px-2 py-2 sm:px-4 sm:py-3 lg:px-6 lg:py-4" style={{ minWidth: '60px' }}>

                      <span className="text-sm font-medium text-slate-600">{index + 1}</span>
                    </td>
                    <td className="px-2 py-2 sm:px-4 sm:py-3 lg:px-6 lg:py-4" style={{ minWidth: '180px' }}>
                      {canEditRoster ? <StudentNameInput name={student.name} onCommit={name => onUpdateStudent(student.id, 'name', name)} /> : <span>{student.name}</span>}
                    </td>
                    <td className="classroom-detail-column px-2 py-2 sm:px-4 sm:py-3 lg:px-6 lg:py-4" style={{ minWidth: '100px' }}>
                      <input
                        type="text"
                        readOnly={!canEditRoster}
                        value={student.rollNo}
                        onChange={(e) => onUpdateStudent(student.id, 'rollNo', e.target.value)}
                        className="w-full text-xs sm:text-sm font-medium text-black bg-transparent focus:bg-white focus:ring-2 focus:ring-emerald-500 rounded-lg px-2 py-1 border border-transparent focus:border-emerald-500 transition-all cursor-text"
                        placeholder="Optional"
                      />
                    </td>

                    {activeClass.customColumns.map((column) => (
                      <td key={column.id} className="px-2 py-2 sm:px-4 sm:py-3 lg:px-6 lg:py-4" style={{ minWidth: '120px' }}>
                        {!canEditRoster ? <span>{String(student[column.id] ?? '—')}</span> : column.type === 'select' ? (
                          <select
                            value={String(student[column.id] ?? '')}
                            onChange={(e) => onUpdateStudent(student.id, column.id, e.target.value)}
                            className="w-full text-xs sm:text-sm text-black bg-transparent focus:bg-white focus:ring-2 focus:ring-emerald-500 rounded-lg px-2 py-1 border border-transparent focus:border-emerald-500 transition-all"
                          >
                            <option value="">Select...</option>
                            {column.options?.map((opt) => (
                              <option key={opt} value={opt}>{opt}</option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type={column.type}
                            value={String(student[column.id] ?? '')}
                            onChange={(e) => onUpdateStudent(student.id, column.id, e.target.value)}
                            className="w-full text-xs sm:text-sm text-black bg-transparent focus:bg-white focus:ring-2 focus:ring-emerald-500 rounded-lg px-2 py-1 border border-transparent focus:border-emerald-500 transition-all cursor-text"
                            placeholder={`Enter ${column.label.toLowerCase()}`}
                          />
                        )}
                      </td>
                    ))}

                    {canManageClass && <td className="px-4 py-4"></td>}

                    {visibleDays.map((day) => {
                      const dayIdx = day - 1;
                      const dateKey = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                      const attendance = student.attendance[dateKey];

                      // Parse attendance data (WORKS FOR ALL MODES NOW)
                      let displayStatus: 'P' | 'A' | 'L' | undefined;
                      let count = 0;
                      let hasMultipleSessions = false;
                      let hasMixedStatuses = false;
                      const hasSessionRecord = !!attendance && typeof attendance === 'object' && 'sessions' in attendance && Array.isArray(attendance.sessions);

                      if (attendance) {
                        if (
                          typeof attendance === 'object' &&
                          'sessions' in attendance &&
                          Array.isArray(attendance.sessions)
                        ) {
                          // NEW FORMAT: sessions array
                          const sessions = attendance.sessions;
                          const markedSessions = sessions.filter((s: { status?: 'P' | 'A' | 'L' | null }) => s.status !== null);
                          count = markedSessions.length;
                          hasMultipleSessions = count > 1;

                          // Check for mixed statuses (different P/A/L in sessions)
                          if (hasMultipleSessions) {
                            const statuses = new Set(markedSessions.map((s: { status?: 'P' | 'A' | 'L' | null }) => s.status));
                            hasMixedStatuses = statuses.size > 1;
                          }

                          // Determine display status (prioritize P > L > A)
                          const hasPresent = sessions.some((s: { status?: 'P' | 'A' | 'L' | null }) => s.status === 'P');
                          const hasLate = sessions.some((s: { status?: 'P' | 'A' | 'L' | null }) => s.status === 'L');

                          if (hasPresent) displayStatus = 'P';
                          else if (hasLate) displayStatus = 'L';
                          else displayStatus = 'A';
                        } else if (typeof attendance === 'object' && 'status' in attendance) {
                          // OLD FORMAT (shouldn't appear with new code, but handle it)
                          displayStatus = attendance.status;
                          count = attendance.count || 1;
                          hasMultipleSessions = count > 1;
                        } else {
                          // SIMPLE STRING FORMAT: 'P', 'A', or 'L'
                          displayStatus = attendance as 'P' | 'A' | 'L';
                          count = 1;
                        }
                      }

                      return (
                        <td key={dayIdx} data-today={day===today.getDate()&&currentMonth===today.getMonth()&&currentYear===today.getFullYear()} className="px-2 py-1.5 sm:px-2 sm:py-2 lg:px-3 lg:py-2 text-center">
                          <button
                            onClick={() => {
                              if (saving) return;
                              if (hasSessionRecord) setDaySessionsDate(dateKey);
                              else onToggleAttendance(student.id, day);
                            }}
                            onContextMenu={(e) => handleRightClick(e, student.id, day)}
                            aria-label={`${student.name}, ${day} ${monthName}: ${displayStatus || 'No class'}. ${hasSessionRecord ? 'Open day sessions.' : 'Click to change, right-click for sessions.'}`}
                            data-attendance={displayStatus || 'none'}
                            className={`classroom-attendance-cell relative w-9 h-9 sm:w-8 sm:h-8 lg:w-9 lg:h-9 text-xs font-bold rounded-lg transition-all cursor-pointer shadow-sm ${displayStatus === 'P' ? 'bg-emerald-500 text-white hover:bg-emerald-600' :
                              displayStatus === 'A' ? 'bg-rose-500 text-white hover:bg-rose-600' :
                                displayStatus === 'L' ? 'bg-amber-500 text-white hover:bg-amber-600' :
                                  'bg-slate-100 text-slate-400 hover:bg-slate-200'
                              }`}
                          >
                            <span className="relative z-10">{displayStatus || '–'}</span>

                            {/* Count badge - shows total number of sessions */}
                            {count > 1 && (
                              <span
                                className="absolute -top-1 -right-1 w-4 h-4 bg-white text-slate-700 text-[9px] font-bold rounded-full flex items-center justify-center shadow-md border border-slate-200 z-20"
                                title={`${count} sessions`}
                              >
                                {count}
                              </span>
                            )}

                            {/* Multi-session indicator - RED STAR for mixed attendance */}
                            {hasMixedStatuses && (
                              <span
                                className="absolute -bottom-0.5 -left-0.5 text-red-600 text-xs z-20 drop-shadow-[0_0_2px_rgba(255,255,255,1)]"
                                title="Multiple sessions with different attendance"
                              >
                                ★
                              </span>
                            )}
                          </button>
                        </td>
                      );
                    })}

                    <td className="classroom-present-total">{presentTotal(student)}</td>
                    <td className="px-2 py-2 sm:px-4 sm:py-3 lg:px-6 lg:py-4 text-center">
                      <span className={`inline-block px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg text-xs sm:text-sm font-boldd ${risk.color} ${risk.bg}`}>
                        {attendance}%
                      </span>
                    </td>
                    <td className="classroom-detail-column px-2 py-2 sm:px-4 sm:py-3 lg:px-6 lg:py-4 text-center">
                      <div className="flex items-center justify-center gap-2">
                        <div className={`w-2 h-2 rounded-full ${risk.dot} shadow-sm`}></div>
                        <span className={`text-xs font-medium ${risk.color}`}>{risk.label}</span>
                      </div>
                    </td>
                    {canEditRoster && (<td className="px-2 py-2 sm:px-3 sm:py-3 lg:px-4 lg:py-4 text-center">
                      {canEditRoster && (<button
                        onClick={() => onDeleteStudent(student.id)}
                        className="opacity-0 group-hover:opacity-100 p-2 hover:bg-rose-50 rounded-lg transition-all cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4 text-rose-500" />
                      </button>)}
                    </td>)}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!filteredStudents.length&&<div className="classroom-sheet-empty"><Users size={30}/><h3>{searchQuery ? 'No matching students' : 'Your attendance sheet is ready'}</h3><p>{searchQuery ? 'Try another name or roll number.' : codeEnrollment ? (canManageClass ? 'Share your class code from Join codes. Students appear here when they enroll.' : 'Students join with Department and Batch codes. Your roster updates automatically.') : 'Add your first student or import a roster to start recording attendance.'}</p></div>}
        <div className="classroom-table-footer bg-gradient-to-r from-emerald-50 to-teal-50 px-6 py-4 border-t border-emerald-200 flex justify-between items-center">
          <div className="classroom-legend"><span><i data-attendance="P">P</i>Present</span><span><i data-attendance="A">A</i>Absent</span><span><i data-attendance="L">L</i>Late</span><span><i>–</i>No class</span></div>
          <div className="flex items-center gap-4">
            <span className="text-sm text-slate-600">
              Total: <span className="font-semibold text-slate-900">{activeClass.students.length}</span> students
            </span>
          </div>
          {canEditRoster && (
            <button
              onClick={onAddStudent}
              className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors font-medium cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              Add Student
            </button>
          )}
        </div>
      </div>

      {/* CSV/Excel Export Options Modal */}
      {showExportOptions && (
        <ModalLayer onClose={() => { setShowExportOptions(false); setPendingExportType(null); setExportOnlyClassDays(true); }} closeDisabled={exporting} label={`${pendingExportType === 'csv' ? 'CSV' : 'Excel'} export options`}>
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-3 sm:p-4">
          <div className="lernova-modal-surface bg-white rounded-xl sm:rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col">
            {/* Header */}
            <div className={`shrink-0 px-4 sm:px-6 py-3 sm:py-5 flex items-center justify-between ${pendingExportType === 'csv'
              ? 'bg-gradient-to-r from-emerald-600 to-teal-600'
              : 'bg-gradient-to-r from-green-600 to-emerald-600'
              }`}>
              <div className="flex-1 min-w-0">
                <h3 className="text-base sm:text-xl font-bold text-white truncate">
                  {pendingExportType === 'csv' ? 'CSV' : 'Excel'} Export Options
                </h3>
                <p className={`text-xs sm:text-sm mt-0.5 sm:mt-1 ${pendingExportType === 'csv' ? 'text-white/90' : 'text-white/90'
                  }`}>
                  Configure your export settings
                </p>
              </div>
              <button aria-label="Close export dialog"
                onClick={() => {
                  setShowExportOptions(false);
                  setPendingExportType(null);
                  setExportOnlyClassDays(true);
                }}
                className={`p-1.5 sm:p-2 rounded-lg transition-colors cursor-pointer flex-shrink-0 ml-2 ${pendingExportType === 'csv' ? 'hover:bg-emerald-700' : 'hover:bg-green-700'
                  }`}>
                <X className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
              </button>
            </div>

            {/* Content - Scrollable */}
            <div className="lernova-modal-content min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
              {/* Days to Export */}
              <div className="mb-4 sm:mb-6">
                <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-2 sm:mb-3">Days to Export</label>
                <div className="flex flex-col sm:flex-row gap-3 sm:gap-4">
                  <button
                    onClick={() => setExportOnlyClassDays(true)}
                    className={`flex-1 p-3 sm:p-4 rounded-xl border-2 transition-all cursor-pointer ${exportOnlyClassDays
                      ? 'border-emerald-500 bg-emerald-50'
                      : 'border-slate-200 hover:border-emerald-300'
                      }`}>
                    <div className="flex items-center gap-3">
                      <div className="text-left flex-1">
                        <p className="font-semibold text-slate-900 text-sm sm:text-base">Only Class Days</p>
                        <p className="text-xs text-slate-600 mt-0.5">Export only days with attendance marked</p>
                      </div>
                      {exportOnlyClassDays && <Check className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-600 flex-shrink-0" />}
                    </div>
                  </button>

                  <button
                    onClick={() => setExportOnlyClassDays(false)}
                    className={`flex-1 p-3 sm:p-4 rounded-xl border-2 transition-all cursor-pointer ${!exportOnlyClassDays
                      ? 'border-emerald-500 bg-emerald-50'
                      : 'border-slate-200 hover:border-emerald-300'
                      }`}>
                    <div className="flex items-center gap-3">
                      <div className="text-left flex-1">
                        <p className="font-semibold text-slate-900 text-sm sm:text-base">All Days</p>
                        <p className="text-xs text-slate-600 mt-0.5">Export all {daysInMonth} days of the month</p>
                      </div>
                      {!exportOnlyClassDays && <Check className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-600 flex-shrink-0" />}
                    </div>
                  </button>
                </div>
              </div>

              {/* Export Information */}
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 sm:p-4 mb-4 sm:mb-6">
                <h4 className="font-semibold text-blue-900 text-sm mb-2">Export Information</h4>
                <div className="text-xs text-blue-800 space-y-1">
                  <p><strong>Format:</strong> {pendingExportType === 'csv' ? '.csv (Comma Separated Values)' : '.xlsx (Microsoft Excel)'}</p>
                  <p><strong>Days:</strong> {exportOnlyClassDays ? 'Only days with attendance marked' : `All ${daysInMonth} days`}</p>
                  <p><strong>Column Order:</strong> Sr No → Name → Roll No → Custom Columns → Days → Attendance % → Status → Totals</p>
                  <p><strong>Includes:</strong> Present, Absent, Late counts and attendance percentage</p>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="shrink-0 bg-slate-50 px-4 sm:px-6 py-3 sm:py-4 border-t border-slate-200 flex flex-col-reverse sm:flex-row items-center justify-between gap-2 sm:gap-0">
              <button
                onClick={() => {
                  setShowExportOptions(false);
                  setPendingExportType(null);
                  setExportOnlyClassDays(true);
                }}
                className="w-full sm:w-auto px-4 sm:px-5 py-2 sm:py-2.5 bg-white border-2 border-slate-300 text-slate-700 font-medium rounded-xl hover:bg-slate-50 transition-all cursor-pointer text-sm sm:text-base">
                Cancel
              </button>
              <button
                onClick={handleExportWithOptions}
                disabled={exporting}
                className={`w-full sm:w-auto px-5 sm:px-6 py-2 sm:py-2.5 text-white font-medium rounded-xl hover:shadow-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2 text-sm sm:text-base ${pendingExportType === 'csv'
                  ? 'bg-gradient-to-r from-emerald-600 to-teal-600'
                  : 'bg-gradient-to-r from-green-600 to-emerald-600'
                  }`}>
                {exporting ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                    Exporting...
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    Export {pendingExportType === 'csv' ? 'CSV' : 'Excel'}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
        </ModalLayer>
      )}

      {/* PDF Preview Modal */}
      {showPdfPreview && (
        <ModalLayer onClose={() => { setShowPdfPreview(false); setPdfOrientation('landscape'); setExportOnlyClassDays(true); }} closeDisabled={exporting} label="PDF export preview">
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-3 sm:p-4">
          <div className="lernova-modal-surface bg-white rounded-xl sm:rounded-2xl shadow-2xl w-full max-w-5xl overflow-hidden flex flex-col">
            {/* Header */}
            <div className="shrink-0 bg-gradient-to-r from-red-600 to-rose-600 px-4 sm:px-6 py-3 sm:py-5 flex items-center justify-between">
              <div className="flex-1 min-w-0">
                <h3 className="text-base sm:text-xl font-bold text-white truncate">PDF Export Preview</h3>
                <p className="text-red-50 text-xs sm:text-sm mt-0.5 sm:mt-1">Configure orientation and preview layout</p>
              </div>
              <button aria-label="Close export dialog"
                onClick={() => {
                  setShowPdfPreview(false);
                  setPdfOrientation('landscape');
                  setExportOnlyClassDays(true);
                }}
                className="p-1.5 sm:p-2 hover:bg-red-700 rounded-lg transition-colors cursor-pointer flex-shrink-0 ml-2">
                <X className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
              </button>
            </div>

            {/* Content - Scrollable */}
            <div className="lernova-modal-content min-h-0 flex-1 overflow-auto p-4 sm:p-6">
              {/* Page Orientation */}
              <div className="mb-4 sm:mb-6">
                <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-2 sm:mb-3">Page Orientation</label>
                <div className="flex flex-col sm:flex-row gap-3 sm:gap-4">
                  <button
                    onClick={() => setPdfOrientation('landscape')}
                    className={`flex-1 p-3 sm:p-4 rounded-xl border-2 transition-all cursor-pointer ${pdfOrientation === 'landscape'
                      ? 'border-red-500 bg-red-50'
                      : 'border-slate-200 hover:border-red-300'
                      }`}>
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-9 sm:w-16 sm:h-12 rounded border-2 flex-shrink-0 ${
                    pdfOrientation === 'landscape' ? 'border-red-500 bg-red-100' : 'border-slate-300'
                  }"></div>
                      <div className="text-left flex-1">
                        <p className="font-semibold text-slate-900 text-sm sm:text-base">Landscape</p>
                        <p className="text-xs text-slate-600 mt-0.5">Best for many columns (297mm × 210mm)</p>
                      </div>
                      {pdfOrientation === 'landscape' && <Check className="w-4 h-4 sm:w-5 sm:h-5 text-red-600 flex-shrink-0" />}
                    </div>
                  </button>

                  <button
                    onClick={() => setPdfOrientation('portrait')}
                    className={`flex-1 p-3 sm:p-4 rounded-xl border-2 transition-all cursor-pointer ${pdfOrientation === 'portrait'
                      ? 'border-red-500 bg-red-50'
                      : 'border-slate-200 hover:border-red-300'
                      }`}>
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-12 sm:w-12 sm:h-16 rounded border-2 flex-shrink-0 ${
                    pdfOrientation === 'portrait' ? 'border-red-500 bg-red-100' : 'border-slate-300'
                  }"></div>
                      <div className="text-left flex-1">
                        <p className="font-semibold text-slate-900 text-sm sm:text-base">Portrait</p>
                        <p className="text-xs text-slate-600 mt-0.5">Best for fewer columns (210mm × 297mm)</p>
                      </div>
                      {pdfOrientation === 'portrait' && <Check className="w-4 h-4 sm:w-5 sm:h-5 text-red-600 flex-shrink-0" />}
                    </div>
                  </button>
                </div>
              </div>

              {/* Days to Export */}
              <div className="mb-4 sm:mb-6">
                <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-2 sm:mb-3">Days to Export</label>
                <div className="flex flex-col sm:flex-row gap-3 sm:gap-4">
                  <button
                    onClick={() => setExportOnlyClassDays(true)}
                    className={`flex-1 p-3 sm:p-4 rounded-xl border-2 transition-all cursor-pointer ${exportOnlyClassDays
                      ? 'border-emerald-500 bg-emerald-50'
                      : 'border-slate-200 hover:border-emerald-300'
                      }`}>
                    <div className="flex items-center gap-3">
                      <div className="text-left flex-1">
                        <p className="font-semibold text-slate-900 text-sm sm:text-base">Only Class Days</p>
                        <p className="text-xs text-slate-600 mt-0.5">Export only days with attendance marked</p>
                      </div>
                      {exportOnlyClassDays && <Check className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-600 flex-shrink-0" />}
                    </div>
                  </button>

                  <button
                    onClick={() => setExportOnlyClassDays(false)}
                    className={`flex-1 p-3 sm:p-4 rounded-xl border-2 transition-all cursor-pointer ${!exportOnlyClassDays
                      ? 'border-emerald-500 bg-emerald-50'
                      : 'border-slate-200 hover:border-emerald-300'
                      }`}>
                    <div className="flex items-center gap-3">
                      <div className="text-left flex-1">
                        <p className="font-semibold text-slate-900 text-sm sm:text-base">All Days</p>
                        <p className="text-xs text-slate-600 mt-0.5">Export all {daysInMonth} days of the month</p>
                      </div>
                      {!exportOnlyClassDays && <Check className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-600 flex-shrink-0" />}
                    </div>
                  </button>
                </div>
              </div>

              {/* Layout Preview - Hidden on mobile, shown on tablet+ */}
              <div className="hidden md:block mb-4 sm:mb-6">
                <label className="block text-sm font-semibold text-slate-700 mb-3">Layout Preview</label>
                <div className="bg-slate-100 rounded-xl p-8 flex items-center justify-center">
                  <div
                    className={`bg-white shadow-2xl rounded-lg overflow-hidden border border-slate-300 ${pdfOrientation === 'landscape' ? 'w-full max-w-4xl' : 'w-full max-w-xl'
                      }`}
                    style={{
                      aspectRatio: pdfOrientation === 'landscape' ? '1.414' : '0.707'
                    }}
                  >
                    <div className="p-4 h-full flex flex-col text-xs">
                      <div className="text-center mb-3 pb-3 border-b border-slate-200">
                        <h4 className="font-bold text-slate-900 text-sm">{activeClass.name}</h4>
                        <p className="text-xs text-slate-600">Attendance Sheet - {monthName}</p>
                        <div className="flex justify-between text-xs text-slate-500 mt-2">
                          <span>Class ID: {activeClass.id}</span>
                          <span>Students: {activeClass.students.length}</span>
                        </div>
                      </div>

                      <div className="flex-1 overflow-hidden">
                        <div className="text-xs border border-slate-300 rounded overflow-hidden">
                          <div className={`bg-emerald-600 text-white font-semibold grid gap-px ${pdfOrientation === 'landscape' ? 'grid-cols-12' : 'grid-cols-8'
                            }`}>
                            <div className="px-1 py-1 text-center">No</div>
                            <div className="px-1 py-1 col-span-2">Name</div>
                            <div className="px-1 py-1 text-center">Roll</div>
                            {activeClass.customColumns.slice(0, 1).map((col) => (
                              <div key={col.id} className="px-1 py-1 truncate">{col.label.slice(0, 8)}</div>
                            ))}
                            {pdfOrientation === 'landscape' ? (
                              <>
                                <div className="px-1 py-1 text-center">1</div>
                                <div className="px-1 py-1 text-center">2</div>
                                <div className="px-1 py-1 text-center">3</div>
                                <div className="px-1 py-1 text-center">...</div>
                                <div className="px-1 py-1 text-center">{daysInMonth}</div>
                              </>
                            ) : (
                              <>
                                <div className="px-1 py-1 text-center">1</div>
                                <div className="px-1 py-1 text-center">...</div>
                              </>
                            )}
                            <div className="px-1 py-1 text-center">%</div>
                            <div className="px-1 py-1 text-center">Status</div>
                          </div>

                          {[1, 2, 3].map((i) => (
                            <div key={i} className={`bg-white grid gap-px border-t border-slate-200 ${pdfOrientation === 'landscape' ? 'grid-cols-12' : 'grid-cols-8'
                              }`}>
                              <div className="px-1 py-1 text-center text-slate-600">{i}</div>
                              <div className="px-1 py-1 col-span-2 text-slate-800 truncate">Student {i}</div>
                              <div className="px-1 py-1 text-center text-slate-600">{i}01</div>
                              {activeClass.customColumns.slice(0, 1).map((col) => (
                                <div key={col.id} className="px-1 py-1 text-slate-600 text-center">-</div>
                              ))}
                              {pdfOrientation === 'landscape' ? (
                                <>
                                  <div className="px-1 py-1 text-center bg-emerald-100 text-emerald-700 font-bold">P</div>
                                  <div className="px-1 py-1 text-center bg-rose-100 text-rose-700 font-bold">A</div>
                                  <div className="px-1 py-1 text-center bg-amber-100 text-amber-700 font-bold">L</div>
                                  <div className="px-1 py-1 text-center text-slate-400">...</div>
                                  <div className="px-1 py-1 text-center bg-emerald-100 text-emerald-700 font-bold">P</div>
                                </>
                              ) : (
                                <>
                                  <div className="px-1 py-1 text-center bg-emerald-100 text-emerald-700 font-bold">P</div>
                                  <div className="px-1 py-1 text-center text-slate-400">...</div>
                                </>
                              )}
                              <div className="px-1 py-1 text-center text-emerald-700 font-semibold">
                                {i === 1 ? '95' : i === 2 ? '78' : '88'}
                              </div>
                              <div className="px-1 py-1 text-center text-xs">
                                {i === 1 ? 'Exc' : i === 2 ? 'Mod' : 'Good'}
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="text-center text-xs text-slate-400 mt-2">
                          Preview shows sample data - actual PDF will contain all {activeClass.students.length} students
                        </div>
                      </div>

                      <div className="text-center text-xs text-slate-400 mt-3 pt-2 border-t border-slate-200">
                        Page 1 of 1
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Export Information */}
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 sm:p-4">
                <h4 className="font-semibold text-blue-900 text-sm mb-2">Export Information</h4>
                <div className="text-xs text-blue-800 space-y-1">
                  <p><strong>Orientation:</strong> {pdfOrientation === 'landscape' ? 'Landscape (297×210mm, 7pt font)' : 'Portrait (210×297mm, 6pt font)'}</p>
                  <p><strong>Days:</strong> {exportOnlyClassDays ? 'Only days with attendance marked' : `All ${daysInMonth} days`}</p>
                  <p><strong>Features:</strong> Grid lines, centered layout, optimized spacing</p>
                  <p><strong>Included:</strong> Sr No, Name, Roll, {activeClass.customColumns.length} Custom Columns, Days, Attendance %, Status, Totals</p>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="shrink-0 bg-slate-50 px-4 sm:px-6 py-3 sm:py-4 border-t border-slate-200 flex flex-col-reverse sm:flex-row items-center justify-between gap-2 sm:gap-0">
              <button
                onClick={() => {
                  setShowPdfPreview(false);
                  setPdfOrientation('landscape');
                  setExportOnlyClassDays(true);
                }}
                className="w-full sm:w-auto px-4 sm:px-5 py-2 sm:py-2.5 bg-white border-2 border-slate-300 text-slate-700 font-medium rounded-xl hover:bg-slate-50 transition-all cursor-pointer text-sm sm:text-base">
                Cancel
              </button>
              <button
                onClick={exportToPDF}
                disabled={exporting}
                className="w-full sm:w-auto px-5 sm:px-6 py-2 sm:py-2.5 bg-gradient-to-r from-red-600 to-rose-600 text-white font-medium rounded-xl hover:shadow-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2 text-sm sm:text-base">
                {exporting ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                    Generating PDF...
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    Export PDF ({pdfOrientation === 'landscape' ? 'Landscape' : 'Portrait'})
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
        </ModalLayer>
      )}

      {/* Multi-Session Modal */}
      {showMultiSessionModal && (
        <MultiSessionModal
          isOpen={showMultiSessionModal}
          onClose={handleCloseMultiSession}
          studentName={multiSessionStudentName}
          date={multiSessionDate}
          currentSessions={multiSessionCurrentData}
          onSave={handleSaveMultiSession}
        />
      )}
      {daySessionsDate&&<DaySessionsDrawer key={daySessionsDate} activeClass={activeClass} date={daySessionsDate} onClose={()=>setDaySessionsDate('')} onUpdate={onUpdateClassData}/>}
      {showRosterImport&&canEditRoster&&<RosterImport activeClass={activeClass} onClose={()=>setShowRosterImport(false)} onSave={onPersistClass} onUpdate={onUpdateClassData}/>}
    </>
  );
};
