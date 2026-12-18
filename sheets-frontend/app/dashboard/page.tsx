'use client';
import { apiFetch, authorizationHeaders, currentAccessToken, API_URL } from '@/lib/api-client';




import React, { Suspense, useState, useEffect, useCallback, useRef, useSyncExternalStore } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import '../components/workspace/classroom.css';
import { useAuth, dashboardPath, authRequest } from '@/lib/auth-context-email';
import { classService } from '@/lib/classService';
import { courseClassOptions, structureFor } from '@/lib/institution-structure';
import type { WorkspaceData } from '@/types/workspace';
import { Menu, Bell, ChevronRight } from 'lucide-react';
import { Sidebar } from '../components/dashboard/Sidebar';
import { EmptyState } from '../components/dashboard/EmptyState';
import { AttendanceSheet } from '../components/dashboard/AttendanceSheet';
import { AllClassesView } from '../components/dashboard/AllClassesView';
import { ClassThresholdSettings } from '../components/dashboard/ClassThresholdSettings';
import { SettingsModal } from '../components/dashboard/SettingsModal';
import { ChangePasswordModal } from '../components/dashboard/ChangePasswordModal';
import { AddColumnModal } from '../components/dashboard/AddColumnModal';
import { DeleteClassModal } from '../components/dashboard/DeleteClassModal';
import { ImportDataState } from '../components/dashboard/ImportDataState';
import ModalLayer from '../components/ModalLayer';
import { MonthYearSelector } from '../components/dashboard/MonthYearSelector';
import { AttendanceThresholds, Student, CustomColumn, Class } from '@/types';
import { QRAttendanceModal } from '../components/QRAttendanceModal';
import { TeacherDeviceRequestsModal } from '../components/TeacherDeviceRequestsModal';

const subscribeViewport = (callback: () => void) => { window.addEventListener('resize',callback); return () => window.removeEventListener('resize',callback); };
export default function DashboardPage() {
  const { user } = useAuth();
  return <Suspense fallback={<div role="status" className="p-8 text-slate-600">Loading classroom…</div>}><TeacherClassroom key={user?.id || 'signed-out'} /></Suspense>;
}
function TeacherClassroom() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const routeQuery = searchParams.toString();
  const { user, logout, isAuthenticated, loading } = useAuth();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen,setMobileMenuOpen]=useState(false);
  const smallViewport=useSyncExternalStore(subscribeViewport,()=>window.innerWidth<1024,()=>false);
  const [classes, setClasses] = useState<Class[]>([]);
  const [classesLoaded, setClassesLoaded] = useState(false);
  const [activeClassId, setActiveClassId] = useState<number | null>(null);
  const [showAllClasses, setShowAllClasses] = useState(false);
  const [showImportState, setShowImportState] = useState(false);
  const [initialIntent, setInitialIntent] = useState('');
  const [exportsAllowed, setExportsAllowed] = useState(!user?.institution_id);
  const [workspaceContext, setWorkspaceContext] = useState<WorkspaceData | null>(null);
  const [workspaceContextLoading, setWorkspaceContextLoading] = useState(true);
  const [workspaceContextError, setWorkspaceContextError] = useState('');
  const [creatingClass, setCreatingClass] = useState(false);
  const workspaceRequest = useRef(0);
  const createPending = useRef(false);
  const [currentMonth, setCurrentMonth] = useState(new Date().getMonth());
  const [currentYear, setCurrentYear] = useState(new Date().getFullYear());
  const [rangeStartMonth, setRangeStartMonth] = useState(new Date().getMonth());
  const [rangeStartYear, setRangeStartYear] = useState(new Date().getFullYear());
  const [rangeEndMonth, setRangeEndMonth] = useState(new Date().getMonth());
  const [rangeEndYear, setRangeEndYear] = useState(new Date().getFullYear());
  const [syncing, setSyncing] = useState(true);
  const [syncError, setSyncError] = useState('');
  const saveQueue = useRef(new Map<number, Promise<boolean>>());
  const appliedRoute = useRef<string | null>(null);
  const pendingRoute = useRef<string | null>(null);
  const deletionPending = useRef(false);
  const [showAddStudentModal, setShowAddStudentModal] = useState(false);
  const [studentClassId, setStudentClassId] = useState<number | null>(null);
  const [studentDraft, setStudentDraft] = useState({ name: '', rollNo: '', email: '' });
  const [studentError, setStudentError] = useState('');
  const [studentSaving, setStudentSaving] = useState(false);
  const [showQRModal, setShowQRModal] = useState(false);
  const [showDeviceRequestsModal, setShowDeviceRequestsModal] = useState(false);
  const [pendingDeviceRequests, setPendingDeviceRequests] = useState(0);
  const [newColumnRequiredOnEnrollment, setNewColumnRequiredOnEnrollment] = useState(false);
  const getTodayDate = () => {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };
  const [defaultThresholds] = useState<AttendanceThresholds>(() => {
    const fallback = { excellent: 95, good: 90, moderate: 85, atRisk: 85 };
    if (typeof window === 'undefined' || !user) return fallback;
    try { const saved = localStorage.getItem(`default_thresholds_${user.id}`); return saved ? { ...fallback, ...JSON.parse(saved) } : fallback; } catch { return fallback; }
  });

  const replaceClassUrl = useCallback((classId: number | null) => {
    const query = new URLSearchParams(window.location.search);
    query.delete('intent');
    if (classId === null) query.delete('class');
    else query.set('class', String(classId));
    const nextQuery = query.toString();
    if (nextQuery === window.location.search.slice(1)) return;
    pendingRoute.current = nextQuery;
    router.replace(`/dashboard${nextQuery ? `?${nextQuery}` : ''}`, { scroll: false });
  }, [router]);

  const fetchPendingDeviceCount = useCallback(async () => {
    try {
      const data = await authRequest<{ devices?: Array<{ status?: string }> }>('/enterprise/workspace');
      return (data.devices ?? []).filter(request => request.status === 'pending').length;
    } catch (error) {
      console.error('Error loading device request count:', error);
    }
  }, []);
  
  const loadPendingDeviceRequests = useCallback(async () => {
    const count = await fetchPendingDeviceCount();
    if (count !== undefined) setPendingDeviceRequests(count);
  }, [fetchPendingDeviceCount]);

  const [showAddColumnModal, setShowAddColumnModal] = useState(false);
  const [showDeleteClassModal, setShowDeleteClassModal] = useState(false);
  const [showThresholdSettings, setShowThresholdSettings] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showChangePasswordModal, setShowChangePasswordModal] = useState(false);
  const [settingsClassId, setSettingsClassId] = useState<number | null>(null);
  const [classToDelete, setClassToDelete] = useState<Class | null>(null);
  const [newColumnLabel, setNewColumnLabel] = useState('');
  const [newColumnType, setNewColumnType] = useState<'text' | 'number' | 'select'>('text');
  
  // Add this helper function in page.tsx
  const refreshClassData = useCallback(async (classId: number) => {
    try {
      const token = currentAccessToken();
      if (!token) return;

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
        const normalizedClass: Class = {
          ...data.class,
          sorting_mode:
            data.class?.sorting_mode ??
            (data.class?.enrollment_mode === 'import_data' ? 'file_order' : 'ascending'),
        };

        // Update only this specific class in the classes array
        setClasses(prevClasses =>
          prevClasses.map(cls =>
            cls.id === classId
              ? {
                  ...cls,
                  ...normalizedClass,
                  sorting_mode:
                    normalizedClass.sorting_mode ??
                    cls.sorting_mode ??
                    (cls.enrollment_mode === 'import_data' ? 'file_order' : 'ascending'),
                }
              : cls
          )
        );
      }
    } catch (error) {
      console.error('Failed to refresh class data:', error);
    }
  }, []);

  const formatRangeLabel = (
    startMonth: number,
    startYear: number,
    endMonth: number,
    endYear: number
  ) => {
    const startDate = new Date(startYear, startMonth);
    const endDate = new Date(endYear, endMonth);

    const startLabel = startDate.toLocaleString('default', { month: 'short', year: 'numeric' });
    const endLabel = endDate.toLocaleString('default', { month: 'short', year: 'numeric' });

    if (startMonth === endMonth && startYear === endYear) {
      return startDate.toLocaleString('default', { month: 'long', year: 'numeric' });
    }

    return `${startLabel} - ${endLabel}`;
  };

  const rangeLabel = formatRangeLabel(
    rangeStartMonth,
    rangeStartYear,
    rangeEndMonth,
    rangeEndYear
  );

  useEffect(() => {
    if (user && isAuthenticated) {
      let active = true;
      void fetchPendingDeviceCount().then(count => { if (active && count !== undefined) setPendingDeviceRequests(count); });
      // Refresh every 30 seconds
      const interval = setInterval(loadPendingDeviceRequests, 30000);
      return () => { active = false; clearInterval(interval); };
    }
  }, [user, isAuthenticated, fetchPendingDeviceCount, loadPendingDeviceRequests]);


  // The verified server identity determines which workspace can be opened.
  useEffect(() => {
    if (loading) return;
    if (!isAuthenticated) router.replace('/auth');
    else if (user?.role !== 'teacher') router.replace(dashboardPath(user?.role));
  }, [isAuthenticated, loading, user?.role, router]);

  // Save thresholds to localStorage
  useEffect(() => {
    if (user) {
      localStorage.setItem(`default_thresholds_${user.id}`, JSON.stringify(defaultThresholds));
    }
  }, [defaultThresholds, user]);

  useEffect(() => {
  const handleQRCompleted = async (event: Event) => {
    const customEvent = event as CustomEvent<{ classId: number; date: string }>;
    const { classId: completedClassId } = customEvent.detail;
    
    if (activeClassId === completedClassId) {
      console.log('🔄 Refreshing after QR session...');
      await refreshClassData(completedClassId);
    }
  };

  window.addEventListener('qr-session-completed', handleQRCompleted);

  return () => {
    window.removeEventListener('qr-session-completed', handleQRCompleted);
  };
}, [activeClassId, refreshClassData]);

  const loadWorkspaceContext = useCallback(async () => {
    const request = ++workspaceRequest.current;
    setWorkspaceContextLoading(true);
    setWorkspaceContextError('');
    try {
      const value = await authRequest<WorkspaceData>('/enterprise/workspace');
      if (request !== workspaceRequest.current) return;
      setWorkspaceContext(value);
      setExportsAllowed(value.settings?.allow_teacher_exports !== false);
    } catch (error) {
      if (request !== workspaceRequest.current) return;
      setWorkspaceContextError(error instanceof Error ? error.message : 'Unable to load your institution structure.');
    } finally {
      if (request === workspaceRequest.current) setWorkspaceContextLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated || user?.role !== 'teacher') return;
    let active = true;
    const requests = workspaceRequest;
    queueMicrotask(() => { if (active) void loadWorkspaceContext(); });
    return () => { active = false; requests.current++; };
  }, [isAuthenticated, user?.id, user?.role, showImportState, loadWorkspaceContext]);

  // Fetch on identity change; setters run only after the external request resolves.
  useEffect(() => {
    if (!isAuthenticated || user?.role !== 'teacher') return;
    let active = true;
    void classService.getAllClasses().then(backendClasses => {
      if (!active) return;
      const normalized = backendClasses.map(cls => ({ ...cls, sorting_mode: cls.sorting_mode ?? (cls.enrollment_mode === 'import_data' ? 'file_order' as const : 'ascending' as const) }));
      setClasses(normalized);
    }).catch(error => {
      if (!active) return;
      console.error('Error loading classes:', error);
      setSyncError('Failed to sync with server. Working offline.');
      try { const saved = localStorage.getItem(`classes_${user.id}`); if (saved) setClasses(JSON.parse(saved)); } catch { setSyncError('Unable to load saved classes. Reconnect and refresh.'); }
    }).finally(() => { if (active) { setClassesLoaded(true); setSyncing(false); } });
    return () => { active = false; };
  }, [user?.id, user?.role, isAuthenticated]);

  // The URL is the classroom selection, including browser back/forward navigation.
  useEffect(() => {
    if (!classesLoaded) return;
    let cancelled = false;
    // Apply the completed navigation together; ignore superseded URL changes.
    queueMicrotask(() => {
      if (cancelled) return;
      if (pendingRoute.current === routeQuery) {
        appliedRoute.current = routeQuery;
        pendingRoute.current = null;
        const selected = new URLSearchParams(routeQuery).get('class');
        setActiveClassId(classes.find(row => String(row.id) === selected)?.id ?? null);
        return;
      }
      if (appliedRoute.current === routeQuery) return;
      appliedRoute.current = routeQuery;
      const query = new URLSearchParams(routeQuery);
      const intent = query.get('intent') || '';
      const requestedClass = classes.find(row => String(row.id) === query.get('class'));
      setShowAllClasses(false);
      setInitialIntent('');
      setShowQRModal(false);
      if (intent === 'create' && !user?.institution_id) {
        setActiveClassId(requestedClass?.id ?? null);
        setShowImportState(true);
        return;
      }
      const selected = intent === 'qr'
        ? (requestedClass?.enrollment_mode === 'enrollment_via_id' ? requestedClass : classes.find(row => row.enrollment_mode === 'enrollment_via_id'))
        : requestedClass || classes[0];
      if (selected) {
        setActiveClassId(selected.id);
        setShowImportState(false);
        if (intent === 'qr') setShowQRModal(true);
        if (intent === 'import') setInitialIntent('import');
        replaceClassUrl(selected.id);
      } else {
        setActiveClassId(null);
        setShowImportState(intent === 'import' || intent === 'qr');
        // Keep the intent until the new class form has chosen its entry method.
        if (intent !== 'import' && intent !== 'qr') replaceClassUrl(null);
      }
    });
    return () => { cancelled = true; };
  }, [classesLoaded, classes, routeQuery, replaceClassUrl, user?.institution_id]);

  // Save class to backend and localStorage
  const saveClass = (updatedClass: Class): Promise<boolean> => {
    setSyncing(true);
    const previous = saveQueue.current.get(updatedClass.id) || Promise.resolve(true);
    const operation = previous.then(async () => {
      try {
        const saved = await classService.updateClass(String(updatedClass.id), updatedClass);
        setClasses(current => {
          const next = current.map(row => row.id === saved.id && row === updatedClass ? saved : row);
          if (user) localStorage.setItem(`classes_${user.id}`, JSON.stringify(next));
          return next;
        });
        setSyncError('');
        return true;
      } catch (error) {
        setSyncError(error instanceof Error ? error.message : 'Your changes could not be saved. Please try again.');
        return false;
      }
    });
    saveQueue.current.set(updatedClass.id, operation);
    return operation.finally(() => {
      if (saveQueue.current.get(updatedClass.id) === operation) saveQueue.current.delete(updatedClass.id);
      setSyncing(saveQueue.current.size > 0);
    });
  };

  const handleLogout = async () => {
    await logout();
    router.push('/auth');
  };

  const handleOpenSettings = () => {
    setShowSettingsModal(true);
  };

  const handlePasswordChangeClick = () => {
    setShowChangePasswordModal(true);
  };

  const handleSaveThresholds = (newThresholds: AttendanceThresholds, applyToClassIds: number[]) => {
    const updatedClasses = classes.map(cls =>
      applyToClassIds.includes(cls.id)
        ? { ...cls, thresholds: newThresholds }
        : cls
    );
    setClasses(updatedClasses);

    // Sync each updated class
    updatedClasses.forEach(cls => {
      if (applyToClassIds.includes(cls.id)) {
        saveClass(cls);
      }
    });
  };

  const handleOpenClassSettings = (classId: number) => {
    setSettingsClassId(classId);
    setShowThresholdSettings(true);
  };

  const creationPlacements = workspaceContext ? courseClassOptions(workspaceContext).filter(option => option.department_id === workspaceContext.user.department_id) : [];

  const handleAddClass = async (newClass: Class) => {
    if (user?.institution_id) { setSyncError('Your institution administrator creates and assigns classes.'); return; }
    if (createPending.current) return;
    if (workspaceContextLoading || workspaceContextError || !workspaceContext) {
      setSyncError('Load your institution structure before creating this class.');
      return;
    }
    if (structureFor(workspaceContext)?.requires_batch && !creationPlacements.some(option => option.value === newClass.academic_unit_id)) {
      setSyncError('Choose an unassigned course, subject or module in your teaching area before creating this class.');
      return;
    }
    createPending.current = true;
    setCreatingClass(true);
    setSyncing(true);
    try {
      const saved = await classService.createClass(newClass);
      setClasses(current => {
        const next = [...current, saved];
        if (user) localStorage.setItem(`classes_${user.id}`, JSON.stringify(next));
        return next;
      });
      setActiveClassId(saved.id); setShowAllClasses(false); setShowImportState(false); setInitialIntent(''); setSyncError('');
      replaceClassUrl(saved.id);
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : 'Class could not be created. Please try again.');
    } finally { createPending.current = false; setCreatingClass(false); setSyncing(false); }
  };

  const handleDeleteClass = (classId: number, e: React.MouseEvent) => {
    e.stopPropagation();
    const cls = classes.find(c => c.id === classId);
    if (cls) {
      setClassToDelete(cls);
      setShowDeleteClassModal(true);
    }
  };

  const deleteClassOnServer = async (classId: number): Promise<boolean> => {
    if (deletionPending.current) return false;
    deletionPending.current = true;
    setSyncing(true);
    try {
      // Finish any queued save before deleting the same class.
      await saveQueue.current.get(classId);
      const deleted = await classService.deleteClass(String(classId));
      if (!deleted) throw new Error('The server did not delete this class. Please try again.');
      setClasses(current => {
        const next = current.filter(row => row.id !== classId);
        if (user) localStorage.setItem(`classes_${user.id}`, JSON.stringify(next));
        return next;
      });
      const selectedInUrl = new URLSearchParams(window.location.search).get('class');
      if (selectedInUrl === String(classId) || (!selectedInUrl && activeClassId === classId)) {
        const nextClass = classes.find(row => row.id !== classId);
        setActiveClassId(nextClass?.id ?? null);
        setShowAllClasses(false);
        replaceClassUrl(nextClass?.id ?? null);
      }
      setSyncError('');
      return true;
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : 'Class could not be deleted. Please try again.');
      return false;
    } finally {
      deletionPending.current = false;
      setSyncing(saveQueue.current.size > 0);
    }
  };

  const confirmDeleteClass = async () => {
    if (!classToDelete || deletionPending.current) return;
    await deleteClassOnServer(classToDelete.id);
    // Return to the retained class and its visible error if the request fails.
    setShowDeleteClassModal(false);
    setClassToDelete(null);
  };


  const handleClassSelect = (id: number) => {
    setInitialIntent('');
    setActiveClassId(id);
    setShowAllClasses(false);
    setShowImportState(false);
    replaceClassUrl(id);
    // When entering a class view, switch back to single-month mode.
    setRangeStartMonth(currentMonth);
    setRangeStartYear(currentYear);
    setRangeEndMonth(currentMonth);
    setRangeEndYear(currentYear);
  };

  const handleUpdateClassName = (classId: number, newName: string) => {
    const updatedClasses = classes.map(cls =>
      cls.id === classId ? { ...cls, name: newName } : cls
    );
    setClasses(updatedClasses);

    const updatedClass = updatedClasses.find(c => c.id === classId);
    if (updatedClass) {
      saveClass(updatedClass);
    }
  };

  const handleAddStudent = () => {
    if (activeClassId === null || syncing) return;
    setStudentClassId(activeClassId);
    setStudentDraft({ name: '', rollNo: '', email: '' });
    setStudentError('');
    setShowAddStudentModal(true);
  };

  const submitNewStudent = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (studentSaving) return;
    const target = classes.find(row => row.id === studentClassId);
    const name = studentDraft.name.trim();
    const rollNo = studentDraft.rollNo.trim();
    const email = studentDraft.email.trim();
    if (!target || !name || name.length > 160) {
      setStudentError('Enter a student name between 1 and 160 characters.');
      return;
    }
    if (rollNo && target.students.some(student => String(student.rollNo || '').trim().toLowerCase() === rollNo.toLowerCase())) {
      setStudentError('A student with this roll number is already in this class.');
      return;
    }
    const student: Student = { id: Date.now(), name, rollNo, attendance: {}, ...(email ? { email } : {}) };
    while (target.students.some(row => row.id === student.id)) student.id += 1;
    const updatedClass = { ...target, students: [...target.students, student] };
    setStudentSaving(true);
    setSyncing(true);
    setStudentError('');
    try {
      await saveQueue.current.get(target.id);
      const saved = await classService.updateClass(String(target.id), updatedClass);
      setClasses(current => {
        const next = current.map(row => row.id === saved.id ? saved : row);
        if (user) localStorage.setItem(`classes_${user.id}`, JSON.stringify(next));
        return next;
      });
      setSyncError('');
      setShowAddStudentModal(false);
    } catch (error) {
      setStudentError(error instanceof Error ? error.message : 'Student could not be added. Please try again.');
    } finally {
      setStudentSaving(false);
      setSyncing(saveQueue.current.size > 0);
    }
  };

  const handleUpdateStudent = (studentId: number, field: string, value: unknown) => {
    if (!activeClassId) return;
    // Name drafts stay in the field until committed; never queue an invalid roster.
    if (field === 'name' && (typeof value !== 'string' || !value.trim() || value.trim().length > 160)) return;
    const committedValue = field === 'name' && typeof value === 'string' ? value.trim() : value;

    const updatedClasses = classes.map(cls =>
      cls.id === activeClassId
        ? {
          ...cls,
          students: cls.students.map(student =>
            student.id === studentId
              ? { ...student, [field]: committedValue }
              : student
          )
        }
        : cls
    );

    setClasses(updatedClasses);

    // Debounced sync to backend
    const updatedClass = updatedClasses.find(c => c.id === activeClassId);
    if (updatedClass) {
      saveClass(updatedClass);
    }
  };

  const handleDeleteStudent = (studentId: number) => {
    if (!activeClassId) return;

    const updatedClasses = classes.map(cls =>
      cls.id === activeClassId
        ? { ...cls, students: cls.students.filter(s => s.id !== studentId) }
        : cls
    );

    setClasses(updatedClasses);

    const updatedClass = updatedClasses.find(c => c.id === activeClassId);
    if (updatedClass) {
      saveClass(updatedClass);
    }
  };

  const handleToggleAttendance = (studentId: number, day: number) => {
    if (!activeClassId) return;

    const dateKey = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const dayRecord = classes.find(row => row.id === activeClassId)?.students.find(row => row.id === studentId)?.attendance[dateKey];
    // Multi-session days are edited through the session drawer, never flattened.
    if (dayRecord && typeof dayRecord === 'object' && 'sessions' in dayRecord && Array.isArray(dayRecord.sessions)) return;

    const updatedClasses = classes.map(cls =>
      cls.id === activeClassId
        ? {
          ...cls,
          students: cls.students.map(student => {
            if (student.id === studentId) {
              const currentStatus = student.attendance[dateKey];
              let newStatus: { status: 'P' | 'A' | 'L'; count: number } | undefined;

              // Handle both old format (string) and new format (object)
              let currentStatusValue: 'P' | 'A' | 'L' | undefined;
              if (currentStatus) {
                if (typeof currentStatus === 'object' && 'status' in currentStatus) {
                  currentStatusValue = currentStatus.status;
                } else {
                  currentStatusValue = currentStatus as 'P' | 'A' | 'L';
                }
              }

              // Cycle through statuses (always reset count to 1 when changing status)
              if (!currentStatusValue) {
                newStatus = { status: 'P', count: 1 };
              } else if (currentStatusValue === 'P') {
                newStatus = { status: 'A', count: 1 };
              } else if (currentStatusValue === 'A') {
                newStatus = { status: 'L', count: 1 };
              } else {
                newStatus = undefined; // L → empty
              }

              return {
                ...student,
                attendance: {
                  ...student.attendance,
                  [dateKey]: newStatus
                }
              };
            }
            return student;
          })
        }
        : cls
    );

    setClasses(updatedClasses);

    const updatedClass = updatedClasses.find(c => c.id === activeClassId);
    if (updatedClass) {
      saveClass(updatedClass);
    }
  };

  // Add this function in your dashboard page
  // Put it right AFTER handleToggleAttendance (around line 380)

  const handleIncrementAttendance = (studentId: number, day: number) => {
    if (!activeClassId) return;

    const dateKey = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

    const updatedClasses = classes.map(cls =>
      cls.id === activeClassId
        ? {
          ...cls,
          students: cls.students.map(student => {
            if (student.id === studentId) {
              const currentStatus = student.attendance[dateKey];

              // Only increment if there's already a status
              if (currentStatus) {
                // If it's already an object with count, increment
                if (typeof currentStatus === 'object' && 'count' in currentStatus) {
                  return {
                    ...student,
                    attendance: {
                      ...student.attendance,
                      [dateKey]: {
                        status: currentStatus.status,
                        count: currentStatus.count + 1
                      }
                    }
                  };
                } else {
                  // Convert old format (string) to new format (object with count 2)
                  return {
                    ...student,
                    attendance: {
                      ...student.attendance,
                      [dateKey]: {
                        status: currentStatus as 'P' | 'A' | 'L',
                        count: 2 // First right-click makes it 2
                      }
                    }
                  };
                }
              }
            }
            return student;
          })
        }
        : cls
    );

    setClasses(updatedClasses);

    const updatedClass = updatedClasses.find(c => c.id === activeClassId);
    if (updatedClass) {
      saveClass(updatedClass);
    }
  };

  const handleAddColumn = () => {
    if (!newColumnLabel.trim() || !activeClassId) return;

    const newColumn: CustomColumn = {
      id: `col_${Date.now()}`,
      label: newColumnLabel,
      type: newColumnType,
      requiredOnEnrollment: newColumnRequiredOnEnrollment,
    };

    const updatedClasses = classes.map(cls =>
      cls.id === activeClassId
        ? { ...cls, customColumns: [...cls.customColumns, newColumn] }
        : cls
    );

    setClasses(updatedClasses);

    setNewColumnLabel('');
    setNewColumnType('text');
    setNewColumnRequiredOnEnrollment(false);
    setShowAddColumnModal(false);

    const updatedClass = updatedClasses.find(c => c.id === activeClassId);
    if (updatedClass) {
      saveClass(updatedClass);
    }
  };

  const handleDeleteColumn = (columnId: string) => {
    if (!activeClassId) return;

    const updatedClasses = classes.map(cls =>
      cls.id === activeClassId
        ? {
          ...cls,
          customColumns: cls.customColumns.filter(col => col.id !== columnId),
          students: cls.students.map(student => {
            const updated = { ...student };
            delete updated[columnId];
            return updated;
          })
        }
        : cls
    );

    setClasses(updatedClasses);

    const updatedClass = updatedClasses.find(c => c.id === activeClassId);
    if (updatedClass) {
      saveClass(updatedClass);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-linear-to-br from-emerald-50 via-teal-50 to-cyan-50 flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-slate-600">Loading...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated || user?.role !== 'teacher') {
    return null;
  }

  const activeClass = classes.find(c => c.id === activeClassId);
  const workspaceName = String(workspaceContext?.institution?.name || 'Lernova');
  const pendingAbsenceCount = (workspaceContext?.absences || []).filter((row) =>
    ['pending', 'submitted', 'clarification_requested'].includes(String(row.status || '')),
  ).length;

  return (
    <div className={`lernova-classroom min-h-screen h-screen flex flex-col overflow-hidden ${sidebarCollapsed ? 'navigation-collapsed' : ''}`}>
      <header className="classroom-topbar">
        <button data-mobile-menu onClick={() => smallViewport?setMobileMenuOpen(!mobileMenuOpen):setSidebarCollapsed(!sidebarCollapsed)} aria-label="Toggle classroom navigation"><Menu size={20}/></button>
        <Link href="/dashboard/overview" className="classroom-mobile-brand"><Image src="/logo.png" alt="" width={28} height={28}/><span><strong>Lernova</strong><small>ATTENDSHEETS</small></span></Link>
        <div className="classroom-breadcrumb"><Link href="/dashboard/classes">Classes</Link><ChevronRight size={13}/><span>{activeClass?.name || (showImportState ? 'Create class' : 'My classes')}</span>{activeClass&&<><ChevronRight size={13}/><strong>Attendance</strong></>}</div>
        <div className="classroom-topbar-actions"><Link href="/dashboard/overview" className="classroom-top-pill">Workspace</Link><span className="classroom-year">{new Date(currentYear,currentMonth).toLocaleDateString('en-GB',{month:'long',year:'numeric'})}</span><Link href="/dashboard/devices" className="classroom-top-bell" aria-label="Device requests"><Bell size={16}/>{pendingDeviceRequests>0&&<i/>}</Link></div>
      </header>

      {/* Main Content */}
      <div className="classroom-layout flex-1 flex overflow-hidden min-h-0">
        <Sidebar
          canManageClasses={!user?.institution_id}
          collapsed={smallViewport ? !mobileMenuOpen : sidebarCollapsed}
          classes={classes}
          activeClassId={activeClassId}
          onClassSelect={handleClassSelect}
          onAddClass={() => setShowImportState(true)}
          onDeleteClass={handleDeleteClass}
          onViewAllClasses={() => {
            setShowAllClasses(true);
            setShowImportState(false);
          }}
          onViewSnapshot={() => router.push('/dashboard/overview')}
          onOpenSettings={handleOpenSettings}
          onLogout={handleLogout}
          onUpdateClassName={handleUpdateClassName}
          onOpenDeviceRequests={() => setShowDeviceRequestsModal(true)}
          pendingDeviceRequests={pendingDeviceRequests}
          pendingAbsenceCount={pendingAbsenceCount}
          workspaceName={workspaceName}
          userName={user?.name}
          onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        />

        <main className="classroom-main flex-1 overflow-y-auto">
          {syncError&&<div className="classroom-error" role="alert">{syncError}<button onClick={()=>setSyncError('')} aria-label="Dismiss error">×</button></div>}
          {!showImportState && !showAllClasses && activeClass && (activeClass.academic_path_label || activeClass.batch_name || workspaceContext?.structure?.requires_batch) && <div className="classroom-path-pill"><span>Batch · Curriculum</span><strong>{activeClass.academic_path_label || activeClass.batch_name || 'Batch not assigned'}</strong></div>}
          {!classesLoaded ? <div role="status" className="p-8 text-slate-600">Loading classroom…</div> : showImportState && !user?.institution_id ? (
            <ImportDataState
              initialMode={initialIntent==='new-import'?'import_data':typeof window!=='undefined'&&new URLSearchParams(window.location.search).get('intent')==='qr'?'enrollment_via_id':typeof window!=='undefined'&&new URLSearchParams(window.location.search).get('intent')==='import'?'import_data':undefined}
              onImport={handleAddClass}
              onCancel={() => {
                setShowImportState(false);
                const selected = classes.find(row => row.id === activeClassId) || classes[0];
                if (selected) handleClassSelect(selected.id);
                else replaceClassUrl(null);
              }}
              defaultThresholds={defaultThresholds}
              academicContext={workspaceContext ? { required: structureFor(workspaceContext)?.requires_batch ?? false, teaching: true, options: creationPlacements } : undefined}
              workspaceLoading={workspaceContextLoading}
              workspaceError={workspaceContextError}
              onRetryWorkspace={() => void loadWorkspaceContext()}
              creating={creatingClass}
            />
          ) : !activeClass && classes.length === 0 ? (
            user?.institution_id ? <div className="p-8 text-slate-600">Your administrator will assign your course classes here.</div> : <EmptyState onCreateClass={() => setShowImportState(true)} onImportRoster={()=>{setInitialIntent('new-import');setShowImportState(true);}} />
          ) : showAllClasses ? (
            <AllClassesView
              canManageClasses={!user?.institution_id}
              classes={classes}
              onBack={() => setShowAllClasses(false)}
              onClassSelect={handleClassSelect}
              onDeleteClass={classId => { void deleteClassOnServer(classId); }}
              rangeStartMonth={rangeStartMonth}
              rangeStartYear={rangeStartYear}
              rangeEndMonth={rangeEndMonth}
              rangeEndYear={rangeEndYear}
              rangeLabel={rangeLabel}
              defaultThresholds={defaultThresholds}
            />
          ) : activeClass ? (
            <AttendanceSheet
              key={`${activeClass.id}:${currentMonth}:${currentYear}`}
              activeClass={activeClass}
              exportsAllowed={exportsAllowed}
              startImport={initialIntent==='import'}
              classOptions={classes}
              onClassSelect={handleClassSelect}
              canManageClass={!user?.institution_id}
              periodSelector={<>              <MonthYearSelector
                currentMonth={currentMonth}
                currentYear={currentYear}
                startMonth={rangeStartMonth}
                startYear={rangeStartYear}
                endMonth={rangeEndMonth}
                endYear={rangeEndYear}
                onMonthChange={(month) => {
                  setCurrentMonth(month);
                  setRangeStartMonth(month);
                  setRangeEndMonth(month);
                }}
                onYearChange={(year) => {
                  setCurrentYear(year);
                  setRangeStartYear(year);
                  setRangeEndYear(year);
                }}
                onRangeChange={({ startMonth, startYear, endMonth, endYear }) => {
                  setRangeStartMonth(startMonth);
                  setRangeStartYear(startYear);
                  setRangeEndMonth(endMonth);
                  setRangeEndYear(endYear);
                  // Keep sheet views anchored to the range end month/year.
                  setCurrentMonth(endMonth);
                  setCurrentYear(endYear);
                }}
              /></>}
              saving={syncing}
              saveError={syncError}
              onPersistClass={saveClass}
              onSave={() => saveClass(activeClass)}
              currentMonth={currentMonth}
              currentYear={currentYear}
              onAddStudent={handleAddStudent}
              onUpdateStudent={handleUpdateStudent}
              onDeleteStudent={handleDeleteStudent}
              onToggleAttendance={handleToggleAttendance}
              onAddColumn={() => setShowAddColumnModal(true)}
              onDeleteColumn={handleDeleteColumn}
              defaultThresholds={defaultThresholds}
              onOpenSettings={() => handleOpenClassSettings(activeClass.id)}
              onUpdateClassName={(newName) => handleUpdateClassName(activeClass.id, newName)}
              onOpenQRAttendance={() => setShowQRModal(true)}
              onIncrementAttendance={handleIncrementAttendance}
              onUpdateClassData={(updatedClass) => {
                setClasses(prevClasses => {
                  const nextClasses = prevClasses.map(cls =>
                    cls.id === updatedClass.id
                      ? {
                          ...cls,
                          ...updatedClass,
                          sorting_mode:
                            updatedClass.sorting_mode ??
                            cls.sorting_mode ??
                            (cls.enrollment_mode === 'import_data' ? 'file_order' : 'ascending'),
                        }
                      : cls
                  );

                  if (user) {
                    localStorage.setItem(`classes_${user.id}`, JSON.stringify(nextClasses));
                  }

                  return nextClasses;
                });
              }}
            />
          ) : null}
        </main>
      </div>

      {/* Modals */}
      {showAddStudentModal && <ModalLayer onClose={()=>setShowAddStudentModal(false)} closeDisabled={studentSaving} labelledBy="add-student-title"><div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4">
        <form onSubmit={submitNewStudent} className="lernova-modal-surface w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
          <h2 id="add-student-title" className="text-xl font-semibold text-slate-900">Add student</h2>
          <p className="mt-1 mb-5 text-sm text-slate-500">Add a student to {classes.find(row => row.id === studentClassId)?.name}.</p>
          {studentError && <p role="alert" className="mb-4 rounded-md bg-rose-50 p-3 text-sm text-rose-700">{studentError}</p>}
          <label className="mb-4 block text-sm text-slate-700">Student name <span aria-hidden="true">*</span><input required autoFocus maxLength={160} value={studentDraft.name} disabled={studentSaving} onChange={event => setStudentDraft({ ...studentDraft, name: event.target.value })} className="mt-2 w-full rounded-md border border-slate-200 px-3 py-2" autoComplete="off" /></label>
          <label className="mb-4 block text-sm text-slate-700">Roll / admission number <span className="text-slate-400">(optional)</span><input maxLength={80} value={studentDraft.rollNo} disabled={studentSaving} onChange={event => setStudentDraft({ ...studentDraft, rollNo: event.target.value })} className="mt-2 w-full rounded-md border border-slate-200 px-3 py-2" autoComplete="off" /></label>
          <label className="mb-6 block text-sm text-slate-700">Email address <span className="text-slate-400">(optional)</span><input type="email" maxLength={254} value={studentDraft.email} disabled={studentSaving} onChange={event => setStudentDraft({ ...studentDraft, email: event.target.value })} className="mt-2 w-full rounded-md border border-slate-200 px-3 py-2" autoComplete="off" /></label>
          <div className="flex justify-end gap-3"><button type="button" disabled={studentSaving} onClick={() => setShowAddStudentModal(false)} className="rounded-md border border-slate-200 px-4 py-2 text-sm text-slate-600">Cancel</button><button type="submit" disabled={studentSaving || !studentDraft.name.trim()} className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{studentSaving ? 'Adding…' : 'Add student'}</button></div>
        </form>
      </div></ModalLayer>}
      <AddColumnModal
            isOpen={showAddColumnModal}
            columnLabel={newColumnLabel}
            columnType={newColumnType}
            requiredOnEnrollment={newColumnRequiredOnEnrollment}
            onLabelChange={setNewColumnLabel}
            onTypeChange={setNewColumnType}
            onRequiredOnEnrollmentChange={setNewColumnRequiredOnEnrollment}
            onClose={() => {
                setShowAddColumnModal(false);
                setNewColumnLabel('');
                setNewColumnType('text');
                setNewColumnRequiredOnEnrollment(false);
            }}
            onCreate={handleAddColumn}
        />

      <DeleteClassModal
        isOpen={showDeleteClassModal}
        classToDelete={classToDelete}
        onClose={() => {
          setShowDeleteClassModal(false);
          setClassToDelete(null);
        }}
        onDelete={confirmDeleteClass}
      />

      {showQRModal && activeClass && (
        <QRAttendanceModal
          students={activeClass.students}
          exportsAllowed={exportsAllowed}
          classId={activeClass.id}
          className={activeClass.name}
          totalStudents={activeClass.students.length}
          currentDate={getTodayDate()}  // ✅ CORRECT
          onClose={() => setShowQRModal(false)}
        />
      )}

      {settingsClassId && (
        <ClassThresholdSettings
          isOpen={showThresholdSettings}
          currentClass={classes.find(c => c.id === settingsClassId)!}
          allClasses={classes}
          thresholds={classes.find(c => c.id === settingsClassId)?.thresholds || defaultThresholds}
          onClose={() => {
            setShowThresholdSettings(false);
            setSettingsClassId(null);
          }}
          onSave={handleSaveThresholds}
        />
      )}

      <SettingsModal
        isOpen={showSettingsModal}
        onClose={() => setShowSettingsModal(false)}
        onPasswordChangeClick={handlePasswordChangeClick}
      />

      <ChangePasswordModal
        isOpen={showChangePasswordModal}
        onClose={() => setShowChangePasswordModal(false)}
      />

      <TeacherDeviceRequestsModal
        isOpen={showDeviceRequestsModal}
        onClose={() => {
          setShowDeviceRequestsModal(false);
          loadPendingDeviceRequests();
        }}
      />
    </div>
  );
}
