'use client';

import React, { useState } from 'react';
import { Upload, FileSpreadsheet, Download, X, ArrowLeft, UserPlus, Users as UsersIcon, FileUp, Check } from 'lucide-react';
import { Class, Student, AttendanceThresholds } from '@/types';

interface ImportDataStateProps {
  initialMode?: 'enrollment_via_id'|'manual_entry'|'import_data';
  onImport: (newClass: Class) => void;
  onCancel: () => void;
  defaultThresholds: AttendanceThresholds;
  academicContext?: { required: boolean; teaching?: boolean; options: Array<{ value: string; label: string; name?: string }> };
  workspaceLoading?: boolean;
  workspaceError?: string;
  onRetryWorkspace?: () => void;
  creating?: boolean;
}

type EnrollmentMode = 'enrollment_via_id' | 'manual_entry' | 'import_data';
type ImportedRow = Record<string, unknown>;
type ImportSortingMode = 'file_order' | 'ascending' | 'descending';

interface ImportedStudent extends Student {
  email?: string;
  customFields?: Record<string, string>;
}

export const ImportDataState: React.FC<ImportDataStateProps> = ({
  initialMode = 'manual_entry',
  onImport,
  onCancel,
  defaultThresholds,
  academicContext,
  workspaceLoading = false,
  workspaceError = '',
  onRetryWorkspace,
  creating = false,
}) => {
  // Step management: mode → name → (import-file if import_data selected)
  const [step, setStep] = useState<'mode' | 'name' | 'import-file'>('mode');
  const [selectedMode, setSelectedMode] = useState<EnrollmentMode>(initialMode);

  // Class data
  const [className, setClassName] = useState('');
  const [subject, setSubject] = useState('');
  const [academicUnitId, setAcademicUnitId] = useState('');
  const [importedStudents, setImportedStudents] = useState<Student[]>([]);
  const [error, setError] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [importSortingMode, setImportSortingMode] = useState<ImportSortingMode>('file_order');

  // Mode options - PERFECTLY RESPONSIVE
  const modes = [
    {
      id: 'enrollment_via_id' as const,
      icon: UserPlus,
      title: 'Student enrollment via Class Code',
      description: 'Students join using a class code.',
      badge: 'QR Enabled',
      badgeColor: 'bg-emerald-100 text-emerald-700',
      features: [
        '✓ QR Code Attendance enabled',
        '✓ Students self-enroll with Class ID',
        '✓ Automatic roster updates',
        '✓ No manual data entry needed'
      ],
      iconBg: 'bg-emerald-100',
      iconColor: 'text-emerald-600',
      hoverBorder: 'hover:border-emerald-400'
    },
    {
      id: 'manual_entry' as const,
      icon: UsersIcon,
      title: 'Manual Entry',
      description: 'Add students directly into the attendance sheet',
      features: [
        '✓ Direct entry in spreadsheet',
        '✓ Full control over student data',
        '✓ Edit anytime',
        '✗ No QR attendance'
      ],
      iconBg: 'bg-blue-100',
      iconColor: 'text-blue-600',
      hoverBorder: 'hover:border-blue-400'
    },
    {
      id: 'import_data' as const,
      icon: FileUp,
      title: 'Import CSV or Excel',
      description: 'Upload CSV or Excel file with student roster',
      features: [
        '✓ Bulk import (CSV, Excel)',
        '✓ Fast setup with existing data',
        '✓ Supports custom fields',
        '✗ No QR attendance'
      ],
      iconBg: 'bg-purple-100',
      iconColor: 'text-purple-600',
      hoverBorder: 'hover:border-purple-400'
    }
  ];

  // Handle mode selection
  const handleModeSelect = (mode: EnrollmentMode) => {
    setSelectedMode(mode);
    setStep('name');
  };

  const validateAcademicContext = () => {
    if (creating) return false;
    if (workspaceLoading) { setError('Wait for your institution structure to load.'); return false; }
    if (workspaceError) { setError('Reload your institution structure before creating this class.'); return false; }
    if (academicContext?.required && !academicContext.options.some(option => option.value === academicUnitId)) {
      setError(academicContext.teaching ? (academicContext.options.length ? 'Choose an unassigned course, subject or module.' : 'Ask your administrator to create a course, subject or module in your batch, or open a class already assigned to you.') : (academicContext.options.length ? 'Choose a batch, semester or course within a batch.' : 'Ask your institution administrator to create a program and batch for your teaching area first.'));
      return false;
    }
    return true;
  };

  const creationBlocked = creating || workspaceLoading || !!workspaceError || !!(academicContext?.required && !academicContext.options.length);
  const academicSelection = academicContext?.options.find(option => option.value === academicUnitId);

  const canonicalName = academicContext?.required && academicContext.teaching ? (academicSelection?.name || '') : className.trim();

  // Handle class name submission
  const handleClassNameSubmit = () => {
    if (!validateAcademicContext()) return;
    if (!canonicalName) {
      setError('Please enter a class name');
      return;
    }
    if (selectedMode === 'import_data') {
      // Go to file import step
      setStep('import-file');
    } else {
      // Create empty class for enrollment_via_id or manual_entry
      const newClass: Class = {
        id: Date.now(),
        name: canonicalName,
        subject: subject.trim(),
        ...(academicSelection ? { academic_unit_id: academicSelection.value } : {}),
        students: [],
        customColumns: [],
        thresholds: defaultThresholds,
        enrollment_mode: selectedMode,
        sorting_mode: 'ascending',
      };
      onImport(newClass);
    }
  };

  // File upload handlers
  const handleFileUpload = async (file: File) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { setError('Please choose a file smaller than 5 MB.'); return; }
    const fileExtension = file.name.split('.').pop()?.toLowerCase();
    if (!['csv', 'xlsx', 'xls'].includes(fileExtension || '')) {
      setError('Please upload a valid CSV or Excel file');
      return;
    }
    try {
      if (fileExtension === 'csv') {
        // Load the parser only when a roster is selected.
        const { default: Papa } = await import('papaparse');
        Papa.parse(file, {
          header: true,
          skipEmptyLines: true,
          complete: (results) => {
            processImportedData(results.data as ImportedRow[]);
          },
          error: () => {
            setError('Failed to parse CSV file');
          },
        });
      } else {
        const XLSX = await import('xlsx');
        const data = await file.arrayBuffer();
        const workbook = XLSX.read(data, { sheetRows: 10002, cellFormula: false, cellHTML: false });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        const jsonData = XLSX.utils.sheet_to_json<ImportedRow>(worksheet);
        processImportedData(jsonData);
      }
    } catch {
      setError('Error reading file. Please check the format.');
    }
  };

  const processImportedData = (data: ImportedRow[]) => {
    if (data.length > 10000) { setError('Import at most 10,000 rows at a time. Your plan limits also apply.'); return; }
    if (data.length === 0) {
      setError('File is empty');
      return;
    }

    // Get all column names from the first row
    const columns = Object.keys(data[0]);

    // Smart column detection function
    const detectColumn = (possibleNames: string[]) => {
      return columns.find(col =>
        possibleNames.some(name =>
          col.toLowerCase().trim().includes(name.toLowerCase())
        )
      );
    };

    // Detect name column (required)
    const nameCol = detectColumn([
      'name', 'student name', 'student', 'full name',
      'studentname', 'fullname', 'naam', 'students'
    ]);

    // Detect roll number column (optional)
    const rollNoCol = detectColumn([
      'roll', 'roll no', 'rollno', 'roll number', 'rollnumber',
      'id', 'student id', 'studentid', 'number', 'enrollment',
      'enrollment no', 'enrollmentno', 'enrollment number', 'reg no',
      'registration', 'regd no', 'registration no'
    ]);

    // Detect email column (optional)
    const emailCol = detectColumn([
      'email', 'e-mail', 'mail', 'email address', 'emailaddress', 'e mail'
    ]);

    // Columns to ignore (serial numbers, etc.)
    const ignoreColumns = ['sr no', 'sr. no', 's.no', 's no', 'sno', 'serial', 'serial no', '#', 'no'];

    // Identify custom columns
    const customColumnNames = columns.filter(col => {
      const colLower = col.toLowerCase().trim();
      if (col === nameCol) return false;
      if (col === rollNoCol) return false;
      if (col === emailCol) return false;
      if (ignoreColumns.some(ignore => colLower.includes(ignore.toLowerCase()))) return false;
      return true;
    });


    if (!nameCol) {
      setError('Could not find student name column. Please ensure your file has a column with "Name", "Student Name", or similar heading.');
      return;
    }

    // Process students
    const students: ImportedStudent[] = data.map((row, index) => {
      const student: ImportedStudent = {
        id: Date.now() + index,
        name: String(row[nameCol] || '').trim(),
        rollNo: rollNoCol ? String(row[rollNoCol] || '').trim() : '',
        attendance: {},
        __importOrder: index,
      };

      // Add email if detected
      if (emailCol && row[emailCol]) {
        student.email = String(row[emailCol]).trim();
      }

      // Add custom column values (stored temporarily by column NAME)
      if (customColumnNames.length > 0) {
        const customFields: Record<string, string> = {};
        customColumnNames.forEach(colName => {
          const value = row[colName];
          if (value !== undefined && value !== null && String(value).trim() !== '') {
            customFields[colName] = String(value).trim();
          }
        });
        student.customFields = customFields;
      }

      return student;
    }).filter(s => s.name);

    if (students.length === 0) {
      setError('No valid student data found. Please ensure your file has student names in a "Name" or "Student Name" column.');
      return;
    }

    setImportedStudents(students);
    setError('');
  };


  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFileUpload(file);
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleImportComplete = () => {
    if (!validateAcademicContext()) return;
    if (importedStudents.length === 0) {
      setError('No students to import');
      return;
    }

    // Extract unique custom column names from all students
    const customColumnNamesSet = new Set<string>();
    importedStudents.forEach(student => {
      const importedStudent = student as ImportedStudent;
      if (importedStudent.customFields) {
        Object.keys(importedStudent.customFields).forEach(key => {
          customColumnNamesSet.add(key);
        });
      }
    });

    // Create customColumns array with unique IDs
    const customColumns = Array.from(customColumnNamesSet).map((colName, index) => ({
      id: `custom-${Date.now()}-${index}`,
      name: colName,
      label: colName,  // ✅ Added this line
      type: 'text' as const
    }));



    // FIX: Map custom field data from column NAMES to column IDs
    const mappedStudents = importedStudents.map(student => {
      const mappedStudent: ImportedStudent = { ...student };
      const importedStudent = student as ImportedStudent;

      if (importedStudent.customFields) {
        // For each custom column, map data to use column.id as key
        customColumns.forEach(column => {
          const fieldValue = importedStudent.customFields?.[column.name];
          if (fieldValue !== undefined) {
            // Store using column.id (not column.name)
            mappedStudent[column.id] = fieldValue;
          }
        });

        // Remove the temporary customFields object
        delete mappedStudent.customFields;
      }

      return mappedStudent;
    });


    const newClass: Class = {
      id: Date.now(),
      name: canonicalName,
      subject: subject.trim(),
      ...(academicSelection ? { academic_unit_id: academicSelection.value } : {}),
      students: mappedStudents,
      customColumns: customColumns,
      thresholds: defaultThresholds,
      enrollment_mode: 'import_data',
      sorting_mode: importSortingMode,
    };

    onImport(newClass);
  };


  const downloadTemplate = () => {
    const csvContent = `Name,Roll No,Email`;
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'student_roster_template.csv';
    a.click();
    window.URL.revokeObjectURL(url);
  };

  return (
    <div className="classroom-create-page">
      <div className="w-full">
        {step !== 'import-file' && <>
          <div className="classroom-sheet-title"><div><h1>Create class</h1><p>Choose how you want to add students. You can also do this later.</p></div></div>
          <form className="classroom-create-card" onSubmit={event=>{event.preventDefault();handleClassNameSubmit();}}>
            <h2>1. Choose entry method</h2>
            <div className="classroom-entry-methods">{[...modes].sort((left,right)=>left.id==='manual_entry'?-1:right.id==='manual_entry'?1:0).map(mode=>{const Icon=mode.icon;return <label key={mode.id} className={selectedMode===mode.id?'selected':''}><input type="radio" name="entry-method" value={mode.id} checked={selectedMode===mode.id} onChange={()=>handleModeSelect(mode.id)}/><Icon size={24}/><strong>{mode.title}</strong><span>{mode.description}</span></label>})}</div>
            <h2>2. Class details</h2>
            <div className="classroom-create-fields"><label>Class name <b>*</b><input value={academicContext?.required && academicContext.teaching ? canonicalName : className} readOnly={!!(academicContext?.required && academicContext.teaching)} onChange={event=>{setClassName(event.target.value);setError('');}} maxLength={160} required placeholder={academicContext?.required && academicContext.teaching ? "Choose a course below" : "e.g. Data Structures"}/></label><label>Subject (optional)<input value={subject} onChange={event=>setSubject(event.target.value)} maxLength={160} placeholder="e.g. Computer Science"/></label></div>
            {workspaceLoading && <p role="status" className="mt-5 text-sm text-slate-600">Loading institution structure…</p>}
            {workspaceError && <div role="alert" className="classroom-error mt-5"><span>{workspaceError}</span>{onRetryWorkspace && <button type="button" onClick={onRetryWorkspace}>Try again</button>}</div>}
            {academicContext?.required && !workspaceLoading && !workspaceError && <div className="mt-5"><label className="block text-xs text-slate-600">{academicContext.teaching ? 'Course / subject / module' : 'Batch or curriculum'} <b className="text-red-500">*</b><select aria-label="Batch or curriculum" required value={academicSelection?.value || ''} disabled={creating || !academicContext.options.length} onChange={event=>{setAcademicUnitId(event.target.value);setError('');}} className="mt-2 block w-full rounded-md border border-slate-300 bg-white px-3 py-3 text-sm text-slate-800"><option value="">{academicContext.teaching ? "Choose an unassigned class" : "Choose a batch or curriculum"}</option>{academicContext.options.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select></label><p className="mt-2 text-xs leading-relaxed text-slate-500">{academicContext.teaching ? (academicContext.options.length ? 'The selected course, subject or module is your attendance class. Its name, batch and semester come from the institution structure.' : 'No unassigned courses, subjects or modules are available in your teaching area. Open a class already assigned to you, or ask your administrator to add one.') : academicContext.options.length ? 'Your class will belong to the selected batch. Choose its semester or a course, subject, topic, module or lesson within that semester when applicable.' : 'No batches are available in your teaching area. Ask your institution administrator to set up the structure and assign your teaching area.'}</p>{onRetryWorkspace && <button type="button" disabled={creating} className="mt-2 text-xs font-medium text-emerald-700 underline" onClick={onRetryWorkspace}>Refresh structure</button>}</div>}
            {error&&<div className="classroom-error" role="alert">{error}</div>}
            <div className="classroom-create-note"><UsersIcon size={21}/><div><strong>Workspace plan limits</strong><p>Your class and student limits are checked when you create this class.</p></div></div>
            <footer><button type="button" disabled={creating} onClick={onCancel}>Cancel</button><button type="submit" disabled={creationBlocked} className="primary disabled:opacity-50">{creating ? 'Creating…' : selectedMode==='import_data'?'Continue to import':'Create class'}</button></footer>
          </form>
        </>}

        {/* Step 3: File Import (only for import_data mode) */}
        {step === 'import-file' && (
          <div className="max-w-lg sm:max-w-4xl mx-auto space-y-6 animate-fade-in">
            <button
              onClick={() => {
                setStep('name');
                setError('');
                setImportedStudents([]);
                setImportSortingMode('file_order');
              }}
              className="flex items-center gap-2 text-gray-600 hover:text-gray-900 transition-colors text-sm sm:text-base"
            >
              <ArrowLeft className="w-4 h-4 sm:w-5 sm:h-5" />
              Back
            </button>
            <div className="bg-white rounded-2xl shadow-xl p-6 sm:p-8 border border-gray-200">
              <div className="text-center mb-6 sm:mb-8">
                <div className="inline-flex p-3 sm:p-4 rounded-2xl bg-purple-100 mb-4 mx-auto">
                  <FileSpreadsheet className="w-8 h-8 sm:w-10 sm:h-10 text-purple-600" />
                </div>
                <h2 className="text-2xl sm:text-3xl font-bold text-gray-900 mb-2 leading-tight">
                  Import Students for &quot;{canonicalName}&quot;
                </h2>
                <p className="text-gray-600 text-sm sm:text-base max-w-md mx-auto">
                  Upload CSV or Excel file with your student roster
                </p>
                {academicSelection && <p className="mt-3 break-words text-xs text-emerald-700">{academicSelection.label}</p>}
              </div>
              {error && (
                <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-xl text-red-700 flex items-start gap-3 text-sm">
                  <X className="w-5 h-5 flex-shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}
              {importedStudents.length === 0 ? (
                <div className="space-y-6">
                  {/* Upload Area */}
                  <div
                    onDrop={handleDrop}
                    onDragEnter={handleDrag}
                    onDragLeave={handleDrag}
                    onDragOver={handleDrag}
                    className={`relative border-2 border-dashed rounded-2xl p-12 sm:p-16 text-center transition-all ${dragActive
                        ? 'border-emerald-500 bg-emerald-50'
                        : 'border-gray-300 hover:border-emerald-400 hover:bg-emerald-50/50'
                      }`}
                  >
                    <input
                      type="file"
                      accept=".csv,.xlsx,.xls"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleFileUpload(file);
                      }}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                    <Upload className="w-12 h-12 sm:w-16 sm:h-16 text-gray-400 mx-auto mb-4" />
                    <p className="text-lg sm:text-xl font-semibold text-gray-700 mb-2 leading-tight">
                      {dragActive ? 'Drop your file here' : 'Drop your file here, or click to browse'}
                    </p>
                    <p className="text-xs sm:text-sm text-gray-500">
                      Supports CSV and Excel (.xlsx, .xls) files
                    </p>
                  </div>
                  {/* Template Download */}
                  <div className="bg-blue-50 rounded-xl p-4 sm:p-6 border border-blue-200">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                      <div className="p-3 bg-blue-100 rounded-xl flex-shrink-0">
                        <FileSpreadsheet className="w-6 h-6 text-blue-600" />
                      </div>
                      <div className="flex-1">
                        <h3 className="font-semibold text-blue-900 mb-1 text-sm sm:text-base">
                          Need a template?
                        </h3>
                        <p className="text-sm text-blue-700 mb-3 text-xs sm:text-sm">
                          Download our CSV template with the correct format (Name, Roll No columns)
                        </p>
                        <button
                          onClick={downloadTemplate}
                          className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors"
                        >
                          <Download className="w-4 h-4" />
                          Download Template
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  {/* Success Preview */}
                  <div className="bg-emerald-50 rounded-xl p-4 sm:p-6 border border-emerald-200">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-4 mb-4">
                      <div className="p-2 bg-emerald-600 rounded-lg flex-shrink-0">
                        <Check className="w-6 h-6 text-white" />
                      </div>
                      <div>
                        <h3 className="text-lg font-bold text-emerald-900">
                          Successfully imported {importedStudents.length} students
                        </h3>
                        <p className="text-sm text-emerald-700">
                          Review the data below and click &quot;Create Class&quot; to finish
                        </p>
                      </div>
                    </div>
                    {/* Student Preview Table */}
                    <div className="bg-white rounded-lg p-4 max-h-64 sm:max-h-80 overflow-y-auto border border-emerald-200">
                      <div className="w-full overflow-x-auto">
                        <table className="w-full text-xs sm:text-sm min-w-[300px]">
                          <thead className="border-b-2 border-gray-200 sticky top-0 bg-white">
                            <tr>
                              <th className="text-left py-3 px-4 font-bold text-gray-700">#</th>
                              <th className="text-left py-3 px-4 font-bold text-gray-700">Student Name</th>
                              <th className="text-left py-3 px-4 font-bold text-gray-700">Roll Number</th>
                            </tr>
                          </thead>
                          <tbody>
                            {importedStudents.map((student, idx) => (
                              <tr key={student.id} className="border-b border-gray-100 hover:bg-gray-50">
                                <td className="py-3 px-4 text-gray-600">{idx + 1}</td>
                                <td className="py-3 px-4 text-gray-900 font-medium">{student.name}</td>
                                <td className="py-3 px-4 text-gray-600">{student.rollNo || '-'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>

                  <div className="bg-white rounded-xl p-4 sm:p-6 border border-purple-200">
                    <h3 className="text-base sm:text-lg font-bold text-slate-900 mb-2">Sorting</h3>
                    <p className="text-xs sm:text-sm text-slate-600 mb-4">
                      Choose how students should be displayed in the attendance sheet.
                    </p>
                    <div className="space-y-2">
                      <label className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 hover:border-emerald-300 cursor-pointer">
                        <input
                          type="radio"
                          name="import-sorting"
                          value="file_order"
                          checked={importSortingMode === 'file_order'}
                          onChange={() => setImportSortingMode('file_order')}
                          className="mt-1"
                        />
                        <div>
                          <p className="text-sm font-semibold text-slate-900">Import in file order</p>
                          <p className="text-xs text-slate-600">Keep the same order as your uploaded file.</p>
                        </div>
                      </label>
                      <label className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 hover:border-emerald-300 cursor-pointer">
                        <input
                          type="radio"
                          name="import-sorting"
                          value="ascending"
                          checked={importSortingMode === 'ascending'}
                          onChange={() => setImportSortingMode('ascending')}
                          className="mt-1"
                        />
                        <div>
                          <p className="text-sm font-semibold text-slate-900">Sort in ascending order</p>
                          <p className="text-xs text-slate-600">Sort students by roll number (low to high).</p>
                        </div>
                      </label>
                      <label className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 hover:border-emerald-300 cursor-pointer">
                        <input
                          type="radio"
                          name="import-sorting"
                          value="descending"
                          checked={importSortingMode === 'descending'}
                          onChange={() => setImportSortingMode('descending')}
                          className="mt-1"
                        />
                        <div>
                          <p className="text-sm font-semibold text-slate-900">Sort in descending order</p>
                          <p className="text-xs text-slate-600">Sort students by roll number (high to low).</p>
                        </div>
                      </label>
                    </div>
                  </div>
                  {/* Actions */}
                  <div className="flex flex-col sm:flex-row gap-4">
                    <button
                      onClick={() => {
                        setImportedStudents([]);
                        setError('');
                      }}
                      className="flex-1 px-6 py-3 bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold rounded-xl transition-colors text-sm sm:text-base"
                    >
                      Upload Different File
                    </button>
                    <button
                      onClick={handleImportComplete}
                      disabled={creationBlocked}
                      className="flex-1 px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl transition-colors shadow-lg hover:shadow-xl text-sm sm:text-base"
                    >
                      {creating ? 'Creating…' : `Create Class with ${importedStudents.length} Students`}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
